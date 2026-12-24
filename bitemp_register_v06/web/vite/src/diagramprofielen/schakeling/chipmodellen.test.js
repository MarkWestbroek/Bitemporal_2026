// chipmodellen.test.js — ingebouwde gedragsmodellen voor gangbare chips (profiel Schakeling 1.26.0).
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/chipmodellen.test.js
// Het gedrag zelf (welk kanaal, welke spanning) is met ngspice nagerekend; hier staat wat de
// vertaler ervan maakt.

import test from "node:test";
import assert from "node:assert/strict";

import { naarSpice } from "./spice.js";
import { chipmodelVoor, kaleNaam, pootjesBijPinnen } from "./chipmodellen.js";

/** Een klein model: onderdelen [id, soort, waarde, data, {nummer: [naam, net]}] en netten. */
function model(onderdelen, netten) {
  /** @type {Record<string, any>} */
  const E = {};
  for (const n of netten) E[n] = { id: n, naam: n, elementType: n === "GND" ? "aarde" : "net", data: {} };
  for (const [id, soort, waarde, data, aan] of onderdelen) {
    E[id] = { id, naam: id, elementType: soort, data: { waarde, ...data } };
    for (const [nummer, [naam, net]] of Object.entries(aan)) {
      const p = `${id}_p${nummer}`;
      E[p] = { id: p, naam, elementType: "pootje", data: { randVan: id, nummer } };
      if (net) E[`${p}_d`] = { id: `${p}_d`, elementType: "draad", source: p, target: net };
    }
  }
  return E;
}

const KANALEN = [0, 1, 2, 3, 4, 5, 6, 7];
const NETTEN_MUX = ["GND", "P5", "Z", "S0", "S1", "S2", "E", ...KANALEN.map((n) => `K${n}`)];
/** De pootjes van een 4051 met de namen van NXP/TI (Y, Z, S) of van de CD4051 (X, A B C). */
const pootjes4051 = (kanaal, gemeen, keuze, uit) => ({
  13: [`${kanaal}0`, "K0"], 14: [`${kanaal}1`, "K1"], 15: [`${kanaal}2`, "K2"], 12: [`${kanaal}3`, "K3"],
  1: [`${kanaal}4`, "K4"], 5: [`${kanaal}5`, "K5"], 2: [`${kanaal}6`, "K6"], 4: [`${kanaal}7`, "K7"],
  3: [gemeen, "Z"], 6: [uit, "E"], 7: ["VEE", "GND"], 8: ["VSS", "GND"],
  9: [keuze[2], "S2"], 10: [keuze[1], "S1"], 11: [keuze[0], "S0"], 16: ["VDD", "P5"],
});

test("een pootjesnaam met streepjes erboven of ~{…} wordt een kale naam", () => {
  assert.equal(kaleNaam("I̅N̅H̅"), "INH");
  assert.equal(kaleNaam("~{SYNC}"), "SYNC");
  assert.equal(kaleNaam("in+"), "IN+");
});

test("de catalogus herkent de chip op zijn typenaam of op de naam in de bibliotheek", () => {
  assert.equal(chipmodelVoor({ elementType: "ic", data: { waarde: "74HC4051" } })?.id, "mux-4051");
  assert.equal(chipmodelVoor({ elementType: "ic", data: { waarde: "U11", bibliotheek: "Custom:HC4051" } })?.id, "mux-4051");
  assert.equal(chipmodelVoor({ elementType: "ic", data: { waarde: "AD5754BREZ" } })?.soort, "bronnen");
  assert.equal(chipmodelVoor({ elementType: "ic", data: { waarde: "ADR425" } })?.naam, "VREF_5");
  // Een getal dat toevallig 4051 bevat is geen chip; een weerstand doet nooit mee.
  assert.equal(chipmodelVoor({ elementType: "ic", data: { waarde: "140512" } }), null);
  assert.equal(chipmodelVoor({ elementType: "weerstand", data: { waarde: "4051" } }), null);
  assert.equal(chipmodelVoor({ elementType: "ic", data: { waarde: "SSI2140" } }), null);
});

test("multiplexer 4051: de pootjes gaan op naam naar het model, in de volgorde van het model", () => {
  const E = model([["U11", "ic", "74HC4051", {}, pootjes4051("Y", "Z", ["S0", "S1", "S2"], "I̅N̅H̅")]], NETTEN_MUX);
  const { tekst, kaart, overgeslagen } = naarSpice(E);
  assert.deepEqual(overgeslagen, []);
  assert.match(tekst, /^XU11 K0 K1 K2 K3 K4 K5 K6 K7 Z S0 S1 S2 E 0 0 P5 MUX4051$/m);
  assert.match(tekst, /^\.subckt MUX4051 y0 y1 y2 y3 y4 y5 y6 y7 z s0 s1 s2 e vee vss vdd$/m);
  // Een gestuurde geleiding, geen SW-schakelaar: die staat in een AC-analyse niet betrouwbaar aan.
  assert.match(tekst, /^Bs0 z y0 I = V\(z,y0\)\*\(V\(c0\)\/70\+1e-9\)$/m);
  assert.doesNotMatch(tekst, /^S\d|\.model SW/m);
  assert.match(tekst, /^\.options rshunt=1e12$/m);
  assert.match(kaart[0], /multiplexer/);
});

test("multiplexer 4051: de namen van de CD4051 (X0…X7, X, A B C, INH) passen ook", () => {
  const E = model([["U1", "ic", "CD4051B", {}, pootjes4051("X", "X", ["A", "B", "C"], "INH")]], NETTEN_MUX);
  assert.match(naarSpice(E).tekst, /^XU1 K0 K1 K2 K3 K4 K5 K6 K7 Z S0 S1 S2 E 0 0 P5 MUX4051$/m);
});

test("twee dezelfde chips delen één model; een los pootje krijgt een eigen knoop", () => {
  const los = pootjes4051("Y", "Z", ["S0", "S1", "S2"], "E");
  los[4] = ["Y7", null];
  const E = model([
    ["U1", "ic", "74HC4051", {}, pootjes4051("Y", "Z", ["S0", "S1", "S2"], "E")],
    ["U2", "ic", "74HC4051", {}, los],
  ], NETTEN_MUX);
  const { tekst } = naarSpice(E);
  assert.equal(tekst.match(/^\.subckt MUX4051/gm)?.length, 1);
  assert.match(tekst, /^XU2 K0 K1 K2 K3 K4 K5 K6 NC_U2_y7 Z /m);
});

test("een model waarvan een nodig pootje ontbreekt wordt overgeslagen, met de reden", () => {
  const p = pootjes4051("Y", "Z", ["S0", "S1", "S2"], "E");
  p[3] = ["Z", null];
  const { tekst, overgeslagen } = naarSpice(model([["U1", "ic", "74HC4051", {}, p]], NETTEN_MUX));
  assert.doesNotMatch(tekst, /MUX4051/);
  assert.match(overgeslagen[0].reden, /pootje z niet gevonden of niet aangesloten/);
});

test("comparator LM311 en referentie ADR421 krijgen hun gedragsmodel", () => {
  const E = model([
    ["U36", "ic", "LM311", {}, { 1: ["EMIT", "GND"], 2: ["IN+", "PLUS"], 3: ["IN-", "MIN"], 4: ["V-", "M12"], 5: ["BAL", null], 7: ["OUT", "UIT"], 8: ["V+", "P12"] }],
    ["U33", "ic", "ADR421", {}, { 2: ["VIN", "P12"], 4: ["GND", "GND"], 8: ["VOUT", "REF"] }],
  ], ["GND", "PLUS", "MIN", "UIT", "P12", "M12", "REF"]);
  const { tekst, overgeslagen } = naarSpice(E);
  assert.deepEqual(overgeslagen, []);
  assert.match(tekst, /^XU36 PLUS MIN UIT 0 P12 M12 CMP311$/m);
  assert.match(tekst, /^XU33 P12 0 REF VREF_2V5$/m);
  assert.match(tekst, /Bref r gnd V = min\(2\.5, max\(0, V\(vin,gnd\)-0\.5\)\)/);
});

test("een DAC: elke aangesloten uitgang is een stuurbare bron (stuur, Sim.Params, anders 0 V)", () => {
  const E = model([
    ["U31", "ic", "AD5754BREZ", { sim: { params: "VOUTC=1.25" } }, {
      3: ["VOUTA", "CVA"], 4: ["VOUTB", "CVB"], 23: ["VOUTC", "CVC"], 22: ["VOUTD", null], 9: ["SDIN", "MOSI"], 7: ["S̅Y̅N̅C̅", "CS"],
    }],
  ], ["GND", "CVA", "CVB", "CVC", "MOSI", "CS"]);
  const { tekst, stuurbaar, overgeslagen } = naarSpice(E, { stuur: { "U31.VOUTA": 2.5, "U31.VOUTB": "PWL(0 0 1m 5)" } });
  assert.deepEqual(overgeslagen, []);
  assert.match(tekst, /^VU31_VOUTA CVA 0 DC 2\.5$/m);
  assert.match(tekst, /^VU31_VOUTB CVB 0 PWL\(0 0 1m 5\)$/m);
  assert.match(tekst, /^VU31_VOUTC CVC 0 DC 1\.25$/m);
  assert.doesNotMatch(tekst, /VOUTD/);
  assert.deepEqual(stuurbaar.map((s) => [s.sleutel, s.knoop]), [["U31.VOUTA", "CVA"], ["U31.VOUTB", "CVB"], ["U31.VOUTC", "CVC"]]);
});

test("een model in de definitie of Sim.*-velden gaan voor het ingebouwde model", () => {
  const E = model([["U1", "ic", "74HC4051", { sim: { device: "SUBCKT", name: "EIGEN", library: "eigen.lib", pins: "3=Z" } }, pootjes4051("Y", "Z", ["S0", "S1", "S2"], "E")]], NETTEN_MUX);
  const { tekst } = naarSpice(E);
  assert.match(tekst, /^XU1 Z EIGEN$/m);
  assert.doesNotMatch(tekst, /MUX4051/);
});

test("pootjesBijPinnen gebruikt elk pootje hooguit één keer", () => {
  const ps = [{ naam: "A" }, { naam: "X" }];
  const bij = pootjesBijPinnen([{ pin: "z", re: /^(Z|X)$/ }, { pin: "s0", re: /^(S0|A)$/ }, { pin: "dubbel", re: /^A$/ }], ps);
  assert.equal(bij.get("z"), ps[1]);
  assert.equal(bij.get("s0"), ps[0]);
  assert.equal(bij.has("dubbel"), false);
});

test("ingebouwde modellen volgen de naam van het pootje (B C E, A K), niet alleen het nummer", () => {
  // Een symbool dat in Omnium getekend is: transistor 1=B 2=C 3=E, led 1=A 2=K (KiCad nummert anders).
  const E = model([
    ["T1", "transistor", "BC547", {}, { 1: ["B", "BASIS"], 2: ["C", "COL"], 3: ["E", "GND"] }],
    ["D1", "led", "rood", {}, { 1: ["A", "PLUS"], 2: ["K", "COL"] }],
    // Zonder herkenbare namen gelden de nummers van KiCad (1=C 2=B 3=E; 1=K 2=A).
    ["T2", "transistor", "BC547", {}, { 1: ["1", "COL"], 2: ["2", "BASIS"], 3: ["3", "GND"] }],
    ["D2", "diode", "1N4148", {}, { 1: ["1", "COL"], 2: ["2", "PLUS"] }],
  ], ["GND", "BASIS", "COL", "PLUS"]);
  const { tekst } = naarSpice(E);
  assert.match(tekst, /^QT1 COL BASIS 0 QNPN$/m);
  assert.match(tekst, /^DD1 PLUS COL LED_ROOD$/m); // een led zonder kleur rekent als rood
  assert.match(tekst, /^QT2 COL BASIS 0 QNPN$/m);
  assert.match(tekst, /^DD2 PLUS COL DSTANDAARD$/m);
});

test("decadeteller 4017: herkend op typenaam, de pootjes van KiCad (CLK, CKEN, Reset, Cout) op naam (1.36.0)", () => {
  const Q = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  // De nummers van de CD4017 (KiCad 4xxx:4017).
  const nummer = { 0: 3, 1: 2, 2: 4, 3: 7, 4: 10, 5: 1, 6: 5, 7: 6, 8: 9, 9: 11 };
  const E = model([
    ["U1", "ic", "CD4017", {}, {
      14: ["CLK", "KLOK"], 13: ["CKEN", "GND"], 15: ["Reset", "RST"], 12: ["Cout", "CO"], 16: ["VDD", "P5"], 8: ["VSS", "GND"],
      ...Object.fromEntries(Q.map((n) => [nummer[n], [`Q${n}`, `S${n}`]])),
    }],
  ], ["GND", "KLOK", "RST", "CO", "P5", ...Q.map((n) => `S${n}`)]);
  const { tekst, overgeslagen } = naarSpice(E);
  assert.deepEqual(overgeslagen, []);
  assert.match(tekst, /^XU1 KLOK 0 RST S0 S1 S2 S3 S4 S5 S6 S7 S8 S9 CO P5 0 CNT4017$/m);
  assert.match(tekst, /^\.subckt CNT4017 clk cken rst q0 q1 q2 q3 q4 q5 q6 q7 q8 q9 co vdd vss$/m);
});

test("decadeteller 4017 in de live motor: telt op de opgaande flank, reset naar 0, CKEN houdt hem vast (1.36.0)", async () => {
  const { maakLive } = await import("./simulatie/live.js");
  const Q = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const net = ["teller", chipmodelVoor({ elementType: "ic", data: { waarde: "HEF4017B" } }).tekst,
    "Vdd vdd 0 DC 5",
    "Vclk clk 0 PULSE(0 5 0.5m 10u 10u 0.5m 1m)",
    "Vrst rst 0 PULSE(0 5 14.2m 10u 10u 0.6m 100)",
    "Vinh inh 0 PULSE(0 5 17.2m 10u 10u 3m 100)",
    `XU1 clk inh rst ${Q.map((n) => `q${n}`).join(" ")} co vdd 0 CNT4017`,
    ...Q.map((n) => `Rl${n} q${n} 0 10k`), "Rlco co 0 10k", ".tran 2e-5 24m", ".end", ""].join("\n");
  const live = maakLive(net, { knopen: [...Q.map((n) => `q${n}`), "co"], stap: 1 / 48000 });
  const u = live.verder(Math.ceil(0.024 * 48000));
  // Net vóór elke volgende opgaande flank (1,4 ms, 2,4 ms, …): welke uitgang is hoog.
  const stand = Array.from({ length: 23 }, (_, i) => {
    const k = Math.round((i + 1.4) * 1e-3 * 48000);
    const hoog = Q.filter((n) => u[`v(q${n})`][k] > 2.5);
    return hoog.length === 1 ? hoog[0] : -1;
  });
  // 1..9, 0 en verder; reset op 14,2 ms (de flank op 14,5 ms telt niet); CKEN hoog van 17,2 tot 20,2 ms.
  assert.deepEqual(stand, [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 0, 0, 1, 2, 2, 2, 2, 3, 4, 5]);
  const co = Array.from({ length: 10 }, (_, i) => (u["v(co)"][Math.round((i + 1.4) * 1e-3 * 48000)] > 2.5 ? 1 : 0));
  assert.deepEqual(co, [1, 1, 1, 1, 0, 0, 0, 0, 0, 1]); // hoog bij 0..4
  assert.equal(live.teller().nietGeconvergeerd, 0);
});

test("pulsen in de chipmodellen gebeuren één keer: de periode is lang (1.36.1, bevinding SIMSCH)", () => {
  for (const waarde of ["CD4017", "CD4013", "LM311", "74HC4051", "ADR421"]) {
    const tekst = chipmodelVoor({ elementType: "ic", data: { waarde } }).tekst;
    for (const m of tekst.matchAll(/PULSE\(([^)]*)\)/g)) {
      const per = Number(m[1].trim().split(/\s+/)[6]);
      assert.ok(per >= 1e6, `${waarde}: ${m[0]} herhaalt zich`);
    }
  }
});

test("decadeteller 4017 telt ook na 1 en 2 seconden door: geen tweede startreset (1.36.1)", async () => {
  const { maakLive } = await import("./simulatie/live.js");
  const Q = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const net = ["teller", chipmodelVoor({ elementType: "ic", data: { waarde: "CD4017" } }).tekst,
    "Vdd vdd 0 DC 5",
    "Vclk clk 0 PULSE(0 5 0.1 10u 10u 0.1 0.2)", // opgaand op 0,1 + 0,2·k s
    `XU1 clk 0 0 ${Q.map((n) => `q${n}`).join(" ")} co vdd 0 CNT4017`,
    ...Q.map((n) => `Rl${n} q${n} 0 10k`), ".tran 1e-3 2.4", ".end", ""].join("\n");
  const live = maakLive(net, { knopen: Q.map((n) => `q${n}`), stap: 1 / 48000 });
  const u = live.verder(Math.ceil(2.4 * 48000));
  const stand = (t) => Q.find((n) => u[`v(q${n})`][Math.round(t * 48000)] > 2.5);
  // Flanken t/m 0,9 s: 5; op 1,05 s nog steeds 5 (geen reset op 1 s); t/m 2,1 s: 11 → 1; t/m 2,3 s: 12 → 2.
  assert.deepEqual([0.95, 1.05, 2.15, 2.35].map(stand), [5, 5, 1, 2]);
});

/** De klok van de sequencer van SIMSCH: integrator van 1 µF met een LM311, periode ~0,55 s. */
const LFO = (lm311) => ["lfo", lm311,
  ".subckt OPAMP_IDEAAL inp inn out", "E1 int 0 inp inn 2e5", "R1 int out 50", ".ends OPAMP_IDEAAL",
  "Vp p 0 DC 15", "Vm m 0 DC -15",
  "XA5 0 N2 TRIK OPAMP_IDEAAL", "CC51 N2 TRIK 1u", "RP5 N1 N2 235k", "RR51 SQK N1 47k",
  "RR52 TRIK N3 10k", "RR53 N3 SQK 20k", "RR54 p SQK 4.7k",
  "XU5 N3 0 SQK m p m CMP311"].join("\n");
/**
 * Het aantal echte omslagen vóór `tot` (seconden): van onder −7 V naar boven +7 V en terug. Een
 * uitgang die rond 0 V blijft hangen (het werkpunt op de omslag) wisselt wel van teken, maar slaat
 * niet om.
 */
const wisselingen = (tijd, v, tot) => {
  let n = 0;
  let kant = 0;
  for (let k = 0; k < v.length && tijd[k] < tot; k++) {
    const nu = v[k] > 7 ? 1 : v[k] < -7 ? -1 : kant;
    if (kant && nu !== kant) n++;
    kant = nu;
  }
  return n;
};

test("ngspice: een trage oscillator met LM311 en integrator loopt meteen aan, al ligt het werkpunt op de omslag (1.36.1)", async () => {
  // Het werkpunt van zo'n oscillator ligt precies op de omslag; met alleen een klein duwtje (1.35.2)
  // bleef ngspice er seconden staan. De comparator staat nu de eerste 20 µs uit.
  const { Simulation } = await import("eecircuit-engine");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(`${LFO(chipmodelVoor({ elementType: "ic", data: { waarde: "LM311" } }).tekst)}\n.tran 1e-4 0.9 0 2e-5\n.end\n`);
  const r = await sim.runSim();
  const tijd = r.data.find((d) => d.name === "time").values;
  const sqk = r.data.find((d) => d.name.toLowerCase() === "v(sqk)").values;
  assert.ok(wisselingen(tijd, sqk, 0.9) >= 3, `${wisselingen(tijd, sqk, 0.9)} flanken in 0,9 s`);
});

test("live: dezelfde trage oscillator loopt aan (1.36.1)", async () => {
  const { maakLive } = await import("./simulatie/live.js");
  // De klok van de sequencer van SIMSCH: integrator van 1 µF, periode ~0,55 s.
  const net = `${LFO(chipmodelVoor({ elementType: "ic", data: { waarde: "LM311" } }).tekst)}\n.tran 1e-3 0.9\n.end\n`;
  const live = maakLive(net, { knopen: ["SQK"], stap: 1 / 48000 });
  const sqk = live.verder(Math.round(0.9 * 48000))["v(sqk)"];
  const n = wisselingen(sqk.map((_, k) => k / 48000), sqk, 0.9);
  assert.ok(n >= 3, `${n} flanken in 0,9 s`);
});

test("flipflop 4013: herkend op typenaam; beide helften heten in KiCad hetzelfde, dus de pootjes gaan op nummer (1.37.0)", () => {
  // KiCad 4xxx:4013: D, C, R, S, Q en ~{Q} in beide helften.
  const E = model([
    ["U1", "ic", "CD4013BE", {}, {
      1: ["Q", "Q1"], 2: ["~{Q}", "QN1"], 3: ["C", "KLOK"], 4: ["R", "GND"], 5: ["D", "D1"], 6: ["S", "GND"],
      13: ["Q", "Q2"], 12: ["~{Q}", "QN2"], 11: ["C", "KLOK"], 10: ["R", "GND"], 9: ["D", "QN2"], 8: ["S", "SET"],
      14: ["VDD", "P5"], 7: ["VSS", "GND"],
    }],
  ], ["GND", "KLOK", "D1", "Q1", "QN1", "Q2", "QN2", "SET", "P5"]);
  const { tekst, overgeslagen } = naarSpice(E);
  assert.deepEqual(overgeslagen, []);
  assert.match(tekst, /^XU1 KLOK D1 0 0 Q1 QN1 KLOK QN2 0 SET Q2 QN2 P5 0 CD4013$/m);
  assert.match(tekst, /^\.subckt CD4013 clk1 d1 r1 s1 q1 qn1 clk2 d2 r2 s2 q2 qn2 vdd vss$/m);
  assert.match(tekst, /^\.subckt DFF4013H clk d r s q qn vdd vss$/m);
  assert.equal(tekst.match(/^\.subckt DFF4013H/gm).length, 1);
});

test("flipflop 4013 in ngspice en in de live motor: D op de flank, set en reset meteen, beide hoog = Q en Q̄ hoog (1.37.0)", async () => {
  const { maakLive } = await import("./simulatie/live.js");
  const { Simulation } = await import("eecircuit-engine");
  const net = ["ff", chipmodelVoor({ elementType: "ic", data: { waarde: "CD4013" } }).tekst, "Vdd vdd 0 DC 5",
    "Vclk clk 0 PULSE(0 5 0.5m 10u 10u 0.5m 1m)", // opgaand op 0,5 + k ms
    "Vd d 0 PWL(0 0 2.2m 0 2.21m 5 5.2m 5 5.21m 0)", // hoog van 2,2 tot 5,2 ms
    "Vs s 0 PWL(0 0 7.2m 0 7.21m 5 7.8m 5 7.81m 0 10.2m 0 10.21m 5 10.5m 5 10.51m 0)", // set; op 10,2 ms samen met reset
    "Vr r 0 PWL(0 0 9.2m 0 9.21m 5 10.8m 5 10.81m 0)", // reset 9,2–10,8 ms (de flank op 10,5 telt niet)
    // Helft 2 deelt door twee: D aan Q̄.
    "XU1 clk d r s q1 qn1 clk q2b 0 0 q2 q2b vdd 0 CD4013",
    "Rl1 q1 0 10k", "Rl2 qn1 0 10k", "Rl3 q2 0 10k", "Rl4 q2b 0 10k", ".tran 2e-5 14m", ".end", ""].join("\n");
  const meet = [1.4, 2.4, 3.4, 5.4, 6.4, 7.0, 7.5, 8.4, 9.5, 10.4, 11.4, 12.4, 13.4];
  // Op 10,4 ms staan set en reset allebei hoog: Q en Q̄ zijn dan allebei hoog.
  const verwacht = { q1: "0011001101000", qn1: "1100110011111", q2: "1011011010101" };
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net);
  const r = await sim.runSim();
  const tijd = r.data.find((d) => d.name === "time").values;
  const ng = (n) => { const v = r.data.find((d) => d.name.toLowerCase() === `v(${n})`).values; return meet.map((ms) => (v[tijd.findIndex((x) => x >= ms * 1e-3)] > 2.5 ? 1 : 0)).join(""); };
  const live = maakLive(net, { knopen: Object.keys(verwacht), stap: 1 / 48000 });
  const u = live.verder(Math.ceil(0.014 * 48000));
  const lv = (n) => meet.map((ms) => (u[`v(${n})`][Math.round(ms * 1e-3 * 48000)] > 2.5 ? 1 : 0)).join("");
  for (const n of Object.keys(verwacht)) {
    assert.equal(ng(n), verwacht[n], `ngspice ${n}`);
    assert.equal(lv(n), verwacht[n], `live ${n}`);
  }
  assert.equal(live.teller().nietGeconvergeerd, 0);
});

// ── 1.43.0: onderdelen uit de bibliotheek (pootjes hier zelf geschreven) ─────────────────────

const chip = (waarde, elementType = "ic") => chipmodelVoor({ elementType, data: { waarde } });
/** Een onderdeel met elk pootje op een eigen net (K<nummer>), of op het net dat `op` noemt. */
const los = (soort, waarde, pootjes, op = {}) => {
  const aan = Object.fromEntries(Object.entries(pootjes).map(([nr, naam]) => [nr, [naam, op[nr] || `K${nr}`]]));
  return naarSpice(model([["U1", soort, waarde, {}, aan]], [...new Set(Object.values(aan).map(([, n]) => n))]));
};
const xRegel = (uit) => uit.tekst.split("\n").find((r) => r.startsWith("XU1"));

test("de catalogus kent de onderdelen van 1.43.0, en geen naam die er alleen op lijkt", () => {
  const naam = (w) => chip(w)?.naam;
  assert.equal(naam("NE555P"), "TIMER555");
  assert.equal(naam("TLC555"), "TIMER555C");
  assert.equal(naam("L7805CV"), "REG_P5_2");
  assert.equal(naam("L78L05_TO92"), "REG_P5_1V7");
  assert.equal(naam("LM7912"), "REG_M12_2");
  assert.equal(naam("AMS1117-3.3"), "REG_P3V3_1V1");
  assert.equal(naam("AMS1117-33"), "REG_P3V3_1V1");
  assert.equal(naam("MCP1700-3302E_SOT23"), "REG_P3V3_0V2");
  assert.equal(naam("SSM2164"), "VCA2164");
  assert.equal(naam("Q_PMOS_GSD"), "PMOSSTD");
  for (const w of ["AD7805", "ADS7806", "AD7912", "AMS1117-ADJ", "5550", "DIODEBRUG", "78051"]) assert.equal(chip(w), null, w);
});

test("4051: KiCad noemt het gemeenschappelijke pootje A, de CD4051 noemt zo een keuzelijn", () => {
  const namen = (gemeen, keuze, y) => ({ 13: `${y}0`, 14: `${y}1`, 15: `${y}2`, 12: `${y}3`, 1: `${y}4`, 5: `${y}5`, 2: `${y}6`, 4: `${y}7`, 3: gemeen, 6: "~{E}", 7: "VEE", 8: "VSS", 9: keuze[2], 10: keuze[1], 11: keuze[0], 16: "VDD" });
  const goed = "XU1 K13 K14 K15 K12 K1 K5 K2 K4 K3 K11 K10 K9 K6 K7 K8 K16 MUX4051";
  assert.equal(xRegel(los("ic", "74HC4051", namen("A", ["S0", "S1", "S2"], "A"))), goed);
  assert.equal(xRegel(los("ic", "CD4051B", namen("X", ["A", "B", "C"], "X"))), goed);
  assert.equal(xRegel(los("ic", "CD4051B", namen("COM OUT/IN", ["A", "B", "C"], "CH"))), goed);
  // Een onbekende naam voor het gemeenschappelijke pootje: melden, niet de keuzelijn nemen.
  const uit = los("ic", "CD4051B", namen("GEMEEN", ["A", "B", "C"], "CH"));
  assert.equal(xRegel(uit), undefined);
  assert.match(uit.overgeslagen[0].reden, /pootje z niet gevonden/);
});

test("LM311 en een viervoudige opamp waarvan de uitgang naar zijn nummer heet", () => {
  assert.equal(xRegel(los("ic", "LM311", { 1: "GND", 2: "+", 3: "-", 4: "V-", 5: "BAL", 6: "STRB", 7: "7", 8: "V+" })), "XU1 K2 K3 K7 K1 K8 K4 CMP311");
  // Twee delen van één behuizing: 1 en 7 zijn uitgangen, geen opamp-nummers.
  const E = model([
    ["U1A", "opamp", "TL074", { behuizing: "U1", eenheid: 1 }, { 1: ["1", "UA"], 2: ["-", "UA"], 3: ["+", "IN"] }],
    ["U1B", "opamp", "TL074", { behuizing: "U1", eenheid: 2 }, { 5: ["+", "UA"], 6: ["-", "UB"], 7: ["7", "UB"] }],
  ], ["UA", "UB", "IN"]);
  E.U1 = { id: "U1", naam: "U1", elementType: "opamp", data: { waarde: "TL074" } };
  const { tekst, overgeslagen } = naarSpice(E);
  assert.deepEqual(overgeslagen, []);
  assert.match(tekst, /^XU1A IN UA UA OPAMP_IDEAAL$/m);
  assert.match(tekst, /^XU1B UA UB UB OPAMP_IDEAAL$/m);
});

test("zonder model geen stille NPN of losse diode: overslaan met de reden", () => {
  const reden = (...a) => { const u = los(...a); assert.equal(u.kaart.length, 0, a[1]); return u.overgeslagen[0].reden; };
  assert.match(reden("transistor", "BSS84", { 1: "G", 2: "S", 3: "D" }), /deze FET/);
  assert.match(reden("transistor", "ULN2003A", Object.fromEntries(Array.from({ length: 18 }, (_, i) => [i + 1, `P${i + 1}`]))), /18 pootjes/);
  assert.match(reden("diode", "DF10", { 1: "+", 2: "-", 3: "~", 4: "~" }), /4 pootjes/);
  assert.match(reden("diode", "BAV70", { 1: "A", 2: "A", 3: "K" }), /3 pootjes/);
  // Een extra pootje op hetzelfde net (koelvlak) blijft een gewone diode.
  assert.equal(los("diode", "B340", { 1: "K", 2: "A", 3: "K" }, { 3: "K1" }).overgeslagen.length, 0);
  // Een gewone transistor blijft wat hij was.
  assert.match(los("transistor", "2N3904", { 1: "E", 2: "B", 3: "C" }).tekst, /^QU1 K3 K2 K1 QNPN$/m);
});

test("elke modeltekst van 1.43.0 is ASCII (de ngspice-worker loopt anders vast)", () => {
  for (const w of ["NE555", "TLC555", "7805", "7905", "AMS1117-3.3", "MCP1700-3302E", "SSI2164", "2N7002", "NMOS", "PFET", "BAT54S", "DIODE", "TVS"]) assert.match(chip(w).tekst, /^[\x20-\x7e\n]*$/, w);
});

/** Dezelfde netlijst in ngspice en in de live motor: per motor de tijd en de knopen. */
async function beideMotoren(regels, knopen, duur) {
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const net = ["proef", ...regels, `.tran 2e-6 ${duur} 0 2e-6`, ".end", ""].join("\n");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net);
  const r = await sim.runSim();
  const ng = { t: r.data.find((d) => d.name === "time").values };
  for (const k of knopen) ng[k] = r.data.find((d) => d.name.toLowerCase() === `v(${k})`).values;
  const kern = maakLive(net, { knopen, stap: 1 / 48000 });
  const n = Math.round(duur * 48000), u = kern.verder(n);
  const live = { t: Array.from({ length: n }, (_, i) => (i + 1) / 48000) };
  for (const k of knopen) live[k] = u[`v(${k})`];
  assert.equal(kern.teller().nietGeconvergeerd, 0);
  return [["ngspice", ng], ["live", live]];
}
const op = (u, k, t) => u[k][u.t.findIndex((x) => x >= t)];
const omslagen = (u, k, drempel, omhoog) => u.t.filter((_, i) => i && (omhoog ? u[k][i - 1] < drempel && u[k][i] >= drempel : u[k][i - 1] >= drempel && u[k][i] < drempel));
const bijna = (a, b, marge, wat) => assert.ok(Math.abs(a - b) <= marge, `${wat}: ${a}, verwacht ${b} ± ${marge}`);

test("555 in beide motoren: de toon van de formule, en een eenmalige puls van 1,1·R·C", async () => {
  const f0 = 1.44 / ((10e3 + 2 * 68e3) * 10e-9); // 986 Hz
  for (const [m, u] of await beideMotoren([chip("NE555").tekst, "V1 v 0 DC 9", "Ra v d 10k", "Rb d c 68k", "C1 c 0 10n", "C2 cv 0 10n", "X1 0 c o v cv c d v TIMER555", "Rl o 0 1k"], ["o"], 0.015)) {
    const t = omslagen(u, "o", 4, true).filter((x) => x > 0.002);
    bijna((t.length - 1) / (t.at(-1) - t[0]), f0, 0.01 * f0, `${m} toon`);
  }
  for (const [m, u] of await beideMotoren([chip("NE555").tekst, "V1 v 0 DC 9", "R1 v c 100k", "C1 c 0 10n", "Vt tr 0 PWL(0 9 1m 9 1.001m 0 1.1m 0 1.101m 9)", "X1 0 tr o v cv c c v TIMER555", "Rl o 0 10k"], ["o"], 0.004)) {
    const op1 = omslagen(u, "o", 4, true), neer = omslagen(u, "o", 4, false);
    assert.equal(op1.length, 1, `${m}: één puls`);
    bijna((neer[0] - op1[0]) * 1e3, 1.1, 0.03, `${m} puls (ms)`);
  }
});

test("SSI2164 in beide motoren: -33 mV/dB, hooguit +20 dB, en met een opamp in tegenfase", async () => {
  // Kanaal 1 met 0 V, kanaal 2 met +0,66 V (-20 dB), kanaal 3 met -2 V (begrensd op +20 dB).
  const uit = (n) => [`E${n} o${n} 0 0 s${n} 2e5`, `R${n} s${n} o${n} 20k`, `Ri${n} a i${n} 20k`];
  for (const [m, u] of await beideMotoren([chip("SSI2164").tekst, "Vi a 0 DC 0.5", "Vb c2 0 DC 0.66", "Vc c3 0 DC -2", ...[1, 2, 3].flatMap(uit), "X1 i1 0 s1 i2 c2 s2 i3 c3 s3 0 0 0 0 p m VCA2164", "Vp p 0 DC 12", "Vm m 0 DC -12"], ["o1", "o2", "o3"], 0.001)) {
    bijna(op(u, "o1", 0.0009), -0.5, 0.002, `${m} 0 dB`);
    bijna(op(u, "o2", 0.0009), -0.05, 0.0005, `${m} -20 dB`);
    bijna(op(u, "o3", 0.0009), -5, 0.02, `${m} +20 dB`);
  }
});

test("regelaar, MOSFET en BAT54S in beide motoren", async () => {
  const regels = [
    chip("7805").tekst, chip("L7906").tekst, chip("2N7002").tekst, chip("PFET").tekst, chip("BAT54S").tekst,
    "Va a 0 DC 12", "X1 a 0 r1 REG_P5_2", "Rl1 r1 0 100",
    "Vb b 0 DC 6", "X2 b 0 r2 REG_P5_2", "Rl2 r2 0 100", // te weinig verschil: 6 - 2 = 4 V
    "Vc c 0 DC -12", "X3 c 0 r3 REG_M6_2", "Rl3 r3 0 100",
    "Vv v 0 DC 5", "Vg g 0 PWL(0 0 1m 0 1.1m 5)", "Rn v n 1k", "X4 n g 0 FET2N7002", "Rp p 0 1k", "X5 p g v PMOSSTD",
    "Vi i 0 PWL(0 -10 1m -10 1.1m 10)", "Ri i m 10k", "V3 k 0 DC 3.3", "X6 0 k m BAT54S",
  ];
  for (const [m, u] of await beideMotoren(regels, ["r1", "r2", "r3", "n", "p", "m"], 0.002)) {
    const voor = (k) => op(u, k, 0.0009), na = (k) => op(u, k, 0.0019);
    bijna(na("r1"), 5, 0.01, `${m} 7805`);
    bijna(na("r2"), 4, 0.01, `${m} 7805 op 6 V`);
    bijna(na("r3"), -6, 0.01, `${m} 7906`);
    bijna(voor("n"), 5, 0.01, `${m} NMOS dicht`);
    bijna(na("n"), 0, 0.05, `${m} NMOS open`);
    bijna(voor("p"), 5, 0.05, `${m} PMOS open`);
    bijna(na("p"), 0, 0.01, `${m} PMOS dicht`);
    bijna(voor("m"), -0.32, 0.03, `${m} BAT54S onder`);
    bijna(na("m"), 3.3 + 0.31, 0.03, `${m} BAT54S boven`);
  }
});

test("74HC14 zoals KiCad hem tekent: zes poorten en de voeding als losse delen van één behuizing (1.44.0)", () => {
  const deel = (n, a, y) => [`U1${"ABCDEF"[n - 1]}`, "ic", "", { behuizing: "U1", eenheid: n }, { [a]: [String(a), `N${a}`], [y]: [String(y), `N${y}`] }];
  const E = model([deel(1, 1, 2), deel(3, 5, 6), ["U1G", "ic", "", { behuizing: "U1", eenheid: 7 }, { 7: ["GND", "GND"], 14: ["VCC", "P5"] }]], ["N1", "N2", "N5", "N6", "GND", "P5"]);
  E.U1 = { id: "U1", naam: "U1", elementType: "ic", data: { waarde: "74HC14" } };
  const { tekst, overgeslagen } = naarSpice(E);
  assert.deepEqual(overgeslagen, []);
  assert.match(tekst, /^XU1A N1 N2 NC_U1A_a2 NC_U1A_y2 N5 N6 NC_U1A_a4 .* P5 0 HC14$/m);
});
