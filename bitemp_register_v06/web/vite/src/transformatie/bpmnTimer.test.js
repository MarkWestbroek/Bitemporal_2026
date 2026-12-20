// Run: node --import ./test/register-aliases.mjs --test src/transformatie/bpmnTimer.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { DOMParser } from "@xmldom/xmldom";

import { timerFout, isTimerExpressie } from "./bpmnTimer.js";
import { schrijfBpmn } from "./bpmnXmlSchrijver.js";
import { leesBpmn } from "./bpmnXml.js";

test("timerFout: duur, tijdstip en herhaling in ISO 8601, of een expressie", () => {
  for (const w of ["PT5M", "P6W", "P1DT12H", "PT0.5S", "P1Y2M3D"]) assert.equal(timerFout("", w), "", w);
  for (const w of ["zes weken", "6W", "P", "PT", "5"]) assert.match(timerFout("", w), /is geen duur/, w);
  for (const w of ["2027-01-31T12:00:00Z", "2027-01-31T12:00:00+01:00", "2027-01-31T12:00"]) assert.equal(timerFout("tijdstip", w), "", w);
  for (const w of ["2027-01-31", "31-01-2027", "P6W"]) assert.match(timerFout("tijdstip", w), /is geen tijdstip/, w);
  for (const w of ["R3/PT10M", "R/P1D", "R2/2027-01-31T12:00:00Z/PT1H", "0 0/5 * * * ?"]) assert.equal(timerFout("herhaling", w), "", w);
  for (const w of ["PT10M", "R3", "R3/tien minuten"]) assert.match(timerFout("herhaling", w), /is geen herhaling/, w);
  // Een expressie rekent de engine uit: die toetsen wij niet, bij geen enkele soort.
  for (const s of ["", "tijdstip", "herhaling"]) assert.equal(timerFout(s, "${termijn}"), "");
  assert.ok(isTimerExpressie("#{termijn}"));
  assert.match(timerFout("", "  "), /geen duur of tijdstip ingevuld/);
  assert.match(timerFout("soms", "P1D"), /onbekende soort timer/);
});

const model = (events) => ({
  elements: {
    ...Object.fromEntries(events.map((e) => [e.id, e])),
    t: { id: "t", naam: "Behandelen", elementType: "taak", data: { taakSoort: "user" } },
    e: { id: "e", naam: "Klaar", elementType: "eind-event", data: {} },
    f1: { id: "f1", naam: "", elementType: "sequence-flow", source: "s", target: "w", data: {} },
    f2: { id: "f2", naam: "", elementType: "sequence-flow", source: "w", target: "t", data: {} },
    f3: { id: "f3", naam: "", elementType: "sequence-flow", source: "t", target: "e", data: {} },
    f4: { id: "f4", naam: "", elementType: "sequence-flow", source: "b", target: "e", data: {} },
  },
  diagrams: {
    d: { id: "d", naam: "Timers", nodes: ["s", "w", "t", "b", "e"].map((id, i) => ({ elementId: id, position: { x: 40 + i * 120, y: 80 } })), edges: [] },
  },
});

test("schrijver en lezer: start-, tussen- en boundary-event dragen duur, tijdstip en herhaling", () => {
  const m = model([
    { id: "s", naam: "Elke dag", elementType: "start-event", data: { soort: "timer", timerSoort: "herhaling", timer: "R/P1D" } },
    { id: "w", naam: "Wacht zes weken", elementType: "tussen-event", data: { soort: "timer", timer: "P6W" } },
    { id: "b", naam: "Te laat", elementType: "boundary-event", data: { soort: "timer", timerSoort: "tijdstip", timer: "${uiterlijk}", randVan: "t" } },
  ]);
  const { xml, diagnostics } = schrijfBpmn({ model: m, proces: { id: "timers" } });
  assert.deepEqual(diagnostics, []);
  assert.match(xml, /<bpmn:startEvent id="elke-dag"[^>]*>[\s\S]*?<bpmn:timeCycle xsi:type="bpmn:tFormalExpression">R\/P1D<\/bpmn:timeCycle>/);
  assert.match(xml, /<bpmn:intermediateCatchEvent id="wacht-zes-weken"[^>]*>[\s\S]*?<bpmn:timeDuration xsi:type="bpmn:tFormalExpression">P6W<\/bpmn:timeDuration>/);
  assert.match(xml, /<bpmn:boundaryEvent id="te-laat"[^>]*>[\s\S]*?<bpmn:timeDate xsi:type="bpmn:tFormalExpression">\$\{uiterlijk\}<\/bpmn:timeDate>/);
  assert.match(xml, /xmlns:xsi=/);
  const k = Object.fromEntries(leesBpmn(xml, { DOMParser }).knopen.map((x) => [x.id, x]));
  assert.deepEqual([k["elke-dag"].timerSoort, k["elke-dag"].timer], ["herhaling", "R/P1D"]);
  assert.deepEqual([k["wacht-zes-weken"].timerSoort, k["wacht-zes-weken"].timer], ["", "P6W"]);
  assert.deepEqual([k["te-laat"].timerSoort, k["te-laat"].timer], ["tijdstip", "${uiterlijk}"]);
});

test("schrijver: een timer zonder waarde blijft leeg en geeft een melding; een foute waarde ook", () => {
  const m = model([
    { id: "s", naam: "Start", elementType: "start-event", data: {} },
    { id: "w", naam: "Wacht", elementType: "tussen-event", data: { soort: "timer" } },
    { id: "b", naam: "Te laat", elementType: "boundary-event", data: { soort: "timer", timer: "twee dagen", randVan: "t" } },
  ]);
  const { xml, diagnostics } = schrijfBpmn({ model: m, proces: { id: "timers" } });
  assert.match(xml, /<bpmn:timerEventDefinition id="wacht-definitie" \/>/);
  assert.deepEqual(diagnostics.map((d) => [d.sourceId, d.message]).sort(), [
    ["b", 'Timer "Te laat": "twee dagen" is geen duur; schrijf hem als ISO 8601, bv. PT5M (vijf minuten), P6W (zes weken) of P1DT12H'],
    ["w", 'Timer "Wacht": geen duur of tijdstip ingevuld'],
  ]);
});
