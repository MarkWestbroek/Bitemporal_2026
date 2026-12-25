// @ts-check
/**
 * voorbeelden/gitaar — de bedrading van een elektrische gitaar als schakeling (vraag Mark, 25-12-2026):
 * twee elementen, hun schakelaars, volume, toon en de kabel naar de versterker. Wat er te zien is: de
 * resonantiepiek van spoel en kabel, en hoe volume en toon die verschuiven.
 */
import { bouwSchakeling, net, aarde } from "./bouw.js";

/**
 * Een enkelspoels element: de spanning van de snaar (SNAAR) in serie met de zelfinductie en de
 * weerstand van de spoel, met de capaciteit van de wikkelingen ernaast. De waarden zijn die van een
 * gangbaar enkelspoels element (algemene kennis, niet gemeten). SNAAR is geen pootje van een echt
 * element: het is de plek waar een toon, een fragment of later het model van de snaar zijn spanning
 * op zet.
 */
export const ENKELSPOEL = {
  naam: "Enkelspoels element",
  beschrijving: "Enkelspoels gitaarelement: 2,5 H, 6 kΩ en 100 pF. Aangenomen waarden. SNAAR is de spanning die de snaar in de spoel opwekt.",
  sim: { device: "SUBCKT", name: "ENKELSPOEL", pins: "1=SNAAR 2=UIT 3=GND" },
  simModel: `* Enkelspoels gitaarelement: bron (de snaar) in serie met spoel en weerstand, wikkelcapaciteit ernaast.
.subckt ENKELSPOEL SNAAR UIT GND
RIN SNAAR GND 1Meg
E1 e GND SNAAR GND 1
L1 e a 2.5
R1 a UIT 6k
C1 UIT GND 100p
.ends ENKELSPOEL`,
};

const RECHTOP = { rot: 90, spiegel: true, label: "links" };
const NEER = { rot: 90 };

/**
 * De bedrading, naar de eenvoudigste gangbare gitaar (twee enkelspoels, één volume, één toon). In
 * plaats van de driestandenschakelaar staan er twee schakelaars: hals, brug of beide. Volume is een
 * deler; toon is een regelbare weerstand in serie met C1 naar aarde. C2 is vijf meter kabel
 * (ongeveer 100 pF per meter) en R1 de ingang van de versterker.
 * Spoel en kabel vormen een trilkring: met alles open ligt de piek rond 4 kHz. Toon dicht legt C1
 * aan de spoel en trekt de piek naar ongeveer 450 Hz; volume terug zet weerstand vóór de kabel en
 * haalt het hoog weg.
 */
export function bouwGitaar() {
  const v = bouwSchakeling({
    id: "gitaar",
    naam: "Gitaar (bedrading)",
    rubriek: "Gitaar en effecten",
    beschrijving:
      "De elektronica in een elektrische gitaar: twee elementen met elk een schakelaar, volume (P1), toon (P2 met C1) en de kabel (C2) naar de versterker (R1). Zet een snaar of een toon op SNAAR en luister naar UIT. Spoel en kabel geven een piek rond 4 kHz; draai aan toon en volume en zie hem verschuiven.",
    onderdelen: [
      ["SNAAR", "aansluiting", "snaar", 3, 20],
      ["EL1", "gitaarelement", "hals", 16, 12],
      ["EL2", "gitaarelement", "brug", 16, 28],
      ["S1", "schakelaar", "", 27, 12, { functie: "hals" }],
      ["S2", "schakelaar", "", 27, 28, { functie: "brug" }],
      ["P2", "potmeter", "250k", 40, 25, { ...RECHTOP, functie: "toon" }],
      ["C1", "condensator", "47n", 40, 33, NEER],
      ["P1", "potmeter", "250k", 52, 23, { ...RECHTOP, functie: "volume" }],
      ["C2", "condensator", "470p", 60, 29, NEER],
      ["R1", "weerstand", "1M", 67, 29, NEER],
      ["UIT", "aansluiting", "versterker", 74, 23, { rot: 180 }],
    ],
    netten: [
      net("", [8, 20], "SNAAR.1", ["EL1.SNAAR", [8, 12]], ["EL2.SNAAR", [8, 28]]),
      net("", [22, 12], "EL1.UIT", "S1.1"),
      net("", [22, 28], "EL2.UIT", "S2.1"),
      net("", [34, 20], ["S1.2", [34, 12]], ["S2.2", [34, 28]], ["P2.2", [40, 20]], ["P2.loper", [43, 20]], "P1.2"),
      net("", [40, 30], "P2.1", "C1.1"),
      net("", [60, 23], "P1.loper", "C2.1", ["R1.1", [67, 23]], "UIT.1"),
      aarde("EL1.GND", "EL2.GND", "C1.2", "P1.1", "C2.2", "R1.2"),
    ],
    notities: [[46, 6, 30, "S1 = hals, S2 = brug (beide dicht is de middenstand). C2 is vijf meter kabel, R1 de ingang van de versterker."]],
    definities: { EL1: ENKELSPOEL, EL2: ENKELSPOEL },
  });
  // De middenstand: beide elementen aan. En de knoppen open, zoals je een gitaar meestal bespeelt
  // (een potmeter begint anders halverwege, en dan is de piek al weg).
  for (const s of ["S1", "S2"]) v.elements[`vb:gitaar:${s}`].data.dicht = true;
  for (const p of ["P1", "P2"]) v.elements[`vb:gitaar:${p}`].data.sim = { params: "pos=1" };
  return v;
}
