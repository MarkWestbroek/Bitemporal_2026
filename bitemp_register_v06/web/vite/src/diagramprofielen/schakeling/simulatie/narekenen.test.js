// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { alsStuk, rekenNa, verschil, verschuifBronnen } from "./narekenen.js";
import { maakLive } from "./live.js";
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
  assert.match(t, /^\.tran 0\.005 0\.25 0 0\.005\n\.end\n$/m);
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
