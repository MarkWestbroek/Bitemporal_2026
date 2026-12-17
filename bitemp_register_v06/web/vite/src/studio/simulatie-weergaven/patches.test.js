import { test } from "node:test";
import assert from "node:assert/strict";
import { STEM, paneelStand, paneelVoor } from "./panelen.js";
import { isGewijzigd, leesEigen, maakPatch, naarBestand, patchControls, schrijfEigen, standenVan, STEM_PATCHES, uitBestand } from "./patches.js";
import { VOORBEELDEN } from "../../diagramprofielen/schakeling/voorbeelden/schakelingen.js";
import { simulatieNetlijst } from "../../diagramprofielen/schakeling/simulatie/transient.js";
import { maakLive } from "../../diagramprofielen/schakeling/simulatie/live.js";

const STANDEN = { attack: 0.1, decay: 0.2, sustain: 0.3, release: 0.4, afsnijfrequentie: 0.5, resonantie: 0.6, lfoSnelheid: 0.7, lfoAan: true, schaal: 0.9, stemming: 0.8 };
const nieuwId = (i) => `nieuw${i}`;

test("patch: bewaart de standen van het paneel in procenten, zonder het afstellen", () => {
  const p = maakPatch(STEM, STANDEN, { id: "x", name: "Proef" });
  assert.deepEqual(p.controlState.mod_omnium_stem, { attack: 10, decay: 20, sustain: 30, release: 40, afsnijfrequentie: 50, resonantie: 60, lfoSnelheid: 70, lfoAan: true });
  const { schaal: _a, stemming: _b, ...klank } = STANDEN;
  assert.deepEqual(standenVan(STEM, p), klank);
  assert.equal(isGewijzigd(STEM, p, STANDEN), false);
  assert.equal(isGewijzigd(STEM, p, { ...STANDEN, stemming: 0.1 }), false); // afstellen is geen andere klank
  assert.equal(isGewijzigd(STEM, p, { ...STANDEN, attack: 0.12 }), true);
  assert.equal(isGewijzigd(STEM, p, { ...STANDEN, lfoAan: false }), true);
});

test("patch: het bestand gaat heen en terug, en een kopie van een vaste patch is niet vast", () => {
  const p = maakPatch(STEM, STANDEN, { id: "x", name: "Proef", uit: STEM_PATCHES[0] });
  assert.equal(p.vast, undefined);
  assert.equal(p.description, STEM_PATCHES[0].description);
  const d = naarBestand(STEM, p);
  assert.equal(d.version, 2);
  assert.equal(d.modules[0].typeId, d.moduleTypes[0].id);
  assert.deepEqual(d.patches[0].rackIds, [d.racks[0].id]);
  assert.equal(d.racks[0].slots[0].moduleId, d.modules[0].id);
  const [terug] = uitBestand(STEM, JSON.stringify(d), nieuwId);
  assert.equal(terug.id, "nieuw0");
  assert.deepEqual(standenVan(STEM, terug), standenVan(STEM, p));
});

test("patch: uit MusicBrain met andere id's, een tweede module en een kabel; bewaren en exporteren houdt dat alles", () => {
  const d = naarBestand(STEM, maakPatch(STEM, STANDEN, { id: "x", name: "Proef" }));
  const mb = JSON.parse(JSON.stringify(d).replaceAll("mod_omnium_stem", "mod_42").replaceAll("rack_omnium_stem", "rack_7"));
  mb.moduleTypes.push({ id: "midiIn" }, { id: "ongebruikt" });
  mb.modules.push({ id: "mod_midi", typeId: "midiIn" }, { id: "los", typeId: "ongebruikt" });
  mb.racks[0].slots.push({ id: "s2", moduleId: "mod_midi", row: 0, hpOffset: 40 });
  mb.patches[0] = { ...mb.patches[0], tempo: 93, connections: [{ id: "c1", from: { moduleId: "mod_midi", portId: "gate" }, to: { moduleId: "mod_42", portId: "gate" } }], controlState: { ...mb.patches[0].controlState, mod_midi: { channel: 3 } } };
  mb.patches.push({ id: "anders", name: "Zonder stem", rackIds: [], controlState: { los: { a: 1 } } });
  const binnen = uitBestand(STEM, JSON.stringify(mb), nieuwId);
  assert.equal(binnen.length, 1);
  assert.equal(standenVan(STEM, binnen[0]).attack, 0.1);
  const uit = naarBestand(STEM, maakPatch(STEM, { ...STANDEN, attack: 0.5 }, { id: "y", name: "Nieuw", uit: binnen[0] }));
  assert.equal(uit.patches[0].controlState.mod_42.attack, 50);
  assert.deepEqual(uit.patches[0].controlState.mod_midi, { channel: 3 });
  assert.equal(uit.patches[0].tempo, 93);
  assert.equal(uit.patches[0].connections.length, 1);
  assert.equal("omhulsel" in uit.patches[0], false);
  assert.deepEqual(uit.modules.map((m) => m.id), ["mod_42", "mod_midi"]);
  assert.deepEqual(uit.moduleTypes.map((t) => t.id), ["omnium-stem", "midiIn"]);
});

test("patch: een verkeerd bestand geeft een begrijpelijke melding; onzin in een stand telt niet", () => {
  assert.throws(() => uitBestand(STEM, "{", nieuwId), /geen geldige JSON/);
  assert.throws(() => uitBestand(STEM, "{}", nieuwId), /MusicBrain/);
  assert.throws(() => uitBestand(STEM, JSON.stringify({ version: 2, modules: [], patches: [{ id: "a" }] }), nieuwId), /gebruikt de module Stem/);
  assert.deepEqual(standenVan(STEM, { id: "a", name: "a", controlState: { mod_omnium_stem: { attack: 900, decay: "hard", sustain: null, lfoAan: 1 } } }), { attack: 1 });
});

test("patch: de eigen lijst staat in de opslag; kapotte opslag geeft een lege lijst", () => {
  const doos = new Map(), opslag = { getItem: (k) => doos.get(k) ?? null, setItem: (k, v) => doos.set(k, v) };
  assert.deepEqual(leesEigen(STEM, opslag), []);
  const p = maakPatch(STEM, STANDEN, { id: "x", name: "Proef" });
  schrijfEigen(STEM, [p], opslag);
  assert.deepEqual(leesEigen(STEM, opslag), [p]);
  for (const k of doos.keys()) doos.set(k, "{kapot");
  assert.deepEqual(leesEigen(STEM, opslag), []);
});

test("patch: elke patch van de Studio zet alle controls, klinkt op een noot, en doet wat zijn naam zegt", () => {
  const v = VOORBEELDEN.find((x) => x.id === "stem"), { controls, poorten } = paneelVoor(v.elements, v.diagram.nodes.map((n) => n.elementId));
  const speel = (patch, mod = 0) => {
    const stand = Object.fromEntries(Object.entries(standenVan(STEM, patch)).map(([id, w]) => [controls[id], typeof w === "number" ? { pos: paneelStand(STEM.controls[id], w) } : { dicht: w }]));
    const n = simulatieNetlijst(v.elements, { duur: 1, stand }), k = (p) => n.knoopVan[poorten[p]];
    const t = n.tekst.replace(/^\.save/m, `VGATE ${k("gate")} 0 PULSE(0 15 0.02 1u 1u 1 100)\nVCV ${k("cv")} 0 DC 0\nVMOD ${k("mod")} 0 DC ${mod}\n.save`);
    const y = maakLive(t, { knopen: [k("uit")], stap: 1 / 48000 }).verder(72000)[`v(${k("uit").toLowerCase()})`];
    // Effectieve waarde (zonder gelijkspanning) en helderheid per 50 ms.
    return Array.from({ length: 30 }, (_, b) => { let m = 0, a = 0, h = 0; const z = y.slice(b * 2400, (b + 1) * 2400); for (const w of z) m += w / 2400; for (let i = 1; i < 2400; i++) { a += (z[i] - m) ** 2; h += (z[i] - z[i - 1]) ** 2; } return { rms: Math.sqrt(a / 2400), helder: Math.sqrt(h / Math.max(a, 1e-9)) }; });
  };
  const u = Object.fromEntries(STEM_PATCHES.map((p) => {
    assert.deepEqual(Object.keys(standenVan(STEM, p)).sort(), patchControls(STEM).sort(), p.name);
    const r = speel(p, p.id.endsWith("wobbel") ? 5 : 0);
    assert.ok(Math.max(...r.map((x) => x.rms)) > 0.5, `${p.name} is te horen`);
    return [p.name, r];
  }));
  const rms = (naam, s) => u[naam][Math.round(s * 20)].rms;
  // De toets gaat neer op 0,02 s en los op 1,02 s.
  assert.ok(rms("Pluk", 0.9) < 0.1 * rms("Pluk", 0.05), "Pluk sterft uit terwijl je vasthoudt");
  assert.ok(rms("Zwelling", 0.1) < 0.5 * rms("Zwelling", 0.9), "Zwelling komt langzaam op");
  assert.ok(rms("Zwelling", 1.2) > 0.3 * rms("Zwelling", 0.9), "en sterft langzaam uit");
  assert.ok(rms("Orgel", 1.2) < 0.05 * rms("Orgel", 0.9), "Orgel is meteen uit");
  assert.ok(u.Bas[4].helder < 0.6 * u.Orgel[4].helder, "Bas is donkerder dan Orgel");
  const w = u.Wobbel.slice(4, 20).map((x) => x.helder);
  assert.ok(Math.max(...w) > 1.5 * Math.min(...w), "Wobbel beweegt");
});
