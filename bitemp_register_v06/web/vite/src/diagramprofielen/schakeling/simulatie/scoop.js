// @ts-check
/**
 * De scoop die de toon volgt (Mark 17-12): een paar perioden van de golfvorm, stilstaand in beeld.
 * De gewone metergrafiek krijgt één monster per rasterpunt, te weinig voor een golfvorm; hiervoor
 * houdt de motor van de gekozen uitgangen elk monster even vast (`Scoop`). De rest is rekenen in de
 * pagina: welke toon klinkt er (`toonVan` in ijken.js) en waar begint een periode (`vensterVan`).
 */
/** Hoeveel monsters de motor hooguit vasthoudt: 0,3 s op 48 kHz, zes perioden van 20 Hz. */
export const SCOOP_MAX = 14400;

/**
 * De laatste monsters van een paar uitgangen. Gaat als tekst mee in de worklet (zoals `Menger`): de
 * klasse mag dus niets van buiten gebruiken.
 */
export class Scoop {
  constructor(/** @type {number} */ plaats) {
    this.plaats = plaats;
    this.index = /** @type {number[]} */ ([]);
    this.ringen = /** @type {Float32Array[]} */ ([]);
    this.n = 0; this.p = 0; this.vol = 0;
  }
  /** Welke uitgangen, en hoeveel monsters een beeld heeft. Geen uitgangen: uit. */
  zet(/** @type {number[]} */ index, /** @type {number} */ n) {
    this.n = Math.min(this.plaats, n);
    if (index.length === this.index.length && index.every((x, k) => x === this.index[k])) return;
    this.index = index;
    this.ringen = index.map(() => new Float32Array(this.plaats));
    this.p = 0; this.vol = 0;
  }
  blok(/** @type {ArrayLike<number>[]} */ rijen, /** @type {number} */ m) {
    if (!this.index.length) return;
    for (let k = 0; k < this.index.length; k++) {
      const van = rijen[this.index[k]], naar = this.ringen[k];
      for (let i = 0, p = this.p; i < m; i++) { naar[p] = van[i]; if (++p === this.plaats) p = 0; }
    }
    this.p = (this.p + m) % this.plaats;
    this.vol = Math.min(this.plaats, this.vol + m);
  }
  /** De laatste `n` monsters per uitgang, het nieuwste achteraan. */
  beeld() {
    const n = Math.min(this.n, this.vol), begin = (this.p - n + this.plaats) % this.plaats;
    return this.ringen.map((ring) => {
      const uit = new Float32Array(n), eerst = Math.min(n, this.plaats - begin);
      uit.set(ring.subarray(begin, begin + eerst));
      uit.set(ring.subarray(0, n - eerst), eerst);
      return uit;
    });
  }
}

/** Hoeveel monsters de motor moet sturen voor `perioden` perioden, met ruimte om te meten en te schuiven. */
export const scoopLengte = (/** @type {number|null|undefined} */ f, /** @type {number} */ perioden, /** @type {number} */ fs, /** een vaste lengte in plaats van perioden */ lengte = 0) =>
  f ? Math.min(SCOOP_MAX, Math.ceil(Math.max(lengte / (fs / f), perioden, 9) * (fs / f) + fs / f) + 2) : SCOOP_MAX;

/**
 * Het stuk van `x` dat in beeld komt: `perioden` hele perioden, zo laat mogelijk, beginnend waar de
 * grondtoon omhoog door nul gaat. De fase komt uit de grondtoon zelf (één punt van een
 * fouriertransformatie), niet uit een drempel: een golf die per periode vaker door het midden gaat,
 * zoals uit een fuzz of een filter, staat dan ook stil.
 * @param {ArrayLike<number>} x
 * @param {number} fs
 * @param {number} f
 * @param {number} perioden
 * @param {number} [lengte] in monsters: een vaste breedte (tijd per vakje) in plaats van hele perioden
 * @returns {{begin: number, lengte: number, perioden: number} | null} in monsters (gebroken); null als er
 *   geen hele periode in `x` past
 */
export function vensterVan(x, fs, f, perioden, lengte = 0) {
  const P = fs / f;
  const past = Math.floor((x.length - 1) / P);
  if (past < 2 || (lengte && lengte + P > x.length - 1)) return null;
  const k = Math.min(perioden, past - 1), m = Math.min(8, past);
  const van = Math.ceil(x.length - m * P);
  let gem = 0;
  for (let i = van; i < x.length; i++) gem += x[i];
  gem /= x.length - van;
  let c = 0, s = 0;
  for (let i = van; i < x.length; i++) {
    const h = (2 * Math.PI * i) / P;
    c += (x[i] - gem) * Math.cos(h);
    s += (x[i] - gem) * Math.sin(h);
  }
  const fase = Math.atan2(c, s) / (2 * Math.PI); // x ~ sin(2π(i/P + fase))
  const breed = lengte || k * P;
  const laatste = x.length - 1 - breed;
  return { begin: (Math.floor(laatste / P + fase) - fase) * P, lengte: breed, perioden: lengte ? breed / P : k };
}
