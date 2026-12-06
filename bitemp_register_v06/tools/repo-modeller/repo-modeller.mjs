#!/usr/bin/env node
// repo-modeller.mjs — leidt uit een repo een Omnium-project af.
//
//   node tools/repo-modeller/repo-modeller.mjs <map-of-https-url> [--uit <map>]     (vanuit bitemp_register_v06/)
//
// Uitvoer in <uit> (standaard ./repo-modeller-uit/<naam>):
//   feiten.json                  wat uit de repo is gelezen, met bron per feit
//   <naam>.studio-project.json   het project; in de Studio: Project → Importeer project…
//   rapport.md                   de verantwoording
//
// Opzet en fasen: docs/plans/2026-12-06 Repo modeller — … (plan).md. Deze versie doet fase 0, 1 en een
// deel van fase 2: de algemene lezers en de herkenner voor Django/DRF, zonder AI. De code van de repo wordt alleen gelezen, nooit uitgevoerd.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Feiten } from "./lib/feiten.mjs";
import { openRepo } from "./lib/repo.mjs";
import { maakProject, projectId, MAX_LEESBAAR } from "./lib/project.mjs";
import { leesInventaris } from "./lezers/inventaris.mjs";
import { leesOas } from "./lezers/oas.mjs";
import { leesAfhankelijkheden } from "./lezers/afhankelijkheden.mjs";
import { leesUitrol } from "./lezers/uitrol.mjs";
import { leesDocumentatie } from "./lezers/documentatie.mjs";
import { bouwApi } from "./bouwers/api.mjs";
import { bouwStructuur } from "./bouwers/structuur.mjs";
import { leesPython } from "./lezers/python.mjs";
import { herkenDjango } from "./herkenners/django.mjs";
import { herkenMechanismen } from "./herkenners/mechanismen.mjs";
import { bouwApps, bouwMechanismen, bouwGegevensmodel } from "./bouwers/code.mjs";
import { maakRapport } from "./rapport.mjs";

export const VERSIE = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
export const MAPPEN = ["1 Overzicht", "2 API", "3 Structuur", "4 Use cases", "5 Realisaties", "6 Mechanismen", "7 Database", "8 Logisch gegevensmodel"];

/** De hele run: lezen → feiten → project. Geeft alles terug; schrijven doet de aanroeper. */
export async function modelleer(bron, opties = {}) {
  const repo = openRepo(bron, opties);
  const feiten = new Feiten();
  leesInventaris(repo, feiten);
  const documenten = leesOas(repo, feiten);
  const { transitief } = leesAfhankelijkheden(repo, feiten);
  leesUitrol(repo, feiten);
  leesDocumentatie(repo, feiten);
  // De code: syntax per bestand, dan de herkenners (nu: Django/DRF) en de catalogus van mechanismen.
  const py = leesPython(repo, feiten);
  const django = herkenDjango(repo, feiten, py);
  herkenMechanismen(feiten, django);
  if (py && !django) feiten.meld("herkenners", "Python-code gevonden, maar geen raamwerk waarvoor een herkenner bestaat (nu alleen Django/DRF).");

  const project = maakProject(projectId(repo.url || repo.naam), opties.naam || `${repo.naam} (uit de repo)`);
  await project.maakMappen(MAPPEN);
  const apiTelling = await bouwApi(project, documenten, "map_2", feiten);
  await bouwStructuur(project, feiten, { mapOverzicht: "1 Overzicht", mapStructuur: "3 Structuur" });
  if (django) {
    await bouwApps(project, feiten, django, "3 Structuur");
    await bouwMechanismen(project, feiten, "6 Mechanismen");
    await bouwGegevensmodel(project, feiten, "8 Logisch gegevensmodel");
  }
  const werkbestand = await project.werkbestand();
  // Algemene trigger: een diagram met heel veel blokken is niet te lezen. Wat geen vaste regel
  // heeft om te splitsen, komt op de lijst voor revisie (AI-stap G).
  for (const m of Object.values(werkbestand.profielen)) for (const d of Object.values(m.diagrams)) {
    if ((d.nodes || []).length > MAX_LEESBAAR) feiten.meld("opstelling", `Diagram "${d.naam}" heeft ${d.nodes.length} blokken (meer dan ${MAX_LEESBAAR}): kandidaat om op te splitsen of te laten herzien.`);
  }
  project.stand = await project.lees();
  const rapport = maakRapport(feiten, { project, apiTelling, transitief, versie: VERSIE });
  return { repo, feiten, project, werkbestand, rapport };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--uit");
  const uitArg = i >= 0 ? args.splice(i, 2)[1] : null;
  const bron = args[0];
  if (!bron) {
    console.error("gebruik: node tools/repo-modeller/repo-modeller.mjs <map-of-https-url> [--uit <map>]");
    process.exit(2);
  }
  const { repo, feiten, project, werkbestand, rapport } = await modelleer(bron);
  const uit = path.resolve(uitArg || path.join("repo-modeller-uit", repo.naam));
  fs.mkdirSync(uit, { recursive: true });
  fs.writeFileSync(path.join(uit, "feiten.json"), JSON.stringify(feiten, null, 1) + "\n");
  fs.writeFileSync(path.join(uit, `${repo.naam}.studio-project.json`), JSON.stringify(werkbestand, null, 1) + "\n");
  fs.writeFileSync(path.join(uit, "rapport.md"), rapport);
  const tel = {};
  for (const k of feiten.knopen.values()) tel[k.soort] = (tel[k.soort] || 0) + 1;
  console.log(`${repo.naam} @ ${repo.commit || "geen git"} → ${uit}`);
  console.log(`feiten: ${Object.entries(tel).map(([s, n]) => `${n} ${s}`).join(", ")}; ${feiten.verbanden.length} verbanden`);
  console.log(`project: ${Object.entries(werkbestand.profielen).map(([p, m]) => `${p} ${Object.keys(m.diagrams).length} diagrammen / ${Object.keys(m.elements).length} elementen`).join("; ")}`);
  if (project.weggelaten.length) console.log(`\nLET OP, door de modeltoets weggelaten:\n${project.weggelaten.join("\n")}`);
}
