// Studio — een form.io-formulier importeren als taakformulier (09-12, FORMULIERDEFINITIES.md §2.8).
// Het formulier hieronder is zelf opgesteld (verzonnen), in de vorm van een taakformulier van
// GZAC/Valtimo.
import fs from "node:fs";
import { test, expect } from "@playwright/test";
import { openStudio, kiesActiviteit, laadModule } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const FORMIO = {
  display: "form",
  components: [
    { type: "content", key: "uitleg", input: false, html: "<p>Beoordeel het <strong>advies</strong> van {{ data.advies?.auteur }}.</p>" },
    { type: "hidden", key: "pv.behandelaar", input: true, calculateValue: "var user = Formio.getUser(); value = user ? user.name : '';" },
    {
      type: "columns", key: "kolommen", input: false,
      columns: [
        { width: 6, components: [{ type: "textfield", key: "advies.auteur", label: "Auteur", input: true, validate: { required: true } }] },
        { width: 6, components: [{ type: "textfield", key: "pv.zaaknummer", label: "Zaaknummer", input: true, disabled: true }] },
      ],
    },
    { type: "radio", key: "advies.oordeel", label: "Oordeel", input: true, values: [{ label: "Akkoord", value: "AKKOORD" }, { label: "Niet akkoord", value: "NIET_AKKOORD" }] },
    { type: "textarea", key: "advies.toelichting", label: "Toelichting", input: true, conditional: { show: true, when: "advies.oordeel", eq: "NIET_AKKOORD" } },
    { type: "select", key: "advies.collega", label: "Collega", input: true, dataSrc: "url", data: { url: "../api/v1/users/authority/ROLE_X" } },
    { type: "button", key: "submit", label: "Advies geven", input: true, action: "submit" },
  ],
};

const STORE = "/viz/react/src/formuliereditor/useFormulierEditorStore.js";

const elementen = (page) => page.evaluate(async () => {
  const reg = await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js");
  const st = reg.getProfieltype("formulierdiagram").useStore.getState();
  return Object.values(st.elements).filter((e) => e.elementType !== "bevat").map((e) => e.elementType).sort();
});

/** Bestand → Importeer form.io-formulier…, met de keuze wat er met het bestaande gebeurt. */
async function importeer(page, info, modus) {
  const bestand = info.outputPath("advies-geven.form.json");
  fs.writeFileSync(bestand, JSON.stringify(FORMIO));
  await openStudio(page);
  await kiesActiviteit(page, "formulierdiagram");
  await expect(page.locator(".studio-menubar").getByText("Formulier-diagram", { exact: true })).toBeVisible();
  await page.locator(".studio-menubar").getByText("Bestand", { exact: true }).click();
  const kiezer = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: /Importeer form\.io-formulier/ }).click();
  await (await kiezer).setFiles(bestand);
  // Het formulier-diagram begint met een leeg formulier, dus de vraag komt altijd.
  await page.locator("select").filter({ has: page.locator("option[value='vervangen']") }).selectOption(modus);
  await page.getByRole("button", { name: "Importeer", exact: true }).click();
}

/** Formulier-diagram → Zet terug naar formulier-editor…, en daarna de formuliereditor openen. */
async function zetTerug(page) {
  await page.locator(".studio-menubar").getByText("Formulier-diagram", { exact: true }).click();
  await page.getByRole("menuitem", { name: /Zet terug naar formulier-editor/ }).click();
  await page.getByRole("button", { name: "Terugschrijven", exact: true }).click();
  await kiesActiviteit(page, "formulieren");
  await laadModule(page, STORE);
}
const editor = (page) => page.evaluate(async (pad) => {
  const { serializeLayout } = await import(location.origin + "/viz/react/src/formuliereditor/layoutModel.js");
  const st = window.__e2eModules[pad].useFormulierEditorStore.getState();
  return { layout: serializeLayout(st.root), meta: st.meta };
}, STORE);

test("vervangen: het formulier staat op het diagram en komt als taakformulier in de editor", async ({ page }, info) => {
  await importeer(page, info, "vervangen");
  await expect.poll(() => elementen(page)).toEqual(["conditioneel", "formulier", "knop", "rij", "tekst"]);
  await expect(page.locator(".react-flow__node")).toHaveCount(5);
  await expect(page.locator(".react-flow__node", { hasText: "advies-geven" })).toContainText("Oordeel");

  await zetTerug(page);
  const preview = page.locator(".cg-custom-formulier");
  await expect(preview).toContainText("Beoordeel het advies van .");
  await expect(preview.getByRole("button", { name: "Advies geven" })).toBeVisible();
  await expect(preview.getByLabel("Zaaknummer")).toBeDisabled();
  await expect(preview).not.toContainText("behandelaar"); // verborgen veld
  await expect(preview).not.toContainText("Toelichting"); // tonen-als: pas bij "niet akkoord"
  await preview.getByLabel("Oordeel").fill("NIET_AKKOORD");
  await expect(preview).toContainText("Toelichting");

  const { layout, meta } = await editor(page);
  expect(meta).toMatchObject({ naam: "advies-geven", code: "advies-geven" });
  expect(layout.soort).toBe("taak");
  const behandelaar = layout.elementen.find((e) => e.bronPad === "behandelaar");
  expect(behandelaar).toMatchObject({ bron: "proces", verborgen: true, afleiding: { soort: "huidigeGebruiker" } });
  // Wat de layout niet kent, reist ongewijzigd mee: de keuzelijst uit een API.
  const collega = layout.elementen.find((e) => e.bronPad === "/advies/collega");
  expect(collega).toMatchObject({ dataSrc: "url", data: { url: "../api/v1/users/authority/ROLE_X" } });
});

test("toevoegen: het geïmporteerde formulier gaat terug, niet het lege startformulier", async ({ page }, info) => {
  await importeer(page, info, "toevoegen");
  await expect.poll(() => elementen(page)).toEqual(["conditioneel", "formulier", "formulier", "knop", "rij", "tekst"]);
  await expect(page.locator(".react-flow__node")).toHaveCount(5); // het diagram van de import is open

  await zetTerug(page);
  await expect(page.locator(".cg-custom-formulier").getByRole("button", { name: "Advies geven" })).toBeVisible();
  expect((await editor(page)).meta.naam).toBe("advies-geven");
});
