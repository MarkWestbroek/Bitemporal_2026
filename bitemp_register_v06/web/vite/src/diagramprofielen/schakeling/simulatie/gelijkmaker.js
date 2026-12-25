// @ts-check
/**
 * Gelijkmaker — compressie bij het beluisteren (Mark 25-12): het geluid komt op een vast niveau uit de
 * luidspreker, hoe sterk of zwak het signaal op de knoop ook is. Zo beoordeel je de aard van het geluid
 * en niet het volume: tien millivolt op de ingang en tientallen volt op de luidspreker klinken even hard.
 * Alleen voor het oor; de meters, de scoop en de opname krijgen het ongewijzigde signaal.
 *
 * Werking: de gelijkspanning eraf (20 Hz), een omhullende die snel stijgt (2 ms) en traag zakt (0,4 s),
 * en een versterking die de omhullende op `doel` brengt, hooguit `maxKeer` (stilte blijft stilte).
 *
 * De klasse gaat als tekst de audiodraad in (`toString()`), dus ze staat op zichzelf: geen verwijzing
 * naar iets buiten haar eigen tekst.
 */
export class Gelijkmaker {
  constructor() {
    this.aan = false;
    /** De top waar het geluid op uitkomt, op een schaal waar 1 vol uitsturen is. */
    this.doel = 1;
    /** Hooguit zoveel keer versterken (60 dB). */
    this.maxKeer = 1000;
    this.dc = 0;
    this.omh = 0;
    this.fs = 0;
    this.kDc = 0;
    this.kOp = 0;
    this.kNeer = 0;
  }

  zet(/** @type {boolean} */ aan) {
    if (aan && !this.aan) { this.dc = 0; this.omh = 0; this.fs = 0; }
    this.aan = !!aan;
  }

  /** Hoeveel keer het signaal nu versterkt wordt (kleiner dan 1: verzwakt). */
  get keer() {
    return this.doel / Math.max(this.omh, this.doel / this.maxKeer);
  }

  /**
   * Maak het blok gelijk, op zijn plaats. Uit: het blok blijft zoals het is.
   * @param {Float32Array} buf
   * @param {number} n
   * @param {number} fs
   */
  doe(buf, n, fs) {
    if (!this.aan) return;
    if (fs !== this.fs) {
      this.fs = fs;
      this.kDc = 1 - Math.exp((-2 * Math.PI * 20) / fs);
      this.kOp = 1 - Math.exp(-1 / (0.002 * fs));
      this.kNeer = Math.exp(-1 / (0.4 * fs));
      // Het eerste blok bepaalt waar de gelijkspanning begint, anders klinkt het inschakelen als een plof.
      let som = 0;
      for (let i = 0; i < n; i++) som += buf[i] === buf[i] ? buf[i] : 0;
      this.dc = n ? som / n : 0;
    }
    const vloer = this.doel / this.maxKeer;
    for (let i = 0; i < n; i++) {
      const x = buf[i] === buf[i] ? buf[i] : 0;
      this.dc += this.kDc * (x - this.dc);
      const y = x - this.dc, a = y < 0 ? -y : y;
      this.omh = a > this.omh ? this.omh + this.kOp * (a - this.omh) : Math.max(a, this.omh * this.kNeer);
      buf[i] = (y * this.doel) / (this.omh > vloer ? this.omh : vloer);
    }
  }
}
