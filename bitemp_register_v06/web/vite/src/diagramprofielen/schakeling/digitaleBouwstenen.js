// @ts-check
/**
 * digitaleBouwstenen — logica en geheugen als gewone SPICE-regels, voor de gedragsmodellen in
 * chipmodellen.js, digitaleModellen.js en digitalePoorten.js (afgesplitst in 1.44.0, 24-12). Puur.
 */

/** Een zachte drempel (0..1) in plaats van een harde sprong: dat rekent de simulator rustiger. */
export const drempel = (uitdrukking, steilheid = 20) => `0.5*(1+tanh(${steilheid}*(${uitdrukking})))`;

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
export const vergrendel = (k) => `5u*(${drempel(`V(${k})-0.5`, 10)}-V(${k}))`;

/** Een logisch pootje (0..1) uit de spanning op een pin, met de drempel op VDD/2. */
export const logisch = (knoop, pin) => `B_${knoop} ${knoop} 0 V = ${drempel(`V(${pin},vss)-V(vdd,vss)/2`, 20)}`;

/**
 * Een flankgestuurde D-flipflop (master-slave) uit twee geheugenknopen. Bij een lage klok volgt
 * de master zijn ingang `d`; op de opgaande flank bevriest hij en neemt de slave `q` hem over.
 * Master en slave staan nooit tegelijk open (`mo` en `so`, met een gat rond de halve klok), zodat
 * ook een trage flank geen stand doorlaat. `r` zet beide op 0.
 * @param {string} naam - voorvoegsel van de knopen
 * @param {string} d - de ingang als uitdrukking (0..1)
 * @returns {string[]} regels; de uitgang is knoop `${naam}q`
 */
export function dFlipflop(naam, d) {
  const [m, q] = [`${naam}m`, `${naam}q`];
  return [
    `C_${m} ${m} 0 1n`,
    `B_${m} 0 ${m} I = 50u*(V(mo)*(1-V(r))*((${d})-V(${m})) - V(r)*V(${m})) + ${vergrendel(m)}`,
    `C_${q} ${q} 0 1n`,
    `B_${q} 0 ${q} I = 50u*(V(so)*(1-V(r))*(V(${m})-V(${q})) - V(r)*V(${q})) + ${vergrendel(q)}`,
  ];
}

/** De klok van een flipflop: `k` (0..1) wordt de open-tijden van master (`mo`) en slave (`so`). */
export const klokFasen = (k, mo = "mo", so = "so") => [
  `B_${mo} ${mo} 0 V = ${drempel(`0.35-V(${k})`, 30)}`,
  `B_${so} ${so} 0 V = ${drempel(`V(${k})-0.65`, 30)}`,
];

/** Een CMOS-uitgang: VSS of VDD naar de logische waarde, achter 500 Ω. */
export const uitgang = (pin, logica) => [`B_u${pin} u${pin} 0 V = V(vss)+V(vdd,vss)*(${logica})`, `R_u${pin} u${pin} ${pin} 500`];

/**
 * Eén trap van een schuif- of opslagregister: master-slave zoals `dFlipflop`, met een eigen klok en
 * een dwang. Is `dwang` (0..1) hoog, dan gaan beide knopen meteen naar `doel`, ook zonder klok.
 * @param {string} naam - voorvoegsel; de uitgang is knoop `${naam}q`
 * @param {string} d - de ingang als uitdrukking (0..1)
 * @param {{mo: string, so: string, dwang: string, doel?: string}} op - knopen van klokFasen, en uitdrukkingen
 */
export function trap(naam, d, { mo, so, dwang, doel = "0" }) {
  const [m, q] = [`${naam}m`, `${naam}q`];
  return [
    `C_${m} ${m} 0 1n`,
    `B_${m} 0 ${m} I = 50u*(V(${mo})*(1-${dwang})*((${d})-V(${m})) + ${dwang}*((${doel})-V(${m}))) + ${vergrendel(m)}`,
    `C_${q} ${q} 0 1n`,
    `B_${q} 0 ${q} I = 50u*(V(${so})*(1-${dwang})*(V(${m})-V(${q})) + ${dwang}*((${doel})-V(${q}))) + ${vergrendel(q)}`,
  ];
}

// ── De 74-serie (hierheen in 1.45.0, uit digitaleModellen.js) ────────────────────────────────

export const reeks = (/** @type {number} */ n, van = 0) => Array.from({ length: n }, (_, i) => i + van);
/** Pinnen op nummer: `opNummer({clk: 11, …})`. VDD en VSS zijn altijd nodig. */
export const opNummer = (/** @type {Record<string, number>} */ kaart) =>
  Object.entries(kaart).map(([pin, nr]) => ({ pin, nummer: String(nr), ...(/^(vdd|vss)$/.test(pin) ? { nodig: true } : {}) }));
export const lek = (/** @type {string[]} */ pinnen) => pinnen.map((p) => `R_l${p} ${p} vss 1G`);

/** De drempel van een ingang van de 74-serie: TTL-niveau (HCT, AHCT, ACT) of de halve voeding. */
export const halve = (ttl) => (ttl ? "1.4" : "V(vdd,vss)/2");
export const isTtl = (familie) => /CT$/i.test(familie);
/** Het niveau van een ingang (0..1), als uitdrukking. */
export const niveau = (pin, ttl) => drempel(`V(${pin},vss)-${halve(ttl)}`, 20);
/** Een ingang als logische knoop (0..1). */
export const ingang = (knoop, pin, ttl) => `B_${knoop} ${knoop} 0 V = ${niveau(pin, ttl)}`;
/** Een gewone uitgang van de 74-serie: 50 Ω naar VDD of VSS. */
export const uit74 = (pin, logica) => [`B_u${pin} u${pin} vss V = V(vdd,vss)*(${logica})`, `R_u${pin} u${pin} ${pin} 50`];
/** Een uitgang die los kan (`aan` 0..1): 50 Ω naar VDD of VSS, of alleen het lek van 1 GΩ. */
export const uitLos = (pin, logica, aan) => [`B_u${pin} ${pin} vss I = (V(${pin},vss)-V(vdd,vss)*(${logica}))*(${aan})/50`, `R_u${pin} ${pin} vss 1G`];

export const model = (naam, kop, poorten, regels, voor = []) => [...voor, `* ${kop} (Omnium).`, `.subckt ${naam} ${poorten.join(" ")}`, ...regels.flat(Infinity), `.ends ${naam}`].join("\n");

/** De pinnen van een losse poort (SOT-23-5): naam, of het nummer als dat de naam is. */
export function enkel(paren) {
  return [
    ...paren.map(([pin, namen, nr]) => ({ pin, re: new RegExp(`^(${namen}|${nr})$`), nodig: pin !== "oe" })),
    { pin: "vdd", re: /^(VCC|VDD|5)$/, nodig: true },
    { pin: "vss", re: /^(GND|VSS|3)$/, nodig: true },
  ];
}

/** `SN74HC595N`, `74HCT14`, `74LVC1G125`: de familie staat in groep 1. Geen LS: andere ingangsstromen. */
export const type74 = (/** @type {string} */ nummers) => new RegExp(`^(?:[A-Z]{2})?74(HCT|HC|AHCT|AHC|VHCT|VHC|ACT|AC|LVC|LV)(?:${nummers})(?![0-9G])`, "i");
export const reeks74 = (id, nummers, maak) => ({ id, herken: type74(nummers), soort: /** @type {const} */ ("subckt"), maak: (/** @type {RegExpExecArray} */ m) => maak(isTtl(m[1])) });
/** Een type uit de 4000-serie: `CD4011BE`, `HEF4093BP`, `4001`. Niet 1N4001: het type staat vooraan. */
export const type4000 = (type) => new RegExp(`^(?:CD|HEF|HCF|MC1|TC|NTE)?${type}(?!\\d)`, "i");
