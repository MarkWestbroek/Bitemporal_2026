// @ts-check
/**
 * opVlak — staat een tekst van een symbool op een gevuld vlak van dat symbool, of op het canvas?
 * In het donkere thema zijn de vlakken licht en is het canvas donker: de pinnaam in een chip heeft
 * dan een andere kleur nodig dan de naam ernaast (bevinding SIMSCH, 17-12).
 *
 * Bepaald op de plek en niet op de rol: een KiCad-symbool kan open zijn (dan staan de pinnamen op
 * het canvas), en de waarde kan juist in de chip staan.
 *
 * Puur. Kent de paden die Omnium zelf maakt (kicad/naarCoreModel.js, plaats.js): M, L, H, V, Z,
 * en een boog A met gelijke stralen, absoluut of relatief.
 */

/** Zoveel punten per boog; genoeg om te zien of een tekst erin staat. */
const STUKJES = 12;

/** Punten op een cirkelboog van `a` naar `b`, zonder `a`. */
function boogPunten(a, b, straal, groot, veeg) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const koorde = Math.hypot(dx, dy);
  if (!koorde || !straal) return [b];
  const r = Math.max(straal, koorde / 2);
  const h = Math.sqrt(Math.max(0, r * r - (koorde * koorde) / 4)) * (groot === veeg ? -1 : 1);
  const m = [(a[0] + b[0]) / 2 - (h * dy) / koorde, (a[1] + b[1]) / 2 + (h * dx) / koorde];
  const van = Math.atan2(a[1] - m[1], a[0] - m[0]);
  let delta = Math.atan2(b[1] - m[1], b[0] - m[0]) - van;
  if (veeg && delta < 0) delta += 2 * Math.PI;
  if (!veeg && delta > 0) delta -= 2 * Math.PI;
  return Array.from({ length: STUKJES }, (_, i) => {
    const hoek = van + (delta * (i + 1)) / STUKJES;
    return [m[0] + r * Math.cos(hoek), m[1] + r * Math.sin(hoek)];
  });
}

/**
 * De veelhoeken van een pad (per M een nieuwe).
 * @param {string} d
 * @returns {number[][][]}
 */
export function veelhoeken(d) {
  const uit = [];
  let punten = /** @type {number[][]} */ ([]);
  let p = [0, 0];
  for (const [, letter, rest] of String(d || "").matchAll(/([MLHVAZ])([^MLHVAZ]*)/gi)) {
    const g = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) || []).map(Number);
    const L = letter.toUpperCase();
    const rel = letter !== L;
    const plek = (x, y) => (rel ? [p[0] + x, p[1] + y] : [x, y]);
    if (L === "Z") p = punten[0] || p;
    else if (L === "H") for (const x of g) punten.push((p = [rel ? p[0] + x : x, p[1]]));
    else if (L === "V") for (const y of g) punten.push((p = [p[0], rel ? p[1] + y : y]));
    else if (L === "A") {
      for (let i = 0; i + 6 < g.length; i += 7) {
        const naar = plek(g[i + 5], g[i + 6]);
        punten.push(...boogPunten(p, naar, g[i], !!g[i + 3], !!g[i + 4]));
        p = naar;
      }
    } else {
      for (let i = 0; i + 1 < g.length; i += 2) {
        p = plek(g[i], g[i + 1]);
        if (L === "M" && i === 0) uit.push((punten = []));
        punten.push(p);
      }
    }
  }
  return uit.filter((v) => v.length > 2);
}

/** Ligt het punt in de veelhoek (even-oneven)? */
function ligtIn([x, y], v) {
  let binnen = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const [[ax, ay], [bx, by]] = [v[i], v[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) binnen = !binnen;
  }
  return binnen;
}

/** Per lijst van paden de veelhoeken van de gevulde vlakken: een symbool tekent vaak opnieuw. */
const _vlakken = new WeakMap();

/**
 * Staat het midden van de tekst op een gevuld vlak (`vul: "vlak"`) van het symbool?
 * @param {{d: string, vul: string}[]|undefined} paden
 * @param {{x: number, y: number, anker?: string, grootte?: number, staand?: boolean}} plek
 * @param {unknown} inhoud - de tekst die er staat (de lengte telt mee voor het midden)
 * @returns {boolean}
 */
export function staatOpVlak(paden, { x, y, anker = "start", grootte = 9, staand = false }, inhoud) {
  if (!paden?.length) return false;
  let vlakken = _vlakken.get(paden);
  if (!vlakken) _vlakken.set(paden, (vlakken = paden.filter((p) => p.vul === "vlak").flatMap((p) => veelhoeken(p.d))));
  const half = (String(inhoud ?? "").length * grootte * 0.62) / 2;
  const op = anker === "middle" ? 0 : anker === "end" ? -half : half;
  const midden = staand ? [x, y - op] : [x + op, y];
  return vlakken.some((v) => ligtIn(midden, v));
}
