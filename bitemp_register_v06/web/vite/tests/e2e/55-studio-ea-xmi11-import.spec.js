// Studio — EA XMI 1.1 importeren (Mark 07-12, OrthSquareTestUML.xml): de lezer draait in de
// browser (DOMParser, windows-1252), het model gaat in puur-uml en de Orthogonal Square-lijn
// staat op het canvas met alleen haakse stukken.
import { test, expect } from "@playwright/test";
import { openStudio } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

test("EA XMI 1.1 met een Orthogonal Square-lijn: haaks op het canvas", async ({ page }) => {
  await openStudio(page);
  const diagramId = await page.evaluate(async () => {
    const base = location.origin + "/viz/react/";
    const bytes = await (await fetch(base + "src/diagramprofielen/ea/fixtures/OrthSquareTestUML.xml")).arrayBuffer();
    const { xmi11NaarQea } = await import(base + "src/diagramprofielen/ea/xmi11NaarQea.js");
    const { qeaNaarPuurUml } = await import(base + "src/diagramprofielen/ea/qeaNaarPuurUml.js");
    const reg = await import(base + "src/studio/profieltypeRegistry.js");
    const { menuBus } = await import(base + "src/studio/menuBus.js");
    const { bron, wortelPakket } = xmi11NaarQea(new TextDecoder("windows-1252").decode(bytes));
    const m = qeaNaarPuurUml(bron, { packageId: wortelPakket });
    let p = null;
    for (let i = 0; i < 150 && !p; i++) {
      p = reg.getProfieltype("puurUml05");
      if (!p) await new Promise((r) => setTimeout(r, 100));
    }
    p.useStore.getState().laadModel({ diagramTypeId: m.diagramTypeId, elements: m.elements, diagrams: m.diagrams });
    const d = Object.values(m.diagrams).find((x) => x.naam === "UML - klasse");
    menuBus.emit("studio:open-diagram", { profielId: "puurUml05", diagramId: d.id });
    return d.id;
  });
  expect(diagramId).toBeTruthy();
  const edge = page.locator('.react-flow__edge[data-id^="conn:ea-724ebdb7"] path.react-flow__edge-path').first();
  await expect(edge).toBeAttached();
  const pts = await edge.evaluate((p) => {
    const g = (p.getAttribute("d") || "").match(/-?\d+(\.\d+)?/g)?.map(Number) || [];
    const uit = [];
    for (let i = 0; i + 1 < g.length; i += 2) uit.push({ x: g[i], y: g[i + 1] });
    return uit;
  });
  // Zes waypoints + twee uiteinden; elk stuk horizontaal of verticaal.
  expect(pts.length).toBe(8);
  expect(pts.every((q, i) => i === 0 || Math.abs(q.x - pts[i - 1].x) < 0.6 || Math.abs(q.y - pts[i - 1].y) < 0.6)).toBe(true);

  // EA toonde geen + - # (HideQuals=1): Omnium ook niet. Schakelaar aan → "-attr1" (private).
  const klasse = page.locator('.react-flow__node[data-id="ea-b334070e-1b2d-49ff-ac08-2822199ce03c"]');
  await expect(klasse).toContainText("attr1");
  await expect(klasse).not.toContainText("-attr1");
  await page.evaluate(async (id) => {
    const reg = await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js");
    reg.getProfieltype("puurUml05").useStore.getState().updateDiagramStijl(id, { verbergZichtbaarheid: false });
  }, diagramId);
  await expect(klasse).toContainText("-attr1");
});
