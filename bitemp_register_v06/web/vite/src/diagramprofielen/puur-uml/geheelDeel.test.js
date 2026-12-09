// geheelDeel.test.js — puur-uml 2.0.0: aggregatie en compositie zoals EA (deel = bron, geheel =
// doel, ruit aan het doel), met de migratie van oude modellen (plan "Geheel en deel — UML zoals EA").
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/puur-uml/geheelDeel.test.js

import test from "node:test";
import assert from "node:assert/strict";
import { migreerGeheelDeel, nieuwGeheelDeel, spiegelLijn, telOudeRichting, telOudType, valideerAssociatie, heeftRuit } from "./geheelDeel.js";
import { puurUmlDiagramType } from "./index.js";
import { createDiagramStore } from "../../diagramcore/model/createDiagramStore.js";
import { wijstNaarOuder, regelsVoorStijl } from "../../diagramcore/types/layoutStijl.js";
import { effectiefType, soortSleutel } from "../../diagramcore/types/subtype.js";
import { registreerPuurUml } from "./index.js";
import { getDiagramType, verbindingsregelsVan } from "../../diagramcore/types/typeRegistry.js";
import { bouwHierarchie } from "../../studio/boomRegels.js";
import { vindConnectorTypes } from "../../diagramcore/canvas/materialiseerConnectoren.js";
import { boomRelatiesVan, boomOuderVan, hangOmOnder, waaromNietOnder } from "../../diagramcore/model/omhangen.js";
import { tekenDiagram } from "../../diagramcore/tekenaar/index.js";

/** Een model van vóór 2.0.0: Auto ◆— Wiel (geheel = bron). */
const oud = () => ({
  elements: {
    auto: { id: "auto", naam: "Auto", elementType: "klasse", compartimenten: [], data: {} },
    wiel: { id: "wiel", naam: "Wiel", elementType: "klasse", compartimenten: [], data: {} },
    c1: {
      id: "c1", naam: "", elementType: "compositie", source: "auto", target: "wiel", compartimenten: [],
      data: { bronKardinaliteit: "1", doelKardinaliteit: "4", doelRolNaam: "wielen", doelNavigeerbaar: "ja", beschrijving: "x" },
    },
    a1: { id: "a1", naam: "", elementType: "associatie", source: "auto", target: "wiel", compartimenten: [], data: { doelKardinaliteit: "*" } },
  },
  diagrams: {
    d1: {
      id: "d1", naam: "D", nodes: [{ elementId: "auto", position: { x: 0, y: 0 } }, { elementId: "wiel", position: { x: 0, y: 300 } }],
      lijnen: {
        c1: { knikken: [{ x: 1, y: 1 }, { x: 2, y: 2 }], sourceHandle: "source-bottom", targetHandle: "target-top", labelOffsets: { bron: { x: 5, y: 0 }, midden: { x: 1, y: 1 } }, vorm: "hoekig" },
        a1: { knikken: [{ x: 9, y: 9 }] },
      },
    },
  },
});

test("migratie: bron en doel wisselen, de uiteinden mee; het type wordt associatie met de ruit als eigenschap", () => {
  const uit = migreerGeheelDeel(oud());
  const c = uit.elements.c1;
  assert.equal(c.source, "wiel", "bron = het deel");
  assert.equal(c.target, "auto", "doel = het geheel");
  assert.equal(c.elementType, "associatie", "3.0.0: geen eigen type meer");
  assert.equal(c.geheelAanDoel, undefined, "het merkteken vervalt");
  assert.ok(heeftRuit(c));
  assert.deepEqual(c.data, { doelKardinaliteit: "1", bronKardinaliteit: "4", bronRolNaam: "wielen", bronNavigeerbaar: "ja", beschrijving: "x", aggregatie: "samengesteld" });
  // De lijn op het diagram: knikken achterstevoren, vaste zijden en labels per kant gewisseld.
  assert.deepEqual(uit.diagrams.d1.lijnen.c1, {
    knikken: [{ x: 2, y: 2 }, { x: 1, y: 1 }], sourceHandle: "source-top", targetHandle: "target-bottom",
    labelOffsets: { midden: { x: 1, y: 1 }, doel: { x: 5, y: 0 } }, vorm: "hoekig",
  });
  // Een associatie blijft zoals hij is.
  assert.deepEqual(uit.elements.a1, oud().elements.a1);
  assert.deepEqual(uit.diagrams.d1.lijnen.a1, { knikken: [{ x: 9, y: 9 }] });
  assert.equal(uit.elements.a1.source, "auto");
});

test("migratie is idempotent: na het omzetten niets meer te doen", () => {
  const een = migreerGeheelDeel(oud());
  assert.equal(migreerGeheelDeel(een), null);
  assert.equal(telOudeRichting(oud()), 1);
  assert.equal(telOudeRichting(een), 0);
  assert.equal(telOudType(oud()), 1);
  assert.equal(telOudType(een), 0);
});

test("migratie van een model op 2.0.0 (al in de nieuwe richting): alleen het type omzetten, niet omdraaien", () => {
  const m = oud();
  m.elements.c1 = { ...m.elements.c1, source: "wiel", target: "auto", geheelAanDoel: true, elementType: "aggregatie", data: { doelKardinaliteit: "1" } };
  const uit = migreerGeheelDeel(m);
  assert.deepEqual(uit.elements.c1, { id: "c1", naam: "", elementType: "associatie", source: "wiel", target: "auto", compartimenten: [], data: { doelKardinaliteit: "1", aggregatie: "gedeeld" } });
  assert.equal(uit.diagrams, undefined, "de lijnen op de diagrammen blijven zoals ze zijn");
});

test("boomstijl: de lat gaat mee naar het geheel (nu het doel)", () => {
  assert.equal(spiegelLijn({ vorm: "boom" }).boomOuder, "doel");
  assert.equal(spiegelLijn({ vorm: "boom", boomOuder: "doel" }).boomOuder, undefined);
});

test("nieuw = al goed: wat nog met het oude type binnenkomt wordt een associatie; de store laat laden ongemoeid", () => {
  assert.equal(nieuwGeheelDeel(oud().elements.c1).elementType, "associatie");
  assert.deepEqual(nieuwGeheelDeel(oud().elements.a1), oud().elements.a1, "een associatie blijft zoals ze is");
  const useStore = createDiagramStore({ nieuwElement: puurUmlDiagramType.hooks.nieuwElement });
  useStore.getState().laadModel(oud());
  assert.equal(useStore.getState().elements.c1.elementType, "compositie", "laden: ongemoeid (de migratie beslist over de richting)");
  // Een lezer of een plan dat het oude type nog maakt, in de nieuwe richting (deel → geheel).
  useStore.getState().addElement({ id: "c2", elementType: "aggregatie", source: "wiel", target: "auto", compartimenten: [], data: {} });
  const c2 = useStore.getState().elements.c2;
  assert.deepEqual([c2.elementType, c2.data.aggregatie, c2.source, c2.target], ["associatie", "gedeeld", "wiel", "auto"]);
});

test("omzetten is een eigenschap wijzigen: zelfde element, zelfde type, andere ruit", () => {
  const useStore = createDiagramStore({ nieuwElement: puurUmlDiagramType.hooks.nieuwElement });
  useStore.getState().laadModel(oud());
  const assoc = puurUmlDiagramType.elementTypes.find((e) => e.id === "associatie");
  const ruit = () => effectiefType(assoc, useStore.getState().elements.a1).edgePresentatie.markerEnd;
  assert.equal(ruit(), undefined);
  for (const [waarde, marker, sleutel] of [["gedeeld", "ruit-open", "associatie#aggregatie"], ["samengesteld", "ruit", "associatie#compositie"], ["", undefined, "associatie"]]) {
    const el = useStore.getState().elements.a1;
    useStore.getState().updateElement("a1", { data: { ...el.data, aggregatie: waarde } });
    assert.equal(ruit(), marker);
    assert.equal(useStore.getState().elements.a1.elementType, "associatie");
    assert.equal(soortSleutel(assoc, useStore.getState().elements.a1), sleutel);
  }
});

test("descriptor: de ruit is een elementsubtype van de associatie; de compositie wijst naar de ouder, de boom omgekeerd", () => {
  registreerPuurUml();
  const dt = getDiagramType("puur-uml");
  const assoc = dt.elementTypes.find((e) => e.id === "associatie");
  assert.deepEqual(assoc.subtypes.map((s) => [s.id, s.value, s.inPalet]), [["aggregatie", "gedeeld", true], ["compositie", "samengesteld", true]]);
  const comp = effectiefType(assoc, { data: { aggregatie: "samengesteld" } });
  assert.equal(comp.edgePresentatie.markerEnd, "ruit");
  assert.equal(comp.edgePresentatie.markerStart, undefined);
  assert.deepEqual([comp.label, comp.aard, wijstNaarOuder(comp)], ["Compositie", "insluiting", true]);
  assert.deepEqual([assoc.aard, wijstNaarOuder(assoc)], ["associatie", false], "de kale associatie wijst niet naar een ouder");
  // De hiërarchie noemt het elementsubtype; bij registratie komt de voorwaarde op de eigenschap erbij.
  assert.deepEqual(dt.hierarchie, ["bevat", { type: "associatie", subtype: "compositie", omgekeerd: true }]);
  // De voorwaarde is afgeleid: leesbaar voor de boom, maar niet opsombaar, dus niet in een geschreven profiel.
  assert.deepEqual(dt.hierarchie[1].waar, { aggregatie: "samengesteld" });
  assert.ok(!JSON.stringify(dt.hierarchie).includes("waar"));
  assert.equal(dt.versie, "3.0.0");
  // De leesvolgorde leest een associatie met een ruit van geheel naar deel, de kale van bron naar doel.
  const regels = regelsVoorStijl(dt);
  assert.ok(regels.omgekeerd.includes("associatie#compositie") && regels.omgekeerd.includes("associatie#aggregatie"));
  assert.ok(regels.stroom.includes("associatie") && !regels.omgekeerd.includes("associatie"));
});

test("de associatie is een soort klasse: attributen, operaties en abstract geërfd; zelf een connector", () => {
  registreerPuurUml();
  const dt = getDiagramType("puur-uml");
  const t = (id) => dt.elementTypes.find((e) => e.id === id);
  const assoc = t("associatie");
  assert.equal(assoc.erft, "klasse");
  assert.equal(assoc.isConnector, true);
  assert.deepEqual(assoc.compartments.map((c) => [c.id, c.fieldType]), [["attributen", "attribuut"], ["operaties", "operatie"]]);
  for (const key of ["kleur", "abstract", "bronRolNaam", "doelKardinaliteit", "aggregatie", "afgeleid"]) assert.ok(assoc.properties.some((p) => p.key === key), key);
  assert.match(assoc.omschrijving, /zonder attributen of operaties is onze oplossing voor de gewone associatie/);
  // Classifier: abstract zit op alle vier.
  for (const id of ["klasse", "interface", "enumeratie", "datatype"]) {
    assert.equal(t(id).erft, "classifier");
    assert.ok(t(id).properties.some((p) => p.key === "abstract"), id);
  }
  assert.equal(t("classifier").isAbstract, true);
  // De rem: wie "klasse" noemt, krijgt de associatie er niet bij (realisatie: klasse → interface).
  assert.deepEqual(verbindingsregelsVan(t("realisatie")), [{ bron: ["klasse"], doel: ["interface"] }]);
});

test("een associatie(klasse) als uiteinde: van associatie, generalisatie en dependency; een ruit ook tussen interfaces", () => {
  registreerPuurUml();
  const dt = getDiagramType("puur-uml");
  const aanbod = (van, naar) => vindConnectorTypes(dt, { id: "x", elementType: van }, { id: "y", elementType: naar }).map((c) => c.id).sort();
  assert.deepEqual(aanbod("associatie", "klasse"), ["associatie", "dependency", "generalisatie"]);
  assert.deepEqual(aanbod("klasse", "associatie"), ["associatie", "dependency", "generalisatie"]);
  assert.ok(aanbod("interface", "enumeratie").includes("associatie"), "dus ook met een ruit: het is dezelfde associatie");
  assert.ok(!aanbod("datatype", "klasse").includes("associatie"), "een datatype heeft geen identiteit");
});

test("de boom: delen onder hun geheel via een associatie met een dichte ruit, niet via een kale of open", () => {
  registreerPuurUml();
  const dt = getDiagramType("puur-uml");
  const el = (id) => ({ id, naam: id, elementType: "klasse", compartimenten: [], data: {} });
  const lijn = (id, bron, doel, aggregatie) => ({ id, naam: "", elementType: "associatie", source: bron, target: doel, compartimenten: [], data: aggregatie ? { aggregatie } : {} });
  const elements = { auto: el("auto"), wiel: el("wiel"), stoel: el("stoel"), weg: el("weg"), c: lijn("c", "wiel", "auto", "samengesteld"), a: lijn("a", "stoel", "auto", "gedeeld"), k: lijn("k", "auto", "weg") };
  const { ouderVan } = bouwHierarchie(elements, dt.hierarchie);
  assert.deepEqual([...ouderVan], [["wiel", "auto"]]);
  // Een deel van een associatieklasse: de verbinding is geen knoop in de boom, dus het deel blijft
  // een wortel en verdwijnt niet.
  const metKlasse = { ...elements, cijfer: el("cijfer"), d: lijn("d", "cijfer", "k", "samengesteld") };
  const boom = bouwHierarchie(metKlasse, dt.hierarchie);
  assert.equal(boom.ouderVan.get("cijfer"), undefined);
  assert.deepEqual([...boom.ouderVan], [["wiel", "auto"]]);
});

test("controles op de associatie: compositie met meer dan één geheel; zichzelf als uiteinde", () => {
  const a = (data, extra = {}) => ({ id: "a", elementType: "associatie", source: "x", target: "y", data, ...extra });
  assert.deepEqual(valideerAssociatie(a({ aggregatie: "samengesteld", doelKardinaliteit: "0..1" })), []);
  assert.deepEqual(valideerAssociatie(a({ aggregatie: "samengesteld" })), []);
  assert.match(valideerAssociatie(a({ aggregatie: "samengesteld", doelKardinaliteit: "1..*" }))[0].tekst, /hooguit één geheel/);
  assert.deepEqual(valideerAssociatie(a({ aggregatie: "gedeeld", doelKardinaliteit: "*" })), [], "een aggregatie mag gedeeld zijn");
  // Kring: a → b (een associatie) → a.
  const elements = { a: a({}, { target: "b" }), b: { id: "b", elementType: "associatie", source: "a", target: "z", data: {} } };
  assert.match(valideerAssociatie(elements.a, { elements })[0].tekst, /zichzelf als uiteinde/);
  assert.equal(valideerAssociatie(elements.a, { elements })[0].niveau, "waarschuwing");
  assert.deepEqual(valideerAssociatie(a({}), { elements: { x: { id: "x" }, y: { id: "y" } } }), []);
});

test("omhangen met een omgekeerde hiërarchie: het kind is de bron, de ouder het doel", () => {
  const typen = {
    klasse: { id: "klasse" },
    deelVan: { id: "deelVan", isConnector: true, aard: "insluiting", bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] } },
  };
  const hier = [{ type: "deelVan", omgekeerd: true }];
  const useStore = createDiagramStore();
  const s = useStore.getState();
  for (const id of ["a", "b", "c"]) s.addElement({ id, naam: id, elementType: "klasse", compartimenten: [], data: {} });
  assert.equal(hangOmOnder(useStore, typen, hier, "b", "a").ok, true);
  const rel = boomRelatiesVan(useStore.getState().elements, typen, hier, "b");
  assert.equal(rel.length, 1);
  assert.equal(rel[0].source, "b");
  assert.equal(rel[0].target, "a");
  assert.equal(boomOuderVan(hier, rel[0]), "a");
  // Kring: a onder b kan niet meer.
  assert.equal(waaromNietOnder(useStore.getState().elements, typen, hier, "a", "b"), "kring");
  // Verhuizen: b onder c haalt de relatie naar a weg.
  assert.equal(hangOmOnder(useStore, typen, hier, "b", "c").ok, true);
  const na = boomRelatiesVan(useStore.getState().elements, typen, hier, "b");
  assert.deepEqual(na.map((r) => [r.source, r.target]), [["b", "c"]]);
});

test("tekenaar: een oud model krijgt de ruit aan het geheel, nu het einde van de lijn", () => {
  const m = oud();
  const d = { ...m.diagrams.d1, lijnen: {}, nodes: [{ elementId: "auto", position: { x: 0, y: 0 }, size: { width: 120, height: 60 } }, { elementId: "wiel", position: { x: 0, y: 300 }, size: { width: 120, height: 60 } }] };
  const { boom } = tekenDiagram({ diagram: d, elements: m.elements, descriptor: puurUmlDiagramType, idPrefix: "t" });
  const alle = [];
  const loop = (n) => { if (!n || typeof n !== "object") return; alle.push(n); for (const k of n.kinderen || []) loop(k); };
  loop(boom);
  const ruit = alle.find((n) => n.tag === "polygon" && n.attrs?.points && alle.some((p) => p.tag === "path" && p.attrs?.["data-connector-id"] === "c1"));
  assert.ok(ruit, "een ruit");
  // De ruit ligt bij Auto (het geheel, bovenaan: y tussen 0 en 60+lengte), niet bij Wiel (y ≥ 300).
  const ys = ruit.attrs.points.split(" ").map((p) => Number(p.split(",")[1]));
  assert.ok(Math.max(...ys) < 120, `ruit bij het geheel, niet bij het deel (${ruit.attrs.points})`);
});
