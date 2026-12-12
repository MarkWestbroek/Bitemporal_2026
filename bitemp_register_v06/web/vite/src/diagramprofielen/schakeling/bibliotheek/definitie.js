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
 * @param {{soorten: Set<string>|string[], projectId?: string|null}} opties - de elementtypen die een
 *   onderdeel zijn; het project waar de definitie in staat als dat een gebruikt project is
 * @returns {{elementType: string, data: object} | null}
 */
export function onderdeelVoorDefinitie(def, { soorten, projectId = null }) {
  if (def?.elementType !== DEFINITIE_TYPE) return null;
  const set = soorten instanceof Set ? soorten : new Set(soorten || []);
  const d = def.data || {};
  const elementType = set.has(d.onderdeeltype) ? d.onderdeeltype : "onderdeel";
  // Uit een gebruikt project (plan Gebruikte projecten, fase 3): de verwijzing noemt het project.
  const data = { definitie: { ...(projectId ? { projectId } : {}), profielId: PROFIEL_ID, elementId: def.id } };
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
 * De verwijzing `data.definitie` als `{projectId, profielId, elementId}` (de vorm van
 * diagramcore/model/projectVerwijzing.js); een kaal id is een definitie in het eigen project.
 * @param {any} waarde
 * @returns {{projectId: string|null, profielId: string, elementId: string}|null}
 */
export function definitieRef(waarde) {
  const elementId = definitieId(waarde);
  if (!elementId) return null;
  const obj = typeof waarde === "object" ? waarde : {};
  return { projectId: obj.projectId || null, profielId: obj.profielId || PROFIEL_ID, elementId };
}

/**
 * De verwijzing naar de definitie van een geplaatst onderdeel, via zijn behuizing als het een deel
 * is (U1A → U1), of null. `projectId` is gezet als de definitie uit een gebruikt project komt.
 * @param {any} onderdeel
 * @param {Record<string, any>} [elements]
 */
export function definitieRefVan(onderdeel, elements) {
  const behuizing = onderdeel?.data?.behuizing ? elements?.[onderdeel.data.behuizing] : null;
  if (behuizing && behuizing !== onderdeel) return definitieRefVan(behuizing, elements);
  return definitieRef(onderdeel?.data?.definitie);
}

/**
 * Hoe een definitie in een **ander project** gevonden wordt (`(ref) => element | null`). De
 * Studio meldt hier `elementVan` uit studio/projectContext.js aan (schakelingActivity.jsx); het
 * profiel zelf kent alleen het model dat het meekrijgt. Zonder bron (MCP, tests) is een definitie
 * uit een ander project niet te vinden.
 * @type {null|((ref: {projectId: string|null, profielId: string, elementId: string}) => any)}
 */
let definitieBron = null;
/** @param {null|((ref: any) => any)} fn */
export function zetDefinitieBron(fn) {
  definitieBron = typeof fn === "function" ? fn : null;
}

/**
 * De definitie waar een geplaatst onderdeel naar verwijst (`data.definitie`), of null. Met een
 * project in de verwijzing via de definitiebron (een gebruikt project, alleen-lezen); anders in
 * het meegegeven model.
 * @param {any} onderdeel
 * @param {Record<string, any>} elements
 */
export function definitieVan(onderdeel, elements) {
  // Een deel van een meerdelig onderdeel (U1A) heeft geen eigen verwijzing: die loopt via zijn
  // behuizing (U1, `data.behuizing`; afspraak M2-ELECTRONICA 11-12).
  const behuizing = onderdeel?.data?.behuizing ? elements?.[onderdeel.data.behuizing] : null;
  if (behuizing && behuizing !== onderdeel) return definitieVan(behuizing, elements);
  const ref = definitieRef(onderdeel?.data?.definitie);
  if (!ref) return null;
  const d = ref.projectId ? (definitieBron ? definitieBron(ref) : null) : elements?.[ref.elementId];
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
      // 0 = gedeeld (KiCad-eenheid 0): het pootje staat op elk deel; null = geen meerdelig onderdeel.
      eenheid: d.eenheid !== undefined && d.eenheid !== null && d.eenheid !== "" && Number(d.eenheid) >= 0 ? Number(d.eenheid) : null,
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
export function symboolVanDefinitie(definitie, eenheid = null, stijl = null) {
  if (definitie?.elementType !== DEFINITIE_TYPE) return null;
  const type = definitie.data?.onderdeeltype || "ic";
  // Een andere vorm (De Morgan, IEEE; 11-12): dezelfde pootjes, een andere tekening.
  const vorm = stijl ? vormenMap(definitie, eenheid)?.[stijl] : null;
  if (vorm?.symbool?.pennen?.length) return { toonNamen: true, toonNummers: true, ...vorm.symbool, type };
  // Een deel van een meerdelig onderdeel (stap 6): zijn eigen tekening uit `data.delen`, anders een
  // doos met de pootjes van dat deel (en de gedeelde).
  if (eenheid != null && isMeerdelig(definitie)) {
    const deel = (definitie.data?.delen || []).find((x) => Number(x?.eenheid) === Number(eenheid));
    if (deel?.symbool?.pennen?.length) return { toonNamen: true, toonNummers: true, ...deel.symbool, type };
  }
  const eigen = definitie.data?.symbool;
  if (eigen?.pennen?.length && (eenheid == null || !isMeerdelig(definitie))) return { toonNamen: true, toonNummers: true, ...eigen, type };
  const pootjes = eenheid != null && isMeerdelig(definitie) ? pootjesVanDeel(definitie, eenheid) : pootjesVan(definitie);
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
  const eenheid = d && isMeerdelig(d) ? Number(onderdeel?.data?.eenheid) || 1 : null;
  const stijl = d ? stijlVan(onderdeel, d, elements) : null;
  const symbool = d ? symboolVanDefinitie(d, eenheid, stijl) : null;
  if (!d || !symbool) return null;
  // Een vorm met een eigen KiCad-symbool (IEEE): dat lib_id en die tekst, en de eenheid daarin.
  const vorm = stijl ? vormenMap(d, eenheid)?.[stijl] : null;
  if (vorm?.bibliotheek && uitKicad(vorm.bibliotheek)) {
    return { symbool, libId: vorm.bibliotheek, kicadSymbool: vorm.kicadSymbool || null, definitieId: d.id, versie: versieVan(d), eenheid: vorm.eenheid ?? eenheid, stijl };
  }
  const libId = uitKicad(d.data?.bibliotheek) ? d.data.bibliotheek : null;
  // `eenheid` (stap 6): het deel (1 = A), of null bij een onderdeel uit één deel. `stijl` (11-12):
  // de vorm ("demorgan" → body_style 2), of null voor de standaardvorm.
  return { symbool, libId, kicadSymbool: (libId && d.data?.kicadSymbool) || null, definitieId: d.id, versie: versieVan(d), eenheid, stijl };
}

/**
 * Bestaat deze definitie uit meer delen (een 74LS00: vier poorten en een voedingsdeel)? Ja als ze
 * meer dan één eenheid noemt (`data.eenheden`, `data.delen` of de eenheden van de pootjes).
 * @param {any} definitie
 */
export function isMeerdelig(definitie) {
  return eenhedenVan(definitie).length > 1;
}

/**
 * De eenheden (delen) van een definitie, oplopend: 1, 2, … (0, gedeeld, telt niet mee).
 * @param {any} definitie
 * @returns {number[]}
 */
export function eenhedenVan(definitie) {
  const set = new Set();
  const n = Number(definitie?.data?.eenheden);
  if (Number.isInteger(n) && n > 1) for (let i = 1; i <= n; i++) set.add(i);
  for (const x of definitie?.data?.delen || []) if (Number(x?.eenheid) >= 1) set.add(Number(x.eenheid));
  for (const p of pootjesVan(definitie)) if (p.eenheid >= 1) set.add(p.eenheid);
  return [...set].sort((a, b) => a - b);
}

/**
 * Het deel dat een geplaatst onderdeel is (zijn eenheid), of null als de definitie uit één deel
 * bestaat. Een deel zonder `data.eenheid` is deel 1.
 * @param {any} onderdeel @param {any} definitie
 */
export function eenheidVan(onderdeel, definitie) {
  return definitie && isMeerdelig(definitie) ? Number(onderdeel?.data?.eenheid) || 1 : null;
}

/** De vormen van een definitie (of van één deel ervan) naast de standaardvorm: `{naam: {symbool, …}}`. */
function vormenMap(definitie, eenheid) {
  if (eenheid != null && isMeerdelig(definitie)) return (definitie.data?.delen || []).find((x) => Number(x?.eenheid) === Number(eenheid))?.vormen || null;
  return definitie?.data?.vormen || null;
}

/** De standaardvorm heet zo; een geplaatst onderdeel zonder `data.stijl` staat in die vorm. */
export const STANDAARD_VORM = "standaard";

/**
 * De vormen waarin een (deel van een) onderdeel getekend kan worden: eerst de standaardvorm, dan
 * de andere (De Morgan, IEEE, …). Hetzelfde onderdeel, een andere weergave (Mark 11-12).
 * @param {any} definitie @param {number|null} [eenheid]
 * @returns {string[]}
 */
export function vormenVan(definitie, eenheid = null) {
  const extra = Object.keys(vormenMap(definitie, eenheid) || {}).filter((k) => vormenMap(definitie, eenheid)[k]?.symbool?.pennen?.length);
  return [STANDAARD_VORM, ...extra];
}

/** Vormen die voor de hele behuizing gelden: in KiCad hebben alle delen van één referentie hetzelfde lib_id. */
export const BEHUIZING_VORMEN = new Set(["ieee"]);

/**
 * De vorm van een geplaatst onderdeel (`data.stijl`), of null voor de standaardvorm. `2` (de
 * eerste afspraak) leest als "demorgan"; een vorm die de definitie niet (meer) kent telt als
 * standaard. Een deel volgt een vorm van zijn behuizing ("ieee", met een eigen lib_id: in KiCad
 * hebben alle delen hetzelfde, M2-ELECTRONICA 11-12); De Morgan is per deel.
 * @param {any} onderdeel @param {any} definitie @param {Record<string, any>} [elements]
 */
export function stijlVan(onderdeel, definitie, elements = null) {
  if (!definitie) return null;
  const eenheid = eenheidVan(onderdeel, definitie);
  const kan = vormenVan(definitie, eenheid);
  const behuizing = onderdeel?.data?.behuizing ? elements?.[onderdeel.data.behuizing] : null;
  const vanBehuizing = behuizing?.data?.stijl;
  if (vanBehuizing && BEHUIZING_VORMEN.has(vanBehuizing) && kan.includes(vanBehuizing)) return vanBehuizing;
  let s = onderdeel?.data?.stijl;
  if (s === 2 || s === "2") s = "demorgan";
  if (!s || s === STANDAARD_VORM || (behuizing && BEHUIZING_VORMEN.has(s))) return null;
  return kan.includes(s) ? String(s) : null;
}

/**
 * De definitie bij een lib_id, ook als dat lib_id van een andere vorm is (`74xx_IEEE:7400` is de
 * vorm "ieee" van `74xx:7400`): voor de import (M2-ELECTRONICA).
 * @param {string} libId @param {Record<string, any>} elements
 * @returns {null|{definitie: any, stijl: string|null}}
 */
export function definitieVoorLibId(libId, elements) {
  const defs = Object.values(elements || {}).filter((e) => e?.elementType === DEFINITIE_TYPE);
  const direct = defs.find((d) => d.data?.bibliotheek === libId);
  if (direct) return { definitie: direct, stijl: null };
  for (const d of defs) {
    const lijsten = [d.data?.vormen, ...(d.data?.delen || []).map((x) => x?.vormen)].filter(Boolean);
    for (const v of lijsten) for (const [naam, vorm] of Object.entries(v)) if (vorm?.bibliotheek === libId) return { definitie: d, stijl: naam };
  }
  return null;
}

/** De letter van een deel: 1 → A, 2 → B (zoals KiCad: U1A). */
export const deelLetter = (eenheid) => String.fromCharCode(64 + Math.max(1, Number(eenheid) || 1));

/**
 * De pootjes van één deel: die van zijn eenheid, en de gedeelde (eenheid 0) die op elk deel staan.
 * @param {any} definitie @param {number} eenheid
 */
export function pootjesVanDeel(definitie, eenheid) {
  return pootjesVan(definitie).filter((p) => p.eenheid === Number(eenheid) || p.eenheid === 0);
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
  // De eenheid (stap 6) en de tekeningen per deel tellen alleen mee als ze er zijn, net als de
  // binnenkant (1.13.0): zo houden bestaande definities hun stempel.
  const pootjes = pootjesVan(definitie).map((p) => [p.uuid, p.nummer, p.naam, p.soort, p.kant, p.plek, ...(p.eenheid != null ? [p.eenheid] : [])]);
  const binnen = definitie?.data?.gedragDiagramId;
  const delen = definitie?.data?.delen;
  const vormen = definitie?.data?.vormen;
  return JSON.stringify([definitie?.data?.onderdeeltype || "ic", pootjes, definitie?.data?.symbool || null, ...(binnen ? [binnen] : []), ...(delen?.length ? [delen] : []), ...(vormen && Object.keys(vormen).length ? [vormen] : [])]);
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
export function pootjesUitDefinitie(definitie, onderdeelId, eenheid = null) {
  // Een deel (stap 6) krijgt alleen de pootjes van zijn eenheid en de gedeelde.
  const lijst = eenheid != null && isMeerdelig(definitie) ? pootjesVanDeel(definitie, eenheid) : pootjesVan(definitie);
  return lijst.map((p) => ({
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
  // Elke vorm tekent dezelfde pootjes als de standaardvorm: het is hetzelfde onderdeel (11-12).
  const eenheden = isMeerdelig(element) ? eenhedenVan(element) : [null];
  for (const n of eenheden) {
    const standaard = symboolVanDefinitie(element, n);
    const basis = new Set((standaard?.pennen || []).map((p) => String(p[1])));
    for (const naam of vormenVan(element, n).slice(1)) {
      const nrs = new Set((symboolVanDefinitie(element, n, naam)?.pennen || []).map((p) => String(p[1])));
      const anders = [...basis].filter((x) => !nrs.has(x)).concat([...nrs].filter((x) => !basis.has(x)));
      if (anders.length) uit.push({ niveau: "fout", tekst: `De vorm "${naam}"${n != null ? ` van deel ${deelLetter(n)}` : ""} heeft andere pootjes dan de standaardvorm (${anders.join(", ")}); een vorm is hetzelfde onderdeel, anders getekend.` });
    }
  }
  return uit;
}
