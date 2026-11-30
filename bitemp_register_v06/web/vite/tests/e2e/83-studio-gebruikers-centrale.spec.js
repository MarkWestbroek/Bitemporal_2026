// Studio — het vinkje "naar de centrale" in Gebruikers (plan 2026-11-30 "Centrale server — openen
// en branchen vanaf elke instantie", stap 6, het lokale deel). De beheerder van een instantie geeft
// per gebruiker de permissie; de server (gebruikers/centraal.go) geeft daarna een bewijs af.
// API gemockt.
import { test, expect } from "@playwright/test";
import { openStudio } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const gebruiker = (id, naam, extra = {}) => ({
  id, gebruikersnaam: naam, status: "actief", rollen: [{ rol: "modelleur", rel_id: id * 10 }], heeft_wachtwoord: true, mag_inloggen: true, mag_centraal: false, ...extra,
});

async function openGebruikers(page, { gekoppeld }) {
  const stand = { lijst: [gebruiker(1, "anna"), gebruiker(2, "bob", { mag_centraal: true }), gebruiker(3, "eva@voorbeeld.nl")], puts: [] };
  await openStudio(page);
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: { gebruikersnaam: "test", rol: "beheerder" } }));
  await page.route("**/api/gebruikers", (r) => r.fulfill({ json: stand.lijst }));
  await page.route("**/api/gebruikers/uitnodigingen", (r) => r.fulfill({ json: { aan: false, mail: false, uitnodigingen: [] } }));
  await page.route("**/api/centraal/toegang", (r) =>
    r.fulfill({ json: gekoppeld ? { gekoppeld: true, toegestaan: false, instantie: "pf", centrale: "https://centrale.voorbeeld.test", reden: "geen_permissie" } : { gekoppeld: false, toegestaan: false, reden: "geen_centrale" } })
  );
  await page.route("**/api/gebruikers/*/centraal", (r) => {
    const id = Number(new URL(r.request().url()).pathname.split("/").at(-2));
    const body = r.request().postDataJSON();
    stand.puts.push({ id, methode: r.request().method(), body });
    stand.lijst = stand.lijst.map((g) => (g.id === id ? { ...g, mag_centraal: !!body.toegestaan } : g));
    return r.fulfill({ json: { gebruiker_id: id, mag_centraal: !!body.toegestaan } });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar", { timeout: 60_000 });
  await page.locator(".studio-activitybar [title^='Gebruikers']").first().click();
  await expect(page.getByText("anna", { exact: true }).first()).toBeVisible();
  return stand;
}

test("gekoppeld aan een centrale: de beheerder geeft en ontneemt de permissie met een vinkje", async ({ page }) => {
  const stand = await openGebruikers(page, { gekoppeld: true });
  await expect(page.getByTestId("centrale-uitleg-gebruikers")).toContainText("naam@pf");
  const anna = page.getByTestId("centraal-1");
  const bob = page.getByTestId("centraal-2");
  await expect(anna).not.toBeChecked();
  await expect(bob).toBeChecked();

  await anna.click(); // het vinkje slaat om zodra de server heeft geantwoord
  await expect.poll(() => stand.puts.length).toBe(1);
  expect(stand.puts[0]).toEqual({ id: 1, methode: "PUT", body: { toegestaan: true } });
  await expect(page.getByTestId("centraal-1")).toBeChecked(); // na het herladen van de lijst

  await bob.click();
  await expect.poll(() => stand.puts.length).toBe(2);
  expect(stand.puts[1]).toEqual({ id: 2, methode: "PUT", body: { toegestaan: false } });
  await expect(page.getByTestId("centraal-2")).not.toBeChecked();

  // Een gebruikersnaam met een @ kan op de centrale niet bestaan: het vinkje is uit en geblokkeerd.
  await expect(page.getByTestId("centraal-3")).toBeDisabled();
});

test("niet gekoppeld: geen vinkje en geen uitleg over de centrale", async ({ page }) => {
  await openGebruikers(page, { gekoppeld: false });
  await expect(page.getByTestId("centrale-uitleg-gebruikers")).toHaveCount(0);
  await expect(page.getByTestId("centraal-1")).toHaveCount(0);
});
