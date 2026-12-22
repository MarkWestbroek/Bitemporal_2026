// bouw.mjs (Schematics) — het voorbeeldproject "Schematics": de voorbeeldschakelingen van het
// profiel Schakeling (web/vite/src/diagramprofielen/schakeling/voorbeelden/) als Studio-project,
// met een map per rubriek en daarin een map per schakeling (diagram plus zijn onderdelen, pootjes
// en netten: in elke schakeling zit een R1, dus elk heeft zijn eigen map).
//
//   node docs/schematics/bouw.mjs        schrijft schematics.studio-project.json in deze map
//
// Daarna zet `naar-server.mjs` het als nieuw project op een server. Staat het daar eenmaal, dan
// is de server de bron.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { VOORBEELDEN, RUBRIEKEN } from "../../web/vite/src/diagramprofielen/schakeling/voorbeelden/schakelingen.js";
import { modelUitPaneel } from "../../web/vite/src/diagramprofielen/paneel/omzetten.js";
import { PANELEN } from "../../web/vite/src/studio/simulatie-weergaven/panelen.js";

const HIER = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ID = "b7c1f0e2-5d34-4a86-9f21-3e6a8c4d7b10";
export const PROJECT_NAAM = "Schematics";
export const UIT = path.join(HIER, "schematics.studio-project.json");
const PROFIEL = "schakeling05";
const PANEEL = "paneel05";

/** Id's zonder dubbele punt of apenstaartje: de sleutels van de projectboom gebruiken "::". */
const h = (id) => String(id).replace(/[:@]/g, "_");

export function bouwProject() {
  /** @type {Record<string, any>} */
  const elements = {};
  /** @type {Record<string, any>} */
  const diagrams = {};
  /** @type {Record<string, any>} */
  const mappen = {};
  /** @type {Record<string, string>} */
  const plaatsing = {};
  RUBRIEKEN.forEach((naam, i) => {
    const id = `map_rubriek_${i + 1}`;
    mappen[id] = { id, naam: `${i + 1} ${naam}`, ouderId: null, volgorde: i + 1 };
  });
  const perRubriek = new Map();
  for (const v of VOORBEELDEN) {
    const rubriek = `map_rubriek_${RUBRIEKEN.indexOf(v.rubriek) + 1}`;
    const volgorde = (perRubriek.get(rubriek) || 0) + 1;
    perRubriek.set(rubriek, volgorde);
    const map = `map_${h(v.id)}`;
    mappen[map] = { id: map, naam: v.naam, ouderId: rubriek, volgorde };
    for (const e of Object.values(v.elements)) {
      const data = { ...(e.data || {}) };
      if (data.randVan) data.randVan = h(data.randVan);
      // De chip verwijst naar zijn definitie (het simulatiemodel); zonder deze regel viel hij uit de simulatie (16-12).
      if (data.definitie) data.definitie = { ...data.definitie, elementId: h(data.definitie.elementId) };
      if (data.gedragDiagramId) data.gedragDiagramId = h(data.gedragDiagramId);
      // De beschrijving van de schakeling op haar notitie-loze diagram: als beschrijving van de map kan niet; zie README.
      elements[h(e.id)] = { ...e, id: h(e.id), ...(e.source ? { source: h(e.source), target: h(e.target) } : {}), data };
      if (!e.source) plaatsing[`el::${PROFIEL}::${h(e.id)}`] = map;
    }
    for (const d of [v.diagram, ...(v.binnen || [])]) {
      diagrams[h(d.id)] = {
        ...d,
        id: h(d.id),
        nodes: d.nodes.map((n) => ({ ...n, elementId: h(n.elementId), ...(n.nodeId ? { nodeId: h(n.nodeId) } : {}) })),
        connectorVoorkomens: Object.fromEntries(Object.entries(d.connectorVoorkomens || {}).map(([k, p]) => [h(k), { bronNodeId: h(p.bronNodeId), doelNodeId: h(p.doelNodeId) }])),
        lijnen: Object.fromEntries(Object.entries(d.lijnen || {}).map(([k, l]) => [h(k), l])),
        viewport: { x: 40, y: 40, zoom: 1 },
      };
      plaatsing[`${PROFIEL}::${h(d.id)}`] = map;
    }
  }
  // Het paneel van een schakeling (nu alleen de stem) komt in dezelfde map als haar schema.
  const panelen = { elements: {}, diagrams: {} };
  for (const paneel of PANELEN) {
    const koppel = (aan, poort) => { const id = `vb_${paneel.id}_${aan}${poort ? ".1" : ""}`; return elements[id] ? { profielId: PROFIEL, elementId: id } : null; };
    const m = modelUitPaneel(paneel, { koppel, realisatieNaam: "Schema van de stem" });
    Object.assign(panelen.elements, m.elements);
    Object.assign(panelen.diagrams, m.diagrams);
    const map = `map_${h(paneel.id)}`;
    // In de boom hangt alles onder de module; alleen zij krijgt een plaats in de map.
    plaatsing[`el::${PANEEL}::paneel_${paneel.id}_module`] = map;
    for (const id of Object.keys(m.diagrams)) plaatsing[`${PANEEL}::${id}`] = map;
  }
  return {
    formaat: "studio-project",
    versie: 3,
    project: { id: PROJECT_ID, naam: PROJECT_NAAM },
    structuur: { mappen, plaatsing, plaatsingVolgorde: Object.keys(plaatsing) },
    kruisverbanden: [],
    profielen: {
      [PROFIEL]: { diagramTypeId: PROFIEL, elements, diagrams, actiefDiagramId: Object.keys(diagrams)[0], meta: null },
      [PANEEL]: { diagramTypeId: "paneel", ...panelen, actiefDiagramId: Object.keys(panelen.diagrams)[0] ?? null, meta: null },
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = bouwProject();
  fs.writeFileSync(UIT, JSON.stringify(p, null, 1) + "\n");
  const m = p.profielen[PROFIEL];
  console.log(`${UIT}: ${Object.keys(p.structuur.mappen).length} mappen, ${Object.keys(m.diagrams).length} diagrammen, ${Object.keys(m.elements).length} elementen`);
}
