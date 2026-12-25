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
 *
 * **De kiezer (1.65.0, besluit Mark 26-12).** Het maken van de live kern groeit met de derde macht van het aantal
 * kruispunten, dus een kaart met acht chips start zo niet. Een matrix die alleen routeert (een bron naar meer
 * bestemmingen mag, twee bronnen naar een bestemming niet) kan met `MT8816 kiezer` als waarde: elke uitgang volgt de
 * ene ingang die erop geschakeld staat, achter 45 ohm. Standaard gaat het signaal van Y naar X, zoals op de
 * matrixkaart van MusicBrain; `MT8816 kiezer X>Y` draait het om. De besturing is dezelfde.
 *
 * Wat de kiezer niet weergeeft (live):
 *  - de bron voelt zijn bestemmingen niet: het niveauverlies in de serieweerstand van de bron ontbreekt;
 *  - elke doorgang duurt een monster (21 us op 48 kHz), ook in een terugkoppeling door de matrix;
 *  - twee bronnen op een bestemming mengen niet: die uitgang wordt 0 V en `dubbeleBronnen` noemt hem;
 *  - een uitgang zonder bron is 0 V achter 45 ohm, waar de echte zweeft. Twee chips mogen dus geen uitgang delen.
 * **Alleen live.** ngspice rekent bij de kiezer het exacte model: daar mengen twee bronnen wel, en werkt de chip in
 * twee richtingen.
 */
import { drempel, vergrendel, reeks, opNummer, lek, model } from "./digitaleBouwstenen.js";
import { STARTRESET, hoog } from "./digitaleTellers.js";
import { CHIPS } from "./simulatie/toestandsmodel/digitaal.js";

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

/** De nummers van de DIP-40 (de PLCC-44 heeft andere en wordt op naam gevonden). */
const NUMMERS = {
  ...Object.fromEntries([[0, 33], [1, 32], [2, 31], [3, 30], [4, 29], [5, 28], [6, 8], [7, 9], [8, 10], [9, 11], [10, 12], [11, 13], [12, 27], [13, 26], [14, 6], [15, 7]].map(([x, nr]) => [`x${x}`, nr])),
  ...Object.fromEntries([35, 37, 39, 1, 21, 19, 17, 15].map((nr, y) => [`y${y}`, nr])),
  ax0: 5, ax1: 22, ax2: 23, ax3: 4, ay0: 24, ay1: 25, ay2: 2, data: 38, strobe: 18, cs: 36, reset: 3, vdd: 40, vss: 16, vee: 20,
};
/** De pinnen van het model bij de pootjes: op naam, zodat ook de PLCC-44 past; het nummer telt als de naam ontbreekt. */
const pinnen = () => opNummer(NUMMERS).map((p) => ({ pin: p.pin, re: new RegExp(`^${p.pin.toUpperCase()}$`), ...(/^(vdd|vss)$/.test(p.pin) ? { nodig: true } : {}) }));

/** De regels van het exacte model: de besturing naar 0 en 1, de grendels en de 128 geleidingen. */
const EXACT = [
  // De logica rekent tussen 0 en 1 volt: zo is een grendel meteen de geleiding van zijn schakelaar.
  "V_een een 0 DC 1",
  LEES.map((p) => `B_n${p} n${p} 0 V = ${drempel(`V(${p},vss)-0.9-0.1*V(vdd,vss)`, 20)}`),
  `Xk ${LEES.map((p) => `n${p}`).join(" ")} ${GRENDELS.map((g) => `k${g}`).join(" ")} een 0 SW8816`,
  reeks(8).flatMap((y) => reeks(16).map((x) => `B_s${x}_${y} x${x} y${y} I = V(x${x},y${y})*V(k${grendel(x, y)})/45`)),
];
const LEKKEN = lek([...LEES, "vdd", "vee", ...reeks(16).map((x) => `x${x}`), ...reeks(8).map((y) => `y${y}`)]);

function mt8816() {
  return {
    naam: "MT8816",
    tekst: model("MT8816", "Schakelmatrix 8 x 16 met geheugen, gedrag. Kruispunt 45 ohm", Object.keys(NUMMERS), [EXACT, LEKKEN], [kern]),
    pinnen: pinnen(),
    uitleg: "schakelmatrix 8 × 16 met geheugen (gedrag, kruispunt 45 Ω)",
  };
}

/** De MT8816 als kiezer: `KIES8816YX` is live een chip (digitaal.js) en in ngspice het exacte model. */
function kiezer(/** @type {boolean} */ yNaarX) {
  const kies = yNaarX ? "KIES8816YX" : "KIES8816XY", naam = yNaarX ? "MT8816KYX" : "MT8816KXY";
  const poorten = [...CHIPS[kies].lees, ...CHIPS[kies].uit];
  // In het subcircuit van de kiezer heten de voedingen vp en vn (vdd en vss zijn daar 1 V en aarde: de chip leest volt).
  const binnen = EXACT.flat().map((r) => r.replace(/\bvdd\b/g, "vp").replace(/\bvss\b/g, "vn"));
  const buiten = (/** @type {string} */ p) => ({ vp: "vdd", vn: "vss" })[p] || p;
  return {
    naam,
    tekst: model(naam, `Schakelmatrix 8 x 16 als kiezer (${yNaarX ? "Y in, X uit" : "X in, Y uit"}), gedrag. Live een bron per uitgang`, Object.keys(NUMMERS), [
      "V_kv kv 0 DC 1", `Xq ${poorten.map(buiten).join(" ")} kv 0 ${kies}`, "R_lvee vee vss 1G",
    ], [kern, model(kies, "De MT8816 als kiezer; in ngspice het exacte model", [...poorten, "vdd", "vss"], [binnen, lek(poorten.filter((p) => p !== "vn"))])]),
    pinnen: pinnen(),
    uitleg: `schakelmatrix 8 × 16 als kiezer, ${yNaarX ? "Y in en X uit" : "X in en Y uit"} (live: één bron per uitgang, geen belasting van de bron; ngspice rekent het exacte model)`,
  };
}

/**
 * De uitgangen van kiezers waar nu meer dan een bron op staat: die geven 0 V, want de kiezer mengt niet.
 * @param {{digitaal?: Record<string, number[]>}} toestand  van de live kern (`toestand()`)
 * @param {string} netlijst  de netlijst waar de kern uit komt
 * @returns {{naam: string, uitgang: string, bronnen: string[]}[]}  naam: de aanroep in de netlijst (XU1)
 */
export function dubbeleBronnen(toestand, netlijst) {
  return [...netlijst.matchAll(/^(X\S+) .*\bMT8816K(YX|XY)\s*$/gm)].flatMap(([, naam, kant]) => {
    const s = toestand.digitaal?.[`Xq.${naam}`], { lees, uit } = CHIPS[`KIES8816${kant}`];
    if (!s) return [];
    return uit.flatMap((u, k) => (s[uit.length + k] !== -2 ? [] : [{
      naam, uitgang: u.toUpperCase(), bronnen: lees.slice(13).filter((_, b) => (s[k] >> b) & 1).map((p) => p.toUpperCase()),
    }]));
  });
}

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const MATRIX_CATALOGUS = [
  { id: "matrix-mt8816-kiezer", herken: /^(?:MT|CD22M|ZL)?8816(?!\d).*\bkiezer\b(.*)$/i, soort: "subckt", maak: (m) => kiezer(!/X\s*(>|->|naar)\s*Y/i.test(m[1])) },
  // Niet de MT8812 (8 × 12), MT8814 (8 × 12 met andere pootjes) of MT8809 (8 × 8).
  { id: "matrix-mt8816", herken: /^(MT|CD22M|ZL)?8816(?!\d)/i, soort: "subckt", maak: mt8816 },
];
