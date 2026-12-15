// @ts-check
/**
 * stuurspanning — wat de digitale kant van de simulatie op de poorten van een schema zet (plan Live
 * simulatie §8.24): de poort (GATE), de stuurspanningen (CV, CUTOFF, MOD) en een digitale LFO. Zoals in
 * MusicBrain gaat een stuurspanning van digitaal naar analoog door een DAC: 16 bit voor een frequentie
 * (CV, CUTOFF), 12 bit voor de rest (MOD); een gate is aan of uit. Lager zetten laat de stapjes horen.
 *
 * Eén klasse voor beide motoren: de pagina (live.js) en de worklet (liveGeluid.js, die haar als tekst
 * meekrijgt). Daarom een klasse-uitdrukking zonder imports, zoals de menger.
 */

/** Hoe de DAC van een poort staat, als de gebruiker niets kiest (MusicBrain: `Port.cvFormat`). */
export const DAC_STANDAARD = {
  VCV: { bits: 16, min: -5, max: 5 },
  VCUTOFF: { bits: 16, min: -5, max: 5 },
  VMOD: { bits: 12, min: 0, max: 5 },
};

/** De vormen van de digitale LFO. */
export const LFO_VORMEN = ["sinus", "driehoek", "blok", "zaagtand"];

/**
 * @typedef {{bits: number, min: number, max: number}} Dac  bits 0 = geen DAC (oneindig fijn)
 * @typedef {{naar: string, vorm: string, f: number, diepte: number}} Lfo  `naar`: de bron (bv. VCUTOFF);
 *   `diepte`: volt piek, al vermenigvuldigd met het mod wheel
 */

export const Stuur = class Stuur {
  /** @param {number} fs monsters per seconde */
  constructor(fs) {
    this.fs = fs;
    /** @type {Record<string, number>} */
    this.vast = {};
    /** @type {Record<string, Dac>} */
    this.dac = {};
    /** @type {Lfo|null} */
    this.lfo = null;
    this.fase = 0;
    /** @type {Record<string, Float64Array>} */
    this.buf = {};
  }

  /** De waarde van een vorm op fase x (0 tot 1), tussen −1 en 1. */
  static vorm(/** @type {string} */ vorm, /** @type {number} */ x) {
    if (vorm === "blok") return x < 0.5 ? 1 : -1;
    if (vorm === "zaagtand") return 2 * x - 1;
    if (vorm === "driehoek") return x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : 4 * x - 4;
    return Math.sin(2 * Math.PI * x);
  }

  /** Een spanning door een DAC: binnen het bereik, afgerond op zijn stap. */
  static door(/** @type {number} */ v, /** @type {Dac|undefined} */ d) {
    if (!d || !(d.bits > 0)) return v;
    const w = Math.min(d.max, Math.max(d.min, v));
    const stap = (d.max - d.min) / (2 ** d.bits - 1);
    return d.min + Math.round((w - d.min) / stap) * stap;
  }

  /**
   * De buffers voor `n` monsters (een blok), per bron: de vaste waarde plus de LFO, door de DAC.
   * @param {number} n
   * @returns {Record<string, Float64Array>|null} null als er niets te zetten is
   */
  blok(n) {
    const lfo = this.lfo && this.lfo.diepte && this.lfo.f > 0 ? this.lfo : null;
    const namen = Object.keys(this.vast);
    if (lfo && !namen.includes(lfo.naar)) namen.push(lfo.naar);
    if (!namen.length) {
      if (lfo) this.fase = (this.fase + (n * lfo.f) / this.fs) % 1;
      return null;
    }
    /** @type {Record<string, Float64Array>} */
    const uit = {};
    for (const naam of namen) {
      let b = this.buf[naam];
      if (!b || b.length !== n) b = this.buf[naam] = new Float64Array(n);
      const basis = this.vast[naam] || 0, d = this.dac[naam];
      if (lfo && lfo.naar === naam) {
        const df = lfo.f / this.fs;
        for (let i = 0; i < n; i++) b[i] = Stuur.door(basis + lfo.diepte * Stuur.vorm(lfo.vorm, (this.fase + i * df) % 1), d);
      } else b.fill(Stuur.door(basis, d));
      uit[naam] = b;
    }
    if (lfo) this.fase = (this.fase + (n * lfo.f) / this.fs) % 1;
    return uit;
  }
};
