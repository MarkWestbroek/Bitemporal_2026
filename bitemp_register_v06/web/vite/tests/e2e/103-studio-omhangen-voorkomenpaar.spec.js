// Studio — omhangen van een lijn werkt het voorkomenpaar bij (10-12, Mark; gemeld door
// M2-ELECTRONICA). `diagram.connectorVoorkomens[lijn]` zegt welk voorkomen van bron en doel de
// lijn op dit diagram kiest. Na het omhangen van een uiteinde bleef het oude paar staan; het
// canvas viel dan terug op het kortste paar, maar wie het paar las kreeg het verkeerde voorkomen.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, node } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const P = "puurUml05";
const MODEL = [
  { id: "a", naam: "A", type: "klasse", pos: { x: 100, y: 300 } },
  { id: "b", naam: "B", type: "klasse", pos: { x: 400, y: 300 } },
  { id: "c", naam: "C", type: "klasse", pos: { x: 400, y: 480 } },
  { id: "ab", type: "associatie", source: "a", target: "b" },
];

test("uiteinde naar een ander element: het paar volgt, in één undo-stap", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: P, diagramId: "d_o", diagramNaam: "Omhangen", elementen: MODEL });
  await inStore(page, P, "store.getState().zetDiagram('d_o', { connectorVoorkomens: { ab: { bronNodeId: 'a', doelNodeId: 'b' } } });");
  const paar = () => inStore(page, P, "return store.getState().diagrams.d_o.connectorVoorkomens?.ab || null;");
  const doel = () => inStore(page, P, "return store.getState().elements.ab.target;");
  const stappen = () => inStore(page, P, "return store.temporal.getState().pastStates.length;");
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  const voor = await stappen();

  // Sleep het doel-uiteinde van B naar C.
  const anker = page.locator(".react-flow__edgeupdater-target").first();
  const van = await anker.boundingBox();
  const naar = await node(page, "c").boundingBox();
  await page.mouse.move(van.x + van.width / 2, van.y + van.height / 2);
  await page.mouse.down();
  await page.mouse.move(naar.x + naar.width / 2, naar.y + naar.height / 2, { steps: 15 });
  await page.mouse.up();

  await expect.poll(doel).toBe("c");
  expect(await paar()).toEqual({ bronNodeId: "a", doelNodeId: "c" });
  expect(await stappen()).toBe(voor + 1);

  await inStore(page, P, "store.temporal.getState().undo();");
  expect(await doel()).toBe("b");
  expect(await paar()).toEqual({ bronNodeId: "a", doelNodeId: "b" });
});
