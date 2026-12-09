// @ts-check
/**
 * subtype — het **elementsubtype** (M3 `ElementSubtype`, lijst `ElementType.subtypes`; besluit
 * Mark 08-12-2026, plan "2026-12-09 Elementsubtype en de associatie in puur-uml").
 *
 * Een elementsubtype is een verbijzondering van een elementtype die **geen eigen type** is: het
 * element houdt zijn `elementType`, en één eigenschap van het element (`property`) kiest met haar
 * waarde (`value`) het elementsubtype. Zo is het omzetten een eigenschap wijzigen en geen
 * typewisseling. Eerste toepassing: de ruit van de UML-associatie (`aggregatie`: gedeeld of
 * samengesteld), zoals UML dat zelf doet (`Property.aggregation`, UML 2.5.1 §9.9.1).
 *
 * Het elementsubtype noemt alleen wat afwijkt van zijn type (`OVERSCHRIJFBAAR`); de kern legt het
 * over het type heen (`effectiefType`). `edgePresentatie` per sleutel, de rest als geheel. Volgorde
 * bij een lijn: type → elementsubtype → hook `edgePresentatie`.
 *
 * Regels (gevalideerd in `valideerSubtypes`):
 *  1. alle elementsubtypen van één type kiezen op dezelfde `property`, en elke `value` en elk `id`
 *     komt één keer voor: er past er dus hooguit één;
 *  2. die `property` bestaat als eigenschap van het type (na erfenis), en heeft zij keuzes
 *     (`opties`), dan is `value` er een van;
 *  3. geen waarde, of een waarde zonder elementsubtype, is het type zelf;
 *  4. `inPalet` (standaard **false**): een eigen knop in de taakbalk. Zonder eigen knop maak je
 *     het type en kies je daarna de waarde.
 *
 * Puur: geen stores, geen React.
 */

/** Wat een elementsubtype van zijn type mag overschrijven. */
export const OVERSCHRIJFBAAR = Object.freeze(["label", "kort", "icoon", "omschrijving", "stereotype", "kleur", "edgePresentatie", "aard", "ouderAanDoel", "taakbalkGroep"]);

const EIGEN = new Set(["id", "property", "value", "inPalet"]);

/** Scheidt type-id en elementsubtype-id in een soortsleutel ("associatie#compositie"). */
export const SUBTYPE_SCHEIDING = "#";

const gelijk = (a, b) => String(a ?? "") === String(b ?? "");

/**
 * Het elementsubtype dat bij dit element past, of null (het type zelf).
 * @param {any} elementType @param {any} element
 */
export function subtypeVan(elementType, element) {
  const lijst = elementType?.subtypes;
  if (!Array.isArray(lijst) || !lijst.length || !element) return null;
  for (const st of lijst) {
    const waarde = element.data?.[st.property];
    if (waarde !== undefined && waarde !== null && waarde !== "" && gelijk(waarde, st.value)) return st;
  }
  return null;
}

/**
 * Het type met een elementsubtype eroverheen. Zonder elementsubtype het type zelf (zelfde object).
 * @param {any} elementType @param {any} subtype
 */
export function metSubtype(elementType, subtype) {
  if (!elementType || !subtype) return elementType;
  const uit = { ...elementType };
  for (const k of OVERSCHRIJFBAAR) {
    if (subtype[k] === undefined) continue;
    uit[k] = k === "edgePresentatie" ? { ...(elementType.edgePresentatie || {}), ...(subtype.edgePresentatie || {}) } : subtype[k];
  }
  // Niet opsombaar: wie het type doorgeeft of serialiseert, krijgt deze markering niet mee.
  Object.defineProperty(uit, "_subtype", { value: subtype.id, enumerable: false });
  return uit;
}

/** Het type zoals het voor dit element geldt. @param {any} elementType @param {any} element */
export const effectiefType = (elementType, element) => metSubtype(elementType, subtypeVan(elementType, element));

/**
 * De soort van een element als sleutel: het type-id, of "type#elementsubtype". Voor wie per soort
 * een lijst bijhoudt (leesvolgorde, boomstijl) en dus ook het elementsubtype moet onderscheiden.
 * @param {any} elementType @param {any} element
 */
export function soortSleutel(elementType, element) {
  const st = subtypeVan(elementType, element);
  const id = elementType?.id ?? element?.elementType;
  return st ? `${id}${SUBTYPE_SCHEIDING}${st.id}` : id;
}

/** De sleutel van een type met een bekend elementsubtype. */
export const sleutelVoor = (typeId, subtypeId) => (subtypeId ? `${typeId}${SUBTYPE_SCHEIDING}${subtypeId}` : typeId);

/** @param {string} sleutel @returns {{typeId: string, subtypeId: string|null}} */
export function splitsSleutel(sleutel) {
  const i = String(sleutel ?? "").indexOf(SUBTYPE_SCHEIDING);
  return i < 0 ? { typeId: sleutel, subtypeId: null } : { typeId: sleutel.slice(0, i), subtypeId: sleutel.slice(i + 1) };
}

/**
 * Het type zelf en elk elementsubtype, elk als effectief type met zijn sleutel.
 * @param {any} elementType
 * @returns {{sleutel: string, type: any, subtype: any|null}[]}
 */
export function soortenVan(elementType) {
  if (!elementType) return [];
  return [
    { sleutel: elementType.id, type: elementType, subtype: null },
    ...(elementType.subtypes || []).map((st) => ({ sleutel: sleutelVoor(elementType.id, st.id), type: metSubtype(elementType, st), subtype: st })),
  ];
}

/**
 * Het effectieve type bij een soortsleutel ("associatie#compositie"), of undefined.
 * @param {Record<string, any>} elementTypesById @param {string} sleutel
 */
export function typeVoorSleutel(elementTypesById, sleutel) {
  const { typeId, subtypeId } = splitsSleutel(sleutel);
  const et = elementTypesById?.[typeId];
  if (!et || !subtypeId) return et;
  const st = (et.subtypes || []).find((s) => s.id === subtypeId);
  return st ? metSubtype(et, st) : et;
}

/**
 * De beginwaarden die een nieuw element van dit elementsubtype krijgt.
 * @param {any} subtype @returns {Record<string, any>}
 */
export const beginwaarden = (subtype) => (subtype ? { [subtype.property]: subtype.value } : {});

/**
 * Erfenis: de elementsubtypen van de ouder, met die van het kind eroverheen. Per id wint het
 * kind, en dan in zijn geheel: de velden van de twee worden niet samengevoegd.
 * @param {any[]|undefined} vanOuder @param {any[]|undefined} vanKind
 */
export function voegSubtypesSamen(vanOuder, vanKind) {
  if (!vanOuder?.length) return vanKind;
  const eigen = new Map((vanKind || []).map((s) => [s.id, s]));
  return [...vanOuder.filter((s) => !eigen.has(s.id)).map((s) => ({ ...s })), ...(vanKind || [])];
}

/**
 * @param {any} dt - DiagramType (na erfenis)
 * @returns {string[]} fouten (leeg = ok)
 */
export function valideerSubtypes(dt) {
  const fouten = [];
  for (const et of dt?.elementTypes || []) {
    const lijst = et?.subtypes;
    if (lijst === undefined) continue;
    const waar = `DiagramType "${dt.id}", ElementType "${et.id}"`;
    if (!Array.isArray(lijst)) {
      fouten.push(`${waar}: subtypes moet een lijst zijn`);
      continue;
    }
    const ids = new Set();
    const waarden = new Set();
    const eigenschappen = new Set(lijst.map((s) => s?.property));
    if (eigenschappen.size > 1) fouten.push(`${waar}: elementsubtypen kiezen op verschillende eigenschappen (${[...eigenschappen].join(", ")}); het mag er één zijn`);
    for (const st of lijst) {
      if (!st?.id) fouten.push(`${waar}: een elementsubtype heeft geen id`);
      else if (ids.has(st.id)) fouten.push(`${waar}: elementsubtype "${st.id}" komt twee keer voor`);
      ids.add(st?.id);
      const prop = (et.properties || []).find((p) => p?.key === st?.property);
      if (!st?.property || !prop) fouten.push(`${waar}, elementsubtype "${st?.id}": eigenschap "${st?.property}" bestaat niet op het type`);
      if (st?.value === undefined || st?.value === null || st?.value === "") fouten.push(`${waar}, elementsubtype "${st?.id}": geen waarde (value); geen waarde is het type zelf`);
      else if (waarden.has(String(st.value))) fouten.push(`${waar}: waarde "${st.value}" hoort bij twee elementsubtypen`);
      // Een keuze is {waarde, label} of een kale tekst (zoals profielVersie.js ze ook leest).
      else if (Array.isArray(prop?.opties) && !prop.opties.some((o) => gelijk(o?.waarde ?? o, st.value))) fouten.push(`${waar}, elementsubtype "${st.id}": "${st.value}" is geen keuze van eigenschap "${st.property}"`);
      waarden.add(String(st?.value));
      for (const k of Object.keys(st || {})) {
        if (!EIGEN.has(k) && !OVERSCHRIJFBAAR.includes(k)) fouten.push(`${waar}, elementsubtype "${st.id}": "${k}" kan een elementsubtype niet overschrijven`);
      }
    }
  }
  return fouten;
}

/**
 * Past een hiërarchieregel (`DiagramType.hierarchie`) op deze connector? Een regel mag een
 * elementsubtype noemen (`{type: "associatie", subtype: "compositie"}`); bij registratie zet de
 * erfenis daar de voorwaarde `waar` bij (`{aggregatie: "samengesteld"}`), zodat wie de regel
 * toepast het elementtype niet nodig heeft. `waar` is afgeleid en niet opsombaar: het hoort niet
 * bij de definitie en komt niet in een geschreven profiel. Noemt de regel een abstract type, dan
 * geldt hij alleen voor de afstammelingen die dat elementsubtype hebben; voor de andere past hij
 * nooit.
 * @param {{type: string, subtype?: string, waar?: Record<string, any>}} regel @param {any} element
 */
export function pastHierarchieRegel(regel, element) {
  if (!regel || !element || regel.type !== element.elementType) return false;
  if (!regel.subtype) return true;
  if (!regel.waar) return false; // nog niet uitgewerkt (descriptor niet geregistreerd)
  return Object.entries(regel.waar).every(([k, v]) => gelijk(element.data?.[k], v));
}

/**
 * De hiërarchieregels van een DiagramType als lijst objecten.
 * @param {any} hierarchie @returns {{type: string, omgekeerd?: boolean, subtype?: string, waar?: Record<string, any>}[]}
 */
export const hierarchieRegels = (hierarchie) =>
  [].concat(hierarchie || []).map((h) => (typeof h === "string" ? { type: h } : h)).filter((h) => h?.type);

/** De eerste hiërarchieregel die op deze connector past, of undefined. */
export const hierarchieRegelVoor = (regels, element) => regels.find((h) => pastHierarchieRegel(h, element));
