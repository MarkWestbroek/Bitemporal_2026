// Schrijft een replay die de beschrijving van het dashboard `rijksict` vervangt door de tekst uit
// dashboard-tekst.mjs (met de bron als adres). Een dashboard heeft één naam-voorkomen: het oude
// wordt afgevoerd, het nieuwe opgevoerd, in één registratie.
//
//   node scripts/rijksict/corrigeer-beschrijving.mjs --id <dashboard-id> --rel <rel_id> --replay <bestand>
//
// De id's verschillen per instantie: lees ze uit GET /full/dashboard_definities (het dashboard met
// naam `rijksict`: `id`, en `rel_id` van het actieve voorkomen onder `dashboard_definitie_namen`).
import { BESCHRIJVING } from "./dashboard-tekst.mjs";
import { schrijfReplay } from "./replay.mjs";

const argv = process.argv.slice(2);
const arg = (naam) => { const i = argv.indexOf(`--${naam}`); return i >= 0 ? argv[i + 1] : ""; };
const id = Number(arg("id")), rel = Number(arg("rel")), uit = arg("replay");
if (!Number.isInteger(id) || id < 1 || !Number.isInteger(rel) || rel < 1 || !uit) {
  console.error("gebruik: node scripts/rijksict/corrigeer-beschrijving.mjs --id <n> --rel <n> --replay <bestand>");
  process.exit(2);
}
schrijfReplay(uit, {
  bron: "scripts/rijksict/corrigeer-beschrijving.mjs",
  beschrijving: `Dashboard rijksict (DashboardDefinitie ${id}, naam-voorkomen ${rel}): beschrijving met de bron van de gegevens als adres. De id's gelden voor één instantie. Eén keer afspelen.`,
  stappen: [{
    beschrijving: "Dashboard rijksict: beschrijving met bronvermelding",
    body: {
      registratie: { registratietype: "registratie", opmerking: "Dashboard rijksict: bron van de gegevens in de beschrijving" },
      wijzigingen: [
        { afvoer: { dashboarddefinitienaam: { dashboarddefinitie_id: id, rel_id: rel } } },
        { opvoer: { dashboarddefinitienaam: { dashboarddefinitie_id: id, naam: "rijksict", beschrijving: BESCHRIJVING } } },
      ],
    },
  }],
});
console.log(`Replay geschreven: ${uit}`);
