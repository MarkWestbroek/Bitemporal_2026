// runModeldelen.test.js — waar een run van een schakeling op draaide en wat hij opleverde.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/runModeldelen.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { schemaSubject, standenSubject, uitkomstAlsCsv } from "./runModeldelen.js";
import { spiceBereik } from "./spice.js";
import { jcs } from "../../transformatie/jcs.js";
import { VOORBEELDEN } from "./voorbeelden/schakelingen.js";

const dimmer = VOORBEELDEN.find((v) => v.id === "led-dimmer");
const bereik = (v) => spiceBereik({ elements: v.elements, diagrams: { [v.diagram.id]: v.diagram } }, v.diagram.id).onderdelen;

test("het schema als subject: onderdelen, pootjes, draden en netten; in vaste volgorde", () => {
  const s = schemaSubject(dimmer.elements, bereik(dimmer));
  const soorten = Object.values(s.elements).reduce((n, e) => ({ ...n, [e.elementType]: (n[e.elementType] || 0) + 1 }), {});
  assert.equal(soorten.schakelaar, 1);
  assert.equal(soorten.potmeter, 1);
  assert.equal(soorten.led, 1);
  assert.equal(soorten.pootje, 9); // 2 + 3 + 2 + 2
  assert.equal(soorten.draad, 9);
  assert.equal(soorten.voeding, 1);
  assert.equal(soorten.aarde, 1);
  assert.deepEqual(Object.keys(s.elements), Object.keys(s.elements).slice().sort());
  // Dezelfde schakeling in een andere volgorde opgebouwd geeft dezelfde tekst (en dus dezelfde hash).
  const omgekeerd = Object.fromEntries(Object.entries(dimmer.elements).reverse());
  assert.equal(jcs(schemaSubject(omgekeerd, bereik(dimmer))), jcs(s));
});

test("een ander onderdeel verandert het subject; een onderdeel buiten het bereik niet", () => {
  const basis = jcs(schemaSubject(dimmer.elements, bereik(dimmer)));
  const r1 = Object.keys(dimmer.elements).find((k) => k.endsWith(":R1"));
  const anders = { ...dimmer.elements, [r1]: { ...dimmer.elements[r1], data: { ...dimmer.elements[r1].data, waarde: "470" } } };
  assert.notEqual(jcs(schemaSubject(anders, bereik(dimmer))), basis);
  const erbij = { ...dimmer.elements, los: { id: "los", naam: "R99", elementType: "weerstand", data: { waarde: "1k" } } };
  assert.equal(jcs(schemaSubject(erbij, bereik(dimmer))), basis);
});

test("de standen op naam, en de uitkomst als CSV", () => {
  assert.equal(standenSubject([]), null);
  assert.deepEqual(standenSubject([{ naam: "S1", soort: "schakelaar", dicht: true }, { naam: "P1", soort: "potmeter", pos: 0.25 }]), {
    P1: { soort: "potmeter", pos: 0.25 },
    S1: { soort: "schakelaar", dicht: true },
  });
  assert.equal(uitkomstAlsCsv({ tijd: [0, 0.001], vectoren: { "v(n1)": [5, 4.93333333], "i(@dd1[id])": [0, 0.0127812345] } }), "tijd,i(@dd1[id]),v(n1)\n0,0,5\n0.001,0.0127812,4.93333\n");
});
