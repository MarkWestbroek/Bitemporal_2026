// @ts-check
/**
 * bewaartermijn — hoe lang de engine de geschiedenis van een afgerond proces of een genomen
 * beslissing bewaart (Operaton/Camunda 7: `historyTimeToLive`). Besluit Mark 18-12: de waarde
 * staat in het e-dienstmodel en er is **geen standaard in de code**; ontbreekt ze, dan schrijft de
 * export niets en meldt hij dat.
 *
 * Waar ze staat:
 * - `edienst.bewaartermijn` — voor alle processen en beslissingen van de e-dienst;
 * - `bewaartermijn` op een bpmn- of dmn-artefact — wijkt voor dat ene artefact af.
 *
 * Vorm: een ISO 8601-periode in hele jaren, maanden, weken of dagen (`P30D`, `P5Y`, `P1Y6M`) of
 * een heel aantal dagen (`30`). Zo leest de engine haar ook.
 *
 * Waarom het ertoe doet: een kale Operaton 2.1.0 weigert een proces of beslissing zonder termijn
 * (proef 18-12). GZAC zet die eis uit, en bewaart de geschiedenis dan onbeperkt, met de
 * procesvariabelen erin. De engine ruimt alleen op als het opruimen daar aanstaat; dat is een
 * instelling van de omgeving, niet van dit model.
 */

const PERIODE = /^P(?=\d)(\d+Y)?(\d+M)?(\d+W)?(\d+D)?$/;
const DAGEN = /^(0|[1-9]\d*)$/;

/**
 * @param {any} waarde
 * @returns {boolean} of de engine deze waarde als bewaartermijn leest
 */
export function isBewaartermijn(waarde) {
  const t = String(waarde ?? "").trim();
  return PERIODE.test(t) || DAGEN.test(t);
}

/**
 * De bewaartermijn van één artefact: die van het artefact zelf, anders die van de e-dienst.
 * @param {any} edienst - het e-dienst-inrichtingsmodel
 * @param {any} keuzes  - het artefact in dat model
 * @returns {{termijn: string | null, melding: {severity: "error" | "warning", message: string} | null}}
 *   `termijn` = wat de export schrijft (null = niets); `melding` = waarom er niets staat
 */
export function bewaartermijnVan(edienst, keuzes) {
  const eigen = keuzes?.bewaartermijn;
  const leeg = (v) => v === undefined || v === null || String(v).trim() === "";
  const waarde = leeg(eigen) ? edienst?.edienst?.bewaartermijn : eigen;
  const waar = leeg(eigen) ? "in de e-dienst" : "op het artefact";
  if (leeg(waarde)) {
    return {
      termijn: null,
      melding: {
        severity: "warning",
        message:
          "Geen bewaartermijn: de export schrijft er geen. Een engine die er een eist weigert dit bestand; een engine die dat niet doet bewaart de geschiedenis onbeperkt. Zet `bewaartermijn` in de e-dienst (bv. P5Y) of op dit artefact",
      },
    };
  }
  const t = String(waarde).trim();
  if (!isBewaartermijn(t)) {
    return {
      termijn: null,
      melding: { severity: "error", message: `Bewaartermijn "${t}" ${waar} is niet leesbaar: geef een periode zoals P30D of P5Y, of een heel aantal dagen. Er is geen termijn geschreven` },
    };
  }
  return { termijn: t, melding: null };
}
