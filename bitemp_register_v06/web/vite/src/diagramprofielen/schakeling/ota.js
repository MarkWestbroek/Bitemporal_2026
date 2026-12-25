// @ts-check
/**
 * ota — de transconductantieversterker: LM13700 en LM13600 (twee stuks met buffer) en CA3080 (één, zonder)
 * (Schakeling 1.53.0). Eigen gedragsmodel, uit de werking in de datasheets (Texas Instruments LM13700, SNOSBW2;
 * Intersil CA3080, FN475).
 *
 * **Zo werkt hij.** De uitgang is een stroom: I(uit) = I(ABC) × tanh((V+ − V−) / 2·Vt), met Vt = 25,85 mV. De
 * stuurstroom I(ABC) loopt het stuurpootje in, dat twee diodespanningen boven V− ligt. Voor kleine signalen is de
 * steilheid 19,3 × I(ABC). De LM13700 heeft per helft twee diodes van het pootje *diode bias* naar de ingangen:
 * met stroom erdoor maken ze de ingang lineair voor grotere signalen. Dat zijn in het model echte diodes, dus het
 * werkt zoals in de chip. De buffer volgt zijn ingang, 1,2 V lager (twee transistors achter elkaar).
 *
 * **Anders dan de echte chip:** de uitgang kent de voedingsspanning niet als grens (de echte komt tot ongeveer
 * 1,5 V van de voeding); geen ingangsstroom, offset, ruis of temperatuur; de buffer kan ook stroom opnemen (de
 * echte alleen leveren) en zijn ingangsstroom loopt niet mee met I(ABC).
 */
import { opNummer } from "./digitaleBouwstenen.js";

const DIODE = ".model DOTA D(Is=1e-14 N=1 Rs=10)";

/** Eén versterker. `d`: het pootje diode bias (alleen de LM13700). */
const versterker = (/** @type {string} */ n, /** @type {boolean} */ metDiodes) => [
  // Het stuurpootje: twee diodespanningen boven V-; de stroom erdoor is I(ABC).
  `D_a${n} abc${n} a${n} DOTA`, `V_a${n} a${n} b${n} 0`, `V_b${n} b${n} vm 0.6`,
  `B_o${n} vm out${n} I = max(I(V_a${n}), 0)*tanh(V(inp${n},inn${n})/0.0517)`,
  `R_op${n} out${n} vp 20Meg`, `R_om${n} out${n} vm 20Meg`,
  `R_ip${n} inp${n} vm 1G`, `R_in${n} inn${n} vm 1G`,
  ...(metDiodes ? [`D_p${n} d${n} inp${n} DOTA`, `D_n${n} d${n} inn${n} DOTA`, `R_d${n} d${n} vm 1G`] : []),
];
const buffer = (/** @type {string} */ n) => [`B_b${n} ub${n} vm V = V(bi${n},vm)-1.2`, `R_b${n} ub${n} bo${n} 10`, `R_bi${n} bi${n} vm 1G`];

/** LM13700 en LM13600 in DIP-16 of SO-16. */
function lm13700() {
  const nummers = { abc1: 1, d1: 2, inp1: 3, inn1: 4, out1: 5, vm: 6, bi1: 7, bo1: 8, bo2: 9, bi2: 10, vp: 11, out2: 12, inn2: 13, inp2: 14, d2: 15, abc2: 16 };
  return {
    naam: "OTA13700",
    tekst: [
      "* LM13700: twee transconductantieversterkers met lineariserende diodes en buffer, gedrag (Omnium).", DIODE,
      `.subckt OTA13700 ${Object.keys(nummers).join(" ")}`,
      ...versterker("1", true), ...buffer("1"), ...versterker("2", true), ...buffer("2"),
      // Voedingsstroom: ruwweg twee keer de stuurstromen, plus een lek zodat de voeding een weg heeft.
      "B_q vp vm I = 2*(max(I(V_a1), 0)+max(I(V_a2), 0))", "R_q vp vm 100k",
      ".ends OTA13700",
    ].join("\n"),
    pinnen: opNummer(nummers).map((p) => ({ ...p, ...(/^(vp|vm)$/.test(p.pin) ? { nodig: true } : {}) })),
    uitleg: "twee transconductantieversterkers met buffer (gedrag: stroom uit = stuurstroom × tanh)",
  };
}

/** CA3080 in DIP-8 of TO-5 (acht pootjes). */
function ca3080() {
  const nummers = { inn1: 2, inp1: 3, vm: 4, abc1: 5, out1: 6, vp: 7 };
  return {
    naam: "OTA3080",
    tekst: [
      "* CA3080: transconductantieversterker, gedrag (Omnium).", DIODE,
      `.subckt OTA3080 ${Object.keys(nummers).join(" ")}`,
      ...versterker("1", false),
      "B_q vp vm I = 2*max(I(V_a1), 0)", "R_q vp vm 100k",
      ".ends OTA3080",
    ].join("\n"),
    pinnen: opNummer(nummers).map((p) => ({ ...p, ...(/^(vp|vm)$/.test(p.pin) ? { nodig: true } : {}) })),
    uitleg: "transconductantieversterker (gedrag: stroom uit = stuurstroom × tanh)",
  };
}

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const OTA_CATALOGUS = [
  // Ook de NE5517 en de AU5517: dezelfde chip onder een andere naam.
  { id: "ota-lm13700", herken: /^(LM13[67]00|NE5517|AU5517|NJM13[67]00)(?!\d)/i, soort: "subckt", maak: lm13700 },
  // Niet de CA3280 (twee stuks, andere pootjes) en niet de CA3094 (met eindtrap).
  { id: "ota-ca3080", herken: /^(CA|LM)3080(?!\d)/i, soort: "subckt", maak: ca3080 },
];
