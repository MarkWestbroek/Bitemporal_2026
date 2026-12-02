// Studio — profielsets (plan 2026-12-02 "Profielsets — een voorinstelling van talen per
// gebruiker", stap 1 en 2): de gebruiker kiest welke talen de Studio aanbiedt. Uitzetten verbergt
// alleen; een taal met inhoud in het project blijft zichtbaar. Regels: src/studio/profielsets.js.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, kiesActiviteit } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const knop = (page, label) => page.locator(`.studio-modelleren__leeg-knop:text-is("${label}")`);
const naarModelleren = (page) => page.locator(".studio-activitybar [title^='Modelleren']").first().click();

async function alleenStandaard(page) {
  await kiesActiviteit(page, "studio-instellingen");
  const sets = page.getByTestId("profielsets");
  await sets.getByTestId("talen-alles").uncheck();
  return sets;
}

test("zonder keuze alle talen; met de standaardkeuze Gegevens en Processen, en de weg naar meer", async ({ page }) => {
  await openStudio(page);
  await expect(knop(page, "OAS")).toBeVisible();
  await expect(knop(page, "ArchiMate")).toBeVisible();
  await expect(page.getByTestId("meer-talen")).toHaveCount(0);

  const sets = await alleenStandaard(page);
  await expect(sets.locator('[data-set="gegevens"] input[type=checkbox]').first()).toBeChecked();
  await expect(sets.locator('[data-set="koppelvlakken"] input[type=checkbox]').first()).not.toBeChecked();

  await naarModelleren(page);
  await expect(knop(page, "Canoniek model")).toBeVisible();
  await expect(knop(page, "BPMN")).toBeVisible();
  await expect(knop(page, "OAS")).toHaveCount(0);
  await expect(knop(page, "ArchiMate")).toHaveCount(0);

  // De weg terug naar het scherm.
  await page.getByTestId("meer-talen").getByRole("button", { name: "Meer talen…" }).click();
  await expect(page.getByTestId("profielsets")).toBeVisible();
});

test("een set en een losse taal aanzetten; de keuze blijft na een herlaad", async ({ page }) => {
  await openStudio(page);
  const sets = await alleenStandaard(page);
  await sets.locator('[data-set="koppelvlakken"] input[type=checkbox]').first().check();
  await expect(sets.locator('[data-set="koppelvlakken"]')).toContainText("5 van 5 aan");
  // Eén taal uit de set weer uit: een uitzondering.
  await sets.getByRole("button", { name: "Koppelvlakken uitklappen" }).click();
  await sets.locator('[data-taal="wsdl05"] input').uncheck();
  await expect(sets.locator('[data-set="koppelvlakken"]')).toContainText("4 van 5 aan");
  // Eén taal uit een set die uit staat, aan.
  await sets.getByRole("button", { name: "Architectuur uitklappen" }).click();
  await sets.locator('[data-taal="archimate05"] input').check();

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar");
  await naarModelleren(page);
  await expect(knop(page, "OAS")).toBeVisible();
  await expect(knop(page, "ArchiMate")).toBeVisible();
  await expect(knop(page, "WSDL")).toHaveCount(0);
  await expect(knop(page, "Requirements")).toHaveCount(0);

  // Toon alle talen zet alles terug.
  await kiesActiviteit(page, "studio-instellingen");
  await page.getByTestId("talen-alles").check();
  await naarModelleren(page);
  await expect(knop(page, "WSDL")).toBeVisible();
  await expect(page.getByTestId("meer-talen")).toHaveCount(0);
});

test("een taal die uit staat maar inhoud heeft in het project, blijft zichtbaar", async ({ page }) => {
  await openStudio(page);
  await alleenStandaard(page);
  await naarModelleren(page);
  await expect(knop(page, "ArchiMate")).toHaveCount(0);
  await zetModel(page, { profielId: "archimate05", diagramId: "d_arch", diagramNaam: "Landschap", open: false, elementen: [] });
  await expect(knop(page, "ArchiMate")).toBeVisible();
  await expect(page.locator(".studio-sidebar, .studio-project").first()).toContainText("Landschap");

  await kiesActiviteit(page, "studio-instellingen");
  const sets = page.getByTestId("profielsets");
  await sets.getByRole("button", { name: "Architectuur uitklappen" }).click();
  await expect(sets.locator('[data-taal="archimate05"]')).toContainText("in dit project in gebruik, blijft zichtbaar");
});
