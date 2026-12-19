// model.mjs — modellen lezen en wijzigen via de MCP (AI-1 stap 2, 14-10-2026).
//
// Zelfde regelset en toepasser als de ✨ assistent in de Studio, alleen is hier de AI-client
// (Claude Code, …) de "lezer": hij levert een plan, deze module controleert het tegen de
// profielen (assistentKern.controleerPlan) en maakt er projectsync-operaties van
// (wijziging.maakWijziging + naarOps). Die gaan via POST /api/studio/projecten/:id/ops naar de
// server; elke open Studio past ze live toe. Eén set modeloperaties, twee ingangen.
//
// De stand van een project = snapshot (GET /api/studio/projecten/:id) + de operaties daarna,
// nagespeeld in Node-stores (sidecarImport.maakStand/speelOpsNa, ook gebruikt door de
// EA-import uit git). De profielen (M2) komen uit profielen.json, gegenereerd met
// web/vite/scripts/profielen-voor-mcp.mjs.
import { readFileSync } from "node:fs";
import { maakMeldingen, oordeelRegel, weigerToepassen, vervolgRegel } from "./meldingen.mjs";

const SRC = new URL("../../web/vite/src/", import.meta.url);
const laad = (pad) => import(new URL(pad, SRC).href);

let _kern = null;
/** De gedeelde modules uit de Studio (lui: alleen nodig voor de modeltools). */
async function kern() {
  if (_kern) return _kern;
  try {
    const [k, w, s] = await Promise.all([laad("studio/assistent/assistentKern.js"), laad("studio/assistent/wijziging.js"), laad("diagramprofielen/ea/sidecarImport.js")]);
    _kern = { ...k, ...w, maakStand: s.maakStand, speelOpsNa: s.speelOpsNa };
    return _kern;
  } catch (e) {
    throw new Error(`De modeltools gebruiken de Studio-code uit web/vite; draai daar eerst 'npm install' (${e.message})`);
  }
}

// Layout-strategieën per diagramtype (descriptor.layouts met `run`), voor opstel-acties als
// "hierarchisch". De profielmodule moet in gewone Node laden (canoniek-uml kan dat); lukt dat
// niet, dan heeft dat profiel hier geen layouts en meldt de wijziging het.
// De descriptor van een diagramtype met zijn code (layouts, handelingen). De profielmodule moet in
// gewone Node laden: `index.js`, en als die JSX binnenhaalt (iconen) de kale `descriptor.js`.
// Lukt geen van beide, dan null: layouts komen dan uit profielen.json, handelingen kunnen niet.
const _descriptors = new Map();
export async function descriptorVoor(diagramTypeId) {
  if (!diagramTypeId) return null;
  if (!_descriptors.has(diagramTypeId)) {
    let d = null;
    for (const bestand of ["index.js", "descriptor.js"]) {
      try {
        const m = await laad(`diagramprofielen/${diagramTypeId}/${bestand}`);
        d = Object.values(m).find((x) => x && typeof x === "object" && x.id === diagramTypeId && Array.isArray(x.elementTypes)) || null;
      } catch {
        d = null;
      }
      if (d) break;
    }
    _descriptors.set(diagramTypeId, d);
  }
  return _descriptors.get(diagramTypeId);
}
export const zetDescriptor = (diagramTypeId, d) => { _descriptors.set(diagramTypeId, d); }; // tests

const _layouts = new Map();
export async function layoutsVoor(diagramTypeId) {
  if (!diagramTypeId) return [];
  if (!_layouts.has(diagramTypeId)) {
    let lijst = [];
    try {
      const d = await descriptorVoor(diagramTypeId);
      lijst = d?.layouts || [];
      // Zonder eigen layouts: de algemene layout volgens de LayoutStijlen (zoals vulLayoutsAan in de Studio).
      if (!lijst.length && d) lijst = (await laad("diagramcore/layout/leesvolgorde.js")).leesvolgordeLayouts(d);
    } catch {
      lijst = [];
    }
    // Profielmodule laadt niet in Node (JSX): stijlen, facetten en typen uit profielen.json.
    if (!lijst.length) {
      const p = profielen().find((x) => x.diagramTypeId === diagramTypeId);
      if (p?.layoutTypen) {
        lijst = (await laad("diagramcore/layout/leesvolgorde.js")).leesvolgordeLayouts({
          id: diagramTypeId,
          elementTypes: p.layoutTypen,
          ...(p.facetten ? { facetten: p.facetten } : {}),
          ...(p.layoutStijlen !== undefined ? { layoutStijlen: p.layoutStijlen } : {}),
        });
      }
    }
    _layouts.set(diagramTypeId, lijst);
  }
  return _layouts.get(diagramTypeId);
}

let _profielen = null;
export function profielen() {
  if (!_profielen) _profielen = JSON.parse(readFileSync(new URL("./profielen.json", import.meta.url), "utf8")).profielen;
  return _profielen;
}
export const zetProfielen = (lijst) => { _profielen = lijst; }; // tests

/** Project op id of (deel van de) naam, uit de projecten waar de gebruiker bij mag. */
export async function zoekProject(api, project) {
  const lijst = (await api.get("/api/studio/projecten")) || [];
  const p = String(project || "").trim().toLowerCase();
  const gevonden = lijst.find((x) => x.id === project) || lijst.find((x) => x.naam?.toLowerCase() === p) || lijst.filter((x) => x.naam?.toLowerCase().includes(p));
  if (Array.isArray(gevonden)) {
    if (gevonden.length === 1) return gevonden[0];
    if (!gevonden.length) throw new Error(`Geen project "${project}" (of geen toegang). Projecten: ${lijst.map((x) => x.naam).join(", ") || "geen"}.`);
    throw new Error(`"${project}" past op meerdere projecten: ${gevonden.map((x) => x.naam).join(", ")}.`);
  }
  return gevonden;
}

/** Snapshot + operaties → {stand (Node-stores), structuur, profielen, laatste}. */
export async function leesProject(api, id) {
  const k = await kern();
  for (let poging = 0; poging < 3; poging++) {
    const p = await api.get(`/api/studio/projecten/${encodeURIComponent(id)}`);
    const inhoud = typeof p.inhoud === "string" ? JSON.parse(p.inhoud) : p.inhoud || {};
    const stand = k.maakStand(inhoud);
    let vanaf = p.tot_volgnummer || 0;
    let opnieuw = false;
    for (;;) {
      const d = await api.get(`/api/studio/projecten/${encodeURIComponent(id)}/ops?vanaf=${vanaf}&limiet=1000`);
      if (d.snapshotNodig) { opnieuw = true; break; }
      k.speelOpsNa(stand, d.ops || []);
      vanaf = d.laatste ?? vanaf;
      if (!d.meer) break;
    }
    if (opnieuw) continue;
    const s = stand.structuur.getState();
    const modellen = {};
    for (const [pid, st] of stand.modellen) modellen[pid] = { elements: st.getState().elements || {}, diagrams: st.getState().diagrams || {} };
    return { naam: p.naam, recht: p.recht, mappen: s.mappen || {}, plaatsing: s.plaatsing || {}, profielen: modellen, links: stand.kruis.links, laatste: vanaf };
  }
  throw new Error("Het project werd tijdens het lezen steeds gecompacteerd; probeer het zo nog eens.");
}

/**
 * Elementen zoeken (15-12, dienstenmodule): op naam of op de waarde van een eigenschap, in het
 * hele project. Met `veld` (bv. "bwbVerwijzing") telt alleen dat veld en moet de waarde gelijk
 * zijn (hoofdletter- en spatie-ongevoelig): zo vindt een agent een bestaand wetsartikel en maakt
 * hij het niet dubbel. Zonder `veld`: bevat-zoeken in naam en alle eigenschappen.
 * @returns {{profielId: string, id: string, naam: string, type: string, waar: string|null, treffer: string}[]}
 */
export function zoekElementen(proj, { tekst = "", veld = "", taal = "" } = {}) {
  const norm = (x) => String(x ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const q = norm(tekst);
  if (!q) return [];
  const uit = [];
  for (const [pid, p] of Object.entries(proj.profielen || {})) {
    if (taal && pid !== taal) continue;
    for (const el of Object.values(p.elements || {})) {
      if (!el || el.source) continue; // relaties (source/target) niet
      const data = el.data || {};
      let treffer = null;
      if (veld) {
        if (norm(data[veld]) === q) treffer = `${veld}=${data[veld]}`;
      } else if (norm(el.naam).includes(q)) {
        treffer = "naam";
      } else {
        const k = Object.keys(data).find((s) => typeof data[s] === "string" && !/kleur|uuid/i.test(s) && norm(data[s]).includes(q));
        if (k) treffer = `${k}=${data[k]}`;
      }
      if (!treffer) continue;
      const plek = proj.plaatsing?.[`el::${pid}::${el.id}`];
      const map = plek && !String(plek).startsWith("el::") && proj.mappen?.[plek] ? plek : null;
      const dia = Object.values(p.diagrams || {}).find((d) => (d.nodes || []).some((n) => (n.elementId || n.id) === el.id));
      uit.push({
        profielId: pid, id: el.id, naam: el.naam || el.id, type: el.elementType || el.type || "?",
        waar: map ? `map ${mapPad(proj, map)}` : dia ? `diagram ${dia.naam || dia.id}` : null, treffer,
      });
    }
  }
  return uit;
}

/**
 * De uitkomst van GET …/vergelijk (branch tegen MAIN) als korte lijst voor een agent of een site
 * (15-12, dienstenmodule). Drie groepen: in de afgesplitste map (nieuw, gewijzigd, weg, conflict),
 * buiten de map (zou bij samenvoegen `ookBuitenMap` vragen) en alleen op MAIN veranderd (wacht).
 * @param {{verschillen?: any[], telling?: Record<string, number>}} d
 * @returns {{telling: Record<string, number>, inMap: any[], buitenMap: any[], opMain: any[]}}
 */
export function vergelijkOverzicht(d) {
  const kort = (v) => ({
    sleutel: v.sleutel || `${v.soort}:${v.profielId ?? ""}:${v.id}`,
    soort: v.soort, ...(v.elementType ? { type: v.elementType } : {}), profielId: v.profielId ?? null,
    // Een pijl heet naar zijn uiteinden; een kruisverband "A komt voort uit B" (de api geeft van/naar sinds 17-12).
    id: v.id, naam: v.van && v.naar ? (v.soort === "kruisverband" ? `${v.van} ${v.naam} ${v.naar}` : `${v.naam ? `${v.naam}: ` : ""}${v.van} → ${v.naar}`) : v.naam || v.id, status: v.status,
    ...(v.regels ? { regels: v.regels } : {}), ...(v.velden?.length ? { velden: v.velden } : {}),
  });
  const alle = Array.isArray(d?.verschillen) ? d.verschillen : [];
  return {
    telling: d?.telling || {},
    inMap: alle.filter((v) => v.status !== "main" && v.inScope).map(kort),
    buitenMap: alle.filter((v) => v.status !== "main" && !v.inScope).map(kort),
    opMain: alle.filter((v) => v.status === "main").map(kort),
  };
}

/** Tekstvorm van vergelijkOverzicht. */
export function vergelijkTekst(o, { max = 200 } = {}) {
  const regel = (v) => `- ${v.status} ${v.soort}${v.type ? ` (${v.type})` : ""}: ${v.naam} [${v.profielId ?? "—"}, ${v.id}]${v.velden ? ` — ${v.velden.join(", ")}` : ""}${v.regels ? ` — beslistabel: ${["nieuw", "gewijzigd", "weg"].filter((s) => v.regels[s]).map((s) => `${v.regels[s]} ${s}`).join(", ")}` : ""}`;
  const groep = (kop, lijst) => (lijst.length ? [`${kop} (${lijst.length}):`, ...lijst.slice(0, max).map(regel), ...(lijst.length > max ? [`… en ${lijst.length - max} meer`] : [])] : []);
  const t = o.telling || {};
  const r = [
    `Telling: ${["nieuw", "gewijzigd", "weg", "conflict", "main"].map((k) => `${k} ${t[k] || 0}`).join(", ")}`,
    ...groep("In de afgesplitste map", o.inMap),
    ...groep("Buiten de map (samenvoegen vraagt daar een aparte keuze)", o.buitenMap),
    ...groep("Alleen op MAIN veranderd (komt mee bij bijwerken)", o.opMain),
  ];
  if (!o.inMap.length && !o.buitenMap.length && !o.opMain.length) r.push("Geen verschillen met MAIN.");
  return r.join("\n");
}

/** Map op pad ("Test/Uitwerking"), id of naam; "" of "/" = de hoofdmap. */
export function zoekMap(mappen, map) {
  const m = String(map ?? "").trim();
  if (!m || m === "/") return null;
  if (mappen[m]) return mappen[m];
  if (m.startsWith("el::")) return { id: m }; // uitwerking: een element als ouder
  const delen = m.split("/").map((x) => x.trim()).filter(Boolean);
  let ouder = null, gevonden = null;
  for (const deel of delen) {
    gevonden = Object.values(mappen).find((x) => (x.ouderId || null) === ouder && x.naam.toLowerCase() === deel.toLowerCase());
    if (!gevonden) break;
    ouder = gevonden.id;
  }
  if (gevonden) return gevonden;
  const opNaam = Object.values(mappen).filter((x) => x.naam.toLowerCase() === m.toLowerCase());
  if (opNaam.length === 1) return opNaam[0];
  throw new Error(opNaam.length ? `Map "${m}" is niet eenduidig; geef het pad (bv. Ouder/${m}).` : `Map "${m}" bestaat niet.`);
}

export function mapPad(proj, id) {
  const { mappen = {}, plaatsing = {}, profielen = {} } = proj;
  const naam = (x) => {
    if (mappen[x]) return mappen[x].naam;
    const [, pid, eid] = x.split("::"); // uitwerking: element als ouder
    return profielen[pid]?.elements?.[eid]?.naam || eid;
  };
  const delen = [];
  for (let x = id, i = 0; x && i < 50; x = mappen[x] ? mappen[x].ouderId : plaatsing[x], i++) delen.unshift(naam(x));
  return delen.join("/");
}

/** De boom als tekst: mappen met hun diagrammen (per taal). */
export function boomTekst(proj) {
  const taalNaam = new Map(profielen().map((p) => [p.id, p.naam]));
  const diagrammenIn = new Map();
  for (const [pid, p] of Object.entries(proj.profielen)) {
    for (const d of Object.values(p.diagrams)) {
      const map = proj.plaatsing[`${pid}::${d.id}`] || null;
      if (!diagrammenIn.has(map)) diagrammenIn.set(map, []);
      diagrammenIn.get(map).push(`${d.naam || d.id} [${taalNaam.get(pid) || pid}, ${d.id}]`);
    }
  }
  const regels = [];
  const kinderen = (ouder) => Object.values(proj.mappen).filter((m) => (m.ouderId || null) === ouder).sort((a, b) => (a.volgorde || 0) - (b.volgorde || 0));
  // Uitwerking: elementen die zelf ouder zijn (M3 `uitwerking`), met hun diagrammen eronder.
  const elementOuders = [...new Set(Object.values(proj.plaatsing).filter((o) => typeof o === "string" && o.startsWith("el::")))];
  const naamVan = (key) => { const [, pid, eid] = key.split("::"); return proj.profielen[pid]?.elements?.[eid]?.naam || eid; };
  const loop = (ouder, diepte) => {
    for (const d of diagrammenIn.get(ouder) || []) regels.push(`${"  ".repeat(diepte)}◇ ${d}`);
    for (const ek of elementOuders) {
      if ((proj.plaatsing[ek] || null) !== ouder) continue;
      regels.push(`${"  ".repeat(diepte)}▹ ${naamVan(ek)} [uitwerking van ${ek}]`);
      loop(ek, diepte + 1);
    }
    for (const m of kinderen(ouder)) { regels.push(`${"  ".repeat(diepte)}▸ ${m.naam}`); loop(m.id, diepte + 1); }
  };
  loop(null, 0);
  return regels.join("\n") || "(leeg project)";
}

let lokaalNr = 0;
const CLIENT_ID = `mcp-${process.pid}`;

/**
 * Het werktuig in de stempel (Stempel.via, 12-12-2026): OMNIUM_MCP_VIA, anders de naam van de
 * MCP-client die zich meldde ("claude-code" → "Claude Code (MCP)"), anders "MCP".
 */
let via = process.env.OMNIUM_MCP_VIA || "MCP";
export function zetMcpClient(naam) {
  if (process.env.OMNIUM_MCP_VIA || !naam) return;
  const mooi = { "claude-code": "Claude Code", "claude-ai": "Claude", "claude-desktop": "Claude Desktop" }[naam] || naam;
  via = `${mooi} (MCP)`.slice(0, 80);
}
export const mcpVia = () => via;

/**
 * Controleer een plan en maak de wijziging; met `toepassen` gaat ze naar de server.
 * @returns {Promise<{plan, wijziging, verstuurd: number}>}
 */
export async function wijzigModel(api, { project, map, plan, toepassen = false, waarschuwingenVoorgelegd = false }) {
  const k = await kern();
  const p = await zoekProject(api, project);
  if (toepassen && p.recht && p.recht === "lezen") throw new Error(`Je hebt alleen leesrecht op "${p.naam}".`);
  const proj = await leesProject(api, p.id);
  const doel = zoekMap(proj.mappen, map);
  const mapId = doel?.id || null;
  const alle = profielen();
  const bestaand = k.bestaandInMap(proj, mapId, alle.map((x) => x.id));
  // Talen: wat het plan noemt + wat al in de map staat.
  const genoemd = new Set([...(plan?.diagrammen || []).map((d) => d.taal).filter(Boolean), ...bestaand.map((b) => b.profielId)]);
  const talen = alle.filter((x) => genoemd.has(x.id));
  const gecontroleerd = k.controleerPlan(plan, talen, bestaand);
  // Alle talen van het project: een nieuw id moet overal uniek zijn, en een verwijzing of een
  // plaatsing in de boom mag naar elke taal wijzen.
  const alleTalen = Object.keys(proj.profielen || {});
  const stand = { mappen: proj.mappen, plaatsing: proj.plaatsing, links: proj.links, profielen: Object.fromEntries([...new Set([...talen.map((t) => t.id), ...alleTalen])].map((id) => [id, proj.profielen[id] || { elements: {}, diagrams: {} }])) };
  const layoutLijsten = Object.fromEntries(await Promise.all(talen.map(async (t) => [t.id, await layoutsVoor(t.diagramTypeId)])));
  // De code van een taal (handelingen, M3 `acties`; de hook naVerplaatsen): alleen laden voor talen
  // waarvoor het plan een handeling noemt of iets verplaatst.
  const metHandeling = new Set([...(gecontroleerd.handelingen || []), ...(gecontroleerd.posities || []), ...(gecontroleerd.opstelling || [])].map((h) => h.profielId));
  const descriptors = Object.fromEntries(await Promise.all(talen.filter((t) => metHandeling.has(t.id)).map(async (t) => [t.id, await descriptorVoor(t.diagramTypeId)])));
  const wijziging = k.maakWijziging(gecontroleerd, stand, { mapId, samenvattingen: talen, prefix: "mcp", layouts: (pid) => layoutLijsten[pid] || [], descriptor: (pid) => descriptors[pid] || null, aardVan: (pid, type) => alle.find((t) => t.id === pid)?.layoutTypen?.find((t) => t.id === type)?.aard, stam: p.herkomst?.ouderProject || p.id });
  // Eén vorm voor het antwoord (meldingen.mjs): fout = gebeurt niet, waarschuwing = gebeurt maar er
  // raakt iets los, informatie = anders dan gevraagd. De rest van een plan met fouten gaat wel door.
  const meldingen = maakMeldingen([
    { niveau: "fout", code: "weggelaten", lijst: gecontroleerd.problemen },
    { niveau: "fout", code: "niet-gedaan", lijst: [...(gecontroleerd.nietGedaan || []), ...(wijziging.nietUitgevoerd || [])] },
    { niveau: "waarschuwing", code: "let-op", lijst: wijziging.letOp, info: wijziging.letOpInfo },
    { niveau: "informatie", code: "bijgestuurd", lijst: gecontroleerd.opmerkingen },
    { niveau: "informatie", code: "relatie-zonder-diagram", lijst: wijziging.zonderDiagram.length ? [`${wijziging.zonderDiagram.length} relatie(s) staan op geen diagram.`] : [] },
  ]);
  const geweigerd = weigerToepassen(meldingen, { toepassen, waarschuwingenVoorgelegd });
  let verstuurd = 0;
  if (toepassen && !geweigerd) {
    const ops = k.naarOps(wijziging);
    if (ops.length) {
      const basis = Date.now() * 10;
      await api.post(`/api/studio/projecten/${encodeURIComponent(p.id)}/ops`, {
        clientId: CLIENT_ID,
        via,
        ops: ops.map((o) => ({ ...o, lokaalNr: basis + (lokaalNr += 1) })),
      });
      verstuurd = ops.length;
    }
  }
  return { project: p, map: doel ? mapPad(proj, doel.id) : "(hoofdmap)", plan: gecontroleerd, wijziging, bestaand, verstuurd, meldingen, geweigerd };
}

/**
 * De beslistabellen en kruisverbanden van wat er in een map staat, als tekst (17-12, 5a): regels en
 * kolommen met hun id, en per verband de soort, het deel (veld, regel, kolom) en of dat nog klopt.
 */
export async function tabellenEnVerbandenTekst(proj, bestaand, { max = 200 } = {}) {
  const { deelTekst, uiteindeSleutel, volgVerhuisd } = await laad("studio/koppelDeel.js");
  const { tabelTekst } = await laad("diagramprofielen/dmn-drd/beslistabelVullen.js");
  const elVan = (ref) => proj.profielen[ref?.profielId]?.elements?.[ref?.elementId];
  const r = [];
  const inMap = new Set();
  for (const b of bestaand) {
    for (const { id } of b.elementen) {
      inMap.add(`${b.profielId}::${id}`);
      const el = proj.profielen[b.profielId]?.elements?.[id];
      const t = el?.data?.beslistabel;
      if (t && typeof t === "object") r.push(`beslistabel van ${id} "${el.naam || ""}"`, ...tabelTekst({ hitPolicy: "UNIQUE", ...t, inputs: t.inputs || [], outputs: t.outputs || [], rules: t.rules || [] }).split("\n").map((x) => `  ${x}`));
    }
  }
  const raakt = (ref) => inMap.has(`${ref?.profielId}::${ref?.elementId}`);
  // Een verhuisd veld telt waar het nu staat.
  const links = volgVerhuisd(proj.links || [], (pid) => proj.profielen[pid]?.elements).filter((l) => l?.rij && l?.kolom && (raakt(l.rij) || raakt(l.kolom)));
  const eind = (ref) => {
    const el = elVan(ref);
    return `${ref.elementId} "${el?.naam || "?"}"${ref.deel ? ` ${deelTekst(el, ref.deel)} [${uiteindeSleutel(ref).split("#").slice(1).join("#")}]` : ""}`;
  };
  for (const l of links.slice(0, max)) {
    const [van, naar] = l.omgekeerd ? [l.kolom, l.rij] : [l.rij, l.kolom];
    r.push(`verband: ${eind(van)} — ${l.soort} → ${eind(naar)}`);
  }
  if (links.length > max) r.push(`… en nog ${links.length - max} verbanden`);
  return r.join("\n");
}

/**
 * De beslistabel van een DMN-beslissing vullen (17-12, dienstenmodule punt 4a). De regels staan in
 * web/vite/src/diagramprofielen/dmn-drd/beslistabelVullen.js; hier: project lezen, beslissing
 * zoeken (id of naam), en met `toepassen` het element als één projectsync-operatie sturen. Met
 * fouten gaat er niets naar de server.
 * @returns {Promise<{project, profielId: string, beslissing: any, uitkomst: any, verstuurd: number}>}
 */
export async function vulBeslistabelInProject(api, { project, beslissing, tabel, toepassen = false, waarschuwingenVoorgelegd = false }) {
  const { vulBeslistabel } = await laad("diagramprofielen/dmn-drd/beslistabelVullen.js");
  const p = await zoekProject(api, project);
  if (toepassen && p.recht && p.recht === "lezen") throw new Error(`Je hebt alleen leesrecht op "${p.naam}".`);
  const proj = await leesProject(api, p.id);
  const drd = new Set(profielen().filter((x) => x.diagramTypeId === "dmn-drd").map((x) => x.id));
  const kandidaten = [];
  for (const [profielId, m] of Object.entries(proj.profielen)) {
    if (!drd.has(profielId)) continue;
    for (const el of Object.values(m.elements || {})) if (el?.elementType === "decision") kandidaten.push({ profielId, el });
  }
  const b = String(beslissing || "").trim();
  let gevonden = kandidaten.filter((k) => k.el.id === b);
  if (!gevonden.length) gevonden = kandidaten.filter((k) => (k.el.naam || "").trim().toLowerCase() === b.toLowerCase());
  if (!gevonden.length) throw new Error(`Geen beslissing "${b}" in een DMN DRD van "${p.naam}". Beslissingen: ${kandidaten.map((k) => `${k.el.naam || "(naamloos)"} (${k.el.id})`).join(", ") || "geen"}.`);
  if (gevonden.length > 1) throw new Error(`"${b}" past op meer beslissingen; noem de id: ${gevonden.map((k) => k.el.id).join(", ")}.`);
  const { profielId, el } = gevonden[0];
  // Het type van een veld buiten het canonieke model (18-12): zonder type vergelijkt de engine de
  // waarde zoals ze is; met het type erbij controleert de tool de cellen ook.
  const [{ veldenVanElement }, { isBekendType }] = await Promise.all([laad("studio/traceNaarGegeven.js"), laad("transformatie/dmnXmlSchrijver.js")]);
  const typeVan = (g) => {
    const velden = veldenVanElement(proj.profielen[g?.profielId]?.elements?.[g?.elementId]);
    const type = ((g?.uuid && velden.find((v) => v.uuid === g.uuid)) || velden.find((v) => v.naam === g?.veldNaam))?.type || "";
    return isBekendType(type) ? type : "";
  };
  const uitkomst = vulBeslistabel({ elements: proj.profielen[profielId].elements, beslissingId: el.id, typeVan, opdracht: typeof tabel === "string" ? JSON.parse(tabel) : tabel || {} });
  const nieuw = { ...el, data: { ...(el.data || {}), beslistabel: uitkomst.tabel } };
  // Kruisverbanden op een regel of kolom (5a): wat raakt los, en welke regel is veranderd terwijl
  // er iets naar wijst. Ze blijven staan; de modelleur of de agent beslist.
  const { nietKloppendeDelen, deelTekst, DEEL_LABEL } = await laad("studio/koppelDeel.js");
  const verwijzingen = nietKloppendeDelen({ links: proj.links, profielId, element: nieuw }).map(({ link, deel, ander, stand }) => {
    const anderEl = proj.profielen[ander?.profielId]?.elements?.[ander?.elementId];
    const doel = `"${anderEl?.naam || ander?.elementId}"${ander?.deel ? ` (${deelTekst(anderEl, ander.deel)})` : ""}`;
    return `${DEEL_LABEL[deel.soort]} ${deel.id} ("${deel.naam || ""}") — ${link.soort} — ${doel}: ${stand === "los" ? "raakt los, de " + DEEL_LABEL[deel.soort] + " staat niet meer in de tabel" : "de regel heeft een andere inhoud dan bij het koppelen; klopt het verband nog?"}`;
  });
  const meldingen = maakMeldingen([
    { niveau: "fout", code: "fout", lijst: uitkomst.fouten },
    { niveau: "waarschuwing", code: "verband-nakijken", lijst: verwijzingen },
    { niveau: "waarschuwing", code: "let-op", lijst: uitkomst.waarschuwingen },
    { niveau: "informatie", code: "bijgestuurd", lijst: uitkomst.opmerkingen },
  ]);
  const geweigerd = weigerToepassen(meldingen, { toepassen: toepassen && !uitkomst.fouten.length, waarschuwingenVoorgelegd });
  let verstuurd = 0;
  if (toepassen && !uitkomst.fouten.length && !geweigerd) {
    await api.post(`/api/studio/projecten/${encodeURIComponent(p.id)}/ops`, {
      clientId: CLIENT_ID,
      via,
      ops: [{ store: `model:${profielId}`, op: "patchElementen", args: [{ zet: { [el.id]: nieuw }, wis: [], handeling: true }], lokaalNr: Date.now() * 10 + (lokaalNr += 1) }],
    });
    verstuurd = 1;
  }
  return { project: p, profielId, beslissing: el, uitkomst, verwijzingen, verstuurd, meldingen, geweigerd };
}

/** Uitkomst van vulBeslistabelInProject als tekst (en de tabel met alle id's). */
export async function beslistabelTekst({ project, beslissing, uitkomst, verwijzingen = [], verstuurd, meldingen = [], geweigerd = false }, toepassen) {
  const { tabelTekst } = await laad("diagramprofielen/dmn-drd/beslistabelVullen.js");
  const { fouten, waarschuwingen, opmerkingen, regels, weg } = uitkomst;
  const kop = fouten.length
    ? `NIET ${toepassen ? "toegepast" : "goed"}: de beslistabel van "${beslissing.naam}" (${beslissing.id}) in ${project.naam} heeft fouten. Los ze op en roep beslistabel_vullen opnieuw aan; er is niets veranderd.`
    : `${geweigerd ? "NIET toegepast (waarschuwingen niet voorgelegd)" : toepassen ? (verstuurd ? "Toegepast" : "Niets toe te passen") : "Voorstel (nog niet toegepast)"}: beslistabel van "${beslissing.naam}" (${beslissing.id}) in ${project.naam}.`;
  const r = [kop, oordeelRegel(meldingen)];
  if (fouten.length) r.push("", "Fouten:", ...fouten.map((x) => `- ${x}`));
  const telling = ["nieuw", "gewijzigd", "ongewijzigd"].map((s) => [s, regels.filter((x) => x.status === s).length]).filter(([, n]) => n);
  if (telling.length || weg.length) r.push("", `Regels: ${[...telling.map(([s, n]) => `${n} ${s}`), ...(weg.length ? [`${weg.length} weg (${weg.join(", ")})`] : [])].join(", ")}.`);
  r.push("", tabelTekst(uitkomst.tabel));
  if (verwijzingen.length) r.push("", "Verwijzingen om na te kijken (ze blijven staan; leg het verband opnieuw met model_wijzigen, of haal het in de Studio weg):", ...verwijzingen.map((x) => `- ${x}`));
  if (waarschuwingen.length) r.push("", "Let op:", ...waarschuwingen.map((x) => `- ${x}`));
  if (opmerkingen.length) r.push("", "Bijgestuurd:", ...opmerkingen.map((x) => `- ${x}`));
  if ((!toepassen || geweigerd) && !fouten.length) r.push("", vervolgRegel("beslistabel_vullen", meldingen, { geweigerd, extra: "; de id's blijven dezelfde" }));
  return r.join("\n");
}

/** De veldpaden van het canonieke model in het project (ENT.rol.veld), of null als er geen is. */
async function veldpadenVan(proj) {
  const ids = new Set(profielen().filter((x) => x.diagramTypeId === "canoniek-uml").map((x) => x.id));
  const paden = new Set();
  for (const [id, m] of Object.entries(proj.profielen)) {
    if (!ids.has(id) || !Object.keys(m.elements || {}).length) continue;
    const [{ exporteerV3 }, { pickerTypesUitV3 }, { bouwModelTree }] = await Promise.all([laad("diagramprofielen/canoniek-uml/serialisatie.js"), laad("modelpicker/pickerTypesUitV3.js"), laad("modelpicker/modelTree.js")]);
    for (const d of bouwModelTree(pickerTypesUitV3(exporteerV3(m).v3), { includeTechnisch: false })) {
      for (const ent of d.entiteiten) for (const v of [...(ent.velden || []), ...(ent.kinderen || []).flatMap((k) => k.velden || [])]) if (v?.ref?.veldpad) paden.add(v.ref.veldpad);
    }
  }
  return paden.size ? paden : null;
}

/**
 * Een formulier lezen of vullen (17-12, dienstenmodule punt 4b). De regels staan in
 * web/vite/src/diagramprofielen/formulier/formulierVullen.js. Zonder `layout`: de huidige layout.
 */
export async function vulFormulierInProject(api, { project, formulier, layout, toepassen = false, waarschuwingenVoorgelegd = false }) {
  const { vulFormulier, leesFormulier } = await laad("diagramprofielen/formulier/formulierVullen.js");
  const p = await zoekProject(api, project);
  if (toepassen && p.recht === "lezen") throw new Error(`Je hebt alleen leesrecht op "${p.naam}".`);
  const proj = await leesProject(api, p.id);
  const talen = new Set(profielen().filter((x) => x.diagramTypeId === "formulier").map((x) => x.id));
  const kandidaten = Object.entries(proj.profielen).filter(([id]) => talen.has(id)).flatMap(([profielId, m]) => Object.values(m.elements || {}).filter((e) => e?.elementType === "formulier").map((el) => ({ profielId, el })));
  const f = String(formulier || "").trim();
  let gevonden = kandidaten.filter((k) => k.el.id === f);
  if (!gevonden.length) gevonden = kandidaten.filter((k) => k.el.data?.code && k.el.data.code === f);
  if (!gevonden.length) gevonden = kandidaten.filter((k) => (k.el.naam || "").trim().toLowerCase() === f.toLowerCase());
  if (!gevonden.length) throw new Error(`Geen formulier "${f}" in "${p.naam}". Formulieren: ${kandidaten.map((k) => `${k.el.naam || "(naamloos)"} (${k.el.id})`).join(", ") || "geen; maak er eerst een met model_wijzigen (taal " + [...talen].join("/") + ", type formulier)"}.`);
  if (gevonden.length > 1) throw new Error(`"${f}" past op meer formulieren; noem de id: ${gevonden.map((k) => k.el.id).join(", ")}.`);
  const { profielId, el } = gevonden[0];
  const { elements, diagrams } = proj.profielen[profielId];
  if (layout === undefined) return { project: p, formulier: el, layout: leesFormulier(elements, el.id) };
  const uitkomst = vulFormulier({ elements, diagrams, formulierId: el.id, layout: typeof layout === "string" ? JSON.parse(layout) : layout, stam: p.herkomst?.ouderProject || p.id, bekendePaden: await veldpadenVan(proj) });
  // Kruisverbanden die naar iets in dit formulier wijzen en na de wijziging niet meer kloppen.
  const { zoekUiteinde, deelTekst } = await laad("studio/koppelDeel.js");
  const verwijzingen = [];
  for (const l of uitkomst.fouten.length ? [] : proj.links || []) {
    for (const [r, ander] of [[l.rij, l.kolom], [l.kolom, l.rij]]) {
      if (r?.profielId !== profielId) continue;
      // Een veld dat naar een ander onderdeel verhuist, houdt zijn verband (zoekUiteinde).
      if (zoekUiteinde(uitkomst.elements, r).stand === "goed") continue;
      const voor = zoekUiteinde(elements, r);
      if (!voor.element || voor.stand === "los") continue; // was al los
      const anderEl = proj.profielen[ander?.profielId]?.elements?.[ander?.elementId];
      verwijzingen.push(`${r.deel ? deelTekst(voor.element, r.deel) : `${voor.element.elementType} "${voor.element.naam}"`} — ${l.soort} — "${anderEl?.naam || ander?.elementId}" raakt los`);
    }
  }
  const meldingen = maakMeldingen([
    { niveau: "fout", code: "fout", lijst: uitkomst.fouten },
    { niveau: "waarschuwing", code: "verband-raakt-los", lijst: verwijzingen },
    { niveau: "waarschuwing", code: "let-op", lijst: uitkomst.waarschuwingen },
    { niveau: "informatie", code: "bijgestuurd", lijst: uitkomst.opmerkingen },
  ]);
  const geweigerd = weigerToepassen(meldingen, { toepassen: toepassen && !uitkomst.fouten.length, waarschuwingenVoorgelegd });
  let verstuurd = 0;
  if (toepassen && !uitkomst.fouten.length && !geweigerd) {
    const ops = [];
    const store = `model:${profielId}`;
    if (Object.keys(uitkomst.diagrammen).length) ops.push({ store, op: "patchDiagrammen", args: [{ zet: uitkomst.diagrammen, wis: [], handeling: true }] });
    if (Object.keys(uitkomst.zet).length || uitkomst.wis.length) ops.push({ store, op: "patchElementen", args: [{ zet: uitkomst.zet, wis: uitkomst.wis, handeling: true }] });
    const geplaatst = uitkomst.wis.map((id) => `el::${profielId}::${id}`).filter((k) => k in proj.plaatsing);
    if (geplaatst.length) ops.push({ store: "structuur", op: "plaatsPerMap", args: [{ null: geplaatst }] });
    if (ops.length) {
      await api.post(`/api/studio/projecten/${encodeURIComponent(p.id)}/ops`, { clientId: CLIENT_ID, via, ops: ops.map((o) => ({ ...o, lokaalNr: Date.now() * 10 + (lokaalNr += 1) })) });
      verstuurd = ops.length;
    }
  }
  return { project: p, formulier: el, uitkomst, verwijzingen, verstuurd, meldingen, geweigerd };
}

/** Uitkomst van vulFormulierInProject als tekst. */
export async function formulierVullenTekst({ project, formulier, layout, uitkomst, verwijzingen = [], verstuurd, meldingen = [], geweigerd = false }, toepassen) {
  const naam = `"${formulier.naam}" (${formulier.id}) in ${project.naam}`;
  if (!uitkomst) return `Formulier ${naam}, huidige layout. Wijzig hem en stuur hem in zijn geheel terug; laat de id's staan van wat blijft.\n${JSON.stringify(layout, null, 1)}`;
  const { fouten, waarschuwingen, opmerkingen, onderdelen, weg } = uitkomst;
  if (fouten.length) return [`NIET ${toepassen ? "toegepast" : "goed"}: de layout van ${naam} heeft fouten. Los ze op en roep formulier_vullen opnieuw aan; er is niets veranderd.`, oordeelRegel(meldingen), "", "Fouten:", ...fouten.map((x) => `- ${x}`)].join("\n");
  const { formulierTekst } = await laad("diagramprofielen/formulier/formulierVullen.js");
  const tel = (lijst) => ["nieuw", "gewijzigd", "ongewijzigd"].map((s) => [s, lijst.filter((x) => x.status === s).length]).filter(([, n]) => n).map(([s, n]) => `${n} ${s}`).join(", ");
  const velden = onderdelen.filter((x) => x.type === "veld"), overig = onderdelen.filter((x) => x.type !== "veld");
  const r = [`${geweigerd ? "NIET toegepast (waarschuwingen niet voorgelegd)" : toepassen ? (verstuurd ? "Toegepast" : "Niets toe te passen: het formulier is al zo") : "Voorstel (nog niet toegepast)"}: formulier ${naam}.`,
    oordeelRegel(meldingen),
    `Velden: ${tel(velden) || "geen"}. Overige onderdelen: ${tel(overig)}.`];
  if (weg.length) r.push(`Weg: ${weg.map((x) => `${x.type} "${x.naam}" [${x.id}]`).join(", ")}.`);
  r.push("", formulierTekst(onderdelen));
  if (verwijzingen.length) r.push("", "Verbanden om na te kijken (ze blijven staan):", ...verwijzingen.map((x) => `- ${x}`));
  if (waarschuwingen.length) r.push("", "Let op:", ...waarschuwingen.map((x) => `- ${x}`));
  if (opmerkingen.length) r.push("", "Bijgestuurd:", ...opmerkingen.map((x) => `- ${x}`));
  if (!toepassen || geweigerd) r.push("", vervolgRegel("formulier_vullen", meldingen, { geweigerd, extra: "; de id's blijven dezelfde" }));
  return r.join("\n");
}

/** Een gecontroleerd plan + wijziging als leesbare tekst. */
export function wijzigingTekst({ project, map, plan, wijziging, bestaand, verstuurd, meldingen = [], geweigerd = false }, toepassen) {
  // Naamloze elementen (begin, eind) heten naar hun type.
  const naamVanBestaand = new Map(bestaand.flatMap((b) => b.elementen.map((e) => [e.id, e.naam || `(${e.type})`])));
  const naamVanNieuw = new Map(plan.elementen.map((e) => [e.sleutel, e.naam || `(${e.type})`]));
  const naam = (r) => (r?.nieuw ? naamVanNieuw.get(r.nieuw) : naamVanBestaand.get(r?.id)) || "?";
  const r = [`${geweigerd ? "NIET toegepast (waarschuwingen niet voorgelegd)" : toepassen ? (verstuurd ? "Toegepast" : "Niets toe te passen") : "Voorstel (nog niet toegepast)"} in ${project.naam} / ${map}: ${wijziging.samenvatting}.`, oordeelRegel(meldingen)];
  const nieuweIds = new Map(wijziging.mappen.map((m) => [m.id, m.naam]));
  for (const m of wijziging.mappen) r.push(`+ map ${m.naam}${m.ouderId && nieuweIds.has(m.ouderId) ? ` (in ${nieuweIds.get(m.ouderId)})` : ""}`);
  for (const b of plan.boom || []) {
    if (b.soort === "hernoem") r.push(`~ map ${b.map} heet nu ${b.naam}`);
    else if (b.soort === "verschuif") r.push(`~ map ${b.map} staat nu in ${b.naar === "/" ? "de hoofdmap" : b.naar}`);
    else if (b.soort === "zet") r.push(`~ ${naam({ id: b.id }) === "?" ? b.id : naam({ id: b.id })} staat nu in ${b.in === "/" ? "de hoofdmap" : b.in}`);
  }
  for (const d of plan.diagrammen) {
    r.push(`${d.bestaandId ? "~ diagram" : "+ diagram"} ${d.naam} [${d.profielId}]${d.map ? ` in ${d.map}` : ""}`);
    for (const e of plan.elementen.filter((x) => x.diagram === d.sleutel)) r.push(`    + ${e.type}${e.naam ? ` "${e.naam}"` : ""}${e.in ? " (in container)" : ""}`);
  }
  for (const c of plan.connectoren) r.push(`+ ${c.type}: ${naam(c.bron)} → ${naam(c.doel)}`);
  for (const h of plan.hernoemd) r.push(`~ hernoemd: ${h.oud} → ${h.naam}`);
  for (const h of plan.diagramHernoemd || []) r.push(`~ diagram hernoemd: ${h.oud} → ${h.naam}`);
  for (const v of plan.verwijzingen || []) r.push(`~ ${v.naam || naam(v.element)} verwijst naar diagram ${v.naar.naam || v.naar.sleutel || v.naar.id}`);
  for (const l of plan.leden || []) r.push(`~ ${naam({ id: l.id })} in ${naam(l.in)}`);
  // Velden: wat er echt gebeurt — erbij, gewijzigd (verplicht/type/naam), of al zo (08-11).
  for (const v of wijziging.veldenEffect || []) {
    const soort = v.soort === "waarde" ? "waarden" : "velden";
    const typeVan = (n) => (plan.veldenBij || []).find((x) => x.id === v.id)?.velden.find((x) => x.naam === n)?.type;
    if (v.toegevoegd.length) r.push(`~ ${v.naam || v.id}: ${soort} erbij — ${v.toegevoegd.map((n) => (typeVan(n) ? `${n}: ${typeVan(n)}` : n)).join(", ")}`);
    if (v.gewijzigd.length) r.push(`~ ${v.naam || v.id}: ${soort} gewijzigd — ${v.gewijzigd.map((g) => `${g.naam} (${g.wat.join(", ")})`).join(", ")}`);
    if (v.verwijderd?.length) r.push(`- ${v.naam || v.id}: ${soort} weg — ${v.verwijderd.join(", ")}`);
    if (v.ongewijzigd.length) r.push(`  ${v.naam || v.id}: ${v.ongewijzigd.length} ${soort} al zo, niets veranderd`);
  }
  for (const z of plan.eigenschapZet || []) if (Object.keys(z.data).length) r.push(`~ ${z.naam || z.id}: ${Object.entries(z.data).map(([k, v]) => `${k} = ${String(v).slice(0, 80)}`).join(", ")}`);
  for (const v of wijziging.verwijsEffect || []) r.push(`~ ${v.naam}: ${v.key} wijst naar ${v.naar}`);
  for (const v of plan.verwijderen || []) r.push(`- weg: ${v.soort === "relatie" ? `${v.type} ${v.id}` : `${v.naam || v.id} (${v.id})`}`);
  for (const o of plan.opstelling || []) r.push(`~ opstelling ${o.actie}${o.elementen.length ? `: ${o.elementen.map(naam).join(", ")}` : " (alles)"}`);
  for (const p of plan.posities || []) r.push(`~ verplaatst: ${naam(p.element)} ${p.naast ? `${p.kant} van ${naam(p.naast)} (afstand ${p.afstand})` : `naar ${p.x}, ${p.y}`}`);
  // Handelingen van de taal: de code is op een proefstand gedraaid; het effect staat erbij.
  for (const [i, h] of (plan.handelingen || []).entries()) {
    const e = (wijziging.handelingEffect || []).find((x) => x.index === i);
    const effect = !e ? "niet uitgevoerd, zie NIET GEDAAN" : e.nietsVeranderd ? "verandert niets" : [e.elementen && `${e.elementen} element(en) gewijzigd`, e.diagrammen && "het diagram gewijzigd", e.weg && `${e.weg} weggehaald`].filter(Boolean).join(", ");
    r.push(`~ handeling ${h.label}${h.elementen.length ? `: ${h.elementen.map(naam).join(", ")}` : " (heel diagram)"} — ${effect}`);
  }
  for (const l of plan.lijnen || []) {
    const wat = [l.vorm && `vorm ${l.vorm === "bezier" ? "krom" : l.vorm}`, l.boom && `boomstijl, ouder ${l.boom}`, l.bron && `bron ${l.bron}`, l.doel && `doel ${l.doel}`].filter(Boolean).join(", ");
    r.push(`~ lijnen: ${l.relatie ? `relatie ${l.relatie}` : `kinderen van ${naam(l.ouder)}`} — ${wat}`);
  }
  for (const [i, v] of plan.verbanden.entries()) {
    if (wijziging.verbandOvergeslagen?.includes(i)) continue; // staat onder NIET GEDAAN
    r.push(`+ verband: ${naam(v.van)}${v.vanDeel ? ` (${v.vanDeel})` : ""} ${v.soort} ${naam(v.naar)}${v.naarDeel ? ` (${v.naarDeel})` : ""}`);
  }
  if (plan.opmerkingen.length) r.push("", "Bijgestuurd:", ...plan.opmerkingen.map((x) => `- ${x}`));
  if (plan.problemen.length) r.push("", "Weggelaten:", ...plan.problemen.map((x) => `- ${x}`));
  if (wijziging.letOp?.length) r.push("", "Let op:", ...wijziging.letOp.map((x) => `- ${x}`));
  // Expliciet wat niet gebeurt, zodat de aanroepende AI het niet als gedaan meldt.
  const niet = [...(plan.nietGedaan || []), ...(wijziging.nietUitgevoerd || [])];
  if (niet.length) r.push("", "NIET GEDAAN (meld dit aan de gebruiker):", ...niet.map((x) => `- ${x}`));
  if (wijziging.zonderDiagram.length) r.push("", `${wijziging.zonderDiagram.length} relatie(s) staan op geen diagram.`);
  if (!toepassen || geweigerd) r.push("", vervolgRegel("model_wijzigen", meldingen, { geweigerd, extra: " (open Studio's zien het live)" }));
  return r.join("\n");
}
