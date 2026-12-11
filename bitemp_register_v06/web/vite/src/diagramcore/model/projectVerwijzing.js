// @ts-check
/**
 * projectVerwijzing — verwijzen naar een element in een **ander project** (plan "2026-12-10
 * Gebruikte projecten", §4; Mark 10-12: gebruiken by reference, zonder kopiëren).
 *
 * Een verwijzing binnen het project was al `{ profielId, elementId }` (datatype
 * "element-verwijzing") of als tekst `<profielId>::<elementId>` (`vreemd.js`, de boomsleutels).
 * Met een project ervoor:
 *
 *     { projectId, profielId, elementId }      als waarde van een eigenschap
 *     @<projectId>::<profielId>::<elementId>   als tekst (node-id, uiteinde van een relatie)
 *
 * De `@` maakt de tekstvorm zelfbeschrijvend: een element-id mag zelf `::` bevatten (een element
 * uit een andere taal), dus aan het aantal delen is niet te zien of er een project voor staat.
 * Code die de `@` niet kent, ziet geen verwijzing en slaat de node over.
 *
 * Zonder `projectId` (of met het id van het werkproject) is het een verwijzing binnen het
 * project. De **versie** van het gebruikte project staat niet in de verwijzing: het werkproject
 * ziet één versie van een gebruikt project (`structuur.gebruikt`).
 *
 * Puur.
 */

export const SCHEIDER = "::";
/** Voorvoegsel van de tekstvorm met een project. */
export const PROJECT_TEKEN = "@";

/**
 * @typedef {{projectId?: string|null, profielId: string, elementId: string}} ElementRef
 */

/**
 * Tekstvorm van een verwijzing. Zonder project: `<profielId>::<elementId>`.
 * @param {ElementRef|null|undefined} ref
 * @returns {string|null}
 */
export function verwijzingTekst(ref) {
  if (!ref?.profielId || !ref?.elementId) return null;
  const kaal = `${ref.profielId}${SCHEIDER}${ref.elementId}`;
  return ref.projectId ? `${PROJECT_TEKEN}${ref.projectId}${SCHEIDER}${kaal}` : kaal;
}

/**
 * Lees een tekstvorm terug: met `@` vooraan is het eerste deel het project. Een element-id mag
 * zelf `::` bevatten; alles na het profiel is het id.
 * @param {string|null|undefined} tekst
 * @returns {ElementRef|null}
 */
export function leesVerwijzing(tekst) {
  if (typeof tekst !== "string" || !tekst) return null;
  const metProject = tekst.startsWith(PROJECT_TEKEN);
  const delen = (metProject ? tekst.slice(PROJECT_TEKEN.length) : tekst).split(SCHEIDER);
  if (delen.length < (metProject ? 3 : 2) || delen.some((d) => !d)) return null;
  if (metProject) return { projectId: delen[0], profielId: delen[1], elementId: delen.slice(2).join(SCHEIDER) };
  return { projectId: null, profielId: delen[0], elementId: delen.slice(1).join(SCHEIDER) };
}

/**
 * Wijst de verwijzing naar een ander project dan het werkproject?
 * @param {ElementRef|null|undefined} ref
 * @param {string|null} [werkprojectId]
 */
export function isAnderProject(ref, werkprojectId = null) {
  return !!ref?.projectId && ref.projectId !== werkprojectId;
}

/**
 * Dezelfde verwijzing? (project leeg = werkproject)
 * @param {ElementRef|null|undefined} a
 * @param {ElementRef|null|undefined} b
 */
export function zelfdeVerwijzing(a, b) {
  return !!a && !!b && (a.projectId || null) === (b.projectId || null) && a.profielId === b.profielId && a.elementId === b.elementId;
}
