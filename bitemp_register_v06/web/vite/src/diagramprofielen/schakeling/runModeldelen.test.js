// runModeldelen.test.js — waar een run van een schakeling op draaide en wat hij opleverde.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/runModeldelen.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { chipsBewaren, diagramSubject, diagramUitSubject, schemaSubject, standenSubject, uitkomstAlsCsv } from "./runModeldelen.js";
import { spiceBereik } from "./spice.js";
import { digitaleChips } from "./digitaleChips.js";
import { simulatieNetlijst } from "./simulatie/transient.js";
import { teller4017 } from "./voorbeelden/toestandsdiagrammen.js";
import { leesToestandsmachine } from "../../simulatie/toestandsmachine.js";
import { vertaalNaarJs } from "../../simulatie/toestandsmachineNaarJs.js";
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
  assert.deepEqual(standenSubject([{ naam: "J3 onder", soort: "jack", plug: true }]), { "J3 onder": { soort: "jack", plug: true } });
  assert.deepEqual(standenSubject([{ naam: "S1", soort: "schakelaar", dicht: true }, { naam: "P1", soort: "potmeter", pos: 0.25 }]), {
    P1: { soort: "potmeter", pos: 0.25 },
    S1: { soort: "schakelaar", dicht: true },
  });
  assert.equal(uitkomstAlsCsv({ tijd: [0, 0.001], vectoren: { "v(n1)": [5, 4.93333333], "i(@dd1[id])": [0, 0.0127812345] } }), "tijd,i(@dd1[id]),v(n1)\n0,0,5\n0.001,0.0127812,4.93333\n");
});

/** De sequencer met een definitie voor de 4017 die naar dit diagram wijst, vertaald voor de motor. */
function sequencerChips(ref, model = teller4017()) {
  const elements = structuredClone(VOORBEELDEN.find((x) => x.id === "sequencer").elements);
  elements.def = { id: "def", naam: "CD4017", elementType: "onderdeeldefinitie", compartimenten: [], data: { toestandsdiagram: ref, schmitt: "clk" } };
  Object.values(elements).find((e) => e.data?.waarde === "CD4017").data.definitie = "def";
  const r = digitaleChips(elements, simulatieNetlijst(elements, { duur: 1 }).tekst, () => model);
  return { meldingen: r.meldingen, bronnen: r.bronnen, vertaald: r.chips };
}
const REF = { projectId: "bieb", profielId: "statemachine05", diagramId: "gedrag-4017" };

test("chips uit een toestandsdiagram: het diagram als modeldeel, en een overzicht met de vertaling", () => {
  const chips = sequencerChips(REF);
  const { modeldelen, overzicht } = chipsBewaren(chips);
  assert.equal(modeldelen.length, 1);
  const { subject, ...deel } = modeldelen[0];
  assert.deepEqual(deel, { rol: "onderdeeldefinitie", naam: "CD4017: toestandsdiagram", onderwerp: "gedrag-4017", herkomst: "project bieb" });
  // Uit het bewaarde diagram is precies dezelfde chip te maken: zo is de run na te rekenen.
  const { lees, uit, js } = chips.vertaald.CNT4017;
  const opnieuw = vertaalNaarJs(leesToestandsmachine(diagramUitSubject(JSON.parse(jcs(subject))), "gedrag-4017").machine, { lees, uit });
  assert.equal(opnieuw.js, js);
  const [c] = overzicht.uitDiagram;
  assert.deepEqual([c.subcircuit, c.onderdeel, c.toestandsdiagram, c.schmitt, c.vertaling.js], ["CNT4017", "U1", REF, ["clk"], js]);
  assert.deepEqual(overzicht.meldingen, []);
});

test("een toestandsdiagram als subject: schuiven verandert niets, een andere guard wel", () => {
  const basis = jcs(diagramSubject(teller4017(), "gedrag-4017"));
  const geschoven = teller4017();
  geschoven.diagrams["gedrag-4017"].nodes.forEach((n) => { n.x = 999; n.position = { x: 1, y: 2 }; });
  geschoven.elements.los = { id: "los", naam: "Elders", elementType: "toestand", data: {} };
  assert.equal(jcs(diagramSubject(geschoven, "gedrag-4017")), basis);
  const anders = teller4017();
  Object.values(anders.elements).find((e) => e.elementType === "transitie" && e.data?.trigger).data.guard = "cken";
  assert.notEqual(jcs(diagramSubject(anders, "gedrag-4017")), basis);
});

test("geen chips: niets te bewaren; alleen een melding: wel een overzicht, geen modeldeel", () => {
  for (const leeg of [null, undefined, { uitDiagram: {}, meldingen: [] }]) assert.deepEqual(chipsBewaren(leeg), { modeldelen: [], overzicht: null });
  const r = chipsBewaren(sequencerChips(REF, null));
  assert.deepEqual(r.modeldelen, []);
  assert.match(r.overzicht.meldingen[0].reden, /niet gevonden/);
});
