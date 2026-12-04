/**
 * Kengetal — de tegel met weergave `aantal`: één getal, eventueel met het verschil ten opzichte
 * van een eerder moment. Zonder React, zodat het met node:test te testen is.
 *
 * Het verschil komt uit het register zelf: dezelfde QueryDefinitie wordt een tweede keer
 * uitgevoerd op het formele peilmoment "zo lang geleden" (variabele `$peiltijdstip`). Er is dus
 * geen aparte historietabel nodig; wat het register toen wist, is wat de tegel vergelijkt.
 * Het document moet de variabele wel aannemen en doorgeven aan zijn lijst
 * (`full_…_list(peiltijdstip: $peiltijdstip, …)`); zie `neemtPeiltijdstipAan`.
 */
import { alsGetal } from "./grafiek.js";

export const VERGELIJKINGEN = ["dag", "week", "maand", "kwartaal", "jaar"];

const MAANDEN_TERUG = { maand: 1, kwartaal: 3, jaar: 12 };
const DAGEN_TERUG = { dag: 1, week: 7 };
const OMSCHRIJVING = {
  dag: "gisteren",
  week: "een week geleden",
  maand: "een maand geleden",
  kwartaal: "een kwartaal geleden",
  jaar: "een jaar geleden",
};

/**
 * Het kengetal van een tegel: het aantal rijen, of — met een meetwaarde — de som, het
 * gemiddelde, het minimum of het maximum daarvan over alle rijen.
 *
 * @returns {{waarde: number|null, overgeslagen: number}}  `waarde` is null als er een meetwaarde
 *   is maar geen enkele rij een getal heeft; `overgeslagen` telt de rijen zonder getal.
 */
export function kengetal(rijen, waardeVan, { meetwaarde, aggregatie }) {
  const lijst = rijen || [];
  if (!meetwaarde) return { waarde: lijst.length, overgeslagen: 0 };
  const getallen = lijst.map((rij) => alsGetal(waardeVan(rij, meetwaarde))).filter((g) => g != null);
  const overgeslagen = lijst.length - getallen.length;
  if (getallen.length === 0) return { waarde: null, overgeslagen };
  const som = getallen.reduce((a, b) => a + b, 0);
  switch (aggregatie) {
    case "gemiddelde": return { waarde: som / getallen.length, overgeslagen };
    case "minimum": return { waarde: Math.min(...getallen), overgeslagen };
    case "maximum": return { waarde: Math.max(...getallen), overgeslagen };
    default: return { waarde: som, overgeslagen };
  }
}

/**
 * Het peilmoment om mee te vergelijken: `nu` min een dag, week, maand, kwartaal of jaar.
 * Maanden terug houdt de dag van de maand vast en kapt af op de laatste dag (31 maart min een
 * maand is 28 of 29 februari, niet 3 maart). Rekent in UTC. Onbekende waarde → null.
 */
export function peilVoorVergelijking(vergelijkMet, nu = new Date()) {
  if (DAGEN_TERUG[vergelijkMet]) return new Date(nu.getTime() - DAGEN_TERUG[vergelijkMet] * 86_400_000);
  const maanden = MAANDEN_TERUG[vergelijkMet];
  if (!maanden) return null;
  const peil = new Date(nu.getTime());
  const dag = peil.getUTCDate();
  peil.setUTCDate(1);
  peil.setUTCMonth(peil.getUTCMonth() - maanden);
  const laatsteDag = new Date(Date.UTC(peil.getUTCFullYear(), peil.getUTCMonth() + 1, 0)).getUTCDate();
  peil.setUTCDate(Math.min(dag, laatsteDag));
  return peil;
}

/** "gisteren", "een maand geleden", … */
export function vergelijkingOmschrijving(vergelijkMet) {
  return OMSCHRIJVING[vergelijkMet] || null;
}

/**
 * Neemt het document `$peiltijdstip` aan? Zonder die variabele negeert GraphQL wat de tegel
 * meestuurt en zou de vergelijking stil "geen verschil" tonen; dan liever een melding.
 */
export function neemtPeiltijdstipAan(document) {
  return /\$peiltijdstip\b/.test(String(document || ""));
}

/**
 * Het verschil tussen nu en toen, klaar om te tonen.
 *
 * @returns {{richting: "omhoog"|"omlaag"|"gelijk", verschil: number, procent: number|null}|null}
 *   null als een van beide waarden ontbreekt. `procent` is null als toen nul was (geen
 *   zinvolle verhouding).
 */
export function verschil(nu, toen) {
  if (nu == null || toen == null) return null;
  const d = nu - toen;
  return {
    richting: d > 0 ? "omhoog" : d < 0 ? "omlaag" : "gelijk",
    verschil: d,
    procent: toen === 0 ? null : (d / Math.abs(toen)) * 100,
  };
}
