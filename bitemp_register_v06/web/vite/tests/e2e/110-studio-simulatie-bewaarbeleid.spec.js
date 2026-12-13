// Studio — bewaarbeleid van simulaties op het project (13-12, plan "Simulaties bewaren in het
// register" stap 1a). Via Project → Bewaarbeleid van simulaties…; het staat in het werkbestand als
// `project.simulatie` en gaat met de projectsync mee (patchStructuur `zetSimulatie`).
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { openStudio, laadModelleren } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

async function kies(page) {
  await page.locator('[data-tour="menu-project"]').first().click();
  await page.getByText("Bewaarbeleid van simulaties…").first().click();
}

test("project: de laatste 5 runs bewaren, in de export; terug naar alles", async ({ page }) => {
  await openStudio(page);
  await laadModelleren(page);
  await kies(page);
  await page.locator("select").last().selectOption("laatste");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  const veld = page.locator("input[type=text]").last();
  await veld.fill("5");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  const stand = () =>
    page.evaluate(async () => {
      const m = await import(location.origin + "/viz/react/src/studio/activities/modellerenActivity.jsx");
      return m.useModellerenStore.getState().simulatie;
    });
  await expect.poll(stand).toEqual({ bewaarbeleid: "laatste", bewaarAantal: 5 });

  // In het werkbestand: project.simulatie.
  await page.locator('[data-tour="menu-project"]').first().click();
  const download = page.waitForEvent("download");
  await page.getByText("Exporteer project (structuur + modellen)…").first().click();
  const vraag = page.getByRole("button", { name: "Exporteer", exact: true });
  if (await vraag.isVisible().catch(() => false)) await vraag.click();
  const data = JSON.parse(fs.readFileSync(await (await download).path(), "utf8"));
  expect(data.project.simulatie).toEqual({ bewaarbeleid: "laatste", bewaarAantal: 5 });

  await kies(page);
  await page.locator("select").last().selectOption("alles");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect.poll(stand).toBeNull();
});
