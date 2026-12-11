// binnenwerk.test.js — de binnenkant van een onderdeeldefinitie (1.13.0): poorten uit de lijst,
// doorklik vanaf een geplaatst onderdeel, en de voorbeelden NE555 en 7805.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bibliotheek/binnenwerk.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { maakBinnenkant, poortenVan, binnenkantId } from "./binnenwerk.js";
import { binnenwerkVoorbeelden } from "./voorbeelden.js";
import { binnenkantPlan, elementSleutel } from "./mappen.js";
import { DEFINITIE_TYPE, stempel, controleerDefinitie } from "./definitie.js";
import { werkBij } from "./bijwerken.js";
import { onderdeelMetDelen } from "../plaats.js";
import { netlijstVan, controleerNet, controleerPootje } from "../controle.js";
import { elementTypes } from "../descriptor.js";

const def = (velden, data = {}) => ({
  id: "d1",
  naam: "CHIP",
  elementType: DEFINITIE_TYPE,
  data: { onderdeeltype: "ic", versie: "1", ...data },
  compartimenten: [{ compartmentType: "pootjes", velden: velden.map(([uuid, nummer, naam, extra = {}]) => ({ naam, data: { uuid, nummer, ...extra } })) }],
});

test("binnenkant maken: een diagram met elk zichtbaar pootje als poort; de definitie wijst ernaar", () => {
  const d = def([["a", "1", "IN"], ["b", "2", "UIT"], ["c", "3", "VSS", { verborgen: true }]]);
  const uit = /** @type {any} */ (maakBinnenkant(d, { elements: { d1: d }, diagrams: {} }));
  assert.ok(uit.nieuw);
  assert.equal(uit.diagramId, binnenkantId(d));
  assert.equal(uit.zet.d1.data.gedragDiagramId, "d1:binnen");
  const poorten = Object.values(uit.zet).filter((e) => e.elementType === "pootje");
  assert.deepEqual(poorten.map((p) => [p.naam, p.data.randVan, p.data.definitieVeld]), [["IN", "d1", "a"], ["UIT", "d1", "b"]]);
  assert.equal(uit.diagrammen["d1:binnen"].nodes.length, 2);
  assert.equal(uit.diagrammen["d1:binnen"].diagramType, "schakeling");
});

test("binnenkant bijwerken: een nieuw pootje komt erbij, een hernoemd houdt zijn poort; niets nieuw = null", () => {
  const d = def([["a", "1", "IN"], ["b", "2", "UIT"]]);
  const eerst = /** @type {any} */ (maakBinnenkant(d, { elements: { d1: d }, diagrams: {} }));
  let elements = { ...eerst.zet };
  let diagrams = { ...eerst.diagrammen };
  assert.equal(maakBinnenkant(elements.d1, { elements, diagrams }), null);
  const d2 = { ...elements.d1, compartimenten: [{ compartmentType: "pootjes", velden: [{ naam: "INGANG", data: { uuid: "a", nummer: "1" } }, { naam: "UIT", data: { uuid: "b", nummer: "2" } }, { naam: "EN", data: { uuid: "e", nummer: "3" } }] }] };
  elements = { ...elements, d1: d2 };
  const na = /** @type {any} */ (maakBinnenkant(d2, { elements, diagrams }));
  assert.equal(na.nieuw, false);
  assert.equal(na.zet["d1:poort:a"].naam, "INGANG");
  assert.ok(na.zet["d1:poort:e"]);
  assert.equal(na.diagrammen["d1:binnen"].nodes.length, 3);
  assert.equal(poortenVan(d2, { ...elements, ...na.zet }).length, 3);
});

test("een geplaatst onderdeel neemt de binnenkant over (doorklik); bestaande definities houden hun stempel", () => {
  const zonder = def([["a", "1", "IN"]]);
  const met = { ...zonder, data: { ...zonder.data, gedragDiagramId: "d1:binnen" } };
  assert.notEqual(stempel(zonder), stempel(met));
  assert.equal(stempel(zonder), stempel(def([["a", "1", "IN"]])));
  const g = /** @type {any} */ (onderdeelMetDelen({ id: "U1", elementType: "ic", data: { definitie: { profielId: "schakeling05", elementId: "d1" } } }, { x: 0, y: 0 }, { d1: met }));
  assert.equal(g.element.data.gedragDiagramId, "d1:binnen");
  // Bijwerken na het maken van de binnenkant: het onderdeel krijgt haar alsnog.
  const oud = /** @type {any} */ (onderdeelMetDelen({ id: "U2", elementType: "ic", data: { definitie: { profielId: "schakeling05", elementId: "d1" } } }, { x: 0, y: 0 }, { d1: zonder }));
  const elements = { d1: met, U2: oud.element, ...Object.fromEntries(oud.pootjes.map((p) => [p.element.id, p.element])) };
  const w = /** @type {any} */ (werkBij(elements.U2, { elements, diagrams: {} }));
  assert.equal(w.zet.U2.data.gedragDiagramId, "d1:binnen");
  // De eigenschap op het onderdeel is een doorklik.
  const onderdeel = elementTypes.find((t) => t.id === "onderdeel");
  assert.ok(onderdeel.properties.some((p) => p.key === "gedragDiagramId" && p.betekenis === "verwijzing"));
  assert.ok(elementTypes.find((t) => t.id === DEFINITIE_TYPE).acties.some((a) => a.id === "binnenkant-maken"));
});

test("de binnenkant komt in de map van haar definitie", () => {
  const plaatsing = { [elementSleutel("schakeling05", "d1")]: "m1" };
  const elements = { d1: { ...def([]), data: { gedragDiagramId: "d1:binnen" } } };
  assert.deepEqual(binnenkantPlan({ plaatsing, profielId: "schakeling05", elements, diagrams: { "d1:binnen": {} } }), { m1: ["schakeling05::d1:binnen"] });
  assert.deepEqual(binnenkantPlan({ plaatsing: { ...plaatsing, "schakeling05::d1:binnen": "m1" }, profielId: "schakeling05", elements, diagrams: { "d1:binnen": {} } }), {});
});

test("voorbeelden: NE555 en 7805 met binnenwerk; elk pootje een poort met een draad naar binnen, de netten kloppen", () => {
  const { elements, diagrams, definities } = binnenwerkVoorbeelden();
  assert.deepEqual(definities.map((d) => d.definitieId), ["def_ne555", "def_7805"]);
  for (const { definitieId, diagramId } of definities) {
    const d = elements[definitieId];
    assert.equal(d.data.gedragDiagramId, diagramId);
    assert.deepEqual(controleerDefinitie(d).filter((m) => m.niveau === "fout"), []);
    const poorten = poortenVan(d, elements);
    assert.equal(poorten.length, d.compartimenten[0].velden.length);
    const opDiagram = new Set(diagrams[diagramId].nodes.map((n) => n.elementId));
    for (const p of poorten) assert.ok(opDiagram.has(p.id), `${p.naam} staat op de binnenkant`);
  }
  // Elke poort hangt aan een net (in de netlijst als "<definitie>:<nummer>"); geen fouten.
  const netlijst = netlijstVan(elements);
  const leden = new Set(netlijst.flatMap((n) => n.leden));
  for (const { definitieId } of definities) {
    const d = elements[definitieId];
    for (const v of d.compartimenten[0].velden) assert.ok(leden.has(`${d.naam}:${v.data.nummer}`), `${d.naam}:${v.naam} hangt aan een net`);
  }
  for (const el of Object.values(elements)) {
    if (["net", "aarde", "voeding"].includes(el.elementType)) assert.deepEqual(controleerNet(el, { elements }).filter((m) => m.niveau === "fout"), [], el.id);
    if (el.elementType === "pootje") assert.deepEqual(controleerPootje(el, { elements }).filter((m) => m.niveau === "fout"), [], el.id);
  }
  // De 555: de drempel van 2/3 VCC (CTRL) ligt tussen R1 en R2 en gaat naar de min van de
  // bovenste comparator; THR naar zijn plus.
  const netMet = (lid) => netlijst.find((n) => n.leden.includes(lid))?.leden || [];
  assert.deepEqual(netMet("NE555:5"), ["NE555:5", "R1:2", "R2:1", "U1:2"]);
  assert.deepEqual(netMet("NE555:6"), ["NE555:6", "U1:3"]);
  assert.deepEqual(netMet("NE555:2"), ["NE555:2", "U2:2"]);
});
