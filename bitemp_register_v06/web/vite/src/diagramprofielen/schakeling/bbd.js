// @ts-check
/**
 * bbd — de emmertjeslijn (bucket brigade device) en haar klokchip (Schakeling 1.57.0). Eigen gedragsmodellen, uit
 * de datasheets van Panasonic (MN3005, MN3007, MN3207, MN3101, MN3102).
 *
 * **De klok is een spanning, geen reeks pulsen** (keus Mark, 25-12-2026). Een emmertjeslijn loopt op een klok van
 * 10 tot 200 kHz; de simulatie rekent op 48 kHz en kan die pulsen niet volgen. Daarom staat op het kloknet (CP1,
 * CP2) een gelijkspanning die de klokfrequentie voorstelt: **1 V is 100 kHz** (0,4 V = 40 kHz), ten opzichte van
 * GND. De klokchip zet haar erop, de emmertjeslijn leest haar. Elke andere spanning op CP1 werkt ook: een bron, of
 * een opamp met een LFO erop.
 *
 * **De emmertjeslijn** vertraagt het signaal met trappen / (2 × klok): een MN3007 (1024 trappen) op 40 kHz geeft
 * 12,8 ms. Beweegt de klok, dan schuift de toonhoogte mee, zoals in een chorus. Het signaal moet op de voorspanning
 * van de chip staan: het rechte deel loopt van 0,4 tot 0,8 keer de voeding, gerekend vanaf GND (MN3007 op −15 V:
 * −6 tot −12 V; MN3207 op 5 V: 2 tot 4 V); daarbuiten wordt het afgekapt. OUT1 en OUT2 geven hetzelfde.
 *
 * **De klokchip** (MN3101, MN3102) is een echte oscillator van twee omkeerders met de weerstand en de condensator
 * op het schema: R van OX2 en C van OX3 naar het knooppunt aan OX1. Hij loopt in het model 1024 keer te traag: de
 * chip stuurt OX3 zo dat de condensator 1024 keer zo groot lijkt. Alle stromen en de spanningen op OX1 en OX2 zijn
 * echt; alleen de tijd is uitgerekt, en op OX3 staat een spanning die geen betekenis heeft (duizenden volts). Een
 * meter telt de omslagen en zet de echte frequentie, gedeeld door twee, als spanning op CP1 en CP2. Een potmeter
 * als R, of een stroom die het knooppunt in gaat, verzet de klok dus zoals in de echte schakeling.
 * De ingang heeft beschermingsdiodes naar beide voedingen; daarmee komt de frequentie uit op die van de datasheet
 * (MN3102 op 5 V, 100 kΩ en 100 pF: 30 kHz; de grafiek geeft 32 kHz). Bij een snelle klok loopt het model
 * achter: met 20 kΩ 130 kHz, waar de grafiek 160 kHz geeft. De MN3101 op −15 V komt hoger uit dan zijn datasheet:
 * 33 kHz bij 100 kΩ en 100 pF, waar de tabel 26 kHz geeft.
 *
 * **Alleen live.** ngspice kent geen vertraging die meeloopt. Daar is de emmertjeslijn een vaste vertraging op
 * 40 kHz en geeft de klokchip altijd 0,4 V. De live uitkomst is getoetst tegen een eigen berekening (bbd.test.js).
 *
 * **Anders dan de echte chips:** geen trapjes en geen spiegelfrequenties van het bemonsteren op de klok, geen ruis,
 * geen verlies bij een trage klok; de klok is afgevlakt over 3 ms. De klokfrequentie volgt een draai aan de knop
 * pas na een halve periode van de vertraagde oscillator (13 ms bij 40 kHz, 50 ms bij 10 kHz). Een eigen oscillator
 * op OX1 (aparte aansturing) werkt niet; de lijn onthoudt hooguit 65536 monsters (1,4 s, of 0,34 s bij vier keer
 * overbemonsteren).
 */
import { drempel, lek, model } from "./digitaleBouwstenen.js";
import { KLOK_TRAGER } from "./simulatie/toestandsmodel/digitaal.js";

/** Hoe scherp de omkeerder van de klokchip omslaat (per voedingsspanning): twee omkeerders achter elkaar. */
const STEIL = 400;
const TIJD = "V_t t gnd PWL(0 0 1e6 1e6)";
/** De vertraging in ngspice: de klok van de meting in de datasheets. */
const VASTE_KLOK = 40e3;

/** De kern van een emmertjeslijn voor ngspice: een vaste vertraging (T-kaart) op 40 kHz, met de begrenzing. */
const kernBbd = (/** @type {number} */ trappen) => model(`BBD${trappen}`, `Emmertjeslijn van ${trappen} trappen; in ngspice een vaste vertraging op 40 kHz`, ["in", "cp", "vd", "t", "o1", "o2", "vdd", "vss"], [
  "B_x x vss V = max(min(V(in,vss), max(0.4*V(vd,vss), 0.8*V(vd,vss))), min(0.4*V(vd,vss), 0.8*V(vd,vss)))",
  "R_s x a 1k", `T1 a vss b vss Z0=1k TD=${+(trappen / (2 * VASTE_KLOK)).toPrecision(6)}`, "R_t b vss 1k",
  "E_o u vss b vss 2", "R_o1 u o1 1k", "R_o2 u o2 1k",
  lek(["in", "cp", "vd", "t"]),
]);

/** Het aantal trappen op het laatste cijfer van het type: MN3004 … MN3009, MN3204 … MN3209. */
const TRAPPEN = { 4: 512, 5: 4096, 6: 128, 7: 1024, 8: 2048, 9: 256 };

/** @param {number} trappen */
function bbd(trappen) {
  const naam = `EMMERS${trappen}`;
  return {
    naam,
    tekst: model(naam, `Emmertjeslijn (BBD) van ${trappen} trappen, gedrag. De klok is een spanning: 1 V = 100 kHz`, ["gnd", "cp1", "in", "vgg", "vdd", "cp2", "out1", "out2"], [
      TIJD, "V_k kv gnd DC 1",
      `Xk in cp1 vdd t out1 out2 kv gnd BBD${trappen}`,
      "R_lcp2 cp2 gnd 1G", "R_lvgg vgg gnd 1G", "R_q vdd gnd 15k",
    ], [kernBbd(trappen)]),
    // Op naam: de MN3005 heeft andere nummers dan de MN3007.
    pinnen: [
      { pin: "gnd", re: /^(GND|VSS)$/, nodig: true }, { pin: "cp1", re: /^CP1$/, nodig: true }, { pin: "in", re: /^(IN|INPUT)$/, nodig: true },
      { pin: "vgg", re: /^VGG$/ }, { pin: "vdd", re: /^VDD$/, nodig: true }, { pin: "cp2", re: /^CP2$/ },
      { pin: "out1", re: /^(OUT1|O1|OUT)$/ }, { pin: "out2", re: /^(OUT2|O2)$/ },
    ],
    uitleg: `emmertjeslijn van ${trappen} trappen (alleen live vertraagt ze mee met de klok: 1 V op CP1 = 100 kHz; ngspice rekent een vaste ${String(+((trappen / (2 * VASTE_KLOK)) * 1e3).toPrecision(3)).replace(".", ",")} ms)`,
  };
}

/** De meter van de klokchip voor ngspice: altijd 0,4 V (40 kHz). */
const kernKlok = model("KLOKTELLER", "Frequentiemeter van een klokchip; in ngspice altijd 40 kHz", ["q", "t", "f", "vdd", "vss"], [
  "V_f uf vss DC 0.4", "R_f uf f 500", lek(["q", "t"]),
]);

/** MN3101 (voor de MN30xx, voeding −8 tot −16 V) en MN3102 (voor de MN32xx, 4 tot 10 V): hetzelfde model. */
function klokchip() {
  const K = KLOK_TRAGER;
  const s = "V(hi,lo)";
  return {
    naam: "BBDKLOK",
    tekst: model("BBDKLOK", `Klokchip voor een emmertjeslijn, gedrag. De oscillator loopt ${K} keer te traag; CP1 en CP2: 1 V = 100 kHz`, ["gnd", "cp1", "vdd", "cp2", "ox3", "ox2", "ox1", "vgg"], [
      ".model DBBDKLOK D(is=1e-14)",
      // De hoogste en de laagste voeding: bij de MN3101 is VDD negatief.
      "B_hi hi 0 V = max(V(gnd), V(vdd))", "B_lo lo 0 V = min(V(gnd), V(vdd))",
      TIJD, "V_k kv gnd DC 1", "V_por por gnd PULSE(1 0 50u 1u 1u 1e9 2e9)",
      // De eerste omkeerder met zijn drempel op de halve voeding; q is zijn ingang als 0 of 1, 60 us vertraagd.
      // Korter (20 us, zoals de andere geheugenknopen) is minder dan een monster van de live kern: dan valt de
      // omslag elke keer anders en wiebelt de gemeten klok enkele procenten. Met 60 us staat ze op 0,03 % vast.
      "C_q q gnd 3n",
      `B_q gnd q I = 50u*((1-V(por,gnd))*${drempel(`(V(ox1,lo)-0.5*${s})/max(${s},1)`, STEIL)}-V(q,gnd))`,
      // OX2 is het omgekeerde van de ingang, OX3 hetzelfde als de ingang.
      `B_o2 u2 lo V = ${s}*(1-V(q,gnd))`, "R_o2 u2 ox2 1k",
      // De condensator aan OX3 lijkt K keer zo groot: OX3 beweegt K-1 keer tegen de ingang in.
      `B_o3 ox3 lo V = ${K}*${s}*V(q,gnd)-${K - 1}*V(ox1,lo)`,
      "D_h ox1 hi DBBDKLOK", "D_l lo ox1 DBBDKLOK", "R_l1 ox1 lo 1G",
      "Xf q t f kv gnd KLOKTELLER",
      "E_c1 uc1 gnd f gnd 1", "R_c1 uc1 cp1 100", "E_c2 uc2 gnd f gnd 1", "R_c2 uc2 cp2 100",
      "E_g ug gnd vdd gnd 0.933333", "R_g ug vgg 1k", "R_q vdd gnd 5k",
    ], [kernKlok]),
    pinnen: [
      { pin: "gnd", re: /^(GND|VSS)$/, nodig: true }, { pin: "cp1", re: /^CP1$/ }, { pin: "vdd", re: /^VDD$/, nodig: true }, { pin: "cp2", re: /^CP2$/ },
      { pin: "ox3", re: /^OX3$/, nodig: true }, { pin: "ox2", re: /^OX2$/, nodig: true }, { pin: "ox1", re: /^OX1$/, nodig: true }, { pin: "vgg", re: /^VGG(\(?OUT\)?)?$/ },
    ],
    uitleg: "klokchip voor een emmertjeslijn (alleen live: de frequentie uit R en C op het schema, als spanning op CP1 en CP2, 1 V = 100 kHz; ngspice geeft altijd 0,4 V)",
  };
}

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const BBD_CATALOGUS = [
  // MN3004 … MN3009 (P-kanaal) en MN3204 … MN3209 (N-kanaal), ook als V3207 of BL3208. Niet de dubbele (MN3001,
  // MN3002, MN3010) en niet de MN3011 met aftakkingen.
  { id: "bbd", herken: /^(?:MN|V|BL)3[02]0([4-9])(?![0-9])/i, soort: "subckt", maak: (m) => bbd(TRAPPEN[/** @type {4|5|6|7|8|9} */ (Number(m[1]))]) },
  { id: "bbd-klok", herken: /^(?:MN|V|BL)310[12](?![0-9])/i, soort: "subckt", maak: klokchip },
];
