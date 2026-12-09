// raster.test.js — de rastermaat per profiel en het afronden op een rasterpunt.
// Run: node --import ./test/register-aliases.mjs --test src/diagramcore/canvas/raster.test.js

import test from "node:test";
import assert from "node:assert/strict";
import { STANDAARD_RASTER, rasterVan, opRasterpunt } from "./raster.js";

test("rasterVan: de opgave van het profiel, anders 16", () => {
  assert.equal(STANDAARD_RASTER, 16);
  assert.equal(rasterVan({ raster: 10 }), 10);
  assert.equal(rasterVan({}), 16);
  assert.equal(rasterVan(null), 16);
  assert.equal(rasterVan({ raster: 0 }), 16, "nul is geen raster");
  assert.equal(rasterVan({ raster: -5 }), 16);
  assert.equal(rasterVan({ raster: /** @type {any} */ ("breed") }), 16);
});

test("opRasterpunt: het dichtstbijzijnde rasterpunt", () => {
  assert.deepEqual(opRasterpunt({ x: 23, y: 26 }, 16), { x: 16, y: 32 });
  assert.deepEqual(opRasterpunt({ x: 23, y: 26 }, 10), { x: 20, y: 30 });
  assert.deepEqual(opRasterpunt({ x: -4, y: 0 }, 10), { x: -0, y: 0 });
});

test("opRasterVoor: een verplicht raster wint van de voorkeur", async () => {
  const { opRasterVoor } = await import("./raster.js");
  assert.equal(opRasterVoor({ rasterVast: true }, false), true);
  assert.equal(opRasterVoor({}, true), true);
  assert.equal(opRasterVoor({}, false), false);
  assert.equal(opRasterVoor(null, false), false);
});
