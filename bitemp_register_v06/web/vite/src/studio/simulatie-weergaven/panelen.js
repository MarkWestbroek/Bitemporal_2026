// @ts-check
/**
 * panelen — het paneel van een module: wat een speler ziet en bedient, los van het schema erachter
 * (notitie "Speel en verander patch", stap 1; Mark 17-12). Een paneel noemt zijn controls en poorten
 * bij wat ze doen (attack, afsnijfrequentie); `aan` zegt welk onderdeel of welke aansluiting van het
 * schema dat realiseert. Het schema weet niets van het paneel.
 *
 * Een paneel heeft fronts: een keuze uit de controls met een eigen indeling, in millimeters (zoals
 * in MusicBrain). Een front bewaart geen standen; draaien verandert de stand van het onderdeel.
 *
 * Nog zonder eigen modeltaal: de panelen staan hier in code. Het profiel Paneel (stap 3 van de
 * notitie) neemt deze begrippen over.
 */

/**
 * @typedef {{eenheid: "s" | "Hz" | "oct/V", verloop: "lin" | "log" | "periode", punten: number[], wat: string}} Waarden
 *   Wat de knop in het echt doet: gemeten met de live motor, op gelijke afstanden van helemaal links tot
 *   helemaal rechts. `verloop`: hoe het tussen twee punten loopt (`periode`: de periode loopt recht, zoals
 *   bij een oscillator met een potmeter in de weerstand). `wat`: wat er gemeten is.
 */
/**
 * @typedef {{naam: string, soort: "knob" | "slider" | "toggle" | "switch" | "button" | "led" | "display" | "meter", aan: string, omgekeerd?: boolean, afstellen?: boolean, uitleg: string, waarden?: Waarden}} PaneelControl
 *   `omgekeerd`: de potmeter geeft rechtsom minder; op het paneel is rechtsom altijd meer.
 *   `afstellen`: hoort bij het instrument en niet bij een klank; een patch laat hem met rust.
 * @typedef {{naam: string, richting: "in" | "uit", signaal: "audio" | "cv" | "gate", aan: string}} PaneelPoort
 * @typedef {{id: string, naam: string, breedte: number, hoogte: number,
 *   vakken: {naam: string, x: number, y: number, b: number, h: number}[],
 *   controls: Record<string, {x: number, y: number, maat?: "small" | "medium" | "large"}>,
 *   poorten?: Record<string, {x: number, y: number}>}} Front
 * @typedef {{id: string, naam: string, gemetenBij?: string, controls: Record<string, PaneelControl>, poorten: Record<string, PaneelPoort>, fronts: Front[]}} Paneel
 *   `gemetenBij`: de vingerafdruk van het schema waar de `waarden` voor gelden
 */

/** Het paneel van de stem (voorbeeld `stem`). De richting van elke knop is gemeten, zie panelen.test.js. */
export const STEM = /** @type {Paneel} */ ({
  id: "stem",
  naam: "Stem",
  gemetenBij: "6bdd0217",
  controls: {
    attack: { naam: "Attack", soort: "knob", aan: "P1", uitleg: "Hoe lang de aanzet duurt", waarden: { eenheid: "s", verloop: "lin", wat: "tot de top", punten: [0.0023, 0.1106, 0.2186, 0.3256, 0.4323, 0.5421, 0.6509, 0.7589, 0.8659, 0.9721, 1.077] } },
    decay: { naam: "Decay", soort: "knob", aan: "P2", uitleg: "Hoe lang het zakken naar sustain duurt", waarden: { eenheid: "s", verloop: "lin", wat: "tot er nog een tiende van het verschil met sustain over is", punten: [0.0084, 0.5109, 0.9756, 1.406, 1.803, 2.1646, 2.486, 2.765, 3.003, 3.203, 3.37] } },
    sustain: { naam: "Sustain", soort: "knob", aan: "P3", omgekeerd: true, uitleg: "Hoe sterk de toon blijft zolang je een toets vasthoudt" },
    release: { naam: "Release", soort: "knob", aan: "P4", uitleg: "Hoe lang de toon uitsterft na het loslaten", waarden: { eenheid: "s", verloop: "lin", wat: "tot er nog een tiende over is", punten: [0.007, 0.4577, 0.896, 1.318, 1.726, 2.118, 2.498, 2.864, 3.218, 3.561, 3.889] } },
    afsnijfrequentie: { naam: "Cutoff", soort: "knob", aan: "P7", omgekeerd: true, uitleg: "De afsnijfrequentie van het filter: rechtsom helderder", waarden: { eenheid: "Hz", verloop: "log", wat: "zonder modulatie, met niets op CUTOFF", punten: [79.5, 141.1, 242.6, 405.9, 667.8, 1089, 1777, 2923, 4892, 8410, 1.493e+04] } },
    resonantie: { naam: "Resonantie", soort: "knob", aan: "P8", uitleg: "Hoe sterk het filter rond de afsnijfrequentie zingt" },
    lfoSnelheid: { naam: "Snelheid", soort: "knob", aan: "P9", uitleg: "De snelheid van de LFO", waarden: { eenheid: "Hz", verloop: "periode", wat: "één zwaai van de LFO", punten: [0.504, 0.558, 0.626, 0.713, 0.827, 0.985, 1.219, 1.597, 2.314, 4.205, 21.9] } },
    lfoAan: { naam: "Naar filter", soort: "toggle", aan: "S1", uitleg: "De LFO op de afsnijfrequentie; het mod wheel zet hoe diep" },
    schaal: { naam: "Schaal", soort: "knob", aan: "P5", omgekeerd: true, afstellen: true, uitleg: "Afstellen: hoeveel hoger de toon wordt per volt", waarden: { eenheid: "oct/V", verloop: "lin", wat: "hoger per volt (hoort 1 octaaf te zijn)", punten: [0.8192, 0.8458, 0.8717, 0.8983, 0.9258, 0.9525, 0.9792, 1.005, 1.032, 1.058, 1.085] } },
    stemming: { naam: "Stemming", soort: "knob", aan: "P6", omgekeerd: true, afstellen: true, uitleg: "Afstellen: de toonhoogte", waarden: { eenheid: "Hz", verloop: "log", wat: "de toon bij CV 0 V (C4 hoort 261,6 Hz te zijn)", punten: [103.3, 126.7, 154.9, 188.7, 229.4, 278.4, 337.9, 410.4, 499.6, 610.1, 746.7] } },
  },
  poorten: {
    gate: { naam: "GATE", richting: "in", signaal: "gate", aan: "GATE" },
    cv: { naam: "CV", richting: "in", signaal: "cv", aan: "CV" },
    cutoff: { naam: "CUTOFF", richting: "in", signaal: "cv", aan: "CUTOFF" },
    mod: { naam: "MOD", richting: "in", signaal: "cv", aan: "MOD" },
    uit: { naam: "UIT", richting: "uit", signaal: "audio", aan: "UIT" },
  },
  fronts: [
    {
      id: "spelen", naam: "Spelen", breedte: 170, hoogte: 44,
      vakken: [
        { naam: "Filter", x: 3, y: 3, b: 48, h: 38 },
        { naam: "Envelop", x: 54, y: 3, b: 72, h: 38 },
        { naam: "LFO", x: 129, y: 3, b: 38, h: 38 },
      ],
      controls: {
        afsnijfrequentie: { x: 16, y: 21, maat: "large" }, resonantie: { x: 38, y: 21, maat: "large" },
        attack: { x: 64, y: 21 }, decay: { x: 81.5, y: 21 }, sustain: { x: 99, y: 21 }, release: { x: 116.5, y: 21 },
        lfoSnelheid: { x: 139, y: 21 }, lfoAan: { x: 156, y: 21 },
      },
    },
    {
      id: "alles", naam: "Alles", breedte: 170, hoogte: 78,
      vakken: [
        { naam: "Filter", x: 3, y: 3, b: 48, h: 38 },
        { naam: "Envelop", x: 54, y: 3, b: 72, h: 38 },
        { naam: "LFO", x: 129, y: 3, b: 38, h: 38 },
        { naam: "Afstellen", x: 3, y: 44, b: 48, h: 31 },
        { naam: "Aansluitingen", x: 54, y: 44, b: 113, h: 31 },
      ],
      controls: {
        afsnijfrequentie: { x: 16, y: 21, maat: "large" }, resonantie: { x: 38, y: 21, maat: "large" },
        attack: { x: 64, y: 21 }, decay: { x: 81.5, y: 21 }, sustain: { x: 99, y: 21 }, release: { x: 116.5, y: 21 },
        lfoSnelheid: { x: 139, y: 21 }, lfoAan: { x: 156, y: 21 },
        schaal: { x: 16, y: 58, maat: "small" }, stemming: { x: 38, y: 58, maat: "small" },
      },
      poorten: { gate: { x: 66, y: 58 }, cv: { x: 87, y: 58 }, cutoff: { x: 108, y: 58 }, mod: { x: 129, y: 58 }, uit: { x: 154, y: 58 } },
    },
  ],
});

export const PANELEN = [STEM];

/**
 * Een korte vingerafdruk van de onderdelen en hun waarden (R22 = 1.5k). Verandert er één, dan kloppen de
 * gemeten waarden van het paneel misschien niet meer. De bedrading telt niet mee.
 * @param {Record<string, any>} elements
 * @param {Iterable<string>} onderdelen
 */
export function vingerafdruk(elements, onderdelen) {
  const regels = [];
  for (const id of onderdelen) if (elements[id]?.data?.waarde) regels.push(`${elements[id].naam}=${elements[id].data.waarde}`);
  let h = 0x811c9dc5; // FNV-1a
  for (const t of regels.sort().join(";")) h = Math.imul(h ^ /** @type {number} */ (t.codePointAt(0)), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** De echte waarde bij een stand van de knop (0–1), tussen de gemeten punten in. */
export function waardeBij(/** @type {Waarden} */ { punten, verloop }, /** @type {number} */ stand) {
  const t = Math.min(1, Math.max(0, stand)) * (punten.length - 1), i = Math.min(punten.length - 2, Math.floor(t)), d = t - i;
  const [a, b] = [punten[i], punten[i + 1]];
  if (verloop === "log") return a * (b / a) ** d;
  if (verloop === "periode") return 1 / (1 / a + d * (1 / b - 1 / a));
  return a + d * (b - a);
}

/** Een waarde met haar eenheid: "542 ms", "2,16 s", "0,99 Hz", "1,09 kHz", "0,953 oct/V". */
export function waardeTekst(/** @type {Waarden} */ waarden, /** @type {number} */ stand) {
  const x = waardeBij(waarden, stand);
  const g = (/** @type {number} */ y) => String(Number(y.toPrecision(3))).replace(".", ",");
  if (waarden.eenheid === "s") return x < 0.9995 ? `${g(x * 1000)} ms` : `${g(x)} s`;
  if (waarden.eenheid === "Hz") return x < 999.5 ? `${g(x)} Hz` : `${g(x / 1000)} kHz`;
  return `${g(x)} ${waarden.eenheid}`;
}

/**
 * Het paneel dat bij een schema past: het eerste waarvan elke control en elke poort in het schema
 * terug te vinden is, op naam. Op naam en niet op id, zodat het ook klopt voor een stem die in een
 * project is gezet (daar krijgen de elementen andere id's).
 * @param {Record<string, any>} elements
 * @param {Iterable<string>} onderdelen de elementen van dit schema (`spiceBereik`)
 * @returns {{paneel: Paneel, controls: Record<string, string>, poorten: Record<string, string>, gemeten: boolean} | null}
 *   `controls`: control → onderdeel; `poorten`: poort → het pootje van de aansluiting; `gemeten`: kloppen de
 *   `waarden` van het paneel voor dit schema (dezelfde onderdelen met dezelfde waarden)?
 */
export function paneelVoor(elements, onderdelen) {
  /** @type {Map<string, string>} */
  const regelaars = new Map(), aansluitingen = new Map();
  for (const id of onderdelen) {
    const e = elements[id], ouder = elements[e?.data?.randVan];
    if (!e) continue;
    if (["potmeter", "dubbelepotmeter", "schakelaar"].includes(e.elementType)) regelaars.set(e.naam, id);
    else if (e.elementType === "pootje" && ["stekker", "aansluiting"].includes(ouder?.elementType)) aansluitingen.set(String(ouder.naam).toUpperCase(), id);
  }
  for (const paneel of PANELEN) {
    const controls = Object.entries(paneel.controls).map(([k, c]) => [k, regelaars.get(c.aan)]);
    const poorten = Object.entries(paneel.poorten).map(([k, p]) => [k, aansluitingen.get(p.aan)]);
    if ([...controls, ...poorten].every(([, id]) => id)) return { paneel, controls: Object.fromEntries(controls), poorten: Object.fromEntries(poorten), gemeten: !!paneel.gemetenBij && paneel.gemetenBij === vingerafdruk(elements, onderdelen) };
  }
  return null;
}

/** De stand van de knop op het paneel (0–1) bij de stand van de potmeter, en terug: dezelfde som. */
export const paneelStand = (/** @type {PaneelControl} */ control, /** @type {number} */ pos) => (control.omgekeerd ? 1 - pos : pos);
