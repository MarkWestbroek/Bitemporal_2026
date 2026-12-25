// jumper.test.js — jumpers (Schakeling 1.64.0): open of dicht, met twee of drie pootjes.
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/jumper.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { jumperBruggen } from "./jumper.js";
import { naarSpice } from "./spice.js";
import { simulatieStand } from "./simulatieStand.js";

/** onderdelen: [id, soort, data, {nummer: net}] */
function model(onderdelen) {
  /** @type {Record<string, any>} */
  const E = { "0": { id: "0", naam: "GND", elementType: "aarde", data: {} } };
  for (const [id, soort, data, aan] of onderdelen) {
    E[id] = { id, naam: id, elementType: soort, data };
    for (const [nummer, net] of Object.entries(aan)) {
      const p = `${id}_p${nummer}`;
      E[p] = { id: p, naam: "", elementType: "pootje", data: { randVan: id, nummer } };
      if (!net) continue;
      E[net] ??= { id: net, naam: net, elementType: "net", data: {} };
      E[`${p}_d`] = { id: `${p}_d`, elementType: "draad", source: p, target: net };
    }
  }
  return E;
}
const bruggen = (soort, naam, bibliotheek, n) =>
  jumperBruggen({ elementType: soort, naam, data: { bibliotheek } }, Array.from({ length: n }, (_, i) => ({ id: `${i + 1}`, data: { nummer: `${i + 1}` } })).reverse()).map((b) => `${b.van.id}-${b.naar.id}${b.dicht ? " dicht" : ""}`);

test("herkenning: op het symbool of op JP/SJ, met de stand van de kale print", () => {
  assert.deepEqual(bruggen("stekker", "X1", "Custom:SolderJumper", 2), ["1-2"]);
  assert.deepEqual(bruggen("stekker", "JP1", "Custom:Conn_01x02", 2), ["1-2"]);
  assert.deepEqual(bruggen("stekker", "JP1", "Custom:Conn_01x03", 3), ["1-2", "2-3"]);
  assert.deepEqual(bruggen("schakelaar", "SJ2", "", 2), ["1-2"]);
  assert.deepEqual(bruggen("stekker", "JP1", "Jumper:SolderJumper_2_Bridged", 2), ["1-2 dicht"]);
  assert.deepEqual(bruggen("stekker", "JP1", "Jumper:SolderJumper_3_Bridged12", 3), ["1-2 dicht", "2-3"]);
  assert.deepEqual(bruggen("stekker", "JP1", "Jumper:SolderJumper_3_Bridged123", 3), ["1-2 dicht", "2-3 dicht"]);
  // Geen jumper: een gewone header, te veel pootjes, een ander soort onderdeel.
  assert.deepEqual(bruggen("stekker", "J1", "Conn_01x02", 2), []);
  assert.deepEqual(bruggen("stekker", "JP1", "Conn_01x04", 4), []);
  assert.deepEqual(bruggen("weerstand", "JP1", "", 2), []);
});

test("netlijst en bediening: een schakelaar per brug, de stand telt boven de kale print", () => {
  const E = model([
    ["JP1", "stekker", { bibliotheek: "Custom:SolderJumper" }, { 1: "NORM", 2: "0" }],
    ["JP2", "stekker", { bibliotheek: "Custom:Conn_01x03" }, { 1: "V3", 2: "RANGE", 3: "0" }],
    ["JP3", "stekker", { bibliotheek: "Jumper:SolderJumper_2_Bridged" }, { 1: "A", 2: "B" }],
    ["JP4", "stekker", {}, { 1: "A", 2: null }],
    ["JP5", "stekker", {}, { 1: "A", 2: "A" }],
  ]);
  const uit = naarSpice(E);
  assert.deepEqual(uit.overgeslagen, []);
  assert.deepEqual(uit.bedienbaar, [
    { id: "JP1", naam: "JP1", soort: "schakelaar", dicht: false },
    { id: "JP2#12", naam: "JP2 1-2", soort: "schakelaar", dicht: false, element: "JP2" },
    { id: "JP2#23", naam: "JP2 2-3", soort: "schakelaar", dicht: false, element: "JP2" },
    { id: "JP3", naam: "JP3", soort: "schakelaar", dicht: true },
  ]);
  assert.match(uit.tekst, /^RJP1 NORM 0 1G$/m);
  const om = naarSpice(E, { stand: { JP1: { dicht: true }, "JP2#23": { dicht: true }, JP3: { dicht: false } } }).tekst;
  assert.match(om, /^RJP1 NORM 0 0\.01$/m);
  assert.match(om, /^RJP2_12 V3 RANGE 1G$/m);
  assert.match(om, /^RJP2_23 RANGE 0 0\.01$/m);
  assert.match(om, /^RJP3 A B 1G$/m);
});

test("de regel bij het onderdeel", () => {
  const E = model([["JP1", "stekker", {}, { 1: "A", 2: "0" }], ["JP2", "stekker", { bibliotheek: "Jumper:Jumper_2_Bridged" }, { 1: "A", 2: "0" }], ["J1", "stekker", {}, { 1: "A", 2: "0" }]]);
  assert.equal(simulatieStand(E.JP1, E)?.waarde, "jumper: open tot je hem dichtzet · nauwkeurig en live");
  assert.equal(simulatieStand(E.JP2, E)?.waarde, "jumper: van zichzelf dicht · nauwkeurig en live");
  assert.equal(simulatieStand(E.J1, E), null);
});

test("beide motoren: open hangt het net aan zijn weerstand omhoog, dicht ligt het aan aarde", async () => {
  const { maakLive } = await import("./simulatie/live.js");
  const { Simulation } = await import("eecircuit-engine");
  const E = model([["R1", "weerstand", { waarde: "10k" }, { 1: "BRON", 2: "NORM" }], ["R2", "weerstand", { waarde: "10k" }, { 1: "NORM", 2: "0" }], ["JP1", "stekker", {}, { 1: "NORM", 2: "0" }]]);
  // De titelregel eruit: ngspice loopt vast op het streepje erin.
  const net = (dicht) => naarSpice(E, { stand: { JP1: { dicht } } }).tekst.replace(/^.*\n/, "proef\n").replace(/\.end\n$/, "VB BRON 0 DC 2\n.end\n");
  const sim = new Simulation();
  await sim.start();
  const kern = maakLive(net(false), { knopen: ["NORM"], stap: 1 / 48000 });
  for (const [dicht, v] of [[false, 1], [true, 0], [false, 1]]) {
    sim.setNetList(net(dicht).replace(/\.end\n$/, ".tran 1e-5 1e-3\n.end\n"));
    const ng = (await sim.runSim()).data.find((d) => d.name.toLowerCase() === "v(norm)").values.at(-1);
    kern.wissel(net(dicht));
    const u = kern.verder(20);
    const live = (u["v(NORM)"] || u["v(norm)"]).at(-1);
    for (const [wat, x] of [["ngspice", ng], ["live", live]]) assert.ok(Math.abs(x - v) < 0.005, `${wat}, ${dicht ? "dicht" : "open"}: ${x} in plaats van ${v}`);
  }
});
