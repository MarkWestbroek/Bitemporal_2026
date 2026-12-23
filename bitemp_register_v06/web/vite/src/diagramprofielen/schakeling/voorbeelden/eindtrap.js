// @ts-check
/**
 * Simulatiemodellen voor een buizeneindtrap en haar voeding: EL34, GZ34, uitgangs- en
 * nettransformator, luidspreker en lichtnet. Voorstel en eerste proeven van SIMSCH (23-12-2026),
 * daarna in ngspice geijkt op gegevensbladen. Bijstellen kan: een kenner beoordeelt ze nog.
 */

/**
 * De pentode naar Koren (1996). De EL34 staat niet in zijn tabel; kG1 (630) en kG2 (1350) zijn
 * gekozen op het gegevensblad (Ei, klasse A: 250 V, −13,5 V): 100 mA anode, 14,9 mA schermrooster en
 * 12,5 mA/V; het model geeft 100,0 mA, 14,9 mA en 12,6 mA/V. Op het tweede punt van het blad
 * (−14,5 V) geeft het 82 mA waar het blad 70 noemt. De capaciteiten zijn benaderingen.
 */
export const EL34 = {
  naam: "EL34",
  beschrijving: "Eindpentode EL34. Simulatiemodel naar Koren, geijkt op het gegevensblad (250 V, −13,5 V: 100 mA, 12,5 mA/V).",
  sim: { device: "SUBCKT", name: "EL34", pins: "3=A 5=G1 8=K 4=G2" },
  simModel: `* EL34: pentodemodel naar Koren (1996), kg1 en kg2 geijkt op het gegevensblad (250 V, -13.5 V).
.subckt EL34 A G1 K G2
B2 A K I=2*pow(max(max(V(G2,K),0.001)/60*ln(1+exp(60*(1/11+V(G1,K)/max(V(G2,K),0.001)))),0),1.35)/630*atan(V(A,K)/24)
B3 G2 K I=pow(max(V(G1,K)+V(G2,K)/11,0),1.35)/1350
RCP A K 1G
C1 G1 K 15p
C2 G1 A 1p
C3 A K 8p
* Roosterstroom: 1k en een diode naar de kathode.
R1 G1 5 1k
D3 5 K DXEL34
.model DXEL34 D(IS=1n RS=1 CJO=10p TT=1n)
.ends EL34`,
};

/**
 * De dubbele gelijkrichter: per anode de driehalvemachtswet, I = k·V^1,5. k = 1,21 mA/V^1,5 volgt uit
 * het gegevensblad (Edicron): 2× 400 V, 2× 100 Ω, 60 µF, 250 mA geeft 400 V (model 406 V); met
 * smoorspoel 326 V (model 325 V). Zonder opwarmen van de kathode.
 */
export const GZ34 = {
  naam: "GZ34",
  beschrijving: "Dubbele gelijkrichtbuis GZ34 (5AR4). Simulatiemodel geijkt op het gegevensblad (2× 400 V, 250 mA: 400 V); zonder opwarmtijd.",
  sim: { device: "SUBCKT", name: "GZ34", pins: "4=A1 6=A2 8=K" },
  simModel: `* GZ34 (5AR4): twee diodes met de driehalvemachtswet, geijkt op het gegevensblad.
.subckt GZ34 A1 A2 K
B1 A1 K I=1.21m*pow(max(V(A1,K),0),1.5)
B2 A2 K I=1.21m*pow(max(V(A2,K),0),1.5)
R1 A1 K 10Meg
R2 A2 K 10Meg
.ends GZ34`,
};

/** Uitgangstransformator 5k : 8 Ω. Zelfinductie, koppeling en koperweerstand zijn aannamen; geen verzadiging. */
export const UITGANGSTRAFO = {
  naam: "Uitgangstrafo 5k : 8 Ω",
  beschrijving: "Uitgangstransformator 5 kΩ : 8 Ω als gekoppelde spoelen met koperweerstand. Aangenomen waarden; de kern verzadigt niet.",
  sim: { device: "SUBCKT", name: "OT5K8", pins: "1=P1 2=P2 3=S1 4=S2" },
  simModel: `* Uitgangstransformator 5k : 8 ohm: gekoppelde spoelen (25 : 1) met koperweerstand; geen verzadiging.
.subckt OT5K8 P1 P2 S1 S2
RCP P1 PA 200
LP PA P2 20
RCS S1 SA 0.4
LS SA S2 0.032
KPS LP LS 0.998
RP P1 P2 1Meg
* Een zwevende wikkeling heeft een punt nodig: 10 Mohm naar aarde.
RI S2 0 10Meg
.ends OT5K8`,
};

/** Nettransformator 230 V : 2× 300 V met middenaftakking. Zelfinductie en 100 Ω per wikkeling zijn aannamen. */
export const NETTRAFO = {
  naam: "Nettrafo 2× 300 V",
  beschrijving: "Nettransformator 230 V naar 2× 300 V met middenaftakking, als gekoppelde spoelen met 100 Ω per wikkeling. Aangenomen waarden.",
  sim: { device: "SUBCKT", name: "NT300", pins: "1=P1 2=P2 3=S1 4=M 5=S2" },
  simModel: `* Nettransformator 230 V : 2x 300 V: drie gekoppelde spoelen met koperweerstand; geen verzadiging.
.subckt NT300 P1 P2 S1 M S2
RP P1 PA 10
LP PA P2 10
LS1 S1 MA 17
RS1 MA M 100
RS2 M MB 100
LS2 MB S2 17
K1 LP LS1 0.99
K2 LP LS2 0.99
K3 LS1 LS2 0.99
* Een zwevende wikkeling heeft een punt nodig: 10 Mohm naar aarde.
RI P2 0 10Meg
.ends NT300`,
};

/** De luidspreker als weerstand: zonder resonantie en zonder oplopende impedantie. */
export const LUIDSPREKER = { naam: "Luidspreker 8 Ω", beschrijving: "Luidspreker als weerstand van 8 Ω, zonder resonantie.", sim: { device: "R", params: "r=8" } };

/** Het lichtnet: 230 V effectief, 50 Hz. */
export const LICHTNET = { naam: "Lichtnet 230 V", beschrijving: "Het lichtnet: 230 V effectief (325 V top), 50 Hz.", sim: { device: "V", type: "SIN", params: "dc=0 ampl=325 f=50" } };
