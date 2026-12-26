// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { inEnUit } from "./simulatieInUit.js";

const model = () => ({
  IN: { id: "IN", naam: "IN", elementType: "aansluiting" },
  "IN.1": { id: "IN.1", elementType: "pootje", data: { randVan: "IN" } },
  UIT: { id: "UIT", naam: "uit", elementType: "aansluiting" },
  "UIT.1": { id: "UIT.1", elementType: "pootje", data: { randVan: "UIT" } },
  R1: { id: "R1", naam: "IN", elementType: "weerstand" },
  "R1.1": { id: "R1.1", elementType: "pootje", data: { randVan: "R1" } },
  B: { id: "B", naam: "IN", elementType: "aansluiting" },
  "B.1": { id: "B.1", elementType: "pootje", data: { randVan: "B" } },
});

test("IN en UIT: op de naam van de aansluiting, niet van een ander onderdeel", () => {
  const r = inEnUit(model(), { "R1.1": "N1", "IN.1": "IN", "UIT.1": "UIT" });
  assert.deepEqual(r, { in: { plek: "IN.1", knoop: "IN" }, uit: { plek: "UIT.1", knoop: "UIT" } });
});

test("IN en UIT: het geopende diagram gaat voor de binnenkant van een blok", () => {
  const r = inEnUit(model(), { "B.1": "BINNEN", "IN.1": "IN" }, { eerst: new Set(["IN"]) });
  assert.equal(r.in?.knoop, "IN");
  assert.equal(inEnUit(model(), { "B.1": "BINNEN", "IN.1": "IN" }).in?.knoop, "BINNEN");
});

test("IN en UIT: geen toon op een voeding of op aarde; geen aansluiting geeft null", () => {
  assert.equal(inEnUit(model(), { "IN.1": "VIN", "UIT.1": "UIT" }, { nietIn: new Set(["vin"]) }).in, null);
  assert.equal(inEnUit(model(), { "IN.1": "0" }).in, null);
  assert.deepEqual(inEnUit(model(), { "R1.1": "N1" }), { in: null, uit: null });
});
