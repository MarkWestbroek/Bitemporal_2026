// softwareOnderdeel.test.js — een onderdeel waarvan het gedrag code is (Schakeling 1.71.0).
// De module is nagebootst in JavaScript (zelfde exports als een WASM-module met het ABI van MusicBrain):
// er staat geen binair bestand in de repo.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/softwareOnderdeel.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { naarSpice } from "./spice.js";
import { softwareOnderdelen, leesSoftwareInstelling, softwareRef } from "./softwareOnderdeel.js";
import { softwareUitBronnen } from "./softwareBron.js";
import { simulatieStand } from "./simulatieStand.js";
import { leidAf, maakKern } from "./simulatie/toestandsmodel/index.js";

const FS = 48000;

/**
 * 1 kHz, blok 1. Ingangen `gate` (gate) en `niveau` (cv); uitgangen `tel` (cv) en `poort` (gate); knop
 * `stap`. Elke tik met de gate hoog telt `tel` er stap bij (met een kabel op niveau: stap × niveau).
 */
function nepModule() {
  return {
    exemplaar() {
      const memory = { buffer: new ArrayBuffer(8192) };
      const u8 = new Uint8Array(memory.buffer), f32 = new Float32Array(memory.buffer);
      let vrij = 16;
      const tekst = (s) => { const p = vrij; for (const c of s) u8[vrij++] = c.charCodeAt(0); u8[vrij++] = 0; return p; };
      const type = tekst("tp_nep_teller"), inId = [tekst("gate"), tekst("niveau")], uitId = [tekst("tel"), tekst("poort")], knopId = tekst("stap");
      const inPtr = [1024, 2048], uitPtr = [4096, 5120], verbonden = [0, 0];
      let n = 0, stap = 0.01;
      return {
        memory,
        mmb_type_id: () => type, mmb_native_rate: () => 1000, mmb_block: () => 1,
        mmb_num_inputs: () => 2, mmb_input_id: (i) => inId[i], mmb_input_kind: (i) => [2, 1][i], mmb_input_ptr: (i) => inPtr[i],
        mmb_input_connected: (i, c) => { verbonden[i] = c; },
        mmb_num_outputs: () => 2, mmb_output_id: (i) => uitId[i], mmb_output_kind: (i) => [1, 2][i], mmb_output_ptr: (i) => uitPtr[i],
        mmb_num_controls: () => 1, mmb_control_id: () => knopId, mmb_control_value: () => stap, mmb_set_control: (_i, v) => { stap = v; },
        mmb_init: () => {},
        mmb_render: (frames) => {
          for (let k = 0; k < frames; ++k) {
            const hoog = f32[inPtr[0] / 4 + k] >= 0.5;
            if (hoog) n += stap * (verbonden[1] ? f32[inPtr[1] / 4 + k] : 1);
            f32[uitPtr[0] / 4 + k] = n; f32[uitPtr[1] / 4 + k] = hoog ? 1 : 0;
          }
        },
      };
    },
  };
}

const AAN = { 1: ["GATE", "G"], 2: ["TEL", "UIT"], 3: ["VDD", "P5"], 4: ["VSS", "GND"] };
const DEF = { software: "build/wasm/tp_nep_teller.wasm", softwareRepo: "voorbeeld/firmware", softwareVersie: "abc1234" };

/** Een schakeling met één onderdeel U1 (pootjes {nummer: [naam, net]}) en zijn definitie. */
function schakeling(aan = AAN, defData = DEF, onderdeelData = {}) {
  /** @type {Record<string, any>} */
  const E = {};
  for (const n of new Set(Object.values(aan).map(([, net]) => net))) E[n] = { id: n, naam: n, elementType: n === "GND" ? "aarde" : "net", data: {} };
  E.def = { id: "def", naam: "Teller (software)", elementType: "onderdeeldefinitie", data: { ...defData }, compartimenten: [] };
  E.U1 = { id: "U1", naam: "U1", elementType: "ic", data: { waarde: "Teller", definitie: "def", ...onderdeelData } };
  for (const [nummer, [naam, net]] of Object.entries(aan)) {
    const p = `U1_p${nummer}`;
    E[p] = { id: p, naam, elementType: "pootje", data: { randVan: "U1", nummer } };
    E[`${p}_d`] = { id: `${p}_d`, elementType: "draad", source: p, target: net };
  }
  return E;
}
/** De netlijst met een gate van 10 tot 60 ms, de voeding en een last. */
const metBronnen = (tekst) => tekst.replace(/\.end\n$/, "Vg G 0 PULSE(0 5 10m 1u 1u 50m 1)\nVdd P5 0 DC 5\nRL UIT 0 1Meg\n.end\n");
/** De eindstand van UIT na 100 ms in de live kern. */
function live(E, artefactVan = () => nepModule()) {
  const tekst = metBronnen(naarSpice(E).tekst);
  const sw = softwareOnderdelen(E, tekst, artefactVan);
  const kern = maakKern(leidAf(tekst, { fs: FS, uitgangen: ["UIT"], chips: sw.chips }), { extern: sw.extern });
  assert.ok(kern.werkpunt());
  const y = new Float64Array(FS / 10);
  kern.blok(y.length, y);
  return { eind: y[y.length - 1], sw };
}

test("in de netlijst is een softwareonderdeel een subcircuit met zijn pootjes, vdd en vss en een plaatshouder per pootje", () => {
  const uit = naarSpice(schakeling());
  assert.deepEqual(uit.overgeslagen, []);
  assert.match(uit.tekst, /^\.subckt SW_U1 gate tel vdd vss$/m);
  assert.match(uit.tekst, /^Rgate gate vss 1G$/m);
  assert.match(uit.tekst, /^Rtel tel vss 1G$/m);
  assert.match(uit.tekst, /^XU1 G UIT P5 0 SW_U1$/m);
  assert.deepEqual(uit.kaart, ["U1: software build/wasm/tp_nep_teller.wasm @ abc1234 (rekent alleen live)"]);
  // Een eigen modeltekst in de definitie gaat voor: dan is het een gewoon subcircuit.
  const eigen = naarSpice(schakeling(AAN, { ...DEF, sim: { pins: "1=gate 2=tel 3=vdd 4=vss" }, simModel: ".subckt EIGEN gate tel vdd vss\nR1 gate vss 1Meg\n.ends" }));
  assert.match(eigen.tekst, /^XU1 G UIT P5 0 EIGEN$/m);
});

test("zonder pootjes, of met twee pootjes met dezelfde naam, doet het onderdeel niet mee en zegt de vertaler waarom", () => {
  assert.match(naarSpice(schakeling({ 3: ["VDD", "P5"], 4: ["VSS", "GND"] })).overgeslagen[0].reden, /zonder pootjes/);
  assert.match(naarSpice(schakeling({ 1: ["GATE", "G"], 2: ["gate", "UIT"] })).overgeslagen[0].reden, /twee keer/);
});

test("ngspice leest de netlijst: de uitgang staat daar stil", async () => {
  const tekst = metBronnen(naarSpice(schakeling()).tekst).replace(/\.end\n$/, ".tran 1m 100m\n.end\n");
  const { Simulation } = await import("eecircuit-engine");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(tekst.replace(/[^\x09\x0a\x20-\x7e]/g, "-"));
  const r = await sim.runSim();
  const v = r.data.find((d) => d.name.toLowerCase() === "v(uit)").values;
  assert.ok(v.length > 50);
  assert.ok(Math.abs(v[v.length - 1]) < 1e-6);
});

test("live rekent de code: pootjes op naam aan de poorten van de module, de tik uit de module", () => {
  const { eind, sw } = live(schakeling());
  assert.deepEqual(sw.meldingen, []);
  assert.deepEqual(Object.keys(sw.chips), ["SW_U1"]);
  assert.equal(sw.chips.SW_U1.tik, 1000);
  assert.deepEqual(sw.chips.SW_U1.lees, ["gate"]);
  assert.deepEqual(sw.chips.SW_U1.uit, ["tel"]);
  // 50 tikken met de gate hoog, elk 0,01.
  assert.ok(Math.abs(eind - 0.5) < 1e-3, `eindstand ${eind}`);
  const b = sw.bronnen.SW_U1;
  assert.deepEqual([b.onderdeel, b.type, b.tik, b.artefact.versie], ["U1", "tp_nep_teller", 1000, "abc1234"]);
  assert.deepEqual(b.poorten, [{ pootje: "gate", poort: "gate", soort: "gate", richting: "in" }, { pootje: "tel", poort: "tel", soort: "cv", richting: "uit" }]);
});

test("de instelling van de definitie: schaal, bits en bereik van de uitgang, en een pootje met een andere naam dan de poort", () => {
  const E = schakeling({ 1: ["TRIG", "G"], 2: ["CV", "UIT"], 3: ["VDD", "P5"], 4: ["VSS", "GND"] }, { ...DEF, softwareInstelling: "trig: poort=gate\ncv: poort=tel schaal=5 bits=4 bereik=0..5" });
  const { eind, sw } = live(E);
  assert.deepEqual(sw.meldingen, []);
  // 0,5 × 5 = 2,5 V; een DAC van 4 bits over 0–5 V kent stappen van 1/3 V: 2,333 of 2,667.
  const stap = (eind * 15) / 5;
  assert.ok(Math.abs(stap - Math.round(stap)) < 1e-3 && Math.abs(eind - 2.5) < 0.2, `eindstand ${eind}`);
  assert.deepEqual(sw.bronnen.SW_U1.opties.dac, { tel: { bits: 4, bereik: [0, 5] } });
});

test("de knoppen van een onderdeel staan in zijn Sim.Params; het scherm kan ze daarna verdraaien", () => {
  const { eind, sw } = live(schakeling(AAN, DEF, { sim: { params: "stap=0.02" } }));
  assert.ok(Math.abs(eind - 1) < 1e-3, `eindstand ${eind}`);
  assert.deepEqual(sw.bronnen.SW_U1.knoppen, [{ id: "stap", sleutel: "U1#stap", waarde: 0.02, soort: "knop" }]);
  assert.equal(typeof sw.software.SW_U1.zetKnop, "function");
});

test("bereik en eenheid van een knop staan in de instelling; een stand erbuiten wordt de grens, met een melding", () => {
  const inst = "knop stap: bereik=0.001..0.015 eenheid=V/tik\nknop weg: schakelaar";
  const { eind, sw } = live(schakeling(AAN, { ...DEF, softwareInstelling: inst }, { sim: { params: "stap=0.02" } }));
  assert.deepEqual(sw.bronnen.SW_U1.knoppen, [{ id: "stap", sleutel: "U1#stap", waarde: 0.015, soort: "knop", bereik: [0.001, 0.015], eenheid: "V/tik" }]);
  assert.ok(Math.abs(eind - 0.75) < 1e-3, `eindstand ${eind}`);
  assert.deepEqual(sw.meldingen.map((m) => m.reden), [
    "instelling: de module tp_nep_teller heeft geen knop weg; ze heeft stap",
    "knop stap staat op 0.02, buiten zijn bereik 0.001 tot 0.015; hij rekent met 0.015",
  ]);
  // Zonder ingestelde stand: de beginstand uit de module, met het bereik erbij.
  const zonder = live(schakeling(AAN, { ...DEF, softwareInstelling: "knop stap: bereik=0..1" })).sw;
  assert.deepEqual(zonder.bronnen.SW_U1.knoppen, [{ id: "stap", sleutel: "U1#stap", waarde: 0.01, soort: "knop", bereik: [0, 1] }]);
});

test("een worklet maakt uit de bronnen (platte gegevens) en de bytes dezelfde chips en code", () => {
  const E = schakeling(AAN, { ...DEF, softwareInstelling: "tel: schaal=5" }, { sim: { params: "stap=0.02" } });
  const tekst = metBronnen(naarSpice(E).tekst);
  const eerst = softwareOnderdelen(E, tekst, () => nepModule());
  // Wat naar de worklet gaat: alleen wat JSON overleeft.
  const bronnen = JSON.parse(JSON.stringify(eerst.bronnen));
  assert.deepEqual(bronnen, eerst.bronnen);
  const daar = softwareUitBronnen(bronnen, () => nepModule());
  assert.deepEqual(daar.meldingen, []);
  assert.deepEqual(daar.chips, eerst.chips);
  const kern = maakKern(leidAf(tekst, { fs: FS, uitgangen: ["UIT"], chips: daar.chips }), { extern: daar.extern });
  assert.ok(kern.werkpunt());
  const y = new Float64Array(FS / 10);
  kern.blok(y.length, y);
  // 50 tikken × 0,02 × 5 V.
  assert.ok(Math.abs(y[y.length - 1] - 5) < 5e-3, `eindstand ${y[y.length - 1]}`);
  // Zonder bytes: een melding, geen fout.
  assert.match(softwareUitBronnen(bronnen, () => null).meldingen[0].reden, /is niet geladen/);
});

test("wat niet lukt wordt een melding, nooit een fout; het onderdeel staat dan stil", () => {
  const E = schakeling();
  const tekst = naarSpice(E).tekst;
  let r = softwareOnderdelen(E, tekst, () => null);
  assert.deepEqual(r.chips, {});
  assert.match(r.meldingen[0].reden, /tp_nep_teller\.wasm \(abc1234\) is niet geladen/);
  assert.deepEqual([r.meldingen[0].subckt, r.meldingen[0].onderdeel], ["SW_U1", "U1"]);
  // Bytes die geen module zijn.
  r = softwareOnderdelen(E, tekst, () => new Uint8Array([1, 2, 3]));
  assert.deepEqual(r.chips, {});
  assert.equal(r.meldingen.length, 1);
  // Een pootje waar de module geen poort voor heeft.
  const mis = schakeling({ 1: ["GATE", "G"], 2: ["CV", "UIT"], 3: ["VSS", "GND"] });
  r = softwareOnderdelen(mis, naarSpice(mis).tekst, () => nepModule());
  assert.deepEqual(r.chips, {});
  assert.match(r.meldingen[0].reden, /geen poort voor cv; ze heeft gate, niveau, tel, poort/);
  // Een andere netlijst: het onderdeel draait niet mee.
  assert.deepEqual(softwareOnderdelen(E, "ander\nR1 a 0 1k\n.end\n", () => nepModule()).meldingen, []);
  // De verwijzing die de aanroeper krijgt.
  const gevraagd = [];
  softwareOnderdelen(E, tekst, (ref) => { gevraagd.push(ref); return nepModule(); });
  assert.deepEqual(gevraagd, [{ bron: DEF.software, repo: DEF.softwareRepo, versie: DEF.softwareVersie }]);
});

test("leesSoftwareInstelling: per pootje en voor het hele onderdeel, met fouten in gewone taal", () => {
  const i = leesSoftwareInstelling("CV: schaal=5 bits=12 bereik=-5..5  # de omhullende\ndrempel=1,5 hoog=3.3 uitWeerstand=1000\nin: bits=10\nrommel");
  assert.deepEqual(i.pootjes.cv, { schaal: 5, bits: 12, bereik: [-5, 5] });
  assert.deepEqual([i.drempel, i.hoog, i.uitWeerstand], [1.5, 3.3, 1000]);
  assert.deepEqual(i.fouten, ["in: bits en bereik horen bij elkaar", "niet te lezen: rommel"]);
  const k = leesSoftwareInstelling("knop Attack: bereik=1..2000 eenheid=ms\nknop loop: schakelaar\nknop sustain: bereik=1..0\nknop x: kleur=rood");
  assert.deepEqual(k.knoppen.attack, { bereik: [1, 2000], eenheid: "ms" });
  assert.deepEqual(k.knoppen.loop, { schakelaar: true, bereik: [0, 1] });
  assert.deepEqual(k.fouten, ["bereik=1..0: de laagste waarde moet kleiner zijn dan de hoogste", "knop x: kleur=rood ken ik niet (bereik, eenheid, schakelaar)"]);
  assert.equal(softwareRef({ data: {} }), null);
});

test("de inspector zegt dat het onderdeel uit software rekent, en alleen live", () => {
  const E = schakeling();
  const s = simulatieStand(E.U1, E);
  assert.equal(s?.waarde, "software build/wasm/tp_nep_teller.wasm @ abc1234 · alleen live");
  assert.equal(s?.live, true);
});
