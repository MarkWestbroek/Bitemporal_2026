// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artefactSleutel, knoppenVan, metStanden, knopLog, naarSchuif, vanSchuif, binnen, werkletTekst } from "./simulatieSoftware.js";

const bronnen = () => ({
  SW_U1: {
    onderdeel: "U1", element: "e1", opties: { naam: "SW_U1", knoppen: { attack: 10 } },
    knoppen: [
      { id: "attack", sleutel: "e1#attack", waarde: 10, soort: "knop", bereik: [1, 2000], eenheid: "ms" },
      { id: "loop", sleutel: "e1#loop", waarde: 0, soort: "schakelaar", bereik: [0, 1] },
      { id: "curve", sleutel: "e1#curve", waarde: 0.5, soort: "knop" },
    ],
  },
});

test("artefact: de sleutel is de bron met de versie", () => {
  assert.equal(artefactSleutel({ bron: "build/x.wasm", versie: "abc" }), "build/x.wasm@abc");
  assert.equal(artefactSleutel({ bron: "build/x.wasm" }), "build/x.wasm");
});

test("knoppen: op een rij met hun onderdeel; de stand van het scherm wint en blijft binnen het bereik", () => {
  const k = knoppenVan(bronnen(), { "e1#attack": 5000, "e1#curve": 3 });
  assert.deepEqual(k.map((x) => [x.subckt, x.onderdeel, x.id, x.waarde]), [["SW_U1", "U1", "attack", 2000], ["SW_U1", "U1", "loop", 0], ["SW_U1", "U1", "curve", 3]]);
  assert.equal(binnen({}, 7), 7);
});

test("metStanden: de module begint met de knoppen zoals je ze had gezet, zonder het origineel te raken", () => {
  const b = bronnen();
  const uit = metStanden(b, { "e1#loop": 1, "e1#attack": 0.2 });
  assert.deepEqual(uit.SW_U1.opties.knoppen, { attack: 1, loop: 1 });
  assert.equal(uit.SW_U1.knoppen[0].waarde, 1);
  assert.deepEqual(b.SW_U1.opties.knoppen, { attack: 10 });
});

test("schuif: logaritmisch bij een groot bereik boven nul, anders lineair; heen en terug", () => {
  const [attack, loop, curve] = bronnen().SW_U1.knoppen;
  assert.equal(knopLog(attack), true);
  assert.equal(knopLog(loop), false);
  assert.equal(knopLog(curve), false);
  assert.equal(vanSchuif(attack, 0), 1);
  assert.equal(vanSchuif(attack, 1), 2000);
  assert.ok(Math.abs(vanSchuif(attack, 0.5) - Math.sqrt(2000)) < 0.1);
  assert.ok(Math.abs(naarSchuif(attack, vanSchuif(attack, 0.3)) - 0.3) < 0.01);
  assert.equal(vanSchuif(loop, 0.5), 0.5);
});

test("worklet: de laag als tekst staat op zichzelf en maakt uit platte bronnen en bytes de code van een onderdeel", () => {
  const map = new URL("../../diagramprofielen/schakeling/", import.meta.url);
  const tekst = werkletTekst(readFileSync(new URL("simulatie/toestandsmodel/software.js", map), "utf8"), readFileSync(new URL("softwareBron.js", map), "utf8"));
  assert.doesNotMatch(tekst, /^\s*(import|export)\s/m);
  const g = /** @type {any} */ (globalThis);
  delete g.softwareUitBronnen;
  new Function(tekst)();
  assert.equal(typeof g.softwareUitBronnen, "function");
  // Een artefact dat ontbreekt: geen fout, wel een melding.
  const uit = g.softwareUitBronnen({ SW_U1: { onderdeel: "U1", artefact: { bron: "x.wasm" }, opties: {} } }, () => null);
  assert.deepEqual(Object.keys(uit.chips), []);
  assert.match(uit.meldingen[0].reden, /niet geladen/);
  // Met de echte envelop van MusicBrain, als die er is: de code staat klaar onder de naam van het subcircuit.
  const wasm = process.env.MMB_WASM_DIR ? `${process.env.MMB_WASM_DIR}/tp_mmb_ahdsr.wasm` : "";
  let bytes = null;
  try { bytes = wasm ? readFileSync(wasm) : null; } catch { bytes = null; }
  if (bytes) {
    const echt = g.softwareUitBronnen({ SW_U1: { onderdeel: "U1", artefact: { bron: "ahdsr.wasm" }, opties: { poorten: ["gate", "cv_out"], knoppen: { attack: 5 } } } }, () => bytes);
    assert.deepEqual(echt.meldingen, []);
    assert.equal(typeof echt.extern.SW_U1, "function");
    assert.equal(echt.software.SW_U1.knoppen.find((/** @type {any} */ k) => k.id === "attack").waarde, 5);
  }
  delete g.softwareUitBronnen;
});
