// @ts-check
/**
 * functie — wat een onderdeel in de schakeling doet ("attack" bij P1), als label naast zijn naam en
 * waarde (Schakeling 1.38.0, vraag Mark 17-12). De naam blijft de referentie (P1): daar hangen
 * KiCad, de stuklijst en de netlijst aan. De netlijst kent de functie niet.
 *
 * **Waar het label staat.** Komt het symbool uit KiCad en heeft het daar een zichtbaar veld
 * `Functie`, dan op die plek (`rol: "functie"` in `symbool.teksten`). Anders volgt de plek hier uit
 * die van naam en waarde: eronder als die naast of onder het symbool staan, erboven als ze erboven
 * staan. De export naar KiCad gebruikt dezelfde plek.
 *
 * Puur.
 */

/** Het eigen veld op een KiCad-symbool. */
export const FUNCTIE_VELD = "Functie";

const GROOTTE = 9;
/** Regelafstand (px) tot naam of waarde. */
const REGEL = 12;

/**
 * Het label van de functie, of null zonder functie.
 * @param {any} element
 * @param {{w: number, h: number}} maat
 * @param {any[]} teksten - de teksten van het symbool, met `rol` "naam" en "waarde"
 * @returns {{x: number, y: number, anker: string, grootte: number, staand?: boolean, rol: "functie", tekst: string}|null}
 */
export function functieTekst(element, maat, teksten) {
  const inhoud = String(element?.data?.functie ?? "").trim();
  if (!inhoud) return null;
  const label = (plek) => ({ anker: "middle", grootte: GROOTTE, ...plek, rol: /** @type {const} */ ("functie"), tekst: inhoud });
  const vast = (teksten || []).find((t) => t.rol === "functie");
  if (vast) return label({ x: vast.x, y: vast.y, anker: vast.anker || "start", ...(vast.staand ? { staand: true } : {}) });
  // Alleen wat er echt staat: een onderdeel zonder waarde heeft daar een lege plek.
  const bij = (teksten || []).filter((t) => (t.rol === "naam" && element.naam) || (t.rol === "waarde" && element.data?.waarde));
  if (!bij.length) return label({ x: maat.w / 2, y: -8 });
  // `op` is de richting waarin de regels elkaar opvolgen: omlaag, of naar rechts bij staande tekst.
  const staand = bij.every((t) => t.staand);
  const op = staand ? "x" : "y";
  const midden = (staand ? maat.w : maat.h) / 2;
  const volgorde = [...bij].sort((a, b) => a[op] - b[op]);
  const laatste = volgorde[volgorde.length - 1];
  const na = laatste[op] >= midden;
  const t = na ? laatste : volgorde[0];
  return label({ x: t.x, y: t.y, anker: t.anker || "start", ...(staand ? { staand: true } : {}), [op]: t[op] + (na ? REGEL : -REGEL) });
}
