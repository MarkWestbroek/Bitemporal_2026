import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alsGetal, bouwGrafiekgegevens, grafiekFout, grafiekOptie, isGestapeld, kruistabelKleur, kruistabelMaximum, kruistabelTotalen,
  meetwaardeNaam, teltOp, KLEURSCHAAL, MAX_KRUISTABELKOLOMMEN, MAX_REEKSEN, MAX_TAARTPUNTEN,
} from "./grafiek.js";

const lees = (rij, pad) => rij[pad];

test("zonder meetwaarde telt de grafiek rijen per categorie, in volgorde van voorkomen", () => {
  const rijen = [{ fase: "idee" }, { fase: "bouw" }, { fase: "idee" }, { fase: null }];
  const g = bouwGrafiekgegevens(rijen, lees, { categorie: "fase" });
  assert.deepEqual(g.categorieen, ["idee", "bouw", "(leeg)"]);
  assert.deepEqual(g.reeksen, [{ naam: "aantal", waarden: [2, 1, 1] }]);
  assert.equal(g.overgeslagen, 0);
});

test("met meetwaarde: som is de standaard, gemiddelde/minimum/maximum op verzoek", () => {
  const rijen = [{ k: "a", n: 2 }, { k: "a", n: "4,5" }, { k: "b", n: 10 }];
  const som = bouwGrafiekgegevens(rijen, lees, { categorie: "k", meetwaarde: "n" });
  assert.deepEqual(som.reeksen[0].waarden, [6.5, 10]);
  const gem = bouwGrafiekgegevens(rijen, lees, { categorie: "k", meetwaarde: "n", aggregatie: "gemiddelde" });
  assert.deepEqual(gem.reeksen[0].waarden, [3.25, 10]);
  assert.equal(gem.reeksen[0].naam, "gemiddelde n");
  const min = bouwGrafiekgegevens(rijen, lees, { categorie: "k", meetwaarde: "n", aggregatie: "minimum" });
  assert.deepEqual(min.reeksen[0].waarden, [2, 10]);
  const max = bouwGrafiekgegevens(rijen, lees, { categorie: "k", meetwaarde: "n", aggregatie: "maximum" });
  assert.deepEqual(max.reeksen[0].waarden, [4.5, 10]);
});

test("een meetwaarde die geen getal is wordt overgeslagen en geteld", () => {
  const rijen = [{ k: "a", n: 1 }, { k: "a", n: "onbekend" }, { k: "b", n: null }];
  const g = bouwGrafiekgegevens(rijen, lees, { categorie: "k", meetwaarde: "n" });
  assert.deepEqual(g.categorieen, ["a"]);
  assert.deepEqual(g.reeksen[0].waarden, [1]);
  assert.equal(g.overgeslagen, 2);
});

test("een reeks geeft één reeks per waarde; een ontbrekende cel is null, geen nul", () => {
  const rijen = [{ k: "a", r: "x", n: 1 }, { k: "b", r: "x", n: 2 }, { k: "a", r: "y", n: 5 }];
  const g = bouwGrafiekgegevens(rijen, lees, { categorie: "k", meetwaarde: "n", reeks: "r" });
  assert.deepEqual(g.reeksen, [{ naam: "x", waarden: [1, 2] }, { naam: "y", waarden: [5, null] }]);
});

test("meer reeksen dan kleuren: de staart gaat op in Overig", () => {
  const rijen = Array.from({ length: MAX_REEKSEN + 3 }, (_, i) => ({ k: "a", r: `r${i}` }));
  const g = bouwGrafiekgegevens(rijen, lees, { categorie: "k", reeks: "r" });
  assert.equal(g.reeksen.length, MAX_REEKSEN);
  assert.equal(g.reeksen.at(-1).naam, "Overig");
  assert.deepEqual(g.reeksen.at(-1).waarden, [4]);
  assert.equal(g.samengevoegd, 4);
  // De som over alle reeksen blijft het aantal rijen.
  assert.equal(g.reeksen.reduce((a, r) => a + r.waarden[0], 0), rijen.length);
});

test("alsGetal leest getallen en de Nederlandse komma, en weigert de rest", () => {
  assert.equal(alsGetal(3), 3);
  assert.equal(alsGetal("3,5"), 3.5);
  assert.equal(alsGetal(" 7 "), 7);
  assert.equal(alsGetal(""), null);
  assert.equal(alsGetal("drie"), null);
  assert.equal(alsGetal(NaN), null);
});

test("meetwaardeNaam: aantal zonder meetwaarde, anders het laatste padsegment", () => {
  assert.equal(meetwaardeNaam({}), "aantal");
  assert.equal(meetwaardeNaam({ meetwaarde: "scores.data.volwassenheid_score" }), "volwassenheid score");
  assert.equal(meetwaardeNaam({ meetwaarde: "n", aggregatie: "som" }), "n");
});

test("grafiekFout meldt wat er aan de definitie ontbreekt", () => {
  assert.match(grafiekFout({ categorie: "k" }, null), /grafieksoort/);
  assert.match(grafiekFout({ grafieksoort: "staaf" }, null), /categorie/);
  const twee = { categorieen: ["a", "b"], reeksen: [{ naam: "aantal", waarden: [1, 2] }] };
  assert.match(grafiekFout({ grafieksoort: "radar", categorie: "k" }, twee), /drie/);
  assert.equal(grafiekFout({ grafieksoort: "staaf", categorie: "k" }, twee), null);
  const tweeReeksen = { categorieen: ["a"], reeksen: [{ naam: "x", waarden: [1] }, { naam: "y", waarden: [2] }] };
  assert.match(grafiekFout({ grafieksoort: "taart", categorie: "k" }, tweeReeksen), /één reeks/);
});

test("staaf: categorie-as, y vanaf nul, legenda alleen bij meerdere reeksen", () => {
  const een = { categorieen: ["a", "b"], reeksen: [{ naam: "aantal", waarden: [1, 2] }] };
  const o = grafiekOptie("staaf", een);
  assert.deepEqual(o.xAxis.data, ["a", "b"]);
  assert.equal(o.yAxis.min, 0);
  assert.equal(o.yAxis.minInterval, 1);
  assert.equal(o.series[0].type, "bar");
  assert.equal(o.legend, undefined);
  const half = { categorieen: ["a"], reeksen: [{ naam: "gemiddelde n", waarden: [2.5] }] };
  assert.equal(grafiekOptie("staaf", half).yAxis.minInterval, undefined);
  const twee = { categorieen: ["a"], reeksen: [{ naam: "x", waarden: [1] }, { naam: "y", waarden: [2] }] };
  assert.ok(grafiekOptie("lijn", twee).legend);
  assert.equal(grafiekOptie("lijn", twee).series[1].type, "line");
});

test("radar: één schaal vanaf nul voor alle spaken, één veelhoek per reeks", () => {
  const g = { categorieen: ["a", "b", "c"], reeksen: [{ naam: "x", waarden: [1, 4, null] }, { naam: "y", waarden: [2, 2, 2] }] };
  const o = grafiekOptie("radar", g);
  assert.deepEqual(o.radar.indicator.map((i) => [i.name, i.min, i.max]), [["a", 0, 4], ["b", 0, 4], ["c", 0, 4]]);
  assert.deepEqual(o.series[0].data, [{ name: "x", value: [1, 4, 0] }, { name: "y", value: [2, 2, 2] }]);
});

test("taart: grootste eerst, nullen weg, de staart in Overig", () => {
  const n = MAX_TAARTPUNTEN + 2;
  const g = { categorieen: Array.from({ length: n }, (_, i) => `c${i}`), reeksen: [{ naam: "aantal", waarden: Array.from({ length: n }, (_, i) => i) }] };
  assert.equal(grafiekOptie("taart", g).legend, undefined);
  const punten = grafiekOptie("taart", g).series[0].data;
  assert.equal(punten.length, MAX_TAARTPUNTEN);
  assert.equal(punten[0].value, n - 1);
  assert.equal(punten.at(-1).name, "Overig");
  // c0 heeft waarde 0 en valt weg; het totaal blijft gelijk.
  assert.equal(punten.reduce((a, p) => a + p.value, 0), (n * (n - 1)) / 2);
});

test("gestapeld: één stapel voor staaf en lijn, alleen bij meerdere reeksen en bij optellen", () => {
  const twee = { categorieen: ["a", "b"], reeksen: [{ naam: "x", waarden: [1, 2] }, { naam: "y", waarden: [3, null] }] };
  const staaf = grafiekOptie("staaf", twee, { gestapeld: true });
  assert.deepEqual(staaf.series.map((s) => s.stack), ["totaal", "totaal"]);
  assert.equal(staaf.series[0].itemStyle.borderRadius, undefined);
  const lijn = grafiekOptie("lijn", twee, { gestapeld: true });
  assert.ok(lijn.series[0].areaStyle);
  assert.equal(grafiekOptie("staaf", twee).series[0].stack, undefined);
  const een = { categorieen: ["a"], reeksen: [{ naam: "aantal", waarden: [1] }] };
  assert.equal(grafiekOptie("staaf", een, { gestapeld: true }).series[0].stack, undefined);

  assert.equal(isGestapeld({ gestapeld: true, grafieksoort: "staaf" }), true);
  assert.equal(isGestapeld({ gestapeld: true, grafieksoort: "taart" }), false);
  assert.equal(isGestapeld({ grafieksoort: "staaf" }), false);
  assert.match(grafiekFout({ grafieksoort: "staaf", categorie: "k", gestapeld: true, meetwaarde: "n", aggregatie: "gemiddelde" }, null), /Stapelen/);
  assert.equal(grafiekFout({ grafieksoort: "staaf", categorie: "k", gestapeld: true, meetwaarde: "n", aggregatie: "som" }, null), null);
  assert.equal(grafiekFout({ grafieksoort: "taart", categorie: "k", gestapeld: true, meetwaarde: "n", aggregatie: "gemiddelde" }, null), null);
});

test("teltOp: aantal en som wel, de andere aggregaties niet", () => {
  assert.equal(teltOp({}), true);
  assert.equal(teltOp({ meetwaarde: "n" }), true);
  assert.equal(teltOp({ meetwaarde: "n", aggregatie: "som" }), true);
  assert.equal(teltOp({ meetwaarde: "n", aggregatie: "maximum" }), false);
  assert.equal(teltOp({ aggregatie: "maximum" }), true, "zonder meetwaarde wordt er geteld");
});

test("kruistabel: meer kolommen dan reekskleuren, totalen en kleurschaal vanaf nul", () => {
  const rijen = Array.from({ length: MAX_REEKSEN + 3 }, (_, i) => ({ k: i % 2 ? "b" : "a", r: `r${i}` }));
  const g = bouwGrafiekgegevens(rijen, lees, { categorie: "k", reeks: "r" }, { maxReeksen: MAX_KRUISTABELKOLOMMEN });
  assert.equal(g.reeksen.length, MAX_REEKSEN + 3);
  assert.equal(g.samengevoegd, 0);
  const t = kruistabelTotalen(g);
  assert.deepEqual(t.perRij, [6, 5]);
  assert.equal(t.perKolom.length, g.reeksen.length);
  assert.equal(t.totaal, rijen.length);

  const klein = { categorieen: ["a"], reeksen: [{ naam: "x", waarden: [2] }, { naam: "y", waarden: [null] }, { naam: "z", waarden: [10] }] };
  assert.equal(kruistabelMaximum(klein), 10);
  assert.equal(kruistabelKleur(10, 10), KLEURSCHAAL.at(-1));
  assert.equal(kruistabelKleur(0.1, 10), KLEURSCHAAL[0]);
  assert.equal(kruistabelKleur(5, 10), KLEURSCHAAL[3]);
  assert.equal(kruistabelKleur(null, 10), null);
  assert.equal(kruistabelKleur(0, 10), null);
  assert.equal(kruistabelKleur(3, 0), null);
});

test("categorieën die allemaal getallen zijn staan oplopend, (leeg) achteraan", () => {
  const rijen = [{ j: 2020 }, { j: null }, { j: 2016 }, { j: "2018" }, { j: 2016 }];
  const g = bouwGrafiekgegevens(rijen, lees, { categorie: "j" });
  assert.deepEqual(g.categorieen, ["2016", "2018", "2020", "(leeg)"]);
  assert.deepEqual(g.reeksen[0].waarden, [2, 1, 1, 1]);
  // Tekst blijft in de volgorde van de rijen.
  assert.deepEqual(bouwGrafiekgegevens([{ j: "b" }, { j: "a" }], lees, { categorie: "j" }).categorieen, ["b", "a"]);
});
