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
