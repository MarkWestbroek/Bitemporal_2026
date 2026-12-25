// voedingsdelen.test.js — schakelende regelaars, zekering en ferrietkraal (Schakeling 1.50.0).
// Elke gedragstest rekent dezelfde netlijst in ngspice en in de live motor.
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/voedingsdelen.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor } from "./chipmodellen.js";
import { naarSpice } from "./spice.js";

const chip = (waarde, soort = "ic") => chipmodelVoor({ elementType: soort, data: { waarde } });

async function beide(regels, knopen, duur) {
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const net = ["proef", ...regels, `.tran 2e-6 ${duur} 0 2e-6`, ".end", ""].join("\n");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net);
  const r = await sim.runSim();
  const ng = { tijd: r.data.find((d) => d.name === "time").values };
  for (const k of knopen) ng[k] = r.data.find((d) => d.name.toLowerCase() === `v(${k})`).values;
  const kern = maakLive(net, { knopen, stap: 1 / 48000 });
  const n = Math.round(duur * 48000), u = kern.verder(n);
  const live = { tijd: Array.from({ length: n }, (_, i) => (i + 1) / 48000) };
  for (const k of knopen) live[k] = u[`v(${k})`];
  assert.equal(kern.teller().nietGeconvergeerd, 0, "live: elk monster een oplossing");
  return [["ngspice", ng], ["live", live]];
}
const op = (u, k, ms) => u[k][u.tijd.findIndex((t) => t >= ms / 1e3)];
const bijna = (a, b, wat, marge = 0.005) => assert.ok(Math.abs(a - b) < marge, `${wat}: ${a.toFixed(4)} in plaats van ${b.toFixed(4)}`);

test("herkenning: module, buck-chip, zekering en ferrietkraal; een 7805 blijft een 7805", () => {
  assert.equal(chip("R-78E5.0-0.5")?.naam, "SREG_5");
  assert.equal(chip("R-78E3.3-1.0")?.naam, "SREG_3V3");
  assert.equal(chip("R-78B12-1.0"), null, "zonder punt in de spanning: niet geraden");
  assert.match(chip("L7805")?.naam, /^REG_P5/);
  for (const w of ["TPS563201", "TPS563201DDCR", "TPS562208", "TPS561201"]) assert.equal(chip(w)?.naam, "BUCK768", w);
  assert.equal(chip("TPS54331"), null);
  for (const w of ["FUSE", "Fuse", "Polyfuse", "Fuse_Small"]) assert.equal(chip(w)?.naam, "ZEKERING", w);
  assert.equal(chip("FUSEHOLDER"), null);
  for (const w of ["FERRIET", "FerriteBead", "Ferrite_Bead_Small"]) assert.equal(chip(w)?.naam, "FERRIETKRAAL", w);
  assert.equal(chip("FerriteBead", "spoel"), null, "een spoel blijft een spoel");
  for (const w of ["R-78E5.0-0.5", "TPS563201", "FUSE", "FERRIET"]) assert.match(chip(w).tekst, /^[\x20-\x7e\n]*$/);
});

test("regelmodule: 5 V uit, vermogen in plaats van stroom uit de ingang, en meezakken onder 7 V", async () => {
  const m = chip("R-78E5.0-0.5");
  // 12 V via 1 ohm (om de stroom te zien), 50 ohm last; een tweede module op 6 V.
  const regels = [m.tekst, "Vp p 0 DC 12", "Rp p i 1", "X1 i 0 o SREG_5", "Ro o 0 50", "Vq q 0 DC 6", "X2 q 0 r SREG_5", "Rr r 0 50"];
  for (const [naam, u] of await beide(regels, ["o", "i", "r"], 2e-3)) {
    const uit = op(u, "o", 1.5), inn = op(u, "i", 1.5);
    bijna(uit, 5 - 0.05 * 0.1, `${naam} uitgang`);
    bijna(12 - inn, (uit / 50) * uit / (0.9 * inn) + inn / 16000, `${naam} ingangsstroom`, 0.0005);
    bijna(op(u, "r", 1.5), 4 * 50 / 50.05, `${naam} 6 V in geeft 4 V uit`);
  }
});

test("buck-chip: de deler bepaalt de uitgang, EN laag zet hem uit, en hij komt weer op", async () => {
  const m = chip("TPS563201");
  const pin = (aan) => m.pinnen.map((p) => aan[p.pin]).join(" ");
  // 12 V in, 2,2 uH en 44 uF, deler 55k/10k: 0,768 x 6,5 = 4,992 V. Last 5 ohm. EN laag van 4 tot 9 ms.
  const regels = [m.tekst, "Vp p 0 DC 12", "Rp p i 0.1", "Ven en 0 PWL(0 3.3 4m 3.3 4.001m 0 9m 0 9.001m 3.3)",
    `X1 ${pin({ vin: "i", en: "en", gnd: "0", vbst: "bst", sw: "sw", vfb: "fb" })} BUCK768`, "Cb bst sw 100n",
    "L1 sw o 2.2u", "Co o 0 44u", "R1 o fb 55k", "R2 fb 0 10k", "Ro o 0 5"];
  for (const [naam, u] of await beide(regels, ["o", "i"], 18e-3)) {
    bijna(op(u, "o", 3.5), 4.992, `${naam} geregeld`, 0.01);
    // Uitgang 1 A bij 4,99 V uit 12 V: gemiddeld 0,42 A uit de ingang (plus rust).
    bijna((12 - op(u, "i", 3.5)) / 0.1, 0.4268, `${naam} ingangsstroom`, 0.01);
    bijna(op(u, "o", 8.5), 0, `${naam} uit met EN laag`, 0.01);
    bijna(op(u, "o", 17.5), 4.992, `${naam} weer op`, 0.02);
  }
});

test("een zekering van het soort zekering is een doorverbinding van 0,1 ohm", () => {
  const E = { n1: { id: "n1", naam: "IN", elementType: "net", data: {} }, n2: { id: "n2", naam: "UIT", elementType: "net", data: {} },
    F1: { id: "F1", naam: "F1", elementType: "zekering", data: { waarde: "1A" } } };
  for (const [nr, net] of [["1", "n1"], ["2", "n2"]]) {
    E[`p${nr}`] = { id: `p${nr}`, naam: nr, elementType: "pootje", data: { randVan: "F1", nummer: nr } };
    E[`d${nr}`] = { id: `d${nr}`, elementType: "draad", source: `p${nr}`, target: net };
  }
  const uit = naarSpice(E, { titel: "zekering" });
  assert.match(uit.tekst, /^RF1 IN UIT 0\.1$/m);
  assert.deepEqual(uit.overgeslagen, []);
});
