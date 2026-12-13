// @ts-check
/**
 * simulatieTekens — tekens van een simulatie over een getekend diagram (13-12, gedeeld door de
 * proces-simulatie in simulatieActivity.jsx en de schakeling in simulatieSchakeling.jsx).
 *
 * Een simulatie tekent het diagram met `tekenDiagram` en zet er daarna eigen SVG-elementen in:
 * een rand om een taak, een bol met een telling, een led die oplicht. Die elementen krijgen de
 * klasse `sim-teken`, zodat ze bij de volgende ronde weg kunnen en de omvang van een vorm ze
 * niet meetelt. Het model en de tekening zelf veranderen niet.
 */

export const SVG_NS = "http://www.w3.org/2000/svg";
export const TEKEN_KLASSE = "sim-teken";

/**
 * Een SVG-element met de klasse `sim-teken`.
 * @param {string} naam - bv. "rect", "circle", "text", "title", "g"
 * @param {Record<string, string | number>} [attrs]
 * @param {string} [tekst]
 * @returns {SVGElement}
 */
export function maakTeken(naam, attrs = {}, tekst = "") {
  const n = /** @type {SVGElement} */ (document.createElementNS(SVG_NS, naam));
  n.setAttribute("class", TEKEN_KLASSE);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (tekst) n.textContent = tekst;
  return n;
}

/** Haalt alle simulatietekens uit een getekend diagram. */
export function wisTekens(wortel) {
  wortel?.querySelectorAll(`.${TEKEN_KLASSE}`).forEach((n) => n.remove());
}

/**
 * De groep van een element in het getekende diagram (`g.dc-voorkomen[data-element-id]`).
 * @param {Element} wortel - de <svg>
 * @param {string} elementId
 * @returns {SVGGElement|null}
 */
export function groepVan(wortel, elementId) {
  return wortel.querySelector(`g.dc-voorkomen[data-element-id="${CSS.escape(elementId)}"]`);
}

/**
 * De omvang van een vorm: de vereniging van alles wat de vorm tekent, zonder het buitenlabel en
 * zonder simulatietekens, in de ruimte van de groep. `getBBox()` van een kind telt de eigen
 * transform van dat kind niet mee; een BPMN-event of gateway is een `<g transform="scale(1.8)">`,
 * dus zonder die transform viel de rand te klein en linksboven de vorm (gemeld door Mark 13-11).
 * Hetzelfde geldt voor een gedraaid of gespiegeld onderdeel in een schakeling.
 * @param {SVGGElement} g
 * @returns {{x: number, y: number, width: number, height: number}}
 */
export function omvangVan(g) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const kind of g.children) {
    if (kind.classList.contains(TEKEN_KLASSE) || kind.classList.contains("dc-buitenlabel")) continue;
    const b = /** @type {SVGGraphicsElement} */ (kind).getBBox?.();
    if (!b || (!b.width && !b.height)) continue;
    const m = /** @type {SVGGraphicsElement} */ (kind).transform?.baseVal?.consolidate()?.matrix;
    const hoeken = [
      [b.x, b.y],
      [b.x + b.width, b.y],
      [b.x, b.y + b.height],
      [b.x + b.width, b.y + b.height],
    ].map(([x, y]) => (m ? [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f] : [x, y]));
    for (const [x, y] of hoeken) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  return x0 === Infinity ? g.getBBox() : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}
