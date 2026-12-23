// @ts-check
/**
 * simulatie-weergaven — de bibliotheek van weergaven waarmee de simulatie een onderdeel toont of
 * bedient (notitie "Simulatieweergaven — onderdelen tonen en bedienen in de simulatie", Mark
 * 13-12). Het schema blijft abstract: een led, een schakelaar, een potmeter. De simulatie kiest
 * hier de vorm, met een standaard per elementtype en per simulatie te veranderen (de opstelling).
 *
 * Wat hier staat is puur (geen React): de soorten, de standaardkoppeling, en wat een weergave op
 * een tijdstip laat zien (helderheid, wijzerhoek, tekst). De tekeningen staan in `glyphs.jsx`,
 * overgenomen uit de MusicBrain-editor.
 *
 * Een weergave is een gewoon object: `{soort, ...opties}`, bv. `{soort: "led", kleur: "#ef4444"}`
 * of `{soort: "meter", stijl: "analoog", min: -10, max: 10, eenheid: "V"}`.
 */

/**
 * @typedef {"led" | "display" | "meter" | "knob" | "slider" | "toggle" | "switch" | "button"} Soort
 * @typedef {{soort: Soort, [optie: string]: any}} Weergave
 * @typedef {{soort: Soort, rol: "toont" | "bedient", waarde: string, uitleg: string, opties: string[]}} SoortInfo
 */

/**
 * De soorten weergaven. `rol`: toont (de motor levert de waarde) of bedient (de gebruiker zet de
 * waarde, de motor neemt haar aan). `waarde`: wat de weergave verwacht.
 * @type {SoortInfo[]}
 */
export const SOORTEN = [
  { soort: "led", rol: "toont", waarde: "helderheid 0..1 (uit een stroom)", uitleg: "Licht op naar de stroom erdoor", opties: ["kleur", "maat", "vol"] },
  { soort: "display", rol: "toont", waarde: "getal of tekst", uitleg: "Cijfers op een led- of oled-display", opties: ["cijfers", "stijl", "formaat", "label"] },
  { soort: "meter", rol: "toont", waarde: "getal met eenheid", uitleg: "Een spanning of stroom, digitaal of met een wijzer", opties: ["stijl", "min", "max", "eenheid", "label"] },
  { soort: "knob", rol: "bedient", waarde: "getal in een bereik", uitleg: "Draaiknop, met verloop lin/log/exp", opties: ["min", "max", "taper", "maat", "label"] },
  { soort: "slider", rol: "bedient", waarde: "getal in een bereik", uitleg: "Schuif, staand of liggend", opties: ["min", "max", "richting", "lengte", "label"] },
  { soort: "toggle", rol: "bedient", waarde: "aan/uit", uitleg: "Tuimelschakelaar", opties: ["label", "aanTekst", "uitTekst"] },
  { soort: "switch", rol: "bedient", waarde: "stand uit een lijst", uitleg: "Schakelaar met meer standen", opties: ["standen", "label"] },
  { soort: "button", rol: "bedient", waarde: "aan zolang ingedrukt", uitleg: "Drukknop (of drukken = om)", opties: ["vasthouden", "maat", "label"] },
];

/** @param {string} soort */
export const soortInfo = (soort) => SOORTEN.find((s) => s.soort === soort) || null;

/** De kleur van een led uit zijn waarde ("rood", "green", …); anders warm geel. */
const LEDKLEUR = [
  [/rood|red/i, "#ef4444"],
  [/groen|green/i, "#22c55e"],
  [/geel|yellow|amber/i, "#facc15"],
  [/blauw|blue/i, "#3b82f6"],
  [/wit|white/i, "#f8fafc"],
  [/oranje|orange/i, "#fb923c"],
];
/** @param {unknown} waarde */
export const ledKleurUitWaarde = (waarde) => /** @type {string} */ (LEDKLEUR.find(([re]) => /** @type {RegExp} */ (re).test(String(waarde || "")))?.[1] || "#fbbf24");

/** De stroom waarbij een led vol brandt, als de weergave niets anders zegt. */
export const LED_VOL_STROOM = 5e-3;

/**
 * De standaardweergave van een onderdeel, op zijn elementtype in het profiel Schakeling (§4 van de
 * notitie): de "kennis van onderdelen" van de simulatie. Null: dit onderdeel toont en bedient niets.
 * Een concreet onderdeel uit de bibliotheek kan later zijn eigen weergave meebrengen
 * (`data.simWeergave`); die gaat dan voor.
 * @param {{elementType?: string, naam?: string, data?: Record<string, any>} | null | undefined} element
 * @returns {Weergave | null}
 */
export function standaardWeergave(element) {
  if (!element) return null;
  const eigen = element.data?.simWeergave;
  if (eigen && typeof eigen === "object" && soortInfo(eigen.soort)) return { ...eigen };
  const label = element.naam || "";
  switch (element.elementType) {
    case "led":
      return { soort: "led", kleur: ledKleurUitWaarde(element.data?.waarde), vol: LED_VOL_STROOM, label };
    case "schakelaar":
      return { soort: "toggle", label, aanTekst: "dicht", uitTekst: "open" };
    case "potmeter":
    case "dubbelepotmeter":
      // De knop zet de stand van de loper (0..1); het verloop van de weerstand zelf zit in het
      // simulatiemodel van de potmeter, niet in de knop. Een dubbele potmeter (Schakeling 1.35.0)
      // heeft één knop voor beide helften.
      return { soort: "knob", min: 0, max: 1, taper: "lin", label };
    default:
      return null;
  }
}

/** De standaardweergave van een meter die je op een draad, pootje of net prikt. */
export function standaardMeter() {
  return /** @type {Weergave} */ ({ soort: "meter", stijl: "digitaal", eenheid: "V" });
}

/**
 * De weergave van een onderdeel in een opstelling: de standaard, met wat de opstelling voor dit
 * onderdeel anders zet. Een koppeling met een andere `soort` vervangt de standaard helemaal;
 * met dezelfde soort (of zonder soort) vult ze haar aan.
 * @param {{id: string, elementType?: string, naam?: string, data?: Record<string, any>}} element
 * @param {{koppelingen?: {onderdeel?: string, weergave?: Partial<Weergave>}[]} | null} [opstelling]
 * @returns {Weergave | null}
 */
export function weergaveVoor(element, opstelling) {
  const standaard = standaardWeergave(element);
  const eigen = opstelling?.koppelingen?.find((k) => k.onderdeel === element.id)?.weergave;
  if (!eigen) return standaard;
  if (eigen.soort && eigen.soort !== standaard?.soort) return soortInfo(eigen.soort) ? /** @type {Weergave} */ ({ ...eigen }) : standaard;
  return /** @type {Weergave} */ ({ ...standaard, ...eigen });
}

// ── Wat een weergave op een tijdstip laat zien ─────────────────────────

/**
 * Hoe fel een led brandt: 0 (uit) tot 1 (vol), naar de stroom erdoor.
 * @param {number} stroom in ampère
 * @param {number} [vol] de stroom waarbij hij vol brandt
 */
export function ledHelderheid(stroom, vol = LED_VOL_STROOM) {
  if (!(vol > 0) || !Number.isFinite(stroom)) return 0;
  return Math.max(0, Math.min(1, stroom / vol));
}

const VOORVOEGSELS = [
  [1e3, "k"],
  [1, ""],
  [1e-3, "m"],
  [1e-6, "µ"],
  [1e-9, "n"],
];

/**
 * Een meting als tekst met een passend voorvoegsel: 0.0052 A → "5.20 mA", 8.517 V → "8.52 V".
 * Drie significante cijfers; null of NaN → "– V".
 * @param {number|null|undefined} v
 * @param {string} [eenheid]
 */
export function formatteerMeting(v, eenheid = "V") {
  if (v == null || !Number.isFinite(v)) return `– ${eenheid}`;
  const a = Math.abs(v);
  const [factor, voor] = a === 0 ? [1, ""] : VOORVOEGSELS.find(([f]) => a >= /** @type {number} */ (f) * 0.9995) || VOORVOEGSELS[VOORVOEGSELS.length - 1];
  const x = v / /** @type {number} */ (factor);
  const ax = Math.abs(x);
  const dec = ax >= 99.95 ? 0 : ax >= 9.995 ? 1 : 2;
  return `${x.toFixed(dec)} ${voor}${eenheid}`;
}

/** De halve uitslag van een analoge meter in graden: de wijzer loopt van −50° tot +50°. */
export const METER_HALVE_SLAG = 50;

/**
 * De stand van de wijzer van een analoge meter.
 * @param {number|null|undefined} v
 * @param {number} min
 * @param {number} max
 * @returns {{hoek: number, buiten: boolean}} hoek in graden (0 = recht omhoog); `buiten`: de
 *   waarde valt buiten de schaal (de wijzer staat dan tegen de aanslag)
 */
export function meterWijzer(v, min, max) {
  if (v == null || !Number.isFinite(v) || !(max > min)) return { hoek: -METER_HALVE_SLAG, buiten: false };
  const t = (v - min) / (max - min);
  const buiten = t < 0 || t > 1;
  const tk = Math.max(0, Math.min(1, t));
  return { hoek: -METER_HALVE_SLAG + tk * 2 * METER_HALVE_SLAG, buiten };
}

/**
 * Een mooie schaal voor een analoge meter rond de waarden die hij te zien krijgt: ronde grenzen,
 * nul erin als de waarden er dichtbij liggen.
 * @param {number[]} waarden
 * @returns {{min: number, max: number}}
 */
export function meterSchaal(waarden) {
  let lo = Infinity, hi = -Infinity;
  for (const w of waarden) if (Number.isFinite(w)) { if (w < lo) lo = w; if (w > hi) hi = w; }
  if (!Number.isFinite(lo)) return { min: 0, max: 10 };
  if (lo > 0 && lo < hi / 2) lo = 0;
  if (hi < 0 && hi > lo / 2) hi = 0;
  const span = hi - lo || Math.abs(hi) || 1;
  const stap = Math.pow(10, Math.floor(Math.log10(span)));
  const rond = [1, 2, 5, 10].map((f) => f * stap).find((s) => span / s <= 10) || stap * 10;
  return { min: Math.floor(lo / rond) * rond, max: Math.ceil(hi / rond) * rond || rond };
}

/**
 * De effectieve waarde van het wisselende deel van een signaal, over het laatste stuk tot en met
 * index `i`: eerst het gemiddelde eraf (de gelijkspanning), dan de wortel uit het gemiddelde
 * kwadraat. Dat is wat een VU-achtige meter toont: geluid wisselt tussen −x en +x, het
 * gemiddelde zegt niets, de effectieve waarde zegt hoe hard het is. 300 ms is de traagheid van
 * een VU-meter. De tijdas mag ongelijkmatig zijn (ngspice): er wordt op tijd gewogen.
 * @param {ArrayLike<number>} tijd
 * @param {ArrayLike<number> | null | undefined} waarden
 * @param {number} i
 * @param {number} [venster] seconden
 * @returns {number | null}
 */
export function effectieveWaarde(tijd, waarden, i, venster = 0.3) {
  if (!waarden || !tijd || i < 1 || i >= waarden.length) return null;
  const vanaf = tijd[i] - venster;
  let duur = 0, som = 0, kwadraat = 0;
  for (let k = i; k > 0 && tijd[k] > vanaf; k--) {
    const dt = tijd[k] - tijd[k - 1], w = waarden[k];
    if (!(dt > 0) || !Number.isFinite(w)) continue;
    duur += dt; som += w * dt; kwadraat += w * w * dt;
  }
  if (!(duur > 0)) return null;
  const gemiddeld = som / duur;
  return Math.sqrt(Math.max(0, kwadraat / duur - gemiddeld * gemiddeld));
}

/**
 * Wat een display laat zien: de waarde in het formaat, op `cijfers` tekens (rechts uitgelijnd;
 * te lang wordt afgekapt).
 * @param {number|string|boolean|null|undefined} v
 * @param {{cijfers?: number, formaat?: "int"|"float1"|"float2"|"onoff"}} [opties]
 */
export function displayTekst(v, { cijfers = 4, formaat } = {}) {
  let t;
  if (v == null || (typeof v === "number" && !Number.isFinite(v))) t = "--";
  else if (typeof v === "boolean") t = v ? "ON" : "OFF";
  else if (typeof v === "string") t = v;
  else if (formaat === "float1") t = v.toFixed(1);
  else if (formaat === "float2") t = v.toFixed(2);
  else if (formaat === "onoff") t = v > 0 ? "ON" : "OFF";
  else t = String(Math.round(v));
  return t.length > cijfers ? t.slice(0, cijfers) : t.padStart(cijfers, " ");
}
