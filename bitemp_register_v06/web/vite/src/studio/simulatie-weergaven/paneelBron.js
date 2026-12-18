// @ts-check
/**
 * paneelBron — welk paneel hoort bij het schema dat je simuleert (plan "Profiel Paneel", stap 2)?
 *
 *  1. Een paneel uit het model (profiel Paneel): een realisatie die naar onderdelen van dit schema wijst.
 *  2. Anders het vaste paneel uit de code (panelen.js), gevonden op naam. Zo houdt een project zonder
 *     paneel, zoals een oudere stem, zijn bespeelbare paneel.
 *
 * Beide komen in dezelfde vorm terug, met het model erbij waaruit het front getekend wordt. Puur.
 */
import { modelUitPaneel, panelenUitModel } from "../../diagramprofielen/paneel/omzetten.js";
import { paneelVoor, vingerafdruk } from "./panelen.js";

/**
 * @typedef {Object} GevondenPaneel
 * @property {string} id                      om te kiezen als er meer zijn
 * @property {string} naam
 * @property {any} paneel                     zie panelen.js (`Paneel`)
 * @property {Record<string, string>} controls  sleutel → onderdeel in het schema (alleen wat gekoppeld is)
 * @property {Record<string, string>} poorten   sleutel → pootje in het schema
 * @property {boolean} gemeten                kloppen de gemeten waarden voor dit schema?
 * @property {{elements: Record<string, any>, diagrams: Record<string, any>}} staat  waaruit de fronts getekend worden
 * @property {boolean} uitModel
 */

/** Een aansluiting als geheel mag ook: dan telt haar eerste pootje. */
function pootjeVan(/** @type {Record<string, any>} */ elements, /** @type {string} */ id) {
  if (elements[id]?.elementType === "pootje") return id;
  return Object.values(elements).find((e) => e?.elementType === "pootje" && e.data?.randVan === id)?.id || id;
}

/**
 * @param {Record<string, any>} elements van het schema
 * @param {Iterable<string>} onderdelen de elementen van dit schema (`spiceBereik`)
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}|null} paneelStaat het model in de taal Paneel
 * @returns {GevondenPaneel[]} het beste eerst; leeg als er geen paneel bij hoort
 */
export function panelenBij(elements, onderdelen, paneelStaat) {
  const inSchema = new Set(onderdelen);
  const afdruk = vingerafdruk(elements, inSchema);
  /** @type {(GevondenPaneel & {raak: number})[]} */
  const uit = [];
  for (const p of paneelStaat ? panelenUitModel(paneelStaat) : []) {
    /** @type {Record<string, string>} */
    const controls = {};
    /** @type {Record<string, string>} */
    const poorten = {};
    for (const [s, ref] of Object.entries(p.koppeling)) {
      // Een onderdeel uit een ander project hoort niet bij dit schema.
      if (ref.projectId || !inSchema.has(ref.elementId)) continue;
      if (s.startsWith("poort:")) poorten[s.slice(6)] = pootjeVan(elements, ref.elementId);
      else controls[s] = ref.elementId;
    }
    const raak = Object.keys(controls).length + Object.keys(poorten).length;
    if (!raak) continue;
    uit.push({ id: p.realisatieId, naam: p.realisatie ? `${p.paneel.naam}: ${p.realisatie}` : p.paneel.naam, paneel: p.paneel, controls, poorten, gemeten: !!p.paneel.gemetenBij && p.paneel.gemetenBij === afdruk, staat: /** @type {any} */ (paneelStaat), uitModel: true, raak });
  }
  if (uit.length) return uit.sort((a, b) => b.raak - a.raak || a.naam.localeCompare(b.naam, "nl"));
  const vast = paneelVoor(elements, inSchema);
  if (!vast) return [];
  const staat = modelUitPaneel(vast.paneel, { koppel: () => null });
  const [terug] = panelenUitModel(staat);
  return [{ id: `vast:${vast.paneel.id}`, naam: vast.paneel.naam, paneel: terug.paneel, controls: vast.controls, poorten: vast.poorten, gemeten: vast.gemeten, staat, uitModel: false }];
}
