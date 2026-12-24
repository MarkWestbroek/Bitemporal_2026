// digitaleOmzetters.test.js — A/D-converters (Schakeling 1.48.0 en 1.49.0).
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

const MCP = [chip("MCP3208").tekst, "Vv v 0 DC 5", `Vclk clk 0 PULSE(0 5 0.1m 1u 1u ${T / 2 - 0.001}m ${T}m)`];
async function beide(regels, knopen, duur, basis = MCP) {
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const net = ["proef", ...basis, ...regels, `.tran 2e-6 ${duur} 0 2e-6`, ".end", ""].join("\n");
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

test("MCP3208 op 8 kHz: ook dan elke bit goed", async () => {
  const P = 0.125, neer = 0.1 + 1.5 * P, code = 2741; // DIN laag na klok 2: kanaal 0
  const basis = [chip("MCP3208").tekst, "Vv v 0 DC 5", `Vclk clk 0 PULSE(0 5 0.1m 1u 1u ${P / 2 - 0.001}m ${P}m)`];
  const regels = [trapje("din", [[0, 5], [neer, 0]]), trapje("cs", [[0, 5], [0.05, 0]]), `Va a 0 DC ${((code + 0.5) * 5) / 4096}`,
    x("1", { cs: "cs", clk: "clk", din: "din", ch0: "a", vref: "v", agnd: "0", dout: "d", vdd: "v", vss: "0" }), "Rd d 0 100k"];
  for (const [m, u] of await beide(regels, ["d"], (0.1 + 19 * P) / 1e3, basis)) {
    assert.equal(Array.from({ length: 12 }, (_, i) => (op(u, "d", 0.1 + (7 + i) * P - 0.003) > 2.5 ? 1 : 0)).join(""), b12(code), m);
  }
});

// ── AD7606 ───────────────────────────────────────────────────────────────────────────────────
const AD = [chip("AD7606BSTZ").tekst, "Vv v 0 DC 5", "Vd vd 0 DC 3.3"];
const S = 0.2; // periode van SCLK in ms; rust hoog (SPI MODE2): neer = de lezer leest, op = de volgende bit
/** Een logische bron van 3,3 V: begint op `b` en klapt om op elk moment (ms). */
const klap = (naam, b, momenten) => `V${naam} ${naam} 0 PWL(${[`0 ${b ? 3.3 : 0}`, ...momenten.flatMap((t, i) => { const v = (i % 2 === 0) === !!b ? [3.3, 0] : [0, 3.3]; return [`${t.toFixed(4)}m ${v[0]}`, `${(t + 0.001).toFixed(4)}m ${v[1]}`]; })].join(" ")})`;
/** n klokken vanaf t: neer op t + k·S, op een halve later. */
const klokken = (t, n) => Array.from({ length: n }, (_, k) => [t + k * S, t + (k + 0.5) * S]).flat();
/** Wat de lezer binnenkrijgt: kanaal na kanaal, met teken. */
const woorden = (u, knoop, t, n) => Array.from({ length: n }, (_, w) => {
  let c = 0;
  for (let b = 0; b < 16; b++) c = 2 * c + (op(u, knoop, t + (16 * w + b) * S - 0.004) > 1.65 ? 1 : 0);
  return c > 32767 ? c - 65536 : c;
});
const ad = (naam, aan) => `X${naam} ${chip("AD7606BSTZ").pinnen.map((p) => ({ avcc: "v", vdd: "vd", vss: "0", stby: "vd", par: "vd" , ...aan })[p.pin] ?? `nc_${naam}_${p.pin}`).join(" ")} AD7606`;

test("AD7606: herkenning, pootjes en de live chip met dezelfde pinnen als zijn kern", () => {
  for (const w of ["AD7606", "AD7606BSTZ", "AD7606BSTZ-RL"]) assert.equal(chip(w)?.naam, "AD7606", w);
  for (const w of ["AD7606B", "AD7606BBSTZ", "AD7606C-16", "AD7606-4", "AD7606-6BSTZ", "AD7607", "AD76061"]) assert.equal(chip(w), null, w);
  const c = chip("AD7606");
  assert.match(c.tekst, /^[\x20-\x7e\n]*$/);
  const poorten = (n) => new RegExp(`^\\.subckt ${n} (.*)$`, "m").exec(c.tekst)[1].split(" ");
  assert.deepEqual(poorten("AD7606"), c.pinnen.map((p) => p.pin));
  assert.equal(new Set(c.pinnen.map((p) => p.nummer)).size, c.pinnen.length);
  assert.deepEqual(c.pinnen.filter((p) => p.nodig).map((p) => p.pin).sort(), ["avcc", "vdd", "vss"]);
  assert.deepEqual([...CHIPS.ADC7606.lees, ...CHIPS.ADC7606.uit, "vdd", "vss"], poorten("ADC7606"));
});

test("AD7606: acht kanalen tegelijk, met teken, DOUTA en DOUTB, BUSY en FRSTDATA", async () => {
  // Bereik 10 V: 1 LSB = 10/32768 V; een heel getal ligt midden in zijn code. V7 en V8 vallen buiten het bereik.
  const codes = [1, -1, 0, 21845, -21846, 12345, 32767, -32768], volt = [1, -1, 0, 21845, -21846, 12345, 36000, -36000].map((c) => (c * 10) / 32768);
  const t0 = 0.6;
  const regels = [...volt.map((x, i) => `Vi${i} i${i} 0 PWL(0 ${x} 0.21m ${x} 0.212m 3.3)`), // na de flank verandert alles
    klap("cv", 0, [0.2, 0.22]), klap("cs", 1, [t0 - 0.1]), klap("sck", 1, klokken(t0, 130)),
    ad("1", { cs: "cs", sclk: "sck", cva: "cv", cvb: "cv", rst: "0", range: "vd", ...Object.fromEntries(volt.map((_, i) => [`v${i + 1}`, `i${i}`])), douta: "a", doutb: "b", busy: "bz", frst: "fr" }),
    "Rl vd m 10k", "Rm m 0 10k", "Ra a m 100k", "Rb b m 100k", "Rf fr m 100k"];
  for (const [m, u] of await beide(regels, ["a", "b", "bz", "fr"], (t0 + 130 * S) / 1e3, AD)) {
    assert.ok(op(u, "bz", 0.19) < 0.1 && op(u, "bz", 0.25) > 3.2 && op(u, "bz", 0.4) < 0.1, `${m} BUSY`);
    for (const k of ["a", "b", "fr"]) assert.ok(Math.abs(op(u, k, 0.45) - 1.65) < 0.02, `${m} ${k} los`);
    assert.deepEqual(woorden(u, "a", t0, 8), codes, `${m} DOUTA`);
    assert.deepEqual(woorden(u, "b", t0, 8), [...codes.slice(4), ...codes.slice(0, 4)], `${m} DOUTB`);
    assert.ok(op(u, "a", t0 + 129 * S - 0.004) < 0.1, `${m} daarna nullen`);
    assert.deepEqual([0, 14, 15].map((k) => op(u, "fr", t0 + k * S - 0.004) > 1.65), [true, true, true], `${m} FRSTDATA hoog bij V1`);
    assert.ok(op(u, "fr", t0 + 15.45 * S) < 0.1 && op(u, "fr", t0 + 40 * S) < 0.1, `${m} FRSTDATA laag vanaf de zestiende neergaande flank`);
  }
});

test("AD7606: CS per kanaal, een afgebroken kanaal, lezen tijdens BUSY, A en B los, bereik 5 V en RESET", async () => {
  const lsb = 5 / 32768, F = 16 * S + 0.3; // een blok van 16 klokken met CS ervoor en erna
  // CONVST rust hoog. Meting 1: A op 0,3, B op 0,5 (V5 is dan al veranderd). Meting 2 op t2, met V1 anders.
  const lezen = (t, n = 16) => ({ cs: [t - 0.1, t + n * S + 0.1], sck: klokken(t, n), t });
  const b = [lezen(1), lezen(1 + F), lezen(1 + 2 * F, 5)], na = 1 + 2 * F + 5 * S + 0.3;
  b.push(lezen(na), lezen(na + F), lezen(na + 2 * F));
  const t2 = na + 3 * F, tijdens = lezen(t2 + 0.15, 0), t3 = t2 + 0.6;
  b.push(tijdens, lezen(t3)); const t4 = t3 + F, reset = [t4, t4 + 0.1];
  b.push(lezen(t4 + 0.4));
  const regels = [`V1 i1 0 PWL(0 ${1000 * lsb} ${t2 - 0.3}m ${1000 * lsb} ${t2 - 0.29}m ${-7 * lsb})`, `V2 i2 0 DC ${-2000 * lsb}`, `V3 i3 0 DC ${3000 * lsb}`, `V4 i4 0 DC ${-4000 * lsb}`, `V5 i5 0 PWL(0 0 0.35m 0 0.351m ${5000 * lsb})`,
    klap("cv", 1, [0.2, 0.3, t2 - 0.1, t2]), klap("cvb", 1, [0.2, 0.5, t2 - 0.1, t2]), klap("rst", 0, reset), klap("cs", 1, b.flatMap((x) => x.cs)), klap("sck", 1, b.flatMap((x) => x.sck)),
    ad("1", { cs: "cs", sclk: "sck", cva: "cv", cvb: "cvb", rst: "rst", range: "0", v1: "i1", v2: "i2", v3: "i3", v4: "i4", v5: "i5", v6: "0", v7: "0", v8: "0", douta: "a", busy: "bz" }), "Ra a 0 100k"];
  for (const [m, u] of await beide(regels, ["a", "bz"], (t4 + 0.4 + 16 * S + 0.2) / 1e3, AD)) {
    const w = (i) => woorden(u, "a", b[i].t, 1)[0];
    assert.ok(op(u, "bz", 0.45) < 0.1 && op(u, "bz", 0.56) > 3.2, `${m} BUSY pas na de tweede flank`);
    assert.deepEqual([w(0), w(1)], [1000, -2000], `${m} CS per kanaal`);
    assert.deepEqual([w(3), w(4), w(5)], [3000, -4000, 5000], `${m} V3 opnieuw na afbreken, B later vastgehouden`);
    assert.equal(w(7), -7, `${m} nieuwe meting begint weer bij V1`);
    assert.equal(w(8), 0, `${m} RESET wist de registers`);
  }
});

test("AD7606: tijdens BUSY leest hij de vorige meting", async () => {
  // BUSY duurt hier 0,1 ms: net genoeg om de hoogste bit te zien. V1 gaat van negatief (1) naar positief (0).
  const regels = ["V1 i1 0 PWL(0 -1 1m -1 1.001m 1)", klap("cv", 0, [0.2, 0.3, 1.5, 1.6]), klap("cs", 1, [1.45]),
    ad("1", { cs: "cs", sclk: "vd", cva: "cv", cvb: "cv", rst: "0", range: "vd", v1: "i1", douta: "a", busy: "bz" }), "Ra a 0 100k"];
  for (const [m, u] of await beide(regels, ["a", "bz"], 0.002, AD)) {
    assert.ok(op(u, "bz", 1.56) > 3.2 && op(u, "a", 1.56) > 3.2, `${m} tijdens BUSY nog de vorige`);
    assert.ok(op(u, "bz", 1.9) < 0.1 && op(u, "a", 1.9) < 0.1, `${m} daarna de nieuwe`);
  }
});
