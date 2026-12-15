// @ts-check
/**
 * Een midi-keyboard als invoer van de simulatie: de toets zet de toonhoogte van de toon op de
 * gekozen knoop, loslaten maakt hem stil (de toon is dan het poortsignaal). Eén stem: de laatst
 * ingedrukte toets klinkt; laat je die los terwijl je een andere vasthoudt, dan klinkt die weer
 * (zoals een monofone synthesizer).
 *
 * De browser vraagt toestemming (Web MIDI); zonder keyboard of zonder Web MIDI staat dat in de
 * melding en gebeurt er verder niets.
 */

/** De frequentie van een midi-noot (69 = A4 = 440 Hz). */
export const midiNaarHz = (/** @type {number} */ noot) => 440 * 2 ** ((noot - 69) / 12);

const NAMEN = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** De naam van een midi-noot (60 = C4). */
export const nootNaam = (/** @type {number} */ noot) => `${NAMEN[noot % 12]}${Math.floor(noot / 12) - 1}`;

/**
 * Verwerkt één midi-bericht op de lijst van ingedrukte toetsen.
 * @param {number[]} ingedrukt de toetsen die nu vastgehouden worden, de laatste achteraan
 * @param {ArrayLike<number>} bericht de bytes van het midi-bericht
 * @returns {{ingedrukt: number[], noot: number|null} | null} de nieuwe lijst en de noot die nu
 *   klinkt (null: stil); null als het bericht geen toets is
 */
export function verwerkMidi(ingedrukt, bericht) {
  const soort = bericht[0] & 0xf0, noot = bericht[1], kracht = bericht[2];
  let nieuw;
  if (soort === 0x90 && kracht > 0) nieuw = [...ingedrukt.filter((n) => n !== noot), noot];
  else if (soort === 0x80 || (soort === 0x90 && kracht === 0)) nieuw = ingedrukt.filter((n) => n !== noot);
  else return null;
  return { ingedrukt: nieuw, noot: nieuw.length ? nieuw[nieuw.length - 1] : null };
}

/**
 * Een regelaar (control change): het nummer en de waarde, of null als het bericht dat niet is.
 * CC 1 is het mod wheel.
 * @param {ArrayLike<number>} bericht
 * @returns {{cc: number, waarde: number} | null}
 */
export function ccVan(bericht) {
  return (bericht[0] & 0xf0) === 0xb0 ? { cc: bericht[1], waarde: bericht[2] } : null;
}

/**
 * Luistert naar alle midi-ingangen (ook een keyboard dat je later aansluit).
 * @param {(noot: number|null) => void} opNoot de noot die nu klinkt, of null (stil)
 * @param {(melding: string) => void} opMelding wat er aangesloten is, of waarom het niet gaat
 * @param {(cc: number, waarde: number) => void} [opCC] een regelaar (CC 1 = mod wheel), waarde 0–127
 * @returns {Promise<() => void>} stoppen
 */
export async function luisterMidi(opNoot, opMelding, opCC) {
  const nav = /** @type {any} */ (navigator);
  if (!nav.requestMIDIAccess) {
    opMelding("Deze browser kent geen midi (Web MIDI); probeer Chrome of Edge.");
    return () => {};
  }
  /** @type {any} */
  let toegang;
  try {
    toegang = await nav.requestMIDIAccess();
  } catch {
    opMelding("Geen toestemming voor midi.");
    return () => {};
  }
  let ingedrukt = /** @type {number[]} */ ([]);
  const bij = (/** @type {any} */ e) => {
    const c = ccVan(e.data);
    if (c) return opCC?.(c.cc, c.waarde);
    const r = verwerkMidi(ingedrukt, e.data);
    if (!r) return;
    ingedrukt = r.ingedrukt;
    opNoot(r.noot);
  };
  const koppel = () => {
    const namen = [];
    for (const ingang of toegang.inputs.values()) {
      ingang.onmidimessage = bij;
      namen.push(ingang.name || "midi");
    }
    opMelding(namen.length ? `Midi: ${namen.join(", ")}` : "Geen midi-keyboard gevonden; sluit er een aan.");
  };
  koppel();
  toegang.onstatechange = koppel;
  return () => {
    toegang.onstatechange = null;
    for (const ingang of toegang.inputs.values()) ingang.onmidimessage = null;
  };
}
