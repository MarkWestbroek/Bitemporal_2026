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
 *     <projectId>::<profielId>::<elementId>    als tekst (node-id, uiteinde van een relatie)
 *
 * Zonder `projectId` (of met het id van het werkproject) is het een verwijzing binnen het
 * project. De **versie** van het gebruikte project staat niet in de verwijzing: het werkproject
 * ziet één versie van een gebruikt project (`structuur.gebruikt`).
 *
 * Puur.
 */

export const SCHEIDER = "::";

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
  return [ref.projectId || null, ref.profielId, ref.elementId].filter(Boolean).join(SCHEIDER);
}

/**
 * Lees een tekstvorm terug. Twee delen = binnen het project, drie = met project. Een element-id
 * mag zelf `::` bevatten (een vreemd element): alles na het tweede (of eerste) deel is het id.
 * @param {string|null|undefined} tekst
 * @param {{metProject?: boolean}} [opties] - `metProject: false`: lees altijd als twee delen
 * @returns {ElementRef|null}
 */
export function leesVerwijzing(tekst, { metProject = true } = {}) {
  if (typeof tekst !== "string") return null;
  const delen = tekst.split(SCHEIDER);
  if (delen.length < 2 || delen.some((d) => !d)) return null;
  if (metProject && delen.length >= 3) return { projectId: delen[0], profielId: delen[1], elementId: delen.slice(2).join(SCHEIDER) };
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
