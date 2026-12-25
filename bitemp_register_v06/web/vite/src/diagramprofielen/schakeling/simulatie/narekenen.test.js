// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { alsStuk, rekenNa, toestandVoorStuk, verschil, verschuifBronnen, zetSpoelstromen } from "./narekenen.js";
import { maakLive } from "./live.js";
import { bronStap, metBronStap, MAX_STAP } from "./transient.js";
import { leidAf, maakKern } from "./toestandsmodel/index.js";

const STAP = 0.005;
const net = (r) => `* rc\nV1 IN 0 DC 1\nR1 IN UIT 1k\nC1 UIT 0 10u\nRsw UIT 0 ${r}\n.save all\n.tran 0.005 3 0 0.005\n.end\n`;

/**
 * Een motor voor de toets, in de vorm van ngspice: leest `.ic` en `.tran` uit de netlijst en rekent
 * met een fijnere stap dan het raster. Zo toetst dit de stukken en hun overdracht zonder de WASM-motor.
 */
async function nepSpice(tekst) {
  const [, stap, duur] = /^\.tran (\S+) (\S+)/m.exec(tekst).map(Number);
  const fs = 192000;
  const kern = maakKern(leidAf(tekst, { fs, uitgangen: ["UIT", "IN"] }));
  const ic = Object.fromEntries([...tekst.matchAll(/v\((\w+)\)=(\S+)/g)].map((m) => [m[1], Number(m[2])]));
  if ("UIT" in ic) {
    // De condensator begint op de spanning van zijn knoop (trapezium in rust: h = (2C/T)·v).
    const s = kern.toestand();
    s.h[0] = 2 * 10e-6 * fs * ic.UIT;
    kern.zetToestand(s);
  } else kern.werkpunt();
  const n = Math.round(duur * fs), uit = new Float64Array(n), inn = new Float64Array(n);
  kern.blok(n, [uit, inn]);
  // Het begin (t = 0) is de toestand van voor het stuk, zoals ngspice haar geeft.
  const begin = "UIT" in ic ? ic.UIT : uit[0];
  return { data: [{ name: "time", values: [0, ...Array.from(uit, (_, i) => (i + 1) / fs)] }, { name: "v(uit)", values: [begin, ...uit] }, { name: "v(in)", values: [1, ...inn] }] };
}

test("alsStuk: de analyse en de begintoestand van één stuk", () => {
  const t = alsStuk(net("1G"), { duur: 0.25, stap: STAP, begin: { UIT: 0.75, WEG: 3, IN: 1 } });
  assert.match(t, /^\.ic v\(UIT\)=0\.75 v\(IN\)=1$/m);       // WEG staat niet in deze netlijst
  assert.match(t, /^\.tran 0\.005 0\.25 0 0\.00005\n\.end\n$/m);
  assert.equal(t.match(/^\.tran/gm).length, 1);
  assert.match(t, /^\.save all$/m);
});

test("verschuifBronnen: een bron staat in een later stuk op het punt van zijn golf waar de run is", () => {
  // Sinus van 100 Hz, een kwart periode verder: 90 graden fase.
  assert.equal(verschuifBronnen("V1 IN 0 SIN(0 1 100)", 0.0025), "V1 IN 0 SIN(0 1 100 0 0 90)");
  // Hele perioden verder: dezelfde plek.
  assert.equal(verschuifBronnen("V1 IN 0 DC 0 SIN(0 2 50)", 1), "V1 IN 0 DC 0 SIN(0 2 50 0 0 0)");
  // Zaagtand van 10 ms, 13 ms verder: 3 ms in zijn periode, als negatieve vertraging.
  assert.equal(verschuifBronnen("Vinvoer N1 0 PULSE(-1 1 0 9.999m 1u 0 10m)", 0.013), "Vinvoer N1 0 PULSE(-1 1 -0.003 0.009999 0.000001 0 0.01)");
  // Een vertraging die nog niet voorbij is, wordt korter.
  assert.equal(verschuifBronnen("V2 A 0 PULSE(0 5 1 1n 1n 1m 2m)", 0.25), "V2 A 0 PULSE(0 5 0.75 1e-9 1e-9 0.001 0.002)");
  // Het begin van de run, een eenmalige puls, een gelijkspanning en commentaar blijven zoals ze zijn.
  for (const regel of ["V1 IN 0 SIN(0 1 100)"]) assert.equal(verschuifBronnen(regel, 0), regel);
  for (const regel of ["V3 B 0 PULSE(0 5 1m 1n 1n 1m)", "V4 C 0 DC 9", "* SIN(0 1 100)", "R1 A B 1k"]) assert.equal(verschuifBronnen(regel, 0.5), regel);
  assert.match(alsStuk("* t\nV1 IN 0 SIN(0 1 100)\nR1 IN 0 1k\n.end\n", { duur: 0.1, stap: 0.001, vanaf: 0.0025 }), /^V1 IN 0 SIN\(0 1 100 0 0 90\)$/m);
});

test("narekenen: een live run met een schakelaar die twee keer omgaat, punt voor punt naast de nauwkeurige motor", async () => {
  const live = maakLive(net("1G"), { knopen: ["UIT", "IN"], stap: STAP });
  const uitkomst = { tijd: [0], vectoren: { "v(uit)": [NaN], "v(in)": [NaN] } };
  const verder = (punten) => {
    const nieuw = live.verder(punten);
    for (let k = 0; k < punten; k++) uitkomst.tijd.push(uitkomst.tijd.length * STAP);
    for (const [naam, w] of Object.entries(nieuw)) uitkomst.vectoren[naam].push(...w);
  };
  verder(60);                                           // tot 0,3 s open
  live.wissel(net("1k"));
  verder(40);                                           // tot 0,5 s dicht
  live.wissel(net("1G"));
  verder(60);                                           // tot 0,8 s weer open
  for (const w of Object.values(uitkomst.vectoren)) w[0] = w[1];
  const stukken = [];
  const ref = await rekenNa({
    netlijst: net("1G"), vervolgen: [{ vanaf: 0.5, netlijst: net("1G") }, { vanaf: 0.3, netlijst: net("1k") }], tot: 0.8, stap: STAP,
    draai: (t) => { stukken.push(/^\.tran \S+ (\S+)/m.exec(t)[1] + (/^\.ic/m.test(t) ? " met begin" : "")); return nepSpice(t); },
  });
  assert.deepEqual(stukken, ["0.3", "0.2 met begin", "0.30000000000000004 met begin"].map((s) => s.replace("0.30000000000000004", String(0.8 - 0.5))));
  assert.equal(ref.tijd.length, uitkomst.tijd.length);
  const v = verschil(uitkomst, ref).find((x) => x.naam === "v(uit)");
  // Dicht zakt de uitgang naar 0,5 V (tau 5 ms), open klimt hij terug naar 1 V (tau 10 ms).
  assert.ok(Math.abs(ref.vectoren["v(uit)"][99] - 0.5) < 1e-3 && Math.abs(ref.vectoren["v(uit)"][160] - 1) < 1e-3);
  assert.ok(v.bereik > 0.45);
  // Het verschil is wat één monster van 48 kHz in tijd scheelt, plus de zes cijfers van `.ic`.
  assert.ok(v.grootste < 3e-3, `grootste verschil ${v.grootste} V op ${v.op} s`);
  assert.ok(v.gemiddeld < 5e-4, `gemiddeld ${v.gemiddeld}`);
});

test("verschil: alleen vectoren die in beide staan, met het tijdstip van het grootste verschil", () => {
  const a = { tijd: [0, 1, 2], vectoren: { x: [0, 1, 2], alleenLive: [1, 1, 1] } };
  const b = { tijd: [0, 1, 2], vectoren: { x: [0, 1.5, 2], alleenRef: [0, 0, 0] } };
  assert.deepEqual(verschil(a, b), [{ naam: "x", grootste: 0.5, op: 1, gemiddeld: Math.sqrt(0.25 / 3), bereik: 2 }]);
});

const TRAFO = `* trafo
.subckt OT P1 P2 S1 S2
RP P1 PA 100
LP PA P2 20
LS S1 S2 0.032
KPS LP LS 0.998
.ends OT
XTR1 BP A LS 0 OT
XTR2 BP B LS2 0 OT
L1 A C 10m
R1 C 0 1k
`;

test("toestandVoorStuk: knoopspanningen (ook binnen een subcircuit) en de stroom door elke spoel", () => {
  const uitkomst = { tijd: [0, 0.1, 0.2], vectoren: { "v(bp)": [1, 2, 3], "v(xtr1.pa)": [4, 5, 6], "i(l1)": [7, 8, 9], "i(l.xtr1.lp)": [0.1, 0.2, 0.3], "i(vnet)": [9, 9, 9], "v(0)": [0, 0, 0] } };
  assert.deepEqual(toestandVoorStuk(uitkomst, 0.1), { knopen: { BP: 2, "XTR1.PA": 5 }, stromen: { ":L1": 8, "XTR1:LP": 0.2 } });
  // Een tijdstip dat door afronding net onder het rasterpunt ligt, hoort bij dat punt.
  assert.equal(toestandVoorStuk(uitkomst, 0.2 - 1e-15).knopen.BP, 3);
});

test("zetSpoelstromen: een spoel krijgt ic=, een exemplaar van een subcircuit zijn eigen kopie", () => {
  const uit = zetSpoelstromen(TRAFO.trim().split("\n"), { ":L1": 0.5, "XTR1:LP": 0.04, "XTR1:LS": -0.02 });
  assert.ok(uit.includes("L1 A C 10m ic=0.5"));
  // XTR1 wijst naar zijn eigen kopie; XTR2 (zonder stromen) en het oorspronkelijke subcircuit blijven.
  assert.ok(uit.includes("XTR1 BP A LS 0 OT__XTR1") && uit.includes("XTR2 BP B LS2 0 OT"));
  assert.ok(uit.includes("LP PA P2 20") && uit.includes(".ends OT"));
  const kopie = uit.slice(uit.indexOf(".subckt OT__XTR1 P1 P2 S1 S2"));
  assert.deepEqual(kopie, [".subckt OT__XTR1 P1 P2 S1 S2", "RP P1 PA 100", "LP PA P2 20 ic=0.04", "LS S1 S2 0.032 ic=-0.02", "KPS LP LS 0.998", ".ends OT__XTR1"]);
  // Een stroom die er al stond, wordt vervangen.
  assert.deepEqual(zetSpoelstromen(["L1 A 0 1m ic=3"], { ":L1": 1 }), ["L1 A 0 1m ic=1"]);
});

test("alsStuk: met een spoel begint een vervolgstuk met de hele toestand (uic), zonder spoel met een werkpunt", () => {
  const begin = { BP: 250, A: 240, "XTR1.PA": 249, "XWEG.PA": 1 };
  const met = alsStuk(TRAFO, { duur: 0.1, stap: 0.001, begin, stromen: { "XTR1:LP": 0.04 } });
  assert.match(met, /^\.tran 0\.001 0\.1 0 0\.00005 uic$/m);
  assert.match(met, /^\.ic v\(BP\)=250 v\(A\)=240 v\(XTR1\.PA\)=249$/m);
  assert.match(met, /^LP PA P2 20 ic=0\.04$/m);
  // Het eerste stuk (zonder begin) en een netlijst zonder spoel blijven zoals ze waren.
  assert.doesNotMatch(alsStuk(TRAFO, { duur: 0.1, stap: 0.001 }), /uic|ic=/);
  const rc = alsStuk(net("1k"), { duur: 0.1, stap: 0.005, begin: { UIT: 0.5, "X1.N": 2 }, stromen: {} });
  assert.doesNotMatch(rc, /uic|X1\.N/);
  assert.match(rc, /^\.ic v\(UIT\)=0\.5$/m);
});

test("ngspice: een run met een transformator in twee stukken komt uit op dezelfde run in één keer (spoelstromen mee, 25-12)", async () => {
  const { Simulation } = await import("eecircuit-engine");
  const sim = new Simulation();
  await sim.start();
  const draai = async (n) => { sim.setNetList(n); return sim.runSim(); };
  // Een toon door een transformator op een last met een condensator, en een losse spoel erachter.
  const kring = `* trafo en spoel
.subckt TR P1 P2 S1 S2
RP P1 PA 50
LP PA P2 2
LS S1 S2 0.02
KPS LP LS 0.995
.ends TR
V1 IN 0 SIN(0 10 200)
XT1 IN 0 SEC 0 TR
L1 SEC UIT 5m
C1 UIT 0 2u
R1 UIT 0 8
.end
`;
  const stap = 1 / 48000, tot = 0.06;
  const heel = await rekenNa({ netlijst: kring, tot, stap, draai });
  const netlijsten = [];
  const stuk = await rekenNa({ netlijst: kring, vervolgen: [{ vanaf: 0.0213, netlijst: kring }, { vanaf: 0.04, netlijst: kring }], tot, stap, draai: (n) => { netlijsten.push(n); return draai(n); } });
  assert.equal(netlijsten.length, 3);
  assert.doesNotMatch(netlijsten[0], /uic/);
  assert.match(netlijsten[1], /uic/);
  assert.match(netlijsten[1], /^XT1 IN 0 SEC 0 TR__XT1$/m);
  assert.match(netlijsten[1], /^L1 SEC UIT 5m ic=/m);
  const v = verschil(stuk, heel).find((x) => x.naam === "v(uit)");
  assert.ok(v.bereik > 0.1, `de uitgang zwaait ${v.bereik}`);
  assert.ok(v.grootste < 0.03 * v.bereik, `grootste verschil ${v.grootste} op een zwaai van ${v.bereik}`);
  // Zonder de stromen (zoals het was) loopt dezelfde run ver uiteen: dat is wat deze test bewaakt.
  const kaal = await rekenNa({ netlijst: kring, vervolgen: [{ vanaf: 0.0213, netlijst: kring }], tot, stap, draai: (n) => draai(n.replace(/ uic$/m, "").replace(/ ic=\S+/g, "").replace(/ v\(X[^)]*\)=\S+/g, "")) });
  const w = verschil(kaal, heel).find((x) => x.naam === "v(uit)");
  assert.ok(w.grootste > 5 * v.grootste, `zonder stromen ${w.grootste}, met ${v.grootste}`);
});

test("bronStap: vijftig stappen per periode van de snelste toon, tussen 5 en 50 µs; zonder toon 50 µs", () => {
  assert.equal(bronStap("V1 A 0 DC 9\nR1 A 0 1k\n"), MAX_STAP);
  assert.ok(Math.abs(bronStap("Vinvoer IN 0 SIN(0 0.1 1k)\n") - 20e-6) < 1e-12);
  // Het lichtnet (50 Hz) vraagt niets extra's; de snelste bron telt, ook een herhalende puls.
  assert.equal(bronStap("VNET A B DC 0 SIN(0 325 50)\n"), MAX_STAP);
  assert.ok(Math.abs(bronStap("VNET A B SIN(0 325 50)\nVin IN 0 PULSE(-1 1 0 1u 1u 249u 500u)\n") - 10e-6) < 1e-12);
  assert.equal(bronStap("Vin IN 0 SIN(0 1 20k)\n"), 5e-6);
  // Een eenmalige puls en een regel met commentaar tellen niet.
  assert.equal(bronStap("Vin IN 0 PULSE(0 5 1m 1u 1u 1m)\n* Vx A 0 SIN(0 1 10k)\n"), MAX_STAP);
});

test("metBronStap: de .tran-regel krijgt de fijnere stap, en wordt nooit grover", () => {
  assert.match(metBronStap("Vin IN 0 SIN(0 0.1 1k)\n.tran 0.005 3 0 0.00005\n.end\n"), /^\.tran 0\.005 3 0 0\.00002$/m);
  assert.match(metBronStap("Vin IN 0 SIN(0 0.1 1k)\n.tran 0.005 3 0 1u\n.end\n"), /^\.tran 0\.005 3 0 1u$/m);
  assert.match(metBronStap("V1 A 0 DC 9\n.tran 0.005 3 0 0.00005\n.end\n"), /^\.tran 0\.005 3 0 0\.00005$/m);
});

test("alsStuk: het narekenen rekent fijn genoeg voor de toon, en nooit grover dan 50 µs of het raster", () => {
  assert.match(alsStuk("Vin IN 0 SIN(0 0.1 1k)\nR1 IN 0 1k\n", { duur: 0.1, stap: 0.005 }), /^\.tran 0\.005 0\.1 0 0\.00002$/m);
  assert.match(alsStuk(net("1k"), { duur: 0.1, stap: 0.00001 }), /^\.tran 0\.00001 0\.1 0 0\.00001$/m);
});
