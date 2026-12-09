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
