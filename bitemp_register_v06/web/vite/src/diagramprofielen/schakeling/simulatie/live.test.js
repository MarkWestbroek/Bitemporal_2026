// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { maakLive, liveOpzet } from "./live.js";
import { metInvoer, invoerRegel } from "./liveGeluid.js";
import { simulatieNetlijst } from "./transient.js";
import { VOORBEELDEN } from "../voorbeelden/schakelingen.js";

/** De netlijst van een voorbeeld, met wat het scherm ervan wil zien. */
function van(id, stand) {
  const v = VOORBEELDEN.find((x) => x.id === id);
  const n = simulatieNetlijst(v.elements, { titel: v.naam, duur: 3, stand });
  const knopen = [...new Set([...Object.values(n.knoopVan), ...n.voedingen.map((x) => x.knoop)])];
  return { n, knopen, stromen: n.zichtbaar.map((z) => z.bewaar) };
}

test("live: de multivibrator knippert, onder de vectornamen van ngspice", () => {
  const { n, knopen, stromen } = van("multivibrator");
  const live = maakLive(n.tekst, { knopen, stromen, stap: n.stap });
  assert.equal(live.fs, 48000);
  assert.equal(live.werkpunt, true);
  const uit = live.verder(600); // 3 s
  const [d1, d2] = n.zichtbaar.map((z) => uit[z.vector.toLowerCase()]);
  assert.equal(d1.length, 600);
  // Na het inschakelen branden de leds om en om: elk een deel van de tijd, nooit samen vol.
  const aan = (rij) => rij.slice(200).filter((i) => i > 2e-3).length;
  assert.ok(aan(d1) > 100 && aan(d2) > 100, `aan: ${aan(d1)} en ${aan(d2)} van 400`);
  assert.ok(d1.slice(200).filter((i, k) => i > 2e-3 && d2[k + 200] > 2e-3).length < 20);
  // De voeding staat er als knoopspanning.
  const voeding = uit[`v(${n.voedingen[0].knoop.toLowerCase()})`];
  assert.ok(Math.abs(voeding[599] - n.voedingen[0].volt) < 1e-6);
});

test("live: een schakelaar omzetten is een wissel van netlijst; de schakeling loopt door", () => {
  const id = "multivibrator-instelbaar";
  const open = van(id);
  const s1 = open.n.bedienbaar.find((b) => b.soort === "schakelaar");
  const live = maakLive(open.n.tekst, { knopen: open.knopen, stromen: open.stromen, stap: open.n.stap });
  const voor = live.verder(200);
  const leds = open.n.zichtbaar.map((z) => z.vector.toLowerCase());
  assert.ok(leds.every((v) => Math.max(...voor[v]) < 1e-4), "S1 open: geen led brandt");
  const dicht = van(id, { [s1.id]: { dicht: true } });
  assert.deepEqual(live.wissel(dicht.n.tekst), []);
  const na = live.verder(600);
  assert.ok(leds.every((v) => Math.max(...na[v]) > 2e-3), "S1 dicht: beide leds branden om de beurt");
  assert.ok(live.teller().stappen === 800 * 240);
});

test("live: een toon op de ingang van het RC-filter komt gedempt uit de uitgang", () => {
  const { n, knopen } = van("rc-filter");
  const [nin, nuit] = n.tekst.split("\n").find((r) => /^RR1 /.test(r)).split(/\s+/).slice(1, 3);
  // 5 kHz ligt boven het kantelpunt (1,6 kHz): de uitgang is duidelijk kleiner dan de ingang.
  const tekst = metInvoer(n.tekst, { knoop: nin, vorm: "sinus", f: 5000, ampl: 1 });
  assert.match(tekst, /^Vinvoer \S+ 0 SIN\(0 1 5000\)\n\.save/m);
  const live = maakLive(tekst, { knopen, stap: 1 / 48000 });
  const uit = live.verder(4800);
  const top = (rij) => Math.max(...rij.slice(2400).map(Math.abs));
  assert.ok(top(uit[`v(${nin.toLowerCase()})`]) > 0.99);
  const demping = top(uit[`v(${nuit.toLowerCase()})`]);
  assert.ok(demping > 0.25 && demping < 0.36, `uitgang ${demping} (verwacht rond 0,30)`);
  assert.match(invoerRegel({ knoop: "N1", vorm: "zaagtand", f: 220, ampl: 1 }), /^Vinvoer N1 0 PULSE\(-1 1 0 0\.0045\d+ 1u 0 0\.0045\d+\)$/);
  assert.equal(metInvoer(n.tekst, null), n.tekst);
});

test("live: een knoop die niet in de netlijst staat valt af (een overgeslagen onderdeel)", () => {
  const { n, knopen, stromen } = van("buizenvoeding");
  const opzet = liveOpzet(n.tekst, { knopen: [...knopen, "BESTAAT_NIET"], stromen, stap: n.stap });
  assert.ok(!opzet.namen.includes("v(bestaat_niet)"));
  assert.doesNotThrow(() => maakLive(n.tekst, { knopen, stromen, stap: n.stap }));
});

test("live, vier keer overbemonsterd: naar buiten dezelfde frequentie en hetzelfde raster; een wissel loopt door", () => {
  const id = "multivibrator-instelbaar";
  const open = van(id);
  const s1 = open.n.bedienbaar.find((b) => b.soort === "schakelaar");
  const live = maakLive(open.n.tekst, { knopen: open.knopen, stromen: open.stromen, stap: open.n.stap, overbemonster: 4 });
  assert.equal(live.fs, 48000);
  assert.equal(live.overbemonster, 4);
  assert.equal(live.werkpunt, true);
  live.verder(100);
  assert.deepEqual(live.wissel(van(id, { [s1.id]: { dicht: true } }).n.tekst), []);
  const na = live.verder(600);
  const leds = open.n.zichtbaar.map((z) => z.vector.toLowerCase());
  assert.ok(leds.every((v) => Math.max(...na[v]) > 2e-3), "S1 dicht: beide leds branden om de beurt");
  assert.equal(live.teller().stappen, 700 * 240 * 4);
});

test("live: het SSI2140-filter oscilleert zelf bij volle resonantie, op de toon van ngspice (301 Hz)", () => {
  const v = VOORBEELDEN.find((x) => x.id === "vcf-ssi2140");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const stand = Object.fromEntries(n0.bedienbaar.map((b) => [b.id, { pos: b.naam === "P1" ? 0.5 : 1 }]));
  const n = simulatieNetlijst(v.elements, { duur: 1, stand });
  // Uit rust (het werkpunt) begint hij niet vanzelf: een korte blokgolf op de ingang zet hem aan.
  const live = maakLive(metInvoer(n.tekst, { knoop: "AIN", vorm: "blok", f: 50, ampl: 1 }), { knopen: ["OUT4"], stap: 1 / 48000 });
  live.verder(2400);
  live.wissel(n.tekst);
  const o = live.verder(48000)["v(out4)"].slice(24000);
  const op = [];
  for (let i = 1; i < o.length; i++) if (o[i - 1] < 0 && o[i] >= 0) op.push(i);
  const f = 48000 / ((op[op.length - 1] - op[0]) / (op.length - 1));
  // ngspice (5 µs, 13-12-2026): 301,3 Hz en 0,729 V top.
  assert.ok(Math.abs(f - 301.3) < 3, `toon ${f} Hz`);
  assert.ok(Math.abs(Math.max(...o) - 0.729) < 0.02, `top ${Math.max(...o)} V`);
  assert.equal(live.teller().nietGeconvergeerd, 0);
});
