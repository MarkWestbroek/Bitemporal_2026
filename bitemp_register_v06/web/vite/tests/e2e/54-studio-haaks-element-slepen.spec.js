// Studio — Orthogonal Square, plan stap 4 (Mark 07-12): een element met de muis verslepen werkt de
// bewaarde knikken van de hoekige lijn bij, in dezelfde undo-stap als de verplaatsing.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, node } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const knikken = (page) => inStore(page, "diagram05", 'return JSON.stringify(store.getState().diagrams.d_sl.lijnen?.r?.knikken || []);');
const positie = (page) => inStore(page, "diagram05", 'return JSON.stringify(store.getState().diagrams.d_sl.nodes.find((n) => n.elementId === "M").position);');

test("element slepen: knikken mee bijgewerkt, één Ctrl+Z zet beide terug", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "diagram05", diagramId: "d_sl", diagramNaam: "Slepen", elementen: [
    { id: "P", naam: "Partij", type: "entiteit", pos: { x: 250, y: 150 } },
    { id: "M", naam: "Advies", type: "entiteit", pos: { x: 550, y: 400 } },
    { id: "r", naam: "", type: "relatie", source: "P", target: "M" },
  ] });
  await inStore(page, "diagram05", 'store.getState().zetLijnen("d_sl", { r: { vorm: "hoekig", knikken: [{ x: 290, y: 320 }, { x: 590, y: 320 }] } });');
  await expect(node(page, "M")).toBeVisible();
  const voorK = await knikken(page);
  const voorP = await positie(page);

  // M met de muis 250 px naar links slepen (op de kop, niet op een veld).
  const box = await node(page, "M").boundingBox();
  const x = box.x + box.width / 2, y = box.y + 12;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 120, y, { steps: 6 });
  await page.mouse.move(x - 250, y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => positie(page)).not.toBe(voorP);
  const naK = await knikken(page);
  expect(naK).not.toBe(voorK);
  // Alle bewaarde knikken samen met de uiteinden haaks: elk stuk horizontaal of verticaal.
  const ks = JSON.parse(naK);
  expect(ks.every((k, i) => i === 0 || k.x === ks[i - 1].x || k.y === ks[i - 1].y)).toBe(true);

  // Eén Ctrl+Z: positie én knikken terug.
  await page.keyboard.press("Control+z");
  await expect.poll(() => positie(page)).toBe(voorP);
  expect(await knikken(page)).toBe(voorK);
});
