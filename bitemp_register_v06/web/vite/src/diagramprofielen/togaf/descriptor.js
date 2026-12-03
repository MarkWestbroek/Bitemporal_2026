// @ts-check
/**
 * togaf — het TOGAF Enterprise Metamodel als M2-profiel (opdracht Mark via OMNIUM-UI, 03-12-2026).
 *
 * De inhoud staat als data in `metamodel.js`; hier wordt die een descriptor:
 *  - elke entiteit een klassevak in de kleur van zijn domein, met facet `domein` (algemeen,
 *    business, data, applicatie, technologie) en een taakbalkgroep per domein;
 *  - het abstracte `togaf-entiteit` draagt "komt overeen met": een element-verwijzing naar een
 *    element in een ArchiMate-model (archimate05 of archimate4) met koppelsoort "komt overeen met", dus een
 *    afgeleid kruisverband. Per entiteit beperkt tot de passende ArchiMate-typen;
 *  - elke genoemde associatie een eigen relatiesoort ("creates", "influences", …) met een
 *    verbindingsregel per paar uit het metamodel, de naam als label op de lijn;
 *  - de realisaties als één relatiesoort "realizes" (stippel + holle driehoek), de naamloze
 *    associatie Service Quality — Contract als "associatie";
 *  - een kader voor de domeinvakken op het diagram (alleen weergave).
 *
 * Los profiel, niet verweven met ArchiMate (besluit Mark 03-12). Nieuwe typen of relaties
 * betekenen een versieverhoging (render-svc/profielVersies.vast.json).
 */
import { KLEUR_VELD, BOUNDARY, stereotypeLabel } from "../uml2Basis.js";
import { DOMEINEN, DOMEIN_KLEUR, ENTITEITEN, ARCHIMATE, RELATIES, REALISATIES, ASSOCIATIES, relatieId } from "./metamodel.js";

export const TOGAF_ID = "togaf";

/** De ArchiMate-profielen in een project (render-svc/studioProfielen.js): 3.2 en 4. */
export const ARCHIMATE_PROFIEL = "archimate05";
export const ARCHIMATE_PROFIELEN = [ARCHIMATE_PROFIEL, "archimate4"];

/** Koppelsoort van het kruisverband naar ArchiMate. */
export const KOPPELSOORT = "komt overeen met";

const BASIS_ID = "togaf-entiteit";

/** Knoptekst: "Logical Technology Component" → "Log. Tech Comp."; korte labels blijven heel. */
const kortLabel = (label) =>
  label
    .replace("Logical", "Log.")
    .replace("Physical", "Phys.")
    .replace("Application", "App")
    .replace("Technology", "Tech")
    .replace("Component", "Comp.")
    .replace("Organization", "Org.")
    .replace("Information", "Info");

/** @param {string[]} [elementTypes] */
const overeenkomst = (elementTypes) => ({
  key: "archimate",
  label: "komt overeen met (ArchiMate)",
  datatype: "element-verwijzing",
  profielen: ARCHIMATE_PROFIELEN,
  ...(elementTypes ? { elementTypes } : {}),
  koppelsoort: KOPPELSOORT,
});

/** Relatienaam → de paren [bron, doel] uit het metamodel, in volgorde van eerste voorkomen. */
const paren = new Map();
for (const [bron, naam, doel] of RELATIES) {
  if (!paren.has(naam)) paren.set(naam, []);
  paren.get(naam).push([bron, doel]);
}

/** @param {[string, string][]} lijst */
const regels = (lijst) => lijst.map(([b, d]) => ({ bron: { elementTypes: [b] }, doel: { elementTypes: [d] } }));

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
export const elementTypes = [
  {
    id: BASIS_ID,
    label: "TOGAF-entiteit",
    omschrijving: "Abstract: elke entiteit van het metamodel. Draagt de overeenkomst met ArchiMate.",
    isAbstract: true,
    shape: "class-box",
    properties: [overeenkomst(), KLEUR_VELD],
  },
  ...ENTITEITEN.map(([id, label, domein, omschrijving]) => ({
    id,
    erft: BASIS_ID,
    label,
    omschrijving,
    kort: kortLabel(label),
    // Het TOGAF-type op de kop: een Driver en een Goal zijn anders niet te onderscheiden.
    stereotype: `«${label}»`,
    icoon: "klasse",
    shape: "class-box",
    kleur: DOMEIN_KLEUR[domein],
    taakbalkGroep: domein,
    facetten: { domein },
    // Kind overschrijft de eigenschap op key: dezelfde verwijzing, beperkt tot de passende typen.
    ...(ARCHIMATE[id] ? { properties: [overeenkomst(ARCHIMATE[id])] } : {}),
  })),
  { ...BOUNDARY, taakbalkGroep: "overig" },

  // ── Relaties ───────────────────────────────────────────────────────────
  ...[...paren].map(([naam, lijst]) => ({
    id: relatieId(naam),
    label: naam,
    omschrijving: `TOGAF-relatie "${naam}": ${lijst.map(([b, d]) => `${b} → ${d}`).join(", ")}.`,
    kort: naam.split(" ")[0],
    icoon: "associatie",
    shape: "edge",
    isConnector: true,
    aard: "associatie",
    verbindingsregels: regels(lijst),
    edgePresentatie: { lijn: "solid", vorm: "recht", kleur: "#475569", markerEnd: "pijl-open" },
    hooks: stereotypeLabel(naam),
  })),
  {
    id: "realizes",
    label: "realizes",
    omschrijving: "Het ene realiseert het andere (bv. een fysieke component een logische).",
    kort: "realizes",
    icoon: "realisatie",
    shape: "edge",
    isConnector: true,
    aard: "realisatie",
    verbindingsregels: regels(REALISATIES),
    edgePresentatie: { lijn: "dash-4-4", vorm: "recht", kleur: "#475569", markerEnd: "driehoek" },
  },
  {
    id: "associatie",
    label: "associatie",
    omschrijving: "Relatie zonder naam in het metamodel (Service Quality — Contract).",
    kort: "assoc",
    icoon: "associatie",
    shape: "edge",
    isConnector: true,
    aard: "associatie",
    verbindingsregels: regels(ASSOCIATIES),
    edgePresentatie: { lijn: "solid", vorm: "recht", kleur: "#475569" },
  },
];

/** @type {import("../../diagramcore/types/schema.js").DiagramType} */
export const togafDiagramType = {
  id: TOGAF_ID,
  label: "TOGAF",
  // 1.1.0 (03-12): "komt overeen met" wijst ook naar een ArchiMate 4-model, met de generieke
  // concepten (service, proces, functie, event, rol, collaboratie) erbij.
  versie: "1.1.0",
  style: "uml-klassiek",
  randAanhechting: "zwevend",
  meerdereVoorkomens: true,
  fieldTypes: [],
  elementTypes,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
  facetten: { domein: DOMEINEN },
  layoutStijlen: [{ id: "domeinen", label: "Domeinen", renderer: "leesvolgorde", richting: "TB", rijen: "domein", maxPerRij: 6 }],
};
