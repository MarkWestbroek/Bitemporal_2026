import { test } from "node:test";
import assert from "node:assert/strict";
import { profielSamenvatting, vraagVoorOpdracht, controleerPlan, leesAntwoord, vraagVoorVelden, veldenToepassing, veldCompartimenten, genoemdeTalen, bestaandInMap, bestaandTekst } from "./assistentKern.js";
import { maakWijziging, naarOps, spreidOverlap } from "./wijziging.js";

// Zoals diagramprofielen/usecase (de verbindingsregels en aanwijzingen die ertoe doen).
const useCaseDescriptor = {
  id: "usecase",
  label: "Use case",
  assistent: { aanwijzingen: ["Een associatie verbindt een actor met een use case."], paren: { associatie: [["actor", "usecase"]] } },
  elementTypes: [
    { id: "actor", label: "Actor", resizebaar: false },
    { id: "usecase", label: "Use case", omschrijving: "iets wat een actor met het systeem doet", uitwerking: true },
    { id: "systeem", label: "Systeemkader", containerVoor: "bevat" },
    { id: "notitie", label: "Notitie" },
    { id: "associatie", label: "Associatie", isConnector: true, bron: { elementTypes: ["actor", "usecase"] }, doel: { elementTypes: ["actor", "usecase"] } },
    { id: "extend", label: "Extend", isConnector: true, naarZichzelf: false, bron: { elementTypes: ["usecase"] }, doel: { elementTypes: ["usecase"] }, properties: [{ key: "voorwaarde" }] },
    { id: "notitielijn", label: "Notitie-lijn", isConnector: true, bron: { elementTypes: ["notitie"] }, doel: { elementTypes: ["actor"] } },
    { id: "bevat", label: "Bevat", isConnector: true, bron: { elementTypes: ["systeem"] }, doel: { elementTypes: ["usecase", "systeem"] } },
  ],
};
const activityDescriptor = {
  id: "activity",
  label: "Activity",
  elementTypes: [
    { id: "begin", label: "Begin", resizebaar: false },
    { id: "actie", label: "Actie" },
    { id: "eind", label: "Eind", resizebaar: false },
    { id: "controlestroom", label: "Controlestroom", isConnector: true, bron: { elementTypes: ["begin", "actie"] }, doel: { elementTypes: ["actie", "eind"] }, properties: [{ key: "guard" }] },
  ],
};
const uc = profielSamenvatting(useCaseDescriptor, "usecase05");
const ad = profielSamenvatting(activityDescriptor, "activity05");

test("profielSamenvatting: data, zonder notitie en zonder de lidmaatschap-connector", () => {
  assert.equal(uc.id, "usecase05");
  assert.equal(uc.diagramTypeId, "usecase");
  assert.deepEqual(uc.elementen.map((e) => e.id), ["actor", "usecase", "systeem"]);
  assert.deepEqual(uc.elementen.find((e) => e.id === "systeem"), { id: "systeem", label: "Systeemkader", container: "bevat", leden: ["usecase", "systeem"] });
  assert.equal(uc.elementen.find((e) => e.id === "actor").vast, true);
  assert.deepEqual(uc.connectoren.map((c) => c.id), ["associatie", "extend"]);
  assert.deepEqual(uc.connectoren.find((c) => c.id === "extend").eigenschappen, ["voorwaarde"]);
  assert.deepEqual(uc.paren, { associatie: [["actor", "usecase"]] });
  assert.doesNotThrow(() => JSON.stringify(uc));
});

test("genoemdeTalen: 'met een activiteitendiagram' haalt Activity erbij", () => {
  assert.deepEqual(genoemdeTalen("Maak een use case met een activiteitendiagram eronder", [uc, ad]), ["usecase05", "activity05"]);
  assert.deepEqual(genoemdeTalen("voeg een actor toe", [uc, ad]), []);
});

const bestaand = [{
  profielId: "usecase05",
  diagrammen: [{ id: "d_uc", naam: "Use case model" }],
  elementen: [{ id: "e_gebr", type: "actor", naam: "gebruiker", diagrammen: ["d_uc"] }, { id: "e_test", type: "usecase", naam: "test", diagrammen: ["d_uc"] }],
  relaties: [],
}];

test("vraagVoorOpdracht: talen, aanwijzingen, wat er al is en de vorm", () => {
  const v = vraagVoorOpdracht([uc, ad], "verbind gebruiker en test", { mapNaam: "Test", submappen: ["Oud"], bestaand });
  assert.match(v.systeem, /## usecase05 — Use case/);
  assert.match(v.systeem, /## activity05 — Activity/);
  assert.match(v.systeem, /- associatie: Associatie — actor → usecase/);
  assert.match(v.systeem, /systeem: Systeemkader \(container: usecase, systeem kunnen erin liggen/);
  assert.match(v.systeem, /Een associatie verbindt een actor met een use case\./);
  assert.match(v.systeem, /element e_gebr: actor "gebruiker" op d_uc/);
  assert.match(v.systeem, /map "Test"; submappen: "Oud"/);
  assert.deepEqual(v.jsonSchema.required, ["uitleg", "diagrammen", "elementen", "connectoren"]);
});

test("controleerPlan: relatie tussen bestaande elementen, omgekeerde associatie wordt gedraaid", () => {
  const r = controleerPlan({ uitleg: "ok", diagrammen: [], elementen: [], connectoren: [{ type: "associatie", bron: "e_test", doel: "e_gebr" }] }, [uc], bestaand);
  assert.deepEqual(r.problemen, []);
  assert.equal(r.connectoren.length, 1);
  assert.deepEqual([r.connectoren[0].bron, r.connectoren[0].doel], [{ id: "e_gebr" }, { id: "e_test" }]);
  assert.match(r.opmerkingen[0], /omgedraaid/);
});

test("controleerPlan: verzonnen type, actor–actor, zelfrelatie, onbekend id en lege diagrammen eruit", () => {
  const r = controleerPlan({
    uitleg: "x",
    diagrammen: [{ sleutel: "d1", taal: "usecase05", naam: "UC" }, { sleutel: "d9", taal: "usecase05", naam: "Leeg" }, { sleutel: "dx", taal: "bestaatniet", naam: "?" }],
    elementen: [
      { sleutel: "a1", type: "actor", naam: "Lid", diagram: "d1" },
      { sleutel: "u1", type: "usecase", naam: "Leen boek", diagram: "d1" },
      { sleutel: "k1", type: "klasse", naam: "Verzonnen", diagram: "d1" },
    ],
    connectoren: [
      { type: "associatie", bron: "a1", doel: "u1" },
      { type: "associatie", bron: "a1", doel: "e_gebr" },
      { type: "extend", bron: "u1", doel: "u1" },
      { type: "associatie", bron: "a1", doel: "zz" },
      { type: "associatie", bron: "a1", doel: "u1" },
    ],
  }, [uc], bestaand);
  assert.deepEqual(r.elementen.map((e) => e.sleutel), ["a1", "u1"]);
  assert.equal(r.connectoren.length, 1);
  const p = r.problemen.join(" | ");
  assert.match(p, /bestaatniet/);
  assert.match(p, /klasse.*bestaat niet/);
  assert.match(p, /tussen actor en actor/);
  assert.match(p, /naar zichzelf/);
  assert.match(p, /onbekende elementen/);
  assert.match(p, /"Leeg" blijft leeg/);
  assert.deepEqual(r.diagrammen.map((d) => d.sleutel), ["d1"]);
});

test("controleerPlan: een relatie naar zichzelf mag, tenzij het connectortype het uitsluit (06-12)", () => {
  // Zoals het canvas: de verbindingsregels beslissen; `naarZichzelf: false` en aard "specialisatie" sluiten uit.
  const uml = profielSamenvatting({
    id: "puurUml", label: "Puur UML",
    elementTypes: [
      { id: "klasse", label: "Klasse" },
      { id: "package", label: "Package", containerVoor: "bevat" },
      { id: "associatie", label: "Associatie", isConnector: true, bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] } },
      { id: "generalisatie", label: "Generalisatie", isConnector: true, naarZichzelf: false, bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] } },
      { id: "specialisatie", label: "Specialisatie", isConnector: true, aard: "specialisatie", bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] } },
      { id: "bevat", label: "Bevat", isConnector: true, bron: { elementTypes: ["package"] }, doel: { elementTypes: ["klasse", "package"] } },
    ],
  }, "puurUml05");
  assert.deepEqual(uml.connectoren.map((c) => [c.id, !!c.nietNaarZichzelf]), [["associatie", false], ["generalisatie", true], ["specialisatie", true]]);
  const r = controleerPlan({
    uitleg: "x",
    diagrammen: [{ sleutel: "d1", taal: "puurUml05", naam: "Model" }],
    elementen: [
      { sleutel: "k1", type: "klasse", naam: "Eenheid", diagram: "d1" },
      { sleutel: "p1", type: "package", naam: "Kern", diagram: "d1", in: "p1" },
    ],
    connectoren: [
      { type: "associatie", bron: "k1", doel: "k1", naam: "bovenliggend" },
      { type: "generalisatie", bron: "k1", doel: "k1" },
      { type: "specialisatie", bron: "k1", doel: "k1" },
    ],
  }, [uml], []);
  assert.deepEqual(r.connectoren.map((c) => c.type), ["associatie"]);
  assert.deepEqual([r.connectoren[0].bron, r.connectoren[0].doel], [{ nieuw: "k1" }, { nieuw: "k1" }]);
  const p = r.problemen.join(" | ");
  assert.match(p, /Generalisatie van "Eenheid" naar zichzelf kan niet/);
  assert.match(p, /Specialisatie van "Eenheid" naar zichzelf kan niet/);
  assert.match(p, /"Kern" kan niet in zichzelf liggen/);
  assert.ok(!r.elementen.find((e) => e.sleutel === "p1").in, "het package staat los");
});

test("wijziging: relatie tussen bestaande elementen → alleen de connector, geen diagram", () => {
  const stand = {
    mappen: { m1: { id: "m1", naam: "Test", ouderId: null } },
    plaatsing: { "usecase05::d_uc": "m1" },
    profielen: {
      usecase05: {
        elements: { e_gebr: { id: "e_gebr", naam: "gebruiker", elementType: "actor" }, e_test: { id: "e_test", naam: "test", elementType: "usecase" } },
        diagrams: { d_uc: { id: "d_uc", naam: "Use case model", nodes: [{ elementId: "e_gebr", position: { x: 0, y: 100 } }, { elementId: "e_test", position: { x: 200, y: 0 } }] } },
      },
    },
  };
  const plan = controleerPlan({ uitleg: "", diagrammen: [], elementen: [], connectoren: [{ type: "associatie", bron: "e_gebr", doel: "e_test" }] }, [uc], bestaand);
  const w = maakWijziging(plan, stand, { mapId: "m1", samenvattingen: [uc], nu: 1 });
  const els = Object.values(w.profielen.usecase05.elements);
  assert.equal(els.length, 1);
  assert.deepEqual([els[0].source, els[0].target, els[0].elementType], ["e_gebr", "e_test", "associatie"]);
  assert.deepEqual(w.profielen.usecase05.diagrams, {});
  assert.deepEqual(w.mappen, []);
  assert.equal(w.samenvatting, "1 relatie");
  assert.deepEqual(naarOps(w).map((o) => `${o.store}:${o.op}`), ["model:usecase05:patchElementen"]);
});

test("wijziging: map + use case met activiteitendiagram eronder, verband, nieuwe knoop op bestaand diagram", () => {
  const stand = {
    mappen: { m1: { id: "m1", naam: "Test", ouderId: null } },
    plaatsing: {},
    profielen: {
      usecase05: {
        elements: { e_gebr: { id: "e_gebr", naam: "gebruiker", elementType: "actor" } },
        diagrams: { d_uc: { id: "d_uc", naam: "Use case model", nodes: [{ elementId: "e_gebr", position: { x: 40, y: 40 } }] } },
      },
      activity05: { elements: {}, diagrams: {} },
    },
  };
  const plan = controleerPlan({
    uitleg: "",
    diagrammen: [{ sleutel: "d1", bestaand: "d_uc" }, { sleutel: "d2", taal: "activity05", naam: "Leen boek", map: "Uitwerking" }],
    elementen: [
      { sleutel: "u1", type: "usecase", naam: "Leen boek", diagram: "d1" },
      { sleutel: "b", type: "begin", naam: "", diagram: "d2" },
      { sleutel: "x1", type: "actie", naam: "Zoek boek", diagram: "d2" },
      { sleutel: "e", type: "eind", naam: "", diagram: "d2" },
    ],
    connectoren: [
      { type: "associatie", bron: "e_gebr", doel: "u1" },
      { type: "controlestroom", bron: "b", doel: "x1" },
      { type: "controlestroom", bron: "x1", doel: "e", eigenschappen: { guard: "gevonden", onzin: "weg" } },
    ],
    verbanden: [{ van: "x1", naar: "u1", soort: "realiseert" }],
  }, [uc, ad], bestaand);
  assert.deepEqual(plan.problemen, ["controlestroom Zoek boek → (eind) kent onzin niet; overgeslagen."]);
  const w = maakWijziging(plan, stand, { mapId: "m1", samenvattingen: [uc, ad], nu: 7 });
  // Submap "Uitwerking" onder Test, het AD erin; de use case op het bestaande UC-diagram.
  assert.deepEqual(w.mappen, [{ id: "map_7_ai1", naam: "Uitwerking", ouderId: "m1" }]);
  const adDiagram = Object.values(w.profielen.activity05.diagrams)[0];
  assert.equal(adDiagram.nodes.length, 3);
  assert.equal(adDiagram.diagramType, "activity");
  assert.equal(w.plaatsing[`activity05::${adDiagram.id}`], "map_7_ai1");
  const ucDiagram = w.profielen.usecase05.diagrams.d_uc;
  assert.equal(ucDiagram.nodes.length, 2);
  assert.ok(ucDiagram.nodes[1].position.x > 40 + 160, "nieuwe knoop rechts naast de bestaande");
  const guard = Object.values(w.profielen.activity05.elements).find((e) => e.target && e.data.guard);
  assert.deepEqual(guard.data, { guard: "gevonden" });
  assert.equal(w.links.length, 1);
  assert.equal(w.links[0].soort, "realiseert");
  assert.equal(w.links[0].rij.profielId, "activity05");
  // Begin/eind (vast) zonder maat, een actie met maat.
  assert.ok(adDiagram.nodes.some((n) => !n.size) && adDiagram.nodes.some((n) => n.size));
  const ops = naarOps(w).map((o) => `${o.store}:${o.op}`);
  // Eerst de mappen, dan de modellen (volgorde tussen profielen maakt niet uit), dan plaatsing en verbanden.
  assert.equal(ops[0], "structuur:nieuweMap");
  assert.deepEqual(ops.slice(1, 5).sort(), [
    "model:activity05:patchDiagrammen", "model:activity05:patchElementen",
    "model:usecase05:patchDiagrammen", "model:usecase05:patchElementen",
  ]);
  assert.deepEqual(ops.slice(5), ["structuur:plaatsPerMap", "kruis:patchLinks"]);
});

test("controleerPlan: een verband met een diagram landt op het eerste element dat geen begin/eind is", () => {
  const r = controleerPlan({
    uitleg: "",
    diagrammen: [{ sleutel: "d2", taal: "activity05", naam: "Lenen" }],
    elementen: [{ sleutel: "b", type: "begin", naam: "", diagram: "d2" }, { sleutel: "x1", type: "actie", naam: "Zoek boek", diagram: "d2" }],
    connectoren: [{ type: "controlestroom", bron: "b", doel: "x1" }],
    verbanden: [{ van: "d2", naar: "e_test", soort: "realiseert" }],
  }, [uc, ad], bestaand);
  assert.deepEqual(r.verbanden, [{ van: { nieuw: "x1" }, naar: { id: "e_test" }, vanProfiel: "activity05", naarProfiel: "usecase05", soort: "realiseert" }]);
  assert.match(r.opmerkingen.join(), /diagram "Lenen" gelegd op "Zoek boek"/);
});

test("wijziging: use case in een systeemkader → bevat-connector, container eerst; een actor mag er niet in", () => {
  const plan = controleerPlan({
    uitleg: "",
    diagrammen: [{ sleutel: "d1", taal: "usecase05", naam: "Bieb" }],
    elementen: [
      { sleutel: "s", type: "systeem", naam: "Bibliotheek", diagram: "d1" },
      { sleutel: "u1", type: "usecase", naam: "Leen boek", diagram: "d1", in: "s" },
      { sleutel: "a1", type: "actor", naam: "Lid", diagram: "d1", in: "s" },
    ],
    connectoren: [{ type: "associatie", bron: "a1", doel: "u1" }],
  }, [uc], []);
  assert.match(plan.problemen.join(), /"Lid" kan niet in s liggen \(een actor hoort niet in een systeem\)/);
  const w = maakWijziging(plan, { profielen: { usecase05: { elements: {}, diagrams: {} } } }, { mapId: null, samenvattingen: [uc], nu: 1 });
  const els = Object.values(w.profielen.usecase05.elements);
  const bevat = els.filter((e) => e.elementType === "bevat");
  assert.equal(bevat.length, 1);
  const systeem = els.find((e) => e.elementType === "systeem");
  assert.equal(bevat[0].source, systeem.id);
  const d = Object.values(w.profielen.usecase05.diagrams)[0];
  assert.equal(d.nodes[0].elementId, systeem.id);
  assert.equal(d.nodes.length, 3);
});

test("melding #9: bestaande use case in een nieuw systeemkader — bevat én er echt in op het diagram", () => {
  const stand = {
    mappen: {}, plaatsing: {},
    profielen: { usecase05: {
      elements: { e_gebr: { id: "e_gebr", naam: "gebruiker", elementType: "actor" }, e_test: { id: "e_test", naam: "test", elementType: "usecase" } },
      diagrams: { d_uc: { id: "d_uc", naam: "Use case model", nodes: [{ elementId: "e_gebr", position: { x: 40, y: 100 } }, { elementId: "e_test", position: { x: 250, y: 90 }, size: { width: 160, height: 70 } }] } },
    } },
  };
  for (const antwoord of [
    // zoals bedoeld: `in` bij het bestaande element
    { uitleg: "", diagrammen: [{ sleutel: "d1", bestaand: "d_uc" }], elementen: [{ sleutel: "s", type: "systeem", naam: "Omnium", diagram: "d1" }, { bestaand: "e_test", in: "s" }], connectoren: [] },
    // zoals Flash het vaak doet: het diagram-id direct, zonder bestaand-diagram in het plan
    { uitleg: "", diagrammen: [], elementen: [{ sleutel: "s", type: "systeem", naam: "Omnium", diagram: "d_uc" }, { bestaand: "e_test", in: "s" }], connectoren: [] },
    // of helemaal zonder diagram (er is er maar één in de map)
    { uitleg: "", diagrammen: [], elementen: [{ sleutel: "s", type: "systeem", naam: "Omnium" }, { bestaand: "e_test", in: "s" }], connectoren: [] },
    // zoals de AI het ook doet: een bevat-relatie
    { uitleg: "", diagrammen: [{ sleutel: "d1", bestaand: "d_uc" }], elementen: [{ sleutel: "s", type: "systeem", naam: "Omnium", diagram: "d1" }], connectoren: [{ type: "bevat", bron: "s", doel: "e_test" }] },
  ]) {
    const plan = controleerPlan(antwoord, [uc], bestaand);
    assert.deepEqual(plan.problemen, []);
    assert.deepEqual(plan.leden, [{ profielId: "usecase05", id: "e_test", in: { nieuw: "s" } }]);
    const w = maakWijziging(plan, stand, { mapId: null, samenvattingen: [uc], nu: 1 });
    const els = Object.values(w.profielen.usecase05.elements);
    const systeem = els.find((e) => e.elementType === "systeem");
    const bevat = els.find((e) => e.elementType === "bevat");
    assert.deepEqual([bevat.source, bevat.target], [systeem.id, "e_test"]);
    const nodes = w.profielen.usecase05.diagrams.d_uc.nodes;
    const sn = nodes.find((n) => n.elementId === systeem.id), tn = nodes.find((n) => n.elementId === "e_test");
    assert.ok(tn.position.x >= sn.position.x && tn.position.y >= sn.position.y, "test ligt binnen het kader");
    assert.ok(tn.position.x + 160 <= sn.position.x + sn.size.width && tn.position.y + 70 <= sn.position.y + sn.size.height);
    assert.equal(nodes.filter((n) => n.elementId === "e_test").length, 1);
    assert.match(w.samenvatting, /1 in een container gezet/);
  }
});

test("melding #11: uitlijnen — op één rij, dan test en kader boven elkaar; leden schuiven mee", () => {
  const stand = {
    mappen: {}, plaatsing: {},
    profielen: { usecase05: {
      elements: {
        e_gebr: { id: "e_gebr", naam: "gebruiker", elementType: "actor" },
        e_test: { id: "e_test", naam: "test", elementType: "usecase" },
        e_sys: { id: "e_sys", naam: "Omnium", elementType: "systeem" },
        e_bevat: { id: "e_bevat", elementType: "bevat", source: "e_sys", target: "e_test" },
      },
      diagrams: { d_uc: { id: "d_uc", naam: "Use case model", nodes: [
        { elementId: "e_gebr", position: { x: 40, y: 100 } },
        { elementId: "e_sys", position: { x: 300, y: 40 }, size: { width: 400, height: 300 } },
        { elementId: "e_test", position: { x: 320, y: 220 }, size: { width: 160, height: 70 } },
      ] } },
    } },
  };
  const metSys = [{ ...bestaand[0], elementen: [...bestaand[0].elementen, { id: "e_sys", type: "systeem", naam: "Omnium", diagrammen: ["d_uc"] }] }];
  const plan = controleerPlan({ uitleg: "", diagrammen: [], elementen: [], connectoren: [], opstelling: [
    { diagram: "d_uc", actie: "naast-elkaar", elementen: ["e_gebr", "e_sys"] },
    { diagram: "d_uc", actie: "boven-elkaar", elementen: ["e_test", "e_sys"] },
  ] }, [uc], metSys);
  assert.deepEqual(plan.problemen, []);
  // De Studio geeft de gemeten maten van het canvas mee (actor: 64×69, zoals getekend).
  const w = maakWijziging(plan, stand, { mapId: null, samenvattingen: [uc], nu: 1, gemeten: { e_gebr: { w: 64, h: 69 } } });
  const n = Object.fromEntries(w.profielen.usecase05.diagrams.d_uc.nodes.map((x) => [x.elementId, x]));
  // naast elkaar: y-midden van gebruiker (gemeten 64×69) en kader gelijk
  assert.ok(Math.abs(n.e_gebr.position.y + 34.5 - (n.e_sys.position.y + 150)) <= 1);
  // boven elkaar: x-midden van test en kader gelijk; test ligt nog in het kader
  assert.ok(Math.abs(n.e_test.position.x + 80 - (n.e_sys.position.x + 200)) <= 1);
  assert.ok(n.e_test.position.y >= n.e_sys.position.y && n.e_test.position.y + 70 <= n.e_sys.position.y + 300);
  assert.match(w.samenvatting, /opnieuw opgesteld/);
});

test("uitwerking (M3): samenvatting, prompt, bestaandInMap en een diagram onder een use case", () => {
  assert.equal(uc.elementen.find((e) => e.id === "usecase").uitwerking, true);
  assert.match(vraagVoorOpdracht([uc, ad], "x", {}).systeem, /usecase: Use case .*kan een uitwerking dragen/);
  const stand = {
    mappen: { m1: { id: "m1", naam: "Test", ouderId: null } },
    plaatsing: { "usecase05::d_uc": "m1", "el::usecase05::e_test": "m1", "activity05::d_oud": "el::usecase05::e_test" },
    profielen: {
      usecase05: { elements: { e_gebr: { id: "e_gebr", naam: "gebruiker", elementType: "actor" }, e_test: { id: "e_test", naam: "test", elementType: "usecase" } },
        diagrams: { d_uc: { id: "d_uc", naam: "Use case model", nodes: [{ elementId: "e_test", position: { x: 0, y: 0 } }] } } },
      activity05: { elements: {}, diagrams: { d_oud: { id: "d_oud", naam: "Oude uitwerking", nodes: [] } } },
    },
  };
  // Wat onder de use case hangt, telt mee als inhoud van de map (met de use case als "map").
  const b = bestaandInMap(stand, "m1", ["usecase05", "activity05"]);
  assert.deepEqual(b.find((x) => x.profielId === "activity05").diagrammen, [{ id: "d_oud", naam: "Oude uitwerking", map: "test" }]);
  // Nieuw AD met map = "test" → onder de bestaande use case; map = sleutel van een nieuwe use case → daaronder.
  const plan = controleerPlan({
    uitleg: "",
    diagrammen: [{ sleutel: "d1", bestaand: "d_uc" }, { sleutel: "d2", taal: "activity05", naam: "Testen", map: "test" }, { sleutel: "d3", taal: "activity05", naam: "Lenen", map: "u1" }],
    elementen: [{ sleutel: "u1", type: "usecase", naam: "Leen boek", diagram: "d1" }, { sleutel: "b", type: "begin", naam: "", diagram: "d2" }, { sleutel: "b2", type: "begin", naam: "", diagram: "d3" }],
    connectoren: [],
  }, [uc, ad], bestaandInMap(stand, "m1", ["usecase05", "activity05"]));
  assert.deepEqual(plan.problemen, []);
  const w = maakWijziging(plan, stand, { mapId: "m1", samenvattingen: [uc, ad], nu: 1 });
  const ads = Object.keys(w.profielen.activity05.diagrams);
  assert.equal(ads.length, 2);
  const testen = ads.find((id) => id.includes("testen")), lenen = ads.find((id) => id.includes("lenen"));
  assert.equal(w.plaatsing[`activity05::${testen}`], "el::usecase05::e_test");
  const u1 = Object.values(w.profielen.usecase05.elements).find((e) => e.naam === "Leen boek").id;
  assert.equal(w.plaatsing[`activity05::${lenen}`], `el::usecase05::${u1}`);
  assert.deepEqual(w.mappen, []); // geen submap gemaakt
  // Het begin-element van "Testen" landt ook onder de use case (de map van zijn diagram).
  const begin = Object.values(w.profielen.activity05.elements).find((e) => e.elementType === "begin");
  assert.equal(w.plaatsing[`el::activity05::${begin.id}`], "el::usecase05::e_test");
});

test("verwijderen (AI-2 stap 2): element met zijn relaties uit model, diagrammen en boom; relatie los; onbekend id → probleem", () => {
  const stand = {
    mappen: { m1: { id: "m1", naam: "Test", ouderId: null } },
    plaatsing: { "usecase05::d_uc": "m1", "el::usecase05::e_gebr": "m1", "el::usecase05::e_test": "m1" },
    profielen: { usecase05: {
      elements: {
        e_gebr: { id: "e_gebr", naam: "gebruiker", elementType: "actor" },
        e_test: { id: "e_test", naam: "test", elementType: "usecase" },
        e_rel: { id: "e_rel", naam: "", elementType: "associatie", source: "e_gebr", target: "e_test" },
      },
      diagrams: { d_uc: { id: "d_uc", naam: "Use case model", nodes: [{ elementId: "e_gebr", position: { x: 0, y: 0 } }, { elementId: "e_test", position: { x: 200, y: 0 } }], lijnen: { e_rel: { knikken: [] } } } },
    } },
  };
  const b = bestaandInMap(stand, "m1", ["usecase05"]);
  assert.equal(b[0].relaties.length, 1);
  const plan = controleerPlan({ uitleg: "", diagrammen: [], elementen: [], connectoren: [{ type: "associatie", bron: "e_gebr", doel: "e_test" }], verwijderen: ["e_gebr", "zz"] }, [uc], b);
  assert.deepEqual(plan.verwijderen.map((v) => [v.id, v.soort]), [["e_gebr", "element"]]);
  assert.equal(plan.connectoren.length, 0, "een relatie naar iets dat weggaat vervalt");
  assert.match(plan.problemen.join(" | "), /zz bestaat niet/);
  const w = maakWijziging(plan, stand, { mapId: "m1", samenvattingen: [uc], nu: 1 });
  assert.deepEqual(w.wis.usecase05.sort(), ["e_gebr", "e_rel"], "de actor én zijn associatie");
  assert.deepEqual(w.profielen.usecase05.diagrams.d_uc.nodes.map((n) => n.elementId), ["e_test"]);
  assert.deepEqual(Object.keys(w.profielen.usecase05.diagrams.d_uc.lijnen), []);
  assert.deepEqual(w.plaatsingWis, ["el::usecase05::e_gebr"]);
  assert.match(w.samenvatting, /1 weggehaald/);
  const ops = naarOps(w);
  assert.deepEqual(ops.map((o) => `${o.store}:${o.op}`), ["model:usecase05:patchDiagrammen", "model:usecase05:patchElementen", "structuur:plaatsPerMap"]);
  assert.deepEqual(ops[1].args[0].wis.sort(), ["e_gebr", "e_rel"]);
  assert.deepEqual(ops[2].args[0], { null: ["el::usecase05::e_gebr"] });
  // Alleen de relatie weg: element blijft.
  const plan2 = controleerPlan({ uitleg: "", diagrammen: [], elementen: [], connectoren: [], verwijderen: ["e_rel"] }, [uc], b);
  const w2 = maakWijziging(plan2, stand, { mapId: "m1", samenvattingen: [uc], nu: 1 });
  assert.deepEqual(w2.wis.usecase05, ["e_rel"]);
  assert.deepEqual(w2.plaatsingWis, []);
});

test("velden in het plan (melding #4): waarden aan een bestaande enumeratie, attributen op een nieuwe klasse", () => {
  const descriptor = {
    id: "puur-uml", label: "UML",
    fieldTypes: [{ id: "attribuut", viewer: "naam-type" }, { id: "literal", viewer: "waarde" }],
    elementTypes: [
      { id: "klasse", label: "Klasse", compartments: [{ id: "attributen", fieldType: "attribuut" }] },
      { id: "enumeratie", label: "Enumeratie", compartments: [{ id: "literals", fieldType: "literal" }] },
      { id: "assoc", label: "Associatie", isConnector: true, bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse", "enumeratie"] } },
    ],
  };
  const uml = profielSamenvatting(descriptor, "puurUml05");
  assert.deepEqual(uml.elementen.find((e) => e.id === "enumeratie").velden, [{ id: "literals", soort: "waarde", fieldType: "literal" }]);
  const stand = {
    mappen: {}, plaatsing: { "puurUml05::d": null },
    profielen: { puurUml05: {
      elements: { status: { id: "status", naam: "status", elementType: "enumeratie", compartimenten: [{ compartmentType: "literals", velden: [{ naam: "Nieuw", fieldType: "literal", data: {} }] }] } },
      diagrams: { d: { id: "d", naam: "UML test", nodes: [{ elementId: "status", position: { x: 0, y: 0 } }] } },
    } },
  };
  const b = bestaandInMap(stand, null, ["puurUml05"]);
  assert.deepEqual(b[0].elementen[0].velden, ["Nieuw"]);
  assert.match(vraagVoorOpdracht([uml], "x", { bestaand: b }).systeem, /status" op d @ 0,0 — velden: Nieuw/);
  const plan = controleerPlan({
    uitleg: "",
    diagrammen: [{ sleutel: "d1", bestaand: "d" }],
    elementen: [
      { bestaand: "status", velden: [{ naam: "nieuw" }, { naam: "In behandeling", type: "string" }, { naam: "Afgerond" }] },
      { sleutel: "k", type: "klasse", naam: "Melding", diagram: "d1", velden: [{ naam: "titel", type: "tekst" }] },
    ],
    connectoren: [],
  }, [uml], b);
  assert.deepEqual(plan.problemen, []);
  const w = maakWijziging(plan, stand, { mapId: null, samenvattingen: [uml], nu: 1 });
  const lits = w.profielen.puurUml05.elements.status.compartimenten[0].velden;
  assert.deepEqual(lits.map((v) => v.naam), ["Nieuw", "In behandeling", "Afgerond"], "\"nieuw\" bestond al; waarden zonder type");
  assert.deepEqual(lits[1].data, {});
  const klas = Object.values(w.profielen.puurUml05.elements).find((e) => e.naam === "Melding");
  assert.deepEqual(klas.compartimenten, [{ compartmentType: "attributen", velden: [{ naam: "titel", fieldType: "attribuut", data: { typeLabel: "tekst" } }] }]);
  assert.match(w.samenvatting, /3 velden/);
});

test("velden wijzigen (Mark 08-11: 'alle velden optioneel'): bestaand veld → wijziging, geen nieuw veld; eerlijk effect", () => {
  const descriptor = {
    id: "canoniek", label: "Canoniek",
    fieldTypes: [{ id: "attribuut", viewer: "naam-type" }],
    elementTypes: [{ id: "gegevenselement", label: "GE", compartments: [{ id: "velden", fieldType: "attribuut" }] }],
  };
  const cm = profielSamenvatting(descriptor, "diagram05");
  const veld = (naam, data) => ({ naam, fieldType: "attribuut", data });
  const stand = {
    mappen: {}, plaatsing: { "diagram05::d": null },
    profielen: { diagram05: {
      elements: { ge: { id: "ge", naam: "TestGE", elementType: "gegevenselement", compartimenten: [{ compartmentType: "velden", velden: [
        veld("bsn", { typeLabel: "BSN", verplicht: true }),
        veld("iban", { typeLabel: "IBAN", verplicht: true }),
        veld("url", { typeLabel: "string" }),
      ] }] } },
      diagrams: { d: { id: "d", naam: "GE", nodes: [{ elementId: "ge", position: { x: 0, y: 0 } }] } },
    } },
  };
  const b = bestaandInMap(stand, null, ["diagram05"]);
  // De AI ziet type en verplicht.
  assert.deepEqual(b[0].elementen[0].velden, ["bsn: BSN (verplicht)", "iban: IBAN (verplicht)", "url: string"]);
  assert.match(vraagVoorOpdracht([cm], "x", { bestaand: b }).systeem, /Een bestaand veld wijzigen/);
  const plan = controleerPlan({
    uitleg: "",
    elementen: [{ bestaand: "ge", velden: [
      { naam: "bsn", verplicht: false },
      { naam: "IBAN", verplicht: false, type: "IBAN" }, // type gelijk: geen wijziging
      { naam: "url", verplicht: false }, // was al optioneel
      { naam: "kvk", type: "KvK", verplicht: true }, // nieuw
      { naam: "bsn", nieuweNaam: "burgerservicenummer" },
    ] }],
    connectoren: [],
  }, [cm], b);
  assert.deepEqual(plan.problemen, []);
  const w = maakWijziging(plan, stand, { mapId: null, samenvattingen: [cm], nu: 1 });
  const velden = w.profielen.diagram05.elements.ge.compartimenten[0].velden;
  assert.deepEqual(velden.map((v) => [v.naam, v.data.typeLabel, !!v.data.verplicht]), [
    ["burgerservicenummer", "BSN", false],
    ["iban", "IBAN", false],
    ["url", "string", false],
    ["kvk", "KvK", true],
  ]);
  const [effect] = w.veldenEffect;
  assert.deepEqual(effect.toegevoegd, ["kvk"]);
  assert.deepEqual(effect.gewijzigd.map((g) => [g.naam, g.wat]), [["bsn", ["optioneel"]], ["iban", ["optioneel"]], ["bsn", ["naam → burgerservicenummer"]]]);
  assert.deepEqual(effect.ongewijzigd, ["url"]);
  assert.match(w.samenvatting, /1 veld, 3 velden gewijzigd/);

  // Alleen bestaande velden noemen zonder iets te veranderen → geen wijzigingen (het voorstel zegt dat eerlijk).
  const niets = maakWijziging(controleerPlan({ uitleg: "", elementen: [{ bestaand: "ge", velden: [{ naam: "url", type: "string" }] }], connectoren: [] }, [cm], b), stand, { mapId: null, samenvattingen: [cm], nu: 1 });
  assert.equal(niets.samenvatting, "geen wijzigingen");
  assert.deepEqual(niets.veldenEffect[0].ongewijzigd, ["url"]);

  // Een veld weghalen (19-12): het gaat weg, het voorstel telt het, en een verband op dat veld
  // staat onder Let op (het blijft staan, zoals in de Studio). Een onbekend veld: niets, en gemeld.
  const link = { id: "l1", soort: "komt voort uit", rij: { profielId: "diagram05", elementId: "ge", deel: { soort: "veld", id: "iban", naam: "iban" } }, kolom: { profielId: "anders05", elementId: "x" } };
  const wegPlan = controleerPlan({ uitleg: "", elementen: [{ bestaand: "ge", velden: [{ naam: "IBAN", verwijderen: true }, { naam: "bestaatNiet", verwijderen: true }] }], connectoren: [] }, [cm], b);
  assert.deepEqual(wegPlan.problemen, []);
  const weg = maakWijziging(wegPlan, { ...stand, links: [link] }, { mapId: null, samenvattingen: [cm], nu: 1 });
  assert.deepEqual(weg.profielen.diagram05.elements.ge.compartimenten[0].velden.map((v) => v.naam), ["bsn", "url"]);
  assert.deepEqual(weg.veldenEffect[0].verwijderd, ["iban"]);
  assert.equal(weg.samenvatting, "1 veld weggehaald");
  assert.equal(weg.letOp.length, 1);
  assert.match(weg.letOp[0], /Veld "iban" van .* gaat weg: het verband "komt voort uit" met "x" raakt los/);
  assert.match(weg.nietUitgevoerd.join("\n"), /heeft geen veld "bestaatNiet"; niets weggehaald/);
  // Zonder verbanden op het veld: geen waarschuwing.
  assert.deepEqual(maakWijziging(wegPlan, stand, { mapId: null, samenvattingen: [cm], nu: 1 }).letOp, []);
});

test("leesAntwoord: kale JSON, codeblok of tekst eromheen", () => {
  assert.deepEqual(leesAntwoord('{"a":1}'), { a: 1 });
  assert.deepEqual(leesAntwoord('Hier:\n```json\n{"a":2}\n```'), { a: 2 });
  assert.deepEqual(leesAntwoord('Zie {"a":3} hierboven'), { a: 3 });
  assert.equal(leesAntwoord("geen json"), null);
});

const canoniek = {
  fieldTypes: [{ id: "attribuut", viewer: "naam-type" }, { id: "afgeleidVeld", viewer: "naam-type", afgeleid: true }],
  elementTypes: [{ id: "gegevenselement", compartments: [{ id: "afgeleid", fieldType: "afgeleidVeld" }, { id: "velden", fieldType: "attribuut" }] }],
};
const klasse = { id: "ge1", naam: "Persoon", elementType: "gegevenselement", compartimenten: [{ compartmentType: "velden", velden: [{ naam: "aap", fieldType: "attribuut", data: { typeLabel: "string" } }] }] };

test("velden: alleen bewerkbare naam-type-compartimenten; bestaande niet dubbel", () => {
  assert.deepEqual(veldCompartimenten(canoniek, "gegevenselement").map((c) => c.id), ["velden"]);
  const v = vraagVoorVelden(canoniek, klasse, "voeg aap: string, noot: int, mies: tekst toe");
  assert.match(v.systeem, /Het heeft al: velden: aap : string/);
  const r = veldenToepassing({ uitleg: "ok", compartiment: "velden", velden: [{ naam: "aap", type: "string" }, { naam: "noot", type: "int" }, { naam: "mies", type: "tekst", verplicht: true }] }, canoniek, klasse);
  assert.deepEqual(r.nieuw.map((x) => [x.naam, x.data.typeLabel, !!x.data.verplicht]), [["noot", "int", false], ["mies", "tekst", true]]);
  assert.match(r.problemen[0], /"aap" bestaat al/);
  assert.equal(r.compartimenten[0].velden.length, 3);
  assert.equal(r.compartimenten[0].velden[1].fieldType, "attribuut");
});

// ── Verplaatsen en layouts via het plan (Mark, 18-10: "de AI gaf een uitgebreid antwoord, maar
// geen effect") ──
const standVerplaats = () => ({
  mappen: {}, plaatsing: {},
  profielen: { usecase05: {
    elements: {
      e_gebr: { id: "e_gebr", naam: "gebruiker", elementType: "actor" },
      e_test: { id: "e_test", naam: "test", elementType: "usecase" },
      e_sys: { id: "e_sys", naam: "Omnium", elementType: "systeem" },
      e_bevat: { id: "e_bevat", elementType: "bevat", source: "e_sys", target: "e_test" },
    },
    diagrams: { d_uc: { id: "d_uc", naam: "Use case model", nodes: [
      { elementId: "e_gebr", position: { x: 40, y: 100 }, size: { width: 64, height: 70 } },
      { elementId: "e_sys", position: { x: 300, y: 40 }, size: { width: 400, height: 300 } },
      { elementId: "e_test", position: { x: 320, y: 220 }, size: { width: 160, height: 70 } },
    ] } },
  } },
});
const bestaandVerplaats = (stand) => bestaandInMap(stand, null, ["usecase05"]);

test("bestaandInMap/vraag: posities per diagram staan erbij (x,y en maat)", () => {
  const stand = standVerplaats();
  const b = bestaandVerplaats(stand);
  assert.deepEqual(b[0].elementen.find((e) => e.id === "e_sys").plek, { d_uc: [300, 40, 400, 300] });
  const v = vraagVoorOpdracht([uc], "zet gebruiker rechts van het kader", { bestaand: b });
  assert.match(v.systeem, /e_sys: systeem "Omnium" op d_uc @ 300,40 \(400×300\)/);
  assert.match(v.systeem, /posities/);
  assert.match(v.systeem, /nietGedaan/);
});

test("posities: naar x/y, en naast een ander element; een container neemt zijn leden mee", () => {
  const stand = standVerplaats();
  const plan = controleerPlan({ uitleg: "", posities: [
    { diagram: "d_uc", element: "e_sys", x: 500, y: 100 },
    { diagram: "d_uc", element: "e_gebr", naast: "e_sys", kant: "links", afstand: 40 },
  ] }, [uc], bestaandVerplaats(stand));
  assert.deepEqual(plan.problemen, []);
  const w = maakWijziging(plan, stand, { mapId: null, samenvattingen: [uc], nu: 1 });
  const n = Object.fromEntries(w.profielen.usecase05.diagrams.d_uc.nodes.map((x) => [x.elementId, x.position]));
  assert.deepEqual(n.e_sys, { x: 500, y: 100 });
  assert.deepEqual(n.e_test, { x: 520, y: 280 }, "het lid schuift mee met het kader");
  // links van het kader, 40 ertussen, verticaal gecentreerd: 500 - 40 - 64 = 396; 100 + 150 - 35 = 215
  assert.deepEqual(n.e_gebr, { x: 396, y: 215 });
  assert.match(w.samenvatting, /2 verplaatst/);
  assert.ok(naarOps(w).some((o) => o.op === "patchDiagrammen" || o.op === "pasWijzigingToe" || /diagram/i.test(o.op)));
});

test("posities: zonder x/y of naast, of een onbekend element → probleem, niets verplaatst", () => {
  const stand = standVerplaats();
  const plan = controleerPlan({ uitleg: "", posities: [
    { diagram: "d_uc", element: "e_gebr" },
    { diagram: "d_uc", element: "bestaat_niet", x: 1, y: 2 },
  ] }, [uc], bestaandVerplaats(stand));
  assert.equal(plan.posities.length, 0);
  assert.equal(plan.problemen.length, 2);
});

test("nietGedaan: wat de AI niet kan, komt apart terug", () => {
  const plan = controleerPlan({ uitleg: "Ik maak het kader rood.", nietGedaan: ["Kleuren kan ik niet zetten."] }, [uc], []);
  assert.deepEqual(plan.nietGedaan, ["Kleuren kan ik niet zetten."]);
});

test("layout als opstel-actie: alleen als de taal hem kent; de strategie levert de posities", () => {
  const ucMetLayout = { ...uc, layouts: [{ id: "hierarchisch", label: "Hiërarchisch" }] };
  const stand = standVerplaats();
  // Taal zonder deze layout → probleem met de lijst die wél kan.
  const zonder = controleerPlan({ opstelling: [{ diagram: "d_uc", actie: "hierarchisch" }] }, [uc], bestaandVerplaats(stand));
  assert.equal(zonder.opstelling.length, 0);
  assert.match(zonder.problemen[0], /bestaat niet voor deze taal/);
  const plan = controleerPlan({ opstelling: [{ diagram: "d_uc", actie: "hierarchisch" }] }, [ucMetLayout], bestaandVerplaats(stand));
  assert.equal(plan.opstelling[0].modus, "layout:hierarchisch");
  let invoer = null;
  const strategie = { id: "hierarchisch", run: (i) => { invoer = i; return new Map([["e_gebr", { x: 7, y: 8 }]]); } };
  const w = maakWijziging(plan, stand, { mapId: null, samenvattingen: [ucMetLayout], nu: 1, layouts: () => [strategie] });
  assert.deepEqual(w.profielen.usecase05.diagrams.d_uc.nodes.find((x) => x.elementId === "e_gebr").position, { x: 7, y: 8 });
  assert.equal(invoer.flowNodes.length, 3);
  assert.deepEqual(invoer.flowEdges.map((e) => [e.source, e.target]), [["e_sys", "e_test"]]);
  // Zonder strategieën (bv. een MCP die het profiel niet kan laden): gemeld, niet stil.
  const w2 = maakWijziging(plan, stand, { mapId: null, samenvattingen: [ucMetLayout], nu: 1 });
  assert.match(w2.nietUitgevoerd[0], /niet beschikbaar/);
});

test("verwijstNaar (M3, 20-10): een bestaande use case klikt door naar een activiteitendiagram (andere taal)", () => {
  const stand = {
    mappen: {}, plaatsing: {},
    profielen: {
      usecase05: { elements: { u1: { id: "u1", naam: "Leen boek", elementType: "usecase" } }, diagrams: { d_uc: { id: "d_uc", naam: "Bibliotheek", nodes: [{ elementId: "u1", position: { x: 0, y: 0 } }] } } },
      activity05: { elements: { b1: { id: "b1", naam: "", elementType: "begin" } }, diagrams: { d_ad: { id: "d_ad", naam: "Uitlenen", nodes: [{ elementId: "b1", position: { x: 0, y: 0 } }] } } },
    },
  };
  const b = bestaandInMap(stand, null, ["usecase05", "activity05"]);
  const plan = controleerPlan({ elementen: [{ bestaand: "u1", verwijstNaar: "d_ad" }, { bestaand: "u1", verwijstNaar: "bestaat_niet" }] }, [uc, ad], b);
  assert.equal(plan.verwijzingen.length, 1);
  assert.match(plan.problemen[0], /bestaat niet/);
  const w = maakWijziging(plan, stand, { mapId: null, samenvattingen: [uc, ad], nu: 1 });
  assert.deepEqual(w.profielen.usecase05.elements.u1.data.verwijstNaar, { profielId: "activity05", diagramId: "d_ad" });
  assert.match(w.samenvatting, /1 doorklik/);
  // Daarna ziet de AI de verwijzing bij WAT ER AL IS.
  stand.profielen.usecase05.elements.u1.data = { verwijstNaar: { profielId: "activity05", diagramId: "d_ad" } };
  const v = vraagVoorOpdracht([uc, ad], "x", { bestaand: bestaandInMap(stand, null, ["usecase05", "activity05"]) });
  assert.match(v.systeem, /u1: usecase "Leen boek" op d_uc @ 0,0 → verwijst naar d_ad/);
});

// Lijnen (07-11, Mark: "kan de MCP ook lijntypes wijzigen?"): vorm, boomstijl en uiteinden.
const klasseDescriptor = {
  id: "klasse",
  label: "Klassen",
  elementTypes: [
    { id: "entiteit", label: "Entiteit" },
    { id: "relatie", label: "Relatie", isConnector: true, bron: { elementTypes: ["entiteit"] }, doel: { elementTypes: ["entiteit"] } },
    { id: "generalisatie", label: "Generalisatie", isConnector: true, bron: { elementTypes: ["entiteit"] }, doel: { elementTypes: ["entiteit"] } },
  ],
};
const kl = profielSamenvatting(klasseDescriptor, "klasse05");
const standLijnen = () => ({
  profielen: { klasse05: {
    elements: {
      ouder: { id: "ouder", naam: "Partij", elementType: "entiteit" },
      kind: { id: "kind", naam: "Persoon", elementType: "entiteit" },
      adres: { id: "adres", naam: "Adres", elementType: "entiteit" },
      gen: { id: "gen", naam: "", elementType: "generalisatie", source: "kind", target: "ouder" },
      woont: { id: "woont", naam: "woont", elementType: "relatie", source: "ouder", target: "adres" },
    },
    diagrams: { d_k: { id: "d_k", naam: "Klassen", nodes: [
      { elementId: "ouder", position: { x: 300, y: 40 } },
      { elementId: "kind", position: { x: 300, y: 300 } },
      { elementId: "adres", position: { x: 700, y: 40 } },
    ] } },
  } },
});
const bestaandLijnen = (stand) => bestaandInMap(stand, null, ["klasse05"]);

test("samenvatting: generalisatie wijst naar de ouder (naarOuder), een relatie niet", () => {
  assert.equal(kl.connectoren.find((c) => c.id === "generalisatie").naarOuder, true);
  assert.equal(kl.connectoren.find((c) => c.id === "relatie").naarOuder, undefined);
});

test("lijnen: vorm op één relatie, boomstijl op de kinderen van een ouder (overerving: doel = ouder), uiteinde vast", () => {
  const stand = standLijnen();
  const plan = controleerPlan({ uitleg: "", lijnen: [
    { diagram: "d_k", relatie: "woont", vorm: "hoekig", doel: "links" },
    { diagram: "d_k", ouder: "ouder", boom: "boven" },
  ] }, [kl], bestaandLijnen(stand));
  assert.deepEqual(plan.problemen, []);
  const w = maakWijziging(plan, stand, { mapId: null, samenvattingen: [kl], nu: 1 });
  const lijnen = w.profielen.klasse05.diagrams.d_k.lijnen;
  // De ouder is bron van "woont" en doel van "gen": beide zijn kinderen; boomstijl wint van de eerdere vorm.
  assert.equal(lijnen.woont.vorm, "boom");
  assert.equal(lijnen.woont.sourceHandle, "source-bottom");
  assert.deepEqual([lijnen.gen.vorm, lijnen.gen.sourceHandle, lijnen.gen.targetHandle, lijnen.gen.boomOuder], ["boom", "source-top", "target-bottom", "doel"]);
  assert.match(w.samenvatting, /3 lijnen gewijzigd/);
  assert.ok(naarOps(w).some((o) => o.op === "patchDiagrammen"));
});

test("lijnen: onbekende vorm, relatie of zonder iets te doen → probleem", () => {
  const stand = standLijnen();
  const plan = controleerPlan({ uitleg: "", lijnen: [
    { diagram: "d_k", relatie: "woont", vorm: "spiraal" },
    { diagram: "d_k", relatie: "bestaat_niet", vorm: "recht" },
    { diagram: "d_k", relatie: "woont" },
  ] }, [kl], bestaandLijnen(stand));
  assert.equal(plan.lijnen.length, 0);
  assert.equal(plan.problemen.length, 3);
  const vraag = vraagVoorOpdracht([kl], "maak de lijnen hoekig", { bestaand: bestaandLijnen(stand) });
  assert.match(vraag.systeem, /`lijnen`/);
});

test("AI-3 (08-11): sequence — zelf-berichten en herhaalde berichten tussen hetzelfde paar blijven; elders ontdubbelen op naam", () => {
  const seq = (assistent) => ({
    id: "sequence", label: "Sequence",
    elementTypes: [
      { id: "levenslijn", label: "Levenslijn" },
      { id: "synchroon", label: "Synchroon bericht", isConnector: true, bron: { elementTypes: ["levenslijn"] }, doel: { elementTypes: ["levenslijn"] } },
    ],
    ...(assistent ? { assistent } : {}),
  });
  const plan = {
    uitleg: "",
    diagrammen: [{ sleutel: "d1", taal: "sequence05", naam: "Seq" }],
    elementen: [{ sleutel: "a", type: "levenslijn", naam: "A", diagram: "d1" }, { sleutel: "b", type: "levenslijn", naam: "B", diagram: "d1" }],
    connectoren: [
      { type: "synchroon", bron: "a", doel: "b", naam: "vraag" },
      { type: "synchroon", bron: "a", doel: "b", naam: "nog een vraag" },
      { type: "synchroon", bron: "a", doel: "b", naam: "vraag" },
      { type: "synchroon", bron: "a", doel: "a", naam: "denk na" },
    ],
  };
  const met = profielSamenvatting(seq({ herhaling: true }), "sequence05");
  const p1 = controleerPlan(plan, [met], []);
  assert.deepEqual(p1.connectoren.map((c) => c.data?.naam ?? c.naam), ["vraag", "nog een vraag", "vraag", "denk na"]);
  assert.deepEqual(p1.problemen, []);
  // De ids blijven uniek: niets vouwt samen.
  const w = maakWijziging(p1, { mappen: {}, plaatsing: {}, profielen: { sequence05: { elements: {}, diagrams: {} } } }, { mapId: null, samenvattingen: [met], nu: 1 });
  assert.equal(Object.values(w.profielen.sequence05.elements).filter((e) => e.elementType === "synchroon").length, 4);

  // Zonder `herhaling`: andere naam blijft, dezelfde naam ontdubbelt. Naar zichzelf blijft (06-12).
  const zonder = profielSamenvatting(seq(null), "sequence05");
  const p2 = controleerPlan(plan, [zonder], []);
  assert.deepEqual(p2.connectoren.map((c) => c.data?.naam ?? c.naam), ["vraag", "nog een vraag", "denk na"]);
  assert.deepEqual(p2.problemen, []);
});

// ── Elementsubtype (M3 ElementSubtype, 09-12): de ruit van de UML-associatie ────────────────────
test("elementsubtype: de taal noemt het bij de relatie, en een plan mag het als type noemen", async () => {
  const { registreerPuurUml } = await import("../../diagramprofielen/puur-uml/index.js");
  const { getDiagramType } = await import("../../diagramcore/types/typeRegistry.js");
  registreerPuurUml();
  const uml = profielSamenvatting(getDiagramType("puur-uml"), "puurUml05");
  assert.ok(!uml.connectoren.some((c) => ["aggregatie", "compositie"].includes(c.id)), "geen eigen relatietypen meer");
  const assoc = uml.connectoren.find((c) => c.id === "associatie");
  assert.deepEqual(assoc.subtypen.map((s) => [s.id, s.zet, s.deelNaarGeheel, s.naarOuder]), [
    ["aggregatie", { aggregatie: "gedeeld" }, true, true],
    ["compositie", { aggregatie: "samengesteld" }, true, true],
  ]);
  assert.ok(assoc.eigenschappen.includes("aggregatie"));
  // Een lijn naar een associatieklasse plannen kan de assistent (nog) niet: zijn regels noemen
  // alleen knooptypen, en een plan maakt geen relatie naar een relatie.
  assert.ok(!assoc.regels.some((r) => r.bron.includes("associatie")));

  const r = controleerPlan({
    uitleg: "x",
    diagrammen: [{ sleutel: "d1", taal: "puurUml05", naam: "Model" }],
    elementen: [
      { sleutel: "auto", type: "klasse", naam: "Auto", diagram: "d1" },
      { sleutel: "wiel", type: "klasse", naam: "Wiel", diagram: "d1" },
    ],
    connectoren: [
      { type: "compositie", bron: "wiel", doel: "auto", eigenschappen: { bronKardinaliteit: "4" } },
      { type: "associatie", bron: "wiel", doel: "auto", naam: "reserve", eigenschappen: { aggregatie: "gedeeld" } },
      { type: "samenstelling", bron: "wiel", doel: "auto" },
    ],
  }, [uml], []);
  assert.deepEqual(r.connectoren.map((c) => [c.type, c.data]), [
    ["associatie", { bronKardinaliteit: "4", aggregatie: "samengesteld" }],
    ["associatie", { aggregatie: "gedeeld" }],
  ]);
  assert.match(r.problemen.join(" | "), /Relatietype "samenstelling" bestaat niet/);
});

test("bestaandTekst: rand-elementen onder hun gastheer, hun relaties daar; voorrang voor het genoemde diagram", () => {
  const stand = {
    profielen: {
      schakeling: {
        elements: {
          r1: { id: "r1", elementType: "weerstand", naam: "R1" },
          r1_p1: { id: "r1_p1", elementType: "pootje", naam: "1", data: { randVan: "r1" } },
          r1_p2: { id: "r1_p2", elementType: "pootje", naam: "2", data: { randVan: "r1" } },
          gnd: { id: "gnd", elementType: "aarde", naam: "GND" },
          c9: { id: "c9", elementType: "condensator", naam: "C9" },
          c9_p1: { id: "c9_p1", elementType: "pootje", naam: "1", data: { randVan: "c9" } },
          d1: { id: "d1", elementType: "draad", source: "r1_p2", target: "gnd" },
          d2: { id: "d2", elementType: "draad", source: "r1_p1", target: "c9_p1" },
        },
        diagrams: {
          a: { id: "a", naam: "blad A", nodes: [{ elementId: "c9", position: { x: 0, y: 0 } }, { elementId: "c9_p1", position: { x: 0, y: 0 } }] },
          b: { id: "b", naam: "stem1", nodes: ["r1", "r1_p1", "r1_p2", "gnd"].map((elementId) => ({ elementId, position: { x: 10, y: 10 } })) },
        },
      },
    },
  };
  const bestaand = bestaandInMap(stand, null, ["schakeling"]);
  // De structuur blijft compleet (controleerPlan kent de ids nog), het pootje weet zijn gastheer.
  assert.equal(bestaand[0].elementen.find((e) => e.id === "r1_p1").randVan, "r1");
  assert.equal(bestaand[0].relaties.length, 2);
  const tekst = bestaandTekst(bestaand, { voorrang: ["b"] });
  assert.doesNotMatch(tekst, /element r1_p1/, "geen los pootje");
  assert.doesNotMatch(tekst, /relatie d1/, "de aansluiting staat bij het pootje");
  assert.match(tekst, /element r1: weerstand "R1" op b @ 10,10 — rand: 1→C9\.1, 2→GND/);
  assert.ok(tekst.indexOf("element r1:") < tekst.indexOf("element c9:"), "stem1 eerst");
  const zonder = bestaandTekst(bestaand);
  assert.ok(zonder.indexOf("element c9:") < zonder.indexOf("element r1:"), "zonder voorrang de gewone volgorde");
});

test("eigenschappen van een bestaand element: alleen bekende sleutels, de rest van data blijft (15-12)", () => {
  const am = profielSamenvatting({
    id: "archimate",
    label: "ArchiMate",
    elementTypes: [
      { id: "constraint", label: "Constraint", properties: [{ key: "kleur", datatype: "colour" }, { key: "iri" }, { key: "url" }, { key: "bwbVerwijzing" }] },
    ],
  }, "archimate05");
  const bestaandAm = [{ profielId: "archimate05", diagrammen: [], elementen: [{ id: "c1", type: "constraint", naam: "Awb 4:13", diagrammen: [] }], relaties: [] }];
  const plan = controleerPlan({
    uitleg: "", diagrammen: [], connectoren: [],
    elementen: [{ bestaand: "c1", eigenschappen: { bwbVerwijzing: "jci1.3:c:BWBR0005537&artikel=4:13", onzin: "x" } }],
  }, [am], bestaandAm);
  assert.deepEqual(plan.eigenschapZet, [{ profielId: "archimate05", id: "c1", naam: "Awb 4:13", data: { bwbVerwijzing: "jci1.3:c:BWBR0005537&artikel=4:13" } }]);
  assert.ok(plan.problemen.some((p) => /onzin/.test(p)), "onbekende sleutel gemeld");
  const stand = {
    mappen: {}, plaatsing: {},
    profielen: { archimate05: { elements: { c1: { id: "c1", naam: "Awb 4:13", elementType: "constraint", data: { url: "https://wetten.overheid.nl/x", uuid: "u-1" } } }, diagrams: {} } },
  };
  const w = maakWijziging(plan, stand, { mapId: null, samenvattingen: [am], nu: 1 });
  assert.deepEqual(w.profielen.archimate05.elements.c1.data, { url: "https://wetten.overheid.nl/x", uuid: "u-1", bwbVerwijzing: "jci1.3:c:BWBR0005537&artikel=4:13" });
  assert.match(w.samenvatting, /eigenschappen van 1 element/);
});

test("naast-elkaar: elementen op dezelfde plek komen naast elkaar, vrije blijven staan (16-12)", () => {
  // Drie nieuwe elementen in één kolom: na uitlijnen op één rij lagen ze op één plek (proef Fundament).
  const rij = spreidOverlap([
    { id: "a", x: 40, y: 134, width: 160, height: 70 },
    { id: "b", x: 40, y: 134, width: 160, height: 70 },
    { id: "c", x: 40, y: 134, width: 160, height: 70 },
  ], "x");
  assert.deepEqual([rij.a.x, rij.b.x, rij.c.x], [40, 260, 480]);
  assert.ok([rij.a, rij.b, rij.c].every((p) => p.y === 134));
  // Wat vrij staat, houdt zijn plek; alleen het overlappende schuift.
  const vrij = spreidOverlap([
    { id: "a", x: 0, y: 0, width: 100, height: 50 },
    { id: "b", x: 120, y: 0, width: 100, height: 50 },
    { id: "c", x: 150, y: 0, width: 100, height: 50 },
  ], "x");
  assert.deepEqual([vrij.a.x, vrij.b.x, vrij.c.x], [0, 120, 280]);
  // In één kolom: langs y.
  const kolom = spreidOverlap([{ id: "a", x: 0, y: 0, width: 100, height: 50 }, { id: "b", x: 0, y: 10, width: 100, height: 50 }], "y");
  assert.deepEqual([kolom.a.y, kolom.b.y], [0, 110]);
});


test("bestaandInMap: hoofdmap alleen, of met heelProject alle mappen (17-12, rechtsklik op Mappen)", () => {
  const stand = {
    mappen: { a: { id: "a", naam: "A", ouderId: null }, b: { id: "b", naam: "B", ouderId: "a" } },
    plaatsing: { "p::d_root": null, "p::d_a": "a", "p::d_b": "b" },
    profielen: {
      p: {
        elements: { e1: { id: "e1", naam: "één" }, e2: { id: "e2", naam: "twee" }, e3: { id: "e3", naam: "drie" } },
        diagrams: {
          d_root: { id: "d_root", naam: "Root", nodes: [{ elementId: "e1" }] },
          d_a: { id: "d_a", naam: "In A", nodes: [{ elementId: "e2" }] },
          d_b: { id: "d_b", naam: "In B", nodes: [{ elementId: "e3" }] },
        },
      },
    },
  };
  const namen = (b) => b.flatMap((x) => x.elementen.map((e) => e.naam)).sort();
  assert.deepEqual(namen(bestaandInMap(stand, null)), ["één"]);
  assert.deepEqual(namen(bestaandInMap(stand, null, undefined, { heelProject: true })), ["drie", "twee", "één"]);
});

test("beschrijving kan op elk element en elke relatie; een onbekende eigenschap wordt gemeld, ook bij iets nieuws (17-12)", () => {
  const talen = [{ id: "dmn", naam: "DMN", elementen: [{ id: "decision", label: "Beslissing", eigenschappen: ["vraag"] }, { id: "inputData", label: "Invoer" }], connectoren: [{ id: "infoReq", label: "Info", regels: [{ bron: ["inputData"], doel: ["decision"] }] }] }];
  const bestaand = [{ profielId: "dmn", diagrammen: [], elementen: [{ id: "d0", naam: "Oud", type: "decision", diagrammen: [] }], relaties: [] }];
  const plan = controleerPlan({
    diagrammen: [{ sleutel: "d", taal: "dmn", naam: "D" }],
    elementen: [
      { sleutel: "b", type: "decision", naam: "Besluit", diagram: "d", eigenschappen: { vraag: "Mag het?", beschrijving: "Testinhoud", kleurtje: "rood" } },
      { sleutel: "i", type: "inputData", naam: "Leeftijd", diagram: "d", eigenschappen: { beschrijving: "In jaren" } },
      { bestaand: "d0", eigenschappen: { beschrijving: "Nieuw" } },
    ],
    connectoren: [{ type: "infoReq", bron: "i", doel: "b", eigenschappen: { beschrijving: "Nodig", dikte: "3" } }],
  }, talen, bestaand);
  assert.deepEqual(plan.elementen.map((e) => e.data), [{ vraag: "Mag het?", beschrijving: "Testinhoud" }, { beschrijving: "In jaren" }]);
  assert.deepEqual(plan.connectoren[0].data, { beschrijving: "Nodig" });
  assert.deepEqual(plan.eigenschapZet.map((x) => x.data), [{ beschrijving: "Nieuw" }]);
  assert.equal(plan.problemen.length, 2);
  assert.match(plan.problemen.join("\n"), /Besluit \(decision\) kent kleurtje niet[\s\S]*infoReq Leeftijd → Besluit kent dikte niet/);
});
