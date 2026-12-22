// @ts-check
/**
 * Het voorbeeldproject Schematics (docs/schematics/bouw.mjs): meer schema's in één project. Elk schema
 * moet daar net zo rekenen als los. Twee dingen gingen mis (SIMSCH, 16-12): de verwijzing van een chip
 * naar zijn definitie werd niet mee omgezet, en het scherm vroeg om knopen uit andere schema's.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { bouwProject } from "../../../../../../docs/schematics/bouw.mjs";
import { VOORBEELDEN } from "../voorbeelden/schakelingen.js";
import { spiceBereik } from "../spice.js";
import { simulatieNetlijst } from "./transient.js";
import { maakLive } from "./live.js";

const { elements, diagrams } = bouwProject().profielen.schakeling05;
const h = (id) => id.replace(/[:@]/g, "_");
const apparaten = (tekst) => tekst.split("\n").filter((r) => /^[A-Z]/.test(r)).length;

test("project Schematics: elke chip vindt zijn definitie", () => {
  const los = Object.values(elements).filter((e) => e.data?.definitie && !elements[e.data.definitie.elementId]).map((e) => e.id);
  assert.deepEqual(los, []);
});

test("project Schematics: elk schema geeft dezelfde onderdelen, knopen en voedingen als los", () => {
  for (const v of VOORBEELDEN) {
    const los = simulatieNetlijst(v.elements, { duur: 1, ...spiceBereik({ elements: v.elements, diagrams: Object.fromEntries([v.diagram, ...(v.binnen || [])].map((d) => [d.id, d])) }, v.diagram.id) });
    const n = simulatieNetlijst(elements, { duur: 1, ...spiceBereik({ elements, diagrams }, h(v.diagram.id)) });
    assert.equal(apparaten(n.tekst), apparaten(los.tekst), `${v.id}: onderdelen`);
    assert.equal(new Set(Object.values(n.knoopVan)).size, new Set(Object.values(los.knoopVan)).size, `${v.id}: knopen`);
    assert.equal(n.voedingen.length, los.voedingen.length, `${v.id}: voedingen`);
  }
});

test("project Schematics: de stem draait live tussen de andere schema's", () => {
  const n = simulatieNetlijst(elements, { duur: 1, ...spiceBereik({ elements, diagrams }, "vb_stem_diagram") });
  const knopen = [...new Set(Object.values(n.knoopVan))].filter((k) => k && k !== "0");
  const live = maakLive(n.tekst, { knopen, stap: 1 / 48000 });
  live.verder(480);
  assert.equal(live.teller().nietGeconvergeerd, 0);
});
