// bijwerken.test.js — een onderdeel met een definitie plaatsen, bijwerken en draaien (stap 2 en 3).
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bibliotheek/bijwerken.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { werkBij, werkAllesBij, isBij, verschilMetDefinitie, controleerPootjeTegenDefinitie, controleerOnderdeelTegenDefinitie } from "./bijwerken.js";
import { DEFINITIE_TYPE, stempel } from "./definitie.js";
import { onderdeelMetDelen, draaiOnderdeel, symboolVoor, standaardSymbool } from "../plaats.js";
import { elementTypes, schakelingDiagramType } from "../descriptor.js";

/** Een definitie met pootjes `[uuid, nummer, naam, soort?]`. */
const definitie = (pootjes, data = {}) => ({
  id: "def555",
  naam: "NE555",
  elementType: DEFINITIE_TYPE,
  data: { onderdeeltype: "ic", versie: 1, ...data },
  compartimenten: [{ compartmentType: "pootjes", velden: pootjes.map(([uuid, nummer, naam, soort]) => ({ naam, fieldType: "pootje", data: { uuid, nummer, ...(soort ? { soort } : {}) } })) }],
});
const NE555 = [["u1", "1", "GND", "voeding in"], ["u2", "2", "TRIG", "ingang"], ["u3", "3", "OUT", "uitgang"], ["u4", "4", "R"], ["u5", "5", "CV"], ["u6", "6", "THR"], ["u7", "7", "DIS"], ["u8", "8", "VCC", "voeding in"]];
const verwijzing = { profielId: "schakeling05", elementId: "def555" };

/** Een schema met U1: geplaatst als standaard-IC (acht pootjes), een draad van pootje 3 naar net N1. */
function schema(def) {
  const geplaatst = /** @type {any} */ (onderdeelMetDelen({ id: "U1", elementType: "ic", data: {} }, { x: 200, y: 200 }, {}));
  const elements = {
    [def.id]: def,
    U1: { ...geplaatst.element, data: { ...geplaatst.element.data, definitie: verwijzing } },
    ...Object.fromEntries(geplaatst.pootjes.map((p) => [p.element.id, p.element])),
    N1: { id: "N1", naam: "", elementType: "net", compartimenten: [], data: {} },
    W1: { id: "W1", elementType: "draad", source: "U1_p3", target: "N1", compartimenten: [], data: {} },
  };
  const nodes = [{ elementId: "U1", position: geplaatst.positie, size: geplaatst.maat }, ...geplaatst.pootjes.map((p) => ({ elementId: p.element.id, position: p.positie, size: p.maat })), { elementId: "N1", position: { x: 400, y: 200 }, size: { width: 8, height: 8 } }];
  return { elements, diagrams: { D1: { id: "D1", nodes, edges: [] } } };
}

/** Pas een wijziging toe op een kopie van de stand. */
function pas(stand, w) {
  const elements = { ...stand.elements, ...w.zet };
  for (const id of w.wis) delete elements[id];
  return { elements, diagrams: { ...stand.diagrams, ...w.diagrammen } };
}
const pootjesVanU1 = (stand) => Object.values(stand.elements).filter((e) => e.elementType === "pootje" && e.data.randVan === "U1");

test("eerste keer bijwerken: de pootjes krijgen naam, soort en de binding aan hun veld; ids blijven", () => {
  const s0 = schema(definitie(NE555));
  assert.deepEqual(controleerOnderdeelTegenDefinitie(s0.elements.U1, s0), [{ niveau: "info", tekst: 'Definitie NE555 gekozen: kies "Bijwerken uit de bibliotheek" voor de pootjes en het symbool.' }]);
  const s1 = pas(s0, /** @type {any} */ (werkBij(s0.elements.U1, s0)));
  const p3 = s1.elements.U1_p3;
  assert.deepEqual([p3.naam, p3.data.soort, p3.data.definitieVeld, p3.data.nummer], ["OUT", "uitgang", "u3", "3"]);
  assert.equal(pootjesVanU1(s1).length, 8);
  assert.equal(s1.elements.U1.data.definitieVersie, 1);
  assert.equal(s1.elements.U1.data.definitieStempel, stempel(s1.elements.def555));
  assert.ok(isBij(s1.elements.U1, s1.elements));
  assert.deepEqual(controleerOnderdeelTegenDefinitie(s1.elements.U1, s1), []);
  // Elk pootje heeft een voorkomen op het diagram.
  const opDiagram = new Set(s1.diagrams.D1.nodes.map((n) => n.elementId));
  for (const p of pootjesVanU1(s1)) assert.ok(opDiagram.has(p.id), p.id);
});

test("de definitie verandert: hernoemd pootje houdt zijn draad, weg zonder draad gaat, nieuw komt erbij", () => {
  const s0 = schema(definitie(NE555));
  const s1 = pas(s0, /** @type {any} */ (werkBij(s0.elements.U1, s0)));
  // Pootje 3 heet nu Q en heeft nummer 30; pootje 7 vervalt; pootje 9 komt erbij.
  const nieuw = NE555.filter((p) => p[1] !== "7").map((p) => (p[0] === "u3" ? ["u3", "30", "Q", "uitgang"] : p)).concat([["u9", "9", "EXTRA"]]);
  const s2 = { ...s1, elements: { ...s1.elements, def555: definitie(nieuw) } };
  assert.equal(isBij(s2.elements.U1, s2.elements), false);
  assert.match(controleerOnderdeelTegenDefinitie(s2.elements.U1, s2)[0].tekst, /is veranderd/);
  assert.deepEqual(verschilMetDefinitie(s2.elements.U1, s2.elements), { versie: 1, vanVersie: 1, nieuw: ["9"], weg: ["7"], blijftMetDraad: [], hernoemd: ["30"] });

  const s3 = pas(s2, /** @type {any} */ (werkBij(s2.elements.U1, s2)));
  assert.equal(s3.elements.U1_p3.naam, "Q");
  assert.equal(s3.elements.U1_p3.data.nummer, "30");
  assert.equal(s3.elements.W1.source, "U1_p3"); // de draad hangt er nog aan
  assert.equal(s3.elements.U1_p7, undefined);
  assert.ok(!s3.diagrams.D1.nodes.some((n) => n.elementId === "U1_p7"));
  assert.equal(s3.elements.U1_p9.data.definitieVeld, "u9");
  assert.ok(s3.diagrams.D1.nodes.some((n) => n.elementId === "U1_p9"));
  assert.ok(isBij(s3.elements.U1, s3.elements));
});

test("een pootje met een draad dat uit de definitie verdwijnt: blijft staan en wordt gemeld", () => {
  const s0 = schema(definitie(NE555));
  const s1 = pas(s0, /** @type {any} */ (werkBij(s0.elements.U1, s0)));
  const s2 = { ...s1, elements: { ...s1.elements, def555: definitie(NE555.filter((p) => p[0] !== "u3")) } };
  assert.deepEqual(verschilMetDefinitie(s2.elements.U1, s2.elements)?.blijftMetDraad, ["3"]);
  const s3 = pas(s2, /** @type {any} */ (werkBij(s2.elements.U1, s2)));
  assert.ok(s3.elements.U1_p3, "niet stil weggehaald");
  assert.match(controleerPootjeTegenDefinitie(s3.elements.U1_p3, s3)[0].tekst, /staat niet meer in de definitie NE555/);
  assert.deepEqual(controleerPootjeTegenDefinitie(s3.elements.U1_p2, s3), []);
});

test("zonder definitie doet bijwerken niets; een verwijzing naar iets dat weg is wordt gemeld", () => {
  const s0 = schema(definitie(NE555));
  const zonder = { ...s0.elements.U1, data: { ...s0.elements.U1.data, definitie: undefined } };
  assert.equal(werkBij(zonder, s0), null);
  const weg = { ...s0, elements: { ...s0.elements, def555: undefined } };
  assert.match(controleerOnderdeelTegenDefinitie(s0.elements.U1, weg)[0].tekst, /bestaat niet/);
});

test("plaatsen met een definitie: symbool en pootjes uit de definitie, en de stempel", () => {
  const def = definitie(NE555.slice(0, 6));
  const uit = /** @type {any} */ (onderdeelMetDelen({ id: "U2", elementType: "ic", data: { definitie: verwijzing } }, { x: 0, y: 0 }, { def555: def }));
  assert.equal(uit.pootjes.length, 6);
  assert.deepEqual(uit.pootjes.find((p) => p.element.data.nummer === "2").element.data, { randVan: "U2", nummer: "2", soort: "ingang", definitieVeld: "u2" });
  assert.equal(uit.element.data.definitieStempel, stempel(def));
  // Zonder definitie: het standaardsymbool van de soort.
  assert.equal(symboolVoor({ elementType: "ic", data: {} }, {}), standaardSymbool("ic"));
});

test("draaien gebruikt het symbool uit de definitie; een onderdeel zonder stand (uit KiCad) niet", () => {
  const s0 = schema(definitie(NE555.slice(0, 6)));
  const s1 = pas(s0, /** @type {any} */ (werkBij(s0.elements.U1, s0)));
  const w = /** @type {any} */ (draaiOnderdeel(s1.elements.U1, { kwartslag: 1 }, s1, "D1"));
  assert.ok(w);
  assert.equal(w.zet.U1.data.stand.rot, 90);
  // De zes pootjes uit de definitie verhuizen mee.
  const voor = new Map(s1.diagrams.D1.nodes.map((n) => [n.elementId, n.position]));
  const verhuisd = w.diagrammen.D1.nodes.filter((n) => /^U1_p/.test(n.elementId) && JSON.stringify(n.position) !== JSON.stringify(voor.get(n.elementId)));
  assert.equal(verhuisd.length, 6);
  const uitKicad = { ...s1.elements.U1, data: { ...s1.elements.U1.data, stand: undefined } };
  assert.equal(draaiOnderdeel(uitKicad, { kwartslag: 1 }, s1, "D1"), null);
});

test("alles bijwerken op een diagram: alleen wat niet bij is, in één wijziging", () => {
  const s0 = schema(definitie(NE555));
  const w = /** @type {any} */ (werkAllesBij(s0, "D1"));
  assert.deepEqual(w.onderdelen, ["U1"]);
  const s1 = pas(s0, w);
  assert.equal(werkAllesBij(s1, "D1"), null);
});

test("descriptor: elementtype onderdeeldefinitie niet in het palet, handelingen op onderdeel en diagram", () => {
  const def = elementTypes.find((t) => t.id === DEFINITIE_TYPE);
  assert.equal(def?.inPalet, false);
  // Na de pootjes kwamen in 1.33.0 de grenswaarden erbij (grenswaarden.js).
  assert.deepEqual(def?.compartments?.[0], { id: "pootjes", label: "pootjes", fieldType: "pootje" });
  assert.ok(schakelingDiagramType.fieldTypes?.some((f) => f.id === "pootje"));
  const onderdeel = elementTypes.find((t) => t.id === "onderdeel");
  assert.ok(onderdeel?.acties?.some((a) => a.id === "bijwerken-uit-bibliotheek"));
  assert.ok(onderdeel?.properties?.some((p) => p.key === "definitie" && p.datatype === "element-verwijzing"));
  assert.ok(schakelingDiagramType.acties?.some((a) => a.id === "bijwerken-uit-bibliotheek"));
  // De bibliotheek kwam erbij in 1.8.0; latere versies van het profiel tellen ook.
  assert.match(schakelingDiagramType.versie, /^1\.(8|9|\d\d)\.\d+$|^[2-9]\./);
  // Kiezen bij plaatsen: een definitie op een schakeling wordt een onderdeel van zijn soort.
  const spec = def.hooks.neerzettenAls({ id: "d", elementType: DEFINITIE_TYPE, naam: "NE555", data: { onderdeeltype: "ic" } }, { diagramTypeId: "schakeling" });
  assert.equal(spec.elementType, "ic");
  assert.equal(spec.data.definitie.elementId, "d");
  assert.equal(def.hooks.neerzettenAls({ id: "d", elementType: DEFINITIE_TYPE }, { diagramTypeId: "iets-anders" }), null);
});
