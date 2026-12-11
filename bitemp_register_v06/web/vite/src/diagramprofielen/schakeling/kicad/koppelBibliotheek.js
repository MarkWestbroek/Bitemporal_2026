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
  /** @type {Map<string, {projectId: string|null, definitie: any, stijl?: string, eenheden?: Map<number, number>}>} */
  const perLibId = new Map();
  for (const b of bronnen || []) {
    for (const e of Object.values(b?.elements || {})) {
      if (e?.elementType !== DEFINITIE_TYPE) continue;
      const lib = e.data?.bibliotheek;
      if (uitKicad(lib) && !perLibId.has(lib)) perLibId.set(lib, { projectId: b.projectId || null, definitie: e });
    }
  }
  // Een andere vorm met een eigen KiCad-symbool (IEEE: `74xx_IEEE:7400` bij `74xx:74LS00`): dat
  // lib_id hoort bij dezelfde definitie, in die vorm. De IEEE-versie kan de eenheden anders nummeren.
  for (const b of bronnen || []) {
    for (const e of Object.values(b?.elements || {})) {
      if (e?.elementType !== DEFINITIE_TYPE) continue;
      const lijsten = [{ eenheid: null, vormen: e.data?.vormen }, ...(e.data?.delen || []).map((x) => ({ eenheid: Number(x?.eenheid) || null, vormen: x?.vormen }))];
      for (const { eenheid, vormen } of lijsten) {
        for (const [naam, vorm] of Object.entries(vormen || {})) {
          if (!uitKicad(vorm?.bibliotheek)) continue;
          const al = perLibId.get(vorm.bibliotheek) || (perLibId.has(vorm.bibliotheek) ? null : { projectId: b.projectId || null, definitie: e, stijl: naam, eenheden: new Map() });
          if (!al || al.definitie !== e) continue;
          if (eenheid && Number(vorm.eenheid)) al.eenheden?.set(Number(vorm.eenheid), eenheid);
          perLibId.set(vorm.bibliotheek, al);
        }
      }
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
    // Een deel van een behuizing in een andere vorm: zijn eenheid in de definitie.
    if (e?.data?.behuizing && uitKicad(lib)) {
      const g = zoek(lib);
      const naar = g?.eenheden?.get(Number(e.data.eenheid));
      if (naar && naar !== Number(e.data.eenheid)) elements[e.id] = { ...e, data: { ...e.data, eenheid: naar } };
    }
    // Voedingssymbolen (power:GND) zijn netten, geen onderdelen.
    if (/^power:/i.test(String(lib || ""))) continue;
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
        ...(gevonden.stijl ? { stijl: gevonden.stijl } : {}),
        definitieVersie: versieVan(d),
        definitieStempel: stempel(d),
      },
    };
    gekoppeld++;
  }
  return { elements, gekoppeld, zonder: [...zonder].sort() };
}
