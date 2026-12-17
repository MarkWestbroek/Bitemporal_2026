// Studio — verbanden op een veld en een beslisregel zien, leggen, bevestigen en weghalen (17-12, 5b):
// bij een beslisregel zien uit welk wetsartikel hij komt, en dat zelf leggen.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, node } from "./helpers/studio.js";

test.use({ viewport: { width: 1700, height: 1000 } });

const store = (page, fn, arg) => page.evaluate(async ({ fn, arg }) => {
  const basis = location.origin + "/viz/react/src/studio/";
  const { getProfieltype } = await import(basis + "profieltypeRegistry.js");
  const { useKruisStore } = await import(basis + "activities/koppelingenActivity.jsx");
  return new Function("get", "kruis", "arg", fn)((id) => getProfieltype(id).useStore.getState(), useKruisStore.getState(), arg);
}, { fn, arg });
const links = (page) => store(page, "return kruis.links");
const wetten = (page) => store(page, `
  for (const [id, naam] of [["a13", "Awb 4:13"], ["a17", "Awb 4:17"]]) get("archimate05").addElement({ id, naam, elementType: "constraint", data: { bwbVerwijzing: "jci:" + id }, compartimenten: [] });`);

/** In de open dialoog: zoek en kies een wetsartikel. ArchiMate staat voorop: daar staan wetsverwijzingen. */
async function kiesArtikel(page, zoek) {
  const d = page.getByTestId("verband-dialoog");
  await expect(d.getByTestId("verband-taal")).toHaveValue("archimate05");
  await expect(d.getByTestId("verband-soort")).toHaveValue("komt voort uit");
  await d.getByTestId("verband-zoek").fill(zoek);
  await d.getByTestId("verband-element").selectOption({ index: 0 });
  await d.getByTestId("verband-ok").click();
  await expect(d).toHaveCount(0);
}

test("beslisregel: verband leggen, gewijzigd zien en bevestigen, weghalen", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "dmnDrd05", diagramId: "d_drd", diagramNaam: "Tarief", elementen: [{ id: "top", naam: "Tarief", type: "decision", pos: { x: 300, y: 200 } }] });
  await wetten(page);
  await store(page, `get("dmnDrd05").updateElementen({ top: { data: { beslistabel: { naam: "Tarief", hitPolicy: "FIRST", inputs: [], outputs: [{ id: "o1", naam: "tarief", adhoc: true, type: "number", enum: [] }],
    rules: [{ id: "r1", inputEntries: {}, outputEntries: { o1: "5" } }, { id: "r2", inputEntries: {}, outputEntries: { o1: "10" } }] } } } });`);
  await node(page, "top").click({ position: { x: 20, y: 10 } });
  await page.getByTestId("beslistabel-bewerken").click();
  const dlg = page.getByTestId("beslistabel-dialoog");
  const regel = dlg.getByTestId("verbanden-regel").first();
  await regel.getByRole("button").first().click();
  await regel.getByTestId("verband-leggen").click();
  // Escape sluit alleen de bovenste dialoog.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("verband-dialoog")).toHaveCount(0);
  await expect(dlg).toBeVisible();
  await regel.getByTestId("verband-leggen").click();
  await kiesArtikel(page, "4:13");
  await expect(regel.getByTestId("verband-regel")).toContainText("komt voort uit → Awb 4:13");
  let l = await links(page);
  expect(l).toHaveLength(1);
  expect([l[0].rij.deel.soort, l[0].rij.deel.id, l[0].kolom.elementId]).toEqual(["regel", "r1", "a13"]);

  // De regel wijzigen: meteen te zien; bevestigen kan pas na opslaan.
  await dlg.locator("tbody tr").first().locator("input.dmn-cell-input").fill("6");
  await expect(regel.getByTestId("verband-regel")).toHaveAttribute("data-stand", "gewijzigd");
  await expect(regel.getByTestId("verband-bevestig")).toBeDisabled();
  await expect(regel.getByTestId("verband-leggen")).toBeDisabled();
  await dlg.getByTestId("beslistabel-opslaan").click();

  // In Eigenschappen van de beslissing: het verband met zijn regel, en daar bevestigen.
  const sectie = page.getByTestId("element-verbanden");
  await expect(sectie).toContainText('regel "anders → 6" (gewijzigd; bij het koppelen: "anders → 5")');
  await sectie.getByTestId("verband-bevestig").click();
  await expect(sectie.getByTestId("verband-regel")).toHaveAttribute("data-stand", "goed");
  l = await links(page);
  expect([l.length, l[0].rij.deel.naam]).toEqual([1, "anders → 6"]);
  await page.screenshot({ path: "test-results/verband-inspector.png" });
  await sectie.getByTestId("verband-weg").click();
  expect(await links(page)).toHaveLength(0);
});

test("formulierveld: verband leggen geeft een uuid zonder stempel of undo-stap; verhuizen houdt het verband", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "formulierdiagram", diagramId: "d_f", diagramNaam: "Beoordelen", elementen: [
    { id: "g1", naam: "Besluit", type: "groep", pos: { x: 200, y: 150 } }, { id: "g2", naam: "Motivering", type: "groep", pos: { x: 600, y: 150 } }] });
  await wetten(page);
  await store(page, `get("formulierdiagram").updateElement("g1", { compartimenten: [{ compartmentType: "velden", velden: [{ naam: "Reden", fieldType: "veld", data: { bron: "dossier", bronPad: "/reden", label: "Reden" } }] }] });`);
  await node(page, "g1").click({ position: { x: 20, y: 10 } });
  await expect(page.getByTestId("verbanden-veld")).toHaveCount(0); // zonder verband alleen in de details
  await page.getByTitle(/\d+ details/).first().click();
  await page.getByTestId("verbanden-veld").getByRole("button").first().click();
  await page.getByTestId("verbanden-veld").getByTestId("verband-leggen").click();
  await kiesArtikel(page, "jci:a17");
  const [l] = await links(page);
  const veld = await store(page, `return get("formulierdiagram").elements.g1`);
  expect(l.rij.deel).toEqual({ soort: "veld", id: veld.compartimenten[0].velden[0].data.uuid, naam: "Reden" });
  expect(l.rij.deel.id).toMatch(/^[0-9a-f-]{36}$/);

  // Herindelen: het veld naar de andere groep, met een andere naam.
  await store(page, `
    const s = get("formulierdiagram"); const v = s.elements.g1.compartimenten[0].velden[0];
    s.updateElementen({ g1: { compartimenten: [{ compartmentType: "velden", velden: [] }] }, g2: { compartimenten: [{ compartmentType: "velden", velden: [{ ...v, naam: "Toelichting" }] }] } });`);
  await node(page, "g2").click({ position: { x: 20, y: 10 } });
  await expect(page.getByTestId("element-verbanden")).toContainText('veld "Toelichting"');
  await expect(page.getByTestId("element-verbanden")).toContainText("Awb 4:17");
  await expect(page.getByTestId("verbanden-veld")).toBeVisible();
  // Doorklikken naar het artikel: daar staat het verband van de andere kant.
  await page.getByTestId("element-verbanden").getByRole("button", { name: "Awb 4:17" }).click();
  await expect(page.getByTestId("element-verbanden")).toContainText("← komt voort uit");
  await expect(page.getByTestId("element-verbanden")).toContainText('Motivering · veld "Toelichting"');
});
