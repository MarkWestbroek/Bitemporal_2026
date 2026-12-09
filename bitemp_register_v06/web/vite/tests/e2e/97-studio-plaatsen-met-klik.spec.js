// Studio — plaatsen als gebaar (M3 `DiagramType.plaatsen: "klik"`, 09-12, instructie van
// M2-ELECTRONICA punt 5): een knop van de balk Maken kiest het gereedschap, de volgende klik op
// het canvas bepaalt de plek; Escape breekt af. De test zet de eigenschap tijdelijk op puur-uml.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, laadModule } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const PUUR_UML = "/viz/react/src/diagramprofielen/puur-uml/index.js";
const P = "puurUml05";

test("plaatsen met een klik: het element komt op de aangeklikte plek; Escape breekt af", async ({ page }) => {
  await openStudio(page);
  await laadModule(page, PUUR_UML);
  await page.evaluate((pad) => {
    const dt = window.__e2eModules[pad].puurUmlDiagramType;
    dt.plaatsen = "klik";
    window.__plaatsLog = [];
    const klasse = dt.elementTypes.find((t) => t.id === "klasse");
    klasse.hooks = { ...(klasse.hooks || {}), naPlaatsen: (el, { positie, klik }) => window.__plaatsLog.push({ positie, klik }) };
  }, PUUR_UML);
  await zetModel(page, { profielId: P, diagramId: "d_p", diagramNaam: "Plaatsen", elementen: [] });
  const knop = page.locator(".dc-taakbalk-knop", { hasText: /^\s*KL\s*$/ }).first();
  const aantal = () => inStore(page, P, "return store.getState().diagrams.d_p.nodes.length;");
  const canvas = page.locator(".dc-canvas");

  // Ook de knop in de hint van een leeg diagram kiest het gereedschap en plaatst niet direct.
  await page.locator(".studio-hint__knop", { hasText: "+ Klasse" }).first().click();
  await expect(canvas).toHaveClass(/dc-plaatsmodus/);
  expect(await aantal()).toBe(0);
  await page.keyboard.press("Escape");
  await expect(canvas).not.toHaveClass(/dc-plaatsmodus/);

  // De knop plaatst nog niets: hij kiest het gereedschap.
  await knop.click();
  await expect(knop).toHaveClass(/is-actief/);
  await expect(canvas).toHaveClass(/dc-plaatsmodus/);
  expect(await aantal()).toBe(0);

  // Escape breekt af.
  await page.keyboard.press("Escape");
  await expect(canvas).not.toHaveClass(/dc-plaatsmodus/);
  expect(await aantal()).toBe(0);

  // Klik op het canvas: daar komt het element (het midden op de klik), eenmalig.
  await knop.click();
  const vlak = await canvas.boundingBox();
  const klik = { x: vlak.x + 500, y: vlak.y + 520 };
  await page.mouse.click(klik.x, klik.y);
  await expect(page.locator(".react-flow__node")).toHaveCount(1);
  await expect(canvas).not.toHaveClass(/dc-plaatsmodus/);
  const nb = await page.locator(".react-flow__node").first().boundingBox();
  expect(Math.abs(nb.x + nb.width / 2 - klik.x)).toBeLessThan(60);
  expect(Math.abs(nb.y + nb.height / 2 - klik.y)).toBeLessThan(60);
  // De hook krijgt de gekozen plek.
  const log = await page.evaluate(() => window.__plaatsLog);
  expect(log).toHaveLength(1);
  const pos = await inStore(page, P, "return store.getState().diagrams.d_p.nodes[0].position;");
  expect(log[0].positie).toEqual(pos);
  // En de klik zelf: het midden van het vak waarmee de motor plaatst, de ondergrens van de vorm
  // (klasse: 180 × 56; plaatsMaat.js). De positie kan nog op het raster gezet zijn.
  expect(Math.abs(log[0].klik.x - (pos.x + 90))).toBeLessThanOrEqual(16);
  expect(Math.abs(log[0].klik.y - (pos.y + 28))).toBeLessThanOrEqual(16);

  // Een volgende klik op het canvas plaatst niets meer.
  await page.mouse.click(klik.x + 300, klik.y);
  expect(await aantal()).toBe(1);
});
