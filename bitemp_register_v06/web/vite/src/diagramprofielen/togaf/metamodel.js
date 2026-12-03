// @ts-check
/**
 * togaf/metamodel — het TOGAF Enterprise Metamodel als pure data (M2), los van de descriptor.
 *
 * Bron: Marks UML-tekening van het TOGAF Enterprise Metamodel in EA (XMI-export, 03-12-2026; niet
 * in de repo). Daaruit komen de entiteiten, hun domein (de kaders "General Entities", "Business
 * Architecture", "Data/Application/Technology Architecture" op het hoofddiagram), de genoemde
 * associaties en de realisaties. Weggelaten: de klassen uit de presentatiediagrammen
 * (EARootClass, CommunicationNetwork1/2, Node1, Location1, SystemSoftware1, Shared Server) en de
 * twee stubs. De definitieteksten van The Open Group staan hier bewust niet in; de omschrijvingen
 * zijn eigen, korte zinnen.
 *
 * Besluit Mark (03-12): een los profiel, niet verweven met ArchiMate. De overlap legt elke
 * entiteit vast met "komt overeen met" (`ARCHIMATE`): de ArchiMate-typen waar een element in een
 * ArchiMate-model naar mag wijzen. Die waarde is een afgeleid kruisverband
 * (diagramcore/model/afgeleideKoppelingen.js).
 */

/** Domeinen (facet `domein`), in de volgorde van het raamwerk. */
export const DOMEINEN = ["algemeen", "business", "data", "applicatie", "technologie"];

/** Domein → kleur (dicht bij de ArchiMate-laagkleuren, zodat de twee naast elkaar leesbaar zijn). */
export const DOMEIN_KLEUR = {
  algemeen: "#f1f5f9",
  business: "#fff4b8",
  data: "#e0f2fe",
  applicatie: "#cfe6ff",
  technologie: "#d3f5cf",
};

/**
 * De entiteiten. Tuple: [id, label (TOGAF), domein, omschrijving].
 * "Business Rule" staat op Marks tekening los, buiten de kaders; hier bij algemeen.
 * @type {[string, string, string, string][]}
 */
export const ENTITEITEN = [
  // Algemeen ("General Entities"; de meeste "Associated with All Objects")
  ["principle", "Principle", "algemeen", "Uitgangspunt dat richting geeft aan keuzes in de architectuur."],
  ["constraint", "Constraint", "algemeen", "Beperking waarbinnen de architectuur moet blijven."],
  ["assumption", "Assumption", "algemeen", "Veronderstelling die als waar wordt aangenomen zonder bewijs."],
  ["requirement", "Requirement", "algemeen", "Eis waaraan de architectuur moet voldoen."],
  ["location", "Location", "algemeen", "Plaats waar iets is of gebeurt."],
  ["gap", "Gap", "algemeen", "Verschil tussen twee toestanden van de architectuur."],
  ["work-package", "Work Package", "algemeen", "Afgebakend werk om een verandering te realiseren."],
  ["capability", "Capability", "algemeen", "Vermogen dat met een verandering wordt opgebouwd."],
  ["business-rule", "Business Rule", "algemeen", "Regel die bepaalt hoe het bedrijf werkt."],
  // Business Architecture
  ["driver", "Driver", "business", "Oorzaak van verandering, van buiten of van binnen."],
  ["goal", "Goal", "business", "Wat de organisatie op hoofdlijnen wil bereiken."],
  ["objective", "Objective", "business", "Meetbaar, in tijd begrensd doel dat een goal concreet maakt."],
  ["measure", "Measure", "business", "Maat waarmee een objective beoordeeld wordt."],
  ["course-of-action", "Course of Action", "business", "Gekozen aanpak om een goal te bereiken."],
  ["product", "Product", "business", "Wat de organisatie levert, als geheel van diensten."],
  ["organization-unit", "Organization Unit", "business", "Eenheid in de organisatie met eigen doelen en middelen."],
  ["business-capability", "Business Capability", "business", "Wat het bedrijf kan, los van hoe en door wie."],
  ["value-stream", "Value Stream", "business", "Reeks stappen die waarde oplevert voor een belanghebbende."],
  ["business-information", "Business Information", "business", "Informatie zoals het bedrijf haar kent en gebruikt."],
  ["function", "Function", "business", "Samenhangend geheel van gedrag, ingedeeld naar wat nodig is."],
  ["actor", "Actor", "business", "Persoon, organisatie of systeem dat een rol speelt."],
  ["process", "Process", "business", "Opeenvolging van activiteiten met een uitkomst."],
  ["control", "Control", "business", "Controle die bewaakt dat een proces goed verloopt."],
  ["event", "Event", "business", "Gebeurtenis waarop gereageerd wordt."],
  ["service-quality", "Service Quality", "business", "Kwaliteitseis die op een dienst van toepassing is."],
  ["contract", "Contract", "business", "Afspraak over een dienst tussen leverancier en afnemer."],
  ["business-service", "Business Service", "business", "Dienst die het bedrijf levert via een afgesproken koppelvlak."],
  // Data Architecture
  ["data-entity", "Data Entity", "data", "Gegevens zoals een systeem ze vastlegt."],
  ["logical-data-component", "Logical Data Component", "data", "Logische groepering van data-entiteiten, los van techniek."],
  ["physical-data-component", "Physical Data Component", "data", "Concrete opslag van een logische datacomponent."],
  // Application Architecture
  ["application-service", "Application Service", "applicatie", "Dienst die een applicatie levert."],
  ["logical-application-component", "Logical Application Component", "applicatie", "Applicatie als samenhangend geheel van functies, los van product."],
  ["physical-application-component", "Physical Application Component", "applicatie", "Concrete applicatie die een logische component invult."],
  // Technology Architecture
  ["technology-service", "Technology Service", "technologie", "Technische dienst (platform, opslag, netwerk)."],
  ["logical-technology-component", "Logical Technology Component", "technologie", "Technische bouwsteen, los van product of leverancier."],
  ["physical-technology-component", "Physical Technology Component", "technologie", "Concreet technisch product of concrete installatie."],
];

/**
 * TOGAF-entiteit → ArchiMate-typen waar "komt overeen met" naar mag wijzen. De ids gelden voor
 * 3.2 (archimate05) en voor ArchiMate 4 (archimate4, dat de 3.2-ids als specialisatie kent); de
 * generieke concepten van 4 (service, proces, functie, event, rol, collaboratie) staan erbij.
 * Geen vermelding = geen beperking (geen duidelijke tegenhanger in ArchiMate: Assumption,
 * Business Rule, Measure, Control, Service Quality, Logical Data Component).
 * @type {Record<string, string[]>}
 */
export const ARCHIMATE = {
  principle: ["principle"],
  constraint: ["constraint"],
  requirement: ["requirement"],
  location: ["locatie"],
  gap: ["gap"],
  "work-package": ["werkpakket"],
  capability: ["capability"],
  driver: ["driver"],
  goal: ["goal"],
  objective: ["goal", "outcome"],
  "course-of-action": ["koers"],
  product: ["product"],
  "organization-unit": ["business-actor", "business-collaboratie", "collaboratie"],
  "business-capability": ["capability"],
  "value-stream": ["waardestroom"],
  "business-information": ["business-object"],
  function: ["business-functie", "functie"],
  actor: ["business-actor", "business-rol", "rol"],
  process: ["business-proces", "proces"],
  event: ["business-event", "event"],
  contract: ["contract"],
  "business-service": ["business-service", "service"],
  "data-entity": ["data-object", "business-object"],
  "physical-data-component": ["artifact"],
  "application-service": ["app-service", "service"],
  "logical-application-component": ["app-component"],
  "physical-application-component": ["app-component", "artifact"],
  "technology-service": ["tech-service", "service"],
  "logical-technology-component": ["node", "systeemsoftware"],
  "physical-technology-component": ["node", "device", "systeemsoftware", "equipment"],
};

/**
 * De genoemde associaties: [bron, naam, doel], in leesrichting ("Driver creates Goal"). In de
 * XMI staat de richting vaak open ("Unspecified") en de uiteinden soms andersom; de richting
 * hier volgt de zin. Eén naam kan bij meer paren horen ("influences", "delivers", "uses",
 * "serves"): dat wordt één relatiesoort met een verbindingsregel per paar.
 * @type {[string, string, string][]}
 */
export const RELATIES = [
  ["driver", "creates", "goal"],
  ["driver", "motivates", "organization-unit"],
  ["goal", "is made specific by", "objective"],
  ["measure", "sets performance criteria for", "objective"],
  ["course-of-action", "influences", "product"],
  ["course-of-action", "influences", "organization-unit"],
  ["course-of-action", "influences", "business-information"],
  ["course-of-action", "influences", "business-capability"],
  ["course-of-action", "influences", "value-stream"],
  ["course-of-action", "influences", "function"],
  ["process", "delivers", "product"],
  ["organization-unit", "delivers", "product"],
  ["organization-unit", "delivers", "business-capability"],
  ["work-package", "delivers", "capability"],
  ["function", "enables", "organization-unit"],
  ["business-capability", "enables", "value-stream"],
  ["organization-unit", "owns and governs", "business-service"],
  ["organization-unit", "contains", "actor"],
  ["process", "uses", "business-information"],
  ["business-capability", "uses", "business-information"],
  ["process", "operationalizes", "value-stream"],
  ["process", "resolves", "event"],
  ["process", "orchestrates and/or decomposes", "business-service"],
  ["control", "ensures correct operation of", "process"],
  ["actor", "consumes", "business-service"],
  ["actor", "generates or resolves", "event"],
  ["actor", "triggers or participates in", "process"],
  ["actor", "supplies or consumes", "data-entity"],
  ["service-quality", "applies to", "business-service"],
  ["contract", "governs", "business-service"],
  ["business-service", "resolves", "event"],
  ["business-service", "accesses and updates", "data-entity"],
  ["business-service", "provides governed interface to access", "function"],
  ["application-service", "automates some or all of", "business-service"],
  ["application-service", "uses", "data-entity"],
  ["logical-technology-component", "provides platform for", "business-service"],
  ["logical-data-component", "encapsulates", "data-entity"],
  ["logical-application-component", "uses", "logical-data-component"],
  ["logical-application-component", "implements", "application-service"],
  ["logical-technology-component", "serves", "logical-application-component"],
  ["logical-technology-component", "supplies", "technology-service"],
  ["technology-service", "serves", "application-service"],
  ["physical-application-component", "uses", "physical-data-component"],
  ["physical-technology-component", "serves", "physical-application-component"],
];

/** Realisaties (in de XMI als «Realisation»-dependency): [realiserend, gerealiseerd]. */
export const REALISATIES = [
  ["course-of-action", "goal"],
  ["data-entity", "business-information"],
  ["physical-data-component", "logical-data-component"],
  ["physical-application-component", "logical-application-component"],
  ["physical-technology-component", "logical-technology-component"],
];

/** De associatie zonder naam in de XMI (Service Quality — Contract). */
export const ASSOCIATIES = [["service-quality", "contract"]];

/** Relatienaam → connector-id ("is made specific by" → "is-made-specific-by"). */
export const relatieId = (naam) => naam.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
