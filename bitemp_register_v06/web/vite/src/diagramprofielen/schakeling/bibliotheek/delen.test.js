// delen.test.js — meerdelige onderdelen (1.14.0): behuizing en delen, wie de pootjes heeft,
// gedeelde pootjes, het volgende deel plaatsen, controle en meehernoemen.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bibliotheek/delen.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { alsDeelVanNieuweBehuizing, opDiagram, plaatsVolgendDeel, controleerBehuizing, hernoemDelen, delenVan, volgendeEenheid } from "./delen.js";
import { DEFINITIE_TYPE, isMeerdelig, eenhedenVan, pootjesVanDeel, symboolVoorOnderdeel, definitieVan } from "./definitie.js";
import { isBij, werkBij } from "./bijwerken.js";
import { leesKicadSym } from "./leesKicadSym.js";
import { elementenNaHernoeming } from "../../../diagramcore/model/hernoemen.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../../diagramcore/types/erfenis.js";
import { schakelingDiagramType } from "../descriptor.js";

/** Twee poorten (A, B), een voedingsdeel (C) en één gedeeld pootje (8, eenheid 0). */
const DEF = {
  id: "d_poort",
  naam: "POORT2",
  elementType: DEFINITIE_TYPE,
  data: { onderdeeltype: "ic", versie: "1", eenheden: 3 },
  compartimenten: [
    {
      compartmentType: "pootjes",
      velden: [
        ["1", "A", "ingang", 1], ["2", "B", "ingang", 1], ["3", "Y", "uitgang", 1],
        ["4", "A", "ingang", 2], ["5", "B", "ingang", 2], ["6", "Y", "uitgang", 2],
        ["7", "GND", "voeding in", 3], ["14", "VCC", "voeding in", 3],
        ["8", "EN", "ingang", 0],
      ].map(([nummer, naam, soort, eenheid]) => ({ naam, data: { uuid: `u${nummer}`, nummer, soort, eenheid } })),
    },
  ],
};
const verwijzing = { profielId: "schakeling05", elementId: "d_poort" };
const leeg = () => ({ elements: { d_poort: DEF }, diagrams: { d: { id: "d", nodes: [] } } });
const pootjesVan = (id, elements) => Object.values(elements).filter((e) => e.data?.randVan === id).map((e) => e.data.nummer).sort((a, b) => a - b);
const pas = (stand, w) => ({ elements: { ...stand.elements, ...w.zet }, diagrams: { ...stand.diagrams, ...w.diagrammen } });

/** Plaats zoals de hook naPlaatsen het doet: behuizing + deel A. */
function plaatsEerste() {
  const stand = leeg();
  const nieuw = { id: "U", elementType: "ic", compartimenten: [], data: { definitie: verwijzing, waarde: "POORT2" } };
  const meer = /** @type {any} */ (alsDeelVanNieuweBehuizing(nieuw, stand.elements));
  return { meer, stand: pas(stand, /** @type {any} */ (opDiagram(meer.deel, { x: 100, y: 100 }, stand, "d", { [meer.behuizing.id]: meer.behuizing }))) };
}

test("definitie: delen, en de pootjes van een deel met de gedeelde erbij", () => {
  assert.ok(isMeerdelig(DEF));
  assert.deepEqual(eenhedenVan(DEF), [1, 2, 3]);
  assert.deepEqual(pootjesVanDeel(DEF, 1).map((p) => p.nummer), ["1", "2", "3", "8"]);
  assert.deepEqual(pootjesVanDeel(DEF, 3).map((p) => p.nummer), ["7", "14", "8"]);
});

test("plaatsen: een behuizing U1 (zonder pootjes, op geen diagram) en deel U1A met de pootjes van A", () => {
  const { meer, stand } = plaatsEerste();
  const beh = stand.elements[meer.behuizing.id];
  const deel = stand.elements.U;
  assert.equal(beh.naam, "U1");
  assert.equal(beh.data.definitie.elementId, "d_poort");
  assert.equal(deel.naam, "U1A");
  assert.deepEqual([deel.data.behuizing, deel.data.eenheid, deel.data.referentie, deel.data.definitie], [beh.id, 1, "U1", undefined]);
  assert.equal(definitieVan(deel, stand.elements), DEF);
  assert.deepEqual(pootjesVan("U", stand.elements), ["1", "2", "3", "8"]);
  assert.deepEqual(pootjesVan(beh.id, stand.elements), []);
  assert.ok(!stand.diagrams.d.nodes.some((n) => n.elementId === beh.id));
  // Het symbool voor de export: dat van deel A, met de eenheid.
  const s = /** @type {any} */ (symboolVoorOnderdeel(deel, stand.elements));
  assert.equal(s.eenheid, 1);
  assert.deepEqual(s.symbool.pennen.map((p) => p[1]).sort((a, b) => a - b), ["1", "2", "3", "8"]);
  assert.ok(isBij(deel, stand.elements));
});

test("volgend deel plaatsen: B ernaast, dan het voedingsdeel C, dan niets meer", () => {
  let { meer, stand } = plaatsEerste();
  const b = /** @type {any} */ (plaatsVolgendDeel(stand.elements.U, stand, "d"));
  stand = pas(stand, b);
  const B = Object.values(stand.elements).find((e) => e.data?.eenheid === 2);
  assert.equal(B.naam, "U1B");
  assert.deepEqual(pootjesVan(B.id, stand.elements), ["4", "5", "6", "8"]);
  const nodeA = stand.diagrams.d.nodes.find((n) => n.elementId === "U");
  const nodeB = stand.diagrams.d.nodes.find((n) => n.elementId === B.id);
  assert.ok(nodeB.position.x > nodeA.position.x);
  stand = pas(stand, /** @type {any} */ (plaatsVolgendDeel(B, stand, "d")));
  const C = Object.values(stand.elements).find((e) => e.data?.eenheid === 3);
  assert.equal(C.naam, "U1C");
  assert.deepEqual(pootjesVan(C.id, stand.elements), ["7", "8", "14"]);
  assert.equal(volgendeEenheid(stand.elements[meer.behuizing.id], stand.elements), null);
  assert.equal(plaatsVolgendDeel(C, stand, "d"), null);
  assert.deepEqual(delenVan(stand.elements[meer.behuizing.id], stand.elements).map((x) => x.naam), ["U1A", "U1B", "U1C"]);
  // Bijwerken van een deel geeft dezelfde pootjes (het is bij).
  assert.ok(isBij(C, stand.elements));
  assert.ok(werkBij(C, stand));
});

test("controle van de behuizing: niet geplaatste delen (info), dubbel deel en gedeeld pootje op twee netten (fout)", () => {
  let { meer, stand } = plaatsEerste();
  const bid = meer.behuizing.id;
  assert.match(controleerBehuizing(stand.elements[bid], stand)[0].tekst, /Nog niet geplaatst: U1B, U1C/);
  stand = pas(stand, /** @type {any} */ (plaatsVolgendDeel(stand.elements.U, stand, "d")));
  const B = Object.values(stand.elements).find((e) => e.data?.eenheid === 2);
  // Pootje 8 (gedeeld) van A aan net N1, van B aan net N2: fout.
  const p8A = Object.values(stand.elements).find((e) => e.data?.randVan === "U" && e.data.nummer === "8");
  const p8B = Object.values(stand.elements).find((e) => e.data?.randVan === B.id && e.data.nummer === "8");
  const els = {
    ...stand.elements,
    N1: { id: "N1", elementType: "net", data: {} }, N2: { id: "N2", elementType: "net", data: {} },
    w1: { id: "w1", elementType: "draad", source: p8A.id, target: "N1", data: {} }, w2: { id: "w2", elementType: "draad", source: p8B.id, target: "N2", data: {} },
  };
  const m = controleerBehuizing(els[bid], { elements: els });
  assert.ok(m.some((x) => x.niveau === "fout" && /Pootje 8 is gedeeld/.test(x.tekst)));
  // Op hetzelfde net: goed.
  const goed = { ...els, w2: { ...els.w2, target: "N1" } };
  assert.ok(!controleerBehuizing(goed[bid], { elements: goed }).some((x) => x.niveau === "fout"));
  // Een tweede deel A: fout.
  const dubbel = { ...stand.elements, X: { id: "X", naam: "U1A", elementType: "ic", data: { behuizing: bid, eenheid: 1 } } };
  assert.ok(controleerBehuizing(dubbel[bid], { elements: dubbel }).some((x) => x.niveau === "fout" && /Deel A staat er 2 keer/.test(x.tekst)));
});

test("hernoemen van de behuizing: de delen heten mee (via de hook naHernoemen van de motor)", () => {
  let { meer, stand } = plaatsEerste();
  stand = pas(stand, /** @type {any} */ (plaatsVolgendDeel(stand.elements.U, stand, "d")));
  const dt = kopieVoorNormalisatie(schakelingDiagramType);
  normaliseerErfenis(dt);
  const na = elementenNaHernoeming(stand.elements, dt, meer.behuizing.id, "U3");
  assert.deepEqual(delenVan(na[meer.behuizing.id], na).map((x) => [x.naam, x.data.referentie]), [["U3A", "U3"], ["U3B", "U3"]]);
  assert.equal(na[meer.behuizing.id].data.referentie, "U3");
  assert.equal(hernoemDelen({ id: "los", naam: "U9", data: {} }, { elements: na }), null);
});

// Zelf geschreven in het formaat van KiCad: twee poorten en een voedingsdeel, met een gedeeld pootje.
const pin = (soort, x, y, hoek, naam, nummer) => `(pin ${soort} line (at ${x} ${y} ${hoek}) (length 2.54) (name "${naam}" (effects (font (size 1.27 1.27)))) (number "${nummer}" (effects (font (size 1.27 1.27)))))`;
const LIB = `(kicad_symbol_lib (version 20251024) (generator "proef")
  (symbol "TWEE" (property "Reference" "U" (at 0 0 0)) (property "Value" "TWEE" (at 0 0 0))
    (symbol "TWEE_0_1" ${pin("input", -5.08, -2.54, 0, "EN", "8")})
    (symbol "TWEE_1_1" (polyline (pts (xy -2.54 2.54) (xy 2.54 0) (xy -2.54 -2.54)) (stroke (width 0.254) (type default)) (fill (type background))) ${pin("input", -5.08, 0, 0, "A", "1")} ${pin("output", 5.08, 0, 180, "Y", "3")})
    (symbol "TWEE_2_1" (polyline (pts (xy -2.54 2.54) (xy 2.54 0) (xy -2.54 -2.54)) (stroke (width 0.254) (type default)) (fill (type background))) ${pin("input", -5.08, 0, 0, "A", "4")} ${pin("output", 5.08, 0, 180, "Y", "6")})
    (symbol "TWEE_3_1" ${pin("power_in", 0, 5.08, 270, "VCC", "14")} ${pin("power_in", 0, -5.08, 90, "GND", "7")})))`;

test("de lezer: gedeelde pootjes eenheid 0, per deel een tekening, het voedingsdeel gemarkeerd", () => {
  const [d] = leesKicadSym(LIB, { bibliotheek: "Proef" }).definities;
  assert.equal(d.data.eenheden, 3);
  const eenheid = Object.fromEntries(d.compartimenten[0].velden.map((v) => [v.data.nummer, v.data.eenheid]));
  assert.deepEqual(eenheid, { 8: 0, 1: 1, 3: 1, 4: 2, 6: 2, 14: 3, 7: 3 });
  assert.deepEqual(d.data.delen.map((x) => [x.eenheid, x.naam, !!x.voeding]), [[1, "A", false], [2, "B", false], [3, "C", true]]);
  assert.deepEqual(d.data.delen[0].symbool.pennen.map((p) => p[1]).sort(), ["1", "3", "8"]);
  assert.ok(d.data.delen[0].symbool.vormen.length >= 1);
});
