// operaties.test.js — projectsync stap 2: acties → operaties, vangnet, remote toepassen.
// Run: node --import ./test/register-aliases.mjs --test src/studio/sync/operaties.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { createDiagramStore } from "../../diagramcore/model/createDiagramStore.js";
import {
  abonneer,
  koppelModelStore,
  ontkoppelStore,
  pasOperatieToe,
  zonderVastleggen,
  modelStoreNaam,
  diffMap,
  diffLijst,
  structuurNet,
  kruisNet,
  MODEL_OPS,
  STRUCTUUR_OPS,
  herschikOpVolgorde,
  koppelStore,
} from "./operaties.js";
import { create } from "zustand";
import { zonderBewerkers } from "./stempels.js";

let teller = 0;

/** Gekoppelde store + verzamelde operaties; elke test een eigen profiel-naam. */
function maakGekoppeld() {
  const profielId = `t${++teller}`;
  const store = createDiagramStore();
  koppelModelStore(profielId, store);
  const ops = [];
  const af = abonneer((op) => {
    if (op.store === modelStoreNaam(profielId)) ops.push(op);
  });
  return { profielId, store, ops, klaar: () => (af(), ontkoppelStore(modelStoreNaam(profielId))) };
}

const el = (id, extra = {}) => ({ id, naam: id, elementType: "entiteit", compartimenten: [], data: {}, ...extra });
const model = () => ({
  diagramTypeId: "test",
  elements: { A: el("A"), B: el("B") },
  diagrams: { d1: { id: "d1", naam: "Eén", diagramType: "test", nodes: [{ elementId: "A", position: { x: 0, y: 0 } }], edges: [] } },
});
// Zonder stempels: die leidt elke client af (eigen: voorlopig; van de server: uit de kop), dus
// een naspeling zonder kop heeft ze niet (zie stempels.test.js voor de stempels zelf).
const kern = (s) => zonderBewerkers({ elements: s.elements, diagrams: s.diagrams });

/** Speel operaties van A na op een verse, gekoppelde store B (met andere naam). */
function speelNa(ops, doelProfielId) {
  const doel = createDiagramStore();
  koppelModelStore(doelProfielId, doel);
  for (const op of ops) {
    const uit = pasOperatieToe({ ...op, store: modelStoreNaam(doelProfielId) });
    assert.equal(uit.ok, true, uit.reden);
  }
  return doel;
}

test("modelacties leveren benoemde operaties en spelen identiek na", () => {
  const { store, ops, klaar } = maakGekoppeld();
  const a = store.getState();
  a.laadModel(model());
  a.addElement(el("C"));
  a.addDiagram({ id: "d2", naam: "Twee", diagramType: "test" });
  a.addElementToDiagram("d2", "C", { x: 10, y: 20 });
  a.updateNodePosition("d2", "C", { x: 30, y: 40 });
  a.updateElement("C", { naam: "C2", data: { x: 1 } });
  a.renameDiagram("d2", "Twee-b");
  a.deleteElement("B");

  assert.deepEqual(
    ops.map((o) => o.op),
    // laadModel gaat via het vangnet (besluit Mark 06-11): alleen het verschil, als patch-ops.
    ["patchElementen", "patchDiagrammen", "addElement", "addDiagram", "addElementToDiagram", "updateNodePosition", "updateElement", "renameDiagram", "deleteElement"]
  );
  const b = speelNa(ops, "na1");
  assert.deepEqual(kern(b.getState()), kern(store.getState()));
  klaar();
  ontkoppelStore(modelStoreNaam("na1"));
});

test("een actie zonder effect levert geen operatie", () => {
  const { store, ops, klaar } = maakGekoppeld();
  store.getState().laadModel(model());
  ops.length = 0;
  store.getState().updateElement("bestaat-niet", { naam: "x" });
  store.getState().renameDiagram("geen", "x");
  store.getState().setActiefDiagram("d1"); // UI, niet omwikkeld
  store.getState().updateDiagramViewport("d1", { x: 1, y: 1, zoom: 2 }); // UI
  assert.equal(ops.length, 0);
  klaar();
});

test("undo op A komt als patch-operatie en speelt na op B", () => {
  const { store, ops, klaar } = maakGekoppeld();
  const a = store.getState();
  a.laadModel(model());
  a.addElement(el("C"));
  a.addElementToDiagram("d1", "C", { x: 5, y: 5 });
  store.temporal.getState().undo(); // via zundo, niet via een actie
  store.temporal.getState().undo();
  const patchOps = ops.filter((o) => o.op.startsWith("patch"));
  assert.ok(patchOps.length >= 2, `verwacht patch-operaties, kreeg ${ops.map((o) => o.op).join(",")}`);
  assert.equal(store.getState().elements.C, undefined);
  const b = speelNa(ops, "na3");
  assert.deepEqual(kern(b.getState()), kern(store.getState()));
  klaar();
  ontkoppelStore(modelStoreNaam("na3"));
});

test("remote toepassen raakt de undo-stapel van B niet", () => {
  const { store: b, klaar } = maakGekoppeld();
  const naam = modelStoreNaam(`t${teller}`);
  zonderVastleggen(() => b.getState().laadModel(model()));
  b.temporal.getState().clear();
  b.getState().addElement(el("Eigen"));
  assert.equal(b.temporal.getState().pastStates.length, 1);

  const uit = pasOperatieToe({ store: naam, op: "addElement", args: [el("VanAnder")] });
  assert.equal(uit.ok, true);
  assert.ok(b.getState().elements.VanAnder);
  assert.equal(b.temporal.getState().pastStates.length, 1, "remote operatie hoort niet in de undo-stapel");

  b.temporal.getState().undo();
  assert.equal(b.getState().elements.Eigen, undefined, "eigen werk is teruggedraaid");
  assert.ok(b.getState().elements.VanAnder, "werk van een ander blijft staan");
  klaar();
});

test("remote toepassen meldt zelf geen operatie (geen echo)", () => {
  const { store, ops, klaar } = maakGekoppeld();
  const naam = modelStoreNaam(`t${teller}`);
  zonderVastleggen(() => store.getState().laadModel(model()));
  ops.length = 0;
  pasOperatieToe({ store: naam, op: "addElement", args: [el("X")] });
  pasOperatieToe({ store: naam, op: "patchElementen", args: [{ zet: { Y: el("Y") }, wis: ["X"] }] });
  assert.equal(ops.length, 0);
  assert.ok(store.getState().elements.Y);
  assert.equal(store.getState().elements.X, undefined);
  klaar();
});

test("onbekende store of operatie faalt zacht", () => {
  assert.equal(pasOperatieToe({ store: "model:nope", op: "addElement", args: [] }).ok, false);
  const { klaar } = maakGekoppeld();
  const naam = modelStoreNaam(`t${teller}`);
  assert.equal(pasOperatieToe({ store: naam, op: "bestaatNiet", args: [] }).ok, false);
  klaar();
});

test("zonderVastleggen dempt (snapshot laden) en zet de baseline", () => {
  const { store, ops, klaar } = maakGekoppeld();
  zonderVastleggen(() => store.getState().laadModel(model()));
  assert.equal(ops.length, 0);
  store.getState().addElement(el("Z"));
  assert.deepEqual(ops.map((o) => o.op), ["addElement"]);
  klaar();
});

test("meerdere voorkomens: het gegenereerde voorkomen-id reist mee", () => {
  const { store, ops, klaar } = maakGekoppeld();
  const a = store.getState();
  a.laadModel(model());
  a.addElementToDiagram("d1", "A", { x: 50, y: 50 }, { meerdereVoorkomens: true });
  const op = ops.at(-1);
  assert.equal(op.op, "addElementToDiagram");
  assert.ok(op.args[3].nodeId, "nodeId genormaliseerd in de args");
  const b = speelNa(ops, "na8");
  assert.deepEqual(kern(b.getState()), kern(store.getState()));
  klaar();
  ontkoppelStore(modelStoreNaam("na8"));
});

test("diff-helpers en vangnetten van structuur en kruis", () => {
  const m1 = { a: { id: "a" }, b: { id: "b" } };
  const m2 = { a: m1.a, b: { id: "b", naam: "B" }, c: { id: "c" } };
  assert.deepEqual(diffMap(m1, m2), { zet: { b: m2.b, c: m2.c }, wis: [], leeg: false });
  assert.deepEqual(diffMap(m2, m1).wis, ["c"]);
  assert.equal(diffMap(m1, m1).leeg, true);

  const l1 = [{ id: "x", soort: "a" }];
  const l2 = [{ id: "x", soort: "b" }, { id: "y" }];
  assert.deepEqual(diffLijst(l1, l2), { zet: l2, wis: [], leeg: false });
  assert.deepEqual(diffLijst(l2, []).wis, ["x", "y"]);

  const s = structuurNet({ mappen: m1, plaatsing: { k: "a" } }, { mappen: m2, plaatsing: {} });
  assert.equal(s.length, 1);
  assert.deepEqual(s[0].args[0].wisPlaatsing, ["k"]);
  assert.deepEqual(structuurNet({ mappen: m1, plaatsing: {} }, { mappen: m1, plaatsing: {} }), []);

  const k = kruisNet({ links: l1 }, { links: l2 });
  assert.equal(k[0].op, "patchLinks");
  assert.deepEqual(kruisNet({ links: l1 }, { links: l1 }), []);
  // Soortenlijst (07-11): de hele lijst, vóór de links (hernoemen raakt beide).
  const soorten = [{ soort: "b", stijl: "afhankelijk", defaultOmgekeerd: false }];
  const ks = kruisNet({ links: l1, soorten: null }, { links: l2, soorten });
  assert.deepEqual(ks.map((o) => o.op), ["zetSoorten", "patchLinks"]);
  assert.deepEqual(ks[0].args, [soorten]);
  assert.deepEqual(kruisNet({ links: l1 }, { links: l1, soorten: null }), [], "undefined en null zijn gelijk");
});

test("zetElementen (hele map vervangen) wordt als patch gemeld, niet als vervanging", () => {
  const voor = { elements: { A: el("A"), B: el("B") } };
  const na = { elements: { A: voor.elements.A, B: el("B", { naam: "B2" }), C: el("C") } };
  const uit = MODEL_OPS.zetElementen([na.elements], { voor, na, resultaat: undefined });
  assert.equal(uit.op, "patchElementen");
  assert.deepEqual(Object.keys(uit.args[0].zet), ["B", "C"]);
  assert.deepEqual(uit.args[0].wis, []);
  assert.equal(MODEL_OPS.zetElementen([voor.elements], { voor, na: voor, resultaat: undefined }), null);
});

test("boomvolgorde: schuifPlaatsing is een operatie en het vangnet meldt een sleutelvolgorde-wissel", () => {
  assert.ok("schuifPlaatsing" in STRUCTUUR_OPS, "schuifPlaatsing hoort in het vocabulaire");
  const voor = { mappen: {}, plaatsing: { a: "m1", b: "m1", c: "m1" } };
  const na = { mappen: {}, plaatsing: { b: "m1", a: "m1", c: "m1" } }; // zelfde waarden, andere volgorde
  const ops = structuurNet(voor, na);
  assert.equal(ops.length, 1);
  assert.deepEqual(ops[0].args[0].volgordePlaatsing, ["b", "a", "c"]);
  assert.deepEqual(ops[0].args[0].zetPlaatsing, {});
  assert.deepEqual(structuurNet(voor, { mappen: {}, plaatsing: { ...voor.plaatsing } }), [], "zelfde volgorde = niets");
});

test("herschikOpVolgorde: expliciete volgorde wint, onbekende sleutels achteraan, zonder lijst ongewijzigd", () => {
  const obj = { a: 1, b: 2, c: 3 };
  assert.deepEqual(Object.keys(herschikOpVolgorde(obj, ["c", "a"])), ["c", "a", "b"]);
  assert.deepEqual(Object.keys(herschikOpVolgorde(obj, ["x", "b"])), ["b", "a", "c"]);
  assert.equal(herschikOpVolgorde(obj, null), obj);
  // De jsonb-herschikking (korte sleutels eerst) wordt ongedaan gemaakt door de meegereisde lijst.
  const uitJsonb = { "k::1": "m", "el::p::lang": "m", "k::22": "m" };
  assert.deepEqual(Object.keys(herschikOpVolgorde(uitJsonb, ["el::p::lang", "k::22", "k::1"])), ["el::p::lang", "k::22", "k::1"]);
});

// ── Vocabulaire van 13-10 blijft gesynct ─────────────────────────────────
test("sync-vocabulaire: relaties tonen/verbergen en map-beschrijving (ook de oude naam)", () => {
  for (const op of ["verbergConnectorOpDiagram", "toonVerborgenConnectoren", "toonConnectorOpDiagram", "zetDiagram"]) {
    assert.ok(op in MODEL_OPS, `MODEL_OPS mist ${op}`);
  }
  for (const op of ["zetMapBeschrijving", "zetMapOmschrijving"]) {
    assert.ok(op in STRUCTUUR_OPS, `STRUCTUUR_OPS mist ${op}`);
  }
});

test("laadModel stuurt alleen het verschil; dezelfde (oude) kopie opnieuw laden stuurt niets (besluit Mark 06-11)", () => {
  const { store, ops, klaar } = maakGekoppeld();
  const a = store.getState();
  a.laadModel(model());
  ops.length = 0;
  // Dezelfde inhoud opnieuw laden (bv. een tab die zijn eigen kopie herlaadt): geen operatie,
  // dus ook geen terugdraaien van wat een ander intussen op de server zette.
  a.laadModel(model());
  assert.deepEqual(ops.map((o) => o.op), []);
  // Een kopie met één wijziging: alleen dat element gaat mee.
  const m = model();
  m.elements = { ...m.elements, A: { ...m.elements.A, naam: "A-nieuw" } };
  a.laadModel(m);
  assert.deepEqual(ops.map((o) => o.op), ["patchElementen"]);
  assert.deepEqual(Object.keys(ops[0].args[0].zet), ["A"]);
  assert.deepEqual(ops[0].args[0].wis, []);
  klaar();
});

// Mark 14-11: een automatische plaatsing (BOOM-1) binnen een modelactie werd nooit een operatie,
// want de sync legt alleen de buitenste actie vast (over alle stores). Daarom zet de Studio die
// plaatsing als microtaak, ná de modelactie (modellerenActivity plaatsBijDiagrammen).
test("actie in een andere store tíjdens een actie: niet vastgelegd; als microtaak erna wel", async () => {
  const g = maakGekoppeld();
  const structuur = create((set) => ({ plaatsing: {}, plaatsPerMap: (perMap) => set((s) => {
    const plaatsing = { ...s.plaatsing };
    for (const [mapId, keys] of Object.entries(perMap)) for (const k of keys) plaatsing[k] = mapId;
    return { plaatsing };
  }) }));
  koppelStore("structuur-proef", structuur, { ops: { plaatsPerMap: null }, velden: ["plaatsing"] });
  const structuurOps = [];
  const af = abonneer((op) => op.store === "structuur-proef" && structuurOps.push(op));
  let uitstellen = false;
  const afModel = g.store.subscribe((s, v) => {
    if (s.elements === v.elements) return;
    const perMap = { kaart: Object.keys(s.elements).filter((id) => !v.elements[id]).map((id) => `el::${g.profielId}::${id}`) };
    // Alleen nieuwe elementen plaatsen (zoals plaatsBijDiagrammen): een stempel is geen nieuw element.
    if (!perMap.kaart.length) return;
    if (uitstellen) queueMicrotask(() => structuur.getState().plaatsPerMap(perMap));
    else structuur.getState().plaatsPerMap(perMap);
  });
  try {
    g.store.getState().addElement(el("A"));
    assert.equal(structuur.getState().plaatsing[`el::${g.profielId}::A`], "kaart", "lokaal wel geplaatst");
    assert.deepEqual(structuurOps, [], "maar niet vastgelegd: de fout van vóór 14-11");
    uitstellen = true;
    g.store.getState().addElement(el("B"));
    await Promise.resolve();
    assert.deepEqual(structuurOps.map((o) => [o.op, o.args[0]]), [["plaatsPerMap", { kaart: [`el::${g.profielId}::B`] }]]);
    assert.ok(g.ops.some((o) => o.op === "addElement"), "de modelactie zelf blijft een operatie");
  } finally {
    afModel();
    af();
    ontkoppelStore("structuur-proef");
    g.klaar();
  }
});

test("structuurNet: het bewaarbeleid van simulaties reist mee als zetSimulatie (13-12)", () => {
  const basis = { mappen: {}, plaatsing: {}, bundels: {}, gebruikt: {}, simulatie: null };
  assert.deepEqual(structuurNet(basis, { ...basis }), []);
  const aan = { ...basis, simulatie: { bewaarbeleid: "laatste", bewaarAantal: 5 } };
  const [op] = structuurNet(basis, aan);
  assert.equal(op.op, "patchStructuur");
  assert.deepEqual(op.args[0].zetSimulatie, { bewaarbeleid: "laatste", bewaarAantal: 5 });
  assert.equal(structuurNet(aan, basis)[0].args[0].zetSimulatie, null, "terug naar alles");
  assert.deepEqual(structuurNet(aan, { ...aan, simulatie: { bewaarbeleid: "laatste", bewaarAantal: 5 } }), [], "zelfde inhoud: niets");
});
