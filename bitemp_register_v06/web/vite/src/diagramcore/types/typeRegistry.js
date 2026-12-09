// @ts-check
/**
 * typeRegistry — register voor DiagramType-descriptors (het Definitie-domein).
 *
 * Zelfde patroon als studio/activityRegistry.js: een module-singleton met
 * encapsulatie. Registratie valideert het type-contract (schema.js), zodat
 * een fout in een profiel direct bij het laden faalt en niet pas diep in de
 * canvas-code.
 *
 * Zie docs/STUDIO-05-diagramcore-plan.md §4.2 (descriptors) en §8.2
 * (compartimenten-maximum).
 */

import { normaliseerErfenis, kopieVoorNormalisatie } from "./erfenis.js";
import { leesvolgordeLayouts } from "../layout/leesvolgorde.js";
import { valideerAardEnFacetten, valideerLayoutStijl } from "./layoutStijl.js";
import { valideerSubtypes } from "./subtype.js";
import { vulSuperprofielAan } from "./superprofiel.js";
import { lidConnectoren } from "./containerVoor.js";
import { valideerShapeType, registreerShapeType } from "./shapeType.js";
import { isProfielVersie, STANDAARD_PROFIELVERSIE } from "./profielVersie.js";
import { meldCodeAan } from "./codeRegister.js";

/**
 * Profiel zonder eigen layouts: de algemene gelaagde layout volgens zijn LayoutStijlen (M3,
 * 18-10; zonder stijlen de generieke standaard, `layoutStijlen: []` = geen). In place, net als de
 * erfenis: de activiteiten houden dit object vast. Na normaliseerErfenis aanroepen (de aard en
 * facetten moeten uitgevlakt zijn).
 */
export function vulLayoutsAan(descriptor) {
  if (!descriptor || descriptor.layouts?.length) return descriptor;
  descriptor.layouts = leesvolgordeLayouts(descriptor);
  return descriptor;
}

/** @typedef {import("./schema.js").DiagramType} DiagramType */
/** @typedef {import("./schema.js").ElementType} ElementType */

/** Hard maximum uit het metamodel: Element ◆— 0..9 Compartment. */
export const MAX_COMPARTIMENTEN = 9;

/** @type {Map<string, DiagramType>} */
const _diagramTypes = new Map();

/**
 * Valideer één ElementType binnen een DiagramType.
 * @param {string} diagramTypeId
 * @param {ElementType} et
 * @returns {string[]} foutmeldingen (leeg = geldig)
 */
/**
 * Alle verbindingsregels van een connector-ElementType, in de volledige
 * vorm [{bron: string[], doel: string[]}]. Ondersteunt zowel
 * `verbindingsregels` (1..*) als de verkorte `bron`/`doel`-vorm.
 */
export function verbindingsregelsVan(et) {
  if (Array.isArray(et?.verbindingsregels) && et.verbindingsregels.length) {
    return et.verbindingsregels.map((r) => ({
      bron: r?.bron?.elementTypes || r?.bron || [],
      doel: r?.doel?.elementTypes || r?.doel || [],
    }));
  }
  if (et?.bron || et?.doel) {
    return [{ bron: et.bron?.elementTypes || [], doel: et.doel?.elementTypes || [] }];
  }
  return [];
}

function valideerElementType(diagramTypeId, et) {
  const fouten = [];
  const ctx = `DiagramType "${diagramTypeId}", ElementType "${et?.id ?? "?"}"`;
  if (!et?.id) fouten.push(`${ctx}: id ontbreekt`);
  if (!et?.label) fouten.push(`${ctx}: label ontbreekt`);
  if (!et?.shape) fouten.push(`${ctx}: shape (ShapeType-id) ontbreekt`);
  if ((et?.compartments?.length ?? 0) > MAX_COMPARTIMENTEN) {
    fouten.push(
      `${ctx}: ${et.compartments.length} compartimenten — maximum is ${MAX_COMPARTIMENTEN} (metamodel 0..9)`
    );
  }
  if (et?.isConnector) {
    // Volledige vorm (verbindingsregels 1..*) of verkorte vorm (bron/doel);
    // de regel-inhoud zelf wordt op DiagramType-niveau gevalideerd.
    const regels = verbindingsregelsVan(et);
    if (!regels.length) {
      fouten.push(`${ctx}: connector zonder verbindingsregels (of bron/doel)`);
    }
  }
  return fouten;
}

/**
 * Valideer een DiagramType-descriptor.
 * @param {DiagramType} dt
 * @returns {string[]} foutmeldingen (leeg = geldig)
 */
export function valideerDiagramType(dtRauw) {
  const fouten = [];
  // Overerving (erft/isAbstract) eerst uitvlakken op een kopie, zodat de
  // regels hieronder volledige, concrete ElementTypes zien en de rauwe
  // descriptor onaangeroerd blijft.
  const dt = kopieVoorNormalisatie(dtRauw);
  if (dt && typeof dt === "object") fouten.push(...normaliseerErfenis(dt));
  // Superprofiel (M3, 20-10): notitie, constraint, notitielijn, diagramverwijzing in elk profiel.
  if (dt && typeof dt === "object") fouten.push(...vulSuperprofielAan(dt));
  if (!dt?.id) fouten.push("DiagramType: id ontbreekt");
  if (!dt?.label) fouten.push(`DiagramType "${dt?.id ?? "?"}": label ontbreekt`);
  if (!dt?.style) fouten.push(`DiagramType "${dt?.id ?? "?"}": style (StyleType-id) ontbreekt`);
  if (dt?.versie !== undefined && !isProfielVersie(dt.versie)) {
    fouten.push(`DiagramType "${dt?.id ?? "?"}": versie "${dt.versie}" is geen versie als "1.2.3"`);
  }
  if (!Array.isArray(dt?.elementTypes) || dt.elementTypes.length === 0) {
    fouten.push(`DiagramType "${dt?.id ?? "?"}": elementTypes ontbreekt of is leeg`);
    return fouten;
  }
  const gezien = new Set();
  for (const et of dt.elementTypes) {
    fouten.push(...valideerElementType(dt.id, et));
    if (et?.id) {
      if (gezien.has(et.id)) fouten.push(`DiagramType "${dt.id}": dubbel ElementType-id "${et.id}"`);
      gezien.add(et.id);
    }
  }
  // Hiërarchie (P02): optioneel connectortype-id — of een lijstje, bv.
  // ["bevat", "compositie"] — dat de bevat-relatie(s) vormt; de
  // elementen-browser nest elementen langs die relaties (in die volgorde
  // gestapeld). Een entry mag ook {type, omgekeerd} zijn wanneer de pijl
  // náár de ouder wijst (bv. DMN-requirements naar de beslissing).
  for (const hier of [].concat(dt.hierarchie || [])) {
    const hierId = typeof hier === "string" ? hier : hier?.type;
    const doelwit = dt.elementTypes.find((et) => et?.id === hierId);
    if (!doelwit) {
      fouten.push(`DiagramType "${dt.id}": hierarchie verwijst naar onbekend ElementType "${hierId}"`);
    } else if (!doelwit.isConnector) {
      fouten.push(`DiagramType "${dt.id}": hierarchie "${hierId}" is geen connector-type`);
    } else if (typeof hier === "object" && hier?.subtype && !(doelwit.subtypes || []).some((st) => st?.id === hier.subtype)) {
      fouten.push(`DiagramType "${dt.id}": hierarchie verwijst naar onbekend elementsubtype "${hier.subtype}" van "${hierId}"`);
    }
  }
  // containerVoor (één id of een lijst, 20-10): elk id bestaat en is een connector-type
  // (abstract of niet: dat controleert normaliseerErfenis).
  for (const et of dt.elementTypes) {
    for (const cid of lidConnectoren(et)) {
      const c = dt.elementTypes.find((x) => x?.id === cid);
      if (!c) fouten.push(`DiagramType "${dt.id}", ElementType "${et?.id}": containerVoor verwijst naar onbekend ElementType "${cid}"`);
      else if (!c.isConnector) fouten.push(`DiagramType "${dt.id}", ElementType "${et?.id}": containerVoor "${cid}" is geen connector-type`);
    }
  }
  // Betekenis (aard, facetten) en weergave (layoutStijlen): types/layoutStijl.js.
  fouten.push(...valideerAardEnFacetten(dt));
  fouten.push(...valideerSubtypes(dt));
  // Vormen als gegevens (M3, 2026-11-04): types/shapeType.js.
  const shapeIds = new Set();
  for (const st of dt.shapeTypes || []) {
    fouten.push(...valideerShapeType(st));
    if (st?.id && shapeIds.has(st.id)) fouten.push(`DiagramType "${dt.id}": dubbel ShapeType-id "${st.id}"`);
    if (st?.id) shapeIds.add(st.id);
  }
  for (const stijl of dt.layoutStijlen || []) fouten.push(...valideerLayoutStijl(dt, stijl));
  // Verbindingsregels: 1..* per connector, en verwijzingen moeten bestaan.
  for (const et of dt.elementTypes) {
    if (!et?.isConnector) continue;
    const regels = verbindingsregelsVan(et);
    if (!regels.length || regels.some((r) => !r.bron.length || !r.doel.length)) {
      fouten.push(
        `DiagramType "${dt.id}", connector "${et.id}": minimaal één verbindingsregel met bron én doel vereist`
      );
    }
    for (const [ri, regel] of regels.entries()) {
      for (const kant of ["bron", "doel"]) {
        for (const doelId of regel[kant]) {
          if (!gezien.has(doelId)) {
            fouten.push(
              `DiagramType "${dt.id}", connector "${et.id}", regel ${ri + 1}: ${kant} verwijst naar onbekend ElementType "${doelId}"`
            );
          }
        }
      }
    }
  }
  return fouten;
}

/**
 * Registreer een DiagramType. Gooit bij een ongeldig contract, zodat een
 * profiel-fout bij het laden zichtbaar wordt.
 * @param {DiagramType} descriptor
 */
export function registreerDiagramType(descriptor) {
  const fouten = valideerDiagramType(descriptor);
  if (fouten.length > 0) {
    throw new Error(`Ongeldig DiagramType:\n- ${fouten.join("\n- ")}`);
  }
  if (_diagramTypes.has(descriptor.id)) {
    throw new Error(`DiagramType "${descriptor.id}" is al geregistreerd`);
  }
  // In place: de activiteiten houden ditzelfde object vast (descriptor-prop).
  // Code op id (codeRegister.js): hooks, resolvers en eigen layouts krijgen een vaste id, vóór
  // het uitvlakken, zodat een geërfde hook de id van zijn eigenaar houdt.
  meldCodeAan(descriptor);
  normaliseerErfenis(descriptor);
  vulSuperprofielAan(descriptor);
  vulLayoutsAan(descriptor);
  // Elk geregistreerd profiel heeft een versie (types/profielVersie.js).
  if (!descriptor.versie) descriptor.versie = STANDAARD_PROFIELVERSIE;
  (descriptor.shapeTypes || []).forEach(registreerShapeType);
  _diagramTypes.set(descriptor.id, descriptor);
}

/**
 * Registreer of vervang een DiagramType (zelfde validatie). Voor de
 * meta-editor (plan §8.9): een bewerkt profiel opnieuw registreren zonder
 * pagina-herlaad.
 * @param {DiagramType} descriptor
 */
export function vervangDiagramType(descriptor) {
  const fouten = valideerDiagramType(descriptor);
  if (fouten.length > 0) {
    throw new Error(`Ongeldig DiagramType:\n- ${fouten.join("\n- ")}`);
  }
  // Code op id (codeRegister.js): hooks, resolvers en eigen layouts krijgen een vaste id, vóór
  // het uitvlakken, zodat een geërfde hook de id van zijn eigenaar houdt.
  meldCodeAan(descriptor);
  normaliseerErfenis(descriptor);
  vulSuperprofielAan(descriptor);
  vulLayoutsAan(descriptor);
  // Elk geregistreerd profiel heeft een versie (types/profielVersie.js).
  if (!descriptor.versie) descriptor.versie = STANDAARD_PROFIELVERSIE;
  (descriptor.shapeTypes || []).forEach(registreerShapeType);
  _diagramTypes.set(descriptor.id, descriptor);
}

/**
 * @param {string} id
 * @returns {DiagramType|undefined}
 */
export function getDiagramType(id) {
  return _diagramTypes.get(id);
}

/** @returns {DiagramType[]} alle geregistreerde diagramtypen, in registratievolgorde */
export function alleDiagramTypes() {
  return [..._diagramTypes.values()];
}

/** Alleen voor tests: maak het register leeg. */
export function _resetVoorTests() {
  _diagramTypes.clear();
}
