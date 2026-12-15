// @ts-check
/**
 * archimate/typen — de bouwstenen van een ArchiMate-descriptor als pure functies, gedeeld door
 * ArchiMate 3.2 (`index.js`) en ArchiMate 4 (`../archimate4/`): het abstracte basistype, een
 * elementtype uit een rij van de elemententabel, junction en kader, en de elf relaties.
 * Uit `index.js` gehaald op 03-12 (plan "2026-12-03 ArchiMate 4 als M2"); de uitkomst voor 3.2 is
 * ongewijzigd (zelfde vingerafdruk).
 */
import { LAAG_GROEP, MOTIVATION, facettenVan } from "./elementen.js";

const KLEUR_VELD = { key: "kleur", datatype: "colour" };

/**
 * Wetsverwijzing (15-12, dienstenmodule inrichten): een requirement of constraint kan een
 * wetsartikel zijn. Drie optionele tekstvelden; de element-uuid blijft de identiteit in Omnium,
 * de BWB-verwijzing de identiteit buiten. `bwbVerwijzing` in juriconnect-vorm zonder host
 * (`jci1.3:c:BWBR…&artikel=…&lid=…`); geen strenge controle, de schrijfwijze van lid en datum
 * ligt nog niet vast. Een agent zoekt een bestaand artikel op deze waarde (MCP elementen_zoeken).
 */
export const WETSVERWIJZING_VELDEN = [
  { key: "iri", label: "IRI", datatype: "string", placeholder: "IRI van het artikel (linked data)" },
  { key: "url", label: "URL", datatype: "string", placeholder: "juriconnect-URL, bv. https://wetten.overheid.nl/jci1.3:c:…" },
  { key: "bwbVerwijzing", label: "BWB-verwijzing", datatype: "string", placeholder: "jci1.3:c:BWBR…&artikel=…&lid=…" },
];
const MET_WETSVERWIJZING = new Set(["requirement", "constraint"]);
const ROND = 10; // gedragselementen (proces/functie/service/event/…)

/** ArchiMate-relatie → M3 aard. */
const AARD_RELATIE = {
  compositie: "insluiting",
  aggregatie: "insluiting",
  toewijzing: "toewijzing",
  realisatie: "realisatie",
  bediening: "afhankelijkheid",
  toegang: "afhankelijkheid",
  beinvloeding: "afhankelijkheid",
  trigger: "stroom",
  stroom: "stroom",
  specialisatie: "specialisatie",
  associatie: "associatie",
};

/**
 * Het abstracte basistype van alles wat een relatie kan dragen (Mark 19-11). De elf relaties
 * noemen dit ene type als bron en doel; de motor schrijft dat bij registratie uit naar alle
 * concrete afstammelingen (types/erfenis.js). Zo staat "elke relatie mag tussen alle elementen"
 * er één keer per relatie, en niet als 62 × 62 paren: in het Profiel-ontwerp en in het
 * sidecar-project zijn het elf verbindingsregels in plaats van ruim veertigduizend. De
 * geldigheidsmatrix van de specificatie (bijlage B) komt later op dezelfde manier: regels op
 * abstracte tussentypen.
 */
export const BASIS_ID = "archimate-element";

/**
 * De drie interfaces kennen de cirkel-notatie ("lollipop"). ArchiMate ziet
 * die formeel als alternatieve *elementvorm* (de relatie ernaartoe blijft een
 * gewone compositie/toewijzing) — daarom staat het figuur ook in de
 * vormen-set. De samentrekking hieronder is de volgende stap: het voorkomen
 * inklappen tot een kaal bolletje, waarbij de lijn vanaf de aanbieder hét
 * steeltje wordt in plaats van een tweede stokje naast het figuur. Puur
 * weergave per voorkomen; het model houdt zijn compositie/toewijzing.
 */
const INTERFACE_IDS = new Set(["business-interface", "app-interface", "tech-interface"]);

/** Het abstracte basistype zelf. @returns {import("../../diagramcore/types/schema.js").ElementType} */
export const basisType = () => (
  {
    id: BASIS_ID,
    label: "ArchiMate-element",
    omschrijving: "Abstract: elk element en de junction. Bereik van de relaties.",
    isAbstract: true,
    // Verplicht in het M3; elk kind zet zijn eigen vorm.
    shape: "archimate-box",
  }
);

/**
 * Eén rij van de elemententabel → ElementType.
 * @param {[string, string, string, string, boolean, string, string?]} rij
 * @returns {import("../../diagramcore/types/schema.js").ElementType}
 */
export const elementTypeVan = ([id, label, kleur, icoon, rond, omschrijving, kort]) => ({
    id,
    erft: BASIS_ID,
    label,
    omschrijving,
    kort:
      kort ||
      label.replace(/^(Business|Applicatie-?|Technology-?|Data-|Systeem)\s?/i, "").slice(0, 12) ||
      label.slice(0, 12),
    icoon,
    // Grouping: eigen kaderverm, áchter de inhoud (zie GroupingShape).
    shape: id === "grouping" ? "archimate-grouping" : "archimate-box",
    ...(id === "grouping" ? { achtergrond: true, minBreedte: 200, minHoogte: 90 } : {}),
    // Samengestelde elementen (ArchiMate 3 §4.5; besluit Mark 20-10): een aggregatie of
    // compositie vanuit een grouping of locatie maakt het doel lid — het nest op het canvas,
    // reist mee, en de lagen-layout legt de grouping om zijn leden. Slepen erin legt de eerste
    // (aggregatie), zoals EA.
    ...(id === "grouping" || id === "locatie" ? { containerVoor: ["aggregatie", "compositie"] } : {}),
    // Een deel in de buik van het geheel (Mark 06-12): een compositie of aggregatie zegt niet
    // "zit in", dus een gewoon element is geen container. Het deel erbinnen tekenen is een
    // weergave van de relatie: de lijn verdwijnt (verbergBijNesting), de box zet de naam boven
    // (vormen.js, leestDelen) en wat binnen het vlak ligt schuift mee bij het verslepen
    // (sleeptInhoudMee: het gebaar, geen lidmaatschap; de boom verandert niet).
    ...(id !== "grouping" && id !== "locatie" && id !== "junction" ? { sleeptInhoudMee: true } : {}),
    kleur,
    // Laag als taakbalkgroep: de Maken-balk krijgt een scheidingsteken op
    // elke laaggrens (business | application | technology | motivation).
    taakbalkGroep: LAAG_GROEP[kleur],
    // Betekenis (M3 facetten): laag en aspect uit het ArchiMate-raamwerk.
    ...(facettenVan(id, kleur, rond) ? { facetten: facettenVan(id, kleur, rond) } : {}),
    // ArchiMate tekent motivation-elementen met afgeschuinde hoeken — dat is
    // hun eigen vormgrammatica, net als ronde hoeken voor gedrag.
    ...(kleur === MOTIVATION ? { hoekStijl: "afgeschuind" } : {}),
    ...(rond ? { hoekRadius: ROND } : {}),
    ...(INTERFACE_IDS.has(id)
      ? {
          samentrekking: {
            gedaante: "bol",
            relatieTypes: ["compositie", "toewijzing"],
            labelIngeklapt: "bolletje (lollipop)",
            labelUitgeklapt: "volledig element",
          },
        }
      : {}),
    properties: MET_WETSVERWIJZING.has(id) ? [KLEUR_VELD, ...WETSVERWIJZING_VELDEN] : [KLEUR_VELD],
  });

/** Junction en kader. @returns {import("../../diagramcore/types/schema.js").ElementType[]} */
export const junctionEnKader = () => [
  {
    id: "junction",
    erft: BASIS_ID,
    taakbalkGroep: "overig",
    label: "Junction",
    omschrijving: "Splitst/verbindt relaties van hetzelfde type (en = dicht, of = open).",
    kort: "Junctie",
    icoon: "am-junction",
    shape: "archimate-junction",
    resizebaar: false,
    properties: [{ key: "soort", label: "soort", datatype: "keuze", opties: [
      { waarde: "", label: "en (dicht)" },
      { waarde: "of", label: "of (open)" },
    ] }],
  },
  {
    id: "kader",
    taakbalkGroep: "overig",
    label: "Kader",
    omschrijving: "Puur visuele groepering in een view; geen ArchiMate-modelsemantiek.",
    kort: "KADER",
    icoon: "kader",
    shape: "boundary",
    achtergrond: true,
    handleStijl: "onzichtbaar",
    properties: [
      { key: "kleur", label: "rand", datatype: "colour" },
      { key: "achtergrondKleur", label: "achtergrond", datatype: "colour" },
    ],
  },
];

/** De elf relaties. @returns {import("../../diagramcore/types/schema.js").ElementType[]} */
export const relatieTypen = () => [
  // ── De elf relaties ────────────────────────────────────────────────────
  // Compositie en aggregatie: ligt het deel ín het geheel (nesting, zoals de lagen-layout een
  // grouping om zijn leden legt — ArchiMate 3 §4.5), dan toont de nesting de relatie al en is de
  // lijn ruis (verbergBijNesting, zoals Archi); ligt het erbuiten, dan blijft hij staan (20-10).
  // v0 permissief: elke relatie mag tussen alle elementen (+ junction als
  // tussenstation); de geldigheidsmatrix wordt v1 (datatabel → regels).
  ...[
    ["compositie", "Compositie", "Geheel-deel: het deel bestaat niet zonder het geheel (ruit aan het geheel).",
      { lijn: "solid", vorm: "recht", kleur: "#475569", markerStart: "ruit", verbergBijNesting: true }],
    ["aggregatie", "Aggregatie", "Groepeert delen die ook zelfstandig bestaan (open ruit aan het geheel).",
      { lijn: "solid", vorm: "recht", kleur: "#475569", markerStart: "ruit-open", verbergBijNesting: true }],
    ["toewijzing", "Toewijzing", "Actieve structuur voert gedrag uit (bol aan de uitvoerder).",
      { lijn: "solid", vorm: "recht", kleur: "#475569", markerStart: "bol", markerEnd: "pijl-dicht" }],
    ["realisatie", "Realisatie", "Het een realiseert het ander (bv. proces realiseert service).",
      { lijn: "dash-4-4", vorm: "recht", kleur: "#475569", markerEnd: "driehoek" }],
    ["bediening", "Bediening (serving)", "Levert zijn functionaliteit aan de ander.",
      { lijn: "solid", vorm: "recht", kleur: "#475569", markerEnd: "pijl-open" }],
    ["toegang", "Toegang (access)", "Gedrag benadert een passief element (eigenschap: lezen/schrijven).",
      { lijn: "dash-4-4", vorm: "recht", kleur: "#64748b", markerEnd: "pijl-open" }],
    ["beinvloeding", "Beïnvloeding", "Motivatie-element beïnvloedt een ander (+/− als eigenschap).",
      { lijn: "dash-4-4", vorm: "recht", kleur: "#64748b", markerEnd: "pijl-open" }],
    ["trigger", "Trigger", "Tijdelijke of causale opvolging tussen gedrag.",
      { lijn: "solid", vorm: "recht", kleur: "#475569", markerEnd: "pijl-dicht" }],
    ["stroom", "Stroom (flow)", "Overdracht (informatie, geld, goederen) tussen gedrag; naam = wat er stroomt.",
      { lijn: "dash-6-3", vorm: "recht", kleur: "#475569", markerEnd: "pijl-dicht" }],
    ["specialisatie", "Specialisatie", "Is-een-soort-van (open driehoek naar het algemene element).",
      { lijn: "solid", vorm: "recht", kleur: "#475569", markerEnd: "driehoek" }],
    ["associatie", "Associatie", "Ongespecificeerde relatie.",
      { lijn: "solid", vorm: "recht", kleur: "#475569" }],
  ].map(([id, label, omschrijving, edgePresentatie]) => ({
    id,
    // Betekenis (M3 aard): de categorieën van de spec — dynamisch = stroom,
    // afhankelijkheid, structureel = insluiting/toewijzing/realisatie.
    ...(AARD_RELATIE[id] ? { aard: AARD_RELATIE[id] } : {}),
    label,
    omschrijving,
    kort: label.split(" ")[0],
    shape: "edge",
    isConnector: true,
    bron: { elementTypes: [BASIS_ID] },
    doel: { elementTypes: [BASIS_ID] },
    edgePresentatie,
    ...(id === "toegang"
      ? {
          properties: [{ key: "toegang", label: "toegang", datatype: "keuze", opties: [
            { waarde: "", label: "(ongespecificeerd)" },
            { waarde: "r", label: "lezen" },
            { waarde: "w", label: "schrijven" },
            { waarde: "rw", label: "lezen + schrijven" },
          ] }],
          hooks: {
            edgeLabels: (conn) => {
              const t = conn.data?.toegang;
              if (!t) return {};
              return { kaal: [{ zijde: "midden", delen: [{ tekst: `(${t})`, soort: "constraint" }] }] };
            },
          },
        }
      : {}),
    ...(id === "beinvloeding"
      ? {
          properties: [{ key: "invloed", label: "invloed (bv. + of −)", datatype: "string" }],
          hooks: {
            edgeLabels: (conn) => {
              const i = conn.data?.invloed;
              if (!i) return {};
              return { kaal: [{ zijde: "midden", delen: [{ tekst: i, soort: "constraint" }] }] };
            },
          },
        }
      : {}),
  })),
];
