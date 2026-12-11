// @ts-check
/**
 * bibliotheek/leesKicadSym — onderdeeldefinities uit KiCad: een symboolbibliotheek (`.kicad_sym`)
 * of de symbolen die een schema meedraagt (`lib_symbols` in een `.kicad_sch`). Stap 4 van de
 * overdracht bibliotheek van onderdeeldefinities (10-12-2026).
 *
 * Besluit Mark (10-12): de inhoud komt uit de KiCad-installatie van de gebruiker (of uit zijn eigen
 * schema's) en wordt ingelezen, niet met Omnium meegeleverd. De KiCad-bibliotheken vallen onder
 * CC BY-SA 4.0 met een uitzondering voor ontwerpen; een eigen selectie verspreiden zou onder de
 * volle licentie vallen. Deze lezer zet dus niets in de repo; hij leest wat de gebruiker heeft.
 *
 * Per symbool één definitie (zie definitie.js), met:
 *  - de pootjes (nummer, naam, soort in onze termen, kant en plek op het symbool, de eenheid bij
 *    een meerdelig symbool, en `verborgen` voor een verborgen voedingspootje);
 *  - `data.symbool`: de tekening, omgerekend naar onze maat (rastereenheden van 1,27 mm, y omlaag).
 *    Alleen bij een symbool met één eenheid; een meerdelig symbool krijgt de afgeleide doos tot
 *    de meerdelige onderdelen er zijn (stap 6);
 *  - `data.bibliotheek`: het lib_id (`Timer:NE555P`), de herkomst;
 *  - `data.kicadSymbool`: het symbool letterlijk, als S-expressie, met het lib_id als naam en een
 *    afgeleid symbool (`extends`) al samengevoegd, zoals KiCad het in `lib_symbols` zet. Daarmee
 *    schrijft de export (naarKicad.js) het echte symbool terug (afspraak M2-ELECTRONICA, 10-12);
 *  - datasheet, omschrijving, trefwoorden, footprint en footprintfilters uit de eigenschappen.
 *
 * Overgeslagen (met reden): voedingssymbolen (dat zijn aarde en voeding, nets), symbolen van onze
 * eigen export (`Omnium:…`) en symbolen zonder pootjes.
 *
 * De uuid van een pootje-veld is afgeleid (uuid v5) uit het lib_id en het nummer: opnieuw inlezen
 * geeft dezelfde uuid's, zodat bijwerken uit de bibliotheek de geplaatste pootjes terugvindt.
 */
import { leesSexpr, tak, takken } from "../kicad/sexpr.js";
import { leesRuw, schrijfRuw, takRuw, takkenRuw, str, Tekst } from "../kicad/sexprRuw.js";
import { leesBibliotheek } from "../kicad/leesKicad.js";
import { typeVan } from "../kicad/naarCoreModel.js";
import { uuidV5, OMNIUM_UUID_NAAMRUIMTE } from "../../canoniek-uml/uuids.js";
import { DEFINITIE_TYPE, POOTJES_COMPARTIMENT, POOTJE_VELDTYPE, uitKicad } from "./definitie.js";

const MM = 1.27;
/** Op vier decimalen: 2.54 mm wordt 2 rastereenheden, niet 1.9999999. */
const r = (v) => Math.round((v / MM) * 10000) / 10000;
/** Van KiCad (mm, y omhoog) naar onze maat (rastereenheden, y omlaag). */
const punt = ([x, y]) => [r(x), r(-y) || 0];

/** De elektrische soort van een pootje: KiCad → onze termen (descriptor POOTJE_SOORTEN). */
const SOORT = {
  passive: "passief",
  input: "ingang",
  output: "uitgang",
  bidirectional: "tweerichting",
  tri_state: "tri-state",
  power_in: "voeding in",
  power_out: "voeding uit",
  open_collector: "open collector",
  open_emitter: "open emitter",
  free: "vrij",
  unspecified: "onbepaald",
  no_connect: "niet aangesloten",
};

/**
 * Richting van het aansluitpunt naar het symbool in onze maat, uit de hoek van KiCad (0 = het
 * symbool ligt rechts, 90 = erboven, met y omhoog). Het omgekeerde van kicadSymbolen.js.
 */
const RICHTING = { 0: [1, 0], 90: [0, -1], 180: [-1, 0], 270: [0, 1] };
/** Op welke kant van het symbool een pootje zit, uit zijn richting. */
const kantVan = ([dx, dy]) => (dx > 0 ? "links" : dx < 0 ? "rechts" : dy > 0 ? "boven" : "onder");

/** Een geldig element-id uit een lib_id. */
export const definitieIdVan = (libId) => `kicad_${String(libId).replace(/[^A-Za-z0-9_-]/g, "_")}`;

/** Een tekenvorm van KiCad in onze maat. */
function vormNaarOns(v) {
  if (v.soort === "lijn") return { ...v, punten: v.punten.map(punt) };
  if (v.soort === "rechthoek") return { ...v, a: punt(v.a), b: punt(v.b) };
  if (v.soort === "cirkel") return { ...v, m: punt(v.m), r: r(v.r) };
  if (v.soort === "boog") return { ...v, a: punt(v.a), m: punt(v.m), b: punt(v.b) };
  if (v.soort === "tekst") return { ...v, op: punt(v.op) };
  return v;
}

/** Eigenschappen van een symbool op naam (Reference, Value, Datasheet, …). */
/**
 * Een symbool (de vorm van leesBibliotheek) als tekening in onze maat, met de vormen en de
 * zichtbare pootjes van de genoemde eenheden (null = alle), en alleen de genoemde nummers.
 * @param {any} s @param {number[]|null} units @param {Set<string>} nummers
 */
/** De stijl van een pootje als achtste veld van een pen ("inverted", "clock", …); een gewoon pootje niets. */
const penStijl = (p) => (p.stijl && p.stijl !== "line" ? [String(p.stijl)] : []);

function tekeningVan(s, units, nummers) {
  const lijst = units ? units : [...s.eenheden.keys()];
  const vormen = lijst.flatMap((e) => s.eenheden.get(e)?.vormen || []).map(vormNaarOns);
  const gezien = new Set();
  const pennen = [];
  for (const e of [...lijst].sort((a, b) => a - b)) {
    for (const p of s.eenheden.get(e)?.pennen || []) {
      const nr = String(p.nummer);
      if (gezien.has(nr) || p.verborgen || !nummers.has(nr)) continue;
      gezien.add(nr);
      const richting = RICHTING[((Math.round(p.hoek) % 360) + 360) % 360] || [1, 0];
      const plek = punt([p.x, p.y]);
      pennen.push([leeg(p.naam), nr, plek[0], plek[1], richting[0], richting[1], r(p.lengte), ...penStijl(p)]);
    }
  }
  return { toonNamen: !s.pinNamenVerborgen, toonNummers: !s.pinNummersVerborgen, vormen, pennen };
}

/**
 * Een kopie van een symbool waarin per eenheid de De Morgan-vorm (stijl 2) de plaats van stijl 1
 * inneemt; een eenheid zonder stijl 2 houdt stijl 1, stijl 0 (voor beide) blijft.
 * @param {any[]} s
 */
function alsStijl2(s) {
  const naam = (d) => String(d[1]);
  const metTwee = new Set(takken(s, "symbol").map(naam).filter((n) => /_\d+_2$/.test(n)).map((n) => n.replace(/_2$/, "")));
  return s.flatMap((d) => {
    if (!Array.isArray(d) || d[0] !== "symbol") return [d];
    const n = naam(d);
    if (/_\d+_1$/.test(n) && metTwee.has(n.replace(/_1$/, ""))) return [];
    if (/_\d+_2$/.test(n)) return [["symbol", n.replace(/_2$/, "_1"), ...d.slice(2)]];
    return [d];
  });
}

function eigenschappen(s) {
  /** @type {Record<string, string>} */
  const uit = {};
  for (const p of takken(s, "property")) uit[String(p[1])] = String(p[2] ?? "");
  return uit;
}
const leeg = (v) => (!v || v === "~" ? "" : v);

/** Naam zonder bibliotheek: `Timer:NE555P` → `NE555P`. */
const kaal = (n) => (n.includes(":") ? n.split(":")[1] : n);

/**
 * De naam van de ouder van een afgeleid symbool, zoals hij in de bron staat (in een schema met het
 * voorvoegsel van de bibliotheek), of null.
 * @param {(n: string) => boolean} bestaat @param {string} naam @param {string} ouderNaam
 */
function ouderVan(bestaat, naam, ouderNaam) {
  if (!ouderNaam) return null;
  const prefix = naam.includes(":") ? `${naam.split(":")[0]}:` : "";
  return bestaat(prefix + ouderNaam) ? prefix + ouderNaam : bestaat(ouderNaam) ? ouderNaam : null;
}

/**
 * Het symbool letterlijk en plat, zoals KiCad het in `lib_symbols` van een schema zet. Een
 * afgeleid symbool (`extends`, ook in een keten: INA281A2 → INA281A1 → AD8211) wordt samengevoegd
 * met zijn ouder: de tekening en de pootjes van de ouder, de eigenschappen van het kind (een
 * eigenschap die het kind niet noemt, houdt die van de ouder), de deelsymbolen hernoemd naar het
 * kind.
 * @param {Map<string, any[]>} ruwOpNaam
 * @param {string} naam - de naam in de bron
 * @returns {any[]|null}
 */
function plat(ruwOpNaam, naam, diepte = 0) {
  const kind = ruwOpNaam.get(naam);
  if (!kind || diepte > 16) return null;
  const ouderNaam = ouderVan((n) => ruwOpNaam.has(n), naam, str(takRuw(kind, "extends")?.[1], ""));
  if (!takRuw(kind, "extends")) return kind;
  const ouder = ouderNaam ? plat(ruwOpNaam, ouderNaam, diepte + 1) : null;
  if (!ouder) return null;
  const [oudeStam, nieuweStam] = [kaal(str(ouder[1])), kaal(naam)];
  const eigen = takkenRuw(kind, "property");
  const eigenNamen = new Set(eigen.map((p) => str(p[1])));
  /** @type {any[]} */
  const lijst = ["symbol", kind[1]];
  let eigenGezet = false;
  for (const k of ouder.slice(2)) {
    if (Array.isArray(k) && k[0] === "property") {
      if (!eigenGezet) lijst.push(...eigen);
      eigenGezet = true;
      if (!eigenNamen.has(str(k[1]))) lijst.push(k);
      continue;
    }
    if (Array.isArray(k) && k[0] === "symbol") {
      const deel = str(k[1]);
      lijst.push(["symbol", new Tekst(deel.startsWith(`${oudeStam}_`) ? nieuweStam + deel.slice(oudeStam.length) : deel), ...k.slice(2)]);
      continue;
    }
    lijst.push(k);
  }
  if (!eigenGezet) lijst.splice(2, 0, ...eigen);
  return lijst;
}

/** Het platte symbool als tekst, met het lib_id als naam. */
function letterlijk(ruwOpNaam, naam, libId) {
  const lijst = plat(ruwOpNaam, naam);
  return lijst ? schrijfRuw(["symbol", new Tekst(libId), ...lijst.slice(2)]).trimEnd() : null;
}

/**
 * @typedef {{definities: any[], overgeslagen: {naam: string, reden: string}[], bibliotheek: string}} Leesuitkomst
 */

/**
 * Lees een KiCad-symboolbibliotheek of de symbolen van een schema tot onderdeeldefinities.
 * @param {string} tekst - inhoud van een `.kicad_sym` of `.kicad_sch`
 * @param {{bibliotheek?: string}} [opties] - de naam van de bibliotheek (bij `.kicad_sym` de
 *   bestandsnaam zonder extensie: `Timer`). Bij een schema staat die al in het lib_id.
 * @returns {Leesuitkomst}
 */
export function leesKicadSym(tekst, { bibliotheek = "" } = {}) {
  const boom = leesSexpr(tekst);
  const ruw = leesRuw(tekst);
  const isSchema = boom?.[0] === "kicad_sch";
  if (!isSchema && boom?.[0] !== "kicad_symbol_lib") throw new Error("Geen KiCad-symboolbibliotheek (.kicad_sym) of schema (.kicad_sch).");
  const symbolen = isSchema ? takken(tak(boom, "lib_symbols"), "symbol") : takken(boom, "symbol");
  const ruweSymbolen = isSchema ? takkenRuw(takRuw(ruw, "lib_symbols"), "symbol") : takkenRuw(ruw, "symbol");
  const ruwOpNaam = new Map(ruweSymbolen.map((s) => [str(s[1]), s]));
  const gelezen = leesBibliotheek(["wortel", ["lib_symbols", ...symbolen]]);
  // De De Morgan-vorm (KiCad body style 2; vormen, afspraak M2-ELECTRONICA 11-12). leesKicad leest
  // alleen stijl 1; daarom een kopie van de boom waarin per eenheid stijl 2 de plaats van stijl 1
  // inneemt (stijl 0, voor beide, blijft), en die kopie gelezen.
  const metStijl2 = new Set(symbolen.filter((s) => takken(s, "symbol").some((d) => /_\d+_2$/.test(String(d[1])))).map((s) => String(s[1])));
  const gelezen2 = metStijl2.size ? leesBibliotheek(["wortel", ["lib_symbols", ...symbolen.map((s) => (metStijl2.has(String(s[1])) ? alsStijl2(s) : s))]]) : new Map();
  const opNaam = new Map(symbolen.map((s) => [String(s[1]), s]));

  /** @type {Leesuitkomst} */
  const uit = { definities: [], overgeslagen: [], bibliotheek };
  // Langs de keten van `extends`: het symbool zelf, zijn ouder, diens ouder, …
  const keten = (naam) => {
    const uit = [];
    for (let n = naam; n && uit.length < 16 && !uit.includes(n); n = ouderVan((x) => opNaam.has(x), n, gelezen.get(n)?.erftVan || "")) uit.push(n);
    return uit;
  };
  for (const [naam, gelezenSym] of gelezen) {
    const libId = naam.includes(":") ? naam : `${bibliotheek || "?"}:${naam}`;
    const ketting = keten(naam);
    // De tekening komt van de eerste in de keten die er een heeft (leesBibliotheek gaat maar één
    // stap terug, en alleen als de ouder eerder in het bestand staat).
    const tekenaarNaam = ketting.find((n) => gelezen.get(n)?.eenheden.size) || naam;
    const tekenaar = gelezen.get(tekenaarNaam) || gelezenSym;
    const sym2 = metStijl2.has(tekenaarNaam) ? gelezen2.get(tekenaarNaam) : null;
    // De eenheden die echt een stijl-2-tekening hebben (een voedingsdeel vaak niet).
    const eenhedenMet2 = new Set(takken(opNaam.get(tekenaarNaam) || [], "symbol").map((d) => /_(\d+)_2$/.exec(String(d[1]))?.[1]).filter(Boolean).map(Number));
    // Ook `power:GND` zonder de vlag `(power)`: een schema uit een script schrijft die niet altijd.
    const sym = { ...tekenaar, voeding: ketting.some((n) => gelezen.get(n)?.voeding) || /^power:/i.test(libId) };
    if (sym.voeding) {
      uit.overgeslagen.push({ naam: libId, reden: "voedingssymbool (aarde of voeding is een net)" });
      continue;
    }
    if (!uitKicad(libId)) {
      uit.overgeslagen.push({ naam: libId, reden: "symbool van onze eigen export" });
      continue;
    }
    // Eigenschappen: van de verste voorouder naar het symbool zelf, het kind wint.
    const e = Object.assign({}, ...ketting.slice().reverse().map((n) => eigenschappen(opNaam.get(n))));

    // De pootjes: alle eenheden, de gedeelde (0) eerst. Een nummer telt één keer.
    const eenheden = [...sym.eenheden.keys()].filter((n) => n > 0);
    const meerdelig = eenheden.length > 1;
    /** @type {Map<string, any>} */
    const pennen = new Map();
    for (const [eenheid, deel] of [...sym.eenheden].sort((a, b) => a[0] - b[0])) {
      for (const p of deel.pennen) {
        const nummer = String(p.nummer);
        if (pennen.has(nummer)) continue;
        const richting = RICHTING[((Math.round(p.hoek) % 360) + 360) % 360] || [1, 0];
        pennen.set(nummer, { ...p, nummer, naam: leeg(p.naam), eenheid, richting, plek: punt([p.x, p.y]) });
      }
    }
    if (!pennen.size) {
      uit.overgeslagen.push({ naam: libId, reden: "geen pootjes" });
      continue;
    }
    // Plek op de kant: van boven naar beneden (links, rechts) of van links naar rechts (boven, onder).
    const lijst = [...pennen.values()].map((p) => ({ ...p, kant: kantVan(p.richting) }));
    for (const k of ["links", "rechts", "boven", "onder"]) {
      const opKant = lijst.filter((p) => p.kant === k && !p.verborgen).sort((a, b) => (k === "links" || k === "rechts" ? a.plek[1] - b.plek[1] : a.plek[0] - b.plek[0]));
      opKant.forEach((p, i) => (p.volgorde = i + 1));
    }

    const velden = lijst.map((p) => ({
      naam: p.naam || p.nummer,
      fieldType: POOTJE_VELDTYPE,
      data: {
        uuid: uuidV5(OMNIUM_UUID_NAAMRUIMTE, `kicad-pootje:${libId}/${p.nummer}`),
        nummer: p.nummer,
        soort: SOORT[p.soort] || "onbepaald",
        ...(p.volgorde ? { kant: p.kant, plek: p.volgorde } : {}),
        // Meerdelig: de eenheid van het pootje; 0 = gedeeld (staat op elk deel, één fysiek pootje).
        ...(meerdelig ? { eenheid: p.eenheid } : {}),
        ...(p.verborgen ? { verborgen: true } : {}),
      },
    }));

    // Meerdelig (stap 6): per eenheid een eigen tekening, met de gedeelde vormen en pootjes
    // (eenheid 0) erbij; `voeding` als alle pootjes van het deel voedingspootjes zijn.
    const tekening = (n) => {
      const vormen = [0, n].flatMap((e) => sym.eenheden.get(e)?.vormen || []).map(vormNaarOns);
      const zichtbaar = lijst.filter((p) => !p.verborgen && (p.eenheid === n || p.eenheid === 0));
      return {
        toonNamen: !sym.pinNamenVerborgen,
        toonNummers: !sym.pinNummersVerborgen,
        vormen,
        pennen: zichtbaar.map((p) => [p.naam, p.nummer, p.plek[0], p.plek[1], p.richting[0], p.richting[1], r(p.lengte), ...penStijl(p)]),
      };
    };
    // Een andere vorm van hetzelfde (deel van het) onderdeel: dezelfde pootjes, andere tekening.
    const nummersVan = (sym) => new Set(sym.pennen.map((p) => String(p[1])));
    const delen = meerdelig
      ? eenheden.map((n) => {
          const eigen = lijst.filter((p) => p.eenheid === n);
          const voeding = eigen.length > 0 && eigen.every((p) => /^power_(in|out)$/.test(String(p.soort)));
          const symbool = tekening(n);
          const dm = sym2 && (eenhedenMet2.has(n) || eenhedenMet2.has(0)) ? tekeningVan(sym2, [0, n], nummersVan(symbool)) : null;
          return { eenheid: n, naam: String.fromCharCode(64 + n), symbool, ...(dm?.pennen.length ? { vormen: { demorgan: { symbool: dm } } } : {}), ...(voeding ? { voeding: true } : {}) };
        })
      : null;

    // De tekening, bij één eenheid: de gedeelde vormen (eenheid 0) en die van eenheid 1.
    let symbool = null;
    if (!meerdelig) {
      const vormen = [...sym.eenheden.values()].flatMap((d) => d.vormen).map(vormNaarOns);
      const zichtbaar = lijst.filter((p) => !p.verborgen);
      symbool = {
        toonNamen: !sym.pinNamenVerborgen,
        toonNummers: !sym.pinNummersVerborgen,
        vormen,
        pennen: zichtbaar.map((p) => [p.naam, p.nummer, p.plek[0], p.plek[1], p.richting[0], p.richting[1], r(p.lengte), ...penStijl(p)]),
      };
    }

    const voorvoegsel = leeg(e.Reference).replace(/[^A-Za-z]/g, "");
    uit.definities.push({
      id: definitieIdVan(libId),
      naam: naam.includes(":") ? naam.split(":")[1] : naam,
      elementType: DEFINITIE_TYPE,
      compartimenten: [{ compartmentType: POOTJES_COMPARTIMENT, velden }],
      data: {
        onderdeeltype: typeVan({ libId, waarde: e.Value, ref: voorvoegsel }),
        versie: 1,
        bibliotheek: libId,
        ...(voorvoegsel ? { voorvoegsel } : {}),
        ...(leeg(e.Description) ? { omschrijving: e.Description } : {}),
        ...(leeg(e.Datasheet) ? { datasheet: e.Datasheet } : {}),
        ...(leeg(e.ki_keywords) ? { trefwoorden: e.ki_keywords } : {}),
        ...(leeg(e.Footprint) ? { footprint: e.Footprint } : {}),
        ...(leeg(e.ki_fp_filters) ? { footprintFilters: e.ki_fp_filters } : {}),
        ...(meerdelig ? { eenheden: eenheden.length, delen } : {}),
        ...(symbool ? { symbool } : {}),
        ...(() => {
          if (!symbool || !sym2) return {};
          const dm = tekeningVan(sym2, null, new Set(symbool.pennen.map((p) => String(p[1]))));
          return dm.pennen.length ? { vormen: { demorgan: { symbool: dm } } } : {};
        })(),
        ...(() => {
          const t = letterlijk(ruwOpNaam, naam, libId);
          return t ? { kicadSymbool: t } : {};
        })(),
      },
    });
  }
  return uit;
}

/**
 * Voeg definities uit meer bronnen samen tot één per lib_id (aanvullen, besluit Mark 10-12: de
 * installatie van KiCad, aangevuld met de onderdelen uit de eigen schema's).
 *
 * Een eerdere bron wint van een latere: geef de installatie eerst, dan de schema's. Binnen één
 * bron kan hetzelfde lib_id in meer versies voorkomen (een eigen symbool dat per schema anders is
 * opgeslagen: bij het ene alle acht pootjes, bij het andere alleen de drie gebruikte); dan wint de
 * versie met de meeste pootjes, en bij gelijkspel de eerst gelezen.
 * @param {any[][]} bronnen - per bron de definities (uit `leesKicadSym`)
 * @returns {{definities: any[], varianten: {libId: string, aantal: number}[]}} `varianten`: de
 *   lib_id's waarvan een bron meer dan één versie had (ter melding)
 */
export function verzamel(bronnen) {
  /** @type {Map<string, any>} */
  const gekozen = new Map();
  const varianten = [];
  const pootjes = (d) => d.compartimenten?.[0]?.velden?.length || 0;
  for (const bron of bronnen) {
    /** @type {Map<string, any[]>} */
    const perId = new Map();
    for (const d of bron) {
      const id = d.data?.bibliotheek;
      if (!id || gekozen.has(id)) continue;
      perId.set(id, [...(perId.get(id) || []), d]);
    }
    for (const [id, lijst] of perId) {
      const verschillend = new Set(lijst.map((d) => d.data?.kicadSymbool || JSON.stringify(d.compartimenten))).size;
      if (verschillend > 1) varianten.push({ libId: id, aantal: verschillend });
      gekozen.set(id, lijst.reduce((beste, d) => (pootjes(d) > pootjes(beste) ? d : beste)));
    }
  }
  const { definities, samengevoegd } = voegIeeeSamen([...gekozen.values()]);
  return { definities, varianten, samengevoegd };
}

/**
 * Een symbool uit een IEEE-bibliotheek (`74xx_IEEE:7400`) is een andere vorm van hetzelfde
 * onderdeel uit de gewone bibliotheek (`74xx:74LS00`), geen eigen onderdeel (Mark 11-12): het wordt de
 * vorm "ieee" van die definitie. Per deel op de pootjesnummers gekoppeld (de IEEE-versie nummert
 * de eenheden soms anders en tekent de voeding op elk deel); de vorm tekent alleen de pootjes van
 * het deel. Zonder tegenhanger, of als de pootjes niet overeenkomen, blijft het een eigen definitie.
 * @param {any[]} definities
 * @returns {{definities: any[], samengevoegd: string[]}} samengevoegd: de lib_ids die een vorm werden
 */
export function voegIeeeSamen(definities) {
  // De IEEE-bibliotheek noemt een onderdeel zonder logicafamilie (`7400`), de gewone met (`74LS00`,
  // `74HC00`): koppel op de naam zonder familie én dezelfde pootjesnummers (M2-ELECTRONICA 11-12).
  // Eén IEEE-symbool hoort zo bij meer definities.
  const naamVan = (libId) => String(libId).split(":").pop();
  const zonderFamilie = (n) => n.replace(/^74[A-Z]+(?=\d)/, "74");
  const alleNummers = (d) => new Set((d.compartimenten?.[0]?.velden || []).map((v) => String(v.data?.nummer)));
  const gelijk = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
  const nummers = (sym) => new Set((sym?.pennen || []).map((p) => String(p[1])));
  const alleen = (sym, set) => ({ ...sym, pennen: sym.pennen.filter((p) => set.has(String(p[1]))) });
  const ieeeLijst = definities.filter((d) => /_IEEE:/.test(String(d.data?.bibliotheek || "")));
  const gebruikt = new Set();
  const uit = definities.map((basis) => {
    const libId = String(basis.data?.bibliotheek || "");
    if (/_IEEE:/.test(libId) || !libId.includes(":")) return basis;
    const bib = libId.split(":")[0];
    const ieee = ieeeLijst.find((x) => String(x.data.bibliotheek).startsWith(`${bib}_IEEE:`) && zonderFamilie(naamVan(x.data.bibliotheek)) === zonderFamilie(naamVan(libId)) && gelijk(alleNummers(x), alleNummers(basis)));
    if (!ieee) return basis;
    const vorm = (symbool, extra = {}) => ({ symbool, bibliotheek: ieee.data.bibliotheek, ...(ieee.data?.kicadSymbool ? { kicadSymbool: ieee.data.kicadSymbool } : {}), ...extra });
    let samen = null;
    if (basis.data?.delen?.length) {
      // Meerdelig: elk deel zoekt de IEEE-eenheid met zijn eigen pootjes; de vorm tekent alleen die
      // (de IEEE-versie tekent de voeding op elk deel, wij houden het voedingsdeel). Een deel zonder
      // tegenhanger (het voedingsdeel) houdt alleen zijn gewone vorm.
      const ieeeDelen = ieee.data?.delen?.length ? ieee.data.delen : ieee.data?.symbool ? [{ eenheid: 1, symbool: ieee.data.symbool }] : [];
      const delen = basis.data.delen.map((deel) => {
        const eigen = nummers(deel.symbool);
        const passend = ieeeDelen.find((x) => [...eigen].every((nr) => nummers(x.symbool).has(nr)) && !deel.voeding);
        if (!passend) return deel;
        const sym = alleen(passend.symbool, eigen);
        if (!gelijk(nummers(sym), eigen)) return deel;
        return { ...deel, vormen: { ...(deel.vormen || {}), ieee: vorm(sym, { eenheid: passend.eenheid }) } };
      });
      if (delen.some((x, i) => x !== basis.data.delen[i])) samen = { ...basis, data: { ...basis.data, delen } };
    } else if (basis.data?.symbool && ieee.data?.symbool) {
      const eigen = nummers(basis.data.symbool);
      const sym = alleen(ieee.data.symbool, eigen);
      if (gelijk(nummers(sym), eigen)) samen = { ...basis, data: { ...basis.data, vormen: { ...(basis.data.vormen || {}), ieee: vorm(sym) } } };
    }
    if (!samen) return basis;
    gebruikt.add(ieee.data.bibliotheek);
    return samen;
  });
  return { definities: uit.filter((d) => !gebruikt.has(d.data?.bibliotheek)), samengevoegd: [...gebruikt] };
}

/** De naam van een bibliotheek uit een bestandsnaam: `…/Timer.kicad_sym` → `Timer`. */
export const bibliotheekNaam = (pad) => String(pad).replace(/\\/g, "/").split("/").pop()?.replace(/\.kicad_sym$/i, "") || "";
