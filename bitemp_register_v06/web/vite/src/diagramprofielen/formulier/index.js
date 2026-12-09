// @ts-check
/**
 * formulier — de FormulierDefinitie-layout als diagramprofiel ("dogfood", F48 P1).
 *
 * De layout_json van een FormulierDefinitie is feitelijk een metamodel:
 * containers (formulier/groep/rij/lijst/conditioneel) met velden. Dit profiel
 * maakt dat modelleerbaar op de generieke motor, als *tweede control* op
 * hetzelfde model — de bestaande formulier-editor (palette/boom/preview)
 * blijft; het register blijft de bron van waarheid.
 *
 * Structuurkeuzes (zie docs/plans/2026-07-16 Formulier-profiel …):
 *   - Velden zijn compartiment-regels op hun container (zoals attribuutsoorten
 *     bij MIM); het `veldpad` (ENT.GE.veld) staat in de data → basis voor
 *     kruisverband-traces naar het canoniek model (P2).
 *   - Nesting van containers = `bevat`-connector (◆), zoals canoniek ENT ◆ GE.
 *   - Volgorde is betekenisvol in een formulier: compartiment-velden en
 *     `bevat`-connectoren dragen een `volgorde`-index in hun data zodat de
 *     serialisatie (P2) de formulier-volgorde kan reconstrueren.
 *
 * Uitbreidingen voor e-diensten (10-11, akkoord Mark; FORMULIERDEFINITIES.md §2.6):
 *   - `stap`: een pagina, alleen direct onder `formulier`;
 *   - veld: `key` (stabiele sleutel), `verplicht` (alleen strenger dan het model), `elementId`
 *     (Studio-id van het GE, naast het veldpad; naamtoets), `beschrijving`;
 *   - vorm `bestand` (src/vormen/vormen.js);
 *   - `invoegen {formulier}`: de layout van een ander formulier, opgelost bij het lezen
 *     (shared/formulierInvoegen.js);
 *   - `code` op het formulier; een conditiewaarde met een type (`conditieWaardeType`).
 * Wat het profiel niet kent, gaat via `overig` (JSON) ongeschonden mee in de round-trip.
 *
 * Taakformulieren (09-12, akkoord Mark; FORMULIERDEFINITIES.md §2.7): het formulier van een
 * behandelaar in een proces. Allemaal optioneel; een bestaand formulier verandert niet.
 *   - `soort` op het formulier: leeg of `taak`;
 *   - veld: `bron` (leeg = het model, `dossier`, `proces`) met `bronPad`; het veldpad is dan niet
 *     verplicht (binden aan het model blijft het doel: een dossierveld zonder binding waarschuwt);
 *     `leesUit` (een adres, als het veld elders leest dan het schrijft), `verborgen`, en
 *     `afleiding` (een vaste set, geen code; shared/formulierBron.js);
 *   - `tekst`: een tekstblok (werkinstructie, waarschuwing), markdown met `{{adres}}`;
 *   - `knop`: een knop met een eigen label en een actie.
 */
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { VORMEN } from "../../vormen/vormen.js";
import { BRONNEN, AFLEIDINGEN } from "../../shared/formulierBron.js";

export const FORMULIER_ID = "formulier";

const KLEUR_VELD = { key: "kleur", datatype: "colour" };
/** Eigenschappen die het profiel (nog) niet kent, als JSON: zo verliest de round-trip niets. */
const OVERIG_VELD = { key: "overig", label: "overige eigenschappen (JSON)", datatype: "tekst" };

/**
 * vorm + vormConfig (formulier 3.0, ontwerp "Invoersoort en vorm" §9b): de vorm kiest uit de
 * vormenbibliotheek (src/vormen/vormen.js, dezelfde bron als renderer en inspector); de
 * vormConfig is JSON volgens het configSchema van die vorm. `widget` is de oude schrijfwijze.
 */
const VORM_OPTIES = [{ waarde: "", label: "standaard (uit het model)" },
  ...Object.entries(VORMEN).map(([naam, v]) => ({ waarde: naam, label: `${v.label} (${naam})` }))];
const VORM_VELDEN = [
  { key: "vorm", label: "vorm", datatype: "keuze", opties: VORM_OPTIES },
  { key: "vormConfig", label: "vormConfig (JSON)", datatype: "tekst", placeholder: '{ "image": "…", "areas": [ … ] }' },
];

/** @type {import("../../diagramcore/types/schema.js").FieldType[]} */
const fieldTypes = [
  {
    id: "veld",
    viewer: "naam-type",
    properties: [
      // Niet meer hard verplicht (09-12): een veld met een bron (dossier, proces) mag zonder
      // veldpad. De toets staat in formuliereditor/layoutModel.js (valideer).
      { key: "veld", label: "veldpad (ENT.rol.veld; verplicht zonder bron)", datatype: "string" },
      { key: "bron", label: "bron (leeg = het model)", datatype: "keuze",
        opties: [{ waarde: "", label: "het model" }, ...BRONNEN.map((b) => ({ waarde: b, label: b }))] },
      { key: "bronPad", label: "pad in het dossier, of naam van de procesvariabele", datatype: "string" },
      { key: "leesUit", label: "lees uit (adres; leeg = waar het veld schrijft)", datatype: "string", placeholder: "dossier:/pad of proces:naam" },
      { key: "key", label: "sleutel (stabiel; standaard de veldnaam)", datatype: "string" },
      { key: "label", label: "label", datatype: "string" },
      { key: "beschrijving", label: "beschrijving (helptekst)", datatype: "tekst" },
      { key: "verplicht", label: "verplicht (alleen strenger dan het model)", datatype: "boolean" },
      { key: "elementId", label: "element-id (GE in het model)", datatype: "string" },
      { key: "breedte", label: "breedte", datatype: "string" },
      ...VORM_VELDEN,
      { key: "widget", label: "widget (verouderd; gebruik vorm)", datatype: "string" },
      { key: "readonly", label: "alleen-lezen", datatype: "boolean" },
      { key: "verborgen", label: "verborgen (draagt een waarde mee, niet getoond)", datatype: "boolean" },
      { key: "afleiding", label: `afleiding (JSON; soort: ${Object.keys(AFLEIDINGEN).join(", ")})`, datatype: "tekst", placeholder: '{ "soort": "datumPlus", "dagen": 3 }' },
      { key: "vasteWaarde", label: "vaste waarde (niet getoond; in een lijst óók filter)", datatype: "string" },
      { key: "kopieerNaar", label: "kopieer naar (vol pad)", datatype: "string" },
      { key: "nieuwFormulier", label: "nieuw-formulier (FD-id, relatie naar ENT)", datatype: "string" },
      OVERIG_VELD,
    ],
  },
];

/** Containertypes die kinderen (containers) mogen bevatten via `bevat`. */
const CONTAINERS = ["formulier", "stap", "groep", "rij", "lijst", "conditioneel"];
/** Wat een `bevat` mag aanwijzen: de containers (behalve de wortel) en de bladen. */
const BEVATBAAR = [...CONTAINERS.filter((t) => t !== "formulier"), "invoegen", "tekst", "knop"];

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
const elementTypes = [
  {
    id: "formulier",
    label: "Formulier",
    kort: "FRM",
    shape: "class-box",
    kleur: "#ddd6fe",
    properties: [
      { key: "code", label: "code (leesbare sleutel)", datatype: "string" },
      { key: "doeltype", label: "doeltype (ENT)", datatype: "string" },
      { key: "soort", label: "soort", datatype: "keuze",
        opties: [{ waarde: "", label: "formulier (invuller)" }, { waarde: "taak", label: "taakformulier (behandelaar)" }] },
      { key: "status", label: "status", datatype: "string" },
      { key: "isStandaard", label: "standaard", datatype: "boolean" },
      { key: "definitieVersie", label: "definitie-versie", datatype: "string" },
      KLEUR_VELD,
    ],
    compartments: [{ id: "velden", label: null, fieldType: "veld" }],
  },
  {
    // Een pagina (10-11). Alleen direct onder het formulier; heeft een formulier stappen, dan
    // bestaat het helemaal uit stappen (zie valideerFormulierLayout).
    id: "stap",
    label: "Stap",
    kort: "STP",
    shape: "class-box",
    kleur: "#ede9fe",
    properties: [
      { key: "key", label: "sleutel (stabiel)", datatype: "string" },
      { key: "beschrijving", label: "beschrijving", datatype: "tekst" },
      OVERIG_VELD,
      KLEUR_VELD,
    ],
    compartments: [{ id: "velden", label: null, fieldType: "veld" }],
  },
  {
    id: "groep",
    label: "Groep",
    kort: "GRP",
    shape: "class-box",
    kleur: "#e0e7ff",
    properties: [{ key: "context", label: "pad-context", datatype: "string" }, ...VORM_VELDEN, KLEUR_VELD],
    compartments: [{ id: "velden", label: null, fieldType: "veld" }],
  },
  {
    id: "rij",
    label: "Rij",
    kort: "RIJ",
    shape: "class-box",
    kleur: "#dbeafe",
    // F47: kolom-variant kan hier als richting-property landen.
    properties: [{ key: "richting", label: "richting (rij/kolom)", datatype: "string" }, KLEUR_VELD],
    compartments: [{ id: "velden", label: null, fieldType: "veld" }],
  },
  {
    id: "lijst",
    label: "Lijst",
    kort: "LST",
    shape: "class-box",
    kleur: "#ccfbf1",
    properties: [
      { key: "bron", label: "bron (ENT.GE, meervoudig)", datatype: "string", verplicht: true },
      ...VORM_VELDEN,
      { key: "widget", label: "widget (verouderd: meerkeuze)", datatype: "string" },
      { key: "min", label: "min", datatype: "string" },
      { key: "max", label: "max", datatype: "string" },
      KLEUR_VELD,
    ],
    compartments: [{ id: "velden", label: null, fieldType: "veld" }],
  },
  {
    id: "conditioneel",
    label: "Conditioneel",
    kort: "ALS",
    shape: "class-box",
    kleur: "#fef3c7",
    properties: [
      { key: "conditieVeld", label: "conditie: veld", datatype: "string" },
      { key: "conditieOp", label: "conditie: operator", datatype: "string" },
      { key: "conditieWaarde", label: "conditie: waarde", datatype: "string" },
      // Een vinkje vergelijkt met true, niet met "true" (neutraal contract: gelijkAan houdt het type).
      { key: "conditieWaardeType", label: "conditie: type van de waarde", datatype: "keuze",
        opties: [{ waarde: "", label: "tekst" }, { waarde: "boolean", label: "ja/nee" }, { waarde: "number", label: "getal" }] },
      KLEUR_VELD,
    ],
    compartments: [{ id: "velden", label: null, fieldType: "veld" }],
  },
  {
    // Een ander formulier (sjabloon) op deze plek, opgelost bij het lezen, niet gekopieerd (10-11).
    id: "invoegen",
    label: "Invoegen",
    kort: "INV",
    shape: "class-box",
    kleur: "#f1f5f9",
    properties: [
      { key: "formulier", label: "formulier (code van het sjabloon)", datatype: "string", verplicht: true },
      OVERIG_VELD,
      KLEUR_VELD,
    ],
  },
  {
    // Een tekstblok in het formulier (09-12): werkinstructie, waarschuwing, samenvatting. Markdown;
    // `{{adres}}` vult een waarde in (alleen een adres, geen expressie). Niet de notitie hieronder:
    // die hoort bij het diagram, dit bij het formulier.
    id: "tekst",
    label: "Tekst",
    kort: "TXT",
    shape: "class-box",
    kleur: "#fef9c3",
    properties: [
      { key: "tekst", label: "tekst (markdown, {{adres}} vult in)", datatype: "tekst" },
      { key: "soort", label: "soort", datatype: "keuze",
        opties: [{ waarde: "", label: "gewoon" }, { waarde: "instructie", label: "instructie" }, { waarde: "waarschuwing", label: "waarschuwing" }] },
      { key: "key", label: "sleutel (stabiel)", datatype: "string" },
      OVERIG_VELD,
      KLEUR_VELD,
    ],
  },
  {
    // Een knop met een eigen label (09-12). `actie`: indienen (standaard), opslaan, of een eigen
    // sleutel die het proces kent.
    id: "knop",
    label: "Knop",
    kort: "KNP",
    shape: "class-box",
    kleur: "#dcfce7",
    properties: [
      { key: "actie", label: "actie (indienen, opslaan, of een eigen sleutel)", datatype: "string", placeholder: "indienen" },
      { key: "key", label: "sleutel (stabiel)", datatype: "string" },
      OVERIG_VELD,
      KLEUR_VELD,
    ],
  },
  {
    id: "notitie",
    label: "Notitie",
    kort: "NOT",
    shape: "note",
    handleStijl: "onzichtbaar",
    properties: [{ key: "tekst", datatype: "tekst" }, KLEUR_VELD],
  },

  // ── Connector: nesting (compositie-stijl) ────────────────────────────────
  {
    id: "bevat",
    label: "Bevat",
    kort: "◆",
    shape: "edge",
    isConnector: true,
    bron: { elementTypes: CONTAINERS },
    doel: { elementTypes: BEVATBAAR },
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#64748b", markerStart: "ruit" },
    properties: [{ key: "volgorde", label: "volgorde", datatype: "string" }],
  },
];

export const formulierDiagramType = {
  id: FORMULIER_ID,
  label: "Formulier",
  // 1.1.0 (09-12): taakformulieren: soort, bron/bronPad/leesUit/verborgen/afleiding, tekst en knop.
  versie: "1.1.0",
  style: "uml-klassiek",
  fieldTypes,
  elementTypes,
  hierarchie: ["bevat"],
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
  // Geen automatische layout: een formulier heeft zijn eigen opbouw (18-10).
  layoutStijlen: [],
};

let _teller = 0;

/** Nieuw (niet-connector-)element van het gegeven type. */
export function maakElement(elementTypeId) {
  const et = elementTypes.find((t) => t.id === elementTypeId);
  if (!et || et.isConnector) return null;
  _teller += 1;
  const element = {
    id: `frm_${Date.now()}_${_teller}`,
    naam: et.label,
    elementType: et.id,
    compartimenten: et.compartments ? [{ compartmentType: "velden", velden: [] }] : [],
    data: {},
  };
  if (et.id === "notitie") element.data.tekst = "";
  return element;
}

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerFormulierProfiel() {
  if (!getDiagramType(FORMULIER_ID)) {
    registreerDiagramType(formulierDiagramType);
  }
}
