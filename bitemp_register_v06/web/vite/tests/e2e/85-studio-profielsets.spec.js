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
  await expect(knop(page, "ArchiMate 3.2")).toBeVisible();
  await expect(page.getByTestId("meer-talen")).toHaveCount(0);

  const sets = await alleenStandaard(page);
  await expect(sets.locator('[data-set="gegevens"] input[type=checkbox]').first()).toBeChecked();
  await expect(sets.locator('[data-set="koppelvlakken"] input[type=checkbox]').first()).not.toBeChecked();

  await naarModelleren(page);
  await expect(knop(page, "Canoniek model")).toBeVisible();
  await expect(knop(page, "BPMN")).toBeVisible();
  await expect(knop(page, "OAS")).toHaveCount(0);
  await expect(knop(page, "ArchiMate 3.2")).toHaveCount(0);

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
  await expect(knop(page, "ArchiMate 3.2")).toBeVisible();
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
  await expect(knop(page, "ArchiMate 3.2")).toHaveCount(0);
  await zetModel(page, { profielId: "archimate05", diagramId: "d_arch", diagramNaam: "Landschap", open: false, elementen: [] });
  await expect(knop(page, "ArchiMate 3.2")).toBeVisible();
  await expect(page.locator(".studio-sidebar, .studio-project").first()).toContainText("Landschap");

  await kiesActiviteit(page, "studio-instellingen");
  const sets = page.getByTestId("profielsets");
  await sets.getByRole("button", { name: "Architectuur uitklappen" }).click();
  await expect(sets.locator('[data-taal="archimate05"]')).toContainText("in dit project in gebruik, blijft zichtbaar");
});

// ── Stap 4: de keuze bij het account op de server (api 0.38.0) ────────────────────────────────

/** Een server die voorkeuren kent: de inlogstatus geeft ze mee, PUT bewaart ze. */
async function metServer(page, { voorkeuren, rol = "editor" }) {
  const stand = { voorkeuren, gestuurd: [] };
  await openStudio(page);
  await page.route("**/api/auth/status", (r) => r.fulfill({ json: { auth_enabled: true, ingelogd: true, gebruikersnaam: "test", rol, voorkeuren: stand.voorkeuren } }));
  await page.route("**/api/auth/voorkeuren", (r) => {
    stand.voorkeuren = r.request().postDataJSON().voorkeuren;
    stand.gestuurd.push(stand.voorkeuren);
    return r.fulfill({ json: { voorkeuren: stand.voorkeuren } });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar");
  await naarModelleren(page);
  return stand;
}

test("de voorinstelling van het account geldt; een wijziging gaat naar de server en blijft na een herlaad", async ({ page }) => {
  const stand = await metServer(page, { voorkeuren: { thema: "x", profielkeuze: { sets: ["toegang"], aan: [], uit: [] } } });
  await expect(knop(page, "Cedar")).toBeVisible();
  await expect(knop(page, "Canoniek model")).toHaveCount(0);

  await kiesActiviteit(page, "studio-instellingen");
  const sets = page.getByTestId("profielsets");
  await sets.locator('[data-set="gegevens"] input[type=checkbox]').first().check();
  await expect.poll(() => stand.gestuurd.length).toBe(1);
  expect(stand.gestuurd[0]).toEqual({ thema: "x", profielkeuze: { sets: ["toegang", "gegevens"], aan: [], uit: [] } });

  // Terug naar Modelleren: het oude antwoord van de server draait de keuze niet terug.
  await naarModelleren(page);
  await expect(knop(page, "Canoniek model")).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar");
  await naarModelleren(page);
  await expect(knop(page, "Canoniek model")).toBeVisible();
  await expect(knop(page, "BPMN")).toHaveCount(0);
});

test("Gebruikers: de beheerder stelt de talen in bij aanmaken en per gebruiker", async ({ page }) => {
  await metServer(page, { voorkeuren: {}, rol: "beheerder" });
  const gebruikers = [{ id: 7, gebruikersnaam: "anna", status: "actief", rollen: [], heeft_wachtwoord: true, mag_inloggen: true, voorkeuren: { profielkeuze: { sets: ["gegevens"], aan: ["oas05"], uit: [] } } }];
  const gezet = [];
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: { gebruikersnaam: "test", rol: "beheerder", voorkeuren: {} } }));
  await page.route("**/api/gebruikers", (r) => r.fulfill({ json: gebruikers }));
  await page.route("**/api/gebruikers/uitnodigingen", (r) => r.fulfill({ json: { aan: false, mail: false, uitnodigingen: [] } }));
  await page.route("**/api/gebruikers/*/voorkeuren", (r) => {
    gezet.push({ url: new URL(r.request().url()).pathname, body: r.request().postDataJSON() });
    return r.fulfill({ json: { gebruiker_id: 7, voorkeuren: r.request().postDataJSON().voorkeuren } });
  });
  await page.locator(".studio-activitybar [title^='Gebruikers']").first().click();

  // Een nieuw account begint met Gegevens en Processen en regels.
  const nieuw = page.getByTestId("talen-nieuw");
  await expect(nieuw.locator('[data-set="gegevens"]')).toBeChecked();
  await expect(nieuw.locator('[data-set="processen"]')).toBeChecked();
  await expect(nieuw.locator('[data-set="koppelvlakken"]')).not.toBeChecked();

  // Per gebruiker: de bestaande keuze, met de losse taal die de gebruiker zelf zette.
  await page.getByRole("button", { name: "Talen…" }).click();
  const paneel = page.getByTestId("gebruiker-talen-7");
  await expect(paneel.locator('[data-set="gegevens"]')).toBeChecked();
  await expect(paneel).toContainText("1 losse taal");
  await paneel.locator('[data-set="architectuur"]').check();
  await paneel.getByRole("button", { name: "Opslaan" }).click();
  await expect(paneel).toContainText("Opgeslagen");
  expect(gezet).toEqual([{ url: "/api/gebruikers/7/voorkeuren", body: { voorkeuren: { profielkeuze: { sets: ["gegevens", "architectuur"], aan: ["oas05"], uit: [] } } } }]);
});

test("een api zonder voorkeuren: geen talen in Gebruikers en niets naar de server", async ({ page }) => {
  await openStudio(page);
  let gestuurd = 0;
  await page.route("**/api/auth/voorkeuren", (r) => { gestuurd += 1; return r.fulfill({ status: 404, json: {} }); });
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: { gebruikersnaam: "test", rol: "beheerder" } }));
  await page.route("**/api/gebruikers", (r) => r.fulfill({ json: [{ id: 7, gebruikersnaam: "anna", status: "actief", rollen: [], heeft_wachtwoord: true, mag_inloggen: true }] }));
  await page.route("**/api/gebruikers/uitnodigingen", (r) => r.fulfill({ json: { aan: false, mail: false, uitnodigingen: [] } }));
  await alleenStandaard(page);
  await page.locator(".studio-activitybar [title^='Gebruikers']").first().click();
  await expect(page.getByText("anna", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Talen…" })).toHaveCount(0);
  await expect(page.getByTestId("talen-nieuw")).toHaveCount(0);
  expect(gestuurd).toBe(0);
});
