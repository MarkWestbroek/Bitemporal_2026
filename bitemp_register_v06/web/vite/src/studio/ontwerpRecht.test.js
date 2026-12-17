import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "zustand/vanilla";
import { ontwerpRechtVan, zetOntwerpRecht, magTaalWijzigen, magModelActie, metOntwerpRecht, ONTWERPTALEN } from "./ontwerpRecht.js";
import { koppelModelStore, ontkoppelStore, zetActieWacht, pasOperatieToe, zonderVastleggen, alsAfleiding, abonneer } from "./sync/operaties.js";

afterEach(() => { zetOntwerpRecht(true); zetActieWacht(null); });

test("vanaf ontwerper mag het; modelleur en lezer niet; login uit: wel", () => {
  const van = (rol) => ontwerpRechtVan({ authEnabled: true, gebruiker: { rol } });
  assert.deepEqual(["lezer", "viewer", "modelleur", "ontwerper", "bouwer", "editor", "beheerder", "admin", ""].map(van), [false, false, false, true, true, true, true, true, false]);
  assert.equal(ontwerpRechtVan({ authEnabled: false }), true);
  assert.equal(ontwerpRechtVan(null), false);
});

test("zonder recht: alleen de ontwerptalen dicht, en acties met ontwerp: true weg", () => {
  assert.deepEqual([...ONTWERPTALEN].sort(), ["m3Profiel05", "profielOntwerp05", "transformatie05", "weergave05"]);
  zetOntwerpRecht(false);
  assert.deepEqual(["m3Profiel05", "weergave05", "transformatie05", "diagram05", "bpmnMotor05"].map(magTaalWijzigen), [false, false, false, true, true]);
  assert.deepEqual(["model:m3Profiel05", "model:profielOntwerp05", "model:diagram05", "structuur", "kruis"].map(magModelActie), [false, true, true, true, true]);
  assert.deepEqual(metOntwerpRecht([{ id: "a", ontwerp: true }, { id: "b" }]).map((x) => x.id), ["b"]);
});

test("de grendel: eigen acties doen niets; laden, werk van anderen en afleidingen wel", () => {
  const store = createStore((set) => ({
    elements: {}, diagrams: {},
    addElement: (el) => set((s) => ({ elements: { ...s.elements, [el.id]: el } })),
    patchElementen: ({ zet = {} }) => set((s) => ({ elements: { ...s.elements, ...zet } })),
  }));
  koppelModelStore("m3Profiel05", store);
  const gemeld = [];
  const af = abonneer((op) => gemeld.push(op.op));
  const ids = () => Object.keys(store.getState().elements);
  zetActieWacht(magModelActie);
  zetOntwerpRecht(false);
  store.getState().addElement({ id: "x" });
  store.getState().patchElementen({ zet: { y: { id: "y" } } });
  assert.deepEqual([ids(), gemeld], [[], []]);
  zonderVastleggen(() => store.getState().addElement({ id: "geladen" }));
  assert.equal(pasOperatieToe({ store: "model:m3Profiel05", op: "patchElementen", args: [{ zet: { ander: { id: "ander" } } }] }).ok, true);
  alsAfleiding(() => store.getState().addElement({ id: "afgeleid" }));
  assert.deepEqual(ids(), ["geladen", "ander", "afgeleid"]);
  zetOntwerpRecht(true);
  store.getState().addElement({ id: "z" });
  assert.ok(ids().includes("z"));
  af();
  ontkoppelStore("model:m3Profiel05");
});
