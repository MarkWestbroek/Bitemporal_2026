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
      // "A" is bij KiCad (74HC4051) het gemeenschappelijke pootje en bij de CD4051 de laagste keuzelijn:
      // wie zijn eigen naam heeft gaat voor, "A" vult wat dan nog mist (`anders`). Het
      // gemeenschappelijke pootje krijgt "A" alleen als de keuzelijn al gevonden is (`mits`).
      { pin: "z", re: /^(Z|X|COM|COMMON|COMOUTIN|COMINOUT)$/, anders: /^A$/, mits: "s0", nodig: true },
      { pin: "s0", re: /^(S0|SEL0|ADDRA)$/, anders: /^A$/, nodig: true },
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
 * de drempel niet klappert. **De eerste 20 µs staat hij uit** (1.36.1). In een oscillator met een
 * integrator ligt het werkpunt noodzakelijk precies op de omslag (alleen daar loopt er geen stroom
 * in de integrator), en bij een trage oscillator groeit een klein duwtje (1.35.2: 1 µA) daar pas
 * na seconden uit; een duwtje dat elke seconde terugkwam hield de klok van de sequencer toevallig
 * gaande (bevinding SIMSCH). Uit bij de start zet de schakeling duidelijk aan één kant van de
 * omslag; een comparator die aan hoort te staan, gaat na 20 µs weer aan. Getoetst op de oscillator met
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
      // De eerste 20 µs is het doel van `c` 0 (de comparator uit), daarna de drempel. De periode
      // van de puls is 1e9 s: een PULSE herhaalt zich.
      `Bt 0 c I = 200u*((1-V(start))*V(c0)-V(c)) + 5u*(${drempel("V(c)-0.5", 10)}-V(c))`,
      "V_start start 0 PULSE(0 1 0 1n 1n 20u 1e9)",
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
      // Bij KiCad heeft de uitgang geen naam; dan is het nummer (7, DIP en SOIC) de naam.
      { pin: "out", re: /^(OUT|COL|COLLECTOR|OUTPUT|7)$/, nodig: true },
      { pin: "emit", re: /^(EMIT|EMITTER|GND)$/, nodig: true },
      { pin: "vp", re: /^(V\+|VCC|VP)$/ },
      { pin: "vm", re: /^(V-|V−|VEE|VM)$/ },
    ],
    uitleg: "comparator met open collector (gedrag)",
  };
}

// ── Digitale bouwstenen (1.36.0) ─────────────────────────────────────────────────────────────
// Geheugen in een netlijst die ngspice én de live motor rekenen (ADR-0018; vorm afgestemd met
// CC-SPICE, 13-12): geen XSPICE (de ngspice in de browser kent geen A-elementen) en geen eigen
// element in de kern, maar condensatoren en stroombronnen. Logica loopt intern van 0 tot 1 volt
// ten opzichte van knoop 0; alleen de pootjes kennen VDD en VSS.
//  - Een knoop volgt zijn doel met τ = 20 µs (1 nF, 50 µS): niet ver onder de stap van de live
//    motor (21 µs bij 48 kHz), anders slingert de trapeziumregel daar van teken.
//  - Een zwakke vergrendeling (5 µS, ruim onder C/dt) duwt een vasthoudende knoop naar 0 of 1:
//    een stand zakt niet weg, ook niet bij een klok van seconden, en het werkpunt is eenduidig.
//  - Drempels op de pootjes: 20 per volt rond VDD/2.

/** De vergrendeling van een geheugenknoop: zwak naar 0 of 1. */
const vergrendel = (k) => `5u*(${drempel(`V(${k})-0.5`, 10)}-V(${k}))`;

/** Een logisch pootje (0..1) uit de spanning op een pin, met de drempel op VDD/2. */
const logisch = (knoop, pin) => `B_${knoop} ${knoop} 0 V = ${drempel(`V(${pin},vss)-V(vdd,vss)/2`, 20)}`;

/**
 * Een flankgestuurde D-flipflop (master-slave) uit twee geheugenknopen. Bij een lage klok volgt
 * de master zijn ingang `d`; op de opgaande flank bevriest hij en neemt de slave `q` hem over.
 * Master en slave staan nooit tegelijk open (`mo` en `so`, met een gat rond de halve klok), zodat
 * ook een trage flank geen stand doorlaat. `r` zet beide op 0.
 * @param {string} naam - voorvoegsel van de knopen
 * @param {string} d - de ingang als uitdrukking (0..1)
 * @returns {string[]} regels; de uitgang is knoop `${naam}q`
 */
function dFlipflop(naam, d) {
  const [m, q] = [`${naam}m`, `${naam}q`];
  return [
    `C_${m} ${m} 0 1n`,
    `B_${m} 0 ${m} I = 50u*(V(mo)*(1-V(r))*((${d})-V(${m})) - V(r)*V(${m})) + ${vergrendel(m)}`,
    `C_${q} ${q} 0 1n`,
    `B_${q} 0 ${q} I = 50u*(V(so)*(1-V(r))*(V(${m})-V(${q})) - V(r)*V(${q})) + ${vergrendel(q)}`,
  ];
}

/** De klok van een flipflop: `k` (0..1) wordt de open-tijden van master (`mo`) en slave (`so`). */
const klokFasen = (k) => [
  `B_mo mo 0 V = ${drempel(`0.35-V(${k})`, 30)}`,
  `B_so so 0 V = ${drempel(`V(${k})-0.65`, 30)}`,
];

/** Een CMOS-uitgang: VSS of VDD naar de logische waarde, achter 500 Ω. */
const uitgang = (pin, logica) => [`B_u${pin} u${pin} 0 V = V(vss)+V(vdd,vss)*(${logica})`, `R_u${pin} u${pin} ${pin} 500`];

/**
 * De decadeteller 4017: telt op de opgaande flank van CLK zolang CKEN laag is, RESET zet hem op 0.
 * Van binnen een Johnson-teller van vijf trappen (zoals de chip zelf): de eerste trap krijgt de
 * omgekeerde laatste, elke volgende de vorige. Twee trappen samen geven welke van Q0..Q9 hoog is;
 * CO is hoog bij 0 tot en met 4. De eerste 50 µs staat hij in reset, dus hij begint op 0 (de echte
 * chip begint ergens; een schema reset hem). Geen schmitt-trigger op CLK: een
 * trage klok met ruis kan dubbel tellen (de echte chip heeft hysterese).
 */
function teller4017() {
  const s = (i) => `V(t${i}q)`;
  const hoog = (i) => drempel(`${s(i)}-0.5`, 20);
  const laag = (i) => `(1-${hoog(i)})`;
  const decodeer = [
    `${laag(0)}*${laag(4)}`, `${hoog(0)}*${laag(1)}`, `${hoog(1)}*${laag(2)}`, `${hoog(2)}*${laag(3)}`, `${hoog(3)}*${laag(4)}`,
    `${hoog(0)}*${hoog(4)}`, `${laag(0)}*${hoog(1)}`, `${laag(1)}*${hoog(2)}`, `${laag(2)}*${hoog(3)}`, `${laag(3)}*${hoog(4)}`,
  ];
  const q = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  return {
    naam: "CNT4017",
    tekst: [
      "* 4017: decadeteller met tien uitgangen, gedrag (Omnium). Johnson-teller uit vijf D-flipflops.",
      `.subckt CNT4017 clk cken rst ${q.map((n) => `q${n}`).join(" ")} co vdd vss`,
      logisch("kl", "clk"),
      logisch("inh", "cken"),
      logisch("rl", "rst"),
      // Reset bij het aanzetten (de eerste 50 µs): zonder kiest het werkpunt van ngspice zelf een
      // stand van de flipflops. In het werkpunt staat de puls op 1. Een PULSE herhaalt zich: de
      // breedte en de periode zijn daarom 1e9 s (1.36.1; met 1 en 2 s kwam de reset elke 2 s terug).
      "V_por por 0 PULSE(1 0 50u 1u 1u 1e9 2e9)",
      "B_r r 0 V = 1-(1-V(rl))*(1-V(por))",
      "B_k k 0 V = V(kl)*(1-V(inh))",
      ...klokFasen("k"),
      ...dFlipflop("t0", `1-${s(4)}`),
      ...[1, 2, 3, 4].flatMap((i) => dFlipflop(`t${i}`, s(i - 1))),
      ...q.flatMap((n) => uitgang(`q${n}`, decodeer[n])),
      ...uitgang("co", laag(4)),
      // Lek naar VSS: een los pootje is laag (CKEN en RESET los = tellen).
      ...["clk", "cken", "rst", "vdd"].map((p) => `R_l${p} ${p} vss 1G`),
      ".ends CNT4017",
    ].join("\n"),
    pinnen: [
      { pin: "clk", re: /^(CLK|CP0|CP|CLOCK)$/, nodig: true },
      { pin: "cken", re: /^(CKEN|CP1|INH|CE|CLKINH|CLOCKINHIBIT|EN|ENABLE|CLOCKENABLE)$/ },
      { pin: "rst", re: /^(RESET|RST|MR|R)$/ },
      ...q.map((n) => ({ pin: `q${n}`, re: new RegExp(`^(Q|O)${n}$`) })),
      { pin: "co", re: /^(COUT|CO|CARRY|CARRYOUT|Q5-9)$/ },
      { pin: "vdd", re: /^(VDD|VCC)$/, nodig: true },
      { pin: "vss", re: /^(VSS|GND)$/, nodig: true },
    ],
    uitleg: "decadeteller (gedrag, Johnson-teller)",
  };
}

/**
 * Eén helft van de 4013: een D-flipflop op de opgaande flank van CLK, met SET en RESET die meteen
 * werken (hoog = actief, ook zonder klok). Beide hoog: Q én Q̄ hoog, zoals de chip. Master-slave
 * zoals `dFlipflop`, maar SET en RESET zetten beide knopen naar hun doel. De eerste 50 µs staat hij
 * in reset (een schema zet hem anders zelf; de echte chip begint ergens).
 * Apart subcircuit (`DFF4013H`), zodat de live motor een toestandsdiagram per flipflop kan nemen.
 */
const HELFT_4013 = [
  "* 4013, één helft: D-flipflop met set en reset, gedrag (Omnium).",
  ".subckt DFF4013H clk d r s q qn vdd vss",
  logisch("kl", "clk"),
  logisch("dl", "d"),
  logisch("rl", "r"),
  logisch("sl", "s"),
  "V_por por 0 PULSE(1 0 50u 1u 1u 1e9 2e9)",
  // f: SET of RESET (of de reset bij het aanzetten) houdt beide knopen vast; t: waarheen (SET wint).
  "B_f f 0 V = 1-(1-V(rl))*(1-V(sl))*(1-V(por))",
  "B_t t 0 V = V(sl)",
  ...klokFasen("kl"),
  "C_m m 0 1n",
  `B_m 0 m I = 50u*((1-V(f))*V(mo)*(V(dl)-V(m)) + V(f)*(V(t)-V(m))) + ${vergrendel("m")}`,
  "C_v v 0 1n",
  `B_v 0 v I = 50u*((1-V(f))*V(so)*(V(m)-V(v)) + V(f)*(V(t)-V(v))) + ${vergrendel("v")}`,
  ...uitgang("q", drempel("V(v)-0.5", 20)),
  ...uitgang("qn", `1-${drempel("V(v)-0.5", 20)}*(1-V(sl)*V(rl))`),
  ...["clk", "d", "r", "s", "vdd"].map((p) => `R_l${p} ${p} vss 1G`),
  ".ends DFF4013H",
].join("\n");

/**
 * De 4013: twee D-flipflops in één behuizing, elk een `DFF4013H`. De pootjes gaan op nummer (DIP en
 * SOIC: 1 Q1, 2 Q̄1, 3 CLK1, 4 R1, 5 D1, 6 S1, 7 VSS, 8 S2, 9 D2, 10 R2, 11 CLK2, 12 Q̄2, 13 Q2,
 * 14 VDD): in KiCad heten de pinnen van beide helften hetzelfde (D, C, R, S, Q, ~{Q}).
 */
function flipflop4013() {
  const helft = (n) => [`clk${n}`, `d${n}`, `r${n}`, `s${n}`, `q${n}`, `qn${n}`];
  return {
    naam: "CD4013",
    tekst: [
      HELFT_4013,
      "* 4013: twee D-flipflops met set en reset (Omnium).",
      `.subckt CD4013 ${helft(1).join(" ")} ${helft(2).join(" ")} vdd vss`,
      `X1 ${helft(1).join(" ")} vdd vss DFF4013H`,
      `X2 ${helft(2).join(" ")} vdd vss DFF4013H`,
      ".ends CD4013",
    ].join("\n"),
    pinnen: [
      // In de volgorde van de poorten van CD4013 (zo komt de X-regel eruit).
      ...[["clk1", "3"], ["d1", "5"], ["r1", "4"], ["s1", "6"], ["q1", "1"], ["qn1", "2"], ["clk2", "11"], ["d2", "9"], ["r2", "10"], ["s2", "8"], ["q2", "13"], ["qn2", "12"]].map(([pin, nummer]) => ({ pin, nummer })),
      { pin: "vdd", nummer: "14", nodig: true },
      { pin: "vss", nummer: "7", nodig: true },
    ],
    uitleg: "twee D-flipflops met set en reset (gedrag)",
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

// ── Analoge chips en losse halfgeleiders uit de bibliotheek (1.43.0) ─────────────────────────

/**
 * De timer 555. Drie weerstanden van 5k zetten de drempels op 1/3 en 2/3 van VCC (CTRL verlegt
 * ze); TRIG onder de lage drempel zet de uitgang hoog, THR boven de hoge zet hem laag, RESET laag
 * wint van allebei en TRIG wint van THR. DIS trekt naar GND als de uitgang laag is.
 * De stand is een geheugenknoop zoals bij de 4017, met τ = 5 µs (zie comparator311): bij 1 kHz klopt de
 * toon binnen 0,5 %, bij 10 kHz is hij ongeveer 4 % te laag. De eerste 20 µs staat hij in reset, zodat een oscillator aanloopt.
 * Bipolair (NE555): hoog is VCC − 1,4 V; CMOS (TLC555, LMC555, ICM7555): hoog is VCC.
 */
function timer555(cmos) {
  const naam = cmos ? "TIMER555C" : "TIMER555";
  const r = cmos ? "100k" : "5k";
  return {
    naam,
    tekst: [
      `* 555: timer, gedrag (Omnium)${cmos ? ", CMOS" : ""}. Reactietijd 5 us.`,
      `.subckt ${naam} gnd trig out reset ctrl thr dis vcc`,
      `Ra vcc ctrl ${r}`, `Rb ctrl half ${r}`, `Rc half gnd ${r}`,
      "V_start start 0 PULSE(0 1 0 1n 1n 20u 1e9)",
      `B_r r 0 V = 1-(1-V(start))*${drempel("V(reset,gnd)-0.7", 20)}`,
      // Elke drempel schuift 5 % van VCC mee met de stand (hysterese): een omslag die begint, zet
      // door. Zonder dat geleidt DIS bij de drempel al half en blijft de condensator daar hangen.
      `B_s s 0 V = (1-V(r))*${drempel("V(half,trig)+0.05*V(vcc,gnd)*V(q)", 200)}`,
      `B_u u 0 V = 1-(1-V(r))*(1-(1-V(s))*${drempel("V(thr,ctrl)+0.05*V(vcc,gnd)*(1-V(q))", 200)})`,
      "C_q q 0 1n",
      `B_q 0 q I = 200u*(V(s)*(1-V(q))-V(u)*V(q)) + ${vergrendel("q")}`,
      // DIS en de uitgang gaan pas om als het geheugen zelf al naar 0 trekt (q onder 0,42): zit DIS
      // direct aan THR (eenmalige puls), dan neemt het ontladen meteen de aandrijving weg.
      `B_h h 0 V = ${drempel("V(q)-0.36", 80)}`,
      `B_o o gnd V = V(h)*max(0, V(vcc,gnd)-${cmos ? 0 : 1.4})`,
      "R_o o out 10",
      "B_d dis gnd I = V(dis,gnd)*((1-V(h))/15+1e-9)",
      ...["trig", "thr", "dis"].map((p) => `R_l${p} ${p} gnd 1G`),
      // Los pootje RESET: hoog, zoals in de praktijk.
      "R_rst vcc reset 1Meg",
      `.ends ${naam}`,
    ].join("\n"),
    pinnen: [
      { pin: "gnd", re: /^(GND|VSS)$/, nodig: true },
      { pin: "trig", re: /^(TRIG|TRIGGER|TR)$/, nodig: true },
      { pin: "out", re: /^(OUT|OUTPUT|Q)$/, nodig: true },
      { pin: "reset", re: /^(RESET|RST|R)$/ },
      { pin: "ctrl", re: /^(CTRL|CONT|CONTROL|CV)$/ },
      { pin: "thr", re: /^(THR|THRES|THRESHOLD)$/, nodig: true },
      { pin: "dis", re: /^(DIS|DISCH|DISCHARGE)$/ },
      { pin: "vcc", re: /^(VCC|VDD|V\+)$/, nodig: true },
    ],
    uitleg: `timer 555 (gedrag${cmos ? ", CMOS" : ""})`,
  };
}

/**
 * Een vaste spanningsregelaar: de uitgang houdt `volt`, en zakt mee als de ingang minder dan
 * `val` volt hoger staat. De ingang levert de stroom van de uitgang plus een ruststroom.
 * Geen stroombegrenzing, ruis of temperatuur. `negatief`: de 79xx.
 */
function regelaar(volt, { val, rust, negatief = false }) {
  const naam = `REG_${negatief ? "M" : "P"}${String(volt).replace(".", "V")}_${String(val).replace(".", "V")}`;
  const [hoog, laag] = negatief ? ["gnd", "vin"] : ["vin", "gnd"];
  return {
    naam,
    tekst: [
      `* Spanningsregelaar ${negatief ? "-" : ""}${volt} V, gedrag (Omnium). Heeft ${val} V verschil nodig.`,
      `.subckt ${naam} vin gnd vout`,
      `B_r r gnd V = ${negatief ? "-" : ""}min(${volt}, max(0, V(${hoog},${laag})-${val}))`,
      "R_r r m 0.05",
      "V_m m vout 0",
      "B_i vin gnd I = I(V_m)",
      `R_q vin gnd ${Math.round(volt / rust)}`,
      `.ends ${naam}`,
    ].join("\n"),
    pinnen: [
      { pin: "vin", re: /^(VIN|VI|IN|INPUT|INGANG)$/, nodig: true },
      { pin: "gnd", re: /^(GND|COM)$/, nodig: true },
      { pin: "vout", re: /^(VOUT|VO|OUT|OUTPUT|UIT|UITGANG)$/, nodig: true },
    ],
    uitleg: `spanningsregelaar ${negatief ? "−" : ""}${String(volt).replace(".", ",")} V (gedrag)`,
  };
}

/**
 * De SSI2164 (en SSM2164, V2164): vier spanningsgestuurde versterkers met stroom in en stroom uit.
 * Uit de datasheet (Sound Semiconductor, rev. 3.4): −33 mV/dB, 0 V = versterking 1, hooguit
 * +20 dB; de stuuringang is 10k; de ingang verwerkt 1 mA top. Stroom die de ingang in gaat, komt
 * de uitgang uit: met een opamp erachter staat het signaal in tegenfase. MODE verandert alleen
 * ruis en vervorming en doet hier niets; ruis, offset en temperatuur zitten er niet in.
 */
function vca2164() {
  const n4 = [1, 2, 3, 4];
  return {
    naam: "VCA2164",
    tekst: [
      "* SSI2164: vier VCA's, stroom in en uit, -33 mV/dB, gedrag (Omnium).",
      ".subckt VCA2164 " + n4.map((n) => `in${n} vc${n} out${n}`).join(" ") + " gnd vp vm",
      ...n4.flatMap((n) => [
        `V_m${n} in${n} x${n} 0`,
        `R_x${n} x${n} gnd 10`,
        `R_c${n} vc${n} gnd 10k`,
        // 0,115129 = ln(10)/20: van dB naar een factor.
        `B_g${n} g${n} 0 V = exp(-0.115129/0.033*min(max(V(vc${n},gnd),-0.66),3.3))`,
        `B_o${n} gnd out${n} I = V(g${n})*min(max(I(V_m${n}),-1m),1m)`,
        `R_o${n} out${n} gnd 10Meg`,
      ]),
      // Voedingsstroom: 6 mA bij 15 V.
      "R_vp vp gnd 2.5k", "R_vm vm gnd 2.5k",
      ".ends VCA2164",
    ].join("\n"),
    pinnen: [
      ...n4.flatMap((n) => [
        { pin: `in${n}`, re: new RegExp(`^I?_?IN_?${n}$`) },
        { pin: `vc${n}`, re: new RegExp(`^VC_?${n}$`) },
        { pin: `out${n}`, re: new RegExp(`^I?_?OUT_?${n}$`) },
      ]),
      { pin: "gnd", re: /^(GND|AGND)$/, nodig: true },
      { pin: "vp", re: /^(V\+|VCC|VP)$/ },
      { pin: "vm", re: /^(V-|V−|VEE|VM)$/ },
    ],
    uitleg: "vier VCA's, stroom in en uit (gedrag, −33 mV/dB)",
  };
}

/** Een MOSFET van het verrijkingstype (level 1) met zijn ingebouwde diode. */
function mosfet(naam, p, uitleg) {
  return {
    naam,
    tekst: [
      `* ${naam}: ${p ? "P" : "N"}-kanaal MOSFET, level 1 (Omnium). Drempel ${p ? "-2" : "2.1"} V.`,
      `.subckt ${naam} d g s`,
      `M1 d g s s M${naam}`,
      `D1 ${p ? "d s" : "s d"} D${naam}`,
      "R_g g s 1G",
      `.model M${naam} ${p ? "PMOS(level=1 vto=-2 kp=0.2)" : "NMOS(level=1 vto=2.1 kp=0.1)"}`,
      `.model D${naam} D(is=1e-12 rs=0.5)`,
      `.ends ${naam}`,
    ].join("\n"),
    pinnen: [
      { pin: "d", re: /^(D|DRAIN)$/, nodig: true },
      { pin: "g", re: /^(G|GATE)$/, nodig: true },
      { pin: "s", re: /^(S|SOURCE)$/, nodig: true },
    ],
    uitleg,
  };
}

/** BAT54S: twee schottkydiodes in serie; 1 = anode, 3 = midden, 2 = kathode (SOT-23). */
function bat54s() {
  return {
    naam: "BAT54S",
    tekst: [
      "* BAT54S: twee schottkydiodes in serie (Omnium). 0,32 V bij 1 mA, 0,4 V bij 10 mA.".replace(/(\d),(\d)/g, "$1.$2"),
      ".subckt BAT54S a k mid",
      "D1 a mid DBAT54", "D2 mid k DBAT54",
      ".model DBAT54 D(is=1e-7 n=1.35 rs=3 bv=30 ibv=2e-6)",
      ".ends BAT54S",
    ].join("\n"),
    pinnen: [{ pin: "a", nummer: "1" }, { pin: "k", nummer: "2" }, { pin: "mid", nummer: "3", nodig: true }],
    uitleg: "twee schottkydiodes in serie",
  };
}

/** Een diode die als chip in de bibliotheek staat (pootjes A en K). */
function losseDiode() {
  return {
    naam: "DIODE1",
    tekst: ["* Gewone diode (Omnium).", ".subckt DIODE1 a k", "D1 a k DDIODE1", ".model DDIODE1 D", ".ends DIODE1"].join("\n"),
    pinnen: [{ pin: "a", re: /^(A|ANODE)$/, nodig: true }, { pin: "k", re: /^(K|C|CATHODE|KATHODE)$/, nodig: true }],
    uitleg: "diode (standaardmodel)",
  };
}

/**
 * Een TVS zonder bekende klemspanning: alleen een lek. Als gewone diode zou hij het signaal al bij
 * 0,7 V kortsluiten; een echte TVS doet in bedrijf niets.
 */
function tvs() {
  return {
    naam: "TVSLEK",
    tekst: ["* TVS in rust: alleen lek (Omnium).", ".subckt TVSLEK a b", "R1 a b 10Meg", ".ends TVSLEK"].join("\n"),
    pinnen: [{ pin: "a", nummer: "1", nodig: true }, { pin: "b", nummer: "2", nodig: true }],
    uitleg: "TVS in rust: alleen lek, hij klemt niet",
  };
}

const VASTE_SPANNING = "05|06|08|09|10|12|15|18|24";
/** `33` of `3.3` → 3,3 V. */
const tiende = (m) => Number(`${m[1]}.${m[2]}`);

/**
 * De catalogus: `herken` op de typenaam (de waarde op het schema of de naam in de bibliotheek).
 * @type {{id: string, herken: RegExp, soort: "subckt"|"bronnen", maak?: (m: RegExpExecArray) => any, uitgang?: RegExp, uitleg?: string}[]}
 */
const CATALOGUS = [
  { id: "mux-4051", herken: /(?<![0-9])4051(?![0-9])/, soort: "subckt", maak: mux4051 },
  { id: "teller-4017", herken: /(?<![0-9])4017(?![0-9])/, soort: "subckt", maak: teller4017 },
  { id: "flipflop-4013", herken: /(?<![0-9])4013(?![0-9])/, soort: "subckt", maak: flipflop4013 },
  { id: "comparator-311", herken: /(?<![0-9])LM[123]11(?![0-9])/i, soort: "subckt", maak: comparator311 },
  {
    id: "referentie-adr42x", herken: /ADR42([0135])/i, soort: "subckt",
    maak: (m) => referentie({ 0: 2.048, 1: 2.5, 3: 3, 5: 5 }[m[1]]),
  },
  { id: "timer-555", herken: /^(NE|LM|SE|SA|NA)?555(?!\d)/i, soort: "subckt", maak: () => timer555(false) },
  { id: "timer-555-cmos", herken: /^(TLC|LMC|ICM7|TS)555(?!\d)/i, soort: "subckt", maak: () => timer555(true) },
  // Alleen bekende voorvoegsels: AD7805 en ADS7806 zijn omzetters.
  {
    id: "regelaar-78xx", herken: new RegExp(`^(?:L|LM|MC|UA|KA|NJM)?78([LM]?)(${VASTE_SPANNING})(?!\\d)`, "i"), soort: "subckt",
    maak: (m) => regelaar(Number(m[2]), { val: m[1].toUpperCase() === "L" ? 1.7 : 2, rust: 4e-3 }),
  },
  {
    id: "regelaar-79xx", herken: new RegExp(`^(?:L|LM|MC|UA|KA|NJM)?79([LM]?)(${VASTE_SPANNING})(?!\\d)`, "i"), soort: "subckt",
    maak: (m) => regelaar(Number(m[2]), { val: m[1].toUpperCase() === "L" ? 1.7 : 2, rust: 4e-3, negatief: true }),
  },
  { id: "regelaar-1117", herken: /^(?:AMS|LM|LD|NCP|TLV|AZ)1117[A-Z]*-?(1\.?[258]|2\.?[58]|3\.?3|5\.?0)(?!\d)/i, soort: "subckt", maak: (m) => regelaar(Number(m[1].replace(".", "")) / 10, { val: 1.1, rust: 5e-3 }) },
  { id: "regelaar-mcp1700", herken: /^MCP170[0-3]T?-(\d)(\d)0/i, soort: "subckt", maak: (m) => regelaar(tiende(m), { val: 0.2, rust: 2e-6 }) },
  { id: "vca-2164", herken: /^(SSI|SSM|V|AS)2164(?!\d)/i, soort: "subckt", maak: vca2164 },
  { id: "mosfet-2n7002", herken: /^2N700[02]/i, soort: "subckt", maak: () => mosfet("FET2N7002", false, "N-kanaal MOSFET 2N7002 (level 1)") },
  { id: "mosfet-n", herken: /^(Q_NMOS|NMOS|NFET)(?![A-Z])/i, soort: "subckt", maak: () => mosfet("NMOSSTD", false, "N-kanaal MOSFET (standaardmodel)") },
  { id: "mosfet-p", herken: /^(Q_PMOS|PMOS|PFET)(?![A-Z])/i, soort: "subckt", maak: () => mosfet("PMOSSTD", true, "P-kanaal MOSFET (standaardmodel)") },
  { id: "bat54s", herken: /^BAT54S/i, soort: "subckt", maak: bat54s },
  { id: "diode", herken: /^DIODE$/i, soort: "subckt", maak: losseDiode },
  { id: "tvs", herken: /^(D_)?TVS(?![A-Z])/i, soort: "subckt", maak: tvs },
  // DAC's met een seriële ingang: AD5724/34/54 (vier kanalen), DAC088/108/128S085 (acht kanalen).
  { id: "dac-ad57x4", herken: /AD57[235]4/i, soort: "bronnen", uitgang: /^VOUT_?([A-D])$/, uitleg: "DAC, vier uitgangen als bron" },
  { id: "dac-s085", herken: /DAC(08|10|12)8S085/i, soort: "bronnen", uitgang: /^VOUT_?([A-H])$/, uitleg: "DAC, acht uitgangen als bron" },
];

/**
 * Het ingebouwde model voor een onderdeel, of null. Weerstand, condensator, spoel en potmeter
 * doen niet mee: daar is de waarde een getal, geen typenaam.
 * @param {any} onderdeel
 * @returns {null | {id: string, soort: "subckt", naam: string, tekst: string, pinnen: {pin: string, re?: RegExp, nummer?: string, anders?: RegExp, mits?: string, nodig?: boolean}[], uitleg: string}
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
 * Wat dan nog mist, zoekt in een tweede ronde op zijn tweede naam (`anders`, 1.43.0).
 * Met `mits` telt die tweede naam alleen als die andere pin al een pootje heeft.
 * @param {{pin: string, re?: RegExp, nummer?: string, anders?: RegExp, mits?: string}[]} pinnen
 * @param {any[]} pootjes
 * @returns {Map<string, any>}
 */
export function pootjesBijPinnen(pinnen, pootjes) {
  const vrij = new Set(pootjes);
  /** @type {Map<string, any>} */
  const uit = new Map();
  for (const { pin, re, nummer } of pinnen) {
    // Op nummer (1.37.0, de 4013: beide helften hebben dezelfde pinnamen) of op naam.
    const p = [...vrij].find((x) => (nummer != null ? String(x.data?.nummer ?? "") === nummer : re.test(kaleNaam(x.naam))));
    if (p) {
      uit.set(pin, p);
      vrij.delete(p);
    }
  }
  for (const { pin, anders, mits } of pinnen) {
    if (!anders || uit.has(pin) || (mits && !uit.has(mits))) continue;
    const p = [...vrij].find((x) => anders.test(kaleNaam(x.naam)));
    if (!p) continue;
    uit.set(pin, p);
    vrij.delete(p);
  }
  return uit;
}
