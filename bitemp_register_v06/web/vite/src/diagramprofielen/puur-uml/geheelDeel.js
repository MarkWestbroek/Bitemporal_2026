// @ts-check
/**
 * geheelDeel — aggregatie en compositie in puur-uml zoals EA: het **deel is de bron**, het
 * **geheel het doel**, de ruit aan het doel (profiel 2.0.0, 07-12-2026; plan "Geheel en deel —
 * UML zoals EA"). Tot 2.0.0 was het andersom (geheel = bron, ruit aan het begin), zoals nog in CM
 * en ArchiMate.
 *
 * **Merkteken.** Elke aggregatie en compositie in de nieuwe richting draagt `geheelAanDoel: true`.
 * De migratie (`migreerGeheelDeel`, hook migreerModel) draait alleen om wat dat merkteken mist en
 * zet het er meteen bij. Zo is ze idempotent en veilig over de sync: het omdraaien en het
 * merkteken gaan in dezelfde operatie naar de server (het diff-vangnet maakt er een
 * patchElementen van), dus een tweede client of een herhaalde operatie draait niets dubbel om.
 * De profielversie alleen zou dat niet kunnen: die staat op projectniveau, niet in de
 * operaties, en de render-service krijgt hem niet mee.
 *
 * **Nieuw = al goed.** Wat in de Studio wordt toegevoegd of gewijzigd (canvas, plan van de
 * assistent of de MCP, plakken, type wisselen) krijgt het merkteken bij het binnenkomen in de
 * store (`nieuwGeheelDeel`, hook nieuwElement), vóórdat de migratie het ziet. Wat geladen wordt
 * (werkbestand, snapshot, import) gaat daar niet langs: zonder merkteken is het van vóór 2.0.0.
 * Een lezer die zelf al de nieuwe richting maakt (EA-import) zet het merkteken zelf.
 *
 * Omdraaien betekent: bron en doel wisselen, de gegevens per uiteinde (`bron…` ↔ `doel…`:
 * rolnaam, kardinaliteit, navigeerbaar, geordend, …) wisselen, en per diagram de lijn spiegelen:
 * knikken in omgekeerde volgorde, vaste zijden (sourceHandle ↔ targetHandle), labelverschuivingen
 * per zijde en de boomstijl (ouder aan het doel).
 *
 * Zuiver: geen stores, geen React.
 */

export const GEHEEL_DEEL_TYPEN = Object.freeze(["aggregatie", "compositie"]);

/** @param {any} el */
export const isGeheelDeel = (el) => !!el && GEHEEL_DEEL_TYPEN.includes(el.elementType) && !!el.source && !!el.target;

/** @param {any} el - is dit een aggregatie/compositie van vóór 2.0.0 (geheel = bron)? */
export const isOudeRichting = (el) => isGeheelDeel(el) && el.geheelAanDoel !== true;

/** Wissel `bronX` ↔ `doelX` in een object met gegevens per uiteinde. @param {Record<string, any>} d */
function wisselUiteinden(d) {
  /** @type {Record<string, any>} */
  const uit = {};
  for (const [k, v] of Object.entries(d)) {
    if (/^bron[A-Z]/.test(k)) uit[`doel${k.slice(4)}`] = v;
    else if (/^doel[A-Z]/.test(k)) uit[`bron${k.slice(4)}`] = v;
    else uit[k] = v;
  }
  return uit;
}

/** "source-top" → "target-top" en omgekeerd; een kale zijde blijft. @param {any} h @param {"source"|"target"} naar */
function wisselHandle(h, naar) {
  if (typeof h !== "string" || !h) return h;
  return h.replace(/^(source|target)-/, `${naar}-`);
}

/**
 * Spiegel de tekening van één lijn (op het diagram of, bij oude modellen, in element.data).
 * @param {Record<string, any>} lijn
 * @param {{boom?: boolean}} [opties] - boom: de boomstijl hoort bij het geheel (nu het doel)
 */
export function spiegelLijn(lijn, { boom = false } = {}) {
  if (!lijn || typeof lijn !== "object") return lijn;
  const uit = { ...lijn };
  delete uit.sourceHandle;
  delete uit.targetHandle;
  if (lijn.targetHandle) uit.sourceHandle = wisselHandle(lijn.targetHandle, "source");
  if (lijn.sourceHandle) uit.targetHandle = wisselHandle(lijn.sourceHandle, "target");
  if (Array.isArray(lijn.knikken)) uit.knikken = [...lijn.knikken].reverse();
  if (lijn.labelOffsets && typeof lijn.labelOffsets === "object") {
    const { bron, doel, ...rest } = lijn.labelOffsets;
    uit.labelOffsets = { ...rest, ...(doel ? { bron: doel } : {}), ...(bron ? { doel: bron } : {}) };
  }
  // Boomstijl: de lat stond bij de bron (het geheel); nu is het geheel het doel.
  if (boom || lijn.vorm === "boom") {
    if (lijn.boomOuder === "doel") delete uit.boomOuder;
    else uit.boomOuder = "doel";
  }
  return uit;
}

/**
 * Draai één aggregatie/compositie om naar de nieuwe richting en zet het merkteken.
 * @param {any} el
 */
export function draaiOm(el) {
  const data = spiegelLijn(wisselUiteinden(el.data || {}));
  return { ...el, source: el.target, target: el.source, data, geheelAanDoel: true };
}

/**
 * De migratie (hook migreerModel): alle aggregaties en composities zonder merkteken omdraaien,
 * en hun lijnen op elk diagram spiegelen. Geeft null als er niets te doen is.
 * @param {{elements?: Record<string, any>, diagrams?: Record<string, any>}} state
 * @returns {{elements: Record<string, any>, diagrams?: Record<string, any>}|null}
 */
export function migreerGeheelDeel(state) {
  const elements = state?.elements || {};
  const oud = Object.values(elements).filter(isOudeRichting);
  if (!oud.length) return null;
  const ids = new Set(oud.map((e) => e.id));
  const nieuweElementen = { ...elements };
  for (const el of oud) nieuweElementen[el.id] = draaiOm(el);
  /** @type {Record<string, any>|undefined} */
  let diagrams;
  for (const [did, d] of Object.entries(state?.diagrams || {})) {
    const lijnen = d?.lijnen;
    if (!lijnen || !Object.keys(lijnen).some((cid) => ids.has(cid))) continue;
    const nieuw = { ...lijnen };
    for (const cid of Object.keys(lijnen)) if (ids.has(cid)) nieuw[cid] = spiegelLijn(lijnen[cid]);
    diagrams = diagrams || { ...state.diagrams };
    diagrams[did] = { ...d, lijnen: nieuw };
  }
  return diagrams ? { elements: nieuweElementen, diagrams } : { elements: nieuweElementen };
}

/**
 * De hook nieuwElement: een aggregatie/compositie die via een handeling binnenkomt (toevoegen,
 * type wisselen) is in de nieuwe richting gemaakt en krijgt het merkteken.
 * @param {any} el
 */
export function nieuwGeheelDeel(el) {
  return isOudeRichting(el) ? { ...el, geheelAanDoel: true } : el;
}

/** Tel wat de migratie zou omdraaien (droge run, per profielinhoud). @param {{elements?: Record<string, any>}} state */
export function telOudeRichting(state) {
  return Object.values(state?.elements || {}).filter(isOudeRichting).length;
}
