// @ts-check
/**
 * handelingen — de handelingen van een profiel (M3 `acties`), los van het canvas.
 *
 * Een profiel biedt handelingen aan op twee plekken:
 *  - `DiagramType.acties` (ActionType met `doe`): op een heel diagram, bv. alle draden van een
 *    schakeling opnieuw leggen;
 *  - `ElementType.acties` (ActionType met `doe(el, ctx)`): op elementen van dat type, bv. een kwartslag draaien.
 *
 * De Studio voert ze uit op de echte store (rechtsklikmenu, toets, menu van het profiel). De
 * assistent en de MCP hebben geen canvas: `voerHandelingUit` draait dezelfde `doe` op een
 * tijdelijke store en geeft de nieuwe stand terug, zodat de aanroeper het verschil als wijziging
 * kan tonen en versturen. Een `doe` mag daarom alleen de store gebruiken (`ctx.s`), nooit het
 * canvas, het DOM of een dialoog; `handelingen.test.js` bewaakt dat voor de profielen die in Node
 * laden.
 */
import { createDiagramStore } from "../model/createDiagramStore.js";
import { voorkomenId } from "../model/voorkomens.js";

/** @param {any} a */
const geldig = (a) => !!a?.id && typeof a.doe === "function";

/**
 * De handelingen van een diagramtype zelf (op een heel diagram).
 * @param {any} descriptor
 * @returns {any[]}
 */
export function handelingenVanDiagram(descriptor) {
  return (Array.isArray(descriptor?.acties) ? descriptor.acties : []).filter(geldig);
}

/**
 * De handelingen van een elementtype, met wat het erft (ouder eerst, het kind wint op id). Werkt
 * op een geregistreerde descriptor (erfenis al uitgevlakt) en op een rauwe (de keten via `erft`).
 * @param {any} descriptor
 * @param {string} typeId
 * @returns {any[]}
 */
export function handelingenVanType(descriptor, typeId) {
  const perId = new Map((descriptor?.elementTypes || []).map((t) => [t?.id, t]));
  const keten = [];
  for (let t = perId.get(typeId), i = 0; t && i < 30; t = perId.get(t.erft), i += 1) keten.unshift(t);
  const uit = new Map();
  for (const t of keten) for (const a of Array.isArray(t.acties) ? t.acties : []) if (geldig(a)) uit.set(a.id, a);
  return [...uit.values()];
}

/**
 * Alle handelingen van een profiel als gegevens (voor de prompt van de assistent en de talenlijst
 * van de MCP): per id het label, de omschrijving, of ze op het diagram werkt en op welke
 * elementtypen.
 * @param {any} descriptor
 * @returns {{id: string, label: string, omschrijving?: string, diagram?: true, typen?: string[]}[]}
 */
export function handelingenOverzicht(descriptor) {
  /** @type {Map<string, any>} */
  const uit = new Map();
  const bij = (a) => {
    if (!uit.has(a.id)) uit.set(a.id, { id: a.id, label: a.label || a.id, ...(a.omschrijving ? { omschrijving: a.omschrijving } : {}) });
    return uit.get(a.id);
  };
  for (const a of handelingenVanDiagram(descriptor)) bij(a).diagram = true;
  for (const et of descriptor?.elementTypes || []) {
    if (!et?.id || et.isAbstract) continue;
    for (const a of handelingenVanType(descriptor, et.id)) (bij(a).typen ||= []).push(et.id);
  }
  return [...uit.values()];
}

/**
 * Voer een handeling uit op een tijdelijke store en geef de nieuwe stand terug.
 *
 * Zonder `elementIds`: de handeling van het diagramtype. Met: de handeling van het type van elk
 * element, op **elk voorkomen** van dat element op het diagram (`ctx.nodeId`); een element dat
 * niet op het diagram staat of waarvan het type de handeling niet kent, komt in `overgeslagen`,
 * behalve bij een handeling met `withoutDiagram`: die draait dan één keer met `nodeId` null.
 *
 * @param {any} descriptor
 * @param {string} actieId
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>, diagramId: string, elementIds?: string[]}} stand
 * @returns {{elements: Record<string, any>, diagrams: Record<string, any>, uitgevoerd: number, overgeslagen: string[], fout?: string}}
 */
export function voerHandelingUit(descriptor, actieId, { elements, diagrams, diagramId, elementIds = [] }) {
  const uit = { elements, diagrams, uitgevoerd: 0, overgeslagen: /** @type {string[]} */ ([]) };
  if (!diagrams?.[diagramId]) return { ...uit, fout: `diagram ${diagramId} bestaat niet` };
  const store = createDiagramStore({});
  store.getState().laadModel({ diagramTypeId: descriptor?.id, elements: elements || {}, diagrams, actiefDiagramId: diagramId });
  try {
    if (!elementIds.length) {
      const actie = handelingenVanDiagram(descriptor).find((a) => a.id === actieId);
      if (!actie) return { ...uit, fout: `handeling ${actieId} bestaat niet op het diagramtype` };
      actie.doe({ s: store.getState(), diagramId });
      uit.uitgevoerd = 1;
    } else {
      // Alle elementen in deze ronde die de handeling kennen (M3 `ActionType.doe`, ctx.selectie).
      const selectie = elementIds.filter((id) => {
        const el = store.getState().elements[id];
        return el && handelingenVanType(descriptor, el.elementType).some((a) => a.id === actieId);
      });
      for (const elementId of elementIds) {
        const el = store.getState().elements[elementId];
        const actie = el && handelingenVanType(descriptor, el.elementType).find((a) => a.id === actieId);
        const voorkomens = (store.getState().diagrams[diagramId]?.nodes || []).filter((n) => n?.elementId === elementId).map(voorkomenId);
        // Een handeling met `withoutDiagram` werkt ook op een element zonder voorkomen (één keer, nodeId null).
        if (actie?.withoutDiagram && !voorkomens.length) {
          actie.doe(el, { s: store.getState(), diagramId, nodeId: null });
          uit.uitgevoerd += 1;
          continue;
        }
        if (!actie || !voorkomens.length) { uit.overgeslagen.push(elementId); continue; }
        for (const nodeId of voorkomens) {
          const s = store.getState();
          // Een eerdere stap kan het element hebben weggehaald.
          if (s.elements[elementId]) actie.doe(s.elements[elementId], { s, diagramId, nodeId, selectie });
        }
        uit.uitgevoerd += 1;
      }
    }
  } catch (e) {
    return { ...uit, uitgevoerd: 0, fout: String(/** @type {any} */ (e)?.message || e) };
  }
  const na = store.getState();
  return { ...uit, elements: na.elements, diagrams: na.diagrams };
}

/**
 * De hook `naVerplaatsen` van een profiel op een tijdelijke store (10-12): voor de assistent en
 * de MCP, die elementen verplaatsen zonder canvas. Zelfde afspraak als op het canvas
 * (`verplaatsMetHook`): de knopen staan al op hun nieuwe plek, de hook werkt de lijnen bij.
 * Zonder hook of zonder verplaatste voorkomens: de stand ongewijzigd terug.
 *
 * @param {any} descriptor
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>, diagramId: string, voorkomens: {nodeId: string, elementId: string}[]}} stand
 * @returns {{elements: Record<string, any>, diagrams: Record<string, any>, uitgevoerd: number, fout?: string}}
 */
export function voerNaVerplaatsenUit(descriptor, { elements, diagrams, diagramId, voorkomens }) {
  const hook = descriptor?.hooks?.naVerplaatsen;
  if (typeof hook !== "function" || !voorkomens?.length || !diagrams?.[diagramId]) return { elements, diagrams, uitgevoerd: 0 };
  const store = createDiagramStore({});
  store.getState().laadModel({ diagramTypeId: descriptor?.id, elements: elements || {}, diagrams, actiefDiagramId: diagramId });
  try {
    hook(voorkomens, { s: store.getState(), diagramId });
  } catch (e) {
    return { elements, diagrams, uitgevoerd: 0, fout: String(/** @type {any} */ (e)?.message || e) };
  }
  const na = store.getState();
  return { elements: na.elements, diagrams: na.diagrams, uitgevoerd: 1 };
}

/**
 * Het verschil tussen twee standen van één profiel, als wat gezet en gewist moet worden.
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} voor
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} na
 */
export function standVerschil(voor, na) {
  const anders = (a, b) => a !== b && JSON.stringify(a) !== JSON.stringify(b);
  const deel = (oud = {}, nieuw = {}) => ({
    zet: Object.fromEntries(Object.entries(nieuw).filter(([id, v]) => anders(oud[id], v))),
    wis: Object.keys(oud).filter((id) => !(id in nieuw)),
  });
  return { elements: deel(voor.elements, na.elements), diagrams: deel(voor.diagrams, na.diagrams) };
}
