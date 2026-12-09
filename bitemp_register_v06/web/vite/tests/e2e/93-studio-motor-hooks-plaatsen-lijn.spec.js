// Studio — twee motor-hooks voor het tekenen van schakelingen (09-12, instructie van
// M2-ELECTRONICA: docs/plans/2026-12-09 Schakeling — instructie OMNIUM-UI …):
//  - ElementType.hooks.naPlaatsen: een nieuw element op het canvas afmaken (delen erbij), in één
//    undo-stap met het plaatsen;
//  - DiagramType.hooks.naVerbindenMetLijn: een verbindsleep die op een lijn eindigt.
// De test hangt de hooks tijdelijk aan puur-uml (dat ze zelf niet heeft): zo toetst hij de motor
// los van het profiel dat ze gaat gebruiken.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, laadModule, node } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const PUUR_UML = "/viz/react/src/diagramprofielen/puur-uml/index.js";

/** Hang de proefhooks aan het puur-uml-profiel; wat ze krijgen komt op `window.__hookLog`. */
async function zetHooks(page) {
  await laadModule(page, PUUR_UML);
  await page.evaluate((pad) => {
    const dt = window.__e2eModules[pad].puurUmlDiagramType;
    window.__hookLog = { plaatsen: [], lijn: [] };
    const klasse = dt.elementTypes.find((t) => t.id === "klasse");
    klasse.hooks = {
      ...(klasse.hooks || {}),
      naPlaatsen: (el, { s, diagramId, positie }) => {
        window.__hookLog.plaatsen.push({ id: el.id, diagramId, positie });
        // Een deel erbij, zoals een pootje bij een onderdeel.
        const deel = { id: `${el.id}_deel`, naam: "Deel", elementType: "klasse", compartimenten: [], data: {} };
        s.addElement(deel);
        s.addElementToDiagram(diagramId, deel.id, { x: positie.x + 260, y: positie.y });
        s.updateElement(el.id, { naam: "K7" });
      },
    };
    dt.hooks = {
      ...(dt.hooks || {}),
      naVerbindenMetLijn: ({ bronId, connectorId, punt }, { s, diagramId }) => {
        window.__hookLog.lijn.push({ bronId, connectorId, punt, diagramId });
        if (window.__hookWeiger) return false;
        s.updateElement(bronId, { naam: "aangesloten" });
        return true;
      },
    };
  }, PUUR_UML);
}

test("naPlaatsen: het elementtype maakt een nieuw element af, in één undo-stap", async ({ page }) => {
  await openStudio(page);
  await zetHooks(page);
  await zetModel(page, { profielId: "puurUml05", diagramId: "d_h", diagramNaam: "Hooks", elementen: [] });
  await page.getByRole("button", { name: "+ Klasse", exact: true }).first().click();
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  const na = await inStore(page, "puurUml05", `
    const s = store.getState();
    return { namen: Object.values(s.elements).map((e) => e.naam).sort(), nodes: s.diagrams.d_h.nodes.length, log: window.__hookLog.plaatsen };`);
  expect(na.namen).toEqual(["Deel", "K7"]);
  expect(na.nodes).toBe(2);
  expect(na.log).toHaveLength(1);
  expect(na.log[0].diagramId).toBe("d_h");
  expect(typeof na.log[0].positie.x).toBe("number");
  // Eén keer ongedaan maken haalt het geplaatste voorkomen én wat de hook erbij zette weg.
  await inStore(page, "puurUml05", "store.temporal.getState().undo();");
  const terug = await inStore(page, "puurUml05", "return store.getState().diagrams.d_h.nodes.length;");
  expect(terug).toBe(0);
});

test("naVerbindenMetLijn: loslaten op een lijn roept het profiel aan; zonder gevolg geen undo-stap", async ({ page }) => {
  await openStudio(page);
  await zetHooks(page);
  await zetModel(page, { profielId: "puurUml05", diagramId: "d_l", diagramNaam: "Lijn", elementen: [
    { id: "a", naam: "A", type: "klasse", pos: { x: 300, y: 200 } },
    { id: "b", naam: "B", type: "klasse", pos: { x: 900, y: 200 } },
    { id: "c", naam: "C", type: "klasse", pos: { x: 600, y: 520 } },
    { id: "ab", type: "associatie", source: "a", target: "b" },
  ] });
  const lijn = page.locator('.react-flow__edge[data-id="conn:ab"]');
  await expect(lijn).toBeAttached();
  const sleepNaarLijn = async () => {
    const cb = await node(page, "c").boundingBox();
    await page.mouse.click(cb.x + 30, cb.y + cb.height / 2);
    const h = await node(page, "c").locator('.react-flow__handle[data-handleid="source-top"]').boundingBox();
    const ab = await node(page, "a").boundingBox();
    const bb = await node(page, "b").boundingBox();
    // Het midden van de lijn A–B: tussen de rechterrand van A en de linkerrand van B.
    const doel = { x: (ab.x + ab.width + bb.x) / 2, y: ab.y + ab.height / 2 };
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(doel.x, doel.y, { steps: 14 });
    await page.mouse.up();
  };
  const stappen = () => inStore(page, "puurUml05", "return store.temporal.getState().pastStates.length;");

  // De hook weigert: er gebeurt niets en er komt geen undo-stap bij.
  await page.evaluate(() => { window.__hookWeiger = true; });
  const voor = await stappen();
  await sleepNaarLijn();
  await expect.poll(() => page.evaluate(() => window.__hookLog.lijn.length)).toBe(1);
  expect(await stappen()).toBe(voor);
  await expect(page.locator(".dc-contextmenu")).toHaveCount(0);

  // De hook doet iets: één undo-stap, en ongedaan maken zet het terug.
  await page.evaluate(() => { window.__hookWeiger = false; });
  await sleepNaarLijn();
  await expect.poll(() => inStore(page, "puurUml05", "return store.getState().elements.c.naam;")).toBe("aangesloten");
  const log = await page.evaluate(() => window.__hookLog.lijn[1]);
  expect(log.bronId).toBe("c");
  expect(log.connectorId).toBe("ab");
  expect(log.diagramId).toBe("d_l");
  expect(Math.abs(log.punt.y - 235)).toBeLessThan(60);
  expect(await stappen()).toBe(voor + 1);
  await inStore(page, "puurUml05", "store.temporal.getState().undo();");
  expect(await inStore(page, "puurUml05", "return store.getState().elements.c.naam;")).toBe("C");
  // Er is geen lijn naar een lijn ontstaan.
  expect(await inStore(page, "puurUml05", "return Object.values(store.getState().elements).filter((e) => e.source).length;")).toBe(1);
});
