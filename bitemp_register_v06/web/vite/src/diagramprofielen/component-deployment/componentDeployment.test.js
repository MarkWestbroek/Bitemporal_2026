// componentDeployment.test.js — descriptor geldig, overerving/bereik, EA-tabel sluitend.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/component-deployment/componentDeployment.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { valideerDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../diagramcore/types/erfenis.js";
import { componentDeploymentDiagramType, elementTypes } from "./descriptor.js";
import { OBJECTEN, CONNECTOREN, RAND_ELEMENTEN, CONTAINERS, elementTypeVoorObject, elementTypeVoorConnector } from "./eaMapping.js";

const genormaliseerd = () => {
  const dt = kopieVoorNormalisatie(componentDeploymentDiagramType);
  assert.deepEqual(normaliseerErfenis(dt), []);
  return dt;
};
const et = (dt, id) => dt.elementTypes.find((t) => t.id === id);

test("descriptor is geldig volgens het M3-contract", () => {
  assert.deepEqual(valideerDiagramType(componentDeploymentDiagramType), []);
});

test("overerving: device/executieomgeving erven shape, container en compartiment van node → klassifier", () => {
  const dt = genormaliseerd();
  const device = et(dt, "device");
  assert.equal(device.shape, "cd-node");
  assert.equal(device.containerVoor, "bevat");
  assert.deepEqual(device.compartments.map((c) => c.id), ["eigenschappen"]);
  // De beschrijving levert het M3 zelf (geen profielveld meer, 2026-10-12).
  assert.ok(device.properties.some((p) => p.key === "kleur"));
  assert.deepEqual(componentDeploymentDiagramType.oudeBeschrijvingSleutels, ["toelichting", "notes"]);
  assert.equal(et(dt, "deploymentspec").icoon, "cd-artifact");
});

test("bereik: 'klassifier' en 'node' staan voor hun concrete afstammelingen, nooit voor de abstracte wortel", () => {
  const dt = genormaliseerd();
  assert.deepEqual(et(dt, "deployment").doel.elementTypes, ["node", "device", "executieomgeving"]);
  const dep = et(dt, "dependency").bron.elementTypes;
  for (const id of ["component", "interface", "artifact", "deploymentspec", "node", "device", "executieomgeving", "package"]) {
    assert.ok(dep.includes(id), `dependency-bron mist ${id}`);
  }
  assert.ok(!dep.includes("klassifier"));
  assert.ok(!dep.includes("poort"), "een poort is geen klassifier");
});

test("EA-tabel: elk doel-id bestaat, is concreet en van de juiste soort", () => {
  const perId = new Map(elementTypes.map((t) => [t.id, t]));
  for (const rij of OBJECTEN) {
    const t = perId.get(rij.elementType);
    assert.ok(t, `onbekend elementtype ${rij.elementType}`);
    assert.ok(!t.isConnector && !t.isAbstract, `${rij.elementType} moet een concreet knoop-type zijn`);
  }
  for (const rij of CONNECTOREN) {
    const t = perId.get(rij.elementType);
    assert.ok(t?.isConnector, `${rij.elementType} moet een connectortype zijn`);
  }
  for (const id of RAND_ELEMENTEN) assert.ok(perId.get(id)?.randElement, `${id} is geen randElement`);
  for (const id of CONTAINERS) {
    const dt = genormaliseerd();
    assert.ok(et(dt, id).containerVoor, `${id} is geen container`);
  }
});

test("opzoeken: stereotype wint van het kale Object_Type; connectoren idem", () => {
  assert.equal(elementTypeVoorObject("Node"), "node");
  assert.equal(elementTypeVoorObject("Node", ["device"]), "device");
  assert.equal(elementTypeVoorObject("Node", ["ExecutionEnvironment"]), "executieomgeving");
  assert.equal(elementTypeVoorObject("Artifact", ["deployment spec"]), "deploymentspec");
  assert.equal(elementTypeVoorObject("Onbekend"), null);
  assert.equal(elementTypeVoorConnector("Dependency"), "dependency");
  assert.equal(elementTypeVoorConnector("Dependency", "deploy"), "deployment");
  assert.equal(elementTypeVoorConnector("Dependency", "Use"), "gebruikt");
  assert.equal(elementTypeVoorConnector("Assembly"), "assembly");
});

test("elk profiel heeft notitie + notitie-lijn (EA tekent overal Notes)", () => {
  const dt = genormaliseerd();
  assert.ok(et(dt, "notitie"));
  assert.deepEqual(et(dt, "notitielijn").bron.elementTypes, ["notitie"]);
  assert.ok(et(dt, "notitielijn").doel.elementTypes.includes("device"));
});

// ── 1.1.0 (12-12, plan "C++ als UML" gat 7) ─────────────────────────────────────────────────
import { POORTSOORTEN, poortGroep, operatiesVan, klokVan } from "./descriptor.js";

test("1.1.0: poort heeft soort (signaal/bericht) en klok; artifact heeft een pin", () => {
  const dt = genormaliseerd();
  const poort = et(dt, "poort");
  const soort = poort.properties.find((p) => p.key === "soort");
  assert.equal(soort.datatype, "keuze");
  assert.deepEqual(soort.opties.map((o) => o.waarde), ["", "audio", "cv", "gate", "trigger", "midi", "spi", "i2c"]);
  assert.ok(poort.properties.some((p) => p.key === "klok"));
  const artifact = et(dt, "artifact");
  for (const k of ["bestandsnaam", "repo", "versie", "pad"]) assert.ok(artifact.properties.some((p) => p.key === k), k);
  // deploymentspec erft de pin mee van artifact
  assert.ok(et(dt, "deploymentspec").properties.some((p) => p.key === "versie"));
  assert.equal(componentDeploymentDiagramType.versie, "1.2.0");
});

test("1.1.0: poortGroep", () => {
  assert.equal(poortGroep("gate"), "signaal");
  assert.equal(poortGroep("trigger"), "signaal");
  assert.equal(poortGroep("i2c"), "bericht");
  assert.equal(poortGroep(""), null);
  assert.equal(poortGroep("onbekend"), null);
  assert.equal(POORTSOORTEN[0].waarde, "");
});

test("1.1.0: een component biedt zijn poorten aan als berichten (niet de uitgaande), dan zijn operaties", () => {
  const comp = { id: "c1", elementType: "component", naam: "Ahdsr" };
  const elements = {
    c1: comp,
    p1: { id: "p1", elementType: "poort", naam: "gate", data: { randVan: "c1", richting: "in", soort: "gate" } },
    p2: { id: "p2", elementType: "poort", naam: "cv_out", data: { randVan: "c1", richting: "uit", soort: "cv" } },
    p3: { id: "p3", elementType: "poort", naam: "trig", data: { randVan: "c1", soort: "trigger" } },
    p4: { id: "p4", elementType: "poort", naam: "elders", data: { randVan: "c2", richting: "in" } },
  };
  const ops = operatiesVan(comp, elements);
  assert.deepEqual(ops.map((o) => o.naam), ["gate", "trig"]);
  assert.equal(ops[0].soort, "gate");
  assert.equal(ops[0].id, "c1:poort:p1");
  assert.equal(ops[0].klok, null);
  const iface = { id: "i1", elementType: "interface", compartimenten: [{ compartmentType: "operaties", velden: [{ naam: "render(n: int)", typeLabel: "void" }] }] };
  assert.deepEqual(operatiesVan(iface, {}), [{ id: "i1:op:0", naam: "render(n: int)", retour: "void" }]);
  assert.deepEqual(operatiesVan(null, elements), []);
});

test("1.2.0: de klok hoort bij de component; een poort zonder eigen klok erft hem", () => {
  const dt = genormaliseerd();
  assert.ok(et(dt, "component").properties.some((p) => p.key === "klok"));
  const elements = {
    c1: { id: "c1", elementType: "component", naam: "Vcf", data: { klok: "44,1 kHz / 32" } },
    p1: { id: "p1", elementType: "poort", naam: "in", data: { randVan: "c1", richting: "in", soort: "audio" } },
    p2: { id: "p2", elementType: "poort", naam: "midi", data: { randVan: "c1", richting: "in", soort: "midi", klok: "bij bericht" } },
    p3: { id: "p3", elementType: "poort", naam: "los", data: {} },
    c2: { id: "c2", elementType: "component", naam: "Zonder", data: {} },
    p4: { id: "p4", elementType: "poort", naam: "x", data: { randVan: "c2", klok: "  " } },
  };
  assert.equal(klokVan(elements.p1, elements), "44,1 kHz / 32");
  assert.equal(klokVan(elements.p2, elements), "bij bericht");
  assert.equal(klokVan(elements.p3, elements), null);
  assert.equal(klokVan(elements.p4, elements), null);
  assert.deepEqual(operatiesVan(elements.c1, elements).map((o) => [o.naam, o.klok]), [["in", "44,1 kHz / 32"], ["midi", "bij bericht"]]);
});
