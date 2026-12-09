/**
 * Tests voor de tekenaar (plan 2026-11-04 Eén tekenaar, stap 2).
 * Golden file bijwerken: UPDATE_GOLDEN=1 node --import ./test/register-aliases.mjs --test src/diagramcore/tekenaar/tekenaar.test.js
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { tekenDiagram, diagramSvg, naarSvg, vormVoor, vakOmvang } from "./index.js";
import { BASIS_SHAPETYPES } from "./basisVormen.js";
import { tekenbareVorm, valideerVormBoom, valideerVak, losStijlOp } from "../types/shapeType.js";
import { planInhoud, tekenInhoud } from "./inhoud.js";
import { tekstBreedte } from "../../diagramsvg/tekstmaat.js";

const hier = (p) => fileURLToPath(new URL(p, import.meta.url));

const descriptor = {
  id: "proef",
  elementTypes: [
    { id: "klasse", label: "Klasse", shape: "class-box", stereotype: "«klasse»", compartments: [{ id: "attributen" }], hooks: { inhoudsregels: (el) => (el.data?.reqId ? [{ delen: [{ tekst: el.data.reqId, soort: "id", veld: "reqId" }, { tekst: el.data.status || "", soort: "status" }] }] : []) } },
    { id: "notitie", label: "Notitie", shape: "note", beschrijving: false },
    { id: "kader", label: "Kader", shape: "boundary", achtergrond: true, containerVoor: "bevat", minBreedte: 240, minHoogte: 160 },
    { id: "usecase", label: "Use case", shape: "ellips" },
    { id: "actor", label: "Actor", shape: "actor" },
    { id: "event", label: "Event", shape: "bpmn-event", naamLabel: "buiten", minBreedte: 36, minHoogte: 36 },
    { id: "associatie", label: "Associatie", isConnector: true, bron: { elementTypes: ["klasse", "usecase", "actor"] }, doel: { elementTypes: ["klasse", "usecase", "actor"] }, edgePresentatie: { lijn: "solid", markerEnd: "pijl-open", vorm: "recht" }, hooks: { edgeLabels: (c) => ({ kaal: [{ zijde: "bron", delen: [{ tekst: c.data?.bronKard || "", soort: "kardinaliteit" }] }, { zijde: "doel", delen: [{ tekst: c.data?.doelKard || "", soort: "kardinaliteit" }] }] }) } },
    { id: "generalisatie", label: "Generalisatie", isConnector: true, bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] }, edgePresentatie: { lijn: "solid", markerEnd: "driehoek", vorm: "hoekig", kleur: "#475569" } },
    { id: "bevat", label: "Bevat", isConnector: true, bron: { elementTypes: ["kader"] }, doel: { elementTypes: ["klasse"] }, edgePresentatie: { lijn: "dash-4-3", verbergBijNesting: true } },
    { id: "afhankelijkheid", label: "Afhankelijkheid", isConnector: true, bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse", "notitie"] }, edgePresentatie: { lijn: "dash-6-3", markerEnd: "pijl-open", markerStart: "ruit" } },
  ],
  fieldTypes: [{ id: "attribuut", viewer: "naam-type" }],
  compartmentTypes: [{ id: "attributen", label: "attributen" }],
};

const elements = {
  k1: { id: "k1", naam: "Klant", elementType: "klasse", data: { reqId: "R-1", status: "open" }, compartimenten: [{ compartmentType: "attributen", velden: [{ naam: "naam", fieldType: "attribuut", data: { typeLabel: "string", verplicht: true } }, { naam: "email", fieldType: "attribuut", data: { typeLabel: "string" } }] }] },
  k2: { id: "k2", naam: "Persoon met een behoorlijk lange naam", elementType: "klasse", data: { abstract: true, kleur: "#bfdbfe" }, compartimenten: [] },
  k3: { id: "k3", naam: "Lid", elementType: "klasse", data: {}, compartimenten: [] },
  n1: { id: "n1", naam: "", elementType: "notitie", data: { tekst: "Een notitie met wat tekst die over meerdere regels mag lopen." } },
  kd: { id: "kd", naam: "Systeem", elementType: "kader", data: { kleur: "#0ea5e9" } },
  u1: { id: "u1", naam: "Bestellen", elementType: "usecase", data: {} },
  a1: { id: "a1", naam: "Koper", elementType: "actor", data: {} },
  e1: { id: "e1", naam: "Bericht ontvangen", elementType: "event", data: {} },
  c1: { id: "c1", naam: "heeft", elementType: "associatie", source: "k1", target: "k2", data: { bronKard: "1", doelKard: "0..*" } },
  c2: { id: "c2", naam: "", elementType: "generalisatie", source: "k3", target: "k2", data: {} },
  c3: { id: "c3", naam: "", elementType: "bevat", source: "kd", target: "k3", data: {} },
  c4: { id: "c4", naam: "ziet", elementType: "afhankelijkheid", source: "k1", target: "n1", data: { knikken: [{ x: 60, y: 300 }] } },
  c5: { id: "c5", naam: "zelf", elementType: "associatie", source: "k1", target: "k1", data: {} },
  c6: { id: "c6", naam: "", elementType: "associatie", source: "a1", target: "u1", data: {} },
  c7: { id: "c7", naam: "verborgen", elementType: "associatie", source: "k2", target: "k3", data: {} },
};

const diagram = {
  id: "d1",
  naam: "Proef",
  nodes: [
    { elementId: "kd", position: { x: 300, y: 0 }, size: { width: 300, height: 220 } },
    { elementId: "k3", position: { x: 340, y: 60 } },
    { elementId: "k1", position: { x: 0, y: 0 } },
    { elementId: "k2", position: { x: 0, y: 160 }, size: { width: 200, height: 80 } },
    { elementId: "n1", position: { x: 0, y: 340 }, size: { width: 160, height: 80 } },
    { elementId: "u1", position: { x: 700, y: 40 } },
    { elementId: "a1", position: { x: 560, y: 320 } },
    { elementId: "e1", position: { x: 720, y: 320 } },
  ],
  verborgenConnectoren: ["c7"],
};

const invoer = { diagram, elements, descriptor, idPrefix: "p", controleer: true };

test("tekent een diagram volgens het vormcontract, met terugval voor vormen zonder ShapeType", () => {
  const { boom, viewBox, terugval } = tekenDiagram(invoer);
  assert.equal(boom.tag, "svg");
  assert.ok(viewBox.w > 700 && viewBox.h > 300);
  assert.deepEqual(terugval, ["actor", "bpmn-event", "ellips"]);
});

test("een lang veldtype in een smal vak schuift niet over de naam: afgekapt op …, voluit in de hint", () => {
  const element = {
    id: "ctd",
    naam: "ContentTypeDefinition",
    compartimenten: [{ compartmentType: "attributen", velden: [{ naam: "flags", data: { typeLabel: "editable | ingestable | overview | viewable" } }, { naam: "name", data: { typeLabel: "string" } }] }],
  };
  const plan = planInhoud({ element, elementType: null, breedte: 160 });
  const g = tekenInhoud({ x: 0, y: 0, w: 160, h: plan.h }, plan, { inkt: "#000", gedempt: "#666", rand: "#999" });
  const teksten = [];
  const titels = [];
  const tekstVan = (k) => (k.kinderen || []).filter((c) => typeof c === "string").join("");
  const loop = (k) => {
    if (k?.tag === "text") teksten.push(k);
    if (k?.tag === "title") titels.push(tekstVan(k));
    for (const c of k?.kinderen || []) if (typeof c === "object") loop(c);
  };
  loop(g);
  const type = teksten.find((t) => t.attrs["text-anchor"] === "end" && tekstVan(t).startsWith("editable"));
  assert.ok(type, "het type staat er (afgekapt)");
  assert.match(tekstVan(type), /…$/);
  const naamEind = 10 + tekstBreedte("flags", 11);
  assert.ok(150 - tekstBreedte(tekstVan(type), 10) >= naamEind + 12, "het type begint na de naam");
  assert.ok(titels.includes("editable | ingestable | overview | viewable"), "hint met het volledige type");
  assert.ok(teksten.some((t) => tekstVan(t) === "string"), "een kort type blijft heel");
});

test("is deterministisch", () => {
  assert.equal(diagramSvg(invoer), diagramSvg(invoer));
});

test("inhoud is van de motor: velden, naam en inhoudsregels dragen de sleutels voor inline bewerken", () => {
  const svg = diagramSvg(invoer);
  assert.match(svg, /data-dc-veld="attributen:0"/);
  assert.match(svg, /data-dc-veld="reqId"/);
  assert.match(svg, /data-dc-naam=""[^>]*>Klant</);
  assert.match(svg, /«klasse»/);
  assert.match(svg, /font-weight="700"[^>]*>naam</, "verplicht veld is vet");
  assert.match(svg, /text-anchor="end"[^>]*>string</, "type rechts");
  // Abstracte klasse: naam cursief, eigen kleur letterlijk, tekst op contrast.
  assert.match(svg, /fill="#bfdbfe"/);
  assert.match(svg, /font-style="italic" fill="#0f172a" data-dc-naam=""/);
});

test("lijnen: markers in defs, verborgen en genest-verborgen lijnen weg, knikken, zelf-lus, labels", () => {
  const svg = diagramSvg(invoer);
  assert.match(svg, /<marker id="p-pijl-open-[a-z0-9]+" /);
  assert.match(svg, /<marker id="p-driehoek-[a-z0-9]+" /);
  assert.match(svg, /<marker id="p-pijl-open-[a-z0-9]+" markerWidth="12" markerHeight="10" refX="9" refY="5" orient="auto" markerUnits="strokeWidth"/, "maten en eenheden als het canvas");
  assert.match(svg, /data-connector-id="c4"[^>]*marker-end="url\(#p-pijl-open-[a-z0-9]+\)"[^>]*\/><polygon points="[^"]+" fill="[^"]+" stroke=/, "de ruit als polygon op het begin van de lijn, zoals het canvas");
  assert.doesNotMatch(svg, /data-connector-id="c7"/, "verborgen connector");
  assert.doesNotMatch(svg, /data-connector-id="c3"/, "lid ín zijn kader: lidmaatschapslijn weg");
  assert.match(svg, /data-connector-id="c4" d="M [\d.-]+ [\d.-]+ L 60 300 L /, "knik");
  assert.match(svg, /data-connector-id="c5" d="M [\d.-]+ [\d.-]+ L [\d.-]+ [\d.-]+ L [\d.-]+ [\d.-]+ L [\d.-]+ [\d.-]+ L /, "zelf-lus als hoekig oortje boven → rechts (ConnectorEdge.lusPad)");
  assert.match(svg, />0\.\.\*</, "kardinaliteit bij het doel");
  assert.match(svg, /data-dc-veld="connector:c1:naam"[^>]*>heeft</);
  assert.match(svg, /data-connector-id="c2" d="M[\d.-]+ [\d.-]+L[^"]*Q[^"]*"/, "hoekig = React Flow smoothstep met ronde hoeken, zoals het canvas");
  assert.match(svg, /<rect [^>]*rx="4" fill="var\(--diagram-surface, #ffffff\)" fill-opacity="0.9"[^>]*\/><text [^>]*data-dc-veld="connector:c1:naam"/, "label als chip");
});

test("buitenlabel onder een vorm zonder inhoudsvak; kader met eigen kleur; thema-tokens voor de rest", () => {
  const svg = diagramSvg(invoer);
  assert.match(svg, /class="dc-buitenlabel"[^>]*>Bericht ontvangen</);
  assert.match(svg, /stroke="#0ea5e9"/, "kaderrand in de elementkleur");
  assert.match(svg, /var\(--diagram-surface, #ffffff\)/);
  assert.match(svg, /var\(--diagram-border, #64748b\)/);
  const licht = diagramSvg({ ...invoer, thema: "light" });
  assert.doesNotMatch(licht, /var\(--diagram/);
});

test("een lijn aan de onderkant van een vorm met buitenlabel stopt onder het label (Mark 06-12)", () => {
  const d = {
    id: "lb",
    elementTypes: [
      { id: "klasse", label: "Klasse", shape: "class-box", randAanhechting: "zwevend" },
      { id: "event", label: "Event", shape: "bpmn-event", naamLabel: "buiten", minBreedte: 36, minHoogte: 36, randAanhechting: "zwevend" },
      { id: "lijn", label: "Lijn", isConnector: true, bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["event"] }, edgePresentatie: { lijn: "solid", vorm: "hoekig" } },
    ],
    fieldTypes: [],
    compartmentTypes: [],
  };
  const els = {
    k: { id: "k", naam: "Onder", elementType: "klasse", data: {}, compartimenten: [] },
    e: { id: "e", naam: "Start", elementType: "event", data: {} },
    l: { id: "l", naam: "", elementType: "lijn", source: "k", target: "e", data: {} },
  };
  const dia = { id: "d", naam: "d", nodes: [{ elementId: "e", position: { x: 100, y: 0 }, size: { width: 36, height: 36 } }, { elementId: "k", position: { x: 0, y: 200 }, size: { width: 300, height: 60 } }] };
  const svg = diagramSvg({ diagram: dia, elements: els, descriptor: d, idPrefix: "lb" });
  // Recht omhoog op het midden van het event (x = 118), en eindigend onder de naam (36 + 3 + 14).
  const pad = /data-connector-id="l" d="([^"]+)"/.exec(svg)?.[1] || "";
  assert.match(pad, /^M118 200.*L118 53$/);
  assert.deepEqual([...new Set([...pad.matchAll(/[ML]\s?([\d.]+)/g)].map((m) => m[1]))], ["118"], "één rechte verticale lijn");
});

test("Orthogonal Square: een zelf-lus met knikken blijft haaks (Mark 06-12, het oortje)", () => {
  const d = {
    id: "os",
    elementTypes: [
      { id: "klasse", label: "Klasse", shape: "class-box" },
      { id: "lijn", label: "Lijn", isConnector: true, bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] }, edgePresentatie: { lijn: "solid" } },
    ],
    fieldTypes: [],
    compartmentTypes: [],
  };
  const els = {
    k: { id: "k", naam: "Eenheid", elementType: "klasse", data: {}, compartimenten: [] },
    l: { id: "l", naam: "", elementType: "lijn", source: "k", target: "k", data: {} },
  };
  // Marks plaatje b: het laatste stuk liep schuin naar de hoek van de klasse.
  const dia = {
    id: "d", naam: "d",
    nodes: [{ elementId: "k", position: { x: 50, y: 210 }, size: { width: 400, height: 600 } }],
    lijnen: { l: { vorm: "hoekig", knikken: [{ x: 255, y: 58 }, { x: 585, y: 58 }, { x: 585, y: 268 }] } },
  };
  const svg = diagramSvg({ diagram: dia, elements: els, descriptor: d, idPrefix: "os" });
  const pad = /data-connector-id="l" d="([^"]+)"/.exec(svg)?.[1] || "";
  assert.match(pad, /^M ?255 210/);
  assert.match(pad, /L ?450 268$/, "het laatste stuk komt horizontaal binnen op de rechterkant");
  const pts = [...pad.matchAll(/[ML]\s?([\d.]+)[ ,]([\d.]+)/g)].map((m) => ({ x: +m[1], y: +m[2] }));
  for (let i = 1; i < pts.length; i += 1) assert.ok(pts[i].x === pts[i - 1].x || pts[i].y === pts[i - 1].y, `stuk ${i} is haaks`);
});

test("golden: klein proefdiagram", () => {
  const svg = diagramSvg(invoer);
  const pad = hier("./fixtures/proef.svg");
  if (process.env.UPDATE_GOLDEN || !fs.existsSync(pad)) {
    fs.mkdirSync(hier("./fixtures"), { recursive: true });
    fs.writeFileSync(pad, svg);
  }
  assert.equal(svg, fs.readFileSync(pad, "utf8"));
});

test("detail schets geeft de lichte stand; een leeg diagram geeft niets", () => {
  const schets = diagramSvg({ ...invoer, detail: "schets" });
  assert.match(schets, /^<svg /);
  assert.doesNotMatch(schets, /data-tekenaar/);
  assert.equal(diagramSvg({ ...invoer, diagram: { id: "x", nodes: [] } }), "");
  assert.match(diagramSvg(invoer), /data-tekenaar="vol"/);
});

test("alle basis-ShapeTypes zijn tekenbaar en geven geldige VormBomen", () => {
  const element = { id: "e", naam: "Proef", elementType: "x", data: { tekst: "t", specificatie: "a > b" }, compartimenten: [{ compartmentType: "c", velden: [{ naam: "v", data: {} }] }] };
  for (const st of BASIS_SHAPETYPES) {
    assert.ok(tekenbareVorm(st.id), st.id);
    const { shapeType, renderer, terugval } = vormVoor(st.id);
    assert.equal(terugval, false, st.id);
    const ctx = { element, elementType: {}, shapeType, parameters: shapeType.parameters || {}, maat: { w: 200, h: 90 }, stijl: losStijlOp(element, {}), node: null, diagram: {}, thema: { surface: "#fff", border: "#000", text: "#000", muted: "#666", accent: "#00f", vulling: "#fff", rand: "#000", inkt: "#000", gedempt: "#666" }, idPrefix: "q" };
    assert.deepEqual(valideerVormBoom(renderer.omtrek(ctx), { idPrefix: "q" }), [], st.id);
    const vak = renderer.inhoudsvak(ctx);
    if (vak) assert.deepEqual(valideerVak(vak), [], st.id);
    if (renderer.ornament) assert.deepEqual(valideerVormBoom(renderer.ornament(ctx), { idPrefix: "q" }), [], st.id);
    if (renderer.rand) {
      const p = renderer.rand(ctx, 0);
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), st.id);
    }
  }
});

test("planInhoud meet natuurlijke breedte en hoogte; naam breekt af binnen een smal vak", () => {
  const el = { naam: "Een behoorlijk lange elementnaam", data: {}, compartimenten: [] };
  const breed = planInhoud({ element: el, elementType: { stereotype: "«t»" }, breedte: Infinity });
  const smal = planInhoud({ element: el, elementType: { stereotype: "«t»" }, breedte: 120 });
  assert.ok(breed.minW > 120);
  assert.ok(smal.h > breed.h);
  assert.equal(breed.blokken.find((b) => b.soort === "naam").regels.length, 1);
});

test("naarSvg escapet tekst en schrijft attributen in volgorde", () => {
  assert.equal(naarSvg({ tag: "text", attrs: { x: 1.26, y: 2 }, kinderen: ["a < b"] }), '<text x="1.3" y="2">a &lt; b</text>');
});

test("vakOmvang: een gedraaid inhoudsvak telt na het draaien om zijn midden (pool: de staande band)", () => {
  assert.deepEqual(vakOmvang({ x: -67, y: 0, w: 148, h: 30 }), { x0: -67, y0: 0, x1: 81, y1: 30 });
  // Pool van 320 x 160 met een band van 30: het vak ligt ervoor (x -65), gedraaid valt het op de band.
  const o = vakOmvang({ x: 15 - 80, y: 80 - 15, w: 160, h: 30, rotatie: -90 });
  assert.deepEqual([o.x0, o.y0, o.x1, o.y1].map((v) => Math.round(v * 1000) / 1000 + 0), [0, 0, 30, 160]);
});

test("een deel in de buik van het geheel: de tekenaar zet ctx.delenBinnen voor een renderer met leestDelen (06-12)", async () => {
  // Het profiel zelf laadt JSX (iconen); voor de tekenaar volstaan de typen en de vormen.
  await import("../../diagramprofielen/archimate/vormen.js");
  const { elementTypeVan, relatieTypen } = await import("../../diagramprofielen/archimate/typen.js");
  const { ELEMENTEN } = await import("../../diagramprofielen/archimate/elementen.js");
  const component = elementTypeVan(ELEMENTEN.find((r) => r[0] === "app-component"));
  assert.equal(component.sleeptInhoudMee, true, "wat erbinnen ligt schuift mee (gebaar, geen lidmaatschap)");
  assert.equal(component.containerVoor, undefined, "een component is geen container");
  const archimateDiagramType = { id: "archimate", elementTypes: [component, ...relatieTypen().map((r) => ({ ...r, bron: { elementTypes: ["app-component"] }, doel: { elementTypes: ["app-component"] } }))] };
  const elements = {
    app: { id: "app", naam: "Organisatie", elementType: "app-component", data: {}, compartimenten: [] },
    deel: { id: "deel", naam: "Medewerkers", elementType: "app-component", data: {}, compartimenten: [] },
    los: { id: "los", naam: "Los", elementType: "app-component", data: {}, compartimenten: [] },
    c1: { id: "c1", elementType: "compositie", source: "app", target: "deel", data: {} },
    c2: { id: "c2", elementType: "compositie", source: "los", target: "deel", data: {} },
  };
  const diagram = {
    id: "d",
    nodes: [
      { elementId: "app", position: { x: 0, y: 0 }, size: { width: 400, height: 240 } },
      { elementId: "deel", position: { x: 40, y: 80 }, size: { width: 160, height: 60 } },
      { elementId: "los", position: { x: 600, y: 0 }, size: { width: 200, height: 80 } },
    ],
  };
  const svg = diagramSvg({ diagram, elements, descriptor: archimateDiagramType, thema: "light" });
  const y = (naam) => Number(new RegExp(`<text[^>]* y="([0-9.]+)"[^>]*>(?:<tspan[^>]*>)?${naam}`).exec(svg)?.[1]);
  // Het geheel: naam in de kopstrook (y < 26); het losse element: in het midden (y rond 40).
  assert.ok(y("Organisatie") < 26, `Organisatie bovenaan (${y("Organisatie")})`);
  assert.ok(y("Los") > 30, `Los in het midden (${y("Los")})`);
});

test("Orthogonal Rounded in de tekenaar: dezelfde route als Square, met een boogje in elke hoek", () => {
  const d = {
    id: "t", label: "t",
    elementTypes: [
      { id: "klasse", label: "Klasse", shape: "class-box" },
      { id: "lijn", label: "Lijn", isConnector: true, bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] }, edgePresentatie: { lijn: "solid", vorm: "hoekig" } },
    ],
  };
  const els = {
    a: { id: "a", naam: "A", elementType: "klasse", data: {}, compartimenten: [] },
    b: { id: "b", naam: "B", elementType: "klasse", data: {}, compartimenten: [] },
    l: { id: "l", naam: "", elementType: "lijn", source: "a", target: "b", data: {} },
  };
  const nodes = [
    { elementId: "a", position: { x: 0, y: 0 }, size: { width: 100, height: 60 } },
    { elementId: "b", position: { x: 300, y: 300 }, size: { width: 100, height: 60 } },
  ];
  const knikken = [{ x: 50, y: 150 }, { x: 350, y: 150 }];
  const pad = (lijn) => /data-connector-id="l" d="([^"]+)"/.exec(diagramSvg({ diagram: { id: "d", naam: "d", nodes, lijnen: { l: lijn } }, elements: els, descriptor: d, idPrefix: "or" }))?.[1] || "";
  const scherp = pad({ vorm: "hoekig", knikken });
  const rond = pad({ vorm: "hoekig", hoeken: "rond", knikken });
  assert.doesNotMatch(scherp, /Q/);
  assert.equal((rond.match(/Q/g) || []).length, 2, "twee hoeken, twee boogjes");
  assert.match(rond, /Q ?50 150 60 150/, "de boog draait om de knik");
  const uiteinden = (p) => [/^M ?([\d.]+ [\d.]+)/.exec(p)?.[1], /L ?([\d.]+ [\d.]+)$/.exec(p)?.[1]];
  assert.deepEqual(uiteinden(rond), uiteinden(scherp), "begin en eind gelijk");
  // Zonder knikken (Auto Routing): een ruimere boog dan de 4 px van hoekig.
  assert.notEqual(pad({ vorm: "hoekig", hoeken: "rond" }), pad({ vorm: "hoekig" }));
  // Bij een andere vorm doet `hoeken` niets.
  assert.equal(pad({ vorm: "recht", hoeken: "rond" }), pad({ vorm: "recht" }));
});

test("buitenlabel van een randelement staat aan de buitenkant van de gastheer (boven, links, rechts, onder)", () => {
  const d = {
    id: "rand",
    elementTypes: [
      { id: "taak", label: "Taak", shape: "class-box" },
      { id: "timer", label: "Timer", shape: "anker", naamLabel: "buiten", resizebaar: false, randElement: { op: ["taak"] } },
    ],
  };
  const el = (id, naam) => ({ id, naam, elementType: "timer", data: { randVan: "t" }, compartimenten: [] });
  const els = { t: { id: "t", naam: "Vastleggen", elementType: "taak", data: {}, compartimenten: [] }, b: el("b", "Boven"), o: el("o", "Onder"), l: el("l", "Links"), r: el("r", "Rechts") };
  const dg = {
    id: "d", naam: "d", diagramType: "rand", edges: [],
    nodes: [
      { elementId: "t", position: { x: 200, y: 200 }, size: { width: 200, height: 100 } },
      { elementId: "b", position: { x: 90, y: -7 } },
      { elementId: "o", position: { x: 90, y: 93 } },
      { elementId: "l", position: { x: -7, y: 43 } },
      { elementId: "r", position: { x: 193, y: 43 } },
    ],
  };
  const svg = diagramSvg({ diagram: dg, elements: els, descriptor: d, idPrefix: "r", controleer: true });
  const attr = (naam, a) => Number(new RegExp(`class="dc-buitenlabel"[^>]*? ${a}="([0-9.-]+)"[^>]*>${naam}<`).exec(svg)?.[1]);
  const anker = (naam) => new RegExp(`class="dc-buitenlabel"[^>]*text-anchor="([a-z]+)"[^>]*>${naam}<`).exec(svg)?.[1];
  assert.ok(attr("Boven", "y") < 0, "boven de timer, dus boven de taak");
  assert.ok(attr("Onder", "y") > 14, "onder de timer");
  assert.equal(anker("Links"), "end");
  assert.ok(attr("Links", "x") < 0);
  assert.equal(anker("Rechts"), "start");
  assert.ok(attr("Rechts", "x") > 14);
});
