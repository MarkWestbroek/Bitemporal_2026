// Studio — het profiel Paneel (17-12; plan "Profiel Paneel"): een paneel als model, met een front per
// diagram en een realisatie die het aan een schema koppelt, en daar in de simulatie op spelen.
import { test, expect } from "@playwright/test";
import { openStudio, laadModule } from "./helpers/studio.js";

test.use({ viewport: { width: 1500, height: 950 } });

const BASIS = "/viz/react/src/";
const VOORBEELDEN = `${BASIS}diagramprofielen/schakeling/voorbeelden/schakelingen.js`;
const REGISTER = `${BASIS}studio/profieltypeRegistry.js`;
const SCHERM = `${BASIS}studio/activities/simulatieSchakeling.jsx`;
const OMZETTEN = `${BASIS}diagramprofielen/paneel/omzetten.js`;
const PANELEN = `${BASIS}studio/simulatie-weergaven/panelen.js`;
const naar = (page, activiteit) => page.locator(`.studio-activitybar [title^='${activiteit}']`).first().click();

/** Zet een voorbeeldschema in de store, met een paneel als model ernaast. `paneel` null: dat van de stem; false: geen. */
async function laad(page, voorbeeld, paneel) {
  await page.addInitScript(() => localStorage.setItem("studio05-hints-gezien", JSON.stringify({ gezien: {}, uit: true })));
  await openStudio(page);
  for (const pad of [VOORBEELDEN, REGISTER, SCHERM, OMZETTEN, PANELEN]) await laadModule(page, pad);
  await page.waitForFunction((pad) => ["schakeling05", "paneel05"].every((p) => !!window.__e2eModules[pad].getProfieltype(p)), REGISTER, { timeout: 30_000 });
  await page.evaluate(
    ({ VOORBEELDEN, REGISTER, OMZETTEN, PANELEN, voorbeeld, paneel }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === voorbeeld);
      m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: v.diagram }, actiefDiagramId: v.diagram.id });
      const koppel = (aan, poort) => (aan ? { profielId: "schakeling05", elementId: `vb:${voorbeeld}:${aan}${poort ? ".1" : ""}` } : null);
      if (paneel === false) return; // alleen het schema
      const model = m[OMZETTEN].modelUitPaneel(paneel || { ...m[PANELEN].STEM, naam: "Mijn stem" }, { koppel });
      m[REGISTER].getProfieltype("paneel05").useStore.getState().laadModel({ diagramTypeId: "paneel", ...model, actiefDiagramId: Object.keys(model.diagrams)[0] });
    },
    { VOORBEELDEN, REGISTER, OMZETTEN, PANELEN, voorbeeld, paneel }
  );
}
const onderdeel = (page, naam) => page.evaluate(({ SCHERM, naam }) => window.__e2eModules[SCHERM].useSchakelingRun.getState().bedienbaar.find((b) => b.naam === naam), { SCHERM, naam });

test("de stem speelt op het paneel uit het model, en een wijziging in het model is meteen te zien", async ({ page }) => {
  test.setTimeout(120_000);
  await laad(page, "stem", null);
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const paneel = page.getByTestId("simulatie-paneel");
  await expect(paneel).toHaveAttribute("data-front", "paneel_stem_front_spelen");
  await expect(paneel).toHaveAttribute("aria-label", "Paneel Mijn stem, Spelen");
  await expect(paneel.locator("[data-control]")).toHaveCount(8);
  // De getekende knoppen zijn weg, de namen staan er nog; de waarden komen uit de realisatie.
  await expect(paneel.locator(".paneel-figuur").first()).toBeHidden();
  await expect(paneel.getByText("Cutoff", { exact: true })).toBeVisible();
  await expect(paneel.locator('[data-control="afsnijfrequentie"] [data-waarde-tekst]')).toHaveText("1,09 kHz");
  // Draaien op het paneel draait aan het schema; cutoff is omgekeerd.
  const b = await paneel.locator('[data-control="afsnijfrequentie"] [data-weergave="knob"]').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 40, { steps: 5 });
  await page.mouse.up();
  expect((await onderdeel(page, "P7")).pos).toBeLessThan(0.4);
  // De patches zijn dezelfde: de sleutels in het model zijn die van het vaste paneel.
  await page.getByTestId("simulatie-patch").selectOption({ label: "Orgel" });
  await expect(paneel.locator('[data-control="sustain"]')).toHaveAttribute("data-stand", "100%");
  expect((await onderdeel(page, "P3")).pos).toBeCloseTo(0, 5);

  // Hernoemen en verplaatsen in het model: het bespeelbare front volgt. De sleutel blijft, dus de patch ook.
  const plek = async () => (await paneel.locator('[data-control="attack"]').getAttribute("transform")).match(/[\d.]+/g).map(Number)[0];
  const x0 = await plek();
  await page.evaluate((REGISTER) => {
    const store = window.__e2eModules[REGISTER].getProfieltype("paneel05").useStore;
    const s = store.getState(), id = "paneel_stem_attack", d = s.diagrams.paneel_stem_front_spelen;
    s.patchElementen({ zet: { [id]: { ...s.elements[id], naam: "Aanzet" } }, wis: [] });
    store.setState({ diagrams: { ...store.getState().diagrams, [d.id]: { ...d, nodes: d.nodes.map((n) => (n.elementId === id ? { ...n, position: { x: n.position.x - 8, y: n.position.y } } : n)) } } });
  }, REGISTER);
  await expect(paneel.getByText("Aanzet", { exact: true })).toBeVisible();
  expect(x0 - (await plek())).toBeCloseTo(8, 1);
  await expect(page.getByTestId("simulatie-patches")).toHaveAttribute("data-gewijzigd", "nee");
});

test("de fuzz met een eigen paneel: een knop en een schuif spelen, wat niet gekoppeld is staat bleek", async ({ page }) => {
  test.setTimeout(120_000);
  await laad(page, "fuzz", {
    id: "fuzz", naam: "Fuzz",
    controls: { fuzz: { naam: "Fuzz", soort: "knob", aan: "P1" }, volume: { naam: "Volume", soort: "slider", aan: "P2" }, kleur: { naam: "Kleur", soort: "knob", aan: "" } },
    poorten: { in: { naam: "IN", richting: "in", signaal: "audio", aan: "IN" }, uit: { naam: "UIT", richting: "uit", signaal: "audio", aan: "UIT" } },
    fronts: [{ id: "voor", naam: "Voorkant", breedte: 80, hoogte: 50, vakken: [], controls: { fuzz: { x: 15, y: 15, maat: "large" }, volume: { x: 40, y: 16 }, kleur: { x: 62, y: 15 } }, poorten: { in: { x: 15, y: 37 }, uit: { x: 62, y: 37 } } }],
  });
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  const paneel = page.getByTestId("simulatie-paneel");
  await expect(paneel).toHaveAttribute("aria-label", "Paneel Fuzz, Voorkant");
  // De uitgang en de ingang krijgen vanzelf een meter (en IN de toon); zonder gemeten waarden staan er procenten.
  await expect.poll(() => page.evaluate((s) => window.__e2eModules[s].useSchakelingRun.getState().meters.map((m) => m.plek), SCHERM)).toEqual(["vb:fuzz:UIT.1", "vb:fuzz:IN.1"]);
  await expect(paneel.locator('[data-control="volume"] [data-waarde-tekst]')).toHaveText("50%");
  const b = await paneel.locator('[data-control="volume"] [data-weergave="slider"]').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 30, { steps: 4 });
  await page.mouse.up();
  expect((await onderdeel(page, "P2")).pos).toBeCloseTo(0.8, 1);
  await expect(paneel.locator('[data-control="kleur"]')).toHaveAttribute("data-los", "ja");
  await expect(paneel.locator('[data-control="fuzz"]')).not.toHaveAttribute("data-los", "ja");
});

test("paneel maken uit een schema: de fuzz krijgt een knop per potmeter, al gekoppeld, en de knop verdwijnt", async ({ page }) => {
  test.setTimeout(120_000);
  await laad(page, "fuzz", false);
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await expect(page.getByTestId("simulatie-paneel")).toHaveCount(0);
  await page.getByTestId("simulatie-paneel-maken").click();
  const paneel = page.getByTestId("simulatie-paneel");
  await expect(paneel).toBeVisible();
  await expect(page.getByTestId("simulatie-paneel-maken")).toHaveCount(0);
  // Het model staat in de taal Paneel: een module, een front en een realisatie met een regel per onderdeel.
  const model = await page.evaluate((r) => {
    const { elements, diagrams } = window.__e2eModules[r].getProfieltype("paneel05").useStore.getState();
    const soorten = Object.values(elements).map((e) => e.elementType);
    const real = Object.values(elements).find((e) => e.elementType === "realisatie");
    return { modules: soorten.filter((t) => t === "module").length, knoppen: soorten.filter((t) => t === "draaiknop").length, poorten: soorten.filter((t) => t === "poort").length, regels: real.compartimenten[0].velden.map((v) => v.data.onderdeel?.elementId), diagrammen: Object.values(diagrams).map((d) => d.naam) };
  }, REGISTER);
  expect(model.modules).toBe(1);
  expect(model.knoppen).toBeGreaterThanOrEqual(2);
  expect(model.poorten).toBeGreaterThanOrEqual(2);
  expect(model.regels).toContain("vb:fuzz:P1");
  expect(model.regels.every(Boolean)).toBe(true);
  expect(model.diagrammen).toEqual(["Front", "Koppeling"]);
  // Elke knop is gekoppeld en speelt: draaien aan de eerste zet P1.
  await expect(paneel.locator("[data-control]")).toHaveCount(model.knoppen);
  await expect(paneel.locator('[data-control][data-los="ja"]')).toHaveCount(0);
  const voor = (await onderdeel(page, "P1")).pos;
  const b = await paneel.locator('[data-control="p1"]').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 30, { steps: 4 });
  await page.mouse.up();
  expect((await onderdeel(page, "P1")).pos).not.toBeCloseTo(voor, 2);
});

test("los venster: het paneel zweeft boven het schema, laat zich verslepen en speelt; namen komen uit het schema", async ({ page }) => {
  test.setTimeout(120_000);
  await laad(page, "fuzz", false);
  await naar(page, "Simulatie");
  await page.getByTestId("simulatie-subject-schakeling").click();
  await page.getByTestId("simulatie-paneel-maken").click();
  await expect(page.getByTestId("simulatie-paneel")).toBeVisible();
  await expect(page.getByTestId("zweef-paneel")).toHaveCount(0);

  await page.getByTestId("simulatie-beeld-los").click();
  const venster = page.getByTestId("zweef-paneel");
  await expect(venster).toBeVisible();
  await expect(venster.getByTestId("simulatie-paneel")).toBeVisible();
  // Verslepen aan de kop.
  const voor = await venster.boundingBox();
  const kop = await page.getByTestId("zweef-paneel-kop").boundingBox();
  await page.mouse.move(kop.x + 40, kop.y + 8);
  await page.mouse.down();
  await page.mouse.move(kop.x + 40 - 150, kop.y + 8 - 120, { steps: 5 });
  await page.mouse.up();
  const na = await venster.boundingBox();
  expect(Math.round(na.x - voor.x)).toBe(-150);
  expect(Math.round(na.y - voor.y)).toBe(-120);
  // Groter maken aan de hoek.
  const hoek = await page.getByTestId("zweef-paneel-hoek").boundingBox();
  await page.mouse.move(hoek.x + 8, hoek.y + 8);
  await page.mouse.down();
  await page.mouse.move(hoek.x + 8 + 60, hoek.y + 8 + 40, { steps: 4 });
  await page.mouse.up();
  const groter = await venster.boundingBox();
  expect(Math.round(groter.width - na.width)).toBe(60);
  expect(Math.round(groter.height - na.height)).toBe(40);
  // Het paneel speelt in het venster.
  const start = (await onderdeel(page, "P1")).pos;
  const b = await venster.locator('[data-control="p1"]').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 30, { steps: 4 });
  await page.mouse.up();
  expect((await onderdeel(page, "P1")).pos).not.toBeCloseTo(start, 2);

  // Het onderdeel krijgt in het schema een functie: de knop kan die naam overnemen.
  await expect(page.getByTestId("simulatie-paneel-namen")).toHaveCount(0);
  await page.evaluate((r) => {
    const st = window.__e2eModules[r].getProfieltype("schakeling05").useStore.getState();
    const p1 = st.elements["vb:fuzz:P1"];
    st.patchElementen({ zet: { [p1.id]: { ...p1, data: { ...p1.data, functie: "fuzz" } } }, wis: [] });
  }, REGISTER);
  await page.getByTestId("simulatie-paneel-namen").click();
  await expect(venster.locator('[data-control="p1"]')).toContainText("fuzz");
  await expect(page.getByTestId("simulatie-paneel-namen")).toHaveCount(0);

  // Vastzetten zet het paneel terug onder het schema; de plek van het venster is onthouden.
  await page.getByTestId("zweef-paneel-vast").click();
  await expect(page.getByTestId("zweef-paneel")).toHaveCount(0);
  await expect(page.getByTestId("simulatie-paneel")).toBeVisible();
  await page.getByTestId("simulatie-beeld-los").click();
  const terug = await page.getByTestId("zweef-paneel").boundingBox();
  expect(Math.round(terug.x)).toBe(Math.round(groter.x));
  expect(Math.round(terug.width)).toBe(Math.round(groter.width));
});

test("tekenen: een knop op de plaat hoort bij de module, en de inspector zegt wat er nog ontbreekt", async ({ page }) => {
  test.setTimeout(120_000);
  await laad(page, "stem", null);
  await naar(page, "Modelleren");
  await page.getByText("Spelen", { exact: true }).first().dblclick();
  const plaat = page.locator('.react-flow__node[data-id="paneel_stem_module"]');
  await expect(plaat).toBeVisible();
  await expect(page.locator('.react-flow__node[data-id="paneel_stem_attack"]')).toContainText("Attack");
  // Kies Knop in de balk Maken en klik op een vrije plek op de plaat, buiten de vakken.
  await page.locator(".dc-taakbalk").getByRole("button", { name: "KNOP" }).click();
  const r = await plaat.boundingBox();
  await page.mouse.click(r.x + r.width * 0.5, r.y + r.height * 0.95);
  const nieuw = () => page.evaluate((REGISTER) => {
    const { elements } = window.__e2eModules[REGISTER].getProfieltype("paneel05").useStore.getState();
    const k = Object.values(elements).find((e) => e.elementType === "draaiknop" && e.id.startsWith("pan_"));
    const ouder = Object.values(elements).find((e) => e.elementType === "bevat" && e.target === k?.id);
    return k ? { id: k.id, ouder: ouder?.source || null } : null;
  }, REGISTER);
  await expect.poll(nieuw).toMatchObject({ ouder: "paneel_stem_module" });
  await expect(page.getByText('In de realisatie "Schema" hangt hier nog niets aan.')).toBeVisible();
});
