// @ts-check
/**
 * buitenlabel — aan welke kant van de vorm het buitenlabel staat (`naamLabel: "buiten"`).
 *
 * Standaard onder de vorm. Een randelement (BPMN boundary event, pin, poort) zit op de rand van
 * zijn gastheer; onder het element ligt dan vaak de gastheer zelf en viel het label in diens
 * naam (gemeld door AI-INRICHTEN, Mark 09-12: de timer op de bovenrand van een taak). Daarom
 * staat het label van een randelement aan de buitenkant van de gastheer: boven bij de bovenrand,
 * links bij de linkerrand, enzovoort.
 *
 * Canvas (ElementNode.jsx) en tekenaar (tekenaar/index.js) vragen het hier; zuiver, geen DOM.
 */

/** @typedef {"onder" | "boven" | "links" | "rechts"} LabelZijde */

/**
 * De rand van de gastheer waar het midden van het randelement het dichtst bij ligt.
 * @param {{x: number, y: number}} positie - linkerbovenhoek van het randelement, relatief aan de gastheer
 * @param {{w: number, h: number}} maat - maat van het randelement
 * @param {{w: number, h: number}} gastheer - maat van de gastheer
 * @returns {LabelZijde}
 */
export function buitenlabelZijde(positie, maat, gastheer) {
  if (!positie || !gastheer?.w || !gastheer?.h) return "onder";
  const cx = positie.x + (maat?.w || 0) / 2;
  const cy = positie.y + (maat?.h || 0) / 2;
  // Bij gelijke afstand (een hoek) wint onder, dan boven: zo stond het label altijd al.
  /** @type {[LabelZijde, number][]} */
  const afstanden = [
    ["onder", Math.abs(gastheer.h - cy)],
    ["boven", Math.abs(cy)],
    ["rechts", Math.abs(gastheer.w - cx)],
    ["links", Math.abs(cx)],
  ];
  return afstanden.reduce((beste, kandidaat) => (kandidaat[1] < beste[1] ? kandidaat : beste))[0];
}
