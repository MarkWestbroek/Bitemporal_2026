// Studio — twee M3-eigenschappen uit de proef met het profiel Schakeling (09-12):
//  - DiagramType.raster: de rastermaat van "Op raster" en van het puntenraster (standaard 16);
//  - ElementType.knopLabel: de knoptekst van een connectortype op de taakbalk "Verbinding".
// De test zet ze tijdelijk op puur-uml (dat ze zelf niet heeft): zo toetst hij de motor los van
// het profiel dat ze gebruikt.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, laadModule } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const PUUR_UML = "/viz/react/src/diagramprofielen/puur-uml/index.js";
const STUDIO_STORE = "/viz/react/src/studio/useStudioStore.js";

test("raster en knoplabel komen van het profiel", async ({ page }) => {
  await openStudio(page);
  await laadModule(page, PUUR_UML);
  await page.evaluate((pad) => {
    const dt = window.__e2eModules[pad].puurUmlDiagramType;
    dt.raster = 10;
    dt.elementTypes.find((t) => t.id === "generalisatie").knopLabel = "Erft van";
  }, PUUR_UML);
  await zetModel(page, { profielId: "puurUml05", diagramId: "d_r", diagramNaam: "Raster", elementen: [] });

  // De knop draagt het eigen label in plaats van korte naam plus label.
  const knop = page.getByRole("button", { name: "Erft van", exact: true });
  await expect(knop).toBeVisible();

  // Het puntenraster op de achtergrond volgt de maat van het profiel (zoom 1 op een leeg diagram).
  await expect(page.locator(".react-flow__background pattern").first()).toHaveAttribute("width", "10");

  // Op raster aan: een nieuw element valt op een veelvoud van 10.
  await laadModule(page, STUDIO_STORE);
  await page.evaluate((pad) => window.__e2eModules[pad].default.getState().zetVoorkeur("opRaster", true), STUDIO_STORE);
  await page.getByRole("button", { name: "+ Klasse", exact: true }).first().click();
  await expect(page.locator(".react-flow__node")).toHaveCount(1);
  const pos = await inStore(page, "puurUml05", "return store.getState().diagrams.d_r.nodes[0].position;");
  expect(pos.x % 10).toBe(0);
  expect(pos.y % 10).toBe(0);
});
