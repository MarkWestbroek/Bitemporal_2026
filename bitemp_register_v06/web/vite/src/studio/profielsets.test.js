import test from "node:test";
import assert from "node:assert/strict";
import { PROFIELSETS, STANDAARD_SETS, setsVan, staatAan, aangebodenTalen, metSet, metTaal, leesKeuze, standaardKeuze } from "./profielsets.js";

const P = ["diagram05", "bpmnMotor05", "oas05", "cedar05", "dyn-eigen"].map((id) => ({ id }));
const ids = (l) => l.map((p) => p.id);

test("de sets: unieke id's, de standaardsets bestaan", () => {
  assert.equal(new Set(PROFIELSETS.map((s) => s.id)).size, PROFIELSETS.length);
  for (const s of STANDAARD_SETS) assert.ok(PROFIELSETS.some((x) => x.id === s), s);
  assert.deepEqual(setsVan("bpmnMotor05"), ["processen", "inrichten"]);
  // Een eigen profiel, of een taal die nog niet is ingedeeld, valt in Ontwerper.
  assert.deepEqual(setsVan("dyn-eigen"), ["ontwerper"]);
});

test("zonder keuze staat alles aan", () => {
  assert.equal(staatAan("oas05", null), true);
  assert.deepEqual(ids(aangebodenTalen(P, null)), ids(P));
});

test("de standaardkeuze: Gegevens en Processen en regels", () => {
  const k = standaardKeuze();
  assert.deepEqual(ids(aangebodenTalen(P, k)), ["diagram05", "bpmnMotor05"]);
});

test("een taal in twee sets staat aan zolang een van beide aan staat", () => {
  assert.equal(staatAan("bpmnMotor05", { sets: ["inrichten"], aan: [], uit: [] }), true);
  assert.equal(staatAan("bpmnMotor05", { sets: ["gegevens"], aan: [], uit: [] }), false);
});

test("een taal met inhoud in het open project blijft zichtbaar", () => {
  const k = standaardKeuze();
  assert.deepEqual(ids(aangebodenTalen(P, k, (p) => p.id === "cedar05")), ["diagram05", "bpmnMotor05", "cedar05"]);
});

test("metTaal: een uitzondering alleen als ze van de sets afwijkt", () => {
  let k = standaardKeuze();
  k = metTaal(k, "oas05", true);
  assert.deepEqual(k, { sets: ["gegevens", "processen"], aan: ["oas05"], uit: [] });
  k = metTaal(k, "oas05", false);
  assert.deepEqual(k, { sets: ["gegevens", "processen"], aan: [], uit: [] });
  k = metTaal(k, "diagram05", false);
  assert.deepEqual(k.uit, ["diagram05"]);
  assert.equal(staatAan("diagram05", k), false);
  assert.deepEqual(metTaal(k, "diagram05", true).uit, []);
});

test("metSet: de set omzetten laat de uitzonderingen van die set vervallen", () => {
  let k = metTaal(standaardKeuze(), "diagram05", false);
  k = metSet(k, "gegevens", false);
  assert.deepEqual(k, { sets: ["processen"], aan: [], uit: [] });
  k = metSet(k, "gegevens", true);
  assert.equal(staatAan("diagram05", k), true);
  // Een uitzondering in een andere set blijft staan.
  k = metSet(metTaal(k, "oas05", true), "gegevens", false);
  assert.deepEqual(k.aan, ["oas05"]);
});

test("leesKeuze: onbruikbare waarden worden geen keuze of een lege lijst", () => {
  assert.equal(leesKeuze(null), null);
  assert.equal(leesKeuze("x"), null);
  assert.deepEqual(leesKeuze({ sets: ["gegevens", 3], aan: "nee" }), { sets: ["gegevens"], aan: [], uit: [] });
});
