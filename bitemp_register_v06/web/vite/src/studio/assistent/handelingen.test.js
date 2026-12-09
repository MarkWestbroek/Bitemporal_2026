// Handelingen van een taal in het plan van de assistent (10-12): samenvatting → controle →
// wijziging. De code van het profiel draait op een tijdelijke store; het verschil is de wijziging.
import test from "node:test";
import assert from "node:assert/strict";

import { profielSamenvatting, bestaandInMap, controleerPlan, vraagVoorOpdracht } from "./assistentKern.js";
import { maakWijziging, naarOps } from "./wijziging.js";

const descriptor = {
  id: "proef",
  label: "Proef",
  acties: [{ id: "schuif", label: "Alles opschuiven", omschrijving: "Schuift alles 10 naar rechts.", doe: ({ s, diagramId }) => {
    const d = s.diagrams[diagramId];
    s.patchDiagrammen({ zet: { [diagramId]: { ...d, nodes: d.nodes.map((n) => ({ ...n, position: { x: n.position.x + 10, y: n.position.y } })) } } });
  } }],
  elementTypes: [
    { id: "ding", label: "Ding", acties: [
      { id: "merk", label: "Merken", doe: (el, { s }) => s.updateElement(el.id, { data: { gemerkt: true } }) },
      { id: "weg", label: "Weghalen", doe: (el, { s }) => s.patchElementen({ wis: [el.id] }) },
    ] },
    { id: "ander", label: "Ander" },
    { id: "lijn", label: "Lijn", isConnector: true, bron: { elementTypes: ["ding"] }, doel: { elementTypes: ["ander"] } },
  ],
};
const stand = () => ({
  mappen: {},
  plaatsing: { "proef05::d": null },
  profielen: { proef05: {
    elements: { a: { id: "a", naam: "A", elementType: "ding", compartimenten: [], data: {} }, b: { id: "b", naam: "B", elementType: "ander", compartimenten: [], data: {} } },
    diagrams: { d: { id: "d", naam: "D", nodes: [{ elementId: "a", position: { x: 0, y: 0 } }, { elementId: "b", position: { x: 200, y: 0 } }] } },
  } },
});
const taal = profielSamenvatting(descriptor, "proef05");
const maak = (handelingen, opties = { descriptor: () => descriptor }) => {
  const s = stand();
  const plan = controleerPlan({ uitleg: "", diagrammen: [], elementen: [], connectoren: [], handelingen }, [taal], bestaandInMap(s, null, ["proef05"]));
  return { plan, wijziging: maakWijziging(plan, s, { samenvattingen: [taal], ...opties }) };
};

test("de samenvatting en de prompt noemen de handelingen van de taal", () => {
  assert.deepEqual(taal.handelingen, [
    { id: "schuif", label: "Alles opschuiven", omschrijving: "Schuift alles 10 naar rechts.", diagram: true },
    { id: "merk", label: "Merken", typen: ["ding"] },
    { id: "weg", label: "Weghalen", typen: ["ding"] },
  ]);
  const vraag = vraagVoorOpdracht([taal], "leg de draden opnieuw");
  const tekst = JSON.stringify(vraag);
  assert.match(tekst, /Handelingen \(in `handelingen`\):/);
  assert.match(tekst, /Handelingen van de taal: `handelingen` met het diagram/);
  assert.match(tekst, /- schuif: Alles opschuiven — op het hele diagram \(zonder elementen\) \(Schuift alles 10 naar rechts\.\)/);
  assert.match(tekst, /- merk: Merken — op elementen van type ding/);
});

test("op het diagram en op elementen: het verschil wordt de wijziging", () => {
  const { plan, wijziging } = maak([{ diagram: "d", actie: "schuif" }, { diagram: "d", actie: "merk", elementen: ["a"] }]);
  assert.deepEqual(plan.problemen, []);
  assert.deepEqual(wijziging.profielen.proef05.diagrams.d.nodes.map((n) => n.position.x), [10, 210]);
  assert.equal(wijziging.profielen.proef05.elements.a.data.gemerkt, true);
  assert.deepEqual(wijziging.handelingEffect.map((h) => [h.index, h.actie, h.elementen, h.diagrammen]), [[0, "schuif", 0, 1], [1, "merk", 1, 0]]);
  assert.match(wijziging.samenvatting, /2 handelingen uitgevoerd/);
  assert.deepEqual(naarOps(wijziging).map((o) => o.op), ["patchDiagrammen", "patchElementen"]);
});

test("een handeling die een element weghaalt: het komt in wis", () => {
  const { wijziging } = maak([{ diagram: "d", actie: "weg", elementen: ["a"] }]);
  assert.deepEqual(wijziging.wis.proef05, ["a"]);
  assert.deepEqual(naarOps(wijziging).find((o) => o.op === "patchElementen").args[0].wis, ["a"]);
});

test("wat niet kan, staat bij de problemen of bij nietUitgevoerd", () => {
  const { plan } = maak([
    { diagram: "d", actie: "bestaat-niet" },
    { diagram: "d", actie: "merk" },
    { diagram: "d", actie: "schuif", elementen: ["a"] },
    { diagram: "d", actie: "merk", elementen: ["b"] },
  ]);
  assert.equal(plan.handelingen.length, 0);
  assert.match(plan.problemen.join("\n"), /"bestaat-niet" bestaat niet voor deze taal \(wel: schuif, merk, weg\)/);
  assert.match(plan.problemen.join("\n"), /"Merken" werkt op elementen \(ding\); noem de elementen/);
  assert.match(plan.problemen.join("\n"), /"Alles opschuiven" werkt op het hele diagram/);
  assert.match(plan.problemen.join("\n"), /B is een ander; handeling "Merken" kent dat type niet/);
  // Zonder de code van de taal (de MCP kan de profielmodule niet laden): gemeld, niets veranderd.
  const zonder = maak([{ diagram: "d", actie: "schuif" }], {});
  assert.match(zonder.wijziging.nietUitgevoerd.join("\n"), /kan hier niet draaien/);
  assert.equal(zonder.wijziging.samenvatting, "geen wijzigingen");
});

test("verplaatsen roept de hook naVerplaatsen van het profiel aan, met de verplaatste voorkomens", () => {
  const gezien = [];
  const metHook = { ...descriptor, hooks: { naVerplaatsen: (voorkomens, { s, diagramId }) => {
    gezien.push({ voorkomens, diagramId, x: s.diagrams[diagramId].nodes.find((n) => n.elementId === "a").position.x });
    s.zetLijnen(diagramId, { l1: { knikken: [{ x: 1, y: 2 }] } });
  } } };
  const s = stand();
  const plan = controleerPlan({ uitleg: "", diagrammen: [], elementen: [], connectoren: [], posities: [{ diagram: "d", element: "a", x: 300, y: 40 }] }, [taal], bestaandInMap(s, null, ["proef05"]));
  const wijziging = maakWijziging(plan, s, { samenvattingen: [taal], descriptor: () => metHook });
  assert.deepEqual(gezien, [{ voorkomens: [{ nodeId: "a", elementId: "a" }], diagramId: "d", x: 300 }], "de hook ziet de nieuwe plek");
  assert.deepEqual(wijziging.profielen.proef05.diagrams.d.lijnen, { l1: { knikken: [{ x: 1, y: 2 }] } });
  assert.deepEqual(wijziging.profielen.proef05.diagrams.d.nodes[0].position, { x: 300, y: 40 });
  // Zonder hook (of zonder descriptor) verandert er niets aan het verplaatsen zelf.
  const kaal = maakWijziging(plan, stand(), { samenvattingen: [taal] });
  assert.deepEqual(kaal.profielen.proef05.diagrams.d.nodes[0].position, { x: 300, y: 40 });
  assert.equal(kaal.profielen.proef05.diagrams.d.lijnen, undefined);
});
