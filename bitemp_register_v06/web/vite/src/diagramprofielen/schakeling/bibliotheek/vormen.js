/**
 * Vormen van een onderdeel (profiel Schakeling 1.16.0, 11-12; Mark: "logische onderdelen kunnen
 * meerdere vormen hebben: dan zijn het gewoon dezelfde onderdelen met een andere weergave"). Velden
 * afgesproken met M2-ELECTRONICA:
 *
 * - Definitie: de standaardvorm in `data.symbool` (of `data.delen[i].symbool`), andere vormen in
 *   `data.vormen` (of `data.delen[i].vormen`): `{demorgan: {symbool}, ieee: {symbool, bibliotheek,
 *   kicadSymbool, eenheid}}`. Elke vorm tekent dezelfde pootjes (controleerDefinitie).
 * - Geplaatst: `data.stijl` = de naam van de vorm; geen = standaard. De Morgan is per deel (KiCad
 *   `body_style` per geplaatst symbool); IEEE staat op de behuizing (in KiCad hebben alle delen van
 *   één referentie hetzelfde lib_id) en de delen volgen.
 *
 * "Andere vorm" (handeling) wisselt naar de volgende vorm en tekent opnieuw zoals bijwerken: de
 * pootjes houden hun id en hun draad, op nummer. Een onderdeel uit KiCad in zijn KiCad-stand
 * wissel je in KiCad (de tekening komt uit het bronbestand).
 */
import { definitieVan, vormenVan, stijlVan, eenheidVan, STANDAARD_VORM, BEHUIZING_VORMEN } from "./definitie.js";
import { werkBij, uitKicadIngelezen } from "./bijwerken.js";
import { delenVan } from "./delen.js";

/** Een element met `data.stijl` gezet, of weggehaald voor de standaardvorm. */
function metStijl(el, stijl) {
  const data = { ...(el.data || {}) };
  if (!stijl || stijl === STANDAARD_VORM) delete data.stijl;
  else data.stijl = stijl;
  return { ...el, data };
}

/**
 * Wissel een onderdeel naar zijn volgende vorm (of naar `naar`).
 * @param {any} el - het onderdeel of deel
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @param {string} [naar] - een bepaalde vorm; anders de volgende
 * @returns {null|{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>, onderdelen: string[], vorm: string}}
 *   null = geen definitie, maar één vorm, of een onderdeel uit KiCad
 */
export function andereVorm(el, { elements, diagrams }, naar = null) {
  const d = definitieVan(el, elements);
  if (!d || uitKicadIngelezen(el, elements)) return null;
  const vormen = vormenVan(d, eenheidVan(el, d));
  if (vormen.length < 2) return null;
  const nu = stijlVan(el, d, elements) || STANDAARD_VORM;
  const volgende = naar && vormen.includes(naar) ? naar : vormen[(vormen.indexOf(nu) + 1) % vormen.length];
  if (volgende === nu) return null;

  let els = { ...elements };
  /** @type {Record<string, any>} */
  const zet = {};
  const behuizing = el.data?.behuizing ? elements[el.data.behuizing] : null;
  /** @type {string[]} */
  let opnieuw = [el.id];
  if (behuizing && (BEHUIZING_VORMEN.has(volgende) || BEHUIZING_VORMEN.has(nu))) {
    // Een vorm van de hele behuizing (IEEE): op de behuizing, en alle delen tekenen opnieuw.
    const b = metStijl(behuizing, BEHUIZING_VORMEN.has(volgende) ? volgende : null);
    zet[b.id] = b;
    els[b.id] = b;
    const deel = metStijl(el, BEHUIZING_VORMEN.has(volgende) ? null : volgende);
    zet[deel.id] = deel;
    els[deel.id] = deel;
    opnieuw = delenVan(b, els).map((x) => x.id);
  } else {
    const deel = metStijl(el, volgende);
    zet[deel.id] = deel;
    els[deel.id] = deel;
  }

  let dgs = { ...diagrams };
  const wis = new Set();
  /** @type {Record<string, any>} */
  const diagrammen = {};
  for (const id of opnieuw) {
    if (!els[id]) continue;
    const w = werkBij(els[id], { elements: els, diagrams: dgs });
    if (!w) continue;
    els = { ...els, ...w.zet };
    for (const x of w.wis) delete els[x], delete zet[x], wis.add(x);
    Object.assign(zet, w.zet);
    dgs = { ...dgs, ...w.diagrammen };
    Object.assign(diagrammen, w.diagrammen);
  }
  return { zet, wis: [...wis], diagrammen, onderdelen: opnieuw, vorm: volgende };
}
