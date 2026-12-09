// Studio — projectboom: rechtsklik op een map, "Alles openen" en "Alles sluiten" (Mark, 09-12).
// De map met al zijn submappen gaat in één keer open of dicht; een map ernaast blijft zoals hij was.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inModelleren } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const kop = (page, id) => page.locator(`[data-boomsleutel="map:${id}"]`).first();
const open = (page) => inModelleren(page, "return ms.getState().mapOpen");

test("Alles openen en Alles sluiten werken op de map en al zijn submappen", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "diagram05", diagramId: "dleeg", diagramNaam: "Leeg", elementen: [] });
  // a > b > c > d (d ligt dieper dan de standaard open houdt), en e ernaast.
  const ids = await inModelleren(page, `
    const s = ms.getState();
    const a = s.nieuweMap("Map A");
    const b = s.nieuweMap("Map B", a);
    const c = s.nieuweMap("Map C", b);
    const d = s.nieuweMap("Map D", c);
    const e = s.nieuweMap("Map E");
    return { a, b, c, d, e };
  `);
  await expect(kop(page, ids.a)).toBeVisible();
  await expect(kop(page, ids.d)).toHaveCount(0);

  await kop(page, ids.a).click({ button: "right" });
  await page.getByText("Alles openen", { exact: true }).click();
  await expect(kop(page, ids.d)).toBeVisible();
  let stand = await open(page);
  expect([ids.a, ids.b, ids.c, ids.d].map((id) => stand[id])).toEqual([true, true, true, true]);
  expect(stand[ids.e]).toBeUndefined();

  await kop(page, ids.a).click({ button: "right" });
  await page.getByText("Alles sluiten", { exact: true }).click();
  await expect(kop(page, ids.b)).toHaveCount(0);
  await expect(kop(page, ids.a)).toBeVisible();
  stand = await open(page);
  expect([ids.a, ids.b, ids.c, ids.d].map((id) => stand[id])).toEqual([false, false, false, false]);
  expect(stand[ids.e]).toBeUndefined();

  // Na het sluiten opent het driehoekje alleen de map zelf: de submappen blijven dicht.
  await kop(page, ids.a).locator(".studio-project__caret").click();
  await expect(kop(page, ids.b)).toBeVisible();
  await expect(kop(page, ids.c)).toHaveCount(0);
});
