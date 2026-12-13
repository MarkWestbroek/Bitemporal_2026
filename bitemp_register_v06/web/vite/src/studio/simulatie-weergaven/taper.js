// @ts-check
/**
 * taper — van een gebaar (knoppositie 0..1) naar een waarde, en terug: lineair, logaritmisch of
 * de "audio taper" van een volumeknop.
 *
 *   'lin'  v = min + (max−min)·t
 *   'log'  v = min·(max/min)^t          constante verhouding; vraagt min > 0
 *   'exp'  v = min + (max−min)·t²       de audio taper van een analoge volumepot
 *
 * Herkomst: overgenomen uit de MusicBrain-editor, `editor/src/modular-mb/taper.ts` (commit
 * 6f3eb6ce, 13-12-2026), van TypeScript naar JavaScript, zonder de afleiding uit control-id en
 * eenheid (die hoort bij MusicBrain-controls). Een eenmalige kopie: hij loopt bewust niet mee met
 * het origineel (notitie "Simulatieweergaven" §7).
 *
 * MIT License — Copyright (c) 2026 MusicBrain contributors. Permission is hereby granted, free of
 * charge, to any person obtaining a copy of this software and associated documentation files (the
 * "Software"), to deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
 * Software, and to permit persons to whom the Software is furnished to do so, subject to the
 * following conditions: The above copyright notice and this permission notice shall be included
 * in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT
 * WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.
 */

/** @typedef {"lin" | "log" | "exp"} Taper */
/** @typedef {{min: number, max: number, taper?: Taper}} TaperBereik */

const klem01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

/**
 * De curve die echt gebruikt kan worden: 'log' vraagt een bereik helemaal boven nul, anders
 * lineair (in plaats van NaN).
 * @param {TaperBereik} r
 * @returns {Taper}
 */
export function effectieveTaper(r) {
  const t = r.taper || "lin";
  if (t === "log" && !(r.min > 0 && r.max > r.min)) return "lin";
  return t;
}

/**
 * Knoppositie 0..1 → waarde; `t` buiten 0..1 wordt geklemd.
 * @param {number} t
 * @param {TaperBereik} r
 */
export function vanTaper(t, r) {
  const u = klem01(t);
  switch (effectieveTaper(r)) {
    case "log":
      return r.min * Math.pow(r.max / r.min, u);
    case "exp":
      return r.min + (r.max - r.min) * u * u;
    default:
      return r.min + (r.max - r.min) * u;
  }
}

/**
 * Waarde → knoppositie 0..1.
 * @param {number} v
 * @param {TaperBereik} r
 */
export function naarTaper(v, r) {
  const span = r.max - r.min;
  switch (effectieveTaper(r)) {
    case "log":
      if (!(v > 0)) return 0;
      return klem01(Math.log(v / r.min) / Math.log(r.max / r.min));
    case "exp":
      return span === 0 ? 0 : klem01(Math.sqrt(klem01((v - r.min) / span)));
    default:
      return span === 0 ? 0 : klem01((v - r.min) / span);
  }
}

/** Hoeveel octaven een log-bereik overspant; 0 bij de andere curves. @param {TaperBereik} r */
export function taperOctaven(r) {
  return effectieveTaper(r) === "log" ? Math.log2(r.max / r.min) : 0;
}

/** Sleepweg voor de hele slag, in pixels (zonder de fijnstand). */
export const KNOP_SLEEPWEG_PX = 120;
/** Pixels per octaaf onder de muis bij een log-knop. */
export const PX_PER_OCTAAF = 48;
/** Shift = een kwart van de snelheid. */
export const FIJN_FACTOR = 4;
/** Zoveel pixels deltaY telt als één klik van het wieltje. */
export const WIEL_KLIK_PX = 40;
/** De wijzerslag van een knop in graden (−135°..+135°). */
export const DRAAI_SLAG_GRADEN = 270;

/**
 * Hoeveel de knop per klik van het wieltje opschuift, in knoppositie: een halve toon op een
 * log-knop, anders een honderdste van de slag.
 * @param {TaperBereik} r
 * @param {boolean} [fijn]
 */
export function wielStap(r, fijn = false) {
  const oct = taperOctaven(r);
  const basis = oct > 0 ? 1 / 12 / oct : 1 / 100;
  return basis * (fijn ? 1 / FIJN_FACTOR : 1);
}

/** De sleepweg van deze knop in pixels. @param {TaperBereik} r */
export function sleepwegPx(r) {
  const oct = taperOctaven(r);
  if (oct <= 0) return KNOP_SLEEPWEG_PX;
  return Math.min(720, Math.max(240, Math.round(PX_PER_OCTAAF * oct)));
}

/**
 * Hoek in graden van een punt gezien vanuit het midden (0 = rechts, met de klok mee positief in
 * schermcoördinaten).
 */
export function hoekGraden(cx, cy, px, py) {
  return (Math.atan2(py - cy, px - cx) * 180) / Math.PI;
}

/** Het kleinste verschil van `vorige` naar `volgende` in graden, in (−180, 180]. */
export function draaiStap(vorige, volgende) {
  let d = volgende - vorige;
  while (d <= -180) d += 360;
  while (d > 180) d -= 360;
  return d;
}
