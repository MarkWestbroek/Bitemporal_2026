// @ts-check
/**
 * relais — een relais met één of twee wisselcontacten (Schakeling 1.51.0). Eigen gedragsmodel; de getallen van de
 * spoel zijn die van een gangbaar signaalrelais (Kemet EE2, Panasonic TQ2: 140 mW).
 *
 * **Twee lagen**, zoals schakelmatrix.js. De kern `RELAIS` onthoudt of het anker is aangetrokken: ngspice rekent hem
 * uit een geheugenknoop, de live motor als gebeurtenis (CHIPS in simulatie/toestandsmodel/digitaal.js, met de
 * spoelstroom als analoge ingang). De schil is de spoel (weerstand en zelfinductie) en de contacten: een geleiding
 * die met het anker meeloopt, dezelfde vorm als de 4051 (open is echt nul).
 *
 * **Zo werkt hij.** Het anker trekt aan boven 65 % van de nominale spoelstroom en valt af onder 25 %; daartussen
 * blijft het staan. De richting van de stroom maakt niet uit. Het anker volgt de stroom met 2 ms vertraging.
 * In rust ligt COM aan NC, aangetrokken aan NO; een contact is 0,1 ohm.
 *
 * **Anders dan een echt relais:** geen dender, de contacten wisselen op hetzelfde moment (geen onderbreking
 * ertussen), geen grens aan stroom of spanning over een contact, en geen bistabiel (latching) relais. De
 * zelfinductie is geschat: spoelweerstand × 0,2 ms.
 */
import { drempel, vergrendel, model } from "./digitaleBouwstenen.js";
import { STARTRESET, hoog } from "./digitaleTellers.js";

const kern = model("RELAIS", "Het anker van een relais: aan boven 65 %, af onder 25 % van de nominale stroom", ["sp", "aan", "vdd", "vss"], [
  STARTRESET, "C_q q 0 1n",
  // In het kwadraat: de richting van de stroom maakt niet uit (0,65 en 0,25 in het kwadraat).
  "B_s2 s2 0 V = V(sp,vss)*V(sp,vss)",
  `B_q 0 q I = 50u*(${drempel("V(s2)-0.4225", 60)}*(1-V(q)) - (${drempel("0.0625-V(s2)", 60)}+V(por))*V(q)) + ${vergrendel("q")}`,
  `B_aan uaan vss V = V(vdd,vss)*${hoog("q")}`, "R_aan uaan aan 500", "R_lsp sp vss 1G",
]);

/** De nominale spoelspanning uit de typenaam (`EE2-12NU`, `TQ2SA-5V`, `G5V-2 DC24`), anders 12 V. */
export function spoelspanning(/** @type {string} */ waarde) {
  const m = /(?:^|[-_ /]|DC)(3|4\.5|5|6|9|12|24|48)(?:V(?:DC)?|NU|N[A-Z]?)?(?![\d.])/i.exec(String(waarde || "").replace(/^[A-Z]+\d+[A-Z]*(?=-)/i, ""));
  return m ? Number(m[1]) : 12;
}

/**
 * Het model van een relais met twee wisselcontacten; een relais met één contact gebruikt alleen het eerste.
 * @param {string} waarde - de typenaam of de waarde op het schema
 */
export function relaisModel(waarde) {
  const volt = spoelspanning(waarde);
  const ohm = Math.round((volt * volt) / 0.14);
  const naam = `RELAIS_${String(volt).replace(".", "V")}`;
  const contact = (/** @type {number} */ n) => [
    `B_no${n} com${n} no${n} I = V(com${n},no${n})*V(k)/0.1`,
    `B_nc${n} com${n} nc${n} I = V(com${n},nc${n})*(1-V(k))/0.1`,
  ];
  return {
    naam,
    tekst: model(naam, `Relais ${volt} V, spoel ${ohm} ohm, twee wisselcontacten, gedrag`, ["cp", "cm", "com1", "nc1", "no1", "com2", "nc2", "no2"], [
      "V_een een 0 DC 1",
      `R_sp cp x ${ohm}`, "V_i x y 0", `L_sp y cm ${+(ohm * 2e-4).toPrecision(3)}`,
      // De stroom als deel van de nominale, en het anker dat 2 ms achterloopt.
      `B_sp sp0 0 V = I(V_i)*${+(ohm / volt).toPrecision(6)}`, "R_t sp0 sp 1k", "C_t sp 0 2u",
      "Xk sp k een 0 RELAIS", contact(1), contact(2),
      // Een relais heeft geen aarde: de isolatie (1 gigaohm) houdt een contact dat nergens aan hangt op zijn plaats.
      ["com1", "nc1", "no1", "com2", "nc2", "no2"].map((c) => `R_l${c} ${c} 0 1G`),
    ], [kern]),
    pinnen: [
      { pin: "cp", re: /^(COIL\+|COIL1|COILA|A1|SPOEL\+|SPOEL1|\+)$/, nodig: true },
      { pin: "cm", re: /^(COIL-|COIL2|COILB|A2|SPOEL-|SPOEL2|-)$/, nodig: true },
      { pin: "com1", re: /^(COM1|COM|C1|11)$/ }, { pin: "nc1", re: /^(NC1|NC|12)$/ }, { pin: "no1", re: /^(NO1|NO|14)$/ },
      { pin: "com2", re: /^(COM2|C2|21)$/ }, { pin: "nc2", re: /^(NC2|22)$/ }, { pin: "no2", re: /^(NO2|24)$/ },
    ],
    uitleg: `relais ${String(volt).replace(".", ",")} V, spoel ${ohm} Ω (gedrag: aan boven 65 %, af onder 25 %)`,
  };
}

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const RELAIS_CATALOGUS = [
  // Op naam (een relais dat in de bibliotheek als gewoon onderdeel staat); het soort `relais` gaat via chipmodelVoor.
  { id: "relais", herken: /^(RELAY|RELAIS)(?![A-Z])|^(EE2|EC2|TQ2|G5V|G6K|G6S)(?![A-Z0-9]*L)[A-Z]*-/i, soort: "subckt", maak: (m) => relaisModel(m.input) },
];
