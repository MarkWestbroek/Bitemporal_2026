// Het losse Studio-project "Voorbeeld Rijks-ICT" met het canonieke model van `rijksict`.
// **Het project is de bron**; het V3-bestand in docs/Model files (V3)/ is zijn export, en daaruit
// komt de code in model/.
//
//   node scripts/rijksict/maak-project.mjs <bundel> export   project → V3-bestand (de gewone richting)
//   node scripts/rijksict/maak-project.mjs <bundel> zaai     V3-bestand → project (eenmalig gedaan op
//                                                            04-12-2026, vanuit maak-model.mjs;
//                                                            overschrijft het projectbestand)
//
// <bundel> is render-svc/dist/studio-profielen.mjs (bouw hem met `npm run build` in render-svc; hij
// staat niet in de repo). Beide richtingen controleren dat model en project na afloop hetzelfde
// zeggen: namen, velden, typen en enums.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WORTEL = path.resolve(HIER, "../..");
const V3 = path.join(WORTEL, "docs/Model files (V3)/rijksict 2026-12-04 — v3-model.json");
const UIT = path.join(WORTEL, "docs/demo-rijksict/voorbeeld-rijks-ict.studio-project.json");
export const PROJECT_ID = "5b1f6d2e-3c4a-4e8b-9f70-a1c2d3e4f505";
export const PROJECT_NAAM = "Voorbeeld Rijks-ICT";

const [bundelPad, richting] = process.argv.slice(2);
if (!bundelPad || !["export", "zaai"].includes(richting)) {
  console.error("gebruik: node scripts/rijksict/maak-project.mjs <studio-profielen.mjs> export|zaai");
  process.exit(2);
}
const bundel = await import(pathToFileURL(path.resolve(bundelPad)).href);

/** Het kale V3-model uit het antwoord van de export, zonder de diagrammen (die blijven in het project). */
const kaal = (uit) => { const m = uit.model.model || uit.model; delete m.diagrammen; return m; };

let v3;
let profiel;
let terug;
if (richting === "zaai") {
  v3 = JSON.parse(fs.readFileSync(V3, "utf8"));
  profiel = bundel.v3NaarProfiel(v3);
  const project = {
    formaat: "studio-project", versie: 3,
    project: { id: PROJECT_ID, naam: PROJECT_NAAM },
    structuur: { mappen: {}, plaatsing: {}, plaatsingVolgorde: [] },
    kruisverbanden: [],
    profielen: { diagram05: profiel },
  };
  fs.writeFileSync(UIT, `${JSON.stringify(project, null, 2)}\n`);
  terug = kaal(bundel.exporteerV3({ profiel }));
} else {
  profiel = JSON.parse(fs.readFileSync(UIT, "utf8")).profielen.diagram05;
  const uit = bundel.exporteerV3({ profiel });
  for (const m of uit.meldingen) console.log(`  melding ${m.regel || ""}: ${m.bericht}`);
  v3 = kaal(uit);
  fs.writeFileSync(V3, `${JSON.stringify(v3, null, 2)}\n`);
  // Controle: het geëxporteerde model weer inlezen en nog eens exporteren geeft hetzelfde.
  terug = kaal(bundel.exporteerV3({ profiel: bundel.v3NaarProfiel(v3) }));
}

const kern = (m) => ({
  enums: (m.enums || []).map((e) => [e.goType, (e.waarden || []).map((w) => w.waarde)]).sort(),
  entiteiten: (m.entiteiten || []).map((e) => [e.typenaam, e.domein, e.meervoud,
    (e.afgeleideVelden || []).map((a) => [a.naam, a.afleidingsregel]),
    (e.gegevenselementen || []).map((g) => [g.naam, g.domein, g.meervoud, g.momentvoorkomen, (g.velden || []).map((f) => [f.naam, f.goType, f.type, !!f.verplicht, f.enum || null])])]),
});
const a = JSON.stringify(kern(v3));
const b = JSON.stringify(kern(terug));
console.log(`${richting}: ${path.relative(WORTEL, UIT)} — ${Object.keys(profiel.elements).length} elementen, ${Object.keys(profiel.diagrams).length} diagram(men).`);
console.log(a === b ? "Controle: model en project zeggen hetzelfde." : "Controle: VERSCHIL tussen model en project.");
if (a !== b) process.exit(1);
