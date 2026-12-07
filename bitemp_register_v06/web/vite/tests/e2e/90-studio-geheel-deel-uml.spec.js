// Studio — geheel en deel in puur-uml zoals EA (2.0.0, Mark 07-12: "zoals EA is meer mijn stijl"):
// deel = bron, geheel = doel, de ruit aan het geheel. Een nieuwe compositie blijft zoals hij is
// getrokken; een oud model (geheel = bron, zonder merkteken) draait bij het laden om.
// Zie diagramprofielen/puur-uml/geheelDeel.js.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

/** Het midden van de ruit (polygon) van een connector, in schermcoördinaten. */
const ruitMidden = (page, id) =>
  page.evaluate((id) => {
    const g = document.querySelector(`.react-flow__edge[data-id="${id}"]`);
    const r = g?.querySelector("polygon")?.getBoundingClientRect();
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  }, id);
const midden = (page, id) =>
  page.locator(`.react-flow__node[data-id="${id}"]`).evaluate((n) => {
    const r = n.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.y, bottom: r.y + r.height };
  });

test("nieuwe compositie: deel → geheel, ruit aan het geheel, gemerkt", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "puurUml05", diagramId: "d_gd", diagramNaam: "Geheel en deel", elementen: [
    { id: "auto", naam: "Auto", type: "klasse", pos: { x: 500, y: 150 } },
    { id: "wiel", naam: "Wiel", type: "klasse", pos: { x: 500, y: 450 } },
    { id: "c1", type: "compositie", source: "wiel", target: "auto" },
  ] });
  await expect(page.locator('.react-flow__edge[data-id="conn:c1"] polygon')).toBeAttached();
  const c = await inStore(page, "puurUml05", 'const c = store.getState().elements.c1; return { source: c.source, target: c.target, merk: c.geheelAanDoel };');
  expect(c).toEqual({ source: "wiel", target: "auto", merk: true });
  await expect.poll(async () => {
    const ruit = await ruitMidden(page, "conn:c1");
    const auto = await midden(page, "auto");
    return ruit ? Math.abs(ruit.y - auto.bottom) < 20 : false;
  }, { message: "de ruit ligt aan de onderkant van Auto (het geheel)" }).toBe(true);
});

test("oud model (geheel = bron) draait bij het laden om", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "puurUml05", elementen: [] });
  await page.evaluate(() => {
    const st = window.__stores.puurUml05.getState();
    st.laadModel({
      diagramTypeId: "puur-uml",
      elements: {
        auto: { id: "auto", naam: "Auto", elementType: "klasse", compartimenten: [], data: {} },
        wiel: { id: "wiel", naam: "Wiel", elementType: "klasse", compartimenten: [], data: {} },
        c1: { id: "c1", naam: "", elementType: "compositie", source: "auto", target: "wiel", compartimenten: [], data: { doelKardinaliteit: "4" } },
      },
      diagrams: {
        d_oud: { id: "d_oud", naam: "Oud", diagramType: "puur-uml", nodes: [
          { elementId: "auto", position: { x: 500, y: 150 } },
          { elementId: "wiel", position: { x: 500, y: 450 } },
        ] },
      },
    });
  });
  await expect.poll(() => inStore(page, "puurUml05", 'const c = store.getState().elements.c1; return [c.source, c.target, c.geheelAanDoel, c.data.bronKardinaliteit];'))
    .toEqual(["wiel", "auto", true, "4"]);
});
