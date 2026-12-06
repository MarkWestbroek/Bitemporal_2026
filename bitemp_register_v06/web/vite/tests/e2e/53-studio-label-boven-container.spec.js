// Studio — lijnlabels liggen boven containers (Mark 06-12, via CG-DV): in "Open Gegevenslaag" lagen
// de associatie- en rolnamen onder de packages. React Flow tilt een lijn tussen twee leden boven het
// package uit, maar de labellaag niet; nu krijgt elk label een z-index boven zijn uiteinden.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

test("het label van een relatie tussen twee leden ligt boven het package", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "diagram05", diagramId: "d_pkg", diagramNaam: "Package", elementen: [
    { id: "PK", naam: "Gegevens", type: "package", pos: { x: 200, y: 150 }, size: { width: 700, height: 500 } },
    { id: "A", naam: "Zaak", type: "entiteit", pos: { x: 260, y: 230 } },
    { id: "B", naam: "Document", type: "entiteit", pos: { x: 640, y: 450 } },
    { id: "b1", type: "bevat", source: "PK", target: "A" },
    { id: "b2", type: "bevat", source: "PK", target: "B" },
    { id: "r", naam: "heeftDocument", type: "relatie", source: "A", target: "B" },
  ] });
  const label = page.locator('.react-flow__edgelabel-renderer [data-edge-id="conn:r"]').filter({ hasText: "heeftDocument" }).first();
  await expect(label).toBeVisible();
  // Bovenop: het element in het midden van het label is (een deel van) het label zelf.
  await expect.poll(() =>
    label.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const boven = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!boven && el.contains(boven);
    })
  ).toBe(true);
});
