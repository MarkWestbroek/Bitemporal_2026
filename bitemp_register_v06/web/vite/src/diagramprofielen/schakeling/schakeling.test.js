// schakeling.test.js — het profiel "elektronische schakeling": descriptor, KiCad-lezer,
// kernmodel, vormen en controle. Het voorbeeld is het net uit de vraag van Mark (08-12-2026):
// één verbinding van IC1 pootje 1 naar C2 (+), R4 (a), T2 (B) en aarde.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/schakeling.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { valideerDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../diagramcore/types/erfenis.js";
import { magNaarZichzelf } from "../../diagramcore/types/naarZichzelf.js";
import { tekenDiagram, naarSvg } from "../../diagramcore/tekenaar/index.js";
import { schakelingDiagramType, elementTypes } from "./descriptor.js";
import { SCHAKELING_SHAPETYPES, dradenOpVoorkomen } from "./vormen.js";
import { tekenbareVorm } from "../../diagramcore/types/shapeType.js";
import { controleerNet, controleerPootje, netlijstVan, netlijstTekst } from "./controle.js";
import { leesSexpr, tak, waarde, isVerborgen } from "./kicad/sexpr.js";
import { leesKicad } from "./kicad/leesKicad.js";
import { leesKicadNetlijst, nettenAlsLeden, vergelijkNetten } from "./kicad/netlijst.js";
import { kicadNaarCoreModel, typeVan } from "./kicad/naarCoreModel.js";
import { VOORBEELD_HOOFD, VOORBEELD_FILTER, VOORBEELD_NETTEN } from "./kicad/voorbeeld.js";

const genormaliseerd = () => {
  const dt = kopieVoorNormalisatie(schakelingDiagramType);
  assert.deepEqual(normaliseerErfenis(dt), []);
  return dt;
};
const lees = (metBlad = true) => leesKicad(VOORBEELD_HOOFD, { bestandsnaam: "voorbeeld.kicad_sch", leesBlad: (n) => (metBlad && n === "filter.kicad_sch" ? VOORBEELD_FILTER : null) });
const perNaam = (netten) => Object.fromEntries(netten.map((n) => [n.naam, [...n.leden].sort()]));

test("descriptor is geldig; de subtypen erven vorm, eigenschappen en bereik", () => {
  assert.deepEqual(valideerDiagramType(schakelingDiagramType), []);
  const dt = genormaliseerd();
  const type = (id) => dt.elementTypes.find((t) => t.id === id);
  // Een subtype van onderdeel tekent met dezelfde vorm en draagt dezelfde eigenschappen.
  for (const id of ["weerstand", "condensator", "opamp", "regelaar", "ic", "stekker"]) {
    assert.equal(type(id).shape, "sch-onderdeel", id);
    assert.ok(type(id).properties.some((p) => p.key === "waarde"), id);
    assert.equal(type(id).resizebaar, false, id);
  }
  // Het pootje mag op elk soort onderdeel, ook op een subschakeling.
  for (const id of ["onderdeel", "weerstand", "opamp", "subschakeling"]) assert.ok(type("pootje").randElement.ouderTypes.includes(id), id);
  // Een draad loopt van pootje naar net; aarde en voeding zijn netten.
  // Tekenen mag ook naar een pootje en vanaf een net; naVerbinden zet dat om (bedraad.js).
  const regels = type("draad").verbindingsregels;
  assert.deepEqual(regels[0].bron.elementTypes, ["pootje"]);
  for (const id of ["net", "aarde", "voeding", "pootje"]) assert.ok(regels[0].doel.elementTypes.includes(id), id);
  for (const id of ["net", "aarde", "voeding"]) assert.ok(regels[1].bron.elementTypes.includes(id), id);
  assert.deepEqual(regels[1].doel.elementTypes, ["pootje"]);
  // Elk soort onderdeel erft de hook die het zijn pootjes geeft; een subschakeling doet er niets mee.
  for (const id of ["onderdeel", "weerstand", "opamp"]) assert.equal(typeof type(id).hooks?.naPlaatsen, "function", id);
  assert.equal(magNaarZichzelf(type("draad")), false);
  // Een net staat zo vaak op een diagram als nodig; aarde en voeding erven dat.
  for (const id of ["net", "aarde", "voeding"]) assert.equal(type(id).meerdereVoorkomens, true, id);
  // De subschakeling opent zijn binnenkant en draagt die als uitwerking in de boom.
  assert.equal(type("subschakeling").gedragsVerwijzing, true);
  assert.equal(type("subschakeling").shape, "sch-blok");
  assert.ok(type("subschakeling").properties.some((p) => p.key === "gedragDiagramId"));
  // Elk type heeft een icoon-id in de eigen naamruimte of uit de gedeelde set.
  for (const t of elementTypes) assert.ok(t.icoon || t.erft, `${t.id} heeft een icoon`);
});

test("alle vormen zijn tekenbaar", () => {
  for (const st of SCHAKELING_SHAPETYPES) assert.ok(tekenbareVorm(st.id), st.id);
});

test("S-expressies: lijsten, tekst met aanhalingstekens, verborgen in oude en nieuwe schrijfwijze", () => {
  const l = leesSexpr('(a (b 1 "twee \\"drie\\"") (c hide) (d (hide yes)) (e (hide no)))');
  assert.equal(l[0], "a");
  assert.deepEqual(tak(l, "b"), ["b", "1", 'twee "drie"']);
  assert.equal(waarde(l, "b"), "1");
  assert.equal(isVerborgen(tak(l, "c")), true);
  assert.equal(isVerborgen(tak(l, "d")), true);
  assert.equal(isVerborgen(tak(l, "e")), false);
  assert.throws(() => leesSexpr("(a (b)"), /niet afgesloten/);
  assert.throws(() => leesKicad("(export)"), /Geen KiCad-schema/);
});

test("lezer: één net met vijf uiteinden, over het blad heen", () => {
  const schema = lees();
  assert.equal(schema.bladen.length, 2);
  assert.equal(schema.aantalOnderdelen, 5);
  assert.deepEqual(perNaam(nettenAlsLeden(schema)), VOORBEELD_NETTEN);
  const gnd = schema.netten.find((n) => n.naam === "GND");
  assert.equal(gnd.soort, "aarde");
  assert.equal(schema.netten.find((n) => n.naam === "UIT").soort, "net");
  // T2 pootje 2 (C) is gemerkt als niet aangesloten; IC1 pootje 2 hangt nergens aan (geen net).
  const t2 = schema.bladen[0].symbolen.find((s) => s.ref === "T2");
  assert.equal(t2.pennen.find((p) => p.nummer === "2").nietAangesloten, true);
  assert.deepEqual(schema.diagnostiek, []);
});

test("lezer: een kruising zonder knooppunt verbindt niet, een pootje óp een draad wel", () => {
  // Het voedingssymbool GND staat midden op de draad van IC1 naar R4: verbonden.
  assert.ok(perNaam(nettenAlsLeden(lees())).GND.includes("IC1:1"));
  // Zonder de knooppunten op (70,50) vallen C2 en T2 van het net af: hun draden eindigen op
  // de draad, en dat telt (zoals in KiCad) alleen op een eindpunt of een knooppunt… maar een
  // draadeinde óp een draad verbindt wel. Toets daarom een echte kruising.
  const kruis = VOORBEELD_HOOFD.replace("(junction (at 70 50) (diameter 0) (color 0 0 0 0))", "").replace("(wire (pts (xy 70 50) (xy 70 60))", "(wire (pts (xy 70 45) (xy 70 60))").replace("(wire (pts (xy 70 50) (xy 70 40))", "(wire (pts (xy 70 45) (xy 70 40))");
  const netten = perNaam(nettenAlsLeden(leesKicad(kruis, { leesBlad: () => VOORBEELD_FILTER })));
  assert.ok(!netten.GND.includes("C2:1"), "C2 kruist de draad alleen");
  assert.ok(!netten.GND.includes("T2:1"));
});

test("lezer: een ontbrekend onderliggend blad wordt gemeld", () => {
  const schema = lees(false);
  assert.equal(schema.bladen.length, 1);
  assert.match(schema.diagnostiek[0].tekst, /filter.*niet meegeleverd/);
  assert.deepEqual(perNaam(nettenAlsLeden(schema)).UIT, ["C2:2", "R4:2", "T2:3"]);
});

test("toets tegen een netlijst van KiCad: gelijk, en een verschil wordt gevonden", () => {
  const net = (naam, leden) => `(net (code "1") (name "${naam}") ${leden.map((l) => `(node (ref "${l.split(":")[0]}") (pin "${l.split(":")[1]}"))`).join(" ")})`;
  const kicad = (netten) => leesKicadNetlijst(`(export (version "E") (components (comp (ref "R4") (value "10k"))) (nets ${Object.entries(netten).map(([n, l]) => net(n, l)).join(" ")} ${net("unconnected-(IC1-Pad2)", ["IC1:2"])}))`);
  const goed = vergelijkNetten(nettenAlsLeden(lees()), kicad({ GND: VOORBEELD_NETTEN.GND, "/UIT": VOORBEELD_NETTEN.UIT }).netten);
  assert.deepEqual([goed.gelijk, goed.verschillen, goed.naamVerschillen, goed.overgeslagen], [2, [], [], 1]);
  const fout = vergelijkNetten(nettenAlsLeden(lees()), kicad({ GND: VOORBEELD_NETTEN.GND.slice(1), "/UIT": VOORBEELD_NETTEN.UIT }).netten);
  assert.equal(fout.verschillen.length, 1);
  assert.match(fout.verschillen[0], /te veel C2:1/);
});

test("het soort onderdeel volgt uit het symbool en de waarde, anders uit de referentie", () => {
  const t = (libId, ref, w = "") => typeVan({ libId, ref, waarde: w });
  assert.equal(t("Device:R", "R1"), "weerstand");
  assert.equal(t("Device:R_Potentiometer", "RV1"), "potmeter");
  assert.equal(t("Device:C_Polarized", "C1"), "condensator");
  assert.equal(t("Device:L", "L1"), "spoel");
  assert.equal(t("Device:LED", "D1"), "led");
  assert.equal(t("Device:D_Zener", "D2"), "diode");
  assert.equal(t("Device:Q_NPN_BCE", "Q1"), "transistor");
  assert.equal(t("Amplifier_Operational:TL072", "U1", "TL072"), "opamp");
  assert.equal(t("Custom:IC", "U2", "NE5532"), "opamp");
  assert.equal(t("Regulator_Linear:AMS1117-5.0", "U3", "AMS1117-5.0"), "regelaar");
  assert.equal(t("Custom:AMS1117-5.0", "U3", "AMS1117-5.0"), "regelaar");
  assert.equal(t("74xx:74HCT595", "U4", "74HCT595"), "ic");
  assert.equal(t("Connector_Generic:Conn_02x12_Odd_Even", "J1"), "stekker");
  assert.equal(t("Switch:SW_Push", "SW1"), "schakelaar");
  assert.equal(t("Device:Crystal", "Y1"), "kristal");
  assert.equal(t("Onbekend:Ding", "Z9"), "onderdeel");
});

test("kernmodel: onderdelen met pootjes op de rand, één net-element, draden naar het voorkomen", () => {
  const model = kicadNaarCoreModel(lees());
  const els = Object.values(model.elements);
  const metNaam = (naam) => els.find((e) => e.naam === naam && !e.source);
  assert.equal(model.diagramTypeId, "schakeling");
  assert.equal(Object.keys(model.diagrams).length, 2);
  assert.equal(metNaam("R4").elementType, "weerstand");
  assert.equal(metNaam("C2").elementType, "condensator");
  assert.equal(metNaam("T2").elementType, "transistor");
  assert.equal(metNaam("R4").data.waarde, "10k");
  assert.equal(metNaam("GND").elementType, "aarde");
  assert.equal(els.filter((e) => e.elementType === "aarde").length, 1, "GND is één element, ook over het blad heen");

  // Elk pootje hoort bij zijn onderdeel (randVan) en staat er relatief op.
  const r4 = metNaam("R4");
  const pootjes = els.filter((e) => e.elementType === "pootje" && e.data.randVan === r4.id);
  assert.deepEqual(pootjes.map((p) => p.data.nummer).sort(), ["1", "2"]);
  // De twee pootjes van een weerstand zijn gelijkwaardig; die van een elco niet.
  assert.deepEqual(pootjes.map((p) => p.data.uitwisselbaar), ["a", "a"]);
  const c2 = els.filter((e) => e.elementType === "pootje" && e.data.randVan === metNaam("C2").id);
  assert.deepEqual(c2.map((p) => p.data.uitwisselbaar), [undefined, undefined]);
  assert.deepEqual(c2.map((p) => p.naam).sort(), ["+", "-"]);
  // De streep boven een naam (~{IN}) blijft leesbaar.
  assert.ok(els.some((e) => e.elementType === "pootje" && e.naam === "I̅N̅"));
  assert.equal(els.find((e) => e.elementType === "pootje" && e.data.randVan === metNaam("T2").id && e.data.nummer === "2").data.nietAangesloten, true);

  // De netlijst van het model is die van het schema.
  assert.deepEqual(perNaam(netlijstVan(model.elements)), VOORBEELD_NETTEN);
  assert.equal(netlijstTekst(model.elements), "GND: C2:1 IC1:1 R1:2 R4:1 T2:1\nUIT: C2:2 R1:1 R4:2 T2:3\n");

  // Elke draad wijst op elk diagram waar hij staat naar bestaande voorkomens.
  for (const d of Object.values(model.diagrams)) {
    const ids = new Set(d.nodes.map((n) => n.nodeId ?? n.elementId));
    for (const [draadId, paar] of Object.entries(d.connectorVoorkomens)) {
      assert.ok(model.elements[draadId], draadId);
      assert.ok(ids.has(paar.bronNodeId) && ids.has(paar.doelNodeId), draadId);
    }
    for (const n of d.nodes) assert.ok(model.elements[n.elementId], n.elementId);
  }
});

test("kernmodel: een onderliggend blad is een subschakeling; zijn poort verbindt buiten en binnen", () => {
  const model = kicadNaarCoreModel(lees());
  const els = Object.values(model.elements);
  const sub = els.find((e) => e.elementType === "subschakeling");
  assert.equal(sub.naam, "filter");
  const [hoofd, binnen] = Object.values(model.diagrams);
  assert.equal(sub.data.gedragDiagramId, binnen.id, "dubbelklik opent het blad");
  const poort = els.find((e) => e.elementType === "pootje" && e.data.randVan === sub.id);
  assert.equal(poort.naam, "IN");
  // Dezelfde poort staat op beide diagrammen: buiten op het blok, binnen los (groter, met naam).
  const buiten = hoofd.nodes.find((n) => n.elementId === poort.id);
  const inwendig = binnen.nodes.find((n) => n.elementId === poort.id);
  assert.ok(buiten && inwendig);
  assert.ok(inwendig.size.width > buiten.size.width);
  // Twee draden: één buiten, één binnen; de controle vindt dat goed.
  const draden = els.filter((e) => e.elementType === "draad" && e.source === poort.id);
  assert.equal(draden.length, 2);
  assert.ok(hoofd.connectorVoorkomens[`${poort.id}:d`] && binnen.connectorVoorkomens[`${poort.id}:in`]);
  assert.deepEqual(controleerPootje(poort, { elements: model.elements }), []);
});

test("tekenen: de stip staat alleen waar drie of meer draden samenkomen", () => {
  const model = kicadNaarCoreModel(lees());
  const dt = genormaliseerd();
  const [hoofd, binnen] = Object.values(model.diagrams);
  for (const d of [hoofd, binnen]) {
    const uit = tekenDiagram({ diagram: d, elements: model.elements, descriptor: dt, thema: "light", controleer: true });
    assert.deepEqual(uit.fouten || [], [], d.naam);
    assert.ok(uit.boom);
  }
  const svg = naarSvg(tekenDiagram({ diagram: hoofd, elements: model.elements, descriptor: dt, thema: "light" }).boom);
  // Het net UIT heeft op het hoofdblad twee voorkomens: de splitsing bij R4, C2 en T2 (drie
  // draden: een stip) en het label bij de bladpen (één draad: geen stip). De tweede stip ligt
  // op de aarde: twee draden komen samen vóór ze het symbool bereiken (een splitsing naast het
  // punt van het net, uit de ligging van de draden).
  assert.equal((svg.match(/dc-sch-stip/g) || []).length, 2);
  const uitNet = Object.values(model.elements).find((e) => e.naam === "UIT");
  const voorkomens = hoofd.nodes.filter((n) => n.elementId === uitNet.id);
  assert.equal(voorkomens.length, 2);
  const graden = voorkomens.map((node) => dradenOpVoorkomen({ element: uitNet, diagram: hoofd, elementen: model.elements, node, maat: { w: 8, h: 8 } }).length).sort();
  assert.deepEqual(graden, [1, 3]);
  // Zonder eigen voorkomen (en meer dan één op het diagram) is de graad onbekend.
  assert.equal(dradenOpVoorkomen({ element: uitNet, diagram: hoofd, elementen: model.elements, node: null, maat: { w: 8, h: 8 } }), null);
  // De naam van onderdeel en net staat in de tekening; de waarde ook.
  for (const t of ["R4", "10k", "UIT", "BC547"]) assert.ok(svg.includes(`>${t}<`), t);
});

test("controle: een net verbindt minstens twee pootjes; een pootje hangt aan één net", () => {
  const model = kicadNaarCoreModel(lees());
  const els = model.elements;
  const lijst = Object.values(els);
  const ctx = { elements: els };
  assert.deepEqual(controleerNet(lijst.find((e) => e.naam === "UIT"), ctx), []);
  assert.match(controleerNet({ id: "los", elementType: "net" }, ctx)[0].tekst, /niets op dit net aangesloten/);
  // IC1 pootje 2 hangt nergens aan; T2 pootje 2 is bewust niet aangesloten.
  const ic1 = lijst.find((e) => e.naam === "IC1");
  const los = lijst.find((e) => e.elementType === "pootje" && e.data.randVan === ic1.id && e.data.nummer === "2");
  assert.match(controleerPootje(los, ctx)[0].tekst, /Niet aangesloten/);
  const nc = lijst.find((e) => e.elementType === "pootje" && e.data.nietAangesloten);
  assert.deepEqual(controleerPootje(nc, ctx), []);
  // Twee netten op één pootje.
  const aan = lijst.find((e) => e.elementType === "pootje" && e.data.randVan === ic1.id && e.data.nummer === "1");
  const dubbel = { ...els, extra: { id: "extra", elementType: "draad", source: aan.id, target: lijst.find((e) => e.naam === "UIT").id } };
  assert.match(controleerPootje(aan, { elements: dubbel })[0].tekst, /2 netten/);
});

test("de waarde van een passief onderdeel heeft eigen velden per soort, naast die van elk onderdeel", async () => {
  const { schakelingDiagramType } = await import("./descriptor.js");
  const { normaliseerErfenis, kopieVoorNormalisatie } = await import("../../diagramcore/types/erfenis.js");
  const kopie = kopieVoorNormalisatie(schakelingDiagramType);
  normaliseerErfenis(kopie);
  const velden = (id) => kopie.elementTypes.find((t) => t.id === id).properties.map((p) => p.key);
  for (const id of ["weerstand", "condensator", "spoel", "potmeter"]) {
    assert.ok(velden(id).includes("waarde") && velden(id).includes("tolerantie"), id);
  }
  assert.ok(velden("weerstand").includes("reeks") && velden("weerstand").includes("vermogen"));
  assert.ok(velden("condensator").includes("maxSpanning"));
  assert.equal(velden("transistor").includes("tolerantie"), false);
});
