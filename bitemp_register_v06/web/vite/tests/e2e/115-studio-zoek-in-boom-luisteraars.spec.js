// Studio — "Zoek in projectboom" loopt één keer per verzoek, ook na veel hertekeningen van de boom
// (17-12: er kwam bij elke hertekening een luisteraar bij).
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inModelleren } from "./helpers/studio.js";

test("zoek in projectboom: na tien hertekeningen nog steeds één keer", async ({ page }) => {
  const meldingen = [];
  page.on("console", (m) => /final argument/.test(m.text()) && meldingen.push(m.text()));
  await openStudio(page);
  await zetModel(page, { profielId: "diagram05", diagramId: "d1", diagramNaam: "D", elementen: [{ id: "e1", naam: "Persoon", type: "entiteit", pos: { x: 200, y: 200 } }] });
  const map = await inModelleren(page, 'const m = ms.getState().nieuweMap("Map"); ms.getState().plaatsMeerdere(["el::diagram05::e1"], m); return m;');
  const keren = await page.evaluate(async (map) => {
    const basis = location.origin + "/viz/react/src/studio/";
    const { useModellerenStore } = await import(basis + "activities/modellerenActivity.jsx");
    const { menuBus } = await import(basis + "menuBus.js");
    const ms = () => useModellerenStore.getState();
    const wacht = () => new Promise((r) => setTimeout(r, 30));
    for (let i = 0; i < 10; i++) { ms().toggleMap(map); ms().selecteerMap(i % 2 ? map : null); await wacht(); }
    let n = 0;
    const flits = ms().flits;
    useModellerenStore.setState({ flits: (...a) => { n += 1; return flits(...a); } });
    menuBus.emit("studio:zoek-in-boom", { profielId: "diagram05", elementId: "e1" });
    await wacht();
    useModellerenStore.setState({ flits });
    return n;
  }, map);
  expect(keren).toBe(1);
  expect(meldingen).toEqual([]);
});
