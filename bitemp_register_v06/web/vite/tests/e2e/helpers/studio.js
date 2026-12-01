// helpers/studio.js — gedeelde opzet voor de Studio-regressietests (2026-10-13).
//
// Draaien (eigen dev-server op 5175, API niet nodig — alles wordt gemockt):
//   VITE_PRESERVE_SYMLINKS=1 npx vite --port 5175 --strictPort --host   (in een worktree)
//   PLAYWRIGHT_BASE_URL=http://localhost:5175 PLAYWRIGHT_API_URL=http://127.0.0.1:9 \
//     npx playwright test tests/e2e/1*-studio-*.spec.js
// PLAYWRIGHT_API_URL naar een dode poort laat global-setup de login overslaan.
//
// De tests vullen de profiel-stores via een dynamische import van de modules
// (zelfde instanties als de app, zolang de dev-server niet tussendoor een HMR-
// wijziging kreeg). Elke test heeft een eigen browsercontext, dus een schone
// localStorage.

/** Mock de API (ingelogde editor, verder 404) en open Modelleren in de Studio. */
export async function openStudio(page, { tour = false } = {}) {
  // De rondleiding start bij een eerste bezoek vanzelf; in de tests alleen als erom gevraagd.
  if (!tour) await page.addInitScript(() => localStorage.setItem("studio05-tour-v1", "gezien"));
  await page.route("**/api/auth/status", (r) => r.fulfill({ json: { auth_enabled: true, ingelogd: true, gebruikersnaam: "test", rol: "editor" } }));
  await page.route("**/api/**", (r) => r.fulfill({ status: 404, json: { error: "mock" } }));
  await page.goto("/viz/react/studio/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".studio-activitybar", { timeout: 60_000 });
  const m = page.locator(".studio-activitybar [title^='Modelleren']").first();
  if (await m.count()) await m.click().catch(() => {});
}

/**
 * Zet een model in een profiel en open (optioneel) het diagram.
 * elementen: [{ id, naam, type, data?, compartimenten?, source?, target?, pos?, size?, gedaante? }]
 * Elementen met `pos` komen op het diagram.
 */
export async function zetModel(page, { profielId, diagramId, diagramNaam = "Test", elementen = [], open = true, zoom = 1 }) {
  await page.evaluate(
    async ({ profielId, diagramId, diagramNaam, elementen, open, zoom }) => {
      const base = location.origin + "/viz/react/";
      const reg = await import(base + "src/studio/profieltypeRegistry.js");
      const { menuBus } = await import(base + "src/studio/menuBus.js");
      let p = null;
      for (let i = 0; i < 150 && !p; i++) {
        p = reg.getProfieltype(profielId);
        if (!p) await new Promise((r) => setTimeout(r, 100));
      }
      const s = p.useStore.getState();
      if (diagramId) s.addDiagram({ id: diagramId, naam: diagramNaam, diagramType: p.descriptor.id });
      for (const e of elementen) {
        s.addElement({ id: e.id, naam: e.naam ?? "", elementType: e.type, data: e.data || {}, compartimenten: e.compartimenten || [], ...(e.source ? { source: e.source, target: e.target } : {}) });
      }
      for (const e of elementen) {
        if (!diagramId || !e.pos) continue;
        s.addElementToDiagram(diagramId, e.id, e.pos);
        if (e.size) s.updateNodeSize(diagramId, e.id, e.size);
      }
      const gedaanten = elementen.filter((e) => e.gedaante && diagramId);
      if (gedaanten.length) {
        p.useStore.setState((st) => ({
          diagrams: { ...st.diagrams, [diagramId]: { ...st.diagrams[diagramId], nodes: st.diagrams[diagramId].nodes.map((n) => {
            const g = gedaanten.find((e) => e.id === n.elementId);
            return g ? { ...n, gedaante: g.gedaante } : n;
          }) } },
        }));
      }
      if (diagramId) {
        s.updateDiagramViewport(diagramId, { x: 0, y: 0, zoom });
        s.setActiefDiagram(diagramId);
        if (open) menuBus.emit("studio:open-diagram", { profielId, diagramId });
      }
      window.__stores = window.__stores || {};
      window.__stores[profielId] = p.useStore;
    },
    { profielId, diagramId, diagramNaam, elementen, open, zoom }
  );
}

/** Voer `fn(store)` uit in de pagina op de store van een profiel (fn als string-body). */
export async function inStore(page, profielId, fn, arg = null) {
  return page.evaluate(({ profielId, body, arg }) => new Function("store", "arg", body)(window.__stores[profielId], arg), { profielId, body: fn, arg });
}

/** De Modelleren-store (projectboom, selectie, mappen). */
export async function inModelleren(page, body, arg = null) {
  const pad = MODELLEREN;
  await laadModule(page, pad);
  return page.evaluate(({ body, arg, pad }) => new Function("ms", "arg", body)(window.__e2eModules[pad].useModellerenStore, arg), { body, arg, pad });
}

/**
 * Laad een module van de app met een echt module-script en bewaar haar op `window.__e2eModules`.
 *
 * Waarom niet `await import(...)` binnen `page.evaluate`: Chromium ruimt die lopende belofte af en
 * toe op voordat ze klaar is ("Promise was collected"), en Playwright meldt dat als "Execution
 * context was destroyed, most likely because of a navigation", terwijl er niets navigeert.
 * Gemeten op 01-12-2026 met specs 35 en 61: 10 keer in 128 tests met de import in evaluate, 0 keer
 * met een module-script. De belofte op `window` bewaren hielp niet (9 in 128).
 */
export async function laadModule(page, pad) {
  if (await page.evaluate((pad) => !!window.__e2eModules?.[pad], pad)) return;
  await page.addScriptTag({ type: "module", content: `import * as m from ${JSON.stringify(pad)}; (window.__e2eModules ??= {})[${JSON.stringify(pad)}] = m;` });
  await page.waitForFunction((pad) => !!window.__e2eModules?.[pad], pad);
}

/** Het pad van de module met de Modelleren-store, zoals `laadModule` haar bewaart. */
export const MODELLEREN = "/viz/react/src/studio/activities/modellerenActivity.jsx";

/**
 * Laad de Modelleren-module voor een `page.evaluate` die haar zelf leest:
 * `window.__e2eModules["/viz/react/src/studio/activities/modellerenActivity.jsx"]`. Roep dit aan
 * vlak voor die evaluate (na een herlaad is `window` leeg; een tweede aanroep kost niets).
 */
export const laadModelleren = (page) => laadModule(page, MODELLEREN);

export const node = (page, id) => page.locator(`.react-flow__node[data-id="${id}"]`);

/** Ids van geselecteerde nodes. */
export const geselecteerd = (page) => page.locator(".react-flow__node.selected").evaluateAll((els) => els.map((e) => e.dataset.id));

/** Klik met `dx` px muisbeweging tussen indrukken en loslaten (echte muizen bewegen). */
export async function klikMetBeweging(page, x, y, dx = 0) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (dx) await page.mouse.move(x + dx, y, { steps: 2 });
  await page.mouse.up();
}

/** HTML5-slepen met één gedeelde DataTransfer (Playwright's dragTo draagt hem niet betrouwbaar over). */
export async function sleepNaar(page, bron, doel, offset = { x: 200, y: 200 }) {
  const b = await bron.elementHandle();
  const d = await doel.elementHandle();
  await page.evaluate(([b, d, offset]) => {
    const dt = new DataTransfer();
    const r = d.getBoundingClientRect();
    const x = r.left + offset.x, y = r.top + offset.y;
    b.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt }));
    const onder = document.elementFromPoint(x, y) || d;
    onder.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
    onder.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
    b.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, [b, d, offset]);
}

/** Wacht tot een node op het canvas staat én het beeld tot rust is gekomen. */
export async function wachtOpNode(page, id) {
  await page.locator(`.react-flow__node[data-id="${id}"]`).waitFor({ timeout: 20_000 });
  await page.waitForTimeout(700);
}

/**
 * Een activiteit openen op id, ook als ze niet in de balk staat (standaardVerborgen; bv. het
 * Profiel-ontwerp en Regelsets proefdraaien sinds stap 9 deel 2, Mark 22-11).
 */
export async function kiesActiviteit(page, id) {
  await page.evaluate(async (id) => {
    const { default: useStudioStore } = await import(location.origin + "/viz/react/src/studio/useStudioStore.js");
    useStudioStore.getState().setActief(id);
  }, id);
}
