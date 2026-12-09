// Studio — handelingen van een diagramtype (M3 `DiagramType.acties`, 10-12, Mark; vraag van
// M2-ELECTRONICA): een regel in het rechtsklikmenu van het lege canvas en een toets, op het open
// diagram, in één undo-stap. Verandert de handeling niets, dan zegt de Studio dat. De test hangt
// een proefhandeling aan puur-uml; de assistent en de MCP gebruiken dezelfde code
// (diagramcore/types/handelingen.js, getoetst in de unit-tests).
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, laadModule } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const PUUR_UML = "/viz/react/src/diagramprofielen/puur-uml/index.js";
const P = "puurUml05";

test("een handeling van het diagramtype: rechtsklik op het lege canvas en een toets; één undo-stap", async ({ page }) => {
  await openStudio(page);
  await laadModule(page, PUUR_UML);
  await page.evaluate((pad) => {
    const dt = window.__e2eModules[pad].puurUmlDiagramType;
    dt.acties = [
      { id: "schuif", label: "Alles opschuiven", shortcut: "Shift+L", doe: ({ s, diagramId }) => {
        const d = s.diagrams[diagramId];
        for (const n of d.nodes) s.updateNodePosition(diagramId, n.nodeId || n.elementId, { x: n.position.x + 20, y: n.position.y });
      } },
      { id: "niets", label: "Doet niets", doe: () => {} },
    ];
  }, PUUR_UML);
  await zetModel(page, { profielId: P, diagramId: "d_h", diagramNaam: "Handelingen", elementen: [
    { id: "a", naam: "A", type: "klasse", pos: { x: 100, y: 300 } },
    { id: "b", naam: "B", type: "klasse", pos: { x: 400, y: 300 } },
  ] });
  const xen = () => inStore(page, P, "return store.getState().diagrams.d_h.nodes.map((n) => n.position.x);");
  const stappen = () => inStore(page, P, "return store.temporal.getState().pastStates.length;");
  const vlak = await page.locator(".react-flow__pane").boundingBox();
  const leeg = { x: vlak.x + vlak.width / 2, y: vlak.y + vlak.height - 120 };

  // Rechtsklik op het lege canvas: de handeling staat onder het kopje Diagram.
  const voor = await stappen();
  await page.mouse.click(leeg.x, leeg.y, { button: "right" });
  const regel = page.locator(".dc-contextmenu").getByText("Alles opschuiven");
  await expect(regel).toBeVisible();
  await regel.click();
  await expect.poll(xen).toEqual([120, 420]);
  expect(await stappen()).toBe(voor + 1);

  // De toets, zonder selectie.
  await page.mouse.click(leeg.x, leeg.y);
  await page.keyboard.press("Shift+L");
  await expect.poll(xen).toEqual([140, 440]);
  await inStore(page, P, "store.temporal.getState().undo();");
  expect(await xen()).toEqual([120, 420]);

  // Een handeling die niets verandert: de Studio zegt het.
  await page.mouse.click(leeg.x, leeg.y, { button: "right" });
  await page.locator(".dc-contextmenu").getByText("Doet niets").click();
  await expect(page.getByText("Er is niets veranderd.")).toBeVisible();
});
