// jack.test.js — jacks met schakelcontact (Schakeling 1.63.0): zonder plug dicht, met plug open.
// De gedragstests rekenen dezelfde netlijst in ngspice en in de live motor.
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/jack.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { jackBussen } from "./jack.js";
import { naarSpice } from "./spice.js";
import { simulatieStand } from "./simulatieStand.js";

/** onderdelen: [id, soort, waarde, {pootje: net}]; een pootje "3:TN" heeft nummer en naam, "TN" alleen een nummer. */
function model(onderdelen) {
  /** @type {Record<string, any>} */
  const E = { "0": { id: "0", naam: "GND", elementType: "aarde", data: {} } };
  for (const [id, soort, waarde, aan] of onderdelen) {
    E[id] = { id, naam: id, elementType: soort, data: { waarde } };
    for (const [pen, net] of Object.entries(aan)) {
      const [nummer, naam = ""] = pen.split(":");
      const p = `${id}_p${nummer}`;
      E[p] = { id: p, naam, elementType: "pootje", data: { randVan: id, nummer } };
      if (!net) continue;
      E[net] ??= { id: net, naam: net, elementType: "net", data: {} };
      E[`${p}_d`] = { id: `${p}_d`, elementType: "draad", source: p, target: net };
    }
  }
  return E;
}
const pennen = (...n) => n.map((naam, i) => ({ id: naam, naam, data: { nummer: String(i + 1) } }));
const bussen = (soort, ...n) => jackBussen({ elementType: soort }, pennen(...n)).map((b) => `${b.bus || "-"} tip ${b.tip.pen}: ${b.paren.map((p) => `${p.contact.id}/${p.schakel.id}`).join(" ")}`);

test("herkenning van de paren: enkel, dubbel, vier contacten, en wat geen schakelcontact heeft", () => {
  assert.deepEqual(bussen("stekker", "T", "S", "TN"), ["- tip T: T/TN"]);
  assert.deepEqual(bussen("stekker", "S", "SN", "R", "RN", "T", "TN", "G"), ["- tip T: T/TN R/RN S/SN"]);
  assert.deepEqual(bussen("stekker", "T", "TN", "R1", "R1N", "R2", "S"), ["- tip T: T/TN R1/R1N"]);
  assert.deepEqual(bussen("stekker", "T1", "TN1", "S1", "T2", "TN2", "S2"), ["1 tip T1: T1/TN1", "2 tip T2: T2/TN2"]);
  assert.deepEqual(bussen("ic", "SN_BOT", "RN_BOT", "TN_BOT", "S_BOT", "R_BOT", "T_BOT", "TN_TOP", "S_TOP", "T_TOP"), ["TOP tip T_TOP: T_TOP/TN_TOP", "BOT tip T_BOT: T_BOT/TN_BOT R_BOT/RN_BOT S_BOT/SN_BOT"]);
  assert.deepEqual(bussen("stekker", "T", "R", "S"), []);
  assert.deepEqual(bussen("ic", "T", "TN", "VCC"), [], "een ic zonder sleeve is geen jack");
  assert.deepEqual(bussen("transistor", "T", "TN", "S"), []);
  // KiCad: de naam is leeg, het nummer zegt welk contact het is.
  assert.deepEqual(jackBussen({ elementType: "stekker" }, ["T", "TN", "S"].map((nummer) => ({ id: nummer, naam: "", data: { nummer } }))).length, 1);
});

test("netlijst en bediening: één regel per bus, met de knoop van de tip", () => {
  const E = model([
    ["J1", "stekker", "Jack_TSN", { "1:T": "IN", "2:S": "0", "3:TN": "0" }],
    ["J3", "ic", "ACJS_MHD", { "12:T_TOP": "SEND", "10:S_TOP": "0", "9:TN_TOP": "X", "6:T_BOT": "RET", "4:S_BOT": "0", "3:TN_BOT": "SEND" }],
  ]);
  const uit = naarSpice(E);
  assert.deepEqual(uit.overgeslagen, []);
  assert.deepEqual(uit.bedienbaar, [
    { id: "J1", naam: "J1", soort: "jack", plug: false, pen: "T", knoop: "IN" },
    { id: "J3#TOP", naam: "J3 boven", soort: "jack", plug: false, pen: "T_TOP", knoop: "SEND", element: "J3" },
    { id: "J3#BOT", naam: "J3 onder", soort: "jack", plug: false, pen: "T_BOT", knoop: "RET", element: "J3" },
  ]);
  assert.match(uit.tekst, /^RJ1_T IN 0 0\.01$/m);
  const met = naarSpice(E, { stand: { "J3#BOT": { plug: true } } });
  assert.match(met.tekst, /^RJ3_T_BOT RET SEND 1G$/m);
  assert.match(met.tekst, /^RJ3_T_TOP SEND X 0\.01$/m);
  // Een schakelcontact dat nergens aan hangt, of aan hetzelfde net, levert niets op.
  const los = naarSpice(model([["J1", "stekker", "", { "1:T": "IN", "2:S": "0", "3:TN": null }], ["J2", "stekker", "", { "1:T": "B", "2:S": "0", "3:TN": "B" }]]));
  assert.deepEqual([los.bedienbaar, los.overgeslagen], [[], []]);
});

test("de regel bij het onderdeel: een jack met schakelcontact rekent, een gewone stekker heeft geen regel", () => {
  const E = model([["J1", "stekker", "Jack_TSN", { "1:T": "IN", "2:S": "0", "3:TN": "0" }], ["J2", "stekker", "Conn", { "1:A": "IN", "2:B": "0" }]]);
  assert.equal(simulatieStand(E.J1, E)?.waarde, "schakelcontact: dicht zonder plug · nauwkeurig en live");
  assert.equal(simulatieStand(E.J2, E), null);
});

// De titelregel eruit: ngspice loopt vast op het streepje erin (de Studio zet er haar eigen titel boven).
const metBron = (tekst, bron) => tekst.replace(/^.*\n/, "proef\n").replace(/\.end\n$/, `${bron}\n.end\n`);
async function nauwkeurig(tekst, knopen) {
  const { Simulation } = await import("eecircuit-engine");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(tekst.replace(/\.end\n$/, ".tran 1e-5 2e-3\n.end\n"));
  const r = await sim.runSim();
  return Object.fromEntries(knopen.map((k) => [k, r.data.find((d) => d.name.toLowerCase() === `v(${k.toLowerCase()})`).values.at(-1)]));
}
const bijna = (a, b, wat) => assert.ok(Math.abs(a - b) < 0.005, `${wat}: ${a} in plaats van ${b}`);

test("effectloop en ingang in beide motoren: leeg loopt door of ligt aan aarde, een plug onderbreekt", async () => {
  const { maakLive } = await import("./simulatie/live.js");
  // Een loop: SEND via 1k, RETURN met 100k naar aarde. En een ingang van een kaart: TN aan aarde, 100k omhoog naar REF.
  const E = model([
    ["R1", "weerstand", "1k", { 1: "BRON", 2: "SEND" }],
    ["J3", "ic", "ACJS_MHD", { "12:T_TOP": "SEND", "10:S_TOP": "0", "9:TN_TOP": null, "6:T_BOT": "RET", "4:S_BOT": "0", "3:TN_BOT": "SEND" }],
    ["R2", "weerstand", "100k", { 1: "RET", 2: "0" }],
    ["R3", "weerstand", "100k", { 1: "BRON", 2: "IN" }],
    ["J1", "stekker", "Jack_TSN", { "1:T": "IN", "2:S": "0", "3:TN": "0" }],
  ]);
  const net = (stand) => metBron(naarSpice(E, { stand }).tekst, "VB BRON 0 DC 2");
  const leeg = net({}), vol = net({ "J3#BOT": { plug: true }, J1: { plug: true } });
  const door = (2 * 100) / 101;
  const ngLeeg = await nauwkeurig(leeg, ["RET", "IN"]), ngVol = await nauwkeurig(vol, ["RET", "IN"]);
  bijna(ngLeeg.RET, door, "ngspice, lege loop");
  bijna(ngLeeg.IN, 0, "ngspice, lege ingang");
  bijna(ngVol.RET, 0, "ngspice, plug in return");
  bijna(ngVol.IN, 2, "ngspice, plug in ingang");
  // Live: dezelfde kern, de plug gaat er tijdens het rekenen in en weer uit.
  const kern = maakLive(leeg, { knopen: ["RET", "IN"], stap: 1 / 48000 });
  for (const [tekst, ret, ingang, wat] of [[null, door, 0, "leeg"], [vol, 0, 2, "plug erin"], [leeg, door, 0, "plug eruit"]]) {
    if (tekst) kern.wissel(tekst);
    const u = kern.verder(100);
    const v = (k) => (u[`v(${k})`] || u[`v(${k.toLowerCase()})`]).at(-1);
    bijna(v("RET"), ret, `live, ${wat}`);
    bijna(v("IN"), ingang, `live, ${wat}`);
  }
  assert.equal(kern.teller().nietGeconvergeerd, 0);
});
