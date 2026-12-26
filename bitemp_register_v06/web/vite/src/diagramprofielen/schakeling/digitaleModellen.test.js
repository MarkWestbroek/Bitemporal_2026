// digitaleModellen.test.js — 74-serie, ULN2803, optocouplers en ADG408/409 (Schakeling 1.44.0).
// Elke gedragstest rekent dezelfde netlijst in ngspice en in de live motor.
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/digitaleModellen.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor, pootjesBijPinnen } from "./chipmodellen.js";
import { DIGITALE_CATALOGUS } from "./digitaleModellen.js";
import { CHIPS } from "./simulatie/toestandsmodel/digitaal.js";

const chip = (waarde, elementType = "ic") => chipmodelVoor({ elementType, data: { waarde } });
const VOORBEELDEN = ["74HC14", "74HCT14", "CD40106", "74LVC1G17", "74AHC1G125", "74HCT541", "74LVC245", "74HC138", "74HC238", "74HC154", "74HC595", "74HCT595", "74HC165", "74HCT165", "ULN2803A", "6N138", "H11L1", "ADG408", "ADG409"];

/** De X-regel van een chip: `aan` noemt de knoop per pin; de rest krijgt een eigen losse knoop. */
const xRegel = (naam, waarde, aan) => {
  const c = chip(waarde);
  for (const p of Object.keys(aan)) assert.ok(c.pinnen.some((x) => x.pin === p), `${waarde} kent geen pin ${p}`);
  // De poorten van het model staan in dezelfde volgorde als `pinnen`.
  return `X${naam} ${c.pinnen.map((x) => aan[x.pin] ?? `nc_${naam}_${x.pin}`).join(" ")} ${c.naam}`.toLowerCase().replace(c.naam.toLowerCase(), c.naam);
};
const RUST = 0.0002;

async function beide(regels, knopen, duur) {
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const net = ["proef", ...regels, `.tran 2e-6 ${duur} 0 2e-6`, ".end", ""].join("\n");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net);
  const r = await sim.runSim();
  const ng = { t: r.data.find((d) => d.name === "time").values };
  for (const k of knopen) ng[k] = r.data.find((d) => d.name.toLowerCase() === `v(${k})`).values;
  const kern = maakLive(net, { knopen, stap: 1 / 48000 });
  const n = Math.round(duur * 48000), u = kern.verder(n);
  const live = { t: Array.from({ length: n }, (_, i) => (i + 1) / 48000) };
  for (const k of knopen) live[k] = u[`v(${k})`];
  assert.equal(kern.teller().nietGeconvergeerd, 0, "live: elk monster een oplossing");
  return [["ngspice", ng], ["live", live]];
}
const op = (u, k, t) => u[k][u.t.findIndex((x) => x >= t)];
const bijna = (a, b, marge, wat) => assert.ok(Math.abs(a - b) <= marge, `${wat}: ${a}, verwacht ${b} ± ${marge}`);
const bits = (u, ks, t) => ks.map((k) => (op(u, k, t) > 2.5 ? 1 : 0)).join("");
/** Een bron die op de tijden `t` (ms) naar de waarde gaat, met flanken van 1 µs. */
const trapje = (naam, punten) => `V${naam} ${naam} 0 PWL(${punten.flatMap(([t, v], i) => (i ? [`${t}m ${punten[i - 1][1]}`, `${t + 0.001}m ${v}`] : [`0 ${v}`])).join(" ")})`;
const V5 = "Vv v 0 DC 5";

test("de catalogus herkent de typen en families, en geen naam die er op lijkt", () => {
  const naam = (w) => chip(w)?.naam ?? null;
  assert.equal(naam("SN74HC595N"), "HC595");
  assert.equal(naam("74AHCT595"), "HCT595");
  assert.equal(naam("74HC14"), "HC14");
  assert.equal(naam("CD40106BE"), "HC14");
  assert.equal(naam("SN74LVC1G125DBVR"), "HC1G125");
  assert.equal(naam("74LVC245"), "HC245");
  assert.equal(naam("6N138"), "OPTO6N138");
  for (const w of ["74HC1454", "74HC5950", "74LS14", "74HC141", "74HC4016", "ULN2003A", "H11L10", "ADG4080", "74LVC1G140"]) assert.equal(naam(w), null, w);
});

test("elk model: ASCII, en de pinnen in de volgorde van zijn poorten", () => {
  for (const w of VOORBEELDEN) {
    const c = chip(w);
    assert.match(c.tekst, /^[\x20-\x7e\n]*$/, w);
    const kop = new RegExp(`^\\.subckt ${c.naam} (.*)$`, "m").exec(c.tekst);
    assert.deepEqual(kop[1].split(" "), c.pinnen.map((p) => p.pin), w);
  }
  // De id's zijn uniek: twee ingangen met dezelfde id zouden elkaar in de kaart verbergen.
  assert.equal(new Set(DIGITALE_CATALOGUS.map((c) => c.id)).size, DIGITALE_CATALOGUS.length);
});

test("een losse poort: pootjes op naam, en zonder naam op nummer", () => {
  const kies = (namen) => {
    const pootjes = Object.entries(namen).map(([nummer, naam]) => ({ naam, data: { nummer } }));
    return Object.fromEntries([...pootjesBijPinnen(chip("74AHC1G125").pinnen, pootjes)].map(([pin, p]) => [pin, p.data.nummer]));
  };
  const goed = { a: "2", y: "4", oe: "1", vdd: "5", vss: "3" };
  assert.deepEqual(kies({ 1: "1", 2: "2", 3: "GND", 4: "4", 5: "VCC" }), goed);
  assert.deepEqual(kies({ 1: "~{OE}", 2: "A", 3: "GND", 4: "Y", 5: "VCC" }), goed);
});

test("74HC14: een oscillator met R en C loopt op ongeveer 1/(0,8·R·C)", async () => {
  const f0 = 1 / (0.811 * 10e3 * 100e-9); // drempels op 0,4 en 0,6 × VDD
  for (const [m, u] of await beide([chip("74HC14").tekst, V5, "R1 y a 10k", "C1 a 0 100n", xRegel("1", "74HC14", { a1: "a", y1: "y", a2: "y", y2: "z", vdd: "v", vss: "0" })], ["y", "z"], 0.02)) {
    const t = u.t.filter((x, i) => i && x > 0.003 && u.y[i - 1] < 2.5 && u.y[i] >= 2.5);
    bijna((t.length - 1) / (t.at(-1) - t[0]), f0, 0.03 * f0, `${m} toon`);
    for (const x of [0.0101, 0.0133, 0.0177]) assert.notEqual(op(u, "y", x) > 2.5, op(u, "z", x) > 2.5, `${m}: de tweede poort keert om`);
  }
});

test("74HC595: schuiven, overnemen op RCLK, OE maakt los, SRCLR wist het schuiven maar niet de uitgang", async () => {
  // Acht bits 1011 0010, eerste bit eindigt in QH. Klok 1 kHz vanaf 1 ms.
  const data = [1, 0, 1, 1, 0, 0, 1, 0];
  const Q = ["qa", "qb", "qc", "qd", "qe", "qf", "qg", "qh"];
  const regels = [
    chip("74HC595").tekst, V5,
    trapje("ser", [[0, 0], ...data.map((b, i) => [0.5 + i, b * 5]), [8.5, 0]]),
    trapje("clk", [[0, 0], ...data.flatMap((_, i) => [[1 + i, 5], [1.5 + i, 0]])]),
    trapje("rclk", [[0, 0], [9.5, 5], [10, 0], [13, 5]]), trapje("clr", [[0, 5], [11, 0], [11.5, 5]]), trapje("oe", [[0, 0], [12, 5], [12.5, 0]]),
    xRegel("1", "74HC595", { ser: "ser", srclk: "clk", rclk: "rclk", srclr: "clr", oe: "oe", ...Object.fromEntries(Q.map((q) => [q, q])), qhs: "door", vdd: "v", vss: "0" }),
    // Naar 2 V getrokken: een losse uitgang is te zien.
    ...Q.map((q) => `R${q} ${q} w 10k`), "Vw w 0 DC 2",
  ];
  const goed = [...data].reverse().join("");
  for (const [m, u] of await beide(regels, [...Q, "door"], 0.0145)) {
    assert.equal(bits(u, Q, 0.009), "00000000", `${m}: nog niet overgenomen`);
    assert.equal(bits(u, ["door"], 0.0088), "1", `${m}: de eerste bit staat bij de doorgifte`);
    assert.equal(bits(u, Q, 0.0099), goed, `${m}: overgenomen`);
    assert.equal(bits(u, Q, 0.0119), goed, `${m}: SRCLR raakt de uitgang niet`);
    for (const q of Q) bijna(op(u, q, 0.0124), 2, 0.01, `${m} ${q} los`);
    assert.equal(bits(u, Q, 0.0129), goed, `${m}: weer aan`);
    assert.equal(bits(u, Q, 0.014), "00000000", `${m}: gewist en overgenomen`);
  }
});

test("twee 74HCT595 achter elkaar op 3,3 V-signalen, met SRCLK en RCLK samen: de uitgang loopt één klok achter", async () => {
  const Q = ["qa", "qb", "qc", "qd", "qe", "qf", "qg", "qh"];
  const aan = (ser, p, door) => ({ ser, srclk: "clk", rclk: "clk", srclr: "v", oe: "0", ...Object.fromEntries(Q.map((q) => [q, p + q])), qhs: door, vdd: "v", vss: "0" });
  // Eén puls, tien klokken: hij staat in trap 10 van het schuiven, en in trap 9 aan de uitgang.
  const regels = [chip("74HCT595").tekst, V5, trapje("ser", [[0, 3.3], [1.5, 0]]), "Vclk clk 0 PULSE(0 3.3 1m 1u 1u 0.5m 1m)", xRegel("1", "74HCT595", aan("ser", "a", "d1")), xRegel("2", "74HCT595", aan("d1", "b", "d2"))];
  const alle = [...Q.map((q) => `a${q}`), ...Q.map((q) => `b${q}`)];
  for (const [m, u] of await beide(regels, alle, 0.011)) assert.equal(bits(u, alle, 0.0107), "0000000010000000", m);
});

test("74HC165: PL laadt meteen, daarna komt D7 het eerst; CE houdt de klok tegen", async () => {
  const D = [1, 0, 0, 1, 1, 0, 1, 0];
  const regels = [chip("74HC165").tekst, V5, trapje("pl", [[0, 0], [0.5, 5]]), trapje("ce", [[0, 0], [4.2, 5], [6.2, 0]]), "Vclk clk 0 PULSE(0 5 1m 1u 1u 0.5m 1m)",
    xRegel("1", "74HC165", { pl: "pl", cp: "clk", ce: "ce", ds: "v", ...Object.fromEntries(D.map((b, i) => [`d${i}`, b ? "v" : "0"])), q7: "q", q7n: "qn", vdd: "v", vss: "0" })];
  for (const [m, u] of await beide(regels, ["q", "qn"], 0.0125)) {
    // CE gaat om terwijl de klok hoog is: CE en klok lopen samen door een OF, dus anders telt CE als flank.
    // Vóór klok 1: D7. Klok 1 t/m 4, dan twee klokken stil, dan verder; daarna DS (hoog).
    const op1 = [0.8, 1.8, 2.8, 3.8, 4.6, 5.8, 6.6, 7.8, 8.8, 9.8, 10.8, 11.8].map((t) => bits(u, ["q"], t / 1e3)).join("");
    const omgekeerd = [...D].reverse();
    assert.equal(op1, [omgekeerd[0], omgekeerd[1], omgekeerd[2], omgekeerd[3], omgekeerd[4], omgekeerd[4], omgekeerd[4], omgekeerd[5], omgekeerd[6], omgekeerd[7], 1, 1].join(""), m);
    assert.notEqual(bits(u, ["q"], 0.0038), bits(u, ["qn"], 0.0038), `${m} Q en Q niet`);
  }
});

test("decoders en buffers: 238, 154, 541, 245 en 1G125", async () => {
  const y8 = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => `y${n}`), y16 = Array.from({ length: 16 }, (_, n) => `z${n}`);
  const regels = [
    ...["74HC238", "74HC154", "74HCT541", "74LVC245", "74LVC1G125"].map((w) => chip(w).tekst), V5, "V3 h 0 DC 3.3", trapje("s", [[0, 0], [1, 5]]),
    xRegel("1", "74HC238", { a0: "v", a1: "0", a2: "v", e1: "0", e2: "s", e3: "v", ...Object.fromEntries(y8.map((y) => [y, y])), vdd: "v", vss: "0" }),
    xRegel("2", "74HC154", { a0: "v", a1: "s", a2: "0", a3: "v", e0: "0", e1: "0", ...Object.fromEntries(y16.map((z, n) => [`y${n}`, z])), vdd: "v", vss: "0" }),
    // HCT op 5 V met een signaal van 1,8 V: hoog, want de drempel ligt op 1,4 V.
    "V18 k 0 DC 1.8", xRegel("3", "74HCT541", { a0: "k", a1: "0", y0: "ba", y1: "bb", oe1: "0", oe2: "s", vdd: "v", vss: "0" }), "Rb ba 0 100k",
    // De 245 op 3,3 V: eerst van B naar A, dan van A naar B.
    "Rp pa h 10k", "Rq pb 0 10k", trapje("oe", [[0, 5], [0.5, 0]]), xRegel("4", "74LVC245", { a0: "pa", b0: "pb", dir: "s", oe: "oe", vdd: "h", vss: "0" }),
    xRegel("5", "74LVC1G125", { a: "v", oe: "s", y: "tr", vdd: "h", vss: "0" }), "Rt tr 0 10k",
  ];
  for (const [m, u] of await beide(regels, [...y8, ...y16, "ba", "bb", "pa", "pb", "tr"], 0.002)) {
    const voor = 0.0009, na = 0.0019, zestien = (n) => y16.map((_, i) => (i === n ? 0 : 1)).join("");
    assert.equal(bits(u, y8, voor), "00000100", `${m} 238 stand 5`);
    assert.equal(bits(u, y8, na), "00000000", `${m} 238 uit`);
    assert.equal(bits(u, y16, voor), zestien(9), `${m} 154 stand 9`);
    assert.equal(bits(u, y16, na), zestien(11), `${m} 154 stand 11`);
    bijna(op(u, "ba", voor), 5, 0.01, `${m} 541 niveau`);
    bijna(op(u, "bb", voor), 0, 0.01, `${m} 541 laag`);
    bijna(op(u, "ba", na), 0, 0.01, `${m} 541 los`);
    bijna(op(u, "pa", RUST), 3.3, 0.01, `${m} 245 los`);
    bijna(op(u, "pa", voor), 0, 0.03, `${m} 245 B naar A`);
    bijna(op(u, "pb", na), 3.3, 0.03, `${m} 245 A naar B`);
    bijna(op(u, "tr", voor), 3.3, 0.03, `${m} 1G125 aan`);
    bijna(op(u, "tr", na), 0, 0.01, `${m} 1G125 los`);
  }
});

test("ULN2803A, optocouplers en ADG408/409", async () => {
  const regels = [
    ...["ULN2803A", "6N138", "H11L1", "ADG408", "ADG409"].map((w) => chip(w).tekst), V5, "Vp p 0 DC 12", "Vm m 0 DC -12", trapje("s", [[0, 0], [1, 5]]),
    "Ru p uo 110", xRegel("1", "ULN2803A", { i1: "s", o1: "uo", com: "p", vss: "0" }),
    "Ra s la 680", "Rx v ox 1k", xRegel("2", "6N138", { a: "la", k: "0", vo: "ox", vdd: "v", vss: "0" }),
    "Rc s lb 1.2k", "Ry v oy 1k", xRegel("3", "H11L1", { a: "lb", k: "0", vo: "oy", vdd: "v", vss: "0" }),
    // Een langzaam oplopende ledstroom: de H11L1 klapt om tussen 1,2 mA (op) en 0,9 mA (neer).
    "I1 0 lc PWL(0 0 1m 2m 2m 0)", "Rz v oz 1k", xRegel("6", "H11L1", { a: "lc", k: "0", vo: "oz", vdd: "v", vss: "0" }),
    "Va sa 0 DC -3", "Vb sb 0 DC 4",
    xRegel("4", "ADG408", { a0: "s", a1: "0", a2: "v", en: "v", s5: "sa", s6: "sb", d: "md", vp: "p", vm: "m", vss: "0" }), "Rmd md 0 10k",
    xRegel("5", "ADG409", { a0: "v", a1: "0", en: "s", s2a: "sa", s2b: "sb", da: "da", db: "db", vp: "p", vm: "m", vss: "0" }), "Rda da 0 10k", "Rdb db 0 10k",
  ];
  for (const [m, u] of await beide(regels, ["uo", "ox", "oy", "oz", "md", "da", "db"], 0.002)) {
    const voor = (k) => op(u, k, 0.0009), na = (k) => op(u, k, 0.0019);
    bijna(voor("uo"), 12, 0.01, `${m} ULN uit`);
    bijna(na("uo"), 0.9, 0.05, `${m} ULN bij 100 mA`);
    bijna(voor("ox"), 5, 0.01, `${m} 6N138 uit`);
    bijna(na("ox"), 0.1, 0.05, `${m} 6N138 aan`);
    bijna(voor("oy"), 5, 0.01, `${m} H11L1 uit`);
    bijna(na("oy"), 0.06, 0.03, `${m} H11L1 aan`);
    const laag = u.t.filter((_, i) => u.oz[i] < 2.5);
    bijna(laag[0] * 1e3, 0.6, 0.04, `${m} H11L1 klapt om bij 1,2 mA`);
    bijna(laag.at(-1) * 1e3, 1.55, 0.04, `${m} H11L1 klapt terug bij 0,9 mA`);
    bijna(voor("md"), -3, 0.02, `${m} ADG408 kanaal 5`);
    bijna(na("md"), 4, 0.03, `${m} ADG408 kanaal 6`);
    bijna(voor("da"), 0, 0.01, `${m} ADG409 uit`);
    bijna(na("da"), -3, 0.02, `${m} ADG409 A`);
    bijna(na("db"), 4, 0.03, `${m} ADG409 B`);
  }
});

test("live rekent de schuifregisters als gebeurtenis, met dezelfde pinnen als hun subcircuit", () => {
  for (const [w, kern] of [["74HC595", "SR595"], ["74HCT595", "SR595T"], ["74HC165", "SR165"], ["74HCT165", "SR165T"]]) {
    const poorten = new RegExp(`^\\.subckt ${kern} (.*)$`, "m").exec(chip(w).tekst)[1].split(" ");
    assert.deepEqual([...CHIPS[kern].lees, ...CHIPS[kern].uit, "vdd", "vss"], poorten, w);
  }
});

test("stroomgrens: een ULN2803A en een 6N138 met weinig sturing halen een zware last niet omlaag (1.47.0)", async () => {
  const regels = [chip("ULN2803A").tekst, chip("6N138").tekst, V5, "Vp p 0 DC 12", trapje("s", [[0, 0], [1, 2.05]]), trapje("g", [[0, 0], [1, 5]]),
    // 2,05 V aan de ingang: grens 0,7/5,4 = 130 mA. Eén last wil 200 mA (blijft hangen), de ander 50 mA (gaat door).
    "Ra p zwaar 56", "Rb p licht 220", xRegel("1", "ULN2803A", { i1: "s", i2: "s", i3: "g", o1: "zwaar", o2: "licht", o3: "spoel", com: "p", vss: "0" }),
    "L1 p spoel2 50m", "R1 spoel2 spoel 240",
    // Een tweede spoel met een eigen vrijloopdiode, op een chip waarvan COM los is.
    "L2 p sp3 50m", "R2 sp3 los 240", "Dx los p DX", ".model DX D(is=1e-14)", xRegel("3", "ULN2803A", { i1: "g", o1: "los", vss: "0" }),
    // 0,5 mA door de led: grens 8 mA; 330 ohm naar 5 V wil er 15.
    "I1 0 led PWL(0 0 1m 0 1.001m 0.5m)", "Rc v ox 330", xRegel("2", "6N138", { a: "led", k: "0", vo: "ox", vdd: "v", vss: "0" })];
  for (const [m, u] of await beide(regels, ["zwaar", "licht", "spoel", "los", "ox"], 0.004)) {
    bijna(op(u, "zwaar", 0.0009), 12, 0.01, `${m} uit`);
    bijna(op(u, "zwaar", 0.0038), 12 - 56 * (0.7 / 5.4), 0.05, `${m} zware last op de grens`);
    bijna(op(u, "licht", 0.0038), 0.72 + 1.7 * 0.051, 0.03, `${m} lichte last helemaal aan`);
    for (const k of ["spoel", "los"]) bijna(op(u, k, 0.0038), 0.8, 0.05, `${m} ${k}`);
    bijna(op(u, "ox", 0.0038), 5 - 330 * 0.008, 0.05, `${m} 6N138 op de grens`);
  }
});

// ── Decoders als chip (1.67.0) ──────────────────────────────────────────────────────────────
const DECODERS = [["138", 3, true], ["238", 3, false], ["154", 4, true]];

test("decoders als chip: elke stand en elke blokkade, live gelijk aan het subcircuit, ook met HCT op 3,3 V", async () => {
  const { maakKern } = await import("./simulatie/toestandsmodel/schrijfJs.js");
  const { leidAf } = await import("./simulatie/toestandsmodel/afleiden.js");
  for (const [nr, n, laag] of DECODERS) for (const familie of ["HC", "HCT"]) {
    const D = chip(`74${familie}${nr}`), kern = `DEC${nr}${familie === "HCT" ? "T" : ""}`, hoog = familie === "HCT" ? 3.3 : 5;
    const poorten = new RegExp(`^\\.subckt ${kern} (.*)$`, "m").exec(D.tekst)[1].split(" ");
    assert.deepEqual([...CHIPS[kern].lees, ...CHIPS[kern].uit, "vdd", "vss"], poorten, kern);
    const ys = CHIPS[kern].uit, toe = CHIPS[kern].lees.slice(n, -2), rust = Object.fromEntries(toe.map((e) => [e, e === "e3" ? 1 : 0]));
    // Alle adressen met de decoder aan, en daarna elke blokkade apart op adres 1.
    const standen = [...Array.from({ length: 2 ** n }, (_, a) => ({ a, e: rust })), ...toe.map((x) => ({ a: 1, e: { ...rust, [x]: 1 - rust[x] } }))];
    for (const { a, e } of standen) {
      const vrij = toe.every((x) => e[x] === rust[x]), wil = ys.map((_, k) => (vrij && k === a ? !laag : laag) ? 5 : 0);
      const aan = { ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`a${i}`, (a >> i) & 1 ? "h" : "0"])), ...Object.fromEntries(toe.map((x) => [x, e[x] ? "h" : "0"])), ...Object.fromEntries(ys.map((q) => [q, q])), vdd: "v", vss: "0" };
      const net = ["proef", D.tekst, "Vv v 0 DC 5", `Vh h 0 DC ${hoog}`, `X1 ${D.pinnen.map((q) => aan[q.pin]).join(" ")} ${D.naam}`, ...ys.map((q) => `R_${q} ${q} 0 1Meg`), ".end", ""].join("\n");
      for (const digitaal of [true, false]) {
        const k = maakKern(leidAf(net, { fs: 48000, uitgangen: ys, digitaal }));
        assert.ok(k.werkpunt());
        const rij = ys.map(() => new Float64Array(2));
        k.blok(2, rij);
        rij.forEach((r, i) => r.forEach((v, m) => assert.ok(Math.abs(v - wil[i]) < 0.01, `${kern} ${digitaal ? "chip" : "subcircuit"} adres ${a} ${JSON.stringify(e)} ${ys[i]} monster ${m}: ${v}`)));
      }
    }
  }
});

test("een teller achter een decoder tikt niet bij het aanzetten, en telt daarna wel", async () => {
  const { maakLive } = await import("./simulatie/live.js");
  const T = chip("CD4017");
  for (const [w, e1] of [["74HC138", "v"], ["74HC238", "0"]]) {
    // Y0 staat bij het aanzetten hoog; na 1 ms gaat hij laag en na 2 ms weer hoog: dat is de eerste flank.
    const D = chip(w), klok = `Ve e 0 PWL(0 ${e1 === "v" ? 5 : 0} 1m ${e1 === "v" ? 5 : 0} 1.01m ${e1 === "v" ? 0 : 5} 2m ${e1 === "v" ? 0 : 5} 2.01m ${e1 === "v" ? 5 : 0})`;
    const l = maakLive(["proef", D.tekst, T.tekst, "Vv v 0 DC 5", klok,
      `X1 ${D.pinnen.map((p) => ({ a0: "0", a1: "0", a2: "0", e1: "e", e2: "0", e3: "v", vdd: "v", vss: "0" })[p.pin] ?? p.pin).join(" ")} ${D.naam}`,
      `X2 ${T.pinnen.map((p) => ({ clk: "y0", cken: "0", rst: "0", vdd: "v", vss: "0" })[p.pin] ?? `t_${p.pin}`).join(" ")} ${T.naam}`, ".end", ""].join("\n"), { knopen: ["y0", "t_q0", "t_q1"], stap: 1 / 48000 });
    const voor = l.verder(40), na = l.verder(80);
    assert.ok(voor["v(y0)"].every((v) => v > 4.9), `${w}: Y0 is vanaf het eerste monster hoog`);
    assert.ok(voor["v(t_q0)"].at(-1) > 4.9 && voor["v(t_q1)"].at(-1) < 0.1, `${w}: nog niet geteld`);
    assert.ok(na["v(t_q1)"].at(-1) > 4.9, `${w}: een keer geteld`);
  }
});

// ── De 595 met OE vast aan VSS (1.68.0) ─────────────────────────────────────────────────────
const Q595 = ["qa", "qb", "qc", "qd", "qe", "qf", "qg", "qh"];

test("595 met OE aan VSS: schuiven, overnemen, wissen en doorgeven, live en in ngspice, HC en HCT op 3,3 V", async () => {
  const data = [1, 0, 1, 1, 0, 0, 1, 0], goed = [...data].reverse().join("");
  for (const [w, hoog] of [["74HC595", 5], ["74HCT595", 3.3]]) {
    const c = chip(w), v = c.samen.maak(), kern = w === "74HC595" ? "SR595AAN" : "SR595AANT";
    assert.deepEqual(v.pinnen, c.pinnen, "dezelfde pinnen in dezelfde volgorde");
    const poorten = new RegExp(`^\\.subckt ${kern} (.*)$`, "m").exec(v.tekst)[1].split(" ");
    assert.deepEqual([...CHIPS[kern].lees, ...CHIPS[kern].uit, "vdd", "vss"], poorten, kern);
    const x = (nr, ser, p) => `X${nr} ${v.pinnen.map((q) => ({ ser, srclk: "clk", rclk: "rclk", srclr: "clr", oe: "0", vdd: "v", vss: "0" })[q.pin] ?? `${p}${q.pin}`).join(" ")} ${v.naam}`;
    // Zestien klokken: het patroon staat eerst in de eerste 595 en acht klokken later in de tweede.
    const regels = [v.tekst, V5,
      trapje("ser", [[0, 0], ...data.map((b, i) => [0.5 + i, b * hoog]), [8.5, 0]]),
      trapje("clk", [[0, 0], ...Array.from({ length: 16 }, (_, i) => [[1 + i, hoog], [1.5 + i, 0]]).flat()]),
      trapje("rclk", [[0, 0], [8.7, hoog], [8.9, 0], [16.7, hoog], [16.9, 0], [18, hoog]]), trapje("clr", [[0, hoog], [17.2, 0], [17.6, hoog]]),
      x(1, "ser", "a"), x(2, "aqhs", "b"), ...Q595.flatMap((q) => [`Ra${q} a${q} 0 1k`, `Rb${q} b${q} 0 10k`])];
    const A = Q595.map((q) => `a${q}`), B = Q595.map((q) => `b${q}`);
    for (const [m, u] of await beide(regels, [...A, ...B], 0.0185)) {
      assert.equal(bits(u, A, 0.0086), "00000000", `${w} ${m}: nog niet overgenomen`);
      assert.equal(bits(u, A, 0.0095), goed, `${w} ${m}: overgenomen`);
      assert.equal(bits(u, [...A, ...B], 0.0171), `00000000${goed}`, `${w} ${m}: doorgeschoven naar de tweede`);
      assert.equal(bits(u, B, 0.0178), goed, `${w} ${m}: SRCLR raakt de uitgang niet`);
      assert.equal(bits(u, B, 0.0183), "00000000", `${w} ${m}: gewist en overgenomen`);
      bijna(op(u, "aqb", 0.0095), 5 * 1000 / 1050, 0.01, `${w} ${m}: 50 ohm achter de uitgang`);
    }
  }
});

test("595 live: SRCLK en RCLK samen, en een klok die hoog begint is geen flank; gelijk aan het gewone model", async () => {
  const { maakLive } = await import("./simulatie/live.js");
  for (const w of ["74HC595", "74HCT595"]) {
    const c = chip(w), reeks = [];
    for (const v of [c, c.samen.maak()]) {
      const x = (nr, ser, p) => `X${nr} ${c.pinnen.map((q) => ({ ser, srclk: "clk", rclk: "clk", srclr: "v", oe: "0", vdd: "v", vss: "0" })[q.pin] ?? `${p}${q.pin}`).join(" ")} ${v.naam}`;
      const l = maakLive(["proef", v.tekst, V5, trapje("ser", [[0, 5], [1.7, 0]]), "Vclk clk 0 PULSE(5 0 0.4m 1u 1u 0.5m 1m)", x(1, "ser", "a"), x(2, "aqhs", "b"), ".end", ""].join("\n"), { knopen: [...Q595.map((q) => `a${q}`), ...Q595.map((q) => `b${q}`)], stap: 1 / 48000 });
      const u = l.verder(600);
      reeks.push(Object.values(u).filter((r) => r.length === 600).map((r) => Array.from(r, (s) => (s > 2.5 ? 1 : 0)).join("")));
    }
    assert.ok(reeks[0].length >= 16 && reeks[0].some((r) => /1/.test(r)), "er gebeurt iets");
    assert.deepEqual(reeks[1], reeks[0], w);
  }
});

test("de vertaler neemt het lichte model alleen als OE op dezelfde knoop zit als VSS", async () => {
  const { naarSpice } = await import("./spice.js");
  const vertaal = (oe, vss = "0") => {
    const E = { 0: { id: "0", naam: "GND", elementType: "aarde", data: {} }, U1: { id: "U1", naam: "U1", elementType: "ic", data: { waarde: "74HCT595" } } };
    for (const { pin, nummer } of chip("74HCT595").pinnen) {
      const net = pin === "oe" ? oe : pin === "vss" ? vss : `N_${pin}`, p = `p${nummer}`;
      E[p] = { id: p, naam: pin.toUpperCase(), elementType: "pootje", data: { randVan: "U1", nummer } };
      if (!net) continue;
      E[net] ??= { id: net, naam: net, elementType: "net", data: {} };
      E[`${p}d`] = { id: `${p}d`, elementType: "draad", source: p, target: net };
    }
    const u = naarSpice(E);
    assert.deepEqual(u.overgeslagen, []);
    return /^XU1 .* (\S+)$/m.exec(u.tekst)[1];
  };
  assert.equal(vertaal("0"), "HCT595AAN");
  assert.equal(vertaal("VEE", "VEE"), "HCT595AAN", "aarde hoeft het niet te zijn");
  assert.equal(vertaal("STUUR"), "HCT595", "OE wordt bediend");
  assert.equal(vertaal("N_vdd"), "HCT595", "OE aan de voeding: altijd los");
  assert.equal(vertaal("0", "VEE"), "HCT595");
  assert.equal(vertaal(null), "HCT595", "OE hangt open");
});

// ── De 165 helemaal als chip (1.69.0) ───────────────────────────────────────────────────────
test("twee 165's achter elkaar: laden, zestien bits schuiven en Q niet, live en in ngspice, HC en HCT op 3,3 V", async () => {
  const D = [1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0];
  for (const [w, hoog] of [["74HC165", 5], ["74HCT165", 3.3]]) {
    const c = chip(w), x = (nr, ds, q, bits8) => xRegel(nr, w, { pl: "pl", cp: "clk", ce: "0", ds, ...Object.fromEntries(bits8.map((b, i) => [`d${i}`, b ? "h" : "0"])), q7: q, q7n: `${q}n`, vdd: "v", vss: "0" });
    // De klok begint hoog: dat is geen flank. Daarna 16 opgaande flanken vanaf 2 ms.
    const regels = [c.tekst, V5, `Vh h 0 DC ${hoog}`, trapje("pl", [[0, 0], [0.5, hoog]]), `Vclk clk 0 PULSE(${hoog} 0 1.5m 1u 1u 0.5m 1m)`,
      x(1, "0", "q", D.slice(0, 8)), x(2, "q", "z", D.slice(8)), "Rq q 0 1k", "Rz z 0 1k"];
    for (const [m, u] of await beide(regels, ["q", "qn", "z", "zn"], 0.0185)) {
      const lees = Array.from({ length: 16 }, (_, i) => bits(u, ["z"], (1.8 + i) / 1e3)).join("");
      assert.equal(lees, [...D].reverse().join(""), `${w} ${m}`);
      assert.equal(bits(u, ["z"], 0.018), "0", `${w} ${m}: daarna DS van de eerste (laag)`);
      for (const t of [0.0018, 0.0048, 0.0098]) assert.notEqual(bits(u, ["z"], t), bits(u, ["zn"], t), `${w} ${m} Q en Q niet`);
      bijna(Math.max(...u.z), 5 * 1000 / 1050, 0.02, `${w} ${m}: 50 ohm achter de uitgang`);
    }
  }
});
