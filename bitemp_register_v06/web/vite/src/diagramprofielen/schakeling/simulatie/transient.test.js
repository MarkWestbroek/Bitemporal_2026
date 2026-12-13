// transient.test.js — een schakeling in de tijd: netlijst met analyse, en wat een led laat zien.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/simulatie/transient.test.js
// Het rekenen zelf (ngspice als WASM) zit in de e2e-test 109; hier de pure functies.

import test from "node:test";
import assert from "node:assert/strict";

import { voedingsSpanning, simulatieNetlijst, leesUitkomst, opVasteStap, sterkteVan, indexOpTijd, spanningVan, toestandOp, plakVast } from "./transient.js";
import { VOORBEELDEN } from "../voorbeelden/schakelingen.js";

const multivibrator = VOORBEELDEN.find((v) => v.id === "multivibrator");

test("de spanning van een voedingsnet volgt uit zijn naam", () => {
  assert.equal(voedingsSpanning("+9V"), 9);
  assert.equal(voedingsSpanning("-12V"), -12);
  assert.equal(voedingsSpanning("−12V"), -12);
  assert.equal(voedingsSpanning("+3V3"), 3.3);
  assert.equal(voedingsSpanning("5V"), 5);
  assert.equal(voedingsSpanning("+5VA"), 5);
  assert.equal(voedingsSpanning("3.3V"), 3.3);
  assert.equal(voedingsSpanning("VCC"), null);
  assert.equal(voedingsSpanning(""), null);
});

test("de netlijst voor de multivibrator: bron op +9V, de stroom door elke led bewaard, een analyse", () => {
  const n = simulatieNetlijst(multivibrator.elements, { titel: multivibrator.naam, duur: 3 });
  assert.deepEqual(n.overgeslagen, []);
  assert.deepEqual(n.voedingen, [{ naam: "+9V", knoop: "P9V", volt: 9 }]);
  assert.deepEqual(n.zichtbaar.map((z) => [z.naam, z.soort, z.bewaar, z.vector]), [
    ["D1", "led", "@dd1[id]", "i(@dd1[id])"],
    ["D2", "led", "@dd2[id]", "i(@dd2[id])"],
  ]);
  assert.match(n.tekst, /^Vvoed_P9V P9V 0 DC 9$/m);
  assert.match(n.tekst, /^\.save all @dd1\[id\] @dd2\[id\]$/m);
  assert.match(n.tekst, /^\.tran 0\.005 3 0 0\.00005$/m);
  assert.match(n.tekst, /\.end\n$/);
  // Alleen ASCII: de motor loopt vast op het streepje in de titelregel.
  assert.doesNotMatch(n.tekst, /[^\x09\x0a\x20-\x7e]/);
});

test("een voedingsnet zonder spanning in de naam krijgt geen bron, tenzij je haar opgeeft", () => {
  const E = {
    VCC: { id: "VCC", naam: "VCC", elementType: "voeding", data: {} },
    GND: { id: "GND", naam: "GND", elementType: "aarde", data: {} },
    R1: { id: "R1", naam: "R1", elementType: "weerstand", data: { waarde: "1k" } },
    R1a: { id: "R1a", naam: "1", elementType: "pootje", data: { randVan: "R1", nummer: "1" } },
    R1b: { id: "R1b", naam: "2", elementType: "pootje", data: { randVan: "R1", nummer: "2" } },
    d1: { id: "d1", elementType: "draad", source: "R1a", target: "VCC" },
    d2: { id: "d2", elementType: "draad", source: "R1b", target: "GND" },
  };
  const zonder = simulatieNetlijst(E, { duur: 1 });
  assert.deepEqual(zonder.voedingen, [{ naam: "VCC", knoop: "VCC", volt: null }]);
  assert.doesNotMatch(zonder.tekst, /^Vvoed_/m);
  assert.match(simulatieNetlijst(E, { duur: 1, voeding: { VCC: 5 } }).tekst, /^Vvoed_VCC VCC 0 DC 5$/m);
});

test("de uitkomst van de motor: tijdas en vectoren, op een vaste stap gezet", () => {
  const ruw = leesUitkomst({
    data: [
      { name: "time", values: [0, 0.001, 0.0011, 0.5, 1] },
      { name: "i(@dd1[id])", values: [0, 0.008, 0.008, 0, 0.008] },
      { name: "V(N1)", values: [{ real: 9 }, { real: 2 }, { real: 2 }, { real: 9 }, { real: 2 }] },
    ],
  });
  assert.deepEqual(ruw.tijd, [0, 0.001, 0.0011, 0.5, 1]);
  assert.deepEqual(ruw.vectoren["v(n1)"], [9, 2, 2, 9, 2]);
  const vast = opVasteStap(ruw, 0.25, 1);
  assert.deepEqual(vast.tijd, [0, 0.25, 0.5, 0.75, 1]);
  // Per stap de laatste waarde op of vóór dat tijdstip.
  assert.deepEqual(vast.vectoren["i(@dd1[id])"], [0, 0.008, 0, 0, 0.008]);
});

test("een led is zo fel als de stroom erdoor: 0 bij sperren, vol vanaf 5 mA", () => {
  const u = { tijd: [0, 1, 2, 3], vectoren: { "i(@dd1[id])": [-1e-9, 0.0025, 0.005, 0.02] } };
  const s = sterkteVan(u, [{ id: "D1", vector: "i(@dd1[id])" }, { id: "D9", vector: "i(@dd9[id])" }]);
  assert.deepEqual(s.D1, [0, 0.5, 1, 1]);
  assert.equal(s.D9, undefined);
  assert.equal(indexOpTijd(u.tijd, -1), 0);
  assert.equal(indexOpTijd(u.tijd, 1.9), 1);
  assert.equal(indexOpTijd(u.tijd, 2), 2);
  assert.equal(indexOpTijd(u.tijd, 99), 3);
  assert.equal(indexOpTijd([], 1), 0);
});

test("bedienen: de schakelaar is open of dicht, de potmeter staat op zijn loper (ook met de loper op naam)", () => {
  const dimmer = VOORBEELDEN.find((v) => v.id === "led-dimmer");
  const id = (naam) => Object.keys(dimmer.elements).find((k) => k.endsWith(`:${naam}`));
  const open = simulatieNetlijst(dimmer.elements, { duur: 0.1 });
  assert.deepEqual(open.overgeslagen, []);
  assert.deepEqual(open.bedienbaar.map((b) => [b.naam, b.soort, b.pos ?? b.dicht]), [["P1", "potmeter", 0.5], ["S1", "schakelaar", false]]);
  // Open: een heel grote weerstand. De potmeter van 4k7 in het midden: twee helften van 2350 ohm,
  // met de loper (pootje 3, "loper") tussen de einden 1 en 2.
  assert.match(open.tekst, /^RS1 P5V N1 1G$/m);
  assert.match(open.tekst, /^RP1_a N1 N2 2350$/m);
  assert.match(open.tekst, /^RP1_b N2 N2 2350$/m);
  const dicht = simulatieNetlijst(dimmer.elements, { duur: 0.1, stand: { [id("S1")]: { dicht: true }, [id("P1")]: { pos: 0.25 } } });
  assert.match(dicht.tekst, /^RS1 P5V N1 0\.01$/m);
  assert.match(dicht.tekst, /^RP1_a N1 N2 1175$/m);
  assert.match(dicht.tekst, /^RP1_b N2 N2 3525$/m);
  assert.deepEqual(dicht.bedienbaar.map((b) => b.pos ?? b.dicht), [0.25, true]);
});

test("meten: elk pootje, elk net en elke draad kent zijn knoop; aarde is 0 V", () => {
  const n = simulatieNetlijst(multivibrator.elements, { duur: 1 });
  const E = multivibrator.elements;
  const collector = Object.values(E).find((e) => e.elementType === "pootje" && e.data?.randVan?.endsWith(":T1") && e.naam === "C");
  const emitter = Object.values(E).find((e) => e.elementType === "pootje" && e.data?.randVan?.endsWith(":T1") && e.naam === "E");
  const draad = Object.values(E).find((e) => e.elementType === "draad" && e.source === collector.id);
  // De collector van T1, zijn draad en het net waar die op uitkomt zijn één knoop; de led-kathode zit er ook op.
  const knoop = n.knoopVan[collector.id];
  assert.match(knoop, /^N\d+$/);
  assert.equal(n.knoopVan[draad.id], knoop);
  assert.equal(n.knoopVan[draad.target], knoop);
  assert.match(n.tekst, new RegExp(`^DD1 N\\d+ ${knoop} LED_ROOD$`, "m"));
  assert.equal(n.knoopVan[emitter.id], "0");
  const u = { tijd: [0, 1], vectoren: { [`v(${knoop.toLowerCase()})`]: [9, 0.1] } };
  assert.deepEqual(spanningVan(u, knoop), [9, 0.1]);
  assert.deepEqual(spanningVan(u, "0"), [0, 0]);
  assert.equal(spanningVan(u, "BESTAATNIET"), null);
});

test("verder rekenen: de begintoestand als .ic, acht knopen per regel, zonder aarde", () => {
  const begin = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`N${i + 1}`, i / 3]));
  begin["0"] = 5;
  const n = simulatieNetlijst(multivibrator.elements, { duur: 1, begin });
  const ic = n.tekst.split("\n").filter((r) => r.startsWith(".ic "));
  assert.equal(ic.length, 2);
  assert.match(ic[0], /^\.ic v\(N1\)=0 v\(N2\)=0\.333333 /);
  assert.ok(!n.tekst.includes("v(0)="));
  // Zonder uic: ngspice zoekt een werkpunt met deze knopen vast.
  assert.match(n.tekst, /^\.tran \S+ 1 0 \S+$/m);
  // Zonder begin geen .ic.
  assert.ok(!simulatieNetlijst(multivibrator.elements, { duur: 1 }).tekst.includes(".ic"));
});

test("toestandOp: de knoopspanningen op een tijdstip, zonder stromen, aarde en binnenkant", () => {
  const u = { tijd: [0, 0.1, 0.2], vectoren: { "v(n1)": [1, 2, 3], "v(p9v)": [9, 9, 9], "v(x1.n2)": [5, 5, 5], "i(@dd1[id])": [0, 1, 2], "v(0)": [0, 0, 0] } };
  assert.deepEqual(toestandOp(u, 0.15), { N1: 2, P9V: 9 });
  assert.deepEqual(toestandOp(u, 5), { N1: 3, P9V: 9 });
});

test("plakVast: het oude stuk tot het tijdstip, daarna het vervolg", () => {
  const oud = { tijd: [0, 0.1, 0.2, 0.3], vectoren: { "v(n1)": [1, 1, 1, 1], "v(n2)": [7, 7, 7, 7] } };
  const nieuw = { tijd: [0, 0.1, 0.2], vectoren: { "v(n1)": [5, 6, 7], "v(n3)": [8, 8, 8] } };
  const u = plakVast(oud, nieuw, 0.2);
  assert.deepEqual(u.tijd.map((t) => +t.toFixed(3)), [0, 0.1, 0.2, 0.3, 0.4]);
  assert.deepEqual(u.vectoren["v(n1)"], [1, 1, 5, 6, 7]);
  assert.deepEqual(u.vectoren["v(n2)"], [7, 7, 0, 0, 0]);
  assert.deepEqual(u.vectoren["v(n3)"], [0, 0, 8, 8, 8]);
});
