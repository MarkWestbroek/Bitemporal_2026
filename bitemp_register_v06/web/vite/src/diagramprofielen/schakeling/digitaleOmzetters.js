// @ts-check
/**
 * digitaleOmzetters — A/D-converters: de MCP3208 (Schakeling 1.48.0). Eigen gedragsmodel, geschreven uit het
 * gedrag in de datasheet (Microchip DS21298E, §4 en §5).
 *
 * **Twee lagen**, zoals digitaleTellers.js: de logica is het subcircuit `ADC3208`, dat ngspice uit geheugenknopen
 * rekent en de live motor als gebeurtenis (CHIPS in simulatie/toestandsmodel/digitaal.js, met analoge ingangen).
 * De schil eromheen is de uitgang die los kan.
 *
 * **Zo praat de chip.** Klok 1 is de eerste opgaande flank met CS laag en DIN hoog (de startbit); de vier flanken
 * erna lezen SGL, D2, D1 en D0. Hij bemonstert van de opgaande flank van klok 5 tot de neergaande van klok 6.
 * DOUT verandert op neergaande flanken: klok 6 de nulbit, 7 t/m 18 B11 … B0, 19 t/m 29 B1 … B11, daarna nullen.
 * CS hoog zet alles terug en DOUT los.
 *
 * **Anders dan de echte chip:** de klok gaat tot 6 kHz (geheugenknoop met τ = 20 µs), zo'n 250 metingen per
 * seconde, in plaats van 1 of 2 MHz; een kanaal belast zijn bron niet; geen ruis, offset of lineariteitsfout; CS mag bij het aanzetten al
 * laag zijn (de echte chip wacht dan tot hij eerst hoog is geweest).
 */
import { drempel, logisch, klokFasen, uitgang, trap, reeks, opNummer, lek, uitLos, model } from "./digitaleBouwstenen.js";
import { hoog, overdracht, volgende, STARTRESET } from "./digitaleTellers.js";

const CH = reeks(8).map((i) => `ch${i}`);
const IN = ["cs", "clk", "din", ...CH, "vref", "agnd"];

/** 1 als knoop n tussen a en b ligt; n is een heel getal, dus a en b liggen er een half naast. */
const tussen = (/** @type {number} */ a, /** @type {number} */ b) => `${drempel(`V(n)-${a}`, 40)}*${drempel(`${b}-V(n)`, 40)}`;
/** Kanaal `D2 D1 D0` als som; `om` keert D0 om (de andere van het paar). */
const kanaal = (/** @type {boolean} */ om) => CH.map((c, k) => `V(${c},vss)*${[2, 1, 0].map((b) => (((k >> b) & 1) !== (om && b === 0 ? 1 : 0) ? `V(d${b})` : `(1-V(d${b}))`)).join("*")}`).join("+");
/** floor(code / 2^kk) met kk = |n − 18|; de kleine toegift vangt de afronding van exp op. */
const deel = (/** @type {number} */ extra) => `floor(V(code)*exp(-0.693147180559945*(abs(V(n)-18)+${extra}))+0.0001)`;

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
    uitleg: "A/D-converter van 12 bits met 8 kanalen (gedrag, klok tot 6 kHz)",
  };
};

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const OMZETTERS_CATALOGUS = [
  { id: "adc-mcp3208", herken: /^MCP3208(?!\d)/i, soort: "subckt", maak: mcp3208 },
];
