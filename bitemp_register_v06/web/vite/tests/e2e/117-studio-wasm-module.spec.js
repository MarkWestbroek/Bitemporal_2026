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
  // Welke build: de datum en de grootte van het bestand.
  await expect(page.getByTestId("module-bestand-kenmerk")).toHaveText(new RegExp(`^Bestand: \\d\\d-\\d\\d-\\d{4} \\d\\d:\\d\\d, ${fs.statSync(MS20).size.toLocaleString("nl-NL").replace(".", "\\.")} bytes$`));
  await expect(zegt).toContainText("In: in (audio), cv (cv), q_cv (cv), drive_cv (cv)");
  await expect(zegt).toContainText("sneller dan de werkelijke tijd");
  await expect(page.getByTestId("module-control-cutoff").locator('input[type="number"]')).toHaveValue("2000");

  const status = page.getByTestId("module-status");
  const piek = async () => Number(await status.getAttribute("data-piek"));
  await page.getByTestId("module-start").click();
  await expect(status).toHaveAttribute("data-speelt", "ja");
  await expect.poll(piek, { timeout: 15_000 }).toBeGreaterThan(0.05);
  // Compressie is alleen voor het oor: de module speelt door en wat zij zelf afgeeft verandert niet.
  await page.getByTestId("module-compressie").check();
  await expect(status).toHaveAttribute("data-speelt", "ja");
  await expect.poll(piek, { timeout: 15_000 }).toBeGreaterThan(0.05);
  await page.getByTestId("module-compressie").uncheck();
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

/** Een wav-bestand (mono, 16 bit, 48 kHz) met een sinus, als geluidsfragment voor de invoer. */
function toonWav(/** @type {number} */ f, /** @type {number} */ seconden) {
  const n = Math.round(48000 * seconden), b = Buffer.alloc(44 + 2 * n);
  b.write("RIFF", 0); b.writeUInt32LE(36 + 2 * n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * f * i) / 48000)), 44 + 2 * i);
  return b;
}

test("het MS-20-filter: een getokkelde snaar en een geluidsfragment als invoer; de browser onthoudt het fragment", async ({ page }) => {
  test.skip(!MS20 || !fs.existsSync(MS20), "MMB_WASM_DIR wijst niet naar de modules van MusicBrain");
  test.setTimeout(90_000);
  await open(page);
  await page.getByTestId("module-bestand").setInputFiles(MS20);
  await expect(page.getByTestId("module-beschrijving")).toContainText("tp_mmb_ms20");
  const status = page.getByTestId("module-status");
  const piek = async () => Number(await status.getAttribute("data-piek"));
  // Fragment zonder bestand: stil (op de grondruis na).
  await page.getByTestId("module-bron").selectOption("fragment");
  const fragment = page.getByTestId("simulatie-fragment-naam");
  await expect(fragment).toHaveText("nog geen geluid gekozen");
  await page.getByTestId("module-start").click();
  await expect(status).toHaveAttribute("data-speelt", "ja");
  await page.waitForTimeout(500);
  expect(await piek()).toBeLessThan(0.01);
  // Met een bestand klinkt het, ook als je het kiest terwijl de module speelt.
  await page.getByTestId("simulatie-fragment-bestand").setInputFiles({ name: "gitaar.wav", mimeType: "audio/wav", buffer: toonWav(440, 0.5) });
  await expect(fragment).toHaveText("gitaar.wav · 0,5 s");
  await expect.poll(piek, { timeout: 15_000 }).toBeGreaterThan(0.05);
  // De snaar: een schuif voor de toonhoogte, en te horen.
  await page.getByTestId("module-bron").selectOption("snaar");
  await expect(page.getByTestId("module-bron-f")).toBeVisible();
  await expect(fragment).toHaveCount(0);
  await expect.poll(piek, { timeout: 15_000 }).toBeGreaterThan(0.05);
  await page.getByTestId("module-start").click();
  await expect(status).toHaveAttribute("data-speelt", "nee");

  // Na herladen heeft de browser het fragment nog.
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar", { timeout: 60_000 });
  await naar(page, "Simulatie");
  await expect(page.getByTestId("module-beschrijving")).toContainText("tp_mmb_ms20");
  await page.getByTestId("module-bron").selectOption("fragment");
  await expect(page.getByTestId("simulatie-fragment-naam")).toHaveText("gitaar.wav · 0,5 s");
});

test("het MS-20-filter: dezelfde scoop als bij een schakeling, en met de resonantie open oscilleert het zelf", async ({ page }) => {
  test.skip(!MS20 || !fs.existsSync(MS20), "MMB_WASM_DIR wijst niet naar de modules van MusicBrain");
  test.setTimeout(90_000);
  await open(page);
  await page.getByTestId("module-bestand").setInputFiles(MS20);
  await expect(page.getByTestId("module-beschrijving")).toContainText("tp_mmb_ms20");
  // De scoop met zijn schaal staat er, nog zonder beeld.
  const scoop = page.getByTestId("simulatie-module-scoop");
  await expect(scoop.getByTestId("simulatie-scoop-tijd")).toBeVisible();
  await expect(scoop.getByTestId("simulatie-scoop-volt")).toBeVisible();
  await expect(scoop.getByTestId("simulatie-toon-volgen")).toBeChecked();
  await expect(scoop.getByTestId("simulatie-golfvorm-leeg")).toBeVisible();

  // Geen invoer en de resonantie open: het filter maakt zelf een toon op de afsnijfrequentie.
  await page.getByTestId("module-bron").selectOption("geen");
  await page.getByTestId("module-control-q").locator('input[type="number"]').fill("1");
  await page.getByTestId("module-control-cutoff").locator('input[type="number"]').fill("1000");
  const status = page.getByTestId("module-status");
  await page.getByTestId("module-start").click();
  await expect(status).toHaveAttribute("data-speelt", "ja");
  await expect.poll(async () => Number(await status.getAttribute("data-piek")), { timeout: 15_000 }).toBeGreaterThan(0.1);
  // De scoop staat stil op die toon: gemeten, rond 1000 Hz, met alleen de lijn van de uitgang.
  const golf = scoop.getByTestId("simulatie-golfvorm");
  await expect(golf.locator('polyline[data-golf-van="uit"]')).toHaveCount(1);
  await expect(golf.locator('polyline[data-golf-van="in"]')).toHaveCount(0);
  await expect.poll(async () => Number(await golf.getAttribute("data-perioden")), { timeout: 15_000 }).toBe(3);
  const toon = await scoop.getByTestId("simulatie-golfvorm-toon").textContent();
  expect(toon).toContain("(gemeten)");
  expect(Math.abs(Number(toon.split(" Hz")[0].replace(",", ".")) - 1000)).toBeLessThan(40);

  // Een zaagtand als invoer: de scoop volgt die, en er staan twee lijnen.
  await page.getByTestId("module-control-q").locator('input[type="number"]').fill("0.3");
  await page.getByTestId("module-bron").selectOption("zaagtand");
  await expect(golf.locator('polyline[data-golf-van="in"]')).toHaveCount(1);
  await expect(scoop.getByTestId("simulatie-golfvorm-toon")).toContainText("110,0 Hz, 3 perioden");
  // Een vaste tijd per vakje geeft de vakjes van de scoop.
  await scoop.getByTestId("simulatie-scoop-tijd").selectOption("0.001");
  await expect(golf.locator("[data-vakjes] line").first()).toBeAttached();
  await page.getByTestId("module-start").click();
});

test("acid: het klavier speelt op toonhoogte en gate van de module, ook vanuit een los venster", async ({ page }) => {
  const ACID = MAP ? path.join(MAP, "tp_mmb_acid.wasm") : "";
  test.skip(!ACID || !fs.existsSync(ACID), "MMB_WASM_DIR wijst niet naar de modules van MusicBrain");
  test.setTimeout(90_000);
  await open(page);
  await page.getByTestId("module-bestand").setInputFiles(ACID);
  await expect(page.getByTestId("module-beschrijving")).toContainText("tp_mmb_acid");
  await expect(page.getByTestId("simulatie-module")).toContainText("Het klavier speelt op de toonhoogte en de gate van de module.");
  const status = page.getByTestId("module-status");
  const piek = async () => Number(await status.getAttribute("data-piek"));
  await page.getByTestId("module-start").click();
  await expect(status).toHaveAttribute("data-speelt", "ja");
  // Zonder toets is het stil.
  await page.waitForTimeout(600);
  expect(await piek()).toBeLessThan(0.01);
  // De letter A is de eerste C van het klavier: een toets indrukken geeft geluid.
  const klavier = page.getByTestId("simulatie-klavier");
  await klavier.locator("svg").focus();
  await page.keyboard.down("a");
  await expect(klavier).toHaveAttribute("data-klinkt", /\d+/);
  await expect.poll(piek, { timeout: 15_000 }).toBeGreaterThan(0.05);
  await page.keyboard.up("a");
  await expect(klavier).toHaveAttribute("data-klinkt", "");

  // In een los venster werken de letters ook.
  await page.getByTestId("simulatie-klavier-los").click();
  const venster = page.getByTestId("zweef-klavier");
  await expect(venster.getByTestId("simulatie-klavier")).toBeVisible();
  await page.keyboard.down("s");
  await expect(venster.getByTestId("simulatie-klavier")).toHaveAttribute("data-klinkt", /\d+/);
  await page.keyboard.up("s");
  await page.getByTestId("zweef-klavier-vast").click();
  await expect(page.getByTestId("zweef-klavier")).toHaveCount(0);
});
