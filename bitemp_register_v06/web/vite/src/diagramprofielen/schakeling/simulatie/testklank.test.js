// testklank.test.js — de snaar en het fragment als testsignaal.
import test from "node:test";
import assert from "node:assert/strict";
import { Testklank } from "./testklank.js";

const FS = 48000;

/** Het aantal keren dat het signaal van min naar plus gaat. */
const opgaand = (/** @type {Float64Array} */ b) => { let n = 0; for (let i = 1; i < b.length; i++) if (b[i - 1] < 0 && b[i] >= 0) n++; return n; };
const top = (/** @type {Float64Array} */ b, van = 0, tot = b.length) => { let t = 0; for (let i = van; i < tot; i++) t = Math.max(t, Math.abs(b[i])); return t; };

test("snaar: aanslag op de sterkte, de toonhoogte klopt en de toon sterft uit", () => {
  const k = new Testklank();
  k.zet({ vorm: "snaar", f: 110, ampl: 0.1 });
  assert.equal(k.aan, true);
  const b = new Float64Array(FS * 2);
  k.vul(b, b.length, FS);
  // De aanslag haalt de ingestelde sterkte (de eerste rondgang is de ruisstoot zelf, top 1).
  assert.ok(Math.abs(top(b, 0, 500) - 0.1) < 1e-6, `top van de aanslag ${top(b, 0, 500)}`);
  // De toon herhaalt zich om de 436 monsters (48000 / 110): één periode verder staat bijna hetzelfde.
  let gelijk = 0, kracht = 0;
  for (let i = FS; i < FS + 4000; i++) { gelijk += b[i] * b[i + 436]; kracht += b[i] * b[i]; }
  assert.ok(gelijk / kracht > 0.97, `een periode verder: ${gelijk / kracht}`);
  // De hoge tonen sterven het eerst: in de tweede seconde minder nuldoorgangen dan in de eerste.
  assert.ok(opgaand(b.subarray(FS, FS * 2)) < opgaand(b.subarray(0, FS)), "de staart is doffer dan de aanslag");
  // En hij is zachter geworden, maar nog niet weg.
  assert.ok(top(b, FS * 1.5, FS * 2) < 0.5 * top(b, 0, 500) && top(b, FS * 1.5, FS * 2) > 0.001, `staart ${top(b, FS * 1.5, FS * 2)}`);
  // Geen gelijkspanning van betekenis.
  assert.ok(Math.abs(b.reduce((s, x) => s + x, 0) / b.length) < 0.002);
});

test("snaar: slaat om de twee seconden opnieuw aan, bij een andere toon en bij een toets, en is te herhalen", () => {
  const k = new Testklank();
  k.zet({ vorm: "snaar", f: 220, ampl: 1 });
  const b = new Float64Array(FS * 3);
  k.vul(b, b.length, FS);
  assert.ok(top(b, FS * 1.9, FS * 2) < 0.4, "vlak voor de tweede aanslag is de toon zacht");
  assert.ok(Math.abs(top(b, FS * 2, FS * 2 + 400) - 1) < 1e-6, "op twee seconden een nieuwe aanslag");
  // Dezelfde ruisstoot: de tweede aanslag is gelijk aan de eerste.
  for (let i = 0; i < 200; i++) assert.equal(b[FS * 2 + i], b[i]);
  // Een andere toonhoogte slaat meteen aan; loslaten (ampl 0) is stil; indrukken slaat weer aan.
  const c = new Float64Array(1000);
  k.zet({ vorm: "snaar", f: 330, ampl: 1 });
  k.vul(c, c.length, FS);
  assert.ok(Math.abs(top(c) - 1) < 1e-6);
  k.zet({ vorm: "snaar", f: 330, ampl: 0 });
  assert.equal(k.aan, false);
  k.vul(c, c.length, FS);
  assert.equal(top(c), 0);
  k.zet({ vorm: "snaar", f: 330, ampl: 0.5 });
  k.vul(c, c.length, FS);
  assert.ok(Math.abs(top(c) - 0.5) < 1e-6);
});

test("fragment: speelt in een lus op de klok van de motor", () => {
  const k = new Testklank();
  k.zet({ vorm: "fragment", ampl: 2 });
  assert.equal(k.aan, false, "zonder bestand is er niets te horen");
  const b = new Float64Array(8);
  k.vul(b, 8, FS);
  assert.deepEqual([...b], [0, 0, 0, 0, 0, 0, 0, 0]);
  // Vier monsters op 24 kHz, gespeeld op 48 kHz: elk monster twee keer zo lang, lineair ertussen, en rond.
  k.zetFragment(Float32Array.from([0, 1, 0, -1]), 24000);
  assert.equal(k.aan, true);
  const c = new Float64Array(10);
  k.vul(c, 10, FS);
  assert.deepEqual([...c], [0, 1, 2, 1, 0, -1, -2, -1, 0, 1]);
  // Een andere vorm en terug: het fragment begint weer vooraan.
  k.zet({ vorm: "ruis", ampl: 1 });
  k.zet({ vorm: "fragment", ampl: 1 });
  k.vul(c, 2, FS);
  assert.deepEqual([c[0], c[1]], [0, 0.5]);
});

test("de klasse staat op zichzelf: als tekst opnieuw te bouwen (zo krijgt de worklet haar)", () => {
  const Kopie = new Function(`return ${Testklank.toString()}`)();
  const a = new Testklank(), b = new Kopie();
  for (const k of [a, b]) k.zet({ vorm: "snaar", f: 196, ampl: 1 });
  const x = new Float64Array(600), y = new Float64Array(600);
  a.vul(x, 600, FS);
  b.vul(y, 600, FS);
  assert.deepEqual([...x], [...y]);
});
