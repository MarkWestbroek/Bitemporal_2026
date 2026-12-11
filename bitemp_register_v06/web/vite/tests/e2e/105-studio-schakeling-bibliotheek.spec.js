// Studio — profiel Schakeling 1.8.0/1.9.0 (10-12): de bibliotheek van onderdeeldefinities. Een symbool
// uit een KiCad-bibliotheek komt via het menu Schakeling als definitie in het model (zoekbare
// keuze); een geplaatste chip die naar die definitie verwijst krijgt met "Bijwerken uit de
// bibliotheek" (rechtsklikmenu) de pootjes en het symbool ervan, in één stap.
// De bibliotheek hieronder is zelf geschreven in het formaat van KiCad (niet uit KiCad overgenomen).
import { test, expect } from "@playwright/test";
import { openStudio, laadModule, sleepNaar } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const REGISTER = "/viz/react/src/studio/profieltypeRegistry.js";
const MENUBUS = "/viz/react/src/studio/menuBus.js";
const PLAATS = "/viz/react/src/diagramprofielen/schakeling/plaats.js";
const MODELLEREN = "/viz/react/src/studio/activities/modellerenActivity.jsx";

const pin = (soort, x, y, hoek, naam, nummer) => `(pin ${soort} line (at ${x} ${y} ${hoek}) (length 2.54) (name "${naam}" (effects (font (size 1.27 1.27)))) (number "${nummer}" (effects (font (size 1.27 1.27)))))`;
const symbool = (naam, pennen) => `(symbol "${naam}" (property "Reference" "U" (at 0 0 0)) (property "Value" "${naam}" (at 0 0 0)) (property "Description" "Proeftimer" (at 0 0 0))
    (symbol "${naam}_0_1" (rectangle (start -5.08 5.08) (end 5.08 -5.08) (stroke (width 0.254) (type default)) (fill (type background))))
    (symbol "${naam}_1_1" ${pennen}))`;
const BIBLIOTHEEK = `(kicad_symbol_lib (version 20251024) (generator "proef")
  ${symbool("TIMER6", [pin("power_in", 0, -7.62, 90, "GND", "1"), pin("input", -7.62, 2.54, 0, "TRIG", "2"), pin("output", 7.62, 0, 180, "OUT", "3"), pin("input", -7.62, 0, 0, "RST", "4"), pin("input", -7.62, -2.54, 0, "THR", "5"), pin("power_in", 0, 7.62, 270, "VCC", "6")].join(" "))}
  ${symbool("ANDER", [pin("input", -7.62, 0, 0, "A", "1"), pin("output", 7.62, 0, 180, "Y", "2")].join(" "))}
)`;

test("onderdelen uit KiCad importeren en een chip bijwerken uit de bibliotheek", async ({ page }) => {
  const winkel = (body) => page.evaluate(({ pad, body }) => new Function("store", body)(window.__e2eModules[pad].getProfieltype("schakeling05").useStore), { pad: REGISTER, body });
  await openStudio(page);
  for (const pad of [REGISTER, MENUBUS, PLAATS]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });

  // Een chip U1 zoals de taakbalk hem neerzet: het standaard-IC met acht pootjes.
  await page.evaluate(({ REGISTER, MENUBUS, PLAATS }) => {
    const m = window.__e2eModules;
    const g = m[PLAATS].onderdeelMetDelen({ id: "U1", elementType: "ic", compartimenten: [], data: {} }, { x: 200, y: 160 }, {});
    const elements = { U1: g.element, ...Object.fromEntries(g.pootjes.map((p) => [p.element.id, p.element])) };
    const nodes = [{ elementId: "U1", position: g.positie, size: g.maat }, ...g.pootjes.map((p) => ({ elementId: p.element.id, position: p.positie, size: p.maat }))];
    const s = m[REGISTER].getProfieltype("schakeling05").useStore.getState();
    s.laadModel({ diagramTypeId: "schakeling", elements, diagrams: { d_b: { id: "d_b", naam: "Bibliotheek", diagramType: "schakeling", nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1.5 } } }, actiefDiagramId: "d_b" });
    m[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: "d_b" });
  }, { REGISTER, MENUBUS, PLAATS });
  await expect(page.locator('.react-flow__node[data-id="U1"]')).toBeVisible({ timeout: 20_000 });
  const pootjes = () => winkel(`return Object.values(store.getState().elements).filter((e) => e.elementType === "pootje" && e.data.randVan === "U1").map((e) => e.naam).sort().join(" ");`);
  expect(await pootjes()).toBe("1 2 3 4 5 6 7 8");

  // Menu Schakeling → Importeer onderdelen uit KiCad: bestand kiezen, zoeken, toevoegen.
  const kiezer = page.waitForEvent("filechooser");
  await page.locator(".studio-menubar").getByText("Schakeling", { exact: true }).click();
  await page.getByText("Importeer onderdelen uit KiCad (.kicad_sym, .kicad_sch)…", { exact: true }).click();
  await (await kiezer).setFiles({ name: "Proef.kicad_sym", mimeType: "text/plain", buffer: Buffer.from(BIBLIOTHEEK, "utf8") });
  const dialoog = page.locator(".studio-dialoog");
  await expect(dialoog).toContainText("2 onderdelen gelezen");
  await dialoog.locator('input[type="search"]').fill("TIMER6");
  await expect(dialoog.locator("option")).toHaveCount(1);
  await dialoog.getByRole("button", { name: "Toevoegen" }).click();
  await expect(page.locator(".studio-dialoog")).toContainText("1 toegevoegd, in de map Bibliotheek");
  await page.locator(".studio-dialoog").getByRole("button").last().click();
  const def = await winkel(`const d = store.getState().elements.kicad_Proef_TIMER6; return d && [d.elementType, d.data.bibliotheek, d.compartimenten[0].velden.length].join("|");`);
  expect(def).toBe("onderdeeldefinitie|Proef:TIMER6|6");
  // In de projectboom: map Bibliotheek in de wortel, submap Proef (de KiCad-bibliotheek).
  await laadModule(page, MODELLEREN);
  const pad = await page.evaluate((pad) => {
    const ms = window.__e2eModules[pad].useModellerenStore.getState();
    const mapId = ms.plaatsing["el::schakeling05::kicad_Proef_TIMER6"];
    const map = ms.mappen[mapId];
    const ouder = map ? ms.mappen[map.ouderId] : null;
    return [ouder?.naam, ouder?.ouderId ?? null, map?.naam];
  }, MODELLEREN);
  expect(pad).toEqual(["Bibliotheek", null, "Proef"]);

  // U1 verwijst naar de definitie (de eigenschap "definitie" in de inspector), dan rechtsklik →
  // Bijwerken uit de bibliotheek: zes pootjes met hun namen, één stap terug te draaien.
  await winkel(`const s = store.getState(); s.patchElementen({ zet: { U1: { ...s.elements.U1, data: { ...s.elements.U1.data, definitie: { profielId: "schakeling05", elementId: "kicad_Proef_TIMER6" } } } } });`);
  const stappen = await winkel("return store.temporal.getState().pastStates.length;");
  await page.locator('.react-flow__node[data-id="U1"]').click({ button: "right" });
  await expect(page.locator(".dc-contextmenu")).toBeVisible();
  await page.locator(".dc-contextmenu").getByText("Bijwerken uit de bibliotheek", { exact: true }).click();
  await expect.poll(pootjes).toBe("GND OUT RST THR TRIG VCC");
  expect(await winkel("return store.temporal.getState().pastStates.length;")).toBe(stappen + 1);
  const opDiagram = await winkel(`const s = store.getState(); return s.diagrams.d_b.nodes.filter((n) => s.elements[n.elementId]?.data?.randVan === "U1").length;`);
  expect(opDiagram).toBe(6);
  // De pootjesnamen staan in het symbool op het canvas.
  await expect(page.locator('.react-flow__node[data-id="U1"]')).toContainText("TRIG");
  expect(await winkel(`return store.getState().elements.U1.data.definitieVersie;`)).toBe(1);

  // Kiezen bij plaatsen (1.9.0): de definitie uit de boom op een lege plek van de schakeling laten
  // vallen geeft een nieuw onderdeel dat ernaar verwijst, met zes pootjes; de definitie zelf komt
  // niet op het diagram. Eén stap terug te draaien.
  const voor = await winkel("return store.temporal.getState().pastStates.length;");
  const vlak = await page.locator(".react-flow").first().boundingBox();
  await page.evaluate(({ x, y }) => {
    const dt = new DataTransfer();
    dt.setData("application/studio05-element-ref", JSON.stringify({ profielId: "schakeling05", elementId: "kicad_Proef_TIMER6" }));
    const doel = document.elementFromPoint(x, y);
    for (const type of ["dragover", "drop"]) doel.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
  }, { x: vlak.x + vlak.width - 160, y: vlak.y + vlak.height - 140 });
  const nieuw = await winkel(`const s = store.getState(); const u = Object.values(s.elements).find((e) => e.id !== "U1" && e.data?.definitie?.elementId === "kicad_Proef_TIMER6"); if (!u) return null;
    const pootjes = Object.values(s.elements).filter((e) => e.data?.randVan === u.id).map((e) => e.naam).sort().join(" ");
    const op = new Set(s.diagrams.d_b.nodes.map((n) => n.elementId));
    return { id: u.id, naam: u.naam, waarde: u.data.waarde, pootjes, op: op.has(u.id), defOp: op.has("kicad_Proef_TIMER6") };`);
  expect(nieuw).toMatchObject({ waarde: "TIMER6", pootjes: "GND OUT RST THR TRIG VCC", op: true, defOp: false });
  expect(nieuw.naam).toMatch(/^U\d+$/);
  await expect(page.locator(`.react-flow__node[data-id="${nieuw.id}"]`)).toContainText("TRIG");
  expect(await winkel("return store.temporal.getState().pastStates.length;")).toBe(voor + 1);
});

// 1.12.0 (11-12): een getekend onderdeel vastleggen in de bibliotheek (rechtsklik), en bij de knop
// IC in de taakbalk een definitie kiezen.
test("een onderdeel vastleggen in de bibliotheek, en bij de knop IC een definitie kiezen", async ({ page }) => {
  const winkel = (body) => page.evaluate(({ pad, body }) => new Function("store", body)(window.__e2eModules[pad].getProfieltype("schakeling05").useStore), { pad: REGISTER, body });
  await openStudio(page);
  for (const pad of [REGISTER, MENUBUS, PLAATS]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(({ REGISTER, MENUBUS, PLAATS }) => {
    const m = window.__e2eModules;
    const g = m[PLAATS].onderdeelMetDelen({ id: "U1", elementType: "ic", compartimenten: [], data: { waarde: "EIGEN8" } }, { x: 200, y: 160 }, {});
    const elements = { U1: g.element, ...Object.fromEntries(g.pootjes.map((p) => [p.element.id, p.element])) };
    const nodes = [{ elementId: "U1", position: g.positie, size: g.maat }, ...g.pootjes.map((p) => ({ elementId: p.element.id, position: p.positie, size: p.maat }))];
    m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements, diagrams: { d_v: { id: "d_v", naam: "Vastleggen", diagramType: "schakeling", nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1.5 } } }, actiefDiagramId: "d_v" });
    m[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: "d_v" });
  }, { REGISTER, MENUBUS, PLAATS });
  await expect(page.locator('.react-flow__node[data-id="U1"]')).toBeVisible({ timeout: 20_000 });

  // Rechtsklik → Vastleggen in de bibliotheek: een definitie met acht pootjes, U1 verwijst ernaar,
  // en de definitie staat in de projectboom in de map Bibliotheek.
  await page.locator('.react-flow__node[data-id="U1"]').click({ button: "right" });
  await page.locator(".dc-contextmenu").getByText("Vastleggen in de bibliotheek", { exact: true }).click();
  await expect.poll(() => winkel(`const d = store.getState().elements.def_eigen8; return d ? [d.elementType, d.compartimenten[0].velden.length, store.getState().elements.U1.data.definitie?.elementId].join("|") : null;`)).toBe("onderdeeldefinitie|8|def_eigen8");
  await laadModule(page, MODELLEREN);
  await expect.poll(() => page.evaluate((pad) => {
    const ms = window.__e2eModules[pad].useModellerenStore.getState();
    return ms.mappen[ms.plaatsing["el::schakeling05::def_eigen8"]]?.naam || null;
  }, MODELLEREN)).toBe("Bibliotheek");

  // Knop IC → klik op het canvas → keuze uit de bibliotheek: een nieuw onderdeel met die definitie.
  const vlak = await page.locator(".dc-canvas").boundingBox();
  await page.locator(".dc-taakbalk-knop", { hasText: /^\s*(\+ IC|Chip)\s*$/ }).first().click();
  await page.mouse.click(vlak.x + vlak.width - 220, vlak.y + vlak.height - 180);
  const dialoog = page.locator(".studio-dialoog");
  await expect(dialoog).toContainText("Kies uit de bibliotheek (1");
  await dialoog.locator("select").selectOption({ label: "EIGEN8" });
  await dialoog.getByRole("button", { name: "Plaatsen" }).click();
  const nieuw = await winkel(`const s = store.getState(); const u = Object.values(s.elements).find((e) => e.id !== "U1" && e.data?.definitie?.elementId === "def_eigen8"); return u ? { naam: u.naam, waarde: u.data.waarde, pootjes: Object.values(s.elements).filter((e) => e.data?.randVan === u.id).length, op: s.diagrams.d_v.nodes.some((n) => n.elementId === u.id) } : null;`);
  expect(nieuw).toEqual({ naam: "U2", waarde: "EIGEN8", pootjes: 8, op: true });
});

// Een bibliotheek als eigen, gebruikt project (plan "Gebruikte projecten", fase 3): een definitie
// daaruit op de schakeling slepen geeft een onderdeel dat naar dat project verwijst; de definitie
// wordt niet naar het werkproject gekopieerd.
const BIBPROJECT = {
  formaat: "studio-project",
  versie: 4,
  project: { id: "bib-proef", naam: "Proefbibliotheek" },
  structuur: { mappen: { m1: { id: "m1", naam: "Bibliotheek", ouderId: null, volgorde: 1 } }, plaatsing: { "el::schakeling05::def_timer8": "m1" } },
  profielen: {
    schakeling05: {
      diagramTypeId: "schakeling",
      elements: {
        def_timer8: {
          id: "def_timer8", naam: "TIMER8", elementType: "onderdeeldefinitie",
          data: { onderdeeltype: "ic", versie: "1" },
          compartimenten: [{ compartmentType: "pootjes", velden: ["GND", "TRIG", "OUT", "RST", "CV", "THR", "DIS", "VCC"].map((naam, i) => ({ naam, data: { uuid: `t8-${i + 1}`, nummer: String(i + 1) } })) }],
        },
      },
      diagrams: {},
    },
  },
};

test("een definitie uit een gebruikt bibliotheekproject op de schakeling slepen", async ({ page }) => {
  test.setTimeout(120_000);
  const winkel = (body) => page.evaluate(({ pad, body }) => new Function("store", body)(window.__e2eModules[pad].getProfieltype("schakeling05").useStore), { pad: REGISTER, body });
  await openStudio(page);
  for (const pad of [REGISTER, MENUBUS]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(({ REGISTER, MENUBUS }) => {
    const m = window.__e2eModules;
    m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: {}, diagrams: { d_g: { id: "d_g", naam: "Gebruikt", diagramType: "schakeling", nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1.5 } } }, actiefDiagramId: "d_g" });
    m[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: "d_g" });
  }, { REGISTER, MENUBUS });
  await expect(page.locator(".react-flow__pane")).toBeVisible({ timeout: 20_000 });

  // Project → Gebruikte projecten… → uit een bestand.
  await page.locator('[data-tour="menu-project"]').first().click();
  await page.getByText("Gebruikte projecten…").first().click();
  const dialoog = page.locator(".studio-dialoog");
  await dialoog.locator("select").selectOption("bestand");
  const kiezer = page.waitForEvent("filechooser");
  await dialoog.getByRole("button", { name: "Verder", exact: true }).click();
  await (await kiezer).setFiles({ name: "bib.studio-project.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(BIBPROJECT), "utf8") });
  const sectie = page.getByTestId("gebruikte-projecten");
  await sectie.getByTestId("gebruikt-project").click();
  await sectie.getByTestId("gebruikt-map").click();
  const def = sectie.locator('[data-verwijzing="@bib-proef::schakeling05::def_timer8"]');
  await expect(def).toBeVisible();

  await sleepNaar(page, def, page.locator(".react-flow__pane"), { x: 400, y: 300 });
  await expect.poll(() => winkel(`const s = store.getState(); const u = Object.values(s.elements).find((e) => e.data?.definitie?.elementId === "def_timer8"); if (!u) return null;
    return { ref: u.data.definitie, waarde: u.data.waarde, pootjes: Object.values(s.elements).filter((e) => e.data?.randVan === u.id).map((e) => e.naam).sort().join(" "), kopie: !!s.elements.def_timer8 };`)).toEqual({
    ref: { projectId: "bib-proef", profielId: "schakeling05", elementId: "def_timer8" }, waarde: "TIMER8", pootjes: "CV DIS GND OUT RST THR TRIG VCC", kopie: false,
  });
});

// 1.13.0 (11-12): het binnenwerk van een definitie. In de boom: rechtsklik → Handelingen →
// Binnenkant maken; daarna komt een geplaatst onderdeel met die definitie bij dubbelklik binnen.
test("binnenkant van een definitie maken in de boom, en vanaf een geplaatst onderdeel doorklikken", async ({ page }) => {
  test.setTimeout(120_000);
  const winkel = (body) => page.evaluate(({ pad, body }) => new Function("store", body)(window.__e2eModules[pad].getProfieltype("schakeling05").useStore), { pad: REGISTER, body });
  await openStudio(page);
  for (const pad of [REGISTER, MENUBUS]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(({ REGISTER, MENUBUS }) => {
    const m = window.__e2eModules;
    const velden = [["IN", "1", "links"], ["UIT", "2", "rechts"], ["GND", "3", "onder"]].map(([naam, nummer, kant]) => ({ naam, data: { uuid: `chip-${nummer}`, nummer, kant, plek: 1 } }));
    const d_chip = { id: "d_chip", naam: "CHIP3", elementType: "onderdeeldefinitie", data: { onderdeeltype: "ic", versie: "1" }, compartimenten: [{ compartmentType: "pootjes", velden }] };
    m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: { d_chip }, diagrams: { d_s: { id: "d_s", naam: "Schema", diagramType: "schakeling", nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1.5 } } }, actiefDiagramId: "d_s" });
    m[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: "d_s" });
  }, { REGISTER, MENUBUS });
  await expect(page.locator(".react-flow__pane")).toBeVisible({ timeout: 20_000 });
  await laadModule(page, MODELLEREN);
  const mapId = await page.evaluate((pad) => {
    const ms = window.__e2eModules[pad].useModellerenStore;
    const id = ms.getState().nieuweMap("Bibliotheek");
    ms.getState().plaatsPerMap({ [id]: ["el::schakeling05::d_chip"] });
    return id;
  }, MODELLEREN);

  // Rechtsklik op de definitie in de boom → Handelingen → Binnenkant maken of bijwerken.
  const rij = page.getByTestId("boom-el-d_chip");
  await expect(rij).toBeVisible();
  await rij.click({ button: "right" });
  await page.getByRole("button", { name: /^Handelingen( ▸)?$/ }).click();
  await page.getByRole("button", { name: "Binnenkant maken of bijwerken" }).click();
  await expect.poll(() => winkel(`const s = store.getState(); const d = s.diagrams["d_chip:binnen"]; return d ? [s.elements.d_chip.data.gedragDiagramId, d.nodes.length].join("|") : null;`)).toBe("d_chip:binnen|3");
  // De binnenkant staat in de map van de definitie.
  await expect.poll(() => page.evaluate((pad) => window.__e2eModules[pad].useModellerenStore.getState().plaatsing["schakeling05::d_chip:binnen"] || null, MODELLEREN)).toBe(mapId);

  // De definitie op de schakeling zetten (slepen uit de boom): het onderdeel neemt de binnenkant over.
  await page.evaluate((pad) => window.__e2eModules[pad].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: "d_s" }), MENUBUS);
  const vlak = await page.locator(".react-flow").first().boundingBox();
  await page.evaluate(({ x, y }) => {
    const dt = new DataTransfer();
    dt.setData("application/studio05-element-ref", JSON.stringify({ profielId: "schakeling05", elementId: "d_chip" }));
    const doel = document.elementFromPoint(x, y);
    for (const type of ["dragover", "drop"]) doel.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
  }, { x: vlak.x + vlak.width / 2, y: vlak.y + vlak.height / 2 });
  const uid = await expect.poll(() => winkel(`const u = Object.values(store.getState().elements).find((e) => e.data?.definitie?.elementId === "d_chip"); return u ? u.data.gedragDiagramId : null;`)).toBe("d_chip:binnen").then(() => winkel(`return Object.values(store.getState().elements).find((e) => e.data?.definitie?.elementId === "d_chip").id;`));
  // Dubbelklik: de binnenkant gaat open.
  await page.locator(`.react-flow__node[data-id="${uid}"]`).dblclick();
  await expect.poll(() => winkel("return store.getState().actiefDiagramId;")).toBe("d_chip:binnen");
});

// 1.14.0 (11-12): meerdelige onderdelen. Een definitie met twee poorten en een voedingsdeel op de
// schakeling slepen geeft behuizing U1 (in de boom) en deel U1A (op het canvas); "Volgend deel
// plaatsen" zet U1B ernaast; de behuizing hernoemen in de boom hernoemt de delen mee.
test("meerdelig onderdeel: behuizing en delen, volgend deel plaatsen, meehernoemen", async ({ page }) => {
  test.setTimeout(120_000);
  const winkel = (body) => page.evaluate(({ pad, body }) => new Function("store", body)(window.__e2eModules[pad].getProfieltype("schakeling05").useStore), { pad: REGISTER, body });
  await openStudio(page);
  for (const pad of [REGISTER, MENUBUS, MODELLEREN]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(({ REGISTER, MENUBUS, MODELLEREN }) => {
    const m = window.__e2eModules;
    const velden = [["1", "A", 1], ["3", "Y", 1], ["4", "A", 2], ["6", "Y", 2], ["7", "GND", 3], ["14", "VCC", 3], ["8", "EN", 0]].map(([nummer, naam, eenheid]) => ({ naam, data: { uuid: `p-${nummer}`, nummer, eenheid } }));
    const d_twee = { id: "d_twee", naam: "TWEE", elementType: "onderdeeldefinitie", data: { onderdeeltype: "ic", versie: "1", eenheden: 3 }, compartimenten: [{ compartmentType: "pootjes", velden }] };
    m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements: { d_twee }, diagrams: { d_p: { id: "d_p", naam: "Poorten", diagramType: "schakeling", nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1.5 } } }, actiefDiagramId: "d_p" });
    const ms = m[MODELLEREN].useModellerenStore;
    const map = ms.getState().nieuweMap("Schema's");
    ms.getState().plaatsDiagram("schakeling05::d_p", map);
    m[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: "d_p" });
  }, { REGISTER, MENUBUS, MODELLEREN });
  await expect(page.locator(".react-flow__pane")).toBeVisible({ timeout: 20_000 });

  // Slepen uit de boom: behuizing + deel A.
  const vlak = await page.locator(".react-flow").first().boundingBox();
  await page.evaluate(({ x, y }) => {
    const dt = new DataTransfer();
    dt.setData("application/studio05-element-ref", JSON.stringify({ profielId: "schakeling05", elementId: "d_twee" }));
    const doel = document.elementFromPoint(x, y);
    for (const type of ["dragover", "drop"]) doel.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
  }, { x: vlak.x + vlak.width / 3, y: vlak.y + vlak.height / 2 });
  const stand = () => winkel(`const s = store.getState(); const delen = Object.values(s.elements).filter((e) => e.data?.behuizing).sort((a, b) => a.data.eenheid - b.data.eenheid);
    const beh = delen[0] && s.elements[delen[0].data.behuizing];
    const op = new Set(s.diagrams.d_p.nodes.map((n) => n.elementId));
    return { beh: beh ? [beh.naam, op.has(beh.id)] : null, delen: delen.map((d) => [d.naam, op.has(d.id), Object.values(s.elements).filter((p) => p.data?.randVan === d.id).map((p) => p.data.nummer).sort((a, b) => a - b).join(",")]) };`);
  await expect.poll(stand).toEqual({ beh: ["U1", false], delen: [["U1A", true, "1,3,8"]] });

  // Rechtsklik op U1A → Volgend deel plaatsen.
  const a = await winkel(`return Object.values(store.getState().elements).find((e) => e.naam === "U1A").id;`);
  await page.locator(`.react-flow__node[data-id="${a}"]`).click({ button: "right" });
  await page.locator(".dc-contextmenu").getByText("Volgend deel plaatsen", { exact: true }).click();
  await expect.poll(stand).toEqual({ beh: ["U1", false], delen: [["U1A", true, "1,3,8"], ["U1B", true, "4,6,8"]] });

  // De behuizing staat in de boom (map van het diagram); hernoemen daar hernoemt de delen.
  const bid = await winkel(`return Object.values(store.getState().elements).find((e) => e.naam === "U1A").data.behuizing;`);
  const rij = page.getByTestId(`boom-el-${bid}`);
  await expect(rij).toBeVisible();
  await rij.click({ button: "right" });
  await page.getByRole("button", { name: "Hernoemen", exact: true }).click();
  const invoer = rij.locator("input");
  await invoer.fill("U7");
  await invoer.press("Enter");
  await expect.poll(stand).toEqual({ beh: ["U7", false], delen: [["U7A", true, "1,3,8"], ["U7B", true, "4,6,8"]] });
});

// 1.16.0 (11-12): vormen. Een poort met een De Morgan-vorm: rechtsklik → Andere vorm tekent
// hetzelfde onderdeel anders; de pootjes en hun draad blijven, één stap terug te draaien.
test("andere vorm: hetzelfde onderdeel anders getekend, pootjes en draden blijven", async ({ page }) => {
  test.setTimeout(120_000);
  const winkel = (body) => page.evaluate(({ pad, body }) => new Function("store", body)(window.__e2eModules[pad].getProfieltype("schakeling05").useStore), { pad: REGISTER, body });
  await openStudio(page);
  for (const pad of [REGISTER, MENUBUS, PLAATS]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(({ REGISTER, MENUBUS, PLAATS }) => {
    const m = window.__e2eModules;
    const pen = (naam, nr, x, y, dx, dy, stijl) => [naam, nr, x, y, dx, dy, 2, ...(stijl ? [stijl] : [])];
    const doos = { soort: "rechthoek", a: [-2, -2], b: [2, 2], vul: "geen" };
    const d_poort = {
      id: "d_poort", naam: "POORT", elementType: "onderdeeldefinitie",
      data: {
        onderdeeltype: "ic", versie: "1",
        symbool: { vormen: [doos], pennen: [pen("", "1", -4, -1, 1, 0), pen("", "2", -4, 1, 1, 0), pen("", "3", 4, 0, -1, 0, "inverted")] },
        vormen: { demorgan: { symbool: { vormen: [doos], pennen: [pen("", "1", -4, -2, 1, 0, "inverted"), pen("", "2", -4, 2, 1, 0, "inverted"), pen("", "3", 5, 0, -1, 0)] } } },
      },
      compartimenten: [{ compartmentType: "pootjes", velden: ["1", "2", "3"].map((nummer) => ({ naam: `P${nummer}`, data: { uuid: `pp${nummer}`, nummer } })) }],
    };
    const elements = { d_poort };
    const g = m[PLAATS].onderdeelMetDelen({ id: "U1", elementType: "ic", data: { definitie: { profielId: "schakeling05", elementId: "d_poort" } } }, { x: 200, y: 160 }, elements);
    Object.assign(elements, { U1: g.element }, Object.fromEntries(g.pootjes.map((p) => [p.element.id, p.element])));
    const nodes = [{ elementId: "U1", position: g.positie, size: g.maat }, ...g.pootjes.map((p) => ({ elementId: p.element.id, position: p.positie, size: p.maat }))];
    m[REGISTER].getProfieltype("schakeling05").useStore.getState().laadModel({ diagramTypeId: "schakeling", elements, diagrams: { d_v: { id: "d_v", naam: "Vormen", diagramType: "schakeling", nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1.5 } } }, actiefDiagramId: "d_v" });
    m[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: "d_v" });
  }, { REGISTER, MENUBUS, PLAATS });
  await expect(page.locator('.react-flow__node[data-id="U1"]')).toBeVisible({ timeout: 20_000 });
  const stand = () => winkel(`const s = store.getState(); const pootjes = Object.values(s.elements).filter((e) => e.data?.randVan === "U1");
    const plek = Object.fromEntries(pootjes.map((p) => [p.data.nummer, s.diagrams.d_v.nodes.find((n) => n.elementId === p.id)?.position?.y]));
    return { stijl: s.elements.U1.data.stijl || "standaard", ids: pootjes.map((p) => p.id).sort().join(","), plek };`);
  const voor = await stand();
  const stappen = await winkel("return store.temporal.getState().pastStates.length;");
  await page.locator('.react-flow__node[data-id="U1"]').click({ button: "right" });
  await page.locator(".dc-contextmenu").getByText("Andere vorm", { exact: true }).click();
  await expect.poll(async () => (await stand()).stijl).toBe("demorgan");
  const na = await stand();
  expect(na.ids).toBe(voor.ids);
  expect(na.plek["2"]).not.toBe(voor.plek["2"]);
  expect(await winkel("return store.temporal.getState().pastStates.length;")).toBe(stappen + 1);
  // Nog een keer: terug naar de standaardvorm.
  await page.locator('.react-flow__node[data-id="U1"]').click({ button: "right" });
  await page.locator(".dc-contextmenu").getByText("Andere vorm", { exact: true }).click();
  await expect.poll(async () => (await stand()).stijl).toBe("standaard");
  expect((await stand()).plek).toEqual(voor.plek);
});
