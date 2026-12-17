// @ts-check
/**
 * De digitale chips van een live run uit hun toestandsdiagram (SIMSCH, 16-12; stap 3b van het plan
 * Digitale onderdelen). `digitaleChips` (M2-ELECTRONICA) leest en vertaalt; hier komt het diagram
 * vandaan: het open project of een gebruikt project (een bibliotheek).
 *
 * Een gepind gebruikt project is eerst alleen als index geladen: zijn diagrammen hebben een naam
 * maar geen inhoud. Wijst een chip naar zo'n diagram, dan halen we het project één keer volledig op
 * en vertalen opnieuw. Lukt dat niet, dan blijft er een melding en rekent de chip uit zijn
 * gedragsmodel. Deze functie gooit niet: een diagram mag het spelen nooit tegenhouden.
 *
 * Eén keer per run: de motor houdt de chips vast bij elke draai aan een knop.
 */
import { digitaleChips } from "../../diagramprofielen/schakeling/digitaleChips.js";

/**
 * @param {Record<string, any>} elements het model van de schakeling (het hele project)
 * @param {string} netlijst de netlijst die de motor rekent
 * @param {{standVan: (projectId: string|null, profielId: string) => ({elements: any, diagrams: any}|null),
 *   laadVolledig: (projectId: string) => Promise<any>}} bron `standVan` uit projectContext.js
 * @returns {Promise<{chips: Record<string, any>, meldingen: {subckt: string, onderdeel: string, reden: string}[], bronnen: Record<string, any>}>}
 */
export async function chipsVanRun(elements, netlijst, { standVan, laadVolledig }) {
  /** @type {Set<string>} projecten waarvan de inhoud van een diagram nog ontbreekt */
  const halen = new Set();
  const modelVan = (/** @type {{projectId?: string, profielId: string, diagramId: string}} */ ref) => {
    const stand = standVan(ref.projectId || null, ref.profielId);
    if (stand?.diagrams?.[ref.diagramId]?.nodes?.length) return stand;
    if (ref.projectId) halen.add(ref.projectId);
    return null;
  };
  try {
    const eerst = digitaleChips(elements, netlijst, modelVan);
    if (!halen.size) return eerst;
    await Promise.all([...halen].map((id) => Promise.resolve(laadVolledig(id)).catch(() => null)));
    return digitaleChips(elements, netlijst, modelVan);
  } catch (e) {
    return { chips: {}, bronnen: {}, meldingen: [{ subckt: "", onderdeel: "Digitale chips", reden: String(/** @type {any} */ (e)?.message || e) }] };
  }
}
