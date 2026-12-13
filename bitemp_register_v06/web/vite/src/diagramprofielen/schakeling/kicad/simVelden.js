// @ts-check
/**
 * simVelden — het simulatiemodel van een onderdeel als **`Sim.*`-velden voor KiCad** (de weg
 * terug van `simUitVelden` in spice.js; Schakeling 1.32.0, Mark 13-12).
 *
 * Wat hier voor een onderdeel gekozen is, rekent zo ook in KiCad: de velden van het onderdeel
 * zelf, aangevuld met die van zijn onderdeeldefinitie (`simVan`). Heeft de definitie een eigen
 * modeltekst (`data.simModel`, een `.subckt` of `.model`), dan gaat die als bestand naast het
 * schema mee (`<naam>.lib`) en wijzen `Sim.Library` en `Sim.Name` ernaar. Voor een subcircuit
 * zonder pinnenlijst volgen de pinnen de pootjesnummers op volgorde, zoals de vertaler dat doet.
 *
 * De standaardmodellen van de vertaler (led per kleur, standaardtransistor) gaan **niet** mee:
 * dat is geen keuze bij het onderdeel maar een aanname van onze netlijst.
 */
import { SIM_VELDEN, simVan } from "../spice.js";

/** De kop van een `.subckt`, met vervolgregels (`+`) erbij: [naam, ...knopen]. */
function subcktKop(model) {
  const regels = String(model).split(/\r?\n/);
  const i = regels.findIndex((r) => /^\s*\.subckt\s/i.test(r));
  if (i < 0) return null;
  let kop = regels[i];
  for (let j = i + 1; j < regels.length && /^\s*\+/.test(regels[j]); j++) kop += " " + regels[j].replace(/^\s*\+/, "");
  const woorden = kop.trim().split(/\s+/).slice(1);
  const eind = woorden.findIndex((w) => /=|^params:$/i.test(w));
  return eind < 0 ? woorden : woorden.slice(0, eind);
}

/**
 * @param {any} onderdeel
 * @param {Record<string, any>} elements
 * @returns {{velden: [string, string][], bijlage: {naam: string, tekst: string}|null}}
 *   `velden`: veldnaam en tekst, in de volgorde van KiCad; `bijlage`: het modelbestand dat erbij hoort
 */
export function simVoorKicad(onderdeel, elements) {
  const { sim, model } = simVan(onderdeel, elements);
  /** @type {Record<string, string>} */
  const s = { ...sim };
  let bijlage = null;
  const pootjes = Object.values(elements || {}).filter((p) => p?.elementType === "pootje" && p.data?.randVan === onderdeel.id);
  if (model && !s.library) {
    const kop = subcktKop(model);
    const naam = s.name || kop?.[0] || /^\s*\.model\s+(\S+)/im.exec(model)?.[1];
    if (naam) {
      bijlage = { naam: `${String(naam).replace(/[^\w.-]+/g, "_")}.lib`, tekst: `${String(model).trim()}\n` };
      s.library = bijlage.naam;
      s.name = naam;
      if (kop) {
        if (!s.device) s.device = "SUBCKT";
        if (!s.pins) {
          const nummers = pootjes.map((p) => String(p.data?.nummer ?? p.naam)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
          const knopen = kop.slice(1);
          if (nummers.length && nummers.length === knopen.length) s.pins = nummers.map((nr, i) => `${nr}=${knopen[i]}`).join(" ");
        }
      } else if (!s.pins) {
        // Een `.model` voor een diode of transistor: de pinnen op de naam van het pootje (A K,
        // C B E), want de nummers van een hier getekend symbool zijn niet die van KiCad.
        const soort = /^\s*\.model\s+\S+\s+([A-Za-z]+)/im.exec(model)?.[1]?.toUpperCase();
        const namen = soort === "D" ? ["A", "K"] : soort === "NPN" || soort === "PNP" ? ["C", "B", "E"] : null;
        const bij = namen?.map((n) => pootjes.find((p) => String(p.naam).toUpperCase() === n));
        if (bij && bij.every(Boolean)) s.pins = bij.map((p, i) => `${p.data?.nummer ?? p.naam}=${/** @type {string[]} */ (namen)[i]}`).join(" ");
      }
    }
  }
  /** @type {[string, string][]} */
  const velden = [];
  for (const [veld, sleutel] of Object.entries(SIM_VELDEN)) if (s[sleutel] != null && s[sleutel] !== "") velden.push([veld, String(s[sleutel])]);
  return { velden, bijlage: velden.length ? bijlage : null };
}
