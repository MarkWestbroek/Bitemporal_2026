// @ts-check
/**
 * digitaleOmzetters — A/D-converters: de MCP3208 (Schakeling 1.48.0) en de AD7606 (1.49.0). Eigen gedragsmodellen,
 * geschreven uit het gedrag in de datasheets (Microchip DS21298E, §4 en §5; Analog Devices AD7606 en AD7606B).
 *
 * **Twee lagen**, zoals digitaleTellers.js: de logica is het subcircuit `ADC3208`, dat ngspice uit geheugenknopen
 * rekent en de live motor als gebeurtenis (CHIPS in simulatie/toestandsmodel/digitaal.js, met analoge ingangen).
 * De schil eromheen is de uitgang die los kan, en bij de AD7606 de ingangsweerstand en de tijd van BUSY.
 *
 * **Zo praat de MCP3208.** Klok 1 is de eerste opgaande flank met CS laag en DIN hoog (de startbit); de vier flanken
 * erna lezen SGL, D2, D1 en D0. Hij bemonstert van de opgaande flank van klok 5 tot de neergaande van klok 6.
 * DOUT verandert op neergaande flanken: klok 6 de nulbit, 7 t/m 18 B11 … B0, 19 t/m 29 B1 … B11, daarna nullen.
 * CS hoog zet alles terug en DOUT los.
 *
 * **Anders dan de echte chip:** de klok gaat tot 8 kHz (geheugenknoop met τ = 20 µs), zo'n 350 metingen per
 * seconde, in plaats van 1 of 2 MHz; een kanaal belast zijn bron niet; geen ruis, offset of lineariteitsfout; CS mag bij het aanzetten al
 * laag zijn (de echte chip wacht dan tot hij eerst hoog is geweest).
 */
import { drempel, logisch, klokFasen, uitgang, trap, vergrendel, reeks, opNummer, lek, uitLos, model } from "./digitaleBouwstenen.js";
import { hoog, overdracht, volgende, STARTRESET } from "./digitaleTellers.js";

const CH = reeks(8).map((i) => `ch${i}`);
const IN = ["cs", "clk", "din", ...CH, "vref", "agnd"];

/** 1 als knoop n tussen a en b ligt; n is een heel getal, dus a en b liggen er een half naast. */
const tussen = (/** @type {number} */ a, /** @type {number} */ b) => `${drempel(`V(n)-${a}`, 40)}*${drempel(`${b}-V(n)`, 40)}`;
/** Kanaal `D2 D1 D0` als som; `om` keert D0 om (de andere van het paar). */
const kanaal = (/** @type {boolean} */ om) => CH.map((c, k) => `V(${c},vss)*${[2, 1, 0].map((b) => (((k >> b) & 1) !== (om && b === 0 ? 1 : 0) ? `V(d${b})` : `(1-V(d${b}))`)).join("*")}`).join("+");
/**
 * floor(code / 2^kk) met kk = |n − 18|. n is maar op een miljardste na heel en dat is hier te grof: vandaar afronden
 * (1.49.0). De toegift vangt de afronding van exp op.
 */
const deel = (/** @type {number} */ extra) => `floor(V(code)*exp(-0.693147180559945*(abs(floor(V(n)+0.5)-18)+${extra}))+0.0001)`;

const kern3208 = model("ADC3208", "Logica van de MCP3208: 12 bits, 8 kanalen, serieel, gedrag", [...IN, "dq", "aan", "vdd", "vss"], [
  ["cs", "clk", "din"].map((p) => logisch(`l${p}`, p)), STARTRESET, "B_f f 0 V = 1-(1-V(lcs))*(1-V(por))",
  // Welke klok het is, 1 = de startbit; hij blijft staan op 31.
  klokFasen("lclk"), overdracht(5, `(1-(1-V(ldin))*${drempel("0.5-V(n)", 40)})*${drempel("30.5-V(n)", 40)}`),
  reeks(5).flatMap((i) => trap(`f${i}`, volgende(i), { mo: "mo", so: "so", dwang: "V(f)" })),
  `B_n n 0 V = ${reeks(5).map((i) => `${2 ** i}*${hoog(`f${i}q`)}`).join("+")}`,
  // De instelling: klok 2 t/m 5 lezen SGL, D2, D1 en D0; de andere klokken houden vast.
  ["sgl", "d2", "d1", "d0"].flatMap((p, i) => [
    `B_k${p} k${p} 0 V = ${tussen(i + 0.5, i + 1.5)}`,
    ...trap(`g${p}`, `V(k${p})*V(ldin)+(1-V(k${p}))*${hoog(`g${p}q`)}`, { mo: "mo", so: "so", dwang: "V(f)" }),
    `B_${p} ${p} 0 V = ${hoog(`g${p}q`)}`,
  ]),
  // Bemonsteren: een condensator volgt VIN/VREF (0..1) en houdt hem dan vast. De reset maakt hem leeg
  // en R_h geeft hem een gelijkstroomweg (τ = 10.000 s), anders vindt ngspice geen werkpunt. Op klok 6 telt ook
  // of DOUT al aan staat: anders gaat hij bij de flank van klok 7, waar n nog even 6 is, weer open.
  `B_ip ip 0 V = ${kanaal(false)}`, `B_im im 0 V = V(sgl)*V(agnd,vss)+(1-V(sgl))*(${kanaal(true)})`,
  "B_x x 0 V = min(1, max(0, V(ip,im)/max(V(vref,agnd),0.01)))",
  `B_s s 0 V = ${tussen(4.5, 5.5)}+${tussen(5.5, 6.5)}*V(lclk)*(1-${hoog("aq")})`,
  "C_h h 0 1n", "R_h h 0 1e13", "B_h 0 h I = 1m*(V(s)*(V(x)-V(h))-V(f)*V(h))",
  "B_code code 0 V = min(4095, floor(4096*V(h)+0.01))",
  // DOUT op de neergaande flank.
  "B_kn kn 0 V = 1-V(lclk)", klokFasen("kn", "mf", "sf"),
  trap("q", `(${deel(0)}-2*${deel(1)})*${tussen(6.5, 29.5)}`, { mo: "mf", so: "sf", dwang: "V(f)" }),
  trap("a", drempel("V(n)-5.5", 40), { mo: "mf", so: "sf", dwang: "V(f)" }),
  uitgang("dq", hoog("qq")), uitgang("aan", hoog("aq")), lek([...IN, "vdd"]),
]);

/** MCP3208: 12 bits, 8 kanalen, SPI. */
const mcp3208 = () => {
  const nummers = { cs: 10, clk: 13, din: 11, ...Object.fromEntries(CH.map((c, i) => [c, i + 1])), vref: 15, agnd: 14, dout: 12, vdd: 16, vss: 9 };
  const logica = (/** @type {string} */ k) => `V(${k},vss)/max(V(vdd,vss),0.1)`;
  return {
    naam: "MCP3208",
    tekst: model("MCP3208", "A/D-converter, 12 bits, 8 kanalen, serieel, gedrag", Object.keys(nummers), [
      `Xk ${IN.join(" ")} kq ka vdd vss ADC3208`, uitLos("dout", logica("kq"), logica("ka")),
    ], [kern3208]),
    pinnen: opNummer(nummers),
    uitleg: "A/D-converter van 12 bits met 8 kanalen (gedrag, klok tot 8 kHz)",
  };
};

// ── AD7606 (1.49.0) ──────────────────────────────────────────────────────────────────────────
// Acht ingangen tegelijk bemonsterd, 16 bits (tweecomplement), alleen de seriële stand.
//  - De opgaande flank van CONVST A houdt V1..V4 vast, die van B V5..V8. Zijn beide geweest, dan is BUSY hoog; als
//    hij zakt staan de uitkomsten in de uitleesregisters. Tot dan leest de chip de vorige meting uit.
//  - CS laag zet de hoogste bit klaar; elke opgaande flank van SCLK geeft de volgende. De lezer neemt dus de
//    neergaande flank. DOUTA geeft V1..V8, DOUTB V5..V8 en dan V1..V4, daarna nullen. CS mag per kanaal omhoog; midden
//    in een kanaal begint dat kanaal opnieuw.
//  - Anders dan de echte chip: BUSY duurt 0,1 ms in plaats van 4 µs, SCLK gaat tot 8 kHz, geen
//    parallelle bus, geen oversampling, geen externe referentie en geen ingangsfilter. STBY laag werkt als RESET.
const V8 = reeks(8, 1).map((i) => `v${i}`);
const IN7606 = ["cs", "sclk", "cva", "cvb", "rst", "stby", "par", "range", "w", ...V8];

/** 1 als de plaats in de uitlezing bij kanaal n hoort. */
const bij = (/** @type {number} */ n) => `V(k${n % 8})`;
/** Bit 15 − (pp mod 16) van een code; floor rekent ook negatieve codes als tweecomplement. */
const bitVan = (/** @type {string} */ code) => {
  const d = (/** @type {number} */ extra) => `floor(V(${code})*exp(-0.693147180559945*(V(kk)+${extra}))+0.000005)`;
  return `${d(0)}-2*${d(1)}`;
};
const helft7606 = (/** @type {string} */ h, /** @type {string} */ cv, /** @type {number} */ van) => [
  // De flipflop onthoudt de flank; de schakelaar gaat al op de flank zelf dicht (master klaar en CONVST hoog). Hij is
  // twintig keer zo snel als de andere (τ = 1 µs): bij een korte puls ging de schakelaar anders weer even open.
  klokFasen(`l${cv}`, `mo${h}`, `so${h}`), trap(h, "1", { mo: `mo${h}`, so: `so${h}`, dwang: "V(f)" }).map((r) => r.replace("= 50u*", "= 1m*")),
  `B_g${h} g${h} 0 V = (1-${hoog(`${h}q`)})*(1-V(l${cv})*${hoog(`${h}m`)})*(1-${drempel("V(e)-0.25", 100)})`,
  reeks(4, van).flatMap((i) => [
    `C_h${i} h${i} 0 1n`, `R_h${i} h${i} 0 1e13`, `B_h${i} 0 h${i} I = 1m*V(g${h})*(V(v${i},vss)/V(fs)-V(h${i}))`,
    `C_r${i} r${i} 0 1n`, `R_r${i} r${i} 0 1e13`, `B_r${i} 0 r${i} I = 1m*(V(neem)*(V(h${i})-V(r${i}))-V(leeg)*V(r${i}))`,
  ]),
];
const kern7606 = model("ADC7606", "Logica van de AD7606: 8 kanalen tegelijk, 16 bits, serieel, gedrag", [...IN7606, "da", "db", "aan", "busy", "frst", "vdd", "vss"], [
  IN7606.slice(0, 8).map((p) => logisch(`l${p}`, p)), STARTRESET, "B_leeg leeg 0 V = 1-(1-V(lrst))*V(lstby)*(1-V(por))",
  // Het einde van BUSY: w is BUSY achter een RC (in de schil), met de drempels van een schmitt-trigger.
  "C_e e 0 1n", `B_e 0 e I = 200u*(${drempel("V(w,vss)/max(V(vdd,vss),0.1)-0.6", 100)}*(1-V(e))-${drempel("0.4-V(w,vss)/max(V(vdd,vss),0.1)", 100)}*V(e)) + ${vergrendel("e")}`,
  `B_f f 0 V = 1-(1-${hoog("e")})*(1-V(leeg))`, `B_neem neem 0 V = ${drempel("V(e)-0.55", 100)}`,
  "B_fs fs 0 V = 5+5*V(lrange)", helft7606("a", "cva", 1), helft7606("b", "cvb", 5),
  // De plaats in de uitlezing (0..128): vier bits voor de bit, die CS hoog wist, en daarboven het kanaal.
  "B_dw dw 0 V = 1-(1-V(lcs))*(1-V(f))", klokFasen("lsclk"), overdracht(8, drempel("127.5-V(p)", 40)),
  reeks(8).flatMap((i) => trap(`f${i}`, volgende(i), { mo: "mo", so: "so", dwang: i < 4 ? "V(dw)" : "V(f)" })),
  `B_p p 0 V = ${reeks(8).map((i) => `${2 ** i}*${hoog(`f${i}q`)}`).join("+")}`,
  // DOUT kijkt één plaats vooruit en neemt die over op de flank; met CS hoog staat de hoogste bit klaar.
  "B_pp pp 0 V = V(p)+1-V(dw)", "B_kk kk 0 V = 15-floor(V(pp)+0.5)+16*floor((V(pp)+0.5)/16)",
  reeks(8).map((i) => `B_k${i} k${i} 0 V = ${drempel(`V(pp)-${16 * i - 0.5}`, 40)}*${drempel(`${16 * i + 15.5}-V(pp)`, 40)}`),
  [["a", 0], ["b", 4]].flatMap(([d, extra]) => [
    `B_c${d} code${d} 0 V = min(32767, max(-32768, floor(32768*(${reeks(8).map((i) => `V(r${i + 1})*${bij(i + 8 - +extra)}`).join("+")})+0.5)))`,
    `B_b${d} bit${d} 0 V = ${bitVan(`code${d}`)}`,
    ...trap(`d${d}`, `V(bit${d})`, { mo: "mo", so: "so", dwang: "V(dw)", doel: `V(bit${d})` }), ...uitgang(`d${d}`, hoog(`d${d}q`)),
  ]),
  uitgang("aan", "(1-V(lcs))*V(lpar)"), uitgang("busy", `${hoog("aq")}*${hoog("bq")}`),
  uitgang("frst", `${drempel("14.5-V(p)", 40)}+${drempel("V(p)-14.5", 40)}*${drempel("15.5-V(p)", 40)}*V(lsclk)`), lek([...IN7606, "vdd"]),
]);

/** AD7606: 16 bits, 8 kanalen tegelijk, ±5 V of ±10 V; de seriële stand. VDRIVE is de voeding van de logica. */
const ad7606 = () => {
  const nummers = {
    cs: 13, sclk: 12, cva: 9, cvb: 10, rst: 11, stby: 7, par: 6, range: 8, ...Object.fromEntries(V8.map((v, i) => [v, 49 + 2 * i])),
    douta: 24, doutb: 25, busy: 14, frst: 15, avcc: 1, vdd: 23, vss: 2,
  };
  const logica = (/** @type {string} */ k) => `V(${k},vss)/max(V(vdd,vss),0.1)`;
  return {
    naam: "AD7606",
    tekst: model("AD7606", "A/D-converter, 16 bits, 8 kanalen tegelijk, serieel, gedrag", Object.keys(nummers), [
      `Xk ${IN7606.join(" ")} ka kb kaan kbusy kfrst vdd vss ADC7606`,
      uitLos("douta", logica("ka"), logica("kaan")), uitLos("doutb", logica("kb"), logica("kaan")), uitLos("frst", logica("kfrst"), logica("kaan")),
      "E_busy ubusy vss kbusy vss 1", "R_busy ubusy busy 50", "R_w ubusy w 100k", "C_w w vss 1n",
      V8.map((v) => `R_in${v} ${v} vss 1meg`), lek(["avcc"]),
    ], [kern7606]),
    pinnen: opNummer(nummers).map((p) => (p.pin === "avcc" ? { ...p, nodig: true } : p)),
    uitleg: "A/D-converter van 16 bits, 8 kanalen tegelijk (gedrag, alleen serieel, klok tot 8 kHz)",
  };
};

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const OMZETTERS_CATALOGUS = [
  { id: "adc-mcp3208", herken: /^MCP3208(?!\d)/i, soort: "subckt", maak: mcp3208 },
  // Niet de AD7606B/C (andere ingang en instelbaar) en niet de -4 en -6 (minder kanalen).
  { id: "adc-ad7606", herken: /^AD7606(?![\dC-]|B(?!STZ))/i, soort: "subckt", maak: ad7606 },
];
