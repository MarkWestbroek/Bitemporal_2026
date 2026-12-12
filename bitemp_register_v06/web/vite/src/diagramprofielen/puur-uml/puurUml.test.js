// puurUml.test.js — fase 5-lakmoesproef: het tweede profiel moet zonder
// core-wijzigingen door de registry-validatie komen en de juiste
// verbindingsregels dragen.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/puur-uml/puurUml.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { registreerPuurUml, puurUmlDiagramType, maakElement, PUUR_UML_ID } from "./index.js";
import { getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { effectiefType } from "../../diagramcore/types/subtype.js";

test("puur-uml: descriptor registreert zonder validatiefouten", () => {
  registreerPuurUml();
  assert.equal(getDiagramType(PUUR_UML_ID)?.id, PUUR_UML_ID);
});

test("puur-uml: connectoren hebben UML-verbindingsregels", () => {
  const et = Object.fromEntries(puurUmlDiagramType.elementTypes.map((e) => [e.id, e]));
  assert.ok(et.associatie.isConnector);
  assert.ok(et.associatie.bron.elementTypes.includes("klasse"));
  assert.ok(et.realisatie.doel.elementTypes.includes("interface"));
  assert.ok(!et.realisatie.doel.elementTypes.includes("klasse"), "realisatie eindigt op een interface");
  assert.equal(et.generalisatie.edgePresentatie.markerEnd, "driehoek");
  // Sinds 3.0.0 zijn aggregatie en compositie geen typen meer maar elementsubtypen van de
  // associatie; de ruit staat aan het doel (het geheel, 2.0.0), de boom en de boomstijl weten dat.
  assert.equal(et.compositie, undefined);
  assert.equal(et.aggregatie, undefined);
  const metRuit = (waarde) => effectiefType(et.associatie, { data: { aggregatie: waarde } });
  assert.equal(metRuit("samengesteld").edgePresentatie.markerEnd, "ruit");
  assert.equal(metRuit("gedeeld").edgePresentatie.markerEnd, "ruit-open");
  assert.equal(metRuit("samengesteld").ouderAanDoel, true);
  assert.equal(metRuit("").edgePresentatie.markerEnd, undefined);
  // Navigeerbaar aan het geheel: de ruit blijft, geen pijl eroverheen.
  assert.deepEqual(et.associatie.hooks.edgePresentatie({ data: { aggregatie: "samengesteld", doelNavigeerbaar: "ja", bronNavigeerbaar: "ja" } }), { markerStart: "pijl-open" });
  assert.equal(et.realisatie.edgePresentatie.lijn, "dash-6-3");
  // Richting: de edgePresentatie-hook zet de pijl alleen bij directioneel.
  assert.deepEqual(et.associatie.hooks.edgePresentatie({ data: {} }), {});
  assert.deepEqual(et.associatie.hooks.edgePresentatie({ data: { directioneel: true } }), {
    markerEnd: "pijl-open",
  });
});

test("puur-uml: associatie kan een associatieklasse worden (attributen-compartiment)", () => {
  const associatie = puurUmlDiagramType.elementTypes.find((e) => e.id === "associatie");
  // Het vak draagt geen «associatie»: dat is het elementtype, geen stereotype (Mark 09-12).
  assert.equal(associatie.stereotype, undefined);
  assert.ok(
    associatie.compartments.some((c) => c.id === "attributen"),
    "associatie heeft een attributen-compartiment → ASOC-materialisatie"
  );
});

test("puur-uml: maakElement maakt klassifiers, geen connectoren", () => {
  const klasse = maakElement("klasse");
  assert.equal(klasse.elementType, "klasse");
  assert.ok(klasse.naam.startsWith("Nieuwe"));
  assert.equal(maakElement("associatie"), null, "connectoren ontstaan via edge-drag");
});

test("puur-uml: attribuuttypen zijn primitieven en enumeraties — geen klassen", () => {
  const elements = {
    a: { id: "a", naam: "Persoon", elementType: "klasse" },
    b: { id: "b", naam: "Serialiseerbaar", elementType: "interface" },
    c: { id: "c", naam: "Kleur", elementType: "enumeratie" },
    d: { id: "d", naam: "los", elementType: "notitie" },
  };
  const enums = puurUmlDiagramType.referenceResolvers.enumeratie({ elements });
  assert.deepEqual(enums.map((k) => k.waarde), ["Kleur"]);
  const primitieven = puurUmlDiagramType.referenceResolvers.primitief({});
  assert.ok(primitieven.some((k) => k.waarde === "String"));
  // «dataType» is wél een type-soort (naast primitief en enumeratie).
  const metDatatype = { ...elements, e: { id: "e", naam: "Geldbedrag", elementType: "datatype" } };
  const datatypes = puurUmlDiagramType.referenceResolvers.datatype({ elements: metDatatype });
  assert.deepEqual(datatypes.map((k) => k.waarde), ["Geldbedrag"]);
  const attribuut = puurUmlDiagramType.fieldTypes.find((f) => f.id === "attribuut");
  const typeProp = attribuut.properties.find((p) => p.key === "typeLabel");
  assert.deepEqual(typeProp.referenceTypes, ["primitief", "datatype", "enumeratie"]);
});

import { navigeerbaar, navigatiePresentatie, uiteindeLabels } from "../umlEigenschappen.js";

test("navigeerbaarheid per uiteinde, met migratie van directioneel", () => {
  assert.equal(navigeerbaar({ directioneel: true }, "doel"), "ja");
  assert.equal(navigeerbaar({ directioneel: true }, "bron"), "");
  assert.equal(navigeerbaar({ directioneel: true, doelNavigeerbaar: "nee" }, "doel"), "nee", "expliciet wint");
  assert.deepEqual(navigatiePresentatie({ data: { doelNavigeerbaar: "ja", bronNavigeerbaar: "nee" } }), { markerEnd: "pijl-open", markerStart: "kruisje" });
  // De ruit van een aggregatie gaat voor aan de bron.
  assert.deepEqual(navigatiePresentatie({ data: { bronNavigeerbaar: "ja" } }, { markerStart: "ruit-open" }), {});
  assert.deepEqual(navigatiePresentatie({ data: {} }), {});
});

test("uiteindeLabels: rolnaam, kardinaliteit en {ordered, nonunique, readOnly} per kant", () => {
  const { kaal } = uiteindeLabels({ data: { doelRolNaam: "adres", doelKardinaliteit: "0..*", doelGeordend: true, doelAlleenLezen: true } });
  assert.deepEqual(kaal, [{ zijde: "doel", delen: [{ tekst: "adres", soort: "rolnaam" }, { tekst: "0..*", soort: "kardinaliteit" }, { tekst: "{ordered, readOnly}", soort: "constraint" }] }]);
});

// ── 3.1.0 (12-12, plan C++ als UML gaten 1–4) ─────────────────────────────────
import { planInhoud } from "../../diagramcore/tekenaar/inhoud.js";
import { naamWeergaveVan } from "../../diagramcore/types/shapeType.js";
import { stereotypeLijst, classifierStereotype, templateNaam } from "./index.js";

const geregistreerd = () => {
  registreerPuurUml();
  const dt = getDiagramType(PUUR_UML_ID);
  return { dt, et: Object.fromEntries(dt.elementTypes.map((e) => [e.id, e])), ft: Object.fromEntries(dt.fieldTypes.map((f) => [f.id, f])) };
};

test("puur-uml 3.1.0: eigen stereotype naast dat van het type, ook geërfd", () => {
  assert.deepEqual(stereotypeLijst("«struct», utility"), ["struct", "utility"]);
  assert.equal(classifierStereotype({ data: { stereotype: "concept" } }, "«interface»"), "«interface, concept»");
  assert.equal(classifierStereotype({ data: {} }, "«interface»"), undefined, "zonder eigen stereotype: dat van het type");
  const { et } = geregistreerd();
  for (const id of ["klasse", "interface", "datatype", "enumeratie"]) {
    assert.equal(typeof et[id].hooks?.stereotype, "function", `${id} erft de stereotype-hook`);
    assert.ok(et[id].properties.some((p) => p.key === "stereotype"), `${id} heeft de eigenschap stereotype`);
  }
  assert.equal(et.datatype.hooks.stereotype({ elementType: "datatype", data: { stereotype: "variant" } }), "«dataType, variant»");
  assert.equal(et.klasse.hooks.stereotype({ elementType: "klasse", data: { stereotype: "«struct»" } }), "«struct»");
});

test("puur-uml 3.1.0: templateparameters achter de naam", () => {
  assert.equal(templateNaam({ naam: "KernelStream", data: { templateparameters: "Kernel, AudioIns: int" } }), "KernelStream<Kernel, AudioIns: int>");
  assert.equal(templateNaam({ naam: "X", data: { templateparameters: "<T>" } }), "X<T>");
  assert.equal(templateNaam({ naam: "X", data: {} }), undefined);
  const { et } = geregistreerd();
  assert.equal(naamWeergaveVan(et.klasse, { naam: "ManualCvModule", data: { templateparameters: "Bipolar: bool" } }), "ManualCvModule<Bipolar: bool>");
  assert.equal(naamWeergaveVan(et.klasse, { naam: "Module", data: {} }), undefined);
});

test("puur-uml 3.1.0: statische en abstracte operaties, query, statisch attribuut", () => {
  const { et, ft } = geregistreerd();
  const sleutels = (id) => ft[id].properties.map((p) => p.key);
  assert.ok(["zichtbaarheid", "statisch", "abstract", "query"].every((k) => sleutels("operatie").includes(k)));
  assert.ok(sleutels("attribuut").includes("statisch"));
  const element = {
    id: "k", naam: "Registry", elementType: "klasse", data: {},
    compartimenten: [
      { compartmentType: "attributen", velden: [{ naam: "kTypeId", fieldType: "attribuut", data: { typeLabel: "const char*", statisch: true, alleenLezen: true } }] },
      { compartmentType: "operaties", velden: [
        { naam: "global()", fieldType: "operatie", data: { typeLabel: "Registry&", statisch: true } },
        { naam: "tick()", fieldType: "operatie", data: { abstract: true } },
        { naam: "has(typeId: string_view)", fieldType: "operatie", data: { typeLabel: "bool", query: true, zichtbaarheid: "Public" } },
      ] },
    ],
  };
  const plan = planInhoud({ element, elementType: et.klasse, breedte: 260, fieldTypesById: ft, compartmentTypesById: {} });
  const velden = plan.blokken.filter((b) => b.soort === "veld");
  const per = Object.fromEntries(velden.map((b) => [b.naam, b]));
  assert.equal(per.kTypeId.onderstreept, true);
  assert.match(per.kTypeId.type, /\{readOnly\}/);
  assert.equal(per["global()"].onderstreept, true);
  assert.equal(per["tick()"].cursief, true);
  assert.match(per["+has(typeId: string_view)"].type, /bool \{query\}/);
});

test("puur-uml 3.1.0: de soort van een dependency kiest het label", () => {
  const { et } = geregistreerd();
  const tekst = (data) => et.dependency.hooks.edgeLabels({ data }).kaal[0].delen[0].tekst;
  assert.equal(tekst({}), "«use»", "leeg = «use», zoals vóór 3.1.0");
  assert.equal(tekst({ soort: "bind" }), "«bind»");
  assert.equal(tekst({ soort: "instantiate" }), "«instantiate»");
  assert.ok(!et.dependency.edgePresentatie.labels, "geen vast label meer naast de hook");
});
