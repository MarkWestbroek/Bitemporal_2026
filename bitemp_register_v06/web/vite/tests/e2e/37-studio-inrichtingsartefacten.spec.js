// Studio — exportstap "Inrichtingsartefacten" in het transformatiepaneel (stap a+b, 30-10):
// e-dienst + V3-model + referentielijsten + BPMN- en DMN-model kiezen → zip met de artefacten, en met
// "vergelijk" per artefact nieuw/gewijzigd/ongewijzigd uit het (nagebootste) register.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openStudio, zetModel, inModelleren, laadModelleren } from "./helpers/studio.js";

const FIX = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/diagramprofielen/canoniek-uml/fixtures/cg-test");
const fix = (naam) => path.join(FIX, naam);
// De processen staan in het project (bron.model "project:bpmnMotor05"); de test kiest de kopie onder die naam.
const PROJECT_BPMN = { name: "project:bpmnMotor05", mimeType: "application/json", buffer: fs.readFileSync(path.join(FIX, "inrichten-bpmn.bpmn-model.json")) };
const DMN = { name: "gpk-beslissingen.dmn-model.json", mimeType: "application/json", buffer: fs.readFileSync(path.join(FIX, "gpk-beslissingen.dmn-model.json")) };
const REGISTER = "https://omnium.fundament.common-ground-lab.nl";
const GPK = JSON.parse(fs.readFileSync(fix("gpk-edienst.json"), "utf8"));

test.use({ viewport: { width: 1440, height: 900 } });

async function openPaneel(page) {
  await openStudio(page);
  await zetModel(page, { profielId: "usecase05", diagramId: "d_inr", diagramNaam: "Inrichting", elementen: [
    { id: "u1", naam: "Aanvragen", type: "usecase", pos: { x: 300, y: 300 } },
  ] });
  const mapId = await inModelleren(page, `
    const s = ms.getState();
    const m = s.nieuweMap("GPK");
    s.plaatsMeerdere(["usecase05::d_inr"], m);
    return m;`);
  await page.evaluate(async (id) => {
    const { useTransformStore } = await import(location.origin + "/viz/react/src/studio/activities/TransformatiePaneel.jsx");
    useTransformStore.getState().openen(id, "export");
  }, mapId);
  await page.getByText("Inrichtingsartefacten (e-dienst → register op Fundament)").click();
}

async function kies(page, optie, bestanden) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator(`[data-optie="${optie}"] button`).first().click();
  await (await chooser).setFiles(bestanden);
}

test("zip met alle artefacten van de GPK-e-dienst", async ({ page }) => {
  await openPaneel(page);
  const uitvoeren = page.getByRole("button", { name: "Uitvoeren" });
  await expect(uitvoeren).toBeDisabled(); // e-dienst is verplicht
  await kies(page, "edienst", fix("gpk-edienst.json"));
  await kies(page, "model", fix("inrichten-domeinen-v3.json"));
  await kies(page, "referentielijsten", [fix("aanvraag-aanvraagtypen.json"), fix("relatiebeheer-verzoekpartijrollen.json")]);
  await kies(page, "bpmn", [PROJECT_BPMN, DMN]);
  await expect(page.locator('[data-optie="referentielijsten"]')).toContainText("relatiebeheer-verzoekpartijrollen.json");

  const download = page.waitForEvent("download");
  await uitvoeren.click();
  expect((await download).suggestedFilename()).toBe(`inrichting-gehandicaptenparkeerkaart-aanvragen-${GPK.edienst.versienummer}.zip`);
  // Plus de neutrale formulierbeschrijving bij het ene formulier (werkplaats §5.8, 09-11).
  const n = GPK.artefacten.length + 1;
  await expect(page.getByText(`${n} van ${n} artefacten gemaakt`)).toBeVisible();
  await expect(page.locator("table[data-rapport] tbody tr")).toHaveCount(n);
  await expect(page.locator("table[data-rapport]")).toContainText("niet vergeleken");
});

test("vergelijken met het register: ongewijzigd, gewijzigd, nieuw", async ({ page }) => {
  // Eerst de echte hashes ophalen via een run zonder register, dan het register nabootsen.
  await openPaneel(page);
  await kies(page, "edienst", fix("gpk-edienst.json"));
  await kies(page, "model", fix("inrichten-domeinen-v3.json"));
  await kies(page, "referentielijsten", [fix("aanvraag-aanvraagtypen.json"), fix("relatiebeheer-verzoekpartijrollen.json")]);
  await kies(page, "bpmn", [PROJECT_BPMN, DMN]);
  const eerste = page.waitForEvent("download");
  await page.getByRole("button", { name: "Uitvoeren" }).click();
  const zip = fs.readFileSync(await (await eerste).path(), "latin1");
  // De zip begint met de bronbestanden (§11.14); zoek het bestand van het objecttype zelf. Het
  // e-dienstmodel noemt die soort ook, maar dieper ingesprongen.
  const hashObjecttype = /\{\n  "artefactIdentificatie": \{\n    "soort": "objecttype",[\s\S]*?\n    "payloadHash": "([0-9a-f]{64})"/.exec(zip)[1];

  const vk = (data, extra = {}) => [{ rel_id: 1, data: [{ versie: 1, ...data }], ...extra }];
  const full = {
    "full/artefactsoorten": { items: [{ id: 202, artefactsoort_gegevens: vk({ code: "objecttype" }) }, { id: 201, artefactsoort_gegevens: vk({ code: "zaaktype" }) }] },
    "full/ediensten": { items: [{ id: 2, edienst_namen: vk({ naam: GPK.edienst.naam }) }] },
    "full/edienstversies": { items: [{ id: 3, edienstversie_nummers: vk({ versienummer: GPK.edienst.versienummer }), edienstversie_ediensten: vk({}, { edienst_id: 2 }) }] },
    "full/artefacten": { items: [
      { id: 1, artefact_identificaties: vk({ soort: 202, identifier: "gehandicaptenparkeerkaartaanvraag" }), artefact_inhouden: vk({ payloadHash: hashObjecttype }), artefact_edienstversies: vk({}, { edienstversie_id: 3 }) },
      { id: 2, artefact_identificaties: vk({ soort: 201, identifier: "GPK" }), artefact_inhouden: vk({ payloadHash: "0".repeat(64) }), artefact_edienstversies: vk({}, { edienstversie_id: 3 }) },
    ] },
  };
  let auth = null;
  await page.route(`${REGISTER}/full/**`, (route) => {
    const url = new URL(route.request().url());
    auth = route.request().headers().authorization || auth;
    const body = full[url.pathname.slice(1)] || { items: [] };
    route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  });
  await page.getByText("vergelijk met het inrichting-register").click();
  await page.locator('input[type="password"]').fill("geheim-token");
  const tweede = page.waitForEvent("download");
  await page.getByRole("button", { name: "Uitvoeren" }).click();
  await tweede;
  const rijen = page.locator("table[data-rapport] tbody tr");
  const status = (id) => rijen.filter({ has: page.locator("td", { hasText: new RegExp(`^${id}$`) }) }).locator("td").last();
  await expect(status("gehandicaptenparkeerkaartaanvraag")).toHaveText("ongewijzigd");
  await expect(status("GPK")).toHaveText("gewijzigd");
  await expect(status("gehandicaptenparkeerkaart-aanvragen")).toHaveText("nieuw");
  expect(auth).toBe("Bearer geheim-token");
});

// Het canonieke model uit de map moet dezelfde payloads geven als het V3-bestand:
// de rondreis V3 ↔ canoniek profiel houdt verplicht/uniek/type/format vast (BACKLOG §39).
test("zonder V3-bestand: zelfde payloads als uit het bestand", async ({ page }) => {
  await openPaneel(page);
  const v3 = JSON.parse(fs.readFileSync(fix("inrichten-domeinen-v3.json"), "utf8"));
  await laadModelleren(page);
  await page.evaluate(async (v3) => {
    const { importeerV3 } = await import(location.origin + "/viz/react/src/diagramprofielen/canoniek-uml/serialisatie.js");
    const { getProfieltype } = await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js");
    const { useModellerenStore: ms } = window.__e2eModules["/viz/react/src/studio/activities/modellerenActivity.jsx"];
    const { useTransformStore } = await import(location.origin + "/viz/react/src/studio/activities/TransformatiePaneel.jsx");
    const st = getProfieltype("diagram05").useStore;
    st.getState().laadModel(importeerV3(v3));
    const s = st.getState();
    const map = ms.getState().nieuweMap("Canoniek");
    ms.getState().plaatsMeerdere([
      ...Object.keys(s.diagrams).map((d) => `diagram05::${d}`),
      ...Object.values(s.elements).filter((e) => !e.source).map((e) => `el::diagram05::${e.id}`),
    ], map);
    useTransformStore.getState().sluiten();
    useTransformStore.getState().openen(map, "export");
  }, v3);
  await page.getByText("Inrichtingsartefacten (e-dienst → register op Fundament)").click();
  await kies(page, "edienst", fix("gpk-edienst.json"));
  await kies(page, "referentielijsten", [fix("aanvraag-aanvraagtypen.json"), fix("relatiebeheer-verzoekpartijrollen.json")]);
  await kies(page, "bpmn", [PROJECT_BPMN, DMN]);
  // Plus de neutrale formulierbeschrijving bij het ene formulier (werkplaats §5.8, 09-11).
  const n = GPK.artefacten.length + 1;
  const uitMap = page.waitForEvent("download");
  await page.getByRole("button", { name: "Uitvoeren" }).click();
  await uitMap;
  const hashes = async () => page.locator("table[data-rapport] tbody tr td:nth-child(3)").allTextContents();
  const vanMap = await hashes();

  await kies(page, "model", fix("inrichten-domeinen-v3.json"));
  const uitBestand = page.waitForEvent("download");
  await page.getByRole("button", { name: "Uitvoeren" }).click();
  await uitBestand;
  await expect(page.getByText(`${n} van ${n} artefacten gemaakt`)).toBeVisible();
  expect(vanMap).toEqual(await hashes());
});

// Mark 30-11: bij exporteren zelf map en naam kiezen ("Opslaan als…"), ook een nieuw bestand.
// Het opslagvenster van de browser is hier nagebootst; het geschreven bestand komt in window.__opgeslagen.
test("Map → V3-bestand met Opslaan als…: invoer staat apart, het resultaat gaat naar het gekozen bestand", async ({ page }) => {
  await page.addInitScript(() => {
    window.__opgeslagen = [];
    window.showSaveFilePicker = async ({ suggestedName }) => {
      const naam = `gekozen-${suggestedName}`;
      return {
        name: naam,
        createWritable: async () => {
          const delen = [];
          return { write: async (b) => delen.push(await b.text()), close: async () => window.__opgeslagen.push({ naam, tekst: delen.join("") }) };
        },
      };
    };
  });
  await openPaneel(page);
  // De inrichtingsexport: bestandsopties staan onder Invoer, met de uitleg dat het resultaat naar het doel gaat.
  await expect(page.getByText("Bestanden die de export leest. Het resultaat gaat naar het doel hierboven.")).toBeVisible();
  await expect(page.getByText("V3-model als invoer (leeg = canoniek model uit de map)")).toBeVisible();

  const v3 = JSON.parse(fs.readFileSync(fix("inrichten-domeinen-v3.json"), "utf8"));
  await laadModelleren(page);
  await page.evaluate(async (v3) => {
    const { importeerV3 } = await import(location.origin + "/viz/react/src/diagramprofielen/canoniek-uml/serialisatie.js");
    const { getProfieltype } = await import(location.origin + "/viz/react/src/studio/profieltypeRegistry.js");
    const { useModellerenStore: ms } = window.__e2eModules["/viz/react/src/studio/activities/modellerenActivity.jsx"];
    const { useTransformStore } = await import(location.origin + "/viz/react/src/studio/activities/TransformatiePaneel.jsx");
    const st = getProfieltype("diagram05").useStore;
    st.getState().laadModel(importeerV3(v3));
    const s = st.getState();
    const map = ms.getState().nieuweMap("Canoniek");
    ms.getState().plaatsMeerdere([
      ...Object.keys(s.diagrams).map((d) => `diagram05::${d}`),
      ...Object.values(s.elements).filter((e) => !e.source).map((e) => `el::diagram05::${e.id}`),
    ], map);
    useTransformStore.getState().sluiten();
    useTransformStore.getState().openen(map, "export");
  }, v3);
  await page.getByText("Map → V3-bestand (canoniek model)").click();
  await page.getByLabel("bestand, zelf map en naam kiezen (Opslaan als…)").check();
  await page.getByRole("button", { name: "Uitvoeren" }).click();
  await expect(page.getByText("Opgeslagen: gekozen-canoniek-v3.json")).toBeVisible();
  const opgeslagen = await page.evaluate(() => window.__opgeslagen);
  expect(opgeslagen.map((b) => b.naam)).toEqual(["gekozen-canoniek-v3.json"]);
  const terug = JSON.parse(opgeslagen[0].tekst);
  expect((terug.model || terug).entiteiten.length).toBe((v3.model || v3).entiteiten.length);
});
