// @ts-check
/**
 * digitaleChips — het gedrag van een digitale chip als toestandsdiagram (Schakeling 1.37.0, stap 3a
 * van het plan Digitale onderdelen; vorm afgestemd met SIMSCH, 16-12).
 *
 * Een onderdeeldefinitie kan naar een toestandsdiagram (profiel statemachine) wijzen: eigenschap
 * `toestandsdiagram`, plus `schmitt` (de pinnen met een schmitt-trigger, bv. "clk"). De live motor
 * rekent de chip dan uit dat diagram in plaats van uit zijn gedragsmodel. **Het gedragsmodel in de
 * netlijst blijft het contract** (besluit Mark 14-12): ngspice rekent het, en zonder diagram rekent
 * de live motor ermee zoals altijd.
 *
 *   const { chips, meldingen, bronnen } = digitaleChips(elements, netlijst, modelVan);
 *   leidAf(netlijst, { chips });
 *
 * **Welk subcircuit.** Een diagram hoort bij een `.subckt` uit het model van de chip (het ingebouwde
 * model uit chipmodellen.js of `simModel` van de definitie): het subcircuit waarvan de poorten de
 * signalen van het diagram zijn. Bij de 4017 is dat CNT4017; bij de 4013 de helft DFF4013H (een
 * diagram per flipflop: het profiel statemachine kent geen parallelle regio's).
 *
 * **Welke pinnen.** Signaalnamen in het diagram zijn de poorten van het subcircuit, in kleine
 * letters. Wat het diagram zet (`q0 = true`) is een uitgang; wat het alleen leest is een ingang. Iets
 * dat het diagram zet maar geen poort is, is een eigen variabele (een teller). Iets dat het alleen
 * leest en geen poort is, is een fout. VDD en VSS doet de motor zelf.
 *
 * **Nooit een fout** (verzoek SIMSCH): wat niet lukt wordt een melding `{subckt, onderdeel, reden}`
 * en die chip rekent uit zijn gedragsmodel. Alleen subcircuits die in de netlijst staan doen mee
 * (`elements` is het hele project). Wijzen twee definities met een ander diagram naar hetzelfde
 * subcircuit, dan krijgt dat subcircuit geen diagram en een melding.
 *
 * **Waar het diagram vandaan komt** bepaalt de aanroeper met `modelVan(verwijzing)`: de store van het
 * profiel statemachine in het open project, of een gebruikt project (`projectId`). Staat de definitie
 * in een gebruikt project en wijst ze naar een diagram zonder `projectId`, dan staat dat diagram in
 * hetzelfde gebruikte project.
 *
 * **Waar een chip uit rekende** staat in `bronnen`, per subcircuit: het onderdeel, de verwijzing en het
 * diagram zoals het gelezen is. "Bewaar run" legt dat vast; het diagram kan later veranderen.
 *
 * Puur.
 */
import { leesToestandsmachine } from "../../simulatie/toestandsmachine.js";
import { vertaalNaarJs } from "../../simulatie/toestandsmachineNaarJs.js";
import { keurChip } from "./simulatie/toestandsmodel/digitaal.js";
import { definitieVan, definitieRefVan } from "./bibliotheek/definitie.js";
import { chipmodelVoor } from "./chipmodellen.js";
import { diagramSubject } from "./runModeldelen.js";

/** Het profiel van een toestandsdiagram (de sleutel in een project, zoals schakeling05). */
const STATEMACHINE = "statemachine05";

/** Woorden in CEL die geen signaal zijn. */
const GEEN_SIGNAAL = new Set(["true", "false", "null", "when", "in", "else"]);

/**
 * De `.subckt`-regels van een tekst: naam (hoofdletters) → poorten (kleine letters).
 * @param {string} tekst
 * @returns {Map<string, string[]>}
 */
export function subcircuitsIn(tekst) {
  /** @type {Map<string, string[]>} */
  const uit = new Map();
  for (const r of String(tekst || "").split(/\r?\n/)) {
    const m = /^\s*\.subckt\s+(\S+)\s*(.*)$/i.exec(r);
    if (!m) continue;
    const poorten = m[2].split(/\s+/).filter((p) => p && !p.includes("=")).map((p) => p.toLowerCase());
    uit.set(m[1].toUpperCase(), poorten);
  }
  return uit;
}

/** De namen die in een CEL-uitdrukking staan (geen functies, geen tekst tussen aanhalingstekens). */
function namenIn(cel) {
  const zonderTekst = String(cel || "").replace(/"[^"]*"|'[^']*'/g, " ");
  return [...zonderTekst.matchAll(/\b([A-Za-z_][\w]*)\b(?!\s*\()/g)].map((m) => m[1]).filter((n) => !GEEN_SIGNAAL.has(n));
}

/**
 * Wat een machine leest en wat ze zet.
 * @param {import("../../simulatie/toestandsmachine.js").Machine} machine
 * @returns {{gelezen: Set<string>, gezet: Set<string>}}
 */
export function signalenVan(machine) {
  const gelezen = new Set();
  const gezet = new Set();
  const effect = (lijst) => {
    for (const e of lijst || []) {
      if ("zet" in e) { gezet.add(e.zet); namenIn(e.cel).forEach((n) => gelezen.add(n)); }
      else if ("tel" in e) gezet.add(e.tel);
    }
  };
  const transitie = (t) => {
    for (const tr of t.triggers || []) if ("when" in tr) namenIn(tr.when).forEach((n) => gelezen.add(n));
    if (t.guard && t.guard !== "else") namenIn(t.guard).forEach((n) => gelezen.add(n));
    effect(t.effect);
  };
  for (const w of machine.whens || []) namenIn(w).forEach((n) => gelezen.add(n));
  for (const k of Object.values(machine.knopen)) {
    effect(k.entry);
    effect(k.exit);
    (k.intern || []).forEach(transitie);
    (k.uit || []).forEach(transitie);
  }
  return { gelezen, gezet };
}

/**
 * Kiest het subcircuit voor een diagram en verdeelt de signalen over lezen en zetten.
 * @param {{gelezen: Set<string>, gezet: Set<string>}} signalen
 * @param {Map<string, string[]>} kandidaten - subcircuits van de chip die in de netlijst staan
 * @returns {{subckt: string, lees: string[], uit: string[]} | {reden: string}}
 */
export function kiesSubcircuit({ gelezen, gezet }, kandidaten) {
  /** @type {{subckt: string, lees: string[], uit: string[], poorten: number}[]} */
  const passend = [];
  const redenen = [];
  for (const [subckt, alle] of kandidaten) {
    const poorten = new Set(alle.filter((p) => p !== "vdd" && p !== "vss"));
    const uit = [...gezet].filter((n) => poorten.has(n));
    const lees = [...gelezen].filter((n) => poorten.has(n) && !gezet.has(n));
    const onbekend = [...gelezen].filter((n) => !poorten.has(n) && !gezet.has(n));
    if (!uit.length) { redenen.push(`${subckt}: het diagram zet geen van de poorten (${[...poorten].join(" ")})`); continue; }
    if (onbekend.length) { redenen.push(`${subckt}: ${onbekend.join(", ")} is geen poort en wordt nergens gezet`); continue; }
    passend.push({ subckt, lees, uit, poorten: poorten.size });
  }
  if (!passend.length) return { reden: redenen.length ? redenen.join("; ") : "het model van de chip heeft geen .subckt in de netlijst" };
  passend.sort((a, b) => a.poorten - b.poorten);
  const { subckt, lees, uit } = passend[0];
  return { subckt, lees, uit };
}

/** De verwijzing naar het diagram, met het project van de definitie als het daar staat. */
function diagramRef(waarde, definitieProject) {
  if (!waarde) return null;
  const obj = typeof waarde === "object" ? waarde : { diagramId: String(waarde) };
  if (!obj.diagramId) return null;
  const projectId = obj.projectId || definitieProject || null;
  return { ...(projectId ? { projectId } : {}), profielId: obj.profielId || STATEMACHINE, diagramId: obj.diagramId };
}

/**
 * @typedef {{subckt: string, onderdeel: string, reden: string}} Melding
 * @typedef {import("./simulatie/toestandsmodel/digitaal.js").Chip} Chip
 * @typedef {{onderdeel: string, naam: string, schmitt: string[], ref: {projectId?: string, profielId: string, diagramId: string},
 *   subject: {elements: Record<string, any>, volgorde: string[], diagrams: Record<string, any>}}} Bron - waar een chip uit rekent
 */

/**
 * De chips met een toestandsdiagram in een netlijst.
 * @param {Record<string, any>} elements - het model van de schakeling (het hele project mag)
 * @param {string} netlijst - de netlijst die de motor rekent (van `naarSpice`)
 * @param {(ref: {projectId?: string, profielId: string, diagramId: string}) => ({elements: any, diagrams: any} | null)} modelVan
 * @returns {{chips: Record<string, Chip>, meldingen: Melding[], bronnen: Record<string, Bron>}}
 */
export function digitaleChips(elements, netlijst, modelVan) {
  /** @type {Record<string, Chip>} */
  const chips = {};
  /** @type {Melding[]} */
  const meldingen = [];
  /** @type {Record<string, Bron>} */
  const bronnen = {};
  const inNetlijst = subcircuitsIn(netlijst);
  // Welke onderdelen meedraaien: hun X-regel staat in de netlijst.
  const xRegels = new Set(String(netlijst || "").split(/\r?\n/).map((r) => /^\s*X(\S+)\s/i.exec(r)?.[1]?.toUpperCase()).filter(Boolean));
  const refVan = (e) => String(e.data?.referentie || e.naam || e.id).replace(/\+/g, "P").replace(/[-−]/g, "M").replace(/[^A-Za-z0-9_]/g, "_").replace(/^(\d)/, "N$1").toUpperCase();
  /** subckt → de sleutel van het diagram dat er al op zit (of null bij een botsing) */
  /** @type {Map<string, string|null>} */
  const gezien = new Map();
  /** @type {Set<string>} gedaan per behuizing */
  const gedaan = new Set();

  for (const e of Object.values(elements || {})) {
    if (!e || e.elementType === "pootje" || e.elementType === "draad" || e.elementType === "onderdeeldefinitie") continue;
    const behuizing = e.data?.behuizing || e.id;
    if (gedaan.has(behuizing)) continue;
    const def = definitieVan(e, elements);
    if (!def?.data?.toestandsdiagram) continue;
    gedaan.add(behuizing);
    const bron = elements[behuizing] || e;
    if (!xRegels.has(refVan(bron))) continue;
    const onderdeel = String(bron.data?.referentie || bron.naam || bron.id);
    const melding = (subckt, reden) => meldingen.push({ subckt, onderdeel, reden });

    const modelTekst = def.data?.simModel || chipmodelVoor(bron)?.tekst || "";
    const kandidaten = new Map([...subcircuitsIn(modelTekst)].filter(([n]) => inNetlijst.has(n)));
    const ref = diagramRef(def.data.toestandsdiagram, definitieRefVan(bron, elements)?.projectId);
    const eerste = [...kandidaten.keys()][0] || "";
    if (!ref) { melding(eerste, "de verwijzing naar het toestandsdiagram is onleesbaar"); continue; }
    const model = modelVan(ref);
    if (!model) { melding(eerste, `het toestandsdiagram ${ref.diagramId} is niet gevonden (of nog niet geladen)`); continue; }

    let machine;
    try {
      ({ machine } = leesToestandsmachine(model, ref.diagramId));
    } catch (err) {
      melding(eerste, `het toestandsdiagram is niet te lezen: ${/** @type {Error} */ (err).message}`);
      continue;
    }
    const keus = kiesSubcircuit(signalenVan(machine), kandidaten);
    if ("reden" in keus) { melding(eerste, keus.reden); continue; }
    const { subckt, lees, uit } = keus;

    const sleutel = JSON.stringify([ref.projectId || "", ref.profielId, ref.diagramId]);
    if (gezien.has(subckt)) {
      if (gezien.get(subckt) !== sleutel) {
        if (gezien.get(subckt) !== null) melding(subckt, "twee definities wijzen met een ander toestandsdiagram naar dit subcircuit; het rekent uit zijn gedragsmodel");
        gezien.set(subckt, null);
        delete chips[subckt];
        delete bronnen[subckt];
      }
      continue;
    }
    gezien.set(subckt, sleutel);

    try {
      const v = vertaalNaarJs(machine, { lees, uit });
      const schmitt = String(def.data?.schmitt || "").toLowerCase().split(/[\s,;]+/).filter(Boolean);
      chips[subckt] = keurChip(subckt, { soort: `${def.naam || subckt} (toestandsdiagram)`, lees: v.lees, uit: v.uit, schmitt, lengte: v.lengte, js: v.js });
      bronnen[subckt] = { onderdeel, naam: String(def.naam || subckt), schmitt, ref, subject: diagramSubject(model, ref.diagramId) };
      for (const m of v.meldingen) melding(subckt, m);
    } catch (err) {
      melding(subckt, /** @type {Error} */ (err).message);
      gezien.set(subckt, null);
    }
  }
  return { chips, meldingen, bronnen };
}
