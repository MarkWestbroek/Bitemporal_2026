// Studio — ArchiMate 4 (03-12): een generiek Proces dat een Business service (specialisatie van
// Service, met stereotype) realiseert; multipliciteit bij de uiteinden; een Business actor bedient.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

test("generiek proces realiseert een Business service; multipliciteit op de lijn", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, {
    profielId: "archimate4",
    diagramId: "am4-dienst",
    diagramNaam: "Dienst",
    elementen: [
      { id: "p", type: "proces", naam: "Aanvraag behandelen", pos: { x: 80, y: 560 } },
      { id: "s", type: "business-service", naam: "Vergunning verlenen", pos: { x: 480, y: 560 } },
      { id: "a", type: "business-actor", naam: "Gemeente", pos: { x: 80, y: 700 } },
      { id: "r1", type: "realisatie", naam: "", source: "p", target: "s", data: { multipliciteitBron: "1..*", multipliciteitDoel: "1" }, pos: { x: 0, y: 0 } },
      { id: "r2", type: "toewijzing", naam: "", source: "a", target: "p", pos: { x: 0, y: 0 } },
    ],
  });
  const dienst = page.locator('.react-flow__node[data-id="s"]');
  await expect(dienst).toBeVisible({ timeout: 20_000 });
  await expect(dienst).toContainText("«Business service»");
  await expect(dienst).toContainText("Vergunning verlenen");
  await expect(page.locator('.react-flow__node[data-id="p"]')).not.toContainText("«");
  const labels = page.locator('.react-flow__edgelabel-renderer [data-edge-id]');
  await expect(labels.filter({ hasText: "1..*" })).toHaveCount(1);
});
