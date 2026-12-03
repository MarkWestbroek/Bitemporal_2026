// @ts-check
/**
 * archimate4/exchangeImport — een ArchiMate Model Exchange-bestand (3.x) in één stap importeren
 * als ArchiMate 4-model (plan "2026-12-03 ArchiMate 4 als M2", fase 4, optie B; besluit Mark 04-12).
 *
 * Er is nog geen uitwisselformaat voor ArchiMate 4. Dit is de bestaande import van 3.x
 * (`../archimate/exchange/`), met daarna dezelfde omzetting als de transformatie *ArchiMate
 * 3.2-model → ArchiMate 4*: de elementen houden hun type (in 4 een concept of een specialisatie),
 * een relatie die de relatietabel niet toestaat wordt omgezet en gemeld (`van32.js`). Er komt geen
 * 3.2-model in de map en er zijn dus geen kruisverbanden.
 */
import { registreerArchimateImport } from "../archimate/exchange/archimateImport.js";
import { relatiesNaar4 } from "./van32.js";

export const IMPORT_ID = "import-archimate-model-exchange-naar-4";

const ERNST = { fout: "error", waarschuwing: "warning", info: "info" };

/** @param {Parameters<typeof registreerArchimateImport>[0] & {typeLabel?: (id: string) => string}} deps */
export function registreerArchimate4Import({ typeLabel, ...deps }) {
  registreerArchimateImport(deps, {
    id: IMPORT_ID,
    label: "ArchiMate Model Exchange (3.x) → ArchiMate 4-model",
    profielId: "archimate4",
    herkenning: 0.9, // bij het herkennen van een bestand blijft de 3.2-import de eerste keus
    toelichting:
      "Importeert een Exchange-bestand van ArchiMate 3.x rechtstreeks als ArchiMate 4-model. Elementen houden hun type " +
      "(wat in 4 geen eigen concept meer is, wordt een specialisatie met stereotype). Een relatie die in 4 niet meer mag, " +
      "wordt omgezet en gemeld: pad-aggregatie wordt realisatie, realisatie tussen services wordt specialisatie, de rest " +
      "wordt een associatie. Een uitwisselformaat voor ArchiMate 4 zelf bestaat nog niet.",
    bewerk: (core) => {
      const { meldingen, telling } = relatiesNaar4(core, { typeLabel });
      return {
        diagnostics: meldingen.map((m) => ({ severity: ERNST[m.niveau] || "info", code: "AM32-4", message: m.bericht, sourceId: m.elementId })),
        samenvatting: `${telling.omgezet} relatie(s) omgezet voor ArchiMate 4, waarvan ${telling.associatie} naar een associatie`,
      };
    },
  });
}
