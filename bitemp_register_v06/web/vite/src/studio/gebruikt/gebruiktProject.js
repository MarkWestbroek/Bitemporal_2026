// @ts-check
/**
 * gebruiktProject — een **gebruikt project**: een ander project waarnaar het werkproject verwijst
 * (plan "2026-12-10 Gebruikte projecten"; Mark 10-12). Zuiver deel: van werkbestand naar een
 * alleen-lezen stand met een index, de regels (geen kring, niet zichzelf) en de kandidaten voor
 * een verwijzing.
 *
 * Een gebruikt project staat in het werkproject als regel in `structuur.gebruikt`:
 *
 *     { id, naam, versie?: string, concept?: true, bron?: "server" | "bestand" }
 *
 * `versie` is de uitgebrachte versie waarop het gepind is (fase 4 van het plan). Tot dan volgt
 * een gebruikt project de laatste stand en heet het `concept: true`.
 *
 * De stand zelf (elementen, diagrammen, boom) wordt **niet** in het werkproject bewaard: die
 * komt bij het openen van de server of uit een bestand (`gebruikteProjectenStore.js`).
 */
import { createDiagramStore } from "../../diagramcore/model/createDiagramStore.js";
import { maakStructuurStore } from "../sync/structuurKern.js";
import { herschikOpVolgorde } from "../sync/operaties.js";

/**
 * @typedef {Object} GebruiktRegel
 * @property {string} id
 * @property {string} naam
 * @property {string} [versie]
 * @property {boolean} [concept]
 * @property {"server"|"bestand"} [bron]
 */

/**
 * @typedef {Object} GebruikteStand
 * @property {{id: string, naam: string, soort?: string, versie?: string}} project
 * @property {Record<string, {diagramTypeId?: string|null, elements: Record<string, any>, diagrams: Record<string, any>}>} profielen
 * @property {Record<string, any>} mappen
 * @property {Record<string, string|null>} plaatsing
 * @property {Record<string, GebruiktRegel>} gebruikt - wat dit project zelf gebruikt (voor de kringcontrole)
 * @property {number} laatste - volgnummer van de laatste nagespeelde operatie
 */

/**
 * Werkbestand (snapshot van de server of een geëxporteerd bestand) plus de operaties daarna →
 * een alleen-lezen stand. De operaties worden nagespeeld op **eigen, losse stores**, niet op die
 * van het werkproject: een operatie is de naam van een store-actie met haar argumenten.
 *
 * @param {any} werkbestand
 * @param {any[]} [ops]
 * @returns {GebruikteStand}
 */
export function standUitWerkbestand(werkbestand, ops = []) {
  const kop = werkbestand?.project || {};
  /** @type {Map<string, any>} */
  const modellen = new Map();
  const model = (profielId) => {
    if (!modellen.has(profielId)) modellen.set(profielId, createDiagramStore({}));
    return modellen.get(profielId);
  };
  for (const [pid, inhoud] of Object.entries(werkbestand?.profielen || {})) {
    const i = /** @type {any} */ (inhoud) || {};
    model(pid).getState().laadModel({ diagramTypeId: i.diagramTypeId, elements: i.elements || {}, diagrams: i.diagrams || {} });
  }
  const s = werkbestand?.structuur || {};
  const structuur = maakStructuurStore({ mappen: s.mappen || {}, plaatsing: herschikOpVolgorde(s.plaatsing || {}, s.plaatsingVolgorde), bundels: {}, gebruikt: s.gebruikt || {} });
  let laatste = 0;
  for (const op of ops || []) {
    if (typeof op?.volgnummer === "number") laatste = Math.max(laatste, op.volgnummer);
    const doel = op?.store === "structuur" ? structuur : typeof op?.store === "string" && op.store.startsWith("model:") ? model(op.store.slice(6)) : null;
    const fn = doel?.getState?.()[op.op];
    if (typeof fn !== "function") continue; // kruisverbanden, marks: niet nodig om naar te verwijzen
    try {
      fn(...(Array.isArray(op.args) ? op.args : []));
    } catch {
      // Een operatie die niet meer past (bv. op iets wat intussen weg is) slaat de server ook over.
    }
  }
  const st = structuur.getState();
  return {
    project: { id: kop.id, naam: kop.naam || kop.id, ...(kop.soort ? { soort: kop.soort } : {}), ...(kop.versie ? { versie: kop.versie } : {}) },
    profielen: Object.fromEntries([...modellen].map(([pid, api]) => [pid, { diagramTypeId: api.getState().diagramTypeId, elements: api.getState().elements || {}, diagrams: api.getState().diagrams || {} }])),
    mappen: st.mappen || {},
    plaatsing: st.plaatsing || {},
    gebruikt: st.gebruikt || {},
    laatste,
  };
}

/**
 * De index van een gebruikt project: per element (geen relaties) id, naam, type, taal en de map
 * waarin het hangt. Genoeg voor de boom en een zoekvenster; het element zelf staat in de stand.
 * Sinds fase 1 komt alles in één keer binnen; de server levert de index later los (plan §7).
 *
 * @param {GebruikteStand} stand
 * @returns {{profielId: string, id: string, naam: string, elementType: string, mapId: string|null}[]}
 */
export function maakIndex(stand) {
  const uit = [];
  for (const [profielId, p] of Object.entries(stand?.profielen || {})) {
    for (const el of Object.values(p.elements || {})) {
      if (!el?.id || el.source || el.target) continue;
      const ouder = stand.plaatsing?.[`el::${profielId}::${el.id}`] ?? null;
      uit.push({ profielId, id: el.id, naam: el.naam || "", elementType: el.elementType, mapId: typeof ouder === "string" && stand.mappen?.[ouder] ? ouder : null });
    }
  }
  return uit;
}

/**
 * Mag het werkproject dit project gebruiken? Eén richting (plan §5): niet zichzelf, en niet een
 * project dat het werkproject zelf gebruikt (een kring). Dieper dan één stap is alleen te zien
 * als die projecten geladen zijn; `bekend` geeft de regels van al geladen projecten.
 *
 * @param {string} werkprojectId
 * @param {GebruikteStand} kandidaat
 * @param {(projectId: string) => Record<string, GebruiktRegel>|null} [bekend]
 * @returns {string|null} de reden waarom niet, of null als het mag
 */
export function magGebruiken(werkprojectId, kandidaat, bekend = () => null) {
  const id = kandidaat?.project?.id;
  if (!id) return "Dit project heeft geen id.";
  if (id === werkprojectId) return "Een project kan zichzelf niet gebruiken.";
  const gezien = new Set([id]);
  const wachtrij = [kandidaat.gebruikt || {}];
  while (wachtrij.length) {
    for (const regel of Object.values(wachtrij.shift() || {})) {
      if (regel?.id === werkprojectId) return `"${kandidaat.project.naam}" gebruikt dit project al (rechtstreeks of via een ander project); een kring van projecten die elkaar gebruiken kan niet.`;
      if (!regel?.id || gezien.has(regel.id)) continue;
      gezien.add(regel.id);
      const verder = bekend(regel.id);
      if (verder) wachtrij.push(verder);
    }
  }
  return null;
}

/**
 * De regel voor `structuur.gebruikt` bij een stand.
 * @param {GebruikteStand} stand
 * @param {{bron?: "server"|"bestand"}} [opties]
 * @returns {GebruiktRegel}
 */
export function regelVoor(stand, { bron = "server" } = {}) {
  // Tot er uitgebrachte versies van modelprojecten zijn (fase 4): de laatste stand, als concept.
  return { id: stand.project.id, naam: stand.project.naam, concept: true, bron };
}

/** Leesbaar: "Bibliotheek (laatste stand)" of "Bibliotheek 1.2.0". */
export function beschrijfRegel(regel) {
  if (!regel) return "";
  return `${regel.naam || regel.id}${regel.versie ? ` ${regel.versie}` : ""}${regel.concept ? " (laatste stand)" : ""}`;
}

/**
 * Zoek een element in een gebruikte stand.
 * @param {GebruikteStand|null|undefined} stand
 * @param {string} profielId
 * @param {string} elementId
 */
export function elementUit(stand, profielId, elementId) {
  return stand?.profielen?.[profielId]?.elements?.[elementId] || null;
}
