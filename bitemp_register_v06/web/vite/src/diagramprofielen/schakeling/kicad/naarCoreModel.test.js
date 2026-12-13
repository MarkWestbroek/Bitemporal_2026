// naarCoreModel.test.js — welke soort een KiCad-symbool hier wordt (profiel Schakeling).
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/kicad/naarCoreModel.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { typeVan } from "./naarCoreModel.js";

test("R_Potentiometer_Dual van KiCad wordt een dubbele potmeter; _Separate blijft per eenheid een potmeter (1.35.0)", () => {
  assert.equal(typeVan({ libId: "Device:R_Potentiometer_Dual", referentie: "RV1" }), "dubbelepotmeter");
  assert.equal(typeVan({ libId: "Device:R_Potentiometer_Dual_MountingPin", referentie: "RV1" }), "dubbelepotmeter");
  assert.equal(typeVan({ libId: "Device:R_Potentiometer_Dual_Separate", referentie: "RV1" }), "potmeter");
  assert.equal(typeVan({ libId: "Omnium:dubbelepotmeter", referentie: "RV1" }), "dubbelepotmeter");
});
