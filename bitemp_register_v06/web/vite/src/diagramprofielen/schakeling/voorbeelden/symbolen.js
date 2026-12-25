// @ts-check
/**
 * voorbeelden/symbolen — een kleine bibliotheek van schemasymbolen voor schakelingen die we zelf
 * tekenen (geen import). Eén stijl: de strakke Europese (weerstand als rechthoekje). Een tweede
 * stijl (Amerikaans met zigzag, of met de hand getekend) is later een tweede bibliotheek.
 *
 * Maat: rastereenheden (1 = 10 px = 1,27 mm), y omlaag, oorsprong in het midden van het symbool.
 * Elk symbool: het elementtype, de tekening (dezelfde primitieven als de KiCad-lezer geeft:
 * lijn, rechthoek, cirkel, boog) en de pootjes: `[naam, nummer, x, y, dx, dy, lengte]` met
 * (x, y) het aansluitpunt en (dx, dy) de richting naar het symbool toe.
 */

const lijn = (...punten) => ({ soort: "lijn", punten, vul: "geen" });
const vlak = (vul, ...punten) => ({ soort: "lijn", punten, vul });
const doos = (x0, y0, x1, y1, vul = "vlak") => ({ soort: "rechthoek", a: [x0, y0], b: [x1, y1], vul });
const cirkel = (x, y, r, vul = "geen") => ({ soort: "cirkel", m: [x, y], r, vul });
const boog = (a, m, b) => ({ soort: "boog", a, m, b, vul: "geen" });

/** Een onderbroken lijn (rooster van een buis) van x0 naar x1 op hoogte y, in `n` streepjes. */
function streepjes(x0, x1, y, n = 3) {
  const stap = (x1 - x0) / (2 * n - 1);
  return Array.from({ length: n }, (_, i) => lijn([x0 + 2 * i * stap, y], [x0 + (2 * i + 1) * stap, y]));
}

/** Een wikkeling: `n` boogjes van (x, y0) omlaag, bol naar `kant` (−1 links, 1 rechts). */
function wikkeling(x, y0, n, kant) {
  return Array.from({ length: n }, (_, i) => boog([x, y0 + i], [x + 0.5 * kant, y0 + i + 0.5], [x, y0 + i + 1]));
}

const PLUSJE = (x, y) => [lijn([x - 0.3, y], [x + 0.3, y]), lijn([x, y - 0.3], [x, y + 0.3])];

/** Bipolaire transistor; `pnp` keert de pijl om. */
function transistor(pnp) {
  return {
    type: "transistor",
    vormen: [
      cirkel(0.4, 0, 1.7, "vlak"),
      lijn([-0.5, -1], [-0.5, 1]),
      lijn([-0.5, -0.4], [1, -1.4]),
      lijn([-0.5, 0.4], [1, 1.4]),
      // De pijl op de emitter: van de basis af (npn) of ernaartoe (pnp).
      pnp ? vlak("rand", [-0.5, 0.4], [0.15, 0.45], [-0.15, 1.0]) : vlak("rand", [1, 1.4], [0.35, 1.35], [0.65, 0.8]),
    ],
    pennen: [
      ["B", "1", -3, 0, 1, 0, 2.5],
      ["C", "2", 1, -3, 0, 1, 1.6],
      ["E", "3", 1, 3, 0, -1, 1.6],
    ],
  };
}

/** De symbolen, op naam. */
export const SYMBOLEN = {
  weerstand: {
    type: "weerstand",
    uitwisselbaar: true,
    vormen: [doos(-1.5, -0.6, 1.5, 0.6)],
    pennen: [["1", "1", -3, 0, 1, 0, 1.5], ["2", "2", 3, 0, -1, 0, 1.5]],
  },
  potmeter: {
    type: "potmeter",
    vormen: [doos(-1.5, -0.6, 1.5, 0.6), vlak("rand", [0, -0.6], [-0.4, -1.3], [0.4, -1.3])],
    pennen: [["1", "1", -3, 0, 1, 0, 1.5], ["2", "2", 3, 0, -1, 0, 1.5], ["loper", "3", 0, -3, 0, 1, 1.7]],
  },
  // Twee potmeters op één as, de helften naast elkaar zoals R_Potentiometer_Dual van KiCad (zelfde
  // nummers: 1-2-3 helft A met de loper op 2, 4-5-6 helft B met de loper op 5); de stippellijn
  // tussen de lopers is de gedeelde as.
  dubbelepotmeter: {
    type: "dubbelepotmeter",
    vormen: [
      doos(-6.5, -0.6, -3.5, 0.6),
      doos(3.5, -0.6, 6.5, 0.6),
      vlak("rand", [-5, -0.6], [-5.4, -1.3], [-4.6, -1.3]),
      vlak("rand", [5, -0.6], [4.6, -1.3], [5.4, -1.3]),
      ...streepjes(-4.4, 4.4, -2, 4),
    ],
    pennen: [
      ["A1", "1", -8, 0, 1, 0, 1.5], ["A-loper", "2", -5, -3, 0, 1, 1.7], ["A2", "3", -2, 0, -1, 0, 1.5],
      ["B1", "4", 2, 0, 1, 0, 1.5], ["B-loper", "5", 5, -3, 0, 1, 1.7], ["B2", "6", 8, 0, -1, 0, 1.5],
    ],
  },
  condensator: {
    type: "condensator",
    uitwisselbaar: true,
    vormen: [lijn([-0.3, -1], [-0.3, 1]), lijn([0.3, -1], [0.3, 1])],
    pennen: [["1", "1", -2, 0, 1, 0, 1.7], ["2", "2", 2, 0, -1, 0, 1.7]],
  },
  elco: {
    type: "condensator",
    vormen: [doos(-0.5, -1, -0.2, 1, "geen"), doos(0.2, -1, 0.5, 1, "rand"), ...PLUSJE(-1.1, -0.8)],
    pennen: [["+", "1", -2, 0, 1, 0, 1.5], ["-", "2", 2, 0, -1, 0, 1.5]],
  },
  spoel: {
    type: "spoel",
    uitwisselbaar: true,
    vormen: [0, 1, 2, 3].map((i) => boog([-2 + i, 0], [-1.5 + i, -0.5], [-1 + i, 0])),
    pennen: [["1", "1", -3, 0, 1, 0, 1], ["2", "2", 3, 0, -1, 0, 1]],
  },
  diode: {
    type: "diode",
    vormen: [vlak("rand", [-0.8, -0.8], [-0.8, 0.8], [0.8, 0]), lijn([0.8, -0.8], [0.8, 0.8])],
    pennen: [["A", "1", -2, 0, 1, 0, 1.2], ["K", "2", 2, 0, -1, 0, 1.2]],
  },
  zener: {
    type: "diode",
    vormen: [vlak("rand", [-0.8, -0.8], [-0.8, 0.8], [0.8, 0]), lijn([1.2, -0.8], [0.8, -0.8], [0.8, 0.8], [0.4, 0.8])],
    pennen: [["A", "1", -2, 0, 1, 0, 1.2], ["K", "2", 2, 0, -1, 0, 1.2]],
  },
  led: {
    type: "led",
    vormen: [
      vlak("rand", [-0.8, -0.8], [-0.8, 0.8], [0.8, 0]),
      lijn([0.8, -0.8], [0.8, 0.8]),
      lijn([0, -1.1], [0.7, -1.8]),
      lijn([0.3, -1.8], [0.7, -1.8], [0.7, -1.4]),
      lijn([0.8, -1.1], [1.5, -1.8]),
      lijn([1.1, -1.8], [1.5, -1.8], [1.5, -1.4]),
    ],
    pennen: [["A", "1", -2, 0, 1, 0, 1.2], ["K", "2", 2, 0, -1, 0, 1.2]],
  },
  // N-kanaal-JFET: het kanaal als dikke streep, drain boven, source onder, de gate met een pijl
  // naar binnen. De pootjes heten D, G en S (zo vindt de vertaler ze bij een NJFET-definitie).
  njfet: {
    type: "transistor",
    vormen: [
      cirkel(0.4, 0, 1.7, "vlak"),
      lijn([0.3, -1.1], [0.3, 1.1]),
      lijn([0.3, -0.8], [1, -0.8]),
      lijn([1, -0.8], [1, -1.6]),
      lijn([0.3, 0.8], [1, 0.8]),
      lijn([1, 0.8], [1, 1.6]),
      lijn([-1.3, 0.8], [0.3, 0.8]),
      vlak("rand", [0.3, 0.8], [-0.3, 0.5], [-0.3, 1.1]),
    ],
    pennen: [
      ["G", "2", -3, 0.8, 1, 0, 1.7],
      ["D", "1", 1, -3, 0, 1, 1.4],
      ["S", "3", 1, 3, 0, -1, 1.4],
    ],
  },
  npn: transistor(false),
  pnp: transistor(true),
  opamp: {
    type: "opamp",
    vormen: [vlak("vlak", [-2, -3], [-2, 3], [3, 0]), lijn([-1.6, -2], [-0.8, -2]), lijn([-1.6, 2], [-0.8, 2]), lijn([-1.2, 1.6], [-1.2, 2.4])],
    pennen: [["−", "2", -4, -2, 1, 0, 2], ["+", "3", -4, 2, 1, 0, 2], ["uit", "1", 5, 0, -1, 0, 2]],
  },
  regelaar: {
    type: "regelaar",
    toonNamen: true,
    vormen: [doos(-3, -2, 3, 2)],
    pennen: [["IN", "1", -5, 0, 1, 0, 2], ["UIT", "3", 5, 0, -1, 0, 2], ["GND", "2", 0, 4, 0, -1, 2]],
  },
  schakelaar: {
    type: "schakelaar",
    vormen: [cirkel(-1, 0, 0.2, "rand"), cirkel(1, 0, 0.2, "rand"), lijn([-1, 0], [0.9, -0.9])],
    pennen: [["1", "1", -3, 0, 1, 0, 2], ["2", "2", 3, 0, -1, 0, 2]],
  },
  kristal: {
    type: "kristal",
    uitwisselbaar: true,
    vormen: [doos(-0.4, -1, 0.4, 1), lijn([-0.9, -0.8], [-0.9, 0.8]), lijn([0.9, -0.8], [0.9, 0.8])],
    pennen: [["1", "1", -3, 0, 1, 0, 2.1], ["2", "2", 3, 0, -1, 0, 2.1]],
  },
  zekering: {
    type: "zekering",
    uitwisselbaar: true,
    vormen: [doos(-1.5, -0.5, 1.5, 0.5), lijn([-1.5, 0], [1.5, 0])],
    pennen: [["1", "1", -3, 0, 1, 0, 1.5], ["2", "2", 3, 0, -1, 0, 1.5]],
  },
  /** Aansluitpunt: waar het schema naar buiten gaat (ingang, uitgang). */
  aansluiting: {
    type: "stekker",
    vormen: [cirkel(0, 0, 0.45, "vlak")],
    pennen: [["1", "1", 2, 0, -1, 0, 1.55]],
  },
  batterij: {
    type: "onderdeel",
    vormen: [lijn([-1.2, -0.3], [1.2, -0.3]), doos(-0.6, 0.2, 0.6, 0.45, "rand"), ...PLUSJE(-1.2, -1.1)],
    pennen: [["+", "1", 0, -2, 0, 1, 1.7], ["-", "2", 0, 2, 0, -1, 1.55]],
  },
  /** Wisselspanningsbron (het lichtnet): L boven, N onder, aansluitingen rechts. */
  wisselbron: {
    type: "onderdeel",
    vormen: [cirkel(-1, 0, 1.5, "vlak"), lijn([-1, -2], [-1, -1.5]), lijn([-1, 2], [-1, 1.5]), lijn([-1.8, 0], [-1.6, -0.45], [-1.4, -0.45], [-1, 0], [-0.6, 0.45], [-0.4, 0.45], [-0.2, 0])],
    pennen: [["L", "1", 2, -2, -1, 0, 3], ["N", "2", 2, 2, -1, 0, 3]],
  },
  luidspreker: {
    type: "onderdeel",
    vormen: [doos(-0.6, -1, 0.2, 1), vlak("vlak", [0.2, -1], [1.6, -2.2], [1.6, 2.2], [0.2, 1])],
    pennen: [["+", "1", -2, -1, 1, 0, 1.4], ["-", "2", -2, 1, 1, 0, 1.4]],
  },
  /** Veertank van een veergalm: de veer tussen de aandrijfspoel (IN) en de opneemspoel (UIT). */
  veertank: {
    type: "onderdeel",
    vormen: [doos(-4, -2, 4, 2), lijn([-3.2, 0], [-2.6, -1], [-1.8, 1], [-1, -1], [-0.2, 1], [0.6, -1], [1.4, 1], [2.2, -1], [2.8, 1], [3.2, 0])],
    pennen: [["IN", "1", -6, 0, 1, 0, 2], ["UIT", "2", 6, 0, -1, 0, 2], ["GND", "3", 0, 4, 0, -1, 2]],
  },
  /** Element van een elektrische gitaar: de spoel onder de snaren (SNAAR is waar de snaar haar spanning op zet). */
  gitaarelement: {
    type: "onderdeel",
    vormen: [doos(-3, -2, 3, 2), ...[0, 1, 2, 3].map((i) => boog([-2 + i, 0.4], [-1.5 + i, -0.6], [-1 + i, 0.4]))],
    pennen: [["SNAAR", "1", -5, 0, 1, 0, 2], ["UIT", "2", 5, 0, -1, 0, 2], ["GND", "3", 0, 4, 0, -1, 2]],
  },
  /** Transformator: primair links (P1, P2), secundair rechts (S1, S2). */
  trafo: {
    type: "trafo",
    vormen: [...wikkeling(-1, -2, 4, 1), ...wikkeling(1, -2, 4, -1), lijn([-0.15, -2.1], [-0.15, 2.1]), lijn([0.15, -2.1], [0.15, 2.1])],
    pennen: [["P1", "1", -3, -2, 1, 0, 2], ["P2", "2", -3, 2, 1, 0, 2], ["S1", "3", 3, -2, -1, 0, 2], ["S2", "4", 3, 2, -1, 0, 2]],
  },
  /** Transformator met middenaftakking op de secundaire (voor een dubbele gelijkrichter). */
  trafoMidden: {
    type: "trafo",
    vormen: [...wikkeling(-1, -2, 4, 1), ...wikkeling(1, -2, 4, -1), lijn([-0.15, -2.1], [-0.15, 2.1]), lijn([0.15, -2.1], [0.15, 2.1])],
    pennen: [["P1", "1", -3, -2, 1, 0, 2], ["P2", "2", -3, 2, 1, 0, 2], ["S1", "3", 3, -2, -1, 0, 2], ["M", "4", 3, 0, -1, 0, 2], ["S2", "5", 3, 2, -1, 0, 2]],
  },
  /** Triode (een helft van een ECC83): anode boven, rooster links, kathode onder. */
  triode: {
    type: "buis",
    vormen: [cirkel(0, 0, 2.6, "vlak"), lijn([-1.2, -1.2], [1.2, -1.2]), ...streepjes(-1.6, 1.6, 0), lijn([-1, 1.5], [-1, 1.2], [1, 1.2], [1, 1.5])],
    pennen: [["A", "1", 0, -4, 0, 1, 2.8], ["G", "2", -4, 0, 1, 0, 2.4], ["K", "3", 0, 4, 0, -1, 2.8]],
  },
  /** Pentode (EL34): stuurrooster links, schermrooster rechts; het keerrooster zit binnen aan de kathode. */
  pentode: {
    type: "buis",
    vormen: [
      cirkel(0, 0, 3.1, "vlak"),
      lijn([-1.3, -1.9], [1.3, -1.9]),
      ...streepjes(-1.6, 1.6, -1),
      ...streepjes(-1.8, 1.8, 0),
      ...streepjes(-1.8, 1.8, 1),
      lijn([-1, 2.3], [-1, 2], [1, 2], [1, 2.3]),
      // Keerrooster (g3) binnen in de buis aan de kathode.
      lijn([1.6, -1], [2.1, -1], [2.1, 2], [1, 2]),
    ],
    pennen: [["A", "3", 0, -5, 0, 1, 3.1], ["G1", "5", -5, 1, 1, 0, 3.2], ["G2", "4", 5, 0, -1, 0, 3.2], ["K", "8", 0, 5, 0, -1, 3]],
  },
  /** Dubbele gelijkrichtbuis (GZ34): twee anoden boven, de kathode onder. */
  gelijkrichtbuis: {
    type: "buis",
    vormen: [cirkel(0, 0, 3.1, "vlak"), lijn([-2, -1.2], [-0.4, -1.2]), lijn([0.4, -1.2], [2, -1.2]), lijn([-1.4, 1.5], [-1.4, 1.2], [1.4, 1.2], [1.4, 1.5])],
    pennen: [["A1", "4", -1, -5, 0, 1, 3.8], ["A2", "6", 1, -5, 0, 1, 3.8], ["K", "8", 0, 5, 0, -1, 3.8]],
  },
};

/**
 * Een IC als doos met pootjes links en rechts (en eventueel boven en onder), elk
 * `[naam, nummer]`; `null` laat een plek open. De namen staan in de doos, de pootjes op de rand.
 * @param {string} type - elementtype (ic, opamp, …)
 * @param {{links?: any[], rechts?: any[], boven?: any[], onder?: any[], breedte?: number, nok?: boolean}} p
 *   `nok`: teken de nok van een DIP-behuizing op de bovenrand
 */
export function icSymbool(type, { links = [], rechts = [], boven = [], onder = [], breedte = 0, nok = false }) {
  const rijen = Math.max(links.length, rechts.length, 1);
  const kolommen = Math.max(boven.length, onder.length);
  const h = rijen * 2;
  const w = Math.max(breedte, 6, kolommen * 2 + 2);
  const x0 = -w / 2;
  const y0 = -h / 2;
  // De pootjes staan óp de rand van de doos (besluit Mark 09-12): een pootje is ook de poort
  // naar binnen, zoals bij een subschakeling. Geen streepje dus; de draad komt tot aan de doos.
  // De doos loopt daarvoor door tot waar het streepje eindigde: de aansluitpunten blijven waar
  // ze waren.
  const [zij, kop] = [links.length || rechts.length ? 2 : 0, boven.length || onder.length ? 2 : 0];
  const pennen = [];
  links.forEach((p, i) => p && pennen.push([p[0], p[1], x0 - 2, y0 + 1 + i * 2, 1, 0, 0]));
  rechts.forEach((p, i) => p && pennen.push([p[0], p[1], x0 + w + 2, y0 + 1 + i * 2, -1, 0, 0]));
  const kolomX = (lijst, i) => -(lijst.length - 1) + i * 2;
  boven.forEach((p, i) => p && pennen.push([p[0], p[1], kolomX(boven, i), y0 - 2, 0, 1, 0]));
  onder.forEach((p, i) => p && pennen.push([p[0], p[1], kolomX(onder, i), y0 + h + 2, 0, -1, 0]));
  // De nok van een DIP-behuizing: een halve cirkel midden op de bovenrand, pootje 1 linksboven.
  const vormen = [doos(x0 - zij, y0 - kop, x0 + w + zij, y0 + h + kop), ...(nok && !boven.length ? [boog([-0.6, y0], [0, y0 + 0.6], [0.6, y0])] : [])];
  return { type, toonNamen: true, toonNummers: true, vormen, pennen };
}

/**
 * Een subschakeling als blok: `poorten` per kant, elk een naam. De binnenkant is een eigen
 * diagram (zie `poorten` in bouw.js).
 * @param {{links?: string[], rechts?: string[], boven?: string[], onder?: string[], breedte?: number, hoogte?: number}} p
 */
export function blokSymbool({ links = [], rechts = [], boven = [], onder = [], breedte = 14, hoogte = 8 }) {
  const pennen = [];
  const plek = (lijst, i, lengte) => (lengte / (lijst.length + 1)) * (i + 1) - lengte / 2;
  links.forEach((n, i) => pennen.push([n, n, -breedte / 2, Math.round(plek(links, i, hoogte)), 1, 0]));
  rechts.forEach((n, i) => pennen.push([n, n, breedte / 2, Math.round(plek(rechts, i, hoogte)), -1, 0]));
  boven.forEach((n, i) => pennen.push([n, n, Math.round(plek(boven, i, breedte)), -hoogte / 2, 0, 1]));
  onder.forEach((n, i) => pennen.push([n, n, Math.round(plek(onder, i, breedte)), hoogte / 2, 0, -1]));
  return { type: "subschakeling", blok: [breedte, hoogte], vormen: [], pennen };
}

// Twee IC's met hun eigen pootjes, op naam: zo kan een voorbeeld ermee draaien en naar KiCad (1.32.1).
SYMBOLEN.ne555 = icSymbool("ic", {
  links: [["DIS", "7"], ["THR", "6"], ["TRIG", "2"]],
  rechts: [["OUT", "3"], null, ["CTRL", "5"]],
  boven: [["RESET", "4"], ["VCC", "8"]],
  onder: [["GND", "1"]],
  breedte: 10,
});

// De SSI2140 (VCF, SSOP-20): pootje 1 linksboven, in de volgorde van de behuizing.
SYMBOLEN.ssi2140 = icSymbool("ic", {
  links: [["OUT2", "1"], ["CAP2", "2"], ["IN2", "3"], ["OUT1", "4"], ["CAP1", "5"], ["IN1", "6"], ["EXPO", "7"], ["TEMPCO", "8"], ["QVCAOUT", "9"], ["GND", "10"]],
  rechts: [["V+", "20"], ["IN3", "19"], ["CAP3", "18"], ["OUT3", "17"], ["IN4", "16"], ["CAP4", "15"], ["OUT4", "14"], ["QVCAIN", "13"], ["QCTRL", "12"], ["V-", "11"]],
  breedte: 12,
});

// Eén OTA (de helft van een LM13700), met de stroomingang IABC en V-.
SYMBOLEN.ota = icSymbool("ic", {
  links: [["IN+", "1"], ["IN-", "2"]],
  rechts: [null, ["OUT", "5"]],
  onder: [["IABC", "3"], ["V-", "4"]],
  breedte: 6,
});

// De comparator LM311 (DIP-8): het profiel kent zijn gedrag (chipmodellen.js), op de namen van de pootjes.
SYMBOLEN.lm311 = icSymbool("ic", {
  links: [["IN+", "2"], ["IN-", "3"]],
  rechts: [null, ["OUT", "7"]],
  boven: [["V+", "8"]],
  onder: [["GND", "1"], ["V-", "4"]],
  breedte: 6,
});

// De decadeteller CD4017 (DIP-16): het profiel kent zijn gedrag (chipmodellen.js, Schakeling 1.36.0).
SYMBOLEN.cd4017 = icSymbool("ic", {
  links: [["CLK", "14"], ["CKEN", "13"], ["RST", "15"]],
  rechts: [["Q0", "3"], ["Q1", "2"], ["Q2", "4"], ["Q3", "7"], ["Q4", "10"], ["Q5", "1"], ["Q6", "5"], ["Q7", "6"], ["Q8", "9"], ["Q9", "11"], ["CO", "12"]],
  boven: [["VDD", "16"]],
  onder: [["VSS", "8"]],
  breedte: 8,
});

// De dubbele D-flipflop CD4013 (DIP-14): het profiel kent zijn gedrag (chipmodellen.js, Schakeling
// 1.37.0); de pootjes gaan op nummer, dus de namen mogen per helft verschillen.
SYMBOLEN.cd4013 = icSymbool("ic", {
  links: [["CLK1", "3"], ["D1", "5"], ["S1", "6"], ["R1", "4"], ["CLK2", "11"], ["D2", "9"], ["S2", "8"], ["R2", "10"]],
  rechts: [["Q1", "1"], ["/Q1", "2"], null, null, ["Q2", "13"], ["/Q2", "12"]],
  boven: [["VDD", "14"]],
  onder: [["VSS", "7"]],
  breedte: 8,
});

SYMBOLEN.attiny85 = icSymbool("ic", {
  links: [["RESET", "1"], ["PB3", "2"], ["PB4", "3"]],
  rechts: [["PB2", "7"], ["PB1", "6"], ["PB0", "5"]],
  boven: [["VCC", "8"]],
  onder: [["GND", "4"]],
  breedte: 10,
});

// De emmertjeslijn MN3007 (DIP-8) en haar klokchip MN3101: het profiel kent hun gedrag (bbd.js, Schakeling
// 1.57.0), op de namen van de pootjes.
SYMBOLEN.mn3007 = icSymbool("ic", {
  links: [["IN", "3"], ["CP1", "2"], ["CP2", "6"]],
  rechts: [["OUT1", "7"], ["OUT2", "8"], ["VGG", "4"]],
  boven: [["GND", "1"]],
  onder: [["VDD", "5"]],
  breedte: 10,
});
SYMBOLEN.mn3101 = icSymbool("ic", {
  links: [["OX1", "7"], ["OX2", "6"], ["OX3", "5"]],
  rechts: [["CP1", "2"], ["CP2", "4"], ["VGG", "8"]],
  boven: [["GND", "1"]],
  onder: [["VDD", "3"]],
  breedte: 10,
});
