// @ts-check
/**
 * bibliotheek/bijwerken — een geplaatst onderdeel bijwerken uit zijn definitie (stap 2 en 3 van
 * de overdracht bibliotheek van onderdeeldefinities, 10-12-2026).
 *
 * Eén handeling voor beide gevallen: na het kiezen van een definitie (eigenschap `definitie` in de
 * inspector) maakt ze de pootjes en het symbool; bij een nieuwere versie van de definitie werkt ze
 * ze bij. Een handeling werkt alleen op de store (geen dialoog: de assistent en de MCP draaien
 * haar ook), daarom gaat kiezen in de inspector en bijwerken als handeling.
 *
 * Wat er gebeurt:
 *  - het symbool wordt opnieuw getekend uit de definitie, in de stand van het onderdeel; het
 *    midden blijft waar het was;
 *  - een bestaand pootje wordt teruggevonden op de uuid van zijn veld (`data.definitieVeld`), en
 *    anders op zijn nummer. Het houdt zijn id, dus zijn draad blijft hangen, ook als het nummer of
 *    de naam in de definitie veranderde;
 *  - een nieuw pootje in de definitie komt erbij;
 *  - een pootje dat niet meer in de definitie staat gaat weg, **behalve als er nog een draad aan
 *    hangt**: dan blijft het, met `data.definitieVeld` op een veld dat niet meer bestaat, en meldt
 *    de controle (`controleerPootjeTegenDefinitie`) het. Niet stil weghalen (overdracht §3.3);
 *  - het onderdeel onthoudt de versie (`data.definitieVersie`).
 *
 * Verborgen pootjes (de verborgen voedingspootjes van KiCad) staan niet op de tekening en krijgen
 * hier nog geen pootje.
 *
 * Puur: geen store, geen React. Geeft `{zet, wis, diagrammen}` zoals bedraad.js.
 */
import { tekenOnderdeel } from "../plaats.js";
import { POOTJE_MAAT } from "../vormen.js";
import { draadTelling } from "../controle.js";
import { definitieVan, definitieRef, symboolVanDefinitie, pootjesUitDefinitie, pootjesVan, pootjesVanDeel, versieVan, stempel, eenheidVan, stijlVan } from "./definitie.js";
import { bronInhoudVan } from "./vastleggen.js";
import { binnenkantVoorOnderdeel } from "./binnenwerk.js";

const PX = 10;

/**
 * Wat er zou veranderen als dit onderdeel wordt bijgewerkt: voor de controle en voor een melding.
 * @param {any} onderdeel
 * @param {Record<string, any>} elements
 * @returns {null|{versie: number, vanVersie: number|null, nieuw: string[], weg: string[], blijftMetDraad: string[], hernoemd: string[]}}
 *   null = geen definitie. Lijsten met nummers van pootjes.
 */
export function verschilMetDefinitie(onderdeel, elements) {
  const d = definitieVan(onderdeel, elements);
  if (!d) return null;
  const { koppeling, weg } = koppel(onderdeel, d, elements);
  const telling = draadTelling(elements).perPootje;
  const zichtbaar = zichtbarePootjes(d, eenheidVan(onderdeel, d), stijlVan(onderdeel, d, elements));
  return {
    versie: versieVan(d),
    vanVersie: onderdeel.data?.definitieVersie ?? null,
    nieuw: zichtbaar.filter((p) => !koppeling.has(p.uuid || p.nummer)).map((p) => p.nummer),
    weg: weg.filter((e) => !telling.get(e.id)).map((e) => String(e.data?.nummer ?? "")),
    blijftMetDraad: weg.filter((e) => telling.get(e.id)).map((e) => String(e.data?.nummer ?? "")),
    hernoemd: zichtbaar.filter((p) => koppeling.has(p.uuid || p.nummer)).filter((p) => {
      const e = koppeling.get(p.uuid || p.nummer);
      return String(e.data?.nummer) !== p.nummer || (e.naam || "") !== (p.naam || p.nummer);
    }).map((p) => p.nummer),
  };
}

/**
 * Is dit onderdeel bij met zijn definitie? (Geen definitie: ja.) Op de stempel van wat het
 * overneemt, zodat ook een bewerking zonder nieuw versienummer telt; zonder stempel op de versie.
 */
export function isBij(onderdeel, elements) {
  const d = definitieVan(onderdeel, elements);
  if (!d) return true;
  if (onderdeel.data?.definitieStempel) return onderdeel.data.definitieStempel === stempel(d);
  return onderdeel.data?.definitieVersie === versieVan(d);
}

/** De pootjes van de definitie die op de tekening staan (bij een deel: die van dat deel). */
function zichtbarePootjes(d, eenheid = null, stijl = null) {
  const symbool = symboolVanDefinitie(d, eenheid, stijl);
  const opTekening = new Set((symbool?.pennen || []).map((p) => String(p[1])));
  return (eenheid != null ? pootjesVanDeel(d, eenheid) : pootjesVan(d)).filter((p) => !p.verborgen && opTekening.has(p.nummer));
}

/**
 * Koppel de pootjes van het onderdeel aan die van de definitie: eerst op uuid, dan op nummer.
 * @returns {{koppeling: Map<string, any>, weg: any[]}} koppeling: sleutel (uuid, of nummer bij een
 *   veld zonder uuid) → bestaand pootje-element; weg: bestaande pootjes zonder plek in de definitie
 */
function koppel(onderdeel, d, elements) {
  const bestaand = Object.values(elements || {}).filter((e) => e?.elementType === "pootje" && e.data?.randVan === onderdeel.id);
  const vrij = new Set(bestaand);
  /** @type {Map<string, any>} */
  const koppeling = new Map();
  const zichtbaar = zichtbarePootjes(d, eenheidVan(onderdeel, d), stijlVan(onderdeel, d, elements));
  for (const p of zichtbaar) {
    if (!p.uuid) continue;
    const e = [...vrij].find((x) => x.data?.definitieVeld === p.uuid);
    if (e) koppeling.set(p.uuid, e), vrij.delete(e);
  }
  for (const p of zichtbaar) {
    const sleutel = p.uuid || p.nummer;
    if (koppeling.has(sleutel)) continue;
    // Op nummer: alleen een pootje dat nog niet aan een (ander) veld vastzit.
    const e = [...vrij].find((x) => String(x.data?.nummer) === p.nummer && (!x.data?.definitieVeld || !zichtbaar.some((q) => q.uuid === x.data.definitieVeld)));
    if (e) koppeling.set(sleutel, e), vrij.delete(e);
  }
  return { koppeling, weg: [...vrij] };
}

/**
 * Een onderdeel dat uit KiCad is ingelezen en nog in zijn KiCad-stand staat (`data.kicadStand`,
 * geen `data.stand`): zijn tekening komt uit het bronbestand (kicad/draaiKicad.js), niet uit de
 * definitie. Bijwerken mag die tekening en stand niet overschrijven (afspraak M2-ELECTRONICA,
 * 11-12).
 */
export function uitKicadIngelezen(onderdeel, elements) {
  if (onderdeel?.data?.stand) return false;
  return onderdeel?.data?.kicadStand !== undefined || !!bronInhoudVan(onderdeel, elements);
}

/**
 * Bijwerken van een onderdeel uit KiCad: alleen de koppeling. Elk pootje dat bij een veld van de
 * definitie hoort (op uuid, anders op nummer) krijgt zijn veld, naam en soort; tekening, stand,
 * plekken en draden blijven. Pootjes die in de definitie ontbreken of erbij komen worden niet
 * gemaakt of weggehaald: de controle meldt ze. Versie en stempel van nu.
 */
function koppelGeimporteerd(onderdeel, d, elements) {
  const { koppeling } = koppel(onderdeel, d, elements);
  const uitDefinitie = new Map(pootjesUitDefinitie(d, onderdeel.id, eenheidVan(onderdeel, d)).map((p) => [p.data.definitieVeld || p.data.nummer, p]));
  /** @type {Record<string, any>} */
  const zet = {};
  for (const [sleutel, oud] of koppeling) {
    const nieuw = uitDefinitie.get(sleutel);
    if (!nieuw) continue;
    const element = { ...oud, naam: nieuw.naam, data: { ...oud.data, soort: nieuw.data.soort, ...(nieuw.data.definitieVeld ? { definitieVeld: nieuw.data.definitieVeld } : {}) } };
    if (JSON.stringify(oud) !== JSON.stringify(element)) zet[oud.id] = element;
  }
  zet[onderdeel.id] = { ...onderdeel, data: { ...onderdeel.data, definitieVersie: versieVan(d), definitieStempel: stempel(d), ...binnenkantVoorOnderdeel(d, onderdeel, elements) } };
  return { zet, wis: [], diagrammen: {} };
}

/**
 * Werk een onderdeel bij uit zijn definitie (of geef het voor het eerst zijn pootjes).
 * @param {any} onderdeel
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @returns {null|{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>}} null = geen definitie of niets te doen
 */
export function werkBij(onderdeel, { elements, diagrams }) {
  const d = definitieVan(onderdeel, elements);
  const symbool = d ? symboolVanDefinitie(d, eenheidVan(onderdeel, d), stijlVan(onderdeel, d, elements)) : null;
  if (!d || !symbool) return null;
  if (uitKicadIngelezen(onderdeel, elements)) return koppelGeimporteerd(onderdeel, d, elements);
  const stand = onderdeel.data?.stand || { rot: 0, spiegel: false };
  const { t, pennen } = tekenOnderdeel(symbool, 0, 0, stand);
  const plekVan = new Map(pennen.map((pen) => [String(pen.nummer), t.lok([pen.x, pen.y])]));
  const { koppeling, weg } = koppel(onderdeel, d, elements);
  const telling = draadTelling(elements).perPootje;

  /** @type {Record<string, any>} */
  const zet = {};
  const wis = [];
  const ids = new Set(Object.keys(elements || {}));
  const uitDefinitie = new Map(pootjesUitDefinitie(d, onderdeel.id, eenheidVan(onderdeel, d)).map((p) => [p.data.definitieVeld || p.data.nummer, p]));
  /** @type {{id: string, nummer: string}[]} */
  const opTekening = [];
  for (const p of zichtbarePootjes(d, eenheidVan(onderdeel, d), stijlVan(onderdeel, d, elements))) {
    const sleutel = p.uuid || p.nummer;
    const nieuw = /** @type {any} */ (uitDefinitie.get(sleutel));
    const oud = koppeling.get(sleutel);
    let id = oud?.id || nieuw.id;
    if (!oud) {
      // Het id van plaats.js (`U1_p3`) kan nog bezet zijn door een pootje dat weggaat of blijft.
      for (let i = 2; ids.has(id); i++) id = `${nieuw.id}_${i}`;
      ids.add(id);
    }
    const element = { ...(oud || {}), ...nieuw, id, compartimenten: oud?.compartimenten || [], data: { ...(oud?.data || {}), ...nieuw.data } };
    if (!oud || JSON.stringify(oud) !== JSON.stringify(element)) zet[id] = element;
    opTekening.push({ id, nummer: p.nummer });
  }
  // Een pootje zonder plek in de definitie: weg, of laten staan als er een draad aan hangt.
  for (const e of weg) if (!telling.get(e.id)) wis.push(e.id);

  zet[onderdeel.id] = { ...onderdeel, data: { ...onderdeel.data, symbool: t.symbool, stand, definitieVersie: versieVan(d), definitieStempel: stempel(d), ...binnenkantVoorOnderdeel(d, onderdeel, elements) } };

  /** @type {Record<string, any>} */
  const diagrammen = {};
  for (const dg of Object.values(diagrams || {})) {
    const knoop = (dg.nodes || []).find((n) => n.elementId === onderdeel.id);
    if (!knoop) continue;
    // Het midden blijft waar het was; de oorsprong van het symbool op het raster, zodat de
    // pootjes van twee onderdelen op één lijn kunnen liggen.
    const midden = { x: (knoop.position?.x || 0) + (knoop.size?.width || 0) / 2, y: (knoop.position?.y || 0) + (knoop.size?.height || 0) / 2 };
    const oorsprong = { x: Math.round((midden.x - t.positie.x - t.w / 2) / PX) * PX, y: Math.round((midden.y - t.positie.y - t.h / 2) / PX) * PX };
    const weggehaald = new Set(wis);
    const plekVoor = (nummer) => {
      const plek = plekVan.get(nummer);
      return plek ? { x: plek[0] - POOTJE_MAAT / 2, y: plek[1] - POOTJE_MAAT / 2 } : null;
    };
    const opNummer = new Map(opTekening.map((p) => [p.id, p.nummer]));
    const nodes = (dg.nodes || [])
      .filter((n) => !weggehaald.has(n.elementId))
      .map((n) => {
        if (n.elementId === onderdeel.id) return { ...n, position: { x: oorsprong.x + t.positie.x, y: oorsprong.y + t.positie.y }, size: { width: t.w, height: t.h } };
        const plek = opNummer.has(n.elementId) ? plekVoor(opNummer.get(n.elementId)) : null;
        return plek ? { ...n, position: plek } : n;
      });
    const aanwezig = new Set(nodes.map((n) => n.elementId));
    for (const p of opTekening) {
      if (aanwezig.has(p.id)) continue;
      const plek = plekVoor(p.nummer);
      if (plek) nodes.push({ elementId: p.id, position: plek, size: { width: POOTJE_MAAT, height: POOTJE_MAAT } });
    }
    diagrammen[dg.id] = { ...dg, nodes };
  }
  return { zet, wis, diagrammen };
}

/**
 * Controle van een pootje met een definitie (hook `valideer`, naast controleerPootje): het veld
 * waaruit het komt staat niet meer in de definitie. Dat gebeurt als bijwerken een pootje met een
 * draad liet staan.
 * @param {any} pootje
 * @param {{elements?: Record<string, any>}} ctx
 */
export function controleerPootjeTegenDefinitie(pootje, { elements } = {}) {
  const veld = pootje?.data?.definitieVeld;
  if (!veld || !elements) return [];
  const onderdeel = elements[pootje.data?.randVan];
  const d = definitieVan(onderdeel, elements);
  if (!d || pootjesVan(d).some((p) => p.uuid === veld)) return [];
  return [{ niveau: "waarschuwing", tekst: `Dit pootje staat niet meer in de definitie ${d.naam || ""}; haal de draad weg of zet hem op een ander pootje.`.replace("  ", " ") }];
}

/**
 * Controle van een onderdeel met een definitie: is het bij? (hook `valideer` op het onderdeel)
 * @param {any} onderdeel
 * @param {{elements?: Record<string, any>}} ctx
 */
export function controleerOnderdeelTegenDefinitie(onderdeel, { elements } = {}) {
  if (!(onderdeel?.data?.definitie || onderdeel?.data?.behuizing) || !elements) return [];
  const d = definitieVan(onderdeel, elements);
  if (!d) {
    // Uit een gebruikt project dat (hier) niet geladen is: niet te controleren, niet verdwenen.
    if (definitieRef(onderdeel.data.definitie)?.projectId) return [{ niveau: "info", tekst: "De definitie staat in een gebruikt project dat niet geladen is; bijwerken en controleren kan pas als het geladen is." }];
    return [{ niveau: "waarschuwing", tekst: "De gekozen definitie bestaat niet (meer)." }];
  }
  // Een definitie met alleen een simulatiemodel (geen pootjes, geen symbool): er valt niets bij te werken.
  if (!pootjesVan(d).length) return [];
  if (onderdeel.data.definitieVersie == null) return [{ niveau: "info", tekst: `Definitie ${d.naam} gekozen: kies "Bijwerken uit de bibliotheek" voor de pootjes en het symbool.` }];
  if (!isBij(onderdeel, elements)) return [{ niveau: "info", tekst: `De definitie ${d.naam} is veranderd sinds dit onderdeel is getekend (versie ${onderdeel.data.definitieVersie}, nu ${versieVan(d)}). Kies "Bijwerken uit de bibliotheek".` }];
  return [];
}

/**
 * Werk alle onderdelen op een diagram bij die een definitie hebben en niet bij zijn (handeling op
 * het diagram). Eén wijziging, opgeteld in een eigen kopie van de stand.
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @param {string} diagramId
 * @returns {null|{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>, onderdelen: string[]}}
 */
export function werkAllesBij({ elements, diagrams }, diagramId) {
  const dg = diagrams?.[diagramId];
  if (!dg) return null;
  let els = { ...elements };
  let dgs = { ...diagrams };
  /** @type {Record<string, any>} */
  const zet = {};
  const wis = new Set();
  const onderdelen = [];
  const ids = [...new Set((dg.nodes || []).map((n) => n.elementId))];
  for (const id of ids) {
    const el = els[id];
    if (!(el?.data?.definitie || el?.data?.behuizing) || isBij(el, els)) continue;
    const w = werkBij(el, { elements: els, diagrams: dgs });
    if (!w) continue;
    onderdelen.push(id);
    els = { ...els, ...w.zet };
    for (const x of w.wis) delete els[x], delete zet[x], wis.add(x);
    Object.assign(zet, w.zet);
    dgs = { ...dgs, ...w.diagrammen };
  }
  if (!onderdelen.length) return null;
  /** @type {Record<string, any>} */
  const diagrammen = {};
  for (const [id, d] of Object.entries(dgs)) if (d !== diagrams[id]) diagrammen[id] = d;
  return { zet, wis: [...wis], diagrammen, onderdelen };
}
