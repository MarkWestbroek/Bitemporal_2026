// @ts-check
/**
 * lijnvorm — de lijndata die een lijnbewerking op een diagram zet (`diagram.lijnen[connector]`,
 * via createDiagramStore.zetLijnen). Gedeeld door het rechtsklikmenu van het canvas en de
 * assistent/MCP (`lijnen` in het plan; Mark 07-11: "kan de MCP ook lijntypes wijzigen?").
 *
 *  - vorm: bezier (krom), hoekig, recht, boom; een nieuwe vorm wist de knikken (die winnen anders).
 *  - hoeken: "rond" bij de vorm hoekig = afgeronde hoeken (EA Orthogonal - Rounded); de knikken blijven.
 *  - boomstijl (EA "tree style"): haakse vorm, uiteinden vast aan de kant van ouder en kind.
 *    Bij een verbinding die van kind naar ouder wijst (generalisatie, specialisatie;
 *    types/layoutStijl.wijstNaarOuder) is het doel de ouder: handles gespiegeld en
 *    `boomOuder: "doel"`, zodat de lat bij de ouder ligt (zwevendeRand.boomPunten).
 *  - uiteinden vastzetten: een zijde of `null` (automatisch).
 */

/** De lijnvormen, met hun Nederlandse naam. */
export const LIJNVORMEN = Object.freeze({ bezier: "krom", hoekig: "hoekig", recht: "recht", boom: "boom" });

/**
 * Lijnstijlen die een vorm met een extra zijn: `afgerond` = hoekig met ronde hoeken (EA's
 * Orthogonal - Rounded, Mark 08-12; `hoeken: "rond"`, zie canvas/haakseLijn.js).
 */
export const LIJNSTIJLEN = Object.freeze({ ...LIJNVORMEN, afgerond: "afgerond" });

/**
 * De lijndata voor een lijnstijl. `hoekig` zet de hoeken weer scherp (null wist de vlag); de
 * andere vormen laten `hoeken` staan, daar doet hij niets.
 * @param {string} stijl - een sleutel van LIJNSTIJLEN
 */
export function stijlLijn(stijl) {
  if (stijl === "afgerond") return { vorm: "hoekig", hoeken: "rond" };
  if (stijl === "hoekig") return { vorm: "hoekig", hoeken: null };
  return { vorm: stijl };
}

/** De lijnstijl van lijndata of een presentatie (omgekeerde van stijlLijn). */
/**
 * De lijnstijl die het lijnmenu aanvinkt: de keuze op het diagram, anders de vorm van het
 * connectortype (`edgePresentatie`, aangevuld door `hooks.edgePresentatie`), anders de kromme.
 * Zonder dit stond het vinkje bij een hoekig type op "Kromme" (Mark 09-12, de draad van Schakeling).
 * @param {any} lijn - de lijn zoals hij op het diagram ligt (effectieveLijn)
 * @param {any} [connectorType]
 * @param {any} [connector]
 * @param {Record<string, any>} [elements]
 */
export function getoondeStijl(lijn, connectorType = null, connector = null, elements = {}) {
  const eigen = stijlVan(lijn);
  if (eigen) return eigen;
  let vanHook = null;
  try {
    vanHook = connector ? connectorType?.hooks?.edgePresentatie?.(connector, { elements }) : null;
  } catch {
    vanHook = null; // een profielregel mag het menu niet laten vallen
  }
  return stijlVan({ ...(connectorType?.edgePresentatie || {}), ...(vanHook || {}) }) || "bezier";
}

export const stijlVan = (lijn) => (lijn?.vorm === "hoekig" && lijn?.hoeken === "rond" ? "afgerond" : lijn?.vorm || null);

/** Kanten in het Nederlands → handle-zijde. */
export const ZIJDE = Object.freeze({ boven: "top", onder: "bottom", links: "left", rechts: "right" });

/** Per kant waar de ouder staat t.o.v. het kind: [zijde van de ouder, zijde van het kind]. */
const BOOM_ZIJDEN = {
  boven: ["bottom", "top"],
  onder: ["top", "bottom"],
  links: ["right", "left"],
  rechts: ["left", "right"],
};
export const BOOM_KANTEN = Object.freeze(Object.keys(BOOM_ZIJDEN));

/**
 * Lijndata voor de boomstijl.
 * @param {string} kant - waar de ouder staat t.o.v. het kind (boven, onder, links, rechts)
 * @param {boolean} [ouderAanDoel] - de verbinding wijst van kind naar ouder (generalisatie)
 */
export function boomLijn(kant, ouderAanDoel = false) {
  const [ouder, kind] = BOOM_ZIJDEN[kant] || BOOM_ZIJDEN.boven;
  // null (niet undefined) wist een oude vlag; null overleeft ook JSON in de sync-ops.
  return ouderAanDoel
    ? { vorm: "boom", knikken: [], sourceHandle: `source-${kind}`, targetHandle: `target-${ouder}`, boomOuder: "doel" }
    : { vorm: "boom", knikken: [], sourceHandle: `source-${ouder}`, targetHandle: `target-${kind}`, boomOuder: null };
}

/**
 * De verbindingen waarvan `ouderId` de ouder is: de bron, of het doel bij een verbinding die van
 * kind naar ouder wijst. Zelf-lussen tellen niet mee (die hebben hun eigen vorm).
 * @param {Record<string, any>} elements
 * @param {string} ouderId
 * @param {(elementType: string) => boolean} isConnector
 * @param {(elementType: string, element?: any) => boolean} wijstNaarOuder - krijgt ook het element: een
 *   elementsubtype kan de richting bepalen (de ruit van een UML-associatie)
 */
export function boomKinderen(elements, ouderId, isConnector, wijstNaarOuder) {
  return Object.values(elements || {}).filter(
    (c) => c?.source && c?.target && c.source !== c.target && isConnector(c.elementType) && (wijstNaarOuder(c.elementType, c) ? c.target === ouderId : c.source === ouderId)
  );
}
