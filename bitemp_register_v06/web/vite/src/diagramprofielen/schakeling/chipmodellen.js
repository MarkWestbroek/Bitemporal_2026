// @ts-check
/**
 * chipmodellen — ingebouwde gedragsmodellen voor gangbare chips (profiel Schakeling 1.26.0, 12-12;
 * stap 4 van het plan "Simulatie van software en hardware", §5.2 en §5.4).
 *
 * Een chip zonder `Sim.*`-velden en zonder modeltekst in zijn definitie viel tot nu toe uit de
 * netlijst. Voor een paar gangbare soorten staat hier een **eigen** gedragsmodel: geschreven uit
 * het gedrag in de datasheet, geen overgenomen fabrikantmodel (de repo is openbaar). Het is het
 * gedrag op hoofdlijnen: goed om een keten door te rekenen, niet om een chip te karakteriseren.
 *
 *  - `subckt`: een deelschakeling; de pootjes van het onderdeel worden **op naam** aan de pinnen
 *    van het model gekoppeld (`Y0`, `X0` of `CH0`: de bibliotheken verschillen), niet op nummer.
 *  - `bronnen`: een chip op de **grens** van digitaal naar analoog (een DAC). Elke uitgang wordt een
 *    spanningsbron; de waarde komt van buiten (`stuur`), want de code in het register is geen
 *    spanning op een pootje maar een bericht over SPI of I2C. De simulatieketen vult haar in:
 *    een vaste spanning of een verloop in de tijd (PWL).
 *
 * Een model in de definitie (`simModel`) of `Sim.*`-velden gaan altijd voor.
 */

/** Een pootjesnaam zonder streepjes erboven (`S̅Y̅N̅C̅`, `~{SYNC}`), spaties en schuine strepen. */
export const kaleNaam = (naam) => String(naam ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[~{}\s/]/g, "").toUpperCase();

/** Een zachte drempel (0..1) in plaats van een harde sprong: dat rekent de simulator rustiger. */
const drempel = (uitdrukking, steilheid = 20) => `0.5*(1+tanh(${steilheid}*(${uitdrukking})))`;

/** De 8-op-1 analoge multiplexer (4051): één van acht kanalen ligt aan de gemeenschappelijke pin. */
function mux4051() {
  const kanalen = [0, 1, 2, 3, 4, 5, 6, 7];
  return {
    naam: "MUX4051",
    tekst: [
      "* 4051: 8-op-1 analoge multiplexer, gedrag (Omnium). Aan-weerstand 70 ohm.",
      `.subckt MUX4051 ${kanalen.map((n) => `y${n}`).join(" ")} z s0 s1 s2 e vee vss vdd`,
      ...["s0", "s1", "s2"].map((s, i) => `Bb${i} b${i} 0 V = ${drempel(`V(${s},vss)-V(vdd,vss)/2`)}`),
      `Ben en 0 V = 1-${drempel("V(e,vss)-V(vdd,vss)/2")}`,
      ...kanalen.map((n) => `Bc${n} c${n} 0 V = V(en)*${[0, 1, 2].map((i) => ((n >> i) & 1 ? `V(b${i})` : `(1-V(b${i}))`)).join("*")}`),
      // Een geleiding die met het stuursignaal meeloopt, geen SW-schakelaar: die heeft een
      // toestand met hysterese en staat in een AC-analyse niet betrouwbaar aan.
      ...kanalen.map((n) => `Bs${n} z y${n} I = V(z,y${n})*(V(c${n})/70+1e-9)`),
      // Lek naar de voeding: een los pootje geeft dan geen zwevende knoop.
      ...["s0", "s1", "s2", "e", "z", "vee", "vdd", ...kanalen.map((n) => `y${n}`)].map((p) => `Rl_${p} ${p} vss 1G`),
      ".ends MUX4051",
    ].join("\n"),
    pinnen: [
      ...kanalen.map((n) => ({ pin: `y${n}`, re: new RegExp(`^(Y|X|CH|A|IO)${n}$`) })),
      { pin: "z", re: /^(Z|X|COM|COMMON)$/, nodig: true },
      { pin: "s0", re: /^(S0|A|SEL0|ADDRA)$/ },
      { pin: "s1", re: /^(S1|B|SEL1|ADDRB)$/ },
      { pin: "s2", re: /^(S2|C|SEL2|ADDRC)$/ },
      { pin: "e", re: /^(E|EN|INH|INHIBIT|OE)$/ },
      { pin: "vee", re: /^VEE$/ },
      { pin: "vss", re: /^(VSS|GND)$/, nodig: true },
      { pin: "vdd", re: /^(VDD|VCC)$/, nodig: true },
    ],
    uitleg: "8-op-1 analoge multiplexer (gedrag, aan-weerstand 70 Ω)",
  };
}

/**
 * De comparator met open collector (LM311): de uitgang trekt naar EMIT als IN− boven IN+ ligt.
 *
 * Met een **reactietijd** (1.35.1, aangescherpt in 1.35.2; 13-12, bevinding SIMSCH): de drempel
 * (`c0`) stuurt de uitgang niet direct, maar via een knoop `c` die hem met τ = 5 µs volgt (1 nF,
 * 200 µS). Zonder die tijd schakelde het model in nul tijd: in een oscillator met terugkoppeling
 * liep ngspice vast op de flank. 5 µs is trager dan een echte LM311 (~200 ns), maar dicht genoeg
 * bij de stap van de live motor (21 µs bij 48 kHz, 5 µs bij 4× overbemonsteren) om daar niet te
 * slingeren (regel van CC-SPICE); 20 µs (1.35.1) maakte een oscillator van 1 kHz 7 % te laag.
 *
 * Een zwakke **vergrendeling** op `c` (5 µS, ruim onder C/dt) houdt hem bij 0 of 1, zodat hij rond
 * de drempel niet klappert. Een **duwtje** bij de start (1 µA gedurende 20 µs, als puls van 1 V
 * achter 1 MΩ: de live motor kent geen stroombron) doet wat ruis in een echte schakeling doet: valt
 * het werkpunt van een oscillator precies op de omslag, dan blijft hij daar niet staan. Een
 * comparator die vast aan of uit staat, merkt het duwtje niet. Getoetst op de oscillator met
 * integrator (voorbeeld `oscillator`, P1 van 0 tot 1, 96 tot 950 Hz): ngspice met een stap van
 * 2 µs en de live motor komen bij alle tien standen op dezelfde toon (binnen ~1 %). Een stap
 * groter dan een halve periode volgt zo'n oscillator in geen enkel model.
 */
function comparator311() {
  return {
    naam: "CMP311",
    tekst: [
      "* LM311: comparator met open collector, gedrag (Omnium). Reactietijd 5 us.",
      ".subckt CMP311 inp inn out emit vp vm",
      "Rin inp inn 10Meg",
      `Bc0 c0 0 V = ${drempel("V(inn,inp)", 200)}`,
      "Ct c 0 1n",
      `Bt 0 c I = 200u*(V(c0)-V(c)) + 5u*(${drempel("V(c)-0.5", 10)}-V(c))`,
      "Vduw duw 0 PULSE(0 1 0 1n 1n 20u 1)",
      "Rduw duw c 1Meg",
      // De uitgang schakelt op de helft van `c`: ook de staart van de reactietijd houdt hem niet laag.
      `Bs out emit I = V(out,emit)*(${drempel("V(c)-0.5", 20)}/20+1e-9)`,
      "Rl_out out emit 1G",
      "Rl_vp vp emit 1G",
      "Rl_vm vm emit 1G",
      ".ends CMP311",
    ].join("\n"),
    pinnen: [
      { pin: "inp", re: /^(IN\+|\+|INP|IN_P)$/, nodig: true },
      { pin: "inn", re: /^(IN-|IN−|-|−|INN|IN_N)$/, nodig: true },
      { pin: "out", re: /^(OUT|COL|COLLECTOR|OUTPUT)$/, nodig: true },
      { pin: "emit", re: /^(EMIT|EMITTER|GND)$/, nodig: true },
      { pin: "vp", re: /^(V\+|VCC|VP)$/ },
      { pin: "vm", re: /^(V-|V−|VEE|VM)$/ },
    ],
    uitleg: "comparator met open collector (gedrag)",
  };
}

/** Een serie-spanningsreferentie: de uitgang volgt de ingang tot de nominale spanning. */
function referentie(volt) {
  const naam = `VREF_${String(volt).replace(".", "V")}`;
  return {
    naam,
    tekst: [
      `* Spanningsreferentie ${volt} V, gedrag (Omnium). Valt weg onder ${volt} V + 0,5 V aan de ingang.`,
      `.subckt ${naam} vin gnd vout`,
      `Bref r gnd V = min(${volt}, max(0, V(vin,gnd)-0.5))`,
      "Rout r vout 0.1",
      "Rl_in vin gnd 1Meg",
      `.ends ${naam}`,
    ].join("\n"),
    pinnen: [
      { pin: "vin", re: /^(VIN|IN|V\+|VDD|VCC)$/, nodig: true },
      { pin: "gnd", re: /^(GND|VSS)$/, nodig: true },
      { pin: "vout", re: /^(VOUT|OUT|VREF)$/, nodig: true },
    ],
    uitleg: `spanningsreferentie ${volt} V (gedrag)`,
  };
}

/**
 * De catalogus: `herken` op de typenaam (de waarde op het schema of de naam in de bibliotheek).
 * @type {{id: string, herken: RegExp, soort: "subckt"|"bronnen", maak?: (m: RegExpExecArray) => any, uitgang?: RegExp, uitleg?: string}[]}
 */
const CATALOGUS = [
  { id: "mux-4051", herken: /(?<![0-9])4051(?![0-9])/, soort: "subckt", maak: mux4051 },
  { id: "comparator-311", herken: /(?<![0-9])LM[123]11(?![0-9])/i, soort: "subckt", maak: comparator311 },
  {
    id: "referentie-adr42x", herken: /ADR42([0135])/i, soort: "subckt",
    maak: (m) => referentie({ 0: 2.048, 1: 2.5, 3: 3, 5: 5 }[m[1]]),
  },
  // DAC's met een seriële ingang: AD5724/34/54 (vier kanalen), DAC088/108/128S085 (acht kanalen).
  { id: "dac-ad57x4", herken: /AD57[235]4/i, soort: "bronnen", uitgang: /^VOUT_?([A-D])$/, uitleg: "DAC, vier uitgangen als bron" },
  { id: "dac-s085", herken: /DAC(08|10|12)8S085/i, soort: "bronnen", uitgang: /^VOUT_?([A-H])$/, uitleg: "DAC, acht uitgangen als bron" },
];

/**
 * Het ingebouwde model voor een onderdeel, of null. Weerstand, condensator, spoel en potmeter
 * doen niet mee: daar is de waarde een getal, geen typenaam.
 * @param {any} onderdeel
 * @returns {null | {id: string, soort: "subckt", naam: string, tekst: string, pinnen: {pin: string, re: RegExp, nodig?: boolean}[], uitleg: string}
 *   | {id: string, soort: "bronnen", uitgang: RegExp, uitleg: string}}
 */
export function chipmodelVoor(onderdeel) {
  if (!onderdeel || /^(weerstand|condensator|spoel|potmeter|dubbelepotmeter)$/.test(onderdeel.elementType)) return null;
  const bieb = String(onderdeel.data?.bibliotheek || "");
  const namen = [onderdeel.data?.waarde, bieb.slice(bieb.indexOf(":") + 1)].map((n) => String(n || "")).filter(Boolean);
  for (const c of CATALOGUS) {
    for (const n of namen) {
      const m = c.herken.exec(n);
      if (!m) continue;
      if (c.soort === "bronnen") return { id: c.id, soort: "bronnen", uitgang: /** @type {RegExp} */ (c.uitgang), uitleg: c.uitleg || "" };
      return { id: c.id, soort: "subckt", .../** @type {any} */ (c.maak)(m) };
    }
  }
  return null;
}

/**
 * De pootjes van het onderdeel bij de pinnen van een model: pin → pootje (of undefined).
 * Elk pootje wordt hooguit één keer gebruikt, in de volgorde van de pinnen.
 * @param {{pin: string, re: RegExp}[]} pinnen
 * @param {any[]} pootjes
 * @returns {Map<string, any>}
 */
export function pootjesBijPinnen(pinnen, pootjes) {
  const vrij = new Set(pootjes);
  /** @type {Map<string, any>} */
  const uit = new Map();
  for (const { pin, re } of pinnen) {
    const p = [...vrij].find((x) => re.test(kaleNaam(x.naam)));
    if (p) {
      uit.set(pin, p);
      vrij.delete(p);
    }
  }
  return uit;
}
