// @ts-check
/**
 * zweefPlek — de plek van een los venster (ZweefVenster.jsx) binnen het scherm houden. Puur.
 */

/** Zoveel van de kop blijft minstens in beeld, zodat je het venster altijd terug kunt slepen. */
const GREEP = 60;

/**
 * @param {{x: number, y: number, b: number, h: number}} plek
 * @param {{b: number, h: number}} scherm
 * @param {{minB?: number, minH?: number}} [grenzen]
 * @returns {{x: number, y: number, b: number, h: number}} niet groter dan het scherm, niet kleiner dan
 *   het minimum, de kop binnen beeld
 */
export function binnenScherm(plek, scherm, { minB = 220, minH = 120 } = {}) {
  const klem = (/** @type {number} */ v, /** @type {number} */ min, /** @type {number} */ max) => Math.max(min, Math.min(Math.max(min, max), v));
  const b = Math.round(klem(plek.b, Math.min(minB, scherm.b), scherm.b));
  const h = Math.round(klem(plek.h, Math.min(minH, scherm.h), scherm.h));
  return { x: Math.round(klem(plek.x, GREEP - b, scherm.b - GREEP)), y: Math.round(klem(plek.y, 0, scherm.h - 28)), b, h };
}
