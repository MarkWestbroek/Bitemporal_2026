// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/archimate/exchange/schrijfExchange.test.js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DOMParser } from "@xmldom/xmldom";

import { parseExchange } from "./parseExchange.js";
import { naarCoreModel } from "./naarCoreModel.js";
import { naarExchangeXml, exchangeTypeVan, RELATIE_NAAR_EXCHANGE } from "./schrijfExchange.js";
import { ELEMENT_TYPE_MAPPING, RELATIONSHIP_TYPE_MAPPING, mapElementType, mapRelationshipType } from "./typeMapping.js";
import { registreerArchimateExport } from "./archimateExport.js";
import { getTransformaties, wisTransformaties } from "../../../studio/activities/transformatieRegistry.js";

const fixture = (naam) => fs.readFileSync(new URL(`./fixtures/${naam}`, import.meta.url), "utf8");
const lees = (xml, importId = "terug") => naarCoreModel(parseExchange(xml, { DOMParser }), { importId });
const importeer = (naam) => lees(fixture(naam), "test");

/** Het model zonder ids: wat een rondreis moet behouden. */
function vorm(core) {
  const naamVan = (id) => core.elements[id]?.naam || core.elements[id]?.elementType;
  return {
    elementen: Object.values(core.elements)
      .filter((e) => !e.source)
      .map((e) => `${e.elementType}:${e.naam}:${e.data.tekst || ""}:${e.data.kleur || ""}:${e.data.soort || ""}:${e.data.beschrijving || ""}`)
      .sort(),
    relaties: Object.values(core.elements)
      .filter((e) => e.source)
      .map((e) => `${e.elementType}:${naamVan(e.source)}>${naamVan(e.target)}:${e.data.toegang || ""}:${e.data.invloed || ""}`)
      .sort(),
    views: Object.values(core.diagrams).map((d) => ({
      naam: d.naam,
      nodes: d.nodes.map((n) => `${naamVan(n.elementId)}@${n.position.x},${n.position.y}/${n.size?.width}x${n.size?.height}`).sort(),
      voorkomens: Object.keys(d.connectorVoorkomens || {}).length,
      verborgen: (d.verborgenConnectoren || []).length,
    })),
  };
}

test("elk elementtype en relatietype heeft een Exchange-naam die de lezer terugvindt", () => {
  for (const eigen of new Set(Object.values(ELEMENT_TYPE_MAPPING))) {
    const type = exchangeTypeVan({ elementType: eigen });
    assert.ok(type, `geen Exchange-type voor ${eigen}`);
    assert.equal(mapElementType(type), eigen);
  }
  assert.equal(exchangeTypeVan({ elementType: "junction", data: { soort: "of" } }), "OrJunction");
  assert.equal(exchangeTypeVan({ elementType: "notitie" }), null);
  for (const eigen of new Set(Object.values(RELATIONSHIP_TYPE_MAPPING))) {
    assert.equal(mapRelationshipType(RELATIE_NAAR_EXCHANGE[eigen]), eigen);
  }
});

for (const naam of ["minimaal-model.xml", "meerdere-views.xml", "properties-en-stijl.xml", "voorkomens-label-container.xml"]) {
  test(`rondreis ${naam}: import → export → import geeft hetzelfde model`, () => {
    const eerst = importeer(naam);
    const { xml, diagnostics } = naarExchangeXml(eerst, { naam: "Rondreis" });
    assert.deepEqual(diagnostics.filter((d) => d.severity !== "info"), []);
    const terug = lees(xml);
    assert.deepEqual(terug.diagnostics.filter((d) => d.severity === "error"), []);
    assert.deepEqual(vorm(terug), vorm(eerst));
  });
}

test("identifiers, meertalige namen en properties van een eerdere import blijven staan", () => {
  const eerst = importeer("properties-en-stijl.xml");
  const bron = parseExchange(fixture("properties-en-stijl.xml"), { DOMParser });
  const terug = parseExchange(naarExchangeXml(eerst).xml, { DOMParser });
  assert.deepEqual(Object.keys(terug.elements).sort(), Object.keys(bron.elements).sort());
  assert.deepEqual(Object.keys(terug.relationships).sort(), Object.keys(bron.relationships).sort());
  for (const [id, el] of Object.entries(bron.elements)) {
    assert.deepEqual(terug.elements[id].names, el.names);
    assert.deepEqual(terug.elements[id].properties.map((p) => p.waarden), el.properties.map((p) => p.waarden));
  }
  assert.equal(Object.keys(terug.propertyDefinitions).length, Object.keys(bron.propertyDefinitions).length);
});

test("een in Omnium gewijzigde naam wint van de bewaarde bron", () => {
  const eerst = importeer("minimaal-model.xml");
  const el = Object.values(eerst.elements).find((e) => !e.source);
  el.naam = "Hernoemd in Omnium";
  const terug = parseExchange(naarExchangeXml(eerst).xml, { DOMParser });
  assert.deepEqual(terug.elements[el.data.exchange.identifier].names, [{ lang: "nl", value: "Hernoemd in Omnium" }]);
});

test("een model uit Omnium zelf: geldige ids, toegang, invloed, junction, knikpunten en opschuiven", () => {
  const model = {
    elements: {
      "el:1": { id: "el:1", naam: "Burger & co", elementType: "business-actor", data: { beschrijving: "Vraagt <aan>" } },
      "2e": { id: "2e", naam: "Aanvraag", elementType: "business-object", data: { kleur: "#ffcc00" } },
      j: { id: "j", naam: "", elementType: "junction", data: { soort: "of" } },
      doel: { id: "doel", naam: "Snel", elementType: "goal", data: {} },
      r1: { id: "r1", naam: "", elementType: "toegang", source: "el:1", target: "2e", data: { toegang: "rw", knikken: [{ x: -40, y: 10 }] } },
      r2: { id: "r2", naam: "", elementType: "beinvloeding", source: "2e", target: "doel", data: { invloed: "+" } },
      r3: { id: "r3", naam: "", elementType: "trigger", source: "el:1", target: "j", data: {} },
      n: { id: "n", naam: "", elementType: "notitie", data: { tekst: "Let op" } },
      nl: { id: "nl", naam: "", elementType: "notitielijn", source: "n", target: "2e", data: {} },
      vreemd: { id: "vreemd", naam: "Regel", elementType: "constraint-annotatie", data: {} },
    },
    diagrams: {
      d1: {
        id: "d1",
        naam: "Overzicht",
        nodes: [
          { elementId: "el:1", position: { x: -100, y: 20 }, size: { width: 180, height: 70 } },
          { elementId: "2e", position: { x: 200, y: 20 } },
          { elementId: "j", position: { x: 90, y: 200 } },
          { elementId: "n", position: { x: 200, y: 200 }, size: { width: 120, height: 50 } },
          { elementId: "vreemd", position: { x: 0, y: 0 } },
        ],
        edges: [],
      },
    },
  };
  const { xml, diagnostics, stats } = naarExchangeXml(model, { naam: "Eigen model" });
  assert.deepEqual(stats, { elementen: 4, relaties: 3, views: 1, overgeslagen: 1 });
  assert.equal(diagnostics.filter((d) => d.code === "AMX-EXPORT-TYPE").length, 1);

  const exchange = parseExchange(xml, { DOMParser });
  assert.deepEqual(exchange.diagnostics, []);
  for (const id of [...Object.keys(exchange.elements), ...Object.keys(exchange.relationships)]) assert.match(id, /^[A-Za-z_][\w.-]*$/);
  assert.equal(exchange.elements["id-el_1"].names[0].value, "Burger & co");
  assert.equal(exchange.elements["id-el_1"].documentation[0].value, "Vraagt <aan>");
  assert.equal(exchange.elements.j.type, "OrJunction");
  assert.equal(exchange.relationships.r1.attributes.accessType, "ReadWrite");
  assert.equal(exchange.relationships.r2.attributes.modifier, "+");

  const view = Object.values(exchange.views)[0];
  // De view is 100 naar rechts geschoven: niets negatief, onderlinge afstanden gelijk.
  const actor = view.nodes.find((n) => n.elementRef === "id-el_1");
  const object = view.nodes.find((n) => n.elementRef === "id-2e");
  assert.deepEqual(actor.bounds, { x: 0, y: 20, w: 180, h: 70 });
  assert.equal(object.bounds.x, 300);
  assert.deepEqual(object.style.fillColor, { r: 255, g: 204, b: 0, a: null });
  assert.equal(view.nodes.find((n) => n.type === "Label").names[0].value, "Let op");
  assert.equal(view.nodes.length, 4, "het onbekende type heeft geen node");
  const toegang = view.connections.find((c) => c.relationshipRef === "r1");
  assert.deepEqual(toegang.bendpoints, [{ x: 60, y: 10 }]);
  assert.equal(view.connections.filter((c) => c.type === "Line").length, 1);
  assert.equal(view.connections.length, 3, "de relatie naar het doel heeft geen voorkomen op deze view");
});

test("een relatie zonder uiteinde valt weg, ook de relatie die naar haar wijst", () => {
  const model = {
    elements: {
      a: { id: "a", naam: "A", elementType: "business-actor", data: {} },
      x: { id: "x", naam: "X", elementType: "onbekend", data: {} },
      r: { id: "r", naam: "", elementType: "associatie", source: "a", target: "x", data: {} },
      rr: { id: "rr", naam: "", elementType: "associatie", source: "a", target: "r", data: {} },
    },
    diagrams: {},
  };
  const { xml, diagnostics, stats } = naarExchangeXml(model);
  assert.equal(stats.relaties, 0);
  assert.equal(diagnostics.filter((d) => d.code === "AMX-EXPORT-RELATIE").length, 2);
  assert.deepEqual(parseExchange(xml, { DOMParser }).diagnostics, []);
});

test("de transformatie schrijft één bestand voor de map", async () => {
  wisTransformaties();
  const eerst = importeer("meerdere-views.xml");
  const geschreven = [];
  registreerArchimateExport({ collectMapModel: () => ({ archimate05: eerst }), download: (naam, tekst) => geschreven.push({ naam, tekst }) });
  const [def] = getTransformaties("export", ["archimate05"]);
  assert.equal(def.id, "export-archimate-model-exchange");
  const uit = await def.run({ bronMap: "m1", mapNaam: "Mijn landschap" });
  assert.equal(uit.status, "success");
  assert.equal(geschreven[0].naam, "Mijn-landschap.xml");
  assert.equal(Object.keys(parseExchange(geschreven[0].tekst, { DOMParser }).views).length, 2);

  registreerArchimateExport({ collectMapModel: () => ({}) });
  await assert.rejects(() => getTransformaties("export")[0].run({ bronMap: "leeg" }), /Geen ArchiMate-elementen/);
  wisTransformaties();
});
