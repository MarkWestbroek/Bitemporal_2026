// @ts-check
/**
 * bibliotheek/definitie — de onderdeeldefinitie (M1): wat een NE555 ís, los van waar hij op een
 * schema staat. Overdracht M2-ELECTRONICA → ONDERDEELBIEB, 10-12-2026
 * (`docs/plans/2026-12-10 Schakeling — overdracht bibliotheek van onderdeeldefinities.md`).
 *
 * Besluiten van Mark (09/10-12): een chip is geen elementtype per soort; een NE555 is een
 * M1-element van het elementtype `onderdeeldefinitie`, en een geplaatst onderdeel verwijst ernaar
 * en krijgt daaruit zijn pootjes en symbool. Definitie en gebruik zijn allebei model.
 *
 * Vorm van een definitie (een gewoon kernmodel-element):
 *
 *   { id, naam: "NE555", elementType: "onderdeeldefinitie",
 *     data: { onderdeeltype: "ic", omschrijving, datasheet, gedragDiagramId, versie: 2,
 *             bibliotheek: "Timer:NE555P",   // herkomst uit KiCad (lib_id), anders leeg
 *             kicadSymbool: "(symbol …)",     // het symbool letterlijk uit de bibliotheek (rondreis)
 *             symbool: {vormen, pennen} },    // eigen tekening (uit KiCad), anders afgeleid
 *     compartimenten: [{ compartmentType: "pootjes", velden: [
 *       { naam: "TRIG", fieldType: "pootje",
 *         data: { uuid, nummer: "2", soort: "ingang", functie: "trigger", kant: "links", plek: 2 } },
 *     ] }] }
 *
 * Het aantal pootjes volgt uit de lijst en wordt niet apart bewaard. Elk pootje-veld heeft een
 * eigen uuid: een geplaatst pootje onthoudt die (`data.definitieVeld`), zodat zijn draad blijft
 * hangen als het nummer of de naam in de definitie later verandert.
 *
 * Puur: geen store, geen React. Het elementtype zelf (in descriptor.js) haakt hier later op in.
 */
import { icSymbool } from "../voorbeelden/symbolen.js";

/** Elementtype-id van een definitie. */
export const DEFINITIE_TYPE = "onderdeeldefinitie";
/** Compartiment en veldtype van de pootjes in een definitie. */
export const POOTJES_COMPARTIMENT = "pootjes";
export const POOTJE_VELDTYPE = "pootje";
/** De kanten van het afgeleide symbool. */
export const KANTEN = ["links", "rechts", "boven", "onder"];

/**
 * Het id van de definitie waar een verwijzing naar wijst: de waarde van een element-verwijzing
 * (`{profielId, elementId}`) of een kaal id.
 * @param {any} waarde
 * @returns {string|null}
 */
/** Het profiel waarin de definities wonen (de verwijzing `data.definitie` noemt het). */
export const PROFIEL_ID = "schakeling05";

/**
 * Wat er komt als je een definitie uit de boom op een schakeling zet (M3-hook `neerzettenAls`):
 * een onderdeel van de soort uit `onderdeeltype` (anders "onderdeel") dat naar de definitie
 * verwijst, met de naam van de definitie als waarde (NE555) en zijn lib_id en footprint. De hook
 * `naPlaatsen` geeft het daarna symbool, pootjes en de volgende vrije naam (U3).
 * @param {any} def - de onderdeeldefinitie
 * @param {{soorten: Set<string>|string[]}} opties - de elementtypen die een onderdeel zijn
 * @returns {{elementType: string, data: object} | null}
 */
export function onderdeelVoorDefinitie(def, { soorten }) {
  if (def?.elementType !== DEFINITIE_TYPE) return null;
  const set = soorten instanceof Set ? soorten : new Set(soorten || []);
  const d = def.data || {};
  const elementType = set.has(d.onderdeeltype) ? d.onderdeeltype : "onderdeel";
  const data = { definitie: { profielId: PROFIEL_ID, elementId: def.id } };
  if (def.naam) data.waarde = def.naam;
  if (d.bibliotheek) data.bibliotheek = d.bibliotheek;
  if (d.footprint) data.footprint = d.footprint;
  if (d.datasheet) data.datasheet = d.datasheet;
  return { elementType, data };
}

export function definitieId(waarde) {
  if (!waarde) return null;
  if (typeof waarde === "string") return waarde;
  return typeof waarde.elementId === "string" ? waarde.elementId : null;
}

/**
 * De definitie waar een geplaatst onderdeel naar verwijst (`data.definitie`), of null.
 * @param {any} onderdeel
 * @param {Record<string, any>} elements
 */
export function definitieVan(onderdeel, elements) {
  const id = definitieId(onderdeel?.data?.definitie);
  const d = id ? elements?.[id] : null;
  return d?.elementType === DEFINITIE_TYPE ? d : null;
}

/**
 * @typedef {{uuid: string|null, nummer: string, naam: string, soort: string, functie: string,
 *   kant: string|null, plek: number|null, verborgen: boolean, eenheid: number|null}} DefinitiePootje
 *   `verborgen`: een verborgen voedingspootje (KiCad), niet op de tekening; `eenheid`: het deel van
 *   een meerdelig onderdeel (stap 6), anders null
 */

/**
 * De pootjes van een definitie, in de volgorde van de lijst.
 * @param {any} definitie
 * @returns {DefinitiePootje[]}
 */
export function pootjesVan(definitie) {
  const c = (definitie?.compartimenten || []).find((x) => x?.compartmentType === POOTJES_COMPARTIMENT);
  return (c?.velden || []).map((v) => {
    const d = v?.data || {};
    const plek = Number(d.plek);
    return {
      uuid: d.uuid || null,
      nummer: String(d.nummer ?? "").trim(),
      naam: String(v?.naam ?? "").trim(),
      soort: d.soort || "passief",
      functie: d.functie || "",
      kant: KANTEN.includes(d.kant) ? d.kant : null,
      plek: Number.isFinite(plek) && plek >= 1 ? Math.round(plek) : null,
      verborgen: !!d.verborgen,
      eenheid: Number(d.eenheid) >= 1 ? Number(d.eenheid) : null,
    };
  });
}

/**
 * Geef elk pootje-veld zonder uuid er een. Eenmaal gezet blijft een uuid staan (ook als nummer of
 * naam verandert): daaraan hangen de geplaatste pootjes.
 * @param {any} definitie
 * @param {() => string} [maak]
 * @returns {any} dezelfde definitie als er niets ontbrak, anders een nieuwe
 */
export function metPootjeUuids(definitie, maak = () => globalThis.crypto.randomUUID()) {
  let nieuw = false;
  const compartimenten = (definitie?.compartimenten || []).map((c) => {
    if (c?.compartmentType !== POOTJES_COMPARTIMENT) return c;
    return {
      ...c,
      velden: (c.velden || []).map((v) => {
        if (v?.data?.uuid) return v;
        nieuw = true;
        return { ...v, data: { ...(v?.data || {}), uuid: maak() } };
      }),
    };
  });
  return nieuw ? { ...definitie, compartimenten } : definitie;
}

/**
 * Zet de pootjes op hun kant en plek. Een pootje met een kant en een plek staat daar (een gat
 * blijft open); een pootje met alleen een kant sluit achteraan op die kant aan. Pootjes zonder
 * kant krijgen de plek van een DIP-behuizing, zoals het standaard-IC van plaats.js: de eerste
 * helft links van boven naar beneden, de rest rechts van beneden naar boven.
 * @param {DefinitiePootje[]} pootjes
 * @returns {Record<string, (DefinitiePootje|null)[]>}
 */
export function indeling(pootjes) {
  /** @type {Record<string, (DefinitiePootje|null)[]>} */
  const kanten = { links: [], rechts: [], boven: [], onder: [] };
  const zet = (kant, p, plek) => {
    const lijst = kanten[kant];
    let i = plek ? plek - 1 : lijst.length;
    while (lijst[i]) i++; // twee pootjes op dezelfde plek: de tweede schuift door (de controle meldt het)
    while (lijst.length < i) lijst.push(null);
    lijst[i] = p;
  };
  for (const p of pootjes) if (p.kant && p.plek) zet(p.kant, p, p.plek);
  for (const p of pootjes) if (p.kant && !p.plek) zet(p.kant, p, null);
  const los = pootjes.filter((p) => !p.kant);
  if (los.length) {
    const helft = Math.ceil(los.length / 2);
    for (const p of los.slice(0, helft)) zet("links", p, null);
    const rechts = los.slice(helft).reverse();
    // Rechts van beneden naar boven: gelijk aantal rijen met links, het laatste pootje bovenaan.
    const begin = kanten.rechts.length;
    for (let i = 0; i < helft - rechts.length; i++) kanten.rechts.push(null);
    rechts.forEach((p, i) => (kanten.rechts[begin + (helft - rechts.length) + i] = p));
  }
  for (const k of KANTEN) while (kanten[k].length && !kanten[k][kanten[k].length - 1]) kanten[k].pop();
  return kanten;
}

/**
 * Het symbool van een definitie, in de vorm van `voorbeelden/symbolen.js` (`vormen`, `pennen` als
 * `[naam, nummer, x, y, dx, dy, lengte]`, rastereenheden, y omlaag). Een eigen tekening
 * (`data.symbool`, bv. uit KiCad) gaat voor; anders een doos met de pootjes op hun kant en plek,
 * zoals `icSymbool`.
 * @param {any} definitie
 * @returns {null|{type: string, vormen: any[], pennen: any[], toonNamen?: boolean, toonNummers?: boolean}}
 */
export function symboolVanDefinitie(definitie) {
  if (definitie?.elementType !== DEFINITIE_TYPE) return null;
  const type = definitie.data?.onderdeeltype || "ic";
  const eigen = definitie.data?.symbool;
  if (eigen?.pennen?.length) return { toonNamen: true, toonNummers: true, ...eigen, type };
  const pootjes = pootjesVan(definitie);
  if (!pootjes.length) return null;
  const k = indeling(pootjes);
  const pen = (p) => (p ? [p.naam || p.nummer, p.nummer] : null);
  const dip = pootjes.every((p) => !p.kant);
  return icSymbool(type, { links: k.links.map(pen), rechts: k.rechts.map(pen), boven: k.boven.map(pen), onder: k.onder.map(pen), nok: dip });
}

/**
 * Wat de export naar KiCad (`kicad/naarKicad.js`) nodig heeft van een geplaatst onderdeel met een
 * definitie: het symbool in de vorm van `symbolen.js`, en het `lib_id` als de definitie uit een
 * KiCad-bibliotheek komt (dan schrijft de export het echte symbool, `Timer:NE555P`, in plaats van
 * een eigen `Omnium:`-symbool), met de S-expressie van dat symbool zoals hij in de bibliotheek
 * stond (`kicadSymbool`): dan komt het echte symbool terug in `lib_symbols`, met De Morgan-stijlen,
 * pin-stijlen, eenheden en eigenschappen, en niet een nagetekende benadering (afspraak
 * M2-ELECTRONICA, 10-12).
 *
 * Later (meerdelige onderdelen, stap 6) leest deze functie ook `onderdeel.data.eenheid`; de
 * uitkomst krijgt daar dan een veld bij, de bestaande velden blijven.
 * @param {any} onderdeel
 * @param {Record<string, any>} elements
 * @returns {null|{symbool: NonNullable<ReturnType<typeof symboolVanDefinitie>>, libId: string|null,
 *   kicadSymbool: string|null, definitieId: string, versie: number}} null = geen (geldige)
 *   definitie: gebruik het standaardsymbool van de soort
 */
export function symboolVoorOnderdeel(onderdeel, elements) {
  const d = definitieVan(onderdeel, elements);
  const symbool = d ? symboolVanDefinitie(d) : null;
  if (!d || !symbool) return null;
  const libId = uitKicad(d.data?.bibliotheek) ? d.data.bibliotheek : null;
  return { symbool, libId, kicadSymbool: (libId && d.data?.kicadSymbool) || null, definitieId: d.id, versie: versieVan(d) };
}

/**
 * Komt dit lib_id uit een KiCad-bibliotheek? `Omnium:weerstand` niet: dat schrijft onze eigen
 * export voor een hier getekend onderdeel.
 * @param {any} libId
 */
export const uitKicad = (libId) => typeof libId === "string" && libId.includes(":") && !libId.startsWith("Omnium:");

/** De versie van een definitie; een nieuwe definitie is versie 1. */
export const versieVan = (definitie) => Math.max(1, Math.round(Number(definitie?.data?.versie) || 1));

/**
 * Wat een geplaatst onderdeel van de definitie overneemt: de pootjes (per uuid: nummer, naam,
 * soort, plek) en het symbool. Gelijk = er is niets bij te werken.
 * @param {any} definitie
 */
export function handtekening(definitie) {
  const pootjes = pootjesVan(definitie).map((p) => [p.uuid, p.nummer, p.naam, p.soort, p.kant, p.plek]);
  return JSON.stringify([definitie?.data?.onderdeeltype || "ic", pootjes, definitie?.data?.symbool || null]);
}

/**
 * Een korte stempel van de handtekening (FNV-1a, 32 bit, base36). Een geplaatst onderdeel bewaart
 * hem (`data.definitieStempel`): zo is te zien of het nog bij is, ook als de definitie in de Studio
 * is bewerkt zonder dat het versienummer ophoogde (er is geen hook op het wijzigen van een veld).
 * @param {any} definitie
 */
export function stempel(definitie) {
  const s = handtekening(definitie);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

/**
 * Verhoog de versie als wat een geplaatst onderdeel overneemt veranderd is (voorstel overdracht
 * §4: een eigen versienummer dat ophoogt bij een wijziging van de pootjes of het symbool). Een
 * andere omschrijving of datasheet verandert de versie niet.
 * @param {any} oud @param {any} nieuw
 * @returns {any} `nieuw`, zo nodig met `data.versie` + 1
 */
export function metVersie(oud, nieuw) {
  if (!oud || handtekening(oud) === handtekening(nieuw)) return nieuw;
  return { ...nieuw, data: { ...(nieuw.data || {}), versie: versieVan(oud) + 1 } };
}

/**
 * De pootjes die een onderdeel krijgt als het deze definitie kiest (stap 2): elementen van het
 * type `pootje` op de rand van het onderdeel. Het id volgt plaats.js (`<onderdeel>_p<nummer>`);
 * `definitieVeld` is de uuid van het veld in de definitie, de blijvende binding.
 * @param {any} definitie
 * @param {string} onderdeelId
 */
export function pootjesUitDefinitie(definitie, onderdeelId) {
  return pootjesVan(definitie).map((p) => ({
    id: `${onderdeelId}_p${p.nummer}`,
    naam: p.naam || p.nummer,
    elementType: "pootje",
    compartimenten: [],
    data: { randVan: onderdeelId, nummer: p.nummer, soort: p.soort, ...(p.uuid ? { definitieVeld: p.uuid } : {}) },
  }));
}

/**
 * Controle van een definitie (hook `valideer`): elk pootje een nummer, nummers uniek binnen de
 * definitie ("uniek in de reeks", overdracht §4: eerst een controle in het profiel), geen twee
 * pootjes op dezelfde plek, en bij een eigen tekening dezelfde nummers als de lijst.
 * @param {any} element
 * @returns {{niveau: "fout"|"waarschuwing", tekst: string}[]}
 */
export function controleerDefinitie(element) {
  if (element?.elementType !== DEFINITIE_TYPE) return [];
  /** @type {{niveau: "fout"|"waarschuwing", tekst: string}[]} */
  const uit = [];
  const pootjes = pootjesVan(element);
  if (!pootjes.length) uit.push({ niveau: "waarschuwing", tekst: "Deze definitie heeft nog geen pootjes." });
  const leeg = pootjes.filter((p) => !p.nummer);
  if (leeg.length) uit.push({ niveau: "fout", tekst: `${leeg.length === 1 ? "Een pootje heeft" : `${leeg.length} pootjes hebben`} geen nummer.` });
  const geteld = new Map();
  for (const p of pootjes) if (p.nummer) geteld.set(p.nummer, (geteld.get(p.nummer) || 0) + 1);
  const dubbel = [...geteld].filter(([, n]) => n > 1).map(([nr]) => nr);
  if (dubbel.length) uit.push({ niveau: "fout", tekst: `Nummer${dubbel.length > 1 ? "s" : ""} ${dubbel.join(", ")} ${dubbel.length > 1 ? "komen" : "komt"} meer dan eens voor; een nummer is uniek binnen de definitie.` });
  const plekken = new Map();
  for (const p of pootjes) {
    if (!p.kant || !p.plek) continue;
    const s = `${p.kant} ${p.plek}`;
    plekken.set(s, (plekken.get(s) || 0) + 1);
  }
  const opElkaar = [...plekken].filter(([, n]) => n > 1).map(([s]) => s);
  if (opElkaar.length) uit.push({ niveau: "waarschuwing", tekst: `Twee pootjes op dezelfde plek (${opElkaar.join(", ")}); de tweede schuift door.` });
  const eigen = element.data?.symbool;
  if (eigen?.pennen?.length) {
    const opSymbool = new Set(eigen.pennen.map((p) => String(p[1])));
    // Een verborgen pootje staat niet op de tekening; het hoort wel bij het onderdeel.
    const inLijst = new Set(pootjes.map((p) => p.nummer));
    const zonderPen = pootjes.filter((p) => p.nummer && !p.verborgen && !opSymbool.has(p.nummer)).map((p) => p.nummer);
    const zonderPootje = [...opSymbool].filter((n) => !inLijst.has(n));
    if (zonderPen.length) uit.push({ niveau: "waarschuwing", tekst: `Pootje ${zonderPen.join(", ")} staat niet op de tekening.` });
    if (zonderPootje.length) uit.push({ niveau: "waarschuwing", tekst: `De tekening heeft pootje ${zonderPootje.join(", ")}, de lijst niet.` });
  }
  return uit;
}
