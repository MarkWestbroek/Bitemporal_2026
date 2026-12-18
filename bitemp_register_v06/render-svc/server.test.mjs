// Rooktest voor de render-sidecar: node --test render-svc/
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { maakServer } from "./server.mjs";

const model = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../web/vite/src/diagramsvg/fixtures/musicbrain-v3.json", import.meta.url)), "utf8"));
let server;
let basis;

before(async () => {
  server = maakServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  basis = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (pad, body) => fetch(basis + pad, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("POST /render/svg → SVG, twee keer byte-gelijk", async () => {
  const a = await post("/render/svg", { taal: "v3", model, domein: "catalogus" });
  assert.equal(a.status, 200);
  assert.match(a.headers.get("content-type"), /^image\/svg\+xml/);
  const b = await post("/api/render/svg", { taal: "v3", model, domein: "catalogus" });
  const tekst = await a.text();
  assert.equal(tekst, await b.text());
  // De versie staat in de SVG én in de header, en is die van package.json.
  const versie = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
  assert.match(versie, /^\d+\.\d+\.\d+$/);
  assert.equal(a.headers.get("x-render-versie"), versie);
  assert.match(tekst, new RegExp(`^<svg data-render-versie="${versie.replace(/\./g, "\\.")}" xmlns=`));
});

test("fouten als problem+json", async () => {
  const r = await post("/render/svg", { taal: "v3", model });
  assert.equal(r.status, 400);
  assert.match(r.headers.get("content-type"), /^application\/problem\+json/);
  assert.deepEqual((await r.json()).domeinen, ["catalogus", "site"]);
  const onbekend = await post("/render/svg", { taal: "v3", model, domein: "site", kleur: "rood" });
  assert.equal(onbekend.status, 400);
  assert.deepEqual((await onbekend.json()).parameters, ["kleur"]);
});

test("POST /views", async () => {
  const r = await post("/views", { taal: "v3", model });
  assert.deepEqual(await r.json(), { diagrammen: [], domeinen: ["catalogus", "site"] });
});

// ── taal=studio: de echte profielbundel (npm run bouw) en een echt project ──

const project = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../docs/architectuur/omnium-architectuur.studio-project.json", import.meta.url)), "utf8"));
const bundelUrl = new URL("./dist/studio-profielen.mjs", import.meta.url);
const zonderBundel = fs.existsSync(bundelUrl) ? false : "geen profielbundel: draai eerst npm run bouw";

test("taal=studio: elk diagram van een echt project voldoet aan de eisen, byte-gelijk", { skip: zonderBundel }, async () => {
  const views = await (await post("/views", { taal: "studio", model: project })).json();
  assert.ok(views.weergaven.length > 10);
  for (const w of views.weergaven) {
    const invoer = { taal: "studio", model: project, profiel: w.profiel, diagram: w.id };
    const r = await post("/render/svg", invoer);
    const svg = await r.text();
    assert.equal(r.status, 200, `${w.profiel}/${w.naam}: ${svg.slice(0, 200)}`);
    assert.doesNotMatch(/^<svg[^>]*>/.exec(svg)[0], /\b(width|height)="/);
    assert.doesNotMatch(svg, /<(script|style|foreignObject|image)\b|\son[a-z]+=/i);
    assert.doesNotMatch(svg, /NaN/);
    assert.match(svg, /<title /);
    assert.match(svg, /data-tekenaar="vol"/);
    assert.equal(svg, await (await post("/render/svg", invoer)).text());
  }
});

test("taal=studio: alle profielen registreren zonder browser", { skip: zonderBundel }, async () => {
  const { profielIds, descriptorVan } = await import(bundelUrl);
  assert.equal(profielIds.length, 36); // 36 sinds het profiel Paneel (17-12); 35 sinds het profiel Schakeling (09-12); 34 sinds ArchiMate 4 (03-12); 33 sinds de profielen TOGAF en Besluiten (ADR) (03-12); 31 sinds het Cedar-profiel (25-11); 30 sinds het profiel Weergave (21-11); 29 sinds de M3-taal als modelleertaal (20-11); 28 sinds het profiel Transformatie (19-11); 27 sinds het simulatiemodel (16-11); 26 sinds het SHACL-profiel (studio 0.34.0)
  for (const id of profielIds) assert.ok(descriptorVan(id)?.elementTypes?.length, id);
});

test("taal=studio: tekst die op het canvas staat (een weerstand: naam en waarde) houdt de tekstkleur", { skip: zonderBundel }, async () => {
  const symbool = { w: 60, h: 30, paden: [], teksten: [{ x: 30, y: -8, rol: "naam" }, { x: 30, y: 38, rol: "waarde" }] };
  const model = { elements: { r: { id: "r", naam: "R1", elementType: "weerstand", data: { waarde: "10k", symbool } } }, diagrams: { d: { id: "d", naam: "Proef", nodes: [{ elementId: "r", position: { x: 0, y: 0 }, size: { width: 60, height: 30 } }] } } };
  const kleuren = async (theme) => {
    const svg = await (await post("/render/svg", { taal: "studio", profiel: "schakeling05", model, theme })).text();
    return [...svg.matchAll(/<text [^>]*fill="([^"]*)"[^>]*>(?:R1|10k)</g)].map((m) => m[1]);
  };
  const auto = "var(--diagram-canvastekst, var(--diagram-text, #1e293b))";
  assert.deepEqual(await kleuren("auto"), [auto, auto]);
  assert.deepEqual(await kleuren("light"), ["#1e293b", "#1e293b"]);
  assert.deepEqual(await kleuren("dark"), ["#e2e8f0", "#e2e8f0"]);
});

test("taal=studio: V3-opties zijn een 400, v3 kent 'profiel' niet", async () => {
  const a = await post("/render/svg", { taal: "studio", model: project, domein: "x" });
  assert.equal(a.status, 400);
  assert.deepEqual((await a.json()).parameters, ["domein"]);
  assert.equal((await post("/render/svg", { taal: "v3", model, profiel: "x" })).status, 400);
});

// ── V3-export van een Studio-project (07-11) ──────────────────────────────────

test("POST /export/v3: rondreis V3 → Studio-profiel → V3 houdt de entiteiten en hun velden", async () => {
  const { v3NaarProfiel } = await import("./dist/studio-profielen.mjs");
  const profiel = v3NaarProfiel(model);
  const r = await post("/export/v3", { profiel });
  assert.equal(r.status, 200);
  const uit = await r.json();
  const versie = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
  assert.equal(uit.renderVersie, versie);
  const v3 = uit.model.model || uit.model;
  const naam = (m) => (m.entiteiten || []).map((e) => e.typenaam).sort();
  assert.deepEqual(naam(v3), naam(model.model || model));
  assert.ok(Array.isArray(uit.meldingen));
});

test("POST /export/v3: marks als bijlage naast het model, voor de gevraagde lagen", async () => {
  const { v3NaarProfiel } = await import("./dist/studio-profielen.mjs");
  const profiel = v3NaarProfiel(model);
  // Een veld met een uuid (de Studio vult die sinds projectformaat 4 zelf aan).
  const heeftVeld = (c) => c.compartmentType === "velden" && (c.velden || []).some((v) => v.fieldType === "attribuut");
  const el = Object.values(profiel.elements).find((e) => e.elementType === "gegevenselement" && (e.compartimenten || []).some(heeftVeld));
  const veld = el.compartimenten.find(heeftVeld).velden.find((v) => v.fieldType === "attribuut");
  veld.data = { ...(veld.data || {}), uuid: "99999999-9999-4999-8999-999999999999" };
  const doel = { soort: "veld", uuid: veld.data.uuid };
  const marks = {
    lagen: [{ id: "algemeen", naam: "Algemeen", labels: [] }, { id: "ws", naam: "Waterstede", labels: [] }],
    contexten: [],
    marks: [{ laag: "algemeen", soort: "register.zoeksleutel", doel, waarde: true }],
  };
  // Een op ná de snapshot: Waterstede zet de mark uit.
  const ops = [{ store: "marks", op: "patchMarks", args: [{ marks: { zet: [{ id: "ws|register.zoeksleutel|u:" + doel.uuid, laag: "ws", soort: "register.zoeksleutel", doel, waarde: null }], wis: [] } }] }];
  const alleen = await (await post("/export/v3", { profiel, marks, ops, markContext: ["algemeen"] })).json();
  assert.deepEqual(alleen.model.marks, { context: ["algemeen"], marks: [{ doel, soort: "register.zoeksleutel", waarde: true }] });
  // Zonder markContext: alle lagen in volgorde; de mark is uitgezet, dus geen bijlage.
  const alles = await (await post("/export/v3", { profiel, marks, ops })).json();
  assert.equal(alles.model.marks, undefined);
  // Zonder marks verandert er niets.
  assert.equal((await (await post("/export/v3", { profiel })).json()).model.marks, undefined);
});

test("POST /export/v3: ops ná de snapshot worden nagespeeld; een oude overerving-edge geeft erft", async () => {
  const profiel = {
    elements: {
      A: { id: "A", naam: "Aanvraag", elementType: "entiteit", compartimenten: [], data: {} },
      G: { id: "G", naam: "GpkAanvraag", elementType: "entiteit", compartimenten: [], data: { materieel: true } },
    },
    diagrams: { d: { id: "d", naam: "D", nodes: [{ elementId: "A", position: { x: 0, y: 0 } }, { elementId: "G", position: { x: 0, y: 200 } }], edges: [{ id: "gen-G-A", source: "G", target: "A", data: { bron: { isGeneralization: true } } }] } },
    meta: {},
  };
  const ops = [{ volgnummer: 12, store: "model:diagram05", op: "patchElementen", args: [{ zet: { N: { id: "N", naam: "Nieuw", elementType: "entiteit", compartimenten: [], data: {} } }, wis: [] }] }];
  const uit = await (await post("/export/v3", { profiel, ops })).json();
  assert.equal(uit.nagespeeld, 1);
  const v3 = uit.model.model || uit.model;
  const ent = Object.fromEntries((v3.entiteiten || []).map((e) => [e.typenaam, e]));
  assert.ok(ent.Nieuw, "de entiteit uit de op staat erin");
  assert.equal(ent.GpkAanvraag.erft, "Aanvraag", "erft uit de gevouwen overerving");
  assert.ok(!ent.GpkAanvraag.isMaterieel, "subtype zonder eigen tijdlijn");
});

test("POST /export/v3: fouten in de invoer als problem+json", async () => {
  const zonder = await post("/export/v3", {});
  assert.equal(zonder.status, 400);
  const onbekend = await post("/export/v3", { profiel: {}, kleur: "rood" });
  assert.equal(onbekend.status, 400);
  const opsGeenLijst = await post("/export/v3", { profiel: {}, ops: "x" });
  assert.equal(opsGeenLijst.status, 400);
});

// ── Verschil tussen een afgeleid project en MAIN (09-11, branch stap 1) ──────────────────────

test("POST /vergelijk: basis + ops, tak met een eigen op, MAIN anders buiten de map", async () => {
  const el = (id, naam) => ({ id, naam, elementType: "entiteit", compartimenten: [], data: {} });
  const werkbestand = {
    formaat: "studio-project",
    versie: 3,
    structuur: { mappen: { dienst: { id: "dienst", naam: "Dienst", ouderId: null }, cm: { id: "cm", naam: "CM", ouderId: null } }, plaatsing: { "el::diagram05::A": "dienst", "el::diagram05::B": "cm" } },
    profielen: { diagram05: { diagramTypeId: "diagram05", elements: { A: el("A", "Aanvraag"), B: el("B", "Persoon") }, diagrams: {}, meta: {} } },
  };
  const op = (volgnummer, zet) => ({ volgnummer, store: "model:diagram05", op: "patchElementen", args: [{ zet, wis: [] }] });
  const basis = { profiel: werkbestand, ops: [op(5, { A: el("A", "Aanvraag GPK") })] }; // staart t/m het basisvolgnummer
  const tak = { profiel: werkbestand, ops: [op(5, { A: el("A", "Aanvraag GPK") }), op(6, { C: el("C", "Bijlage") })] };
  const main = { profiel: werkbestand, ops: [op(5, { A: el("A", "Aanvraag GPK") }), op(6, { B: el("B", "Natuurlijk persoon") })] };
  const r = await post("/vergelijk", { basis, tak, main, mapId: "dienst" });
  assert.equal(r.status, 200);
  const uit = await r.json();
  const per = Object.fromEntries(uit.verschillen.map((v) => [v.id, v]));
  assert.equal(per.C.status, "nieuw");
  assert.equal(per.C.inScope, false, "C heeft (nog) geen plaatsing");
  assert.equal(per.B.status, "main");
  assert.equal(per.A, undefined, "de staart-op van de basis telt niet als verschil");
  assert.deepEqual(uit.telling, { nieuw: 1, gewijzigd: 0, weg: 0, conflict: 0, main: 1 });
  assert.deepEqual(uit.meldingen, []);
});

test("POST /vergelijk: fouten in de invoer als problem+json", async () => {
  assert.equal((await post("/vergelijk", {})).status, 400);
  const p = { profiel: {} };
  assert.equal((await post("/vergelijk", { basis: p, tak: p, main: p, kleur: "rood" })).status, 400);
  assert.equal((await post("/vergelijk", { basis: p, tak: { profiel: {}, ops: "x" }, main: p })).status, 400);
});

// ── Branch terugmergen, stap 1 (14-11) ───────────────────────────────────────────────────────

test("POST /samenvoegen: de branch gaat naar MAIN, de branch haalt MAIN op, de basis is de uitkomst", async () => {
  const el = (id, naam) => ({ id, naam, elementType: "entiteit", compartimenten: [], data: {} });
  const werkbestand = {
    formaat: "studio-project",
    versie: 3,
    structuur: { mappen: { dienst: { id: "dienst", naam: "Dienst", ouderId: null } }, plaatsing: { "el::diagram05::D": "dienst", "el::diagram05::G": "dienst" } },
    profielen: { diagram05: { diagramTypeId: "diagram05", elements: { D: el("D", "D"), G: el("G", "G") }, diagrams: {}, meta: {} } },
  };
  const op = (volgnummer, zet, wis = []) => ({ volgnummer, store: "model:diagram05", op: "patchElementen", args: [{ zet, wis }] });
  const plaats = (volgnummer, sleutel) => ({ volgnummer, store: "structuur", op: "patchStructuur", args: [{ zetPlaatsing: { [sleutel]: "dienst" } }] });
  const basis = { profiel: werkbestand, ops: [] };
  const tak = { profiel: werkbestand, ops: [op(1, { D: el("D", "D'") }), op(2, { H: el("H", "Nieuw") }), plaats(3, "el::diagram05::H")] };
  const main = { profiel: werkbestand, ops: [op(1, { G: el("G", "G'") })] };
  const r = await post("/samenvoegen", { basis, tak, main, mapId: "dienst" });
  assert.equal(r.status, 200);
  const uit = await r.json();
  assert.deepEqual(uit.conflicten, []);
  assert.deepEqual(uit.buitenMap, []);
  const zetMain = uit.opsMain.filter((o) => o.op === "patchElementen").flatMap((o) => Object.keys(o.args[0].zet)).sort();
  assert.deepEqual(zetMain, ["D", "H"], "naar MAIN: D' en H");
  const zetTak = uit.opsTak.filter((o) => o.op === "patchElementen").flatMap((o) => Object.keys(o.args[0].zet));
  assert.deepEqual(zetTak, ["G"], "naar de branch: G' van MAIN");
  assert.equal(uit.basis.profielen.diagram05.elements.D.naam, "D'");
  assert.equal(uit.basis.profielen.diagram05.elements.G.naam, "G'");
  assert.equal(uit.basis.structuur.plaatsing["el::diagram05::H"], "dienst");
});

test("POST /samenvoegen: een conflict geeft geen ops", async () => {
  const el = (id, naam) => ({ id, naam, elementType: "entiteit", compartimenten: [], data: {} });
  const werkbestand = { formaat: "studio-project", versie: 3, structuur: { mappen: {}, plaatsing: {} }, profielen: { diagram05: { diagramTypeId: "diagram05", elements: { E: el("E", "E") }, diagrams: {}, meta: {} } } };
  const op = (zet) => ({ volgnummer: 1, store: "model:diagram05", op: "patchElementen", args: [{ zet, wis: [] }] });
  const r = await post("/samenvoegen", { basis: { profiel: werkbestand }, tak: { profiel: werkbestand, ops: [op({ E: el("E", "E'") })] }, main: { profiel: werkbestand, ops: [op({ E: el("E", "E(b)") })] } });
  const uit = await r.json();
  assert.deepEqual(uit.conflicten, [{ soort: "element", profielId: "diagram05", id: "E", velden: ["naam"] }]);
  assert.deepEqual(uit.opsMain, []);
  assert.deepEqual(uit.opsTak, []);
  assert.equal(uit.basis, null);
});

// ── Branch terugmergen, stap 2: keuze per eenheid (14-11) ────────────────────────────────────

test("POST /samenvoegen met keuze: conflict beslist, niet gekozen blijft in de branch, samenhang bewaakt", async () => {
  const el = (id, naam, extra = {}) => ({ id, naam, elementType: "entiteit", compartimenten: [], data: {}, ...extra });
  const werkbestand = { formaat: "studio-project", versie: 3, structuur: { mappen: {}, plaatsing: {} }, profielen: { diagram05: { diagramTypeId: "diagram05", elements: { E: el("E", "E"), F: el("F", "F") }, diagrams: {}, meta: {} } } };
  const op = (volgnummer, zet) => ({ volgnummer, store: "model:diagram05", op: "patchElementen", args: [{ zet, wis: [] }] });
  const basis = { profiel: werkbestand };
  const tak = { profiel: werkbestand, ops: [op(1, { E: el("E", "E'") }), op(2, { F: el("F", "F'") })] };
  const main = { profiel: werkbestand, ops: [op(1, { E: el("E", "E(b)") })] };

  // E (conflict) naar de branch, F niet: MAIN krijgt E', de branch houdt F'.
  let r = await post("/samenvoegen", { basis, tak, main, keuze: { "element:diagram05:E": true, "element:diagram05:F": false } });
  assert.equal(r.status, 200);
  let uit = await r.json();
  assert.deepEqual(uit.conflicten, []);
  assert.deepEqual(uit.opgelost, [{ soort: "element", profielId: "diagram05", id: "E", velden: ["naam"], gekozen: "tak" }]);
  assert.equal(uit.basis.profielen.diagram05.elements.E.naam, "E'");
  assert.equal(uit.basis.profielen.diagram05.elements.F.naam, "F");
  assert.deepEqual(uit.opsTak, [], "de branch had E' al en houdt F'");

  // Een relatie kiezen zonder haar bron: samenhang, geen ops.
  const tak2 = { profiel: werkbestand, ops: [op(1, { H: el("H", "H") }), op(2, { R: el("R", "R", { source: "H", target: "E" }) })] };
  r = await post("/samenvoegen", { basis, tak: tak2, main: { profiel: werkbestand }, keuze: { "element:diagram05:H": false } });
  uit = await r.json();
  assert.deepEqual(uit.samenhang, [{ kant: "main", fout: "element diagram05/R: source H ontbreekt" }]);
  assert.deepEqual(uit.opsMain, []);

  // Terugzetten: F in de branch terug naar MAIN; MAIN verandert niet.
  r = await post("/samenvoegen", { basis, tak, main, keuze: { "element:diagram05:E": false, "element:diagram05:F": "terug" } });
  uit = await r.json();
  assert.equal(r.status, 200);
  assert.ok(!uit.opsMain.some((o) => o.op === "patchElementen" && "F" in o.args[0].zet), "F gaat niet naar MAIN");
  const zetTak = uit.opsTak.filter((o) => o.op === "patchElementen").map((o) => o.args[0].zet.F).filter(Boolean);
  assert.deepEqual(zetTak.map((f) => f.naam), ["F"], "de branch krijgt F van MAIN terug");

  // Een ongeldige keuze is een 400.
  assert.equal((await post("/samenvoegen", { basis, tak, main, keuze: { x: "ja" } })).status, 400);
  assert.equal((await post("/vergelijk", { basis, tak, main, keuze: {} })).status, 400, "/vergelijk kent geen keuze");
});

// ── Eén profiel nagespeeld (10-11, laag 2 van de werkplaats) ─────────────────────────────────

test("POST /materialiseer: blob-deel + alleen de ops op het eigen profiel", async () => {
  const el = (id, naam) => ({ id, naam, elementType: "entiteit", compartimenten: [], data: {} });
  const profiel = { diagramTypeId: "diagram05", elements: { A: el("A", "Aanvraag") }, diagrams: {}, meta: {} };
  const ops = [
    { volgnummer: 7, store: "model:diagram05", op: "patchElementen", args: [{ zet: { B: el("B", "Bijlage") }, wis: ["A"] }] },
    { volgnummer: 8, store: "structuur", op: "nieuweMap", args: ["X", null, "mx"] },
  ];
  const r = await post("/materialiseer", { profielId: "diagram05", profiel, ops });
  assert.equal(r.status, 200);
  const uit = await r.json();
  assert.deepEqual(Object.keys(uit.profiel.elements), ["B"]);
  assert.equal(uit.nagespeeld, 1);
  assert.equal(uit.overgeslagen, 1);
  assert.deepEqual(uit.meldingen, []);
  assert.ok(uit.renderVersie);
});

test("POST /materialiseer: fouten in de invoer als problem+json", async () => {
  assert.equal((await post("/materialiseer", {})).status, 400);
  assert.equal((await post("/materialiseer", { profielId: "x", ops: "y" })).status, 400);
  assert.equal((await post("/materialiseer", { profielId: "x", kleur: "rood" })).status, 400);
});
