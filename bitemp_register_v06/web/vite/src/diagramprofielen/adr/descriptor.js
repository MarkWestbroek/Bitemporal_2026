// @ts-check
/**
 * adr — architectuurbeslissingen als model (BACKLOG ADR-1; besluit Mark 03-12-2026: het formaat
 * is MADR, Markdown Architectural Decision Records, versie 4).
 *
 * Niveau: dit is een M2-profiel. Een `besluit` is een M1-element met de MADR-velden; een `optie`
 * is een overwogen optie met voor- en nadelen. MADR is een sjabloon, geen norm: de veldnamen
 * hieronder volgen de koppen van het sjabloon (in het Nederlands), en alles behalve de naam is
 * optioneel, zoals in MADR zelf.
 *
 * Waarom een eigen profiel en geen uitbreiding van Requirements: de velden en de relaties
 * verschillen (vervangt, kiest), en de elementtype-id's van Requirements zijn een contract met de
 * EA-lezer. ArchiMate en het Enterprise Metamodel van TOGAF kennen geen besluit als entiteit;
 * een besluit verwijst daarheen met `raakt`.
 *
 * Vorm (Mark 03-12): wat één keer voorkomt is een eigenschap van het besluit (nummer, status,
 * datum, context, besluit); wat meer keer voorkomt is een regel in een compartiment, zoals een
 * attribuut in UML (betrokkenen, beslisfactoren, gevolgen; voor- en nadelen op de optie). Een regel
 * is vrije tekst met een optionele verwijzing naar een element in een andere taal: een gevolg dat
 * bij meer besluiten hoort is dan één element elders (een requirement, een gap, een work package),
 * een betrokkene een actor of rol. Die verwijzing is een afgeleid kruisverband
 * (diagramcore/model/afgeleideKoppelingen.js), geen los bewaarde lijn.
 *
 * MADR-kop → plek:
 *   status / date → status, datum (eigenschap)
 *   decision-makers / consulted / informed → compartiment betrokkenen, met de rol per regel
 *   Context and Problem Statement → context (eigenschap)
 *   Decision Drivers → compartiment beslisfactoren
 *   Considered Options → de opties aan de lijn `overweegt`
 *   Decision Outcome → besluit (tekst met de reden); de gekozen optie staat alleen in de lijn
 *     `kiest`, niet ook in een veld (één bron)
 *   Consequences → compartiment gevolgen, met goed/slecht/neutraal per regel
 *   Confirmation → bevestiging (eigenschap)
 *   Pros and Cons of the Options → compartimenten voordelen en nadelen op de optie
 *   More Information → meerInformatie (eigenschap)
 */
import { KLEUR_VELD, NOTITIE, BOUNDARY, notitielijn, bevat, pakket } from "../uml2Basis.js";
import { besluitInhoud } from "./vormen.js";

export const ADR_ID = "adr";

/** De statussen van MADR; "vervangen" hoort bij de lijn `vervangt` van het nieuwe besluit. */
export const STATUS_OPTIES = [
  { waarde: "", label: "(geen)" },
  { waarde: "voorgesteld", label: "voorgesteld" },
  { waarde: "aanvaard", label: "aanvaard" },
  { waarde: "afgewezen", label: "afgewezen" },
  { waarde: "verouderd", label: "verouderd" },
  { waarde: "vervangen", label: "vervangen" },
];

/** Een optionele verwijzing op een regel; met `koppelsoort` is het een afgeleid kruisverband. */
const verwijzing = (koppelsoort, extra = {}) => ({ key: "verwijzing", label: "verwijst naar", datatype: "element-verwijzing", koppelsoort, ...extra });

/**
 * De regels in de compartimenten. De viewer "naam-type" toont de tekst links en `typeLabel` rechts
 * (de rol van een betrokkene, goed/slecht bij een gevolg).
 * @type {import("../../diagramcore/types/schema.js").FieldType[]}
 */
export const fieldTypes = [
  {
    id: "betrokkene",
    viewer: "naam-type",
    properties: [
      { key: "naam", label: "wie", datatype: "string", verplicht: true },
      {
        key: "typeLabel",
        label: "rol",
        datatype: "keuze",
        // Eerst een lege keuze: zonder zou de lijst "beslisser" tonen terwijl er nog niets gekozen
        // is (Mark 04-12).
        opties: [
          { waarde: "", label: "(kies een rol)" },
          { waarde: "beslisser", label: "beslisser" },
          { waarde: "geraadpleegd", label: "geraadpleegd" },
          { waarde: "geïnformeerd", label: "geïnformeerd" },
        ],
      },
      // Een actor of rol uit een architectuurmodel; zonder verwijzing is het gewoon een naam.
      verwijzing("heeft te maken met", { label: "actor of rol", profielen: ["archimate05", "archimate4", "togaf05"] }),
    ],
  },
  {
    id: "beslisfactor",
    viewer: "naam-type",
    properties: [
      { key: "naam", label: "factor", datatype: "string", verplicht: true },
      // Een driver, principe of eis waar het besluit uit voortkomt.
      verwijzing("komt voort uit"),
    ],
  },
  {
    id: "gevolg",
    viewer: "naam-type",
    properties: [
      { key: "naam", label: "gevolg", datatype: "string", verplicht: true },
      {
        key: "typeLabel",
        label: "soort",
        datatype: "keuze",
        opties: [
          { waarde: "", label: "(geen)" },
          { waarde: "goed", label: "goed" },
          { waarde: "slecht", label: "slecht" },
          { waarde: "neutraal", label: "neutraal" },
        ],
      },
      // Een requirement, gap, work package of ander besluit: zo hoort één gevolg bij meer besluiten.
      verwijzing("heeft te maken met"),
    ],
  },
  {
    id: "argument",
    viewer: "naam-type",
    properties: [{ key: "naam", label: "argument", datatype: "string", verplicht: true }],
  },
];

/** Wat een besluit kan raken of waar het uit voortkomt. */
const BESLUIT = ["besluit"];

/**
 * Lijn tussen besluiten of naar een optie, met een vast woord op de lijn.
 * @param {string} id
 * @param {string} label
 * @param {string} woord
 * @param {string} omschrijving
 * @param {{bron?: string[], doel?: string[], lijn?: string, markerEnd?: string, kleur?: string}} [extra]
 */
function besluitlijn(id, label, woord, omschrijving, { bron = BESLUIT, doel = BESLUIT, lijn = "dash-6-3", markerEnd = "pijl-open", kleur = "#64748b" } = {}) {
  return {
    id,
    label,
    omschrijving,
    kort: woord,
    shape: "edge",
    icoon: "dependency",
    isConnector: true,
    bron: { elementTypes: bron },
    doel: { elementTypes: doel },
    edgePresentatie: { lijn, vorm: "hoekig", kleur, markerEnd },
    hooks: { edgeLabels: () => ({ kaal: [{ zijde: "midden", delen: [{ tekst: woord, soort: "constraint" }] }] }) },
  };
}

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
export const elementTypes = [
  {
    id: "besluit",
    uitwerking: true, // een diagram dat het besluit toelicht hangt er in de boom onder
    label: "Besluit",
    omschrijving: "Een architectuurbeslissing (ADR) in de vorm van MADR: context, overwogen opties, het besluit en de gevolgen.",
    kort: "ADR",
    icoon: "adr-besluit",
    shape: "adr-besluit",
    kleur: "#e0f2fe",
    properties: [
      { key: "nummer", label: "nummer", datatype: "string", placeholder: "bijv. ADR-0015" },
      { key: "status", label: "status", datatype: "keuze", opties: STATUS_OPTIES },
      { key: "datum", label: "datum", datatype: "string", placeholder: "jjjj-mm-dd" },
      { key: "context", label: "context en probleemstelling", datatype: "tekst" },
      { key: "besluit", label: "besluit en reden", datatype: "tekst", placeholder: "wat is besloten en waarom; de gekozen optie hangt aan 'kiest'" },
      { key: "bevestiging", label: "bevestiging", datatype: "tekst", placeholder: "hoe stellen we vast dat het besluit is uitgevoerd" },
      { key: "meerInformatie", label: "meer informatie", datatype: "tekst", placeholder: "bronnen, verwijzingen" },
      KLEUR_VELD,
    ],
    compartments: [
      { id: "betrokkenen", label: "betrokkenen", fieldType: "betrokkene" },
      { id: "beslisfactoren", label: "beslisfactoren", fieldType: "beslisfactor" },
      { id: "gevolgen", label: "gevolgen", fieldType: "gevolg" },
    ],
    hooks: { inhoudsregels: besluitInhoud },
  },
  {
    id: "optie",
    label: "Optie",
    omschrijving: "Een overwogen optie bij een besluit, met voor- en nadelen. De gekozen optie hangt aan de lijn 'kiest'.",
    kort: "OPT",
    stereotype: "«optie»",
    icoon: "adr-optie",
    shape: "adr-optie",
    kleur: "#f8fafc",
    properties: [KLEUR_VELD],
    compartments: [
      { id: "voordelen", label: "voordelen", fieldType: "argument" },
      { id: "nadelen", label: "nadelen", fieldType: "argument" },
    ],
  },
  {
    // Element van elders (component, requirement, principe, profiel, …) waar het besluit over gaat.
    id: "verwijzing",
    label: "Verwijzing",
    omschrijving: "Element uit een ander model waar een besluit over gaat of uit voortkomt; alleen als verwijzing.",
    kort: "REF",
    icoon: "klasse",
    shape: "class-box",
    kleur: "#f8fafc",
    randStijl: "dashed",
    properties: [
      { key: "stereotype", label: "soort (stereotype)", datatype: "string", placeholder: "bijv. component" },
      // Met `koppelsoort` is de verwijzing meteen een afgeleid kruisverband (afgeleideKoppelingen.js):
      // een lijn zodra beide uiteinden op een diagram staan, zonder dat het los bewaard wordt
      // (advies M2, 03-12).
      { key: "instantieVan", label: "verwijst naar", datatype: "element-verwijzing", koppelsoort: "heeft te maken met" },
      KLEUR_VELD,
    ],
  },
  pakket(),
  NOTITIE,
  BOUNDARY,

  // ── Connectoren ────────────────────────────────────────────────────────
  besluitlijn("overweegt", "Overweegt", "overweegt", "Het besluit heeft deze optie overwogen.", { doel: ["optie"], kleur: "#94a3b8" }),
  besluitlijn("kiest", "Kiest", "kiest", "Het besluit kiest deze optie (MADR: de gekozen optie).", { doel: ["optie"], lijn: "solid", markerEnd: "pijl", kleur: "#0369a1" }),
  besluitlijn("vervangt", "Vervangt", "vervangt", "Het nieuwe besluit vervangt het oude; het oude krijgt de status vervangen en blijft staan.", { lijn: "solid", markerEnd: "pijl", kleur: "#475569" }),
  besluitlijn("werktUit", "Werkt uit", "werkt uit", "Het bron-besluit werkt het doel-besluit verder uit."),
  besluitlijn("hangtSamen", "Hangt samen met", "hangt samen met", "De twee besluiten hangen samen, zonder dat het ene uit het andere volgt.", { markerEnd: "" }),
  besluitlijn("raakt", "Raakt", "raakt", "Het besluit gaat over dit element (of komt eruit voort).", { doel: ["verwijzing"] }),
  notitielijn(["besluit", "optie", "verwijzing", "package", "boundary"]),
  bevat(["package"], ["besluit", "optie", "verwijzing", "package", "notitie"]),
];

/** @type {import("../../diagramcore/types/schema.js").DiagramType} */
export const adrDiagramType = {
  id: ADR_ID,
  label: "Besluiten (ADR)",
  // 2.0.0 (03-12): beslissers, beslisfactoren en gevolgen zijn regels in een compartiment geworden
  // (eigenschappen weg = major); voor- en nadelen van een optie idem.
  // 2.0.1 (04-12): lege keuze bij de rol van een betrokkene.
  versie: "2.0.1",
  style: "uml-klassiek",
  randAanhechting: "zwevend",
  hierarchie: "bevat",
  fieldTypes,
  elementTypes,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
};
