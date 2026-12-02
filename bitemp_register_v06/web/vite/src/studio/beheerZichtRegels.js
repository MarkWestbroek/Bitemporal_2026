// @ts-check
/**
 * beheerZichtRegels — de pure kant van beheerZicht.js (zonder React/AuthContext, dus testbaar
 * in node): welke profieltypen een gebruiker ziet, en de stand die de zijbalk bijhoudt.
 */
import { aangebodenTalen, profielkeuze } from "./profielsets.js";

let _beheerZicht = false;
/** @param {boolean} aan */
export function zetBeheerZicht(aan) {
  _beheerZicht = !!aan;
}
export function heeftBeheerZicht() {
  return _beheerZicht;
}

/**
 * De profieltypen die deze gebruiker in boom, startpagina en "Nieuw diagram" ziet.
 * @template {{klassiek?: boolean}} P
 * @param {P[]} profielen
 * @param {boolean} [beheer]
 * @returns {P[]}
 */
export function zichtbareProfielen(profielen, beheer = _beheerZicht) {
  return beheer ? profielen : profielen.filter((p) => !p.klassiek);
}

/** Heeft het open project inhoud in deze taal (elementen of diagrammen)? */
export function profielInGebruik(p) {
  try {
    if (!p || p.klassiek) return false;
    const st = p.useStore?.getState?.();
    return !!st && (Object.keys(st.elements || {}).length > 0 || Object.keys(st.diagrams || {}).length > 0);
  } catch {
    return false;
  }
}

/**
 * Alleen de keuze van de gebruiker (profielsets.js): de talen die aan staan, plus wat in het open
 * project in gebruik is. Voor plekken waar je een taal **kiest**; nooit waar de Studio rekent
 * (trace, doorklikken, export). Zonder keuze: alles.
 * @template {{id: string}} P
 * @param {P[]} profielen
 * @returns {P[]}
 */
export function metProfielkeuze(profielen, keuze = profielkeuze()) {
  return aangebodenTalen(profielen, keuze, profielInGebruik);
}

/**
 * De talen die de Studio in boom, startpagina en "Nieuw diagram" aanbiedt: `zichtbareProfielen`
 * (klassieke editors alleen voor de beheerder) en daarna de keuze van de gebruiker.
 * @template {{id: string, klassiek?: boolean}} P
 * @param {P[]} profielen
 * @param {boolean} [beheer]
 * @returns {P[]}
 */
export function aangebodenProfielen(profielen, beheer = _beheerZicht, keuze = profielkeuze()) {
  return metProfielkeuze(zichtbareProfielen(profielen, beheer), keuze);
}
