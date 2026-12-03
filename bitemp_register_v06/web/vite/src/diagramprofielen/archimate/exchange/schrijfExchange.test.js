// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/archimate/exchange/schrijfExchange.test.js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DOMParser } from "@xmldom/xmldom";

import { parseExchange } from "./parseExchange.js";
import { naarCoreModel } from "./naarCoreModel.js";
import { naarExchangeXml, exchangeTypeVan, RELATIE_NAAR_EXCHANGE } from "./schrijfExchange.js";
import { ELEMENT_TYPE_MAPPING, RELATIONSHIP_TYPE_MAPPING, mapElementType, mapRelationshipType } from "./typeMapping.js";
import { registreerArchimateExport, mappenOnder } from "./archimateExport.js";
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

// ── Nesting en mappen (03-12) ──

/** Per view: kind-identifier → ouder-identifier, zoals het in het bestand staat. */
function nesting(exchange) {
  const uit = {};
  const loop = (n, ouder) => {
    if (ouder) uit[n.identifier] = ouder;
    n.nodes.forEach((k) => loop(k, n.identifier));
  };
  for (const v of Object.values(exchange.views)) v.nodes.forEach((n) => loop(n, null));
  return uit;
}

test("nesting: een node binnen een andere staat in die node, met absolute coördinaten; de rondreis geeft dezelfde nesting", () => {
  const bron = parseExchange(fixture("voorkomens-label-container.xml"), { DOMParser });
  const terug = parseExchange(naarExchangeXml(naarCoreModel(bron, { importId: "test" })).xml, { DOMParser });
  assert.deepEqual(nesting(bron), { "component-1": "kader", "component-2": "kader" });
  assert.deepEqual(nesting(terug), nesting(bron));
  const kader = Object.values(terug.views)[0].nodes.find((n) => n.identifier === "kader");
  assert.deepEqual(kader.nodes.map((n) => n.bounds), [{ x: 130, y: 140, w: 180, h: 70 }, { x: 530, y: 140, w: 180, h: 70 }]);
  // De notitie ligt in de bron los over het kader: dat blijft zo, zolang ze niet verplaatst is.
  assert.equal(nesting(terug).label, undefined);
  // Verplaatst binnen het kader: dan telt de plek op het diagram.
  const core = naarCoreModel(bron, { importId: "test" });
  const notitie = Object.values(core.diagrams)[0].nodes.find((n) => n.exchange.identifier === "label");
  notitie.position = { x: 300, y: 320 };
  assert.equal(nesting(parseExchange(naarExchangeXml(core).xml, { DOMParser })).label, "kader");
});

test("nesting: de kleinste omvattende node is de ouder; een junction of notitie omvat niets; uit met de optie", () => {
  const el = (id, type, data = {}) => ({ id, naam: id, elementType: type, data });
  const model = {
    elements: { groot: el("groot", "grouping"), midden: el("midden", "app-component"), klein: el("klein", "app-functie"), half: el("half", "data-object"), noot: el("noot", "notitie", { tekst: "x" }), inNoot: el("inNoot", "goal") },
    diagrams: { d: { id: "d", naam: "D", nodes: [
      { elementId: "klein", position: { x: 60, y: 60 }, size: { width: 80, height: 40 } },
      { elementId: "groot", position: { x: 0, y: 0 }, size: { width: 500, height: 300 } },
      { elementId: "midden", position: { x: 40, y: 40 }, size: { width: 200, height: 120 } },
      { elementId: "half", position: { x: 450, y: 250 }, size: { width: 100, height: 100 } },
      { elementId: "noot", position: { x: 600, y: 0 }, size: { width: 300, height: 300 } },
      { elementId: "inNoot", position: { x: 650, y: 50 }, size: { width: 100, height: 50 } },
    ], edges: [] } },
  };
  const genest = nesting(parseExchange(naarExchangeXml(model).xml, { DOMParser }));
  assert.deepEqual(genest, { "d-midden": "d-groot", "d-klein": "d-midden" }, "half steekt uit en inNoot ligt in een notitie: beide los");
  assert.deepEqual(nesting(parseExchange(naarExchangeXml(model, { nesting: false }).xml, { DOMParser })), {});
});

test("mappen: de map uit een eerdere import gaat terug; voor een view gaat de map van het project voor, voor een element de map uit de import", () => {
  const eerst = importeer("meerdere-views.xml");
  const landschap = Object.values(eerst.diagrams).find((d) => d.naam === "Landschap");
  assert.deepEqual(landschap.exchange.map, ["Architectuur"]);
  const mappen = (xml) => {
    const uit = {};
    const loop = (items, pad) => items.forEach((i) => (i.identifierRef ? (uit[i.identifierRef] = pad.join("/")) : loop(i.items, [...pad, i.labels[0]?.value])));
    loop(parseExchange(xml, { DOMParser }).organizations, []);
    return uit;
  };
  assert.deepEqual(mappen(naarExchangeXml(eerst).xml), { landschap: "Architectuur" });
  // Het project zet de view in Views/Overzicht en een element in Applicaties.
  const app = Object.values(eerst.elements).find((e) => e.naam === "Zaaksysteem");
  const mapVan = (soort, id) => (soort === "diagram" && id === landschap.id ? ["Views", "Overzicht"] : soort === "element" && id === app.id ? ["Applicaties"] : null);
  const uit = naarExchangeXml(eerst, { mapVan });
  assert.deepEqual(mappen(uit.xml), { landschap: "Views/Overzicht", app: "Applicaties" });
  // En de import leest ze terug als pad.
  const terug = lees(uit.xml);
  assert.deepEqual(Object.values(terug.diagrams).find((d) => d.naam === "Landschap").exchange.map, ["Views", "Overzicht"]);
  assert.deepEqual(Object.values(terug.elements).find((e) => e.naam === "Zaaksysteem").data.exchange.map, ["Applicaties"]);
  // Het element heeft nu een map uit de import: die blijft, ook als het project het elders zet.
  assert.equal(mappen(naarExchangeXml(terug, { mapVan: (soort) => (soort === "element" ? ["Elders"] : null) }).xml).app, "Applicaties");
});

test("de transformatie neemt submappen mee: één bestand, relaties tussen mappen, mappen als organizations", async () => {
  wisTransformaties();
  const el = (id, type, extra = {}) => ({ id, naam: id, elementType: type, data: {}, ...extra });
  const elements = { a: el("a", "business-actor"), b: el("b", "business-rol"), r: el("r", "toewijzing", { naam: "", source: "a", target: "b" }) };
  const dg = (id, elementId) => ({ id, naam: id, nodes: [{ elementId, position: { x: 0, y: 0 } }], edges: [] });
  const perMap = { wortel: { elements: { a: elements.a }, diagrams: { d1: dg("d1", "a") } }, sub: { elements: { b: elements.b }, diagrams: { d2: dg("d2", "b") } }, diep: { elements: {}, diagrams: {} } };
  const staat = {
    mappen: { wortel: { id: "wortel", naam: "Model", ouderId: null }, sub: { id: "sub", naam: "Rollen", ouderId: "wortel" }, diep: { id: "diep", naam: "Diep", ouderId: "sub" }, elders: { id: "elders", naam: "Elders", ouderId: null } },
    plaatsing: { "archimate05::d1": "wortel", "archimate05::d2": "sub", "el::archimate05::b": "diep", "archimate05::x": "elders" },
  };
  assert.deepEqual([...mappenOnder(staat.mappen, "wortel")], [["wortel", []], ["sub", ["Rollen"]], ["diep", ["Rollen", "Diep"]]]);
  assert.deepEqual([...mappenOnder(staat.mappen, "wortel", false)], [["wortel", []]]);
  const geschreven = [];
  registreerArchimateExport({
    collectMapModel: (id) => ({ archimate05: perMap[id] }),
    getModellerenState: () => staat,
    getProfieltype: () => ({ useStore: { getState: () => ({ elements }) } }),
    download: (naam, tekst) => geschreven.push(tekst),
  });
  const [def] = getTransformaties("export", ["archimate05"]);
  await def.run({ bronMap: "wortel", mapNaam: "Model" });
  const met = parseExchange(geschreven[0], { DOMParser });
  assert.deepEqual(Object.keys(met.elements).sort(), ["a", "b"]);
  assert.deepEqual(Object.keys(met.relationships), ["r"], "de relatie tussen de twee mappen gaat mee");
  assert.equal(Object.keys(met.views).length, 2);
  assert.equal(met.organizations[0].labels[0].value, "Rollen");
  assert.deepEqual(met.organizations[0].items.map((i) => i.identifierRef || i.labels[0].value), ["Diep", "d2"]);
  assert.deepEqual(met.organizations[0].items[0].items.map((i) => i.identifierRef), ["b"]);

  await def.run({ bronMap: "wortel", mapNaam: "Model", opties: { submappen: false } });
  const zonder = parseExchange(geschreven[1], { DOMParser });
  assert.deepEqual(Object.keys(zonder.elements), ["a"]);
  assert.deepEqual(zonder.organizations, []);
  wisTransformaties();
});
