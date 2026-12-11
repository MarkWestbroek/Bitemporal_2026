// @ts-check
/**
 * bibliotheek/mappen — waar de onderdeeldefinities in de projectboom staan: de map
 * **Bibliotheek** in de wortel, met per KiCad-bibliotheek een submap (Bibliotheek/Timer,
 * Bibliotheek/Device, Bibliotheek/Custom), zoals KiCad ze groepeert. Een definitie zonder
 * herkomst uit KiCad (zelf gemaakt) staat in Bibliotheek zelf.
 *
 * Besluit Mark (10-12): de bibliotheek begint als map in hetzelfde project ("kan altijd
 * gerefactored"); later een apart, voor de meesten alleen-lezen project. De verwijzing van een
 * onderdeel gaat via het id van de definitie, dus een schema verandert niet als de bibliotheek
 * verhuist.
 *
 * Puur: rekent een plan uit op de mappen en plaatsingen van de Studio (useModellerenStore:
 * `mappen` {id: {naam, ouderId}}, `plaatsing` {sleutel: mapId}, elementsleutel
 * `el::<profiel>::<id>`). De Studio voert het uit met `nieuweMappen` en `plaatsPerMap`.
 * Een definitie die al ergens in de boom staat, blijft waar ze staat (je kunt haar zelf
 * verplaatst hebben); bestaande mappen met dezelfde naam worden hergebruikt.
 */
import { DEFINITIE_TYPE } from "./definitie.js";

/** De naam van de map in de wortel van de boom. */
export const BIBLIOTHEEK_MAP = "Bibliotheek";

/** De sleutel van een element zonder diagram in de projectboom (zoals modellerenActivity.jsx). */
export const elementSleutel = (profielId, elementId) => `el::${profielId}::${elementId}`;

/**
 * Het pad van een definitie in de boom: Bibliotheek, en de bibliotheek uit het lib_id.
 * @param {any} definitie
 * @returns {string[]}
 */
export function mapPad(definitie) {
  const libId = String(definitie?.data?.bibliotheek || "");
  const bib = libId.includes(":") ? libId.split(":")[0] : "";
  return bib ? [BIBLIOTHEEK_MAP, bib] : [BIBLIOTHEEK_MAP];
}

/**
 * Het plan om de definities in de map Bibliotheek te zetten.
 * @param {{mappen?: Record<string, {naam: string, ouderId?: string|null}>, plaatsing?: Record<string, string>,
 *   profielId: string, elements: Record<string, any>, ids?: string[], maakId: () => string}} p
 *   `ids`: alleen deze definities (standaard: alle definities in het model die nog nergens staan)
 * @returns {{nieuweMappen: {naam: string, ouderId: string|null, mapId: string}[], keysPerMap: Record<string, string[]>, geplaatst: number}}
 */
export function bibliotheekPlan({ mappen = {}, plaatsing = {}, profielId, elements, ids, maakId }) {
  /** @type {{naam: string, ouderId: string|null, mapId: string}[]} */
  const nieuweMappen = [];
  /** @type {Record<string, string[]>} */
  const keysPerMap = {};
  /** Een map met deze naam onder deze ouder: bestaand, al gepland, of nieuw. */
  const kind = (ouderId, naam) => {
    const bestaand = Object.entries(mappen).find(([, m]) => (m.ouderId || null) === ouderId && m.naam === naam)?.[0];
    if (bestaand) return bestaand;
    const gepland = nieuweMappen.find((m) => m.ouderId === ouderId && m.naam === naam);
    if (gepland) return gepland.mapId;
    const mapId = maakId();
    nieuweMappen.push({ naam, ouderId, mapId });
    return mapId;
  };
  const definities = (ids ? ids.map((id) => elements?.[id]) : Object.values(elements || {})).filter((e) => e?.elementType === DEFINITIE_TYPE);
  let geplaatst = 0;
  for (const d of definities) {
    const sleutel = elementSleutel(profielId, d.id);
    if (plaatsing[sleutel] && mappen[plaatsing[sleutel]]) continue;
    let mapId = /** @type {string|null} */ (null);
    for (const naam of mapPad(d)) mapId = kind(mapId, naam);
    (keysPerMap[/** @type {string} */ (mapId)] ||= []).push(sleutel);
    geplaatst++;
  }
  return { nieuweMappen, keysPerMap, geplaatst };
}

/** De sleutel van een diagram in de projectboom (`plaatsing`). */
export const diagramSleutel = (profielId, diagramId) => `${profielId}::${diagramId}`;

/**
 * De binnenkant van een definitie (1.13.0) hoort in dezelfde map als de definitie: plan voor de
 * binnenkanten die nog nergens staan, van definities die wél een map hebben.
 * @param {{plaatsing?: Record<string, string>, profielId: string, elements: Record<string, any>, diagrams: Record<string, any>}} p
 * @returns {Record<string, string[]>} map-id → sleutels
 */
export function binnenkantPlan({ plaatsing = {}, profielId, elements, diagrams }) {
  /** @type {Record<string, string[]>} */
  const perMap = {};
  for (const d of Object.values(elements || {})) {
    if (d?.elementType !== DEFINITIE_TYPE) continue;
    const diagramId = d.data?.gedragDiagramId;
    const mapId = plaatsing[elementSleutel(profielId, d.id)];
    if (!diagramId || !diagrams?.[diagramId] || !mapId) continue;
    const sleutel = diagramSleutel(profielId, diagramId);
    if (plaatsing[sleutel]) continue;
    (perMap[mapId] ||= []).push(sleutel);
  }
  return perMap;
}

/**
 * Een behuizing (1.14.0) staat op geen diagram; ze hoort in de map van het diagram waar haar eerste
 * deel op staat. Plan voor de behuizingen die nog nergens staan.
 * @param {{plaatsing?: Record<string, string>, profielId: string, elements: Record<string, any>, diagrams: Record<string, any>}} p
 * @returns {Record<string, string[]>} map-id → sleutels
 */
export function behuizingPlan({ plaatsing = {}, profielId, elements, diagrams }) {
  /** @type {Record<string, string[]>} */
  const perMap = {};
  const behuizingen = new Set(Object.values(elements || {}).map((e) => e?.data?.behuizing).filter(Boolean));
  for (const id of behuizingen) {
    const sleutel = elementSleutel(profielId, id);
    if (!elements[id] || plaatsing[sleutel]) continue;
    const delen = Object.values(elements).filter((e) => e?.data?.behuizing === id).sort((a, b) => (Number(a.data?.eenheid) || 1) - (Number(b.data?.eenheid) || 1));
    let mapId = null;
    for (const deel of delen) {
      const d = Object.values(diagrams || {}).find((dg) => (dg?.nodes || []).some((n) => n.elementId === deel.id));
      mapId = d ? plaatsing[diagramSleutel(profielId, d.id)] : null;
      if (mapId) break;
    }
    if (mapId) (perMap[mapId] ||= []).push(sleutel);
  }
  return perMap;
}
