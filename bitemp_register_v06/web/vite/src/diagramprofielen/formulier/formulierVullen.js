// @ts-check
/**
 * formulierVullen — een formulier in het project vullen uit een layout, gecontroleerd (17-12-2026,
 * dienstenmodule punt 4b; de MCP-tool `formulier_vullen` roept dit aan).
 *
 * Een agent leest en schrijft het formulier in de vorm die er al is: de FormulierDefinitie-layout
 * (docs/FORMULIERDEFINITIES.md §2), bv.
 *   { soort: "taak", elementen: [ {type: "veld", bron: "dossier", bronPad: "/advies", key: "advies",
 *     label: "Advies"}, {type: "knop", label: "Indienen"} ] }
 * `leesFormulier` geeft de huidige layout met een `id` per onderdeel; `vulFormulier` zet een layout
 * om in wijzigingen op het bestaande formulier. De opdracht beschrijft het hele formulier: wat er
 * niet in staat, gaat weg (en wordt genoemd).
 *
 * **Vaste id's.** Een veld had geen id: alleen een naam en een `key`, en die mogen allebei
 * wijzigen. Elk veld krijgt hier een uuid (`data.uuid`), zoals een veld van het canonieke model. De
 * koppelingen (studio/koppelDeel.js), het samenvoegen per veld en het klembord gebruiken die al. De
 * uuid komt niet in de layout en dus niet in artefacten. Hij is afgeleid van het stamproject, het
 * formulier en de key van dat moment: voorstel en toepassen geven dezelfde, en eenmaal gezet blijft
 * hij staan, ook als key, label of plek wijzigt. Voegen twee branches een veld met dezelfde key toe,
 * dan is dat hetzelfde veld en dus een zichtbaar conflict bij samenvoegen.
 *
 * **Herkennen** wat er al staat: op `id`, anders een veld op key en dan op adres (bron + pad), en een
 * groep, lijst, … op zijn soort met key, label, bron of conditie (eerst onder dezelfde ouder).
 * Wie een key of label wijzigt en het onderdeel wil houden, geeft de `id` mee.
 *
 * Puur en store-loos.
 */
import { BEKEND, CONTAINER_TYPES, kinderenVan, containerNaam, containerData, overigData, naarCompVeld, formulierModelNaarLayout } from "./adapter.js";
import { valideer } from "../../formuliereditor/layoutModel.js";
import { adresVanVeld, plaatshouders, isAdresPlaatshouder } from "../../shared/formulierBron.js";
import { uuidV5, OMNIUM_UUID_NAAMRUIMTE } from "../canoniek-uml/uuids.js";
import { korteHash } from "../dmn-drd/regelInhoud.js";

/** Kent de renderer, maar niet het profiel: reist zonder melding mee in `overig`. */
const BEKEND_IN_OVERIG = new Set(["uitleg", "uitlegTekst", "vormUitleg", "validatie"]);
const MET_KINDEREN = new Set(["formulier", "stap", "groep", "rij", "lijst", "conditioneel"]);
/** Eigenschappen die wel in de data van het element staan, maar niet in de layout: die blijven. */
const BLIJFT = ["kleur", "uuid"];

const tekst = (x) => String(x ?? "").trim();
const norm = (x) => tekst(x).toLowerCase();
const gelijk = (a, b) => JSON.stringify(sorteer(a)) === JSON.stringify(sorteer(b));
function sorteer(x) {
  if (Array.isArray(x)) return x.map(sorteer);
  if (!x || typeof x !== "object") return x;
  return Object.fromEntries(Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => [k, sorteer(x[k])]));
}

/** Tekst → sleutel in camelCase zonder leestekens: "Reden van afwijzing" → "redenVanAfwijzing". */
function alsKey(t) {
  const delen = tekst(t).normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  const uit = delen.map((d, i) => (i ? d[0].toUpperCase() + d.slice(1) : d[0].toLowerCase() + d.slice(1))).join("");
  return /^\d/.test(uit) ? `veld${uit}` : uit;
}
const alsSlug = (t) => tekst(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);

const veldenVan = (el) => (el?.compartimenten || []).find((c) => c.compartmentType === "velden")?.velden || [];

/** Het formulier en alles wat er via `bevat` in zit: id's in volgorde, en per kind zijn lijn. */
function onderdelen(elements, formulierId) {
  const lijnen = new Map(); // kind-id → bevat-element
  const perOuder = new Map();
  for (const e of Object.values(elements)) {
    if (e?.elementType !== "bevat" || !elements[e.source] || !elements[e.target] || lijnen.has(e.target)) continue;
    lijnen.set(e.target, e);
    perOuder.set(e.source, [...(perOuder.get(e.source) || []), e]);
  }
  const ids = [];
  const loop = (id) => {
    if (ids.includes(id)) return;
    ids.push(id);
    const kinderen = (perOuder.get(id) || []).slice().sort((a, b) => (Number(a.data?.volgorde) || 0) - (Number(b.data?.volgorde) || 0));
    for (const l of kinderen) loop(l.target);
  };
  loop(formulierId);
  return { ids, lijnen };
}

/** Waaraan een container zonder id te herkennen is. */
function kenmerk(type, spec) {
  if (spec.key) return `key:${norm(spec.key)}`;
  if (type === "lijst") return `bron:${norm(spec.bron)}|${norm(spec.label)}`;
  if (type === "conditioneel") return `als:${norm(spec.conditie ? JSON.stringify(sorteer(spec.conditie)) : spec.als)}`;
  if (type === "invoegen") return `form:${norm(spec.formulier)}`;
  if (type === "tekst") return `tekst:${norm(spec.tekst)}`;
  if (type === "rij") return "rij";
  return `label:${norm(spec.label)}`;
}

/**
 * De layout van een formulier met een `id` op elk onderdeel (veld: zijn uuid, als hij die heeft).
 * @param {Record<string, any>} elements
 * @param {string} formulierId
 */
export function leesFormulier(elements, formulierId) {
  const { ids } = onderdelen(elements, formulierId);
  // Per container de eigen layout via de adapter, en dan de id's erbij: de adapter kent geen id's.
  const deel = Object.fromEntries(Object.entries(elements).filter(([id, e]) => ids.includes(id) || (e?.elementType === "bevat" && ids.includes(e.source))));
  const { layout } = formulierModelNaarLayout({ elements: deel });
  if (!layout) return null;
  const { lijnen } = onderdelen(deel, formulierId);
  const metId = (knoop, id) => {
    const velden = veldenVan(elements[id]).map((v, i) => ({ volgorde: getal(v.data?.volgorde, 1e6 + i), id: v.data?.uuid || null }));
    const subs = [...lijnen.entries()].filter(([, l]) => l.source === id).map(([kind, l], i) => ({ volgorde: getal(l.data?.volgorde, 2e6 + i), id: kind, sub: true }));
    const reeks = [...velden, ...subs].sort((a, b) => a.volgorde - b.volgorde).filter((x) => !x.sub || CONTAINER_TYPES.has(elements[x.id]?.elementType));
    const sleutel = knoop.type === "conditioneel" ? "dan" : "elementen";
    const kinderen = (knoop[sleutel] || []).map((k, i) => (reeks[i]?.sub ? metId(k, reeks[i].id) : { ...(reeks[i]?.id ? { id: reeks[i].id } : {}), ...k }));
    return { id, ...knoop, ...(MET_KINDEREN.has(knoop.type) ? { [sleutel]: kinderen } : {}) };
  };
  return metId(layout, formulierId);
}
function getal(w, anders) {
  const n = Number(w); // zoals volgordeVan in de adapter: de volgorde moet gelijk zijn
  return Number.isFinite(n) ? n : anders;
}

/**
 * Bij een onbekend veldpad: welke paden het wel kunnen zijn. Het middelste deel is het meervoud van het
 * gegevenselement en niet de rolnaam op het diagram, dus dat is van buiten niet te raden (17-12).
 */
function padHint(melding, paden) {
  const pad = /^Onbekend veldpad: (\S+)$/.exec(melding)?.[1];
  if (!pad || !paden) return "";
  const veld = pad.split(".").pop(), ent = pad.split(".")[0];
  const alle = [...paden].filter((p) => p.split(".").length > 2 || p.endsWith(`.${veld}`));
  const zelfde = alle.filter((p) => p.endsWith(`.${veld}`));
  const eigen = zelfde.filter((p) => p.startsWith(`${ent}.`));
  const kies = eigen.length ? eigen : zelfde.length ? zelfde : alle.filter((p) => p.startsWith(`${ent}.`));
  return kies.length ? `. Wel in het model: ${kies.slice(0, 8).join(", ")}${kies.length > 8 ? ", …" : ""}` : "";
}

/**
 * @param {{elements: Record<string, any>, diagrams?: Record<string, any>, formulierId: string, layout: any,
 *   stam?: string, bekendePaden?: Set<string>|null}} p
 *   `stam`: id van het stamproject (een branch: zijn MAIN); `bekendePaden`: de veldpaden van het
 *   canonieke model, null als er geen model is
 * @returns {{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>, fouten: string[],
 *   waarschuwingen: string[], opmerkingen: string[], elements: Record<string, any>,
 *   onderdelen: {id: string, type: string, naam: string, diepte: number, adres?: string, key?: string, status: "nieuw"|"gewijzigd"|"ongewijzigd"}[],
 *   weg: {id: string, type: string, naam: string}[]}}
 */
export function vulFormulier({ elements, diagrams = {}, formulierId, layout, stam = "", bekendePaden = null }) {
  const form = elements?.[formulierId];
  if (!form || form.elementType !== "formulier") throw new Error(`"${formulierId}" is geen formulier`);
  const fouten = [], waarschuwingen = [], opmerkingen = [];
  const wortel = { type: "formulier", ...(layout && typeof layout === "object" && !Array.isArray(layout) ? layout : {}) };
  const leeg = () => ({ zet: {}, wis: [], diagrammen: {}, fouten, waarschuwingen, opmerkingen, elements, onderdelen: [], weg: [] });

  // 1. De vorm: typen, plek van de kinderen, onbekende eigenschappen.
  const wie = (el, pad) => `${pad}${el?.label || el?.key || el?.veld || el?.bronPad ? ` ("${el.label || el.key || el.veld || el.bronPad}")` : ""}`;
  const toets = (el, pad, ouder) => {
    if (!el || typeof el !== "object" || Array.isArray(el)) { fouten.push(`${pad} is geen onderdeel`); return; }
    if (el.type === "formulier" ? ouder : el.type !== "veld" && !CONTAINER_TYPES.has(el.type)) {
      fouten.push(`${wie(el, pad)}: onbekend type "${el.type ?? ""}"; kies uit veld, stap, groep, rij, lijst, conditioneel, invoegen, tekst, knop`);
      return;
    }
    const mag = new Set(["id", ...(BEKEND[el.type] || [])]);
    const vreemd = Object.keys(el).filter((k) => !mag.has(k) && !BEKEND_IN_OVERIG.has(k) && !(el.type === "formulier" && (k === "code" || k === "doeltype")));
    if (vreemd.length) waarschuwingen.push(`${wie(el, pad)}: ${vreemd.join(", ")} kent ${el.type} niet; gaat ongewijzigd mee en heeft in Omnium geen betekenis`);
    const eigen = el.type === "conditioneel" ? "dan" : "elementen";
    if (el.type === "conditioneel" && el.elementen) fouten.push(`${wie(el, pad)}: de inhoud van een conditioneel staat in \`dan\`, niet in \`elementen\``);
    if (el.type === "conditioneel" && !el.als && !tekst(el.conditie?.veld)) fouten.push(`${wie(el, pad)}: conditioneel zonder conditie ({veld, op, waarde?})`);
    if (el.type === "lijst" && !tekst(el.bron)) fouten.push(`${wie(el, pad)}: lijst zonder bron`);
    if (!MET_KINDEREN.has(el.type)) return;
    if (el[eigen] !== undefined && !Array.isArray(el[eigen])) { fouten.push(`${wie(el, pad)}: \`${eigen}\` is geen lijst`); return; }
    (el[eigen] || []).forEach((k, i) => toets(k, `${pad === "formulier" ? "" : `${pad} › `}${k?.type || "onderdeel"} ${i + 1}`, el));
  };
  if (!layout || !Array.isArray(layout.elementen)) {
    fouten.push("Geef `layout: {elementen: [...]}` met het hele formulier");
    return leeg();
  }
  toets(wortel, "formulier", null);
  if (fouten.length) return leeg();

  // 2. Wat er al staat, en de id's die de opdracht noemt.
  const { ids: oudeIds, lijnen } = onderdelen(elements, formulierId);
  const oudeVelden = oudeIds.flatMap((cid) => veldenVan(elements[cid]).map((v) => ({ v, cid })));
  const alles = [];
  const verzamel = (el) => { alles.push(el); for (const k of kinderenVan(el)) verzamel(k); };
  verzamel(wortel);
  if (wortel.id && wortel.id !== formulierId) fouten.push(`De layout hoort bij formulier "${wortel.id}", niet bij "${formulierId}"`);
  const genoemd = new Map();
  for (const el of alles.slice(1)) {
    if (!el.id) continue;
    if (genoemd.has(el.id)) { fouten.push(`Id ${el.id} staat twee keer in de layout`); continue; }
    genoemd.set(el.id, el);
    if (el.type === "veld") {
      if (!oudeVelden.some((x) => x.v.data?.uuid === el.id)) fouten.push(`Er is geen veld met id ${el.id} in dit formulier (laat id weg voor een nieuw veld)`);
    } else if (!oudeIds.includes(el.id)) fouten.push(`Er is geen onderdeel met id ${el.id} in dit formulier (laat id weg voor een nieuw onderdeel)`);
    else if (elements[el.id].elementType !== el.type) fouten.push(`${el.id} is een ${elements[el.id].elementType}, geen ${el.type}`);
  }
  if (fouten.length) return leeg();

  // 3. Keys: elk veld heeft er een. Zonder key: die van het bestaande veld, anders uit pad of label.
  const geclaimd = new Set([...genoemd.keys()]);
  const veldBij = new Map(); // spec → bestaand {v, cid}
  for (const el of alles) if (el.type === "veld" && el.id) veldBij.set(el, oudeVelden.find((x) => x.v.data?.uuid === el.id));
  const vrij = (x) => !(x.v.data?.uuid && geclaimd.has(x.v.data.uuid)) && ![...veldBij.values()].includes(x);
  const adresVan = (d) => adresVanVeld({ bron: d?.bron, bronPad: d?.bronPad, veld: d?.veld });
  for (const el of alles) if (el.type === "veld" && !el.id && el.key) { const x = oudeVelden.find((o) => vrij(o) && o.v.data?.key === el.key); if (x) veldBij.set(el, x); }
  for (const el of alles) {
    if (el.type !== "veld" || veldBij.has(el) || !adresVanVeld(el)) continue;
    const x = oudeVelden.find((o) => vrij(o) && adresVan(o.v.data) === adresVanVeld(el) && (!el.key || !o.v.data?.key));
    if (x) veldBij.set(el, x);
  }
  const keys = new Set(alles.map((el) => tekst(el.key)).filter(Boolean));
  const veldSpec = new Map(); // spec → spec zonder id, met key
  for (const el of alles) {
    if (el.type !== "veld") continue;
    const { id: _id, ...spec } = el;
    if (!tekst(spec.key)) {
      const oud = veldBij.get(el)?.v.data?.key;
      if (oud) spec.key = oud;
      else {
        const basis = alsKey(tekst(spec.bronPad || spec.veld).split(/[/.]/).filter(Boolean).pop() || spec.label) || "veld";
        let key = basis;
        for (let n = 2; keys.has(key); n++) key = `${basis}${n}`;
        spec.key = key;
        opmerkingen.push(`Veld "${spec.label || adresVanVeld(spec)}" kreeg de key ${key}`);
      }
      keys.add(spec.key);
    }
    if (!tekst(spec.label) && !spec.verborgen && spec.vasteWaarde === undefined) waarschuwingen.push(`Veld ${spec.key} heeft geen label`);
    veldSpec.set(el, spec);
  }

  // 4. De toets van de formuliereditor (bron, pad, afleiding, vorm, stappen, veldpad in het model),
  //    en of condities en {{…}} naar iets wijzen wat in dit formulier staat.
  for (const m of valideer(wortel, bekendePaden)) (m.niveau === "fout" ? fouten : waarschuwingen).push(m.tekst + padHint(m.tekst, bekendePaden));
  const adressen = new Set();
  const verzamelAdres = (el, bron) => {
    if (el.type === "veld") { adressen.add(adresVanVeld(el)); if (bron && el.veld) adressen.add(`${bron}.${el.veld}`); }
    const binnen = el.type === "lijst" ? el.bron || bron : bron;
    for (const k of kinderenVan(el)) verzamelAdres(k, binnen);
  };
  verzamelAdres(wortel, null);
  for (const el of alles) {
    const naar = el.type === "conditioneel" ? [tekst(el.conditie?.veld || el.als)] : el.type === "tekst" ? plaatshouders(el.tekst).filter(isAdresPlaatshouder) : [];
    for (const a of naar) if (a && !adressen.has(a)) waarschuwingen.push(`${el.type === "tekst" ? "Een tekstblok" : "Een conditie"} wijst naar ${a}; geen veld in dit formulier heeft dat adres`);
  }
  if (fouten.length) return leeg();

  // 5. Opbouwen.
  const ns = uuidV5(OMNIUM_UUID_NAAMRUIMTE, `project:${stam}`);
  const uuids = new Set(oudeVelden.map((x) => x.v.data?.uuid).filter(Boolean));
  const nieuweUuid = (key) => {
    for (let n = 1; ; n++) {
      const u = uuidV5(ns, `formulier:${formulierId}/veld:${key}${n > 1 ? `#${n}` : ""}`);
      if (!uuids.has(u)) { uuids.add(u); return u; }
    }
  };
  const gebruikt = new Set([formulierId]);
  const uit = { ...elements };
  const zet = {};
  const lijst = [];
  const veldIds = new Set();
  const zetAls = (el) => {
    uit[el.id] = el;
    if (!gelijk(elements[el.id], el)) zet[el.id] = el;
    return !elements[el.id] ? "nieuw" : zet[el.id] ? "gewijzigd" : "ongewijzigd";
  };
  const bestaandVoor = (el, ouderId) => {
    if (el.id) return el.id;
    const k = kenmerk(el.type, el);
    const past = oudeIds.filter((id) => !gebruikt.has(id) && !geclaimd.has(id) && elements[id].elementType === el.type && kenmerk(el.type, oudeSpec(id)) === k);
    return past.find((id) => lijnen.get(id)?.source === ouderId) || (k === "rij" ? null : past[0]) || null;
  };
  const oudeSpecs = new Map();
  const oudeSpec = (id) => {
    if (!oudeSpecs.has(id)) {
      const { layout: l } = formulierModelNaarLayout({ elements: { w: { id: "w", elementType: "formulier", data: {} }, [id]: elements[id], l: { id: "l", elementType: "bevat", source: "w", target: id } } });
      oudeSpecs.set(id, l?.elementen?.[0] || {});
    }
    return oudeSpecs.get(id);
  };
  const vrijId = (el, ouderId) => {
    const naam = alsSlug(el.key || el.label || el.bron || el.formulier || el.conditie?.veld || el.als || el.tekst) || korteHash(`${ouderId}|${JSON.stringify(sorteer(el))}`);
    const basis = `${formulierId}_${el.type}_${naam}`;
    let id = basis;
    for (let n = 2; uit[id] || gebruikt.has(id); n++) id = `${basis}_${n}`;
    return id;
  };

  const bouw = (el, ouderId, volgorde, diepte) => {
    const isWortel = !ouderId;
    const id = isWortel ? formulierId : bestaandVoor(el, ouderId) || vrijId(el, ouderId);
    gebruikt.add(id);
    const oud = elements[id];
    const { id: _id, ...spec } = el;
    const { code, doeltype } = isWortel ? spec : {};
    if (isWortel) { delete spec.code; delete spec.doeltype; }
    const plek = lijst.push(null) - 1;
    const regels = [];
    const subs = [];
    kinderenVan(el).forEach((kind, i) => {
      if (kind.type !== "veld") { subs.push([kind, i]); return; }
      const vs = veldSpec.get(kind);
      const bij = veldBij.get(kind)?.v;
      const uuid = bij?.data?.uuid || nieuweUuid(vs.key);
      veldIds.add(uuid);
      const veld = naarCompVeld(vs, i);
      const nieuw = { ...(bij || {}), ...veld, data: { ...veld.data, uuid } };
      const zonder = ({ volgorde: _v, uuid: _u, ...rest }) => rest;
      const verplaatst = bij && veldBij.get(kind).cid !== id;
      const status = !bij ? "nieuw" : gelijk({ n: bij.naam, d: zonder(bij.data || {}) }, { n: nieuw.naam, d: zonder(nieuw.data) }) && !verplaatst ? "ongewijzigd" : "gewijzigd";
      regels.push({ veld: nieuw, info: { id: uuid, type: "veld", naam: nieuw.naam, diepte: diepte + 1, adres: adresVanVeld(vs), key: vs.key, status } });
    });
    // De eigenschappen uit de layout, plus wat het profiel heeft en de layout niet kent (kleur; op
    // het formulier ook code, doeltype, status, versie).
    const over = oud?.data || {};
    const blijft = Object.fromEntries((isWortel ? ["code", "doeltype", "status", "isStandaard", "definitieVersie", "beschrijving", ...BLIJFT] : BLIJFT).filter((k) => over[k] !== undefined).map((k) => [k, over[k]]));
    const data = { ...blijft, ...containerData(spec, isWortel ? { ...(code ? { code } : {}), ...(doeltype ? { doeltype } : {}) } : null), ...overigData(isWortel ? { ...spec, type: "formulier" } : spec) };
    const velden = regels.map((r) => r.veld);
    const comps = oud?.compartimenten?.some((c) => c.compartmentType === "velden")
      ? oud.compartimenten.map((c) => (c.compartmentType === "velden" ? { ...c, velden } : c))
      : [...(oud?.compartimenten || []), ...(velden.length || MET_KINDEREN.has(el.type) ? [{ compartmentType: "velden", velden }] : [])];
    const element = { ...(oud || {}), id, naam: isWortel ? oud.naam : containerNaam(spec, null), elementType: el.type, compartimenten: comps, data };
    // Status van de container zelf: zonder zijn velden, die staan er apart onder.
    zetAls(element);
    const kaal = (e) => e && { naam: e.naam, data: e.data };
    let status = !oud ? "nieuw" : gelijk(kaal(oud), kaal(element)) ? "ongewijzigd" : "gewijzigd";
    if (!isWortel) {
      const lijn = lijnen.get(id);
      if (lijn && lijn.source !== ouderId) status = "gewijzigd";
      const lijnId = lijn?.id || `${id}_in`;
      zetAls({ ...(lijn || { naam: "", compartimenten: [] }), id: lijnId, elementType: "bevat", source: ouderId, target: id, data: { ...(lijn?.data || {}), volgorde: String(volgorde) } });
    }
    lijst[plek] = { id, type: el.type, naam: element.naam, diepte, status };
    // In de volgorde van het formulier: velden en onderdelen door elkaar.
    const veldInfo = new Map(regels.map((r) => [r.veld, r.info]));
    let r = 0;
    kinderenVan(el).forEach((kind, i) => {
      if (kind.type === "veld") lijst.push(/** @type {any} */ (veldInfo.get(velden[r++])));
      else bouw(kind, id, i, diepte + 1);
    });
    return id;
  };
  bouw(wortel, null, 0, 0);

  // 6. Wat niet meer in de layout staat.
  const weg = [];
  const wis = [];
  for (const id of oudeIds) {
    if (gebruikt.has(id)) continue;
    weg.push({ id, type: elements[id].elementType, naam: elements[id].naam || "" });
    wis.push(id);
  }
  // Lijnen van en naar wat weggaat; een lijn die nu ergens anders heen gaat, blijft (stand van na het bouwen).
  for (const e of Object.values(uit)) if (e?.source && (wis.includes(e.source) || wis.includes(e.target))) wis.push(e.id);
  for (const id of wis) { delete uit[id]; delete zet[id]; }
  for (const { v } of oudeVelden) if (v.data?.uuid ? !veldIds.has(v.data.uuid) : ![...veldBij.values()].some((x) => x?.v === v)) weg.push({ id: v.data?.uuid || v.naam, type: "veld", naam: v.naam });

  // 7. Het diagram: nieuwe onderdelen erop, weggehaalde eraf; wat er staat blijft staan.
  const diagrammen = {};
  for (const d of Object.values(diagrams)) {
    const nodes = d?.nodes || [];
    if (!nodes.some((n) => n.elementId === formulierId)) continue;
    const over = nodes.filter((n) => !wis.includes(n.elementId));
    const op = new Set(over.map((n) => n.elementId));
    const erbij = lijst.filter((x) => x.type !== "veld" && !op.has(x.id));
    if (!erbij.length && over.length === nodes.length) continue;
    const wortelPlek = over.find((n) => n.elementId === formulierId).position || { x: 40, y: 40 };
    const leegDiagram = over.length === 1;
    const plekken = opstelling(lijst, uit, formulierId);
    const rechts = Math.max(...over.map((n) => (n.position?.x || 0) + (n.size?.width || 240)));
    const links = Math.min(...erbij.map((x) => plekken[x.id].x));
    diagrammen[d.id] = {
      ...d,
      nodes: [...over, ...erbij.map((x) => ({
        elementId: x.id,
        // Alleen het formulier op het diagram: de hele boom eronder. Anders naast wat er staat.
        position: leegDiagram
          ? { x: wortelPlek.x + plekken[x.id].x - plekken[formulierId].x, y: wortelPlek.y + plekken[x.id].y }
          : { x: rechts + 60 + plekken[x.id].x - links, y: wortelPlek.y + plekken[x.id].y },
      }))],
    };
  }
  if (!Object.values(diagrams).some((d) => (d?.nodes || []).some((n) => n.elementId === formulierId))) waarschuwingen.push("Het formulier staat op geen diagram; de onderdelen zijn alleen in de boom te zien");
  return { zet, wis: [...new Set(wis)], diagrammen, fouten, waarschuwingen: [...new Set(waarschuwingen)], opmerkingen, elements: uit, onderdelen: lijst, weg };
}

/** Eenvoudige boom: ouder boven het midden van zijn kinderen, per diepte een rij. */
function opstelling(lijst, elements, wortelId) {
  const BREED = 300, RUIMTE = 60;
  const vakken = lijst.filter((x) => x.type !== "veld");
  const hoogPer = {};
  for (const v of vakken) hoogPer[v.diepte] = Math.max(hoogPer[v.diepte] || 0, 70 + 20 * veldenVan(elements[v.id]).length);
  const yVan = (diepte) => { let y = 0; for (let d = 0; d < diepte; d++) y += (hoogPer[d] || 0) + RUIMTE; return y; };
  const uit = {};
  let volgende = 0;
  const plaats = (i) => {
    const v = vakken[i];
    const xs = [];
    for (let j = i + 1; j < vakken.length && vakken[j].diepte > v.diepte; j++) if (vakken[j].diepte === v.diepte + 1) xs.push(plaats(j));
    const x = xs.length ? (xs[0] + xs[xs.length - 1]) / 2 : (volgende += BREED) - BREED;
    uit[v.id] = { x: Math.round(x), y: yVan(v.diepte) };
    return x;
  };
  plaats(vakken.findIndex((v) => v.id === wortelId));
  return uit;
}

/** De uitkomst als boom met id's. */
export function formulierTekst(onderdelen) {
  const teken = { nieuw: "+", gewijzigd: "~", ongewijzigd: " " };
  return onderdelen
    .map((x) => `${teken[x.status]} ${"  ".repeat(x.diepte)}${x.type} "${x.naam}"${x.type === "veld" ? ` key ${x.key}${x.adres ? ` ← ${x.adres}` : ""}` : ""} [${x.id}]`)
    .join("\n");
}
