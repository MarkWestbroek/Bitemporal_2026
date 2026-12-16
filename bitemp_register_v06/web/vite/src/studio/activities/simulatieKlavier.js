// @ts-check
/**
 * De logica van het schermtoetsenbord van de simulatie (Mark 17-12), los van het scherm: welke
 * toetsen waar liggen, welke letter welke noot is en welke noot er klinkt. Naar het voorbeeld van
 * het klavier in de MusicBrain-editor (`ScreenKeys.tsx`, `MidiSource.ts`).
 */

/**
 * De lettertoetsen, als halve tonen boven de eerste C van het klavier: de middelste rij is wit, de
 * rij erboven zwart. Op `code` (de plek op het toetsenbord), niet op de letter: zo blijft de vorm
 * van een klavier bij een andere indeling dan qwerty gelijk.
 */
export const LETTERS = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14,
};

/** Het laagste en hoogste octaaf waar het klavier kan beginnen: samen C0 tot en met C9 (CV −4 tot +5 V). */
export const OCTAAF_MIN = 0, OCTAAF_MAX = 7;
export const klemOctaaf = (/** @type {number} */ o) => Math.min(OCTAAF_MAX, Math.max(OCTAAF_MIN, Math.round(o)));

/** De midi-noot van de eerste toets (C4 = 60). */
export const eersteNoot = (/** @type {number} */ octaaf) => (octaaf + 1) * 12;

/** Een octaaf hoger (+1) of lager (−1) met + en −; `=` telt als + (dan hoeft Shift niet). Anders 0. */
export const octaafStap = (/** @type {string} */ key) => (key === "+" || key === "=" ? 1 : key === "-" || key === "_" ? -1 : 0);

/** De maten van het klavier in tekeneenheden. */
export const WIT_B = 24, WIT_H = 84, ZWART_B = 15, ZWART_H = 52;
const ZWARTE = new Set([1, 3, 6, 8, 10]);

/**
 * De toetsen van twee octaven en de C erboven.
 * @param {number} octaaf het octaaf van de eerste C
 * @returns {{noot: number, zwart: boolean, x: number, b: number, h: number, letter: string}[]}
 */
export function klavierToetsen(octaaf) {
  const basis = eersteNoot(octaaf);
  const letterVan = Object.fromEntries(Object.entries(LETTERS).map(([code, i]) => [i, code.slice(3)]));
  let wit = 0;
  return Array.from({ length: 25 }, (_, i) => {
    const zwart = ZWARTE.has(i % 12);
    const x = zwart ? wit * WIT_B - ZWART_B / 2 : wit++ * WIT_B;
    return { noot: basis + i, zwart, x, b: zwart ? ZWART_B : WIT_B, h: zwart ? ZWART_H : WIT_H, letter: letterVan[i] || "" };
  });
}

/** De toets op een plek (zwart ligt boven op wit), of null ernaast. */
export function toetsOp(/** @type {ReturnType<typeof klavierToetsen>} */ toetsen, /** @type {number} */ x, /** @type {number} */ y) {
  const raak = toetsen.filter((t) => x >= t.x && x < t.x + t.b && y >= 0 && y < t.h);
  return raak.find((t) => t.zwart) || raak[0] || null;
}

/**
 * Wat er ingedrukt is, over alle bronnen heen (muis, vingers, letters, midi), in de volgorde van
 * indrukken. Eén stem: de laatste klinkt; laat je die los, dan klinkt de vorige die je nog vasthoudt.
 */
export function maakStapel() {
  /** @type {{bron: string, noot: number}[]} */
  let lijst = [];
  const nu = () => (lijst.length ? lijst[lijst.length - 1].noot : null);
  return {
    nu,
    /** Een bron drukt een noot in (of wisselt van noot), of laat los (null). Geeft wat nu klinkt. */
    zet(/** @type {string} */ bron, /** @type {number|null} */ noot) {
      lijst = lijst.filter((x) => x.bron !== bron);
      if (noot != null) lijst.push({ bron, noot });
      return nu();
    },
    leeg() {
      lijst = [];
    },
  };
}

/** Is dit een veld waarin je typt? Een schuif of vinkje niet: na draaien aan een knop kun je doorspelen. */
export function isTypveld(/** @type {any} */ doel) {
  if (!doel) return false;
  if (doel.isContentEditable) return true;
  if (/^(TEXTAREA|SELECT)$/.test(doel.tagName || "")) return true;
  return doel.tagName === "INPUT" && !["range", "checkbox", "radio", "button"].includes(doel.type);
}
