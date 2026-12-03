// @ts-check
/**
 * archimate4/van32 — een ArchiMate 3.2-model omzetten naar ArchiMate 4 (fase 3 van het plan
 * "2026-12-03 ArchiMate 4 als M2"), volgens bijlage E.4 van de specificatie.
 *
 * De elementen gaan één op één: elk elementtype-id van 3.2 bestaat in het 4-profiel, als concept
 * of als specialisatie. Het werk zit in de relaties. Een relatie die de relatietabel van 4 niet
 * meer toestaat, wordt (in deze volgorde):
 *   1. aggregatie of compositie van een pad naar een actief structuurelement → **realisatie** van
 *      dat element naar het pad (omgekeerde richting);
 *   2. realisatie tussen twee services → **specialisatie**, van de realiserende naar de
 *      gerealiseerde service (de specificatie noemt ook aggregatie de andere kant op);
 *   3. anders → **associatie**; het oude relatietype blijft leesbaar in `data.was32`.
 * Elke omzetting geeft een melding; alleen de derde is een waarschuwing (er gaat betekenis af).
 *
 * Puur: krijgt het 3.2-model van één map, geeft de elementen en diagrammen voor de 4-store.
 * Het 3.2-model blijft staan; elk 4-element krijgt een kruisverband naar zijn 3.2-element.
 */
import { SPECIALISATIE_VAN } from "./elementen.js";
import { cel, magRelatie } from "./relatietabel.js";
import { magVolgensTabel, ARCHIMATE4_ID } from "./descriptor.js";

/** @typedef {{niveau: "fout"|"waarschuwing"|"info", bericht: string, elementId?: string}} Melding */

const RELATIES = new Set(["compositie", "aggregatie", "toewijzing", "realisatie", "bediening", "toegang", "beinvloeding", "trigger", "stroom", "specialisatie", "associatie"]);
const conceptVan = (t) => SPECIALISATIE_VAN[t] || t;
const veilig = (s) => String(s || "").replace(/[^A-Za-z0-9_-]+/g, "_");

/** Voorvoegsel van de ids in het 4-model, per bronmap (twee maps raken elkaar niet). */
export const voorvoegsel = (mapId) => `a4_${veilig(mapId)}_`;

/**
 * Wat er met één relatie gebeurt.
 * @returns {{type: string, omgekeerd?: boolean, regel?: "pad"|"service"|"associatie"}}
 */
export function relatieNaar4(type, bronType, doelType) {
  if (!RELATIES.has(type) || magVolgensTabel(type, bronType, doelType)) return { type };
  const bron = conceptVan(bronType);
  const doel = conceptVan(doelType);
  if ((type === "aggregatie" || type === "compositie") && bron === "pad" && magRelatie("realisatie", doel, "pad")) {
    return { type: "realisatie", omgekeerd: true, regel: "pad" };
  }
  if (type === "realisatie" && bron === "service" && doel === "service") return { type: "specialisatie", regel: "service" };
  return { type: "associatie", regel: "associatie" };
}

/**
 * Eén relatie omzetten: het nieuwe type, de (eventueel omgekeerde) uiteinden, de data en de melding.
 * Ids blijven die van 3.2; de aanroeper hernoemt ze als dat nodig is.
 * @param {any} el - de relatie
 * @param {Record<string, any>} elements - alle elementen (voor de typen van de uiteinden)
 * @param {{typeLabel: (id: string) => string, naamVan: (id: string) => string}} hulp
 */
function zetOm(el, elements, { typeLabel, naamVan }) {
  const bronType = elements[el.source].elementType;
  const doelType = elements[el.target].elementType;
  const uit = relatieNaar4(el.elementType, bronType, doelType);
  const data = { ...(el.data || {}) };
  const basis = { elementType: uit.type, source: uit.omgekeerd ? el.target : el.source, target: uit.omgekeerd ? el.source : el.target, data, melding: null };
  if (!uit.regel) return basis;
  data.was32 = el.elementType;
  // Eigen eigenschappen van het oude type horen niet bij het nieuwe.
  for (const sleutel of ["toegang", "invloed"]) delete data[sleutel];
  const zin = `${typeLabel(el.elementType)} van "${naamVan(el.source)}" naar "${naamVan(el.target)}"`;
  if (uit.regel === "pad") return { ...basis, melding: { niveau: "info", bericht: `${zin} is nu een realisatie van "${naamVan(el.target)}" naar het pad.` } };
  if (uit.regel === "service") return { ...basis, melding: { niveau: "info", bericht: `${zin} (tussen services) is nu een specialisatie.` } };
  const toegestaan = cel(conceptVan(bronType), conceptVan(doelType));
  return { ...basis, melding: { niveau: "waarschuwing", bericht: `${zin} mag in ArchiMate 4 niet (${typeLabel(bronType)} → ${typeLabel(doelType)}: ${toegestaan || "geen relatie"}); het is nu een associatie.` } };
}

/**
 * De relaties van een 3.2-model ter plekke omzetten, zonder nieuwe ids: voor een model dat nog
 * nergens staat (de import van een uitwisselbestand rechtstreeks naar ArchiMate 4). Wijzigt
 * `core.elements` en zet het diagramtype van de diagrammen.
 * @param {{elements: Record<string, any>, diagrams?: Record<string, any>}} core
 * @param {{typeLabel?: (id: string) => string}} [opties]
 * @returns {{meldingen: Melding[], telling: {relaties: number, omgezet: number, associatie: number}}}
 */
export function relatiesNaar4(core, { typeLabel = (id) => id } = {}) {
  const elements = core.elements || {};
  const naamVan = (id) => elements[id]?.naam || typeLabel(elements[id]?.elementType) || id;
  /** @type {Melding[]} */
  const meldingen = [];
  const telling = { relaties: 0, omgezet: 0, associatie: 0 };
  // Eerst alles berekenen op de oude stand (een relatie kan aan een relatie hangen), dan toepassen.
  const werk = Object.values(elements).filter((el) => el.source && el.target && elements[el.source] && elements[el.target]).map((el) => [el, zetOm(el, elements, { typeLabel, naamVan })]);
  for (const [el, om] of werk) {
    telling.relaties += 1;
    if (!om.melding) continue;
    telling.omgezet += 1;
    if (om.melding.niveau === "waarschuwing") telling.associatie += 1;
    elements[el.id] = { ...el, elementType: om.elementType, source: om.source, target: om.target, data: om.data };
    meldingen.push({ ...om.melding, elementId: el.id });
  }
  for (const d of Object.values(core.diagrams || {})) if (d.diagramType) d.diagramType = ARCHIMATE4_ID;
  return { meldingen, telling };
}

/**
 * @param {{elements?: Record<string, any>, diagrams?: Record<string, any>}} model - het 3.2-model van de map
 * @param {{mapId: string, typeLabel?: (id: string) => string}} opties
 * @returns {{elements: Record<string, any>, diagrams: Record<string, any>, meldingen: Melding[],
 *   kruisverbanden: {id32: string, id4: string}[], telling: {elementen: number, relaties: number, omgezet: number, associatie: number}}}
 */
export function archimate32Naar4(model, { mapId, typeLabel = (id) => id }) {
  const voor = voorvoegsel(mapId);
  const bron = model?.elements || {};
  const her = (id) => `${voor}${id}`;
  /** @type {Melding[]} */
  const meldingen = [];
  const kruisverbanden = [];
  const elements = {};
  const telling = { elementen: 0, relaties: 0, omgezet: 0, associatie: 0 };
  const naamVan = (id) => bron[id]?.naam || typeLabel(bron[id]?.elementType) || id;

  for (const el of Object.values(bron)) {
    const data = { ...(el.data || {}), uit32: mapId };
    delete data.uuid; // een ander ding dan het 3.2-element; het kruisverband legt de herkomst vast
    const kopie = { ...el, id: her(el.id), data };
    if (!el.source || !el.target) {
      elements[kopie.id] = kopie;
      telling.elementen += 1;
      if (el.elementType !== "junction") kruisverbanden.push({ id32: el.id, id4: kopie.id });
      continue;
    }
    if (!bron[el.source] || !bron[el.target]) continue; // een lijn naar buiten de map
    telling.relaties += 1;
    const om = zetOm(el, bron, { typeLabel, naamVan });
    Object.assign(kopie, { elementType: om.elementType, source: her(om.source), target: her(om.target), data: { ...om.data, uit32: mapId } });
    delete kopie.data.uuid;
    if (om.melding) {
      telling.omgezet += 1;
      if (om.melding.niveau === "waarschuwing") telling.associatie += 1;
      meldingen.push({ ...om.melding, elementId: kopie.id });
    }
    elements[kopie.id] = kopie;
  }

  // Diagrammen: dezelfde opstelling, met de nieuwe ids overal waar een oud id stond (knopen,
  // lijnen, verborgen connectoren, voorkomenparen).
  const oudeIds = new Set(Object.keys(bron));
  const vervang = (waarde) => {
    if (typeof waarde === "string") return oudeIds.has(waarde) ? her(waarde) : waarde;
    if (Array.isArray(waarde)) return waarde.map(vervang);
    if (waarde && typeof waarde === "object") return Object.fromEntries(Object.entries(waarde).map(([k, v]) => [oudeIds.has(k) ? her(k) : k, vervang(v)]));
    return waarde;
  };
  const diagrams = {};
  for (const d of Object.values(model?.diagrams || {})) {
    const { id, naam, diagramType, ...rest } = d;
    diagrams[her(id)] = { ...vervang(rest), id: her(id), naam, diagramType: ARCHIMATE4_ID };
  }
  return { elements, diagrams, meldingen, kruisverbanden, telling };
}

/**
 * Het resultaat in de 4-store zetten; opnieuw uitvoeren werkt bij. Wat een eerdere run uit
 * dezelfde map maakte (`data.uit32`) wordt vervangen; in een bestaand doeldiagram blijven de
 * knopen staan waar ze stonden, nieuwe komen erbij op hun plek uit 3.2, verdwenen gaan weg.
 *
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} staat - de 4-store
 * @param {ReturnType<typeof archimate32Naar4>} uit
 * @param {string} mapId
 */
export function voegIn(staat, uit, mapId) {
  const voor = voorvoegsel(mapId);
  const oud = Object.values(staat.elements || {}).filter((el) => el.data?.uit32 === mapId).map((el) => el.id);
  const elements = Object.fromEntries(Object.entries(staat.elements || {}).filter(([, el]) => el.data?.uit32 !== mapId));
  Object.assign(elements, uit.elements);
  const diagrams = { ...(staat.diagrams || {}) };
  for (const [id, d] of Object.entries(uit.diagrams)) {
    const bestaand = staat.diagrams?.[id];
    if (!bestaand) {
      diagrams[id] = d;
      continue;
    }
    const stond = new Map((bestaand.nodes || []).map((n) => [n.nodeId || n.elementId, n]));
    diagrams[id] = { ...bestaand, naam: d.naam, nodes: (d.nodes || []).map((n) => stond.get(n.nodeId || n.elementId) || n) };
  }
  // Een diagram dat in 3.2 verdween, verdwijnt hier ook.
  const weggehaald = Object.keys(staat.diagrams || {}).filter((id) => id.startsWith(voor) && !uit.diagrams[id]);
  for (const id of weggehaald) delete diagrams[id];
  const weg = oud.filter((id) => !elements[id]);
  return { elements, diagrams, weg, diagramIds: Object.keys(uit.diagrams), weggehaald };
}
