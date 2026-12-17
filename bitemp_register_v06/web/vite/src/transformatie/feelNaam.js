// @ts-check
/**
 * feelNaam — een variabelenaam die elke engine leest, uit een naam voor mensen (17-12-2026).
 *
 * Een invoerkolom die uit het DRD volgt heet naar het invoergegeven, bv. "Kaarthouder soort". In het
 * model is dat goed; in de export is die naam ook de naam van de procesvariabele en de
 * invoerexpressie (FEEL). Met spaties of leestekens leest een engine dat niet als één naam.
 *
 * Een naam die al geldig is verandert nooit. Puur.
 */

/** Woorden die in FEEL (en JUEL) een eigen betekenis hebben. */
const GERESERVEERD = new Set(["and", "or", "not", "if", "then", "else", "for", "in", "return", "some", "every", "satisfies", "between", "instance", "of", "function", "external", "true", "false", "null", "item", "empty", "div", "mod", "eq", "ne", "lt", "gt", "le", "ge", "instanceof"]);

/** Is dit zonder meer een naam van één variabele? Letters, cijfers en _; niet met een cijfer beginnend. */
export const isVariabelenaam = (naam) => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(String(naam ?? "")) && !GERESERVEERD.has(String(naam));

/** "Kaarthouder soort" → "kaarthouderSoort"; een geldige naam blijft zoals hij is. */
export function variabelenaamUit(naam) {
  const t = String(naam ?? "");
  if (isVariabelenaam(t)) return t;
  const delen = t.normalize("NFD").replace(/\p{M}/gu, "").split(/[^A-Za-z0-9_]+/).filter(Boolean);
  let uit = delen.map((d, i) => (i ? d[0].toUpperCase() + d.slice(1) : d[0].toLowerCase() + d.slice(1))).join("");
  if (!uit) uit = "invoer";
  if (/^\d/.test(uit)) uit = `_${uit}`;
  return GERESERVEERD.has(uit) ? `${uit}_` : uit;
}

/** Een naam die nog niet in `bezet` staat: naam, naam2, naam3, … */
export function vrijeNaam(naam, bezet) {
  let uit = naam;
  for (let n = 2; bezet.has(uit); n += 1) uit = `${naam}${n}`;
  return uit;
}
