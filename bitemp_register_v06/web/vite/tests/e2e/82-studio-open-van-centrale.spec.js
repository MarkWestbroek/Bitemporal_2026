// Studio — een project op de centrale openen (plan 2026-11-30 "Centrale server — openen en branchen
// vanaf elke instantie", stap 4). De Studio haalt bij de eigen API een instantiebewijs en praat
// daarmee rechtstreeks met de centrale: het bewijs in de Authorization-header, ook op het live
// kanaal. De serverkant testen de Go-tests (middleware/instantiebewijs_*_test.go,
// gebruikers/centraal_test.go). API en centrale gemockt.
import { test, expect } from "@playwright/test";
import { openStudio } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const CENTRALE = "http://centrale.voorbeeld.test";
const BEWIJS = "omi_test-bewijs";
const META = { id: "centraal-model-1", naam: "Centraal model", eigenaar: "mark", versie: 3, recht: "schrijven", bijgewerkt: "2026-11-30T09:00:00Z", grootte: 2048 };
const CORS_BASIS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Omnium-Client, X-Omnium-Studio", "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS" };

/** Mockt de eigen API (toegang + bewijs) en de centrale; houdt bij wat de centrale kreeg. */
async function mockCentrale(page, { toegestaan = true, teOud = "" } = {}) {
  // Versiebewaking (stap 5): een te oude Studio krijgt de vereiste versie in een antwoordheader.
  const CORS = { ...CORS_BASIS, ...(teOud ? { "X-Omnium-Studio-Te-Oud": teOud, "Access-Control-Expose-Headers": "X-Omnium-Studio-Te-Oud" } : {}) };
  const gezien = [];
  let bewijzen = 0;
  await page.route("**/api/centraal/toegang", (r) =>
    r.fulfill({ json: { gekoppeld: true, toegestaan, instantie: "pf", centrale: CENTRALE, naam_op_centrale: "test@pf", ...(toegestaan ? {} : { reden: "geen_permissie" }) } })
  );
  await page.route("**/api/centraal/bewijs", (r) => {
    bewijzen++;
    return r.fulfill({ json: { bewijs: BEWIJS, centrale: CENTRALE, instantie: "pf", naam_op_centrale: "test@pf", geldig_seconden: 300 } });
  });
  await page.route(`${CENTRALE}/**`, async (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    gezien.push({ methode: req.method(), pad: url.pathname, autorisatie: req.headers()["authorization"] || "", studio: req.headers()["x-omnium-studio"] || "" });
    const json = (body, status = 200) => r.fulfill({ status, headers: CORS, json: body });
    if (url.pathname === "/api/studio/projecten") return json([teOud ? { ...META, recht: "lezen" } : META]);
    if (url.pathname === `/api/studio/projecten/${META.id}`)
      return json({ ...META, ...(teOud ? { recht: "lezen" } : {}), tot_volgnummer: 0, laatste_volgnummer: 0, inhoud: { formaat: "studio-project", versie: 4, project: { id: META.id, naam: META.naam }, profielen: {} } });
    if (url.pathname.endsWith("/ops")) return json({ ops: [], laatste: 0, meer: false });
    if (url.pathname.endsWith("/events"))
      return r.fulfill({ status: 200, headers: { ...CORS, "Content-Type": "text/event-stream" }, body: 'event: presence\ndata: {"aanwezig":[{"clientId":"x","actor":"test@pf"}]}\n\n' });
    return json({ error: "mock" }, 404);
  });
  return { gezien, bewijzen: () => bewijzen };
}

test("Open van de centrale: de lijst en het project komen van de centrale, met het bewijs", async ({ page }) => {
  await openStudio(page);
  const { gezien, bewijzen } = await mockCentrale(page);
  // Opnieuw laden: de Studio vraagt bij het starten of deze instantie aan een centrale hangt.
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar", { timeout: 60_000 });

  await page.locator('[data-tour="menu-project"]').first().click();
  await page.getByText("Open van de centrale…", { exact: true }).first().click();
  const dialoog = page.getByRole("dialog", { name: "Projecten op de centrale" });
  await expect(dialoog).toBeVisible();
  await expect(dialoog.getByTestId("centrale-uitleg")).toContainText("test@pf");
  await dialoog.locator(`tr[data-project-id="${META.id}"]`).locator("button", { hasText: "Ophalen" }).click();
  const ok = page.getByRole("button", { name: /Ophalen|Vervang|OK/ });
  if (await ok.count()) await ok.first().click().catch(() => {});

  // Herkenbaar in de titelbalk, en het live kanaal loopt via de centrale.
  await expect(page.getByText("Centraal model · centrale").first()).toBeVisible();
  await expect.poll(() => gezien.some((g) => g.pad.endsWith("/events"))).toBe(true);

  // Alles wat naar de centrale ging, droeg het bewijs; er ging niets naar een ander pad.
  expect(gezien.length).toBeGreaterThan(2);
  for (const g of gezien) {
    expect(g.autorisatie, `${g.methode} ${g.pad}`).toBe(`Bearer ${BEWIJS}`);
    expect(g.pad.startsWith("/api/studio/projecten")).toBe(true);
  }
  expect(gezien.some((g) => g.pad === "/api/studio/projecten")).toBe(true);
  expect(gezien.some((g) => g.pad === `/api/studio/projecten/${META.id}`)).toBe(true);
  expect(bewijzen(), "het bewijs wordt hergebruikt").toBe(1);

  // Het menu noemt de centrale als plek van het project.
  await page.locator('[data-tour="menu-project"]').first().click();
  await expect(page.getByText(/Centraal model — centrale v3/).first()).toBeVisible();
});

test("zonder permissie: het menu-item legt uit dat de beheerder haar moet geven", async ({ page }) => {
  await openStudio(page);
  const { gezien } = await mockCentrale(page, { toegestaan: false });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar", { timeout: 60_000 });

  await page.locator('[data-tour="menu-project"]').first().click();
  await page.getByText("Open van de centrale…", { exact: true }).first().click();
  const melding = page.locator(".studio-dialoog").filter({ hasText: "geen permissie" });
  await expect(melding).toContainText("Vraag de beheerder van deze instantie");
  expect(gezien.length, "er gaat niets naar de centrale").toBe(0);
});

test("niet gekoppeld: geen menu-item voor de centrale", async ({ page }) => {
  await openStudio(page);
  await page.locator('[data-tour="menu-project"]').first().click();
  await expect(page.getByText("Van server ophalen…", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Open van de centrale…", { exact: true })).toHaveCount(0);
});

test("versiebewaking: de Studio stuurt haar versie mee en meldt dat zij te oud is voor de centrale", async ({ page }) => {
  await openStudio(page);
  const { gezien } = await mockCentrale(page, { teOud: "99.0.0" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar", { timeout: 60_000 });

  await page.locator('[data-tour="menu-project"]').first().click();
  await page.getByText("Open van de centrale…", { exact: true }).first().click();
  const melding = page.locator(".studio-dialoog").filter({ hasText: "te oud voor de centrale" });
  await expect(melding).toContainText("De centrale vraagt Studio 99.0.0 of nieuwer");
  await expect(melding).toContainText("niet wijzigen");
  // Elk verzoek aan de centrale draagt de versie van deze Studio.
  expect(gezien.length).toBeGreaterThan(0);
  for (const g of gezien) expect(g.studio, `${g.methode} ${g.pad}`).toMatch(/^\d+\.\d+\.\d+/);
  // De lijst toont het project als alleen-lezen.
  await melding.getByRole("button").first().click();
  await expect(page.getByRole("dialog", { name: "Projecten op de centrale" }).locator(`tr[data-project-id="${META.id}"]`)).toContainText("alleen lezen");
});
