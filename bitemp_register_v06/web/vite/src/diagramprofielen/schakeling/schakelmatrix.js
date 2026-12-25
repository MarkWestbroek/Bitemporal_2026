// @ts-check
/**
 * schakelmatrix — de MT8816: 8 × 16 analoge kruispunten met een geheugen van 128 bits (Schakeling 1.50.0).
 * Eigen gedragsmodel, geschreven uit de datasheet (Mitel MT8816, issue 2, november 1988).
 *
 * **Twee lagen**, zoals digitaleTellers.js. De logica is het subcircuit `SW8816`: 128 doorzichtige grendels die
 * ngspice uit geheugenknopen rekent en de live motor als gebeurtenis (CHIPS in simulatie/toestandsmodel/digitaal.js).
 * De schil eromheen zet de pootjes om naar 0 en 1 en bevat de 128 schakelaars: een geleiding die met de grendel
 * meeloopt, dezelfde vorm als de 4051 (dicht is echt nul; dat slaat de live motor over).
 *
 * **Zo werkt hij.** Het adres (AX0..AX3, AY0..AY2) kiest één kruispunt. Zolang CS en STROBE allebei hoog zijn volgt
 * dat kruispunt DATA; op de neergaande flank van STROBE blijft de stand staan. RESET hoog zet alles uit, ook zonder
 * CS. De X-adressen lopen niet op volgorde (tabel 1 van de datasheet): 6 en 7 zijn X12 en X13, 8 t/m 13 zijn X6 t/m X11.
 *
 * **Anders dan de echte chip:** een kruispunt is altijd 45 ohm (typisch bij 12 V tussen VDD en VEE; de echte loopt
 * op tot 120 ohm bij 5 V); geen begrenzing tussen VEE en VDD, geen overspraak, lek of capaciteit; schakelen duurt
 * 20 µs in plaats van 100 ns. De drempel van de ingangen is 0,9 V + een tiende van VDD − VSS (1,4 V bij 5 V,
 * 2,1 V bij 12 V). VEE doet in het model niets.
 */
import { drempel, vergrendel, reeks, opNummer, lek, model } from "./digitaleBouwstenen.js";
import { STARTRESET, hoog } from "./digitaleTellers.js";

/** Welke X bij een adres hoort (AX3..AX0 als getal): niet op volgorde. */
export const X_BIJ_ADRES = [0, 1, 2, 3, 4, 5, 12, 13, 6, 7, 8, 9, 10, 11, 14, 15];

const AX = reeks(4).map((i) => `ax${i}`), AY = reeks(3).map((i) => `ay${i}`);
const LEES = [...AX, ...AY, "data", "strobe", "cs", "reset"];
/** De grendel van kruispunt X x – Y y. */
const grendel = (/** @type {number} */ x, /** @type {number} */ y) => `l${x}_${y}`;
export const GRENDELS = reeks(8).flatMap((y) => reeks(16).map((x) => grendel(x, y)));

/** 1 als de bits van `knopen` samen het getal n zijn. */
const adres = (/** @type {string[]} */ knopen, /** @type {number} */ n) => knopen.map((k, b) => ((n >> b) & 1 ? `V(i${k})` : `(1-V(i${k}))`)).join("*");

const kern = model("SW8816", "Logica van de MT8816: 128 doorzichtige grendels, gedrag", [...LEES, ...GRENDELS, "vdd", "vss"], [
  LEES.map((p) => `B_i${p} i${p} 0 V = ${drempel(`V(${p},vss)-V(vdd,vss)/2`, 20)}`), STARTRESET,
  "B_r r 0 V = 1-(1-V(ireset))*(1-V(por))", "B_w w 0 V = V(istrobe)*V(ics)*(1-V(r))",
  reeks(16).map((a) => `B_x${X_BIJ_ADRES[a]} x${X_BIJ_ADRES[a]} 0 V = V(w)*${adres(AX, a)}`),
  reeks(8).map((y) => `B_y${y} y${y} 0 V = ${adres(AY, y)}`),
  reeks(8).flatMap((y) => reeks(16).flatMap((x) => {
    const m = `m${x}_${y}`, l = grendel(x, y);
    return [
      `C_${m} ${m} 0 1n`,
      `B_${m} 0 ${m} I = 50u*(V(x${x})*V(y${y})*(V(idata)-V(${m})) - V(r)*V(${m})) + ${vergrendel(m)}`,
      `B_${l} u${l} vss V = V(vdd,vss)*${hoog(m)}`, `R_${l} u${l} ${l} 500`,
    ];
  })),
  lek([...LEES, "vdd"]),
]);

/** MT8816 in DIP-40 (de PLCC-44 heeft andere nummers en wordt op naam gevonden). */
function mt8816() {
  const nummers = {
    ...Object.fromEntries([[0, 33], [1, 32], [2, 31], [3, 30], [4, 29], [5, 28], [6, 8], [7, 9], [8, 10], [9, 11], [10, 12], [11, 13], [12, 27], [13, 26], [14, 6], [15, 7]].map(([x, nr]) => [`x${x}`, nr])),
    ...Object.fromEntries([35, 37, 39, 1, 21, 19, 17, 15].map((nr, y) => [`y${y}`, nr])),
    ax0: 5, ax1: 22, ax2: 23, ax3: 4, ay0: 24, ay1: 25, ay2: 2, data: 38, strobe: 18, cs: 36, reset: 3, vdd: 40, vss: 16, vee: 20,
  };
  const naamVan = (/** @type {string} */ pin) => new RegExp(`^${pin.toUpperCase()}$`);
  return {
    naam: "MT8816",
    tekst: model("MT8816", "Schakelmatrix 8 x 16 met geheugen, gedrag. Kruispunt 45 ohm", Object.keys(nummers), [
      // De logica rekent tussen 0 en 1 volt: zo is een grendel meteen de geleiding van zijn schakelaar.
      "V_een een 0 DC 1",
      LEES.map((p) => `B_n${p} n${p} 0 V = ${drempel(`V(${p},vss)-0.9-0.1*V(vdd,vss)`, 20)}`),
      `Xk ${LEES.map((p) => `n${p}`).join(" ")} ${GRENDELS.map((g) => `k${g}`).join(" ")} een 0 SW8816`,
      reeks(8).flatMap((y) => reeks(16).map((x) => `B_s${x}_${y} x${x} y${y} I = V(x${x},y${y})*V(k${grendel(x, y)})/45`)),
      lek([...LEES, "vdd", "vee", ...reeks(16).map((x) => `x${x}`), ...reeks(8).map((y) => `y${y}`)]),
    ], [kern]),
    // Op naam, zodat ook de PLCC-44 past; het nummer telt als de naam ontbreekt.
    pinnen: opNummer(nummers).map((p) => ({ pin: p.pin, re: naamVan(p.pin), ...(/^(vdd|vss)$/.test(p.pin) ? { nodig: true } : {}) })),
    uitleg: "schakelmatrix 8 × 16 met geheugen (gedrag, kruispunt 45 Ω)",
  };
}

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const MATRIX_CATALOGUS = [
  // Niet de MT8812 (8 × 12), MT8814 (8 × 12 met andere pootjes) of MT8809 (8 × 8).
  { id: "matrix-mt8816", herken: /^(MT|CD22M|ZL)?8816(?!\d)/i, soort: "subckt", maak: mt8816 },
];
