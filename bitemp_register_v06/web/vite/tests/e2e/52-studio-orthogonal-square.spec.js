// Studio — Orthogonal Square (Mark 06-12, naar EA): een hoekige lijn met knikken blijft haaks als
// een element verschuift of een stuk lijn versleept wordt, en hoeken klappen in. Zie
// src/diagramcore/canvas/haakseLijn.js en docs/plans/2026-12-06 Orthogonal Square.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

/** De punten van het pad van een edge. */
const punten = (page, id) =>
  page.evaluate((id) => {
    const p = document.querySelector(`.react-flow__edge[data-id="${id}"] path.react-flow__edge-path`);
    const g = (p?.getAttribute("d") || "").match(/-?\d+(\.\d+)?/g)?.map(Number) || [];
    const uit = [];
    for (let i = 0; i + 1 < g.length; i += 2) uit.push({ x: g[i], y: g[i + 1] });
    return uit;
  }, id);
const allesHaaks = (pts) => pts.length >= 2 && pts.every((q, i) => i === 0 || Math.abs(q.x - pts[i - 1].x) < 0.6 || Math.abs(q.y - pts[i - 1].y) < 0.6);

test("hoekig met knikken blijft haaks bij verschuiven, slepen en inklappen", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "diagram05", diagramId: "d_os", diagramNaam: "Haaks", elementen: [
    { id: "P", naam: "Partij", type: "entiteit", pos: { x: 300, y: 200 } },
    { id: "M", naam: "Advies", type: "entiteit", pos: { x: 700, y: 600 } },
    { id: "r", naam: "", type: "relatie", source: "P", target: "M" },
  ] });
  // Een Z: onder P uit, op y 450 naar rechts, dan omlaag naar M.
  await inStore(page, "diagram05", 'store.getState().zetLijnen("d_os", { r: { vorm: "hoekig", knikken: [{ x: 340, y: 450 }, { x: 740, y: 450 }] } });');
  await expect.poll(async () => (await punten(page, "conn:r")).length).toBe(4);
  expect(allesHaaks(await punten(page, "conn:r"))).toBe(true);

  // M schuift ver naar rechts: het laatste stuk blijft haaks (er komt een hoek bij).
  await inStore(page, "diagram05", 'store.getState().updateNodePosition("d_os", "M", { x: 1000, y: 600 });');
  await expect.poll(async () => (await punten(page, "conn:r")).at(-1)?.x ?? 0).toBeGreaterThan(900);
  expect(allesHaaks(await punten(page, "conn:r"))).toBe(true);

  // Het horizontale stuk 40 px omlaag slepen: bewaard, en nog steeds haaks.
  const pts = await punten(page, "conn:r");
  const i = pts.findIndex((q, j) => j > 0 && Math.abs(q.y - pts[j - 1].y) < 0.6 && Math.abs(q.x - pts[j - 1].x) > 100);
  const vlak = await page.locator(".react-flow__viewport").evaluate((el) => {
    const r = el.getBoundingClientRect();
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return { x: r.x - (r.x - el.parentElement.getBoundingClientRect().x) + m.e, y: el.parentElement.getBoundingClientRect().y + m.f, k: m.a };
  });
  const sx = vlak.x + ((pts[i - 1].x + pts[i].x) / 2) * vlak.k;
  const sy = vlak.y + pts[i].y * vlak.k;
  await page.locator('.react-flow__edge[data-id="conn:r"]').click({ position: { x: 1, y: 1 }, force: true }).catch(() => {});
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx, sy + 20, { steps: 4 });
  await page.mouse.move(sx, sy + 40, { steps: 4 });
  await page.mouse.up();
  // Het gesleepte stuk ligt nu ~40 px lager (in flow-coördinaten: 40 / zoom).
  await expect.poll(() => inStore(page, "diagram05", 'return Math.max(...(store.getState().diagrams.d_os.lijnen.r.knikken || []).map((k) => k.y));')).toBeGreaterThan(pts[i].y + 30 / vlak.k);
  expect(allesHaaks(await punten(page, "conn:r"))).toBe(true);

  // M recht onder P en knikken die bijna recht liggen: alles klapt in tot één recht stuk.
  await inStore(page, "diagram05", 'const s = store.getState(); s.updateNodePosition("d_os", "M", { x: 300, y: 600 }); s.zetLijnen("d_os", { r: { vorm: "hoekig", knikken: [{ x: 340, y: 450 }, { x: 343, y: 450 }] } });');
  await expect.poll(async () => (await punten(page, "conn:r")).length).toBe(2);
  expect(allesHaaks(await punten(page, "conn:r"))).toBe(true);
});
