// exchangeImport.test.js — een 3.x-uitwisselbestand in één stap als ArchiMate 4-model.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/archimate4/exchangeImport.test.js

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DOMParser } from "@xmldom/xmldom";

import { createDiagramStore } from "../../diagramcore/model/createDiagramStore.js";
import { getTransformaties, wisTransformaties, detecteerTransformatie } from "../../studio/activities/transformatieRegistry.js";
import { registreerArchimateImport } from "../archimate/exchange/archimateImport.js";
import { registreerArchimate4Import, IMPORT_ID } from "./exchangeImport.js";
import { magVolgensTabel } from "./descriptor.js";

const fixture = fs.readFileSync(new URL("./fixtures/dienst-32.xml", import.meta.url), "utf8");

function omgeving() {
  wisTransformaties();
  const stores = { archimate05: createDiagramStore(), archimate4: createDiagramStore() };
  stores.archimate05.getState().laadModel({ diagramTypeId: "archimate", elements: {}, diagrams: {} });
  stores.archimate4.getState().laadModel({ diagramTypeId: "archimate4", elements: {}, diagrams: {} });
  const mapState = { mappen: { doel: { id: "doel", naam: "Doel" } }, plaatsing: {}, plaatsDiagram(key, mapId) { this.plaatsing[key] = mapId; }, nieuweMap() { return "x"; } };
  const deps = { getProfieltype: (id) => (stores[id] ? { useStore: stores[id] } : null), getModellerenState: () => mapState, DOMParser, maakImportId: () => "t" };
  registreerArchimateImport(deps);
  registreerArchimate4Import(deps);
  return { stores, mapState, importen: getTransformaties("import") };
}

test.afterEach(() => wisTransformaties());

test("beide importen bestaan naast elkaar; de 3.2-import blijft de eerste keus bij herkenning", () => {
  const { importen } = omgeving();
  assert.deepEqual(importen.map((t) => [t.id, t.profielTypes[0]]), [["import-archimate-model-exchange", "archimate05"], [IMPORT_ID, "archimate4"]]);
  // Ook als de import naar 4 eerder geregistreerd is (zoals in de Studio).
  const bron = { naam: "dienst-32.xml", tekst: fixture };
  assert.equal(detecteerTransformatie(importen, bron).id, "import-archimate-model-exchange");
  assert.equal(detecteerTransformatie([...importen].reverse(), bron).id, "import-archimate-model-exchange");
});

test("het bestand komt als ArchiMate 4-model in de map; relaties omgezet en gemeld", async () => {
  const { stores, mapState, importen } = omgeving();
  const r = await importen.find((t) => t.id === IMPORT_ID).run({ bron: { naam: "dienst-32.xml", tekst: fixture }, doelMap: "doel" });
  assert.equal(r.status, "warning");
  assert.equal(r.summary, "1 views, 6 elementen en 4 relaties geïmporteerd; 2 relatie(s) omgezet voor ArchiMate 4, waarvan 1 naar een associatie");
  assert.equal(r.created.profielId, "archimate4");
  assert.deepEqual(r.diagnostics.filter((d) => d.code === "AM32-4").map((d) => d.severity), ["info", "warning"]);

  const st = stores.archimate4.getState();
  assert.deepEqual(stores.archimate05.getState().elements, {}, "er komt geen 3.2-model");
  const el = (id) => st.elements[`amx:t:${id}`];
  assert.equal(el("dienst").elementType, "business-service");
  assert.equal(el("eis").elementType, "constraint");
  assert.deepEqual([el("r1").elementType, el("r2").elementType, el("r3").elementType, el("r4").elementType], ["realisatie", "specialisatie", "associatie", "realisatie"]);
  assert.equal(el("r2").data.was32, "realisatie");
  for (const e of Object.values(st.elements)) {
    if (e.source) assert.ok(magVolgensTabel(e.elementType, st.elements[e.source].elementType, st.elements[e.target].elementType), e.id);
  }
  const diagram = Object.values(st.diagrams)[0];
  assert.equal(diagram.nodes.length, 3);
  assert.equal(mapState.plaatsing[`archimate4::${diagram.id}`], "doel");
  assert.ok(Object.keys(mapState.plaatsing).some((k) => k.startsWith("el::archimate4::")), "elementen zonder view in de map");
});
