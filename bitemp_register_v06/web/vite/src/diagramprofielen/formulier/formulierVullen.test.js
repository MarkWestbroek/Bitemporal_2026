import { test } from "node:test";
import assert from "node:assert/strict";
import { vulFormulier, leesFormulier } from "./formulierVullen.js";
import { formulierModelNaarLayout } from "./adapter.js";
import { voegSamen } from "../../studio/takken/samenvoegen.js";
import { vindDeel, deelToestand } from "../../studio/koppelDeel.js";

const LEEG = { f: { id: "f", naam: "Beoordelen", elementType: "formulier", compartimenten: [{ compartmentType: "velden", velden: [] }], data: { kleur: "#fff", code: "beoordelen" } } };
const DIAGRAM = { d: { id: "d", naam: "Beoordelen", nodes: [{ elementId: "f", position: { x: 100, y: 50 } }], edges: [] } };
const LAYOUT = {
  soort: "taak",
  elementen: [
    { type: "tekst", soort: "instructie", tekst: "Beoordeel {{dossier:/aanvraag/naam}}." },
    { type: "veld", bron: "dossier", bronPad: "/aanvraag/naam", label: "Naam", readonly: true },
    { type: "groep", label: "Besluit", elementen: [
      { type: "veld", bron: "dossier", bronPad: "/besluit/uitkomst", key: "uitkomst", label: "Uitkomst", verplicht: true },
      { type: "conditioneel", conditie: { veld: "dossier:/besluit/uitkomst", op: "gelijkAan", waarde: "afwijzen" }, dan: [{ type: "veld", bron: "dossier", bronPad: "/besluit/reden", label: "Reden" }] },
    ] },
    { type: "knop", label: "Indienen", actie: "indienen" },
  ],
};
const vul = (elements, layout, extra = {}) => vulFormulier({ elements, diagrams: DIAGRAM, formulierId: "f", layout, stam: "p1", ...extra });
const goed = (u) => { assert.deepEqual(u.fouten, []); return u; };
const velden = (els) => Object.values(els).flatMap((e) => (e.compartimenten || []).flatMap((c) => (c.velden || []).map((v) => ({ ...v.data, naam: v.naam, in: e.id }))));
const veld = (els, key) => velden(els).find((v) => v.key === key);
const zonderId = (x) => (Array.isArray(x) ? x.map(zonderId) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== "id").map(([k, v]) => [k, zonderId(v)])) : x);

test("vullen: elementen, keys, uuid's en plek op het diagram; de layout komt er gelijk weer uit", () => {
  const u = goed(vul(LEEG, LAYOUT));
  assert.deepEqual(u.waarschuwingen.filter((w) => !w.includes("niet gebonden")), []);
  assert.deepEqual(velden(u.elements).map((v) => v.key).sort(), ["naam", "reden", "uitkomst"]);
  assert.equal(new Set(velden(u.elements).map((v) => v.uuid)).size, 3);
  assert.equal(u.elements.f.data.kleur, "#fff");
  assert.equal(u.elements.f.data.code, "beoordelen");
  assert.equal(u.diagrammen.d.nodes.length, 5);
  // De layout (wat naar een artefact gaat) is wat we gaven, met de toegekende keys en zonder uuid's.
  const { layout } = formulierModelNaarLayout({ elements: u.elements });
  const metKeys = structuredClone(LAYOUT);
  metKeys.elementen[1].key = "naam";
  metKeys.elementen[2].elementen[1].dan[0].key = "reden";
  assert.deepEqual(JSON.parse(JSON.stringify(layout)), { type: "formulier", ...metKeys });
  // Lezen en ongewijzigd terugsturen: niets te doen. Voorstel en toepassen: dezelfde id's.
  const gelezen = leesFormulier(u.elements, "f");
  assert.deepEqual(zonderId(gelezen), JSON.parse(JSON.stringify(layout)));
  assert.equal(gelezen.elementen[2].elementen[0].id, veld(u.elements, "uitkomst").uuid);
  const weer = goed(vul(u.elements, gelezen));
  assert.deepEqual([Object.keys(weer.zet), weer.wis, weer.weg], [[], [], []]);
  assert.deepEqual(vul(LEEG, LAYOUT).zet, u.zet);
  // Zonder id's, alleen de oorspronkelijke opdracht: ook herkend.
  assert.deepEqual(Object.keys(goed(vul(u.elements, LAYOUT)).zet), []);
});

test("een veld houdt zijn id als key, label en plek wijzigen; een verband ernaar blijft te volgen", () => {
  const els = goed(vul(LEEG, LAYOUT)).elements;
  const layout = leesFormulier(els, "f");
  const uitkomst = layout.elementen[2].elementen[0];
  const deel = vindDeel(els[layout.elementen[2].id], "uitkomst").deel;
  assert.deepEqual([deel.id, deel.naam, "key" in deel], [uitkomst.id, "Uitkomst", false]);
  Object.assign(uitkomst, { key: "besluit", label: "Besluit van de behandelaar" });
  const u = goed(vul(els, layout));
  assert.equal(veld(u.elements, "besluit").uuid, uitkomst.id);
  assert.deepEqual([u.weg, u.wis], [[], []]);
  assert.deepEqual(deelToestand(u.elements[layout.elementen[2].id], deel), { stand: "goed", nu: { soort: "veld", id: uitkomst.id, naam: "Besluit van de behandelaar", key: "besluit" } });
  // Naar een ander onderdeel: de id blijft. Een nieuw veld met de oude key krijgt een andere.
  layout.elementen[2].elementen.shift();
  layout.elementen.push(uitkomst, { type: "veld", bron: "dossier", bronPad: "/x", key: "uitkomst", label: "X" });
  layout.elementen[2].elementen[0].conditie.veld = "dossier:/x";
  const v = goed(vul(u.elements, layout));
  assert.deepEqual([veld(v.elements, "besluit").uuid, veld(v.elements, "besluit").in], [uitkomst.id, "f"]);
  assert.notEqual(veld(v.elements, "uitkomst").uuid, uitkomst.id);
});

test("weglaten = weg, met lijnen en van het diagram; wat blijft houdt zijn plek; omhangen houdt de lijn", () => {
  const eerst = goed(vul(LEEG, LAYOUT));
  const layout = leesFormulier(eerst.elements, "f");
  const groep = layout.elementen[2];
  const als = groep.elementen[1];
  // De groep weg, het conditionele blok naar de wortel.
  layout.elementen.splice(2, 1, als);
  als.conditie = { veld: "dossier:/aanvraag/naam", op: "nietleeg" };
  const u = vulFormulier({ elements: eerst.elements, diagrams: { d: eerst.diagrammen.d }, formulierId: "f", layout, stam: "p1" });
  goed(u);
  assert.deepEqual(u.weg.map((x) => x.type).sort(), ["groep", "veld"]);
  assert.ok(u.wis.includes(groep.id) && !u.elements[groep.id]);
  const lijn = Object.values(u.elements).find((e) => e.elementType === "bevat" && e.target === als.id);
  assert.equal(lijn.source, "f");
  assert.ok(!u.wis.includes(lijn.id) && u.zet[lijn.id]);
  assert.ok(Object.values(u.elements).every((e) => !e.source || (u.elements[e.source] && u.elements[e.target])));
  const nodes = u.diagrammen.d.nodes;
  assert.equal(nodes.length, 4);
  assert.deepEqual(nodes.find((n) => n.elementId === als.id).position, eerst.diagrammen.d.nodes.find((n) => n.elementId === als.id).position);
});

test("fouten: geen wijziging; waarschuwingen bij een los adres, een onbekend pad en een vreemde eigenschap", () => {
  const f = (elementen, extra) => vul(LEEG, { elementen }, extra);
  for (const [elementen, verwacht] of [
    [[{ type: "tekstveld", label: "x" }], /onbekend type "tekstveld"/],
    [[{ type: "veld", label: "Zonder pad" }], /zonder pad/],
    [[{ type: "veld", bron: "zaak", bronPad: "/x", label: "X" }], /onbekende bron "zaak"/],
    [[{ type: "conditioneel", conditie: { veld: "proces:x", op: "nietleeg" }, elementen: [] }], /staat in `dan`/],
    [[{ type: "groep", label: "G", elementen: [{ type: "stap", label: "S", elementen: [] }] }], /niet direct onder het formulier/],
    [[{ type: "veld", id: "bestaat-niet", bron: "proces", bronPad: "x", label: "X" }], /geen veld met id bestaat-niet/],
    [[{ type: "veld", veld: "Zaak.x.y", label: "X", afleiding: { soort: "javascript" } }], /onbekende afleiding/],
  ]) {
    const u = f(elementen);
    assert.ok(u.fouten.some((x) => verwacht.test(x)), `${verwacht}: ${u.fouten}`);
    assert.deepEqual([u.zet, u.wis, u.diagrammen], [{}, [], {}]);
  }
  assert.match(vulFormulier({ elements: LEEG, formulierId: "f", layout: {} }).fouten[0], /elementen/);
  const u = goed(f([
    { type: "veld", veld: "Aanvraag.gegevens.naam", label: "Naam", placeholder: "x" },
    { type: "veld", veld: "Aanvraag.gegevens.leeftijd", label: "Leeftijd" },
    { type: "conditioneel", conditie: { veld: "proces:nergens", op: "nietleeg" }, dan: [] },
  ], { bekendePaden: new Set(["Aanvraag.gegevens.naam"]) }));
  const w = u.waarschuwingen.join("\n");
  assert.match(w, /placeholder kent veld niet/);
  assert.match(w, /Onbekend veldpad: Aanvraag\.gegevens\.leeftijd/);
  assert.match(w, /conditie wijst naar proces:nergens/);
  assert.ok(!w.includes("Onbekend veldpad: Aanvraag.gegevens.naam"));
});

test("een met de hand gemaakt veld zonder uuid wordt herkend en krijgt er een", () => {
  const els = structuredClone(LEEG);
  els.f.compartimenten[0].velden = [{ naam: "Naam", fieldType: "veld", data: { bron: "dossier", bronPad: "/naam", label: "Naam", volgorde: "0" } }];
  const u = goed(vul(els, { elementen: [{ type: "veld", bron: "dossier", bronPad: "/naam", label: "Volledige naam" }] }));
  assert.equal(u.weg.length, 0);
  assert.ok(veld(u.elements, "naam").uuid);
  assert.equal(u.onderdelen.find((x) => x.type === "veld").status, "gewijzigd");
  assert.equal(deelToestand(els.f, { soort: "veld", id: "Naam" }).stand, "goed");
});

test("MAIN en een branch vullen elk een veld aan: verschillende velden gaan samen, dezelfde key is een conflict", () => {
  const basisEls = goed(vul(LEEG, { elementen: [{ type: "groep", label: "G", elementen: [{ type: "veld", bron: "proces", bronPad: "a", label: "A" }] }] })).elements;
  const stand = (elements) => ({ formaat: "studio-project", versie: 3, structuur: { mappen: {}, plaatsing: {} }, kruisverbanden: [], profielen: { formulierdiagram: { elements, diagrams: {} } } });
  const met = (nieuw) => {
    const l = leesFormulier(basisEls, "f");
    l.elementen[0].elementen.push(nieuw);
    return goed(vul(basisEls, l)).elements;
  };
  const merge = (m, t) => voegSamen({ basis: stand(basisEls), main: stand(met(m)), tak: stand(met(t)) });
  const r = merge({ type: "veld", bron: "proces", bronPad: "b", label: "B" }, { type: "veld", bron: "proces", bronPad: "c", label: "C" });
  assert.deepEqual(r.conflicten, []);
  assert.deepEqual(velden(r.samengevoegd.profielen.formulierdiagram.elements).map((v) => v.key).sort(), ["a", "b", "c"]);
  const z = merge({ type: "veld", bron: "proces", bronPad: "b", key: "x", label: "B" }, { type: "veld", bron: "proces", bronPad: "c", key: "x", label: "C" });
  assert.equal(z.conflicten.length, 1);
});
