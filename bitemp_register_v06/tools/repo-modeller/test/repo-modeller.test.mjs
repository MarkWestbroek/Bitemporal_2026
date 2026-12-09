// Tests op een kleine proefrepo (test/fixture/mini): de lezers, de bouwers en de vaste id's.
//   node --test tools/repo-modeller/test/repo-modeller.test.mjs     (vanuit bitemp_register_v06/)
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { modelleer, MAPPEN } from "../repo-modeller.mjs";
import { koppen } from "../lezers/documentatie.mjs";

const MINI = fileURLToPath(new URL("./fixture/mini", import.meta.url));
const run = await modelleer(MINI);
const f = run.feiten;
const k = (id) => f.knopen.get(id);

test("OAS: api, operaties en schema's met hun bron", () => {
  assert.equal(k("api:mini-api").versie, "1.2.0");
  assert.equal(f.soort("operatie").length, 2);
  assert.equal(k("operatie:mini-api/GET /notities").operationId, "notities_list");
  assert.equal(k("operatie:mini-api/GET /notities").bron.bestand, "openapi.yaml");
  assert.equal(k("schema:mini-api/Soort").aard, "enum");
  assert.deepEqual(k("schema:mini-api/Notitie").verplicht, ["tekst"]);
});

test("afhankelijkheden: direct met eis en vastgezette versie; transitief apart; bereik uit de bestandsnaam", () => {
  const dj = k("afhankelijkheid:pypi/django");
  assert.deepEqual([dj.direct, dj.eis, dj.versie, dj.bereik, dj.toelichting], [true, "~= 5.2", "5.2.1", "runtime", "het raamwerk"]);
  assert.deepEqual(k("afhankelijkheid:pypi/mini-extra").extras, ["a", "b"]);
  assert.equal(k("afhankelijkheid:pypi/asgiref").direct, false);
  assert.equal(k("afhankelijkheid:pypi/pytest").bereik, "ontwikkel");
});

test("uitrol: rollen, gebruik via omgevingsvariabelen, en geen waarden van variabelen", () => {
  assert.deepEqual(["db", "cache", "web", "worker"].map((n) => k(`dienst:${n}`).rol), ["database", "cache", "applicatie", "worker"]);
  assert.equal(k("dienst:db").image, "postgres:17");
  assert.equal(k("dienst:worker").eigen, true, "zelfde image als de dienst met build");
  const gebruikt = f.vanuit("dienst:web", "gebruikt").map((v) => `${v.naar} ${v.naam}`).sort();
  assert.deepEqual(gebruikt, ["dienst:cache CACHE_DEFAULT", "dienst:db DB_HOST"]);
  assert.ok(!JSON.stringify(f).includes("niet-bewaren"), "een waarde kan een geheim zijn");
  assert.deepEqual(k("image:Dockerfile").basis, ["python:3.12-slim"], "ook met CRLF");
});

test("documentatie: koppen in markdown en rst", () => {
  assert.deepEqual(k("document:README.md").koppen.map((x) => x.tekst), ["Mini", "Gebruik"]);
  assert.deepEqual(koppen("Titel\n=====\n\nSub\n---\n", true).map((x) => [x.niveau, x.tekst]), [[1, "Titel"], [2, "Sub"]]);
  assert.equal(k("document:docs/handleiding.rst").aard, "handleiding");
});

test("project: mappen, OAS-model en ArchiMate; niets weggelaten door de modeltoets", () => {
  const p = run.werkbestand;
  assert.deepEqual(Object.values(p.structuur.mappen).map((m) => m.naam), MAPPEN);
  assert.deepEqual(run.project.weggelaten, []);
  const oas = Object.values(p.profielen.oas05.elements);
  assert.ok(oas.every((e) => e.id.startsWith("mini-api__")), "id's met een voorvoegsel per API");
  assert.ok(oas.filter((e) => e.source).every((e) => p.profielen.oas05.elements[e.source] && p.profielen.oas05.elements[e.target]));
  const am = Object.values(p.profielen.archimate05.elements);
  const naam = (t) => am.filter((e) => e.elementType === t).map((e) => e.naam).sort();
  assert.deepEqual(naam("app-interface"), ["Mini API"]);
  assert.deepEqual(naam("node"), ["web", "worker"]);
  assert.deepEqual(naam("bediening"), ["cache", "database"], "één lijn per gebruikte dienst, naar de groep");
  assert.match(am.find((e) => e.naam === "django").data.beschrijving, /Eis: ~= 5\.2\. Vastgezet op 5\.2\.1\.[\s\S]*Bron: requirements\/base\.in:1/);
  assert.equal(p.structuur.plaatsing["oas05::mini-api__componenten"], "map_2");
});

test("een tweede run geeft hetzelfde project (vaste id's)", async () => {
  const nog = await modelleer(MINI);
  assert.deepEqual(nog.werkbestand, run.werkbestand);
  assert.match(run.rapport, /## Wat in het project staat/);
});

// ── de code: Django/DRF (test/fixture/djmini) ────────────────────────────────
const DJ = fileURLToPath(new URL("./fixture/djmini", import.meta.url));
const dj = await modelleer(DJ);
const g = dj.feiten;
const dk = (id) => g.knopen.get(id);

test("django: gegevensklassen met velden en relaties; een keuzelijst is geen klasse", () => {
  assert.deepEqual(g.soort("gegevensklasse").map((x) => x.sleutel).sort(), ["artikelen.Artikel", "artikelen.Groep"]);
  const a = dk("gegevensklasse:artikelen.Artikel");
  assert.deepEqual(a.velden.map((v) => [v.naam, v.type, v.verplicht]), [["naam", "string", true], ["prijs", "decimaal", true], ["soort", "string", false], ["groep", null, true]]);
  assert.equal(a.velden[0].uitleg, "De naam op het etiket.", "vertaalde tekst: de tekst zelf");
  assert.deepEqual(a.velden[3].relatie, { soort: "fk", doel: "gegevensklasse:artikelen.Groep", terug: "artikelen", bijVerwijderen: "CASCADE", via: "" });
  assert.equal(dk("gegevensklasse:artikelen.Groep").velden[1].relatie.doel, "gegevensklasse:artikelen.Groep", "self");
  assert.equal(dk("bouwsteen:winkel.artikelen.models.Soort").aard, "keuzelijst");
});

test("django: de keten operatie → route → handler → serializer → gegevensklasse", () => {
  const h = dk("handler:winkel.artikelen.views.ArtikelViewSet");
  assert.equal(h.model, "gegevensklasse:artikelen.Artikel");
  assert.equal(h.serializer, "serializer:winkel.artikelen.serializers.ArtikelSerializer");
  assert.deepEqual(h.externeBasis, ["reversion.views.RevisionMixin", "rest_framework.viewsets.ModelViewSet"], "door de eigen basisklasse heen");
  assert.deepEqual(h.toegang, ["rest_framework.permissions.IsAuthenticated"], "geërfd van de eigen basisklasse");
  assert.equal(dk("route:/api/v1/artikelen").handler, h.id, "f-string met een instelling ingevuld");
  const acties = g.verbanden.filter((v) => v.soort === "afgehandeldDoor").map((v) => `${dk(v.van).methode} ${dk(v.van).pad} ${v.actie}`).sort();
  assert.deepEqual(acties, ["DELETE /artikelen/{uuid} destroy", "GET /artikelen list", "POST /artikelen create"]);
  assert.equal(dk("api:winkel-api").basispad, "/api/v1/");
});

test("mechanismen: de catalogus past op kenmerken, met de drager erbij", () => {
  const m = (id) => dk(`mechanisme:${id}`);
  const op = (id) => g.vanuit(`mechanisme:${id}`, "werktOp").map((v) => dk(v.naar).naam).sort();
  assert.deepEqual(op("audit"), ["ArtikelViewSet", "BasisViewSet"]);
  assert.deepEqual(op("transactie"), ["ArtikelViewSet"]);
  assert.deepEqual(op("validatie"), ["ArtikelSerializer"]);
  assert.ok(m("pagineren").kenmerken.some((k) => k.tekst === "REST_FRAMEWORK[DEFAULT_PAGINATION_CLASS]"));
  assert.equal(m("caching"), undefined, "niet aanwezig = niet gemeld");
});

test("project uit de code: apps, mechanismen, gegevensmodel met zelfverwijzing en kruisverband", () => {
  const p = dj.werkbestand;
  assert.deepEqual(dj.project.weggelaten, []);
  const uml = Object.values(p.profielen.puurUml05.elements);
  assert.deepEqual(uml.filter((e) => e.elementType === "klasse").map((e) => e.naam).sort(), ["Artikel", "Groep"]);
  const rel = uml.filter((e) => e.elementType === "associatie" && !e.data.aggregatie).map((e) => [e.source === e.target, e.data.doelRolNaam, e.data.doelKardinaliteit, e.data.bronRolNaam]);
  assert.deepEqual(rel.sort(), [[true, "ouder", "0..1", "kinderen"]]);
  // Artikel.groep is de enige CASCADE-verwijzing van Artikel: compositie, met Groep als geheel en de herkomst erbij.
  // Sinds puur-uml 3.0.0 is de compositie een associatie met de eigenschap aggregatie; de bouwer
  // noemt haar nog "compositie" en de plantoets zet dat om.
  const comp = uml.filter((e) => e.elementType === "associatie" && e.data.aggregatie === "samengesteld");
  // Zoals EA: het deel (Artikel) is de bron, het geheel (Groep) het doel.
  assert.deepEqual(comp.map((e) => [e.data.doelRolNaam, e.data.doelKardinaliteit, e.data.bronRolNaam]), [["groep", "1", "artikelen"]]);
  assert.deepEqual(comp.map((e) => [p.profielen.puurUml05.elements[e.source].naam, p.profielen.puurUml05.elements[e.target].naam]), [["Artikel", "Groep"]]);
  for (const deel of ["CASCADE", "models.py:", "Compositie afgeleid"]) assert.ok(comp[0].data.beschrijving.includes(deel), deel);
  assert.ok(uml.filter((e) => e.elementType === "associatie").every((e) => /Bron: /.test(e.data.beschrijving)), "elke relatie draagt haar bron");
  assert.deepEqual(p.kruisverbanden.map((l) => [l.rij.elementId, l.soort]), [["winkel-api__Artikel", "komt voort uit"]]);
  assert.match(dj.rapport, /3 van de 3 API-operaties/);
  assert.ok(!JSON.stringify(dj.feiten).includes("djangorestframework\",\"direct\":true"), "rest_framework komt mee, is niet zelf gevraagd");
});

// ── vormregels voor de opstelling (06-12) ───────────────────────────────────
import { lagenVan, samenhangendeGroepen, isDeelVan, kolommenLiggend } from "../bouwers/code.mjs";

test("lagenVan: wat niets gebruikt staat onderaan; bij wederzijds gebruik telt de zwaarste richting", () => {
  const gebruik = new Map([["org→utils", 13], ["ident→utils", 4], ["ident→org", 2], ["org→ident", 1], ["accounts→project", 1]]);
  const laag = lagenVan(["accounts", "ident", "org", "project", "utils"], gebruik);
  assert.deepEqual([laag.get("utils"), laag.get("org"), laag.get("ident")], [0, 1, 2]);
  assert.deepEqual([laag.get("project"), laag.get("accounts")], [0, 1]);
});

test("lagenVan: een kring loopt niet vast", () => {
  const laag = lagenVan(["a", "b", "c"], new Map([["a→b", 1], ["b→c", 1], ["c→a", 1]]));
  assert.equal(laag.size, 3);
});

test("samenhangendeGroepen: wat niet verbonden is, is een eigen groep", () => {
  const groepen = samenhangendeGroepen(["a", "b", "c", "d", "e"], new Map([["a→b", 1], ["c→b", 2], ["d→e", 1]]));
  assert.deepEqual(groepen.map((g) => g.sort().join("")).sort(), ["abc", "de"]);
});

test("isDeelVan: alleen de enige CASCADE-verwijzing die geen typering is", () => {
  const fk = (naam, doel, bijVerwijderen) => ({ naam, relatie: { soort: "fk", doel, bijVerwijderen } });
  const functie = { id: "k:Functie", velden: [fk("functie_type", "k:FunctieType", "CASCADE"), fk("medewerker", "k:Medewerker", "CASCADE"), fk("vervanger", "k:Functie", "SET_NULL")] };
  assert.equal(isDeelVan(functie, functie.velden[1]), true, "Functie hoort bij Medewerker");
  assert.equal(isDeelVan(functie, functie.velden[0]), false, "een typering is geen geheel");
  assert.equal(isDeelVan(functie, functie.velden[2]), false, "SET_NULL is een losse verwijzing");
  const koppel = { id: "k:FunctieTeam", velden: [fk("functie", "k:Functie", "CASCADE"), fk("team", "k:Team", "CASCADE")] };
  assert.equal(isDeelVan(koppel, koppel.velden[0]), false, "een koppelklasse hoort bij geen van beide alleen");
});

test("kolommenLiggend: een groep onderdelen ligt, ze staat niet", () => {
  assert.equal(kolommenLiggend(1, 150, 108), 1);
  assert.equal(kolommenLiggend(8, 150, 108), 4);
  assert.equal(kolommenLiggend(9, 150, 108), 4);
  assert.equal(kolommenLiggend(11, 150, 108), 4);
  assert.equal(kolommenLiggend(2, 150, 108), 2);
});
