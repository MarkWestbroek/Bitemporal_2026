// draaiknop.test.js — de encoder en de poortuitbreider MCP23017 (Schakeling 1.66.0), in ngspice en live.
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/draaiknop.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { encoderContacten, encoderPootjes } from "./draaiknop.js";
import { isPoortuitbreider, poortRegels } from "./poortuitbreider.js";
import { naarSpice } from "./spice.js";

/** onderdelen: [id, soort, data, {pootnaam: net}] */
function model(onderdelen) {
  /** @type {Record<string, any>} */
  const E = { "0": { id: "0", naam: "GND", elementType: "aarde", data: {} } };
  for (const [id, soort, data, aan] of onderdelen) {
    E[id] = { id, naam: id, elementType: soort, data };
    Object.entries(aan).forEach(([pin, net], i) => {
      const p = `${id}_${pin}`;
      E[p] = { id: p, naam: pin, elementType: "pootje", data: { randVan: id, nummer: String(i + 1) } };
      if (!net) return;
      E[net] ??= { id: net, naam: net, elementType: "net", data: {} };
      E[`${p}_d`] = { id: `${p}_d`, elementType: "draad", source: p, target: net };
    });
  }
  return E;
}
const ENC = { bibliotheek: "Custom:EC11E_SW", waarde: "EC11E (switch)" };
const MCP = { bibliotheek: "Custom:MCP23017Q", waarde: "MCP23017-E/ML (0x20)" };
const FRONT = (sim) => model([
  ["SW1", "schakelaar", ENC, { A: "E1A", C: "0", B: "E1B", S1: "E1S", S2: "0" }],
  ["U1", "ic", { ...MCP, ...(sim ? { sim: { params: sim } } : {}) }, { VDD: "V33", VSS: "0", GPA0: "E1A", GPA1: "E1B", GPB0: "E1S", GPB4: "SP1", SDA: "SDA", SCL: "SCL" }],
]);
const regel = (uit, naam) => new RegExp(`^${naam} (.*)$`, "m").exec(uit.tekst)?.[1];

test("kwartstappen: A gaat vooruit voor, en de stand loopt zonder grens door", () => {
  const stand = (s) => { const { a, b } = encoderContacten(s); return `${+a}${+b}`; };
  assert.deepEqual([0, 1, 2, 3, 4, 5, 402].map(stand), ["00", "10", "11", "01", "00", "10", "11"]);
  assert.deepEqual([-1, -2, -3, -4, -5].map(stand), ["01", "11", "10", "00", "01"]);
});

test("herkenning: op naam én op de pootjes A, B en C", () => {
  const ps = (...n) => n.map((naam) => ({ naam, pootje: naam }));
  const is = (soort, bibliotheek, ...n) => !!encoderPootjes({ elementType: soort, data: { bibliotheek } }, ps(...n));
  assert.ok(is("schakelaar", "Custom:EC11E_SW", "A", "B", "C", "S1", "S2"));
  assert.ok(is("ic", "Device:RotaryEncoder_Switch", "A", "B", "C", "S1", "S2"));
  assert.ok(is("schakelaar", "PEC12R-4220F", "A", "B", "C"));
  assert.ok(!is("schakelaar", "Switch:SW_SPDT", "A", "B", "C"), "een wisselschakelaar heeft dezelfde pootjes");
  assert.ok(!is("weerstand", "EC11", "A", "B", "C"));
  assert.ok(!is("ic", "74xx:74HC148 encoder", "A0", "A1", "A2"));
  for (const n of ["MCP23017-E/ML (0x20)", "MCP23017Q", "MCP23017x-x-ML", "MCP23S17", "MCP23008", "MCP23S08_SO"]) assert.ok(isPoortuitbreider([n]), n);
  for (const n of ["MCP23018", "MCP2308", "MCP3208", "MCP230170"]) assert.ok(!isPoortuitbreider([n]), n);
});

test("bediening: de draaiknop en zijn drukknop zijn twee regels", () => {
  const uit = naarSpice(FRONT());
  assert.deepEqual(uit.bedienbaar, [
    { id: "SW1", naam: "SW1", soort: "encoder", stap: 0, perKlik: 4 },
    { id: "SW1#SW", naam: "SW1 druk", soort: "schakelaar", dicht: false, vasthouden: true, element: "SW1" },
  ]);
  assert.deepEqual(uit.overgeslagen, []);
  const om = naarSpice(FRONT(), { stand: { SW1: { stap: -1 }, "SW1#SW": { dicht: true } } });
  assert.deepEqual(["RSW1_A", "RSW1_B", "RSW1_SW"].map((r) => regel(om, r).split(" ").at(-1)), ["1G", "0.01", "0.01"]);
  assert.equal(om.bedienbaar[0].stap, -1);
  // Kwartstappen per klik uit Sim.Params; zonder drukknop en met een los contact blijft over wat er zit.
  const los = naarSpice(model([["SW2", "ic", { ...ENC, sim: { params: "perklik=2" } }, { A: "X", B: null, C: "0" }]]));
  assert.deepEqual(los.bedienbaar, [{ id: "SW2", naam: "SW2", soort: "encoder", stap: 0, perKlik: 2 }]);
  assert.equal(regel(los, "RSW2_B"), undefined);
  // Een schakelaar zonder model valt niet meer stil weg.
  assert.match(naarSpice(model([["SW3", "schakelaar", { waarde: "SW_SPDT" }, { A: "X", B: "Y", C: "Z" }]])).overgeslagen[0]?.reden || "", /schakelaar met 3 pootjes/);
});

test("poortuitbreider: per pootje, per poort of alles, met pull-up als standaard", () => {
  const uit = naarSpice(FRONT("GPB=in GPB4=hoog GPA1=LAAG"));
  assert.match(regel(uit, "RU1_GPA0"), / 100k$/);
  assert.match(regel(uit, "RU1_GPA1"), / 0 75$/);
  assert.equal(regel(uit, "RU1_GPB0"), undefined, "ingang zonder pull-up");
  assert.match(regel(uit, "RU1_GPB4"), / 230$/);
  assert.match(uit.kaart.join("\n"), /U1: poortuitbreider zonder firmware/);
  assert.match(naarSpice(FRONT("GPA0=omhoog")).overgeslagen[0].reden, /GPA0=omhoog onbekend/);
  const ps = [{ naam: "V_DD", knoop: "p" }, { naam: "V_SS", knoop: "0" }, { naam: "GP7", knoop: "x" }];
  assert.deepEqual(poortRegels(ps, {}).regels, [{ naam: "GP7", van: "x", naar: "p", ohm: "100k" }], "MCP23008 heeft GP0 tot GP7");
  assert.equal(poortRegels(ps.slice(1), {}).mist, "VDD");
});

test("draaien is te zien: de pull-ups van de MCP23017 met de contacten van de draaiknop, in beide motoren", async () => {
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const net = (stap, druk = false) => {
    const uit = naarSpice(FRONT(), { stand: { SW1: { stap }, "SW1#SW": { dicht: druk } } });
    const k = Object.fromEntries(["E1A", "E1B", "E1S", "V33"].map((n) => [n, uit.knoopVan[n]]));
    return { k, tekst: uit.tekst.replace(/^.*\n/, "proef\n").replace(/\.end\n$/, `Vq ${k.V33} 0 DC 3.3\nCa ${k.E1A} 0 1n\n.end\n`) };
  };
  const { k, tekst } = net(0), knopen = [k.E1A, k.E1B, k.E1S];
  const live = maakLive(tekst, { knopen, stap: 1 / 48000 });
  const lees = () => { const u = live.verder(200); return knopen.map((n) => u[`v(${n.toLowerCase()})`].at(-1)); };
  const bit = (v) => (v > 3 ? 1 : v < 0.05 ? 0 : `? ${v}`);
  assert.deepEqual(lees().map(bit), [1, 1, 1], "in rust alles hoog");
  const gang = [1, 2, 3, 4].map((s) => { live.wissel(net(s).tekst); return lees().map(bit).slice(0, 2).join(""); });
  assert.deepEqual(gang, ["01", "00", "10", "11"], "een klik vooruit: A eerst laag");
  live.wissel(net(4, true).tekst);
  assert.deepEqual(lees().map(bit), [1, 1, 0], "ingedrukt");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net(1, true).tekst.replace(/\.end\n$/, ".tran 1e-5 1e-3\n.end\n"));
  const r = await sim.runSim();
  assert.deepEqual(knopen.map((n) => bit(r.data.find((d) => d.name.toLowerCase() === `v(${n.toLowerCase()})`).values.at(-1))), [0, 1, 0], "ngspice");
});
