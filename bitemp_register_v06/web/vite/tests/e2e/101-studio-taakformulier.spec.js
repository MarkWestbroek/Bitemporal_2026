// Studio — taakformulier in de formuliereditor (09-12, FORMULIERDEFINITIES.md §2.7): tekstblok,
// knop, velden met een bron (dossier, proces), verborgen veld, afleiding en lees-uit. De preview
// toont ze, de structuur noemt ze, en de toets meldt een dossierveld zonder binding.
import { test, expect } from "@playwright/test";
import { openStudio, kiesActiviteit, laadModule } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const STORE = "/viz/react/src/formuliereditor/useFormulierEditorStore.js";

const TAAK = {
  type: "formulier",
  soort: "taak",
  elementen: [
    { type: "tekst", soort: "instructie", tekst: "Beoordeel het advies van {{dossier:/advies/auteur}}." },
    { type: "veld", bron: "proces", bronPad: "zaaknummer", verborgen: true, label: "Zaaknummer" },
    { type: "veld", bron: "dossier", bronPad: "/advies/auteur", key: "auteur", label: "Auteur" },
    { type: "veld", bron: "dossier", bronPad: "/advies/antwoord", key: "antwoord", label: "Antwoord", leesUit: "dossier:/advies/auteur" },
    { type: "veld", bron: "proces", bronPad: "behandelaar", label: "Behandelaar", afleiding: { soort: "huidigeGebruiker" } },
    { type: "knop", label: "Advies geven", actie: "indienen" },
  ],
};

async function laad(page, layout) {
  await openStudio(page);
  await kiesActiviteit(page, "formulieren");
  await laadModule(page, STORE);
  const fout = await page.evaluate(([pad, layout]) => window.__e2eModules[pad].useFormulierEditorStore.getState().laadLayout(JSON.stringify(layout)).fout, [STORE, layout]);
  expect(fout).toBeFalsy();
}
const layoutNu = (page) => page.evaluate(async (pad) => {
  const { serializeLayout } = await import(location.origin + "/viz/react/src/formuliereditor/layoutModel.js");
  return serializeLayout(window.__e2eModules[pad].useFormulierEditorStore.getState().root);
}, STORE);

test("de preview toont tekstblok, knop en velden met een bron; verborgen niet", async ({ page }) => {
  await laad(page, TAAK);
  const preview = page.locator(".cg-custom-formulier");
  await expect(preview.locator(".cg-formulier-tekst--instructie")).toContainText("Beoordeel het advies van .");
  await expect(preview.getByRole("button", { name: "Advies geven" })).toBeVisible();
  await expect(preview).not.toContainText("Zaaknummer");
  await expect(preview).not.toContainText("Onbekend veld");

  // Een waarde invullen: het tekstblok vult haar in, en "lees uit" neemt haar over zolang het veld leeg is.
  await preview.getByLabel("Auteur").fill("Fenna");
  await expect(preview.locator(".cg-formulier-tekst--instructie")).toContainText("Beoordeel het advies van Fenna.");
  await expect(preview.getByLabel("Antwoord")).toHaveValue("Fenna");
  await preview.getByLabel("Antwoord").fill("Akkoord");
  await expect(preview.getByLabel("Antwoord")).toHaveValue("Akkoord");

  // Een afleiding is berekend en alleen-lezen.
  await expect(preview.getByLabel("Behandelaar")).toHaveValue("(huidige gebruiker)");
  await expect(preview.getByLabel("Behandelaar")).not.toBeEditable();
  await page.screenshot({ path: test.info().outputPath("taakformulier.png") });
});

test("de toets meldt een dossierveld zonder binding; de structuur noemt het adres", async ({ page }) => {
  await laad(page, TAAK);
  await expect(page.getByText("dossier:/advies/antwoord is niet gebonden aan een gegevenselement in het model.")).toBeVisible();
  await expect(page.getByText("Antwoord (dossier:/advies/antwoord)")).toBeVisible();
  await expect(page.getByText("Knop · Advies geven")).toBeVisible();
});

test("tekst, knop en een veld met een bron toevoegen en in de inspector bewerken", async ({ page }) => {
  await laad(page, { type: "formulier", elementen: [] });
  await page.getByRole("button", { name: "+ Tekst" }).click();
  await page.getByLabel("Tekst (markdown").fill("Let op: controleer de bijlagen.");
  await page.getByLabel("Soort").selectOption("waarschuwing");
  await page.getByRole("button", { name: "+ Knop" }).click();
  await page.getByLabel("Label").fill("Terugsturen");
  await page.getByLabel("Actie").fill("terugsturen");
  await page.getByRole("button", { name: "+ Veld (dossier/proces)" }).click();
  await page.getByLabel("Bron (leeg").selectOption("proces");
  await page.getByLabel("Naam van de procesvariabele").fill("besluit");
  await page.getByLabel("Afleiding").fill('{ "soort": "datumPlus", "dagen": 3 }');

  const layout = await layoutNu(page);
  expect(layout.elementen).toEqual([
    { type: "tekst", tekst: "Let op: controleer de bijlagen.", soort: "waarschuwing" },
    { type: "knop", label: "Terugsturen", actie: "terugsturen" },
    { type: "veld", bron: "proces", bronPad: "besluit", label: "Nieuw veld", afleiding: { soort: "datumPlus", dagen: 3 } },
  ]);
  await expect(page.locator(".cg-formulier-tekst--waarschuwing")).toContainText("Let op");
});

test("de soort van het formulier staat bij de definitie", async ({ page }) => {
  await laad(page, { type: "formulier", elementen: [{ type: "knop", label: "Verstuur" }] });
  await page.getByLabel("Soort").selectOption("taak");
  expect((await layoutNu(page)).soort).toBe("taak");
});
