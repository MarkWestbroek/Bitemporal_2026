import test from "node:test";
import assert from "node:assert/strict";
import { useGebruiktDiagram, openGebruiktDiagram, terugGebruiktDiagram, sluitGebruiktDiagram } from "./gebruiktDiagram.js";
import { diagrammenVanStand } from "./gebruiktProject.js";

test("openen, doorklikken en terug in het venster van een gebruikt diagram", () => {
  sluitGebruiktDiagram();
  assert.equal(openGebruiktDiagram({ profielId: "p", diagramId: "d" }), false, "zonder project geen venster");
  assert.equal(openGebruiktDiagram({ projectId: "bieb", profielId: "schakeling05", diagramId: "d1" }), true);
  openGebruiktDiagram({ projectId: "bieb", profielId: "schakeling05", diagramId: "d1" });
  assert.equal(useGebruiktDiagram.getState().terug.length, 0, "hetzelfde diagram nog eens: geen stap terug");
  openGebruiktDiagram({ projectId: "bieb", profielId: "schakeling05", diagramId: "d2" });
  assert.equal(useGebruiktDiagram.getState().open.diagramId, "d2");
  terugGebruiktDiagram();
  assert.equal(useGebruiktDiagram.getState().open.diagramId, "d1");
  terugGebruiktDiagram();
  assert.equal(useGebruiktDiagram.getState().open, null, "terug zonder vorige sluit");
});

test("diagrammenVanStand: per taal, op naam, alleen talen met diagrammen", () => {
  const stand = {
    project: { id: "bieb", naam: "Bibliotheek" },
    profielen: {
      schakeling05: { elements: {}, diagrams: { b: { id: "b", naam: "Binnenkant 74LS00" }, a: { id: "a", naam: "Aansluitingen" } } },
      leeg: { elements: {}, diagrams: {} },
    },
  };
  assert.deepEqual(diagrammenVanStand(stand, (pid) => (pid === "schakeling05" ? "Schakeling" : pid)), [
    { projectId: "bieb", profielId: "schakeling05", label: "Bibliotheek · Schakeling", diagrams: [{ id: "a", naam: "Aansluitingen" }, { id: "b", naam: "Binnenkant 74LS00" }] },
  ]);
  assert.deepEqual(diagrammenVanStand(null), []);
});
