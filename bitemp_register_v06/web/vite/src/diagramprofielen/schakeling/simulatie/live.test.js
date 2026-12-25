// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { maakLive, liveOpzet } from "./live.js";
import { metInvoer, invoerRegel, PROCESSOR } from "./liveGeluid.js";
import { schrijfKern, maakKern, leidAf } from "./toestandsmodel/index.js";
import { Menger } from "./toestandsmodel/menger.js";
import { simulatieNetlijst } from "./transient.js";
import { VOORBEELDEN } from "../voorbeelden/schakelingen.js";

/** De netlijst van een voorbeeld, met wat het scherm ervan wil zien. */
function van(id, stand) {
  const v = VOORBEELDEN.find((x) => x.id === id);
  const n = simulatieNetlijst(v.elements, { titel: v.naam, duur: 3, stand });
  const knopen = [...new Set([...Object.values(n.knoopVan), ...n.voedingen.map((x) => x.knoop)])];
  return { n, knopen, stromen: n.zichtbaar.map((z) => z.bewaar) };
}

test("live: de multivibrator knippert, onder de vectornamen van ngspice", () => {
  const { n, knopen, stromen } = van("multivibrator");
  const live = maakLive(n.tekst, { knopen, stromen, stap: n.stap });
  assert.equal(live.fs, 48000);
  assert.equal(live.werkpunt, true);
  const uit = live.verder(600); // 3 s
  const [d1, d2] = n.zichtbaar.map((z) => uit[z.vector.toLowerCase()]);
  assert.equal(d1.length, 600);
  // Na het inschakelen branden de leds om en om: elk een deel van de tijd, nooit samen vol.
  const aan = (rij) => rij.slice(200).filter((i) => i > 2e-3).length;
  assert.ok(aan(d1) > 100 && aan(d2) > 100, `aan: ${aan(d1)} en ${aan(d2)} van 400`);
  assert.ok(d1.slice(200).filter((i, k) => i > 2e-3 && d2[k + 200] > 2e-3).length < 20);
  // De voeding staat er als knoopspanning.
  const voeding = uit[`v(${n.voedingen[0].knoop.toLowerCase()})`];
  assert.ok(Math.abs(voeding[599] - n.voedingen[0].volt) < 1e-6);
});

test("live: een schakelaar omzetten is een wissel van netlijst; de schakeling loopt door", () => {
  const id = "multivibrator-instelbaar";
  const open = van(id);
  const s1 = open.n.bedienbaar.find((b) => b.soort === "schakelaar");
  const live = maakLive(open.n.tekst, { knopen: open.knopen, stromen: open.stromen, stap: open.n.stap });
  const voor = live.verder(200);
  const leds = open.n.zichtbaar.map((z) => z.vector.toLowerCase());
  assert.ok(leds.every((v) => Math.max(...voor[v]) < 1e-4), "S1 open: geen led brandt");
  const dicht = van(id, { [s1.id]: { dicht: true } });
  assert.deepEqual(live.wissel(dicht.n.tekst), []);
  const na = live.verder(600);
  assert.ok(leds.every((v) => Math.max(...na[v]) > 2e-3), "S1 dicht: beide leds branden om de beurt");
  assert.ok(live.teller().stappen === 800 * 240);
});

test("live: een toon op de ingang van het RC-filter komt gedempt uit de uitgang", () => {
  const { n, knopen } = van("rc-filter");
  const [nin, nuit] = n.tekst.split("\n").find((r) => /^RR1 /.test(r)).split(/\s+/).slice(1, 3);
  // 5 kHz ligt boven het kantelpunt (1,6 kHz): de uitgang is duidelijk kleiner dan de ingang.
  const tekst = metInvoer(n.tekst, { knoop: nin, vorm: "sinus", f: 5000, ampl: 1 });
  assert.match(tekst, /^Vinvoer \S+ 0 SIN\(0 1 5000\)\n\.save/m);
  const live = maakLive(tekst, { knopen, stap: 1 / 48000 });
  const uit = live.verder(4800);
  const top = (rij) => Math.max(...rij.slice(2400).map(Math.abs));
  assert.ok(top(uit[`v(${nin.toLowerCase()})`]) > 0.99);
  const demping = top(uit[`v(${nuit.toLowerCase()})`]);
  assert.ok(demping > 0.25 && demping < 0.36, `uitgang ${demping} (verwacht rond 0,30)`);
  assert.match(invoerRegel({ knoop: "N1", vorm: "zaagtand", f: 220, ampl: 1 }), /^Vinvoer N1 0 PULSE\(-1 1 0 0\.0045\d+ 1u 0 0\.0045\d+\)$/);
  assert.equal(metInvoer(n.tekst, null), n.tekst);
});

test("live: ruis op de invoer komt via de externe ingang; ngspice krijgt TRNOISE", () => {
  const { n } = van("rc-filter");
  const IN = n.knoopVan["vb:rc-filter:IN.1"], UIT = n.knoopVan["vb:rc-filter:UIT.1"];
  const invoer = { knoop: IN, vorm: /** @type {const} */ ("ruis"), f: 220, ampl: 1 };
  assert.equal(invoerRegel(invoer, { live: true }), `Vinvoer ${IN} 0 DC 0`);
  assert.match(invoerRegel(invoer), new RegExp(`^Vinvoer ${IN} 0 DC 0 TRNOISE\\(0\\.57735\\d* 0\\.0000208333 0 0\\)$`));
  const live = maakLive(metInvoer(n.tekst, invoer, { live: true }), { knopen: [IN, UIT], stap: n.stap });
  const k = 200, buf = Float64Array.from({ length: k * live.perPunt }, () => Math.random() * 2 - 1);
  const u = live.verder(k, { extern: { VINVOER: buf } });
  const inn = u[`v(${IN.toLowerCase()})`], uit = u[`v(${UIT.toLowerCase()})`];
  // Op de ingang staat de ruis (de rasterpunten zijn monsters ervan), de uitgang is gladder.
  const rms = (y) => Math.sqrt(y.reduce((s, x) => s + x * x, 0) / y.length);
  assert.ok(rms(inn) > 0.45 && rms(inn) < 0.7, `ingang ${rms(inn)}`);
  assert.ok(rms(uit) > 0 && rms(uit) < rms(inn), `uitgang ${rms(uit)}`);
});

test("live: een knoop die niet in de netlijst staat valt af (een overgeslagen onderdeel)", () => {
  const { n, knopen, stromen } = van("buizenvoeding");
  const opzet = liveOpzet(n.tekst, { knopen: [...knopen, "BESTAAT_NIET"], stromen, stap: n.stap });
  assert.ok(!opzet.namen.includes("v(bestaat_niet)"));
  assert.doesNotThrow(() => maakLive(n.tekst, { knopen, stromen, stap: n.stap }));
});

test("live, vier keer overbemonsterd: naar buiten dezelfde frequentie en hetzelfde raster; een wissel loopt door", () => {
  const id = "multivibrator-instelbaar";
  const open = van(id);
  const s1 = open.n.bedienbaar.find((b) => b.soort === "schakelaar");
  const live = maakLive(open.n.tekst, { knopen: open.knopen, stromen: open.stromen, stap: open.n.stap, overbemonster: 4 });
  assert.equal(live.fs, 48000);
  assert.equal(live.overbemonster, 4);
  assert.equal(live.werkpunt, true);
  live.verder(100);
  assert.deepEqual(live.wissel(van(id, { [s1.id]: { dicht: true } }).n.tekst), []);
  const na = live.verder(600);
  const leds = open.n.zichtbaar.map((z) => z.vector.toLowerCase());
  assert.ok(leds.every((v) => Math.max(...na[v]) > 2e-3), "S1 dicht: beide leds branden om de beurt");
  assert.equal(live.teller().stappen, 700 * 240 * 4);
});

test("live: het SSI2140-filter oscilleert zelf bij volle resonantie, op de toon van ngspice (301 Hz)", () => {
  const v = VOORBEELDEN.find((x) => x.id === "vcf-ssi2140");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const stand = Object.fromEntries(n0.bedienbaar.map((b) => [b.id, { pos: b.naam === "P1" ? 0.5 : 1 }]));
  const n = simulatieNetlijst(v.elements, { duur: 1, stand });
  // Uit rust (het werkpunt) begint hij niet vanzelf: een korte blokgolf op de ingang zet hem aan.
  const live = maakLive(metInvoer(n.tekst, { knoop: "AIN", vorm: "blok", f: 50, ampl: 1 }), { knopen: ["OUT4"], stap: 1 / 48000 });
  live.verder(2400);
  live.wissel(n.tekst);
  const o = live.verder(48000)["v(out4)"].slice(24000);
  const op = [];
  for (let i = 1; i < o.length; i++) if (o[i - 1] < 0 && o[i] >= 0) op.push(i);
  const f = 48000 / ((op[op.length - 1] - op[0]) / (op.length - 1));
  // ngspice (5 µs, 13-12-2026): 301,3 Hz en 0,729 V top.
  assert.ok(Math.abs(f - 301.3) < 3, `toon ${f} Hz`);
  assert.ok(Math.abs(Math.max(...o) - 0.729) < 0.02, `top ${Math.max(...o)} V`);
  assert.equal(live.teller().nietGeconvergeerd, 0);
});

test("live: de CR-78-basdrum slaat aan op de drukknop, met de toon en het naklinken van ngspice", () => {
  const v = VOORBEELDEN.find((x) => x.id === "cr78-basdrum");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const s1 = n0.bedienbaar.find((b) => b.naam === "S1"), vr = n0.bedienbaar.find((b) => b.naam === "VR58");
  const uit = n0.knoopVan["vb:cr78-basdrum:UIT.1"];
  // VR58 in het midden: 250 Ohm, de fabrieksstand.
  const tekst = (dicht) => simulatieNetlijst(v.elements, { duur: 1, stand: { [s1.id]: { dicht }, [vr.id]: { pos: 0.5 } } }).tekst;
  const live = maakLive(tekst(false), { knopen: [uit], stap: 1 / 48000 });
  const naam = `v(${uit.toLowerCase()})`;
  const stil = live.verder(4800)[naam];
  assert.ok(Math.max(...stil.map(Math.abs)) < 1e-3, "zonder slag is het stil");
  live.wissel(tekst(true));
  const a = live.verder(4800)[naam];
  live.wissel(tekst(false));
  const y = [...a, ...live.verder(24000)[naam]];
  const nd = [];
  for (let i = 480; i < 0.12 * 48000; i++) if (y[i - 1] < 0 && y[i] >= 0) nd.push(i);
  const f = (48000 * (nd.length - 1)) / (nd[nd.length - 1] - nd[0]);
  const piek = Math.max(...y.slice(200).map(Math.abs));
  let eind = 0;
  for (let i = 0; i < y.length; i += 480) if (Math.max(...y.slice(i, i + 480).map(Math.abs)) > 0.1 * piek) eind = (i + 480) / 48000;
  // ngspice op de netlijst van de proef (cr78-bd, VR58 250 Ohm): 62,96 Hz, 124 ms tot -20 dB.
  assert.ok(Math.abs(f - 62.96) < 1, `toon ${f} Hz`);
  assert.ok(eind > 0.09 && eind < 0.16, `naklinken ${eind} s`);
  assert.equal(live.teller().nietGeconvergeerd, 0);
});

test("live: de fuzz knipt een toon van gitaarniveau af, zoals ngspice", () => {
  const v = VOORBEELDEN.find((x) => x.id === "fuzz");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const IN = n0.knoopVan["vb:fuzz:IN.1"], UIT = n0.knoopVan["vb:fuzz:UIT.1"];
  const stand = Object.fromEntries(n0.bedienbaar.map((b) => [b.id, { pos: 0.5 }]));
  const t = metInvoer(simulatieNetlijst(v.elements, { duur: 1, stand }).tekst, { knoop: IN, vorm: "sinus", f: 110, ampl: 1 });
  const live = maakLive(t, { knopen: [UIT], stap: 1 / 48000 });
  const u = live.verder(48000)[`v(${UIT.toLowerCase()})`].slice(24000);
  let rms = 0;
  for (const x of u) rms += x * x;
  rms = Math.sqrt(rms / u.length);
  // ngspice (2,6 µs, 13-12-2026), P1 en P2 in het midden, 110 Hz: -1,962 tot 3,018 V, rms 1,653 V.
  assert.ok(Math.abs(Math.min(...u) + 1.962) < 0.05 && Math.abs(Math.max(...u) - 3.018) < 0.05, `uitgang ${Math.min(...u)} tot ${Math.max(...u)}`);
  assert.ok(Math.abs(rms - 1.653) < 0.03, `rms ${rms}`);
  // Afgeknipt en scheef: de positieve top is anderhalf keer de negatieve (een sinus is symmetrisch).
  assert.ok(Math.max(...u) > 1.3 * -Math.min(...u));
  assert.equal(live.teller().nietGeconvergeerd, 0);
});

test("live: het MS-20-filter schreeuwt bij volle resonantie, op de toon van ngspice", () => {
  const v = VOORBEELDEN.find((x) => x.id === "ms20-filter");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const IN = n0.knoopVan["vb:ms20-filter:IN.1"], UIT = n0.knoopVan["vb:ms20-filter:UIT.1"];
  const stand = Object.fromEntries(n0.bedienbaar.map((b) => [b.id, { pos: b.naam === "P1" ? 0.4 : 1 }]));
  const t = simulatieNetlijst(v.elements, { duur: 1, stand }).tekst;
  // Een korte blokgolf zet hem aan (uit rust begint hij niet vanzelf); daarna alleen de schakeling.
  const live = maakLive(metInvoer(t, { knoop: IN, vorm: "blok", f: 20, ampl: 1 }), { knopen: [UIT], stap: 1 / 48000 });
  live.verder(1200);
  live.wissel(t);
  const o = live.verder(48000)[`v(${UIT.toLowerCase()})`].slice(24000);
  const op = [];
  for (let i = 1; i < o.length; i++) if (o[i - 1] < 0 && o[i] >= 0) op.push(i);
  const f = 48000 / ((op[op.length - 1] - op[0]) / (op.length - 1));
  // ngspice (2,6 µs, 13-12-2026): 2907 Hz, top 1,006 V. Op 48 kHz zonder overbemonsteren zit de
  // toon een fractie lager (2875 Hz).
  assert.ok(Math.abs(f - 2907) < 60, `toon ${f} Hz`);
  assert.ok(Math.abs(Math.max(...o) - 1.006) < 0.03, `top ${Math.max(...o)} V`);
  // Tot 14-12 bleef Newton hier rond 5 nV schommelen (afrondingsruis: drie diodeparen in de lus van een
  // opamp met versterking 2e5) en telde de kern ongeveer 9 % van de monsters als niet opgelost.
  assert.equal(live.teller().nietGeconvergeerd, 0);
});

test("live: het MS-20-filter met ruis bij volle resonantie vindt voor elk monster een oplossing (14-12, bevinding SIMSCH)", () => {
  const v = VOORBEELDEN.find((x) => x.id === "ms20-filter");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  const IN = n0.knoopVan["vb:ms20-filter:IN.1"], UIT = n0.knoopVan["vb:ms20-filter:UIT.1"];
  const stand = Object.fromEntries(n0.bedienbaar.map((b) => [b.id, { pos: b.naam === "P1" ? 0.5 : 1 }]));
  const t = metInvoer(simulatieNetlijst(v.elements, { duur: 1, stand }).tekst, { knoop: IN, vorm: "ruis", f: 0, ampl: 1 }, { live: true });
  const live = maakLive(t, { knopen: [UIT], stap: 1 / 48000 });
  let zaad = 1;
  const ruis = Float64Array.from({ length: 24000 }, () => ((zaad = (zaad * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1);
  const o = live.verder(24000, { extern: { VINVOER: ruis } })[`v(${UIT.toLowerCase()})`];
  // Voorheen 16 % zonder oplossing, en met de deelstappen erbij trager dan realtime. De toon en het
  // niveau bleven gelijk (3,46 kHz, 0,80 V rms); Newton stopt nu als alleen afrondingsruis over is.
  assert.equal(live.teller().nietGeconvergeerd, 0);
  assert.equal(live.teller().deelstappen, 0);
  assert.ok(Math.max(...o) > 1.2, `top ${Math.max(...o)} V`);
});

test("live: het Sallen-Key-filter, 12 dB per octaaf met een resonantiepiek, zoals ngspice", () => {
  const v = VOORBEELDEN.find((x) => x.id === "sallen-key");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const IN = n0.knoopVan["vb:sallen-key:IN.1"], UIT = n0.knoopVan["vb:sallen-key:UIT.1"];
  // P1 is één dubbele potmeter: één bediening voor beide weerstanden.
  assert.deepEqual(n0.bedienbaar.map((b) => b.naam), ["P1", "P2"]);
  const stand = Object.fromEntries(n0.bedienbaar.map((b) => [b.id, { pos: b.naam === "P2" ? 1 : 0.5 }]));
  const t = simulatieNetlijst(v.elements, { duur: 1, stand }).tekst;
  const db = (f) => {
    const live = maakLive(metInvoer(t, { knoop: IN, vorm: "sinus", f, ampl: 1 }), { knopen: [UIT], stap: 1 / 48000 });
    const o = live.verder(12000)[`v(${UIT.toLowerCase()})`].slice(6000);
    return 20 * Math.log10(Math.max(...o.map(Math.abs)));
  };
  // ngspice (AC, 13-12-2026), P1 = P2 = 0,5 en P3 vol: +14,3 dB bij 200 Hz, -20,3 dB bij 1600 Hz.
  assert.ok(Math.abs(db(200) - 14.3) < 0.3);
  assert.ok(Math.abs(db(1600) + 20.3) < 0.5);
  // Twee polen: boven de afsnijfrequentie zakt hij 12 dB per octaaf.
  assert.ok(Math.abs(db(1600) - db(3200) - 12) < 1);
});

test("live: de oscillator geeft een driehoek op de toon van de formule", () => {
  const v = VOORBEELDEN.find((x) => x.id === "oscillator");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  // Zonder hulp-RC op de uitgang (sinds de deelstappen van de live motor, 13-12): midden 176 Hz
  // (formule 172), bovenaan 1013 Hz (formule 1033, ngspice 1013). Sinds het omklapmoment tussen de
  // monsters valt (14-12) blijft hooguit een enkel monster per seconde zonder oplossing over: de lus van
  // de comparator met hysterese klapt binnen één deelstap om (zie README, Omklapmoment).
  for (const [pos, rint, marge] of [[0.5, 22e3 + 110e3, 0.05], [1, 22e3, 0.05]]) {
    const t = simulatieNetlijst(v.elements, { duur: 1, stand: Object.fromEntries(n0.bedienbaar.map((b) => [b.id, { pos }])) }).tekst;
    const live = maakLive(t, { knopen: ["DRIEHOEK", "BLOK"], stap: 1 / 48000 });
    const u = live.verder(48000);
    const b = u["v(blok)"].slice(24000), d = u["v(driehoek)"].slice(24000);
    const op = [];
    for (let k = 1; k < b.length; k++) if (b[k - 1] < 0 && b[k] >= 0) op.push(k);
    const f = 48000 / ((op[op.length - 1] - op[0]) / (op.length - 1));
    // f = R3 / (4 R2 Rint C1) = 20k / (4 * 10k * Rint * 22n); het blok haalt niet helemaal +15 V
    // (de pull-up R4 wordt belast), dus een paar procent marge.
    const verwacht = 20e3 / (4 * 10e3 * rint * 22e-9);
    assert.ok(Math.abs(f / verwacht - 1) < marge, `P1 ${pos}: ${f} Hz, formule ${verwacht}`);
    assert.ok(Math.max(...d) < 9 && Math.min(...d) > -7, `driehoek ${Math.min(...d)} tot ${Math.max(...d)}`);
    assert.ok(live.teller().nietGeconvergeerd <= 2, `P1 ${pos}: ${live.teller().nietGeconvergeerd} monsters zonder oplossing`);
  }
});

test("live: de VCA is dicht tot je drukt, gaat open en sterft na loslaten uit", () => {
  const v = VOORBEELDEN.find((x) => x.id === "vca");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const IN = n0.knoopVan["vb:vca:IN.1"], UIT = n0.knoopVan["vb:vca:UIT.1"];
  const s1 = n0.bedienbaar.find((b) => b.naam === "S1"), p1 = n0.bedienbaar.find((b) => b.naam === "P1");
  const tekst = (dicht) => metInvoer(simulatieNetlijst(v.elements, { duur: 1, stand: { [s1.id]: { dicht }, [p1.id]: { pos: 0.8 } } }).tekst, { knoop: IN, vorm: "sinus", f: 440, ampl: 1 });
  const naam = `v(${UIT.toLowerCase()})`;
  const top = (y) => Math.max(...y.map(Math.abs));
  const live = maakLive(tekst(false), { knopen: [UIT], stap: 1 / 48000 });
  assert.ok(top(live.verder(4800)[naam]) < 1e-3, "zonder drukken is het stil");
  live.wissel(tekst(true));
  const aan = top(live.verder(14400)[naam].slice(9600));
  assert.ok(aan > 0.5, `ingedrukt: ${aan} V`);
  live.wissel(tekst(false));
  const na = live.verder(96000)[naam];
  assert.ok(top(na.slice(21600, 26400)) < aan && top(na.slice(86400)) < 0.01, "na loslaten sterft hij uit");
  assert.equal(live.teller().nietGeconvergeerd, 0);
});

test("live: de phaser zwaait met de LFO, en het verschoven signaal dooft deels uit", () => {
  const v = VOORBEELDEN.find((x) => x.id === "phaser");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const IN = n0.knoopVan["vb:phaser:IN.1"], UIT = n0.knoopVan["vb:phaser:UIT.1"];
  const stand = Object.fromEntries(n0.bedienbaar.map((b) => [b.id, { pos: 0.5 }]));
  const t = metInvoer(simulatieNetlijst(v.elements, { duur: 1, stand }).tekst, { knoop: IN, vorm: "zaagtand", f: 110, ampl: 1 });
  const live = maakLive(t, { knopen: [UIT, "LFO", "VC"], stap: 1 / 48000 });
  const u = live.verder(3 * 48000);
  const lfo = u["v(lfo)"], vc = u["v(vc)"];
  // De LFO: P1 in het midden, Rint = 22k + 500k en 1µ: ongeveer 1 Hz.
  const op = [];
  for (let i = 1; i < lfo.length; i++) if (lfo[i - 1] < 0 && lfo[i] >= 0) op.push(i);
  const periode = (op[op.length - 1] - op[0]) / (op.length - 1) / 48000;
  assert.ok(Math.abs(periode - 1.0) < 0.1, `LFO-periode ${periode} s`);
  // De stuurspanning zwaait mee (A6 keert om): de IABC-stroom loopt van ongeveer 60 tot 200 µA.
  let lo = Infinity, hi = -Infinity;
  for (const x of vc.slice(48000)) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  assert.ok(lo < -6 && hi > 5, `VC ${lo} tot ${hi}`);
  // De menging: droog plus allpass, dus nooit meer dan het droge signaal.
  let top = 0;
  for (const x of u[`v(${UIT.toLowerCase()})`].slice(48000)) top = Math.max(top, Math.abs(x));
  assert.ok(top > 0.3 && top < 1.5, `uitgang ${top} V`);
});

test("live: de phaser met JFET's zwaait de gates rond de afknijpspanning, zoals ngspice", () => {
  const v = VOORBEELDEN.find((x) => x.id === "phaser-jfet");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const IN = n0.knoopVan["vb:phaser-jfet:IN.1"], UIT = n0.knoopVan["vb:phaser-jfet:UIT.1"];
  const t = metInvoer(simulatieNetlijst(v.elements, { duur: 1, stand: Object.fromEntries(n0.bedienbaar.map((b) => [b.id, { pos: 0.5 }])) }).tekst, { knoop: IN, vorm: "sinus", f: 1000, ampl: 1 });
  const live = maakLive(t, { knopen: [UIT, "VG"], stap: 1 / 48000 });
  const u = live.verder(96000);
  let lo = Infinity, hi = -Infinity;
  for (const x of u["v(vg)"].slice(48000)) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  // Rond Vto (-0,595 V) van de J201: -0,52 tot -0,27 V.
  assert.ok(lo > -0.6 && lo < -0.45 && hi > -0.35 && hi < -0.2, `VG ${lo} tot ${hi}`);
  // Een toon van 1 kHz valt telkens in een dal: de effectieve waarde per 50 ms loopt van ruim
  // 30 mV tot onder 3 mV (ngspice, 10 µs: dezelfde reeks, 1,0 tot 33,7 mV).
  const o = u[`v(${UIT.toLowerCase()})`];
  const r = [];
  for (let a = 48000; a < 96000; a += 2400) { let s2 = 0; for (let i = a; i < a + 2400; i++) s2 += o[i] * o[i]; r.push(Math.sqrt(s2 / 2400)); }
  assert.ok(Math.max(...r) > 0.03 && Math.min(...r) < 0.003, `rms ${Math.min(...r)} tot ${Math.max(...r)}`);
});

test("live: phaser met JFET's tikt niet als je aan P2 draait", () => {
  // P2 verspringt in stapjes; zonder C61 sprong VG mee en gaf dat dicht bij de afknijpspanning
  // een tik (13-12: tot 40 × de gewone kromming van de toon). Met C61 blijft het glad.
  const v = VOORBEELDEN.find((x) => x.id === "phaser-jfet");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  const IN = n0.knoopVan["vb:phaser-jfet:IN.1"], UIT = n0.knoopVan["vb:phaser-jfet:UIT.1"];
  const id = (n) => n0.bedienbaar.find((b) => b.naam === n).id;
  const tekst = (p2) => metInvoer(simulatieNetlijst(v.elements, { duur: 1, stand: { [id("P1")]: { pos: 0.5 }, [id("P2")]: { pos: p2 } } }).tekst, { knoop: IN, vorm: "sinus", f: 1000, ampl: 1 });
  const naam = `v(${UIT.toLowerCase()})`;
  const live = maakLive(tekst(0.5), { knopen: [UIT], stap: 1 / 48000 });
  const o = [...live.verder(24000)[naam]];
  const kromming = (i) => Math.abs(o[i + 1] - 2 * o[i] + o[i - 1]);
  let gewoon = 0;
  for (let i = 12000; i < 23999; i++) gewoon = Math.max(gewoon, kromming(i));
  const bij = [];
  for (const p of [0.48, 0.46, 0.44, 0.42]) { bij.push(o.length); live.wissel(tekst(p)); o.push(...live.verder(2400)[naam]); }
  for (const w of bij) for (let i = w - 1; i < w + 3; i++) assert.ok(kromming(i) < 2 * gewoon, `bij ${w}: ${kromming(i)} tegen ${gewoon}`);
});

test("live: een potmeter glijdt (overvloeien in 8 ms); ook de oude phaser met JFET's tikt dan niet", () => {
  // De phaser zoals hij was vóór C61 (13-12): VG springt mee met P2, en dicht bij de afknijpspanning
  // tikt dat. Direct omzetten tikt (3 tot 7 × de gewone kromming); met glijden blijft het glad.
  const v = structuredClone(VOORBEELDEN.find((x) => x.id === "phaser-jfet"));
  v.elements["vb:phaser-jfet:C61"].data.waarde = "1p";
  v.elements["vb:phaser-jfet:R62"].data.waarde = "47k";
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  const IN = n0.knoopVan["vb:phaser-jfet:IN.1"], UIT = n0.knoopVan["vb:phaser-jfet:UIT.1"];
  const id = (n) => n0.bedienbaar.find((b) => b.naam === n).id;
  const tekst = (p2) => metInvoer(simulatieNetlijst(v.elements, { duur: 1, stand: { [id("P1")]: { pos: 0.5 }, [id("P2")]: { pos: p2 } } }).tekst, { knoop: IN, vorm: "sinus", f: 1000, ampl: 1 });
  const naam = `v(${UIT.toLowerCase()})`;
  const proef = (glijden) => {
    const live = maakLive(tekst(0.5), { knopen: [UIT], stap: 1 / 48000 });
    const o = [...live.verder(24000)[naam]];
    const kromming = (i) => Math.abs(o[i + 1] - 2 * o[i] + o[i - 1]);
    let gewoon = 0;
    for (let i = 12000; i < 23999; i++) gewoon = Math.max(gewoon, kromming(i));
    let ergst = 0;
    for (const p of [0.48, 0.46, 0.44, 0.42]) {
      const w = o.length;
      live.wissel(tekst(p), { glijden });
      o.push(...live.verder(2400)[naam]);
      for (let i = w; i < w + 2399; i++) ergst = Math.max(ergst, kromming(i) / gewoon);
    }
    return ergst;
  };
  const direct = proef(0), glad = proef(0.008);
  assert.ok(direct > 3, `direct: ${direct}`);
  assert.ok(glad < 1.5, `met glijden: ${glad}`);
});

test("live, in de worklet: de processor (met de menger als tekst) rekent, wisselt en glijdt", () => {
  /** @type {any} */ let Klasse = null;
  class Basis { constructor() { this.port = { onmessage: null, postMessage: (m) => berichten.push(m) }; } }
  const berichten = [];
  new Function("AudioWorkletProcessor", "registerProcessor", PROCESSOR)(Basis, (_n, K) => { Klasse = K; });
  const rc = (r) => `* rc\nV1 IN 0 SIN(0 1 1000)\nR1 IN UIT ${r}\nC1 UIT 0 100n\n.end\n`;
  const bron = (r) => schrijfKern(leidAf(rc(r), { fs: 48000, uitgangen: ["UIT"] }));
  assert.equal(bron("1k").vorm, bron("2k").vorm, "een andere weerstand: dezelfde vorm, andere getallen");
  const p = new Klasse({ processorOptions: { perPunt: 64, luister: 0, schaal: 1 } });
  p.port.onmessage({ data: { soort: "kern", nr: 0, ...bron("1k") } });
  p.port.onmessage({ data: { soort: "loop", aan: true } });
  const uit = [[new Float32Array(128)]];
  const y = [];
  for (let b = 0; b < 20; b++) { p.process([], uit); y.push(...uit[0][0]); }
  p.port.onmessage({ data: { soort: "kern", nr: 0, getallen: bron("2k").getallen, glijden: 384 } });
  assert.equal(p.menger.lagen.length, 2);
  for (let b = 0; b < 10; b++) { p.process([], uit); y.push(...uit[0][0]); }
  assert.equal(p.menger.lagen.length, 1, "na het glijden blijft één kern over");
  // Elke volgende stand neemt een kern uit de voorraad: er komt er geen bij.
  const kernen = () => [...p.voorraad.vormen.values()][0].map((k) => k.kern);
  const klaar = kernen();
  assert.equal(klaar.length, p.voorraad.aantal);
  for (let w = 0; w < 6; w++) {
    p.port.onmessage({ data: { soort: "kern", nr: 0, getallen: bron(`${w + 1}k`).getallen, glijden: 384 } });
    for (let b = 0; b < 6; b++) { p.process([], uit); y.push(...uit[0][0]); }
  }
  assert.deepEqual(kernen().map((k) => klaar.indexOf(k)), [0, 1, 2]);
  assert.ok(y.every((w) => Number.isFinite(w)) && Math.max(...y.map(Math.abs)) > 0.3);
  assert.ok(berichten.some((m) => m.soort === "punten"));
  assert.ok(!berichten.some((m) => m.soort === "fout"), JSON.stringify(berichten.find((m) => m.soort === "fout")));
});

test("live: een externe ingang (VINVOER) vervangt de bron uit de netlijst, monster voor monster", () => {
  // Een buffer van buiten (ruis, een microfoon) moet hetzelfde geven als die waarden als PWL in de netlijst.
  const N = 4800, perPunt = 4, fs = 48000;
  let zaad = 7;
  const ruis = Float64Array.from({ length: N }, () => { zaad = (zaad * 1103515245 + 12345) % 2147483648; return zaad / 1073741824 - 1; });
  ruis[0] = 0; // beide beginnen in het werkpunt bij 0 V
  const net = (bron) => `* rc\nVINVOER IN 0 ${bron}\nR1 IN UIT 1k\nC1 UIT 0 100n\n.end\n`;
  // De kern rekent monster n op tijdstip n/fs: de PWL met dezelfde waarden op die tijdstippen.
  // Bij overbemonsteren interpoleert de kern tussen twee monsters van buiten: één monster later.
  const pwl = (later) => `PWL(${Array.from(ruis, (w, k) => `${(k + later) / fs} ${w}`).join(" ")})`;
  for (const overbemonster of [1, 4]) {
    const a = maakLive(net("DC 0"), { knopen: ["UIT"], stap: perPunt / fs, overbemonster });
    const b = maakLive(net(pwl(overbemonster > 1 ? 1 : 0)), { knopen: ["UIT"], stap: perPunt / fs, overbemonster });
    assert.equal(a.perPunt, perPunt);
    const ya = a.verder(N / perPunt, { extern: { Vinvoer: ruis } })["v(uit)"], yb = b.verder(N / perPunt)["v(uit)"];
    const top = Math.max(...yb.map(Math.abs));
    const verschil = Math.max(...ya.map((w, k) => Math.abs(w - yb[k])));
    assert.ok(top > 0.05, `de ruis komt door het filter (${top})`);
    assert.ok(verschil < 1e-9, `${overbemonster}×: verschil ${verschil} op een top van ${top}`);
  }
});

test("live: de sequencer telt vier stappen, elk met een eigen toon", () => {
  const v = VOORBEELDEN.find((x) => x.id === "sequencer");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const stand = {};
  for (const [naam, pos] of [["P1", 0.15], ["P2", 0.45], ["P3", 0.7], ["P4", 0.95]]) stand[n0.bedienbaar.find((b) => b.naam === naam).id] = { pos };
  const live = maakLive(simulatieNetlijst(v.elements, { duur: 1, stand }).tekst, { knopen: ["SQV"], stap: 1 / 48000 });
  const y = live.verder(48000 * 3)["v(sqv)"];
  // Per tiende seconde de toon (nuldoorgangen omhoog); de klok (P5 midden) zet elke ~0,55 s een stap.
  const tonen = [];
  for (let i = 4800; i + 4800 <= y.length; i += 4800) {
    let n = 0;
    for (let k = i + 1; k < i + 4800; k++) if (y[k - 1] < 0 && y[k] >= 0) n++;
    tonen.push(n * 10);
  }
  // Vier stappen: vier duidelijk verschillende tonen (13-12: ≈60, 335, 560 en 780 Hz).
  const groepen = [];
  for (const f of tonen.filter((f) => f > 0).sort((a, b) => a - b)) if (!groepen.length || f > groepen.at(-1) * 1.25) groepen.push(f);
  assert.ok(groepen.length >= 4, `tonen ${tonen.join(" ")}`);
  // Rond de omklap van de twee LM311's blijven een paar monsters zonder oplossing (13-12: 23 in 3 s), onhoorbaar.
  assert.ok(live.teller().nietGeconvergeerd < 60, `monsters zonder oplossing: ${live.teller().nietGeconvergeerd}`);
});

test("live: de envelop (ADSR) volgt de poort zoals ngspice", () => {
  const v = VOORBEELDEN.find((x) => x.id === "envelop");
  const n0 = simulatieNetlijst(v.elements, { duur: 1.5 });
  assert.deepEqual(n0.overgeslagen, []);
  const id = (nm) => n0.bedienbaar.find((b) => b.naam === nm).id;
  const stand = { [id("P1")]: { pos: 0.1 }, [id("P2")]: { pos: 0.2 }, [id("P3")]: { pos: 0.5 }, [id("P4")]: { pos: 0.2 } };
  const n = simulatieNetlijst(v.elements, { duur: 1.5, stand });
  const tekst = n.tekst.replace(/^\.save/m, `VGATE ${n.knoopVan["vb:envelop:GATE.1"]} 0 PULSE(0 15 0.05 1u 1u 0.5 10)\n.save`);
  const live = maakLive(tekst, { knopen: ["ENV"], stap: 1 / 48000 });
  const e = live.verder(72000)["v(env)"];
  const op = (t) => e[Math.round(t * 48000)];
  // ngspice (50 µs) 14-12: 5,81 V op 0,1 s, top 9,50 V op 0,161 s, 6,75 V op 0,5 s, 4,29 op 0,7 s, 1,19 op 1,2 s.
  for (const [t, w] of [[0.1, 5.81], [0.5, 6.75], [0.7, 4.29], [1.2, 1.19]]) assert.ok(Math.abs(op(t) - w) < 0.1, `${t} s: ${op(t)} V, ngspice ${w}`);
  let top = 0;
  for (const x of e) top = Math.max(top, x);
  assert.ok(Math.abs(top - 9.5) < 0.1, `top ${top}`);
  assert.equal(live.teller().nietGeconvergeerd, 0);
});

test("live: de stem volgt CV (1 V per octaaf) en de VCA volgt de envelop", () => {
  const v = VOORBEELDEN.find((x) => x.id === "stem");
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  assert.deepEqual(n0.overgeslagen, []);
  const id = (nm) => n0.bedienbaar.find((b) => b.naam === nm).id;
  const stand = { [id("P1")]: { pos: 0.05 }, [id("P2")]: { pos: 0.3 }, [id("P3")]: { pos: 0.6 }, [id("P4")]: { pos: 0.2 } };
  const fs = 48000;
  const speel = (cv) => {
    const n = simulatieNetlijst(v.elements, { duur: 1, stand });
    const k = (x) => n.knoopVan[`vb:stem:${x}`];
    const tekst = n.tekst.replace(/^\.save/m, `VGATE ${k("GATE.1")} 0 PULSE(0 15 0.05 1u 1u 0.4 10)\nVCV ${k("CV.1")} 0 DC ${cv}\n.save`);
    const live = maakLive(tekst, { knopen: ["SQV", k("UIT.1")], stap: 1 / fs });
    const r = live.verder(fs * 0.3);
    const sq = r["v(sqv)"], u = r[`v(${k("UIT.1").toLowerCase()})`];
    const op = [];
    for (let i = fs * 0.1; i < fs * 0.3; i++) if (sq[i - 1] < 0 && sq[i] >= 0) op.push(i);
    const piek = (a, b) => Math.max(...u.slice(a * fs, b * fs).map(Math.abs));
    return { f: (op.length - 1) / ((op.at(-1) - op[0]) / fs), rust: piek(0, 0.05), aan: piek(0.2, 0.3), mis: live.teller().nietGeconvergeerd };
  };
  // Sinds het filter van de MS-20 in de stem zit (14-12) belast het filter het blok minder en loopt de
  // VCO hoger: ngspice (10 µs) 278,1 Hz bij CV 0, (20 µs) 541 Hz bij CV 1; live 278 en 539. De stem is
  // ongeijkt: een octaaf is 1,94 keer (dat doet het ijken goed).
  const a = speel(0), b = speel(1);
  assert.ok(Math.abs(a.f - 278) < 5, `CV 0: ${a.f} Hz`);
  assert.ok(Math.abs(b.f / a.f - 1.94) < 0.04, `octaaf: ${b.f / a.f}`);
  assert.ok(a.rust < 0.1, `in rust dicht: ${a.rust}`);
  assert.ok(a.aan > 3, `met de poort open: ${a.aan}`);
  assert.equal(a.mis + b.mis, 0);
});

test("live: de VCO van de stem klapt om tussen twee monsters, dus de toon verspringt niet in hele monsters (14-12, vraag SIMSCH)", () => {
  // Een comparator klapte op de grove stap altijd op de rand van een monster om: een periode was een
  // heel aantal monsters (CV 0 → 48000/181 Hz, CV −0,05 → 48000/185), tot 54 cent vals bij 2 kHz. Nu
  // rekent de kern het monster van een omklap in deelstappen. Met het filter van de MS-20 (14-12):
  // ngspice 278,1 Hz bij CV 0 (10 µs) en 270,1 bij CV −0,05 (20 µs; die stap geeft bij CV 0 4 cent te
  // hoog, 278,7); bij CV 3 is ngspice te grof, de kern zelf op 16× geeft 1988.
  const v = VOORBEELDEN.find((x) => x.id === "stem");
  const n = simulatieNetlijst(v.elements, { duur: 1 });
  const k = (x) => n.knoopVan[`vb:stem:${x}`];
  const fs = 48000;
  const toon = (cv, overbemonster) => {
    const tekst = n.tekst.replace(/^\.save/m, `VGATE ${k("GATE.1")} 0 DC 15\nVCV ${k("CV.1")} 0 DC ${cv}\n.save`);
    const live = maakLive(tekst, { knopen: ["SQV"], stap: 1 / fs, overbemonster });
    live.verder(fs * 0.05);
    const y = live.verder(fs * 0.25)["v(sqv)"];
    const x = [];
    for (let i = 1; i < y.length; i++) if (y[i - 1] < 0 && y[i] >= 0) x.push(i - 1 - y[i - 1] / (y[i] - y[i - 1]));
    return { f: (fs * (x.length - 1)) / (x.at(-1) - x[0]), mis: live.teller().nietGeconvergeerd, omklappen: live.teller().omklappen };
  };
  const cent = (a, b) => 1200 * Math.log2(a / b);
  const c0 = toon(0, 1), c5 = toon(-0.05, 1), c3 = toon(3, 1), c3x4 = toon(3, 4);
  assert.ok(Math.abs(cent(c0.f, 278.1)) < 3, `CV 0: ${c0.f} Hz`);
  assert.ok(Math.abs(cent(c5.f, 270.1)) < 6, `CV −0,05: ${c5.f} Hz`);
  assert.ok(Math.abs(cent(c3.f, c3x4.f)) < 3, `CV 3: 1× ${c3.f} Hz, 4× ${c3x4.f} Hz`);
  assert.ok(Math.abs(cent(c3.f, 1988)) < 5, `CV 3: ${c3.f} Hz`);
  assert.ok(c0.omklappen > 0);
  // Sinds de stem een analoge LFO heeft (14-12) vindt Newton soms één monster niet als die LFO (LM311)
  // omklapt terwijl de VCO dat ook doet: hooguit één per run.
  for (const c of [c0, c5, c3, c3x4]) assert.ok(c.mis <= 1, `niet geconvergeerd: ${c.mis}`);
});

/** De netlijst van een voorbeeld met een potmeter (op naam) in een stand. */
function metPot(id, naam) {
  const v = VOORBEELDEN.find((x) => x.id === id);
  const n0 = simulatieNetlijst(v.elements, { duur: 1 });
  const pot = n0.bedienbaar.find((b) => b.naam === naam);
  const knopen = [...new Set(Object.values(n0.knoopVan))].slice(0, 6);
  return { knopen, tekst: (/** @type {number} */ pos) => simulatieNetlijst(v.elements, { duur: 1, stand: { [pot.id]: { pos } } }).tekst };
}

test("live: aan een potmeter draaien verandert de getallen van de kern, niet zijn vorm", () => {
  // Zonder termen vast te houden gaf de stem bij P2 (attack) 50 vormen op 101 standen: afrondingsresten die
  // soms precies 0 zijn. Elke nieuwe vorm is een koude kern, en dat geeft een gat in het geluid.
  for (const [id, naam] of [["fuzz", "P1"], ["ms20-filter", "P2"], ["envelop", "P2"], ["stem", "P1"], ["stem", "P2"], ["stem", "P4"], ["stem", "P8"]]) {
    const { knopen, tekst } = metPot(id, naam);
    const opzet = liveOpzet(tekst(0.5), { knopen, stap: 0.001 });
    const vormen = new Set([0.5, 0, 0.01, 0.03, 0.08, 0.2, 0.33, 0.37, 0.7, 0.75, 0.9, 1].map((pos) => opzet.kern(tekst(pos)).vorm));
    assert.equal(vormen.size, 1, `${id} ${naam}: ${vormen.size} vormen`);
  }
});

test("live: ook met een serieweerstand in de diodes houdt de stem bij het draaien één vorm (25-12)", () => {
  // Met rs=1 kwamen er bij P1, P2 en P4 twee termen bij die de voorbereiding met alle potmeters tegelijk niet
  // vond; elke potmeter apart naar zijn uiteinden vindt ze wel (liveOpzet, eenPotmeter).
  for (const naam of ["P1", "P2", "P4"]) {
    const { knopen, tekst } = metPot("stem", naam);
    const metRs = (/** @type {number} */ pos) => tekst(pos).replace(/^(\.model\s+\S+\s+D\s*\()(?![^)]*\brs\s*=)/gim, "$1rs=1 ");
    assert.ok(metRs(0.5).includes("D(rs=1 "), "de proef zet de serieweerstand erin");
    const opzet = liveOpzet(metRs(0.5), { knopen, stap: 0.001 });
    const vormen = new Set([0.5, 0, 0.01, 0.03, 0.08, 0.2, 0.33, 0.37, 0.7, 0.75, 0.9, 1].map((pos) => opzet.kern(metRs(pos)).vorm));
    assert.equal(vormen.size, 1, `stem ${naam} met rs=1: ${vormen.size} vormen`);
  }
});

test("live: een gebruikte kern met andere getallen rekent precies als een nieuwe", () => {
  for (const [id, naam, os] of /** @type {[string, string, number][]} */ ([["fuzz", "P1", 1], ["fuzz", "P2", 4], ["sequencer", "P1", 1], ["phaser-jfet", "P2", 1], ["stem", "P3", 1]])) {
    const { knopen, tekst } = metPot(id, naam);
    const opzet = liveOpzet(tekst(0.5), { knopen, stap: 0.001, overbemonster: os });
    const a = opzet.kern(tekst(0.3)), b = opzet.kern(tekst(0.6));
    assert.equal(a.vorm, b.vorm);
    const maak = (k) => new Function("G", k.vorm)(Float64Array.from(k.getallen));
    const gebruikt = maak(a), nieuw = maak(b);
    const rijen = () => gebruikt.uitgangen.map(() => new Float64Array(3000));
    gebruikt.werkpunt(); gebruikt.filterAlleen([0]); gebruikt.zet(0, 1); gebruikt.blok(3000, rijen());
    gebruikt.opnieuw(b.getallen);
    const y1 = rijen(), y2 = rijen();
    assert.equal(gebruikt.werkpunt(), nieuw.werkpunt());
    gebruikt.blok(3000, y1); nieuw.blok(3000, y2);
    assert.deepEqual(y1, y2, id);
    assert.deepEqual(gebruikt.toestand(), nieuw.toestand(), id);
    assert.deepEqual(gebruikt.teller, nieuw.teller, id);
  }
});

test("live: draaien met kernen uit de voorraad geeft hetzelfde als met telkens een nieuwe kern", () => {
  const { knopen, tekst } = metPot("fuzz", "P1");
  const invoer = { knoop: knopen[0], vorm: /** @type {const} */ ("zaagtand"), f: 220, ampl: 1 };
  const t = (/** @type {number} */ pos) => metInvoer(tekst(pos), invoer);
  const live = maakLive(t(0.5), { knopen, stap: 1 / 48000 });
  const opzet = liveOpzet(t(0.5), { knopen, stap: 1 / 48000 });
  const vers = (/** @type {number} */ pos) => maakKern(opzet.model(t(pos)), opzet.kernOpties);
  const eerste = vers(0.5); eerste.werkpunt();
  const menger = new Menger(eerste);
  const rijen = opzet.uitgangen.map(() => new Float64Array(600));
  let ergst = 0;
  for (let w = 0; w < 20; w++) {
    const pos = 0.5 + 0.45 * Math.sin(w);
    live.wissel(t(pos), { glijden: 0.008 });
    menger.glijd(vers(pos), 384);
    // Soms komt de volgende stand terwijl de vorige nog overvloeit.
    const n = w % 3 ? 600 : 200;
    const uit = live.verder(n);
    menger.blok(n, rijen);
    opzet.namen.forEach((naam, j) => uit[naam].forEach((x, s) => { ergst = Math.max(ergst, Math.abs(x - rijen[j][s])); }));
  }
  assert.ok(ergst < 1e-9, `verschil ${ergst} V`);
});
