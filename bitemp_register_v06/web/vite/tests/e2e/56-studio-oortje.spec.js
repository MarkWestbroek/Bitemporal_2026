// Studio — het oortje (zelf-lus) klein en bij de rustigste hoek (Mark 07-12: "Oortjes niet kruisen
// met andere lijnen. De oortjes mogen kleiner zijn."). Zie zwevendeRand.lusGeometrie/kiesLusHoek.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const punten = (page, id) =>
  page.evaluate((id) => {
    const p = document.querySelector(`.react-flow__edge[data-id="${id}"] path.react-flow__edge-path`);
    const g = (p?.getAttribute("d") || "").match(/-?\d+(\.\d+)?/g)?.map(Number) || [];
    const uit = [];
    for (let i = 0; i + 1 < g.length; i += 2) uit.push({ x: g[i], y: g[i + 1] });
    return uit;
  }, id);

test("oortje: klein, bij de hoek waar geen andere lijn aankomt", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "diagram05", diagramId: "d_oor", diagramNaam: "Oortje", elementen: [
    { id: "E", naam: "OrganisatorischeEenheid", type: "entiteit", pos: { x: 300, y: 200 } },
    { id: "F", naam: "Functie", type: "entiteit", pos: { x: 800, y: 200 } },
    { id: "lus", naam: "hoofd", type: "relatie", source: "E", target: "E" },
    { id: "r", naam: "heeft", type: "relatie", source: "E", target: "F" },
  ] });
  await expect.poll(async () => (await punten(page, "conn:lus")).length).toBe(5);
  const rect = await inStore(page, "diagram05", 'const n = store.getState().diagrams.d_oor.nodes.find((x) => x.elementId === "E"); return n.position;');
  const pts = await punten(page, "conn:lus");
  // Rechts komt "heeft" aan → het oortje zit linksboven: vertrekt op de bovenkant, komt links binnen.
  expect(pts[0].y).toBeCloseTo(rect.y, 0);
  expect(pts[0].x).toBeLessThanOrEqual(rect.x + 30.5);
  expect(pts[4].x).toBeCloseTo(rect.x, 0);
  // Klein: steekt 24 px uit.
  expect(Math.min(...pts.map((q) => q.y))).toBeCloseTo(rect.y - 24, 0);
  expect(Math.min(...pts.map((q) => q.x))).toBeCloseTo(rect.x - 24, 0);
});
