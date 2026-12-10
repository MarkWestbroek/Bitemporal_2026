// Studio — handelingen van een elementtype op de selectie (M3 `ElementType.acties`, 09-12,
// instructie van M2-ELECTRONICA punt 6): een regel in het rechtsklikmenu en een toets, één
// undo-stap voor de hele selectie. De test hangt proefhandelingen aan de klasse van puur-uml.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, laadModule, node } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const PUUR_UML = "/viz/react/src/diagramprofielen/puur-uml/index.js";
const P = "puurUml05";

test("een handeling van het type: toets op de selectie en regel in het rechtsklikmenu", async ({ page }) => {
  await openStudio(page);
  await laadModule(page, PUUR_UML);
  await page.evaluate((pad) => {
    const dt = window.__e2eModules[pad].puurUmlDiagramType;
    window.__handelingLog = [];
    dt.elementTypes.find((t) => t.id === "klasse").acties = [
      { id: "draai", label: "Kwartslag rechts", shortcut: "R", doe: (el, { s, diagramId, nodeId }) => {
        window.__handelingLog.push({ id: el.id, diagramId, nodeId });
        s.updateElement(el.id, { data: { ...(el.data || {}), draaiing: ((el.data?.draaiing || 0) + 90) % 360 } });
      } },
      { id: "terug", label: "Kwartslag links", shortcut: "Shift+R", doe: (el, { s }) => s.updateElement(el.id, { data: { ...(el.data || {}), draaiing: ((el.data?.draaiing || 0) + 270) % 360 } }) },
    ];
  }, PUUR_UML);
  await zetModel(page, { profielId: P, diagramId: "d_a", diagramNaam: "Handelingen", elementen: [
    { id: "a", naam: "A", type: "klasse", pos: { x: 300, y: 420 } },
    { id: "b", naam: "B", type: "klasse", pos: { x: 620, y: 420 } },
  ] });
  const draaiing = () => inStore(page, P, "const e = store.getState().elements; return [e.a.data.draaiing || 0, e.b.data.draaiing || 0];");
  const stappen = () => inStore(page, P, "return store.temporal.getState().pastStates.length;");
  const midden = async (id) => {
    const b = await node(page, id).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height - 8 };
  };

  // Toets op één geselecteerd element.
  const ma = await midden("a");
  await page.mouse.click(ma.x, ma.y);
  await page.keyboard.press("r");
  await expect.poll(draaiing).toEqual([90, 0]);
  expect(await page.evaluate(() => window.__handelingLog[0])).toEqual({ id: "a", diagramId: "d_a", nodeId: "a" });

  // Toets op de hele selectie: één undo-stap.
  const mb = await midden("b");
  await node(page, "b").click({ position: { x: 30, y: 10 }, modifiers: ["Control"] });
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(2);
  const voor = await stappen();
  await page.keyboard.press("r");
  await expect.poll(draaiing).toEqual([180, 90]);
  expect(await stappen()).toBe(voor + 1);
  await page.keyboard.press("Shift+R");
  await expect.poll(draaiing).toEqual([90, 0]);
  await inStore(page, P, "store.temporal.getState().undo();");
  expect(await draaiing()).toEqual([180, 90]);

  // Rechtsklikmenu op een element uit de selectie: de regel werkt op de hele selectie.
  await page.mouse.click(ma.x, ma.y, { button: "right" });
  const regel = page.locator(".dc-contextmenu").getByText("Kwartslag rechts");
  await expect(regel).toBeVisible();
  await regel.click();
  await expect.poll(draaiing).toEqual([270, 180]);

  // Een toets zonder handeling doet niets.
  await page.keyboard.press("x");
  expect(await draaiing()).toEqual([270, 180]);
});
