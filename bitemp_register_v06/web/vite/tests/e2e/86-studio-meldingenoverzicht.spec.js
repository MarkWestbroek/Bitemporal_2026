// Studio — het meldingen-overzicht voor de beheerder (BACKLOG HELP-5): teller in de
// activiteitenbalk, tabel met tellers per status, filter op status en soort, zoeken, sorteren op
// de kolomkoppen, en behandelen vanuit het overzicht. Regels: src/meldingen/meldingApi.js.
// API gemockt.
import { test, expect } from "@playwright/test";
import { openStudio } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const melding = (id, extra) => ({ id, soort: "bug", titel: `Melding ${id}`, beschrijving: "", status: "nieuw", prioriteit: "", melder: "gast", behandelaar: "", gemeld_op: `2026-10-${String(10 + id).padStart(2, "0")}T10:00:00Z`, context: {}, bijlagen: [], reacties: [], ...extra });

/** Een server met vier meldingen; `statussen` zoals een api die "klaar om op te pakken" kent. */
async function metMeldingen(page, { beheerder = true, statussen } = {}) {
  const stand = {
    lijst: [
      melding(1, { titel: "Knop doet niets", prioriteit: "laag" }),
      melding(2, { titel: "Donker thema voor het palet", soort: "wens", status: "in_behandeling", prioriteit: "hoog", melder: "anna", behandelaar: "mark" }),
      melding(3, { titel: "Export faalt", status: "opgelost", prioriteit: "hoog" }),
      melding(4, { titel: "Boom toont dubbele map", melder: "piet" }),
    ],
    behandelingen: [],
  };
  await openStudio(page);
  await page.route("**/api/meldingen**", async (r) => {
    const req = r.request();
    if (req.method() === "PUT" && new URL(req.url()).pathname.endsWith("/behandeling")) {
      const id = Number(new URL(req.url()).pathname.split("/").at(-2));
      const w = req.postDataJSON();
      stand.behandelingen.push({ id, ...w });
      Object.assign(stand.lijst.find((m) => m.id === id), w);
      return r.fulfill({ status: 204, body: "" });
    }
    return r.fulfill({ json: { meldingen: stand.lijst, beheerder, ...(statussen ? { statussen } : {}) } });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar");
  return stand;
}
const titels = (page) => page.locator('[data-testid="meldingen-tabel"] tbody tr.mld-tabel__rij .mld-tabel__titel').allInnerTexts();

test("beheerder: teller in de activiteitenbalk opent het overzicht; filteren, zoeken en sorteren", async ({ page }) => {
  await metMeldingen(page);
  // Drie open (1, 2 en 4); de opgeloste telt niet.
  await expect(page.getByTestId("meldingen-teller")).toHaveText("3");
  await page.getByTestId("meldingen-knop").click();
  const overzicht = page.getByTestId("mijn-meldingen");
  await expect(overzicht).toContainText("Alle meldingen");
  // Standaard: openstaand, nieuwste eerst.
  await expect.poll(() => titels(page)).toEqual(["Boom toont dubbele map", "Donker thema voor het palet", "Knop doet niets"]);
  await expect(page.getByTestId("meldingen-tellers")).toContainText("nieuw 2");

  // Filter op status via een teller, en op soort.
  await page.getByTestId("meldingen-tellers").getByRole("button", { name: /opgelost/ }).click();
  await expect.poll(() => titels(page)).toEqual(["Export faalt"]);
  await overzicht.getByLabel("Welke meldingen").selectOption("alle");
  await overzicht.getByLabel("Welke soort").selectOption("wens");
  await expect.poll(() => titels(page)).toEqual(["Donker thema voor het palet"]);
  await overzicht.getByLabel("Welke soort").selectOption("");

  // Zoeken op melder.
  await overzicht.getByLabel("Zoeken in meldingen").fill("piet");
  await expect.poll(() => titels(page)).toEqual(["Boom toont dubbele map"]);
  await overzicht.getByLabel("Zoeken in meldingen").fill("");

  // Sorteren op een kolomkop: prioriteit (hoog eerst; bij gelijk de nieuwste eerst), tweede klik keert om.
  await overzicht.getByRole("button", { name: "Prioriteit" }).click();
  await expect.poll(() => titels(page)).toEqual(["Export faalt", "Donker thema voor het palet", "Knop doet niets", "Boom toont dubbele map"]);
  await overzicht.getByRole("button", { name: /Prioriteit/ }).click();
  await expect.poll(() => titels(page)).toEqual(["Boom toont dubbele map", "Knop doet niets", "Export faalt", "Donker thema voor het palet"]);
});

test("beheerder: behandelen vanuit het overzicht; de teller telt opnieuw", async ({ page }) => {
  const stand = await metMeldingen(page);
  await page.getByTestId("meldingen-knop").click();
  await page.locator('tr[data-melding="4"]').click();
  const behandeling = page.getByTestId("behandeling");
  // Zonder opgave van de server staat "klaar om op te pakken" er niet bij.
  await expect(behandeling.locator("select").first().locator("option")).toHaveText(["nieuw", "in behandeling", "opgelost", "afgewezen", "dubbel"]);
  await behandeling.locator("select").first().selectOption("opgelost");
  await behandeling.getByRole("button", { name: "Opslaan" }).click();
  await expect.poll(() => stand.behandelingen.length).toBe(1);
  expect(stand.behandelingen[0]).toMatchObject({ id: 4, status: "opgelost" });
  await expect(page.getByTestId("meldingen-teller")).toHaveText("2");
});

test("een server die 'klaar om op te pakken' kent: de status is te kiezen en te filteren", async ({ page }) => {
  const stand = await metMeldingen(page, { statussen: ["nieuw", "klaar", "in_behandeling", "opgelost", "afgewezen", "dubbel"] });
  await page.getByTestId("meldingen-knop").click();
  await page.locator('tr[data-melding="1"]').click();
  const behandeling = page.getByTestId("behandeling");
  await behandeling.locator("select").first().selectOption("klaar");
  await behandeling.getByRole("button", { name: "Opslaan" }).click();
  await expect.poll(() => stand.behandelingen.length).toBe(1);
  expect(stand.behandelingen[0]).toMatchObject({ id: 1, status: "klaar" });
  await expect(page.getByTestId("meldingen-tellers")).toContainText("klaar om op te pakken 1");
  // Nog steeds open: de teller in de balk blijft drie.
  await expect(page.getByTestId("meldingen-teller")).toHaveText("3");
});

test("geen beheerder: geen knop in de activiteitenbalk, wel de eigen lijst onder Help", async ({ page }) => {
  await metMeldingen(page, { beheerder: false });
  await expect(page.locator(".studio-activitybar")).toBeVisible();
  await expect(page.getByTestId("meldingen-knop")).toHaveCount(0);
  await page.locator('[data-tour="menu-help"]').click();
  await page.getByText(/Mijn meldingen/).first().click();
  const lijst = page.getByTestId("mijn-meldingen");
  await expect(lijst).toContainText("Mijn meldingen");
  await expect(lijst.getByTestId("meldingen-tabel")).toHaveCount(0);
  await expect(lijst.locator(".mld-rij")).toHaveCount(3);
});
