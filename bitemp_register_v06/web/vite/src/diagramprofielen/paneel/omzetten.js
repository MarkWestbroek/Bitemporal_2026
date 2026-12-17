// @ts-check
/**
 * paneel/omzetten — tussen het model (M1) en het paneel zoals de simulatie het gebruikt
 * (`Paneel` in studio/simulatie-weergaven/panelen.js): `paneelUitModel` om erop te spelen,
 * `modelUitPaneel` om een paneel uit code als model te zetten.
 */
import { CONTROLS, inhoudVan, koppelingenVan, realisatiesVan, sleutelVan } from "./controle.js";
import { maatMm, MM, standenVan } from "./vormen.js";

/** Elementtype → soort weergave in de simulatie. @type {Record<string, string>} */
export const SOORT = { draaiknop: "knob", schuif: "slider", tuimelschakelaar: "toggle", keuzeschakelaar: "switch", drukknop: "button", led: "led", display: "display", meter: "meter" };
/** @type {Record<string, string>} */
const TYPE = Object.fromEntries(Object.entries(SOORT).map(([t, s]) => [s, t]));
const mm = (/** @type {number} */ px) => Math.round((px / MM) * 100) / 100;
const px = (/** @type {number} */ x) => Math.round(x * MM * 10) / 10;

/** Waar een nieuw front op zijn diagram begint: onder de werkbalken. */
const LINKS = 40, BOVEN = 200;

/** @typedef {{elements: Record<string, any>, diagrams: Record<string, any>}} Staat */

/**
 * Eén front: de plaat van de module met wat erop ligt, in mm vanaf de linkerbovenhoek van de plaat.
 * @param {any} d het diagram
 * @param {string} moduleId
 * @param {Map<string, any>} inhoud de elementen van de module
 * @param {Map<string, string>} sleutels element → sleutel
 */
function frontVan(d, moduleId, inhoud, sleutels) {
  const plaat = (d.nodes || []).find((/** @type {any} */ n) => n.elementId === moduleId);
  if (!plaat?.size?.width || !plaat.size.height) return null;
  /** @type {any} */
  const front = { id: d.id, naam: d.naam || "Front", breedte: mm(plaat.size.width), hoogte: mm(plaat.size.height), vakken: [], controls: {} };
  for (const n of d.nodes) {
    const e = inhoud.get(n.elementId);
    if (!e) continue;
    const x = n.position.x - plaat.position.x;
    const y = n.position.y - plaat.position.y;
    if (e.elementType === "vak") {
      front.vakken.push({ naam: e.naam, x: mm(x), y: mm(y), b: mm(n.size?.width || 0), h: mm(n.size?.height || 0) });
      continue;
    }
    const s = sleutels.get(e.id);
    if (!s) continue;
    const m = maatMm(e);
    const plek = { x: mm(x + (n.size?.width ?? px(m.b)) / 2), y: mm(y + (n.size?.height ?? px(m.h)) / 2) };
    if (e.elementType === "poort") (front.poorten ||= {})[s] = plek;
    else front.controls[s] = { ...plek, ...(e.data?.maat ? { maat: e.data.maat } : {}) };
  }
  return Object.keys(front.controls).length || front.poorten ? front : null;
}

/**
 * Het paneel van een module, met een van haar realisaties.
 * @param {Staat} staat
 * @param {string} moduleId
 * @param {any} realisatie het element, of null (een paneel zonder iets erachter)
 * @returns {{paneel: any, koppeling: Record<string, {elementId: string, projectId?: string, profielId?: string}>} | null}
 *   `koppeling`: per sleutel het onderdeel; poorten met `poort:` ervoor. Null: er is nog geen front.
 */
export function paneelUitModel({ elements, diagrams }, moduleId, realisatie) {
  const module = elements[moduleId];
  if (module?.elementType !== "module") return null;
  const regels = new Map();
  for (const v of koppelingenVan(realisatie)) if (v.control?.elementId && !regels.has(v.control.elementId)) regels.set(v.control.elementId, v);
  const inhoud = new Map(inhoudVan(moduleId, elements).map((e) => [e.id, e]));
  /** @type {Record<string, any>} */
  const controls = {};
  /** @type {Record<string, any>} */
  const poorten = {};
  /** @type {Record<string, any>} */
  const koppeling = {};
  const sleutels = new Map();
  for (const e of inhoud.values()) {
    const s = sleutelVan(e);
    const r = regels.get(e.id);
    if (CONTROLS.includes(e.elementType) && !controls[s]) {
      sleutels.set(e.id, s);
      controls[s] = {
        naam: e.naam,
        soort: SOORT[e.elementType],
        aan: r?.typeLabel || "",
        uitleg: e.data?.beschrijving || "",
        ...(r?.omgekeerd ? { omgekeerd: true } : {}),
        ...(e.data?.afstellen ? { afstellen: true } : {}),
        ...(r?.waarden ? { waarden: r.waarden } : {}),
        ...(e.elementType === "keuzeschakelaar" ? { standen: standenVan(e) } : {}),
        ...(e.data?.kleur ? { kleur: e.data.kleur } : {}),
      };
      if (r?.onderdeel?.elementId) koppeling[s] = r.onderdeel;
    } else if (e.elementType === "poort" && !poorten[s]) {
      sleutels.set(e.id, s);
      poorten[s] = { naam: e.naam, richting: e.data?.richting || "in", signaal: e.data?.signaal || "cv", aan: r?.typeLabel || "" };
      if (r?.onderdeel?.elementId) koppeling[`poort:${s}`] = r.onderdeel;
    }
  }
  const fronts = Object.values(diagrams || {}).map((d) => frontVan(d, moduleId, inhoud, sleutels)).filter(Boolean);
  if (!fronts.length) return null;
  const eerste = module.data?.beginFront;
  fronts.sort((a, b) => Number(b.id === eerste) - Number(a.id === eerste) || a.naam.localeCompare(b.naam, "nl"));
  return { paneel: { id: sleutelVan(module), naam: module.naam, gemetenBij: realisatie?.data?.gemetenBij, controls, poorten, fronts }, koppeling };
}

/** Alle panelen in een model: per module en realisatie één. */
export function panelenUitModel(/** @type {Staat} */ staat) {
  const uit = [];
  for (const m of Object.values(staat?.elements || {})) {
    if (m?.elementType !== "module") continue;
    for (const r of realisatiesVan(m.id, staat.elements)) {
      const p = paneelUitModel(staat, m.id, r);
      if (p) uit.push({ ...p, moduleId: m.id, realisatieId: r.id, realisatie: r.naam });
    }
  }
  return uit;
}

/**
 * Een paneel uit code als model: de module met haar controls, poorten en vakken, een diagram per front,
 * en een realisatie met een diagram erbij.
 * @param {any} paneel
 * @param {{prefix?: string, koppel: (aan: string, poort: boolean) => any, realisatieNaam?: string}} opties
 *   `koppel`: de verwijzing naar het onderdeel dat in het paneel `aan` heet, of null
 * @returns {Staat}
 */
export function modelUitPaneel(paneel, { prefix = `paneel_${paneel.id}`, koppel, realisatieNaam = "Schema" }) {
  /** @type {Record<string, any>} */
  const elements = {};
  /** @type {Record<string, any>} */
  const diagrams = {};
  const id = (/** @type {string} */ x) => `${prefix}_${x}`;
  const zet = (/** @type {string} */ eid, /** @type {string} */ elementType, /** @type {string} */ naam, /** @type {any} */ data = {}) => {
    elements[eid] = { id: eid, naam, elementType, compartimenten: [], data };
    return eid;
  };
  const lijn = (/** @type {string} */ type, /** @type {string} */ source, /** @type {string} */ target) => {
    const l = `${source}_${type}_${target}`;
    elements[l] = { id: l, naam: "", elementType: type, source, target, compartimenten: [], data: {} };
  };
  const diagram = (/** @type {string} */ did, /** @type {string} */ naam, /** @type {any[]} */ nodes) => {
    diagrams[did] = { id: did, naam, diagramType: "paneel", nodes, connectorVoorkomens: {}, lijnen: {}, viewport: { x: 0, y: 0, zoom: 1 } };
  };

  const module = zet(id("module"), "module", paneel.naam, { sleutel: paneel.id, beginFront: id(`front_${paneel.fronts[0].id}`) });
  for (const [s, c] of Object.entries(paneel.controls)) {
    const maat = paneel.fronts.map((/** @type {any} */ f) => f.controls[s]?.maat).find(Boolean);
    zet(id(s), TYPE[c.soort], c.naam, {
      sleutel: s,
      ...(c.uitleg ? { beschrijving: c.uitleg } : {}),
      ...(maat && maat !== "medium" ? { maat } : {}),
      ...(c.afstellen ? { afstellen: true } : {}),
    });
  }
  for (const [s, p] of Object.entries(paneel.poorten)) zet(id(`poort_${s}`), "poort", p.naam, { sleutel: s, richting: p.richting, signaal: p.signaal });

  // De vakken: dezelfde naam op twee fronts is hetzelfde vak. Een control hoort bij het vak waar hij in ligt.
  const vakId = (/** @type {string} */ naam) => id(`vak_${naam.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`);
  const ouder = new Map();
  for (const f of paneel.fronts) {
    for (const v of f.vakken) {
      if (elements[vakId(v.naam)]) continue;
      zet(vakId(v.naam), "vak", v.naam);
      ouder.set(vakId(v.naam), module);
    }
    /** @type {[string, {x: number, y: number}][]} */
    const op = [...Object.entries(f.controls).map(([s, p]) => /** @type {[string, any]} */ ([id(s), p])), ...Object.entries(f.poorten || {}).map(([s, p]) => /** @type {[string, any]} */ ([id(`poort_${s}`), p]))];
    for (const [eid, p] of op) {
      if (ouder.has(eid)) continue;
      const v = f.vakken.find((/** @type {any} */ k) => p.x >= k.x && p.x <= k.x + k.b && p.y >= k.y && p.y <= k.y + k.h);
      ouder.set(eid, v ? vakId(v.naam) : module);
    }
    diagram(id(`front_${f.id}`), f.naam, [
      { elementId: module, position: { x: LINKS, y: BOVEN }, size: { width: px(f.breedte), height: px(f.hoogte) } },
      ...f.vakken.map((/** @type {any} */ v) => ({ elementId: vakId(v.naam), position: { x: LINKS + px(v.x), y: BOVEN + px(v.y) }, size: { width: px(v.b), height: px(v.h) } })),
      ...op.map(([eid, p]) => {
        const m = maatMm(elements[eid]);
        return { elementId: eid, position: { x: LINKS + px(p.x - m.b / 2), y: BOVEN + px(p.y - m.h / 2) }, size: { width: px(m.b), height: px(m.h) } };
      }),
    ]);
  }
  for (const [kind, o] of ouder) lijn("bevat", o, kind);

  const real = zet(id("realisatie"), "realisatie", realisatieNaam, paneel.gemetenBij ? { gemetenBij: paneel.gemetenBij } : {});
  const regel = (/** @type {string} */ eid, /** @type {any} */ c, /** @type {boolean} */ poort) => ({
    naam: c.naam,
    fieldType: "koppeling",
    data: {
      control: { profielId: "paneel05", elementId: eid },
      onderdeel: koppel(c.aan, poort) || null,
      typeLabel: c.aan,
      ...(c.omgekeerd ? { omgekeerd: "omgekeerd" } : {}), // rechtsom geeft het onderdeel minder
      ...(c.waarden ? { waarden: c.waarden } : {}),
    },
  });
  elements[real].compartimenten = [{
    compartmentType: "koppelingen",
    velden: [...Object.entries(paneel.controls).map(([s, c]) => regel(id(s), c, false)), ...Object.entries(paneel.poorten).map(([s, p]) => regel(id(`poort_${s}`), p, true))],
  }];
  lijn("realiseert", real, module);
  diagram(id("koppeling"), "Koppeling", [{ elementId: real, position: { x: LINKS, y: BOVEN } }]);
  return { elements, diagrams };
}
