// Zet één voorbeeld uit `voorbeelden/schakelingen.js` erbij in het project Schematics op een server
// (een eigen map onder zijn rubriek, zoals de andere voorbeelden) en schrijft desgewenst een
// export van het hele project. Bestaat het voorbeeld er al (deels), dan doet het script niets.
//
//   node --import ./bitemp_register_v06/web/vite/test/register-aliases.mjs \
//     bitemp_register_v06/docs/schematics/voorbeeld-naar-server.mjs <voorbeeld-id> [--toepassen] [export.json]
//
// Zonder --toepassen alleen het voorstel. De server staat in OMNIUM_URL (standaard app), het
// token in OMNIUM_TOKEN_CLAUDE (de eigenaar van het project).
import fs from "node:fs";
const toepassen = process.argv.includes("--toepassen");
const uit = process.argv.slice(2).find((a) => a.endsWith(".json"));
const ID = process.argv.slice(2).find((a) => !a.startsWith("--") && !a.endsWith(".json"));
if (!ID) { console.log("geef het id van een voorbeeld (bv. led-kleuren)"); process.exit(1); }
const B = new URL("../../", import.meta.url).href;
const { maakApi } = await import(B + "tools/omnium-mcp/api.mjs");
const { leesProject } = await import(B + "tools/omnium-mcp/model.mjs");
const { bouwProject, PROJECT_ID } = await import(B + "docs/schematics/bouw.mjs");
const P = "schakeling05", PRE = `vb_${ID}`, MAP = `map_${ID}`;
const lokaal = bouwProject();
const m = lokaal.profielen[P];
const kies = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith(PRE + "_")));
const elements = kies(m.elements), diagrams = kies(m.diagrams);
const map = lokaal.structuur.mappen[MAP];
if (!map || !Object.keys(elements).length) { console.log(`geen voorbeeld met id "${ID}" in de code`); process.exit(1); }
const plaatsen = Object.entries(lokaal.structuur.plaatsing).filter(([, v]) => v === MAP).map(([k]) => k);
const api = maakApi({ basis: process.env.OMNIUM_URL || "https://app.omnium-ide.nl", token: process.env.OMNIUM_TOKEN_CLAUDE || "" });
const p = await leesProject(api, PROJECT_ID);
const els = p.profielen[P].elements;
const bestaat = Object.keys(els).filter((k) => k.startsWith(PRE + "_")).length;
const ouder = p.mappen[map.ouderId];
const broers = Object.values(p.mappen).filter((x) => x.ouderId === map.ouderId);
console.log(`voorbeeld: ${Object.keys(elements).length} elementen, ${Object.keys(diagrams).length} diagram; map "${map.naam}" onder "${ouder?.naam}" (daar nu ${broers.length}: ${broers.map((b) => b.naam).join(", ")}); ${plaatsen.length} plaatsingen`);
console.log(`op de server: ${bestaat} elementen met dit voorvoegsel, map bestaat: ${!!p.mappen[MAP]}`);
if (bestaat || p.mappen[MAP]) { console.log("staat er al (deels); niets gedaan"); process.exit(1); }
if (!ouder) { console.log("de rubriek ontbreekt op de server; niets gedaan"); process.exit(1); }
if (!toepassen) { console.log("(voorstel)"); process.exit(0); }
const nr = Date.now() * 10;
const ops = [
  { store: `model:${P}`, op: "patchElementen", args: [{ zet: elements, wis: [] }] },
  { store: `model:${P}`, op: "patchDiagrammen", args: [{ zet: diagrams, wis: [] }] },
  { store: "structuur", op: "nieuweMap", args: [map.naam, map.ouderId, MAP] },
  { store: "structuur", op: "plaatsPerMap", args: [{ [MAP]: plaatsen }] },
];
await api.post(`/api/studio/projecten/${PROJECT_ID}/ops`, { clientId: "claude-voorbeeld", ops: ops.map((o, i) => ({ ...o, lokaalNr: nr + i + 1 })) });
const na = await leesProject(api, PROJECT_ID);
const norm = (o) => JSON.stringify(o, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v));
const gelijk = Object.keys(elements).filter((k) => norm(na.profielen[P].elements[k]) === norm(elements[k])).length;
console.log(`na: ${gelijk} van ${Object.keys(elements).length} elementen gelijk aan de code; diagram aanwezig: ${!!na.profielen[P].diagrams[Object.keys(diagrams)[0]]}; map "${na.mappen[MAP]?.naam}" onder "${na.mappen[na.mappen[MAP]?.ouderId]?.naam}"; in de map: ${plaatsen.filter((k) => na.plaatsing[k] === MAP).length} van ${plaatsen.length}; elementen ${Object.keys(els).length} → ${Object.keys(na.profielen[P].elements).length}`);
if (uit) {
  const profielen = {};
  for (const [pid, mm] of Object.entries(na.profielen)) {
    if (!Object.keys(mm.elements).length && !Object.keys(mm.diagrams).length) continue;
    profielen[pid] = { diagramTypeId: pid, elements: mm.elements, diagrams: mm.diagrams, actiefDiagramId: Object.keys(mm.diagrams)[0] || null, meta: null };
  }
  fs.writeFileSync(uit, JSON.stringify({ formaat: "studio-project", versie: 3, project: { id: PROJECT_ID, naam: na.naam }, structuur: { mappen: na.mappen, plaatsing: na.plaatsing, plaatsingVolgorde: Object.keys(na.plaatsing) }, kruisverbanden: na.links || [], profielen }, null, 1) + "\n");
  console.log(`export: ${uit} (${Math.round(fs.statSync(uit).size / 1024)} kB, t/m operatie ${na.laatste})`);
}
