// @ts-check
/**
 * digitaleModellen — gedragsmodellen voor digitale chips en hun omgeving (Schakeling 1.44.0, 24-12):
 * de 74-serie uit de bibliotheken, de ULN2803, de optocouplers 6N138 en H11L1 en de analoge
 * multiplexers ADG408/409. Eigen modellen, geschreven uit het gedrag in de datasheet.
 *
 * **Twee lagen bij een schuifregister.** De logica (`SR595`, `SR165`) is een eigen subcircuit: ngspice
 * rekent haar uit geheugenknopen, de live motor als gebeurtenis (CHIPS in simulatie/toestandsmodel/
 * digitaal.js). Eromheen zit de elektrische kant: de uitgang van de 74-serie en de stand "los"
 * (hoogohmig), want een gebeurtenischip kent alleen 0 en 1 achter 500 Ω.
 *
 * **Drempels.** HC, AHC, AC, LVC en LV schakelen op de halve voeding; HCT, AHCT en ACT op 1,4 V, wat
 * hun voeding ook is. Zo klopt een niveauomzetter van 3,3 naar 5 V.
 *
 * **Snelheid.** Een geheugenknoop volgt met τ = 20 µs (zie digitaleBouwstenen.js). Een klok tot een paar
 * kilohertz rekent goed; SPI op megahertzen niet: dat is een bericht, geen spanning om door te rekenen.
 *
 * De pootjes gaan waar het kan op **nummer**: de 74-serie heeft per type één aansluiting voor DIP, SOIC en
 * TSSOP, terwijl de namen per bibliotheek verschillen (A0..A7 of A1..A8) of ontbreken (KiCad).
 */
import { drempel, logisch, klokFasen, uitgang, trap } from "./digitaleBouwstenen.js";

const reeks = (/** @type {number} */ n, van = 0) => Array.from({ length: n }, (_, i) => i + van);
/** Pinnen op nummer: `opNummer({clk: 11, …})`. VDD en VSS zijn altijd nodig. */
const opNummer = (/** @type {Record<string, number>} */ kaart) =>
  Object.entries(kaart).map(([pin, nr]) => ({ pin, nummer: String(nr), ...(/^(vdd|vss)$/.test(pin) ? { nodig: true } : {}) }));
const lek = (/** @type {string[]} */ pinnen) => pinnen.map((p) => `R_l${p} ${p} vss 1G`);

/** De drempel van een ingang van de 74-serie: TTL-niveau (HCT, AHCT, ACT) of de halve voeding. */
const halve = (ttl) => (ttl ? "1.4" : "V(vdd,vss)/2");
const isTtl = (familie) => /CT$/i.test(familie);
/** Een ingang als logische knoop (0..1). */
const ingang = (knoop, pin, ttl) => `B_${knoop} ${knoop} 0 V = ${drempel(`V(${pin},vss)-${halve(ttl)}`, 20)}`;
/** Een gewone uitgang van de 74-serie: 50 Ω naar VDD of VSS. */
const uit74 = (pin, logica) => [`B_u${pin} u${pin} vss V = V(vdd,vss)*(${logica})`, `R_u${pin} u${pin} ${pin} 50`];
/** Een uitgang die los kan (`aan` 0..1): 50 Ω naar VDD of VSS, of alleen het lek van 1 GΩ. */
const uitLos = (pin, logica, aan) => [`B_u${pin} ${pin} vss I = (V(${pin},vss)-V(vdd,vss)*(${logica}))*(${aan})/50`, `R_u${pin} ${pin} vss 1G`];

const model = (naam, kop, poorten, regels, voor = []) => [...voor, `* ${kop} (Omnium).`, `.subckt ${naam} ${poorten.join(" ")}`, ...regels.flat(Infinity), `.ends ${naam}`].join("\n");

// ── Poorten en buffers ───────────────────────────────────────────────────────────────────────

/**
 * Eén poort met schmitt-trigger. Hoog boven 0,6 × VDD, laag onder 0,4 × VDD (HCT: 1,5 en 0,9 V); de
 * stand zit in een geheugenknoop met een reactietijd van 5 µs (zoals de LM311), zodat een oscillator
 * met één weerstand en één condensator in beide motoren loopt: f ≈ 1/(0,8·R·C).
 */
function schmittpoort(naam, { ttl, keert }) {
  const omslag = ttl ? "(1.5-0.6*V(c))" : "(0.6-0.2*V(c))*V(vdd,vss)";
  return model(naam, `Poort met schmitt-trigger${keert ? ", omkerend" : ""}, gedrag`, ["a", "y", "vdd", "vss"], [
    `B_d d 0 V = ${drempel(`V(a,vss)-${omslag}`, 100)}`,
    "C_c c 0 1n",
    "B_c 0 c I = 200u*(V(d)-V(c))",
    uit74("y", keert ? `1-${drempel("V(c)-0.5")}` : drempel("V(c)-0.5")),
    "R_la a vss 1G",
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

/** De pinnen van een losse poort (SOT-23-5): naam, of het nummer als dat de naam is. */
function enkel(paren) {
  return [
    ...paren.map(([pin, namen, nr]) => ({ pin, re: new RegExp(`^(${namen}|${nr})$`), nodig: pin !== "oe" })),
    { pin: "vdd", re: /^(VCC|VDD|5)$/, nodig: true },
    { pin: "vss", re: /^(GND|VSS|3)$/, nodig: true },
  ];
}

/** 74x541: acht buffers; de uitgangen zijn los als een van beide OE's hoog is. */
function buffer541(ttl) {
  const naam = ttl ? "HCT541" : "HC541";
  const n8 = reeks(8);
  return {
    naam,
    tekst: model(naam, "Acht buffers die los kunnen, gedrag", [...n8.map((n) => `a${n}`), ...n8.map((n) => `y${n}`), "oe1", "oe2", "vdd", "vss"], [
      ingang("lo1", "oe1", ttl), ingang("lo2", "oe2", ttl), "B_en en 0 V = (1-V(lo1))*(1-V(lo2))",
      n8.flatMap((n) => [ingang(`la${n}`, `a${n}`, ttl), uitLos(`y${n}`, `V(la${n})`, "V(en)")]),
      lek(["oe1", "oe2", ...n8.map((n) => `a${n}`)]),
    ]),
    pinnen: opNummer({ ...Object.fromEntries(n8.map((n) => [`a${n}`, n + 2])), ...Object.fromEntries(n8.map((n) => [`y${n}`, 18 - n])), oe1: 1, oe2: 19, vdd: 20, vss: 10 }),
    uitleg: "acht buffers die los kunnen (gedrag)",
  };
}

/** 74x245: acht buffers in twee richtingen; DIR hoog = van A naar B, OE hoog = alles los. */
function bus245(ttl) {
  const naam = ttl ? "HCT245" : "HC245";
  const n8 = reeks(8);
  return {
    naam,
    tekst: model(naam, "Acht buffers in twee richtingen, gedrag", [...n8.map((n) => `a${n}`), ...n8.map((n) => `b${n}`), "dir", "oe", "vdd", "vss"], [
      ingang("ld", "dir", ttl), ingang("lo", "oe", ttl),
      "B_nb nb 0 V = (1-V(lo))*V(ld)", "B_na na 0 V = (1-V(lo))*(1-V(ld))",
      n8.flatMap((n) => [ingang(`la${n}`, `a${n}`, ttl), ingang(`lb${n}`, `b${n}`, ttl), uitLos(`b${n}`, `V(la${n})`, "V(nb)"), uitLos(`a${n}`, `V(lb${n})`, "V(na)")]),
      lek(["dir", "oe"]),
    ]),
    pinnen: opNummer({ ...Object.fromEntries(n8.map((n) => [`a${n}`, n + 2])), ...Object.fromEntries(n8.map((n) => [`b${n}`, 18 - n])), dir: 1, oe: 19, vdd: 20, vss: 10 }),
    uitleg: "acht buffers in twee richtingen (gedrag)",
  };
}

// ── Decoders ─────────────────────────────────────────────────────────────────────────────────

/** Een decoder: één van 2^n uitgangen is actief. `vrij`: wanneer hij werkt, als uitdrukking (0..1). */
function decoder(naam, kop, { ttl, adres, toe, vrij, laag, nummers, uitleg }) {
  const ys = reeks(2 ** adres.length);
  const keuze = (n) => ["V(en)", ...adres.map((_, i) => ((n >> i) & 1 ? `V(l${adres[i]})` : `(1-V(l${adres[i]}))`))].join("*");
  return {
    naam,
    tekst: model(naam, kop, [...adres, ...toe, ...ys.map((n) => `y${n}`), "vdd", "vss"], [
      [...adres, ...toe].map((p) => ingang(`l${p}`, p, ttl)), `B_en en 0 V = ${vrij}`,
      ys.flatMap((n) => uit74(`y${n}`, laag ? `1-${keuze(n)}` : keuze(n))), lek([...adres, ...toe]),
    ]),
    pinnen: opNummer(nummers),
    uitleg,
  };
}

const op = (/** @type {string} */ letter, /** @type {number[]} */ nummers) => Object.fromEntries(nummers.map((nr, i) => [`${letter}${i}`, nr]));

const decoder238 = (ttl, laag) => {
  const type = laag ? "138" : "238";
  return decoder(`${ttl ? "HCT" : "HC"}${type}`, `Decoder 3 naar 8, uitgang actief ${laag ? "laag" : "hoog"}, gedrag`, {
    ttl, laag, adres: ["a0", "a1", "a2"], toe: ["e1", "e2", "e3"], vrij: "(1-V(le1))*(1-V(le2))*V(le3)",
    nummers: { a0: 1, a1: 2, a2: 3, e1: 4, e2: 5, e3: 6, ...op("y", [15, 14, 13, 12, 11, 10, 9, 7]), vdd: 16, vss: 8 },
    uitleg: `decoder 3 naar 8, actief ${laag ? "laag" : "hoog"} (gedrag)`,
  });
};
const decoder154 = (ttl) => decoder(`${ttl ? "HCT" : "HC"}154`, "Decoder 4 naar 16, uitgang actief laag, gedrag", {
  ttl, laag: true, adres: ["a0", "a1", "a2", "a3"], toe: ["e0", "e1"], vrij: "(1-V(le0))*(1-V(le1))",
  nummers: { ...op("a", [23, 22, 21, 20]), e0: 18, e1: 19, ...op("y", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17]), vdd: 24, vss: 12 },
  uitleg: "decoder 4 naar 16, actief laag (gedrag)",
});

// ── Schuifregisters ──────────────────────────────────────────────────────────────────────────

/** Aan bij het begin: de eerste 50 µs in reset (zie teller4017). */
const STARTRESET = "V_por por 0 PULSE(1 0 50u 1u 1u 1e9 2e9)";
const Q8 = ["qa", "qb", "qc", "qd", "qe", "qf", "qg", "qh"];

/** De logica van de 595: schuiven op SRCLK, overnemen op RCLK, SRCLR laag wist alleen het schuiven. */
const kern595 = (naam) => {
  const s = { mo: "ms", so: "ss", dwang: "V(rs)" }, o = { mo: "mr", so: "sr", dwang: "V(por)" };
  return model(naam, "Logica van de 595: schuifregister met opslagregister, gedrag", ["ser", "srclk", "rclk", "srclr", ...Q8, "qhs", "vdd", "vss"], [
    logisch("ld", "ser"), logisch("ls", "srclk"), logisch("lr", "rclk"), logisch("lc", "srclr"), STARTRESET,
    "B_rs rs 0 V = 1-V(lc)*(1-V(por))", klokFasen("ls", "ms", "ss"), klokFasen("lr", "mr", "sr"),
    reeks(8).flatMap((i) => [...trap(`s${i}`, i ? `V(s${i - 1}q)` : "V(ld)", s), ...trap(`o${i}`, `V(s${i}q)`, o)]),
    Q8.flatMap((q, i) => uitgang(q, drempel(`V(o${i}q)-0.5`))), uitgang("qhs", drempel("V(s7q)-0.5")),
    lek(["ser", "srclk", "rclk", "srclr", "vdd"]),
  ]);
};

/** De 74x595: de logica van binnen op 0 tot VDD, met de uitgangen van de 74-serie; OE hoog = los. */
function schuif595(ttl) {
  const naam = ttl ? "HCT595" : "HC595", kern = ttl ? "SR595T" : "SR595";
  const inn = ["ser", "srclk", "rclk", "srclr"];
  return {
    naam,
    tekst: model(naam, "Schuifregister 595 met opslag, uitgangen die los kunnen", [...inn, "oe", ...Q8, "qhs", "vdd", "vss"], [
      // TTL-ingangen: eerst naar 0 of VDD, dan pas de logica.
      ttl ? inn.map((p) => `B_i${p} i${p} vss V = V(vdd,vss)*${drempel(`V(${p},vss)-1.4`)}`) : [],
      `Xk ${inn.map((p) => (ttl ? `i${p}` : p)).join(" ")} ${Q8.map((q) => `k${q}`).join(" ")} kqhs vdd vss ${kern}`,
      ingang("lo", "oe", ttl), Q8.map((q) => uitLos(q, `V(k${q},vss)/max(V(vdd,vss),0.1)`, "1-V(lo)")),
      // De doorgifte naar het volgende register is nooit los.
      uitLos("qhs", "V(kqhs,vss)/max(V(vdd,vss),0.1)", "1"), lek(ttl ? ["oe", ...inn] : ["oe"]),
    ], [kern595(kern)]),
    pinnen: opNummer({ ser: 14, srclk: 11, rclk: 12, srclr: 10, oe: 13, qa: 15, qb: 1, qc: 2, qd: 3, qe: 4, qf: 5, qg: 6, qh: 7, qhs: 9, vdd: 16, vss: 8 }),
    uitleg: "schuifregister 595 met opslag (gedrag)",
  };
}

const D8 = reeks(8).map((n) => `d${n}`);

/** De 165: PL laag laadt D0..D7 meteen; daarna schuift elke opgaande flank van CP (CE laag) naar Q7. */
function schuif165(ttl) {
  const naam = ttl ? "HCT165" : "HC165", kern = ttl ? "SR165T" : "SR165";
  const inn = ["pl", "cp", "ce", "ds", ...D8];
  const logica = model(kern, "Logica van de 165: acht ingangen naar serieel, gedrag", [...inn, "q7", "q7n", "vdd", "vss"], [
    inn.map((p) => logisch(`l${p}`, p)), "B_f f 0 V = 1-V(lpl)", "B_k k 0 V = 1-(1-V(lcp))*(1-V(lce))", klokFasen("k"),
    reeks(8).flatMap((i) => trap(`t${i}`, i ? `V(t${i - 1}q)` : "V(lds)", { mo: "mo", so: "so", dwang: "V(f)", doel: `V(ld${i})` })),
    uitgang("q7", drempel("V(t7q)-0.5")), uitgang("q7n", `1-${drempel("V(t7q)-0.5")}`), lek([...inn, "vdd"]),
  ]);
  return {
    naam,
    tekst: model(naam, "Schuifregister 165: acht ingangen naar serieel", [...inn, "q7", "q7n", "vdd", "vss"], [
      ttl ? inn.map((p) => `B_i${p} i${p} vss V = V(vdd,vss)*${drempel(`V(${p},vss)-1.4`)}`) : [],
      `Xk ${inn.map((p) => (ttl ? `i${p}` : p)).join(" ")} kq7 kq7n vdd vss ${kern}`,
      ["q7", "q7n"].map((q) => uitLos(q, `V(k${q},vss)/max(V(vdd,vss),0.1)`, "1")), ttl ? lek(inn) : [],
    ], [logica]),
    pinnen: opNummer({ pl: 1, cp: 2, ce: 15, ds: 10, ...op("d", [11, 12, 13, 14, 3, 4, 5, 6]), q7: 9, q7n: 7, vdd: 16, vss: 8 }),
    uitleg: "schuifregister 165, acht ingangen naar serieel (gedrag)",
  };
}

// ── Eromheen: driver, optocouplers, analoge multiplexers ─────────────────────────────────────

/**
 * ULN2803A: acht darlingtons met open collector en een diode naar COM. De datasheet (TI) in twee rechte
 * lijnen: ingangsstroom (V − 1,35)/2,7k (0,93 mA bij 3,85 V); uitgang 0,72 V + 1,7 Ω (0,9 V bij 100 mA,
 * 1,3 V bij 350 mA), helemaal open vanaf 2,4 V aan de ingang. De uitgang is een geleiding, geen begrensde
 * stroombron: daar vindt de live motor geen oplossing voor. Dus geen grens aan de stroom, en ook geen
 * schakeltijd of opwarming.
 */
function uln2803() {
  const n8 = reeks(8, 1);
  return {
    naam: "ULN2803",
    tekst: model("ULN2803", "ULN2803A: acht darlingtons met open collector, gedrag", [...n8.map((n) => `i${n}`), ...n8.map((n) => `o${n}`), "com", "vss"], [
      n8.flatMap((n) => [
        `B_i${n} i${n} vss I = max(0, V(i${n},vss)-1.35)/2700`,
        `B_o${n} o${n} vss I = min(1, max(0, V(i${n},vss)-1.35)/1.05)*max(0, V(o${n},vss)-0.72)/1.7`,
        `D${n} o${n} com DULN`,
      ]),
      lek([...n8.map((n) => `i${n}`), ...n8.map((n) => `o${n}`), "com"]), ".model DULN D(is=1e-12 n=1.5 rs=1)",
    ]),
    pinnen: opNummer({ ...Object.fromEntries(n8.map((n) => [`i${n}`, n])), ...Object.fromEntries(n8.map((n) => [`o${n}`, 19 - n])), com: 10, vss: 9 }),
    uitleg: "acht darlingtons met open collector (gedrag)",
  };
}

/** De led van een optocoupler: ongeveer 1,3 V bij 1,6 mA; zijn stroom loopt door V_f. */
const OPTOLED = ["D_f a f DOPTO", "V_f f k 0", "R_f a k 10Meg", ".model DOPTO D(is=7e-15 n=2 rs=5 bv=5)"];

/**
 * 6N138/6N139: led en darlington met open collector, als schakelaar: bij 0,4 V levert de uitgang 16 × de
 * ledstroom (typisch; de datasheet belooft 3 ×), met minstens 20 Ω. Aangaan duurt een paar µs, uitgaan
 * 20 tot 30 µs. VB doet niet mee: een weerstand van VB naar GND maakt de echte chip sneller, het model niet.
 */
function opto6n138() {
  return {
    naam: "OPTO6N138",
    tekst: model("OPTO6N138", "6N138: optocoupler met darlington, open collector, gedrag", ["a", "k", "vo", "vdd", "vss"], [
      OPTOLED, "C_p p 0 1n", "B_p 0 p I = 200u*(1000*I(V_f)-V(p))", // V(p): de ledstroom in mA, vertraagd
      `B_o vo vss I = ${drempel("V(vdd,vss)-1.5", 10)}*V(vo,vss)*min(0.05, 0.04*max(0,V(p)))`, lek(["vdd", "vo"]),
    ]),
    pinnen: [...opNummer({ a: 2, k: 3, vo: 6, vdd: 8, vss: 5 })].map((p) => ({ ...p, nodig: true })),
    uitleg: "optocoupler met darlington (gedrag)",
  };
}

/** H11L1: led en schmitt-trigger met open collector: aan boven 1,2 mA, uit onder 0,9 mA. Aan = laag. */
function optoH11L1() {
  return {
    naam: "OPTOH11L1",
    tekst: model("OPTOH11L1", "H11L1: optocoupler met schmitt-trigger, open collector, gedrag", ["a", "k", "vo", "vdd", "vss"], [
      OPTOLED, `B_d d 0 V = ${drempel("1000*I(V_f)-1.2+0.3*V(c)", 100)}`, "C_c c 0 1n", "B_c 0 c I = 200u*(V(d)-V(c))",
      `B_o vo vss I = V(vo,vss)*(${drempel("V(vdd,vss)-2", 10)}*${drempel("V(c)-0.5")}/12)`, lek(["vdd", "vo"]),
    ]),
    pinnen: [...opNummer({ a: 1, k: 2, vo: 4, vdd: 6, vss: 5 })].map((p) => ({ ...p, nodig: true })),
    uitleg: "optocoupler met schmitt-trigger (gedrag, reactietijd 5 µs)",
  };
}

/** ADG408 (8 op 1) en ADG409 (2 × 4 op 1): ongeveer 40 Ω, EN hoog = aan, ingangen op TTL-niveau. */
function adg40x(dubbel) {
  const naam = dubbel ? "ADG409M" : "ADG408M";
  const adres = dubbel ? ["a0", "a1"] : ["a0", "a1", "a2"];
  const standen = reeks(2 ** adres.length);
  /** [kanaal, gemeenschappelijk, stand] */
  const kanalen = dubbel ? ["a", "b"].flatMap((z) => standen.map((n) => [`s${n + 1}${z}`, `d${z}`, n])) : standen.map((n) => [`s${n + 1}`, "d", n]);
  const gemeen = dubbel ? ["da", "db"] : ["d"];
  return {
    naam,
    tekst: model(naam, `${dubbel ? "ADG409: twee keer 4" : "ADG408: 8"}-op-1 analoge multiplexer, gedrag`, [...adres, "en", ...kanalen.map(([s]) => s), ...gemeen, "vp", "vm", "vss"], [
      [...adres, "en"].map((p) => ingang(`l${p}`, p, true)),
      standen.map((n) => `B_c${n} c${n} 0 V = ${["V(len)", ...adres.map((a, i) => ((n >> i) & 1 ? `V(l${a})` : `(1-V(l${a}))`))].join("*")}`),
      kanalen.map(([s, d, n]) => `B_${s} ${d} ${s} I = V(${d},${s})*(V(c${n})/40+1e-9)`),
      lek([...adres, "en", "vp", "vm", ...gemeen, ...kanalen.map(([s]) => String(s))]),
    ]),
    pinnen: opNummer(dubbel
      ? { a0: 1, a1: 16, en: 2, s1a: 4, s2a: 5, s3a: 6, s4a: 7, s1b: 13, s2b: 12, s3b: 11, s4b: 10, da: 8, db: 9, vp: 14, vm: 3, vss: 15 }
      : { a0: 1, a1: 16, a2: 15, en: 2, s1: 4, s2: 5, s3: 6, s4: 7, s5: 12, s6: 11, s7: 10, s8: 9, d: 8, vp: 13, vm: 3, vss: 14 }),
    uitleg: `${dubbel ? "2 × 4" : "8"}-op-1 analoge multiplexer (gedrag, 40 Ω)`,
  };
}

/** `SN74HC595N`, `74HCT14`, `74LVC1G125`: de familie staat in groep 1. Geen LS: andere ingangsstromen. */
const type74 = (/** @type {string} */ nummers) => new RegExp(`^(?:[A-Z]{2})?74(HCT|HC|AHCT|AHC|VHCT|VHC|ACT|AC|LVC|LV)(?:${nummers})(?![0-9G])`, "i");
const reeks74 = (id, nummers, maak) => ({ id, herken: type74(nummers), soort: /** @type {const} */ ("subckt"), maak: (/** @type {RegExpExecArray} */ m) => maak(isTtl(m[1])) });

/** Wat chipmodellen.js aan zijn catalogus toevoegt. @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const DIGITALE_CATALOGUS = [
  reeks74("schmitt-14", "14", schmitt14),
  { id: "schmitt-40106", herken: /^(CD|HEF|MC1)?40106(?!\d)/i, soort: "subckt", maak: () => schmitt14(false) },
  reeks74("schmitt-1g17", "1G17", schmitt1G17),
  reeks74("buffer-1g125", "1G125", buffer1G125),
  reeks74("buffer-541", "541", buffer541),
  reeks74("bus-245", "245", bus245),
  reeks74("decoder-138", "138", (ttl) => decoder238(ttl, true)),
  reeks74("decoder-238", "238", (ttl) => decoder238(ttl, false)),
  reeks74("decoder-154", "154", decoder154),
  reeks74("schuif-595", "595", schuif595),
  reeks74("schuif-165", "165", schuif165),
  { id: "driver-uln2803", herken: /^(ULN|ULQ)2803(?!\d)/i, soort: "subckt", maak: uln2803 },
  { id: "opto-6n138", herken: /^6N13[89](?!\d)/i, soort: "subckt", maak: opto6n138 },
  { id: "opto-h11l1", herken: /^H11L1(?!\d)/i, soort: "subckt", maak: optoH11L1 },
  { id: "mux-adg408", herken: /^ADG408(?!\d)/i, soort: "subckt", maak: () => adg40x(false) },
  { id: "mux-adg409", herken: /^ADG409(?!\d)/i, soort: "subckt", maak: () => adg40x(true) },
];
