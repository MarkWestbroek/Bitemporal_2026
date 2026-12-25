// @ts-check
/**
 * poortuitbreider — de MCP23017 en zijn familie (MCP23S17, MCP23008, MCP23S08) als elektrisch model (Schakeling
 * 1.66.0, vraag Mark 26-12). Waarden uit de datasheet van Microchip, DS20001952C.
 *
 * De chip doet pas iets als firmware hem over I2C of SPI instelt, en die rekent hier niet mee. Daarom krijgt elk
 * GP-pootje een vaste instelling, in Sim.Params van het onderdeel:
 *
 *   pullup  ingang met de interne pull-up (100 kohm, register GPPU). De standaard
 *   in      ingang zonder pull-up
 *   hoog    uitgang hoog: 230 ohm naar VDD (de datasheet belooft VDD − 0,7 V bij 3 mA)
 *   laag    uitgang laag: 75 ohm naar VSS (hooguit 0,6 V bij 8 mA)
 *
 * De sleutel is een pootje (`GPA0`), een poort (`GPA`) of alles (`GP`); het nauwkeurigste telt. Voorbeeld:
 * `GPA=in GPB0=hoog GPB1=laag`. **De standaard wijkt af van de chip:** die begint na het aanzetten zonder pull-ups.
 * Zonder firmware zou een schakelaar naar GND dan niets laten zien, en elke firmware met knoppen zet ze aan.
 *
 * SDA, SCL en de andere besturing zijn hoogohmig, en INTA en INTB sturen niets: een interrupt komt er dus niet.
 */
const HERKEN = /(^|[^A-Z0-9])MCP23(S|0)(17|08)(?!\d)/i;
export const PULLUP = "100k";
const OHM_HOOG = 230, OHM_LAAG = 75;
const STANDEN = new Set(["pullup", "in", "hoog", "laag"]);

/** Is dit een poortuitbreider? Op de waarde of het symbool; niet de MCP23018 (open drain). */
export const isPoortuitbreider = (/** @type {any[]} */ namen) => namen.some((n) => HERKEN.test(String(n || "")));

/**
 * De weerstanden van de GP-pootjes.
 * @param {{naam: string, knoop: string}[]} pootjes  aangesloten pootjes, met hun kale naam
 * @param {Record<string, string>} params  Sim.Params, sleutels in kleine letters
 * @returns {{regels: {naam: string, van: string, naar: string, ohm: string}[], telling: Record<string, number>, fout: string|null, mist: string|null}}
 */
export function poortRegels(pootjes, params) {
  const op = (/** @type {RegExp} */ re) => pootjes.find((p) => re.test(p.naam))?.knoop;
  const vdd = op(/^V_?DD$/), vss = op(/^V_?SS$/);
  /** @type {{naam: string, van: string, naar: string, ohm: string}[]} */
  const regels = [];
  /** @type {Record<string, number>} */
  const telling = {};
  if (!vdd || !vss) return { regels, telling, fout: null, mist: !vdd ? "VDD" : "VSS" };
  const gezet = Object.entries(params).filter(([k]) => /^gp[ab]?\d?$/.test(k));
  const vreemd = gezet.find(([, w]) => !STANDEN.has(String(w).toLowerCase()));
  for (const { naam, knoop } of pootjes) {
    const m = /^GP([AB]?)([0-7])$/.exec(naam);
    if (!m) continue;
    const poort = `gp${m[1].toLowerCase()}`;
    const gekozen = String(params[`${poort}${m[2]}`] ?? params[poort] ?? params.gp ?? "pullup").toLowerCase();
    const stand = STANDEN.has(gekozen) ? gekozen : "pullup";
    telling[stand] = (telling[stand] || 0) + 1;
    if (stand === "in") continue;
    regels.push({ naam, van: knoop, naar: stand === "laag" ? vss : vdd, ohm: stand === "pullup" ? PULLUP : String(stand === "hoog" ? OHM_HOOG : OHM_LAAG) });
  }
  return { regels, telling, mist: null, fout: vreemd ? `Sim.Params ${vreemd[0].toUpperCase()}=${vreemd[1]} onbekend (kies pullup, in, hoog of laag)` : null };
}
