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
 * @typedef {{naam: string, soort: "knob" | "toggle", aan: string, omgekeerd?: boolean, uitleg: string}} PaneelControl
 *   `omgekeerd`: de potmeter geeft rechtsom minder; op het paneel is rechtsom altijd meer.
 * @typedef {{naam: string, richting: "in" | "uit", signaal: "audio" | "cv" | "gate", aan: string}} PaneelPoort
 * @typedef {{id: string, naam: string, breedte: number, hoogte: number,
 *   vakken: {naam: string, x: number, y: number, b: number, h: number}[],
 *   controls: Record<string, {x: number, y: number, maat?: "small" | "medium" | "large"}>,
 *   poorten?: Record<string, {x: number, y: number}>}} Front
 * @typedef {{id: string, naam: string, controls: Record<string, PaneelControl>, poorten: Record<string, PaneelPoort>, fronts: Front[]}} Paneel
 */

/** Het paneel van de stem (voorbeeld `stem`). De richting van elke knop is gemeten, zie panelen.test.js. */
export const STEM = /** @type {Paneel} */ ({
  id: "stem",
  naam: "Stem",
  controls: {
    attack: { naam: "Attack", soort: "knob", aan: "P1", uitleg: "Hoe lang de aanzet duurt" },
    decay: { naam: "Decay", soort: "knob", aan: "P2", uitleg: "Hoe lang het zakken naar sustain duurt" },
    sustain: { naam: "Sustain", soort: "knob", aan: "P3", omgekeerd: true, uitleg: "Hoe sterk de toon blijft zolang je een toets vasthoudt" },
    release: { naam: "Release", soort: "knob", aan: "P4", uitleg: "Hoe lang de toon uitsterft na het loslaten" },
    afsnijfrequentie: { naam: "Cutoff", soort: "knob", aan: "P7", omgekeerd: true, uitleg: "De afsnijfrequentie van het filter: rechtsom helderder" },
    resonantie: { naam: "Resonantie", soort: "knob", aan: "P8", uitleg: "Hoe sterk het filter rond de afsnijfrequentie zingt" },
    lfoSnelheid: { naam: "Snelheid", soort: "knob", aan: "P9", uitleg: "De snelheid van de LFO" },
    lfoAan: { naam: "Naar filter", soort: "toggle", aan: "S1", uitleg: "De LFO op de afsnijfrequentie; het mod wheel zet hoe diep" },
    schaal: { naam: "Schaal", soort: "knob", aan: "P5", omgekeerd: true, uitleg: "Afstellen: hoeveel hoger de toon wordt per volt" },
    stemming: { naam: "Stemming", soort: "knob", aan: "P6", omgekeerd: true, uitleg: "Afstellen: de toonhoogte" },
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
 * Het paneel dat bij een schema past: het eerste waarvan elke control en elke poort in het schema
 * terug te vinden is, op naam. Op naam en niet op id, zodat het ook klopt voor een stem die in een
 * project is gezet (daar krijgen de elementen andere id's).
 * @param {Record<string, any>} elements
 * @param {Iterable<string>} onderdelen de elementen van dit schema (`spiceBereik`)
 * @returns {{paneel: Paneel, controls: Record<string, string>, poorten: Record<string, string>} | null}
 *   `controls`: control → onderdeel; `poorten`: poort → het pootje van de aansluiting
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
    if ([...controls, ...poorten].every(([, id]) => id)) return { paneel, controls: Object.fromEntries(controls), poorten: Object.fromEntries(poorten) };
  }
  return null;
}

/** De stand van de knop op het paneel (0–1) bij de stand van de potmeter, en terug: dezelfde som. */
export const paneelStand = (/** @type {PaneelControl} */ control, /** @type {number} */ pos) => (control.omgekeerd ? 1 - pos : pos);
