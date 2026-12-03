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

// ── De keuze bij het account op de server ────────────────────────────────────────────────────
import { voorkeurenMetKeuze, neemServerVoorkeuren, zetVoorkeurenZender, zetProfielkeuze, profielkeuze, zetProfielGebruiker, _herstelVoorTest } from "./profielsets.js";

function metOpslag() {
  const m = new Map();
  globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  _herstelVoorTest();
  const gestuurd = [];
  zetVoorkeurenZender(async (v) => gestuurd.push(JSON.parse(JSON.stringify(v))));
  return { m, gestuurd };
}
const tik = () => new Promise((r) => setTimeout(r, 0));

test("voorkeurenMetKeuze: andere sleutels blijven, geen keuze haalt de sleutel weg", () => {
  assert.deepEqual(voorkeurenMetKeuze({ thema: "donker" }, standaardKeuze()), { thema: "donker", profielkeuze: standaardKeuze() });
  assert.deepEqual(voorkeurenMetKeuze({ thema: "donker", profielkeuze: standaardKeuze() }, null), { thema: "donker" });
  assert.deepEqual(voorkeurenMetKeuze(null, null), {});
});

test("een oudere api (geen voorkeuren): de keuze blijft in de browser en er gaat niets naar de server", async () => {
  const { gestuurd } = metOpslag();
  zetProfielGebruiker("anna");
  neemServerVoorkeuren(undefined);
  zetProfielkeuze(standaardKeuze());
  await tik();
  assert.deepEqual(gestuurd, []);
  assert.deepEqual(profielkeuze(), standaardKeuze());
});

test("de server is de bron: de voorinstelling van de beheerder geldt, een wijziging gaat terug", async () => {
  const { gestuurd } = metOpslag();
  zetProfielGebruiker("anna");
  const status = { thema: "donker", profielkeuze: { sets: ["toegang"], aan: [], uit: [] } };
  neemServerVoorkeuren(status);
  assert.deepEqual(profielkeuze(), { sets: ["toegang"], aan: [], uit: [] });
  zetProfielkeuze(metSet(profielkeuze(), "gegevens", true));
  await tik();
  assert.deepEqual(gestuurd, [{ thema: "donker", profielkeuze: { sets: ["toegang", "gegevens"], aan: [], uit: [] } }]);
  // Hetzelfde antwoord van de server nog eens (een andere component koppelt aan) draait niets terug.
  neemServerVoorkeuren(status);
  assert.deepEqual(profielkeuze().sets, ["toegang", "gegevens"]);
  // Alles tonen wist de sleutel op de server.
  zetProfielkeuze(null);
  await tik();
  assert.deepEqual(gestuurd[1], { thema: "donker" });
});

test("een keuze van vóór de server gaat één keer mee; daarna wint de server", async () => {
  const { gestuurd } = metOpslag();
  zetProfielGebruiker("anna");
  zetProfielkeuze(standaardKeuze()); // nog zonder server
  neemServerVoorkeuren({});
  await tik();
  assert.deepEqual(gestuurd, [{ profielkeuze: standaardKeuze() }]);
  assert.deepEqual(profielkeuze(), standaardKeuze());
  // Een volgende sessie waarin de server niets heeft (elders "toon alles" gekozen): de server wint.
  neemServerVoorkeuren({});
  assert.equal(profielkeuze(), null);
});

test("een mislukte verzending laat de keuze in de browser staan", async () => {
  metOpslag();
  zetVoorkeurenZender(async () => { throw new Error("HTTP 409"); });
  zetProfielGebruiker("mark@pf");
  neemServerVoorkeuren({});
  zetProfielkeuze(standaardKeuze());
  await tik();
  assert.deepEqual(profielkeuze(), standaardKeuze());
});
