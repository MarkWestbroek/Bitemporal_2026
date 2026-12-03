// van32.test.js — ArchiMate 3.2 → 4: elementen één op één, relaties volgens bijlage E.4.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/archimate4/van32.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { archimate32Naar4, relatieNaar4, voegIn, voorvoegsel } from "./van32.js";
import { magVolgensTabel } from "./descriptor.js";

const el = (id, elementType, naam = id, data = {}) => ({ id, naam, elementType, compartimenten: [], data });
const lijn = (id, elementType, source, target, data = {}) => ({ id, naam: "", elementType, source, target, compartimenten: [], data });

const MODEL = {
  elements: Object.fromEntries(
    [
      el("proces", "business-proces", "Aanvraag behandelen", { uuid: "u-1", kleur: "#fff" }),
      el("dienst", "business-service", "Vergunning verlenen"),
      el("appdienst", "app-service", "Zaak registreren"),
      el("pad", "pad", "Glasvezel"),
      el("node", "node", "Server"),
      el("doel", "goal", "Snelle afhandeling"),
      el("uitkomst", "outcome", "Binnen 8 weken"),
      el("interactie", "business-interactie", "Overleg"),
      el("j", "junction", ""),
      lijn("r1", "realisatie", "proces", "dienst"),
      lijn("r2", "realisatie", "appdienst", "dienst"), // tussen services: mag niet meer
      lijn("r3", "aggregatie", "pad", "node"), // pad aggregeert node: wordt realisatie node → pad
      lijn("r4", "trigger", "doel", "uitkomst"), // mag nergens: associatie
      lijn("r5", "toegang", "proces", "dienst", { toegang: "r" }), // proces → service kent geen toegang
      lijn("r6", "trigger", "interactie", "j"),
      lijn("r7", "realisatie", "proces", "buiten"), // doel buiten de map
    ].map((e) => [e.id, e])
  ),
  diagrams: {
    d1: {
      id: "d1", naam: "Dienst", diagramType: "archimate",
      nodes: [{ elementId: "proces", position: { x: 10, y: 20 } }, { elementId: "dienst", position: { x: 300, y: 20 }, nodeId: "dienst" }],
      edges: [], verborgenConnectoren: ["r1"], connectorVoorkomens: { r2: { bronNodeId: "appdienst", doelNodeId: "dienst" } },
    },
  },
};

test("relatieNaar4: de drie regels van bijlage E.4, in volgorde", () => {
  assert.deepEqual(relatieNaar4("realisatie", "business-proces", "business-service"), { type: "realisatie" });
  assert.deepEqual(relatieNaar4("aggregatie", "pad", "node"), { type: "realisatie", omgekeerd: true, regel: "pad" });
  assert.deepEqual(relatieNaar4("realisatie", "app-service", "business-service"), { type: "specialisatie", regel: "service" });
  assert.deepEqual(relatieNaar4("trigger", "goal", "outcome"), { type: "associatie", regel: "associatie" });
  assert.deepEqual(relatieNaar4("trigger", "business-proces", "junction"), { type: "trigger" });
  assert.deepEqual(relatieNaar4("notitielijn", "notitie", "goal"), { type: "notitielijn" }, "geen ArchiMate-relatie: ongemoeid");
});

test("elementen één op één, met nieuwe ids, zonder uuid, en een kruisverband naar 3.2", () => {
  const uit = archimate32Naar4(MODEL, { mapId: "map 1" });
  const v = voorvoegsel("map 1");
  assert.equal(v, "a4_map_1_");
  assert.equal(uit.telling.elementen, 9);
  const proces = uit.elements[`${v}proces`];
  assert.equal(proces.elementType, "business-proces");
  assert.deepEqual(proces.data, { kleur: "#fff", uit32: "map 1" });
  assert.equal(uit.elements[`${v}interactie`].elementType, "business-interactie", "specialisatie van proces, zelfde id");
  assert.equal(uit.kruisverbanden.length, 8, "geen kruisverband voor de junction");
  assert.ok(uit.kruisverbanden.some((k) => k.id32 === "proces" && k.id4 === `${v}proces`));
});

test("relaties: wat mag blijft, de rest volgens de regels, met meldingen", () => {
  const uit = archimate32Naar4(MODEL, { mapId: "m" });
  const r = (id) => uit.elements[`a4_m_${id}`];
  assert.equal(r("r1").elementType, "realisatie");
  assert.equal(r("r1").data.was32, undefined);
  assert.deepEqual([r("r2").elementType, r("r2").source, r("r2").target, r("r2").data.was32], ["specialisatie", "a4_m_appdienst", "a4_m_dienst", "realisatie"]);
  assert.deepEqual([r("r3").elementType, r("r3").source, r("r3").target], ["realisatie", "a4_m_node", "a4_m_pad"]);
  assert.equal(r("r4").elementType, "associatie");
  assert.deepEqual(r("r5").data, { uit32: "m", was32: "toegang" }, "de eigenschap van het oude type gaat weg");
  assert.equal(r("r6").elementType, "trigger");
  assert.equal(r("r7"), undefined, "een lijn naar buiten de map gaat niet mee");
  assert.deepEqual(uit.telling, { elementen: 9, relaties: 6, omgezet: 4, associatie: 2 });
  assert.deepEqual(uit.meldingen.map((m) => m.niveau), ["info", "info", "waarschuwing", "waarschuwing"]);
  assert.match(uit.meldingen[2].bericht, /mag in ArchiMate 4 niet .* het is nu een associatie/);
  // Na afloop mag elke ArchiMate-relatie volgens de tabel.
  for (const e of Object.values(uit.elements)) {
    if (e.source) assert.ok(magVolgensTabel(e.elementType, uit.elements[e.source].elementType, uit.elements[e.target].elementType), e.id);
  }
});

test("diagrammen: zelfde opstelling, overal de nieuwe ids, diagramtype archimate4", () => {
  const d = archimate32Naar4(MODEL, { mapId: "m" }).diagrams.a4_m_d1;
  assert.equal(d.diagramType, "archimate4");
  assert.equal(d.naam, "Dienst");
  assert.deepEqual(d.nodes, [{ elementId: "a4_m_proces", position: { x: 10, y: 20 } }, { elementId: "a4_m_dienst", position: { x: 300, y: 20 }, nodeId: "a4_m_dienst" }]);
  assert.deepEqual(d.verborgenConnectoren, ["a4_m_r1"]);
  assert.deepEqual(d.connectorVoorkomens, { a4_m_r2: { bronNodeId: "a4_m_appdienst", doelNodeId: "a4_m_dienst" } });
});

test("voegIn: opnieuw uitvoeren werkt bij en laat andermans werk en verplaatste knopen staan", () => {
  const eigen = { x: el("x", "goal", "Eigen doel") };
  const eerste = voegIn({ elements: eigen, diagrams: {} }, archimate32Naar4(MODEL, { mapId: "m" }), "m");
  assert.ok(eerste.elements.x && eerste.elements.a4_m_proces);
  assert.deepEqual(eerste.weg, []);
  // De gebruiker verplaatst een knoop in het 4-diagram; in 3.2 verdwijnt de dienst en komt er een actor bij.
  const staat = { elements: eerste.elements, diagrams: { ...eerste.diagrams, a4_m_d1: { ...eerste.diagrams.a4_m_d1, nodes: eerste.diagrams.a4_m_d1.nodes.map((n) => (n.elementId === "a4_m_proces" ? { ...n, position: { x: 99, y: 99 } } : n)) } } };
  const { dienst, r1, r2, r5, ...rest } = MODEL.elements;
  const nieuw = { elements: { ...rest, actor: el("actor", "business-actor", "Gemeente") }, diagrams: { d1: { ...MODEL.diagrams.d1, nodes: [MODEL.diagrams.d1.nodes[0], { elementId: "actor", position: { x: 5, y: 5 } }], verborgenConnectoren: [], connectorVoorkomens: {} } } };
  const tweede = voegIn(staat, archimate32Naar4(nieuw, { mapId: "m" }), "m");
  assert.ok(tweede.elements.x, "eigen werk blijft");
  assert.deepEqual(tweede.weg.sort(), ["a4_m_dienst", "a4_m_r1", "a4_m_r2", "a4_m_r5"]);
  assert.deepEqual(tweede.diagrams.a4_m_d1.nodes, [{ elementId: "a4_m_proces", position: { x: 99, y: 99 } }, { elementId: "a4_m_actor", position: { x: 5, y: 5 } }]);
});
