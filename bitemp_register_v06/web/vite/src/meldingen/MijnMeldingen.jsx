/**
 * MijnMeldingen — de eigen meldingen met status en gesprek; een beheerder ziet ze allemaal en
 * behandelt ze (status, toelichting, prioriteit, behandelaar). Voor de beheerder is het een
 * overzicht (HELP-5): een tabel met tellers per status, filter op status en soort, zoeken en
 * sorteren op de kolomkoppen; een rij klapt open voor het gesprek en het behandelen. Gedeeld door de Studio en
 * melden.html. Bijlagen zijn alleen zichtbaar voor wie de melding mag zien (de API controleert).
 */
import React, { useCallback, useEffect, useState } from "react";
import {
  lijstMeldingen, reageer, behandel, bestandUrl, STATUS_LABEL, PRIORITEITEN, SOORTEN,
  filterEnSorteer, telMeldingen, statussenVan, meldGewijzigd, SORTEERBAAR,
} from "./meldingApi.js";
import "./meldingen.css";

const wanneer = (iso) => (iso ? new Date(iso).toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short" }) : "");
const soortLabel = (s) => SOORTEN.find((x) => x.waarde === s)?.label || s;

function Behandeling({ melding, statussen, onKlaar }) {
  const [status, setStatus] = useState(melding.status);
  const [toelichting, setToelichting] = useState(melding.toelichting || "");
  const [prioriteit, setPrioriteit] = useState(melding.prioriteit || "");
  const [behandelaar, setBehandelaar] = useState(melding.behandelaar || "");
  const [fout, setFout] = useState("");
  async function opslaan() {
    const w = {};
    if (status !== melding.status || toelichting !== (melding.toelichting || "")) { w.status = status; w.toelichting = toelichting; }
    if (prioriteit && prioriteit !== melding.prioriteit) w.prioriteit = prioriteit;
    if (behandelaar && behandelaar !== melding.behandelaar) w.behandelaar = behandelaar;
    if (!Object.keys(w).length) return;
    try { await behandel(melding.id, w); setFout(""); onKlaar(); } catch (e) { setFout(e.message); }
  }
  return (
    <div className="mld-behandeling" data-testid="behandeling">
      <strong>Behandelen</strong>
      <label>status
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {/* Een status die de server niet (meer) aanbiedt maar de melding wel heeft, blijft kiesbaar. */}
          {[...new Set([...statussen, melding.status])].map((s) => <option key={s} value={s}>{STATUS_LABEL[s] || s}</option>)}
        </select>
      </label>
      <label>prioriteit
        <select value={prioriteit} onChange={(e) => setPrioriteit(e.target.value)}>
          <option value="">—</option>
          {PRIORITEITEN.map((p) => <option key={p}>{p}</option>)}
        </select>
      </label>
      <label>behandelaar
        <input value={behandelaar} onChange={(e) => setBehandelaar(e.target.value)} placeholder="gebruikersnaam" />
      </label>
      <label className="mld-breed">toelichting voor de melder
        <input value={toelichting} onChange={(e) => setToelichting(e.target.value)} placeholder="bv. opgelost in 0.19.1, of dubbel van #12" />
      </label>
      <button type="button" className="mld-knop mld-knop--hoofd" onClick={opslaan}>Opslaan</button>
      {fout && <span className="mld-fout">{fout}</span>}
    </div>
  );
}

function Detail({ melding, beheerder, statussen, onVerversen }) {
  const [tekst, setTekst] = useState("");
  const [fout, setFout] = useState("");
  async function stuur(e) {
    e.preventDefault();
    if (!tekst.trim()) return;
    try { await reageer(melding.id, tekst.trim()); setTekst(""); setFout(""); onVerversen(); } catch (err) { setFout(err.message); }
  }
  return (
    <div className="mld-detail" data-testid="melding-detail">
      {melding.beschrijving && <p className="mld-beschrijving">{melding.beschrijving}</p>}
      {melding.toelichting && <p className="mld-toelichting"><strong>Toelichting:</strong> {melding.toelichting}</p>}
      {melding.bijlagen.length > 0 && (
        <div className="mld-bijlagen">
          {melding.bijlagen.map((b) => (
            <a key={b.bestand} href={bestandUrl(b.bestand)} target="_blank" rel="noopener noreferrer" className="mld-bijlage">
              <img src={bestandUrl(b.bestand)} alt={b.omschrijving || "bijlage"} onError={(e) => { e.currentTarget.replaceWith(document.createTextNode("📄 bijlage")); }} />
            </a>
          ))}
        </div>
      )}
      {melding.context && Object.keys(melding.context).length > 0 && (
        <p className="mld-hulp">{Object.entries(melding.context).map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>
      )}
      <div className="mld-gesprek">
        {melding.reacties.map((r, i) => (
          <div key={i} className={"mld-reactie" + (r.auteur === melding.melder ? " is-melder" : "")}>
            <span className="mld-hulp">{r.auteur} · {wanneer(r.wanneer)}</span>
            <div>{r.tekst}</div>
          </div>
        ))}
      </div>
      <form onSubmit={stuur} className="mld-reageer">
        <input value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder="Reageer…" aria-label="Reactie" />
        <button type="submit" className="mld-knop">Stuur</button>
      </form>
      {fout && <p className="mld-fout">{fout}</p>}
      {beheerder && <Behandeling melding={melding} statussen={statussen} onKlaar={onVerversen} />}
    </div>
  );
}

const KOLOMMEN = [
  ["id", "#"], ["status", "Status"], ["soort", "Soort"], ["prioriteit", "Prioriteit"], ["titel", "Titel"],
  ["melder", "Melder"], ["behandelaar", "Behandelaar"], ["gemeld", "Gemeld"],
];

export default function MijnMeldingen({ openId = null, onNieuw, onBeheerder }) {
  const [stand, setStand] = useState(null);
  const [fout, setFout] = useState("");
  const [open, setOpen] = useState(openId);
  const [filter, setFilter] = useState("open");
  const [soort, setSoort] = useState("");
  const [zoek, setZoek] = useState("");
  const [sorteer, setSorteer] = useState({ kolom: "gemeld", richting: "af" });
  const laad = useCallback(() => {
    lijstMeldingen().then((d) => { setStand(d); setFout(""); }).catch((e) => setFout(e.message));
  }, []);
  useEffect(laad, [laad]);
  const beheerder = !!stand?.beheerder;
  useEffect(() => { if (beheerder) onBeheerder?.(true); }, [beheerder, onBeheerder]);
  // Na een reactie of behandeling: opnieuw laden, en de badge in de activiteitenbalk laten tellen.
  const ververs = useCallback(() => { laad(); meldGewijzigd(); }, [laad]);

  if (fout) return <p className="mld-fout" role="alert">{fout}</p>;
  if (!stand) return <p className="mld-hulp">Laden…</p>;
  const statussen = statussenVan(stand);
  const aantal = telMeldingen(stand.meldingen);
  const lijst = filterEnSorteer(stand.meldingen, { status: filter, soort, zoek, sorteer: sorteer.kolom, richting: sorteer.richting });
  const sorteerOp = (kolom) =>
    setSorteer((s) => (s.kolom === kolom ? { kolom, richting: s.richting === "op" ? "af" : "op" } : { kolom, richting: SORTEERBAAR[kolom] || "op" }));
  const leeg = lijst.length === 0 && (
    <p className="mld-hulp">{stand.meldingen.length ? "Geen meldingen met dit filter." : "Nog geen meldingen."}</p>
  );
  const kop = (
    <div className="mld-lijst__kop">
      <h2 className="mld-titel">{beheerder ? "Alle meldingen" : "Mijn meldingen"}</h2>
      {beheerder && (
        <input className="mld-zoek" type="search" value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek in titel, tekst, melder of #nummer" aria-label="Zoeken in meldingen" />
      )}
      <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Welke meldingen">
        <option value="open">openstaand ({aantal.open})</option>
        <option value="alle">alle ({aantal.alle})</option>
        {beheerder && statussen.map((s) => <option key={s} value={s}>{STATUS_LABEL[s] || s} ({aantal[s] || 0})</option>)}
      </select>
      {beheerder && (
        <select value={soort} onChange={(e) => setSoort(e.target.value)} aria-label="Welke soort">
          <option value="">alle soorten</option>
          {SOORTEN.map((s) => <option key={s.waarde} value={s.waarde}>{s.label}</option>)}
        </select>
      )}
      <button type="button" className="mld-knop mld-knop--zacht" onClick={ververs}>Ververs</button>
      {onNieuw && <button type="button" className="mld-knop mld-knop--hoofd" onClick={onNieuw}>+ Melden</button>}
    </div>
  );

  if (beheerder) {
    return (
      <div className="mld-lijst" data-testid="mijn-meldingen">
        {kop}
        <div className="mld-tellers" data-testid="meldingen-tellers">
          {statussen.filter((s) => aantal[s]).map((s) => (
            <button key={s} type="button" className={`mld-status mld-status--${s}` + (filter === s ? " is-gekozen" : "")} onClick={() => setFilter(filter === s ? "open" : s)}
              aria-pressed={filter === s} title={`Alleen ${STATUS_LABEL[s] || s}`}>
              {STATUS_LABEL[s] || s} {aantal[s]}
            </button>
          ))}
        </div>
        {leeg || (
          <table className="mld-tabel" data-testid="meldingen-tabel">
            <thead>
              <tr>
                {KOLOMMEN.map(([kolom, label]) => (
                  <th key={kolom} aria-sort={sorteer.kolom === kolom ? (sorteer.richting === "op" ? "ascending" : "descending") : undefined}>
                    <button type="button" onClick={() => sorteerOp(kolom)} title={`Sorteer op ${label === "#" ? "nummer" : label.toLowerCase()}`}>
                      {label}{sorteer.kolom === kolom ? (sorteer.richting === "op" ? " ▲" : " ▼") : ""}
                    </button>
                  </th>
                ))}
                <th aria-label="Reacties">💬</th>
              </tr>
            </thead>
            <tbody>
              {lijst.map((m) => (
                <React.Fragment key={m.id}>
                  <tr className={"mld-tabel__rij" + (open === m.id ? " is-open" : "")} data-melding={m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
                    <td>{m.id}</td>
                    <td><span className={`mld-status mld-status--${m.status}`}>{STATUS_LABEL[m.status] || m.status}</span></td>
                    <td>{soortLabel(m.soort)}</td>
                    <td>{m.prioriteit || ""}</td>
                    <td className="mld-tabel__titel">
                      <button type="button" className="mld-knop--link" aria-expanded={open === m.id} onClick={(e) => { e.stopPropagation(); setOpen(open === m.id ? null : m.id); }}>{m.titel}</button>
                    </td>
                    <td>{m.melder || ""}</td>
                    <td>{m.behandelaar || ""}</td>
                    <td className="mld-tabel__datum">{wanneer(m.gemeld_op)}</td>
                    <td>{m.reacties.length || ""}</td>
                  </tr>
                  {open === m.id && (
                    <tr className="mld-tabel__detail">
                      <td colSpan={KOLOMMEN.length + 1}><Detail melding={m} beheerder statussen={statussen} onVerversen={ververs} /></td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  return (
    <div className="mld-lijst" data-testid="mijn-meldingen">
      {kop}
      {leeg}
      {lijst.map((m) => (
        <div key={m.id} className={"mld-rij" + (open === m.id ? " is-open" : "")}>
          <button type="button" className="mld-rij__kop" onClick={() => setOpen(open === m.id ? null : m.id)} aria-expanded={open === m.id}>
            <span className={`mld-status mld-status--${m.status}`}>{STATUS_LABEL[m.status] || m.status}</span>
            <span className="mld-rij__titel">#{m.id} {m.titel}</span>
            <span className="mld-hulp">{soortLabel(m.soort)}{m.prioriteit ? ` · ${m.prioriteit}` : ""} · {wanneer(m.gemeld_op)}</span>
            {m.reacties.length > 0 && <span className="mld-hulp">💬 {m.reacties.length}</span>}
          </button>
          {open === m.id && <Detail melding={m} beheerder={false} statussen={statussen} onVerversen={ververs} />}
        </div>
      ))}
    </div>
  );
}
