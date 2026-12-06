/**
 * Een deel in de buik van het geheel: weergave van een relatie, geen lidmaatschap (06-12).
 * Run: node --import ./test/register-aliases.mjs --test src/diagramcore/tekenaar/delenBinnen.test.js
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { delenVan, heeftDeelBinnen, stapelVanGehelen } from "./delenBinnen.js";

const typen = {
  compositie: { id: "compositie", isConnector: true, edgePresentatie: { verbergBijNesting: true } },
  bediening: { id: "bediening", isConnector: true, edgePresentatie: { lijn: "solid" } },
  dynamisch: { id: "dynamisch", isConnector: true, edgePresentatie: () => ({ verbergBijNesting: true }) },
};
const elements = {
  app: { id: "app", elementType: "component" },
  deel: { id: "deel", elementType: "component" },
  buur: { id: "buur", elementType: "component" },
  c1: { id: "c1", elementType: "compositie", source: "app", target: "deel" },
  c2: { id: "c2", elementType: "bediening", source: "app", target: "buur" },
  c3: { id: "c3", elementType: "compositie", source: "app", target: "app" },
  c4: { id: "c4", elementType: "dynamisch", source: "app", target: "buur" },
};

test("delenVan: alleen relaties geheel → deel die hun lijn bij nesting verbergen; geen lus", () => {
  assert.deepEqual([...delenVan("app", elements, typen)], ["deel"]);
  assert.deepEqual([...delenVan("deel", elements, typen)], [], "het deel is geen geheel van de app");
  assert.deepEqual([...delenVan("app", elements, null)], []);
});

test("heeftDeelBinnen: het midden van het deel ligt in het vlak van het geheel", () => {
  const vlak = { x: 100, y: 100, w: 300, h: 200 };
  const delen = delenVan("app", elements, typen);
  const binnen = { elementId: "deel", x: 150, y: 150, w: 120, h: 50 };
  const buiten = { elementId: "deel", x: 500, y: 150, w: 120, h: 50 };
  const opDeRand = { elementId: "deel", x: 360, y: 150, w: 120, h: 50 }; // midden op x=420 > 400
  assert.equal(heeftDeelBinnen(vlak, delen, [binnen]), true);
  assert.equal(heeftDeelBinnen(vlak, delen, [buiten]), false);
  assert.equal(heeftDeelBinnen(vlak, delen, [opDeRand]), false);
  // Een element dat erin ligt zonder relatie telt niet: het is weergave van de relatie.
  assert.equal(heeftDeelBinnen(vlak, delen, [{ elementId: "buur", x: 150, y: 150, w: 120, h: 50 }]), false);
  // Een deel kan in meer gehelen getekend zijn: twee voorkomens, één erbinnen is genoeg.
  assert.equal(heeftDeelBinnen(vlak, delen, [buiten, binnen]), true);
  assert.equal(heeftDeelBinnen({ x: 0, y: 0, w: 0, h: 0 }, delen, [binnen]), false);
});

test("stapelVanGehelen: het geheel onder zijn delen, het grootste onderop; een container doet niet mee", () => {
  const T = { ...typen, component: { id: "component" }, groep: { id: "groep", containerVoor: "compositie" } };
  const E = {
    ...elements,
    kern: { id: "kern", elementType: "component" },
    c5: { id: "c5", elementType: "compositie", source: "deel", target: "kern" },
    g: { id: "g", elementType: "groep" },
    c6: { id: "c6", elementType: "compositie", source: "g", target: "app" },
  };
  const diagram = {
    nodes: [
      { elementId: "kern", position: { x: 60, y: 90 }, size: { width: 80, height: 40 } },
      { elementId: "deel", position: { x: 40, y: 60 }, size: { width: 200, height: 120 } },
      { elementId: "app", position: { x: 0, y: 0 }, size: { width: 500, height: 300 } },
      { elementId: "buur", position: { x: 50, y: 200 }, size: { width: 80, height: 40 } },
      { elementId: "g", position: { x: -20, y: -20 }, size: { width: 600, height: 400 } },
    ],
  };
  const s = stapelVanGehelen(E, diagram, T, (r) => ({ w: r.size.width, h: r.size.height }), (r) => r.elementId);
  assert.deepEqual([...s], [["app", -9], ["deel", -8]]);
  assert.equal(stapelVanGehelen(E, { nodes: [diagram.nodes[2]] }, T, (r) => ({ w: 1, h: 1 }), (r) => r.elementId).size, 0);
});
