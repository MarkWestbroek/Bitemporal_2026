// Studio — geheel en deel in puur-uml zoals EA (2.0.0, Mark 07-12: "zoals EA is meer mijn stijl"):
// deel = bron, geheel = doel, de ruit aan het geheel. Een nieuwe compositie blijft zoals hij is
// getrokken; een oud model (geheel = bron, zonder merkteken) draait bij het laden om.
// Sinds 3.0.0 (09-12) zijn aggregatie en compositie geen eigen typen meer maar de eigenschap
// `aggregatie` van de associatie (een elementsubtype): omzetten is een eigenschap wijzigen.
// Zie diagramprofielen/puur-uml/geheelDeel.js.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

/** Het midden van de ruit (polygon) van een connector, in schermcoördinaten. */
const ruitMidden = (page, id) =>
  page.evaluate((id) => {
    const g = document.querySelector(`.react-flow__edge[data-id="${id}"]`);
    const r = g?.querySelector("polygon")?.getBoundingClientRect();
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  }, id);
const midden = (page, id) =>
  page.locator(`.react-flow__node[data-id="${id}"]`).evaluate((n) => {
    const r = n.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.y, bottom: r.y + r.height };
  });

test("nieuwe compositie (nog met het oude type aangeleverd): een associatie met de ruit aan het geheel", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "puurUml05", diagramId: "d_gd", diagramNaam: "Geheel en deel", elementen: [
    { id: "auto", naam: "Auto", type: "klasse", pos: { x: 500, y: 150 } },
    { id: "wiel", naam: "Wiel", type: "klasse", pos: { x: 500, y: 450 } },
    { id: "c1", type: "compositie", source: "wiel", target: "auto" },
  ] });
  await expect(page.locator('.react-flow__edge[data-id="conn:c1"] polygon')).toBeAttached();
  const c = await inStore(page, "puurUml05", 'const c = store.getState().elements.c1; return { source: c.source, target: c.target, type: c.elementType, ruit: c.data.aggregatie };');
  expect(c).toEqual({ source: "wiel", target: "auto", type: "associatie", ruit: "samengesteld" });
  await expect.poll(async () => {
    const ruit = await ruitMidden(page, "conn:c1");
    const auto = await midden(page, "auto");
    return ruit ? Math.abs(ruit.y - auto.bottom) < 20 : false;
  }, { message: "de ruit ligt aan de onderkant van Auto (het geheel)" }).toBe(true);
});

test("oud model (geheel = bron) draait bij het laden om", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "puurUml05", elementen: [] });
  await page.evaluate(() => {
    const st = window.__stores.puurUml05.getState();
    st.laadModel({
      diagramTypeId: "puur-uml",
      elements: {
        auto: { id: "auto", naam: "Auto", elementType: "klasse", compartimenten: [], data: {} },
        wiel: { id: "wiel", naam: "Wiel", elementType: "klasse", compartimenten: [], data: {} },
        c1: { id: "c1", naam: "", elementType: "compositie", source: "auto", target: "wiel", compartimenten: [], data: { doelKardinaliteit: "4" } },
      },
      diagrams: {
        d_oud: { id: "d_oud", naam: "Oud", diagramType: "puur-uml", nodes: [
          { elementId: "auto", position: { x: 500, y: 150 } },
          { elementId: "wiel", position: { x: 500, y: 450 } },
        ] },
      },
    });
  });
  await expect.poll(() => inStore(page, "puurUml05", 'const c = store.getState().elements.c1; return [c.source, c.target, c.elementType, c.data.aggregatie, c.data.bronKardinaliteit];'))
    .toEqual(["wiel", "auto", "associatie", "samengesteld", "4"]);
});

// ── 3.0.0: de ruit als eigenschap, de knoppen in de taakbalk, de associatieklasse als uiteinde ──

test("omzetten is een eigenschap: associatie → aggregatie → compositie, zelfde element, de ruit volgt", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "puurUml05", diagramId: "d_om", diagramNaam: "Omzetten", elementen: [
    { id: "auto", naam: "Auto", type: "klasse", pos: { x: 500, y: 520 } },
    { id: "wiel", naam: "Wiel", type: "klasse", pos: { x: 500, y: 760 } },
    { id: "a1", type: "associatie", source: "wiel", target: "auto" },
  ] });
  const lijn = page.locator('.react-flow__edge[data-id="conn:a1"]');
  await expect(lijn).toBeAttached();
  await expect(lijn.locator("polygon")).toHaveCount(0);
  const zet = (waarde) => inStore(page, "puurUml05", 'const s = store.getState(); s.updateElement("a1", { data: { ...s.elements.a1.data, aggregatie: arg } }); return s.elements.a1.elementType;', waarde);
  expect(await zet("gedeeld")).toBe("associatie");
  await expect(lijn.locator("polygon")).toHaveCount(1);
  const open = await lijn.locator("polygon").evaluate((p) => getComputedStyle(p).fill);
  expect(await zet("samengesteld")).toBe("associatie");
  await expect.poll(() => lijn.locator("polygon").evaluate((p) => getComputedStyle(p).fill)).not.toBe(open);
  await zet("");
  await expect(lijn.locator("polygon")).toHaveCount(0);
});

test("taakbalk: knoppen Aggregatie en Compositie naast Associatie; geen losse typen meer", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "puurUml05", diagramId: "d_tb", diagramNaam: "Taakbalk", elementen: [] });
  const balk = page.locator(".dc-taakbalk", { hasText: "Verbinding" });
  for (const naam of ["Associatie", "Aggregatie", "Compositie", "Generalisatie"]) await expect(balk.getByText(naam, { exact: false }).first()).toBeVisible();
  const typen = await page.evaluate(async () => {
    const reg = await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js");
    const d = reg.getProfieltype("puurUml05").descriptor;
    return { ids: d.elementTypes.filter((t) => t.isConnector).map((t) => t.id), subtypes: d.elementTypes.find((t) => t.id === "associatie").subtypes.map((s) => s.id), versie: d.versie };
  });
  expect(typen.ids).not.toContain("compositie");
  expect(typen.ids).not.toContain("aggregatie");
  expect(typen.subtypes).toEqual(["aggregatie", "compositie"]);
  // 3.1.0 (12-12, C++ als UML) houdt het geheel-deel van 3.0.0; 3.1.1 (19-12) nest niet meer in de boom.
  expect(typen.versie).toBe("3.1.1");
});

test("een associatieklasse als uiteinde: het vak verschijnt, ook leeg, en de compositie hecht eraan", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "puurUml05", diagramId: "d_ak", diagramNaam: "Associatieklasse", elementen: [
    { id: "student", naam: "Student", type: "klasse", pos: { x: 380, y: 520 } },
    { id: "vak", naam: "Vak", type: "klasse", pos: { x: 900, y: 520 } },
    { id: "cijfer", naam: "Cijfer", type: "klasse", pos: { x: 640, y: 800 } },
    { id: "inschrijving", naam: "Inschrijving", type: "associatie", source: "student", target: "vak" },
    { id: "deel", type: "associatie", source: "cijfer", target: "inschrijving", data: { aggregatie: "samengesteld" } },
  ] });
  // Leeg (geen attributen), maar er hangt een lijn aan: dus een vak.
  const vak = page.locator('.react-flow__node[data-id="inschrijving"]');
  await expect(vak).toBeVisible({ timeout: 20_000 });
  await expect(vak).toContainText("Inschrijving");
  // Een gewoon klassevak: geen «associatie» erboven (het is het elementtype, geen stereotype).
  await expect(vak).not.toContainText("«");
  await page.screenshot({ path: test.info().outputPath("vak.png") });
  // De compositie loopt van Cijfer naar dat vak, met een ruit.
  const lijn = page.locator('.react-flow__edge[data-id="conn:deel"]');
  await expect(lijn).toBeAttached();
  await expect(lijn.locator("polygon")).toHaveCount(1);
  // Het deel van een associatieklasse blijft in de boom staan (een verbinding is daar geen knoop).
  await expect(page.getByText("Cijfer", { exact: true }).first()).toBeVisible();
  // Zonder de lijn eraan is de lege associatie weer een gewone lijn.
  await inStore(page, "puurUml05", 'store.getState().deleteElement("deel");');
  await expect(vak).toHaveCount(0);
  await expect(page.locator('.react-flow__edge[data-id="conn:inschrijving"]')).toBeAttached();
});
