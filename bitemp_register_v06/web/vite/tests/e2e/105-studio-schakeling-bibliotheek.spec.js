// Studio — profiel Schakeling 1.8.0/1.9.0 (10-12): de bibliotheek van onderdeeldefinities. Een symbool
// uit een KiCad-bibliotheek komt via het menu Schakeling als definitie in het model (zoekbare
// keuze); een geplaatste chip die naar die definitie verwijst krijgt met "Bijwerken uit de
// bibliotheek" (rechtsklikmenu) de pootjes en het symbool ervan, in één stap.
// De bibliotheek hieronder is zelf geschreven in het formaat van KiCad (niet uit KiCad overgenomen).
import { test, expect } from "@playwright/test";
import { openStudio, laadModule } from "./helpers/studio.js";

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
