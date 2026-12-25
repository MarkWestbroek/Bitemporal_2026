// @ts-check
/**
 * voorbeelden/pedalen — gitaarpedalen als voorbeeld, elk als blokschema met zijn binnenkant (vraag
 * Mark, 25-12-2026). De waarden zijn die van gangbare uitvoeringen; zonder de voetschakelaar en de
 * led. De transistors rekenen met het standaardmodel van het profiel, de opamps zijn ideaal: ze
 * lopen dus niet vast tegen de voeding. In deze pedalen knippen de diodes ruim daarvoor.
 *
 * Potmeters: stand 0 is dicht en 1 is open, met een lineair verloop. In de echte pedalen zijn Drive,
 * Sustain en het volume vaak logaritmisch: dezelfde klank staat daar op een andere plek van de knop.
 */
import { bouwSchakeling, alsBinnenkant, net, aarde, aardeBij, voeding, voedingBij } from "./bouw.js";
import { blokSymbool } from "./symbolen.js";

const RUBRIEK = "Gitaar en effecten";

/** De siliciumdiode waarmee deze pedalen knippen; het gangbare model van de 1N4148. */
export const D1N4148 = {
  naam: "1N4148",
  beschrijving: "Siliciumdiode 1N4148 (gelijk aan de 1N914), gangbaar SPICE-model zonder capaciteit.",
  sim: { device: "D", name: "D1N4148" },
  simModel: ".model D1N4148 D(IS=2.52n N=1.752 RS=0.568)",
};

/** Een potmeter rechtop: einde 1 onder, einde 2 boven, de loper rechts. */
const RECHTOP = { rot: 90, spiegel: true, label: "links" };
/** Een onderdeel met twee pootjes rechtop: pootje 1 boven. */
const NEER = { rot: 90 };

/**
 * Het blokschema van een pedaal met zijn binnenkanten.
 * @param {any} hoofdSpec het blokschema; elk blok heet zoals zijn sleutel in `delen`
 * @param {Record<string, {spec: any, poorten: string[], voeding?: string[]}>} delen
 * @param {Record<string, string>} gedeeld "soort|naam" → net-id van het blokschema
 */
function pedaal(hoofdSpec, delen, gedeeld) {
  const pre = `vb:${hoofdSpec.id}`;
  const hoofd = bouwSchakeling({ rubriek: RUBRIEK, ...hoofdSpec });
  const deelNetten = Object.fromEntries(Object.entries(gedeeld).map(([k, n]) => [k, `${pre}:net:${n}`]));
  const binnen = Object.entries(delen).map(([blok, { spec, poorten, voeding: v }]) => {
    const id = `${hoofdSpec.id}-${blok.toLowerCase()}`;
    return bouwSchakeling(alsBinnenkant({ rubriek: RUBRIEK, ...spec }, {
      id, naam: `${blok} (binnenkant)`, plus: 0, deelNetten, voeding: v,
      poorten: Object.fromEntries(poorten.map((p) => [p, `${pre}:${blok}.${p}`])),
    }));
  });
  for (const d of binnen) Object.assign(hoofd.elements, d.elements);
  return { ...hoofd, binnen: binnen.map((d) => d.diagram) };
}

// ── Tube Screamer ────────────────────────────────────────────────────────

const TS_BUFFER = {
  beschrijving: "Emittervolger: belast de gitaar nauwelijks (510k) en stuurt de volgende trap.",
  onderdelen: [
    ["IN", "aansluiting", "", 1, 14],
    ["R1", "weerstand", "1k", 10, 14],
    ["C1", "condensator", "20n", 17, 14],
    ["R2", "weerstand", "510k", 22, 8, NEER],
    ["Q1", "npn", "2SC1815", 28, 14],
    ["R3", "weerstand", "10k", 29, 23, NEER],
    ["UIT", "aansluiting", "", 38, 18, { rot: 180 }],
  ],
  netten: [
    net("", [6, 14], "IN.1", "R1.1"),
    net("", [14, 14], "R1.2", "C1.1"),
    net("", [22, 14], "C1.2", "R2.2", "Q1.B"),
    net("", [29, 18], "Q1.E", "R3.1", "UIT.1"),
    voeding("+9V", "Q1.C"),
    voeding("VREF", "R2.1"),
    aarde("R3.2"),
  ],
};

/**
 * De overdrive: een niet-inverterende opamp met twee diodes in de terugkoppeling. Boven ongeveer
 * 0,5 V nemen de diodes het over en groeit alleen nog het schone signaal zelf mee (versterking 1):
 * daarom knipt dit pedaal zacht. R6 en C3 (720 Hz) laten het laag minder versterken.
 */
const TS_OVERDRIVE = {
  beschrijving: "Opamp met diodes in de terugkoppeling: knipt zacht. Drive zet de versterking, van 12 tot ongeveer 118 keer.",
  onderdelen: [
    ["IN", "aansluiting", "", 1, 24],
    ["C2", "condensator", "1µ", 10, 24],
    ["R5", "weerstand", "10k", 15, 18, NEER],
    ["U1a", "opamp", "½ JRC4558", 26, 22],
    ["R6", "weerstand", "4.7k", 20, 30, NEER],
    ["C3", "condensator", "47n", 20, 37, NEER],
    ["D1", "diode", "1N4148", 29, 16],
    ["D2", "diode", "1N4148", 29, 11, { rot: 180 }],
    ["R7", "weerstand", "51k", 25, 5],
    ["P1", "potmeter", "500k", 33, 5, { functie: "drive", label: "onder" }],
    ["C4", "condensator", "51p", 29, -2],
    ["UIT", "aansluiting", "", 46, 22, { rot: 180 }],
  ],
  netten: [
    net("", [6, 24], "IN.1", "C2.1"),
    net("", [15, 24], "C2.2", "R5.2", "U1a.+"),
    net("", [20, 20], "U1a.−", "R6.1", ["D1.A", [20, 16]], ["D2.K", [20, 11]], ["R7.1", [20, 5]], ["C4.1", [20, -2]]),
    net("", [20, 34], "R6.2", "C3.1"),
    net("", [29, 5], "R7.2", "P1.1"),
    net("", [40, 22], "U1a.uit", "UIT.1", ["D1.K", [40, 16]], ["D2.A", [40, 11]], ["P1.2", [40, 5]], ["P1.loper", [40, 2]], ["C4.2", [40, -2]]),
    voeding("VREF", "R5.1"),
    aarde("C3.2"),
  ],
  definities: { D1: D1N4148, D2: D1N4148 },
};

/**
 * Toonregeling, niveau en uitgang. R8 en C5 (720 Hz) halen het scherpe van het knippen weg. Tone schuift
 * R12 en C6 tussen de twee ingangen van de opamp: aan de min-ingang versterkt hij het hoog, aan de
 * plus-ingang verzwakt hij het. Daarna Level en weer een emittervolger.
 */
const TS_TOON = {
  beschrijving: "Laagdoorlaat, actieve toonregeling (Tone), niveau (Level) en een emittervolger naar de uitgang.",
  onderdelen: [
    ["IN", "aansluiting", "", 1, 14],
    ["R8", "weerstand", "1k", 11, 14],
    ["C5", "condensator", "220n", 15, 20, NEER],
    ["R9", "weerstand", "10k", 18, 8, NEER],
    ["U1b", "opamp", "½ JRC4558", 30, 12],
    ["R11", "weerstand", "1k", 30, 5],
    ["P2", "potmeter", "20k", 30, 22, { rot: 180, spiegel: true, functie: "tone", label: "boven" }],
    ["R12", "weerstand", "220", 30, 30, NEER],
    ["C6", "condensator", "220n", 30, 37, NEER],
    ["R13", "weerstand", "1k", 43, 12],
    ["C7", "condensator", "1µ", 50, 12],
    ["P3", "potmeter", "100k", 56, 18, { ...RECHTOP, functie: "level" }],
    ["C8", "condensator", "100n", 64, 18],
    ["R14", "weerstand", "510k", 69, 12, NEER],
    ["Q2", "npn", "2SC1815", 75, 18],
    ["R15", "weerstand", "10k", 76, 27, NEER],
    ["R16", "weerstand", "100", 82, 22],
    ["C9", "elco", "10µ", 89, 22],
    ["R17", "weerstand", "10k", 94, 28, NEER],
    ["UIT", "aansluiting", "", 100, 22, { rot: 180 }],
  ],
  netten: [
    net("", [6, 14], "IN.1", "R8.1"),
    net("", [18, 14], "R8.2", ["C5.1", [15, 14]], "R9.2", "U1b.+", ["P2.1", [21, 22], [21, 14]]),
    net("", [24, 10], "U1b.−", ["R11.1", [24, 5]], ["P2.2", [35, 22], [35, 17], [24, 17]]),
    net("", [38, 12], "U1b.uit", "R13.1", ["R11.2", [38, 5]]),
    net("", [30, 26], "P2.loper", "R12.1"),
    net("", [30, 34], "R12.2", "C6.1"),
    net("", [47, 12], "R13.2", "C7.1"),
    net("", [56, 12], "C7.2", "P3.2"),
    net("", [61, 18], "P3.loper", "C8.1"),
    net("", [69, 18], "C8.2", "R14.2", "Q2.B"),
    net("", [76, 22], "Q2.E", "R15.1", "R16.1"),
    net("", [86, 22], "R16.2", "C9.+"),
    net("", [94, 22], "C9.-", "R17.1", "UIT.1"),
    voeding("+9V", "Q2.C"),
    voeding("VREF", "R9.1", "R14.1"),
    aarde("C5.2", "C6.2", "P3.1", "R15.2", "R17.2"),
  ],
};

const TS_VOEDING = {
  beschrijving: "Halveert de 9 V tot VREF (4,5 V): het rustpunt waar het signaal omheen beweegt.",
  onderdelen: [
    ["R18", "weerstand", "10k", 10, 9, NEER],
    ["R19", "weerstand", "10k", 10, 21, NEER],
    ["C10", "elco", "47µ", 18, 20, NEER],
    ["VREF", "aansluiting", "4,5 V", 28, 15, { rot: 180 }],
  ],
  netten: [net("VREF", [14, 15], ["R18.2", [10, 15]], ["R19.1", [10, 15]], "C10.+", "VREF.1"), voeding("+9V", "R18.1"), aarde("R19.2", "C10.-")],
};

/** De overdrive met diodes in de terugkoppeling, naar de Ibanez Tube Screamer (TS808, 1979). */
export function bouwTubeScreamer() {
  const id = "tube-screamer";
  const blok = (deel) => ({ binnen: `vb:${id}-${deel}:diagram` });
  return pedaal({
    id,
    naam: "Tube Screamer (blokschema)",
    beschrijving:
      "Overdrive naar de Ibanez Tube Screamer (TS808): een opamp met diodes in de terugkoppeling knipt zacht en laat het schone signaal erdoorheen. Drive zet de vervorming, Tone het hoog, Level de sterkte. Dubbelklik op een blok voor de binnenkant. Zet een snaar op IN (ongeveer 0,1 V) en luister naar UIT.",
    onderdelen: [
      ["IN", "aansluiting", "gitaar", 6, 12],
      ["Buffer", blokSymbool({ links: ["IN"], rechts: ["UIT"] }), "emittervolger aan de ingang", 20, 12, blok("buffer")],
      ["Overdrive", blokSymbool({ links: ["IN"], rechts: ["UIT"] }), "opamp met diodes, Drive", 40, 12, blok("overdrive")],
      ["Toon", blokSymbool({ links: ["IN"], rechts: ["UIT"] }), "Tone, Level en de uitgang", 60, 12, blok("toon")],
      ["Voeding", blokSymbool({ boven: ["VREF"] }), "halve voedingsspanning", 40, 26, blok("voeding")],
      ["UIT", "aansluiting", "versterker", 74, 12, { rot: 180 }],
    ],
    netten: [
      net("", [10, 12], "IN.1", "Buffer.IN"),
      net("", [30, 12], "Buffer.UIT", "Overdrive.IN"),
      net("", [50, 12], "Overdrive.UIT", "Toon.IN"),
      net("", [70, 12], "Toon.UIT", "UIT.1"),
      voedingBij("VREF", [40, 19], "Voeding.VREF"),
    ],
    notities: [[6, 1, 34, "Dubbelklik op een blok voor de binnenkant."]],
  }, {
    Buffer: { spec: TS_BUFFER, poorten: ["IN", "UIT"] },
    Overdrive: { spec: TS_OVERDRIVE, poorten: ["IN", "UIT"] },
    Toon: { spec: TS_TOON, poorten: ["IN", "UIT"] },
    Voeding: { spec: TS_VOEDING, poorten: ["VREF"], voeding: ["VREF"] },
  }, { "voeding|VREF": "VREF" });
}

// ── Big Muff ─────────────────────────────────────────────────────────────

/**
 * Een knippende trap van de Big Muff rond een transistor op (x, y): de emitter via 100 Ω aan aarde, 470k
 * en 470p van collector naar basis, en twee diodes achter een condensator op dezelfde plek. De nummers
 * lopen op vanaf `n`.
 */
function muffTrap(n, x, y, q) {
  const [rs, rb, rf, rc, re] = [0, 1, 2, 3, 4].map((i) => `R${n + i}`);
  const [cs, cf, cd] = [0, 1, 2].map((i) => `C${n + i}`);
  const [da, dk] = [`D${n}`, `D${n + 1}`];
  const [bus, col] = [x - 12, x + 1];
  return {
    in: `${cs}.1`,
    uit: { op: [col, y - 6], aan: [`${q}.C`, `${rf}.2`, `${rc}.2`, [`${cf}.2`, [col, y - 11]], [`${da}.K`, [col, y - 16]], [`${dk}.A`, [col, y - 21]]] },
    onderdelen: [
      [cs, "condensator", "100n", x - 26, y],
      [rs, "weerstand", "8.2k", x - 18, y],
      [rb, "weerstand", "100k", bus, y + 7, NEER],
      [rf, "weerstand", "470k", x - 5, y - 6],
      [cf, "condensator", "470p", x - 5, y - 11],
      [cd, "condensator", "100n", x - 9, y - 16],
      [da, "diode", "1N4148", x - 2, y - 16],
      [dk, "diode", "1N4148", x - 2, y - 21, { rot: 180 }],
      [rc, "weerstand", "10k", col, y - 28, NEER],
      [q, "npn", "2N5088", x, y],
      [re, "weerstand", "100", col, y + 9, NEER],
    ],
    netten: [
      net("", [x - 23, y], `${cs}.2`, `${rs}.1`),
      net("", [bus, y], `${rs}.2`, `${rb}.1`, `${q}.B`, [`${rf}.1`, [bus, y - 6]], [`${cf}.1`, [bus, y - 11]], [`${cd}.1`, [bus, y - 16]]),
      net("", [x - 5.5, y - 16], `${cd}.2`, `${da}.A`, [`${dk}.K`, [x - 5.5, y - 21]]),
      net("", [col, y + 5], `${q}.E`, `${re}.1`),
      voeding("+9V", `${rc}.1`),
      aarde(`${rb}.2`, `${re}.2`),
    ],
    definities: { [da]: D1N4148, [dk]: D1N4148 },
  };
}

const MUFF_INGANG = {
  beschrijving: "De eerste versterkertrap, met Sustain erachter: hoeveel signaal de knippende trappen in gaat.",
  onderdelen: [
    ["IN", "aansluiting", "", 1, 22],
    ["R1", "weerstand", "39k", 10, 22],
    ["C1", "condensator", "100n", 17, 22],
    ["R2", "weerstand", "100k", 22, 29, NEER],
    ["R3", "weerstand", "470k", 29, 16],
    ["C2", "condensator", "470p", 29, 11],
    ["Q1", "npn", "2N5088", 34, 22],
    ["R4", "weerstand", "15k", 35, 5, NEER],
    ["R5", "weerstand", "100", 35, 31, NEER],
    ["C3", "condensator", "100n", 42, 16],
    ["P1", "potmeter", "100k", 50, 22, { ...RECHTOP, functie: "sustain" }],
    ["R6", "weerstand", "1k", 50, 31, NEER],
    ["UIT", "aansluiting", "", 62, 22, { rot: 180 }],
  ],
  netten: [
    net("", [6, 22], "IN.1", "R1.1"),
    net("", [14, 22], "R1.2", "C1.1"),
    net("", [22, 22], "C1.2", "R2.1", "Q1.B", ["R3.1", [22, 16]], ["C2.1", [22, 11]]),
    net("", [35, 16], "Q1.C", "R3.2", "R4.2", "C3.1", ["C2.2", [35, 11]]),
    net("", [35, 27], "Q1.E", "R5.1"),
    net("", [50, 16], "C3.2", "P1.2"),
    net("", [50, 26], "P1.1", "R6.1"),
    net("", [56, 22], "P1.loper", "UIT.1"),
    voeding("+9V", "R4.1"),
    aarde("R2.2", "R5.2", "R6.2"),
  ],
};

const MUFF_VERVORMING = (() => {
  const a = muffTrap(11, 34, 30, "Q2"), b = muffTrap(21, 72, 30, "Q3");
  return {
    beschrijving: "Twee gelijke trappen achter elkaar, elk met een paar diodes van collector naar basis: samen knippen ze hard en houden ze een toon lang vast.",
    onderdelen: [["IN", "aansluiting", "", 0, 30], ...a.onderdelen, ...b.onderdelen, ["UIT", "aansluiting", "", 82, 24, { rot: 180 }]],
    netten: [
      net("", [5, 30], "IN.1", a.in),
      net("", a.uit.op, ...a.uit.aan, [b.in, [40, 30], [40, 24]]),
      net("", b.uit.op, ...b.uit.aan, "UIT.1"),
      ...a.netten, ...b.netten,
    ],
    definities: { ...a.definities, ...b.definities },
  };
})();

/** De toonregeling: Tone kiest tussen een laagdoorlaat (R31, C31) en een hoogdoorlaat (C32, R32); ertussen zit een dal rond 1 kHz. */
const MUFF_TOON = {
  beschrijving: "Tone mengt een laagdoorlaat en een hoogdoorlaat; in het midden houdt dat het kenmerkende dal rond 1 kHz over.",
  onderdelen: [
    ["IN", "aansluiting", "", 3, 16],
    ["R31", "weerstand", "39k", 14, 24],
    ["C31", "condensator", "10n", 21, 30, NEER],
    ["C32", "condensator", "3.9n", 14, 8],
    ["R32", "weerstand", "22k", 21, 2, NEER],
    ["P2", "potmeter", "100k", 28, 16, { ...RECHTOP, functie: "tone" }],
    ["UIT", "aansluiting", "", 40, 16, { rot: 180 }],
  ],
  netten: [
    net("", [8, 16], "IN.1", ["R31.1", [8, 24]], ["C32.1", [8, 8]]),
    net("", [21, 24], "R31.2", "C31.1", ["P2.1", [28, 24]]),
    net("", [21, 8], "C32.2", "R32.2", ["P2.2", [28, 8]]),
    net("", [34, 16], "P2.loper", "UIT.1"),
    aarde("C31.2"),
    aardeBij([25, -1], "R32.1"),
  ],
};

const MUFF_UITGANG = {
  beschrijving: "De laatste trap haalt het verlies van de toonregeling weer op; Volume staat aan de uitgang.",
  onderdelen: [
    ["IN", "aansluiting", "", 1, 20],
    ["C41", "condensator", "100n", 10, 20],
    ["R41", "weerstand", "390k", 16, 12, NEER],
    ["R42", "weerstand", "100k", 16, 28, NEER],
    ["Q4", "npn", "2N5088", 24, 20],
    ["R43", "weerstand", "10k", 25, 8, NEER],
    ["R44", "weerstand", "2.7k", 25, 28, NEER],
    ["C42", "condensator", "100n", 32, 14],
    ["P3", "potmeter", "100k", 40, 20, { ...RECHTOP, functie: "volume" }],
    ["UIT", "aansluiting", "", 52, 20, { rot: 180 }],
  ],
  netten: [
    net("", [6, 20], "IN.1", "C41.1"),
    net("", [16, 20], "C41.2", "R41.2", "R42.1", "Q4.B"),
    net("", [25, 14], "R43.2", "Q4.C", "C42.1"),
    net("", [25, 24], "Q4.E", "R44.1"),
    net("", [40, 14], "C42.2", "P3.2"),
    net("", [46, 20], "P3.loper", "UIT.1"),
    voeding("+9V", "R41.1", "R43.1"),
    aarde("R42.2", "R44.2", "P3.1"),
  ],
};

/** De fuzz met vier transistors, naar de Electro-Harmonix Big Muff Pi (1969). */
export function bouwBigMuff() {
  const id = "big-muff";
  const blok = (deel) => ({ binnen: `vb:${id}-${deel}:diagram` });
  const doos = () => blokSymbool({ links: ["IN"], rechts: ["UIT"] });
  return pedaal({
    id,
    naam: "Big Muff (blokschema)",
    beschrijving:
      "Fuzz naar de Electro-Harmonix Big Muff Pi: twee knippende trappen achter elkaar geven een dikke toon die lang aanhoudt. Sustain zet de vervorming, Tone de klankkleur, Volume de sterkte. Dubbelklik op een blok voor de binnenkant. Zet een snaar op IN (ongeveer 0,1 V) en luister naar UIT.",
    onderdelen: [
      ["IN", "aansluiting", "gitaar", 6, 12],
      ["Ingang", doos(), "eerste trap en Sustain", 20, 12, blok("ingang")],
      ["Vervorming", doos(), "twee trappen met diodes", 40, 12, blok("vervorming")],
      ["Toon", doos(), "Tone", 60, 12, blok("toon")],
      ["Uitgang", doos(), "laatste trap en Volume", 80, 12, blok("uitgang")],
      ["UIT", "aansluiting", "versterker", 94, 12, { rot: 180 }],
    ],
    netten: [
      net("", [10, 12], "IN.1", "Ingang.IN"),
      net("", [30, 12], "Ingang.UIT", "Vervorming.IN"),
      net("", [50, 12], "Vervorming.UIT", "Toon.IN"),
      net("", [70, 12], "Toon.UIT", "Uitgang.IN"),
      net("", [90, 12], "Uitgang.UIT", "UIT.1"),
    ],
    notities: [[6, 1, 34, "Dubbelklik op een blok voor de binnenkant."]],
  }, {
    Ingang: { spec: MUFF_INGANG, poorten: ["IN", "UIT"] },
    Vervorming: { spec: MUFF_VERVORMING, poorten: ["IN", "UIT"] },
    Toon: { spec: MUFF_TOON, poorten: ["IN", "UIT"] },
    Uitgang: { spec: MUFF_UITGANG, poorten: ["IN", "UIT"] },
  }, {});
}

// ── Wah ──────────────────────────────────────────────────────────────────

/**
 * Een wah, naar de Dunlop Cry Baby (en de Vox V847): L1 en C2 vormen een trilkring aan de basis van Q1.
 * C2 hangt niet aan aarde maar aan de uitgang van Q2, die een regelbaar deel van het versterkte,
 * omgekeerde signaal volgt. Daardoor lijkt C2 groter naarmate de loper hoger staat, en zakt de
 * resonantie. P1 is het pedaal: 0 is de hiel (laag), 1 de teen (hoog). R6 bepaalt hoe scherp de piek is.
 * Vereenvoudigd: zonder ingangsbuffer, en Q2 krijgt zijn instelling rechtstreeks van de voeding.
 */
export function bouwWah() {
  return bouwSchakeling({
    id: "wah",
    naam: "Wah",
    rubriek: RUBRIEK,
    beschrijving:
      "Naar de Cry Baby: een trilkring met een spoel, waarvan het pedaal (P1) de toonhoogte verschuift. Zet een zaagtand of een snaar op IN (ongeveer 0,1 V), luister naar UIT en beweeg P1 heen en weer.",
    onderdelen: [
      ["IN", "aansluiting", "gitaar", 3, 20],
      ["R1", "weerstand", "68k", 10, 20],
      ["C1", "condensator", "10n", 17, 20],
      ["C2", "condensator", "10n", 50, -3],
      ["L1", "spoel", "500m", 24, 28, NEER],
      ["R6", "weerstand", "33k", 17, 28, NEER],
      ["R7", "weerstand", "82k", 17, 43, NEER],
      ["C5", "elco", "4.7µ", 24, 43, NEER],
      ["R8", "weerstand", "470k", 33, 37],
      ["R2", "weerstand", "1.5k", 31, 20],
      ["Q1", "npn", "MPSA18", 40, 20],
      ["R4", "weerstand", "22k", 41, 8, NEER],
      ["R3", "weerstand", "390", 41, 29, NEER],
      ["C3", "condensator", "220n", 52, 14],
      ["P1", "potmeter", "100k", 58, 22, { ...NEER, functie: "pedaal", label: "links" }],
      ["UIT", "aansluiting", "versterker", 67, 14, { rot: 180 }],
      ["C4", "condensator", "220n", 67, 22],
      ["R9", "weerstand", "470k", 73, 15, NEER],
      ["Q2", "npn", "MPSA18", 79, 22],
      ["R10", "weerstand", "10k", 80, 34, NEER],
    ],
    netten: [
      net("", [6, 20], "IN.1", "R1.1"),
      net("", [14, 20], "R1.2", "C1.1"),
      net("", [24, 20], "C1.2", "L1.1", "R2.1", ["R6.1", [17, 24], [24, 24]], ["C2.1", [24, -3]]),
      net("", [24, 37], "L1.2", ["R6.2", [17, 37]], ["R7.1", [17, 37]], "C5.+", "R8.1"),
      net("", [35, 20], "R2.2", "Q1.B"),
      net("", [41, 14], "Q1.C", "R4.2", "C3.1", ["R8.2", [47, 37], [47, 14]]),
      net("", [41, 25], "Q1.E", "R3.1"),
      net("", [58, 14], "C3.2", "P1.1", "UIT.1"),
      net("", [63, 22], "P1.loper", "C4.1"),
      net("", [73, 22], "C4.2", "R9.2", "Q2.B"),
      net("", [80, 28], "Q2.E", "R10.1", ["C2.2", [88, -3], [88, 28]]),
      voeding("+9V", "R4.1", "R9.1", "Q2.C"),
      aarde("R7.2", "C5.-", "R3.2", "P1.2", "R10.2"),
    ],
    notities: [[52, 38, 24, "P1 = pedaal: 0 is de hiel (laag), 1 de teen (hoog)."]],
  });
}
