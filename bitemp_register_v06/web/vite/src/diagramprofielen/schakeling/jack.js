// @ts-check
/**
 * jack — een jack met schakelcontact (Schakeling 1.63.0, vraag Mark 25-12).
 *
 * Zonder plug ligt elk schakelcontact tegen zijn eigen contact: TN tegen T (tip), RN tegen R (ring), SN tegen S
 * (sleeve). Een plug erin tilt ze op. Daar leunen schema's op: een lege effectloop geeft het signaal door, een
 * lege ingang ligt aan aarde.
 *
 * De paren volgen uit de namen van de pootjes, of uit de nummers als de namen leeg zijn (KiCad):
 *  - `T`/`TN`, `R`/`RN`, `S`/`SN`      één bus;
 *  - `R1`/`R1N`                        één bus met vier contacten: het cijfer hoort bij de ring;
 *  - `T1`/`TN1`, `T_TOP`/`TN_TOP`      een dubbele jack: elke bus heeft zijn eigen plug.
 *
 * De vertaler (spice.js) maakt van elk paar een weerstand: 0,01 ohm zonder plug, 1 gigaohm met plug, zoals bij een
 * schakelaar. Of er een plug in zit, zegt de simulatie (`stand[id].plug`); zonder stand zit hij er niet in.
 */
import { kaleNaam } from "./chipmodellen.js";

/** Hoe een bus van een dubbele jack heet voor de lezer. */
const BUSNAAM = /** @type {Record<string, string>} */ ({ TOP: "boven", BOT: "onder" });

/** De soorten waarin een jack kan voorkomen: een geïmporteerd symbool staat soms als ic of onderdeel. */
const SOORTEN = new Set(["stekker", "ic", "onderdeel"]);

/** De naam waarop we herkennen: de naam van het pootje, anders het nummer. */
const penNaam = (/** @type {any} */ p) => {
  const naam = kaleNaam(p.naam || "");
  return naam && naam !== "~" ? naam : kaleNaam(String(p.data?.nummer ?? ""));
};

/**
 * De bussen van een jack met hun schakelcontacten; leeg als dit geen jack met schakelcontacten is.
 * @param {any} element
 * @param {any[]} pootjes
 * @returns {{bus: string, label: string, tip: {pen: string, pootje: any}, paren: {pen: string, contact: any, schakel: any}[]}[]}
 *   `bus`: leeg bij een enkele jack, anders `TOP`, `BOT`, `1`, `2`; `tip`: waar het signaal van de plug binnenkomt.
 */
export function jackBussen(element, pootjes) {
  if (!SOORTEN.has(element?.elementType)) return [];
  const opNaam = new Map(pootjes.map((p) => [penNaam(p), p]));
  // Een ic met toevallig een pootje T en TN is geen jack: hij heeft ook een sleeve.
  if (element.elementType !== "stekker" && ![...opNaam.keys()].some((n) => /^S(\d|_\w+)?$/.test(n))) return [];
  /** @type {Map<string, {pen: string, contact: any, schakel: any}[]>} */
  const perBus = new Map();
  for (const [naam, schakel] of opNaam) {
    const m = /^([TRS])(\d?)N(\d?)(?:_(\w+))?$/.exec(naam);
    if (!m) continue;
    const [, letter, ring, nummer, plek] = m;
    const bus = plek || nummer;
    const pen = `${letter}${ring}${nummer}${plek ? `_${plek}` : ""}`;
    const contact = opNaam.get(pen);
    if (!contact) continue;
    if (!perBus.has(bus)) perBus.set(bus, []);
    perBus.get(bus)?.push({ pen, contact, schakel });
  }
  const volgorde = (/** @type {string} */ pen) => "TRS".indexOf(pen[0]);
  const rang = (/** @type {string} */ bus) => (bus === "TOP" ? "0" : bus);
  return [...perBus].sort(([a], [b]) => rang(a).localeCompare(rang(b))).map(([bus, paren]) => {
    paren.sort((a, b) => volgorde(a.pen) - volgorde(b.pen) || a.pen.localeCompare(b.pen));
    const tipPen = /^\d$/.test(bus) ? `T${bus}` : bus ? `T_${bus}` : "T";
    const tip = opNaam.get(tipPen);
    return { bus, label: BUSNAAM[bus] || bus, tip: tip ? { pen: tipPen, pootje: tip } : { pen: paren[0].pen, pootje: paren[0].contact }, paren };
  });
}
