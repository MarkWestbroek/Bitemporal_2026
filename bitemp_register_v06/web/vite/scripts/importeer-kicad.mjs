#!/usr/bin/env node
// importeer-kicad.mjs — een KiCad-schema (.kicad_sch) van schijf lezen met de lezer van het
// profiel "schakeling", inclusief de onderliggende bladen (die de Studio-import, één bestand,
// niet kan meenemen).
//
// Gebruik (vanuit web/vite):
//   node scripts/importeer-kicad.mjs <schema.kicad_sch>                     samenvatting
//   node scripts/importeer-kicad.mjs <schema.kicad_sch> --vergelijk <x.net> toets tegen de netlijst van KiCad
//   node scripts/importeer-kicad.mjs <schema.kicad_sch> --model <uit.json>  het kernmodel (elementen + diagrammen)
//   node scripts/importeer-kicad.mjs <schema.kicad_sch> --svg <map>         elk blad als SVG (de ene tekenaar)
// Exitcode 0 = gelezen (en bij --vergelijk: gelijk), 1 = fout of verschil.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, basename, join } from "node:path";
import { leesKicad } from "../src/diagramprofielen/schakeling/kicad/leesKicad.js";
import { leesKicadNetlijst, nettenAlsLeden, vergelijkNetten } from "../src/diagramprofielen/schakeling/kicad/netlijst.js";

const args = process.argv.slice(2);
const optie = (naam) => {
  const i = args.indexOf(`--${naam}`);
  return i >= 0 ? args[i + 1] : null;
};
const bestand = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
if (!bestand) {
  console.error("Gebruik: node scripts/importeer-kicad.mjs <schema.kicad_sch> [--vergelijk <x.net>] [--model <uit.json>] [--svg <map>]");
  process.exit(1);
}

const map = dirname(bestand);
const schema = leesKicad(readFileSync(bestand, "utf8"), {
  bestandsnaam: basename(bestand),
  leesBlad: (naam) => (existsSync(join(map, naam)) ? readFileSync(join(map, naam), "utf8") : null),
});

console.log(`${schema.titel || basename(bestand)}: ${schema.bladen.length} blad(en), ${schema.aantalOnderdelen} onderdelen, ${schema.netten.length} netten`);
for (const d of schema.diagnostiek) console.log(`  ${d.niveau}: ${d.tekst}`);

let ok = true;
const net = optie("vergelijk");
if (net) {
  const kicad = leesKicadNetlijst(readFileSync(net, "utf8"));
  const uit = vergelijkNetten(nettenAlsLeden(schema), kicad.netten);
  console.log(`Netlijst van KiCad: ${kicad.netten.length} netten; gelijk ${uit.gelijk}, verschillend ${uit.verschillen.length}, overgeslagen (één los pootje) ${uit.overgeslagen}`);
  for (const v of uit.verschillen.slice(0, 40)) console.log(`  ✗ ${v}`);
  if (uit.verschillen.length > 40) console.log(`  … en nog ${uit.verschillen.length - 40}`);
  for (const v of uit.naamVerschillen.slice(0, 15)) console.log(`  naam: ${v}`);
  ok = uit.verschillen.length === 0;
}

const modelUit = optie("model");
const svgMap = optie("svg");
if (modelUit || svgMap) {
  const { kicadNaarCoreModel } = await import("../src/diagramprofielen/schakeling/kicad/naarCoreModel.js");
  const model = kicadNaarCoreModel(schema);
  console.log(`Kernmodel: ${Object.keys(model.elements).length} elementen, ${Object.keys(model.diagrams).length} diagram(men)`);
  if (modelUit) writeFileSync(modelUit, JSON.stringify(model, null, 1));
  if (svgMap) {
    const { schakelingDiagramType: ruw } = await import("../src/diagramprofielen/schakeling/descriptor.js");
    const { normaliseerErfenis, kopieVoorNormalisatie } = await import("../src/diagramcore/types/erfenis.js");
    const schakelingDiagramType = kopieVoorNormalisatie(ruw);
    normaliseerErfenis(schakelingDiagramType);
    const { tekenDiagram } = await import("../src/diagramcore/tekenaar/index.js");
    const { naarSvg } = await import("../src/diagramcore/tekenaar/index.js");
    mkdirSync(svgMap, { recursive: true });
    for (const d of Object.values(model.diagrams)) {
      const uit = tekenDiagram({ diagram: d, elements: model.elements, descriptor: schakelingDiagramType, thema: "light", controleer: true });
      const svg = uit.boom ? naarSvg(uit.boom) : "";
      const naam = join(svgMap, `${String(d.naam).replace(/[^\w.-]+/g, "_")}.svg`);
      writeFileSync(naam, svg);
      console.log(`  ${naam}${uit.fouten?.length ? ` (${uit.fouten.length} tekenfouten: ${uit.fouten.slice(0, 3).join("; ")})` : ""}`);
    }
  }
}
process.exit(ok ? 0 : 1);
