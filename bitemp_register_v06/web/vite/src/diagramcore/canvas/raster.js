// @ts-check
/**
 * raster — de rastermaat van een diagram ("Op raster": slepen en plaatsen).
 *
 * Standaard 16 px. Een profiel (M2) mag op zijn DiagramType een eigen maat opgeven
 * (`raster`, M3): de schakelsymbolen van het profiel Schakeling rekenen met 10 px, en op een
 * raster van 16 liggen de pootjes van twee onderdelen na verslepen niet op één lijn (09-12).
 * Dezelfde maat geldt voor het puntenraster op de achtergrond.
 *
 * Puur: geen React.
 */

export const STANDAARD_RASTER = 16;

/**
 * @param {{raster?: number}|null|undefined} diagramType
 * @returns {number} de rastermaat in px; een ontbrekende of ongeldige opgave geeft de standaard
 */
export function rasterVan(diagramType) {
  const r = Number(diagramType?.raster);
  return Number.isFinite(r) && r >= 1 ? r : STANDAARD_RASTER;
}

/**
 * Staat "Op raster" aan voor dit diagram? Een profiel kan het raster verplichten
 * (`DiagramType.rasterVast`, M3): dan telt de voorkeur van de gebruiker niet. In een schakeling
 * liggen pootjes en netpunten anders een paar pixels naast elkaar (09-12).
 * @param {{rasterVast?: boolean}|null|undefined} diagramType
 * @param {boolean} voorkeur - de voorkeur "Op raster" van de gebruiker
 */
export const opRasterVoor = (diagramType, voorkeur) => !!diagramType?.rasterVast || !!voorkeur;

/**
 * @param {{x: number, y: number}} positie
 * @param {number} maat
 * @returns {{x: number, y: number}} de positie op het dichtstbijzijnde rasterpunt
 */
export function opRasterpunt(positie, maat) {
  return { x: Math.round(positie.x / maat) * maat, y: Math.round(positie.y / maat) * maat };
}
