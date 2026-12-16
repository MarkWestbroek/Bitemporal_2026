// @ts-check
/**
 * Een oscillator ijken (SIMSCH, 14-12): het digitale deel van de simulatie, niet van het schema.
 *
 * Een echte 1 V/oct-oscillator is nooit precies: de schaaltrimmer staat er net naast en hoge tonen
 * zakken iets door de reset van de comparator. Polyfone synthesizers lossen dat op met een
 * stemroutine: een processor meet de oscillator en corrigeert de stuurspanning. Hier hetzelfde:
 *
 * 1. `ijk` draait een eigen kopie van de live motor kort op een reeks CV-waarden en meet op een
 *    knoop de frequentie (de poort open, zodat ook een stem achter een VCA klinkt);
 * 2. de metingen vormen een tabel (CV → frequentie);
 * 3. `cvVoorNoot` keert de tabel om: welke CV geeft deze midi-noot (A4 = 440 Hz)? Een gladde
 *    kromme door de meetpunten, buiten de tabel doorgetrokken.
 *
 * Het schema weet er niets van; de tabel hoort bij de run (zie plan Live simulatie §8.23).
 */
import { maakLive, LIVE_FS } from "./live.js";

/**
 * De grondfrequentie van een periodiek signaal: opgaande doorgangen door het midden, met
 * hysterese (een tiende van de uitslag) zodat ruis en boventonen geen extra doorgangen geven.
 * @param {ArrayLike<number>} x de monsters
 * @param {number} fs bemonsterfrequentie (Hz)
 * @returns {number|null} Hz, of null als er geen twee volle perioden in zitten of de perioden
 *   de twee helften van de meting een andere frequentie geven (geen vaste toon)
 */
export function meetFrequentie(x, fs) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < x.length; i++) {
    if (x[i] < lo) lo = x[i];
    if (x[i] > hi) hi = x[i];
  }
  if (!(hi - lo > 1e-6)) return null;
  const midden = (lo + hi) / 2, h = (hi - lo) / 10;
  /** @type {number[]} */
  const op = [];
  let laag = x[0] < midden - h;
  for (let i = 1; i < x.length; i++) {
    if (laag && x[i] >= midden) {
      // Tussen twee monsters in: lineair, voor een fijnere meting dan één monster.
      const d = x[i] - x[i - 1];
      op.push(i - 1 + (d ? (midden - x[i - 1]) / d : 1));
      laag = false;
    } else if (!laag && x[i] < midden - h) laag = true;
  }
  if (op.length < 3) return null;
  // Alleen een vaste toon telt: geven de eerste en de tweede helft van de meting een andere
  // frequentie (een filter dat de grondtoon wegneemt en zelf meezingt, zwevingen), dan is er
  // niets te meten. Losse perioden mogen wisselen: een periode van een heel aantal monsters, of
  // een golfvorm die om en om iets eerder door het midden gaat.
  if (op.length >= 9) {
    const h = Math.floor(op.length / 2);
    const f1 = h / (op[h] - op[0]), f2 = (op.length - 1 - h) / (op[op.length - 1] - op[h]);
    if (Math.abs(f1 / f2 - 1) > 0.01) return null;
  }
  return ((op.length - 1) * fs) / (op[op.length - 1] - op[0]);
}

/**
 * Welke toon er klinkt, in Hz. De toon op een knoop zetten we zelf: die is bekend. Een oscillator in
 * het schema krijgt alleen een stuurspanning; die staat zelden precies op de noot, dus die wordt
 * gemeten. De noot helpt dan kiezen: een meting op een veelvoud ervan is een boventoon.
 * @param {ArrayLike<number>|null|undefined} x de monsters waarop gemeten wordt
 * @param {number} fs
 * @param {{bekend?: number|null, verwacht?: number|null}} [opties]
 * @returns {{f: number, gemeten: boolean} | null} null: geen toon (ruis, stilte, gelijkspanning)
 */
export function toonVan(x, fs, { bekend = null, verwacht = null } = {}) {
  if (bekend) return { f: bekend, gemeten: false };
  const f = x?.length ? meetFrequentie(x, fs) : null;
  if (!f) return null;
  const keer = verwacht ? Math.max(1, Math.round(f / verwacht)) : 1;
  return { f: f / keer, gemeten: true };
}

/** De CV-waarden waarop `ijk` standaard meet: −3 tot +4 V om de halve volt (C1 tot C8 bij 1 V/oct). */
export const IJK_CV = Array.from({ length: 15 }, (_, i) => -3 + i / 2);

/**
 * Meet de oscillator op een reeks CV-waarden.
 * @param {(cv: number) => string} netlijstVoor de netlijst met de CV op deze waarde en de poort open
 * @param {string} knoop de knoop waarop gemeten wordt (zoals de netlijst hem noemt)
 * @param {{cv?: number[], inloop?: number, meetduur?: number, fs?: number, overbemonster?: number,
 *   chips?: Record<string, import("./toestandsmodel/digitaal.js").Chip>,
 *   opVoortgang?: (deel: number) => void | Promise<void>}} [opties]
 *   inloop: zoveel seconden eerst laten lopen (de envelop en de oscillator komen op gang);
 *   meetduur: zoveel seconden daarna meten; overbemonster: zoals de run (anders meet je een
 *   andere oscillator: op 48 kHz klapt een comparator alleen op een monster om); chips: de digitale
 *   chips uit een toestandsdiagram, dezelfde als in de run
 * @returns {Promise<{cv: number, f: number|null}[]>}
 */
export async function ijk(netlijstVoor, knoop, { cv = IJK_CV, inloop = 0.05, meetduur = 0.1, fs = LIVE_FS, overbemonster = 1, chips, opVoortgang } = {}) {
  const uit = [];
  for (let i = 0; i < cv.length; i++) {
    const live = maakLive(netlijstVoor(cv[i]), { knopen: [knoop], stap: 1 / fs, overbemonster, chips });
    live.verder(Math.round(inloop * fs));
    const r = live.verder(Math.round(meetduur * fs));
    const x = r[`v(${knoop.toLowerCase()})`] || [];
    uit.push({ cv: cv[i], f: meetFrequentie(x, fs) });
    await opVoortgang?.((i + 1) / cv.length);
  }
  return uit;
}

/**
 * De bruikbare punten van een meting: met een frequentie, en oplopend in zowel CV als frequentie
 * (een punt waar de oscillator niet hoger ging, valt weg).
 * @param {{cv: number, f: number|null}[]} metingen
 * @returns {{cv: number, f: number}[]}
 */
export function ijkTabel(metingen) {
  const goed = /** @type {{cv: number, f: number}[]} */ (metingen.filter((m) => m.f != null && m.f > 0)).sort((a, b) => a.cv - b.cv);
  /** @type {{cv: number, f: number}[]} */
  const tabel = [];
  for (const m of goed) if (!tabel.length || m.f > tabel[tabel.length - 1].f) tabel.push(m);
  return tabel;
}

/** De frequentie van een midi-noot (69 = A4 = 440 Hz). */
const hzVan = (/** @type {number} */ noot) => 440 * 2 ** ((noot - 69) / 12);

/**
 * De CV die deze midi-noot geeft volgens de tabel: een gladde, stijgende kromme door de
 * meetpunten (monotone kubische interpolatie, Fritsch–Carlson) van log2(f) naar CV. Rechte stukken
 * tussen de punten zijn te grof: de oscillator buigt, en midden tussen twee punten scheelt dat bij
 * 1 V afstand tot 13 cent. Buiten de tabel doorgetrokken langs de helling van het eindpunt. Zonder
 * bruikbare tabel (minder dan twee punten): ongeijkt, 1 V per octaaf met C4 = 0 V.
 * @param {{cv: number, f: number}[]} tabel uit `ijkTabel`
 * @param {number} noot
 */
export function cvVoorNoot(tabel, noot) {
  if (!tabel || tabel.length < 2) return (noot - 60) / 12;
  const x = tabel.map((m) => Math.log2(m.f)), y = tabel.map((m) => m.cv);
  const n = x.length;
  const d = x.slice(1).map((xi, i) => (y[i + 1] - y[i]) / (xi - x[i]));
  // Hellingen in de punten (Fritsch–Carlson): het harmonisch gemiddelde, 0 bij een omkeer.
  const m = x.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    return d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  });
  const doel = Math.log2(hzVan(noot));
  if (doel <= x[0]) return y[0] + (doel - x[0]) * m[0];
  if (doel >= x[n - 1]) return y[n - 1] + (doel - x[n - 1]) * m[n - 1];
  let i = 0;
  while (x[i + 1] < doel) i++;
  const h = x[i + 1] - x[i], t = (doel - x[i]) / h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
}

/**
 * Hoe vals de oscillator ongeijkt is: per meetpunt het verschil (cent) tussen de gemeten
 * frequentie en wat 1 V/oct zou geven, ten opzichte van het punt op 0 V.
 * @param {{cv: number, f: number}[]} tabel
 * @returns {{cv: number, cent: number}[]}
 */
export function afwijking(tabel) {
  const nul = tabel.find((m) => m.cv === 0) || tabel[0];
  if (!nul) return [];
  return tabel.map((m) => ({ cv: m.cv, cent: Math.round(1200 * (Math.log2(m.f / nul.f) - (m.cv - nul.cv))) }));
}
