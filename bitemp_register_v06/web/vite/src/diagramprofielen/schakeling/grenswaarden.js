// @ts-check
/**
 * grenswaarden — wat een onderdeel hooguit verdraagt (de "absolute maximum ratings" van een
 * datasheet), als gegevens bij het model. Twee bronnen:
 *
 *   - de **onderdeeldefinitie**: het compartiment `grenswaarden`, één regel per grens (VEBO 6 V
 *     van E naar B, IC 100 mA door C, Ptot 500 mW);
 *   - het **onderdeel zelf**, voor de soorten die er al een eigen veld voor hebben: het vermogen
 *     van een weerstand of potmeter, de maximale spanning van een condensator, de maximale stroom
 *     van een spoel.
 *
 * De vertaler (spice.js) zet ze om naar knopen en stroomvectoren van de netlijst (`grenzen` in
 * de uitkomst van `naarSpice`); `meetGrenzen` rekent ze na op de uitkomst van een simulatie. Wat
 * er met een overschrijding gebeurt (een waarschuwing op het scherm) is aan de simulatie.
 *
 * Puur: geen store, geen React.
 */
import { definitieVan } from "./bibliotheek/definitie.js";

export const GRENSWAARDEN_COMPARTIMENT = "grenswaarden";
export const GRENSWAARDE_VELDTYPE = "grenswaarde";
/** Wat er begrensd wordt. Een spanning staat tussen twee pootjes, een stroom loopt door één pootje. */
export const GROOTHEDEN = ["spanning", "stroom", "vermogen"];
const EENHEID = { spanning: "V", stroom: "A", vermogen: "W" };
const VOORVOEGSEL = { p: 1e-12, n: 1e-9, u: 1e-6, m: 1e-3, "": 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };

/**
 * Een grootte zoals in een datasheet ("6 V", "100 mA", "0,25 W", "1/4 W", "500mW") als getal in
 * de grondeenheid (volt, ampère, watt). `null` als er geen getal in staat.
 * @param {any} tekst
 */
export function leesGrootte(tekst) {
  const s = String(tekst ?? "").trim().replace(",", ".").replace(/µ|μ/g, "u");
  const m = /^([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)(?:\s*\/\s*(\d*\.?\d+))?\s*([pnumkKMG]?)\s*(?:[VAW]\w*)?$/.exec(s);
  if (!m) return null;
  const getal = Number(m[1]) / (m[2] ? Number(m[2]) : 1);
  return Number.isFinite(getal) ? getal * VOORVOEGSEL[m[3] || ""] : null;
}

/** Een SPICE-waarde (`4.7k`, `1Meg`, `100n`) als getal; `null` als het geen getal is. */
export function spiceGetal(w) {
  const m = /^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)(meg|t|g|k|m|u|n|p|f)?/i.exec(String(w ?? "").trim());
  if (!m) return null;
  const f = { meg: 1e6, t: 1e12, g: 1e9, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 }[(m[2] || "").toLowerCase()] ?? 1;
  return Number(m[1]) * f;
}

/**
 * @typedef {Object} Grenswaarde
 * @property {string} naam - zoals in de datasheet (VEBO), of de naam van het veld (vermogen)
 * @property {"spanning"|"stroom"|"vermogen"} grootheid
 * @property {number} max - in volt, ampère of watt
 * @property {string} tekst - zoals ingevuld ("6 V")
 * @property {string} van - spanning: het pootje waar de spanning op staat; stroom: het pootje
 *   waar hij doorheen loopt (nummer of naam); leeg = het hele onderdeel
 * @property {string} naar - spanning: het pootje ten opzichte waarvan; leeg = aarde
 * @property {boolean} absoluut - de grens geldt in beide richtingen
 * @property {string} omschrijving
 */

/**
 * De regels van het compartiment `grenswaarden` van een definitie. Een regel zonder leesbare
 * grootte doet niet mee (controleerGrenswaarden meldt hem).
 * @param {any} definitie
 * @returns {Grenswaarde[]}
 */
export function grenzenVanDefinitie(definitie) {
  const c = (definitie?.compartimenten || []).find((x) => x?.compartmentType === GRENSWAARDEN_COMPARTIMENT);
  /** @type {Grenswaarde[]} */
  const uit = [];
  for (const v of c?.velden || []) {
    const d = v?.data || {};
    const max = leesGrootte(d.max);
    const grootheid = GROOTHEDEN.includes(d.grootheid) ? d.grootheid : null;
    if (max == null || !grootheid) continue;
    uit.push({ naam: String(v?.naam ?? "").trim() || grootheid, grootheid, max: Math.abs(max), tekst: String(d.max).trim(), van: String(d.van ?? "").trim(), naar: String(d.naar ?? "").trim(), absoluut: !!d.absoluut || grootheid !== "spanning", omschrijving: d.omschrijving || "" });
  }
  return uit;
}

/** De velden op het onderdeel zelf die een grens zijn, per soort: [veld, grootheid, naam]. */
const EIGEN = {
  weerstand: [["vermogen", "vermogen", "vermogen"]],
  potmeter: [["vermogen", "vermogen", "vermogen"]],
  dubbelepotmeter: [["vermogen", "vermogen", "vermogen"]],
  condensator: [["maxSpanning", "spanning", "maximale spanning"]],
  spoel: [["maxStroom", "stroom", "maximale stroom"]],
};

/**
 * Alle grenswaarden van een onderdeel: zijn eigen velden en die van zijn definitie.
 * @param {any} onderdeel @param {Record<string, any>} elements
 * @returns {Grenswaarde[]}
 */
export function grenzenVan(onderdeel, elements) {
  /** @type {Grenswaarde[]} */
  const uit = [];
  for (const [veld, grootheid, naam] of EIGEN[onderdeel?.elementType] || []) {
    const max = leesGrootte(onderdeel.data?.[veld]);
    if (max != null) uit.push({ naam, grootheid: /** @type {any} */ (grootheid), max: Math.abs(max), tekst: String(onderdeel.data[veld]).trim(), van: "", naar: "", absoluut: true, omschrijving: "" });
  }
  const definitie = definitieVan(onderdeel, elements || {});
  return definitie ? [...uit, ...grenzenVanDefinitie(definitie)] : uit;
}

/**
 * Meldingen bij de grenswaarden van een definitie: een grootte die niet te lezen is, een pootje
 * dat niet in de lijst staat, een spanning of stroom zonder pootje.
 * @param {any} definitie
 * @param {{nummer: string, naam: string}[]} pootjes - de pootjes van de definitie
 * @returns {{niveau: "fout"|"waarschuwing", tekst: string}[]}
 */
export function controleerGrenswaarden(definitie, pootjes) {
  const c = (definitie?.compartimenten || []).find((x) => x?.compartmentType === GRENSWAARDEN_COMPARTIMENT);
  /** @type {{niveau: "fout"|"waarschuwing", tekst: string}[]} */
  const uit = [];
  const kent = (ref) => pootjes.some((p) => p.nummer === ref || kaal(p.naam) === kaal(ref));
  for (const v of c?.velden || []) {
    const d = v?.data || {};
    const naam = String(v?.naam ?? "").trim() || "(zonder naam)";
    if (!GROOTHEDEN.includes(d.grootheid)) uit.push({ niveau: "waarschuwing", tekst: `Grenswaarde ${naam}: kies spanning, stroom of vermogen.` });
    if (leesGrootte(d.max) == null) uit.push({ niveau: "waarschuwing", tekst: `Grenswaarde ${naam}: "${d.max ?? ""}" is geen grootte (bv. 6 ${EENHEID[d.grootheid] || "V"}).` });
    if ((d.grootheid === "spanning" || d.grootheid === "stroom") && !String(d.van ?? "").trim()) uit.push({ niveau: "waarschuwing", tekst: `Grenswaarde ${naam}: noem het pootje (van).` });
    for (const ref of [d.van, d.naar].map((x) => String(x ?? "").trim()).filter(Boolean)) if (!kent(ref)) uit.push({ niveau: "waarschuwing", tekst: `Grenswaarde ${naam}: pootje ${ref} staat niet in de lijst.` });
  }
  return uit;
}

const kaal = (naam) => String(naam ?? "").replace(/[~{}\s/]/g, "").toUpperCase();

/** Het pootje van een geplaatst onderdeel bij een verwijzing: eerst op nummer, dan op naam. */
export function pootjeBij(pootjes, ref) {
  const r = String(ref ?? "").trim();
  if (!r) return null;
  return pootjes.find((p) => String(p.data?.nummer ?? "") === r) || pootjes.find((p) => kaal(p.naam) === kaal(r)) || null;
}

/**
 * @typedef {Object} GrensInNetlijst
 * @property {string} id - het onderdeel (element-id; van een meerdelig onderdeel zijn behuizing)
 * @property {string} onderdeel - zijn naam (T1)
 * @property {string} naam @property {"spanning"|"stroom"|"vermogen"} grootheid
 * @property {number} max @property {string} tekst @property {boolean} absoluut
 * @property {string|null} plus - spanning: de knoop waar de spanning op staat
 * @property {string|null} min - spanning: de knoop ten opzichte waarvan ("0" = aarde)
 * @property {string|null} vector - stroom: de vector van de simulator (`@q_t1[ic]`); null = de
 *   vertaler weet niet hoe de stroom door dit pootje heet
 * @property {{plus: string, min: string, ohm: number}[]} delen - vermogen: de weerstanden
 *   waarover het vermogen valt (som van U²/R); leeg = niet na te rekenen uit de spanningen
 */

/**
 * Reken de grenzen na op één moment van een simulatie.
 * @param {GrensInNetlijst[]} grenzen - uit `naarSpice`
 * @param {(knoop: string) => number|null|undefined} spanning - de spanning op een knoop
 * @param {(vector: string) => number|null|undefined} [stroom] - de stroom van een vector
 * @returns {{grens: GrensInNetlijst, waarde: number|null, overschreden: boolean}[]} per grens de
 *   gemeten waarde (null = niet te meten met wat er is) en of hij boven de grens ligt
 */
export function meetGrenzen(grenzen, spanning, stroom) {
  const v = (k) => (k === "0" ? 0 : spanning(k));
  return grenzen.map((grens) => {
    /** @type {number|null} */
    let waarde = null;
    if (grens.grootheid === "spanning" && grens.plus && grens.min) {
      const [a, b] = [v(grens.plus), v(grens.min)];
      if (a != null && b != null) waarde = grens.absoluut ? Math.abs(a - b) : a - b;
    } else if (grens.grootheid === "stroom" && grens.vector && stroom) {
      const i = stroom(grens.vector);
      if (i != null) waarde = Math.abs(i);
    } else if (grens.grootheid === "vermogen" && grens.delen.length) {
      let som = 0;
      for (const d of grens.delen) {
        const [a, b] = [v(d.plus), v(d.min)];
        if (a == null || b == null) { som = NaN; break; }
        som += ((a - b) * (a - b)) / d.ohm;
      }
      if (Number.isFinite(som)) waarde = som;
    }
    return { grens, waarde, overschreden: waarde != null && waarde > grens.max * (1 + 1e-9) };
  });
}
