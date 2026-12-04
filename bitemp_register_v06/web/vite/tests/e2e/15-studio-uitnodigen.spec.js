// Studio — uitnodigen en toegang per project (plan 2026-10-12 Gebruikers uitnodigen §5,
// "alles dicht tenzij"). API gemockt: acceptatiepagina, uitnodigformulier in Gebruikers en
// het paneel "Toegang…" in Van server ophalen. De serverkant zelf testen de Go-tests
// (handlers/studio_project_toegang_test.go, gebruikers/uitnodiging_test.go).
import { test, expect } from "@playwright/test";
import { openStudio } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const TOKEN = "Abcdefghijklmnopqrstuvwxyz0123456789_-XYZ";
const PROJECTEN = [
  { id: "probeer-0001", naam: "Probeer", eigenaar: "mark", versie: 3, recht: "beheren", bijgewerkt: "2026-10-14T09:00:00Z", grootte: 2048 },
  { id: "productie-01", naam: "Productie", eigenaar: "hugo", versie: 40, recht: "lezen", bijgewerkt: "2026-10-14T08:00:00Z", grootte: 4096 },
];

test("uitnodiging accepteren: gebruikersnaam voorgesteld, wachtwoordcontrole, juiste POST", async ({ page }) => {
  let verzonden = null;
  await page.route("**/api/**", (r) => r.fulfill({ status: 404, json: { error: "mock" } }));
  await page.route(`**/api/uitnodiging/${TOKEN}`, (r) => r.fulfill({ json: {
    email: "anna.de-vries@voorbeeld.nl", rol: "modelleur", verloopt: "2026-10-21T12:00:00Z", uitgenodigd_door: "mark",
    projecten: [{ id: "probeer-0001", naam: "Probeer", recht: "schrijven" }], min_wachtwoord: 10,
  } }));
  await page.route(`**/api/uitnodiging/${TOKEN}/accepteer`, (r) => {
    verzonden = r.request().postDataJSON();
    r.fulfill({ status: 201, json: { gebruikersnaam: verzonden.gebruikersnaam, rol: "modelleur", ingelogd: true } });
  });
  await page.goto(`/viz/react/studio/#uitnodiging=${TOKEN}`, { waitUntil: "domcontentloaded" });
  const kaart = page.getByTestId("uitnodiging");
  await expect(kaart).toContainText("mark");
  await expect(kaart).toContainText("modelleur");
  await expect(kaart).toContainText("Probeer");
  await expect(page.locator("#uitn-naam")).toHaveValue("anna.de-vries");
  const knop = kaart.locator("button[type=submit]");
  await page.locator("#uitn-ww").fill("kort");
  await expect(knop).toBeDisabled();
  await page.locator("#uitn-ww").fill("een-lang-wachtwoord");
  await page.locator("#uitn-herhaal").fill("iets-anders-dan-dat");
  await expect(kaart).toContainText("niet gelijk");
  await expect(knop).toBeDisabled();
  await page.locator("#uitn-naam").fill("anna");
  await page.locator("#uitn-herhaal").fill("een-lang-wachtwoord");
  await expect(knop).toBeEnabled();
  await Promise.all([page.waitForURL((u) => !u.hash.includes("uitnodiging")), knop.click()]);
  expect(verzonden).toEqual({ gebruikersnaam: "anna", wachtwoord: "een-lang-wachtwoord" });
});

test("uitnodiging met vastgelegde gebruikersnaam: naam staat vast, niet uit het e-mailadres", async ({ page }) => {
  await page.route("**/api/**", (r) => r.fulfill({ status: 404, json: { error: "mock" } }));
  await page.route(`**/api/uitnodiging/${TOKEN}`, (r) => r.fulfill({ json: {
    email: "westbroek.mark@voorbeeld.nl", rol: "bouwer", verloopt: "2026-12-06T12:00:00Z", uitgenodigd_door: "mark",
    projecten: [], min_wachtwoord: 10, vaste_gebruikersnaam: "omnium-koppelaar",
  } }));
  await page.goto(`/viz/react/studio/#uitnodiging=${TOKEN}`, { waitUntil: "domcontentloaded" });
  const naam = page.locator("#uitn-naam");
  await expect(naam).toHaveValue("omnium-koppelaar");
  await expect(naam).toHaveAttribute("readonly", "");
  await expect(page.getByTestId("uitnodiging")).toContainText("Door de beheerder vastgelegd");
});

test("ongeldige uitnodiging: duidelijke melding, geen formulier", async ({ page }) => {
  await page.route("**/api/**", (r) => r.fulfill({ status: 410, json: { error: "Deze uitnodiging is ongeldig, verlopen, ingetrokken of al gebruikt." } }));
  await page.goto(`/viz/react/studio/#uitnodiging=${TOKEN}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("uitnodiging")).toContainText("verlopen");
  await expect(page.locator("#uitn-naam")).toHaveCount(0);
});

test("Gebruikers → uitnodigen met rol en alleen het probeerproject", async ({ page }) => {
  let verzonden = null;
  await openStudio(page);
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: { gebruikersnaam: "mark", rol: "admin" } }));
  await page.route("**/api/gebruikers", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/studio/projecten", (r) => r.fulfill({ json: PROJECTEN }));
  await page.route("**/api/gebruikers/uitnodigingen", (r) => {
    if (r.request().method() === "POST") {
      verzonden = r.request().postDataJSON();
      return r.fulfill({ status: 201, json: { link: `http://localhost/viz/react/studio.html#uitnodiging=${TOKEN}`, gemaild: false, mailfout: "" } });
    }
    return r.fulfill({ json: { aan: true, mail: false, rollen: ["lezer", "modelleur", "ontwerper", "bouwer", "beheerder"], uitnodigingen: [] } });
  });
  await page.evaluate(async () => {
    const st = await import(location.origin + "/viz/react/src/studio/useStudioStore.js");
    st.default.getState().setActief("gebruikers");
  });
  const sectie = page.getByTestId("uitnodigen");
  await expect(sectie).toContainText("geen mailserver");
  await sectie.locator("input[type=email]").fill("anna@voorbeeld.nl");
  await expect(sectie.locator("select").first()).toHaveValue("modelleur");
  await sectie.locator('[data-project-id="probeer-0001"] select').selectOption("schrijven");
  // Gebruikersnaam vastleggen (29-11), bv. voor een technisch account.
  await sectie.getByLabel("Gebruikersnaam (optioneel)").fill(" anna-k ");
  await sectie.locator("button[type=submit]").click();
  await expect.poll(() => verzonden).toEqual({
    email: "anna@voorbeeld.nl", weergavenaam: "", gebruikersnaam: "anna-k", rol: "modelleur", dagen: 7,
    projecten: [{ id: "probeer-0001", recht: "schrijven" }],
  });
  await expect(page.getByTestId("uitnodiging-link")).toContainText(`#uitnodiging=${TOKEN}`);
});

test("Van server ophalen: alleen-lezen-project zonder beheer; Toegang… opslaan", async ({ page }) => {
  let opgeslagen = null;
  await openStudio(page);
  await page.route("**/api/studio/projecten", (r) => r.fulfill({ json: PROJECTEN }));
  await page.route("**/api/studio/projecten/probeer-0001/toegang", (r) => {
    if (r.request().method() === "PUT") {
      opgeslagen = r.request().postDataJSON();
      return r.fulfill({ status: 204, body: "" });
    }
    return r.fulfill({ json: { project_id: "probeer-0001", eigenaar: "mark", toegang: [{ subject: "*", recht: "lezen" }] } });
  });
  await page.route("**/api/gebruikers", (r) => r.fulfill({ json: [{ id: "g1", gebruikersnaam: "anna" }, { id: "g2", gebruikersnaam: "mark" }] }));
  await page.evaluate(async () => {
    const { useProjectServerStore } = await import(location.origin + "/viz/react/src/studio/activities/ProjectServerDialoog.jsx");
    useProjectServerStore.getState().openen({ onKies: () => {} });
  });
  const prod = page.locator('tr[data-project-id="productie-01"]');
  const probeer = page.locator('tr[data-project-id="probeer-0001"]');
  await expect(prod).toContainText("alleen lezen");
  await expect(prod.locator("button", { hasText: "Toegang" })).toHaveCount(0);
  await expect(prod.locator("button", { hasText: "Verwijder" })).toHaveCount(0);
  await probeer.locator("button", { hasText: "Toegang" }).click();
  const paneel = page.getByTestId("project-toegang");
  await expect(paneel).toContainText("Iedereen die is ingelogd");
  await expect(paneel).toContainText("mark");
  await paneel.locator("button", { hasText: "+ gebruiker" }).click();
  // De bestaande gebruikers als keuzelijst; een onbekende naam geeft een waarschuwing.
  await expect(paneel.locator("datalist option")).toHaveCount(2);
  await paneel.locator('input[aria-label="Gebruikersnaam"]').fill("annna");
  await expect(paneel).toContainText("niet bij een bestaande gebruiker");
  await paneel.locator('input[aria-label="Gebruikersnaam"]').fill(" anna ");
  await expect(paneel).not.toContainText("niet bij een bestaande gebruiker");
  await paneel.locator("button", { hasText: "Opslaan" }).click();
  await expect(paneel).toContainText("Opgeslagen");
  expect(opgeslagen).toEqual({ toegang: [{ subject: "*", recht: "lezen" }, { subject: "anna", recht: "schrijven" }] });
});

test("Gebruikers → Projecten…: achteraf een project toewijzen, alleen het gewijzigde project wordt geschreven", async ({ page }) => {
  const puts = [];
  await openStudio(page);
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: { gebruikersnaam: "mark", rol: "admin" } }));
  await page.route("**/api/gebruikers", (r) => r.fulfill({ json: [
    { id: "g-anna", gebruikersnaam: "anna", status: "actief", mag_inloggen: true, heeft_wachtwoord: true, rollen: [{ rel_id: "r1", rol: "modelleur" }] },
  ] }));
  await page.route("**/api/gebruikers/uitnodigingen", (r) => r.fulfill({ json: { aan: false, uitnodigingen: [] } }));
  await page.route("**/api/studio/projecten", (r) => r.fulfill({ json: PROJECTEN }));
  const toegang = {
    "probeer-0001": { eigenaar: "mark", toegang: [{ subject: "*", recht: "lezen" }, { subject: "hugo", recht: "schrijven" }] },
    "productie-01": { eigenaar: "hugo", toegang: [{ subject: "anna", recht: "lezen" }] },
  };
  await page.route("**/api/studio/projecten/*/toegang", (r) => {
    const id = r.request().url().split("/projecten/")[1].split("/")[0];
    if (r.request().method() === "PUT") {
      puts.push({ id, ...r.request().postDataJSON() });
      return r.fulfill({ status: 204, body: "" });
    }
    return r.fulfill({ json: { project_id: id, ...toegang[id] } });
  });
  await page.evaluate(async () => {
    const st = await import(location.origin + "/viz/react/src/studio/useStudioStore.js");
    st.default.getState().setActief("gebruikers");
  });
  await page.getByRole("button", { name: "Projecten…" }).click();
  const paneel = page.getByTestId("gebruiker-projecten");
  await expect(paneel.locator('[data-project-id="productie-01"] select')).toHaveValue("lezen");
  await expect(paneel.locator('[data-project-id="probeer-0001"] select')).toHaveValue("");
  // Kolommen (29-11): recht van de gebruiker, project, eigenaar voluit, iedereen.
  await expect(paneel.locator('[data-project-id="probeer-0001"] td').nth(2)).toHaveText("mark");
  await expect(paneel.locator('[data-project-id="probeer-0001"] td').nth(3)).toHaveText("lezen");
  await expect(paneel.getByRole("columnheader", { name: "Recht van anna" })).toBeVisible();
  await paneel.locator('[data-project-id="probeer-0001"] select').selectOption("schrijven");
  await paneel.getByRole("button", { name: "Rechten opslaan (1)" }).click();
  await expect(paneel).toContainText("Opgeslagen");
  // Alleen Probeer, met de bestaande rijen erbij.
  expect(puts).toEqual([{ id: "probeer-0001", toegang: [{ subject: "*", recht: "lezen" }, { subject: "hugo", recht: "schrijven" }, { subject: "anna", recht: "schrijven" }] }]);
});

test("Gebruikers → Naam wijzigen…: PUT met de nieuwe naam, waarschuwing over de omgeving", async ({ page }) => {
  let verzonden = null;
  await openStudio(page);
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: { gebruikersnaam: "mark", rol: "admin" } }));
  await page.route("**/api/gebruikers", (r) => r.fulfill({ json: [
    { id: 7, gebruikersnaam: "westbroek.mark", weergavenaam: "Inrichtingswizard", status: "actief", mag_inloggen: true, heeft_wachtwoord: true, rollen: [{ rel_id: "r7", rol: "bouwer" }] },
  ] }));
  await page.route("**/api/gebruikers/uitnodigingen", (r) => r.fulfill({ json: { aan: false, uitnodigingen: [] } }));
  await page.route("**/api/gebruikers/7/gebruikersnaam", (r) => {
    verzonden = { methode: r.request().method(), body: r.request().postDataJSON() };
    return r.fulfill({ json: { oud: "westbroek.mark", nieuw: "omnium-koppelaar", bijgewerkt: {},
      waarschuwingen: ["REGISTRATIE_SCHRIJFFILTER noemt westbroek.mark: zet daar omnium-koppelaar neer, anders schrijft het account zonder beperking."] } });
  });
  await page.evaluate(async () => {
    const st = await import(location.origin + "/viz/react/src/studio/useStudioStore.js");
    st.default.getState().setActief("gebruikers");
  });
  await page.getByRole("button", { name: "Naam wijzigen…" }).click();
  const dialoog = page.getByRole("dialog");
  await dialoog.locator("input").first().fill("omnium-koppelaar");
  await dialoog.getByRole("button", { name: "Wijzig" }).click();
  await expect.poll(() => verzonden).toEqual({ methode: "PUT", body: { gebruikersnaam: "omnium-koppelaar" } });
  await expect(page.getByRole("dialog")).toContainText("REGISTRATIE_SCHRIJFFILTER");
});

// De weergavenaam van een bestaand account (api 0.40.0): de beheerder per account, iedereen de eigen.
// De Studio biedt het aan als /api/auth/me het veld `weergavenaam` geeft.
async function naarGebruikers(page, { me, lijst }) {
  await openStudio(page);
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: me() }));
  await page.route("**/api/gebruikers", (r) => (lijst ? r.fulfill({ json: lijst() }) : r.fulfill({ status: 403, json: { error: "geen admin" } })));
  await page.route("**/api/gebruikers/uitnodigingen", (r) => r.fulfill({ json: { aan: false, uitnodigingen: [] } }));
  await page.evaluate(async () => {
    const st = await import(location.origin + "/viz/react/src/studio/useStudioStore.js");
    st.default.getState().setActief("gebruikers");
  });
}

test("Gebruikers → Weergavenaam…: de beheerder wijzigt de weergavenaam van een account; leeg haalt hem weg", async ({ page }) => {
  const verzonden = [];
  let naam = "Inrichtingswizard";
  await naarGebruikers(page, {
    me: () => ({ gebruikersnaam: "mark", rol: "admin", weergavenaam: "" }),
    lijst: () => [{ id: 7, gebruikersnaam: "wizard", ...(naam ? { weergavenaam: naam } : {}), status: "actief", mag_inloggen: true, heeft_wachtwoord: true, rollen: [{ rel_id: "r7", rol: "bouwer" }] }],
  });
  await page.route("**/api/gebruikers/7/weergavenaam", (r) => {
    const body = r.request().postDataJSON();
    verzonden.push({ methode: r.request().method(), body });
    naam = body.weergavenaam;
    return r.fulfill({ json: { weergavenaam: naam, gewijzigd: true } });
  });
  await page.getByRole("button", { name: "Weergavenaam…" }).click();
  const dialoog = page.getByRole("dialog");
  await expect(dialoog.locator("input").first()).toHaveValue("Inrichtingswizard");
  await dialoog.locator("input").first().fill("  Wizard van de inrichting ");
  await dialoog.getByRole("button", { name: "Bewaar" }).click();
  await expect.poll(() => verzonden).toEqual([{ methode: "PUT", body: { weergavenaam: "Wizard van de inrichting" } }]);
  await expect(page.locator("table")).toContainText("Wizard van de inrichting");
  // Leeg = weg.
  await page.getByRole("button", { name: "Weergavenaam…" }).click();
  await page.getByRole("dialog").locator("input").first().fill("");
  await page.getByRole("dialog").getByRole("button", { name: "Bewaar" }).click();
  await expect.poll(() => verzonden.length).toBe(2);
  expect(verzonden[1].body).toEqual({ weergavenaam: "" });
  await expect(page.locator("table")).not.toContainText("Wizard van de inrichting");
});

test("eigen weergavenaam: elke ingelogde gebruiker, ook zonder beheer; een oudere api toont het veld niet", async ({ page }) => {
  let verzonden = null;
  let eigen = "";
  let kent = true;
  await naarGebruikers(page, { me: () => ({ gebruikersnaam: "mark", rol: "modelleur", ...(kent ? { weergavenaam: eigen } : {}) }), lijst: null });
  await page.route("**/api/auth/weergavenaam", (r) => {
    verzonden = { methode: r.request().method(), body: r.request().postDataJSON() };
    eigen = verzonden.body.weergavenaam;
    return r.fulfill({ json: { weergavenaam: eigen, gewijzigd: true } });
  });
  const kader = page.getByTestId("mijn-weergavenaam");
  await expect(kader.getByRole("button", { name: "Bewaar" })).toBeDisabled();
  await kader.locator("input").fill("Mark Westbroek");
  await kader.getByRole("button", { name: "Bewaar" }).click();
  await expect.poll(() => verzonden).toEqual({ methode: "PUT", body: { weergavenaam: "Mark Westbroek" } });
  await expect(kader).toContainText("Je heet nu Mark Westbroek.");
  await expect(kader.getByRole("button", { name: "Bewaar" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Weergavenaam…" })).toHaveCount(0); // geen beheer
  // Een api die het veld niet geeft (ouder dan 0.40.0): geen veld.
  kent = false;
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar");
  await page.evaluate(async () => {
    const st = await import(location.origin + "/viz/react/src/studio/useStudioStore.js");
    st.default.getState().setActief("gebruikers");
  });
  await expect(page.getByText("Mijn wachtwoord")).toBeVisible();
  await expect(page.getByTestId("mijn-weergavenaam")).toHaveCount(0);
});
