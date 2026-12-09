// taakbalkTekst.test.js — de knoptekst van een connectortype, ook zonder korte naam.
// Run: node --import ./test/register-aliases.mjs --test src/studio/activities/taakbalkTekst.test.js

import test from "node:test";
import assert from "node:assert/strict";
import { knopTekst } from "./taakbalkTekst.js";

test("knopTekst: het label volstaat als het met de korte naam begint; een glyph blijft voorvoegsel", () => {
  assert.equal(knopTekst({ id: "compositie", label: "Compositie", kort: "Compositie" }), "Compositie");
  assert.equal(knopTekst({ id: "bediening", label: "Bediening (serving)", kort: "Bediening" }), "Bediening (serving)");
  assert.equal(knopTekst({ id: "x", label: "Compositie", kort: "◆" }), "◆ Compositie");
  assert.equal(knopTekst({ id: "x", label: "Afkorting", kort: "Afk." }), "Afkorting");
});

test("knopTekst: een eigen knoplabel gaat voor op korte naam en label", () => {
  assert.equal(knopTekst({ id: "aansluiting", label: "Aansluiting", kort: "Draad", knopLabel: "Draad" }), "Draad");
  assert.equal(knopTekst({ id: "aansluiting", label: "Aansluiting", kort: "Draad", knopLabel: "  " }), "Draad Aansluiting", "leeg telt niet");
});

test("knopTekst: zonder korte naam het label, zonder label het id; nooit een fout", () => {
  assert.equal(knopTekst({ id: "draad", label: "Draad" }), "Draad");
  assert.equal(knopTekst({ id: "draad", label: "Draad", kort: "" }), "Draad");
  assert.equal(knopTekst({ id: "draad", kort: "dr" }), "draad", "het id als label; het begint al met de korte naam");
  assert.equal(knopTekst({ id: "draad", kort: "~" }), "~ draad");
  assert.equal(knopTekst({ kort: "~" }), "~");
  assert.equal(knopTekst({ id: "draad" }), "draad");
  assert.equal(knopTekst({}), "");
  assert.equal(knopTekst(null), "");
});
