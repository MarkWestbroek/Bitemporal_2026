// @ts-check
// Het ADR-profiel (BACKLOG ADR-1; MADR): een besluit als kaart (nummer links, status rechts boven
// de naam; het besluit afgekapt met …), betrokkenen, beslisfactoren en gevolgen als regels in een
// compartiment, de lijnen kiest en vervangt, en de taal in de set Architectuur.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, node, wachtOpNode } from "./helpers/studio.js";

const LANG =
  "We leggen architectuurbeslissingen vast in de vorm van MADR en houden daarbij de overwogen opties bij als eigen elementen, zodat ze in meer besluiten kunnen terugkomen en we later kunnen zien waarom iets is afgewezen en door wie dat toen is besloten. EINDE-VAN-DE-TEKST";

const veld = (naam, fieldType, data = {}) => ({ naam, fieldType, data });

const MODEL = {
  profielId: "adr05",
  diagramId: "d_adr",
  diagramNaam: "Besluiten",
  elementen: [
    {
      id: "b15",
      naam: "MADR als formaat voor ADR's",
      type: "besluit",
      pos: { x: 60, y: 200 },
      data: { nummer: "ADR-0015", status: "aanvaard", datum: "2026-12-03", besluit: LANG, context: "Staat niet op de kaart." },
      compartimenten: [
        { compartmentType: "betrokkenen", velden: [veld("Mark", "betrokkene", { typeLabel: "beslisser" }), veld("M2", "betrokkene", { typeLabel: "geraadpleegd" })] },
        { compartmentType: "beslisfactoren", velden: [veld("bekend sjabloon", "beslisfactor"), veld("past op wat we hebben", "beslisfactor")] },
        { compartmentType: "gevolgen", velden: [veld("De veertien bestaande besluiten moeten worden aangevuld met de overwogen opties", "gevolg", { typeLabel: "slecht" }), veld("opties zijn herbruikbaar", "gevolg", { typeLabel: "goed" })] },
      ],
    },
    { id: "b14", naam: "Oud besluit", type: "besluit", pos: { x: 60, y: 560 }, data: { nummer: "ADR-0014", status: "vervangen" } },
    { id: "o1", naam: "MADR", type: "optie", pos: { x: 480, y: 200 }, compartimenten: [{ compartmentType: "voordelen", velden: [veld("superset van wat we hebben", "argument")] }, { compartmentType: "nadelen", velden: [veld("meer velden", "argument")] }] },
    { id: "o2", naam: "Nygard", type: "optie", pos: { x: 480, y: 400 }, data: {} },
    { id: "r1", naam: "", type: "kiest", source: "b15", target: "o1", pos: { x: 0, y: 0 } },
    { id: "r2", naam: "", type: "overweegt", source: "b15", target: "o2", pos: { x: 0, y: 0 } },
    { id: "r3", naam: "", type: "vervangt", source: "b15", target: "b14", pos: { x: 0, y: 0 } },
  ],
};

test.use({ viewport: { width: 1440, height: 1000 } });

test.describe("Besluiten (ADR)", () => {
  test("de kaart: nummer links en status rechts boven de naam, het besluit afgekapt, regels in compartimenten", async ({ page }) => {
    await openStudio(page);
    await zetModel(page, MODEL);
    await wachtOpNode(page, "b15");
    const kaart = node(page, "b15");
    const y = async (tekst) => (await kaart.locator("text", { hasText: tekst }).first().boundingBox()).y;
    const x = async (tekst) => (await kaart.locator("text", { hasText: tekst }).first().boundingBox()).x;
    // Nummer en status staan op één regel boven de naam; het nummer links van de status.
    expect(await y("ADR-0015")).toBeLessThan(await y("MADR als formaat"));
    expect(Math.abs((await y("ADR-0015")) - (await y("aanvaard")))).toBeLessThan(6);
    expect(await x("ADR-0015")).toBeLessThan(await x("2026-12-03"));
    expect(await x("2026-12-03")).toBeLessThan(await x("aanvaard"));
    await expect(kaart).not.toContainText("«besluit»");
    // Het besluit is afgekapt; de volledige tekst staat als hint (title) op de regel.
    await expect(kaart.locator("text", { hasText: "EINDE-VAN-DE-TEKST" })).toHaveCount(0);
    await expect(kaart.locator("title", { hasText: "EINDE-VAN-DE-TEKST" })).toHaveCount(1);
    await expect(kaart).not.toContainText("Staat niet op de kaart");
    // De compartimenten, met de rol en de soort rechts.
    for (const t of ["BETROKKENEN", "BESLISFACTOREN", "GEVOLGEN", "Mark", "beslisser", "bekend sjabloon", "opties zijn herbruikbaar", "goed"]) {
      await expect(kaart.locator("text", { hasText: new RegExp(t, "i") }).first()).toBeVisible();
    }
    // Een te lang gevolg eindigt op … en staat voluit in de hint.
    await expect(kaart.locator("title", { hasText: "aangevuld met de overwogen opties" })).toHaveCount(1);
    await expect(node(page, "o1")).toContainText("superset van wat we hebben");
    await expect(node(page, "o1")).toContainText("meer velden");
    await expect(page.locator(".react-flow__edge")).toHaveCount(3);
    await expect(page.locator(".react-flow")).toContainText("kiest");
    await expect(page.locator(".react-flow")).toContainText("vervangt");
  });

  test("de taal staat in de set Architectuur", async ({ page }) => {
    await openStudio(page);
    const sets = await page.evaluate(async () => {
      const m = await import(location.origin + "/viz/react/src/studio/profielsets.js");
      return m.setsVan("adr05");
    });
    expect(sets).toEqual(["architectuur"]);
  });
});
