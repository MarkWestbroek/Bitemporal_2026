// @ts-check
/**
 * haakseLijn — EA's **Orthogonal - Square** (Mark 06-12; plan
 * `docs/plans/2026-12-06 Orthogonal Square — lijnen die haaks blijven (plan).md`).
 *
 * Een *hoekige* lijn mét knikken (alle stukken tussen de knikken horizontaal of verticaal) volgt
 * drie regels:
 *
 *   1. **Altijd haaks**: ook het eerste en laatste stuk staan haaks op de rand. Het uiteinde wordt
 *      niet bewaard maar uit de eerste/laatste knik afgeleid: ligt die boven of onder het element,
 *      dan zakt het uiteinde recht naar beneden/boven op de rand (en schuift het mee als het
 *      element verschuift); naast het element: horizontaal.
 *   2. **Hoeken ontstaan vanzelf**: ligt de knik schuin van het element, dan komt er een hoek bij.
 *   3. **Hoeken klappen in**: knikken die in het element vallen gaan weg, bijna-rechte stukken
 *      (< 4 px afwijking) worden recht getrokken, en stukken in elkaars verlengde worden één.
 *
 * Een hoekige lijn zonder knikken is Auto Routing (zwevendeRand.orthogonaleUiteinden). Puur;
 * gedeeld door het canvas (ConnectorEdge) en de tekenaar (tekenaar/lijnen.js).
 */

import { naarOmtrek } from "./zwevendeRand.js";

/** @typedef {{x: number, y: number}} Punt */
/** @typedef {{x: number, y: number, width: number, height: number}} Rechthoek */

/** Afstand (px) van een haaks uiteinde tot de hoek van het element. */
const MARGE = 6;
/** Bijna recht: een stuk dat minder dan dit afwijkt wordt recht getrokken. */
export const RECHT_TOLERANTIE = 4;

const klem = (v, min, max) => (min > max ? (min + max) / 2 : Math.min(Math.max(v, min), max));
const zelfde = (a, b) => Math.abs(a - b) < 0.5;

/**
 * Zijn alle stukken tussen de punten horizontaal of verticaal? (Oude data met schuine knikken
 * tekenen we zoals vroeger; pas bij een bewerking wordt zo'n lijn haaks.)
 * @param {Punt[]} punten
 */
export function zijnHaaks(punten, tolerantie = 1) {
  for (let i = 1; i < punten.length; i += 1) {
    const a = punten[i - 1], b = punten[i];
    if (Math.abs(a.x - b.x) > tolerantie && Math.abs(a.y - b.y) > tolerantie) return false;
  }
  return true;
}

/**
 * Straal (px) van een afgeronde hoek: EA's **Orthogonal - Rounded** (Mark 08-12). Dezelfde lijn als
 * Orthogonal Square (route, knikken, bediening), alleen met een boogje in elke hoek. Op de lijn
 * staat dat als `hoeken: "rond"` naast `vorm: "hoekig"`.
 */
export const HOEK_STRAAL = 10;

/** Heeft deze lijn (presentatie of lijndata) afgeronde hoeken? Alleen bij de vorm hoekig. */
export const heeftRondeHoeken = (p) => p?.vorm === "hoekig" && p?.hoeken === "rond";

/**
 * SVG-pad door de punten met een boogje in elke hoek. De straal is hooguit de helft van de twee
 * stukken aan de hoek, zodat twee hoeken dicht bij elkaar elkaar niet overlappen; een stuk van
 * (bijna) niets krijgt geen boog. Gedeeld door het canvas en de tekenaar (`getal` = hun afronding).
 * @param {Punt[]} punten - begin, hoeken, eind
 * @param {number} [straal]
 * @param {(n: number) => string|number} [getal]
 */
export function afgerondPad(punten, straal = HOEK_STRAAL, getal = (n) => n) {
  const pt = (q) => `${getal(q.x)} ${getal(q.y)}`;
  const delen = [`M ${pt(punten[0])}`];
  for (let i = 1; i < punten.length - 1; i += 1) {
    const a = punten[i - 1], h = punten[i], b = punten[i + 1];
    const la = Math.hypot(h.x - a.x, h.y - a.y);
    const lb = Math.hypot(b.x - h.x, b.y - h.y);
    const r = Math.min(straal, la / 2, lb / 2);
    if (!(r >= 0.5)) {
      delen.push(`L ${pt(h)}`);
      continue;
    }
    const voor = { x: h.x - ((h.x - a.x) / la) * r, y: h.y - ((h.y - a.y) / la) * r };
    const na = { x: h.x + ((b.x - h.x) / lb) * r, y: h.y + ((b.y - h.y) / lb) * r };
    delen.push(`L ${pt(voor)}`, `Q ${pt(h)} ${pt(na)}`);
  }
  if (punten.length > 1) delen.push(`L ${pt(punten[punten.length - 1])}`);
  return delen.join(" ");
}

/**
 * Bijna-rechte stukken recht trekken: elk punt schuift naar zijn voorganger als het daar minder
 * dan `tolerantie` naast ligt. Van voor naar achter, zodat een correctie doorwerkt.
 * @param {Punt[]} punten
 */
export function trekRecht(punten, tolerantie = RECHT_TOLERANTIE) {
  const uit = punten.map((p) => ({ x: p.x, y: p.y }));
  for (let i = 1; i < uit.length; i += 1) {
    const a = uit[i - 1], b = uit[i];
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
    if (dx < tolerantie && dy < tolerantie) {
      b.x = a.x;
      b.y = a.y;
    } else if (dx < tolerantie) b.x = a.x;
    else if (dy < tolerantie) b.y = a.y;
  }
  return uit;
}

/**
 * Dubbele punten weg en punten in het verlengde van hun buren weg (de hoek klapt in). Eerste en
 * laatste punt blijven altijd staan.
 * @param {Punt[]} punten
 */
export function vereenvoudig(punten) {
  /** @type {Punt[]} */
  const uit = [];
  const opEenLijn = (a, b, c) => (zelfde(a.x, b.x) && zelfde(b.x, c.x)) || (zelfde(a.y, b.y) && zelfde(b.y, c.y));
  for (let i = 0; i < punten.length; i += 1) {
    const p = punten[i];
    const laatste = uit[uit.length - 1];
    if (laatste && zelfde(laatste.x, p.x) && zelfde(laatste.y, p.y)) {
      // Het eindpunt gaat voor op een knik die erop valt.
      if (i === punten.length - 1 && uit.length > 1) uit[uit.length - 1] = p;
      continue;
    }
    uit.push(p);
    while (uit.length >= 3 && opEenLijn(uit[uit.length - 3], uit[uit.length - 2], uit[uit.length - 1])) {
      uit.splice(uit.length - 2, 1);
    }
  }
  return uit;
}

/**
 * De hoekpunten van een getekend haaks pad (M/L/Q, zoals getSmoothStepPath van React Flow het
 * levert): begin, hoeken, eind. Een bochtje `L voor Q hoek na` telt als zijn **hoek** (het
 * controlepunt). Tot 19-12 namen we het begin en het eind van het bochtje: dan was de hoek
 * afgesneden, bij *Hoekig, afgerond* tien pixels schuin, en werd de lijn bij het eerste slepen een
 * lijn met schuine knikken (Mark: "allemaal knikken"). `null` bij een kromme of minder dan drie punten.
 * @param {string} pad
 * @returns {Punt[]|null}
 */
export function padNaarPunten(pad) {
  if (!pad || /C/.test(pad)) return null; // bezier-krommen: niet segmenteerbaar
  /** @type {Punt[]} */
  const pts = [];
  const re = /([MLQ])\s*([-\d.]+)[ ,]+([-\d.]+)/g;
  let m;
  while ((m = re.exec(pad))) pts.push({ x: +m[2], y: +m[3] });
  if (pts.length < 3) return null;
  const uit = [pts[0]];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const a = uit[uit.length - 1];
    const b = pts[i];
    const c = pts[i + 1];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 2) continue;
    const kruis = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(kruis) < 0.5) continue; // collineair: overslaan
    uit.push(b);
  }
  uit.push(pts[pts.length - 1]);
  return uit.length >= 3 ? uit : null;
}

/** Ligt p in (of op de rand van) de rechthoek? */
function binnen(rect, p, tolerantie = 1.5) {
  return (
    p.x >= rect.x - tolerantie && p.x <= rect.x + rect.width + tolerantie &&
    p.y >= rect.y - tolerantie && p.y <= rect.y + rect.height + tolerantie
  );
}

/**
 * Het haakse uiteinde op `rect` voor een lijn die naar knik `k` gaat, en zo nodig een extra hoek.
 * `vast` (een door de gebruiker vastgezette zijde): het punt blijft, alleen de hoek komt erbij.
 * @param {Rechthoek} rect
 * @param {Punt} k
 * @param {string} omtrek
 * @param {{x:number, y:number, zijde:string}|null} vast
 * @returns {{punt: Punt, zijde: string, hoek: Punt|null}}
 */
export function haaksUiteinde(rect, k, omtrek = "rechthoek", vast = null) {
  if (vast) {
    const verticaal = vast.zijde === "top" || vast.zijde === "bottom";
    const hoek = verticaal
      ? zelfde(k.x, vast.x) ? null : { x: vast.x, y: k.y }
      : zelfde(k.y, vast.y) ? null : { x: k.x, y: vast.y };
    return { punt: { x: vast.x, y: vast.y }, zijde: vast.zijde, hoek };
  }
  const l = rect.x, r = rect.x + rect.width, t = rect.y, o = rect.y + rect.height;
  const mx = Math.min(MARGE, rect.width / 4), my = Math.min(MARGE, rect.height / 4);
  const boven = k.y < t, onder = k.y > o, links = k.x < l, rechts = k.x > r;
  const inX = k.x >= l + mx && k.x <= r - mx;
  const inY = k.y >= t + my && k.y <= o - my;
  let zijde, x, y, hoek = null;
  if ((boven || onder) && inX) {
    zijde = boven ? "top" : "bottom";
    x = k.x;
    y = boven ? t : o;
  } else if ((links || rechts) && inY) {
    zijde = links ? "left" : "right";
    x = links ? l : r;
    y = k.y;
  } else {
    // Schuin ernaast: haaks uit de zijde waar de knik het verst voorbij ligt, plus een hoek.
    const afY = boven ? t - k.y : onder ? k.y - o : 0;
    const afX = links ? l - k.x : rechts ? k.x - r : 0;
    if (afY >= afX && afY > 0) {
      zijde = boven ? "top" : "bottom";
      x = klem(k.x, l + mx, r - mx);
      y = boven ? t : o;
      hoek = { x, y: k.y };
    } else {
      zijde = links ? "left" : "right";
      x = links ? l : r;
      y = klem(k.y, t + my, o - my);
      hoek = { x: k.x, y };
    }
  }
  return { punt: naarOmtrek(rect, { x, y }, zijde, omtrek), zijde, hoek };
}

/**
 * De route van een Orthogonal Square-lijn: haakse uiteinden, hoeken erbij waar nodig, en
 * ingeklapt. `null` als er niets te routeren valt (geen maten, of alle knikken liggen in de
 * elementen): de aanroeper tekent dan Auto Routing.
 *
 * @param {Object} args
 * @param {Rechthoek|null} args.bronRect
 * @param {Rechthoek|null} args.doelRect
 * @param {Punt[]|null} args.knikken - de bewaarde (of tijdens het slepen voorlopige) knikken
 * @param {string} [args.bronOmtrek]
 * @param {string} [args.doelOmtrek]
 * @param {{x:number, y:number, zijde:string}|null} [args.bronVast] - vastgezette handle
 * @param {{x:number, y:number, zijde:string}|null} [args.doelVast]
 * @returns {{sourceX:number, sourceY:number, sourcePosition:string, targetX:number, targetY:number, targetPosition:string, knikken: Punt[]}|null}
 */
export function haakseRoute({ bronRect, doelRect, knikken, bronOmtrek = "rechthoek", doelOmtrek = "rechthoek", bronVast = null, doelVast = null }) {
  if (!bronRect || !doelRect || !Array.isArray(knikken) || !knikken.length) return null;
  let ks = knikken.map((k) => ({ x: k.x, y: k.y }));
  // Knikken die in het element vallen (het element is eroverheen geschoven, of een EA-aanhechtpunt
  // op de rand) gaan weg.
  if (!bronVast) while (ks.length && binnen(bronRect, ks[0])) ks.shift();
  if (!doelVast) while (ks.length && binnen(doelRect, ks[ks.length - 1])) ks.pop();
  if (!ks.length) return null;
  ks = trekRecht(ks);
  const s = haaksUiteinde(bronRect, ks[0], bronOmtrek, bronVast);
  const t = haaksUiteinde(doelRect, ks[ks.length - 1], doelOmtrek, doelVast);
  const pts = vereenvoudig([s.punt, ...(s.hoek ? [s.hoek] : []), ...ks, ...(t.hoek ? [t.hoek] : []), t.punt]);
  const eerste = pts[0], laatste = pts[pts.length - 1];
  return {
    sourceX: eerste.x, sourceY: eerste.y, sourcePosition: s.zijde,
    targetX: laatste.x, targetY: laatste.y, targetPosition: t.zijde,
    knikken: pts.slice(1, -1),
  };
}

/**
 * Wat we bewaren na een bewerking: de knikken van de route. Is de lijn helemaal recht geworden,
 * dan één knik midden op de lijn — anders zou Auto Routing hem op een andere plek leggen dan
 * waar de gebruiker hem neerzette (de route klapt die knik bij het tekenen weer in).
 * @param {ReturnType<typeof haakseRoute>} route
 * @returns {Punt[]}
 */
export function teBewarenKnikken(route) {
  if (!route) return [];
  if (route.knikken.length) return route.knikken.map((k) => ({ x: Math.round(k.x), y: Math.round(k.y) }));
  return [{ x: Math.round((route.sourceX + route.targetX) / 2), y: Math.round((route.sourceY + route.targetY) / 2) }];
}

/**
 * Een hoek verslepen zonder dat de lijn schuin wordt: de buren schuiven mee langs hun stuk
 * (een verticaal stuk houdt zijn x gelijk aan die van de hoek, een horizontaal zijn y).
 * @param {Punt[]} knikken
 * @param {number} index
 * @param {Punt} naar
 */
export function verplaatsHoek(knikken, index, naar) {
  const uit = knikken.map((k) => ({ ...k }));
  const oud = knikken[index];
  uit[index] = { x: naar.x, y: naar.y };
  for (const j of [index - 1, index + 1]) {
    if (j < 0 || j >= uit.length) continue;
    const buur = knikken[j];
    if (zelfde(buur.x, oud.x)) uit[j].x = naar.x;
    else if (zelfde(buur.y, oud.y)) uit[j].y = naar.y;
  }
  return uit;
}

/**
 * Een hoek weghalen (dubbelklik) zonder dat de lijn schuin wordt: de hoek klapt om naar de
 * andere kant van de rechthoek die zijn twee buren vormen.
 * @param {Punt[]} punten - de hele route (uiteinden + knikken)
 * @param {number} index - index in `punten` (niet de eerste of laatste)
 * @returns {Punt[]} de nieuwe knikken (zonder uiteinden)
 */
export function klapHoekOm(punten, index) {
  const a = punten[index - 1], b = punten[index], c = punten[index + 1];
  const knikken = punten.slice(1, -1).map((k) => ({ ...k }));
  const ander = { x: zelfde(b.x, a.x) ? c.x : a.x, y: zelfde(b.y, a.y) ? c.y : a.y };
  knikken[index - 1] = ander;
  return knikken;
}

/**
 * Ctrl+klik op een hoekige lijn: een haakse bult op het stuk waar geklikt is (vier hoeken), die je
 * daarna verder kunt verslepen. Een losse knik zou de lijn schuin maken.
 * @param {Punt[]} punten - de hele route (uiteinden + knikken)
 * @param {Punt} klik
 * @param {number} [maat]
 * @returns {Punt[]} de nieuwe knikken (zonder uiteinden)
 */
export function voegBultToe(punten, klik, maat = 16) {
  let beste = 0, besteAfstand = Infinity;
  for (let i = 0; i < punten.length - 1; i += 1) {
    const a = punten[i], b = punten[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((klik.x - a.x) * dx + (klik.y - a.y) * dy) / l2));
    const d = Math.hypot(klik.x - (a.x + t * dx), klik.y - (a.y + t * dy));
    if (d < besteAfstand) {
      besteAfstand = d;
      beste = i;
    }
  }
  const a = punten[beste], b = punten[beste + 1];
  const horizontaal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  const h = maat / 2;
  let bult;
  if (horizontaal) {
    const r = Math.sign(b.x - a.x) || 1;
    const x = klem(klik.x, Math.min(a.x, b.x) + h, Math.max(a.x, b.x) - h);
    bult = [{ x: x - r * h, y: a.y }, { x: x - r * h, y: a.y - maat }, { x: x + r * h, y: a.y - maat }, { x: x + r * h, y: a.y }];
  } else {
    const r = Math.sign(b.y - a.y) || 1;
    const y = klem(klik.y, Math.min(a.y, b.y) + h, Math.max(a.y, b.y) - h);
    bult = [{ x: a.x, y: y - r * h }, { x: a.x + maat, y: y - r * h }, { x: a.x + maat, y: y + r * h }, { x: a.x, y: y + r * h }];
  }
  const knikken = punten.slice(1, -1).map((k) => ({ ...k }));
  knikken.splice(beste, 0, ...bult);
  return knikken;
}

/**
 * Na het verslepen van elementen (plan stap 4, Mark 07-12): de bewaarde knikken van de hoekige
 * lijnen die eraan hangen bijwerken, zodat wat bewaard (en naar EA geëxporteerd) wordt gelijk is
 * aan wat het canvas tekent. Zonder dit bleef een knik die in een element viel bewaard en kwam hij
 * terug zodra het element weer wegging.
 *   - Beide uiteinden even ver verschoven (meerdere elementen samen, een container met inhoud, een
 *     oortje): de knikken schuiven mee, zoals in EA.
 *   - Eén uiteinde verschoven: de route opnieuw (`haakseRoute`) en die bewaren (`teBewarenKnikken`).
 * Lijnen met een vastgezette zijde, oude schuine knikken of geen knikken: niets.
 *
 * @param {Object} args
 * @param {Array<{source:string, target:string, data?:any}>} args.edges - React Flow-edges (data.connectorId, data.knikken, data.presentatie)
 * @param {Map<string, {dx:number, dy:number}>} args.verplaatst - node-id → verschuiving
 * @param {(nodeId: string) => Rechthoek|null} args.rectVoor - de rechthoek ná de verplaatsing
 * @returns {Record<string, {knikken: Punt[]}>} lijn-patches per connector-id (voor zetLijnen)
 */
export function herrouteerNaVerplaatsing({ edges, verplaatst, rectVoor }) {
  /** @type {Record<string, {knikken: Punt[]}>} */
  const uit = {};
  for (const e of edges || []) {
    const cid = e.data?.connectorId;
    const knikken = e.data?.knikken;
    const p = e.data?.presentatie || {};
    if (!cid || !Array.isArray(knikken) || !knikken.length || p.vorm !== "hoekig" || !zijnHaaks(knikken)) continue;
    const vb = verplaatst.get(e.source), vd = verplaatst.get(e.target);
    if (!vb && !vd) continue;
    if (vb && vd && zelfde(vb.dx, vd.dx) && zelfde(vb.dy, vd.dy)) {
      if (!vb.dx && !vb.dy) continue;
      uit[cid] = { knikken: knikken.map((k) => ({ x: Math.round(k.x + vb.dx), y: Math.round(k.y + vb.dy) })) };
      continue;
    }
    if (p.bronVast || p.doelVast) continue;
    const route = haakseRoute({
      bronRect: rectVoor(e.source),
      doelRect: rectVoor(e.target),
      knikken,
      bronOmtrek: p.bronOmtrek || "rechthoek",
      doelOmtrek: p.doelOmtrek || "rechthoek",
    });
    if (!rectVoor(e.source) || !rectVoor(e.target)) continue;
    const nieuw = teBewarenKnikken(route);
    const gelijk = nieuw.length === knikken.length && nieuw.every((k, i) => zelfde(k.x, knikken[i].x) && zelfde(k.y, knikken[i].y));
    if (!gelijk) uit[cid] = { knikken: nieuw };
  }
  return uit;
}
