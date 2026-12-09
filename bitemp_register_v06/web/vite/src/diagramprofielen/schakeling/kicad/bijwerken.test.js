// bijwerken.test.js — een KiCad-schema opnieuw importeren werkt het model bij: wat in KiCad
// veranderde komt mee, wat in Omnium is toegevoegd blijft staan, en er ontstaat geen tweede kopie.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/kicad/bijwerken.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { createDiagramStore } from "../../../diagramcore/model/createDiagramStore.js";
import { leesKicad } from "./leesKicad.js";
import { kicadNaarCoreModel } from "./naarCoreModel.js";
import { vergelijkKicad, werkKicadBij, planSamenvatting } from "./bijwerken.js";
import { netlijstVan } from "../controle.js";
import { VOORBEELD_HOOFD, VOORBEELD_FILTER } from "./voorbeeld.js";

const model = (tekst) => kicadNaarCoreModel(leesKicad(tekst, { bestandsnaam: "voorbeeld.kicad_sch", leesBlad: () => VOORBEELD_FILTER }));
const metNaam = (els, naam) => Object.values(els).find((e) => e.naam === naam && !e.source);
const perNaam = (els) => Object.fromEntries(netlijstVan(els).map((n) => [n.naam, n.leden]));

function geladen() {
  const store = createDiagramStore();
  store.getState().laadModel(model(VOORBEELD_HOOFD));
  return store;
}

test("een schema dat nog niet in het model staat is een gewone import", () => {
  assert.equal(vergelijkKicad(model(VOORBEELD_HOOFD), createDiagramStore().getState()), null);
  // Een ander bestand met dezelfde inhoud is een ander schema.
  const ander = kicadNaarCoreModel(leesKicad(VOORBEELD_HOOFD, { bestandsnaam: "ander.kicad_sch", leesBlad: () => VOORBEELD_FILTER }));
  assert.equal(vergelijkKicad(ander, geladen().getState()), null);
});

test("hetzelfde schema opnieuw: geen verschillen, en na toepassen niets dubbel", () => {
  const store = geladen();
  const voor = Object.keys(store.getState().elements).length;
  const plan = vergelijkKicad(model(VOORBEELD_HOOFD), store.getState());
  assert.equal(planSamenvatting(plan), "geen verschillen");
  assert.deepEqual([plan.elementen.nieuw.length, plan.elementen.gewijzigd.length, plan.elementen.verdwenen.length], [0, 0, 0]);
  werkKicadBij(store.getState(), model(VOORBEELD_HOOFD), plan);
  assert.equal(Object.keys(store.getState().elements).length, voor);
});

test("een andere waarde, een onderdeel weg en een onderdeel erbij; wat van Omnium is blijft", () => {
  const store = geladen();
  // In Omnium toegevoegd: een beschrijving bij R4, en R4 een eindje verschoven.
  const r4 = metNaam(store.getState().elements, "R4");
  store.getState().updateElement(r4.id, { data: { beschrijving: "Bepaalt de instelstroom." } });
  const hoofdId = Object.keys(store.getState().diagrams)[0];
  store.getState().zetDiagram(hoofdId, { nodes: store.getState().diagrams[hoofdId].nodes.map((n) => (n.elementId === r4.id ? { ...n, position: { x: 5, y: 5 } } : n)) });

  // In KiCad gewijzigd: R4 wordt 22k, C2 gaat eruit (met zijn twee draden), R9 komt erbij tussen UIT en aarde.
  const c2 = /\(symbol \(lib_id "Device:C_Polarized"\)[\s\S]*?\(instances[^\n]*\n/.exec(VOORBEELD_HOOFD)[0];
  const r4Blok = /\(symbol \(lib_id "Device:R"\) \(at 80 53\.81 0\)[\s\S]*?\(instances[^\n]*\n/.exec(VOORBEELD_HOOFD)[0];
  const r9 = r4Blok.replaceAll("R4", "R9").replace("u-r4", "u-r9").replaceAll("80 53.81", "90 63.81").replace("(at 83 52.81 0)", "(at 93 62.81 0)").replace("(at 83 54.81 0)", "(at 93 64.81 0)").replace('"10k"', '"1M"');
  const gewijzigd = VOORBEELD_HOOFD.replace(c2, "")
    .replace(r4Blok, r4Blok.replace('"10k"', '"22k"') + "  " + r9)
    .replace("(wire (pts (xy 70 50) (xy 70 60))", "(wire (pts (xy 90 60) (xy 90 50)) (stroke (width 0) (type default)))\n  (wire (pts (xy 80 50) (xy 90 50))")
    .replace("(wire (pts (xy 70 67.62) (xy 80 67.62))", "(wire (pts (xy 90 67.62) (xy 90 67.62))");
  const nieuw = model(gewijzigd);
  assert.ok(metNaam(nieuw.elements, "R9"), "het gewijzigde schema heeft R9");
  assert.ok(!metNaam(nieuw.elements, "C2"));

  const plan = vergelijkKicad(nieuw, store.getState());
  assert.ok(plan.elementen.nieuw.some((r) => r.naam === "R9"));
  assert.ok(plan.elementen.verdwenen.some((r) => r.naam === "C2"));
  assert.ok(plan.elementen.gewijzigd.some((r) => r.naam === "R4"));
  assert.match(planSamenvatting(plan), /nieuw|gewijzigd|verdwenen/);

  const uit = werkKicadBij(store.getState(), nieuw, plan);
  assert.deepEqual(uit.overgeslagen, []);
  const els = store.getState().elements;
  // Geen kopie: nog steeds één R4, met de nieuwe waarde en de beschrijving uit Omnium.
  assert.equal(Object.values(els).filter((e) => e.naam === "R4").length, 1);
  assert.equal(els[r4.id].data.waarde, "22k");
  assert.equal(els[r4.id].data.beschrijving, "Bepaalt de instelstroom.");
  // C2 en zijn pootjes en draden zijn weg; R9 is er, aangesloten.
  assert.ok(!metNaam(els, "C2"));
  assert.ok(!Object.values(els).some((e) => String(e.id).includes("u-c2")));
  assert.ok(metNaam(els, "R9"));
  // De netlijst van het model is die van het gewijzigde schema.
  assert.deepEqual(perNaam(els), perNaam(nieuw.elements));
  assert.ok(perNaam(els).GND.includes("R9:1"));
  // De plek komt uit KiCad terug (R4 was in Omnium verschoven), en elke draad wijst naar een bestaand voorkomen.
  const hoofd = store.getState().diagrams[hoofdId];
  assert.deepEqual(hoofd.nodes.find((n) => n.elementId === r4.id).position, nieuw.diagrams[hoofdId].nodes.find((n) => n.elementId === r4.id).position);
  const ids = new Set(hoofd.nodes.map((n) => n.nodeId ?? n.elementId));
  for (const [draad, paar] of Object.entries(hoofd.connectorVoorkomens)) assert.ok(els[draad] && ids.has(paar.bronNodeId) && ids.has(paar.doelNodeId), draad);
});

test("bijwerken zonder weghalen laat staan wat uit het schema verdween", () => {
  const store = geladen();
  const c2 = /\(symbol \(lib_id "Device:C_Polarized"\)[\s\S]*?\(instances[^\n]*\n/.exec(VOORBEELD_HOOFD)[0];
  const nieuw = model(VOORBEELD_HOOFD.replace(c2, ""));
  const plan = vergelijkKicad(nieuw, store.getState());
  werkKicadBij(store.getState(), nieuw, plan, { verdwenenWeg: false });
  assert.ok(metNaam(store.getState().elements, "C2"));
});
