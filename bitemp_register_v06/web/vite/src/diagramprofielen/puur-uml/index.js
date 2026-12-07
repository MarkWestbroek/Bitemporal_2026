// @ts-check
/**
 * puur-uml — het tweede diagramprofiel (fase 5, lakmoesproef): klassieke
 * UML-klassediagrammen op de generieke diagram-motor.
 *
 * Doel van dit profiel is niet volledigheid, maar bewijzen dat de abstractie
 * klopt: klasse/interface/enumeratie met attributen en operaties, associatie
 * (mét attributen → associatieklasse, gratis via de ASOC-materialisatie van
 * de core), aggregatie/compositie, generalisatie, realisatie en dependency —
 * zonder één regel core- of shell-wijziging, alleen deze descriptor plus een
 * tweede aanroep van maakDiagramActiviteit.
 *
 * Bewust nog niet (restpunten fase 5): zichtbaarheid (+/-/#) als apart
 * property, auto-layout-strategie, eigen StyleType-tokens (§8.5b).
 */
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { AFGELEID, AFLEIDINGSREGEL, ATTRIBUUT_KERNSET, uiteinde, navigatiePresentatie, uiteindeLabels } from "../umlEigenschappen.js";
import { migreerGeheelDeel, nieuwGeheelDeel } from "./geheelDeel.js";

export const PUUR_UML_ID = "puur-uml";

/**
 * Kandidaat-types voor attribuut-/operatietypes: primitieven, «dataType»s en
 * enumeraties. Klassen/interfaces zijn bewust géén type-soort — een
 * verwijzing naar een klasse modelleer je met een associatie, niet met een
 * attribuuttype.
 */
const TYPE_REFS = ["primitief", "datatype", "enumeratie"];

/** @type {import("../../diagramcore/types/schema.js").FieldType[]} */
const fieldTypes = [
  {
    id: "attribuut",
    viewer: "naam-type",
    properties: [
      { key: "naam", datatype: "string", verplicht: true },
      { key: "typeLabel", label: "type", referenceTypes: TYPE_REFS },
      // UML 2.5.1 Property-kernset: [kardinaliteit], = standaard, zichtbaarheid,
      // {ordered, nonunique, readOnly, id}, afgeleid (/).
      ...ATTRIBUUT_KERNSET,
    ],
  },
  {
    id: "operatie",
    viewer: "naam-type",
    properties: [
      { key: "naam", label: "signatuur", datatype: "string", verplicht: true },
      { key: "typeLabel", label: "retourtype", referenceTypes: TYPE_REFS },
    ],
  },
  {
    id: "literal",
    viewer: "waarde",
    properties: [{ key: "naam", label: "waarde", datatype: "string", verplicht: true }],
  },
];

const KLEUR_VELD = { key: "kleur", datatype: "colour" };
const KLASSIFIERS = ["klasse", "interface", "enumeratie"];
// Generalisatie/dependency mogen ook tussen/naar «dataType»s (associatie
// niet: een datatype heeft geen identiteit — daar is het attribuuttype voor).
const MET_DATATYPE = [...KLASSIFIERS, "datatype"];

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
const elementTypes = [
  {
    id: "klasse",
    label: "Klasse",
    // M3 aard (15-11): draagt gegevens; het type van een BPMN-data-object kan hiernaar wijzen.
    aard: "gegevens",
    kort: "KL",
    shape: "class-box",
    kleur: "#fef9c3",
    icoon: "klasse",
    properties: [KLEUR_VELD, { key: "abstract", label: "abstract", datatype: "boolean" }],
    compartments: [
      { id: "attributen", label: null, fieldType: "attribuut" },
      { id: "operaties", label: null, fieldType: "operatie" },
    ],
  },
  {
    id: "interface",
    label: "Interface",
    kort: "IF",
    stereotype: "«interface»",
    shape: "class-box",
    kleur: "#dcfce7",
    icoon: "interface",
    // Samentrekking (UML 2.5.1 §11.5-familie): een interface-voorkomen kan
    // als lollipop-bolletje getoond worden; de realisatie-lijn wordt dan het
    // kale steeltje. Per voorkomen omschakelbaar via het contextmenu —
    // operaties zijn in het bolletje bewust niet zichtbaar.
    samentrekking: {
      gedaante: "bol",
      relatieTypes: ["realisatie"],
      labelIngeklapt: "bolletje (lollipop)",
      labelUitgeklapt: "volledige interface",
    },
    properties: [KLEUR_VELD],
    compartments: [{ id: "operaties", label: null, fieldType: "operatie" }],
  },
  {
    id: "enumeratie",
    label: "Enumeratie",
    kort: "EN",
    stereotype: "«enumeration»",
    shape: "class-box",
    kleur: "#fef3c7",
    icoon: "enumeratie",
    properties: [KLEUR_VELD],
    compartments: [{ id: "literals", label: null, fieldType: "literal" }],
  },
  {
    // UML «dataType»: waardetype zonder identiteit; mag zelf attributen
    // hebben (gestructureerd datatype, bv. Geldbedrag met bedrag + valuta).
    id: "datatype",
    label: "Datatype",
    kort: "DT",
    stereotype: "«dataType»",
    shape: "class-box",
    kleur: "#dbeafe",
    icoon: "datatype",
    properties: [KLEUR_VELD],
    compartments: [{ id: "attributen", label: null, fieldType: "attribuut" }],
  },
  {
    // UML-package: de "grotere ordening" (nesting mag). De bevat-relatie is
    // "plaatsing in": een gewone connector die je meestal níet tekent — de
    // elementen-browser nest erlangs (DiagramType.hierarchie).
    id: "package",
    label: "Package",
    kort: "PKG",
    stereotype: "«package»",
    shape: "package",
    kleur: "#f1f5f9",
    icoon: "package",
    // Drop-doel op canvas en in de boom: erin slepen legt de bevat-connector.
    containerVoor: "bevat",
    // M3 uitwerking (Mark, 06-11): een diagram kan in de boom onder een package hangen, zoals onder
    // een UC-realisatie. Elementen die het package kan bevatten blijven een bevat-relatie.
    uitwerking: true,
    // Zoals mappen in een verkenner: dicht beginnen, openklikken op verzoek.
    standaardDichtInBoom: true,
    properties: [KLEUR_VELD],
  },
  {
    id: "notitie",
    label: "Notitie",
    kort: "NOT",
    shape: "note",
    icoon: "notitie",
    handleStijl: "onzichtbaar",
    properties: [{ key: "tekst", datatype: "tekst" }, KLEUR_VELD],
  },
  {
    id: "boundary",
    label: "Kader",
    // Informeel: geen lidmaatschap, maar wat erin ligt sleept wel mee.
    sleeptInhoudMee: true,
    // Een kader mag klein (één element omlijsten).
    minBreedte: 140,
    minHoogte: 90,
    kort: "KADER",
    shape: "boundary",
    icoon: "kader",
    achtergrond: true,
    handleStijl: "onzichtbaar",
    properties: [
      { key: "kleur", label: "rand", datatype: "colour" },
      { key: "achtergrondKleur", label: "achtergrond", datatype: "colour" },
    ],
  },

  // ── Connectoren ────────────────────────────────────────────────────────
  {
    // Associatie met attributen wordt vanzelf een associatieklasse: de core
    // materialiseert een connector mét velden als anker + box + drie edges.
    id: "associatie",
    label: "Associatie",
    kort: "AS",
    stereotype: "«associatie»",
    shape: "class-box",
    kleur: "#e0e7ff",
    icoon: "associatie",
    isConnector: true,
    bron: { elementTypes: KLASSIFIERS },
    doel: { elementTypes: KLASSIFIERS },
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#475569" },
    // UML 2.5.1 §11.5: per uiteinde rolnaam, kardinaliteit, navigeerbaarheid
    // (pijl / ×; het oude `directioneel` leest als doel navigeerbaar) en
    // {ordered, nonunique, readOnly}; op de associatie zelf afgeleid (/).
    properties: [KLEUR_VELD, ...uiteinde("bron"), ...uiteinde("doel"), AFGELEID, AFLEIDINGSREGEL],
    compartments: [{ id: "attributen", label: null, fieldType: "attribuut" }],
    hooks: {
      edgePresentatie: (conn) => navigatiePresentatie(conn),
      // Geen naam-label hier: de core voegt de connector-naam (en de "/") al toe.
      edgeLabels: (conn) => uiteindeLabels(conn),
    },
  },
  {
    id: "aggregatie",
    label: "Aggregatie",
    kort: "◇",
    shape: "edge",
    icoon: "aggregatie",
    isConnector: true,
    bron: { elementTypes: ["klasse"] },
    doel: { elementTypes: ["klasse"] },
    // Sinds 2.0.0 (07-12, zoals EA): deel = bron, geheel = doel, de ruit aan het doel (geheelDeel.js).
    ouderAanDoel: true,
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#475569", markerEnd: "ruit-open" },
    // Aggregatie is een associatie: dezelfde uiteinden (doel = geheel, de ruit).
    properties: [...uiteinde("bron"), ...uiteinde("doel")],
    hooks: {
      edgePresentatie: (conn) => navigatiePresentatie(conn, { markerEnd: "ruit-open" }),
      edgeLabels: (conn) => uiteindeLabels(conn),
    },
  },
  {
    id: "compositie",
    label: "Compositie",
    kort: "◆",
    shape: "edge",
    icoon: "compositie",
    isConnector: true,
    bron: { elementTypes: ["klasse"] },
    doel: { elementTypes: ["klasse"] },
    ouderAanDoel: true,
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#475569", markerEnd: "ruit" },
    properties: [...uiteinde("bron"), ...uiteinde("doel")],
    hooks: {
      edgePresentatie: (conn) => navigatiePresentatie(conn, { markerEnd: "ruit" }),
      edgeLabels: (conn) => uiteindeLabels(conn),
    },
  },
  {
    id: "generalisatie",
    label: "Generalisatie",
    kort: "▷",
    shape: "edge",
    icoon: "generalisatie",
    isConnector: true,
    bron: { elementTypes: MET_DATATYPE },
    doel: { elementTypes: MET_DATATYPE },
    // Niets is een soort van zichzelf (M3 naarZichzelf, 06-12): canvas en plan weigeren de lus.
    naarZichzelf: false,
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#475569", markerEnd: "driehoek" },
  },
  {
    id: "realisatie",
    label: "Realisatie",
    kort: "⊳┄",
    shape: "edge",
    icoon: "realisatie",
    isConnector: true,
    bron: { elementTypes: ["klasse"] },
    doel: { elementTypes: ["interface"] },
    edgePresentatie: { lijn: "dash-6-3", vorm: "hoekig", kleur: "#475569", markerEnd: "driehoek" },
  },
  {
    id: "dependency",
    label: "Dependency",
    kort: "use",
    shape: "edge",
    icoon: "dependency",
    isConnector: true,
    bron: { elementTypes: MET_DATATYPE },
    doel: { elementTypes: MET_DATATYPE },
    edgePresentatie: {
      lijn: "dash-6-3",
      vorm: "hoekig",
      kleur: "#64748b",
      markerEnd: "pijl-open",
      labels: [{ zijde: "midden", delen: [{ tekst: "«use»", soort: "constraint", kleur: "#7c3aed" }] }],
    },
  },
  {
    // Notitie-lijn (UML "note attachment", EA NoteLink): stippellijn zonder
    // pijl van een notitie naar het element waar hij over gaat. Geen
    // modelrelatie, alleen tekening.
    id: "notitielijn",
    label: "Notitie-lijn",
    kort: "not",
    shape: "edge",
    icoon: "notitie",
    isConnector: true,
    bron: { elementTypes: ["notitie"] },
    doel: { elementTypes: [...MET_DATATYPE, "package", "boundary"] },
    edgePresentatie: { lijn: "dash-4-4", vorm: "recht", kleur: "#94a3b8" },
  },
  {
    // Package-lidmaatschap: getekend als subtiele stippellijn, maar meestal
    // alleen aanwezig als model-feit (boomordening in de browser).
    id: "bevat",
    label: "Bevat (package)",
    kort: "pkg ∋",
    shape: "edge",
    icoon: "bevat",
    isConnector: true,
    bron: { elementTypes: ["package"] },
    doel: { elementTypes: [...MET_DATATYPE, "package", "notitie"] },
    // Ligt het lid ín zijn package, dan toont de nesting het lidmaatschap al: geen lijn (zoals
    // BPMN, ERD, SysML). Ligt het erbuiten, dan blijft de stippellijn staan.
    edgePresentatie: { lijn: "dash-4-3", vorm: "hoekig", kleur: "#94a3b8", verbergBijNesting: true },
  },
];

/** Zelfde kandidaat-vorm als canoniek-uml (waarde/label/icoon/groep/pad). */
function elementKandidaten(elements, filter, icoon, groep) {
  return Object.values(elements || {})
    .filter((el) => el.naam && filter(el))
    .map((el) => ({ waarde: el.naam, label: el.naam, icoon, groep, pad: [] }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** @type {Record<string, import("../../diagramcore/types/schema.js").ReferenceResolver>} */
const referenceResolvers = {
  primitief: () =>
    ["String", "Integer", "Real", "Boolean", "Date"].map((t) => ({
      waarde: t,
      label: t,
      groep: "Primitieven",
      pad: [],
    })),
  datatype: ({ elements }) =>
    elementKandidaten(elements, (el) => el.elementType === "datatype", "✦", "Datatypes"),
  enumeratie: ({ elements }) =>
    elementKandidaten(elements, (el) => el.elementType === "enumeratie", "◇", "Enumeraties"),
};

/** @type {import("../../diagramcore/types/schema.js").ReferenceType[]} */
const referenceTypes = [
  { id: "primitief", label: "Primitief type" },
  { id: "datatype", label: "Datatype («dataType»)" },
  { id: "enumeratie", label: "Enumeratie" },
];

export const puurUmlDiagramType = {
  id: PUUR_UML_ID,
  // Profielversie (STUDIO.md "Profielversie in het project"). 1.1.0 (15-11): aard "gegevens" op
  // de typen die data dragen (het type van een BPMN-data-object wijst ernaar); minor.
  // 1.1.1 (05-12): de lijn van een package naar een lid verdwijnt zolang het lid erbinnen ligt; patch.
  // 1.1.2 (06-12): een generalisatie loopt niet naar zichzelf (naarZichzelf: false); patch.
  // 2.0.0 (07-12): geheel en deel zoals EA — bij aggregatie en compositie is het deel de bron en
  // het geheel het doel, de ruit aan het doel; bestaande modellen draaien om bij het laden
  // (geheelDeel.js, plan "Geheel en deel — UML zoals EA"); major.
  versie: "2.0.0",
  label: "Puur UML (klassediagram)",
  // Beschrijving: wat de EA-import vóór 2026-10-12 als "notes" bewaarde → M3 data.beschrijving.
  oudeBeschrijvingSleutels: ["notes"],
  // Zelfde StyleType als canoniek-uml: klassieke UML-pastels. Een eigen
  // tokenset is een §8.5b-punt (thema's per StyleType), geen fase 5-blokker.
  style: "uml-klassiek",
  // Connectoren hechten aan de omtrek i.p.v. aan vier handles: dozen
  // dragen vaak veel lijnen, en die moeten kunnen uitwaaieren.
  randAanhechting: "zwevend",
  meerdereVoorkomens: true,
  // Boomordening: eerst package-lidmaatschap ("plaatsing in"), daarna de
  // compositie — wie in een package hangt neemt zo zijn ◆-delen mee. De compositie
  // wijst sinds 2.0.0 van deel naar geheel: omgekeerd.
  hierarchie: ["bevat", { type: "compositie", omgekeerd: true }],
  fieldTypes,
  elementTypes,
  referenceTypes,
  referenceResolvers,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
  hooks: {
    // Geheel en deel zoals EA (2.0.0): oude aggregaties/composities omdraaien, nieuwe merken.
    migreerModel: migreerGeheelDeel,
    nieuwElement: nieuwGeheelDeel,
  },
};

let _teller = 0;

/** Nieuw (niet-connector-)element van het gegeven type. */
export function maakElement(elementTypeId) {
  const et = elementTypes.find((t) => t.id === elementTypeId);
  if (!et || et.isConnector) return null;
  _teller += 1;
  const element = {
    id: `pu_${Date.now()}_${_teller}`,
    naam: `Nieuwe${et.label.replace(/[^A-Za-z]/g, "")}`,
    elementType: et.id,
    compartimenten: [],
    data: {},
  };
  if (et.id === "notitie") {
    element.naam = "";
    element.data.tekst = "";
  }
  return element;
}

/**
 * OperatieResolver-facet (ontwerp "Sequence hermetisch" §2): de operaties
 * van een klasse/interface — de velden van het operaties-compartiment.
 * De signatuur staat in `naam` (bv. "bestel(order: Order): Bevestiging"),
 * het retourtype eventueel in `typeLabel`.
 */
export function operatiesVan(element) {
  const et = elementTypes.find((t) => t.id === element?.elementType);
  const idx = (et?.compartments || []).findIndex((c) => c.id === "operaties");
  if (idx < 0) return [];
  // De inspector schrijft compartimenten met een compartmentType-id (in
  // aanmaakvolgorde!) — dáárop matchen; index alleen als fallback voor
  // ongetypeerde (hand-/testdata) compartimenten.
  const comp =
    (element.compartimenten || []).find((c) => c.compartmentType === "operaties") ||
    ((element.compartimenten?.[idx]?.compartmentType ?? null) === null
      ? element.compartimenten?.[idx]
      : null);
  return (comp?.velden || [])
    .filter((v) => v?.naam)
    .map((v, i) => ({ id: `${element.id}:op:${i}`, naam: v.naam, retour: v.typeLabel || null }));
}

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerPuurUml() {
  if (!getDiagramType(PUUR_UML_ID)) {
    registreerDiagramType(puurUmlDiagramType);
  }
}
