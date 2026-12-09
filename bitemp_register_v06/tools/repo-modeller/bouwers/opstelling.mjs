// opstelling.mjs — de modelleerstijl voor een klassediagram (Mark, 07-12), in twee stappen:
//
//   1. BOVEN EN ONDER OP BETEKENIS. Wat groot, bovenliggend, bevattend of groeperend is staat boven
//      (organisatie, team); wat klein of individueel is onder (medewerker, functie). Dat oordeel komt
//      van de AI-stap (aanwijzingen `plek` en `rang`). Een tussenklasse komt tussen haar twee kanten.
//   2. OPSCHUDDEN binnen die rijen: blokken verschuiven tot er zo min mogelijk lijnen door klassen en
//      door elkaar lopen. Aan de rijen zelf komt de zoekstap niet: de betekenis gaat voor.
//
// Verder: een klasse met veel relaties is een spil en krijgt een groter blok (meer ruimte voor haar
// lijnen); tussen de blokken blijft ruimte, zodat het geen printplaat wordt.
// Zuiver rekenwerk, geen AI en geen project: zie test/opstelling.test.mjs.

/** Vaste hoogte per plek; ertussen is ruimte voor tussenklassen en voor wat de rang lager zet. */
export const PLEK_NIVEAU = { boven: 0, midden: 2, onder: 4 };

/**
 * Het niveau per klasse (0 = bovenaan), of null als geen aanwijzing deze klassen raakt.
 * `klassen`: [{ id, doelen: [id…] }]; `aw`: { plek, rang }; `tussen`: Map id → [idA, idB] voor tussenklassen.
 * "terzijde" en wat nergens in voorkomt en nergens naar verwijst, komt onderaan.
 */
export function niveausVan(klassen, aw, tussen = new Map()) {
  const ids = new Set(klassen.map((k) => k.id)), niveau = new Map(), terzijde = new Set();
  for (const p of aw.plek || []) {
    if (!ids.has(p.klasse)) continue;
    if (p.plek === "terzijde") terzijde.add(p.klasse);
    else if (p.plek in PLEK_NIVEAU) niveau.set(p.klasse, PLEK_NIVEAU[p.plek]);
  }
  const rang = (aw.rang || []).filter((r) => ids.has(r.boven) && ids.has(r.onder) && !terzijde.has(r.boven) && !terzijde.has(r.onder));
  for (const r of rang) if (!niveau.has(r.boven)) niveau.set(r.boven, 0);
  if (!niveau.size) return null;
  // De rang duwt omlaag: wie onder iets hoort, staat minstens een niveau lager.
  for (let ronde = 0; ronde < klassen.length + 1; ronde++) {
    let gewijzigd = false;
    for (const r of rang) {
      const b = niveau.get(r.boven);
      if (b === undefined) continue;
      if (!niveau.has(r.onder) || niveau.get(r.onder) <= b) { niveau.set(r.onder, b + 1); gewijzigd = true; }
    }
    if (!gewijzigd) break;
  }
  // Een tussenklasse staat tussen haar twee kanten: halverwege, of in dezelfde rij als ze even hoog staan.
  const vastTussen = new Set();
  for (const [id, [a, b]] of tussen) {
    if (!ids.has(id) || terzijde.has(id) || !niveau.has(a) || !niveau.has(b)) continue;
    if ((aw.plek || []).some((p) => p.klasse === id)) continue; // de AI gaf haar zelf een plek
    niveau.set(id, (niveau.get(a) + niveau.get(b)) / 2);
    vastTussen.add(id);
  }
  // Wie nog geen niveau heeft: een niveau onder het laagste waar hij naar verwijst.
  for (let ronde = 0; ronde < klassen.length; ronde++) {
    let erbij = false;
    for (const k of klassen) {
      if (niveau.has(k.id) || terzijde.has(k.id)) continue;
      const n = k.doelen.filter((d) => d !== k.id && niveau.has(d)).map((d) => niveau.get(d));
      if (n.length) { niveau.set(k.id, Math.max(...n) + 1); erbij = true; }
    }
    if (!erbij) break;
  }
  const onderste = Math.max(...niveau.values()) + 1;
  for (const k of klassen) if (!niveau.has(k.id)) niveau.set(k.id, onderste);
  return niveau;
}

/** Niveaus → rijen (boven naar onder); een te lange rij wordt in stukken geknipt. */
export function rijenUitNiveaus(dingen, niveauVan, perRij = 5) {
  const rijen = [];
  for (const n of [...new Set(dingen.map(niveauVan))].sort((a, b) => a - b)) {
    const rij = dingen.filter((d) => niveauVan(d) === n);
    for (let i = 0; i < rij.length; i += perRij) rijen.push(rij.slice(i, i + perRij));
  }
  return rijen;
}

// ── meetkunde ───────────────────────────────────────────────────────────────
const midden = (r) => [r.x + r.w / 2, r.y + r.h / 2];
function snijdenLijnen([ax, ay], [bx, by], [cx, cy], [dx, dy]) {
  const kant = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  const k1 = kant(ax, ay, bx, by, cx, cy), k2 = kant(ax, ay, bx, by, dx, dy), k3 = kant(cx, cy, dx, dy, ax, ay), k4 = kant(cx, cy, dx, dy, bx, by);
  return k1 !== k2 && k3 !== k4 && k1 !== 0 && k2 !== 0 && k3 !== 0 && k4 !== 0;
}
/** Loopt het lijnstuk a–b door de rechthoek r (met een marge eromheen)? */
function doorBlok(a, b, r, marge = 12) {
  const x0 = r.x - marge, y0 = r.y - marge, x1 = r.x + r.w + marge, y1 = r.y + r.h + marge;
  const binnen = ([x, y]) => x > x0 && x < x1 && y > y0 && y < y1;
  if (binnen(a) || binnen(b)) return true;
  return snijdenLijnen(a, b, [x0, y0], [x1, y0]) || snijdenLijnen(a, b, [x1, y0], [x1, y1]) || snijdenLijnen(a, b, [x1, y1], [x0, y1]) || snijdenLijnen(a, b, [x0, y1], [x0, y0]);
}

/**
 * De lijn tussen een zuil en een blok in een rij: horizontaal, op een hoogte binnen het blok waar
 * niets tussen staat (eerst het midden, dan bovenin, dan onderin). Geeft null als geen van beide
 * een zuil is, of allebei.
 */
function zuilLijn(plek, zuilen, a, b, randen = []) {
  if (zuilen.has(a) && zuilen.has(b)) {
    // Twee zuilen: een lijn onder alles door wat lijnen heeft, in de eerste vrije gang; beide zuilen lopen tot daar door.
    if (zuilen.get(a) === zuilen.get(b)) return null;
    const [l, rr] = zuilen.get(a) === "links" ? [a, b] : [b, a], rl = plek.get(l), rrr = plek.get(rr);
    const metLijn = new Set(randen.flatMap(([p, q]) => (p === q ? [] : [p, q])).filter((id) => !zuilen.has(id)));
    const onderkant = Math.max(0, ...[...plek].filter(([id]) => metLijn.has(id)).map(([, s]) => s.y + s.h));
    const gangen = [onderkant + 45, ...[...plek].filter(([id]) => !zuilen.has(id)).map(([, s]) => s.y + s.h + 45).filter((y) => y > onderkant + 45).sort((p, q) => p - q)];
    const vrijOp = (y) => ![...plek].some(([id, s]) => id !== a && id !== b && doorBlok([rl.x + rl.w, y], [rrr.x, y], s));
    const y = gangen.find(vrijOp);
    if (y === undefined) return null;
    const pl = [rl.x + rl.w, y], pr = [rrr.x, y];
    return { p: l === a ? pl : pr, q: l === a ? pr : pl, vrij: true, opMidden: false, tot: y + 30 };
  }
  if (zuilen.has(a) === zuilen.has(b)) return null;
  const [z, o] = zuilen.has(a) ? [a, b] : [b, a], rz = plek.get(z), ro = plek.get(o);
  const xz = zuilen.get(z) === "links" ? rz.x + rz.w : rz.x, xo = zuilen.get(z) === "links" ? ro.x : ro.x + ro.w;
  const hoogtes = [ro.y + ro.h / 2, ro.y + 30, ro.y + ro.h - 30].filter((y) => y >= rz.y + 20 && y <= rz.y + rz.h - 20);
  const vrijOp = (y) => ![...plek].some(([id, s]) => id !== a && id !== b && doorBlok([xz, y], [xo, y], s));
  const y = hoogtes.find(vrijOp) ?? hoogtes[0] ?? Math.min(rz.y + rz.h - 30, Math.max(rz.y + 30, ro.y + ro.h / 2));
  const pz = [xz, y], po = [xo, y];
  return { p: z === a ? pz : po, q: z === a ? po : pz, vrij: vrijOp(y), opMidden: Math.abs(y - (ro.y + ro.h / 2)) < 1 };
}

/**
 * De straf van een opstelling: lijnen door blokken wegen het zwaarst, dan kruisende lijnen, dan lengte.
 * De Studio tekent haakse lijnen; een schuine verbinding loopt daar langs alles wat in de rechthoek
 * tussen de twee blokken staat, dus dat telt ook (lichter). `zuilen`: Map id → "links"|"rechts" voor
 * een spil die als hoge kolom aan de zijkant staat: haar lijnen vertrekken op de hoogte van de buur.
 */
export function straf(plek, randen, buiten = [], zuilen = new Map(), opLijn = []) {
  const punt = (id, ander) => {
    const r = plek.get(id);
    if (!zuilen.has(id)) return midden(r);
    const [, ay] = midden(plek.get(ander));
    return [zuilen.get(id) === "links" ? r.x + r.w : r.x, Math.min(r.y + r.h - 30, Math.max(r.y + 30, ay))];
  };
  const lijnen = [];
  for (const [a, b, gewicht = 1] of randen) {
    if (a === b || !plek.has(a) || !plek.has(b)) continue;
    const zl = zuilLijn(plek, zuilen, a, b, randen);
    lijnen.push(zl ? { a, b, p: zl.p, q: zl.q, gewicht } : { a, b, p: punt(a, b), q: punt(b, a), gewicht });
  }
  // Een relatie naar een ander package: een lijn naar de rand aan die kant, op gelijke hoogte.
  const links = Math.min(...[...plek.values()].map((r) => r.x)), rechts = Math.max(...[...plek.values()].map((r) => r.x + r.w));
  for (const [a, kant] of buiten) {
    if (!plek.has(a)) continue;
    const p = midden(plek.get(a));
    lijnen.push({ a, b: null, p, q: [kant === "links" ? links - 60 : rechts + 60, p[1]], gewicht: 1 });
  }
  let som = 0;
  // Wat een eenheid vormt (een klasse, haar tussenklasse en de andere kant) hoort op één lijn: recht onder
  // elkaar. `opLijn`: [[tussenklasse, kantA, kantB]]. Staat een van de kanten als zuil opzij, dan kan de
  // keten niet recht zijn en weegt ze licht; anders zwaar genoeg om er een zuil voor over te hebben.
  const scheef = (p, q) => plek.has(p) && plek.has(q) && Math.abs(midden(plek.get(p))[0] - midden(plek.get(q))[0]) > 1;
  for (const [tk, ka, kb] of opLijn) {
    if (zuilen.has(tk)) continue;
    const metZuil = zuilen.has(ka) || zuilen.has(kb);
    for (const kant of [ka, kb]) if (!zuilen.has(kant) && scheef(tk, kant)) som += metZuil ? 5 : 50;
  }
  for (const l of lijnen) {
    som += (Math.hypot(l.p[0] - l.q[0], l.p[1] - l.q[1]) / 100) * l.gewicht;
    const schuin = Math.abs(l.p[0] - l.q[0]) > 1 && Math.abs(l.p[1] - l.q[1]) > 1;
    const x0 = Math.min(l.p[0], l.q[0]), x1 = Math.max(l.p[0], l.q[0]), y0 = Math.min(l.p[1], l.q[1]), y1 = Math.max(l.p[1], l.q[1]);
    for (const [id, r] of plek) {
      if (id === l.a || id === l.b) continue;
      if (doorBlok(l.p, l.q, r)) som += 100;
      else if (schuin) { const [mx, my] = midden(r); if (mx > x0 + 1 && mx < x1 - 1 && my > y0 + 1 && my < y1 - 1) som += 40; } // het blok ligt echt tussen de twee, niet in de kolom of rij van een van beide
    }
  }
  for (let i = 0; i < lijnen.length; i++) for (let j = i + 1; j < lijnen.length; j++) {
    const l = lijnen[i], m = lijnen[j];
    if (l.a === m.a || l.a === m.b || (l.b !== null && (l.b === m.a || l.b === m.b))) continue;
    if (snijdenLijnen(l.p, l.q, m.p, m.q)) som += 30;
  }
  return som;
}

/** Alle manieren om `n` dingen over `k` vakken te verdelen (elk vak hooguit één). */
function* verdelingen(n, k, gekozen = [], bezet = new Set()) {
  if (gekozen.length === n) { yield gekozen; return; }
  for (let v = 0; v < k; v++) {
    if (bezet.has(v)) continue;
    bezet.add(v); gekozen.push(v);
    yield* verdelingen(n, k, gekozen, bezet);
    gekozen.pop(); bezet.delete(v);
  }
}

/**
 * Opschudden binnen vaste rijen: elke rij krijgt haar blokken in vakken (kolommen); per rij wordt elke
 * verdeling geprobeerd en de beste gehouden, rij na rij, tot er niets meer verbetert.
 * `zuilen`: Map id → kant; die blokken staan niet in een rij maar als hoge kolom links of rechts, van
 * de bovenste tot de onderste rij waar ze een buur hebben.
 */
function schudRijen(rijenIn, { maat, randen, buiten, TX, TY, zuilen, opLijn = [], TXruim = TX }) {
  const rijen = rijenIn.map((rij) => rij.filter((id) => !zuilen.has(id))).filter((rij) => rij.length);
  if (!rijen.length) return null;
  const langste = Math.max(...rijen.map((r) => r.length));
  const vakken = Math.min(7, langste + (langste < 6 ? 1 : 0));
  let kolom = Math.max(...rijen.flat().map((id) => maat(id).w)) + TX;
  const top = [], onder = [];
  let y = 0;
  for (const rij of rijen) { top.push(y); const h = Math.max(...rij.map((id) => maat(id).h)); onder.push(y + h); y += h + TY; }
  const hoog = y - TY;
  const rijVan = new Map(rijen.flatMap((rij, i) => rij.map((id) => [id, i])));
  // Een zuil loopt van de bovenste tot de onderste rij waar ze een buur heeft.
  const zuilMaat = new Map();
  for (const [id] of zuilen) {
    const buurRijen = randen.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])).filter((x) => rijVan.has(x)).map((x) => rijVan.get(x));
    if (!buurRijen.length) return null;
    const r0 = Math.min(...buurRijen), r1 = Math.max(...buurRijen), m = maat(id);
    zuilMaat.set(id, { y: top[r0], w: m.w, h: Math.max(m.h, onder[r1] - top[r0]) });
  }
  let linksBreed = Math.max(0, ...[...zuilen].filter(([, k]) => k === "links").map(([id]) => zuilMaat.get(id).w + TX));
  const plekVan = (vak) => {
    const plek = new Map();
    rijen.forEach((rij, i) => rij.forEach((id, j) => { const m = maat(id); plek.set(id, { x: linksBreed + vak[i][j] * kolom + (kolom - TX - m.w) / 2, y: top[i], w: m.w, h: m.h }); }));
    const rechts = linksBreed + (Math.max(...vak.flat()) + 1) * kolom;
    for (const [id, kant] of zuilen) { const z = zuilMaat.get(id); plek.set(id, { x: kant === "links" ? 0 : rechts, y: z.y, w: z.w, h: z.h, eigenH: maat(id).h }); }
    return plek;
  };
  // Begin: elke rij in het midden.
  const vak = rijen.map((rij) => rij.map((_, j) => Math.floor((vakken - rij.length) / 2) + j));
  let beste = straf(plekVan(vak), randen, buiten, zuilen, opLijn);
  for (let ronde = 0; ronde < 6; ronde++) {
    let verbeterd = false;
    for (let i = 0; i < rijen.length; i++) {
      let besteVak = vak[i];
      for (const v of verdelingen(rijen[i].length, vakken)) {
        vak[i] = v;
        const s = straf(plekVan(vak), randen, buiten, zuilen, opLijn);
        if (s < beste - 1e-9) { beste = s; besteVak = [...v]; verbeterd = true; }
      }
      vak[i] = besteVak;
    }
    // Twee hele kolommen wisselen: een kruising die alleen verdwijnt als blokken in meer rijen
    // tegelijk verhuizen, vindt de stap per rij niet.
    for (let p = 0; p < vakken; p++) for (let q = p + 1; q < vakken; q++) {
      const wissel = (v) => (v === p ? q : v === q ? p : v);
      const oud = vak.map((rij) => [...rij]);
      vak.forEach((rij, i) => { vak[i] = rij.map(wissel); });
      const s = straf(plekVan(vak), randen, buiten, zuilen, opLijn);
      if (s < beste - 1e-9) { beste = s; verbeterd = true; } else vak.forEach((_, i) => { vak[i] = oud[i]; });
    }
    if (!verbeterd) break;
  }
  // Het zoeken is klaar; getekend wordt met TXruim tussen de kolommen (ruimte voor de labels op de lijnen).
  // Zo hangt de gekozen opstelling niet af van hoe lang de labels zijn.
  kolom += TXruim - TX;
  if (linksBreed) linksBreed += TXruim - TX;
  // Lege kolommen links eraf.
  const eerste = Math.min(...vak.flat());
  const plek = plekVan(vak.map((r) => r.map((v) => v - eerste)));
  const hoogste = Math.max(hoog, ...[...plek.values()].map((r) => r.y + r.h));
  // De gangen: halverwege de ruimte onder elke rij; daar kan een lijn vrij doorheen.
  const gangen = onder.map((o) => o + TY / 2);
  return { plek, breed: Math.max(...[...plek.values()].map((r) => r.x + r.w)), hoog: hoogste, straf: beste, zuilen, gangen, randen, rijen, buiten };
}

/**
 * Straf voor zuilen: de rijen (boven en onder op betekenis) gaan voor; een zuil is er alleen als ze
 * kruisingen scheelt. Een klasse die al in de bovenste rij van haar buren stond, blijft als zuil
 * bovenaan beginnen en verliest dus weinig; een klasse van onder die tot boven doorloopt verliest meer.
 */
function zuilStraf(rijen, randen, zuilen) {
  const rijVan = new Map(rijen.flatMap((rij, i) => rij.map((id) => [id, i])));
  let som = 0;
  for (const [id] of zuilen) {
    const buurRijen = randen.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])).filter((x) => x !== id && !zuilen.has(x)).map((x) => rijVan.get(x));
    som += rijVan.get(id) <= Math.min(...buurRijen) ? 15 : 60;
  }
  return som;
}

/**
 * Opschudden. De rijen blijven zoals ze zijn. Lopen er dan nog lijnen door blokken, dan wordt
 * geprobeerd een spil (een klasse met drie of meer relaties) als hoge kolom aan de zijkant te zetten
 * (truc uit Marks handwerk: uitrekken geeft de lijnen ruimte); hooguit één links en één rechts.
 * @param {string[][]} rijen   id's per rij, boven naar onder
 * @param {{maat: (id: string) => {w: number, h: number}, randen?: Array<[string,string,number?]>, buiten?: Array<[string,string]>, TX?: number, TY?: number, zuilenProberen?: boolean, TXruim?: number}} opties  TXruim: de ruimte tussen de kolommen in de tekening, als die groter moet zijn dan TX waarmee gezocht wordt
 * @returns {{plek: Map<string, {x:number,y:number,w:number,h:number}>, breed: number, hoog: number, straf: number, zuilen: Map<string,string>}}
 */
export function schudOp(rijen, { maat, randen = [], buiten = [], TX = 200, TY = 130, zuilenProberen = true, opLijn = [], TXruim = TX }) {
  const basis = { maat, randen, buiten, TX, TY, opLijn, TXruim };
  let beste = schudRijen(rijen, { ...basis, zuilen: new Map() });
  if (!zuilenProberen || beste.straf < 40) return beste;
  const graad = new Map();
  for (const [a, b] of randen) if (a !== b) for (const id of [a, b]) graad.set(id, (graad.get(id) || 0) + 1);
  const spillen = rijen.flat().filter((id) => (graad.get(id) || 0) >= 3).sort((a, b) => graad.get(b) - graad.get(a)).slice(0, 5);
  const keuzes = [];
  for (const a of spillen) for (const kant of ["links", "rechts"]) keuzes.push(new Map([[a, kant]]));
  for (const a of spillen) for (const b of spillen) if (a !== b) keuzes.push(new Map([[a, "links"], [b, "rechts"]]));
  for (const zuilen of keuzes) {
    const uit = schudRijen(rijen, { ...basis, zuilen });
    if (uit && uit.straf + zuilStraf(rijen, randen, zuilen) < beste.straf + zuilStraf(rijen, randen, beste.zuilen) - 1e-9) beste = uit;
  }
  return beste;
}

/**
 * Omhoog schuiven (Mark, 07-12: "er is toch genoeg ruimte?"): na het opschudden staat elk niveau op
 * een eigen volle rij. Hier schuift elk blok omhoog tot het net onder zijn buren staat. Boven en onder
 * blijven: een blok begint lager dan de rij erboven, een stuk onder de bovenkant van elke buur uit
 * een hogere rij, en onder wat in dezelfde kolom boven hem staat (met ruimte voor de labels als die
 * twee verbonden zijn). Blokken uit dezelfde rij die bijna even hoog uitkomen, blijven op één lijn.
 * Past `uit.plek`, `uit.hoog` en `uit.gangen` aan.
 */
export function schuifOmhoog(uit, { TRAP = 100, ONDER_BUUR = 140, LOS = 60, VERBONDEN = 110, LIJN = 60 } = {}) {
  const { plek, randen, zuilen, rijen } = uit;
  const buren = (id) => randen.flatMap(([a, b]) => (a === b ? [] : a === id ? [b] : b === id ? [a] : []));
  const rijVan = new Map(rijen.flatMap((rij, i) => rij.map((id) => [id, i])));
  const klaar = [];
  let vorigeTop = null;
  for (const rij of rijen) {
    const wens = rij.map((id) => {
      const b = plek.get(id);
      let y = vorigeTop === null ? 0 : vorigeTop + TRAP;
      for (const c of klaar) {
        const s = plek.get(c);
        if (b.x < s.x + s.w + 40 && s.x < b.x + b.w + 40) y = Math.max(y, s.y + s.h + (buren(id).includes(c) ? VERBONDEN : LOS));
      }
      for (const n of buren(id)) if (rijVan.has(n) && rijVan.get(n) < rijVan.get(id)) y = Math.max(y, plek.get(n).y + Math.min(plek.get(n).h * 0.6, ONDER_BUUR));
      return { id, y };
    });
    const laagste = Math.max(...wens.map((w) => w.y));
    for (const w of wens) plek.set(w.id, { ...plek.get(w.id), y: laagste - w.y <= LIJN ? laagste : w.y });
    vorigeTop = Math.max(...rij.map((id) => plek.get(id).y));
    klaar.push(...rij);
  }
  // Een zuil loopt van haar bovenste tot haar onderste buur.
  for (const [id] of zuilen) {
    const b = buren(id).filter((n) => rijVan.has(n)).map((n) => plek.get(n));
    if (!b.length) continue;
    // Een zuil met een relatie naar een ander package begint bovenaan: daar begint ook het package
    // ernaast, dus die lijn kan recht (Mark, 07-12).
    const naarBuiten = (uit.buiten || []).some(([a]) => a === id);
    const z = plek.get(id), y = naarBuiten ? 0 : Math.min(...b.map((s) => s.y));
    plek.set(id, { ...z, y, h: Math.max(z.eigenH ?? z.h, Math.max(...b.map((s) => s.y + s.h)) - y) });
  }
  uit.hoog = Math.max(...[...plek.values()].map((s) => s.y + s.h));
  // Gangen: net onder elk blok; of er echt vrije doorgang is, toetst de route zelf.
  uit.gangen = [...new Set([...plek].filter(([id]) => !zuilen.has(id)).map(([, s]) => Math.round(s.y + s.h + 45)))].sort((a, b) => a - b);
  return uit;
}

// ── routes: een lijn om een klasse heen, en een kleine lus ──────────────────
const raakt = (r, s, marge = 0) => r.x < s.x + s.w + marge && r.x + r.w + marge > s.x && r.y < s.y + s.h + marge && r.y + r.h + marge > s.y;

/**
 * Lijnen die door een klasse zouden lopen krijgen een eigen route door een gang tussen de rijen
 * (Mark, 07-12: "lijn door klassen heen vermijden, beter een lijn door een lijn"). Een blok dat niet
 * tot de gang reikt wordt naar beneden verlengd als daar ruimte is; anders vertrekt de lijn uit de
 * onder- of bovenkant met een recht stuk. Past `plek` aan (verlengde blokken).
 * @returns {Map<string, Array<{x:number,y:number}>>}  "a|b" → knikpunten van a naar b; het eerste en laatste punt liggen op de rand van het blok
 */
export function routesOmBlokken(plek, randen, gangen, zuilen = new Map()) {
  const uit = new Map();
  const proef = (id, ander) => {
    const r = plek.get(id);
    if (!zuilen.has(id)) return midden(r);
    const [, ay] = midden(plek.get(ander));
    return [zuilen.get(id) === "links" ? r.x + r.w : r.x, Math.min(r.y + r.h - 30, Math.max(r.y + 30, ay))];
  };
  for (const [a, b] of randen) {
    if (a === b || !plek.has(a) || !plek.has(b)) continue;
    const zl = zuilLijn(plek, zuilen, a, b, randen);
    if (zl?.tot) for (const id of [a, b]) { const s = plek.get(id); if (s.y + s.h < zl.tot) plek.set(id, { ...s, h: zl.tot - s.y }); }
    if (zl?.vrij) {
      // Vrije doorgang op een andere hoogte dan het midden: leg die hoogte vast met twee punten op de rand.
      if (!zl.opMidden) uit.set(`${a}|${b}`, [{ x: zl.p[0], y: zl.p[1] }, { x: zl.q[0], y: zl.q[1] }]);
      continue;
    }
    const p = proef(a, b), q = proef(b, a);
    if (![...plek].some(([id, r]) => id !== a && id !== b && doorBlok(p, q, r))) continue;
    const [l, r] = midden(plek.get(a))[0] <= midden(plek.get(b))[0] ? [a, b] : [b, a];
    const midY = (p[1] + q[1]) / 2;
    for (const gang of [...gangen].sort((g, h) => Math.abs(g - midY) - Math.abs(h - midY) || h - g)) {
      const rek = new Map();
      const vrij = (rect, behalve) => ![...plek].some(([id, s]) => !behalve.includes(id) && raakt(rect, rek.get(id) || s, 10));
      const eind = (id, kant) => {
        const s = plek.get(id), zijX = kant === "rechts" ? s.x + s.w : s.x;
        if (gang >= s.y + 20 && gang <= s.y + s.h - 20) return [{ x: zijX, y: gang }];
        if (gang > s.y + s.h - 20) {
          const langer = { ...s, h: gang - s.y + 30 };
          if ((zuilen.has(id) || langer.h - s.h <= 400) && vrij(langer, [id])) { rek.set(id, langer); return [{ x: zijX, y: gang }]; }
          const cx = s.x + s.w / 2;
          if (gang < s.y + s.h + 24) return null; // te dicht onder het blok voor een recht stuk
          return vrij({ x: cx - 1, y: s.y + s.h + 12, w: 2, h: gang - s.y - s.h - 12 }, [id]) ? [{ x: cx, y: s.y + s.h }, { x: cx, y: gang }] : null;
        }
        if (gang > s.y - 24) return null; // de gang ligt in of vlak boven het blok
        const cx = s.x + s.w / 2;
        return vrij({ x: cx - 1, y: gang, w: 2, h: s.y - gang - 12 }, [id]) ? [{ x: cx, y: s.y }, { x: cx, y: gang }] : null;
      };
      const links = eind(l, "rechts"), rechts = links && eind(r, "links");
      if (!links || !rechts) continue;
      const x0 = links[links.length - 1].x, x1 = rechts[rechts.length - 1].x;
      if (x1 <= x0 || !vrij({ x: x0 + 12, y: gang - 1, w: x1 - x0 - 24, h: 2 }, [l, r])) continue;
      for (const [id, s] of rek) plek.set(id, s);
      const pad = [...links, ...[...rechts].reverse()];
      uit.set(`${a}|${b}`, a === l ? pad : [...pad].reverse());
      break;
    }
  }
  return uit;
}

/**
 * Een kleine lus voor een relatie naar zichzelf: om een hoek van het blok, van een vijfde van de ene
 * zijde naar een vijfde van de andere (Mark, 07-12: "een kwart of minder naar een kwart of minder").
 * De conventie is rechtsboven; een tweede lus van hetzelfde blok (`nr` 1) neemt rechtsonder, enzovoort.
 */
export function lusKnikken(rect, nr = 0) {
  const [sx, sy] = [[1, -1], [1, 1], [-1, -1], [-1, 1]][nr % 4];
  const dx = Math.min(60, rect.w / 5), dy = Math.min(40, rect.h / 5), uit = 26;
  const xZij = sx > 0 ? rect.x + rect.w : rect.x, yZij = sy > 0 ? rect.y + rect.h : rect.y;
  return [
    { x: xZij, y: yZij - sy * dy },
    { x: xZij + sx * uit, y: yZij - sy * dy },
    { x: xZij + sx * uit, y: yZij + sy * uit },
    { x: xZij - sx * dx, y: yZij + sy * uit },
    { x: xZij - sx * dx, y: yZij },
  ];
}

/**
 * Bladeren aan de kant (Mark, 07-12: "FunctieType is een type, een blad aan de boom; die kan naar de
 * kant"). Een blad is een klasse met één relatie, naar een klasse die hoger staat. Het doet niet mee
 * in de rijen; het komt rechtsonder naast zijn eigenaar, of op de eerste vrije plek daarna
 * (linksonder, eronder). `bladeren`: [{ id, eigenaar }]; `tussenVan(blad, eigenaar)` geeft de afstand tot
 * de eigenaar als de labels op de lijn meer ruimte vragen dan TUSSEN. Past `uit.plek`, `uit.breed` en `uit.hoog` aan.
 */
export function zetBladeren(uit, bladeren, maat, { TUSSEN = 170, ZAK = 400, tussenVan = null } = {}) {
  const { plek } = uit;
  for (const { id, eigenaar } of bladeren) {
    const e = plek.get(eigenaar);
    if (!e) continue;
    const m = maat(id), tussen = tussenVan ? tussenVan(id, eigenaar) : TUSSEN; // ruimte voor de labels op de lijn
    const plekken = [
      { x: e.x + e.w + tussen, y: e.y + e.h - m.h },
      { x: e.x - tussen - m.w, y: e.y + e.h - m.h },
      { x: e.x + (e.w - m.w) / 2, y: e.y + e.h + 110 },
    ];
    const vrij = (p) => p.x >= 0 && ![...plek.values()].some((s) => raakt({ ...p, w: m.w, h: m.h }, s, 40));
    let p = plekken.slice(0, 2).find(vrij);
    // Bezet (bijvoorbeeld door een tussenklasse): het blad zakt langs de eigenaar tot er ruimte is, en
    // de eigenaar wordt zo lang dat de lijn recht blijft. Een blad neemt de ruimte die over is.
    if (!p) for (const kant of plekken.slice(0, 2)) {
      for (let dy = 20; dy <= ZAK && !p; dy += 20) {
        const q = { x: kant.x, y: kant.y + dy }, langer = { ...e, h: q.y + m.h - e.y };
        if (vrij(q) && ![...plek].some(([ander, s]) => ander !== eigenaar && raakt(langer, s, 40))) { p = q; plek.set(eigenaar, langer); }
      }
      if (p) break;
    }
    if (!p && vrij(plekken[2])) p = plekken[2];
    // Nergens vrij: eronder, zo ver naar beneden als nodig.
    if (!p) { p = { ...plekken[2] }; while (!vrij(p)) p.y += 60; }
    plek.set(id, { x: p.x, y: p.y, w: m.w, h: m.h });
  }
  uit.breed = Math.max(...[...plek.values()].map((s) => s.x + s.w));
  uit.hoog = Math.max(...[...plek.values()].map((s) => s.y + s.h));
  return uit;
}

/**
 * Wat geen relaties heeft (een technische klasse, een keuzelijst) doet niet mee met opschudden en
 * staat de rest niet in de weg: het komt op een rij onderaan, onder alles wat lijnen heeft.
 * Past `uit.plek`, `uit.breed` en `uit.hoog` aan.
 */
export function zetLosse(uit, ids, maat, { TUSSEN = 110, ONDER = 90 } = {}) {
  if (!ids.length) return uit;
  const y = (uit.plek.size ? Math.max(...[...uit.plek.values()].map((s) => s.y + s.h)) + ONDER : 0);
  let x = 0;
  for (const id of ids) { const m = maat(id); uit.plek.set(id, { x, y, w: m.w, h: m.h }); x += m.w + TUSSEN; }
  uit.breed = Math.max(...[...uit.plek.values()].map((s) => s.x + s.w));
  uit.hoog = Math.max(...[...uit.plek.values()].map((s) => s.y + s.h));
  return uit;
}

/**
 * Een tussenklasse recht tussen haar twee kanten (Mark, 07-12: "probeer tussenklassen zo direct mogelijk
 * te plaatsen", "zonder geknikte lijnen"). Staat een van de kanten als zuil opzij, dan kan de
 * tussenklasse niet onder of boven haar staan; ze komt dan naast de andere kant, tussen die kant en de
 * zuil, zodat beide lijnen recht en horizontaal zijn. Heeft die kant een lus (rechtsboven), dan blijft
 * de hoek vrij: de lus neemt haar ruimte. Het blok ernaast en de zuil worden zo nodig verlengd.
 * `tussen`: [[tussenklasse, kantA, kantB]]; `lussen`: Set van id's met een relatie naar zichzelf.
 */
export function zetTussenklassen(uit, tussen, lussen = new Set(), { LUS = 70, MARGE = 80 } = {}) {
  const { plek, zuilen } = uit;
  for (const [tk, ka, kb] of tussen) {
    if (!plek.has(tk) || zuilen.has(tk) || zuilen.has(ka) === zuilen.has(kb)) continue;
    const [z, o] = zuilen.has(ka) ? [ka, kb] : [kb, ka];
    if (!plek.has(z) || !plek.has(o)) continue;
    const rz = plek.get(z), ro = plek.get(o), m = plek.get(tk), rechts = zuilen.get(z) === "rechts";
    const [x0, x1] = rechts ? [ro.x + ro.w, rz.x] : [rz.x + rz.w, ro.x];
    if (x1 - x0 < m.w + 2 * MARGE) continue;
    const x = m.x >= x0 + MARGE && m.x + m.w <= x1 - MARGE ? m.x : (x0 + x1 - m.w) / 2;
    const y = ro.y + (rechts && lussen.has(o) ? LUS : 0);
    const nieuw = { ...m, x, y }, cy = y + m.h / 2;
    const langer = cy > ro.y + ro.h - 20 ? { ...ro, h: cy + 30 - ro.y } : ro;
    const anderen = [...plek].filter(([id]) => id !== tk && id !== z);
    if (anderen.some(([id, s]) => id !== o && (raakt(nieuw, s, 40) || raakt(langer, s, 40) || raakt({ x: x0 + 4, y: cy - 1, w: x1 - x0 - 8, h: 2 }, s, 10)))) continue;
    plek.set(tk, nieuw);
    plek.set(o, langer);
    const top = Math.min(rz.y, y), onder = Math.max(rz.y + rz.h, y + m.h);
    plek.set(z, { ...rz, y: top, h: onder - top });
  }
  uit.hoog = Math.max(...[...plek.values()].map((s) => s.y + s.h));
  return uit;
}

/**
 * Rechte lijnen tussen blokken die naast elkaar staan maar niet even hoog zijn: zonder knikpunten
 * tekent het canvas van midden naar midden, met een knik. Hier krijgt zo'n lijn twee punten op de rand,
 * op de hoogte van het midden van het kleinste blok. Vult `routes` aan ("a|b" → punten); wat al een
 * route heeft of een zuil is, blijft.
 */
export function rechteLijnen(plek, randen, routes, zuilen = new Map()) {
  for (const [a, b] of randen) {
    if (a === b || !plek.has(a) || !plek.has(b) || zuilen.has(a) || zuilen.has(b) || routes.has(`${a}|${b}`) || routes.has(`${b}|${a}`)) continue;
    const [l, r] = plek.get(a).x <= plek.get(b).x ? [a, b] : [b, a], rl = plek.get(l), rr = plek.get(r);
    if (rl.x + rl.w >= rr.x) continue; // niet naast elkaar
    const klein = rl.h <= rr.h ? rl : rr, groot = klein === rl ? rr : rl, y = klein.y + klein.h / 2;
    if (Math.abs(y - (groot.y + groot.h / 2)) < 1 || y < groot.y + 16 || y > groot.y + groot.h - 16) continue;
    if ([...plek].some(([id, s]) => id !== a && id !== b && raakt({ x: rl.x + rl.w + 4, y: y - 1, w: rr.x - rl.x - rl.w - 8, h: 2 }, s, 10))) continue;
    const pad = [{ x: rl.x + rl.w, y }, { x: rr.x, y }];
    routes.set(`${a}|${b}`, a === l ? pad : [...pad].reverse());
  }
  return routes;
}

/**
 * De route van een relatie tussen twee packages. `blokken`: Map id → {x,y,w,h} van alle klassen in
 * diagramcoördinaten; `packages`: null als a en b in hetzelfde package staan (dan geen route).
 * Recht als de twee blokken een hoogte delen waar niets tussen staat. Anders de kortste haakse weg met
 * zo min mogelijk knikken, over de gangen langs de blokken (30 naast elk blok), om alle blokken heen.
 * De uiteinden liggen 20 van de rand af (het canvas leidt het uiteinde af uit de eerste knik).
 * Geeft null als er geen vrije weg is; dan tekent het canvas zelf.
 * @returns {Array<{x:number,y:number}>|null} punten van a naar b
 */
export function routeTussenPackages(blokken, a, b, packages, { LOS = 20, GANG = 30, KNIK = 150 } = {}) {
  if (!packages || !blokken.has(a) || !blokken.has(b)) return null;
  const ra = blokken.get(a), rb = blokken.get(b), rechthoeken = [...blokken.values()];
  const [rl, rr] = ra.x <= rb.x ? [ra, rb] : [rb, ra];
  const vrij = (rect, behalve = []) => !rechthoeken.some((s) => !behalve.includes(s) && raakt(rect, s, 10));
  // Recht: een hoogte binnen beide blokken.
  if (rl.x + rl.w + 2 * LOS < rr.x) for (const y of [rl, rr].flatMap((s) => [s.y + s.h / 2, s.y + 30, s.y + s.h - 30, s.y + s.h / 4, s.y + (3 * s.h) / 4])) {
    if (y < rl.y + 16 || y > rl.y + rl.h - 16 || y < rr.y + 16 || y > rr.y + rr.h - 16) continue;
    if (!vrij({ x: rl.x + rl.w + 4, y: y - 1, w: rr.x - rl.x - rl.w - 8, h: 2 }, [rl, rr])) continue;
    const pad = [{ x: rl.x + rl.w + LOS, y }, { x: rr.x - LOS, y }];
    return rl === ra ? pad : pad.reverse();
  }
  // De gangen: naast, boven en onder elk blok, en door het midden van de twee blokken zelf.
  const uniek = (l) => [...new Set(l.map((v) => Math.round(v)))].sort((p, q) => p - q);
  const xs = uniek([...rechthoeken.flatMap((s) => [s.x - GANG, s.x + s.w + GANG]), ra.x + ra.w / 2, rb.x + rb.w / 2]);
  const ys = uniek([...rechthoeken.flatMap((s) => [s.y - GANG, s.y + s.h + GANG]), ra.y + ra.h / 2, rb.y + rb.h / 2]);
  // De vier uitgangen van een blok: het punt op 20 van de rand, het punt in de gang, en de richting (0 → 1 ↓ 2 ← 3 ↑).
  const uitgangen = (s) => { const cx = Math.round(s.x + s.w / 2), cy = Math.round(s.y + s.h / 2); return [
    { rand: { x: s.x + s.w + LOS, y: cy }, x: Math.round(s.x + s.w + GANG), y: cy, d: 0 }, { rand: { x: cx, y: s.y + s.h + LOS }, x: cx, y: Math.round(s.y + s.h + GANG), d: 1 },
    { rand: { x: s.x - LOS, y: cy }, x: Math.round(s.x - GANG), y: cy, d: 2 }, { rand: { x: cx, y: s.y - LOS }, x: cx, y: Math.round(s.y - GANG), d: 3 },
  ].filter((u) => vrij({ x: u.x - 1, y: u.y - 1, w: 2, h: 2 })); };
  const stap = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const sleutel = (xi, yi, d) => (xi * ys.length + yi) * 4 + d;
  const kost = new Map(), vorig = new Map(), open = new Map();
  for (const u of uitgangen(ra)) { const k = sleutel(xs.indexOf(u.x), ys.indexOf(u.y), u.d); kost.set(k, 0); open.set(k, { xi: xs.indexOf(u.x), yi: ys.indexOf(u.y), d: u.d, begin: u }); }
  const doelen = new Map(uitgangen(rb).map((u) => [`${xs.indexOf(u.x)},${ys.indexOf(u.y)}`, u]));
  let beste = null;
  while (open.size) {
    let k = null; for (const c of open.keys()) if (k === null || kost.get(c) < kost.get(k)) k = c;
    const nu = open.get(k), c = kost.get(k); open.delete(k);
    if (beste && c >= beste.kost) break;
    const doel = doelen.get(`${nu.xi},${nu.yi}`);
    if (doel) { const tot = c + (nu.d === (doel.d + 2) % 4 ? 0 : KNIK); if (!beste || tot < beste.kost) beste = { kost: tot, k, doel }; }
    for (let d = 0; d < 4; d++) {
      if (d === (nu.d + 2) % 4) continue;
      const xi = nu.xi + stap[d][0], yi = nu.yi + stap[d][1];
      if (xi < 0 || yi < 0 || xi >= xs.length || yi >= ys.length) continue;
      const x0 = Math.min(xs[nu.xi], xs[xi]), y0 = Math.min(ys[nu.yi], ys[yi]);
      if (!vrij({ x: x0 - 1, y: y0 - 1, w: Math.abs(xs[xi] - xs[nu.xi]) + 2, h: Math.abs(ys[yi] - ys[nu.yi]) + 2 })) continue;
      const n = sleutel(xi, yi, d), nk = c + Math.abs(xs[xi] - xs[nu.xi]) + Math.abs(ys[yi] - ys[nu.yi]) + (d === nu.d ? 0 : KNIK);
      if (kost.has(n) && kost.get(n) <= nk) continue;
      kost.set(n, nk); vorig.set(n, k); open.set(n, { xi, yi, d, begin: nu.begin });
    }
  }
  if (!beste) return null;
  const punten = [];
  let begin = null;
  for (let k = beste.k; k !== undefined; k = vorig.get(k)) { const yi = Math.floor(k / 4) % ys.length, xi = Math.floor(Math.floor(k / 4) / ys.length); punten.unshift({ x: xs[xi], y: ys[yi] }); begin = k; }
  const eerste = uitgangen(ra).find((u) => u.x === punten[0].x && u.y === punten[0].y && sleutel(xs.indexOf(u.x), ys.indexOf(u.y), u.d) === begin);
  const alle = [eerste.rand, ...punten, beste.doel.rand];
  // Punten midden op een recht stuk vallen weg.
  return alle.filter((p, n) => n === 0 || n === alle.length - 1 || !((alle[n - 1].x === p.x && p.x === alle[n + 1].x) || (alle[n - 1].y === p.y && p.y === alle[n + 1].y)));
}
