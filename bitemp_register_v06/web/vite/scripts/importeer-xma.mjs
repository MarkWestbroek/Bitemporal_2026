#!/usr/bin/env node
// importeer-xma.mjs — een Bizzdesign Enterprise Studio-modelpakket (.xma/.xmam) omzetten naar
// een Studio-project, zonder browser. Leest het bestand stromend (een pakket van 200 MB kost een
// paar seconden) en zet nu de UML-modellen om (puur-uml); zie docs/BIZZDESIGN.md.
//
// Gebruik (vanuit web/vite):
//   node scripts/importeer-xma.mjs --xma <pad> --lijst
//        de modellen in het pakket, per taal en map
//   node scripts/importeer-xma.mjs --xma <pad> --uit <werkbestand.json> [--model "<naam>"]
//        werkbestand ("studio-project" v3) schrijven; open het in de Studio via Project → Openen
//   node scripts/importeer-xma.mjs --xma <pad> --api <basis> --token-env <NAAM> --naam "<projectnaam>"
//        [--schrijvers mark,…] [--lezers …] [--vervang [--ook-gewijzigd]]
//        als NIEUW project op een Omnium-server zetten. Bestaat de naam al, dan gebeurt er niets,
//        tenzij je --vervang geeft: dan wordt de inhoud van dat project vervangen door een verse
//        import (alleen als er sinds het aanmaken niets in gewijzigd is; de toegang blijft).
//        Het project is besloten: alleen de eigenaar (het token) en wie je noemt.
//
// --token-env: de NAAM van de omgevingsvariabele met een API-token (omt_…), nooit het token zelf.
// Een modelpakket van een klant is vertrouwelijk: schrijf het werkbestand niet in de repo.

import fs from "node:fs";
import crypto from "node:crypto";
import { maakXmaLezer } from "../src/diagramprofielen/bizzdesign/xmaLezer.js";
import { xmaNaarWerkbestand, GELEZEN_TALEN } from "../src/diagramprofielen/bizzdesign/xmaProject.js";

function leesArgs(argv) {
  const uit = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith("--")) continue;
    const volgende = argv[i + 1];
    if (volgende === undefined || volgende.startsWith("--")) uit[argv[i].slice(2)] = true;
    else uit[argv[i].slice(2)] = volgende, (i += 1);
  }
  return uit;
}
const args = leesArgs(process.argv.slice(2));
const fout = (bericht) => {
  console.error(`FOUT: ${bericht}`);
  process.exit(1);
};
if (!args.xma || args.xma === true) fout("Geef --xma <bestand.xma|.xmam>.");

// Met --lijst is alleen de inhoudsopgave nodig; anders de inhoud van de talen met een lezer.
const lezer = maakXmaLezer({ wilModel: (m) => !args.lijst && GELEZEN_TALEN.includes(m.taal) });
for await (const stuk of fs.createReadStream(String(args.xma), { encoding: "utf8", highWaterMark: 4 << 20 })) lezer.voer(stuk);
const pakket = lezer.resultaat();
if (!pakket.pakket) fout("Geen modelpakket gevonden: is dit een .xma of .xmam van Enterprise Studio?");

if (args.lijst) {
  console.log(`Pakket: ${pakket.naam}  (formaat ${pakket.formaat?.versie}${pakket.formaat?.metMetamodellen ? ", met metamodellen" : ""})`);
  for (const m of [...pakket.modellen].sort((a, b) => a.taal.localeCompare(b.taal) || a.naam.localeCompare(b.naam))) {
    console.log(`  ${m.taal.padEnd(10)} ${GELEZEN_TALEN.includes(m.taal) ? "✓" : "–"}  ${[...m.pad, m.naam].join(" / ")}`);
  }
  console.log(`✓ = wordt omgezet (${GELEZEN_TALEN.join(", ")}); – = nog geen lezer.`);
  process.exit(0);
}

const alleen = args.model && args.model !== true ? String(args.model).toLowerCase() : null;
const naam = args.naam && args.naam !== true ? String(args.naam) : pakket.naam;
const id = crypto.randomUUID();
const { werkbestand, verslag } = xmaNaarWerkbestand(pakket, {
  project: { id, naam },
  wilModel: (m) => !alleen || m.naam.toLowerCase() === alleen,
});
console.log(JSON.stringify(verslag, null, 2));
if (!verslag.modellen.length) fout("Geen model omgezet (zie --lijst).");

if (args.uit && args.uit !== true) {
  fs.writeFileSync(String(args.uit), JSON.stringify(werkbestand));
  console.error(`werkbestand: ${args.uit}`);
}

if (args.api && args.api !== true) await naarServer();

async function naarServer() {
  const token = process.env[String(args["token-env"] || "")] || "";
  if (!token) fout("Geef --token-env <naam van de omgevingsvariabele met het API-token>.");
  const basis = String(args.api).replace(/\/+$/, "");
  const roep = async (methode, pad, body) => {
    const res = await fetch(basis + pad, {
      method: methode,
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const tekst = await res.text();
    let json = null;
    try { json = tekst ? JSON.parse(tekst) : null; } catch { /* geen JSON */ }
    if (!res.ok) throw new Error(`${methode} ${pad} → ${res.status}${json?.error ? `: ${json.error}` : ""}`);
    return json;
  };
  const bestaand = ((await roep("GET", "/api/studio/projecten")) || []).find((p) => p.naam === naam);
  if (bestaand && !args.vervang) fout(`"${naam}" bestaat al op ${basis} (id ${bestaand.id}); niets gedaan.`);
  if (bestaand) {
    // Vervangen gooit weg wat er in de Studio aan gedaan is: alleen als het project nog is zoals
    // een import het achterliet
    // (geen operaties in het log na de snapshot). Met --ook-gewijzigd vervallen die operaties
    // uitdrukkelijk: de nieuwe inhoud geldt dan tot en met het laatste volgnummer, zodat de
    // Studio ze niet opnieuw afspeelt.
    const staart = (bestaand.laatste_volgnummer || 0) - (bestaand.tot_volgnummer || 0);
    if (staart > 0 && !args["ook-gewijzigd"]) fout(`"${naam}" is in de Studio gewijzigd (${staart} operaties); niet vervangen. Met --ook-gewijzigd vervallen ze.`);
    werkbestand.project = { id: bestaand.id, naam };
    const meta = await roep("PUT", `/api/studio/projecten/${bestaand.id}`, { inhoud: werkbestand, versie: bestaand.versie, tot_volgnummer: bestaand.laatste_volgnummer || 0 });
    console.error(`vervangen op ${basis}: ${naam} (id ${bestaand.id}, versie ${meta?.versie})`);
    return;
  }
  const meta = await roep("POST", "/api/studio/projecten", { id, naam, inhoud: werkbestand });
  const lijst = (v) => (v && v !== true ? String(v).split(",").map((s) => s.trim()).filter(Boolean) : []);
  const toegang = [...lijst(args.schrijvers).map((subject) => ({ subject, recht: "schrijven" })), ...lijst(args.lezers).map((subject) => ({ subject, recht: "lezen" }))];
  if (toegang.length) await roep("PUT", `/api/studio/projecten/${id}/toegang`, { toegang });
  console.error(`aangemaakt op ${basis}: ${naam} (id ${meta?.id || id}); toegang: ${toegang.map((t) => `${t.subject} ${t.recht}`).join(", ") || "alleen de eigenaar"}`);
}
