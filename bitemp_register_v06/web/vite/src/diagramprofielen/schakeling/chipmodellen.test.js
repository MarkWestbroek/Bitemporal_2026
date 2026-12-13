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
