// @ts-check
/**
 * draaiknop — een encoder zonder eindstops, met of zonder drukknop: EC11, PEC11/PEC12, KiCad `RotaryEncoder` en
 * `RotaryEncoder_Switch` (Schakeling 1.66.0, vraag Mark 26-12; de bediening is afgestemd met SIMSCH).
 *
 * Elektrisch zijn het drie contacten: A en B naar C, en S1 naar S2 voor de drukknop. Draaien opent en sluit A en B om
 * beurten (kwadratuur). De stand is een geheel getal in kwartstappen, zonder grens en ook negatief:
 *
 *   stap mod 4:   0 beide open · 1 A dicht · 2 beide dicht · 3 B dicht
 *
 * Vooruit sluit A dus eerst. Een voelbare klik is meer dan een kwartstap: `perKlik`, standaard 4 en per onderdeel te
 * zetten met `perklik=2` in Sim.Params. Het scherm speelt de kwartstappen een voor een uit; in een sprong van vier ziet
 * de schakeling niets. Niet gemodelleerd: het stuiteren van de contacten.
 */

/** In welke soorten hij voorkomt: KiCad-import maakt er een schakelaar van, een bibliotheek een ic. */
const SOORTEN = new Set(["schakelaar", "ic", "onderdeel", "stekker", "potmeter"]);
/** De naam van het symbool of de waarde. Niet op de pootjes alleen: een wisselschakelaar heeft ook A, B en C. */
const NAAM = /encoder|(^|[^A-Z])P?EC1[126]/i;

/** Welke contacten dicht zijn bij een stand in kwartstappen. */
export function encoderContacten(/** @type {number} */ stap) {
  const k = ((Math.round(Number(stap) || 0) % 4) + 4) % 4;
  return { a: k === 1 || k === 2, b: k === 2 || k === 3 };
}

/**
 * De pootjes van een draaiknop, of null als dit er geen is.
 * @param {any} element
 * @param {{naam: string, pootje: any}[]} pootjes  met hun kale naam (A, B, C, S1, S2)
 * @param {any} [definitie]
 * @returns {null | {a: any, b: any, c: any, druk: [any, any] | null}}
 */
export function encoderPootjes(element, pootjes, definitie) {
  if (!SOORTEN.has(element?.elementType)) return null;
  const namen = [element.data?.bibliotheek, element.data?.waarde, definitie?.data?.bibliotheek, definitie?.naam].map((n) => String(n || ""));
  if (!namen.some((n) => NAAM.test(n))) return null;
  const vind = (/** @type {string} */ n) => pootjes.find((p) => p.naam === n)?.pootje;
  const [a, b, c, s1, s2] = ["A", "B", "C", "S1", "S2"].map(vind);
  return a && b && c ? { a, b, c, druk: s1 && s2 ? [s1, s2] : null } : null;
}
