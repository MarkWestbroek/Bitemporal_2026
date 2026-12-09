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

test("toets rang: een rang spreekt de plek niet tegen en zet een type niet boven wat het typeert", () => {
  const f2 = { soort: (x) => (x === "gegevensklasse" ? [...KLASSEN.slice(0, 2), klasse("Lid", [veld("team", "Team", "CASCADE"), veld("lid_type", "LidType", "PROTECT")]), klasse("LidType")] : []) };
  const { goed, afgekeurd } = toetsAanwijzingen({
    plek: [{ klasse: "x.Afdeling", plek: "boven", reden: "groot" }, { klasse: "x.Team", plek: "midden", reden: "groep" }, { klasse: "x.Lid", plek: "onder", reden: "klein" }, { klasse: "x.LidType", plek: "onder", reden: "typering" }],
    rang: [
      { boven: "x.Team", onder: "x.Afdeling", reden: "tegen de plek in" },
      { boven: "x.LidType", onder: "x.Lid", reden: "typeert het lid" },
      { boven: "x.Lid", onder: "x.LidType", reden: "het type onder wat het typeert" },
      { boven: "x.Afdeling", onder: "x.Team", reden: "in lijn met de plek" },
    ] }, f2);
  assert.deepEqual(goed.rang.map((r) => r.boven), ["x.Lid", "x.Afdeling"]);
  assert.ok(afgekeurd[0].waarom.startsWith("spreekt de plek tegen"));
  assert.equal(afgekeurd[1].waarom, "een type staat niet boven wat het typeert");
});

test("toets relaties: een rolnaam uit de code is geen relatienaam; alleen die naam vervalt", () => {
  const f2 = { soort: (x) => (x === "gegevensklasse" ? [KLASSEN[0], klasse("Team", [veld("afdeling", "Afdeling", "SET_NULL")]), klasse("Lid", [{ naam: "team", relatie: { soort: "fk", doel: "gegevensklasse:x.Team", bijVerwijderen: "CASCADE", terug: "leden", via: "" } }])] : []) };
  const { goed, afgekeurd } = toetsAanwijzingen({ relaties: [
    { klasse: "x.Lid", veld: "team", naam: "hoort bij", naamTerug: "leden", reden: "proef" },
    { klasse: "x.Team", veld: "afdeling", naam: "Afdeling", naamTerug: "teams_van_afdeling", reden: "proef" },
  ] }, f2);
  assert.deepEqual(goed.relaties.map((r) => [r.klasse, r.naam, r.naamTerug]), [["x.Lid", "hoort bij", undefined]]);
  assert.equal(afgekeurd.length, 3);
  assert.ok(afgekeurd.every((a) => a.waarom.includes("rolnaam uit de code")));
  assert.deepEqual(afgekeurd[0].aanwijzing, { klasse: "x.Lid", veld: "team", naamTerug: "leden" });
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
  // Twee diagrammen met dezelfde elementen: het raster en de opstelling op betekenis; zonder aanwijzingen één.
  // Zonder plek of rang is er geen opstelling op betekenis, dus één diagram.
  const dias = (r) => Object.values(r.werkbestand.profielen.puurUml05.diagrams);
  assert.equal(dias(zonder).length, 1);
  assert.equal(dias(run).length, 1);
  const metPlek = await modelleer(DJMINI, { aanwijzingen: { bron: "test", plek: klassen.map((x, i) => ({ klasse: x.id.replace(/^gegevensklasse:/, ""), plek: i ? "onder" : "boven", reden: "proef" })) } });
  assert.equal(dias(metPlek).length, 2);
  assert.ok(dias(metPlek).some((d) => d.naam.endsWith("(opstelling AI-stap G)")));
  assert.deepEqual(dias(metPlek).map((d) => d.nodes.length), [dias(zonder)[0].nodes.length, dias(zonder)[0].nodes.length]);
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

test("aanroep: weigert de dienst een parameter (Claude: response_format), dan gaat de vraag nog eens zonder", async () => {
  process.env.REPO_MODELLER_TEST_CODE = "proefcode";
  const lijven = [];
  const haal = async (url, verzoek) => {
    const lijf = JSON.parse(verzoek.body); lijven.push(lijf);
    if (lijf.response_format) return { ok: false, status: 400, text: async () => '{"error":{"message":"response_format.type: Input should be json_schema"}}' };
    return { ok: true, status: 200, text: async () => JSON.stringify({ model: "proef", choices: [{ message: { content: '{"rang": []}' } }] }) };
  };
  const uit = await vraagJson({ systeem: "s", gebruiker: "g" }, { sleutelEnv: "REPO_MODELLER_TEST_CODE", url: "http://proef.invalid/x", haal });
  assert.deepEqual(uit.json, { rang: [] });
  assert.equal(lijven.length, 2);
  assert.equal("response_format" in lijven[1], false);
  assert.equal(lijven[1].temperature, 0, "wat niet geweigerd is blijft staan");
  // Een andere 400 wordt niet herhaald.
  const fout = async () => ({ ok: false, status: 400, text: async () => '{"error":"model onbekend"}' });
  await assert.rejects(() => vraagJson({ systeem: "s", gebruiker: "g" }, { sleutelEnv: "REPO_MODELLER_TEST_CODE", url: "http://proef.invalid/x", haal: fout }), /400/);
  delete process.env.REPO_MODELLER_TEST_CODE;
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
  // Een lus is klein en staat rechtsboven; een tweede lus rechtsonder.
  const lus = lusKnikken({ x: 0, y: 0, w: 300, h: 200 });
  assert.equal(lus.length, 5);
  assert.deepEqual([lus[0], lus[4]], [{ x: 300, y: 40 }, { x: 240, y: 0 }]);
  assert.deepEqual(lusKnikken({ x: 0, y: 0, w: 300, h: 200 }, 1)[0], { x: 300, y: 160 });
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

test("opLijn en bladeren: een keten staat recht onder elkaar, een blad komt rechtsonder naast zijn eigenaar", async () => {
  const { zetBladeren } = await import("../bouwers/opstelling.mjs");
  const maat = () => ({ w: 200, h: 100 });
  // team en ander boven, koppel in het midden, functie onder; ander trekt functie naar zijn kant.
  const uit = schudOp([["ander", "team"], ["koppel"], ["functie"]], { maat, randen: [["team", "koppel", 1], ["koppel", "functie", 1], ["ander", "functie", 1]], opLijn: [["koppel", "team", "functie"]] });
  const p = Object.fromEntries(uit.plek);
  assert.equal(p.team.x, p.koppel.x);
  assert.equal(p.koppel.x, p.functie.x);
  zetBladeren(uit, [{ id: "type", eigenaar: "functie" }], maat);
  const blad = uit.plek.get("type"), f = uit.plek.get("functie");
  assert.ok(blad.x > f.x + f.w, "rechts van de eigenaar");
  assert.equal(blad.y + blad.h, f.y + f.h, "onderkanten gelijk");
});

test("zetLosse: wat geen relaties heeft komt op een rij onder de rest", async () => {
  const { zetLosse } = await import("../bouwers/opstelling.mjs");
  const maat = () => ({ w: 200, h: 100 });
  const uit = schudOp([["a"], ["b"]], { maat, randen: [["a", "b", 1]] });
  const onder = Math.max(...[...uit.plek.values()].map((s) => s.y + s.h));
  zetLosse(uit, ["los1", "los2"], maat);
  assert.ok(uit.plek.get("los1").y > onder && uit.plek.get("los2").y === uit.plek.get("los1").y);
  assert.ok(uit.plek.get("los2").x > uit.plek.get("los1").x + 200);
});

test("zetTussenklassen en bladeren: de tussenklasse staat recht tussen haar kant en de zuil, onder de lus; het blad zakt eronder en de eigenaar verlengt", async () => {
  const { zetTussenklassen, zetBladeren, rechteLijnen } = await import("../bouwers/opstelling.mjs");
  const plek = new Map([
    ["F", { x: 0, y: 300, w: 200, h: 160 }],
    ["TK", { x: 400, y: 0, w: 200, h: 60 }],
    ["Z", { x: 800, y: 0, w: 200, h: 200, eigenH: 200 }],
  ]);
  const randen = [["F", "TK", 1], ["TK", "Z", 1], ["F", "B", 1]];
  const uit = { plek, zuilen: new Map([["Z", "rechts"]]), randen, breed: 1000, hoog: 460 };
  zetTussenklassen(uit, [["TK", "F", "Z"]], new Set(["F"]));
  const tk = plek.get("TK"), f = plek.get("F"), z = plek.get("Z");
  assert.equal(tk.y, 370, "onder de hoek van de lus");
  assert.ok(tk.y + tk.h / 2 < f.y + f.h, "het midden ligt binnen de hoogte van F");
  assert.ok(z.y + z.h >= tk.y + tk.h, "de zuil loopt door tot de tussenklasse");
  zetBladeren(uit, [{ id: "B", eigenaar: "F" }], () => ({ w: 200, h: 80 }));
  const b = plek.get("B");
  assert.ok(b.y >= tk.y + tk.h + 40, "het blad staat onder de tussenklasse");
  assert.equal(plek.get("F").y + plek.get("F").h, b.y + b.h, "de eigenaar is verlengd tot de onderkant van het blad");
  const routes = rechteLijnen(plek, randen, new Map(), uit.zuilen);
  const pad = routes.get("F|B");
  assert.equal(pad[0].y, pad[1].y, "de lijn naar het blad is recht");
  assert.equal(routes.get("F|TK")[0].y, tk.y + tk.h / 2);
});

test("schudOp: TXruim tekent ruimer tussen de kolommen, met dezelfde opstelling als zonder", () => {
  const maat = () => ({ w: 250, h: 100 });
  const rijen = [["a", "b"], ["c", "d"]], randen = [["a", "c"], ["b", "d"], ["a", "b"]];
  const smal = schudOp(rijen, { maat, randen, TX: 200 }), ruim = schudOp(rijen, { maat, randen, TX: 200, TXruim: 320 });
  const volgorde = (uit) => [...uit.plek].sort(([, p], [, q]) => p.y - q.y || p.x - q.x).map(([id]) => id).join("");
  assert.equal(volgorde(ruim), volgorde(smal));
  assert.equal(ruim.straf, smal.straf);
  assert.equal(ruim.plek.get("b").x - ruim.plek.get("a").x, smal.plek.get("b").x - smal.plek.get("a").x + 120);
});

test("routeTussenPackages: recht op een gedeelde hoogte, anders om de blokken heen; binnen één package geen route", async () => {
  const { routeTussenPackages } = await import("../bouwers/opstelling.mjs");
  const pk = [{ x: 0, y: 0, w: 400, h: 400 }, { x: 600, y: 0, w: 1200, h: 1500 }];
  // u en m delen een hoogte en er staat niets tussen: twee punten, 20 van de rand.
  const naast = new Map([["u", { x: 100, y: 100, w: 250, h: 150 }], ["m", { x: 700, y: 60, w: 250, h: 400 }]]);
  assert.deepEqual(routeTussenPackages(naast, "u", "m", pk), [{ x: 370, y: 175 }, { x: 680, y: 175 }]);
  assert.deepEqual(routeTussenPackages(naast, "m", "u", pk), [{ x: 680, y: 175 }, { x: 370, y: 175 }]);
  assert.equal(routeTussenPackages(naast, "u", "m", null), null);
  // m staat rechtsonder, met t en f ertussen: de weg gaat eroverheen en van boven het blok in, door geen enkel blok.
  const blokken = new Map([["u", { x: 100, y: 100, w: 250, h: 150 }], ["m", { x: 1300, y: 900, w: 250, h: 300 }], ["t", { x: 700, y: 300, w: 250, h: 250 }], ["f", { x: 700, y: 800, w: 300, h: 600 }]]);
  const pad = routeTussenPackages(blokken, "u", "m", pk);
  assert.deepEqual(pad, [{ x: 370, y: 175 }, { x: 1425, y: 175 }, { x: 1425, y: 880 }]);
  for (let i = 1; i < pad.length; i++) for (const [id, s] of blokken) {
    const x0 = Math.min(pad[i - 1].x, pad[i].x), x1 = Math.max(pad[i - 1].x, pad[i].x), y0 = Math.min(pad[i - 1].y, pad[i].y), y1 = Math.max(pad[i - 1].y, pad[i].y);
    assert.ok(!(x0 < s.x + s.w && x1 > s.x && y0 < s.y + s.h && y1 > s.y), `het stuk ${i} loopt door ${id}`);
  }
  // Ingesloten: geen weg, dan tekent het canvas zelf.
  const dicht = new Map([["u", { x: 100, y: 100, w: 100, h: 100 }], ["m", { x: 1000, y: 100, w: 100, h: 100 }], ["l", { x: 60, y: 40, w: 20, h: 220 }], ["r", { x: 220, y: 40, w: 20, h: 220 }], ["b", { x: 60, y: 40, w: 180, h: 20 }], ["o", { x: 60, y: 240, w: 180, h: 20 }]]);
  assert.equal(routeTussenPackages(dicht, "u", "m", pk), null);
});
