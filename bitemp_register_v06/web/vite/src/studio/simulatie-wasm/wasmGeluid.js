// @ts-check
/**
 * wasmGeluid — een WASM-module van MusicBrain in een AudioWorklet, met geluid (voorstel "Paneel op een
 * WASM-module", stap 1). De gastheer van Omnium: één module, één invoer, één uitgang. Meer modules met
 * kabels ertussen en meerstemmigheid doet de speler van MusicBrain; dat is hier niet nodig (Mark 18-12).
 *
 * De pagina controleert het bestand (`laadModule`); de worklet krijgt de bytes en bouwt de module
 * opnieuw, op de audiodraad. Keten: module → (compressie, als die aan staat) → volume → begrenzer → uitgang. Twintig keer per seconde
 * gaan de laatste monsters van de invoer en de uitgang terug naar de pagina, met de piek: het beeld
 * van de scoop (dezelfde scoop als bij een schakeling; de pagina zegt met `zetScoop` hoeveel monsters).
 */
import { MmbModule, MmbBron, MmbSpeler, laadModule, beschrijf } from "./mmbModule.js";
import { Testklank } from "../../diagramprofielen/schakeling/simulatie/testklank.js";
import { Gelijkmaker } from "../../diagramprofielen/schakeling/simulatie/gelijkmaker.js";

// De processor, als tekst: een worklet-module laadt geen modules van de bundel.
export const PROCESSOR = `
const MmbModule = ${MmbModule.toString()};
const MmbBron = ${MmbBron.toString()};
const Testklank = ${Testklank.toString()};
const MmbSpeler = ${MmbSpeler.toString()};
const Gelijkmaker = ${Gelijkmaker.toString()};
class OmniumWasmModule extends AudioWorkletProcessor {
  constructor(opties) {
    super();
    const p = opties.processorOptions;
    this.volume = p.volume;
    this.gelijk = new Gelijkmaker(); this.gelijk.zet(!!p.compressie);
    this.piek = 0;
    this.wacht = 0;
    try {
      const module = new MmbModule(new WebAssembly.Instance(new WebAssembly.Module(p.bytes), {}).exports);
      for (const [i, v] of p.controls || []) module.zetControl(i, v);
      this.bron = new MmbBron(p.bron, new Testklank());
      if (p.fragment) this.bron.klank.zetFragment(p.fragment.monsters, p.fragment.rate);
      this.speler = new MmbSpeler(module, this.bron, { ingang: p.ingang, uitgang: p.uitgang, rate: sampleRate });
      this.speler.zetScoop(p.scoop || 0);
      this.port.postMessage({ soort: "klaar" });
    } catch (fout) {
      this.speler = null;
      this.port.postMessage({ soort: "fout", fout: String((fout && fout.message) || fout) });
    }
    this.port.onmessage = (e) => {
      const b = e.data;
      if (!this.speler) return;
      if (b.soort === "control") this.speler.m.zetControl(b.i, b.v);
      else if (b.soort === "bron") this.bron.zet(b.bron);
      else if (b.soort === "fragment") this.bron.klank.zetFragment(b.monsters, b.rate);
      else if (b.soort === "ingang") this.speler.kiesIngang(b.i);
      else if (b.soort === "uitgang") this.speler.uitgang = b.i;
      else if (b.soort === "vast") this.speler.zetVast(b.i, b.v);
      else if (b.soort === "volume") this.volume = b.v;
      else if (b.soort === "compressie") this.gelijk.zet(b.aan);
      else if (b.soort === "scoop") this.speler.zetScoop(b.n);
    };
  }
  process(_in, uit) {
    const kanaal = uit[0][0];
    if (!this.speler) return false;
    try {
      for (let k = 0; k < kanaal.length; k++) {
        const y = this.speler.monster();
        const a = y < 0 ? -y : y;
        if (a > this.piek) this.piek = a;
        kanaal[k] = y;
      }
      // Compressie alleen voor het oor: de scoop en het niveau lezen de module zelf.
      this.gelijk.doe(kanaal, kanaal.length, sampleRate);
      for (let k = 0; k < kanaal.length; k++) kanaal[k] = Math.tanh(kanaal[k] * this.volume);
    } catch (fout) {
      this.port.postMessage({ soort: "fout", fout: String((fout && fout.message) || fout) });
      this.speler = null;
      return false;
    }
    for (let c = 1; c < uit[0].length; c++) uit[0][c].set(kanaal);
    this.wacht -= kanaal.length;
    if (this.wacht <= 0) {
      const beeld = this.speler.scoopBeeld();
      this.port.postMessage({ soort: "beeld", beeld, piek: this.piek }, beeld ? [beeld.in.buffer, beeld.uit.buffer] : []);
      this.piek = 0;
      this.wacht = Math.round(sampleRate / 20);
    }
    return true;
  }
}
registerProcessor("omnium-wasm-module", OmniumWasmModule);
`;

/**
 * Start een module met geluid.
 * @param {ArrayBuffer} bytes het `.wasm`-bestand
 * @param {{bron: {soort: string, f?: number, ampl?: number}, ingang: number, uitgang: number, volume?: number,
 *   controls?: [number, number][], scoop?: number, fragment?: {monsters: Float32Array, rate: number}|null,
 *   opBeeld?: (beeld: {in: Float32Array, uit: Float32Array} | null, piek: number) => void, opFout?: (fout: string) => void}} opties
 *   `controls`: standen die afwijken van het begin (index, waarde); `scoop`: monsters per beeld
 *   (0: geen beeld, alleen de piek). De monsters staan op de klok van de module (`beschrijving.rate`).
 *   `fragment`: het geluid voor de bron "fragment" (mono, top 1, met zijn klok).
 */
export async function maakWasmGeluid(bytes, { bron, ingang, uitgang, volume = 0.3, compressie = false, controls = [], scoop = 0, fragment = null, opBeeld, opFout }) {
  const beschrijving = beschrijf(laadModule(bytes)); // gooit een leesbare fout als het bestand niet deugt
  const Ctx = globalThis.AudioContext || /** @type {any} */ (globalThis).webkitAudioContext;
  if (!Ctx) throw new Error("Deze browser heeft geen geluid (AudioContext).");
  const ctx = new Ctx();
  const url = URL.createObjectURL(new Blob([PROCESSOR], { type: "text/javascript" }));
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const knoop = new AudioWorkletNode(ctx, "omnium-wasm-module", {
    numberOfInputs: 0,
    outputChannelCount: [2],
    processorOptions: { bytes: bytes.slice(0), bron, ingang, uitgang, volume, compressie, controls, scoop, fragment },
  });
  const klaar = new Promise((goed, fout) => {
    knoop.port.onmessage = (e) => {
      const b = e.data;
      if (b.soort === "klaar") goed(null);
      else if (b.soort === "fout") { fout(new Error(b.fout)); opFout?.(b.fout); }
      else if (b.soort === "beeld") opBeeld?.(b.beeld, b.piek);
    };
  });
  knoop.connect(ctx.destination);
  try {
    await klaar;
    await ctx.resume();
  } catch (fout) {
    knoop.disconnect();
    await ctx.close();
    throw fout;
  }
  const stuur = (/** @type {any} */ bericht) => knoop.port.postMessage(bericht);
  return {
    beschrijving,
    rate: ctx.sampleRate,
    zetControl: (/** @type {number} */ i, /** @type {number} */ v) => stuur({ soort: "control", i, v }),
    zetBron: (/** @type {any} */ nieuw) => stuur({ soort: "bron", bron: nieuw }),
    /** Het fragment voor de bron "fragment" (een kopie gaat naar de worklet); null haalt het weg. */
    zetFragment: (/** @type {{monsters: Float32Array, rate: number}|null} */ f) => stuur({ soort: "fragment", monsters: f ? f.monsters.slice() : null, rate: f ? f.rate : 48000 }),
    kiesIngang: (/** @type {number} */ i) => stuur({ soort: "ingang", i }),
    kiesUitgang: (/** @type {number} */ i) => stuur({ soort: "uitgang", i }),
    zetVast: (/** @type {number} */ i, /** @type {number|null} */ v) => stuur({ soort: "vast", i, v }),
    zetVolume: (/** @type {number} */ v) => stuur({ soort: "volume", v }),
    /** Compressie bij het beluisteren aan of uit: het geluid komt op een vast niveau uit de luidspreker. */
    zetCompressie: (/** @type {boolean} */ aan) => stuur({ soort: "compressie", aan: !!aan }),
    /** Hoeveel monsters een beeld van de scoop heeft (0: uit). */
    zetScoop: (/** @type {number} */ n) => stuur({ soort: "scoop", n }),
    /** Onderbrekingen in het geluid sinds het begin, als de browser ze telt. */
    onderbrekingen: () => /** @type {any} */ (ctx).playbackStats?.underrunEvents ?? null,
    stop: async () => {
      knoop.port.onmessage = null;
      knoop.disconnect();
      await ctx.close();
    },
  };
}
