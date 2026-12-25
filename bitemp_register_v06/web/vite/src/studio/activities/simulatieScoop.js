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
/** Volt per vakje. Tot 100 V: een buizenschakeling zwaait honderden volts (acht vakjes van 100 V is ±400 V). */
export const VOLT_DIV = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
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

/**
 * Het bereik van één signaal als elk signaal zijn eigen schaal heeft (Mark 25-12): de ingang en de
 * uitgang verschillen vaak zo veel dat er op één schaal maar één te zien is. Een signaal dat door nul
 * gaat krijgt een schaal rond nul, zodat de nullijnen van alle signalen op elkaar liggen; een signaal
 * dat aan één kant blijft (een voedingsspanning met rimpel) vult het scherm met zijn eigen zwaai.
 * Kleiner dan 1 mV (of 0,001 zonder eenheid) wordt het niet: anders vult ruis het scherm.
 * @param {number} min
 * @param {number} max
 */
export function eigenBereik(min, max) {
  if (!(max >= min)) return { min: -0.5, max: 0.5 };
  if (min < 0 && max > 0) { const a = Math.max(-min, max); min = -a; max = a; }
  if (max - min < 1e-3) { const midden = (min + max) / 2; min = midden - 5e-4; max = midden + 5e-4; }
  return { min, max };
}

/** Een bereik als "±100 mV" of "249 … 251 V"; zonder eenheid "±0,5". */
export function bereikTekst(min, max, eenheid = "V") {
  const een = (/** @type {number} */ v) => {
    const a = Math.abs(v);
    if (!eenheid) return `${v < 0 ? "−" : ""}${getal(a)}`;
    return `${v < 0 ? "−" : ""}${a < 1 ? `${getal(a * 1e3)} m${eenheid}` : `${getal(a)} ${eenheid}`}`;
  };
  return Math.abs(min + max) < 1e-9 * Math.max(1, Math.abs(max)) ? `±${een(max)}` : `${een(min)} … ${een(max)}`;
}
