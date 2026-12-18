import test from "node:test";
import assert from "node:assert/strict";
import { conditieFouten, uitkomstkolommen, zoekBeslissing } from "./beslissingInProces.js";
import { zetMeldingen } from "./zetVariabelen.js";
import { controleerProces } from "../../studio/assistent/procesControle.js";
import { isVariabelenaam, variabelenaamUit, vrijeNaam } from "../../transformatie/feelNaam.js";

const KOLOMMEN = [{ naam: "besluit", waarden: ["verstrekken", "afwijzen"] }, { naam: "aanduiding", waarden: ["B", "P"] }];
const taak = { id: "t", elementType: "taak", naam: "Beoordelen", data: { taakSoort: "businessRule", beslissing: "recht", resultaat: "uitkomst" } };
const fouten = (conditie, extra = [], kolommen = KOLOMMEN) =>
  conditieFouten([taak, ...extra, { id: "f", elementType: "sequence-flow", naam: "ja", source: "t", target: "x", data: { conditie } }], () => kolommen).map((f) => f.melding);

test("de hele uitkomst vergelijken met een waarde is fout; het voorstel noemt de kolom waar de waarde in voorkomt", () => {
  assert.match(fouten('uitkomst == "verstrekken"')[0], /noem de kolom \(besluit, aanduiding\)\. Bedoeld is waarschijnlijk: uitkomst\.besluit == "verstrekken"$/);
  assert.match(fouten('"P" == uitkomst')[0], /"P" == uitkomst\.aanduiding$/);
  // Ook in JUEL, en in een samengestelde conditie; de tekst "uitkomst" blijft staan.
  assert.match(fouten("${uitkomst eq 'verstrekken'}")[0], /uitkomst\.besluit == 'verstrekken'$/);
  assert.match(fouten('soort == "uitkomst" && uitkomst == "B"')[0], /soort == "uitkomst" && uitkomst\.aanduiding == "B"$/);
});

test("één kolom: het voorstel kan altijd; geen passende waarde: alleen de kolommen", () => {
  assert.match(fouten("uitkomst", [], [{ naam: "mag", waarden: [] }])[0], /Bedoeld is waarschijnlijk: uitkomst\.mag$/);
  assert.match(fouten("!uitkomst", [], [{ naam: "mag", waarden: [] }])[0], /!uitkomst\.mag$/);
  assert.doesNotMatch(fouten('uitkomst == "iets anders"')[0], /waarschijnlijk/);
  assert.match(fouten('uitkomst == "ja"', [], [])[0], /bv\. uitkomst\.<kolom>/);
});

test("een kolom die de tabel niet heeft is fout", () => {
  assert.match(fouten('uitkomst.beslissing == "verstrekken"')[0], /geen kolom "beslissing"; wel: besluit, aanduiding/);
});

test("goed gebruik geeft geen melding", () => {
  for (const c of ['uitkomst.besluit == "verstrekken"', "!uitkomst.besluit", "uitkomst == null", "uitkomst != null && uitkomst.aanduiding == 'B'", 'uitkomst["besluit"] == "afwijzen"', 'ander == "x"', "geen geldige ( CEL"]) {
    assert.deepEqual(fouten(c), [], c);
  }
  // Zet een andere taak dezelfde variabele, dan weten we niet wat erin zit.
  assert.deepEqual(fouten('uitkomst == "ja"', [{ id: "s", elementType: "taak", data: { zetVariabelen: "uitkomst=ja" } }]), []);
  assert.deepEqual(fouten('uitkomst == "ja"', [{ id: "s", elementType: "taak", data: { aangeroepenProces: "p", aangeroepenUit: "resultaat:uitkomst" } }]), []);
});

test("zoekBeslissing: identifier gaat voor element-id, en die voor de naam", () => {
  const t = [{ identifier: "a", elementId: "e1", naam: "b" }, { identifier: "b", elementId: "a", naam: "Recht op kaart" }, { identifier: "c", elementId: "e3", naam: "Recht op kaart" }];
  assert.deepEqual(zoekBeslissing("a", t).map((x) => x.identifier), ["a"]);
  assert.deepEqual(zoekBeslissing("e3", t).map((x) => x.identifier), ["c"]);
  assert.deepEqual(zoekBeslissing("recht op kaart", t).map((x) => x.identifier), ["b", "c"]);
  assert.deepEqual(zoekBeslissing("", t), []);
});

const beslissing = (id, naam) => ({ id, naam, elementType: "decision", data: { beslistabel: { outputs: [{ id: "o1", naam: "besluit" }, { id: "o2", naam: "aanduiding" }], rules: [{ outputEntries: { o1: '"verstrekken"', o2: '"B"' } }] } } });
const flow = (conditie) => ({ id: "f", elementType: "sequence-flow", naam: "ja", source: "g", target: "x", data: { conditie } });
const proces = (t, f) => ({
  elementen: { t, g: { id: "g", elementType: "exclusief" }, x: { id: "x", elementType: "taak", data: {} }, f },
  diagrammen: [{ nodes: ["t", "g", "x"].map((elementId) => ({ elementId })) }],
  beslissingen: [beslissing("recht", "Recht op kaart")],
});

test("uitkomstkolommen: naam en de waarden uit de regels", () => {
  assert.deepEqual(uitkomstkolommen(beslissing("r", "R")), [{ naam: "besluit", waarden: ["verstrekken"] }, { naam: "aanduiding", waarden: ["B"] }]);
});

test("plan: een foute conditie uit het plan wordt niet gezet", () => {
  const r = controleerProces({ oud: {}, ...proces(taak, flow('uitkomst == "verstrekken"')) });
  assert.deepEqual(r.letOp, []);
  assert.deepEqual(r.nietGezet.map((x) => x.id), ["f"]);
  assert.match(r.nietGezet[0].melding, /niet gezet.*uitkomst\.besluit == "verstrekken"/);
  assert.deepEqual(controleerProces({ oud: {}, ...proces(taak, flow('uitkomst.besluit == "verstrekken"')) }), { letOp: [], nietGezet: [] });
});

test("plan: een bestaande conditie blijft staan; een melding alleen als het plan de uitkomst raakt", () => {
  const p = proces(taak, flow('uitkomst == "verstrekken"'));
  assert.deepEqual(controleerProces({ oud: p.elementen, ...p }), { letOp: [], nietGezet: [] });
  const oud = { ...p.elementen, t: { ...taak, data: { ...taak.data, resultaat: "anders" } } };
  const r = controleerProces({ oud, ...p });
  assert.deepEqual(r.nietGezet, []);
  assert.match(r.letOp[0], /klopt niet meer/);
});

test("plan: een beslissing die niets aanwijst geeft een waarschuwing, met wat er wel is", () => {
  const met = (b) => controleerProces({ oud: {}, ...proces({ ...taak, data: { ...taak.data, beslissing: b } }, flow("")) }).letOp;
  assert.deepEqual(met("recht"), []);
  assert.deepEqual(met("Recht op kaart"), []);
  assert.match(met("recht-op-kaart")[0], /geen beslissing in dit project \(wel: recht "Recht op kaart"\).*identifier van een dmn-artefact/);
});

test("feelNaam: geldig blijft, anders camelCase; een botsing krijgt een nummer", () => {
  for (const n of ["soort", "eerdereKaart", "_x1", "categorieën"]) assert.equal(variabelenaamUit(n), n);
  assert.equal(variabelenaamUit("Kaarthouder soort"), "kaarthouderSoort");
  assert.equal(variabelenaamUit("Ingezetene van deze gemeente (BRP)"), "ingezeteneVanDezeGemeenteBRP");
  assert.equal(variabelenaamUit("Keurende instantie: één"), "keurendeInstantieEen");
  assert.equal(variabelenaamUit("3 jaar"), "_3Jaar");
  assert.equal(variabelenaamUit("in"), "in_");
  assert.equal(variabelenaamUit("?!"), "invoer");
  assert.ok(!isVariabelenaam("a b") && !isVariabelenaam("null"));
  assert.equal(vrijeNaam("a", new Set(["a", "a2"])), "a3");
});

// ── Vaste procesvariabelen (18-12, derde proefrun): de vorm en het soort waarde ──
test("zetVariabelen: JSON of naam: waarde is niet te lezen, met de goede schrijfwijze erbij", () => {
  assert.deepEqual(zetMeldingen('{"a": false, "n": 60, "s": "x"}'), { onleesbaar: '{"a": false, "n": 60, "s": "x"}', voorstel: "a=${false}, n=${60}, s=x", kaal: [], goed: null });
  assert.equal(zetMeldingen("a: false\nb: 60").voorstel, "a=${false}, b=${60}");
  const r = zetMeldingen("rommel, a=x");
  assert.equal(r.onleesbaar, "rommel");
  assert.equal(r.voorstel, null);
});

test("zetVariabelen: true, false of een getal zonder ${…} is tekst; de rest is goed", () => {
  const r = zetMeldingen("a=false, n=60, s=x");
  assert.deepEqual(r.kaal.map((x) => x.naam), ["a", "n"]);
  assert.equal(r.goed, "a=${false}, n=${60}, s=x");
  for (const goed of ["", "beoordelingsbericht=gehandicaptenparkeerkaart-beoordelen-gevraagd", "uitkomst=toekennen, toelichting=a, b", "a=${false}, n=${60}", 'p=${documentDelegateService.findValueByJsonPointerOrDefault("/b", execution, null)}']) {
    assert.deepEqual(zetMeldingen(goed), { onleesbaar: null, voorstel: null, kaal: [], goed: null }, goed);
  }
});

test("plan: onleesbare zetVariabelen wordt niet gezet, tekst in plaats van ja/nee gemeld; wat er al stond blijft stil", () => {
  const met = (zet, oud = {}) => controleerProces({ oud, elementen: { s: { id: "s", elementType: "taak", naam: "Controleren", data: { zetVariabelen: zet } } }, diagrammen: [{ id: "d", nodes: [{ elementId: "s" }] }], beslissingen: [] });
  const json = met('{"a": false}');
  assert.deepEqual(json.nietGezet.map((x) => [x.id, x.sleutel]), [["s", "zetVariabelen"]]);
  assert.match(json.nietGezet[0].melding, /Controleren: zetVariabelen niet gezet: de vorm is naam=waarde.*Schrijf: a=\$\{false\}\./);
  const tekst = met("a=false");
  assert.deepEqual(tekst.nietGezet, []);
  assert.match(tekst.letOp[0], /Controleren: a=false zet tekst.*Schrijf: a=\$\{false\}\./);
  assert.deepEqual(met("a=${false}"), { letOp: [], nietGezet: [] });
  const stond = { s: { id: "s", data: { zetVariabelen: '{"a": false}' } } };
  assert.deepEqual(met('{"a": false}', stond), { letOp: [], nietGezet: [] });
});

test("zetVariabelen: een code met een voorloopnul is geen getal (proef op Operaton, 18-12)", () => {
  assert.deepEqual(zetMeldingen("gemeente=0518").kaal, []);
  assert.deepEqual(zetMeldingen("n=0, m=10, k=0.5").kaal.map((x) => x.naam), ["n", "m", "k"]);
  assert.equal(zetMeldingen('{"gemeente": "0518", "n": 5}').voorstel, "gemeente=0518, n=${5}");
});
