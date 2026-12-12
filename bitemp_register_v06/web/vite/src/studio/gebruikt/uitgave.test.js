// Fase 4 van Gebruikte projecten (plan §16): de index van een uitgave, laden op verzoek, het
// verschil tussen twee versies en de nieuwere versie.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { standUitWerkbestand, uitgaveIndex, standUitIndex, indexAlsLijst, metElementen, nogOpTeHalen, indexVerschil, nieuwsteVersie, nieuwereVersie, regelVoorVersie, verwijzingenNaar, INDEX_FORMAAT } from "./gebruiktProject.js";
import { useGebruikteProjecten, laadGepind, vraagElementen, synchroniseerGebruikt, standVanGebruikt, laadVolledig } from "./gebruikteProjectenStore.js";

const werkbestand = {
  formaat: "studio-project",
  versie: 4,
  project: { id: "bib", naam: "Bibliotheek" },
  structuur: { mappen: { m1: { id: "m1", naam: "Timers", ouderId: null, volgorde: 1 } }, plaatsing: { "el::schakeling05::def_555": "m1", "schakeling05::d1": "m1" } },
  profielen: {
    schakeling05: {
      elements: {
        def_555: { id: "def_555", naam: "NE555", elementType: "onderdeeldefinitie", data: { versie: "2", groot: "x".repeat(50) } },
        def_741: { id: "def_741", naam: "uA741", elementType: "onderdeeldefinitie", data: {} },
        r1: { id: "r1", elementType: "draad", source: "def_555", target: "def_741" },
      },
      diagrams: { d1: { id: "d1", naam: "Binnenkant", nodes: [] } },
    },
  },
};
const index = uitgaveIndex(standUitWerkbestand(werkbestand), { lijn: "bib", versie: "1.0.0", indexFields: (pid, type) => (type === "onderdeeldefinitie" ? ["versie"] : []) });

test("de index van een uitgave: formaat, mappen, elementen met relaties, indexvelden, diagrammen", () => {
  assert.equal(index.formaat, INDEX_FORMAAT);
  assert.deepEqual(index.elementen, [
    { profielId: "schakeling05", id: "def_555", naam: "NE555", elementType: "onderdeeldefinitie", mapId: "m1", velden: { versie: "2" } },
    { profielId: "schakeling05", id: "def_741", naam: "uA741", elementType: "onderdeeldefinitie", mapId: null },
    { profielId: "schakeling05", id: "r1", naam: "", elementType: "draad", mapId: null, source: "def_555", target: "def_741" },
  ]);
  assert.deepEqual(index.diagrammen, [{ profielId: "schakeling05", id: "d1", naam: "Binnenkant", mapId: "m1" }]);
  assert.equal(index.mappen.m1.naam, "Timers");
});

test("de index voldoet aan het schema in docs/api (verplichte velden en formaat)", () => {
  const schema = JSON.parse(readFileSync(new URL("../../../../../docs/api/studio-uitgave-index.schema.json", import.meta.url), "utf8"));
  for (const k of schema.required) assert.ok(k in index, `index mist ${k}`);
  assert.equal(index.formaat, schema.properties.formaat.const);
  for (const e of index.elementen) for (const k of schema.properties.elementen.items.required) assert.ok(k in e, `element ${e.id} mist ${k}`);
  for (const d of index.diagrammen) for (const k of schema.properties.diagrammen.items.required) assert.ok(k in d, `diagram ${d.id} mist ${k}`);
});

test("een stand uit de index, en elementen erbij op verzoek (met de relaties ertussen)", () => {
  const stand = standUitIndex(index, "bib");
  assert.deepEqual(stand.profielen.schakeling05.elements, {});
  assert.equal(stand.profielen.schakeling05.diagrams.d1.naam, "Binnenkant");
  assert.equal(stand.plaatsing["el::schakeling05::def_555"], "m1");
  assert.deepEqual(indexAlsLijst(index).map((e) => e.id), ["def_555", "def_741"]);
  assert.deepEqual(nogOpTeHalen(index, stand, [{ profielId: "schakeling05", elementId: "def_555" }]), ["schakeling05::def_555"]);
  assert.deepEqual(nogOpTeHalen(index, stand, [{ profielId: "schakeling05", elementId: "def_555" }, { profielId: "schakeling05", elementId: "def_741" }]).sort(), ["schakeling05::def_555", "schakeling05::def_741", "schakeling05::r1"]);
  const na = metElementen(stand, { "schakeling05::def_555": werkbestand.profielen.schakeling05.elements.def_555 });
  assert.equal(na.profielen.schakeling05.elements.def_555.naam, "NE555");
  assert.deepEqual(stand.profielen.schakeling05.elements, {}, "niet gemuteerd");
  assert.deepEqual(nogOpTeHalen(index, na, [{ profielId: "schakeling05", elementId: "def_555" }]), []);
});

test("het verschil tussen twee versies, met wat in gebruik is", () => {
  const nieuw = { ...index, versie: "2.0.0", elementen: [
    { ...index.elementen[0], naam: "NE555P", velden: { versie: "3" } },
    { profielId: "schakeling05", id: "def_lm358", naam: "LM358", elementType: "onderdeeldefinitie", mapId: null },
  ] };
  const v = indexVerschil(index, nieuw, new Set(["schakeling05::def_741"]));
  assert.deepEqual(v.nieuwe.map((e) => e.id), ["def_lm358"]);
  assert.deepEqual(v.weg.map((e) => e.id), ["def_741"]);
  assert.deepEqual(v.gewijzigd.map((e) => [e.id, e.wat]), [["def_555", ["naam NE555 → NE555P", "indexvelden"]]]);
  assert.deepEqual(v.inGebruik.map((e) => e.id), ["def_741"]);
});

test("nieuwste en nieuwere versie; de regel van een pin", () => {
  const versies = [{ versie: "1.0.0" }, { versie: "1.10.0" }, { versie: "1.2.0" }];
  assert.equal(nieuwsteVersie(versies), "1.10.0");
  assert.equal(nieuwereVersie({ versie: "1.2.0" }, versies), "1.10.0");
  assert.equal(nieuwereVersie({ versie: "1.10.0" }, versies), null);
  assert.equal(nieuwereVersie({ concept: true }, versies), null);
  assert.deepEqual(regelVoorVersie({ lijn: "bib", naam: "Bibliotheek", versie: "1.0.0" }), { id: "bib", naam: "Bibliotheek", lijn: "bib", versie: "1.0.0", bron: "centraal" });
});

test("gepind laden: eerst de index, elementen op verzoek in één verzoek, niet dubbel", async () => {
  useGebruikteProjecten.getState().leeg();
  const gevraagd = [];
  const api = {
    modelIndex: async (lijn, versie) => { gevraagd.push(`index ${lijn}@${versie}`); return index; },
    modelElementen: async (lijn, versie, ids) => { gevraagd.push(`elementen ${ids.join(",")}`); return Object.fromEntries(ids.map((s) => [s, werkbestand.profielen.schakeling05.elements[s.split("::")[1]]])); },
    haalProject: async () => { throw new Error("niet de laatste stand halen"); },
    haalOps: async () => ({}),
  };
  const regel = regelVoorVersie({ lijn: "bib", naam: "Bibliotheek", versie: "1.0.0" });
  await synchroniseerGebruikt({ bib: regel }, api);
  const p = useGebruikteProjecten.getState().projecten.bib;
  assert.deepEqual([p.status, p.versie, p.index.length], ["geladen", "1.0.0", 2]);
  assert.deepEqual(standVanGebruikt("bib").profielen.schakeling05.elements, {});
  await vraagElementen("bib", [{ profielId: "schakeling05", elementId: "def_555" }, { profielId: "schakeling05", elementId: "def_741" }], api);
  await vraagElementen("bib", [{ profielId: "schakeling05", elementId: "def_555" }], api);
  assert.deepEqual(gevraagd, ["index bib@1.0.0", "elementen schakeling05::def_555,schakeling05::def_741,schakeling05::r1"]);
  assert.equal(standVanGebruikt("bib").profielen.schakeling05.elements.r1.source, "def_555");
  // Dezelfde versie opnieuw: niets; een andere versie: opnieuw de index.
  await synchroniseerGebruikt({ bib: regel }, api);
  await synchroniseerGebruikt({ bib: { ...regel, versie: "1.1.0" } }, api);
  assert.deepEqual(gevraagd.slice(2), ["index bib@1.1.0"]);
  // Een index met een onbekend formaat: een fout bij het project, geen halve stand.
  await laadGepind({ ...regel, versie: "9.0.0" }, { modelIndex: async () => ({ ...index, formaat: 2 }) }).catch(() => {});
  assert.match(useGebruikteProjecten.getState().projecten.bib.fout, /onbekende vorm/);
  useGebruikteProjecten.getState().leeg();
});

test("verwijzingen van het werkproject naar een gebruikt project vinden", () => {
  const standen = [
    { elements: { a: { id: "a", data: { definitie: { projectId: "bib", profielId: "schakeling05", elementId: "def_555" } } }, r: { id: "r", source: "a", target: "@bib::schakeling05::def_741" } }, diagrams: { d: { nodes: [{ elementId: "@bib::schakeling05::def_741" }, { elementId: "@ander::x::y" }] } } },
  ];
  assert.deepEqual([...verwijzingenNaar("bib", standen)].sort(), ["schakeling05::def_555", "schakeling05::def_741"]);
});

test("laadVolledig: een gepinde versie in zijn geheel, voor de inhoud van een diagram (12-12)", async () => {
  useGebruikteProjecten.getState().leeg();
  const regel = { id: "bib", naam: "Bibliotheek", lijn: "bib", versie: "1.0.0" };
  await laadGepind(regel, { modelIndex: async () => index });
  // Uit de index: het diagram alleen bij naam.
  assert.deepEqual(standVanGebruikt("bib").profielen.schakeling05.diagrams.d1.nodes, []);
  const inhoud = structuredClone(werkbestand);
  inhoud.profielen.schakeling05.diagrams.d1.nodes = [{ elementId: "def_555", position: { x: 10, y: 20 } }];
  let verzoeken = 0;
  const api = { modelUitgave: async (lijn, versie) => { verzoeken += 1; assert.equal(`${lijn}@${versie}`, "bib@1.0.0"); return { versie, inhoud: JSON.stringify(inhoud), index }; } };
  const [a, b] = await Promise.all([laadVolledig("bib", api), laadVolledig("bib", api)]);
  assert.equal(verzoeken, 1, "één verzoek tegelijk");
  assert.equal(a, b);
  const p = useGebruikteProjecten.getState().projecten.bib;
  assert.equal(p.volledig, true);
  assert.equal(p.stand.project.id, "bib");
  assert.equal(p.stand.profielen.schakeling05.diagrams.d1.nodes.length, 1);
  assert.equal(p.stand.profielen.schakeling05.elements.def_555.data.groot.length, 50, "alle elementen erbij");
  await laadVolledig("bib", api);
  assert.equal(verzoeken, 1, "al volledig: geen nieuw verzoek");
  // Een fout blijft bij het project staan; het project blijft geladen (met de index).
  useGebruikteProjecten.getState().leeg();
  await laadGepind(regel, { modelIndex: async () => index });
  assert.equal(await laadVolledig("bib", { modelUitgave: async () => ({ versie: "1.0.0" }) }), null);
  assert.match(useGebruikteProjecten.getState().projecten.bib.fout, /^Uitgave niet op te halen/);
  assert.equal(useGebruikteProjecten.getState().projecten.bib.status, "geladen");
});
