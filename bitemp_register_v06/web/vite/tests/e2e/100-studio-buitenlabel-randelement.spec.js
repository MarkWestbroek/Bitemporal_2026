// Studio — het naamlabel van een randelement staat aan de buitenkant van zijn gastheer
// (gemeld door AI-INRICHTEN, Mark 09-12): het label van een timer op de bovenrand van een taak
// stond dwars door de taaknaam. BPMN: een taak met een boundary event op elke rand.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, node } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const P = "bpmnMotor05";
const rand = (id, naam, pos) => ({ id, naam, type: "boundary-event", data: { randVan: "t", soort: "timer" }, pos });

test("buitenlabel van een boundary event: boven, links, rechts of onder de taak, nooit erin", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: P, diagramId: "d_bl", diagramNaam: "Labels", elementen: [
    { id: "t", naam: "Vastleggen aanvullende gegevens", type: "taak", pos: { x: 400, y: 300 }, size: { width: 220, height: 110 } },
    rand("b", "Termijn boven", { x: 97, y: -13 }),
    rand("o", "Termijn onder", { x: 97, y: 97 }),
    rand("l", "Termijn links", { x: -13, y: 42 }),
    rand("r", "Termijn rechts", { x: 207, y: 42 }),
  ] });
  const taak = await node(page, "t").boundingBox();
  const label = (id) => node(page, id).locator(".dc-buitenlabel");
  await expect(label("b")).toHaveClass(/is-boven/);
  await expect(label("l")).toHaveClass(/is-links/);
  await expect(label("r")).toHaveClass(/is-rechts/);
  await expect(label("o")).not.toHaveClass(/is-(boven|links|rechts)/);
  const vak = async (id) => label(id).boundingBox();
  const b = await vak("b");
  const o = await vak("o");
  const l = await vak("l");
  const r = await vak("r");
  expect(b.y + b.height).toBeLessThanOrEqual(taak.y + 1);
  expect(o.y).toBeGreaterThanOrEqual(taak.y + taak.height - 1);
  expect(l.x + l.width).toBeLessThanOrEqual(taak.x + 1);
  expect(r.x).toBeGreaterThanOrEqual(taak.x + taak.width - 1);
});
