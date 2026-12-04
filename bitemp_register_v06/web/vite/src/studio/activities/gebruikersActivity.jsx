/**
 * gebruikersActivity — "Gebruikers": accounts, rollen en wachtwoorden (gebruikersbeheer,
 * docs/plans/gebruikersbeheer/, AUTH_DEVELOPER_GUIDE §11).
 *
 * Een gebruiker is een bitemporele entiteit (domein beheer). Dit scherm schrijft dus gewone
 * registraties via de gegenereerde routes; alleen het wachtwoord en het overzicht hebben eigen
 * endpoints (package gebruikers). Iedereen die is ingelogd kan hier zijn eigen wachtwoord
 * wijzigen; het beheer zelf is alleen voor admins (de API controleert dat).
 *
 * Schrijfpaden (getest 06-10-2026):
 *   - aanmaken:          POST /full/gebruikers (genest, $nieuw-id), daarna PUT /api/gebruikers/:id/wachtwoord
 *   - rol erbij (± tot):  POST /registratie/ met opvoer gebruikerroltoewijzing (+ "einde"); NIET via
 *                         PATCH /full — die laat aanvang/einde van een nieuw item vallen
 *   - rol eraf:          afvoer gebruikerroltoewijzing met rel_id
 *   - (de)blokkeren:     opvoer gebruikerstatus met aanvang = vandaag (materieel enkelvoudig: de vorige
 *                        sluit vanzelf op gisteren; zonder aanvang weigert de server met 422
 *                        opvolging_zonder_aanvang, besluit Mark 27-10). Twee keer op één dag kan dus niet.
 *   - beëindigen:        DELETE /gebruikers/:id (afvoer; niets wordt hard verwijderd)
 *   - naam wijzigen:     PUT /api/gebruikers/:id/gebruikersnaam (29-11; gebruikers/hernoemen.go)
 *   - weergavenaam:      PUT /api/gebruikers/:id/weergavenaam (beheerder) en PUT /api/auth/weergavenaam
 *                        (zelf); api 0.40.0. Body {weergavenaam}, leeg = weg, hooguit 200 tekens. De
 *                        Studio biedt het aan als /api/auth/me het veld `weergavenaam` geeft.
 *   - uitnodigen:        POST /api/gebruikers/uitnodigingen (plan 2026-10-12): rol + projecttoegang;
 *                        de genodigde kiest zelf gebruikersnaam en wachtwoord (UitnodigingPagina)
 *   - naar de centrale:  PUT /api/gebruikers/:id/centraal (30-11; gebruikers/centraal.go), alleen
 *                        zichtbaar als deze instantie aan een centrale hangt
 *   - projecten:         per gebruiker "Projecten…" (16-11): leest per project GET …/toegang en schrijft
 *                        alleen de gewijzigde projecten terug met PUT …/toegang (vervangt de rijen;
 *                        vlak vóór het schrijven opnieuw gelezen, zodat andere rijen blijven staan)
 */
import React, { useCallback, useEffect, useState } from "react";
import { IconGebruikers } from "../icons";
import { apiBase } from "../studioUtils";
import { vraagNaam, vraagBevestiging, toonMelding } from "../naamDialog.jsx";
import { TOEKENBARE_ROLLEN as ROLLEN, ROL_UITLEG, isBeheerder } from "../../shared/rollen.js";
import { lijstProjecten, haalToegangOp, zetToegang, metRechtVoor } from "./projectSync.js";
import MijnTokens from "./MijnTokens.jsx";
import { centraleToegang, centraleInstanties } from "../sync/centrale.js";
import TalenKeuze from "../TalenKeuze.jsx";
import { leesKeuze, standaardKeuze, voorkeurenMetKeuze } from "../profielsets.js";

/** Kan deze gebruikersnaam op de centrale bestaan? Gelijk aan de regel van de server (middleware/instantiebewijs.go). */
export const naamKanNaarCentrale = (naam) => /^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$/.test(String(naam || ""));
const MIN_LENGTE = 10; // gelijk aan gebruikers.MinWachtwoordLengte

async function api(pad, opties = {}) {
  const res = await fetch(`${apiBase()}${pad}`, { credentials: "include", headers: { "Content-Type": "application/json" }, ...opties });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || d?.detail || d?.title || `HTTP ${res.status}`);
  return d;
}

/** Eén registratie met de gegeven wijzigingen via de engine. */
function registreer(opmerking, wijzigingen) {
  return api("/registratie/", {
    method: "POST",
    body: JSON.stringify({ registratie: { registratietype: "registratie", opmerking }, wijzigingen }),
  });
}

/** Vandaag als YYYY-MM-DD in de tijdzone van de gebruiker (aanvang op dagprecisie). */
const vandaag = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const datum = (iso) => (iso ? new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }) : "—");
const tijd = (iso) => (iso ? new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "nooit");

const veld = { display: "grid", gap: 2, fontSize: 12 };
const invoer = { padding: "4px 6px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 6, background: "var(--s-bg, #fff)", color: "inherit" };
const kader = { padding: 10, border: "1px solid var(--s-border, #e2e8f0)", borderRadius: 8 };
const gedempt = { color: "var(--s-fg-muted, #64748b)" };

const ONGELIJK = "De twee nieuwe wachtwoorden zijn niet gelijk.";

/** Lijn-oogje (zelfde als Imprint, password-fields.tsx); doorgestreept = wachtwoord zichtbaar. */
function Oog({ doorgestreept }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {doorgestreept && <path d="M3 3l18 18" />}
    </svg>
  );
}

/** Wachtwoordveld met een oogje in het veld, per veld te tonen of te verbergen. */
function WachtwoordInvoer({ value, onChange, autoComplete, ongeldig, beschrijving }) {
  const [zichtbaar, setZichtbaar] = useState(false);
  return (
    <span style={{ position: "relative", display: "block" }}>
      <input style={{ ...invoer, width: "100%", paddingRight: 30, boxSizing: "border-box", ...(ongeldig ? { borderColor: "#dc2626" } : {}) }}
        type={zichtbaar ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete} aria-invalid={ongeldig || undefined} aria-describedby={beschrijving} />
      <button type="button" onClick={() => setZichtbaar((z) => !z)} aria-pressed={zichtbaar}
        aria-label={zichtbaar ? "Wachtwoord verbergen" : "Wachtwoord tonen"} title={zichtbaar ? "Verbergen" : "Tonen"}
        style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)", display: "grid", placeItems: "center",
          width: 24, height: 24, border: 0, background: "transparent", color: "inherit", opacity: 0.65, cursor: "pointer", padding: 0 }}>
        <Oog doorgestreept={zichtbaar} />
      </button>
    </span>
  );
}

/** Eigen wachtwoord wijzigen (elke ingelogde gebruiker). */
function MijnWachtwoord({ ik }) {
  const [w, setW] = useState({ huidig: "", nieuw: "", herhaal: "" });
  const [melding, setMelding] = useState(null); // { ok, tekst }
  const foutId = "mijn-wachtwoord-ongelijk";

  if (!ik) {
    return <p style={{ ...gedempt, fontSize: 13 }}>Log in om je wachtwoord te wijzigen.</p>;
  }
  // Zodra het herhaalveld iets bevat en afwijkt: meteen melden (net als Imprint).
  const ongelijk = w.herhaal !== "" && w.nieuw !== w.herhaal;
  const teKort = w.nieuw !== "" && w.nieuw.length < MIN_LENGTE;

  async function opslaan(e) {
    e.preventDefault();
    if (teKort || ongelijk) return;
    try {
      await api("/api/auth/wachtwoord", { method: "PUT", body: JSON.stringify({ huidig: w.huidig, nieuw: w.nieuw }) });
      setW({ huidig: "", nieuw: "", herhaal: "" });
      setMelding({ ok: true, tekst: "Wachtwoord gewijzigd." });
    } catch (err) {
      setMelding({ ok: false, tekst: err.message });
    }
  }
  const zet = (veldnaam) => (v) => { setW({ ...w, [veldnaam]: v }); setMelding(null); };
  const klein = { fontSize: 12, minHeight: 16 };
  return (
    <form onSubmit={opslaan} style={{ ...kader, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-start" }}>
      <div style={{ flex: "1 1 100%", fontSize: 13 }}>
        Mijn wachtwoord — ingelogd als <strong>{ik.gebruikersnaam}</strong> ({ik.rol})
      </div>
      <label style={{ ...veld, width: 170 }}>Huidig
        <WachtwoordInvoer value={w.huidig} onChange={zet("huidig")} autoComplete="current-password" />
        <span style={klein} />
      </label>
      <label style={{ ...veld, width: 170 }}>Nieuw
        <WachtwoordInvoer value={w.nieuw} onChange={zet("nieuw")} autoComplete="new-password" ongeldig={teKort} />
        <span style={{ ...klein, color: teKort ? "#dc2626" : "var(--s-fg-muted, #64748b)" }}>minstens {MIN_LENGTE} tekens</span>
      </label>
      <label style={{ ...veld, width: 170 }}>Herhaal nieuw
        <WachtwoordInvoer value={w.herhaal} onChange={zet("herhaal")} autoComplete="new-password" ongeldig={ongelijk} beschrijving={ongelijk ? foutId : undefined} />
        <span id={foutId} role={ongelijk ? "alert" : undefined} style={{ ...klein, color: "#dc2626" }}>{ongelijk ? ONGELIJK : ""}</span>
      </label>
      <button type="submit" className="studio-btn studio-btn--primary" style={{ marginTop: 17 }}
        disabled={!w.huidig || !w.nieuw || !w.herhaal || ongelijk || teKort}>Wijzigen</button>
      {melding && <div role={melding.ok ? "status" : "alert"} style={{ flex: "1 1 100%", fontSize: 13, color: melding.ok ? "#15803d" : "#b91c1c" }}>{melding.tekst}</div>}
    </form>
  );
}

/** Hooguit zoveel tekens (gelijk aan de api). */
const MAX_WEERGAVENAAM = 200;

/**
 * Eigen weergavenaam wijzigen (elke ingelogde gebruiker; api 0.40.0). De naam waaronder anderen je
 * zien, bv. als uitnodiger in de uitnodigingsmail; leeg = de gebruikersnaam.
 */
function MijnWeergavenaam({ ik, onGewijzigd }) {
  const [naam, setNaam] = useState(ik.weergavenaam || "");
  const [melding, setMelding] = useState(null); // { ok, tekst }
  useEffect(() => setNaam(ik.weergavenaam || ""), [ik.weergavenaam]);
  const gelijk = naam.trim() === (ik.weergavenaam || "");

  async function opslaan(e) {
    e.preventDefault();
    try {
      const d = await api("/api/auth/weergavenaam", { method: "PUT", body: JSON.stringify({ weergavenaam: naam.trim() }) });
      onGewijzigd(d.weergavenaam ?? naam.trim());
      setMelding({ ok: true, tekst: d.weergavenaam ? `Je heet nu ${d.weergavenaam}.` : "Weergavenaam weggehaald; anderen zien je gebruikersnaam." });
    } catch (err) {
      setMelding({ ok: false, tekst: err.message });
    }
  }
  return (
    <form onSubmit={opslaan} data-testid="mijn-weergavenaam" style={{ ...kader, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
      <label style={{ ...veld, width: 280 }}>Mijn weergavenaam
        <input style={invoer} value={naam} maxLength={MAX_WEERGAVENAAM} placeholder={ik.gebruikersnaam}
          onChange={(e) => { setNaam(e.target.value); setMelding(null); }} />
      </label>
      <button type="submit" className="studio-btn studio-btn--primary" disabled={gelijk}>Bewaar</button>
      <span style={{ ...gedempt, fontSize: 12, flex: "1 1 220px" }}>Zo zien anderen je, bijvoorbeeld in een uitnodiging. Leeg = je gebruikersnaam.</span>
      {melding && <div role={melding.ok ? "status" : "alert"} style={{ flex: "1 1 100%", fontSize: 13, color: melding.ok ? "#15803d" : "#b91c1c" }}>{melding.tekst}</div>}
    </form>
  );
}

/** Groen kader met een wachtwoord dat maar één keer zichtbaar is. */
function EenmaligWachtwoord({ naam, wachtwoord, onKlaar }) {
  const [gekopieerd, setGekopieerd] = useState(false);
  return (
    <div role="status" style={{ marginTop: 12, padding: 10, borderRadius: 8, border: "1px solid #86efac", background: "#f0fdf4", color: "#14532d" }}>
      <div style={{ fontSize: 13 }}>Wachtwoord voor <strong>{naam}</strong>. <strong>Alleen nu zichtbaar</strong> — geef het door; {naam} kan het daarna zelf wijzigen:</div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
        <code style={{ fontSize: 15, padding: "4px 8px", background: "#fff", border: "1px solid #bbf7d0", borderRadius: 6 }}>{wachtwoord}</code>
        <button type="button" className="studio-btn" onClick={() => navigator.clipboard?.writeText(wachtwoord).then(() => setGekopieerd(true))}>
          {gekopieerd ? "Gekopieerd ✓" : "Kopiëren"}
        </button>
        <button type="button" className="studio-btn" onClick={onKlaar}>Klaar</button>
      </div>
    </div>
  );
}

/** Kleine inline-form: rol erbij, optioneel met einddatum. */
function RolErbij({ onToevoegen, onAnnuleer }) {
  const [rol, setRol] = useState("modelleur");
  const [tot, setTot] = useState("");
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      <select style={invoer} value={rol} onChange={(e) => setRol(e.target.value)} aria-label="Rol">
        {ROLLEN.map((r) => <option key={r} title={ROL_UITLEG[r]}>{r}</option>)}
      </select>
      <input style={invoer} type="date" value={tot} onChange={(e) => setTot(e.target.value)} aria-label="Geldig tot (optioneel)" title="Geldig tot (optioneel)" />
      <button type="button" className="studio-btn studio-btn--primary" onClick={() => onToevoegen(rol, tot)}>Toevoegen</button>
      <button type="button" className="studio-btn" onClick={onAnnuleer}>×</button>
    </span>
  );
}

/**
 * Projecten van één gebruiker (Mark 16-11: achteraf een gebruiker aan een project toewijzen): per
 * project geen toegang / lezen / schrijven. Eigenaar en beheerders mogen altijd alles; "iedereen die
 * is ingelogd" (*) staat erbij als ondergrens. Opslaan schrijft alleen de projecten die veranderden.
 */
function GebruikerProjecten({ gebruiker, beheerder, onKlaar }) {
  const naam = gebruiker.gebruikersnaam;
  const [rijen, setRijen] = useState(null); // [{ id, naam, eigenaar, iedereen, recht, oorspronkelijk, leesbaar }]
  const [fout, setFout] = useState("");
  const [bezig, setBezig] = useState(false);
  const [bewaard, setBewaard] = useState(false);

  useEffect(() => {
    let weg = false;
    (async () => {
      try {
        const lijst = (await lijstProjecten()) || [];
        const uit = await Promise.all(
          lijst.map(async (p) => {
            const d = await haalToegangOp(p.id).catch(() => null);
            const eigen = (d?.toegang || []).find((x) => x.subject === naam);
            const iedereen = (d?.toegang || []).find((x) => x.subject === "*");
            return {
              id: p.id,
              naam: p.naam || p.id,
              eigenaar: d?.eigenaar || p.eigenaar || "",
              iedereen: iedereen?.recht || "",
              recht: eigen?.recht || "",
              oorspronkelijk: eigen?.recht || "",
              leesbaar: !!d,
            };
          })
        );
        if (!weg) setRijen(uit.sort((a, b) => a.naam.localeCompare(b.naam, "nl")));
      } catch (e) {
        if (!weg) setFout(e?.message || String(e));
      }
    })();
    return () => {
      weg = true;
    };
  }, [naam]);

  const gewijzigd = (rijen || []).filter((x) => x.recht !== x.oorspronkelijk);

  async function opslaan() {
    setFout("");
    setBezig(true);
    const mislukt = new Map();
    for (const x of gewijzigd) {
      try {
        // Vlak voor het schrijven opnieuw lezen: PUT vervangt alle rijen van het project.
        const d = await haalToegangOp(x.id);
        await zetToegang(x.id, metRechtVoor(d?.toegang || [], naam, x.recht));
      } catch (e) {
        mislukt.set(x.id, `${x.naam}: ${e?.message || e}`);
      }
    }
    setBezig(false);
    if (mislukt.size) setFout([...mislukt.values()].join(" · "));
    setRijen((rs) => rs.map((x) => (mislukt.has(x.id) ? x : { ...x, oorspronkelijk: x.recht })));
    setBewaard(!mislukt.size);
  }

  // De rol(len) van de gebruiker zelf bovenaan (Mark 29-11: "· admin" achter een project las als rol).
  const rollen = (gebruiker.rollen || []).map((r) => r.rol);
  const kop = { textAlign: "left", fontWeight: 600, padding: "2px 6px", borderBottom: "1px solid var(--s-border, #e2e8f0)" };
  const cel = { padding: "2px 6px", verticalAlign: "middle" };

  return (
    <div data-testid="gebruiker-projecten" style={{ ...kader, marginTop: 6, fontSize: 12, textAlign: "left" }}>
      <div style={{ marginBottom: 6 }}>
        Rechten van <strong>{naam}</strong> op de Studio-projecten
        {" "}— rol: <strong data-testid="gebruiker-projecten-rol">{rollen.length ? rollen.join(", ") : "geen"}</strong>.{" "}
        {beheerder ? (
          <span style={gedempt}>Als beheerder mag {naam} al alles; een recht hier telt pas als die rol vervalt.</span>
        ) : (
          <span style={gedempt}>
            Zonder recht ziet {naam} een project niet, tenzij het voor iedereen open staat of van {naam} zelf is. Schrijven vraagt ook minstens de rol modelleur.
          </span>
        )}
      </div>
      {rijen === null && !fout && <div style={gedempt}>Laden…</div>}
      {rijen && rijen.length === 0 && <div style={gedempt}>Geen projecten op de server.</div>}
      {rijen && rijen.length > 0 && (
        <div style={{ maxHeight: 280, overflow: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={{ ...kop, width: 130 }}>Recht van {naam}</th>
                <th style={kop}>Project</th>
                <th style={kop}>Eigenaar van het project</th>
                <th style={kop} title="Rij * in de projecttoegang: iedereen die is ingelogd">Iedereen</th>
              </tr>
            </thead>
            <tbody>
              {rijen.map((x) => {
                const vanHem = x.eigenaar === naam;
                return (
                  <tr key={x.id} data-project-id={x.id}>
                    <td style={cel}>
                      {vanHem ? (
                        <span style={gedempt} title={`${naam} is eigenaar en mag alles`}>eigenaar (alles)</span>
                      ) : (
                        <select
                          style={{ ...invoer, width: 120 }}
                          aria-label={`Recht op ${x.naam}`}
                          value={x.recht}
                          disabled={!x.leesbaar}
                          onChange={(e) => {
                            setBewaard(false);
                            setRijen(rijen.map((y) => (y.id === x.id ? { ...y, recht: e.target.value } : y)));
                          }}
                        >
                          <option value="">geen</option>
                          <option value="lezen">lezen</option>
                          <option value="schrijven">schrijven</option>
                        </select>
                      )}
                    </td>
                    <td style={{ ...cel, fontWeight: x.recht !== x.oorspronkelijk ? 600 : 400 }}>{x.naam}</td>
                    <td style={{ ...cel, ...gedempt }}>{vanHem ? `${naam} zelf` : x.eigenaar || "—"}</td>
                    <td style={{ ...cel, ...gedempt }}>{x.iedereen || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {fout && <p role="alert" style={{ color: "#b91c1c", margin: "6px 0 0" }}>{fout}</p>}
      <div style={{ display: "flex", gap: 6, marginTop: 8, alignItems: "center" }}>
        <span style={{ flex: 1 }} />
        {bewaard && <span role="status" style={{ color: "#15803d" }}>Opgeslagen</span>}
        <button type="button" className="studio-btn studio-btn--primary" disabled={!gewijzigd.length || bezig} onClick={opslaan}>
          {bezig ? "Bezig…" : gewijzigd.length ? `Rechten opslaan (${gewijzigd.length})` : "Rechten opslaan"}
        </button>
        <button type="button" className="studio-btn" onClick={onKlaar}>
          Sluiten
        </button>
      </div>
    </div>
  );
}

/** De talen die de Studio deze gebruiker aanbiedt (voorkeuren van het account; api 0.38.0). */
function GebruikerTalen({ gebruiker, onKlaar, onBewaard }) {
  const [keuze, setKeuze] = useState(() => leesKeuze(gebruiker.voorkeuren?.profielkeuze));
  const [fout, setFout] = useState("");
  const [bewaard, setBewaard] = useState(false);
  async function opslaan() {
    setFout("");
    try {
      await api(`/api/gebruikers/${gebruiker.id}/voorkeuren`, { method: "PUT", body: JSON.stringify({ voorkeuren: voorkeurenMetKeuze(gebruiker.voorkeuren, keuze) }) });
      setBewaard(true);
      onBewaard?.();
    } catch (e) {
      setFout(e.message);
    }
  }
  return (
    <div data-testid={`gebruiker-talen-${gebruiker.id}`} style={{ ...kader, fontSize: 13 }}>
      <TalenKeuze waarde={keuze} onChange={(k) => { setBewaard(false); setKeuze(k); }} naam={`talen-${gebruiker.id}`} />
      {fout && <p role="alert" style={{ color: "#b91c1c", margin: "6px 0 0" }}>{fout}</p>}
      <div style={{ display: "flex", gap: 6, marginTop: 8, alignItems: "center" }}>
        <button type="button" className="studio-btn studio-btn--primary" onClick={opslaan}>Opslaan</button>
        <button type="button" className="studio-btn" onClick={onKlaar}>Sluiten</button>
        {bewaard && <span style={gedempt}>Opgeslagen. Het geldt bij de volgende keer inloggen of herladen.</span>}
      </div>
    </div>
  );
}

/** Uitnodiging: e-mail, rol en (optioneel) projecten met recht. Zonder project ziet de
 *  genodigde niets ("alles dicht tenzij"). Na het maken: de link één keer zichtbaar. */
function Uitnodigen({ metVoorkeuren = false }) {
  const leeg = { email: "", weergavenaam: "", gebruikersnaam: "", rol: "modelleur", dagen: 7, projecten: {}, talen: standaardKeuze() };
  const [stand, setStand] = useState(null); // { aan, mail, uitnodigingen }
  const [projecten, setProjecten] = useState([]);
  const [n, setN] = useState(leeg);
  const [fout, setFout] = useState("");
  const [resultaat, setResultaat] = useState(null); // { link, gemaild, mailfout, email }
  const [gekopieerd, setGekopieerd] = useState(false);

  const laad = useCallback(() => {
    api("/api/gebruikers/uitnodigingen").then(setStand).catch((e) => setFout(e.message));
    lijstProjecten().then((l) => setProjecten(Array.isArray(l) ? l : [])).catch(() => setProjecten([]));
  }, []);
  useEffect(laad, [laad]);

  if (!stand) return fout ? <p role="alert" style={{ color: "#b91c1c", fontSize: 13 }}>{fout}</p> : null;

  const zetProject = (id, recht) => {
    const p = { ...n.projecten };
    if (recht) p[id] = recht; else delete p[id];
    setN({ ...n, projecten: p });
  };

  async function nodigUit(e) {
    e.preventDefault();
    setFout("");
    setResultaat(null);
    setGekopieerd(false);
    try {
      const d = await api("/api/gebruikers/uitnodigingen", {
        method: "POST",
        body: JSON.stringify({
          email: n.email.trim(), weergavenaam: n.weergavenaam.trim(), gebruikersnaam: n.gebruikersnaam.trim(), rol: n.rol, dagen: Number(n.dagen) || 7,
          projecten: Object.entries(n.projecten).map(([id, recht]) => ({ id, recht })),
          ...(metVoorkeuren ? { voorkeuren: voorkeurenMetKeuze({}, n.talen) } : {}),
        }),
      });
      setResultaat({ ...d, email: n.email.trim() });
      setN(leeg);
      laad();
    } catch (err) {
      setFout(err.message);
    }
  }

  async function trekIn(u) {
    if (!(await vraagBevestiging({ titel: "Uitnodiging intrekken", tekst: `Uitnodiging voor ${u.email} intrekken? De link werkt dan niet meer.`, bevestig: "Intrekken", gevaar: true }))) return;
    try {
      await api(`/api/gebruikers/uitnodigingen/${u.id}`, { method: "DELETE" });
    } catch (err) {
      setFout(err.message);
    }
    laad();
  }

  const open = (stand.uitnodigingen || []).filter((u) => u.status === "open");
  const recent = (stand.uitnodigingen || []).filter((u) => u.status !== "open").slice(0, 8);

  return (
    <section data-testid="uitnodigen" style={{ ...kader, marginTop: 14 }}>
      <div style={{ fontSize: 13, marginBottom: 8 }}>
        <strong>Uitnodigen</strong> — de genodigde kiest zelf een wachtwoord, en een gebruikersnaam als je die hier niet vastlegt.
        {stand.aan
          ? (stand.mail ? " De link gaat per mail en verschijnt hier ook." : " Er is geen mailserver ingericht: kopieer de link en stuur hem zelf door.")
          : null}
      </div>
      {!stand.aan ? (
        <p style={{ ...gedempt, fontSize: 13, margin: 0 }}>
          Uitnodigen staat uit op deze instantie. Zet <code>UITNODIGEN_ENABLED=true</code> (met <code>AUTH_ENABLED=true</code>) in de omgeving van de API.
        </p>
      ) : (
        <form onSubmit={nodigUit} style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
          <label style={{ ...veld, flex: "1 1 200px" }}>E-mail
            <input style={invoer} type="email" required value={n.email} onChange={(e) => setN({ ...n, email: e.target.value })} />
          </label>
          <label style={{ ...veld, flex: "1 1 140px" }}>Naam (optioneel)
            <input style={invoer} value={n.weergavenaam} onChange={(e) => setN({ ...n, weergavenaam: e.target.value })} />
          </label>
          <label style={{ ...veld, flex: "1 1 140px" }} title="Leeg: de genodigde kiest zelf (voorstel: het deel vóór de @). Vul hem in voor bv. een technisch account.">Gebruikersnaam (optioneel)
            <input style={invoer} value={n.gebruikersnaam} autoComplete="off" placeholder="genodigde kiest"
              onChange={(e) => setN({ ...n, gebruikersnaam: e.target.value })} />
          </label>
          <label style={veld}>Rol
            <select style={invoer} value={n.rol} onChange={(e) => setN({ ...n, rol: e.target.value })} title={ROL_UITLEG[n.rol]}>
              {ROLLEN.map((r) => <option key={r} title={ROL_UITLEG[r]}>{r}</option>)}
            </select>
          </label>
          <label style={{ ...veld, width: 70 }}>Dagen geldig
            <input style={invoer} type="number" min={1} max={30} value={n.dagen} onChange={(e) => setN({ ...n, dagen: e.target.value })} />
          </label>
          <div style={{ flex: "1 1 100%", fontSize: 12 }}>
            <div style={{ marginBottom: 4 }}>Projecten {projecten.length === 0 && <span style={gedempt}>(geen projecten op de server)</span>}</div>
            <div style={{ display: "grid", gap: 2, maxHeight: 160, overflow: "auto" }}>
              {projecten.map((p) => (
                <div key={p.id} style={{ display: "flex", gap: 8, alignItems: "center" }} data-project-id={p.id}>
                  <select style={{ ...invoer, width: 110 }} aria-label={`Toegang tot ${p.naam}`} value={n.projecten[p.id] || ""}
                    onChange={(e) => zetProject(p.id, e.target.value)}>
                    <option value="">geen toegang</option>
                    <option value="lezen">lezen</option>
                    <option value="schrijven">schrijven</option>
                  </select>
                  <span>{p.naam}</span>
                  {p.eigenaar && <span style={gedempt}>eigenaar: {p.eigenaar}</span>}
                </div>
              ))}
            </div>
            <div style={{ ...gedempt, marginTop: 4 }}>Alles dicht tenzij: zonder project ziet de genodigde geen enkel project.</div>
          </div>
          {metVoorkeuren && (
            <div style={{ flex: "1 1 100%" }}>
              <TalenKeuze waarde={n.talen} onChange={(talen) => setN({ ...n, talen })} naam="talen-uitnodiging" />
            </div>
          )}
          <button type="submit" className="studio-btn studio-btn--primary">Uitnodigen</button>
        </form>
      )}

      {fout && <p role="alert" style={{ color: "#b91c1c", fontSize: 13 }}>{fout}</p>}
      {resultaat && (
        <div role="status" style={{ marginTop: 12, padding: 10, borderRadius: 8, border: "1px solid #86efac", background: "#f0fdf4", color: "#14532d", fontSize: 13 }}>
          Uitnodiging voor <strong>{resultaat.email}</strong> gemaakt.{" "}
          {resultaat.gemaild ? "De mail is verstuurd." : resultaat.mailfout ? `Mailen mislukte (${resultaat.mailfout}); stuur de link zelf door.` : "Stuur deze link zelf door:"}
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
            <code data-testid="uitnodiging-link" style={{ flex: 1, fontSize: 12, padding: "4px 8px", background: "#fff", border: "1px solid #bbf7d0", borderRadius: 6, overflowWrap: "anywhere" }}>{resultaat.link}</code>
            <button type="button" className="studio-btn" onClick={() => navigator.clipboard?.writeText(resultaat.link).then(() => setGekopieerd(true))}>
              {gekopieerd ? "Gekopieerd ✓" : "Kopiëren"}
            </button>
            <button type="button" className="studio-btn" onClick={() => setResultaat(null)}>Klaar</button>
          </div>
          <div style={{ fontSize: 12, marginTop: 4 }}>De link is alleen nu zichtbaar; de server bewaart hem niet.</div>
        </div>
      )}

      {(open.length > 0 || recent.length > 0) && (
        <table style={{ width: "100%", marginTop: 12, borderCollapse: "collapse", fontSize: 12 }}>
          <tbody>
            {[...open, ...recent].map((u) => (
              <tr key={u.id} style={{ borderTop: "1px solid var(--s-border, #f1f5f9)" }}>
                <td style={{ padding: 4 }}>{u.email}{u.weergavenaam ? <span style={gedempt}> · {u.weergavenaam}</span> : null}
                  {u.status === "open" && u.vaste_gebruikersnaam ? <span style={gedempt}> · wordt {u.vaste_gebruikersnaam}</span> : null}</td>
                <td style={{ padding: 4 }}>{u.rol}</td>
                <td style={{ padding: 4 }}>{(u.projecten || []).map((p) => `${p.naam || p.id} (${p.recht})`).join(", ") || <span style={gedempt}>geen projecten</span>}</td>
                <td style={{ padding: 4, whiteSpace: "nowrap" }}>
                  {u.status === "open" ? `open tot ${datum(u.verloopt)}` : u.status === "geaccepteerd" ? `geaccepteerd als ${u.gebruikersnaam}` : u.status}
                </td>
                <td style={{ padding: 4, textAlign: "right" }}>
                  {u.status === "open" && <button type="button" className="studio-btn" onClick={() => trekIn(u)}>Intrekken</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Main() {
  const [ik, setIk] = useState(null); // { gebruikersnaam, rol } of null
  const [lijst, setLijst] = useState(null); // null = (nog) niet beschikbaar
  const [geenBeheer, setGeenBeheer] = useState("");
  const [fout, setFout] = useState("");
  const [nieuw, setNieuw] = useState({ gebruikersnaam: "", weergavenaam: "", email: "", rol: "modelleur", tot: "", talen: standaardKeuze() });
  const [talenVoor, setTalenVoor] = useState(null); // gebruiker-id met open "Talen…"
  const [eenmalig, setEenmalig] = useState(null); // { naam, wachtwoord }
  const [rolFormVoor, setRolFormVoor] = useState(null); // gebruiker-id
  const [projectenVoor, setProjectenVoor] = useState(null); // gebruiker-id met open "Projecten…"
  // Hangt deze instantie aan een centrale? Dan kan de beheerder per gebruiker de permissie geven.
  const [centrale, setCentrale] = useState(null); // { gekoppeld, instantie, centrale } of null
  useEffect(() => {
    let weg = false;
    centraleToegang().then((t) => { if (!weg) setCentrale(t); });
    return () => { weg = true; };
  }, []);

  // Is deze server zelf een centrale? Dan tonen we welke instanties zij vertrouwt (stap 6).
  const [instanties, setInstanties] = useState(null); // { instanties, eigen_url, min_studio, fout } of null
  useEffect(() => {
    let weg = false;
    centraleInstanties().then((d) => { if (!weg) setInstanties(d); });
    return () => { weg = true; };
  }, []);

  const laad = useCallback(() => {
    api("/api/auth/me").then(setIk).catch(() => setIk(null));
    api("/api/gebruikers")
      .then((d) => { setLijst(d); setGeenBeheer(""); })
      .catch((e) => { setLijst(null); setGeenBeheer(e.message); });
  }, []);
  useEffect(laad, [laad]);

  /** Voert een actie uit, toont een fout en laadt daarna opnieuw. */
  async function doe(actie) {
    setFout("");
    try {
      await actie();
    } catch (err) {
      setFout(err.message);
    }
    laad();
  }

  async function maak(e) {
    e.preventDefault();
    const naam = nieuw.gebruikersnaam.trim();
    if (!naam) return;
    const rol = { rol: nieuw.rol, toelichting: nieuw.tot ? `tot ${nieuw.tot}` : undefined };
    if (nieuw.tot) rol.einde = nieuw.tot;
    const identiteit = { gebruikersnaam: naam };
    if (nieuw.weergavenaam.trim()) identiteit.weergavenaam = nieuw.weergavenaam.trim();
    if (nieuw.email.trim()) identiteit.email = nieuw.email.trim();
    await doe(async () => {
      await api("/full/gebruikers", {
        method: "POST",
        body: JSON.stringify({ id: "$nieuw.g", gebruiker_identiteiten: [identiteit], gebruiker_roltoewijzingen: [rol] }),
      });
      // De POST geeft alleen het registratie-id; zoek de nieuwe gebruiker op naam op.
      const alle = await api("/api/gebruikers");
      const g = alle.find((u) => u.gebruikersnaam === naam);
      if (!g) throw new Error(`${naam} is aangemaakt, maar niet teruggevonden; zet het wachtwoord via "Nieuw wachtwoord".`);
      // De voorinstelling van talen (api 0.38.0): aanmaken loopt via het register en neemt geen
      // voorkeuren aan, dus direct erna, zoals het wachtwoord.
      if (metVoorkeuren && nieuw.talen) {
        await api(`/api/gebruikers/${g.id}/voorkeuren`, { method: "PUT", body: JSON.stringify({ voorkeuren: voorkeurenMetKeuze({}, nieuw.talen) }) });
      }
      const d = await api(`/api/gebruikers/${g.id}/wachtwoord`, { method: "PUT" });
      setEenmalig({ naam, wachtwoord: d.wachtwoord });
      setNieuw({ gebruikersnaam: "", weergavenaam: "", email: "", rol: "modelleur", tot: "", talen: standaardKeuze() });
    });
  }

  // Kent deze api de voorkeuren per account (0.38.0)? Dan staat het veld in /api/auth/me.
  const metVoorkeuren = !!ik && ik.voorkeuren !== undefined && ik.voorkeuren !== null;

  // Kent deze api het wijzigen van de weergavenaam (0.40.0)? Dan geeft /api/auth/me het veld altijd.
  const metWeergavenaam = !!ik && typeof ik.weergavenaam === "string";

  async function wijzigWeergavenaam(g) {
    const nieuw = await vraagNaam({
      titel: `Weergavenaam van ${g.gebruikersnaam}`,
      label: "Weergavenaam — zo zien anderen dit account, bijvoorbeeld in een uitnodiging; leeg = de gebruikersnaam",
      waarde: g.weergavenaam || "",
      bevestig: "Bewaar",
      leegToegestaan: true,
    });
    if (nieuw === null || nieuw === undefined || nieuw.trim() === (g.weergavenaam || "")) return;
    await doe(async () => {
      const d = await api(`/api/gebruikers/${g.id}/weergavenaam`, { method: "PUT", body: JSON.stringify({ weergavenaam: nieuw.trim().slice(0, MAX_WEERGAVENAAM) }) });
      // Het eigen account: ook het veld bovenaan volgt.
      if (isIk(g)) setIk((v) => (v ? { ...v, weergavenaam: d.weergavenaam ?? "" } : v));
    });
  }

  async function resetWachtwoord(g) {
    if (!(await vraagBevestiging({ titel: "Nieuw wachtwoord", tekst: `Nieuw wachtwoord maken voor ${g.gebruikersnaam}? Het oude werkt dan niet meer.`, bevestig: "Maak nieuw wachtwoord" }))) return;
    doe(async () => {
      const d = await api(`/api/gebruikers/${g.id}/wachtwoord`, { method: "PUT" });
      setEenmalig({ naam: g.gebruikersnaam, wachtwoord: d.wachtwoord });
    });
  }

  // "Mag naar de centrale" (plan 2026-11-30 Centrale server, stap 3 en 6): met de permissie geeft
  // deze instantie de gebruiker een bewijs voor de centrale; daar heet hij naam@instantie.
  function zetCentraal(g, toegestaan) {
    doe(() => api(`/api/gebruikers/${g.id}/centraal`, { method: "PUT", body: JSON.stringify({ toegestaan }) }));
  }

  async function zetStatus(g, status) {
    const toelichting =
      status === "geblokkeerd"
        ? await vraagNaam({ titel: `${g.gebruikersnaam} blokkeren`, label: "Toelichting (optioneel)", waarde: "", bevestig: "Blokkeer", leegToegestaan: true })
        : "";
    if (toelichting === null) return; // geannuleerd
    // aanvang is verplicht zodra er al een status is (materieel enkelvoudig); de vorige sluit dan op gisteren.
    const opvoer = { gebruiker_id: g.id, status, aanvang: vandaag() };
    if (toelichting) opvoer.toelichting = toelichting;
    doe(() => registreer(`${g.gebruikersnaam} ${status}`, [{ opvoer: { gebruikerstatus: opvoer } }]));
  }

  function rolErbij(g, rol, tot) {
    setRolFormVoor(null);
    const opvoer = { gebruiker_id: g.id, rol };
    if (tot) { opvoer.einde = tot; opvoer.toelichting = `tot ${tot}`; }
    doe(() => registreer(`${g.gebruikersnaam}: rol ${rol}${tot ? ` tot ${tot}` : ""}`, [{ opvoer: { gebruikerroltoewijzing: opvoer } }]));
  }

  async function rolEraf(g, r) {
    if (!(await vraagBevestiging({ titel: "Rol intrekken", tekst: `Rol ${r.rol} van ${g.gebruikersnaam} intrekken?`, bevestig: "Intrekken", gevaar: true }))) return;
    doe(() => registreer(`${g.gebruikersnaam}: rol ${r.rol} ingetrokken`, [{ afvoer: { gebruikerroltoewijzing: { gebruiker_id: g.id, rel_id: r.rel_id } } }]));
  }

  // Gebruikersnaam wijzigen (29-11): PUT /api/gebruikers/:id/gebruikersnaam neemt eigenaarschap,
  // projecttoegang, werkruimte en tokens mee; het account logt daarna opnieuw in.
  async function hernoem(g) {
    const nieuw = await vraagNaam({
      titel: `Gebruikersnaam van ${g.gebruikersnaam} wijzigen`,
      label: "Nieuwe gebruikersnaam — eigen projecten, projecttoegang en tokens gaan mee; het account moet daarna opnieuw inloggen",
      waarde: g.gebruikersnaam,
      bevestig: "Wijzig",
    });
    if (!nieuw || nieuw.trim() === g.gebruikersnaam) return;
    await doe(async () => {
      const d = await api(`/api/gebruikers/${g.id}/gebruikersnaam`, { method: "PUT", body: JSON.stringify({ gebruikersnaam: nieuw.trim() }) });
      if (d.waarschuwingen?.length) {
        await toonMelding({
          titel: `${d.oud} heet nu ${d.nieuw}`,
          tekst: `Werk ook de omgeving van de API bij (dat kan de server niet zelf):\n• ${d.waarschuwingen.join("\n• ")}`,
        });
      }
    });
  }

  async function beeindig(g) {
    if (!(await vraagBevestiging({ titel: "Account beëindigen", tekst: `Account ${g.gebruikersnaam} beëindigen? Inloggen kan dan niet meer. De geschiedenis blijft bewaard.`, bevestig: "Beëindig", gevaar: true }))) return;
    doe(() => api(`/gebruikers/${g.id}`, { method: "DELETE" }));
  }

  const isIk = (g) => ik && g.gebruikersnaam === ik.gebruikersnaam;

  return (
    <div style={{ padding: 16, maxWidth: 1000, overflow: "auto" }}>
      <h2 style={{ margin: "0 0 4px" }}>Gebruikers</h2>
      <p style={{ margin: "0 0 12px", ...gedempt, fontSize: 13 }}>
        Accounts, rollen en wachtwoorden. Elke wijziging is een registratie, dus je ziet later wie wanneer welke rol had.
        Een rol met een einddatum verloopt vanzelf. Wijzigingen werken binnen 30 seconden.
      </p>

      <MijnWachtwoord ik={ik} />
      {/* Wie via een andere instantie binnen is (naam@instantie) heeft hier geen account: de api geeft dan 409. */}
      {metWeergavenaam && !String(ik.gebruikersnaam || "").includes("@") && <MijnWeergavenaam ik={ik} onGewijzigd={(weergavenaam) => { setIk((v) => (v ? { ...v, weergavenaam } : v)); if (lijst !== null) laad(); }} />}
      {ik && <MijnTokens />}

      {lijst !== null && <Uitnodigen metVoorkeuren={metVoorkeuren} />}

      {lijst === null ? (
        <p style={{ ...gedempt, fontSize: 13, marginTop: 14 }}>
          Gebruikersbeheer is alleen voor admins{geenBeheer ? ` (${geenBeheer})` : ""}.
        </p>
      ) : (
        <>
          <form onSubmit={maak} style={{ ...kader, marginTop: 14, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
            <div style={{ flex: "1 1 100%", fontSize: 13 }}>Nieuwe gebruiker — de server maakt een wachtwoord, dat je één keer te zien krijgt.</div>
            <label style={{ ...veld, flex: "1 1 140px" }}>Gebruikersnaam
              <input style={invoer} value={nieuw.gebruikersnaam} onChange={(e) => setNieuw({ ...nieuw, gebruikersnaam: e.target.value })} required autoComplete="off" />
            </label>
            <label style={{ ...veld, flex: "1 1 140px" }}>Weergavenaam
              <input style={invoer} value={nieuw.weergavenaam} onChange={(e) => setNieuw({ ...nieuw, weergavenaam: e.target.value })} />
            </label>
            <label style={{ ...veld, flex: "1 1 180px" }}>E-mail
              <input style={invoer} type="email" value={nieuw.email} onChange={(e) => setNieuw({ ...nieuw, email: e.target.value })} />
            </label>
            <label style={veld}>Rol
              <select style={invoer} value={nieuw.rol} onChange={(e) => setNieuw({ ...nieuw, rol: e.target.value })}>
                {ROLLEN.map((r) => <option key={r} title={ROL_UITLEG[r]}>{r}</option>)}
              </select>
            </label>
            <label style={veld}>Rol geldig tot (optioneel)
              <input style={invoer} type="date" value={nieuw.tot} onChange={(e) => setNieuw({ ...nieuw, tot: e.target.value })} />
            </label>
            {metVoorkeuren && (
              <div style={{ flex: "1 1 100%" }}>
                <TalenKeuze waarde={nieuw.talen} onChange={(talen) => setNieuw({ ...nieuw, talen })} naam="talen-nieuw" />
              </div>
            )}
            <button type="submit" className="studio-btn studio-btn--primary">Aanmaken</button>
          </form>

          {eenmalig && <EenmaligWachtwoord {...eenmalig} onKlaar={() => setEenmalig(null)} />}
          {fout && <p role="alert" style={{ color: "#b91c1c", fontSize: 13 }}>{fout}</p>}

          {(instanties?.instanties?.length > 0 || instanties?.fout) && (
            <div data-testid="instanties-blok" style={{ ...kader, marginTop: 14, fontSize: 13 }}>
              <strong>Instanties</strong>
              <span style={gedempt}> — deze server is een centrale{instanties.eigen_url ? ` (${instanties.eigen_url})` : ""}</span>
              {instanties.fout && <p role="alert" style={{ color: "#b91c1c", margin: "6px 0 0" }}>{instanties.fout}</p>}
              {instanties.instanties.length > 0 && (
                <table style={{ marginTop: 6, borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ textAlign: "left", ...gedempt, fontSize: 12 }}>
                      <th style={{ padding: "2px 16px 2px 0" }}>Instantie</th><th style={{ padding: "2px 16px 2px 0" }}>Hoogste rol hier</th><th style={{ padding: "2px 0" }}>Namen in de projecttoegang</th>
                    </tr>
                  </thead>
                  <tbody>
                    {instanties.instanties.map((i) => (
                      <tr key={i.naam} data-instantie={i.naam}>
                        <td style={{ padding: "2px 16px 2px 0" }}><strong>{i.naam}</strong></td>
                        <td style={{ padding: "2px 16px 2px 0" }}>{i.plafond}</td>
                        <td style={{ padding: "2px 0" }}><code>naam@{i.naam}</code> of <code>*@{i.naam}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p style={{ ...gedempt, fontSize: 12, margin: "6px 0 0" }}>
                Gebruikers van een instantie staan niet in de lijst hieronder: hun eigen instantie staat voor hen in. Ze zien hier alleen
                de Studio-projecten waarop ze toegang kregen (<em>Project → Van server ophalen… → Toegang…</em>), met hooguit de rol
                hierboven.{" "}
                {instanties.min_studio
                  ? <>Een Studio ouder dan <strong>{instanties.min_studio}</strong> kan hier alleen lezen.</>
                  : <>Er is geen laagste Studio-versie ingesteld.</>}{" "}
                Instanties, hun rol en die versie staan in de configuratie van de server.
              </p>
            </div>
          )}
          {centrale?.gekoppeld && (
            <p data-testid="centrale-uitleg-gebruikers" style={{ ...gedempt, fontSize: 12, margin: "12px 0 0" }}>
              Deze instantie is <strong>{centrale.instantie}</strong> op de centrale{centrale.centrale ? <> ({centrale.centrale})</> : null}. Met het
              vinkje <em>naar de centrale</em> mag een gebruiker daar projecten openen, als <code>naam@{centrale.instantie}</code>. Wat hij
              er mag, bepaalt de centrale; weghalen werkt binnen vijf minuten.
            </p>
          )}
          <table style={{ width: "100%", marginTop: 14, borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--s-border, #e2e8f0)" }}>
                <th style={{ padding: 6 }}>Gebruiker</th><th style={{ padding: 6 }}>Status</th><th style={{ padding: 6, width: "30%" }}>Rollen</th><th style={{ padding: 6, whiteSpace: "nowrap" }}>Laatste login</th><th style={{ width: 210 }} />
              </tr>
            </thead>
            <tbody>
              {lijst.length === 0 && <tr><td colSpan={5} style={{ padding: 8, ...gedempt }}>Nog geen gebruikers.</td></tr>}
              {lijst.map((g) => {
                const zelf = isIk(g);
                return (
                  <React.Fragment key={g.id}>
                  <tr style={{ borderBottom: "1px solid var(--s-border, #f1f5f9)", verticalAlign: "top", opacity: g.mag_inloggen ? 1 : 0.65 }}>
                    <td style={{ padding: 6 }}>
                      <strong>{g.gebruikersnaam}</strong>{zelf && <span style={gedempt}> (jij)</span>}
                      {g.weergavenaam && <div>{g.weergavenaam}</div>}
                      {g.email && <div style={gedempt}>{g.email}</div>}
                    </td>
                    <td style={{ padding: 6 }}>
                      {g.status}
                      {g.status_toelichting && <div style={{ ...gedempt, fontSize: 12 }}>{g.status_toelichting}</div>}
                      {!g.heeft_wachtwoord && <div style={{ color: "#b45309", fontSize: 12 }}>geen wachtwoord</div>}
                      {g.status !== "geblokkeerd" && g.rollen.length === 0 && <div style={{ color: "#b45309", fontSize: 12 }}>geen geldige rol</div>}
                      {centrale?.gekoppeld && (
                        <label style={{ display: "flex", gap: 4, alignItems: "center", marginTop: 4, fontSize: 12, whiteSpace: "nowrap" }}
                          title={naamKanNaarCentrale(g.gebruikersnaam)
                            ? `Mag projecten op de centrale openen, als ${g.gebruikersnaam}@${centrale.instantie}. Wat hij daar mag, bepaalt de centrale.`
                            : "Deze gebruikersnaam kan op de centrale niet bestaan (drie tot 64 letters, cijfers, punt of streepje; geen @). Wijzig eerst de naam."}>
                          <input type="checkbox" data-testid={`centraal-${g.id}`} checked={!!g.mag_centraal}
                            disabled={!g.mag_centraal && !naamKanNaarCentrale(g.gebruikersnaam)}
                            onChange={(e) => zetCentraal(g, e.target.checked)} />
                          naar de centrale
                        </label>
                      )}
                    </td>
                    <td style={{ padding: 6 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {g.rollen.map((r) => (
                          <span key={r.rel_id} style={{ display: "inline-flex", gap: 4, alignItems: "center", padding: "1px 8px", borderRadius: 10, whiteSpace: "nowrap", background: "var(--s-hover, #f1f5f9)", color: "var(--s-fg, #0f172a)", border: "1px solid var(--s-border, #e2e8f0)" }}
                            title={r.einde ? `geldig tot ${datum(r.einde)}` : "zonder einddatum"}>
                            {r.rol}{r.domein ? ` · ${r.domein}` : ""}{r.einde ? ` · tot ${datum(r.einde)}` : ""}
                            {!(zelf && isBeheerder(r.rol)) && (
                              <button type="button" onClick={() => rolEraf(g, r)} aria-label={`Rol ${r.rol} intrekken`}
                                style={{ border: 0, background: "none", cursor: "pointer", padding: 0, color: "inherit" }}>×</button>
                            )}
                          </span>
                        ))}
                        {rolFormVoor === g.id
                          ? <RolErbij onToevoegen={(rol, tot) => rolErbij(g, rol, tot)} onAnnuleer={() => setRolFormVoor(null)} />
                          : <button type="button" className="studio-btn" onClick={() => setRolFormVoor(g.id)}>+ rol</button>}
                      </div>
                    </td>
                    <td style={{ padding: 6, whiteSpace: "nowrap" }}>{tijd(g.laatste_login_op)}</td>
                    <td style={{ padding: 6 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, justifyContent: "flex-end" }}>
                        <button type="button" className="studio-btn" aria-expanded={projectenVoor === g.id}
                          onClick={() => setProjectenVoor(projectenVoor === g.id ? null : g.id)} title="Op welke Studio-projecten deze gebruiker mag lezen of schrijven">Projecten…</button>
                        {metVoorkeuren && (
                          <button type="button" className="studio-btn" aria-expanded={talenVoor === g.id}
                            onClick={() => setTalenVoor(talenVoor === g.id ? null : g.id)} title="Welke talen de Studio deze gebruiker aanbiedt (een voorinstelling)">Talen…</button>
                        )}
                        <button type="button" className="studio-btn" onClick={() => resetWachtwoord(g)} title="Nieuw wachtwoord maken (het oude vervalt)">Nieuw wachtwoord</button>
                        {metWeergavenaam && <button type="button" className="studio-btn" onClick={() => wijzigWeergavenaam(g)} title="De naam waaronder anderen dit account zien (bijvoorbeeld in een uitnodiging)">Weergavenaam…</button>}
                        {!zelf && <button type="button" className="studio-btn" onClick={() => hernoem(g)} title="Gebruikersnaam wijzigen; eigen projecten, projecttoegang en tokens gaan mee">Naam wijzigen…</button>}
                        {!zelf && (g.status === "geblokkeerd"
                          ? <button type="button" className="studio-btn" onClick={() => zetStatus(g, "actief")}>Deblokkeren</button>
                          : <button type="button" className="studio-btn" onClick={() => zetStatus(g, "geblokkeerd")}>Blokkeren</button>)}
                        {!zelf && <button type="button" className="studio-btn" onClick={() => beeindig(g)}>Beëindigen</button>}
                      </div>
                    </td>
                  </tr>
                  {talenVoor === g.id && (
                    <tr>
                      <td colSpan={5} style={{ padding: "0 6px 8px" }}>
                        <GebruikerTalen gebruiker={g} onKlaar={() => setTalenVoor(null)} onBewaard={laad} />
                      </td>
                    </tr>
                  )}
                  {projectenVoor === g.id && (
                    <tr>
                      <td colSpan={5} style={{ padding: "0 6px 8px" }}>
                        <GebruikerProjecten gebruiker={g} beheerder={g.rollen.some((r) => isBeheerder(r.rol))} onKlaar={() => setProjectenVoor(null)} />
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

function Sidebar() {
  return (
    <div style={{ padding: 10, fontSize: 12, ...gedempt }}>
      <p style={{ marginTop: 0 }}>Rollen, oplopend:</p>
      <ul style={{ margin: "0 0 8px", paddingLeft: 16 }}>
        {ROLLEN.map((r) => <li key={r}><strong>{r}</strong> {ROL_UITLEG[r]}</li>)}
      </ul>
      <p>De oude namen blijven werken: viewer = lezer, editor = bouwer, admin = beheerder.</p>
      <p>Studio-projecten zijn dicht tenzij: een genodigde ziet alleen de projecten uit de uitnodiging (achteraf aan te passen met <em>Projecten…</em> bij de gebruiker, of per project via <em>Van server ophalen → Toegang…</em>).</p>
      <p>Een gebruiker is een bitemporele entiteit (domein <code>beheer</code>). Wachtwoorden staan daar bewust buiten en komen nooit in de geschiedenis.</p>
      <p>Zie <code>docs/AUTH_DEVELOPER_GUIDE.md</code> §11.</p>
    </div>
  );
}

function Inspector() {
  return (
    <div style={{ padding: 10, fontSize: 12, ...gedempt }}>
      Je eigen admin-rol, blokkeren en beëindigen staan voor je eigen account uit, zodat je jezelf niet buitensluit.
    </div>
  );
}

export default {
  id: "gebruikers",
  label: "Gebruikers",
  icon: <IconGebruikers />,
  groep: "beheer",
  Sidebar,
  Main,
  Inspector,
  sidebarLabel: "Over gebruikers",
  inspectorLabel: "Let op",
};
