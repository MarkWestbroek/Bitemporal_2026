// relais.test.js — een relais met wisselcontacten (Schakeling 1.51.0).
// De gedragstest rekent dezelfde netlijst in ngspice (geheugenknoop) en in de live motor (gebeurtenis).
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/relais.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor, pootjesBijPinnen } from "./chipmodellen.js";
import { CHIPS } from "./simulatie/toestandsmodel/digitaal.js";
import { spoelspanning } from "./relais.js";

const chip = (waarde, soort = "ic") => chipmodelVoor({ elementType: soort, data: { waarde } });

test("herkenning op naam en op soort; de spoelspanning uit de typenaam", () => {
  for (const [w, volt] of [["RELAY_DPDT", 12], ["Relais", 12], ["EE2-12NU", 12], ["EE2-4.5NU", 4.5], ["TQ2SA-5V", 5], ["G5V-2-DC24", 24], ["G5V-1 5VDC", 5], ["Relay 9V", 9]]) {
    assert.equal(spoelspanning(w), volt, w);
    assert.equal(chip(w)?.naam, `RELAIS_${String(volt).replace(".", "V")}`, w);
  }
  assert.equal(chip("RELAYDRIVER"), null);
  assert.equal(chip("K1"), null);
  assert.equal(chip("K1", "relais")?.naam, "RELAIS_12", "het soort relais rekent, welke naam het ook heeft");
  assert.equal(chip("HFD2/005-S", "relais")?.naam, "RELAIS_12", "een onbekende schrijfwijze: 12 V");
  const c = chip("EE2-12NU");
  assert.match(c.tekst, /^[\x20-\x7e\n]*$/);
  assert.match(c.tekst, /^R_sp cp x 1029$/m);
  const poorten = (n) => new RegExp(`^\\.subckt ${n} (.*)$`, "m").exec(c.tekst)[1].split(" ");
  assert.deepEqual(poorten("RELAIS_12"), c.pinnen.map((p) => p.pin));
  assert.deepEqual([...CHIPS.RELAIS.lees, ...CHIPS.RELAIS.uit, "vdd", "vss"], poorten("RELAIS"));
});

test("de pootjes op naam: twee wisselcontacten, of één (COM, NC, NO)", () => {
  const c = chip("RELAY_DPDT");
  const p = (namen) => namen.map((naam, i) => ({ naam, data: { nummer: String(i + 1) } }));
  const twee = pootjesBijPinnen(c.pinnen, p(["COIL+", "COIL-", "COM2", "NC2", "NO2", "COM1", "NC1", "NO1"]));
  assert.deepEqual(c.pinnen.map((x) => twee.get(x.pin)?.naam), ["COIL+", "COIL-", "COM1", "NC1", "NO1", "COM2", "NC2", "NO2"]);
  const een = pootjesBijPinnen(c.pinnen, p(["A1", "A2", "COM", "NC", "NO"]));
  assert.deepEqual(c.pinnen.map((x) => een.get(x.pin)?.naam), ["A1", "A2", "COM", "NC", "NO", undefined, undefined, undefined]);
});

test("aantrekken, vasthouden, afvallen, en de richting van de stroom maakt niet uit", async () => {
  const c = chip("RELAY_DPDT");
  // De spoel aan een bron: 12 V, dan de helft (blijft aan), 0 (valt af), de helft (blijft af), en -12 V.
  // Contact 1: COM aan 1 V via 1k, NC en NO elk 10k naar aarde. Contact 2: COM aan 2 V.
  const net = ["proef", ".options rshunt=1e12", c.tekst, "Vs s 0 DC 1", "Vt t 0 DC 2",
    "Vc cp 0 PWL(0 0 2m 0 2.001m 12 10m 12 10.001m 6 16m 6 16.001m 0 24m 0 24.001m 6 30m 6 30.001m -12)",
    `X1 cp 0 a b c d e f ${c.naam}`, "Ra a s 1k", "Rb b 0 10k", "Rc c 0 10k", "Rd d t 1k", "Re e 0 10k", "Rf f 0 10k",
    ".tran 2e-6 36m 0 2e-6", ".end", ""].join("\n");
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net);
  const r = await sim.runSim();
  const tijd = r.data.find((d) => d.name === "time").values;
  const knopen = ["b", "c", "e", "f"];
  const ng = (k, ms) => r.data.find((d) => d.name.toLowerCase() === `v(${k})`).values[tijd.findIndex((t) => t >= ms / 1e3)];
  const kern = maakLive(net, { knopen, stap: 1 / 48000 });
  const u = kern.verder(Math.round(0.036 * 48000));
  assert.equal(kern.teller().nietGeconvergeerd, 0, "live: elk monster een oplossing");
  const live = (k, ms) => u[`v(${k})`][Math.round(ms * 48)];
  const aan = 10000 / 11000.1;
  for (const [m, op] of [["ngspice", ng], ["live", live]]) {
    // [moment in ms, aangetrokken?]
    for (const [ms, trekt, wat] of [[1.5, 0, "in rust"], [3, 0, "het anker loopt 2 ms achter"], [9, 1, "aangetrokken"], [15, 1, "de helft houdt hem vast"],
      [23, 0, "afgevallen"], [29, 0, "de helft trekt hem niet aan"], [35.5, 1, "andersom trekt hij ook aan"]]) {
      const bijna = (k, v) => assert.ok(Math.abs(op(k, ms) - v) < 0.002, `${m} ${wat}: ${k} = ${op(k, ms).toFixed(4)} in plaats van ${v.toFixed(4)}`);
      bijna("b", trekt ? 0 : aan); bijna("c", trekt ? aan : 0); bijna("e", trekt ? 0 : 2 * aan); bijna("f", trekt ? 2 * aan : 0);
    }
  }
});
