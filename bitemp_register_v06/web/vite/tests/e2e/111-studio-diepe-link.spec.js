// Studio — diepe link (dienstenmodule punt 2, 15-12): /studio?project=&diagram=&element=&map=
// opent het project van de server, het diagram als tab, het element geselecteerd en de map open
// en geselecteerd. De link overleeft het inlogscherm en verdwijnt daarna uit de URL.
import { test, expect } from "@playwright/test";

test.use({ viewport: { width: 1440, height: 900 } });

const PID = "link-proef-0001";
const PROJECT = {
  formaat: "studio-project",
  versie: 4,
  project: { id: PID, naam: "Linkproef" },
  structuur: {
    mappen: {
      m_boven: { id: "m_boven", naam: "Diensten", ouderId: null, volgorde: 1 },
      m_onder: { id: "m_onder", naam: "Parkeervergunning", ouderId: "m_boven", volgorde: 1 },
    },
    plaatsing: { "diagram05::d_basis": "m_onder" },
  },
  profielen: {
    diagram05: {
      diagramTypeId: "canoniek-uml",
      elements: {
        e_persoon: { id: "e_persoon", naam: "Persoon", elementType: "entiteit", compartimenten: [], data: { uuid: "5f0c2b1e-0000-4000-8000-00000000a001" } },
        e_adres: { id: "e_adres", naam: "Adres", elementType: "entiteit", compartimenten: [], data: {} },
      },
      diagrams: {
        d_basis: {
          id: "d_basis",
          naam: "Basis",
          diagramType: "canoniek-uml",
          nodes: [
            { elementId: "e_persoon", position: { x: 40, y: 40 } },
            { elementId: "e_adres", position: { x: 2400, y: 1600 } },
          ],
          edges: [],
        },
      },
    },
  },
};

/** De API: eerst niet ingelogd (als `ingelogd` false), het project, en lege ops. */
async function mockServer(page, { ingelogd = true } = {}) {
  await page.addInitScript(() => localStorage.setItem("studio05-tour-v1", "gezien"));
  const stand = { ingelogd };
  await page.route("**/api/**", (r) => r.fulfill({ status: 404, json: { error: "mock" } }));
  await page.route("**/api/auth/status", (r) =>
    r.fulfill({ json: stand.ingelogd ? { auth_enabled: true, ingelogd: true, gebruikersnaam: "test", rol: "editor" } : { auth_enabled: true, ingelogd: false } })
  );
  await page.route("**/api/auth/login", (r) => {
    stand.ingelogd = true;
    r.fulfill({ json: { gebruikersnaam: "test", rol: "editor", ingelogd: true } });
  });
  await page.route(`**/api/studio/projecten/${PID}`, (r) =>
    r.fulfill({ json: { id: PID, naam: "Linkproef", versie: 2, tot_volgnummer: 0, recht: "schrijven", inhoud: PROJECT } })
  );
  await page.route(new RegExp(`/api/studio/projecten/${PID}/ops`), (r) => r.fulfill({ json: { ops: [] } }));
}

async function wachtOpStudio(page) {
  await page.waitForSelector(".studio-activitybar", { timeout: 60_000 });
}

test("link met project, element (uuid) en map: project open, tab, element geselecteerd, map open", async ({ page }) => {
  test.setTimeout(90_000);
  await mockServer(page);
  await page.goto(`/viz/react/studio/?project=${PID}&element=5f0c2b1e-0000-4000-8000-00000000a001&map=m_onder`, { waitUntil: "domcontentloaded" });
  await wachtOpStudio(page);

  // Het project van de server staat open, met het diagram als actieve tab.
  await expect.poll(() => page.evaluate(async () => {
    const m = await import(location.origin + "/viz/react/src/studio/activities/modellerenActivity.jsx");
    const s = m.useModellerenStore.getState();
    return { id: s.project.id, tab: s.actieveTab, map: s.mapSelectie };
  }), { timeout: 20_000 }).toMatchObject({ id: PID, tab: "diagram05::d_basis" });

  // De map en zijn oudermap zijn open: de map zelf staat in beeld in de boom.
  await expect(page.locator('[data-boomsleutel="map:m_onder"]')).toBeVisible();
  // Het element (gevonden op uuid) is geselecteerd op het canvas.
  await expect(page.locator(".react-flow__node.selected").filter({ hasText: "Persoon" })).toHaveCount(1, { timeout: 10_000 });
  // De link staat niet meer in de URL: herladen haalt het project niet opnieuw op.
  expect(page.url()).not.toContain("project=");
});

test("element buiten beeld: geselecteerd en in beeld geschoven", async ({ page }) => {
  test.setTimeout(90_000);
  await mockServer(page);
  await page.goto(`/viz/react/studio/?project=${PID}&diagram=diagram05::d_basis&element=e_adres`, { waitUntil: "domcontentloaded" });
  await wachtOpStudio(page);
  const adres = page.locator(".react-flow__node.selected").filter({ hasText: "Adres" });
  await expect(adres).toHaveCount(1, { timeout: 20_000 });
  await expect(adres).toBeInViewport({ timeout: 5_000 });
});

test("de link overleeft het inlogscherm", async ({ page }) => {
  test.setTimeout(90_000);
  await mockServer(page, { ingelogd: false });
  await page.goto(`/viz/react/studio/?project=${PID}&diagram=d_basis&element=e_persoon`, { waitUntil: "domcontentloaded" });
  await page.locator("input[type=password]").waitFor({ timeout: 30_000 });
  await page.locator("input[type=text], input[autocomplete=username], input:not([type])").first().fill("test");
  await page.locator("input[type=password]").fill("geheim");
  await page.locator("input[type=password]").press("Enter");
  await wachtOpStudio(page);
  await expect(page.locator(".react-flow__node.selected").filter({ hasText: "Persoon" })).toHaveCount(1, { timeout: 20_000 });
});

test("link met alleen een map: map open en geselecteerd", async ({ page }) => {
  test.setTimeout(90_000);
  await mockServer(page);
  await page.goto(`/viz/react/studio/?project=${PID}&map=m_onder`, { waitUntil: "domcontentloaded" });
  await wachtOpStudio(page);
  await expect.poll(() => page.evaluate(async () => {
    const m = await import(location.origin + "/viz/react/src/studio/activities/modellerenActivity.jsx");
    return m.useModellerenStore.getState().mapSelectie;
  }), { timeout: 20_000 }).toBe("m_onder");
  await expect(page.locator('[data-boomsleutel="map:m_onder"]')).toBeVisible();
});

test("wat niet bestaat, wordt gemeld", async ({ page }) => {
  test.setTimeout(90_000);
  await mockServer(page);
  await page.goto(`/viz/react/studio/?project=${PID}&diagram=d_nee&map=m_nee`, { waitUntil: "domcontentloaded" });
  await wachtOpStudio(page);
  await expect(page.getByText(/Diagram "d_nee" staat niet in dit project/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Map "m_nee" staat niet in dit project/)).toBeVisible();
});
