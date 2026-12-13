/**
 * geheelGetal — de waarde van een veld met datatype "integer" (14-12).
 *
 * Tot studio 0.66.0 had de inspector geen editor voor gehele getallen: zo'n veld viel terug op
 * het tekstveld en kwam als tekst ("5") in het werkbestand. De opruimtaak van de simulaties las
 * dat als 0 (BACKEND, api 0.45.0 vangt het nu zelf af). Deze functie bepaalt wat er wordt
 * opgeslagen: een geheel getal, of `undefined` (het veld is leeg en verdwijnt uit het element).
 *
 * @param {unknown} invoer  tekst uit het invoerveld, of een al bewaarde waarde (getal of tekst)
 * @returns {number|undefined}
 */
export function naarGeheelGetal(invoer) {
  if (typeof invoer === "number") return Number.isFinite(invoer) ? Math.trunc(invoer) : undefined;
  if (typeof invoer !== "string") return undefined;
  const t = invoer.trim();
  if (!/^[-+]?\d+$/.test(t)) return undefined;
  const n = Number(t);
  return Number.isSafeInteger(n) ? n : undefined;
}
