import { test } from "node:test";
import assert from "node:assert/strict";
import { eersteNoot, isTypveld, klavierToetsen, klemOctaaf, LETTERS, maakStapel, octaafStap, toetsOp } from "./simulatieKlavier.js";
import { nootNaam } from "./simulatieMidi.js";

test("klavier: de letters A W S E D F T G Y H U J K O L lopen chromatisch vanaf C", () => {
  const namen = Object.values(LETTERS).map((i) => nootNaam(eersteNoot(4) + i));
  assert.deepEqual(namen, ["C4", "C#4", "D4", "D#4", "E4", "F4", "F#4", "G4", "G#4", "A4", "A#4", "B4", "C5", "C#5", "D5"]);
});

test("klavier: twee octaven en een C, met de letter op de goede toets; zwart ligt op wit", () => {
  const t = klavierToetsen(4);
  assert.equal(t.length, 25);
  assert.equal(t.filter((x) => !x.zwart).length, 15);
  assert.equal(t.find((x) => x.letter === "H").noot, 69);
  assert.equal(toetsOp(t, 24, 10).noot, 61); // op de rand van C en D, boven: C#
  assert.equal(toetsOp(t, 25, 80).noot, 62); // eronder: D
  assert.equal(toetsOp(t, -1, 10), null);
  assert.equal(toetsOp(t, 15 * 24, 80), null);
});

test("klavier: + en − verschuiven een octaaf, binnen C0 tot en met C9", () => {
  assert.deepEqual(["+", "=", "-", "_", "a"].map(octaafStap), [1, 1, -1, -1, 0]);
  assert.equal(klemOctaaf(-1), 0);
  assert.equal(klemOctaaf(8), 7);
  assert.equal(klavierToetsen(0)[0].noot, 12);
  assert.equal(nootNaam(klavierToetsen(7).at(-1).noot), "C9");
});

test("klavier: de laatste klinkt, over muis, letters en midi heen; loslaten valt terug", () => {
  const s = maakStapel();
  assert.equal(s.zet("toets:KeyA", 60), 60);
  assert.equal(s.zet("midi", 72), 72);
  assert.equal(s.zet("muis:1", 64), 64);
  assert.equal(s.zet("muis:1", 65), 65); // glijden naar de volgende toets
  assert.equal(s.zet("midi", null), 65);
  assert.equal(s.zet("muis:1", null), 60);
  assert.equal(s.zet("toets:KeyA", null), null);
  s.zet("midi", 50);
  s.leeg();
  assert.equal(s.nu(), null);
});

test("klavier: in een tekstveld of keuzelijst wordt getypt, bij een schuif of vinkje gespeeld", () => {
  assert.equal(isTypveld({ tagName: "INPUT", type: "text" }), true);
  assert.equal(isTypveld({ tagName: "INPUT", type: "number" }), true);
  assert.equal(isTypveld({ tagName: "SELECT" }), true);
  assert.equal(isTypveld({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(isTypveld({ tagName: "INPUT", type: "range" }), false);
  assert.equal(isTypveld({ tagName: "INPUT", type: "checkbox" }), false);
  assert.equal(isTypveld({ tagName: "BUTTON" }), false);
  assert.equal(isTypveld(null), false);
});
