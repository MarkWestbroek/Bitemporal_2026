// @ts-check
/**
 * afgeleid — is een veld of element (bv. een relatie) **afgeleid**, dus berekend
 * in plaats van vastgelegd? De UML-notatie zet er een "/" voor (UML 2.5.1
 * §9.5.4 Property, §11.5.4 Association), voor attributen én relaties.
 *
 * Profielen noemen die eigenschap verschillend: puur-uml, canoniek en SysML
 * `afgeleid`, MIM `indicatieAfleidbaar`. Daarom wijst een profiel declaratief
 * aan welke van zijn eigenschappen "afgeleid" betekent (M3:
 * `PropertyType.betekenis: "afgeleid"`); de motor kent de namen niet.
 * Daarnaast blijven de oude vormen werken:
 *   - `data.afgeleid === true` (de bestaande conventie op velden);
 *   - `FieldType.afgeleid` / `ElementType.afgeleid` (elk voorkomen van het type
 *     is afgeleid, bv. canoniek `afgeleidVeld`).
 *
 * Puur en store-loos.
 */

/**
 * @param {Record<string, any>|null|undefined} data - `element.data` of `veld.data`
 * @param {{afgeleid?: boolean, properties?: Array<{key?: string, betekenis?: string}>}|null|undefined} [type]
 *   - het FieldType of ElementType (voor `afgeleid` en de property-betekenis)
 * @returns {boolean}
 */
export function isAfgeleid(data, type = null) {
  if (type?.afgeleid) return true;
  if (!data) return false;
  if (data.afgeleid === true) return true;
  for (const p of type?.properties || []) {
    if (p?.betekenis === "afgeleid" && p.key && data[p.key] === true) return true;
  }
  return false;
}

/** UML-zichtbaarheid → teken (UML 2.5.1 §7.4). EA schrijft Public/Private/…. */
const ZICHTBAARHEID_TEKEN = { public: "+", private: "-", protected: "#", package: "~" };
/** Booleaanse betekenis → UML-eigenschapsstring, in vaste volgorde. */
const EIGENSCHAPPEN = [
  ["geordend", "ordered"],
  ["nietUniek", "nonunique"],
  ["alleenLezen", "readOnly"],
  ["id", "id"],
  ["query", "query"],
];

/**
 * De UML-aanvulling van een veld (attribuut, rol): wat er naast naam en type
 * getoond wordt, volgens de `betekenis` van de properties van het veldtype.
 * Zonder betekenis-properties: allemaal leeg — bestaande profielen ongewijzigd.
 *
 * @param {Record<string, any>|null|undefined} data
 * @param {{properties?: Array<{key?: string, betekenis?: string}>}|null|undefined} type
 * `statisch` (onderstreept) en `abstract` (cursief) zijn tekenwijzen van de hele regel (UML 2.5.1
 * §9.4.4, §9.6.4), geen tekst; de tekenaar past ze toe (tekenaar/inhoud.js).
 * @returns {{zichtbaarheid: string, kardinaliteit: string, standaardwaarde: string, eigenschappen: string[], statisch: boolean, abstract: boolean}}
 */
export function veldAanvulling(data, type) {
  const uit = { zichtbaarheid: "", kardinaliteit: "", standaardwaarde: "", eigenschappen: [], statisch: false, abstract: false };
  if (!data) return uit;
  const waardeVan = (betekenis) => {
    const p = (type?.properties || []).find((x) => x?.betekenis === betekenis && x.key);
    return p ? data[p.key] : undefined;
  };
  const z = waardeVan("zichtbaarheid");
  if (z) uit.zichtbaarheid = ZICHTBAARHEID_TEKEN[String(z).toLowerCase()] || "";
  const k = waardeVan("kardinaliteit");
  if (k !== undefined && k !== null && String(k).trim()) uit.kardinaliteit = String(k).trim();
  const s = waardeVan("standaardwaarde");
  if (s !== undefined && s !== null && String(s).trim()) uit.standaardwaarde = String(s).trim();
  for (const [betekenis, tekst] of EIGENSCHAPPEN) if (waardeVan(betekenis) === true) uit.eigenschappen.push(tekst);
  uit.statisch = waardeVan("statisch") === true;
  uit.abstract = waardeVan("abstract") === true;
  return uit;
}

/**
 * Het element zonder zichtbaarheid op zijn velden: voor een diagram met "zichtbaarheid verbergen"
 * (`diagram.verbergZichtbaarheid`, Mark 07-12; EA "Show Qualifiers and Visibility Indicators" uit,
 * `HideQuals=1`). Het model houdt de zichtbaarheid; alleen de + - # ~ vóór de naam valt weg.
 * Gedeeld door het canvas (ElementNode) en de tekenaar (voorkomen.js).
 * @param {any} element
 */
export function zonderZichtbaarheid(element) {
  if (!element?.compartimenten?.some((c) => (c.velden || []).some((v) => v?.data?.zichtbaarheid))) return element;
  return {
    ...element,
    compartimenten: element.compartimenten.map((c) => ({
      ...c,
      velden: (c.velden || []).map((v) => {
        if (!v?.data?.zichtbaarheid) return v;
        const { zichtbaarheid, ...rest } = v.data;
        return { ...v, data: rest };
      }),
    })),
  };
}
