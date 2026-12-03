// Studio — TOGAF-profiel (03-12): een Driver die een Goal "creates", op het canvas in de kleur van
// het domein met de relatienaam op de lijn; de Goal wijst met "komt overeen met" naar een Goal in
// een ArchiMate-model, en dat is een afgeleid kruisverband.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

test("Driver creates Goal; Goal komt overeen met een ArchiMate-Goal", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, {
    profielId: "archimate05",
    diagramId: "am-motivatie",
    open: false,
    elementen: [{ id: "am_goal", type: "goal", naam: "Dienstverlening digitaal", pos: { x: 100, y: 100 } }],
  });
  await zetModel(page, {
    profielId: "togaf05",
    diagramId: "tg-motivatie",
    diagramNaam: "Motivatie",
    elementen: [
      { id: "tg_driver", type: "driver", naam: "Wetgeving", pos: { x: 80, y: 520 } },
      { id: "tg_goal", type: "goal", naam: "Digitaal loket", pos: { x: 480, y: 520 }, data: { archimate: { profielId: "archimate05", elementId: "am_goal" } } },
      { id: "tg_c1", type: "creates", naam: "", source: "tg_driver", target: "tg_goal", pos: { x: 0, y: 0 } },
    ],
  });
  const goal = page.locator('.react-flow__node[data-id="tg_goal"]');
  await expect(goal).toBeVisible({ timeout: 20_000 });
  await expect(goal).toContainText("Digitaal loket");
  // Labels staan los van de lijnen (EdgeLabelRenderer), gekoppeld via data-edge-id.
  await expect(page.locator('.react-flow__edgelabel-renderer [data-edge-id]').filter({ hasText: "creates" })).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath("togaf.png") });

  const links = await page.evaluate(async () => {
    const { afgeleideKoppelingen } = await import(location.origin + "/viz/react/src/diagramcore/model/afgeleideKoppelingen.js");
    const reg = await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js");
    const p = reg.getProfieltype("togaf05");
    return afgeleideKoppelingen({ profielId: "togaf05", elements: p.useStore.getState().elements, elementTypes: p.descriptor.elementTypes })
      .map((l) => [l.rij.elementId, l.kolom.elementId, l.soort]);
  });
  expect(links).toEqual([["tg_goal", "am_goal", "komt overeen met"]]);
});
