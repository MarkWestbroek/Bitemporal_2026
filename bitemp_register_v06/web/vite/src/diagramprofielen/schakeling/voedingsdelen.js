// @ts-check
/**
 * voedingsdelen — wat in de voedingslijn staat en tot 1.50.0 werd overgeslagen: de schakelende regelmodule
 * (RECOM R-78), de buck-regelaar als losse chip (TPS563201 en familie), de zekering en de ferrietkraal.
 * Zonder model was de rail erachter onderbroken. Eigen gedragsmodellen, uit de datasheets (RECOM R-78E-0.5,
 * rev. 9/2025, en R-78E-1.0, rev. 9/2024; Texas Instruments SLVSD90B). De getallen zijn op 25-12-2026 nagelezen.
 *
 * Een schakelende regelaar wordt **gemiddeld** gerekend: geen schakelfrequentie (580 kHz ligt ver boven wat de
 * simulatie volgt), wel de juiste uitgangsspanning en de juiste stroom uit de ingang.
 */
import { drempel, lek } from "./digitaleBouwstenen.js";

const komma = (/** @type {number} */ v) => String(v).replace(".", ",");

/**
 * Een schakelende regelmodule met drie pootjes (R-78E5.0-0.5): de uitgang houdt `volt` en zakt mee als de ingang
 * minder dan 2 V hoger staat (de module van 0,5 A vraagt 7 V voor 5 V; die van 1 A vraagt 8 V, dat verschil zit
 * er niet in). Anders dan een 7805 neemt hij vermogen op, geen stroom:
 * ingangsstroom = uitgangsstroom × Vuit / (0,9 × Vin), plus 1,5 mA in rust. Het rendement is in het echt 92 % bij
 * de laagste en 82 % bij de hoogste ingangsspanning (1 A: 93 en 85 %), en lager bij weinig last; hier vast 90 %.
 * Geen stroomgrens, rimpel of aanlooptijd.
 */
function regelmodule(/** @type {number} */ volt) {
  const naam = `SREG_${String(volt).replace(".", "V")}`;
  return {
    naam,
    tekst: [
      `* Schakelende regelmodule ${volt} V, gemiddeld gedrag (Omnium). Rendement 90 %.`,
      `.subckt ${naam} vin gnd vout`,
      `B_r r gnd V = min(${volt}, max(0, V(vin,gnd)-2))`,
      "R_r r m 0.05",
      "V_m m vout 0",
      "B_i vin gnd I = I(V_m)*V(vout,gnd)/(0.9*max(V(vin,gnd),1))",
      "R_q vin gnd 16k",
      `.ends ${naam}`,
    ].join("\n"),
    pinnen: [
      { pin: "vin", re: /^(VIN|VI|IN|\+VIN|INPUT|INGANG)$/, nodig: true },
      { pin: "gnd", re: /^(GND|COM)$/, nodig: true },
      { pin: "vout", re: /^(VOUT|VO|OUT|\+VOUT|OUTPUT|UIT|UITGANG)$/, nodig: true },
    ],
    uitleg: `schakelende regelmodule ${komma(volt)} V (gemiddeld gedrag, rendement 90 %)`,
  };
}

/**
 * Een buck-regelaar als losse chip, met de spoel, de condensatoren en de deler op het schema (TPS563201).
 * Gemiddeld: SW is de ingangsspanning maal de aan-tijd (0..1), achter 0,1 ohm (de schakelaars). Een integrator
 * (C_c, 1000 per seconde) stelt de aan-tijd bij tot VFB op 0,768 V staat; de ingang levert de spoelstroom maal de
 * aan-tijd. EN laag of een ingang onder 4 V zet hem uit. VBST doet niets.
 * Anders dan de echte chip: geen schakelrimpel, geen stroomgrens, geen pulsen overslaan bij weinig last; hij regelt
 * trager (kantelpunt rond 300 Hz), zodat de spoel en de condensator op het schema niet gaan slingeren.
 * Uit de datasheet: VFB 0,768 V (0,749 tot 0,787); EN is hoog boven 1,6 V en laag onder 0,8 V, de drempel hier
 * (1,2 V) ligt daar middenin; de chip start bij 3,8 V (hooguit 4,3 V) en stopt bij 3,4 V, hier één grens op 4 V
 * zonder hysterese. EN heeft in het echt 1,5 MΩ naar aarde; hier niet.
 */
function buck() {
  const tijd = "min(1, max(0, V(c)))";
  return {
    naam: "BUCK768",
    tekst: [
      "* Buck-regelaar met terugkoppeling op 0,768 V, gemiddeld gedrag (Omnium).",
      ".subckt BUCK768 vin en gnd vbst sw vfb",
      `B_aan aan 0 V = ${drempel("V(en,gnd)-1.2", 20)}*${drempel("V(vin,gnd)-4", 5)}`,
      "C_c c 0 1u", "R_c c 0 1G",
      "B_c 0 c I = 1m*V(aan)*(0.768-V(vfb,gnd)) - 20m*(1-V(aan))*V(c) - 20m*max(V(c)-1, 0) - 20m*min(V(c), 0)",
      `B_s s gnd V = V(vin,gnd)*${tijd}`,
      "R_s s m 0.1",
      "V_m m sw 0",
      `B_i vin gnd I = I(V_m)*${tijd}`,
      "R_q vin gnd 30k",
      ...lek(["en", "vfb", "vbst"]).map((r) => r.replace(" vss ", " gnd ")),
      ".ends BUCK768",
    ].join("\n"),
    pinnen: [
      { pin: "vin", re: /^(VIN|IN)$/, nodig: true },
      { pin: "en", re: /^(EN|ENABLE)$/, nodig: true },
      { pin: "gnd", re: /^(GND|PGND)$/, nodig: true },
      { pin: "vbst", re: /^(VBST|BST|BOOT)$/ },
      { pin: "sw", re: /^(SW|LX)$/, nodig: true },
      { pin: "vfb", re: /^(VFB|FB)$/, nodig: true },
    ],
    uitleg: "buck-regelaar, terugkoppeling op 0,768 V (gemiddeld gedrag)",
  };
}

/** Twee pootjes met een weerstand ertussen: de zekering (smelt niet) en de ferrietkraal (onder 1 MHz alleen draad). */
const doorverbinding = (/** @type {string} */ naam, /** @type {string} */ kop, /** @type {string} */ uitleg) => () => ({
  naam,
  tekst: [`* ${kop} (Omnium).`, `.subckt ${naam} a b`, "R1 a b 0.1", `.ends ${naam}`].join("\n"),
  pinnen: [{ pin: "a", nummer: "1", nodig: true }, { pin: "b", nummer: "2", nodig: true }],
  uitleg,
});

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const VOEDING_CATALOGUS = [
  // R-78E5.0-0.5, R-78B3.3-1.0, R-785.0-1.0: de spanning staat achter de letter.
  { id: "regelmodule-r78", herken: /^R-?78[A-Z]{0,3}(\d{1,2})\.(\d)(?!\d)/i, soort: "subckt", maak: (m) => regelmodule(Number(`${m[1]}.${m[2]}`)) },
  // TPS561201/208 (1 A), TPS562201/208 (2 A), TPS563201/208 (3 A): zelfde pootjes en referentie.
  { id: "buck-tps56x20x", herken: /^TPS56[123]20[18]/i, soort: "subckt", maak: buck },
  { id: "zekering", herken: /^(FUSE|POLYFUSE|ZEKERING)(?![A-Z])/i, soort: "subckt", maak: doorverbinding("ZEKERING", "Zekering: 0,1 ohm, hij smelt niet", "zekering (0,1 Ω; hij smelt niet)") },
  { id: "ferrietkraal", herken: /^(FERRIET|FERRITE)/i, soort: "subckt", maak: doorverbinding("FERRIETKRAAL", "Ferrietkraal: 0,1 ohm; hij dempt pas boven 1 MHz", "ferrietkraal (0,1 Ω; dempt pas boven 1 MHz)") },
];
