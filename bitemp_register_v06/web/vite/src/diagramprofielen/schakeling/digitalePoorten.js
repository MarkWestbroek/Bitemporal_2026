// @ts-check
/**
 * digitalePoorten — gewone poorten, omkeerders en buffers: 74-serie, losse poorten (1Gxx) en de
 * 4000-serie (Schakeling 1.45.0, 24-12). Eigen gedragsmodellen; de poorten met schmitt-trigger en de
 * 1G125 stonden tot 1.44.0 in digitaleModellen.js.
 *
 * **Elke poort heeft een geheugenknoop** met een reactietijd van 5 µs. Zonder die knoop is een latch uit
 * twee poorten, of een oscillator uit twee omkeerders, een kring zonder vertraging: daar is geen eenduidige
 * oplossing voor. De prijs: een puls korter dan een paar µs komt er niet door.
 *
 * **Uitgang.** 74-serie 50 Ω; 4000-serie 500 Ω (in het echt afhankelijk van de voeding: rond 5 V hoger,
 * rond 15 V lager); 4049 en 4050 100 Ω.
 *
 * **Ongebufferd** (4069UB, 4049UB, 74HCU04): geen harde omslag maar een versterking van ongeveer 20 rond
 * de halve voeding, zodat een omkeerder met tegenkoppeling als versterker of vervormer werkt. Die 20 is een
 * ronde waarde, geen datasheetwaarde.
 */
import { drempel, halve, reeks, opNummer, lek, ingang, uitLos, model, enkel, reeks74 } from "./digitaleBouwstenen.js";

// ── Poorten met schmitt-trigger, en de 1G125 ─────────────────────────────────────────────────

/**
 * Eén poort met schmitt-trigger. Hoog boven 0,6 × VDD, laag onder 0,4 × VDD (HCT: 1,5 en 0,9 V); de
 * stand zit in een geheugenknoop met een reactietijd van 5 µs (zoals de LM311), zodat een oscillator
 * met één weerstand en één condensator in beide motoren loopt: f ≈ 1/(0,8·R·C).
 */
function schmittpoort(naam, { ttl, keert }) {
  // V(c) is de uitgang zonder belasting (0..VDD); `hoog` is of de ingang als hoog telt (0..1).
  const hoog = keert ? "(1-V(c)/max(V(vdd,vss),0.1))" : "V(c)/max(V(vdd,vss),0.1)";
  const omslag = ttl ? `(1.5-0.6*${hoog})` : keert ? "(0.4*V(vdd,vss)+0.2*V(c))" : "(0.6*V(vdd,vss)-0.2*V(c))";
  const stand = drempel(`V(a,vss)-${omslag}`, 100);
  return model(naam, `Poort met schmitt-trigger${keert ? ", omkerend" : ""}, gedrag`, ["a", "y", "vdd", "vss"], [
    "C_c c 0 1n",
    `B_c 0 c I = 200u*(V(vdd,vss)*(${keert ? `1-${stand}` : stand})-V(c))`,
    "E_y u vss c 0 1", "R_y u y 50", "R_la a vss 1G",
  ]);
}

/** 74HC14 en CD40106: zes omkeerders met schmitt-trigger. */
function schmitt14(ttl) {
  const naam = ttl ? "HCT14" : "HC14";
  const n6 = reeks(6, 1);
  return {
    naam,
    tekst: model(naam, "Zes omkeerders met schmitt-trigger", [...n6.flatMap((n) => [`a${n}`, `y${n}`]), "vdd", "vss"],
      n6.map((n) => `X${n} a${n} y${n} vdd vss ${naam}P`), [schmittpoort(`${naam}P`, { ttl, keert: true })]),
    pinnen: opNummer({ a1: 1, y1: 2, a2: 3, y2: 4, a3: 5, y3: 6, a4: 9, y4: 8, a5: 11, y5: 10, a6: 13, y6: 12, vdd: 14, vss: 7 }),
    uitleg: "zes omkeerders met schmitt-trigger (gedrag)",
  };
}

/** 74x1G17: één buffer met schmitt-trigger. Pootjes op naam, en bij KiCad (naamloos) op nummer. */
function schmitt1G17(ttl) {
  const naam = ttl ? "HCT1G17" : "HC1G17";
  return {
    naam,
    tekst: schmittpoort(naam, { ttl, keert: false }),
    pinnen: enkel([["a", "A|IN", 2], ["y", "Y|OUT", 4]]),
    uitleg: "buffer met schmitt-trigger (gedrag)",
  };
}

/** 74x1G125: één buffer die los kan; OE laag = aan. */
function buffer1G125(ttl) {
  const naam = ttl ? "HCT1G125" : "HC1G125";
  return {
    naam,
    tekst: model(naam, "Buffer die los kan (OE laag = aan), gedrag", ["a", "y", "oe", "vdd", "vss"],
      [ingang("la", "a", ttl), ingang("lo", "oe", ttl), uitLos("y", "V(la)", "1-V(lo)"), lek(["a", "oe"])]),
    pinnen: enkel([["a", "A|IN", 2], ["y", "Y|OUT", 4], ["oe", "OE|G|EN", 1]]),
    uitleg: "buffer die los kan (gedrag)",
  };
}

// ── Gewone poorten ───────────────────────────────────────────────────────────────────────────

const maal = (/** @type {string[]} */ xs) => xs.join("*");
const geenVan = (/** @type {string[]} */ xs) => maal(xs.map((x) => `(1-${x})`));
/** De logica per soort, als uitdrukking van ingangen die 0..1 zijn. */
const LOGICA = {
  NAND: (xs) => `1-${maal(xs)}`,
  AND: maal,
  NOR: geenVan,
  OR: (xs) => `1-${geenVan(xs)}`,
  XOR: ([a, b]) => `${a}+${b}-2*${a}*${b}`,
  XNOR: ([a, b]) => `1-${a}-${b}+2*${a}*${b}`,
  NOT: ([a]) => `1-${a}`,
  BUF: ([a]) => a,
};
/** @typedef {keyof typeof LOGICA} Poortsoort */
/** @typedef {{ttl?: boolean, schmitt?: boolean, ongebufferd?: boolean, ohm?: number}} Aard */

/**
 * Eén poort als subcircuit: ingangen `i1..in`, uitgang `y`.
 * @param {string} naam @param {Poortsoort} soort @param {number} aantal - ingangen @param {Aard} aard
 */
function poort(naam, soort, aantal, { ttl = false, schmitt = false, ongebufferd = false, ohm = 50 }) {
  const inn = reeks(aantal, 1).map((n) => `i${n}`);
  const vdd = "max(V(vdd,vss),0.1)";
  /** Bij een schmitt-trigger onthoudt elke ingang zijn stand; anders is het de drempel zelf. */
  const niveau = (p) => (schmitt ? drempel(`V(c${p})-0.5`)
    : ongebufferd ? `0.5*(1+tanh(40*(V(${p},vss)/${vdd}-0.5)))`
      : drempel(`V(${p},vss)-${halve(ttl)}`));
  const logica = LOGICA[soort](inn.map(niveau));
  return model(naam, `Poort ${soort} met ${aantal} ingang${aantal > 1 ? "en" : ""}${schmitt ? " en schmitt-trigger" : ongebufferd ? ", ongebufferd" : ""}, gedrag`, [...inn, "y", "vdd", "vss"], [
    ...(schmitt
      ? [inn.flatMap((p) => [`C_${p} c${p} 0 1n`, `B_${p} 0 c${p} I = 200u*(${drempel(`V(${p},vss)-(0.6-0.2*V(c${p}))*V(vdd,vss)`, 100)}-V(c${p}))`]),
        `B_y y vss I = (V(y,vss)-V(vdd,vss)*(${logica}))/${ohm}`]
      // V(c) is de uitgang zonder belasting (0..VDD); de rest is lineair. Elke niet-lineaire bron kost live
      // rekentijd: met een tweede bron per poort namen vier 74HC00's 43 % van de echte tijd, zo 4 %.
      : ["C_c c 0 1n", `B_c 0 c I = 200u*(V(vdd,vss)*(${logica})-V(c))`, "E_y u vss c 0 1", `R_y u y ${ohm}`]),
    lek([...inn, "y"]),
  ]);
}

const AANTAL = { 1: "één", 2: "twee", 3: "drie", 4: "vier", 6: "zes" };
/** Een behuizing vol poorten. `poorten`: per poort de pootjes, ingangen eerst en de uitgang als laatste. */
function behuizing(naam, soort, poorten, voeding, aard = {}) {
  const aantal = poorten[0].length - 1;
  const pin = (g, i) => (i === aantal ? `y${g + 1}` : `${"abcd"[i]}${g + 1}`);
  const alle = poorten.flatMap((ps, g) => ps.map((nr, i) => /** @type {[string, number]} */ ([pin(g, i), nr])));
  const deel = `${naam}P`;
  const wat = `${AANTAL[poorten.length]} ${aantal > 1 ? `${soort}-poorten met ${aantal} ingangen` : soort === "NOT" ? "omkeerders" : "buffers"}${aard.schmitt ? " en schmitt-trigger" : aard.ongebufferd ? ", ongebufferd" : ""}`;
  return {
    naam,
    tekst: model(naam, wat, [...alle.map(([p]) => p), "vdd", "vss"],
      poorten.map((ps, g) => `X${g + 1} ${ps.map((_, i) => pin(g, i)).join(" ")} vdd vss ${deel}`), [poort(deel, soort, aantal, aard)]),
    pinnen: opNummer({ ...Object.fromEntries(alle), vdd: voeding[0], vss: voeding[1] }),
    uitleg: `${wat} (gedrag)`,
  };
}

// De aansluitingen (DIP, SOIC en TSSOP gelijk), per poort: ingangen, uitgang.
const VIER_74 = [[1, 2, 3], [4, 5, 6], [9, 10, 8], [12, 13, 11]];
const VIER_NOR = [[2, 3, 1], [5, 6, 4], [8, 9, 10], [11, 12, 13]]; // de 02 heeft zijn uitgangen vooraan
const VIER_4000 = [[1, 2, 3], [5, 6, 4], [8, 9, 10], [12, 13, 11]];
const ZES = [[1, 2], [3, 4], [5, 6], [9, 8], [11, 10], [13, 12]];
const DRIE = [[1, 2, 13, 12], [3, 4, 5, 6], [9, 10, 11, 8]];
const TWEE = [[1, 2, 4, 5, 6], [9, 10, 12, 13, 8]];
const ZES_4049 = [[3, 2], [5, 4], [7, 6], [9, 10], [11, 12], [14, 15]];
const DIP14 = [14, 7];

/** @type {[string, Poortsoort, number[][], Aard?][]} */
const SERIE_74 = [
  ["00", "NAND", VIER_74], ["02", "NOR", VIER_NOR], ["04", "NOT", ZES], ["08", "AND", VIER_74], ["32", "OR", VIER_74], ["86", "XOR", VIER_74],
  ["10", "NAND", DRIE], ["11", "AND", DRIE], ["27", "NOR", DRIE], ["20", "NAND", TWEE], ["21", "AND", TWEE],
  ["132", "NAND", VIER_74, { schmitt: true }],
];
/** @type {[string, Poortsoort, number[][], Aard?][]} */
const SERIE_4000 = [
  ["4001", "NOR", VIER_4000], ["4011", "NAND", VIER_4000], ["4071", "OR", VIER_4000], ["4081", "AND", VIER_4000],
  ["4030", "XOR", VIER_4000], ["4070", "XOR", VIER_4000], ["4077", "XNOR", VIER_4000],
  ["4093", "NAND", VIER_4000, { schmitt: true }], ["4069", "NOT", ZES, { ongebufferd: true }],
];
/** @type {[string, Poortsoort][]} */
const LOS = [["00", "NAND"], ["02", "NOR"], ["04", "NOT"], ["08", "AND"], ["32", "OR"], ["34", "BUF"], ["86", "XOR"]];

/** Een losse poort (74x1Gxx, SOT-23-5): ingangen op 1 en 2, of alleen op 2; uitgang op 4. */
function los(type, soort, ttl, ongebufferd = false) {
  const naam = `${ttl ? "HCT" : "HC"}1G${type}`, enkele = soort === "NOT" || soort === "BUF";
  return {
    naam,
    tekst: poort(naam, soort, enkele ? 1 : 2, { ttl, ongebufferd }),
    pinnen: enkel(enkele ? [["i1", "A|IN", 2], ["y", "Y|OUT", 4]] : [["i1", "A|IN1|INA", 1], ["i2", "B|IN2|INB", 2], ["y", "Y|OUT", 4]]),
    uitleg: `losse ${enkele ? (soort === "NOT" ? "omkeerder" : "buffer") : `${soort}-poort`}${ongebufferd ? ", ongebufferd" : ""} (gedrag)`,
  };
}

/** 74x1G14: één omkeerder met schmitt-trigger. */
const schmitt1G14 = (ttl) => {
  const naam = ttl ? "HCT1G14" : "HC1G14";
  return { ...schmitt1G17(ttl), naam, tekst: schmittpoort(naam, { ttl, keert: true }), uitleg: "omkeerder met schmitt-trigger (gedrag)" };
};

/** 74x125 en 74x126: vier buffers, elk met een eigen OE (125: laag = aan, 126: hoog = aan). */
function buffers125(ttl, hoog) {
  const naam = `${ttl ? "HCT" : "HC"}${hoog ? "126" : "125"}`;
  const n4 = reeks(4, 1);
  return {
    naam,
    tekst: model(naam, `Vier buffers die los kunnen (OE ${hoog ? "hoog" : "laag"} = aan), gedrag`, [...n4.flatMap((n) => [`a${n}`, `oe${n}`, `y${n}`]), "vdd", "vss"], [
      n4.flatMap((n) => [ingang(`la${n}`, `a${n}`, ttl), ingang(`lo${n}`, `oe${n}`, ttl), uitLos(`y${n}`, `V(la${n})`, hoog ? `V(lo${n})` : `1-V(lo${n})`), lek([`a${n}`, `oe${n}`])]),
    ]),
    pinnen: opNummer({ a1: 2, oe1: 1, y1: 3, a2: 5, oe2: 4, y2: 6, a3: 9, oe3: 10, y3: 8, a4: 12, oe4: 13, y4: 11, vdd: 14, vss: 7 }),
    uitleg: "vier buffers die los kunnen (gedrag)",
  };
}

/** Een type uit de 4000-serie: `CD4011BE`, `HEF4093BP`, `4001`. Niet 1N4001: het type staat vooraan. */
const type4000 = (type) => new RegExp(`^(?:CD|HEF|HCF|MC1|TC|NTE)?${type}(?!\\d)`, "i");

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const POORTEN_CATALOGUS = [
  reeks74("schmitt-14", "14", schmitt14),
  { id: "schmitt-40106", herken: type4000("40106"), soort: "subckt", maak: () => schmitt14(false) },
  reeks74("schmitt-1g14", "1G14", schmitt1G14),
  reeks74("schmitt-1g17", "1G17", schmitt1G17),
  reeks74("buffer-1g125", "1G125", buffer1G125),
  reeks74("buffer-125", "125", (ttl) => buffers125(ttl, false)),
  reeks74("buffer-126", "126", (ttl) => buffers125(ttl, true)),
  ...SERIE_74.map(([type, soort, pootjes, aard]) => reeks74(`poort-${type}`, type, (ttl) => behuizing(`${ttl ? "HCT" : "HC"}${type}`, soort, pootjes, DIP14, { ttl, ...aard }))),
  ...LOS.map(([type, soort]) => reeks74(`poort-1g${type}`, `1G${type}`, (ttl) => los(type, soort, ttl))),
  { id: "poort-u04", herken: /^(?:[A-Z]{2})?74(?:HC|AHC|VHC|LV)U04(?!\d)/i, soort: "subckt", maak: () => behuizing("HCU04", "NOT", ZES, DIP14, { ongebufferd: true }) },
  { id: "poort-1gu04", herken: /^(?:[A-Z]{2})?74(?:HC|AHC|VHC|LVC)1GU04(?!\d)/i, soort: "subckt", maak: () => los("U04", "NOT", false, true) },
  ...SERIE_4000.map(([type, soort, pootjes, aard]) => ({ id: `poort-${type}`, herken: type4000(type), soort: /** @type {const} */ ("subckt"), maak: () => behuizing(`CD${type}`, soort, pootjes, DIP14, { ohm: 500, ...aard }) })),
  // De 74HC4049 en 4050 zijn gebufferd; de CD4049UB niet. Voeding op 1, massa op 8.
  reeks74("poort-hc4049", "4049", () => behuizing("HC4049", "NOT", ZES_4049, [1, 8])),
  reeks74("poort-hc4050", "4050", () => behuizing("HC4050", "BUF", ZES_4049, [1, 8])),
  { id: "poort-4049", herken: type4000("4049"), soort: "subckt", maak: () => behuizing("CD4049", "NOT", ZES_4049, [1, 8], { ongebufferd: true, ohm: 100 }) },
  { id: "poort-4050", herken: type4000("4050"), soort: "subckt", maak: () => behuizing("CD4050", "BUF", ZES_4049, [1, 8], { ohm: 100 }) },
];
