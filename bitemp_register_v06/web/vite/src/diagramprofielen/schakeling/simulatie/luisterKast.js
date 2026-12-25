// @ts-check
/**
 * luisterKast — een luidsprekerkast bij het beluisteren (Mark 25-12). Een versterker stuurt een
 * luidspreker in een kast aan, en die bepaalt de helft van de klank: weinig laag onder de 70 Hz, een
 * bult bij de resonantie van de conus, een piek rond 2,5 kHz en daarboven snel niets meer. Zonder kast
 * klinkt de spanning op de luidsprekerklemmen schel en dun.
 *
 * De kast is een hulpmiddel van het scherm, geen onderdeel van de schakeling: hij zit in de keten naar
 * de geluidsuitgang, na de kern. De meters, de scoop en de opname krijgen het signaal zonder kast.
 * (Een luidspreker als onderdeel, met zijn impedantie waar de eindtrap op reageert, is iets anders: dat
 * hoort in het schema.)
 *
 * Twee soorten: `kast`, een vaste benadering van een gitaarkast met één 12 inch-luidspreker (de filters
 * hieronder), en `eigen`, een impulsrespons uit een geluidsbestand dat je zelf kiest.
 */

/**
 * De benadering van een gitaarkast, als filters achter elkaar (zoals `BiquadFilterNode`: bij hoog- en
 * laagdoorlaat is Q in dB, bij een piek een gewoon getal).
 * @type {{type: "highpass" | "lowpass" | "peaking", f: number, Q: number, gain?: number}[]}
 */
export const KAST_FILTERS = [
  { type: "highpass", f: 70, Q: 3 },                 // onder de kast komt niets
  { type: "peaking", f: 110, Q: 1.4, gain: 4 },      // de resonantie van de conus in de kast
  { type: "peaking", f: 450, Q: 0.9, gain: -3 },     // het dal in het midden
  { type: "peaking", f: 2600, Q: 1.3, gain: 5 },     // de piek waar een gitaarluidspreker om bekend is
  { type: "lowpass", f: 4800, Q: 0 },                // daarboven loopt het snel af: 24 dB per octaaf
  { type: "lowpass", f: 5500, Q: 3 },
];

/**
 * Hoeveel dB de filters samen doorlaten op frequentie `f` (zelfde formules als de browser).
 * @param {number} f
 * @param {number} fs
 */
export function kastRespons(f, fs = 48000, filters = KAST_FILTERS) {
  let db = 0;
  const w = (2 * Math.PI * f) / fs;
  for (const k of filters) {
    const w0 = (2 * Math.PI * k.f) / fs, cos = Math.cos(w0), sin = Math.sin(w0);
    let b0, b1, b2, a0, a1, a2;
    if (k.type === "peaking") {
      const A = 10 ** ((k.gain || 0) / 40), alfa = sin / (2 * k.Q);
      b0 = 1 + alfa * A; b1 = -2 * cos; b2 = 1 - alfa * A; a0 = 1 + alfa / A; a1 = -2 * cos; a2 = 1 - alfa / A;
    } else {
      const alfa = sin / (2 * 10 ** (k.Q / 20));
      if (k.type === "lowpass") { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; }
      else { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; }
      a0 = 1 + alfa; a1 = -2 * cos; a2 = 1 - alfa;
    }
    // |H(e^jw)|² met teller en noemer als complexe getallen.
    const re = (/** @type {number} */ c0, /** @type {number} */ c1, /** @type {number} */ c2) => c0 + c1 * Math.cos(w) + c2 * Math.cos(2 * w);
    const im = (/** @type {number} */ c1, /** @type {number} */ c2) => -c1 * Math.sin(w) - c2 * Math.sin(2 * w);
    const teller = re(b0, b1, b2) ** 2 + im(b1, b2) ** 2, noemer = re(a0, a1, a2) ** 2 + im(a1, a2) ** 2;
    db += 10 * Math.log10(teller / noemer);
  }
  return db;
}

/** De soorten kast: geen, de vaste gitaarkast, of een eigen impulsrespons. */
export const KAST_SOORTEN = ["geen", "kast", "eigen"];

/**
 * De kast in de geluidsketen: sluit `ingang` aan op wat ervoor zit en `uitgang` op wat erna komt.
 * Wisselen gaat met een korte overgang, zodat het niet tikt.
 * @param {AudioContext} ctx
 */
export function maakKast(ctx) {
  const ingang = new GainNode(ctx), uitgang = new GainNode(ctx);
  const droog = new GainNode(ctx, { gain: 1 }), viaKast = new GainNode(ctx, { gain: 0 }), viaEigen = new GainNode(ctx, { gain: 0 });
  ingang.connect(droog).connect(uitgang);
  /** @type {AudioNode} */
  let laatste = ingang;
  for (const k of KAST_FILTERS) {
    const f = new BiquadFilterNode(ctx, { type: k.type, frequency: k.f, Q: k.Q, gain: k.gain || 0 });
    laatste.connect(f);
    laatste = f;
  }
  laatste.connect(viaKast).connect(uitgang);
  const galm = new ConvolverNode(ctx, { disableNormalization: false });
  ingang.connect(galm).connect(viaEigen).connect(uitgang);
  let soort = "geen", heeftRespons = false;
  const stel = () => {
    // Een eigen kast zonder bestand laat het geluid ongewijzigd door, anders is het stil.
    const actief = soort === "eigen" && !heeftRespons ? "geen" : soort;
    const t = ctx.currentTime;
    droog.gain.setTargetAtTime(actief === "geen" ? 1 : 0, t, 0.01);
    viaKast.gain.setTargetAtTime(actief === "kast" ? 1 : 0, t, 0.01);
    viaEigen.gain.setTargetAtTime(actief === "eigen" ? 1 : 0, t, 0.01);
  };
  return {
    ingang,
    uitgang,
    zet(/** @type {string} */ nieuw) { soort = KAST_SOORTEN.includes(nieuw) ? nieuw : "geen"; stel(); },
    /**
     * De impulsrespons van de eigen kast: de bytes van een geluidsbestand, of null om hem weg te halen.
     * Gooit een fout als de browser het bestand niet kan lezen. Hooguit de eerste seconde telt.
     * @param {ArrayBuffer|null} bytes
     */
    async zetRespons(bytes) {
      if (!bytes) { heeftRespons = false; stel(); return; }
      const heel = await ctx.decodeAudioData(bytes.slice(0));
      const n = Math.min(heel.length, Math.round(ctx.sampleRate));
      const kort = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: heel.sampleRate });
      const doel = kort.getChannelData(0);
      for (let c = 0; c < heel.numberOfChannels; c++) { const van = heel.getChannelData(c); for (let i = 0; i < n; i++) doel[i] += van[i] / heel.numberOfChannels; }
      galm.buffer = kort;
      heeftRespons = true;
      stel();
    },
  };
}
