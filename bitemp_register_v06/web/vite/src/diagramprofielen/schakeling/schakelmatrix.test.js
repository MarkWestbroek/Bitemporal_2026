// schakelmatrix.test.js — de MT8816 (Schakeling 1.50.0).
// Elke gedragstest rekent dezelfde netlijst in ngspice (geheugenknopen) en in de live motor (gebeurtenis).
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/schakelmatrix.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor } from "./chipmodellen.js";
import { CHIPS } from "./simulatie/toestandsmodel/digitaal.js";
import { X_BIJ_ADRES, GRENDELS } from "./schakelmatrix.js";

const chip = (waarde) => chipmodelVoor({ elementType: "ic", data: { waarde } });
const MT = chip("MT8816");

/** Een bron die op de gegeven momenten (ms) springt. */
const trapje = (naam, punten) => `V${naam} ${naam} 0 PWL(${punten.flatMap(([t, v], i) => (i ? [`${t.toFixed(4)}m ${punten[i - 1][1]}`, `${(t + 0.001).toFixed(4)}m ${v}`] : [`0 ${v}`])).join(" ")})`;
/** Een puls per paar [van, tot] in ms. */
const pulsen = (naam, paren, hoog = 5) => trapje(naam, [[0, 0], ...paren.flatMap(([a, b]) => [[a, hoog], [b, 0]])]);
const x = (aan) => `X1 ${MT.pinnen.map((p) => aan[p.pin] ?? `nc_${p.pin}`).join(" ")} MT8816`;

async function beide(regels, knopen, duur) {
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const net = ["proef", MT.tekst, ...regels, `.tran 2e-6 ${duur} 0 2e-6`, ".end", ""].join("\n");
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
const bijna = (a, b, wat) => assert.ok(Math.abs(a - b) < 0.002, `${wat}: ${a.toFixed(4)} in plaats van ${b.toFixed(4)}`);

test("herkenning, pootjes en de live chip met dezelfde pinnen als zijn kern", () => {
  for (const w of ["MT8816", "MT8816AE", "mt8816ap", "CD22M8816", "ZL8816"]) assert.equal(chip(w)?.naam, "MT8816", w);
  for (const w of ["MT8812", "MT8814", "MT8809", "MT88160", "AD8816X1"]) assert.equal(chip(w), null, w);
  assert.match(MT.tekst, /^[\x20-\x7e\n]*$/);
  const poorten = (n) => new RegExp(`^\\.subckt ${n} (.*)$`, "m").exec(MT.tekst)[1].split(" ");
  assert.deepEqual(poorten("MT8816"), MT.pinnen.map((p) => p.pin));
  assert.deepEqual([...CHIPS.SW8816.lees, ...CHIPS.SW8816.uit, "vdd", "vss"], poorten("SW8816"));
  assert.deepEqual(CHIPS.SW8816.uit, GRENDELS);
  // De adrestabel van de datasheet: elke X precies een keer, 6 en 7 zijn X12 en X13.
  assert.deepEqual([...X_BIJ_ADRES].sort((a, b) => a - b), Array.from({ length: 16 }, (_, i) => i));
  assert.deepEqual([X_BIJ_ADRES[6], X_BIJ_ADRES[7], X_BIJ_ADRES[8], X_BIJ_ADRES[13], X_BIJ_ADRES[14]], [12, 13, 6, 11, 14]);
});

test("de pootjes van het symbool (DIP-40) komen op naam bij de pinnen van het model", async () => {
  const { pootjesBijPinnen } = await import("./chipmodellen.js");
  // Namen en nummers uit figuur 2 van de datasheet; 14 en 34 zijn niet aangesloten.
  const dip = "Y3 AY2 RESET AX3 AX0 X14 X15 X6 X7 X8 X9 X10 X11 NC Y7 VSS Y6 STROBE Y5 VEE Y4 AX1 AX2 AY0 AY1 X13 X12 X5 X4 X3 X2 X1 X0 NC Y0 CS Y1 DATA Y2 VDD".split(" ");
  const pootjes = dip.map((naam, i) => ({ naam, data: { nummer: String(i + 1) } }));
  const bij = pootjesBijPinnen(MT.pinnen, pootjes);
  assert.equal(bij.size, 38);
  for (const p of MT.pinnen) assert.equal(bij.get(p.pin).naam, p.pin.toUpperCase());
});

test("een kruispunt volgt DATA zolang CS en STROBE hoog zijn; RESET zet alles uit", async () => {
  // X3 aan 1 V, X12 aan 2 V, X6 aan -1 V (adres 6 is X12, niet X6); Y2 en Y5 elk 10k naar aarde.
  const fase = (eerst, dan) => [[0, eerst], [2.5, dan], [4, eerst]];
  const regels = ["Vp p 0 DC 6", "Vm m 0 DC -6", "Vv v 0 DC 5", "Vs s 0 DC 1", "Vt t 0 DC 2", "Vu u 0 DC -1",
    trapje("ax0", fase(5, 0)), trapje("ax2", fase(0, 5)), trapje("ay0", fase(0, 5)), trapje("ay1", fase(5, 0)), trapje("ay2", fase(0, 5)),
    trapje("da", [[0, 5], [4, 0], [6.2, 5], [6.4, 0]]), trapje("cs", [[0, 5], [4.2, 0], [5.5, 5]]),
    pulsen("st", [[1, 1.5], [3, 3.5], [4.5, 5], [6, 6.5]]), pulsen("rs", [[8, 8.3]]),
    "Ra a s 1k", "Rc c t 1k", "Re e u 1k", "Rb b 0 10k", "Rd d 0 10k",
    x({ x3: "a", x12: "c", x6: "e", y2: "b", y5: "d", ax0: "ax0", ax1: "v", ax2: "ax2", ax3: "0", ay0: "ay0", ay1: "ay1", ay2: "ay2", data: "da", strobe: "st", cs: "cs", reset: "rs", vdd: "p", vss: "0", vee: "m" })];
  const aan = (volt) => (volt * 10000) / 11045;
  for (const [m, u] of await beide(regels, ["b", "d"], 9.5e-3)) {
    bijna(op(u, "b", 0.5), 0, `${m} alles uit bij het aanzetten`);
    bijna(op(u, "b", 2), aan(1), `${m} X3-Y2 aan`);
    bijna(op(u, "d", 2), 0, `${m} Y5 nog los`);
    bijna(op(u, "d", 3.8), aan(2), `${m} adres 6 is X12`);
    bijna(op(u, "b", 5.3), aan(1), `${m} STROBE zonder CS doet niets`);
    bijna(op(u, "b", 6.15), 0, `${m} doorzichtig: DATA laag`);
    bijna(op(u, "b", 6.35), aan(1), `${m} doorzichtig: DATA hoog`);
    bijna(op(u, "b", 7), 0, `${m} vastgehouden op de neergaande flank`);
    bijna(op(u, "d", 7), aan(2), `${m} het andere kruispunt blijft staan`);
    bijna(op(u, "d", 9.2), 0, `${m} RESET zet alles uit`);
  }
});

test("twee kruispunten op een kolom mengen; logica van 3,3 V op een voeding van 5 V", async () => {
  // X0 (1 V) en X1 (3 V) op Y0, elk via 1k; Y0 met 10k naar aarde. Adres 0 en dan adres 1.
  const regels = ["Vp p 0 DC 5", "Vv v 0 DC 3.3", "Vs s 0 DC 1", "Vt t 0 DC 3", trapje("ax0", [[0, 0], [2, 3.3]]), pulsen("st", [[1, 1.5], [3, 3.5]], 3.3),
    "Ra a s 1k", "Rc c t 1k", "Rb b 0 10k",
    x({ x0: "a", x1: "c", y0: "b", ax0: "ax0", ax1: "0", ax2: "0", ax3: "0", ay0: "0", ay1: "0", ay2: "0", data: "v", strobe: "st", cs: "v", reset: "0", vdd: "p", vss: "0", vee: "0" })];
  const samen = (4 / 1045) / (2 / 1045 + 1 / 10000);
  for (const [m, u] of await beide(regels, ["b"], 4.5e-3)) {
    bijna(op(u, "b", 2.5), 10000 / 11045, `${m} alleen X0`);
    bijna(op(u, "b", 4.2), samen, `${m} X0 en X1 samen`);
  }
});
