// @ts-check
/**
 * De schaal van de scoop, zoals op een digitale oscilloscoop (Mark 17-12): tijd per vakje en volt per
 * vakje in stappen van 1-2-5, op een scherm van tien bij acht vakjes. 0 is automatisch: dan kiest de
 * grafiek zelf.
 */

/** Zoveel vakjes is het scherm breed en hoog. */
export const VAKKEN_T = 10, VAKKEN_V = 8;
/** Tijd per vakje in seconden. */
export const TIJD_DIV = [1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1];
/** Volt per vakje. */
export const VOLT_DIV = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
/**
 * Tot en met deze tijd per vakje tekent de scoop elk monster (`scoop.js` houdt er 0,3 s van vast);
 * daarboven volstaat de gewone grafiek, met een punt per rasterstap.
 */
export const GOLF_TOT = 0.02;

const getal = (/** @type {number} */ x) => String(Number(x.toPrecision(3))).replace(".", ",");
/** Een tijd als "200 µs", "5 ms" of "1 s". */
export const tijdTekst = (/** @type {number} */ s) => (s < 1e-3 ? `${getal(s * 1e6)} µs` : s < 1 ? `${getal(s * 1e3)} ms` : `${getal(s)} s`);
/** Een spanning als "20 mV" of "5 V". */
export const voltTekst = (/** @type {number} */ v) => (v < 1 ? `${getal(v * 1e3)} mV` : `${getal(v)} V`);

/**
 * Een stap grover (+1) of fijner (−1). Vanuit automatisch begint hij bij de waarde het dichtst bij wat
 * er nu in beeld staat (`nu`, per vakje), zodat het beeld niet wegspringt.
 * @param {number[]} lijst
 * @param {number} waarde 0: automatisch
 * @param {number} stap
 * @param {number} [nu]
 */
export function volgendeDiv(lijst, waarde, stap, nu = 0) {
  if (!waarde) {
    const doel = nu > 0 ? nu : lijst[Math.floor(lijst.length / 2)];
    return lijst.reduce((a, b) => (Math.abs(Math.log(b / doel)) < Math.abs(Math.log(a / doel)) ? b : a));
  }
  return lijst[Math.min(lijst.length - 1, Math.max(0, lijst.indexOf(waarde) + stap))];
}

/**
 * Het gemiddelde dat eraf gaat bij AC-koppeling: zo is een kleine golf op een grote gelijkspanning te zien.
 * @param {ArrayLike<number>} y
 * @param {number} i0
 * @param {number} i1 tot en met
 */
export function gemiddelde(y, i0, i1) {
  let s = 0, n = 0;
  for (let i = Math.max(0, i0); i <= Math.min(y.length - 1, i1); i++) if (Number.isFinite(y[i])) { s += y[i]; n++; }
  return n ? s / n : 0;
}
