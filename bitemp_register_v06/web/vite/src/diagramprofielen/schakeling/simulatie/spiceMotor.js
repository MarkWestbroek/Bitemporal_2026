// @ts-check
/**
 * spiceMotor — een netlijst laten doorrekenen door ngspice in een Web Worker (spiceWorker.js).
 * De worker blijft staan voor een volgende run (het laden van de motor kost het meest). Loopt
 * de motor vast (dat gebeurt bij een regel die hij niet kan lezen), dan wordt de worker na
 * `maxSeconden` weggegooid en krijgt de aanroeper een fout. `breekSpiceAf` doet hetzelfde op
 * verzoek: ngspice zelf is niet te onderbreken, dus stoppen is de worker weggooien.
 */

/** @type {Worker|null} */
let worker = null;
/** @type {Promise<any>} */
let rij = Promise.resolve();
/** De run die nu loopt afbreken (gooit de worker weg), of null als er niets loopt. @type {((fout: Error) => void)|null} */
let breekLopende = null;

/** Fout van een run die op verzoek is afgebroken; herkenbaar aan `afgebroken`. */
export class SpiceAfgebroken extends Error {
  constructor() { super("De simulator is gestopt."); this.afgebroken = true; }
}

/** Breekt de run af die nu loopt; die eindigt met `SpiceAfgebroken`. Loopt er niets, dan gebeurt er niets. */
export function breekSpiceAf() {
  breekLopende?.(new SpiceAfgebroken());
}

function maakWorker() {
  return new Worker(new URL("./spiceWorker.js", import.meta.url), { type: "module" });
}

/**
 * @param {string} netlijst
 * @param {{maxSeconden?: number}} [opties]
 * @returns {Promise<{data: {name: string, values: Float64Array}[], punten: number, waarschuwingen: string[]}>}
 */
export function draaiSpice(netlijst, { maxSeconden = 120 } = {}) {
  const run = () =>
    new Promise((ok, mis) => {
      if (!worker) worker = maakWorker();
      const w = worker;
      const weg = (fout) => {
        clearTimeout(klok);
        breekLopende = null;
        w.terminate();
        if (worker === w) worker = null;
        mis(fout);
      };
      breekLopende = weg;
      const klok = setTimeout(() => weg(new Error(`De simulator gaf na ${maxSeconden} s geen antwoord en is gestopt.`)), maxSeconden * 1000);
      w.onmessage = (e) => {
        clearTimeout(klok);
        breekLopende = null;
        if (e.data?.fout) mis(new Error(e.data.fout));
        else ok(e.data);
      };
      w.onerror = (e) => weg(new Error(e.message || "De simulator kon niet starten."));
      w.postMessage({ netlijst });
    });
  // Eén run tegelijk: de motor heeft één netlijst in handen.
  const p = rij.then(run, run);
  rij = p.catch(() => {});
  return p;
}
