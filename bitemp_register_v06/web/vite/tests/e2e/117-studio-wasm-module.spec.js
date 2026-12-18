// Studio — de proef met een WASM-module van MusicBrain (18-12; voorstel "Paneel op een WASM-module",
// stap 1): een bestand kiezen, zien wat de module zegt, haar laten klinken en een control zetten.
//
// De echte modules staan niet in deze repo. Wijs ze aan met MMB_WASM_DIR (bij MusicBrain:
// editor/public/wasm); zonder die map draait alleen de test met een verkeerd bestand.
import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { openStudio } from "./helpers/studio.js";

const MAP = process.env.MMB_WASM_DIR;
const MS20 = MAP ? path.join(MAP, "tp_mmb_ms20.wasm") : "";
const naar = (page, activiteit) => page.locator(`.studio-activitybar [title^='${activiteit}']`).first().click();

async function open(page) {
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-module").click();
  await expect(page.getByTestId("simulatie-module")).toBeVisible();
}

test("een bestand dat geen module is, krijgt een zin en geen startknop", async ({ page }) => {
  await open(page);
  await page.getByTestId("module-bestand").setInputFiles({ name: "notities.wasm", mimeType: "application/wasm", buffer: Buffer.from("dit is geen wasm") });
  await expect(page.getByTestId("module-fout")).toHaveText("Dit is geen WASM-bestand.");
  await expect(page.getByTestId("module-start")).toHaveCount(0);
  // Een geldige WASM zonder de interface van MusicBrain.
  await page.getByTestId("module-bestand").setInputFiles({ name: "leeg.wasm", mimeType: "application/wasm", buffer: Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]) });
  await expect(page.getByTestId("module-fout")).toContainText("geen module van MusicBrain");
});

test("het MS-20-filter: de module beschrijft zichzelf, klinkt op ruis, en de afsnijfrequentie verandert het geluid", async ({ page }) => {
  test.skip(!MS20 || !fs.existsSync(MS20), "MMB_WASM_DIR wijst niet naar de modules van MusicBrain");
  test.setTimeout(90_000);
  await open(page);
  await page.getByTestId("module-bestand").setInputFiles(MS20);
  const zegt = page.getByTestId("module-beschrijving");
  await expect(zegt).toContainText("tp_mmb_ms20");
  await expect(zegt).toContainText("Klok: 44100 Hz, blok van 32");
  await expect(zegt).toContainText("In: in (audio), cv (cv), q_cv (cv), drive_cv (cv)");
  await expect(zegt).toContainText("sneller dan de werkelijke tijd");
  await expect(page.getByTestId("module-control-cutoff").locator('input[type="number"]')).toHaveValue("2000");

  const status = page.getByTestId("module-status");
  const piek = async () => Number(await status.getAttribute("data-piek"));
  await page.getByTestId("module-start").click();
  await expect(status).toHaveAttribute("data-speelt", "ja");
  await expect.poll(piek, { timeout: 15_000 }).toBeGreaterThan(0.05);
  const open2k = await piek();
  // Dicht: bij 60 Hz blijft er van de ruis weinig over.
  await page.getByTestId("module-control-cutoff").locator('input[type="number"]').fill("60");
  await expect.poll(piek, { timeout: 15_000 }).toBeLessThan(open2k * 0.6);
  await page.getByTestId("module-start").click();
  await expect(status).toHaveAttribute("data-speelt", "nee");

  // Na herladen heeft de browser het bestand nog.
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar", { timeout: 60_000 });
  await naar(page, "Simulatie");
  await expect(page.getByTestId("module-beschrijving")).toContainText("tp_mmb_ms20");
});
