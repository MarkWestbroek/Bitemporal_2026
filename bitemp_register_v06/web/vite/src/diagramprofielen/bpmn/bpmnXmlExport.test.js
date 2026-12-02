// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/bpmn/bpmnXmlExport.test.js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DOMParser } from "@xmldom/xmldom";

import { bpmnXmlNaarModel } from "./bpmnXmlImport.js";
import { bpmnModelNaarXml, registreerBpmnXmlExport } from "./bpmnXmlExport.js";
import { leesBpmn } from "../../transformatie/bpmnXml.js";
import { getTransformaties, wisTransformaties } from "../../studio/activities/transformatieRegistry.js";

const tekst = (pad) => fs.readFileSync(new URL(pad, new URL("../canoniek-uml/fixtures/cg-test/", import.meta.url)), "utf8");
const model = (bestand, naam) => bpmnXmlNaarModel(tekst(`gzac-handwerk/bpmn/${bestand}.bpmn`), { DOMParser, bestandsnaam: naam }).core;

/** Wat een ander pakket uit het bestand leest: de knopen en de stromen, zonder engine-details. */
function semantiek(xml) {
  const g = leesBpmn(xml, { DOMParser });
  return {
    knopen: g.knopen.map((k) => `${k.aard}:${k.id}:${k.tekst}`).sort(),
    stromen: g.verbindingen.map((v) => `${v.bron}>${v.doel}`).sort(),
    vormen: Object.keys(g.diagrammen[0]?.vormen || {}).length,
  };
}

test("één diagram: één .bpmn, kale BPMN 2.0 die dezelfde knopen en stromen teruggeeft", () => {
  const bron = tekst("gzac-handwerk/bpmn/gehandicaptenparkeerkaart-beoordelen.bpmn");
  const { bestanden, diagnostics } = bpmnModelNaarXml(model("gehandicaptenparkeerkaart-beoordelen", "Gehandicaptenparkeerkaart beoordelen"));
  assert.equal(bestanden.length, 1);
  assert.equal(bestanden[0].naam, "Gehandicaptenparkeerkaart-beoordelen.bpmn");
  assert.equal(bestanden[0].procesId, "gehandicaptenparkeerkaart-beoordelen");
  assert.doesNotMatch(bestanden[0].inhoud, /camunda/);
  assert.deepEqual(diagnostics.filter((d) => d.severity === "error"), []);
  assert.deepEqual(semantiek(bestanden[0].inhoud), semantiek(bron));
});

test("meer diagrammen: een bestand per diagram, unieke process-id's, meldingen met de diagramnaam", () => {
  const a = model("aanvraag-oppakken", "Aanvraag oppakken");
  const [da] = Object.values(a.diagrams);
  // Hetzelfde diagram twee keer, onder dezelfde naam: de id's en bestandsnamen moeten uniek blijven.
  const samen = { elements: a.elements, diagrams: { [da.id]: da, kopie: { ...da, id: "kopie" } } };
  const { bestanden, diagnostics } = bpmnModelNaarXml(samen, { targetNamespace: "http://voorbeeld.nl/bpmn" });
  assert.deepEqual(bestanden.map((b) => b.naam), ["Aanvraag-oppakken.bpmn", "Aanvraag-oppakken-2.bpmn"]);
  assert.deepEqual(bestanden.map((b) => b.procesId), ["aanvraag-oppakken", "aanvraag-oppakken-2"]);
  assert.match(bestanden[1].inhoud, /targetNamespace="http:\/\/voorbeeld\.nl\/bpmn"/);
  assert.ok(diagnostics.length && diagnostics.every((d) => d.message.startsWith("Aanvraag oppakken: ")));
});

test("de transformatie: één diagram als .bpmn, meer als zip", async () => {
  wisTransformaties();
  const a = model("aanvraag-oppakken", "Aanvraag oppakken");
  const [da] = Object.values(a.diagrams);
  const mappen = { een: { bpmnMotor05: a }, twee: { bpmnMotor05: { elements: a.elements, diagrams: { [da.id]: da, kopie: { ...da, id: "kopie", naam: "Tweede" } } } }, leeg: {} };
  const geschreven = [];
  registreerBpmnXmlExport({ collectMapModel: (id) => mappen[id], download: (naam, inhoud) => geschreven.push({ naam, inhoud }) });
  const [def] = getTransformaties("export", ["bpmnMotor05"]);
  assert.equal(def.id, "export-bpmn-xml");

  const een = await def.run({ bronMap: "een", mapNaam: "Processen" });
  assert.equal(geschreven[0].naam, "Aanvraag-oppakken.bpmn");
  assert.equal(typeof geschreven[0].inhoud, "string");
  assert.match(een.summary, /1 proces/);

  await def.run({ bronMap: "twee", mapNaam: "GPK processen" });
  assert.equal(geschreven[1].naam, "GPK-processen-bpmn.zip");
  assert.ok(geschreven[1].inhoud instanceof Uint8Array);
  const zip = new TextDecoder().decode(geschreven[1].inhoud);
  assert.ok(zip.includes("Aanvraag-oppakken.bpmn") && zip.includes("Tweede.bpmn"));

  await assert.rejects(() => def.run({ bronMap: "leeg" }), /Geen BPMN-diagrammen/);
  wisTransformaties();
});
