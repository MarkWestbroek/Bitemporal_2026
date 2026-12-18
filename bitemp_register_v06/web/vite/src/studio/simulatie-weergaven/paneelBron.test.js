import { test } from "node:test";
import assert from "node:assert/strict";
import { panelenBij } from "./paneelBron.js";
import { STEM } from "./panelen.js";
import { modelUitPaneel } from "../../diagramprofielen/paneel/omzetten.js";
import { VOORBEELDEN } from "../../diagramprofielen/schakeling/voorbeelden/schakelingen.js";
import { bouwProject } from "../../../../../docs/schematics/bouw.mjs";

const voorbeeld = (id) => VOORBEELDEN.find((v) => v.id === id);
const ids = (v) => v.diagram.nodes.map((n) => n.elementId);
const koppel = (aan, poort) => ({ profielId: "schakeling05", elementId: `vb:stem:${aan}${poort ? ".1" : ""}` });

test("paneelbron: zonder paneel in het model geldt het vaste paneel, met dezelfde fronts en controls", () => {
  const v = voorbeeld("stem");
  const [p, ...rest] = panelenBij(v.elements, ids(v), null);
  assert.equal(rest.length, 0);
  assert.equal(p.uitModel, false);
  assert.equal(p.gemeten, true);
  assert.equal(p.paneel.id, "stem");
  assert.deepEqual(p.paneel.controls, STEM.controls);
  assert.deepEqual(p.paneel.fronts.map((f) => f.naam), ["Spelen", "Alles"]);
  assert.equal(v.elements[p.controls.afsnijfrequentie].naam, "P7");
  assert.equal(panelenBij(voorbeeld("fuzz").elements, ids(voorbeeld("fuzz")), null).length, 0);
});

test("paneelbron: een realisatie in het model gaat voor, op id en niet op naam", () => {
  const v = voorbeeld("stem");
  const staat = modelUitPaneel({ ...STEM, naam: "Mijn stem" }, { koppel });
  const [p] = panelenBij(v.elements, ids(v), staat);
  assert.equal(p.uitModel, true);
  assert.equal(p.paneel.naam, "Mijn stem");
  assert.equal(p.controls.attack, "vb:stem:P1");
  assert.equal(p.poorten.uit, "vb:stem:UIT.1");
  assert.equal(p.gemeten, true);
  // Een schema waar deze realisatie niet naar wijst, krijgt dit paneel niet.
  const f = voorbeeld("fuzz");
  assert.deepEqual(panelenBij(f.elements, ids(f), staat), []);
});

test("paneelbron: wat niet gekoppeld is blijft weg, een hele aansluiting mag ook, en een ander project telt niet", () => {
  const f = voorbeeld("fuzz");
  const paneel = {
    id: "fuzz", naam: "Fuzz",
    controls: { fuzz: { naam: "Fuzz", soort: "knob", aan: "P1" }, volume: { naam: "Volume", soort: "slider", aan: "P2" }, los: { naam: "Los", soort: "toggle", aan: "" } },
    poorten: { uit: { naam: "UIT", richting: "uit", signaal: "audio", aan: "UIT" } },
    fronts: [{ id: "voor", naam: "Voorkant", breedte: 60, hoogte: 40, vakken: [], controls: { fuzz: { x: 10, y: 10 }, volume: { x: 30, y: 15 }, los: { x: 45, y: 10 } }, poorten: { uit: { x: 50, y: 30 } } }],
  };
  const maak = (extra) => modelUitPaneel(paneel, { koppel: (aan) => (aan ? { profielId: "schakeling05", elementId: `vb:fuzz:${aan}`, ...extra } : null) });
  const [p] = panelenBij(f.elements, ids(f), maak({}));
  assert.deepEqual(p.controls, { fuzz: "vb:fuzz:P1", volume: "vb:fuzz:P2" });
  assert.equal(p.poorten.uit, "vb:fuzz:UIT.1");
  assert.equal(p.gemeten, false); // niets gemeten: procenten
  assert.deepEqual(panelenBij(f.elements, ids(f), maak({ projectId: "elders" })), []);
});

test("paneelbron: het project Schematics heeft het paneel van de stem, gekoppeld aan zijn schema", () => {
  const { schakeling05, paneel05 } = bouwProject().profielen;
  const stem = schakeling05.diagrams.vb_stem_diagram;
  const [p] = panelenBij(schakeling05.elements, stem.nodes.map((n) => n.elementId), paneel05);
  assert.equal(p.uitModel, true);
  assert.equal(Object.keys(p.controls).length, 10);
  assert.equal(Object.keys(p.poorten).length, 5);
  assert.equal(p.gemeten, true);
});
