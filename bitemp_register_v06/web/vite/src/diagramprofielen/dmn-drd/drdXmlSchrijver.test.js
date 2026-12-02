// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/dmn-drd/drdXmlSchrijver.test.js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DOMParser } from "@xmldom/xmldom";

import { dmnXmlNaarModel } from "./dmnXmlImport.js";
import { schrijfDrd } from "./drdXmlSchrijver.js";
import { registreerDmnXmlExport } from "./dmnXmlExport.js";
import { leesDmn } from "../../transformatie/dmnXml.js";
import { getTransformaties, wisTransformaties } from "../../studio/activities/transformatieRegistry.js";

const fixture = fs.readFileSync(new URL("./fixtures/kredietbeoordeling.dmn", import.meta.url), "utf8");
const lees = (xml) => dmnXmlNaarModel(xml, { DOMParser, bestandsnaam: "Kredietbeoordeling" });

/** Het model zonder ids: wat een rondreis moet behouden. */
function vorm(core) {
  const naamVan = (id) => core.elements[id]?.naam || core.elements[id]?.data?.tekst || core.elements[id]?.elementType;
  return {
    elementen: Object.values(core.elements)
      .filter((e) => !e.source)
      .map((e) => `${e.elementType}:${e.naam}:${e.data?.vraag || ""}:${e.data?.beschrijving || ""}:${e.data?.tekst || ""}`)
      .sort(),
    verbindingen: Object.values(core.elements)
      .filter((e) => e.source)
      .map((e) => `${e.elementType}:${naamVan(e.source)}>${naamVan(e.target)}:${JSON.stringify(e.data?.knikken || [])}`)
      .sort(),
    diagrammen: Object.values(core.diagrams).map((d) => ({
      naam: d.naam,
      nodes: d.nodes.map((n) => `${naamVan(n.elementId)}@${n.position.x},${n.position.y}/${n.size?.width}x${n.size?.height}`).sort(),
    })),
  };
}

test("rondreis kredietbeoordeling: import → export → import geeft hetzelfde DRD", () => {
  const eerst = lees(fixture);
  const { xml, diagnostics, stats } = schrijfDrd({ model: eerst.core, naam: "Kredietbeoordeling" });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(stats, { beslissingen: 2, tabellen: 0, invoergegevens: 2, bkms: 1, kennisbronnen: 1, requirements: 5, diagrammen: 1 });
  const terug = lees(xml);
  assert.deepEqual(terug.diagnostics, []);
  assert.deepEqual(vorm(terug.core), vorm(eerst.core));
});

test("het bestand volgt DMN 1.3: namespaces, volgorde binnen een beslissing en associatie met href", () => {
  const { xml } = schrijfDrd({ model: lees(fixture).core, naam: "Kredietbeoordeling" });
  assert.match(xml, /xmlns:dmn="https:\/\/www\.omg\.org\/spec\/DMN\/20191111\/MODEL\/"/);
  assert.match(xml, /<dmn:association id="[^"]+">\s*<dmn:sourceRef href="#[^"]+" \/>\s*<dmn:targetRef href="#kredietbeleid-2026" \/>/);
  const risico = xml.slice(xml.indexOf('<dmn:decision id="risicoklasse"'), xml.indexOf("</dmn:decision>"));
  const plek = (tag) => risico.indexOf(`<dmn:${tag}`);
  assert.ok(plek("question") > 0 && plek("question") < plek("informationRequirement") && plek("informationRequirement") < plek("knowledgeRequirement"));
  // Elke id is een geldige en unieke xs:ID.
  const ids = [...xml.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[A-Za-z_][\w.-]*$/);
  // De lezer verstaat de standaardvorm van een associatie (kind met href), niet alleen het attribuut.
  const graaf = leesDmn(xml, { DOMParser });
  assert.ok(graaf.verbindingen.some((v) => v.aard === "association" && v.bron && v.doel === "kredietbeleid-2026"));
});

test("beslistabellen: FEEL, de keten leest de uitvoer bij naam, en een kader of onbekend type geeft een melding", () => {
  const tabelRisico = {
    hitPolicy: "FIRST",
    inputs: [{ id: "i1", naam: "inkomen", label: "Inkomen", type: "int", expressie: "inkomen > 0 && inkomen < 100" }],
    outputs: [{ id: "o1", naam: "klasse", label: "Klasse", type: "string" }],
    rules: [{ id: "r1", inputEntries: { i1: "< 30000" }, outputEntries: { o1: '"hoog"' }, toelichting: "Laag inkomen" }],
  };
  const tabelToekennen = {
    hitPolicy: "UNIQUE",
    inputs: [{ id: "i2", naam: "Risicoklasse", type: "string", bron: { soort: "beslissing", elementId: "risico", uitvoerId: "o1" } }],
    outputs: [{ id: "o2", naam: "toekennen", type: "bool" }],
    rules: [{ id: "r2", inputEntries: { i2: '"hoog"' }, outputEntries: { o2: "false" } }],
  };
  const model = {
    elements: {
      inkomen: { id: "inkomen", naam: "Inkomen", elementType: "inputData", data: {} },
      risico: { id: "risico", naam: "Risicoklasse", elementType: "decision", data: { vraag: "Welke klasse?", beslistabel: tabelRisico } },
      toekennen: { id: "toekennen", naam: "Krediet toekennen?", elementType: "decision", data: { beslistabel: tabelToekennen } },
      kader: { id: "kader", naam: "Domein", elementType: "boundary", data: {} },
      vreemd: { id: "vreemd", naam: "X", elementType: "constraint-annotatie", data: {} },
      v1: { id: "v1", naam: "", elementType: "infoReq", source: "inkomen", target: "risico", data: { knikken: [{ x: 50, y: 150 }] } },
      v2: { id: "v2", naam: "", elementType: "infoReq", source: "risico", target: "toekennen", data: {} },
      v3: { id: "v3", naam: "", elementType: "knowReq", source: "inkomen", target: "risico", data: {} },
    },
    diagrams: {
      d: { id: "d", naam: "Krediet", nodes: [{ elementId: "inkomen", position: { x: 0, y: 200 } }, { elementId: "risico", position: { x: 0, y: 0 }, size: { width: 200, height: 80 } }, { elementId: "kader", position: { x: -20, y: -20 } }], edges: [] },
    },
  };
  const { xml, diagnostics, stats } = schrijfDrd({ model, naam: "Krediet" });
  assert.equal(stats.tabellen, 2);
  assert.equal(stats.requirements, 2);
  assert.deepEqual(diagnostics.map((d) => `${d.severity}:${d.sourceId}`).sort(), ["info:kader", "warning:v3", "warning:vreemd"]);
  assert.match(xml, /<dmn:decisionTable id="risicoklasse-tabel" hitPolicy="FIRST">/);
  assert.match(xml, /<dmn:text>inkomen &gt; 0 and inkomen &lt; 100<\/dmn:text>/, "CEL is FEEL geworden");
  assert.match(xml, /<dmn:requiredDecision href="#risicoklasse" \/>/);
  // De kolom die de andere beslissing leest, heet naar haar uitvoer.
  assert.match(xml, /<dmn:input id="i2" label="Risicoklasse">\s*<dmn:inputExpression id="i2-expressie" typeRef="string">\s*<dmn:text>klasse<\/dmn:text>/);
  // De lijn op het diagram: van de rand van het invoergegeven, via het knikpunt, naar de rand van de beslissing.
  assert.match(xml, /<dmndi:DMNEdge [^>]*dmnElementRef="risicoklasse-vereist-inkomen"><di:waypoint x="\d+" y="200" \/><di:waypoint x="50" y="150" \/><di:waypoint x="\d+" y="80" \/>/);
  // Leesbaar als DMN: de tabel staat de lezer niet in de weg.
  const terug = lees(xml);
  assert.equal(Object.values(terug.core.elements).filter((e) => e.elementType === "decision").length, 2);
});

test("de transformatie schrijft één .dmn voor de map", async () => {
  wisTransformaties();
  const geschreven = [];
  registreerDmnXmlExport({ collectMapModel: (mapId) => (mapId === "m1" ? { dmnDrd05: lees(fixture).core } : {}), download: (naam, tekst) => geschreven.push({ naam, tekst }) });
  const [def] = getTransformaties("export", ["dmnDrd05"]);
  assert.equal(def.id, "export-dmn-xml");
  const uit = await def.run({ bronMap: "m1", mapNaam: "Krediet beoordeling", opties: { namespace: "http://voorbeeld.nl/dmn" } });
  assert.equal(uit.status, "success");
  assert.equal(geschreven[0].naam, "Krediet-beoordeling.dmn");
  assert.match(geschreven[0].tekst, /namespace="http:\/\/voorbeeld\.nl\/dmn"/);
  await assert.rejects(() => def.run({ bronMap: "leeg" }), /Geen DMN-elementen/);
  wisTransformaties();
});
