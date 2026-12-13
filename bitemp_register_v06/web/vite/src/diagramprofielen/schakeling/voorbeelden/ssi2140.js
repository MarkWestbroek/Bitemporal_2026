// @ts-check
/**
 * Het gedragsmodel van de SSI2140 (spanningsgestuurd filter, Sound Semiconductor) als modeltekst
 * voor een onderdeeldefinitie (`data.simModel`). Geschreven uit de datasheet (Rev. 3.1) voor de
 * MusicBrain-bibliotheek; geen model van de fabrikant. Bron en metingen:
 * `Omnium-musicbrain/simulatie/modellen/ssi2140.lib` en de README daar. Beide rekenmotoren
 * gebruiken het zoals het is: ngspice en het toestandsmodel (live).
 */
export const SSI2140_MODEL = `* SSI2140 — spanningsgestuurd filter met vier transconductantiecellen en een Q-VCA.
* Gedragsmodel voor Omnium (profiel Schakeling), geschreven uit de datasheet van Sound
* Semiconductor (Rev. 3.1): geen model van de fabrikant. Gedrag op hoofdlijnen:
*  - elke cel: stroom in de condensator = -Ifreq * tanh(Vin / 2Vt); de buffer volgt de condensator
*    en knipt af op +-1 V (datasheet: "limited to +-1V swing");
*  - Ifreq volgt EXPO exponentieel: gm = 215 uS * 2^(-Vexpo / 18 mV);
*  - TEMPCO: de interne weerstand naar aarde, 1 k in bedrijf (890 ohm koud);
*  - Q-VCA: uitgangsstroom = 30 uS/uA * Iq * (IN+ - OUT4/17), met de tanh van een verschilpaar;
*    Q CTRL is een stroomingang op aardpotentiaal.
* Nagerekend met ngspice 46 (12-12-2026): een pool 655 Hz bij Vexpo = 0 (datasheet-formule 684 Hz),
* een octaaf per -18 mV, vier polen met Q: doorlaat -13 dB bij Iq = 200 uA (datasheet: circa -12 dB
* vlak voor oscilleren), dempt uit bij 200 uA en oscilleert bij 240 uA (datasheet: 222 uA).
* Niet gemodelleerd: temperatuur, ruis, offset, biasstromen, de asymmetrische uitgangstrap.
* De pinnen staan in de volgorde van de pootjesnummers 1..20 van de behuizing (SSOP-20), zodat
* een onderdeel zonder Sim.Pins goed aansluit.
.subckt SSI2140 out2 cap2 in2 out1 cap1 in1 expo tempco qvcaout gnd vm qctrl qvcain out4 cap4 in4 out3 cap3 in3 vp
.param vt2=0.0517 i0=11.12u
* Frequentiestroom (als spanning op een interne knoop, in ampere).
Bif ifr 0 V = i0*exp(-38.508*min(max(V(expo,gnd),-0.25),0.35))
Rexpo expo gnd 100Meg
Rtempco tempco gnd 1k
* Cel 1..4
Bg1 cap1 gnd I = V(ifr)*tanh(V(in1,gnd)/vt2)
Rc1 cap1 gnd 10G
Ri1 in1 gnd 10Meg
Bb1 b1 gnd V = min(max(V(cap1,gnd),-1),1)
Ro1 b1 out1 50
Bg2 cap2 gnd I = V(ifr)*tanh(V(in2,gnd)/vt2)
Rc2 cap2 gnd 10G
Ri2 in2 gnd 10Meg
Bb2 b2 gnd V = min(max(V(cap2,gnd),-1),1)
Ro2 b2 out2 50
Bg3 cap3 gnd I = V(ifr)*tanh(V(in3,gnd)/vt2)
Rc3 cap3 gnd 10G
Ri3 in3 gnd 10Meg
Bb3 b3 gnd V = min(max(V(cap3,gnd),-1),1)
Ro3 b3 out3 50
Bg4 cap4 gnd I = V(ifr)*tanh(V(in4,gnd)/vt2)
Rc4 cap4 gnd 10G
Ri4 in4 gnd 10Meg
Bb4 b4 gnd V = min(max(V(cap4,gnd),-1),1)
Ro4 b4 out4 50
* Q-VCA: de inverterende ingang hangt intern via 16k/1k aan OUT4.
Rq1 out4 qn 16k
Rq2 qn gnd 1k
Vq qctrl qx 0
Rqx qx gnd 50
Biq iq 0 V = max(0, I(Vq))
Bqv gnd qvcaout I = 1.551*V(iq)*tanh(V(qvcain,qn)/vt2)
Rqo qvcaout gnd 10Meg
Rqi qvcain gnd 10Meg
* Voedingsstroom (4,8 mA bij +-12 V).
Rvp vp gnd 2.5k
Rvm vm gnd 2.5k
.ends SSI2140
`;
