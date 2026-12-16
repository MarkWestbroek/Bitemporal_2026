// Studio — projectboom: rechtsklik op de kop "Mappen" (Mark 17-12). Daar stond het menu van de
// browser; nu een eigen menu met wat voor het hele project zin heeft: nieuwe map, alles openen en
// sluiten, en de assistent over het hele project.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inModelleren } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const kop = (page, id) => page.locator(`[data-boomsleutel="map:${id}"]`).first();
const mappenKop = (page) => page.getByTestId("boom-kop-mappen");

test("rechtsklik op Mappen: alles openen en sluiten over alle mappen, en een nieuwe map", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "diagram05", diagramId: "dleeg", diagramNaam: "Leeg", elementen: [] });
  const ids = await inModelleren(page, `
    const s = ms.getState();
    const a = s.nieuweMap("Map A");
    const b = s.nieuweMap("Map B", a);
    const c = s.nieuweMap("Map C", b);
    const d = s.nieuweMap("Map D", c);
    const e = s.nieuweMap("Map E");
    const f = s.nieuweMap("Map F", e);
    const g = s.nieuweMap("Map G", f);
    return { a, b, c, d, e, f, g };
  `);
  await expect(kop(page, ids.d)).toHaveCount(0);

  await mappenKop(page).click({ button: "right" });
  await page.getByText("Alles openen", { exact: true }).click();
  await expect(kop(page, ids.d)).toBeVisible();
  await expect(kop(page, ids.g)).toBeVisible();

  await mappenKop(page).click({ button: "right" });
  await page.getByText("Alles sluiten", { exact: true }).click();
  await expect(kop(page, ids.b)).toHaveCount(0);
  await expect(kop(page, ids.f)).toHaveCount(0);
  await expect(kop(page, ids.a)).toBeVisible();
  await expect(kop(page, ids.e)).toBeVisible();

  // Nieuwe map: in de wortel, meteen te hernoemen.
  const voor = await inModelleren(page, "return Object.keys(ms.getState().mappen).length");
  await mappenKop(page).click({ button: "right" });
  await page.getByText("Nieuwe map", { exact: true }).click();
  await expect(page.locator(".studio-project__mapnaam-invoer")).toBeVisible();
  await page.keyboard.press("Escape");
  const na = await inModelleren(page, "return Object.values(ms.getState().mappen).filter((m) => !m.ouderId).length");
  expect(await inModelleren(page, "return Object.keys(ms.getState().mappen).length")).toBe(voor + 1);
  expect(na).toBe(3);
});

test("rechtsklik op Mappen: de assistent over het hele project", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "diagram05", diagramId: "dleeg", diagramNaam: "Leeg", elementen: [] });
  await mappenKop(page).click({ button: "right" });
  await page.getByText("✨ Vraag de assistent (hele project)…", { exact: true }).click();
  await expect(page.getByText(/hele project/).first()).toBeVisible();
});
