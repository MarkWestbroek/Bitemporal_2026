// Studio — een schakeling simuleren in de activiteit Simulatie (13-12; plan "Simulatie van
// software en hardware" §5.9). Het subject is een schema: de astabiele multivibrator met een led
// in elke collectorleiding. ngspice rekent in een Web Worker (pas geladen bij Simuleer), en de
// leds lichten om en om op in de tekening van het schema.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { openStudio, laadModule } from "./helpers/studio.js";

test.use({ viewport: { width: 1500, height: 950 } });

const VOORBEELDEN = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/schakelingen.js";
const REGISTER = "/viz/react/src/studio/profieltypeRegistry.js";
const SCHERM = "/viz/react/src/studio/activities/simulatieSchakeling.jsx";
const naar = (page, activiteit) => page.locator(`.studio-activitybar [title^='${activiteit}']`).first().click();

/**
 * Begin met een leeg scherm: het scherm zet bij het openen van een schema zelf de toon op IN en een
 * meter op UIT (simulatieInUit.js). Een test die zijn eigen meters prikt haalt dat eerst weg, anders
 * haalt zijn klik de meter die er al staat juist weer weg.
 */
async function leegScherm(page) {
  await laadModule(page, SCHERM);
  await page.waitForFunction((pad) => Object.keys(window.__e2eModules?.[pad]?.useSchakelingRun.getState().knoopVan || {}).length > 0, SCHERM, { timeout: 30_000 });
  await page.evaluate((pad) => window.__e2eModules[pad].useSchakelingRun.setState({ meters: [], invoer: null, luister: null }), SCHERM);
}

/** Een wav-bestand (mono, 16 bit, 48 kHz) met een sinus, als geluidsfragment voor de invoer. */
function toonWav(/** @type {number} */ f, /** @type {number} */ seconden) {
  const n = Math.round(48000 * seconden), b = Buffer.alloc(44 + 2 * n);
  b.write("RIFF", 0); b.writeUInt32LE(36 + 2 * n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * f * i) / 48000)), 44 + 2 * i);
  return b;
}

test("de multivibrator knippert: twee leds lichten om en om op in het schema", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  const diagramId = await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "multivibrator");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
      return v.diagram.id;
    },
    { VOORBEELDEN, REGISTER }
  );

  await naar(page, "Simulatie");
  // De keuze van het subject staat boven de zijbalk; de proces-simulatie is de standaard.
  await expect(page.getByTestId("simulatie-subject-proces")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await expect(page.getByTestId("simulatie-schakeling-diagram")).toHaveValue(diagramId);
  // Het schema staat er al vóór het rekenen, nog zonder licht.
  const schema = page.getByTestId("simulatie-schakeling-schema");
  await expect(schema.locator('g.dc-voorkomen[data-element-id="vb:multivibrator:D1"]')).toBeVisible();
  await expect(schema.locator(".sim-licht")).toHaveCount(0);

  // De duur typ je vrij: een tussenstand als "0." blijft staan, een duur onder 1 s kan.
  const duur = page.getByTestId("simulatie-schakeling-duur");
  await duur.fill("0.");
  await expect(duur).toHaveValue("0.");
  await duur.fill("0.5");
  await duur.press("Enter");
  await expect(duur).toHaveValue("0.5");
  await duur.fill("niks");
  await duur.blur();
  await expect(duur).toHaveValue("0.5"); // ongeldig: terug naar wat er stond
  await duur.fill("2");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("onderdelen doorgerekend in", { timeout: 180_000 });
  await expect(page.getByTestId("simulatie-schakeling-zijbalk")).toContainText("+9V: 9 V");
  await expect(schema.locator(".sim-licht")).toHaveCount(2);

  // Loop de tijdbalk af en lees per tijdstip hoe fel elke led is.
  await page.getByTestId("simulatie-schakeling-speel").click(); // pauze: het afspelen start vanzelf
  const tijd = page.getByTestId("simulatie-schakeling-tijd");
  // De schuif op een tijdstip zetten zoals een gebruiker dat doet (fill weigert een waarde buiten de stap).
  const zetTijd = (t) =>
    tijd.evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, String(t));
  const standen = [];
  for (let t = 0.4; t <= 1.95; t += 0.05) {
    await zetTijd(t.toFixed(2));
    standen.push(
      await schema.locator(".sim-licht").evaluateAll((cs) => Object.fromEntries(cs.map((c) => [c.getAttribute("data-licht-van").split(":").pop(), Number(c.getAttribute("data-sterkte"))])))
    );
  }
  const alleenD1 = standen.filter((s) => s.D1 > 0.5 && s.D2 < 0.1).length;
  const alleenD2 = standen.filter((s) => s.D2 > 0.5 && s.D1 < 0.1).length;
  expect(alleenD1, `tijdstippen met alleen D1 aan: ${JSON.stringify(standen)}`).toBeGreaterThan(2);
  expect(alleenD2, `tijdstippen met alleen D2 aan: ${JSON.stringify(standen)}`).toBeGreaterThan(2);
  // De inspector noemt de leds en de spanningen op dit tijdstip.
  await expect(page.getByTestId("simulatie-schakeling-inspector")).toContainText("D1:");
  await expect(page.getByTestId("simulatie-schakeling-inspector")).toContainText("P9V");

  // Meten: prik op de draad aan de collector van T1. Er staat een meter met de spanning op het
  // schema, een lijn in de grafiek en een regel in de inspector; de spanning wisselt met het knipperen.
  await expect(page.getByTestId("simulatie-schakeling-meters")).toContainText("Klik in het schema");
  await schema.locator('[data-prik="vb:multivibrator:T1.2:d"]').click({ force: true });
  const meter = schema.locator("[data-meter]");
  await expect(meter).toHaveCount(1);
  await expect(page.getByTestId("simulatie-schakeling-grafiek").locator("polyline")).toHaveCount(1);
  const volt = [];
  for (let t = 0.4; t <= 1.95; t += 0.1) {
    await zetTijd(t.toFixed(2));
    volt.push(Number(await meter.getAttribute("data-volt")));
  }
  expect(Math.min(...volt), `collector T1: ${volt}`).toBeLessThan(1);
  expect(Math.max(...volt), `collector T1: ${volt}`).toBeGreaterThan(7);
  // De grafiek bouwt op als een oscilloscoop: de lijn loopt tot het gekozen tijdstip, niet verder.
  const grafiek = page.getByTestId("simulatie-schakeling-grafiek");
  await zetTijd("0.50");
  await expect(grafiek.locator("[data-grafiek-tot]")).toHaveAttribute("data-grafiek-tot", "0.500");
  const breedte = async () => Number(await grafiek.locator("[data-grafiek-tot]").getAttribute("width"));
  const opHalf = await breedte();
  await zetTijd("1.50");
  expect(await breedte(), "de lijn groeit mee met de tijd").toBeGreaterThan(opHalf + 100);
  // Wat komt is een voorspelling en blijft weg, tot het vinkje aan staat: dan licht en gestippeld.
  await expect(grafiek.locator("[data-voorspelling-van]")).toHaveCount(0);
  await page.getByTestId("simulatie-schakeling-vooruit").check();
  await expect(grafiek.locator("[data-voorspelling-van]")).toHaveCount(1);
  await page.getByTestId("simulatie-schakeling-vooruit").uncheck();
  // De meter is een weergave uit de bibliotheek (digitaal, met voorvoegsel: 8.52 V of 105 mV).
  await expect(meter.locator('[data-weergave="meter"][data-stijl="digitaal"]')).toHaveCount(1);
  await expect(meter.locator("text")).toHaveText(/^-?\d+(\.\d+)? [mµ]?V$/);
  // In de inspector analoog zetten: een wijzer met een schaal rond wat de meter te zien krijgt.
  await page.getByTestId("simulatie-meterstijl-" + (await meter.getAttribute("data-meter"))).selectOption("analoog");
  await expect(meter.locator('[data-weergave="meter"][data-stijl="analoog"]')).toHaveCount(1);
  // Een klik op de meter zelf gaat verder: eerst de VU-meter, dan weer digitaal.
  await meter.locator('[data-weergave="meter"]').click();
  await expect(meter.first()).toHaveAttribute("data-meterstijl", "vu");
  await meter.locator('[data-weergave="meter"]').click();
  await expect(meter.locator('[data-weergave="meter"][data-stijl="digitaal"]')).toHaveCount(1);
  // De emitter hangt aan aarde: 0 V. Nog een keer prikken op dezelfde knoop haalt de meter weg.
  await schema.locator('[data-prik="vb:multivibrator:T1.3"]').click({ force: true });
  await expect(meter).toHaveCount(2);
  await expect(page.getByTestId("simulatie-schakeling-meters")).toContainText("aarde");
  await schema.locator('[data-prik="vb:multivibrator:T1.3"]').click({ force: true });
  await expect(meter).toHaveCount(1);
  if (process.env.SIMULATIE_SCHERMAFBEELDINGEN) {
    await zetTijd("1.00");
    await page.screenshot({ path: `${process.env.SIMULATIE_SCHERMAFBEELDINGEN}/simulatie-meter.png` });
  }

  // Terug naar het proces: de oude simulatie staat er weer.
  await page.getByTestId("simulatie-subject-proces").click();
  await expect(page.getByTestId("sim-paneel")).toBeVisible();
  if (process.env.SIMULATIE_SCHERMAFBEELDINGEN) {
    await page.getByTestId("simulatie-subject-schakeling").click();
    await zetTijd("1.00");
    await page.screenshot({ path: `${process.env.SIMULATIE_SCHERMAFBEELDINGEN}/simulatie-schakeling.png` });
  }
});

test("bedienen: de schakelaar zet de led aan, de potmeter dimt hem; de led kleurt zelf", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "led-dimmer");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  // De bediening staat er al vóór de eerste run: een open schakelaar en een potmeter in het midden.
  const bediening = page.getByTestId("simulatie-schakeling-bediening");
  await expect(bediening).toContainText("S1: open");
  await expect(page.getByTestId("simulatie-bedien-P1")).toHaveValue("0.5");

  const schema = page.getByTestId("simulatie-schakeling-schema");
  const status = page.getByTestId("simulatie-schakeling-status");
  const licht = schema.locator('.sim-licht[data-licht-van="vb:led-dimmer:D1"]');
  const sterkte = async () => Number(await licht.getAttribute("data-sterkte"));
  const duur = page.getByTestId("simulatie-schakeling-duur");
  await duur.fill("0.2");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(status).toContainText("onderdelen doorgerekend in", { timeout: 180_000 });
  // Schakelaar open: er loopt niets, de led is uit en dof.
  expect(await sterkte()).toBeLessThan(0.02);
  const driehoek = schema.locator('[data-sim-vul="vb:led-dimmer:D1"]').first();
  expect(Number(await driehoek.evaluate((n) => n.style.fillOpacity))).toBeLessThan(0.25);

  // Bedienen terwijl de tijd loopt: zet de tijd op 0,1 s (dat pauzeert) en klik op de schakelaar.
  // Hij rekent verder vanaf 0,1 s: daarvoor blijft de led uit, daarna brandt hij (potmeter in het
  // midden: zwak). De bediening staat als stimulus in de inspector.
  const tijd = page.getByTestId("simulatie-schakeling-tijd");
  const zetTijd = (t) =>
    tijd.evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, String(t));
  await zetTijd(0.1);
  await schema.locator('[data-bedien="vb:led-dimmer:S1"]').click();
  await expect(bediening).toContainText("S1: dicht");
  await expect(status).toContainText("onderdelen doorgerekend in", { timeout: 60_000 });
  await expect(page.getByTestId("simulatie-schakeling-stimuli")).toContainText("0.10 s");
  await expect(page.getByTestId("simulatie-schakeling-stimuli")).toContainText("S1 dicht");
  await expect(page.getByTestId("simulatie-schakeling-klok")).toContainText("/ 0.30 s");
  await expect.poll(sterkte, { timeout: 60_000 }).toBeGreaterThan(0.2);
  const midden = await sterkte();
  expect(midden).toBeLessThan(0.6);
  await zetTijd(0.05);
  await expect.poll(sterkte).toBeLessThan(0.02);
  await zetTijd(0.2);
  await expect.poll(sterkte).toBeGreaterThan(0.2);

  // De potmeter is een draaiknop over zijn symbool; het wieltje erop draait hem (tien klikjes = 10%).
  const knop = schema.locator('[data-bedien="vb:led-dimmer:P1"] [data-weergave="knob"]');
  await expect(knop).toHaveCount(1);
  await knop.hover();
  await page.mouse.wheel(0, -400);
  await expect(page.getByTestId("simulatie-bedien-P1")).toHaveValue(/^0\.(59|6|61)\d*$/);
  // In de inspector een schuif van maken.
  await page.getByTestId("simulatie-weergave-P1").selectOption("slider");
  await expect(schema.locator('[data-bedien="vb:led-dimmer:P1"] [data-weergave="slider"]')).toHaveCount(1);

  // De potmeter helemaal open: de led brandt vol en heeft zijn volle kleur.
  await page.getByTestId("simulatie-bedien-P1").evaluate((el) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "0");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect.poll(sterkte, { timeout: 60_000 }).toBeGreaterThan(0.95);
  expect(Number(await driehoek.evaluate((n) => n.style.fillOpacity))).toBeGreaterThan(0.9);
  if (process.env.SIMULATIE_SCHERMAFBEELDINGEN) await page.screenshot({ path: `${process.env.SIMULATIE_SCHERMAFBEELDINGEN}/simulatie-bediening.png` });
  if (process.env.SIMULATIE_SCHERMAFBEELDINGEN) await schema.locator("svg").first().screenshot({ path: `${process.env.SIMULATIE_SCHERMAFBEELDINGEN}/simulatie-bediening-schema.png`, scale: "device" });

  // En weer uit via de zijbalk.
  await page.getByTestId("simulatie-bedien-S1").uncheck();
  await expect.poll(sterkte, { timeout: 60_000 }).toBeLessThan(0.02);
});

test("bedienen terwijl de tijd loopt: S1 dicht op 0,5 s en het knipperlicht begint daar", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "multivibrator-instelbaar");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const status = page.getByTestId("simulatie-schakeling-status");
  await page.getByTestId("simulatie-schakeling-duur").fill("2");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(status).toContainText("onderdelen doorgerekend in", { timeout: 180_000 });
  const tijd = page.getByTestId("simulatie-schakeling-tijd");
  const zetTijd = (t) =>
    tijd.evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, String(t));
  const leds = async () =>
    schema.locator(".sim-licht").evaluateAll((cs) => Object.fromEntries(cs.map((c) => [c.getAttribute("data-licht-van").split(":").pop(), Number(c.getAttribute("data-sterkte"))])));
  // S1 open: niets brandt.
  await zetTijd(1);
  expect(Object.values(await leds()).every((w) => w < 0.02)).toBe(true);
  // Op 0,5 s dicht: hij rekent verder vanaf daar (2 s), de klok loopt tot 2,5 s.
  await zetTijd(0.5);
  await schema.locator('[data-bedien="vb:multivibrator-instelbaar:S1"]').click();
  await expect(status).toContainText("Bediend op 0.50 s", { timeout: 10_000 });
  await expect(status).toContainText("onderdelen doorgerekend in", { timeout: 180_000 });
  await expect(page.getByTestId("simulatie-schakeling-klok")).toContainText("/ 2.50 s");
  await expect(page.getByTestId("simulatie-schakeling-stimuli")).toContainText("S1 dicht");
  // Vóór 0,5 s blijft alles uit; daarna gaan de leds om en om aan (een ronde van 1,4 s).
  await zetTijd(0.4);
  expect(Object.values(await leds()).every((w) => w < 0.02)).toBe(true);
  const aan = { D1: 0, D2: 0 };
  for (let t = 0.6; t <= 2.45; t += 0.05) {
    await zetTijd(t.toFixed(2));
    const w = await leds();
    for (const k of ["D1", "D2"]) if (w[k] > 0.5) aan[k]++;
  }
  expect(aan.D1, JSON.stringify(aan)).toBeGreaterThan(3);
  expect(aan.D2, JSON.stringify(aan)).toBeGreaterThan(3);
  if (process.env.SIMULATIE_SCHERMAFBEELDINGEN) await page.screenshot({ path: `${process.env.SIMULATIE_SCHERMAFBEELDINGEN}/simulatie-tijdens.png` });
});

test("doorlopend: de tijd loopt voorbij het eerste stuk, en bedienen stopt het afspelen niet", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "multivibrator-instelbaar");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const status = page.getByTestId("simulatie-schakeling-status");
  const klok = page.getByTestId("simulatie-schakeling-klok");
  const speel = page.getByTestId("simulatie-schakeling-speel");
  const nu = async () => Number((await klok.textContent()).split("/")[0]);
  await page.getByTestId("simulatie-schakeling-duur").fill("1");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(status).toContainText("onderdelen doorgerekend in", { timeout: 180_000 });
  // Het afspelen start vanzelf en houdt niet op bij 1 s: hij rekent in stukken bij.
  await expect(speel).toHaveText("Pauze");
  await expect.poll(nu, { timeout: 30_000 }).toBeGreaterThan(1.6);
  await expect(status).toContainText("Loopt door in stukken van 0.25 s");
  console.log("[doorlopend]", await status.textContent());
  // S1 dicht terwijl de tijd loopt: het afspelen gaat door, de bediening staat op een tijdstip
  // vlak na de klik (niet met terugwerkende kracht), en daarna gaat er een led aan.
  const voor = await nu();
  await schema.locator('[data-bedien="vb:multivibrator-instelbaar:S1"]').click();
  await expect(page.getByTestId("simulatie-schakeling-stimuli")).toContainText("S1 dicht", { timeout: 10_000 });
  await expect(speel).toHaveText("Pauze");
  const op = Number((await page.getByTestId("simulatie-schakeling-stimuli").textContent()).match(/(\d+\.\d+) s/)[1]);
  expect(op, "de bediening gaat in na de klik").toBeGreaterThanOrEqual(voor);
  expect(op - voor, "en niet lang erna").toBeLessThan(1.5);
  const leds = async () => Math.max(...(await schema.locator(".sim-licht").evaluateAll((cs) => cs.map((c) => Number(c.getAttribute("data-sterkte"))))));
  await expect.poll(leds, { timeout: 30_000 }).toBeGreaterThan(0.5);
  await expect.poll(nu, { timeout: 30_000 }).toBeGreaterThan(op + 1);
  await expect(speel).toHaveText("Pauze");
  console.log("[doorlopend]", await status.textContent());
});

test("live: het toestandsmodel rekent met de klok mee; S1 dicht en het knipperlicht begint meteen", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "multivibrator-instelbaar");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const status = page.getByTestId("simulatie-schakeling-status");
  const klok = page.getByTestId("simulatie-schakeling-klok");
  const speel = page.getByTestId("simulatie-schakeling-speel");
  const nu = async () => Number((await klok.textContent()).split("/")[0]);
  const leds = async () => Math.max(...(await schema.locator(".sim-licht").evaluateAll((cs) => cs.map((c) => Number(c.getAttribute("data-sterkte"))))));
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  // Geen ngspice: de run staat er meteen en de tijd loopt.
  await expect(status).toContainText("live op 48 kHz", { timeout: 30_000 });
  await expect(speel).toHaveText("Pauze");
  await expect.poll(nu, { timeout: 30_000 }).toBeGreaterThan(0.8);
  expect(await leds(), "S1 open: niets brandt").toBeLessThan(0.02);
  // S1 dicht: de bediening gaat in op het moment van klikken, en er gaat een led aan.
  const voor = await nu();
  await schema.locator('[data-bedien="vb:multivibrator-instelbaar:S1"]').click();
  await expect(page.getByTestId("simulatie-schakeling-stimuli")).toContainText("S1 dicht");
  const op = Number((await page.getByTestId("simulatie-schakeling-stimuli").textContent()).match(/(\d+\.\d+) s/)[1]);
  expect(op).toBeGreaterThanOrEqual(voor - 0.01);
  expect(op - voor, "zonder wachttijd van betekenis").toBeLessThan(0.5);
  await expect.poll(leds, { timeout: 30_000 }).toBeGreaterThan(0.5);
  await expect(speel).toHaveText("Pauze");
  // Een meter volgt mee; pauze zet de tijd stil.
  await speel.click();
  const stil = await nu();
  await page.waitForTimeout(400);
  expect(await nu()).toBe(stil);
  console.log("[live]", await status.textContent());
});

test("live naast ngspice: de run wordt nagerekend, met de bediening, en ngspice staat gestippeld in de grafiek", async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "multivibrator-instelbaar");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const klok = page.getByTestId("simulatie-schakeling-klok");
  const nu = async () => Number((await klok.textContent()).split("/")[0]);
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 30_000 });
  // Een meter op een pootje van T1; S1 dicht rond 0,6 s, dan nog ruim een seconde knipperen.
  await schema.locator('[data-prik="vb:multivibrator-instelbaar:T1.1:d"]').click({ force: true });
  await expect.poll(nu, { timeout: 30_000 }).toBeGreaterThan(0.6);
  await schema.locator('[data-bedien="vb:multivibrator-instelbaar:S1"]').click();
  await expect(page.getByTestId("simulatie-schakeling-stimuli")).toContainText("S1 dicht");
  const op = Number((await page.getByTestId("simulatie-schakeling-stimuli").textContent()).match(/(\d+\.\d+) s/)[1]);
  await expect.poll(nu, { timeout: 30_000 }).toBeGreaterThan(op + 1.2);
  // Narekenen: de tijd staat stil, ngspice rekent beide stukken (voor en na S1), de uitkomst staat eronder.
  await page.getByTestId("simulatie-schakeling-vergelijk-knop").click();
  await expect(page.getByTestId("simulatie-schakeling-speel")).toHaveText("Speel af");
  const uit = page.getByTestId("simulatie-schakeling-vergelijk-uitkomst");
  await expect(uit).toContainText("Nagerekend tot", { timeout: 120_000 });
  await expect(page.getByTestId("simulatie-schakeling-grafiek").locator("[data-referentie-van]")).toHaveCount(1);
  // Wat de twee motoren vonden, uit de run zelf: voor S1 is alles in rust en gelijk; daarna knippert het in beide.
  const run = await page.evaluate((pad) => {
    const s = window.__e2eModules[pad].useSchakelingRun.getState();
    const naam = `v(${s.meters[0].knoop.toLowerCase()})`;
    const a = s.uitkomst.vectoren[naam], b = s.referentie.uitkomst.vectoren[naam], tijd = s.uitkomst.tijd;
    const tot = (t) => tijd.findIndex((x) => x >= t);
    const zwaai = (w, i, j) => Math.max(...w.slice(i, j)) - Math.min(...w.slice(i, j));
    const k = tot(s.stimuli[0].t) - 2;
    let voor = 0;
    for (let i = 0; i < k; i++) voor = Math.max(voor, Math.abs(a[i] - b[i]));
    return { punten: [a.length, b.length], voor, zwaaiLive: zwaai(a, k, a.length), zwaaiRef: zwaai(b, k, b.length), vervolgen: s.opname.vervolgen.length, v: s.referentie.verschillen.find((x) => x.naam === naam) };
  }, SCHERM);
  console.log("[live naast ngspice]", JSON.stringify(run), await uit.textContent());
  expect(run.punten[1]).toBe(run.punten[0]);
  expect(run.vervolgen).toBe(1);
  expect(run.voor, "voor S1: beide in rust op dezelfde spanning").toBeLessThan(0.01);
  expect(run.zwaaiRef, "na S1 knippert het ook in ngspice").toBeGreaterThan(0.5 * run.zwaaiLive);
  expect(run.zwaaiLive).toBeGreaterThan(0.3);
});

test("live met geluid: een zaagtand op de ingang van het RC-filter is aan de uitgang te horen", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  // Een nagemaakt midi-keyboard (Web MIDI): window.__midi([0x90, 69, 100]) speelt een toets.
  await page.addInitScript(() => {
    const ingang = { name: "Test-keyboard", onmidimessage: null };
    window.__midi = (data) => ingang.onmidimessage?.({ data: Uint8Array.from(data) });
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["1", ingang]]), onstatechange: null });
  });
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "rc-filter");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await leegScherm(page);
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const status = page.getByTestId("simulatie-schakeling-status");
  const klok = page.getByTestId("simulatie-schakeling-klok");
  const speel = page.getByTestId("simulatie-schakeling-speel");
  const nu = async () => Number((await klok.textContent()).split("/")[0]);
  const niveau = async () => Number(await page.getByTestId("simulatie-niveau").getAttribute("data-niveau"));
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-geluid-aan").check();
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(status).toContainText("live op 48 kHz (toestandsmodel), met geluid", { timeout: 30_000 });
  // De audioklok is de klok: de tijd loopt, nog zonder toon is het stil.
  await expect.poll(nu, { timeout: 30_000 }).toBeGreaterThan(0.5);
  // Een meter op de ingang en een op de uitgang; een zaagtand op de ingang.
  await schema.locator('[data-prik="vb:rc-filter:R1.1:d"]').click({ force: true });
  await schema.locator('[data-prik="vb:rc-filter:R1.2:d"]').click({ force: true });
  await expect(schema.locator("[data-meter]")).toHaveCount(2);
  expect(await niveau(), "zonder toon is het stil").toBeLessThan(0.005);
  // De plekken heten naar wat eraan zit, niet naar de knoop in de netlijst.
  await expect(page.getByTestId("simulatie-invoer-knoop").locator("option")).toHaveText(["geen", "IN.1 · R1.1", "C1.1 · R1.2 · UIT.1"]);
  await expect(page.getByTestId("simulatie-schakeling-meters")).toContainText("IN.1 · R1.1");
  await page.getByTestId("simulatie-invoer-knoop").selectOption({ index: 1 });
  await expect(page.getByTestId("simulatie-invoer-vorm")).toHaveValue("zaagtand");
  await page.getByTestId("simulatie-luister-knoop").selectOption({ index: 1 });
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  // Een meter aan de rand van de tekening wordt niet afgesneden.
  expect(await schema.locator("svg").first().evaluate((el) => getComputedStyle(el).overflow)).toBe("visible");
  // Compressie: hetzelfde signaal komt veel harder uit de luidspreker; uit is het weer als eerst.
  const zonder = await niveau();
  await page.getByTestId("simulatie-compressie").check();
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(zonder * 2);
  await page.getByTestId("simulatie-compressie").uncheck();
  await expect.poll(niveau, { timeout: 15_000 }).toBeLessThan(zonder * 1.5);
  // Een luidsprekerkast bij het beluisteren: de gitaarkast laat geluid door; een eigen impulsrespons
  // zonder bestand verandert niets, met een bestand klinkt het, en een bestand dat geen geluid is krijgt een zin.
  const kast = page.getByTestId("simulatie-kast");
  await expect(kast).toHaveValue("geen");
  await expect(page.getByTestId("simulatie-kast-kies")).toHaveCount(0);
  await kast.selectOption("kast");
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.005);
  await kast.selectOption("eigen");
  await expect(page.getByTestId("simulatie-kast-naam")).toHaveText("nog geen bestand gekozen");
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await page.getByTestId("simulatie-kast-bestand").setInputFiles({ name: "kast.wav", mimeType: "audio/wav", buffer: toonWav(440, 0.05) });
  await expect(page.getByTestId("simulatie-kast-naam")).toHaveText("kast.wav");
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.005);
  await page.getByTestId("simulatie-kast-bestand").setInputFiles({ name: "niets.wav", mimeType: "audio/wav", buffer: Buffer.from("dit is geen geluid") });
  await expect(page.getByTestId("simulatie-kast-naam")).toContainText("kan dit bestand niet als geluid lezen");
  await kast.selectOption("geen");
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  // Opnemen: een seconde, dan stoppen en bewaren als wav (met de bedieningen in het bestand).
  const neemOp = page.getByTestId("simulatie-neem-op");
  await neemOp.click();
  await expect(neemOp).toHaveAttribute("data-opneemt", "ja");
  await expect(neemOp).toContainText(/Stop en bewaar \(1 s\)/, { timeout: 10_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), neemOp.click()]);
  await expect(neemOp).toHaveAttribute("data-opneemt", "nee");
  expect(download.suggestedFilename()).toMatch(/^RC.* \(opname \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\)\.wav$/i);
  const wav = fs.readFileSync(await download.path());
  expect(wav.subarray(0, 4).toString()).toBe("RIFF");
  expect(wav.subarray(8, 12).toString()).toBe("WAVE");
  expect(wav.toString("latin1")).toContain("Toon op");
  // Ruim een seconde op 48 kHz, 16 bit.
  expect(wav.length).toBeGreaterThan(48000 * 2);
  // Een midi-keyboard: zonder toets stil, een toets zet de toonhoogte en klinkt, loslaten is stil.
  await page.getByTestId("simulatie-midi").check();
  await expect(page.getByTestId("simulatie-midi-melding")).toHaveText("Midi: Test-keyboard");
  await expect.poll(niveau, { timeout: 15_000 }).toBeLessThan(0.005);
  await page.evaluate(() => window.__midi([0x90, 69, 100]));
  await expect(page.getByTestId("simulatie-schakeling-geluid")).toContainText("A4");
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  expect(Number(await page.getByTestId("simulatie-invoer-f").inputValue())).toBeCloseTo(Math.log10(440), 2);
  await page.evaluate(() => window.__midi([0x80, 69, 0]));
  await expect.poll(niveau, { timeout: 15_000 }).toBeLessThan(0.005);
  // Midi uit: de toon klinkt weer gewoon.
  await page.getByTestId("simulatie-midi").uncheck();
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  // Ruis op de ingang: ook te horen.
  await page.getByTestId("simulatie-invoer-vorm").selectOption("ruis");
  await expect(page.getByTestId("simulatie-schakeling-geluid")).toContainText("witte ruis");
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  // Een fragment: zonder bestand is het stil; met een geluidsbestand speelt dat in een lus op de ingang.
  await page.getByTestId("simulatie-invoer-vorm").selectOption("fragment");
  const fragment = page.getByTestId("simulatie-fragment-naam");
  await expect(fragment).toHaveText("nog geen geluid gekozen");
  await expect.poll(niveau, { timeout: 15_000 }).toBeLessThan(0.005);
  await page.getByTestId("simulatie-fragment-bestand").setInputFiles({ name: "gitaar.wav", mimeType: "audio/wav", buffer: toonWav(440, 0.5) });
  await expect(fragment).toHaveText("gitaar.wav · 0,5 s");
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  // Het zachte bestand (top een kwart) is op de sterkte van de invoer gebracht: 1 V top op de ingang.
  const topIn = () => page.evaluate((SCHERM) => { const s = window.__e2eModules[SCHERM].useSchakelingRun.getState(); const w = (s.uitkomst.vectoren[`v(${s.invoer.knoop.toLowerCase()})`] || []).slice(-2000); return Math.max(0, ...w.map(Math.abs)); }, SCHERM);
  await laadModule(page, SCHERM);
  await expect.poll(topIn, { timeout: 15_000 }).toBeGreaterThan(0.9);
  expect(await topIn()).toBeLessThan(1.01);
  // Een bestand zonder geluid krijgt een zin; het vorige fragment speelt door.
  await page.getByTestId("simulatie-fragment-bestand").setInputFiles({ name: "niets.wav", mimeType: "audio/wav", buffer: Buffer.from("dit is geen geluid") });
  await expect(fragment).toContainText("kan dit bestand niet als geluid lezen");
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  // Een getokkelde snaar: een schuif voor de toonhoogte, en te horen bij elke aanslag.
  await page.getByTestId("simulatie-invoer-vorm").selectOption("snaar");
  await expect(page.getByTestId("simulatie-invoer-f")).toBeVisible();
  await expect(fragment).toHaveCount(0);
  await expect.poll(topIn, { timeout: 15_000 }).toBeGreaterThan(0.3);
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await page.getByTestId("simulatie-invoer-vorm").selectOption("zaagtand");
  // De meter op de uitgang beweegt mee, en de tijd blijft lopen.
  const voor = await nu();
  await expect.poll(nu, { timeout: 15_000 }).toBeGreaterThan(voor + 0.5);
  // Pauze: de kern staat stil en het wordt stil.
  await speel.click();
  await expect(speel).toHaveText("Speel af");
  await expect.poll(niveau, { timeout: 15_000 }).toBeLessThan(0.005);
  const stil = await nu();
  await page.waitForTimeout(400);
  expect(await nu()).toBe(stil);
  // En weer verder.
  await speel.click();
  await expect.poll(nu, { timeout: 15_000 }).toBeGreaterThan(stil + 0.3);
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  console.log("[geluid]", await status.textContent(), "niveau", await niveau());
  // Zoomen zoals het canvas: de knoppen, het wiel rond de muis, en "passend".
  const vak = page.getByTestId("simulatie-schakeling-schema");
  const zoom = async () => Number(await vak.getAttribute("data-zoom"));
  const begin = await zoom();
  expect(begin).toBeGreaterThan(0);
  await page.getByTestId("simulatie-zoom-in").click();
  expect(await zoom()).toBeCloseTo(begin * 1.25, 3);
  const doos = await vak.boundingBox();
  await page.mouse.move(doos.x + 30, doos.y + 30);
  await page.mouse.wheel(0, 200);
  expect(await zoom()).toBeLessThan(begin * 1.25);
  await page.getByTestId("simulatie-zoom-passend").click();
  expect(await zoom()).toBeCloseTo(begin, 3);
  // Slepen op een leeg stuk schuift de tekening, zonder een meter te prikken.
  const voorSchuif = await vak.locator("svg").boundingBox();
  await page.mouse.move(doos.x + 8, doos.y + 8);
  await page.mouse.down();
  await page.mouse.move(doos.x + 60, doos.y + 40, { steps: 5 });
  await page.mouse.up();
  const naSchuif = await vak.locator("svg").boundingBox();
  expect(naSchuif.x - voorSchuif.x).toBeCloseTo(52, 0);
  await expect(schema.locator("[data-meter]")).toHaveCount(2);
  // De maat van een meter: L is groter dan M.
  const meterM = await schema.locator("[data-meter]").first().boundingBox();
  const eerste = await schema.locator("[data-meter]").first().getAttribute("data-meter");
  await page.getByTestId(`simulatie-metermaat-${eerste}`).selectOption("L");
  // Wachten tot de nieuwe maat getekend is: direct na de keuze kan de oude nog staan.
  await expect.poll(async () => (await schema.locator(`[data-meter="${eerste}"]`).boundingBox()).width, { timeout: 5000 }).toBeGreaterThan(meterM.width * 1.3);
  // Een meter weghalen: het kruisje bij de meter op het schema, of dat in de inspector.
  await schema.locator("[data-meter-weg]").first().click();
  await expect(schema.locator("[data-meter]")).toHaveCount(1);
  await page.getByTestId("simulatie-schakeling-meters").getByRole("button", { name: "Meter weghalen" }).click();
  await expect(schema.locator("[data-meter]")).toHaveCount(0);
});

test("live met geluid, vier keer overbemonsterd: de kern rekent fijner, het scherm en het geluid lopen gewoon door", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "rc-filter");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await leegScherm(page);
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const status = page.getByTestId("simulatie-schakeling-status");
  const klok = page.getByTestId("simulatie-schakeling-klok");
  const nu = async () => Number((await klok.textContent()).split("/")[0]);
  const niveau = async () => Number(await page.getByTestId("simulatie-niveau").getAttribute("data-niveau"));
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-overbemonster").selectOption("4");
  await page.getByTestId("simulatie-geluid-aan").check();
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(status).toContainText("live op 48 kHz (toestandsmodel, 4× overbemonsterd), met geluid", { timeout: 30_000 });
  await expect.poll(nu, { timeout: 30_000 }).toBeGreaterThan(0.5);
  // Een toon op de ingang is aan de uitgang te horen; de klok loopt gelijk met de audio.
  await schema.locator('[data-prik="vb:rc-filter:R1.1:d"]').click({ force: true });
  await schema.locator('[data-prik="vb:rc-filter:R1.2:d"]').click({ force: true });
  await expect(schema.locator("[data-meter]")).toHaveCount(2);
  await page.getByTestId("simulatie-invoer-knoop").selectOption({ index: 1 });
  await page.getByTestId("simulatie-luister-knoop").selectOption({ index: 1 });
  await expect.poll(niveau, { timeout: 15_000 }).toBeGreaterThan(0.01);
  const [t0, k0] = [await nu(), Date.now()];
  await page.waitForTimeout(2000);
  const tempo = (await nu() - t0) / ((Date.now() - k0) / 1000);
  console.log("[geluid 4x]", await status.textContent(), "niveau", await niveau(), "tempo", tempo.toFixed(2));
  expect(tempo, "de simulatie houdt de klok bij").toBeGreaterThan(0.85);
  expect(tempo).toBeLessThan(1.15);
});

test("drukknop: de CR-78-basdrum slaat aan zolang je S1 indrukt, live", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "cr78-basdrum");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await leegScherm(page);
  const schema = page.getByTestId("simulatie-schakeling-schema");
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 30_000 });
  // S1 staat er als drukknop (de weergave hoort bij het onderdeel), niet als tuimelschakelaar.
  const knop = schema.locator('[data-bedien="vb:cr78-basdrum:S1"] [data-weergave="button"]');
  await expect(knop).toHaveCount(1);
  await schema.locator('[data-prik="vb:cr78-basdrum:UIT.1:d"]').click({ force: true });
  const meter = schema.locator("[data-meter]");
  const doos = await knop.boundingBox();
  await page.mouse.move(doos.x + doos.width / 2, doos.y + doos.height / 2);
  await page.mouse.down();
  await expect(knop).toHaveAttribute("data-waarde", "aan");
  await page.waitForTimeout(80);
  await page.mouse.up();
  await expect(knop).toHaveAttribute("data-waarde", "uit", { timeout: 5_000 });
  // Indrukken en loslaten zijn twee bedieningen in de lijst.
  await expect(page.getByTestId("simulatie-schakeling-stimuli")).toContainText("S1 dicht");
  await expect(page.getByTestId("simulatie-schakeling-stimuli")).toContainText("S1 open");
  // De slag staat in de grafiek: de uitgang zwaait, en sterft daarna weer uit.
  const zwaai = await page.evaluate(() => {
    const lijn = document.querySelector('[data-testid="simulatie-schakeling-grafiek"] [data-lijn-van]');
    const ys = (lijn?.getAttribute("points") || "").trim().split(" ").map((p) => Number(p.split(",")[1]));
    return Math.max(...ys) - Math.min(...ys);
  });
  expect(zwaai, "de uitgang zwaait in de grafiek").toBeGreaterThan(20);
  await expect(meter).toHaveCount(1);
});

test("bewaren: de run gaat met zijn modeldelen en bestanden in één registratie naar het register", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  // Een nagebootst register: bestanden krijgen een id, het schema is nieuw, de standen bestaan al.
  const gezien = { bestanden: [], hashes: [], registraties: [] };
  await page.route("**/api/simulatie/bestanden", async (r) => {
    const naam = /filename="([^"]+)"/.exec(r.request().postData() || "")?.[1] || "?";
    gezien.bestanden.push(naam);
    await r.fulfill({ status: 201, json: { id: `bestand-${gezien.bestanden.length}`, hash: `hash-${gezien.bestanden.length}`, grootte: 10, naam, bestond: false } });
  });
  await page.route("**/api/simulatie/modeldelen/hash/*", async (r) => {
    gezien.hashes.push(r.request().url().split("/").pop());
    // Het tweede modeldeel (de standen) kent het register al, als nummer 7.
    if (gezien.hashes.length === 2) await r.fulfill({ json: { id: 7 } });
    else await r.fulfill({ status: 404, json: { error: "niet gevonden" } });
  });
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: { gebruikersnaam: "test", gebruiker_id: 3 } }));
  await page.route("**/registratie/", async (r) => {
    gezien.registraties.push(r.request().postDataJSON());
    await r.fulfill({ status: 201, json: { toegekendeIds: { "$nieuw.md1": 11, "$nieuw.run": 5 } } });
  });
  const CONTEXT = "/viz/react/src/studio/projectContext.js";
  for (const pad of [VOORBEELDEN, REGISTER, CONTEXT]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "led-dimmer");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  // Vóór het rekenen is er niets te bewaren.
  await expect(page.getByTestId("simulatie-schakeling-bewaren")).toHaveCount(0);
  // Schakelaar dicht en de potmeter helemaal open: de led brandt vol.
  await page.getByTestId("simulatie-bedien-S1").check();
  await page.getByTestId("simulatie-bedien-P1").evaluate((el) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "0");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.getByTestId("simulatie-schakeling-duur").fill("0.2");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("onderdelen doorgerekend in", { timeout: 180_000 });
  const knop = page.getByTestId("simulatie-schakeling-bewaar");
  const melding = page.getByTestId("simulatie-schakeling-bewaar-melding");
  // De run speelt vanzelf af en rekent dan bij (de simulatie loopt door): op pauze ligt vast wat er bewaard wordt.
  const speel = page.getByTestId("simulatie-schakeling-speel");
  if ((await speel.textContent())?.includes("Pauze")) await speel.click();
  await expect(speel).toHaveText("Speel af");
  // Het project van de run is het werkproject; of de gebruiker daar mag schrijven beslist het register.
  // Een project dat alleen lokaal bestaat heeft ook een id, maar daar kan de run niet bij bewaard worden.
  await page.evaluate((pad) => window.__e2eModules[pad].zetWerkprojectBron(() => "proj-test"), CONTEXT);
  await knop.click();
  await expect(melding).toContainText("Bewaren kan alleen in een project dat op de server staat.");
  expect(gezien.bestanden).toEqual([]);
  await page.evaluate((pad) => window.__e2eModules[pad].zetWerkprojectOpServerBron(() => true), CONTEXT);
  await expect(knop).toBeEnabled();
  await knop.click();
  await expect(melding).toContainText("Bewaard als run 5: 2 bestanden, 1 nieuw vastgelegd, 1 al bekend", { timeout: 30_000 });
  await expect(knop).toBeDisabled();
  await expect(knop).toHaveText("Bewaard");

  // Wat er naar het register ging.
  expect(gezien.bestanden).toEqual(["Led_met_schakelaar_en_dimmer.cir", "Led_met_schakelaar_en_dimmer.csv", expect.stringMatching(/^schakeling-[0-9a-f]{12}\.json$/)]);
  expect(gezien.hashes).toHaveLength(2);
  for (const h of gezien.hashes) expect(h).toMatch(/^[0-9a-f]{64}$/);
  expect(gezien.registraties).toHaveLength(1);
  const w = gezien.registraties[0].wijzigingen.map((x) => x.opvoer);
  const van = (type) => w.filter((x) => x[type]).map((x) => x[type]);
  // Eén nieuw modeldeel (het schema, met zijn momentopname); de standen bestaan al en worden hergebruikt.
  expect(van("simulatiemodeldeel")).toEqual([{ id: "$nieuw.md1" }]);
  expect(van("simulatiemodeldeelstand")).toEqual([{ simulatiemodeldeel_id: "$nieuw.md1", rol: "schakeling", naam: "Led met schakelaar en dimmer", hash: gezien.hashes[0], onderwerp: "vb:led-dimmer:diagram", inhoud: "bestand-3" }]);
  expect(van("simulatierundraaideop").map((d) => d.simulatiemodeldeel_id)).toEqual(["$nieuw.md1", 7]);
  expect(van("simulatierunkenmerk")[0]).toEqual({ simulatierun_id: "$nieuw.run", soort: "schakeling", project: "proj-test", scenario: "vb:led-dimmer:diagram", scenarionaam: "Led met schakelaar en dimmer", motor: "ngspice (eecircuit-engine 1.9.0)" });
  // De simulatietijd is het eind van de uitkomst: minstens het eerste stuk, meer als de run al doorliep.
  expect(van("simulatierunverloop")[0].simulatietijd).toBeGreaterThanOrEqual(0.2);
  expect(van("simulatierunverloop")[0]).toMatchObject({ einde: "zakelijke-uitkomst", eindtoestand: '{"leds":{"D1":"aan"}}' });
  expect(van("simulatierun_aanvang")[0].datum).toMatch(/^20\d\d-\d\d-\d\dT/);
  expect(van("simulatierunbestand").map((b) => [b.soort, b.naam, b.inhoud])).toEqual([["netlijst", "Led_met_schakelaar_en_dimmer.cir", "bestand-1"], ["golfvorm", "Led_met_schakelaar_en_dimmer.csv", "bestand-2"]]);
  expect(van("simulatierunuitgevoerddoor")[0]).toEqual({ simulatierun_id: "$nieuw.run", gebruiker_id: 3, gebruikersnaam: "test" });

  // Loopt de run daarna vanzelf door, dan is wat bewaard is korter dan wat er ligt: opnieuw te bewaren.
  await speel.click();
  await expect(knop).toHaveText("Bewaar opnieuw", { timeout: 60_000 });
  await expect(knop).toBeEnabled();
  await page.getByTestId("simulatie-schakeling-speel").click();

  // Na het omzetten van de schakelaar is het een nieuwe run: die kan opnieuw bewaard worden.
  await page.getByTestId("simulatie-bedien-S1").uncheck();
  await expect(knop).toBeEnabled({ timeout: 60_000 });
  await expect(knop).toHaveText("Bewaar run");
});

test("bewaren: een live run heet in het register toestandsmodel, en zijn netlijsten zeggen dat ze niet na te rekenen zijn", async ({ page }) => {
  await openStudio(page);
  const BEWAREN = "/viz/react/src/studio/activities/simulatieSchakelingBewaren.jsx";
  await laadModule(page, BEWAREN);
  const uit = await page.evaluate((pad) => {
    const { runUitStore } = window.__e2eModules[pad];
    // Een run zoals de store hem heeft: tot 0,5 s gerekend, met één bediening op 0,2 s.
    const stand = (motor) => ({
      diagramId: "d1", duur: 0.1, gerekendTot: 0.5, rekentijd: 1, bedienbaar: [], zichtbaar: [], sterkte: {}, uitkomst: null, live: motor ? { fs: 48000 } : null,
      opname: { titel: "Proef", gestart: "2026-12-13T12:00:00Z", subject: {}, netlijst: "titel\n.end", stimuli: [], vervolgen: [{ vanaf: 0.2, netlijst: "titel\n.tran 1u 0.1\n.end" }], ...(motor ? { motor } : {}) },
    });
    const r = (motor) => runUitStore(stand(motor), "p1");
    const [live, spice] = [r("toestandsmodel"), r(undefined)];
    // Met een ijking (stemtabel) gaat die als json mee: invoer als de midi hem gebruikt.
    const ijking = { knoop: "uit", overbemonster: 4, stand: "{}", tabel: [{ cv: 0, f: 261.6 }], metingen: [{ cv: 0, f: 261.6 }], wanneer: "2026-12-14T10:00:00Z" };
    const geijkt = runUitStore({ ...stand("toestandsmodel"), ijking, geijkt: true }, "p1").erbij.bestanden.at(-1);
    const los = runUitStore({ ...stand("toestandsmodel"), ijking, geijkt: false }, "p1").erbij.bestanden.at(-1);
    return {
      live: [live.run.motor, live.run.simulatietijd, live.erbij.bestanden[1].tekst.split("\n")[1]], spice: [spice.run.motor, spice.erbij.bestanden[1].tekst.split("\n")[1]],
      zonder: live.erbij.bestanden.map((b) => b.naam), ijking: [geijkt.soort, geijkt.naam, JSON.parse(geijkt.tekst), los.soort],
    };
  }, BEWAREN);
  expect(uit.live[0]).toBe("toestandsmodel (Omnium, live, 48000 Hz)");
  expect(uit.live[1]).toBe(0.5);
  expect(uit.live[2]).toContain("niet los na te rekenen");
  expect(uit.live[2]).toContain("van t=0.2 s tot t=0.5 s");
  expect(uit.spice[0]).toMatch(/^ngspice/);
  expect(uit.spice[1]).toContain("reken haar over dat interval");
  expect(uit.zonder.some((n) => n.endsWith(".ijking.json"))).toBe(false);
  expect(uit.ijking[0]).toBe("invoer");
  expect(uit.ijking[1]).toBe("Proef.ijking.json");
  expect(uit.ijking[2]).toMatchObject({ knoop: "uit", tabel: [{ cv: 0, f: 261.6 }], gebruikt: true });
  expect(uit.ijking[3]).toBe("overig");
});

test("envelop: GATE en CV krijgen een bron; de toets en een midi-keyboard bespelen de poort", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await page.addInitScript(() => {
    const ingang = { name: "Test-keyboard", onmidimessage: null };
    window.__midi = (data) => ingang.onmidimessage?.({ data: Uint8Array.from(data) });
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["1", ingang]]), onstatechange: null });
  });
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "envelop");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const status = page.getByTestId("simulatie-schakeling-status");
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(status).toContainText("live op 48 kHz", { timeout: 30_000 });
  const env = () => page.evaluate((pad) => { const s = window.__e2eModules[pad].useSchakelingRun.getState(); const y = s.uitkomst?.vectoren?.["v(env)"]; return y ? y[y.length - 1] : NaN; }, SCHERM);
  // In de netlijst van de live motor staan de bronnen op GATE en CV (hier alleen GATE).
  expect(await page.evaluate((pad) => window.__e2eModules[pad].useSchakelingRun.getState().opname.netlijst, SCHERM)).toMatch(/^VGATE GATE 0 DC 0$/m);
  // De toets: ingedrukt loopt de omhullende op, losgelaten zakt ze weer.
  const toets = page.getByTestId("simulatie-poort");
  await toets.hover();
  await page.mouse.down();
  await expect(toets).toHaveAttribute("data-aan", "ja");
  await expect.poll(env, { timeout: 15_000 }).toBeGreaterThan(4);
  await page.mouse.up();
  await expect(toets).toHaveAttribute("data-aan", "nee");
  await expect.poll(env, { timeout: 15_000 }).toBeLessThan(1);
  // Een midi-toets doet hetzelfde: het keyboard stuurt de poort, niet een toon.
  await page.getByTestId("simulatie-midi").check();
  await expect(page.getByTestId("simulatie-midi-melding")).toHaveText("Midi: Test-keyboard");
  await page.evaluate(() => window.__midi([0x90, 60, 100]));
  await expect(toets).toHaveAttribute("data-aan", "ja");
  await expect.poll(env, { timeout: 15_000 }).toBeGreaterThan(4);
  await page.evaluate(() => window.__midi([0x80, 60, 0]));
  await expect(toets).toHaveAttribute("data-aan", "nee");
});

test("ijken: de stem wordt gemeten, de midi zet zijn CV via de stemtabel, en draaien maakt de tabel oud", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await page.addInitScript(() => {
    const ingang = { name: "Test-keyboard", onmidimessage: null };
    window.__midi = (data) => ingang.onmidimessage?.({ data: Uint8Array.from(data) });
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["1", ingang]]), onstatechange: null });
  });
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "stem");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const status = page.getByTestId("simulatie-schakeling-status");
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(status).toContainText("live op 48 kHz", { timeout: 60_000 });
  // Het paneel zette al een meter op de uitgang: daar luister je, en daar meet het ijken (door filter en VCA heen).
  await expect.poll(() => page.evaluate((pad) => window.__e2eModules[pad].useSchakelingRun.getState().meters.map((m) => m.plek), SCHERM)).toEqual(["vb:stem:UIT.1"]);
  const knop = page.getByTestId("simulatie-ijk");
  await expect(knop).toHaveText("IJk de oscillator");
  await knop.click();
  const ijking = page.getByTestId("simulatie-ijking");
  await expect(ijking).toBeVisible({ timeout: 60_000 });
  // Ongeijkt is de stem vals (tot ~250 cent aan de randen); de tabel loopt van C1 tot C8 ongeveer.
  expect(Number(await ijking.getAttribute("data-cent"))).toBeGreaterThan(50);
  const tabel = await page.evaluate((pad) => window.__e2eModules[pad].useSchakelingRun.getState().ijking.tabel, SCHERM);
  // Op de uitgang vallen de hoogste punten weg (het filter neemt de grondtoon weg).
  expect(tabel.length).toBeGreaterThan(6);
  // De midi zet de CV via de tabel: A4 is dan precies de CV waarbij de stem 440 Hz geeft.
  await page.getByTestId("simulatie-midi").check();
  await expect(page.getByTestId("simulatie-midi-melding")).toHaveText("Midi: Test-keyboard");
  const cvNu = () => page.evaluate((pad) => window.__e2eModules[pad].poortNu().cv, SCHERM);
  await page.evaluate(() => window.__midi([0x90, 69, 100]));
  const geijkt = await cvNu();
  const i = tabel.findIndex((m) => m.f > 440);
  expect(geijkt).toBeGreaterThan(tabel[i - 1].cv);
  expect(geijkt).toBeLessThan(tabel[i].cv);
  await page.evaluate(() => window.__midi([0x80, 69, 0]));
  // Uit: weer 1 V per octaaf (A4 = 0,75 V).
  await page.getByTestId("simulatie-geijkt").uncheck();
  await page.evaluate(() => window.__midi([0x90, 69, 100]));
  expect(await cvNu()).toBeCloseTo(0.75, 6);
  await page.evaluate(() => window.__midi([0x80, 69, 0]));
  // Aan een knop draaien: de tabel is misschien niet meer goed.
  await expect(page.getByTestId("simulatie-ijking-oud")).toHaveCount(0);
  await page.evaluate((pad) => window.__e2eModules[pad].bedien("vb:stem:P6", { pos: 0.7 }), SCHERM);
  await expect(page.getByTestId("simulatie-ijking-oud")).toBeVisible();
  await expect(knop).toHaveText("IJk opnieuw");
  // Een tweede meter op de oscillator: dan kies je waar het ijken meet.
  await page.evaluate((pad) => window.__e2eModules[pad].prik("vb:stem:U4.7"), SCHERM);
  await page.getByTestId("simulatie-ijk-knoop").selectOption("SQV");
  await knop.click();
  await expect(page.getByTestId("simulatie-ijking")).toContainText("SQV", { timeout: 60_000 });
  await expect(page.getByTestId("simulatie-ijking-oud")).toHaveCount(0);
});

test("modulatie: het mod wheel zet MOD en de diepte van de digitale LFO; de DAC per poort is instelbaar", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await page.addInitScript(() => {
    const ingang = { name: "Test-keyboard", onmidimessage: null };
    window.__midi = (data) => ingang.onmidimessage?.({ data: Uint8Array.from(data) });
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["1", ingang]]), onstatechange: null });
  });
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "stem");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  const stuur = () => page.evaluate((pad) => window.__e2eModules[pad].stuurNu(), SCHERM);
  // De stem heeft vier poorten; zonder mod wheel staat MOD op 0 V en is er geen LFO.
  await expect(page.getByTestId("simulatie-modulatie")).toBeVisible();
  let s = await stuur();
  expect(Object.keys(s.vast).sort()).toEqual(["VCUTOFF", "VCV", "VGATE", "VMOD"]);
  expect(s.vast.VMOD).toBe(0);
  expect(s.dac.VCV.bits).toBe(16);
  expect(s.dac.VCUTOFF.bits).toBe(16);
  expect(s.dac.VMOD.bits).toBe(12);
  expect(s.lfo).toBeNull();
  // Het mod wheel van het keyboard (CC 1): MOD loopt mee (0–5 V), en de schuif volgt.
  await page.getByTestId("simulatie-midi").check();
  await page.evaluate(() => window.__midi([0xb0, 1, 127]));
  await expect(page.getByTestId("simulatie-modwiel")).toHaveValue("127");
  expect((await stuur()).vast.VMOD).toBeCloseTo(5, 6);
  // De digitale LFO op CUTOFF: de diepte is die bij een vol wiel maal de stand van het wiel.
  await page.getByTestId("simulatie-lfo").check();
  await page.getByTestId("simulatie-lfo-vorm").selectOption("sinus");
  await page.getByTestId("simulatie-lfo-diepte").fill("2");
  s = await stuur();
  expect(s.lfo).toEqual({ naar: "VCUTOFF", vorm: "sinus", f: 2, diepte: 2 });
  await page.getByTestId("simulatie-modwiel").fill("0");
  expect((await stuur()).lfo.diepte).toBe(0);
  // De DAC van CUTOFF grover (7 bit, zoals de schuiven van een Juno): dan hoor je de stapjes.
  await page.getByTestId("simulatie-dac-CUTOFF").selectOption("7");
  expect((await stuur()).dac.VCUTOFF.bits).toBe(7);
  // De run loopt door.
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz");
});

test("digitale chip: de sequencer rekent live uit het toestandsdiagram van de 4017, en zegt het als dat niet kan", async ({ page }) => {
  test.setTimeout(180_000);
  const DIAGRAMMEN = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/toestandsdiagrammen.js";
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, DIAGRAMMEN]) await laadModule(page, pad);
  await page.waitForFunction((pad) => ["schakeling05", "statemachine05"].every((p) => window.__e2eModules[pad].getProfieltype(p)), REGISTER, { timeout: 30_000 });
  const laad = (diagramId) =>
    page.evaluate(
      ({ VOORBEELDEN, REGISTER, DIAGRAMMEN, diagramId }) => {
        const m = window.__e2eModules;
        const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "sequencer");
        const elements = structuredClone(v.elements);
        elements.def4017 = { id: "def4017", naam: "CD4017", elementType: "onderdeeldefinitie", compartimenten: [], data: { toestandsdiagram: { profielId: "statemachine05", diagramId }, schmitt: "clk" } };
        Object.values(elements).find((e) => e.data?.waarde === "CD4017").data.definitie = "def4017";
        m[REGISTER].getProfieltype("statemachine05").useStore.getState().laadModel({ diagramTypeId: "statemachine", ...m[DIAGRAMMEN].teller4017() });
        m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
      },
      { VOORBEELDEN, REGISTER, DIAGRAMMEN, diagramId }
    );
  await laad("gedrag-4017");
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  // Met geluid: de kern gaat als tekst naar de worklet, met de vertaalde chip erin.
  await page.getByTestId("simulatie-geluid-aan").check();
  const status = page.getByTestId("simulatie-schakeling-status");
  const chips = page.getByTestId("simulatie-chips");
  await expect(chips).toHaveCount(0);
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(status).toContainText("live op 48 kHz", { timeout: 60_000 });
  await expect(chips).toContainText("CD4017: rekent uit het toestandsdiagram");
  // De klok loopt door: de worklet rekent met de chip.
  await expect.poll(async () => Number((await page.getByTestId("simulatie-schakeling-klok").textContent()).split("/")[0]), { timeout: 20_000 }).toBeGreaterThan(0.5);
  // Bewaar run legt vast dat de chip uit het diagram rekende, en uit welk.
  const BEWAREN = "/viz/react/src/studio/activities/simulatieSchakelingBewaren.jsx";
  for (const pad of [BEWAREN, SCHERM]) await laadModule(page, pad);
  const bewaard = () => page.evaluate(([b, s]) => {
    const { erbij } = window.__e2eModules[b].runUitStore(window.__e2eModules[s].useSchakelingRun.getState(), "p1");
    const f = erbij.bestanden.find((x) => x.naam.endsWith(".chips.json"));
    return { delen: erbij.modeldelen.map((d) => [d.rol, d.onderwerp]), soort: f?.soort, chips: f && JSON.parse(f.tekst) };
  }, [BEWAREN, SCHERM]);
  const met = await bewaard();
  expect(met.delen).toContainEqual(["onderdeeldefinitie", "gedrag-4017"]);
  expect(met.soort).toBe("invoer");
  expect(met.chips.uitDiagram[0]).toMatchObject({ subcircuit: "CNT4017", onderdeel: "U1", toestandsdiagram: { diagramId: "gedrag-4017" } });
  expect(met.chips.uitDiagram[0].vertaling.js).toContain("stap(");
  // Een verwijzing naar een diagram dat er niet is: de reden staat er, en de simulatie speelt.
  await laad("bestaat-niet");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(chips).toContainText("U1: het toestandsdiagram bestaat-niet is niet gevonden");
  await expect(chips).toContainText("Rekent uit het gedragsmodel");
  await expect(status).toContainText("live op 48 kHz", { timeout: 60_000 });
  const zonder = await bewaard();
  expect(zonder.delen.some(([rol]) => rol === "onderdeeldefinitie")).toBe(false);
  expect(zonder.soort).toBe("overig");
  expect(zonder.chips.meldingen[0].reden).toContain("niet gevonden");
});

test("schermtoetsenbord: muis en letters bespelen de stem, + en − wisselen het octaaf, een tekstveld speelt niet", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await page.addInitScript(() => {
    const ingang = { name: "Test-keyboard", onmidimessage: null };
    window.__midi = (data) => ingang.onmidimessage?.({ data: Uint8Array.from(data) });
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["1", ingang]]), onstatechange: null });
  });
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  const laad = (id) =>
    page.evaluate(
      ({ VOORBEELDEN, REGISTER, id }) => {
        const m = window.__e2eModules;
        const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === id);
        m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
      },
      { VOORBEELDEN, REGISTER, id }
    );
  await laad("stem");
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const klavier = page.getByTestId("simulatie-klavier");
  await expect(klavier).toHaveCount(0); // alleen bij Live
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await expect(klavier).toBeVisible();
  await expect(page.getByTestId("simulatie-klavier-noot")).toHaveText("Druk eerst op Simuleer.");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  const poort = () => page.evaluate((pad) => { const p = window.__e2eModules[pad].poortNu(); return `${p.gate ? "open" : "dicht"} ${p.cv.toFixed(3)}`; }, SCHERM);

  // De letters: A = C4 (0 V), H = A4; de laatste klinkt, loslaten valt terug op wat je nog vasthoudt.
  await page.keyboard.down("a");
  await expect.poll(poort).toBe("open 0.000");
  await page.keyboard.down("h");
  await expect.poll(poort).toBe("open 0.750");
  await expect(klavier.locator('[data-noot="69"]')).toHaveAttribute("data-aan", "ja");
  await expect(page.getByTestId("simulatie-klavier-noot")).toHaveText("A4 · CV 0,750 V");
  await page.keyboard.up("h");
  await expect.poll(poort).toBe("open 0.000");
  // Een octaaf hoger met een toets ingedrukt: die laat straks gewoon los.
  await page.keyboard.press("+");
  await expect(klavier).toHaveAttribute("data-octaaf", "5");
  await page.keyboard.up("a");
  await expect.poll(poort).toBe("dicht 0.000");
  await page.keyboard.down("l");
  await expect.poll(poort).toBe("open 2.167"); // D6
  await page.keyboard.up("l");
  await page.keyboard.press("-");
  await page.keyboard.press("-");
  await expect(klavier).toHaveAttribute("data-octaaf", "3");
  await page.getByTestId("simulatie-klavier-hoger").click();
  await expect(klavier).toHaveAttribute("data-octaaf", "4");

  // De muis: indrukken, glijden naar een andere toets, loslaten.
  const vak = await klavier.locator("svg").boundingBox();
  const wit = (i) => [vak.x + (vak.width * (i + 0.5)) / 15, vak.y + vak.height * 0.85];
  await page.mouse.move(...wit(0));
  await page.mouse.down();
  await expect.poll(poort).toBe("open 0.000");
  await page.mouse.move(...wit(7), { steps: 8 });
  await expect.poll(poort).toBe("open 1.000");
  await page.mouse.up();
  await expect.poll(poort).toBe("dicht 1.000");

  // In een veld typ je; na een schuif (mod wheel) speel je gewoon door.
  await page.getByTestId("simulatie-schakeling-duur").click();
  await page.keyboard.down("d");
  await page.keyboard.up("d");
  expect(await poort()).toBe("dicht 1.000");
  await page.getByTestId("simulatie-modwiel").focus();
  await page.keyboard.down("d");
  await expect.poll(poort).toBe("open 0.333");
  await page.keyboard.up("d");
  await expect.poll(poort).toBe("dicht 0.333");

  // Een midi-keyboard licht op het klavier op.
  await page.getByTestId("simulatie-midi").check();
  await expect(page.getByTestId("simulatie-midi-melding")).toHaveText("Midi: Test-keyboard");
  await page.evaluate(() => window.__midi([0x90, 64, 100]));
  await expect(klavier.locator('[data-noot="64"]')).toHaveAttribute("data-aan", "ja");
  await page.evaluate(() => window.__midi([0x80, 64, 0]));
  await expect(klavier).toHaveAttribute("data-klinkt", "");

  // Weg met het klavier: de letters doen niets meer.
  await page.getByTestId("simulatie-klavier-aan").uncheck();
  await expect(klavier).toHaveCount(0);
  await page.keyboard.down("a");
  await page.keyboard.up("a");
  expect(await poort()).toBe("dicht 0.333");
});

test("toon volgen: de golfvorm staat stil op de toon die erop staat, en op wat een oscillator zelf maakt", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  // Laad een voorbeeld, kies Live en zet een meter op de genoemde aansluitingen; geeft hun knopen.
  const begin = async (id, aansluitingen) => {
    await page.evaluate(
      ({ VOORBEELDEN, REGISTER, SCHERM, id }) => {
        const m = window.__e2eModules;
        const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === id);
        m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
        m[SCHERM].useSchakelingRun.setState({ diagramId: v.diagram.id, status: "leeg", motor: "live", knoopVan: {}, meters: [] });
      },
      { VOORBEELDEN, REGISTER, SCHERM, id }
    );
    await page.waitForFunction((pad) => Object.keys(window.__e2eModules[pad].useSchakelingRun.getState().knoopVan).length > 0, SCHERM);
    return page.evaluate(
      ({ REGISTER, SCHERM, aansluitingen }) => {
        const m = window.__e2eModules, { elements } = m[REGISTER].getProfieltype("schakeling05").useStore.getState();
        const { knoopVan } = m[SCHERM].useSchakelingRun.getState();
        const knopen = aansluitingen.map((naam) => Object.entries(knoopVan).find(([pid]) => { const o = elements[elements[pid]?.data?.randVan]; return ["stekker", "aansluiting"].includes(o?.elementType) && String(o.naam).toUpperCase() === naam; })[1]);
        m[SCHERM].useSchakelingRun.setState({ meters: knopen.map((knoop, i) => ({ knoop, kleur: ["#f97316", "#06b6d4"][i] })) });
        return knopen;
      },
      { REGISTER, SCHERM, aansluitingen }
    );
  };
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const toon = page.getByTestId("simulatie-golfvorm-toon"), golf = page.getByTestId("simulatie-golfvorm");
  const status = page.getByTestId("simulatie-schakeling-status");
  const lijn = (knoop) => golf.locator(`[data-golf-van="${knoop}"]`).getAttribute("points");
  const hoogten = (punten) => punten.trim().split(" ").map((p) => Number(p.split(",")[1]));

  // De fuzz met een toon op IN: de frequentie is bekend, en met geluid (de worklet) levert hij elk monster.
  const [IN, UIT] = await begin("fuzz", ["IN", "UIT"]);
  await page.getByTestId("simulatie-invoer-knoop").selectOption(IN);
  await page.getByTestId("simulatie-invoer-vorm").selectOption("sinus");
  await page.getByTestId("simulatie-geluid-aan").check();
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(status).toContainText("met geluid", { timeout: 60_000 });
  await page.getByTestId("simulatie-toon-volgen").check();
  await expect(toon).toHaveText("220,0 Hz, 3 perioden");
  // Stilstaand: de sinus op IN begint steeds in het midden en gaat omhoog, en twee beelden zijn gelijk.
  await page.waitForTimeout(3000);
  const a = hoogten(await lijn(IN)), beginA = await golf.getAttribute("data-begin");
  await expect.poll(() => golf.getAttribute("data-begin"), { intervals: [50] }).not.toBe(beginA);
  const b = hoogten(await lijn(IN));
  expect(a.length).toBeGreaterThan(600); // elk monster: 3 perioden van 218 monsters
  for (let i = 5; i < Math.min(a.length, b.length) - 5; i += 20) expect(Math.abs(a[i] - b[i])).toBeLessThan(3);
  expect(a[60]).toBeLessThan(a[2]); // omhoog op het scherm is een kleinere y
  expect((await lijn(UIT)).length).toBeGreaterThan(1000);
  await page.getByTestId("simulatie-golfvorm-perioden").fill("1");
  await expect(toon).toHaveText("220,0 Hz, 1 periode");
  // Ruis heeft geen toon: gewoon de laatste 20 ms.
  await page.getByTestId("simulatie-invoer-vorm").selectOption("ruis");
  await expect(toon).toHaveText("Geen toon te volgen: de laatste 20 ms.");
  await page.getByTestId("simulatie-toon-volgen").uncheck();
  await expect(golf).toHaveCount(0);
  await page.getByTestId("simulatie-invoer-knoop").selectOption("");
  await page.getByTestId("simulatie-geluid-aan").uncheck();

  // De stem maakt haar toon zelf (zonder geluid rekent de motor in de pagina): die wordt gemeten.
  const stemUit = (await begin("stem", ["UIT"]))[0];
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(status).toContainText("113 onderdelen, live op 48 kHz", { timeout: 60_000 });
  await page.getByTestId("simulatie-toon-volgen").check();
  await expect(toon).toContainText("Geen toon te volgen");
  await page.keyboard.down("a");
  await expect(toon).toContainText("(gemeten), 1 periode", { timeout: 15_000 });
  const hz = async () => Number((await toon.textContent()).split(" ")[0].replace(",", "."));
  await expect.poll(hz).toBeGreaterThan(270); // C4 op de ongeijkte stem: ongeveer 278 Hz
  expect(await hz()).toBeLessThan(286);
  expect((await lijn(stemUit)).length).toBeGreaterThan(500);
  await page.keyboard.up("a");
});

test("paneel: de stem heeft een paneel met namen; draaien daar is draaien aan het schema, en rechtsom is altijd meer", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  const laad = (id) =>
    page.evaluate(
      ({ VOORBEELDEN, REGISTER, SCHERM, id }) => {
        const m = window.__e2eModules;
        const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === id);
        m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
        m[SCHERM].useSchakelingRun.setState({ diagramId: v.diagram.id, status: "leeg", knoopVan: {}, meters: [], stand: {} });
      },
      { VOORBEELDEN, REGISTER, SCHERM, id }
    );
  await laad("stem");
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const paneel = page.getByTestId("simulatie-paneel"), schema = page.getByTestId("simulatie-schakeling-schema");
  await expect(paneel).toBeVisible();
  await expect(schema).toBeVisible();
  // De naam naast een onderdeel is leesbaar in het donkere thema (licht) en in het lichte (donker).
  const helderheid = () => schema.locator("text", { hasText: /^R21$/ }).first().evaluate((e) => getComputedStyle(e).fill.match(/\d+/g).slice(0, 3).reduce((som, x) => som + Number(x), 0) / 3);
  const thema = (naam) => page.evaluate((n) => document.querySelector("[data-studio-theme]").setAttribute("data-studio-theme", n), naam);
  await thema("light");
  expect(await helderheid()).toBeLessThan(90);
  await thema("dark");
  expect(await helderheid()).toBeGreaterThan(180);
  // De uitgang krijgt vanzelf een meter: dan is er iets te horen.
  const meters = () => page.evaluate((pad) => window.__e2eModules[pad].useSchakelingRun.getState().meters.length, SCHERM);
  await expect.poll(meters).toBe(1);
  // Op het front Spelen staan de acht controls om op te spelen, niet de twee om mee af te stellen.
  await expect(paneel.locator("[data-control]")).toHaveCount(8);
  await expect(paneel.locator('[data-control="stemming"]')).toHaveCount(0);

  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  const pos = (naam) => page.evaluate(({ pad, naam }) => window.__e2eModules[pad].useSchakelingRun.getState().bedienbaar.find((b) => b.naam === naam), { pad: SCHERM, naam });
  const draai = async (control, dy) => {
    const b = await paneel.locator(`[data-control="${control}"] [data-weergave="knob"]`).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 3);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 3 - dy, { steps: 5 });
    await page.mouse.up();
  };
  await draai("attack", 40);
  expect((await pos("P1")).pos).toBeGreaterThan(0.6);
  // Sustain en cutoff: op het paneel meer, aan de potmeter minder.
  await draai("sustain", 40);
  expect((await pos("P3")).pos).toBeLessThan(0.4);
  await expect(paneel.locator('[data-control="sustain"]')).toHaveAttribute("data-stand", /^(6|7|8|9)\d%$/);
  // Tijden in ms of s, de afsnijfrequentie in Hz.
  await expect(paneel.locator('[data-control="attack"] [data-waarde-tekst]')).toHaveText(/^(\d+ ms|1,\d+ s)$/);
  await expect(paneel.locator('[data-control="afsnijfrequentie"] [data-waarde-tekst]')).toHaveText("1,09 kHz");
  await paneel.locator('[data-control="lfoAan"] [data-weergave="toggle"]').click();
  expect((await pos("S1")).dicht).toBe(true);
  // Het mod wheel staat naast het klavier.
  await page.getByTestId("simulatie-klavier-mod").fill("127");
  await expect(page.getByTestId("simulatie-modwiel")).toHaveValue("127");

  // Het front Alles: ook afstellen, en de aansluitingen. GATE licht op zolang je een toets vasthoudt.
  await page.getByTestId("simulatie-front-alles").click();
  await expect(paneel.locator("[data-control]")).toHaveCount(10);
  await expect(paneel.locator("[data-poort]")).toHaveCount(5);
  await page.keyboard.down("a");
  await expect(paneel.locator('[data-poort="gate"]')).toHaveAttribute("data-actief", "ja");
  await page.keyboard.up("a");
  await expect(paneel.locator('[data-poort="gate"]')).toHaveAttribute("data-actief", "nee");

  // Alleen het paneel, alleen het schema.
  await page.getByTestId("simulatie-beeld-paneel").click();
  await expect(schema).toHaveCount(0);
  await expect(paneel).toBeVisible();
  await page.getByTestId("simulatie-beeld-schema").click();
  await expect(paneel).toHaveCount(0);
  await expect(schema).toBeVisible();
  // In de zijbalk heten de knoppen naar wat ze doen.
  await expect(page.getByTestId("simulatie-schakeling-bediening")).toContainText("attack (P1)");
  // Een schema zonder paneel heeft de keuze niet.
  await laad("fuzz");
  await expect(page.getByTestId("simulatie-beeld-paneel")).toHaveCount(0);
});

test("patches: kiezen zet alle knoppen in één keer, bewaren blijft na herladen, en een bestand gaat heen en terug", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  const begin = async () => {
    await openStudio(page);
    for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
    await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
    await page.evaluate(
      ({ VOORBEELDEN, REGISTER }) => {
        const m = window.__e2eModules;
        const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "stem");
        m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
      },
      { VOORBEELDEN, REGISTER }
    );
    await naar(page, "Simulatie");
    await page.getByTestId("simulatie-subject-schakeling").click();
    await expect(page.getByTestId("simulatie-paneel")).toBeVisible();
  };
  await begin();
  const keuze = page.getByTestId("simulatie-patch"), balk = page.getByTestId("simulatie-patches");
  const stand = (control) => page.getByTestId("simulatie-paneel").locator(`[data-control="${control}"]`);
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });

  // Kiezen: alle knoppen op hun stand, als één bediening op één moment. De focus is los: de letters spelen.
  await keuze.selectOption({ label: "Pluk" });
  await expect(stand("sustain")).toHaveAttribute("data-stand", "0%");
  await expect(stand("afsnijfrequentie")).toHaveAttribute("data-stand", "60%");
  await expect(balk).toHaveAttribute("data-gewijzigd", "nee");
  const stimuli = await page.evaluate((pad) => window.__e2eModules[pad].useSchakelingRun.getState().stimuli, SCHERM);
  expect(stimuli.length).toBe(8);
  expect(new Set(stimuli.map((x) => x.t)).size).toBe(1);
  await page.keyboard.down("a");
  await expect(page.getByTestId("simulatie-klavier")).toHaveAttribute("data-klinkt", "60");
  await page.keyboard.up("a");
  await expect(keuze.locator("option:checked")).toHaveText("Pluk");

  // Draaien: gewijzigd, en terug. Een patch van de Studio is niet te overschrijven of weg te gooien.
  await page.getByTestId("simulatie-bedien-P8").fill("0.9");
  await expect(balk).toHaveAttribute("data-gewijzigd", "ja");
  await expect(page.getByTestId("simulatie-patch-bewaar")).toHaveCount(0);
  await expect(page.getByTestId("simulatie-patch-weg")).toHaveCount(0);
  await page.getByTestId("simulatie-patch-terug").click();
  await expect(stand("resonantie")).toHaveAttribute("data-stand", "30%");
  await expect(balk).toHaveAttribute("data-gewijzigd", "nee");

  // Bewaar als: een eigen patch, die er na herladen nog is.
  await page.getByTestId("simulatie-bedien-P8").fill("0.9");
  await page.getByTestId("simulatie-patch-bewaar-als").click();
  const dialoog = page.getByRole("dialog");
  await dialoog.getByRole("textbox").fill("Mijn pluk");
  await dialoog.getByRole("button", { name: "Bewaren" }).click();
  await expect(keuze.locator("option:checked")).toHaveText("Mijn pluk");
  await page.getByTestId("simulatie-bedien-P8").fill("0.8");
  await page.getByTestId("simulatie-patch-bewaar").click();
  await expect(balk).toHaveAttribute("data-gewijzigd", "nee");

  // Als bestand: exporteren, weggooien, en weer importeren.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("simulatie-patch-export").click()]);
  expect(download.suggestedFilename()).toBe("Mijn pluk.patch.json");
  const pad = await download.path();
  const inhoud = JSON.parse(fs.readFileSync(pad, "utf8"));
  expect(inhoud.patches[0].controlState.mod_omnium_stem.resonantie).toBe(80);
  await page.reload();
  await begin();
  await keuze.selectOption({ label: "Mijn pluk" });
  await expect(stand("resonantie")).toHaveAttribute("data-stand", "80%");
  await page.getByTestId("simulatie-patch-weg").click();
  await page.getByRole("dialog").getByRole("button", { name: "Weggooien" }).click();
  await expect(keuze.locator("option", { hasText: "Mijn pluk" })).toHaveCount(0);
  await keuze.selectOption({ label: "Orgel" });
  await page.getByTestId("simulatie-patch-bestand").setInputFiles({ name: "x.patch.json", mimeType: "application/json", buffer: fs.readFileSync(pad) });
  await expect(keuze.locator("option:checked")).toHaveText("Mijn pluk");
  await expect(stand("resonantie")).toHaveAttribute("data-stand", "80%");
  // Een verkeerd bestand: een melding, en er verandert niets.
  await page.getByTestId("simulatie-patch-bestand").setInputFiles({ name: "fout.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(page.getByRole("dialog")).toContainText("geen patch of project van MusicBrain");
  await page.getByRole("dialog").getByRole("button", { name: "OK" }).click();
  await expect(keuze.locator("option:checked")).toHaveText("Mijn pluk");
});

test("scoop: tijd en volt per vakje, met AC, stilstaand of vrijlopend", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER, SCHERM }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "fuzz");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
      // N10 = IN (de toon, ±1 V), N4 = de collector van Q2 (rond 4 V).
      m[SCHERM].useSchakelingRun.setState({ diagramId: v.diagram.id, motor: "live", meters: [{ knoop: "N10", kleur: "#f97316" }, { knoop: "N4", kleur: "#06b6d4" }], invoer: { knoop: "N10", vorm: "sinus", f: 220, ampl: 1 } });
    },
    { VOORBEELDEN, REGISTER, SCHERM }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  const golf = page.getByTestId("simulatie-golfvorm"), tekst = page.getByTestId("simulatie-golfvorm-toon"), grafiek = page.getByTestId("simulatie-schakeling-grafiek");
  const y = async (knoop) => (await golf.locator(`[data-golf-van="${knoop}"]`).getAttribute("points")).trim().split(" ").map((p) => Number(p.split(",")[1]));

  // 1 ms per vakje: elk monster, tien vakjes breed. Zonder Toon volgen vrijlopend.
  await page.getByTestId("simulatie-scoop-tijd").selectOption({ label: "1 ms" });
  await expect(golf).toContainText("10.0 ms");
  await expect(tekst).toHaveText("Vrijlopend: de laatste 10 ms.");
  await page.getByTestId("simulatie-toon-volgen").check();
  await expect(tekst).toHaveText("220,0 Hz");
  await page.getByTestId("simulatie-scoop-tijd-min").click();
  await expect(golf).toContainText("5.00 ms");

  // 500 mV per vakje: ±2 V hoog, dus de sinus van ±1 V vult de helft (21 van de 42 eenheden om het midden op 50).
  await page.getByTestId("simulatie-scoop-volt").selectOption({ label: "500 mV" });
  await expect(golf).toContainText("2.0 V");
  await expect.poll(async () => Math.round(Math.min(...(await y("N10"))))).toBe(29);
  expect(Math.round(Math.max(...(await y("N10"))))).toBe(71);
  // De collector staat rond 4 V: buiten beeld, tot AC het gemiddelde eraf haalt.
  expect(Math.max(...(await y("N4")))).toBeLessThan(50);
  await page.getByTestId("simulatie-scoop-ac").check();
  await expect.poll(async () => Math.max(...(await y("N4")))).toBeGreaterThan(50);

  // Eigen schaal: elk signaal vult het scherm met zijn eigen zwaai, ook de collector rond 4 V zonder AC;
  // het bereik van elk signaal staat eronder en de volt per vakje geldt niet meer.
  await page.getByTestId("simulatie-scoop-ac").uncheck();
  await page.getByTestId("simulatie-scoop-eigen").check();
  const zwaai = async (knoop) => { const p = await y(knoop); return Math.max(...p) - Math.min(...p); };
  await expect.poll(() => zwaai("N10")).toBeGreaterThan(70);
  await expect.poll(() => zwaai("N4")).toBeGreaterThan(70);
  const schalen = page.getByTestId("simulatie-scoop-schalen");
  await expect(schalen.locator("[data-schaal-van]")).toHaveCount(2);
  await expect(schalen.locator('[data-schaal-van="N10"]')).toContainText("±1");
  await expect(schalen.locator('[data-schaal-van="N4"]')).toContainText("…");
  await expect(golf).not.toContainText("2.0 V");
  await page.getByTestId("simulatie-scoop-eigen").uncheck();
  await expect(schalen).toHaveCount(0);
  await expect(golf).toContainText("2.0 V");
  await page.getByTestId("simulatie-scoop-ac").check();

  // Groter: sleep de greep omhoog. De golf krijgt de ruimte, en de hoogte blijft bewaard; dubbelklik zet hem terug.
  const greep = page.getByTestId("simulatie-grafiek-greep");
  const hoog = async () => Math.round((await golf.boundingBox()).height);
  expect(await hoog()).toBe(110);
  const g = await greep.boundingBox();
  await page.mouse.move(g.x + 200, g.y + 3);
  await page.mouse.down();
  await page.mouse.move(g.x + 200, g.y - 147, { steps: 5 });
  await page.mouse.up();
  await expect.poll(hoog).toBe(260);
  await expect.poll(async () => { const p = await y("N10"); return Math.max(...p) - Math.min(...p); }).toBeGreaterThan(100);
  expect(await page.evaluate(() => localStorage.getItem("studio05-scoop-hoogte"))).toBe("260");
  await greep.dblclick();
  await expect.poll(hoog).toBe(110);

  // 100 ms per vakje: het verloop, een seconde breed. Automatisch: weer zoals het was.
  await page.getByTestId("simulatie-scoop-tijd").selectOption({ label: "100 ms" });
  await expect(golf).toHaveCount(0);
  await expect(grafiek.locator("[data-vakjes] line")).toHaveCount(18);
  await expect(grafiek).toContainText("-2.0 V");
  await page.getByTestId("simulatie-scoop-tijd").selectOption({ label: "auto" });
  await expect(tekst).toHaveText("220,0 Hz, 3 perioden");
});

test("buis: de triodetrap met de ECC83 rekent live in het scherm, op het rustpunt van ngspice (170 V en 1,20 V)", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "triodetrap");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await leegScherm(page);
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const klok = page.getByTestId("simulatie-schakeling-klok");
  const nu = async () => Number((await klok.textContent()).split("/")[0]);
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  // De buis mag niet zijn overgeslagen: dan liep de motor wel, maar zonder V1.
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 30_000 });
  // Een meter op de anode (pootje 1) en op de kathode (pootje 3) van V1.
  await schema.locator('[data-prik="vb:triodetrap:V1.1:d"]').click({ force: true });
  await schema.locator('[data-prik="vb:triodetrap:V1.3:d"]').click({ force: true });
  await expect.poll(nu, { timeout: 30_000 }).toBeGreaterThan(0.5);
  const run = await page.evaluate((pad) => {
    const s = window.__e2eModules[pad].useSchakelingRun.getState();
    const laatste = (m) => { const w = s.uitkomst.vectoren[`v(${m.knoop.toLowerCase()})`]; return w[w.length - 1]; };
    return { meters: s.meters.length, anode: laatste(s.meters[0]), kathode: laatste(s.meters[1]), overgeslagen: (s.netlijst?.overgeslagen || []).map((o) => o.naam) };
  }, SCHERM);
  console.log("[triodetrap live]", JSON.stringify(run));
  expect(run.meters).toBe(2);
  expect(run.overgeslagen, "V1 rekent mee").not.toContain("V1");
  // ngspice op dezelfde trap (22-12-2026): anode 170,0 V, kathode 1,20 V.
  expect(Math.abs(run.anode - 170), `anode ${run.anode} V`).toBeLessThan(3);
  expect(Math.abs(run.kathode - 1.2), `kathode ${run.kathode} V`).toBeLessThan(0.05);
});

test("buis: de hele buizenversterker rekent live vanaf het blokschema, en B+ komt uit zijn eigen voeding", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  // Het blokschema met de binnenkant van zijn blokken: de simulatie rekent ze als één schakeling.
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "buizenversterker");
      const diagrams = Object.fromEntries([v.diagram, ...(v.binnen || [])].map((d) => [d.id, d]));
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await leegScherm(page);
  // Het scherm opent het diagram dat in de editor open staat (het blokschema), en de binnenkant van een
  // blok staat achteraan in de lijst: los van zijn blokschema rekent die zonder zijn voeding.
  const schemaKeuze = page.getByTestId("simulatie-schakeling-diagram");
  const blokschema = await page.evaluate((VOORBEELDEN) => window.__e2eModules[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "buizenversterker").diagram.id, VOORBEELDEN);
  await expect(schemaKeuze).toHaveValue(blokschema);
  expect(await schemaKeuze.locator("option").first().getAttribute("value")).toBe(blokschema);
  await expect(schemaKeuze.locator("option")).toHaveCount(5);
  const klok = page.getByTestId("simulatie-schakeling-klok");
  const nu = async () => Number((await klok.textContent()).split("/")[0]);
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  const status = page.getByTestId("simulatie-schakeling-status");
  await expect(status).toContainText("live op 48 kHz", { timeout: 60_000 });
  // Alle blokken tellen mee: voeding, voortrap, toonregeling en eindtrap, 38 onderdelen samen.
  await expect(status).toContainText("38 onderdelen");
  // De voeding komt op: de gelijkrichtbuis laadt de afvlakking in een paar seconden.
  await expect.poll(nu, { timeout: 120_000 }).toBeGreaterThan(6);
  const run = await page.evaluate((pad) => {
    const s = window.__e2eModules[pad].useSchakelingRun.getState();
    const bp = s.voedingen.find((v) => v.naam === "B+");
    const w = bp ? s.uitkomst.vectoren[`v(${bp.knoop.toLowerCase()})`] : null;
    return { bp: w ? w[w.length - 1] : null, volt: bp?.volt ?? null, overgeslagen: s.overgeslagen.map((o) => o.naam) };
  }, SCHERM);
  console.log("[buizenversterker live]", JSON.stringify(run));
  expect(run.overgeslagen, "geen onderdeel overgeslagen").toEqual([]);
  // B+ heeft geen spanning in de naam: er staat geen bron op, de schakeling maakt hem zelf.
  expect(run.volt).toBeNull();
  // ngspice, belast: 302 V (M2-ELECTRONICA, 23-12-2026); live na 6 s: 305 V.
  expect(run.bp, `B+ ${run.bp} V`).toBeGreaterThan(290);
  expect(run.bp, `B+ ${run.bp} V`).toBeLessThan(320);
  await expect(page.getByTestId("simulatie-voeding-B+")).toContainText("komt uit de schakeling");

  // Beluisteren: de luidspreker staat op het blokschema (Schakeling 1.42.0). Een meter op IN en
  // een op de luidspreker.
  const schema = page.getByTestId("simulatie-schakeling-schema");
  await schema.locator('[data-prik="vb:buizenversterker:IN.1:d"]').click({ force: true });
  await schema.locator('[data-prik="vb:buizenversterker:LS1.1:d"]').click({ force: true });
  const knopen = await page.evaluate((pad) => window.__e2eModules[pad].useSchakelingRun.getState().meters.map((m) => m.knoop), SCHERM);
  expect(knopen).toHaveLength(2);
  // Een sinus op de ingang: over de luidspreker staat dan wisselspanning van volts.
  await page.getByTestId("simulatie-invoer-knoop").selectOption(knopen[0]);
  await page.getByTestId("simulatie-invoer-vorm").selectOption("sinus");
  const zwaai = () => page.evaluate(({ pad, knoop }) => {
    const w = window.__e2eModules[pad].useSchakelingRun.getState().uitkomst.vectoren[`v(${knoop.toLowerCase()})`].slice(-4800);
    return Math.max(...w) - Math.min(...w);
  }, { pad: SCHERM, knoop: knopen[1] });
  await expect.poll(zwaai, { timeout: 30_000 }).toBeGreaterThan(2);
  console.log("[buizenversterker live] zwaai over de luidspreker", await zwaai());
  // Als VU-meter: de effectieve waarde van het wisselende deel, een rustige uitslag in volts.
  await page.getByTestId("simulatie-meterstijl-" + knopen[1]).selectOption("vu");
  const vu = schema.locator(`[data-meter="${knopen[1]}"]`);
  await expect(vu).toHaveAttribute("data-meterstijl", "vu");
  await expect(vu.locator('[data-weergave="meter"][data-stijl="analoog"]')).toHaveAttribute("data-tekst", /V~$/);
  await expect.poll(async () => Number(await vu.getAttribute("data-volt")), { timeout: 15_000 }).toBeGreaterThan(2);
  console.log("[buizenversterker live] VU over de luidspreker", await vu.getAttribute("data-volt"));
  expect(Number(await vu.getAttribute("data-volt"))).toBeLessThan(12);
  // De sterkte van de toon is instelbaar. Met twee trioden vóór de eindtrap is 100 mV nog
  // overstuurd; op 10 mV staat er duidelijk minder over de luidspreker.
  const luid = Number(await vu.getAttribute("data-volt"));
  await page.getByTestId("simulatie-invoer-top").fill("-2");
  await expect(page.getByTestId("simulatie-invoer-top-tekst")).toHaveText("10 mV");
  await expect.poll(async () => Number(await vu.getAttribute("data-volt")), { timeout: 15_000 }).toBeLessThan(luid * 0.7);
  console.log("[buizenversterker live] VU bij 10 mV top", await vu.getAttribute("data-volt"));
  // De volumeknop (P5, in het blok Toonregeling) dicht: het wordt stil over de luidspreker.
  await page.getByTestId("simulatie-invoer-top").fill("0");
  await page.getByTestId("simulatie-bedien-P5").fill("0");
  await expect.poll(async () => Number(await vu.getAttribute("data-volt")), { timeout: 15_000 }).toBeLessThan(0.2);
  await page.getByTestId("simulatie-bedien-P5").fill("0.5");

  // Kijken in een blok: met "In beeld" prik je een meter in de eindtrap (het signaal na Volume);
  // de hele versterker blijft rekenen, en de meters blijven staan als je teruggaat.
  await expect(page.getByTestId("simulatie-bladen").locator("button")).toHaveText(["Buizenversterker (blokschema)", "Voorversterker (binnenkant)", "Toonregeling (binnenkant)", "Eindtrap (binnenkant)", "Voeding (binnenkant)"]);
  await page.getByTestId("simulatie-blad-Eindtrap (binnenkant)").click();
  await schema.locator('[data-prik="vb:buizenversterker-eindtrap:C11.1:d"]').click({ force: true });
  await expect.poll(() => page.evaluate((pad) => window.__e2eModules[pad].useSchakelingRun.getState().meters.length, SCHERM)).toBe(3);
  await page.getByTestId("simulatie-blad-Buizenversterker (blokschema)").click();
  await expect(schema.locator('[data-prik="vb:buizenversterker:IN.1:d"]')).toHaveCount(1);
  // Dubbelklik op een blok opent zijn binnenkant, zoals op het canvas.
  await schema.locator("g.dc-voorkomen", { hasText: "Toonregeling" }).first().dblclick({ force: true });
  await expect(page.getByTestId("simulatie-blad-Toonregeling (binnenkant)")).toHaveAttribute("aria-pressed", "true");
  await expect(schema.locator('[data-prik="vb:buizenversterker:IN.1:d"]')).toHaveCount(0);
  await page.getByTestId("simulatie-blad-Buizenversterker (blokschema)").click();
  expect(await page.evaluate((pad) => window.__e2eModules[pad].useSchakelingRun.getState().meters.length, SCHERM)).toBe(3);
  // Narekenen met ngspice duurt bij deze schakeling lang en meldt pas iets als een stuk af is:
  // er loopt een teller mee, en Stop breekt het af zonder foutmelding; de live run blijft staan.
  const vergelijk = page.getByTestId("simulatie-schakeling-vergelijk-knop");
  await vergelijk.click();
  await expect(vergelijk).toContainText("ngspice rekent na");
  await expect(page.getByTestId("simulatie-schakeling-vergelijk-bezig")).toContainText(/Bezig met stuk \d+, [1-9]\d* s/, { timeout: 15_000 });
  await page.getByTestId("simulatie-schakeling-vergelijk-stop").click();
  await expect(vergelijk).toHaveText("Vergelijk met ngspice");
  await expect(vergelijk).toBeEnabled();
  await expect(page.getByTestId("simulatie-schakeling-vergelijk-stop")).toHaveCount(0);
  const na = await page.evaluate((pad) => { const s = window.__e2eModules[pad].useSchakelingRun.getState(); return { fout: s.fout, referentie: s.referentie, punten: s.uitkomst.tijd.length }; }, SCHERM);
  expect(na.fout).toBe("");
  expect(na.referentie).toBeNull();
  expect(na.punten).toBeGreaterThan(1000);
});

test("gitaar: de bedrading begint met de knoppen open, de piek van spoel en kabel is te meten, toon en schakelaar veranderen hem, en de snaar is te horen", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === "gitaar");
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { VOORBEELDEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await leegScherm(page);
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const staat = (f) => page.evaluate(({ SCHERM, f }) => new Function("s", `return (${f})(s)`)(window.__e2eModules[SCHERM].useSchakelingRun.getState()), { SCHERM, f: f.toString() });
  // Vóór de eerste run: de knoppen open en beide elementen aan, zoals je een gitaar meestal bespeelt.
  await expect.poll(() => staat((s) => s.bedienbaar.length), { timeout: 15_000 }).toBe(4);
  const begin = await staat((s) => Object.fromEntries(s.bedienbaar.map((b) => [b.id.split(":").pop(), b.soort === "potmeter" ? b.pos : b.dicht])));
  expect(begin).toEqual({ S1: true, S2: true, P2: 1, P1: 1 });
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-geluid-aan").check();
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz (toestandsmodel), met geluid", { timeout: 60_000 });
  // Een meter op de snaar en een op de uitgang; een sinus van 100 mV op SNAAR.
  await schema.locator('[data-prik="vb:gitaar:SNAAR.1:d"]').click({ force: true });
  await schema.locator('[data-prik="vb:gitaar:UIT.1:d"]').click({ force: true });
  await expect(schema.locator("[data-meter]")).toHaveCount(2);
  const invoer = page.getByTestId("simulatie-invoer-knoop");
  const snaar = await invoer.locator("option").evaluateAll((os) => os.find((o) => o.textContent.includes("SNAAR"))?.value);
  expect(snaar, "SNAAR staat in de lijst van de invoer").toBeTruthy();
  await invoer.selectOption(snaar);
  await page.getByTestId("simulatie-invoer-vorm").selectOption("sinus");
  await page.getByTestId("simulatie-invoer-top").fill("-1");
  // Hoeveel keer de uitgang groter is dan de snaar, over de laatste halve seconde.
  const keer = () => staat((s) => {
    const top = (m) => Math.max(0, ...(s.uitkomst.vectoren[`v(${m.knoop.toLowerCase()})`] || []).slice(-100).map(Math.abs));
    const inM = s.meters.find((m) => m.knoop === s.invoer.knoop), uitM = s.meters.find((m) => m.knoop !== s.invoer.knoop);
    return top(uitM) / (top(inM) || 1);
  });
  const stabiel = async () => { await page.waitForTimeout(1500); return keer(); };
  // 500 Hz: ruim onder de piek, de uitgang volgt de snaar.
  await page.getByTestId("simulatie-invoer-f").fill("2.7");
  const laag = await stabiel();
  expect(laag).toBeGreaterThan(0.8);
  expect(laag).toBeLessThan(1.25);
  // 5 kHz: bij de piek van spoel en kabel (beide elementen: 5,3 kHz, 2,2 keer).
  await page.getByTestId("simulatie-invoer-f").fill("3.7");
  const piek = await stabiel();
  expect(piek).toBeGreaterThan(1.6);
  expect(piek).toBeLessThan(2.6);
  // Eén element (brug uit): de piek ligt lager (3,8 kHz), dus op 5 kHz blijft er minder over.
  await page.evaluate((SCHERM) => window.__e2eModules[SCHERM].bedien("vb:gitaar:S2", { dicht: false }), SCHERM);
  const een = await stabiel();
  expect(een).toBeLessThan(piek * 0.8);
  expect(een).toBeGreaterThan(0.3);
  await page.evaluate((SCHERM) => window.__e2eModules[SCHERM].bedien("vb:gitaar:S2", { dicht: true }), SCHERM);
  // Toon dicht: de condensator ligt aan de spoel en het hoog is weg.
  await page.evaluate((SCHERM) => window.__e2eModules[SCHERM].bedien("vb:gitaar:P2", { pos: 0 }), SCHERM);
  const dof = await stabiel();
  expect(dof).toBeLessThan(0.3);
  await page.evaluate((SCHERM) => window.__e2eModules[SCHERM].bedien("vb:gitaar:P2", { pos: 1 }), SCHERM);
  // Volume dicht: stil.
  await page.evaluate((SCHERM) => window.__e2eModules[SCHERM].bedien("vb:gitaar:P1", { pos: 0 }), SCHERM);
  expect(await stabiel()).toBeLessThan(0.02);
  await page.evaluate((SCHERM) => window.__e2eModules[SCHERM].bedien("vb:gitaar:P1", { pos: 1 }), SCHERM);
  // De snaar op SNAAR (een lage A: op 5 kHz sterft een snaar binnen een paar milliseconden uit),
  // luisteren op de uitgang met compressie: er komt geluid.
  await page.getByTestId("simulatie-invoer-vorm").selectOption("snaar");
  await page.getByTestId("simulatie-invoer-f").fill("2.04");
  const uit = await staat((s) => s.meters.find((m) => m.knoop !== s.invoer.knoop).knoop);
  await page.getByTestId("simulatie-luister-knoop").selectOption(uit);
  await page.getByTestId("simulatie-compressie").check();
  const niveau = async () => Number(await page.getByTestId("simulatie-niveau").getAttribute("data-niveau"));
  await expect.poll(niveau, { timeout: 20_000 }).toBeGreaterThan(0.02);
  expect(await staat((s) => s.fout || "")).toBe("");
});

// Jacks met een schakelcontact (Schakeling 1.63.0, 25-12): zonder plug verbindt het contact de tip
// door, met plug is het open. De plug zit erin als je hem erin doet, of als er een toon op de tip
// staat (afgeleid: geen bediening). Een dubbele jack heeft twee plugjes, elk bij zijn eigen pen.
test("jack met schakelcontact: zonder plug door, met plug open, een toon op de tip steekt de plug erin", async ({ page }) => {
  test.setTimeout(240_000);
  const BOUW = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/bouw.js";
  const SYMBOLEN = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/symbolen.js";
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [BOUW, SYMBOLEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ BOUW, SYMBOLEN, REGISTER }) => {
      const m = window.__e2eModules;
      const { bouwSchakeling, net, aarde } = m[BOUW];
      const jack = m[SYMBOLEN].icSymbool("stekker", { links: [["TN", "3"], ["S", "1"]], rechts: [["T", "2"]] });
      const dubbel = m[SYMBOLEN].icSymbool("stekker", { links: [["TN_TOP", "3"], ["TN_BOT", "6"], ["S", "1"]], rechts: [["T_TOP", "2"], ["T_BOT", "5"]] });
      const NEER = { rot: 90 };
      // IN ligt op het vaste contact van J1 (NORM), UIT op de tip: zonder plug loopt IN door naar UIT.
      const v = bouwSchakeling({
        id: "jackproef", naam: "Jack met schakelcontact (test)", rubriek: "TEST", beschrijving: "",
        onderdelen: [
          ["IN", "aansluiting", "in", 3, 9],
          ["R2", "weerstand", "10k", 8, 14, NEER],
          ["J1", jack, "", 18, 10],
          ["R1", "weerstand", "10k", 30, 14, NEER],
          ["UIT", "aansluiting", "uit", 38, 9, { rot: 180 }],
          ["J2", dubbel, "", 18, 26],
          ["R3", "weerstand", "10k", 8, 30, NEER],
          ["R4", "weerstand", "10k", 30, 30, NEER],
          ["R5", "weerstand", "10k", 36, 30, NEER],
        ],
        netten: [
          net("NORM", [8, 9], "IN.1", "R2.1", "J1.TN"),
          net("TIP", [30, 9], "J1.T", "R1.1", "UIT.1"),
          net("NORM2", [8, 25], "J2.TN_TOP", "J2.TN_BOT", "R3.1"),
          net("BOVEN", [30, 25], "J2.T_TOP", "R4.1"),
          net("ONDER", [36, 27], "J2.T_BOT", "R5.1"),
          aarde("R2.2", "R1.2", "J1.S", "J2.S", "R3.2", "R4.2", "R5.2"),
        ],
      });
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { BOUW, SYMBOLEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await leegScherm(page);
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const staat = (f) => page.evaluate(({ SCHERM, f }) => new Function("s", `return (${f})(s)`)(window.__e2eModules[SCHERM].useSchakelingRun.getState()), { SCHERM, f: f.toString() });
  // Drie regels: J1, en de twee bussen van J2. Een jack is een vinkje, geen schuif.
  await expect.poll(() => staat((s) => s.bedienbaar.map((b) => `${b.naam}:${b.soort}`).join(",")), { timeout: 15_000 }).toBe("J1:jack,J2 boven:jack,J2 onder:jack");
  const j1 = page.getByTestId("simulatie-bedien-J1");
  await expect(j1).toHaveAttribute("type", "checkbox");
  await expect(j1).not.toBeChecked();
  await expect(page.getByTestId("simulatie-schakeling-bediening")).toContainText("J1: geen plug");

  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  // Drie plugjes op het schema, allemaal eruit; de twee van J2 staan elk bij hun eigen pen.
  await expect(schema.locator("[data-plug]")).toHaveCount(3);
  await expect(schema.locator('[data-plug="ja"]')).toHaveCount(0);
  const plek = (id) => schema.locator(`[data-bedien="${id}"]`).getAttribute("transform");
  expect(await plek("vb:jackproef:J2#TOP")).not.toBe(await plek("vb:jackproef:J2#BOT"));

  // Een meter op het vaste contact (NORM) en een op de tip (TIP).
  const prikken = await schema.locator("[data-prik]").evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-prik")))]);
  const knoopVan = await staat((s) => s.knoopVan);
  const prikOp = (knoop) => prikken.find((p) => Object.entries(knoopVan).some(([pid, k]) => k === knoop && p.startsWith(pid)));
  for (const k of ["NORM", "TIP"]) {
    expect(prikOp(k), `een plek om te meten op ${k}`).toBeTruthy();
    await schema.locator(`[data-prik="${prikOp(k)}"]`).first().click({ force: true });
  }
  await expect.poll(() => staat((s) => s.meters.map((m) => m.knoop).sort().join(","))).toBe("NORM,TIP");
  const top = async () => {
    await page.waitForTimeout(1500);
    return staat((s) => Object.fromEntries(s.meters.map((m) => [m.knoop, Math.max(0, ...(s.uitkomst.vectoren[`v(${m.knoop.toLowerCase()})`] || []).slice(-100).map(Math.abs))])));
  };
  const invoer = page.getByTestId("simulatie-invoer-knoop");
  const kies = async (naam) => invoer.selectOption(await invoer.locator("option").evaluateAll((os, naam) => os.find((o) => o.textContent.includes(naam))?.value, naam));

  // Toon op het vaste contact, geen plug: de tip volgt (een lege ingang ligt aan zijn vaste contact).
  await kies("NORM");
  await page.getByTestId("simulatie-invoer-vorm").selectOption("sinus");
  const door = await top();
  expect(door.NORM).toBeGreaterThan(0.05);
  expect(door.TIP / door.NORM).toBeGreaterThan(0.9);
  await expect(j1).not.toBeChecked(); // de toon staat niet op de tip: geen plug
  // Plug erin: het contact is open, de tip is stil. Dat is een bediening.
  await j1.check();
  const open = await top();
  expect(open.TIP / open.NORM).toBeLessThan(0.05);
  await expect(schema.locator('[data-bedien="vb:jackproef:J1"]')).toHaveAttribute("data-plug", "ja");
  expect(await staat((s) => s.stimuli.map((x) => `${x.naam} ${JSON.stringify(x.stand)}`))).toEqual(['J1 {"plug":true}']);
  await expect(page.getByTestId("simulatie-schakeling-stimuli")).toContainText("J1 plug erin");
  await j1.uncheck();
  expect((await top()).TIP / open.NORM).toBeGreaterThan(0.9);

  // Toon op de tip: dan zit er een kabel in. Het vinkje staat aan en vast, het vaste contact is stil,
  // en er komt geen bediening bij.
  const bediend = await staat((s) => s.stimuli.length);
  await kies("TIP");
  await expect(j1).toBeChecked();
  await expect(j1).toBeDisabled();
  await expect(page.getByTestId("simulatie-schakeling-bediening")).toContainText("J1: plug erin (door de bron)");
  const tip = await top();
  expect(tip.TIP).toBeGreaterThan(0.05);
  expect(tip.NORM / tip.TIP).toBeLessThan(0.05);
  expect(await staat((s) => s.stimuli.length)).toBe(bediend);
  expect(await staat((s) => s.stand["vb:jackproef:J1"]?.plug)).toBe(false);
  // Toon weg: weer wat je zelf koos (geen plug).
  await invoer.selectOption("");
  await expect(j1).not.toBeChecked();
  await expect(j1).toBeEnabled();

  // Een klik op een plugje van de dubbele jack: alleen die bus krijgt een plug.
  await schema.locator('[data-bedien="vb:jackproef:J2#TOP"]').click({ force: true });
  await expect(schema.locator('[data-bedien="vb:jackproef:J2#TOP"]')).toHaveAttribute("data-plug", "ja");
  await expect(schema.locator('[data-bedien="vb:jackproef:J2#BOT"]')).toHaveAttribute("data-plug", "nee");
  await expect(page.getByTestId("simulatie-bedien-J2 boven")).toBeChecked();
});

// Jumpers (Schakeling 1.64.0, 25-12): een jumper is een regel van de soort schakelaar, maar het
// element is in een geïmporteerd schema een stekker. Het schema toont hem toch als schakelaar; een
// jumper met drie pootjes heeft twee regels op één element en dus twee schakelaars onder elkaar.
test("jumper: te bedienen op het schema, met drie pootjes twee schakelaars", async ({ page }) => {
  test.setTimeout(240_000);
  const BOUW = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/bouw.js";
  const SYMBOLEN = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/symbolen.js";
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [BOUW, SYMBOLEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ BOUW, SYMBOLEN, REGISTER }) => {
      const m = window.__e2eModules;
      const { bouwSchakeling, net, aarde } = m[BOUW];
      const twee = m[SYMBOLEN].icSymbool("stekker", { links: [["1", "1"]], rechts: [["2", "2"]] });
      const drie = m[SYMBOLEN].icSymbool("stekker", { links: [["1", "1"], ["3", "3"]], rechts: [["2", "2"]] });
      const NEER = { rot: 90 };
      // IN staat op A. JP1 verbindt A met UIT; JP2 kiest voor MID tussen A (1-2) en C (2-3).
      const v = bouwSchakeling({
        id: "jumperproef", naam: "Jumper (test)", rubriek: "TEST", beschrijving: "",
        onderdelen: [
          ["IN", "aansluiting", "in", 3, 9],
          ["R0", "weerstand", "10k", 8, 14, NEER],
          ["JP1", twee, "", 18, 10],
          ["R1", "weerstand", "10k", 30, 14, NEER],
          ["UIT", "aansluiting", "uit", 38, 9, { rot: 180 }],
          ["JP2", drie, "", 18, 26],
          ["R2", "weerstand", "10k", 30, 30, NEER],
          ["R3", "weerstand", "10k", 8, 34, NEER],
        ],
        netten: [
          net("A", [8, 9], "IN.1", "R0.1", "JP1.1", "JP2.1"),
          net("UIT", [30, 9], "JP1.2", "R1.1", "UIT.1"),
          net("MID", [30, 25], "JP2.2", "R2.1"),
          net("C", [8, 29], "JP2.3", "R3.1"),
          aarde("R0.2", "R1.2", "R2.2", "R3.2"),
        ],
      });
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { BOUW, SYMBOLEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await leegScherm(page);
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const staat = (f) => page.evaluate(({ SCHERM, f }) => new Function("s", `return (${f})(s)`)(window.__e2eModules[SCHERM].useSchakelingRun.getState()), { SCHERM, f: f.toString() });
  // Drie regels, alle drie een schakelaar; de twee van JP2 wijzen naar hun element.
  await expect.poll(() => staat((s) => s.bedienbaar.map((b) => `${b.naam}:${b.soort}`).join(",")), { timeout: 15_000 }).toBe("JP1:schakelaar,JP2 1-2:schakelaar,JP2 2-3:schakelaar");
  const J = "vb:jumperproef:";
  expect(await staat((s) => s.bedienbaar.map((b) => `${b.id}>${b.element ?? ""}`))).toEqual([`${J}JP1>`, `${J}JP2#12>${J}JP2`, `${J}JP2#23>${J}JP2`]);
  await expect(page.getByTestId("simulatie-schakeling-bediening")).toContainText("JP1: open");
  await expect(page.getByTestId("simulatie-schakeling-bediening")).toContainText("JP2 1-2: open");

  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  // Drie tuimelschakelaars op het schema; die van JP2 staan op dezelfde x, onder elkaar.
  const knop = (id) => schema.locator(`[data-bedien="${id}"]`);
  await expect(schema.locator('[data-bedien] [data-weergave="toggle"]')).toHaveCount(3);
  const plek = async (id) => (await knop(id).getAttribute("transform")).match(/translate\(([-\d.]+) ([-\d.]+)\)/).slice(1).map(Number);
  const [x12, y12] = await plek(`${J}JP2#12`), [x23, y23] = await plek(`${J}JP2#23`);
  expect(x12).toBe(x23);
  expect(y23 - y12).toBeGreaterThan(15);

  const prikken = await schema.locator("[data-prik]").evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-prik")))]);
  const knoopVan = await staat((s) => s.knoopVan);
  const prikOp = (knoop) => prikken.find((p) => Object.entries(knoopVan).some(([pid, k]) => k === knoop && p.startsWith(pid)));
  for (const k of ["A", "UIT", "MID"]) await schema.locator(`[data-prik="${prikOp(k)}"]`).first().click({ force: true });
  await expect.poll(() => staat((s) => s.meters.map((m) => m.knoop).sort().join(","))).toBe("A,MID,UIT");
  const top = async () => {
    await page.waitForTimeout(1500);
    return staat((s) => Object.fromEntries(s.meters.map((m) => [m.knoop, Math.max(0, ...(s.uitkomst.vectoren[`v(${m.knoop.toLowerCase()})`] || []).slice(-100).map(Math.abs))])));
  };
  const invoer = page.getByTestId("simulatie-invoer-knoop");
  await invoer.selectOption(await invoer.locator("option").evaluateAll((os) => os.find((o) => /\bA\b/.test(o.textContent))?.value));
  await page.getByTestId("simulatie-invoer-vorm").selectOption("sinus");

  // Alles open: UIT en MID zijn stil.
  const open = await top();
  expect(open.A).toBeGreaterThan(0.05);
  expect(open.UIT / open.A).toBeLessThan(0.05);
  expect(open.MID / open.A).toBeLessThan(0.05);
  // Een klik op JP1 in het schema sluit hem: UIT volgt A. Dat is een bediening.
  await knop(`${J}JP1`).locator('[data-weergave="toggle"]').click({ force: true });
  await expect(knop(`${J}JP1`).locator('[data-weergave="toggle"]')).toHaveAttribute("data-waarde", "aan");
  await expect(page.getByTestId("simulatie-bedien-JP1")).toBeChecked();
  const dicht = await top();
  expect(dicht.UIT / dicht.A).toBeGreaterThan(0.9);
  expect(dicht.MID / dicht.A).toBeLessThan(0.05);
  expect(await staat((s) => s.stimuli.map((x) => `${x.naam} ${JSON.stringify(x.stand)}`))).toEqual(['JP1 {"dicht":true}']);
  // Brug 1-2 van JP2: alleen die schakelaar gaat om, en MID volgt A.
  await knop(`${J}JP2#12`).locator('[data-weergave="toggle"]').click({ force: true });
  await expect(knop(`${J}JP2#12`).locator('[data-weergave="toggle"]')).toHaveAttribute("data-waarde", "aan");
  await expect(knop(`${J}JP2#23`).locator('[data-weergave="toggle"]')).toHaveAttribute("data-waarde", "uit");
  expect((await top()).MID / dicht.A).toBeGreaterThan(0.9);

  // De keuzelijst Weergave werkt per brug: 2-3 als drukknop, 1-2 blijft een tuimelschakelaar.
  await page.getByTestId("simulatie-weergave-JP2 2-3").selectOption("button");
  await expect(knop(`${J}JP2#23`).locator('[data-weergave="button"]')).toHaveCount(1);
  await expect(knop(`${J}JP2#12`).locator('[data-weergave="toggle"]')).toHaveCount(1);
  expect(await staat((s) => s.fout || "")).toBe("");
});

// Draaiknop met drukas (encoder, Schakeling 1.66.0, 26-12): een klik is vier kwartstappen, die een
// voor een gaan (A sluit eerst, dan B), want in één sprong ziet de schakeling niets. Dat kan alleen
// live. De drukas is een drukknop die je vasthoudt. In het logboek is doordraaien één regel.
test("draaiknop (encoder): een klik gaat in kwartstappen, de drukas is een drukknop, alleen live", async ({ page }) => {
  test.setTimeout(240_000);
  const BOUW = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/bouw.js";
  const SYMBOLEN = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/symbolen.js";
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [BOUW, SYMBOLEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ BOUW, SYMBOLEN, REGISTER }) => {
      const m = window.__e2eModules;
      const { bouwSchakeling, net, aarde, voeding } = m[BOUW];
      const knop = m[SYMBOLEN].icSymbool("stekker", { links: [["A", "1"], ["C", "2"], ["B", "3"]], rechts: [["S1", "4"], ["S2", "5"]] });
      const NEER = { rot: 90 };
      // A, B en de drukas hangen elk met 10k aan +5V; C en S2 liggen aan aarde. Dicht = 0 V.
      const v = bouwSchakeling({
        id: "encoderproef", naam: "Draaiknop (test)", rubriek: "TEST", beschrijving: "",
        onderdelen: [
          ["R1", "weerstand", "10k", 8, 6, NEER],
          ["R2", "weerstand", "10k", 12, 6, NEER],
          ["R3", "weerstand", "10k", 34, 6, NEER],
          ["SW1", knop, "EC11E", 22, 16],
        ],
        netten: [
          voeding("+5V", "R1.1", "R2.1", "R3.1"),
          net("A", [8, 14], "R1.2", "SW1.A"),
          net("B", [12, 20], "R2.2", "SW1.B"),
          net("DRUK", [34, 14], "R3.2", "SW1.S1"),
          aarde("SW1.C", "SW1.S2"),
        ],
      });
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { BOUW, SYMBOLEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const schema = page.getByTestId("simulatie-schakeling-schema");
  const staat = (f) => page.evaluate(({ SCHERM, f }) => new Function("s", `return (${f})(s)`)(window.__e2eModules[SCHERM].useSchakelingRun.getState()), { SCHERM, f: f.toString() });
  await expect.poll(() => staat((s) => s.bedienbaar.map((b) => `${b.naam}:${b.soort}`).join(",")), { timeout: 15_000 }).toBe("SW1:encoder,SW1 druk:schakelaar");
  const E = "vb:encoderproef:SW1";
  const rij = page.getByTestId("simulatie-bedien-SW1");
  await expect(rij).toContainText("SW1: klik 0");

  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  // Op het schema: de draaiknop en eronder de drukas als drukknop (niet over elkaar).
  const knop = schema.locator(`[data-bedien="${E}"]`), druk = schema.locator(`[data-bedien="${E}#SW"]`);
  await expect(knop).toHaveAttribute("data-encoder", /.*/);
  await expect(druk.locator('[data-weergave="button"]')).toHaveCount(1);
  expect(await knop.getAttribute("transform")).not.toBe(await druk.getAttribute("transform"));

  // In rust zijn A, B en DRUK hoog. Wat de lijnen sinds een tijdstip deden: laagste waarde en de
  // tijd waarop ze voor het eerst onder 2,5 V kwamen.
  const sinds = (t0) => staat(new Function("s", `const t0=${t0}; const uit={}; for (const k of ["a","b","druk"]) { const v=s.uitkomst.vectoren["v("+k+")"]||[]; let laag=9, eerst=null; for (let i=0;i<v.length;i++) { if (s.uitkomst.tijd[i]<t0) continue; if (v[i]<laag) laag=v[i]; if (eerst==null && v[i]<2.5) eerst=s.uitkomst.tijd[i]; } uit[k]={laag, eerst, nu:v[v.length-1]}; } return uit;`));
  const nu = () => staat((s) => s.uitkomst.tijd[s.uitkomst.tijd.length - 1]);
  await page.waitForTimeout(500);
  const rust = await sinds(0);
  for (const k of ["a", "b", "druk"]) expect(rust[k].laag, `${k} is in rust hoog`).toBeGreaterThan(4.5);

  // Een klik verder in de zijbalk: vier kwartstappen. A gaat eerst laag, dan B; aan het eind zijn
  // beide weer hoog. In het logboek één regel met de eindstand.
  const t1 = await nu();
  await page.getByTestId("simulatie-bedien-SW1-verder").click();
  await expect(rij).toHaveAttribute("data-stap", "4");
  await expect(rij).toContainText("klik 1");
  await page.waitForTimeout(500);
  const klik = await sinds(t1);
  expect(klik.a.laag).toBeLessThan(0.5);
  expect(klik.b.laag).toBeLessThan(0.5);
  expect(klik.a.eerst).toBeLessThan(klik.b.eerst);
  expect(klik.a.nu).toBeGreaterThan(4.5);
  expect(klik.b.nu).toBeGreaterThan(4.5);
  expect(klik.druk.laag).toBeGreaterThan(4.5);
  expect(await staat((s) => s.stimuli.map((x) => `${x.naam} ${JSON.stringify(x.stand)}`))).toEqual(['SW1 {"stap":4}']);
  await expect(page.getByTestId("simulatie-schakeling-stimuli")).toContainText("SW1 op stap 4");

  // Terug met het pijltje op het schema: nu gaat B eerst laag.
  const t2 = await nu();
  await knop.locator('[data-encoder-pijl="terug"]').click({ force: true });
  await expect(knop).toHaveAttribute("data-stap", "0");
  await page.waitForTimeout(500);
  const terug = await sinds(t2);
  expect(terug.b.eerst).toBeLessThan(terug.a.eerst);
  expect(await staat((s) => s.stimuli.length)).toBe(2);
  // Het wieltje op de knop: een tik omhoog is een klik verder.
  await knop.locator("circle").first().hover({ force: true });
  await page.mouse.wheel(0, -100);
  await expect(knop).toHaveAttribute("data-stap", "4");

  // De drukas: ingedrukt is DRUK laag, losgelaten weer hoog.
  const t3 = await nu();
  await druk.locator('[data-weergave="button"]').dispatchEvent("pointerdown", { pointerId: 1 });
  await expect.poll(() => staat((s) => s.uitkomst.vectoren["v(druk)"].at(-1)), { timeout: 5_000 }).toBeLessThan(0.5);
  await druk.locator('[data-weergave="button"]').dispatchEvent("pointerup", { pointerId: 1 });
  await expect.poll(() => staat((s) => s.uitkomst.vectoren["v(druk)"].at(-1)), { timeout: 5_000 }).toBeGreaterThan(4.5);
  expect((await sinds(t3)).a.laag).toBeGreaterThan(4.5);

  // Met ngspice is elke bediening één sprong: draaien kan dan niet, de knop staat uit.
  await page.getByTestId("simulatie-schakeling-motor").selectOption("nauwkeurig");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-bedien-SW1-verder")).toBeDisabled({ timeout: 60_000 });
  await expect(rij).toHaveAttribute("title", /alleen met Rekenen op Live/);
  expect(await staat((s) => s.fout || "")).toBe("");
});

// Een schema dat je opent staat meteen klaar (vraag Mark 26-12): de toon op IN, een meter op IN en
// UIT, en het luisteren op UIT. Wat je weghaalt, blijft weg. Een schema zonder IN krijgt geen toon.
test("openen: de toon staat op IN en het luisteren op UIT; wat je weghaalt blijft weg", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  // Elk voorbeeld in een verse pagina: zo opent het scherm het schema zoals een gebruiker dat doet.
  const open = async (id) => {
    await openStudio(page);
    for (const pad of [VOORBEELDEN, REGISTER, SCHERM]) await laadModule(page, pad);
    await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
    await page.evaluate(
      ({ VOORBEELDEN, REGISTER, id }) => {
        const m = window.__e2eModules;
        const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === id);
        m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: Object.fromEntries([v.diagram, ...(v.binnen || [])].map((d) => [d.id, d])), actiefDiagramId: v.diagram.id });
      },
      { VOORBEELDEN, REGISTER, id }
    );
    await naar(page, "Simulatie");
    await page.getByTestId("simulatie-subject-schakeling").click();
  };
  const staat = (f) => page.evaluate(({ SCHERM, f }) => new Function("s", `return (${f})(s)`)(window.__e2eModules[SCHERM].useSchakelingRun.getState()), { SCHERM, f: f.toString() });
  await open("rc-filter");
  const schema = page.getByTestId("simulatie-schakeling-schema");
  // Zonder één klik: twee meters, de toon op IN, luisteren op UIT.
  await expect.poll(() => staat((s) => s.meters.map((m) => m.plek).join(","))).toBe("vb:rc-filter:UIT.1,vb:rc-filter:IN.1");
  await expect(schema.locator("[data-meter]")).toHaveCount(2);
  const klaar = await staat((s) => ({ toon: s.invoer?.knoop, luister: s.luister, uit: s.meters[0].knoop, inn: s.meters[1].knoop }));
  expect(klaar.toon).toBe(klaar.inn);
  expect(klaar.luister).toBe(klaar.uit);
  await expect(page.getByTestId("simulatie-invoer-knoop")).toHaveValue(klaar.inn);
  // Simuleer: de uitgang beweegt meteen.
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const zwaai = await staat((s) => { const v = (s.uitkomst.vectoren[`v(${s.luister.toLowerCase()})`] || []).slice(-2000); return Math.max(...v) - Math.min(...v); });
  expect(zwaai, "de uitgang beweegt").toBeGreaterThan(0.05);
  // De toon weghalen en opnieuw simuleren: hij komt niet terug.
  await page.getByTestId("simulatie-invoer-knoop").selectOption("");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  expect(await staat((s) => s.invoer)).toBeNull();
  expect(await staat((s) => s.meters.length)).toBe(2);

  // De bron blijft staan: een sinus van 437 Hz op 0,5 V. Toon weg en weer op IN: dezelfde bron.
  await open("tube-screamer");
  await expect.poll(() => staat((s) => s.invoer?.knoop || "")).not.toBe("");
  const plekIn = await staat((s) => s.invoer.knoop);
  await page.getByTestId("simulatie-invoer-vorm").selectOption("sinus");
  await page.getByTestId("simulatie-invoer-f").fill("2.64");
  await page.getByTestId("simulatie-invoer-top").fill("-0.3");
  const bron = await staat((s) => ({ vorm: s.invoer.vorm, f: s.invoer.f, top: s.invoer.top }));
  expect(bron).toEqual({ vorm: "sinus", f: 437, top: 0.5 });
  await page.getByTestId("simulatie-invoer-knoop").selectOption("");
  expect(await staat((s) => s.invoer)).toBeNull();
  await page.getByTestId("simulatie-invoer-knoop").selectOption(plekIn);
  expect(await staat((s) => ({ vorm: s.invoer.vorm, f: s.invoer.f, top: s.invoer.top }))).toEqual(bron);
  // Naar de binnenkant van een blok (geen IN: geen toon) en terug naar het blokschema: de toon staat
  // weer op IN, met dezelfde bron.
  const kiezer = page.getByTestId("simulatie-schakeling-diagram");
  const blokschema = await kiezer.inputValue();
  await kiezer.selectOption(await kiezer.locator("option").last().getAttribute("value"));
  await expect.poll(() => staat((s) => Object.keys(s.knoopVan).length)).toBeGreaterThan(0);
  expect(await staat((s) => s.invoer)).toBeNull();
  await kiezer.selectOption(blokschema);
  await expect.poll(() => staat((s) => s.invoer?.knoop || "")).toBe(plekIn);
  expect(await staat((s) => ({ vorm: s.invoer.vorm, f: s.invoer.f, top: s.invoer.top }))).toEqual(bron);

  // Een schema met alleen een uitgang (de basdrum): een meter op UIT, geen toon.
  await open("cr78-basdrum");
  await expect.poll(() => staat((s) => s.meters.map((m) => m.plek).join(",")), { timeout: 15_000 }).toBe("vb:cr78-basdrum:UIT.1");
  expect(await staat((s) => s.invoer)).toBeNull();
});

test("laadpuls van een 74HC165: het paneel meldt dat C3 anders rekent dan op het schema (1.70.0)", async ({ page }) => {
  test.setTimeout(120_000);
  const BOUW = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/bouw.js";
  const SYMBOLEN = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/symbolen.js";
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [BOUW, SYMBOLEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ BOUW, SYMBOLEN, REGISTER }) => {
      const m = window.__e2eModules;
      const { bouwSchakeling, net, aarde, voeding } = m[BOUW];
      const ic = m[SYMBOLEN].icSymbool("ic", {
        links: [["PL", "1"], ["CP", "2"], ["CE", "15"], ["DS", "10"], ["D0", "11"], ["D1", "12"], ["D2", "13"], ["D3", "14"], ["D4", "3"], ["D5", "4"], ["D6", "5"], ["D7", "6"]],
        rechts: [["Q7", "9"], ["Q7N", "7"], ["VCC", "16"], ["GND", "8"]],
      });
      const v = bouwSchakeling({
        id: "laadproef", naam: "Laadpuls (test)", rubriek: "TEST", beschrijving: "",
        onderdelen: [
          ["CS", "aansluiting", "in", 3, 9],
          ["C3", "condensator", "220p", 12, 9],
          ["R9", "weerstand", "10k", 20, 4, { rot: 90 }],
          ["U1", ic, "74HC165", 34, 20],
          ["R2", "weerstand", "10k", 50, 20, { rot: 90 }],
        ],
        netten: [
          net("CS", [8, 9], "CS.1", "C3.1"),
          net("PL", [20, 9], "C3.2", "R9.2", "U1.1"),
          net("Q", [50, 14], "U1.9", "R2.1"),
          voeding("+3V3", "R9.1", "U1.16", "U1.6"),
          aarde("U1.8", "U1.15", "U1.10", "U1.2", "U1.11", "U1.12", "U1.13", "U1.14", "U1.3", "U1.4", "U1.5", "R2.2"),
        ],
      });
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { BOUW, SYMBOLEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await leegScherm(page);
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  const blok = page.getByTestId("simulatie-schakeling-aangepast");
  await expect(blok).toContainText("Rekent anders dan op het schema");
  await expect(blok).toContainText("C3: rekent met 6n in plaats van 220p: de laadpuls van U1 (2.2 us)");
  // Het schema zelf blijft 220p.
  const waarde = await page.evaluate((pad) => window.__e2eModules[pad].getProfieltype("schakeling05").useStore.getState().elements["vb:laadproef:C3"].data.waarde, REGISTER);
  expect(waarde).toBe("220p");
});

// Softwareonderdeel (Schakeling 1.71.0, 26-12): een WASM-module van MusicBrain als onderdeel in een
// schakeling. Hier de envelop (tp_mmb_ahdsr): gate in, stuurspanning uit. Het bestand kies je zelf;
// de knoppen van de module staan in de zijbalk en gaan direct naar de module, in de pagina en (met
// geluid) in de AudioWorklet. De echte modules staan niet in deze repo: wijs ze aan met MMB_WASM_DIR.
test("softwareonderdeel: de envelop van MusicBrain rekent in een schakeling, met zijn knoppen, ook in de worklet", async ({ page }) => {
  const AHDSR = process.env.MMB_WASM_DIR ? `${process.env.MMB_WASM_DIR}/tp_mmb_ahdsr.wasm` : "";
  test.skip(!AHDSR || !fs.existsSync(AHDSR), "MMB_WASM_DIR wijst niet naar de modules van MusicBrain");
  test.setTimeout(240_000);
  const BOUW = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/bouw.js";
  const SYMBOLEN = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/symbolen.js";
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [BOUW, SYMBOLEN, REGISTER, SCHERM]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ BOUW, SYMBOLEN, REGISTER }) => {
      const m = window.__e2eModules;
      const { bouwSchakeling, net, aarde, voeding } = m[BOUW];
      const chip = m[SYMBOLEN].icSymbool("ic", { links: [["GATE", "1"]], rechts: [["CV", "2"]], boven: [["VDD", "3"]], onder: [["VSS", "4"]] });
      const v = bouwSchakeling({
        id: "softwareproef", naam: "Softwareonderdeel (test)", rubriek: "TEST", beschrijving: "",
        onderdelen: [
          ["GATE", "aansluiting", "in", 3, 9],
          ["U1", chip, "Envelop", 20, 10],
          ["R1", "weerstand", "100k", 34, 14, { rot: 90 }],
          ["UIT", "aansluiting", "uit", 42, 9, { rot: 180 }],
        ],
        netten: [
          net("GATE", [10, 9], "GATE.1", "U1.GATE"),
          net("ENV", [34, 9], "U1.CV", "R1.1", "UIT.1"),
          voeding("+5V", "U1.VDD"),
          aarde("U1.VSS", "R1.2"),
        ],
        definities: { U1: { naam: "Envelop (software)", sim: {} } },
      });
      // De definitie wijst naar de module; de uitgang is 5 V per eenheid; twee knoppen hebben een instelling.
      const def = Object.values(v.elements).find((e) => e.elementType === "onderdeeldefinitie");
      delete def.data.sim;
      Object.assign(def.data, { software: "build/wasm/tp_mmb_ahdsr.wasm", softwareVersie: "proef", softwareInstelling: "cv: poort=cv_out schaal=5\nknop attack: bereik=1..2000 eenheid=ms\nknop loop: schakelaar" });
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
    },
    { BOUW, SYMBOLEN, REGISTER }
  );
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const staat = (f) => page.evaluate(({ SCHERM, f }) => new Function("s", `return (${f})(s)`)(window.__e2eModules[SCHERM].useSchakelingRun.getState()), { SCHERM, f: f.toString() });
  const uit = () => staat((s) => (s.uitkomst?.vectoren["v(env)"] || []).at(-1) ?? null);
  const blok = page.getByTestId("simulatie-software");
  // Het schema vraagt een artefact; zonder bestand staat het onderdeel stil, en dat staat er.
  await expect(blok).toContainText("tp_mmb_ahdsr.wasm (proef)", { timeout: 15_000 });
  await expect(page.getByTestId("simulatie-software-bestand-0")).toContainText("geen bestand gekozen");
  await expect(blok).toContainText("niet geladen");
  // Het bestand kiezen: de knoppen van de module verschijnen, met bereik en eenheid uit de definitie.
  await page.getByTestId("simulatie-software-kies-0").setInputFiles(AHDSR);
  await expect(page.getByTestId("simulatie-software-bestand-0")).toContainText("tp_mmb_ahdsr.wasm,");
  const attack = page.getByTestId("simulatie-software-knop-U1-attack");
  await expect(attack).toHaveAttribute("type", "range");
  await expect(attack).toHaveAttribute("data-waarde", "10");
  await expect(blok).toContainText("10 ms");
  await expect(page.getByTestId("simulatie-software-knop-U1-loop")).toHaveAttribute("type", "checkbox");
  await expect(page.getByTestId("simulatie-software-knop-U1-decay")).toHaveAttribute("type", "number"); // zonder bereik: een getal
  expect(await staat((s) => s.software.meldingen)).toEqual([]);

  // Live, in de pagina: gate open, de envelop komt op naar het houdniveau (0,7 × 5 V); gate dicht, hij zakt.
  await page.getByTestId("simulatie-schakeling-motor").selectOption("live");
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("live op 48 kHz", { timeout: 60_000 });
  await page.waitForTimeout(400);
  expect(await uit()).toBeLessThan(0.1);
  await page.keyboard.down("a");
  await expect.poll(uit, { timeout: 10_000 }).toBeGreaterThan(3);
  await page.keyboard.up("a");
  await expect.poll(uit, { timeout: 10_000 }).toBeLessThan(0.3);
  // De knop attack op zijn hoogste stand (2000 ms): na een halve seconde is de envelop nog lang niet boven.
  await attack.fill("1");
  await expect(attack).toHaveAttribute("data-waarde", "2000");
  expect(await staat((s) => s.softwareStand)).toEqual({ "vb:softwareproef:U1#attack": 2000 });
  await page.keyboard.down("a");
  await page.waitForTimeout(600);
  const traag = await uit();
  expect(traag).toBeGreaterThan(0.2);
  expect(traag).toBeLessThan(3);
  await page.keyboard.up("a");

  // Met geluid rekent de module in de AudioWorklet: ze begint daar met de knop zoals hij stond (traag),
  // en de knop verdraaien werkt daar ook (snel).
  await page.getByTestId("simulatie-geluid-aan").check();
  await page.getByTestId("simulatie-schakeling-start").click();
  await expect(page.getByTestId("simulatie-schakeling-status")).toContainText("met geluid", { timeout: 60_000 });
  await expect(attack).toHaveAttribute("data-waarde", "2000");
  await expect.poll(async () => (await uit()) ?? 9, { timeout: 10_000 }).toBeLessThan(0.3);
  await page.keyboard.down("a");
  await page.waitForTimeout(600);
  const traagWorklet = await uit();
  expect(traagWorklet).toBeGreaterThan(0.2);
  expect(traagWorklet).toBeLessThan(3);
  await page.keyboard.up("a");
  await expect.poll(uit, { timeout: 15_000 }).toBeLessThan(0.3);
  await attack.fill("0");
  await expect(attack).toHaveAttribute("data-waarde", "1");
  await page.keyboard.down("a");
  await expect.poll(uit, { timeout: 10_000 }).toBeGreaterThan(3);
  await page.keyboard.up("a");
  expect(await staat((s) => s.fout || "")).toBe("");
  expect(await staat((s) => s.software.meldingen)).toEqual([]);

  // Met ngspice rekent het onderdeel niet: dat staat erbij.
  await page.getByTestId("simulatie-schakeling-motor").selectOption("nauwkeurig");
  await expect(blok).toContainText("rekent alleen met Rekenen op Live");
});
