// diodes.test.js — een diode op haar typenaam (Schakeling 1.55.0).
// De gedragstest rekent dezelfde netlijst in ngspice en in de live motor.
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/diodes.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { diodeModel, zenerspanning, doorlaatspanning } from "./diodes.js";
import { naarSpice } from "./spice.js";

test("zenerspanning uit de typenaam: de tabellen en de spanning in de naam", () => {
  for (const [naam, volt] of [["1N4728", 3.3], ["1N4733A", 5.1], ["1N4742", 12], ["1N4752", 33], ["1N5221", 2.4], ["1N5231B", 5.1], ["MMSZ5245", 15], ["1N5250", 20],
    ["BZX55C5V1", 5.1], ["BZX79-C12", 12], ["BZX84-B3V3", 3.3], ["BZT52C9V1", 9.1], ["ZPD6.2", 6.2], ["Zener 9V1", 9.1], ["ZENER 12V", 12], ["D_Zener 5V6", 5.6]]) {
    assert.equal(zenerspanning(naam), volt, naam);
  }
  for (const naam of ["1N4148", "1N4001", "1N4727", "1N4753", "1N5220", "1N5817", "BAT41", "5V1", "LM7805", "BZX"]) assert.equal(zenerspanning(naam), null, naam);
});

test("families: signaal, gelijkrichter, Schottky, germanium; onbekend blijft het standaardmodel", () => {
  const fam = (n) => diodeModel([n])?.naam ?? null;
  for (const [naam, f] of [["1N4148", "DSIGNAAL"], ["1N914", "DSIGNAAL"], ["BAV21", "DSIGNAAL"], ["1N4007", "DGELIJKRICHTER"], ["1N5408", "DGELIJKRICHTER"],
    ["BAT41", "DSCHOTTKY"], ["BAT85", "DSCHOTTKY"], ["1N5711", "DSCHOTTKY"], ["1N5817", "DSCHOTTKYGROOT"], ["SS14", "DSCHOTTKYGROOT"],
    ["1N34A", "DGERMANIUM"], ["1N60P", "DGERMANIUM"], ["OA90", "DGERMANIUM"], ["AA119", "DGERMANIUM"], ["1N4733A", "DZENER_5V1"]]) {
    assert.equal(fam(naam), f, naam);
  }
  for (const naam of ["D", "Diode", "1N340", "1N4", "LED", "BY127", ""]) assert.equal(fam(naam), null, naam);
  assert.equal(diodeModel(["", "D_Schottky"])?.naam, "DSCHOTTKY", "ook op de naam in de bibliotheek");
  assert.equal(diodeModel(["1N34A", "D"])?.naam, "DGERMANIUM", "de waarde gaat voor");
  // De spanning bij 1 mA, zoals in de tabel bovenaan diodes.js.
  for (const [naam, volt] of [["1N4148", 0.58], ["1N4001", 0.57], ["BAT41", 0.25], ["1N5817", 0.13], ["1N34A", 0.29]]) {
    assert.ok(Math.abs(doorlaatspanning(diodeModel([naam]).model, 1e-3) - volt) < 0.01, `${naam}: ${doorlaatspanning(diodeModel([naam]).model, 1e-3).toFixed(3)} V`);
  }
});

/** Diodes [id, waarde] elk met de anode aan net A<id> en de kathode aan K<id>. */
function schema(diodes, extra = {}) {
  const E = {};
  for (const [id, waarde] of diodes) {
    for (const k of ["A", "K"]) E[`${k}${id}`] = { id: `${k}${id}`, naam: `${k}${id}`, elementType: "net", data: {} };
    E[id] = { id, naam: id, elementType: "diode", data: { waarde, ...(extra[id] || {}) } };
    for (const [nr, naam, net] of [["1", "K", `K${id}`], ["2", "A", `A${id}`]]) {
      E[`${id}p${nr}`] = { id: `${id}p${nr}`, naam, elementType: "pootje", data: { randVan: id, nummer: nr } };
      E[`${id}d${nr}`] = { id: `${id}d${nr}`, elementType: "draad", source: `${id}p${nr}`, target: net };
    }
  }
  return E;
}

test("de vertaler kiest het model op de typenaam; eigen Sim-velden gaan voor", () => {
  const uit = naarSpice(schema([["D1", "1N34A"], ["D2", "1N4733A"], ["D3", "BY127"], ["D4", "1N4148"]], { D4: { sim: { device: "D", name: "EIGEN" } } }), { titel: "diodes" });
  assert.match(uit.tekst, /^DD1 AD1 KD1 DGERMANIUM$/m);
  assert.match(uit.tekst, /^\.model DGERMANIUM D\(is=2e-7 /m);
  assert.match(uit.tekst, /^DD2 AD2 KD2 DZENER_5V1$/m);
  assert.match(uit.tekst, /^\.model DZENER_5V1 D\(is=1e-14 n=1 rs=2 bv=5\.1 ibv=5m\)$/m);
  assert.match(uit.tekst, /^DD3 AD3 KD3 DSTANDAARD$/m);
  assert.match(uit.tekst, /^DD4 AD4 KD4 EIGEN$/m);
  assert.ok(uit.kaart.some((r) => /D1: germaniumdiode/.test(r)) && uit.kaart.some((r) => /D2: zener 5,1 V/.test(r)));
});

test("germanium knipt eerder af dan silicium, een zener slaat door op haar spanning", async () => {
  // Elke diode via 1k aan 5 V in doorlaat; de zeners via 1k aan 12 V in sper.
  const uit = naarSpice(schema([["D1", "1N4148"], ["D2", "1N34A"], ["D3", "BAT41"], ["D4", "1N4733A"], ["D5", "BZX55C9V1"]]), { titel: "diodes" });
  const net = uit.tekst.replace(/\.end\n$/, ["Vp p 0 DC 5", "Vq q 0 DC 12",
    ...["D1", "D2", "D3"].flatMap((d) => [`R${d} p A${d} 1k`, `V${d} K${d} 0 DC 0`]),
    ...["D4", "D5"].flatMap((d) => [`R${d} q K${d} 1k`, `V${d} A${d} 0 DC 0`]), ".tran 2e-6 1m 0 2e-6", ".end", ""].join("\n"))
    // Zoals simulatie/transient.js: ngspice blijft hangen op een teken buiten ASCII (het streepje in de titel).
    .replace(/[^\x09\x0a\x20-\x7e]/g, "-");
  const knopen = ["AD1", "AD2", "AD3", "KD4", "KD5"];
  const { Simulation } = await import("eecircuit-engine");
  const { maakLive } = await import("./simulatie/live.js");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net);
  const r = await sim.runSim();
  const ng = Object.fromEntries(knopen.map((k) => [k, r.data.find((d) => d.name.toLowerCase() === `v(${k.toLowerCase()})`).values.at(-1)]));
  const kern = maakLive(net, { knopen, stap: 1 / 48000 });
  const u = kern.verder(48);
  assert.equal(kern.teller().nietGeconvergeerd, 0, "live: elk monster een oplossing");
  const live = Object.fromEntries(knopen.map((k) => [k, u[`v(${k.toLowerCase()})`].at(-1)]));
  for (const [m, v] of [["ngspice", ng], ["live", live]]) {
    const tussen = (k, a, b, wat) => assert.ok(v[k] > a && v[k] < b, `${m} ${wat}: ${v[k].toFixed(3)} V`);
    tussen("AD1", 0.62, 0.70, "1N4148 bij ruim 4 mA");
    tussen("AD2", 0.34, 0.40, "1N34A bij ruim 4 mA");
    tussen("AD3", 0.29, 0.34, "BAT41 bij ruim 4 mA");
    tussen("KD4", 5.0, 5.2, "zener 5,1 V");
    tussen("KD5", 8.9, 9.2, "zener 9,1 V");
  }
  for (const k of knopen) assert.ok(Math.abs(ng[k] - live[k]) < 0.005, `${k}: ngspice ${ng[k].toFixed(4)} en live ${live[k].toFixed(4)}`);
});
