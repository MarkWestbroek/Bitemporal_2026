// @ts-check
/**
 * voorbeelden/schakelingen — een set bekende schakelingen, zelf uitgetekend als model en diagram
 * (Mark, 09-12-2026: "teken ze als model en dan als diagram; dat moet er ongeveer zoals het
 * plaatje uitzien"). Per rubriek, van eenvoudig naar samengesteld. Het zijn leerboekschakelingen
 * met gangbare waarden; ze dienen als voorbeeld en als toets van het profiel, niet als bouwplan.
 *
 * Maat: rastereenheden (1 = 10 px); zie bouw.js voor de schrijfwijze.
 */
import { bouwSchakeling, net, aarde, aardeBij, voeding, voedingBij } from "./bouw.js";
import { icSymbool, blokSymbool } from "./symbolen.js";

/** De rubrieken, in volgorde (de mappen van het voorbeeldproject). */
export const RUBRIEKEN = ["Basisschakelingen", "Transistorschakelingen", "Opampschakelingen", "Voedingen", "Buizen", "Digitale schakelingen", "Microcontrollers"];

const NE555 = icSymbool("ic", {
  links: [["DIS", "7"], ["THR", "6"], ["TRIG", "2"]],
  rechts: [["OUT", "3"], null, ["CTRL", "5"]],
  boven: [["RESET", "4"], ["VCC", "8"]],
  onder: [["GND", "1"]],
  breedte: 10,
});

const ATTINY85 = icSymbool("ic", {
  links: [["RESET", "1"], ["PB3", "2"], ["PB4", "3"]],
  rechts: [["PB2", "7"], ["PB1", "6"], ["PB0", "5"]],
  boven: [["VCC", "8"]],
  onder: [["GND", "4"]],
  breedte: 10,
});

/** @type {Parameters<typeof bouwSchakeling>[0][]} */
const SPECS = [
  // ── Basisschakelingen ──────────────────────────────────────────────────
  {
    id: "spanningsdeler",
    naam: "Spanningsdeler",
    rubriek: "Basisschakelingen",
    beschrijving: "Twee weerstanden in serie delen de spanning: UIT = 9 V × R2 / (R1 + R2) = 3 V.",
    onderdelen: [
      ["R1", "weerstand", "20k", 20, 10, { rot: 90 }],
      ["R2", "weerstand", "10k", 20, 20, { rot: 90 }],
      ["UIT", "aansluiting", "3 V", 28, 15, { rot: 180 }],
    ],
    netten: [voeding("+9V", "R1.1"), net("", [20, 15], "R1.2", "R2.1", "UIT.1"), aarde("R2.2")],
  },
  {
    id: "rc-filter",
    naam: "RC-laagdoorlaatfilter",
    rubriek: "Basisschakelingen",
    beschrijving: "Eerste-orde laagdoorlaat: kantelpunt f = 1 / (2π·R·C) ≈ 1,6 kHz.",
    onderdelen: [
      ["IN", "aansluiting", "", 6, 10],
      ["R1", "weerstand", "10k", 16, 10],
      ["C1", "condensator", "10n", 22, 14, { rot: 90 }],
      ["UIT", "aansluiting", "", 30, 10, { rot: 180 }],
    ],
    netten: [net("", [10, 10], "IN.1", "R1.1"), net("", [22, 10], "R1.2", "C1.1", "UIT.1"), aarde("C1.2")],
  },
  {
    id: "led",
    naam: "Led met voorschakelweerstand",
    rubriek: "Basisschakelingen",
    beschrijving: "De weerstand begrenst de stroom: (5 V − 2 V) / 330 Ω ≈ 9 mA.",
    onderdelen: [
      ["R1", "weerstand", "330", 20, 10, { rot: 90 }],
      ["D1", "led", "rood", 20, 17, { rot: 90 }],
    ],
    netten: [voeding("+5V", "R1.1"), net("", [20, 14], "R1.2", "D1.A"), aarde("D1.K")],
  },
  {
    id: "led-dimmer",
    naam: "Led met schakelaar en dimmer",
    rubriek: "Basisschakelingen",
    beschrijving: "De schakelaar zet de led aan en uit; de potmeter (als regelbare weerstand, de loper aan één einde) dimt hem: van (5 V − 2,0 V) / 330 Ω ≈ 9 mA tot minder dan 1 mA. Bedoeld om in de simulatie te bedienen.",
    onderdelen: [
      ["S1", "schakelaar", "", 14, 12],
      ["P1", "potmeter", "4k7", 26, 12],
      ["R1", "weerstand", "330", 38, 12],
      ["D1", "led", "geel", 48, 12],
    ],
    netten: [
      voedingBij("+5V", [6, 12], "S1.1"),
      net("", [20, 12], "S1.2", "P1.1"),
      net("", [32, 12], "P1.2", "R1.1", ["P1.loper", [26, 7], [32, 7]]),
      net("", [43, 12], "R1.2", "D1.A"),
      aardeBij([54, 12], "D1.K"),
    ],
  },
  {
    id: "led-kleuren",
    naam: "Leds in vier kleuren",
    rubriek: "Basisschakelingen",
    beschrijving: "Vier leds, elk met dezelfde weerstand aan dezelfde 5 V. Elke kleur heeft zijn eigen doorlaatspanning (rood 1,8 V, geel 2,0 V, groen 2,1 V, blauw 3,0 V), dus de stroom verschilt: van (5 − 1,8) / 330 ≈ 9,7 mA door de rode tot (5 − 3,0) / 330 ≈ 6 mA door de blauwe. Zet in de simulatie een meter op elke anode.",
    onderdelen: [
      ["R1", "weerstand", "330", 10, 10, { rot: 90 }],
      ["R2", "weerstand", "330", 20, 10, { rot: 90 }],
      ["R3", "weerstand", "330", 30, 10, { rot: 90 }],
      ["R4", "weerstand", "330", 40, 10, { rot: 90 }],
      ["D1", "led", "rood", 10, 17, { rot: 90 }],
      ["D2", "led", "geel", 20, 17, { rot: 90 }],
      ["D3", "led", "groen", 30, 17, { rot: 90 }],
      ["D4", "led", "blauw", 40, 17, { rot: 90 }],
    ],
    netten: [
      net("", [10, 14], "R1.2", "D1.A"),
      net("", [20, 14], "R2.2", "D2.A"),
      net("", [30, 14], "R3.2", "D3.A"),
      net("", [40, 14], "R4.2", "D4.A"),
      voedingBij("+5V", [25, 4], "R1.1", "R2.1", "R3.1", "R4.1"),
      aardeBij([25, 24], "D1.K", "D2.K", "D3.K", "D4.K"),
    ],
  },

  // ── Transistorschakelingen ─────────────────────────────────────────────
  {
    id: "transistorversterker",
    naam: "Transistorversterker (gemeenschappelijke emitter)",
    rubriek: "Transistorschakelingen",
    beschrijving: "De basisversterker: spanningsdeler op de basis, collectorweerstand, emitterweerstand met ontkoppeling.",
    onderdelen: [
      ["IN", "aansluiting", "", 6, 20],
      ["C1", "condensator", "100n", 14, 20],
      ["R1", "weerstand", "47k", 22, 12, { rot: 90 }],
      ["R2", "weerstand", "10k", 22, 28, { rot: 90 }],
      ["T1", "npn", "BC547", 30, 20],
      ["R3", "weerstand", "4k7", 31, 10, { rot: 90 }],
      ["R4", "weerstand", "1k", 31, 29, { rot: 90 }],
      ["C3", "elco", "47µ", 37, 29, { rot: 90 }],
      ["C2", "condensator", "100n", 38, 15],
      ["UIT", "aansluiting", "", 46, 15, { rot: 180 }],
    ],
    netten: [
      net("", [10, 20], "IN.1", "C1.1"),
      net("", [22, 20], "C1.2", "T1.B", "R1.2", "R2.1"),
      net("", [31, 15], "R3.2", "T1.C", "C2.1"),
      net("", [42, 15], "C2.2", "UIT.1"),
      net("", [31, 24], "T1.E", "R4.1", "C3.+"),
      voedingBij("+9V", [26, 5], "R1.1", "R3.1"),
      aardeBij([26, 35], "R2.2", "R4.2", "C3.-"),
    ],
  },
  {
    id: "multivibrator",
    naam: "Astabiele multivibrator (flipflop)",
    rubriek: "Transistorschakelingen",
    beschrijving: "Twee transistoren die elkaar om de beurt dichtdrukken: het klassieke knipperlicht, met een led in elke collectorleiding (om en om aan, ongeveer 0,7 s per ronde). De kruising in het midden is geen verbinding.",
    onderdelen: [
      ["R1", "weerstand", "1k", 15, 10, { rot: 90 }],
      ["R2", "weerstand", "47k", 23, 10, { rot: 90 }],
      ["R3", "weerstand", "47k", 33, 10, { rot: 90 }],
      ["R4", "weerstand", "1k", 41, 10, { rot: 90 }],
      ["D1", "led", "rood", 15, 17, { rot: 90 }],
      ["D2", "led", "groen", 41, 17, { rot: 90 }],
      ["C1", "elco", "10µ", 19, 24],
      ["C2", "elco", "10µ", 37, 24, { rot: 180 }],
      ["T1", "npn", "BC547", 16, 32, { spiegel: true }],
      ["T2", "npn", "BC547", 40, 32],
    ],
    netten: [
      net("", [15, 14], "R1.2", "D1.A"),
      net("", [41, 14], "R4.2", "D2.A"),
      net("", [15, 24], "D1.K", "T1.C", "C1.+"),
      net("", [41, 24], "D2.K", "T2.C", "C2.+"),
      net("", [23, 24], "C1.-", "R2.2", ["T2.B", [35, 32], [35, 28], [23, 28]]),
      net("", [33, 24], "C2.-", "R3.2", ["T1.B", [21, 32], [21, 30], [33, 30]]),
      voedingBij("+9V", [28, 4], "R1.1", "R2.1", "R3.1", "R4.1"),
      aardeBij([28, 39], "T1.E", "T2.E"),
    ],
  },
  {
    id: "multivibrator-instelbaar",
    naam: "Knipperlicht met instelbare tijden",
    rubriek: "Transistorschakelingen",
    beschrijving: "De multivibrator om te bespelen (Mark 13-12): S1 zet hem aan, P1 en P2 stellen elk een halve periode in. Een halve periode is ongeveer 0,6 · (4k7 + stand · 100k) · 22µ (0,6 en niet 0,69: de basis zakt door de doorslag maar tot −6,3 V): van 0,06 s tot 1,4 s. Met beide potmeters in het midden duurt een ronde 1,4 s (nagerekend in ngspice). De vaste 4k7 houdt de basisstroom binnen de perken als een potmeter op nul staat.",
    onderdelen: [
      ["S1", "schakelaar", "", 9, 4],
      ["R1", "weerstand", "1k", 15, 10, { rot: 90 }],
      ["P1", "potmeter", "100k", 23, 10, { rot: 90 }],
      ["R2", "weerstand", "4k7", 23, 18, { rot: 90 }],
      ["P2", "potmeter", "100k", 33, 10, { rot: 90 }],
      ["R3", "weerstand", "4k7", 33, 18, { rot: 90 }],
      ["R4", "weerstand", "1k", 41, 10, { rot: 90 }],
      ["D1", "led", "rood", 15, 17, { rot: 90 }],
      ["D2", "led", "groen", 41, 17, { rot: 90 }],
      ["C1", "elco", "22µ", 19, 24],
      ["C2", "elco", "22µ", 37, 24, { rot: 180 }],
      ["T1", "npn", "BC547", 16, 32, { spiegel: true }],
      ["T2", "npn", "BC547", 40, 32],
    ],
    netten: [
      voedingBij("+9V", [4, 4], "S1.1"),
      net("", [15, 4], "S1.2", "R1.1", "P1.1", "P2.1", "R4.1"),
      // De loper aan het onderste eind: tussen 1 en 2 staat dan stand · 100k.
      net("", [23, 14], "P1.2", "R2.1", ["P1.loper", [26, 10], [26, 14]]),
      net("", [33, 14], "P2.2", "R3.1", ["P2.loper", [36, 10], [36, 14]]),
      net("", [15, 14], "R1.2", "D1.A"),
      net("", [41, 14], "R4.2", "D2.A"),
      net("", [15, 24], "D1.K", "T1.C", "C1.+"),
      net("", [41, 24], "D2.K", "T2.C", "C2.+"),
      net("", [23, 24], "C1.-", "R2.2", ["T2.B", [35, 32], [35, 28], [23, 28]]),
      net("", [33, 24], "C2.-", "R3.2", ["T1.B", [21, 32], [21, 30], [33, 30]]),
      aardeBij([28, 39], "T1.E", "T2.E"),
    ],
  },

  // ── Opampschakelingen ──────────────────────────────────────────────────
  {
    id: "opamp-inverterend",
    naam: "Inverterende versterker",
    rubriek: "Opampschakelingen",
    beschrijving: "Versterking −R2/R1 = −10. De min-ingang is het virtuele aardpunt.",
    onderdelen: [
      ["IN", "aansluiting", "", 6, 18],
      ["R1", "weerstand", "10k", 16, 18],
      ["R2", "weerstand", "100k", 30, 12],
      ["U1", "opamp", "TL071", 30, 20],
      ["UIT", "aansluiting", "", 46, 20, { rot: 180 }],
    ],
    netten: [net("", [10, 18], "IN.1", "R1.1"), net("", [22, 18], "R1.2", "U1.−", "R2.1"), net("", [38, 20], "U1.uit", "R2.2", "UIT.1"), aarde("U1.+")],
  },
  {
    id: "opamp-niet-inverterend",
    naam: "Niet-inverterende versterker",
    rubriek: "Opampschakelingen",
    beschrijving: "Versterking 1 + R2/R1 = 11; de ingang ziet alleen de opamp (hoge ingangsweerstand).",
    onderdelen: [
      ["IN", "aansluiting", "", 18, 22],
      ["R1", "weerstand", "10k", 16, 18],
      ["R2", "weerstand", "100k", 30, 12],
      ["U1", "opamp", "TL071", 30, 20],
      ["UIT", "aansluiting", "", 46, 20, { rot: 180 }],
    ],
    netten: [net("", [23, 22], "IN.1", "U1.+"), net("", [22, 18], "R1.2", "U1.−", "R2.1"), net("", [38, 20], "U1.uit", "R2.2", "UIT.1"), aarde("R1.1")],
  },

  // ── Voedingen ──────────────────────────────────────────────────────────
  {
    id: "regelaar-7805",
    naam: "Spanningsregelaar 5 V (7805)",
    rubriek: "Voedingen",
    beschrijving: "Vaste regelaar met afvlakking aan de ingang en ontkoppeling aan de uitgang.",
    onderdelen: [
      ["IN", "aansluiting", "9–12 V", 8, 12],
      ["C1", "elco", "100µ", 18, 17, { rot: 90 }],
      ["U1", "regelaar", "7805", 30, 12],
      ["C2", "condensator", "100n", 42, 17, { rot: 90 }],
      ["UIT", "aansluiting", "5 V", 52, 12, { rot: 180 }],
    ],
    netten: [net("", [18, 12], "IN.1", "U1.IN", "C1.+"), net("", [42, 12], "U1.UIT", "C2.1", "UIT.1"), aardeBij([30, 23], "U1.GND", "C1.-", "C2.2")],
  },
  {
    id: "buizenvoeding",
    naam: "Buizenvoeding met gelijkrichtbuis (GZ34)",
    rubriek: "Voedingen",
    beschrijving: "Dubbelfasige gelijkrichting: de middenaftakking van de trafo is aarde, de kathode levert de hoogspanning; daarna afvlakking C–R–C.",
    onderdelen: [
      ["L", "aansluiting", "230 V~", 4, 14],
      ["N", "aansluiting", "", 4, 18],
      ["TR1", "trafoMidden", "2× 300 V", 14, 16, { label: "boven" }],
      ["V1", "gelijkrichtbuis", "GZ34", 30, 16, { rot: 270, label: "boven" }],
      ["C1", "elco", "32µ", 40, 21, { rot: 90 }],
      ["R1", "weerstand", "4k7", 46, 16],
      ["C2", "elco", "32µ", 52, 21, { rot: 90 }],
      ["B+", "aansluiting", "≈ 380 V", 60, 16, { rot: 180 }],
    ],
    netten: [
      net("", [8, 14], "L.1", "TR1.P1"),
      net("", [8, 18], "N.1", "TR1.P2"),
      net("", [21, 14], "TR1.S1", "V1.A2"),
      net("", [21, 18], "TR1.S2", "V1.A1"),
      net("", [40, 16], "V1.K", "C1.+", "R1.1"),
      net("B+", [52, 16], "R1.2", "C2.+", "B+.1"),
      aarde("TR1.M", "C1.-", "C2.-"),
    ],
  },

  // ── Buizen ─────────────────────────────────────────────────────────────
  {
    id: "triodetrap",
    naam: "Triodetrap (ECC83)",
    rubriek: "Buizen",
    beschrijving: "De voorversterkertrap uit vrijwel elke gitaarversterker: één helft van een ECC83 (12AX7) met kathodeweerstand en ontkoppeling.",
    onderdelen: [
      ["IN", "aansluiting", "", 6, 22],
      ["C1", "condensator", "22n", 14, 22],
      ["R3", "weerstand", "1M", 20, 28, { rot: 90 }],
      ["V1", "triode", "½ ECC83", 30, 22],
      ["R1", "weerstand", "100k", 30, 11, { rot: 90 }],
      ["R2", "weerstand", "1k5", 30, 32, { rot: 90 }],
      ["C2", "elco", "25µ", 36, 32, { rot: 90 }],
      ["C3", "condensator", "22n", 37, 16],
      ["UIT", "aansluiting", "", 46, 16, { rot: 180 }],
    ],
    netten: [
      net("", [10, 22], "IN.1", "C1.1"),
      net("", [20, 22], "C1.2", "V1.G", "R3.1"),
      net("", [30, 16], "R1.2", "V1.A", "C3.1"),
      net("", [42, 16], "C3.2", "UIT.1"),
      net("", [30, 28], "V1.K", "R2.1", "C2.+"),
      voeding("B+", "R1.1"),
      aardeBij([28, 39], "R3.2", "R2.2", "C2.-"),
    ],
  },
  {
    id: "cascode",
    naam: "Cascodetrap (ECC84)",
    rubriek: "Buizen",
    beschrijving: "Twee trioden boven elkaar: de onderste versterkt, de bovenste houdt haar anode stil. Daar is de ECC84 voor gemaakt (VHF-ingangstrap).",
    onderdelen: [
      ["IN", "aansluiting", "", 7, 32],
      ["C1", "condensator", "10n", 15, 32],
      ["R4", "weerstand", "1M", 22, 37, { rot: 90 }],
      ["V1a", "triode", "½ ECC84", 30, 32],
      ["R5", "weerstand", "150", 30, 41, { rot: 90 }],
      ["V1b", "triode", "½ ECC84", 30, 18],
      ["R1", "weerstand", "10k", 30, 7, { rot: 90 }],
      ["R2", "weerstand", "220k", 18, 10, { rot: 90 }],
      ["R3", "weerstand", "100k", 18, 23, { rot: 90 }],
      ["C2", "condensator", "100n", 12, 22, { rot: 90 }],
      ["C3", "condensator", "10n", 37, 12],
      ["UIT", "aansluiting", "", 46, 12, { rot: 180 }],
    ],
    netten: [
      net("", [11, 32], "IN.1", "C1.1"),
      net("", [22, 32], "C1.2", "V1a.G", "R4.1"),
      net("", [30, 37], "V1a.K", "R5.1"),
      net("", [30, 25], "V1b.K", "V1a.A"),
      net("", [18, 18], "R2.2", "R3.1", "V1b.G", "C2.1"),
      net("", [30, 12], "R1.2", "V1b.A", "C3.1"),
      net("", [42, 12], "C3.2", "UIT.1"),
      voedingBij("B+", [24, 2], "R1.1", "R2.1"),
      aarde("R3.2", "C2.2", "R4.2", "R5.2"),
    ],
  },
  {
    id: "eindtrap-el34",
    naam: "Eindtrap met EL34 (klasse A)",
    rubriek: "Buizen",
    beschrijving: "Enkelvoudige eindtrap: de pentode stuurt de uitgangstransformator, die de luidspreker aanpast. Het schermrooster hangt via een weerstand aan de hoogspanning.",
    onderdelen: [
      ["IN", "aansluiting", "", 6, 25],
      ["C1", "condensator", "22n", 15, 25],
      ["R1", "weerstand", "220k", 20, 31, { rot: 90 }],
      ["V1", "pentode", "EL34", 30, 24, { label: "hoek" }],
      ["R2", "weerstand", "470", 30, 36, { rot: 90, label: "links" }],
      ["C2", "elco", "47µ", 36, 36, { rot: 90 }],
      ["R3", "weerstand", "1k", 40, 24],
      ["TR1", "trafo", "5k : 8 Ω", 38, 12, { label: "boven" }],
      ["LS1", "luidspreker", "8 Ω", 50, 12],
    ],
    netten: [
      net("", [10, 25], "IN.1", "C1.1"),
      net("", [20, 25], "C1.2", "V1.G1", "R1.1"),
      net("", [30, 14], "V1.A", "TR1.P2"),
      net("", [36, 24], "V1.G2", "R3.1"),
      net("", [30, 31], "V1.K", "R2.1", "C2.+"),
      net("", [45, 10], "TR1.S1", "LS1.+"),
      net("", [45, 14], "TR1.S2", "LS1.-"),
      voeding("B+", "TR1.P1", "R3.2"),
      aardeBij([28, 43], "R1.2", "R2.2", "C2.-"),
    ],
  },

  // ── Digitale schakelingen ──────────────────────────────────────────────
  {
    id: "ne555-astabiel",
    naam: "NE555 als blokgolfgenerator",
    rubriek: "Digitale schakelingen",
    beschrijving: "Astabiele 555: C1 laadt via R1 + R2 en ontlaadt via R2. Waar THR bij TRIG aansluit hoort een stip; die tekent deze versie nog niet (één stip per net).",
    onderdelen: [
      ["R1", "weerstand", "10k", 18, 12, { rot: 90 }],
      ["R2", "weerstand", "47k", 18, 20, { rot: 90 }],
      ["C1", "elco", "10µ", 18, 30, { rot: 90 }],
      ["U1", NE555, "NE555", 30, 22, { label: "hoek" }],
      ["C2", "condensator", "10n", 42, 28, { rot: 90 }],
      ["R3", "weerstand", "470", 44, 20],
      ["D1", "led", "", 53, 20],
    ],
    netten: [
      net("", [18, 16], "R1.2", "R2.1", ["U1.DIS", [22, 20], [22, 16]]),
      net("", [18, 25], "R2.2", "C1.+", ["U1.TRIG", [20, 24], [20, 25]], ["U1.THR", [22, 22], [22, 24], [20, 24], [20, 25]]),
      net("", [42, 24], "U1.CTRL", "C2.1"),
      net("", [39, 20], "U1.OUT", "R3.1"),
      net("", [49, 20], "R3.2", "D1.A"),
      voedingBij("+9V", [24, 6], "R1.1", "U1.VCC", "U1.RESET"),
      aarde("U1.GND", "C1.-", "C2.2", "D1.K"),
    ],
  },

  // ── Microcontrollers ───────────────────────────────────────────────────
  {
    id: "attiny85",
    naam: "ATtiny85 met led en drukknop",
    rubriek: "Microcontrollers",
    beschrijving: "De kleinste opzet: voeding, een optrekweerstand op RESET, een led op PB0 en een knop naar aarde op PB3 (interne pull-up).",
    onderdelen: [
      ["R1", "weerstand", "10k", 18, 13, { rot: 90 }],
      ["SW1", "schakelaar", "", 14, 20],
      ["U1", ATTINY85, "ATtiny85", 30, 20, { nc: ["PB1", "PB2", "PB4"], label: "hoek" }],
      ["R2", "weerstand", "330", 44, 22],
      ["D1", "led", "", 53, 22],
    ],
    netten: [
      net("", [18, 18], "R1.2", "U1.RESET"),
      net("", [20, 20], "SW1.2", "U1.PB3"),
      net("", [39, 22], "U1.PB0", "R2.1"),
      net("", [49, 22], "R2.2", "D1.A"),
      voeding("+5V", "U1.VCC", "R1.1"),
      aarde("U1.GND", "SW1.1", "D1.K"),
    ],
  },
];

/**
 * Een bestaande schakeling als binnenkant van een subschakeling: de genoemde aansluitpunten
 * (IN, UIT) vervallen en worden de poorten van het blok; de onderdelen krijgen een eigen
 * nummerreeks, want in één toestel is er maar één R1.
 * @param {any} spec - de schakeling
 * @param {{id: string, naam: string, plus: number, poorten: Record<string, string>, voeding?: string[], deelNetten: Record<string, string>}} p
 *   `poorten`: aansluitpunt → pootje-id van het blok; `voeding`: netten die een voedingsnet worden
 */
function alsBinnenkant(spec, { id, naam, plus, poorten, voeding: voedingsNetten = [], deelNetten }) {
  const nieuw = (ref) => (ref in poorten ? ref : ref.replace(/^([A-Za-z]+)(\d+)(.*)$/, (_, l, n, rest) => `${l}${Number(n) + plus}${rest}`));
  const pin = (a) => {
    const [ref, ...rest] = a.split(".");
    return ref in poorten ? `@${ref}` : `${nieuw(ref)}.${rest.join(".")}`;
  };
  /** @type {Record<string, any[]>} */
  const plekken = {};
  const onderdelen = [];
  for (const o of spec.onderdelen) {
    const [ref, , , x, y, opties = {}] = o;
    // Het pootje van een aansluitpunt ligt twee eenheden naast zijn rondje.
    if (ref in poorten) plekken[ref] = [poorten[ref], x + (opties.rot === 180 ? -2 : 2), y];
    else onderdelen.push([nieuw(ref), ...o.slice(1)]);
  }
  const netten = spec.netten.map((n) => ({
    ...n,
    ...(voedingsNetten.includes(n.naam) ? { soort: "voeding" } : {}),
    voorkomens: n.voorkomens.map((vk) => ({ ...vk, aan: vk.aan.map((a) => (Array.isArray(a) ? [pin(a[0]), ...a.slice(1)] : pin(a))) })),
  }));
  return { ...spec, id, naam, prefix: `vb:${id}`, onderdelen, netten, poorten: plekken, deelNetten };
}

const spec = (id) => /** @type {any} */ (SPECS.find((s) => s.id === id));

/**
 * De buizenversterker als geheel: een blokschema met drie subschakelingen, elk met zijn
 * binnenkant op een eigen diagram. De poorten van een blok staan ook binnen, en hangen daar
 * aan het net binnen; B+ en aarde zijn overal hetzelfde net.
 */
function bouwBuizenversterker() {
  const pre = "vb:buizenversterker";
  const binnen = (deel) => `vb:buizenversterker-${deel}:diagram`;
  const hoofd = bouwSchakeling({
    id: "buizenversterker",
    naam: "Buizenversterker (blokschema)",
    rubriek: "Buizen",
    beschrijving: "Het hele toestel in drie blokken. Dubbelklik op een blok opent zijn binnenkant; de poorten van het blok staan daar ook, met een draad naar binnen.",
    onderdelen: [
      ["IN", "aansluiting", "gitaar", 6, 12],
      ["Voorversterker", blokSymbool({ links: ["IN"], rechts: ["UIT"] }), "triodetrap met ECC83", 20, 12, { binnen: binnen("voorversterker") }],
      ["Eindtrap", blokSymbool({ links: ["IN"] }), "EL34 met uitgangstrafo en luidspreker", 42, 12, { binnen: binnen("eindtrap") }],
      ["Voeding", blokSymbool({ boven: ["B+"] }), "trafo, GZ34 en afvlakking", 31, 26, { binnen: binnen("voeding") }],
    ],
    netten: [net("", [10, 12], "IN.1", "Voorversterker.IN"), net("", [31, 12], "Voorversterker.UIT", "Eindtrap.IN"), voedingBij("B+", [31, 19], "Voeding.B+")],
    notities: [[6, 2, 34, "Dubbelklik op een blok voor de binnenkant."]],
  });
  const deelNetten = { "voeding|B+": `${pre}:net:B+` };
  const delen = [
    alsBinnenkant(spec("triodetrap"), { id: "buizenversterker-voorversterker", naam: "Voorversterker (binnenkant)", plus: 0, poorten: { IN: `${pre}:Voorversterker.IN`, UIT: `${pre}:Voorversterker.UIT` }, deelNetten }),
    alsBinnenkant(spec("eindtrap-el34"), { id: "buizenversterker-eindtrap", naam: "Eindtrap (binnenkant)", plus: 10, poorten: { IN: `${pre}:Eindtrap.IN` }, deelNetten }),
    alsBinnenkant(spec("buizenvoeding"), { id: "buizenversterker-voeding", naam: "Voeding (binnenkant)", plus: 20, poorten: { "B+": `${pre}:Voeding.B+` }, voeding: ["B+"], deelNetten }),
  ].map((s) => bouwSchakeling(s));
  for (const d of delen) Object.assign(hoofd.elements, d.elements);
  return { ...hoofd, binnen: delen.map((d) => d.diagram) };
}

/** De voorbeelden als model en diagram, in volgorde van de rubrieken. Een voorbeeld met subschakelingen draagt hun diagrammen in `binnen`. */
export const VOORBEELDEN = [...SPECS.map((s) => bouwSchakeling(s)), bouwBuizenversterker()].sort((a, b) => RUBRIEKEN.indexOf(a.rubriek) - RUBRIEKEN.indexOf(b.rubriek));

/** Alle voorbeelden als één kernmodel (voor een import of een voorbeeldproject). */
export function voorbeeldModel() {
  /** @type {Record<string, any>} */
  const elements = {};
  /** @type {Record<string, any>} */
  const diagrams = {};
  for (const v of VOORBEELDEN) {
    Object.assign(elements, v.elements);
    for (const d of [v.diagram, ...(v.binnen || [])]) diagrams[d.id] = d;
  }
  return { diagramTypeId: "schakeling", elements, diagrams, mappen: RUBRIEKEN.map((naam) => ({ naam, diagrammen: VOORBEELDEN.filter((v) => v.rubriek === naam).flatMap((v) => [v.diagram.id, ...(v.binnen || []).map((d) => d.id)]) })) };
}
