// @ts-check
/**
 * paneel/uitSchema — een voorstel voor een paneel uit een schema (plan "Profiel Paneel", stap 3).
 *
 * Elke potmeter wordt een draaiknop, elke schakelaar een tuimelschakelaar, elke led een led en elke
 * stekker een poort. De naam komt uit de *functie* van het onderdeel ("attack"), anders uit zijn
 * nummer (P1). Alles staat in rijen op één front; schuiven doe je daarna zelf. Er is niets gemeten:
 * de knoppen tonen procenten, en de richting van een knop is die van de potmeter.
 *
 * Het voorstel heeft de vorm van een paneel uit code (`Paneel` in studio/simulatie-weergaven/
 * panelen.js); `modelUitPaneel` maakt er het model van. Puur.
 */
import { sleutelVan } from "./controle.js";

/** Elementtype in het schema → soort control. @type {Record<string, string>} */
const CONTROL = { potmeter: "knob", dubbelepotmeter: "knob", schakelaar: "toggle", led: "led" };

/** Rijen op het front, van boven naar beneden: soort → hoogte van de rij (mm). */
const RIJEN = /** @type {[string, number][]} */ ([["knob", 24], ["toggle", 18], ["led", 14], ["poort", 20]]);
const STEEK = 18, RAND = 12, PER_RIJ = 6;

const isLed = (/** @type {any} */ e) => e.elementType === "led" || (e.elementType === "diode" && /\bLED/i.test(`${e.data?.bibliotheek || ""}`));
const opNummer = (/** @type {{aan: string}} */ a, /** @type {{aan: string}} */ b) => a.aan.localeCompare(b.aan, "nl", { numeric: true });

/** Richting en signaal van een poort, geraden uit de naam van de stekker (GATE, CV, UIT). */
export function poortUitNaam(/** @type {string} */ naam) {
  const n = naam.toUpperCase();
  const richting = /OUT|UIT/.test(n) ? "uit" : "in";
  const signaal = /GATE/.test(n) ? "gate" : /TRIG/.test(n) ? "trigger" : /MIDI/.test(n) ? "midi" : /CV|CUTOFF|PITCH|MOD/.test(n) ? "cv" : "audio";
  return { richting, signaal };
}

/**
 * @param {Record<string, any>} elements van het schema
 * @param {Iterable<string>} onderdelen de elementen op dit schema (`spiceBereik`)
 * @param {{id?: string, naam?: string}} [opties] sleutel en naam van de module
 * @returns {{paneel: any, controls: Record<string, string>, poorten: Record<string, string>} | null}
 *   `controls`: sleutel → onderdeel; `poorten`: sleutel → stekker. Null: er is niets om op een paneel te zetten.
 */
export function paneelUitSchema(elements, onderdelen, { id, naam = "Paneel" } = {}) {
  /** @type {{id: string, aan: string, naam: string, soort: string}[]} */
  const gevonden = [];
  for (const oid of new Set(onderdelen)) {
    const e = elements[oid];
    if (!e) continue;
    const soort = isLed(e) ? "led" : e.elementType === "stekker" ? "poort" : CONTROL[e.elementType];
    if (soort) gevonden.push({ id: oid, aan: String(e.naam || ""), naam: String(e.data?.functie || "").trim() || String(e.naam || "") || soort, soort });
  }
  if (!gevonden.length) return null;

  /** @type {Record<string, any>} */
  const controls = {}, poorten = {};
  /** @type {Record<string, string>} */
  const aanControl = {}, aanPoort = {};
  const front = { id: "front", naam: "Front", breedte: 0, hoogte: RAND / 2, vakken: [], controls: /** @type {Record<string, any>} */ ({}), poorten: /** @type {Record<string, any>} */ ({}) };
  let breedste = 1;
  for (const [soort, hoogte] of RIJEN) {
    const rij = gevonden.filter((g) => g.soort === soort).sort(opNummer);
    breedste = Math.max(breedste, Math.min(rij.length, PER_RIJ));
    rij.forEach((g, i) => {
      const poort = soort === "poort";
      const bezet = poort ? poorten : controls;
      // Twee onderdelen met dezelfde naam: de tweede krijgt een volgnummer in zijn sleutel.
      const basis = sleutelVan({ naam: g.naam, id: g.id });
      let s = basis;
      for (let n = 2; bezet[s]; n++) s = `${basis}${n}`;
      if (poort) { poorten[s] = { naam: g.naam, ...poortUitNaam(g.naam), aan: g.aan }; aanPoort[s] = g.id; }
      else { controls[s] = { naam: g.naam, soort, aan: g.aan, uitleg: "" }; aanControl[s] = g.id; }
      (poort ? front.poorten : front.controls)[s] = { x: RAND + (i % PER_RIJ) * STEEK, y: front.hoogte + Math.floor(i / PER_RIJ) * hoogte + hoogte / 2 - 2 };
    });
    front.hoogte += Math.ceil(rij.length / PER_RIJ) * hoogte;
  }
  front.breedte = 2 * RAND + (breedste - 1) * STEEK;
  front.hoogte += RAND / 2;
  return { paneel: { id: id || sleutelVan({ naam }), naam, controls, poorten, fronts: [front] }, controls: aanControl, poorten: aanPoort };
}
