// Studio — stempels: wie maakte en wie wijzigde (Stempel, besluiten Mark 12-12-2026). Lokaal, zonder
// server en zonder inlog: de Studio zet een voorlopige stempel met alleen een tijdstip. De inspector
// toont hem; schuiven op het diagram telt niet, een element erbij wel.
import { test, expect } from "@playwright/test";
import { openStudio, zetModel, inStore, node } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const P = "puurUml05";
const MODEL = [
  { id: "a", naam: "A", type: "klasse", pos: { x: 120, y: 320 } },
  { id: "b", naam: "B", type: "klasse", pos: { x: 460, y: 320 } },
];

test("een element maken en wijzigen geeft stempels, de inspector toont ze", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: P, diagramId: "d_s", diagramNaam: "Stempels", elementen: MODEL });
  const a = () => inStore(page, P, "const e = store.getState().elements.a; return { aangemaakt: e.aangemaakt || null, gewijzigd: e.gewijzigd || null };");
  const eerst = await a();
  expect(eerst.aangemaakt?.tijdstip).toBeTruthy();
  expect(eerst.aangemaakt.door).toBe("");
  expect(eerst.gewijzigd).toBeNull();

  await inStore(page, P, "store.getState().updateElement('a', { naam: 'Andere naam' });");
  expect((await a()).gewijzigd?.tijdstip).toBeTruthy();

  await node(page, "a").click();
  await expect(page.getByTestId("stempel-aangemaakt")).toContainText("Aangemaakt op ");
  await expect(page.getByTestId("stempel-gewijzigd")).toContainText("Laatst gewijzigd op ");
});

test("schuiven en kleur tellen niet; een element erbij maakt het diagram gewijzigd", async ({ page }) => {
  await openStudio(page);
  await zetModel(page, { profielId: P, diagramId: "d_t", diagramNaam: "Schuiven", elementen: MODEL });
  // Een herkenbare oude stempel (een setState buiten een handeling zet zelf geen stempel).
  const OUD = { door: "oud", tijdstip: "2000-01-01T00:00:00.000Z" };
  await inStore(page, P, "store.setState((s) => ({ diagrams: { ...s.diagrams, d_t: { ...s.diagrams.d_t, gewijzigd: arg } } }));", OUD);
  const diagramStempel = () => inStore(page, P, "return store.getState().diagrams.d_t.gewijzigd || null;");
  expect(await diagramStempel()).toEqual(OUD);

  // Schuiven met de muis.
  const box = await node(page, "a").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => inStore(page, P, "return store.getState().diagrams.d_t.nodes.find((n) => n.elementId === 'a').position.x;")).not.toBe(120);
  expect(await diagramStempel(), "schuiven: geen nieuwe stempel").toEqual(OUD);

  await inStore(page, P, "store.getState().updateElement('b', { data: { kleur: '#ff0000' } });");
  expect(await inStore(page, P, "return store.getState().elements.b.gewijzigd || null;"), "kleur: geen stempel").toBeNull();

  await inStore(page, P, "store.getState().addElement({ id: 'c', naam: 'C', elementType: 'klasse', data: {}, compartimenten: [] }); store.getState().addElementToDiagram('d_t', 'c', { x: 300, y: 520 });");
  const na = await diagramStempel();
  expect(na.door).toBe("");
  expect(na.tijdstip > OUD.tijdstip).toBe(true);
});
