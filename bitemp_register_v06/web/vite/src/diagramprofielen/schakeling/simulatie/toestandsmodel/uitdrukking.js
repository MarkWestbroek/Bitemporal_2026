/**
 * Uitdrukkingen van een niet-lineaire bron (`B… I=<uitdrukking>`): lezen, afleiden, vereenvoudigen.
 *
 * Een uitdrukking is een boom van gewone objecten, zodat ze zo in de tussenvorm (JSON) past:
 *
 *   { t: "c", v: 1.5 }            een getal
 *   { t: "w", q: 2 }              stuurspanning nummer q (een V(a) of V(a,b) uit de netlijst)
 *   { t: "neg", a }               min
 *   { t: "+" | "-" | "*" | "/", a, b }
 *   { t: "exp" | "tanh", a }
 *   { t: "min" | "max", a, b }
 *   { t: "kies", w: "min" | "max", a, b, da, db }   de afgeleide van min/max: da als a de kleinste
 *                                                   (grootste) is, anders db
 *
 * Geen afhankelijkheden: deze module draait in de Studio, in een worker en in Node.
 */

/** @typedef {{t: string, v?: number, q?: number, a?: any, b?: any}} Boom */

const SUFFIX = { meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };
const FUNCTIES = new Set(["exp", "tanh"]);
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
    if (!FUNCTIES.has(naam.toLowerCase())) throw fout(`functie ${naam} wordt niet ondersteund`);
    const a = som();
    eis(")");
    return { t: naam.toLowerCase(), a };
  };

  const boom = som();
  wit();
  if (p < tekst.length) throw fout("onverwacht teken");
  return boom;
}

const C = (v) => ({ t: "c", v });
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
      if (!isNul(db)) throw new Error("deling door een uitdrukking met V() wordt niet ondersteund");
      return s({ t: "/", a: da, b: n.b });
    }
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
