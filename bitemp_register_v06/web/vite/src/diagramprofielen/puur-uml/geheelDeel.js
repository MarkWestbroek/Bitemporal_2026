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
 * **De ruit als eigenschap (3.0.0, 09-12-2026; besluit Mark 08-12).** Aggregatie en compositie zijn
 * geen eigen elementtypen meer: het is de associatie met de eigenschap `aggregatie` (gedeeld of
 * samengesteld), zoals UML (`Property.aggregation`), als elementsubtype in het M3. Omzetten is
 * daarmee een eigenschap wijzigen, geen typewisseling. De migratie zet een oud type om naar
 * `associatie` met die eigenschap, ná het omdraaien van de oude richting; het oude type-id is het
 * kenmerk, dus ze is vanzelf idempotent. Het merkteken `geheelAanDoel` vervalt daarbij: een
 * associatie met een ruit heeft het geheel altijd aan het doel. Niet via `hernoemdeTypen`: dat
 * draait vóór de migratie en zou wegnemen of het een aggregatie of een compositie was.
 *
 * Zuiver: geen stores, geen React.
 */

/** De elementtypen van vóór 3.0.0; sindsdien is het `associatie` met de eigenschap `aggregatie`. */
export const GEHEEL_DEEL_TYPEN = Object.freeze(["aggregatie", "compositie"]);

/** Oud elementtype (en id van het elementsubtype) → de waarde van de eigenschap `aggregatie`. */
export const AGGREGATIE_WAARDE = Object.freeze({ aggregatie: "gedeeld", compositie: "samengesteld" });

/** Is dit een associatie met een ruit (3.0.0)? @param {any} el */
export const heeftRuit = (el) => el?.elementType === "associatie" && Object.values(AGGREGATIE_WAARDE).includes(el?.data?.aggregatie);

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
 * Een aggregatie of compositie van vóór 3.0.0 (al in de nieuwe richting) als associatie met de
 * eigenschap `aggregatie`. Het merkteken vervalt.
 * @param {any} el
 */
export function naarAssociatie(el) {
  const { geheelAanDoel: _merk, ...rest } = el;
  return { ...rest, elementType: "associatie", data: { ...(el.data || {}), aggregatie: AGGREGATIE_WAARDE[el.elementType] } };
}

/**
 * De migratie (hook migreerModel): alle aggregaties en composities zonder merkteken omdraaien
 * en hun lijnen op elk diagram spiegelen (2.0.0), en daarna elk oud type omzetten naar een
 * associatie met de eigenschap `aggregatie` (3.0.0). Geeft null als er niets te doen is.
 * @param {{elements?: Record<string, any>, diagrams?: Record<string, any>}} state
 * @returns {{elements: Record<string, any>, diagrams?: Record<string, any>}|null}
 */
export function migreerGeheelDeel(state) {
  const elements = state?.elements || {};
  const oudType = Object.values(elements).filter(isGeheelDeel);
  if (!oudType.length) return null;
  const oud = oudType.filter(isOudeRichting);
  const ids = new Set(oud.map((e) => e.id));
  const nieuweElementen = { ...elements };
  for (const el of oudType) nieuweElementen[el.id] = naarAssociatie(isOudeRichting(el) ? draaiOm(el) : el);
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
 * De hook nieuwElement: een aggregatie/compositie die nog met het oude type via een handeling
 * binnenkomt (een lezer, plakken, een plan) is in de nieuwe richting gemaakt en wordt meteen een
 * associatie met de eigenschap.
 * @param {any} el
 */
export function nieuwGeheelDeel(el) {
  return isGeheelDeel(el) ? naarAssociatie(el) : el;
}

/**
 * Bovengrens van een kardinaliteit ("0..1" → 1, "*" → Infinity), of null als ze er niet is.
 * @param {any} tekst
 */
function bovengrens(tekst) {
  const t = String(tekst ?? "").trim();
  if (!t) return null;
  const laatste = t.split("..").pop().trim();
  if (laatste === "*" || laatste.toLowerCase() === "n") return Infinity;
  const n = Number(laatste);
  return Number.isFinite(n) ? n : null;
}

/**
 * De hook valideer van de associatie (waarschuwingen, een import mag het overtreden):
 *  - een compositie met meer dan één geheel per deel (UML 2.5.1 §9.9.17, multiplicity_of_composite:
 *    de kardinaliteit aan de kant van het geheel is hooguit 1);
 *  - een associatie die zichzelf als uiteinde heeft, direct of via een keten van associaties
 *    (UML 2.5.1 §11.8.2, cannot_be_defined).
 * @param {any} el @param {{elements?: Record<string, any>}} [context]
 * @returns {{niveau: string, tekst: string}[]}
 */
export function valideerAssociatie(el, { elements = {} } = {}) {
  const uit = [];
  if (el?.data?.aggregatie === AGGREGATIE_WAARDE.compositie) {
    const max = bovengrens(el.data.doelKardinaliteit);
    if (max !== null && max > 1) uit.push({ niveau: "waarschuwing", tekst: `Compositie: een deel hoort bij hooguit één geheel, maar de kardinaliteit bij het geheel (doel) is ${el.data.doelKardinaliteit}.` });
  }
  const isConn = (id) => !!(elements[id]?.source && elements[id]?.target);
  const bereikt = (id, gezien = new Set()) => {
    if (id === el?.id) return true;
    if (gezien.has(id) || !isConn(id)) return false;
    gezien.add(id);
    return bereikt(elements[id].source, gezien) || bereikt(elements[id].target, gezien);
  };
  if (el?.source && el?.target && (bereikt(el.source) || bereikt(el.target))) {
    uit.push({ niveau: "waarschuwing", tekst: "Deze associatie heeft zichzelf als uiteinde (direct of via een andere associatie). Dat mag niet in UML." });
  }
  return uit;
}

/** Tel wat de migratie zou omzetten naar een associatie (droge run). @param {{elements?: Record<string, any>}} state */
export function telOudType(state) {
  return Object.values(state?.elements || {}).filter(isGeheelDeel).length;
}

/** Tel wat de migratie zou omdraaien (droge run, per profielinhoud). @param {{elements?: Record<string, any>}} state */
export function telOudeRichting(state) {
  return Object.values(state?.elements || {}).filter(isOudeRichting).length;
}
