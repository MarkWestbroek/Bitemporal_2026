// @ts-check
/**
 * softwareBron — van een beschrijving naar de code van een softwareonderdeel (Schakeling 1.71.0).
 *
 * `softwareOnderdelen` (softwareOnderdeel.js) leest het model en maakt per onderdeel een **bron**: platte
 * gegevens, zonder functies en zonder module. Deze functie maakt daar de chip en de code van. Ze staat
 * los, zonder iets van het model of de Studio, zodat een AudioWorklet haar kan aanroepen: daar komen
 * alleen bytes en platte gegevens aan (eis SIMSCH, 26-12).
 *
 *   const { chips, extern, software, meldingen } = softwareUitBronnen(bronnen, artefactVan);
 *   globalThis.omniumSoftware = extern;            // in de worklet
 */
import { mmbSoftware } from "./simulatie/toestandsmodel/software.js";

/**
 * @typedef {{bron: string, repo?: string, versie?: string, projectId?: string}} SoftwareRef
 * @typedef {{onderdeel: string, element: string, naam: string, artefact: SoftwareRef, type: string, tik: number,
 *   poorten: {pootje: string, poort: string, soort: string, richting: "in"|"uit"}[],
 *   knoppen: {id: string, sleutel: string, waarde: number, soort: "knop"|"schakelaar", bereik?: [number, number], eenheid?: string}[], opties: Record<string, any>}} SoftwareBron
 *   waar een onderdeel uit rekent. `element` is het id van het onderdeel; de sleutel van een knop is
 *   `<element-id>#<knop-id>`; `bereik` en `eenheid` komen uit de instelling van de definitie (de module kent ze niet)
 *   en zijn in de eenheid van de module; een schakelaar is 0 of 1. `opties` is wat `mmbSoftware` krijgt (met `naam`: het subcircuit).
 * @typedef {BufferSource | WebAssembly.Module | {exemplaar: () => any} | null | undefined} Artefact
 */

/**
 * @param {Record<string, SoftwareBron>} bronnen per subcircuit, van `softwareOnderdelen`
 * @param {(ref: SoftwareRef) => Artefact} artefactVan
 * @param {{maak?: typeof mmbSoftware}} [opties]
 * @returns {{chips: Record<string, any>, extern: Record<string, Function>, software: Record<string, ReturnType<typeof mmbSoftware>>,
 *   meldingen: {subckt: string, onderdeel: string, reden: string}[]}}  nooit een fout
 */
export function softwareUitBronnen(bronnen, artefactVan, { maak = mmbSoftware } = {}) {
  /** @type {ReturnType<typeof softwareUitBronnen>} */
  const uit = { chips: {}, extern: {}, software: {}, meldingen: [] };
  /** Een module wordt één keer gecompileerd, ook met tien onderdelen. @type {Map<any, any>} */
  const gecompileerd = new Map();
  for (const [subckt, b] of Object.entries(bronnen || {})) {
    try {
      const sw = maak(/** @type {any} */ (moduleVan(artefactVan(b.artefact), b.artefact, gecompileerd)), { ...b.opties, naam: subckt });
      uit.chips[subckt] = sw.chip;
      Object.assign(uit.extern, sw.extern);
      uit.software[subckt] = sw;
    } catch (fout) {
      uit.meldingen.push({ subckt, onderdeel: b.onderdeel, reden: String(/** @type {any} */ (fout)?.message || fout) });
    }
  }
  return uit;
}

/**
 * Het artefact als iets dat `mmbSoftware` aanneemt; bytes worden één keer gecompileerd.
 * @param {Artefact} artefact @param {SoftwareRef} ref @param {Map<any, any>} gecompileerd
 */
export function moduleVan(artefact, ref, gecompileerd) {
  if (!artefact) throw new Error(`het artefact ${ref.bron}${ref.versie ? ` (${ref.versie})` : ""} is niet geladen`);
  if (typeof (/** @type {any} */ (artefact)).exemplaar === "function" || artefact instanceof WebAssembly.Module) return artefact;
  if (!gecompileerd.has(artefact)) gecompileerd.set(artefact, new WebAssembly.Module(/** @type {BufferSource} */ (artefact)));
  return gecompileerd.get(artefact);
}
