// @ts-check
/**
 * voorbeelden/chorus — een chorus met een emmertjeslijn (BBD) als voorbeeld (vraag Mark, 25-12-2026),
 * naar het idee van de Boss CE-2: het signaal gaat door een MN3007, waarvan de klok langzaam heen en
 * weer zwaait, en wordt met het droge signaal gemengd. De chips rekenen met de gedragsmodellen van
 * het profiel (bbd.js, Schakeling 1.57.0).
 */
import { bouwSchakeling, net, aarde, aardeBij, voeding, voedingBij } from "./bouw.js";

const RECHTOP = { rot: 90, spiegel: true, label: "links" };
const NEER = { rot: 90 };

/**
 * - **Signaal** (boven): C1 en de deler R1/R2 zetten de ingang op −9 V, het midden van het rechte deel
 *   van de MN3007 op −15 V. Na de emmertjeslijn halen R3, C3 en R4 de resten van de klok weg, en U3
 *   telt het vertraagde en het droge signaal even sterk op.
 * - **Klok** (midden): de MN3101 oscilleert met R7 en C4. De spanning op CP1 stelt de klokfrequentie
 *   voor (1 V = 100 kHz); de vertraging is 512 gedeeld door de klok.
 * - **Zwaai** (onder): een integrator (U4) en een comparator (U5) maken een driehoek van ±7,5 V. P1
 *   zet de snelheid; P2 hoeveel daarvan via R8 als stroom het knooppunt van de oscillator in gaat, en
 *   zo de klok versnelt en vertraagt.
 * Alleen live zwaait de vertraging mee; ngspice rekent een vaste vertraging van 12,8 ms.
 */
export function bouwChorus() {
  const lab = (naam, ...voorkomens) => ({ naam, soort: "net", voorkomens: voorkomens.map(([op, ...aan]) => ({ op, aan })) });
  const Y = 64;
  return bouwSchakeling({
    id: "chorus",
    naam: "Chorus met een emmertjeslijn",
    rubriek: "Gitaar en effecten",
    beschrijving:
      "Naar het idee van de Boss CE-2: een emmertjeslijn (MN3007) vertraagt het signaal een paar milliseconden, en een langzame oscillator laat die vertraging zwaaien. Gemengd met het droge signaal zweeft de toon. P1 zet de snelheid, P2 de diepte. Zet een snaar op IN en luister naar UIT. Alleen de live motor laat de vertraging meezwaaien.",
    onderdelen: [
      // Het signaal.
      ["IN", "aansluiting", "gitaar", 3, 20],
      ["C1", "condensator", "100n", 10, 20],
      ["R1", "weerstand", "150k", 15, 14, NEER],
      ["R2", "weerstand", "100k", 15, 26, NEER],
      ["U1", "mn3007", "MN3007", 28, 22, { label: "hoek" }],
      ["C2", "condensator", "100n", 42, 20],
      ["R3", "weerstand", "10k", 50, 20],
      ["C3", "condensator", "3.3n", 56, 26, NEER],
      ["R4", "weerstand", "10k", 62, 20],
      ["R5", "weerstand", "22k", 62, 10],
      ["U3", "opamp", "", 76, 22],
      ["R6", "weerstand", "22k", 76, 14],
      ["UIT", "aansluiting", "versterker", 87, 22, { rot: 180 }],
      // De klok.
      ["R8", "weerstand", "100k", 7, 40],
      ["R7", "weerstand", "47k", 16, 42],
      ["C4", "condensator", "100p", 16, 47],
      ["U2", "mn3101", "MN3101", 28, 42, { label: "hoek" }],
      // De zwaai.
      ["R11", "weerstand", "100k", 12, Y - 2],
      ["P1", "potmeter", "1M", 20, Y - 2, { functie: "snelheid" }],
      ["C11", "condensator", "1µ", 30, Y - 8],
      ["U4", "opamp", "", 30, Y],
      ["R12", "weerstand", "10k", 42, Y],
      ["R13", "weerstand", "20k", 52, Y - 10],
      ["U5", "lm311", "LM311", 52, Y + 1],
      ["R14", "weerstand", "4.7k", 60, Y - 3, NEER],
      ["P2", "potmeter", "100k", 72, Y + 2, { ...RECHTOP, functie: "diepte" }],
    ],
    netten: [
      lab("IN", [[6, 20], "IN.1", "C1.1"], [[56, 10], "R5.1"]),
      net("", [15, 20], "C1.2", "R1.2", "R2.1", "U1.IN"),
      net("", [38, 20], "U1.OUT1", ["U1.OUT2", [38, 22]], "C2.1"),
      net("", [46, 20], "C2.2", "R3.1"),
      net("", [56, 20], "R3.2", "C3.1", "R4.1"),
      net("", [68, 20], "R4.2", "U3.−", ["R6.1", [68, 14]], ["R5.2", [68, 10]]),
      net("", [83, 22], "U3.uit", "UIT.1", ["R6.2", [83, 14]]),
      lab("CP1", [[18, 22], "U1.CP1"], [[38, 40], "U2.CP1"]),
      lab("CP2", [[18, 24], "U1.CP2"], [[38, 42], "U2.CP2"]),
      lab("VGG", [[38, 24], "U1.VGG"], [[38, 44], "U2.VGG"]),
      net("", [12, 40], "U2.OX1", "R8.2", ["R7.1", [12, 42]], ["C4.1", [12, 47]]),
      net("", [20, 42], "R7.2", "U2.OX2"),
      net("", [20, 44], "U2.OX3", ["C4.2", [20, 47]]),
      lab("MOD", [[2, 40], "R8.1"], [[77, Y + 2], "P2.loper"]),
      // De zwaai: integrator en comparator, zoals het voorbeeld Oscillator, maar langzaam.
      net("", [16, Y - 2], "R11.2", "P1.1", ["P1.loper", [20, Y - 6], [16, Y - 6]]),
      net("", [24, Y - 2], "P1.2", "U4.−", ["C11.1", [24, Y - 8]]),
      lab("LFO", [[37, Y], "U4.uit", ["C11.2", [37, Y - 8]], "R12.1"], [[72, Y - 4], "P2.2"]),
      net("", [46, Y], "R12.2", "U5.IN+", ["R13.1", [46, Y - 10]]),
      lab("BLOK", [[60, Y + 2], "U5.OUT", "R14.2"], [[57, Y - 10], "R13.2"], [[6, Y - 2], "R11.1"]),
      voeding("+15V", "R14.1", "U5.V+"),
      voeding("-15V", "R2.2", "U1.VDD", "U2.VDD"),
      voedingBij("-15V", [49, Y + 7], "U5.GND"),
      voedingBij("-15V", [56, Y + 7], "U5.V-"),
      aardeBij([45, Y + 4], "U5.IN-"),
      aarde("R1.1", "U1.GND", "C3.2", "U3.+", "U2.GND", "U4.+", "P2.1"),
    ],
    notities: [[46, 34, 38, "P1 = snelheid, P2 = diepte. Op CP1 staat de klok als spanning: 1 V is 100 kHz. Alleen de live motor laat de vertraging meezwaaien."]],
  });
}
