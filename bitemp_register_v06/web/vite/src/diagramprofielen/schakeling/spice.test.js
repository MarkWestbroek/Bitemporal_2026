// spice.test.js — de schakeling als SPICE-netlijst (profiel Schakeling 1.25.0).
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/spice.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { naarSpice, spiceWaarde, leesPins, leesParams, simUitVelden, isPnp } from "./spice.js";
import { leesKicad } from "./kicad/leesKicad.js";
import { kicadNaarCoreModel } from "./kicad/naarCoreModel.js";
import { VOORBEELD_HOOFD, VOORBEELD_FILTER } from "./kicad/voorbeeld.js";

/** Een klein model: onderdelen [id, soort, waarde, data, {nummer: net}] en netten [id, naam, soort]. */
function model(onderdelen, netten) {
  /** @type {Record<string, any>} */
  const E = {};
  for (const [id, naam, soort] of netten) E[id] = { id, naam, elementType: soort || "net", data: {} };
  for (const [id, soort, waarde, data, aan] of onderdelen) {
    E[id] = { id, naam: id, elementType: soort, data: { waarde, ...data } };
    for (const [nummer, net] of Object.entries(aan)) {
      const p = `${id}_p${nummer}`;
      E[p] = { id: p, naam: nummer, elementType: "pootje", data: { randVan: id, nummer } };
      if (net) E[`${p}_d`] = { id: `${p}_d`, elementType: "draad", source: p, target: net };
    }
  }
  return E;
}

test("waarden zoals op een schema worden SPICE-getallen (1M is Meg, niet milli)", () => {
  assert.equal(spiceWaarde("4k7"), "4.7k");
  assert.equal(spiceWaarde("10R"), "10");
  assert.equal(spiceWaarde("4R7"), "4.7");
  assert.equal(spiceWaarde("1M"), "1Meg");
  assert.equal(spiceWaarde("100nF"), "100n");
  assert.equal(spiceWaarde("2µ2"), "2.2u");
  assert.equal(spiceWaarde("10 kΩ"), "10k");
  // Wat achter de waarde staat telt niet mee (1.63.0).
  for (const [w, s] of [["10uF/25V", "10u"], ["100u/25V", "100u"], ["10k RK097N", "10k"], ["10k 1/4W", "10k"], ["4k7/1%", "4.7k"], ["100 5 W", "100"], ["10 ohm", "10"], ["2.2 nF, C0G", "2.2n"]]) assert.equal(spiceWaarde(w), s, w);
  for (const w of ["LM358", "TL072", "{R1}"]) assert.equal(spiceWaarde(w), w);
  assert.deepEqual(leesPins("1=K 2=A"), [["1", "K"], ["2", "A"]]);
  assert.deepEqual(leesParams('type="Q" model="x y" r=10k'), { type: "Q", model: "x y", r: "10k" });
  assert.deepEqual(simUitVelden({ "Sim.Device": { tekst: "D" }, "Sim.Pins": "1=K 2=A", Value: "1N4148" }), { device: "D", pins: "1=K 2=A" });
});

test("ingebouwde modellen: RC-laagdoorlaat met diode, aarde is 0", () => {
  const E = model(
    [
      ["R1", "weerstand", "10k", {}, { 1: "IN", 2: "UIT" }],
      ["C1", "condensator", "100n", {}, { 1: "UIT", 2: "GND" }],
      ["D1", "diode", "1N4148", {}, { 1: "UIT", 2: "GND" }], // KiCad: 1=K 2=A
      ["J1", "stekker", "", {}, { 1: "IN" }],
    ],
    [["IN", "IN"], ["UIT", "UIT"], ["GND", "GND", "aarde"]],
  );
  const { tekst, overgeslagen } = naarSpice(E, { titel: "RC" });
  assert.match(tekst, /^RR1 IN UIT 10k$/m);
  assert.match(tekst, /^CC1 UIT 0 100n$/m);
  assert.match(tekst, /^DD1 0 UIT DSIGNAAL$/m); // anode, kathode
  // Een 1N4148 krijgt sinds 1.55.0 het model van een signaaldiode (diodes.js).
  assert.match(tekst, /^\.model DSIGNAAL D\(is=2\.52n n=1\.752 rs=0\.568 bv=100 ibv=5u\)$/m);
  assert.match(tekst, /\.end\n$/);
  assert.deepEqual(overgeslagen, []); // de stekker zwijgt
});

test("Sim-velden winnen van het ingebouwde model; Sim.Enable=0 slaat over; potmeter met loper", () => {
  const E = model(
    [
      ["Q1", "transistor", "BC547", { sim: { device: "NPN", name: "BC547B", library: "bjt.lib", pins: "1=C 2=B 3=E" } }, { 1: "A", 2: "B", 3: "GND" }],
      ["R2", "weerstand", "1k", { sim: { enable: "0" } }, { 1: "A", 2: "B" }],
      ["RV1", "potmeter", "100k", { sim: { device: "R", type: "POT", params: "r=100k pos=0.25" } }, { 1: "A", 2: "B", 3: "GND" }],
    ],
    [["A", "A"], ["B", "B"], ["GND", "GND", "aarde"]],
  );
  const { tekst, overgeslagen } = naarSpice(E);
  assert.match(tekst, /^QQ1 A B 0 BC547B$/m);
  assert.match(tekst, /^\.include "bjt\.lib"$/m);
  assert.doesNotMatch(tekst, /^RR2 /m);
  assert.equal(overgeslagen[0].naam, "R2");
  assert.match(tekst, /^RRV1_a A B 25000$/m);
  assert.match(tekst, /^RRV1_b B 0 75000$/m);
});

test("een chip met een modeltekst in de definitie wordt een subcircuit, pootjes op nummer", () => {
  const def = { id: "def1", elementType: "onderdeeldefinitie", naam: "MIJNCHIP", data: { simModel: ".subckt MIJNCHIP a b c\nR1 a b 1k\n.ends", sim: { device: "SUBCKT", pins: "3=a 1=b 2=c" } }, compartimenten: [] };
  const E = { ...model([["U1", "ic", "MIJNCHIP", { definitie: { elementId: "def1" } }, { 1: "X", 2: "Y", 3: "GND" }]], [["X", "X"], ["Y", "Y"], ["GND", "GND", "aarde"]]), def1: def };
  const { tekst, kaart } = naarSpice(E);
  assert.match(tekst, /^\.subckt MIJNCHIP a b c$/m);
  assert.match(tekst, /^XU1 0 X Y MIJNCHIP$/m);
  assert.match(kaart.join(" "), /model in de definitie/);
});

test("een chip zonder model wordt overgeslagen, met de reden", () => {
  const E = model([["U2", "ic", "SSI2140", {}, { 1: "X" }]], [["X", "X"]]);
  const { tekst, overgeslagen } = naarSpice(E);
  assert.doesNotMatch(tekst, /U2/);
  assert.equal(overgeslagen[0].naam, "U2");
  assert.match(overgeslagen[0].reden, /geen simulatiemodel/);
});

test("uit een KiCad-schema: netten over de bladpen heen zijn één knoop, aarde is 0", () => {
  const schema = leesKicad(VOORBEELD_HOOFD, { bestandsnaam: "voorbeeld.kicad_sch", leesBlad: () => VOORBEELD_FILTER });
  const { elements } = kicadNaarCoreModel(schema);
  const { tekst } = naarSpice(elements);
  // R1 in het blad "filter": pootje 2 aan GND, pootje 1 via de bladpen IN aan UIT.
  assert.match(tekst, /^RR1 UIT 0 \S+$/m);
  assert.match(tekst, /^RR4 0 UIT \S+$/m);
});

test("een opamp met vier eenheden in één symbool wordt vier ideale opamps; voeding telt niet mee", () => {
  const aan = {};
  const pootjes = [];
  for (const k of [1, 2]) pootjes.push([`IN${k}+`, `P${k}`], [`IN${k}-`, `M${k}`], [`OUT${k}`, `U${k}`]);
  pootjes.push(["V+", "VP"], ["V-", "VM"]);
  const E = model([["U5", "opamp", "TL072", {}, aan]], [...pootjes.map(([, n]) => [n, n])]);
  pootjes.forEach(([naam, net], i) => {
    const p = `U5_q${i}`;
    E[p] = { id: p, naam, elementType: "pootje", data: { randVan: "U5", nummer: String(i + 1) } };
    E[`${p}_d`] = { id: `${p}_d`, elementType: "draad", source: p, target: net };
  });
  const { tekst } = naarSpice(E);
  assert.match(tekst, /^XU5_1 P1 M1 U1 OPAMP_IDEAAL$/m);
  assert.match(tekst, /^XU5_2 P2 M2 U2 OPAMP_IDEAAL$/m);
});

test("een led krijgt het standaardmodel van zijn kleur; een gewone diode niet", async () => {
  const { ledModel } = await import("./spice.js");
  const vt = 0.025852;
  for (const [tekst, kleur, vf] of [["rood", "rood", 1.8], ["LED_Green", "groen", 2.1], ["blauw 5mm", "blauw", 3.0], ["", "rood", 1.8]]) {
    const m = ledModel(tekst);
    assert.equal(m.kleur, kleur);
    assert.equal(m.naam, `LED_${kleur.toUpperCase()}`);
    // Bij 10 mA staat de doorlaatspanning van de kleur over de led (diodevergelijking + serieweerstand).
    const is = Number(/is=([\d.e+-]+)/.exec(m.model)[1]);
    const v = 2 * vt * Math.log(0.01 / is) + 0.01 * 5;
    assert.ok(Math.abs(v - vf) < 0.005, `${kleur}: ${v}`);
    assert.match(m.model, /bv=5/);
  }
});

test("de standaardtransistor slaat door op de basis-emitterovergang; een eigen model niet", async () => {
  const { VOORBEELDEN } = await import("./voorbeelden/schakelingen.js");
  const { EB_DOORSLAG } = await import("./spice.js");
  const mv = VOORBEELDEN.find((v) => v.id === "multivibrator");
  const { tekst, kaart } = naarSpice(mv.elements);
  assert.equal(EB_DOORSLAG, 6);
  assert.match(tekst, /^\.model DEBDOORSLAG D\(is=1e-18 bv=6 ibv=1e-6\)$/m);
  // NPN: anode op de basis, kathode op de emitter (hier aarde); twee transistors, één model.
  assert.equal(tekst.match(/^DT\d_eb N\d+ 0 DEBDOORSLAG$/gm).length, 2);
  assert.equal(tekst.match(/^\.model DEBDOORSLAG/gm).length, 1);
  // De leds van het voorbeeld: rood en groen, elk met hun eigen doorlaatspanning.
  assert.match(tekst, /^\.model LED_ROOD /m);
  assert.match(tekst, /^\.model LED_GROEN /m);
  assert.ok(kaart.some((r) => /led groen, 2\.1 V bij 10 mA/.test(r)));
  assert.doesNotMatch(tekst, /DSTANDAARD/);
});

test("dubbele potmeter: twee potmeters op één stand, één knop, het vermogen per helft (1.35.0)", () => {
  const E = model(
    [["RV1", "dubbelepotmeter", "100k", { vermogen: "0.1 W" }, { 1: "A", 2: "B", 3: "C", 4: "D", 5: "F", 6: "G" }]],
    [["A", "A"], ["B", "B"], ["C", "C"], ["D", "D"], ["F", "F"], ["G", "GND", "aarde"]],
  );
  const { tekst, bedienbaar, grenzen, overgeslagen } = naarSpice(E, { stand: { RV1: { pos: 0.25 } } });
  assert.deepEqual(overgeslagen, []);
  assert.match(tekst, /^RRV1A_a A B 25000$/m);
  assert.match(tekst, /^RRV1A_b B C 75000$/m);
  assert.match(tekst, /^RRV1B_a D F 25000$/m);
  assert.match(tekst, /^RRV1B_b F 0 75000$/m);
  assert.deepEqual(bedienbaar, [{ id: "RV1", naam: "RV1", soort: "potmeter", pos: 0.25 }]);
  assert.deepEqual(grenzen.map((g) => [g.naam, g.max, g.delen.map((d) => `${d.plus}-${d.min}`).join(" ")]), [["vermogen (A)", 0.1, "A-B B-C"], ["vermogen (B)", 0.1, "D-F F-0"]]);
  // Zonder stand staan beide lopers in het midden.
  assert.match(naarSpice(E).tekst, /^RRV1B_a D F 50000$/m);
});

test("PNP herkend aan variant, bibliotheek of typenummer, ook zonder bibliotheek (1.36.2)", () => {
  const aan = { 1: "A", 2: "B", 3: "C" };
  const netten = [["A", "A"], ["B", "B"], ["C", "GND", "aarde"]];
  // Gevonden door SIMSCH: BC557 zonder bibliotheek werd een NPN.
  for (const data of [{}, { symboolVariant: "pnp" }, { bibliotheek: "Device:Q_PNP_EBC" }]) {
    const waarde = data.bibliotheek ? "BC327" : "BC557";
    assert.match(naarSpice(model([["T1", "transistor", waarde, data, aan]], netten)).tekst, /^QT1 A B 0 QPNP$/m, JSON.stringify(data));
  }
  assert.match(naarSpice(model([["T1", "transistor", "BC547", {}, aan]], netten)).tekst, /^QT1 A B 0 QNPN$/m);
  const e = (data) => ({ data });
  assert.equal(isPnp(e({ bibliotheek: "Device:Q_PNP_BEC" }), "x"), true);
  assert.equal(isPnp(e({}), " 2N3906"), true);
  assert.equal(isPnp(e({}), "2N2907A"), true);
  assert.equal(isPnp(e({}), "BC857B"), true);
  assert.equal(isPnp(e({}), "BC337"), false);
  assert.equal(isPnp(e({ bibliotheek: "Device:Q_NPN_CBE" }), "BC557"), false);
  assert.equal(isPnp(e({}), "2N3904"), false);
  assert.equal(isPnp(e({ symboolVariant: "elco" }), ""), false);
});
