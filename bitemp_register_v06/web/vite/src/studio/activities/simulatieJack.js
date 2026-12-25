/**
 * Jacks met een schakelcontact in de simulatie (Schakeling: `soort: "jack"` in `bedienbaar`).
 *
 * Zonder plug verbindt het schakelcontact de tip met zijn vaste contact (T met TN): een lege
 * effectlus geeft het signaal door, een ongepatchte ingang ligt aan wat er op TN staat. Met een
 * plug is dat contact open. De vertaler (spice.js) zet het om naar een weerstand; dit bestand
 * bepaalt alleen *wanneer* de plug erin zit.
 *
 * Dat is in twee gevallen zo: de gebruiker deed hem erin (`stand[id].plug`), of er staat een bron
 * op de knoop van de tip. Wie een toon op een jack zet, bedoelt dat er een kabel in zit; hetzelfde
 * geldt voor GATE, CV, CUTOFF en MOD, die bij live een bron krijgen. Dat tweede geval is afgeleid:
 * het verandert de stand van de gebruiker niet en is geen bediening. Haal je de toon weg, dan geldt
 * weer wat de gebruiker koos. Een meter of "Luister" telt niet: meten belast niet.
 */

/**
 * De knopen waar de simulatie zelf een bron op zet.
 * @param {{invoer?: {knoop?: string}|null, live?: boolean, poorten?: Record<string, string|null>|null}} wat
 *   `poorten`: de knopen van GATE, CV, CUTOFF en MOD (poortenVan); alleen live zet er een bron op
 * @returns {Set<string>} de namen, in kleine letters
 */
export function gevoedeKnopen({ invoer, live, poorten }) {
  const uit = new Set();
  if (invoer?.knoop) uit.add(String(invoer.knoop).toLowerCase());
  if (live) for (const k of Object.values(poorten || {})) if (k) uit.add(String(k).toLowerCase());
  return uit;
}

/**
 * De jacks waar de plug in zit doordat er een bron op hun tip staat.
 * @param {{id: string, soort: string, knoop?: string|null}[]} bedienbaar
 * @param {Set<string>} gevoed
 * @returns {string[]} de id's
 */
export function jacksDoorBron(bedienbaar, gevoed) {
  return (bedienbaar || []).filter((b) => b.soort === "jack" && b.knoop && gevoed.has(String(b.knoop).toLowerCase())).map((b) => b.id);
}

/**
 * De stand voor de vertaler: die van de gebruiker, met de plug erin bij de jacks met een bron.
 * @template {Record<string, any>} S
 * @param {S|undefined} stand
 * @param {string[]} doorBron
 * @returns {S}
 */
export function standMetBron(stand, doorBron) {
  if (!doorBron.length) return /** @type {S} */ (stand || {});
  return /** @type {S} */ ({ ...stand, ...Object.fromEntries(doorBron.map((id) => [id, { ...stand?.[id], plug: true }])) });
}

/** Zit de plug erin: door de gebruiker of door een bron. */
export const plugErin = (b, doorBron) => !!b.plug || doorBron.includes(b.id);

/**
 * De pen van de tip in het model, om het plugje bij te tekenen (een dubbele jack heeft er twee).
 * @param {Record<string, any>} elements
 * @param {{id: string, element?: string, pen?: string}} b
 * @returns {string|null} het id van de pen (op naam, anders op nummer), of null als hij er niet is
 */
export function penVan(elements, b) {
  const ouder = b.element ?? b.id;
  const pen = String(b.pen || "").toUpperCase();
  if (!pen) return null;
  const vanOuder = Object.keys(elements).filter((id) => elements[id]?.data?.randVan === ouder);
  // Een KiCad-symbool met lege pennamen: dan is `pen` het nummer van de pen.
  return vanOuder.find((id) => String(elements[id].naam || "").toUpperCase() === pen) ?? vanOuder.find((id) => String(elements[id].data?.nummer ?? "").toUpperCase() === pen) ?? null;
}
