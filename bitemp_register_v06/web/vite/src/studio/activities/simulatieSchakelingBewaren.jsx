/**
 * simulatieSchakelingBewaren — de knop "Bewaar run" bij de simulatie van een schakeling (plan
 * "Simulaties bewaren in het register"). Wat er bewaard wordt:
 *
 *   - de run: soort schakeling, het project, het schema (als scenario, zolang er geen scenario
 *     boven staat), de motor, wanneer en hoe lang er gerekend is;
 *   - waar hij op draaide (modeldelen, herkend aan hun hash): het schema zoals het was op het
 *     moment van rekenen, en de standen van schakelaars en potmeters;
 *   - wat hij opleverde: de netlijst en de golfvormen, als bestand.
 *
 * Het scherm en de run-store zijn van simulatieSchakeling.jsx; dit bestand leest die store alleen.
 */
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useSchakelingRun } from "./simulatieSchakeling.jsx";
import { werkprojectIdOpServer } from "../projectContext.js";
import { standenSubject, uitkomstAlsCsv } from "../../diagramprofielen/schakeling/runModeldelen.js";
import { bewaarRun } from "../simulatieOpslag.js";

/** De motor zoals hij in de run komt te staan. */
export const MOTOR = "ngspice (eecircuit-engine 1.9.0)";

const knop = { padding: "3px 10px", fontSize: 12, borderRadius: 4, border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-panel-head, #eceef2)", color: "var(--s-fg, #1f2937)", cursor: "pointer" };
const zacht = { fontSize: 12, color: "var(--s-fg-muted, #64748b)" };

/**
 * Waaraan je één toestand van een run herkent: wanneer hij begon, plus hoe vaak er sindsdien
 * verder gerekend is (bedienen terwijl de tijd loopt: `opname.vervolgen`). Een run die na het
 * bewaren een vervolg kreeg, is opnieuw te bewaren.
 * @param {any} opname
 */
export const sleutelVan = (opname) => `${opname?.gestart}#${opname?.vervolgen?.length || 0}`;

/**
 * De run uit de store als invoer voor `bewaarRun`. Bij een run met vervolgen (SIMSCH, 13-12):
 * het modeldeel "standen" is de stand waarmee de run **begon** (`opname.beginstand`), elke
 * bediening onderweg (`opname.stimuli`) is een stap op zijn tijdstip, en elke vervolg-netlijst
 * gaat als bestand mee.
 * @param {ReturnType<typeof useSchakelingRun.getState>} s
 * @param {string} project
 */
export function runUitStore(s, project) {
  const opname = /** @type {any} */ (s).opname;
  const standen = standenSubject(opname.beginstand || s.bedienbaar);
  const stimuli = Array.isArray(opname.stimuli) ? opname.stimuli : [];
  const vervolgen = Array.isArray(opname.vervolgen) ? opname.vervolgen : [];
  const naam = opname.titel || "Schakeling";
  const bestand = String(naam).replace(/[^\w.-]+/g, "_");
  return {
    run: {
      soort: /** @type {const} */ ("schakeling"),
      project,
      scenario: String(s.diagramId),
      scenarionaam: naam,
      motor: MOTOR,
      gestart: opname.gestart,
      duur: Number(s.rekentijd.toFixed(3)),
      simulatietijd: s.duur,
      einde: /** @type {const} */ ("zakelijke-uitkomst"),
      eindtoestand: { leds: Object.fromEntries(s.zichtbaar.map((z) => [z.naam, (s.sterkte[z.id]?.at(-1) ?? 0) > 0.5 ? "aan" : "uit"])) },
      ...(stimuli.length ? { stappen: stimuli.map((st, i) => ({ volgnummer: i + 1, tijd: Number(st.t), plek: String(st.id), mutaties: { naam: st.naam, stand: st.stand } })) } : {}),
    },
    erbij: {
      modeldelen: [
        { rol: /** @type {const} */ ("schakeling"), naam, onderwerp: String(s.diagramId), subject: opname.subject },
        ...(standen ? [{ rol: /** @type {const} */ ("invoer"), naam: `${naam}: standen`, onderwerp: `${s.diagramId}#standen`, subject: standen }] : []),
      ],
      bestanden: [
        { soort: "netlijst", naam: `${bestand}.cir`, tekst: opname.netlijst },
        ...vervolgen.filter((v) => v?.netlijst).map((v, i) => ({ soort: "netlijst", naam: `${bestand}.vervolg-${i + 1}.cir`, tekst: v.netlijst })),
        ...(s.uitkomst ? [{ soort: "golfvorm", naam: `${bestand}.csv`, tekst: uitkomstAlsCsv(s.uitkomst), mediatype: "text/csv" }] : []),
      ],
    },
  };
}

export function BewaarRun() {
  const { status, opname } = useSchakelingRun(useShallow((s) => ({ status: s.status, opname: /** @type {any} */ (s).opname })));
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState("");
  const [bewaard, setBewaard] = useState(/** @type {string|null} */ (null));
  if (status !== "klaar" || !opname) return null;
  const alBewaard = bewaard === sleutelVan(opname);
  const bewaar = async () => {
    // Het project op het moment van bewaren (niet dat van het laatste tekenen), en alleen een
    // project dat op de server staat: het beleid "simulatie volgt het project" kent alleen die,
    // en een run bij een lokaal id zou niemand kunnen teruglezen (proef 13-12).
    const project = werkprojectIdOpServer();
    if (!project) return setMelding("Bewaren kan alleen in een project dat op de server staat. Zet het project eerst op de server.");
    setBezig(true);
    setMelding("");
    try {
      const { run, erbij } = runUitStore(useSchakelingRun.getState(), project);
      const r = await bewaarRun(run, erbij);
      setBewaard(sleutelVan(useSchakelingRun.getState().opname));
      setMelding(`Bewaard${r.runId != null ? ` als run ${r.runId}` : ""}: ${r.bestanden} bestanden, ${r.nieuweModeldelen} nieuw vastgelegd, ${r.hergebruikt} al bekend (zelfde stand als een eerdere run).`);
    } catch (e) {
      setMelding(String(e?.message || e));
    } finally {
      setBezig(false);
    }
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "2px 12px 6px", flexWrap: "wrap" }} data-testid="simulatie-schakeling-bewaren">
      <button type="button" data-testid="simulatie-schakeling-bewaar" style={knop} disabled={bezig || alBewaard} onClick={bewaar} title="Bewaart deze run in het register: het schema en de standen waarop hij draaide, de netlijst en de golfvormen">
        {bezig ? "Bewaart…" : alBewaard ? "Bewaard" : "Bewaar run"}
      </button>
      <span style={zacht} data-testid="simulatie-schakeling-bewaar-melding">
        {melding}
      </span>
    </div>
  );
}
