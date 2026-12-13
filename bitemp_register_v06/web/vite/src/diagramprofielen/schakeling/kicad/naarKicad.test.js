// naarKicad.test.js — de rondreis met KiCad: een geïmporteerd blad terugschrijven.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/kicad/naarKicad.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { leesRuw, schrijfRuw, Tekst, str, takRuw, takkenRuw } from "./sexprRuw.js";
import { leesKicad } from "./leesKicad.js";
import { kicadNaarCoreModel, tekenSymbool } from "./naarCoreModel.js";
import { exporteerKicad, bronVanDiagram } from "./naarKicad.js";
import { VOORBEELD_HOOFD } from "./voorbeeld.js";
import { legDraden } from "../bedraad.js";
import { netlijstVan } from "../controle.js";
import { createDiagramStore } from "../../../diagramcore/model/createDiagramStore.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../../diagramcore/types/erfenis.js";
import { schakelingDiagramType } from "../descriptor.js";

const dt = kopieVoorNormalisatie(schakelingDiagramType);
normaliseerErfenis(dt);

const NAAM = "voorbeeld.kicad_sch";
const importeer = (tekst = VOORBEELD_HOOFD) => kicadNaarCoreModel(leesKicad(tekst, { bestandsnaam: NAAM }));
const leden = (els) => netlijstVan(els).map((x) => [...x.leden].sort().join(" ")).filter((x) => x.includes(" ")).sort();
const metDiagram = (model, d) => ({ elements: model.elements, diagrams: { ...model.diagrams, [d.id]: d } });

test("S-expressies zonder verlies: atoom en tekst blijven verschillend, en wat je schrijft lees je terug", () => {
  const boom = leesRuw('(kicad_sch (version 20231120) (uuid "ab-12") (property "Value" "10k \\"x\\"\nregel" (at 1.27 -2.54 90)))');
  assert.equal(boom[0], "kicad_sch");
  assert.ok(takRuw(boom, "uuid")[1] instanceof Tekst);
  assert.equal(typeof takRuw(boom, "version")[1], "string");
  assert.equal(str(takRuw(boom, "property")[2]), '10k "x"\nregel');
  const tekst = schrijfRuw(boom);
  assert.match(tekst, /\(uuid "ab-12"\)/);
  assert.match(tekst, /\(at 1\.27 -2\.54 90\)/);
  assert.deepEqual(leesRuw(tekst), boom);
  // Het hele voorbeeld: schrijven en teruglezen geeft dezelfde boom.
  const groot = leesRuw(VOORBEELD_HOOFD);
  assert.deepEqual(leesRuw(schrijfRuw(groot)), groot);
});

test("rondreis zonder wijziging: het bestand komt letterlijk terug", () => {
  const model = importeer();
  const [d] = Object.values(model.diagrams);
  const bron = bronVanDiagram(model.elements, d.id);
  assert.equal(bron.naam, NAAM);
  assert.equal(bron.data.inhoud, VOORBEELD_HOOFD);
  const uit = exporteerKicad(model, d.id);
  assert.equal(uit.gewijzigd, false);
  assert.equal(uit.tekst, VOORBEELD_HOOFD);
  assert.equal(uit.bestandsnaam, NAAM);
  assert.deepEqual(uit.diagnostiek, []);
  // Een bronbestand hoort niet bij de schakeling: de netlijst kent het niet.
  assert.ok(!leden(model.elements).some((x) => x.includes(NAAM)));
});

test("een verplaatst onderdeel, een andere waarde en een andere naam staan in de export; de netlijst blijft", () => {
  const model = importeer();
  const [d0] = Object.values(model.diagrams);
  const r4 = Object.values(model.elements).find((e) => e.naam === "R4");
  const lijst = leden(model.elements);
  // R4 twee rasterstappen naar rechts en één omlaag; de draden leggen zich opnieuw (zoals het canvas doet).
  let d = { ...d0, nodes: d0.nodes.map((n) => (n.elementId === r4.id ? { ...n, position: { x: n.position.x + 20, y: n.position.y + 10 } } : n)) };
  const gelegd = legDraden([r4.id], metDiagram(model, d), d.id);
  if (gelegd) d = gelegd.diagrammen[d.id];
  const elements = { ...model.elements, [r4.id]: { ...r4, naam: "R40", data: { ...r4.data, waarde: "22k" } } };
  const uit = exporteerKicad({ elements, diagrams: { [d.id]: d } }, d.id);
  assert.equal(uit.gewijzigd, true);
  assert.deepEqual(uit.diagnostiek.filter((x) => x.niveau === "fout"), [], JSON.stringify(uit.diagnostiek));

  // In het bestand: het symbool is 2,54 mm naar rechts en 1,27 mm omlaag, met de nieuwe tekst.
  const plek = (tekst, ref) => {
    const sym = takkenRuw(leesRuw(tekst), "symbol").find((s) => takkenRuw(s, "property").some((p) => str(p[1]) === "Reference" && str(p[2]) === ref));
    const at = takRuw(sym, "at");
    return { x: Number(at[1]), y: Number(at[2]), waarde: str(takkenRuw(sym, "property").find((p) => str(p[1]) === "Value")[2]) };
  };
  const [was, nu] = [plek(VOORBEELD_HOOFD, "R4"), plek(uit.tekst, "R40")];
  assert.ok(Math.abs(nu.x - was.x - 2.54) < 0.001 && Math.abs(nu.y - was.y - 1.27) < 0.001, JSON.stringify([was, nu]));
  assert.equal(nu.waarde, "22k");

  // Teruggelezen: dezelfde schakeling (op de nieuwe naam na), en het onderdeel staat waar het hier stond.
  const terug = importeer(uit.tekst);
  assert.deepEqual(leden(terug.elements), lijst.map((x) => x.replace(/\bR4:/g, "R40:")).map((x) => x.split(" ").sort().join(" ")).sort());
  const r40 = Object.values(terug.elements).find((e) => e.naam === "R40");
  assert.equal(r40.id, r4.id, "dezelfde identiteit (de uuid uit KiCad)");
  assert.equal(r40.data.waarde, "22k");
  const [dt] = Object.values(terug.diagrams);
  assert.deepEqual(dt.nodes.find((n) => n.elementId === r4.id).position, d.nodes.find((n) => n.elementId === r4.id).position);
  // Nog een keer exporteren vanuit de teruggelezen stand: er is niets meer te doen.
  assert.equal(exporteerKicad(terug, dt.id).gewijzigd, false);
});

test("een onderdeel uit het model gehaald verdwijnt uit de export; wat hier is toegevoegd wordt gemeld", () => {
  const model = importeer();
  const [d0] = Object.values(model.diagrams);
  const r4 = Object.values(model.elements).find((e) => e.naam === "R4");
  const weg = new Set([r4.id, ...Object.values(model.elements).filter((e) => e.data?.randVan === r4.id || (e.elementType === "draad" && String(e.source).startsWith(r4.id))).map((e) => e.id)]);
  const elements = Object.fromEntries(Object.entries(model.elements).filter(([id]) => !weg.has(id)));
  const nieuw = { id: "hier_r9", naam: "R9", elementType: "weerstand", compartimenten: [], data: {} };
  const p9 = { id: "hier_r9_p1", naam: "1", elementType: "pootje", compartimenten: [], data: { randVan: "hier_r9", nummer: "1" } };
  const d = { ...d0, nodes: [...d0.nodes.filter((n) => !weg.has(n.elementId)), { elementId: "hier_r9", position: { x: 50, y: 50 }, size: { width: 60, height: 20 } }, { elementId: "hier_r9_p1", position: { x: -3, y: 7 }, size: { width: 6, height: 6 } }] };
  const uit = exporteerKicad({ elements: { ...elements, hier_r9: nieuw, hier_r9_p1: p9 }, diagrams: { [d.id]: d } }, d.id);
  assert.equal(uit.gewijzigd, true);
  assert.ok(!/"R4"/.test(uit.tekst), "R4 staat er niet meer in");
  // R9 is geen onderdeel zoals het canvas het neerzet (geen stand, één pootje): gemeld, niet geschreven.
  assert.match(uit.diagnostiek.map((x) => x.tekst).join("\n"), /Niet in de export, omdat er geen standaardsymbool bij hoort: R9/);
});

/** Een store met een leeg diagram; `plaats` en `trek` doen wat het canvas doet (zoals tekenen.test.js). */
function tafel(diagram = { id: "d1", naam: "Proef schema", diagramType: "schakeling" }) {
  const store = createDiagramStore();
  store.getState().addDiagram(diagram);
  const D = diagram.id;
  let n = 0;
  const type = (id) => dt.elementTypes.find((t) => t.id === id);
  const plaats = (elementType, x, y, extra = {}) => {
    const el = { id: `e${++n}`, naam: "", elementType, compartimenten: [], data: {}, ...extra };
    store.getState().addElement(el);
    store.getState().addElementToDiagram(D, el.id, { x, y }, { meerdereVoorkomens: true });
    type(elementType).hooks?.naPlaatsen?.(store.getState().elements[el.id], { s: store.getState(), diagramId: D, positie: { x, y }, klik: null });
    return el.id;
  };
  const trek = (source, target) => {
    const conn = { id: `c${++n}`, naam: "", elementType: "draad", source, target, compartimenten: [], data: {} };
    store.getState().addElement(conn);
    type("draad").hooks.naVerbinden(conn, { s: store.getState(), diagramId: D });
  };
  return { store, st: () => store.getState(), plaats, trek, D, type };
}

test("een hier getekend schema gaat naar KiCad: eigen symbolen, gedraaid, met aarde, voeding en een label", () => {
  const { st, plaats, trek, D, type } = tafel();
  const [r1, d1, c1] = [plaats("weerstand", 300, 300), plaats("led", 500, 200), plaats("condensator", 300, 420)];
  const [v, gnd] = [plaats("voeding", 500, 100, { naam: "+5V" }), plaats("aarde", 300, 540)];
  // De led een kwartslag (staand) en gespiegeld: de stand moet in KiCad dezelfde zijn.
  const draai = (id, actie) => type("onderdeel").acties.find((a) => a.id === actie).doe(st().elements[id], { s: st(), diagramId: D });
  draai(d1, "draai-rechts");
  draai(d1, "spiegel");
  trek(`${d1}_p1`, v);
  trek(`${d1}_p2`, `${r1}_p2`);
  trek(`${r1}_p1`, `${c1}_p1`);
  trek(`${c1}_p2`, gnd);
  const lijst = leden(st().elements);
  assert.equal(lijst.length, 2, "twee netten met meer dan één pootje; aarde en voeding hebben er elk één");

  const uit = exporteerKicad(st(), D);
  assert.equal(uit.bestandsnaam, "Proef_schema.kicad_sch");
  assert.equal(uit.gewijzigd, true);
  assert.deepEqual(uit.diagnostiek, [], JSON.stringify(uit.diagnostiek));
  const boom = leesRuw(uit.tekst);
  assert.deepEqual(takkenRuw(takRuw(boom, "lib_symbols"), "symbol").map((s) => str(s[1])).sort(), ["Omnium:aarde", "Omnium:condensator", "Omnium:led", "Omnium:voeding", "Omnium:weerstand"]);
  assert.equal(takkenRuw(boom, "symbol").length, 5);

  // Teruggelezen: dezelfde schakeling, dezelfde elementen (het id reist mee), en de pootjes van
  // elk onderdeel liggen waar ze hier lagen (dus ook de stand klopt).
  const terug = kicadNaarCoreModel(leesKicad(uit.tekst, { bestandsnaam: uit.bestandsnaam }));
  assert.deepEqual(leden(terug.elements), lijst);
  const [dt2] = Object.values(terug.diagrams);
  const midden = (dg, id) => {
    const n = dg.nodes.find((k) => k.elementId === id);
    const h = dg.nodes.find((k) => k.elementId === id.replace(/_p\w+$/, ""));
    return [n.position.x + h.position.x + 3, n.position.y + h.position.y + 3];
  };
  for (const id of [r1, d1, c1]) {
    assert.equal(terug.elements[id]?.elementType, st().elements[id].elementType, id);
    assert.equal(terug.elements[id].naam, st().elements[id].naam);
    for (const nr of ["1", "2"]) {
      const [a, b] = [midden(st().diagrams[D], `${id}_p${nr}`), midden(dt2, `${id}_p${nr}`)];
      // Het blad schuift het diagram op (een marge vanaf de rand): overal dezelfde verschuiving.
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const [a0, b0] = [midden(st().diagrams[D], `${r1}_p1`), midden(dt2, `${r1}_p1`)];
      assert.ok(Math.abs(dx - (b0[0] - a0[0])) < 0.2 && Math.abs(dy - (b0[1] - a0[1])) < 0.2, `${st().elements[id].naam}:${nr} ${JSON.stringify([a, b])}`);
    }
  }
  assert.equal(Object.values(terug.elements).find((e) => e.elementType === "voeding").naam, "+5V");
  // Aarde en voeding hangen aan het goede pootje.
  const aan = (soort) => Object.values(terug.elements).filter((e) => e.elementType === "draad" && terug.elements[e.target]?.elementType === soort).map((e) => e.source);
  assert.deepEqual(aan("voeding"), [`${d1}_p1`]);
  assert.deepEqual(aan("aarde"), [`${c1}_p2`]);
});

test("een onderdeel dat hier op een geïmporteerd blad is gezet staat in de export, aangesloten", () => {
  const model = importeer();
  const [d0] = Object.values(model.diagrams);
  const store = createDiagramStore();
  store.getState().laadModel({ diagramTypeId: "schakeling", elements: model.elements, diagrams: model.diagrams, actiefDiagramId: d0.id });
  const st = () => store.getState();
  const type = (id) => dt.elementTypes.find((t) => t.id === id);
  const el = { id: "hier_r", naam: "", elementType: "weerstand", compartimenten: [], data: {} };
  st().addElement(el);
  st().addElementToDiagram(d0.id, el.id, { x: 900, y: 600 }, { meerdereVoorkomens: true });
  type("weerstand").hooks.naPlaatsen(st().elements[el.id], { s: st(), diagramId: d0.id, positie: { x: 900, y: 600 }, klik: null });
  // Sluit hem aan op het net GND (een draad van zijn pootje naar het aardesymbool).
  const gnd = Object.values(st().elements).find((e) => e.elementType === "aarde");
  const conn = { id: "hier_c", naam: "", elementType: "draad", source: "hier_r_p1", target: gnd.id, compartimenten: [], data: {} };
  st().addElement(conn);
  type("draad").hooks.naVerbinden(conn, { s: st(), diagramId: d0.id });
  const naam = st().elements.hier_r.naam;
  const uit = exporteerKicad(st(), d0.id);
  assert.deepEqual(uit.diagnostiek.filter((x) => x.niveau === "fout"), [], JSON.stringify(uit.diagnostiek));
  const terug = importeer(uit.tekst);
  assert.equal(terug.elements.hier_r?.naam, naam, "hetzelfde element na de rondreis");
  assert.ok(leden(terug.elements).some((x) => x.split(" ").includes(`${naam}:1`) && x.includes("IC1:1")), "aangesloten op GND");
  // Nog een keer exporteren vanuit de teruggelezen stand: het onderdeel hoort nu bij het bestand.
  assert.equal(exporteerKicad(terug, Object.keys(terug.diagrams)[0]).gewijzigd, false);
});

test("een onderdeel uit KiCad draaien en spiegelen: opnieuw getekend uit de bron, en zo terug naar KiCad", () => {
  const model = importeer();
  const [d0] = Object.values(model.diagrams);
  const store = createDiagramStore();
  store.getState().laadModel({ diagramTypeId: "schakeling", elements: model.elements, diagrams: model.diagrams, actiefDiagramId: d0.id });
  const st = () => store.getState();
  const r4 = Object.values(model.elements).find((e) => e.naam === "R4");
  const actie = (id) => dt.elementTypes.find((t) => t.id === "weerstand").acties.find((a) => a.id === id);
  const node = () => st().diagrams[d0.id].nodes.find((n) => n.elementId === r4.id);
  const pen = (nr) => {
    const d = st().diagrams[d0.id];
    const n = d.nodes.find((k) => k.elementId === `${r4.id}:p${nr}`);
    return [n.position.x + node().position.x + 3, n.position.y + node().position.y + 3];
  };
  const lijst = leden(st().elements);
  const voor = { maat: node().size, p1: pen(1), p2: pen(2), symbool: JSON.stringify(st().elements[r4.id].data.symbool) };
  const midden = [(voor.p1[0] + voor.p2[0]) / 2, (voor.p1[1] + voor.p2[1]) / 2];

  // Een kwartslag: staand wordt liggend, de pootjes draaien om het midden van het symbool.
  assert.equal(actie("draai-rechts").doe(st().elements[r4.id], { s: st(), diagramId: d0.id }), true);
  assert.deepEqual(st().elements[r4.id].data.kicadStand, { hoek: 270, spiegel: null }, "een kwartslag met de klok mee is in KiCad 270 graden");
  assert.ok(node().size.width > node().size.height && voor.maat.height > voor.maat.width, `staand wordt liggend: ${JSON.stringify([voor.maat, node().size])}`);
  const [q1, q2] = [pen(1), pen(2)];
  assert.ok(Math.abs((q1[0] + q2[0]) / 2 - midden[0]) < 0.5 && Math.abs((q1[1] + q2[1]) / 2 - midden[1]) < 0.5, "het midden blijft");
  assert.ok(Math.abs(q1[1] - q2[1]) < 0.5 && Math.abs(q1[0] - q2[0]) > 10, "de pootjes liggen nu naast elkaar");
  assert.deepEqual(leden(st().elements), lijst, "de schakeling blijft");

  // Naar KiCad en terug: dezelfde stand, dezelfde plekken, dezelfde netlijst.
  const uit = exporteerKicad(st(), d0.id);
  assert.deepEqual(uit.diagnostiek.filter((x) => x.niveau === "fout"), [], JSON.stringify(uit.diagnostiek));
  const symRuw = takkenRuw(leesRuw(uit.tekst), "symbol").find((s) => takkenRuw(s, "property").some((p) => str(p[1]) === "Reference" && str(p[2]) === "R4"));
  assert.equal(str(takRuw(symRuw, "at")[3]), "270");
  const terug = importeer(uit.tekst);
  assert.deepEqual(leden(terug.elements), lijst);
  const [dt2] = Object.values(terug.diagrams);
  const penTerug = (nr) => {
    const h = dt2.nodes.find((k) => k.elementId === r4.id);
    const n = dt2.nodes.find((k) => k.elementId === `${r4.id}:p${nr}`);
    return [n.position.x + h.position.x + 3, n.position.y + h.position.y + 3];
  };
  for (const nr of [1, 2]) assert.ok(Math.abs(penTerug(nr)[0] - pen(nr)[0]) < 0.2 && Math.abs(penTerug(nr)[1] - pen(nr)[1]) < 0.2, `pootje ${nr}: ${JSON.stringify([pen(nr), penTerug(nr)])}`);
  assert.equal(exporteerKicad(terug, dt2.id).gewijzigd, false, "na de rondreis is er niets meer te doen");

  // Nog drie kwartslagen: terug in de stand van het bestand, met dezelfde tekening.
  for (let i = 0; i < 3; i++) actie("draai-rechts").doe(st().elements[r4.id], { s: st(), diagramId: d0.id });
  assert.deepEqual(st().elements[r4.id].data.kicadStand, { hoek: 0, spiegel: null });
  assert.equal(JSON.stringify(st().elements[r4.id].data.symbool), voor.symbool);
  assert.ok(Math.abs(pen(1)[0] - voor.p1[0]) < 0.2 && Math.abs(pen(1)[1] - voor.p1[1]) < 0.2);
  // Spiegelen en een kwartslag naar links werken net zo; twee keer spiegelen is terug.
  assert.equal(actie("spiegel").doe(st().elements[r4.id], { s: st(), diagramId: d0.id }), true);
  assert.equal(st().elements[r4.id].data.kicadStand.spiegel, "y", "links-rechts spiegelen is in KiCad spiegelen om de y-as");
  actie("spiegel").doe(st().elements[r4.id], { s: st(), diagramId: d0.id });
  assert.deepEqual(st().elements[r4.id].data.kicadStand, { hoek: 0, spiegel: null });
  assert.equal(actie("draai-links").doe(st().elements[r4.id], { s: st(), diagramId: d0.id }), true);
  assert.equal(st().elements[r4.id].data.kicadStand.hoek, 90);
});

test("alles op raster bij een schema uit KiCad: de pootjes komen op het raster, labels blijven op de lijn van hun pootje", () => {
  const model = importeer();
  const [d0] = Object.values(model.diagrams);
  const store = createDiagramStore();
  store.getState().laadModel({ diagramTypeId: "schakeling", elements: model.elements, diagrams: model.diagrams, actiefDiagramId: d0.id });
  const st = () => store.getState();
  const lijst = leden(st().elements);
  // Wat het canvas doet bij "alles op raster": de hoek van elk voorkomen (geen pootjes) op 10 px.
  const r = (v) => Math.round(v / 10) * 10;
  const d = st().diagrams[d0.id];
  const los = d.nodes.filter((n) => !st().elements[n.elementId]?.data?.randVan);
  store.getState().patchDiagrammen({ zet: { [d0.id]: { ...d, nodes: d.nodes.map((n) => (los.includes(n) ? { ...n, position: { x: r(n.position.x), y: r(n.position.y) } } : n)) } } });
  dt.hooks.naVerplaatsen(los.map((n) => ({ nodeId: n.nodeId ?? n.elementId, elementId: n.elementId })), { s: st(), diagramId: d0.id });
  const na = st().diagrams[d0.id];
  // Elk pootje van een onderdeel ligt op het raster (het voorbeeld heeft symbolen op 1,27 mm).
  for (const n of na.nodes) {
    const el = st().elements[n.elementId];
    const gastheer = el?.elementType === "pootje" && na.nodes.find((k) => k.elementId === el.data.randVan);
    if (!gastheer || !st().elements[gastheer.elementId].data?.bibliotheek) continue;
    const [x, y] = [n.position.x + gastheer.position.x + 3, n.position.y + gastheer.position.y + 3];
    assert.ok(Math.abs(x - r(x)) < 0.11 && Math.abs(y - r(y)) < 0.11, `${st().elements[gastheer.elementId].naam}:${el.data.nummer} op (${x}, ${y})`);
  }
  assert.deepEqual(leden(st().elements), lijst, "de schakeling blijft");
  // Naar KiCad en terug: dezelfde netlijst (KiCad verbindt alleen wat op 0,0001 mm samenvalt).
  const uit = exporteerKicad(st(), d0.id);
  assert.deepEqual(uit.diagnostiek.filter((x) => x.niveau === "fout"), [], JSON.stringify(uit.diagnostiek));
  assert.deepEqual(leden(importeer(uit.tekst).elements), lijst);
});

test("een schema als kopie naast zichzelf: de pootjes blijven aan hun onderdeel, en de kopie gaat ook terug naar KiCad", async () => {
  const { hernoemBotsendeIds } = await import("../../../diagramcore/model/hernoemBotsendeIds.js");
  const model = importeer();
  // Het schema staat al in het model; dezelfde import komt ernaast (alle id's botsen).
  const kopie = hernoemBotsendeIds(importeer(), model, "T");
  const r4 = Object.values(kopie.elements).find((e) => e.naam === "R4");
  assert.ok(r4.id.startsWith("impT_"), "hernoemd");
  // Elk pootje wijst naar zijn hernoemde onderdeel, en staat daar op het diagram bij.
  const [dk] = Object.values(kopie.diagrams);
  for (const p of Object.values(kopie.elements).filter((e) => e.elementType === "pootje")) {
    assert.ok(kopie.elements[p.data.randVan], `${p.id}: de gastheer ${p.data.randVan} bestaat`);
    assert.ok(!model.elements[p.data.randVan] || p.data.randVan === p.id, "niet meer de gastheer van het eerste schema");
  }
  for (const [cid, v] of Object.entries(dk.connectorVoorkomens)) {
    assert.ok(kopie.elements[cid], "het paar hoort bij een hernoemde draad");
    assert.ok(dk.nodes.some((n) => (n.nodeId ?? n.elementId) === v.bronNodeId), `bron ${v.bronNodeId} staat op het diagram`);
    assert.ok(dk.nodes.some((n) => (n.nodeId ?? n.elementId) === v.doelNodeId), `doel ${v.doelNodeId} staat op het diagram`);
  }
  // De subschakeling klikt door naar het hernoemde blad, en het bronbestand hoort bij het hernoemde diagram.
  const bron = bronVanDiagram(kopie.elements, dk.id);
  assert.ok(bron, "het bronbestand wijst naar het hernoemde diagram");
  assert.deepEqual(leden(kopie.elements), leden(model.elements), "dezelfde schakeling");
  // De kopie exporteren: ongewijzigd komt het bestand letterlijk terug (er wordt niets weggehaald).
  const samen = { elements: { ...model.elements, ...kopie.elements }, diagrams: { ...model.diagrams, ...kopie.diagrams } };
  const uit = exporteerKicad(samen, dk.id);
  assert.equal(uit.gewijzigd, false);
  assert.equal(uit.tekst, VOORBEELD_HOOFD);
});

test("een onderdeel met een definitie uit KiCad gaat terug als het echte symbool; een eigen definitie onder haar eigen naam", async () => {
  const { leesKicadSym } = await import("../bibliotheek/leesKicadSym.js");
  const { onderdeelVoorDefinitie } = await import("../bibliotheek/definitie.js");
  // De symbolen van het voorbeeldschema als definities (zo leest de bibliotheek een .kicad_sch).
  const { definities } = leesKicadSym(VOORBEELD_HOOFD);
  const uitKicad = definities.find((x) => x.data?.kicadSymbool && x.compartimenten[0].velden.length >= 3) || definities.find((x) => x.data?.kicadSymbool);
  assert.ok(uitKicad, "het voorbeeld levert een definitie met haar KiCad-symbool");
  const { st, plaats, trek, D } = tafel();
  st().addElement(uitKicad);
  // Een eigen definitie, niet uit KiCad: drie pootjes, zonder tekening (een doos uit de pootjes).
  const eigen = { id: "def_eigen", naam: "Mijn chip", elementType: "onderdeeldefinitie", data: { onderdeeltype: "ic" }, compartimenten: [{ id: "pootjes", compartmentType: "pootjes", velden: [1, 2, 3].map((n) => ({ id: `v${n}`, naam: `P${n}`, fieldType: "pootje", data: { uuid: `u${n}`, nummer: String(n), soort: "passief" } })) }] };
  st().addElement(eigen);
  const soorten = new Set(dt.elementTypes.map((t) => t.id));
  const zet = (def, x, y) => {
    const o = onderdeelVoorDefinitie(def, { soorten });
    return plaats(o.elementType, x, y, { data: o.data });
  };
  const [a, b, r] = [zet(uitKicad, 300, 300), zet(eigen, 700, 300), plaats("weerstand", 500, 150)];
  const nummers = (id) => Object.values(st().elements).filter((e) => e.data?.randVan === id).map((e) => String(e.data.nummer)).sort();
  assert.deepEqual(nummers(b), ["1", "2", "3"], "de pootjes komen uit de definitie");
  trek(`${a}_p${nummers(a)[0]}`, `${r}_p1`);
  trek(`${r}_p2`, `${b}_p1`);
  trek(`${b}_p2`, `${b}_p3`);
  const lijst = leden(st().elements);

  const uit = exporteerKicad(st(), D);
  assert.deepEqual(uit.diagnostiek, [], JSON.stringify(uit.diagnostiek));
  const boom = leesRuw(uit.tekst);
  const libs = takkenRuw(takRuw(boom, "lib_symbols"), "symbol").map((s) => str(s[1]));
  assert.ok(libs.includes(uitKicad.data.bibliotheek), `het echte symbool ${uitKicad.data.bibliotheek} staat in lib_symbols: ${libs}`);
  assert.ok(libs.includes("Omnium:def_Mijn_chip"), `de eigen definitie onder haar naam: ${libs}`);
  assert.ok(libs.includes("Omnium:weerstand"));
  // Het symbool uit KiCad staat er letterlijk in, zoals de definitie het bewaarde.
  const echt = takkenRuw(takRuw(boom, "lib_symbols"), "symbol").find((s) => str(s[1]) === uitKicad.data.bibliotheek);
  assert.deepEqual(echt, leesRuw(uitKicad.data.kicadSymbool));
  // Teruggelezen: dezelfde schakeling, en de onderdelen zijn dezelfde elementen.
  const terug = kicadNaarCoreModel(leesKicad(uit.tekst, { bestandsnaam: uit.bestandsnaam }));
  assert.deepEqual(leden(terug.elements), lijst);
  for (const id of [a, b, r]) assert.equal(terug.elements[id]?.naam, st().elements[id].naam);
});

test("schema met bladen: titelblok, papier en paginanummers heen en terug, en het hele schema in één keer", async () => {
  const { VOORBEELD_FILTER } = await import("./voorbeeld.js");
  const { exporteerSchemaKicad, schemaVanDiagram } = await import("./naarKicad.js");
  const { maakZip } = await import("./zip.js");
  const lees = (hoofd, filter) => kicadNaarCoreModel(leesKicad(hoofd, { bestandsnaam: NAAM, leesBlad: (n) => (n === "filter.kicad_sch" ? filter : null) }));
  const model = lees(VOORBEELD_HOOFD, VOORBEELD_FILTER);
  const schema = Object.values(model.elements).find((e) => e.elementType === "schema");
  const bladen = Object.values(model.elements).filter((e) => e.elementType === "blad").sort((a, b) => a.data.pagina.localeCompare(b.data.pagina));
  // Het schema wijst naar het hoofdblad; elk blad naar zijn diagram, zijn schema en zijn bestand.
  assert.equal(schema.naam, "Voorbeeld: een net met vijf uiteinden");
  assert.equal(schema.data.hoofdbestand, NAAM);
  assert.equal(bladen.length, 2);
  assert.deepEqual(bladen.map((b) => [b.data.pagina, b.data.bestand, b.data.papier]), [["1", NAAM, "A4"], ["2", "filter.kicad_sch", "A4"]]);
  assert.equal(bladen[0].data.titel, schema.naam);
  for (const b of bladen) {
    assert.ok(model.diagrams[b.data.gedragDiagramId], "het blad klikt door naar zijn diagram");
    assert.equal(b.data.schema.elementId, schema.id);
    assert.equal(schemaVanDiagram(model.elements, b.data.gedragDiagramId)?.id, schema.id);
  }

  // Ongewijzigd: elk bestand komt letterlijk terug.
  const zelfde = exporteerSchemaKicad(model, schema.id);
  assert.deepEqual(zelfde.bestanden.map((b) => b.naam), [NAAM, "filter.kicad_sch"]);
  assert.deepEqual(zelfde.gewijzigd, []);
  assert.equal(zelfde.bestanden[0].tekst, VOORBEELD_HOOFD);
  assert.equal(zelfde.bestanden[1].tekst, VOORBEELD_FILTER);

  // Titelblok en papier van het hoofdblad, en het paginanummer van het filterblad, hier gewijzigd.
  const elements = {
    ...model.elements,
    [bladen[0].id]: { ...bladen[0], data: { ...bladen[0].data, titel: "Nieuwe titel", revisie: "B", datum: "2026-12-11", opmerkingen: "eerste regel\nde tweede", papier: "A3" } },
    [bladen[1].id]: { ...bladen[1], data: { ...bladen[1].data, pagina: "7" } },
  };
  const uit = exporteerSchemaKicad({ elements, diagrams: model.diagrams }, schema.id);
  assert.deepEqual(uit.diagnostiek, [], JSON.stringify(uit.diagnostiek));
  assert.deepEqual(uit.gewijzigd, [NAAM], "het paginanummer van een blad staat in het bestand erboven");
  const terug = lees(uit.bestanden[0].tekst, uit.bestanden[1].tekst);
  const [b0, b1] = Object.values(terug.elements).filter((e) => e.elementType === "blad").sort((a, b) => a.data.bestand.localeCompare(b.data.bestand)).reverse();
  assert.deepEqual([b0.data.titel, b0.data.revisie, b0.data.datum, b0.data.opmerkingen, b0.data.papier], ["Nieuwe titel", "B", "2026-12-11", "eerste regel\nde tweede", "A3"]);
  assert.equal(b1.data.pagina, "7");
  assert.deepEqual(leden(terug.elements), leden(model.elements), "dezelfde schakeling");

  // De zip: twee bestanden, met de namen en de inhoud ongeschonden.
  const zip = maakZip(uit.bestanden, new Date(2026, 11, 11, 12, 0, 0));
  const dv = new DataView(zip.buffer);
  assert.equal(dv.getUint32(0, true), 0x04034b50, "begint met een lokale kop");
  assert.equal(dv.getUint32(zip.length - 22, true), 0x06054b50, "eindigt met de inhoudsopgave");
  assert.equal(dv.getUint16(zip.length - 12, true), 2, "twee bestanden");
  const naamLengte = dv.getUint16(26, true);
  assert.equal(new TextDecoder().decode(zip.slice(30, 30 + naamLengte)), NAAM);
  const grootte = dv.getUint32(18, true);
  assert.equal(new TextDecoder().decode(zip.slice(30 + naamLengte, 30 + naamLengte + grootte)), uit.bestanden[0].tekst);
});

test("tekstvelden in de stand van het symbool: zoals KiCad ze tekent (getoetst met kicad-cli)", async () => {
  const { veldWeergave, veldStand } = await import("./kicadSymbolen.js");
  // Waargenomen in KiCad 10 (11-12): een veld met hoek 0 en "justify left" naast een symbool in
  // deze standen. `h`/`v` = liggend/staand; links/rechts zoals hij leest.
  const gezien = [
    [0, null, "h", "left"],
    [0, "y", "h", "right"],
    [0, "x", "h", "left"],
    [180, null, "h", "right"],
    [90, null, "v", "left"],
    [90, "y", "v", "left"],
    [270, null, "v", "right"],
    [270, "x", "v", "left"],
  ];
  for (const [hoek, spiegel, as, uitlijning] of gezien) {
    assert.deepEqual(veldWeergave(hoek, spiegel, 0, "left"), { as, uitlijning }, `${hoek} ${spiegel}`);
  }
  // Omgekeerd: een liggend, links uitgelijnd veld naast een gespiegeld of gedraaid symbool.
  for (const hoek of [0, 90, 180, 270]) {
    for (const spiegel of [null, "x", "y"]) {
      const st = veldStand(hoek, spiegel, "h", "left");
      assert.deepEqual(veldWeergave(hoek, spiegel, Number(st.veldHoek), st.uitlijning), { as: "h", uitlijning: "left" }, `${hoek} ${spiegel}`);
    }
  }
  assert.deepEqual(veldStand(0, "y", "h", "left"), { veldHoek: "0", uitlijning: "right" }, "gespiegeld: in het bestand rechts, zichtbaar links");
  assert.deepEqual(veldStand(0, null, "h", ""), { veldHoek: "0", uitlijning: "" }, "midden blijft midden");
});

test("een hier getekend diagram krijgt een schema met titelblok, en de export schrijft het titelblok", async () => {
  const { maakSchemaVoorDiagram } = await import("../schema.js");
  const { exporteerSchemaKicad, schemaVanDiagram } = await import("./naarKicad.js");
  const { st, plaats, trek, D, store } = tafel();
  const [r1, r2] = [plaats("weerstand", 100, 100), plaats("weerstand", 400, 100)];
  trek(`${r1}_p2`, `${r2}_p1`);
  const w = maakSchemaVoorDiagram(st(), D, { schemaId: "s1", bladId: "b1", vandaag: "2026-12-11" });
  assert.ok(w);
  store.getState().patchElementen({ zet: w.zet, wis: [] });
  store.getState().patchDiagrammen({ zet: w.diagrammen });
  assert.equal(maakSchemaVoorDiagram(st(), D), null, "een tweede keer: er is al een blad");
  // Het titelblok staat op het diagram, rechtsonder de tekening.
  const vak = st().diagrams[D].nodes.find((n) => n.elementId === "b1");
  assert.ok(vak && vak.position.y > 100, JSON.stringify(vak));
  assert.equal(schemaVanDiagram(st().elements, D)?.id, "s1");
  // Invullen zoals in de eigenschappen, dan naar KiCad.
  store.getState().patchElementen({ zet: { b1: { ...st().elements.b1, data: { ...st().elements.b1.data, titel: "Mijn versterker", revisie: "C", bedrijf: "Thuis", opmerkingen: "eerste\ntweede", papier: "A3" } } }, wis: [] });
  const uit = exporteerSchemaKicad(st(), "s1");
  assert.equal(uit.bestanden.length, 1);
  assert.deepEqual(uit.diagnostiek, [], JSON.stringify(uit.diagnostiek));
  const terug = kicadNaarCoreModel(leesKicad(uit.bestanden[0].tekst, { bestandsnaam: uit.bestanden[0].naam }));
  const blad = Object.values(terug.elements).find((e) => e.elementType === "blad");
  assert.deepEqual([blad.data.titel, blad.data.revisie, blad.data.bedrijf, blad.data.opmerkingen, blad.data.datum, blad.data.papier], ["Mijn versterker", "C", "Thuis", "eerste\ntweede", "2026-12-11", "A3"]);
  // Het titelblok zelf is geen onderdeel: de schakeling blijft dezelfde.
  assert.deepEqual(leden(terug.elements), leden(st().elements));
});

test("delen naar KiCad en terug: één symbool met eenheden, de referentie van de behuizing, en meehernoemen", async () => {
  const { alsDeelVanNieuweBehuizing, opDiagram, plaatsVolgendDeel, hernoemDelen } = await import("../bibliotheek/delen.js");
  const DEF = {
    id: "d_poort", naam: "POORT2", elementType: "onderdeeldefinitie", data: { onderdeeltype: "ic", versie: "1", eenheden: 3 },
    compartimenten: [{ compartmentType: "pootjes", velden: [
      ["1", "A", "ingang", 1], ["2", "B", "ingang", 1], ["3", "Y", "uitgang", 1],
      ["4", "A", "ingang", 2], ["5", "B", "ingang", 2], ["6", "Y", "uitgang", 2],
      ["7", "GND", "voeding in", 3], ["14", "VCC", "voeding in", 3],
    ].map(([nummer, naam, soort, eenheid]) => ({ naam, data: { uuid: `u${nummer}`, nummer, soort, eenheid } })) }],
  };
  const D = "d1";
  let stand = { elements: { d_poort: DEF }, diagrams: { [D]: { id: D, naam: "Poorten", diagramType: "schakeling", nodes: [], edges: [] } } };
  const pas = (w) => (stand = { elements: { ...stand.elements, ...w.zet }, diagrams: { ...stand.diagrams, ...w.diagrammen } });
  const meer = alsDeelVanNieuweBehuizing({ id: "U", elementType: "ic", compartimenten: [], data: { definitie: { profielId: "schakeling05", elementId: "d_poort" }, waarde: "POORT2" } }, stand.elements);
  pas(opDiagram(meer.deel, { x: 100, y: 100 }, stand, D, { [meer.behuizing.id]: meer.behuizing }));
  pas(plaatsVolgendDeel(stand.elements.U, stand, D));
  // Het voedingsdeel naast B (niet naast A: dan zou het op B vallen).
  pas(plaatsVolgendDeel(Object.values(stand.elements).find((e) => e.data?.behuizing === meer.behuizing.id && e.data.eenheid === 2), stand, D));
  const delen = Object.values(stand.elements).filter((e) => e.data?.behuizing === meer.behuizing.id).sort((a, b) => a.data.eenheid - b.data.eenheid);
  assert.deepEqual(delen.map((e) => e.naam), ["U1A", "U1B", "U1C"]);
  // Een draad van de uitgang van A naar een ingang van B.
  const store = createDiagramStore();
  store.getState().laadModel({ diagramTypeId: "schakeling", elements: stand.elements, diagrams: stand.diagrams, actiefDiagramId: D });
  const conn = { id: "c1", naam: "", elementType: "draad", source: `${delen[0].id}_p3`, target: `${delen[1].id}_p4`, compartimenten: [], data: {} };
  store.getState().addElement(conn);
  dt.elementTypes.find((t) => t.id === "draad").hooks.naVerbinden(conn, { s: store.getState(), diagramId: D });
  const st = () => store.getState();

  const uit = exporteerKicad(st(), D);
  assert.deepEqual(uit.diagnostiek, [], JSON.stringify(uit.diagnostiek));
  const boom = leesRuw(uit.tekst);
  const lib = takkenRuw(takRuw(boom, "lib_symbols"), "symbol").find((s) => str(s[1]) === "Omnium:def_POORT2");
  assert.deepEqual(takkenRuw(lib, "symbol").map((s) => str(s[1])), ["def_POORT2_1_1", "def_POORT2_2_1", "def_POORT2_3_1"], "per eenheid een tekening");
  const geplaatst = takkenRuw(boom, "symbol").filter((s) => str(takRuw(s, "lib_id")?.[1]) === "Omnium:def_POORT2");
  assert.deepEqual(geplaatst.map((s) => str(takRuw(s, "unit")[1])).sort(), ["1", "2", "3"]);
  for (const s of geplaatst) assert.equal(str(takkenRuw(s, "property").find((p) => str(p[1]) === "Reference")[2]), "U1", "de referentie van de behuizing");

  // Terug: dezelfde delen aan dezelfde behuizing, en dezelfde schakeling.
  const terug = kicadNaarCoreModel(leesKicad(uit.tekst, { bestandsnaam: uit.bestandsnaam }));
  for (const d of delen) {
    assert.equal(terug.elements[d.id]?.naam, d.naam);
    assert.equal(terug.elements[d.id].data.behuizing, meer.behuizing.id, "de behuizing reist mee");
  }
  assert.equal(terug.elements[meer.behuizing.id]?.naam, "U1");
  assert.deepEqual(leden(terug.elements), leden(st().elements));

  // De behuizing hernoemen (zoals de hook naHernoemen): de delen en de export volgen.
  const beh = { ...st().elements[meer.behuizing.id], naam: "U5" };
  store.getState().patchElementen({ zet: { [beh.id]: beh, ...hernoemDelen(beh, { elements: { ...st().elements, [beh.id]: beh } }) }, wis: [] });
  assert.equal(st().elements[delen[1].id].naam, "U5B");
  const opnieuw = exporteerKicad(st(), D);
  const refs = takkenRuw(leesRuw(opnieuw.tekst), "symbol").filter((s) => str(takRuw(s, "lib_id")?.[1]) === "Omnium:def_POORT2").map((s) => str(takkenRuw(s, "property").find((p) => str(p[1]) === "Reference")[2]));
  assert.deepEqual(refs, ["U5", "U5", "U5"]);
});

test("koppelen aan de bibliotheek: een geïmporteerd onderdeel verwijst op lib_id naar zijn definitie, ook in een gebruikt project", async () => {
  const { koppelAanBibliotheek } = await import("./koppelBibliotheek.js");
  const { stempel } = await import("../bibliotheek/definitie.js");
  const model = importeer();
  const r4 = Object.values(model.elements).find((e) => e.naam === "R4");
  const ic1 = Object.values(model.elements).find((e) => e.naam === "IC1");
  const defR = { id: "def_r", naam: "R", elementType: "onderdeeldefinitie", data: { bibliotheek: r4.data.bibliotheek, versie: "3" }, compartimenten: [] };
  const defIc = { id: "def_ic", naam: "IC", elementType: "onderdeeldefinitie", data: { bibliotheek: ic1.data.bibliotheek, versie: "1" }, compartimenten: [] };
  const uit = koppelAanBibliotheek(model, [{ projectId: null, elements: { def_r: defR } }, { projectId: "p-bieb", elements: { def_ic: defIc } }]);
  assert.deepEqual(uit.elements[r4.id].data.definitie, { profielId: "schakeling05", elementId: "def_r" });
  assert.equal(uit.elements[r4.id].data.definitieVersie, 3);
  assert.equal(uit.elements[r4.id].data.definitieStempel, stempel(defR));
  assert.deepEqual(uit.elements[ic1.id].data.definitie, { projectId: "p-bieb", profielId: "schakeling05", elementId: "def_ic" }, "uit een gebruikt project: met het project erbij");
  assert.ok(uit.gekoppeld >= 2);
  assert.ok(!uit.zonder.includes(r4.data.bibliotheek));
  assert.equal(model.elements[r4.id].data.definitie, undefined, "het model zelf blijft ongewijzigd");
  // De tekening blijft die uit KiCad.
  assert.deepEqual(uit.elements[r4.id].data.symbool, r4.data.symbool);
});

test("IEEE-vorm naar KiCad: één lib_id voor de behuizing; het voedingsdeel hangt via labels aan de gedeelde pootjes (besluit Mark 11-12)", async () => {
  const { leesKicadSym, voegIeeeSamen } = await import("../bibliotheek/leesKicadSym.js");
  const { alsDeelVanNieuweBehuizing, opDiagram, plaatsVolgendDeel } = await import("../bibliotheek/delen.js");
  const { koppelAanBibliotheek } = await import("./koppelBibliotheek.js");
  const kpin = (soort, x, y, hoek, naam, nummer) => `(pin ${soort} line (at ${x} ${y} ${hoek}) (length 2.54) (name "${naam}" (effects (font (size 1.27 1.27)))) (number "${nummer}" (effects (font (size 1.27 1.27)))))`;
  const doos = `(rectangle (start -2.54 2.54) (end 2.54 -2.54) (stroke (width 0.254) (type default)) (fill (type background)))`;
  const STD = `(kicad_symbol_lib (version 20251024) (generator "proef")
    (symbol "74LS01" (property "Reference" "U" (at 0 0 0)) (property "Value" "74LS01" (at 0 0 0))
      (symbol "74LS01_1_1" ${doos} ${kpin("input", -5.08, 0, 0, "A", "1")} ${kpin("output", 5.08, 0, 180, "Y", "3")})
      (symbol "74LS01_2_1" ${doos} ${kpin("input", -5.08, 0, 0, "A", "4")} ${kpin("output", 5.08, 0, 180, "Y", "6")})
      (symbol "74LS01_3_1" ${doos} ${kpin("power_in", 0, 5.08, 270, "VCC", "14")} ${kpin("power_in", 0, -5.08, 90, "GND", "7")})))`;
  const IEEE = `(kicad_symbol_lib (version 20251024) (generator "proef")
    (symbol "7401" (property "Reference" "U" (at 0 0 0)) (property "Value" "7401" (at 0 0 0))
      (symbol "7401_0_1" ${kpin("power_in", 0, 7.62, 270, "VCC", "14")} ${kpin("power_in", 0, -7.62, 90, "GND", "7")})
      (symbol "7401_1_1" ${doos} ${kpin("input", -5.08, 0, 0, "A", "1")} ${kpin("output", 5.08, 0, 180, "Y", "3")})
      (symbol "7401_2_1" ${doos} ${kpin("input", -5.08, 0, 0, "A", "4")} ${kpin("output", 5.08, 0, 180, "Y", "6")})))`;
  const { definities } = voegIeeeSamen([...leesKicadSym(STD, { bibliotheek: "Proef" }).definities, ...leesKicadSym(IEEE, { bibliotheek: "Proef_IEEE" }).definities]);
  const def = definities.find((d) => d.data.bibliotheek === "Proef:74LS01");
  const D = "d1";
  let stand = { elements: { [def.id]: def }, diagrams: { [D]: { id: D, naam: "IEEE", diagramType: "schakeling", nodes: [], edges: [] } } };
  const pas = (w) => (stand = { elements: { ...stand.elements, ...w.zet }, diagrams: { ...stand.diagrams, ...w.diagrammen } });
  const meer = alsDeelVanNieuweBehuizing({ id: "U", elementType: "ic", compartimenten: [], data: { definitie: { profielId: "schakeling05", elementId: def.id } } }, stand.elements);
  meer.behuizing.data.stijl = "ieee";
  pas(opDiagram(meer.deel, { x: 100, y: 100 }, stand, D, { [meer.behuizing.id]: meer.behuizing }));
  let laatste = stand.elements.U;
  for (let i = 0; i < 2; i++) {
    const w = plaatsVolgendDeel(laatste, stand, D);
    pas(w);
    laatste = Object.values(w.zet).find((e) => e.data?.behuizing);
  }
  const delen = Object.values(stand.elements).filter((e) => e.data?.behuizing === meer.behuizing.id).sort((a, b) => a.data.eenheid - b.data.eenheid);
  assert.equal(delen.length, 3);
  const store = createDiagramStore();
  store.getState().laadModel({ diagramTypeId: "schakeling", elements: stand.elements, diagrams: stand.diagrams, actiefDiagramId: D });
  const st = () => store.getState();
  const plaats = (t, x, y, extra) => {
    st().addElement({ id: extra.id, naam: extra.naam || "", elementType: t, compartimenten: [], data: {} });
    st().addElementToDiagram(D, extra.id, { x, y }, { meerdereVoorkomens: true });
    return extra.id;
  };
  const trek = (a, b, id) => {
    const c = { id, naam: "", elementType: "draad", source: a, target: b, compartimenten: [], data: {} };
    st().addElement(c);
    dt.elementTypes.find((t) => t.id === "draad").hooks.naVerbinden(c, { s: st(), diagramId: D });
  };
  const v = plaats("voeding", 700, 40, { id: "v5", naam: "+5V" });
  const g = plaats("aarde", 700, 400, { id: "gnd", naam: "GND" });
  trek(`${delen[2].id}_p14`, v, "c1");
  trek(`${delen[2].id}_p7`, g, "c2");
  trek(`${delen[0].id}_p3`, `${delen[1].id}_p4`, "c3");

  const uit = exporteerKicad(st(), D);
  assert.deepEqual(uit.diagnostiek, [], JSON.stringify(uit.diagnostiek));
  const boom = leesRuw(uit.tekst);
  const geplaatst = takkenRuw(boom, "symbol").filter((s) => str(takRuw(s, "lib_id")?.[1]).startsWith("Proef"));
  assert.deepEqual([...new Set(geplaatst.map((s) => str(takRuw(s, "lib_id")[1])))], ["Proef_IEEE:7401"], "één lib_id voor de hele behuizing");
  assert.deepEqual(geplaatst.map((s) => str(takRuw(s, "unit")[1])).sort(), ["1", "2"], "het voedingsdeel is geen eenheid");
  const labels = takkenRuw(boom, "label").map((l) => str(l[1]));
  assert.deepEqual(labels.filter((n) => n === "+5V" || n === "GND").sort(), ["+5V", "+5V", "GND", "GND"], "een label bij de draad en een bij het gedeelde pootje");
  // Teruggelezen (zoals KiCad): 14 en 7 zitten aan de voeding en de aarde.
  const terug = kicadNaarCoreModel(leesKicad(uit.tekst, { bestandsnaam: uit.bestandsnaam }));
  const nettenMet = (nr) => netlijstVan(terug.elements).filter((x) => x.leden.some((l) => l.endsWith(`:${nr}`))).map((x) => x.naam);
  assert.deepEqual(nettenMet("14"), ["+5V"]);
  assert.deepEqual(nettenMet("7"), ["GND"]);
  // De import koppelt het IEEE-lib_id aan dezelfde definitie, in de vorm "ieee".
  const k = koppelAanBibliotheek(terug, [{ projectId: null, elements: { [def.id]: def } }]);
  const beh = k.elements[meer.behuizing.id];
  assert.equal(beh.data.stijl, "ieee");
  assert.equal(beh.data.definitie.elementId, def.id);
});

test("pootjesstijl op één plek: bolletje (pootje een eenheid korter), klok en polariteit, ook bij een import", () => {
  const pen = (nummer, stijl, y) => ({ nummer, naam: "", stijl, x: 0, y, richting: [1, 0], lengte: 2.54, verborgen: false });
  const t = tekenSymbool({ x: 0, y: 0, vormen: [{ soort: "rechthoek", a: [2.54, -5], b: [10, 5], vul: "rand" }], pennen: [pen("1", "line", -2.54), pen("2", "inverted", 0), pen("3", "clock", 2.54), pen("4", "input_low", 5.08)], velden: {}, pinNamenOffset: 0.5, pinNamenVerborgen: true, pinNummersVerborgen: true });
  const d = t.symbool.paden.map((p) => p.d).join(" ");
  assert.match(d, /a /i, "een cirkel (bolletje) in de paden");
  // Het pootje met een bolletje is een eenheid (1,27 mm = 10 px) korter dan de andere.
  const lijnen = [...d.matchAll(/M (-?[\d.]+) (-?[\d.]+) L (-?[\d.]+) (-?[\d.]+)/g)].map((m) => Math.abs(Number(m[3]) - Number(m[1])));
  assert.ok(lijnen.includes(20) && lijnen.includes(10), JSON.stringify(lijnen));
});

test("het simulatiemodel gaat mee naar KiCad: Sim-velden op een geïmporteerd en een nieuw onderdeel, het model van de definitie als bestand", async () => {
  const { onderdeelVoorDefinitie } = await import("../bibliotheek/definitie.js");
  const { simVoorKicad } = await import("./simVelden.js");
  const simVan = (sym) => Object.fromEntries(takkenRuw(sym, "property").filter((p) => str(p[1]).startsWith("Sim.")).map((p) => [str(p[1]), str(p[2])]));
  const symbolen = (tekst) => takkenRuw(leesRuw(tekst), "symbol");

  // ── Een geïmporteerd onderdeel: hier een model gekozen, een ander model, en weer weg ──
  const model = importeer();
  const [d] = Object.values(model.diagrams);
  const r4 = Object.values(model.elements).find((e) => e.naam === "R4");
  assert.equal(r4.data.sim, undefined, "het voorbeeld heeft geen Sim-velden");
  const met = (sim) => ({ elements: { ...model.elements, [r4.id]: { ...r4, data: { ...r4.data, ...(sim ? { sim } : {}) } } }, diagrams: model.diagrams });
  const uit1 = exporteerKicad(met({ device: "R", params: "r=4.7k" }), d.id);
  assert.equal(uit1.gewijzigd, true);
  assert.deepEqual(uit1.diagnostiek, []);
  assert.deepEqual(uit1.bijlagen, []);
  const sym1 = symbolen(uit1.tekst).find((s) => str(takkenRuw(s, "property").find((p) => str(p[1]) === "Reference")?.[2]) === "R4");
  assert.deepEqual(simVan(sym1), { "Sim.Device": "R", "Sim.Params": "r=4.7k" });
  // De velden staan vóór de pennen, verborgen, op de plek van het symbool.
  const veld = takkenRuw(sym1, "property").find((p) => str(p[1]) === "Sim.Device");
  assert.ok(sym1.indexOf(veld) < sym1.findIndex((k) => Array.isArray(k) && (k[0] === "pin" || k[0] === "instances")));
  assert.deepEqual(takRuw(takRuw(veld, "effects"), "hide"), ["hide", "yes"]);
  assert.deepEqual(takRuw(veld, "at").slice(1, 3), takRuw(sym1, "at").slice(1, 3));
  // Teruggelezen staat het model weer bij het onderdeel, en de rest van het bestand is gelijk.
  const terug1 = kicadNaarCoreModel(leesKicad(uit1.tekst, { bestandsnaam: NAAM }));
  assert.deepEqual(terug1.elements[r4.id].data.sim, { device: "R", params: "r=4.7k" });
  assert.deepEqual(leden(terug1.elements), leden(model.elements));
  // Vanuit die stand: een ander model, en daarna geen model meer.
  const uit2 = exporteerKicad({ elements: { ...terug1.elements, [r4.id]: { ...terug1.elements[r4.id], data: { ...terug1.elements[r4.id].data, sim: { device: "R", params: "r=10k" } } } }, diagrams: terug1.diagrams }, d.id);
  assert.deepEqual(simVan(symbolen(uit2.tekst).find((s) => str(takRuw(s, "uuid")[1]) === str(takRuw(sym1, "uuid")[1]))), { "Sim.Device": "R", "Sim.Params": "r=10k" });
  const zonder = { ...terug1.elements[r4.id], data: { ...terug1.elements[r4.id].data } };
  delete zonder.data.sim;
  const uit3 = exporteerKicad({ elements: { ...terug1.elements, [r4.id]: zonder }, diagrams: terug1.diagrams }, d.id);
  assert.deepEqual(simVan(symbolen(uit3.tekst).find((s) => str(takRuw(s, "uuid")[1]) === str(takRuw(sym1, "uuid")[1]))), {});
  // Zonder wijziging blijft een bestand mét Sim-velden letterlijk gelijk.
  assert.equal(exporteerKicad(terug1, d.id).tekst, uit1.tekst);

  // ── Een hier getekend onderdeel met een definitie die een eigen modeltekst heeft ──
  const { st, plaats, trek, D } = tafel();
  const tekst = [".subckt MIJNCHIP in uit", "+ gnd", "R1 in uit 1k", "R2 uit gnd 1k", ".ends MIJNCHIP"].join("\n");
  const def = { id: "def_sim", naam: "Mijn chip", elementType: "onderdeeldefinitie", data: { onderdeeltype: "ic", simModel: tekst }, compartimenten: [{ id: "pootjes", compartmentType: "pootjes", velden: [1, 2, 3].map((n) => ({ id: `v${n}`, naam: `P${n}`, fieldType: "pootje", data: { nummer: String(n) } })) }] };
  st().addElement(def);
  const o = onderdeelVoorDefinitie(def, { soorten: new Set(dt.elementTypes.map((t) => t.id)) });
  const chip = plaats(o.elementType, 400, 300, { data: o.data });
  const r = plaats("weerstand", 700, 300, { data: { sim: { device: "R", params: "r=2k2" } } });
  trek(`${chip}_p2`, `${r}_p1`);
  const sv = simVoorKicad(st().elements[chip], st().elements);
  assert.deepEqual(sv.velden, [["Sim.Device", "SUBCKT"], ["Sim.Pins", "1=in 2=uit 3=gnd"], ["Sim.Library", "MIJNCHIP.lib"], ["Sim.Name", "MIJNCHIP"]]);
  const uit = exporteerKicad(st(), D);
  assert.deepEqual(uit.diagnostiek, [], JSON.stringify(uit.diagnostiek));
  assert.deepEqual(uit.bijlagen, [{ naam: "MIJNCHIP.lib", tekst: `${tekst}\n` }]);
  const terug = kicadNaarCoreModel(leesKicad(uit.tekst, { bestandsnaam: uit.bestandsnaam }));
  assert.deepEqual(terug.elements[chip].data.sim, { device: "SUBCKT", pins: "1=in 2=uit 3=gnd", library: "MIJNCHIP.lib", name: "MIJNCHIP" });
  assert.deepEqual(terug.elements[r].data.sim, { device: "R", params: "r=2k2" });
  // Een `.model` in de definitie: de pinnen op de naam van het pootje (een led: A en K).
  const { st: st3, plaats: plaats3 } = tafel();
  st3().addElement({ id: "def_led", naam: "Gele led", elementType: "onderdeeldefinitie", data: { onderdeeltype: "led", simModel: ".model MIJNLED D(is=4e-19 n=2 rs=5)" }, compartimenten: [] });
  const led = plaats3("led", 300, 300, { data: { definitie: "def_led" } });
  const namen = Object.fromEntries(Object.values(st3().elements).filter((p) => p.data?.randVan === led).map((p) => [p.naam, String(p.data.nummer)]));
  assert.deepEqual(simVoorKicad(st3().elements[led], st3().elements).velden, [["Sim.Pins", `${namen.A}=A ${namen.K}=K`], ["Sim.Library", "MIJNLED.lib"], ["Sim.Name", "MIJNLED"]]);
  // Een onderdeel zonder gekozen model krijgt geen velden: de standaardmodellen van de vertaler gaan niet mee.
  const { st: st2, plaats: plaats2, D: D2 } = tafel();
  plaats2("led", 300, 300);
  assert.doesNotMatch(exporteerKicad(st2(), D2).tekst, /Sim\./);
});
