// digitaleChips.test.js — het gedrag van een digitale chip als toestandsdiagram (Schakeling 1.37.0).
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/digitaleChips.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { naarSpice } from "./spice.js";
import { chipmodelVoor } from "./chipmodellen.js";
import { digitaleChips, subcircuitsIn } from "./digitaleChips.js";
import { zetDefinitieBron } from "./bibliotheek/definitie.js";
import { teller4017, flipflop4013 } from "./voorbeelden/toestandsdiagrammen.js";
import { leidAf, maakKern } from "./simulatie/toestandsmodel/index.js";

const FS = 48000;
const Q10 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Een schakeling met één chip U1 (pootjes {nummer: [naam, net]}) en een definitie met diagram. */
function schakeling(waarde, aan, defData = {}, onderdeelData = {}) {
  /** @type {Record<string, any>} */
  const E = {};
  for (const n of new Set(Object.values(aan).map(([, net]) => net))) E[n] = { id: n, naam: n, elementType: n === "GND" ? "aarde" : "net", data: {} };
  E.def = { id: "def", naam: waarde, elementType: "onderdeeldefinitie", data: { ...defData }, compartimenten: [] };
  E.U1 = { id: "U1", naam: "U1", elementType: "ic", data: { waarde, definitie: "def", ...onderdeelData } };
  for (const [nummer, [naam, net]] of Object.entries(aan)) {
    const p = `U1_p${nummer}`;
    E[p] = { id: p, naam, elementType: "pootje", data: { randVan: "U1", nummer } };
    E[`${p}_d`] = { id: `${p}_d`, elementType: "draad", source: p, target: net };
  }
  return E;
}
const PIN4017 = {
  14: ["CLK", "KLOK"], 13: ["CKEN", "GND"], 15: ["Reset", "RST"], 12: ["Cout", "CO"], 16: ["VDD", "P5"], 8: ["VSS", "GND"],
  ...Object.fromEntries(Q10.map((n) => [{ 0: 3, 1: 2, 2: 4, 3: 7, 4: 10, 5: 1, 6: 5, 7: 6, 8: 9, 9: 11 }[n], [`Q${n}`, `S${n}`]])),
};
const ref4017 = { profielId: "statemachine05", diagramId: "gedrag-4017" };
const modelVan = (ref) => ({ "gedrag-4017": teller4017(), "gedrag-4013": flipflop4013() })[ref.diagramId] || null;

test("subcircuitsIn leest naam en poorten van elke .subckt", () => {
  const m = subcircuitsIn(chipmodelVoor({ elementType: "ic", data: { waarde: "CD4013" } }).tekst);
  assert.deepEqual([...m.keys()], ["DFF4013H", "CD4013"]);
  assert.deepEqual(m.get("DFF4013H"), ["clk", "d", "r", "s", "q", "qn", "vdd", "vss"]);
});

test("4017: de definitie wijst naar een toestandsdiagram; de chip krijgt zijn pinnen uit wat het diagram leest en zet", () => {
  const E = schakeling("CD4017", PIN4017, { toestandsdiagram: ref4017, schmitt: "CLK" });
  const { tekst } = naarSpice(E);
  const { chips, meldingen } = digitaleChips(E, tekst, modelVan);
  assert.deepEqual(meldingen, []);
  assert.deepEqual(Object.keys(chips), ["CNT4017"]);
  const c = chips.CNT4017;
  assert.deepEqual(c.lees.sort(), ["cken", "clk", "rst"]);
  assert.deepEqual(c.uit.sort(), ["co", ...Q10.map((n) => `q${n}`)].sort());
  assert.deepEqual(c.schmitt, ["clk"]);
  assert.match(c.soort, /toestandsdiagram/);
});

test("zonder diagram, met een onderdeel dat niet meedraait of zonder model: geen chip, en zonder diagram ook geen melding", () => {
  const E = schakeling("CD4017", PIN4017);
  assert.deepEqual(digitaleChips(E, naarSpice(E).tekst, modelVan), { chips: {}, meldingen: [], bronnen: {} });
  const met = schakeling("CD4017", PIN4017, { toestandsdiagram: ref4017 });
  // Een andere netlijst (een ander schema): U1 draait niet mee.
  assert.deepEqual(digitaleChips(met, "ander\nR1 a 0 1k\n.end\n", modelVan), { chips: {}, meldingen: [], bronnen: {} });
});

test("wat niet lukt wordt een melding met onderdeel en reden, nooit een fout", () => {
  const met = (defData, mv = modelVan) => { const E = schakeling("CD4017", PIN4017, defData); return digitaleChips(E, naarSpice(E).tekst, mv); };
  // Niet gevonden of nog niet geladen.
  let r = met({ toestandsdiagram: ref4017 }, () => null);
  assert.deepEqual(r.chips, {});
  assert.deepEqual(r.meldingen.map((m) => [m.subckt, m.onderdeel]), [["CNT4017", "U1"]]);
  assert.match(r.meldingen[0].reden, /niet gevonden/);
  // Een diagram dat iets leest wat geen poort is en nergens gezet wordt.
  const fout = teller4017();
  const t = Object.values(fout.elements).find((x) => x.elementType === "transitie" && x.data.trigger === "when(clk && !cken)");
  t.data.guard = "!rst && klaar";
  r = met({ toestandsdiagram: ref4017 }, () => fout);
  assert.deepEqual(r.chips, {});
  assert.match(r.meldingen[0].reden, /klaar is geen poort/);
  // Een schmitt-trigger op een pin die de chip niet leest (keurChip).
  r = met({ toestandsdiagram: ref4017, schmitt: "q3" });
  assert.deepEqual(r.chips, {});
  assert.match(r.meldingen[0].reden, /schmitt-trigger op q3/);
  // Een diagram dat er niet is in het model (leesToestandsmachine).
  r = met({ toestandsdiagram: { profielId: "statemachine05", diagramId: "weg" } }, () => teller4017());
  assert.match(r.meldingen[0].reden, /niet te lezen/);
});

test("twee definities met een ander diagram op hetzelfde subcircuit: geen chip, wel een melding", () => {
  const E = schakeling("CD4017", PIN4017, { toestandsdiagram: ref4017 });
  // Een tweede 4017 (U2) met een eigen definitie die naar een ander diagram wijst.
  for (const [id, x] of Object.entries(E)) if (id.startsWith("U1")) E[id.replace("U1", "U2")] = JSON.parse(JSON.stringify(x).replaceAll("U1", "U2"));
  E.def2 = { id: "def2", naam: "CD4017 (anders)", elementType: "onderdeeldefinitie", data: { toestandsdiagram: { profielId: "statemachine05", diagramId: "ander" } }, compartimenten: [] };
  E.U2.data.definitie = "def2";
  // Hetzelfde diagram onder een ander id: ook dat telt als een ander diagram.
  const ander = teller4017();
  ander.diagrams = { ander: { ...ander.diagrams["gedrag-4017"], id: "ander" } };
  const { chips, meldingen } = digitaleChips(E, naarSpice(E).tekst, (ref) => (ref.diagramId === "ander" ? ander : modelVan(ref)));
  assert.deepEqual(chips, {});
  assert.equal(meldingen.length, 1);
  assert.match(meldingen[0].reden, /ander toestandsdiagram/);
});

test("een definitie uit een gebruikt project: het diagram zonder project staat in datzelfde project", () => {
  const E = schakeling("CD4017", PIN4017, { toestandsdiagram: ref4017 });
  const def = E.def;
  delete E.def;
  E.U1.data.definitie = { projectId: "bieb", profielId: "schakeling05", elementId: "def" };
  zetDefinitieBron((ref) => (ref.projectId === "bieb" && ref.elementId === "def" ? def : null));
  try {
    const gevraagd = [];
    const { chips } = digitaleChips(E, naarSpice(E).tekst, (ref) => { gevraagd.push(ref); return modelVan(ref); });
    assert.deepEqual(gevraagd, [{ projectId: "bieb", profielId: "statemachine05", diagramId: "gedrag-4017" }]);
    assert.ok(chips.CNT4017);
  } finally {
    zetDefinitieBron(null);
  }
});

/** Een proefbank voor de 4017: klok, reset en CKEN (zoals chipmodellen.test.js). */
const bank4017 = (model) => ["teller", model, "Vdd vdd 0 DC 5",
  "Vclk clk 0 PULSE(0 5 0.5m 10u 10u 0.5m 1m)",
  "Vrst rst 0 PULSE(0 5 14.2m 10u 10u 0.6m 100)",
  "Vinh inh 0 PULSE(0 5 17.2m 10u 10u 3m 100)",
  `XU1 clk inh rst ${Q10.map((n) => `q${n}`).join(" ")} co vdd 0 CNT4017`,
  ...Q10.map((n) => `Rl${n} q${n} 0 10k`), "Rlco co 0 10k", ".tran 2e-5 24m", ".end", ""].join("\n");

/** Rekent een netlijst in de live kern; geeft per knoop de waarden. */
function live(net, knopen, chips, sec) {
  const kern = maakKern(leidAf(net, { fs: FS, uitgangen: knopen, chips }));
  kern.werkpunt();
  const N = Math.round(sec * FS), y = knopen.map(() => new Float64Array(N));
  kern.blok(N, y);
  return Object.fromEntries(knopen.map((k, j) => [k, y[j]]));
}

/** Rekent een netlijst in ngspice (het gedragsmodel). */
async function ngspice(net, knopen) {
  const { Simulation } = await import("eecircuit-engine");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net);
  const r = await sim.runSim();
  const tijd = r.data.find((d) => d.name === "time").values;
  return { tijd, ...Object.fromEntries(knopen.map((k) => [k, r.data.find((d) => d.name.toLowerCase() === `v(${k})`).values])) };
}

test("toets 4017: het diagram in de live motor geeft dezelfde uitgangen als het gedragsmodel in ngspice", async () => {
  const E = schakeling("CD4017", PIN4017, { toestandsdiagram: ref4017, schmitt: "clk" });
  const { chips } = digitaleChips(E, naarSpice(E).tekst, modelVan);
  const net = bank4017(chipmodelVoor({ elementType: "ic", data: { waarde: "CD4017" } }).tekst);
  const knopen = [...Q10.map((n) => `q${n}`), "co"];
  const lv = live(net, knopen, chips, 0.024);
  const ng = await ngspice(net, knopen);
  // Net vóór elke volgende opgaande flank: per meetpunt de hoge uitgangen.
  const meet = Array.from({ length: 23 }, (_, i) => (i + 1.4) * 1e-3);
  for (const k of knopen) {
    const a = meet.map((t) => (lv[k][Math.round(t * FS)] > 2.5 ? 1 : 0)).join("");
    const b = meet.map((t) => (ng[k][ng.tijd.findIndex((x) => x >= t)] > 2.5 ? 1 : 0)).join("");
    assert.equal(a, b, k);
  }
});

const PIN4013 = {
  1: ["Q", "Q1"], 2: ["~{Q}", "QN1"], 3: ["C", "KLOK"], 4: ["R", "R1"], 5: ["D", "D1"], 6: ["S", "S1"],
  13: ["Q", "Q2"], 12: ["~{Q}", "QN2"], 11: ["C", "KLOK"], 10: ["R", "GND"], 9: ["D", "QN2"], 8: ["S", "GND"],
  14: ["VDD", "P5"], 7: ["VSS", "GND"],
};

test("4013: één diagram voor een helft; het hoort bij het subcircuit DFF4013H, niet bij CD4013", () => {
  const E = schakeling("CD4013", PIN4013, { toestandsdiagram: { profielId: "statemachine05", diagramId: "gedrag-4013" } });
  const { chips, meldingen } = digitaleChips(E, naarSpice(E).tekst, modelVan);
  assert.deepEqual(meldingen, []);
  assert.deepEqual(Object.keys(chips), ["DFF4013H"]);
  assert.deepEqual(chips.DFF4013H.lees.sort(), ["clk", "d", "r", "s"]);
  assert.deepEqual(chips.DFF4013H.uit.sort(), ["q", "qn"]);
});

test("toets 4013: het diagram in de live motor geeft dezelfde uitgangen als het gedragsmodel in ngspice", async () => {
  const E = schakeling("CD4013", PIN4013, { toestandsdiagram: { profielId: "statemachine05", diagramId: "gedrag-4013" } });
  const { chips } = digitaleChips(E, naarSpice(E).tekst, modelVan);
  const net = ["ff", chipmodelVoor({ elementType: "ic", data: { waarde: "CD4013" } }).tekst, "Vdd vdd 0 DC 5",
    "Vclk clk 0 PULSE(0 5 0.5m 10u 10u 0.5m 1m)",
    "Vd d 0 PWL(0 0 2.2m 0 2.21m 5 5.2m 5 5.21m 0)",
    "Vs s 0 PWL(0 0 7.2m 0 7.21m 5 7.8m 5 7.81m 0 10.2m 0 10.21m 5 10.5m 5 10.51m 0)",
    "Vr r 0 PWL(0 0 9.2m 0 9.21m 5 10.8m 5 10.81m 0)",
    "XU1 clk d r s q1 qn1 clk q2b 0 0 q2 q2b vdd 0 CD4013",
    "Rl1 q1 0 10k", "Rl2 qn1 0 10k", "Rl3 q2 0 10k", "Rl4 q2b 0 10k", ".tran 2e-5 14m", ".end", ""].join("\n");
  const knopen = ["q1", "qn1", "q2", "q2b"];
  const lv = live(net, knopen, chips, 0.014);
  const ng = await ngspice(net, knopen);
  const meet = [1.4, 2.4, 3.4, 5.4, 6.4, 7.0, 7.5, 8.4, 9.5, 10.4, 11.4, 12.4, 13.4].map((ms) => ms * 1e-3);
  for (const k of knopen) {
    const a = meet.map((t) => (lv[k][Math.round(t * FS)] > 2.5 ? 1 : 0)).join("");
    const b = meet.map((t) => (ng[k][ng.tijd.findIndex((x) => x >= t)] > 2.5 ? 1 : 0)).join("");
    assert.equal(a, b, k);
  }
  // En het is echt het diagram dat rekent: twee digitale chips (de helften), zonder diagram geen.
  assert.deepEqual(leidAf(net, { fs: FS, uitgangen: knopen, chips }).digitaal.map((d) => d.naam), ["X1.XU1", "X2.XU1"]);
  assert.equal(leidAf(net, { fs: FS, uitgangen: knopen }).digitaal.length, 0);
});

test("voorbeeld Deler met een 4013: de 4013 rekent uit zijn diagram in de basisbibliotheek en deelt door 2 en 4", async () => {
  const { VOORBEELDEN, BASISBIBLIOTHEEK } = await import("./voorbeelden/schakelingen.js");
  const { simulatieNetlijst } = await import("./simulatie/transient.js");
  const v = VOORBEELDEN.find((x) => x.id === "deler-4013");
  const n = simulatieNetlijst(v.elements, { duur: 2.5 });
  assert.deepEqual(n.overgeslagen, []);
  const gevraagd = [];
  const { chips, meldingen } = digitaleChips(v.elements, n.tekst, (ref) => { gevraagd.push(ref); return ref.diagramId === "gedrag-4013" ? flipflop4013() : null; });
  assert.deepEqual(meldingen, []);
  assert.deepEqual(gevraagd, [{ projectId: BASISBIBLIOTHEEK, profielId: "statemachine05", diagramId: "gedrag-4013" }]);
  const y = live(n.tekst, ["CLK", "Q1", "Q2"], chips, 2.5);
  /** Opgaande flanken (met hysterese tussen 5 en 10 V). */
  const flanken = (a) => { let k = 0, hoog = a[0] > 7.5; for (const x of a) { if (!hoog && x > 10) { k++; hoog = true; } else if (hoog && x < 5) hoog = false; } return k; };
  const [c, q1, q2] = [flanken(y.CLK), flanken(y.Q1), flanken(y.Q2)];
  assert.ok(c >= 4, `klok: ${c} flanken`);
  assert.equal(q1, Math.ceil(c / 2));
  assert.equal(q2, Math.ceil(q1 / 2));
});
