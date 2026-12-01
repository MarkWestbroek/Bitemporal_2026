// Studio — beheer op de centrale (plan 2026-11-30 "Centrale server — openen en branchen vanaf elke
// instantie", stap 6): het blok Instanties in Gebruikers, en in het toegangspaneel van een project
// een gebruiker van een andere instantie (`naam@pf`) of een hele instantie (`*@pf`). De server
// geeft de instanties met GET /api/centraal/instanties (gebruikers/centraal.go). API gemockt.
import { test, expect } from "@playwright/test";
import { openStudio } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const INSTANTIES = { instanties: [{ naam: "pf", plafond: "ontwerper" }], eigen_url: "https://centrale.voorbeeld.test", min_studio: "0.50.0" };
const PROJECT = { id: "waterstede-01", naam: "Waterstede", eigenaar: "mark", versie: 7, recht: "beheren", bijgewerkt: "2026-11-30T09:00:00Z", grootte: 2048 };

async function openToegang(page, { instanties }) {
  const stand = { opgeslagen: null };
  await openStudio(page);
  await page.route("**/api/centraal/instanties", (r) => (instanties ? r.fulfill({ json: instanties }) : r.fulfill({ json: { instanties: [], eigen_url: "", min_studio: "" } })));
  await page.route("**/api/studio/projecten", (r) => r.fulfill({ json: [PROJECT] }));
  await page.route(`**/api/studio/projecten/${PROJECT.id}/toegang`, (r) => {
    if (r.request().method() === "PUT") {
      stand.opgeslagen = r.request().postDataJSON();
      return r.fulfill({ status: 204, body: "" });
    }
    return r.fulfill({ json: { project_id: PROJECT.id, eigenaar: "mark", toegang: [{ subject: "*", recht: "lezen" }] } });
  });
  await page.route("**/api/gebruikers", (r) => r.fulfill({ json: [{ id: 1, gebruikersnaam: "anna" }, { id: 2, gebruikersnaam: "mark" }] }));
  await page.evaluate(async () => {
    const { useProjectServerStore } = await import(location.origin + "/viz/react/src/studio/activities/ProjectServerDialoog.jsx");
    useProjectServerStore.getState().openen({ onKies: () => {} });
  });
  await page.locator(`tr[data-project-id="${PROJECT.id}"]`).locator("button", { hasText: "Toegang" }).click();
  const paneel = page.getByTestId("project-toegang");
  await expect(paneel).toContainText("Iedereen die is ingelogd");
  return { stand, paneel };
}

test("op een centrale: naam@pf geeft geen waarschuwing; + iedereen van pf voegt *@pf toe", async ({ page }) => {
  const { stand, paneel } = await openToegang(page, { instanties: INSTANTIES });
  await expect(paneel.getByTestId("toegang-instanties-uitleg")).toContainText("naam@pf");

  await paneel.locator("button", { hasText: "+ gebruiker" }).click();
  const invoer = paneel.locator('input[aria-label="Gebruikersnaam"]');
  await invoer.fill("mark@pf");
  await expect(paneel).not.toContainText("niet bij een bestaande gebruiker");
  await expect(paneel.getByTestId("toegang-onbekende-instantie")).toHaveCount(0);

  // Een instantie die deze centrale niet kent, wordt wel gemeld.
  await invoer.fill("mark@elders");
  await expect(paneel.getByTestId("toegang-onbekende-instantie")).toContainText("gekoppeld: pf");
  await invoer.fill("mark@pf");
  await expect(paneel.getByTestId("toegang-onbekende-instantie")).toHaveCount(0);

  // De hele instantie: een knop, want een losse * wordt meteen "iedereen".
  await paneel.locator("button", { hasText: "+ iedereen van pf" }).click();
  await expect(paneel.locator('[data-subject="*@pf"]')).toContainText("Iedereen van pf");
  await expect(paneel.locator("button", { hasText: "+ iedereen van pf" })).toHaveCount(0);

  await paneel.locator("button", { hasText: "Opslaan" }).click();
  await expect(paneel).toContainText("Opgeslagen");
  expect(stand.opgeslagen).toEqual({ toegang: [{ subject: "*", recht: "lezen" }, { subject: "mark@pf", recht: "schrijven" }, { subject: "*@pf", recht: "lezen" }] });
});

test("geen centrale: geen knop voor een instantie en geen uitleg", async ({ page }) => {
  const { paneel } = await openToegang(page, { instanties: null });
  await expect(paneel.locator("button", { hasText: "+ gebruiker" })).toBeVisible();
  await expect(paneel.locator("button", { hasText: /iedereen van/ })).toHaveCount(0);
  await expect(paneel.getByTestId("toegang-instanties-uitleg")).toHaveCount(0);
});

test("Gebruikers op een centrale: het blok Instanties met plafond en laagste Studio-versie", async ({ page }) => {
  await openStudio(page);
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: { gebruikersnaam: "test", rol: "beheerder" } }));
  await page.route("**/api/gebruikers", (r) => r.fulfill({ json: [{ id: 1, gebruikersnaam: "anna", status: "actief", rollen: [], heeft_wachtwoord: true, mag_inloggen: true }] }));
  await page.route("**/api/gebruikers/uitnodigingen", (r) => r.fulfill({ json: { aan: false, mail: false, uitnodigingen: [] } }));
  await page.route("**/api/centraal/instanties", (r) => r.fulfill({ json: INSTANTIES }));
  await page.locator(".studio-activitybar [title^='Gebruikers']").first().click();
  const blok = page.getByTestId("instanties-blok");
  await expect(blok).toContainText("deze server is een centrale");
  await expect(blok.locator('tr[data-instantie="pf"]')).toContainText("ontwerper");
  await expect(blok.locator('tr[data-instantie="pf"]')).toContainText("naam@pf");
  await expect(blok).toContainText("ouder dan 0.50.0");
  // Een centrale is zelf geen instantie: geen vinkje "naar de centrale".
  await expect(page.getByTestId("centraal-1")).toHaveCount(0);
});

test("Gebruikers op een gewone server: geen blok Instanties", async ({ page }) => {
  await openStudio(page);
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: { gebruikersnaam: "test", rol: "beheerder" } }));
  await page.route("**/api/gebruikers", (r) => r.fulfill({ json: [{ id: 1, gebruikersnaam: "anna", status: "actief", rollen: [], heeft_wachtwoord: true, mag_inloggen: true }] }));
  await page.route("**/api/gebruikers/uitnodigingen", (r) => r.fulfill({ json: { aan: false, mail: false, uitnodigingen: [] } }));
  await page.locator(".studio-activitybar [title^='Gebruikers']").first().click();
  await expect(page.getByText("anna", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("instanties-blok")).toHaveCount(0);
});
