#!/usr/bin/env node
/**
 * toegangsbundel — compileert een Toegangsspraak-beleid (.toegangsspraak) naar een
 * beleidsbundel (omnium-toegangsbundel/1) voor de PDP in de Go-API (TOEGANG_BUNDEL).
 *
 * Dezelfde parser, resolver en compiler als de Studio (Toegang › Beleid › "Exporteer
 * beleidsbundel voor de API"); dit is de variant voor de terminal, zonder Studio. Draait met
 * kale Node (geen npm-pakketten nodig).
 *
 * Paden worden opgelost tegen het model: haal het schema van een draaiende API (--api) of
 * gebruik een opgeslagen veldenlijst (--velden, vorm als testdata/toegang/np-loc-velden.json).
 *
 * Gebruik (vanuit web/vite):
 *   node scripts/toegangsbundel.mjs beleid.toegangsspraak --api http://localhost:8080
 *   node scripts/toegangsbundel.mjs beleid.toegangsspraak --velden ../../testdata/toegang/np-loc-velden.json -o beleid.bundel.json
 *
 * Zonder -o komt de bundel naast het beleid (<naam>.bundel.json). Exitcode 1 bij parseer-,
 * resolutie- of compileerfouten; meldingen gaan naar stderr.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { parseBeleid } from "../src/toegangsspraak/parser.js";
import { maakVeldIndex, resolveerBeleid } from "../src/toegangsspraak/metamodel.js";
import { compileerBundel } from "../src/toegangsspraak/bundel.js";
import { verzamelVelden } from "../src/modelpicker/veldenlijst.js";

// Gelijk aan RELATIE_DIEPTE in studio/activities/toegangActivity.jsx (en modelpad.StandaardOpties in Go).
const RELATIE_DIEPTE = 2;

function gebruik(melding) {
  if (melding) console.error(`fout: ${melding}\n`);
  console.error(
    "gebruik: node scripts/toegangsbundel.mjs <beleid.toegangsspraak> (--api <url> | --velden <velden.json>) [-o <uit.bundel.json>]"
  );
  process.exit(2);
}

function leesArgumenten(argv) {
  const opties = { bestand: null, api: null, velden: null, uit: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const volgende = () => {
      if (i + 1 >= argv.length) gebruik(`${a} verwacht een waarde`);
      return argv[++i];
    };
    if (a === "--api") opties.api = volgende().replace(/\/+$/, "");
    else if (a === "--velden") opties.velden = volgende();
    else if (a === "-o" || a === "--uit") opties.uit = volgende();
    else if (a === "-h" || a === "--help") gebruik();
    else if (a.startsWith("-")) gebruik(`onbekende optie ${a}`);
    else if (!opties.bestand) opties.bestand = a;
    else gebruik(`onverwacht argument ${a}`);
  }
  if (!opties.bestand) gebruik("geen beleid opgegeven");
  if (!opties.api === !opties.velden) gebruik("geef precies één van --api of --velden");
  return opties;
}

async function laadVelden({ api, velden }) {
  if (velden) return JSON.parse(readFileSync(velden, "utf8"));
  const res = await fetch(`${api}/api/schema/model/code`);
  if (!res.ok) throw new Error(`schema van ${api}: HTTP ${res.status}`);
  const data = await res.json();
  return verzamelVelden(Array.isArray(data?.types) ? data.types : [], { relatieDiepte: RELATIE_DIEPTE, omgekeerdeRelaties: true });
}

async function main() {
  const opties = leesArgumenten(process.argv.slice(2));
  const tekst = readFileSync(opties.bestand, "utf8");

  const p = parseBeleid(tekst);
  if (!p.ok) {
    console.error("Het beleid bevat parseerfouten:");
    for (const f of p.fouten || []) console.error(`  - ${f.bericht || JSON.stringify(f)}`);
    process.exit(1);
  }

  const velden = await laadVelden(opties);
  if (!velden.length) throw new Error("geen velden in het model: kan de paden niet oplossen");
  const index = maakVeldIndex(velden);

  const r = resolveerBeleid(p.beleid, index);
  if (r.fouten.length) {
    console.error(`Controle-meldingen uit het model (${r.fouten.length}):`);
    for (const f of r.fouten) console.error(`  - ${f.bericht}`);
    process.exit(1);
  }

  const { bundel, meldingen } = compileerBundel(r.beleid, { index });
  for (const m of meldingen) console.error(`let op: ${m}`);

  const uit = opties.uit || join(dirname(opties.bestand), basename(opties.bestand).replace(/\.[^.]+$/, "") + ".bundel.json");
  writeFileSync(uit, JSON.stringify(bundel, null, 2) + "\n");
  console.log(`${uit}: beleid "${bundel.beleid?.naam}", ${bundel.regels.length} regels, standaard ${bundel.standaard}, conflict ${bundel.conflict}`);
}

main().catch((e) => {
  console.error(`fout: ${e.message || e}`);
  process.exit(1);
});
