// Toetsen voor het toestandsmodel: de afleiding (netlijst → tussenvorm) en de JavaScript-kern.
// Elke toets rekent de uitkomst langs een onafhankelijke weg na (een formule, een eigen
// integratie, een symmetrie); de vergelijking met afleiden.py en ngspice staat in README.md.
//   node --test src/diagramprofielen/schakeling/simulatie/toestandsmodel/
import test from "node:test";
import assert from "node:assert/strict";
import { leidAf, maakKern, schrijfModule, volgorde, NietAfleidbaar, leesUitdrukking, leidAfNaar, leesNetlijst, getal, VT, CHIPS } from "./index.js";
import { chipmodelVoor } from "../../chipmodellen.js";

const FS = 48000;
const reken = (tekst, opties, monsters) => {
  const kern = maakKern(leidAf(tekst, { fs: FS, ...opties }));
  kern.inslingeren();
  const y = new Float64Array(monsters);
  kern.blok(monsters, y);
  return { kern, y };
};
const grootsteVerschil = (a, b) => a.reduce((m, v, k) => Math.max(m, Math.abs(v - b[k])), 0);
const laagste = (a) => a.reduce((m, v) => Math.min(m, v), Infinity);
const hoogste = (a) => a.reduce((m, v) => Math.max(m, v), -Infinity);

test("getal: SPICE-achtervoegsels", () => {
  assert.equal(getal("10k"), 10e3);
  assert.equal(getal("1Meg"), 1e6);
  assert.equal(getal("1G"), 1e9);
  assert.equal(getal("2e5"), 2e5);
  assert.ok(Math.abs(getal("53.05p") - 53.05e-12) < 1e-24);
  assert.ok(Math.abs(getal("10uF") - 10e-6) < 1e-18);
});

test("uitdrukking: de afgeleide klopt met een differentiequotiënt", () => {
  const stuur = [];
  const nr = (a, b) => { const s = `${a},${b}`; return stuur.includes(s) ? stuur.indexOf(s) : stuur.push(s) - 1; };
  const boom = leesUitdrukking("215e-6*exp(-38.51*V(ctl))*0.052*tanh((V(in)-V(uit)/16)/0.052) - 1e-14*(exp(V(a,k)/0.05)-1)", nr);
  assert.deepEqual(stuur, ["ctl,0", "in,0", "uit,0", "a,k"]);
  const waarde = (n, w) => {
    switch (n.t) {
      case "c": return n.v;
      case "w": return w[n.q];
      case "neg": return -waarde(n.a, w);
      case "+": return waarde(n.a, w) + waarde(n.b, w);
      case "-": return waarde(n.a, w) - waarde(n.b, w);
      case "*": return waarde(n.a, w) * waarde(n.b, w);
      case "/": return waarde(n.a, w) / waarde(n.b, w);
      case "exp": return Math.exp(waarde(n.a, w));
      default: return Math.tanh(waarde(n.a, w));
    }
  };
  const w = [0.03, 0.02, 0.1, 0.4];
  for (let q = 0; q < 4; q++) {
    const stap = 1e-6, op = w.slice(), neer = w.slice();
    op[q] += stap; neer[q] -= stap;
    const quotient = (waarde(boom, op) - waarde(boom, neer)) / (2 * stap);
    const afgeleide = waarde(leidAfNaar(boom, q), w);
    assert.ok(Math.abs(quotient - afgeleide) <= 1e-6 * Math.max(1e-9, Math.abs(afgeleide)), `naar w${q}: ${quotient} tegenover ${afgeleide}`);
  }
  assert.throws(() => leesUitdrukking("limit(V(a),0,1)", nr), /wordt niet ondersteund/);
});

// Het Koren-model van een triode (ECC83), in de vorm met één stroombron.
const ECC83 = `.subckt ECC83 A G K
B2 A K I=2*pow(max(V(A,K)/600*ln(1+exp(600*(1/100+V(G,K)/sqrt(300+V(A,K)*V(A,K))))),0),1.4)/1060
RCP A K 1G
C1 G K 1.6p
C2 G A 1.7p
C3 A K 0.46p
R1 G 5 2k
D3 5 K DXECC83
.model DXECC83 D(IS=1n RS=1 CJO=10p TT=1n)
.ends ECC83
`;
const triodetrap = (vin, vb = "250") => `triodetrap\nVB B 0 ${vb}\nRA B A 100k\nX1 A G K ECC83\nRK K 0 1.5k\nCK K 0 25u\nRG G 0 1Meg\nCIN IN G 22n\nVIN IN 0 ${vin}\nCUIT A UIT 22n\nRL UIT 0 1Meg\n${ECC83}`;

test("uitdrukking: ln, sqrt, pow, delen door een spanning en ln(1+exp(x))", () => {
  const stuur = [];
  const nr = (a, b) => { const s = `${a},${b}`; return stuur.includes(s) ? stuur.indexOf(s) : stuur.push(s) - 1; };
  const waarde = (n, w) => {
    const a = n.a && n.t !== "kies" ? waarde(n.a, w) : 0;
    switch (n.t) {
      case "c": return n.v;
      case "w": return w[n.q];
      case "neg": return -a;
      case "+": return a + waarde(n.b, w);
      case "-": return a - waarde(n.b, w);
      case "*": return a * waarde(n.b, w);
      case "/": return a / waarde(n.b, w);
      case "exp": return Math.exp(a);
      case "ln": return Math.log(a);
      case "sqrt": return Math.sqrt(a);
      case "atan": return Math.atan(a);
      case "pow": return Math.pow(a, n.b.v);
      case "splus": return Math.log(1 + Math.exp(a));
      case "sigm": return 1 / (1 + Math.exp(-a));
      case "max": return Math.max(a, waarde(n.b, w));
      case "kies": return waarde(n.a, w) >= waarde(n.b, w) ? waarde(n.da, w) : waarde(n.db, w);
      default: throw new Error(n.t);
    }
  };
  const koren = "2*pow(max(V(a,k)/600*ln(1+exp(600*(1/100+V(g,k)/sqrt(300+V(a,k)*V(a,k))))),0),1.4)/1060";
  for (const [tekst, punten] of [
    [koren, [[170, -1.2], [75, 1.3], [240, -2.6], [20, 0.5]]],
    ["ln(V(a,k))*sqrt(V(g,k)) + log(2+V(g,k))/V(a,k) + pow(V(a,k), 3/2) + pow(V(g,k), 2)", [[3, 2], [0.5, 7]]],
    // atan: de knie van een pentode (Koren), hier met een macht ervoor.
    ["atan(V(a,k)/24)*pow(V(g,k), 1.35) + atan(V(g,k))", [[3, 2], [250, 7], [-10, 0.5]]],
    // abs: als max(x, −x), aan beide kanten van nul.
    ["abs(V(a,k))*V(g,k) + abs(V(g,k) - 3)", [[3, 2], [-4, 7], [-10, 0.5]]],
  ]) {
    stuur.length = 0;
    const boom = leesUitdrukking(tekst, nr);
    assert.deepEqual(stuur, ["a,k", "g,k"]);
    for (const w of punten) for (let q = 0; q < 2; q++) {
      const stap = 1e-5, op = w.slice(), neer = w.slice();
      op[q] += stap; neer[q] -= stap;
      const quotient = (waarde(boom, op) - waarde(boom, neer)) / (2 * stap);
      const afgeleide = waarde(leidAfNaar(boom, q), w);
      assert.ok(Math.abs(quotient - afgeleide) <= 1e-6 * Math.max(1e-9, Math.abs(afgeleide)), `${tekst} in ${w} naar w${q}: ${quotient} tegenover ${afgeleide}`);
    }
  }
  // ln(1+exp(x)) wordt één knoop, in beide volgordes; de anodestroom in het werkpunt is die van het model.
  assert.equal(leesUitdrukking("ln(1+exp(V(a)))", nr).t, "splus");
  assert.equal(leesUitdrukking("log(exp(V(a))+1)", nr).t, "splus");
  stuur.length = 0;
  const ia = waarde(leesUitdrukking(koren, nr), [168.8, -1.2]);
  assert.ok(Math.abs(ia - 0.8e-3) < 0.05e-3, `anodestroom ${ia}`);
  assert.throws(() => leesUitdrukking("pow(V(a), V(b))", nr), /exponent van pow moet een getal/);
});

test("triode (Koren, ECC83): de trap versterkt zoals in ngspice", () => {
  // IJkgetallen uit ngspice (.tran 10u 60m 40m, venster 40–60 ms): [anode laag, anode hoog, uit laag, uit hoog].
  const ijk = [[0.1, 164.182, 175.838, -5.868, 5.787], [0.5, 139.722, 197.425, -29.830, 27.888], [2, 74.361, 242.844, -102.910, 66.372]];
  for (const [top, aLaag, aHoog, uLaag, uHoog] of ijk) {
    const { y: a, kern } = reken(triodetrap(`SIN(0 ${top} 1k)`), { uitgangen: ["A"] }, 2880);
    const { y: u } = reken(triodetrap(`SIN(0 ${top} 1k)`), { uitgangen: ["UIT"] }, 2880);
    const slot = (r) => r.slice(1920);
    // Top-top binnen 0,5 %: de koppelcondensatoren zijn in ngspice na 40 ms nog niet helemaal in rust,
    // dus het midden mag iets schelen, de zwaai niet.
    const zwaai = (r) => hoogste(slot(r)) - laagste(slot(r));
    assert.ok(Math.abs(zwaai(a) / (aHoog - aLaag) - 1) < 0.005, `${top} V: zwaai anode ${zwaai(a)} tegenover ${aHoog - aLaag}`);
    assert.ok(Math.abs(zwaai(u) / (uHoog - uLaag) - 1) < 0.005, `${top} V: zwaai uit ${zwaai(u)} tegenover ${uHoog - uLaag}`);
    assert.ok(Math.abs(hoogste(slot(a)) - aHoog) < 0.2 && Math.abs(laagste(slot(a)) - aLaag) < 0.2, `${top} V: anode ${laagste(slot(a))} tot ${hoogste(slot(a))}`);
    assert.equal(kern.teller.nietGeconvergeerd, 0);
    assert.equal(kern.teller.deelstappen, 0);
  }
});

test("triode: voeding inschakelen en zwaar oversturen blijft eindig", () => {
  for (const [vin, vb] of [["SIN(0 0.5 1k)", "PULSE(0 250 1m 1u 1u 1 2)"], ["SIN(0 20 1k)", "250"], ["SIN(0 100 1k)", "250"]]) {
    const { y, kern } = reken(triodetrap(vin, vb), { uitgangen: ["A"] }, 4800);
    assert.ok(y.every((x) => Number.isFinite(x) && x > -5 && x < 255), `${vin} / ${vb}: anode ${laagste(y)} tot ${hoogste(y)}`);
    assert.equal(kern.teller.nietGeconvergeerd, 0);
  }
});

test("spoel: gelijk aan de trapeziumregel met de hand, en een kortsluiting voor gelijkstroom", () => {
  const net = "rl\nV1 in 0 SIN(0 1 1k)\nR1 in a 1k\nL1 a 0 100m\n";
  const { y: va } = reken(net, { uitgangen: ["a"], inslingeren: 0 }, 4800);
  const { y: il } = reken(net, { uitgangen: ["@l1[i]"], inslingeren: 0 }, 4800);
  // i' = i + T/2L·(v + v'), met v' = u' − R·i'
  const T = 1 / FS, R = 1e3, L = 0.1;
  let i = 0, v = 0, foutI = 0, foutV = 0;
  for (let n = 0; n < 4800; n++) {
    const u = Math.sin(2 * Math.PI * 1000 * (n / FS));
    i = (i + (T / (2 * L)) * (v + u)) / (1 + (T * R) / (2 * L));
    v = u - R * i;
    foutI = Math.max(foutI, Math.abs(il[n] - i)); foutV = Math.max(foutV, Math.abs(va[n] - v));
  }
  assert.ok(foutI < 1e-12 && foutV < 1e-9, `verschil stroom ${foutI}, spanning ${foutV}`);
  const { y: a } = reken("dc\nV1 in 0 10\nR1 in a 1k\nL1 a b 1\nR2 b 0 1k\n", { uitgangen: ["a"] }, 8);
  const { y: b } = reken("dc\nV1 in 0 10\nR1 in a 1k\nL1 a b 1\nR2 b 0 1k\n", { uitgangen: ["b"] }, 8);
  assert.ok(Math.abs(a[7] - 5) < 1e-6 && Math.abs(b[7] - 5) < 1e-6, `a ${a[7]}, b ${b[7]}`);
});

test("LC-kring: de eigenfrequentie is die van de trapeziumregel", () => {
  const fs = 192000;
  const kern = maakKern(leidAf("lc\nI1 0 a PULSE(0 1m 1m 1u 1u 50u 1)\nL1 a 0 10m\nC1 a 0 100n\nR1 a 0 1Meg\n", { fs, uitgangen: ["a"] }));
  kern.inslingeren();
  const y = new Float64Array(9600);
  kern.blok(9600, y);
  const door = [];
  for (let n = 400; n < 9600; n++) if (y[n - 1] < 0 && y[n] >= 0) door.push(n - 1 + y[n - 1] / (y[n - 1] - y[n]));
  const f = (door.length - 1) / ((door[door.length - 1] - door[0]) / fs);
  const f0 = 1 / (2 * Math.PI * Math.sqrt(10e-3 * 100e-9));
  // De trapeziumregel buigt de frequentie-as: f = fs/π · atan(π·f0/fs).
  const verwacht = (fs / Math.PI) * Math.atan((Math.PI * f0) / fs);
  assert.ok(Math.abs(f - verwacht) < 0.5, `${f} Hz tegenover ${verwacht} (formule zonder buiging ${f0})`);
});

test("gekoppelde spoelen: een uitgangstransformator 5k : 8 ohm, zoals in ngspice", () => {
  // IJkgetallen uit ngspice: primair ±5,01 V, secundair ±0,199 V, primaire stroom ±1,0 mA, secundaire ±24,9 mA.
  const net = "trafo\nV1 in 0 SIN(0 10 1k)\nRS in p 5k\nX1 p 0 s 0 OT5K8\nRL s 0 8\n.subckt OT5K8 P1 P2 S1 S2\nLP P1 P2 20\nLS S1 S2 0.032\nKPS LP LS 0.998\nRP P1 P2 1Meg\n.ends OT5K8\n";
  const top = (uitgang) => { const { y } = reken(net, { uitgangen: [uitgang] }, 1440); return hoogste(y.slice(960).map(Math.abs)); };
  assert.ok(Math.abs(top("p") - 5.01) < 0.02, `primair ${top("p")}`);
  assert.ok(Math.abs(top("s") - 0.199) < 0.001, `secundair ${top("s")}`);
  assert.ok(Math.abs(top("@rs[i]") - 1.0e-3) < 0.01e-3, `primaire stroom ${top("@rs[i]")}`);
  assert.ok(Math.abs(top("@rl[i]") - 24.9e-3) < 0.1e-3, `secundaire stroom ${top("@rl[i]")}`);
  // Middenaftakking: twee helften primair en een secundaire, drie koppelingen. De helften spiegelen.
  const pp = "pp\nV1 in 0 SIN(0 10 1k)\nR1 in pa 1k\nLA pa ct 5\nLB ct pb 5\nLS s 0 0.032\nK1 LA LB 0.999\nK2 LA LS 0.998\nK3 LB LS 0.998\nRCT ct 0 1m\nRB pb 0 1Meg\nRL s 0 8\n";
  const { y: pa } = reken(pp, { uitgangen: ["pa"] }, 1440);
  const { y: pb } = reken(pp, { uitgangen: ["pb"] }, 1440);
  // 8 ohm gezien door 5 H : 32 mH is 1250 ohm; met 1k ervoor staat er 10·1250/2250 = 5,56 V.
  assert.ok(Math.abs(hoogste(pa.slice(960)) - 5.56) < 0.03, `pa ${hoogste(pa.slice(960))}`);
  // De koppeling is niet volmaakt (k = 0,998 en 0,999), dus de spiegeling klopt op een paar procent.
  { const v = grootsteVerschil(pa.slice(960), pb.slice(960).map((x) => -x)); assert.ok(v < 0.3, `pb is het spiegelbeeld van pa: verschil ${v}`); }
});

test("triode met een transformator in de anode: blijft eindig en convergeert", () => {
  const net = `se\nVB B 0 250\nLP B A 20\nLS S 0 0.032\nK1 LP LS 0.998\nRP B A 1Meg\nRL S 0 8\nX1 A G K ECC83\nRK K 0 1.5k\nCK K 0 25u\nRG G 0 1Meg\nCIN IN G 22n\nVIN IN 0 SIN(0 2 1k)\n${ECC83}`;
  const { y, kern } = reken(net, { uitgangen: ["A"] }, 4800);
  assert.ok(y.every((x) => Number.isFinite(x) && x > 0 && x < 600), `anode ${laagste(y)} tot ${hoogste(y)}`);
  // Met een spoel als belasting zwaait de anode boven B+ uit.
  assert.ok(hoogste(y) > 250, `anode komt tot ${hoogste(y)}`);
  assert.equal(kern.teller.nietGeconvergeerd, 0);
});

// Het Koren-model van een pentode (EL34), zoals SIMSCH het in ngspice draaide (23-12): de hulpspanning
// E1 op een eigen knoop (B met V=), de anodestroom met atan als knie, en de stroom van het schermrooster.
// De parameters zijn die van de proef (niet nagezocht); het gaat om de vorm.
const EL34 = `.subckt EL34 A G2 G1 K
B1 7 0 V=max(V(G2,K),0.001)/60*ln(1+exp(60*(1/11+V(G1,K)/max(V(G2,K),0.001))))
RE1 7 0 1G
B2 A K I=2*pow(max(V(7),0),1.35)/650*atan(V(A,K)/24)
B3 G2 K I=pow(max(V(G1,K)+V(G2,K)/11,0),1.5)/4200
RCP A K 1G
C1 G1 K 15p
C2 G1 A 1p
C3 A K 8p
R1 G1 5 1k
D3 5 K DXEL34
.model DXEL34 D(IS=1n RS=1 CJO=10p TT=1n)
.ends EL34
.subckt OT5K8 P1 P2 S1 S2
LP P1 P2 20
LS S1 S2 0.032
KPS LP LS 0.998
RP P1 P2 1Meg
.ends OT5K8
`;

test("pentode (Koren, EL34) met uitgangstransformator: de eindtrap rekent zoals in ngspice", () => {
  const net = (top) => `eindtrap\nVB BP 0 DC 250\nVIN IN 0 SIN(0 ${top} 1k)\nCIN IN G1 22n\nRG G1 0 220k\nXV1 A G2 G1 K EL34\nRK K 0 470\nCK K 0 47u\nRG2 BP G2 1k\nXT BP A S 0 OT5K8\nRL S 0 8\n${EL34}`;
  // IJkgetallen uit ngspice (.tran 10u 1.02 1): in rust anode 250,0 V, schermrooster 248,56 V, kathode 17,68 V.
  for (const [knoop, volt] of [["A", 250.0], ["G2", 248.56], ["K", 17.68]]) {
    const { y } = reken(net(0), { uitgangen: [knoop] }, 480);
    assert.ok(Math.abs(y[479] - volt) < 0.02, `${knoop} in rust ${y[479]}`);
  }
  // Bij 5 V top: anode 99,96 tot 379,31 V, secundair -5,146 tot +5,966 V (scheef: de buis knijpt af).
  const n = Math.round(1.02 * FS), venster = FS;
  const a = reken(net(5), { uitgangen: ["A"] }, n);
  const s = reken(net(5), { uitgangen: ["S"] }, n);
  const ya = a.y.slice(venster), ys = s.y.slice(venster);
  assert.ok(Math.abs(laagste(ya) - 99.96) < 0.5 && Math.abs(hoogste(ya) - 379.31) < 0.5, `anode ${laagste(ya)} tot ${hoogste(ya)}`);
  assert.ok(Math.abs(laagste(ys) + 5.146) < 0.02 && Math.abs(hoogste(ys) - 5.966) < 0.02, `secundair ${laagste(ys)} tot ${hoogste(ys)}`);
  assert.equal(a.kern.teller.nietGeconvergeerd, 0);
});

test("begrensde bron (open collector met stroomgrens): Newton stopt op de knik en klapt om, zoals ngspice", () => {
  // De vorm die ONDERDEELBIEB meldde (24-12): min(grens, max(0, V − 0,72)/1,7). Zonder knikgrens sprong
  // Newton tussen 12 V en −43 V heen en weer en gold elk monster als niet geconvergeerd.
  const ULN = ".subckt ULN in uit vss\nB_i in vss I = max(0, V(in,vss)-1.35)/2700\nB_o uit vss I = min(0.5*max(0, V(in,vss)-1.35)/1.05, max(0, V(uit,vss)-0.72)/1.7)\nR_l uit vss 100Meg\n.ends ULN\n";
  const kop = "t\nVCC vcc 0 DC 12\nVC ctl 0 PULSE(0 5 1m 10u 10u 5m 10m)\nRI ctl in 1k\nX1 in uit 0 ULN\n";
  const op = (y, ms) => y[Math.round(ms * 1e-3 * FS)];
  // Een weerstand van 110 ohm naar 12 V (oplosser stroom): uit = 0,72 + 1,7·11,28/111,7 = 0,892 V; ngspice idem.
  const r = reken(kop + "RL vcc uit 110\n" + ULN, { uitgangen: ["uit"] }, 960);
  assert.ok(Math.abs(op(r.y, 0.5) - 12) < 1e-3 && Math.abs(op(r.y, 4) - 0.892) < 1e-3 && Math.abs(op(r.y, 8) - 12) < 1e-3, `weerstand: ${op(r.y, 0.5)} ${op(r.y, 4)} ${op(r.y, 8)}`);
  assert.equal(r.kern.teller.nietGeconvergeerd, 0);
  assert.ok(r.kern.teller.meesteRondes <= 10, `rondes ${r.kern.teller.meesteRondes}`);
  // Een led met 470 ohm (oplosser spanning, de diode doet mee): ngspice geeft 10,686 V uit en 0,754 V aan.
  const l = reken(kop + "RL vcc n1 470\nD1 n1 uit LED\n.model LED D(IS=1e-18 N=2)\n" + ULN, { uitgangen: ["uit"] }, 960);
  assert.ok(Math.abs(op(l.y, 0.5) - 10.686) < 2e-3 && Math.abs(op(l.y, 4) - 0.754) < 2e-3, `led: ${op(l.y, 0.5)} ${op(l.y, 4)}`);
  assert.equal(l.kern.teller.nietGeconvergeerd, 0);
  // Een relaisspoel met vrijloopdiode: de uitgang klemt bij het loslaten op een diode boven de voeding.
  const s = reken(kop + "RL vcc n1 110\nL1 n1 uit 100m\nD1 uit vcc DF\n.model DF D(IS=1e-14)\n" + ULN, { uitgangen: ["uit"] }, 960);
  assert.ok(op(s.y, 5.9) > 0.8 && op(s.y, 5.9) < 0.9, `relais aan: ${op(s.y, 5.9)}`);
  assert.ok(hoogste(s.y) > 12.5 && hoogste(s.y) < 13, `relais los: ${hoogste(s.y)}`);
  assert.equal(s.kern.teller.nietGeconvergeerd, 0);
});

test("nadreunen: een relais op de stroomgrens blijft niet om en om springen", () => {
  // Bereikt de spoelstroom de grens van de bron (130 mA), dan ligt de stroom vast en bleef de uitgang bij het
  // trapezium per monster wisselen tussen 0,97 en 8,51 V. Goed is 12 − 56·0,1296 = 4,741 V (24-12).
  const net = "t\nVCC vcc 0 DC 12\nVC in 0 PULSE(0 2.05 1m 10u 10u 5m 10m)\nRL vcc n1 56\nL1 n1 uit 100m\nD1 uit vcc DF\n.model DF D(IS=1e-14)\n"
    + "B_o uit 0 I = min(max(0, V(in)-1.35)/5.4, max(0, V(uit)-0.72)/1.7)\nR_l uit 0 100Meg\n";
  const venster = (y) => Array.from(y.slice(Math.round(3.3e-3 * FS), Math.round(5.9e-3 * FS)));
  const r = reken(net, { uitgangen: ["uit"] }, 960);
  const v = venster(r.y);
  assert.ok(v.every((x) => Math.abs(x - 4.741) < 5e-3), `op de grens: ${Math.min(...v)} tot ${Math.max(...v)}`);
  assert.ok(r.kern.teller.gedempt >= 1 && r.kern.teller.gedempt <= 20, `gedempt ${r.kern.teller.gedempt}`);
  assert.equal(r.kern.teller.nietGeconvergeerd, 0);
  assert.ok(hoogste(r.y) > 12.5 && hoogste(r.y) < 13.2, `loslaten: ${hoogste(r.y)}`);
  // Zonder de demping staat het trillen er nog: de proef meet dus wat hij moet meten.
  const kaal = maakKern(leidAf(net, { fs: FS, uitgangen: ["uit"] }), { zonderDempen: true });
  kaal.inslingeren();
  const y = new Float64Array(960);
  kaal.blok(960, y);
  const w = venster(y);
  assert.ok(Math.max(...w) - Math.min(...w) > 5, `zonder demping: ${Math.min(...w)} tot ${Math.max(...w)}`);
  // Een kern zonder min of max krijgt de demping niet: die rekent zoals het was.
  assert.equal(reken("rc\nV1 in 0 SIN(0 1 1k)\nR1 in uit 1k\nC1 uit 0 100n\n", { uitgangen: ["uit"] }, 48).kern.teller.gedempt, 0);
});

test("abs in een uitdrukking: een dubbelzijdige gelijkrichter, als stroom en als spanning", () => {
  const bron = (n) => Math.sin(2 * Math.PI * 1000 * n / FS);
  // V=: de uitgang is |in|; I=: 1 mA per volt door 1 kΩ geeft hetzelfde met een min-teken (de stroom gaat van uit naar aarde).
  const v = reken("abs\nV1 in 0 SIN(0 1 1k)\nB1 uit 0 V = abs(V(in))\nR1 uit 0 1k\n", { uitgangen: ["uit"], inslingeren: 0 }, 480);
  const i = reken("abs\nV1 in 0 SIN(0 1 1k)\nB1 uit 0 I = 1m*abs(V(in))\nR1 uit 0 1k\n", { uitgangen: ["uit"], inslingeren: 0 }, 480);
  let fout = 0;
  for (let n = 0; n < 480; ++n) fout = Math.max(fout, Math.abs(v.y[n] - Math.abs(bron(n))), Math.abs(i.y[n] + Math.abs(bron(n))));
  assert.ok(fout < 1e-9, `verschil ${fout}`);
  // In een lus (de bron hangt af van haar eigen knoop): uit = 2 − |uit| heeft als oplossing 1.
  const lus = reken("abs\nV1 in 0 DC 2\nR1 in uit 1k\nB1 uit 0 I = 1m*abs(V(uit))\n", { uitgangen: ["uit"] }, 48);
  assert.ok(Math.abs(lus.y[47] - 1) < 1e-6, `lus: ${lus.y[47]}`);
  assert.equal(lus.kern.teller.nietGeconvergeerd, 0);
});

test("lineaire bronnen: alleen de schakelaars die dicht staan rekenen mee, met dezelfde uitkomst", () => {
  // Zes schakelaars als B-bron (stroom = spanning × geleiding uit een stuurspanning), zoals een multiplexer of een
  // schakelmatrix. Eerst staat alleen S1 dicht, dan S1 en S4, dan niets, dan alles. B7 heeft naast haar geleiding
  // een vast deel en doet dus altijd mee. De kern zonder het lineaire pad (Newton over alles) is de referentie.
  const stuur = (n, punten) => `Vk${n} k${n} 0 PWL(${punten.map(([t, v]) => `${t}m ${v}`).join(" ")})`;
  const net = ["matrix", "V1 in 0 SIN(0 1 1k)", "V2 in2 0 SIN(0 0.5 3k)", "R1 in a 1k", "R2 in2 b 2.2k", "Ru uit 0 10k", "Rv uit2 0 4.7k", "C1 uit 0 10n",
    stuur(1, [[0, 1]]), stuur(2, [[0, 0], [6, 0], [6.01, 1]]), stuur(3, [[0, 0], [6, 0], [6.01, 1]]),
    stuur(4, [[0, 0], [2, 0], [2.01, 1], [4, 1], [4.01, 0], [6, 0], [6.01, 1]]), stuur(5, [[0, 0], [6, 0], [6.01, 1]]), stuur(6, [[0, 0], [6, 0], [6.01, 1]]),
    "Vk0 k0 0 PWL(0 1 4m 1 4.01m 0 6m 0 6.01m 1)",
    "B1 a uit I = V(a,uit)*V(k1)*V(k0)/45", "B2 a uit2 I = V(a,uit2)*V(k2)/45", "B3 b uit I = V(b,uit)*V(k3)/45",
    "B4 b uit2 I = V(b,uit2)*V(k4)/45", "B5 a b I = V(a,b)*V(k5)/45", "B6 uit uit2 I = V(uit,uit2)*V(k6)/45",
    "B7 uit2 0 I = V(uit2)*V(k4)/1k + 20u*V(k1)", ".end", ""].join("\n");
  const N = 384, opties = { fs: FS, uitgangen: ["uit", "uit2", "a", "b"], inslingeren: 0 };
  const snel = maakKern(leidAf(net, opties)), gewoon = maakKern(leidAf(net, opties), { zonderLineair: true });
  const ys = [0, 1, 2, 3].map(() => new Float64Array(N)), yg = [0, 1, 2, 3].map(() => new Float64Array(N));
  snel.blok(N, ys); gewoon.blok(N, yg);
  for (let j = 0; j < 4; ++j) assert.ok(grootsteVerschil(ys[j], yg[j]) < 1e-9, `uitgang ${j}: verschil ${grootsteVerschil(ys[j], yg[j])}`);
  assert.equal(snel.teller.nietGeconvergeerd, 0);
  // De proef meet wat hij moet meten: er loopt signaal, en het wisselt met de standen.
  const top = (rij, van, tot) => hoogste(rij.subarray(Math.round(van * 1e-3 * FS), Math.round(tot * 1e-3 * FS)).map(Math.abs));
  assert.ok(top(ys[0], 0.5, 2) > 0.5 && top(ys[0], 4.5, 6) < 1e-3 && top(ys[1], 2.5, 4) > 0.05, `${top(ys[0], 0.5, 2)} ${top(ys[0], 4.5, 6)} ${top(ys[1], 2.5, 4)}`);
  // De code loopt over de actieve bronnen, niet over alle zeven.
  const tekst = schrijfModule(leidAf(net, opties));
  assert.ok(tekst.includes("x += V[p] * sv[X[p]]"), "de rijen van uitgangen en toestanden slaan hun nullen over (26-12)");
  const altijd = JSON.parse(/const altijd = new Uint8Array\((\[[01,]*\])\)/.exec(tekst)[1]);
  assert.equal(altijd.length, 7);
  assert.equal(altijd.filter(Boolean).length, 1, "alleen B7 doet altijd mee");
});

test("RC-filter: gelijk aan de trapeziumregel met de hand", () => {
  const { y, kern } = reken("rc\nV1 in 0 SIN(0 1 1k)\nR1 in uit 1k\nC1 uit 0 100n\n", { uitgangen: ["uit", "in"] }, 4800);
  const a = 1 / FS / (2 * 1e3 * 100e-9);
  const ref = new Float64Array(4800);
  let v = 0, vorige = 0;
  for (let n = 0; n < 4800; n++) {
    const u = Math.sin(2 * Math.PI * 1000 * (n / FS));
    v = ((1 - a) * v + a * (u + vorige)) / (1 + a);
    ref[n] = v; vorige = u;
  }
  assert.ok(grootsteVerschil(y, ref) < 1e-12, `verschil ${grootsteVerschil(y, ref)}`);
  assert.deepEqual(kern.uitgangen, ["uit", "in"]);
  assert.equal(kern.teller.stappen, 4800);
});

test("ideale opamp uit de Studio: het subcircuit wordt uitgeschreven", () => {
  const net = ["* versterker", ".options rshunt=1e12", ".subckt OPAMP_IDEAAL inp inn out", "E1 int 0 inp inn 2e5", "R1 int out 50", ".ends OPAMP_IDEAAL",
    "RR1 in n 10k", "RR2 n uit 20k", "XU1 0 n uit OPAMP_IDEAAL", "Vbron in 0 DC 1", ".end"].join("\n");
  const o = leesNetlijst(net);
  assert.ok(o.E.some((e) => e.naam === "E1.XU1" && e.a === "XU1.int" && e.c === "0" && e.d === "n"));
  const { y } = reken(net, { uitgangen: ["uit"] }, 10);
  assert.ok(Math.abs(y[9] + 2) < 1e-4, `uit = ${y[9]}`);
  // Een open ingang (de + van de opamp, alleen aan een stekker) zweeft niet: rshunt zet er een lek op.
  const open = net.replace("XU1 0 n uit", "XU1 los n uit");
  assert.ok(leesNetlijst(open).R.some((r) => r.naam === "Rshunt_los"));
  assert.ok(Math.abs(reken(open, { uitgangen: ["uit"] }, 10).y[9] + 2) < 1e-4);
});

test("diode: de uitkomst voldoet aan de vergelijking van Shockley", () => {
  const { y, kern } = reken("diode\nV1 in 0 DC 5\nR1 in a 1k\nD1 a 0 DX\n.model DX D(is=1e-14 n=1.5)\n", { uitgangen: ["a"] }, 10);
  const v = y[9];
  const door = (5 - v) / 1000, diode = 1e-14 * (Math.exp(v / (1.5 * VT)) - 1);
  assert.ok(v > 0.9 && v < 1.2, `v = ${v}`);
  assert.ok(Math.abs(door - diode) < 1e-9 * door, `${door} tegenover ${diode}`);
  assert.equal(kern.teller.nietGeconvergeerd, 0);
});

test("transistor: PNP is het spiegelbeeld van NPN", () => {
  const npn = "npn\nVcc vcc 0 DC 9\nVin in 0 SIN(2 1 200)\nRb in b 33k\nRc vcc c 1k\nC1 c 0 100n\nQ1 c b 0 QN\n.model QN NPN(is=1e-14 bf=150)\n";
  const pnp = "pnp\nVcc vcc 0 DC -9\nVin in 0 SIN(-2 -1 200)\nRb in b 33k\nRc vcc c 1k\nC1 c 0 100n\nQ1 c b 0 QP\n.model QP PNP(is=1e-14 bf=150)\n";
  const a = reken(npn, { uitgangen: ["c"] }, 2400), b = reken(pnp, { uitgangen: ["c"] }, 2400);
  assert.ok(laagste(a.y) < 1 && hoogste(a.y) > 6, `de collector zwaait niet: ${laagste(a.y)} tot ${hoogste(a.y)}`);
  assert.ok(grootsteVerschil(a.y, b.y.map((v) => -v)) < 1e-9);
  assert.equal(a.kern.teller.nietGeconvergeerd, 0);
});

test("JFET: werkpunt van een trap met source-weerstand zoals ngspice, en Kirchhoff met de wet van Shichman-Hodges", () => {
  // ngspice 46: d 11,039445 V, s 0,204373 V (README, FET tegen ngspice).
  const net = "jfet\nV1 vdd 0 DC 12\nVin in 0 DC 0\nCin in g 1u\nRg g 0 1Meg\nRd vdd d 4.7k\nRs s 0 1k\nCs s 0 22u\nJ1 d g s JX\n.model JX NJF(Beta=1.304m Rd=1 Rs=1 Lambda=2.5m Vto=-.5952 Is=114.5f)\n";
  const kern = maakKern(leidAf(net, { fs: FS, uitgangen: ["d", "s", "g"] }));
  assert.equal(kern.werkpunt(), true);
  kern.stap();
  const [d, s, g] = kern.y;
  assert.ok(Math.abs(d - 11.039445) < 1e-4 && Math.abs(s - 0.204373) < 1e-4, `d ${d}, s ${s}`);
  // Verzadiging (Vds > Vgs − Vto): I = β·(Vgs − Vto)²·(1 + λ·Vds), over de binnenknopen achter Rd en Rs
  // (1 Ω); de gate-stroom is verwaarloosbaar.
  const i = (12 - d) / 4700, vgs = g - s - i, vds = d - s - 2 * i;
  assert.ok(Math.abs(s / 1000 - i) < 1e-9, `Kirchhoff: ${s / 1000} tegenover ${i}`);
  assert.ok(Math.abs(1.304e-3 * (vgs + 0.5952) ** 2 * (1 + 2.5e-3 * vds) - i) < 1e-9, `id ${i}`);
});

test("JFET: P-kanaal is het spiegelbeeld van N-kanaal, ook als Vds van teken wisselt", () => {
  const n = "n\nVd d 0 SIN(0 3 300)\nVg gg 0 SIN(-1 1 70)\nRg gg g 10k\nR1 d x 1k\nC1 x 0 100n\nJ1 x g 0 JN\n.model JN NJF(Beta=1m Vto=-2 Lambda=0.01 Rs=10 Rd=20)\n";
  const p = n.replace("SIN(0 3 300)", "SIN(0 -3 300)").replace("SIN(-1 1 70)", "SIN(1 -1 70)").replace(/NJF/, "PJF");
  const a = reken(n, { uitgangen: ["x"] }, 4800), b = reken(p, { uitgangen: ["x"] }, 4800);
  assert.ok(laagste(a.y) < -0.5 && hoogste(a.y) > 0.5, `x zwaait niet door nul: ${laagste(a.y)} tot ${hoogste(a.y)}`);
  assert.ok(grootsteVerschil(a.y, b.y.map((v) => -v)) < 1e-9);
  assert.equal(a.kern.teller.nietGeconvergeerd + b.kern.teller.nietGeconvergeerd, 0);
});

test("MOSFET level 1: een CMOS-inverter, de stroom volgt KP/2·W/L·(Vgs − Vt)² en het teken van VTO bij PMOS zoals ngspice", () => {
  // Een NMOS met een weerstand naar de voeding, in rust: Kirchhoff tegenover de formule.
  const nmos = "n\nV1 vdd 0 DC 9\nVg g 0 DC 2.5\nRd vdd d 10k\nM1 d g 0 0 NM W=10u L=2u\n.model NM NMOS(Vto=1.1 Kp=50u Lambda=0.02)\n";
  let { y } = reken(nmos, { uitgangen: ["d"] }, 4);
  const k = 50e-6 / 2 * 5, d = y[3];
  assert.ok(d > 1.4, `NMOS in verzadiging verwacht, Vds = ${d}`);
  assert.ok(Math.abs((9 - d) / 1e4 - k * 1.4 ** 2 * (1 + 0.02 * d)) < 1e-10, `Vd = ${d}`);
  // PMOS met VTO = −1,2 (zoals ngspice het schrijft): bij Vgs = −2,5 V geleidt hij met (2,5 − 1,2)².
  const pmos = "p\nV1 vss 0 DC -9\nVg g 0 DC -2.5\nRd vss d 10k\nM1 d g 0 0 PM W=20u L=2u\n.model PM PMOS(Vto=-1.2 Kp=20u)\n";
  ({ y } = reken(pmos, { uitgangen: ["d"] }, 4));
  assert.ok(Math.abs((y[3] + 9) / 1e4 - 20e-6 / 2 * 10 * 1.3 ** 2) < 1e-10, `Vd = ${y[3]}`);
  // De inverter: hoog bij een lage ingang, laag bij een hoge, zonder dat Newton faalt.
  const inv = "inv\nV1 vdd 0 DC 9\nVin in 0 PULSE(0 9 0 4m 1m 0.1u 5m)\nM1 uit in vdd vdd PM W=20u L=2u\nM2 uit in 0 0 NM W=10u L=2u\nCl uit 0 1n\n.model PM PMOS(Vto=-1.2 Kp=20u Lambda=0.02)\n.model NM NMOS(Vto=1.1 Kp=50u Lambda=0.02)\n";
  const r = reken(inv, { uitgangen: ["uit"] }, 240);
  assert.ok(r.y[10] > 8.9 && r.y[190] < 0.1, `uit ${r.y[10]} → ${r.y[190]}`);
  assert.equal(r.kern.teller.nietGeconvergeerd, 0);
});

test("stroombron: polariteit zoals SPICE, een vaste stroom laadt een condensator lineair, en het werkpunt telt hem mee", () => {
  // I a b: de stroom gaat van a door de bron naar b; I 0 x duwt dus stroom in x.
  const net = "i\nI1 0 a DC 1m\nR1 a 0 2k\nI2 b 0 DC 0\nC2 b 0 1n\nR2 b 0 1G\n";
  const kern = maakKern(leidAf(net, { fs: FS, uitgangen: ["a", "b"] }));
  assert.equal(kern.werkpunt(), true);
  kern.stap();
  assert.ok(Math.abs(kern.y[0] - 2) < 1e-12, `a = ${kern.y[0]}`);
  // 1 µA uit b: −1 µA·t/1 nF. De trapeziumregel middelt in het eerste monster de oude (0) en de
  // nieuwe stroom: 47,5 monsters lading na 48. Het lek van 1 GΩ (RC = 1 s) neemt er na 1 ms 0,05 % af.
  kern.zet("I2", 1e-6);
  const y = new Float64Array(48);
  kern.blok(48, [new Float64Array(48), y]);
  assert.ok(Math.abs(y[47] - -1e-6 * (47.5 / FS) / 1e-9) < 1e-3, `b = ${y[47]}`);
  assert.deepEqual(kern.ingangen, ["I1", "I2"]);
});

test("schakelaar: per stand een stel matrices, gekozen uit de stuuringang", () => {
  const net = "schakelaar\nV1 in 0 DC 1\nVs s 0 PULSE(0 1 10m 1u 1u 10m 20m)\nR1 in uit 1k\nC1 uit 0 1n\nS1 uit 0 s 0 SWM\n.model SWM SW(ron=1k roff=1e9 vt=0.5)\n";
  const model = leidAf(net, { fs: FS, uitgangen: ["uit"] });
  assert.equal(model.standen.length, 2);
  assert.deepEqual(model.schakelaars, [{ naam: "S1", ingang: 1, drempel: 0.5 }]);
  const kern = maakKern(model);
  kern.inslingeren();
  const y = new Float64Array(1920);
  kern.blok(1920, y);
  assert.ok(Math.abs(y[400] - 1) < 1e-5, `open: ${y[400]}`);
  assert.ok(Math.abs(y[900] - 0.5) < 1e-6, `dicht: ${y[900]}`);
  assert.ok(Math.abs(y[1200] - 1) < 1e-5, `weer open: ${y[1200]}`);
  // Bedienen: de stuuringang vastzetten wint van de bron uit de netlijst.
  kern.zet("Vs", 1);
  kern.blok(480, y);
  assert.ok(Math.abs(y[479] - 0.5) < 1e-6);
  kern.zet("Vs", null);
  assert.throws(() => kern.zet("bestaat-niet", 1), /onbekende ingang/);
});

test("OTA-cel (tanh, exponent op een vaste stuurspanning): gelijk aan een eigen integratie", () => {
  const net = "ota\nV1 in 0 SIN(0 0.2 500)\nVc ctl 0 DC 0.1\nB1 0 uit I=1e-4*exp(2*V(ctl))*tanh((V(in)-V(uit))/0.052)\nC1 uit 0 10n\n";
  const model = leidAf(net, { fs: FS, uitgangen: ["uit"] });
  assert.equal(model.oplosser, "stroom");
  const kern = maakKern(model);
  kern.inslingeren();
  const y = new Float64Array(2400);
  kern.blok(2400, y);
  const g = 1e-4 * Math.exp(0.2), T = 1 / FS, Cw = 10e-9;
  const stroom = (u, v) => g * Math.tanh((u - v) / 0.052);
  const ref = new Float64Array(2400);
  let v = 0, i0 = 0;
  for (let n = 0; n < 2400; n++) {
    const u = 0.2 * Math.sin(2 * Math.PI * 500 * (n / FS));
    let v1 = v;
    for (let r = 0; r < 50; r++) {                 // trapezium: C (v1 − v)/T = (i1 + i0)/2
      const f = Cw * (v1 - v) / T - (stroom(u, v1) + i0) / 2;
      const th = Math.tanh((u - v1) / 0.052);
      v1 -= f / (Cw / T + (g * (1 - th * th)) / 0.052 / 2);
    }
    v = v1; i0 = stroom(u, v); ref[n] = v;
  }
  assert.ok(hoogste(ref) > 0.05, "de referentie beweegt niet");
  assert.ok(grootsteVerschil(y, ref) < 1e-9, `verschil ${grootsteVerschil(y, ref)}`);
  assert.equal(kern.teller.nietGeconvergeerd, 0);
});

// De multivibrator uit de voorbeelden, zoals naarSpice hem schrijft (Schakeling 1.31.0).
const MULTIVIBRATOR = `* Schakeling - uit Omnium (profiel Schakeling)
.options rshunt=1e12
.model LED_ROOD D(is=1.998e-17 n=2 rs=5 bv=5 ibv=1e-5)
.model LED_GROEN D(is=6.036e-20 n=2 rs=5 bv=5 ibv=1e-5)
.model QNPN NPN(bf=200)
.model DEBDOORSLAG D(is=1e-18 bv=6 ibv=1e-6)
CC1 N3 N5 10u
CC2 N4 N6 10u
DD1 N1 N3 LED_ROOD
DD2 N2 N4 LED_GROEN
RR1 P9V N1 1k
RR2 P9V N5 47k
RR3 P9V N6 47k
RR4 P9V N2 1k
QT1 N3 N6 0 QNPN
DT1_eb N6 0 DEBDOORSLAG
QT2 N4 N5 0 QNPN
DT2_eb N5 0 DEBDOORSLAG
Vvoed_P9V P9V 0 DC 9
.save all @dd1[id] @dd2[id]
.tran 0.001 2 0 0.001
.end
`;

test("multivibrator: periode en niveaus zoals ngspice (556,2 ms; 0,03 en 7,67 V)", () => {
  const model = leidAf(MULTIVIBRATOR, { fs: FS, uitgangen: ["N3", "N6"], inslingeren: 0 });
  assert.equal(model.oplosser, "spanning");
  assert.equal(model.toestanden.length, 2);
  assert.equal(model.stromen.length, 10);
  const kern = maakKern(model);
  const N = 6 * FS, c = new Float64Array(N), b = new Float64Array(N);
  kern.blok(N, [c, b]);
  const op = [];
  for (let n = N / 2; n < N; n++) if (c[n - 1] < 4.5 && c[n] >= 4.5) op.push(n);
  const periode = ((op[op.length - 1] - op[0]) / (op.length - 1) / FS) * 1000;
  const half = c.subarray(N / 2);
  assert.ok(Math.abs(periode - 556.2) < 5.6, `periode ${periode} ms`);
  assert.ok(Math.abs(laagste(half) - 0.031) < 0.01 && Math.abs(hoogste(half) - 7.672) < 0.02, `collector ${laagste(half)} tot ${hoogste(half)}`);
  assert.ok(Math.abs(laagste(b.subarray(N / 2)) + 6.337) < 0.1, `basis zakt tot ${laagste(b.subarray(N / 2))}`);
  // De omklap zelf convergeert niet (plan Live simulatie §8.4): de kern telt dat en loopt door.
  assert.ok(kern.teller.nietGeconvergeerd > 0 && kern.teller.nietGeconvergeerd < 0.02 * N);
  // Een mislukte deelstap zoekt een derde keer, vanaf nul (26-12): ongeveer een derde van de missers blijft.
  const oud = maakKern(model, { zonderVanNul: true });
  oud.blok(N, [new Float64Array(N), new Float64Array(N)]);
  assert.ok(kern.teller.vanNul > 0);
  assert.ok(kern.teller.nietGeconvergeerd < 0.6 * oud.teller.nietGeconvergeerd, `${oud.teller.nietGeconvergeerd} -> ${kern.teller.nietGeconvergeerd}`);
});

test("toestand bewaren en terugzetten: de kern rekent vanaf daar hetzelfde verder", () => {
  const model = leidAf(MULTIVIBRATOR, { fs: FS, uitgangen: ["N3"], inslingeren: 0 });
  const a = maakKern(model), b = maakKern(model);
  const weg = new Float64Array(30000), ya = new Float64Array(20000), yb = new Float64Array(20000);
  a.blok(30000, weg);
  const bewaard = JSON.parse(JSON.stringify(a.toestand()));
  a.blok(20000, ya);
  b.zetToestand(bewaard);
  b.blok(20000, yb);
  assert.equal(b.monster, 50000);
  assert.equal(grootsteVerschil(ya, yb), 0);
});

test("de kern als module (voor een AudioWorklet): dezelfde uitkomst", async () => {
  const model = leidAf("rc\nV1 in 0 SIN(0 1 1k)\nR1 in uit 1k\nC1 uit 0 100n\n", { fs: FS, uitgangen: ["uit"] });
  const mod = await import("data:text/javascript;base64," + Buffer.from(schrijfModule(model)).toString("base64"));
  const a = mod.default(), b = maakKern(model);
  const ya = new Float64Array(480), yb = new Float64Array(480);
  a.blok(480, ya); b.blok(480, yb);
  assert.equal(grootsteVerschil(ya, yb), 0);
});

test("wat niet past, zegt welk onderdeel het tegenhoudt", () => {
  const fout = (net, opties = { fs: FS, uitgangen: ["a"] }) => {
    try { leidAf(net, opties); } catch (e) { return e; }
    return null;
  };
  let e = fout("lijn\nV1 a 0 DC 1\nT1 a 0 b 0 Z0=50 TD=1n\n");
  assert.ok(e instanceof NietAfleidbaar);
  assert.equal(e.onderdeel, "T1");
  assert.match(e.reden, /korter dan één monster/);
  e = fout("lijn\nV1 a 0 DC 1\nO1 a 0 b 0 LIJN\n");
  assert.equal(e.onderdeel, "O1");
  assert.match(e.reden, /soort O/);
  e = fout("koppeling\nV1 a 0 DC 1\nL1 a 0 10m\nK1 L1 L2 0.9\n");
  assert.equal(e.onderdeel, "K1");
  assert.match(e.reden, /l2/);
  e = fout("sub\nV1 a 0 DC 1\nXU1 a 0 ONBEKEND\n");
  assert.equal(e.onderdeel, "XU1");
  e = fout("model\nV1 a 0 DC 1\nD1 a 0 WEG\n");
  assert.equal(e.onderdeel, "D1");
  e = fout("zweeft\nV1 a 0 DC 1\nC1 b c 1n\nR1 b c 1k\n", { fs: FS, uitgangen: ["b"] });
  assert.ok(e instanceof NietAfleidbaar);
  assert.match(e.reden, /singuliere matrix/);
  e = fout("mos3\nV1 a 0 DC 1\nM1 a a 0 0 NX\n.model NX NMOS(level=3)\n");
  assert.equal(e.onderdeel, "M1");
  assert.match(e.reden, /level 3/);
  e = fout("body\nV1 a 0 DC 1\nV2 b 0 DC -1\nM1 a a 0 b NX\n.model NX NMOS(gamma=0.4)\n");
  assert.match(e.reden, /body-effect/);
  e = fout("uitgang\nV1 a 0 DC 1\nR1 a 0 1k\n", { fs: FS, uitgangen: ["nergens"] });
  assert.match(e.reden, /geen knoop/);
});

test("stromen als uitgang: led, weerstand en transistor, in de spelling van ngspice", () => {
  const model = leidAf(MULTIVIBRATOR, { fs: FS, uitgangen: ["@dd1[id]", "@rr1[i]", "N1", "@qt1[ic]", "@qt1[ib]", "@qt1[ie]"], inslingeren: 0 });
  assert.deepEqual(model.uitgangen.map((u) => u.grootheid), ["stroom", "stroom", "spanning", "stroom", "stroom", "stroom"]);
  const kern = maakKern(model);
  const N = FS, rijen = Array.from({ length: 6 }, () => new Float64Array(N));
  kern.blok(N, rijen);
  const [id, ir, n1, ic, ib, ie] = rijen;
  let aan = 0;
  for (let n = 0; n < N; n++) {
    // De led staat in serie met RR1 (9 V naar N1): dezelfde stroom, op het lek van rshunt na.
    assert.ok(Math.abs(ir[n] - (9 - n1[n]) / 1000) < 1e-12);
    assert.ok(Math.abs(id[n] - ir[n]) < 1e-9, `monster ${n}: led ${id[n]}, weerstand ${ir[n]}`);
    assert.ok(Math.abs(ic[n] + ib[n] + ie[n]) < 1e-15);
    if (id[n] > 5e-3) aan++;
  }
  assert.ok(aan > 0.2 * N && aan < 0.8 * N, `de led brandt ${aan} van ${N} monsters`);
  assert.throws(() => leidAf(MULTIVIBRATOR, { fs: FS, uitgangen: ["@cc1[i]"] }), NietAfleidbaar);
});

test("toestand overnemen: een schakelaar (als weerstand) gaat om, gelijk aan dezelfde schakeling met een S", () => {
  const net = (r) => `rc\nV1 in 0 DC 1\nR1 in uit 1k\nC1 uit 0 1u\nRsw uit 0 ${r}\n`;
  const open = maakKern(leidAf(net("1G"), { fs: FS, uitgangen: ["uit"] }));
  const dicht = maakKern(leidAf(net("1k"), { fs: FS, uitgangen: ["uit"] }));
  const ref = maakKern(leidAf("rc\nV1 in 0 DC 1\nVs s 0 DC 0\nR1 in uit 1k\nC1 uit 0 1u\nS1 uit 0 s 0 SWM\n.model SWM SW(ron=1k roff=1G vt=0.5)\n", { fs: FS, uitgangen: ["uit"] }));
  open.inslingeren(); ref.inslingeren();
  const y = new Float64Array(480), yr = new Float64Array(480);
  open.blok(240, y); ref.blok(240, yr);
  assert.ok(Math.abs(y[239] - 1) < 1e-5);
  assert.deepEqual(dicht.neemOver(open.toestand()), []);
  assert.equal(dicht.monster, 240);
  ref.zet("Vs", 1);
  dicht.blok(240, y, 240); ref.blok(240, yr, 240);
  assert.ok(y[240] < 1 && y[240] > 0.95, `eerste monster na de wissel: ${y[240]}`);   // geen sprong: de condensator houdt zijn lading
  assert.ok(Math.abs(y[479] - 0.5) < 1e-3);
  assert.ok(grootsteVerschil(y, yr) < 1e-12, `verschil ${grootsteVerschil(y, yr)}`);
  assert.throws(() => maakKern(leidAf(net("1k"), { fs: 96000, uitgangen: ["uit"] })).neemOver(open.toestand()), /48000 Hz/);
});

test("toestand overnemen: een potmeter draait onder een sinus, gelijk aan een eigen integratie", () => {
  const Cw = 100e-9, R = 10e3, T = 1 / FS;
  const net = (pos) => `pot\nV1 in 0 SIN(0 1 500)\nRpot_a in loper ${R * pos}\nRpot_b loper 0 ${R * (1 - pos)}\nC1 loper 0 100n\n`;
  const standen = [0.5, 0.3, 0.8, 0.31];
  const y = new Float64Array(standen.length * 480), ref = new Float64Array(y.length);
  let kern = null, v = 0, i0 = 0;
  standen.forEach((pos, deel) => {
    const volgende = maakKern(leidAf(net(pos), { fs: FS, uitgangen: ["loper"] }));
    if (kern) assert.deepEqual(volgende.neemOver(kern.toestand()), []); else volgende.inslingeren();
    kern = volgende;
    kern.blok(480, y, deel * 480);
    // Thévenin van de deler; trapezium: C (v1 − v)/T = (i1 + i0)/2, met i0 de stroom van voor de draai.
    const deler = 1 - pos, rth = R * pos * (1 - pos);
    for (let n = deel * 480; n < (deel + 1) * 480; n++) {
      const u = Math.sin(2 * Math.PI * 500 * (n / FS)) * deler;
      const v1 = ((Cw / T) * v + i0 / 2 + u / (2 * rth)) / (Cw / T + 1 / (2 * rth));
      i0 = (u - v1) / rth; v = v1; ref[n] = v;
    }
  });
  assert.ok(hoogste(ref) > 0.3);
  assert.ok(grootsteVerschil(y, ref) < 1e-11, `verschil ${grootsteVerschil(y, ref)}`);
});

test("toestand overnemen in een schakeling met transistors: de multivibrator loopt door met een andere weerstand", () => {
  const a = maakKern(leidAf(MULTIVIBRATOR, { fs: FS, uitgangen: ["N3"], inslingeren: 0 }));
  const b = maakKern(leidAf(MULTIVIBRATOR.replace("RR2 P9V N5 47k", "RR2 P9V N5 22k").replace("RR3 P9V N6 47k", "RR3 P9V N6 22k"), { fs: FS, uitgangen: ["N3"], inslingeren: 0 }));
  const N = 3 * FS, ya = new Float64Array(N), yb = new Float64Array(N);
  a.blok(N, ya);
  assert.deepEqual(b.neemOver(a.toestand()), []);
  b.blok(N, yb);
  assert.ok(Math.abs(yb[0] - ya[N - 1]) < 0.05, `sprong bij het overnemen: ${ya[N - 1]} naar ${yb[0]}`);
  const periode = (y) => { const op = []; for (let n = N / 2; n < N; n++) if (y[n - 1] < 4.5 && y[n] >= 4.5) op.push(n); return (op[op.length - 1] - op[0]) / (op.length - 1) / FS * 1000; };
  const [pa, pb] = [periode(ya), periode(yb)];
  // Halve weerstand: ruwweg de halve periode (0,69 · R · C per helft), en hij blijft omklappen.
  assert.ok(pb > 0.4 * pa && pb < 0.6 * pa, `periode ${pa} ms naar ${pb} ms`);
});

// Een versterkertrap met gemeenschappelijke emitter: koppelcondensatoren en een ontkoppelde emitter.
const TRAP = `trap
Vcc vcc 0 DC 12
Vin in 0 SIN(0 0.01 1k)
C1 in b 1u
R1 vcc b 47k
R2 b 0 10k
Rc vcc c 4.7k
Re e 0 1k
Ce e 0 100u
C2 c uit 1u
Rl uit 0 100k
Q1 c b e QN
.model QN NPN(is=1e-14 bf=200)
`;

test("werkpunt: de kern begint in rust, zonder inslingeren", () => {
  const model = leidAf(TRAP.replace("SIN(0 0.01 1k)", "DC 0"), { fs: FS, uitgangen: ["c", "e", "b", "uit"] });
  const kern = maakKern(model);
  assert.equal(kern.werkpunt(), true);
  const rijen = Array.from({ length: 4 }, () => new Float64Array(FS / 10));
  kern.blok(FS / 10, rijen);
  const [c, e, b, uit] = rijen;
  // In rust: de emitter een diodespanning onder de basis, de collector tussen de rails, de uitgang op nul.
  assert.ok(b[0] - e[0] > 0.55 && b[0] - e[0] < 0.75, `Vbe = ${b[0] - e[0]}`);
  assert.ok(c[0] > 3 && c[0] < 9, `collector ${c[0]}`);
  assert.ok(Math.abs(uit[0]) < 1e-6);
  // Kirchhoff in rust: de stroom door Rc is de collectorstroom, die door Re de emitterstroom.
  const ic = (12 - c[0]) / 4700, ie = e[0] / 1000;
  assert.ok(Math.abs(ic / ie - 200 / 201) < 1e-6, `ic/ie = ${ic / ie}`);
  // En het blijft rust: geen drift in 0,1 s.
  for (const r of rijen) assert.ok(hoogste(r) - laagste(r) < 1e-9, `drift ${hoogste(r) - laagste(r)}`);
  // Inslingeren komt op hetzelfde punt uit, maar heeft daar seconden voor nodig (Ce met Re: 0,1 s).
  const traag = maakKern(model);
  traag.inslingeren(3);
  traag.stap();
  assert.ok(Math.abs(traag.y[0] - c[0]) < 1e-6, `na inslingeren ${traag.y[0]}, werkpunt ${c[0]}`);
});

test("werkpunt: ook met een schakelaar in de stand van het begin, en bij een vastgezette ingang", () => {
  const net = "s\nV1 in 0 DC 1\nVs s 0 DC 1\nR1 in uit 1k\nC1 uit 0 1u\nS1 uit 0 s 0 SWM\n.model SWM SW(ron=1k roff=1G vt=0.5)\n";
  const kern = maakKern(leidAf(net, { fs: FS, uitgangen: ["uit"] }));
  assert.equal(kern.werkpunt(), true);
  kern.stap();
  assert.ok(Math.abs(kern.y[0] - 0.5) < 1e-9);
  kern.zet("Vs", 0);
  assert.equal(kern.werkpunt(), true);
  kern.stap();
  assert.ok(Math.abs(kern.y[0] - 1) < 1e-5);
});

test("werkpunt van de multivibrator: beide transistors geleiden, zoals ngspice (N3 0,1218 V, N6 0,8254 V)", () => {
  const kern = maakKern(leidAf(MULTIVIBRATOR, { fs: FS, uitgangen: ["N3", "N6"] }));
  assert.equal(kern.werkpunt(), true);
  kern.stap();
  assert.ok(Math.abs(kern.y[0] - 0.121772) < 1e-5, `N3 = ${kern.y[0]}`);
  assert.ok(Math.abs(kern.y[1] - 0.825433) < 1e-5, `N6 = ${kern.y[1]}`);
  // Het evenwicht is labiel: vanuit het werkpunt begint hij vanzelf te knipperen.
  const N = 2 * FS, c = new Float64Array(N);
  kern.blok(N, [c]);
  assert.ok(hoogste(c) > 7 && laagste(c.subarray(N / 2)) < 0.1);
});

// ── Bibliotheekmodellen: B met V=, min/max, I(bron), .param ──

test("B met V=: een buffer die afknipt op ±1 V, gelijk aan de formule", () => {
  const net = "klem\nV1 in 0 SIN(0 2 100)\nB1 b 0 V = min(max(V(in),-1),1)\nRo b uit 50\nRl uit 0 10k\n";
  const model = leidAf(net, { fs: FS, uitgangen: ["uit", "in"] });
  assert.equal(model.stromen[0].spanning, true);
  const kern = maakKern(model);
  assert.equal(kern.werkpunt(), true);
  const uit = new Float64Array(960), inn = new Float64Array(960);
  kern.blok(960, [uit, inn]);
  assert.ok(hoogste(inn) > 1.9);
  for (let n = 0; n < 960; n++) assert.ok(Math.abs(uit[n] - Math.min(Math.max(inn[n], -1), 1) * (10000 / 10050)) < 1e-12, `monster ${n}`);
  // De bron hangt alleen van de ingang af: hij is vooraf bekend, er is geen Newton nodig.
  assert.equal(kern.teller.rondes, 0);
});

test(".param in een subcircuit en de stroom door een bron, I(Vx)", () => {
  const net = ["meet", ".subckt MEET a b m", ".param k=2k rx=1k", "Vs a x 0", "Rx x b 1k", "Bm m 0 V = k*max(0, I(Vs))", ".ends MEET",
    "V1 in 0 SIN(0 1 100)", "Vs los 0 DC 7", "Rlos los 0 1k", "XU1 in 0 uit MEET", "Rl uit 0 1Meg", ""].join("\n");
  const o = leesNetlijst(net);
  assert.equal(o.B[0].u, "k*max(0, I(Vs.XU1))");                    // de bron binnen het subcircuit, niet de Vs daarbuiten
  assert.equal(o.B[0].params.k, 2000);
  const model = leidAf(net, { fs: FS, uitgangen: ["uit", "in"] });
  assert.deepEqual(model.stuurspanningen, [["I(Vs.XU1)", "0"]]);
  const kern = maakKern(model);
  const uit = new Float64Array(960), inn = new Float64Array(960);
  kern.blok(960, [uit, inn]);
  for (let n = 0; n < 960; n++) assert.ok(Math.abs(uit[n] - 2 * Math.max(0, inn[n])) < 1e-9, `monster ${n}: ${uit[n]} bij ${inn[n]}`);
  assert.throws(() => leidAf(net.replace("I(Vs)", "I(Vweg)"), { fs: FS, uitgangen: ["uit"] }), NietAfleidbaar);
  assert.throws(() => leidAf(net.replace("k*max", "onbekend*max"), { fs: FS, uitgangen: ["uit"] }), /onbekende naam onbekend/);
});

test("een keten van bronnen valt uit het stelsel: de OTA-cel met de stuurstroom als V=-bron rekent gelijk", () => {
  const direct = "ota\nV1 in 0 SIN(0 0.2 500)\nVc ctl 0 DC 0.1\nB1 0 uit I=1e-4*exp(2*V(ctl))*tanh((V(in)-V(uit))/0.052)\nC1 uit 0 10n\n";
  const keten = "ota\n.param vt2=0.052 i0=100u\nV1 in 0 SIN(0 0.2 500)\nVc ctl 0 DC 0.1\nBif ifr 0 V = i0*exp(2*min(max(V(ctl),-1),1))\nB1 0 uit I = V(ifr)*tanh((V(in)-V(uit))/vt2)\nC1 uit 0 10n\n";
  const a = reken(direct, { uitgangen: ["uit"] }, 2400), b = reken(keten, { uitgangen: ["uit"] }, 2400);
  assert.ok(hoogste(a.y) > 0.05);
  assert.ok(grootsteVerschil(a.y, b.y) < 1e-12, `verschil ${grootsteVerschil(a.y, b.y)}`);
  const v = volgorde(leidAf(keten, { fs: FS, uitgangen: ["uit"] }));
  assert.deepEqual(v.xVoor, [true, false]);                          // Bif vooraf, de cel in Newton
});

test("de ingebouwde chipmodellen van de Studio: 4051, LM311 en een spanningsreferentie", () => {
  const chip = (waarde) => chipmodelVoor({ elementType: "ic", data: { waarde } });
  // 4051: twee kanalen met elk een spanning; de adresingang kiest. Aan-weerstand 70 ohm.
  const mux = [`mux`, chip("74HC4051").tekst, "V0 y0 0 DC 1", "V1 y1 0 DC 2", "Vs0 s0 0 DC 0", "Vdd vdd 0 DC 3.3", "Rz z 0 10k",
    "XU1 y0 y1 n2 n3 n4 n5 n6 n7 z s0 0 0 0 0 0 vdd MUX4051", ""].join("\n");
  const km = maakKern(leidAf(mux, { fs: FS, uitgangen: ["z"] }));
  assert.equal(km.werkpunt(), true);
  km.blok(10, new Float64Array(10));
  assert.ok(Math.abs(km.y[0] - 1 * (10000 / 10070)) < 1e-4, `kanaal 0: ${km.y[0]}`);
  km.zet("Vs0", 3.3);
  km.blok(10, new Float64Array(10));
  assert.ok(Math.abs(km.y[0] - 2 * (10000 / 10070)) < 1e-4, `kanaal 1: ${km.y[0]}`);
  assert.equal(km.teller.nietGeconvergeerd, 0);
  // LM311: open collector met een optrekweerstand; de uitgang gaat laag als de min-ingang hoger is.
  const cmp = ["cmp", chip("LM311").tekst, "Vref inn 0 DC 1", "Vin inp 0 SIN(0 3 100)", "Vcc vcc 0 DC 5", "Rp vcc uit 10k", "XU1 inp inn uit 0 vcc 0 CMP311", ""].join("\n");
  // Het model heeft een reactietijd (chipmodellen.js, sinds 1.35.1; 5 µs in 1.35.2): hooguit één
  // monster bij 48 kHz. Daarom vanuit het werkpunt, en een monster pas na twee monsters aan dezelfde kant.
  const kc = maakKern(leidAf(cmp, { fs: FS, uitgangen: ["uit", "inp"] }));
  assert.equal(kc.werkpunt(), true);
  const uit = new Float64Array(960), inp = new Float64Array(960);
  kc.blok(960, [uit, inp]);
  for (let n = 2; n < 960; n++) {
    if (inp[n - 2] > 1.01 && inp[n] > 1.01) assert.ok(uit[n] > 4.9, `hoog verwacht op ${n}: ${uit[n]}`);
    if (inp[n - 2] < 0.99 && inp[n] < 0.99) assert.ok(uit[n] < 0.02, `laag verwacht op ${n}: ${uit[n]}`);
  }
  // Twee perioden van 100 Hz: precies vier flanken, geen geklapper rond de drempel (voorstel CC-SPICE).
  let flanken = 0;
  for (let n = 1; n < 960; n++) if ((uit[n] > 2.5) !== (uit[n - 1] > 2.5)) flanken++;
  assert.equal(flanken, 4);
  assert.equal(kc.teller.nietGeconvergeerd, 0);
  // Referentie 5 V: volgt de ingang min 0,5 V tot hij op 5 V staat.
  const ref = (vin) => { const k = maakKern(leidAf(["ref", chip("ADR425").tekst, `Vin vin 0 DC ${vin}`, "XU1 vin 0 uit VREF_5", "Rl uit 0 10k", ""].join("\n"), { fs: FS, uitgangen: ["uit"] })); k.blok(4, new Float64Array(4)); return k.y[0]; };
  assert.ok(Math.abs(ref(9) - 5) < 1e-3 && Math.abs(ref(3) - 2.5) < 1e-3, `${ref(9)} en ${ref(3)}`);
});

test("lineaire bronnen buiten Newton: een OTA-cel achter een 4051, gelijk aan alles in Newton, ook na een andere stand", () => {
  const net = ["muxota", chipmodelVoor({ elementType: "ic", data: { waarde: "74HC4051" } }).tekst,
    "V1 in 0 SIN(0 0.3 400)", "V2 in2 0 SIN(0 0.3 900)", "Vs0 s0 0 DC 0", "Vdd vdd 0 DC 3.3",
    "R0 in y0 10k", "R1 in2 y1 10k", "Rz z 0 100k",
    "XU1 y0 y1 n2 n3 n4 n5 n6 n7 z s0 0 0 0 0 0 vdd MUX4051",
    "B1 0 uit I=1e-4*tanh((V(z)-V(uit))/0.052)", "C1 uit 0 10n", ""].join("\n");
  const model = leidAf(net, { fs: FS, uitgangen: ["uit", "z"] });
  const snel = maakKern(model), alles = maakKern(model, { zonderLineair: true });
  const a = [new Float64Array(2400), new Float64Array(2400)], b = [new Float64Array(2400), new Float64Array(2400)];
  for (const [k, rijen] of [[snel, a], [alles, b]]) {
    assert.equal(k.werkpunt(), true);
    k.blok(1200, rijen);
    k.zet("Vs0", 3.3);                                // kanaal 1: de andere toon
    k.blok(1200, rijen, 1200);
    assert.equal(k.teller.nietGeconvergeerd, 0);
  }
  assert.ok(hoogste(a[0].subarray(0, 1200)) > 0.1 && hoogste(a[0].subarray(1200)) > 0.05);
  assert.ok(grootsteVerschil(a[0], b[0]) < 1e-9 && grootsteVerschil(a[1], b[1]) < 1e-9, `verschil ${grootsteVerschil(a[0], b[0])} en ${grootsteVerschil(a[1], b[1])}`);
  // Het stelsel van Newton is kleiner: alleen de cel, niet de acht schakelaars.
  assert.ok(snel.teller.rondes > 0);
});

// ── Overbemonsteren ──

/** De sterkte van één frequentie in een rij (Goertzel), als amplitude. */
function sterkteOp(rij, f, fs) {
  let re = 0, im = 0;
  for (let n = 0; n < rij.length; n++) { const a = 2 * Math.PI * f * n / fs; re += rij[n] * Math.cos(a); im -= rij[n] * Math.sin(a); }
  return 2 * Math.hypot(re, im) / rij.length;
}

test("overbemonsteren: de kern geeft dezelfde frequentie af, acht monsters later, en een lage toon komt er ongeschonden door", () => {
  const net = "rc\nV1 in 0 SIN(0 1 1k)\nR1 in uit 1k\nC1 uit 0 100n\n";
  const een = maakKern(leidAf(net, { fs: FS, uitgangen: ["uit", "in"] }));
  const vier = maakKern(leidAf(net, { fs: 4 * FS, uitgangen: ["uit", "in"] }), { overbemonster: 4 });
  assert.equal(vier.fs, FS);
  assert.equal(vier.fsIntern, 4 * FS);
  const N = 4800, a = [new Float64Array(N), new Float64Array(N)], b = [new Float64Array(N), new Float64Array(N)];
  een.blok(N, a); vier.blok(N, b);
  assert.equal(vier.monster, N);
  // De ingang (een sinus van 1 kHz) komt acht monsters later, op 1e-4 na gelijk.
  let d = 0;
  for (let n = 100; n < N; n++) d = Math.max(d, Math.abs(b[1][n] - Math.sin(2 * Math.PI * 1000 * (n - 8) / FS)));
  assert.ok(d < 1e-4, `ingang na het filter: ${d}`);
  // De uitgang van het filter: dezelfde sterkte als zonder overbemonsteren (het trapezium vervormt de frequentie-as iets minder).
  const s1 = sterkteOp(a[0].subarray(2400), 1000, FS), s4 = sterkteOp(b[0].subarray(2400), 1000, FS);
  assert.ok(Math.abs(s4 / s1 - 1) < 2e-3, `sterkte ${s1} en ${s4}`);
  // Zonder filter krijgt een uitgang het monster van zijn eigen tijdstip: geen vertraging.
  vier.filterAlleen([0]);
  vier.blok(480, b);
  const nu = vier.monster - 1;
  assert.ok(Math.abs(b[1][479] - Math.sin(2 * Math.PI * 1000 * nu / FS)) < 1e-9);
});

test("overbemonsteren: boventonen van een vervormer vouwen niet meer terug", () => {
  // Een sinus van 5 kHz door een tanh: de zevende boventoon (35 kHz) vouwt op 48 kHz terug naar 13 kHz.
  const net = "vervormer\nV1 in 0 SIN(0 1 5k)\nB1 0 uit I=1e-3*tanh(8*V(in))\nR1 uit 0 1k\n";
  const N = 9600;
  const meet = (os) => {
    const k = maakKern(leidAf(net, { fs: os * FS, uitgangen: ["uit"] }), { overbemonster: os });
    const y = new Float64Array(N + 480);
    k.blok(N + 480, y);
    const r = y.subarray(480);
    return { grond: sterkteOp(r, 5000, FS), vouw: sterkteOp(r, 13000, FS) };
  };
  const een = meet(1), vier = meet(4), acht = meet(8);
  assert.ok(Math.abs(vier.grond / een.grond - 1) < 0.01);
  assert.ok(een.vouw > 0.05 * een.grond, `zonder overbemonsteren: ${een.vouw} naast ${een.grond}`);
  assert.ok(vier.vouw < een.vouw / 20, `vier keer: ${vier.vouw} tegen ${een.vouw}`);
  assert.ok(acht.vouw < een.vouw / 100, `acht keer: ${acht.vouw} tegen ${een.vouw}`);
});

test("overbemonsteren: de toestand (met het filter) gaat mee bij bewaren en bij overnemen", () => {
  const net = (r) => `rc\nV1 in 0 SIN(0 1 1k)\nR1 in uit ${r}\nC1 uit 0 100n\n`;
  const maak = (r) => maakKern(leidAf(net(r), { fs: 4 * FS, uitgangen: ["uit"] }), { overbemonster: 4 });
  const a = maak("1k"), b = maak("1k"), c = maak("2k");
  const weg = new Float64Array(1000), ya = new Float64Array(500), yb = new Float64Array(500), yc = new Float64Array(500);
  a.blok(1000, weg);
  const s = JSON.parse(JSON.stringify(a.toestand()));
  a.blok(500, ya);
  b.zetToestand(s); b.blok(500, yb);
  assert.equal(grootsteVerschil(ya, yb), 0);
  assert.deepEqual(c.neemOver(s), []);
  c.blok(500, yc);
  assert.equal(c.monster, 1500);
  assert.ok(Math.abs(yc[0] - weg[999]) < 0.15, `geen sprong: ${weg[999]} naar ${yc[0]}`);
  assert.throws(() => maakKern(leidAf(net("1k"), { fs: FS, uitgangen: ["uit"] })).neemOver(s), /Hz/);
});

// ── Een schakelmatrix: meer schakelaars dan er in een tabel per stand passen ──

/** Een matrix van `rijen` ingangen (sinussen) naar `kolommen` uitgangen, elk kruispunt een schakelaar. */
function matrix(rijen, kolommen, dicht = []) {
  const r = ["matrix", ".model KP SW(ron=65 roff=1G vt=0.5)"];
  for (let i = 0; i < rijen; i++) r.push(`Vin${i} in${i} 0 SIN(0 ${1 + i} ${200 * (i + 1)})`);
  for (let j = 0; j < kolommen; j++) r.push(`Rl${j} uit${j} 0 10k`);
  for (let i = 0; i < rijen; i++) for (let j = 0; j < kolommen; j++) r.push(`S${i}_${j} in${i} uit${j} c${i}_${j} 0 KP`, `Vc${i}_${j} c${i}_${j} 0 DC ${dicht.includes(`${i}_${j}`) ? 1 : 0}`);
  return r.join("\n") + "\n";
}

test("schakelmatrix 4×4: zestien schakelaars, elke uitgang mengt de ingangen die erop staan", () => {
  const model = leidAf(matrix(4, 4, ["0_0", "1_0", "2_1"]), { fs: FS, uitgangen: ["uit0", "uit1", "uit2", "in0", "in1", "in2", "in3"] });
  assert.equal(model.standen.length, 1);                              // geen tabel van 65536 standen
  assert.equal(model.stromen.length, 16);
  const kern = maakKern(model);
  assert.equal(kern.werkpunt(), true);
  const N = 960, rijen = Array.from({ length: 7 }, () => new Float64Array(N));
  // Wat een uitgang hoort te zijn: de ingangen wegen met de geleiding van hun kruispunt, tegen de last.
  const hoort = (n, j, dicht) => {
    let teller = 0, noemer = 1 / 10e3;
    for (let i = 0; i < 4; i++) { const g = dicht.includes(`${i}_${j}`) ? 1 / 65 : 1e-9; teller += g * rijen[3 + i][n]; noemer += g; }
    return teller / noemer;
  };
  const controleer = (dicht, wat) => {
    for (let n = 0; n < N; n++) for (let j = 0; j < 3; j++) assert.ok(Math.abs(rijen[j][n] - hoort(n, j, dicht)) < 1e-9, `${wat}, uit${j}, monster ${n}: ${rijen[j][n]} in plaats van ${hoort(n, j, dicht)}`);
  };
  kern.blok(N, rijen);
  controleer(["0_0", "1_0", "2_1"], "begin");
  assert.ok(hoogste(rijen[0]) > 1 && hoogste(rijen[1]) > 2 && hoogste(rijen[2]) < 1e-3);
  // Een kruispunt erbij en een eraf, terwijl het loopt.
  kern.zet("Vc3_2", 1);
  kern.zet("Vc1_0", 0);
  kern.blok(N, rijen);
  controleer(["0_0", "2_1", "3_2"], "na het omzetten");
  assert.equal(kern.teller.nietGeconvergeerd, 0);
  assert.equal(kern.teller.rondes, 0);                                // alles lineair: geen Newton
});

test("schakelmatrix 8×16 (128 schakelaars, de maat van de Matrix) is af te leiden en rekent", () => {
  const dicht = ["0_0", "1_0", "2_5", "7_15", "3_5"];
  const kern = maakKern(leidAf(matrix(8, 16, dicht), { fs: FS, uitgangen: ["uit0", "uit5", "uit15", "in0", "in1", "in2", "in3", "in7"] }));
  const N = 480, r = Array.from({ length: 8 }, () => new Float64Array(N));
  kern.blok(N, r);
  const g = 1 / 65, last = 1 / 10e3, lek = 1e-9;
  for (let n = 0; n < N; n++) {
    // uit15: alleen ingang 7 staat erop; de zeven open kruispunten lekken een fractie (enkele µV).
    assert.ok(Math.abs(r[2][n] - (g * r[7][n]) / (g + last + 7 * lek)) < 1e-5, `uit15 op ${n}`);
    assert.ok(Math.abs(r[1][n] - (g * (r[5][n] + r[6][n])) / (2 * g + last + 6 * lek)) < 1e-5, `uit5 op ${n}`);
  }
});

test("blokken: een klok die een flipflop stuurt die een led stuurt, rekent per blok wat één groot stelsel rekent", () => {
  // Drie delen die elkaar maar één kant op beïnvloeden: klok → flipflop (tanh, met geheugen) → led.
  // Per blok een eigen Newton; het antwoord moet gelijk zijn aan het oplossen van alles tegelijk.
  const net = [
    "klok, flipflop, led",
    "Vk k 0 PULSE(0 5 1m 10u 10u 2m 4m)",
    "Rk k 0 1Meg",
    "Bm m 0 V = 0.5*(1+tanh(20*(V(k)-2.5)))",
    "Cq q 0 1n",
    "Bq 0 q I = 50u*(V(m)*(1-V(q)) - (1-V(m))*V(q)) + 5u*(0.5*(1+tanh(10*(V(q)-0.5)))-V(q))",
    "Bo o 0 V = 5*V(q)",
    "Ro o l 470",
    "Dl l 0 LED",
    ".model LED D(is=6e-20 n=2 rs=5)",
  ].join("\n");
  const N = Math.round(0.012 * FS);
  const reken = (opties) => {
    const kern = maakKern(leidAf(net, { fs: FS, uitgangen: ["q", "l"] }), opties);
    kern.werkpunt();
    const r = [new Float64Array(N), new Float64Array(N)];
    kern.blok(N, r);
    return { r, teller: { ...kern.teller } };
  };
  const met = reken({}), zonder = reken({ zonderBlokken: true });
  for (let j = 0; j < 2; j++) for (let n = 0; n < N; n++) assert.ok(Math.abs(met.r[j][n] - zonder.r[j][n]) < 1e-6, `uitgang ${j}, monster ${n}: ${met.r[j][n]} tegen ${zonder.r[j][n]}`);
  assert.ok(hoogste(met.r[0]) > 0.99, `de flipflop klapt om (hoogste ${hoogste(met.r[0])}, laagste ${Math.min(...met.r[0])})`);
  assert.ok(hoogste(met.r[1]) > 1.5, "de led brandt");
  assert.equal(met.teller.nietGeconvergeerd, 0);
  // Het stelsel valt echt uiteen: meer dan één Newton-lus in de code, en één zonder blokken.
  const lussen = (opties) => schrijfModule(leidAf(net, { fs: FS, uitgangen: ["q", "l"] }), { ...opties, zonderWerkpunt: true, zonderDeelstappen: true }).split("let nbest = 1e300").length - 1;
  assert.ok(lussen({}) > 1, `blokken: ${lussen({})}`);
  assert.equal(lussen({ zonderBlokken: true }), 1);
});

test("opdelen: elk blok een eigen functie, zodat V8 de stap blijft optimaliseren; de stem rekent hetzelfde", async () => {
  // V8 optimaliseert een functie alleen onder ongeveer 60 KB bytecode. Een stem met filter en LFO
  // kwam met één stapfunctie daarboven en rekende bijna drie keer zo traag.
  const { VOORBEELDEN } = await import("../../voorbeelden/schakelingen.js");
  const { simulatieNetlijst } = await import("../transient.js");
  const n = simulatieNetlijst(VOORBEELDEN.find((v) => v.id === "stem").elements, { duur: 1 });
  const uit = n.knoopVan["vb:stem:UIT.1"];
  const model = leidAf(n.tekst, { fs: FS, uitgangen: [uit], inslingeren: 0, deelstappen: 32 });
  const N = Math.round(0.1 * FS);
  const reken = (opties) => {
    const kern = maakKern(model, opties);
    kern.werkpunt();
    const y = new Float64Array(N);
    kern.blok(N, y);
    return y;
  };
  const met = reken({}), zonder = reken({ zonderOpdelen: true });
  assert.equal(grootsteVerschil(met, zonder), 0);
  assert.ok(hoogste(met) - laagste(met) > 1, "de stem klinkt");
  // De grootste functie in de code (in tekens; een ruwe maat voor de bytecode).
  const grootste = (opties) => {
    const regels = schrijfModule(model, opties).split("\n");
    let max = 0;
    regels.forEach((r, k) => {
      const m = r.match(/^(\s*)function \w+\(/);
      if (!m) return;
      let e = k + 1, lengte = r.length;
      while (e < regels.length && regels[e] !== `${m[1]}}`) lengte += regels[e++].length;
      max = Math.max(max, lengte);
    });
    return max;
  };
  const metOpdelen = grootste({}), zonderOpdelen = grootste({ zonderOpdelen: true });
  assert.ok(metOpdelen < 0.5 * zonderOpdelen, `grootste functie ${metOpdelen} tegen ${zonderOpdelen} tekens`);
});

test("dieper: een deelstap zonder oplossing gaat nog eens in vieren; de stem op een lage noot (C2) heeft geen missers meer", async () => {
  // Bij een lage noot klapt de comparator van de VCO soms om binnen één deelstap van 1/32 monster,
  // zo steil dat Newton er ook daar geen oplossing vindt (SIMSCH, 15-12: 3 tot 7 per noot van 0,3 s).
  const { VOORBEELDEN } = await import("../../voorbeelden/schakelingen.js");
  const { simulatieNetlijst } = await import("../transient.js");
  const v = VOORBEELDEN.find((x) => x.id === "stem");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  const id = (nm) => n0.bedienbaar.find((b) => b.naam === nm).id;
  const stand = Object.fromEntries(Object.entries({ P1: { pos: 0.05 }, P2: { pos: 0.3 }, P3: { pos: 0.8 }, P4: { pos: 0.15 }, P7: { pos: 0.3 } }).map(([k, w]) => [id(k), w]));
  const n = simulatieNetlijst(v.elements, { duur: 1, stand });
  const k = (x) => n.knoopVan[`vb:stem:${x}`];
  const tekst = n.tekst.replace(/^\.save/m, `VGATE ${k("GATE.1")} 0 DC 15\nVCV ${k("CV.1")} 0 DC -2\nVCUTOFF ${k("CUTOFF.1")} 0 DC 0\nVMOD ${k("MOD.1")} 0 DC 0\n.save`);
  const reken = (dieper, opties) => {
    const kern = maakKern(leidAf(tekst, { fs: FS, uitgangen: [k("UIT.1")], inslingeren: 0, deelstappen: 32, dieper }), opties);
    kern.werkpunt();
    const y = new Float64Array(FS);
    kern.blok(FS, y);
    return { y, mis: kern.teller.nietGeconvergeerd, vanNul: kern.teller.vanNul };
  };
  // zonderVanNul: de derde poging van 26-12 (een mislukte deelstap nog eens vanaf nul) vindt deze ook.
  const zonder = reken(1, { zonderVanNul: true }), met = reken(undefined, { zonderVanNul: true }), nul = reken(1), beide = reken(undefined);
  assert.ok(zonder.mis > 3, `zonder dieper: ${zonder.mis} missers`);
  assert.equal(met.mis, 0);
  assert.equal(nul.mis, 0, "alleen de derde poging, zonder dieper");
  assert.ok(nul.vanNul > 0);
  assert.equal(beide.mis, 0);
  assert.equal(beide.vanNul, 0, "met dieper komt de derde poging er hier niet aan te pas");
  assert.deepEqual(beide.y, met.y);
  assert.ok(hoogste(met.y) - laagste(met.y) > 1, "de stem klinkt");
});

test("deelstappen: een relaxatieoscillator met een comparator zonder belasting op de uitgang klopt met ngspice", () => {
  // De uitgang van de LM311 springt binnen één monster over 30 V en komt in dezelfde stap terug op
  // zijn eigen ingang: zonder deelstappen vindt Newton daar geen oplossing en rekent de kern 10 kHz.
  // ngspice geeft 1014 Hz (14-12-2026).
  const net = [
    "oscillator zonder belasting",
    ".options rshunt=1e12",
    ".subckt OPAMP_IDEAAL inp inn out", "E1 int 0 inp inn 2e5", "R1 int out 50", ".ends OPAMP_IDEAAL",
    ".subckt CMP311 inp inn out emit vp vm", "Rin inp inn 10Meg", "Bc0 c0 0 V = 0.5*(1+tanh(200*(V(inn,inp))))", "Ct c 0 1n",
    "Bt 0 c I = 200u*(V(c0)-V(c)) + 5u*(0.5*(1+tanh(10*(V(c)-0.5)))-V(c))", "Vduw duw 0 PULSE(0 1 0 1n 1n 20u 1)", "Rduw duw c 1Meg",
    "Bs out emit I = V(out,emit)*(0.5*(1+tanh(20*(V(c)-0.5)))/20+1e-9)", "Rl_out out emit 1G", "Rl_vp vp emit 1G", "Rl_vm vm emit 1G", ".ends CMP311",
    "XA1 0 N2 DRIEHOEK OPAMP_IDEAAL", "CC1 N2 DRIEHOEK 22n", "RP1 N1 N2 220", "RR1 BLOK N1 22k", "RR2 DRIEHOEK N3 10k", "RR3 N3 BLOK 20k",
    "RR4 P15V BLOK 4.7k", "XU2 N3 0 BLOK M15V P15V M15V CMP311", "Vp P15V 0 DC 15", "Vm M15V 0 DC -15",
  ].join("\n");
  const toon = (deelstappen) => {
    const kern = maakKern(leidAf(net, { fs: FS, uitgangen: ["BLOK"], klem: null, deelstappen }));
    kern.werkpunt();
    const N = FS / 4, r = new Float64Array(N);
    kern.blok(N, r);
    let op = 0; for (let n = 1; n < N; n++) if (r[n] > 7 && r[n - 1] <= 7) op++;
    return { hz: op * 4, teller: kern.teller };
  };
  const zonder = toon(1), met = toon(undefined);
  assert.ok(zonder.hz > 5000, `zonder deelstappen: ${zonder.hz} Hz`);       // het bekende ontsporen
  assert.ok(Math.abs(met.hz - 1014) < 20, `met deelstappen: ${met.hz} Hz`);
  assert.equal(met.teller.nietGeconvergeerd, 0);
  assert.ok(met.teller.deelstappen > 100);
});

// ── Digitale chips als gebeurtenis (plan 2026-12-14 Digitale onderdelen, stap 1) ──

const Q10 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
/** Een 4017 met klok, reset en CKEN uit bronnen; de uitgangen belast met 10 kΩ. */
const teller4017 = (klok, rst = "DC 0", inh = "DC 0") => ["teller", chipmodelVoor({ elementType: "ic", data: { waarde: "CD4017" } }).tekst,
  "Vdd vdd 0 DC 5", `Vclk clk 0 ${klok}`, `Vrst rst 0 ${rst}`, `Vinh inh 0 ${inh}`,
  `XU1 clk inh rst ${Q10.map((n) => `q${n}`).join(" ")} co vdd 0 CNT4017`,
  ...Q10.map((n) => `Rl${n} q${n} 0 10k`), "Rlco co 0 10k", ".end", ""].join("\n");
/** Welke uitgang hoog is (of -1) op de gegeven tijdstippen. */
const standen = (kern, fs, tijden, os = 1) => {
  const N = Math.ceil(tijden.at(-1) * fs) + 1;
  const rijen = Q10.map(() => new Float64Array(N));
  kern.blok(N, rijen);
  return tijden.map((t) => { const hoog = Q10.filter((n) => rijen[n][Math.round(t * fs)] > 2.5); return hoog.length === 1 ? hoog[0] : -1; });
};

test("4017: de kern herkent hem aan zijn subcircuit en rekent hem als gebeurtenis; digitaal: false rekent het gedragsmodel", () => {
  const tekst = teller4017("PULSE(0 5 0.5m 10u 10u 0.5m 1m)");
  const uit = Q10.map((n) => `q${n}`);
  const dig = leidAf(tekst, { fs: FS, uitgangen: uit });
  const gedrag = leidAf(tekst, { fs: FS, uitgangen: uit, digitaal: false });
  assert.equal(dig.digitaal.length, 1);
  assert.equal(dig.digitaal[0].soort, "4017");
  assert.equal(gedrag.digitaal.length, 0);
  // Van de chip blijven alleen de pootjes: geen geheugenknopen (condensatoren) en minder bronnen.
  assert.equal(dig.toestanden.length, 0);
  assert.ok(gedrag.toestanden.length >= 10);
  assert.ok(dig.stromen.length < gedrag.stromen.length);
  // Wat de chip leest, levert de kern achter de gevraagde uitgangen.
  assert.deepEqual(dig.uitgangen.map((u) => u.naam).slice(10), ["clk", "inh", "rst", "vdd"]);
});

test("4017 als gebeurtenis telt als het gedragsmodel: flanken, reset en CKEN, op 1× en 4×", () => {
  const tekst = teller4017("PULSE(0 5 0.5m 10u 10u 0.5m 1m)", "PULSE(0 5 14.2m 10u 10u 0.6m 100)", "PULSE(0 5 17.2m 10u 10u 3m 100)");
  // Net vóór elke volgende opgaande flank (1,4 ms, 2,4 ms, …).
  const tijden = Array.from({ length: 23 }, (_, i) => (i + 1.4) * 1e-3);
  const verwacht = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 0, 0, 1, 2, 2, 2, 2, 3, 4, 5];
  for (const os of [1, 4]) {
    for (const digitaal of [true, false]) {
      const kern = maakKern(leidAf(tekst, { fs: FS * os, uitgangen: Q10.map((n) => `q${n}`), digitaal }));
      kern.werkpunt();
      assert.deepEqual(standen(kern, FS * os, tijden), verwacht, `${os}×, ${digitaal ? "gebeurtenis" : "gedrag"}`);
      if (digitaal) assert.equal(kern.teller.nietGeconvergeerd, 0);
    }
  }
});

test("4017 als gebeurtenis: een klok die hoog begint is geen flank", () => {
  // Hoog van 0 tot 0,5 ms, dan opgaand op 1 ms, 2 ms, …
  const tekst = teller4017("PULSE(5 0 0.5m 10u 10u 0.5m 1m)");
  const kern = maakKern(leidAf(tekst, { fs: FS, uitgangen: Q10.map((n) => `q${n}`) }));
  kern.werkpunt();
  assert.deepEqual(standen(kern, FS, [0.3e-3, 0.9e-3, 1.4e-3, 2.4e-3]), [0, 0, 1, 2]);
});

test("4017 als gebeurtenis: de stand gaat mee naar een nieuwe kern (een potmeter die verdraait)", () => {
  const tekst = teller4017("PULSE(0 5 0.5m 10u 10u 0.5m 1m)");
  const opties = { fs: FS, uitgangen: Q10.map((n) => `q${n}`) };
  const a = maakKern(leidAf(tekst, opties));
  a.werkpunt();
  assert.deepEqual(standen(a, FS, [3.4e-3]), [3]);
  // Dezelfde schakeling met een andere belasting: een nieuwe afleiding, die de toestand overneemt.
  const b = maakKern(leidAf(tekst.replace("Rl0 q0 0 10k", "Rl0 q0 0 22k"), opties));
  b.neemOver(a.toestand());
  // a rekende 165 monsters (tot 3,44 ms; flanken op 0,5, 1,5 en 2,5 ms). b rekent er 121 bij, tot 5,96 ms:
  // de flanken op 3,5, 4,5 en 5,5 ms tellen door tot 6. Zonder de stand van a stond hij op 3.
  assert.deepEqual(standen(b, FS, [2.5e-3]), [6]);
  assert.equal(b.toestand().digitaal.XU1[0], 6);
});

/** Een 4013 (D-flipflop) met alleen pootjes: het subcircuit is leeg, want hier telt alleen de koppeling. */
const DFF = {
  lees: ["clk", "d", "rst"], schmitt: ["clk"], uit: ["q", "qn"], lengte: 2,
  js: `{
  begin(s, inp, uit) { s[1] = inp[0]; this.zet(s, uit); },
  stap(s, inp, uit) { if (inp[2]) s[0] = 0; else if (inp[0] && !s[1]) s[0] = inp[1]; s[1] = inp[0]; this.zet(s, uit); },
  zet(s, uit) { uit[0] = s[0]; uit[1] = 1 - s[0]; },
}`,
};
const deler = (laatste = "") => ["deler", ".subckt DFF4013 d clk rst q qn vdd vss", "Rx d vss 1G", ".ends", "Vdd vdd 0 DC 10", "Vclk clk 0 PULSE(0 10 0.5m 10u 10u 0.5m 1m)",
  "XU1 n1 clk 0 q1 n1 vdd 0 DFF4013", "XU2 n2 q1 0 q2 n2 vdd 0 DFF4013", "R1 q1 0 10k", `R2 q2 0 10k${laatste}`, ".end", ""].join("\n");

test("een andere digitale chip via de optie chips: twee D-flipflops delen de klok door 2 en door 4", () => {
  const opties = { fs: FS, uitgangen: ["q1", "q2"], chips: { DFF4013: DFF } };
  const kern = maakKern(leidAf(deler(), opties));
  assert.ok(kern.werkpunt());
  const N = Math.round(0.0084 * FS), y = [new Float64Array(N), new Float64Array(N)];
  kern.blok(N, y);
  const op = (j, ms) => (y[j][Math.round(ms * 1e-3 * FS)] > 5 ? 1 : 0);
  const tijden = [0.4, 1.4, 2.4, 3.4, 4.4, 5.4, 6.4, 7.4, 8.4];
  // Flanken op 0,5, 1,5, 2,5 … ms. Q1 wisselt op elke, Q2 op elke opgaande van Q1 (een monster later).
  assert.deepEqual(tijden.map((t) => op(0, t)), [0, 1, 0, 1, 0, 1, 0, 1, 0]);
  assert.deepEqual(tijden.map((t) => op(1, t)), [0, 1, 1, 0, 0, 1, 1, 0, 0]);
  // Twee chips van dezelfde soort delen hun functies, niet hun toestand.
  const tekst = schrijfModule(leidAf(deler(), opties));
  assert.equal(tekst.split("const chip0 =").length - 1, 1);
  assert.ok(!tekst.includes("const chip1 ="));
});

/** Een chip met een analoge uitgang: wat hij op `in` leest, zet hij drie stappen later op `uit` (in volt ten opzichte van VSS). */
const VERTRAAG = {
  lees: ["in"], analoog: ["in"], uit: ["uit"], analoogUit: ["uit"], lengte: 3,
  js: `{
  begin(s, inp, uit) { uit[0] = 0; },
  stap(s, inp, uit) { uit[0] = s[2]; s[2] = s[1]; s[1] = s[0]; s[0] = inp[0]; },
}`,
};

test("chip met een analoge uitgang (analoogUit): volt ten opzichte van VSS, achter de uitgangsweerstand, vanaf het volgende monster", () => {
  const net = (vss) => ["vertraag", ".subckt VERTRAAG in uit vdd vss", "Rx in vss 1G", ".ends", "Vdd vdd 0 DC 9", `Vss vss 0 DC ${vss}`,
    "Vin in 0 SIN(3 1 500)", "XU1 in uit vdd vss VERTRAAG", "RL uit vss 500", ".end", ""].join("\n");
  const N = 480, bron = (n) => 3 + Math.sin(2 * Math.PI * 500 * n / FS);
  for (const [vss, chip, deel] of [[0, VERTRAAG, 1 / 2], [2, VERTRAAG, 1 / 2], [2, { ...VERTRAAG, uitWeerstand: 1000 }, 1 / 3]]) {
    const kern = maakKern(leidAf(net(vss), { fs: FS, uitgangen: ["uit"], chips: { VERTRAAG: chip } }));
    const y = new Float64Array(N);
    kern.blok(N, y);
    // De chip leest na monster n, schuift drie plaatsen en zijn uitgang geldt een monster later: vier monsters.
    let fout = 0;
    for (let n = 8; n < N; ++n) fout = Math.max(fout, Math.abs(y[n] - (vss + deel * (bron(n - 4) - vss))));
    assert.ok(fout < 1e-9, `vss ${vss}, deel ${deel}: verschil ${fout}`);
    assert.equal(kern.toestand().digitaal.XU1.length, 3 + 1 + 1);
  }
  assert.throws(() => leidAf(net(0), { fs: FS, uitgangen: ["uit"], chips: { VERTRAAG: { ...VERTRAAG, analoogUit: ["in"] } } }), /analoge uitgang in/);
  assert.throws(() => leidAf(net(0), { fs: FS, uitgangen: ["uit"], chips: { VERTRAAG: { ...VERTRAAG, uitWeerstand: 0 } } }), /uitWeerstand/);
});

// Een chip zonder geheugen (een omkeerder) en een teller van opgaande flanken erachter.
const OMKEER = { lees: ["in"], uit: ["uit"], lengte: 0, js: `{ begin(s, inp, uit) { uit[0] = inp[0] ? 0 : 1; }, stap(s, inp, uit) { uit[0] = inp[0] ? 0 : 1; } }` };
const FLANKEN = {
  lees: ["clk"], uit: ["q"], lengte: 2,
  js: `{ begin(s, inp, uit) { s[0] = 0; s[1] = inp[0]; uit[0] = 0; }, stap(s, inp, uit) { if (inp[0] && !s[1]) ++s[0]; s[1] = inp[0]; uit[0] = s[0] & 1; } }`,
};

test("werkpunt: een chip zonder geheugen heeft zijn uitgang al bij het begin, dus wat erachter hangt ziet geen flank (26-12)", () => {
  const sub = [".subckt OMKEER in uit vdd vss", "Rx in vss 1G", ".ends", ".subckt FLANKEN clk q vdd vss", "Rx clk vss 1G", ".ends"];
  const net = (vin, keten) => ["begin", ...sub, "Vdd vdd 0 DC 5", `Vin a 0 DC ${vin}`,
    ...keten.map((_, k) => `XO${k} ${k ? "n" + k : "a"} n${k + 1} vdd 0 OMKEER`), `XT n${keten.length} q vdd 0 FLANKEN`, "RL q 0 10k", ".end", ""].join("\n");
  const chips = { OMKEER, FLANKEN };
  // Eén omkeerder met een lage ingang: zijn uitgang is hoog. Zonder de chips in het werkpunt begon hij
  // laag en zag de teller op het tweede monster een flank.
  for (const [vin, lang, hoog] of [[0, 1, 1], [5, 1, 0], [0, 2, 0], [5, 2, 1], [0, 5, 1], [5, 6, 1]]) {
    const kern = maakKern(leidAf(net(vin, Array(lang).fill(0)), { fs: FS, uitgangen: ["q", "n" + lang], chips }));
    assert.ok(kern.werkpunt(), `vin ${vin}, ${lang} omkeerders: werkpunt`);
    const y = [new Float64Array(48), new Float64Array(48)];
    kern.blok(48, y);
    assert.ok(Math.abs(y[1][0] - 5 * hoog) < 1e-4, `vin ${vin}, ${lang} omkeerders: het eerste monster is ${y[1][0]}, verwacht ${5 * hoog}`);
    assert.equal(kern.toestand().digitaal.XT[0], 0, `vin ${vin}, ${lang} omkeerders: de teller telde een flank die er niet was`);
  }
  // Een ring van één omkeerder komt niet tot rust: het werkpunt houdt op en de kern rekent door.
  const ring = ["ring", ...sub, "Vdd vdd 0 DC 5", "XO1 n n vdd 0 OMKEER", "RL n 0 10k", ".end", ""].join("\n");
  const kern = maakKern(leidAf(ring, { fs: FS, uitgangen: ["n"], chips }));
  assert.ok(kern.werkpunt());
  const y = new Float64Array(8);
  kern.blok(8, y);
  assert.ok(y.every((v) => Math.abs(v) < 1e-4 || (v > 4 && v < 5)), `de ring: ${Array.from(y)}`);
  // Zonder werkpunt blijft het zoals het was: de chip begint met alle ingangen 0 (uitgang hoog) en leest na het eerste monster.
  const los = maakKern(leidAf(net(5, [0]), { fs: FS, uitgangen: ["n1"], chips }));
  const z = new Float64Array(4);
  los.blok(4, z);
  assert.ok(Math.abs(z[0] - 5) < 1e-4 && Math.abs(z[1]) < 1e-4, `zonder werkpunt: ${Array.from(z)}`);
});

test("T-kaart: een puls komt TD later aan, half zo groot bij aanpassing, en zonder weerkaatsing", () => {
  // 10 ms is op 48 kHz precies 480 monsters: dan is de lijn exact (geen interpolatie).
  const net = "lijn\nV1 in 0 PULSE(0 1 1m 100u 100u 2m 100m)\nR1 in a 600\nT1 a 0 b 0 Z0=600 TD=10m\nR2 b 0 600\n.end\n";
  const model = leidAf(net, { fs: FS, uitgangen: ["b", "a", "in"] });
  assert.equal(model.tlijnen.length, 1);
  assert.equal(model.tlijnen[0].monsters, 480);
  assert.equal(model.toestanden.length, 0);
  assert.equal(model.stromen.length, 0, "een lijn vraagt geen werk van Newton");
  const kern = maakKern(model);
  assert.ok(kern.werkpunt());
  const N = 1920, y = [0, 1, 2].map(() => new Float64Array(N));
  kern.blok(N, y);
  let fout = 0;
  for (let n = 0; n < N; ++n) fout = Math.max(fout, Math.abs(y[1][n] - 0.5 * y[2][n]), Math.abs(y[0][n] - (n < 480 ? 0 : 0.5 * y[2][n - 480])));
  assert.ok(fout < 1e-12, `verschil ${fout}`);
  assert.ok(hoogste(y[0]) > 0.4999);
  // Een open eind kaatst terug: de puls staat er aan het eind dubbel (1 V) en komt 2·TD later terug aan het begin.
  const open = maakKern(leidAf(net.replace("R2 b 0 600", "R2 b 0 1G"), { fs: FS, uitgangen: ["b", "a"] }));
  open.werkpunt();
  const z = [0, 1].map(() => new Float64Array(N));
  open.blok(N, z);
  const op = (rij, ms) => rij[Math.round(ms * 1e-3 * FS)];
  assert.ok(Math.abs(op(z[0], 12) - 1) < 1e-6 && Math.abs(op(z[1], 2) - 0.5) < 1e-9 && Math.abs(op(z[1], 22) - 0.5) < 1e-6, `${op(z[0], 12)} ${op(z[1], 2)} ${op(z[1], 22)}`);
});

test("T-kaart: een gebroken aantal monsters, gelijkspanning en stroom in het werkpunt, en een zwevende poort", () => {
  // 5,3 ms is 254,4 monsters: lineair tussen twee monsters. Bij 100 Hz is de fout daarvan verwaarloosbaar.
  const sinus = maakKern(leidAf("lijn\nV1 in 0 SIN(0 1 100)\nR1 in a 600\nT1 a 0 b 0 Z0=600 TD=5.3m\nR2 b 0 600\n.end\n", { fs: FS, uitgangen: ["b"] }));
  sinus.werkpunt();
  const y = new Float64Array(2400);
  sinus.blok(2400, y);
  let fout = 0;
  for (let n = 300; n < 2400; ++n) fout = Math.max(fout, Math.abs(y[n] - 0.5 * Math.sin(2 * Math.PI * 100 * (n - 254.4) / FS)));
  assert.ok(fout < 1e-4, `verschil ${fout}`);
  // Gelijkspanning: de lijn geeft spanning en stroom door (9 V over 10k, 10k en 100k parallel: 4,2857 V), vanaf het eerste monster.
  const dc = maakKern(leidAf("lijn\nV1 in 0 DC 9\nR1 in a 10k\nR3 a 0 10k\nT1 a 0 b 0 Z0=600 TD=20m\nR2 b 0 100k\n.end\n", { fs: FS, uitgangen: ["a", "b"] }));
  assert.ok(dc.werkpunt());
  const d = [0, 1].map(() => new Float64Array(2400));
  dc.blok(2400, d);
  for (const rij of d) assert.ok(rij.every((v) => Math.abs(v - 9 / 2.1) < 1e-6), `${laagste(rij)} tot ${hoogste(rij)}`);
  // Een zwevende poort: de lijn geeft alleen het verschil door, de min-knopen blijven los van elkaar (zoals ngspice).
  const zw = maakKern(leidAf("lijn\nV1 in 0 DC 0\nR1 in a 600\nVm m 0 DC 2\nRm m am 100\nT1 a am b bm Z0=600 TD=7m\nR2 b bm 600\nRb bm 0 1k\n.end\n", { fs: FS, uitgangen: ["a", "am", "b", "bm"] }));
  assert.ok(zw.werkpunt());
  const w = [0, 1, 2, 3].map(() => new Float64Array(960));
  zw.blok(960, w);
  // ngspice: a 0,9231, am 1,8462, b −0,9231, bm 0.
  [0.9231, 1.8462, -0.9231, 0].forEach((v, j) => assert.ok(w[j].every((x) => Math.abs(x - v) < 1e-4), `knoop ${j}: ${laagste(w[j])} tot ${hoogste(w[j])}, verwacht ${v}`));
});

test("T-kaart: de inhoud van de lijn gaat mee in toestand, zetToestand en neemOver; een te korte lijn zegt de kern bij het afleiden", () => {
  const net = (td) => `lijn\nV1 in 0 SIN(0 1 300)\nR1 in a 600\nT1 a 0 b 0 Z0=600 TD=${td}\nR2 b 0 2.2k\nC2 b 0 10n\n.end\n`;
  const model = leidAf(net("4m"), { fs: FS, uitgangen: ["b"] });
  const a = maakKern(model), b = maakKern(model);
  const weg = new Float64Array(1000), ya = new Float64Array(1000), yb = new Float64Array(1000);
  a.blok(1000, weg);
  const bewaard = JSON.parse(JSON.stringify(a.toestand()));
  assert.equal(bewaard.tlijnen.T1.a.length, 192 + 2);
  a.blok(1000, ya);
  b.zetToestand(bewaard);
  b.blok(1000, yb);
  assert.ok(grootsteVerschil(ya, yb) < 1e-12, `verschil ${grootsteVerschil(ya, yb)}`);
  // Een andere vertraging (een knop): de nieuwe kern neemt het jongste deel van de lijn over en rekent door.
  const c = maakKern(leidAf(net("6m"), { fs: FS, uitgangen: ["b"] }));
  assert.deepEqual(c.neemOver(bewaard), []);
  const yc = new Float64Array(1000);
  c.blok(1000, yc);
  assert.ok(hoogste(yc) < 1.5 && laagste(yc) > -1.5 && hoogste(yc) > 0.3, `${laagste(yc)} tot ${hoogste(yc)}`);
  a.opnieuw();
  assert.ok(a.toestand().tlijnen.T1.a.every((v) => v === 0));
  assert.throws(() => leidAf(net("10u"), { fs: FS, uitgangen: ["b"] }), /korter dan één monster/);
  assert.throws(() => leidAf(net("4m").replace("Z0=600 ", ""), { fs: FS, uitgangen: ["b"] }), NietAfleidbaar);
  // Een kern zonder lijn krijgt er geen code voor.
  assert.ok(schrijfModule(leidAf("rc\nV1 in 0 SIN(0 1 1k)\nR1 in uit 1k\nC1 uit 0 100n\n", { fs: FS, uitgangen: ["uit"] })).includes("function tlLees() {}"));
});

test("digitale chip: wat er niet klopt aan een chip, zegt de kern bij het afleiden", () => {
  const met = (chip) => () => leidAf(deler(), { fs: FS, uitgangen: ["q1"], chips: { DFF4013: { ...DFF, ...chip } } });
  assert.throws(met({ uit: ["q", "weg"] }), /mist de pin weg/);
  assert.throws(met({ uit: ["q", "d"] }), /pin staat er twee keer in/);
  assert.throws(met({ schmitt: ["q"] }), /schmitt-trigger op q/);
  assert.throws(met({ lengte: undefined }), /lengte/);
  assert.throws(met({ js: "{ begin(s, inp, uit) {} }" }), /stap\(s, inp, uit\) ontbreekt/);
});

test("digitale chip: een chip die er na een wissel bij komt, telt een hoge klok niet als flank", () => {
  // De eerste kern kent alleen XU1; de tweede ook XU2, terwijl de klok hoog staat.
  const een = teller4017("PULSE(0 5 0.5m 10u 10u 0.5m 1m)");
  const twee = een.replace("Rl0 q0", `XU2 clk inh rst ${Q10.map((n) => `z${n}`).join(" ")} zo vdd 0 CNT4017\nRl0 q0`);
  const opties = { fs: FS, uitgangen: Q10.map((n) => `q${n}`) };
  const a = maakKern(leidAf(een, opties));
  a.werkpunt();
  assert.deepEqual(standen(a, FS, [2.7e-3]), [3]);
  const b = maakKern(leidAf(twee, opties));
  b.neemOver(a.toestand());
  b.blok(5, Q10.map(() => new Float64Array(5)));
  const { XU1, XU2 } = b.toestand().digitaal;
  assert.equal(XU1[0], 3);
  assert.equal(XU2[0], 0);
  assert.equal(XU1.length, CHIPS.CNT4017.lengte + 3 + 11);
});
