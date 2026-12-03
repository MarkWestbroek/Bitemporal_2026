// Studio — ArchiMate 4 (03-12): een generiek Proces dat een Business service (specialisatie van
// Service, met stereotype) realiseert; multipliciteit bij de uiteinden; een Business actor bedient.
import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { readFileSync } from "node:fs";
import { openStudio, zetModel } from "./helpers/studio.js";

const hier = path.dirname(fileURLToPath(import.meta.url));

test.use({ viewport: { width: 1440, height: 900 } });

test("generiek proces realiseert een Business service; multipliciteit op de lijn", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, {
    profielId: "archimate4",
    diagramId: "am4-dienst",
    diagramNaam: "Dienst",
    elementen: [
      { id: "p", type: "proces", naam: "Aanvraag behandelen", pos: { x: 80, y: 560 } },
      { id: "s", type: "business-service", naam: "Vergunning verlenen", pos: { x: 480, y: 560 } },
      { id: "a", type: "business-actor", naam: "Gemeente", pos: { x: 80, y: 700 } },
      { id: "r1", type: "realisatie", naam: "", source: "p", target: "s", data: { multipliciteitBron: "1..*", multipliciteitDoel: "1" }, pos: { x: 0, y: 0 } },
      { id: "r2", type: "toewijzing", naam: "", source: "a", target: "p", pos: { x: 0, y: 0 } },
    ],
  });
  const dienst = page.locator('.react-flow__node[data-id="s"]');
  await expect(dienst).toBeVisible({ timeout: 20_000 });
  await expect(dienst).toContainText("«Business service»");
  await expect(dienst).toContainText("Vergunning verlenen");
  await expect(page.locator('.react-flow__node[data-id="p"]')).not.toContainText("«");
  const labels = page.locator('.react-flow__edgelabel-renderer [data-edge-id]');
  await expect(labels.filter({ hasText: "1..*" })).toHaveCount(1);
});

// Fase 3: een 3.2-model in een map omzetten naar ArchiMate 4 via het transformatiepaneel.
test("ArchiMate 3.2-model → ArchiMate 4: zelfde diagram, relaties omgezet en gemeld, kruisverbanden", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, {
    profielId: "archimate05",
    diagramId: "d32",
    diagramNaam: "Dienst 3.2",
    open: false,
    elementen: [
      { id: "p", type: "business-proces", naam: "Aanvraag behandelen", pos: { x: 80, y: 560 } },
      { id: "s", type: "business-service", naam: "Vergunning verlenen", pos: { x: 480, y: 560 } },
      { id: "as", type: "app-service", naam: "Zaak registreren", pos: { x: 480, y: 700 } },
      { id: "r1", type: "realisatie", naam: "", source: "p", target: "s" },
      { id: "r2", type: "realisatie", naam: "", source: "as", target: "s" },
      { id: "r3", type: "toegang", naam: "", source: "p", target: "s" },
    ],
  });
  const uit = await page.evaluate(async () => {
    const basis = location.origin + "/viz/react/src/studio/";
    const { useModellerenStore: ms } = await import(basis + "activities/modellerenActivity.jsx");
    const { getTransformaties } = await import(basis + "activities/transformatieRegistry.js");
    const { useKruisStore } = await import(basis + "activities/koppelingenActivity.jsx");
    const reg = await import(basis + "profieltypeRegistry.js");
    const map = ms.getState().nieuweMap("Architectuur");
    ms.getState().plaatsDiagram("archimate05::d32", map);
    const t = getTransformaties("transform").find((x) => x.id === "archimate32-naar-4");
    const r = await t.run({ bronMap: map, doelMap: map, mapNaam: "Architectuur" });
    const r2 = await t.run({ bronMap: map, doelMap: map, mapNaam: "Architectuur" }); // opnieuw: werkt bij, verdubbelt niet
    const st = reg.getProfieltype("archimate4").useStore.getState();
    const els = Object.values(st.elements).filter((e) => e.data?.uit32 === map);
    const diagramId = Object.keys(st.diagrams).find((d) => d.endsWith("_d32"));
    return {
      status: r.status, summary: r.summary, zelfde: r2.summary === r.summary,
      meldingen: r.diagnostics.map((d) => d.severity),
      typen: Object.fromEntries(els.filter((e) => e.source).map((e) => [e.id.split("_").pop(), e.elementType])),
      aantal: els.length,
      diagram: { id: diagramId, type: st.diagrams[diagramId]?.diagramType, knopen: st.diagrams[diagramId]?.nodes.length },
      links: useKruisStore.getState().links.filter((l) => l.rij.profielId === "archimate4" && l.kolom.profielId === "archimate05").length,
    };
  });
  expect(uit.status).toBe("warning");
  expect(uit.summary).toBe("3 elementen en 3 relaties in 1 diagram(men); 2 relatie(s) omgezet, waarvan 1 naar een associatie.");
  expect(uit.zelfde).toBe(true);
  expect(uit.meldingen).toEqual(["info", "warning"]);
  expect(uit.typen).toEqual({ r1: "realisatie", r2: "specialisatie", r3: "associatie" });
  expect(uit.aantal).toBe(6);
  expect(uit.diagram.type).toBe("archimate4");
  expect(uit.diagram.knopen).toBe(3);
  expect(uit.links).toBe(3);

  // Het 4-diagram opent en toont de specialisatie met haar stereotype.
  await page.evaluate(async (diagramId) => {
    const { menuBus } = await import(location.origin + "/viz/react/src/studio/menuBus.js");
    menuBus.emit("studio:open-diagram", { profielId: "archimate4", diagramId });
  }, uit.diagram.id);
  const dienst = page.locator(`.react-flow__node[data-id="${uit.diagram.id.replace(/d32$/, "s")}"]`);
  await expect(dienst).toBeVisible({ timeout: 20_000 });
  await expect(dienst).toContainText("«Business service»");
});

// Fase 4 (optie B): een uitwisselbestand van ArchiMate 3.x in één stap als ArchiMate 4-model.
test("ArchiMate Model Exchange (3.x) → ArchiMate 4-model: in één stap, relaties omgezet", async ({ page }) => {
  await openStudio(page);
  const tekst = readFileSync(path.resolve(hier, "../../src/diagramprofielen/archimate4/fixtures/dienst-32.xml"), "utf8");
  const uit = await page.evaluate(async (tekst) => {
    const basis = location.origin + "/viz/react/src/studio/";
    const { useModellerenStore: ms } = await import(basis + "activities/modellerenActivity.jsx");
    const { getTransformaties, detecteerTransformatie } = await import(basis + "activities/transformatieRegistry.js");
    const reg = await import(basis + "profieltypeRegistry.js");
    const map = ms.getState().nieuweMap("Uit Archi");
    const importen = getTransformaties("import");
    const herkend = detecteerTransformatie(importen, { naam: "dienst-32.xml", tekst })?.id;
    const r = await importen.find((t) => t.id === "import-archimate-model-exchange-naar-4").run({ bron: { naam: "dienst-32.xml", tekst }, doelMap: map, opties: {} });
    const st = reg.getProfieltype("archimate4").useStore.getState();
    const relaties = Object.values(st.elements).filter((e) => e.source && e.id.includes("dienst-32")).map((e) => e.elementType).sort();
    return { herkend, status: r.status, summary: r.summary, relaties, diagramId: r.created.diagramIds[0], in32: Object.keys(reg.getProfieltype("archimate05").useStore.getState().elements).length };
  }, tekst);
  expect(uit.herkend).toBe("import-archimate-model-exchange"); // de 3.2-import blijft de eerste keus
  expect(uit.status).toBe("warning");
  expect(uit.summary).toBe("1 views, 6 elementen en 4 relaties geïmporteerd; 2 relatie(s) omgezet voor ArchiMate 4, waarvan 1 naar een associatie");
  expect(uit.relaties).toEqual(["associatie", "realisatie", "realisatie", "specialisatie"]);
  expect(uit.in32).toBe(0);
  await page.evaluate(async (diagramId) => {
    const { menuBus } = await import(location.origin + "/viz/react/src/studio/menuBus.js");
    menuBus.emit("studio:open-diagram", { profielId: "archimate4", diagramId });
  }, uit.diagramId);
  await expect(page.locator(".react-flow__node").filter({ hasText: "«Business service»" })).toBeVisible({ timeout: 20_000 });
});
