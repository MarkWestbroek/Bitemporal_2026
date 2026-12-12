// @ts-check
/**
 * component-deployment — UML 2 component- én deploymentdiagrammen in één
 * profiel (opdracht Mark via EA-SYNC, 2026-10-09, punt 1). Eén profiel omdat
 * de elementen elkaar overlappen: een artifact staat op allebei, een
 * component mag op een deployment-diagram, een node op een componentdiagram.
 * In UML 1 heetten dit samen de "implementation diagrams".
 *
 * M3-gebruik:
 *   - **erft/isAbstract**: de abstracte `klassifier` (toelichting, kleur,
 *     eigenschappen-compartiment) boven component, interface, artifact en
 *     node; `device` en `executieomgeving` erven van node, `deploymentspec`
 *     van artifact. Verbindingsregels noemen `klassifier` en `node` als
 *     bereik en krijgen de concrete afstammelingen vanzelf;
 *   - **randElement**: de poort woont op de rand van een component of node;
 *   - **containerVoor**: component (parts, poorten), node/device/
 *     executieomgeving (wat erop gedeployd is), package;
 *   - **samentrekking**: een interface-voorkomen klapt in tot lollipop; de
 *     realisatie-lijn wordt het steeltje. Een *required* interface is in UML
 *     de socket (halve maan) — dat marker-primitief heeft de motor niet;
 *     declaratief is het de «use»-dependency naar het interface-bolletje
 *     (toegestane UML-notatie). Assembly tekent bol-aan-lijn;
 *   - **randAanhechting: zwevend**: dozen met veel lijnen.
 *
 * Elementtype-id's zijn een contract met de EA-lezer (EA-GUID → id): nooit
 * wijzigen. Zie `eaMapping.js` voor de EA-tabel.
 */
import { KLEUR_VELD, NOTITIE, BOUNDARY, notitielijn, bevat, pakket, stereotypeLabel, stereotypeUitData } from "../uml2Basis.js";

export const COMPONENT_DEPLOYMENT_ID = "component-deployment";

/** @type {import("../../diagramcore/types/schema.js").FieldType[]} */
export const fieldTypes = [
  {
    id: "eigenschap",
    viewer: "naam-type",
    properties: [
      { key: "naam", datatype: "string", verplicht: true },
      { key: "typeLabel", label: "type", datatype: "string" },
    ],
  },
  {
    id: "operatie",
    viewer: "naam-type",
    properties: [
      { key: "naam", label: "signatuur", datatype: "string", verplicht: true },
      { key: "typeLabel", label: "retourtype", datatype: "string" },
    ],
  },
];

/**
 * Soorten poort (1.1.0, 12-12): twee groepen. Signaal = een waarde in de tijd (gate is een niveau
 * waarvan de duur telt, trigger een puls waarvan alleen de flank telt); bericht = een gebeurtenis
 * met inhoud. De groep staat in het label (keuzelijsten kennen geen kopjes) en in `poortGroep`.
 */
export const POORTSOORTEN = [
  { waarde: "", label: "(geen soort)" },
  { waarde: "audio", label: "signaal · audio" },
  { waarde: "cv", label: "signaal · cv" },
  { waarde: "gate", label: "signaal · gate" },
  { waarde: "trigger", label: "signaal · trigger" },
  { waarde: "midi", label: "bericht · midi" },
  { waarde: "spi", label: "bericht · spi" },
  { waarde: "i2c", label: "bericht · i2c" },
];

/** "signaal", "bericht" of null, voor een poortsoort. */
export function poortGroep(soort) {
  const optie = POORTSOORTEN.find((o) => o.waarde && o.waarde === soort);
  return optie ? optie.label.split(" · ")[0] : null;
}

/**
 * OperatieResolver (1.1.0, gat 7, "doordrillen"): wat een component in een sequence aanbiedt als
 * bericht. Een levenslijn die instantie is van een component krijgt zo zijn poorten (behalve die
 * naar buiten gaan) en zijn operaties als keuze, net zoals een klasse haar operaties aanbiedt.
 * @param {any} element
 * @param {Record<string, any>} [elements]
 * @returns {{id: string, naam: string, retour: string|null, soort?: string|null, klok?: string|null}[]}
 */
export function operatiesVan(element, elements = {}) {
  if (!element) return [];
  const poorten = Object.values(elements || {})
    .filter((p) => p?.elementType === "poort" && p?.data?.randVan === element.id && p.naam && p.data?.richting !== "uit")
    .sort((a, b) => String(a.naam).localeCompare(String(b.naam)))
    .map((p) => ({ id: `${element.id}:poort:${p.id}`, naam: p.naam, retour: null, soort: p.data?.soort || null, klok: klokVan(p, elements) }));
  const comp = (element.compartimenten || []).find((c) => c?.compartmentType === "operaties");
  const operaties = (comp?.velden || [])
    .filter((v) => v?.naam)
    .map((v, i) => ({ id: `${element.id}:op:${i}`, naam: v.naam, retour: v.typeLabel || null }));
  return [...poorten, ...operaties];
}

/**
 * De klok van een poort (1.2.0): zijn eigen klok, anders die van de component of node waar hij op
 * zit (`data.randVan`). Null als geen van beide er een heeft.
 * @param {any} poort
 * @param {Record<string, any>} [elements]
 * @returns {string|null}
 */
export function klokVan(poort, elements = {}) {
  const eigen = String(poort?.data?.klok || "").trim();
  if (eigen) return eigen;
  const gastheer = poort?.data?.randVan ? elements?.[poort.data.randVan] : null;
  return String(gastheer?.data?.klok || "").trim() || null;
}

/** Wat op/in een node gedeployd kan worden. */
const DEPLOYBAAR = ["artifact", "deploymentspec", "component"];
/** Containers met lidmaatschap. */
const CONTAINERS = ["component", "node", "package"];

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
export const elementTypes = [
  {
    // Abstracte wortel (EMOF Class.isAbstract): wat component, interface,
    // artifact en node delen. Niet instantieerbaar; als bereik = al die typen.
    id: "klassifier",
    label: "Klassifier",
    isAbstract: true,
    shape: "class-box",
    properties: [KLEUR_VELD],
    compartments: [{ id: "eigenschappen", label: null, fieldType: "eigenschap" }],
  },
  {
    id: "component",
    label: "Component",
    erft: "klassifier",
    omschrijving: "Modulair, vervangbaar deel met duidelijke interfaces; sleep poorten op de rand en delen erin.",
    kort: "CMP",
    stereotype: "«component»",
    icoon: "cd-component",
    kleur: "#dbeafe",
    containerVoor: "bevat",
    properties: [
      { key: "abstract", label: "abstract", datatype: "boolean" },
      // 1.2.0 (12-12, besluit Mark via M2-ELECTRONICA): de klok hoort bij de component (zoals een
      // wasm-module één samplerate en blokgrootte heeft); een poort zonder eigen klok erft hem.
      { key: "klok", label: "klok", datatype: "string", placeholder: "bijv. 44,1 kHz / 128 of 1 kHz" },
    ],
  },
  {
    id: "interface",
    label: "Interface",
    erft: "klassifier",
    omschrijving: "Aangeboden/benodigde interface; per voorkomen in te klappen tot lollipop.",
    kort: "IF",
    stereotype: "«interface»",
    icoon: "cd-interface",
    kleur: "#dcfce7",
    samentrekking: {
      gedaante: "bol",
      relatieTypes: ["realisatie"],
      labelIngeklapt: "bolletje (lollipop)",
      labelUitgeklapt: "volledige interface",
    },
    compartments: [{ id: "operaties", label: null, fieldType: "operatie" }],
  },
  {
    id: "poort",
    label: "Poort",
    omschrijving: "Sleep hem op de rand van een component of node: het aansluitpunt voor connectoren.",
    kort: "PRT",
    icoon: "cd-poort",
    shape: "sysml-poort",
    resizebaar: false,
    randElement: { ouderTypes: ["component", "node"] },
    naamLabel: "buiten",
    properties: [
      { key: "typeLabel", label: "type (interface)", datatype: "string" },
      {
        key: "richting",
        label: "richting",
        datatype: "keuze",
        opties: [
          { waarde: "", label: "(geen richting)" },
          { waarde: "in", label: "in" },
          { waarde: "uit", label: "uit" },
        ],
      },
      // 1.1.0 (12-12, plan "C++ als UML" gat 7, afgestemd met M2-ELECTRONICA): wat er over de poort
      // gaat en in welk tempo. Een signaal is een waarde in de tijd, een bericht een gebeurtenis;
      // op een berichtpoort zit de grens naar het chipmodel (simulatieplan §5.1/§5.2).
      { key: "soort", label: "soort", datatype: "keuze", opties: POORTSOORTEN },
      // Leeg = de klok van de component waar de poort op zit (1.2.0, `klokVan`); alleen invullen als
      // deze poort afwijkt (bv. een MIDI-poort "bij bericht" op een audiomodule).
      { key: "klok", label: "klok (leeg = van de component)", datatype: "string", placeholder: "bijv. bij bericht" },
    ],
  },
  {
    id: "artifact",
    label: "Artifact",
    erft: "klassifier",
    omschrijving: "Fysiek stuk informatie (jar, dll, script, document) dat gedeployd wordt.",
    kort: "ART",
    stereotype: "«artifact»",
    icoon: "cd-artifact",
    kleur: "#fef3c7",
    properties: [
      { key: "bestandsnaam", label: "bestandsnaam", datatype: "string" },
      // 1.1.0 (12-12, gat 7): de pin — waar het artifact vandaan komt, zoals het pinnen bij
      // gebruikte projecten. Een wasm-module die een component «manifest»eert, wijst zo naar
      // precies één gebouwde versie.
      { key: "repo", label: "repo", datatype: "string", placeholder: "bijv. github.com/org/firmware" },
      { key: "versie", label: "versie (commit of tag)", datatype: "string", placeholder: "bijv. 3f2a9c1 of v1.4.0" },
      { key: "pad", label: "pad in de repo", datatype: "string", placeholder: "bijv. public/wasm/vcf.wasm" },
    ],
  },
  {
    id: "deploymentspec",
    label: "Deployment specification",
    erft: "artifact",
    omschrijving: "Artifact met de deploy-parameters (UML «deployment spec»).",
    kort: "DSPEC",
    stereotype: "«deployment spec»",
    kleur: "#fde68a",
    properties: [
      { key: "executionLocation", label: "execution location", datatype: "string" },
      { key: "deploymentLocation", label: "deployment location", datatype: "string" },
    ],
  },
  {
    id: "node",
    label: "Node",
    erft: "klassifier",
    omschrijving: "Rekenmiddel (machine, server): sleep artifacts en componenten erin om ze te deployen.",
    kort: "NODE",
    stereotype: "«node»",
    icoon: "cd-node",
    shape: "cd-node",
    kleur: "#e2e8f0",
    containerVoor: "bevat",
    minBreedte: 160,
    minHoogte: 90,
  },
  {
    id: "device",
    label: "Device",
    erft: "node",
    omschrijving: "Fysiek apparaat met rekencapaciteit (UML «device»).",
    kort: "DEV",
    stereotype: "«device»",
    icoon: "cd-device",
    kleur: "#e0f2fe",
  },
  {
    id: "executieomgeving",
    label: "Execution environment",
    erft: "node",
    omschrijving: "Software-omgeving waarin iets draait: OS, app-server, container (UML «executionEnvironment»).",
    kort: "EXE",
    stereotype: "«executionEnvironment»",
    icoon: "cd-executieomgeving",
    kleur: "#ecfccb",
  },
  pakket(),
  NOTITIE,
  BOUNDARY,

  // ── Connectoren ────────────────────────────────────────────────────────
  {
    // Aangeboden interface: component realiseert interface (lollipop als de
    // interface ingeklapt is).
    id: "realisatie",
    label: "Realisatie (aangeboden interface)",
    omschrijving: "De component biedt deze interface aan.",
    kort: "⊳┄",
    shape: "edge",
    icoon: "realisatie",
    isConnector: true,
    bron: { elementTypes: ["component", "poort", "artifact"] },
    doel: { elementTypes: ["interface", "component"] },
    edgePresentatie: { lijn: "dash-6-3", vorm: "hoekig", kleur: "#475569", markerEnd: "driehoek" },
  },
  {
    // Benodigde interface: «use»-dependency naar de interface.
    id: "gebruikt",
    label: "Gebruikt (benodigde interface)",
    omschrijving: "De component heeft deze interface nodig (UML «use»; de socket-notatie).",
    kort: "«use»",
    shape: "edge",
    icoon: "dependency",
    isConnector: true,
    bron: { elementTypes: ["component", "poort", "artifact"] },
    doel: { elementTypes: ["interface", "component"] },
    edgePresentatie: { lijn: "dash-6-3", vorm: "hoekig", kleur: "#64748b", markerEnd: "pijl-open" },
    hooks: stereotypeLabel("«use»"),
  },
  {
    // Assembly connector: benodigde aan aangeboden interface tussen twee
    // componenten (ball-and-socket). De motor kent de halve maan niet; de
    // bol aan de doelzijde is de aanbieder.
    id: "assembly",
    label: "Assembly",
    omschrijving: "Koppelt een benodigde interface van de bron aan een aangeboden interface van het doel.",
    kort: "⊂●",
    shape: "edge",
    icoon: "cd-assembly",
    isConnector: true,
    bron: { elementTypes: ["component", "poort"] },
    doel: { elementTypes: ["component", "poort"] },
    properties: [{ key: "interfaceLabel", label: "interface", datatype: "string" }],
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#475569", markerEnd: "bol" },
    hooks: {
      edgeLabels: (conn) =>
        conn?.data?.interfaceLabel
          ? { kaal: [{ zijde: "midden", delen: [{ tekst: conn.data.interfaceLabel, soort: "naam" }] }] }
          : {},
    },
  },
  {
    // Delegatie: poort → het deel binnenin dat het werk doet.
    id: "delegatie",
    label: "Delegatie",
    omschrijving: "Poort delegeert naar een deel binnen de component (UML «delegate»).",
    kort: "deleg",
    shape: "edge",
    isConnector: true,
    bron: { elementTypes: ["poort", "component"] },
    doel: { elementTypes: ["component", "poort", "interface"] },
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#475569", markerEnd: "pijl-open" },
    hooks: stereotypeLabel("«delegate»"),
  },
  {
    id: "deployment",
    label: "Deployment",
    omschrijving: "Artifact of component wordt gedeployd op een node (UML «deploy»).",
    kort: "«deploy»",
    shape: "edge",
    icoon: "cd-deploy",
    isConnector: true,
    bron: { elementTypes: DEPLOYBAAR },
    doel: { elementTypes: ["node"] },
    edgePresentatie: { lijn: "dash-6-3", vorm: "hoekig", kleur: "#475569", markerEnd: "pijl-open" },
    hooks: stereotypeLabel("«deploy»"),
  },
  {
    id: "manifest",
    label: "Manifestatie",
    omschrijving: "Artifact is de fysieke vorm van een component/klassifier (UML «manifest»).",
    kort: "«manifest»",
    shape: "edge",
    icoon: "cd-manifest",
    isConnector: true,
    bron: { elementTypes: ["artifact"] },
    doel: { elementTypes: ["component", "interface", "node"] },
    edgePresentatie: { lijn: "dash-6-3", vorm: "hoekig", kleur: "#475569", markerEnd: "pijl-open" },
    hooks: stereotypeLabel("«manifest»"),
  },
  {
    id: "communicatiepad",
    label: "Communicatiepad",
    omschrijving: "Associatie tussen nodes: ze kunnen met elkaar communiceren (netwerk, bus).",
    kort: "—",
    shape: "edge",
    icoon: "cd-communicatiepad",
    isConnector: true,
    bron: { elementTypes: ["node"] },
    doel: { elementTypes: ["node"] },
    properties: [
      { key: "protocol", label: "protocol", datatype: "string", placeholder: "bijv. https, TCP/IP" },
      { key: "bronKardinaliteit", label: "kardinaliteit (bron)", datatype: "string" },
      { key: "doelKardinaliteit", label: "kardinaliteit (doel)", datatype: "string" },
    ],
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#475569" },
    hooks: {
      edgeLabels: (conn) => {
        const d = conn?.data || {};
        const kaal = [];
        if (d.protocol) kaal.push({ zijde: "midden", delen: [{ tekst: `«${d.protocol}»`, soort: "constraint" }] });
        if (d.bronKardinaliteit) kaal.push({ zijde: "bron", delen: [{ tekst: d.bronKardinaliteit, soort: "kardinaliteit" }] });
        if (d.doelKardinaliteit) kaal.push({ zijde: "doel", delen: [{ tekst: d.doelKardinaliteit, soort: "kardinaliteit" }] });
        return { kaal };
      },
    },
  },
  {
    id: "generalisatie",
    label: "Generalisatie",
    omschrijving: "Specialisatie binnen dezelfde soort (component→component, node→node, …).",
    kort: "▷",
    shape: "edge",
    icoon: "generalisatie",
    isConnector: true,
    verbindingsregels: [
      { bron: { elementTypes: ["component"] }, doel: { elementTypes: ["component"] } },
      { bron: { elementTypes: ["interface"] }, doel: { elementTypes: ["interface"] } },
      { bron: { elementTypes: ["artifact"] }, doel: { elementTypes: ["artifact"] } },
      { bron: { elementTypes: ["node"] }, doel: { elementTypes: ["node"] } },
    ],
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#475569", markerEnd: "driehoek" },
  },
  {
    // Algemene dependency; het stereotype uit EA («import», «trace», …) komt
    // als label op de lijn.
    id: "dependency",
    label: "Dependency",
    omschrijving: "Afhankelijkheid tussen klassifiers; een stereotype uit EA staat op de lijn.",
    kort: "dep",
    shape: "edge",
    icoon: "dependency",
    isConnector: true,
    bron: { elementTypes: ["klassifier", "package"] },
    doel: { elementTypes: ["klassifier", "package"] },
    properties: [{ key: "stereotype", label: "stereotype", datatype: "string", placeholder: "bijv. import" }],
    edgePresentatie: { lijn: "dash-6-3", vorm: "hoekig", kleur: "#64748b", markerEnd: "pijl-open" },
    hooks: stereotypeUitData,
  },
  notitielijn(["klassifier", "poort", "package", "boundary"]),
  bevat(CONTAINERS, ["klassifier", "package", "notitie"]),
];

/** @type {import("../../diagramcore/types/schema.js").DiagramType} */
export const componentDeploymentDiagramType = {
  id: COMPONENT_DEPLOYMENT_ID,
  label: "Component & deployment",
  // 1.1.0 (12-12, plan "C++ als UML" gat 7): poort met soort en klok, artifact met pin (repo,
  // versie, pad); een component biedt zijn poorten in een sequence aan als berichten.
  // 1.2.0 (12-12): klok op de component; een poort zonder eigen klok erft hem (`klokVan`).
  versie: "1.2.0",
  // Vóór 2026-10-12 stond de beschrijving onder "toelichting" (en uit EA onder
  // "notes"); bij het laden migreert die naar data.beschrijving (M3).
  oudeBeschrijvingSleutels: ["toelichting", "notes"],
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
