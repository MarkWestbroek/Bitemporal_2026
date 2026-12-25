import test from "node:test";
import assert from "node:assert/strict";
import { gevoedeKnopen, jacksDoorBron, standMetBron, plugErin, penVan } from "./simulatieJack.js";

const JACKS = [
  { id: "j1", naam: "J1", soort: "jack", plug: false, pen: "T", knoop: "IN" },
  { id: "j3#TOP", element: "j3", naam: "J3 boven", soort: "jack", plug: false, pen: "T_TOP", knoop: "Send" },
  { id: "j3#BOT", element: "j3", naam: "J3 onder", soort: "jack", plug: true, pen: "T_BOT", knoop: null },
  { id: "p1", naam: "P1", soort: "potmeter", pos: 0.5 },
];

test("gevoedeKnopen: de toon altijd, de poorten alleen bij live", () => {
  const poorten = { gate: "GATE", cv: null, cutoff: null, mod: null };
  assert.deepEqual([...gevoedeKnopen({ invoer: { knoop: "IN" }, live: false, poorten })], ["in"]);
  assert.deepEqual([...gevoedeKnopen({ invoer: { knoop: "IN" }, live: true, poorten })].sort(), ["gate", "in"]);
  assert.equal(gevoedeKnopen({ invoer: null, live: false, poorten }).size, 0);
});

test("jacksDoorBron: alleen jacks met een bron op de knoop van hun tip, hoofdletters tellen niet", () => {
  assert.deepEqual(jacksDoorBron(JACKS, new Set(["in"])), ["j1"]);
  assert.deepEqual(jacksDoorBron(JACKS, new Set(["send", "in"])), ["j1", "j3#TOP"]);
  // Een tip die nergens aan hangt (knoop null) en een potmeter doen niet mee.
  assert.deepEqual(jacksDoorBron(JACKS, new Set(["null", ""])), []);
});

test("standMetBron: zet de plug erin zonder de stand van de gebruiker te veranderen", () => {
  const stand = { p1: { pos: 0.3 }, j1: { plug: false } };
  const uit = standMetBron(stand, ["j1", "j3#TOP"]);
  assert.deepEqual(uit, { p1: { pos: 0.3 }, j1: { plug: true }, "j3#TOP": { plug: true } });
  assert.deepEqual(stand, { p1: { pos: 0.3 }, j1: { plug: false } });
  assert.equal(standMetBron(stand, []), stand);
});

test("plugErin: door de gebruiker of door een bron", () => {
  assert.equal(plugErin(JACKS[0], []), false);
  assert.equal(plugErin(JACKS[0], ["j1"]), true);
  assert.equal(plugErin(JACKS[2], []), true);
});

test("penVan: de pen van de tip, bij een dubbele jack op het echte element", () => {
  const elements = {
    j3: { naam: "J3" },
    a: { naam: "T_TOP", data: { randVan: "j3" } },
    b: { naam: "t_bot", data: { randVan: "j3" } },
    c: { naam: "T_TOP", data: { randVan: "j9" } },
  };
  assert.equal(penVan(elements, JACKS[1]), "a");
  assert.equal(penVan(elements, JACKS[2]), "b");
  assert.equal(penVan(elements, JACKS[0]), null);
  // Lege pennamen (KiCad): de pen is dan zijn nummer; een naam gaat voor.
  const kaal = { j1: { naam: "J1" }, x: { naam: "", data: { randVan: "j1", nummer: "3" } }, y: { naam: "3", data: { randVan: "j1", nummer: "9" } } };
  assert.equal(penVan({ j1: kaal.j1, x: kaal.x }, { id: "j1", pen: "3" }), "x");
  assert.equal(penVan(kaal, { id: "j1", pen: "3" }), "y");
});
