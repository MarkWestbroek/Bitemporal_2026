// jfet.test.js — JFET's op typenaam (Schakeling 1.54.0).
// De gedragstest rekent dezelfde netlijst in ngspice en in de live motor.
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/jfet.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor } from "./chipmodellen.js";
import { jfetGetallen } from "./jfet.js";

const chip = (waarde) => chipmodelVoor({ elementType: "transistor", data: { waarde } });

test("herkenning en getallen: het midden van de datasheet, of Vp en Idss uit de naam", () => {
  for (const [w, type] of [["J201", "J201"], ["MMBFJ201", "J201"], ["2N5952", "2N5952"], ["2n5457", "2N5457"], ["BF245B", "BF245B"], ["MPF102", "MPF102"]]) {
    assert.equal(jfetGetallen(w)?.type, type, w);
    assert.match(chip(w)?.naam || "", /^JF_/, w);
  }
  for (const w of ["J2010", "2N59520", "BC547", "2N7002", "BF245", "J20"]) assert.equal(jfetGetallen(w), null, w);
  assert.match(chip("2N7002")?.naam || "", /^FET2N7002/, "de 2N7002 blijft een MOSFET");
  const j = jfetGetallen("J201");
  assert.deepEqual([j.p, j.vp, j.idss], [false, 0.8, 0.6e-3]);
  assert.ok(Math.abs(j.beta - 0.6e-3 / 0.64) < 1e-12);
  assert.equal(jfetGetallen("J175").p, true);
  const eigen = jfetGetallen("2N5952 Vp=-2.1 Idss=5m");
  assert.deepEqual([eigen.vp, eigen.idss], [2.1, 5e-3]);
  assert.equal(jfetGetallen("2N5952 Idss=5").idss, 5e-3, "een kaal getal is milliampere");
  assert.equal(jfetGetallen("2N5952 Idss=0.005").idss, 5e-3);
  assert.match(chip("J201").tekst, /NJF\(vto=-0\.8 beta=0\.0009375 /);
  assert.match(chip("J175").tekst, /PJF\(vto=-4\.5 /);
  assert.match(chip("J201").tekst, /^[\x20-\x7e\n]*$/);
  assert.notEqual(chip("2N5952").naam, chip("2N5952 Vp=-2.1").naam);
});

test("een J201 en een J175: Idss bij Vgs = 0, afgeknepen voorbij Vp, en als weerstand rond nul", async () => {
  const n = chip("J201"), p = chip("J175"), gn = jfetGetallen("J201"), gp = jfetGetallen("J175");
  // Drain via 100 ohm aan 10 V (N) of -10 V (P); de stroom is de spanning over die weerstand.
  const net = ["proef", ".options rshunt=1e12", n.tekst, p.tekst, "Vp p 0 DC 10", "Vm m 0 DC -10",
    "R1 p d1 100", `X1 d1 0 0 ${n.naam}`, // Vgs = 0: Idss
    "V2 0 g2 DC 0.4", "R2 p d2 100", `X2 d2 g2 0 ${n.naam}`, // Vgs = -0,4 V: een kwart van Idss
    "V3 0 g3 DC 1.5", "R3 p d3 100", `X3 d3 g3 0 ${n.naam}`, // voorbij Vp: dicht
    "R4 m d4 100", `X4 d4 0 0 ${p.naam}`, // P-kanaal, Vgs = 0
    "V5 s5 0 SIN(0 0.02 1000)", "R5 s5 d5 10k", `X5 d5 0 0 ${n.naam}`, // als weerstand: 1 / (2*beta*Vp)
    ".tran 2e-6 4m 0 2e-6", ".end", ""].join("\n");
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net);
  const r = await sim.runSim();
  const knopen = ["d1", "d2", "d3", "d4", "d5"];
  const tijd = r.data.find((d) => d.name === "time").values;
  const ng = Object.fromEntries(knopen.map((k) => [k, Array.from(r.data.find((d) => d.name.toLowerCase() === `v(${k})`).values).filter((_, i) => tijd[i] >= 2e-3)]));
  const kern = maakLive(net, { knopen, stap: 1 / 48000 });
  const u = kern.verder(192);
  assert.equal(kern.teller().nietGeconvergeerd, 0, "live: elk monster een oplossing");
  const live = Object.fromEntries(knopen.map((k) => [k, Array.from(u[`v(${k})`]).slice(96)]));
  const ongeveer = (a, b, deel, wat) => assert.ok(Math.abs(a - b) <= deel * Math.abs(b) + 1e-7, `${wat}: ${a} in plaats van ${b}`);
  for (const [m, v] of [["ngspice", ng], ["live", live]]) {
    const stroom = (k, voeding) => (voeding - v[k][0]) / 100;
    // LAMBDA 0,01 per volt over de JFET: bij 10 V een tiende meer.
    const lambda = (k) => 1 + 0.01 * Math.abs(v[k][0]);
    ongeveer(stroom("d1", 10), gn.idss * lambda("d1"), 0.01, `${m} J201 Idss`);
    ongeveer(stroom("d2", 10), gn.idss * 0.25 * lambda("d2"), 0.01, `${m} J201 halverwege: een kwart`);
    assert.ok(Math.abs(stroom("d3", 10)) < 1e-8, `${m} J201 afgeknepen: ${stroom("d3", 10)}`);
    ongeveer(-stroom("d4", -10), gp.idss * lambda("d4"), 0.01, `${m} J175 Idss`);
    const top = (Math.max(...v.d5) - Math.min(...v.d5)) / 2, rds = 1 / (2 * gn.beta * gn.vp);
    ongeveer(top, (0.02 * rds) / (10000 + rds), 0.03, `${m} J201 als weerstand van ${rds.toFixed(0)} ohm`);
  }
});
