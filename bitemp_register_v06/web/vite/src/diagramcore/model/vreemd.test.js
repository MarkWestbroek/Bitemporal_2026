import { test } from "node:test";
import assert from "node:assert/strict";
import { metVreemdeElementen, ontleedVreemdeId, vreemdeId, vreemdeProfielen } from "./vreemd.js";

const eigen = {
  id: "uml",
  elementTypes: [{ id: "klasse", label: "Klasse", compartments: [{ id: "attr" }] }],
  fieldTypes: [{ id: "attribuut" }],
};
const archi = {
  id: "archi",
  label: "ArchiMate",
  elementTypes: [
    { id: "app", label: "Applicatie", compartments: [{ id: "attr" }], hooks: { valideer: (el) => (el.naam ? [] : [{ niveau: "fout", tekst: "naam" }]) } },
    { id: "flow", label: "Flow", isConnector: true, bron: { elementTypes: ["app"] }, doel: { elementTypes: ["app"] }, hooks: { edgeLabels: (c, { elements }) => ({ kaal: [elements[c.source].naam] }) } },
  ],
  fieldTypes: [{ id: "attribuut" }, { id: "eigenschap" }],
};
const archiElementen = {
  a: { id: "a", naam: "A", elementType: "app" },
  b: { id: "b", naam: "B", elementType: "app" },
  c: { id: "c", naam: "C", elementType: "app" },
  f: { id: "f", naam: "", elementType: "flow", source: "a", target: "b" },
  g: { id: "g", naam: "", elementType: "flow", source: "a", target: "c" },
};
const bron = (p) => (p === "archi" ? { elements: archiElementen, descriptor: archi } : null);

test("vreemdeId en ontleedVreemdeId zijn elkaars omgekeerde", () => {
  assert.equal(vreemdeId("archi", "a"), "archi::a");
  assert.deepEqual(ontleedVreemdeId("archi::a"), { profielId: "archi", elementId: "a" });
  assert.equal(ontleedVreemdeId("a"), null);
  assert.equal(ontleedVreemdeId("::a"), null);
  assert.equal(ontleedVreemdeId(null), null);
});

test("zonder vreemde nodes blijft alles hetzelfde object", () => {
  const elements = { k: { id: "k", elementType: "klasse" } };
  const diagram = { nodes: [{ elementId: "k" }] };
  const uit = metVreemdeElementen({ elements, descriptor: eigen, diagram, bron });
  assert.equal(uit.elements, elements);
  assert.equal(uit.descriptor, eigen);
  assert.equal(vreemdeProfielen(diagram).size, 0);
});

test("vreemde elementen, hun onderlinge relaties en typen komen erbij", () => {
  const elements = { k: { id: "k", elementType: "klasse" } };
  const diagram = { nodes: [{ elementId: "k" }, { elementId: "archi::a", profielId: "archi" }, { elementId: "archi::b", profielId: "archi" }] };
  const uit = metVreemdeElementen({ elements, descriptor: eigen, diagram, bron });
  assert.deepEqual(Object.keys(uit.elements).sort(), ["archi::a", "archi::b", "archi::f", "k"]);
  const f = uit.elements["archi::f"];
  assert.equal(f.source, "archi::a");
  assert.equal(f.target, "archi::b");
  assert.equal(f.elementType, "archi::flow");
  assert.deepEqual(uit.elements["archi::a"].data.vreemd, { profielId: "archi", elementId: "a", taal: "ArchiMate" });
  // g wijst naar c, dat niet op het diagram staat: niet mee.
  assert.equal(uit.elements["archi::g"], undefined);
  const typen = Object.fromEntries(uit.descriptor.elementTypes.map((t) => [t.id, t]));
  assert.ok(typen["archi::app"] && typen["archi::flow"] && typen.klasse);
  // Op dit diagram maak je geen nieuwe relatie van de andere taal.
  assert.deepEqual(typen["archi::flow"].bron.elementTypes, []);
  // Veldtypen: eigen wint, ontbrekende komen erbij.
  assert.deepEqual(uit.descriptor.fieldTypes.map((f) => f.id), ["attribuut", "eigenschap"]);
});

test("weergave-hooks krijgen het origineel en de elementen van hun eigen taal", () => {
  const diagram = { nodes: [{ elementId: "archi::a" }, { elementId: "archi::b" }] };
  const uit = metVreemdeElementen({ elements: {}, descriptor: eigen, diagram, bron });
  const flowType = uit.descriptor.elementTypes.find((t) => t.id === "archi::flow");
  assert.deepEqual(flowType.hooks.edgeLabels(uit.elements["archi::f"], { elements: uit.elements }), { kaal: ["A"] });
  const appType = uit.descriptor.elementTypes.find((t) => t.id === "archi::app");
  assert.deepEqual(appType.hooks.valideer(uit.elements["archi::a"], {}), []);
});

test("een onbekende taal of verdwenen element slaat over", () => {
  const diagram = { nodes: [{ elementId: "bestaatniet::x" }, { elementId: "archi::weg" }] };
  const uit = metVreemdeElementen({ elements: {}, descriptor: eigen, diagram, bron });
  assert.deepEqual(uit.elements, {});
  assert.equal(uit.descriptor, eigen);
});

// ── Uit een gebruikt project (11-12, plan Gebruikte projecten fase 3) ──────────────────────────
test("een id met een project ervoor: @project::taal::element", async () => {
  const { vreemdeId, ontleedVreemdeId, vreemdeProfielen, gebruikteProjectenOp } = await import("./vreemd.js");
  assert.equal(vreemdeId("uml", "k1", "basis"), "@basis::uml::k1");
  assert.deepEqual(ontleedVreemdeId("@basis::uml::k1"), { projectId: "basis", profielId: "uml", elementId: "k1" });
  assert.equal(ontleedVreemdeId("@basis::uml"), null);
  assert.equal(ontleedVreemdeId("@::uml::k1"), null);
  const diagram = { nodes: [{ elementId: "eigen" }, { elementId: "archi::a1" }, { elementId: "@basis::uml::k1" }] };
  assert.deepEqual([...vreemdeProfielen(diagram)], ["archi"], "een gebruikt project telt niet als andere taal van het werkproject");
  assert.deepEqual([...gebruikteProjectenOp(diagram)], ["basis"]);
});

test("gebruikt project, dezelfde taal: eigen elementtype, alleen-lezen, relaties binnen dat project mee", async () => {
  const { metVreemdeElementen } = await import("./vreemd.js");
  const descriptor = { id: "uml", elementTypes: [{ id: "klasse" }, { id: "associatie", isConnector: true }] };
  const basis = {
    k1: { id: "k1", naam: "Persoon", elementType: "klasse", data: {} },
    k2: { id: "k2", naam: "Adres", elementType: "klasse", data: {} },
    r1: { id: "r1", elementType: "associatie", source: "k1", target: "k2" },
  };
  const gevraagd = [];
  const uit = metVreemdeElementen({
    elements: { eigen: { id: "eigen", elementType: "klasse" } },
    descriptor,
    diagram: { nodes: [{ elementId: "eigen" }, { elementId: "@basis::uml::k1" }, { elementId: "@basis::uml::k2" }, { elementId: "@weg::uml::x" }] },
    eigenProfielId: "uml",
    bron: (profielId, projectId) => { gevraagd.push([profielId, projectId]); return projectId === "basis" ? { elements: basis, descriptor, projectNaam: "Basisdomein" } : null; },
  });
  assert.deepEqual(gevraagd, [["uml", "basis"], ["uml", "weg"]]);
  const p = uit.elements["@basis::uml::k1"];
  assert.equal(p.elementType, "klasse", "het elementtype van de taal zelf");
  assert.deepEqual(p.data.vreemd, { profielId: "uml", elementId: "k1", taal: "Basisdomein", projectId: "basis", projectNaam: "Basisdomein", alleenLezen: true });
  assert.deepEqual([uit.elements["@basis::uml::r1"].source, uit.elements["@basis::uml::r1"].target], ["@basis::uml::k1", "@basis::uml::k2"]);
  assert.equal(uit.descriptor.elementTypes.length, 2, "geen extra typen: het zijn die van het diagram");
  assert.equal(uit.elements["@weg::uml::x"], undefined, "een project dat niet geladen is: de node wordt overgeslagen");
  assert.deepEqual(uit.origineel.get("@basis::uml::k1"), { profielId: "uml", projectId: "basis", element: basis.k1 });
});

test("gebruikt project, andere taal: als vreemd element, met het project in het type-id", async () => {
  const { metVreemdeElementen } = await import("./vreemd.js");
  const uit = metVreemdeElementen({
    elements: {},
    descriptor: { id: "bpmn", elementTypes: [{ id: "taak" }] },
    diagram: { nodes: [{ elementId: "@basis::uml::k1" }] },
    eigenProfielId: "bpmn",
    bron: () => ({ elements: { k1: { id: "k1", naam: "Persoon", elementType: "klasse" } }, descriptor: { label: "UML", elementTypes: [{ id: "klasse", verbindingsregels: [{}] }] }, projectNaam: "Basisdomein" }),
  });
  assert.equal(uit.elements["@basis::uml::k1"].elementType, "@basis::uml::klasse");
  const type = uit.descriptor.elementTypes.find((t) => t.id === "@basis::uml::klasse");
  assert.deepEqual(type.vreemd, { profielId: "uml", taal: "UML", projectId: "basis" });
  assert.equal(type.verbindingsregels, undefined);
});
