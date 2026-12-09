#!/usr/bin/env node
// teken-voorbeeld-schakelingen.mjs — de voorbeeldschakelingen van het profiel "schakeling"
// (src/diagramprofielen/schakeling/voorbeelden/) als SVG, en samen als één kernmodel (JSON).
//
// Gebruik (vanuit web/vite):
//   node --import ./test/register-aliases.mjs scripts/teken-voorbeeld-schakelingen.mjs <map> [--donker]
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { VOORBEELDEN, voorbeeldModel } from "../src/diagramprofielen/schakeling/voorbeelden/schakelingen.js";
import { schakelingDiagramType } from "../src/diagramprofielen/schakeling/descriptor.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../src/diagramcore/types/erfenis.js";
import { tekenDiagram, naarSvg } from "../src/diagramcore/tekenaar/index.js";

const map = process.argv[2];
if (!map) {
  console.error("Gebruik: node --import ./test/register-aliases.mjs scripts/teken-voorbeeld-schakelingen.mjs <map> [--donker]");
  process.exit(1);
}
const thema = process.argv.includes("--donker") ? "dark" : "light";
const dt = kopieVoorNormalisatie(schakelingDiagramType);
normaliseerErfenis(dt);
mkdirSync(map, { recursive: true });
const veilig = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const galerij = [];
let rubriek = "";
for (const v of VOORBEELDEN) {
  if (v.rubriek !== rubriek) galerij.push(`<h2>${veilig((rubriek = v.rubriek))}</h2>`);
  for (const d of [v.diagram, ...(v.binnen || [])]) {
    const uit = tekenDiagram({ diagram: d, elements: v.elements, descriptor: dt, thema, controleer: true });
    writeFileSync(join(map, `${d.id.split(":")[1]}.svg`), uit.boom ? naarSvg(uit.boom) : "");
    galerij.push(`<figure><figcaption><b>${veilig(d.naam)}</b>${d === v.diagram && v.beschrijving ? `<br>${veilig(v.beschrijving)}` : ""}</figcaption>${uit.boom ? naarSvg(uit.boom) : ""}</figure>`);
    console.log(`${v.rubriek} / ${d.naam}${uit.fouten?.length ? ` — ${uit.fouten.length} tekenfouten: ${uit.fouten[0]}` : ""}`);
  }
}
writeFileSync(join(map, "voorbeelden.json"), JSON.stringify(voorbeeldModel(), null, 1));
// Eén pagina met alles, om door te bladeren.
const donker = thema === "dark";
writeFileSync(
  join(map, "index.html"),
  `<!doctype html><html lang="nl"><meta charset="utf-8"><title>Voorbeeldschakelingen</title>
<style>body{font:14px/1.45 system-ui,sans-serif;margin:24px;background:${donker ? "#0f172a" : "#f8fafc"};color:${donker ? "#e2e8f0" : "#0f172a"}}
h2{margin:32px 0 8px;border-bottom:1px solid ${donker ? "#334155" : "#cbd5e1"};padding-bottom:4px}
figure{display:inline-block;vertical-align:top;margin:10px 14px 10px 0;padding:14px;border:1px solid ${donker ? "#334155" : "#e2e8f0"};border-radius:8px;background:${donker ? "#111827" : "#fff"};max-width:100%;overflow:auto}
figcaption{max-width:460px;margin-bottom:10px}</style>
<h1>Voorbeeldschakelingen — profiel Schakeling</h1>${galerij.join("")}</html>`
);
console.log(`Galerij: ${join(map, "index.html")}`);
