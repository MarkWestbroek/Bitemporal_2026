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
import { vergelijkVersie } from "../centraal.js";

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
  // De laatste stand, als concept. Een gepinde versie maakt `regelVoorVersie`.
  return { id: stand.project.id, naam: stand.project.naam, concept: true, bron };
}

/**
 * De regel voor een gepinde, uitgebrachte versie (fase 4): `{id, naam, lijn, versie, bron}`.
 * Leesbaar zonder de Studio (BACKEND, plan §16).
 */
export function regelVoorVersie({ lijn, naam, versie }) {
  return { id: lijn, naam: naam || lijn, lijn, versie, bron: "centraal" };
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

// ── Fase 4: uitgebrachte versies (plan §16) ─────────────────────────────────────────────────────

/** Formaatversie van de index (afspraak met BACKEND 11-12). */
export const INDEX_FORMAAT = 1;

/**
 * @typedef {Object} UitgaveIndex - de index van een uitgebrachte versie (GET …/index;
 *   schema `docs/api/studio-uitgave-index.schema.json`)
 * @property {number} formaat - 1; de vorm kan groeien zonder dat een oude uitgave onleesbaar wordt
 * @property {string} lijn
 * @property {string} versie
 * @property {string} naam
 * @property {Record<string, any>} mappen
 * @property {{profielId: string, id: string, naam: string, elementType: string, mapId: string|null, source?: string, target?: string, velden?: Record<string, any>}[]} elementen
 * @property {{profielId: string, id: string, naam: string, mapId: string|null}[]} diagrammen
 */

/**
 * De index die de Studio meestuurt bij het uitbrengen van een modelproject. Relaties staan erin
 * met `source`/`target` (het canvas tekent relaties binnen het gebruikte project); `velden` zijn
 * de waarden uit `data` die het elementtype aanwijst (M3 `ElementType.indexFields`).
 *
 * @param {GebruikteStand} stand
 * @param {{lijn: string, versie: string, indexFields?: (profielId: string, elementType: string) => string[]}} opties
 * @returns {UitgaveIndex}
 */
export function uitgaveIndex(stand, { lijn, versie, indexFields = () => [] }) {
  const elementen = [];
  const diagrammen = [];
  const inMap = (sleutel) => {
    const ouder = stand.plaatsing?.[sleutel] ?? null;
    return typeof ouder === "string" && stand.mappen?.[ouder] ? ouder : null;
  };
  for (const [profielId, p] of Object.entries(stand.profielen || {})) {
    for (const el of Object.values(p.elements || {})) {
      if (!el?.id) continue;
      const velden = {};
      for (const k of indexFields(profielId, el.elementType) || []) if (el.data?.[k] !== undefined) velden[k] = el.data[k];
      elementen.push({
        profielId,
        id: el.id,
        naam: el.naam || "",
        elementType: el.elementType,
        mapId: el.source ? null : inMap(`el::${profielId}::${el.id}`),
        ...(el.source ? { source: el.source, target: el.target } : {}),
        ...(Object.keys(velden).length ? { velden } : {}),
      });
    }
    for (const d of Object.values(p.diagrams || {})) diagrammen.push({ profielId, id: d.id, naam: d.naam || d.id, mapId: inMap(`${profielId}::${d.id}`) });
  }
  return { formaat: INDEX_FORMAAT, lijn, versie, naam: stand.project?.naam || lijn, mappen: stand.mappen || {}, elementen, diagrammen };
}

/**
 * Een stand uit alleen een index: mappen en (nog) geen elementen. Elementen komen erbij als ze
 * gebruikt worden (`metElementen`).
 * @param {UitgaveIndex} index
 * @param {string} projectId
 * @returns {GebruikteStand}
 */
export function standUitIndex(index, projectId) {
  const profielen = {};
  for (const e of index.elementen || []) profielen[e.profielId] ||= { elements: {}, diagrams: {} };
  for (const d of index.diagrammen || []) (profielen[d.profielId] ||= { elements: {}, diagrams: {} }).diagrams[d.id] = { id: d.id, naam: d.naam, nodes: [] };
  const plaatsing = {};
  for (const d of index.diagrammen || []) if (d.mapId) plaatsing[`${d.profielId}::${d.id}`] = d.mapId;
  for (const e of index.elementen || []) if (e.mapId) plaatsing[`el::${e.profielId}::${e.id}`] = e.mapId;
  return { project: { id: projectId, naam: index.naam || projectId, versie: index.versie }, profielen, mappen: index.mappen || {}, plaatsing, gebruikt: {}, laatste: 0 };
}

/** De index van een stand in de vorm van `maakIndex` (voor de boom en de kiezer). */
export function indexAlsLijst(index) {
  return (index?.elementen || []).filter((e) => !e.source).map((e) => ({ profielId: e.profielId, id: e.id, naam: e.naam, elementType: e.elementType, mapId: e.mapId ?? null }));
}

/**
 * Voeg opgehaalde elementen toe aan een stand (zonder hem te muteren).
 * @param {GebruikteStand} stand
 * @param {Record<string, any>} elementen - "<profielId>::<id>" → element
 */
export function metElementen(stand, elementen) {
  const profielen = { ...stand.profielen };
  for (const [sleutel, el] of Object.entries(elementen || {})) {
    const i = sleutel.indexOf("::");
    if (i <= 0 || !el) continue;
    const pid = sleutel.slice(0, i);
    const p = profielen[pid] || { elements: {}, diagrams: {} };
    profielen[pid] = { ...p, elements: { ...p.elements, [el.id]: el } };
  }
  return { ...stand, profielen };
}

/**
 * Welke elementen moeten erbij om deze verwijzingen te tekenen: de elementen zelf, plus de
 * relaties uit de index waarvan beide uiteinden erbij zijn. Wat al in de stand staat, niet.
 * @param {UitgaveIndex} index
 * @param {GebruikteStand} stand
 * @param {{profielId: string, elementId: string}[]} refs
 * @returns {string[]} sleutels "<profielId>::<id>"
 */
export function nogOpTeHalen(index, stand, refs) {
  const gewenst = new Set(refs.map((r) => `${r.profielId}::${r.elementId}`));
  for (const e of index?.elementen || []) {
    if (e.source && gewenst.has(`${e.profielId}::${e.source}`) && gewenst.has(`${e.profielId}::${e.target}`)) gewenst.add(`${e.profielId}::${e.id}`);
  }
  return [...gewenst].filter((s) => {
    const i = s.indexOf("::");
    return !stand?.profielen?.[s.slice(0, i)]?.elements?.[s.slice(i + 2)];
  });
}

/**
 * Wat er verandert als een werkproject van versie `oud` naar `nieuw` van een gebruikt project
 * gaat, op het niveau van de index: nieuwe, verdwenen en gewijzigde elementen (naam, type of
 * indexvelden). `inGebruik`: de verdwenen elementen waarnaar het werkproject verwijst.
 *
 * @param {UitgaveIndex} oud
 * @param {UitgaveIndex} nieuw
 * @param {Set<string>} [gebruikt] - sleutels "<profielId>::<id>" waarnaar het werkproject verwijst
 */
export function indexVerschil(oud, nieuw, gebruikt = new Set()) {
  const sleutel = (e) => `${e.profielId}::${e.id}`;
  const voor = new Map((oud?.elementen || []).filter((e) => !e.source).map((e) => [sleutel(e), e]));
  const na = new Map((nieuw?.elementen || []).filter((e) => !e.source).map((e) => [sleutel(e), e]));
  const nieuwe = [], weg = [], gewijzigd = [];
  for (const [k, e] of na) if (!voor.has(k)) nieuwe.push(e);
  for (const [k, e] of voor) {
    const n = na.get(k);
    if (!n) { weg.push(e); continue; }
    const wat = [];
    if ((n.naam || "") !== (e.naam || "")) wat.push(`naam ${e.naam || "(leeg)"} → ${n.naam || "(leeg)"}`);
    if (n.elementType !== e.elementType) wat.push(`type ${e.elementType} → ${n.elementType}`);
    if (JSON.stringify(n.velden || {}) !== JSON.stringify(e.velden || {})) wat.push("indexvelden");
    if (wat.length) gewijzigd.push({ ...n, wat });
  }
  return { nieuwe, weg, gewijzigd, inGebruik: weg.filter((e) => gebruikt.has(sleutel(e))) };
}

/** De nieuwste versie in een lijst `[{versie}]`, of "". */
export function nieuwsteVersie(versies) {
  let h = "";
  for (const v of versies || []) if (v?.versie && (!h || vergelijkVersie(v.versie, h) > 0)) h = v.versie;
  return h;
}

/** Is er een nieuwere versie dan waarop de regel gepind is? Geeft die versie, of null. */
export function nieuwereVersie(regel, versies) {
  if (!regel?.versie) return null;
  const n = nieuwsteVersie(versies);
  return n && vergelijkVersie(n, regel.versie) > 0 ? n : null;
}

/**
 * De diagrammen van een gebruikt project per taal, voor de keuzelijst van een diagramverwijzing
 * (12-12): `[{projectId, profielId, label, diagrams: [{id, naam}]}]`, alleen talen met diagrammen,
 * op naam gesorteerd. `taalLabel` geeft de naam van een taal.
 * @param {GebruikteStand|null|undefined} stand
 * @param {(profielId: string) => string} [taalLabel]
 */
export function diagrammenVanStand(stand, taalLabel = (pid) => pid) {
  if (!stand?.project?.id) return [];
  return Object.entries(stand.profielen || {})
    .map(([profielId, p]) => ({
      projectId: stand.project.id,
      profielId,
      label: `${stand.project.naam || stand.project.id} · ${taalLabel(profielId)}`,
      diagrams: Object.values(p?.diagrams || {})
        .map((d) => ({ id: d.id, naam: d.naam || d.id }))
        .sort((a, b) => String(a.naam).localeCompare(String(b.naam))),
    }))
    .filter((g) => g.diagrams.length);
}

/** De verwijzingen van het werkproject naar een gebruikt project: "<profielId>::<id>". */
export function verwijzingenNaar(projectId, standen = []) {
  const uit = new Set();
  const voorvoegsel = `@${projectId}::`;
  const zoek = (w, diepte = 0) => {
    if (diepte > 12 || w == null) return;
    if (typeof w === "string") {
      if (w.startsWith(voorvoegsel)) uit.add(w.slice(voorvoegsel.length));
      return;
    }
    if (typeof w !== "object") return;
    if (w.projectId === projectId && w.profielId && w.elementId) uit.add(`${w.profielId}::${w.elementId}`);
    for (const v of Array.isArray(w) ? w : Object.values(w)) zoek(v, diepte + 1);
  };
  for (const s of standen) zoek({ e: s.elements, d: s.diagrams });
  return uit;
}

