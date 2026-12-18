// @ts-check
/**
 * paneel — het paneel van een apparaat of module als modeltaal (M2; plan "Profiel Paneel", akkoord Mark
 * 17-12-2026). Wat een speler ziet en bedient, los van wat erachter zit:
 *
 *  - **module**: de plaat, met controls, poorten en vakken erin (`bevat`);
 *  - **front**: geen element maar een diagram: een keuze uit de controls in een eigen indeling;
 *  - **realisatie**: wat erachter zit, met een regel per control of poort. De regel wijst naar een
 *    onderdeel in een andere taal en is een afgeleid kruisverband. Een module kan er meer hebben; het
 *    paneel zelf kent zijn schema dus niet.
 *
 * De begrippen volgen het gegevensmodel van MusicBrain (ModuleType, Port, Control). De standen staan
 * niet in het model maar in een patch (M0), onder de `sleutel` van elke control.
 */
import { KLEUR_VELD, NOTITIE, BOUNDARY, notitielijn } from "../uml2Basis.js";
import { controleerControl, controleerRealisatie, CONTROLS, KOPPELBAAR } from "./controle.js";
import { MM } from "./vormen.js";

export { CONTROLS, KOPPELBAAR };

export const PANEEL_ID = "paneel";
/** De naam van deze taal in een project. */
export const PANEEL_PROFIEL = "paneel05";

const keuze = (/** @type {string} */ key, /** @type {string} */ label, /** @type {[string, string][]} */ opties, extra = {}) => ({
  key,
  label,
  datatype: "keuze",
  opties: opties.map(([waarde, l]) => ({ waarde, label: l })),
  ...extra,
});
const SLEUTEL = { key: "sleutel", label: "sleutel in een patch", datatype: "string", placeholder: "leeg = uit de naam; daarna niet meer wijzigen" };
const MAAT = keuze("maat", "maat", [["", "middel"], ["small", "klein"], ["large", "groot"]]);
const AFSTELLEN = { key: "afstellen", label: "afstellen (niet in een patch)", datatype: "boolean" };
const BEREIK = [
  { key: "min", label: "laagste waarde", datatype: "string" },
  { key: "max", label: "hoogste waarde", datatype: "string" },
  { key: "eenheid", label: "eenheid", datatype: "string", placeholder: "Hz, ms, %" },
  keuze("verloop", "verloop", [["", "lineair"], ["log", "logaritmisch"], ["exp", "volumeknop"]]),
];

/** De regels van een realisatie. @type {import("../../diagramcore/types/schema.js").FieldType[]} */
export const fieldTypes = [
  {
    id: "koppeling",
    viewer: "naam-type",
    properties: [
      { key: "naam", label: "naam", datatype: "string", verplicht: true },
      // De eerste drie korte velden staan op de regel; de twee keuzelijsten krijgen de breedte achter ⋯.
      { key: "typeLabel", label: "hangt aan", datatype: "string", placeholder: "P1" },
      keuze("omgekeerd", "richting", [["", "gewoon"], ["omgekeerd", "omgekeerd"]]),
      { key: "control", label: "control of poort", datatype: "element-verwijzing", profielen: [PANEEL_PROFIEL], elementTypes: KOPPELBAAR },
      { key: "onderdeel", label: "onderdeel erachter", datatype: "element-verwijzing", koppelsoort: "realiseert" },
    ],
  },
];

/** Een soort control: zelfde vorm en sleutel, eigen eigenschappen. */
const soort = (/** @type {string} */ id, /** @type {string} */ label, /** @type {string} */ kort, /** @type {string} */ omschrijving, /** @type {any[]} */ properties = []) => ({
  id,
  erft: "control",
  label,
  kort,
  omschrijving,
  icoon: `paneel-${id}`,
  shape: "paneel-control",
  properties,
});

/** Wat een control en een poort gemeen hebben: de vorm zet de naam eronder, de maat ligt vast. */
const OP_DE_PLAAT = {
  shape: "paneel-control",
  naamLabel: /** @type {"geen"} */ ("geen"),
  resizebaar: false,
  minBreedte: 8,
  minHoogte: 8,
  handleStijl: /** @type {"onzichtbaar"} */ ("onzichtbaar"),
  hooks: { valideer: controleerControl },
};

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
export const elementTypes = [
  {
    id: "module",
    label: "Module",
    kort: "MOD",
    omschrijving: "Het apparaat of de kaart waar het paneel op zit. Sleep controls, poorten en vakken op de plaat.",
    icoon: "paneel-module",
    shape: "paneel-module",
    naamLabel: "buiten",
    achtergrond: true,
    containerVoor: "bevat",
    uitwerking: true, // de fronts hangen in de boom onder de module
    minBreedte: 20 * MM,
    minHoogte: 20 * MM,
    handleStijl: "onzichtbaar",
    properties: [
      { ...SLEUTEL, placeholder: "bv. stem; daarna niet meer wijzigen" },
      { key: "beginFront", label: "eerste front", datatype: "diagram-verwijzing" },
      KLEUR_VELD,
    ],
  },
  {
    id: "vak",
    label: "Vak",
    kort: "VAK",
    omschrijving: "Een kader met een kop op de plaat, om controls bij elkaar te zetten (Envelop, Filter).",
    icoon: "paneel-vak",
    shape: "paneel-vak",
    naamLabel: "geen",
    containerVoor: "bevat",
    minBreedte: 15 * MM,
    minHoogte: 10 * MM,
    handleStijl: "onzichtbaar",
    properties: [KLEUR_VELD],
  },
  {
    id: "control",
    label: "Control",
    isAbstract: true,
    omschrijving: "Iets op een paneel dat je bedient of afleest.",
    icoon: "paneel-draaiknop",
    ...OP_DE_PLAAT,
    properties: [SLEUTEL],
  },
  // Bedienen
  soort("draaiknop", "Draaiknop", "KNOP", "Een knop van 0 tot 100%; rechtsom is meer.", [...BEREIK, MAAT, AFSTELLEN]),
  soort("schuif", "Schuif", "SCH", "Een staande schuif; omhoog is meer.", [...BEREIK, AFSTELLEN]),
  soort("tuimelschakelaar", "Tuimelschakelaar", "TUI", "Aan of uit; omhoog is aan.", [AFSTELLEN]),
  soort("keuzeschakelaar", "Keuzeschakelaar", "KEUS", "Een schakelaar met meer standen.", [{ key: "standen", label: "standen", datatype: "tekst", placeholder: "zaagtand, blok, driehoek" }, AFSTELLEN]),
  soort("drukknop", "Drukknop", "DRUK", "Aan zolang je hem indrukt."),
  // Tonen
  soort("led", "Led", "LED", "Licht op naar wat het systeem doet.", [KLEUR_VELD]),
  soort("display", "Display", "DSP", "Toont een getal of tekst."),
  soort("meter", "Meter", "MTR", "Toont een spanning.", [{ key: "eenheid", label: "eenheid", datatype: "string", placeholder: "V" }]),
  {
    id: "poort",
    label: "Poort",
    kort: "POORT",
    omschrijving: "Een aansluiting op het paneel, met een richting en een soort signaal.",
    icoon: "paneel-poort",
    ...OP_DE_PLAAT,
    properties: [
      SLEUTEL,
      keuze("richting", "richting", [["in", "in"], ["uit", "uit"]]),
      keuze("signaal", "signaal", [["cv", "cv (stuurspanning)"], ["audio", "audio"], ["gate", "gate"], ["trigger", "trigger"], ["midi", "midi"]]),
      keuze("cvVorm", "vorm van de cv", [["", "analoog"], ["dcv16", "digitaal, 16 bit"], ["dcv12", "digitaal, 12 bit"]], { zichtbaarAls: { key: "signaal", waarde: "cv" } }),
    ],
  },
  {
    id: "realisatie",
    label: "Realisatie",
    kort: "REAL",
    omschrijving: "Wat er achter het paneel zit: per control of poort het onderdeel dat hem uitvoert.",
    stereotype: "«realisatie»",
    icoon: "paneel-realisatie",
    shape: "class-box",
    kleur: "#ecfeff",
    properties: [KLEUR_VELD],
    compartments: [{ id: "koppelingen", label: "koppelingen", fieldType: "koppeling" }],
    hooks: { valideer: controleerRealisatie },
  },
  NOTITIE,
  BOUNDARY,

  // ── Verbindingen ─────────────────────────────────────────────────────────
  {
    id: "bevat",
    aard: "insluiting",
    label: "Zit op",
    omschrijving: "Een control, poort of vak hoort bij een module; een control mag ook in een vak zitten.",
    kort: "∋",
    shape: "edge",
    icoon: "bevat",
    isConnector: true,
    verbindingsregels: [
      { bron: { elementTypes: ["module"] }, doel: { elementTypes: ["vak", ...KOPPELBAAR] } },
      { bron: { elementTypes: ["vak"] }, doel: { elementTypes: KOPPELBAAR } },
    ],
    beschrijving: false,
    edgePresentatie: { lijn: "dash-4-3", vorm: "hoekig", kleur: "#cbd5e1", verbergBijNesting: true },
  },
  {
    id: "realiseert",
    aard: "realisatie",
    label: "Realiseert",
    omschrijving: "Deze realisatie voert het paneel van de module uit.",
    kort: "realiseert",
    shape: "edge",
    icoon: "realisatie",
    isConnector: true,
    bron: { elementTypes: ["realisatie"] },
    doel: { elementTypes: ["module"] },
    edgePresentatie: { lijn: "dash-6-3", vorm: "hoekig", kleur: "#64748b", markerEnd: "driehoek" },
  },
  notitielijn(["module", "vak", ...KOPPELBAAR, "realisatie"]),
];

/** @type {import("../../diagramcore/types/schema.js").DiagramType} */
export const paneelDiagramType = {
  id: PANEEL_ID,
  label: "Paneel",
  versie: "1.0.0",
  style: "uml-klassiek",
  randAanhechting: "zwevend",
  hierarchie: ["bevat", { type: "realiseert", omgekeerd: true }],
  plaatsen: "klik",
  raster: 2 * MM, // twee millimeter
  fieldTypes,
  elementTypes,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
  leesvolgorde: false, // een front is een indeling, geen stroom
  assistent: {
    aanwijzingen: [
      "Een front is een diagram: zet de module erop en daarop de controls die een speler daar nodig heeft.",
      "Koppel een control niet zelf aan een schema; dat doet een regel in een realisatie.",
      "Wijzig de sleutel van een control niet: bestaande patches verwijzen ernaar.",
    ],
  },
};
