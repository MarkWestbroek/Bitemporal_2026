import { test } from "node:test";
import assert from "node:assert/strict";
import { midiNaarHz, nootNaam, verwerkMidi } from "./simulatieMidi.js";

test("midi: noot naar toonhoogte en naam", () => {
  assert.equal(midiNaarHz(69), 440);
  assert.ok(Math.abs(midiNaarHz(60) - 261.63) < 0.01);
  assert.equal(nootNaam(60), "C4");
  assert.equal(nootNaam(70), "A#4");
});

test("midi: de laatst ingedrukte toets klinkt, loslaten valt terug of wordt stil", () => {
  let r = verwerkMidi([], [0x90, 60, 100]);
  assert.deepEqual(r, { ingedrukt: [60], noot: 60 });
  r = verwerkMidi(r.ingedrukt, [0x91, 64, 80]); // ander kanaal telt ook
  assert.deepEqual(r, { ingedrukt: [60, 64], noot: 64 });
  r = verwerkMidi(r.ingedrukt, [0x80, 64, 0]);
  assert.deepEqual(r, { ingedrukt: [60], noot: 60 });
  r = verwerkMidi(r.ingedrukt, [0x90, 60, 0]); // note-on met kracht 0 = loslaten
  assert.deepEqual(r, { ingedrukt: [], noot: null });
  assert.equal(verwerkMidi([], [0xb0, 1, 64]), null); // een draaiknop (CC) is geen toets
});
