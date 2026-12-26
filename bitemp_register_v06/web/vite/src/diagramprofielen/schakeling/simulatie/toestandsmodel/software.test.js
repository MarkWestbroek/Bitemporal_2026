// Toetsen voor het softwareonderdeel: een chip waarvan de code van buiten komt (Chip.extern) en die op
// haar eigen tik rekent (Chip.tik), en mmbSoftware, de laag om een module met het ABI van MusicBrain.
// De module is hier nagebootst in JavaScript (zelfde exports en hetzelfde geheugen als een WASM-module):
// zo staat er geen binair bestand in de repo. Met de echte ADSR van MusicBrain (tp_mmb_ahdsr.wasm) is
// het op 26-12-2026 los geprobeerd; zie README.md.
//   node --test src/diagramprofielen/schakeling/simulatie/toestandsmodel/
import test from "node:test";
import assert from "node:assert/strict";
import { leidAf, maakKern, schrijfModule, keurChip, mmbSoftware, afgerond } from "./index.js";

const FS = 48000;

/**
 * Een module zoals mmb_abi.h haar beschrijft: 1 kHz, blok 1. Ingangen: `gate` (gate) en `niveau` (cv).
 * Uitgangen: `tel` (cv) en `poort` (gate). Knop: `stap`. Elke tik met de gate hoog telt `tel` er
 * stap × niveau bij (zonder kabel op niveau: stap); `poort` volgt de gate.
 */
function nepModule(telling = { exemplaren: 0 }) {
  return {
    exemplaar() {
      ++telling.exemplaren;
      const memory = { buffer: new ArrayBuffer(8192) };
      const u8 = new Uint8Array(memory.buffer), f32 = new Float32Array(memory.buffer);
      let vrij = 16;
      const tekst = (/** @type {string} */ s) => { const p = vrij; for (const c of s) u8[vrij++] = c.charCodeAt(0); u8[vrij++] = 0; return p; };
      const type = tekst("tp_nep_teller"), inId = [tekst("gate"), tekst("niveau")], uitId = [tekst("tel"), tekst("poort")], knopId = tekst("stap");
      const inPtr = [1024, 2048], uitPtr = [4096, 5120];
      const verbonden = [0, 0];
      let n = 0, stap = 0.01, begonnen = false;
      return {
        memory,
        mmb_type_id: () => type, mmb_native_rate: () => 1000, mmb_block: () => 1,
        mmb_num_inputs: () => 2, mmb_input_id: (/** @type {number} */ i) => inId[i], mmb_input_kind: (/** @type {number} */ i) => [2, 1][i], mmb_input_ptr: (/** @type {number} */ i) => inPtr[i],
        mmb_input_connected: (/** @type {number} */ i, /** @type {number} */ c) => { verbonden[i] = c; },
        mmb_num_outputs: () => 2, mmb_output_id: (/** @type {number} */ i) => uitId[i], mmb_output_kind: (/** @type {number} */ i) => [1, 2][i], mmb_output_ptr: (/** @type {number} */ i) => uitPtr[i],
        mmb_num_controls: () => 1, mmb_control_id: () => knopId, mmb_control_value: () => stap, mmb_set_control: (/** @type {number} */ _i, /** @type {number} */ v) => { stap = v; },
        mmb_init: () => { begonnen = true; },
        mmb_render: (/** @type {number} */ frames) => {
          if (!begonnen) throw new Error("render voor init");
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

const SUB = [".subckt TELLER gate tel vdd vss", "Rx gate vss 1G", ".ends"];
const net = (gate, extra = []) => ["software", ...SUB, "Vdd vdd 0 DC 5", `Vg g 0 ${gate}`, "XU1 g uit vdd 0 TELLER", "RL uit 0 1G", ...extra, ".end", ""].join("\n");

test("softwareonderdeel: de module rekent op haar eigen tik, de gate heeft een drempel en de uitgang geldt een monster later", () => {
  const sw = mmbSoftware(nepModule(), { poorten: ["gate", "tel"], uitWeerstand: 100 });
  assert.equal(sw.type, "tp_nep_teller");
  assert.equal(sw.tik, 1000);
  assert.deepEqual(sw.chip.lees, ["gate"]);
  assert.deepEqual(sw.chip.uit, ["tel"]);
  assert.deepEqual(sw.poorten.map((p) => `${p.id} ${p.soort} ${p.richting}`), ["gate gate in", "niveau cv in", "tel cv uit", "poort gate uit"]);
  // De gate gaat op 10 ms van 0 naar 5 V en op 60 ms terug: 50 tikken hoog, elk 0,01.
  const kern = maakKern(leidAf(net("PULSE(0 5 10m 1u 1u 50m 1)"), { fs: FS, uitgangen: ["uit"], chips: { TELLER: sw.chip } }), { extern: sw.extern });
  assert.ok(kern.werkpunt());
  const N = FS / 10, y = new Float64Array(N);
  kern.blok(N, y);
  assert.ok(Math.abs(y[N - 1] - 0.5) < 1e-4, `eindstand ${y[N - 1]}`);
  // Tussen twee tikken staat de uitgang stil: hij verandert hooguit 50 keer, telkens 48 monsters uit elkaar.
  const sprongen = [];
  for (let n = 1; n < N; ++n) if (y[n] !== y[n - 1]) sprongen.push(n);
  assert.equal(sprongen.length, 50);
  assert.ok(sprongen.every((n, k) => k === 0 || n - sprongen[k - 1] === 48), "een tik is 48 monsters");
  assert.ok(sprongen[0] > 480 && sprongen[0] <= 480 + 49, `de eerste verandering op monster ${sprongen[0]}`);
  assert.equal(sw.tikken("XU1"), 99, "een tik per milliseconde, de eerste na het eerste monster");
  // Onder de drempel (2,5 V) is de gate laag.
  const laag = mmbSoftware(nepModule(), { poorten: ["gate", "tel"] });
  const k2 = maakKern(leidAf(net("DC 2"), { fs: FS, uitgangen: ["uit"], chips: { TELLER: laag.chip } }), { extern: laag.extern });
  const z = new Float64Array(4800);
  k2.blok(4800, z);
  assert.ok(z.every((v) => v === 0));
});

test("softwareonderdeel: schaal, A/D- en D/A-converter, knoppen, en een ingang zonder kabel", () => {
  assert.equal(afgerond(1.2345, undefined), 1.2345);
  assert.equal(afgerond(7, { bits: 8, bereik: [0, 5] }), 5);
  assert.equal(afgerond(-1, { bits: 8, bereik: [0, 5] }), 0);
  assert.ok(Math.abs(afgerond(2.5, { bits: 1, bereik: [0, 5] }) - 5) < 1e-12 || Math.abs(afgerond(2.5, { bits: 1, bereik: [0, 5] })) < 1e-12);
  assert.ok(Math.abs(afgerond(1.26, { bits: 2, bereik: [0, 3] }) - 1) < 1e-12, "twee bits over 3 V: stappen van 1 V");
  // tel van 0 tot 1 wordt 0 tot 5 V, door een DAC van 4 bits (15 stappen van 1/3 V).
  const sw = mmbSoftware(nepModule(), { poorten: ["gate", "tel"], schaal: { tel: 5 }, dac: { tel: { bits: 4, bereik: [0, 5] } }, knoppen: { stap: 0.02 }, uitWeerstand: 100 });
  assert.deepEqual(sw.knoppen, [{ id: "stap", waarde: 0.02 }]);
  const kern = maakKern(leidAf(net("DC 5"), { fs: FS, uitgangen: ["uit"], chips: { TELLER: sw.chip } }), { extern: sw.extern });
  const N = FS / 20, y = new Float64Array(N);   // 50 ms: 49 tikken van 0,02 = 0,98 → 4,9 V → afgerond op 1/3 V
  kern.blok(N, y);
  const trap = [...new Set(Array.from(y).map((v) => Math.round(v * 3)))];
  assert.ok(Array.from(y).every((v) => Math.abs(v * 3 - Math.round(v * 3)) < 1e-4), "alleen veelvouden van 1/3 V");
  assert.ok(trap.length >= 14 && trap.length <= 16, `${trap.length} treden`);
  assert.ok(Math.abs(y[N - 1] - 5) < 1e-4, `eindstand ${y[N - 1]}`);
  // Een knop verdraaien terwijl het loopt.
  sw.zetKnop("stap", 0);
  const voor = sw.tikken("XU1");
  kern.blok(N, y);
  assert.ok(sw.tikken("XU1") > voor && Math.abs(y[N - 1] - 5) < 1e-4);
  assert.throws(() => sw.zetKnop("bestaat-niet", 1), /geen knop/);
  // Met niveau als pootje telt de module stap × niveau; de ADC van 1 bit over 0–2 V maakt van 1,4 V precies 2 V.
  const met = mmbSoftware(nepModule(), { poorten: ["gate", "niveau", "tel"], adc: { niveau: { bits: 1, bereik: [0, 2] } } });
  const sub = [".subckt TELLER2 gate niveau tel vdd vss", "Rx gate vss 1G", "Ry niveau vss 1G", ".ends"];
  const tekst = ["software", ...sub, "Vdd vdd 0 DC 5", "Vg g 0 DC 5", "Vn nv 0 DC 1.4", "XU1 g nv uit vdd 0 TELLER2", "RL uit 0 1G", ".end", ""].join("\n");
  const k3 = maakKern(leidAf(tekst, { fs: FS, uitgangen: ["uit"], chips: { TELLER2: met.chip } }), { extern: met.extern });
  const w = new Float64Array(4800);   // 100 ms: 99 tikken van 0,01 × 2
  k3.blok(4800, w);
  assert.ok(Math.abs(w[4799] - 1.98) < 1e-4, `met niveau: ${w[4799]}`);
});

test("softwareonderdeel: twee onderdelen hebben elk hun eigen module, en een nieuw begin begint de module opnieuw", () => {
  const telling = { exemplaren: 0 };
  const sw = mmbSoftware(nepModule(telling), { poorten: ["gate", "tel"] });
  const tekst = ["twee", ...SUB, "Vdd vdd 0 DC 5", "Va a 0 DC 5", "Vb b 0 PULSE(0 5 50m 1u 1u 1 2)", "XU1 a u1 vdd 0 TELLER", "XU2 b u2 vdd 0 TELLER", "R1 u1 0 1G", "R2 u2 0 1G", ".end", ""].join("\n");
  const kern = maakKern(leidAf(tekst, { fs: FS, uitgangen: ["u1", "u2"], chips: { TELLER: sw.chip } }), { extern: sw.extern });
  const N = 4800, y = [new Float64Array(N), new Float64Array(N)];
  kern.blok(N, y);
  assert.ok(Math.abs(y[0][N - 1] - 0.99) < 1e-4 && Math.abs(y[1][N - 1] - 0.49) < 0.011, `${y[0][N - 1]} en ${y[1][N - 1]}`);
  assert.equal(sw.tikken("XU1"), 99);
  assert.equal(sw.tikken("XU2"), 99);
  // opnieuw(): de kern begint opnieuw, en de module ook (een vers exemplaar bij de eerste tik).
  const voor = telling.exemplaren;
  kern.opnieuw();
  kern.blok(N, y);
  assert.ok(Math.abs(y[0][N - 1] - 0.99) < 1e-4, `na opnieuw: ${y[0][N - 1]}`);
  assert.equal(telling.exemplaren, voor + 2);
});

test("softwareonderdeel: een kern die de toestand overneemt laat de module doorlopen, ook als de oude nog even meerekent", () => {
  const sw = mmbSoftware(nepModule(), { poorten: ["gate", "tel"] });
  const model = (rl) => leidAf(net("DC 5").replace("RL uit 0 1G", `RL uit 0 ${rl}`), { fs: FS, uitgangen: ["uit"], chips: { TELLER: sw.chip } });
  const oud = maakKern(model("1G"), { extern: sw.extern });
  const y = new Float64Array(4800);
  oud.blok(4800, y);                                   // 99 tikken
  assert.ok(Math.abs(y[4799] - 0.99) < 1e-4);
  // Een verdraaide potmeter: een nieuwe kern met dezelfde chip neemt de toestand over.
  const nieuw = maakKern(model("1Meg"), { extern: sw.extern });
  assert.deepEqual(nieuw.neemOver(oud.toestand()), []);
  // Zolang ze in elkaar overvloeien rekenen beide: de software loopt niet dubbel zo snel.
  const a = new Float64Array(480), b = new Float64Array(480);
  for (let k = 0; k < 10; ++k) { nieuw.blok(48, a.subarray(k * 48, k * 48 + 48)); oud.blok(48, b.subarray(k * 48, k * 48 + 48)); }
  assert.equal(sw.tikken("XU1"), 99 + 10);
  assert.ok(Math.abs(a[479] - (0.99 + 0.10) / 1.0001) < 2e-3, `de nieuwe kern: ${a[479]}`);
  assert.ok(Math.abs(b[479] - (0.99 + 0.10)) < 0.011, `de oude kern krijgt dezelfde uitgang: ${b[479]}`);
  // De toestand bewaart welke stand van de module erbij hoort; het deel van een tik gaat mee.
  const t = nieuw.toestand().digitaal.XU1;
  assert.equal(t.length, 1 + 1 + 1 + 1, "s, inp, uit en het deel van een tik");
});

test("softwareonderdeel: fouten zijn te lezen", () => {
  const sw = mmbSoftware(nepModule(), { poorten: ["gate", "tel"] });
  const model = leidAf(net("DC 5"), { fs: FS, uitgangen: ["uit"], chips: { TELLER: sw.chip } });
  assert.throws(() => maakKern(model), /softwareonderdeel XU1: geen code voor tp_nep_teller/);
  assert.throws(() => maakKern(model, { extern: {} }), /geen code voor tp_nep_teller/);
  // Een worklet heeft geen argument: daar staat de code in globalThis.omniumSoftware.
  assert.match(schrijfModule(model), /export default function maakKern\(extern\)/);
  /** @type {any} */ (globalThis).omniumSoftware = sw.extern;
  try { assert.ok(maakKern(model)); } finally { delete /** @type {any} */ (globalThis).omniumSoftware; }
  assert.throws(() => mmbSoftware(nepModule(), { poorten: ["gate", "bestaat-niet"] }), /geen poort bestaat-niet/);
  assert.throws(() => mmbSoftware(nepModule(), { poorten: ["gate"] }), /minstens één ingang en één uitgang/);
  assert.throws(() => mmbSoftware(nepModule(), { knoppen: { hoogte: 1 } }), /geen knop hoogte/);
  assert.throws(() => mmbSoftware({ exemplaar: () => ({ memory: { buffer: new ArrayBuffer(8) } }) }), /geen mmb_init/);
  assert.throws(() => keurChip("X", { lees: ["a"], uit: ["b"], lengte: 0, extern: "x", js: "{}" }), /extern en js samen/);
  assert.throws(() => keurChip("X", { lees: ["a"], uit: ["b"], lengte: 0, extern: "" }), /extern is geen naam/);
  assert.throws(() => keurChip("X", { lees: ["a"], uit: ["b"], lengte: 0, extern: "x", tik: 0 }), /tik is geen getal/);
  assert.ok(keurChip("X", { lees: ["a"], uit: ["b"], lengte: 0, extern: "x", tik: 1000 }));
});

test("een gewone chip met een tik rekent zo vaak als zijn tik, niet elk monster", () => {
  // Zelfde koppelvorm, zonder software: een teller in js die elke stap één optelt, op 100 Hz.
  const TIK = { lees: ["in"], analoog: ["in"], uit: ["uit"], analoogUit: ["uit"], lengte: 1, tik: 100, js: `{ begin(s, inp, uit) { s[0] = 0; uit[0] = 0; }, stap(s, inp, uit) { s[0] += 1; uit[0] = s[0] / 100; } }` };
  const tekst = ["tik", ".subckt TIK in uit vdd vss", "Rx in vss 1G", ".ends", "Vdd vdd 0 DC 5", "Vi a 0 DC 1", "XU1 a uit vdd 0 TIK", "RL uit 0 1G", ".end", ""].join("\n");
  for (const os of [1, 4]) {
    const kern = maakKern(leidAf(tekst, { fs: FS * os, uitgangen: ["uit"], chips: { TIK } }), { overbemonster: os });
    const y = new Float64Array(FS);
    kern.blok(FS, y);
    assert.ok(Math.abs(y[FS - 1] - 0.99) < 0.011, `${os}×: na een seconde ${y[FS - 1]}`);
  }
});

test("softwareonderdeel: na warm rekenen en een wissel naar een warme reserve rekent de module door (de worklet)", () => {
  // Zoals de worklet het doet (Voorraad.warmOp, dan Menger.glijd): drie kernen met dezelfde code worden warm
  // gerekend, één speelt, en bij een wissel neemt een warme reserve de toestand over. Die reserve gold als
  // meeloper van een kern die niet meer rekende: de uitgang bleef voor altijd staan (SIMSCH, 26-12).
  const pagina = mmbSoftware(nepModule(), { poorten: ["gate", "tel"] });
  const worklet = mmbSoftware(nepModule(), { poorten: ["gate", "tel"] });
  const model = (rl) => leidAf(net("PULSE(0 5 300m 1u 1u 10 20)").replace("RL uit 0 1G", `RL uit 0 ${rl}`), { fs: FS, uitgangen: ["uit"], chips: { TELLER: worklet.chip } });
  // De toestand waar het geluid begint komt van de pagina: een andere plek, met haar eigen module.
  const begin = maakKern(model("1G"), { extern: pagina.extern });
  begin.blok(4800, new Float64Array(4800));
  const t0 = begin.toestand();
  const kernen = [maakKern(model("1G"), { extern: worklet.extern }), maakKern(model("1Meg"), { extern: worklet.extern }), maakKern(model("1G"), { extern: worklet.extern })];
  const weg = new Float64Array(14400);
  for (const k of kernen) { k.opnieuw(); k.zetToestand(t0); k.blok(14400, weg); }      // warm rekenen, tot 0,4 s: de gate gaat daarin hoog
  assert.ok(weg[14399] > 0.9, "het warm rekenen laat de module tellen");
  // De reserve is niet de kern die het laatst warm gerekend is: die zou toevallig nog de module laten rekenen.
  const [speelt, reserve] = kernen;
  speelt.opnieuw(); speelt.zetToestand(t0);
  const a = new Float64Array(4800);
  speelt.blok(4800, a);                                                                 // 0,1 tot 0,2 s: de gate is laag
  assert.ok(a.every((v) => v === 0), `na het warm rekenen begint de module opnieuw: ${a[4799]}`);
  // De wissel: een warme reserve uit de voorraad, als nieuw, neemt de toestand over.
  reserve.opnieuw();
  assert.deepEqual(reserve.neemOver(speelt.toestand()), []);
  const b = new Float64Array(48 * 400), c = new Float64Array(48 * 20);
  for (let k = 0; k < 20; ++k) { reserve.blok(48, b.subarray(k * 48, k * 48 + 48)); speelt.blok(48, c.subarray(k * 48, k * 48 + 48)); }   // ze vloeien over
  reserve.blok(48 * 380, b.subarray(48 * 20));                                           // tot 0,6 s: vanaf 0,3 s is de gate hoog
  assert.ok(Math.abs(b[b.length - 1] - 3.0) < 0.03, `de module telt door na de wissel: ${b[b.length - 1]}`);
});

test("softwareonderdeel: houdt de kern die de module laat rekenen op, dan neemt een meeloper het na een tijd over", () => {
  const sw = mmbSoftware(nepModule(), { poorten: ["gate", "tel"] });
  const model = leidAf(net("DC 5"), { fs: FS, uitgangen: ["uit"], chips: { TELLER: sw.chip } });
  const oud = maakKern(model, { extern: sw.extern }), nieuw = maakKern(model, { extern: sw.extern });
  const y = new Float64Array(48 * 3000);
  oud.blok(480, y);
  assert.deepEqual(nieuw.neemOver(oud.toestand()), []);
  nieuw.blok(480, y);                                   // de nieuwe rekent nu
  const voor = sw.tikken("XU1");
  oud.blok(48 * 1000, y);                               // alleen de oude rekent nog: 1000 tikken meelopen
  assert.equal(sw.tikken("XU1"), voor, "zolang hij meeloopt rekent de module niet");
  oud.blok(48 * 100, y);
  assert.ok(sw.tikken("XU1") > voor + 50 && sw.tikken("XU1") <= voor + 100, `daarna neemt hij het over: ${sw.tikken("XU1") - voor} tikken`);
});
