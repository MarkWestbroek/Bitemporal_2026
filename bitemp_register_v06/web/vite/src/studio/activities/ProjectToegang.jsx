/**
 * ProjectToegang — wie mag dit project lezen of wijzigen (plan 2026-10-12 Gebruikers
 * uitnodigen §5: "alles dicht tenzij", rechten op niveau model). Zichtbaar voor de eigenaar
 * en beheerders, in "Van server ophalen…" onder het project.
 *
 * De eigenaar en beheerders mogen altijd alles; hier staan de overige rijen: een
 * gebruikersnaam of "*" (iedereen die is ingelogd) met lezen of schrijven. Schrijven vraagt
 * daarnaast minstens de rol modelleur. Opslaan vervangt alle rijen.
 *
 * Gebruikersnaam (16-11): vrij te typen, met de bestaande gebruikers als keuzelijst (datalist uit
 * GET /api/gebruikers). Die lijst is alleen voor beheerders; een eigenaar zonder beheerdersrol
 * typt de naam zoals voorheen. Een naam die niet bestaat, krijgt een waarschuwing.
 */
import React, { useEffect, useState } from "react";
import { haalToegangOp, zetToegang, toegangVoorOpslaan, opCentraleAls } from "./projectSync.js";
import { apiBase } from "../studioUtils";
import { centraleInstanties } from "../sync/centrale.js";
import { soortSubject, vasteRijTekst } from "./toegangSubject.js";

const invoer = { font: "inherit", fontSize: 12, padding: "2px 6px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 6, background: "var(--s-bg, transparent)", color: "inherit" };

export default function ProjectToegang({ project, knop, onKlaar, opCentrale = false }) {
  const [rijen, setRijen] = useState(null);
  const [eigenaar, setEigenaar] = useState("");
  const [fout, setFout] = useState("");
  const [bewaard, setBewaard] = useState(false);
  const [gebruikers, setGebruikers] = useState(null); // gebruikersnamen (alleen voor beheerders), anders null

  useEffect(() => {
    let weg = false;
    // Op de centrale zijn de subjecten `naam@instantie`; de eigen gebruikerslijst zegt daar niets over.
    if (opCentrale) return undefined;
    fetch(`${apiBase()}/api/gebruikers`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (!weg && Array.isArray(d)) setGebruikers(d.map((g) => g.gebruikersnaam).filter(Boolean).sort((a, b) => a.localeCompare(b, "nl")));
      })
      .catch(() => {});
    return () => {
      weg = true;
    };
  }, [opCentrale]);
  const lijstId = `project-toegang-gebruikers-${project.id}`;
  // Is deze server een centrale, dan kunnen ook gebruikers van een gekoppelde instantie toegang
  // krijgen: `naam@instantie`, of `*@instantie` voor de hele instantie (plan 2026-11-30, stap 6).
  const [instanties, setInstanties] = useState(null); // namen, of null = (nog) onbekend
  useEffect(() => {
    let weg = false;
    if (opCentrale) return undefined; // vanaf een instantie weten we niet welke instanties de centrale kent
    centraleInstanties().then((d) => { if (!weg) setInstanties(d.instanties.map((i) => i.naam)); });
    return () => { weg = true; };
  }, [opCentrale]);
  const soort = (s) => soortSubject(s, { gebruikers, instanties });
  const onbekend = (s) => soort(s).onbekend !== "";

  useEffect(() => {
    opCentraleAls(opCentrale, () => haalToegangOp(project.id))
      .then((d) => {
        setEigenaar(d?.eigenaar || "");
        setRijen((d?.toegang || []).map((r) => ({ subject: r.subject, recht: r.recht })));
      })
      .catch((e) => setFout(e?.message || String(e)));
  }, [project.id, opCentrale]);

  const zet = (i, deel) => { setBewaard(false); setRijen(rijen.map((r, j) => (j === i ? { ...r, ...deel } : r))); };
  const iedereen = rijen?.find((r) => r.subject === "*");

  async function opslaan() {
    setFout("");
    try {
      await opCentraleAls(opCentrale, () => zetToegang(project.id, toegangVoorOpslaan(rijen)));
      setBewaard(true);
    } catch (e) {
      setFout(e?.message || String(e));
    }
  }

  return (
    <div data-testid="project-toegang" style={{ padding: "8px 10px", margin: "2px 0 8px", border: "1px solid var(--s-border, #e2e8f0)", borderRadius: 8, fontSize: 12 }}>
      <div style={{ marginBottom: 6, opacity: 0.85 }}>
        Toegang tot <strong>{project.naam}</strong>. Zonder rij ziet iemand dit project niet.
        {eigenaar ? <> Eigenaar <strong>{eigenaar}</strong> en beheerders mogen altijd alles.</> : <> Beheerders mogen altijd alles.</>}
        {opCentrale && (
          <div style={{ marginTop: 4 }} data-testid="toegang-centrale-uitleg">
            Op de centrale: <code>naam@instantie</code> voor één gebruiker van een andere instantie, <code>*@instantie</code> voor
            die hele instantie. Een gewone naam of <code>*</code> zijn de accounts van de centrale zelf.
          </div>
        )}
      </div>
      {fout && <div role="alert" style={{ color: "var(--s-danger, #dc2626)", marginBottom: 6 }}>{fout}</div>}
      {rijen === null && !fout && <div style={{ opacity: 0.7 }}>Laden…</div>}
      {rijen && (
        <>
          {rijen.length === 0 && <div style={{ opacity: 0.7, marginBottom: 6 }}>Nog niemand anders.</div>}
          {rijen.map((r, i) => (
            <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 4 }}>
              {vasteRijTekst(r.subject)
                ? <span style={{ flex: 1, ...(onbekend(r.subject) ? { color: "#b45309" } : {}) }} data-subject={r.subject}>{vasteRijTekst(r.subject)}</span>
                : <input style={{ ...invoer, flex: 1, ...(onbekend(r.subject) ? { borderColor: "#d97706" } : {}) }} value={r.subject}
                    placeholder={gebruikers ? "kies of typ een gebruikersnaam" : "gebruikersnaam"} aria-label="Gebruikersnaam"
                    list={gebruikers ? lijstId : undefined}
                    title={soort(r.subject).onbekend === "instantie" ? "Deze instantie is niet aan deze centrale gekoppeld" : onbekend(r.subject) ? "Geen bestaande gebruiker met deze naam" : undefined}
                    onChange={(e) => zet(i, { subject: e.target.value })} />}
              <select style={invoer} value={r.recht} aria-label="Recht" onChange={(e) => zet(i, { recht: e.target.value })}>
                <option value="lezen">lezen</option>
                <option value="schrijven">schrijven</option>
              </select>
              <button type="button" style={knop} aria-label="Rij verwijderen" onClick={() => { setBewaard(false); setRijen(rijen.filter((_, j) => j !== i)); }}>×</button>
            </div>
          ))}
          {gebruikers && (
            <datalist id={lijstId}>
              {gebruikers.map((g) => <option key={g} value={g} />)}
            </datalist>
          )}
          {rijen.some((r) => soort(r.subject).onbekend === "gebruiker") && (
            <div style={{ color: "#b45309", marginBottom: 4 }}>Een of meer namen horen niet bij een bestaande gebruiker.</div>
          )}
          {rijen.some((r) => soort(r.subject).onbekend === "instantie") && (
            <div style={{ color: "#b45309", marginBottom: 4 }} data-testid="toegang-onbekende-instantie">
              Een of meer rijen noemen een instantie die niet aan deze centrale is gekoppeld{instanties?.length ? ` (gekoppeld: ${instanties.join(", ")})` : ""}.
            </div>
          )}
          {!opCentrale && instanties?.length > 0 && (
            <div style={{ opacity: 0.8, marginBottom: 4 }} data-testid="toegang-instanties-uitleg">
              Iemand van een andere instantie: typ <code>naam@{instanties[0]}</code>. Die gebruiker staat niet in de lijst hier; zijn eigen
              instantie staat voor hem in.
            </div>
          )}
          <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap", alignItems: "center" }}>
            <button type="button" style={knop} onClick={() => { setBewaard(false); setRijen([...rijen, { subject: "", recht: "schrijven" }]); }}>+ gebruiker</button>
            {!iedereen && <button type="button" style={knop} onClick={() => { setBewaard(false); setRijen([...rijen, { subject: "*", recht: "lezen" }]); }}>+ iedereen</button>}
            {(instanties || []).filter((i) => !rijen.some((r) => r.subject === `*@${i}`)).map((i) => (
              <button key={i} type="button" style={knop} title={`Iedereen van ${i} die naar de centrale mag`}
                onClick={() => { setBewaard(false); setRijen([...rijen, { subject: `*@${i}`, recht: "lezen" }]); }}>+ iedereen van {i}</button>
            ))}
            <span style={{ flex: 1 }} />
            {bewaard && <span role="status" style={{ color: "#15803d" }}>Opgeslagen</span>}
            <button type="button" style={{ ...knop, fontWeight: 600 }} onClick={opslaan}>Opslaan</button>
            <button type="button" style={knop} onClick={onKlaar}>Sluiten</button>
          </div>
        </>
      )}
    </div>
  );
}
