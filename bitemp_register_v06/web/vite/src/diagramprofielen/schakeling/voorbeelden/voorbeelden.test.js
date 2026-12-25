// voorbeelden.test.js — de zelf getekende voorbeeldschakelingen: elk is een geldig model van het
// profiel (geen losse pootjes, geen net met één draad), tekent zonder fouten, en heeft de
// netlijst die bij de schakeling hoort.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/voorbeelden/voorbeelden.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { normaliseerErfenis, kopieVoorNormalisatie } from "../../../diagramcore/types/erfenis.js";
import { tekenDiagram, naarSvg } from "../../../diagramcore/tekenaar/index.js";
import { schakelingDiagramType } from "../descriptor.js";
import { controleerNet, controleerPootje, netlijstVan } from "../controle.js";
import { VOORBEELDEN, RUBRIEKEN, voorbeeldModel } from "./schakelingen.js";
import { bouwSchakeling, net, aarde, voeding } from "./bouw.js";
import { SYMBOLEN, icSymbool } from "./symbolen.js";
import { dradenOpVoorkomen, splitsingen } from "../vormen.js";

const dt = kopieVoorNormalisatie(schakelingDiagramType);
assert.deepEqual(normaliseerErfenis(dt), []);
const typen = new Map(dt.elementTypes.map((t) => [t.id, t]));
const leden = (v, naamOfLid) => {
  const netten = netlijstVan(v.elements);
  return (netten.find((n) => n.naam === naamOfLid) || netten.find((n) => n.leden.includes(naamOfLid)))?.leden;
};
const vb = (id) => VOORBEELDEN.find((v) => v.id === id);

test("elk symbool hoort bij een bestaand elementtype en heeft pootjes met een eigen nummer", () => {
  for (const [naam, s] of Object.entries({ ...SYMBOLEN, ic: icSymbool("ic", { links: [["A", "1"]], rechts: [["B", "2"]] }) })) {
    assert.ok(typen.has(s.type), `${naam}: type ${s.type}`);
    const nummers = s.pennen.map((p) => p[1]);
    assert.equal(new Set(nummers).size, nummers.length, naam);
    assert.ok(s.pennen.length >= 1, naam);
  }
});

test("achtendertig voorbeelden in negen rubrieken; elk een geldig model zonder waarschuwingen", () => {
  assert.equal(VOORBEELDEN.length, 38);
  assert.deepEqual([...new Set(VOORBEELDEN.map((v) => v.rubriek))], RUBRIEKEN);
  for (const v of VOORBEELDEN) {
    const ctx = { elements: v.elements };
    for (const e of Object.values(v.elements)) {
      const et = typen.get(e.elementType);
      assert.ok(et, `${v.id}: onbekend type ${e.elementType}`);
      if (e.elementType === "pootje") assert.deepEqual(controleerPootje(e, ctx), [], `${v.id}: ${e.id}`);
      if (["net", "aarde", "voeding"].includes(e.elementType)) assert.deepEqual(controleerNet(e, ctx), [], `${v.id}: ${e.id}`);
      // Een draad loopt van een pootje naar een net.
      if (e.elementType === "draad") {
        assert.equal(v.elements[e.source]?.elementType, "pootje", e.id);
        assert.ok(["net", "aarde", "voeding"].includes(v.elements[e.target]?.elementType), e.id);
      }
    }
    for (const d of [v.diagram, ...(v.binnen || [])]) {
      const ids = new Set(d.nodes.map((n) => n.nodeId ?? n.elementId));
      for (const n of d.nodes) assert.ok(v.elements[n.elementId], `${d.id}: ${n.elementId}`);
      for (const [draad, paar] of Object.entries(d.connectorVoorkomens)) assert.ok(v.elements[draad] && ids.has(paar.bronNodeId) && ids.has(paar.doelNodeId), `${d.id}: ${draad}`);
    }
  }
});

test("elk voorbeeld tekent zonder fouten, met de namen en waarden in beeld", () => {
  for (const v of VOORBEELDEN) {
    let svg = "";
    for (const d of [v.diagram, ...(v.binnen || [])]) {
      const uit = tekenDiagram({ diagram: d, elements: v.elements, descriptor: dt, thema: "light", controleer: true });
      assert.deepEqual(uit.fouten || [], [], d.id);
      svg += naarSvg(uit.boom);
    }
    for (const e of Object.values(v.elements)) {
      if (e.data?.symbool && e.naam) assert.ok(svg.includes(`>${e.naam}<`), `${v.id}: naam ${e.naam}`);
    }
  }
});

test("de netlijsten kloppen met de schakeling", () => {
  // Spanningsdeler: het middelpunt verbindt beide weerstanden en de uitgang.
  assert.deepEqual(leden(vb("spanningsdeler"), "R1:2"), ["R1:2", "R2:1", "UIT:1"]);
  assert.deepEqual(leden(vb("spanningsdeler"), "GND"), ["R2:2"].sort());
  // Transistorversterker: de basis hangt aan de deler en de ingangscondensator.
  assert.deepEqual(leden(vb("transistorversterker"), "T1:1"), ["C1:2", "R1:2", "R2:1", "T1:1"]);
  assert.deepEqual(leden(vb("transistorversterker"), "GND"), ["C3:2", "R2:2", "R4:2"]);
  // Multivibrator: kruislings gekoppeld — de collector van de een via een condensator naar de basis van de ander.
  assert.deepEqual(leden(vb("multivibrator"), "T2:1"), ["C1:2", "R2:2", "T2:1"]);
  assert.deepEqual(leden(vb("multivibrator"), "T1:1"), ["C2:2", "R3:2", "T1:1"]);
  // De led zit tussen de collectorweerstand en de collector: anode aan R1, kathode aan T1.
  assert.deepEqual(leden(vb("multivibrator"), "T1:2"), ["C1:1", "D1:2", "T1:2"]);
  assert.deepEqual(leden(vb("multivibrator"), "D1:1"), ["D1:1", "R1:2"]);
  assert.deepEqual(leden(vb("multivibrator"), "D2:1"), ["D2:1", "R4:2"]);
  // Inverterende versterker: het virtuele aardpunt.
  assert.deepEqual(leden(vb("opamp-inverterend"), "U1:2"), ["R1:2", "R2:1", "U1:2"]);
  // Cascode: de kathode van de bovenste triode aan de anode van de onderste.
  assert.deepEqual(leden(vb("cascode"), "V1b:3"), ["V1a:1", "V1b:3"]);
  // EL34: anode naar de uitgangstrafo, schermrooster via R3 naar de hoogspanning.
  assert.deepEqual(leden(vb("eindtrap-el34"), "V1:3"), ["TR1:2", "V1:3"]);
  assert.deepEqual(leden(vb("eindtrap-el34"), "+300V"), ["R3:2", "TR1:1"]);
  // Buizenvoeding: beide anoden aan de trafo, de middenaftakking aan aarde.
  assert.deepEqual(leden(vb("buizenvoeding"), "GND"), ["C1:2", "C2:2", "TR1:4"]);
  assert.deepEqual(leden(vb("buizenvoeding"), "B+"), ["B+:1", "C2:1", "R1:2"]);
  // 555: drempel en trigger aan elkaar, aan de condensator.
  assert.deepEqual(leden(vb("ne555-astabiel"), "U1:2"), ["C1:1", "R2:2", "U1:2", "U1:6"]);
  assert.deepEqual(leden(vb("ne555-astabiel"), "+9V"), ["R1:1", "U1:4", "U1:8"]);
});

test("gelijkwaardige pootjes: weerstand en gewone condensator wel, elco, diode en transistor niet", () => {
  const v = vb("transistorversterker");
  const groep = (ref) => Object.values(v.elements).filter((e) => e.elementType === "pootje" && e.data.randVan === `vb:transistorversterker:${ref}`).map((e) => e.data.uitwisselbaar);
  assert.deepEqual(groep("R1"), ["a", "a"]);
  assert.deepEqual(groep("C1"), ["a", "a"]);
  assert.deepEqual(groep("C3"), [undefined, undefined]);
  assert.deepEqual(groep("T1"), [undefined, undefined, undefined]);
});

test("de bouwer: draaien en spiegelen verplaatst de pootjes; fouten in de beschrijving worden gemeld", () => {
  const pootje = (rot, spiegel) => {
    const s = bouwSchakeling({ id: "t", naam: "t", onderdelen: [["T1", "npn", "", 10, 10, { rot, spiegel }], ["R1", "weerstand", "", 30, 30]], netten: [] });
    const host = s.diagram.nodes.find((n) => n.elementId === "vb:t:T1");
    const basis = s.diagram.nodes.find((n) => n.elementId === "vb:t:T1.1");
    return [Math.round(host.position.x + basis.position.x + 3), Math.round(host.position.y + basis.position.y + 3)];
  };
  assert.deepEqual(pootje(0, false), [70, 100], "basis links");
  assert.deepEqual(pootje(0, true), [130, 100], "gespiegeld: basis rechts");
  assert.deepEqual(pootje(90, false), [100, 70], "kwartslag: basis boven");
  assert.deepEqual(pootje(180, false), [130, 100]);
  const basis = { id: "t", naam: "t", onderdelen: [["R1", "weerstand", "1k", 10, 10], ["R2", "weerstand", "1k", 20, 10]] };
  assert.throws(() => bouwSchakeling({ ...basis, netten: [net("", [15, 10], "R1.2", "R9.1")] }), /onbekend pootje R9.1/);
  assert.throws(() => bouwSchakeling({ ...basis, netten: [aarde("R1.1"), voeding("+5V", "R1.1")] }), /hangt al aan een net/);
  assert.throws(() => bouwSchakeling({ ...basis, onderdelen: [["R1", "zoemer", "", 0, 0]], netten: [] }), /onbekend symbool/);
});

test("subschakeling: het blokschema opent de binnenkant; de poorten verbinden buiten en binnen", () => {
  const v = vb("buizenversterker");
  assert.equal(v.binnen.length, 4);
  const blokken = Object.values(v.elements).filter((e) => e.elementType === "subschakeling");
  assert.deepEqual(blokken.map((b) => b.naam), ["Voorversterker", "Toonregeling", "Eindtrap", "Voeding"]);
  // Elk blok wijst naar zijn binnendiagram.
  for (const b of blokken) assert.ok(v.binnen.some((d) => d.id === b.data.gedragDiagramId), b.naam);
  // De poort UIT van de voorversterker staat buiten op het blok en binnen los op het diagram.
  const uit = "vb:buizenversterker:Voorversterker.UIT";
  assert.ok(v.diagram.nodes.some((n) => n.elementId === uit));
  assert.ok(v.binnen[0].nodes.some((n) => n.elementId === uit));
  assert.ok(v.elements[`${uit}:d`] && v.elements[`${uit}:in`], "een draad buiten en een draad binnen");
  // De netlijst loopt door de blokken heen: van de voorversterker naar de toonregeling, van de loper
  // van Volume naar de eindtrap, en van de uitgangstrafo naar de luidspreker op het blokschema.
  assert.deepEqual(leden(v, "C4:2"), ["C31:1", "C4:2", "R31:1", "R7:1"]);
  assert.deepEqual(leden(v, "C11:1"), ["C11:1", "P5:3"]);
  assert.deepEqual(leden(v, "LS1:1"), ["LS1:1", "TR11:3"]);
  assert.deepEqual(leden(v, "B+"), ["C22:1", "R13:2", "R21:2", "R6:2", "TR11:1"].sort());
  assert.deepEqual(leden(v, "GND"), ["C12:2", "C21:2", "C22:2", "C2:2", "C5:2", "C6:2", "LS1:2", "P1:1", "P3:1", "P5:1", "R11:2", "R12:2", "R2:2", "R3:2", "R5:2", "R7:2", "TR11:4", "TR21:4"].sort());
  assert.equal(Object.values(v.elements).filter((e) => e.elementType === "aarde").length, 1, "één aarde voor het hele toestel");
});

test("alle voorbeelden samen: één model met de rubrieken als mappen", () => {
  const m = voorbeeldModel();
  assert.equal(Object.keys(m.diagrams).length, 50);
  assert.deepEqual(m.mappen.map((x) => x.naam), RUBRIEKEN);
  assert.equal(m.mappen.reduce((n, x) => n + x.diagrammen.length, 0), 50);
  // Geen botsende id's tussen de voorbeelden.
  assert.equal(Object.keys(m.elements).length, VOORBEELDEN.reduce((n, v) => n + Object.keys(v.elements).length, 0));
});

test("elk voorbeeld gaat naar KiCad: stand en symboolvariant staan op het onderdeel (1.32.1)", async () => {
  const { exporteerKicad } = await import("../kicad/naarKicad.js");
  for (const v of VOORBEELDEN) {
    const uit = exporteerKicad({ elements: v.elements, diagrams: { [v.diagram.id]: v.diagram } }, v.diagram.id);
    // De buizenversterker en twee pedalen bestaan uit blokken met een binnenkant op een ander diagram: zonder die
    // diagrammen erbij gaan de blokken niet mee (met: zie de test hieronder). Al het andere zonder
    // één melding, dus ook met dezelfde netlijst als het model.
    if (v.binnen) assert.match(uit.diagnostiek.map((d) => d.tekst).join(" "), new RegExp(Object.values(v.elements).filter((e) => e.elementType === "subschakeling").map((e) => e.naam).join(", ")));
    else assert.deepEqual(uit.diagnostiek, [], `${v.id}: ${JSON.stringify(uit.diagnostiek)}`);
  }
  // De variant bepaalt het symbool: een elco is geen gewone condensator, een IC heeft zijn eigen pootjes.
  const tekst = (id) => exporteerKicad({ elements: vb(id).elements, diagrams: { [vb(id).diagram.id]: vb(id).diagram } }, vb(id).diagram.id).tekst;
  assert.match(tekst("transistorversterker"), /"Omnium:sym_elco"/);
  assert.match(tekst("transistorversterker"), /"Omnium:sym_npn"|"Omnium:transistor"/);
  assert.match(tekst("ne555-astabiel"), /"Omnium:sym_ne555"/);
  // Vier takken in één punt (C1, T1, R1 en R2 op de basis): daar hoort een stip.
  assert.ok((tekst("transistorversterker").match(/\(junction/g) || []).length >= 1);
  const c3 = vb("transistorversterker").elements["vb:transistorversterker:C3"];
  assert.deepEqual([c3.data.stand, c3.data.symboolVariant], [{ rot: 90, spiegel: false }, "elco"]);
});

test("blokken gaan naar KiCad: een bladsymbool per blok, de binnenkant als eigen bestand (1.34.0)", async () => {
  const { exporteerBlokkenKicad, heeftBlokken } = await import("../kicad/naarKicad.js");
  const { leesKicad } = await import("../kicad/leesKicad.js");
  const m = voorbeeldModel();
  const id = vb("buizenversterker").diagram.id;
  assert.equal(heeftBlokken(m, id), true);
  assert.equal(heeftBlokken(m, vb("triodetrap").diagram.id), false);
  const uit = exporteerBlokkenKicad(m, id);
  // Geen melding: ook de netlijst over alle bladen heen is die van het model.
  assert.deepEqual(uit.diagnostiek, []);
  // Vijf bladen, en het model van de ECC83 als bibliotheek naast de voorversterker (1.39.0).
  assert.equal(uit.bestanden.filter((b) => b.naam.endsWith(".kicad_sch")).length, 5);
  assert.deepEqual(uit.bestanden.filter((b) => !b.naam.endsWith(".kicad_sch")).map((b) => b.naam), ["ECC83.lib", "EL34.lib", "OT5K8.lib", "NT300.lib", "GZ34.lib"]);
  const [hoofd, voor] = uit.bestanden;
  assert.equal((hoofd.tekst.match(/\(sheet\b/g) || []).length, 4);
  assert.match(hoofd.tekst, /"Sheetfile" "Voorversterker_binnenkant_\.kicad_sch"/);
  assert.match(hoofd.tekst, /\(pin "UIT" passive/);
  // Binnen is de poort een hiërarchisch label met dezelfde naam.
  assert.match(voor.tekst, /\(hierarchical_label "IN"/);
  assert.match(voor.tekst, /\(hierarchical_label "UIT"/);
  // De onderdelen binnen staan op het pad van hun blok, en geen uuid of referentie komt twee keer voor.
  const pad = /\(path "(\/[0-9a-f-]+\/[0-9a-f-]+)"/.exec(voor.tekst)?.[1];
  assert.ok(pad && pad.startsWith(`/${/\(uuid "([^"]+)"/.exec(hoofd.tekst)?.[1]}/`));
  const alle = (re) => uit.bestanden.flatMap((b) => b.tekst.match(re) || []);
  for (const re of [/\(uuid "[^"]+"\)/g, /\(reference "[^"]+"\)/g]) assert.equal(new Set(alle(re)).size, alle(re).length);
  // Terug te lezen als één schema met vijf bladen.
  const perNaam = new Map(uit.bestanden.map((b) => [b.naam, b.tekst]));
  const terug = leesKicad(hoofd.tekst, { bestandsnaam: hoofd.naam, leesBlad: (n) => perNaam.get(n) ?? null });
  assert.equal(terug.bladen.length, 5);
});

test("een aardesymbool midden op een draad krijgt een draadeinde: KiCad hangt een pen niet aan het midden (1.34.0)", async () => {
  const { exporteerKicad } = await import("../kicad/naarKicad.js");
  const v = vb("triodetrap");
  const tekst = exporteerKicad({ elements: v.elements, diagrams: { [v.diagram.id]: v.diagram } }, v.diagram.id).tekst;
  // Het aardesymbool staat op een doorgaande draad: op zijn plek eindigt nu een draadstuk.
  const aarde = /\(lib_id "Omnium:aarde"\)\s*\(at ([\d.]+) ([\d.]+)/.exec(tekst);
  assert.ok(aarde);
  const einden = [...tekst.matchAll(/\(pts \(xy ([\d.]+) ([\d.]+)\) \(xy ([\d.]+) ([\d.]+)\)/g)].flatMap((x) => [`${x[1]},${x[2]}`, `${x[3]},${x[4]}`]);
  assert.ok(einden.includes(`${aarde[1]},${aarde[2]}`));
});

test("de triodetrap rekent: V1 is het subcircuit ECC83 uit zijn definitie, B+ heet +250V (1.39.0)", async () => {
  const { simulatieNetlijst } = await import("../simulatie/transient.js");
  const v = vb("triodetrap");
  const def = v.elements[v.elements["vb:triodetrap:V1"].data.definitie.elementId];
  assert.equal(def.elementType, "onderdeeldefinitie");
  assert.equal(def.naam, "ECC83");
  const n = simulatieNetlijst(v.elements, { duur: 0.06 });
  assert.match(n.tekst, /^XV1 \S+ \S+ \S+ ECC83$/m);
  assert.match(n.tekst, /^\.subckt ECC83 A G K$/m);
  assert.match(n.tekst, /^Vvoed_\S+ \S+ 0 DC 250$/m);
  assert.ok(!n.overgeslagen.some((o) => /V1/.test(o.naam)), JSON.stringify(n.overgeslagen));
  // A, G en K liggen aan anode-, rooster- en kathodenet.
  const [, a, g, k] = /^XV1 (\S+) (\S+) (\S+) ECC83$/m.exec(n.tekst);
  assert.equal(new Set([a, g, k]).size, 3);
});

test("in het blokschema heeft de voorversterker dezelfde ECC83 en hangt hij aan het gedeelde B+", () => {
  const v = vb("buizenversterker");
  for (const helft of ["V1a", "V1b"]) assert.equal(v.elements[v.elements[`vb:buizenversterker-voorversterker:${helft}`].data.definitie.elementId]?.naam, "ECC83");
  const namen = new Set(Object.values(v.elements).filter((e) => e.elementType === "voeding" || e.elementType === "net").map((e) => e.naam));
  assert.ok(!namen.has("+250V"));
});

test("ngspice: de triodetrap staat op 170 V in rust en versterkt ongeveer 58 keer (1.39.0, ijkpunt SIMSCH)", async () => {
  const { naarSpice } = await import("../spice.js");
  const { Simulation } = await import("eecircuit-engine");
  const v = vb("triodetrap");
  const n = naarSpice(v.elements, { titel: "triodetrap" });
  const k = (ref) => n.knoopVan[`vb:triodetrap:${ref}`];
  const net = n.tekst
    .replace(/\.end\n$/, `VB ${k("R1.1")} 0 DC 250\nVIN ${k("IN.1")} 0 SIN(0 0.1 1k)\nRL ${k("UIT.1")} 0 1Meg\n.tran 10u 60m 40m\n.end\n`)
    .replace(/[^\x09\x0a\x20-\x7e]/g, "-");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net);
  const r = await sim.runSim();
  const w = (nm) => r.data.find((d) => d.name.toLowerCase() === `v(${nm.toLowerCase()})`).values;
  const uit = w(k("UIT.1"));
  const anode = w(k("V1.1"));
  const gem = anode.reduce((s, x) => s + x, 0) / anode.length;
  const keer = (Math.max(...uit) - Math.min(...uit)) / 0.2;
  assert.ok(gem > 165 && gem < 175, `anode in rust ${gem.toFixed(1)} V`);
  assert.ok(keer > 50 && keer < 65, `${keer.toFixed(1)} keer`);
});

test("live: de triodetrap geeft dezelfde 170 V en 58 keer als ngspice (1.39.0)", async () => {
  const { naarSpice } = await import("../spice.js");
  const { maakLive } = await import("../simulatie/live.js");
  const v = vb("triodetrap");
  const n = naarSpice(v.elements, { titel: "triodetrap" });
  const k = (ref) => n.knoopVan[`vb:triodetrap:${ref}`];
  const net = n.tekst
    .replace(/\.end\n$/, `VB ${k("R1.1")} 0 DC 250\nVIN ${k("IN.1")} 0 SIN(0 0.1 1k)\nRL ${k("UIT.1")} 0 1Meg\n.tran 1e-4 0.3\n.end\n`)
    .replace(/[^\x09\x0a\x20-\x7e]/g, "-");
  const live = maakLive(net, { knopen: [k("UIT.1"), k("V1.1")], stap: 1 / 48000 });
  const r = live.verder(Math.round(0.3 * 48000));
  const uit = r[`v(${k("UIT.1").toLowerCase()})`].slice(-4800);
  const anode = r[`v(${k("V1.1").toLowerCase()})`].slice(-4800);
  const gem = anode.reduce((s, x) => s + x, 0) / anode.length;
  const keer = (Math.max(...uit) - Math.min(...uit)) / 0.2;
  assert.ok(gem > 165 && gem < 175, `anode in rust ${gem.toFixed(1)} V`);
  assert.ok(keer > 50 && keer < 65, `${keer.toFixed(1)} keer`);
});

/** Een voorbeeld doorgerekend in ngspice: de laatste 20 ms, met een sinus van 1 kHz op `op`. */
async function reken(id, { duur, op = null, top = 0, stap = "50u" }) {
  const { simulatieNetlijst } = await import("../simulatie/transient.js");
  const { Simulation } = await import("eecircuit-engine");
  const n = simulatieNetlijst(vb(id).elements, { duur });
  assert.deepEqual(n.overgeslagen, []);
  const net = n.tekst.replace(/^\.tran.*$/m, `.tran ${stap} ${duur} ${duur - 0.02} ${stap}`).replace(/\.end\n$/, `${op ? `VINP ${n.knoopVan[op]} 0 SIN(0 ${top} 1k)\n` : ""}.end\n`);
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(net);
  const r = await sim.runSim();
  const golf = (pootje) => r.data.find((d) => d.name.toLowerCase() === `v(${n.knoopVan[pootje].toLowerCase()})`).values;
  const t = r.data.find((d) => d.name === "time").values;
  const gem = (x) => x.reduce((s, y, i) => (i ? s + ((y + x[i - 1]) / 2) * (t[i] - t[i - 1]) : 0), 0) / (t.at(-1) - t[0]);
  return { golf, gem, eff: (a, b) => { const x = golf(a), y = golf(b); return Math.sqrt(gem(x.map((v, i) => (v - y[i]) ** 2))); } };
}
const tussen = (x, laag, hoog, wat) => assert.ok(x > laag && x < hoog, `${wat}: ${x.toFixed(2)}`);

test("ngspice: het model van de EL34 klopt met het gegevensblad (250 V, −13,5 V; 1.41.0)", async () => {
  const { EL34 } = await import("./eindtrap.js");
  const { Simulation } = await import("eecircuit-engine");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(`el34\n${EL34.simModel}\nVAA a 0 250\nVG2 g2 0 250\nVG g 0 -13.5\nX1 a g 0 g2 EL34\n.tran 10u 1m\n.end\n`);
  const r = await sim.runSim();
  const mA = (naam) => -1000 * r.data.find((d) => d.name.toLowerCase() === `i(${naam})`).values.at(-1);
  tussen(mA("vaa"), 97, 103, "anodestroom (blad 100 mA)");
  tussen(mA("vg2"), 14, 16, "schermroosterstroom (blad 14,9 mA)");
});

test("ngspice: de voeding levert onbelast ongeveer 415 V, de eindtrap ongeveer 4 W (1.41.0)", async () => {
  const voeding = await reken("buizenvoeding", { duur: 1.5 });
  tussen(voeding.gem(voeding.golf("vb:buizenvoeding:V1.8")), 400, 430, "kathode van de GZ34");
  const e = await reken("eindtrap-el34", { duur: 0.42, op: "vb:eindtrap-el34:IN.1", top: 8 });
  tussen(e.gem(e.golf("vb:eindtrap-el34:V1.8")), 20, 25, "kathode van de EL34");
  tussen(e.eff("vb:eindtrap-el34:LS1.1", "vb:eindtrap-el34:LS1.2") ** 2 / 8, 3, 5, "vermogen");
});

test("ngspice: de hele buizenversterker rekent vanaf het lichtnet, met alle knoppen halverwege (1.42.0)", async () => {
  const e = await reken("buizenversterker", { duur: 2.5, op: "vb:buizenversterker:IN.1", top: 0.05 });
  tussen(e.gem(e.golf("vb:buizenversterker-eindtrap:R13.2")), 285, 320, "B+");
  tussen(e.gem(e.golf("vb:buizenversterker-voorversterker:V1b.1")), 150, 195, "anode van de tweede triode");
  const ls = e.golf("vb:buizenversterker:LS1.1"), g = e.gem(ls);
  tussen(Math.sqrt(e.gem(ls.map((x) => (x - g) ** 2))), 2, 4, "luidspreker");
});

test("live: Drive, Volume en de toonregeling doen wat erop staat, en zonder signaal bromt het toestel niet (1.42.0)", async () => {
  const { simulatieNetlijst } = await import("../simulatie/transient.js");
  const { maakLive } = await import("../simulatie/live.js");
  const v = vb("buizenversterker");
  const knop = (functie) => Object.values(v.elements).find((e) => e.data?.functie === functie).id;
  /** Effectieve waarde (zonder gelijkspanning) op de luidspreker, bij `top` volt van `f` hertz op IN. */
  const luid = (top, f, standen = {}) => {
    const n = simulatieNetlijst(v.elements, { duur: 1.4, stand: Object.fromEntries(Object.entries(standen).map(([k, pos]) => [knop(k), { pos }])) });
    assert.deepEqual(n.bedienbaar.map((b) => b.naam), ["P1", "P2", "P3", "P4", "P5"]);
    const k = n.knoopVan["vb:buizenversterker:LS1.1"];
    const live = maakLive(n.tekst.replace(/\.end\n$/, `VINP ${n.knoopVan["vb:buizenversterker:IN.1"]} 0 SIN(0 ${top} ${f})\n.end\n`), { knopen: [k], stap: 1 / 48000 });
    live.verder(62400);
    const x = Array.from(live.verder(4800)[`v(${k.toLowerCase()})`]);
    const g = x.reduce((s, y) => s + y, 0) / x.length;
    return Math.sqrt(x.reduce((s, y) => s + (y - g) ** 2, 0) / x.length);
  };
  const midden = luid(0.01, 500);
  // Met de luidspreker van 1.59.0 is de brom 0,075 V (met de weerstand van 8 Ω 0,017 V): bij 100 Hz ligt hij
  // dicht bij de resonantie van de conus, waar de impedantie hoog is. In vermogen blijft het verwaarloosbaar.
  assert.ok(luid(0, 500) < 0.1, "brom");
  for (const functie of ["drive", "volume"]) {
    assert.ok(luid(0.01, 500, { [functie]: 1 }) > 1.3 * midden, `${functie} open`);
    assert.ok(luid(0.01, 500, { [functie]: 0 }) < 0.1 * midden + 0.05, `${functie} dicht`);
  }
  for (const [functie, f] of [["bas", 80], ["midden", 500], ["hoog", 5000]]) {
    const [dicht, open] = [luid(0.01, f, { [functie]: 0 }), luid(0.01, f, { [functie]: 1 })];
    assert.ok(open > 1.8 * dicht, `${functie}: ${dicht.toFixed(3)} → ${open.toFixed(3)} V`);
  }
});

test("elke verwijzing naar een definitie noemt het profiel schakeling05 en een bestaande definitie (23-12)", () => {
  let n = 0;
  for (const v of VOORBEELDEN) for (const e of Object.values(v.elements)) {
    const d = e.data?.definitie;
    if (!d) continue;
    n += 1;
    assert.equal(d.profielId, "schakeling05", e.id);
    assert.equal(v.elements[d.elementId]?.elementType, "onderdeeldefinitie", e.id);
  }
  assert.ok(n > 30, `${n} verwijzingen`);
});

// ── Gitaarpedalen (1.52.0; de rubriek heet sinds 1.58.0 Gitaar en effecten) ───────────────────────────────────────────────

/** Een pedaal live doorgerekend: de effectieve waarde (zonder gelijkspanning) op UIT. */
async function pedaalLive(id, top, f, standen = {}) {
  const { simulatieNetlijst } = await import("../simulatie/transient.js");
  const { maakLive } = await import("../simulatie/live.js");
  const v = vb(id);
  const knop = (functie) => Object.values(v.elements).find((e) => e.data?.functie === functie).id;
  const n = simulatieNetlijst(v.elements, { duur: 1, stand: Object.fromEntries(Object.entries(standen).map(([k, pos]) => [knop(k), { pos }])) });
  assert.deepEqual(n.overgeslagen, []);
  const k = n.knoopVan[`vb:${id}:UIT.1`];
  const live = maakLive(n.tekst.replace(/\.end\n$/, `VINP ${n.knoopVan[`vb:${id}:IN.1`]} 0 SIN(0 ${top} ${f})\n.end\n`), { knopen: [k], stap: 1 / 48000 });
  live.verder(38400);
  const x = Array.from(live.verder(9600)[`v(${k.toLowerCase()})`]);
  const g = x.reduce((s, y) => s + y, 0) / x.length;
  return Math.sqrt(x.reduce((s, y) => s + (y - g) ** 2, 0) / x.length);
}

test("ngspice en live geven voor elk pedaal hetzelfde signaal op UIT (1.52.0)", async () => {
  for (const id of ["tube-screamer", "big-muff", "wah"]) {
    const e = await reken(id, { duur: 0.8, op: `vb:${id}:IN.1`, top: 0.1, stap: "10u" }); // 50 µs is te grof voor de knippende flanken (7 % ernaast)
    const x = e.golf(`vb:${id}:UIT.1`), g = e.gem(x);
    const ng = Math.sqrt(e.gem(x.map((y) => (y - g) ** 2))), live = await pedaalLive(id, 0.1, 1000);
    assert.ok(ng > 0.01 && Math.abs(live / ng - 1) < 0.03, `${id}: ngspice ${ng.toFixed(4)}, live ${live.toFixed(4)}`);
  }
});

test("de Tube Screamer knipt zacht: Drive versterkt een zwak signaal, een sterk signaal nauwelijks (1.52.0)", async () => {
  const id = "tube-screamer";
  const zwak = (await pedaalLive(id, 0.002, 1000, { drive: 1 })) / (await pedaalLive(id, 0.002, 1000, { drive: 0 }));
  const sterk = (await pedaalLive(id, 0.2, 1000, { drive: 1 })) / (await pedaalLive(id, 0.2, 1000, { drive: 0 }));
  assert.ok(zwak > 5 && sterk < 1.5, `zwak ${zwak.toFixed(1)}×, sterk ${sterk.toFixed(2)}×`);
  assert.ok((await pedaalLive(id, 0.1, 3000, { tone: 1 })) > 3 * (await pedaalLive(id, 0.1, 3000, { tone: 0 })), "Tone");
  assert.ok((await pedaalLive(id, 0.1, 1000, { level: 0 })) < 0.002, "Level dicht");
});

test("de Big Muff houdt een toon vast: vijftig keer zachter in is hooguit drie keer zachter uit (1.52.0)", async () => {
  const id = "big-muff";
  const [hard, zacht] = [await pedaalLive(id, 0.1, 440, { sustain: 1 }), await pedaalLive(id, 0.002, 440, { sustain: 1 })];
  assert.ok(hard / zacht < 3, `${hard.toFixed(3)} tegen ${zacht.toFixed(3)} V`);
  // Tone: laag aan de ene kant, hoog aan de andere.
  assert.ok((await pedaalLive(id, 0.1, 100, { tone: 0 })) > 2 * (await pedaalLive(id, 0.1, 100, { tone: 1 })), "laag");
  assert.ok((await pedaalLive(id, 0.1, 4000, { tone: 1 })) > 2 * (await pedaalLive(id, 0.1, 4000, { tone: 0 })), "hoog");
  assert.ok((await pedaalLive(id, 0.1, 440, { volume: 0 })) < 0.002, "Volume dicht");
});

test("de wah schuift zijn piek van ongeveer 450 Hz (hiel) naar ongeveer 2,2 kHz (teen) (1.52.0)", async () => {
  const piek = async (pos) => {
    let beste = [0, 0];
    for (const f of [300, 450, 650, 1000, 1500, 2200, 3200]) {
      const u = await pedaalLive("wah", 0.01, f, { pedaal: pos });
      if (u > beste[1]) beste = [f, u];
    }
    return beste[0];
  };
  assert.equal(await piek(0), 450);
  assert.equal(await piek(1), 2200);
});

test("in een net met een poort staan de stippen op de aftakkingen (1.52.0)", () => {
  const v = vb("tube-screamer"), d = v.binnen[1];
  const element = Object.values(v.elements).find((e) => e.id === v.elements["vb:tube-screamer:Overdrive.UIT:in"].target);
  const node = d.nodes.find((n) => n.elementId === element.id);
  const draden = dradenOpVoorkomen({ element, diagram: d, elementen: v.elements, node, maat: { w: node.size.width, h: node.size.height } });
  // D1, D2, P1 en zijn loper takken af van de verticale draad; op het punt zelf komt de opamp erbij.
  assert.deepEqual([splitsingen(draden)?.stippen.length, splitsingen(draden)?.opPunt], [4, true]);
});

// ── Veergalm (1.56.0) ────────────────────────────────────────────────────

/** De veergalm live: de effectieve waarde op `meet` in vensters van milliseconden, met `bron` op IN. */
async function galmLive(bron, standen, vensters, meet = "UIT.1") {
  const { simulatieNetlijst } = await import("../simulatie/transient.js");
  const { maakLive } = await import("../simulatie/live.js");
  const v = vb("veergalm");
  const knop = (functie) => Object.values(v.elements).find((e) => e.data?.functie === functie).id;
  const n = simulatieNetlijst(v.elements, { duur: 1.2, stand: Object.fromEntries(Object.entries(standen).map(([k, pos]) => [knop(k), { pos }])) });
  assert.deepEqual(n.overgeslagen, []);
  const k = n.knoopVan[`vb:veergalm:${meet}`];
  const live = maakLive(n.tekst.replace(/\.end\n$/, `VINP ${n.knoopVan["vb:veergalm:IN.1"]} 0 ${bron}\n.end\n`), { knopen: [k], stap: 1 / 48000 });
  const x = Array.from(live.verder(48 * Math.max(...vensters.flat()))[`v(${k.toLowerCase()})`]);
  return vensters.map(([a, b]) => Math.sqrt(x.slice(a * 48, b * 48).reduce((s, y) => s + y * y, 0) / ((b - a) * 48)));
}
const STOOT = "PULSE(0 0.1 1m 0.1m 0.1m 2m 10)";

test("de veertank is een onderdeel met twee vertragingslijnen in zijn definitie (1.56.0)", async () => {
  const { simulatieNetlijst } = await import("../simulatie/transient.js");
  const v = vb("veergalm");
  assert.equal(v.elements[v.elements["vb:veergalm:TANK"].data.definitie.elementId].naam, "Veertank (2 veren)");
  const n = simulatieNetlijst(v.elements, { duur: 1 });
  assert.match(n.tekst, /^XTANK \S+ \S+ 0 VEERTANK$/m);
  assert.match(n.tekst, /^T1 p1 GND q1 GND Z0=1k TD=33m$/m);
  assert.deepEqual(n.bedienbaar.map((b) => b.naam), ["P1", "P2", "P3"]);
});

test("live: na een stoot galmt de veer na en sterft uit; zonder Galm of Dwell blijft het droog (1.56.0)", async () => {
  // Eerst de stoot zelf (droog), na 33 ms de eerste weerkaatsing, daarna een staart die uitsterft.
  const [droog, eerste, staart, later] = await galmLive(STOOT, {}, [[0, 30], [34, 60], [60, 200], [900, 1100]]);
  assert.ok(droog > 0.02 && eerste > 0.01, `stoot ${droog.toFixed(4)}, eerste weerkaatsing ${eerste.toFixed(4)} V`);
  // Ongeveer 2 s tot -60 dB: na een seconde is de staart 25 tot 35 dB gezakt.
  const db = 20 * Math.log10(staart / later);
  assert.ok(db > 15 && db < 30, `${db.toFixed(1)} dB in ruim 0,8 s`);
  for (const uit of [{ galm: 0 }, { dwell: 0 }]) assert.ok((await galmLive(STOOT, uit, [[60, 200]]))[0] < 0.0005, JSON.stringify(uit));
  // Toon dicht haalt het hoog uit de galm (gemeten voor de menging).
  const [dof] = await galmLive("SIN(0 0.1 2000)", { toon: 0 }, [[400, 600]], "R7.2"), [helder] = await galmLive("SIN(0 0.1 2000)", { toon: 1 }, [[400, 600]], "R7.2");
  assert.ok(helder > 2 * dof, `toon: ${dof.toFixed(4)} → ${helder.toFixed(4)} V`);
});

test("ngspice rekent dezelfde galm als live (1.56.0)", async () => {
  const { simulatieNetlijst } = await import("../simulatie/transient.js");
  const { Simulation } = await import("eecircuit-engine");
  const v = vb("veergalm");
  const n = simulatieNetlijst(v.elements, { duur: 0.3 });
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(n.tekst.replace(/^\.tran.*$/m, ".tran 20u 0.3 0 20u").replace(/\.end\n$/, `VINP ${n.knoopVan["vb:veergalm:IN.1"]} 0 ${STOOT}\n.end\n`));
  const r = await sim.runSim();
  const t = r.data.find((d) => d.name === "time").values, y = r.data.find((d) => d.name.toLowerCase() === `v(${n.knoopVan["vb:veergalm:UIT.1"].toLowerCase()})`).values;
  const eff = (a, b) => { const x = y.filter((_, i) => t[i] >= a / 1000 && t[i] < b / 1000); return Math.sqrt(x.reduce((s, q) => s + q * q, 0) / x.length); };
  const live = await galmLive(STOOT, {}, [[34, 60], [60, 200], [200, 300]]);
  [[34, 60], [60, 200], [200, 300]].forEach(([a, b], i) => assert.ok(Math.abs(eff(a, b) / live[i] - 1) < 0.05, `${a}-${b} ms: ngspice ${eff(a, b).toFixed(5)}, live ${live[i].toFixed(5)} V`));
});

// ── Gitaar (1.58.0) ──────────────────────────────────────────────────────

test("de gitaar: spoel en kabel geven een piek die toon, volume en de elementkeuze verschuiven (1.58.0)", async () => {
  const { simulatieNetlijst } = await import("../simulatie/transient.js");
  const { maakLive } = await import("../simulatie/live.js");
  const v = vb("gitaar");
  const id = (functie) => Object.values(v.elements).find((e) => e.data?.functie === functie).id;
  /** Hoeveel keer de spanning van de snaar op UIT staat, bij `f` hertz (live). */
  const keer = (f, standen = {}) => {
    const stand = Object.fromEntries(Object.entries(standen).map(([k, w]) => [id(k), typeof w === "boolean" ? { dicht: w } : { pos: w }]));
    const n = simulatieNetlijst(v.elements, { duur: 1, stand });
    assert.deepEqual(n.overgeslagen, []);
    assert.deepEqual(n.bedienbaar.map((b) => [b.naam, b.pos ?? b.dicht]), [["P1", stand[id("volume")]?.pos ?? 1], ["P2", stand[id("toon")]?.pos ?? 1], ["S1", stand[id("hals")]?.dicht ?? true], ["S2", stand[id("brug")]?.dicht ?? true]]);
    const k = n.knoopVan["vb:gitaar:UIT.1"];
    const live = maakLive(n.tekst.replace(/\.end\n$/, `VINP ${n.knoopVan["vb:gitaar:SNAAR.1"]} 0 SIN(0 1 ${f})\n.end\n`), { knopen: [k], stap: 1 / 48000 });
    live.verder(9600);
    return Math.max(...live.verder(4800)[`v(${k.toLowerCase()})`]);
  };
  // Alles open (zo begint het voorbeeld): vlak in het laag, een piek rond 5 kHz, daarboven valt het weg.
  assert.ok(Math.abs(keer(200) - 0.97) < 0.03 && keer(5000) > 1.8 && keer(10000) < 0.6, `${keer(200).toFixed(2)} / ${keer(5000).toFixed(2)} / ${keer(10000).toFixed(2)}`);
  // Eén element: de dubbele zelfinductie, dus een lagere piek (3,8 kHz).
  assert.ok(keer(3800, { brug: false }) > 1.3 && keer(5500, { brug: false }) < keer(5500), "alleen het halselement");
  // Toon dicht: C1 ligt aan de spoel, de piek zakt naar ongeveer 600 Hz en het hoog is weg.
  assert.ok(keer(600, { toon: 0 }) > 1.4 && keer(4000, { toon: 0 }) < 0.05, `toon dicht: ${keer(600, { toon: 0 }).toFixed(2)} / ${keer(4000, { toon: 0 }).toFixed(3)}`);
  // Volume halverwege: de weerstand voor de kabel haalt de piek weg.
  assert.ok(keer(5000, { volume: 0.5 }) < keer(200, { volume: 0.5 }), "volume halverwege");
  // Geen element aan: stil.
  assert.ok(keer(1000, { hals: false, brug: false }) < 0.001, "geen element");
});

// ── Chorus (1.61.0) ──────────────────────────────────────────────────────

test("live: in de chorus zet de klokchip de vertraging, en Diepte laat haar zwaaien (1.61.0)", async () => {
  const { simulatieNetlijst } = await import("../simulatie/transient.js");
  const { maakLive } = await import("../simulatie/live.js");
  const v = vb("chorus");
  const id = (functie) => Object.values(v.elements).find((e) => e.data?.functie === functie).id;
  const loop = (standen, bron, monsters) => {
    const n = simulatieNetlijst(v.elements, { duur: 3, stand: Object.fromEntries(Object.entries(standen).map(([k, pos]) => [id(k), { pos }])) });
    assert.deepEqual(n.overgeslagen, []);
    assert.deepEqual(n.bedienbaar.map((b) => b.naam), ["P1", "P2"]);
    assert.match(n.tekst, /^XU1 .* EMMERS1024$/m);
    assert.match(n.tekst, /^XU2 .* BBDKLOK$/m);
    const [cp, uit] = ["vb:chorus:U2.2", "vb:chorus:UIT.1"].map((x) => n.knoopVan[x]);
    const live = maakLive(n.tekst.replace(/\.end\n$/, `VINP ${n.knoopVan["vb:chorus:IN.1"]} 0 ${bron}\n.end\n`), { knopen: [cp, uit], stap: 1 / 48000 });
    const r = live.verder(monsters);
    return { cp: Array.from(r[`v(${cp.toLowerCase()})`]), uit: Array.from(r[`v(${uit.toLowerCase()})`]) };
  };
  // Diepte dicht: de klok staat stil rond 68 kHz. Een stoot op 1 s komt droog meteen en vertraagd 512 / klok later.
  const vast = loop({ diepte: 0 }, "PULSE(0 0.1 1 0.1m 0.1m 1m 10)", 50400);
  const klok = vast.cp.slice(43200), kHz = 100 * klok[klok.length - 1];
  assert.ok(Math.max(...klok) - Math.min(...klok) < 0.005 && kHz > 60 && kHz < 76, `klok ${kHz.toFixed(1)} kHz`);
  const na = vast.uit.slice(48000 + 144).map(Math.abs); // vanaf 3 ms na de stoot
  const ms = 3 + na.findIndex((x) => x > Math.max(...na) / 2) / 48 - 0.05; // van flank tot flank, op halve hoogte
  assert.ok(Math.max(...na) > 0.05 && Math.abs(ms - 512 / kHz) < 0.4, `vertraagd na ${ms.toFixed(2)} ms, verwacht ${(512 / kHz).toFixed(2)} ms`);
  // Diepte open, snel: de klok zwaait.
  const zwaai = loop({ diepte: 1, snelheid: 1 }, "DC 0", 96000).cp.slice(48000);
  assert.ok(Math.max(...zwaai) - Math.min(...zwaai) > 0.2, `zwaai ${(Math.max(...zwaai) - Math.min(...zwaai)).toFixed(3)} V`);
});

test("ngspice rekent de chorus met een vaste vertraging van 12,8 ms (1.61.0)", async () => {
  const { simulatieNetlijst } = await import("../simulatie/transient.js");
  const { Simulation } = await import("eecircuit-engine");
  const v = vb("chorus");
  const n = simulatieNetlijst(v.elements, { duur: 0.05 });
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(n.tekst.replace(/^\.tran.*$/m, ".tran 20u 0.05 0 20u").replace(/\.end\n$/, `VINP ${n.knoopVan["vb:chorus:IN.1"]} 0 PULSE(0 0.1 10m 0.1m 0.1m 1m 10)\n.end\n`));
  const r = await sim.runSim();
  const t = r.data.find((d) => d.name === "time").values, y = r.data.find((d) => d.name.toLowerCase() === `v(${n.knoopVan["vb:chorus:UIT.1"].toLowerCase()})`).values.map(Math.abs);
  const top = (a, b) => { let m = 0, bij = 0; t.forEach((x, i) => { if (x >= a && x < b && y[i] > m) [m, bij] = [y[i], x]; }); return [m, bij]; };
  const [droog] = top(0.0095, 0.013), [nat, wanneer] = top(0.015, 0.05);
  assert.ok(droog > 0.08 && nat > 0.05 && Math.abs(wanneer - 0.0106 - 0.0128) < 0.0008, `droog ${droog.toFixed(3)} V, vertraagd ${nat.toFixed(3)} V op ${(1000 * wanneer).toFixed(2)} ms`);
});
