// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/bpmn/bpmnRondreis.test.js
//
// De losse BPMN-export is een rondreis (03-12): import → export (`volledig`) → import geeft
// hetzelfde model, met pools, lanes, boundary events, message flows, notities, data en de inhoud
// van subprocessen. De uitvoer voor een engine (zonder `volledig`) blijft zoals ze was; dat
// toetsen bpmnArtefact.test.js en de hash-toetsen.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DOMParser } from "@xmldom/xmldom";

import { bpmnXmlNaarModel } from "./bpmnXmlImport.js";
import { bpmnModelNaarXml } from "./bpmnXmlExport.js";
import { leesBpmn } from "../../transformatie/bpmnXml.js";
import { schrijfBpmn } from "../../transformatie/bpmnXmlSchrijver.js";
import { BPMN_NAAR_GZAC } from "./bpmnGzacRegels.js";

const fixture = fs.readFileSync(new URL("./fixtures/bestelling.bpmn", import.meta.url), "utf8");

// De verbindingsregels en containers van het profiel, zoals bpmnXmlImport.test.js ze nabouwt
// (bpmn/index.js laadt .jsx en is hier niet importeerbaar).
const ACT = ["taak", "subproces"];
const FLOW = ["start-event", "taak", "subproces", "boundary-event", "tussen-event", "exclusief", "parallel", "inclusief", "complex", "event-gateway", "eind-event"];
const DATA = ["data-object", "data-store"];
const LEDEN = [...FLOW.filter((t) => t !== "boundary-event"), ...DATA, "notitie"];
const elementTypes = [
  ...[...FLOW, ...DATA, "notitie"].map((id) => ({ id, ...(id === "boundary-event" ? { resizebaar: false, randElement: { ouderTypes: ACT } } : {}) })),
  { id: "pool", containerVoor: "bevat" },
  { id: "lane", containerVoor: "bevat" },
  { id: "sequence-flow", isConnector: true, bron: { elementTypes: FLOW }, doel: { elementTypes: FLOW } },
  { id: "message-flow", isConnector: true, bron: { elementTypes: [...FLOW, "pool"] }, doel: { elementTypes: [...FLOW, "pool"] } },
  { id: "data-associatie", isConnector: true, verbindingsregels: [{ bron: { elementTypes: DATA }, doel: { elementTypes: FLOW } }, { bron: { elementTypes: FLOW }, doel: { elementTypes: DATA } }] },
  { id: "notitielijn", isConnector: true, bron: { elementTypes: ["notitie"] }, doel: { elementTypes: [...FLOW, ...DATA, "pool", "lane"] } },
  { id: "bevat", isConnector: true, verbindingsregels: [{ bron: { elementTypes: ["pool"] }, doel: { elementTypes: ["lane", ...LEDEN] } }, { bron: { elementTypes: ["lane"] }, doel: { elementTypes: ["lane", ...LEDEN] } }] },
];
const lees = (xml) => bpmnXmlNaarModel(xml, { DOMParser, bestandsnaam: "Bestelling.bpmn", elementTypes });

/** Het model zonder Omnium-ids: wat een rondreis moet behouden. */
function vorm(core) {
  const el = core.elements;
  const naam = (id) => el[id]?.naam || el[id]?.data?.tekst || el[id]?.data?.bpmnId || el[id]?.data?.bronId || el[id]?.elementType;
  const data = (e) => ["soort", "taakSoort", "onderbrekend", "richting", "bericht", "verzameling", "toestand", "rol", "conditie", "standaard", "tekst", "bpmnId", "bronId"].map((k) => `${k}=${e.data?.[k] ?? ""}`).join(",");
  return {
    knopen: Object.values(el).filter((e) => !e.source).map((e) => `${e.elementType}:${e.naam}:${data(e)}:rand=${naam(e.data?.randVan) || ""}`).sort(),
    verbindingen: Object.values(el).filter((e) => e.source).map((e) => `${e.elementType}:${e.naam}:${naam(e.source)}>${naam(e.target)}:${e.elementType === "sequence-flow" || e.elementType === "message-flow" ? data(e) : ""}:${JSON.stringify(e.data?.knikken || [])}`).sort(),
    diagrammen: Object.values(core.diagrams).map((d) => ({ naam: d.naam, nodes: d.nodes.map((n) => `${naam(n.elementId)}@${n.position.x},${n.position.y}/${n.size?.width || ""}x${n.size?.height || ""}`).sort() })).sort((a, b) => a.naam.localeCompare(b.naam)),
    subprocessen: Object.values(el).filter((e) => e.data?.gedragDiagramId).map((e) => `${e.naam}→${core.diagrams[e.data.gedragDiagramId]?.naam}`),
  };
}

test("rondreis bestelling.bpmn: pools, lanes, boundary event, subproces, message flow, notitie en data", () => {
  const eerst = lees(fixture);
  const { bestanden, diagnostics } = bpmnModelNaarXml(eerst.core);
  // Eén bestand: het diagram van het subproces zit in het subproces, niet in een eigen bestand.
  assert.equal(bestanden.length, 1);
  // De enige melding: de conditie in de fixture is geen CEL (en gaat ongewijzigd door).
  assert.deepEqual(diagnostics.map((d) => `${d.severity}:${d.code}`), ["error:BPMN-CONDITIE"]);
  const terug = lees(bestanden[0].inhoud);
  assert.deepEqual(terug.diagnostics, eerst.diagnostics);
  assert.deepEqual(vorm(terug.core), vorm(eerst.core));
  assert.equal(Object.keys(terug.core.diagrams).length, 2, "het hoofddiagram en dat van het subproces, geen leeg diagram erbij");
});

test("de id's uit de XML blijven staan, ook met hoofdletters", () => {
  const bron = leesBpmn(fixture, { DOMParser });
  const terug = leesBpmn(bpmnModelNaarXml(lees(fixture).core).bestanden[0].inhoud, { DOMParser });
  const ids = (g) => ({
    knopen: g.knopen.map((k) => k.id).sort(),
    groepen: g.groepen.map((k) => k.id).sort(),
    stromen: g.verbindingen.filter((v) => v.aard === "sequenceFlow" || v.aard === "messageFlow").map((v) => `${v.id}:${v.bron}>${v.doel}`).sort(),
  });
  assert.deepEqual(ids(terug), ids(bron));
});

test("de vorm van het bestand: collaboration, een proces per pool, lanes, boundary event, subproces met eigen diagram", () => {
  const xml = bpmnModelNaarXml(lees(fixture).core).bestanden[0].inhoud;
  assert.match(xml, /<bpmn:participant id="Pool_klant" name="Klant" processRef="[^"]+" \/>/);
  assert.match(xml, /<bpmn:messageFlow id="MF_bestelling" name="bestelling" sourceRef="Taak_bestellen" targetRef="Start_ontvangen" \/>/);
  assert.match(xml, /<bpmn:textAnnotation id="Ann_1">\s*<bpmn:text>Betaling via iDEAL<\/bpmn:text>/);
  assert.match(xml, /<bpmn:association id="[^"]+" sourceRef="Ann_1" targetRef="Taak_betalen" \/>/);
  assert.equal(xml.match(/<bpmn:process /g).length, 2);
  // Het boundary event hoort in de lane van zijn gastheer.
  const magazijn = xml.slice(xml.indexOf('<bpmn:lane id="Lane_magazijn" name="Magazijn">'), xml.indexOf("</bpmn:laneSet>"));
  assert.deepEqual([...magazijn.matchAll(/<bpmn:flowNodeRef>([^<]+)</g)].map((m) => m[1]).sort(), ["Boundary_timer", "Eind_verzonden", "Sub_verzenden"]);
  assert.match(xml, /<bpmn:boundaryEvent id="Boundary_timer" name="Na 2 dagen" attachedToRef="Sub_verzenden" cancelActivity="false">\s*<bpmn:timerEventDefinition id="[^"]+"><bpmn:timeDuration xsi:type="bpmn:tFormalExpression">P2D<\/bpmn:timeDuration><\/bpmn:timerEventDefinition>/);
  // De inhoud staat in het subproces, en op een eigen vlak.
  const sub = xml.slice(xml.indexOf('<bpmn:subProcess id="Sub_verzenden"'), xml.indexOf("</bpmn:subProcess>"));
  assert.match(sub, /<bpmn:task id="Taak_inpakken" name="Inpakken">/);
  assert.match(sub, /<bpmn:sequenceFlow id="SF_s1" sourceRef="Start_sub" targetRef="Taak_inpakken" \/>/);
  assert.match(xml, /<bpmndi:BPMNShape id="Sub_verzenden_di" bpmnElement="Sub_verzenden" isExpanded="false">/);
  assert.match(xml, /<bpmndi:BPMNPlane id="BPMNPlane_Sub_verzenden" bpmnElement="Sub_verzenden">\s*<bpmndi:BPMNShape id="Start_sub_di"/);
  // Het boundary event staat op het vlak waar het in de bron stond (in het model relatief aan de gastheer).
  assert.match(xml, /<bpmndi:BPMNShape id="Boundary_timer_di" bpmnElement="Boundary_timer"><dc:Bounds x="442" y="547" width="36" height="36" \/>/);
  // Elke id is uniek.
  const alle = [...xml.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(alle.filter((id, i) => alle.indexOf(id) !== i), []);
});

test("zonder pools: lanes, een notitie en een boundary event in één proces; een message flow vraagt pools", () => {
  const model = {
    elements: {
      l: { id: "l", naam: "Balie", elementType: "lane", data: {} },
      s: { id: "s", naam: "Start", elementType: "start-event", data: {} },
      t: { id: "t", naam: "Behandelen", elementType: "taak", data: { taakSoort: "user" } },
      b: { id: "b", naam: "Te laat", elementType: "boundary-event", data: { soort: "timer", timerSoort: "tijdstip", timer: "${uiterlijk}", onderbrekend: true, randVan: "t" } },
      los: { id: "los", naam: "Zwerver", elementType: "boundary-event", data: { soort: "timer", randVan: "weg" } },
      e: { id: "e", naam: "Klaar", elementType: "eind-event", data: {} },
      n: { id: "n", naam: "", elementType: "notitie", data: { tekst: "Let op <dit>" } },
      l1: { id: "l1", elementType: "bevat", source: "l", target: "s" },
      l2: { id: "l2", elementType: "bevat", source: "l", target: "t" },
      f1: { id: "f1", naam: "", elementType: "sequence-flow", source: "s", target: "t", data: {} },
      f2: { id: "f2", naam: "", elementType: "sequence-flow", source: "b", target: "e", data: {} },
      nl: { id: "nl", naam: "", elementType: "notitielijn", source: "n", target: "t", data: {} },
      mf: { id: "mf", naam: "bericht", elementType: "message-flow", source: "t", target: "e", data: {} },
    },
    diagrams: {
      d: { id: "d", naam: "Balie", nodes: [
        { elementId: "l", position: { x: 0, y: 0 }, size: { width: 600, height: 200 } },
        { elementId: "s", position: { x: 40, y: 80 } },
        { elementId: "t", position: { x: 140, y: 60 }, size: { width: 100, height: 80 } },
        { elementId: "b", position: { x: 70, y: 62 } },
        { elementId: "los", position: { x: 0, y: 0 } },
        { elementId: "e", position: { x: 320, y: 240 } },
        { elementId: "n", position: { x: 300, y: 20 } },
      ], edges: [] },
    },
  };
  const { xml, diagnostics } = schrijfBpmn({ model, proces: { id: "balie" }, volledig: true });
  assert.doesNotMatch(xml, /collaboration|messageFlow/);
  assert.equal(xml.match(/<bpmn:process /g).length, 1);
  assert.match(xml, /<bpmn:laneSet id="LaneSet_balie">\s*<bpmn:lane id="balie-2" name="Balie">\s*<bpmn:flowNodeRef>start<\/bpmn:flowNodeRef>\s*<bpmn:flowNodeRef>behandelen<\/bpmn:flowNodeRef>\s*<bpmn:flowNodeRef>te-laat<\/bpmn:flowNodeRef>/);
  assert.match(xml, /<bpmn:boundaryEvent id="te-laat" name="Te laat" attachedToRef="behandelen">\s*<bpmn:outgoing>flow-2<\/bpmn:outgoing>/);
  assert.doesNotMatch(xml, /cancelActivity/, "onderbrekend is de standaard");
  // De timer draagt zijn tijdstip, hier een expressie (20-12); xsi is daarvoor gedeclareerd.
  assert.match(xml, /<bpmn:timerEventDefinition id="te-laat-definitie"><bpmn:timeDate xsi:type="bpmn:tFormalExpression">\$\{uiterlijk\}<\/bpmn:timeDate><\/bpmn:timerEventDefinition>/);
  assert.match(xml, /xmlns:xsi=/);
  assert.match(xml, /<bpmn:text>Let op &lt;dit&gt;<\/bpmn:text>/);
  // Gastheer op 140,60 plus 70,62; het BPMNDI-vak (36) ligt met zijn midden op de figuur (26): 5 terug.
  assert.match(xml, /<bpmndi:BPMNShape id="te-laat_di" bpmnElement="te-laat"><dc:Bounds x="205" y="117" width="36" height="36" \/>/);
  assert.deepEqual(diagnostics.map((d) => d.sourceId).sort(), ["los", "mf"]);
});

test("volledig is voor de losse export: met een engine-regelset weigert de schrijver", () => {
  const { core } = lees(fixture);
  assert.throws(() => schrijfBpmn({ model: core, proces: { id: "p" }, engine: BPMN_NAAR_GZAC, volledig: true }), /zonder engine-regelset/);
});
