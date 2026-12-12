#!/usr/bin/env node
// repo-modeller.mjs — leidt uit een repo een Omnium-project af.
//
//   node tools/repo-modeller/repo-modeller.mjs <map-of-https-url> [--uit <map>]     (vanuit bitemp_register_v06/)
//        [--aanwijzingen <bestand>]   AI-stap G: aanwijzingen voor de opstelling uit een bestand (getoetst tegen de feiten)
//        [--ai <naam-omgevingsvariabele>]   AI-stap G: vraag de aanwijzingen aan een AI-dienst; de variabele bevat de sleutel of toegangscode
//        [--catalogus <bestand>]      C++: catalogus van de codebasis (moduletypen, poorten, controls, contract); mag vaker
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
import { leesCpp } from "./lezers/cpp.mjs";
import { herkenCpp } from "./herkenners/cpp.mjs";
import { bouwCpp } from "./bouwers/cpp.mjs";
import { herkenDjango } from "./herkenners/django.mjs";
import { herkenMechanismen } from "./herkenners/mechanismen.mjs";
import { bouwApps, bouwMechanismen, bouwGegevensmodel, vasteComposities } from "./bouwers/code.mjs";
import { opdrachtOpstelling, toetsAanwijzingen } from "./ai/opstelling.mjs";
import { vraagJson } from "./ai/aanroep.mjs";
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
  // C en C++ (plan "C++ als UML", stap 3): syntax met tree-sitter, feiten over bestanden, namespaces,
  // klassen en overerving. De herkenners en bouwers voor C++ volgen (stap 4 en 5).
  const cpp = await leesCpp(repo, feiten);
  const cppHerkend = herkenCpp(repo, feiten, cpp, { catalogi: opties.catalogi || [] });
  if (cpp && !(opties.catalogi || []).length) feiten.meld("herkenners", `C++-code gelezen (${cpp.klassen.size} klassen) zonder catalogus: alleen de algemene regels. Een catalogus (--catalogus) zegt wat in deze code een moduletype, poort of control is.`);

  let opdracht = null, aanwijzingen = null;
  const project = maakProject(projectId(repo.url || repo.naam), opties.naam || `${repo.naam} (uit de repo)`);
  await project.maakMappen(MAPPEN);
  const apiTelling = await bouwApi(project, documenten, "map_2", feiten);
  await bouwStructuur(project, feiten, { mapOverzicht: "1 Overzicht", mapStructuur: "3 Structuur" });
  if (django) {
    await bouwApps(project, feiten, django, "3 Structuur");
    await bouwMechanismen(project, feiten, "6 Mechanismen");
    // AI-stap G (plan §15b): aanwijzingen voor de opstelling, uit een bestand of van een AI-dienst.
    // Ze worden getoetst tegen de feiten; wat is afgekeurd komt als melding in het rapport.
    opdracht = opdrachtOpstelling(feiten, repo.naam);
    let ruw = opties.aanwijzingen || null;
    if (!ruw && opties.aiSleutelEnv) {
      const antwoord = await vraagJson(opdracht, { sleutelEnv: opties.aiSleutelEnv });
      ruw = { ...antwoord.json, bron: antwoord.model || "AI-dienst" };
      feiten.meld("ai-opstelling", `Aanwijzingen gevraagd aan ${ruw.bron}${antwoord.tokens ? ` (${antwoord.tokens} tokens)` : ""}.`);
    }
    if (ruw) {
      const { goed, afgekeurd } = toetsAanwijzingen(ruw, feiten, vasteComposities(feiten));
      for (const x of afgekeurd) feiten.meld("ai-opstelling", `Afgekeurd (${x.soort}): ${x.waarom}. ${JSON.stringify(x.aanwijzing)}`);
      feiten.meld("ai-opstelling", `Overgenomen van ${ruw.bron || "onbekende bron"}: ${goed.plek.length} keer plek, ${goed.rang.length} keer rang, ${goed.nadruk.length} hoofdzaken, ${goed.relaties.length} relaties; ${afgekeurd.length} afgekeurd.`);
      aanwijzingen = { ruw, goed, afgekeurd };
    }
    await bouwGegevensmodel(project, feiten, "8 Logisch gegevensmodel", aanwijzingen ? { ...aanwijzingen.goed, bron: aanwijzingen.ruw.bron } : null);
  }
  // C++ (plan "C++ als UML", stap 5): klassen, componenten en uitrol, in submappen van 3 Structuur.
  const cppTelling = cpp ? await bouwCpp(project, feiten, cpp, cppHerkend, { mapOuder: "3 Structuur", repo }) : null;
  const werkbestand = await project.werkbestand();
  // Algemene trigger: een diagram met heel veel blokken is niet te lezen. Wat geen vaste regel
  // heeft om te splitsen, komt op de lijst voor revisie (AI-stap G).
  for (const m of Object.values(werkbestand.profielen)) for (const d of Object.values(m.diagrams)) {
    if ((d.nodes || []).length > MAX_LEESBAAR) feiten.meld("opstelling", `Diagram "${d.naam}" heeft ${d.nodes.length} blokken (meer dan ${MAX_LEESBAAR}): kandidaat om op te splitsen of te laten herzien.`);
  }
  project.stand = await project.lees();
  const rapport = maakRapport(feiten, { project, apiTelling, transitief, versie: VERSIE });
  return { repo, feiten, project, werkbestand, rapport, opdracht, aanwijzingen, cpp, cppHerkend, cppTelling };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--uit");
  const uitArg = i >= 0 ? args.splice(i, 2)[1] : null;
  const j = args.indexOf("--aanwijzingen");
  const awBestand = j >= 0 ? args.splice(j, 2)[1] : null;
  const k = args.indexOf("--ai");
  const aiSleutelEnv = k >= 0 ? args.splice(k, 2)[1] : null;
  const catalogi = [];
  for (let c = args.indexOf("--catalogus"); c >= 0; c = args.indexOf("--catalogus")) catalogi.push(path.resolve(args.splice(c, 2)[1]));
  const bron = args[0];
  if (!bron) {
    console.error("gebruik: node tools/repo-modeller/repo-modeller.mjs <map-of-https-url> [--uit <map>]");
    process.exit(2);
  }
  const { repo, feiten, project, werkbestand, rapport, opdracht, aanwijzingen } = await modelleer(bron, { aanwijzingen: awBestand ? JSON.parse(fs.readFileSync(awBestand, "utf8")) : null, aiSleutelEnv, catalogi });
  const uit = path.resolve(uitArg || path.join("repo-modeller-uit", repo.naam));
  fs.mkdirSync(uit, { recursive: true });
  fs.writeFileSync(path.join(uit, "feiten.json"), JSON.stringify(feiten, null, 1) + "\n");
  fs.writeFileSync(path.join(uit, `${repo.naam}.studio-project.json`), JSON.stringify(werkbestand, null, 1) + "\n");
  fs.writeFileSync(path.join(uit, "rapport.md"), rapport);
  // De opdracht van AI-stap G staat er altijd bij: je kunt haar aan elk model geven en het antwoord met --aanwijzingen inlezen.
  if (opdracht) fs.writeFileSync(path.join(uit, "opstelling.opdracht.json"), JSON.stringify(opdracht, null, 1) + "\n");
  if (aanwijzingen) fs.writeFileSync(path.join(uit, "opstelling.aanwijzingen.json"), JSON.stringify(aanwijzingen, null, 1) + "\n");
  const tel = {};
  for (const k of feiten.knopen.values()) tel[k.soort] = (tel[k.soort] || 0) + 1;
  console.log(`${repo.naam} @ ${repo.commit || "geen git"} → ${uit}`);
  console.log(`feiten: ${Object.entries(tel).map(([s, n]) => `${n} ${s}`).join(", ")}; ${feiten.verbanden.length} verbanden`);
  console.log(`project: ${Object.entries(werkbestand.profielen).map(([p, m]) => `${p} ${Object.keys(m.diagrams).length} diagrammen / ${Object.keys(m.elements).length} elementen`).join("; ")}`);
  if (aanwijzingen) console.log(`AI-stap G: ${aanwijzingen.goed.plek.length} plek, ${aanwijzingen.goed.rang.length} rang, ${aanwijzingen.goed.nadruk.length} hoofdzaken, ${aanwijzingen.goed.relaties.length} relaties overgenomen; ${aanwijzingen.afgekeurd.length} afgekeurd`);
  if (project.weggelaten.length) console.log(`\nLET OP, door de modeltoets weggelaten:\n${project.weggelaten.join("\n")}`);
}
