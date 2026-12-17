// Studio — profielen, weergaven en transformaties zijn alleen-lezen voor een modelleur (Mark 16-10:
// "Profielen read-only voor modelleur is beter. Hij mag ze wel zien."; gebouwd 17-12).
import { test, expect } from "@playwright/test";
import { zetModel, node, kiesActiviteit, inModelleren } from "./helpers/studio.js";

test.use({ viewport: { width: 1600, height: 900 } });

async function openAls(page, rol) {
  await page.addInitScript(() => localStorage.setItem("studio05-tour-v1", "gezien"));
  await page.route("**/api/**", (r) => r.fulfill({ status: 404, json: { error: "mock" } }));
  await page.route("**/api/auth/status", (r) => r.fulfill({
    json: { auth_enabled: true, ingelogd: true, gebruikersnaam: "test", rol },
    headers: { "Access-Control-Allow-Origin": process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:5176", "Access-Control-Allow-Credentials": "true" },
  }));
  await page.goto("/viz/react/studio/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar", { timeout: 60_000 });
  await kiesActiviteit(page, "modelleren");
}

/** Een geladen project (zoals van de server) met een profiel-diagram: het laden zelf mag altijd. */
async function metProfiel(page) {
  await page.evaluate(async () => {
    const { zonderVastleggen } = await import(location.origin + "/viz/react/src/studio/sync/operaties.js");
    const reg = await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js");
    const { menuBus } = await import(location.origin + "/viz/react/src/studio/menuBus.js");
    const s = reg.getProfieltype("m3Profiel05").useStore.getState();
    zonderVastleggen(() => {
      s.addDiagram({ id: "dp", naam: "Mijn profiel", diagramType: reg.getProfieltype("m3Profiel05").descriptor.id });
      s.addElement({ id: "et", naam: "Ster", elementType: "elementDef", data: {}, compartimenten: [] });
      s.addElementToDiagram("dp", "et", { x: 300, y: 200 });
      s.setActiefDiagram("dp");
    });
    menuBus.emit("studio:open-diagram", { profielId: "m3Profiel05", diagramId: "dp" });
  });
  await expect(node(page, "et")).toBeVisible();
}
const naam = (page) => page.evaluate(async () => (await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js")).getProfieltype("m3Profiel05").useStore.getState().elements.et?.naam);

test("modelleur: ziet het profiel, maar kan het niet wijzigen; gewone talen wel", async ({ page }) => {
  await openAls(page, "modelleur");
  await metProfiel(page);
  await expect(page.getByTestId("alleen-lezen")).toBeVisible();
  await expect(page.locator(".dc-taakbalk")).toHaveCount(0);
  await node(page, "et").click();
  await expect(page.locator(".dc-inspector").first()).toContainText("Ster");
  await expect(page.getByTestId("inspector-verwijder-uit-model")).toHaveCount(0);
  await expect(page.locator(".dc-inspector input").first()).toBeDisabled();
  // Delete, dubbelklik (hernoemen) en slepen doen niets; slepen schuift hooguit het canvas.
  const plekOpDiagram = () => node(page, "et").evaluate((el) => el.style.transform);
  const op = await plekOpDiagram();
  const plek = await node(page, "et").boundingBox();
  await page.keyboard.press("Control+Delete");
  await node(page, "et").dblclick();
  await page.mouse.move(plek.x + 30, plek.y + 10);
  await page.mouse.down();
  await page.mouse.move(plek.x + 200, plek.y + 150, { steps: 5 });
  await page.mouse.up();
  await page.evaluate(async () => (await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js")).getProfieltype("m3Profiel05").useStore.getState().updateElement("et", { naam: "Anders" }));
  expect(await naam(page)).toBe("Ster");
  const melding = page.locator(".studio-dialoog").filter({ hasText: "Alleen-lezen" });
  if (await melding.count()) await melding.getByRole("button", { name: "OK" }).click();
  expect(await plekOpDiagram()).toBe(op);
  // Het taalmenu: wel openen en exporteren, niet activeren of laden in de tool.
  await page.getByRole("button", { name: "Profiel (M3)", exact: true }).first().click();
  await expect(page.getByText("Open het sidecar-project van de tool")).toBeVisible();
  await expect(page.getByText("Activeer profiel… (registreer/ververs)")).toHaveCount(0);
  await expect(page.getByText("Laad de profielen uit dit project in de tool")).toHaveCount(0);
  await page.keyboard.press("Escape");
  // Een gewone taal blijft te wijzigen.
  await zetModel(page, { profielId: "diagram05", diagramId: "d1", diagramNaam: "D", elementen: [{ id: "e1", naam: "Persoon", type: "entiteit", pos: { x: 300, y: 300 } }] });
  await expect(node(page, "e1")).toBeVisible();
  await expect(page.getByTestId("alleen-lezen")).toHaveCount(0);
  await node(page, "e1").click();
  await expect(page.getByTestId("inspector-verwijder-uit-model")).toBeVisible();
});

test("modelleur: het sidecar-project openen werkt; profiel-editor en galerij zijn om te bekijken", async ({ page }) => {
  await openAls(page, "modelleur");
  await page.evaluate(async () => {
    const m = await import(location.origin + "/viz/react/src/studio/activities/m3ProfielActivity.jsx");
    const reg = await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js");
    m.laadProfielenVanDeTool(reg.getProfieltype("m3Profiel05").useStore);
  });
  const ok = page.locator(".studio-dialoog").getByRole("button").last();
  await ok.click({ timeout: 5000 }).catch(() => {});
  await expect.poll(() => page.evaluate(async () => Object.keys((await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js")).getProfieltype("m3Profiel05").useStore.getState().diagrams).length), { timeout: 20_000 }).toBeGreaterThan(10);
  await kiesActiviteit(page, "profiel05");
  await expect(page.getByTestId("alleen-lezen")).toBeVisible();
  await expect(page.getByRole("button", { name: /Opslaan & registreren/ })).toHaveCount(0);
  await page.locator('[title*="Studio-instellingen"], [aria-label*="Studio-instellingen"]').first().click();
  await expect(page.getByText(/Eigen vormen \(/)).toBeVisible();
  await expect(page.getByText("＋ nieuwe vorm")).toHaveCount(0);
  await expect(page.getByText("＋ nieuw icoon")).toHaveCount(0);
});

test("ontwerper: wijzigt het profiel zoals altijd", async ({ page }) => {
  await openAls(page, "ontwerper");
  await metProfiel(page);
  await expect(page.getByTestId("alleen-lezen")).toHaveCount(0);
  await page.evaluate(async () => (await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js")).getProfieltype("m3Profiel05").useStore.getState().updateElement("et", { naam: "Anders" }));
  expect(await naam(page)).toBe("Anders");
});
