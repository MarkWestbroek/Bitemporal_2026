// Studio — draden recht leggen (09-12, instructie van M2-ELECTRONICA, punten 1 t/m 3):
//  1. DiagramType.hooks.naVerplaatsen: na het verplaatsen van knopen, in dezelfde undo-stap;
//  2. DiagramType.rasterVast: slepen valt op het raster van het profiel, ook als de voorkeur
//     "Op raster" uit staat;
//  3. het lijnmenu: het vinkje volgt de vorm van het type, en ElementType.lijnVast haalt
//     lijnvorm, boomstijl en "uiteinde vastzetten" uit het menu.
// De test zet dit tijdelijk op puur-uml: zo toetst hij de motor los van het profiel Schakeling.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, laadModule, node } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const PUUR_UML = "/viz/react/src/diagramprofielen/puur-uml/index.js";
const STUDIO_STORE = "/viz/react/src/studio/useStudioStore.js";
const P = "puurUml05";

const MODEL = [
  { id: "a", naam: "A", type: "klasse", pos: { x: 300, y: 200 } },
  { id: "b", naam: "B", type: "klasse", pos: { x: 900, y: 200 } },
  { id: "ab", type: "associatie", source: "a", target: "b" },
];

async function pasProfielAan(page, body) {
  await laadModule(page, PUUR_UML);
  await page.evaluate(({ pad, body }) => new Function("dt", body)(window.__e2eModules[pad].puurUmlDiagramType), { pad: PUUR_UML, body });
}

test("naVerplaatsen en rasterVast: slepen valt op het raster, de hook loopt mee in één undo-stap", async ({ page }) => {
  await openStudio(page);
  await pasProfielAan(page, `
    dt.raster = 10;
    dt.rasterVast = true;
    window.__verplaatst = [];
    dt.hooks = { ...(dt.hooks || {}), naVerplaatsen: (voorkomens, { s, diagramId }) => {
      window.__verplaatst.push({ voorkomens, diagramId });
      s.updateElement(voorkomens[0].elementId, { naam: "verlegd" });
    } };
  `);
  await laadModule(page, STUDIO_STORE);
  await page.evaluate((pad) => window.__e2eModules[pad].default.getState().zetVoorkeur("opRaster", false), STUDIO_STORE);
  await zetModel(page, { profielId: P, diagramId: "d_v", diagramNaam: "Verplaatsen", elementen: MODEL });
  const stappen = () => inStore(page, P, "return store.temporal.getState().pastStates.length;");
  const positie = () => inStore(page, P, "return store.getState().diagrams.d_v.nodes.find((n) => n.elementId === 'a').position;");
  const voor = await stappen();

  // De schakelaar "Op raster" staat vast aan.
  await expect(page.locator('.dc-taakbalk-knop[title^="Op raster: vast"], .dc-taakbalk-knop.is-actief', { hasText: "#" }).first()).toBeVisible();

  const vak = await node(page, "a").boundingBox();
  await page.mouse.move(vak.x + 40, vak.y + vak.height - 10);
  await page.mouse.down();
  await page.mouse.move(vak.x + 40 + 57, vak.y + vak.height - 10 + 133, { steps: 12 });
  await page.mouse.up();

  await expect.poll(() => page.evaluate(() => window.__verplaatst.length)).toBe(1);
  const pos = await positie();
  expect(pos).not.toEqual({ x: 300, y: 200 });
  expect(pos.x % 10).toBe(0);
  expect(pos.y % 10).toBe(0);
  const log = await page.evaluate(() => window.__verplaatst[0]);
  expect(log.diagramId).toBe("d_v");
  expect(log.voorkomens).toEqual([{ nodeId: "a", elementId: "a" }]);
  expect(await inStore(page, P, "return store.getState().elements.a.naam;")).toBe("verlegd");

  // Eén undo-stap: de plek en wat de hook deed gaan samen terug.
  expect(await stappen()).toBe(voor + 1);
  await inStore(page, P, "store.temporal.getState().undo();");
  expect(await positie()).toEqual({ x: 300, y: 200 });
  expect(await inStore(page, P, "return store.getState().elements.a.naam;")).toBe("A");
});

test("lijnmenu: het vinkje volgt de vorm van het type; lijnVast haalt lijnvorm, boomstijl en uiteinden weg", async ({ page }) => {
  await openStudio(page);
  await pasProfielAan(page, `
    const asso = dt.elementTypes.find((t) => t.id === "associatie");
    asso.edgePresentatie = { ...(asso.edgePresentatie || {}), vorm: "hoekig" };
  `);
  await zetModel(page, { profielId: P, diagramId: "d_m", diagramNaam: "Lijnmenu", elementen: MODEL });
  const rechtsklikOpLijn = async () => {
    const ab = await node(page, "a").boundingBox();
    const bb = await node(page, "b").boundingBox();
    await page.mouse.click((ab.x + ab.width + bb.x) / 2, ab.y + ab.height / 2, { button: "right" });
  };
  await expect(page.locator('.react-flow__edge[data-id="conn:ab"]')).toBeAttached();
  await rechtsklikOpLijn();
  const item = (tekst) => page.locator(".dc-contextmenu-item", { hasText: tekst });
  await expect(item(/^.?\s*Hoekig\s+✓/)).toHaveCount(1);
  await expect(item(/Kromme \(bezier\)\s+✓/)).toHaveCount(0);
  await expect(page.locator(".dc-contextmenu", { hasText: "Boomstijl" })).toHaveCount(1);
  await page.keyboard.press("Escape");

  // lijnVast: het profiel legt de lijn zelf.
  await page.evaluate((pad) => { window.__e2eModules[pad].puurUmlDiagramType.elementTypes.find((t) => t.id === "associatie").lijnVast = true; }, PUUR_UML);
  await rechtsklikOpLijn();
  await expect(page.locator(".dc-contextmenu", { hasText: "Verberg op dit diagram" })).toHaveCount(1);
  await expect(page.locator(".dc-contextmenu", { hasText: "Lijnvorm" })).toHaveCount(0);
  await expect(page.locator(".dc-contextmenu", { hasText: "Boomstijl" })).toHaveCount(0);
  await expect(page.locator(".dc-contextmenu", { hasText: "uiteinde vastzetten" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Ook "Knikpunten wissen" vervalt: zonder knikken valt de lijn terug op de algemene lijnlegger.
  await inStore(page, P, 'store.getState().zetLijn("d_m", "ab", { knikken: [{ x: 700, y: 235 }] });');
  await rechtsklikOpLijn();
  await expect(page.locator(".dc-contextmenu", { hasText: "Verberg op dit diagram" })).toHaveCount(1);
  await expect(page.locator(".dc-contextmenu", { hasText: "Knikpunten wissen" })).toHaveCount(0);
});
