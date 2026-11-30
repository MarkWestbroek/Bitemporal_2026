import { test } from "node:test";
import assert from "node:assert/strict";
import { datumAlsTekst, jaarVan, naarMomenten, actiefMoment } from "./tijdlijn.js";

test("datumAlsTekst: onvolledige datum in het Nederlands", () => {
  assert.equal(datumAlsTekst("2017"), "2017");
  assert.equal(datumAlsTekst("2027-06"), "juni 2027");
  assert.equal(datumAlsTekst("2024-06-26"), "26 juni 2024");
  assert.equal(datumAlsTekst("1975-06-00"), "juni 1975");
  assert.equal(datumAlsTekst("1975-00-00"), "1975");
  assert.equal(datumAlsTekst("rond 2033"), "rond 2033");
  assert.equal(datumAlsTekst(null), "");
});

test("jaarVan", () => {
  assert.equal(jaarVan("2024-06-26"), "2024");
  assert.equal(jaarVan("x"), "x");
});

const cfg = { datum: "d", label: "l", rail: "r", titel: "t", tekst: "x", status: "s", volgorde: "v" };

test("naarMomenten: labels, terugval op de datum, toekomst", () => {
  const m = naarMomenten([
    { id: 1, d: "2024-06-26", t: "Transitie", x: "tekst", s: "gerealiseerd", v: 40 },
    { id: 2, d: "2028", l: "Tot en met 2028", t: "Voorbereiden", s: "verwacht", v: 80 },
    { id: 3, d: "2019", l: "2019 tot 2023", r: "2019–2023", t: "Van visie", s: "gerealiseerd", v: 30 },
  ], cfg);
  assert.deepEqual(m.map((x) => [x.id, x.wanneer, x.rail, x.toekomst]), [
    [3, "2019 tot 2023", "2019–2023", false],
    [1, "26 juni 2024", "2024", false],
    [2, "Tot en met 2028", "2028", true],
  ]);
});

test("naarMomenten: zonder volgorde op datum (2027 vóór 2027-06), en zonder titel weg", () => {
  const m = naarMomenten([
    { id: "b", d: "2027-06", t: "B" },
    { id: "a", d: "2027", t: "A" },
    { id: "c", d: "2017", t: "" },
  ], cfg);
  assert.deepEqual(m.map((x) => x.id), ["a", "b"]);
});

test("naarMomenten: een eigen lezer (veldpaden) en eigen toekomst-statussen", () => {
  const lees = (rij, pad) => pad.split(".").reduce((o, k) => o?.[k], rij);
  const m = naarMomenten([{ id: 1, moment: { datum: "2030" }, inhoud: { titel: "T" }, s: "plan" }],
    { datum: "moment.datum", titel: "inhoud.titel", status: "s", toekomst: ["plan"] }, lees);
  assert.equal(m[0].wanneer, "2030");
  assert.equal(m[0].toekomst, true);
});

test("actiefMoment: het vak het dichtst bij het midden", () => {
  assert.equal(actiefMoment([{ top: -400, bottom: -100 }, { top: 250, bottom: 450 }, { top: 700, bottom: 900 }], 400), 1);
  assert.equal(actiefMoment([], 400), 0);
});
