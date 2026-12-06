// @ts-check
/**
 * delenBinnen — ligt er op dit diagram een **deel** van het element binnen zijn vlak?
 *
 * Nesting als weergave van een relatie (Mark, 06-12-2026), te onderscheiden van bevatten:
 *
 *   - **bevatten** (`ElementType.containerVoor`: package, pool, grouping) is lidmaatschap in het
 *     model: één ouder, een plek in de projectboom, het lid reist mee als kind van de container;
 *   - **een deel in de buik van het geheel** is alleen een manier van tekenen. Een compositie of
 *     aggregatie zegt niet "zit in": een deel kan bij meer gehelen horen, en in de boom staat
 *     alles naast elkaar (zoals in Archi). Tekent iemand het deel binnen het geheel, dan
 *     verdwijnt de lijn (`edgePresentatie.verbergBijNesting`, al sinds 20-10) en zet een vorm
 *     die dat wil (`ShapeRenderer.leestDelen`, de ArchiMate-box) de naam bovenaan.
 *
 * Dezelfde geometrische regel als `verbergBijNesting` (materialiseerConnectoren): het midden van
 * het deel ligt binnen de rechthoek van het geheel, en er loopt een relatie geheel → deel van
 * een type met `verbergBijNesting`. Puur: het canvas (SjabloonShape) en de tekenaar (index.js)
 * geven elk hun eigen vlakken in absolute coördinaten.
 */

/** Verbergt dit connectortype zijn lijn bij nesting? (edgePresentatie als gegevens; een functie telt niet.) */
const verbergtBijNesting = (type) => typeof type?.edgePresentatie === "object" && !!type.edgePresentatie?.verbergBijNesting;

/**
 * De element-id's die via een relatie met `verbergBijNesting` deel zijn van `elementId`.
 * @param {string} elementId
 * @param {Record<string, Object>|null|undefined} elements
 * @param {Record<string, Object>|null|undefined} elementTypesById
 * @returns {Set<string>}
 */
export function delenVan(elementId, elements, elementTypesById) {
  const delen = new Set();
  for (const c of Object.values(elements || {})) {
    if (c?.source !== elementId || !c.target || c.target === elementId) continue;
    if (verbergtBijNesting(elementTypesById?.[c.elementType])) delen.add(c.target);
  }
  return delen;
}

/**
 * @param {{x: number, y: number, w: number, h: number}} vlak - het geheel, absoluut
 * @param {Set<string>} delen - element-id's (delenVan)
 * @param {Iterable<{elementId: string, x: number, y: number, w: number, h: number}>} vlakken - de voorkomens op het diagram, absoluut
 * @returns {boolean}
 */
export function heeftDeelBinnen(vlak, delen, vlakken) {
  if (!delen.size || !(vlak?.w > 0) || !(vlak?.h > 0)) return false;
  for (const v of vlakken) {
    if (!delen.has(v.elementId)) continue;
    const mx = v.x + (v.w || 0) / 2;
    const my = v.y + (v.h || 0) / 2;
    if (mx >= vlak.x && mx <= vlak.x + vlak.w && my >= vlak.y && my <= vlak.y + vlak.h) return true;
  }
  return false;
}

/**
 * De voorkomens die op dit diagram een deel in hun buik hebben, met hun plek in de stapel: het
 * geheel ligt ónder zijn delen, een groter geheel onder een kleiner (delen van delen). Zonder dit
 * dekt een geheel dat later op het diagram kwam zijn delen af. Waarden −9 … −1: boven de
 * achtergrondkaders (−10), onder de gewone elementen (0). Containers (`containerVoor`) doen niet
 * mee: die nesten hun leden zelf.
 * @param {Record<string, Object>|null|undefined} elements
 * @param {{nodes?: Array<{elementId: string, nodeId?: string, position?: {x: number, y: number}, size?: {width: number, height: number}}>}|null|undefined} diagram
 * @param {Record<string, Object>|null|undefined} elementTypesById
 * @param {(ref: Object) => {w: number, h: number}} maatVan - de getekende maat van een voorkomen
 * @param {(ref: Object) => string} idVan - voorkomen-id
 * @returns {Map<string, number>} voorkomen-id → zIndex
 */
export function stapelVanGehelen(elements, diagram, elementTypesById, maatVan, idVan) {
  const uit = new Map();
  const nodes = (diagram?.nodes || []).filter((n) => n?.position && elements?.[n.elementId]);
  if (nodes.length < 2) return uit;
  const vlakken = nodes.map((n) => ({ ref: n, elementId: n.elementId, x: n.position.x, y: n.position.y, ...maatVan(n) }));
  const gehelen = [];
  const delenCache = new Map();
  for (const v of vlakken) {
    const type = elementTypesById?.[elements[v.elementId].elementType];
    if (!type || type.isConnector || type.containerVoor) continue;
    if (!delenCache.has(v.elementId)) delenCache.set(v.elementId, delenVan(v.elementId, elements, elementTypesById));
    const delen = delenCache.get(v.elementId);
    if (delen.size && heeftDeelBinnen(v, delen, vlakken.filter((a) => a !== v))) gehelen.push(v);
  }
  gehelen.sort((a, b) => b.w * b.h - a.w * a.h);
  gehelen.forEach((v, i) => uit.set(idVan(v.ref), -9 + Math.min(i, 8)));
  return uit;
}
