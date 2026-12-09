// Studio — profiel Schakeling (09-12): een voorbeeldschakeling (de transistorversterker) staat
// op het canvas als schema: onderdelen met hun symbool, pootjes op de rand, draden naar de
// netten, en een stip alleen waar drie of meer draden samenkomen. Het canvas moet daarvoor per
// voorkomen van een net weten welke draden erop aankomen (SjabloonShape geeft `ctx.node` mee).
import { test, expect } from "@playwright/test";
import { openStudio, laadModule } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const VOORBEELDEN = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/schakelingen.js";
const REGISTER = "/viz/react/src/studio/profieltypeRegistry.js";
const MENUBUS = "/viz/react/src/studio/menuBus.js";

async function toon(page, id) {
  for (const pad of [VOORBEELDEN, REGISTER, MENUBUS]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  return page.evaluate(
    ({ id, VOORBEELDEN, REGISTER, MENUBUS }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === id);
      const p = m[REGISTER].getProfieltype("schakeling05");
      const s = p.useStore.getState();
      s.laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: { ...v.diagram, viewport: { x: 40, y: 20, zoom: 1.4 } } }, actiefDiagramId: v.diagram.id });
      m[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: v.diagram.id });
      return { nodes: v.diagram.nodes.length };
    },
    { id, VOORBEELDEN, REGISTER, MENUBUS }
  );
}

test("de transistorversterker staat als schema op het canvas, met stippen op de splitsingen", async ({ page }) => {
  await openStudio(page);
  const { nodes } = await toon(page, "transistorversterker");
  await expect(page.locator(".react-flow__node")).toHaveCount(nodes, { timeout: 20_000 });
  // Het symbool van de transistor is getekend, met naam en waarde ernaast.
  const t1 = page.locator('.react-flow__node[data-id="vb:transistorversterker:T1"]');
  await expect(t1).toBeVisible();
  await expect(t1).toContainText("T1");
  await expect(t1).toContainText("BC547");
  // Drie splitsingen: basis (vier draden), collector en emitter (elk drie). De aansluitingen van
  // IN en UIT (twee draden) hebben geen stip; voeding en aarde hebben hun eigen symbool.
  await expect(page.locator(".dc-sch-stip")).toHaveCount(3);
  await expect(page.locator(".dc-sch-los")).toHaveCount(0);
  // Elke draad is een lijn op het canvas.
  const draden = await page.evaluate(() => Object.values(window.__e2eModules["/viz/react/src/diagramprofielen/schakeling/voorbeelden/schakelingen.js"].VOORBEELDEN.find((x) => x.id === "transistorversterker").elements).filter((e) => e.elementType === "draad").length);
  await expect(page.locator(".react-flow__edge")).toHaveCount(draden);
  await page.screenshot({ path: test.info().outputPath("schakeling-transistorversterker.png") });
});

test("een buizenschakeling: de cascode met de ECC84", async ({ page }) => {
  await openStudio(page);
  const { nodes } = await toon(page, "cascode");
  await expect(page.locator(".react-flow__node")).toHaveCount(nodes, { timeout: 20_000 });
  await expect(page.locator('.react-flow__node[data-id="vb:cascode:V1b"]')).toContainText("½ ECC84");
  await page.screenshot({ path: test.info().outputPath("schakeling-cascode.png") });
});

// KiCad als tekentafel (09-12): hetzelfde schema opnieuw importeren werkt het model bij in
// plaats van het te verdubbelen. Het bestand is het eigen voorbeeld van de tests.
test("een KiCad-schema opnieuw importeren werkt het model bij", async ({ page }) => {
  const { VOORBEELD_HOOFD } = await import("../../src/diagramprofielen/schakeling/kicad/voorbeeld.js");
  const importeer = async (tekst) => {
    const kiezer = page.waitForEvent("filechooser");
    await page.evaluate((pad) => window.__e2eModules[pad].menuBus.emit("sch05:import-bestand"), MENUBUS);
    await (await kiezer).setFiles({ name: "voorbeeld.kicad_sch", mimeType: "text/plain", buffer: Buffer.from(tekst, "utf8") });
  };
  const r4 = () =>
    page.evaluate((pad) => Object.values(window.__e2eModules[pad].getProfieltype("schakeling05").useStore.getState().elements).filter((e) => e.naam === "R4").map((e) => e.data.waarde), REGISTER);

  await openStudio(page);
  // Het import-menu luistert pas als een diagram van het profiel open is.
  await toon(page, "led");
  await expect(page.locator(".react-flow__node").first()).toBeVisible({ timeout: 20_000 });

  // Eerste keer: het schema staat er nog niet in, dus de gewone vraag (toevoegen of vervangen).
  await importeer(VOORBEELD_HOOFD);
  await page.locator(".studio-dialoog").getByRole("button", { name: "Importeer" }).click();
  await expect.poll(r4).toEqual(["10k"]);

  // Tweede keer, met een andere waarde: de Studio herkent het schema en werkt bij.
  await importeer(VOORBEELD_HOOFD.replace('"10k"', '"22k"'));
  const dialoog = page.locator(".studio-dialoog");
  await expect(dialoog).toContainText("staat al in het model");
  await dialoog.getByRole("button", { name: "Importeer" }).click();
  await expect.poll(r4).toEqual(["22k"]);
  await expect(page.locator(".studio-dialoog")).toContainText("bijgewerkt");
});
