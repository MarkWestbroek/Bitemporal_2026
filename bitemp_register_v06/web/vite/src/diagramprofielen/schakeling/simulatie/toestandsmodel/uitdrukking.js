/**
 * Uitdrukkingen van een niet-lineaire bron (`B… I=<uitdrukking>`): lezen, afleiden, vereenvoudigen.
 *
 * Een uitdrukking is een boom van gewone objecten, zodat ze zo in de tussenvorm (JSON) past:
 *
 *   { t: "c", v: 1.5 }            een getal
 *   { t: "w", q: 2 }              stuurspanning nummer q (een V(a) of V(a,b) uit de netlijst)
 *   { t: "neg", a }               min
 *   { t: "+" | "-" | "*" | "/", a, b }
 *   { t: "exp" | "tanh" | "ln" | "sqrt" | "atan", a }
 *   { t: "pow", a, b }            a tot de macht b; b is een getal (geen V() in de exponent)
 *   { t: "splus", a }             ln(1 + exp(a)), zo herkend bij het lezen: de schrijver rekent het
 *                                 uit zonder dat exp overloopt (het Koren-model van een buis)
 *   { t: "sigm", a }              1 / (1 + exp(−a)): de afgeleide van splus
 *   { t: "min" | "max", a, b }
 *   { t: "kies", w: "min" | "max", a, b, da, db }   de afgeleide van min/max: da als a de kleinste
 *                                                   (grootste) is, anders db
 *
 * Geen afhankelijkheden: deze module draait in de Studio, in een worker en in Node.
 */

/** @typedef {{t: string, v?: number, q?: number, a?: any, b?: any}} Boom */

const SUFFIX = { meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };
const FUNCTIES = new Set(["exp", "tanh", "ln", "log", "sqrt", "atan"]);
const TWEE = new Set(["min", "max"]);

/**
 * Leest een uitdrukking. `stuur(a, b)` geeft het nummer van de stuurspanning V(a) − V(b); de
 * stroom door een spanningsbron, `I(Vx)`, vraagt het aan als `stuur("I(Vx)", "0")`.
 * @param {string} tekst
 * @param {(a: string, b: string) => number} stuur
 * @param {Record<string, number>} [params] namen uit `.param` (kleine letters) met hun waarde
 * @returns {Boom}
 */
export function leesUitdrukking(tekst, stuur, params = {}) {
  let p = 0;
  const fout = (wat) => new Error(`uitdrukking "${tekst}": ${wat} op plek ${p}`);
  const wit = () => { while (p < tekst.length && /\s/.test(tekst[p])) p++; };
  const neem = (teken) => { wit(); if (tekst[p] === teken) { p++; return true; } return false; };
  const eis = (teken) => { if (!neem(teken)) throw fout(`'${teken}' verwacht`); };

  const som = () => {
    let a = term();
    for (;;) {
      if (neem("+")) a = { t: "+", a, b: term() };
      else if (neem("-")) a = { t: "-", a, b: term() };
      else return a;
    }
  };
  const term = () => {
    let a = teken();
    for (;;) {
      if (neem("*")) a = { t: "*", a, b: teken() };
      else if (neem("/")) a = { t: "/", a, b: teken() };
      else return a;
    }
  };
  const teken = () => {
    if (neem("-")) return { t: "neg", a: teken() };
    if (neem("+")) return teken();
    return kern();
  };
  const kern = () => {
    wit();
    if (neem("(")) { const a = som(); eis(")"); return a; }
    const rest = tekst.slice(p);
    const g = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?(meg|[kmunpf])?/i.exec(rest);
    if (g) {
      p += g[0].length;
      return { t: "c", v: Number(g[1] + (g[2] || "")) * (g[3] ? SUFFIX[g[3].toLowerCase()] : 1) };
    }
    const n = /^([A-Za-z_]\w*)\s*\(/.exec(rest);
    if (!n) {
      const p0 = /^[A-Za-z_]\w*/.exec(rest);
      if (p0 && Object.hasOwn(params, p0[0].toLowerCase())) { p += p0[0].length; return { t: "c", v: params[p0[0].toLowerCase()] }; }
      throw fout(p0 ? `onbekende naam ${p0[0]}` : "getal, V(...) of functie verwacht");
    }
    p += n[0].length;
    const naam = n[1];
    if (naam === "V" || naam === "v") {
      const eind = tekst.indexOf(")", p);
      if (eind < 0) throw fout("')' verwacht");
      const knopen = tekst.slice(p, eind).split(",").map((s) => s.trim());
      p = eind + 1;
      if (knopen.length > 2 || knopen.some((k) => !k)) throw fout("V(a) of V(a,b) verwacht");
      return { t: "w", q: stuur(knopen[0], knopen[1] ?? "0") };
    }
    if (naam === "I" || naam === "i") {
      const eind = tekst.indexOf(")", p);
      if (eind < 0) throw fout("')' verwacht");
      const bron = tekst.slice(p, eind).trim();
      p = eind + 1;
      if (!bron) throw fout("I(Vx) verwacht");
      return { t: "w", q: stuur(`I(${bron})`, "0") };
    }
    if (TWEE.has(naam.toLowerCase())) {
      const a = som();
      eis(",");
      const b = som();
      eis(")");
      return { t: naam.toLowerCase(), a, b };
    }
    if (naam.toLowerCase() === "pow") {
      const a = som();
      eis(",");
      const b = vast(som());
      eis(")");
      if (b === undefined) throw fout("de exponent van pow moet een getal zijn");
      return { t: "pow", a, b: { t: "c", v: b } };
    }
    if (naam.toLowerCase() === "abs") {
      // abs(x) is max(x, −x): zo krijgt het vanzelf zijn afgeleide en de knikgrens van een max.
      const a = som();
      eis(")");
      return { t: "max", a, b: { t: "neg", a } };
    }
    if (!FUNCTIES.has(naam.toLowerCase())) throw fout(`functie ${naam} wordt niet ondersteund`);
    const a = som();
    eis(")");
    // log is in een B-bron van ngspice de natuurlijke logaritme, net als ln.
    const t = naam.toLowerCase() === "log" ? "ln" : naam.toLowerCase();
    // ln(1 + exp(x)) of ln(exp(x) + 1) wordt één knoop.
    if (t === "ln" && a.t === "+") {
      const [een, e] = a.a.t === "exp" ? [a.b, a.a] : [a.a, a.b];
      if (e.t === "exp" && een.t === "c" && een.v === 1) return { t: "splus", a: e.a };
    }
    return { t, a };
  };

  const boom = som();
  wit();
  if (p < tekst.length) throw fout("onverwacht teken");
  return boom;
}

const C = (v) => ({ t: "c", v });
/** De waarde van een boom zonder stuurspanning; undefined als er een in zit of de vorm onbekend is. */
function vast(n) {
  if (n.t === "c") return n.v;
  if (n.t === "neg") { const a = vast(n.a); return a === undefined ? undefined : -a; }
  if ("+-*/".includes(n.t) && n.t.length === 1) {
    const a = vast(n.a), b = vast(n.b);
    if (a === undefined || b === undefined) return undefined;
    return n.t === "+" ? a + b : n.t === "-" ? a - b : n.t === "*" ? a * b : a / b;
  }
  return undefined;
}
/** Is dit het getal nul? */
export const isNul = (n) => n.t === "c" && n.v === 0;
const isEen = (n) => n.t === "c" && n.v === 1;

/** Kleine vereenvoudiging: 0*x, x*0, 0+x, x+0, 1*x, x-0, 0/x, -0. */
export function vereenvoudig(n) {
  if (n.t === "neg" && isNul(n.a)) return C(0);
  const { a, b } = n;
  if (n.t === "*") {
    if (isNul(a) || isNul(b)) return C(0);
    if (isEen(a)) return b;
    if (isEen(b)) return a;
  } else if (n.t === "+") {
    if (isNul(a)) return b;
    if (isNul(b)) return a;
  } else if (n.t === "-") {
    if (isNul(b)) return a;
  } else if (n.t === "/") {
    if (isNul(a)) return C(0);
  }
  return n;
}

/**
 * De afgeleide van een boom naar stuurspanning k, als boom.
 * @param {Boom} n
 * @param {number} k
 * @returns {Boom}
 */
export function leidAfNaar(n, k) {
  const s = vereenvoudig;
  switch (n.t) {
    case "c": return C(0);
    case "w": return C(n.q === k ? 1 : 0);
    case "neg": return s({ t: "neg", a: leidAfNaar(n.a, k) });
    case "+":
    case "-": return s({ t: n.t, a: leidAfNaar(n.a, k), b: leidAfNaar(n.b, k) });
    case "*": {
      const da = leidAfNaar(n.a, k), db = leidAfNaar(n.b, k);
      return s({ t: "+", a: s({ t: "*", a: da, b: n.b }), b: s({ t: "*", a: n.a, b: db }) });
    }
    case "/": {
      const da = leidAfNaar(n.a, k), db = leidAfNaar(n.b, k);
      if (isNul(db)) return s({ t: "/", a: da, b: n.b });
      // Quotiëntregel: (a/b)' = (a'·b − a·b') / b²
      return { t: "/", a: s({ t: "-", a: s({ t: "*", a: da, b: n.b }), b: s({ t: "*", a: n.a, b: db }) }), b: { t: "*", a: n.b, b: n.b } };
    }
    case "ln": return s({ t: "/", a: leidAfNaar(n.a, k), b: n.a });
    // (atan a)' = a' / (1 + a*a): de knie van een pentode in het model van Koren.
    case "atan": return s({ t: "/", a: leidAfNaar(n.a, k), b: { t: "+", a: C(1), b: { t: "*", a: n.a, b: n.a } } });
    case "sqrt": return s({ t: "/", a: leidAfNaar(n.a, k), b: { t: "*", a: C(2), b: n } });
    case "pow": {
      const da = leidAfNaar(n.a, k);
      if (isNul(da)) return C(0);
      return s({ t: "*", a: { t: "*", a: C(n.b.v), b: { t: "pow", a: n.a, b: C(n.b.v - 1) } }, b: da });
    }
    case "splus": return s({ t: "*", a: { t: "sigm", a: n.a }, b: leidAfNaar(n.a, k) });
    case "sigm": return s({ t: "*", a: { t: "*", a: n, b: { t: "-", a: C(1), b: n } }, b: leidAfNaar(n.a, k) });
    case "exp": return s({ t: "*", a: n, b: leidAfNaar(n.a, k) });
    case "tanh": return s({ t: "*", a: { t: "-", a: C(1), b: { t: "*", a: n, b: n } }, b: leidAfNaar(n.a, k) });
    case "min":
    case "max": {
      const da = leidAfNaar(n.a, k), db = leidAfNaar(n.b, k);
      if (isNul(da) && isNul(db)) return C(0);
      return { t: "kies", w: n.t, a: n.a, b: n.b, da, db };
    }
    default: throw new Error(`onbekende knoop ${n.t}`);
  }
}

/** Loopt alle knopen van een boom af. */
export function loopAf(n, doe) {
  doe(n);
  if (n.a) loopAf(n.a, doe);
  if (n.b) loopAf(n.b, doe);
  if (n.da) loopAf(n.da, doe);
  if (n.db) loopAf(n.db, doe);
}

/** De nummers van de stuurspanningen waar een boom van afhangt. */
export function stuurVan(n) {
  const uit = [];
  loopAf(n, (x) => { if (x.t === "w") uit.push(x.q); });
  return uit;
}
