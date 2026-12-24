// @ts-check
/**
 * digitaleBouwstenen — logica en geheugen als gewone SPICE-regels, voor de gedragsmodellen in
 * chipmodellen.js en digitaleModellen.js (afgesplitst in 1.44.0, 24-12). Puur.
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
