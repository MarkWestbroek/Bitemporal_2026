// @ts-check
/**
 * taakbalkTekst — de tekst op een knop van de taakbalk "Verbinding".
 *
 * "Compositie Compositie" (ArchiMate: `kort` is afgeleid van het label) is ruis: begint het label
 * al met de korte naam, dan volstaat het label. Een kort-glyph (◆, ▷, |<) blijft als voorvoegsel
 * nuttig. Een connectortype zonder `kort` (of zonder label) kreeg tot 09-12 geen knop maar een
 * vastgelopen Studio; nu valt het terug op het label, en anders op het id.
 *
 * Puur: geen React.
 * @param {{id?: string, label?: string, kort?: string}} et - een (effectief) connectortype
 * @returns {string}
 */
export function knopTekst(et) {
  const label = String(et?.label || et?.id || "").trim();
  const kort = String(et?.kort || "").trim();
  if (!kort) return label;
  if (!label) return kort;
  return label.toLowerCase().startsWith(kort.toLowerCase().replace(/\.$/, "")) ? label : `${kort} ${label}`;
}
