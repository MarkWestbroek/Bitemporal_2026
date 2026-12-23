// @ts-check
/**
 * voorbeelden/schakelingen — een set bekende schakelingen, zelf uitgetekend als model en diagram
 * (Mark, 09-12-2026: "teken ze als model en dan als diagram; dat moet er ongeveer zoals het
 * plaatje uitzien"). Per rubriek, van eenvoudig naar samengesteld. Het zijn leerboekschakelingen
 * met gangbare waarden; ze dienen als voorbeeld en als toets van het profiel, niet als bouwplan.
 *
 * Maat: rastereenheden (1 = 10 px); zie bouw.js voor de schrijfwijze.
 */
import { bouwSchakeling, net, aarde, aardeBij, voeding, voedingBij, naarDefinitie } from "./bouw.js";
import { blokSymbool } from "./symbolen.js";
import { SSI2140_MODEL } from "./ssi2140.js";
import { ECC83 } from "./ecc83.js";
import { EL34, GZ34, UITGANGSTRAFO, NETTRAFO, LUIDSPREKER, LICHTNET } from "./eindtrap.js";

/** De rubrieken, in volgorde (de mappen van het voorbeeldproject). */
export const RUBRIEKEN = ["Basisschakelingen", "Transistorschakelingen", "Opampschakelingen", "Voedingen", "Buizen", "Digitale schakelingen", "Microcontrollers", "Synthesizer"];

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
    beschrijving: "Dubbelfasige gelijkrichting: de middenaftakking van de trafo is aarde, de kathode levert de hoogspanning; daarna afvlakking C–R–C. Rekent vanaf het lichtnet: onbelast ongeveer 415 V, in de buizenversterker 302 V.",
    onderdelen: [
      ["NET", "wisselbron", "230 V~", 4, 16],
      ["TR1", "trafoMidden", "2× 300 V", 14, 16, { label: "boven" }],
      ["V1", "gelijkrichtbuis", "GZ34", 30, 16, { rot: 270, label: "boven" }],
      ["C1", "elco", "32µ", 40, 21, { rot: 90 }],
      ["R1", "weerstand", "1k", 46, 16],
      ["C2", "elco", "32µ", 52, 21, { rot: 90 }],
      ["B+", "aansluiting", "≈ 400 V onbelast", 60, 16, { rot: 180 }],
    ],
    netten: [
      net("", [8, 14], "NET.L", "TR1.P1"),
      net("", [8, 18], "NET.N", "TR1.P2"),
      net("", [21, 14], "TR1.S1", "V1.A2"),
      net("", [21, 18], "TR1.S2", "V1.A1"),
      net("", [40, 16], "V1.K", "C1.+", "R1.1"),
      net("B+", [52, 16], "R1.2", "C2.+", "B+.1"),
      aarde("TR1.M", "C1.-", "C2.-"),
    ],
    definities: { NET: LICHTNET, TR1: NETTRAFO, V1: GZ34 },
  },

  // ── Buizen ─────────────────────────────────────────────────────────────
  {
    id: "triodetrap",
    naam: "Triodetrap (ECC83)",
    rubriek: "Buizen",
    beschrijving: "De voorversterkertrap uit vrijwel elke gitaarversterker: één helft van een ECC83 (12AX7) met kathodeweerstand en ontkoppeling, op 250 V. V1 heeft een simulatiemodel (Koren): de trap versterkt ongeveer 58 keer en knipt scheef af bij een groot signaal.",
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
      // De voeding draagt haar spanning in de naam: zo zet de simulatie er een bron op. In het
      // blokschema heet hetzelfde net B+ en komt het uit de voeding (zie bouwBuizenversterker).
      voeding("+250V", "R1.1"),
      aardeBij([28, 39], "R3.2", "R2.2", "C2.-"),
    ],
    definities: { V1: ECC83 },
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
    beschrijving: "Enkelvoudige eindtrap: de pentode stuurt de uitgangstransformator, die de luidspreker aanpast. Het schermrooster hangt via een weerstand aan de hoogspanning. Rekent met een geijkt model van de EL34 en een eenvoudige uitgangstransformator: 8 V top op IN geeft ongeveer 4 W.",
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
      voeding("+300V", "TR1.P1", "R3.2"),
      aardeBij([28, 43], "R1.2", "R2.2", "C2.-"),
    ],
    definities: { V1: EL34, TR1: UITGANGSTRAFO, LS1: LUIDSPREKER },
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
      ["U1", "ne555", "NE555", 30, 22, { label: "hoek" }],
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
      ["U1", "attiny85", "ATtiny85", 30, 20, { nc: ["PB1", "PB2", "PB4"], label: "hoek" }],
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
 * @param {{id: string, naam: string, plus: number, poorten: Record<string, string>, voeding?: string[], hernoem?: Record<string, string>, deelNetten: Record<string, string>}} p
 *   `poorten`: aansluitpunt → pootje-id van het blok; `voeding`: netten die een voedingsnet worden;
 *   `hernoem`: netnaam → naam in het toestel (de "+250V" van de losse trap is hier B+)
 */
function alsBinnenkant(spec, { id, naam, plus, poorten, voeding: voedingsNetten = [], hernoem = {}, deelNetten }) {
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
    ...(n.naam in hernoem ? { naam: hernoem[n.naam] } : {}),
    ...(voedingsNetten.includes(n.naam) ? { soort: "voeding" } : {}),
    voorkomens: n.voorkomens.map((vk) => ({ ...vk, aan: vk.aan.map((a) => (Array.isArray(a) ? [pin(a[0]), ...a.slice(1)] : pin(a))) })),
  }));
  const definities = spec.definities ? Object.fromEntries(Object.entries(spec.definities).map(([ref, d]) => [nieuw(ref), d])) : undefined;
  return { ...spec, id, naam, prefix: `vb:${id}`, onderdelen, netten, poorten: plekken, deelNetten, ...(definities ? { definities } : {}) };
}

const spec = (id) => /** @type {any} */ (SPECS.find((s) => s.id === id));

/**
 * De voorversterker van het toestel: beide helften van een ECC83, met Drive ertussen. Zo stuurt Drive
 * de tweede triode over terwijl Volume (in de toonregeling) de sterkte bepaalt. R6 en C6 filteren de
 * voeding: zonder hen versterkt de tweede triode de rimpel van B+ mee en bromt het toestel.
 * De potmeters: einde 1 aan aarde, dus stand 0 is dicht en 1 is open; het verloop is lineair.
 */
const VOORVERSTERKER = {
  rubriek: "Buizen",
  beschrijving: "Twee trioden (samen één ECC83) met Drive ertussen; R6 en C6 houden de brom van de voeding weg.",
  onderdelen: [
    ["IN", "aansluiting", "", 6, 22],
    ["C1", "condensator", "22n", 14, 22],
    ["R3", "weerstand", "1M", 20, 28, { rot: 90 }],
    ["V1a", "triode", "½ ECC83", 30, 22],
    ["R1", "weerstand", "100k", 30, 11, { rot: 90 }],
    ["R2", "weerstand", "1k5", 30, 32, { rot: 90 }],
    ["C2", "elco", "25µ", 36, 32, { rot: 90 }],
    ["C3", "condensator", "22n", 37, 16],
    ["P1", "potmeter", "1M", 44, 22, { rot: 90, spiegel: true, label: "links", functie: "drive" }],
    ["V1b", "triode", "½ ECC83", 58, 22],
    ["R4", "weerstand", "100k", 58, 11, { rot: 90 }],
    ["R5", "weerstand", "1k5", 58, 32, { rot: 90 }],
    ["C5", "elco", "25µ", 64, 32, { rot: 90 }],
    ["C4", "condensator", "100n", 65, 16],
    ["R7", "weerstand", "1M", 70, 26, { rot: 90 }],
    ["R6", "weerstand", "22k", 66, 5],
    ["C6", "elco", "32µ", 44, 9, { rot: 90 }],
    ["UIT", "aansluiting", "", 74, 16, { rot: 180 }],
  ],
  netten: [
    net("", [10, 22], "IN.1", "C1.1"),
    net("", [20, 22], "C1.2", "V1a.G", "R3.1"),
    net("", [30, 16], "R1.2", "V1a.A", "C3.1"),
    net("", [44, 16], "C3.2", "P1.2"),
    net("", [30, 28], "V1a.K", "R2.1", "C2.+"),
    net("", [50, 22], "P1.loper", "V1b.G"),
    net("", [58, 16], "R4.2", "V1b.A", "C4.1"),
    net("", [58, 28], "V1b.K", "R5.1", "C5.+"),
    net("", [70, 16], "C4.2", "UIT.1", "R7.1"),
    net("", [58, 5], "R4.1", "R6.1", ["R1.1", [30, 5]], ["C6.+", [44, 5]]),
    voeding("B+", "R6.2"),
    aarde("C6.-"),
    aardeBij([44, 39], "R3.2", "R2.2", "C2.-", "P1.1", "R5.2", "C5.-", "R7.2"),
  ],
  definities: { V1a: ECC83, V1b: ECC83 },
};

/**
 * De toonregeling: het passieve netwerk van gitaarversterkers (Fender, Marshall). Hoog kiest tussen de
 * tak door C31 en de rest; Bas en Midden zijn regelbare weerstanden. Volume sluit het blok af.
 */
const TOONREGELING = {
  rubriek: "Buizen",
  beschrijving: "Passieve toonregeling met Bas, Midden en Hoog, en Volume naar de eindtrap.",
  onderdelen: [
    ["IN", "aansluiting", "", 4, 14],
    ["C31", "condensator", "470p", 16, 5],
    ["R31", "weerstand", "56k", 16, 14],
    ["C32", "condensator", "22n", 28, 14],
    ["C33", "condensator", "22n", 28, 24],
    ["P4", "potmeter", "250k", 38, 8, { rot: 90, spiegel: true, label: "links", functie: "hoog" }],
    ["P2", "potmeter", "250k", 38, 18, { rot: 90, spiegel: true, label: "links", functie: "bas" }],
    ["P3", "potmeter", "25k", 38, 28, { rot: 90, spiegel: true, label: "links", functie: "midden" }],
    ["P5", "potmeter", "1M", 52, 14, { rot: 90, spiegel: true, label: "links", functie: "volume" }],
    ["UIT", "aansluiting", "", 62, 14, { rot: 180 }],
  ],
  netten: [
    net("", [10, 14], "IN.1", "R31.1", ["C31.1", [10, 5]]),
    net("", [30, 5], "C31.2", "P4.2"),
    net("", [22, 14], "R31.2", "C32.1", ["C33.1", [22, 24]]),
    net("", [38, 14], "C32.2", "P4.1", "P2.2", ["P2.loper", [43, 18], [43, 14]]),
    net("", [38, 24], "C33.2", "P2.1", "P3.2", ["P3.loper", [43, 28], [43, 24]]),
    net("", [52, 8], "P4.loper", "P5.2"),
    net("", [58, 14], "P5.loper", "UIT.1"),
    aardeBij([38, 36], "P3.1", "P5.1"),
  ],
};

/** De losse eindtrap, met een uitgang in plaats van de luidspreker; één kant van de wikkeling aan aarde. */
function eindtrapMetUitgang() {
  const e = spec("eindtrap-el34");
  const { LS1: _luidspreker, ...definities } = e.definities;
  const secundair = (n) => n.voorkomens.some((vk) => vk.aan.some((a) => /^TR1\.S/.test(a)));
  return {
    ...e,
    beschrijving: "Enkelvoudige eindtrap met de EL34. De luidspreker staat op het blokschema, aan UIT.",
    onderdelen: [...e.onderdelen.filter(([ref]) => ref !== "LS1"), ["UIT", "aansluiting", "", 54, 10, { rot: 180 }]],
    netten: [...e.netten.filter((n) => !secundair(n)), net("", [46, 10], "TR1.S1", "UIT.1"), aardeBij([44, 17], "TR1.S2")],
    definities,
  };
}

/**
 * De buizenversterker als geheel: een blokschema met vier subschakelingen, elk met zijn
 * binnenkant op een eigen diagram, en de luidspreker (23-12: Drive, toonregeling, Volume en een
 * uitgang, vraag Mark). De poorten van een blok staan ook binnen, en hangen daar aan het net
 * binnen; B+ en aarde zijn overal hetzelfde net.
 */
function bouwBuizenversterker() {
  const pre = "vb:buizenversterker";
  const binnen = (deel) => `vb:buizenversterker-${deel}:diagram`;
  const hoofd = bouwSchakeling({
    id: "buizenversterker",
    naam: "Buizenversterker (blokschema)",
    rubriek: "Buizen",
    beschrijving: "Het hele toestel in vier blokken, met de luidspreker aan de eindtrap. Dubbelklik op een blok opent zijn binnenkant; de poorten van het blok staan daar ook, met een draad naar binnen. Het hele toestel rekent, vanaf het lichtnet. Drive zit in de voorversterker; Bas, Midden, Hoog en Volume in de toonregeling.",
    onderdelen: [
      ["IN", "aansluiting", "gitaar", 6, 12],
      ["Voorversterker", blokSymbool({ links: ["IN"], rechts: ["UIT"] }), "twee trioden (ECC83) met Drive", 20, 12, { binnen: binnen("voorversterker") }],
      ["Toonregeling", blokSymbool({ links: ["IN"], rechts: ["UIT"] }), "Bas, Midden, Hoog en Volume", 40, 12, { binnen: binnen("toonregeling") }],
      ["Eindtrap", blokSymbool({ links: ["IN"], rechts: ["UIT"] }), "EL34 met uitgangstrafo", 60, 12, { binnen: binnen("eindtrap") }],
      ["Voeding", blokSymbool({ boven: ["B+"] }), "trafo, GZ34 en afvlakking", 40, 26, { binnen: binnen("voeding") }],
      ["LS1", "luidspreker", "8 Ω", 75, 13],
    ],
    netten: [
      net("", [10, 12], "IN.1", "Voorversterker.IN"),
      net("", [30, 12], "Voorversterker.UIT", "Toonregeling.IN"),
      net("", [50, 12], "Toonregeling.UIT", "Eindtrap.IN"),
      net("", [70, 12], "Eindtrap.UIT", "LS1.+"),
      voedingBij("B+", [40, 19], "Voeding.B+"),
      aardeBij([71, 18], "LS1.-"),
    ],
    notities: [[6, 2, 34, "Dubbelklik op een blok voor de binnenkant."]],
    definities: { LS1: LUIDSPREKER },
  });
  const deelNetten = { "voeding|B+": `${pre}:net:B+`, "aarde|GND": `${pre}:net:GND` };
  const poorten = (blok, ...namen) => Object.fromEntries(namen.map((n) => [n, `${pre}:${blok}.${n}`]));
  const delen = [
    alsBinnenkant(VOORVERSTERKER, { id: "buizenversterker-voorversterker", naam: "Voorversterker (binnenkant)", plus: 0, poorten: poorten("Voorversterker", "IN", "UIT"), deelNetten }),
    alsBinnenkant(TOONREGELING, { id: "buizenversterker-toonregeling", naam: "Toonregeling (binnenkant)", plus: 0, poorten: poorten("Toonregeling", "IN", "UIT"), deelNetten }),
    alsBinnenkant(eindtrapMetUitgang(), { id: "buizenversterker-eindtrap", naam: "Eindtrap (binnenkant)", plus: 10, poorten: poorten("Eindtrap", "IN", "UIT"), hernoem: { "+300V": "B+" }, deelNetten }),
    alsBinnenkant(spec("buizenvoeding"), { id: "buizenversterker-voeding", naam: "Voeding (binnenkant)", plus: 20, poorten: poorten("Voeding", "B+"), voeding: ["B+"], deelNetten }),
  ].map((s) => bouwSchakeling(s));
  for (const d of delen) Object.assign(hoofd.elements, d.elements);
  return { ...hoofd, binnen: delen.map((d) => d.diagram) };
}

/**
 * Een filterstem met de SSI2140: vier polen in cascade met resonantie (datasheet fig. 3), zoals
 * stem 1 van de VCF8-kern van MusicBrain, zonder de polenmenging (de 4051) en de buffers. Twee
 * potmeters sturen afsnijfrequentie en resonantie. De chip heeft een onderdeeldefinitie met het
 * gedragsmodel uit de datasheet (`ssi2140.js`), zodat beide rekenmotoren hem kennen.
 * De stem staat in labels, zoals in KiCad: een net met dezelfde naam is één knoop.
 */
function bouwVcfStem() {
  const id = "vcf-ssi2140";
  const pre = `vb:${id}`;
  /** Eén pool: Rin van de vorige trap, Rfb van de eigen uitgang terug, Rg naar aarde, C de integrator. */
  const pool = (k, gx, gy, van) => ({
    onderdelen: [
      [`R10${k}`, "weerstand", "15k", gx, gy],
      [`R10${k + 4}`, "weerstand", "15k", gx, gy + 4],
      [`R1${String(k + 8).padStart(2, "0")}`, "weerstand", "200", gx + 9, gy + 5, { rot: 90 }],
      [`C10${k}`, "condensator", "1n", gx + 13, gy + 5, { rot: 90 }],
    ],
    netten: [
      { naam: van, voorkomen: { op: [gx - 5, gy], aan: [`R10${k}.1`, ...(van === "AIN" ? ["IN.1"] : [])] } },
      { naam: `IN${k}`, voorkomen: { op: [gx + 6, gy], aan: [`R10${k}.2`, [`R10${k + 4}.2`, [gx + 6, gy + 4]], `R1${String(k + 8).padStart(2, "0")}.1`] } },
      { naam: `OUT${k}`, voorkomen: { op: [gx - 5, gy + 4], aan: [`R10${k + 4}.1`] } },
      { naam: `CAP${k}`, voorkomen: { op: [gx + 13, gy + 1], aan: [`C10${k}.1`] } },
    ],
    aarde: [`R1${String(k + 8).padStart(2, "0")}.2`, `C10${k}.2`],
  });
  const polen = [pool(1, 12, 8, "AIN"), pool(2, 12, 22, "OUT1"), pool(3, 74, 8, "OUT2"), pool(4, 74, 22, "OUT3")];
  // De chip; zijn pootjes krijgen elk een label (links op x 37, rechts op x 63).
  const LINKS = ["OUT2", "CAP2", "IN2", "OUT1", "CAP1", "IN1", "EXPO", null, "IN1", null];
  const RECHTS = [null, "IN3", "CAP3", "OUT3", "IN4", "CAP4", "OUT4", "QVCAIN", "QCTRL", null];
  const PIN_L = ["OUT2", "CAP2", "IN2", "OUT1", "CAP1", "IN1", "EXPO", "TEMPCO", "QVCAOUT", "GND"];
  const PIN_R = ["V+", "IN3", "CAP3", "OUT3", "IN4", "CAP4", "OUT4", "QVCAIN", "QCTRL", "V-"];
  /** @type {Map<string, {op: number[], aan: any[]}[]>} */
  const labels = new Map();
  const label = (naam, op, ...aan) => {
    if (!labels.has(naam)) labels.set(naam, []);
    labels.get(naam).push({ op, aan });
  };
  LINKS.forEach((n, i) => n && label(n, [37, 17 + 2 * i], `U1.${PIN_L[i]}`));
  RECHTS.forEach((n, i) => n && label(n, [63, 17 + 2 * i], `U1.${PIN_R[i]}`));
  for (const p of polen) for (const n of p.netten) label(n.naam, n.voorkomen.op, ...n.voorkomen.aan);
  // Afsnijfrequentie: P1 tussen 15k naar +12 V en 15k naar -12 V (loper -3 tot +3 V),
  // via de deler 54,9k / 1k op EXPO (±54 mV): een octaaf per 18 mV, drie octaven elke kant op.
  label("EXPO", [33, 40], "R113.2", "R114.1");
  // Resonantie: P2 (gespiegeld: rechtsom is meer) tussen 10k naar +12 V en aarde, via 13k op
  // Q CTRL: 0 tot ongeveer 330 µA; boven ongeveer 220 µA oscilleert het filter zelf.
  label("QCTRL", [62, 44], "R116.2");
  // De Q-VCA krijgt de ingang via 16,2k / 1k; zijn uitgang ligt op IN1 (pootje 9).
  label("AIN", [66, 40], "R117.1");
  label("QVCAIN", [78, 40], "R117.2", "R118.1");
  label("OUT4", [92, 31], "UIT.1");
  const spec = {
    id,
    naam: "Spanningsgestuurd filter met de SSI2140",
    rubriek: "Synthesizer",
    beschrijving:
      "Vier polen laagdoorlaat (24 dB per octaaf) met resonantie, zoals stem 1 van de VCF8-kern van MusicBrain (datasheet fig. 3, zonder de polenmenging). P1 zet de afsnijfrequentie, P2 de resonantie; voorbij ongeveer driekwart van P2 oscilleert het filter zelf. Zet een toon op AIN en luister naar OUT4. Het model van de SSI2140 is uit de datasheet geschreven, niet van de fabrikant.",
    onderdelen: [
      ["IN", "aansluiting", "", 3, 8],
      ["UIT", "aansluiting", "", 96, 31, { rot: 180 }],
      ["U1", "ssi2140", "SSI2140", 50, 26, { nc: ["TEMPCO"] }],
      ...polen.flatMap((p) => p.onderdelen),
      ["R119", "weerstand", "15k", 8, 46],
      ["P1", "potmeter", "10k", 17, 46],
      ["R120", "weerstand", "15k", 26, 46],
      ["R113", "weerstand", "54.9k", 24, 40],
      ["R114", "weerstand", "1k", 33, 44, { rot: 90 }],
      ["R121", "weerstand", "10k", 40, 50],
      ["P2", "potmeter", "10k", 49, 50, { spiegel: true }],
      ["R116", "weerstand", "13k", 56, 44],
      ["R117", "weerstand", "16.2k", 72, 40],
      ["R118", "weerstand", "1k", 78, 44, { rot: 90 }],
    ],
    netten: [
      ...[...labels].map(([naam, voorkomens]) => ({ naam, soort: "net", voorkomens })),
      net("", [12, 46], "R119.2", "P1.1"),
      net("", [21, 46], "P1.2", "R120.1"),
      net("", [17, 40], "P1.loper", "R113.1"),
      net("", [44, 50], "R121.2", "P2.2"),
      net("", [49, 44], "P2.loper", "R116.1"),
      voeding("+12V", "U1.V+", "R119.1", "R121.1"),
      voeding("-12V", "U1.V-", "R120.2"),
      aarde("U1.GND", "R114.2", "P2.1", "R118.2", ...polen.flatMap((p) => p.aarde)),
    ],
    notities: [[32, 2, 36, "SSI2140: vier polen met resonantie. P1 = afsnijfrequentie, P2 = resonantie."]],
  };
  const v = bouwSchakeling(spec);
  // De definitie van de chip, met het gedragsmodel: zo vindt de vertaler (spice.js) het subcircuit.
  const def = `${pre}:def:SSI2140`;
  v.elements[def] = { id: def, naam: "SSI2140", elementType: "onderdeeldefinitie", compartimenten: [], data: { beschrijving: "Spanningsgestuurd filter, vier cellen en een Q-VCA (Sound Semiconductor). Gedragsmodel uit de datasheet.", sim: { device: "SUBCKT", name: "SSI2140" }, simModel: SSI2140_MODEL } };
  v.elements[`${pre}:U1`].data.definitie = naarDefinitie(def);
  return v;
}

/**
 * Een trommelstem met één transistor, zoals de basdrum van de Roland CR-78 (netlijst `cr78_bd.cir`
 * in de proef van CC-SPICE): een overbrugde T (C586, C587, C588 met RVR57, R635 en R656) tussen
 * collector en basis maakt een gedempte oscillator, die een korte puls via C584 en D505 aanstoot.
 * VR58 in de emitter (500 Ω als regelbare weerstand; in het midden 250 Ω, de fabrieksstand) zet
 * hoe lang hij naklinkt: onder ongeveer 170 Ω, ruim tweederde opengedraaid, blijft hij oscilleren.
 * Anders dan in de CR-78 slaat hier een drukknop de stem aan (S1 naar +15 V, met R1 terug naar
 * aarde) in plaats van de puls uit de logica; de mengbus achter R641 is weggelaten.
 * De tom is dezelfde schakeling met kleinere condensatoren in de T: een hogere toon. Die waarden
 * zijn niet uit de CR-78.
 * @param {{id: string, naam: string, beschrijving: string, ct: string, cb: string}} v
 *   `ct`: C585/C586, `cb`: C587/C588
 */
function bouwTrommel({ id, naam, beschrijving, ct, cb }) {
  const pre = `vb:${id}`;
  const spec = {
    id,
    naam,
    rubriek: "Transistorschakelingen",
    beschrijving,
    onderdelen: [
      ["S1", "schakelaar", "", 6, 16],
      ["R1", "weerstand", "100k", 11, 21, { rot: 90 }],
      ["C584", "condensator", "27n", 14, 16],
      ["R631", "weerstand", "270k", 18, 21, { rot: 90 }],
      ["D505", "diode", "", 22, 16],
      ["R632", "weerstand", "150k", 30, 16],
      ["R633", "weerstand", "56k", 36, 21, { rot: 90 }],
      ["R634", "weerstand", "15k", 41, 16],
      ["C586", "condensator", ct, 48, 16],
      ["C585", "condensator", ct, 48, 9],
      ["RVR57", "weerstand", "5k", 52, 21, { rot: 90 }],
      ["R635", "weerstand", "10k", 52, 29, { rot: 90 }],
      ["C587", "condensator", cb, 56, 16],
      ["R656", "weerstand", "15k", 60, 21, { rot: 90 }],
      ["C588", "condensator", cb, 64, 16],
      ["R638", "weerstand", "1.5M", 67, 10, { rot: 90 }],
      ["T1", "npn", "Q504", 72, 16],
      ["R639", "weerstand", "10k", 73, 6, { rot: 90 }],
      ["VR58", "potmeter", "500", 73, 24, { rot: 90 }],
      ["R637", "weerstand", "100", 73, 32, { rot: 90 }],
      ["C589", "condensator", "27n", 79, 11],
      ["R640", "weerstand", "10k", 84, 16, { rot: 90 }],
      ["UIT", "aansluiting", "", 90, 11, { rot: 180 }],
    ],
    netten: [
      net("", [10, 16], "S1.2", "R1.1", "C584.1"),
      net("", [18, 16], "C584.2", "R631.1", "D505.A"),
      net("", [26, 16], "D505.K", "R632.1"),
      net("", [36, 16], "R632.2", "R633.1", "R634.1"),
      net("", [45, 16], "R634.2", "C586.1", ["C585.1", [45, 9]]),
      net("", [52, 16], "C586.2", "RVR57.1", "C587.1"),
      net("", [52, 25], "RVR57.2", "R635.1"),
      net("", [60, 16], "C587.2", "R656.1", "C588.1"),
      net("", [67, 16], "C588.2", "R638.2", "T1.B"),
      { naam: "COL", soort: "net", voorkomens: [{ op: [73, 11], aan: ["T1.C", "R639.2", ["R638.1", [67, 6], [70, 6], [70, 11]], "C589.1"] }, { op: [53, 9], aan: ["C585.2"] }] },
      net("", [73, 20], "T1.E", ["VR58.1"], ["VR58.loper", [76, 24], [76, 20]]),
      net("", [73, 28], "VR58.2", "R637.1"),
      net("", [84, 11], "C589.2", "R640.1", "UIT.1"),
      voeding("+15V", "S1.1", "R639.1"),
      aarde("R1.2", "R631.2", "R633.2", "R635.2", "R656.2", "R637.2", "R640.2"),
    ],
    notities: [[4, 2, 34, "Druk op S1: de stem slaat aan. VR58 = naklinken."]],
  };
  const v = bouwSchakeling(spec);
  // De halfgeleiders met het model uit de proef (cr78-bd), als definitie: diode Dsig en een NPN
  // met alleen IS en BF (wat het toestandsmodel ook kent).
  const def = (naam, model, device, beschrijving) => {
    const did = `${pre}:def:${naam}`;
    v.elements[did] = { id: did, naam, elementType: "onderdeeldefinitie", compartimenten: [], data: { beschrijving, sim: { device, name: naam }, simModel: model } };
    return did;
  };
  v.elements[`${pre}:D505`].data.definitie = naarDefinitie(def("DSIG", ".model DSIG D(IS=2.5n RS=0.6 N=1.7 BV=100)", "D", "Signaaldiode zoals in de CR-78 (model uit de proef cr78-bd)."));
  v.elements[`${pre}:T1`].data.definitie = naarDefinitie(def("QCR78", ".model QCR78 NPN(IS=1e-14 BF=200)", "NPN", "Kleine NPN (model uit de proef cr78-bd: IS en BF)."));
  // De drukknop: een concreet onderdeel, dus zijn weergave staat bij het onderdeel (notitie
  // Simulatieweergaven): zolang je drukt is hij dicht.
  v.elements[`${pre}:S1`].data.simWeergave = { soort: "button", label: "slag", vasthouden: true, maat: "medium" };
  return v;
}

/**
 * Een fuzz met twee transistors, naar de Fuzz Face (Arbiter, 1966) in de siliciumversie met NPN:
 * Q1 versterkt, Q2 versterkt nog eens en stuurt via R4 (100k) de instelling van Q1 terug. De
 * uitgang knipt hard af. P1 (fuzz) overbrugt de emitterweerstand van Q2 met C2 voor wisselspanning:
 * hoe verder open, hoe meer versterking en vervorming. P2 is het volume. Voor de ingang zit een
 * deler (22k / 2,2k) die de toon van 1 V terugbrengt naar ongeveer gitaarniveau (90 mV).
 * Anders dan het origineel (8,2k) is R2 hier 4,7k: met de standaardtransistor van het profiel
 * (versterking 200) zou Q2 anders in verzadiging staan; zo ligt zijn collector rond 4 V.
 */
function bouwFuzz() {
  return bouwSchakeling({
    id: "fuzz",
    naam: "Fuzz met twee transistors",
    rubriek: "Transistorschakelingen",
    beschrijving: "Naar de Fuzz Face, in de siliciumversie met NPN-transistors: twee versterkertrappen met terugkoppeling via R4, die hard afknippen. P1 zet de fuzz, P2 het volume. Zet een toon op IN (de deler R11/R12 brengt hem naar gitaarniveau) en luister naar UIT.",
    onderdelen: [
      ["IN", "aansluiting", "", 3, 32],
      ["R11", "weerstand", "22k", 9, 32],
      ["R12", "weerstand", "2.2k", 14, 37, { rot: 90 }],
      ["C1", "elco", "2.2µ", 18, 32],
      ["Q1", "npn", "BC108", 26, 32],
      ["R1", "weerstand", "33k", 27, 23, { rot: 90 }],
      ["R4", "weerstand", "100k", 33, 42],
      ["Q2", "npn", "BC109", 36, 24],
      ["R3", "weerstand", "470", 37, 15, { rot: 90 }],
      ["R2", "weerstand", "4.7k", 37, 7, { rot: 90 }],
      ["P1", "potmeter", "1k", 44, 30, { rot: 180 }],
      ["C2", "elco", "22µ", 44, 37, { rot: 90 }],
      ["C3", "condensator", "10n", 42, 19],
      ["P2", "potmeter", "500k", 53, 24, { rot: 90, spiegel: true }],
      ["UIT", "aansluiting", "", 64, 24, { rot: 180 }],
    ],
    netten: [
      net("", [14, 32], "R11.2", "R12.1", "C1.+"),
      net("", [21, 32], "C1.-", "Q1.B", ["R4.1", [21, 42]]),
      net("", [27, 27], "R1.2", "Q1.C", ["Q2.B", [31, 24], [31, 27]]),
      net("", [37, 19], "Q2.C", "R3.2", "C3.1"),
      net("", [37, 11], "R3.1", "R2.2"),
      net("", [38, 30], "Q2.E", "P1.2", ["R4.2", [38, 42]]),
      net("", [44, 34], "P1.loper", "C2.+"),
      net("", [53, 19], "C3.2", "P2.2"),
      net("", [60, 24], "P2.loper", "UIT.1"),
      voeding("+9V", "R2.1", "R1.1"),
      aarde("R12.2", "Q1.E", "C2.-", "P1.1", "P2.1"),
      net("", [6, 32], "IN.1", "R11.1"),
    ],
    notities: [[46, 4, 22, "P1 = fuzz, P2 = volume. Toon op IN, luister naar UIT."]],
  });
}

/** Het eenvoudige OTA-model (de helft van een LM13700) dat het MS-20-filter en de VCA delen. */
const OTA13700_MODEL = [
  "* OTA als de helft van een LM13700, vereenvoudigd (Omnium): uitgangsstroom = Iabc * tanh(Vin / 2VT).",
  "* IABC is een stroomingang 1,2 V boven V-; ingangen 1 Meg naar aarde; geen buffer, geen linearisatiediodes.",
  ".subckt OTA13700 inp inn iabc vm out",
  "Vq iabc ib 0",
  "Vb ib vm DC 1.2",
  "Bo 0 out I = max(0, I(Vq))*tanh(V(inp,inn)/0.0517)",
  "Rip inp 0 1Meg",
  "Rin inn 0 1Meg",
  "Ro out 0 100Meg",
  ".ends OTA13700",
].join("\n");
const OTA13700_UITLEG = "Operationele transconductantieversterker (de helft van een LM13700), eenvoudig gedragsmodel.";

/**
 * Het filter van de Korg MS-20 (tweede versie, met OTA's): twee OTA-integrators in een
 * Sallen-Key-achtige opstelling, elk met een buffer, en een resonantieversterker met drie paar
 * diodes in de terugkoppeling die de resonantie begrenzen (het "schreeuwen" van de MS-20). De
 * condensator van de eerste trap gaat naar de uitgang van die versterker, niet naar aarde.
 * Waarden naar de netlijst `ms20.tpl` (proef van CC-SPICE, uit de galerij van Circuit Studio);
 * de opamps zijn ideaal, en de OTA is een eenvoudig model (`OTA13700`, hieronder), geen model van
 * de fabrikant. De afsnijfrequentie volgt de stroom in IABC: P1 zet die via 100k lineair, van
 * vrijwel nul tot ongeveer 290 µA (ruim 8 kHz). P2 is de resonantie.
 */
function bouwMs20() {
  const id = "ms20-filter";
  const pre = `vb:${id}`;
  const lab = (naam, ...voorkomens) => ({ naam, soort: "net", voorkomens: voorkomens.map(([op, ...aan]) => ({ op, aan })) });
  const v = bouwSchakeling({
    id,
    naam: "Filter van de MS-20",
    rubriek: "Synthesizer",
    beschrijving:
      "Het laagdoorlaatfilter van de Korg MS-20 (tweede versie, met OTA's): twee OTA-trappen met elk een buffer, en een resonantieversterker met diodes die de resonantie begrenzen. P1 zet de afsnijfrequentie (via de stroom in IABC), P2 de resonantie; ver open schreeuwt hij. Zet een toon op IN en luister naar UIT. De OTA is een eenvoudig model, de opamps zijn ideaal.",
    onderdelen: [
      ["IN", "aansluiting", "", 1, 12],
      ["R1", "weerstand", "10k", 8, 12],
      ["R2", "weerstand", "220", 13, 17, { rot: 90 }],
      ["U1", "ota", "LM13700", 23, 13],
      ["C1", "condensator", "2.2n", 31, 19, { rot: 90 }],
      ["A1", "opamp", "", 37, 12],
      ["R3", "weerstand", "10k", 46, 17, { rot: 90 }],
      ["R4", "weerstand", "220", 46, 25, { rot: 90 }],
      ["R5", "weerstand", "10k", 8, 32],
      ["R6", "weerstand", "220", 13, 37, { rot: 90 }],
      ["U2", "ota", "LM13700", 23, 33],
      ["C2", "condensator", "2.2n", 31, 39, { rot: 90 }],
      ["A2", "opamp", "", 37, 32],
      ["R7", "weerstand", "10k", 46, 37, { rot: 90 }],
      ["R8", "weerstand", "220", 46, 45, { rot: 90 }],
      ["UIT", "aansluiting", "", 56, 32, { rot: 180 }],
      ["R9", "weerstand", "39k", 8, 56],
      ["P2", "potmeter", "47k", 17, 56, { rot: 180 }],
      ["A3", "opamp", "", 30, 54],
      ["R10", "weerstand", "10k", 50, 54],
      ["D1", "diode", "1N4148", 46, 58],
      ["D3", "diode", "1N4148", 50, 58],
      ["D5", "diode", "1N4148", 54, 58],
      ["D2", "diode", "1N4148", 46, 61, { rot: 180 }],
      ["D4", "diode", "1N4148", 50, 61, { rot: 180 }],
      ["D6", "diode", "1N4148", 54, 61, { rot: 180 }],
      ["R11", "weerstand", "3.3k", 60, 59, { rot: 90 }],
      ["P1", "potmeter", "10k", 10, 72],
      ["R12", "weerstand", "100k", 17, 65],
      ["R13", "weerstand", "100k", 17, 69],
    ],
    netten: [
      net("", [4, 12], "IN.1", "R1.1"),
      net("", [13, 12], "R1.2", "R2.1", "U1.IN+"),
      net("", [31, 14], "U1.OUT", "C1.1", "A1.+"),
      lab("V2B", [[44, 12], "A1.uit", ["A1.−", [32, 10], [32, 8], [44, 8]], "R3.1"], [[3, 32], "R5.1"]),
      lab("FB1", [[46, 22], "R3.2", "R4.1"], [[15, 14], "U1.IN-"]),
      lab("RES", [[31, 23], "C1.2"], [[38, 54], "A3.uit"], [[44, 54], "R10.1", "D1.A", "D2.K"]),
      net("", [13, 32], "R5.2", "R6.1", "U2.IN+"),
      net("", [31, 34], "U2.OUT", "C2.1", "A2.+"),
      lab("VOB", [[44, 32], "A2.uit", ["A2.−", [32, 30], [32, 28], [44, 28]], "R7.1", "UIT.1"], [[3, 56], "R9.1"]),
      lab("FB2", [[46, 42], "R7.2", "R8.1"], [[15, 34], "U2.IN-"]),
      net("", [12, 56], "R9.2", "P2.2"),
      net("", [24, 56], ["P2.loper", [17, 62], [24, 62]], "A3.+"),
      lab("RG", [[24, 52], "A3.−"], [[56, 54], "R10.2", "D5.K", "D6.A", "R11.1"]),
      net("", [48, 58], "D1.K", "D3.A", "D2.A", "D4.K"),
      net("", [52, 58], "D3.K", "D5.A", "D4.A", "D6.K"),
      net("", [12, 69], "P1.loper", "R13.1", ["R12.1", [12, 65]]),
      lab("IABC1", [[22, 65], "R12.2"], [[22, 20], "U1.IABC"]),
      lab("IABC2", [[22, 69], "R13.2"], [[22, 40], "U2.IABC"]),
      voeding("+15V", "P1.2"),
      voeding("-15V", "P1.1"),
      voedingBij("-15V", [28, 20], "U1.V-"),
      voedingBij("-15V", [28, 40], "U2.V-"),
      aardeBij([20, 59], "P2.1"),
      aarde("R2.2", "R4.2", "R6.2", "R8.2", "C2.2", "R11.2"),
    ],
    notities: [[30, 66, 30, "P1 = afsnijfrequentie, P2 = resonantie. Toon op IN, luister naar UIT."]],
  });
  // De OTA: een eenvoudig gedragsmodel, en de diodes met het model uit de proef.
  const def = (naam, model, device, beschrijving) => {
    const did = `${pre}:def:${naam}`;
    v.elements[did] = { id: did, naam, elementType: "onderdeeldefinitie", compartimenten: [], data: { beschrijving, sim: { device, name: naam }, simModel: model } };
    return did;
  };
  const ota = def("OTA13700", OTA13700_MODEL, "SUBCKT", OTA13700_UITLEG);
  v.elements[`${pre}:U1`].data.definitie = naarDefinitie(ota);
  v.elements[`${pre}:U2`].data.definitie = naarDefinitie(ota);
  const d4148 = def("D1N4148", ".model D1N4148 D(IS=2.52n N=1.752 RS=0.568)", "D", "Signaaldiode 1N4148.");
  for (const d of ["D1", "D2", "D3", "D4", "D5", "D6"]) v.elements[`${pre}:${d}`].data.definitie = naarDefinitie(d4148);
  return v;
}

/**
 * Een laagdoorlaatfilter van 12 dB per octaaf met één opamp (Sallen-Key, gelijke onderdelen): om
 * te horen hoe het verschilt van de 24 dB van de SSI2140. De afsnijfrequentie hangt van R1 + P1A
 * én R2 + P1B af: P1 is een dubbele potmeter (Schakeling 1.35.0), dus één knop. Elke helft is een
 * regelbare weerstand (loper aan het buitenste pootje van die helft): rechtsom is minder
 * weerstand, een hogere frequentie. P2 zet de versterking K = 1 + P2/R4 en daarmee de resonantie,
 * Q = 1 / (3 − K): van 0,5 tot ongeveer 5,5. Een hogere Q laat de ideale opamp (zonder
 * voedingsgrenzen) niet toe.
 */
function bouwSallenKey() {
  const lab = (naam, ...voorkomens) => ({ naam, soort: "net", voorkomens: voorkomens.map(([op, ...aan]) => ({ op, aan })) });
  return bouwSchakeling({
    id: "sallen-key",
    naam: "Laagdoorlaatfilter 12 dB (Sallen-Key)",
    rubriek: "Opampschakelingen",
    beschrijving:
      "Twee polen, 12 dB per octaaf, met één opamp. P1 (een dubbele potmeter) zet de afsnijfrequentie, van ongeveer 150 Hz tot 3,4 kHz; P2 de resonantie. Zet een toon op IN en luister naar UIT; vergelijk met het filter met de SSI2140 (24 dB).",
    onderdelen: [
      ["IN", "aansluiting", "", 2, 18],
      ["R1", "weerstand", "4.7k", 9, 18],
      ["P1", "dubbelepotmeter", "100k", 24, 18],
      ["R2", "weerstand", "4.7k", 37, 18],
      ["C1", "condensator", "10n", 24, 23, { rot: 90 }],
      ["C2", "condensator", "10n", 43, 23, { rot: 90 }],
      ["A1", "opamp", "", 50, 16],
      ["UIT", "aansluiting", "", 64, 16, { rot: 180 }],
      ["P2", "potmeter", "20k", 55, 28],
      ["R4", "weerstand", "11k", 49, 33, { rot: 90 }],
    ],
    netten: [
      net("", [5, 18], "IN.1", "R1.1"),
      net("", [14, 18], "R1.2", "P1.A1", ["P1.A-loper", [19, 14], [14, 14]]),
      net("", [24, 18], "P1.A2", "P1.B1", "C1.1", ["P1.B-loper", [29, 14], [24, 14]]),
      net("", [33, 18], "P1.B2", "R2.1"),
      net("", [43, 18], "R2.2", "C2.1", "A1.+"),
      lab("UIT", [[58, 16], "A1.uit", "UIT.1"], [[24, 28], "C1.2"], [[61, 28], "P2.2", ["P2.loper", [55, 24], [61, 24]]]),
      lab("FB", [[44, 14], "A1.−"], [[49, 28], "P2.1", "R4.1"]),
      aarde("C2.2", "R4.2"),
    ],
    notities: [[2, 26, 18, "P1 = afsnijfrequentie, P2 = resonantie."]],
  });
}

/**
 * Een oscillator met driehoek en blok: een integrator (A1) en een comparator met terugkoppeling
 * (U2, LM311, een Schmitt-trigger). De comparator schakelt tussen ongeveer +15 en −15 V; de
 * integrator maakt daar een driehoek van, en zodra die de drempel (±7,5 V, door R2 en R3) haalt,
 * klapt de comparator om. f ≈ R3 / (4 · R2 · (R1 + P1) · C1): P1 (regelbaar) zet de toonhoogte,
 * van ongeveer 95 Hz tot 1 kHz (met R1 = 22k; lager laat de live motor op 48 kHz bij de hoogste
 * tonen ontsporen, met 4× overbemonsteren gaat 4,7k tot ruim 3 kHz). Tot 13-12 zaten er nog R5 en C2 (470 Ω, 10n)
 * achter de uitgang, alleen voor de simulatie; sinds de live motor een monster zonder oplossing in
 * deelstappen narekent, volgt hij de omklap van de LM311 zonder die hulp.
 */
function bouwOscillator() {
  const lab = (naam, ...voorkomens) => ({ naam, soort: "net", voorkomens: voorkomens.map(([op, ...aan]) => ({ op, aan })) });
  return bouwSchakeling({
    id: "oscillator",
    naam: "Oscillator met driehoek en blok",
    rubriek: "Synthesizer",
    beschrijving: "Een integrator en een comparator (LM311) die elkaar aansturen: een driehoek op DRIEHOEK en een blok op BLOK. P1 zet de toonhoogte, van ongeveer 95 Hz tot 1 kHz. Luister naar DRIEHOEK of BLOK.",
    onderdelen: [
      ["R1", "weerstand", "22k", 12, 14],
      ["P1", "potmeter", "220k", 20, 14],
      ["C1", "condensator", "22n", 30, 8],
      ["A1", "opamp", "", 30, 16],
      ["R2", "weerstand", "10k", 42, 16],
      ["R3", "weerstand", "20k", 52, 6],
      ["U2", "lm311", "LM311", 52, 17],
      ["R4", "weerstand", "4.7k", 60, 13, { rot: 90 }],
      ["DRIEHOEK", "aansluiting", "", 37, 22, { rot: 270 }],
      ["BLOK", "aansluiting", "", 68, 18, { rot: 180 }],
    ],
    netten: [
      net("", [16, 14], "R1.2", "P1.1", ["P1.loper", [20, 10], [16, 10]]),
      net("", [24, 14], "P1.2", "A1.−", ["C1.1", [24, 8]]),
      lab("DRIEHOEK", [[37, 16], "A1.uit", ["C1.2", [37, 8]], "R2.1", "DRIEHOEK.1"]),
      net("", [46, 16], "R2.2", "U2.IN+", ["R3.1", [46, 6]]),
      lab("BLOK", [[60, 18], "U2.OUT", "R4.2", "BLOK.1"], [[57, 6], "R3.2"], [[6, 14], "R1.1"]),
      voeding("+15V", "R4.1", "U2.V+"),
      voedingBij("-15V", [49, 23], "U2.GND"),
      voedingBij("-15V", [56, 23], "U2.V-"),
      aardeBij([45, 20], "U2.IN-"),
      aarde("A1.+"),
    ],
    notities: [[2, 24, 24, "P1 = toonhoogte. Luister naar DRIEHOEK of BLOK."]],
  });
}

/**
 * Een VCA met een OTA (de helft van een LM13700, hetzelfde eenvoudige model als het
 * MS-20-filter) en een omhullende om hem te bespelen. Het signaal gaat via een deler (47k / 470)
 * naar de OTA, zodat die in zijn lineaire stuk blijft; de uitgangsstroom wordt over R4 een
 * spanning en A1 buffert die. De versterking volgt de stroom in IABC. Die komt van C1: S1 (een
 * drukknop) laadt hem via R5 snel op naar +15 V, en via P1 en R7 loopt hij weer leeg naar −15 V.
 * Rond −15 V is de stroom nul en de VCA dicht. P1 zet hoe lang de toon uitklinkt.
 */
function bouwVca() {
  const pre = "vb:vca";
  const v = bouwSchakeling({
    id: "vca",
    naam: "VCA met een omhullende",
    rubriek: "Synthesizer",
    beschrijving:
      "Een spanningsgestuurde versterker met een OTA (zoals de LM13700). Zet een toon op IN en luister naar UIT: zolang niemand drukt is het stil. S1 opent de VCA (de toon zwelt aan), en na loslaten sterft hij uit; P1 zet hoe lang. De OTA is een eenvoudig model.",
    onderdelen: [
      ["IN", "aansluiting", "", 2, 16],
      ["R1", "weerstand", "47k", 8, 16],
      ["R2", "weerstand", "470", 13, 21, { rot: 90 }],
      ["R3", "weerstand", "470", 16, 23, { rot: 90 }],
      ["U1", "ota", "LM13700", 23, 17],
      ["R4", "weerstand", "15k", 31, 23, { rot: 90 }],
      ["A1", "opamp", "", 37, 16],
      ["UIT", "aansluiting", "", 49, 16, { rot: 180 }],
      ["S1", "schakelaar", "", 6, 34],
      ["R5", "weerstand", "1k", 14, 34],
      ["C1", "elco", "4.7µ", 20, 39, { rot: 90 }],
      ["P1", "potmeter", "470k", 24, 39, { rot: 90 }],
      ["R7", "weerstand", "10k", 24, 47, { rot: 90 }],
      ["R6", "weerstand", "100k", 32, 34],
    ],
    netten: [
      net("", [5, 16], "IN.1", "R1.1"),
      net("", [13, 16], "R1.2", "R2.1", "U1.IN+"),
      net("", [16, 18], "U1.IN-", "R3.1"),
      net("", [31, 18], "U1.OUT", "R4.1", "A1.+"),
      net("", [44, 16], "A1.uit", "UIT.1", ["A1.−", [32, 14], [32, 12], [44, 12]]),
      { naam: "IABC", soort: "net", voorkomens: [{ op: [22, 24], aan: ["U1.IABC"] }, { op: [38, 34], aan: ["R6.2"] }] },
      net("", [10, 34], "S1.2", "R5.1"),
      net("", [20, 34], "R5.2", "C1.+", ["P1.1", [24, 34]], "R6.1"),
      net("", [24, 43], "P1.2", ["P1.loper", [27, 39], [27, 43]], "R7.1"),
      voeding("+15V", "S1.1"),
      voedingBij("-15V", [28, 23], "U1.V-"),
      voeding("-15V", "C1.-", "R7.2"),
      aarde("R2.2", "R3.2", "R4.2"),
    ],
    notities: [[30, 40, 24, "Druk op S1: de toon zwelt aan. P1 = uitklinken."]],
  });
  const did = `${pre}:def:OTA13700`;
  v.elements[did] = { id: did, naam: "OTA13700", elementType: "onderdeeldefinitie", compartimenten: [], data: { beschrijving: OTA13700_UITLEG, sim: { device: "SUBCKT", name: "OTA13700" }, simModel: OTA13700_MODEL } };
  v.elements[`${pre}:U1`].data.definitie = naarDefinitie(did);
  v.elements[`${pre}:S1`].data.simWeergave = { soort: "button", label: "", vasthouden: true, maat: "medium" };
  return v;
}

/**
 * Een phaser met OTA's: vier allpass-trappen achter elkaar, en het resultaat gemengd met het
 * droge signaal. Waar de faseverschuiving 180° is, doven ze elkaar uit (twee dalen in het
 * spectrum); een langzame oscillator (LFO) laat die dalen heen en weer schuiven.
 * Een trap: de opamp maakt uit = 2·P − in (Ri = Rf = 10k); P is een laagdoorlaat met de OTA als
 * regelbare weerstand: de OTA vergelijkt in en P (elk via een deler 100k / 2,2k) en laadt C (10n).
 * De weerstand is 1 / (gm · 2,2/102), gm = Iabc / 52 mV: bij 100 µA ongeveer 24k, 660 Hz.
 * De LFO is de oscillator met driehoek en blok, langzaam (1µ, P1 = snelheid). A6 telt de driehoek
 * en de stand van P2 (het midden) op tot de stuurspanning VC, die via 100k de vier IABC-ingangen
 * voedt. Een phaser met JFET's (zoals de Phase 90) kan de live motor nog niet rekenen.
 */
function bouwPhaser() {
  const pre = "vb:phaser";
  const lab = (naam, ...voorkomens) => ({ naam, soort: "net", voorkomens: voorkomens.map(([op, ...aan]) => ({ op, aan })) });
  const onderdelen = [];
  const netten = [];
  const labels = new Map();
  const label = (naam, op, ...aan) => {
    if (!labels.has(naam)) labels.set(naam, []);
    labels.get(naam).push([op, ...aan]);
  };
  const aardes = [];
  // Een allpass-trap met zijn linkerboven-hoek op (x, y); `van` is het net van de ingang.
  const trap = (k, x, y, van) => {
    onderdelen.push(
      [`RI${k}`, "weerstand", "10k", x + 3, y],
      [`RF${k}`, "weerstand", "10k", x + 13, y - 4],
      [`A${k}`, "opamp", "", x + 13, y + 2],
      [`RA${k}`, "weerstand", "100k", x, y + 10],
      [`RB${k}`, "weerstand", "2.2k", x, y + 16, { rot: 90 }],
      [`U${k}`, "ota", "LM13700", x + 10, y + 13],
      [`C${k}`, "condensator", "10n", x + 17, y + 17, { rot: 90 }],
      [`RC${k}`, "weerstand", "100k", x + 14, y + 23],
      [`RD${k}`, "weerstand", "2.2k", x + 9, y + 26, { rot: 90 }],
    );
    netten.push(
      net("", [x + 8, y], `RI${k}.2`, `A${k}.−`, [`RF${k}.1`, [x + 8, y - 4]]),
      net("", [x + 3, y + 12], `RA${k}.2`, `U${k}.IN+`, [`RB${k}.1`, [x, y + 12]]),
      voedingBij("-15V", [x + 13, y + 19], `U${k}.V-`),
    );
    label(van, [x - 2, y], `RI${k}.1`);
    label(van, [x - 5, y + 10], `RA${k}.1`);
    label(`F${k}`, [x + 20, y + 2], `A${k}.uit`, [`RF${k}.2`, [x + 20, y - 4]]);
    label(`P${k}`, [x + 7, y + 4], `A${k}.+`);
    label(`P${k}`, [x + 19, y + 14], `U${k}.OUT`, "C" + k + ".1");
    label(`P${k}`, [x + 19, y + 23], `RC${k}.2`);
    label(`B${k}`, [x + 3, y + 14], `U${k}.IN-`);
    label(`B${k}`, [x + 9, y + 23], `RC${k}.1`, `RD${k}.1`);
    label(`IABC${k}`, [x + 9, y + 18], `U${k}.IABC`);
    aardes.push(`RB${k}.2`, `C${k}.2`, `RD${k}.2`);
  };
  trap(1, 8, 8, "IN");
  trap(2, 40, 8, "F1");
  trap(3, 8, 42, "F2");
  trap(4, 40, 42, "F3");
  // Menging: droog (IN) en nat (F4), elk via 10k.
  onderdelen.push(["IN", "aansluiting", "", 72, 6], ["RM1", "weerstand", "10k", 80, 10], ["RM2", "weerstand", "10k", 80, 14], ["UIT", "aansluiting", "", 92, 12, { rot: 180 }]);
  label("IN", [74, 6], "IN.1");
  label("IN", [76, 10], "RM1.1");
  label("F4", [76, 14], "RM2.1");
  netten.push(net("", [86, 12], "RM1.2", "RM2.2", "UIT.1"));
  // De LFO: integrator A5 en comparator U5 (zoals het voorbeeld oscillator, met 1µ).
  const Y = 84;
  onderdelen.push(
    ["R51", "weerstand", "22k", 12, Y - 2],
    ["P1", "potmeter", "1M", 20, Y - 2],
    ["C51", "condensator", "1µ", 30, Y - 8],
    ["A5", "opamp", "", 30, Y],
    ["R52", "weerstand", "10k", 42, Y],
    ["R53", "weerstand", "20k", 52, Y - 10],
    ["U5", "lm311", "LM311", 52, Y + 1],
    ["R54", "weerstand", "4.7k", 60, Y - 3, { rot: 90 }],
  );
  netten.push(
    net("", [16, Y - 2], "R51.2", "P1.1", ["P1.loper", [20, Y - 6], [16, Y - 6]]),
    net("", [24, Y - 2], "P1.2", "A5.−", ["C51.1", [24, Y - 8]]),
    net("", [46, Y], "R52.2", "U5.IN+", ["R53.1", [46, Y - 10]]),
    voedingBij("-15V", [49, Y + 7], "U5.GND"),
    voedingBij("-15V", [56, Y + 7], "U5.V-"),
    voeding("+15V", "R54.1", "U5.V+"),
    aardeBij([45, Y + 4], "U5.IN-"),
  );
  label("LFO", [37, Y], "A5.uit", ["C51.2", [37, Y - 8]], "R52.1");
  label("SQ", [60, Y + 2], "U5.OUT", "R54.2");
  label("SQ", [57, Y - 10], "R53.2");
  label("SQ", [6, Y - 2], "R51.1");
  aardes.push("A5.+");
  // De stuurspanning: A6 telt de LFO en het midden (P2) op (inverterend, alles 22k), en VC voedt
  // de vier IABC-ingangen via 100k: Iabc = (VC + 13,8 V) / 100k.
  const X = 74;
  onderdelen.push(
    ["P2", "potmeter", "10k", X, Y + 8],
    ["R61", "weerstand", "22k", X + 6, Y - 2],
    ["R62", "weerstand", "22k", X + 6, Y + 2],
    ["R63", "weerstand", "22k", X + 13, Y - 6],
    ["A6", "opamp", "", X + 15, Y + 2],
    ["R71", "weerstand", "100k", X + 27, Y - 4],
    ["R72", "weerstand", "100k", X + 27, Y],
    ["R73", "weerstand", "100k", X + 27, Y + 4],
    ["R74", "weerstand", "100k", X + 27, Y + 8],
  );
  label("LFO", [X + 1, Y - 2], "R61.1");
  netten.push(
    net("", [X, Y + 2], "R62.1", ["P2.loper", [X, Y + 4]]),
    net("", [X + 10, Y], "R61.2", "R62.2", "A6.−", ["R63.1", [X + 10, Y - 6]]),
    voeding("+15V", "P2.2"),
    voeding("-15V", "P2.1"),
  );
  label("VC", [X + 22, Y + 2], "A6.uit", ["R63.2", [X + 22, Y - 6]]);
  label("VC", [X + 23, Y - 4], "R71.1");
  label("VC", [X + 23, Y], "R72.1");
  label("VC", [X + 23, Y + 4], "R73.1");
  label("VC", [X + 23, Y + 8], "R74.1");
  [1, 2, 3, 4].forEach((k) => label(`IABC${k}`, [X + 32, Y - 8 + 4 * k], `R7${k}.2`));
  aardes.push("A6.+");
  netten.push(...[...labels].map(([naam, vk]) => lab(naam, ...vk)), aarde(...aardes));
  const v = bouwSchakeling({
    id: "phaser",
    naam: "Phaser met OTA's",
    rubriek: "Synthesizer",
    beschrijving:
      "Vier allpass-trappen met OTA's (zoals de LM13700) en een langzame oscillator die ze laat zwaaien; gemengd met het droge signaal geeft dat twee dalen die heen en weer schuiven. P1 zet de snelheid, P2 het midden. Zet een toon op IN (een zaagtand werkt goed) en luister naar UIT. De OTA is een eenvoudig model; een phaser met JFET's kan de live motor nog niet rekenen.",
    onderdelen,
    netten,
    notities: [[72, 22, 24, "P1 = snelheid, P2 = midden. Toon op IN, luister naar UIT."]],
  });
  const did = `${pre}:def:OTA13700`;
  v.elements[did] = { id: did, naam: "OTA13700", elementType: "onderdeeldefinitie", compartimenten: [], data: { beschrijving: OTA13700_UITLEG, sim: { device: "SUBCKT", name: "OTA13700" }, simModel: OTA13700_MODEL } };
  for (const k of [1, 2, 3, 4]) v.elements[`${pre}:U${k}`].data.definitie = naarDefinitie(did);
  return v;
}

/**
 * Een phaser met JFET's, naar het idee van de MXR Phase 90: vier allpass-trappen, elk een opamp,
 * een condensator en een JFET als regelbare weerstand naar aarde (uit = 2·P − in, met
 * f = 1 / (2π · Rds · C)). De weerstand van een JFET hangt af van de spanning op zijn gate: dicht
 * bij de afknijpspanning (Vto, −0,6 V voor de J201) is hij groot, bij 0 V klein. De LFO (de
 * oscillator, langzaam) en P2 (het midden) sturen de gates via een deler met een voorspanning;
 * per gate 470k, zoals in het origineel. De ingang gaat via een deler (47k / 4,7k) naar ongeveer 90 mV: groter maakt de
 * JFET-weerstand ongelijk over een periode. Model J201 (CC-SPICE 13-12): Beta 1,304m, Vto −0,5952.
 * Anders dan de Phase 90: ±15 V met ideale opamps, geen terugkoppeling (resonantie).
 */
function bouwPhaserJfet() {
  const pre = "vb:phaser-jfet";
  const lab = (naam, ...voorkomens) => ({ naam, soort: "net", voorkomens: voorkomens.map(([op, ...aan]) => ({ op, aan })) });
  const onderdelen = [];
  const netten = [];
  const labels = new Map();
  const label = (naam, op, ...aan) => {
    if (!labels.has(naam)) labels.set(naam, []);
    labels.get(naam).push([op, ...aan]);
  };
  const aardes = [];
  const trap = (k, x, y, van) => {
    onderdelen.push(
      [`RI${k}`, "weerstand", "10k", x + 3, y],
      [`RF${k}`, "weerstand", "10k", x + 13, y - 4],
      [`A${k}`, "opamp", "", x + 13, y + 2],
      [`C${k}`, "condensator", "47n", x + 3, y + 8],
      [`Q${k}`, "njfet", "J201", x + 9, y + 13],
      [`RG${k}`, "weerstand", "470k", x, y + 14],
    );
    netten.push(net("", [x + 8, y], `RI${k}.2`, `A${k}.−`, [`RF${k}.1`, [x + 8, y - 4]]));
    label(van, [x - 2, y], `RI${k}.1`);
    label(van, [x - 2, y + 8], `C${k}.1`);
    label(`F${k}`, [x + 20, y + 2], `A${k}.uit`, [`RF${k}.2`, [x + 20, y - 4]]);
    label(`P${k}`, [x + 7, y + 4], `A${k}.+`);
    label(`P${k}`, [x + 10, y + 8], `C${k}.2`, `Q${k}.D`);
    label("VG", [x - 5, y + 14], `RG${k}.1`);
    netten.push(net("", [x + 4, y + 14], `RG${k}.2`, [`Q${k}.G`, [x + 4, y + 13.8]]));
    aardes.push(`Q${k}.S`);
  };
  trap(1, 8, 8, "IN2");
  trap(2, 40, 8, "F1");
  trap(3, 8, 34, "F2");
  trap(4, 40, 34, "F3");
  // De ingang via een deler naar ongeveer 90 mV, en de menging van droog (IN2) en nat (F4).
  onderdelen.push(
    ["IN", "aansluiting", "", 72, 6],
    ["RV1", "weerstand", "47k", 78, 6],
    ["RV2", "weerstand", "4.7k", 83, 11, { rot: 90 }],
    ["RM1", "weerstand", "10k", 80, 20],
    ["RM2", "weerstand", "10k", 80, 24],
    ["UIT", "aansluiting", "", 92, 22, { rot: 180 }],
  );
  netten.push(net("", [75, 6], "IN.1", "RV1.1"), net("", [86, 22], "RM1.2", "RM2.2", "UIT.1"));
  label("IN2", [83, 6], "RV1.2", "RV2.1");
  label("IN2", [76, 20], "RM1.1");
  label("F4", [76, 24], "RM2.1");
  aardes.push("RV2.2");
  // De LFO, zoals in de phaser met OTA's.
  const Y = 66;
  onderdelen.push(
    ["R51", "weerstand", "22k", 12, Y - 2],
    ["P1", "potmeter", "1M", 20, Y - 2],
    ["C51", "condensator", "1µ", 30, Y - 8],
    ["A5", "opamp", "", 30, Y],
    ["R52", "weerstand", "10k", 42, Y],
    ["R53", "weerstand", "20k", 52, Y - 10],
    ["U5", "lm311", "LM311", 52, Y + 1],
    ["R54", "weerstand", "4.7k", 60, Y - 3, { rot: 90 }],
  );
  netten.push(
    net("", [16, Y - 2], "R51.2", "P1.1", ["P1.loper", [20, Y - 6], [16, Y - 6]]),
    net("", [24, Y - 2], "P1.2", "A5.−", ["C51.1", [24, Y - 8]]),
    net("", [46, Y], "R52.2", "U5.IN+", ["R53.1", [46, Y - 10]]),
    voedingBij("-15V", [49, Y + 7], "U5.GND"),
    voedingBij("-15V", [56, Y + 7], "U5.V-"),
    voeding("+15V", "R54.1", "U5.V+"),
    aardeBij([45, Y + 4], "U5.IN-"),
  );
  label("LFO", [37, Y], "A5.uit", ["C51.2", [37, Y - 8]], "R52.1");
  label("SQ", [60, Y + 2], "U5.OUT", "R54.2");
  label("SQ", [57, Y - 10], "R53.2");
  label("SQ", [6, Y - 2], "R51.1");
  aardes.push("A5.+");
  // De gates: VG = deler van de LFO (220k), het midden (P2 via 220k) en een voorspanning (150k
  // naar −15 V), naar aarde (4,7k). In het midden van P2 is VG ongeveer −0,44 V; P2 verschuift dat
  // over de hele draaiweg maar ±0,3 V (met 47k was het ±1,2 V, en lag VG al bij een tiende draaien
  // geheel onder de afknijpspanning). C61 (1µ, τ ≈ 4 ms) strijkt de stapjes van P2 glad: zonder die
  // springt VG bij elke beweging in één monster, en dicht bij afknijpen is dat een tik.
  const X = 74;
  onderdelen.push(
    ["P2", "potmeter", "10k", X, Y + 8],
    ["R61", "weerstand", "220k", X + 6, Y - 2],
    ["R62", "weerstand", "220k", X + 6, Y + 2],
    ["R63", "weerstand", "4.7k", X + 12, Y + 5, { rot: 90 }],
    ["R64", "weerstand", "150k", X + 16, Y + 5, { rot: 90 }],
    ["C61", "condensator", "1µ", X + 20, Y + 5, { rot: 90 }],
  );
  label("LFO", [X + 1, Y - 2], "R61.1");
  netten.push(net("", [X, Y + 2], "R62.1", ["P2.loper", [X, Y + 4]]), voeding("+15V", "P2.2"), voeding("-15V", "P2.1"));
  label("VG", [X + 12, Y], "R61.2", ["R62.2", [X + 10, Y + 2], [X + 10, Y]], "R63.1", ["R64.1", [X + 16, Y]], ["C61.1", [X + 20, Y]]);
  netten.push(voeding("-15V", "R64.2"));
  aardes.push("R63.2", "C61.2");
  netten.push(...[...labels].map(([naam, vk]) => lab(naam, ...vk)), aarde(...aardes));
  const v = bouwSchakeling({
    id: "phaser-jfet",
    naam: "Phaser met JFET's",
    rubriek: "Transistorschakelingen",
    beschrijving:
      "Naar het idee van de MXR Phase 90: vier allpass-trappen met een JFET als regelbare weerstand, en een langzame oscillator die de gates laat zwaaien. Gemengd met het droge signaal schuiven twee dalen heen en weer. P1 zet de snelheid, P2 het midden (rond het midden van P2 werkt hij; aan de randen staan de JFET's dicht of helemaal open). Zet een toon op IN en luister naar UIT.",
    onderdelen,
    netten,
    notities: [[72, 30, 24, "P1 = snelheid, P2 = midden. Toon op IN, luister naar UIT."]],
  });
  const did = `${pre}:def:J201`;
  v.elements[did] = { id: did, naam: "J201", elementType: "onderdeeldefinitie", compartimenten: [], data: { beschrijving: "N-kanaal-JFET J201 (model van CC-SPICE, 13-12).", sim: { device: "NJFET", name: "J201" }, simModel: ".model J201 NJF(Beta=1.304m Vto=-0.5952 Lambda=2.5m Rd=1 Rs=1 Is=114.5f)" } };
  for (const k of [1, 2, 3, 4]) v.elements[`${pre}:Q${k}`].data.definitie = naarDefinitie(did);
  return v;
}

/**
 * Een envelop (ADSR) van losse onderdelen. De spanning op C2 is de omhullende; A2 buffert haar naar
 * ENV. GATE is de poort (0 of 15 V): de simulatie zet er een bron op (een toets in de zijbalk of
 * een midi-keyboard); zonder trekt R13 haar naar 0.
 * - De grendel U1 (LM311, uitgang Q 0 of 15 V) beslist over de aanval; A3 buffert Q, zodat de
 *   aanval de grendel niet belast (en de drempel niet laat zakken). De opgaande flank van GATE
 *   tikt via C1 de plus-ingang P omhoog; Q gaat hoog en houdt P via R1/R2 op 10 V. C2 laadt via D2,
 *   R5 en P1 (attack) op tot 10 V; dan klapt U1 om, Q wordt 0 en P zakt (R3 naar −15 V) onder C2:
 *   de grendel blijft dicht zolang de poort hoog is. Valt de poort, dan klemt D1 P ook laag.
 * - Decay en sustain: C2 loopt via R6, P2 (decay) en D3 terug naar de sustain-spanning uit A1 (P3,
 *   0 tot 10 V). Tijdens de aanval trekt D4 de ingang van A1 naar Q, zodat D3 dan dicht is.
 * - Release: valt de poort, dan zet T1 (omkeerder) T2 open en loopt C2 via R9 en P4 leeg naar 0.
 * Tijden met C2 = 1µ: aanval ongeveer 1 ms tot 1 s, decay en release tot 2 s. P1, P2 en P4 zijn
 * regelbare weerstanden (loper aan het tweede pootje): rechtsom langer.
 */
function envelopDelen() {
  const lab = (naam, ...voorkomens) => ({ naam, soort: "net", voorkomens: voorkomens.map(([op, ...aan]) => ({ op, aan })) });
  const labels = new Map();
  const label = (naam, op, ...aan) => {
    if (!labels.has(naam)) labels.set(naam, []);
    labels.get(naam).push([op, ...aan]);
  };
  const onderdelen = [
    ["GATE", "aansluiting", "", 2, 12],
    ["R13", "weerstand", "100k", 6, 18, { rot: 90 }],
    ["C1", "condensator", "10n", 12, 12],
    ["D1", "diode", "1N4148", 12, 6, { rot: 180 }],
    ["R1", "weerstand", "10k", 22, 4],
    ["R2", "weerstand", "20k", 18, 18, { rot: 90 }],
    ["R3", "weerstand", "1M", 22, 18, { rot: 90 }],
    ["U1", "lm311", "LM311", 30, 13],
    ["R4", "weerstand", "1k", 38, 9, { rot: 90 }],
    ["A3", "opamp", "", 40, 20],
    ["D2", "diode", "1N4148", 44, 14],
    ["R5", "weerstand", "1k", 50, 14],
    ["P1", "potmeter", "1M", 57, 14, { functie: "attack" }],
    ["C2", "condensator", "1µ", 64, 20, { rot: 90 }],
    ["A2", "opamp", "", 74, 13],
    ["ENV", "aansluiting", "", 84, 13, { rot: 180 }],
    ["R6", "weerstand", "1k", 50, 28],
    ["P2", "potmeter", "2M", 57, 28, { functie: "decay" }],
    ["D3", "diode", "1N4148", 44, 28, { rot: 180 }],
    ["A1", "opamp", "", 34, 30],
    ["R8", "weerstand", "10k", 24, 28],
    ["D4", "diode", "1N4148", 24, 24],
    ["P3", "potmeter", "10k", 14, 34, { rot: 90, functie: "sustain" }],
    ["R7", "weerstand", "6.8k", 14, 26, { rot: 90 }],
    ["R9", "weerstand", "1k", 50, 40],
    ["P4", "potmeter", "2M", 57, 40, { functie: "release" }],
    ["T2", "npn", "BC547", 44, 46],
    ["R11", "weerstand", "47k", 36, 46],
    ["T1", "npn", "BC547", 28, 46],
    ["R10", "weerstand", "47k", 20, 46],
    ["R12", "weerstand", "10k", 32, 40, { rot: 90 }],
  ];
  // De poort
  label("GATE", [6, 12], "GATE.1", "C1.1", "R13.1");
  label("GATE", [8, 6], "D1.K");
  label("GATE", [15, 46], "R10.1");
  // De grendel
  label("P", [20, 12], "C1.2", "U1.IN+");
  label("P", [17, 6], "D1.A");
  label("P", [20, 15], "R2.1", "R3.1");
  label("P", [17, 4], "R1.1");
  label("Q", [27, 4], "R1.2");
  label("Q", [38, 14], "U1.OUT", "R4.2");
  label("Q", [34, 22], "A3.+");
  label("QB", [42, 11], "D2.A");
  label("QB", [46, 20], "A3.uit", ["A3.−", [36, 16], [46, 16]]);
  label("QB", [20, 24], "D4.A");
  // De omhullende op C2
  label("VC", [64, 14], "P1.2", ["P1.loper", [57, 10], [64, 10]], "C2.1", ["A2.+", [67, 15], [67, 14]]);
  label("VC", [23, 14], "U1.IN-");
  label("VC", [62, 28], "P2.2", ["P2.loper", [57, 24], [62, 24]]);
  label("VC", [62, 40], "P4.2", ["P4.loper", [57, 36], [62, 36]]);
  // Sustain
  label("SV", [14, 30], "R7.2", "P3.1");
  label("SI", [28, 28], "R8.2", "D4.K", ["A1.+", [28, 32]]);
  label("SB", [40, 30], "A1.uit", "D3.K", ["A1.−", [30, 26], [40, 26]]);
  // Release
  label("NG", [33, 43], "T1.C", "R12.2", "R11.1");
  // Uitgang
  label("ENV", [81, 13], "A2.uit", "ENV.1", ["A2.−", [70, 9], [81, 9]]);
  const netten = [
    net("", [46, 14], "D2.K", "R5.1"),
    net("", [53, 14], "R5.2", "P1.1"),
    net("", [46, 28], "D3.A", "R6.1"),
    net("", [53, 28], "R6.2", "P2.1"),
    net("", [45, 40], "R9.1", "T2.C"),
    net("", [53, 40], "R9.2", "P4.1"),
    net("", [21, 34], "P3.loper", "R8.1"),
    net("", [24, 46], "R10.2", "T1.B"),
    net("", [40, 46], "R11.2", "T2.B"),
    voeding("+15V", "R4.1", "U1.V+", "R7.1", "R12.1"),
    voedingBij("-15V", [33, 19], "U1.V-"),
    voeding("-15V", "R3.2"),
    aarde("R13.2", "R2.2", "U1.GND", "C2.2", "P3.2", "T1.E", "T2.E"),
    ...[...labels].map(([naam, vk]) => lab(naam, ...vk)),
  ];
  return { onderdelen, netten };
}

function bouwEnvelop() {
  const { onderdelen, netten } = envelopDelen();
  return bouwSchakeling({
    id: "envelop",
    naam: "Envelop (ADSR)",
    rubriek: "Synthesizer",
    beschrijving:
      "Een ADSR-envelop van losse onderdelen: een LM311 als grendel voor de aanval, een condensator die oplaadt en weer leegloopt, twee transistors voor de release. GATE is de poort (0 of 15 V), ENV de omhullende (0 tot 10 V). P1 = attack, P2 = decay, P3 = sustain, P4 = release. Speel met de toets of een midi-keyboard en kijk naar ENV.",
    onderdelen,
    netten,
    notities: [[66, 30, 24, "P1 = attack, P2 = decay, P3 = sustain, P4 = release. GATE = poort, ENV = omhullende."]],
  });
}

/** Verschuift onderdelen en netten (uit een `…Delen()`) over dx, dy rastereenheden. */
function verschuif({ onderdelen, netten }, dx, dy) {
  const p = (xy) => (Array.isArray(xy) ? [xy[0] + dx, xy[1] + dy] : xy);
  return {
    onderdelen: onderdelen.map(([ref, soort, waarde, x, y, ...rest]) => [ref, soort, waarde, x + dx, y + dy, ...rest]),
    netten: netten.map((n) => ({
      ...n,
      voorkomens: n.voorkomens.map((vk) => ({ op: vk.op ? p(vk.op) : vk.op, aan: vk.aan.map((a) => (Array.isArray(a) ? [a[0], ...a.slice(1).map(p)] : a)) })),
    })),
  };
}

/**
 * Een complete stem: CV en GATE van buiten (de simulatie zet er een bron op: een toets of een
 * midi-keyboard), een VCO met een exponentiële omzetter (1 V per octaaf), het 12 dB-filter, en een
 * VCA die de envelop (ADSR) volgt.
 * - De omzetter: twee PNP-transistors (Q1, Q2) met de emitters samen. A5 houdt de collectorstroom
 *   van Q1 op de referentie (15 V / R25, ongeveer 68 µA); Q2 levert dan Iref · e^(V(B1)/VT). R21
 *   en R22 + P5 delen CV naar ongeveer 18 mV per volt (VT · ln 2): elke volt een octaaf. P5 is de
 *   schaal (V/oct), P6 via R23 de grove stemming. De stroom van Q2 gaat naar IABC van de VCO.
 * - De VCO: de OTA-oscillator uit de sequencer; f = Iabc / (2 · C3 · 15 V), met CV = 0 rond 260 Hz.
 * - Het filter: de Sallen-Key uit "Laagdoorlaatfilter 12 dB" (P7 dubbel = afsnijfrequentie,
 *   P8 = resonantie), op het blok van de VCO.
 * - De VCA: de OTA uit "VCA met een omhullende"; A8 maakt van de envelop 2 · ENV − 15 V, zodat de
 *   stroom in IABC (via R47) pas boven ongeveer 0,6 V begint: in rust is de VCA dicht.
 * - De envelop: het voorbeeld "Envelop (ADSR)", onderdelen met dezelfde namen (P1–P4 = ADSR).
 * De omzetter is niet geijkt: de schaal (R22 + P5) en de basisstroom van Q1 geven een kleine fout
 * per octaaf, zoals bij een echte stem; ijken hoort bij de simulatie.
 */
function bouwStem() {
  const pre = "vb:stem";
  const lab = (naam, ...voorkomens) => ({ naam, soort: "net", voorkomens: voorkomens.map(([op, ...aan]) => ({ op, aan })) });
  const labels = new Map();
  const label = (naam, op, ...aan) => {
    if (!labels.has(naam)) labels.set(naam, []);
    labels.get(naam).push([op, ...aan]);
  };
  const aardes = [];
  // ── De exponentiële omzetter ──
  const onderdelen = [
    ["CV", "aansluiting", "", 2, 14],
    ["R21", "weerstand", "100k", 9, 14],
    ["R22", "weerstand", "1.5k", 15, 20, { rot: 90 }],
    ["P5", "potmeter", "500", 15, 27, { rot: 90, functie: "schaal" }],
    ["P6", "potmeter", "100k", 9, 4, { functie: "stemming" }],
    ["R23", "weerstand", "1M", 17, 8, { rot: 90 }],
    ["Q1", "pnp", "BC557", 22, 14],
    ["Q2", "pnp", "BC557", 34, 14, { spiegel: true }],
    ["A5", "opamp", "", 30, 26],
    ["R24", "weerstand", "4.7k", 38, 22, { rot: 90 }],
    ["R25", "weerstand", "220k", 22, 24, { rot: 90 }],
  ];
  const netten = [
    net("", [5, 14], "CV.1", "R21.1"),
    net("", [15, 14], "R21.2", "Q1.B", "R22.1", ["R23.2", [17, 12], [15, 12]]),
    net("", [15, 24], "R22.2", "P5.1", ["P5.loper", [18, 24]]),
    net("", [17, 1], "P6.loper", "R23.1"),
    net("", [33, 19], ["Q1.E", [23, 19]], "Q2.E", "R24.1"),
    net("", [38, 26], "A5.uit", "R24.2"),
    voeding("+15V", "P6.1"),
    voeding("-15V", "P6.2", "R25.2"),
  ];
  label("X", [25, 11], "Q1.C");
  label("X", [24, 21], "R25.1", ["A5.−", [24, 24]]);
  label("IEXP", [33, 9], "Q2.C");
  aardes.push("P5.2", "A5.+", "Q2.B");
  // ── De VCO (zoals in de sequencer) ──
  const X = 42, Y = 14;
  onderdelen.push(
    ["U3", "ota", "LM13700", X + 18, Y + 1],
    ["R71", "weerstand", "100k", X + 6, Y + 6],
    ["R72", "weerstand", "1k", X + 11, Y + 11, { rot: 90 }],
    ["C3", "condensator", "10n", X + 26, Y + 7, { rot: 90 }],
    ["A4", "opamp", "", X + 32, Y],
    ["R73", "weerstand", "10k", X + 42, Y - 2],
    ["R74", "weerstand", "20k", X + 52, Y - 10],
    ["U4", "lm311", "LM311", X + 52, Y + 1],
    ["R75", "weerstand", "4.7k", X + 60, Y - 3, { rot: 90 }],
  );
  netten.push(
    net("", [X + 26, Y + 2], "U3.OUT", "C3.1", ["A4.+", [X + 26, Y + 2]]),
    net("", [X + 11, Y + 6], "R71.2", "R72.1", ["U3.IN-", [X + 11, Y + 2]]),
    net("", [X + 46, Y], "R73.2", "U4.IN+", ["R74.1", [X + 46, Y - 10]]),
    voedingBij("-15V", [X + 24, Y + 7], "U3.V-"),
    voedingBij("-15V", [X + 49, Y + 7], "U4.GND"),
    voedingBij("-15V", [X + 56, Y + 7], "U4.V-"),
    voeding("+15V", "R75.1", "U4.V+"),
    aardeBij([X + 45, Y + 4], "U4.IN-"),
    aardeBij([X + 11, Y - 2], "U3.IN+"),
  );
  label("IEXP", [X + 17, Y + 8], "U3.IABC");
  label("TRI", [X + 38, Y - 2], "A4.uit", ["A4.−", [X + 28, Y - 2], [X + 28, Y - 5], [X + 38, Y - 5]], "R73.1");
  label("SQV", [X + 64, Y + 2], "U4.OUT", "R75.2");
  label("SQV", [X + 57, Y - 10], "R74.2");
  label("SQV", [X + 1, Y + 6], "R71.1");
  aardes.push("R72.2", "C3.2");
  // ── De stuurspanning van het filter: een tweede exponentiële omzetter (zoals die van de VCO) ──
  // Op de basis van Q3 komen samen: CUTOFF via R81 (1 V per octaaf), de knop P7 via R83 (ruim
  // drie octaven op en neer) en, met S1 dicht, de stroom van de LFO-VCA (U9). De stroom van Q4 gaat
  // naar de twee IABC-ingangen van het filter, elk de helft (R88 en R89: de twee ingangen staan op
  // dezelfde spanning, de weerstanden verdelen de stroom).
  const G = 34;
  onderdelen.push(
    ["CUTOFF", "aansluiting", "", 2, 14 + G],
    ["R81", "weerstand", "82k", 9, 14 + G],
    ["R82", "weerstand", "1.5k", 15, 20 + G, { rot: 90 }],
    ["P7", "potmeter", "100k", 9, 4 + G, { functie: "cutoff" }],
    ["R83", "weerstand", "330k", 17, 8 + G, { rot: 90 }],
    ["Q3", "pnp", "BC557", 22, 14 + G],
    ["Q4", "pnp", "BC557", 34, 14 + G, { spiegel: true }],
    ["A12", "opamp", "", 30, 26 + G],
    ["R84", "weerstand", "4.7k", 38, 22 + G, { rot: 90 }],
    ["R85", "weerstand", "220k", 22, 24 + G, { rot: 90 }],
    ["R88", "weerstand", "1k", 50, 8 + G],
    ["R89", "weerstand", "1k", 50, 12 + G],
  );
  netten.push(
    net("", [5, 14 + G], "CUTOFF.1", "R81.1"),
    net("", [17, 1 + G], "P7.loper", "R83.1"),
    net("", [33, 19 + G], ["Q3.E", [23, 19 + G]], "Q4.E", "R84.1"),
    net("", [38, 26 + G], "A12.uit", "R84.2"),
    voeding("+15V", "P7.1"),
    voeding("-15V", "P7.2", "R85.2"),
  );
  label("XF", [25, 11 + G], "Q3.C");
  label("XF", [24, 21 + G], "R85.1", ["A12.−", [24, 24 + G]]);
  label("IFILT", [33, 9 + G], "Q4.C");
  label("IFILT", [45, 8 + G], "R88.1", ["R89.1", [45, 12 + G]]);
  label("IAB1", [55, 8 + G], "R88.2");
  label("IAB2", [55, 12 + G], "R89.2");
  label("BF", [15, 14 + G], "R81.2", "Q3.B", "R82.1", ["R83.2", [17, 12 + G], [15, 12 + G]]);
  aardes.push("R82.2", "A12.+", "Q4.B");
  // ── Het filter van de MS-20 (zie "Filter van de MS-20"), op het blok van de VCO ──
  // De ingang via 47k in plaats van 10k: het blok is ±15 V. P8 = resonantie.
  const M = 124;
  onderdelen.push(
    ["R51", "weerstand", "47k", M + 8, 12],
    ["R52", "weerstand", "220", M + 13, 17, { rot: 90 }],
    ["U6", "ota", "LM13700", M + 23, 13],
    ["C6", "condensator", "2.2n", M + 31, 19, { rot: 90 }],
    ["A9", "opamp", "", M + 37, 12],
    ["R53", "weerstand", "10k", M + 46, 17, { rot: 90 }],
    ["R54", "weerstand", "220", M + 46, 25, { rot: 90 }],
    ["R55", "weerstand", "10k", M + 8, 32],
    ["R56", "weerstand", "220", M + 13, 37, { rot: 90 }],
    ["U7", "ota", "LM13700", M + 23, 33],
    ["C7", "condensator", "2.2n", M + 31, 39, { rot: 90 }],
    ["A10", "opamp", "", M + 37, 32],
    ["R57", "weerstand", "10k", M + 46, 37, { rot: 90 }],
    ["R58", "weerstand", "220", M + 46, 45, { rot: 90 }],
    ["R59", "weerstand", "39k", M + 8, 56],
    ["P8", "potmeter", "47k", M + 17, 56, { rot: 180, functie: "resonantie" }],
    ["A11", "opamp", "", M + 30, 54],
    ["R60", "weerstand", "10k", M + 50, 54],
    ["D5", "diode", "1N4148", M + 46, 58],
    ["D7", "diode", "1N4148", M + 50, 58],
    ["D9", "diode", "1N4148", M + 54, 58],
    ["D6", "diode", "1N4148", M + 46, 61, { rot: 180 }],
    ["D8", "diode", "1N4148", M + 50, 61, { rot: 180 }],
    ["D10", "diode", "1N4148", M + 54, 61, { rot: 180 }],
    ["R61", "weerstand", "3.3k", M + 60, 59, { rot: 90 }],
  );
  netten.push(
    net("", [M + 13, 12], "R51.2", "R52.1", "U6.IN+"),
    net("", [M + 31, 14], "U6.OUT", "C6.1", "A9.+"),
    net("", [M + 13, 32], "R55.2", "R56.1", "U7.IN+"),
    net("", [M + 31, 34], "U7.OUT", "C7.1", "A10.+"),
    net("", [M + 12, 56], "R59.2", "P8.2"),
    net("", [M + 24, 56], ["P8.loper", [M + 17, 62], [M + 24, 62]], "A11.+"),
    net("", [M + 48, 58], "D5.K", "D7.A", "D6.A", "D8.K"),
    net("", [M + 52, 58], "D7.K", "D9.A", "D8.A", "D10.K"),
    voedingBij("-15V", [M + 28, 20], "U6.V-"),
    voedingBij("-15V", [M + 28, 40], "U7.V-"),
    aardeBij([M + 20, 59], "P8.1"),
  );
  label("SQV", [M + 3, 12], "R51.1");
  label("V2B", [M + 44, 12], "A9.uit", ["A9.−", [M + 32, 10], [M + 32, 8], [M + 44, 8]], "R53.1");
  label("V2B", [M + 3, 32], "R55.1");
  label("FB1", [M + 46, 22], "R53.2", "R54.1");
  label("FB1", [M + 15, 14], "U6.IN-");
  label("RES", [M + 31, 23], "C6.2");
  label("RES", [M + 38, 54], "A11.uit");
  label("RES", [M + 44, 54], "R60.1", "D5.A", "D6.K");
  label("FILT", [M + 44, 32], "A10.uit", ["A10.−", [M + 32, 30], [M + 32, 28], [M + 44, 28]], "R57.1");
  label("FILT", [M + 3, 56], "R59.1");
  label("FB2", [M + 46, 42], "R57.2", "R58.1");
  label("FB2", [M + 15, 34], "U7.IN-");
  label("RG", [M + 24, 52], "A11.−");
  label("RG", [M + 56, 54], "R60.2", "D9.K", "D10.A", "R61.1");
  label("IAB1", [M + 22, 20], "U6.IABC");
  label("IAB2", [M + 22, 40], "U7.IABC");
  aardes.push("R52.2", "R54.2", "R56.2", "R58.2", "C7.2", "R61.2");
  // ── De LFO (zoals in de phaser) en een VCA voor zijn diepte ──
  // A13 en U8: driehoek (±7,5 V) en blok; P9 = snelheid (ongeveer 0,5 tot 20 Hz). U9 versterkt de
  // driehoek met de stroom in IABC; A14 maakt van MOD (0–5 V, het mod wheel) VM = 2 · MOD − 15 V,
  // zodat de stroom (via R98) pas boven ongeveer 0,6 V begint; R101 houdt MOD laag als er niets op zit. De uitgang van U9 is een stroom: met S1
  // dicht gaat hij naar de basis van Q3 (tot ongeveer twee octaven op en neer), R87 houdt hem anders laag.
  const L = 124, K = 80;
  onderdelen.push(
    ["R91", "weerstand", "22k", L + 4, K - 2],
    ["P9", "potmeter", "1M", L + 12, K - 2, { functie: "LFO-snelheid" }],
    ["C9", "condensator", "1µ", L + 22, K - 8],
    ["A13", "opamp", "", L + 22, K],
    ["R92", "weerstand", "10k", L + 34, K],
    ["R93", "weerstand", "20k", L + 44, K - 10],
    ["U8", "lm311", "LM311", L + 44, K + 1],
    ["R94", "weerstand", "4.7k", L + 52, K - 3, { rot: 90 }],
    ["R95", "weerstand", "100k", L + 6, K + 16],
    ["R96", "weerstand", "470", L + 11, K + 21, { rot: 90 }],
    ["R97", "weerstand", "470", L + 14, K + 23, { rot: 90 }],
    ["U9", "ota", "LM13700", L + 21, K + 17],
    ["R87", "weerstand", "10k", L + 29, K + 23, { rot: 90 }],
    ["S1", "schakelaar", "", L + 36, K + 16, { functie: "LFO naar filter" }],
    ["MOD", "aansluiting", "", L + 2, K + 36],
    ["R99", "weerstand", "10k", L + 4, K + 32],
    ["R100", "weerstand", "10k", L + 14, K + 29],
    ["A14", "opamp", "", L + 14, K + 34],
    ["R98", "weerstand", "220k", L + 24, K + 34],
    ["R101", "weerstand", "100k", L + 8, K + 40, { rot: 90 }],
  );
  netten.push(
    net("", [L + 8, K - 2], "R91.2", "P9.1", ["P9.loper", [L + 12, K - 6], [L + 8, K - 6]]),
    net("", [L + 16, K - 2], "P9.2", "A13.−", ["C9.1", [L + 16, K - 8]]),
    net("", [L + 38, K], "R92.2", "U8.IN+", ["R93.1", [L + 38, K - 10]]),
    net("", [L + 11, K + 16], "R95.2", "R96.1", "U9.IN+"),
    net("", [L + 14, K + 18], "U9.IN-", "R97.1"),
    net("", [L + 29, K + 18], "U9.OUT", "R87.1", "S1.1"),
    net("", [L + 8, K + 36], "MOD.1", "A14.+", "R101.1"),
    net("", [L + 8, K + 32], "R99.2", "A14.−", ["R100.1", [L + 8, K + 29]]),
    net("", [L + 20, K + 34], "A14.uit", "R98.1", ["R100.2", [L + 20, K + 29]]),
    voedingBij("-15V", [L + 41, K + 7], "U8.GND"),
    voedingBij("-15V", [L + 48, K + 7], "U8.V-"),
    voedingBij("-15V", [L + 26, K + 23], "U9.V-"),
    voeding("+15V", "R94.1", "U8.V+", "R99.1"),
    aardeBij([L + 37, K + 4], "U8.IN-"),
  );
  label("LFO", [L + 29, K], "A13.uit", ["C9.2", [L + 29, K - 8]], "R92.1");
  label("LFO", [L + 1, K + 16], "R95.1");
  label("SQL", [L + 52, K + 2], "U8.OUT", "R94.2");
  label("SQL", [L + 49, K - 10], "R93.2");
  label("SQL", [L - 2, K - 2], "R91.1");
  label("IFOFF", [L + 20, K + 24], "U9.IABC");
  label("IFOFF", [L + 29, K + 34], "R98.2");
  label("BF", [L + 41, K + 16], "S1.2");
  aardes.push("A13.+", "R96.2", "R97.2", "R87.2", "R101.2");
  // ── De VCA ──
  const V = 70, W = 26;
  onderdelen.push(
    ["R41", "weerstand", "100k", V + 8, 16 + W],
    ["R42", "weerstand", "2.2k", V + 13, 21 + W, { rot: 90 }],
    ["R43", "weerstand", "470", V + 16, 23 + W, { rot: 90 }],
    ["U5", "ota", "LM13700", V + 23, 17 + W],
    ["R44", "weerstand", "15k", V + 31, 23 + W, { rot: 90 }],
    ["A7", "opamp", "", V + 37, 16 + W],
    ["UIT", "aansluiting", "", V + 49, 16 + W, { rot: 180 }],
    ["A8", "opamp", "", V + 10, 61],
    ["R45", "weerstand", "10k", V, 59],
    ["R46", "weerstand", "10k", V + 10, 56],
    ["R47", "weerstand", "33k", V + 20, 61],
  );
  netten.push(
    net("", [V + 13, 16 + W], "R41.2", "R42.1", "U5.IN+"),
    net("", [V + 16, 18 + W], "U5.IN-", "R43.1"),
    net("", [V + 31, 18 + W], "U5.OUT", "R44.1", "A7.+"),
    net("", [V + 44, 16 + W], "A7.uit", "UIT.1", ["A7.−", [V + 32, 14 + W], [V + 32, 12 + W], [V + 44, 12 + W]]),
    voedingBij("-15V", [V + 28, 23 + W], "U5.V-"),
    voeding("+15V", "R45.1"),
  );
  label("FILT", [V + 4, 16 + W], "R41.1");
  label("VI", [V + 22, 24 + W], "U5.IABC");
  aardes.push("R42.2", "R43.2", "R44.2");
  // A8: VI = 2 · ENV − 15 V; via R47 naar IABC (die ingang ligt op −13,8 V).
  netten.push(
    net("", [V + 4, 59], "R45.2", "A8.−", ["R46.1", [V + 4, 56]]),
    net("", [V + 16, 61], "A8.uit", "R47.1", ["R46.2", [V + 16, 56]]),
  );
  label("ENV", [V + 4, 63], "A8.+");
  label("VI", [V + 25, 61], "R47.2");
  // ── De envelop, onder de rest ──
  const env = verschuif(envelopDelen(), 0, 64);
  onderdelen.push(...env.onderdelen);
  netten.push(...env.netten);
  netten.push(...[...labels].map(([naam, vk]) => lab(naam, ...vk)), aarde(...aardes));
  const v = bouwSchakeling({
    id: "stem",
    naam: "Stem: VCO, filter, VCA en envelop",
    rubriek: "Synthesizer",
    beschrijving:
      "Een complete stem om te bespelen: CV zet de toonhoogte (1 V per octaaf, 0 V is ongeveer C4), GATE start de envelop. Speel met de toets of een midi-keyboard en luister naar UIT. P1–P4 = attack, decay, sustain, release; P7 = filter, P8 = resonantie; P6 = stemming, P5 = schaal (V/oct).",
    onderdelen,
    netten,
    notities: [
      [2, 34, 30, "Omzetter: CV → stroom, 1 V per octaaf. P5 = schaal, P6 = stemming."],
      [100, 2, 24, "VCO: blok op SQV."],
      [100, 58, 24, "VCA: de envelop opent hem."],
    ],
  });
  const did = `${pre}:def:OTA13700`;
  v.elements[did] = { id: did, naam: "OTA13700", elementType: "onderdeeldefinitie", compartimenten: [], data: { beschrijving: OTA13700_UITLEG, sim: { device: "SUBCKT", name: "OTA13700" }, simModel: OTA13700_MODEL } };
  for (const u of ["U3", "U5", "U6", "U7", "U9"]) v.elements[`${pre}:${u}`].data.definitie = naarDefinitie(did);
  const dd = `${pre}:def:D1N4148`;
  v.elements[dd] = { id: dd, naam: "D1N4148", elementType: "onderdeeldefinitie", compartimenten: [], data: { beschrijving: "Signaaldiode 1N4148.", sim: { device: "D", name: "D1N4148" }, simModel: ".model D1N4148 D(IS=2.52n N=1.752 RS=0.568)" } };
  for (const d of ["D5", "D6", "D7", "D8", "D9", "D10"]) v.elements[`${pre}:${d}`].data.definitie = naarDefinitie(dd);
  return v;
}

/**
 * Een sequencer met vier stappen: een klok (de oscillator, langzaam), een decadeteller 4017 die na
 * vier stappen terug naar nul gaat (Q4 aan RESET), per stap een led en een potmeter, en een VCO met
 * een OTA die de stappen hoorbaar maakt.
 * - De klok schakelt tussen −15 en +15 V; een deler (10k / 10k naar +15 V) maakt er 0 tot 15 V van
 *   voor de 4017 (VDD 15 V). P5 zet het tempo (ongeveer 1 tot 10 stappen per seconde).
 * - De hoge uitgang Q0..Q3 zet 15 V op zijn potmeter; via een diode (OR) komt de stand op CV.
 * - A3 maakt van CV de stuurspanning VI = 2·CV − 15 V, zodat de stroom in IABC (via 100k, de
 *   ingang zit op −13,8 V) van nul tot ongeveer 270 µA loopt.
 * - De VCO: de OTA laadt C3 met ±Iabc (zijn ingang staat via de deler 100k / 1k vol uitgestuurd
 *   door het blok), A4 buffert de driehoek en U4 (LM311 met hysterese) keert om bij ±7,5 V.
 *   f = Iabc / (2 · C3 · 15 V): bij 270 µA ongeveer 900 Hz.
 */
function bouwSequencer() {
  const pre = "vb:sequencer";
  const lab = (naam, ...voorkomens) => ({ naam, soort: "net", voorkomens: voorkomens.map(([op, ...aan]) => ({ op, aan })) });
  const onderdelen = [];
  const netten = [];
  const labels = new Map();
  const label = (naam, op, ...aan) => {
    if (!labels.has(naam)) labels.set(naam, []);
    labels.get(naam).push([op, ...aan]);
  };
  const aardes = [];
  // ── De klok (zoals de oscillator, met 1µ) ──
  let Y = 12;
  onderdelen.push(
    ["R51", "weerstand", "47k", 12, Y - 2],
    ["P5", "potmeter", "470k", 20, Y - 2],
    ["C51", "condensator", "1µ", 30, Y - 8],
    ["A5", "opamp", "", 30, Y],
    ["R52", "weerstand", "10k", 42, Y],
    ["R53", "weerstand", "20k", 52, Y - 10],
    ["U5", "lm311", "LM311", 52, Y + 1],
    ["R54", "weerstand", "4.7k", 60, Y - 3, { rot: 90 }],
    ["R55", "weerstand", "10k", 64, Y + 6, { rot: 90 }],
    ["R56", "weerstand", "10k", 70, Y + 10],
  );
  netten.push(
    net("", [16, Y - 2], "R51.2", "P5.1", ["P5.loper", [20, Y - 6], [16, Y - 6]]),
    net("", [24, Y - 2], "P5.2", "A5.−", ["C51.1", [24, Y - 8]]),
    net("", [46, Y], "R52.2", "U5.IN+", ["R53.1", [46, Y - 10]]),
    voedingBij("-15V", [49, Y + 7], "U5.GND"),
    voedingBij("-15V", [56, Y + 7], "U5.V-"),
    voeding("+15V", "R54.1", "U5.V+", "R56.2"),
    aardeBij([45, Y + 4], "U5.IN-"),
  );
  label("TRIK", [37, Y], "A5.uit", ["C51.2", [37, Y - 8]], "R52.1");
  label("SQK", [60, Y + 2], "U5.OUT", "R54.2", "R55.1");
  label("SQK", [57, Y - 10], "R53.2");
  label("SQK", [6, Y - 2], "R51.1");
  label("CLK", [64, Y + 10], "R55.2", "R56.1");
  aardes.push("A5.+");
  // ── De teller ──
  onderdelen.push(["U1", "cd4017", "CD4017", 30, 40, { nc: ["Q5", "Q6", "Q7", "Q8", "Q9", "CO"] }]);
  label("CLK", [21, 30], "U1.CLK");
  label("Q4", [21, 34], "U1.RST");
  label("Q4", [39, 38], "U1.Q4");
  netten.push(voeding("+15V", "U1.VDD"), aardeBij([19, 32], "U1.CKEN"), aarde("U1.VSS"));
  [0, 1, 2, 3].forEach((i) => label(`Q${i}`, [39, 30 + 2 * i], `U1.Q${i}`));
  // ── De vier stappen: een led die laat zien welke stap speelt, en een potmeter met een diode ──
  [0, 1, 2, 3].forEach((i) => {
    const y = 28 + 8 * i, n = i + 1;
    onderdelen.push(
      [`P${n}`, "potmeter", "10k", 56, y, { spiegel: true }],
      [`D${n}`, "diode", "1N4148", 63, y - 3],
      [`R${n}`, "weerstand", "4.7k", 56, y + 4],
      [`L${n}`, "led", "groen", 63, y + 4],
    );
    label(`Q${i}`, [51, y], `P${n}.2`, ["R" + n + ".1", [51, y + 4]]);
    netten.push(net("", [56, y - 3 - 0.001 + 0.001], [`P${n}.loper`], `D${n}.A`), net("", [60, y + 4], `R${n}.2`, `L${n}.A`));
    label("CV", [67, y - 3], `D${n}.K`);
    aardes.push(`P${n}.1`, `L${n}.K`);
  });
  // ── CV naar de stroom in IABC ──
  onderdelen.push(
    ["R61", "weerstand", "100k", 74, 34, { rot: 90 }],
    ["A3", "opamp", "", 82, 30],
    ["R62", "weerstand", "10k", 78, 22, { rot: 90 }],
    ["R63", "weerstand", "10k", 83, 24],
    ["R64", "weerstand", "100k", 93, 30],
  );
  label("CV", [74, 32], "A3.+", "R61.1");
  netten.push(net("", [78, 26], "A3.−", "R62.2", ["R63.1", [78, 24]]), voeding("+15V", "R62.1"));
  label("VI", [88, 30], "A3.uit", ["R63.2", [88, 24]], "R64.1");
  label("IABC", [97, 30], "R64.2");
  aardes.push("R61.2");
  // ── De VCO ──
  Y = 66;
  onderdelen.push(
    ["U3", "ota", "LM13700", 18, Y + 1],
    ["R71", "weerstand", "100k", 6, Y + 6],
    ["R72", "weerstand", "1k", 11, Y + 11, { rot: 90 }],
    ["C3", "condensator", "10n", 26, Y + 7, { rot: 90 }],
    ["A4", "opamp", "", 32, Y],
    ["R73", "weerstand", "10k", 42, Y - 2],
    ["R74", "weerstand", "20k", 52, Y - 10],
    ["U4", "lm311", "LM311", 52, Y + 1],
    ["R75", "weerstand", "4.7k", 60, Y - 3, { rot: 90 }],
    ["UIT", "aansluiting", "", 70, Y + 2, { rot: 180 }],
  );
  netten.push(
    net("", [26, Y + 2], "U3.OUT", "C3.1", ["A4.+", [26, Y + 2]]),
    net("", [11, Y + 6], "R71.2", "R72.1", ["U3.IN-", [11, Y + 2]]),
    net("", [46, Y], "R73.2", "U4.IN+", ["R74.1", [46, Y - 10]]),
    voedingBij("-15V", [24, Y + 7], "U3.V-"),
    voedingBij("-15V", [49, Y + 7], "U4.GND"),
    voedingBij("-15V", [56, Y + 7], "U4.V-"),
    voeding("+15V", "R75.1", "U4.V+"),
    aardeBij([45, Y + 4], "U4.IN-"),
    aardeBij([11, Y - 2], "U3.IN+"),
  );
  label("IABC", [17, Y + 8], "U3.IABC");
  label("TRI", [38, Y - 2], "A4.uit", ["A4.−", [28, Y - 2], [28, Y - 5], [38, Y - 5]], "R73.1");
  label("SQV", [60, Y + 2], "U4.OUT", "R75.2", "UIT.1");
  label("SQV", [57, Y - 10], "R74.2");
  label("SQV", [1, Y + 6], "R71.1");
  aardes.push("R72.2", "C3.2");
  netten.push(...[...labels].map(([naam, vk]) => lab(naam, ...vk)), aarde(...aardes));
  const v = bouwSchakeling({
    id: "sequencer",
    naam: "Sequencer met vier stappen",
    rubriek: "Digitale schakelingen",
    beschrijving:
      "Een klok, een decadeteller 4017 die na vier stappen opnieuw begint, en per stap een led en een potmeter. De stand van de stap gaat via een diode naar een VCO met een OTA: elke stap een eigen toon. P1 tot P4 zetten de vier tonen, P5 het tempo. Luister naar UIT.",
    onderdelen,
    netten,
    notities: [[76, 40, 24, "P1–P4 = de vier tonen, P5 = tempo. Luister naar UIT."]],
  });
  const did = `${pre}:def:OTA13700`;
  v.elements[did] = { id: did, naam: "OTA13700", elementType: "onderdeeldefinitie", compartimenten: [], data: { beschrijving: OTA13700_UITLEG, sim: { device: "SUBCKT", name: "OTA13700" }, simModel: OTA13700_MODEL } };
  v.elements[`${pre}:U3`].data.definitie = naarDefinitie(did);
  return v;
}

/** Het project Schakeling — basisbibliotheek op app: daar staan de toestandsdiagrammen van 4xxx. */
export const BASISBIBLIOTHEEK = "9d415ea6-0d2a-4471-b8aa-9cb10b8ad49f";

/**
 * Een deler met een 4013 (Schakeling 1.37.0): de klok van de sequencer, en de twee flipflops van één
 * 4013 achter elkaar. Elke flipflop krijgt zijn eigen Q̄ op D en wisselt dus op elke opgaande flank:
 * de eerste deelt door 2, de tweede (geklokt door Q1) door 4. Twee leds: ÷2 en ÷4 (een led op de
 * klok zelf trekt de deler van de klok onder de drempel van de 4013).
 * De 4013 heeft een eigen definitie die naar zijn toestandsdiagram in de basisbibliotheek wijst
 * (gedrag-4013): de live motor rekent hem daaruit, ngspice uit het gedragsmodel.
 */
function bouwDeler4013() {
  const pre = "vb:deler-4013";
  const lab = (naam, ...voorkomens) => ({ naam, soort: "net", voorkomens: voorkomens.map(([op, ...aan]) => ({ op, aan })) });
  const onderdelen = [];
  const netten = [];
  const labels = new Map();
  const label = (naam, op, ...aan) => {
    if (!labels.has(naam)) labels.set(naam, []);
    labels.get(naam).push([op, ...aan]);
  };
  const aardes = [];
  // ── De klok (zoals de sequencer) ──
  const Y = 12;
  onderdelen.push(
    ["R51", "weerstand", "47k", 12, Y - 2],
    ["P5", "potmeter", "470k", 20, Y - 2],
    ["C51", "condensator", "1µ", 30, Y - 8],
    ["A5", "opamp", "", 30, Y],
    ["R52", "weerstand", "10k", 42, Y],
    ["R53", "weerstand", "20k", 52, Y - 10],
    ["U5", "lm311", "LM311", 52, Y + 1],
    ["R54", "weerstand", "4.7k", 60, Y - 3, { rot: 90 }],
    ["R55", "weerstand", "10k", 64, Y + 6, { rot: 90 }],
    ["R56", "weerstand", "10k", 70, Y + 10],
  );
  netten.push(
    net("", [16, Y - 2], "R51.2", "P5.1", ["P5.loper", [20, Y - 6], [16, Y - 6]]),
    net("", [24, Y - 2], "P5.2", "A5.−", ["C51.1", [24, Y - 8]]),
    net("", [46, Y], "R52.2", "U5.IN+", ["R53.1", [46, Y - 10]]),
    voedingBij("-15V", [49, Y + 7], "U5.GND"),
    voedingBij("-15V", [56, Y + 7], "U5.V-"),
    voeding("+15V", "R54.1", "U5.V+", "R56.2"),
    aardeBij([45, Y + 4], "U5.IN-"),
  );
  label("TRIK", [37, Y], "A5.uit", ["C51.2", [37, Y - 8]], "R52.1");
  label("SQK", [60, Y + 2], "U5.OUT", "R54.2", "R55.1");
  label("SQK", [57, Y - 10], "R53.2");
  label("SQK", [6, Y - 2], "R51.1");
  label("CLK", [64, Y + 10], "R55.2", "R56.1");
  aardes.push("A5.+");
  // ── De 4013: twee delers door 2 achter elkaar ──
  onderdelen.push(["U1", "cd4013", "CD4013", 30, 40]);
  label("CLK", [21, 33], "U1.CLK1");
  label("N1", [21, 35], "U1.D1");
  label("N1", [39, 35], "U1./Q1");
  label("Q1", [21, 41], "U1.CLK2");
  label("Q1", [39, 33], "U1.Q1");
  label("N2", [21, 43], "U1.D2");
  label("N2", [39, 43], "U1./Q2");
  label("Q2", [39, 41], "U1.Q2");
  netten.push(voeding("+15V", "U1.VDD"), aardeBij([19, 37], "U1.S1"), aardeBij([17, 39], "U1.R1"), aardeBij([19, 45], "U1.S2"), aardeBij([17, 47], "U1.R2"), aarde("U1.VSS"));
  // ── Twee leds: ÷2 en ÷4 ──
  ["Q1", "Q2"].forEach((sig, i) => {
    const y = 33 + 8 * i, n = i + 1;
    onderdelen.push([`R${n}`, "weerstand", "4.7k", 56, y], [`L${n}`, "led", ["geel", "groen"][i], 63, y]);
    label(sig, [51, y], `R${n}.1`);
    netten.push(net("", [60, y], `R${n}.2`, `L${n}.A`));
    aardes.push(`L${n}.K`);
  });
  netten.push(...[...labels].map(([naam, vk]) => lab(naam, ...vk)), aarde(...aardes));
  const v = bouwSchakeling({
    id: "deler-4013",
    naam: "Deler met een 4013",
    rubriek: "Digitale schakelingen",
    beschrijving:
      "Een klok en een 4013 met twee D-flipflops achter elkaar: elke flipflop krijgt zijn eigen Q̄ op D en deelt dus door 2. De gele led knippert op de helft van de klok, de groene op een kwart. P5 zet het tempo. De 4013 rekent in de live motor uit zijn toestandsdiagram (basisbibliotheek, Logica/4xxx).",
    onderdelen,
    netten,
    notities: [[70, 30, 22, "Geel = ÷2, groen = ÷4. P5 = tempo."]],
  });
  const did = `${pre}:def:CD4013`;
  v.elements[did] = {
    id: did, naam: "CD4013", elementType: "onderdeeldefinitie", compartimenten: [],
    data: { omschrijving: "Dubbele D-flipflop met set en reset; het gedrag als toestandsdiagram staat in de basisbibliotheek.", toestandsdiagram: { projectId: BASISBIBLIOTHEEK, profielId: "statemachine05", diagramId: "gedrag-4013" } },
  };
  v.elements[`${pre}:U1`].data.definitie = naarDefinitie(did);
  return v;
}

/** De voorbeelden als model en diagram, in volgorde van de rubrieken. Een voorbeeld met subschakelingen draagt hun diagrammen in `binnen`. */
export const VOORBEELDEN = [...SPECS.map((s) => bouwSchakeling(s)), bouwVcfStem(),
  bouwTrommel({ id: "cr78-basdrum", naam: "Basdrum (CR-78)", ct: "82n", cb: "69n", beschrijving: "De basdrum van de Roland CR-78: één transistor met een overbrugde T als gedempte oscillator, rond 63 Hz. Druk op S1 om hem te laten slaan; VR58 zet hoe lang hij naklinkt (in het midden de fabrieksstand; voorbij ongeveer tweederde blijft hij oscilleren). Luister naar UIT." }),
  bouwTrommel({ id: "cr78-tom", naam: "Tom (naar de CR-78-basdrum)", ct: "33n", cb: "27n", beschrijving: "Dezelfde schakeling als de basdrum met kleinere condensatoren in de overbrugde T: een hogere toon. Deze waarden zijn gekozen, niet uit de CR-78. Druk op S1; VR58 zet hoe lang hij naklinkt." }),
  bouwFuzz(),
  bouwMs20(),
  bouwSallenKey(),
  bouwOscillator(),
  bouwVca(),
  bouwPhaser(),
  bouwPhaserJfet(),
  bouwSequencer(), bouwDeler4013(), bouwEnvelop(), bouwStem(),
  bouwBuizenversterker()].sort((a, b) => RUBRIEKEN.indexOf(a.rubriek) - RUBRIEKEN.indexOf(b.rubriek));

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
