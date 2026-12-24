// @ts-check
/**
 * testklank — een testsignaal dat op muziek lijkt, voor de invoer van een schakeling of een module
 * (wens Mark 24-12: een constante zaagtand zegt weinig over hoe een buizenversterker klinkt).
 *
 * - **snaar**: een getokkelde snaar (Karplus-Strong): een ruisstoot in een vertragingslijn van één
 *   periode, die bij elke rondgang iets doffer en zachter wordt. Hard en rijk bij de aanslag, schoon in
 *   de staart. Hij wordt om de `om` seconden opnieuw aangeslagen, en ook bij een andere toonhoogte of
 *   als de sterkte van 0 af komt (een toets). De ruisstoot is elke keer dezelfde: de klank is te herhalen.
 * - **fragment**: een stuk geluid (mono, top 1) dat in een lus speelt, omgerekend naar de klok van de
 *   motor (lineair tussen twee monsters).
 *
 * De klasse staat op zichzelf (geen imports, geen verwijzing naar andere klassen): een AudioWorklet
 * krijgt haar als tekst (`Testklank.toString()`), net als de menger.
 */
export class Testklank {
  constructor() {
    this.soort = "geen";
    this.ampl = 0;
    this.f = 110;
    /** Om de zoveel seconden een nieuwe aanslag. */
    this.om = 2;
    /** Zo lang (s) duurt het tot de grondtoon tot 1/e is uitgestorven. */
    this.uitsterven = 1.2;
    this.lijn = new Float32Array(2);
    this.lengte = 0;
    this.p = 0;
    this.sinds = 0;
    this.demping = 0.5;
    /** @type {Float32Array|null} */
    this.monsters = null;
    this.rate = 48000;
    this.plek = 0;
  }

  /** Is er iets te horen (dan vult `vul` de buffer)? */
  get aan() {
    return this.ampl > 0 && (this.soort === "snaar" || (this.soort === "fragment" && !!this.monsters && this.monsters.length > 1));
  }

  /** @param {{soort?: string, vorm?: string, f?: number, ampl?: number, om?: number}} [klank] */
  zet(klank) {
    const soort = (klank && (klank.soort || klank.vorm)) || "geen";
    const f = Number(klank && klank.f) > 0 ? Number(klank && klank.f) : 110;
    const ampl = Number(klank && klank.ampl) > 0 ? Number(klank && klank.ampl) : 0;
    // Een andere toon, of een toets die ingedrukt wordt: opnieuw aanslaan.
    if (soort === "snaar" && (this.soort !== "snaar" || f !== this.f || (ampl > 0 && !(this.ampl > 0)))) this.lengte = 0;
    if (soort === "fragment" && this.soort !== "fragment") this.plek = 0;
    this.soort = soort;
    this.f = f;
    this.ampl = ampl;
    if (klank && Number(klank.om) > 0) this.om = Number(klank.om);
  }

  /** Het fragment: mono, top 1, met zijn eigen klok; null haalt het weg. */
  zetFragment(/** @type {Float32Array|null} */ monsters, /** @type {number} */ rate) {
    this.monsters = monsters && monsters.length > 1 ? monsters : null;
    this.rate = rate > 0 ? rate : 48000;
    this.plek = 0;
  }

  /** De snaar aanslaan: de lijn vullen met een ruisstoot (zonder gelijkspanning, top 1). */
  sla(/** @type {number} */ fs) {
    const n = Math.max(2, Math.round(fs / this.f));
    if (this.lijn.length < n) this.lijn = new Float32Array(n);
    let zaad = 4711, som = 0;
    for (let i = 0; i < n; i++) {
      zaad = (zaad * 1664525 + 1013904223) >>> 0;
      this.lijn[i] = zaad / 2147483648 - 1;
    }
    // Doffer dan witte ruis (het plectrum raakt de snaar niet op één punt): vier keer het gemiddelde
    // van twee buren, rond de lijn.
    for (let keer = 0; keer < 4; keer++) {
      const eerste = this.lijn[0];
      for (let i = 0; i < n; i++) this.lijn[i] = 0.5 * (this.lijn[i] + (i + 1 < n ? this.lijn[i + 1] : eerste));
    }
    for (let i = 0; i < n; i++) som += this.lijn[i];
    let top = 0;
    for (let i = 0; i < n; i++) { this.lijn[i] -= som / n; top = Math.max(top, Math.abs(this.lijn[i])); }
    if (top > 0) for (let i = 0; i < n; i++) this.lijn[i] /= top;
    this.lengte = n;
    this.p = 0;
    this.sinds = 0;
    // Per rondgang (één periode) zoveel zachter dat de toon in `uitsterven` seconden tot 1/e zakt.
    this.demping = 0.5 * Math.exp(-1 / (this.f * this.uitsterven));
  }

  /**
   * Vul `buf[0 … n)` met het signaal in volt (of in de eenheid van `ampl`), op de klok `fs`.
   * @param {Float32Array|Float64Array} buf
   */
  vul(buf, /** @type {number} */ n, /** @type {number} */ fs) {
    const a = this.ampl;
    if (this.soort === "snaar" && a > 0) {
      for (let i = 0; i < n; i++) {
        if (!this.lengte || this.sinds >= this.om * fs) this.sla(fs);
        const q = this.p + 1 < this.lengte ? this.p + 1 : 0;
        const uit = this.lijn[this.p];
        this.lijn[this.p] = this.demping * (uit + this.lijn[q]);
        this.p = q;
        this.sinds++;
        buf[i] = uit * a;
      }
    } else if (this.soort === "fragment" && a > 0 && this.monsters) {
      const m = this.monsters, lang = m.length, stap = this.rate / fs;
      for (let i = 0; i < n; i++) {
        const k = Math.floor(this.plek), d = this.plek - k;
        buf[i] = (m[k] + (m[k + 1 < lang ? k + 1 : 0] - m[k]) * d) * a;
        this.plek += stap;
        if (this.plek >= lang) this.plek -= lang;
      }
    } else for (let i = 0; i < n; i++) buf[i] = 0;
  }
}

/** De vormen die niet in de netlijst staan maar per monster op de invoer komen. */
export const KLANKVORMEN = ["snaar", "fragment"];
