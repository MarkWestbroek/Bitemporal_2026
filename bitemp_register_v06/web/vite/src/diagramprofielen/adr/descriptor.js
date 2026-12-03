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
 * MADR-kop → veld:
 *   status / date / decision-makers / consulted / informed → status, datum, beslissers,
 *     geraadpleegd, geinformeerd
 *   Context and Problem Statement → context
 *   Decision Drivers → beslisfactoren
 *   Considered Options → de opties aan de lijn `overweegt`
 *   Decision Outcome → besluit (tekst met de reden); de gekozen optie staat alleen in de lijn
 *     `kiest`, niet ook in een veld (één bron)
 *   Consequences → gevolgen
 *   Confirmation → bevestiging
 *   Pros and Cons of the Options → voordelen, nadelen op de optie
 *   More Information → meerInformatie
 */
import { KLEUR_VELD, NOTITIE, BOUNDARY, notitielijn, bevat, pakket } from "../uml2Basis.js";
import { besluitInhoud, optieInhoud } from "./vormen.js";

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
    stereotype: "«besluit»",
    icoon: "adr-besluit",
    shape: "adr-besluit",
    kleur: "#e0f2fe",
    properties: [
      { key: "nummer", label: "nummer", datatype: "string", placeholder: "bijv. ADR-0015" },
      { key: "status", label: "status", datatype: "keuze", opties: STATUS_OPTIES },
      { key: "datum", label: "datum", datatype: "string", placeholder: "jjjj-mm-dd" },
      { key: "beslissers", label: "beslissers", datatype: "string", placeholder: "wie besloot" },
      { key: "geraadpleegd", label: "geraadpleegd", datatype: "string" },
      { key: "geinformeerd", label: "geïnformeerd", datatype: "string" },
      { key: "context", label: "context en probleemstelling", datatype: "tekst" },
      { key: "beslisfactoren", label: "beslisfactoren", datatype: "tekst", placeholder: "één per regel" },
      { key: "besluit", label: "besluit en reden", datatype: "tekst", placeholder: "wat is besloten en waarom; de gekozen optie hangt aan 'kiest'" },
      { key: "gevolgen", label: "gevolgen", datatype: "tekst", placeholder: "goed: …  /  slecht: …" },
      { key: "bevestiging", label: "bevestiging", datatype: "tekst", placeholder: "hoe stellen we vast dat het besluit is uitgevoerd" },
      { key: "meerInformatie", label: "meer informatie", datatype: "tekst", placeholder: "bronnen, verwijzingen" },
      KLEUR_VELD,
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
    properties: [
      { key: "voordelen", label: "voordelen", datatype: "tekst", placeholder: "één per regel" },
      { key: "nadelen", label: "nadelen", datatype: "tekst", placeholder: "één per regel" },
      KLEUR_VELD,
    ],
    hooks: { inhoudsregels: optieInhoud },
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
  style: "uml-klassiek",
  randAanhechting: "zwevend",
  hierarchie: "bevat",
  fieldTypes: [],
  elementTypes,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
};
