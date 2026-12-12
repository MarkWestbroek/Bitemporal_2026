// Studio — gebruikte projecten (10-12, Mark; plan "2026-12-10 Gebruikte projecten", fase 0 t/m 2):
// een project gebruikt een ander project by reference, zonder kopiëren.
//  1. Project → Gebruikte projecten…: een project uit een bestand gaan gebruiken. Het staat in
//     de boom als eigen wortel met een slotje, met zijn mappen en elementen, alleen-lezen.
//  2. Een eigenschap die naar een element verwijst (hier het type van een BPMN-data-object) kiest
//     eerst het project; de waarde is {projectId, profielId, elementId} en het element staat niet
//     in het werkproject.
//  3. De regel staat in het werkbestand (structuur.gebruikt); niet meer gebruiken haalt haar weg
//     en de verwijzing lost dan niet meer op.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, inModelleren, node, wachtOpNode, sleepNaar } from "./helpers/studio.js";

test.use({ viewport: { width: 1600, height: 1000 } });

const BASIS = {
  formaat: "studio-project",
  versie: 4,
  project: { id: "basis-proef", naam: "Basisdomein" },
  structuur: {
    mappen: { m1: { id: "m1", naam: "Partijen", ouderId: null, volgorde: 1 } },
    plaatsing: { "el::diagram05::e_persoon": "m1", "diagram05::d_basis": "m1" },
  },
  profielen: {
    diagram05: {
      diagramTypeId: "canoniek-uml",
      elements: {
        e_persoon: { id: "e_persoon", naam: "Persoon", elementType: "entiteit", compartimenten: [], data: {} },
        e_adres: { id: "e_adres", naam: "Adres", elementType: "entiteit", compartimenten: [], data: {} },
      },
      diagrams: { d_basis: { id: "d_basis", naam: "Basis", diagramType: "canoniek-uml", nodes: [{ elementId: "e_persoon", position: { x: 40, y: 40 } }], edges: [] } },
    },
  },
};

async function openBeheer(page) {
  await page.locator('[data-tour="menu-project"]').first().click();
  await page.getByText("Gebruikte projecten…").first().click();
}

test("een project uit een bestand gebruiken, ernaar verwijzen in een eigenschap, en weer loslaten", async ({ page }) => {
  test.setTimeout(120_000);
  await openStudio(page);
  // Het canonieke model is in het werkproject leeg (en blijft dat).
  await zetModel(page, { profielId: "diagram05", diagramId: "d_leeg", diagramNaam: "Leeg", open: false, elementen: [] });
  await zetModel(page, { profielId: "bpmnMotor05", diagramId: "d_proces", diagramNaam: "Oppakken", elementen: [
    { id: "t1", naam: "Toets", type: "taak", pos: { x: 300, y: 600 } },
    { id: "do1", naam: "Aanvrager", type: "data-object", pos: { x: 320, y: 420 } },
    { id: "a1", type: "data-associatie", source: "do1", target: "t1" },
  ] });
  await wachtOpNode(page, "do1");
  await expect(page.getByTestId("gebruikte-projecten")).toHaveCount(0);

  // 1. Gaan gebruiken, uit een bestand.
  await openBeheer(page);
  const dialoog = page.locator(".studio-dialoog");
  await expect(dialoog).toContainText("gebruikt nog geen ander project");
  await dialoog.locator("select").selectOption("bestand");
  const chooser = page.waitForEvent("filechooser");
  await dialoog.getByRole("button", { name: "Verder", exact: true }).click();
  await (await chooser).setFiles({ name: "basis.studio-project.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(BASIS), "utf8") });

  const sectie = page.getByTestId("gebruikte-projecten");
  await expect(sectie).toBeVisible();
  const wortel = sectie.getByTestId("gebruikt-project");
  await expect(wortel).toHaveAttribute("data-status", "geladen");
  await expect(wortel).toContainText("🔒 Basisdomein");
  expect(await inModelleren(page, "return ms.getState().gebruikt;")).toEqual({ "basis-proef": { id: "basis-proef", naam: "Basisdomein", concept: true, bron: "bestand" } });

  // De boom van het gebruikte project: de map, en daarin het element en het diagram; Adres hangt los.
  await wortel.click();
  await expect(sectie.getByTestId("gebruikt-element")).toHaveCount(1);
  await expect(sectie.getByTestId("gebruikt-element")).toHaveAttribute("data-verwijzing", "@basis-proef::diagram05::e_adres");
  await sectie.getByTestId("gebruikt-map").click();
  await expect(sectie.getByTestId("gebruikt-element")).toHaveCount(2);
  await expect(sectie.getByTestId("gebruikt-diagram")).toContainText("Basis");
  // Niets gekopieerd: het werkproject heeft geen entiteiten.
  expect(await inStore(page, "diagram05", "return Object.keys(store.getState().elements);")).toEqual([]);

  // 2. Verwijzen: het type van het data-object uit het gebruikte project.
  await node(page, "do1").click({ position: { x: 24, y: 14 } });
  const kiezer = page.getByTestId("element-verwijzing-type");
  await expect(kiezer).toBeVisible();
  await page.getByTestId("element-verwijzing-project-type").selectOption("basis-proef");
  await kiezer.locator('select[title="profiel"]').selectOption("diagram05");
  await kiezer.locator("select").nth(2).selectOption("e_persoon");
  const type = () => inStore(page, "bpmnMotor05", "return store.getState().elements.do1.data.type;");
  await expect.poll(type).toEqual({ projectId: "basis-proef", profielId: "diagram05", elementId: "e_persoon" });
  expect(await inStore(page, "diagram05", "return Object.keys(store.getState().elements);")).toEqual([]);

  // De regel reist mee in het werkbestand.
  await page.locator('[data-tour="menu-project"]').first().click();
  await page.getByText("Projectinformatie…").first().click();
  await expect(page.locator(".studio-dialoog")).toContainText("Basisdomein (laatste stand) — geladen, 2 elementen");
  await page.locator(".studio-dialoog").getByRole("button", { name: "OK" }).click();

  // 3. Niet meer gebruiken: de regel en de sectie zijn weg, de verwijzing blijft staan.
  await openBeheer(page);
  await expect(page.locator(".studio-dialoog")).toContainText("• Basisdomein (laatste stand) — geladen, 2 elementen");
  await page.locator(".studio-dialoog").locator("select").selectOption("weg:basis-proef");
  await page.locator(".studio-dialoog").getByRole("button", { name: "Verder", exact: true }).click();
  await page.locator(".studio-dialoog").getByRole("button", { name: "Niet meer gebruiken", exact: true }).click();
  await expect(page.getByTestId("gebruikte-projecten")).toHaveCount(0);
  expect(await inModelleren(page, "return ms.getState().gebruikt;")).toEqual({});
  expect(await type()).toEqual({ projectId: "basis-proef", profielId: "diagram05", elementId: "e_persoon" });
  // De kiezer toont het project dan als niet geladen.
  await node(page, "do1").click({ position: { x: 24, y: 14 } });
  await expect(page.getByTestId("element-verwijzing-project-type").locator("option:checked")).toContainText("niet geladen");
});

// Fase 3 (11-12): een element uit een gebruikt project op een eigen diagram, als verwijzing.
test("een element uit een gebruikt project naar een eigen diagram slepen: verwijzing, alleen-lezen, relatie ernaartoe", async ({ page }) => {
  test.setTimeout(120_000);
  await openStudio(page);
  await zetModel(page, { profielId: "diagram05", diagramId: "d_eigen", diagramNaam: "Parkeren", elementen: [
    { id: "e_aanvraag", naam: "Aanvraag", type: "entiteit", pos: { x: 120, y: 360 } },
  ] });
  await wachtOpNode(page, "e_aanvraag");

  await openBeheer(page);
  const dialoog = page.locator(".studio-dialoog");
  await dialoog.locator("select").selectOption("bestand");
  const chooser = page.waitForEvent("filechooser");
  await dialoog.getByRole("button", { name: "Verder", exact: true }).click();
  await (await chooser).setFiles({ name: "basis.studio-project.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(BASIS), "utf8") });
  const sectie = page.getByTestId("gebruikte-projecten");
  await sectie.getByTestId("gebruikt-project").click();
  await sectie.getByTestId("gebruikt-map").click();
  const persoon = sectie.locator('[data-verwijzing="@basis-proef::diagram05::e_persoon"]');
  await expect(persoon).toBeVisible();

  // Slepen naar het canvas: een knoop met de verwijzing als id, getekend als entiteit, met het slotje.
  await sleepNaar(page, persoon, page.locator(".react-flow__pane"), { x: 520, y: 420 });
  const VID = "@basis-proef::diagram05::e_persoon";
  const knoop = page.locator(`.react-flow__node[data-id="${VID}"]`);
  await expect(knoop).toBeVisible();
  await expect(knoop).toContainText("Persoon");
  await expect(knoop.getByTestId("node-vreemd")).toContainText("🔒 Basisdomein");
  // In het werkproject staat alleen de verwijzing op het diagram; het element is niet gekopieerd.
  expect(await inStore(page, "diagram05", "return Object.keys(store.getState().elements);")).toEqual(["e_aanvraag"]);
  expect(await inStore(page, "diagram05", "return store.getState().diagrams.d_eigen.nodes.map((n) => n.elementId);")).toEqual(["e_aanvraag", VID]);

  // De inspector: alleen-lezen, met het project.
  const paneel = page.getByTestId("gebruikt-element-paneel");
  await expect(paneel).toBeVisible();
  await expect(paneel).toContainText("Persoon");
  await expect(paneel).toContainText("Basisdomein");
  await expect(paneel).toContainText("Je kunt het hier niet wijzigen");

  // Nog een keer slepen zet het er niet dubbel op.
  await sleepNaar(page, persoon, page.locator(".react-flow__pane"), { x: 700, y: 520 });
  expect(await inStore(page, "diagram05", "return store.getState().diagrams.d_eigen.nodes.length;")).toBe(2);

  // Een relatie tekenen van een eigen element naar het gebruikte element: ze is van het
  // werkproject, met de verwijzing als uiteinde. De verbindingsregels van de taal gelden gewoon.
  const eigen = await node(page, "e_aanvraag").boundingBox();
  await page.mouse.click(eigen.x + 30, eigen.y + 12);
  const greep = await node(page, "e_aanvraag").locator('.react-flow__handle[data-handleid="source-right"]').boundingBox();
  const doel = await knoop.boundingBox();
  await page.mouse.move(greep.x + greep.width / 2, greep.y + greep.height / 2);
  await page.mouse.down();
  await page.mouse.move(doel.x + doel.width / 2, doel.y + doel.height / 2, { steps: 14 });
  await page.mouse.up();
  // De taal biedt haar eigen relatietypen aan (hier: Relatie of Generalisatie).
  await expect(page.getByText("Aanvraag → Persoon")).toBeVisible();
  await page.locator(".dc-contextmenu").getByRole("button", { name: "REL Relatie" }).click();
  const relaties = () => inStore(page, "diagram05", "return Object.values(store.getState().elements).filter((e) => e.source).map((e) => [e.elementType, e.source, e.target]);");
  await expect.poll(relaties).toEqual([["relatie", "e_aanvraag", VID]]);
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);

  // Haal van dit diagram: de knoop is weg, het gebruikte project is onaangeroerd.
  await knoop.click({ position: { x: 20, y: 10 } });
  await page.getByTestId("gebruikt-van-diagram").click();
  await expect(knoop).toHaveCount(0);
  await expect(sectie.getByTestId("gebruikt-element")).toHaveCount(2);
});

// Fase 4 (11-12): een uitgebrachte versie gebruiken (gepind), alleen de index laden, elementen op
// verzoek, en bijwerken naar een nieuwere versie met een overzicht. De server is nagebootst met de
// afgesproken routes (plan §16); de echte server volgt.
test("een uitgebrachte versie gebruiken: index eerst, elementen op verzoek, bijwerken met overzicht", async ({ page }) => {
  test.setTimeout(120_000);
  const elementen = BASIS.profielen.diagram05.elements;
  const indexVan = (versie, extra = []) => ({
    formaat: 1, lijn: "basis-proef", versie, naam: "Basisdomein",
    mappen: BASIS.structuur.mappen,
    elementen: [
      { profielId: "diagram05", id: "e_persoon", naam: versie === "1.1.0" ? "Natuurlijk persoon" : "Persoon", elementType: "entiteit", mapId: "m1" },
      ...(versie === "1.0.0" ? [{ profielId: "diagram05", id: "e_adres", naam: "Adres", elementType: "entiteit", mapId: null }] : []),
      ...extra,
    ],
    diagrammen: [{ profielId: "diagram05", id: "d_basis", naam: "Basis", mapId: "m1" }],
  });
  const verzoeken = [];
  await openStudio(page);
  await page.route("**/api/studio/projecten", (r) => r.fulfill({ json: [{ id: "basis-proef", naam: "Basisdomein", recht: "lezen", versie: 3 }] }));
  await page.route("**/api/studio/centraal/model/basis-proef", (r) => r.fulfill({ json: { lijn: "basis-proef", naam: "Basisdomein", versies: [{ versie: "1.0.0", notitie: "eerste" }, { versie: "1.1.0", notitie: "persoon hernoemd" }] } }));
  await page.route(/\/api\/studio\/centraal\/model\/basis-proef\/([\d.]+)\/index$/, (r) => {
    const versie = r.request().url().match(/\/([\d.]+)\/index$/)[1];
    verzoeken.push(`index ${versie}`);
    return r.fulfill({ json: indexVan(versie) });
  });
  await page.route(/\/api\/studio\/centraal\/model\/basis-proef\/([\d.]+)\/elementen$/, (r) => {
    const ids = r.request().postDataJSON().ids;
    verzoeken.push(`elementen ${ids.join(",")}`);
    return r.fulfill({ json: { elementen: Object.fromEntries(ids.map((s) => [s, elementen[s.split("::")[1]]]).filter(([, e]) => e)) } });
  });
  await zetModel(page, { profielId: "diagram05", diagramId: "d_eigen", diagramNaam: "Parkeren", elementen: [
    { id: "e_aanvraag", naam: "Aanvraag", type: "entiteit", pos: { x: 120, y: 360 } },
  ] });
  await wachtOpNode(page, "e_aanvraag");

  // Gebruiken: project kiezen, dan versie 1.0.0 (niet de nieuwste).
  await openBeheer(page);
  const dialoog = page.locator(".studio-dialoog");
  await dialoog.locator("select").selectOption("versie");
  await dialoog.getByRole("button", { name: "Verder", exact: true }).click();
  await dialoog.locator("select").selectOption("basis-proef");
  await dialoog.getByRole("button", { name: "Verder", exact: true }).click();
  await expect(dialoog).toContainText("blijft op deze versie tot je zelf bijwerkt");
  await dialoog.locator("select").selectOption("1.0.0");
  await dialoog.getByRole("button", { name: "Gebruiken", exact: true }).click();

  const sectie = page.getByTestId("gebruikte-projecten");
  await expect(sectie.getByTestId("gebruikt-versie")).toHaveText(" 1.0.0");
  await expect(sectie.getByTestId("gebruikt-nieuwer")).toContainText("1.1.0");
  expect(await inModelleren(page, "return ms.getState().gebruikt['basis-proef'];")).toEqual({ id: "basis-proef", naam: "Basisdomein", lijn: "basis-proef", versie: "1.0.0", bron: "centraal" });
  expect(verzoeken).toEqual(["index 1.0.0"]);

  // De boom komt uit de index; slepen naar het diagram haalt alleen dat element op.
  await sectie.getByTestId("gebruikt-project").click();
  await sectie.getByTestId("gebruikt-map").click();
  await expect(sectie.getByTestId("gebruikt-element")).toHaveCount(2);
  await sleepNaar(page, sectie.locator('[data-verwijzing="@basis-proef::diagram05::e_persoon"]'), page.locator(".react-flow__pane"), { x: 520, y: 420 });
  const knoop = page.locator('.react-flow__node[data-id="@basis-proef::diagram05::e_persoon"]');
  await expect(knoop).toContainText("Persoon");
  expect(verzoeken).toEqual(["index 1.0.0", "elementen diagram05::e_persoon"]);

  // Bijwerken naar 1.1.0: het overzicht noemt wat er verandert en wat in gebruik is.
  await openBeheer(page);
  await page.locator(".studio-dialoog").locator("select").selectOption("bij:basis-proef");
  await page.locator(".studio-dialoog").getByRole("button", { name: "Verder", exact: true }).click();
  const overzicht = page.locator(".studio-dialoog");
  await expect(overzicht).toContainText("Basisdomein: 1.0.0 → 1.1.0.");
  await expect(overzicht).toContainText("Nieuw: 0, gewijzigd: 1, verdwenen: 1.");
  await expect(overzicht).toContainText("Natuurlijk persoon (naam Persoon → Natuurlijk persoon)");
  await expect(overzicht).toContainText("Adres");
  await overzicht.getByRole("button", { name: "Gebruik 1.1.0", exact: true }).click();
  await expect(sectie.getByTestId("gebruikt-versie")).toHaveText(" 1.1.0");
  await expect(sectie.getByTestId("gebruikt-nieuwer")).toHaveCount(0);
  expect(await inModelleren(page, "return ms.getState().gebruikt['basis-proef'].versie;")).toBe("1.1.0");
  // De nieuwe versie: opnieuw de index, en het element op het diagram opnieuw opgehaald.
  await expect.poll(() => verzoeken.slice(2)).toEqual(expect.arrayContaining(["index 1.1.0", "elementen diagram05::e_persoon"]));
});

test("een diagram uit een gebruikte versie bekijken: vanuit de boom en via een verwijzing (12-12)", async ({ page }) => {
  test.setTimeout(120_000);
  const verzoeken = [];
  await openStudio(page);
  await page.route("**/api/studio/projecten", (r) => r.fulfill({ json: [{ id: "basis-proef", naam: "Basisdomein", recht: "lezen", versie: 3 }] }));
  await page.route("**/api/studio/centraal/model/basis-proef", (r) => r.fulfill({ json: { lijn: "basis-proef", naam: "Basisdomein", versies: [{ versie: "1.0.0", notitie: "eerste" }] } }));
  await page.route(/\/api\/studio\/centraal\/model\/basis-proef\/1\.0\.0\/index$/, (r) => {
    verzoeken.push("index");
    return r.fulfill({ json: {
      formaat: 1, lijn: "basis-proef", versie: "1.0.0", naam: "Basisdomein", mappen: BASIS.structuur.mappen,
      elementen: [{ profielId: "diagram05", id: "e_persoon", naam: "Persoon", elementType: "entiteit", mapId: "m1" }],
      diagrammen: [{ profielId: "diagram05", id: "d_basis", naam: "Basis", mapId: "m1" }],
    } });
  });
  // De hele uitgave: het werkbestand zoals het werd uitgebracht.
  await page.route(/\/api\/studio\/centraal\/model\/basis-proef\/1\.0\.0$/, (r) => {
    verzoeken.push("uitgave");
    return r.fulfill({ json: { versie: "1.0.0", inhoud: BASIS, lijnNaam: "Basisdomein", index: {} } });
  });
  await zetModel(page, { profielId: "diagram05", diagramId: "d_eigen", diagramNaam: "Parkeren", elementen: [
    { id: "e_aanvraag", naam: "Aanvraag", type: "entiteit", pos: { x: 120, y: 360 } },
  ] });
  await wachtOpNode(page, "e_aanvraag");

  await openBeheer(page);
  const dialoog = page.locator(".studio-dialoog");
  await dialoog.locator("select").selectOption("versie");
  await dialoog.getByRole("button", { name: "Verder", exact: true }).click();
  await dialoog.locator("select").selectOption("basis-proef");
  await dialoog.getByRole("button", { name: "Verder", exact: true }).click();
  await dialoog.locator("select").selectOption("1.0.0");
  await dialoog.getByRole("button", { name: "Gebruiken", exact: true }).click();
  const sectie = page.getByTestId("gebruikte-projecten");
  await expect(sectie.getByTestId("gebruikt-versie")).toHaveText(" 1.0.0");
  expect(verzoeken).toEqual(["index"]);

  // 1. Vanuit de boom: klikken opent het venster; de inhoud komt uit de hele uitgave.
  await sectie.getByTestId("gebruikt-project").click();
  await sectie.getByTestId("gebruikt-map").click();
  await sectie.getByTestId("gebruikt-diagram").click();
  const venster = page.getByTestId("gebruikt-diagram-venster");
  await expect(venster).toBeVisible();
  await expect(venster.getByTestId("gebruikt-diagram-naam")).toContainText("Basis");
  await expect(venster).toContainText("Basisdomein 1.0.0");
  await expect(venster.getByTestId("gebruikt-diagram-svg").locator("svg")).toContainText("Persoon");
  expect(verzoeken).toEqual(["index", "uitgave"]);
  await page.keyboard.press("Escape");
  await expect(venster).toHaveCount(0);

  // 2. Een verwijzing van een eigen element naar dat diagram: de keuzelijst kent het, ↗ opent het.
  await node(page, "e_aanvraag").click();
  const kiezer = page.getByTestId("diagram-verwijzing-verwijstNaar");
  await kiezer.locator("select").selectOption("@basis-proef::diagram05::d_basis");
  expect(await inStore(page, "diagram05", "return store.getState().elements.e_aanvraag.data.verwijstNaar;")).toEqual({ projectId: "basis-proef", profielId: "diagram05", diagramId: "d_basis" });
  await kiezer.getByRole("button", { name: "↗" }).click();
  await expect(venster.getByTestId("gebruikt-diagram-svg").locator("svg")).toContainText("Persoon");
  expect(verzoeken).toEqual(["index", "uitgave"]);
  await venster.getByTestId("gebruikt-diagram-sluit").click();
  await expect(venster).toHaveCount(0);
});
