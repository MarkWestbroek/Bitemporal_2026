// @ts-check
/**
 * vreemd — elementen uit een andere taal (profiel) op een diagram (Mark 07-11; plan
 * "2026-10-12 Koppeldiagram", §9a).
 *
 * Een diagram woont in één taal: `profielen.<taal>.diagrams`, en een node wijst met `elementId`
 * naar `profielen.<taal>.elements`. Een element uit een andere taal staat op het diagram als
 * node met een **samengestelde id** `<profielId>::<elementId>` (dezelfde scheiding als de
 * boomsleutels van de Modelleren-host):
 *
 *     { elementId: "archimate05::el-12", position: {…} }
 *
 * Zo werken de bestaande store-acties (plaatsen, verplaatsen, van het diagram halen, maat)
 * ongewijzigd: de sleutel is uniek binnen het diagram. Het element zelf blijft in zijn eigen
 * taal; het diagram heeft alleen een verwijzing. Een tekenaar of export die de id niet kent,
 * slaat de node over (zoals elke node zonder element).
 *
 * Voor het canvas vult `metVreemdeElementen` de elementen en de elementtypen aan:
 *  - elk vreemd element als kopie met de samengestelde id en elementType `<profielId>::<type>`;
 *  - verbindingen van die vreemde taal waarvan beide uiteinden op dit diagram staan (die tekent
 *    het canvas vanzelf, net als eigen relaties);
 *  - de elementtypen van die taal (notatie, vorm, compartimenten) met de samengestelde id, maar
 *    zonder verbindingsregels: op dit diagram maak je geen nieuwe relaties van een andere taal.
 *    De hooks voor weergave (labels, extra compartimenten, validatie) krijgen het origineel en
 *    de elementen van hun eigen taal.
 *
 * **Uit een gebruikt project** (11-12, plan "2026-12-10 Gebruikte projecten", fase 3): hetzelfde,
 * met het project ervoor: `@<projectId>::<profielId>::<elementId>` (model/projectVerwijzing.js).
 * Het element woont in dat project en is hier alleen-lezen (`data.vreemd.projectId`,
 * `data.vreemd.alleenLezen`). Twee gevallen:
 *  - **dezelfde taal** als het diagram (een entiteit uit een basisdomein op een eigen
 *    klassediagram): het element houdt zijn eigen elementtype, dus notatie, hooks en
 *    verbindingsregels van de taal gelden gewoon. Een relatie van een eigen element ernaartoe is
 *    een relatie van het werkproject, met de verwijzing als uiteinde;
 *  - **een andere taal**: zoals een vreemd element, met het elementtype
 *    `@<projectId>::<profielId>::<type>` en zonder verbindingsregels.
 *
 * Puur: de bron per taal komt van de aanroeper (in de Studio: het profieltype-register, en voor
 * een gebruikt project de projectcontext).
 */
import { PROJECT_TEKEN } from "./projectVerwijzing.js";

export const VREEMD_SCHEIDER = "::";

/**
 * @param {string} profielId
 * @param {string} elementId
 * @param {string|null} [projectId] - een gebruikt project; zonder: het werkproject
 */
export function vreemdeId(profielId, elementId, projectId = null) {
  const kaal = `${profielId}${VREEMD_SCHEIDER}${elementId}`;
  return projectId ? `${PROJECT_TEKEN}${projectId}${VREEMD_SCHEIDER}${kaal}` : kaal;
}

/**
 * @param {unknown} id
 * @returns {{profielId: string, elementId: string, projectId?: string} | null}
 */
export function ontleedVreemdeId(id) {
  if (typeof id !== "string") return null;
  if (id.startsWith(PROJECT_TEKEN)) {
    const rest = id.slice(PROJECT_TEKEN.length);
    const i = rest.indexOf(VREEMD_SCHEIDER);
    const binnen = i > 0 ? ontleedVreemdeId(rest.slice(i + VREEMD_SCHEIDER.length)) : null;
    return binnen && !binnen.projectId ? { projectId: rest.slice(0, i), ...binnen } : null;
  }
  const i = id.indexOf(VREEMD_SCHEIDER);
  if (i <= 0 || i + VREEMD_SCHEIDER.length >= id.length) return null;
  const profielId = id.slice(0, i);
  // Een profiel-id is een eenvoudige naam (diagram05, archimate05); zo is bv. een koppeling-id
  // (`koppeling:<a>::<b>##…`, model/koppellijnen.js) geen verwijzing.
  if (!/^[\w-]+$/.test(profielId)) return null;
  return { profielId, elementId: id.slice(i + VREEMD_SCHEIDER.length) };
}

/** De talen waarvan een element op dit diagram staat (buiten de eigen taal; werkproject). */
export function vreemdeProfielen(diagram) {
  const uit = new Set();
  for (const n of diagram?.nodes || []) {
    const v = ontleedVreemdeId(n?.elementId);
    if (v && !v.projectId) uit.add(v.profielId);
  }
  return uit;
}

/** De gebruikte projecten waarvan een element op dit diagram staat. */
export function gebruikteProjectenOp(diagram) {
  const uit = new Set();
  for (const n of diagram?.nodes || []) {
    const v = ontleedVreemdeId(n?.elementId);
    if (v?.projectId) uit.add(v.projectId);
  }
  return uit;
}

/** De bronnen (taal, eventueel in een gebruikt project) van de verwijzingen op een diagram. */
function bronnenOp(diagram) {
  /** @type {Map<string, {profielId: string, projectId: string|null}>} */
  const uit = new Map();
  for (const n of diagram?.nodes || []) {
    const v = ontleedVreemdeId(n?.elementId);
    if (v) uit.set(`${v.projectId || ""}|${v.profielId}`, { profielId: v.profielId, projectId: v.projectId || null });
  }
  return [...uit.values()];
}

const WEERGAVE_HOOKS = ["edgeLabels", "extraCompartimenten", "valideer"];

/**
 * @typedef {{ elements: Record<string, any>, descriptor: any, label?: string, projectNaam?: string }} VreemdeBron
 * @param {{
 *   elements: Record<string, any>,
 *   descriptor: any,
 *   diagram: any,
 *   bron: (profielId: string, projectId?: string|null) => VreemdeBron | null,
 *   eigenProfielId?: string|null,
 * }} invoer - `eigenProfielId`: de taal van het diagram; een element uit een gebruikt project in
 *   díe taal houdt zijn eigen elementtype (zie de kop van dit bestand)
 * @returns {{ elements: Record<string, any>, descriptor: any, origineel: Map<string, {profielId: string, projectId?: string|null, element: any}> }}
 *   ongewijzigde objecten als er niets vreemds op het diagram staat
 */
export function metVreemdeElementen({ elements, descriptor, diagram, bron, eigenProfielId = null }) {
  const origineel = new Map();
  const bronnen = bronnenOp(diagram);
  if (!bronnen.length) return { elements, descriptor, origineel };

  const extraElementen = {};
  const extraTypen = [];
  const extraVeldTypen = [];
  const eigenVeldTypen = new Set((descriptor?.fieldTypes || []).map((ft) => ft.id));

  for (const { profielId, projectId } of bronnen) {
    const b = bron(profielId, projectId);
    if (!b?.elements || !b?.descriptor) continue;
    // Een element uit een gebruikt project in de taal van dit diagram: het eigen elementtype.
    const zelfdeTaal = !!projectId && !!eigenProfielId && profielId === eigenProfielId;
    const vid = (eid) => vreemdeId(profielId, eid, projectId);
    const opDiagram = new Set();
    for (const n of diagram.nodes || []) {
      const v = ontleedVreemdeId(n?.elementId);
      if (v?.profielId === profielId && (v.projectId || null) === projectId && b.elements[v.elementId]) opDiagram.add(v.elementId);
    }
    const taal = b.label || b.descriptor.label || profielId;
    const kopieer = (el) => {
      const id = vid(el.id);
      origineel.set(id, { profielId, projectId, element: el });
      extraElementen[id] = {
        ...el,
        id,
        elementType: zelfdeTaal ? el.elementType : vid(el.elementType),
        ...(el.source ? { source: vid(el.source) } : {}),
        ...(el.target ? { target: vid(el.target) } : {}),
        data: {
          ...(el.data || {}),
          vreemd: { profielId, elementId: el.id, taal: projectId ? b.projectNaam || projectId : taal, ...(projectId ? { projectId, projectNaam: b.projectNaam || projectId, alleenLezen: true } : {}) },
        },
      };
    };
    for (const eid of opDiagram) kopieer(b.elements[eid]);
    // Relaties binnen de vreemde taal tussen elementen die hier staan: zoals eigen relaties.
    for (const el of Object.values(b.elements)) {
      if (el?.source && el?.target && opDiagram.has(el.source) && opDiagram.has(el.target) && !opDiagram.has(el.id)) kopieer(el);
    }
    if (zelfdeTaal) continue; // de typen en veldtypen zijn die van het diagram zelf
    const nodigeTypen = new Set();
    for (const [id, o] of origineel) if (o.profielId === profielId && (o.projectId || null) === projectId && id) nodigeTypen.add(o.element.elementType);
    for (const et of b.descriptor.elementTypes || []) {
      if (nodigeTypen.has(et.id)) extraTypen.push(vreemdType(et, profielId, b, origineel, projectId));
    }
    for (const ft of b.descriptor.fieldTypes || []) {
      if (!eigenVeldTypen.has(ft.id)) {
        eigenVeldTypen.add(ft.id);
        extraVeldTypen.push(ft);
      }
    }
  }
  if (!origineel.size) return { elements, descriptor, origineel };
  return {
    elements: { ...elements, ...extraElementen },
    // Vreemde typen vóór de eigen: bij een botsende compartiment-id wint de eigen taal.
    descriptor: {
      ...descriptor,
      elementTypes: [...extraTypen, ...(descriptor?.elementTypes || [])],
      fieldTypes: [...(descriptor?.fieldTypes || []), ...extraVeldTypen],
    },
    origineel,
  };
}

/** Een elementtype van een andere taal, zoals het op dit diagram meedoet. */
function vreemdType(et, profielId, b, origineel, projectId = null) {
  const hooks = {};
  for (const naam of WEERGAVE_HOOKS) {
    const fn = et.hooks?.[naam];
    if (typeof fn !== "function") continue;
    hooks[naam] = (el, ctx = {}) => {
      try {
        return fn(origineel.get(el?.id)?.element || el, { ...ctx, elements: b.elements });
      } catch {
        return naam === "edgeLabels" ? null : [];
      }
    };
  }
  const { verbindingsregels: _r, bron: _b, doel: _d, containerVoor: _c, afbakeningVoor: _a, overbrugt: _o, randElement: _re, ...rest } = et;
  return {
    ...rest,
    id: vreemdeId(profielId, et.id, projectId),
    hooks,
    vreemd: { profielId, taal: b.label || b.descriptor.label || profielId, ...(projectId ? { projectId } : {}) },
    ...(et.isConnector ? { bron: { elementTypes: [] }, doel: { elementTypes: [] } } : {}),
  };
}
