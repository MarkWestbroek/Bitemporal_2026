// @ts-check
/**
 * kicadSymbolen — onze eigen symbolen in het formaat van KiCad, voor onderdelen die in Omnium
 * zijn getekend (naarKicad.js). Een KiCad-schema draagt zijn symbolen zelf mee (`lib_symbols`);
 * een hier geplaatste weerstand komt er dus in als symbool `Omnium:weerstand`, getekend zoals
 * hier (voorbeelden/symbolen.js). Aansluiten op de standaardbibliotheek van KiCad (`Device:R`)
 * hoort bij de bibliotheek van onderdeeldefinities en volgt later.
 *
 * Onze symbolen staan al in de maat van KiCad: rastereenheden van 1,27 mm, met het aansluitpunt
 * van een pootje en de richting naar het symbool toe. Alleen de y-as keert om (KiCad tekent een
 * symbool met y omhoog).
 */
import { FUNCTIE_VELD } from "../functie.js";
import { Tekst, getalRuw } from "./sexprRuw.js";
import { maakAfbeelding } from "./leesKicad.js";

const MM = 1.27;
const t = (s) => new Tekst(String(s ?? ""));
const g = (v) => getalRuw(v);
const VUL = { geen: "none", rand: "outline", vlak: "background" };
const lettertype = () => ["effects", ["font", ["size", "1.27", "1.27"]]];
const verborgen = () => ["effects", ["font", ["size", "1.27", "1.27"]], ["hide", "yes"]];
const streek = (breedte = 0.254) => ["stroke", ["width", g(breedte)], ["type", "default"]];
/** Van onze maat (rastereenheid, y omlaag) naar het symbool in KiCad (mm, y omhoog). */
const xy = (naam, p) => [naam, g(p[0] * MM), g(-p[1] * MM)];

/**
 * Tekstvelden van een geplaatst symbool (naam, waarde). KiCad tekent een veld in de stand van
 * zijn symbool: de richting van de tekst én de uitlijning gaan mee met draaien en spiegelen
 * (getoetst met kicad-cli, 11-12). Een veld met `justify left` naast een gespiegeld symbool
 * loopt dus naar links, over het symbool heen. Deze twee functies rekenen tussen wat je ziet
 * (liggend of staand, links of rechts uitgelijnd) en wat in het bestand staat (veldhoek en
 * uitlijning, in de stand van het symbool).
 */
const richtingVan = (a) => [[1, 0], [0, 1], [-1, 0], [0, -1]][Math.round((((a % 360) + 360) % 360) / 90) % 4];
const andersom = (u) => (u === "left" ? "right" : u === "right" ? "left" : u);

/**
 * Wat je ziet van een veld: liggend (`h`) of staand (`v`), en de uitlijning zoals hij leest
 * (liggend van links naar rechts, staand van onder naar boven, zoals KiCad tekst altijd leest).
 * @param {number} hoek @param {string|null} spiegel - de stand van het symbool
 * @param {number} veldHoek @param {string} uitlijning - "left", "right" of "" (midden)
 */
export function veldWeergave(hoek, spiegel, veldHoek, uitlijning) {
  const d = maakAfbeelding(hoek, spiegel)(richtingVan(veldHoek));
  const liggend = Math.abs(d[0]) > 0.5;
  const leesbaar = liggend ? d[0] > 0 : d[1] < 0;
  return { as: liggend ? "h" : "v", uitlijning: leesbaar ? uitlijning : andersom(uitlijning) };
}

/**
 * Wat er in het bestand moet staan om een veld zo te laten zien (de omkering van `veldWeergave`).
 * @returns {{veldHoek: string, uitlijning: string}}
 */
export function veldStand(hoek, spiegel, as, uitlijning) {
  const beeld = maakAfbeelding(hoek, spiegel);
  for (const a of [0, 90]) {
    const d = beeld(richtingVan(a));
    const liggend = Math.abs(d[0]) > 0.5;
    if (liggend !== (as === "h")) continue;
    const leesbaar = liggend ? d[0] > 0 : d[1] < 0;
    return { veldHoek: String(a), uitlijning: leesbaar ? uitlijning : andersom(uitlijning) };
  }
  return { veldHoek: "0", uitlijning };
}

/** De naam van het bibliotheeksymbool voor een elementtype. */
export const bibliotheekId = (elementType) => `Omnium:${elementType}`;

/** De naam van het bibliotheeksymbool voor een symboolvariant van een soort (elco, pnp): `sym_` ervoor. */
export const bibliotheekIdVanVariant = (naam) => `Omnium:sym_${naam}`;

/** Het elementtype uit zo'n naam, of null. */
export const typeUitBibliotheekId = (libId) => /^Omnium:([a-z]+)$/.exec(String(libId || ""))?.[1] || null;

/**
 * De naam van het bibliotheeksymbool voor een eigen onderdeeldefinitie (niet uit KiCad): `def_`
 * ervoor, zodat hij niet voor een elementtype wordt aangezien.
 */
export const bibliotheekIdVanDefinitie = (naam) => `Omnium:def_${String(naam || "onderdeel").replace(/[^A-Za-z0-9_.-]+/g, "_")}`;

/**
 * Een symbool in de vorm van `voorbeelden/symbolen.js` als bibliotheeksymbool van KiCad.
 * @param {string} naam - het elementtype (`weerstand` → `Omnium:weerstand`), of een volledige naam
 *   met `Omnium:` ervoor (een eigen onderdeeldefinitie)
 * @param {any} symbool @param {string} letters - van de referentie (R, C, U)
 */
export function bibliotheekSymbool(naam, symbool, letters, eenheden = null) {
  const volledig = naam.startsWith("Omnium:") ? naam : bibliotheekId(naam);
  naam = volledig.slice("Omnium:".length);
  const vormen = tekeningVan(symbool);
  const pennen = pennenVan(symbool);
  return [
    "symbol",
    t(volledig),
    ["pin_numbers", ["hide", symbool.toonNummers ? "no" : "yes"]],
    ["pin_names", ["offset", "0.508"], ["hide", symbool.toonNamen ? "no" : "yes"]],
    ["exclude_from_sim", "no"],
    ["in_bom", "yes"],
    ["on_board", "yes"],
    ["property", t("Reference"), t(letters), ["at", "0", "0", "0"], lettertype()],
    ["property", t("Value"), t(naam), ["at", "0", "0", "0"], lettertype()],
    ["property", t("Footprint"), t(""), ["at", "0", "0", "0"], verborgen()],
    ["property", t("Datasheet"), t(""), ["at", "0", "0", "0"], verborgen()],
    ["property", t("Description"), t(`${naam} (getekend in Omnium)`), ["at", "0", "0", "0"], verborgen()],
    // Een onderdeel uit meer delen: per eenheid een eigen tekening met zijn pootjes.
    ...(eenheden?.length
      ? eenheden.map(({ eenheid, symbool: s }) => ["symbol", t(`${naam}_${eenheid}_1`), ...tekeningVan(s), ...pennenVan(s)])
      : [["symbol", t(`${naam}_0_1`), ...vormen], ["symbol", t(`${naam}_1_1`), ...pennen]]),
    ["embedded_fonts", "no"],
  ];
}

/** De tekening van een symbool (`symbolen.js`) als lijsten van KiCad. */
function tekeningVan(symbool) {
  return symbool.vormen.map((v) => {
    const vul = ["fill", ["type", VUL[v.vul] || "none"]];
    if (v.soort === "lijn") return ["polyline", ["pts", ...v.punten.map((p) => xy("xy", p))], streek(), vul];
    if (v.soort === "rechthoek") return ["rectangle", xy("start", v.a), xy("end", v.b), streek(), vul];
    if (v.soort === "cirkel") return ["circle", xy("center", v.m), ["radius", g(v.r * MM)], streek(), vul];
    return ["arc", xy("start", v.a), xy("mid", v.m), xy("end", v.b), streek(), vul];
  });
}

/** De pootjes van een symbool (`symbolen.js`) als `pin`-lijsten van KiCad. */
function pennenVan(symbool) {
  return symbool.pennen.map(([pnaam, nummer, x, y, dx, dy, lengte]) => {
    // De hoek van een pootje in KiCad wijst van het aansluitpunt naar het symbool, met y omhoog.
    const hoek = Math.abs(dx) > 0.5 ? (dx > 0 ? 0 : 180) : dy > 0 ? 270 : 90;
    return ["pin", "passive", "line", ["at", g(x * MM), g(-y * MM), String(hoek)], ["length", g(lengte * MM)], ["name", t(pnaam && pnaam !== nummer ? pnaam : "~"), lettertype()], ["number", t(nummer), lettertype()]];
  });
}

/** Aarde of voeding als voedingssymbool van KiCad: het aansluitpunt in de oorsprong. */
export function voedingSymbool(soort) {
  const lijn = (...punten) => ["polyline", ["pts", ...punten.map((p) => ["xy", g(p[0]), g(p[1])])], streek(), ["fill", ["type", "none"]]];
  // Dezelfde tekening als op het canvas (vormen.js), in mm met y omhoog.
  const vormen =
    soort === "aarde"
      ? [lijn([0, 0], [0, -0.508]), lijn([-1.143, -0.508], [1.143, -0.508]), lijn([-0.762, -0.9525], [0.762, -0.9525]), lijn([-0.381, -1.397], [0.381, -1.397])]
      : [lijn([0, 0], [0, 1.016]), lijn([-1.016, 1.016], [1.016, 1.016])];
  return [
    "symbol",
    t(bibliotheekId(soort)),
    ["power"],
    ["pin_numbers", ["hide", "yes"]],
    ["pin_names", ["offset", "0"], ["hide", "yes"]],
    ["exclude_from_sim", "no"],
    ["in_bom", "yes"],
    ["on_board", "yes"],
    ["property", t("Reference"), t("#PWR"), ["at", "0", "0", "0"], verborgen()],
    ["property", t("Value"), t(soort === "aarde" ? "GND" : "VCC"), ["at", "0", soort === "aarde" ? "-2.54" : "2.54", "0"], lettertype()],
    ["property", t("Footprint"), t(""), ["at", "0", "0", "0"], verborgen()],
    ["property", t("Datasheet"), t(""), ["at", "0", "0", "0"], verborgen()],
    ["property", t("Description"), t(`${soort} (getekend in Omnium)`), ["at", "0", "0", "0"], verborgen()],
    ["symbol", t(`${soort}_0_1`), ...vormen],
    ["symbol", t(`${soort}_1_1`), ["pin", "power_in", "line", ["at", "0", "0", soort === "aarde" ? "270" : "90"], ["length", "0"], ["name", t("~"), lettertype()], ["number", t("1"), lettertype()]]],
    ["embedded_fonts", "no"],
  ];
}

/**
 * De stand van een onderdeel in KiCad (`at … hoek` en `mirror`) die hetzelfde beeld geeft als
 * onze stand (kwartslagen met de klok mee, spiegelen links-rechts vóór het draaien). Gezocht door
 * te proberen: de twaalf standen van KiCad tegen de plekken van de pootjes in onze stand.
 * @param {any} symbool @param {{rot?: number, spiegel?: boolean}} stand
 * @returns {{hoek: number, spiegel: string|null}}
 */
export function standInKicad(symbool, stand = {}) {
  const slagen = ((Math.round((stand.rot || 0) / 90) % 4) + 4) % 4;
  const ons = ([x, y]) => {
    let p = [stand.spiegel ? -x : x, y];
    for (let i = 0; i < slagen; i++) p = [-p[1], p[0]];
    return p;
  };
  // Niet alleen de pootjes (een weerstand is symmetrisch): ook een paar punten van de tekening.
  const punten = [...symbool.pennen.map((p) => [p[2], p[3]]), [1, 0], [0, 1], [2, 1]];
  for (const spiegel of [null, "x", "y"]) {
    for (const hoek of [0, 90, 180, 270]) {
      const beeld = maakAfbeelding(hoek, spiegel);
      if (punten.every((p) => {
        const [a, b] = [ons(p), beeld([p[0], -p[1]])];
        return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
      })) return { hoek, spiegel };
    }
  }
  return { hoek: 0, spiegel: null };
}

/**
 * Een geplaatst symbool (een onderdeel, of een aarde- of voedingssymbool).
 * @param {{libId: string, x: number, y: number, hoek?: number, spiegel?: string|null, uuid: string, referentie: string, waarde: string,
 *   velden?: {naam: string, x: number, y: number, uitlijning?: string}[], functie?: string, sim?: [string, string][], pennen: string[], omniumId?: string, project: string, pad: string,
 *   pinUuid: (nummer: string) => string, voeding?: boolean, eenheid?: number}} s - plekken in mm op het blad;
 *   `eenheid`: het deel van een onderdeel uit meer delen (1 = A); `stijl`: 2 = De Morgan;
 *   `oudFormaat`: het bestand is van KiCad 8 of ouder (dan `convert` in plaats van `body_style`)
 */
export function geplaatstSymbool(s) {
  const veld = (naam, tekst, plek, zichtbaar) => {
    // Liggend en uitgelijnd zoals hier getekend, in de stand van het symbool (zie veldStand).
    const st = veldStand(s.hoek || 0, s.spiegel || null, "h", plek?.uitlijning || "");
    const eff = zichtbaar ? ["effects", ["font", ["size", "1.27", "1.27"]], ...(st.uitlijning ? [["justify", st.uitlijning]] : [])] : verborgen();
    return ["property", t(naam), t(tekst), ["at", g(plek?.x ?? s.x), g(plek?.y ?? s.y), st.veldHoek], eff];
  };
  const plek = (naam) => (s.velden || []).find((v) => v.naam === naam);
  return [
    "symbol",
    ["lib_id", t(s.libId)],
    ["at", g(s.x), g(s.y), String(s.hoek || 0)],
    ...(s.spiegel ? [["mirror", s.spiegel]] : []),
    ["unit", String(s.eenheid || 1)],
    // De tweede tekenstijl (De Morgan): `body_style` sinds KiCad 9, daarvoor `convert`.
    ...(s.stijl === 2 ? [[s.oudFormaat ? "convert" : "body_style", "2"]] : []),
    ["exclude_from_sim", "no"],
    ["in_bom", "yes"],
    ["on_board", "yes"],
    ["dnp", "no"],
    ["uuid", t(s.uuid)],
    veld("Reference", s.referentie, plek("Reference"), !s.voeding),
    veld("Value", s.waarde, plek("Value"), true),
    veld("Footprint", "", null, false),
    veld("Datasheet", "", null, false),
    ...(s.functie ? [veld(FUNCTIE_VELD, s.functie, plek(FUNCTIE_VELD), true)] : []),
    // Het simulatiemodel (Sim.*; kicad/simVelden.js), verborgen zoals KiCad ze zelf zet.
    ...(s.sim || []).map(([naam, tekst]) => veld(naam, tekst, null, false)),
    ...(s.omniumId ? [veld("Omnium", s.omniumId, null, false)] : []),
    ...(s.omniumBehuizing ? [veld("OmniumBehuizing", s.omniumBehuizing, null, false)] : []),
    ...s.pennen.map((nummer) => ["pin", t(nummer), ["uuid", t(s.pinUuid(nummer))]]),
    ["instances", ["project", t(s.project), ["path", t(s.pad), ["reference", t(s.referentie)], ["unit", String(s.eenheid || 1)]]]],
  ];
}
