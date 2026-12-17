import { test } from "node:test";
import assert from "node:assert/strict";
import { Scoop, scoopLengte, SCOOP_MAX, vensterVan } from "./scoop.js";
import { toonVan } from "./ijken.js";

const FS = 48000;
const golf = (n, f, g, van = 0) => Float32Array.from({ length: n }, (_, i) => g((((i + van) * f) / FS) % 1));
const zaag = (p) => 2 * p - 1;

test("scoop: houdt de laatste monsters vast, ook over de rand van de ring; andere uitgangen beginnen leeg", () => {
  const s = new Scoop(10);
  s.zet([1], 4);
  let t = 0;
  for (let b = 0; b < 7; b++) { const r = Array.from({ length: 3 }, () => t++); s.blok([[9, 9, 9], r], 3); }
  assert.deepEqual([...s.beeld()[0]], [17, 18, 19, 20]);
  s.zet([1], 6); // langer beeld, dezelfde uitgang: de monsters blijven
  assert.deepEqual([...s.beeld()[0]], [15, 16, 17, 18, 19, 20]);
  s.zet([0], 6);
  assert.equal(s.beeld()[0].length, 0);
  s.zet([], 0);
  assert.deepEqual(s.beeld(), []);
});

test("scoop: een bekende toon wordt niet gemeten, een oscillator wel; een boventoon telt terug naar de noot", () => {
  assert.deepEqual(toonVan(null, FS, { bekend: 220 }), { f: 220, gemeten: false });
  const t = toonVan(golf(9600, 278, zaag), FS, { verwacht: 261.6 });
  assert.ok(Math.abs(t.f - 278) < 0.5 && t.gemeten, `${t.f}`);
  const boven = toonVan(golf(9600, 834, (p) => Math.sin(2 * Math.PI * p)), FS, { verwacht: 261.6 });
  assert.ok(Math.abs(boven.f - 278) < 0.5, `${boven.f}`);
  assert.equal(toonVan(new Float32Array(9600), FS), null);
  let z = 7;
  assert.equal(toonVan(Float32Array.from({ length: 9600 }, () => (z = (z * 16807) % 2147483647) / 2147483647), FS), null);
});

test("scoop: het beeld staat stil, ook bij een golf die vaker door het midden gaat", () => {
  // Grondtoon met een sterke derde en vijfde: zes doorgangen per periode.
  const g = (p) => Math.sin(2 * Math.PI * p) + 1.2 * Math.sin(6 * Math.PI * p + 1) + 0.8 * Math.sin(10 * Math.PI * p + 2);
  for (const f of [55, 278.1, 1988]) {
    const beelden = [0, 333, 1024, 5000].map((van) => {
      const x = golf(scoopLengte(f, 3, FS), f, g, van), v = vensterVan(x, FS, f, 3);
      assert.equal(v.perioden, 3);
      assert.ok(v.begin >= 0 && v.begin + v.lengte <= x.length - 1);
      return ((((v.begin + van) * f) / FS) % 1 + 1) % 1; // de fase waarop het beeld begint
    });
    for (const b of beelden) assert.ok(Math.min(b, 1 - b) < 0.02, `${f} Hz begint op fase ${b}`);
  }
});

test("scoop: past er geen periode in, dan is er geen venster; past er minder, dan toont hij minder", () => {
  assert.equal(vensterVan(new Float32Array(SCOOP_MAX), FS, 5, 3), null);
  assert.equal(vensterVan(golf(SCOOP_MAX, 20, zaag), FS, 20, 16).perioden, 4);
  assert.equal(scoopLengte(null, 3, FS), SCOOP_MAX);
});

test("scoop: met een vaste breedte staat het beeld ook stil, en past ze niet, dan is er geen venster", () => {
  for (const van of [0, 333, 5000]) {
    const x = golf(scoopLengte(220, 3, FS, 4800), 220, zaag, van), v = vensterVan(x, FS, 220, 3, 4800);
    assert.equal(v.lengte, 4800);
    assert.ok(v.begin >= 0 && v.begin + v.lengte <= x.length - 1);
    const fase = ((((v.begin + van) * 220) / FS) % 1 + 1) % 1;
    assert.ok(Math.abs(fase - 0.5) < 0.02, `fase ${fase}`); // de grondtoon van deze zaagtand gaat halverwege omhoog door nul
  }
  assert.equal(vensterVan(golf(2000, 220, zaag), FS, 220, 3, 4800), null);
});
