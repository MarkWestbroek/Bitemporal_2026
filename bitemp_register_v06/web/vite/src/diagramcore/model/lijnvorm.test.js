// Lijnstijlen: afgerond = hoekig met ronde hoeken (EA Orthogonal - Rounded, Mark 08-12).
import { test } from "node:test";
import assert from "node:assert/strict";
import { stijlLijn, stijlVan, LIJNSTIJLEN } from "./lijnvorm.js";

test("stijlLijn en stijlVan: afgerond is hoekig met hoeken rond; hoekig zet de hoeken weer scherp", () => {
  assert.deepEqual(stijlLijn("afgerond"), { vorm: "hoekig", hoeken: "rond" });
  assert.deepEqual(stijlLijn("hoekig"), { vorm: "hoekig", hoeken: null });
  assert.deepEqual(stijlLijn("recht"), { vorm: "recht" });
  assert.equal(stijlVan({ vorm: "hoekig", hoeken: "rond" }), "afgerond");
  assert.equal(stijlVan({ vorm: "hoekig", hoeken: null }), "hoekig");
  assert.equal(stijlVan({ vorm: "recht", hoeken: "rond" }), "recht", "ronde hoeken tellen alleen bij hoekig");
  assert.equal(stijlVan({}), null);
  for (const stijl of Object.keys(LIJNSTIJLEN)) assert.equal(stijlVan(stijlLijn(stijl)), stijl);
});

test("getoondeStijl: de keuze op het diagram, anders de vorm van het type (ook uit de hook), anders de kromme", async () => {
  const { getoondeStijl } = await import("./lijnvorm.js");
  const draad = { id: "draad", edgePresentatie: { vorm: "hoekig" } };
  assert.equal(getoondeStijl({}, draad), "hoekig", "geen eigen keuze: het type");
  assert.equal(getoondeStijl({ vorm: "recht" }, draad), "recht", "de keuze op het diagram wint");
  assert.equal(getoondeStijl({}, { id: "x", edgePresentatie: { vorm: "hoekig", hoeken: "rond" } }), "afgerond");
  assert.equal(getoondeStijl({}, { id: "x" }), "bezier");
  assert.equal(getoondeStijl({}, null), "bezier");
  const metHook = { id: "h", edgePresentatie: { vorm: "recht" }, hooks: { edgePresentatie: (c) => (c.data?.haaks ? { vorm: "hoekig" } : {}) } };
  assert.equal(getoondeStijl({}, metHook, { id: "c", data: { haaks: true } }), "hoekig");
  assert.equal(getoondeStijl({}, metHook, { id: "c", data: {} }), "recht");
  const gooit = { id: "g", edgePresentatie: { vorm: "boom" }, hooks: { edgePresentatie: () => { throw new Error("stuk"); } } };
  assert.equal(getoondeStijl({}, gooit, { id: "c" }), "boom", "een hook die gooit laat het menu niet vallen");
});
