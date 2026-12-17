import { test } from "node:test";
import assert from "node:assert/strict";
import { delenVan, vindDeel, deelToestand, linkIdVan, nietKloppendeDelen, deelTekst, zoekUiteinde, volgVerhuisd, verbandenVan } from "./koppelDeel.js";
import { vulBeslistabel } from "../diagramprofielen/dmn-drd/beslistabelVullen.js";
import { voegSamen, nieuweSamenhangFouten } from "./takken/samenvoegen.js";
import { planTraceOmzetting } from "./traceNaarGegeven.js";

const drd = (beslistabel) => ({
  d1: { id: "d1", elementType: "decision", naam: "Tarief", data: beslistabel ? { beslistabel } : {} },
  i1: { id: "i1", elementType: "inputData", naam: "leeftijd", data: { gegeven: { veldNaam: "leeftijd" } } },
  i2: { id: "i2", elementType: "inputData", naam: "rol", data: { gegeven: { veldNaam: "rol" } } },
  c1: { id: "c1", elementType: "infoReq", source: "i1", target: "d1" },
  c2: { id: "c2", elementType: "infoReq", source: "i2", target: "d1" },
});
const vul = (tabel, opdracht) => {
  const u = vulBeslistabel({ elements: drd(tabel), beslissingId: "d1", opdracht });
  assert.deepEqual(u.fouten, []);
  return u.tabel;
};
const BASISTABEL = vul(null, { hitPolicy: "FIRST", uitvoer: [{ naam: "tarief", type: "number" }], regels: [{ invoer: { leeftijd: "< 18" }, uitvoer: { tarief: "5" } }, { invoer: {}, uitvoer: { tarief: "10" } }] });
const artikel = { profielId: "archimate05", elementId: "art" };
const linkNaarRegel = (tabel, regelId, doel = artikel) => {
  const rij = { profielId: "dmnDrd05", elementId: "d1", deel: vindDeel(drd(tabel).d1, regelId).deel };
  return { id: linkIdVan(rij, doel), rij, kolom: doel, soort: "komt voort uit", omgekeerd: false };
};

test("delen: velden, kolommen en regels; zoeken op id, naam en soort:naam", () => {
  const el = { id: "ge", naam: "Adres", compartimenten: [{ velden: [{ naam: "straat", data: { uuid: "u1" } }, { naam: "nummer", data: {} }] }] };
  assert.deepEqual(delenVan(el).map((d) => [d.soort, d.id]), [["veld", "u1"], ["veld", "nummer"]]);
  assert.equal(vindDeel(el, "Straat").deel.id, "u1");
  assert.match(vindDeel(el, "postcode").fout, /geen deel "postcode"; wel: veld:straat/);
  const d = drd(BASISTABEL).d1;
  assert.equal(vindDeel(d, BASISTABEL.rules[0].id).deel.naam, "leeftijd < 18 → 5");
  assert.equal(vindDeel(d, "uitvoer:tarief").deel.id, BASISTABEL.outputs[0].id);
  const dubbel = { ...d, data: { beslistabel: { ...BASISTABEL, outputs: [{ id: "o", naam: "leeftijd" }] } } };
  assert.match(vindDeel(dubbel, "leeftijd").fout, /meer delen/);
  assert.equal(vindDeel(dubbel, "invoer:leeftijd").deel.soort, "invoer");
});

test("link-id: zonder deel zoals altijd; twee regels van één beslissing zijn twee verbanden", () => {
  assert.equal(linkIdVan({ profielId: "a", elementId: "x" }, { profielId: "b", elementId: "y" }), "a::x##b::y");
  assert.notEqual(linkNaarRegel(BASISTABEL, BASISTABEL.rules[0].id).id, linkNaarRegel(BASISTABEL, BASISTABEL.rules[1].id).id);
});

test("opnieuw vullen: gelijke regel blijft goed, een andere inhoud raakt los, een wijziging met id wordt gemeld", () => {
  const links = [linkNaarRegel(BASISTABEL, BASISTABEL.rules[0].id)];
  const na = (opdracht) => nietKloppendeDelen({ links, profielId: "dmnDrd05", element: drd(vul(BASISTABEL, opdracht)).d1 }).map((x) => x.stand);
  assert.deepEqual(na({ regels: [{ invoer: {}, uitvoer: { tarief: "10" } }, { invoer: { leeftijd: "< 18" }, uitvoer: { tarief: "5" } }] }), []);
  assert.deepEqual(na({ regels: [{ invoer: { leeftijd: "< 21" }, uitvoer: { tarief: "5" } }] }), ["los"]);
  assert.deepEqual(na({ erbij: true, regels: [{ id: BASISTABEL.rules[0].id, invoer: { leeftijd: "< 21" } }] }), ["gewijzigd"]);
  const gewijzigd = drd(vul(BASISTABEL, { erbij: true, regels: [{ id: BASISTABEL.rules[0].id, uitvoer: { tarief: "6" } }] })).d1;
  assert.equal(deelToestand(gewijzigd, links[0].rij.deel).nu.naam, "leeftijd < 18 → 6");
  assert.match(deelTekst(gewijzigd, links[0].rij.deel), /gewijzigd; bij het koppelen: "leeftijd < 18 → 5"/);
});

test("samenvoegen: MAIN en branch voegen elk een regel toe en koppelen die; nooit stil verkeerd", () => {
  const stand = (tabel, links = []) => ({
    formaat: "studio-project", versie: 3, structuur: { mappen: {}, plaatsing: {} }, kruisverbanden: links,
    profielen: {
      dmnDrd05: { diagramTypeId: "dmn-drd", elements: drd(tabel), diagrams: {} },
      archimate05: { diagramTypeId: "archimate", elements: { art: { id: "art", naam: "Awb 4:13", elementType: "constraint" }, art2: { id: "art2", naam: "Awb 4:17", elementType: "constraint" } }, diagrams: {} },
    },
  });
  const basis = stand(BASISTABEL);
  const tMain = vul(BASISTABEL, { erbij: true, regels: [{ invoer: { rol: "bestuurder" }, uitvoer: { tarief: "0" } }] });
  const tTak = vul(BASISTABEL, { erbij: true, regels: [{ invoer: { rol: "student" }, uitvoer: { tarief: "3" } }] });
  const main = stand(tMain, [linkNaarRegel(tMain, tMain.rules[2].id)]);
  const tak = stand(tTak, [linkNaarRegel(tTak, tTak.rules[2].id, { profielId: "archimate05", elementId: "art2" })]);
  const fouten = (keuze) => {
    const { samengevoegd } = voegSamen({ basis, tak, main, keuze });
    return nieuweSamenhangFouten(samengevoegd, main, tak);
  };
  // De tabel is één veld: er is een conflict, en MAIN wint. De regel van de branch is er niet, dus
  // haar verband wordt gemeld in plaats van op de regel van MAIN uit te komen.
  assert.equal(voegSamen({ basis, tak, main }).conflicten.length, 1);
  const f = fouten({});
  assert.equal(f.length, 1);
  assert.ok(f[0].includes(tTak.rules[2].id) && f[0].includes("ontbreekt"));
  // Wint de branch, dan raakt het verband van MAIN los; ook dat wordt gemeld.
  const g = fouten({ "element:dmnDrd05:d1": true });
  assert.equal(g.length, 1);
  assert.ok(g[0].includes(tMain.rules[2].id));
  // MAIN wijzigde een regel met behoud van id, terwijl de branch die oude regel koppelde: gemeld.
  const tAnders = vul(BASISTABEL, { erbij: true, regels: [{ id: BASISTABEL.rules[0].id, uitvoer: { tarief: "7" } }] });
  const main2 = stand(tAnders);
  const tak2 = stand(BASISTABEL, [linkNaarRegel(BASISTABEL, BASISTABEL.rules[0].id)]);
  const { samengevoegd } = voegSamen({ basis, tak: tak2, main: main2 });
  assert.match(nieuweSamenhangFouten(samengevoegd, main2, tak2)[0], /andere inhoud dan bij het koppelen/);
});

test("traceert naar op een veld: dat veld wordt het gegeven, ook als het element er meer heeft", () => {
  const ge = { id: "ge", naam: "Adres", compartimenten: [{ velden: [{ naam: "straat", data: { uuid: "u1" } }, { naam: "nummer", data: {} }] }] };
  const inv = { id: "i", elementType: "inputData", data: {} };
  const { zet } = planTraceOmzetting({
    links: [{ id: "L", rij: { profielId: "dmnDrd05", elementId: "i" }, kolom: { profielId: "uml", elementId: "ge", deel: { soort: "veld", id: "u1" } }, soort: "traceert naar" }],
    dmnProfielen: ["dmnDrd05"], elementVan: (r) => (r.elementId === "i" ? inv : ge),
  });
  assert.deepEqual(zet[0].gegeven, { profielId: "uml", elementId: "ge", veldNaam: "straat", uuid: "u1" });
});

const U = "11111111-2222-4333-8444-555555555555";
const metVeld = (id, velden) => ({ id, naam: id, elementType: "groep", compartimenten: [{ compartmentType: "velden", velden }] });

test("een veld dat verhuist houdt zijn verband; een weggehaald veld raakt los; het bewaarde verband blijft gelijk", () => {
  const veld = { naam: "Reden", data: { uuid: U } };
  const deel = { soort: "veld", id: U, naam: "Reden" };
  const link = { id: "L", rij: { profielId: "f", elementId: "a", deel }, kolom: { profielId: "w", elementId: "art" }, soort: "komt voort uit", omgekeerd: false };
  const voor = { a: metVeld("a", [veld]), b: metVeld("b", []) };
  const na = { a: metVeld("a", []), b: metVeld("b", [{ ...veld, naam: "Motivering" }]) };
  const links = [link];
  assert.equal(volgVerhuisd(links, () => voor), links);
  const z = zoekUiteinde(na, link.rij);
  assert.deepEqual([z.element.id, z.stand, z.verhuisd, z.nu.naam], ["b", "goed", true, "Motivering"]);
  const [v] = volgVerhuisd(links, (p) => (p === "f" ? na : {}));
  assert.deepEqual([v.id, v.rij.elementId, link.rij.elementId], ["L", "b", "a"]);
  assert.equal(verbandenVan([v], { profielId: "f", elementId: "b", deel }).length, 1);
  assert.equal(verbandenVan([v], { profielId: "f", elementId: "a" }).length, 0);
  // Ook als het oude onderdeel weg is; en weg is weg.
  assert.equal(zoekUiteinde({ b: na.b }, link.rij).element.id, "b");
  assert.equal(zoekUiteinde({ a: na.a }, link.rij).stand, "los");
  // Samenvoegen: verhuizen is geen samenhangfout, weghalen wel.
  const stand = (els) => ({ profielen: { f: { elements: els }, w: { elements: { art: { id: "art" } } } }, kruisverbanden: links });
  assert.deepEqual(nieuweSamenhangFouten(stand(na), stand(voor)), []);
  assert.equal(nieuweSamenhangFouten(stand({ a: na.a }), stand(voor)).length, 1);
});

test("verbandenVan: richting en alleen dit deel; zonder deel alles van het element", () => {
  const deel = (id) => ({ soort: "regel", id, naam: id });
  const links = [
    { id: "1", rij: { profielId: "d", elementId: "t", deel: deel("r1") }, kolom: { profielId: "w", elementId: "x" }, soort: "s", omgekeerd: false },
    { id: "2", rij: { profielId: "w", elementId: "y" }, kolom: { profielId: "d", elementId: "t", deel: deel("r2") }, soort: "s", omgekeerd: false },
    { id: "3", rij: { profielId: "d", elementId: "t" }, kolom: { profielId: "w", elementId: "x" }, soort: "s", omgekeerd: true },
  ];
  const van = (d) => verbandenVan(links, { profielId: "d", elementId: "t", ...(d ? { deel: deel(d) } : {}) }).map((v) => [v.link.id, v.uit]);
  assert.deepEqual(van("r1"), [["1", true]]);
  assert.deepEqual(van("r2"), [["2", false]]);
  assert.deepEqual(van(null), [["1", true], ["2", false], ["3", false]]);
});
