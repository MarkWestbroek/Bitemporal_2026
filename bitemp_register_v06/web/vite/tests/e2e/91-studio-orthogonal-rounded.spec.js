// Studio — Orthogonal Rounded (Mark 08-12, naar EA): dezelfde hoekige lijn als Orthogonal Square,
// met een boogje in elke hoek. Het rechtsklikmenu wisselt tussen "Hoekig" en "Hoekig, afgerond"
// zonder de knikken te wissen. Zie src/diagramcore/canvas/haakseLijn.js (afgerondPad) en
// src/diagramcore/model/lijnvorm.js (stijlLijn).
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const pad = (page, id) =>
  page.evaluate((id) => document.querySelector(`.react-flow__edge[data-id="${id}"] path.react-flow__edge-path`)?.getAttribute("d") || "", id);

/** Rechtsklik op het midden van het horizontale stuk (flow y 450) en kies een menu-item. */
async function kiesLijnvorm(page, label, niet = null) {
  const vlak = await page.locator(".react-flow__viewport").evaluate((el) => {
    const r = el.parentElement.getBoundingClientRect();
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return { x: r.x + m.e, y: r.y + m.f, k: m.a };
  });
  await page.mouse.click(vlak.x + 540 * vlak.k, vlak.y + 450 * vlak.k, { button: "right" });
  await page.locator(".dc-contextmenu-item", { hasText: label, ...(niet ? { hasNotText: niet } : {}) }).first().click();
}

test("hoekig ↔ hoekig, afgerond via het rechtsklikmenu: boogjes erbij en eraf, knikken blijven", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "diagram05", diagramId: "d_or", diagramNaam: "Afgerond", elementen: [
    { id: "P", naam: "Partij", type: "entiteit", pos: { x: 300, y: 200 } },
    { id: "M", naam: "Advies", type: "entiteit", pos: { x: 700, y: 600 } },
    { id: "r", naam: "", type: "relatie", source: "P", target: "M" },
  ] });
  await inStore(page, "diagram05", 'store.getState().zetLijnen("d_or", { r: { vorm: "hoekig", knikken: [{ x: 340, y: 450 }, { x: 740, y: 450 }] } });');
  await expect.poll(() => pad(page, "conn:r")).toMatch(/^M [^Q]+$/);

  await kiesLijnvorm(page, "Hoekig, afgerond");
  await expect.poll(() => inStore(page, "diagram05", 'const l = store.getState().diagrams.d_or.lijnen.r; return [l.vorm, l.hoeken, l.knikken.length];')).toEqual(["hoekig", "rond", 2]);
  await expect.poll(async () => ((await pad(page, "conn:r")).match(/Q/g) || []).length, { message: "twee hoeken, twee boogjes" }).toBe(2);

  // Terug naar scherp: de boogjes weg, de knikken nog steeds.
  await kiesLijnvorm(page, "Hoekig", "afgerond");
  await expect.poll(() => inStore(page, "diagram05", 'const l = store.getState().diagrams.d_or.lijnen.r; return [l.vorm, l.hoeken ?? null, l.knikken.length];')).toEqual(["hoekig", null, 2]);
  await expect.poll(() => pad(page, "conn:r")).not.toContain("Q");
});
