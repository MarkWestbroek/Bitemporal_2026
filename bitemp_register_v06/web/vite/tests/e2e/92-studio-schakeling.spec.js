// Studio — profiel Schakeling (09-12): een voorbeeldschakeling (de transistorversterker) staat
// op het canvas als schema: onderdelen met hun symbool, pootjes op de rand, draden naar de
// netten, en een stip alleen waar drie of meer draden samenkomen. Het canvas moet daarvoor per
// voorkomen van een net weten welke draden erop aankomen (SjabloonShape geeft `ctx.node` mee).
import { test, expect } from "@playwright/test";
import { openStudio, laadModule } from "./helpers/studio.js";

test.use({ viewport: { width: 1440, height: 900 } });

const VOORBEELDEN = "/viz/react/src/diagramprofielen/schakeling/voorbeelden/schakelingen.js";
const REGISTER = "/viz/react/src/studio/profieltypeRegistry.js";
const MENUBUS = "/viz/react/src/studio/menuBus.js";

async function toon(page, id) {
  for (const pad of [VOORBEELDEN, REGISTER, MENUBUS]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  return page.evaluate(
    ({ id, VOORBEELDEN, REGISTER, MENUBUS }) => {
      const m = window.__e2eModules;
      const v = m[VOORBEELDEN].VOORBEELDEN.find((x) => x.id === id);
      const p = m[REGISTER].getProfieltype("schakeling05");
      const s = p.useStore.getState();
      s.laadModel({ diagramTypeId: "schakeling", elements: v.elements, diagrams: { [v.diagram.id]: { ...v.diagram, viewport: { x: 40, y: 20, zoom: 1.4 } } }, actiefDiagramId: v.diagram.id });
      m[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: v.diagram.id });
      return { nodes: v.diagram.nodes.length };
    },
    { id, VOORBEELDEN, REGISTER, MENUBUS }
  );
}

test("de transistorversterker staat als schema op het canvas, met stippen op de splitsingen", async ({ page }) => {
  await openStudio(page);
  const { nodes } = await toon(page, "transistorversterker");
  await expect(page.locator(".react-flow__node")).toHaveCount(nodes, { timeout: 20_000 });
  // Het symbool van de transistor is getekend, met naam en waarde ernaast.
  const t1 = page.locator('.react-flow__node[data-id="vb:transistorversterker:T1"]');
  await expect(t1).toBeVisible();
  await expect(t1).toContainText("T1");
  await expect(t1).toContainText("BC547");
  // Drie splitsingen: basis (vier draden), collector en emitter (elk drie). De aansluitingen van
  // IN en UIT (twee draden) hebben geen stip; voeding en aarde hebben hun eigen symbool. De
  // vierde stip ligt op de aardlijn, waar R4 aftakt naast het symbool (een splitsing uit de
  // ligging van de draden, profiel 1.4.0).
  await expect(page.locator(".dc-sch-stip")).toHaveCount(4);
  await expect(page.locator(".dc-sch-los")).toHaveCount(0);
  // Elke draad is een lijn op het canvas.
  const draden = await page.evaluate(() => Object.values(window.__e2eModules["/viz/react/src/diagramprofielen/schakeling/voorbeelden/schakelingen.js"].VOORBEELDEN.find((x) => x.id === "transistorversterker").elements).filter((e) => e.elementType === "draad").length);
  await expect(page.locator(".react-flow__edge")).toHaveCount(draden);
  await page.screenshot({ path: test.info().outputPath("schakeling-transistorversterker.png") });
});

test("een buizenschakeling: de cascode met de ECC84", async ({ page }) => {
  await openStudio(page);
  const { nodes } = await toon(page, "cascode");
  await expect(page.locator(".react-flow__node")).toHaveCount(nodes, { timeout: 20_000 });
  await expect(page.locator('.react-flow__node[data-id="vb:cascode:V1b"]')).toContainText("½ ECC84");
  await page.screenshot({ path: test.info().outputPath("schakeling-cascode.png") });
});

// KiCad als tekentafel (09-12): hetzelfde schema opnieuw importeren werkt het model bij in
// plaats van het te verdubbelen. Het bestand is het eigen voorbeeld van de tests.
test("een KiCad-schema opnieuw importeren werkt het model bij", async ({ page }) => {
  const { VOORBEELD_HOOFD } = await import("../../src/diagramprofielen/schakeling/kicad/voorbeeld.js");
  const importeer = async (tekst) => {
    const kiezer = page.waitForEvent("filechooser");
    await page.evaluate((pad) => window.__e2eModules[pad].menuBus.emit("sch05:import-bestand"), MENUBUS);
    await (await kiezer).setFiles({ name: "voorbeeld.kicad_sch", mimeType: "text/plain", buffer: Buffer.from(tekst, "utf8") });
  };
  const r4 = () =>
    page.evaluate((pad) => Object.values(window.__e2eModules[pad].getProfieltype("schakeling05").useStore.getState().elements).filter((e) => e.naam === "R4").map((e) => e.data.waarde), REGISTER);

  await openStudio(page);
  // Het import-menu luistert pas als een diagram van het profiel open is.
  await toon(page, "led");
  await expect(page.locator(".react-flow__node").first()).toBeVisible({ timeout: 20_000 });

  // Eerste keer: het schema staat er nog niet in, dus de gewone vraag (toevoegen of vervangen).
  await importeer(VOORBEELD_HOOFD);
  await page.locator(".studio-dialoog").getByRole("button", { name: "Importeer" }).click();
  await expect.poll(r4).toEqual(["10k"]);

  // Tweede keer, met een andere waarde: de Studio herkent het schema en werkt bij.
  await importeer(VOORBEELD_HOOFD.replace('"10k"', '"22k"'));
  const dialoog = page.locator(".studio-dialoog");
  await expect(dialoog).toContainText("staat al in het model");
  await dialoog.getByRole("button", { name: "Importeer" }).click();
  await expect.poll(r4).toEqual(["22k"]);
  await expect(page.locator(".studio-dialoog")).toContainText("bijgewerkt");
  await page.locator(".studio-dialoog").getByRole("button").last().click();

  // Terug naar KiCad (profiel 1.5.0): het geïmporteerde blad gaat terug als .kicad_sch, met de
  // waarde zoals ze nu in het model staat.
  const kiesExport = async () => {
    await page.locator(".studio-menubar").getByText("Schakeling", { exact: true }).click();
    await page.getByText("Exporteer diagram naar KiCad (.kicad_sch)…", { exact: true }).click();
  };
  const bladId = await page.evaluate(({ REGISTER, MENUBUS }) => {
    const m = window.__e2eModules;
    const s = m[REGISTER].getProfieltype("schakeling05").useStore.getState();
    const id = Object.keys(s.diagrams).find((k) => k.startsWith("kc:voorbeeld:blad:"));
    m[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: id });
    return id;
  }, { REGISTER, MENUBUS });
  await expect.poll(() => page.evaluate((pad) => window.__e2eModules[pad].getProfieltype("schakeling05").useStore.getState().actiefDiagramId, REGISTER)).toBe(bladId);
  const download = page.waitForEvent("download");
  await kiesExport();
  const bestand = await download;
  expect(bestand.suggestedFilename()).toBe("voorbeeld.kicad_sch");
  const fs = await import("node:fs");
  const tekst = fs.readFileSync(await bestand.path(), "utf8");
  expect(tekst.startsWith("(kicad_sch")).toBe(true);
  expect(tekst).toContain('"22k"');

  // Het schema met bladen (1.10.0): het hele schema als zip, met het hoofdbestand erin.
  const zipDownload = page.waitForEvent("download");
  await page.locator(".studio-menubar").getByText("Schakeling", { exact: true }).click();
  await page.getByText("Exporteer schema naar KiCad (alle bladen, .zip)…", { exact: true }).click();
  const zip = await zipDownload;
  expect(zip.suggestedFilename()).toBe("voorbeeld.zip");
  const bytes = fs.readFileSync(await zip.path());
  expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
  expect(bytes.includes(Buffer.from("voorbeeld.kicad_sch"))).toBe(true);
});

// Tekenen (09-12, op de motor-hooks naPlaatsen en naVerbindenMetLijn van OMNIUM-UI): een
// onderdeel uit de taakbalk komt met symbool, pootjes en de volgende vrije naam; een draad van
// pootje naar pootje wordt een net met twee aansluitingen; loslaten op die draad sluit een derde
// pootje aan en maakt van het punt een stip.
test("tekenen: weerstanden plaatsen, een draad trekken en op die draad aftakken", async ({ page }) => {
  const winkel = (body) => page.evaluate(({ pad, body }) => new Function("store", body)(window.__e2eModules[pad].getProfieltype("schakeling05").useStore), { pad: REGISTER, body });
  await openStudio(page);
  for (const pad of [REGISTER, MENUBUS]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(({ REGISTER, MENUBUS }) => {
    const s = window.__e2eModules[REGISTER].getProfieltype("schakeling05").useStore.getState();
    s.laadModel({ diagramTypeId: "schakeling", elements: {}, diagrams: { d_t: { id: "d_t", naam: "Tekenen", diagramType: "schakeling", nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1.5 } } }, actiefDiagramId: "d_t" });
    window.__e2eModules[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: "d_t" });
  }, { REGISTER, MENUBUS });
  await expect(page.locator(".react-flow")).toBeVisible({ timeout: 20_000 });

  // Drie weerstanden uit de taakbalk: elk met twee pootjes, genummerd R1, R2, R3.
  // De knop heet "+ Weerstand" of, als de balk krap is, kort "R".
  // Plaatsen is een gebaar (plaatsen: "klik"): de knop kiest het gereedschap, de klik de plek.
  const vlak = await page.locator(".dc-canvas").boundingBox();
  for (let i = 0; i < 3; i++) {
    await page.locator(".dc-taakbalk-knop", { hasText: /^\s*(\+ Weerstand|R)\s*$/ }).first().click();
    await expect(page.locator(".dc-canvas")).toHaveClass(/dc-plaatsmodus/);
    await page.mouse.click(vlak.x + 200 + i * 200, vlak.y + 420);
    await expect(page.locator(".react-flow__node")).toHaveCount((i + 1) * 3);
  }
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
  // De knop heet naar wat je tekent (knopLabel), en het raster is dat van de symbolen (10 px).
  await expect(page.getByRole("button", { name: "Draad", exact: true })).toBeVisible();
  await expect(page.locator(".react-flow__background pattern").first()).toHaveAttribute("width", "15"); // 10 px bij zoom 1,5
  const namen = await winkel('return Object.values(store.getState().elements).filter((e) => e.elementType === "weerstand").map((e) => e.naam).sort();');
  expect(namen).toEqual(["R1", "R2", "R3"]);
  // Eén keer ongedaan maken haalt het laatste onderdeel mét zijn pootjes weg; opnieuw doen zet het terug.
  await winkel("store.temporal.getState().undo();");
  expect(await winkel("return store.getState().diagrams.d_t.nodes.length;")).toBe(6);
  await winkel("store.temporal.getState().redo();");

  // Zet ze uit elkaar: R1 en R2 naast elkaar, R3 eronder.
  const ids = await winkel(`
    const s = store.getState();
    const r = Object.values(s.elements).filter((e) => e.elementType === "weerstand").sort((a, b) => a.naam.localeCompare(b.naam));
    s.updateNodePositions("d_t", { [r[0].id]: { x: 200, y: 200 }, [r[1].id]: { x: 500, y: 200 }, [r[2].id]: { x: 350, y: 380 } });
    return r.map((e) => e.id);`);
  const pootje = (deel, nr) => page.locator(`.react-flow__node[data-id="${ids[deel]}_p${nr}"]`);
  const midden = async (loc) => {
    const b = await loc.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const sleep = async (van, naar) => {
    await page.mouse.move(van.x, van.y);
    await page.mouse.down();
    await page.mouse.move((van.x + naar.x) / 2, (van.y + naar.y) / 2, { steps: 6 });
    await page.mouse.move(naar.x, naar.y, { steps: 10 });
    await page.mouse.up();
  };
  // Versleep R3 met de muis: hij valt op een veelvoud van 10, en zijn pootjes dus ook. Het raster
  // staat vast (rasterVast): ook met de voorkeur "Op raster" uit.
  await laadModule(page, "/viz/react/src/studio/useStudioStore.js");
  await page.evaluate(() => window.__e2eModules["/viz/react/src/studio/useStudioStore.js"].default.getState().zetVoorkeur("opRaster", false));
  const r3 = await page.locator(`.react-flow__node[data-id="${ids[2]}"]`).boundingBox();
  await sleep({ x: r3.x + r3.width / 2, y: r3.y + r3.height / 2 }, { x: r3.x + r3.width / 2 + 37, y: r3.y + r3.height / 2 + 23 });
  const plek = await winkel(`return store.getState().diagrams.d_t.nodes.find((n) => n.elementId === "${ids[2]}").position;`);
  expect([plek.x % 10, plek.y % 10]).toEqual([0, 0]);
  expect(plek.x).not.toBe(350);
  await winkel(`store.getState().updateNodePositions("d_t", { "${ids[2]}": { x: 350, y: 380 } });`);

  const netlijst = () =>
    winkel(`
      const els = store.getState().elements;
      const per = {};
      for (const e of Object.values(els)) if (e.elementType === "draad") (per[e.target] ||= []).push(els[els[e.source].data.randVan].naam + ":" + els[e.source].data.nummer);
      return Object.values(per).map((l) => l.sort().join(" ")).sort();`);

  // Een draad van R1 pootje 2 naar R2 pootje 1 (Shift = verbinden vanaf het hele vlak).
  await page.keyboard.down("Shift");
  await sleep(await midden(pootje(0, 2)), await midden(pootje(1, 1)));
  await page.keyboard.up("Shift");
  await expect.poll(netlijst).toEqual(["R1:2 R2:1"]);
  expect(await winkel('return Object.values(store.getState().elements).filter((e) => e.elementType === "net").length;')).toBe(1);
  await expect(page.locator(".dc-sch-stip")).toHaveCount(0);

  // R3 pootje 1 loslaten op die draad: aangesloten op hetzelfde net, met een stip op de aftakking.
  const a = await midden(pootje(0, 2));
  const b = await midden(pootje(1, 1));
  await page.keyboard.down("Shift");
  await sleep(await midden(pootje(2, 1)), { x: a.x + (b.x - a.x) * 0.25, y: a.y });
  await page.keyboard.up("Shift");
  await expect.poll(netlijst).toEqual(["R1:2 R2:1 R3:1"]);
  await expect(page.locator(".dc-sch-stip")).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath("schakeling-tekenen.png") });

  // Draden liggen recht (profiel 1.3.0, hook naVerplaatsen): na het verslepen van R1 legt het
  // profiel zijn draad opnieuw, in dezelfde undo-stap; elke draad bestaat uit rechte stukken.
  const ligging = () => winkel(`
    const s = store.getState();
    const d = Object.values(s.elements).find((e) => e.elementType === "draad" && e.source === "${ids[0]}_p2");
    return JSON.stringify([s.diagrams.d_t.lijnen?.[d.id]?.knikken || [], s.diagrams.d_t.nodes.find((n) => n.elementId === "${ids[0]}").position]);`);
  const haaks = () => page.evaluate(() => [...document.querySelectorAll(".react-flow__edge-path")].every((pad) => {
    const d = pad.getAttribute("d") || "";
    if (/[^ML0-9eE.,\s-]/.test(d)) return false; // alleen rechte stukken, geen bogen
    const g = (d.match(/-?\d+(\.\d+)?(e-?\d+)?/g) || []).map(Number);
    for (let i = 2; i + 1 < g.length; i += 2) if (Math.abs(g[i] - g[i - 2]) > 0.5 && Math.abs(g[i + 1] - g[i - 1]) > 0.5) return false;
    return true;
  }));
  const voorSlepen = await ligging();
  const stappen = await winkel("return store.temporal.getState().pastStates.length;");
  const r1 = await page.locator(`.react-flow__node[data-id="${ids[0]}"]`).boundingBox();
  await sleep({ x: r1.x + r1.width / 2, y: r1.y + r1.height / 2 }, { x: r1.x + r1.width / 2 - 30, y: r1.y + r1.height / 2 + 75 });
  await expect.poll(ligging).not.toBe(voorSlepen);
  expect(await netlijst()).toEqual(["R1:2 R2:1 R3:1"]);
  await expect.poll(haaks).toBe(true);
  await page.screenshot({ path: test.info().outputPath("schakeling-versleept.png") });

  // Schema en titelblok (1.11.0): een handeling op het diagram zet het titelblok rechtsonder.
  await page.locator(".studio-menubar").getByText("Schakeling", { exact: true }).click();
  await page.getByText("Schema en titelblok voor dit diagram", { exact: true }).click();
  const blad = await winkel(`return Object.values(store.getState().elements).find((e) => e.elementType === "blad")?.id || null;`);
  expect(blad).toBeTruthy();
  await expect(page.locator(`.react-flow__node[data-id="${blad}"]`)).toBeVisible();
  await expect(page.locator(`.react-flow__node[data-id="${blad}"]`)).toContainText("Tekenen");
  await page.screenshot({ path: test.info().outputPath("schakeling-titelblok.png") });
  await winkel("store.temporal.getState().undo();");
  expect(await winkel(`return !!store.getState().elements["${blad}"];`)).toBe(false);
  expect(await winkel("return store.temporal.getState().pastStates.length;")).toBe(stappen + 1);
  await winkel("store.temporal.getState().undo();");
  expect(await ligging()).toBe(voorSlepen);
  await winkel("store.temporal.getState().redo();");

  // Het lijnmenu van een draad (lijnVast): geen lijnvorm, boomstijl of knikpunten wissen.
  const draadId = await winkel(`return Object.values(store.getState().elements).find((e) => e.elementType === "draad" && e.source === "${ids[0]}_p2").id;`);
  await page.locator(`.react-flow__edge[data-id="conn:${draadId}"] .react-flow__edge-interaction, .react-flow__edge[data-id="conn:${draadId}"] path`).first().click({ button: "right", force: true });
  await expect(page.locator(".dc-contextmenu")).toBeVisible();
  for (const tekst of ["Lijnvorm", "Boomstijl", "uiteinde vastzetten", "Knikpunten wissen"]) await expect(page.locator(".dc-contextmenu", { hasText: tekst })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Draden opnieuw leggen voor het hele diagram (menu Schakeling): een draad met een
  // verdwaalde hoek ligt daarna weer zoals de router hem legt, in één stap.
  await winkel(`
    const s = store.getState();
    s.zetLijn("d_t", "${draadId}", { knikken: [{ x: 333, y: 77 }] });`);
  const knikken = () => winkel(`return JSON.stringify(store.getState().diagrams.d_t.lijnen?.["${draadId}"]?.knikken || []);`);
  expect(await knikken()).toContain("333");
  const stappen2 = await winkel("return store.temporal.getState().pastStates.length;");
  await page.locator(".studio-menubar").getByText("Schakeling", { exact: true }).click();
  await page.getByText("Draden opnieuw leggen (heel diagram)", { exact: true }).click();
  await expect.poll(knikken).not.toContain("333");
  await expect.poll(haaks).toBe(true);
  expect(await netlijst()).toEqual(["R1:2 R2:1 R3:1"]);
  expect(await winkel("return store.temporal.getState().pastStates.length;")).toBe(stappen2 + 1);
});

// De gebaren van na de eerste proef (09-12, zeven motorpunten van OMNIUM-UI): een pootje zit vast
// aan zijn onderdeel en slepen eraan trekt een draad; een draad teken je ook met een klik per
// hoek; R draait het onderdeel; Ctrl+Delete haalt het onderdeel met zijn pootjes uit het model;
// een net met draden eraan blijft op het diagram staan.
test("tekenen: vast pootje, draad met een klik per hoek, draaien en uit het model halen", async ({ page }) => {
  const winkel = (body) => page.evaluate(({ pad, body }) => new Function("store", body)(window.__e2eModules[pad].getProfieltype("schakeling05").useStore), { pad: REGISTER, body });
  await openStudio(page);
  for (const pad of [REGISTER, MENUBUS]) await laadModule(page, pad);
  await page.waitForFunction((pad) => !!window.__e2eModules[pad].getProfieltype("schakeling05"), REGISTER, { timeout: 30_000 });
  await page.evaluate(({ REGISTER, MENUBUS }) => {
    const s = window.__e2eModules[REGISTER].getProfieltype("schakeling05").useStore.getState();
    s.laadModel({ diagramTypeId: "schakeling", elements: {}, diagrams: { d_t: { id: "d_t", naam: "Tekenen", diagramType: "schakeling", nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1.5 } } }, actiefDiagramId: "d_t" });
    window.__e2eModules[MENUBUS].menuBus.emit("studio:open-diagram", { profielId: "schakeling05", diagramId: "d_t" });
  }, { REGISTER, MENUBUS });
  await expect(page.locator(".react-flow")).toBeVisible({ timeout: 20_000 });
  const canvas = page.locator(".dc-canvas");
  const vlak = await canvas.boundingBox();

  // Een weerstand komt waar je klikt: het midden van het symbool op de klik.
  const klik = { x: vlak.x + 200, y: vlak.y + 420 };
  for (let i = 0; i < 3; i++) {
    await page.locator(".dc-taakbalk-knop", { hasText: /^\s*(\+ Weerstand|R)\s*$/ }).first().click();
    await page.mouse.click(klik.x + i * 200, klik.y);
    await expect(page.locator(".react-flow__node")).toHaveCount((i + 1) * 3);
  }
  const ids = await winkel(`
    const r = Object.values(store.getState().elements).filter((e) => e.elementType === "weerstand").sort((a, b) => a.naam.localeCompare(b.naam));
    return r.map((e) => e.id);`);
  const deel = (i) => page.locator(`.react-flow__node[data-id="${ids[i]}"]`);
  const pootje = (i, nr) => page.locator(`.react-flow__node[data-id="${ids[i]}_p${nr}"]`);
  const midden = async (loc) => {
    const b = await loc.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const m1 = await midden(deel(0));
  expect(Math.abs(m1.x - klik.x)).toBeLessThan(20);
  expect(Math.abs(m1.y - klik.y)).toBeLessThan(20);

  // Zet ze op vaste plekken: R1 en R2 naast elkaar, R3 eronder.
  await winkel(`store.getState().updateNodePositions("d_t", { "${ids[0]}": { x: 120, y: 200 }, "${ids[1]}": { x: 380, y: 200 }, "${ids[2]}": { x: 250, y: 300 } });`);  // boven de minimap en de tip blijven
  const netlijst = () =>
    winkel(`
      const els = store.getState().elements;
      const per = {};
      for (const e of Object.values(els)) if (e.elementType === "draad") (per[e.target] ||= []).push(els[els[e.source].data.randVan].naam + ":" + els[e.source].data.nummer);
      return Object.values(per).map((l) => l.sort().join(" ")).sort();`);
  const plek = (id) => winkel(`return store.getState().diagrams.d_t.nodes.find((n) => n.elementId === "${id}").position;`);

  // Een pootje zit vast: slepen (zonder Shift) verplaatst het niet maar trekt een draad.
  await expect(pootje(0, 2)).toHaveClass(/dc-rand-vast/);
  const voor = await plek(`${ids[0]}_p2`);
  const a = await midden(pootje(0, 2));
  const b = await midden(pootje(1, 1));
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, a.y, { steps: 8 });
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(netlijst).toEqual(["R1:2 R2:1"]);
  expect(await plek(`${ids[0]}_p2`)).toEqual(voor);

  // Een klik per hoek: van R3 pootje 1 naar links, dan omhoog naar de draad. Aangesloten op
  // hetzelfde net, met een stip op de aftakking; de hoek blijft in de draad.
  const c = await midden(pootje(2, 1));
  const doel = { x: a.x + (b.x - a.x) * 0.25, y: a.y };
  await page.mouse.click(c.x, c.y);
  await expect(canvas).toHaveClass(/dc-tekent/);
  await page.mouse.click(doel.x, c.y);
  await page.mouse.click(doel.x, doel.y);
  await expect(canvas).not.toHaveClass(/dc-tekent/);
  await expect.poll(netlijst).toEqual(["R1:2 R2:1 R3:1"]);
  await expect(page.locator(".dc-sch-stip")).toHaveCount(1);
  const knik = await winkel(`
    const s = store.getState();
    const d = Object.values(s.elements).find((e) => e.elementType === "draad" && e.source === "${ids[2]}_p1");
    return s.diagrams.d_t.lijnen?.[d.id]?.knikken || [];`);
  expect(knik.length).toBeGreaterThan(0);

  // Een nieuwe draad tussen twee pootjes met drie hoeken: het punt van het net komt op de laatste
  // hoek, de twee eerdere worden knikken van de eerste draad.
  const p = await midden(pootje(0, 1));
  const q = await midden(pootje(2, 2));
  const hoeken = [{ x: p.x - 60, y: p.y }, { x: p.x - 60, y: q.y + 90 }, { x: q.x + 60, y: q.y + 90 }];
  await page.mouse.click(p.x, p.y);
  await expect(canvas).toHaveClass(/dc-tekent/);
  for (const h of hoeken) await page.mouse.click(h.x, h.y);
  await page.mouse.click(q.x, q.y);
  await expect.poll(netlijst).toEqual(["R1:1 R3:2", "R1:2 R2:1 R3:1"]);
  const nieuw = await winkel(`
    const s = store.getState();
    const d = Object.values(s.elements).find((e) => e.elementType === "draad" && e.source === "${ids[0]}_p1");
    const d2 = Object.values(s.elements).find((e) => e.elementType === "draad" && e.source === "${ids[2]}_p2");
    return { net: s.diagrams.d_t.nodes.find((n) => n.elementId === d.target).position, knikken: s.diagrams.d_t.lijnen?.[d.id]?.knikken || [], knikken2: s.diagrams.d_t.lijnen?.[d2.id]?.knikken || [] };`);
  expect(nieuw.knikken).toHaveLength(2);
  expect(nieuw.knikken2).toHaveLength(0);
  // De derde hoek op het scherm, teruggerekend naar het diagram (zoom 1,5).
  expect(Math.abs(nieuw.net.x - (hoeken[2].x - vlak.x) / 1.5)).toBeLessThan(12);
  expect(Math.abs(nieuw.net.y - (hoeken[2].y - vlak.y) / 1.5)).toBeLessThan(12);
  await page.screenshot({ path: test.info().outputPath("schakeling-hoeken.png") });

  // Label erbij (L op het net): hetzelfde net staat er nog een keer en krijgt een naam. Een draad
  // naar dat label sluit aan op hetzelfde net, op dát voorkomen.
  const net2 = await winkel(`
    const s = store.getState();
    return Object.values(s.elements).find((e) => e.elementType === "draad" && e.source === "${ids[0]}_p1").target;`);
  const n2 = await midden(page.locator(`.react-flow__node[data-id="${net2}"]`));
  await page.mouse.click(n2.x, n2.y);
  await page.keyboard.press("l");
  await expect.poll(() => winkel(`return store.getState().diagrams.d_t.nodes.filter((n) => n.elementId === "${net2}").length;`)).toBe(2);
  expect(await winkel(`return store.getState().elements["${net2}"].naam;`)).toBe("N1");
  const label = await winkel(`return store.getState().diagrams.d_t.nodes.filter((n) => n.elementId === "${net2}")[1].nodeId;`);
  const lm = await midden(page.locator(`.react-flow__node[data-id="${label}"]`));
  const vrij = await midden(pootje(1, 2));
  await page.mouse.move(vrij.x, vrij.y);
  await page.mouse.down();
  await page.mouse.move(vrij.x, lm.y, { steps: 8 });
  await page.mouse.move(lm.x, lm.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(netlijst).toEqual(["R1:1 R2:2 R3:2", "R1:2 R2:1 R3:1"]);
  expect(await winkel(`
    const s = store.getState();
    const d = Object.values(s.elements).find((e) => e.elementType === "draad" && e.source === "${ids[1]}_p2");
    return s.diagrams.d_t.connectorVoorkomens?.[d.id]?.doelNodeId;`)).toBe(label);
  await page.screenshot({ path: test.info().outputPath("schakeling-label.png") });

  // R draait het geselecteerde onderdeel een kwartslag; de netlijst blijft.
  const r2 = await midden(deel(1));
  await page.mouse.click(r2.x, r2.y);
  await page.keyboard.press("r");
  await expect.poll(() => winkel(`return store.getState().elements["${ids[1]}"].data.stand.rot;`)).toBe(90);
  expect(await netlijst()).toEqual(["R1:1 R2:2 R3:2", "R1:2 R2:1 R3:1"]);
  const gedraaid = await deel(1).boundingBox();
  expect(gedraaid.height).toBeGreaterThan(gedraaid.width);

  // Een net waar draden aan hangen blijft op het diagram (Delete geeft een melding).
  const net = await winkel(`
    const s = store.getState();
    return Object.values(s.elements).find((e) => e.elementType === "draad" && e.source === "${ids[1]}_p1").target;`);
  const opDiagram = () => winkel("return store.getState().diagrams.d_t.nodes.length;");
  const aantal = await opDiagram();
  const nm = await midden(page.locator(`.react-flow__node[data-id="${net}"]`));
  await page.mouse.click(nm.x, nm.y);
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  await page.keyboard.press("Delete");
  await expect(page.getByText("Niet van het diagram gehaald")).toBeVisible();
  expect(await opDiagram()).toBe(aantal);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");

  // Ctrl+Delete op R3: het onderdeel en zijn pootjes zijn uit het model, in één stap terug te halen.
  const r3 = await midden(deel(2));
  await page.mouse.click(r3.x, r3.y);
  await page.keyboard.press("Control+Delete");
  await page.getByRole("button", { name: "Verwijder", exact: true }).click();
  await expect.poll(() => winkel(`return Object.keys(store.getState().elements).filter((id) => id.startsWith("${ids[2]}")).length;`)).toBe(0);
  expect(await netlijst()).toEqual(["R1:1 R2:2", "R1:2 R2:1"]);
  await winkel("store.temporal.getState().undo();");
  expect(await netlijst()).toEqual(["R1:1 R2:2 R3:2", "R1:2 R2:1 R3:1"]);

  // Draden opnieuw leggen (rechtsklik op het net): de zelf getekende hoeken maken plaats voor de
  // route van het profiel; het model blijft.
  const ligging = () => winkel(`
    const s = store.getState();
    const d = Object.values(s.elements).find((e) => e.elementType === "draad" && e.source === "${ids[0]}_p1");
    return JSON.stringify([s.diagrams.d_t.lijnen?.[d.id]?.knikken || [], s.diagrams.d_t.nodes.find((n) => n.elementId === d.target).position]);`);
  const getekend = await ligging();
  await page.mouse.click(n2.x, n2.y, { button: "right" });
  await page.locator(".dc-contextmenu").getByText("Draden opnieuw leggen").click();
  await expect.poll(ligging).not.toBe(getekend);
  expect(await netlijst()).toEqual(["R1:1 R2:2 R3:2", "R1:2 R2:1 R3:1"]);
});
