import test from "node:test";
import assert from "node:assert/strict";
import { leesDiepeLink, zonderDiepeLink, zoekDoel, zetWachtendeFocus, neemWachtendeFocus } from "./diepeLink.js";

test("diepe link: lezen, ongeldige waarden vallen weg, niets = null", () => {
  assert.deepEqual(leesDiepeLink("?project=abc-123&diagram=archimate::d1&element=e_1&map=map_9"), {
    project: "abc-123",
    diagram: "archimate::d1",
    element: "e_1",
    map: "map_9",
  });
  assert.deepEqual(leesDiepeLink("?project=a%20b&element=e1"), { element: "e1" });
  assert.equal(leesDiepeLink("?foo=1"), null);
  assert.equal(leesDiepeLink(""), null);
  assert.equal(zonderDiepeLink("?project=p&x=1&element=e"), "?x=1");
  assert.equal(zonderDiepeLink("?project=p"), "");
});

const talen = [
  {
    id: "canoniek-uml",
    elements: { k1: { naam: "Persoon", data: { uuid: "11111111-2222-3333-4444-555555555555" } } },
    diagrams: { dA: { naam: "Overzicht", nodes: [{ elementId: "k1" }] } },
  },
  {
    id: "archimate",
    elements: { c1: { naam: "Artikel 3", data: {} }, c2: { naam: "Los" } },
    diagrams: {
      dZ: { naam: "Zwet", nodes: [{ elementId: "c1" }] },
      dB: { naam: "Beleid", nodes: [{ elementId: "c1" }] },
    },
  },
];

test("diepe link: diagram met of zonder profiel, element op id of uuid", () => {
  assert.deepEqual(zoekDoel({ diagram: "archimate::dB", element: "c1" }, talen), {
    profielId: "archimate",
    diagramId: "dB",
    elementId: "c1",
    problemen: [],
  });
  assert.deepEqual(zoekDoel({ diagram: "dA" }, talen), { profielId: "canoniek-uml", diagramId: "dA", problemen: [] });
  const opUuid = zoekDoel({ element: "11111111-2222-3333-4444-555555555555" }, talen);
  assert.equal(opUuid.elementId, "k1");
  assert.equal(opUuid.diagramId, "dA");
});

test("diepe link: alleen een element kiest het eerste diagram op naam", () => {
  const d = zoekDoel({ element: "c1" }, talen);
  assert.equal(d.profielId, "archimate");
  assert.equal(d.diagramId, "dB"); // Beleid vóór Zwet
  assert.deepEqual(d.problemen, []);
});

test("diepe link: wat niet bestaat of niet klopt, wordt gemeld", () => {
  assert.match(zoekDoel({ diagram: "xx" }, talen).problemen[0], /niet in dit project/);
  assert.match(zoekDoel({ element: "nee" }, talen).problemen[0], /niet in dit project/);
  assert.match(zoekDoel({ element: "c2" }, talen).problemen[0], /geen enkel diagram/);
  assert.match(zoekDoel({ diagram: "archimate::dZ", element: "c2" }, talen).problemen[0], /niet op dit diagram/);
  assert.match(zoekDoel({ diagram: "dA", element: "c1" }, talen).problemen[0], /andere taal/);
});

test("diepe link: wachtende focus geldt één keer en alleen voor dat diagram", () => {
  zetWachtendeFocus({ profielId: "archimate", diagramId: "dB", elementId: "c1" });
  assert.equal(neemWachtendeFocus("archimate", "dZ"), null);
  assert.equal(neemWachtendeFocus("archimate", "dB"), "c1");
  assert.equal(neemWachtendeFocus("archimate", "dB"), null);
});
