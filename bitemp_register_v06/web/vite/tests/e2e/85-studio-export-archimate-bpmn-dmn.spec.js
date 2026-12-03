// Studio — losse export naar open standaarden via Modelleren ▸ Transformeren ▸ Exporteren
// (exit-garantie, 02-12): een ArchiMate-, BPMN- en DMN-model gaan als Exchange XML, BPMN 2.0 XML
// en DMN XML de deur uit, zonder e-dienst. Elk model komt eerst binnen via de bestaande import,
// zodat de test het echte pad raakt: stores, de inhoud van de map en het bewaren van het bestand.
import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { readFileSync } from "node:fs";
import { openStudio, laadModelleren, laadModule, MODELLEREN } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const hier = path.dirname(fileURLToPath(import.meta.url));
const fixture = (pad) => readFileSync(path.resolve(hier, "../../src/diagramprofielen", pad), "utf8");

// Modules via een module-script (laadModule), niet via import() in evaluate: zie helpers/studio.js.
const PROFIELEN = "/viz/react/src/studio/profieltypeRegistry.js";
const REGISTER = "/viz/react/src/studio/activities/transformatieRegistry.js";
const PANEEL = "/viz/react/src/studio/activities/TransformatiePaneel.jsx";

/** Importeer `tekst` met de geregistreerde transformatie in een nieuwe map en open het exportpaneel. */
async function importeerEnOpenExport(page, { profielId, importId, naam, tekst, mapNaam }) {
  await openStudio(page);
  await laadModelleren(page);
  for (const pad of [PROFIELEN, REGISTER, PANEEL]) await laadModule(page, pad);
  await page.waitForFunction(({ pad, profielId }) => !!window.__e2eModules[pad].getProfieltype(profielId), { pad: PROFIELEN, profielId }, { timeout: 30_000 });
  return page.evaluate(
    async ({ importId, naam, tekst, mapNaam, paden }) => {
      const { getTransformaties } = window.__e2eModules[paden.REGISTER];
      const { useModellerenStore: ms } = window.__e2eModules[paden.MODELLEREN];
      const { useTransformStore } = window.__e2eModules[paden.PANEEL];
      const map = ms.getState().nieuweMap(mapNaam);
      const def = getTransformaties("import").find((t) => t.id === importId);
      const uit = await def.run({ bron: { naam, tekst }, doelMap: map, opties: {} });
      useTransformStore.getState().sluiten();
      useTransformStore.getState().openen(map, "export");
      return { map, samenvatting: uit.summary };
    },
    { importId, naam, tekst, mapNaam, paden: { REGISTER, MODELLEREN, PANEEL } }
  );
}

/** Kies de export in het paneel, voer uit en geef het gedownloade bestand terug. */
async function exporteer(page, label) {
  // De keuze is een radio met het label en de toelichting als naam.
  await page.getByRole("radio", { name: label }).check();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Uitvoeren" }).click();
  const bestand = await download;
  return { naam: bestand.suggestedFilename(), tekst: readFileSync(await bestand.path(), "utf8") };
}

test("ArchiMate: de map gaat als Exchange XML naar buiten, met beide views", async ({ page }) => {
  await importeerEnOpenExport(page, {
    profielId: "archimate05",
    importId: "import-archimate-model-exchange",
    naam: "meerdere-views.xml",
    tekst: fixture("archimate/exchange/fixtures/meerdere-views.xml"),
    mapNaam: "Landschap",
  });
  const { naam, tekst } = await exporteer(page, "ArchiMate-model → ArchiMate Model Exchange (XML)");
  expect(naam).toBe("Landschap.xml");
  expect(tekst).toContain('<model xmlns="http://www.opengroup.org/xsd/archimate/3.0/"');
  expect(tekst).toContain('<element identifier="app" xsi:type="ApplicationComponent">');
  expect(tekst).toContain('<relationship identifier="serveert" source="service" target="app" xsi:type="Serving" />');
  expect(tekst.match(/<view /g)).toHaveLength(2);
  // De relatie staat op de eerste view en is op de tweede verborgen: één connection.
  expect(tekst.match(/<connection /g)).toHaveLength(1);
  // De map uit het bestand werd bij de import een submap; de export schrijft haar terug.
  // De elementen van de view volgen hun diagram en staan in dezelfde map.
  const map = tekst.slice(tekst.indexOf("<organizations>"), tekst.indexOf("</organizations>"));
  expect(map).toContain('<label xml:lang="nl">Architectuur</label>');
  expect([...map.matchAll(/identifierRef="([^"]+)"/g)].map((m) => m[1]).sort()).toEqual(["app", "landschap", "service"]);
  await expect(page.getByText(/Landschap\.xml geschreven: 3 elementen, 1 relaties, 2 views/)).toBeVisible();
});

test("DMN: het DRD gaat als één .dmn naar buiten, met requirements en opmaak", async ({ page }) => {
  await importeerEnOpenExport(page, {
    profielId: "dmnDrd05",
    importId: "import-dmn-xml",
    naam: "kredietbeoordeling.dmn",
    tekst: fixture("dmn-drd/fixtures/kredietbeoordeling.dmn"),
    mapNaam: "Krediet",
  });
  const { naam, tekst } = await exporteer(page, "DMN DRD-model → DMN XML");
  expect(naam).toBe("Krediet.dmn");
  expect(tekst).toContain('xmlns:dmn="https://www.omg.org/spec/DMN/20191111/MODEL/"');
  expect(tekst).toContain('<dmn:decision id="risicoklasse" name="Risicoklasse">');
  expect(tekst).toContain("<dmn:question>In welke risicoklasse valt de aanvrager?</dmn:question>");
  expect(tekst.match(/<dmn:informationRequirement /g)).toHaveLength(3);
  expect(tekst.match(/<dmndi:DMNShape /g)).toHaveLength(7);
  await expect(page.getByText(/Krediet\.dmn geschreven: 2 beslissingen/)).toBeVisible();
});

test("BPMN: pools, lanes, boundary event, subproces, message flow, notitie en data gaan mee", async ({ page }) => {
  await importeerEnOpenExport(page, {
    profielId: "bpmnMotor05",
    importId: "import-bpmn-xml",
    naam: "Bestelling.bpmn",
    tekst: fixture("bpmn/fixtures/bestelling.bpmn"),
    mapNaam: "Processen",
  });
  const { naam, tekst } = await exporteer(page, "BPMN-model → BPMN 2.0 XML");
  // Eén bestand: het diagram van het subproces zit in het subproces.
  expect(naam).toBe("Bestelling.bpmn");
  expect(tekst).toContain('xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"');
  expect(tekst).not.toContain("camunda");
  expect(tekst.match(/<bpmn:participant /g)).toHaveLength(2);
  expect(tekst.match(/<bpmn:process /g)).toHaveLength(2);
  expect(tekst.match(/<bpmn:lane /g)).toHaveLength(2);
  expect(tekst).toContain('<bpmn:boundaryEvent id="Boundary_timer" name="Na 2 dagen" attachedToRef="Sub_verzenden" cancelActivity="false">');
  expect(tekst).toContain('<bpmn:messageFlow id="MF_bestelling" name="bestelling" sourceRef="Taak_bestellen" targetRef="Start_ontvangen" />');
  expect(tekst).toContain("<bpmn:text>Betaling via iDEAL</bpmn:text>");
  expect(tekst).toMatch(/<bpmn:association id="[^"]+" sourceRef="Ann_1" targetRef="Taak_betalen" \/>/);
  expect(tekst).toContain('<bpmn:dataObjectReference id="Data_order" name="Order"');
  expect(tekst).toContain('<bpmn:dataStoreReference id="Store_hr" name="Handelsregister"');
  expect(tekst).toMatch(/<bpmn:dataOutputAssociation id="[^"]+"><bpmn:targetRef>Data_order<\/bpmn:targetRef>/);
  // De inhoud van het subproces staat erin, met een eigen vlak.
  expect(tekst).toMatch(/<bpmn:subProcess id="Sub_verzenden" name="Verzenden">[\s\S]*<bpmn:task id="Taak_inpakken" name="Inpakken">[\s\S]*<\/bpmn:subProcess>/);
  expect(tekst).toContain('<bpmndi:BPMNPlane id="BPMNPlane_Sub_verzenden" bpmnElement="Sub_verzenden">');
  await expect(page.getByText(/Bestelling\.bpmn geschreven: 1 proces/)).toBeVisible();
});
