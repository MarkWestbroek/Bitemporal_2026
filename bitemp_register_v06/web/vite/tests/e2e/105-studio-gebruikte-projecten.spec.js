// Studio — gebruikte projecten (10-12, Mark; plan "2026-12-10 Gebruikte projecten", fase 0 t/m 2):
// een project gebruikt een ander project by reference, zonder kopiëren.
//  1. Project → Gebruikte projecten…: een project uit een bestand gaan gebruiken. Het staat in
//     de boom als eigen wortel met een slotje, met zijn mappen en elementen, alleen-lezen.
//  2. Een eigenschap die naar een element verwijst (hier het type van een BPMN-data-object) kiest
//     eerst het project; de waarde is {projectId, profielId, elementId} en het element staat niet
//     in het werkproject.
//  3. De regel staat in het werkbestand (structuur.gebruikt); niet meer gebruiken haalt haar weg
//     en de verwijzing lost dan niet meer op.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, inModelleren, node, wachtOpNode } from "./helpers/studio.js";

test.use({ viewport: { width: 1600, height: 1000 } });

const BASIS = {
  formaat: "studio-project",
  versie: 4,
  project: { id: "basis-proef", naam: "Basisdomein" },
  structuur: {
    mappen: { m1: { id: "m1", naam: "Partijen", ouderId: null, volgorde: 1 } },
    plaatsing: { "el::diagram05::e_persoon": "m1", "diagram05::d_basis": "m1" },
  },
  profielen: {
    diagram05: {
      diagramTypeId: "canoniek-uml",
      elements: {
        e_persoon: { id: "e_persoon", naam: "Persoon", elementType: "entiteit", compartimenten: [], data: {} },
        e_adres: { id: "e_adres", naam: "Adres", elementType: "entiteit", compartimenten: [], data: {} },
      },
      diagrams: { d_basis: { id: "d_basis", naam: "Basis", diagramType: "canoniek-uml", nodes: [{ elementId: "e_persoon", position: { x: 40, y: 40 } }], edges: [] } },
    },
  },
};

async function openBeheer(page) {
  await page.locator('[data-tour="menu-project"]').first().click();
  await page.getByText("Gebruikte projecten…").first().click();
}

test("een project uit een bestand gebruiken, ernaar verwijzen in een eigenschap, en weer loslaten", async ({ page }) => {
  test.setTimeout(120_000);
  await openStudio(page);
  // Het canonieke model is in het werkproject leeg (en blijft dat).
  await zetModel(page, { profielId: "diagram05", diagramId: "d_leeg", diagramNaam: "Leeg", open: false, elementen: [] });
  await zetModel(page, { profielId: "bpmnMotor05", diagramId: "d_proces", diagramNaam: "Oppakken", elementen: [
    { id: "t1", naam: "Toets", type: "taak", pos: { x: 300, y: 600 } },
    { id: "do1", naam: "Aanvrager", type: "data-object", pos: { x: 320, y: 420 } },
    { id: "a1", type: "data-associatie", source: "do1", target: "t1" },
  ] });
  await wachtOpNode(page, "do1");
  await expect(page.getByTestId("gebruikte-projecten")).toHaveCount(0);

  // 1. Gaan gebruiken, uit een bestand.
  await openBeheer(page);
  const dialoog = page.locator(".studio-dialoog");
  await expect(dialoog).toContainText("gebruikt nog geen ander project");
  await dialoog.locator("select").selectOption("bestand");
  const chooser = page.waitForEvent("filechooser");
  await dialoog.getByRole("button", { name: "Verder", exact: true }).click();
  await (await chooser).setFiles({ name: "basis.studio-project.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(BASIS), "utf8") });

  const sectie = page.getByTestId("gebruikte-projecten");
  await expect(sectie).toBeVisible();
  const wortel = sectie.getByTestId("gebruikt-project");
  await expect(wortel).toHaveAttribute("data-status", "geladen");
  await expect(wortel).toContainText("🔒 Basisdomein");
  expect(await inModelleren(page, "return ms.getState().gebruikt;")).toEqual({ "basis-proef": { id: "basis-proef", naam: "Basisdomein", concept: true, bron: "bestand" } });

  // De boom van het gebruikte project: de map, en daarin het element en het diagram; Adres hangt los.
  await wortel.click();
  await expect(sectie.getByTestId("gebruikt-element")).toHaveCount(1);
  await expect(sectie.getByTestId("gebruikt-element")).toHaveAttribute("data-verwijzing", "basis-proef::diagram05::e_adres");
  await sectie.getByTestId("gebruikt-map").click();
  await expect(sectie.getByTestId("gebruikt-element")).toHaveCount(2);
  await expect(sectie.getByTestId("gebruikt-diagram")).toContainText("Basis");
  // Niets gekopieerd: het werkproject heeft geen entiteiten.
  expect(await inStore(page, "diagram05", "return Object.keys(store.getState().elements);")).toEqual([]);

  // 2. Verwijzen: het type van het data-object uit het gebruikte project.
  await node(page, "do1").click({ position: { x: 24, y: 14 } });
  const kiezer = page.getByTestId("element-verwijzing-type");
  await expect(kiezer).toBeVisible();
  await page.getByTestId("element-verwijzing-project-type").selectOption("basis-proef");
  await kiezer.locator('select[title="profiel"]').selectOption("diagram05");
  await kiezer.locator("select").nth(2).selectOption("e_persoon");
  const type = () => inStore(page, "bpmnMotor05", "return store.getState().elements.do1.data.type;");
  await expect.poll(type).toEqual({ projectId: "basis-proef", profielId: "diagram05", elementId: "e_persoon" });
  expect(await inStore(page, "diagram05", "return Object.keys(store.getState().elements);")).toEqual([]);

  // De regel reist mee in het werkbestand.
  await page.locator('[data-tour="menu-project"]').first().click();
  await page.getByText("Projectinformatie…").first().click();
  await expect(page.locator(".studio-dialoog")).toContainText("Basisdomein (laatste stand) — geladen, 2 elementen");
  await page.locator(".studio-dialoog").getByRole("button", { name: "OK" }).click();

  // 3. Niet meer gebruiken: de regel en de sectie zijn weg, de verwijzing blijft staan.
  await openBeheer(page);
  await expect(page.locator(".studio-dialoog")).toContainText("• Basisdomein (laatste stand) — geladen, 2 elementen");
  await page.locator(".studio-dialoog").locator("select").selectOption("weg:basis-proef");
  await page.locator(".studio-dialoog").getByRole("button", { name: "Verder", exact: true }).click();
  await page.locator(".studio-dialoog").getByRole("button", { name: "Niet meer gebruiken", exact: true }).click();
  await expect(page.getByTestId("gebruikte-projecten")).toHaveCount(0);
  expect(await inModelleren(page, "return ms.getState().gebruikt;")).toEqual({});
  expect(await type()).toEqual({ projectId: "basis-proef", profielId: "diagram05", elementId: "e_persoon" });
  // De kiezer toont het project dan als niet geladen.
  await node(page, "do1").click({ position: { x: 24, y: 14 } });
  await expect(page.getByTestId("element-verwijzing-project-type").locator("option:checked")).toContainText("niet geladen");
});
