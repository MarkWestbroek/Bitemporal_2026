// Studio — een deel in de buik van het geheel (Mark 06-12): een compositie of aggregatie zegt niet
// "zit in", dus een ArchiMate-component is geen container. Het deel erbinnen tekenen is een
// weergave van de relatie: de lijn verdwijnt, de naam van het geheel staat bovenaan, het geheel
// ligt onder zijn deel, en bij het verslepen schuift het deel mee. Het model verandert niet.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, node, wachtOpNode } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const naamY = (page, id) =>
  node(page, id).evaluate((n) => {
    const t = n.querySelector("text[data-dc-naam]");
    return Math.round(t.getBoundingClientRect().top - n.getBoundingClientRect().top);
  });

test("deel binnen het geheel: naam boven, geheel onderop, lijn weg, meeslepen; erbuiten: zoals het was", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "archimate05", diagramId: "d_app", diagramNaam: "App", elementen: [
    // Het deel staat eerder in het diagram dan het geheel: zonder de stapel dekt het geheel hem af.
    { id: "deel", naam: "Medewerkers", type: "app-component", pos: { x: 160, y: 480 }, size: { width: 180, height: 60 } },
    { id: "app", naam: "Organisatie", type: "app-component", pos: { x: 120, y: 400 }, size: { width: 420, height: 240 } },
    { id: "los", naam: "Notificaties", type: "app-component", pos: { x: 600, y: 400 }, size: { width: 200, height: 80 } },
    { id: "r1", type: "compositie", source: "app", target: "deel" },
    { id: "r2", type: "compositie", source: "app", target: "los" },
  ] });
  // De posities liggen laag: de Maken-balk van ArchiMate dekt de bovenkant van het canvas af.
  await wachtOpNode(page, "app");
  await wachtOpNode(page, "deel");

  // Naam van het geheel in de kopstrook; een element zonder deel in zijn buik houdt hem in het midden.
  await expect.poll(() => naamY(page, "app")).toBeLessThan(26);
  expect(await naamY(page, "los")).toBeGreaterThan(26);
  // Het geheel ligt onder zijn deel: op het midden van het deel raak je het deel.
  const d = await node(page, "deel").boundingBox();
  const geraakt = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".react-flow__node")?.dataset.id, [d.x + d.width / 2, d.y + d.height / 2]);
  expect(geraakt).toBe("deel");
  // De lijn naar het deel erbinnen is weg; die naar het deel erbuiten staat er.
  await expect(page.locator('.react-flow__edge[data-id="conn:r2"]')).toBeVisible();
  await expect(page.locator('.react-flow__edge[data-id="conn:r1"]')).toHaveCount(0);

  // Versleep het geheel bij zijn kopstrook: het deel schuift mee, het losse element niet.
  const a = await node(page, "app").boundingBox();
  await page.mouse.move(a.x + 60, a.y + 12);
  await page.mouse.down();
  await page.mouse.move(a.x + 90, a.y + 30, { steps: 6 });
  await page.mouse.move(a.x + 120, a.y + 52, { steps: 6 });
  await page.mouse.up();
  const pos = () => inStore(page, "archimate05", 'const n = store.getState().diagrams.d_app.nodes; return Object.fromEntries(n.map((k) => [k.elementId, [Math.round(k.position.x), Math.round(k.position.y)]]));');
  await expect.poll(async () => (await pos()).app[0]).toBeGreaterThan(140);
  const p = await pos();
  expect([p.deel[0] - p.app[0], p.deel[1] - p.app[1]]).toEqual([40, 80]);
  expect(p.los).toEqual([600, 400]);
  // Geen lidmaatschap: de relaties zijn dezelfde twee composities.
  expect(await inStore(page, "archimate05", 'return Object.values(store.getState().elements).filter((e) => e.source).map((e) => e.elementType + ":" + e.source + ">" + e.target).sort();'))
    .toEqual(["compositie:app>deel", "compositie:app>los"]);

  // Sleep het deel eruit: de naam van het geheel gaat terug naar het midden, de lijn komt terug.
  const d2 = await node(page, "deel").boundingBox();
  await page.mouse.move(d2.x + 20, d2.y + 30);
  await page.mouse.down();
  await page.mouse.move(d2.x + 200, d2.y + 20, { steps: 6 });
  await page.mouse.move(d2.x + 470, d2.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => naamY(page, "app")).toBeGreaterThan(26);
  await expect(page.locator('.react-flow__edge[data-id="conn:r1"]')).toBeVisible();
});
