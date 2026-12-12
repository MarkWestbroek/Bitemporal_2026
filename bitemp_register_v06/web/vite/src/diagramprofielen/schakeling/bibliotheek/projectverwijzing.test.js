// projectverwijzing.test.js — een onderdeeldefinitie in een gebruikt project (plan "Gebruikte
// projecten", fase 3 van OMNIUM-UI; profiel Schakeling 1.12.0).
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bibliotheek/projectverwijzing.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { DEFINITIE_TYPE, definitieRef, definitieVan, zetDefinitieBron, onderdeelVoorDefinitie, symboolVoorOnderdeel } from "./definitie.js";
import { werkBij, controleerOnderdeelTegenDefinitie } from "./bijwerken.js";
import { vastleggen } from "./vastleggen.js";
import { onderdeelMetDelen } from "../plaats.js";
import { elementTypes } from "../descriptor.js";

const DEF = {
  id: "kicad_Timer_NE555P",
  naam: "NE555P",
  elementType: DEFINITIE_TYPE,
  data: { onderdeeltype: "ic", bibliotheek: "Timer:NE555P", versie: 1 },
  compartimenten: [{ compartmentType: "pootjes", velden: [["1", "GND"], ["2", "TRIG"], ["3", "OUT"], ["4", "R"], ["5", "CV"], ["6", "THR"], ["7", "DIS"], ["8", "VCC"]].map(([nummer, naam]) => ({ naam, data: { uuid: `u${nummer}`, nummer } })) }],
};
/** De stand van het gebruikte bibliotheekproject "bib". */
const bron = (ref) => (ref.projectId === "bib" && ref.profielId === "schakeling05" ? { [DEF.id]: DEF }[ref.elementId] || null : null);

test("definitieRef: kaal id en verwijzing zonder project zijn het eigen project; met project blijft het project", () => {
  assert.deepEqual(definitieRef("d1"), { projectId: null, profielId: "schakeling05", elementId: "d1" });
  assert.deepEqual(definitieRef({ profielId: "schakeling05", elementId: "d1" }), { projectId: null, profielId: "schakeling05", elementId: "d1" });
  assert.deepEqual(definitieRef({ projectId: "bib", profielId: "schakeling05", elementId: "d1" }), { projectId: "bib", profielId: "schakeling05", elementId: "d1" });
  assert.equal(definitieRef(null), null);
});

test("neerzettenAls uit een gebruikt project: het onderdeel verwijst naar dat project", () => {
  assert.deepEqual(onderdeelVoorDefinitie(DEF, { soorten: ["ic"], projectId: "bib" }).data.definitie, { projectId: "bib", profielId: "schakeling05", elementId: DEF.id });
  const hook = elementTypes.find((t) => t.id === DEFINITIE_TYPE).hooks.neerzettenAls;
  assert.equal(hook(DEF, { diagramTypeId: "schakeling", projectId: "bib" }).data.definitie.projectId, "bib");
  assert.equal(hook(DEF, { diagramTypeId: "schakeling", projectId: null }).data.definitie.projectId, undefined);
});

test("met de definitiebron: plaatsen, symbool en bijwerken vinden de definitie in het andere project", () => {
  zetDefinitieBron(bron);
  try {
    const verwijzing = { projectId: "bib", profielId: "schakeling05", elementId: DEF.id };
    const U1 = { id: "U1", elementType: "ic", data: { definitie: verwijzing } };
    // Het werkproject heeft de definitie zelf niet.
    assert.equal(definitieVan(U1, {}), DEF);
    assert.equal(symboolVoorOnderdeel(U1, {})?.libId, "Timer:NE555P");
    const g = /** @type {any} */ (onderdeelMetDelen(U1, { x: 100, y: 100 }, {}));
    assert.equal(g.pootjes.length, 8);
    assert.equal(g.pootjes.find((p) => p.element.data.nummer === "2").element.naam, "TRIG");
    const elements = { U1: g.element, ...Object.fromEntries(g.pootjes.map((p) => [p.element.id, p.element])) };
    assert.deepEqual(controleerOnderdeelTegenDefinitie(elements.U1, { elements }), []);
    // Bijwerken werkt (de definitie wordt niet naar het werkproject gekopieerd).
    const w = /** @type {any} */ (werkBij({ ...elements.U1, data: { ...elements.U1.data, definitieVersie: null } }, { elements, diagrams: {} }));
    assert.ok(w);
    assert.equal(w.zet[DEF.id], undefined);
  } finally {
    zetDefinitieBron(null);
  }
});

test("zonder bron (project niet geladen, of de MCP): melden, niet 'verdwenen', en geen eigen kopie bij vastleggen", () => {
  const verwijzing = { projectId: "bib", profielId: "schakeling05", elementId: DEF.id };
  const U1 = { id: "U1", elementType: "ic", data: { definitie: verwijzing } };
  assert.equal(definitieVan(U1, {}), null);
  const m = controleerOnderdeelTegenDefinitie(U1, { elements: { U1 } });
  assert.equal(m[0].niveau, "info");
  assert.match(m[0].tekst, /gebruikt project/);
  const els = { U1, U1_p1: { id: "U1_p1", elementType: "pootje", naam: "1", data: { randVan: "U1", nummer: "1" } } };
  assert.equal(vastleggen(U1, { elements: els }), null);
});

test("binnenkant uit een gebruikt project: het onderdeel wijst naar het diagram mét het project (1.24.0)", () => {
  const MET = { ...DEF, data: { ...DEF.data, gedragDiagramId: "kicad_Timer_NE555P:binnen" } };
  const bronMet = (ref) => (ref.projectId === "bib" && ref.elementId === DEF.id ? MET : null);
  zetDefinitieBron(bronMet);
  try {
    const verwijzing = { projectId: "bib", profielId: "schakeling05", elementId: DEF.id };
    const g = /** @type {any} */ (onderdeelMetDelen({ id: "U1", elementType: "ic", data: { definitie: verwijzing } }, { x: 0, y: 0 }, {}));
    const verwacht = { projectId: "bib", profielId: "schakeling05", diagramId: "kicad_Timer_NE555P:binnen" };
    assert.deepEqual(g.element.data.gedragDiagramId, verwacht);
    // Bijwerken zet een oude kale id om naar de verwijzing met project.
    const elements = { U1: { ...g.element, data: { ...g.element.data, gedragDiagramId: "kicad_Timer_NE555P:binnen" } }, ...Object.fromEntries(g.pootjes.map((p) => [p.element.id, p.element])) };
    const w = /** @type {any} */ (werkBij(elements.U1, { elements, diagrams: {} }));
    assert.deepEqual(w.zet.U1.data.gedragDiagramId, verwacht);
  } finally {
    zetDefinitieBron(null);
  }
});
