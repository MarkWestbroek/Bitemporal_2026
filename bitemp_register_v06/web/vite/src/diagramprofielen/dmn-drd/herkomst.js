// @ts-check
/**
 * herkomst — waar een invoergegeven van een beslissing vandaan komt (18-12-2026; besluit Mark
 * "per soort", modelleerregel P13). Elk invoergegeven heeft precies één herkomst:
 *
 *   - **opgave**: de aanvrager geeft het op; het staat in een veld van het dossier.
 *   - **oordeel**: een behandelaar of deskundige stelt het vast in een werkstap; ook een veld van
 *     het dossier, gevuld door het formulier van die werkstap.
 *   - **register**: een feit uit een register (een ander, of het eigen). Het krijgt geen eigen
 *     veld in het dossier. Het invoergegeven noemt het register (`register`, een code zoals
 *     `brp`), het gegeven daar (`gegeven`) en het veld waarmee gezocht wordt (`zoeksleutel`).
 *     Een taak in het proces haalt het op en zet het als procesvariabele; de beslistaak leest
 *     alleen die variabele.
 *   - de uitkomst van een eerdere beslissing: dat volgt uit de pijl in het DRD, niet uit `herkomst`.
 *
 * Leeg = van vóór deze regel: de export doet wat hij deed (het veld in het dossier).
 * Er is geen terugval van de ene bron op de andere.
 *
 * Puur en store-loos; gebruikt door de export (dmnArtefact.js), het plan van de ✨ assistent en
 * de MCP (studio/assistent/procesControle.js) en de simulatie.
 */
import { variabelenaamUit } from "../../transformatie/feelNaam.js";

export const HERKOMST_OPTIES = [
  { waarde: "", label: "(niet gekozen)" },
  { waarde: "opgave", label: "opgave van de aanvrager (veld in het dossier)" },
  { waarde: "oordeel", label: "oordeel uit een werkstap (veld in het dossier)" },
  { waarde: "register", label: "feit uit een register (opgehaald in het proces)" },
];

/**
 * @typedef {{id: string, naam: string, variabele: string, herkomst: string, register: string,
 *   gegeven: any, zoeksleutel: any}} Invoergegeven
 */

/** @param {any} el - een invoergegeven (inputData) @returns {Invoergegeven} */
export function invoergegeven(el) {
  return {
    id: el.id,
    naam: el.naam || el.id,
    variabele: variabelenaamUit(el.naam || el.id),
    herkomst: String(el.data?.herkomst || ""),
    register: String(el.data?.register || "").trim(),
    gegeven: el.data?.gegeven || null,
    zoeksleutel: el.data?.zoeksleutel || null,
  };
}

/**
 * De invoergegevens van een beslissing, ook die van de beslissingen waar zij op steunt (de keten
 * in het DRD).
 * @param {Record<string, any>} elements - de elementen van het DMN-model
 * @param {string} beslissingId
 * @returns {Invoergegeven[]}
 */
export function invoergegevensVan(elements, beslissingId) {
  const uit = new Map();
  const gezien = new Set();
  const loop = (id) => {
    if (gezien.has(id)) return;
    gezien.add(id);
    for (const c of Object.values(elements || {})) {
      if (c?.elementType !== "infoReq" || c.target !== id) continue;
      const bron = elements[c.source];
      if (bron?.elementType === "inputData") uit.set(bron.id, invoergegeven(bron));
      else if (bron?.elementType === "decision") loop(bron.id);
    }
  };
  loop(beslissingId);
  return [...uit.values()].sort((a, b) => a.naam.localeCompare(b.naam, "nl"));
}

/**
 * Wat er aan de herkomst van een invoergegeven ontbreekt.
 * @param {any} el
 * @param {{leegMelden?: boolean}} [opties] - leegMelden: ook een invoergegeven zonder herkomst
 * @returns {string[]}
 */
export function herkomstMeldingen(el, { leegMelden = false } = {}) {
  const g = invoergegeven(el);
  const heeftVeld = !!(g.gegeven?.elementId && (g.gegeven.veldNaam || g.gegeven.uuid));
  if (!g.herkomst) return leegMelden ? [`heeft geen herkomst; kies opgave (de aanvrager geeft het op), oordeel (een werkstap stelt het vast) of register (een feit van elders)`] : [];
  if (g.herkomst !== "register") return heeftVeld ? [] : [`is een ${g.herkomst} en heeft dus een veld in het dossier nodig (gegeven: <element-id>.<veldnaam>)`];
  const mist = [];
  if (!g.register) mist.push("register (een code, bv. brp of handelsregister)");
  if (!heeftVeld) mist.push("gegeven (het veld in het model van dat register)");
  if (!(g.zoeksleutel?.elementId && (g.zoeksleutel.veldNaam || g.zoeksleutel.uuid))) mist.push("zoeksleutel (het veld waarmee gezocht wordt, bv. het bsn)");
  return mist.length ? [`komt uit een register, maar mist: ${mist.join("; ")}`] : [];
}
