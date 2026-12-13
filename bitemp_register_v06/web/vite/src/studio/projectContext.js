// @ts-check
/**
 * projectContext — **de stand van een project**, voor wie een model wil lezen zonder te weten of
 * het het werkproject is of een gebruikt project (plan "2026-12-10 Gebruikte projecten", fase 0).
 *
 * Tot nu was er één project in het geheugen: "de store van deze taal"
 * (`getProfieltype(id).useStore`) wás het werkproject. Met gebruikte projecten is dat niet meer
 * genoeg. Deze module is de ene plek die het verschil kent:
 *
 *   - zonder `projectId`, of met het id van het werkproject: de store van de taal (bewerkbaar);
 *   - met het id van een gebruikt project: zijn geladen stand (alleen-lezen).
 *
 * Bestaande aanroepers die `getProfieltype(id).useStore` gebruiken blijven werken (dat is het
 * werkproject). Wie ook over projecten heen moet lezen, vraagt het hier. Later (fase 6 van het
 * plan, naast elkaar bewerken) geeft deze module ook bewerkbare stores van een tweede project.
 */
import { getProfieltype } from "./profieltypeRegistry.js";
import { standVanGebruikt, useGebruikteProjecten } from "./gebruikt/gebruikteProjectenStore.js";

/** @type {() => string|null} */
let _werkprojectId = () => null;

/** De Modelleren-activiteit meldt hier hoe het id van het werkproject te lezen is. */
export function zetWerkprojectBron(fn) {
  _werkprojectId = typeof fn === "function" ? fn : () => null;
}

export const werkprojectId = () => _werkprojectId();

/** @type {() => boolean} */
let _werkprojectOpServer = () => false;

/** De Modelleren-activiteit meldt hier of het werkproject op de server staat. */
export function zetWerkprojectOpServerBron(fn) {
  _werkprojectOpServer = typeof fn === "function" ? fn : () => false;
}

/**
 * Het id van het werkproject **als het op de server staat**, anders null. Ook een project dat
 * alleen lokaal bestaat heeft een id; wie iets bij het project in het register bewaart (een
 * simulatierun, 13-12) heeft het id nodig waaronder de server het project kent.
 */
export const werkprojectIdOpServer = () => (_werkprojectOpServer() ? _werkprojectId() : null);

/** Is dit het werkproject (of geen project genoemd)? */
export const isWerkproject = (projectId) => !projectId || projectId === _werkprojectId();

/**
 * De stand van één taal in een project.
 * @param {string|null|undefined} projectId
 * @param {string} profielId
 * @returns {{elements: Record<string, any>, diagrams: Record<string, any>, alleenLezen: boolean, projectId: string|null, projectNaam: string|null}|null}
 *   null als het project niet geladen is of de taal er niet in zit
 */
export function standVan(projectId, profielId) {
  if (isWerkproject(projectId)) {
    const st = getProfieltype(profielId)?.useStore?.getState?.();
    return st ? { elements: st.elements || {}, diagrams: st.diagrams || {}, alleenLezen: false, projectId: _werkprojectId(), projectNaam: null } : null;
  }
  const stand = standVanGebruikt(/** @type {string} */ (projectId));
  const p = stand?.profielen?.[profielId];
  return p ? { elements: p.elements || {}, diagrams: p.diagrams || {}, alleenLezen: true, projectId: /** @type {string} */ (projectId), projectNaam: stand.project.naam } : null;
}

/**
 * Een element op verwijzing, in welk project ook.
 * @param {{projectId?: string|null, profielId?: string, elementId?: string}|null|undefined} ref
 */
export function elementVan(ref) {
  if (!ref?.profielId || !ref?.elementId) return null;
  return standVan(ref.projectId || null, ref.profielId)?.elements?.[ref.elementId] || null;
}

/** De geladen gebruikte projecten: `[{ id, naam, status, stand?, index? }]`. */
export function gebruikteProjecten() {
  return Object.values(useGebruikteProjecten.getState().projecten);
}
