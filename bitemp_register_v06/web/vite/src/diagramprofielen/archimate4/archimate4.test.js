// archimate4.test.js — 42 concepten, elk 3.2-type bestaat (concept of specialisatie), relaties met
// multipliciteit, descriptor geldig.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/archimate4/archimate4.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { valideerDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../diagramcore/types/erfenis.js";
import { valideerElement } from "../../diagramcore/model/validatie.js";
import { ELEMENTEN as ELEMENTEN_32 } from "../archimate/elementen.js";
import { archimate4DiagramType, geldigeMultipliciteit, SPECIALISATIE_SHAPE } from "./descriptor.js";
import { CONCEPTEN, SPECIALISATIES, SPECIALISATIE_VAN, DOMEINEN } from "./elementen.js";

const genormaliseerd = () => {
  const dt = kopieVoorNormalisatie(archimate4DiagramType);
  assert.deepEqual(normaliseerErfenis(dt), []);
  return dt;
};
const type = (dt, id) => dt.elementTypes.find((t) => t.id === id);

test("descriptor is geldig", () => {
  assert.deepEqual(valideerDiagramType(archimate4DiagramType), []);
});

test("42 concepten, verdeeld over de zeven domeinen zoals de specificatie", () => {
  assert.equal(CONCEPTEN.length, 42);
  const dt = genormaliseerd();
  const tel = Object.fromEntries(DOMEINEN.map((d) => [d, CONCEPTEN.filter(([id]) => type(dt, id).facetten?.domein === d).length]));
  assert.deepEqual(tel, { motivatie: 9, strategie: 4, common: 9, business: 4, applicatie: 3, technologie: 10, implementatie: 3 });
});

test("elk 3.2-type bestaat ook hier: 36 als concept, 24 als specialisatie", () => {
  const dt = genormaliseerd();
  assert.equal(SPECIALISATIES.length, 24);
  for (const [id] of ELEMENTEN_32) assert.ok(type(dt, id), id);
  const concepten = new Set(CONCEPTEN.map(([id]) => id));
  for (const [id, ouder] of Object.entries(SPECIALISATIE_VAN)) assert.ok(concepten.has(ouder), `${id} → ${ouder}`);
  // De zeven verwijderde concepten van bijlage E.4 (interactie telt drie keer) plus het implementatie-event.
  for (const id of ["business-interactie", "app-interactie", "tech-interactie", "constraint", "contract", "gap", "representatie", "implementatie-event"]) {
    assert.ok(SPECIALISATIE_VAN[id], id);
  }
});

test("een specialisatie: stereotype, eigen domeinkleur, erft van het generieke concept", () => {
  const dt = genormaliseerd();
  const dienst = type(dt, "business-service");
  assert.equal(dienst.erft, "service");
  assert.equal(dienst.stereotype, "«Business service»");
  assert.equal(dienst.shape, SPECIALISATIE_SHAPE);
  assert.equal(dienst.facetten.domein, "business");
  assert.equal(type(dt, "service").facetten.domein, "common");
  assert.equal(type(dt, "service").shape, "archimate-box");
  assert.equal(type(dt, "constraint").erft, "requirement");
});

test("relaties: de elf van 3.2, tussen alle elementen, met multipliciteit op beide uiteinden", () => {
  const dt = genormaliseerd();
  const relaties = dt.elementTypes.filter((t) => t.isConnector && t.aard);
  assert.equal(relaties.length, 11);
  const bediening = type(dt, "bediening");
  assert.ok(bediening.bron.elementTypes.includes("service") && bediening.bron.elementTypes.includes("business-service"));
  assert.deepEqual(bediening.properties.map((p) => p.key), ["multipliciteitBron", "multipliciteitDoel"]);
  assert.deepEqual(type(dt, "toegang").properties.map((p) => p.key), ["toegang", "multipliciteitBron", "multipliciteitDoel"]);
  const labels = bediening.hooks.edgeLabels({ data: { multipliciteitBron: "1", multipliciteitDoel: "0..*" } });
  assert.deepEqual(labels.kaal.map((l) => [l.zijde, l.delen[0].tekst]), [["bron", "1"], ["doel", "0..*"]]);
  // Het eigen label van toegang (lezen/schrijven) blijft ernaast staan.
  assert.equal(type(dt, "toegang").hooks.edgeLabels({ data: { toegang: "r", multipliciteitDoel: "*" } }).kaal.length, 2);
  assert.deepEqual(valideerElement(bediening, { data: { multipliciteitBron: "1..1" } }).map((m) => m.niveau), ["waarschuwing"]);
  assert.deepEqual(valideerElement(bediening, { data: { multipliciteitBron: "1..*" } }), []);
});

test("multipliciteit volgens §5.6", () => {
  for (const goed of ["", "*", "1", "12", "0..1", "1..*", "2..5", "0..*"]) assert.ok(geldigeMultipliciteit(goed), goed);
  for (const fout of ["0", "n", "1..1", "5..2", "1.5", "-1", "..3"]) assert.ok(!geldigeMultipliciteit(fout), fout);
});
