// buitenlabel.test.js — het buitenlabel van een randelement staat aan de buitenkant van de gastheer.
import test from "node:test";
import assert from "node:assert/strict";
import { buitenlabelZijde } from "./buitenlabel.js";

const taak = { w: 100, h: 80 };
const timer = { w: 26, h: 26 };

test("buitenlabelZijde: de rand van de gastheer waar het randelement op zit", () => {
  assert.equal(buitenlabelZijde({ x: 60, y: -13 }, timer, taak), "boven");
  assert.equal(buitenlabelZijde({ x: 60, y: 67 }, timer, taak), "onder");
  assert.equal(buitenlabelZijde({ x: -13, y: 30 }, timer, taak), "links");
  assert.equal(buitenlabelZijde({ x: 87, y: 30 }, timer, taak), "rechts");
});

test("buitenlabelZijde: op een hoek wint onder, dan boven; zonder gastheer onder", () => {
  assert.equal(buitenlabelZijde({ x: 87, y: 67 }, timer, taak), "onder");
  assert.equal(buitenlabelZijde({ x: 87, y: -13 }, timer, taak), "boven");
  assert.equal(buitenlabelZijde({ x: 0, y: 0 }, timer, null), "onder");
  assert.equal(buitenlabelZijde(null, timer, taak), "onder");
});
