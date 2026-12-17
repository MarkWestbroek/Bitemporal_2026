import { test } from "node:test";
import assert from "node:assert/strict";
import { PANELEN, STEM, paneelStand, paneelVoor, waardeBij, waardeTekst } from "./panelen.js";
import { VOORBEELDEN } from "../../diagramprofielen/schakeling/voorbeelden/schakelingen.js";
import { simulatieNetlijst } from "../../diagramprofielen/schakeling/simulatie/transient.js";
import { maakLive } from "../../diagramprofielen/schakeling/simulatie/live.js";
import { meetFrequentie } from "../../diagramprofielen/schakeling/simulatie/ijken.js";

const voorbeeld = (id) => VOORBEELDEN.find((v) => v.id === id);
const onderdelen = (v) => v.diagram.nodes.map((n) => n.elementId);

test("paneel: de stem heeft er een, op naam gevonden, ook met andere id's; de rest van de voorbeelden niet", () => {
  const v = voorbeeld("stem"), p = paneelVoor(v.elements, onderdelen(v));
  assert.equal(p.paneel, STEM);
  assert.equal(v.elements[p.controls.attack].naam, "P1");
  assert.equal(v.elements[v.elements[p.poorten.uit].data.randVan].naam, "UIT");
  for (const ander of VOORBEELDEN) if (ander.id !== "stem") assert.equal(paneelVoor(ander.elements, onderdelen(ander)), null, ander.id);
});

test("paneel: elk front gebruikt bestaande controls en poorten, binnen zijn maat", () => {
  for (const p of PANELEN) for (const f of p.fronts) {
    for (const [id, plek] of Object.entries(f.controls)) assert.ok(p.controls[id] && plek.x < f.breedte && plek.y < f.hoogte, `${f.id}: ${id}`);
    for (const id of Object.keys(f.poorten || {})) assert.ok(p.poorten[id], `${f.id}: ${id}`);
  }
});

test("paneel: waarden met hun eenheid; alleen als het schema is waaraan ze gemeten zijn", () => {
  const { attack, afsnijfrequentie, lfoSnelheid, schaal, decay } = STEM.controls;
  assert.equal(waardeTekst(attack.waarden, 0), "2,3 ms");
  assert.equal(waardeTekst(attack.waarden, 0.5), "542 ms");
  assert.equal(waardeTekst(decay.waarden, 0.5), "2,16 s");
  assert.equal(waardeTekst(afsnijfrequentie.waarden, 0.2), "243 Hz");
  assert.equal(waardeTekst(afsnijfrequentie.waarden, 0.5), "1,09 kHz");
  assert.equal(waardeTekst(lfoSnelheid.waarden, 1), "21,9 Hz");
  assert.equal(waardeTekst(schaal.waarden, 0.5), "0,953 oct/V");
  for (const c of Object.values(STEM.controls)) if (c.waarden) for (let i = 1; i < c.waarden.punten.length; i++) assert.ok(c.waarden.punten[i] > c.waarden.punten[i - 1], c.naam);
  const v = voorbeeld("stem");
  assert.equal(paneelVoor(v.elements, onderdelen(v)).gemeten, true);
  const anders = { ...v.elements, "vb:stem:C2": { ...v.elements["vb:stem:C2"], data: { ...v.elements["vb:stem:C2"].data, waarde: "2.2µ" } } };
  assert.equal(paneelVoor(anders, onderdelen(v)).gemeten, false);
});

test("paneel: rechtsom is meer, bij elke knop van de stem", () => {
  const v = voorbeeld("stem"), { controls } = paneelVoor(v.elements, onderdelen(v));
  const pootje = (n, naam) => n.knoopVan[Object.values(v.elements).find((e) => e.elementType === "pootje" && e.data.randVan === `vb:stem:${naam.split(".")[0]}` && e.naam === naam.split(".")[1])?.id ?? `vb:stem:${naam}`];
  // Speel een noot met deze standen op het paneel en geef het verloop op een knoop.
  const speel = (standen, knoop, { poort = 1, duur = 0.5, cv = 0 } = {}) => {
    const stand = Object.fromEntries(Object.entries(standen).map(([id, x]) => [controls[id], { pos: paneelStand(STEM.controls[id], x) }]));
    const n = simulatieNetlijst(v.elements, { duur: 1, stand });
    const t = n.tekst.replace(/^\.save/m, `VGATE ${pootje(n, "GATE.1")} 0 PULSE(0 15 0.02 1u 1u ${poort} 100)\nVCV ${pootje(n, "CV.1")} 0 DC ${cv}\n.save`);
    const k = pootje(n, knoop);
    return maakLive(t, { knopen: [k], stap: 1 / 48000 }).verder(duur * 48000)[`v(${k.toLowerCase()})`];
  };
  const op = (y, s) => y[Math.round(s * 48000)];
  const hz = (standen, knoop, opties) => meetFrequentie(speel(standen, knoop, opties).slice(4800), 48000);
  // Hoe snel de uitgang beweegt ten opzichte van haar grootte: meer hoge tonen geeft meer.
  const helder = (standen) => { const y = speel({ attack: 0, sustain: 1, ...standen }, "UIT.1").slice(14400); let a = 0, b = 0; for (let i = 1; i < y.length; i++) { a += y[i] ** 2; b += (y[i] - y[i - 1]) ** 2; } return Math.sqrt(b / a); };
  const ENV = "A8.+", laag = 0.2, hoog = 0.8;
  const meer = (naam, f) => { const [a, b] = [f(laag), f(hoog)]; assert.ok(b > a * 1.005, `${naam}: ${a} → ${b}`); };
  // De waarden op het paneel kloppen met de motor, ook tussen twee gemeten punten in.
  const klopt = (id, x, gemeten, marge = 0.03) => { const w = waardeBij(STEM.controls[id].waarden, x); assert.ok(Math.abs(gemeten / w - 1) < marge, `${id} op ${x}: ${w} op het paneel, ${gemeten} gemeten`); };
  const max = (y) => y.reduce((a, b) => Math.max(a, b), -Infinity);
  const tot = (y, s0, f) => (y.slice(Math.round(s0 * 48000)).findIndex(f)) / 48000;
  for (const x of [0.15, 0.6]) {
    let e = speel({ attack: x }, ENV, { duur: 1 }); const top = max(e);
    klopt("attack", x, tot(e, 0.02, (w) => w >= top - 0.005));
    e = speel({ attack: 0, sustain: 1, release: x }, ENV, { poort: 0.5, duur: 3.5 });
    klopt("release", x, tot(e, 0.52, (w) => w < 0.1 * e[Math.round(0.5199 * 48000)]));
    klopt("stemming", x, hz({ stemming: x }, "R71.1"));
    klopt("schaal", x, Math.log2(hz({ schaal: x }, "R71.1", { cv: 1 }) / hz({ schaal: x }, "R71.1")));
    klopt("lfoSnelheid", x, hz({ lfoSnelheid: x }, "A13.uit", { duur: 6 }));
    // De afsnijfrequentie uit de stroom naar het filter: gm = I / 2VT, deler 220 / 10220, C = 2,2 nF.
    const I = (op(speel({ afsnijfrequentie: x }, "R88.1"), 0.1) - op(speel({ afsnijfrequentie: x }, "R88.2"), 0.1)) / 1000;
    klopt("afsnijfrequentie", x, ((I / (2 * 0.02585)) * (220 / 10220)) / (2 * Math.PI * 2.2e-9));
  }
  const e = speel({ attack: 0, decay: 0.15, sustain: 0 }, ENV, { poort: 5, duur: 4.5 }), top = max(e), eind = e.at(-1), t0 = e.indexOf(top) / 48000;
  klopt("decay", 0.15, tot(e, t0, (w) => w < eind + 0.1 * (top - eind)));
  meer("attack", (x) => 10 - op(speel({ attack: x }, ENV, { duur: 0.2 }), 0.15));
  meer("decay", (x) => op(speel({ attack: 0, decay: x, sustain: 0 }, ENV), 0.4));
  meer("sustain", (x) => op(speel({ attack: 0, decay: 0, sustain: x }, ENV), 0.4));
  meer("release", (x) => op(speel({ attack: 0, sustain: 1, release: x }, ENV, { poort: 0.1 }), 0.3));
  meer("cutoff", (x) => helder({ afsnijfrequentie: x }));
  meer("resonantie", (x) => helder({ resonantie: x }));
  meer("LFO-snelheid", (x) => hz({ lfoSnelheid: x }, "A13.uit", { duur: 6 }));
  meer("stemming", (x) => hz({ stemming: x }, "R71.1"));
  meer("schaal", (x) => hz({ schaal: x }, "R71.1", { cv: 1 }) / hz({ schaal: x }, "R71.1"));
});
