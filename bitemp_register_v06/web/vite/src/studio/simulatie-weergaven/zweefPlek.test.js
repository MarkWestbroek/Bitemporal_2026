import { test } from "node:test";
import assert from "node:assert/strict";
import { binnenScherm } from "./zweefPlek.js";

const scherm = { b: 1000, h: 800 };

test("los venster: een plek binnen het scherm blijft zoals hij is", () => {
  assert.deepEqual(binnenScherm({ x: 100, y: 50, b: 400, h: 300 }, scherm), { x: 100, y: 50, b: 400, h: 300 });
});

test("los venster: de kop blijft in beeld, ook na ver wegslepen of een kleiner scherm", () => {
  assert.deepEqual(binnenScherm({ x: 5000, y: 5000, b: 400, h: 300 }, scherm), { x: 940, y: 772, b: 400, h: 300 });
  assert.deepEqual(binnenScherm({ x: -5000, y: -50, b: 400, h: 300 }, scherm), { x: -340, y: 0, b: 400, h: 300 });
});

test("los venster: niet kleiner dan het minimum en niet groter dan het scherm", () => {
  assert.deepEqual(binnenScherm({ x: 0, y: 0, b: 10, h: 10 }, scherm, { minB: 260, minH: 180 }), { x: 0, y: 0, b: 260, h: 180 });
  assert.deepEqual(binnenScherm({ x: 0, y: 0, b: 4000, h: 4000 }, scherm), { x: 0, y: 0, b: 1000, h: 800 });
  // Een scherm kleiner dan het minimum: dan telt het scherm.
  assert.deepEqual(binnenScherm({ x: 0, y: 0, b: 300, h: 300 }, { b: 200, h: 100 }), { x: 0, y: 0, b: 200, h: 100 });
});
