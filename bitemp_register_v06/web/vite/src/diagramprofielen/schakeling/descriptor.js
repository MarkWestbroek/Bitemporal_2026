// @ts-check
/**
 * schakeling/descriptor — het profiel "elektronische schakeling" (M2) op de generieke motor.
 *
 * Het model is de netlijst, het diagram is de bedrading (M3-MOF, 08-12-2026). Een verbinding
 * die meer dan twee pootjes raakt is geen n-aire lijn maar een knoop:
 *
 *   onderdeel ──(rand)── pootje ──aansluiting──▶ net ◀──aansluiting── pootje ──(rand)── onderdeel
 *
 *  - **onderdeel** (met subtypen weerstand, condensator, diode, transistor, stekker): draagt
 *    zijn symbool als gegevens (`data.symbool`, zie vormen.js);
 *  - **pootje**: rand-element op een onderdeel. Elk pootje heeft een eigen identiteit, ook bij
 *    een weerstand; dat twee pootjes gelijkwaardig zijn staat in `uitwisselbaar` (Mark, 09-12);
 *  - **net** (met subtypen aarde en voeding): het punt waar draden samenkomen. Eén element, op
 *    een diagram zo vaak als nodig (`meerdereVoorkomens`): gelijke naam is hetzelfde net;
 *  - **aansluiting** (id `draad`): de enige relatie, van pootje naar net. Vergelijk UML:
 *    net = Connector, aansluiting = ConnectorEnd, pootje = Port.
 *
 * Plan: docs/plans/2026-12-09 Elektronische schakeling als M2 — profiel en KiCad-lezer (plan).md
 */
import { NOTITIE, BOUNDARY, notitielijn } from "../uml2Basis.js";
import { controleerNet, controleerPootje } from "./controle.js";
import { DRAADKLEUR } from "./vormen.js";

export const SCHAKELING_ID = "schakeling";

/** De elektrische soort van een pootje (de termen van KiCad, in het Nederlands). */
export const POOTJE_SOORTEN = ["passief", "ingang", "uitgang", "tweerichting", "tri-state", "voeding in", "voeding uit", "open collector", "open emitter", "vrij", "onbepaald", "niet aangesloten"];

const ONDERDEEL_EIGENSCHAPPEN = [
  { key: "waarde", label: "waarde", datatype: "string" },
  { key: "referentie", label: "referentie", datatype: "string" },
  { key: "bibliotheek", label: "symbool", datatype: "string" },
  { key: "footprint", label: "footprint", datatype: "string" },
  { key: "datasheet", label: "datasheet", datatype: "string" },
  { key: "nietPlaatsen", label: "niet plaatsen", datatype: "boolean" },
];

/** Een subtype van onderdeel: zelfde bouw, eigen icoon en standaardsymbool. */
const soort = (id, label, kort, omschrijving) => ({
  id,
  erft: "onderdeel",
  label,
  kort,
  omschrijving,
  icoon: `sch-${id}`,
});

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
export const elementTypes = [
  {
    id: "onderdeel",
    label: "Onderdeel",
    kort: "IC",
    omschrijving: "Een onderdeel van de schakeling (IC, module of iets zonder eigen soort). Zijn pootjes zitten op de rand.",
    icoon: "sch-onderdeel",
    shape: "sch-onderdeel",
    naamLabel: "geen", // de vorm zet naam en waarde zelf, naast het symbool
    resizebaar: false,
    minBreedte: 6,
    minHoogte: 6,
    handleStijl: "onzichtbaar",
    properties: ONDERDEEL_EIGENSCHAPPEN,
  },
  soort("weerstand", "Weerstand", "R", "Weerstand of weerstandsnetwerk. De twee pootjes zijn gelijkwaardig."),
  soort("potmeter", "Potmeter", "RV", "Regelbare weerstand: twee einden en een loper."),
  soort("condensator", "Condensator", "C", "Condensator; bij een elco hebben de pootjes een eigen betekenis (+ en −)."),
  soort("spoel", "Spoel", "L", "Spoel, smoorspoel of ferrietkraal."),
  soort("diode", "Diode", "D", "Diode (ook zener en Schottky): anode en kathode."),
  soort("led", "Led", "LED", "Lichtgevende diode."),
  soort("transistor", "Transistor", "T", "Transistor (bipolair of FET)."),
  soort("buis", "Buis", "V", "Elektronenbuis: triode, pentode of gelijkrichter. Anode, rooster(s) en kathode; de gloeidraad meestal apart."),
  soort("trafo", "Transformator", "TR", "Transformator: primaire en secundaire wikkeling(en)."),
  soort("opamp", "Opamp", "OPA", "Operationele versterker: twee ingangen (+ en −) en een uitgang; de voeding vaak als eigen eenheid."),
  soort("regelaar", "Spanningsregelaar", "REG", "Spanningsregelaar of referentie: in, uit en aarde (of instelpootje)."),
  soort("ic", "IC", "Chip", "Geïntegreerde schakeling: logica, converter, microcontroller."),
  soort("schakelaar", "Schakelaar", "SW", "Schakelaar, drukknop of jumper."),
  soort("kristal", "Kristal", "Y", "Kristal of resonator."),
  soort("zekering", "Zekering", "F", "Zekering of polyfuse."),
  soort("relais", "Relais", "K", "Relais: spoel en contacten."),
  soort("stekker", "Stekker", "J", "Stekker, bus, kroonsteen of meetpunt: waar de schakeling naar buiten gaat."),
  {
    // Een blok met een binnenkant op een eigen diagram, zoals een subproces in BPMN of een blok
    // met een ibd in SysML. Zijn pootjes staan buiten op de rand en binnen los op het diagram;
    // daar loopt de draad naar het net binnen. Dubbelklik opent de binnenkant.
    id: "subschakeling",
    erft: "onderdeel",
    label: "Subschakeling",
    kort: "Sub",
    omschrijving: "Een deel van de schakeling op een eigen diagram (ook: de binnenkant van een IC). Dubbelklik opent het; zet daar dezelfde pootjes neer en verbind ze naar binnen.",
    icoon: "sch-subschakeling",
    shape: "sch-blok",
    naamLabel: "binnen",
    resizebaar: true,
    minBreedte: 80,
    minHoogte: 40,
    uitwerking: true,
    gedragsVerwijzing: true,
    properties: [{ key: "gedragDiagramId", label: "binnenkant", datatype: "diagram-verwijzing", betekenis: "verwijzing" }],
  },
  {
    id: "pootje",
    label: "Pootje",
    kort: "Poot",
    omschrijving: "Aansluiting van een onderdeel: sleep hem op de rand van het onderdeel en sluit hem aan op een net.",
    icoon: "sch-pootje",
    shape: "sch-pootje",
    naamLabel: "geen",
    resizebaar: false,
    minBreedte: 6,
    minHoogte: 6,
    randElement: { ouderTypes: ["onderdeel"] },
    properties: [
      { key: "nummer", label: "nummer", datatype: "string" },
      { key: "soort", label: "soort", datatype: "keuze", opties: POOTJE_SOORTEN.map((s) => ({ waarde: s, label: s })) },
      // Pootjes van één onderdeel met dezelfde groep zijn gelijkwaardig (de twee van een
      // weerstand): verwissel je ze mét hun draden, dan is het dezelfde schakeling.
      { key: "uitwisselbaar", label: "uitwisselbaar (groep)", datatype: "string" },
      { key: "nietAangesloten", label: "niet aangesloten", datatype: "boolean" },
    ],
    hooks: { valideer: controleerPootje },
  },
  {
    id: "net",
    label: "Net",
    kort: "NET",
    omschrijving: "De verbinding: alles wat op dit net is aangesloten, is elektrisch één punt. Een net met een naam mag vaker op het diagram staan.",
    icoon: "sch-net",
    shape: "sch-net",
    naamLabel: "geen",
    resizebaar: false,
    minBreedte: 8,
    minHoogte: 8,
    meerdereVoorkomens: true,
    properties: [],
    hooks: { valideer: controleerNet },
  },
  {
    id: "aarde",
    erft: "net",
    label: "Aarde",
    kort: "GND",
    omschrijving: "Het net dat als nul geldt. Staat op veel plekken; elk symbool is hetzelfde net.",
    icoon: "sch-aarde",
    shape: "sch-aarde",
    minBreedte: 20,
    minHoogte: 24,
  },
  {
    id: "voeding",
    erft: "net",
    label: "Voeding",
    kort: "V+",
    omschrijving: "Een voedingsnet (+5V, +12V, −12V). Staat op veel plekken; elk symbool met die naam is hetzelfde net.",
    icoon: "sch-voeding",
    shape: "sch-voeding",
    minBreedte: 20,
    minHoogte: 24,
  },
  { ...NOTITIE },
  { ...BOUNDARY },

  // ── Relaties ───────────────────────────────────────────────────────────
  {
    // Het uiteinde van een net: "dit pootje is aangesloten op dit net" (UML: ConnectorEnd; de
    // netlijst van KiCad noemt het een node). Het id blijft `draad` (opgeslagen projecten); de
    // naam is sinds 1.1.0 Aansluiting, en Draad is het woord voor wat je tekent (Mark, 09-12).
    id: "draad",
    aard: "associatie",
    label: "Aansluiting",
    kort: "Draad",
    omschrijving: "Sluit een pootje aan op een net. Een aansluiting loopt altijd van een pootje naar een net; wat je als draad tekent is een net met zijn aansluitingen.",
    icoon: "sch-draad",
    shape: "edge",
    isConnector: true,
    naarZichzelf: false,
    bron: { elementTypes: ["pootje"] },
    doel: { elementTypes: ["net"] },
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: DRAADKLEUR },
    properties: [],
  },
  notitielijn(["onderdeel", "pootje", "net"]),
];

/** @type {import("../../diagramcore/types/schema.js").DiagramType} */
export const schakelingDiagramType = {
  id: SCHAKELING_ID,
  label: "Schakeling",
  // 1.1.0 (09-12): de relatie heet Aansluiting (was Draad); het id `draad` blijft.
  versie: "1.1.0",
  assistent: {
    aanwijzingen: [
      "Het model is een netlijst: onderdelen met pootjes, netten, en aansluitingen (type draad) van pootje naar net. Nooit een aansluiting van pootje naar pootje of van net naar net.",
      "Elk onderdeel heeft per aansluiting een eigen pootje (eigenschap nummer), op de rand van het onderdeel via `in`; ook een weerstand heeft er twee.",
      "Alles wat elektrisch verbonden is hangt aan hetzelfde net; een net met drie pootjes is één net met drie aansluitingen.",
      "Een subschakeling is een onderdeel met een eigen diagram als binnenkant (eigenschap binnenkant); zijn pootjes staan ook op dat diagram en hangen daar met een tweede aansluiting aan het net binnen.",
      "Aarde en voeding zijn netten van het type aarde en voeding; gebruik er één per naam (GND, +5V) voor de hele schakeling.",
      "Naam van een onderdeel is zijn referentie (R1, C2, U1); de waarde (10k, 100n, TL072) staat in de eigenschap waarde.",
    ],
  },
  style: "uml-klassiek",
  randAanhechting: "zwevend",
  fieldTypes: [],
  elementTypes,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
};
