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
import { onderdeelMetDelen, draaiOnderdeel } from "./plaats.js";
import { zetInPatroon } from "./patronen.js";
import { draaiGeimporteerd } from "./kicad/draaiKicad.js";
import { maakSchemaVoorDiagram } from "./schema.js";
import { DEFINITIE_TYPE, POOTJES_COMPARTIMENT, POOTJE_VELDTYPE, KANTEN, controleerDefinitie, onderdeelVoorDefinitie, pootjesVan } from "./bibliotheek/definitie.js";
import { GRENSWAARDEN_COMPARTIMENT, GRENSWAARDE_VELDTYPE, GROOTHEDEN, controleerGrenswaarden } from "./grenswaarden.js";
import { werkBij, werkAllesBij, controleerPootjeTegenDefinitie, controleerOnderdeelTegenDefinitie } from "./bibliotheek/bijwerken.js";
import { vastleggen } from "./bibliotheek/vastleggen.js";
import { maakBinnenkant } from "./bibliotheek/binnenwerk.js";
import { alsDeelVanNieuweBehuizing, plaatsVolgendDeel, controleerBehuizing, hernoemDelen } from "./bibliotheek/delen.js";
import { andereVorm } from "./bibliotheek/vormen.js";
import { simulatieRegel } from "./simulatieStand.js";

/**
 * "Draden opnieuw leggen" op een onderdeel of net. Bij een selectie (M3 ctx.selectie, 12-12)
 * doet het eerste element het werk voor allemaal samen en slaan de andere over; anders alleen
 * dit element.
 */
function legOpnieuw(el, { s, diagramId, selectie }, enkel) {
  if (selectie && selectie.length > 1) return selectie[0] === el.id ? pasToe(s, legSelectieOpnieuw(selectie, s, diagramId)) : undefined;
  return pasToe(s, enkel());
}
import { verbindAansluiting, sluitAanOpLijn, meeMetOnderdeel, legDradenOpnieuw, legDraden, legAlleDraden, legSelectieOpnieuw, schuifUitElkaar, labelErbij, metLeggen, pootjesOpRaster, symboolPerPootje, symbolenPerPootje, symboolPerGroepje, symbolenPerGroepje, pasToe } from "./bedraad.js";

/**
 * Een nieuw onderdeel is op het diagram gezet (hook `naPlaatsen`): geef het zijn symbool, zijn
 * pootjes en de volgende vrije naam (R7). Zie plaats.js.
 */
/** Draaien of spiegelen; de draden aan het onderdeel leggen zich daarna opnieuw (één stap). */
function draai(el, hoe, s, diagramId) {
  // Een hier geplaatst onderdeel draait om zijn standaardsymbool; een onderdeel uit KiCad wordt
  // opnieuw getekend uit zijn bronbestand (kicad/draaiKicad.js).
  const w = draaiOnderdeel(el, hoe, s, diagramId) || draaiGeimporteerd(el, hoe, s, diagramId);
  return w ? metLeggen(w, s, diagramId, [el.id]) : null;
}

/**
 * Bijwerken uit de bibliotheek (bibliotheek/bijwerken.js): pootjes en symbool uit de gekozen
 * definitie; daarna leggen de draden aan het onderdeel zich opnieuw (één stap).
 */
function werkBijEnLeg(el, s, diagramId) {
  const w = werkBij(el, s);
  return w ? metLeggen(w, s, diagramId, [el.id]) : null;
}

/**
 * Hook `keuzeBijPlaatsen` (1.12.0): bij de knop Onderdeel of IC in de taakbalk een zoekbare lijst
 * van de onderdeeldefinities in het model, met bovenaan een leeg onderdeel. De andere soorten
 * (weerstand, condensator) plaatsen meteen: dat teken je snel achter elkaar.
 */
function kiesDefinitieBijPlaatsen(elementTypeId, { elements }) {
  if (elementTypeId !== "onderdeel" && elementTypeId !== "ic") return null;
  const defs = Object.values(elements || {}).filter((e) => e?.elementType === DEFINITIE_TYPE);
  if (!defs.length) return null;
  const opties = defs
    .map((d) => ({ waarde: d.id, label: [d.naam || d.id, d.data?.bibliotheek && d.data.bibliotheek !== d.naam ? d.data.bibliotheek : null, d.data?.omschrijving].filter(Boolean).join(" — ") }))
    .sort((a, b) => a.label.localeCompare(b.label, "nl", { numeric: true }));
  return {
    titel: "Onderdeel plaatsen",
    label: `Kies uit de bibliotheek (${defs.length}; typ om te zoeken), of een leeg onderdeel.`,
    zonder: elementTypeId === "ic" ? "(leeg IC, zonder definitie)" : "(leeg onderdeel, zonder definitie)",
    opties,
    naarElement: (waarde) => onderdeelVoorDefinitie(elements[waarde], { soorten: ONDERDEEL_SOORTEN }),
  };
}

function plaatsOnderdeel(nieuw, { s, diagramId, positie, klik }) {
  const d = s.diagrams?.[diagramId];
  // Een meerdelige definitie (1.14.0, bibliotheek/delen.js): het geplaatste onderdeel wordt deel A
  // van een nieuwe behuizing (U1A in U1); de behuizing komt in het model, niet op het diagram.
  const meer = alsDeelVanNieuweBehuizing(nieuw, s.elements);
  const el = meer ? meer.deel : nieuw;
  const extra = meer ? { [meer.behuizing.id]: meer.behuizing } : {};
  const elements = { ...s.elements, ...extra, [el.id]: el };
  const eerst = onderdeelMetDelen(el, positie, elements);
  if (!eerst || !d) return;
  // Met een klik gekozen (plaatsen: "klik", of het eind van een draad): het midden van het symbool
  // komt op de klik. Anders is `positie` de hoek, zoals de motor hem koos.
  const uit = klik ? onderdeelMetDelen(el, { x: klik.x - eerst.maat.width / 2, y: klik.y - eerst.maat.height / 2 }, elements) : eerst;
  const nodes = d.nodes
    .map((n) => (n.elementId === el.id ? { ...n, position: uit.positie, size: uit.maat } : n))
    .concat(uit.pootjes.map((p) => ({ elementId: p.element.id, position: p.positie, size: p.maat })));
  pasToe(s, { zet: { ...extra, [el.id]: uit.element, ...Object.fromEntries(uit.pootjes.map((p) => [p.element.id, p.element])) }, diagrammen: { [d.id]: { ...d, nodes } } });
}

export const SCHAKELING_ID = "schakeling";

/** De elektrische soort van een pootje (de termen van KiCad, in het Nederlands). */
export const POOTJE_SOORTEN = ["passief", "ingang", "uitgang", "tweerichting", "tri-state", "voeding in", "voeding uit", "open collector", "open emitter", "vrij", "onbepaald", "niet aangesloten"];

const ONDERDEEL_EIGENSCHAPPEN = [
  { key: "waarde", label: "waarde", datatype: "string" },
  // Wat het onderdeel hier doet ("attack"), als label bij naam en waarde (1.38.0, functie.js).
  { key: "functie", label: "functie", datatype: "string" },
  { key: "referentie", label: "referentie", datatype: "string" },
  { key: "bibliotheek", label: "symbool", datatype: "string" },
  { key: "footprint", label: "footprint", datatype: "string" },
  { key: "datasheet", label: "datasheet", datatype: "string" },
  { key: "nietPlaatsen", label: "niet plaatsen", datatype: "boolean" },
  // De onderdeeldefinitie uit de bibliotheek (een NE555): daaruit komen pootjes en symbool, met
  // de handeling "Bijwerken uit de bibliotheek" (sinds 1.8.0, bibliotheek/).
  { key: "definitie", label: "definitie (bibliotheek)", datatype: "element-verwijzing", elementTypes: [DEFINITIE_TYPE] },
  // De binnenkant van zijn definitie (1.13.0, bibliotheek/binnenwerk.js): plaatsen en bijwerken
  // nemen haar over, dubbelklik opent haar (doorklik via betekenis "verwijzing").
  { key: "gedragDiagramId", label: "binnenkant", datatype: "diagram-verwijzing", betekenis: "verwijzing" },
];

/**
 * De pootjes van een onderdeeldefinitie: één regel per pootje in het compartiment `pootjes`. Het
 * nummer is uniek binnen de definitie (controleerDefinitie); de uuid van de regel is de binding
 * met de geplaatste pootjes (`data.definitieVeld`).
 * @type {import("../../diagramcore/types/schema.js").FieldType[]}
 */
const FIELD_TYPES = [
  {
    id: POOTJE_VELDTYPE,
    viewer: "naam-type",
    properties: [
      { key: "naam", label: "naam", datatype: "string", verplicht: true },
      { key: "nummer", label: "nummer", datatype: "string", verplicht: true },
      { key: "soort", label: "soort", datatype: "keuze", opties: POOTJE_SOORTEN.map((s) => ({ waarde: s, label: s })) },
      { key: "functie", label: "functie", datatype: "string" },
      { key: "kant", label: "kant op het symbool", datatype: "keuze", opties: [{ waarde: "", label: "(vanzelf)" }, ...KANTEN.map((k) => ({ waarde: k, label: k }))] },
      { key: "plek", label: "plek op die kant", datatype: "string", placeholder: "1, 2, 3 …" },
      { key: "eenheid", label: "eenheid (deel)", datatype: "string" },
      { key: "verborgen", label: "verborgen", datatype: "boolean" },
    ],
  },
  // Een grenswaarde uit de datasheet (1.33.0, grenswaarden.js): wat het onderdeel hooguit
  // verdraagt. Een spanning staat van het ene pootje naar het andere (VEBO: van E naar B), een
  // stroom loopt door één pootje, een vermogen geldt voor het hele onderdeel.
  {
    id: GRENSWAARDE_VELDTYPE,
    viewer: "naam-type",
    properties: [
      { key: "naam", label: "naam", datatype: "string", verplicht: true, placeholder: "VEBO, IC, Ptot" },
      { key: "grootheid", label: "grootheid", datatype: "keuze", verplicht: true, opties: GROOTHEDEN.map((g) => ({ waarde: g, label: g })) },
      { key: "max", label: "hoogstens", datatype: "string", verplicht: true, placeholder: "6 V, 100 mA, 500 mW" },
      { key: "van", label: "pootje (van)", datatype: "string", placeholder: "nummer of naam" },
      { key: "naar", label: "ten opzichte van pootje", datatype: "string", placeholder: "leeg = aarde" },
      { key: "absoluut", label: "in beide richtingen", datatype: "boolean" },
      { key: "omschrijving", label: "omschrijving", datatype: "string" },
    ],
  },
];

/**
 * De waarde van een passief onderdeel is meer dan een getal (Mark 09-12): bij 10k hoort een
 * tolerantie en een reeks, en wat het onderdeel verdraagt. Eigen velden naast `waarde`, per soort;
 * tekst waar een eenheid bij hoort ("0,25 W", "50 V"), een keuze waar de norm de waarden geeft.
 */
const keuze = (key, label, waarden) => ({ key, label, datatype: "keuze", opties: waarden.map((w) => ({ waarde: w, label: w })) });
const TOLERANTIE = keuze("tolerantie", "tolerantie", ["0,1 %", "0,5 %", "1 %", "2 %", "5 %", "10 %", "20 %"]);
/** De E-reeksen (IEC 60063): het aantal waarden per decade. */
const REEKS = keuze("reeks", "reeks", ["E6", "E12", "E24", "E48", "E96", "E192"]);
const WAARDEVELDEN = {
  weerstand: [TOLERANTIE, REEKS, { key: "vermogen", label: "vermogen", datatype: "string" }, { key: "temperatuurcoefficient", label: "temperatuurcoëfficiënt", datatype: "string" }],
  potmeter: [TOLERANTIE, keuze("verloop", "verloop", ["lineair", "logaritmisch", "omgekeerd logaritmisch"]), { key: "vermogen", label: "vermogen", datatype: "string" }],
  // Het vermogen geldt per helft (zoals in een datasheet).
  dubbelepotmeter: [TOLERANTIE, keuze("verloop", "verloop", ["lineair", "logaritmisch", "omgekeerd logaritmisch"]), { key: "vermogen", label: "vermogen (per helft)", datatype: "string" }],
  condensator: [
    TOLERANTIE,
    REEKS,
    { key: "maxSpanning", label: "maximale spanning", datatype: "string" },
    keuze("dielektricum", "diëlektricum", ["keramisch C0G/NP0", "keramisch X7R", "film", "elektrolytisch", "tantaal", "mica", "papier in olie"]),
  ],
  spoel: [TOLERANTIE, { key: "maxStroom", label: "maximale stroom", datatype: "string" }, { key: "serieweerstand", label: "serieweerstand", datatype: "string" }],
};

/** Een subtype van onderdeel: zelfde bouw, eigen icoon en standaardsymbool. */
const soort = (id, label, kort, omschrijving) => ({
  id,
  erft: "onderdeel",
  label,
  kort,
  omschrijving,
  icoon: `sch-${id}`,
  ...(WAARDEVELDEN[id] ? { properties: WAARDEVELDEN[id] } : {}),
});

/** De papierformaten van KiCad. */
const PAPIER = ["A5", "A4", "A3", "A2", "A1", "A0", "A", "B", "C", "D", "E", "USLetter", "USLegal", "USLedger"];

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
    // Draaien en spiegelen (stap C): een handeling op de selectie, in het rechtsklikmenu en met een
    // toets (motor: ElementType.acties). Werkt op een onderdeel dat in de Studio is geplaatst.
    acties: [
      { id: "draai-rechts", label: "Kwartslag rechts", shortcut: "R", omschrijving: "Draait het onderdeel een kwartslag met de klok mee om zijn midden; de pootjes gaan mee en de draden leggen zich opnieuw.", doe: (el, { s, diagramId }) => pasToe(s, draai(el, { kwartslag: 1 }, s, diagramId)) },
      { id: "draai-links", label: "Kwartslag links", shortcut: "Shift+R", omschrijving: "Draait het onderdeel een kwartslag tegen de klok in om zijn midden; de pootjes gaan mee en de draden leggen zich opnieuw.", doe: (el, { s, diagramId }) => pasToe(s, draai(el, { kwartslag: -1 }, s, diagramId)) },
      { id: "spiegel", label: "Spiegelen", shortcut: "X", omschrijving: "Spiegelt het onderdeel links-rechts; de pootjes gaan mee en de draden leggen zich opnieuw.", doe: (el, { s, diagramId }) => pasToe(s, draai(el, { spiegel: true }, s, diagramId)) },
      // Alleen weergave: de knikken van de draden aan dit onderdeel gaan weg.
      { id: "leg-opnieuw", label: "Draden opnieuw leggen", omschrijving: "Legt de draden aan de pootjes van dit onderdeel opnieuw: haaks, om andere onderdelen heen. Bij een selectie van onderdelen en netten gaan hun draden samen opnieuw, met een schone lei. Alleen de tekening verandert, de schakeling niet.", doe: (el, ctx) => legOpnieuw(el, ctx, () => legDradenOpnieuw(el, ctx.s, ctx.diagramId)) },
      {
        id: "in-patroon",
        label: "In patroon zetten",
        omschrijving: "Zet dit onderdeel (of de geselecteerde) zoals het patroon zegt: naar aarde of voeding staand met aarde onder en voeding boven; een ingangsweerstand liggend met het label aan de buitenkant; een condensator tussen twee chippoten staand. Wat al goed staat blijft staan; een gedraaid onderdeel dat dan over een ander ligt schuift opzij, en de draden gaan opnieuw. Alleen de tekening verandert, de schakeling niet.",
        doe: (el, { s, diagramId, selectie }) => (selectie && selectie.length > 1 && selectie[0] !== el.id ? undefined : pasToe(s, zetInPatroon(selectie && selectie.length > 1 ? selectie : [el.id], s, diagramId))),
      },
      {
        id: "uit-elkaar",
        label: "Uit elkaar schuiven",
        omschrijving: "Schuift dit onderdeel (of de geselecteerde onderdelen) naar de dichtstbijzijnde vrije plek als het over een ander onderdeel heen ligt, met de labels aan zijn pootjes; de andere onderdelen blijven staan. Daarna gaan de draden opnieuw. Alleen de tekening verandert, de schakeling niet.",
        doe: (el, { s, diagramId, selectie }) => (selectie && selectie.length > 1 && selectie[0] !== el.id ? undefined : pasToe(s, schuifUitElkaar(selectie && selectie.length > 1 ? selectie : [el.id], s, diagramId))),
      },
      {
        id: "bijwerken-uit-bibliotheek",
        label: "Bijwerken uit de bibliotheek",
        omschrijving: "Geeft het onderdeel de pootjes en het symbool van zijn gekozen definitie (eigenschap definitie): de eerste keer, en opnieuw als de definitie veranderde. Een pootje houdt zijn draad; een pootje dat niet meer in de definitie staat maar nog een draad heeft blijft staan en wordt gemeld.",
        doe: (el, { s, diagramId }) => pasToe(s, werkBijEnLeg(el, s, diagramId)),
      },
      {
        id: "vastleggen-in-bibliotheek",
        label: "Vastleggen in de bibliotheek",
        omschrijving: "Maakt van dit onderdeel een onderdeeldefinitie in de bibliotheek, met zijn pootjes (nummer, naam, soort, functie) en zijn tekening; het onderdeel verwijst er daarna naar. Komt het uit KiCad, dan komt de definitie uit het symbool in het bronbestand, of verwijst het naar de definitie met hetzelfde lib_id als die er al is. Doet niets bij een onderdeel dat al een definitie heeft.",
        withoutDiagram: true,
        doe: (el, { s }) => pasToe(s, vastleggen(el, s)),
      },
      {
        id: "andere-vorm",
        label: "Andere vorm",
        omschrijving: "Tekent het onderdeel in zijn volgende vorm uit de bibliotheek (bv. De Morgan, of de rechthoekige IEEE-vorm): hetzelfde onderdeel met dezelfde pootjes, anders getekend. De draden blijven; IEEE geldt voor alle delen van een behuizing, De Morgan per deel. Doet niets bij een onderdeel met maar één vorm of uit KiCad.",
        doe: (el, { s, diagramId }) => {
          const w = andereVorm(el, s);
          return pasToe(s, w ? metLeggen(w, s, diagramId, w.onderdelen) : null);
        },
      },
      {
        id: "volgend-deel",
        label: "Volgend deel plaatsen",
        omschrijving: "Bij een meerdelig onderdeel (bv. een 74LS00 met vier poorten en een voedingsdeel): zet het eerste deel van dezelfde behuizing dat nog niet op het schema staat ernaast, met zijn pootjes (U1B naast U1A). Doet niets als alle delen er zijn.",
        doe: (el, { s, diagramId }) => pasToe(s, plaatsVolgendDeel(el, s, diagramId)),
      },
    ],
    hooks: {
      // De controle van de definitie, en bij een behuizing die van haar delen (1.14.0).
      valideer: (el, ctx) => [...controleerOnderdeelTegenDefinitie(el, ctx), ...controleerBehuizing(el, ctx)],
      // Een behuizing hernoemen: de delen heten mee (U3 → U3A, U3B; 1.14.0).
      naHernoemen: hernoemDelen,
      // Kan dit onderdeel rekenen, en waaruit? Alleen-lezen regel in de inspector (1.40.0).
      afgeleideEigenschappen: simulatieRegel,
      // Kiezen bij plaatsen vanuit de taakbalk (1.12.0): de knoppen Onderdeel en IC bieden de
      // definities uit de bibliotheek aan, of een leeg onderdeel.
      keuzeBijPlaatsen: kiesDefinitieBijPlaatsen,
      naPlaatsen: plaatsOnderdeel,
      /** Een onderdeel neemt zijn pootjes mee, en een naamloos net waar daarna niets meer aan hangt. */
      naVerwijderen: (el, { s }) => {
        for (const id of meeMetOnderdeel(el, s.elements)) s.deleteElement(id);
      },
    },
  },
  soort("weerstand", "Weerstand", "R", "Weerstand of weerstandsnetwerk. De twee pootjes zijn gelijkwaardig."),
  soort("potmeter", "Potmeter", "RV", "Regelbare weerstand: twee einden en een loper."),
  soort("dubbelepotmeter", "Dubbele potmeter", "RV", "Twee potmeters op één as (stereo, of de twee weerstanden van een filter): beide helften volgen dezelfde stand."),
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
    // Vast: een pootje versleep je niet (het hoort op zijn plek aan het symbool); slepen vanaf een
    // pootje begint altijd een draad.
    randElement: { ouderTypes: ["onderdeel"], vast: true },
    properties: [
      { key: "nummer", label: "nummer", datatype: "string" },
      { key: "soort", label: "soort", datatype: "keuze", opties: POOTJE_SOORTEN.map((s) => ({ waarde: s, label: s })) },
      // Pootjes van één onderdeel met dezelfde groep zijn gelijkwaardig (de twee van een
      // weerstand): verwissel je ze mét hun draden, dan is het dezelfde schakeling.
      { key: "uitwisselbaar", label: "uitwisselbaar (groep)", datatype: "string" },
      { key: "nietAangesloten", label: "niet aangesloten", datatype: "boolean" },
    ],
    hooks: { valideer: (el, ctx) => [...controleerPootje(el, ctx), ...controleerPootjeTegenDefinitie(el, ctx)] },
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
    // Het punt van een net blijft op het diagram zolang er draden aan hangen: anders liggen die
    // draden er nog wel, maar zie je ze niet (Marks El test, 09-12).
    vanDiagram: "nietMetLijnen",
    properties: [],
    // Handelingen op een net (rechtsklikmenu): een label erbij (hetzelfde net nog een keer op het
    // diagram, het benoemde aansluitpunt van KiCad) en de draden opnieuw leggen. Aarde en voeding
    // erven ze: daar is het label een tweede symbool.
    acties: [
      { id: "label", label: "Label erbij (zelfde net)", shortcut: "L", omschrijving: "Zet hetzelfde net nog een keer op het diagram als label met de naam van het net, zodat je er elders op kunt aansluiten zonder een lange draad. Een naamloos net krijgt een naam (N1, N2).", doe: (el, { s, diagramId, nodeId }) => pasToe(s, labelErbij(el, s, diagramId, nodeId)) },
      { id: "leg-opnieuw", label: "Draden opnieuw leggen", omschrijving: "Legt de draden van dit net opnieuw: haaks, om onderdelen heen; het punt van het net mag naar de eerste aftakking verhuizen. Bij een selectie gaan de draden van alles wat geselecteerd is samen opnieuw. Alleen de tekening verandert, de schakeling niet.", doe: (el, ctx) => legOpnieuw(el, ctx, () => legDradenOpnieuw(el, ctx.s, ctx.diagramId, ctx.nodeId)) },
    ],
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
    // Een eigen symbool bij elk pootje (1.18.0): de lange draad vervalt, zoals KiCad het tekent.
    // De handelingen van het net (label, draden opnieuw) erft het; deze komt erbij.
    acties: [
      { id: "symbool-per-groepje", label: "Los symbool per groepje", omschrijving: "Knipt dit net los: pootjes die dicht bij elkaar liggen vormen een groepje en krijgen samen één eigen symbool eronder; de lange draden tussen de groepjes vervallen. Alleen de tekening verandert, de schakeling niet.", doe: (el, { s, diagramId }) => pasToe(s, symboolPerGroepje(el, s, diagramId)) },
      { id: "symbool-per-pootje", label: "Los symbool bij elk pootje", omschrijving: "Geeft elk pootje op dit net een eigen symbool er vlak onder, en haalt de lange draad weg die ze verbond. Alleen de tekening verandert, de schakeling niet.", doe: (el, { s, diagramId }) => pasToe(s, symboolPerPootje(el, s, diagramId)) },
    ],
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
    // Een eigen symbool bij elk pootje (1.18.0): de lange draad vervalt, zoals KiCad het tekent.
    // De handelingen van het net (label, draden opnieuw) erft het; deze komt erbij.
    acties: [
      { id: "symbool-per-groepje", label: "Los symbool per groepje", omschrijving: "Knipt dit net los: pootjes die dicht bij elkaar liggen vormen een groepje en krijgen samen één eigen symbool erboven; de lange draden tussen de groepjes vervallen. Alleen de tekening verandert, de schakeling niet.", doe: (el, { s, diagramId }) => pasToe(s, symboolPerGroepje(el, s, diagramId)) },
      { id: "symbool-per-pootje", label: "Los symbool bij elk pootje", omschrijving: "Geeft elk pootje op dit net een eigen symbool er vlak boven, en haalt de lange draad weg die ze verbond. Alleen de tekening verandert, de schakeling niet.", doe: (el, { s, diagramId }) => pasToe(s, symboolPerPootje(el, s, diagramId)) },
    ],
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
    // De knop heet naar wat je tekent; het type naar wat het in het model is (motor: knopLabel).
    knopLabel: "Draad",
    omschrijving: "Sluit een pootje aan op een net. Een aansluiting loopt altijd van een pootje naar een net; wat je als draad tekent is een net met zijn aansluitingen.",
    icoon: "sch-draad",
    shape: "edge",
    isConnector: true,
    naarZichzelf: false,
    // In het model loopt een aansluiting van pootje naar net. Tekenen mag ook van pootje naar
    // pootje en van net naar pootje: `naVerbinden` maakt er dan een net met aansluitingen van
    // (bedraad.js). Een aansluiting die toch op een pootje eindigt (uit een plan) meldt de controle.
    verbindingsregels: [
      { bron: { elementTypes: ["pootje"] }, doel: { elementTypes: ["net", "pootje"] } },
      { bron: { elementTypes: ["net"] }, doel: { elementTypes: ["pootje"] } },
    ],
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: DRAADKLEUR },
    // Een draad is altijd haaks; het profiel legt hem (route.js). Geen lijnvorm, boomstijl of
    // vastgezet uiteinde in het lijnmenu.
    lijnVast: true,
    properties: [],
    hooks: {
      /** Je tekent een draad; het model krijgt een net met aansluitingen. */
      naVerbinden: (conn, { s, diagramId, knikken, van, naar }) => {
        const w = verbindAansluiting(conn, s, diagramId, knikken || [], s.elements[conn.source]?.elementType === "pootje" ? naar : van);
        // Zelf getekende hoeken blijven; anders legt de draad zich recht (route.js). Alleen het
        // voorkomen van het net waar deze pootjes op uitkomen: de rest van het net blijft liggen.
        return pasToe(s, knikken?.length ? w : metLeggen(w, s, diagramId, [conn.source, conn.target].filter((id) => s.elements[id]?.elementType === "pootje")));
      },
    },
  },
  notitielijn(["onderdeel", "pootje", "net"]),
  {
    // Een schema als geheel: één of meer bladen (besluit Mark 10-12: "schema met 1..* bladen").
    // In KiCad is elk extra blad een bladsymbool op een ander blad; dat is hier de subschakeling.
    id: "schema",
    label: "Schema",
    omschrijving: "Een schema als geheel: het hoofdblad en de bladen eronder, zoals een KiCad-project.",
    icoon: "sch-subschakeling",
    shape: "sch-blok",
    inPalet: false,
    gedragsVerwijzing: true,
    properties: [
      { key: "gedragDiagramId", label: "hoofdblad", datatype: "diagram-verwijzing", betekenis: "verwijzing" },
      { key: "hoofdbestand", label: "bestandsnaam", datatype: "string" },
    ],
  },
  {
    // Eén blad van een schema: het titelblok, het papierformaat en het paginanummer van één
    // diagram. Elk KiCad-bestand heeft zijn eigen titelblok; de export schrijft het terug.
    id: "blad",
    label: "Blad",
    omschrijving: "Eén blad van een schema: titelblok, papierformaat en paginanummer van een diagram.",
    icoon: "sch-subschakeling",
    // Op het diagram is het blad zijn titelblok (zoals in de hoek van een KiCad-blad).
    shape: "sch-titelblok",
    naamLabel: "geen",
    resizebaar: true,
    minBreedte: 200,
    minHoogte: 80,
    inPalet: false,
    gedragsVerwijzing: true,
    properties: [
      { key: "gedragDiagramId", label: "diagram", datatype: "diagram-verwijzing", betekenis: "verwijzing" },
      { key: "schema", label: "schema", datatype: "element-verwijzing", elementTypes: ["schema"] },
      { key: "pagina", label: "pagina", datatype: "string" },
      { key: "titel", label: "titel", datatype: "string" },
      { key: "datum", label: "datum", datatype: "string" },
      { key: "revisie", label: "revisie", datatype: "string" },
      { key: "bedrijf", label: "bedrijf", datatype: "string" },
      { key: "opmerkingen", label: "opmerkingen (één per regel)", datatype: "tekst" },
      { key: "papier", label: "papier", datatype: "keuze", opties: [{ waarde: "", label: "vanzelf (naar de tekening)" }, ...PAPIER.map((p) => ({ waarde: p, label: p }))] },
      { key: "bestand", label: "bestandsnaam", datatype: "string" },
    ],
  },
  {
    // Het bestand waar een geïmporteerd blad uit komt (KiCad), ongewijzigd bewaard. Geen deel van
    // de schakeling en niet te tekenen: de export naar KiCad schrijft hierin wat veranderd is.
    id: "bronbestand",
    label: "Bronbestand",
    omschrijving: "Het bestand waaruit een blad is geïmporteerd, bewaard voor de export terug naar KiCad.",
    icoon: "sch-net",
    shape: "sch-net",
    inPalet: false,
    properties: [
      { key: "formaat", label: "formaat", datatype: "string" },
      { key: "hoofdbestand", label: "hoofdbestand", datatype: "string" },
    ],
  },
  {
    // De bibliotheek (sinds 1.8.0, bibliotheek/README.md): wat een NE555 ís, los van waar hij op
    // een schema staat. Een M1-element (besluit Mark 10-12), te maken in de bibliotheekmap van het
    // project of te lezen uit KiCad; niet in het palet van een schakeling. Een onderdeel verwijst
    // ernaar (eigenschap definitie) en krijgt er zijn pootjes en symbool uit.
    id: DEFINITIE_TYPE,
    label: "Onderdeeldefinitie",
    kort: "DEF",
    omschrijving: "Een soort onderdeel in de bibliotheek (bv. NE555): de pootjes met nummer, naam, soort en functie, het symbool, het datasheet en de binnenkant. Een geplaatst onderdeel verwijst ernaar.",
    icoon: "sch-onderdeel",
    shape: "sch-blok",
    naamLabel: "binnen",
    inPalet: false,
    resizebaar: true,
    minBreedte: 80,
    minHoogte: 40,
    gedragsVerwijzing: true,
    properties: [
      { key: "omschrijving", label: "omschrijving", datatype: "tekst", betekenis: "beschrijving" },
      { key: "onderdeeltype", label: "soort onderdeel", datatype: "keuze", opties: ["onderdeel", "weerstand", "potmeter", "dubbelepotmeter", "condensator", "spoel", "diode", "led", "transistor", "buis", "trafo", "opamp", "regelaar", "ic", "schakelaar", "kristal", "zekering", "relais", "stekker"].map((w) => ({ waarde: w, label: w })) },
      { key: "datasheet", label: "datasheet", datatype: "string", placeholder: "https://… of een bestand" },
      { key: "gedragDiagramId", label: "binnenkant", datatype: "diagram-verwijzing", betekenis: "verwijzing" },
      { key: "bibliotheek", label: "uit KiCad (lib_id)", datatype: "string" },
      { key: "footprint", label: "footprint", datatype: "string" },
      // 1.25.0: het simulatiemodel als SPICE-tekst (een .subckt, bv. een gedragsmodel uit de
      // datasheet); spice.js neemt het op. De velden van KiCad (Sim.*) staan in data.sim.
      { key: "simModel", label: "simulatiemodel (SPICE)", datatype: "tekst" },
      // 1.37.0: het gedrag van een digitale chip als toestandsdiagram (profiel statemachine); de
      // live motor rekent de chip daaruit, ngspice blijft het gedragsmodel rekenen (digitaleChips.js).
      { key: "toestandsdiagram", label: "gedrag (toestandsdiagram)", datatype: "diagram-verwijzing" },
      { key: "schmitt", label: "schmitt-trigger op", datatype: "string", placeholder: "clk", zichtbaarAls: { key: "toestandsdiagram" } },
      // 1.71.0: het gedrag als code (een WASM-module, softwareOnderdeel.js): waar het artefact staat,
      // de pin (commit of tag) en wat per pootje afwijkt. Alleen de live motor rekent de code.
      { key: "software", label: "gedrag (software, .wasm)", datatype: "string", placeholder: "pad of URL van het .wasm-bestand" },
      { key: "softwareRepo", label: "repo van de software", datatype: "string", zichtbaarAls: { key: "software" } },
      { key: "softwareVersie", label: "versie van de software (commit of tag)", datatype: "string", zichtbaarAls: { key: "software" } },
      { key: "softwareInstelling", label: "pootjes en knoppen van de software", datatype: "tekst", placeholder: "cv: schaal=5 bits=12 bereik=0..5\nknop attack: bereik=1..2000 eenheid=ms", zichtbaarAls: { key: "software" } },
      { key: "versie", label: "versie", datatype: "string" },
    ],
    compartments: [
      { id: POOTJES_COMPARTIMENT, label: "pootjes", fieldType: POOTJE_VELDTYPE },
      { id: GRENSWAARDEN_COMPARTIMENT, label: "grenswaarden", fieldType: GRENSWAARDE_VELDTYPE },
    ],
    // Het binnenwerk (1.13.0): een schakeling op een eigen diagram, met de pootjes als poorten.
    acties: [
      {
        id: "binnenkant-maken",
        label: "Binnenkant maken of bijwerken",
        omschrijving: "Maakt het diagram met wat er in dit onderdeel zit (de binnenkant), met elk pootje van de lijst als poort; bestaat het al, dan komen ontbrekende poorten erbij en krijgen ze de naam en soort uit de lijst. Een geplaatst onderdeel neemt de binnenkant over bij bijwerken; dubbelklik opent haar.",
        withoutDiagram: true,
        doe: (el, { s }) => pasToe(s, maakBinnenkant(el, s)),
      },
    ],
    hooks: {
      valideer: (el) => [...controleerDefinitie(el), ...controleerGrenswaarden(el, pootjesVan(el))],
      // Uit de boom op een schakeling slepen = een onderdeel plaatsen dat naar deze definitie
      // verwijst (kiezen bij plaatsen, 1.9.0); de definitie zelf komt niet op de schakeling.
      neerzettenAls: (def, { diagramTypeId, projectId }) => (diagramTypeId && diagramTypeId !== SCHAKELING_ID ? null : onderdeelVoorDefinitie(def, { soorten: ONDERDEEL_SOORTEN, projectId })),
    },
  },
];

/** De elementtypen die een onderdeel zijn: "onderdeel" en zijn soorten (weerstand, ic, …). */
const ONDERDEEL_SOORTEN = new Set(elementTypes.filter((et) => et.id === "onderdeel" || et.erft === "onderdeel").map((et) => et.id));

/** @type {import("../../diagramcore/types/schema.js").DiagramType} */
export const schakelingDiagramType = {
  id: SCHAKELING_ID,
  label: "Schakeling",
  // 1.23.0 (12-12): patronen (patronen.js `zetInPatroon`): een onderdeel met twee pootjes staat
  // zoals zijn patroon in de netlijst zegt. Naar aarde/voeding staand (aarde onder), ingangsweerstand
  // liggend met het label buiten, condensator tussen twee chippoten staand. Op het diagram en op een
  // selectie; wat daarna over een ander ligt schuift opzij.
  // 1.22.0 (12-12): aarde en voeding per groepje (bedraad.js `symboolPerGroepje`, Mark: "de
  // aarde losknippen en bij elk groepje los zetten; dat scheelt lijnen"). Pootjes binnen vijf keer
  // de steek van elkaar delen één symbool; op het net en op het hele diagram.
  // 1.21.0 (12-12): onderdelen uit elkaar schuiven (bedraad.js `schuifUitElkaar`): wat over een
  // ander onderdeel heen ligt (stem1 van VCF8: 10 van de 39) schuift naar de dichtstbijzijnde vrije
  // plek, met de labels aan zijn pootjes; daarna gaan de draden opnieuw. Op het diagram en op een
  // selectie.
  // 1.20.0 (12-12): draden van een selectie samen opnieuw leggen. "Draden opnieuw leggen" op een
  // selectie van onderdelen en netten legt hun netten in één ronde opnieuw, met een schone lei en
  // van klein naar groot (bedraad.js `legSelectieOpnieuw`, via M3 ctx.selectie).
  // 1.19.0 (11-12): ruimte tussen de lijnen. "Draden opnieuw leggen (heel diagram)" zet eerst
  // pootjes en netpunten op het raster (een gegenereerd KiCad-schema lag er 1,1 naast, en dan zag
  // de router die draden niet); de router houdt liever twee cellen afstand van een ander net
  // (router.js OP_TWEE). Op stem1 van VCF8: hoeken 166 → 47, kruisingen 52 → 11.
  // 1.18.0 (11-12): aarde en voeding los bij elk pootje (bedraad.js `symboolPerPootje`): elk
  // pootje op aarde of voeding krijgt een eigen symbool er vlak onder of boven, de lange draad
  // vervalt. Handeling op aarde/voeding en op het hele diagram (ook voor de assistent).
  // 1.17.0 (11-12): IEEE naar KiCad met het voedingsdeel. Een behuizing in IEEE-vorm waarvan de
  // definitie een apart voedingsdeel heeft (74LS00, eenheid E) gaat als het IEEE-symbool naar KiCad;
  // de voedingspootjes, daar gedeeld (eenheid 0), krijgen een label naar het net van het
  // voedingsdeel. Het model blijft gelijk. Pootjesstijlen (bolletje, klok, polariteit) tekent
  // tekenSymbool, dus ook bij een import; koppelen op lib_id herkent ook de IEEE-vorm.
  // 1.16.0 (11-12): vormen. Een definitie (of een deel ervan) kan meer vormen hebben: dezelfde
  // pootjes, een andere tekening (De Morgan, IEEE; `vormen`, bibliotheek/vormen.js). Een geplaatst
  // onderdeel kiest er een met "Andere vorm" (`data.stijl`); IEEE geldt voor de hele behuizing.
  // 1.15.0 (11-12): delen naar KiCad en terug (een deel is een eenheid van zijn behuizing, de
  // referentie komt van de behuizing) en bij importeren koppelen aan de bibliotheek op lib_id.
  // 1.14.0 (11-12): meerdelige onderdelen (bibliotheek/delen.js; velden afgesproken met
  // M2-ELECTRONICA). Een behuizing (U1, op geen diagram) met delen (U1A, `data.behuizing`,
  // `data.eenheid`) die de pootjes hebben; gedeelde pootjes (eenheid 0) op elk deel; "Volgend deel
  // plaatsen"; hernoemen van de behuizing hernoemt de delen (M3-hook naHernoemen).
  // 1.13.0 (11-12): binnenwerk. Een onderdeeldefinitie krijgt met "Binnenkant maken" een schakeling
  // op een eigen diagram met haar pootjes als poorten (bibliotheek/binnenwerk.js); een geplaatst
  // onderdeel neemt de verwijzing over (eigenschap binnenkant), dubbelklik opent haar. Voorbeelden:
  // NE555 en 7805 (bibliotheek/voorbeelden.js).
  // 1.12.0 (11-12): "Vastleggen in de bibliotheek" maakt van een getekend onderdeel een definitie
  // (bibliotheek/vastleggen.js); de knoppen Onderdeel en IC bieden de definities aan (M3-hook
  // keuzeBijPlaatsen); bijwerken laat de tekening van een onderdeel uit KiCad staan. Een definitie
  // uit een gebruikt project: de verwijzing noemt het project ({projectId, profielId, elementId}).
  // 1.11.0 (11-12): een schema met titelblok voor een hier getekend diagram (handeling "Schema en
  // titelblok"); het blad staat als titelblok op het diagram.
  // 1.10.1 (11-12): naar KiCad staan naam en waarde van een gespiegeld of gedraaid onderdeel
  // naast het symbool (KiCad spiegelt de uitlijning van een veld mee).
  // 1.10.0 (11-12): schema met bladen. De import maakt een `schema` en per blad een `blad` met
  // titelblok, papier en paginanummer; de export schrijft ze terug, ook het hele schema als zip.
  // 1.9.1 (11-12): naar KiCad gaat een onderdeel met een definitie als het echte KiCad-symbool
  // (of, bij een eigen definitie, onder haar eigen naam); ook een chip met een eigen aantal pootjes.
  // 1.9.0 (10-12): kiezen bij plaatsen. Een onderdeeldefinitie uit de boom op de schakeling slepen
  // plaatst een onderdeel dat ernaar verwijst (M3-hook neerzettenAls), van de soort uit de
  // definitie, met symbool en pootjes.
  // 1.8.0 (10-12): de bibliotheek van onderdeeldefinities (bibliotheek/): elementtype
  // `onderdeeldefinitie`, eigenschap `definitie` op het onderdeel, de handeling "Bijwerken uit de
  // bibliotheek" (onderdeel en heel diagram); een onderdeel met een definitie krijgt daaruit zijn
  // symbool en pootjes, ook bij plaatsen en draaien.
  // 1.7.2 (10-12): een pootje dat op het raster gezet wordt belandt niet op iets van een ander
  // net (dan het rasterpunt aan de andere kant).
  // 1.7.1 (10-12): een verplaatst onderdeel komt met zijn pootjes op het raster (niet alleen met
  // zijn hoek); een label aan één pootje blijft op de lijn van dat pootje.
  // 1.7.0 (10-12): een onderdeel uit KiCad draaien en spiegelen (uit zijn bronbestand opnieuw
  // getekend, `data.kicadStand`); de export schrijft de stand terug.
  // 1.6.1 (10-12): "Draden opnieuw leggen (heel diagram)" is een handeling van het diagramtype
  // (`acties`), dus ook voor de assistent en de MCP; elke handeling heeft een omschrijving.
  // 1.6.0 (10-12): naar KiCad gaat ook wat hier getekend is: onderdelen (eigen symbolen, in hun
  // stand), aarde, voeding en labels, en een heel schema dat niet uit KiCad komt.
  // 1.5.0 (09-12): rondreis met KiCad, eerste stap. Een geïmporteerd blad bewaart zijn bestand
  // (elementtype `bronbestand`) en gaat terug als .kicad_sch met wat hier veranderd is.
  // 1.4.1 (09-12): alle draden van een diagram opnieuw leggen (menu Schakeling, `legAlleDraden`).
  // 1.4.0 (09-12): draden gaan om onderdelen heen (router.js), een net met drie of meer draden
  // ligt als een boom, en op elke aftakking staat een stip.
  // 1.3.0 (09-12): draden liggen recht. Het profiel legt de route zelf (route.js), ook na
  // verplaatsen (hook naVerplaatsen); raster en lijnvorm staan vast (rasterVast, lijnVast).
  // 1.2.0 (09-12): tekenen. Een onderdeel komt met symbool en pootjes; een draad van pootje naar
  // pootje wordt een net met twee aansluitingen; loslaten op een draad sluit aan op dat net.
  // 1.1.0 (09-12): de relatie heet Aansluiting (was Draad); het id `draad` blijft.
  // 1.64.0 (25-12, vraag Mark): een jumper rekent (jumper.js) en is te bedienen als schakelaar: een soldeerjumper of
  // een pinheader met referentie JP; met drie pootjes zijn het twee bruggen.
  // 1.63.0 (25-12, vraag Mark): een jack met schakelcontact rekent (jack.js): zonder plug dicht, met plug open; een
  // dubbele jack heeft twee plugs. En een waarde met iets erachter (10uF/25V) wordt gelezen.
  // 1.62.0 (25-12, vraag Mark): de diodefamilies van 1.55.0 hebben hun serieweerstand (diodes.js); de live kern
  // houdt daarbij nu één vorm (CC-SPICE, f2778d75).
  // 1.61.0 (25-12, vraag Mark): een chorus met een emmertjeslijn als voorbeeld (voorbeelden/chorus.js): MN3007,
  // MN3101 en een langzame oscillator die de klok laat zwaaien. Het nummer 1.60.0 is niet gebruikt.
  // 1.59.0 (25-12, vraag Mark): de buizenversterker en de losse eindtrap rekenen met de luidspreker van 1.53.0
  // (spreekspoel en resonantie) in plaats van een weerstand van 8 Ω.
  // 1.58.0 (25-12, vraag Mark): de bedrading van een elektrische gitaar als voorbeeld (voorbeelden/gitaar.js), met het
  // gitaarelement als onderdeel. De rubriek heet nu "Gitaar en effecten". 1.57.0 is van ONDERDEELBIEB (BBD).
  // 1.57.0 (25-12, vraag Mark): de emmertjeslijn (BBD) en haar klokchip (bbd.js). De klok is een spanning die de
  // frequentie voorstelt (1 V = 100 kHz); alleen de live motor vertraagt mee, ngspice rekent een vaste vertraging.
  // 1.56.0 (25-12, vraag Mark): een veergalm als voorbeeld (voorbeelden/galm.js). De veertank is een onderdeel met
  // twee vertragingslijnen (de T-kaart, sinds 25-12 ook in de live kern). 1.53.0 tot en met 1.55.0 zijn van ONDERDEELBIEB (luidspreker, OTA, JFET en diodes op typenaam).
  // 1.55.0 (25-12, vraag Mark): een diode op haar typenaam (diodes.js): zener, Schottky, germanium, signaaldiode
  // en gelijkrichter; tot nu toe rekende elke diode zonder eigen model als dezelfde ideale siliciumdiode.
  // 1.54.0 (25-12, vraag Mark): gangbare JFET's op typenaam (jfet.js), met het midden van de datasheet.
  // 1.53.0 (25-12, vraag Mark): de luidspreker als spreekspoel met resonantie (luidspreker.js) en de
  // transconductantieversterker LM13700 / CA3080 (ota.js). 1.52.0 is van M2-ELECTRONICA (geluidsschakelingen).
  // 1.52.0 (25-12, vraag Mark): drie gitaarpedalen als voorbeeld (voorbeelden/pedalen.js): Tube Screamer, Big Muff
  // en wah. Op de binnenkant van een blok staan de stippen nu ook in een net met een poort (vormen.js).
  // 1.51.0 (25-12, vraag Mark): een relais rekent (relais.js): spoel, anker met hysterese, wisselcontacten.
  // 1.50.0 (25-12, vraag Mark): de schakelmatrix MT8816 rekent (schakelmatrix.js), en in de voedingslijn de
  // schakelende regelmodule (R-78), de buck-regelaar (TPS563201), de zekering en de ferrietkraal (voedingsdelen.js).
  // 1.49.0 (24-12, vraag Mark): de A/D-converter AD7606 rekent in de seriële stand; de MCP3208 rondt goed af bij een
  // klok tot 8 kHz (was 6).
  // 1.48.0 (24-12, vraag Mark): de A/D-converter MCP3208 rekent (digitaleOmzetters.js), nauwkeurig en live; een
  // digitale chip in de live kern kan daarvoor ook spanningen lezen (`analoog` in digitaal.js).
  // 1.47.0 (24-12, vraag Mark): flipflops, registers en tellers rekenen (digitaleTellers.js): 74x74, 273, 374, 574,
  // 161, 163, 393 en 4020, 4024, 4040 (ook als 74HC). De ULN2803A en 6N138 hebben een stroomgrens.
  // 1.46.0 (24-12, vraag Mark): de 74x245, ADG408, ADG409 en 4051 rekenen live sneller (vier 245's: 277 → 17 %
  // van de echte tijd; vier ADG408's of 4051's: 32 → 16 %). Een dicht kanaal lekt niet meer 1 nS.
  // 1.45.0 (24-12, vraag Mark): gewone poorten rekenen (digitalePoorten.js): 74-serie 00, 02, 04, 08, 10, 11,
  // 20, 21, 27, 32, 86, 125, 126 en 132, losse poorten 1Gxx, en 4001, 4011, 4030, 4049, 4050, 4069, 4070,
  // 4071, 4077, 4081 en 4093. De 74HC14 rekent live ongeveer negen keer zo snel als er vier in het schema staan.
  // 1.44.0 (24-12, vraag Mark): digitale chips rekenen (digitaleModellen.js): 74-serie 14, 1G17, 1G125,
  // 541, 245, 138, 238, 154, 595 en 165, CD40106, ULN2803A, optocouplers 6N138 en H11L1, ADG408/409. De live
  // motor rekent de 595 en 165 als gebeurtenis. Een deel zonder waarde neemt die van zijn behuizing.
  // 1.43.0 (24-12, vraag Mark): meer onderdelen uit de bibliotheek rekenen (chipmodellen.js): 555,
  // SSI2164, 78xx/79xx/1117/MCP1700, 2N7002, BAT54S, losse MOSFET, diode en TVS. LM311, 74HC4051 en
  // TL074 met de pootjesnamen van KiCad. Een FET, reeks of diodebrug zonder model wordt overgeslagen
  // met de reden, in plaats van stil als NPN of losse diode te rekenen.
  // 1.42.0 (23-12, vraag Mark): het voorbeeld Buizenversterker met Drive (tweede triode), toonregeling,
  // Volume en een uitgang met de luidspreker op het blokschema. Alleen het voorbeeld; de taal is gelijk.
  // 1.41.0 (23-12, vraag Mark via SIMSCH): de buizenversterker rekent als geheel, vanaf het lichtnet:
  // EL34, GZ34, uitgangs- en nettransformator, luidspreker en lichtnet (voorbeelden/eindtrap.js).
  // 1.40.0 (23-12, vraag Mark): bij een onderdeel staat of en waaruit het rekent (regel "simulatie",
  // simulatieStand.js: geprobeerd met de vertaler en de live motor). De voorbeelden verwijzen naar
  // hun definitie met profiel en element, zodat de inspector haar toont.
  // 1.39.0 (22-12, voorstel SIMSCH, akkoord Mark): de triodetrap rekent: V1 heeft de definitie
  // ECC83 met het model van Koren (voorbeelden/ecc83.js), de voeding heet +250V; een spec van een
  // voorbeeld kan onderdeeldefinities dragen (bouw.js). Rekent in ngspice en live (de live kern kent ln/sqrt/pow sinds 22-12).
  // 1.38.1 (17-12, bevinding SIMSCH): in het donkere thema is een pinnaam in een chip weer te lezen
  // (opVlak.js), en de naam boven een losse poort ook.
  // 1.38.0 (17-12, vraag Mark via SIMSCH): een onderdeel heeft een functie ("attack" bij P1), als
  // label bij naam en waarde, en als veld `Functie` heen en terug naar KiCad (functie.js).
  // 1.37.0 (16-12, opdracht Mark via SIMULATIE): gedrag van een chip als toestandsdiagram
  // (eigenschappen toestandsdiagram en schmitt op de definitie, digitaleChips.js) en de 4013.
  // 1.36.2 (14-12, bevinding SIMSCH): een PNP zonder bibliotheek (BC557) werd een NPN; `isPnp` kijkt
  // nu naar de variant, de KiCad-naam en het typenummer elk apart.
  // 1.36.1 (13-12, bevinding SIMSCH): een PULSE herhaalt zich. De startreset van de 4017 kwam elke
  // 2 s terug en het duwtje van de LM311 elke seconde; nu beide eenmalig. Dat duwtje hield de trage
  // klok van de sequencer toevallig gaande: de LM311 staat nu de eerste 20 µs uit, zodat een
  // oscillator met integrator (werkpunt op de omslag) in ngspice meteen aanloopt.
  // 1.36.0 (13-12): de decadeteller 4017 als gedragsmodel (chipmodellen.js, vraag van Mark via
  // SIMSCH voor een sequencer): een Johnson-teller uit vijf D-flipflops van condensatoren en
  // stroombronnen, zodat ngspice en de live motor dezelfde netlijst rekenen (vorm met CC-SPICE).
  // De flipflop (`dFlipflop`) is de bouwsteen voor latere digitale modellen.
  // 1.35.2 (13-12): LM311 sneller (τ = 5 µs; 20 µs maakte een oscillator van 1 kHz 7 % te laag)
  // en met een duwtje bij de start (1 µA, 20 µs), zodat een oscillator ook in ngspice altijd aanloopt.
  // 1.35.1 (13-12): het LM311-model (chipmodellen.js) krijgt een reactietijd van 20 µs en een
  // zwakke vergrendeling (bevinding SIMSCH, regel van CC-SPICE): in een oscillator liep ngspice
  // vast of bleef het in het werkpunt staan. Nu ngspice en live allebei ~172 Hz waar 172 hoort.
  // 1.35.0 (13-12): dubbele potmeter (soort `dubbelepotmeter`, vraag van SIMSCH voor het filter
  // Sallen-Key): twee potmeters op één as, de pootjes zoals R_Potentiometer_Dual van KiCad (1-2-3
  // helft A, 4-5-6 helft B, lopers op 2 en 5). naarSpice schrijft vier weerstanden op één stand
  // en één regel in `bedienbaar` (soort potmeter), dus één knop; het vermogen geldt per helft.
  // 1.34.0 (13-12): blokken naar KiCad (kicad/naarKicad.js, `exporteerBlokkenKicad`). Een hier
  // getekend diagram met subschakelingen gaat als hoofdblad met de binnenkant van elk blok als
  // eigen bestand: het blok als bladsymbool, de poort binnen als hiërarchisch label. Hersteld: een
  // aarde- of voedingssymbool midden op een draad hing in KiCad los; de draad wordt daar geknipt.
  // 1.33.0 (13-12): grenswaarden (grenswaarden.js). De onderdeeldefinitie krijgt een compartiment
  // `grenswaarden` (veldtype `grenswaarde`): wat het onderdeel hooguit verdraagt, uit de datasheet
  // (VEBO 6 V van E naar B, IC 100 mA door C). `naarSpice` geeft ze terug als `grenzen`, in knopen
  // en stroomvectoren van de netlijst, samen met het vermogen van een weerstand of potmeter, de
  // maximale spanning van een condensator en de maximale stroom van een spoel; `meetGrenzen`
  // rekent ze na op een uitkomst. De waarschuwing op het scherm is aan de simulatie (SIMSCH).
  // 1.32.1 (13-12): de voorbeeldschakelingen gaan naar KiCad. De bouwer (voorbeelden/bouw.js) legt
  // de stand vast (`data.stand`) en, als het symbool niet het standaardsymbool van de soort is, de
  // variant (`data.symboolVariant`: elco, zener, pnp, ne555); `symboolVoor` neemt die variant.
  // Hersteld in de export: een stip waar vier takken van één net in één punt samenkomen.
  // 1.32.0 (13-12): het simulatiemodel gaat mee naar KiCad (kicad/simVelden.js). De export schrijft
  // de `Sim.*`-velden van een onderdeel en zijn definitie op het symbool (nieuw en geïmporteerd);
  // een eigen modeltekst van de definitie gaat als `<naam>.lib` naast het schema mee (`bijlagen`).
  // 1.31.0 (13-12): standaardmodellen dichter bij echte onderdelen (bevinding SIMSCH). Een led
  // zonder eigen model krijgt het model van zijn kleur (doorlaatspanning 1,8 tot 3,0 V bij 10 mA,
  // `ledModel` in spice.js) in plaats van een gewone diode; de standaardtransistor krijgt een
  // doorslag van de basis-emitterovergang bij 6 V sperspanning (`EB_DOORSLAG`).
  // 1.30.0 (13-12): een run van een schakeling bewaren. runModeldelen.js levert waar de run op
  // draaide (het schema zonder tekening, de standen) en de golfvorm als CSV; de Studio bewaart het
  // als registratie in het domein simulatie (simulatie/runRecord.js, studio/simulatieOpslag.js).
  // 1.29.0 (13-12): meten in de simulatie. naarSpice geeft `knoopVan` terug (de knoop van elk
  // pootje, net en elke draad), zodat een meter (probe) op een plek in het schema de spanning toont.
  // 1.28.0 (13-12): bedienen in de simulatie. naarSpice kent `stand` (potmeter: pos, schakelaar:
  // dicht) en geeft `bedienbaar` terug; een schakelaar met twee pootjes doet mee (open 1 GΩ, dicht
  // 0,01 Ω), een hier getekende potmeter vindt zijn loper op naam. Voorbeeld: led met schakelaar
  // en dimmer.
  // 1.27.0 (13-12): een schakeling in de tijd doorrekenen (simulatie/transient.js: netlijst met
  // analyse, bron op elk voedingsnet, de stroom door elke led) voor de zichtbare simulatie in de
  // activiteit Simulatie; naarSpice geeft daarvoor `apparaten` en `voedingen` terug. De motor
  // (ngspice als WASM, simulatie/spiceMotor.js) wordt alleen door de Studio geladen.
  // 1.26.2 (13-12): de ingebouwde modellen (transistor, diode, led) volgen de naam van het pootje
  // (B C E, A K) vóór het nummer: een hier getekend symbool nummert anders dan KiCad, waardoor
  // collector en basis verwisseld en een led omgekeerd in de netlijst kwamen.
  // 1.26.1 (12-12): de multiplexer en de comparator schakelen met een gestuurde geleiding in plaats
  // van een SW-schakelaar (die stond in een AC-analyse niet aan); de netlijst krijgt een lek op
  // elke knoop (.options rshunt), zodat een open ingang het werkpunt niet breekt.
  // 1.26.0 (12-12): ingebouwde gedragsmodellen voor gangbare chips in de SPICE-netlijst
  // (chipmodellen.js; stap 4 van het plan Simulatie): multiplexer 4051, comparator LM311,
  // referentie ADR42x, en de uitgangen van een DAC (AD57x4, DACxx8S085) als stuurbare bron.
  // 1.25.0 (12-12): de schakeling als SPICE-netlijst (spice.js; stap 3 van het plan Simulatie).
  // Simulatiemodel uit KiCads Sim.*-velden (onderdeel en definitie, data.sim, ook bij import), een
  // modeltekst in de definitie (simModel), of een ingebouwd model; anders overgeslagen met reden.
  // 1.24.0 (12-12): de binnenkant van een definitie uit een gebruikt project gaat mee als
  // verwijzing met het project ({projectId, profielId, diagramId}); dubbelklik opent haar.
  // 1.65.0 (26-12): de MT8816 als kiezer (waarde `MT8816 kiezer`, schakelmatrix.js): een bron per uitgang, zonder
  // schakelaars in de vergelijkingen, zodat een kaart met acht chips live start. Alleen het simulatiemodel.
  // 1.66.0 (26-12): draaiknop (encoder, draaiknop.js) met drukknop, en de MCP23017 als elektrisch model
  // (poortuitbreider.js): pull-ups en vaste uitgangen, zonder I2C.
  // 1.67.0 (26-12): de decoders 74x138, 74x238 en 74x154 rekenen live als chip (CHIPS).
  // 1.68.0 (26-12): een 74x595 met OE vast aan VSS rekent live helemaal als chip (SR595AAN); de vertaler kiest.
  // 1.69.0 (26-12): de 74x165 rekent live helemaal als chip (SR165).
  // 1.70.0 (26-12): een te korte laadpuls op een 74x165 (C van CS naar PL) rekent langer, met een melding (laadpuls.js).
  // 1.71.0 (26-12, vraag Mark via CC-SPICE; plan Digitale onderdelen §6, stap 5): het softwareonderdeel. Een
  // onderdeeldefinitie kan naar een WASM-module wijzen (software, softwareRepo, softwareVersie, softwareInstelling);
  // in de netlijst een subcircuit met plaatshouders, live rekent de code (softwareOnderdeel.js).
  versie: "1.71.0",
  // De symbolen rekenen met 10 px (1 rastereenheid); op het standaardraster van 16 liggen de
  // pootjes van twee onderdelen na verslepen niet op één lijn, en krijgt een draad een knikje.
  raster: 10,
  // Altijd op dat raster, ongeacht de voorkeur: anders liggen pootjes en punten net naast elkaar.
  rasterVast: true,
  // Een onderdeel zet je neer waar je klikt, niet op een vrije plek (waar het onder de draden kan vallen).
  plaatsen: "klik",
  // Een draad teken je met een klik per hoek (slepen kan ook): de tekenaar bepaalt de loop.
  lijnTekenen: "hoeken",
  assistent: {
    aanwijzingen: [
      "Het model is een netlijst: onderdelen met pootjes, netten, en aansluitingen (type draad) van pootje naar net (bron = het pootje, doel = het net). Nooit een aansluiting van pootje naar pootje of van net naar net.",
      "Elk onderdeel heeft per aansluiting een eigen pootje (eigenschap nummer), op de rand van het onderdeel via `in`; ook een weerstand heeft er twee.",
      "Alles wat elektrisch verbonden is hangt aan hetzelfde net; een net met drie pootjes is één net met drie aansluitingen.",
      "Een subschakeling is een onderdeel met een eigen diagram als binnenkant (eigenschap binnenkant); zijn pootjes staan ook op dat diagram en hangen daar met een tweede aansluiting aan het net binnen.",
      "Aarde en voeding zijn netten van het type aarde en voeding; gebruik er één per naam (GND, +5V) voor de hele schakeling.",
      "Naam van een onderdeel is zijn referentie (R1, C2, U1); de waarde (10k, 100n, TL072) staat in de eigenschap waarde. Wat het onderdeel hier doet (attack, volume) staat in de eigenschap functie; die wordt naast naam en waarde getekend.",
    ],
  },
  style: "uml-klassiek",
  randAanhechting: "zwevend",
  fieldTypes: FIELD_TYPES,
  elementTypes,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
  // Handelingen op het hele diagram: in het menu Schakeling, in het rechtsklikmenu van het lege
  // canvas, en aan te roepen door de assistent en de MCP.
  acties: [
    {
      id: "schema-maken",
      label: "Schema en titelblok voor dit diagram",
      omschrijving: "Maakt van dit diagram een schema met één blad, met een titelblok (titel, datum, revisie, pagina) rechtsonder op het diagram; je vult het in via de eigenschappen en de export naar KiCad schrijft het in het bestand. Doet niets als het diagram al een blad heeft (zoals na een import uit KiCad).",
      doe: ({ s, diagramId }) => pasToe(s, maakSchemaVoorDiagram(s, diagramId)),
    },
    {
      id: "leg-alle-draden",
      label: "Draden opnieuw leggen (heel diagram)",
      omschrijving: "Zet eerst de pootjes en de punten van netten op het raster (een onderdeel schuift hooguit een halve stap) en legt dan alle draden van het diagram opnieuw vanaf een schone lei: haaks, om onderdelen heen, korte netten eerst en aarde en voeding als laatste. Zelf getekende hoeken vervallen. Alleen de tekening verandert, de schakeling niet.",
      doe: ({ s, diagramId }) => pasToe(s, legAlleDraden(s, diagramId)),
    },
    {
      id: "in-patroon",
      label: "Patronen netjes zetten (heel diagram)",
      omschrijving: "Zet alle onderdelen met twee pootjes zoals hun patroon zegt (naar aarde of voeding staand, ingangsweerstand liggend met het label buiten, condensator tussen twee chippoten staand), schuift wat dan over een ander ligt opzij en legt de draden opnieuw. Alleen de tekening verandert, de schakeling niet.",
      doe: ({ s, diagramId }) => pasToe(s, zetInPatroon(null, s, diagramId)),
    },
    {
      id: "uit-elkaar",
      label: "Onderdelen uit elkaar (heel diagram)",
      omschrijving: "Schuift onderdelen die over elkaar heen liggen naar de dichtstbijzijnde vrije plek (het grootste blijft staan, de kleinere wijken, in stappen van de steek van de pootjes), met de labels aan hun pootjes, en legt dan alle draden opnieuw. Alleen de tekening verandert, de schakeling niet.",
      doe: ({ s, diagramId }) => pasToe(s, schuifUitElkaar(null, s, diagramId)),
    },
    {
      id: "symbolen-per-groepje",
      label: "Aarde en voeding per groepje (heel diagram)",
      omschrijving: "Knipt op het hele diagram aarde en voeding los: pootjes die dicht bij elkaar liggen krijgen samen één eigen symbool (aarde eronder, voeding erboven), en de lange draden tussen de groepjes vervallen. Alleen de tekening verandert, de schakeling niet.",
      doe: ({ s, diagramId }) => pasToe(s, symbolenPerGroepje(s, diagramId)),
    },
    {
      id: "symbolen-per-pootje",
      label: "Aarde en voeding los bij elk pootje (heel diagram)",
      omschrijving: "Geeft op het hele diagram elk pootje aan aarde of voeding een eigen symbool er vlak naast (aarde eronder, voeding erboven) en haalt de lange aarde- en voedingsdraden weg. Alleen de tekening verandert, de schakeling niet.",
      doe: ({ s, diagramId }) => pasToe(s, symbolenPerPootje(s, diagramId)),
    },
    {
      id: "bijwerken-uit-bibliotheek",
      label: "Alles bijwerken uit de bibliotheek",
      omschrijving: "Werkt elk onderdeel op dit diagram bij dat een definitie heeft die veranderde (of nog niet is toegepast): pootjes en symbool uit de bibliotheek; daarna leggen de draden zich opnieuw.",
      doe: ({ s, diagramId }) => {
        const w = werkAllesBij(s, diagramId);
        return pasToe(s, w ? metLeggen({ zet: w.zet, wis: w.wis, diagrammen: w.diagrammen }, s, diagramId, w.onderdelen) : null);
      },
    },
  ],
  hooks: {
    /**
     * Knopen zijn verplaatst op het canvas: de draden van de geraakte netten leggen zich opnieuw
     * (route.js). Een punt van een net dat zelf versleept is blijft liggen waar het is neergezet.
     */
    naVerplaatsen: (voorkomens, { s, diagramId }) => {
      const ids = [...new Set((voorkomens || []).map((v) => v.elementId))];
      const netten = ids.filter((id) => ["net", "aarde", "voeding"].includes(s.elements[id]?.elementType));
      const rest = ids.filter((id) => !netten.includes(id));
      // Een verplaatst onderdeel komt met zijn pootjes op het raster (niet alleen met zijn hoek):
      // dan liggen de draden recht, ook bij een symbool uit KiCad.
      const opRaster = pootjesOpRaster(rest, s, diagramId);
      // Dan de versleepte punten (die blijven liggen), dan wat aan de onderdelen hangt.
      const w = netten.length ? metLeggen(opRaster, s, diagramId, netten, { versleept: true }) : opRaster;
      return pasToe(s, metLeggen(w, s, diagramId, rest));
    },
    /** Een sleep losgelaten op een draad: aansluiten op het net van die draad. Geeft false als er niets te doen is. */
    naVerbindenMetLijn: (gebaar, { s, diagramId }) => {
      const w = sluitAanOpLijn(gebaar, s, diagramId);
      return pasToe(s, w && !gebaar.knikken?.length ? metLeggen(w, s, diagramId, [gebaar.bronId]) : w);
    },
  },
};
