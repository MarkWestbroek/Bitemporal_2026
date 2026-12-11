/**
 * Voorbeelden van binnenwerk (profiel Schakeling 1.13.0, 11-12; opdracht Mark via M2-ELECTRONICA):
 * een onderdeeldefinitie met wat er in het onderdeel zit, als schakeling op haar binnenkant.
 *
 *  - **NE555**: de spanningsdeler van drie keer 5k, twee comparators, de SR-flipflop, de
 *    ontlaadtransistor en de uitgangstrap (het blokschema uit elk datasheet).
 *  - **7805** als blokschema: referentie, foutversterker, serietransistor en stroombegrenzing.
 *
 * Zelf getekend naar het algemeen bekende blokschema (geen overgenomen tekening). De pootjes
 * van de definitie zijn de poorten van de binnenkant (bibliotheek/binnenwerk.js); de schakeling
 * binnen wordt gebouwd met voorbeelden/bouw.js, dezelfde bouwer als de voorbeeldschakelingen.
 */
import { DEFINITIE_TYPE, POOTJES_COMPARTIMENT, POOTJE_VELDTYPE } from "./definitie.js";
import { maakBinnenkant } from "./binnenwerk.js";
import { bouwSchakeling, net } from "../voorbeelden/bouw.js";
import { icSymbool } from "../voorbeelden/symbolen.js";

/** Een definitie uit `[nummer, naam, soort, kant, plek, functie]`. */
function definitie(id, naam, omschrijving, onderdeeltype, pootjes) {
  return {
    id,
    naam,
    elementType: DEFINITIE_TYPE,
    data: { onderdeeltype, versie: "1", omschrijving },
    compartimenten: [
      {
        compartmentType: POOTJES_COMPARTIMENT,
        velden: pootjes.map(([nummer, pnaam, soort, kant, plek, functie]) => ({ naam: pnaam, fieldType: POOTJE_VELDTYPE, data: { uuid: `${id}-p${nummer}`, nummer, soort, kant, plek, ...(functie ? { functie } : {}) } })),
      },
    ],
  };
}

/**
 * Definitie plus binnenkant: eerst de poorten (maakBinnenkant), dan de schakeling binnen met die
 * poorten op de plek die het voorbeeld kiest.
 * @param {any} def
 * @param {any} spec - zoals bouwSchakeling, met `poorten: {naam: [x, y]}` (rastereenheden)
 */
function metBinnenkant(def, spec) {
  const leeg = /** @type {any} */ (maakBinnenkant(def, { elements: {}, diagrams: {} }));
  const elements = { ...leeg.zet };
  const poortVan = new Map(Object.values(elements).filter((e) => e.elementType === "pootje").map((p) => [p.naam, p.id]));
  const poorten = Object.fromEntries(Object.entries(spec.poorten).map(([naam, [x, y]]) => [naam, [poortVan.get(naam), x, y]]));
  const binnen = bouwSchakeling({ ...spec, id: def.id, prefix: `${def.id}:b`, poorten });
  Object.assign(elements, binnen.elements);
  const diagram = { ...binnen.diagram, id: leeg.diagramId, naam: `${def.naam} (binnenkant)` };
  return { elements, diagrams: { [diagram.id]: diagram }, definitieId: def.id, diagramId: diagram.id };
}

const NE555 = definitie("def_ne555", "NE555", "Timer: astabiel of monostabiel (zelf getekend blokschema)", "ic", [
  ["1", "GND", "voeding in", "onder", 1, "massa"],
  ["2", "TRIG", "ingang", "links", 3, "onder 1/3 VCC: uitgang hoog"],
  ["3", "OUT", "uitgang", "rechts", 1, "uitgang"],
  ["4", "RESET", "ingang", "boven", 1, "laag: uitgang laag, ontladen"],
  ["5", "CTRL", "ingang", "rechts", 3, "de drempel van 2/3 VCC, ontkoppelen met 10n"],
  ["6", "THR", "ingang", "links", 2, "boven 2/3 VCC: uitgang laag"],
  ["7", "DIS", "open collector", "links", 1, "ontladen van de timingcondensator"],
  ["8", "VCC", "voeding in", "boven", 2, "voeding 4,5–16 V"],
]);

// De flipflop met R boven en S eronder: zo lopen de uitgangen van de comparators niet over elkaar.
const FLIPFLOP = icSymbool("ic", { links: [["R", "2"], ["S", "1"], ["RST", "3"]], rechts: [["Q̄", "4"]] });
const UITGANGSTRAP = icSymbool("ic", { links: [["IN", "1"]], rechts: [["UIT", "2"]] });

// De deler staat links; THR en TRIG kruisen hem tussen de weerstanden door (een kruising zonder
// stip), elke draad naar de flipflop heeft zijn eigen verticaal.
const ne555 = () =>
  metBinnenkant(NE555, {
    naam: "NE555 (binnenkant)",
    poorten: { VCC: [4, 4], CTRL: [4, 13], THR: [4, 16], TRIG: [4, 27], RESET: [4, 36], GND: [4, 38], DIS: [84, 27], OUT: [84, 22] },
    onderdelen: [
      ["R1", "weerstand", "5k", 20, 8, { rot: 90 }],
      ["R2", "weerstand", "5k", 20, 20, { rot: 90 }],
      ["R3", "weerstand", "5k", 20, 32, { rot: 90 }],
      ["U1", "opamp", "comparator", 34, 15, { label: "boven" }],
      ["U2", "opamp", "comparator", 34, 29, { label: "onder" }],
      ["U3", FLIPFLOP, "SR-flipflop", 52, 24, { label: "boven", type: "ic" }],
      ["U4", UITGANGSTRAP, "uitgangstrap", 72, 22, { label: "boven", type: "ic" }],
      ["Q1", "npn", "ontladen", 64, 32, { label: "rechts" }],
    ],
    netten: [
      net("VCC", [20, 4], "@VCC", "R1.1"),
      net("", [20, 13], "R1.2", "R2.1", "U1.−", "@CTRL"),
      net("", [24, 25], "R2.2", "R3.1", "U2.+"),
      net("GND", [20, 38], "R3.2", "@GND", "Q1.E"),
      net("", [26, 17], "@THR", "U1.+"),
      net("", [26, 27], "@TRIG", "U2.−"),
      net("", [42, 22], "U1.uit", "U3.R"),
      net("", [44, 24], "U2.uit", "U3.S"),
      net("", [46, 26], "@RESET", "U3.RST"),
      net("", [62, 22], "U3.Q̄", "U4.IN", "Q1.B"),
      net("", [74, 27], "Q1.C", "@DIS"),
      net("", [81, 22], "U4.UIT", "@OUT"),
    ],
  });

const L7805 = definitie("def_7805", "7805", "Vaste spanningsregelaar 5 V (zelf getekend blokschema)", "regelaar", [
  ["1", "IN", "voeding in", "links", 1, "ingang, 7–25 V"],
  ["2", "GND", "voeding in", "onder", 1, "massa"],
  ["3", "OUT", "voeding uit", "rechts", 1, "5 V"],
]);

// Boven de stroomweg: IN → serietransistor Q1 → meetweerstand R1 → OUT. Q2 kijkt over R1 en trekt
// de basis van Q1 omlaag bij te veel stroom. De foutversterker vergelijkt de deler R3/R4 met de
// referentie (R2 en zener D1) en stuurt de basis van Q1.
const l7805 = () =>
  metBinnenkant(L7805, {
    naam: "7805 (binnenkant)",
    poorten: { IN: [4, 7], GND: [4, 34], OUT: [72, 7] },
    onderdelen: [
      ["Q1", "npn", "serietransistor", 30, 8, { rot: 270, label: "boven" }],
      ["R1", "weerstand", "0,3", 43, 7, { label: "boven" }],
      ["Q2", "npn", "stroombegrenzing", 46, 13, { spiegel: true, rot: 180, label: "rechts" }],
      ["R2", "weerstand", "referentiestroom", 14, 14, { rot: 90 }],
      ["D1", "zener", "referentie", 14, 27, { rot: 270 }],
      ["U1", "opamp", "foutversterker", 24, 22, { label: "onder" }],
      ["R3", "weerstand", "deler", 64, 15, { rot: 90 }],
      ["R4", "weerstand", "deler", 64, 27, { rot: 90 }],
    ],
    netten: [
      net("IN", [14, 7], "@IN", "Q1.C", "R2.1"),
      net("", [38, 7], "Q1.E", "R1.1", "Q2.B"),
      net("OUT", [64, 7], "R1.2", "Q2.E", "R3.1", "@OUT"),
      net("", [30, 16], "Q1.B", "Q2.C", "U1.uit"),
      net("", [14, 24], "R2.2", "D1.K", "U1.+"),
      // De min van de foutversterker onder de opamp door naar het midden van de deler.
      net("", [64, 21], "R3.2", "R4.1", ["U1.−", [18, 20], [18, 30], [50, 30], [50, 21]]),
      net("GND", [14, 34], "D1.A", "R4.2", "@GND"),
    ],
  });

/**
 * De voorbeelden als model: de definities, hun poorten en hun binnenkant.
 * @returns {{elements: Record<string, any>, diagrams: Record<string, any>, definities: {definitieId: string, diagramId: string}[]}}
 */
export function binnenwerkVoorbeelden() {
  const delen = [ne555(), l7805()];
  return {
    elements: Object.assign({}, ...delen.map((d) => d.elements)),
    diagrams: Object.assign({}, ...delen.map((d) => d.diagrams)),
    definities: delen.map(({ definitieId, diagramId }) => ({ definitieId, diagramId })),
  };
}
