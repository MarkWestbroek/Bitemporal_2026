// digitalePoorten.test.js — gewone poorten: 74-serie, 1Gxx en 4000-serie (Schakeling 1.45.0).
// Elke gedragstest rekent dezelfde netlijst in ngspice en in de live motor.
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/digitalePoorten.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor } from "./chipmodellen.js";
import { POORTEN_CATALOGUS } from "./digitalePoorten.js";

const chip = (waarde) => chipmodelVoor({ elementType: "ic", data: { waarde } });
/** Per type: de waarheid over (a, b, c, d) als 0/1. */
const nand = (...x) => (x.every(Boolean) ? 0 : 1), and = (...x) => 1 - nand(...x), or = (...x) => (x.some(Boolean) ? 1 : 0), nor = (...x) => 1 - or(...x);
const xor = (a, b) => a ^ b, xnor = (a, b) => 1 - (a ^ b), niet = (a) => 1 - a, buf = (a) => a;
/** [type, waarheid, ingangen, poorten]; 0 poorten: een losse poort (ingangen eerst, dan y). */
const TYPEN = [
  ["74HC00", nand, 2, 4], ["74HC02", nor, 2, 4], ["74HCT04", niet, 1, 6], ["74HC08", and, 2, 4], ["74HC32", or, 2, 4], ["74HC86", xor, 2, 4],
  ["74HC10", nand, 3, 3], ["74HC11", and, 3, 3], ["74HC27", nor, 3, 3], ["74HC20", nand, 4, 2], ["74HC21", and, 4, 2], ["74HC132", nand, 2, 4],
  ["CD4001", nor, 2, 4], ["CD4011", nand, 2, 4], ["CD4071", or, 2, 4], ["CD4081", and, 2, 4], ["CD4030", xor, 2, 4], ["CD4070", xor, 2, 4], ["CD4077", xnor, 2, 4],
  ["CD4093", nand, 2, 4], ["CD4069", niet, 1, 6], ["74HCU04", niet, 1, 6], ["CD4049", niet, 1, 6], ["CD4050", buf, 1, 6], ["74HC4049", niet, 1, 6], ["74HC4050", buf, 1, 6],
  ["74LVC1G00", nand, 2, 0], ["74LVC1G02", nor, 2, 0], ["74AHCT1G04", niet, 1, 0], ["74LVC1G08", and, 2, 0], ["74LVC1G32", or, 2, 0], ["74LVC1G34", buf, 1, 0], ["74LVC1G86", xor, 2, 0],
  ["74LVC1GU04", niet, 1, 0], ["74LVC1G14", niet, 1, 0],
];
const xRegel = (naam, waarde, aan) => {
  const c = chip(waarde);
  for (const p of Object.keys(aan)) assert.ok(c.pinnen.some((x) => x.pin === p), `${waarde} kent geen pin ${p}`);
  return `X${naam} ${c.pinnen.map((x) => aan[x.pin] ?? `nc_${naam}_${x.pin}`).join(" ")} ${c.naam}`;
};
const modellen = (...typen) => [...new Set(typen.map((w) => chip(w).tekst))];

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
const V5 = "Vv v 0 DC 5";
/** De toon van een knoop, uit de opgaande nuldoorgangen door 2,5 V na het inslingeren. */
const toon = (u, k, vanaf) => {
  const t = u.t.filter((x, i) => i && x > vanaf && u[k][i - 1] < 2.5 && u[k][i] >= 2.5);
  return (t.length - 1) / (t.at(-1) - t[0]);
};

test("de catalogus herkent de typen, en geen naam die er op lijkt", () => {
  const naam = (w) => chip(w)?.naam ?? null;
  for (const [w, n] of [["SN74HC00N", "HC00"], ["74HCT08", "HCT08"], ["CD4011BE", "CD4011"], ["HEF4093BP", "CD4093"], ["4070", "CD4070"], ["CD4069UBE", "CD4069"], ["74HC4049", "HC4049"], ["CD4049UBE", "CD4049"], ["SN74LVC1G08DBVR", "HC1G08"], ["74HCU04", "HCU04"], ["74HC132", "HC132"], ["74HC125", "HC125"], ["74HC14", "HC14"], ["CD40106BE", "HC14"]]) assert.equal(naam(w), n, w);
  for (const w of ["74LS00", "1N4001", "1N4011", "74HC001", "74HC1320", "CD40110", "40700", "74HC4002", "74HC08G"]) assert.equal(naam(w), null, w);
  assert.equal(new Set(POORTEN_CATALOGUS.map((c) => c.id)).size, POORTEN_CATALOGUS.length);
});

test("elk model: ASCII, en de pinnen in de volgorde van zijn poorten, met elk een eigen nummer", () => {
  for (const w of [...TYPEN.map((t) => t[0]), "74HC125", "74HCT126"]) {
    const c = chip(w);
    assert.match(c.tekst, /^[\x20-\x7e\n]*$/, w);
    assert.deepEqual(new RegExp(`^\\.subckt ${c.naam} (.*)$`, "m").exec(c.tekst)[1].split(" "), c.pinnen.map((p) => p.pin), w);
    const nrs = c.pinnen.map((p) => p.nummer).filter(Boolean);
    assert.equal(new Set(nrs).size, nrs.length, w);
  }
});

// In groepen: één netlijst met alles duurt in ngspice te lang.
for (let g = 0; g < TYPEN.length; g += 9) {
  const groep = TYPEN.slice(g, g + 9);
  test(`waarheidstabel, eerste en laatste poort: ${groep.map((t) => t[0]).join(", ")}`, async () => {
    // a wisselt elke 0,5 ms, b elke 1 ms, c elke 2 ms, d elke 4 ms: in 8 ms alle zestien standen.
    const klok = ["a", "b", "c", "d"].map((k, i) => `V${k} k${k} 0 PULSE(0 5 ${0.5 * 2 ** i}m 1u 1u ${0.5 * 2 ** i}m ${2 ** i}m)`);
    const regels = [...modellen(...groep.map((t) => t[0])), V5, ...klok], uit = [];
    for (const [w, waar, n, aantal] of groep) {
      const id = w.toLowerCase(), eerste = `${id}e`, laatste = `${id}l`;
      const ing = (p) => Object.fromEntries("abcd".slice(0, n).split("").map((l, i) => [aantal ? `${l}${p}` : chip(w).pinnen[i].pin, `k${l}`]));
      regels.push(xRegel(id, w, { ...ing(1), ...(aantal ? { ...ing(aantal), y1: eerste, [`y${aantal}`]: laatste } : { y: eerste }), vdd: "v", vss: "0" }));
      uit.push([eerste, waar, n, w], ...(aantal ? [[laatste, waar, n, w]] : []));
    }
    for (const [m, u] of await beide(regels, uit.map((x) => x[0]), 0.008)) {
      for (const [k, waar, n, w] of uit) for (let s = 0; s < 16; s++) {
        const x = [s & 1, (s >> 1) & 1, (s >> 2) & 1, (s >> 3) & 1].slice(0, n);
        bijna(op(u, k, (s * 0.5 + 0.4) / 1e3), 5 * waar(...x), 0.02, `${m} ${w} ${k} (${x})`);
      }
    }
  });
}

test("een latch uit twee NAND-poorten onthoudt, een latch uit twee NOR-poorten ook", async () => {
  const puls = (n, t, rust, actief) => `V${n} ${n} 0 PULSE(${rust} ${actief} ${t}m 1u 1u 0.1m 1)`;
  const regels = [...modellen("74HC00", "CD4001"), V5, puls("sn", 1, 5, 0), puls("rn", 3, 5, 0), puls("s", 1, 0, 5), puls("r", 3, 0, 5),
    xRegel("1", "74HC00", { a1: "sn", b1: "qn", y1: "q", a2: "rn", b2: "q", y2: "qn", vdd: "v", vss: "0" }),
    xRegel("2", "CD4001", { a1: "r", b1: "pn", y1: "p", a2: "s", b2: "p", y2: "pn", vdd: "v", vss: "0" })];
  for (const [m, u] of await beide(regels, ["q", "qn", "p", "pn"], 0.005)) for (const [k, kn] of [["q", "qn"], ["p", "pn"]]) {
    bijna(op(u, k, 0.0028), 5, 0.02, `${m} ${k} blijft gezet`);
    bijna(op(u, kn, 0.0028), 0, 0.02, `${m} ${kn}`);
    bijna(op(u, k, 0.0048), 0, 0.02, `${m} ${k} blijft gewist`);
    bijna(op(u, kn, 0.0048), 5, 0.02, `${m} ${kn}`);
  }
});

test("oscillatoren: twee omkeerders met R en C, en één CD4093-poort die je aan en uit zet", async () => {
  const regels = [...modellen("CD4011", "CD4093"), V5, "Ven en 0 PULSE(0 5 5m 1u 1u 1 2)",
    // De klassieke CMOS-oscillator: f = 1/(2,2·R·C) bij een grote weerstand voor de ingang.
    "Rs i1 m 1Meg", "R1 m o1 100k", "C1 m o2 10n", xRegel("1", "CD4011", { a1: "i1", b1: "i1", y1: "o1", a2: "o1", b2: "o1", y2: "o2", vdd: "v", vss: "0" }),
    "R2 y c 10k", "C2 c 0 100n", xRegel("2", "CD4093", { a1: "en", b1: "c", y1: "y", vdd: "v", vss: "0" })];
  for (const [m, u] of await beide(regels, ["o2", "y"], 0.04)) {
    const f1 = 1 / (2.2 * 100e3 * 10e-9), f2 = 1 / (0.811 * 10.5e3 * 100e-9);
    bijna(toon(u, "o2", 0.01), f1, 0.05 * f1, `${m} twee omkeerders`);
    bijna(op(u, "y", 0.004), 5, 0.02, `${m} CD4093 staat stil`);
    bijna(toon(u, "y", 0.01), f2, 0.05 * f2, `${m} CD4093`);
  }
});

test("CD4069 met tegenkoppeling versterkt; 74HCT08 schakelt op 1,4 V; 125 en 126 kunnen los", async () => {
  const regels = [...modellen("CD4069", "74HCT08", "74HC08", "74HC125", "74HC126"), V5, "Vs s 0 SIN(0 0.1 500)",
    // 100 nF: live begint deze schakeling zonder werkpunt, dus de condensator moet eerst nog laden.
    "C1 s x 100n", "R1 x g 10k", "R2 g y 100k",
    xRegel("1", "CD4069", { a1: "g", y1: "y", vdd: "v", vss: "0" }),
    "V18 k 0 DC 1.8", xRegel("2", "74HCT08", { a1: "k", b1: "k", y1: "th", vdd: "v", vss: "0" }), xRegel("3", "74HC08", { a1: "k", b1: "k", y1: "h", vdd: "v", vss: "0" }),
    "Voe oe 0 PULSE(0 5 10m 1u 1u 1 2)", "Vw w 0 DC 2", "Ra a w 10k", "Rb b w 10k",
    xRegel("4", "74HC125", { a4: "v", oe4: "oe", y4: "a", vdd: "v", vss: "0" }), xRegel("5", "74HC126", { a4: "v", oe4: "oe", y4: "b", vdd: "v", vss: "0" })];
  for (const [m, u] of await beide(regels, ["y", "th", "h", "a", "b"], 0.02)) {
    const y = u.y.filter((_, i) => u.t[i] > 0.01);
    // Tegenkoppeling 100k/10k met een open versterking van ruim 19: 10/(1+11/19,1) = 6,3 keer.
    bijna((Math.max(...y) - Math.min(...y)) / 0.2, 6.3, 0.4, `${m} versterking`);
    bijna((Math.max(...y) + Math.min(...y)) / 2, 2.5, 0.1, `${m} rust op de halve voeding`);
    bijna(op(u, "th", 0.015), 5, 0.01, `${m} HCT`);
    bijna(op(u, "h", 0.015), 0, 0.01, `${m} HC`);
    for (const [k, voor, na] of [["a", 5, 2], ["b", 2, 5]]) {
      bijna(op(u, k, 0.009), voor, 0.03, `${m} ${k} voor`);
      bijna(op(u, k, 0.015), na, 0.03, `${m} ${k} na`);
    }
  }
});
