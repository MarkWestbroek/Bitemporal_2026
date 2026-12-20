// @ts-check
/**
 * bpmn — een BPMN-profiel op de generieke diagram-motor (v0, sessie
 * 2026-07-17). Naast de bestaande bpmn.io-activiteit ("BPMN-processen");
 * dit profiel tekent op de eigen motor en deelt dus projectboom,
 * kruisverbanden, export en de twee gedragsdiagram-primitieven.
 *
 * Uit de verkenning (STUDIO-05-gedragsdiagrammen §4): BPMN = Activity-core
 * + event/port-mechanisme (+ collaboration-laag). v0 dekt de eerste twee:
 *
 *   - **taak** en **subproces** (gedragsverwijzing §3.2: dubbelklik opent
 *     het onderliggende procesdiagram — call activity/sub-process);
 *   - **events**: start (dunne ring), tussen (dubbele ring), eind (dikke
 *     ring) met `soort` (bericht/timer/fout/signaal, datatype "keuze");
 *   - **boundary event** — rand-element (§3.1) op taak/subproces;
 *     `onderbrekend` (uit → gestippelde ring, niet-onderbrekend);
 *   - **gateways**: exclusief (×), parallel (+), inclusief (○) — de
 *     inclusive-join-semantiek is bewust alleen notatie (bekende gap);
 *   - **lane** als container (partitie: deelt alleen in) en **pool** als
 *     **afbakening** (2026-09-18, backlog §31.4). BPMN 2.0: een Pool is de
 *     weergave van een Participant, die naar één Process verwijst; sequence
 *     flows zijn eigendom van dat proces en kruisen de poolgrens dus niet
 *     (wél vrij door lanes — een lane is geen FlowElementsContainer). Een
 *     message flow verbindt juist twee *verschillende* pools, eventueel aan
 *     de poolrand zelf (black box). In de motor: `pool.afbakeningVoor` en
 *     `message-flow.overbrugt` (zie `diagramcore/canvas/afbakening.js`).
 *     Geen `processRef`: de pool is notatie, het proces erachter impliciet;
 *   - **data-object** met gestippelde data-associatie;
 *   - **default flow** (`data.standaard` op een sequence flow → schuin
 *     streepje ná de bron, via `hooks.edgePresentatie`).
 *
 * De elementtype-**labels** volgen bewust de Engelse BPMN-termen (Task,
 * Sub-process, Start/Intermediate/End event, Gateway, Lane, Data object,
 * Sequence flow) — die kent de doelgroep. De omschrijvingen blijven
 * Nederlands. De `id`'s zijn ongemoeid gelaten: die staan als `elementType`
 * in opgeslagen diagrammen en werkbestanden.
 *
 * **Aanhechting (2026-09-18):** de rechthoekige vormen — taak, subproces,
 * data-object, pool en lane — hechten **zwevend** aan (`randAanhechting`,
 * zie diagramcore/canvas/zwevendeRand.js): lijnen waaieren uit over de rand
 * en glijden mee bij het slepen. Sinds 2026-10-10 ook events (`omtrek:
 * "ellips"`) en gateways (`omtrek: "ruit"`): de motor hecht dan op de echte
 * omtrek aan. Met vaste handles maakte elke lijn naar een iets hoger of lager
 * liggende taak een trapje (EA-import, Mark).
 *
 * **EA-aanvulling (2026-10-10, Marks GGM naast EA gelegd):** taaktype
 * (`data.taakSoort`: user/service/send/receive/manual/script/businessRule,
 * icoon linksboven in `bpmn-taak`), gateways `complex` (✱) en `event-gateway`
 * (ring in de ruit), event-soorten escalatie/compensatie/conditioneel/link/
 * annulering/terminate, `data-store` (cilinder), `data.verzameling` (drie
 * streepjes onder een data-object), message flow met open rondje + open
 * driehoek, en een `stereotype` op de data-associatie (EA «toekomst»).
 *
 * Events en gateways dragen hun naam via het motor-primitief
 * `naamLabel: "buiten"` (ElementNode zet hem ónder de vorm) — een ring of ruit
 * kan zelf geen tekst dragen. Diagram-breed uit te zetten via Beeld →
 * Buitenlabels.
 */
import { DATA_TYPE_VELD, DATA_ROL_VELD, DATA_TOESTAND_VELD, DATA_RICHTING_VELD, naamMetToestand, dataAssociatiePresentatie } from "./dataVelden.js";
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { registreerGedragTypeIconen } from "../gedragTypeIconen.jsx";
import "./vormen.js"; // de ShapeTypes (één tekenaar, stap 4): canvas, documenten en render-svc
import { sequenceFlowPresentatie, sequenceFlowLabels } from "./sequenceFlow.js";
import { TIMER_SOORT_OPTIES } from "../../transformatie/bpmnTimer.js";

export const BPMN_ID = "bpmn-motor";

const KLEUR_VELD = { key: "kleur", datatype: "colour" };

/** Event-soorten (datatype "keuze"). */
const SOORT_OPTIES = [
  { waarde: "", label: "(blanco)" },
  { waarde: "bericht", label: "bericht ✉" },
  { waarde: "timer", label: "timer ⏱" },
  { waarde: "fout", label: "fout ⚡" },
  { waarde: "signaal", label: "signaal △" },
  { waarde: "escalatie", label: "escalatie ⤴" },
  { waarde: "compensatie", label: "compensatie ◀◀" },
  { waarde: "conditioneel", label: "conditioneel ☰" },
  { waarde: "link", label: "link ➜" },
  { waarde: "annulering", label: "annulering ✕" },
  { waarde: "terminate", label: "terminate ●" },
];
/** Taaktypen (BPMN 2.0 §10.3; EA tagged value `taskType`). */
// Wat een servicetaak doet, in gewone termen (Mark 05-11). De engine-regelset
// (bpmnGzacRegels.js) vertaalt een actie naar wat de engine eraan hangt. Het
// zijn acties van zaakgericht werken; komt er een tweede domein met eigen
// acties, dan verhuist deze lijst naar een aanvulling op het profiel.
const ACTIE_OPTIES = [
  { waarde: "", label: "(geen)" },
  { waarde: "zaakAanmaken", label: "zaak aanmaken" },
  { waarde: "rolKoppelen", label: "rol koppelen" },
  { waarde: "documentKoppelen", label: "document koppelen" },
  { waarde: "zaakstatusZetten", label: "zaakstatus zetten" },
  // Op een gebruikerstaak: de klant doet hem in het portaal, met het formulier van de taak (08-11).
  { waarde: "portaaltaakAanmaken", label: "portaaltaak aanmaken (klant, portaal)" },
  // Feiten uit een register ophalen (18-12, dmn-drd/herkomst.js): zet per invoergegeven met dat
  // register een procesvariabele, voor de beslistabel die erna komt.
  { waarde: "registerOphalen", label: "registergegevens ophalen" },
];

const TAAK_SOORT_OPTIES = [
  { waarde: "", label: "(abstract)" },
  { waarde: "user", label: "user (persoon)" },
  { waarde: "service", label: "service (tandwiel)" },
  { waarde: "send", label: "send (envelop dicht)" },
  { waarde: "receive", label: "receive (envelop open)" },
  { waarde: "manual", label: "manual (hand)" },
  { waarde: "script", label: "script" },
  { waarde: "businessRule", label: "business rule (tabel)" },
];
const SOORT_VELD = { key: "soort", label: "soort", datatype: "keuze", opties: SOORT_OPTIES };
// Bericht-events (uitvoerbaar, 30-10): de naam van het bericht koppelt een
// werpend event aan het message start event van een ander proces. De naam
// moet engine-breed uniek zijn, bv. "<proces-id>-gevraagd".
// Een werpend event mag ook een variabele noemen (${beoordelingsbericht}, 08-11).
const BERICHT_VELD = { key: "bericht", label: "berichtnaam", datatype: "string", placeholder: "bv. gehandicaptenparkeerkaart-beoordelen-gevraagd of ${variabele}", zichtbaarAls: { key: "soort", waarde: "bericht" } };
// Signaal-events (13-11, besluit Mark via FUNSIM): een signaal is een omroep. Wie werpt kent de
// ontvangers niet; elk vangend event met dezelfde signaalnaam reageert, en kiest met zijn filter
// welke gebeurtenissen voor hem zijn. Zo werkt ZGW Notificaties: kanaal + kenmerken, het filter
// zit bij de abonnee. De lading is de zaak (in de simulatie: het object van de afhandeling).
const SIGNAAL_VELD = { key: "signaal", label: "signaalnaam", datatype: "string", placeholder: "bv. zaak-in-werkbak", zichtbaarAls: { key: "soort", waarde: "signaal" } };
// Het filter (CEL over de lading): alleen bij een vangend signaal. Geen BPMN 2.0; de transformatie
// maakt er een abonnement van (Open Notificaties) of een omweg in de engine. Een ontvanger die al
// loopt (tussen- of boundary event) ziet ook zichzelf: `url == ontvanger.zaakUrl` = alleen voor
// deze zaak (Mark 16-11; simulatie.js, filterPast).
const SIGNAAL_FILTER_VELD = { key: "filter", label: "filter op de lading (CEL)", datatype: "string", placeholder: "bv. zaaktype == 'GPK' (de lading is de zaak); op een boundary event: url == ontvanger.zaakUrl", zichtbaarAls: { key: "soort", waarde: "signaal" } };

// Timer (20-12, akkoord Mark): een timer draagt een duur, een tijdstip of een herhaling, op het
// start-, tussen- en boundary-event. De waarde is ISO 8601 of een expressie (${termijn}) die de
// engine uitrekent; de export schrijft timeDuration, timeDate of timeCycle (transformatie/bpmnTimer.js).
const TIMER_SOORT_VELD = { key: "timerSoort", label: "timer: soort", datatype: "keuze", opties: TIMER_SOORT_OPTIES, zichtbaarAls: { key: "soort", waarde: "timer" } };
const TIMER_VELD = { key: "timer", label: "timer: duur of tijdstip", datatype: "string", placeholder: "bv. PT5M, P6W, 2027-01-31T12:00:00Z, R3/PT10M of ${termijn}", zichtbaarAls: { key: "soort", waarde: "timer" } };

// Sequence flow: wat kan hem verlaten/bereiken. Start alleen bron, eind
// alleen doel; een boundary event alleen bron (het uitzonderingspad).
const ACTIVITEITEN = ["taak", "subproces"];
const GATEWAYS = ["exclusief", "parallel", "inclusief", "complex", "event-gateway"];
/** Gegevens die een data-associatie kan verbinden met een activiteit. */
const DATA_DRAGERS = ["data-object", "data-store"];

const SEQ_BRONNEN = ["start-event", "tussen-event", "boundary-event", ...ACTIVITEITEN, ...GATEWAYS];
const SEQ_DOELEN = [...ACTIVITEITEN, ...GATEWAYS, "tussen-event", "eind-event"];

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
const elementTypes = [
  {
    id: "start-event",
    aard: "begin",
    randAanhechting: "zwevend",
    omtrek: "ellips",
    label: "Start event",
    omschrijving: "Waar het proces begint; soort bepaalt de trigger (bericht, timer, …).",
    kort: "Start",
    icoon: "gedrag-entry",
    shape: "bpmn-event",
    naamLabel: "buiten",
    resizebaar: false,
    properties: [
      SOORT_VELD,
      BERICHT_VELD,
      SIGNAAL_VELD,
      SIGNAAL_FILTER_VELD,
      TIMER_SOORT_VELD,
      TIMER_VELD,
      // Eén instantie per zaak (13-11): start niet als er voor deze zaak al een instantie van dit
      // proces loopt. Hoort bij een start op een omroep; een dubbele start is dan een fout.
      { key: "eenPerZaak", label: "één lopende instantie per zaak", datatype: "boolean", zichtbaarAls: { key: "soort", waarde: "signaal" } },
    ],
  },
  {
    id: "taak",
    randAanhechting: "zwevend",
    label: "Task",
    omschrijving: "Eén stap werk in het proces; het taaktype tekent een icoontje linksboven. Met een aangeroepen proces is het een call activity (dikke rand, ⊞ onderaan).",
    kort: "Task",
    icoon: "gedrag-toestand",
    shape: "bpmn-taak",
    kleur: "#e0f2fe",
    properties: [
      { key: "taakSoort", label: "taaktype", datatype: "keuze", opties: TAAK_SOORT_OPTIES },
      // Uitvoerbaar maken (BPMN-schrijver, 30-10): de activityId waarop een
      // engine (GZAC) acties en formulieren bindt, multi-instance en de
      // aangeroepen procesdefinitie van een call activity.
      { key: "bpmnId", label: "BPMN-id (activityId)", datatype: "string", placeholder: "bv. zaak-aanmaken" },
      { key: "meervoudig", label: "multi-instance", datatype: "keuze", opties: [{ waarde: "", label: "nee" }, { waarde: "parallel", label: "parallel" }, { waarde: "sequentieel", label: "sequentieel" }] },
      { key: "lusVerzameling", label: "verzameling (procesvariabele)", datatype: "string", zichtbaarAls: { key: "meervoudig" } },
      { key: "lusElement", label: "elementvariabele", datatype: "string", zichtbaarAls: { key: "meervoudig" } },
      { key: "aangeroepenProces", label: "call activity: aangeroepen proces", datatype: "string", placeholder: "proces-id, bv. gehandicaptenparkeerkaart-beoordelen" },
      // Call activity (08-11, FUNDAMENT): welke procesvariabelen mee naar het aangeroepen proces gaan
      // en welke terugkomen. Een lijst namen met komma's; "naam:andere" geeft de variabele aan de
      // andere kant een andere naam; "alle" = alle variabelen. Leeg in = alle, leeg uit = niets.
      // Het dossier (businessKey) gaat altijd mee; dat zet de engine-regelset.
      { key: "aangeroepenIn", label: "variabelen erheen (leeg = alle)", datatype: "string", placeholder: "bv. aanvraag, bsn", zichtbaarAls: { key: "aangeroepenProces" } },
      { key: "aangeroepenUit", label: "variabelen terug", datatype: "string", placeholder: "bv. uitkomst of uitkomst:beoordeling", zichtbaarAls: { key: "aangeroepenProces" } },
      // Business rule task (30-10): welke beslistabel (decision-id = identifier
      // van het dmn-artefact) en in welke variabele de uitkomst komt.
      { key: "beslissing", label: "beslistabel (decision-id)", datatype: "string", placeholder: "bv. aanvraag-ontvankelijk", zichtbaarAls: { key: "taakSoort", waarde: "businessRule" } },
      { key: "resultaat", label: "uitkomst in variabele", datatype: "string", placeholder: "bv. ontvankelijkheid", zichtbaarAls: { key: "taakSoort", waarde: "businessRule" } },
      // Gebruikerstaak (05-11): het formulier waarmee de behandelaar de taak doet (identifier
      // van een dossierformulier van de e-dienst); wordt de formulierkoppeling in de proceskoppeling.
      { key: "formulier", label: "formulier bij de taak", datatype: "string", placeholder: "bv. aanvraag-beoordelen (portaaltaak: het portaalformulier)", zichtbaarAls: { key: "taakSoort", waarde: "user" } },
      // Kandidaatgroep (13-11, werkbak vorm 2): de groep die de taak ziet (afdeling of soort zaak);
      // één medewerker claimt hem. In de engine candidateGroups.
      { key: "kandidaatgroep", label: "kandidaatgroep (wie de taak ziet)", datatype: "string", placeholder: "bv. behandelaars-gpk", zichtbaarAls: { key: "taakSoort", waarde: "user" } },
      // Servicetaak (05-11): wat de taak doet. Bij "rol koppelen" en "zaakstatus zetten" hoort
      // de rol of status erbij, op naam: een roltype of statustype van het zaaktype in de e-dienst.
      { key: "actie", label: "actie", datatype: "keuze", opties: ACTIE_OPTIES, zichtbaarAls: { key: "taakSoort", waarde: ["service", "user"] } },
      { key: "actieDoel", label: "rol of status (naam in het zaaktype)", datatype: "string", placeholder: "bv. Aanvrager of Ontvangen", zichtbaarAls: { key: "actie" } },
      { key: "actieToelichting", label: "toelichting bij de actie", datatype: "string", zichtbaarAls: { key: "actie" } },
      { key: "register", label: "register (code, zoals op het invoergegeven)", datatype: "string", placeholder: "bv. brp of handelsregister", zichtbaarAls: { key: "actie", waarde: "registerOphalen" } },
      // Servicetaak die de status van het dossier zet: een waarde uit de statuslijst van het
      // canonieke model (de e-dienst noemt de lijst bij het artefact dossierstatussen).
      { key: "dossierstatus", label: "zet dossierstatus (waarde uit de statuslijst)", datatype: "string", placeholder: "bv. nietInBehandeling", zichtbaarAls: { key: "taakSoort", waarde: "service" } },
      // Vaste procesvariabelen (08-11): na de taak staan ze in het proces, bv.
      // beoordelingsbericht=gehandicaptenparkeerkaart-beoordelen-gevraagd.
      { key: "zetVariabelen", label: "zet procesvariabelen (naam=waarde, …)", datatype: "string", placeholder: "bv. beoordelingsbericht=gehandicaptenparkeerkaart-beoordelen-gevraagd, spoed=${false}" },
      KLEUR_VELD,
    ],
  },
  {
    id: "subproces",
    uitwerking: true, // M3: diagrammen (bv. een activiteitendiagram) hangen er in de boom onder
    randAanhechting: "zwevend",
    label: "Sub-process",
    omschrijving: "Samengevouwen deelproces; dubbelklik opent het onderliggende diagram.",
    kort: "Sub",
    icoon: "gedrag-submachine",
    shape: "bpmn-subproces",
    kleur: "#e0f2fe",
    gedragsVerwijzing: true,
    properties: [
      { key: "gedragDiagramId", label: "verwijst naar", datatype: "diagram-verwijzing", betekenis: "verwijzing" },
      KLEUR_VELD,
    ],
  },
  {
    id: "boundary-event",
    randAanhechting: "zwevend",
    omtrek: "ellips",
    label: "Boundary event",
    omschrijving: "Sleep hem op de rand van een taak/subproces: vangt daar een gebeurtenis af. Vinkje 'onderbrekend' uit = gestippeld.",
    kort: "Bound",
    icoon: "gedrag-exit",
    shape: "bpmn-event",
    naamLabel: "buiten",
    resizebaar: false,
    // Rand-element (§3.1): woont op de rand van een activiteit.
    randElement: { ouderTypes: ACTIVITEITEN },
    properties: [SOORT_VELD, BERICHT_VELD, SIGNAAL_VELD, SIGNAAL_FILTER_VELD, TIMER_SOORT_VELD, TIMER_VELD, { key: "onderbrekend", label: "onderbrekend", datatype: "boolean" }],
  },
  {
    id: "tussen-event",
    randAanhechting: "zwevend",
    omtrek: "ellips",
    label: "Intermediate event",
    omschrijving: "Gebeurtenis midden in de flow: wachten op (vangt) of versturen van (werpt) een bericht, timer, ….",
    kort: "Interm",
    icoon: "gedrag-historie",
    shape: "bpmn-event",
    naamLabel: "buiten",
    resizebaar: false,
    properties: [
      SOORT_VELD,
      { key: "richting", label: "richting", datatype: "keuze", opties: [{ waarde: "", label: "vangt (catch)" }, { waarde: "werpt", label: "werpt (throw)" }] },
      BERICHT_VELD,
      SIGNAAL_VELD,
      SIGNAAL_FILTER_VELD,
      TIMER_SOORT_VELD,
      TIMER_VELD,
    ],
  },
  {
    id: "exclusief",
    randAanhechting: "zwevend",
    omtrek: "ruit",
    label: "Exclusive gateway (XOR)",
    omschrijving: "Kies precies één uitgaande pad (condities op de flows).",
    kort: "XOR",
    icoon: "gedrag-gateway-xor",
    shape: "bpmn-gateway",
    naamLabel: "buiten",
    resizebaar: false,
    properties: [],
  },
  {
    id: "parallel",
    randAanhechting: "zwevend",
    omtrek: "ruit",
    label: "Parallel gateway (AND)",
    omschrijving: "Splitst naar álle paden of wacht tot ze allemaal binnen zijn.",
    kort: "AND",
    icoon: "gedrag-gateway-and",
    shape: "bpmn-gateway",
    naamLabel: "buiten",
    resizebaar: false,
    properties: [],
  },
  {
    id: "inclusief",
    randAanhechting: "zwevend",
    omtrek: "ruit",
    label: "Inclusive gateway (OR)",
    omschrijving: "Eén of méér paden, op basis van condities (join-semantiek: alleen notatie).",
    kort: "OR",
    icoon: "gedrag-gateway-or",
    shape: "bpmn-gateway",
    naamLabel: "buiten",
    resizebaar: false,
    properties: [],
  },
  {
    id: "complex",
    randAanhechting: "zwevend",
    omtrek: "ruit",
    label: "Complex gateway",
    omschrijving: "Samengestelde splits-/samenvoegregel (✱); de regel zelf is alleen notatie.",
    kort: "CPX",
    icoon: "gedrag-ruit",
    shape: "bpmn-gateway",
    naamLabel: "buiten",
    resizebaar: false,
    properties: [],
  },
  {
    id: "event-gateway",
    randAanhechting: "zwevend",
    omtrek: "ruit",
    label: "Event-based gateway",
    omschrijving: "Het eerstvolgende event bepaalt het pad (ring in de ruit).",
    kort: "EVT",
    icoon: "gedrag-ruit",
    shape: "bpmn-gateway",
    naamLabel: "buiten",
    resizebaar: false,
    properties: [],
  },
  {
    id: "data-object",
    randAanhechting: "zwevend",
    label: "Data object",
    omschrijving: "Gegevens die het proces in- of uitgaan (koppel met een data-associatie). Verzameling = drie streepjes.",
    kort: "Data",
    icoon: "gedrag-object",
    shape: "bpmn-data",
    resizebaar: false,
    properties: [
      { key: "verzameling", label: "verzameling (collection)", datatype: "boolean" },
      DATA_TYPE_VELD,
      DATA_ROL_VELD,
      DATA_TOESTAND_VELD,
    ],
    hooks: { naamWeergave: naamMetToestand },
  },
  {
    id: "data-store",
    randAanhechting: "zwevend",
    label: "Data store",
    omschrijving: "Register, database of archief dat het proces overleeft (cilinder).",
    kort: "Store",
    icoon: "gedrag-object",
    shape: "bpmn-datastore",
    resizebaar: false,
    properties: [DATA_TYPE_VELD, DATA_TOESTAND_VELD],
    hooks: { naamWeergave: naamMetToestand },
  },
  {
    id: "pool",
    // Zoals PoolShape tekent; de auto-layout rekent ermee (18-10).
    minBreedte: 320,
    minHoogte: 160,
    randAanhechting: "zwevend",
    label: "Pool",
    omschrijving:
      "Een deelnemer (participant) met zijn proces. Sequence flows blijven binnen de pool; tussen pools loopt een message flow. Leeg = black box.",
    kort: "Pool",
    icoon: "gedrag-lane",
    shape: "bpmn-pool",
    containerVoor: "bevat",
    // Afbakening (motor-primitief): deze verbindingen kruisen mijn grens niet.
    afbakeningVoor: ["sequence-flow"],
    achtergrond: true,
    properties: [KLEUR_VELD],
  },
  {
    id: "lane",
    aard: "baan",
    // Zoals LaneShape tekent; de auto-layout rekent ermee (18-10).
    minBreedte: 240,
    minHoogte: 100,
    randAanhechting: "zwevend",
    label: "Lane",
    omschrijving: "Wie of wat de taken uitvoert — sleep leden erin.",
    kort: "Lane",
    icoon: "gedrag-lane",
    shape: "bpmn-lane",
    containerVoor: "bevat",
    achtergrond: true,
    properties: [KLEUR_VELD],
  },
  {
    id: "eind-event",
    aard: "eind",
    randAanhechting: "zwevend",
    omtrek: "ellips",
    label: "End event",
    omschrijving: "Waar dit pad van het proces eindigt (dikke ring).",
    kort: "End",
    icoon: "gedrag-eind",
    shape: "bpmn-event",
    naamLabel: "buiten",
    resizebaar: false,
    properties: [SOORT_VELD, BERICHT_VELD, SIGNAAL_VELD],
  },
  {
    id: "notitie",
    label: "Text annotation",
    omschrijving: "Vrije notitie op het diagram.",
    kort: "Text",
    shape: "note",
    handleStijl: "onzichtbaar",
    properties: [{ key: "tekst", datatype: "tekst" }, KLEUR_VELD],
  },

  // ── Connectoren ────────────────────────────────────────────────────────
  {
    id: "sequence-flow",
    aard: "stroom",
    label: "Sequence flow",
    omschrijving: "De volgorde in het proces; optioneel met [conditie]. Vink 'default' aan voor het standaardpad (schuin streepje).",
    kort: "→",
    shape: "edge",
    isConnector: true,
    bron: { elementTypes: SEQ_BRONNEN },
    doel: { elementTypes: SEQ_DOELEN },
    edgePresentatie: { lijn: "solid", vorm: "hoekig", kleur: "#475569", markerEnd: "pijl-dicht" },
    properties: [
      { key: "conditie", label: "conditie", datatype: "string" },
      { key: "standaard", label: "default flow", datatype: "boolean" },
    ],
    // Conditie-label en default flow: zie ./sequenceFlow.js (pure module,
    // zodat de logica testbaar blijft naast de shape-import hierboven).
    hooks: { edgePresentatie: sequenceFlowPresentatie, edgeLabels: sequenceFlowLabels },
  },
  {
    id: "message-flow",
    aard: "bericht",
    label: "Message flow",
    omschrijving:
      "Bericht tussen deelnemers: verbindt twee verschillende pools (of een pool en het proces zonder pool) — aan een element erbinnen of aan de poolrand (black box).",
    kort: "✉→",
    shape: "edge",
    isConnector: true,
    // Afbakening (motor-primitief): deze verbinding móet een poolgrens kruisen.
    overbrugt: ["pool"],
    bron: { elementTypes: [...ACTIVITEITEN, "start-event", "tussen-event", "eind-event", "boundary-event", "pool"] },
    doel: { elementTypes: [...ACTIVITEITEN, "start-event", "tussen-event", "pool"] },
    // BPMN-notatie: open rondje aan de bron, open driehoek aan het doel.
    // "cirkel-open": bron-marker in ConnectorEdge (EA-SYNC, feat/ea-merge-review).
    edgePresentatie: { lijn: "dash-4-3", vorm: "hoekig", kleur: "#64748b", markerStart: "cirkel-open", markerEnd: "driehoek" },
  },
  {
    id: "data-associatie",
    aard: "stroom",
    label: "Data association",
    omschrijving: "Koppelt een data-object aan een taak (in- of output).",
    kort: "⇢D",
    shape: "edge",
    isConnector: true,
    verbindingsregels: [
      { bron: { elementTypes: DATA_DRAGERS }, doel: { elementTypes: ACTIVITEITEN } },
      { bron: { elementTypes: ACTIVITEITEN }, doel: { elementTypes: DATA_DRAGERS } },
    ],
    // EA: een Dependency/Association met eigen stereotype («toekomst») tussen
    // activiteit en gegevens komt hier binnen; het stereotype staat op de lijn.
    properties: [
      { key: "stereotype", label: "stereotype", datatype: "string", placeholder: "bijv. toekomst" },
      DATA_RICHTING_VELD,
    ],
    edgePresentatie: { lijn: "dash-4-4", vorm: "recht", kleur: "#94a3b8", markerEnd: "pijl-open" },
    hooks: {
      edgePresentatie: dataAssociatiePresentatie,
      edgeLabels: (conn) =>
        conn?.data?.stereotype ? { kaal: [{ zijde: "midden", delen: [{ tekst: `«${conn.data.stereotype}»`, soort: "constraint" }] }] } : {},
    },
  },
  {
    // Notitie-lijn (BPMN association naar een text annotation): stippellijn
    // zonder pijl van de annotatie naar het element waar hij over gaat.
    id: "notitielijn",
    aard: "annotatie",
    label: "Notitie-lijn",
    omschrijving: "Koppelt een text annotation aan het element waar hij over gaat; geen modelrelatie.",
    kort: "not",
    shape: "edge",
    isConnector: true,
    bron: { elementTypes: ["notitie"] },
    doel: { elementTypes: [...SEQ_BRONNEN, "eind-event", ...DATA_DRAGERS, "pool", "lane"] },
    edgePresentatie: { lijn: "dash-4-4", vorm: "recht", kleur: "#94a3b8" },
  },
  {
    id: "bevat",
    aard: "insluiting",
    label: "Pool/lane membership",
    omschrijving: "Lidmaatschap van een pool of lane; verborgen zolang het lid erin ligt.",
    kort: "∋",
    shape: "edge",
    isConnector: true,
    // Een pool bevat lanes en flow-elementen, een lane ook lanes — maar een
    // pool ligt nooit ín iets.
    bron: { elementTypes: ["pool", "lane"] },
    doel: {
      elementTypes: ["start-event", "tussen-event", "eind-event", ...ACTIVITEITEN, ...GATEWAYS, ...DATA_DRAGERS, "lane", "notitie"],
    },
    edgePresentatie: { lijn: "dash-4-3", vorm: "hoekig", kleur: "#cbd5e1", verbergBijNesting: true },
  },
];

export const bpmnMotorDiagramType = {
  id: BPMN_ID,
  label: "BPMN",
  // Profielversie (STUDIO.md "Profielversie in het project"). 1.1.0 (13-11, Simulatie):
  // signaalnaam, filter en eenPerZaak op events, kandidaatgroep op gebruikerstaken — alleen
  // velden erbij, dus minor. 1.2.0 (15-11): type, rol en toestand op data-object/-store,
  // richting "lezen en schrijven" op de data-associatie. 1.3.0 (18-12): actie "registergegevens
  // ophalen" en `register` op een taak. 1.4.0 (20-12): een timer draagt een duur, tijdstip of
  // herhaling (`timerSoort`, `timer`) op start-, tussen- en boundary-event.
  versie: "1.4.0",
  // Beschrijving: wat de EA-import vóór 2026-10-12 als "notes" bewaarde → M3 data.beschrijving.
  oudeBeschrijvingSleutels: ["notes"],
  style: "uml-klassiek",
  fieldTypes: [],
  elementTypes,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
  // Voor de ✨ assistent en de MCP (17-12): wat een agent uit de typen niet kan zien.
  assistent: {
    aanwijzingen: [
      "Een taak die een beslistabel gebruikt heeft taakSoort businessRule. In `beslissing` komt het id of de naam van de beslissing (DMN) in dit project, of de identifier van het dmn-artefact als je die kent; de export maakt er de decision-id van.",
      "In `resultaat` komt de naam van de variabele voor de uitkomst. Die uitkomst is een rij met kolommen, ook bij één kolom: noem in een conditie altijd de kolom, als variabele.kolom. Bv. resultaat besluit en uitvoerkolom uitkomst: `besluit.uitkomst == \"verstrekken\"`, dus niet `besluit == \"verstrekken\"` (dat is nooit waar).",
      "Leest een beslistabel een feit uit een register (invoergegeven met herkomst register), dan haalt een servicetaak vóór de beslissing het op: taakSoort service, actie registerOphalen, en in `register` dezelfde code als op het invoergegeven. Eén taak per register. Geeft het register geen antwoord, dan stopt het proces op de beslistaak en pakt een medewerker het op; zet zo'n feit dus niet zelf met zetVariabelen.",
      "Een opgave of oordeel leest de beslistaak uit het dossier. Een procesvariabele met dezelfde naam heeft daar geen effect. Een oordeel legt een gebruikerstaak vóór de beslissing vast, met een formulier (eigenschap formulier) waar dat veld op staat.",
      "Vaste procesvariabelen zet je op een taak met `zetVariabelen`, in de vorm naam=waarde met komma's ertussen; geen JSON en geen dubbele punt. Een waarde is tekst. Ja/nee en getallen schrijf je als expressie: `spoed=${false}, termijn=${60}, kanaal=post`. Zonder ${…} wordt false de tekst \"false\", en die herkent een beslistabel of conditie niet.",
      "Een conditie staat op de sequence flow (eigenschap conditie), in CEL, zonder ${…}. Geef bij een exclusive gateway één uitgaande flow `standaard: true`; die geldt als geen conditie waar is. Rekenen met getallen kan (a - b, a * b, a / b); rekenen met datums niet: doe dat in een beslistabel en gebruik hier de uitkomst.",
      "Een gebruikerstaak (taakSoort user) noemt in `formulier` het formulier waarmee de behandelaar haar doet. Een timer (soort timer op een start-, tussen- of boundary-event) draagt in `timer` zijn waarde en in `timerSoort` wat die waarde is: leeg = een duur ('P6W', 'PT5M'), 'tijdstip' = een moment ('2027-01-31T12:00:00Z'), 'herhaling' = telkens opnieuw ('R3/PT10M'). Schrijf ISO 8601, of een expressie als de termijn uit een procesvariabele komt: ${termijn}. Een timer zonder waarde is alleen een schets; een engine weigert hem.",
    ],
  },
  // Weergave (M3 LayoutStijl, 18-10): de auto-layout leest de aard van de typen
  // (types/layoutStijl.js → diagramcore/layout/leesvolgorde.js).
  layoutStijlen: [{ id: "leesvolgorde", label: "Leesvolgorde", renderer: "leesvolgorde", richting: "LR", alleenStroom: true }],
};

let _teller = 0;

/** Nieuw (niet-connector-)element van het gegeven type. */
export function maakElement(elementTypeId) {
  const et = elementTypes.find((t) => t.id === elementTypeId);
  if (!et || et.isConnector) return null;
  _teller += 1;
  const NAAMLOOS = new Set([
    "start-event", "tussen-event", "eind-event", "boundary-event",
    "exclusief", "parallel", "inclusief", "notitie",
  ]);
  const element = {
    id: `bp_${Date.now()}_${_teller}`,
    naam: NAAMLOOS.has(et.id) ? "" : et.label,
    elementType: et.id,
    compartimenten: [],
    data: {},
  };
  if (et.id === "boundary-event") element.data.onderbrekend = true;
  if (et.id === "notitie") element.data.tekst = "";
  return element;
}

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerBpmnMotor() {
  registreerGedragTypeIconen();
  if (!getDiagramType(BPMN_ID)) {
    registreerDiagramType(bpmnMotorDiagramType);
  }
}
