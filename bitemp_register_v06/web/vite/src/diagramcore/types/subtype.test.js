// subtype.test.js — het elementsubtype (M3 ElementSubtype): kiezen op een eigenschap, het type
// met het elementsubtype eroverheen, sleutels, erfenis en validatie.
// Run: node --import ./test/register-aliases.mjs --test src/diagramcore/types/subtype.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { subtypeVan, effectiefType, metSubtype, soortSleutel, soortenVan, typeVoorSleutel, splitsSleutel, beginwaarden, voegSubtypesSamen, valideerSubtypes } from "./subtype.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "./erfenis.js";
import { valideerDiagramType } from "./typeRegistry.js";
import { profielVingerafdruk } from "./profielVersie.js";

const RUIT = { key: "ruit", datatype: "keuze", opties: [{ waarde: "", label: "geen" }, { waarde: "open", label: "open" }, { waarde: "dicht", label: "dicht" }] };
const lijn = () => ({
  id: "lijn", label: "Lijn", shape: "edge", isConnector: true,
  bron: { elementTypes: ["vak"] }, doel: { elementTypes: ["vak"] },
  edgePresentatie: { lijn: "solid", kleur: "#111" },
  properties: [RUIT],
  subtypes: [
    { id: "open", property: "ruit", value: "open", label: "Open ruit", edgePresentatie: { markerEnd: "ruit-open" }, ouderAanDoel: true, aard: "insluiting", inPalet: true },
    { id: "dicht", property: "ruit", value: "dicht", label: "Dichte ruit", edgePresentatie: { markerEnd: "ruit" }, ouderAanDoel: true, aard: "insluiting" },
  ],
});
const dt = (extra = []) => ({ id: "proef", label: "Proef", style: "uml-klassiek", fieldTypes: [], elementTypes: [{ id: "vak", label: "Vak", shape: "class-box" }, lijn(), ...extra], taakbalken: [], layouts: [] });
const el = (data) => ({ id: "c1", elementType: "lijn", source: "a", target: "b", data });

test("kiezen: de waarde van de eigenschap kiest het elementsubtype; geen of een onbekende waarde is het type zelf", () => {
  const et = lijn();
  assert.equal(subtypeVan(et, el({ ruit: "open" })).id, "open");
  assert.equal(subtypeVan(et, el({ ruit: "dicht" })).id, "dicht");
  for (const data of [{}, { ruit: "" }, { ruit: null }, { ruit: "anders" }, undefined]) assert.equal(subtypeVan(et, el(data)), null);
  assert.equal(subtypeVan({ id: "kaal" }, el({ ruit: "open" })), null);
});

test("effectief type: alleen wat afwijkt; edgePresentatie per sleutel over die van het type", () => {
  const et = lijn();
  const open = effectiefType(et, el({ ruit: "open" }));
  assert.deepEqual(open.edgePresentatie, { lijn: "solid", kleur: "#111", markerEnd: "ruit-open" });
  assert.deepEqual([open.label, open.ouderAanDoel, open.aard, open.id, open._subtype], ["Open ruit", true, "insluiting", "lijn", "open"]);
  assert.ok(!Object.keys(open).includes("_subtype") && !JSON.stringify(open).includes("_subtype"), "de markering gaat niet mee bij doorgeven of serialiseren");
  assert.equal(open.properties, et.properties, "de rest is van het type");
  assert.equal(effectiefType(et, el({})), et, "zonder elementsubtype hetzelfde object");
  assert.deepEqual(et.edgePresentatie, { lijn: "solid", kleur: "#111" }, "het type zelf verandert niet");
});

test("sleutels: type of type#elementsubtype, heen en terug", () => {
  const et = lijn();
  assert.equal(soortSleutel(et, el({})), "lijn");
  assert.equal(soortSleutel(et, el({ ruit: "dicht" })), "lijn#dicht");
  assert.deepEqual(splitsSleutel("lijn#dicht"), { typeId: "lijn", subtypeId: "dicht" });
  assert.deepEqual(splitsSleutel("lijn"), { typeId: "lijn", subtypeId: null });
  assert.deepEqual(soortenVan(et).map((s) => [s.sleutel, s.type.label]), [["lijn", "Lijn"], ["lijn#open", "Open ruit"], ["lijn#dicht", "Dichte ruit"]]);
  assert.equal(typeVoorSleutel({ lijn: et }, "lijn#open").ouderAanDoel, true);
  assert.equal(typeVoorSleutel({ lijn: et }, "lijn"), et);
  assert.equal(typeVoorSleutel({ lijn: et }, "lijn#weg"), et, "onbekend elementsubtype: het type");
  assert.deepEqual(beginwaarden(et.subtypes[0]), { ruit: "open" });
  assert.deepEqual(beginwaarden(null), {});
});

test("validatie: de vier regels", () => {
  assert.deepEqual(valideerSubtypes(dt()), []);
  assert.deepEqual(valideerDiagramType(dt()), [], "het hele DiagramType is geldig");
  const fout = (wijzig) => {
    const d = dt();
    wijzig(d.elementTypes[1]);
    return valideerSubtypes(d).join(" | ");
  };
  assert.match(fout((t) => (t.subtypes[1].property = "kleur")), /verschillende eigenschappen/);
  assert.match(fout((t) => (t.subtypes[1].value = "open")), /hoort bij twee elementsubtypen/);
  assert.match(fout((t) => (t.subtypes[1].id = "open")), /komt twee keer voor/);
  assert.match(fout((t) => (t.subtypes[0].value = "half")), /is geen keuze van eigenschap "ruit"/);
  assert.match(fout((t) => (t.subtypes[0].value = "")), /geen waarde is het type zelf/);
  assert.match(fout((t) => (t.properties = [])), /bestaat niet op het type/);
  assert.match(fout((t) => (t.subtypes[0].isConnector = false)), /kan een elementsubtype niet overschrijven/);
  // Keuzes als kale teksten (zoals de subtypen in het canonieke profiel) tellen ook.
  assert.equal(fout((t) => (t.properties = [{ key: "ruit", datatype: "keuze", opties: ["", "open", "dicht"] }])), "");
  assert.match(fout((t) => (t.properties = [{ key: "ruit", datatype: "keuze", opties: ["", "open"] }])), /"dicht" is geen keuze/);
  // Een onbekende aard in een elementsubtype valt ook op.
  const d = dt();
  d.elementTypes[1].subtypes[0].aard = "onzin";
  assert.match(valideerDiagramType(d).join(" | "), /onbekende aard "onzin"/);
});

test("erfenis: een kind krijgt de elementsubtypen van zijn ouder; per id wint het kind", () => {
  const d = dt([{ id: "dikkelijn", label: "Dikke lijn", erft: "lijn", subtypes: [{ id: "dicht", property: "ruit", value: "dicht", label: "Dik en dicht", edgePresentatie: { markerEnd: "ruit" } }] }]);
  const kopie = kopieVoorNormalisatie(d);
  assert.deepEqual(normaliseerErfenis(kopie), []);
  const kind = kopie.elementTypes.find((t) => t.id === "dikkelijn");
  assert.deepEqual(kind.subtypes.map((s) => [s.id, s.label]), [["open", "Open ruit"], ["dicht", "Dik en dicht"]]);
  assert.deepEqual(valideerSubtypes(kopie), []);
  assert.deepEqual(voegSubtypesSamen(undefined, [{ id: "x" }]), [{ id: "x" }]);
});

test("vingerafdruk: een elementsubtype erbij of anders verandert de structuur; zonder blijft hij gelijk", () => {
  const zonder = dt();
  delete zonder.elementTypes[1].subtypes;
  const basis = profielVingerafdruk(zonder);
  assert.notEqual(profielVingerafdruk(dt()), basis);
  const ander = dt();
  ander.elementTypes[1].subtypes[0].value = "dicht";
  ander.elementTypes[1].subtypes[1].value = "open";
  assert.notEqual(profielVingerafdruk(ander), profielVingerafdruk(dt()));
  // Alleen weergave (label, icoon) is geen structuur.
  const label = dt();
  label.elementTypes[1].subtypes[0].label = "Anders";
  assert.equal(profielVingerafdruk(label), profielVingerafdruk(dt()));
});
