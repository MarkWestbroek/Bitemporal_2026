// plaatsMaat.test.js — de maat waarmee een nieuw element om een punt wordt gelegd.
import test from "node:test";
import assert from "node:assert/strict";
import { plaatsMaat, hoekRondPunt } from "./plaatsMaat.js";
import "../../diagramprofielen/bpmn/vormen.js";

const TERUGVAL = { width: 180, height: 100 };

test("plaatsMaat: de ondergrens van de vorm, het elementtype wint, anders de terugval", () => {
  assert.deepEqual(plaatsMaat({ id: "exclusief", shape: "bpmn-gateway" }, TERUGVAL), { width: 34, height: 34 });
  assert.deepEqual(plaatsMaat({ id: "pool", shape: "bpmn-pool", minBreedte: 400, minHoogte: 200 }, TERUGVAL), { width: 400, height: 200 });
  assert.deepEqual(plaatsMaat({ id: "x", shape: "bestaat-niet" }, TERUGVAL), TERUGVAL);
  assert.deepEqual(plaatsMaat(null, TERUGVAL), TERUGVAL);
});

test("hoekRondPunt: het midden van het vak ligt op het punt", () => {
  assert.deepEqual(hoekRondPunt({ x: 100, y: 60 }, { width: 34, height: 34 }), { x: 83, y: 43 });
});
