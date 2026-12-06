// Tests voor AI-stap G (opstelling op betekenis): de toets op de aanwijzingen en de rijen die eruit volgen.
// Er wordt geen AI-dienst aangeroepen.
//   node --test tools/repo-modeller/test/opstelling.test.mjs     (vanuit bitemp_register_v06/)
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { modelleer } from "../repo-modeller.mjs";
import { opdrachtOpstelling, toetsAanwijzingen, niveausUitRang } from "../ai/opstelling.mjs";
import { rijenOpRang } from "../bouwers/code.mjs";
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

test("niveausUitRang: een klasse staat onder het laagste dat boven haar hoort", () => {
  const n = niveausUitRang(["a", "b", "c", "d"], [{ boven: "a", onder: "b" }, { boven: "b", onder: "c" }, { boven: "a", onder: "c" }, { boven: "a", onder: "buiten" }]);
  assert.deepEqual([n.get("a"), n.get("b"), n.get("c"), n.has("d")], [0, 1, 2, false]);
});

test("rijenOpRang: hoofdzaken bovenaan, de rest onder wat ze gebruiken, keuzelijsten onderaan", () => {
  const items = [...KLASSEN.map((k) => ({ soort: "klasse", k })), { soort: "enum", k: { id: "bouwsteen:x.Keuze", velden: [] } }];
  const rijen = rijenOpRang(items, { rang: [{ boven: "x.Afdeling", onder: "x.Team" }], nadruk: [{ klasse: "x.Soort" }] });
  assert.deepEqual(rijen.map((rij) => rij.map((it) => it.k.id.split(".").pop())), [["Soort", "Afdeling"], ["Team"], ["Lid"], ["Keuze"]]);
  assert.equal(rijenOpRang(items, { rang: [], nadruk: [] }), null);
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
