/**
 * Tussenvorm → JavaScript: de stapfunctie van het toestandsmodel als tekst, die de browser zelf
 * compileert (route c uit het plan Live simulatie). Geen compiler in de keten, en toch
 * gegenereerde code: de matrices staan als getallen in de tekst, alleen de termen die niet nul
 * zijn, en elke tanh of exp wordt één keer per Newton-ronde uitgerekend.
 *
 * Twee oplossers, gekozen bij het afleiden (`model.oplosser`):
 *  - "stroom": Newton in de niet-lineaire stromen, met een startwaarde uit de vorige twee monsters;
 *  - "spanning": Newton in de junctiespanningen met de stapbegrenzing van SPICE (pnjlim), voor
 *    diode en transistor. Convergeert een monster niet, dan geldt de beste tussenstand en telt de
 *    kern dat (`teller.nietGeconvergeerd`, `teller.slechtste`).
 *
 * `schrijfJs` geeft de romp van een functie die de kern teruggeeft; `maakKern` voert die uit. In
 * een AudioWorklet of onder een streng beveiligingsbeleid kan de tekst ook als module geladen
 * worden (`schrijfModule`).
 */
import { volgorde } from "./afleiden.js";
import { loopAf, stuurVan } from "./uitdrukking.js";

const lit = (x) => {
  if (!Number.isFinite(x)) throw new Error(`geen eindig getal in het model: ${x}`);
  return x < 0 ? `(${String(x)})` : String(Object.is(x, -0) ? 0 : x);
};
const OP = { "+": "+", "-": "-", "*": "*", "/": "/" };
const FN = { exp: "lexp", tanh: "Math.tanh" };

/**
 * @param {object} model de tussenvorm van `leidAf`
 * @param {{maxRondes?: number, tolerantie?: number, zonderWerkpunt?: boolean}} [opties] maxRondes:
 *   bovengrens van Newton per monster (standaard 30, bij "spanning" 40); een vaste, lage grens
 *   maakt de rekentijd per blok voorspelbaar. zonderWerkpunt: laat de kern voor het werkpunt weg
 * @returns {string} de romp van een functie zonder argumenten die de kern teruggeeft
 */
export function schrijfJs(model, opties = {}) {
  const { standen, stromen, toestanden, ingangen, uitgangen, schakelaars } = model;
  const NU = ingangen.length, NC = toestanden.length, M = stromen.length, NW = model.stuurspanningen.length, NY = uitgangen.length;
  const NIN = NU + NC;
  const meer = standen.length > 1;
  // vast: stuurgrootheden die per monster vooraf bekend zijn; xVoor: bronnen die alleen daarvan
  // afhangen en dus buiten Newton blijven; R: de bronnen die Newton oplost.
  const { WI: WIg, grens, wVast: vast, xVoor, stappen } = volgorde(model);
  const R = [...Array(M).keys()].filter((k) => !xVoor[k]);
  const spanning = model.oplosser === "spanning";
  const MAXIT = opties.maxRondes ?? (spanning ? 40 : 30);
  const TOLV = opties.tolerantie ?? 1e-9;
  const kolommen = { WL: NIN, CL: NIN, YL: NIN, WI: M, CI: M, YI: M };

  const coef = (mat, r, k) => (meer ? `${mat}[${r * kolommen[mat] + k}]` : lit(standen[0][mat][r][k]));
  const nietNul = (mat, r, k) => standen.some((st) => st[mat][r][k] !== 0);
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
  const pre = [], body = [], memo = new Map();
  const tmp = (lijst, voor, code) => {
    if (!memo.has(code)) { memo.set(code, `${voor}${memo.size}`); lijst.push(`const ${memo.get(code)} = ${code};`); }
    return memo.get(code);
  };
  const kaal = (n) => {
    if (n.t === "c") return lit(n.v);
    if (n.t === "w") return `w0_${n.q}`;
    if (n.t === "neg") return `(-${kaal(n.a)})`;
    if (OP[n.t]) return `(${kaal(n.a)} ${OP[n.t]} ${kaal(n.b)})`;
    if (n.t === "min" || n.t === "max" || n.t === "kies") return keuze(n, kaal);
    return `${FN[n.t]}(${kaal(n.a)})`;
  };
  /** min, max en hun afgeleide: da als a de kleinste (grootste) is, anders db. */
  const keuze = (n, hoe) => (n.t === "kies"
    ? `(${hoe(n.a)} ${n.w === "max" ? ">=" : "<="} ${hoe(n.b)} ? ${hoe(n.da)} : ${hoe(n.db)})`
    : `Math.${n.t}(${hoe(n.a)}, ${hoe(n.b)})`);
  const gen = (n) => {
    if (n.t === "c") return lit(n.v);
    if (n.t === "w") return vast[n.q] ? `w0_${n.q}` : `w_${n.q}`;
    const ws = stuurVan(n);
    if (ws.length && ws.every((q) => vast[q])) return tmp(pre, "p", kaal(n));
    if (n.t === "neg") return `(-${gen(n.a)})`;
    if (OP[n.t]) return `(${gen(n.a)} ${OP[n.t]} ${gen(n.b)})`;
    if (n.t === "min" || n.t === "max" || n.t === "kies") return keuze(n, gen);
    return tmp(body, "t", `${FN[n.t]}(${gen(n.a)})`);
  };
  const koppelt = (q, k) => Math.abs(WIg[q][k]) > grens;
  const U = [...Array(NW).keys()].filter((q) => !vast[q]);

  /** Gauss met rijverwisseling op de platte matrix A (N rijen, N+1 kolommen), uitkomst in d. */
  const gauss = (N) => {
    const S = N + 1;
    return [
      `for (let k = 0; k < ${N}; ++k) {`,
      `  let p = k, pw = Math.abs(A[k * ${S} + k]);`,
      `  for (let r = k + 1; r < ${N}; ++r) { const x = Math.abs(A[r * ${S} + k]); if (x > pw) { pw = x; p = r; } }`,
      `  if (p !== k) for (let c = k; c <= ${N}; ++c) { const x = A[k * ${S} + c]; A[k * ${S} + c] = A[p * ${S} + c]; A[p * ${S} + c] = x; }`,
      `  for (let r = k + 1; r < ${N}; ++r) { const g = A[r * ${S} + k] / A[k * ${S} + k]; for (let c = k; c <= ${N}; ++c) A[r * ${S} + c] -= g * A[k * ${S} + c]; }`,
      `}`,
      `for (let r = ${N - 1}; r >= 0; --r) { let s = A[r * ${S} + ${N}]; for (let c = r + 1; c < ${N}; ++c) s -= A[r * ${S} + c] * d[c]; d[r] = s / A[r * ${S} + r]; }`,
    ];
  };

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
  if (R.length > 0 && !spanning) {
    // ── Newton in de bronwaarden (stromen, en de spanning van een B met V=) ──
    N = R.length;
    const S = N + 1;
    const fC = R.map((r) => `const f${r} = ${gen(stromen[r].f)};`);
    const aC = [];
    R.forEach((r, ri) => {
      /** @type {Map<number, string[]>} */
      const termen = new Map();
      for (const [q, dq] of stromen[r].df) {
        if (vast[q]) continue;
        const naam = tmp(body, "t", gen(dq));
        R.forEach((c, ci) => { if (koppelt(q, c)) termen.set(ci, [...(termen.get(ci) || []), `${naam} * ${coef("WI", q, c)}`]); });
      }
      for (let ci = 0; ci < N; ci++) aC.push(`A[${ri * S + ci}] = ${ri === ci ? 1 : 0}${(termen.get(ci) || []).map((t) => ` - ${t}`).join("")};`);
      aC.push(`A[${ri * S + N}] = f${r} - i[${r}];`);
    });
    stap.push(...pre);
    // Startwaarde uit de vorige twee monsters.
    for (const k of R) stap.push(`{ const v = 2 * i[${k}] - i1[${k}]; i1[${k}] = i[${k}]; i[${k}] = v; }`);
    stap.push(`let it = 0;`, `for (; it < ${MAXIT}; ++it) {`);
    for (const q of U) stap.push(`  const w_${q} = w0_${q}${R.filter((k) => koppelt(q, k)).map((k) => ` + ${coef("WI", q, k)} * i[${k}]`).join("")};`);
    stap.push(...[...body, ...fC, ...aC, ...gauss(N)].map((r) => "  " + r));
    stap.push(`  let grootste = 0, schaal = 0;`);
    R.forEach((k, j) => stap.push(`  { i[${k}] += d[${j}]; const a = Math.abs(d[${j}]), b = Math.abs(i[${k}]); if (a > grootste) grootste = a; if (b > schaal) schaal = b; }`));
    stap.push(`  if (grootste < 1e-12 + 1e-9 * schaal) { ++it; break; }`, `}`);
    stap.push(`if (it >= ${MAXIT}) ++teller.nietGeconvergeerd;`);
  } else if (R.length > 0) {
    // ── Newton in de junctiespanningen, met pnjlim ──
    N = U.length;
    const S = N + 1;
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
    const fC = R.map((r) => `const f${r} = ${gen(stromen[r].f)};`);
    /** @type {Map<string, string>} */
    const Dn = new Map();
    for (const r of R) for (const [q, dq] of stromen[r].df) if (!vast[q]) Dn.set(`${r},${q}`, tmp(body, "t", gen(dq)));
    const aC = [], iC = [], upd = [];
    U.forEach((q, ai) => {
      U.forEach((pq, bi) => {
        const t = R.filter((k) => Dn.has(`${k},${pq}`) && koppelt(q, k)).map((k) => ` - ${coef("WI", q, k)} * ${Dn.get(`${k},${pq}`)}`).join("");
        aC.push(`A[${ai * S + bi}] = ${ai === bi ? 1 : 0}${t};`);
      });
      aC.push(`A[${ai * S + N}] = -(w_${q} - w0_${q}${R.filter((k) => koppelt(q, k)).map((k) => ` - ${coef("WI", q, k)} * f${k}`).join("")});`);
    });
    for (const k of R) iC.push(`i[${k}] = f${k}${U.map((q, ai) => (Dn.has(`${k},${q}`) ? ` + ${Dn.get(`${k},${q}`)} * d[${ai}]` : "")).join("")};`);
    U.forEach((q, ai) => {
      const vt = vtq.get(q), bv = bvq.get(q);
      const nieuw = vt === undefined ? null
        : bv === undefined ? `pnjlim(w_${q} + d[${ai}], w_${q}, ${lit(vt)}, ${lit(20 * vt)})`
        : `${lit(-bv[0])} - pnjlim(${lit(-bv[0])} - pnjlim(w_${q} + d[${ai}], w_${q}, ${lit(vt)}, ${lit(20 * vt)}), ${lit(-bv[0])} - w_${q}, ${lit(bv[1])}, ${lit(2 * bv[1])})`;
      if (nieuw === null) upd.push(`{ const a = Math.abs(d[${ai}]); if (a > grootste) grootste = a; w_${q} += d[${ai}]; }`);
      else upd.push(`{ const wn = ${nieuw}; const a = Math.abs(wn - w_${q}); if (a > grootste) grootste = a; if (Math.abs(wn - (w_${q} + d[${ai}])) > 1e-12) begrensd = true; w_${q} = wn; }`);
    });
    stap.push(...pre);
    stap.push(`let ${U.map((q) => `w_${q} = wv[${q}]`).join(", ")};`, `let nbest = 1e300, it = 0;`, `for (; it < ${MAXIT}; ++it) {`);
    stap.push(...[...body, ...fC, ...aC].map((r) => "  " + r));
    stap.push(`  { let nrm = 0; for (let r = 0; r < ${N}; ++r) { const x = A[r * ${S} + ${N}]; nrm += x * x; }`);
    stap.push(`    if (nrm < nbest) { nbest = nrm; ${U.map((q) => `wb[${q}] = w_${q};`).join(" ")} ${R.map((k) => `ib[${k}] = f${k};`).join(" ")} } }`);
    stap.push(...gauss(N).map((r) => "  " + r));
    stap.push(`  let grootste = 0, begrensd = false;`);
    stap.push(...[...iC, ...upd].map((r) => "  " + r));
    stap.push(`  if (!begrensd && grootste < ${lit(TOLV)}) { ++it; break; }`, `}`);
    // Niet geconvergeerd (een omklap): de beste tussenstand geldt.
    stap.push(`if (it >= ${MAXIT}) { ${U.map((q) => `w_${q} = wb[${q}];`).join(" ")} ${R.map((k) => `i[${k}] = ib[${k}];`).join(" ")} if (nbest > teller.slechtste) teller.slechtste = nbest; ++teller.nietGeconvergeerd; }`);
    stap.push(U.map((q) => `wv[${q}] = w_${q};`).join(" "));
  }
  if (R.length > 0) stap.push(`teller.rondes += it; if (it > teller.meesteRondes) teller.meesteRondes = it;`);
  stap.push(`++teller.stappen;`);
  // Uitgangen en de nieuwe toestanden: eerst alles uitrekenen op de oude toestand, dan pas bijwerken.
  uitgangen.forEach((uit, j) => {
    const v = lin("YL", j, "YI");
    stap.push(uit.klem === null || uit.klem === undefined ? `y[${j}] = ${v};` : `{ const v = ${v}; y[${j}] = v > ${lit(uit.klem)} ? ${lit(uit.klem)} : v < ${lit(-uit.klem)} ? ${lit(-uit.klem)} : v; }`);
  });
  toestanden.forEach((_, c) => stap.push(`const vc${c} = ${lin("CL", c, "CI")};`));
  toestanden.forEach((t, c) => stap.push(`h[${c}] = ${lit(t.ha)} * vc${c}${t.hb === 0 ? "" : t.hb === -1 ? ` - h[${c}]` : ` + ${lit(t.hb)} * h[${c}]`};`));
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
      code = `{ const ts = pwlT${k}, vs = pwlV${k}; let j = pwlJ[${k}]; if (t <= ts[0]) j = 0; while (j < ${L} && t > ts[j + 1]) ++j; pwlJ[${k}] = j; u[${k}] = j >= ${L} ? vs[${L}] : vs[j] + (vs[j + 1] - vs[j]) * (t - ts[j]) / (ts[j + 1] - ts[j]); }`;
    } else throw new Error(`onbekende bron ${b.soort}`);
    return `if (!vastgezet[${k}]) ${code}`;
  });
  // ── het werkpunt: dezelfde schakeling in rust, als een tweede kern zonder toestanden waarvan de
  // uitgangen de spanningen over de condensatoren zijn ──
  const metRust = !opties.zonderWerkpunt && standen.every((st) => st.rust);
  const rust = !metRust ? null : schrijfJs({
    ...model,
    inslingeren: 0,
    toestanden: [],
    uitgangen: toestanden.map((t) => ({ naam: t.naam, klem: null })),
    standen: standen.map((st) => ({ WL: st.rust.WL, WI: st.rust.WI, CL: [], CI: [], YL: st.rust.CL, YI: st.rust.CI })),
  // In rust blijft Newton bij een verzadigde transistor rond de oplossing springen met stappen van enkele
  // nV (afronding); 0,1 µV in een junctiespanning is voor een beginpunt ruim genoeg.
  }, { ...opties, maxRondes: 100, tolerantie: 1e-7, zonderWerkpunt: true });
  // In rust loopt er geen stroom door een condensator: h = (2C/T)·vC bij het trapezium, (C/T)·vC bij Euler.
  const rustH = toestanden.map((t, c) => `h[${c}] = ${lit(t.hb === 0 ? t.ha : t.ha / 2)} * rust.y[${c}];`).join(" ");
  const pwl = ingangen.flatMap((ing, k) => (ing.bron.soort === "PWL" ? [`const pwlT${k} = new Float64Array(${JSON.stringify(ing.bron.tijden)}), pwlV${k} = new Float64Array(${JSON.stringify(ing.bron.waarden)});`] : []));
  const plat = (mat) => `[${standen.map((st) => `new Float64Array(${JSON.stringify(st[mat].flat())})`).join(", ")}]`;

  return [
    `"use strict";`,
    `// GEGENEREERD door schrijfJs uit de tussenvorm van het toestandsmodel (fs = ${model.fs} Hz, oplosser ${model.oplosser}).`,
    `// ${model.telling.knopen} knopen, ${model.telling.onbekenden} onbekenden in de netlijst -> ${NC} toestanden, ${M} niet-lineaire stromen.`,
    `const FS = ${lit(model.fs)};`,
    `const u = new Float64Array(${NU}), y = new Float64Array(${NY}), h = new Float64Array(${NC});`,
    `const i = new Float64Array(${M}), i1 = new Float64Array(${M}), wv = new Float64Array(${NW}), wb = new Float64Array(${NW}), ib = new Float64Array(${M});`,
    `const A = new Float64Array(${N * (N + 1)}), d = new Float64Array(${N});`,
    `const vastgezet = new Uint8Array(${NU}), pwlJ = new Int32Array(${NU});`,
    `const ingangen = ${JSON.stringify(ingangen.map((x) => x.naam))}, uitgangen = ${JSON.stringify(uitgangen.map((x) => x.naam))};`,
    `const namen = ${JSON.stringify({ h: toestanden.map((x) => x.naam), i: stromen.map((x) => x.naam), wv: model.stuurspanningen.map((x) => x.join(",")), u: ingangen.map((x) => x.naam) })};`,
    `const teller = { stappen: 0, rondes: 0, nietGeconvergeerd: 0, meesteRondes: 0, slechtste: 0 };`,
    `let n = 0;`,
    ...(meer ? ["WL", "WI", "CL", "CI", "YL", "YI"].map((mat) => `const ${mat}c = ${plat(mat)};`) : []),
    ...pwl,
    `// exp met een rechte boven x = 40: de oplossing komt daar niet, maar Newton onderweg wel.`,
    `function lexp(x) { return x > 40 ? 2.3538526683702e17 * (x - 39) : Math.exp(x); }`,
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
    `}`,
    `/** Rekent één monster uit de ingangen u; de uitgangen staan daarna in y. */`,
    `function stap() {`,
    ...stap.map((r) => "  " + r),
    `}`,
    ...(metRust ? [`const rust = (function () {`, .../** @type {string} */ (rust).split("\n").map((r) => "  " + r), `})();`] : []),
    ...(metRust ? [`const leeg = rust.toestand();`] : []),
    `function wisTeller() { teller.stappen = teller.rondes = teller.nietGeconvergeerd = teller.meesteRondes = teller.slechtste = 0; }`,
    `function nr(naam) { const k = typeof naam === "number" ? naam : ingangen.indexOf(naam); if (k < 0 || k >= ${NU}) throw new Error("onbekende ingang: " + naam); return k; }`,
    `return {`,
    `  fs: FS, ingangen, uitgangen, u, y, teller, stap, bronnen, wisTeller,`,
    `  /** Zet een ingang vast op een waarde (bedienen); null geeft haar terug aan de bron uit de netlijst. */`,
    `  zet(naam, waarde) { const k = nr(naam); if (waarde === null || waarde === undefined) vastgezet[k] = 0; else { vastgezet[k] = 1; u[k] = waarde; } },`,
    `  /** Rekent op de beginwaarden van de bronnen tot de schakeling in rust is; de klok blijft op nul. */`,
    `  inslingeren(seconden = ${lit(model.inslingeren)}) { bronnen(0); for (let k = Math.floor(seconden * FS); k > 0; --k) stap(); wisTeller(); },`,
    `  /**`,
    `   * Zet de kern in het werkpunt bij de beginwaarden van de bronnen (gelijkstroom, condensatoren open), zoals`,
    `   * ngspice een run begint. Geeft false als het werkpunt niet gevonden is; de toestand is dan onveranderd`,
    `   * (gebruik dan inslingeren). De klok blijft op nul.`,
    `   */`,
    ...(metRust ? [
      `  werkpunt() {`,
      `    bronnen(0);`,
      `    const vorig = new Float64Array(${NC});`,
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
      `    const s = rust.toestand();`,
      `    ${rustH} i.set(s.i); i1.set(s.i); wv.set(s.wv); wisTeller();`,
      `    return true;`,
      `  },`,
    ] : [`  werkpunt() { return false; },`]),
    `  /** Rekent 'aantal' monsters verder. uit: een rij per uitgang (of één rij voor de eerste uitgang), vanaf plek 'vanaf'. */`,
    `  blok(aantal, uit, vanaf = 0) {`,
    `    const rijen = uit && typeof uit[0] === "number" ? [uit] : uit || [];`,
    `    for (let s = 0; s < aantal; ++s) { bronnen(n / FS); stap(); ++n; for (let j = 0; j < rijen.length; ++j) rijen[j][vanaf + s] = y[j]; }`,
    `  },`,
    `  /** Het monster waar de klok staat. */`,
    `  get monster() { return n; },`,
    `  set monster(m) { n = m; },`,
    `  /** De hele toestand van de kern, om later vanaf hier verder te rekenen. */`,
    `  toestand() { return { fs: FS, namen, monster: n, h: Array.from(h), i: Array.from(i), i1: Array.from(i1), wv: Array.from(wv), pwlJ: Array.from(pwlJ), u: Array.from(u), vastgezet: Array.from(vastgezet) }; },`,
    `  zetToestand(s) { n = s.monster; h.set(s.h); i.set(s.i); i1.set(s.i1); wv.set(s.wv); pwlJ.set(s.pwlJ); u.set(s.u); vastgezet.set(s.vastgezet); },`,
    `  /**`,
    `   * Neemt de toestand over van een kern uit een andere afleiding van (bijna) dezelfde schakeling: een`,
    `   * schakelaar die omging, een potmeter die verdraaid is. Alles gaat op naam: condensatoren, stromen,`,
    `   * stuurspanningen en vastgezette ingangen. Geeft de namen terug die de oude kern niet had (die beginnen op nul).`,
    `   */`,
    `  neemOver(s) {`,
    `    if (s.fs !== FS) throw new Error("neemOver: de toestand hoort bij " + s.fs + " Hz, deze kern rekent op " + FS + " Hz");`,
    `    const nieuw = [];`,
    `    const zetOm = (doel, bron, soort) => namen[soort].forEach((naam, k) => { const j = s.namen[soort].indexOf(naam); if (j < 0) nieuw.push(naam); else doel[k] = bron[j]; });`,
    `    zetOm(h, s.h, "h"); zetOm(i, s.i, "i"); zetOm(i1, s.i1, "i"); zetOm(wv, s.wv, "wv");`,
    `    namen.u.forEach((naam, k) => { const j = s.namen.u.indexOf(naam); if (j >= 0) { pwlJ[k] = s.pwlJ[j]; vastgezet[k] = s.vastgezet[j]; if (vastgezet[k]) u[k] = s.u[j]; } });`,
    `    n = s.monster;`,
    `    return [...new Set(nieuw)];`,
    `  },`,
    `};`,
  ].join("\n");
}

/**
 * Compileert de kern in de browser of in Node. Vraagt dat het beveiligingsbeleid `new Function`
 * toelaat; anders `schrijfModule` laden als module.
 * @param {object} model
 * @param {Parameters<typeof schrijfJs>[1]} [opties]
 */
export function maakKern(model, opties) {
  return new Function(schrijfJs(model, opties))();
}

/** Dezelfde kern als de tekst van een ES-module met `export default function maakKern()`. */
export function schrijfModule(model, opties) {
  return `export default function maakKern() {\n${schrijfJs(model, opties)}\n}\n`;
}
