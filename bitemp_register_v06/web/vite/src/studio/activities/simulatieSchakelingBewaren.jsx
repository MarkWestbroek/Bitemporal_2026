/**
 * simulatieSchakelingBewaren — de knop "Bewaar run" bij de simulatie van een schakeling (plan
 * "Simulaties bewaren in het register"). Wat er bewaard wordt:
 *
 *   - de run: soort schakeling, het project, het schema (als scenario, zolang er geen scenario
 *     boven staat), de motor, wanneer en hoe lang er gerekend is;
 *   - waar hij op draaide (modeldelen, herkend aan hun hash): het schema zoals het was op het
 *     moment van rekenen, de standen van schakelaars en potmeters, en bij een live run de
 *     toestandsdiagrammen waar digitale chips uit rekenden;
 *   - wat hij opleverde: de netlijst en de golfvormen, als bestand.
 *
 * Het scherm en de run-store zijn van simulatieSchakeling.jsx; dit bestand leest die store alleen.
 */
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useSchakelingRun } from "./simulatieSchakeling.jsx";
import { werkprojectIdOpServer } from "../projectContext.js";
import { chipsBewaren, standenSubject, uitkomstAlsCsv } from "../../diagramprofielen/schakeling/runModeldelen.js";
import { bewaarRun } from "../simulatieOpslag.js";

/** De motor zoals hij in de run komt te staan. */
export const MOTOR = "ngspice (eecircuit-engine 1.9.0)";

/**
 * De motor van deze run: ngspice, of het toestandsmodel van de live motor (SIMSCH, 13-12; de
 * opname draagt dan `motor: "toestandsmodel"`), met zijn monsterfrequentie.
 */
const isLive = (opname) => opname?.motor === "toestandsmodel";
const motorVan = (s, opname) => (isLive(opname) ? `toestandsmodel (Omnium, live${/** @type {any} */ (s).live?.fs ? `, ${Math.round(/** @type {any} */ (s).live.fs)} Hz` : ""})` : MOTOR);

const knop = { padding: "3px 10px", fontSize: 12, borderRadius: 4, border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-panel-head, #eceef2)", color: "var(--s-fg, #1f2937)", cursor: "pointer" };
const zacht = { fontSize: 12, color: "var(--s-fg-muted, #64748b)" };

/**
 * Waaraan je één toestand van een run herkent: wanneer hij begon, op welke tijdstippen er
 * bediend is (`opname.vervolgen`) en tot waar hij gerekend is (`gerekendTot`). Een run die na
 * het bewaren een vervolg kreeg, of alleen vanzelf doorliep (SIMSCH, 13-12: de simulatie rekent
 * tijdens het afspelen bij zonder dat er een vervolg bij komt), is opnieuw te bewaren. De
 * tijdstippen en niet het aantal: wie terugspoelt en opnieuw bedient houdt soms evenveel
 * vervolgen over, met een andere inhoud.
 * @param {any} opname
 * @param {number} [gerekendTot] - het eind van de uitkomst (s)
 */
export const sleutelVan = (opname, gerekendTot = 0) => `${opname?.gestart}#${(opname?.vervolgen || []).map((v) => v?.vanaf).join(",")}#${gerekendTot || 0}`;
/** Dezelfde run, afgezien van hoe ver hij vanzelf is doorgelopen. */
const zonderEind = (sleutel) => String(sleutel || "").replace(/#[^#]*$/, "");

/** Het eind van de run in simulatietijd: tot waar gerekend is, niet de breedte van het eerste stuk. */
const eindVan = (s) => Number(/** @type {any} */ (s).gerekendTot) || s.uitkomst?.tijd?.at(-1) || s.duur;

/**
 * Een vervolg-netlijst met op de tweede regel (de eerste is in SPICE de titel) van wanneer tot
 * wanneer ze gold. De `.tran`-duur in de tekst is alleen de lengte van het stuk van toen; wie
 * narekent, rekent elke netlijst over haar eigen interval.
 */
function metInterval(tekst, van, tot, live = false) {
  const regels = String(tekst).split("\n");
  // Een live run (toestandsmodel): de netlijst heeft geen `.ic`, de toestand zat in de motor. Dan
  // zegt de regel dat ze niet los na te rekenen is; de golfvorm is wat er gerekend is.
  regels.splice(1, 0, live
    ? `* Omnium: deze netlijst gold van t=${van} s tot t=${tot} s op de live motor (toestandsmodel); ze heeft geen begintoestand en is niet los na te rekenen.`
    : `* Omnium: deze netlijst gold van t=${van} s tot t=${tot} s; reken haar over dat interval (de .tran-duur hieronder is de stuklengte van toen).`);
  return regels.join("\n");
}

/**
 * De run uit de store als invoer voor `bewaarRun`. Bij een run met vervolgen (SIMSCH, 13-12):
 * het modeldeel "standen" is de stand waarmee de run **begon** (`opname.beginstand`), elke
 * bediening onderweg (`opname.stimuli`) is een stap op zijn tijdstip, en elke vervolg-netlijst
 * gaat als bestand mee, met erin van wanneer tot wanneer ze gold. De simulatietijd is het eind
 * van de uitkomst (`gerekendTot`): een run die doorliep is langer dan zijn eerste stuk.
 * Narekenen uit de netlijsten kan een fractie afwijken van de bewaarde golfvorm: de Studio
 * herstartte onderweg per stuk vanaf de knoopspanningen (SIMSCH mat 1,16377 tegen 1,16376 s).
 * Een live run (toestandsmodel) is helemaal niet uit de netlijsten na te rekenen: de motor
 * heet dan zo in de run, en elke vervolg-netlijst zegt het zelf.
 * Is er een ijking (de stemtabel cv → frequentie van SIMSCH, `s.ijking`), dan gaat die mee als
 * `<bestand>.ijking.json`, met `gebruikt` (stuurt de midi via de tabel, `s.geijkt`). Soort
 * `invoer` als de midi hem gebruikt (dan bepaalt hij wat de schakeling krijgt), anders `overig`.
 * Rekende een digitale chip uit zijn toestandsdiagram (alleen live), dan is dat diagram een
 * modeldeel (rol `onderdeeldefinitie`): de netlijst bevat alleen het gedragsmodel. Welke chip uit
 * welk diagram rekende, met de vertaling en de meldingen, staat in `<bestand>.chips.json`.
 * @param {ReturnType<typeof useSchakelingRun.getState>} s
 * @param {string} project
 */
export function runUitStore(s, project) {
  const opname = /** @type {any} */ (s).opname;
  const ijking = /** @type {any} */ (s).ijking;
  const standen = standenSubject(opname.beginstand || s.bedienbaar);
  const stimuli = Array.isArray(opname.stimuli) ? opname.stimuli : [];
  const vervolgen = Array.isArray(opname.vervolgen) ? opname.vervolgen : [];
  const eind = eindVan(s);
  const chips = chipsBewaren(isLive(opname) ? s.chips : null);
  const metNetlijst = vervolgen.filter((v) => v?.netlijst);
  const naam = opname.titel || "Schakeling";
  const bestand = String(naam).replace(/[^\w.-]+/g, "_");
  return {
    run: {
      soort: /** @type {const} */ ("schakeling"),
      project,
      scenario: String(s.diagramId),
      scenarionaam: naam,
      motor: motorVan(s, opname),
      gestart: opname.gestart,
      duur: Number(s.rekentijd.toFixed(3)),
      simulatietijd: Number(Number(eind).toFixed(6)),
      einde: /** @type {const} */ ("zakelijke-uitkomst"),
      eindtoestand: { leds: Object.fromEntries(s.zichtbaar.map((z) => [z.naam, (s.sterkte[z.id]?.at(-1) ?? 0) > 0.5 ? "aan" : "uit"])) },
      ...(stimuli.length ? { stappen: stimuli.map((st, i) => ({ volgnummer: i + 1, tijd: Number(st.t), plek: String(st.id), mutaties: { naam: st.naam, stand: st.stand } })) } : {}),
    },
    erbij: {
      modeldelen: [
        { rol: /** @type {const} */ ("schakeling"), naam, onderwerp: String(s.diagramId), subject: opname.subject },
        ...(standen ? [{ rol: /** @type {const} */ ("invoer"), naam: `${naam}: standen`, onderwerp: `${s.diagramId}#standen`, subject: standen }] : []),
        ...chips.modeldelen,
      ],
      bestanden: [
        { soort: "netlijst", naam: `${bestand}.cir`, tekst: opname.netlijst },
        ...metNetlijst.map((v, i) => ({ soort: "netlijst", naam: `${bestand}.vervolg-${i + 1}.cir`, tekst: metInterval(v.netlijst, v.vanaf, metNetlijst[i + 1]?.vanaf ?? eind, isLive(opname)) })),
        ...(s.uitkomst ? [{ soort: "golfvorm", naam: `${bestand}.csv`, tekst: uitkomstAlsCsv(s.uitkomst), mediatype: "text/csv" }] : []),
        ...(chips.overzicht ? [{ soort: chips.modeldelen.length ? "invoer" : "overig", naam: `${bestand}.chips.json`, tekst: JSON.stringify(chips.overzicht, null, 2), mediatype: "application/json" }] : []),
        ...(ijking ? [{ soort: s.geijkt ? "invoer" : "overig", naam: `${bestand}.ijking.json`, tekst: JSON.stringify({ ...ijking, gebruikt: !!s.geijkt }, null, 2), mediatype: "application/json" }] : []),
      ],
    },
  };
}

export function BewaarRun() {
  const { status, opname, gerekendTot } = useSchakelingRun(useShallow((s) => ({ status: s.status, opname: /** @type {any} */ (s).opname, gerekendTot: /** @type {any} */ (s).gerekendTot })));
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState("");
  const [bewaard, setBewaard] = useState(/** @type {string|null} */ (null));
  if (status !== "klaar" || !opname) return null;
  const alBewaard = bewaard === sleutelVan(opname, gerekendTot);
  // Bewaard, en daarna alleen vanzelf doorgelopen (het afspelen rekent bij): de bewaarde run is
  // korter dan wat er nu ligt. Geen nieuwe run, wel opnieuw te bewaren.
  const liepDoor = !alBewaard && bewaard != null && zonderEind(bewaard) === zonderEind(sleutelVan(opname, gerekendTot));
  const bewaar = async () => {
    // Het project op het moment van bewaren (niet dat van het laatste tekenen), en alleen een
    // project dat op de server staat: het beleid "simulatie volgt het project" kent alleen die,
    // en een run bij een lokaal id zou niemand kunnen teruglezen (proef 13-12).
    const project = werkprojectIdOpServer();
    if (!project) return setMelding("Bewaren kan alleen in een project dat op de server staat. Zet het project eerst op de server.");
    setBezig(true);
    setMelding("");
    try {
      // Eén momentopname van de store: wat bewaard wordt en de sleutel horen bij dezelfde stand,
      // ook als de simulatie tijdens het bewaren doorrekent.
      const stand = useSchakelingRun.getState();
      const { run, erbij } = runUitStore(stand, project);
      const r = await bewaarRun(run, erbij);
      setBewaard(sleutelVan(/** @type {any} */ (stand).opname, /** @type {any} */ (stand).gerekendTot));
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
        {bezig ? "Bewaart…" : alBewaard ? "Bewaard" : liepDoor ? "Bewaar opnieuw" : "Bewaar run"}
      </button>
      <span style={zacht} data-testid="simulatie-schakeling-bewaar-melding">
        {melding}
      </span>
    </div>
  );
}
