// Studio — een lijn tekenen met een klik per hoek (M3 `DiagramType.lijnTekenen: "hoeken"`, 09-12,
// instructie van M2-ELECTRONICA punt 7). Klik op een aansluitpunt begint de lijn, elke klik op
// een lege plek legt een hoek vast, een klik op een element eindigt daar; de hoeken worden de
// knikken van de lijn en gaan mee naar de hook naVerbinden. De test zet het tijdelijk op puur-uml.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, laadModule, node } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const PUUR_UML = "/viz/react/src/diagramprofielen/puur-uml/index.js";
const P = "puurUml05";

async function begin(page) {
  await openStudio(page);
  await laadModule(page, PUUR_UML);
  await page.evaluate((pad) => {
    const dt = window.__e2eModules[pad].puurUmlDiagramType;
    dt.lijnTekenen = "hoeken";
    window.__verbindLog = [];
    const assoc = dt.elementTypes.find((t) => t.id === "associatie");
    assoc.hooks = { ...(assoc.hooks || {}), naVerbinden: (conn, { knikken }) => window.__verbindLog.push({ id: conn.id, knikken }) };
  }, PUUR_UML);
  await zetModel(page, { profielId: P, diagramId: "d_t", diagramNaam: "Tekenen", elementen: [
    { id: "a", naam: "A", type: "klasse", pos: { x: 300, y: 420 } },
    { id: "b", naam: "B", type: "klasse", pos: { x: 140, y: 640 } },
  ] });
  // De associatie als gekozen verbindingstype: dan is er geen keuzemenu nodig.
  await page.locator(".dc-taakbalk-knop", { hasText: "Associatie" }).first().click();
}

/** Klik (zonder slepen) op het rechter aansluitpunt van A. */
async function klikStart(page) {
  const ab = await node(page, "a").boundingBox();
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2);
  const h = await node(page, "a").locator('.react-flow__handle[data-handleid="source-right"]').boundingBox();
  await page.mouse.click(h.x + h.width / 2, h.y + h.height / 2);
}

const lijnen = (page) => inStore(page, P, "return Object.values(store.getState().elements).filter((e) => e.source).map((e) => ({ id: e.id, source: e.source, target: e.target }));");

test("klik per hoek: de hoeken worden de knikken van de lijn, één undo-stap", async ({ page }) => {
  await begin(page);
  const voor = await inStore(page, P, "return store.temporal.getState().pastStates.length;");
  await klikStart(page);
  await expect(page.locator(".dc-canvas")).toHaveClass(/dc-tekent/);
  await expect(page.locator(".dc-tekenlijn polyline")).toBeAttached();
  const ab = await node(page, "a").boundingBox();
  const bb = await node(page, "b").boundingBox();
  // Twee hoeken op lege plekken, dan op B.
  const h1 = { x: ab.x + ab.width + 120, y: ab.y + ab.height / 2 };
  const h2 = { x: h1.x, y: bb.y - 60 };
  await page.mouse.click(h1.x, h1.y);
  await page.mouse.click(h2.x, h2.y);
  await expect(page.locator(".dc-tekenlijn circle")).toHaveCount(2);
  expect(await lijnen(page)).toHaveLength(0);
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height - 10);
  await expect.poll(() => lijnen(page)).toHaveLength(1);
  await expect(page.locator(".dc-canvas")).not.toHaveClass(/dc-tekent/);
  const [lijn] = await lijnen(page);
  expect([lijn.source, lijn.target]).toEqual(["a", "b"]);
  const knikken = await inStore(page, P, "return store.getState().diagrams.d_t.lijnen?.[arg]?.knikken || null;", lijn.id);
  expect(knikken).toHaveLength(2);
  // Zoom 1, viewport 0,0: de flow-coördinaten verschillen een vaste verschuiving van het scherm;
  // de tweede hoek ligt recht onder de eerste.
  expect(Math.abs(knikken[0].x - knikken[1].x)).toBeLessThan(2);
  expect(knikken[1].y - knikken[0].y).toBeGreaterThan(40);
  // De hook krijgt dezelfde hoeken.
  const log = await page.evaluate(() => window.__verbindLog);
  expect(log).toHaveLength(1);
  expect(log[0].knikken).toEqual(knikken);
  // Eén stap terug: lijn en knikken weg.
  expect(await inStore(page, P, "return store.temporal.getState().pastStates.length;")).toBe(voor + 1);
  await inStore(page, P, "store.temporal.getState().undo();");
  expect(await lijnen(page)).toHaveLength(0);
});

test("Escape breekt af; slepen werkt nog zoals altijd", async ({ page }) => {
  await begin(page);
  await klikStart(page);
  await expect(page.locator(".dc-canvas")).toHaveClass(/dc-tekent/);
  const ab = await node(page, "a").boundingBox();
  await page.mouse.click(ab.x + ab.width + 120, ab.y - 40);
  await page.keyboard.press("Escape");
  await expect(page.locator(".dc-canvas")).not.toHaveClass(/dc-tekent/);
  expect(await lijnen(page)).toHaveLength(0);
  // Een klik op B daarna legt niets.
  const bb = await node(page, "b").boundingBox();
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height - 10);
  expect(await lijnen(page)).toHaveLength(0);
  // Slepen van A naar B: een gewone lijn, zonder knikken.
  const h = await node(page, "a").locator('.react-flow__handle[data-handleid="source-right"]').boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => lijnen(page)).toHaveLength(1);
  expect(await page.evaluate(() => window.__verbindLog[0].knikken)).toEqual([]);
});

test("eindigen op een lijn: het profiel krijgt de hoeken (naVerbindenMetLijn)", async ({ page }) => {
  await begin(page);
  await page.evaluate((pad) => {
    const dt = window.__e2eModules[pad].puurUmlDiagramType;
    window.__lijnLog = [];
    dt.hooks = { ...(dt.hooks || {}), naVerbindenMetLijn: (wat) => { window.__lijnLog.push(wat); return true; } };
  }, PUUR_UML);
  // Een lijn A–B om op te eindigen, en een derde klasse als bron.
  await inStore(page, P, `
    const s = store.getState();
    s.addElement({ id: "c", naam: "C", elementType: "klasse", data: {}, compartimenten: [] });
    s.addElementToDiagram("d_t", "c", { x: 560, y: 420 });
    s.addElement({ id: "ab", naam: "", elementType: "associatie", source: "a", target: "b", data: {}, compartimenten: [] });`);
  const lijn = page.locator('.react-flow__edge[data-id="conn:ab"]');
  await expect(lijn).toBeAttached();
  const cb = await node(page, "c").boundingBox();
  await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
  const h = await node(page, "c").locator('.react-flow__handle[data-handleid="source-top"]').boundingBox();
  await page.mouse.click(h.x + h.width / 2, h.y + h.height / 2);
  await expect(page.locator(".dc-canvas")).toHaveClass(/dc-tekent/);
  // Een hoek, dan op het midden van de lijn A–B.
  await page.mouse.click(cb.x + cb.width / 2, cb.y - 70);
  // Het midden van de lijn zelf (ook als ze schuin of hoekig loopt), in schermcoördinaten.
  const midden = await lijn.locator("path").first().evaluate((pad) => {
    const p = pad.getPointAtLength(pad.getTotalLength() / 2);
    const m = pad.getScreenCTM();
    return { x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f };
  });
  await page.mouse.click(midden.x, midden.y);
  await expect(page.locator(".dc-canvas")).not.toHaveClass(/dc-tekent/);
  const log = await page.evaluate(() => window.__lijnLog);
  expect(log).toHaveLength(1);
  expect(log[0].bronId).toBe("c");
  expect(log[0].connectorId).toBe("ab");
  expect(log[0].knikken).toHaveLength(1);
  // Er is geen lijn naar een lijn ontstaan.
  expect(await lijnen(page)).toHaveLength(1);
});
