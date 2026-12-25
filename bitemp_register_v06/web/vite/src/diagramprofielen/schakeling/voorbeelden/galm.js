// @ts-check
/**
 * voorbeelden/galm — een veergalm als voorbeeld (vraag Mark, 25-12-2026). De veertank is een
 * onderdeel met een eigen simulatiemodel: twee vertragingslijnen (de T-kaart van SPICE, die ook de
 * live kern rekent) waarin het geluid heen en weer kaatst.
 */
import { bouwSchakeling, net, aarde } from "./bouw.js";

/**
 * Een veertank met twee veren. Elke veer is een vertragingslijn (33 en 41 ms) die aan beide einden
 * bijna open is (17 kΩ op een lijn van 1 kΩ): de golf kaatst met 89 % terug en is na ongeveer 2 s
 * 60 dB gezakt. RH en CH slokken aan het eind het hoog op (boven ongeveer 4 kHz), zoals een veer
 * hoge tonen sneller verliest. De aandrijfspoel (50 mH, 200 Ω) zet stroom om in beweging; de
 * opneemspoel levert ongeveer 6 mV bij 1 V op de ingang.
 * Wat ontbreekt: de dispersie van een echte veer (hoge tonen komen later aan dan lage, het
 * "tsjirpen"). De waarden zijn aannamen, geen metingen aan een tank.
 */
export const VEERTANK = {
  naam: "Veertank (2 veren)",
  beschrijving: "Veertank met twee veren (33 en 41 ms), nagalm ongeveer 2 s. Simulatiemodel met vertragingslijnen; aangenomen waarden, zonder de dispersie van een echte veer.",
  sim: { device: "SUBCKT", name: "VEERTANK", pins: "1=IN 2=UIT 3=GND" },
  simModel: `* Veertank: twee vertragingslijnen (33 en 41 ms) die aan beide einden bijna open zijn.
.subckt VEERTANK IN UIT GND
* Aandrijfspoel; de stroom erdoor (over RS) drijft de veren aan.
LIN IN a 50m
RIN a s 200
RS s GND 1
E1 d GND s GND 600
RA1 d p1 17k
T1 p1 GND q1 GND Z0=1k TD=33m
RB1 q1 GND 17k
RH1 q1 h1 1k
CH1 h1 GND 39n
RA2 d p2 17k
T2 p2 GND q2 GND Z0=1k TD=41m
RB2 q2 GND 17k
RH2 q2 h2 1k
CH2 h2 GND 39n
* Opneemspoel: de twee veren in tegenfase, zoals in een tank met twee veren.
E2 o1 GND q1 GND 0.02
E3 o GND q2 o1 -0.02
ROUT o UIT 2.2k
.ends VEERTANK`,
};

/** Een potmeter rechtop: einde 1 onder, einde 2 boven, de loper rechts. */
const RECHTOP = { rot: 90, spiegel: true, label: "links" };
const NEER = { rot: 90 };

/**
 * Een veergalm, naar het idee van de losse galmkast (Fender 6G15) maar met opamps: U1 stuurt de
 * veertank aan, U2 versterkt het zwakke signaal van de opneemspoel honderd keer, en U3 telt galm en
 * droog signaal op. Dwell bepaalt hoe hard de veer wordt aangestuurd, Toon haalt hoog uit de galm,
 * Galm zet hoeveel galm erbij komt. De opamps zijn ideaal en hebben geen voeding nodig.
 */
export function bouwVeergalm() {
  return bouwSchakeling({
    id: "veergalm",
    naam: "Veergalm",
    rubriek: "Gitaar en effecten",
    beschrijving:
      "Een galm met een veertank: het geluid kaatst in twee veren heen en weer en sterft in ongeveer twee seconden uit. P1 (dwell) zet hoe hard de veer wordt aangestuurd, P2 de toon van de galm, P3 hoeveel galm erbij komt. Zet een snaar op IN (ongeveer 0,1 V) en luister naar UIT.",
    onderdelen: [
      ["IN", "aansluiting", "gitaar", 3, 22],
      ["C1", "condensator", "100n", 10, 22],
      ["P1", "potmeter", "100k", 16, 25, { ...RECHTOP, functie: "dwell" }],
      ["R2", "weerstand", "4.7k", 16, 18],
      ["U1", "opamp", "", 27, 23],
      ["R3", "weerstand", "47k", 27, 15],
      ["TANK", "veertank", "2 veren", 42, 23],
      ["C2", "condensator", "100n", 53, 23],
      ["R5", "weerstand", "1k", 55, 19],
      ["R4", "weerstand", "1M", 58, 29, NEER],
      ["U2", "opamp", "", 66, 21],
      ["R6", "weerstand", "100k", 66, 13],
      ["R7", "weerstand", "10k", 78, 21],
      ["C3", "condensator", "47n", 84, 27, NEER],
      ["P2", "potmeter", "100k", 84, 34, { ...RECHTOP, functie: "toon" }],
      ["P3", "potmeter", "100k", 92, 24, { ...RECHTOP, functie: "galm" }],
      ["R8", "weerstand", "100k", 101, 24],
      ["R9", "weerstand", "100k", 101, 14],
      ["U3", "opamp", "", 112, 26],
      ["R10", "weerstand", "100k", 112, 18],
      ["UIT", "aansluiting", "versterker", 123, 26, { rot: 180 }],
    ],
    netten: [
      // IN staat op twee plekken: aan de ingang en, als label, bij de menging (het droge signaal).
      { naam: "IN", soort: "net", voorkomens: [{ op: [6, 22], aan: ["IN.1", "C1.1"] }, { op: [96, 14], aan: ["R9.1"] }] },
      net("", [14, 22], "C1.2", "P1.2"),
      net("", [21, 25], "P1.loper", "U1.+"),
      net("", [21, 21], "U1.−", ["R2.2", [21, 18]], ["R3.1", [21, 15]]),
      net("", [34, 23], "U1.uit", "TANK.IN", ["R3.2", [34, 15]]),
      net("", [50, 23], "TANK.UIT", "C2.1"),
      net("", [58, 23], "C2.2", "R4.1", "U2.+"),
      net("", [60, 19], "R5.2", "U2.−", ["R6.1", [60, 13]]),
      net("", [73, 21], "U2.uit", "R7.1", ["R6.2", [73, 13]]),
      net("", [84, 21], "R7.2", "C3.1", "P3.2"),
      net("", [84, 30], "C3.2", "P2.2", ["P2.loper", [87, 30]]),
      net("", [97, 24], "P3.loper", "R8.1"),
      net("", [106, 24], "R8.2", "U3.−", ["R10.1", [106, 18]], ["R9.2", [106, 14]]),
      net("", [119, 26], "U3.uit", "UIT.1", ["R10.2", [119, 18]]),
      aarde("P1.1", "R2.1", "TANK.GND", "R5.1", "R4.2", "P2.1", "P3.1", "U3.+"),
    ],
    notities: [[36, 38, 34, "P1 = dwell (hoe hard de veer wordt aangestuurd), P2 = toon, P3 = galm."]],
    definities: { TANK: VEERTANK },
  });
}
