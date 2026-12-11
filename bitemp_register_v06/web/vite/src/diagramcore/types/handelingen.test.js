import test from "node:test";
import assert from "node:assert/strict";

import { handelingenVanDiagram, handelingenVanType, handelingenOverzicht, voerHandelingUit, standVerschil } from "./handelingen.js";

const descriptor = {
  id: "proef",
  acties: [
    { id: "schuif-alles", label: "Alles opschuiven", omschrijving: "Schuift elk element 10 naar rechts.", doe: ({ s, diagramId }) => {
      const d = s.diagrams[diagramId];
      s.patchDiagrammen({ zet: { [diagramId]: { ...d, nodes: d.nodes.map((n) => ({ ...n, position: { x: n.position.x + 10, y: n.position.y } })) } } });
    } },
    { id: "zonder-code", label: "Telt niet" },
  ],
  elementTypes: [
    { id: "basis", isAbstract: true, acties: [{ id: "merk", label: "Merken", doe: (el, { s, nodeId }) => s.updateElement(el.id, { data: { merk: nodeId } }) }] },
    { id: "ding", erft: "basis", acties: [{ id: "weg", label: "Weghalen", doe: (el, { s }) => s.patchElementen({ wis: [el.id] }) }] },
    { id: "ander" },
  ],
};
const stand = () => ({
  elements: { a: { id: "a", elementType: "ding", data: {} }, b: { id: "b", elementType: "ander", data: {} }, c: { id: "c", elementType: "ding", data: {} } },
  diagrams: { d: { id: "d", nodes: [{ elementId: "a", position: { x: 0, y: 0 } }, { elementId: "a", nodeId: "a#2", position: { x: 50, y: 0 } }, { elementId: "b", position: { x: 100, y: 0 } }] } },
  diagramId: "d",
});

test("handelingen van het diagramtype en van een type (met erfenis)", () => {
  assert.deepEqual(handelingenVanDiagram(descriptor).map((a) => a.id), ["schuif-alles"]);
  assert.deepEqual(handelingenVanType(descriptor, "ding").map((a) => a.id), ["merk", "weg"]);
  assert.deepEqual(handelingenVanType(descriptor, "ander"), []);
  assert.deepEqual(handelingenOverzicht(descriptor), [
    { id: "schuif-alles", label: "Alles opschuiven", omschrijving: "Schuift elk element 10 naar rechts.", diagram: true },
    { id: "merk", label: "Merken", typen: ["ding"] },
    { id: "weg", label: "Weghalen", typen: ["ding"] },
  ]);
});

test("handeling op het diagram: nieuwe stand, de invoer blijft zoals ze was", () => {
  const voor = stand();
  const na = voerHandelingUit(descriptor, "schuif-alles", voor);
  assert.equal(na.uitgevoerd, 1);
  assert.deepEqual(na.diagrams.d.nodes.map((n) => n.position.x), [10, 60, 110]);
  assert.deepEqual(voor.diagrams.d.nodes.map((n) => n.position.x), [0, 50, 100]);
  const v = standVerschil(voor, na);
  assert.deepEqual(Object.keys(v.diagrams.zet), ["d"]);
  assert.deepEqual(v.elements, { zet: {}, wis: [] });
});

test("handeling op elementen: elk voorkomen, en overslaan wat niet kan", () => {
  const voor = stand();
  const na = voerHandelingUit(descriptor, "merk", { ...voor, elementIds: ["a", "b", "c", "x"] });
  assert.equal(na.uitgevoerd, 1);
  assert.equal(na.elements.a.data.merk, "a#2", "het laatste voorkomen van a");
  assert.deepEqual(na.overgeslagen, ["b", "c", "x"], "b kent de handeling niet, c staat niet op het diagram, x bestaat niet");
  const weg = voerHandelingUit(descriptor, "weg", { ...voor, elementIds: ["a"] });
  assert.deepEqual(standVerschil(voor, weg).elements.wis, ["a"]);
});

test("onbekende handeling of fout in de code: een melding, geen wijziging", () => {
  const voor = stand();
  assert.match(voerHandelingUit(descriptor, "bestaat-niet", voor).fout, /bestaat niet/);
  assert.match(voerHandelingUit(descriptor, "schuif-alles", { ...voor, diagramId: "x" }).fout, /diagram x/);
  const stuk = { id: "stuk", acties: [{ id: "boem", label: "Boem", doe: () => { throw new Error("mis"); } }] };
  const na = voerHandelingUit(stuk, "boem", voor);
  assert.equal(na.fout, "mis");
  assert.equal(na.elements, voor.elements);
});

test("withoutDiagram (M3 1.11.0): ook op een element zonder voorkomen, één keer met nodeId null; zonder de vlag nog steeds overgeslagen", () => {
  const metVlag = {
    id: "proef",
    elementTypes: [
      { id: "ding", acties: [
        { id: "stempel", label: "Stempelen", withoutDiagram: true, doe: (el, { s, nodeId }) => s.updateElement(el.id, { data: { gestempeld: (el.data?.gestempeld || 0) + 1, nodeId } }) },
        { id: "merk", label: "Merken", doe: (el, { s, nodeId }) => s.updateElement(el.id, { data: { merk: nodeId } }) },
      ] },
    ],
  };
  const voor = stand();
  // c staat op geen diagram: met de vlag één keer, nodeId null.
  const na = voerHandelingUit(metVlag, "stempel", { ...voor, elementIds: ["c"] });
  assert.equal(na.uitgevoerd, 1);
  assert.deepEqual(na.overgeslagen, []);
  assert.equal(na.elements.c.data.gestempeld, 1);
  assert.equal(na.elements.c.data.nodeId, null);
  // a staat er twee keer op: zoals altijd per voorkomen.
  const opDiagram = voerHandelingUit(metVlag, "stempel", { ...voor, elementIds: ["a"] });
  assert.equal(opDiagram.elements.a.data.gestempeld, 2);
  // Zonder de vlag: c wordt overgeslagen.
  const zonder = voerHandelingUit(metVlag, "merk", { ...voor, elementIds: ["c"] });
  assert.equal(zonder.uitgevoerd, 0);
  assert.deepEqual(zonder.overgeslagen, ["c"]);
});
