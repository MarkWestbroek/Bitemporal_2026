// @ts-check
/**
 * paneel/controle — de samenhang van een paneel: bij welke module een control hoort, zijn sleutel, en
 * de meldingen in de inspector (hook `valideer`). Alles waarschuwt alleen; tekenen kan altijd.
 */

export const CONTROLS = ["draaiknop", "schuif", "tuimelschakelaar", "keuzeschakelaar", "drukknop", "led", "display", "meter"];
/** Wat een regel in een realisatie kan koppelen. */
export const KOPPELBAAR = [...CONTROLS, "poort"];

/** De sleutel in een patch: de eigenschap, anders uit de naam ("LFO aan" → lfoAan). */
export function sleutelVan(/** @type {any} */ el) {
  const eigen = String(el?.data?.sleutel || "").trim();
  if (eigen) return eigen;
  const woorden = String(el?.naam || "").normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  return woorden.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join("") || String(el?.id || "");
}

/** De ouder van elk element volgens `bevat`. @returns {Map<string, string>} */
function ouders(/** @type {Record<string, any>} */ elements) {
  const uit = new Map();
  for (const e of Object.values(elements)) if (e?.elementType === "bevat" && e.source && e.target) uit.set(e.target, e.source);
  return uit;
}

/**
 * De module waar een control, poort of vak in zit (rechtstreeks of via een vak), of null.
 * @param {string} id
 * @param {Record<string, any>} elements
 * @param {Map<string, string>} [ouder]
 */
export function moduleVan(id, elements, ouder = ouders(elements)) {
  const gezien = new Set();
  for (let nu = ouder.get(id); nu && !gezien.has(nu); nu = ouder.get(nu)) {
    if (elements[nu]?.elementType === "module") return nu;
    gezien.add(nu);
  }
  return null;
}

/** Alles wat in een module zit, ook in haar vakken. */
export function inhoudVan(/** @type {string} */ moduleId, /** @type {Record<string, any>} */ elements) {
  const ouder = ouders(elements);
  return Object.values(elements).filter((e) => e && !e.source && moduleVan(e.id, elements, ouder) === moduleId);
}

/** De realisaties van een module (lijn `realiseert`). */
export function realisatiesVan(/** @type {string} */ moduleId, /** @type {Record<string, any>} */ elements) {
  return Object.values(elements).filter((e) => e?.elementType === "realiseert" && e.target === moduleId).map((e) => elements[e.source]).filter(Boolean);
}

/**
 * De regels van een realisatie, plat: de naam met wat er in `data` staat.
 * @returns {{naam: string, control?: {elementId: string}, onderdeel?: {elementId: string, profielId?: string, projectId?: string}, typeLabel?: string, omgekeerd?: string, waarden?: any}[]}
 */
export function koppelingenVan(/** @type {any} */ realisatie) {
  const vak = (realisatie?.compartimenten || []).find((/** @type {any} */ c) => c.compartmentType === "koppelingen");
  return (vak?.velden || []).map((/** @type {any} */ v) => ({ ...v.data, naam: v.naam }));
}

const waarschuwing = (/** @type {string} */ tekst) => ({ niveau: "waarschuwing", tekst });

/** Controls en poorten. @param {any} el @param {{elements?: Record<string, any>}} [ctx] */
export function controleerControl(el, { elements } = {}) {
  if (!el || !elements) return [];
  const moduleId = moduleVan(el.id, elements);
  if (!moduleId) return [waarschuwing("Hoort nog niet bij een module: sleep hem op de plaat van een module of in een van haar vakken.")];
  const uit = [];
  const sleutel = sleutelVan(el);
  const poort = el.elementType === "poort";
  // Een control en een poort mogen dezelfde sleutel hebben (cutoff): een patch houdt ze uit elkaar.
  const zelfde = inhoudVan(moduleId, elements).filter((e) => e.id !== el.id && KOPPELBAAR.includes(e.elementType) && (e.elementType === "poort") === poort && sleutelVan(e) === sleutel);
  if (zelfde.length) uit.push(waarschuwing(`De sleutel "${sleutel}" is ook die van ${zelfde.map((e) => e.naam || e.id).join(", ")}: een patch kan ze niet uit elkaar houden.`));
  for (const r of realisatiesVan(moduleId, elements)) {
    if (!koppelingenVan(r).some((v) => v.control?.elementId === el.id && v.onderdeel?.elementId)) uit.push(waarschuwing(`In de realisatie "${r.naam}" hangt hier nog niets aan.`));
  }
  return uit;
}

/** Realisaties. @param {any} el @param {{elements?: Record<string, any>}} [ctx] */
export function controleerRealisatie(el, { elements } = {}) {
  if (!el || !elements) return [];
  const uit = [];
  if (!Object.values(elements).some((e) => e?.elementType === "realiseert" && e.source === el.id)) uit.push(waarschuwing("Trek een lijn Realiseert naar de module waar deze koppeling bij hoort."));
  const gezien = new Set();
  for (const v of koppelingenVan(el)) {
    const naam = v.naam || "(zonder naam)";
    const id = v.control?.elementId;
    if (!id) uit.push(waarschuwing(`Regel "${naam}": kies een control of poort.`));
    else if (!KOPPELBAAR.includes(elements[id]?.elementType)) uit.push(waarschuwing(`Regel "${naam}": de control bestaat niet meer.`));
    else if (gezien.has(id)) uit.push(waarschuwing(`"${elements[id].naam}" staat er twee keer in; alleen de eerste regel telt.`));
    if (id) gezien.add(id);
    if (!v.onderdeel?.elementId) uit.push(waarschuwing(`Regel "${naam}": kies het onderdeel dat erachter zit.`));
  }
  return uit;
}
