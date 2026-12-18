import test from "node:test";
import assert from "node:assert/strict";
import { bewaartermijnVan, isBewaartermijn } from "./bewaartermijn.js";

test("bewaartermijn: periode of hele dagen", () => {
  for (const goed of ["P30D", "P5Y", "P1Y6M", "P2W", "30", "0", 180]) assert.equal(isBewaartermijn(goed), true, String(goed));
  for (const fout of ["", "P", "30 dagen", "PT5H", "P1.5Y", "5Y", "-3", "030", null, undefined]) assert.equal(isBewaartermijn(fout), false, String(fout));
});

test("bewaartermijn: het artefact wijkt af van de e-dienst", () => {
  const edienst = { edienst: { bewaartermijn: "P5Y" } };
  assert.deepEqual(bewaartermijnVan(edienst, {}), { termijn: "P5Y", melding: null });
  assert.equal(bewaartermijnVan(edienst, { bewaartermijn: "P30D" }).termijn, "P30D");
  assert.equal(bewaartermijnVan(edienst, { bewaartermijn: " " }).termijn, "P5Y");
  assert.equal(bewaartermijnVan({ edienst: { bewaartermijn: 365 } }, {}).termijn, "365");
});

test("bewaartermijn: zonder waarde niets, met een waarschuwing; geen standaard", () => {
  const uit = bewaartermijnVan({ edienst: {} }, {});
  assert.equal(uit.termijn, null);
  assert.equal(uit.melding.severity, "warning");
  assert.match(uit.melding.message, /Geen bewaartermijn/);
});

test("bewaartermijn: een onleesbare waarde wordt niet geschreven en is een fout", () => {
  const uit = bewaartermijnVan({ edienst: { bewaartermijn: "5 jaar" } }, {});
  assert.equal(uit.termijn, null);
  assert.equal(uit.melding.severity, "error");
  assert.match(uit.melding.message, /"5 jaar" in de e-dienst/);
  assert.match(bewaartermijnVan({ edienst: { bewaartermijn: "P5Y" } }, { bewaartermijn: "x" }).melding.message, /op het artefact/);
});
