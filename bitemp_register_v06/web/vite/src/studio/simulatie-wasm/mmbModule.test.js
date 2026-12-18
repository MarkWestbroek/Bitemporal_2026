import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { MmbModule, MmbBron, MmbSpeler, laadModule, beschrijf, bereikVan, meetSnelheid, klavierIngangen } from "./mmbModule.js";
import { PROCESSOR } from "./wasmGeluid.js";

/**
 * Een module in gewoon JavaScript met dezelfde interface: één audio-ingang, één cv-ingang, één
 * uitgang en een control `gain`. uit = in × gain + cv (als er iets op de cv-ingang zit).
 */
function nepModule({ rate = 1000, blok = 4 } = {}) {
  const buffer = new ArrayBuffer(4096);
  const u8 = new Uint8Array(buffer), f32 = new Float32Array(buffer);
  const tekst = (p, s) => { for (let i = 0; i < s.length; i++) u8[p + i] = s.charCodeAt(i); u8[p + s.length] = 0; return p; };
  const namen = { type: tekst(0, "nep_gain"), in: tekst(16, "in"), cv: tekst(24, "cv"), out: tekst(32, "out"), gain: tekst(40, "gain") };
  const IN = 256, CV = 512, OUT = 768;
  const staat = { gain: 0.5, verbonden: [0, 0], init: 0, blokken: 0 };
  return {
    staat,
    memory: { buffer },
    mmb_init: () => { staat.init++; },
    mmb_type_id: () => namen.type,
    mmb_native_rate: () => rate,
    mmb_block: () => blok,
    mmb_num_inputs: () => 2,
    mmb_input_id: (i) => [namen.in, namen.cv][i],
    mmb_input_kind: (i) => [0, 1][i],
    mmb_input_ptr: (i) => [IN, CV][i],
    mmb_input_connected: (i, c) => { staat.verbonden[i] = c; },
    mmb_num_outputs: () => 1,
    mmb_output_id: () => namen.out,
    mmb_output_kind: () => 0,
    mmb_output_ptr: () => OUT,
    mmb_num_controls: () => 1,
    mmb_control_id: () => namen.gain,
    mmb_control_value: () => staat.gain,
    mmb_set_control: (i, v) => { if (i === 0) staat.gain = v; },
    mmb_render: (n) => {
      staat.blokken++;
      for (let k = 0; k < n; k++) f32[OUT / 4 + k] = f32[IN / 4 + k] * staat.gain + (staat.verbonden[1] ? f32[CV / 4 + k] : 0);
    },
  };
}

test("module: ze beschrijft zichzelf — type, klok, poorten met hun soort en controls met hun beginwaarde", () => {
  const ex = nepModule();
  const m = new MmbModule(ex);
  assert.equal(ex.staat.init, 1);
  assert.deepEqual(beschrijf(m), {
    typeId: "nep_gain", rate: 1000, blok: 4,
    ingangen: [{ id: "in", soort: "audio" }, { id: "cv", soort: "cv" }],
    uitgangen: [{ id: "out", soort: "audio" }],
    controls: [{ id: "gain", waarde: 0.5 }],
  });
  m.zetControl(0, 2);
  assert.equal(ex.staat.gain, 2);
  m.zetControl(0, NaN); // geen getal: de stand blijft
  m.zetControl(7, 1); // bestaat niet
  assert.equal(m.controls[0].waarde, 2);
});

test("speler: op de klok van de module komt de invoer er per blok doorheen, met de stand van de control", () => {
  const ex = nepModule();
  const m = new MmbModule(ex);
  const s = new MmbSpeler(m, new MmbBron({ soort: "zaagtand", f: 250, ampl: 1 }), { ingang: 0, uitgang: 0, rate: 1000 });
  assert.deepEqual(ex.staat.verbonden, [1, 0]);
  // Zaagtand van 250 Hz op 1 kHz: −0,5 0 0,5 −1, maal gain 0,5. Het eerste monster is de aanloop (0).
  const uit = Array.from({ length: 9 }, () => +s.monster().toFixed(3));
  assert.deepEqual(uit, [0, -0.25, 0, 0.25, -0.5, -0.25, 0, 0.25, -0.5]);
  assert.equal(ex.staat.blokken, 3); // negen monsters, vier per blok
  m.zetControl(0, 0);
  for (let k = 0; k < 4; k++) s.monster(); // het lopende blok uit
  assert.equal(+s.monster().toFixed(3), 0);
});

test("speler: een andere klok van de geluidskaart rekent lineair om, en een vaste waarde zet een cv-ingang", () => {
  const ex = nepModule({ rate: 1000, blok: 4 });
  const m = new MmbModule(ex);
  const s = new MmbSpeler(m, new MmbBron({ soort: "geen" }), { ingang: 0, uitgang: 0, rate: 2000 });
  s.zetVast(1, 3);
  assert.deepEqual(ex.staat.verbonden, [1, 1]);
  // Twee keer zo snel uitlezen: elk monster van de module telt twee keer, met de helft ertussen.
  const uit = Array.from({ length: 6 }, () => +s.monster().toFixed(2));
  assert.deepEqual(uit, [0, 1.5, 3, 3, 3, 3]);
  assert.equal(ex.staat.blokken, 1);
  s.zetVast(1, null);
  assert.deepEqual(ex.staat.verbonden, [1, 0]);
  s.kiesIngang(-1);
  assert.deepEqual(ex.staat.verbonden, [0, 0]);
});

test("bron: ruis blijft binnen de amplitude en is geen stilte; geen is op de grondruis na stilte", () => {
  const buf = new Float32Array(2000);
  new MmbBron({ soort: "ruis", ampl: 0.5 }).vul(buf, 44100);
  assert.ok(buf.every((v) => Math.abs(v) <= 0.5 + 1e-6));
  assert.ok(Math.sqrt(buf.reduce((a, v) => a + v * v, 0) / buf.length) > 0.2);
  new MmbBron({ soort: "geen" }).vul(buf, 44100);
  assert.ok(buf.every((v) => Math.abs(v) <= 1e-6));
});

test("bron: blok en sinus op de klok van de module", () => {
  const buf = new Float32Array(4);
  new MmbBron({ soort: "blok", f: 250, ampl: 1 }).vul(buf, 1000);
  assert.deepEqual([...buf].map((v) => Math.round(v * 1000) / 1000 + 0), [1, -1, -1, 1]);
  new MmbBron({ soort: "sinus", f: 250, ampl: 1 }).vul(buf, 1000);
  assert.deepEqual([...buf].map((v) => Math.round(v * 1000) / 1000 + 0), [1, 0, -1, 0]);
});

test("klavier: de ingangen voor toonhoogte en gate, op naam en anders de eerste gate", () => {
  const acid = { ingangen: [{ id: "voct", soort: "cv" }, { id: "gate", soort: "gate" }, { id: "accent", soort: "gate" }, { id: "cutoff_cv", soort: "cv" }] };
  assert.deepEqual(klavierIngangen(acid), { voct: 0, gate: 1 });
  assert.deepEqual(klavierIngangen({ ingangen: [{ id: "accent", soort: "gate" }, { id: "in", soort: "audio" }] }), { voct: -1, gate: 0 });
  assert.deepEqual(klavierIngangen({ ingangen: [{ id: "in", soort: "audio" }, { id: "cv", soort: "cv" }] }), { voct: -1, gate: -1 });
});

test("laden: een leeg bestand, iets anders dan WASM en een WASM zonder de interface krijgen elk hun eigen zin", () => {
  assert.throws(() => laadModule(new Uint8Array(0)), /leeg/);
  assert.throws(() => laadModule(new Uint8Array([1, 2, 3, 4])), /geen WASM-bestand/);
  // De kleinste geldige WASM: alleen de kop. Die biedt niets aan.
  assert.throws(() => laadModule(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0])), /geen module van MusicBrain: memory/);
  // Een module die een functie van buiten vraagt (import "env" "f"), wordt geweigerd.
  const metImport = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, 9, 1, 3, 0x65, 0x6e, 0x76, 1, 0x66, 0, 0]);
  assert.throws(() => laadModule(metImport), /vraagt functies van buiten \(env\.f\)/);
});

test("bereik van een schuif: geraden uit de beginwaarde", () => {
  assert.deepEqual(bereikVan({ id: "cutoff", waarde: 2000 }), { min: 20, max: 20000, log: true });
  assert.deepEqual(bereikVan({ id: "q", waarde: 0.3 }), { min: 0, max: 1 });
  assert.deepEqual(bereikVan({ id: "cv_amt", waarde: 2 }), { min: 0, max: 8 });
  assert.deepEqual(bereikVan({ id: "tune", waarde: -2 }), { min: -8, max: 8 });
});

test("worklet: de tekst van de processor is geldige code en neemt de klassen mee", () => {
  const geregistreerd = {};
  // eslint-disable-next-line no-new-func
  new Function("AudioWorkletProcessor", "registerProcessor", "sampleRate", PROCESSOR)(class {}, (naam, klasse) => { geregistreerd[naam] = klasse; }, 48000);
  assert.equal(typeof geregistreerd["omnium-wasm-module"], "function");
});

// De echte modules staan niet in deze repo. Wie ze heeft, wijst ze aan met MMB_WASM_DIR
// (bij MusicBrain: editor/public/wasm); zonder die map slaat deze test over.
const MAP = process.env.MMB_WASM_DIR;
test("echte module: het MS-20-filter laat bij een lage afsnijfrequentie minder ruis door dan bij een hoge", { skip: !MAP || !fs.existsSync(path.join(MAP, "tp_mmb_ms20.wasm")) }, () => {
  const bytes = fs.readFileSync(path.join(MAP, "tp_mmb_ms20.wasm"));
  const sterkte = (cutoff) => {
    const m = laadModule(bytes);
    assert.equal(m.typeId, "tp_mmb_ms20");
    m.zetControl(m.controls.findIndex((c) => c.id === "cutoff"), cutoff);
    const s = new MmbSpeler(m, new MmbBron({ soort: "ruis", ampl: 0.5 }), { ingang: 0, uitgang: 0, rate: 48000 });
    let som = 0;
    for (let k = 0; k < 48000; k++) som += s.monster() ** 2;
    return Math.sqrt(som / 48000);
  };
  const laag = sterkte(200), hoog = sterkte(8000);
  assert.ok(laag > 0.005 && hoog > 2 * laag, `laag ${laag}, hoog ${hoog}`);
  assert.ok(meetSnelheid(bytes, { seconden: 1 }).keerSnellerDanEcht > 10);
});

test("scoop: de speler houdt de laatste monsters van de invoer en de uitgang vast, het nieuwste achteraan", () => {
  const m = new MmbModule(nepModule());
  const s = new MmbSpeler(m, new MmbBron({ soort: "blok", f: 250, ampl: 1 }), { ingang: 0, uitgang: 0, rate: 1000 });
  assert.equal(s.scoopBeeld(), null, "uit zolang niemand erom vraagt");
  s.zetScoop(8);
  for (let k = 0; k < 20; k++) s.monster();
  const beeld = s.scoopBeeld();
  assert.equal(beeld.in.length, 8);
  assert.equal(beeld.uit.length, 8);
  // Een blok van 250 Hz op 1 kHz: twee monsters hoog, twee laag; de uitgang is de invoer maal de gain (0,5).
  for (let k = 0; k < 8; k++) {
    assert.ok(Math.abs(Math.abs(beeld.in[k]) - 1) < 1e-5, `invoer ${beeld.in[k]}`);
    assert.ok(Math.abs(beeld.uit[k] - beeld.in[k] * 0.5) < 1e-6);
  }
  assert.ok(beeld.in[0] * beeld.in[2] < 0, "de golf wisselt elke twee monsters");
  s.zetScoop(0);
  assert.equal(s.scoopBeeld(), null);
});

test("grondruis: ook zonder invoer is een ingang nooit volkomen stil, maar wel onhoorbaar", () => {
  const buf = new Float32Array(64);
  new MmbBron({ soort: "geen" }).vul(buf, 1000);
  assert.ok(buf.some((x) => x !== 0));
  assert.ok(buf.every((x) => Math.abs(x) <= 1e-6));
});

test("echte module: het MS-20-filter oscilleert zelf met de resonantie open, zonder invoer", { skip: !MAP || !fs.existsSync(path.join(MAP, "tp_mmb_ms20.wasm")) }, () => {
  const m = laadModule(fs.readFileSync(path.join(MAP, "tp_mmb_ms20.wasm")));
  const zet = (id, v) => m.zetControl(m.controls.findIndex((c) => c.id === id), v);
  zet("q", 1);
  zet("cutoff", 1000);
  const s = new MmbSpeler(m, new MmbBron({ soort: "geen" }), { ingang: 0, uitgang: 0, rate: m.rate });
  for (let k = 0; k < m.rate; k++) s.monster(); // een seconde om op gang te komen
  let piek = 0, omhoog = 0, vorig = 0;
  for (let k = 0; k < m.rate; k++) { const y = s.monster(); piek = Math.max(piek, Math.abs(y)); if (vorig <= 0 && y > 0) omhoog++; vorig = y; }
  assert.ok(piek > 0.1, `piek ${piek}`);
  assert.ok(Math.abs(omhoog - 1000) < 30, `${omhoog} Hz bij een afsnijfrequentie van 1000 Hz`);
});
