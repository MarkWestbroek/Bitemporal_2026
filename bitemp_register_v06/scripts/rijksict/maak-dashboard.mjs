// Maakt de QueryDefinities en het dashboard `rijksict` van het voorbeelddomein.
// Zie docs/demo-rijksict/README.md.
//
//   node scripts/rijksict/maak-dashboard.mjs --naar http://localhost:8082 [--droog]
//   OMNIUM_TOKEN=omt_… node scripts/rijksict/maak-dashboard.mjs --naar https://<host>
//
//   node scripts/rijksict/maak-dashboard.mjs --replay <bestand>   # als replay-bestand, niets versturen
//
// Opnieuw draaien mag: wat al bestaat (op naam) wordt overgeslagen, niet bijgewerkt. Met --replay
// wordt niet gekeken wat er al staat: speel zo'n bestand één keer af.
import { schrijfReplay } from "./replay.mjs";

const argv = process.argv.slice(2);
const arg = (naam, standaard) => { const i = argv.indexOf(`--${naam}`); return i >= 0 ? argv[i + 1] : standaard; };
const naar = String(arg("naar", "http://localhost:8082")).replace(/\/+$/, "");
const droog = argv.includes("--droog");
const replay = arg("replay", "");
const stappen = [];
const token = (process.env[arg("token-env", "OMNIUM_TOKEN")] || "").trim();
const kop = { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
const vandaag = new Date().toISOString().slice(0, 10);

// Elk document neemt $limit en $offset aan (de tegel bladert door de pagina's) en $peiltijdstip
// (voor het verschil met een eerder moment).
const VELDEN = `id
    weergavenaam
    ict_projectgegevens { naam ministerie organisatie onderwerp soort_activiteit startjaar }
    ict_projectaanpakken { maatwerk ontwikkelwijze realisatie open_source }
    ict_projectstatussen { status peildatum }
    ict_projectkosten { geschatte_kosten werkelijke_kosten kostenontwikkeling_pct geschatte_einddatum doorlooptijd_maanden uitloop_maanden aandeel_extern_pct }`;
const document = (naam, filter) => `query ${naam}($peiltijdstip: DateTime, $limit: Int = 100, $offset: Int = 0) {
  full_ict_projecten_list(${filter ? `filter: ${filter}, ` : ""}peiltijdstip: $peiltijdstip, limit: $limit, offset: $offset) {
    ${VELDEN}
  }
}`;
const LOPEND = `{ ict_projectstatussen: { status: { in: ["in_uitvoering", "in_herorientatie", "nog_niet_gestart"] } } }`;
const BZK = `{ ict_projectgegevens: { ministerie: { eq: "Binnenlandse Zaken en Koninkrijksrelaties" } } }`;

const QUERIES = [
  { naam: "rijksict-projecten", beschrijving: "Alle grote ICT-activiteiten van het Rijk (voorbeelddomein rijksict), met de gegevens voor het dashboard.", document: document("RijksictProjecten", null) },
  { naam: "rijksict-lopend", beschrijving: "De lopende ICT-activiteiten: in uitvoering, in heroriëntatie of nog niet gestart.", document: document("RijksictLopend", LOPEND) },
  { naam: "rijksict-bzk-lopend", beschrijving: "De lopende ICT-activiteiten van het ministerie van BZK.", document: document("RijksictBzkLopend", `{ and: [ ${LOPEND}, ${BZK} ] }`) },
];

const P = "ict_projectgegevens", A = "ict_projectaanpakken", S = "ict_projectstatussen", K = "ict_projectkosten";
const TEGELS = [
  { titel: "Lopende ICT-activiteiten", querydefinitie: "rijksict-lopend", weergave: "aantal", vergelijk_met: "maand" },
  { titel: "Geschatte kosten, lopend (mln euro)", querydefinitie: "rijksict-lopend", weergave: "aantal", meetwaarde: `${K}.geschatte_kosten`, aggregatie: "som", vergelijk_met: "maand" },
  { titel: "Gemiddelde uitloop, lopend (maanden)", querydefinitie: "rijksict-lopend", weergave: "aantal", meetwaarde: `${K}.uitloop_maanden`, aggregatie: "gemiddelde" },
  { titel: "Gemiddeld aandeel extern personeel, lopend (%)", querydefinitie: "rijksict-lopend", weergave: "aantal", meetwaarde: `${K}.aandeel_extern_pct`, aggregatie: "gemiddelde" },
  { titel: "Activiteiten per ministerie, naar status", querydefinitie: "rijksict-projecten", weergave: "grafiek", grafieksoort: "staaf", gestapeld: true, categorie: `${P}.ministerie`, reeks: `${S}.status` },
  { titel: "Lopend: maatwerk of niet", querydefinitie: "rijksict-lopend", weergave: "grafiek", grafieksoort: "taart", categorie: `${A}.maatwerk` },
  { titel: "Lopend: geschatte kosten per ministerie (mln euro)", querydefinitie: "rijksict-lopend", weergave: "grafiek", grafieksoort: "staaf", categorie: `${P}.ministerie`, meetwaarde: `${K}.geschatte_kosten`, aggregatie: "som" },
  { titel: "Ministerie tegen ontwikkelwijze (alle activiteiten)", querydefinitie: "rijksict-projecten", weergave: "kruistabel", categorie: `${P}.ministerie`, reeks: `${A}.ontwikkelwijze` },
  { titel: "Wie doet het werk: ministerie tegen realisatie (lopend)", querydefinitie: "rijksict-lopend", weergave: "kruistabel", categorie: `${P}.ministerie`, reeks: `${A}.realisatie` },
  { titel: "Gemiddelde uitloop per soort activiteit (maanden, alle activiteiten)", querydefinitie: "rijksict-projecten", weergave: "grafiek", grafieksoort: "radar", categorie: `${P}.soort_activiteit`, meetwaarde: `${K}.uitloop_maanden`, aggregatie: "gemiddelde" },
  { titel: "Gestarte activiteiten per jaar, maatwerk of niet", querydefinitie: "rijksict-projecten", weergave: "grafiek", grafieksoort: "lijn", categorie: `${P}.startjaar`, reeks: `${A}.maatwerk` },
  { titel: "Lopende activiteiten van BZK", querydefinitie: "rijksict-bzk-lopend", weergave: "tabel", kolommen: `weergavenaam, ${S}.status, ${A}.maatwerk, ${A}.ontwikkelwijze, ${A}.realisatie, ${K}.geschatte_kosten, ${K}.uitloop_maanden, ${K}.geschatte_einddatum` },
];

async function namenVan(pad, sleutel, geNamen) {
  const r = await fetch(`${naar}/full/${pad}`, { headers: kop });
  if (!r.ok) throw new Error(`${pad} lezen mislukt: HTTP ${r.status}`);
  const json = await r.json();
  const namen = new Set();
  for (const full of json[sleutel] || []) {
    if (!full || full.afvoer) continue;
    for (const hub of full[geNamen] || []) for (const d of hub.data || []) if (!d.afvoer && d.naam) namen.add(d.naam);
  }
  return namen;
}

async function registreer(wat, body) {
  if (replay) { stappen.push({ beschrijving: wat, body }); return; }
  if (droog) { console.log(`  droog: ${wat}`); return; }
  const r = await fetch(`${naar}/registratie/`, { method: "POST", headers: kop, body: JSON.stringify(body) });
  const tekst = await r.text();
  if (!r.ok) throw new Error(`${wat} mislukt (HTTP ${r.status}): ${tekst.slice(0, 500)}`);
  console.log(`  ${wat}: opgevoerd`);
}

const bestaandeQueries = replay ? new Set() : await namenVan("query_definities", "query definities", "query_definitie_namen");
for (const q of QUERIES) {
  if (bestaandeQueries.has(q.naam)) { console.log(`  QueryDefinitie ${q.naam}: staat er al`); continue; }
  const Q = "$nieuw.q";
  await registreer(`QueryDefinitie ${q.naam}`, {
    registratie: { registratietype: "registratie", opmerking: "Voorbeelddomein rijksict: QueryDefinitie voor het dashboard" },
    wijzigingen: [
      { opvoer: { querydefinitie: { id: Q } } },
      { opvoer: { querydefinitie_aanvang: { querydefinitie_id: Q, datum: vandaag } } },
      { opvoer: { querydefinitienaam: { querydefinitie_id: Q, naam: q.naam } } },
      { opvoer: { querydefinitiebeschrijving: { querydefinitie_id: Q, beschrijving: q.beschrijving } } },
      { opvoer: { querydefinitiestatus: { querydefinitie_id: Q, status: "actief" } } },
      { opvoer: { querydefinitietoegankelijkheid: { querydefinitie_id: Q, toegankelijkheid: "publiek" } } },
      { opvoer: { querydefinitiedocument: { querydefinitie_id: Q, graphql_document: q.document, definitie_versie: "1.0", toelichting: "Bron: open data van het Rijks ICT-dashboard (CC0)." } } },
    ],
  });
}

const bestaandeDashboards = replay ? new Set() : await namenVan("dashboard_definities", "dashboard definities", "dashboard_definitie_namen");
if (bestaandeDashboards.has("rijksict")) console.log("  Dashboard rijksict: staat er al");
else {
  const D = "$nieuw.d";
  await registreer("Dashboard rijksict", {
    registratie: { registratietype: "registratie", opmerking: "Voorbeelddomein rijksict: dashboard" },
    wijzigingen: [
      { opvoer: { dashboarddefinitie: { id: D } } },
      { opvoer: { dashboarddefinitie_aanvang: { dashboarddefinitie_id: D, datum: vandaag } } },
      { opvoer: { dashboarddefinitienaam: { dashboarddefinitie_id: D, naam: "rijksict", beschrijving: "Grote ICT-activiteiten van het Rijk. Bron: open data van het Rijks ICT-dashboard (CC0). Aanpak en kosten zijn bij het laden teruggebracht tot vaste waarden; zie docs/demo-rijksict." } } },
      ...TEGELS.map((t, i) => ({ opvoer: { dashboarddefinitietegel: { dashboarddefinitie_id: D, volgorde: (i + 1) * 10, ...t } } })),
      { opvoer: { dashboarddefinitiestatus: { dashboarddefinitie_id: D, status: "actief" } } },
    ],
  });
}
if (replay) {
  const n = schrijfReplay(replay, {
    bron: "scripts/rijksict/maak-dashboard.mjs --replay",
    beschrijving: "Voorbeelddomein rijksict: drie QueryDefinities (rijksict-projecten, rijksict-lopend, rijksict-bzk-lopend) en het dashboard 'rijksict' met twaalf tegels. Vereist een backend met het domein rijksict en de tegelvelden gestapeld en vergelijk_met (api 0.41.0), en een frontend met kengetal, kruistabel en bladeren (studio 0.57.0). Eén keer afspelen. Openen: /viz/react/dashboard.html?dashboard=rijksict. Zie docs/demo-rijksict/README.md.",
    stappen,
  });
  console.log(`Replay geschreven: ${replay} (${n} registraties). Er is niets naar een register gestuurd.`);
  process.exit(0);
}
console.log(`Klaar. Dashboard: ${naar}/viz/react/dashboard.html?dashboard=rijksict`);
