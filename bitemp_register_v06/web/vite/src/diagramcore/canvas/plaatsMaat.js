// @ts-check
/**
 * plaatsMaat — de maat waarmee een nieuw element om een punt wordt gelegd (de klik bij plaatsen
 * met een klik, de losplek van een verbindsleep, het midden van het beeld).
 *
 * Een nieuw element heeft nog geen gemeten maat. De motor rekende met een vast vak (180 × 100 of
 * 160 × 70); een kleine figuur (een gateway, het aardesymbool van een schakeling) kwam daardoor
 * ver naast het punt terecht (Mark 09-12, uit de test van M2-ELECTRONICA). De ondergrens van de
 * vorm (`minMaat` van het ShapeType, `minBreedte`/`minHoogte` van het ElementType) is de maat
 * van een nieuw element met een korte naam, en voor een figuur zonder inhoud de maat zelf.
 */
import { tekenbareVorm, minMaatVan } from "../types/shapeType.js";

/**
 * @param {any} elementType
 * @param {{width: number, height: number}} terugval - als de vorm geen ondergrens kent
 * @returns {{width: number, height: number}}
 */
export function plaatsMaat(elementType, terugval) {
  const min = minMaatVan(tekenbareVorm(elementType?.shape)?.shapeType, elementType);
  return min?.w && min?.h ? { width: min.w, height: min.h } : terugval;
}

/** De linkerbovenhoek van een vak met deze maat, met zijn midden op `punt`. */
export const hoekRondPunt = (punt, maat) => ({ x: punt.x - maat.width / 2, y: punt.y - maat.height / 2 });
