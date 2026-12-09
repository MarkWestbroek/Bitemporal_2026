// Studio — tekenen van schakelingen na de eerste proef (09-12, instructie van M2-ELECTRONICA),
// de punten 1, 2 en 4:
//  1. Ctrl+Delete volgt de opruiming van het profiel (hooks.naVerwijderen), in één undo-stap;
//  2. Delete op een gastheer haalt ook zijn randelementen van het diagram;
//  4. randElement.vast: niet te verslepen, slepen vanaf het element begint een verbinding.
// en punt 3: een voorkomen met `vanDiagram: "nietMetLijnen"` blijft staan zolang er lijnen aan hangen.
// De test gebruikt BPMN (taak met een boundary event) en zet hook en `vast` daar tijdelijk op:
// zo toetst hij de motor los van het profiel Schakeling.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, laadModule, node } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const BPMN = "/viz/react/src/diagramprofielen/bpmn/index.js";
const P = "bpmnMotor05";

const MODEL = [
  { id: "t", naam: "Taak", type: "taak", pos: { x: 300, y: 200 }, size: { width: 200, height: 100 } },
  { id: "g", naam: "", type: "boundary-event", data: { randVan: "t" }, pos: { x: 182, y: 82 } },
  { id: "u", naam: "Andere taak", type: "taak", pos: { x: 700, y: 200 }, size: { width: 200, height: 100 } },
];

/** Past het boundary-event-type van BPMN aan vóór het diagram opent. */
async function pasTypeAan(page, body) {
  await laadModule(page, BPMN);
  await page.evaluate(({ pad, body }) => {
    const dt = window.__e2eModules[pad].bpmnMotorDiagramType;
    new Function("dt", body)(dt);
  }, { pad: BPMN, body });
}

test("Ctrl+Delete: de opruiming van het profiel loopt mee, één undo-stap", async ({ page }) => {
  await openStudio(page);
  // Proefhook: een taak neemt zijn randelementen mee uit het model (zoals een onderdeel zijn pootjes).
  await pasTypeAan(page, `
    const taak = dt.elementTypes.find((t) => t.id === "taak");
    taak.hooks = { ...(taak.hooks || {}), naVerwijderen: (el, { s }) => {
      for (const e of Object.values(s.elements)) if (e.data?.randVan === el.id) s.deleteElement(e.id);
    } };`);
  await zetModel(page, { profielId: P, diagramId: "d1", diagramNaam: "Weg", elementen: MODEL });
  const stappen = () => inStore(page, P, "return store.temporal.getState().pastStates.length;");
  const voor = await stappen();
  const tb = await node(page, "t").boundingBox();
  // Onderaan in het vak: de taakbalken zweven over de bovenkant.
  await page.mouse.click(tb.x + 40, tb.y + tb.height - 15);
  await page.keyboard.press("Control+Delete");
  await page.getByRole("button", { name: "Verwijder", exact: true }).click();
  await expect.poll(() => inStore(page, P, "return Object.keys(store.getState().elements).sort();")).toEqual(["u"]);
  expect(await stappen()).toBe(voor + 1);
  await inStore(page, P, "store.temporal.getState().undo();");
  expect(await inStore(page, P, "return Object.keys(store.getState().elements).sort();")).toEqual(["g", "t", "u"]);
});

test("Delete op de gastheer: zijn randelementen gaan mee van het diagram, het model blijft", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: P, diagramId: "d2", diagramNaam: "Van diagram", elementen: MODEL });
  const tb = await node(page, "t").boundingBox();
  // Onderaan in het vak: de taakbalken zweven over de bovenkant.
  await page.mouse.click(tb.x + 40, tb.y + tb.height - 15);
  await page.keyboard.press("Delete");
  await expect.poll(() => inStore(page, P, "return store.getState().diagrams.d2.nodes.map((n) => n.elementId).sort();")).toEqual(["u"]);
  expect(await inStore(page, P, "return Object.keys(store.getState().elements).sort();")).toEqual(["g", "t", "u"]);
  await inStore(page, P, "store.temporal.getState().undo();");
  expect(await inStore(page, P, "return store.getState().diagrams.d2.nodes.length;")).toBe(3);
});

test("randElement.vast: slepen verplaatst niet maar begint een verbinding", async ({ page }) => {
  await openStudio(page);
  await pasTypeAan(page, `
    const b = dt.elementTypes.find((t) => t.id === "boundary-event");
    b.randElement = { ...b.randElement, vast: true };`);
  await zetModel(page, { profielId: P, diagramId: "d3", diagramNaam: "Vast", elementen: MODEL });
  await expect(node(page, "g")).toHaveClass(/dc-rand-vast/);
  const positie = () => inStore(page, P, "return store.getState().diagrams.d3.nodes.find((n) => n.elementId === 'g').position;");
  const voor = await positie();
  const gb = await node(page, "g").boundingBox();
  const ub = await node(page, "u").boundingBox();
  await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
  await page.mouse.down();
  await page.mouse.move(ub.x + ub.width / 2, ub.y + ub.height / 2, { steps: 14 });
  await page.mouse.up();
  // Niet verschoven, nog steeds aan zijn gastheer.
  expect(await positie()).toEqual(voor);
  expect(await inStore(page, P, "return store.getState().elements.g.data.randVan;")).toBe("t");
  // Wel een verbinding van het randelement naar de andere taak (eventueel na een keuze in het menu).
  const menu = page.locator(".dc-contextmenu");
  if (await menu.count()) await menu.locator("button, [role=menuitem]").first().click();
  await expect.poll(() => inStore(page, P, "return Object.values(store.getState().elements).filter((e) => e.source === 'g' && e.target === 'u').length;")).toBe(1);
});

test('vanDiagram "nietMetLijnen": Delete laat het voorkomen staan zolang er lijnen aan hangen', async ({ page }) => {
  await openStudio(page);
  await pasTypeAan(page, `dt.elementTypes.find((t) => t.id === "taak").vanDiagram = "nietMetLijnen";`);
  await zetModel(page, { profielId: P, diagramId: "d4", diagramNaam: "Met lijnen", elementen: [
    MODEL[0], MODEL[2],
    { id: "f", type: "sequence-flow", source: "t", target: "u" },
  ] });
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  const opDiagram = () => inStore(page, P, "return store.getState().diagrams.d4.nodes.map((n) => n.elementId).sort();");
  const stappen = () => inStore(page, P, "return store.temporal.getState().pastStates.length;");
  const voor = await stappen();
  const tb = await node(page, "t").boundingBox();
  await page.mouse.click(tb.x + 40, tb.y + tb.height - 15);
  await page.keyboard.press("Delete");
  // Een melding, en alles staat er nog: knoop, lijn, en geen undo-stap.
  await expect(page.getByText("Niet van het diagram gehaald")).toBeVisible();
  expect(await opDiagram()).toEqual(["t", "u"]);
  await expect(node(page, "t")).toBeVisible();
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  expect(await stappen()).toBe(voor);
  // Sluit de melding (Enter) en haal beide uiteinden samen weg: dan hangt er niets meer aan.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.mouse.click(tb.x + 40, tb.y + tb.height - 15);
  await node(page, "u").click({ position: { x: 30, y: 80 }, modifiers: ["Control"] });
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(2);
  await page.keyboard.press("Delete");
  await expect.poll(opDiagram).toEqual([]);
});
