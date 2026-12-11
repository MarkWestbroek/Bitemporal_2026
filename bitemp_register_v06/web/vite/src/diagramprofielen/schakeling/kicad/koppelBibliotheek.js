// @ts-check
/**
 * koppelBibliotheek — een geïmporteerd onderdeel naar zijn onderdeeldefinitie laten verwijzen
 * (bibliotheek/). De sleutel is het lib_id uit KiCad: een geïmporteerd onderdeel draagt het in
 * `data.bibliotheek`, een definitie uit KiCad ook (afspraak ONDERDEELBIEB 10-12). Gezocht wordt
 * in het eigen model en in de gebruikte projecten (alleen-lezen; dan noemt de verwijzing het
 * project).
 *
 * Wat gekoppeld wordt: een onderdeel uit één deel, en de **behuizing** van een onderdeel uit meer
 * delen (de delen volgen via `data.behuizing`). "Bijwerken uit de bibliotheek" laat bij een
 * onderdeel uit KiCad de tekening staan, dus koppelen verandert niets aan wat je ziet.
 */
import { DEFINITIE_TYPE, PROFIEL_ID, versieVan, stempel, uitKicad } from "../bibliotheek/definitie.js";
import { definitieIdVan } from "../bibliotheek/leesKicadSym.js";

/**
 * @param {{elements: Record<string, any>}} model - het model uit de import (wordt niet gewijzigd)
 * @param {{projectId: string|null, elements: Record<string, any>}[]} bronnen - waar definities
 *   staan: het werkproject (projectId null) en de gebruikte projecten, in die volgorde
 * @returns {{elements: Record<string, any>, gekoppeld: number, zonder: string[]}} het model met
 *   de verwijzingen; `zonder`: lib_id's waarvoor geen definitie gevonden is
 */
export function koppelAanBibliotheek(model, bronnen) {
  /** @type {Map<string, {projectId: string|null, definitie: any}>} */
  const perLibId = new Map();
  for (const b of bronnen || []) {
    for (const e of Object.values(b?.elements || {})) {
      if (e?.elementType !== DEFINITIE_TYPE) continue;
      const lib = e.data?.bibliotheek;
      if (uitKicad(lib) && !perLibId.has(lib)) perLibId.set(lib, { projectId: b.projectId || null, definitie: e });
    }
  }
  const zoek = (lib) => {
    if (perLibId.has(lib)) return perLibId.get(lib);
    // Op id (de import van de bibliotheek noemt een definitie naar haar lib_id).
    const id = definitieIdVan(lib);
    for (const b of bronnen || []) if (b?.elements?.[id]?.elementType === DEFINITIE_TYPE) return { projectId: b.projectId || null, definitie: b.elements[id] };
    return null;
  };
  /** @type {Record<string, any>} */
  const elements = { ...model.elements };
  let gekoppeld = 0;
  const zonder = new Set();
  for (const e of Object.values(model.elements)) {
    const lib = e?.data?.bibliotheek;
    if (!uitKicad(lib) || e.data?.definitie || e.data?.behuizing || e.elementType === DEFINITIE_TYPE || e.source) continue;
    const gevonden = zoek(lib);
    if (!gevonden) {
      zonder.add(lib);
      continue;
    }
    const d = gevonden.definitie;
    elements[e.id] = {
      ...e,
      data: {
        ...e.data,
        definitie: { ...(gevonden.projectId ? { projectId: gevonden.projectId } : {}), profielId: PROFIEL_ID, elementId: d.id },
        definitieVersie: versieVan(d),
        definitieStempel: stempel(d),
      },
    };
    gekoppeld++;
  }
  return { elements, gekoppeld, zonder: [...zonder].sort() };
}
