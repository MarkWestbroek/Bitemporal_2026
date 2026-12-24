// @ts-check
/**
 * digitaleTellers — flipflops, registers en tellers: 74x74, 273, 374, 574, 161, 163, 393 en 4020, 4024, 4040
 * (Schakeling 1.47.0, 24-12). Eigen gedragsmodellen, geschreven uit het gedrag in de datasheet.
 *
 * **Twee lagen**, zoals de 595 in digitaleModellen.js: de logica is een eigen subcircuit (`FF74`, `CNT161` …)
 * dat ngspice uit geheugenknopen rekent en de live motor als gebeurtenis (CHIPS in
 * simulatie/toestandsmodel/digitaal.js). De 74-serie heeft daar een schil omheen: uitgangen van 50 Ω en, bij
 * HCT, drempels op 1,4 V. De 4000-serie heeft geen schil: 500 Ω, zoals de gebeurtenis zelf.
 *
 * **Tellers lopen synchroon.** In het echt geeft een 4040 of 393 zijn klok van trap naar trap door; hier klappen
 * alle uitgangen tegelijk om. Klok tot een paar kilohertz (geheugenknoop met τ = 20 µs). Alles begint op nul.
 */
import { drempel, logisch, klokFasen, uitgang, trap, reeks, opNummer, lek, ingang, uitLos, model, reeks74, type4000 } from "./digitaleBouwstenen.js";

/** Aan bij het begin: de eerste 50 µs in reset. */
export const STARTRESET = "V_por por 0 PULSE(1 0 50u 1u 1u 1e9 2e9)";
/** De stand van een geheugenknoop als 0 of 1. */
export const hoog = (/** @type {string} */ k) => drempel(`V(${k})-0.5`);
const namen = (/** @type {string} */ letter, /** @type {number} */ n, van = 0) => reeks(n, van).map((i) => `${letter}${i}`);

/**
 * De schil van de 74-serie om één of meer kernen. Alles is lineair (E-bronnen), dus het kost live bijna niets;
 * alleen uitgangen die los kunnen (`oe`) zijn stroombronnen.
 * @param {string} naam @param {string} kop
 * @param {{ttl: boolean, kern: string, kernTekst: string, delen: {inn: string[], uit: string[]}[], oe?: boolean, extra?: string[], nummers: Record<string, number>, uitleg: string}} op
 */
function schil(naam, kop, { ttl, kern, kernTekst, delen, oe = false, extra = [], nummers, uitleg }) {
  const inn = delen.flatMap((d) => d.inn), uit = delen.flatMap((d) => d.uit);
  const binnen = (/** @type {string} */ p) => (ttl ? `i${p}` : p);
  return {
    naam,
    // De poorten staan in de volgorde van de pinnen. Een uitgang van de kern zonder pin blijft binnen.
    tekst: model(naam, kop, Object.keys(nummers), [
      // TTL: elke ingang schuift op, zodat 1,4 V op de halve voeding uitkomt, waar de kern schakelt.
      ttl ? ["E_h h vss vdd vss 0.5", "V_h h s 1.4", ...inn.map((p) => `E_i${p} i${p} s ${p} vss 1`)] : [],
      delen.map((d, n) => `Xk${n} ${d.inn.map(binnen).join(" ")} ${d.uit.map((q) => `k${q}`).join(" ")} vdd vss ${kern}`),
      oe ? [ingang("lo", "oe", ttl), uit.map((q) => uitLos(q, `V(k${q},vss)/max(V(vdd,vss),0.1)`, "1-V(lo)"))]
        : uit.filter((q) => q in nummers).flatMap((q) => [`E_${q} u${q} vss k${q} vss 1`, `R_${q} u${q} ${q} 50`]),
      extra, lek([...(ttl ? inn : []), ...(oe ? ["oe"] : [])]),
    ], [kernTekst]),
    pinnen: opNummer(nummers),
    uitleg,
  };
}
const genaamd = (/** @type {boolean} */ ttl, /** @type {string} */ type) => `${ttl ? "HCT" : "HC"}${type}`;
const op = (/** @type {string} */ letter, /** @type {number[]} */ nummers, van = 0) => Object.fromEntries(nummers.map((nr, i) => [`${letter}${i + van}`, nr]));

// ── Flipflops ────────────────────────────────────────────────────────────────────────────────

/** Eén helft van de 74: CLR en PRE laag werken meteen; allebei laag geeft Q en Q̄ hoog. */
const kern74 = (/** @type {string} */ naam) => model(naam, "D-flipflop met set en reset (actief laag), gedrag", ["clk", "d", "clr", "pre", "q", "qn", "vdd", "vss"], [
  ["clk", "d", "clr", "pre"].map((p) => logisch(`l${p}`, p)), STARTRESET, klokFasen("lclk"),
  "B_f f 0 V = 1-V(lclr)*V(lpre)*(1-V(por))", "B_t t 0 V = 1-V(lpre)",
  trap("f0", "V(ld)", { mo: "mo", so: "so", dwang: "V(f)", doel: "V(t)" }),
  uitgang("q", hoog("f0q")), uitgang("qn", `1-${hoog("f0q")}*V(lclr)`), lek(["clk", "d", "clr", "pre", "vdd"]),
]);

/** 74x74: twee D-flipflops. */
function flipflop74(ttl) {
  const kern = ttl ? "FF74T" : "FF74";
  const helft = (/** @type {number} */ n) => ({ inn: [`clk${n}`, `d${n}`, `clr${n}`, `pre${n}`], uit: [`q${n}`, `qn${n}`] });
  return schil(genaamd(ttl, "74"), "Twee D-flipflops met set en reset, gedrag", {
    ttl, kern, kernTekst: kern74(kern), delen: [helft(1), helft(2)],
    nummers: { clk1: 3, d1: 2, clr1: 1, pre1: 4, q1: 5, qn1: 6, clk2: 11, d2: 12, clr2: 13, pre2: 10, q2: 9, qn2: 8, vdd: 14, vss: 7 },
    uitleg: "twee D-flipflops met set en reset (gedrag)",
  });
}

const D8 = namen("d", 8), Q8 = namen("q", 8);
/** Acht D-flipflops met één klok; CLR laag wist ze meteen. */
const kernReg8 = (/** @type {string} */ naam) => model(naam, "Acht D-flipflops met een klok, gedrag", ["clk", "clr", ...D8, ...Q8, "vdd", "vss"], [
  ["clk", "clr", ...D8].map((p) => logisch(`l${p}`, p)), STARTRESET, klokFasen("lclk"), "B_f f 0 V = 1-V(lclr)*(1-V(por))",
  D8.map((d, i) => trap(`f${i}`, `V(l${d})`, { mo: "mo", so: "so", dwang: "V(f)" })), Q8.flatMap((q, i) => uitgang(q, hoog(`f${i}q`))), lek(["clk", "clr", ...D8, "vdd"]),
]);

/** 74x273: acht D-flipflops met reset. */
function register273(ttl) {
  const kern = ttl ? "REG8T" : "REG8";
  return schil(genaamd(ttl, "273"), "Acht D-flipflops met reset, gedrag", {
    ttl, kern, kernTekst: kernReg8(kern), delen: [{ inn: ["clk", "clr", ...D8], uit: Q8 }],
    nummers: { clk: 11, clr: 1, ...op("d", [3, 4, 7, 8, 13, 14, 17, 18]), ...op("q", [2, 5, 6, 9, 12, 15, 16, 19]), vdd: 20, vss: 10 },
    uitleg: "acht D-flipflops met reset (gedrag)",
  });
}

/** 74x374 en 74x574: acht D-flipflops met uitgangen die los kunnen; dezelfde chip, andere pootjes. */
function register374(ttl, type) {
  const kern = ttl ? "REG8T" : "REG8";
  return schil(genaamd(ttl, type), "Acht D-flipflops, uitgangen die los kunnen, gedrag", {
    ttl, kern, kernTekst: kernReg8(kern), delen: [{ inn: ["clk", "clr", ...D8], uit: Q8 }], oe: true,
    extra: ["R_clr clr vdd 1"], // deze heeft geen CLR: van binnen ligt hij hoog
    nummers: { clk: 11, oe: 1, ...(type === "374" ? { ...op("d", [3, 4, 7, 8, 13, 14, 17, 18]), ...op("q", [2, 5, 6, 9, 12, 15, 16, 19]) } : { ...op("d", [2, 3, 4, 5, 6, 7, 8, 9]), ...op("q", [19, 18, 17, 16, 15, 14, 13, 12]) }), vdd: 20, vss: 10 },
    uitleg: "acht D-flipflops, uitgangen die los kunnen (gedrag)",
  });
}

// ── Tellers ──────────────────────────────────────────────────────────────────────────────────

/** De knopen die een teller doorgeeft: c0 = `aan`, c(i+1) = c(i) en q(i). */
export const overdracht = (/** @type {number} */ n, /** @type {string} */ aan) => [`B_c0 c0 0 V = ${aan}`, ...reeks(n - 1).map((i) => `B_c${i + 1} c${i + 1} 0 V = V(c${i})*${hoog(`f${i}q`)}`)];
/** De volgende stand van bit i: omklappen als alles eronder hoog is. */
export const volgende = (/** @type {number} */ i) => `(V(f${i}q)+V(c${i})-2*V(f${i}q)*V(c${i}))`;

/** Binaire teller op de neergaande flank van CLK; RST hoog houdt hem op nul. */
const kernTeller = (/** @type {string} */ naam, /** @type {number} */ n) => model(naam, `Binaire teller van ${n} bits op de neergaande flank, gedrag`, ["clk", "rst", ...namen("q", n), "vdd", "vss"], [
  logisch("lclk", "clk"), logisch("lrst", "rst"), STARTRESET, "B_k k 0 V = 1-V(lclk)", klokFasen("k"), "B_f f 0 V = 1-(1-V(lrst))*(1-V(por))", overdracht(n, "1"),
  reeks(n).flatMap((i) => [...trap(`f${i}`, volgende(i), { mo: "mo", so: "so", dwang: "V(f)" }), ...uitgang(`q${i}`, hoog(`f${i}q`))]), lek(["clk", "rst", "vdd"]),
]);

/** 74x393: twee tellers van vier bits. */
function teller393(ttl) {
  const kern = ttl ? "CNTB4T" : "CNTB4";
  const helft = (/** @type {string} */ z) => ({ inn: [`clk${z}`, `rst${z}`], uit: namen(`q${z}`, 4) });
  return schil(genaamd(ttl, "393"), "Twee binaire tellers van 4 bits, gedrag", {
    ttl, kern, kernTekst: kernTeller(kern, 4), delen: [helft("a"), helft("b")],
    nummers: { clka: 1, rsta: 2, ...op("qa", [3, 4, 5, 6]), clkb: 13, rstb: 12, ...op("qb", [11, 10, 9, 8]), vdd: 14, vss: 7 },
    uitleg: "twee binaire tellers van 4 bits (gedrag)",
  });
}

/** 4020 (14 bits, Q2 en Q3 niet naar buiten), 4024 (7) en 4040 (12). q0 is Q1 in de datasheet. */
const LANG = {
  4020: { bits: 14, nummers: { q0: 9, q3: 7, q4: 5, q5: 4, q6: 6, q7: 13, q8: 12, q9: 14, q10: 15, q11: 1, q12: 2, q13: 3, clk: 10, rst: 11, vdd: 16, vss: 8 } },
  4024: { bits: 7, nummers: { ...op("q", [12, 11, 9, 6, 5, 4, 3]), clk: 1, rst: 2, vdd: 14, vss: 7 } },
  4040: { bits: 12, nummers: { ...op("q", [9, 7, 6, 5, 3, 2, 4, 13, 12, 14, 15, 1]), clk: 10, rst: 11, vdd: 16, vss: 8 } },
};
/** @param {keyof typeof LANG} type @param {boolean|null} ttl - null: de 4000-serie zelf */
function tellerLang(type, ttl) {
  const { bits, nummers } = LANG[type], uit = namen("q", bits), kern = `CNTB${bits}${ttl ? "T" : ""}`;
  const uitleg = `binaire teller van ${bits} bits (gedrag)`;
  const volgorde = Object.fromEntries(["clk", "rst", ...uit.filter((q) => q in nummers), "vdd", "vss"].map((p) => [p, nummers[p]]));
  if (ttl === null) {
    const naam = `CD${type}`, poorten = Object.keys(volgorde);
    return { naam, tekst: model(naam, `Binaire teller van ${bits} bits`, poorten, [`Xk clk rst ${uit.join(" ")} vdd vss ${kern}`], [kernTeller(kern, bits)]), pinnen: opNummer(volgorde), uitleg };
  }
  const naam = genaamd(ttl, type);
  return schil(naam, `Binaire teller van ${bits} bits, gedrag`, { ttl, kern, kernTekst: kernTeller(kern, bits), delen: [{ inn: ["clk", "rst"], uit }], nummers: volgorde, uitleg });
}

const D4 = namen("d", 4), Q4 = namen("q", 4), IN161 = ["clk", "mr", "pe", "cep", "cet", ...D4];
/** 161 en 163: teller van 4 bits die kan laden. MR laag wist meteen (161) of op de klok (163). */
const kern161 = (/** @type {string} */ naam, /** @type {boolean} */ opKlok) => model(naam, `Teller van 4 bits die kan laden, reset ${opKlok ? "op de klok" : "meteen"}, gedrag`, [...IN161, ...Q4, "tc", "vdd", "vss"], [
  IN161.map((p) => logisch(`l${p}`, p)), STARTRESET, klokFasen("lclk"), `B_f f 0 V = ${opKlok ? "V(por)" : "1-V(lmr)*(1-V(por))"}`, overdracht(4, "V(lcep)*V(lcet)"),
  reeks(4).flatMap((i) => [...trap(`f${i}`, `${opKlok ? "V(lmr)*" : ""}(V(lpe)*${volgende(i)}+(1-V(lpe))*V(ld${i}))`, { mo: "mo", so: "so", dwang: "V(f)" }), ...uitgang(`q${i}`, hoog(`f${i}q`))]),
  uitgang("tc", ["V(lcet)", ...reeks(4).map((i) => hoog(`f${i}q`))].join("*")), lek([...IN161, "vdd"]),
]);
function teller161(ttl, type) {
  const kern = `CNT${type}${ttl ? "T" : ""}`, uitleg = `teller van 4 bits die kan laden, reset ${type === "163" ? "op de klok" : "meteen"} (gedrag)`;
  return schil(genaamd(ttl, type), "Teller van 4 bits die kan laden, gedrag", {
    ttl, kern, kernTekst: kern161(kern, type === "163"), delen: [{ inn: IN161, uit: [...Q4, "tc"] }],
    nummers: { clk: 2, mr: 1, pe: 9, cep: 7, cet: 10, ...op("d", [3, 4, 5, 6]), ...op("q", [14, 13, 12, 11]), tc: 15, vdd: 16, vss: 8 }, uitleg,
  });
}

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const TELLERS_CATALOGUS = [
  reeks74("flipflop-74", "74", flipflop74),
  reeks74("register-273", "273", register273),
  ...["374", "574"].map((t) => reeks74(`register-${t}`, t, (ttl) => register374(ttl, t))),
  ...["161", "163"].map((t) => reeks74(`teller-${t}`, t, (ttl) => teller161(ttl, t))),
  reeks74("teller-393", "393", teller393),
  .../** @type {(keyof typeof LANG)[]} */ (/** @type {unknown} */ (Object.keys(LANG))).flatMap((t) => [
    reeks74(`teller-hc${t}`, String(t), (ttl) => tellerLang(t, ttl)),
    { id: `teller-${t}`, herken: type4000(String(t)), soort: /** @type {const} */ ("subckt"), maak: () => tellerLang(t, null) },
  ]),
];
