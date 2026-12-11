// @ts-check
/**
 * router — draden om onderdelen heen leggen (alleen weergave, pure meetkunde; plan "Draden
 * leggen", stap 3). Het diagram wordt een veld van cellen van 10 px (het raster van de symbolen).
 * Een draad zoekt daarin de goedkoopste haakse weg:
 *
 *  - een **onderdeel** (en een aarde- of voedingssymbool) is dicht: een draad gaat eromheen;
 *  - een draad van een **ander net** mag je haaks kruisen (kruisen = geen verbinding), maar je
 *    loopt er niet overheen, je buigt er niet op af en je komt niet op zijn hoeken of zijn stip;
 *  - een hoek kost meer dan een stukje omlopen, vlak langs een onderdeel lopen kost iets.
 *
 * Een net met drie of meer aansluitingen wordt een **boom** (`legBoom`): elk volgend pootje zoekt
 * de kortste weg naar wat er van het net al ligt. Elke draad loopt in het model van zijn pootje
 * naar het ene punt van het net; op het schema volgt hij daarvoor de boom, zodat draden van
 * hetzelfde net over elkaar liggen (één draad voor het oog).
 */

const R = 10;
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const HOEK = 4; // een hoek
const KRUIS = 6; // een draad van een ander net kruisen
const LANGS = 2; // een cel vlak naast een onderdeel
const NAAST = 3; // een cel pal naast een draad van een ander net die dezelfde kant op loopt
const OP_TWEE = 3; // idem, met één cel ertussen: mag (de pootjes van een chip staan zo), maar ruimer leest beter (Mark 11-12)
const ELDERS = 2; // op de boom uitkomen naast het punt van het net (een aftakking zonder stip)
const STER = 30; // idem, als de gebruiker het punt zelf heeft neergezet: de draden komen daar samen
const VIERSPRONG = 3; // uitkomen waar al drie takken samenkomen: mag (er staat een stip), liever niet

/** @typedef {{x: number, y: number}} Punt */
/** @typedef {{x: number, y: number}|null} Richting */
/** @typedef {{punt: Punt, richting?: Richting}} Aansluitpunt */
/** @typedef {ReturnType<typeof maakVeld>} Veld */

const richtingNr = (r) => (!r ? -1 : r.x > 0 ? 0 : r.x < 0 ? 2 : r.y > 0 ? 1 : r.y < 0 ? 3 : -1);
const haaks = (a, b) => Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5;

/**
 * Het veld waarin draden gelegd worden.
 * @param {{obstakels?: {x: number, y: number, w: number, h: number}[], draden?: Punt[][], punten?: Punt[], rand?: number}} invoer
 *   `obstakels`: de vlakken van onderdelen en symbolen; `draden`: de draden van andere netten
 *   (van pootje tot en met het punt van hun net); `punten`: wat verder binnen het veld moet
 *   vallen (de pootjes en het punt van het eigen net); `stippen`: punten van andere netten
 *   waar geen draad overheen mag, ook als hun draad niet meetelt; `rand`: vrije cellen rondom.
 */
export function maakVeld({ obstakels = [], draden = [], punten = [], stippen = [], rand = 8 }) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const neem = (x, y) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const o of obstakels) (neem(o.x, o.y), neem(o.x + o.w, o.y + o.h));
  for (const p of [...punten, ...stippen, ...draden.flat()]) neem(p.x, p.y);
  if (x0 === Infinity) [x0, y0, x1, y1] = [0, 0, 0, 0];
  const ox = Math.floor(x0 / R) - rand;
  const oy = Math.floor(y0 / R) - rand;
  const B = Math.ceil(x1 / R) + rand - ox + 1;
  const H = Math.ceil(y1 / R) + rand - oy + 1;
  const dicht = new Uint8Array(B * H);
  const langs = new Uint8Array(B * H);
  const bezet = new Uint8Array(B * H); // 1 = draad ligt horizontaal, 2 = verticaal, 4 = hoek, eind of stip
  const nr = (p) => (Math.round(p.y / R) - oy) * B + (Math.round(p.x / R) - ox);
  for (const o of obstakels) {
    const [a, b, c, e] = [Math.ceil(o.x / R - 1e-6) - ox, Math.floor((o.x + o.w) / R + 1e-6) - ox, Math.ceil(o.y / R - 1e-6) - oy, Math.floor((o.y + o.h) / R + 1e-6) - oy];
    for (let y = c - 1; y <= e + 1; y++) {
      for (let x = a - 1; x <= b + 1; x++) {
        if (x < 0 || y < 0 || x >= B || y >= H) continue;
        if (x >= a && x <= b && y >= c && y <= e) dicht[y * B + x] = 1;
        else langs[y * B + x] = 1;
      }
    }
  }
  for (const draad of draden) {
    for (let i = 0; i + 1 < draad.length; i++) {
      const [p, q] = [draad[i], draad[i + 1]];
      if (!haaks(p, q)) continue; // een scheve draad (handwerk, of een pootje naast het raster) telt niet mee
      const [a, b] = [nr(p), nr(q)];
      const stap = Math.abs(p.y - q.y) < 0.5 ? 1 : B;
      for (let c = Math.min(a, b) + stap; c < Math.max(a, b); c += stap) bezet[c] |= stap === 1 ? 1 : 2;
      bezet[a] |= 4;
      bezet[b] |= 4;
    }
  }
  // Losse punten van andere netten (een pootje, een label) waar geen draad overheen mag.
  for (const p of stippen) bezet[nr(p)] |= 4;
  return { B, H, ox, oy, dicht, langs, bezet, nr, punt: (/** @type {number} */ c) => ({ x: ((c % B) + ox) * R, y: (Math.floor(c / B) + oy) * R }) };
}

/** Een kleine binaire hoop op (kosten, waarde). */
function hoop() {
  /** @type {number[]} */ const k = [];
  /** @type {number[]} */ const v = [];
  return {
    get leeg() {
      return !k.length;
    },
    erin(kosten, waarde) {
      let i = k.length;
      k.push(kosten);
      v.push(waarde);
      while (i > 0) {
        const o = (i - 1) >> 1;
        if (k[o] <= k[i]) break;
        [k[o], k[i], v[o], v[i]] = [k[i], k[o], v[i], v[o]];
        i = o;
      }
    },
    eruit() {
      const uit = v[0];
      const [lk, lv] = [/** @type {number} */ (k.pop()), /** @type {number} */ (v.pop())];
      if (k.length) {
        k[0] = lk;
        v[0] = lv;
        let i = 0;
        for (;;) {
          const [l, r] = [2 * i + 1, 2 * i + 2];
          let m = i;
          if (l < k.length && k[l] < k[m]) m = l;
          if (r < k.length && k[r] < k[m]) m = r;
          if (m === i) break;
          [k[m], k[i], v[m], v[i]] = [k[i], k[m], v[i], v[m]];
          i = m;
        }
      }
      return uit;
    },
  };
}

/**
 * De goedkoopste weg van een cel naar een van de doelen (A* op cel × richting).
 * @param {Veld} veld
 * @param {number} start - de cel waar de draad begint (mag dicht zijn: een pootje)
 * @param {number} uit - de richting waarin de draad vertrekt (0–3), of -1 voor elke kant
 * @param {Map<number, {kosten: number, in: number}>} doelen - per doelcel wat uitkomen daar extra
 *   kost, en de richting waarin de draad moet aankomen (-1: elke)
 * @returns {number[]|null} de cellen van start tot en met het doel
 */
function zoek(veld, start, uit, doelen) {
  const { B, H, dicht, langs, bezet } = veld;
  if (!doelen.size) return null;
  let [dx0, dy0, dx1, dy1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of doelen.keys()) {
    dx0 = Math.min(dx0, c % B);
    dx1 = Math.max(dx1, c % B);
    dy0 = Math.min(dy0, Math.floor(c / B));
    dy1 = Math.max(dy1, Math.floor(c / B));
  }
  const schat = (c) => Math.max(0, dx0 - (c % B), (c % B) - dx1) + Math.max(0, dy0 - Math.floor(c / B), Math.floor(c / B) - dy1);
  const g = new Float32Array(B * H * 4).fill(Infinity);
  const van = new Int32Array(B * H * 4).fill(-1);
  const open = hoop();
  const stap = (cel, r, nr, kosten, vorige) => {
    const x = (cel % B) + DX[nr];
    const y = Math.floor(cel / B) + DY[nr];
    if (x < 0 || y < 0 || x >= B || y >= H) return;
    const n = y * B + x;
    const doel = doelen.get(n);
    let k = kosten + 1 + (r >= 0 && r !== nr ? HOEK : 0);
    if (doel) {
      if (doel.in >= 0 && doel.in !== nr) return;
      k += doel.kosten;
    } else {
      if (dicht[n] || bezet[n] & 4 || bezet[n] & (nr % 2 ? 2 : 1)) return;
      k += (bezet[n] ? KRUIS : 0) + langs[n] * LANGS;
      // Twee netten pal naast elkaar lezen als één dikke draad: houd een cel afstand.
      const [zij, as] = nr % 2 ? [1, 2] : [B, 1];
      if ((x > 0 && y > 0 && bezet[n - zij] & as) || (x < B - 1 && y < H - 1 && bezet[n + zij] & as)) k += NAAST;
      else if ((x > 1 && y > 1 && bezet[n - 2 * zij] & as) || (x < B - 2 && y < H - 2 && bezet[n + 2 * zij] & as)) k += OP_TWEE;
    }
    const s = n * 4 + nr;
    if (k >= g[s]) return;
    g[s] = k;
    van[s] = vorige;
    open.erin(k + schat(n), s);
  };
  for (let nr = 0; nr < 4; nr++) if (uit < 0 || uit === nr) stap(start, -1, nr, 0, -1);
  const klaar = new Uint8Array(B * H * 4);
  while (!open.leeg) {
    const s = open.eruit();
    if (klaar[s]) continue;
    klaar[s] = 1;
    const [cel, r] = [s >> 2, s & 3];
    if (doelen.has(cel)) {
      const pad = [cel];
      for (let t = van[s]; t >= 0; t = van[t]) pad.push(t >> 2);
      pad.push(start);
      return pad.reverse();
    }
    for (let nr = 0; nr < 4; nr++) {
      if (nr === (r + 2) % 4) continue; // niet omkeren
      if (bezet[cel] && nr !== r) continue; // op een andere draad buig je niet af
      stap(cel, r, nr, g[s], s);
    }
  }
  return null;
}

/**
 * Een pootje dat niet precies op de rand van zijn onderdeel ligt (een geïmporteerd symbool is
 * ruimer dan zijn tekening): de cellen van het pootje recht naar buiten tot de laatste die nog
 * dicht is. Daar begint (of eindigt) het zoeken.
 * @returns {number[]} van het pootje tot en met die laatste cel (minstens het pootje zelf)
 */
function uitloop(veld, cel, uit) {
  const pad = [cel];
  if (uit < 0) return pad;
  const { B, H, dicht } = veld;
  for (let i = 0; i < 8; i++) {
    const c = pad[pad.length - 1];
    const [x, y] = [(c % B) + DX[uit], Math.floor(c / B) + DY[uit]];
    if (x < 0 || y < 0 || x >= B || y >= H || !dicht[y * B + x]) break;
    pad.push(y * B + x);
  }
  return pad;
}

/** `zoek` vanaf een pootje, met zijn uitloop ervoor. */
function zoekVanaf(veld, cel, uit, doelen) {
  const begin = uitloop(veld, cel, uit);
  const pad = zoek(veld, begin[begin.length - 1], uit, doelen);
  return pad ? [...begin.slice(0, -1), ...pad] : null;
}

/** Het doel "dit pootje": de cel waar de draad aankomt, en de cellen vandaar tot het pootje. */
function doelPootje(veld, cel, uit) {
  const eind = uitloop(veld, cel, uit);
  return { cel: eind[eind.length - 1], in: uit < 0 ? -1 : (uit + 2) % 4, staart: eind.slice(0, -1).reverse() };
}

/** Van cellen naar de punten van de draad: alleen begin, hoeken en eind. */
function hoekpunten(veld, cellen) {
  const uit = [];
  for (let i = 0; i < cellen.length; i++) {
    if (i > 0 && i + 1 < cellen.length && cellen[i] - cellen[i - 1] === cellen[i + 1] - cellen[i]) continue;
    uit.push(veld.punt(cellen[i]));
  }
  return uit;
}

/**
 * Wat een draad langs deze punten kost (dezelfde regels als `zoek`), of Infinity als hij zo niet
 * mag liggen. Begin en eind (de pootjes) tellen niet mee.
 */
function kostenVan(veld, punten) {
  const { B, dicht, langs, bezet } = veld;
  let k = (punten.length - 2) * HOEK;
  for (let i = 0; i + 1 < punten.length; i++) {
    const [a, b] = [veld.nr(punten[i]), veld.nr(punten[i + 1])];
    if (a === b) continue;
    const liggend = Math.floor(a / B) === Math.floor(b / B);
    if (!liggend && a % B !== b % B) return Infinity;
    const stap = (liggend ? 1 : B) * (b > a ? 1 : -1);
    for (let c = a; ; c += stap) {
      const eind = (c === a && i === 0) || (c === b && i === punten.length - 2);
      const hoek = !eind && (c === a || c === b);
      if (!eind) {
        if (dicht[c] || bezet[c] & 4 || bezet[c] & (liggend ? 1 : 2) || (hoek && bezet[c])) return Infinity;
        if (c !== a) {
          const [zij, as] = liggend ? [B, 1] : [1, 2];
          k += 1 + (bezet[c] ? KRUIS : 0) + langs[c] * LANGS + ((bezet[c - zij] || 0) & as || (bezet[c + zij] || 0) & as ? NAAST : 0);
        }
      } else if (c !== a) k += 1;
      if (c === b) break;
    }
  }
  return k;
}

/**
 * Een Z (twee hoeken) met het middenstuk waar de zoeker het toevallig legde: schuif het naar het
 * midden tussen de twee pootjes als dat niets extra kost. Zo ligt de draad symmetrisch.
 */
function centreer(veld, punten) {
  if (punten.length !== 4) return punten;
  const [a, p, q, b] = punten;
  const staand = Math.abs(p.x - q.x) < 0.5;
  const m = Math.round((staand ? a.x + b.x : a.y + b.y) / 2 / R) * R;
  const anders = staand ? [a, { x: m, y: a.y }, { x: m, y: b.y }, b] : [a, { x: a.x, y: m }, { x: b.x, y: m }, b];
  if (!haaks(a, anders[1]) || !haaks(anders[2], b)) return punten;
  // Alleen als het middenstuk tussen de pootjes blijft (anders keert de draad om bij een pootje).
  const tussen = staand ? (m - a.x) * (b.x - m) > 0 : (m - a.y) * (b.y - m) > 0;
  return tussen && kostenVan(veld, anders) <= kostenVan(veld, punten) ? anders : punten;
}

/**
 * De draad tussen twee pootjes, om onderdelen heen.
 * @param {Veld} veld @param {Aansluitpunt} a @param {Aansluitpunt} b
 * @returns {Punt[]|null} van `a.punt` tot en met `b.punt`, of null als er geen weg is
 */
export function routeOpVeld(veld, a, b) {
  const doel = doelPootje(veld, veld.nr(b.punt), richtingNr(b.richting));
  const heen = zoekVanaf(veld, veld.nr(a.punt), richtingNr(a.richting), new Map([[doel.cel, { kosten: 0, in: doel.in }]]));
  if (!heen) return null;
  const pad = [...heen, ...doel.staart];
  const punten = hoekpunten(veld, pad);
  // Een pootje naast het raster (een import op een ander raster) krijgt een kort stukje naar zijn
  // cel: de rest van de draad ligt dan op het raster, waar andere draden erop kunnen aansluiten.
  const naast = (p, q) => Math.abs(p.x - q.x) > 0.05 || Math.abs(p.y - q.y) > 0.05;
  return centreer(veld, [a.punt, ...(naast(a.punt, punten[0]) ? [punten[0]] : []), ...punten.slice(1, -1), ...(naast(b.punt, punten[punten.length - 1]) ? [punten[punten.length - 1]] : []), b.punt]);
}

/**
 * Een net als boom.
 * @param {Veld} veld
 * @param {Aansluitpunt[]} pennen - de pootjes van het net (op dit voorkomen)
 * @param {Aansluitpunt|null} vast - het punt van het net als dat vastligt (een stip die de
 *   gebruiker neerzette, een label, of een symbool: dan met de richting waarin de draad het
 *   symbool verlaat); null: het punt komt op de eerste aftakking
 * @param {{ster?: boolean}} [opties] - `ster`: de draden komen zo veel mogelijk in het punt zelf
 *   samen (de gebruiker heeft het daar neergezet), in plaats van eerder op de boom af te takken
 * @returns {{punt: Punt, knikken: Punt[][], takken: number}|null} het punt, per pootje de hoeken
 *   van zijn draad (van pootje naar punt) en het aantal takken dat in het punt samenkomt; null
 *   als een pootje het net niet kan bereiken
 */
export function legBoom(veld, pennen, vast, { ster = false } = {}) {
  if (!pennen.length) return null;
  const { B } = veld;
  const afstand = (a, b) => Math.abs((a % B) - (b % B)) + Math.abs(Math.floor(a / B) - Math.floor(b / B));
  const pen = pennen.map((p) => ({ cel: veld.nr(p.punt), uit: richtingNr(p.richting) }));
  /** @type {Map<number, Set<number>>} */
  const boom = new Map();
  const leg = (pad) => {
    for (let i = 0; i < pad.length; i++) {
      if (!boom.has(pad[i])) boom.set(pad[i], new Set());
      if (i > 0) (boom.get(pad[i])?.add(pad[i - 1]), boom.get(pad[i - 1])?.add(pad[i]));
    }
  };
  let puntCel = -1;
  let rest = pen.map((_, i) => i);
  if (vast) {
    puntCel = veld.nr(vast.punt);
    boom.set(puntCel, new Set());
  } else {
    if (pen.length < 2) return null;
    // Begin met de twee pootjes die het dichtst bij elkaar liggen.
    let [a, b, kort] = [0, 1, Infinity];
    for (let i = 0; i < pen.length; i++) for (let j = i + 1; j < pen.length; j++) if (afstand(pen[i].cel, pen[j].cel) < kort) [a, b, kort] = [i, j, afstand(pen[i].cel, pen[j].cel)];
    const doel = doelPootje(veld, pen[b].cel, pen[b].uit);
    const heen = zoekVanaf(veld, pen[a].cel, pen[a].uit, new Map([[doel.cel, { kosten: 0, in: doel.in }]]));
    if (!heen) return null;
    leg([...heen, ...doel.staart]);
    rest = rest.filter((i) => i !== a && i !== b);
  }
  const symboolIn = vast && richtingNr(vast.richting) >= 0 ? (richtingNr(vast.richting) + 2) % 4 : -1;
  while (rest.length) {
    // Het pootje dat het dichtst bij de boom ligt komt eerst.
    let [beste, kort] = [rest[0], Infinity];
    for (const i of rest) for (const c of boom.keys()) if (afstand(pen[i].cel, c) < kort) [beste, kort] = [i, afstand(pen[i].cel, c)];
    rest = rest.filter((i) => i !== beste);
    if (boom.has(pen[beste].cel)) continue; // ligt al op de boom
    /** @type {Map<number, {kosten: number, in: number}>} */
    const doelen = new Map();
    for (const [c, buren] of boom) {
      if (c === puntCel) doelen.set(c, { kosten: 0, in: symboolIn });
      else if (!veld.dicht[c]) doelen.set(c, { kosten: (buren.size >= 3 ? VIERSPRONG + (ster ? STER : 0) : puntCel < 0 && buren.size === 2 ? 0 : ster ? STER : ELDERS), in: -1 });
    }
    const pad = zoekVanaf(veld, pen[beste].cel, pen[beste].uit, doelen);
    if (!pad) return null;
    if (puntCel < 0) puntCel = pad[pad.length - 1]; // de eerste aftakking wordt het punt van het net
    leg(pad);
  }
  if (puntCel < 0) return null;
  // Per pootje de weg over de boom naar het punt.
  const vanPunt = new Map([[puntCel, -1]]);
  const rij = [puntCel];
  for (let i = 0; i < rij.length; i++) for (const n of boom.get(rij[i]) || []) if (!vanPunt.has(n)) (vanPunt.set(n, rij[i]), rij.push(n));
  const knikken = pen.map((p, i) => {
    if (!vanPunt.has(p.cel)) return [];
    const pad = [];
    for (let c = p.cel; c >= 0; c = /** @type {number} */ (vanPunt.get(c))) pad.push(c);
    const hoeken = hoekpunten(veld, pad);
    // Een pootje naast het raster: eerst een kort stukje naar zijn cel (zie routeOpVeld).
    const eigen = pennen[i].punt;
    const naast = Math.abs(eigen.x - hoeken[0].x) > 0.05 || Math.abs(eigen.y - hoeken[0].y) > 0.05;
    // Net zo bij een punt van het net dat naast het raster ligt (een label uit een import).
    const eind = hoeken[hoeken.length - 1];
    const puntNaast = !!vast && hoeken.length > 1 && (Math.abs(vast.punt.x - eind.x) > 0.05 || Math.abs(vast.punt.y - eind.y) > 0.05);
    return [...(naast && hoeken.length > 1 ? [hoeken[0]] : []), ...hoeken.slice(1, -1), ...(puntNaast ? [eind] : [])];
  });
  return { punt: vast ? vast.punt : veld.punt(puntCel), knikken, takken: boom.get(puntCel)?.size || 0 };
}
