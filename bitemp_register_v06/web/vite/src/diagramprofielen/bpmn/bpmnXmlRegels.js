// @ts-check
/**
 * bpmnXmlRegels — de **regelset** "BPMN 2.0 XML → BPMN-profiel (bpmn-motor)".
 * Data, geen code: per bron-item (knoop/groep/verbinding uit de lezer
 * `transformatie/bpmnXml.js`) een geordende lijst `als … maak …`-regels; de
 * eerste die past wint. Wat de BPMN-syntax is weet de lezer, wat ons profiel
 * ermee doet staat hier.
 *
 * Event-soorten: de lezer levert `eventDefinitie` (message, timer, error,
 * signal, …); het profiel kent `soort` bericht/timer/fout/signaal. Dat is een
 * vaste vertaling, dus één regel per (event, definitie)-paar — gegenereerd
 * uit twee tabelletjes, maar nog steeds data.
 */

const SOORTEN = [
  ["message", "bericht"],
  ["timer", "timer"],
  ["error", "fout"],
  ["signal", "signaal"],
  ["escalation", "escalatie"],
  ["compensate", "compensatie"],
  ["conditional", "conditioneel"],
  ["link", "link"],
  ["cancel", "annulering"],
  ["terminate", "terminate"],
];
const EVENTS = [
  ["startEvent", "start-event"],
  ["endEvent", "eind-event"],
  ["intermediateCatchEvent", "tussen-event"],
  ["intermediateThrowEvent", "tussen-event"],
];

// Timer (20-12): soort (duur/tijdstip/herhaling) en waarde, zoals de lezer ze levert.
const TIMER_DATA = { timerSoort: "{timerSoort}", timer: "{timer}" };

const eventRegels = [];
for (const [aard, type] of EVENTS) {
  for (const [definitie, soort] of SOORTEN) {
    const data = { soort, bpmnId: "{id}", ...(aard === "intermediateThrowEvent" ? { richting: "werpt" } : {}), ...(definitie === "message" ? { bericht: "{bericht}" } : {}), ...(definitie === "timer" ? TIMER_DATA : {}) };
    eventRegels.push({ naam: `${aard} (${definitie})`, bij: "knoop", als: { aard, eventDefinitie: definitie }, maak: { type, data } });
  }
  eventRegels.push({ naam: `${aard}`, bij: "knoop", als: { aard }, maak: { type, data: { soort: "", bpmnId: "{id}", ...(aard === "intermediateThrowEvent" ? { richting: "werpt" } : {}) } } });
}
const boundaryRegels = [];
for (const [definitie, soort] of SOORTEN) {
  boundaryRegels.push({ naam: `boundaryEvent (${definitie})`, bij: "knoop", als: { aard: "boundaryEvent", eventDefinitie: definitie }, maak: { type: "boundary-event", data: { soort, onderbrekend: "{onderbrekend}", bpmnId: "{id}", ...(definitie === "timer" ? TIMER_DATA : {}), ...(definitie === "message" ? { bericht: "{bericht}" } : {}) } } });
}
boundaryRegels.push({ naam: "boundaryEvent", bij: "knoop", als: { aard: "boundaryEvent" }, maak: { type: "boundary-event", data: { soort: "", onderbrekend: "{onderbrekend}", bpmnId: "{id}" } } });

// bronId: de id uit de XML van een element waar de engine-uitvoer geen bpmnId voor kent (gateway,
// subproces, data). Alleen de losse export (`schrijfBpmn` met `volledig`) leest hem, zodat een
// rondreis dezelfde id's geeft zonder dat de uitvoer voor een engine verandert (03-12).
const BRON_ID = { bronId: "{id}" };

/** BPMN-taakelement → `taakSoort` (BPMN 2.0 §10.3). */
const TAKEN = [
  ["task", ""],
  ["userTask", "user"],
  ["serviceTask", "service"],
  ["sendTask", "send"],
  ["receiveTask", "receive"],
  ["manualTask", "manual"],
  ["scriptTask", "script"],
  ["businessRuleTask", "businessRule"],
  ["callActivity", ""],
];
// bpmnId: de id uit de XML blijft staan, zodat een rondgang dezelfde
// activityId's oplevert (GZAC bindt plugin-acties en formulieren daarop).
const taakRegels = TAKEN.map(([aard, taakSoort]) => ({
  naam: `Taak (${aard})`,
  bij: "knoop",
  als: { aard },
  maak: {
    type: "taak",
    data: { taakSoort, bpmnAard: "{aard}", bpmnId: "{id}", meervoudig: "{meervoudig}", lusVerzameling: "{lusVerzameling}", lusElement: "{lusElement}", ...(aard === "callActivity" ? { aangeroepenProces: "{aangeroepenProces}" } : {}) },
  },
}));
const SUBPROCESSEN = ["subProcess", "adHocSubProcess", "transaction"];

export const BPMN_XML_NAAR_BPMN = {
  id: "bpmn-xml-naar-bpmn-motor",
  versie: 5,
  titel: "BPMN 2.0 XML → BPMN-profiel",
  bron: "bpmn-xml",
  doel: "bpmn-motor",
  regels: [
    // ── Knopen ──
    ...taakRegels,
    { naam: "Subproces", bij: "knoop", als: { aard: SUBPROCESSEN }, maak: { type: "subproces", data: { bpmnAard: "{aard}", ...BRON_ID } } },
    ...eventRegels,
    ...boundaryRegels,
    { naam: "Exclusieve gateway", bij: "knoop", als: { aard: "exclusiveGateway" }, maak: { type: "exclusief", data: BRON_ID } },
    { naam: "Parallelle gateway", bij: "knoop", als: { aard: "parallelGateway" }, maak: { type: "parallel", data: BRON_ID } },
    { naam: "Inclusieve gateway", bij: "knoop", als: { aard: "inclusiveGateway" }, maak: { type: "inclusief", data: BRON_ID } },
    { naam: "Event-based gateway", bij: "knoop", als: { aard: "eventBasedGateway" }, maak: { type: "event-gateway", data: BRON_ID } },
    { naam: "Complexe gateway", bij: "knoop", als: { aard: "complexGateway" }, maak: { type: "complex", data: BRON_ID } },
    { naam: "Data-object", bij: "knoop", als: { aard: ["dataObjectReference", "dataObject"] }, maak: { type: "data-object", data: { verzameling: "{verzameling}", toestand: "{toestand}", typeNaam: "{typeNaam}", ...BRON_ID } } },
    // De invoer en uitvoer van het proces (ioSpecification, 16-11): een data-object met rol.
    { naam: "Data-invoer van het proces", bij: "knoop", als: { aard: ["dataInput", "dataOutput"] }, maak: { type: "data-object", data: { verzameling: "{verzameling}", toestand: "{toestand}", rol: "{rol}", typeNaam: "{typeNaam}", ...BRON_ID } } },
    { naam: "Data store", bij: "knoop", als: { aard: "dataStoreReference" }, maak: { type: "data-store", data: { toestand: "{toestand}", typeNaam: "{typeNaam}", ...BRON_ID } } },
    { naam: "Tekstannotatie", bij: "knoop", als: { aard: "textAnnotation" }, maak: { type: "notitie", naam: "", data: { tekst: "{tekst}", bpmnId: "{id}" } } },

    // ── Groepen ──
    { naam: "Pool", bij: "groep", als: { aard: "participant" }, maak: { type: "pool", data: { bpmnId: "{id}" } } },
    { naam: "Lane", bij: "groep", als: { aard: "lane" }, maak: { type: "lane", data: { bpmnId: "{id}" } } },

    // ── Verbindingen ──
    { naam: "Sequence flow", bij: "verbinding", als: { aard: "sequenceFlow" }, maak: { type: "sequence-flow", naam: "{label}", data: { conditie: "{conditie}", standaard: "{standaard}", bpmnId: "{id}" } } },
    { naam: "Message flow", bij: "verbinding", als: { aard: "messageFlow" }, maak: { type: "message-flow", naam: "{label}", data: { bpmnId: "{id}" } } },
    { naam: "Data-invoer", bij: "verbinding", als: { aard: "dataInputAssociation" }, maak: { type: "data-associatie" } },
    { naam: "Data-uitvoer", bij: "verbinding", als: { aard: "dataOutputAssociation" }, maak: { type: "data-associatie" } },
    // Annotatie-lijn: de notitie is altijd de bron van onze notitie-lijn.
    { naam: "Notitie-lijn", bij: "verbinding", als: { aard: "association", bron: { type: "notitie" } }, maak: { type: "notitielijn" } },
    { naam: "Notitie-lijn (omgekeerd)", bij: "verbinding", als: { aard: "association", doel: { type: "notitie" } }, maak: { type: "notitielijn", omgekeerd: true } },
    { naam: "Overige associatie", bij: "verbinding", als: { aard: "association" }, negeer: true },
  ],
};
