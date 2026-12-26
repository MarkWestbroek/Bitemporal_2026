/**
 * Tussenvorm → JavaScript: de stapfunctie van het toestandsmodel als tekst, die de browser zelf
 * compileert (route c uit het plan Live simulatie). Geen compiler in de keten, en toch
 * gegenereerde code: de matrices staan uitgeschreven in de tekst, alleen de termen die niet nul
 * zijn, en elke tanh of exp wordt één keer per Newton-ronde uitgerekend.
 *
 * Twee oplossers, gekozen bij het afleiden (`model.oplosser`):
 *  - "stroom": Newton in de niet-lineaire stromen, met een startwaarde uit de vorige twee monsters;
 *  - "spanning": Newton in de junctiespanningen met de stapbegrenzing van SPICE (pnjlim), voor
 *    diode en transistor. Convergeert een monster niet, dan geldt de beste tussenstand en telt de
 *    kern dat (`teller.nietGeconvergeerd`, `teller.slechtste`).
 * Beide lossen het stelsel per blok op: delen die elkaar maar één kant op beïnvloeden (klok →
 * teller → decoder → led) krijgen elk een eigen Newton, in volgorde (zie README, Blokken).
 * Een monster zonder oplossing rekent de kern opnieuw in deelstappen, met een tweede kern op een
 * kleinere stap (`model.fijn`; zie README, Deelstappen).
 *
 * `schrijfKern` geeft de code en de getallen apart, om een kern bij een andere stand te hergebruiken
 * (README, Vorm en getallen).
 * `schrijfJs` geeft de romp van een functie die de kern teruggeeft; `maakKern` voert die uit. In
 * een AudioWorklet of onder een streng beveiligingsbeleid kan de tekst ook als module geladen
 * worden (`schrijfModule`).
 */
import { volgorde } from "./afleiden.js";
import { schrijfChips } from "./digitaal.js";
import { isNul, leidAfNaar, loopAf, stuurVan } from "./uitdrukking.js";
import { schrijfTlijnen } from "./tlijn.js";

const lit = (x) => {
  if (!Number.isFinite(x)) throw new Error(`geen eindig getal in het model: ${x}`);
  return x < 0 ? `(${String(x)})` : String(Object.is(x, -0) ? 0 : x);
};
/** Zoveel tekens aan uitgangen gaan er hooguit in één functie (ruim onder de 60 KB bytecode van V8). */
const UIT_STUK = 12000;
/** Hoeveel ronden de chips in het werkpunt hooguit meedoen (zie werkpunt): genoeg voor een keten, eindig voor een ring. */
const CHIP_RONDEN = 16;
const OP = { "+": "+", "-": "-", "*": "*", "/": "/" };
const KEUZE = new Set(["min", "max", "kies"]);
const FN = { exp: "lexp", tanh: "Math.tanh", ln: "Math.log", sqrt: "Math.sqrt", atan: "Math.atan", splus: "splus", sigm: "sigm" };

/**
 * @param {object} model de tussenvorm van `leidAf`
 * @param {{maxRondes?: number, tolerantie?: number, zonderWerkpunt?: boolean, zonderLineair?: boolean, overbemonster?: number, omklap?: number, zonderOmklap?: boolean, zonderOpdelen?: boolean, binnen?: boolean, zonderVanNul?: boolean, termen?: Set<string>}} [opties] maxRondes:
 *   bovengrens van Newton per monster (standaard 30, bij "spanning" 40); een vaste, lage grens
 *   maakt de rekentijd per blok voorspelbaar. zonderWerkpunt: laat de kern voor het werkpunt weg.
 *   zonderLineair: houd ook de lineaire bronnen in Newton (alleen om mee te vergelijken).
 *   overbemonster: het model is afgeleid op dit veelvoud van de frequentie die de kern naar buiten
 *   geeft; `blok` rekent zoveel monsters per monster dat het afgeeft, met een laagdoorlaatfilter
 *   ertussen (tegen het terugvouwen van boventonen). Standaard 1: geen filter
 *   omklap: de sprong van het argument van een drempel (tanh) binnen één monster waarboven de kern dat
 *   monster in deelstappen rekent (standaard 1; zie README, Omklapmoment). zonderOmklap: niet doen.
 *   zonderOpdelen: schrijf de blokken van Newton binnen de stapfunctie in plaats van elk als eigen
 *   functie (alleen om mee te vergelijken; zie README, Opdelen). binnen: dit is de kern van de deelstappen
 *   in een andere kern (zonder digitale chips: die rekent de buitenste).
 *   termen: een verzameling die de aanroeper bij elke stand weer meegeeft, zodat de vorm gelijk blijft
 *   (README, Vorm en getallen). getallen, laag, gaNr: voor de kernen in een kern, niet voor de aanroeper.
 * @returns {string} de romp van een functie zonder argumenten die de kern teruggeeft
 */
export function schrijfJs(model, opties = {}) {
  const { vorm, getallen } = schrijfKern(model, opties);
  return `"use strict";\nconst G = new Float64Array([${getallen.join(", ")}]);\n${vorm}`;
}

/**
 * De kern in twee delen: de vorm (de code, met `G[…]` waar een coëfficiënt staat) en de getallen die in
 * G horen. Een andere stand van een potmeter geeft meestal dezelfde vorm met andere getallen: dan is een
 * kern die al draait te hergebruiken (`kern.opnieuw(getallen)`, zie `Voorraad` in menger.js) in plaats
 * van dezelfde code opnieuw te compileren, die V8 dan weer koud begint te rekenen (zie README, Vorm en getallen).
 * @param {object} model
 * @param {Parameters<typeof schrijfJs>[1]} [opties]
 * @returns {{vorm: string, getallen: number[]}} `vorm` is de romp van een functie met één argument, G (Float64Array)
 */
export function schrijfKern(model, opties = {}) {
  // De kernen hierbinnen (deelstappen, werkpunt) schrijven hun getallen in dezelfde lijst.
  const getallen = opties.getallen ?? [];
  const nrs = new Map();
  /** Een plek in G voor een getal van het model. */
  const inG = (x) => {
    if (!Number.isFinite(x)) throw new Error(`geen eindig getal in het model: ${x}`);
    return getallen.push(x === 0 ? 0 : x) - 1;
  };
  /** Een reeks getallen als stuk van G. */
  const reeks = (lijst) => { const van = getallen.length; for (const x of lijst) inG(x); return `G.subarray(${van}, ${getallen.length})`; };
  const { standen, stromen, toestanden, ingangen, uitgangen, schakelaars } = model;
  const NU = ingangen.length, NC = toestanden.length, M = stromen.length, NW = model.stuurspanningen.length, NY = uitgangen.length;
  const NIN = NU + NC;
  const meer = standen.length > 1;
  // vast: stuurgrootheden die per monster vooraf bekend zijn; xVoor: bronnen die alleen daarvan
  // afhangen en dus buiten Newton blijven; R: de bronnen die Newton oplost.
  const { WI: WIg, grens, wVast: vast, xVoor, stappen } = volgorde(model);
  const R0 = [...Array(M).keys()].filter((k) => !xVoor[k]);
  const spanning = model.oplosser === "spanning";
  const MAXIT = opties.maxRondes ?? (spanning ? 40 : 30);
  const TOLV = opties.tolerantie ?? 1e-9;
  // Newton is klaar onder de tolerantie, of als hij niet meer kleiner wordt terwijl de stap al onder de
  // grens van SPICE ligt (1 µV; voor stromen 1e-6 relatief): dan is alleen afrondingsruis over. Zonder
  // dat bleef het MS-20-filter (drie diodeparen in de lus van een opamp met versterking 2e5) rond
  // 5 nV schommelen en telde de kern bij volle resonantie 16 % van de monsters als niet opgelost.
  const RUIS_V = Math.max(TOLV, 1e-6);
  const KLAAR_I = "grootste < 1e-12 + 1e-9 * schaal || (grootste < 1e-12 + 1e-6 * schaal && grootste > 0.5 * vorige)";
  const OS = Math.max(1, Math.round(opties.overbemonster ?? 1));
  const OMKLAP = opties.omklap ?? 1;
  // Het filter terug: een sinc met een Blackman-venster, ruim 16 monsters van de uitvoer lang. De
  // lengte is zo gekozen dat de vertraging precies acht monsters van de uitvoer is, voor elke
  // factor: monster s van de uitvoer hoort bij tijdstip (s − 8) / fs.
  const TAPS = 18 * OS - 1;
  const kolommen = { WL: NIN, CL: NIN, YL: NIN, WI: M, CI: M, YI: M };

  const vasteCoef = (mat, r, k) => {
    const sleutel = `${mat},${r},${k}`;
    if (!nrs.has(sleutel)) nrs.set(sleutel, inG(standen[0][mat][r][k]));
    return `G[${nrs.get(sleutel)}]`;
  };
  const coef = (mat, r, k) => (meer ? `${mat}[${r * kolommen[mat] + k}]` : vasteCoef(mat, r, k));
  // Welke termen de vorm heeft. Een term die nul hoort te zijn komt uit de afleiding soms als precies 0 en
  // soms als een afrondingsrest (1e-19), en dat wisselt per stand van een potmeter. Met `termen` (een
  // verzameling die de aanroeper bij elke stand weer meegeeft) blijft een term die er één keer was: hij
  // telt dan met 0 mee. De uitkomst blijft gelijk, en de vorm ook.
  const termen = opties.termen, laag = opties.laag ?? "";
  const nietNul = (mat, r, k) => {
    const sleutel = termen && `${laag}${mat},${r},${k}`;
    if (termen?.has(sleutel)) return true;
    if (!standen.some((st) => st[mat][r][k] !== 0)) return false;
    termen?.add(sleutel);
    return true;
  };
  const inNaam = (k) => (k < NU ? `u[${k}]` : `h[${k - NU}]`);
  const som = (termen) => (termen.length ? termen.join(" + ") : "0");
  /** Een rij van het lineaire deel: ingangen en toestanden, en zo gevraagd de stromen. */
  const lin = (matL, r, matI) => {
    const t = [];
    for (let k = 0; k < NIN; k++) if (nietNul(matL, r, k)) t.push(`${coef(matL, r, k)} * ${inNaam(k)}`);
    if (matI) for (let k = 0; k < M; k++) if (nietNul(matI, r, k)) t.push(`${coef(matI, r, k)} * i[${k}]`);
    return som(t);
  };

  // ── uitdrukkingen: tussenresultaten per monster (p…) en per Newton-ronde (t…) ──
  // pre: per monster, buiten Newton (p…); voor: per blok, met wat eerdere blokken al opgelost hebben
  // (v…); body: per Newton-ronde (t…). Elk blok krijgt een eigen body en voor.
  const pre = [], memoP = new Map();
  let body = [], memoT = new Map(), voor = [], memoV = new Map(), volgnr = 0;
  /** Stuurgrootheden die dit monster al opgelost zijn door een eerder blok. */
  let klaar = new Set();
  // Omklappen: elke drempel bewaart het argument van haar tanh in ga[j] (de laatste waarde die de kern
  // uitrekende), zodat de kern na een monster ziet of ze binnen dat monster omklapte. Een drempel is een
  // tanh die bij een getal opgeteld wordt, zoals `0.5*(1+tanh(k*x))` (een logisch niveau van 0 tot 1: de
  // vorm van drempel() in de chipmodellen). Een tanh die met iets vermenigvuldigd wordt (de stroom van
  // een OTA: Iabc·tanh(V/2VT)) telt niet mee: die beweegt bij een groot signaal elk monster ver, zonder
  // dat er iets omklapt. Herkend op het argument, zodat ook de afgeleiden dezelfde ga[j] gebruiken.
  // De kern van de deelstappen deelt de nummering (opties.gaNr), zodat zijn argumenten na een monster terug kunnen.
  const gaNr = opties.gaNr ?? new Map();
  const drempels = new Set();
  {
    const isGetal = (x) => x && x.t === "c";
    const zoek = (n) => {
      if ((n.t === "+" || n.t === "-") && ((n.a.t === "tanh" && isGetal(n.b)) || (n.b.t === "tanh" && isGetal(n.a)))) drempels.add(JSON.stringify((n.a.t === "tanh" ? n.a : n.b).a));
      for (const x of [n.a, n.b, n.da, n.db]) if (x) zoek(x);
    };
    for (const st of stromen) zoek(st.f);
  }
  const fn = (n, a) => {
    // pow heeft zijn exponent als getal in b (zie uitdrukking.js); een macht 0 of 1 komt bij het afleiden voor.
    if (n.t === "pow") return n.b.v === 1 ? a : n.b.v === 0 ? "1" : `Math.pow(${a}, ${lit(n.b.v)})`;
    if (n.t !== "tanh" || !drempels.has(JSON.stringify(n.a))) return `${FN[n.t]}(${a})`;
    if (!gaNr.has(a)) gaNr.set(a, gaNr.size);
    return `Math.tanh(ga[${gaNr.get(a)}] = ${a})`;
  };
  const tmp = (lijst, voorvoegsel, code) => {
    const memo = voorvoegsel === "p" ? memoP : voorvoegsel === "v" ? memoV : memoT;
    if (!memo.has(code)) { memo.set(code, `${voorvoegsel}${volgnr++}`); lijst.push(`const ${memo.get(code)} = ${code};`); }
    return memo.get(code);
  };
  const kaal = (n) => {
    if (n.t === "c") return lit(n.v);
    if (n.t === "w") return `w0_${n.q}`;
    if (n.t === "neg") return `(-${kaal(n.a)})`;
    if (OP[n.t]) return `(${kaal(n.a)} ${OP[n.t]} ${kaal(n.b)})`;
    if (!FN[n.t] && n.t !== "pow" && !KEUZE.has(n.t)) throw new Error(`onbekende knoop ${n.t}`);
    if (n.t === "min" || n.t === "max" || n.t === "kies") return keuze(n, kaal);
    return fn(n, kaal(n.a));
  };
  /** min, max en hun afgeleide: da als a de kleinste (grootste) is, anders db. */
  const keuze = (n, hoe) => (n.t === "kies"
    ? `(${hoe(n.a)} ${n.w === "max" ? ">=" : "<="} ${hoe(n.b)} ? ${hoe(n.da)} : ${hoe(n.db)})`
    : `Math.${n.t}(${hoe(n.a)}, ${hoe(n.b)})`);
  /** Als kaal, maar een stuurgrootheid die niet vast is heet w_q (opgelost door een eerder blok). */
  const half = (n) => {
    if (n.t === "c") return lit(n.v);
    if (n.t === "w") return vast[n.q] ? `w0_${n.q}` : `w_${n.q}`;
    if (n.t === "neg") return `(-${half(n.a)})`;
    if (OP[n.t]) return `(${half(n.a)} ${OP[n.t]} ${half(n.b)})`;
    if (n.t === "min" || n.t === "max" || n.t === "kies") return keuze(n, half);
    return fn(n, half(n.a));
  };
  const gen = (n) => {
    if (n.t === "c") return lit(n.v);
    if (n.t === "w") return vast[n.q] ? `w0_${n.q}` : `w_${n.q}`;
    const ws = stuurVan(n);
    if (ws.length && ws.every((q) => vast[q])) return tmp(pre, "p", kaal(n));
    if (ws.length && ws.every((q) => vast[q] || klaar.has(q))) return tmp(voor, "v", half(n));
    if (n.t === "neg") return `(-${gen(n.a)})`;
    if (OP[n.t]) return `(${gen(n.a)} ${OP[n.t]} ${gen(n.b)})`;
    if (n.t === "min" || n.t === "max" || n.t === "kies") return keuze(n, gen);
    return tmp(body, "t", fn(n, gen(n.a)));
  };
  // Ook hier blijft wat bij een eerdere stand koppelde in de vorm (zie termen): een rest rond de grens telt dan mee.
  const koppelt = (q, k) => {
    const sleutel = termen && `${laag}k${q},${k}`;
    if (termen?.has(sleutel)) return true;
    if (!(Math.abs(WIg[q][k]) > grens[k])) return false;
    termen?.add(sleutel);
    return true;
  };
  // De volgorde van de onbekenden in het stelsel: telkens de bron die op de minste andere inwerkt
  // (kleinste graad), zodat het vegen weinig nullen vult. Het antwoord verandert er niet door.
  const R = (() => {
    const buren = new Map(R0.map((r) => [r, new Set()]));
    for (const r of R0) for (const [q] of stromen[r].df) if (!vast[q]) for (const c of R0) if (c !== r && koppelt(q, c)) { buren.get(r).add(c); buren.get(c).add(r); }
    const uit = [];
    while (buren.size) {
      let beste = -1;
      for (const [r, b] of buren) if (beste < 0 || b.size < buren.get(beste).size) beste = r;
      const b = [...buren.get(beste)];
      buren.delete(beste);
      for (const x of b) { buren.get(x).delete(beste); for (const y of b) if (y !== x) buren.get(x).add(y); }
      uit.push(beste);
    }
    return uit;
  })();
  const U = [...Array(NW).keys()].filter((q) => !vast[q]);

  /** Gauss met rijverwisseling op de platte matrix A (N rijen, N+1 kolommen), uitkomst in d. */
  const gauss = (N) => {
    const S = N + 1;
    return [
      `for (let k = 0; k < ${N}; ++k) {`,
      `  let p = k, pw = Math.abs(A[k * ${S} + k]);`,
      `  for (let r = k + 1; r < ${N}; ++r) { const x = Math.abs(A[r * ${S} + k]); if (x > pw) { pw = x; p = r; } }`,
      `  if (p !== k) for (let c = k; c <= ${N}; ++c) { const x = A[k * ${S} + c]; A[k * ${S} + c] = A[p * ${S} + c]; A[p * ${S} + c] = x; }`,
      // Veel plekken zijn nul (een bron werkt maar op een paar andere in): die rijen slaat hij over.
      `  for (let r = k + 1; r < ${N}; ++r) { const g = A[r * ${S} + k] / A[k * ${S} + k]; if (g !== 0) for (let c = k; c <= ${N}; ++c) A[r * ${S} + c] -= g * A[k * ${S} + c]; }`,
      `}`,
      `for (let r = ${N - 1}; r >= 0; --r) { let s = A[r * ${S} + ${N}]; for (let c = r + 1; c < ${N}; ++c) s -= A[r * ${S} + c] * d[c]; d[r] = s / A[r * ${S} + r]; }`,
    ];
  };

  /**
   * Sterk samenhangende componenten (Tarjan) van een gerichte graaf op 0..n-1, in de volgorde
   * waarin ze op te lossen zijn: een component komt na alle componenten waar hij van afhangt.
   * @param {number} n @param {(v: number) => number[]} naar de knopen die van v afhangen
   */
  const componenten = (n, naar) => {
    const index = Array(n).fill(-1), laag = Array(n).fill(0), op = Array(n).fill(false), stapel = [], uit = [];
    let teller = 0;
    const bezoek = (v0) => {
      // zonder recursie: een stapel van [knoop, volgende buur]
      const werk = [[v0, 0]];
      index[v0] = laag[v0] = teller++; stapel.push(v0); op[v0] = true;
      while (werk.length) {
        const top = werk[werk.length - 1], v = top[0], buren = naar(v);
        if (top[1] < buren.length) {
          const w = buren[top[1]++];
          if (index[w] < 0) { index[w] = laag[w] = teller++; stapel.push(w); op[w] = true; werk.push([w, 0]); }
          else if (op[w]) laag[v] = Math.min(laag[v], index[w]);
        } else {
          werk.pop();
          if (werk.length) { const u = werk[werk.length - 1][0]; laag[u] = Math.min(laag[u], laag[v]); }
          if (laag[v] === index[v]) { const c = []; let w; do { w = stapel.pop(); op[w] = false; c.push(w); } while (w !== v); uit.push(c.sort((x, y) => x - y)); }
        }
      }
    };
    for (let v = 0; v < n; v++) if (index[v] < 0) bezoek(v);
    return uit.reverse();                            // Tarjan geeft ze afnemers eerst
  };
  /** Spanning: blokken van stuurgrootheden. q → p als een bron die van q afhangt op p inwerkt. */
  function blokkenSpanning() {
    const naar = U.map((q) => {
      const p = new Set();
      for (const k of R) if (stromen[k].df.some(([x]) => x === q)) for (const [j, x] of U.entries()) if (koppelt(x, k)) p.add(j);
      return [...p];
    });
    return componenten(U.length, (v) => naar[v]).map((c) => c.map((j) => U[j]));
  }
  /** Stroom: blokken van bronnen. k → r als k inwerkt op een stuurgrootheid waar r van afhangt. */
  function blokkenStroom() {
    const naar = R.map((k) => R.flatMap((r, j) => (stromen[r].df.some(([q]) => !vast[q] && koppelt(q, k)) ? [j] : [])));
    // binnen een blok de volgorde van R (kleinste graad eerst) houden
    return componenten(R.length, (v) => naar[v]).map((c) => c.map((j) => R[j]));
  }
  /**
   * Knikgrens: Newton stopt op de knik van een min of max in plaats van eroverheen te springen.
   *
   * Een begrensde bron (`min(grens, max(0, V − drempel)/R)`: een open collector met stroomgrens) is
   * stuksgewijs recht, met vlakke stukken waar de afgeleide nul is. Newton rekent op het stuk waar
   * hij staat, springt naar een ander vlak stuk en weer terug, en ziet het schuine stuk ertussen
   * nooit (gemeld door ONDERDEELBIEB, 24-12: elk monster niet geconvergeerd). De remedie is die van
   * Katzenelson voor stuksgewijs lineaire netwerken: loop de stap van Newton af tot de eerste knik,
   * stap daar net overheen en reken verder op het stuk erachter.
   *
   * Per knik is h = a − b het verschil van de twee takken. Met de afgeleide van h langs de stap volgt
   * waar h van teken wisselt; de kleinste fractie over alle knikken geldt voor de hele stap. Zijn de
   * takken zelf krom, dan is die plek een schatting, en dan werkt het als demping. De grens geldt pas
   * vanaf ronde KNIK_VANAF: wat eerder convergeert rekent precies zoals voorheen. Een ronde die begrensd
   * is mag niet als klaar gelden (de stap is dan klein omdat de knik dichtbij is, niet de oplossing),
   * tenzij het de tweede achter elkaar is: dan ligt de oplossing op de knik zelf.
   * @param {number[]} bronnen de bronnen van het blok
   * @param {(q: number) => boolean} onbekend zoekt Newton deze stuurgrootheid?
   * @param {(q: number) => string} dw code voor de verandering van stuurgrootheid q onder de stap d ("" als die er niet is)
   * @param {number} n het aantal onbekenden van het blok (de lengte van d)
   * @returns {string[]} regels voor in de lus, na het oplossen van d; leeg als het blok geen knik heeft
   */
  const KNIK_VANAF = 3;
  function knikgrens(bronnen, onbekend, dw, n) {
    const gezien = new Set(), regels = [];
    for (const r of bronnen) loopAf(stromen[r].f, (x) => {
      if (x.t !== "min" && x.t !== "max") return;
      const h = { t: "-", a: x.a, b: x.b }, sleutel = JSON.stringify(h);
      if (gezien.has(sleutel)) return;
      gezien.add(sleutel);
      const termen = [...new Set(stuurVan(h))].filter(onbekend)
        .map((q) => [dw(q), leidAfNaar(h, q)]).filter(([code, dq]) => code && !isNul(dq))
        .map(([code, dq]) => `${gen(dq)} * (${code})`);
      if (termen.length) regels.push(`    { const h = ${gen(h)}, dh = ${termen.join(" + ")}; if (h * (h + dh) < 0) { const l = -h / dh; if (l < lam) lam = l; } }`);
    });
    if (!regels.length) return [];
    return [
      `  if (it >= ${KNIK_VANAF}) {`,
      `    let lam = 1;`,
      ...regels,
      // Net over de knik heen, zodat de volgende ronde op het stuk erachter rekent.
      `    lam = lam * 1.000001 + 1e-12;`,
      `    if (lam < 1) { for (let j = 0; j < ${n}; ++j) d[j] *= lam; ++knik; } else knik = 0;`,
      `  }`,
    ];
  }
  /** Newton in de junctiespanningen van één blok, met pnjlim; Ub: de stuurgrootheden van het blok. */
  function blokSpanning(Ub) {
    const Rb = R.filter((k) => Ub.some((q) => koppelt(q, k)));
    const Nb = Ub.length, S = Nb + 1;
    const fC = Rb.map((r) => `const f${r} = ${gen(stromen[r].f)};`);
    /** @type {Map<string, string>} */
    const Dn = new Map();
    for (const r of Rb) for (const [q, dq] of stromen[r].df) if (Ub.includes(q)) Dn.set(`${r},${q}`, tmp(body, "t", gen(dq)));
    const aC = [], iC = [], upd = [];
    Ub.forEach((q, ai) => {
      Ub.forEach((pq, bi) => {
        const t = Rb.filter((k) => Dn.has(`${k},${pq}`) && koppelt(q, k)).map((k) => ` - ${coef("WI", q, k)} * ${Dn.get(`${k},${pq}`)}`).join("");
        aC.push(`A[${ai * S + bi}] = ${ai === bi ? 1 : 0}${t};`);
      });
      aC.push(`A[${ai * S + Nb}] = -(w_${q} - w0_${q}${Rb.filter((k) => koppelt(q, k)).map((k) => ` - ${coef("WI", q, k)} * f${k}`).join("")});`);
    });
    for (const k of Rb) iC.push(`i[${k}] = f${k}${Ub.map((q, ai) => (Dn.has(`${k},${q}`) ? ` + ${Dn.get(`${k},${q}`)} * d[${ai}]` : "")).join("")};`);
    Ub.forEach((q, ai) => {
      const vt = vtq.get(q), bv = bvq.get(q);
      const nieuw = vt === undefined ? null
        : bv === undefined ? `pnjlim(w_${q} + d[${ai}], w_${q}, ${lit(vt)}, ${lit(20 * vt)})`
        : `${lit(-bv[0])} - pnjlim(${lit(-bv[0])} - pnjlim(w_${q} + d[${ai}], w_${q}, ${lit(vt)}, ${lit(20 * vt)}), ${lit(-bv[0])} - w_${q}, ${lit(bv[1])}, ${lit(2 * bv[1])})`;
      if (nieuw === null) upd.push(`{ const a = Math.abs(d[${ai}]); if (a > grootste) grootste = a; w_${q} += d[${ai}]; }`);
      else upd.push(`{ const wn = ${nieuw}; const a = Math.abs(wn - w_${q}); if (a > grootste) grootste = a; if (Math.abs(wn - (w_${q} + d[${ai}])) > 1e-12) begrensd = true; w_${q} = wn; }`);
    });
    const kg = knikgrens(Rb, (q) => Ub.includes(q), (q) => `d[${Ub.indexOf(q)}]`, Nb);
    const regels = [`let nbest = 1e300, it = 0, vorige = Infinity${kg.length ? ", knik = 0" : ""};`, `for (; it < ${MAXIT}; ++it) {`];
    regels.push(...[...body, ...fC, ...aC].map((r) => "  " + r));
    regels.push(`  { let nrm = 0; for (let r = 0; r < ${Nb}; ++r) { const x = A[r * ${S} + ${Nb}]; nrm += x * x; }`);
    regels.push(`    if (nrm < nbest) { nbest = nrm; ${Ub.map((q) => `wb[${q}] = w_${q};`).join(" ")} ${Rb.map((k) => `ib[${k}] = f${k};`).join(" ")} } }`);
    regels.push(...gauss(Nb).map((r) => "  " + r), ...kg);
    regels.push(`  let grootste = 0, begrensd = ${kg.length ? "knik === 1" : "false"};`);
    regels.push(...[...iC, ...upd].map((r) => "  " + r));
    regels.push(`  if (!begrensd && (grootste < ${lit(TOLV)} || (grootste < ${lit(RUIS_V)} && grootste > 0.5 * vorige))) { ++it; break; }`, `  vorige = grootste;`, `}`);
    // Niet geconvergeerd (een omklap): de beste tussenstand geldt.
    regels.push(`if (it >= ${MAXIT}) { ${Ub.map((q) => `w_${q} = wb[${q}];`).join(" ")} ${Rb.map((k) => `i[${k}] = ib[${k}];`).join(" ")} if (nbest > teller.slechtste) teller.slechtste = nbest; mis = true; }`);
    regels.push(`if (it > ronde) ronde = it;`);
    for (const q of Ub) klaar.add(q);
    return regels;
  }
  /** Newton in de bronwaarden van één blok; Rb: de bronnen van het blok. */
  function blokStroom(Rb) {
    const Nb = Rb.length, S = Nb + 1;
    const nodig = [...new Set(Rb.flatMap((k) => stromen[k].df.map(([q]) => q)))].filter((q) => !vast[q] && !klaar.has(q));
    const wC = nodig.map((q) => `w_${q} = w0_${q}${R.filter((k) => koppelt(q, k)).map((k) => ` + ${coef("WI", q, k)} * i[${k}]`).join("")};`);
    const fC = Rb.map((r) => `const f${r} = ${gen(stromen[r].f)};`);
    const aC = [];
    Rb.forEach((r, ri) => {
      /** @type {Map<number, string[]>} */
      const termen = new Map();
      for (const [q, dq] of stromen[r].df) {
        if (vast[q] || klaar.has(q)) continue;
        const naam = tmp(body, "t", gen(dq));
        Rb.forEach((c, ci) => { if (koppelt(q, c)) termen.set(ci, [...(termen.get(ci) || []), `${naam} * ${coef("WI", q, c)}`]); });
      }
      for (let ci = 0; ci < Nb; ci++) aC.push(`A[${ri * S + ci}] = ${ri === ci ? 1 : 0}${(termen.get(ci) || []).map((t) => ` - ${t}`).join("")};`);
      aC.push(`A[${ri * S + Nb}] = f${r} - i[${r}];`);
    });
    const kg = knikgrens(Rb, (q) => nodig.includes(q), (q) => Rb.map((c, ci) => (koppelt(q, c) ? `${coef("WI", q, c)} * d[${ci}]` : "")).filter(Boolean).join(" + "), Nb);
    const regels = [`let it = 0, vorige = Infinity${kg.length ? ", knik = 0" : ""};`, `for (; it < ${MAXIT}; ++it) {`];
    regels.push(...[...wC, ...body, ...fC, ...aC, ...gauss(Nb)].map((r) => "  " + r), ...kg);
    regels.push(`  let grootste = 0, schaal = 0;`);
    Rb.forEach((k, j) => regels.push(`  { i[${k}] += d[${j}]; const a = Math.abs(d[${j}]), b = Math.abs(i[${k}]); if (a > grootste) grootste = a; if (b > schaal) schaal = b; }`));
    regels.push(`  if (${kg.length ? `knik !== 1 && (${KLAAR_I})` : KLAAR_I}) { ++it; break; }`, `  vorige = grootste;`, `}`);
    regels.push(`if (it >= ${MAXIT}) mis = true;`, `if (it > ronde) ronde = it;`);
    // Stuurgrootheden waarvan nu alle bronnen opgelost zijn: hun eindwaarde, voor de blokken hierna.
    const af = new Set([...klaarBronnen, ...Rb]);
    for (const k of Rb) klaarBronnen.add(k);
    for (const q of U) {
      if (klaar.has(q) || !R.every((k) => !koppelt(q, k) || af.has(k))) continue;
      regels.push(`w_${q} = w0_${q}${R.filter((k) => koppelt(q, k)).map((k) => ` + ${coef("WI", q, k)} * i[${k}]`).join("")};`);
      klaar.add(q);
    }
    return regels;
  }
  const klaarBronnen = new Set();
  // pnjlim: de thermische spanning per stuurgrootheid uit de exponenten in de bronnen
  /** @type {Map<number, number>} */
  const vtq = new Map();
  /** @type {Map<number, [number, number]>} */
  const bvq = new Map();
  for (const s of stromen) {
    loopAf(s.f, (x) => {
      if (x.t !== "exp" || x.a.t !== "/" || x.a.b.t !== "c") return;
      const t = x.a.a;
      if (t.t === "w") vtq.set(t.q, Math.min(vtq.get(t.q) ?? 1e9, x.a.b.v));
      // Doorslag: exp((0 − w − BV) / c)
      if (t.t === "-" && t.b.t === "c" && t.a.t === "-" && t.a.b.t === "w") bvq.set(t.a.b.q, [t.b.v, x.a.b.v]);
    });
  }

  const stap = [];
  if (meer) {
    stap.push(`let cfg = 0;${schakelaars.map((s, k) => ` if (u[${s.ingang}] > ${lit(s.drempel)}) cfg |= ${1 << k};`).join("")}`);
    stap.push(`const WL = WLc[cfg], WI = WIc[cfg], CL = CLc[cfg], CI = CIc[cfg], YL = YLc[cfg], YI = YIc[cfg];`);
  }
  // Het vaste deel, in de volgorde waarin het bekend wordt: een stuurgrootheid uit de ingangen, de
  // toestanden en de bronnen die al bekend zijn; dan de bronnen die alleen daarvan afhangen.
  const w0 = (q) => `const w0_${q} = ${lin("WL", q)}${[...Array(M).keys()].filter((k) => xVoor[k] && koppelt(q, k)).map((k) => ` + ${coef("WI", q, k)} * i[${k}]`).join("")};`;
  for (const s of stappen) stap.push("w" in s ? w0(s.w) : `i[${s.x}] = ${kaal(stromen[s.x].f)};`);
  for (const q of U) stap.push(w0(q));

  let N = 0;                                         // grootte van het Newton-stelsel
  /** @type {string[][]} */
  const blokFuncties = [];                           // de blokken als eigen functies (opdelen)
  const gedeeldW0 = new Set(), gedeeldP = new Set();
  // Een bron die recht evenredig is met wat Newton zoekt, met een factor die per monster vastligt
  // (een schakelaar van een multiplexer: stroom = spanning × geleiding, de geleiding uit de adreslijnen).
  const lineair = (k) => stromen[k].df.every(([q, dq]) => vast[q] || stuurVan(dq).every((x) => vast[x]));
  const Ln = spanning || opties.zonderLineair ? [] : R.filter(lineair);
  const extra = [];                                  // extra regels bovenaan de kern (rijen voor het lineaire deel)
  /** @type {null | {Ln: number[], Nn: number[], nL: number, nN: number}} */
  let linPad = null;
  if (Ln.length > 1) {
    // ── Lineaire bronnen eruit, dan Newton over de rest ──
    // Voor de lineaire bronnen geldt x_L = G·w + c, met G en c vast per monster. Ingevuld in
    // w = w0 + W·x geeft dat x_L = Bi·r + K·x_N. De matrices Bi en K, en wat ze betekenen voor de
    // stuurgrootheden van Newton (We, Tc), de uitgangen (YB, YK) en de toestanden (CB, CK), rekent
    // de kern alleen opnieuw uit als G verandert (een andere stand), niet per monster. Per monster
    // blijft over: het rechterlid r, een paar producten met die matrices, en Newton over de echt
    // niet-lineaire bronnen. De lineaire bronnen zelf rekent hij niet meer één voor één uit.
    const Nn = R.filter((k) => !lineair(k));
    const nL = Ln.length, nN = Nn.length;
    N = nN;
    const S = nN + 1, B2 = 2 * nL;
    const UN = [...new Set(Nn.flatMap((k) => stuurVan(stromen[k].f)))].filter((q) => !vast[q]);
    const nU = UN.length;
    // G: per lineaire bron haar afgeleiden naar de stuurgrootheden die Newton zoekt.
    const G = Ln.flatMap((k, l) => stromen[k].df.filter(([q]) => !vast[q]).map(([q, dq]) => ({ l, q, code: kaal(dq) })));
    const nG = G.length;
    const nul = (n) => (n.t === "w" && !vast[n.q] ? { t: "c", v: 0 } : { ...n, ...(n.a ? { a: nul(n.a) } : {}), ...(n.b ? { b: nul(n.b) } : {}) });
    linPad = { Ln, Nn, nL, nN };
    // Alleen de bronnen die meedoen (25-12). Een schakelaar die open staat (een kruispunt van een schakelmatrix:
    // stroom = spanning × geleiding, met geleiding 0) heeft een rij van enkel nullen in G en een rechterlid nul:
    // haar stroom is nul en ze verandert niets aan de rest. De kern houdt daarom bij welke bronnen een geleiding
    // hebben (act), en rekent bij een andere stand en per monster alleen over die. Een MT8816 met 128 kruispunten
    // kost dan wat er dicht staat. Een bron met een vast deel naast haar geleiding (geen zuivere schakelaar)
    // doet altijd mee.
    const nulVast = (n) => (n.t === "c" ? n.v === 0 : n.t === "neg" ? nulVast(n.a) : n.t === "*" ? nulVast(n.a) || nulVast(n.b)
      : n.t === "/" ? nulVast(n.a) : n.t === "+" || n.t === "-" ? nulVast(n.a) && nulVast(n.b) : false);
    const altijd = Ln.map((k) => (nulVast(nul(stromen[k].f)) ? 0 : 1));
    const F = (n) => `new Float64Array(${n})`, I = (lijst) => `new Int32Array(${JSON.stringify(lijst)})`;
    extra.push(
      `const Gl = ${I(G.map((g) => g.l))}, Gq = ${I(G.map((g) => g.q))}, Lk = ${I(Ln)}, Nk = ${I(Nn)}, UNq = ${I(UN)};`,
      `const Gv = ${F(nG)}.fill(NaN), gn = ${F(nG)}, Bi = ${F(nL * nL)}, Kc = ${F(nL * nN)}, We = ${F(nU * nN)}, Tc = ${F(nU * nL)}, Mm = ${F(nL * B2)}, GWN = ${F(nL * nN)};`,
      `const rl = ${F(nL)}, w0e = ${F(nU)}, YB = ${F(NY * nL)}, YK = ${F(NY * nN)}, CB = ${F(NC * nL)}, CK = ${F(NC * nN)};`,
      `const altijd = new Uint8Array(${JSON.stringify(altijd)}), aktief = new Uint8Array(${nL}), act = new Int32Array(${nL}), plek = new Int32Array(${nL}), rc = ${F(nL)};   // welke lineaire bronnen meedoen`,
      `let cfgC = -1, nA = 0;`,
      // Dun (26-12): van de gevouwen rijen van de uitgangen en de toestanden alleen wat niet nul is. sv is per
      // monster het rechterlid van de actieve lineaire bronnen (rc) met daarachter de stromen van Newton.
      `const sv = ${F(nL + nN)}, YP = new Int32Array(${NY + 1}), YX = new Int32Array(${NY * (nL + nN)}), YV = ${F(NY * (nL + nN))}, CP = new Int32Array(${NC + 1}), CX = new Int32Array(${NC * (nL + nN)}), CV = ${F(NC * (nL + nN))};`,
      ...(meer ? [] : ["WI", "YI", "CI"].map((mat) => `const ${mat}p = ${reeks(standen[0][mat].flat())};`)),
    );
    if (meer) stap.push(`const WIp = WI, YIp = YI, CIp = CI;`);
    G.forEach((g, e) => stap.push(`gn[${e}] = ${g.code};`));
    stap.push(
      `{ let anders = ${meer ? "cfg !== cfgC" : "false"}; for (let e = 0; e < ${nG} && !anders; ++e) anders = gn[e] !== Gv[e];`,
      `  if (anders) {`,
      `    Gv.set(gn);${meer ? " cfgC = cfg;" : ""}`,
      // Wie doet mee: een bron met een geleiding, of een die altijd meedoet. plek: haar nummer onder de actieven (−1: niet).
      `    aktief.set(altijd); for (let e = 0; e < ${nG}; ++e) if (gn[e] !== 0) aktief[Gl[e]] = 1;`,
      `    nA = 0; for (let l = 0; l < ${nL}; ++l) { if (aktief[l]) { plek[l] = nA; act[nA++] = l; } else plek[l] = -1; }`,
      // Mm, Bi, Kc en GWN tellen alleen de actieve bronnen, in de volgorde van act; de rijen blijven nL of B2 breed.
      `    for (let a = 0; a < nA; ++a) { for (let c = 0; c < nA; ++c) { Mm[a * ${B2} + c] = a === c ? 1 : 0; Mm[a * ${B2} + ${nL} + c] = a === c ? 1 : 0; } for (let c = 0; c < ${nN}; ++c) GWN[a * ${nN} + c] = 0; }`,
      `    for (let e = 0; e < ${nG}; ++e) {`,
      `      const a = plek[Gl[e]], g = gn[e], rij = Gq[e] * ${M};`,
      `      if (a < 0) continue;`,
      `      for (let m = 0; m < nA; ++m) Mm[a * ${B2} + m] -= g * WIp[rij + Lk[act[m]]];`,
      `      for (let c = 0; c < ${nN}; ++c) GWN[a * ${nN} + c] += g * WIp[rij + Nk[c]];`,
      `    }`,
      // Gauss-Jordan met rijverwisseling: Bi = (I − G·W_LL)⁻¹, over de actieve bronnen
      `    for (let k = 0; k < nA; ++k) {`,
      `      let p = k, pw = Math.abs(Mm[k * ${B2} + k]);`,
      `      for (let r = k + 1; r < nA; ++r) { const x = Math.abs(Mm[r * ${B2} + k]); if (x > pw) { pw = x; p = r; } }`,
      `      if (p !== k) for (let c = 0; c < nA; ++c) { let x = Mm[k * ${B2} + c]; Mm[k * ${B2} + c] = Mm[p * ${B2} + c]; Mm[p * ${B2} + c] = x; x = Mm[k * ${B2} + ${nL} + c]; Mm[k * ${B2} + ${nL} + c] = Mm[p * ${B2} + ${nL} + c]; Mm[p * ${B2} + ${nL} + c] = x; }`,
      `      const piv = 1 / Mm[k * ${B2} + k];`,
      `      for (let c = 0; c < nA; ++c) { Mm[k * ${B2} + c] *= piv; Mm[k * ${B2} + ${nL} + c] *= piv; }`,
      `      for (let r = 0; r < nA; ++r) { if (r === k) continue; const g = Mm[r * ${B2} + k]; if (g !== 0) for (let c = 0; c < nA; ++c) { Mm[r * ${B2} + c] -= g * Mm[k * ${B2} + c]; Mm[r * ${B2} + ${nL} + c] -= g * Mm[k * ${B2} + ${nL} + c]; } }`,
      `    }`,
      `    for (let r = 0; r < nA; ++r) for (let c = 0; c < nA; ++c) Bi[r * ${nL} + c] = Mm[r * ${B2} + ${nL} + c];`,
      `    for (let r = 0; r < nA; ++r) for (let c = 0; c < ${nN}; ++c) { let x = 0; for (let j = 0; j < nA; ++j) x += Bi[r * ${nL} + j] * GWN[j * ${nN} + c]; Kc[r * ${nN} + c] = x; }`,
      // Wat het lineaire deel betekent voor een rij van W, Y of C: rij·Bi en rij·K (kolommen van Bi: de actieven).
      `    const vouw = (P, rij, DB, DK, r) => {`,
      `      for (let c = 0; c < nA; ++c) { let x = 0; for (let j = 0; j < nA; ++j) { const w = P[rij + Lk[act[j]]]; if (w !== 0) x += w * Bi[j * ${nL} + c]; } DB[r * ${nL} + c] = x; }`,
      `      for (let c = 0; c < ${nN}; ++c) { let x = 0; for (let j = 0; j < nA; ++j) { const w = P[rij + Lk[act[j]]]; if (w !== 0) x += w * Kc[j * ${nN} + c]; } DK[r * ${nN} + c] = x; }`,
      `    };`,
      `    for (let r = 0; r < ${nU}; ++r) { vouw(WIp, UNq[r] * ${M}, Tc, We, r); for (let c = 0; c < ${nN}; ++c) We[r * ${nN} + c] += WIp[UNq[r] * ${M} + Nk[c]]; }`,
      `    for (let r = 0; r < ${NY}; ++r) vouw(YIp, r * ${M}, YB, YK, r);`,
      `    for (let r = 0; r < ${NC}; ++r) vouw(CIp, r * ${M}, CB, CK, r);`,
      `    dun(YB, YK, ${NY}, YP, YX, YV); dun(CB, CK, ${NC}, CP, CX, CV);`,
      `  }`,
      `}`,
    );
    // Per monster: het rechterlid van het lineaire deel, en wat het aan de stuurgrootheden van Newton toevoegt.
    Ln.forEach((k, l) => {
      const van = G.map((g, e) => ({ ...g, e })).filter((g) => g.l === l);
      stap.push(`rl[${l}] = ${[...van.map((g) => `gn[${g.e}] * w0_${g.q}`), kaal(nul(stromen[k].f))].join(" + ")};`);
    });
    stap.push(`for (let a = 0; a < nA; ++a) sv[a] = rc[a] = rl[act[a]];`);
    if (nU) stap.push(`for (let r = 0; r < ${nU}; ++r) { let x = 0; for (let m = 0; m < nA; ++m) x += Tc[r * ${nL} + m] * rc[m]; w0e[r] = x; }`);
    const fC = Nn.map((r) => `const f${r} = ${gen(stromen[r].f)};`);
    const aC = [];
    Nn.forEach((r, ri) => {
      const afg = stromen[r].df.filter(([q]) => !vast[q]).map(([q, dq]) => [UN.indexOf(q), tmp(body, "t", gen(dq))]);
      for (let ci = 0; ci < nN; ci++) aC.push(`A[${ri * S + ci}] = ${ri === ci ? 1 : 0}${afg.map(([u, naam]) => ` - ${naam} * We[${u * nN + ci}]`).join("")};`);
      aC.push(`A[${ri * S + nN}] = f${r} - i[${r}];`);
    });
    stap.push(...pre);
    for (const k of Nn) stap.push(`{ const v = 2 * i[${k}] - i1[${k}]; i1[${k}] = i[${k}]; i[${k}] = v; }`);
    const kg = nN ? knikgrens(Nn, (q) => UN.includes(q), (q) => Nn.map((_, c) => `We[${UN.indexOf(q) * nN + c}] * d[${c}]`).join(" + "), nN) : [];
    stap.push(`let it = 0, vorige = Infinity${kg.length ? ", knik = 0" : ""};`);
    if (nN) {
      stap.push(`for (; it < ${MAXIT}; ++it) {`);
      UN.forEach((q, u) => stap.push(`  const w_${q} = w0_${q} + w0e[${u}]${Nn.map((k, c) => ` + We[${u * nN + c}] * i[${k}]`).join("")};`));
      stap.push(...[...body, ...fC, ...aC, ...gauss(nN)].map((r) => "  " + r), ...kg);
      stap.push(`  let grootste = 0, schaal = 0;`);
      Nn.forEach((k, j) => stap.push(`  { i[${k}] += d[${j}]; const a = Math.abs(d[${j}]), b = Math.abs(i[${k}]); if (a > grootste) grootste = a; if (b > schaal) schaal = b; }`));
      stap.push(`  if (${kg.length ? `knik !== 1 && (${KLAAR_I})` : KLAAR_I}) { ++it; break; }`, `  vorige = grootste;`, `}`);
      stap.push(`if (it >= ${MAXIT}) ++teller.nietGeconvergeerd;`);
    }
  } else if (R.length > 0) {
    // ── Newton per blok ──
    // Het stelsel valt uiteen in blokken die elkaar maar één kant op beïnvloeden (de sterk
    // samenhangende componenten van de koppeling): een klok stuurt een teller, de teller een
    // decoder, de decoder een led. Elk blok krijgt zijn eigen Newton, in de volgorde waarin ze
    // bekend worden; wat een eerder blok al opgelost heeft is voor een later blok een vast getal,
    // en wat daar alleen van afhangt staat buiten zijn lus (v…). Een blok dat stilstaat (een
    // teller tussen twee klokflanken) is na één ronde klaar. Het antwoord is hetzelfde als met
    // één groot stelsel: de blokken maken alleen de nullen in de Jacobiaan zichtbaar.
    const blokken = opties.zonderBlokken ? [spanning ? U : R] : (spanning ? blokkenSpanning() : blokkenStroom());
    // pre groeit nog terwijl de blokken geschreven worden: eerst de blokken in een eigen lijst.
    // Elk blok als eigen functie (opdelen): V8 optimaliseert een functie alleen onder ongeveer 60 KB
    // bytecode (--max-optimized-bytecode-size). Een stem met filter en LFO kwam daar met één stapfunctie
    // net boven en rekende toen bijna drie keer zo traag. Wat de blokken delen gaat via arrays: de
    // stuurgrootheden in WS, de vaste in W0, de voorberekende waarden (p…) in P; binnen een blok zijn
    // het weer gewone lokale namen.
    const opdelen = !opties.zonderOpdelen;
    const st = [];
    st.push(opdelen ? `ronde = 0; mis = false;` : `let ronde = 0, mis = false;`);
    if (spanning) st.push(opdelen ? `WS.set(wv);` : `let ${U.map((q) => `w_${q} = wv[${q}]`).join(", ")};`);
    else {
      // Startwaarde uit de vorige twee monsters.
      for (const k of R) st.push(`{ const v = 2 * i[${k}] - i1[${k}]; i1[${k}] = i[${k}]; i[${k}] = v; }`);
      st.push(opdelen ? `WS.fill(0);` : `let ${U.map((q) => `w_${q} = 0`).join(", ")};`);
    }
    const blokCode = (lijnen) => {
      if (!opdelen) { st.push(`{`, ...lijnen.map((r) => "  " + r), `}`); return; }
      const tekst = lijnen.join("\n");
      const namen = (re) => [...new Set([...tekst.matchAll(re)].map((m) => +m[1]))].sort((a, b) => a - b);
      const ws = namen(/\bw_(\d+)\b/g), w0s = namen(/\bw0_(\d+)\b/g), ps = namen(/\bp(\d+)\b/g);
      for (const q of w0s) gedeeldW0.add(q);
      for (const n of ps) gedeeldP.add(n);
      const kop = [];
      if (w0s.length || ps.length) kop.push(`const ${[...w0s.map((q) => `w0_${q} = W0[${q}]`), ...ps.map((n) => `p${n} = P[${n}]`)].join(", ")};`);
      if (ws.length) kop.push(`let ${ws.map((q) => `w_${q} = WS[${q}]`).join(", ")};`);
      const staart = ws.length ? [ws.map((q) => `WS[${q}] = w_${q};`).join(" ")] : [];
      blokFuncties.push([`function blok${blokFuncties.length}() {`, ...[...kop, ...lijnen, ...staart].map((r) => "  " + r), `}`]);
      st.push(`blok${blokFuncties.length - 1}();`);
    };
    for (const blok of blokken) {
      body = []; memoT = new Map(); voor = []; memoV = new Map();
      const regels = spanning ? blokSpanning(blok) : blokStroom(blok);
      N = Math.max(N, blok.length);
      blokCode([...voor, ...regels]);
    }
    if (spanning) {
      // Bronnen die op geen enkele stuurgrootheid van Newton inwerken (alleen op uitgangen en toestanden).
      body = []; memoT = new Map(); voor = []; memoV = new Map();
      const rest = R.filter((k) => !U.some((q) => koppelt(q, k)));
      const regels = rest.map((k) => `i[${k}] = ${gen(stromen[k].f)};`);
      if (rest.length) blokCode([...voor, ...body, ...regels]);
      st.push(opdelen ? `wv.set(WS);` : U.map((q) => `wv[${q}] = w_${q};`).join(" "));
    }
    st.push(`if (mis) ++teller.nietGeconvergeerd;`);
    st.push(`const it = ronde;`);
    // De vaste stuurgrootheden en voorberekende waarden die een blok leest, in hun arrays.
    const deel = [
      ...[...gedeeldW0].sort((a, b) => a - b).map((q) => `W0[${q}] = w0_${q};`),
      ...[...gedeeldP].sort((a, b) => a - b).map((n) => `P[${n}] = p${n};`),
    ];
    stap.push(...pre, ...(deel.length ? [deel.join(" ")] : []), ...st);
  }
  if (R.length > 0) stap.push(`teller.rondes += it; if (it > teller.meesteRondes) teller.meesteRondes = it;`);
  if (linPad && linPad.nN) stap.push(linPad.Nn.map((k, c) => `sv[${linPad.nL + c}] = i[${k}];`).join(" "));
  stap.push(`++teller.stappen;`);
  // Uitgangen en de nieuwe toestanden: eerst alles uitrekenen op de oude toestand, dan pas bijwerken.
  // Met lineaire bronnen buiten Newton: hun bijdrage komt uit de gevouwen matrices (rij·Bi·r + rij·K·x_N).
  const lijn2 = (matL, r, matI, DB, DK) => {
    if (!linPad) return lin(matL, r, matI);
    const t = [];
    for (let k = 0; k < NIN; k++) if (nietNul(matL, r, k)) t.push(`${coef(matL, r, k)} * ${inNaam(k)}`);
    for (let k = 0; k < M; k++) if (!linPad.Ln.includes(k) && nietNul(matI, r, k)) t.push(`${coef(matI, r, k)} * i[${k}]`);
    return `${som(t)} + vouwRl(${DB === "YB" ? "YP, YX, YV" : "CP, CX, CV"}, ${r})`;
  };
  // Een condensator op de voeding heeft niets te maken met een bron op een logische lijn: haar rij is daar nul.
  // Op de matrixkaart van MusicBrain (18 lineaire bronnen, 13 in Newton, 125 rijen) rekende de kern per monster
  // 3900 producten waarvan de meeste met nul.
  if (linPad) extra.push(
    `/** Van elke rij van DB (tegen de actieve lineaire bronnen) en DK (tegen Newton) alleen wat niet nul is: P het begin per rij, X de plek in sv, V de waarde. */`,
    `function dun(DB, DK, rijen, P, X, V) { let p = 0; for (let r = 0; r < rijen; ++r) { P[r] = p; for (let c = 0; c < nA; ++c) { const v = DB[r * ${linPad.nL} + c]; if (v !== 0) { X[p] = c; V[p++] = v; } } for (let c = 0; c < ${linPad.nN}; ++c) { const v = DK[r * ${linPad.nN} + c]; if (v !== 0) { X[p] = ${linPad.nL} + c; V[p++] = v; } } } P[rijen] = p; }`,
    `function vouwRl(P, X, V, r) { let x = 0; for (let p = P[r], e = P[r + 1]; p < e; ++p) x += V[p] * sv[X[p]]; return x; }`,
  );
  const uitRegels = uitgangen.map((uit, j) => {
    const v = lijn2("YL", j, "YI", "YB", "YK");
    return uit.klem === null || uit.klem === undefined ? `y[${j}] = ${v};` : `{ const v = ${v}; y[${j}] = v > ${lit(uit.klem)} ? ${lit(uit.klem)} : v < ${lit(-uit.klem)} ? ${lit(-uit.klem)} : v; }`;
  });
  // Ook de uitgangen opdelen: het scherm vraagt alle knopen, en 77 rijen van de stem samen brengen de
  // stapfunctie weer boven de grens van V8 (zie opdelen hierboven). Ze lezen alleen; een rij schrijft haar y.
  /** @type {string[][]} */
  const uitFuncties = [];
  const matNamen = meer ? "WL, WI, CL, CI, YL, YI" : "";
  if (opties.zonderOpdelen || uitRegels.join("").length < UIT_STUK) stap.push(...uitRegels);
  else {
    let deel = [], lengte = 0;
    const sluit = () => { if (deel.length) { uitFuncties.push([`function uit${uitFuncties.length}(${matNamen}) {`, ...deel.map((r) => "  " + r), `}`]); stap.push(`uit${uitFuncties.length - 1}(${matNamen});`); } deel = []; lengte = 0; };
    for (const r of uitRegels) { if (lengte + r.length > UIT_STUK) sluit(); deel.push(r); lengte += r.length; }
    sluit();
  }
  toestanden.forEach((_, c) => stap.push(`const vc${c} = ${lijn2("CL", c, "CI", "CB", "CK")};`));
  // Nadreunen dempen. Zet een begrensde bron (min, max) de stroom door een spoel of de spanning over een
  // condensator ineens vast, dan blijft bij het trapezium de stroom door die toestand om en om springen:
  // i(n+1) = −i(n), voor altijd (een relais op de stroomgrens van een ULN2803A: de uitgang wisselt per
  // monster tussen 1 en 8,5 V rond de juiste 4,7 V). Herkend aan de stroom zelf: haar verandering keert
  // twee monsters achter elkaar precies om. Dan geldt voor het geheugen van alle toestanden het gemiddelde van de laatste
  // twee stromen (dat is de stroom volgens achterwaarts Euler), en is het trillen weg. Een gewoon signaal
  // doet dit niet: daarvoor moet het op de halve bemonsteringsfrequentie liggen. Alleen in een kern met
  // een min of max; de rest rekent zoals het was. Zie README, Nadreunen.
  const dempen = !opties.binnen && !opties.zonderDempen && toestanden.some((t) => t.hb === -1)
    && stromen.some((b) => { let knik = false; loopAf(b.f, (x) => { if (x.t === "min" || x.t === "max") knik = true; }); return knik; });
  if (dempen) extra.push(`const dTr = new Float64Array(${NC}), zTr = new Uint8Array(${NC});   // nadreunen: de vorige verandering van de stroom, en of die omkeerde`);
  if (dempen) {
    // Eerst kijken of er een toestand nadreunt, dan alle toestanden van het trapezium samen bijwerken:
    // gekoppelde spoelen (een transformator) horen bij elkaar, en los van elkaar dempen haalt ze uiteen.
    const tr = toestanden.map((t, c) => (t.hb === -1 ? c : -1)).filter((c) => c >= 0);
    stap.push(`let dreunt = false;`);
    for (const c of tr) stap.push(`const iO${c} = h[${c}] - ${lit(toestanden[c].ha / 2)} * vcl[${c}], iN${c} = ${lit(toestanden[c].ha / 2)} * vc${c} - h[${c}], dN${c} = iN${c} - iO${c}; { const dO = dTr[${c}], z = dN${c} * dO < 0 && Math.abs(dN${c} + dO) < 0.1 * Math.abs(dN${c}); if (z && zTr[${c}]) dreunt = true; zTr[${c}] = z ? 1 : 0; }`);
    stap.push(`if (dreunt) {`, `  ++teller.gedempt;`);
    for (const c of tr) stap.push(`  { const iz = 0.5 * (iN${c} + iO${c}); h[${c}] = ${lit(toestanden[c].ha / 2)} * vc${c} + iz; dTr[${c}] = iz - iO${c}; zTr[${c}] = 0; }`);
    stap.push(`} else {`);
    for (const c of tr) stap.push(`  h[${c}] = ${lit(toestanden[c].ha)} * vc${c} - h[${c}]; dTr[${c}] = dN${c};`);
    stap.push(`}`);
    toestanden.forEach((t, c) => stap.push(t.hb === -1 ? `vcl[${c}] = vc${c};` : `h[${c}] = ${lit(t.ha)} * vc${c}${t.hb === 0 ? "" : ` + ${lit(t.hb)} * h[${c}]`}; vcl[${c}] = vc${c};`));
  } else toestanden.forEach((t, c) => stap.push(`h[${c}] = ${lit(t.ha)} * vc${c}${t.hb === 0 ? "" : t.hb === -1 ? ` - h[${c}]` : ` + ${lit(t.hb)} * h[${c}]`}; vcl[${c}] = vc${c};`));
  stap.push(`return y[0];`);

  // ── bronnen ──
  const bron = ingangen.map((ing, k) => {
    const b = ing.bron;
    let code;
    if (b.soort === "DC") code = `u[${k}] = ${lit(b.waarde)};`;
    else if (b.soort === "SIN") {
      code = `u[${k}] = t < ${lit(b.vertraging)} ? ${lit(b.offset)} : ${lit(b.offset)} + ${lit(b.amplitude)} * Math.sin(${lit(2 * Math.PI * b.frequentie)} * (t - ${lit(b.vertraging)}))${b.demping ? ` * Math.exp(-(t - ${lit(b.vertraging)}) * ${lit(b.demping)})` : ""};`;
    } else if (b.soort === "PULSE") {
      const { v1, v2, vertraging: td, stijgtijd: tr, daaltijd: tf, breedte: pw, periode: per } = b;
      code = `{ const tt = t < ${lit(td)} ? 1e30 : (t - ${lit(td)}) % ${lit(per)}; u[${k}] = tt < ${lit(tr)} ? ${lit(v1)} + ${lit(v2 - v1)} * tt / ${lit(tr)} : tt < ${lit(tr + pw)} ? ${lit(v2)} : tt < ${lit(tr + pw + tf)} ? ${lit(v2)} - ${lit(v2 - v1)} * (tt - ${lit(tr + pw)}) / ${lit(tf)} : ${lit(v1)}; }`;
    } else if (b.soort === "PWL") {
      const L = b.tijden.length - 1;
      code = `{ const ts = pwlT${k}, vs = pwlV${k}; let j = pwlJ[${k}]; if (t <= ts[0]) j = 0; while (j < ${L} && t > ts[j + 1]) ++j; pwlJ[${k}] = j; u[${k}] = j >= ${L} ? vs[${L}] : t <= ts[0] ? vs[0] : vs[j] + (vs[j + 1] - vs[j]) * (t - ts[j]) / (ts[j + 1] - ts[j]); }`;
    } else throw new Error(`onbekende bron ${b.soort}`);
    return `if (!vastgezet[${k}]) ${code}`;
  });
  // ── het werkpunt: dezelfde schakeling in rust, als een tweede kern zonder toestanden waarvan de
  // uitgangen de spanningen over de condensatoren zijn ──
  // ── deelstappen: dezelfde schakeling op een K keer kleinere stap, als een kern hierbinnen ──
  const K = !opties.zonderDeelstappen && model.fijn ? model.deelstappen : 1;
  // De fijne kern rekent zelf ook in deelstappen als een deelstap mislukt (model.fijn.fijn, zie dieper in
  // leidAf), maar niet bij een omklap: binnen een deelstap telt het omklapmoment niet meer.
  const fijn = K > 1 ? schrijfKern(model.fijn, { ...opties, getallen, laag: laag + "f", overbemonster: 1, zonderWerkpunt: true, binnen: true, zonderOmklap: true, gaNr, maxRondes: Math.max(MAXIT, 100) }).vorm : null;
  // Per condensator de geleiding g van de begeleidende bron bij de grove stap: h = g·v + i (trapezium), h = g·v (Euler).
  const gC = toestanden.map((t) => (t.hb === 0 ? t.ha : t.ha / 2));
  const metRust = !opties.zonderWerkpunt && standen.every((st) => st.rust);
  const rust = !metRust ? null : schrijfKern({
    ...model,
    inslingeren: 0,
    toestanden: [],
    // Achter de toestanden de spanning op elke lijn met vertraging en de stroom erdoor (afleiden.js zet die rijen in CL van rust).
    uitgangen: [...toestanden.map((t) => ({ naam: t.naam, klem: null })), ...(model.tlijnen || []).flatMap((l) => [{ naam: l.naam + "_v", klem: null }, { naam: l.naam + "_i", klem: null }]),
      // en met chips de spanning van elke uitgang (chipRijen in afleiden.js), voor de chips in het werkpunt
      ...((model.digitaal || []).length ? model.uitgangen.map((u) => ({ naam: u.naam + "_rust", klem: null })) : [])],
    standen: standen.map((st) => ({ WL: st.rust.WL, WI: st.rust.WI, CL: [], CI: [], YL: st.rust.CL, YI: st.rust.CI })),
  // In rust blijft Newton bij een verzadigde transistor rond de oplossing springen met stappen van enkele
  // nV (afronding); 0,1 µV in een junctiespanning is voor een beginpunt ruim genoeg.
  }, { ...opties, getallen, laag: laag + "r", maxRondes: 100, tolerantie: 1e-7, zonderWerkpunt: true, zonderDeelstappen: true }).vorm;
  // In rust loopt er geen stroom door een condensator: h = (2C/T)·vC bij het trapezium, (C/T)·vC bij Euler.
  const rustH = toestanden.map((t, c) => `h[${c}] = ${lit(t.hb === 0 ? t.ha : t.ha / 2)} * rust.y[${c}]; vcl[${c}] = rust.y[${c}];`).join(" ");
  const pwl = ingangen.flatMap((ing, k) => (ing.bron.soort === "PWL" ? [`const pwlT${k} = new Float64Array(${JSON.stringify(ing.bron.tijden)}), pwlV${k} = new Float64Array(${JSON.stringify(ing.bron.waarden)});`] : []));
  // ── digitale chips: gebeurtenissen naast de kern (plan 2026-12-14 Digitale onderdelen) ──
  // Na elk monster leest de chip zijn pootjes (de spanningen van dit monster) en rekent hij zijn logica
  // (digitaal.js; de kern kent de chips zelf niet). Zijn uitgangen zet hij als bronnen, die het volgende monster gelden: één stap vertraging, zoals de
  // looptijd van een echte chip (tientallen µs voor een 4000-chip bij 5 V; een stap is 5 tot 21 µs).
  const DIG = opties.zonderDeelstappen || opties.binnen ? [] : model.digitaal || [];
  // Lijnen met een vaste vertraging (T-kaart): ook zij lezen na een monster en zetten een bron voor het volgende.
  const TL = opties.zonderDeelstappen || opties.binnen ? [] : model.tlijnen || [];
  const plat = (mat) => `[${standen.map((st) => reeks(st[mat].flat())).join(", ")}]`;

  // De matrices met een rij per stand van de schakelaars, als stukken van G.
  const perStand = meer ? ["WL", "WI", "CL", "CI", "YL", "YI"].map((mat) => `const ${mat}c = ${plat(mat)};`) : [];
  const gCvan = K > 1 ? reeks(gC) : "";

  const vorm = [
    `"use strict";`,
    `// GEGENEREERD door schrijfJs uit de tussenvorm van het toestandsmodel (fs = ${model.fs} Hz, oplosser ${model.oplosser}).`,
    `// ${model.telling.knopen} knopen, ${model.telling.onbekenden} onbekenden in de netlijst -> ${NC} toestanden, ${M} niet-lineaire stromen.`,
    `const FS = ${lit(model.fs)};`,
    `const u = new Float64Array(${NU}), y = new Float64Array(${NY}), h = new Float64Array(${NC});`,
    `const i = new Float64Array(${M}), i1 = new Float64Array(${M}), wv = new Float64Array(${NW}), wb = new Float64Array(${NW}), ib = new Float64Array(${M});`,
    `const A = new Float64Array(${N * (N + 1)}), d = new Float64Array(${N});`,
    `const vastgezet = new Uint8Array(${NU}), pwlJ = new Int32Array(${NU}), exVorig = new Float64Array(${NU});`,
    `const vcl = new Float64Array(${NC});            // de spanning over elke condensator na het laatste monster`,
    `const ga = new Float64Array(${Math.max(1, gaNr.size)});           // het argument van elke tanh, zoals laatst uitgerekend`,
    `const ingangen = ${JSON.stringify(ingangen.map((x) => x.naam))}, uitgangen = ${JSON.stringify(uitgangen.map((x) => x.naam))};`,
    `const namen = ${JSON.stringify({ h: toestanden.map((x) => x.naam), i: stromen.map((x) => x.naam), wv: model.stuurspanningen.map((x) => x.join(",")), u: ingangen.map((x) => x.naam) })};`,
    `const teller = { stappen: 0, rondes: 0, nietGeconvergeerd: 0, meesteRondes: 0, slechtste: 0, deelstappen: 0, omklappen: 0, gedempt: 0, vanNul: 0 };`,
    `let n = 0;`,
    ...(OS > 1 ? [
      `const OS = ${OS}, TAPS = ${TAPS}, kraan = new Float64Array(TAPS), lijn = new Float64Array(${NY} * TAPS), gefilterd = new Uint8Array(${NY}).fill(1), eerst = new Float64Array(${NY});`,
      `{ const f = ${lit(0.45 / OS)}, m = (TAPS - 1) / 2; let som = 0;`,
      `  for (let k = 0; k < TAPS; ++k) { const x = k - m, v = (x === 0 ? 2 * f : Math.sin(2 * Math.PI * f * x) / (Math.PI * x)) * (0.42 - 0.5 * Math.cos(2 * Math.PI * k / (TAPS - 1)) + 0.08 * Math.cos(4 * Math.PI * k / (TAPS - 1))); kraan[k] = v; som += v; }`,
      `  for (let k = 0; k < TAPS; ++k) kraan[k] /= som; }`,
      `let lijnP = 0;`,
    ] : []),
    ...perStand,
    ...pwl,
    ...extra,
    `// exp met een rechte boven x = 40: de oplossing komt daar niet, maar Newton onderweg wel.`,
    `function lexp(x) { return x > 40 ? 2.3538526683702e17 * (x - 39) : Math.exp(x); }`,
    `// ln(1 + exp(x)) en zijn afgeleide, zonder overloop: boven x = 30 is het verschil met x kleiner dan 1e-13.`,
    `function splus(x) { return x > 30 ? x : Math.log(1 + Math.exp(x)); }`,
    `function sigm(x) { return x > 30 ? 1 : x < -700 ? 0 : 1 / (1 + Math.exp(-x)); }`,
    `function pnjlim(vn, vo, vt, vcrit) {`,
    `  if (vn > vcrit && Math.abs(vn - vo) > 2 * vt) {`,
    `    if (vo > 0) { const a = 1 + (vn - vo) / vt; vn = a > 0 ? vo + vt * Math.log(a) : vcrit; }`,
    `    else vn = vt * Math.log(vn / vt);`,
    `  }`,
    `  return vn;`,
    `}`,
    `/** Vult de ingangen voor tijdstip t (s) uit de bronnen van de netlijst; een vastgezette ingang blijft staan. */`,
    `function bronnen(t) {`,
    ...bron.map((r) => "  " + r),
    `  digitaalZet();`,
    `  tlZet();`,
    `}`,
    ...schrijfChips(DIG),
    ...schrijfTlijnen(TL, NC),
    ...(blokFuncties.length ? [
      `// De blokken van Newton, elk als eigen functie (zie opdelen in schrijfJs).`,
      `const WS = new Float64Array(${NW}), W0 = new Float64Array(${NW}), P = new Float64Array(${volgnr});`,
      `let ronde = 0, mis = false;`,
      ...blokFuncties.flat(),
    ] : []),
    ...uitFuncties.flat(),
    `/** Rekent één monster uit de ingangen u; de uitgangen staan daarna in y. */`,
    `function ${K > 1 ? "stapGrof" : "stap"}() {`,
    ...stap.map((r) => "  " + r),
    `}`,
    ...(K > 1 ? [
      `// Deelstappen: vindt Newton voor een monster geen oplossing (een omklap: binnen één stap is de lus`,
      `// sterker dan 1), dan rekent de kern dat monster opnieuw in ${K} stappen van een ${K}e, met de ingangen`,
      `// lineair van het vorige naar dit monster. De toestand van een condensator gaat daarvoor om naar de`,
      `// kleine stap en terug: h = g·v + i (trapezium), h = g·v (Euler), met g evenredig met 1/T.`,
      `const fijn = (function () {`,
      ...fijn.split("\n").map((r) => "  " + r),
      `})();`,
      `const gC = ${gCvan}, euler = new Uint8Array(${JSON.stringify(toestanden.map((t) => (t.hb === 0 ? 1 : 0)))});`,
      `const gaS = new Float64Array(ga.length);`,
      `const fH = new Float64Array(${NC}), fV = new Float64Array(${NC});`,
      `const hG = new Float64Array(${NC}), vG = new Float64Array(${NC}), iG = new Float64Array(${M}), i1G = new Float64Array(${M}), wvG = new Float64Array(${NW}), yG = new Float64Array(${NY}), gaG = new Float64Array(ga.length);`,
      // Een steile drempel die binnen één monster omklapt (een comparator, een schmitt-trigger): het
      // argument van haar tanh springt met meer dan OMKLAP, en wisselt daarbij van teken of ligt aan één
      // kant nog in het werkzame deel (|x| < 5; daarbuiten is de drempel vol aan of uit). Op de grove stap
      // valt zo'n omklap altijd op de rand van het monster: een VCO met een comparator krijgt dan een
      // periode van een heel aantal monsters. In deelstappen valt het omklapmoment op een 32e monster.
      // Niet alleen een tekenwissel: een comparator met reactietijd klapt vaak pas in het monster daarna
      // echt om, terwijl zijn drempel dan van -0,6 naar -4 gaat. De tanh verandert daarbij weinig, maar
      // vlak bij "uit" is de geleiding zo gevoelig dat de uitgang tientallen volts springt.
      `function omklap() { for (let j = 0; j < ga.length; ++j) { const a = gaS[j], b = ga[j]; if (Math.abs(b - a) > ${lit(OMKLAP)} && ((a < 0) !== (b < 0) || Math.abs(a) < 5 || Math.abs(b) < 5)) return true; } return false; }`,
      `const hS = new Float64Array(${NC}), vS = new Float64Array(${NC}), iS = new Float64Array(${M}), i1S = new Float64Array(${M}), wvS = new Float64Array(${NW}), uV = new Float64Array(${NU});`,
      `let heeftUV = false;`,
      `function stap() {`,
      `  hS.set(h); vS.set(vcl); iS.set(i); i1S.set(i1); wvS.set(wv); gaS.set(ga);`,
      `  const voor = teller.nietGeconvergeerd;`,
      `  stapGrof();`,
      `  const mislukt = teller.nietGeconvergeerd !== voor;`,
      `  if (mislukt || ${opties.zonderOmklap ? "false" : "omklap()"}) {`,
      `    if (mislukt) teller.nietGeconvergeerd = voor;`,
      // Bij een omklap was de grove stap wel opgelost: die blijft bewaard voor als de deelstappen het niet vinden.
      `    else { hG.set(h); vG.set(vcl); iG.set(i); i1G.set(i1); wvG.set(wv); yG.set(y); gaG.set(ga); }`,
      `    ++teller.deelstappen;`,
      `    const f = fijn.intern;`,
      `    for (let c = 0; c < ${NC}; ++c) { const v = vS[c]; f.h[c] = euler[c] ? ${K} * hS[c] : ${K} * gC[c] * v + (hS[c] - gC[c] * v); f.vcl[c] = v; }`,
      `    f.i.set(iS); f.i1.set(iS); f.wv.set(wvS);`,
      `    const mis = fijn.teller.nietGeconvergeerd;`,
      `    for (let j = 1; j <= ${K}; ++j) {`,
      `      const a = j / ${K};`,
      `      for (let k = 0; k < ${NU}; ++k) fijn.u[k] = heeftUV ? uV[k] + (u[k] - uV[k]) * a : u[k];`,
      // Vindt een deelstap geen oplossing (de lus van een comparator met hysterese klapt binnen die kleine
      // stap om: honderden keren versterking), dan nog één keer vanuit de oplossing van de grove stap, waar
      // de schakeling al omgeklapt is: daar vindt Newton haar wel.
      `      fH.set(f.h); fV.set(f.vcl);`,
      `      const m0 = fijn.teller.nietGeconvergeerd;`,
      `      fijn.stap();`,
      `      if (fijn.teller.nietGeconvergeerd !== m0) {`,
      `        fijn.teller.nietGeconvergeerd = m0; f.h.set(fH); f.vcl.set(fV); f.i.set(i); f.i1.set(i); f.wv.set(wv);`,
      `        fijn.stap();`,
      // En lukt dat ook niet, een derde keer vanaf nul (alle juncties uit), zoals het werkpunt gezocht wordt (26-12).
      // Bij een omklap houdt de oplossing waar Newton vandaan komt op te bestaan; rond die plek blijft hij dan
      // springen. Vanaf nul loopt hij er niet langs. Wat hij zo vindt is een echte oplossing van de deelstap.
      ...(opties.zonderVanNul ? [] : [`        if (fijn.teller.nietGeconvergeerd !== m0) { fijn.teller.nietGeconvergeerd = m0; f.h.set(fH); f.vcl.set(fV); f.i.fill(0); f.i1.fill(0); f.wv.fill(0); fijn.stap(); ++teller.vanNul; }`]),
      `      }`,
      `    }`,
      `    if (fijn.teller.nietGeconvergeerd !== mis && !mislukt) {`,
      `      h.set(hG); vcl.set(vG); i.set(iG); i1.set(i1G); wv.set(wvG); y.set(yG); ga.set(gaG);`,
      `    } else {`,
      `      if (fijn.teller.nietGeconvergeerd !== mis) ++teller.nietGeconvergeerd;`,
      `      if (!mislukt) ++teller.omklappen;`,
      `      for (let c = 0; c < ${NC}; ++c) { const v = f.vcl[c]; h[c] = euler[c] ? f.h[c] / ${K} : gC[c] * v + (f.h[c] - ${K} * gC[c] * v); vcl[c] = v; }`,
      `      i.set(f.i); i1.set(iS); wv.set(f.wv); y.set(fijn.y);`,
      `      for (let j = 0, m = Math.min(ga.length, f.ga.length); j < m; ++j) ga[j] = f.ga[j];`,
      `    }`,
      `  }`,
      `  uV.set(u); heeftUV = true;`,
      `  return y[0];`,
      `}`,
    ] : []),
    ...(metRust ? [`const rust = (function () {`, .../** @type {string} */ (rust).split("\n").map((r) => "  " + r), `})();`] : []),
    ...(metRust ? [`const leeg = rust.toestand();`] : []),
    `/** Alles wat een monster (of een gebruiker) kan veranderen, terug naar hoe een nieuwe kern begint. */`,
    `function opnieuw() {`,
    `  for (const r of [u, y, h, i, i1, wv, wb, ib, vcl, ga, vastgezet, pwlJ, exVorig]) r.fill(0);`,
    `  n = 0; wisTeller();`,
    ...(dempen ? [`  dTr.fill(0); zTr.fill(0);`] : []),
    ...(OS > 1 ? [`  lijn.fill(0); lijnP = 0; gefilterd.fill(1);`] : []),
    ...(linPad ? [`  Gv.fill(NaN); cfgC = -1;`] : []),
    ...(DIG.length ? [`  digOpnieuw();`] : []),
    ...(TL.length ? [`  tlOpnieuw();`] : []),
    ...(K > 1 ? [`  heeftUV = false; fijn.opnieuw();`] : []),
    ...(metRust ? [`  rust.opnieuw();`] : []),
    `}`,
    `function wisTeller() { teller.stappen = teller.rondes = teller.nietGeconvergeerd = teller.meesteRondes = teller.slechtste = teller.deelstappen = teller.omklappen = teller.gedempt = teller.vanNul = 0; }`,
    `function nr(naam) { const k = typeof naam === "number" ? naam : ingangen.indexOf(naam); if (k < 0 || k >= ${NU}) throw new Error("onbekende ingang: " + naam); return k; }`,
    `/** Een externe ingang op naam, hoofdletters of niet: [nummer, buffer]. */`,
    `function externLijst(extern) { if (!extern) return null; const l = []; for (const naam in extern) { const k = ingangen.findIndex((x) => x.toUpperCase() === naam.toUpperCase()); if (k < 0) throw new Error("onbekende externe ingang: " + naam); l.push([k, extern[naam]]); } return l.length ? l : null; }`,
    `return {`,
    `  fs: ${OS > 1 ? "FS / OS" : "FS"}, fsIntern: FS, overbemonster: ${OS}, ingangen, uitgangen, u, y, teller, stap, bronnen, wisTeller,`,
    `  /** De rekenrijen zelf, voor een kern die deze als deelstap gebruikt. */`,
    `  intern: { h, i, i1, wv, vcl, ga },`,
    `  /** De kern weer als nieuw, met andere getallen (zelfde vorm); de code blijft, en dus ook wat V8 eraan geoptimaliseerd heeft. */`,
    `  opnieuw(getallen) { if (getallen) G.set(getallen); opnieuw(); },`,
    `  /** Zet een ingang vast op een waarde (bedienen); null geeft haar terug aan de bron uit de netlijst. */`,
    `  zet(naam, waarde) { const k = nr(naam); if (waarde === null || waarde === undefined) vastgezet[k] = 0; else { vastgezet[k] = 1; u[k] = waarde; } },`,
    `  /** Rekent op de beginwaarden van de bronnen tot de schakeling in rust is; de klok blijft op nul. */`,
    `  inslingeren(seconden = ${lit(model.inslingeren)}) { bronnen(0); for (let k = Math.floor(seconden * FS); k > 0; --k) { stap(); digitaalLees(); tlLees(); digitaalZet(); tlZet(); } wisTeller(); },`,
    `  /**`,
    `   * Zet de kern in het werkpunt bij de beginwaarden van de bronnen (gelijkstroom, condensatoren open), zoals`,
    `   * ngspice een run begint. Geeft false als het werkpunt niet gevonden is; de toestand is dan onveranderd`,
    `   * (gebruik dan inslingeren). De klok blijft op nul.`,
    `   */`,
    ...(metRust ? [
      `  werkpunt() {`,
      `    bronnen(0);`,
      `    const vorig = new Float64Array(rust.y.length);`,
      `    const zoek = (deel, keren) => {`,
      `      for (let k = 0; k < ${NU}; ++k) rust.u[k] = deel * u[k];`,
      `      for (let r = 0; r < keren; ++r) {`,
      `        const mis = rust.teller.nietGeconvergeerd; vorig.set(rust.y); rust.stap();`,
      `        let d = 0; for (let c = 0; c < ${NC}; ++c) { const a = Math.abs(rust.y[c] - vorig[c]); if (!(a <= d)) d = a; }`,
      `        if (r > 0 && rust.teller.nietGeconvergeerd === mis && d < 1e-6) return true;`,
      `      }`,
      `      return false;`,
      `    };`,
      `    // Eerst rechtstreeks; lukt dat niet, dan de bronnen in stappen opvoeren (zoals SPICE), elke stap vanaf de vorige.`,
      `    let goed = zoek(1, 20);`,
      `    for (const stappen of [20, 200]) {`,
      `      if (goed) break;`,
      `      rust.zetToestand(leeg);`,
      `      for (let k = 1; k <= stappen; ++k) goed = zoek(k / stappen, 20);`,
      `    }`,
      `    if (!goed) return false;`,
      // De chips doen mee: een chip zonder geheugen (een decoder, een poort) moet in het werkpunt al de
      // uitgang hebben die bij zijn ingangen hoort, anders ziet wat erachter hangt op het tweede monster
      // een flank die er niet is. Elke ronde lezen de chips hun ingangen uit de oplossing (begin, met de
      // echte ingangen) en wordt het werkpunt opnieuw gezocht, tot geen uitgang meer verandert. Een ring
      // van chips komt niet tot rust: na ${CHIP_RONDEN} ronden blijft de laatste stand staan.
      // De spanningen staan in rust.y achter de condensatoren en de lijnen (chipRijen in afleiden.js).
      ...(DIG.length ? [
        `    { const yB = Float64Array.from(y);`,
        `      for (let ronde = 0; ronde < ${CHIP_RONDEN}; ++ronde) {`,
        `        const oud = digRijen.map((r) => Array.from(r[2]));`,
        `        y.set(rust.y.subarray(${NC + 2 * (model.tlijnen || []).length}, ${NC + 2 * (model.tlijnen || []).length} + y.length)); digStart.fill(1); digitaalLees();`,
        `        let anders = false; for (let c = 0; c < oud.length && !anders; ++c) for (let k = 0; k < oud[c].length; ++k) if (digRijen[c][2][k] !== oud[c][k]) { anders = true; break; }`,
        `        if (!anders) break;`,
        `        const terug = rust.toestand(); digitaalZet();`,
        `        if (!zoek(1, 20)) { rust.zetToestand(terug); digRijen.forEach((r, c) => r[2].set(oud[c])); digitaalZet(); break; }`,
        `      }`,
        `      y.set(yB); digStart.fill(1); }`,
      ] : []),
      `    const s = rust.toestand();`,
      `    ${rustH} i.set(s.i); i1.set(s.i); wv.set(s.wv); wisTeller();`,
      ...(TL.length ? [`    tlVul(rust.y); tlZet();`] : []),
      `    return true;`,
      `  },`,
    ] : [`  werkpunt() { return false; },`]),
    `  /**`,
    `   * Rekent 'aantal' monsters verder. uit: een rij per uitgang (of één rij voor de eerste uitgang), vanaf plek 'vanaf'.`,
    `   * extern: per ingang (de naam van een spanningsbron, bv. VINVOER) een buffer met één waarde per monster (vanaf 0),`,
    `   * die de bron uit de netlijst vervangt: ruis, een microfoon, een poortsignaal. Bij overbemonsteren lineair tussen de monsters, en dus één monster later.`,
    `   */`,
    `  blok(aantal, uit, vanaf = 0, extern = null) {`,
    `    const rijen = uit && typeof uit[0] === "number" ? [uit] : uit || [];`,
    `    const ex = externLijst(extern);`,
    ...(OS > 1 ? [
      `    for (let s = 0; s < aantal; ++s) {`,
      `      for (let o = 0; o < OS; ++o) { bronnen(n / FS); if (ex) for (const [k, b] of ex) { u[k] = exVorig[k] + (b[s] - exVorig[k]) * o / OS; if (o === OS - 1) exVorig[k] = b[s]; } stap(); digitaalLees(); tlLees(); ++n; if (o === 0) eerst.set(y); for (let j = 0; j < ${NY}; ++j) lijn[j * TAPS + lijnP] = y[j]; if (++lijnP === TAPS) lijnP = 0; }`,
      `      for (let j = 0; j < rijen.length; ++j) {`,
      `        if (!gefilterd[j]) { rijen[j][vanaf + s] = eerst[j]; continue; }`,
      `        let som = 0, p = lijnP; const basis = j * TAPS;`,
      `        for (let k = 0; k < TAPS; ++k) { som += kraan[k] * lijn[basis + p]; if (++p === TAPS) p = 0; }`,
      `        rijen[j][vanaf + s] = som;`,
      `      }`,
      `    }`,
    ] : [
      `    for (let s = 0; s < aantal; ++s) { bronnen(n / FS); if (ex) for (const [k, b] of ex) u[k] = b[s]; stap(); digitaalLees(); tlLees(); ++n; for (let j = 0; j < rijen.length; ++j) rijen[j][vanaf + s] = y[j]; }`,
    ]),
    `  },`,
    `  /**`,
    `   * Bij overbemonsteren: welke uitgangen door het filter gaan (de nummers; null is alle). De andere`,
    `   * krijgen het monster van hun eigen tijdstip, zonder vertraging: goed genoeg voor een meter of een led, en goedkoper.`,
    `   */`,
    `  filterAlleen(lijst) { ${OS > 1 ? `gefilterd.fill(lijst ? 0 : 1); for (const j of lijst || []) if (j >= 0 && j < ${NY}) gefilterd[j] = 1;` : ""} },`,
    `  /** Het monster (van de uitvoer) waar de klok staat. */`,
    `  get monster() { return n${OS > 1 ? " / OS" : ""}; },`,
    `  set monster(m) { n = m${OS > 1 ? " * OS" : ""}; },`,
    `  /** De hele toestand van de kern, om later vanaf hier verder te rekenen. */`,
    `  toestand() { return { fs: FS, namen, monster: n, h: Array.from(h), vc: Array.from(vcl), i: Array.from(i), i1: Array.from(i1), wv: Array.from(wv), pwlJ: Array.from(pwlJ), u: Array.from(u), vastgezet: Array.from(vastgezet)${DIG.length ? ", digitaal: digToestand()" : ""}${TL.length ? ", tlijnen: tlToestand()" : ""}${OS > 1 ? ", lijn: Array.from(lijn), lijnP" : ""} }; },`,
    `  zetToestand(s) { n = s.monster; h.set(s.h); if (s.vc) vcl.set(s.vc); i.set(s.i); i1.set(s.i1); wv.set(s.wv); pwlJ.set(s.pwlJ); u.set(s.u); vastgezet.set(s.vastgezet);${DIG.length ? " digZet(s.digitaal);" : ""}${TL.length ? " tlTerug(s.tlijnen);" : ""}${OS > 1 ? " if (s.lijn && s.lijn.length === lijn.length) { lijn.set(s.lijn); lijnP = s.lijnP; }" : ""} },`,
    `  /**`,
    `   * Neemt de toestand over van een kern uit een andere afleiding van (bijna) dezelfde schakeling: een`,
    `   * schakelaar die omging, een potmeter die verdraaid is. Alles gaat op naam: condensatoren, stromen,`,
    `   * stuurspanningen en vastgezette ingangen. Geeft de namen terug die de oude kern niet had (die beginnen op nul).`,
    `   */`,
    `  neemOver(s) {`,
    `    if (s.fs !== FS) throw new Error("neemOver: de toestand hoort bij " + s.fs + " Hz, deze kern rekent op " + FS + " Hz");`,
    `    const nieuw = [];`,
    `    const zetOm = (doel, bron, soort) => namen[soort].forEach((naam, k) => { const j = s.namen[soort].indexOf(naam); if (j < 0) nieuw.push(naam); else doel[k] = bron[j]; });`,
    `    zetOm(h, s.h, "h"); if (s.vc) zetOm(vcl, s.vc, "h"); zetOm(i, s.i, "i"); zetOm(i1, s.i1, "i"); zetOm(wv, s.wv, "wv");`,
    `    namen.u.forEach((naam, k) => { const j = s.namen.u.indexOf(naam); if (j >= 0) { pwlJ[k] = s.pwlJ[j]; vastgezet[k] = s.vastgezet[j]; if (vastgezet[k]) u[k] = s.u[j]; } });`,
    `    n = s.monster;`,
    ...(DIG.length ? [`    digZet(s.digitaal);`] : []),
    ...(TL.length ? [`    tlTerug(s.tlijnen);`] : []),
    ...(OS > 1 ? [`    if (s.lijn && s.lijn.length === lijn.length) { lijn.set(s.lijn); lijnP = s.lijnP; }`] : []),
    `    return [...new Set(nieuw)];`,
    `  },`,
    `};`,
  ].join("\n");
  return { vorm, getallen };
}

/**
 * Compileert de kern in de browser of in Node. Vraagt dat het beveiligingsbeleid `new Function`
 * toelaat; anders `schrijfModule` laden als module.
 * @param {object} model
 * @param {Parameters<typeof schrijfJs>[1]} [opties]
 */
export function maakKern(model, opties) {
  // extern: de code van softwareonderdelen (zie Chip.extern in digitaal.js), op naam.
  return new Function("extern", schrijfJs(model, opties))(opties?.extern);
}

/** Dezelfde kern als de tekst van een ES-module met `export default function maakKern()`. */
export function schrijfModule(model, opties) {
  return `export default function maakKern(extern) {\n${schrijfJs(model, opties)}\n}\n`;
}
