// laadpuls.test.js — de korte laadpuls van een 74x165 rekent langer (Schakeling 1.70.0).
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/laadpuls.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor } from "./chipmodellen.js";
import { verlengLaadpulsen } from "./laadpuls.js";
import { naarSpice } from "./spice.js";

const CHIP = { chip: "U1", pl: "PL", vdd: "V", vss: "0" };
const doe = (regels, chips = [CHIP]) => {
  const r = [...regels];
  return { uit: verlengLaadpulsen(r, chips), r };
};

test("de truc: condensator op PL met een weerstand naar VDD wordt RC = 60 us, in welke volgorde ook", () => {
  for (const regels of [["CC3 PL CS 220p", "RR9 V PL 10k"], ["RR9 PL V 10k", "CC3 CS PL 220p"]]) {
    const { uit, r } = doe(regels);
    assert.deepEqual(uit.map(({ regel, chip, was, wordt }) => ({ regel, chip, was, wordt })), [{ regel: "CC3", chip: "U1", was: "220p", wordt: "6n" }]);
    assert.ok(Math.abs(uit[0].rc - 2.2e-6) < 1e-12);
    assert.ok(r.some((x) => /^CC3 .* 6n$/.test(x)));
  }
  // Twee weerstanden naar VDD tellen parallel; twee chips op dezelfde PL geven een melding.
  assert.equal(doe(["CC3 PL CS 220p", "RR9 V PL 20k", "RR8 V PL 20k"]).uit[0].wordt, "6n");
  assert.deepEqual(doe(["CC3 PL CS 220p", "RR9 V PL 10k"], [CHIP, { ...CHIP, chip: "U2" }]).uit.map((x) => x.chip), ["U1 en U2"]);
});

test("wat er niet op lijkt, blijft zoals het op het schema staat", () => {
  const R = "RR9 V PL 10k";
  for (const [wat, regels, chips] of [
    ["een puls die lang genoeg is", ["CC3 PL CS 10n", R]],
    ["een condensator naar aarde is een filter", ["CC3 PL 0 220p", R]],
    ["een condensator naar de voeding", ["CC3 PL V 220p", R]],
    ["zonder weerstand naar de voeding", ["CC3 PL CS 220p", "RR9 PL 0 10k"]],
    ["twee condensatoren: niet eenduidig", ["CC3 PL CS 220p", "CC4 PL X 220p", R]],
    ["een andere ingang dan PL", ["CC3 CP CS 220p", "RR9 V CP 10k"]],
    ["geen 165 in het schema", ["CC3 PL CS 220p", R], []],
  ]) {
    const { uit, r } = doe(regels, chips);
    assert.deepEqual([uit, r], [[], regels], wat);
  }
});

/** Een 165 met acht ingangen, C3 van CS naar PL en R9 van PL naar +3V3. */
function kaart(data) {
  /** @type {Record<string, any>} */
  const E = { 0: { id: "0", naam: "GND", elementType: "aarde", data: {} }, V: { id: "V", naam: "+3V3", elementType: "voeding", data: {} } };
  const deel = (id, elementType, waarde, aan) => {
    E[id] = { id, naam: id, elementType, data: { waarde } };
    for (const [nr, net] of Object.entries(aan)) {
      const p = `${id}_${nr}`;
      E[p] = { id: p, naam: "", elementType: "pootje", data: { randVan: id, nummer: nr } };
      E[net] ??= { id: net, naam: net, elementType: "net", data: {} };
      E[`${p}d`] = { id: `${p}d`, elementType: "draad", source: p, target: net };
    }
  };
  const net = (pin) => ({ pl: "PL", cp: "CP", ce: "0", ds: "0", q7: "Q", vdd: "V", vss: "0" })[pin] ?? (/^d\d$/.test(pin) ? (data[+pin[1]] ? "V" : "0") : `N_${pin}`);
  deel("U1", "ic", "74HC165", Object.fromEntries(chipmodelVoor({ elementType: "ic", data: { waarde: "74HC165" } }).pinnen.map((p) => [p.nummer, net(p.pin)])));
  deel("C3", "condensator", "220p", { 1: "PL", 2: "CS" });
  deel("R9", "weerstand", "10k", { 1: "V", 2: "PL" });
  return E;
}

test("een kaart met de truc leest zijn acht ingangen goed, live en in ngspice, en meldt de andere waarde", async () => {
  const D = [0, 0, 1, 1, 1, 0, 1, 0], uit = naarSpice(kaart(D));
  assert.deepEqual(uit.overgeslagen, []);
  assert.deepEqual(uit.aangepast.map((x) => x.naam), ["C3"]);
  assert.match(uit.aangepast[0].uitleg, /6n in plaats van 220p.*U1 \(2\.2 us\)/);
  assert.ok(uit.kaart.some((k) => /^C3: C 6n \(/.test(k)), "ook in de onderdelenlijst");
  assert.match(uit.tekst, /^\* C3 rekent met 6n/m);
  assert.ok(/^[\x09\x0a\x20-\x7e]*$/.test(uit.tekst.split("\n").slice(1).join("\n")), "alleen ASCII voor ngspice");
  // CS gaat laag op 1 ms, de eerste klok komt 0,25 ms later, daarna elke 0,25 ms.
  const net = uit.tekst.replace(/^.*\n/, "proef\n").replace(/\.end\n$/, ["VV P3V3 0 DC 3.3", "VCS CS 0 PULSE(3.3 0 1m 1u 1u 5m 10m)", "VCP CP 0 PULSE(0 3.3 1.25m 1u 1u 0.12m 0.25m)", "RQ Q 0 100k", ""].join("\n"));
  const momenten = Array.from({ length: 8 }, (_, i) => (1.2 + 0.25 * i) / 1e3), goed = [...D].reverse().join("");
  const { maakLive } = await import("./simulatie/live.js");
  const u = maakLive(`${net}.end\n`, { knopen: ["Q"], stap: 1 / 48000 }).verder(200)["v(q)"];
  assert.equal(momenten.map((t) => (u[Math.floor(t * 48000)] > 1.65 ? 1 : 0)).join(""), goed, "live");
  const { Simulation } = await import("eecircuit-engine");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(`${net}.tran 2e-6 3.2e-3 0 2e-6\n.end\n`);
  const r = await sim.runSim(), t = r.data.find((d) => d.name === "time").values, q = r.data.find((d) => d.name.toLowerCase() === "v(q)").values;
  assert.equal(momenten.map((m) => (q[t.findIndex((x) => x >= m)] > 1.65 ? 1 : 0)).join(""), goed, "ngspice");
});
