/**
 * Netlijst → tussenvorm van het toestandsmodel (ADR-0019).
 *
 * Methode: knooppuntanalyse (MNA) op een vaste stap. De matrix wordt één keer opgelost, en alleen
 * de rijen blijven die per monster nodig zijn: de spanningen over de condensatoren (de
 * toestanden), de stuurspanningen van de niet-lineaire bronnen en de uitgangen. Per monster rest
 * een stelsel zo groot als het aantal niet-lineaire stromen.
 *
 * Integratie: de trapeziumregel voor gewone condensatoren, achterwaarts Euler voor de pool van een
 * opamp (ver boven de bemonstering: het trapezium dempt zo'n stijve toestand niet en blijft dan
 * rinkelen).
 *
 * Een schakelaar is een weerstand die aan of uit staat. Elke stand van de schakelaars krijgt een
 * eigen stel matrices; de toestanden lopen over een wissel heen gewoon door.
 *
 * De uitkomst is een gewoon object (JSON): de tussenvorm. Daaruit maakt `schrijfJs` een kern voor
 * de browser; `afleiden.py` (de proef) geeft op dezelfde netlijst dezelfde tussenvorm.
 */
import { leesNetlijst, NietAfleidbaar, GYR } from "./netlijst.js";
import { leesUitdrukking, leidAfNaar, isNul, loopAf, stuurVan } from "./uitdrukking.js";

/**
 * Tot zoveel schakelaars krijgt elke stand een eigen stel matrices (hooguit 64). Zijn het er meer
 * (een schakelmatrix), dan wordt elke schakelaar een lineaire bron: stroom = spanning × geleiding,
 * met de geleiding uit zijn stuuringang. Die bronnen lost de kern samen op, en alleen opnieuw als
 * er een omgaat (zie schrijfJs, lineaire bronnen).
 */
export const MAX_SCHAKELAARS = 6;

/** Lost A·X = RHS op (RHS: lijst kolommen) met Gauss en rijverwisseling. Geeft de lijst kolommen. */
export function losOp(A, RHS) {
  const n = A.length, nr = RHS.length;
  const M = A.map((rij, i) => { const r = new Float64Array(n + nr); r.set(rij); for (let c = 0; c < nr; c++) r[n + c] = RHS[c][i]; return r; });
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
    if (Math.abs(M[p][k]) < 1e-300) throw new NietAfleidbaar("", `de schakeling is niet oplosbaar (singuliere matrix bij onbekende ${k}): zweeft er een knoop, of staan er twee spanningsbronnen parallel?`);
    [M[k], M[p]] = [M[p], M[k]];
    const Mk = M[k], piv = Mk[k];
    for (let i = k + 1; i < n; i++) {
      const Mi = M[i], f = Mi[k] / piv;
      if (f) for (let j = k; j < n + nr; j++) Mi[j] -= f * Mk[j];
    }
  }
  const X = RHS.map(() => new Float64Array(n));
  for (let c = 0; c < nr; c++) {
    const Xc = X[c];
    for (let i = n - 1; i >= 0; i--) {
      let som = 0;
      for (let j = i + 1; j < n; j++) som += M[i][j] * Xc[j];
      Xc[i] = (M[i][n + c] - som) / M[i][i];
    }
  }
  return X;
}

/**
 * @typedef {object} Opties
 * @property {number} fs bemonsteringsfrequentie in Hz (de matrices hangen ervan af)
 * @property {string[]} [uitgangen] wat de kern per monster oplevert: een knoop (`N3`, de spanning), of een stroom in de
 *   spelling van ngspice: `@dd1[id]` (diode), `@rr1[i]` (weerstand, van de eerste naar de tweede knoop),
 *   `@qt1[ic]`, `[ib]`, `[ie]` (transistor, de stroom het pootje in). Standaard de richtlijn `@uitgang`
 * @property {number|null} [klem] harde begrenzing van elke uitgang in volt (de voeding van een opamp); standaard de richtlijn `@klem`, anders geen
 * @property {number} [inslingeren] seconden rekenen op de beginwaarden voor het eerste monster; standaard `@inslingeren`, anders 0,2
 * @property {boolean} [digitaal] false: een digitale chip (de 4017) uit zijn gedragsmodel rekenen in plaats van als
 *   gebeurtenis (om te vergelijken). Standaard true
 * @property {Record<string, import("./digitaal.js").Chip>} [chips] digitale chips op de naam van hun subcircuit (hoofdletters),
 *   naast de ingebouwde uit digitaal.js of in plaats daarvan
 * @property {number} [deelstappen] een monster waarvoor Newton geen oplossing vindt, rekent de kern opnieuw in zoveel
 *   kleinere stappen (een omklap van een comparator); de tussenvorm krijgt daarvoor een tweede model (`fijn`). Standaard 32; 1 is uit
 * @property {number} [dieper] een deelstap waarvoor Newton geen oplossing vindt, rekent de kern opnieuw in zoveel nog
 *   kleinere stappen: het fijne model krijgt zelf weer een fijn model. Standaard 4; 1 is uit
 */

/**
 * @param {string} tekst de netlijst
 * @param {Opties} opties
 * @returns {object} de tussenvorm (zie README.md)
 */
export function leidAf(tekst, opties) {
  const gelezen = leesNetlijst(tekst, { digitaal: opties?.digitaal, chips: opties?.chips });
  const { R, C, V, I, E, B, richtlijnen, apparaten } = gelezen;
  let SW = gelezen.SW;
  if (SW.length > MAX_SCHAKELAARS) {
    for (const e of SW) {
      const [aan, uit] = [1 / e.ron, 1 / e.roff];
      // De stuuringang boven de drempel: dicht. Een steile helling tussen 0 en 1 in plaats van een sprong.
      B.push({ naam: e.naam, a: e.a, b: e.b, u: `V(${e.a},${e.b})*(${uit}+${aan - uit}*min(max((V(${e.stuur})-(${e.vt}))*1e9+0.5,0),1))`, spanning: false, params: {} });
    }
    SW = [];
  }
  const fs = Number(opties?.fs);
  if (!(fs > 0)) throw new Error("leidAf: de bemonsteringsfrequentie (fs) ontbreekt");
  const gevraagd = opties.uitgangen ?? (richtlijnen.uitgang ? [richtlijnen.uitgang] : []);
  if (!gevraagd.length) throw new Error("leidAf: geen uitgang opgegeven (optie uitgangen of richtlijn @uitgang)");
  // Wat een digitale chip leest, levert de kern als extra uitgang achter de gevraagde.
  // Hetzelfde voor de poorten van een lijn met vertraging (T-kaart, tlijn.js).
  const { digitaal, tlijnen } = gelezen;
  const uitgangen = [...gevraagd, ...new Set([...digitaal.flatMap((d) => Object.values(d.lees)), ...tlijnen.flatMap((l) => l.poorten.flat())].filter((k) => k !== "0" && !gevraagd.includes(k)))];
  for (const l of tlijnen) if (!(l.td * fs >= 1)) throw new NietAfleidbaar(l.naam, `de vertraging (${l.td} s) is korter dan één monster op ${fs} Hz`);
  const klem = opties.klem !== undefined ? opties.klem : richtlijnen.klem !== undefined ? Number(richtlijnen.klem) : null;
  const inslingeren = opties.inslingeren ?? (richtlijnen.inslingeren !== undefined ? Number(richtlijnen.inslingeren) : 0.2);
  const T = 1 / fs;

  /** @type {Map<string, number>} */
  const knopen = new Map();
  const kn = (naam) => {
    if (naam === "0") return -1;
    if (!knopen.has(naam)) knopen.set(naam, knopen.size);
    return /** @type {number} */ (knopen.get(naam));
  };
  for (const lijst of [R, C, V, I, SW]) for (const e of lijst) { kn(e.a); kn(e.b); }
  for (const e of E) { kn(e.a); kn(e.b); kn(e.c); kn(e.d); }
  /** @type {[string, string][]} */
  const stuur = [];
  const stuurNr = (a, b) => {
    const i = stuur.findIndex((s) => s[0] === a && s[1] === b);
    return i >= 0 ? i : stuur.push([a, b]) - 1;
  };
  const bomen = B.map((e) => {
    kn(e.a); kn(e.b);
    try { return leesUitdrukking(e.u, stuurNr, e.params); } catch (fout) { throw new NietAfleidbaar(e.naam, /** @type {Error} */ (fout).message); }
  });
  // Een stuurgrootheid is een spanning V(a) − V(b), of de stroom door een spanningsbron: ["I(Vx)", "0"].
  const stroomVan = (a) => (/^I\(.*\)$/i.test(a) ? a.slice(2, -1) : null);
  for (const [a, b] of stuur) {
    const bron = stroomVan(a);
    if (bron === null) { kn(a); kn(b); }
    else if (!V.some((v) => v.naam.toLowerCase() === bron.toLowerCase())) throw new NietAfleidbaar(bron, `I(${bron}) vraagt de stroom door een spanningsbron die niet in de netlijst staat`);
  }
  // Uitgangen: de spanning op een knoop, of de stroom door een onderdeel.
  const stroomNr = (naam) => B.findIndex((e) => e.naam === naam);
  const uit = uitgangen.map((naam) => {
    const m = /^@(.+)\[(\w+)\]$/.exec(naam);
    if (!m) {
      if (naam !== "0" && !knopen.has(naam)) throw new NietAfleidbaar("", `de uitgang ${naam} is geen knoop van de schakeling`);
      return { naam, grootheid: "spanning", knoop: naam };
    }
    const a = apparaten.get(m[1].toLowerCase()), wat = m[2].toLowerCase();
    if (a?.soort === "R" && wat === "i") return { naam, grootheid: "stroom", weerstand: a };
    // De stroom door een spoel is de spanning op haar stroomknoop maal GYR (zie netlijst.js).
    if (a?.soort === "L" && wat === "i") return { naam, grootheid: "stroom", weerstand: { a: a.x, b: "0", w: 1 / GYR } };
    if (a?.soort === "D" && wat === "id") return { naam, grootheid: "stroom", termen: [[stroomNr(a.naam), 1]] };
    if (a?.soort === "Q" && ["ic", "ib", "ie"].includes(wat)) {
      const [ce, be, bc] = ["_ce", "_be", "_bc"].map((x) => stroomNr(a.naam + x)), s = a.pnp ? -1 : 1;
      const termen = wat === "ic" ? [[ce, s], [bc, -s]] : wat === "ib" ? [[be, s], [bc, s]] : [[ce, -s], [be, -s]];
      return { naam, grootheid: "stroom", termen };
    }
    throw new NietAfleidbaar(m[1], `de stroom ${naam} kan het toestandsmodel niet leveren (wel: @d…[id], @r…[i], @l…[i], @q…[ic|ib|ie])`);
  });

  const nk = knopen.size;
  // Elke tak brengt een onbekende stroom mee: een spanningsbron, een E, en een B met V=.
  const takken = [...V, ...E.filter((e) => !e.stroom), ...B.filter((e) => e.spanning)];
  const n = nk + takken.length;
  // Ingangen: eerst de spanningsbronnen (elk een tak), dan de stroombronnen (een stroom op twee knopen).
  const nV = V.length, nu = nV + I.length, nc = C.length, m = B.length, nw = stuur.length, nin = nu + nc;

  // rust: het werkpunt (gelijkstroom). Een condensator is dan open (1e15 Ω, zodat geen knoop zweeft)
  // en de toestanden doen niet mee: alleen de ingangen en de niet-lineaire stromen.
  const GT = 1e3;   // de doorverbinding van een lijn in het werkpunt, in siemens
  const bouw = (bits, rust = false) => {
    const A = Array.from({ length: n }, () => new Float64Array(n));
    const g = (a, b, w) => {                       // geleiding w tussen a en b
      if (a >= 0) A[a][a] += w;
      if (b >= 0) A[b][b] += w;
      if (a >= 0 && b >= 0) { A[a][b] -= w; A[b][a] -= w; }
    };
    // Een lijn met vertraging geeft in het werkpunt de spanning van de ene poort door aan de andere, en de
    // stroom die er aan de ene kant in gaat komt er aan de andere uit; haar min-knopen blijven los van elkaar
    // (zoals ngspice). Haar Z0 is dan open, en tussen de poorten staat een geleiding GT op het verschil v1 − v2.
    for (const e of R) g(kn(e.a), kn(e.b), rust && e.lijn ? 1e-15 : 1 / e.w);
    if (rust) for (const l of tlijnen) {
      const q = [[kn(l.poorten[0][0]), 1], [kn(l.poorten[0][1]), -1], [kn(l.poorten[1][0]), -1], [kn(l.poorten[1][1]), 1]];
      for (const [a, sa] of q) for (const [b, sb] of q) if (a >= 0 && b >= 0) A[a][b] += GT * sa * sb;
    }
    SW.forEach((e, k) => g(kn(e.a), kn(e.b), 1 / (bits[k] ? e.ron : e.roff)));
    for (const e of C) g(kn(e.a), kn(e.b), rust ? 1e-15 : ((e.stijf ? 1 : 2) * e.w) / T);
    for (const e of E) {
      if (!e.stroom) continue;                     // stroom w·(Vc−Vd) van a door de bron naar b
      const c = kn(e.c), d = kn(e.d);
      for (const [rij, s] of [[kn(e.a), 1], [kn(e.b), -1]]) {
        if (rij < 0) continue;
        if (c >= 0) A[rij][c] += s * e.w;
        if (d >= 0) A[rij][d] -= s * e.w;
      }
    }
    const kolU = Array.from({ length: nu }, () => new Float64Array(n));
    takken.forEach((e, t) => {
      const rij = nk + t, a = kn(e.a), b = kn(e.b);
      if (a >= 0) { A[a][rij] += 1; A[rij][a] += 1; }
      if (b >= 0) { A[b][rij] -= 1; A[rij][b] -= 1; }
      if (t < nV) kolU[t][rij] = 1;                // Va − Vb = u
      else if (/** @type {any} */ (e).spanning) { /* Va − Vb = f(w): de kolom staat bij de niet-lineaire bronnen */ }
      else {
        const c = kn(/** @type {any} */ (e).c), d = kn(/** @type {any} */ (e).d);
        if (c >= 0) A[rij][c] -= /** @type {any} */ (e).w;
        if (d >= 0) A[rij][d] += /** @type {any} */ (e).w;
      }
    });
    I.forEach((e, j) => {                          // stroombron a→b: verlaat a, komt binnen in b
      if (kn(e.a) >= 0) kolU[nV + j][kn(e.a)] -= 1;
      if (kn(e.b) >= 0) kolU[nV + j][kn(e.b)] += 1;
    });
    const kolH = (rust ? [] : C).map((e) => {                    // condensator: stroom uit a = (2C/T)·vC − h
      const k = new Float64Array(n);
      if (kn(e.a) >= 0) k[kn(e.a)] += 1;
      if (kn(e.b) >= 0) k[kn(e.b)] -= 1;
      return k;
    });
    const kolI = B.map((e) => {                    // bron a→b: verlaat a, komt binnen in b
      const k = new Float64Array(n);
      if (e.spanning) { k[nk + takken.indexOf(e)] = 1; return k; }   // V=: de waarde van de tak
      if (kn(e.a) >= 0) k[kn(e.a)] -= 1;
      if (kn(e.b) >= 0) k[kn(e.b)] += 1;
      return k;
    });
    const S = losOp(A, [...kolU, ...kolH, ...kolI]);  // S[kolom][onbekende]
    const rij = (a, b) => S.map((kol) => (a >= 0 ? kol[a] : 0) - (b >= 0 ? kol[b] : 0));
    const nl = rust ? nu : nin;
    const deel = (rijen) => [rijen.map((r) => r.slice(0, nl)), rijen.map((r) => r.slice(nl))];
    // In het werkpunt achter de condensatoren ook de spanning op elke lijn en de stroom erdoor (poort 1 in,
    // poort 2 uit): daarmee vult de kern haar (tlVul).
    const lijnRijen = !rust ? [] : tlijnen.flatMap((l) => {
      const [v1, v2] = l.poorten.map(([plus, min]) => rij(kn(plus), kn(min)));
      return [v1, v1.map((x, k) => GT * (x - v2[k]))];
    });
    // En met chips ook elke uitgang die een spanning is: daaruit lezen de chips in het werkpunt hun pootjes.
    const chipRijen = !rust || !digitaal.length ? [] : uit.map((u) => (u.grootheid === "spanning" ? rij(kn(u.knoop), -1) : S.map(() => 0)));
    const [CL, CI] = deel([...C.map((e) => rij(kn(e.a), kn(e.b))), ...lijnRijen, ...chipRijen]);
    const [WL, WI] = deel(stuur.map(([a, b]) => {
      const bron = stroomVan(a);
      if (bron === null) return rij(kn(a), kn(b));
      // De stroom door een spanningsbron (van + door de bron naar −) is de onbekende van haar tak.
      const t = nk + V.findIndex((v) => v.naam.toLowerCase() === bron.toLowerCase());
      return S.map((kol) => kol[t]);
    }));
    if (rust) return { WL, WI, CL, CI };
    const [YL, YI] = deel(uit.map((u) => {
      if (u.grootheid === "spanning") return rij(kn(u.knoop), -1);
      if (u.weerstand) return rij(kn(u.weerstand.a), kn(u.weerstand.b)).map((x) => x / u.weerstand.w);
      const r = new Array(nin + m).fill(0);
      for (const [k, f] of u.termen) r[nin + k] += f;
      return r;
    }));
    return { WL, WI, CL, CI, YL, YI, rust: bouw(bits, true) };
  };
  const standen = [];
  for (let c = 0; c < 1 << SW.length; c++) standen.push(bouw(SW.map((_, k) => (c >> k) & 1)));

  const stromen = B.map((e, k) => {
    /** @type {[number, any][]} */
    const df = [];
    for (let q = 0; q < nw; q++) {
      let dq;
      try { dq = leidAfNaar(bomen[k], q); } catch (fout) { throw new NietAfleidbaar(e.naam, /** @type {Error} */ (fout).message); }
      if (!isNul(dq)) df.push([q, dq]);
    }
    return { naam: e.naam, ...(e.spanning ? { spanning: true } : {}), f: bomen[k], df };
  });

  const model = {
    soort: "toestandsmodel",
    versie: 1,
    fs,
    inslingeren,
    telling: { knopen: nk, onbekenden: n },
    ingangen: [...V, ...I.map((e) => ({ ...e, stroom: true }))].map((e) => ({ naam: e.naam, knoop: e.a, tegen: e.b, bron: e.bron, ...(e.stroom ? { stroom: true } : {}) })),
    toestanden: C.map((e) => ({ naam: e.naam, regel: e.stijf ? "euler" : "trapezium", ha: ((e.stijf ? 1 : 4) * e.w) / T, hb: e.stijf ? 0 : -1 })),
    stuurspanningen: stuur,
    stromen,
    uitgangen: uit.map((u) => ({ naam: u.naam, grootheid: u.grootheid, klem: u.grootheid === "spanning" ? klem : null })),
    schakelaars: SW.map((e) => {
      const ingang = V.findIndex((v) => v.a === e.stuur && v.b === "0");
      if (ingang < 0) throw new NietAfleidbaar(e.naam, `de stuuringang ${e.stuur} van de schakelaar hangt niet aan een spanningsbron`);
      return { naam: e.naam, ingang, drempel: e.vt };
    }),
    standen,
    oplosser: "stroom",
    // Lijnen met vertraging: de vertraging in monsters, per poort de uitgangen van + en − (-1: aarde), per poort de bron.
    tlijnen: tlijnen.map((l) => ({
      naam: l.naam,
      z0: l.z0,
      monsters: l.td * fs,
      lees: l.poorten.map((p) => p.map((k) => (k === "0" ? -1 : uitgangen.indexOf(k)))),
      zet: l.zet.map((bron) => V.findIndex((v) => v.naam === bron)),
    })),
    // Digitale chips (gebeurtenissen): per gelezen pin het nummer van de uitgang (-1: aarde), per uitgang het nummer van de bron.
    digitaal: digitaal.map((d) => ({
      naam: d.naam,
      soort: d.soort,
      chip: d.chip,
      lees: Object.fromEntries(Object.entries(d.lees).map(([p, k]) => [p, k === "0" ? -1 : uitgangen.indexOf(k)])),
      zet: Object.fromEntries(Object.entries(d.zet).map(([p, bron]) => [p, V.findIndex((v) => v.naam === bron)])),
    })),
  };
  model.oplosser = kiesOplosser(model);
  const klaar = JSON.parse(JSON.stringify(model, (_, v) => (ArrayBuffer.isView(v) ? Array.from(/** @type {any} */ (v)) : v)));
  // Deelstappen: dezelfde schakeling op een K keer kleinere stap, voor de monsters die niet convergeren.
  const K = Math.round(opties?.deelstappen ?? 32);
  if (K > 1) {
    klaar.deelstappen = K;
    // Het fijne model krijgt zelf weer deelstappen (dieper), maar dan niet verder: twee lagen.
    klaar.fijn = leidAf(tekst, { ...opties, fs: fs * K, deelstappen: opties?.dieper ?? 4, dieper: 1 });
  }
  return klaar;
}

/**
 * De koppeling van de stromen naar de stuurspanningen over alle standen heen (per plek de grootste
 * waarde), en welke stuurspanningen daar niet van afhangen: die liggen per monster vast.
 * Wat verwaarloosbaar is, geldt per bron (per kolom): haar eenheid en haar grootste werking zijn
 * de maat. Eén drempel voor alles laat de kleine versterking van een spanningsbron wegvallen
 * naast een stroombron op een knoop van een gigaohm.
 * @returns {{WI: number[][], grens: number[], vast: boolean[]}}
 */
export function koppeling(model) {
  const nw = model.stuurspanningen.length, m = model.stromen.length;
  const WI = Array.from({ length: nw }, (_, q) => Array.from({ length: m }, (_, k) =>
    model.standen.reduce((beste, st) => (Math.abs(st.WI[q][k]) > Math.abs(beste) ? st.WI[q][k] : beste), model.standen[0].WI[q][k])));
  const grens = Array.from({ length: m }, (_, k) => 1e-13 * WI.reduce((g, rij) => Math.max(g, Math.abs(rij[k])), 0));
  return { WI, grens, vast: WI.map((rij) => rij.every((x, k) => Math.abs(x) <= grens[k])) };
}

/**
 * Wat per monster vooraf uit te rekenen is, buiten Newton om. Een stuurgrootheid waar geen
 * niet-lineaire bron op inwerkt ligt vast zodra de ingangen en toestanden bekend zijn; een bron
 * die alleen van zulke grootheden afhangt (de frequentiestroom van een filterchip uit zijn
 * stuurspanning, de logica van een multiplexer) is dan ook bekend, en daarmee weer de grootheden
 * waar alleen zij op inwerkt. Zo valt een keten van bronnen weg uit het stelsel.
 * @returns {{WI: number[][], grens: number[], wVast: boolean[], xVoor: boolean[],
 *   stappen: ({w: number} | {x: number})[]}} `stappen`: de volgorde waarin het vaste deel uit te rekenen is
 */
export function volgorde(model) {
  const { WI, grens } = koppeling(model);
  const nw = model.stuurspanningen.length, m = model.stromen.length;
  const wVast = Array(nw).fill(false), xVoor = Array(m).fill(false);
  const hangtAf = model.stromen.map((s) => [...new Set(stuurVan(s.f))]);
  /** @type {({w: number} | {x: number})[]} */
  const stappen = [];
  for (let erbij = true; erbij;) {
    erbij = false;
    for (let q = 0; q < nw; q++) {
      if (!wVast[q] && WI[q].every((x, k) => xVoor[k] || Math.abs(x) <= grens[k])) { wVast[q] = true; stappen.push({ w: q }); erbij = true; }
    }
    for (let k = 0; k < m; k++) {
      if (!xVoor[k] && hangtAf[k].every((q) => wVast[q])) { xVoor[k] = true; stappen.push({ x: k }); erbij = true; }
    }
  }
  return { WI, grens, wVast, xVoor, stappen };
}

/**
 * Newton in de stromen (snel; goed voor tanh) of in de junctiespanningen (nodig voor een exponent
 * die van de oplossing afhangt: diode, transistor). Een exponent van een stuurspanning die per
 * monster vastligt (de toonhoogte van een OTA-cel) telt niet mee.
 */
function kiesOplosser(model) {
  const { wVast: vast, xVoor } = volgorde(model);
  let spanning = false;
  model.stromen.forEach((s, k) => { if (!xVoor[k]) loopAf(s.f, (x) => { if (x.t === "exp" && stuurVan(x.a).some((q) => !vast[q])) spanning = true; }); });
  return spanning ? "spanning" : "stroom";
}
