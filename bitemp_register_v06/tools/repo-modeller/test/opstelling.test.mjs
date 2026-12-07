// Tests voor AI-stap G (opstelling op betekenis): de toets op de aanwijzingen en de rijen die eruit volgen.
// Er wordt geen AI-dienst aangeroepen.
//   node --test tools/repo-modeller/test/opstelling.test.mjs     (vanuit bitemp_register_v06/)
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { modelleer } from "../repo-modeller.mjs";
import { opdrachtOpstelling, toetsAanwijzingen } from "../ai/opstelling.mjs";
import { niveausVan, rijenUitNiveaus, schudOp, straf } from "../bouwers/opstelling.mjs";
import { leesJsonAntwoord, vraagJson } from "../ai/aanroep.mjs";

// Een klein feitenmodel: Afdeling, Team (FK afdeling, SET_NULL), Lid (FK team, CASCADE), Soort.
const veld = (naam, doel, bijVerwijderen, extra = {}) => ({ naam, relatie: { soort: "fk", doel: `gegevensklasse:x.${doel}`, bijVerwijderen, terug: "", via: "" }, ...extra });
const klasse = (naam, velden = [], doc = "") => ({ id: `gegevensklasse:x.${naam}`, soort: "gegevensklasse", naam, app: "pkg.x", doc, meta: {}, velden });
const KLASSEN = [
  klasse("Afdeling"),
  klasse("Team", [{ naam: "naam" }, veld("afdeling", "Afdeling", "SET_NULL", { leeg: true, uitleg: "Het team is onderdeel van deze afdeling." }), veld("vervanger", "Team", "SET_NULL", { leeg: true })]),
  klasse("Lid", [veld("team", "Team", "CASCADE")]),
  klasse("Soort"),
];
const feiten = { soort: (s) => (s === "gegevensklasse" ? KLASSEN : []) };

test("opdracht: de feiten en de tips staan erin, en de AI krijgt geen coördinaten te geven", () => {
  const { systeem, gebruiker } = opdrachtOpstelling(feiten, "proef");
  assert.ok(systeem.includes("geen coördinaten"));
  assert.ok(systeem.includes("koppelklasse"));
  assert.ok(gebruiker.includes('"x.Team"') && gebruiker.includes('"bijVerwijderen": "CASCADE"'));
});

test("toets rang: onbekende klasse, zichzelf, een kring en een verzonnen verband worden afgekeurd", () => {
  const { goed, afgekeurd } = toetsAanwijzingen({ rang: [
    { boven: "x.Afdeling", onder: "x.Team", reden: "afdeling" },
    { boven: "x.Team", onder: "x.Lid", reden: "team" },
    { boven: "x.Lid", onder: "x.Team", reden: "kring" },
    { boven: "x.Bestaatniet", onder: "x.Team", reden: "x" },
    { boven: "x.Team", onder: "x.Team", reden: "x" },
    { boven: "x.Afdeling", onder: "x.Team" },
    { boven: "x.Afdeling", onder: "x.Soort", reden: "verzonnen: de code kent geen relatie" },
  ] }, feiten);
  assert.equal(goed.rang.length, 2);
  assert.deepEqual(afgekeurd.map((a) => a.waarom), ["sluit een kring met een eerdere aanwijzing", "een van de klassen bestaat niet in de feiten", "een klasse kan niet boven zichzelf staan", "geen reden", "de feiten kennen geen relatie tussen deze twee klassen"]);
});

test("toets relaties: een deel heeft één geheel", () => {
  const { goed, afgekeurd } = toetsAanwijzingen({ relaties: [
    { klasse: "x.Team", veld: "afdeling", soort: "compositie", geheel: "x.Afdeling", reden: "SET_NULL" },
    { klasse: "x.Lid", veld: "team", soort: "compositie", geheel: "x.Team", reden: "CASCADE" },
  ] }, feiten, new Set(["x.Lid|anderveld"]));
  assert.deepEqual(goed.relaties.map((r) => r.klasse), ["x.Team"]);
  assert.ok(afgekeurd[0].waarom.includes("is al deel van een ander geheel"));
});

test("toets nadruk: hooguit een derde van de klassen", () => {
  const { goed, afgekeurd } = toetsAanwijzingen({ nadruk: [{ klasse: "x.Afdeling", reden: "a" }, { klasse: "x.Team", reden: "b" }, { klasse: "x.Lid", reden: "c" }] }, feiten);
  assert.deepEqual(goed.nadruk.map((n) => n.klasse), ["x.Afdeling", "x.Team"]);
  assert.equal(afgekeurd.length, 1);
});

test("toets relaties: aggregatie vraagt een feit of een letterlijk citaat; de vaste regel wint", () => {
  const { goed, afgekeurd } = toetsAanwijzingen({ relaties: [
    { klasse: "x.Team", veld: "afdeling", soort: "aggregatie", geheel: "x.Afdeling", naam: "hoort bij", reden: "De tekst zegt het.", citaat: "onderdeel van deze afdeling" },
    { klasse: "x.Team", veld: "afdeling", soort: "compositie", geheel: "x.Afdeling", reden: "Het voelt als een onderdeel." },
    { klasse: "x.Team", veld: "afdeling", soort: "aggregatie", geheel: "x.Soort", reden: "SET_NULL" },
    { klasse: "x.Team", veld: "vervanger", soort: "aggregatie", geheel: "x.Team", reden: "SET_NULL" },
    { klasse: "x.Lid", veld: "team", soort: "associatie", naamTerug: "heeft als lid", reden: "vast" },
    { klasse: "x.Team", veld: "naam", naam: "x", reden: "geen relatie" },
    { klasse: "x.Team", veld: "vervanger", naam: "wordt vervangen door", reden: "veldnaam" },
  ] }, feiten, new Set(["x.Lid|team"]));
  assert.deepEqual(goed.relaties.map((r) => [r.klasse, r.veld, r.soort]), [["x.Team", "afdeling", "aggregatie"], ["x.Lid", "team", "vast"], ["x.Team", "vervanger", "associatie"]]);
  assert.equal(goed.relaties[0].citaat, "onderdeel van deze afdeling");
  assert.equal(afgekeurd.length, 5);
  assert.ok(afgekeurd.some((a) => a.waarom.startsWith("de vaste regel zegt compositie")));
});

test("toets plek: de klasse bestaat en de plek is een van de vier", () => {
  const { goed, afgekeurd } = toetsAanwijzingen({ plek: [{ klasse: "x.Afdeling", plek: "boven", reden: "groeperend" }, { klasse: "x.Lid", plek: "ergens", reden: "x" }, { klasse: "x.Nee", plek: "onder", reden: "x" }, { klasse: "x.Afdeling", plek: "onder", reden: "dubbel" }] }, feiten);
  assert.deepEqual(goed.plek.map((p) => [p.klasse, p.plek]), [["x.Afdeling", "boven"]]);
  assert.equal(afgekeurd.length, 3);
});

const K = (id, ...doelen) => ({ id, doelen });
test("niveausVan: plek geeft boven en onder, de rang duwt omlaag, een tussenklasse staat ertussen", () => {
  const klassen = [K("afdeling"), K("team"), K("persoon"), K("plaatsing", "persoon", "team"), K("soort"), K("instelling"), K("los", "persoon")];
  const n = niveausVan(klassen, {
    plek: [{ klasse: "afdeling", plek: "boven" }, { klasse: "team", plek: "boven" }, { klasse: "persoon", plek: "onder" }, { klasse: "instelling", plek: "terzijde" }],
    rang: [{ boven: "persoon", onder: "soort" }],
  }, new Map([["plaatsing", ["persoon", "team"]]]));
  assert.deepEqual(["afdeling", "team", "plaatsing", "persoon", "soort", "los", "instelling"].map((id) => n.get(id)), [0, 0, 2, 4, 5, 5, 6]);
  assert.equal(niveausVan(klassen, { plek: [], rang: [] }), null);
  assert.deepEqual(rijenUitNiveaus(klassen.map((k) => k.id), (id) => n.get(id)).map((r) => r.length), [2, 1, 1, 2, 1]);
});

test("schudOp: een blok schuift opzij als er een lijn doorheen loopt; de rijen blijven", () => {
  // a boven, c onder, b ertussen in de middelste rij: de lijn a–c mag niet door b.
  const maat = () => ({ w: 200, h: 100 });
  const uit = schudOp([["a"], ["b"], ["c"]], { maat, randen: [["a", "c", 1]] });
  const { a, b, c } = Object.fromEntries(uit.plek);
  assert.ok(a.y < b.y && b.y < c.y, "boven en onder blijven");
  assert.equal(a.x, c.x, "a en c recht onder elkaar");
  assert.notEqual(b.x, a.x, "b is opzij gezet");
  assert.ok(uit.straf < 100);
  // De straf telt een lijn door een blok.
  const recht = new Map([["a", { x: 0, y: 0, w: 200, h: 100 }], ["b", { x: 0, y: 200, w: 200, h: 100 }], ["c", { x: 0, y: 400, w: 200, h: 100 }]]);
  assert.ok(straf(recht, [["a", "c", 1]]) >= 100);
});

test("schudOp: wie naar een ander package verwijst, staat aan die kant", () => {
  const maat = () => ({ w: 200, h: 100 });
  const uit = schudOp([["a", "b", "c"]], { maat, randen: [], buiten: [["c", "links"]] });
  assert.ok(uit.plek.get("c").x < uit.plek.get("a").x && uit.plek.get("c").x < uit.plek.get("b").x);
});

test("fixture: met aanwijzingen komen naam en soort in het model, met de herkomst in de beschrijving", async () => {
  const DJMINI = fileURLToPath(new URL("./fixture/djmini", import.meta.url));
  const zonder = await modelleer(DJMINI);
  const klassen = zonder.feiten.soort("gegevensklasse");
  const k = klassen.find((x) => x.velden.some((v) => v.relatie && v.relatie.doel === x.id));
  assert.ok(k, "de fixture heeft een verwijzing naar de eigen klasse");
  const v = k.velden.find((f) => f.relatie && f.relatie.doel === k.id);
  const id = k.id.replace(/^gegevensklasse:/, "");
  const run = await modelleer(DJMINI, { aanwijzingen: { bron: "test", relaties: [{ klasse: id, veld: v.naam, naam: "volgt op", reden: "proef" }, { klasse: id, veld: "bestaatniet", naam: "x", reden: "x" }] } });
  assert.equal(run.aanwijzingen.afgekeurd.length, 1);
  const rel = Object.values(run.werkbestand.profielen.puurUml05.elements).find((e) => e.naam === "volgt op");
  assert.ok(rel && rel.source === rel.target);
  assert.ok(rel.data.beschrijving.includes("Afgeleid (AI, test)"));
  assert.ok(run.feiten.meldingen.some((m) => JSON.stringify(m).includes("Afgekeurd (relatie)")));
});

test("aanroep: JSON uit het antwoord, ook met een codeblok eromheen; de sleutel komt uit de omgeving", async () => {
  assert.deepEqual(leesJsonAntwoord('```json\n{"rang": []}\n```'), { rang: [] });
  assert.throws(() => leesJsonAntwoord("geen json"));
  await assert.rejects(() => vraagJson({ systeem: "", gebruiker: "" }, { sleutelEnv: "REPO_MODELLER_TEST_BESTAAT_NIET" }), /is leeg/);
  process.env.REPO_MODELLER_TEST_CODE = "proefcode";
  let gezien = null;
  const haal = async (url, verzoek) => { gezien = { url, verzoek }; return { ok: true, status: 200, text: async () => JSON.stringify({ model: "proef", usage: { total_tokens: 7 }, choices: [{ message: { content: '{"nadruk": []}' } }] }) }; };
  const uit = await vraagJson({ systeem: "s", gebruiker: "g" }, { sleutelEnv: "REPO_MODELLER_TEST_CODE", url: "http://proef.invalid/x", haal });
  delete process.env.REPO_MODELLER_TEST_CODE;
  assert.deepEqual(uit, { json: { nadruk: [] }, model: "proef", tokens: 7 });
  assert.equal(gezien.verzoek.headers.Authorization, "Bearer proefcode");
});

test("routesOmBlokken: een lijn door een blok gaat door de gang eronder; het blok dat niet reikt wordt verlengd", async () => {
  const { routesOmBlokken, lusKnikken } = await import("../bouwers/opstelling.mjs");
  // a links, b in het midden, c rechts, op één rij: de lijn a–c loopt door b.
  const plek = new Map([["a", { x: 0, y: 0, w: 200, h: 100 }], ["b", { x: 400, y: 0, w: 200, h: 100 }], ["c", { x: 800, y: 0, w: 200, h: 100 }]]);
  const routes = routesOmBlokken(plek, [["a", "c", 1], ["a", "b", 1]], [165]);
  assert.deepEqual([...routes.keys()], ["a|c"]);
  assert.deepEqual(routes.get("a|c"), [{ x: 200, y: 165 }, { x: 800, y: 165 }]);
  assert.equal(plek.get("a").h, 195);
  assert.equal(plek.get("b").h, 100, "wat doorkruist werd blijft zoals het was");
  // Een lus is klein en ligt om een hoek waar geen buur schuin ligt.
  const lus = lusKnikken({ x: 0, y: 0, w: 300, h: 200 }, [[600, 500]]);
  assert.equal(lus.length, 5);
  assert.deepEqual(lus[0], { x: 300, y: 40 }, "rechtsboven is de conventie");
  assert.deepEqual(lus[4], { x: 240, y: 0 });
  assert.deepEqual(lusKnikken({ x: 0, y: 0, w: 300, h: 200 }, [[600, -400]])[0], { x: 300, y: 160 }, "rechtsonder als rechtsboven een buur ligt");
});

test("schuifOmhoog: een blok in een andere kolom komt naast zijn buur te staan, niet een volle rij lager", async () => {
  const { schuifOmhoog } = await import("../bouwers/opstelling.mjs");
  const maat = (id) => ({ w: 200, h: id === "groot" ? 300 : 100 });
  // groot boven; tussen (verbonden met groot) staat in een andere kolom; klein hoort onder tussen.
  const uit = schuifOmhoog(schudOp([["groot"], ["tussen"], ["klein"]], { maat, randen: [["groot", "tussen", 1], ["tussen", "klein", 1], ["groot", "klein", 1]] }));
  const { groot, tussen, klein } = Object.fromEntries(uit.plek);
  assert.ok(tussen.y > groot.y && tussen.y < groot.y + groot.h, "tussen staat naast groot, lager dan zijn bovenkant");
  assert.ok(klein.y > tussen.y, "boven en onder blijven");
  assert.ok(uit.hoog < 300 + 130 + 100 + 130 + 100, "compacter dan drie volle rijen");
});

test("schudOp: twee kolommen wisselen als dat een kruising weghaalt", () => {
  // a1–a2 en b1–b2 horen recht onder elkaar; per rij staat het al goed, maar c trekt a1 en b2 uit elkaar.
  const maat = () => ({ w: 200, h: 100 });
  const uit = schudOp([["a1", "b1"], ["b2", "a2"]], { maat, randen: [["a1", "a2", 1], ["b1", "b2", 1]] });
  const p = Object.fromEntries(uit.plek);
  assert.equal(p.a1.x, p.a2.x);
  assert.equal(p.b1.x, p.b2.x);
});
