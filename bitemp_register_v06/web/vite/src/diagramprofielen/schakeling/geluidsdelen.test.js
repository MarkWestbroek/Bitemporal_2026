// geluidsdelen.test.js — de luidspreker (luidspreker.js) en de transconductantieversterker (ota.js), Schakeling 1.53.0.
// Elke gedragstest rekent dezelfde netlijst in ngspice en in de live motor.
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/geluidsdelen.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor } from "./chipmodellen.js";
import { luidsprekerGetallen } from "./luidspreker.js";

const chip = (waarde, soort = "ic") => chipmodelVoor({ elementType: soort, data: { waarde } });

async function beide(regels, knopen, duur, stap = 2e-6) {
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const net = ["proef", ".options rshunt=1e12", ...regels, `.tran ${stap} ${duur} 0 ${stap}`, ".end", ""].join("\n");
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
/** Hoogste en laagste waarde van knoop k tussen a en b (seconden). */
const bereik = (u, k, a, b) => {
  let hoog = -Infinity, laag = Infinity;
  u.tijd.forEach((t, i) => { if (t >= a && t < b) { hoog = Math.max(hoog, u[k][i]); laag = Math.min(laag, u[k][i]); } });
  return { hoog, laag, top: (hoog - laag) / 2, midden: (hoog + laag) / 2 };
};
const ongeveer = (a, b, deel, wat) => assert.ok(Math.abs(a - b) <= deel * Math.abs(b), `${wat}: ${a.toFixed(5)} in plaats van ${b.toFixed(5)}`);

// ── Luidspreker ──────────────────────────────────────────────────────────────────────────────

test("luidspreker: herkenning, en de getallen uit de naam", () => {
  for (const w of ["Luidspreker 8 Ω", "Speaker", "speaker 16R", "Loudspeaker 4 ohm"]) assert.match(chip(w, "onderdeel")?.naam || "", /^LS_/, w);
  for (const w of ["8 Ω", "SPEAKERPROTECT", "LS1"]) assert.equal(chip(w, "onderdeel"), null, w);
  const g = luidsprekerGetallen("Luidspreker 8 Ω");
  assert.deepEqual([g.z, g.fs, g.qms, g.qes, g.re], [8, 75, 8, 0.6, 6.4]);
  assert.ok(Math.abs(g.le - 0.6e-3) < 1e-12);
  assert.equal(g.rle, 40);
  assert.ok(Math.abs(g.res - 85.333) < 0.001, "Res = Re x Qms / Qes");
  assert.ok(Math.abs(1 / (2 * Math.PI * Math.sqrt(g.lces * g.cmes)) - 75) < 1e-6, "de kring resoneert op fs");
  const h = luidsprekerGetallen("Luidspreker 16 Ω fs=40 Qms=3 Qes=0,4 Re=12 Le=1.2m");
  assert.deepEqual([h.z, h.fs, h.qms, h.qes, h.re], [16, 40, 3, 0.4, 12]);
  assert.ok(Math.abs(h.le - 1.2e-3) < 1e-12);
  assert.ok(Math.abs(luidsprekerGetallen("Speaker 4R").le - 0.3e-3) < 1e-12, "Le schaalt met de impedantie");
  assert.match(chip("Luidspreker 8 Ω", "onderdeel").tekst, /^[\x20-\x7e\n]*$/);
  assert.notEqual(chip("Luidspreker 8 Ω", "onderdeel").naam, chip("Luidspreker 16 Ω", "onderdeel").naam);
});

test("luidspreker: de impedantie is hoog op de resonantie en het laagst daarboven", async () => {
  const m = chip("Luidspreker 8 Ω", "onderdeel"), g = luidsprekerGetallen("Luidspreker 8 Ω");
  // Z bij een frequentie, uit de onderdelen: [reeel, imaginair].
  const z = (f) => {
    const w = 2 * Math.PI * f, gr = 1 / g.res, b = w * g.cmes - 1 / (w * g.lces), n = gr * gr + b * b;
    // De spoel met zijn verliezen ernaast: Rle evenwijdig aan jwLe.
    const x = w * g.le, d = g.rle * g.rle + x * x;
    return [g.re + (g.rle * x * x) / d + gr / n, (g.rle * g.rle * x) / d - b / n];
  };
  assert.ok(Math.abs(Math.hypot(...z(75)) - (g.re + g.res)) < 0.1 && Math.hypot(...z(400)) < 8, "de formule zelf");
  // 1 V top via 100 ohm, zoals achter een versterker: over de luidspreker staat |Z / (100 + Z)|. Drie tonen.
  const deel = (f) => { const [re, im] = z(f); return Math.hypot(re, im) / Math.hypot(100 + re, im); };
  const tonen = [75, 400, 2000];
  // En een vierde aan een stroombron van 10 mA (een pentode): 10 mV per ohm, zonder slingeren van monster tot monster.
  const regels = [m.tekst, ...tonen.flatMap((f, i) => [`V${i} s${i} 0 SIN(0 1 ${f})`, `R${i} s${i} a${i} 100`, `X${i} a${i} 0 ${m.naam}`]), "I9 0 b SIN(0 10m 400)", `X9 b 0 ${m.naam}`];
  for (const [naam, u] of await beide(regels, [...tonen.map((_, i) => `a${i}`), "b"], 0.3, 2e-5)) {
    tonen.forEach((f, i) => ongeveer(bereik(u, `a${i}`, 0.2, 0.3).top, deel(f), 0.02, `${naam} de spanning bij ${f} Hz`));
    ongeveer(bereik(u, "b", 0.2, 0.3).top / 0.01, Math.hypot(...z(400)), 0.02, `${naam} |Z| bij 400 Hz aan een stroombron`);
  }
});

// ── Transconductantieversterker ──────────────────────────────────────────────────────────────

test("OTA: herkenning en pootjes", () => {
  for (const w of ["LM13700", "LM13700N", "LM13600", "NE5517", "NJM13700D"]) assert.equal(chip(w)?.naam, "OTA13700", w);
  for (const w of ["CA3080", "CA3080E", "LM3080"]) assert.equal(chip(w)?.naam, "OTA3080", w);
  for (const w of ["CA3280", "CA3094", "LM137000", "LM1370"]) assert.equal(chip(w), null, w);
  for (const [w, aantal] of [["LM13700", 16], ["CA3080", 6]]) {
    const c = chip(w);
    assert.match(c.tekst, /^[\x20-\x7e\n]*$/);
    assert.deepEqual(new RegExp(`^\\.subckt ${c.naam} (.*)$`, "m").exec(c.tekst)[1].split(" "), c.pinnen.map((p) => p.pin));
    assert.equal(new Set(c.pinnen.map((p) => p.nummer)).size, aantal);
  }
});

const LM = chip("LM13700");
const x = (aan) => `X1 ${LM.pinnen.map((p) => aan[p.pin] ?? `nc_${p.pin}`).join(" ")} OTA13700`;
const VOEDING = ["Vp p 0 DC 15", "Vm m 0 DC -15"];

test("OTA: de stroom uit is de stuurstroom maal tanh; de buffer volgt 1,2 V lager", async () => {
  // Helft 1: 10 mV top, uitgang in 10k, buffer erachter. Helft 2: 1 V top, ver voorbij het lineaire deel.
  const regels = [LM.tekst, ...VOEDING, "Vs s 0 SIN(0 0.01 1000)", "Vt t 0 SIN(0 1 1000)", "Ra p ia 57.6k", "Rb p ib 57.6k", "Ro o 0 10k", "Rq q m 4.7k", "Rw w 0 10k",
    x({ abc1: "ia", inp1: "s", inn1: "0", out1: "o", bi1: "o", bo1: "q", abc2: "ib", inp2: "t", inn2: "0", out2: "w", bi2: "0", vp: "p", vm: "m" })];
  for (const [naam, u] of await beide(regels, ["o", "q", "w", "ia"], 4e-3)) {
    const via = bereik(u, "ia", 2e-3, 4e-3).midden;
    ongeveer(via, -15 + 1.2, 0.02, `${naam} het stuurpootje ligt twee diodes boven V-`);
    const iabc = (15 - via) / 57600;
    ongeveer(bereik(u, "o", 2e-3, 4e-3).top, iabc * Math.tanh(0.01 / 0.0517) * 10000, 0.01, `${naam} klein signaal`);
    ongeveer(bereik(u, "w", 2e-3, 4e-3).top, iabc * 10000, 0.01, `${naam} groot signaal: niet meer dan de stuurstroom`);
    const o = bereik(u, "o", 2e-3, 4e-3), q = bereik(u, "q", 2e-3, 4e-3);
    // De buffer levert zijn stroom door 10 ohm aan de 4k7 naar -15 V.
    ongeveer(q.midden, ((o.midden - 1.2 + 15) * 4700) / 4710 - 15, 0.01, `${naam} buffer 1,2 V lager`);
    ongeveer(q.top, o.top, 0.03, `${naam} buffer volgt`);
  }
});

test("OTA: met stroom door de diodes is de ingang lineair voor een groot signaal", async () => {
  // Diodes 1 mA; de signaalstroom gaat via 10k de ene ingang in en via 10k (aan aarde) de andere uit.
  const helft = (n, bron) => ({ [`abc${n}`]: `i${n}`, [`d${n}`]: `d${n}`, [`inp${n}`]: `x${n}`, [`inn${n}`]: `y${n}`, [`out${n}`]: `w${n}`, [`bi${n}`]: "0" });
  const om = (n, bron) => [`Ri${n} p i${n} 57.6k`, `Rd${n} p d${n} 13k`, `Rx${n} ${bron} x${n} 10k`, `Ry${n} 0 y${n} 10k`, `Rxa${n} x${n} 0 500`, `Rya${n} y${n} 0 500`, `Rw${n} w${n} 0 10k`];
  const regels = [LM.tekst, ...VOEDING, "Vs s 0 SIN(0 1 1000)", "Vt t 0 SIN(0 2 1000)", ...om(1, "s"), ...om(2, "t"), x({ ...helft(1), ...helft(2), vp: "p", vm: "m" })];
  for (const [naam, u] of await beide(regels, ["w1", "w2"], 4e-3)) {
    const [een, twee] = [bereik(u, "w1", 2e-3, 4e-3), bereik(u, "w2", 2e-3, 4e-3)];
    assert.ok(een.top > 0.2, `${naam} er komt signaal door: ${een.top.toFixed(4)}`);
    ongeveer(twee.top, 2 * een.top, 0.02, `${naam} twee keer zo veel in, twee keer zo veel uit`);
    assert.ok(Math.abs(een.midden) < 0.01 * een.top, `${naam} symmetrisch`);
  }
});

test("CA3080: dezelfde versterker, op zijn eigen pootjes", async () => {
  const c = chip("CA3080");
  const aan = { inn1: "0", inp1: "s", vm: "m", abc1: "ia", out1: "o", vp: "p" };
  const regels = [c.tekst, ...VOEDING, "Vs s 0 SIN(0 0.01 1000)", "Ra p ia 57.6k", "Ro o 0 10k", `X1 ${c.pinnen.map((p) => aan[p.pin]).join(" ")} OTA3080`];
  for (const [naam, u] of await beide(regels, ["o"], 4e-3)) {
    ongeveer(bereik(u, "o", 2e-3, 4e-3).top, ((15 + 13.76) / 57600) * Math.tanh(0.01 / 0.0517) * 10000, 0.01, `${naam} klein signaal`);
  }
});
