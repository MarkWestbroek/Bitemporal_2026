// digitaleTellers.test.js — flipflops, registers en tellers (Schakeling 1.47.0).
// Elke gedragstest rekent dezelfde netlijst in ngspice (geheugenknopen) en in de live motor (gebeurtenis).
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/digitaleTellers.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor } from "./chipmodellen.js";
import { TELLERS_CATALOGUS } from "./digitaleTellers.js";
import { CHIPS } from "./simulatie/toestandsmodel/digitaal.js";

const chip = (waarde) => chipmodelVoor({ elementType: "ic", data: { waarde } });
const TYPEN = ["74HC74", "74HCT74", "74HC273", "74HCT273", "74HC374", "74HCT374", "74HC574", "74HC161", "74HCT161", "74HC163", "74HCT163", "74HC393", "74HCT393", "CD4020", "74HC4020", "CD4024", "74HCT4024", "CD4040", "74HC4040", "74HCT4040"];
const xRegel = (naam, waarde, aan) => {
  const c = chip(waarde);
  for (const p of Object.keys(aan)) assert.ok(c.pinnen.some((x) => x.pin === p), `${waarde} kent geen pin ${p}`);
  return `X${naam} ${c.pinnen.map((x) => aan[x.pin] ?? `nc_${naam}_${x.pin}`).join(" ")} ${c.naam}`;
};
const modellen = (...typen) => {
  const uit = new Map(); // elk subcircuit één keer: 374 en 574 delen hun kern
  for (const w of typen) for (const s of chip(w).tekst.match(/^\.subckt [\s\S]*?^\.ends \S+$/gm)) uit.set(/^\.subckt (\S+)/.exec(s)[1], s);
  return [...uit.values()];
};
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
const bits = (u, ks, ms) => { const i = u.tijd.findIndex((x) => x >= ms / 1e3); return ks.map((k) => (u[k][i] > 2.5 ? 1 : 0)).join(""); };
const trapje = (naam, punten) => `V${naam} ${naam} 0 PWL(${punten.flatMap(([t, v], i) => (i ? [`${t}m ${punten[i - 1][1]}`, `${t + 0.001}m ${v}`] : [`0 ${v}`])).join(" ")})`;
const V5 = "Vv v 0 DC 5";
const KLOK = "Vclk clk 0 PULSE(0 5 1m 1u 1u 0.5m 1m)"; // op bij 1, 2, 3 ms …; neer een halve later
const getal = (n, b) => Array.from({ length: b }, (_, i) => (n >> i) & 1).join("");
const q = (p, n) => Array.from({ length: n }, (_, i) => `${p}${i}`);
const aanQ = (p, n) => Object.fromEntries(q("q", n).map((x, i) => [x, `${p}${i}`]));

test("de catalogus herkent de typen, en geen naam die er op lijkt", () => {
  const naam = (w) => chip(w)?.naam ?? null;
  for (const [w, n] of [["SN74HC74N", "HC74"], ["74HCT161", "HCT161"], ["CD4040BE", "CD4040"], ["HEF4024BP", "CD4024"], ["CD74HC4040E", "HC4040"], ["74HC574", "HC574"], ["4013", "CD4013"], ["4017", "CNT4017"]]) assert.equal(naam(w), n, w);
  for (const w of ["74LS74", "74HC740", "7474", "CD40400", "74HC1610", "74HC4060", "1N4024"]) assert.equal(naam(w), null, w);
  assert.equal(new Set(TELLERS_CATALOGUS.map((c) => c.id)).size, TELLERS_CATALOGUS.length);
});

test("elk model: ASCII, pinnen in de volgorde van zijn poorten, en een live chip met dezelfde pinnen als zijn kern", () => {
  for (const w of TYPEN) {
    const c = chip(w);
    assert.match(c.tekst, /^[\x20-\x7e\n]*$/, w);
    const poorten = (naam) => new RegExp(`^\\.subckt ${naam} (.*)$`, "m").exec(c.tekst)[1].split(" ");
    assert.deepEqual(poorten(c.naam), c.pinnen.map((p) => p.pin), w);
    assert.equal(new Set(c.pinnen.map((p) => p.nummer)).size, c.pinnen.length, w);
    const kern = /^\.subckt (\S+)/m.exec(c.tekst)[1];
    assert.ok(CHIPS[kern], `${w}: ${kern}`);
    assert.deepEqual([...CHIPS[kern].lees, ...CHIPS[kern].uit, "vdd", "vss"], poorten(kern), w);
  }
});

test("74HC74: D op de opgaande flank, CLR en PRE meteen, en als tweedeler", async () => {
  const regels = [...modellen("74HC74"), V5, KLOK, trapje("d", [[0, 5], [1.6, 0], [2.6, 5]]), trapje("clr", [[0, 5], [3.6, 0], [3.8, 5], [4.75, 0], [4.9, 5]]), trapje("pre", [[0, 5], [4.6, 0], [4.9, 5]]),
    xRegel("1", "74HC74", { clk1: "clk", d1: "d", clr1: "clr", pre1: "pre", q1: "q", qn1: "n", clk2: "clk", d2: "n2", clr2: "v", pre2: "v", q2: "q2", qn2: "n2", vdd: "v", vss: "0" })];
  for (const [m, u] of await beide(regels, ["q", "n", "q2"], 0.0068)) {
    const stand = (ms) => bits(u, ["q", "n"], ms);
    assert.equal(stand(0.9), "01", `${m} begin`);
    assert.equal(stand(1.4), "10", `${m} neemt 1 over`);
    assert.equal(stand(1.9), "10", `${m} D verandert, Q niet`);
    assert.equal(stand(2.4), "01", `${m} neemt 0 over`);
    assert.equal(stand(3.4), "10", `${m} weer 1`);
    assert.equal(stand(3.75), "01", `${m} CLR`);
    assert.equal(stand(4.4), "10", `${m} volgende flank`);
    assert.equal(stand(4.87), "11", `${m} CLR en PRE samen laag: beide hoog`);
    assert.equal([1.4, 2.4, 3.4, 4.4, 5.4, 6.4].map((ms) => bits(u, ["q2"], ms)).join(""), "101010", `${m} tweedeler`);
  }
});

test("registers: 273 wist met CLR, 374 en 574 gaan los met OE, HCT leest 3,3 V", async () => {
  const D = [1, 0, 1, 1, 0, 0, 1, 0], woord = D.join(""), d = Object.fromEntries(D.map((b, i) => [`d${i}`, b ? "h" : "0"]));
  const regels = [...modellen("74HCT273", "74HC374", "74HCT574"), V5, "Vh h 0 DC 3.3", KLOK, trapje("clr", [[0, 5], [1.7, 0]]), trapje("oe", [[0, 0], [1.7, 5]]),
    xRegel("1", "74HCT273", { clk: "clk", clr: "clr", ...d, ...aanQ("a", 8), vdd: "v", vss: "0" }),
    xRegel("2", "74HC374", { clk: "clk", oe: "oe", ...d, ...aanQ("b", 8), vdd: "v", vss: "0" }),
    xRegel("3", "74HCT574", { clk: "clk", oe: "0", ...d, ...aanQ("c", 8), vdd: "v", vss: "0" }), ...q("b", 8).map((k) => `R${k} ${k} v 10k`)];
  for (const [m, u] of await beide(regels, [...q("a", 8), ...q("b", 8), ...q("c", 8)], 0.0024)) {
    for (const p of ["a", "b", "c"]) {
      assert.equal(bits(u, q(p, 8), 0.9), "00000000", `${m} ${p} voor de klok`);
      assert.equal(bits(u, q(p, 8), 1.4), woord, `${m} ${p} overgenomen`);
    }
    assert.equal(bits(u, q("a", 8), 1.9), "00000000", `${m} 273 gewist`);
    assert.equal(bits(u, q("b", 8), 1.9), "11111111", `${m} 374 los`);
    assert.equal(bits(u, q("c", 8), 1.9), woord, `${m} 574 houdt vast`);
  }
});

test("74HC161 en 74HCT163: laden, tellen, TC, stilstaan, en de reset meteen of op de klok", async () => {
  const p = { clk: "clk", mr: "mr", pe: "pe", cep: "cep", cet: "v", d0: "0", d1: "v", d2: "v", d3: "v", vdd: "v", vss: "0" };
  const regels = [...modellen("74HC161", "74HCT163"), V5, KLOK, trapje("pe", [[0, 0], [1.7, 5]]), trapje("cep", [[0, 5], [4.7, 0], [5.7, 5]]), trapje("mr", [[0, 5], [6.7, 0]]),
    xRegel("1", "74HC161", { ...p, ...aanQ("a", 4), tc: "ta" }), xRegel("2", "74HCT163", { ...p, ...aanQ("b", 4), tc: "tb" })];
  for (const [m, u] of await beide(regels, [...q("a", 4), "ta", ...q("b", 4), "tb"], 0.0076)) for (const z of ["a", "b"]) {
    const stand = (ms) => bits(u, [...q(z, 4), `t${z}`], ms), wil = (n) => getal(n, 4) + (n === 15 ? 1 : 0);
    for (const [ms, n] of [[0.9, 0], [1.4, 14], [2.4, 15], [3.4, 0], [4.4, 1], [5.4, 1], [6.4, 2]]) assert.equal(stand(ms), wil(n), `${m} ${z} op ${ms} ms`);
    assert.equal(stand(6.95), wil(z === "a" ? 0 : 2), `${m} ${z}: reset ${z === "a" ? "meteen" : "wacht op de klok"}`);
    assert.equal(stand(7.4), wil(0), `${m} ${z} gewist`);
  }
});

test("binaire tellers: 393, 4024, 4040 en 4020 tellen op de neergaande flank, met reset", async () => {
  // 2,5 kHz: 40 klokken in 16 ms; de reset van de 393 na klok 20.
  const lang = [["CD4024", 7, "c"], ["CD4040", 12, "d"], ["74HCT4040", 12, "e"]];
  const Q20 = [0, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
  const regels = [...modellen("74HC393", "CD4020", ...lang.map((x) => x[0])), V5, "Vclk clk 0 PULSE(0 5 0.2m 1u 1u 0.2m 0.4m)", trapje("rst", [[0, 0], [8.25, 5], [8.35, 0]]),
    xRegel("1", "74HC393", { clka: "clk", rsta: "rst", ...Object.fromEntries(q("qa", 4).map((x, i) => [x, `a${i}`])), clkb: "a3", rstb: "0", ...Object.fromEntries(q("qb", 4).map((x, i) => [x, `b${i}`])), vdd: "v", vss: "0" }),
    ...lang.map(([w, n, p], i) => xRegel(`l${i}`, w, { clk: "clk", rst: "0", ...aanQ(p, n), vdd: "v", vss: "0" })),
    xRegel("f", "CD4020", { clk: "clk", rst: "0", ...Object.fromEntries(Q20.map((i) => [`q${i}`, `f${i}`])), vdd: "v", vss: "0" })];
  const knopen = [...q("a", 4), ...q("b", 4), ...lang.flatMap(([, n, p]) => q(p, n)), ...Q20.map((i) => `f${i}`)];
  for (const [m, u] of await beide(regels, knopen, 0.0165)) for (let k = 0; k <= 40; k++) {
    const ms = 0.38 + 0.4 * k; // k neergaande flanken geweest
    for (const [w, n, p] of lang) assert.equal(bits(u, q(p, n), ms), getal(k, n), `${m} ${w} na ${k}`);
    assert.equal(bits(u, Q20.map((i) => `f${i}`), ms), Q20.map((i) => (k >> i) & 1).join(""), `${m} 4020 na ${k}`);
    // De tweede helft telt de overloop van de eerste; de reset op stand 4 laat a3 laag.
    const a = k < 20 ? k % 16 : (k - 20) % 16, b = k < 16 ? 0 : k < 36 ? 1 : 2;
    if (k !== 20) assert.equal(bits(u, [...q("a", 4), ...q("b", 4)], ms), getal(a, 4) + getal(b, 4), `${m} 393 na ${k}`);
  }
});
