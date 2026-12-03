// @ts-check
// Het ADR-profiel (BACKLOG ADR-1; MADR): een besluit met opties op het canvas, de lijnen kiest en
// vervangt, en de taal in de set Architectuur.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, node, wachtOpNode } from "./helpers/studio.js";

test.describe("Besluiten (ADR)", () => {
  test("een besluit toont nummer, uitkomst en status; een optie zijn voor- en nadelen", async ({ page }) => {
    await openStudio(page);
    await zetModel(page, {
      profielId: "adr05",
      diagramId: "d_adr",
      diagramNaam: "Besluiten",
      elementen: [
        { id: "b15", naam: "MADR als formaat voor ADR's", type: "besluit", pos: { x: 80, y: 80 }, data: { nummer: "ADR-0015", status: "aanvaard", datum: "2026-12-03", besluit: "We leggen besluiten vast in de vorm van MADR.", context: "Staat niet in de doos." } },
        { id: "b14", naam: "Oud besluit", type: "besluit", pos: { x: 80, y: 380 }, data: { nummer: "ADR-0014", status: "vervangen" } },
        { id: "o1", naam: "MADR", type: "optie", pos: { x: 480, y: 60 }, data: { voordelen: "superset van wat we hebben", nadelen: "meer velden" } },
        { id: "o2", naam: "Nygard", type: "optie", pos: { x: 480, y: 240 }, data: {} },
        { id: "r1", naam: "", type: "kiest", source: "b15", target: "o1", pos: { x: 0, y: 0 } },
        { id: "r2", naam: "", type: "overweegt", source: "b15", target: "o2", pos: { x: 0, y: 0 } },
        { id: "r3", naam: "", type: "vervangt", source: "b15", target: "b14", pos: { x: 0, y: 0 } },
      ],
    });
    await wachtOpNode(page, "b15");
    const besluit = node(page, "b15");
    await expect(besluit).toContainText("ADR-0015");
    await expect(besluit).toContainText("We leggen besluiten vast in de vorm van MADR.");
    await expect(besluit).toContainText("aanvaard");
    await expect(besluit).toContainText("2026-12-03");
    await expect(besluit).not.toContainText("Staat niet in de doos");
    await expect(node(page, "o1")).toContainText("+ superset van wat we hebben");
    await expect(node(page, "o1")).toContainText("− meer velden");
    await expect(page.locator(".react-flow__edge")).toHaveCount(3);
    await expect(page.locator(".react-flow")).toContainText("kiest");
    await expect(page.locator(".react-flow")).toContainText("vervangt");
  });

  test("de taal staat in de set Architectuur", async ({ page }) => {
    await openStudio(page);
    const sets = await page.evaluate(async () => {
      const m = await import(location.origin + "/viz/react/src/studio/profielsets.js");
      return m.setsVan("adr05");
    });
    expect(sets).toEqual(["architectuur"]);
  });
});
