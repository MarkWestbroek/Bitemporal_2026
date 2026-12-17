// Studio — een kruisverband op een beslisregel (17-12, dienstenmodule 5a): de lijst Alle
// kruisverbanden noemt de regel en zegt het als hij weg is of veranderde; de matrixcel toont +1.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, kiesActiviteit } from "./helpers/studio.js";

test.use({ viewport: { width: 1500, height: 900 } });

test("verband op een beslisregel: regel genoemd, gewijzigd en los zichtbaar", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: "dmnDrd05", diagramId: "d_drd", diagramNaam: "Tarief", elementen: [{ id: "top", naam: "Tarief", type: "decision", pos: { x: 300, y: 200 } }] });
  const zet = (uitkomst, rules = null) =>
    page.evaluate(async ({ uitkomst, rules }) => {
      const basis = location.origin + "/viz/react/src/studio/";
      const { getProfieltype } = await import(basis + "profieltypeRegistry.js");
      const s = getProfieltype("dmnDrd05").useStore.getState();
      s.updateElementen({ top: { data: { beslistabel: { naam: "Tarief", hitPolicy: "FIRST", inputs: [{ id: "i1", naam: "leeftijd" }], outputs: [{ id: "o1", naam: "tarief", adhoc: true }],
        rules: rules || [{ id: "r1", inputEntries: { i1: "< 18" }, outputEntries: { o1: uitkomst } }] } } } });
    }, { uitkomst, rules });
  await zet("5");
  await page.evaluate(async () => {
    const basis = location.origin + "/viz/react/src/studio/";
    const { getProfieltype } = await import(basis + "profieltypeRegistry.js");
    const { useKruisStore } = await import(basis + "activities/koppelingenActivity.jsx");
    const { vindDeel } = await import(basis + "koppelDeel.js");
    const archi = getProfieltype("archimate05").useStore.getState();
    archi.addElement({ id: "art", naam: "Awb 4:13", elementType: "constraint", data: {}, compartimenten: [] });
    const top = getProfieltype("dmnDrd05").useStore.getState().elements.top;
    const k = useKruisStore.getState();
    k.legLink({ profielId: "dmnDrd05", elementId: "top", deel: vindDeel(top, "r1").deel }, { profielId: "archimate05", elementId: "art" }, "komt voort uit");
    k.zetKeuze({ bronId: "dmnDrd05", doelId: "archimate05", weergave: "matrix" });
  });
  await kiesActiviteit(page, "koppelingen");
  await expect(page.getByTestId("koppeling-delen")).toHaveText("+1");
  const regel = page.getByTitle(/komt voort uit Awb 4:13$/);
  await expect(regel).toHaveAttribute("title", 'Tarief · regel "leeftijd < 18 → 5" komt voort uit Awb 4:13');
  await zet("6");
  await kiesActiviteit(page, "modelleren"); // opnieuw openen leest de stand van nu
  await kiesActiviteit(page, "koppelingen");
  await expect(regel).toHaveAttribute("title", /gewijzigd; bij het koppelen: "leeftijd < 18 → 5"/);
  await zet("", []);
  await kiesActiviteit(page, "modelleren");
  await kiesActiviteit(page, "koppelingen");
  await expect(regel).toHaveAttribute("title", /los: bestaat niet meer/);
});
