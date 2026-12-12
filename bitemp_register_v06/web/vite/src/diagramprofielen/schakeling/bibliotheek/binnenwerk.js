/**
 * Het binnenwerk van een onderdeeldefinitie (profiel Schakeling 1.13.0, 11-12; opdracht Mark via
 * M2-ELECTRONICA): wat er ín een NE555 zit, als schakeling op een eigen diagram. KiCad kent dit
 * niet (alleen symbool, pootjes, footprint, datasheet).
 *
 * - De definitie wijst met `data.gedragDiagramId` naar haar binnenkant (de doorklik, zoals bij een
 *   subschakeling).
 * - De **poorten** op dat diagram zijn pootjes van de definitie: elementen van het type `pootje`
 *   met `data.randVan` = de definitie en `data.definitieVeld` = de uuid van het veld. Zo hangt
 *   elke draad binnen aan een pootje van de lijst, en blijft hij hangen als nummer of naam
 *   verandert. Het binnenwerk is van het **type**: elke geplaatste NE555 deelt het.
 * - Een geplaatst onderdeel neemt de verwijzing over (`binnenkantVoorOnderdeel`), zodat dubbelklik
 *   op U1 de binnenkant opent.
 *
 * Pure functies; de handeling in descriptor.js past de uitkomst toe.
 */
import { DEFINITIE_TYPE, pootjesVan, definitieRefVan } from "./definitie.js";
import { POORT_MAAT } from "../vormen.js";

const PX = 10;

/** Het id van de binnenkant die bij een definitie hoort (als ze er nog geen heeft). */
export const binnenkantId = (def) => `${def.id}:binnen`;
/** Het id van de poort voor een veld: op de uuid, want die blijft. */
export const poortId = (def, veld) => `${def.id}:poort:${veld.uuid || veld.nummer}`;

/** De poorten (pootjes) van een definitie. */
export function poortenVan(def, elements) {
  return Object.values(elements || {}).filter((e) => e?.elementType === "pootje" && e.data?.randVan === def.id);
}

/**
 * Maak de binnenkant van een definitie, of werk haar poorten bij: elk zichtbaar pootje een poort
 * (links wat links of boven op het symbool staat, rechts de rest), naam en soort uit de lijst. Een
 * poort waarvan het veld weg is blijft staan; de controle van het pootje meldt hem.
 * @param {any} def
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @returns {null|{zet: Record<string, any>, diagrammen: Record<string, any>, diagramId: string, nieuw: boolean}}
 *   null = geen definitie, of er verandert niets
 */
export function maakBinnenkant(def, { elements, diagrams }) {
  if (def?.elementType !== DEFINITIE_TYPE) return null;
  const bestaandId = def.data?.gedragDiagramId;
  const nieuw = !bestaandId || !diagrams?.[bestaandId];
  const diagramId = nieuw ? bestaandId || binnenkantId(def) : bestaandId;
  const oud = nieuw ? { id: diagramId, naam: `${def.naam || def.id} (binnenkant)`, diagramType: "schakeling", nodes: [], edges: [] } : diagrams[diagramId];
  const opDiagram = new Set((oud.nodes || []).map((n) => n.elementId));
  const poorten = new Map(poortenVan(def, elements).map((p) => [p.data?.definitieVeld || p.data?.nummer, p]));

  /** @type {Record<string, any>} */
  const zet = {};
  const nodes = [...(oud.nodes || [])];
  const zichtbaar = pootjesVan(def).filter((p) => !p.verborgen);
  const links = zichtbaar.filter((p) => p.kant === "links" || p.kant === "boven" || (!p.kant && zichtbaar.indexOf(p) < Math.ceil(zichtbaar.length / 2)));
  const rechts = zichtbaar.filter((p) => !links.includes(p));
  const breedte = 40;
  const plek = (p) => {
    const kolom = links.includes(p) ? links : rechts;
    return { x: (links.includes(p) ? 2 : breedte) * PX - POORT_MAAT / 2, y: (4 + kolom.indexOf(p) * 4) * PX - POORT_MAAT / 2 };
  };
  for (const p of zichtbaar) {
    const sleutel = p.uuid || p.nummer;
    const al = poorten.get(sleutel);
    const id = al?.id || poortId(def, p);
    const element = { ...(al || { compartimenten: [] }), id, naam: p.naam || p.nummer, elementType: "pootje", data: { ...(al?.data || {}), randVan: def.id, nummer: p.nummer, soort: p.soort, ...(p.uuid ? { definitieVeld: p.uuid } : {}) } };
    if (!al || JSON.stringify(al) !== JSON.stringify(element)) zet[id] = element;
    if (!opDiagram.has(id)) nodes.push({ elementId: id, position: plek(p), size: { width: POORT_MAAT, height: POORT_MAAT } });
  }
  const diagramVeranderd = nieuw || nodes.length !== (oud.nodes || []).length;
  if (def.data?.gedragDiagramId !== diagramId) zet[def.id] = { ...def, data: { ...def.data, gedragDiagramId: diagramId } };
  if (!Object.keys(zet).length && !diagramVeranderd) return null;
  return { zet, diagrammen: diagramVeranderd ? { [diagramId]: { ...oud, nodes } } : {}, diagramId, nieuw };
}

/**
 * Wat een geplaatst onderdeel van het binnenwerk van zijn definitie overneemt: de verwijzing naar
 * het diagram (de doorklik), of niets.
 *
 * Komt de definitie uit een **gebruikt project** (de bibliotheek, alleen-lezen), dan is haar kale
 * id daar thuis en niet in het werkproject. Het onderdeel krijgt dan een verwijzing met het
 * project erbij, `{projectId, profielId, diagramId}` (1.24.0, 12-12; vorm van OMNIUM-UI, zie
 * diagramcore/model/verwijstNaar.js): de Studio opent die alleen-lezen.
 * @param {any} def
 * @param {any} [onderdeel] het geplaatste onderdeel (voor het project van zijn definitie)
 * @param {Record<string, any>} [elements]
 * @returns {{gedragDiagramId?: any}}
 */
export function binnenkantVoorOnderdeel(def, onderdeel, elements) {
  const binnen = def?.data?.gedragDiagramId;
  if (!binnen) return {};
  const ref = onderdeel ? definitieRefVan(onderdeel, elements) : null;
  if (!ref?.projectId || (typeof binnen === "object" && binnen.projectId)) return { gedragDiagramId: binnen };
  const diagramId = typeof binnen === "object" ? binnen.diagramId : binnen;
  if (!diagramId) return {};
  const profielId = (typeof binnen === "object" && binnen.profielId) || ref.profielId;
  return { gedragDiagramId: { projectId: ref.projectId, profielId, diagramId } };
}
