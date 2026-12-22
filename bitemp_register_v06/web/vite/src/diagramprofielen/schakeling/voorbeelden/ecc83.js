// @ts-check
/**
 * Het simulatiemodel van de ECC83 (12AX7), één triodehelft, als modeltekst voor een
 * onderdeeldefinitie (`data.simModel`). Het model van Norman Koren (1996) met zijn gangbare
 * parameters voor de 12AX7: mu 100, ex 1,4, kg1 1060, kp 600, kvb 300, rgi 2k. Geschreven met
 * één stroombron (B-bron), zoals SIMSCH het aanleverde: die vorm rekent ook het toestandsmodel (live).
 * Nagerekend met ngspice door SIMSCH (21-12-2026) in de triodetrap bij 250 V: anode in rust
 * 170,0 V, kathode 1,20 V; 58 keer bij 0,1 V top, 42 keer en scheef bij 2 V top (roosterstroom).
 * De pinnen: A, G, K, in de volgorde van het subcircuit.
 */
export const ECC83_MODEL = `* ECC83 (12AX7), een triodehelft: model van Koren (1996), mu 100, ex 1.4, kg1 1060, kp 600, kvb 300.
.subckt ECC83 A G K
* Anodestroom: Koren, met de hulpspanning E1 binnen de macht geschreven.
B2 A K I=2*pow(max(V(A,K)/600*ln(1+exp(600*(1/100+V(G,K)/sqrt(300+V(A,K)*V(A,K))))),0),1.4)/1060
RCP A K 1G
* Capaciteiten tussen de elektroden.
C1 G K 1.6p
C2 G A 1.7p
C3 A K 0.46p
* Roosterstroom: 2k en een diode naar de kathode.
R1 G 5 2k
D3 5 K DXECC83
.model DXECC83 D(IS=1n RS=1 CJO=10p TT=1n)
.ends ECC83`;

/** De onderdeeldefinitie voor een triodehelft van een ECC83. */
export const ECC83 = {
  naam: "ECC83",
  beschrijving: "Dubbeltriode ECC83 (12AX7), één helft. Simulatiemodel van Koren (1996); rekent in ngspice en live.",
  sim: { device: "SUBCKT", name: "ECC83", pins: "1=A 2=G 3=K" },
  simModel: ECC83_MODEL,
};
