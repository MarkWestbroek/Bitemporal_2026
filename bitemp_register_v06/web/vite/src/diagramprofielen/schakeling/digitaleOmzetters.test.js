// digitaleOmzetters.test.js — A/D-converters (Schakeling 1.48.0).
// Elke gedragstest rekent dezelfde netlijst in ngspice (geheugenknopen) en in de live motor (gebeurtenis).
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/digitaleOmzetters.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor } from "./chipmodellen.js";
import { CHIPS, keurChip } from "./simulatie/toestandsmodel/digitaal.js";

const chip = (waarde) => chipmodelVoor({ elementType: "ic", data: { waarde } });
const T = 0.25; // klokperiode in ms: opgaand op 0,1 + k·T, neergaand een halve later
const OP = (k) => 0.1 + (k - 1) * T;

/** Een bron die op de gegeven momenten (ms) springt. */
const trapje = (naam, punten) => `V${naam} ${naam} 0 PWL(${punten.flatMap(([t, v], i) => (i ? [`${t.toFixed(4)}m ${punten[i - 1][1]}`, `${(t + 0.001).toFixed(4)}m ${v}`] : [`0 ${v}`])).join(" ")})`;
/** DIN: bit k ligt klaar vanaf de neergaande flank ervoor. */
const din = (naam, bits) => trapje(naam, [[0, bits[0] ? 5 : 0], ...bits.slice(1).map((b, i) => [OP(i + 1) + T / 2, b ? 5 : 0])]);

async function beide(regels, knopen, duur) {
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const net = ["proef", chip("MCP3208").tekst, "Vv v 0 DC 5", `Vclk clk 0 PULSE(0 5 0.1m 1u 1u ${T / 2 - 0.001}m ${T}m)`, ...regels, `.tran 2e-6 ${duur} 0 2e-6`, ".end", ""].join("\n");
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
const op = (u, k, ms) => u[k][u.tijd.findIndex((x) => x >= ms / 1e3)];
/** Wat een microcontroller leest: DOUT vlak voor de opgaande flank van klok k. */
const lees = (u, k, van, tot) => Array.from({ length: tot - van + 1 }, (_, i) => (op(u, k, OP(van + i) - 0.01) > 2.5 ? 1 : 0)).join("");
const x = (naam, aan) => `X${naam} ${chip("MCP3208").pinnen.map((p) => aan[p.pin] ?? `nc_${naam}_${p.pin}`).join(" ")} MCP3208`;
const b12 = (n) => n.toString(2).padStart(12, "0");

test("herkenning, pootjes en de live chip met dezelfde pinnen als zijn kern", () => {
  for (const w of ["MCP3208", "MCP3208-CI/SL", "mcp3208-BI/P"]) assert.equal(chip(w)?.naam, "MCP3208", w);
  for (const w of ["MCP32080", "MCP3204", "MCP3008", "MCP3201"]) assert.equal(chip(w), null, w);
  const c = chip("MCP3208");
  assert.match(c.tekst, /^[\x20-\x7e\n]*$/);
  const poorten = (n) => new RegExp(`^\\.subckt ${n} (.*)$`, "m").exec(c.tekst)[1].split(" ");
  assert.deepEqual(poorten("MCP3208"), c.pinnen.map((p) => p.pin));
  assert.deepEqual(c.pinnen.map((p) => +p.nummer).sort((a, b) => a - b), Array.from({ length: 16 }, (_, i) => i + 1));
  assert.deepEqual([...CHIPS.ADC3208.lees, ...CHIPS.ADC3208.uit, "vdd", "vss"], poorten("ADC3208"));
});

test("keurChip: een analoge ingang moet gelezen worden en heeft geen schmitt-trigger", () => {
  const goed = { lees: ["a", "k"], uit: ["q"], lengte: 0, js: "{ begin(s, inp, uit) {}, stap(s, inp, uit) {} }" };
  assert.ok(keurChip("X", { ...goed, analoog: ["a"], schmitt: ["k"] }));
  assert.throws(() => keurChip("X", { ...goed, analoog: ["b"] }), /analoge ingang b/);
  assert.throws(() => keurChip("X", { ...goed, analoog: ["a"], schmitt: ["a"] }), /schmitt/);
});

test("een meting: voorloopnullen, nulbit, 12 bits, dan de bits terug en nullen; DOUT los eromheen", async () => {
  // Vijf voorloopnullen (datasheet figuur 6-1), start, SGL, kanaal 5. DOUT met 10k naar 2 V: los = 2 V.
  const code = 0b101100111010, vref = 4.096;
  const regels = [din("din", [0, 0, 0, 0, 0, 1, 1, 1, 0, 1, 0]), trapje("cs", [[0, 5], [0.05, 0], [OP(38) + 0.05, 5]]), `Vref ref 0 DC ${vref}`, `Va a 0 DC ${((code + 0.5) * vref) / 4096}`, "Vm m 0 DC 2", "Rd d m 10k",
    x("1", { cs: "cs", clk: "clk", din: "din", ch5: "a", ch4: "v", vref: "ref", agnd: "0", dout: "d", vdd: "v", vss: "0" })];
  for (const [m, u] of await beide(regels, ["d"], (OP(39) + 0.1) / 1e3)) {
    for (const k of [2, 6, 11]) assert.ok(Math.abs(op(u, "d", OP(k) - 0.01) - 2) < 0.01, `${m} los voor klok ${k}`);
    assert.ok(op(u, "d", OP(12) - 0.01) < 0.1, `${m} nulbit`);
    assert.equal(lees(u, "d", 13, 24), b12(code), `${m} B11 eerst`);
    assert.equal(lees(u, "d", 25, 35), [...b12(code)].reverse().slice(1).join(""), `${m} daarna B1 eerst`);
    assert.equal(lees(u, "d", 36, 38), "000", `${m} daarna nullen`);
    assert.ok(Math.abs(op(u, "d", OP(39)) - 2) < 0.01, `${m} los na CS`);
  }
});

test("acht kanalen, verschil van een paar, uitersten, en een tweede meting na CS", async () => {
  const lsb = 5 / 4096, codes = [100, 733, 1365, 2048, 2730, 3001, 3500, 4000];
  const kanalen = codes.map((c, i) => `Vc${i} c${i} 0 DC ${(c + 0.5) * lsb}`), aanCh = Object.fromEntries(codes.map((_, i) => [`ch${i}`, `c${i}`]));
  const p = { cs: "cs", clk: "clk", vref: "v", agnd: "0", vdd: "v", vss: "0" };
  // Elke chip meet twee keer: klok 1 t/m 19 en, na CS hoog rond klok 20 en 21, vanaf klok 22.
  const bits = (a, b) => [1, ...a, 0, ...Array(13).fill(0), 0, 0, 1, ...b, 0];
  const S = (k) => [1, (k >> 2) & 1, (k >> 1) & 1, k & 1], D = (k) => [0, ...S(k).slice(1)];
  const paar = [[S(0), S(1), codes[0], codes[1]], [S(2), S(3), codes[2], codes[3]], [S(4), S(7), codes[4], codes[7]], [S(6), D(0), codes[6], 0], [D(1), D(6), codes[1] - codes[0], 0], [D(7), D(5), codes[7] - codes[6], codes[5] - codes[4]]];
  const regels = [...kanalen, trapje("cs", [[0, 5], [0.05, 0], [OP(20) - 0.05, 5], [OP(22) - 0.05, 0]]),
    ...paar.flatMap(([a, b], i) => [din(`i${i}`, bits(a, b)), x(`${i}`, { ...p, ...aanCh, din: `i${i}`, dout: `q${i}` }), `Rq${i} q${i} 0 100k`]),
    // Boven VREF en onder AGND.
    "Vh h 0 DC 6", "Vl l 0 DC -1", din("ih", bits(S(0), S(1))), x("h", { ...p, ch0: "h", ch1: "l", din: "ih", dout: "qh" }), "Rqh qh 0 100k"];
  for (const [m, u] of await beide(regels, [...paar.map((_, i) => `q${i}`), "qh"], (OP(41) + 0.1) / 1e3)) {
    paar.forEach(([, , a, b], i) => {
      // Een verschil van twee keer ".5" ligt precies op een grens: dan mag hij er 1 naast zitten.
      for (const [van, wil] of [[8, a], [29, b]]) {
        const kreeg = parseInt(lees(u, `q${i}`, van, van + 11), 2);
        assert.ok(Math.abs(kreeg - wil) <= (i >= 4 ? 1 : 0), `${m} chip ${i} klok ${van}: ${kreeg}, verwacht ${wil}`);
      }
    });
    assert.equal(lees(u, "qh", 8, 19), "1".repeat(12), `${m} boven VREF`);
    assert.equal(lees(u, "qh", 29, 40), "0".repeat(12), `${m} onder AGND`);
  }
});

test("hij houdt vast wat er was op de neergaande flank van klok 6", async () => {
  const lsb = 5 / 4096;
  // De ingang springt tijdens klok 5 (telt mee) en vlak na het bemonsteren (telt niet mee).
  const regels = [din("din", [1, 1, 0, 0, 0, 0]), trapje("cs", [[0, 5], [0.05, 0]]), trapje("a", [[0, 0.5 * lsb], [OP(5) + 0.06, 1234.5 * lsb], [OP(6) + T / 2 + 0.06, 4000 * lsb]]),
    x("1", { cs: "cs", clk: "clk", din: "din", ch0: "a", vref: "v", agnd: "0", dout: "d", vdd: "v", vss: "0" }), "Rd d 0 100k"];
  for (const [m, u] of await beide(regels, ["d"], (OP(19) + 0.1) / 1e3)) assert.equal(parseInt(lees(u, "d", 8, 19), 2), 1234, m);
});
