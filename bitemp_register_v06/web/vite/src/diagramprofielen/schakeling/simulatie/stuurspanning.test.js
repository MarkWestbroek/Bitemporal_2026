// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { Stuur, DAC_STANDAARD } from "./stuurspanning.js";

test("stuurspanning: de DAC rondt af op zijn stap en blijft binnen het bereik", () => {
  const d12 = DAC_STANDAARD.VMOD; // 12 bit, 0–5 V: stap 5/4095
  const stap = 5 / 4095;
  assert.ok(Math.abs(Stuur.door(1.0004, d12) - Math.round(1.0004 / stap) * stap) < 1e-12);
  assert.equal(Stuur.door(7, d12), 5);
  assert.equal(Stuur.door(-1, d12), 0);
  assert.equal(Stuur.door(0.123456, { bits: 0, min: 0, max: 5 }), 0.123456);
  // 16 bit over 10 V: hooguit een halve stap (76 µV) ernaast; 7 bit (zoals de Juno-schuiven): 39 mV.
  const v = 0.7071;
  assert.ok(Math.abs(Stuur.door(v, DAC_STANDAARD.VCV) - v) <= 10 / 65535 / 2 + 1e-12);
  assert.ok(Math.abs(Stuur.door(v, { bits: 7, min: -5, max: 5 }) - v) > 0.001);
});

test("stuurspanning: de LFO komt bovenop de vaste waarde, loopt door over blokken en gaat door de DAC", () => {
  const s = new Stuur(1000);
  s.vast = { VCV: 1 };
  s.dac = { VCUTOFF: { bits: 3, min: -1, max: 1 } };
  s.lfo = { naar: "VCUTOFF", vorm: "sinus", f: 10, diepte: 1 };
  const a = s.blok(25), b = s.blok(25);
  assert.ok(a && b);
  assert.deepEqual([...new Set(a.VCV)], [1]);
  // Een kwart periode (25 monsters op 10 Hz): het tweede blok begint op de top.
  assert.ok(Math.abs(b.VCUTOFF[0] - 1) < 1e-9, `top ${b.VCUTOFF[0]}`);
  // 3 bit: acht standen tussen −1 en 1.
  const standen = new Set([...a.VCUTOFF, ...b.VCUTOFF].map((x) => x.toFixed(6)));
  assert.ok(standen.size <= 8 && standen.size >= 4, `${standen.size} standen`);
});

test("stuurspanning: zonder diepte of zonder poorten zet hij niets", () => {
  const s = new Stuur(1000);
  assert.equal(s.blok(16), null);
  s.lfo = { naar: "VCUTOFF", vorm: "driehoek", f: 5, diepte: 0 };
  assert.equal(s.blok(16), null);
  assert.equal(Stuur.vorm("driehoek", 0.25), 1);
  assert.equal(Stuur.vorm("driehoek", 0.75), -1);
  assert.equal(Stuur.vorm("blok", 0.6), -1);
  assert.equal(Stuur.vorm("zaagtand", 0), -1);
});
