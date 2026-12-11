// @ts-check
/**
 * schema — een schema met bladen voor een diagram dat hier getekend is (de import uit KiCad maakt
 * ze zelf, zie kicad/naarCoreModel.js). Handeling van het diagramtype "Schema en titelblok":
 * een `schema` en een `blad` voor het open diagram, met het titelblok als vak op het diagram
 * (rechtsonder, zoals op een KiCad-blad). Je vult het in via de eigenschappen; de export naar
 * KiCad schrijft het titelblok in het bestand.
 */

const PROFIEL_ID = "schakeling05";
const RASTER = 10;
const opRaster = (v) => Math.round(v / RASTER) * RASTER;
const BREED = 280;
const HOOG = 100;

let teller = 0;
const nieuwId = (soort) => `sch_${soort}_${Date.now()}_${++teller}`;

/** Het blad-element van een diagram, of null. */
export function bladVan(elements, diagramId) {
  return Object.values(elements || {}).find((e) => e?.elementType === "blad" && e.data?.gedragDiagramId === diagramId) || null;
}

/**
 * Maak een schema en een blad voor dit diagram, met het titelblok op het diagram.
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @param {string|null} diagramId
 * @param {{schemaId?: string, bladId?: string, vandaag?: string}} [opties] - vaste id's en datum (tests)
 * @returns {null|{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>}} null:
 *   geen diagram, of het heeft al een blad
 */
export function maakSchemaVoorDiagram({ elements, diagrams }, diagramId, opties = {}) {
  const d = diagramId ? diagrams[diagramId] : null;
  if (!d || bladVan(elements, diagramId)) return null;
  const schemaId = opties.schemaId || nieuwId("schema");
  const bladId = opties.bladId || nieuwId("blad");
  const vandaag = opties.vandaag || new Date().toISOString().slice(0, 10);
  const naam = d.naam || "Schema";
  // Rechtsonder de tekening, op het raster (zonder tekening: linksboven).
  const vlak = (d.nodes || []).filter((n) => !elements[n.elementId]?.data?.randVan);
  const x1 = vlak.length ? Math.max(...vlak.map((n) => (n.position?.x || 0) + (n.size?.width || 20))) : BREED;
  const y1 = vlak.length ? Math.max(...vlak.map((n) => (n.position?.y || 0) + (n.size?.height || 20))) : 0;
  const positie = { x: opRaster(x1 - BREED + 40), y: opRaster(y1 + 40) };
  return {
    zet: {
      [schemaId]: { id: schemaId, naam, elementType: "schema", compartimenten: [], data: { gedragDiagramId: diagramId } },
      [bladId]: { id: bladId, naam, elementType: "blad", compartimenten: [], data: { schema: { profielId: PROFIEL_ID, elementId: schemaId }, gedragDiagramId: diagramId, pagina: "1", titel: naam, datum: vandaag, revisie: "1" } },
    },
    wis: [],
    diagrammen: { [d.id]: { ...d, nodes: [...(d.nodes || []), { elementId: bladId, position: positie, size: { width: BREED, height: HOOG } }] } },
  };
}
