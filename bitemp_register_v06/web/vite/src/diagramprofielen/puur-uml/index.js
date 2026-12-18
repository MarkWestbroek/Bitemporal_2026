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
import { AFGELEID, AFLEIDINGSREGEL, ATTRIBUUT_KERNSET, OPERATIE_KERNSET, STATISCH, uiteinde, navigatiePresentatie, uiteindeLabels } from "../umlEigenschappen.js";
import { migreerGeheelDeel, nieuwGeheelDeel, AGGREGATIE_WAARDE, valideerAssociatie } from "./geheelDeel.js";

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
      // isStatic (3.1.0): C++ `static`/`static constexpr`; onderstreept.
      STATISCH,
    ],
  },
  {
    id: "operatie",
    viewer: "naam-type",
    properties: [
      { key: "naam", label: "signatuur", datatype: "string", verplicht: true },
      { key: "typeLabel", label: "retourtype", referenceTypes: TYPE_REFS },
      // 3.1.0 (plan C++ als UML, gat 2): zichtbaarheid, statisch (onderstreept), abstract (cursief;
      // C++ `= 0`), query (`{query}`; C++ `const`). Parameters blijven in de signatuur.
      ...OPERATIE_KERNSET,
    ],
  },
  {
    id: "literal",
    viewer: "waarde",
    properties: [{ key: "naam", label: "waarde", datatype: "string", verplicht: true }],
  },
];

const KLEUR_VELD = { key: "kleur", datatype: "colour" };

/**
 * Eigen stereotype op een classifier (3.1.0, plan C++ als UML gat 1): «struct», «utility»,
 * «variant», «concept», «callback», … Getoond boven de naam, naast het stereotype van het type
 * («interface, concept»). Met of zonder « », meer dan één met komma's.
 */
const STEREOTYPE = { key: "stereotype", label: "stereotype", datatype: "string", placeholder: "bijv. struct, utility, concept" };
/**
 * Templateparameters (3.1.0, gat 3; UML 2.5.1 §7.3 TemplateSignature): "T", "Kernel, AudioIns: int".
 * Getoond achter de naam tussen < >; de binding is een dependency «bind».
 */
const TEMPLATEPARAMETERS = { key: "templateparameters", label: "templateparameters", datatype: "string", placeholder: "bijv. T, N: int" };

/** Stereotypes als lijst zonder « »: "«a», b" → ["a", "b"]. */
export function stereotypeLijst(tekst) {
  return String(tekst || "")
    .split(/[,»]/)
    .map((s) => s.replace(/[«»]/g, "").trim())
    .filter(Boolean);
}

/** Het stereotype van een classifier: dat van het type plus de eigen, samen tussen « ». */
export function classifierStereotype(element, typeStereotype) {
  const eigen = stereotypeLijst(element?.data?.stereotype);
  if (!eigen.length) return undefined;
  const alle = [...stereotypeLijst(typeStereotype), ...eigen];
  return `«${[...new Set(alle)].join(", ")}»`;
}

/** De naam met templateparameters: "KernelStream<Kernel, AudioIns: int>"; undefined = gewone naam. */
export function templateNaam(element) {
  const p = String(element?.data?.templateparameters || "").trim().replace(/^<|>$/g, "").trim();
  return p ? `${element?.naam || ""}<${p}>` : undefined;
}

/** Soorten dependency (3.1.0, gat 4; UML 2.5.1 §7.7, standaardprofiel §22). Leeg = «use». */
const DEPENDENCY_SOORTEN = [
  { waarde: "", label: "«use» (gebruikt)" },
  { waarde: "bind", label: "«bind» (template ingevuld)" },
  { waarde: "instantiate", label: "«instantiate» (maakt instanties)" },
  { waarde: "call", label: "«call» (roept aan)" },
  { waarde: "create", label: "«create» (maakt aan)" },
  { waarde: "import", label: "«import» (package)" },
  { waarde: "trace", label: "«trace» (komt voort uit)" },
];
const KLASSIFIERS = ["klasse", "interface", "enumeratie"];
// De uiteinden van een associatie: de klassifiers, en een associatie(klasse) zelf.
const MET_ASSOCIATIE = [...KLASSIFIERS, "associatie"];
/** De ruit van een associatie (UML Property.aggregation): leeg = geen. */
const AGGREGATIE = {
  key: "aggregatie",
  label: "aggregatie (ruit bij het doel)",
  datatype: "keuze",
  opties: [
    { waarde: "", label: "geen" },
    { waarde: AGGREGATIE_WAARDE.aggregatie, label: "gedeeld — aggregatie (open ruit)" },
    { waarde: AGGREGATIE_WAARDE.compositie, label: "samengesteld — compositie (dichte ruit)" },
  ],
};
/** Het vaste stereotype per type (voor het samenvoegen met een eigen stereotype). */
const TYPE_STEREOTYPE = { interface: "«interface»", enumeratie: "«enumeration»", datatype: "«dataType»" };
const RUIT = { [AGGREGATIE_WAARDE.aggregatie]: "ruit-open", [AGGREGATIE_WAARDE.compositie]: "ruit" };
// Generalisatie/dependency mogen ook tussen/naar «dataType»s (associatie
// niet: een datatype heeft geen identiteit — daar is het attribuuttype voor).
const MET_DATATYPE = [...KLASSIFIERS, "datatype"];

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
const elementTypes = [
  {
    // UML Classifier (abstract): wat klasse, interface, enumeratie en datatype delen. `abstract`
    // zit in UML op Classifier (UML 2.5.1 §9.9.4, isAbstract). Alleen voor gedeelde eigenschappen:
    // de verbindingsregels noemen de typen zelf (een datatype mag niet overal waar een klasse mag).
    id: "classifier",
    label: "Classifier",
    omschrijving: "Abstract: wat klasse, interface, enumeratie en datatype delen (UML Classifier).",
    isAbstract: true,
    shape: "class-box",
    properties: [KLEUR_VELD, { key: "abstract", label: "abstract", datatype: "boolean" }, STEREOTYPE, TEMPLATEPARAMETERS],
    // Erven mee naar klasse, interface, enumeratie, datatype en associatie(klasse) (types/erfenis.js).
    hooks: {
      stereotype: (el) => classifierStereotype(el, TYPE_STEREOTYPE[el?.elementType]),
      naamWeergave: (el) => templateNaam(el),
    },
  },
  {
    id: "klasse",
    erft: "classifier",
    label: "Klasse",
    // M3 aard (15-11): draagt gegevens; het type van een BPMN-data-object kan hiernaar wijzen.
    aard: "gegevens",
    kort: "KL",
    shape: "class-box",
    kleur: "#fef9c3",
    icoon: "klasse",
    compartments: [
      { id: "attributen", label: null, fieldType: "attribuut" },
      { id: "operaties", label: null, fieldType: "operatie" },
    ],
  },
  {
    id: "interface",
    erft: "classifier",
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
    compartments: [{ id: "operaties", label: null, fieldType: "operatie" }],
  },
  {
    id: "enumeratie",
    erft: "classifier",
    label: "Enumeratie",
    kort: "EN",
    stereotype: "«enumeration»",
    shape: "class-box",
    kleur: "#fef3c7",
    icoon: "enumeratie",
    compartments: [{ id: "literals", label: null, fieldType: "literal" }],
  },
  {
    // UML «dataType»: waardetype zonder identiteit; mag zelf attributen
    // hebben (gestructureerd datatype, bv. Geldbedrag met bedrag + valuta).
    id: "datatype",
    erft: "classifier",
    label: "Datatype",
    kort: "DT",
    stereotype: "«dataType»",
    shape: "class-box",
    kleur: "#dbeafe",
    icoon: "datatype",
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
    // Een associatie is een soort klasse met een bron en een doel (besluit Mark 08-12; UML 2.5.1
    // §11.8.2: een AssociationClass is "both an Association and a Class"). Ze erft de attributen,
    // operaties en `abstract` van klasse en is zelf een connector. Met velden, of als er een lijn
    // aan vastzit, tekent de core haar als vak (anker + vak + drie lijnen); anders als lijn.
    id: "associatie",
    erft: "klasse",
    label: "Associatie",
    omschrijving:
      "Een associatie zonder attributen of operaties is onze oplossing voor de gewone associatie, en die met voor de associatieklasse. " +
      "Aggregatie en compositie zijn geen eigen typen maar de eigenschap 'aggregatie' (UML: Property.aggregation); het geheel is het doel.",
    kort: "AS",
    // Geen «associatie» op het vak (Mark 09-12): dat is het elementtype, geen stereotype. Een
    // associatieklasse toont in UML als een gewoon klassevak aan een stippellijn naar haar lijn.
    // De klasse geeft "gegevens" door; een connector heeft een aard voor verbindingen.
    aard: "associatie",
    shape: "class-box",
    kleur: "#e0e7ff",
    icoon: "associatie",
    isConnector: true,
    // Een associatie(klasse) mag zelf uiteinde zijn (ze is een klasse): uitdrukkelijk genoemd,
    // want een connector komt niet vanzelf mee met een knooptype (types/erfenis.js).
    bron: { elementTypes: MET_ASSOCIATIE },
    doel: { elementTypes: MET_ASSOCIATIE },
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#475569" },
    // UML 2.5.1 §11.5: per uiteinde rolnaam, kardinaliteit, navigeerbaarheid
    // (pijl / ×; het oude `directioneel` leest als doel navigeerbaar) en
    // {ordered, nonunique, readOnly}; op de associatie zelf afgeleid (/).
    properties: [...uiteinde("bron"), ...uiteinde("doel"), AGGREGATIE, AFGELEID, AFLEIDINGSREGEL],
    // Elementsubtypen (M3 ElementSubtype, 09-12): de ruit. Zelfde type, de eigenschap kiest; het
    // deel is de bron en het geheel het doel (2.0.0, zoals EA), de ruit dus aan het doel.
    subtypes: [
      {
        id: "aggregatie",
        property: "aggregatie",
        value: "gedeeld",
        inPalet: true,
        label: "Aggregatie",
        kort: "◇",
        icoon: "aggregatie",
        omschrijving: "Associatie met een open ruit bij het geheel (UML: aggregation = shared). Het deel is de bron, het geheel het doel.",
        aard: "insluiting",
        ouderAanDoel: true,
        edgePresentatie: { markerEnd: "ruit-open" },
      },
      {
        id: "compositie",
        property: "aggregatie",
        value: "samengesteld",
        inPalet: true,
        label: "Compositie",
        kort: "◆",
        icoon: "compositie",
        omschrijving: "Associatie met een dichte ruit bij het geheel (UML: aggregation = composite): een deel hoort op één moment bij hooguit één geheel. Het deel is de bron, het geheel het doel.",
        aard: "insluiting",
        ouderAanDoel: true,
        edgePresentatie: { markerEnd: "ruit" },
      },
    ],
    hooks: {
      // De ruit komt uit het elementsubtype; hier alleen de navigeerbaarheid, die de ruit laat staan.
      edgePresentatie: (conn) => navigatiePresentatie(conn, RUIT[conn?.data?.aggregatie] ? { markerEnd: RUIT[conn.data.aggregatie] } : {}),
      // Geen naam-label hier: de core voegt de connector-naam (en de "/") al toe.
      edgeLabels: (conn) => uiteindeLabels(conn),
      valideer: valideerAssociatie,
    },
  },
  {
    id: "generalisatie",
    label: "Generalisatie",
    kort: "▷",
    shape: "edge",
    icoon: "generalisatie",
    isConnector: true,
    // Ook van en naar een associatie(klasse): ze is een klasse (UML 2.5.1 §11.8.1, een Association
    // mag een andere specialiseren).
    bron: { elementTypes: [...MET_DATATYPE, "associatie"] },
    doel: { elementTypes: [...MET_DATATYPE, "associatie"] },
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
    bron: { elementTypes: [...MET_DATATYPE, "associatie"] },
    doel: { elementTypes: [...MET_DATATYPE, "associatie"] },
    edgePresentatie: {
      lijn: "dash-6-3",
      vorm: "hoekig",
      kleur: "#64748b",
      markerEnd: "pijl-open",
    },
    // 3.1.0: de soort kiest het label; leeg = «use» (zoals vóór 3.1.0).
    properties: [{ key: "soort", label: "soort", datatype: "keuze", opties: DEPENDENCY_SOORTEN }],
    hooks: {
      edgeLabels: (conn) => ({
        kaal: [{ zijde: "midden", delen: [{ tekst: `«${conn?.data?.soort || "use"}»`, soort: "constraint", kleur: "#7c3aed" }] }],
      }),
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
    doel: { elementTypes: [...MET_DATATYPE, "associatie", "package", "boundary"] },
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
  // 3.0.0 (09-12): de associatie is een soort klasse (attributen, operaties, abstract) en mag
  // zelf uiteinde zijn; aggregatie en compositie zijn geen eigen typen meer maar de eigenschap
  // `aggregatie` van de associatie (elementsubtypen); een ruit mag ook tussen interfaces en
  // enumeraties. Bestaande modellen worden omgezet bij het laden (geheelDeel.js). Major: twee
  // elementtypen vervallen.
  // 3.1.0 (12-12, plan C++ als UML gaten 1–4): eigen stereotype en templateparameters op de
  // classifier, zichtbaarheid/statisch/abstract/query op de operatie, statisch op het attribuut,
  // soort van de dependency (use, bind, instantiate, …). Minor: alleen eigenschappen erbij.
  // 3.1.1 (19-12, Mark): een compositie nest niet meer in de projectboom. Een klasse kan deel zijn
  // van meer dan één geheel, dus hij zit er niet "in"; alleen een package (of map) bevat leden.
  // De ruit, de richting en de boomstijl van de lijn blijven. Patch: alleen de boomweergave.
  versie: "3.1.1",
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
  // Boomordening: alleen package-lidmaatschap ("plaatsing in"). Tot 3.1.1 nestte ook de
  // compositie (het deel onder zijn geheel); dat is een relatie tussen klassen, geen plek in de
  // boom (Mark 19-12). Het canonieke model houdt die regel wel: daar is het eigenaarschap.
  hierarchie: ["bevat"],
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
    // Geheel en deel zoals EA (2.0.0): oude aggregaties/composities omdraaien. De ruit als
    // eigenschap (3.0.0): de typen aggregatie en compositie omzetten naar een associatie.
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
