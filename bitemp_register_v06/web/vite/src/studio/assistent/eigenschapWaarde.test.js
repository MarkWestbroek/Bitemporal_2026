import test from "node:test";
import assert from "node:assert/strict";
import { waarderegelsVan, eigenschappenTekst, leesWaarde, zoekVerwijzing } from "./eigenschapWaarde.js";
import { controleerPlan, bestaandInMap } from "./assistentKern.js";
import { maakWijziging, naarOps } from "./wijziging.js";

const keuze = { soort: "keuze", opties: [{ waarde: "user", label: "gebruiker" }, { waarde: "businessRule", label: "business rule (tabel)" }] };

test("een keuze: de waarde zelf, het label of andere hoofdletters; iets anders wordt geweigerd met de lijst", () => {
  assert.deepEqual(leesWaarde("businessRule", keuze), { waarde: "businessRule" });
  assert.equal(leesWaarde("Gebruiker", keuze).waarde, "user");
  assert.match(leesWaarde("Gebruiker", keuze).opmerking, /gelezen als "user"/);
  assert.equal(leesWaarde("businessrule", keuze).waarde, "businessRule");
  assert.match(leesWaarde("bedrijfsregel", keuze).fout, /"bedrijfsregel" bestaat niet; kies uit user \(gebruiker\), businessRule/);
});

test("ja/nee en getallen worden echte waarden, gewone tekst blijft tekst", () => {
  assert.deepEqual([leesWaarde("false", { soort: "boolean" }), leesWaarde(true, { soort: "boolean" }), leesWaarde("nee", { soort: "boolean" })].map((x) => x.waarde), [false, true, false]);
  assert.ok(leesWaarde("misschien", { soort: "boolean" }).fout);
  assert.equal(leesWaarde("12", { soort: "integer" }).waarde, 12);
  assert.ok(leesWaarde("12x", { soort: "integer" }).fout);
  assert.deepEqual(leesWaarde(" a.b ", null), { waarde: "a.b" });
  assert.match(leesWaarde("x", { soort: "eigen", datatype: "beslistabel" }).fout, /beslistabel_vullen/);
});

test("de samenvatting zegt wat er mag", () => {
  const et = { properties: [{ key: "soort", datatype: "keuze", opties: [{ waarde: "", label: "geen" }, { waarde: "a" }, { waarde: "b" }] }, { key: "gegeven", datatype: "veld-verwijzing" }, { key: "naam2", datatype: "string" }] };
  const waarden = waarderegelsVan(et, ["soort", "gegeven", "naam2"]);
  assert.equal(eigenschappenTekst({ eigenschappen: ["soort", "gegeven", "naam2"], waarden }), "soort (a|b), gegeven (<element-id>.<veldnaam>), naam2");
  assert.equal(waarderegelsVan({ properties: [{ key: "naam2" }] }, ["naam2"]), null);
});

// ── Een project met drie talen; "x" bestaat als beslissing én als taak ──
const veld = (naam, uuid) => ({ naam, fieldType: "attribuut", data: uuid ? { uuid } : {} });
const el = (id, elementType, extra = {}) => ({ id, naam: id, elementType, compartimenten: [], data: {}, ...extra });
const stand = () => ({
  mappen: {}, plaatsing: {},
  profielen: {
    dmn: { elements: { x: el("x", "decision", { naam: "Duur bepalen" }), i: el("i", "inputData") }, diagrams: { dd: { id: "dd", naam: "Beslissingen", nodes: [{ elementId: "x", position: { x: 0, y: 0 } }, { elementId: "i", position: { x: 0, y: 100 } }], edges: [] } } },
    bpmn: { elements: { x: el("x", "taak", { naam: "Duur bepalen" }), y: el("y", "taak") }, diagrams: { bd: { id: "bd", naam: "Proces", nodes: [{ elementId: "x", position: { x: 10, y: 10 } }, { elementId: "y", position: { x: 200, y: 10 } }], edges: [] } } },
    cm: { elements: { uitkomst: el("uitkomst", "ge", { naam: "Uitkomst", compartimenten: [{ compartmentType: "v", velden: [veld("afstand"), veld("duur", "11111111-1111-4111-8111-111111111111")] }] }), ander: el("ander", "ge", { compartimenten: [{ compartmentType: "v", velden: [veld("afstand")] }] }) }, diagrams: {} },
  },
});
const talen = [
  { id: "dmn", naam: "DMN", elementen: [{ id: "decision", label: "B" }, { id: "inputData", label: "I", eigenschappen: ["gegeven"], waarden: { gegeven: { soort: "veld-verwijzing" } } }], connectoren: [{ id: "infoReq", label: "r", regels: [{ bron: ["inputData"], doel: ["decision"] }] }] },
  { id: "bpmn", naam: "BPMN", elementen: [{ id: "taak", label: "T", eigenschappen: ["taakSoort", "type"], waarden: { taakSoort: keuze, type: { soort: "element-verwijzing", elementTypes: ["ge"] } } }], connectoren: [{ id: "flow", label: "f", regels: [{ bron: ["taak"], doel: ["taak"] }] }] },
];
const doe = (plan) => {
  const s = stand();
  const p = controleerPlan(plan, talen, bestaandInMap(s, null));
  return { p, w: maakWijziging(p, s, { samenvattingen: talen, prefix: "t", nu: 1, stam: "s1" }) };
};

test("een verwijzing naar een veld: element-id en veldnaam; het veld krijgt een uuid als het die niet had", () => {
  const { p, w } = doe({ elementen: [{ bestaand: "i", eigenschappen: { gegeven: "uitkomst.afstand" } }, { sleutel: "n", type: "inputData", naam: "nog een", diagram: "dd", eigenschappen: { gegeven: "cm::uitkomst.afstand" } }] });
  assert.deepEqual([p.problemen, w.nietUitgevoerd], [[], []]);
  const g = w.profielen.dmn.elements.i.data.gegeven;
  assert.deepEqual({ ...g, uuid: !!g.uuid }, { profielId: "cm", elementId: "uitkomst", veldNaam: "afstand", uuid: true });
  assert.equal(w.uuidPatches.cm.uitkomst.compartimenten[0].velden[0].data.uuid, g.uuid);
  assert.deepEqual(w.profielen.dmn.elements.t_nog_een.data.gegeven, g, "tweede verwijzing naar hetzelfde veld: dezelfde uuid");
  assert.equal(naarOps(w)[0].store, "model:cm");
  assert.match(w.samenvatting, /eigenschappen van 1 element/);
});

test("een verwijzing die niets of te veel aanwijst wordt niet gezet, met uitleg", () => {
  for (const [opgave, uitleg] of [
    ["Onderzoek.uitkomst.afstand", /wijst geen veld aan; geef <element-id>\.<veldnaam>, bv\. uitkomst\.afstand of ander\.afstand/],
    ["uitkomst.lengte", /"Uitkomst" heeft geen veld "lengte"; wel: afstand, duur/],
    ["oordeel van de behandelaar", /wijst geen veld aan/],
  ]) {
    const { w } = doe({ elementen: [{ bestaand: "i", eigenschappen: { gegeven: opgave } }] });
    assert.match(w.nietUitgevoerd.join(), uitleg);
    assert.match(w.nietUitgevoerd.join(), /^i: gegeven niet gezet/);
    assert.deepEqual([w.profielen.dmn?.elements || {}, w.samenvatting], [{}, "geen wijzigingen"]);
  }
});

test("een veld op zijn uuid, en een element op naam, id of sleutel", () => {
  const s = { profielen: stand().profielen, sleutel: (k) => (k === "s" ? { profielId: "cm", id: "ander" } : null), diagramSleutel: () => null };
  assert.deepEqual(zoekVerwijzing("11111111-1111-4111-8111-111111111111", { soort: "veld-verwijzing" }, s), { profielId: "cm", elementId: "uitkomst", veldNaam: "duur", uuid: "11111111-1111-4111-8111-111111111111" });
  assert.equal(zoekVerwijzing("Uitkomst", { soort: "element-verwijzing" }, s).elementId, "uitkomst");
  assert.equal(zoekVerwijzing("s", { soort: "element-verwijzing" }, s).elementId, "ander");
  assert.match(zoekVerwijzing("x", { soort: "element-verwijzing" }, s).fout, /dmn::x of bpmn::x/);
  assert.deepEqual(zoekVerwijzing({ profielId: "bpmn", elementId: "x" }, { soort: "element-verwijzing" }, s), { profielId: "bpmn", elementId: "x" });
  assert.match(zoekVerwijzing("y", { soort: "element-verwijzing", elementTypes: ["ge"] }, s).fout, /van type ge/);
  assert.deepEqual(zoekVerwijzing("bd", { soort: "diagram-verwijzing" }, s), { profielId: "bpmn", diagramId: "bd" });
});

test("een verkeerde keuze: het element komt er, de waarde niet, en dat staat bij de problemen", () => {
  const { p, w } = doe({ elementen: [{ sleutel: "n", type: "taak", naam: "Beslis", diagram: "bd", eigenschappen: { taakSoort: "bedrijfsregel" } }, { bestaand: "y", eigenschappen: { taakSoort: "gebruiker" } }] });
  assert.match(p.problemen.join(), /Beslis \(taak\): taakSoort niet gezet: "bedrijfsregel" bestaat niet/);
  assert.equal(w.profielen.bpmn.elements.t_beslis.data.taakSoort, undefined);
  assert.equal(w.profielen.bpmn.elements.y.data.taakSoort, "user");
  assert.match(p.opmerkingen.join(), /y \(taak\): taakSoort "gebruiker" gelezen als "user"/);
});

test("hetzelfde id in twee talen: het diagram of de relatie wijst de taal aan", () => {
  const { p, w } = doe({ posities: [{ diagram: "bd", element: "x", x: 50, y: 60 }], connectoren: [{ type: "flow", bron: "x", doel: "y" }] });
  assert.deepEqual([p.problemen, w.nietUitgevoerd], [[], []]);
  assert.deepEqual(w.profielen.bpmn.diagrams.bd.nodes[0].position, { x: 50, y: 60 });
  assert.ok(Object.values(w.profielen.bpmn.elements).some((e) => e.source === "x" && e.target === "y"));
  assert.equal(w.profielen.dmn, undefined);
});

test("hetzelfde id in twee talen: weghalen of een verband gokt niet, taal::id wel", () => {
  const vaag = doe({ verwijderen: ["x"], verbanden: [{ van: "x", naar: "y", soort: "realiseert" }] });
  assert.deepEqual([vaag.p.verwijderen, vaag.p.verbanden], [[], []]);
  assert.equal(vaag.p.problemen.filter((t) => /x bestaat in meer talen; schrijf dmn::x \("Duur bepalen"\) of bpmn::x/.test(t)).length, 1);
  const precies = doe({ verwijderen: ["bpmn::x"], verbanden: [{ van: "dmn::x", naar: "bpmn::y", soort: "realiseert" }] });
  assert.deepEqual(precies.p.problemen, []);
  assert.deepEqual(precies.w.wis, { bpmn: ["x"] });
  assert.equal(precies.w.links[0].id, "dmn::x##bpmn::y");
});

test("een plaatsing in de boom gokt ook niet", () => {
  assert.match(doe({ boom: [{ maak: "M" }, { zet: "x", in: "M" }] }).w.nietUitgevoerd.join(), /"x" bestaat in meer talen; niet verplaatst\. Schrijf dmn::x of bpmn::x/);
  assert.deepEqual(Object.keys(doe({ boom: [{ maak: "M" }, { zet: "bpmn::x", in: "M" }] }).w.plaatsing), ["el::bpmn::x"]);
});

test("een nieuw id is uniek over alle talen", () => {
  const { w } = doe({ elementen: [{ sleutel: "a", type: "decision", naam: "Toets", diagram: "dd" }, { sleutel: "b", type: "taak", naam: "Toets", diagram: "bd" }] });
  assert.ok(w.profielen.dmn.elements.t_toets && w.profielen.bpmn.elements.t_toets_2 && !w.profielen.bpmn.elements.t_toets);
});
