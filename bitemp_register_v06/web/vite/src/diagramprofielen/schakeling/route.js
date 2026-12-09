// @ts-check
/**
 * route — hoe een draad loopt (alleen weergave, pure meetkunde). Een schema heeft haakse draden:
 * een draad verlaat een pootje in de richting van dat pootje en maakt zo min mogelijk hoeken.
 *
 *  - `routeTussen`: de draad tussen twee pootjes (een net met twee aansluitingen): recht, een L of
 *    een Z. Het punt van het net ligt óp die draad (`puntOpRoute`).
 *  - `knikNaarPunt`: de draad van een pootje naar een punt dat vastligt (de stip van een net met
 *    drie of meer aansluitingen, een symbool, een label): recht of één hoek.
 *
 * Nog niet: om onderdelen heen leggen (plan "Draden leggen", stap 3).
 */

const RASTER = 10;
const opRaster = (v) => Math.round(v / RASTER) * RASTER;
const gelijk = (a, b) => Math.abs(a - b) < 0.5;
/** Hoe ver een draad naar buiten gaat voor hij omkeert (twee rasterstappen). */
const UIT = 2 * RASTER;

/** @typedef {{x: number, y: number}} Punt */
/** @typedef {{x: number, y: number}|null} Richting - eenheidsvector langs een as, of null (elke kant) */

/** Hoe goed het stuk van `van` naar `naar` bij de richting past: 0 mee, 3 dwars, 20 ertegenin. */
function straf(van, naar, richting) {
  if (!richting) return 0;
  const dx = naar.x - van.x;
  const dy = naar.y - van.y;
  const mee = dx * richting.x + dy * richting.y;
  if (gelijk(dx, 0) && gelijk(dy, 0)) return 0;
  return mee > 0.5 ? 0 : mee < -0.5 ? 20 : 3;
}

/** Haal punten weg die op een rechte lijn tussen hun buren liggen, of dubbel zijn. */
function ruimOp(punten) {
  const uit = [];
  for (const p of punten) {
    const v = uit[uit.length - 1];
    if (v && gelijk(v.x, p.x) && gelijk(v.y, p.y)) continue;
    const vv = uit[uit.length - 2];
    if (vv && ((gelijk(vv.x, v.x) && gelijk(v.x, p.x)) || (gelijk(vv.y, v.y) && gelijk(v.y, p.y)))) uit.pop();
    uit.push(p);
  }
  return uit;
}

/**
 * De draad tussen twee pootjes.
 * @param {Punt} pa @param {Richting} da - het eerste pootje en de kant waar het uit zijn onderdeel steekt
 * @param {Punt} pb @param {Richting} db
 * @returns {Punt[]} de punten van de draad, van `pa` tot en met `pb`
 */
export function routeTussen(pa, da, pb, db) {
  const opLijn = gelijk(pa.x, pb.x) || gelijk(pa.y, pb.y);
  const mx = opRaster((pa.x + pb.x) / 2);
  const my = opRaster((pa.y + pb.y) / 2);
  // Op één lijn: recht, tenzij de draad dan langs de rand van een onderdeel loopt (dan een U).
  const kandidaten = opLijn ? [[pa, pb]] : [
    [pa, { x: pb.x, y: pa.y }, pb],
    [pa, { x: pa.x, y: pb.y }, pb],
    [pa, { x: mx, y: pa.y }, { x: mx, y: pb.y }, pb],
    [pa, { x: pa.x, y: my }, { x: pb.x, y: my }, pb],
  ];
  // Een U: beide pootjes wijzen dezelfde kant op (of van het andere af). De draad gaat eerst een
  // stukje naar buiten en keert dan om, in plaats van langs de rand van het onderdeel te lopen.
  for (const r of [da, db]) {
    if (r?.x) {
      const ux = r.x < 0 ? Math.min(pa.x, pb.x) - UIT : Math.max(pa.x, pb.x) + UIT;
      kandidaten.push([pa, { x: ux, y: pa.y }, { x: ux, y: pb.y }, pb]);
    } else if (r?.y) {
      const uy = r.y < 0 ? Math.min(pa.y, pb.y) - UIT : Math.max(pa.y, pb.y) + UIT;
      kandidaten.push([pa, { x: pa.x, y: uy }, { x: pb.x, y: uy }, pb]);
    }
  }
  // Een omweg: beide pootjes eerst een stukje naar buiten, daartussen een L. Voor pootjes die
  // van elkaar af wijzen; anders zou de draad door een van de twee onderdelen lopen.
  if (da && db) {
    const a1 = { x: pa.x + da.x * UIT, y: pa.y + da.y * UIT };
    const b1 = { x: pb.x + db.x * UIT, y: pb.y + db.y * UIT };
    kandidaten.push([pa, a1, { x: b1.x, y: a1.y }, b1, pb], [pa, a1, { x: a1.x, y: b1.y }, b1, pb]);
    kandidaten.push([pa, a1, { x: a1.x, y: my }, { x: b1.x, y: my }, b1, pb], [pa, a1, { x: mx, y: a1.y }, { x: mx, y: b1.y }, b1, pb]);
  }
  let beste = kandidaten[0];
  let laagste = Infinity;
  for (const ruw of kandidaten) {
    const k = ruimOp(ruw);
    const score = straf(k[0], k[1], da) + straf(k[k.length - 1], k[k.length - 2], db) + (k.length - 2);
    if (score < laagste) [beste, laagste] = [k, score];
  }
  return beste;
}

/**
 * Waar het punt van het net op de draad ligt: op de hoek van een L, anders midden op het
 * middelste stuk. Geeft ook wat er aan weerszijden overblijft: de knikken van de twee draden.
 * @param {Punt[]} route - van het eerste pootje tot en met het tweede
 * @returns {{punt: Punt, knikkenA: Punt[], knikkenB: Punt[]}} knikken van pootje naar punt
 */
export function puntOpRoute(route) {
  const binnen = route.slice(1, -1);
  if (binnen.length === 1) return { punt: binnen[0], knikkenA: [], knikkenB: [] };
  const i = Math.floor((route.length - 2) / 2);
  const [p, q] = [route[i], route[i + 1]];
  const punt = gelijk(p.x, q.x) ? { x: p.x, y: opRaster((p.y + q.y) / 2) } : { x: opRaster((p.x + q.x) / 2), y: p.y };
  return { punt, knikkenA: route.slice(1, i + 1), knikkenB: route.slice(i + 1, -1).reverse() };
}

/**
 * De draad van een pootje naar een punt dat vastligt: recht als ze op één lijn liggen, anders
 * één hoek, zo dat de draad het pootje in zijn eigen richting verlaat.
 * @param {Punt} pen @param {Richting} richting @param {Punt} punt
 * @returns {Punt[]} de knikken (nul of één)
 */
export function knikNaarPunt(pen, richting, punt) {
  if (gelijk(pen.x, punt.x) || gelijk(pen.y, punt.y)) return [];
  const a = { x: punt.x, y: pen.y };
  const b = { x: pen.x, y: punt.y };
  return [straf(pen, a, richting) <= straf(pen, b, richting) ? a : b];
}
