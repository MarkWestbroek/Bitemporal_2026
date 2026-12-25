// @ts-check
/**
 * jumper — een soldeerjumper of een pinheader met een jumper erop (Schakeling 1.64.0, vraag Mark 25-12).
 *
 * Een jumper is een verbinding die de bouwer kiest: open of dicht. In een geïmporteerd schema staat hij als stekker
 * (JP1), en die rekent niet mee; de net aan de andere kant hing dan altijd los.
 *
 * Herkend aan het bibliotheeksymbool (`Jumper:SolderJumper_2_Open`, `Custom:SolderJumper`) of aan de referentie JP
 * of SJ met een nummer. Twee pootjes geven één brug. Drie pootjes geven er twee: het middelste naar elke kant.
 * Staat er `Bridged` in de naam van het symbool, dan is de brug op de kale print al dicht; anders is hij open.
 */

/** De soorten waarin een jumper kan voorkomen; het profiel noemt hem een schakelaar, KiCad-import een stekker. */
const SOORTEN = new Set(["stekker", "schakelaar", "onderdeel"]);

const nummerVan = (/** @type {any} */ p) => String(p.data?.nummer ?? p.naam ?? "");

/**
 * De bruggen van een jumper; leeg als dit geen jumper is.
 * @param {any} element
 * @param {any[]} pootjes
 * @param {any} [definitie] de definitie uit de bibliotheek, als het onderdeel daaruit komt
 * @returns {{brug: string, label: string, van: any, naar: any, dicht: boolean}[]}
 *   `brug`: leeg bij twee pootjes, anders `12` of `23`; `dicht`: hoe hij van de fabriek komt.
 */
export function jumperBruggen(element, pootjes, definitie) {
  if (!SOORTEN.has(element?.elementType) || (pootjes.length !== 2 && pootjes.length !== 3)) return [];
  const symbool = String(element.data?.bibliotheek || definitie?.data?.bibliotheek || definitie?.naam || "");
  if (!/jumper/i.test(symbool) && !/^(JP|SJ)\d/i.test(String(element.data?.referentie || element.naam || ""))) return [];
  const [a, b, c] = [...pootjes].sort((p, q) => nummerVan(p).localeCompare(nummerVan(q), "en", { numeric: true }));
  const gebrugd = /Bridged(\d*)/i.exec(symbool)?.[1];
  if (!c) return [{ brug: "", label: "", van: a, naar: b, dicht: gebrugd !== undefined }];
  return [
    { brug: "12", label: "1-2", van: a, naar: b, dicht: /12/.test(gebrugd || "") },
    { brug: "23", label: "2-3", van: b, naar: c, dicht: /23/.test(gebrugd || "") },
  ];
}
