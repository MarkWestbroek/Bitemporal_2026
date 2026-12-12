// stempels.test.js — wie maakte en wie wijzigde (Stempel, besluiten Mark 12-12-2026).
// Run: node --import ./test/register-aliases.mjs --test src/studio/sync/stempels.test.js

import test from "node:test";
import assert from "node:assert/strict";
import { create } from "zustand";

import { createDiagramStore } from "../../diagramcore/model/createDiagramStore.js";
import {
  abonneer,
  koppelModelStore,
  koppelStore,
  ontkoppelStore,
  pasOperatieToe,
  modelStoreNaam,
  alsHandeling,
  alsAfleiding,
  vervangVoorlopig,
  zetStempelGebruiker,
  isHandelingOp,
  kruisNet,
  KRUIS_VELDEN,
} from "./operaties.js";
import {
  modelStempels,
  structuurStempels,
  kruisStempels,
  stempelUitKop,
  stempelTekst,
  zonderBewerkers,
  heeftStempels,
  schoonVia,
} from "./stempels.js";

let teller = 0;
const el = (id, extra = {}) => ({ id, naam: id, elementType: "entiteit", compartimenten: [], data: {}, ...extra });
const kop = (tijd, extra = {}) => ({ actor: "mark", tijd, ...extra });

function maakGekoppeld() {
  const profielId = `s${++teller}`;
  const store = createDiagramStore();
  koppelModelStore(profielId, store);
  const ops = [];
  const af = abonneer((op) => {
    if (op.store === modelStoreNaam(profielId)) ops.push(op);
  });
  return { profielId, store, ops, klaar: () => (af(), ontkoppelStore(modelStoreNaam(profielId))) };
}

// ── Wat inhoud is ─────────────────────────────────────────────────────

test("element: naam telt, kleur en uuid niet; nieuw = aangemaakt", () => {
  const voor = { elements: { A: el("A") }, diagrams: {} };
  assert.equal(modelStempels.verschil(voor, { ...voor, elements: { A: el("A", { data: { kleur: "#f00", zOrde: 3 } }) } }), null);
  assert.equal(modelStempels.verschil(voor, { ...voor, elements: { A: el("A", { data: { uuid: "u-1" } }) } }), null);
  assert.deepEqual(modelStempels.verschil(voor, { ...voor, elements: { A: el("A", { naam: "Ander" }) } }), { elements: { A: "gewijzigd" }, diagrams: {} });
  assert.deepEqual(modelStempels.verschil(voor, { ...voor, elements: { A: el("A"), B: el("B") } }), { elements: { B: "nieuw" }, diagrams: {} });
  // Een stempel zelf is geen inhoud.
  assert.equal(modelStempels.verschil(voor, { ...voor, elements: { A: el("A", { gewijzigd: { door: "x", tijdstip: "t" } }) } }), null);
});

test("diagram: een element erbij telt, schuiven niet", () => {
  const d = (nodes, extra = {}) => ({ id: "d", naam: "D", diagramType: "t", nodes, edges: [], ...extra });
  const voor = { elements: {}, diagrams: { d: d([{ elementId: "A", position: { x: 0, y: 0 } }]) } };
  assert.equal(modelStempels.verschil(voor, { ...voor, diagrams: { d: d([{ elementId: "A", position: { x: 50, y: 9 } }]) } }), null);
  assert.equal(modelStempels.verschil(voor, { ...voor, diagrams: { d: d([{ elementId: "A", position: { x: 0, y: 0 } }], { lijnen: { c: { punten: [] } } }) } }), null);
  assert.deepEqual(
    modelStempels.verschil(voor, { ...voor, diagrams: { d: d([{ elementId: "A", position: { x: 0, y: 0 } }, { elementId: "B", position: { x: 1, y: 1 } }]) } }).diagrams,
    { d: "gewijzigd" }
  );
  assert.deepEqual(modelStempels.verschil(voor, { ...voor, diagrams: { d: d(voor.diagrams.d.nodes, { beschrijving: "Uitleg" }) } }).diagrams, { d: "gewijzigd" });
});

test("map: wat erin staat telt (oude en nieuwe map), kleur en volgorde niet", () => {
  const m = (id, extra = {}) => ({ id, naam: id, ouderId: null, volgorde: 0, ...extra });
  const voor = { mappen: { a: m("a"), b: m("b") }, plaatsing: { "el::p::X": "a" } };
  assert.equal(structuurStempels.verschil(voor, { ...voor, mappen: { a: m("a", { kleur: "#0f0", volgorde: 3 }), b: m("b") } }), null);
  assert.deepEqual(structuurStempels.verschil(voor, { ...voor, plaatsing: { "el::p::X": "b" } }), { mappen: { a: "gewijzigd", b: "gewijzigd" } });
  // Een submap erbij: nieuw, en de ouder is gewijzigd.
  assert.deepEqual(structuurStempels.verschil(voor, { ...voor, mappen: { ...voor.mappen, c: m("c", { ouderId: "a" }) } }), { mappen: { c: "nieuw", a: "gewijzigd" } });
  assert.deepEqual(structuurStempels.verschil(voor, { ...voor, mappen: { a: m("a", { naam: "Nieuw" }), b: m("b") } }), { mappen: { a: "gewijzigd" } });
});

test("kruisverband: soort en richting tellen", () => {
  const l = (extra = {}) => ({ id: "r##k", rij: "r", kolom: "k", soort: "hoort bij", omgekeerd: false, ...extra });
  assert.deepEqual(kruisStempels.verschil({ links: [] }, { links: [l()] }), { links: { "r##k": "nieuw" } });
  assert.deepEqual(kruisStempels.verschil({ links: [l()] }, { links: [l({ omgekeerd: true })] }), { links: { "r##k": "gewijzigd" } });
  assert.equal(kruisStempels.verschil({ links: [l()] }, { links: [l()] }), null);
});

// ── Lokaal: voorlopig, daarna de kop ──────────────────────────────────

test("eigen handeling: voorlopige stempel met de gebruiker, na de 201 die van de server", () => {
  const g = maakGekoppeld();
  zetStempelGebruiker("mark");
  try {
    g.store.getState().addElement(el("A"));
    const a = g.store.getState().elements.A.aangemaakt;
    assert.equal(a.door, "mark");
    assert.ok(a.tijdstip);
    assert.equal(g.store.getState().elements.A.gewijzigd, undefined, "nieuw: nog geen gewijzigd");
    // De stempel reist niet mee in de args.
    assert.equal(g.ops.length, 1);
    assert.equal(g.ops[0].args[0].aangemaakt, undefined);
    assert.ok(g.ops[0].stempelSleutel, "de operatie kent zijn voorlopige stempels");

    const n = vervangVoorlopig([g.ops[0].stempelSleutel], kop("2026-12-12T10:00:00.123Z", { namens: "jan" }));
    assert.equal(n, 1);
    assert.deepEqual(g.store.getState().elements.A.aangemaakt, { door: "mark", namens: "jan", tijdstip: "2026-12-12T10:00:00.123Z" });
    assert.equal(g.ops.length, 1, "vervangen is geen operatie");

    g.store.getState().updateElement("A", { naam: "Ander" });
    assert.equal(g.store.getState().elements.A.gewijzigd.door, "mark");
    assert.equal(g.store.getState().elements.A.aangemaakt.tijdstip, "2026-12-12T10:00:00.123Z", "aangemaakt blijft");
  } finally {
    zetStempelGebruiker("");
    g.klaar();
  }
});

test("schuiven, kleur en een afleiding zetten geen stempel", () => {
  const g = maakGekoppeld();
  try {
    g.store.getState().addDiagram({ id: "d1", naam: "D", diagramType: "t", nodes: [], edges: [] });
    g.store.getState().addElement(el("A"));
    g.store.getState().addElementToDiagram("d1", "A", { x: 0, y: 0 });
    const d1 = g.store.getState().diagrams.d1;
    assert.ok(d1.gewijzigd, "een element op het diagram: gewijzigd");
    g.store.getState().updateNodePosition("d1", "A", { x: 40, y: 40 });
    assert.equal(g.store.getState().diagrams.d1.gewijzigd, d1.gewijzigd, "schuiven: dezelfde stempel");
    g.store.getState().updateElement("A", { data: { kleur: "#f00" } });
    assert.equal(g.store.getState().elements.A.gewijzigd, undefined, "kleur: geen gewijzigd");
    alsAfleiding(() => g.store.getState().addElement(el("Afgeleid")));
    assert.equal(g.store.getState().elements.Afgeleid.aangemaakt, undefined, "afleiding: geen stempel");
  } finally {
    g.klaar();
  }
});

test("de stempel is geen eigen undo-stap", () => {
  const g = maakGekoppeld();
  try {
    g.store.getState().addElement(el("A"));
    const t = g.store.temporal.getState();
    assert.equal(t.pastStates.length, 1, "alleen de handeling zelf");
    t.undo();
    assert.equal(g.store.getState().elements.A, undefined);
  } finally {
    g.klaar();
  }
});

// ── Van de server: uit de kop ─────────────────────────────────────────

test("operatie van een ander: stempel uit de kop, op elke client gelijk", () => {
  const maak = () => {
    const profielId = `s${++teller}`;
    const store = createDiagramStore();
    koppelModelStore(profielId, store);
    return { profielId, store };
  };
  const a = maak();
  const b = maak();
  try {
    for (const c of [a, b]) {
      const r = pasOperatieToe({ store: modelStoreNaam(c.profielId), op: "addElement", args: [el("X")], kop: kop("2026-12-12T11:00:00.000Z", { via: "Claude Code (MCP)" }) });
      assert.equal(r.ok, true, r.reden);
    }
    assert.deepEqual(a.store.getState().elements.X.aangemaakt, { door: "mark", via: "Claude Code (MCP)", tijdstip: "2026-12-12T11:00:00.000Z" });
    assert.deepEqual(a.store.getState().elements.X, b.store.getState().elements.X);
    // Een vangnet-patch zonder handeling (undo, migratie van een ander): geen nieuwe stempel.
    pasOperatieToe({ store: modelStoreNaam(a.profielId), op: "patchElementen", args: [{ zet: { X: el("X", { naam: "Y", aangemaakt: a.store.getState().elements.X.aangemaakt }) } }], kop: kop("2026-12-12T12:00:00.000Z") });
    assert.equal(a.store.getState().elements.X.gewijzigd, undefined);
    // Met handeling: wel.
    pasOperatieToe({ store: modelStoreNaam(a.profielId), op: "patchElementen", args: [{ zet: { X: el("X", { naam: "Z" }) }, handeling: true }], kop: kop("2026-12-12T13:00:00.000Z") });
    assert.equal(a.store.getState().elements.X.gewijzigd.tijdstip, "2026-12-12T13:00:00.000Z");
  } finally {
    ontkoppelStore(modelStoreNaam(a.profielId));
    ontkoppelStore(modelStoreNaam(b.profielId));
  }
});

test("isHandelingOp: omwikkelde acties wel, vangnet-patches alleen met handeling", () => {
  assert.equal(isHandelingOp({ op: "addElement", args: [] }), true);
  assert.equal(isHandelingOp({ op: "patchElementen", args: [{ zet: {} }] }), false);
  assert.equal(isHandelingOp({ op: "patchElementen", args: [{ zet: {}, handeling: true }] }), true);
  assert.equal(isHandelingOp({ op: "patchStructuur", args: [{ zetMappen: {}, handeling: true }] }), true);
});

// ── De assistent: alsHandeling met via ────────────────────────────────

test("alsHandeling: vangnet-operaties als handeling, met via; stempel met via", () => {
  const g = maakGekoppeld();
  zetStempelGebruiker("mark");
  try {
    alsHandeling({ via: "assistent · deepseek-chat" }, () => g.store.getState().pasWijzigingToe({ elements: { A: el("A") } }));
    const op = g.ops.find((o) => o.op === "patchElementen");
    assert.ok(op, "via het vangnet");
    assert.equal(op.args[0].handeling, true);
    assert.equal(op.via, "assistent · deepseek-chat");
    assert.deepEqual(
      { door: g.store.getState().elements.A.aangemaakt.door, via: g.store.getState().elements.A.aangemaakt.via },
      { door: "mark", via: "assistent · deepseek-chat" }
    );
    // Zonder alsHandeling (bv. undo of een migratie): geen handeling, geen via.
    g.store.getState().pasWijzigingToe({ elements: { B: el("B") } });
    const los = g.ops.filter((o) => o.op === "patchElementen").at(-1);
    assert.equal(los.args[0].handeling, undefined);
    assert.equal(los.via, undefined);
    assert.equal(g.store.getState().elements.B.aangemaakt, undefined);
  } finally {
    zetStempelGebruiker("");
    g.klaar();
  }
});

// ── Kruisverbanden: elke vangnet-wijziging is een handeling ───────────

test("kruisverband: aangemaakt bij toevoegen, de patch is een handeling", () => {
  const kruis = create((set) => ({ links: [], soorten: null, zet: (links) => set({ links }) }));
  koppelStore("kruis-proef", kruis, { velden: KRUIS_VELDEN, net: kruisNet, stempel: kruisStempels, netIsHandeling: true });
  const ops = [];
  // kruisNet meldt altijd als store "kruis".
  const af = abonneer((op) => op.op === "patchLinks" && ops.push(op));
  try {
    kruis.getState().zet([{ id: "r##k", rij: "r", kolom: "k", soort: "hoort bij", omgekeerd: false }]);
    assert.ok(kruis.getState().links[0].aangemaakt);
    assert.equal(ops.length, 1, "de stempel zelf is geen operatie");
    assert.equal(ops[0].args[0].handeling, true);
  } finally {
    af();
    ontkoppelStore("kruis-proef");
  }
});

// ── Hulpjes ───────────────────────────────────────────────────────────

test("stempelUitKop, schoonVia en stempelTekst", () => {
  assert.equal(stempelUitKop({ actor: "x" }), null, "zonder tijd geen stempel");
  assert.deepEqual(stempelUitKop({ actor: "", tijd: "2026-12-12T10:00:00.000Z" }), { door: "", tijdstip: "2026-12-12T10:00:00.000Z" }, "zonder auth: door leeg, niet 'lokaal'");
  assert.equal(schoonVia("a\nb"), "a b");
  assert.equal(schoonVia("x".repeat(90)).length, 80);
  assert.match(stempelTekst({ door: "mark", via: "Claude Code (MCP)", tijdstip: "2026-12-12T10:00:00.000Z" }), /^door mark via Claude Code \(MCP\) op /);
  assert.match(stempelTekst({ door: "", tijdstip: "2026-12-12T10:00:00.000Z" }), /^op /);
  assert.equal(stempelTekst(null), "");
});

test("zonderBewerkers haalt alle stempels weg en laat de rest ongemoeid", () => {
  const s = { door: "mark", tijdstip: "2026-12-12T10:00:00.000Z" };
  const wb = {
    project: { naam: "P" },
    profielen: { p: { elements: { A: { id: "A", aangemaakt: s, gewijzigd: s, data: { aangemaakt: "1999" } } }, diagrams: { d: { id: "d", gewijzigd: s } } } },
    structuur: { mappen: { m: { id: "m", aangemaakt: s } } },
    kruisverbanden: [{ id: "l", aangemaakt: s }],
  };
  const uit = zonderBewerkers(wb);
  assert.equal(heeftStempels(wb), true);
  assert.equal(heeftStempels(uit), false);
  assert.deepEqual(uit.profielen.p.elements.A, { id: "A", data: { aangemaakt: "1999" } }, "een veld dat geen stempel is, blijft");
  assert.equal(uit.project, wb.project, "ongemoeid = hetzelfde object");
  assert.equal(zonderBewerkers(uit), uit);
});
