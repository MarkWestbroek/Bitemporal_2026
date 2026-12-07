// naar-server.mjs — zet een werkbestand van de repo modeller als NIEUW project op een Omnium-server.
// Bestaat het project daar al (zelfde id of naam), dan doet dit script niets: op de server wordt
// het bewerkt, en een nieuwe run hoort daar als voorstel bij te komen (plan, fase 6).
//
//   node tools/repo-modeller/naar-server.mjs <werkbestand.json> <basis> <token-env> [schrijver …]
//   node tools/repo-modeller/naar-server.mjs <werkbestand.json> <basis> <token-env> --vervang
//   node tools/repo-modeller/naar-server.mjs <werkbestand.json> <basis> <token-env> --bijwerken [--behoud <deel van diagramnaam>]… [--bewaar <bestand>] [--proef]
//
// --vervang zet een nieuwe run over een project heen, maar ALLEEN als daar sinds het aanmaken niets
// in is gewijzigd (geen operaties). Is er wel gewerkt, dan weigert het script: handwerk gaat voor.
//
// <token-env>: de NAAM van de omgevingsvariabele met een API-token (omt_…), nooit het token zelf.
// Toegang: iedereen leest; de genoemde schrijvers (standaard `mark`) mogen bewerken.
import fs from "node:fs";
import { maakApi } from "../omnium-mcp/api.mjs";
import { leesProject } from "../omnium-mcp/model.mjs";

const [bestand, basis, tokenEnv, ...schrijvers] = process.argv.slice(2);
const token = process.env[tokenEnv || ""] || "";
if (!bestand || !basis || !token) {
  console.error("gebruik: node naar-server.mjs <werkbestand.json> <basis> <token-env> [schrijver …]");
  process.exit(2);
}
const inhoud = JSON.parse(fs.readFileSync(bestand, "utf8"));
const { id, naam } = inhoud.project;
const api = maakApi({ basis, token });
const bestaand = ((await api.get("/api/studio/projecten")) || []).find((p) => p.id === id || p.naam === naam);
if (schrijvers[0] === "--bijwerken") {
  // Een nieuwe run over een project waarin gewerkt is. De inhoud komt uit de nieuwe run; van de
  // diagrammen die je met --behoud noemt (een deel van de naam) blijft de opstelling van de
  // server staan: plaats en maat van elk blok dat nog bestaat, en de lijnen. Nieuwe blokken
  // krijgen de plaats uit de run. Met --bewaar <bestand> gaat de behouden opstelling ook naar
  // een bestand, als voorbeeld van een opstelling op betekenis.
  if (!bestaand) { console.error(`"${naam}" staat niet op ${basis}.`); process.exit(1); }
  const behoud = [], rest = schrijvers.slice(1);
  let bewaar = null;
  for (let i = 0; i < rest.length; i += rest[i] === "--proef" ? 1 : 2) { if (rest[i] === "--behoud") behoud.push(rest[i + 1].toLowerCase()); else if (rest[i] === "--bewaar") bewaar = rest[i + 1]; }
  const server = await leesProject(api, bestaand.id);
  const voorbeeld = {};
  for (const [pid, m] of Object.entries(inhoud.profielen)) {
    for (const d of Object.values(m.diagrams)) {
      if (!behoud.some((b) => d.naam.toLowerCase().includes(b))) continue;
      const oud = Object.values(server.profielen[pid]?.diagrams || {}).find((x) => x.naam === d.naam);
      if (!oud) { console.log(`niet op de server: ${d.naam}`); continue; }
      const stond = new Map((oud.nodes || []).map((n) => [n.elementId, n]));
      d.nodes = d.nodes.map((n) => stond.get(n.elementId) || n);
      d.edges = (oud.edges || []).filter((k) => !k.elementId || m.elements[k.elementId]);
      // Ook de lijndata (vorm, knikpunten) van relaties die nog bestaan.
      d.lijnen = Object.fromEntries(Object.entries(oud.lijnen || {}).filter(([id]) => m.elements[id]));
      voorbeeld[d.naam] = d.nodes.map((n) => ({ naam: m.elements[n.elementId]?.naam, type: m.elements[n.elementId]?.elementType, ...n.position, ...(n.size ? { w: n.size.width, h: n.size.height } : {}) }));
      console.log(`opstelling behouden: ${d.naam} (${d.nodes.filter((n) => stond.has(n.elementId)).length} van ${d.nodes.length} blokken)`);
    }
  }
  if (bewaar) fs.writeFileSync(bewaar, JSON.stringify(voorbeeld, null, 1) + "\n");
  if (rest.includes("--proef")) { console.log("proef: niets naar de server geschreven."); process.exit(0); }
  const p = await api.get(`/api/studio/projecten/${bestaand.id}`);
  const meta = await api.put(`/api/studio/projecten/${bestaand.id}`, { naam: p.naam, inhoud: { ...inhoud, project: { id: bestaand.id, naam: p.naam } }, versie: p.versie, clientId: "repo-modeller" });
  console.log("bijgewerkt:", JSON.stringify(meta).slice(0, 300));
  process.exit(0);
}
if (schrijvers[0] === "--vervang") {
  if (!bestaand) { console.error(`"${naam}" staat niet op ${basis}; gebruik het script zonder --vervang.`); process.exit(1); }
  const p = await api.get(`/api/studio/projecten/${bestaand.id}`);
  const ops = await api.get(`/api/studio/projecten/${bestaand.id}/ops?vanaf=0&limiet=1`);
  if ((p.laatste_volgnummer || 0) > 0 || (ops.ops || []).length || p.bijgewerkt_door !== p.eigenaar) {
    console.error(`In "${p.naam}" is op de server gewerkt (operaties of een andere bewerker); niet vervangen.`);
    process.exit(1);
  }
  const meta = await api.put(`/api/studio/projecten/${bestaand.id}`, { naam: p.naam, inhoud: { ...inhoud, project: { id: bestaand.id, naam: p.naam } }, versie: p.versie, clientId: "repo-modeller" });
  console.log("vervangen:", JSON.stringify(meta).slice(0, 300));
  process.exit(0);
}
if (bestaand) {
  console.error(`"${bestaand.naam}" bestaat al op ${basis} (id ${bestaand.id}); niets gedaan.`);
  process.exit(1);
}
const meta = await api.post("/api/studio/projecten", { id, naam, inhoud });
console.log("aangemaakt:", JSON.stringify(meta).slice(0, 300));
const toegang = [{ subject: "*", recht: "lezen" }, ...(schrijvers.length ? schrijvers : ["mark"]).map((s) => ({ subject: s, recht: "schrijven" }))];
await api.put(`/api/studio/projecten/${id}/toegang`, { toegang });
console.log("toegang:", JSON.stringify(toegang));
