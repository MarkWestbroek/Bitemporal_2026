// mappen.test.js — de onderdeeldefinities in de map Bibliotheek van de projectboom.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bibliotheek/mappen.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { bibliotheekPlan, mapPad, elementSleutel, BIBLIOTHEEK_MAP } from "./mappen.js";

const def = (id, libId) => ({ id, elementType: "onderdeeldefinitie", data: libId ? { bibliotheek: libId } : {} });
const ELEMENTS = {
  a: def("a", "Timer:NE555P"),
  b: def("b", "Timer:ICM7555"),
  c: def("c", "Custom:TL074"),
  d: def("d", null),
  U1: { id: "U1", elementType: "ic", data: {} },
};
const teller = () => {
  let n = 0;
  return () => `m${++n}`;
};

test("mapPad: Bibliotheek en de bibliotheek uit het lib_id", () => {
  assert.deepEqual(mapPad(ELEMENTS.a), [BIBLIOTHEEK_MAP, "Timer"]);
  assert.deepEqual(mapPad(ELEMENTS.d), [BIBLIOTHEEK_MAP]);
});

test("leeg project: Bibliotheek met submappen per bibliotheek; alleen definities", () => {
  const plan = bibliotheekPlan({ profielId: "schakeling05", elements: ELEMENTS, maakId: teller() });
  assert.deepEqual(plan.nieuweMappen, [
    { naam: "Bibliotheek", ouderId: null, mapId: "m1" },
    { naam: "Timer", ouderId: "m1", mapId: "m2" },
    { naam: "Custom", ouderId: "m1", mapId: "m3" },
  ]);
  assert.deepEqual(plan.keysPerMap, {
    m2: [elementSleutel("schakeling05", "a"), elementSleutel("schakeling05", "b")],
    m3: [elementSleutel("schakeling05", "c")],
    m1: [elementSleutel("schakeling05", "d")],
  });
  assert.equal(plan.geplaatst, 4);
});

test("bestaande mappen worden hergebruikt; wat al ergens staat blijft daar", () => {
  const mappen = { B: { naam: "Bibliotheek", ouderId: null }, T: { naam: "Timer", ouderId: "B" }, X: { naam: "Mijn spul", ouderId: null } };
  const plaatsing = { [elementSleutel("schakeling05", "a")]: "X" };
  const plan = bibliotheekPlan({ mappen, plaatsing, profielId: "schakeling05", elements: ELEMENTS, maakId: teller() });
  assert.deepEqual(plan.nieuweMappen, [{ naam: "Custom", ouderId: "B", mapId: "m1" }]);
  assert.deepEqual(plan.keysPerMap, { T: [elementSleutel("schakeling05", "b")], m1: [elementSleutel("schakeling05", "c")], B: [elementSleutel("schakeling05", "d")] });
});

test("een plaatsing in een map die niet meer bestaat telt niet; ids beperkt het plan", () => {
  const plaatsing = { [elementSleutel("schakeling05", "a")]: "weg" };
  const plan = bibliotheekPlan({ plaatsing, profielId: "schakeling05", elements: ELEMENTS, ids: ["a", "U1"], maakId: teller() });
  assert.equal(plan.geplaatst, 1);
  assert.deepEqual(Object.values(plan.keysPerMap), [[elementSleutel("schakeling05", "a")]]);
});
