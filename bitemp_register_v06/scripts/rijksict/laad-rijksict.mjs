// Laadt de grote ICT-activiteiten van het Rijk (open data van het Rijks ICT-dashboard, CC0) in
// het domein `rijksict`: één registratie per project. Zie docs/demo-rijksict/README.md.
//
//   node scripts/rijksict/laad-rijksict.mjs --droog                      # alleen tellen, niets schrijven
//   node scripts/rijksict/laad-rijksict.mjs --naar http://localhost:8082
//   OMNIUM_TOKEN=omt_… node scripts/rijksict/laad-rijksict.mjs --naar https://<host>
//
// Opties:
//   --bron <bestand|url>   standaard de open-data-URL van het dashboard
//   --naar <basis-url>     het register (standaard http://localhost:8082)
//   --token-env <naam>     omgevingsvariabele met een persoonlijk API-token (standaard OMNIUM_TOKEN)
//   --max <n>              hooguit n projecten opvoeren (om te proberen)
//   --droog                niets schrijven; toont wat er zou gebeuren
//   --replay <bestand>     niets naar een register sturen, maar alle registraties als replay-bestand
//                          schrijven (af te spelen met scripts/speel_replay_af.py); kijkt niet wat
//                          er al staat, dus speel zo'n bestand één keer af
//
// Opnieuw draaien mag: een project dat er al staat (zelfde naam, ministerie en startdatum) wordt
// overgeslagen. Het script werkt bestaande projecten niet bij.
import fs from "node:fs";
import { normaliseerProject, registratieVoor } from "./normaliseer.mjs";
import { schrijfReplay } from "./replay.mjs";

const BRON = "https://rijksictdashboard.nl/api/opendata/json";

function opties(argv) {
  const o = { bron: BRON, naar: "http://localhost:8082", "token-env": "OMNIUM_TOKEN", max: Infinity, droog: false, replay: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--droog") o.droog = true;
    else if (a.startsWith("--") && a.slice(2) in o) { o[a.slice(2)] = argv[i + 1]; i += 1; }
    else throw new Error(`Onbekende optie: ${a}`);
  }
  o.max = Number(o.max);
  o.naar = String(o.naar).replace(/\/+$/, "");
  return o;
}

async function leesBron(bron) {
  if (/^https?:\/\//.test(bron)) {
    const r = await fetch(bron, { headers: { "User-Agent": "omnium-rijksict-voorbeeld" } });
    if (!r.ok) throw new Error(`Bron ophalen mislukt: HTTP ${r.status}`);
    return r.json();
  }
  return JSON.parse(fs.readFileSync(bron, "utf8"));
}

/** De sleutels (naam|ministerie|startdatum) van de projecten die al in het register staan. */
async function bestaandeSleutels(naar, kop) {
  const sleutels = new Set();
  for (let offset = 0; ; offset += 100) {
    const r = await fetch(`${naar}/graphql/query`, {
      method: "POST", headers: kop,
      body: JSON.stringify({ query: `{ full_ict_projecten_list(limit: 100, offset: ${offset}) { id ict_projectgegevens { naam ministerie startdatum } } }` }),
    });
    const json = await r.json().catch(() => null);
    if (!r.ok || json?.errors) throw new Error(`Bestaande projecten lezen mislukt (HTTP ${r.status}): ${JSON.stringify(json?.errors || json).slice(0, 300)}`);
    const rijen = json.data.full_ict_projecten_list || [];
    for (const rij of rijen) {
      const g = rij.ict_projectgegevens || {};
      sleutels.add(`${g.naam}|${g.ministerie}|${g.startdatum || ""}`);
    }
    if (rijen.length < 100) return sleutels;
  }
}

const o = opties(process.argv.slice(2));
const token = (process.env[o["token-env"]] || "").trim();
const kop = { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };

const bron = await leesBron(o.bron);
const projecten = bron.map(normaliseerProject);
const bruikbaar = projecten.filter(Boolean);
const peil = bruikbaar.map((p) => p.projectstatus.peildatum).filter(Boolean).sort().pop();
console.log(`Bron: ${bron.length} projecten, ${bruikbaar.length} bruikbaar, laatste peildatum ${peil}.`);

if (o.droog) {
  const wijzigingen = bruikbaar.reduce((a, p) => a + registratieVoor(p, "").wijzigingen.length, 0);
  console.log(`Droog: zou ${Math.min(bruikbaar.length, o.max)} registraties doen (alle projecten samen ${wijzigingen} wijzigingen). Er is niets geschreven.`);
  process.exit(0);
}

const opmerking = `Rijks ICT-dashboard, open data (CC0), opgehaald op ${new Date().toISOString().slice(0, 10)}`;

if (o.replay) {
  const kies = bruikbaar.slice(0, o.max);
  const n = schrijfReplay(o.replay, {
    bron: "scripts/rijksict/laad-rijksict.mjs --replay",
    beschrijving: `Voorbeelddomein rijksict: ${kies.length} grote ICT-activiteiten van het Rijk, één registratie per project. Bron: open data van het Rijks ICT-dashboard (CC0), laatste peildatum ${peil}. Vereist een backend met het domein rijksict (api 0.41.0). Eén keer afspelen: het bestand kijkt niet wat er al staat. Zie docs/demo-rijksict/README.md.`,
    stappen: kies.map((p) => ({ beschrijving: `IctProject ${p.projectgegevens.naam}`.slice(0, 120), body: registratieVoor(p, opmerking) })),
  });
  console.log(`Replay geschreven: ${o.replay} (${n} registraties). Er is niets naar een register gestuurd.`);
  process.exit(0);
}

const bestaand = await bestaandeSleutels(o.naar, kop);
const nieuw = bruikbaar.filter((p) => !bestaand.has(p.sleutel)).slice(0, o.max);
console.log(`Register ${o.naar}: ${bestaand.size} projecten staan er al, ${nieuw.length} op te voeren.`);

let gelukt = 0;
const mislukt = [];
for (const p of nieuw) {
  const r = await fetch(`${o.naar}/registratie/`, { method: "POST", headers: kop, body: JSON.stringify(registratieVoor(p, opmerking)) });
  if (r.ok) gelukt += 1;
  else {
    mislukt.push({ project: p.projectgegevens.naam, status: r.status, antwoord: (await r.text()).slice(0, 400) });
    // Niet mogen schrijven verandert niet per project: stop meteen.
    if (r.status === 401 || r.status === 403) break;
  }
  if ((gelukt + mislukt.length) % 50 === 0) console.log(`  ${gelukt + mislukt.length} van ${nieuw.length}…`);
}
console.log(`Klaar: ${gelukt} opgevoerd, ${mislukt.length} mislukt, ${bestaand.size} stonden er al.`);
for (const m of mislukt.slice(0, 10)) console.log(`  MISLUKT ${m.status} ${m.project}: ${m.antwoord}`);
if (mislukt.length) process.exit(1);
