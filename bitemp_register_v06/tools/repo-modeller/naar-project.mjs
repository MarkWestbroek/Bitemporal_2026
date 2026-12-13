// naar-project.mjs — zet de modellen uit een run van de repo modeller als NIEUWE MAP in een BESTAAND
// project op een Omnium-server (plan "C++ als UML", stap 6). Wat er al in het project staat, wordt niet
// geraakt: het script voegt alleen toe, langs de operaties van de projectsync (zoals de Studio).
//
//   node tools/repo-modeller/naar-project.mjs <werkbestand.json> <basis> <token-env> <project> <nieuwe map>
//        [--talen puurUml05,componentDeployment05]   welke talen uit het werkbestand (standaard die twee)
//        [--uit <map in het werkbestand>]             alleen de diagrammen onder deze map (standaard "3 Structuur")
//        [--proef]                                     laat zien wat er zou gebeuren, schrijf niets
//        [--bijwerken]                                 de map bestaat al: werk bij in plaats van toe te voegen
//
// --bijwerken (13-12): voor een map die dit script eerder schreef. Een bestaand element krijgt de gegevens
// uit de nieuwe run erbij (beschrijving, eigenschappen); naam, vakken en stempels blijven. Een bestaand
// diagram houdt zijn blokken en hun plaats; het krijgt alleen lijnstijlen die het op de server nog niet heeft
// (wat iemand met de hand legde, gaat voor) en blokken voor elementen die er nog niet op staan. Nieuwe
// elementen, diagrammen en kruisverbanden komen erbij. Niets wordt verwijderd; wat de run niet meer kent,
// wordt alleen geteld.
//
// --opstelling <oud werkbestand> (bij --bijwerken, 13-12): neem ook de plaats en maat van de blokken uit de
// nieuwe run over, maar alleen op een diagram waarvan de blokken op de server nog precies zo staan als in
// het oude werkbestand (de run die eerder geschreven werd). Wat iemand verschoof, blijft staan.
// Routes die nog zo liggen als in die oude run, volgen de nieuwe opstelling; een verlegde lijn blijft.
//
// <token-env>: de NAAM van de omgevingsvariabele met een API-token (omt_…), nooit het token zelf.
// <project>: id of naam. Bestaat <nieuwe map> al op het hoogste niveau, dan doet het script niets.
// Alle id's krijgen een voorvoegsel (`rm_<map>_`), zodat ze niet botsen met wat er al staat; een
// kruisverband neemt het script alleen mee als beide kanten erin zitten.
import fs from "node:fs";
import { maakApi } from "../omnium-mcp/api.mjs";
import { leesProject } from "../omnium-mcp/model.mjs";
import { slug } from "./lib/feiten.mjs";

/**
 * Het stuk van een werkbestand dat in de nieuwe map komt, met nieuwe id's. Puur: geen server.
 * @returns {{mappen: {id, naam, ouderId}[], plaatsing: Record<string, string>, profielen: Record<string, {elements, diagrams}>, links: any[]}}
 */
export function deelVoorMap(werk, { mapNaam, talen = ["puurUml05", "componentDeployment05"], uit = "3 Structuur" }) {
  const M = werk.structuur?.mappen || {};
  const pad = (id) => (M[id] ? `${M[id].ouderId ? `${pad(M[id].ouderId)}/` : ""}${M[id].naam}` : "");
  const voor = `rm_${slug(mapNaam).replace(/-/g, "_")}_`;
  const nieuw = (id) => `${voor}${id}`.slice(0, 160);
  const wortelId = `map_${voor.slice(0, -1)}`;
  const mappen = [{ id: wortelId, naam: mapNaam, ouderId: null }];
  const mapVan = new Map(); // oude map-id → nieuwe map-id (submappen onder `uit`)
  const plaatsing = {}, profielen = {}, links = [];
  const onderUit = (mapId) => { const p = pad(mapId); return p === uit || p.startsWith(`${uit}/`); };
  const nieuweMap = (mapId) => {
    if (mapVan.has(mapId)) return mapVan.get(mapId);
    const p = pad(mapId);
    if (p === uit) { mapVan.set(mapId, wortelId); return wortelId; }
    const ouder = nieuweMap(M[mapId].ouderId);
    const id = nieuw(mapId);
    mappen.push({ id, naam: M[mapId].naam, ouderId: ouder });
    mapVan.set(mapId, id);
    return id;
  };
  for (const pid of talen) {
    const m = werk.profielen?.[pid];
    if (!m) continue;
    const diagrammen = Object.values(m.diagrams).filter((d) => onderUit(werk.structuur.plaatsing[`${pid}::${d.id}`]));
    if (!diagrammen.length) continue;
    // elementen: wat op de diagrammen staat, hun randelementen, en relaties tussen twee meegenomen elementen
    const mee = new Set(diagrammen.flatMap((d) => d.nodes.map((n) => n.elementId)));
    for (const e of Object.values(m.elements)) if (e.data?.randVan && mee.has(e.data.randVan)) mee.add(e.id);
    for (const e of Object.values(m.elements)) if (e.source && mee.has(e.source) && mee.has(e.target)) mee.add(e.id);
    const elements = {}, diagrams = {};
    for (const id of mee) {
      const e = m.elements[id];
      if (!e) continue;
      const data = { ...(e.data || {}) };
      if (typeof data.randVan === "string") data.randVan = nieuw(data.randVan);
      elements[nieuw(id)] = { ...e, id: nieuw(id), ...(e.source ? { source: nieuw(e.source), target: nieuw(e.target) } : {}), data };
    }
    for (const d of diagrammen) {
      diagrams[nieuw(d.id)] = {
        ...d, id: nieuw(d.id),
        nodes: d.nodes.filter((n) => mee.has(n.elementId)).map((n) => ({ ...n, ...(n.id ? { id: nieuw(n.id) } : {}), elementId: nieuw(n.elementId) })),
        edges: (d.edges || []).filter((k) => !k.elementId || mee.has(k.elementId)).map((k) => ({ ...k, ...(k.id ? { id: nieuw(k.id) } : {}), ...(k.elementId ? { elementId: nieuw(k.elementId) } : {}) })),
        lijnen: Object.fromEntries(Object.entries(d.lijnen || {}).filter(([id]) => mee.has(id)).map(([id, l]) => [nieuw(id), l])),
      };
      plaatsing[`${pid}::${nieuw(d.id)}`] = nieuweMap(werk.structuur.plaatsing[`${pid}::${d.id}`]);
    }
    profielen[pid] = { elements, diagrams };
  }
  const heeft = (pid, id) => !!profielen[pid]?.elements[nieuw(id)];
  for (const k of werk.kruisverbanden || []) {
    if (!heeft(k.rij.profielId, k.rij.elementId) || !heeft(k.kolom.profielId, k.kolom.elementId)) continue;
    const rij = { ...k.rij, elementId: nieuw(k.rij.elementId) }, kolom = { ...k.kolom, elementId: nieuw(k.kolom.elementId) };
    links.push({ ...k, id: `${rij.profielId}::${rij.elementId}##${kolom.profielId}::${kolom.elementId}`, rij, kolom });
  }
  return { mappen, plaatsing, profielen, links };
}

/**
 * De operaties om een eerder geschreven map bij te werken (zie --bijwerken). Puur: krijgt het deel uit de
 * nieuwe run en de stand van de server.
 * @returns {{ops: any[], telling: Record<string, number>}}
 */
export function bijwerkOperaties(deel, server, mapNaam, oud = null) {
  const ops = [], telling = { gegevens: 0, nieuweElementen: 0, lijnen: 0, nieuweBlokken: 0, nieuweDiagrammen: 0, nieuweVerbanden: 0, alleenOpServer: 0, opstelling: 0, metDeHand: 0 };
  const mappen = server.mappen || {};
  const oudDeel = oud;
  const wortel = Object.values(mappen).find((m) => !m.ouderId && m.naam === mapNaam);
  if (!wortel) throw new Error(`Map "${mapNaam}" staat niet in het project; gebruik het script zonder --bijwerken.`);
  // submappen uit de run → bestaande op naam, anders nieuw
  const opId = new Map([[deel.mappen[0].id, wortel.id]]);
  for (const m of deel.mappen.slice(1)) {
    const ouder = opId.get(m.ouderId);
    const al = Object.values(mappen).find((x) => x.ouderId === ouder && x.naam === m.naam);
    if (al) opId.set(m.id, al.id);
    else { opId.set(m.id, m.id); ops.push({ store: "structuur", op: "nieuweMap", args: [m.naam, ouder, m.id] }); }
  }
  const voorvoegsel = deel.mappen[1]?.id?.split("map_")[0] || "";
  const plaatsing = {};
  for (const [pid, m] of Object.entries(deel.profielen)) {
    const sm = server.profielen?.[pid] || { elements: {}, diagrams: {} };
    const zetEl = {}, zetDia = {};
    // Een relatie die al op de server staat met een ander id (bv. eerst tussen twee platen, nu op één):
    // niet nog een keer. Gelijk = zelfde soort, bron, doel en ruit.
    const relSleutel = (e) => `${e.elementType}|${e.source}|${e.target}|${e.data?.aggregatie || ""}`;
    const opServer = new Map(Object.entries(sm.elements).filter(([, e]) => e.source).map(([id, e]) => [relSleutel(e), id]));
    const serverId = new Map(); // id in de run → id van dezelfde relatie op de server (voor haar lijndata)
    for (const [id, e] of Object.entries(m.elements)) {
      const oud = sm.elements[id];
      if (!oud && e.source && opServer.has(relSleutel(e))) { serverId.set(id, opServer.get(relSleutel(e))); telling.alAanwezig = (telling.alAanwezig || 0) + 1; continue; }
      if (!oud) { zetEl[id] = e; telling.nieuweElementen++; continue; }
      const data = { ...(oud.data || {}), ...(e.data || {}) };
      if (JSON.stringify(data) !== JSON.stringify(oud.data || {})) { zetEl[id] = { ...oud, data }; telling.gegevens++; }
    }
    const nieuwRel = new Set(Object.values(m.elements).filter((e) => e.source).map(relSleutel));
    for (const [id, e] of Object.entries(sm.elements)) if (id.startsWith(voorvoegsel) && voorvoegsel && !m.elements[id] && !(e.source && nieuwRel.has(relSleutel(e)))) telling.alleenOpServer++;
    for (const [id, d] of Object.entries(m.diagrams)) {
      const oud = sm.diagrams[id];
      if (!oud) { zetDia[id] = d; telling.nieuweDiagrammen++; plaatsing[`${pid}::${id}`] = opId.get(deel.plaatsing[`${pid}::${id}`]) || wortel.id; continue; }
      const lijnen = { ...(oud.lijnen || {}) };
      let n = 0;
      // Lijndata van een relatie die op de server een ander id heeft, komt onder dat id.
      const sid = (lid) => serverId.get(lid) ?? lid;
      for (const [lid, l] of Object.entries(d.lijnen || {})) if (!lijnen[sid(lid)] && (sm.elements[sid(lid)] || zetEl[lid])) { lijnen[sid(lid)] = l; n++; }
      const op = new Set((oud.nodes || []).map((x) => x.elementId));
      const erbij = (d.nodes || []).filter((x) => !op.has(x.elementId));
      // Nieuwe opstelling alleen als de server nog de oude run toont (niemand heeft geschoven).
      const vorige = oudDeel?.profielen?.[pid]?.diagrams?.[id];
      if (vorige) {
        const was = new Map((vorige.nodes || []).map((x) => [x.elementId, x]));
        const zelfde = (x) => { const v = was.get(x.elementId); return !v || (v.position?.x === x.position?.x && v.position?.y === x.position?.y && v.size?.width === x.size?.width && v.size?.height === x.size?.height); };
        if ((oud.nodes || []).every(zelfde)) {
          const nieuwOp = new Set((d.nodes || []).map((x) => x.elementId));
          const nodes = [...(d.nodes || []), ...(oud.nodes || []).filter((x) => !nieuwOp.has(x.elementId))];
          const kaal = (l) => JSON.stringify(l.map((x) => [x.elementId, x.position, x.size]).sort());
          // Een lijn die nog precies zo staat als na de vorige run, volgt de nieuwe opstelling (een route
          // om de blokken heen hoort bij hun plaats); een lijn die iemand verlegd heeft, blijft staan.
          for (const [lid, l] of Object.entries(d.lijnen || {})) {
            const v = vorige.lijnen?.[lid];
            if (v && lijnen[sid(lid)] && JSON.stringify(lijnen[sid(lid)]) === JSON.stringify(v) && JSON.stringify(l) !== JSON.stringify(v)) { lijnen[sid(lid)] = l; n++; }
          }
          const verschoven = kaal(nodes) !== kaal(oud.nodes || []);
          if (n || verschoven) { zetDia[id] = { ...oud, lijnen, nodes }; if (verschoven) telling.opstelling++; telling.lijnen += n; telling.nieuweBlokken += erbij.length; }
          continue;
        }
        telling.metDeHand++;
      }
      if (n || erbij.length) { zetDia[id] = { ...oud, lijnen, nodes: [...(oud.nodes || []), ...erbij] }; telling.lijnen += n; telling.nieuweBlokken += erbij.length; }
    }
    const ids = Object.keys(zetEl);
    for (let i = 0; i < ids.length; i += 400) ops.push({ store: `model:${pid}`, op: "patchElementen", args: [{ zet: Object.fromEntries(ids.slice(i, i + 400).map((x) => [x, zetEl[x]])), wis: [] }] });
    const dids = Object.keys(zetDia);
    for (let i = 0; i < dids.length; i += 20) ops.push({ store: `model:${pid}`, op: "patchDiagrammen", args: [{ zet: Object.fromEntries(dids.slice(i, i + 20).map((x) => [x, zetDia[x]])), wis: [] }] });
  }
  if (Object.keys(plaatsing).length) ops.push({ store: "structuur", op: "patchStructuur", args: [{ zetPlaatsing: plaatsing }] });
  const bestaand = new Set((server.links || []).map((l) => l.id));
  const nieuw = deel.links.filter((l) => !bestaand.has(l.id));
  telling.nieuweVerbanden = nieuw.length;
  if (nieuw.length) ops.push({ store: "kruis", op: "patchLinks", args: [{ zet: nieuw, wis: [] }] });
  return { ops, telling };
}

/** De operaties voor de projectsync, in brokken (een verzoek mag niet te groot worden). */
export function operaties(deel, { brok = 400 } = {}) {
  const ops = [];
  for (const m of deel.mappen) ops.push({ store: "structuur", op: "nieuweMap", args: [m.naam, m.ouderId, m.id] });
  for (const [pid, m] of Object.entries(deel.profielen)) {
    const ids = Object.keys(m.elements);
    for (let i = 0; i < ids.length; i += brok) ops.push({ store: `model:${pid}`, op: "patchElementen", args: [{ zet: Object.fromEntries(ids.slice(i, i + brok).map((id) => [id, m.elements[id]])), wis: [] }] });
    const dids = Object.keys(m.diagrams);
    for (let i = 0; i < dids.length; i += 20) ops.push({ store: `model:${pid}`, op: "patchDiagrammen", args: [{ zet: Object.fromEntries(dids.slice(i, i + 20).map((id) => [id, m.diagrams[id]])), wis: [] }] });
  }
  if (Object.keys(deel.plaatsing).length) ops.push({ store: "structuur", op: "patchStructuur", args: [{ zetPlaatsing: deel.plaatsing }] });
  if (deel.links.length) ops.push({ store: "kruis", op: "patchLinks", args: [{ zet: deel.links, wis: [] }] });
  return ops;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  const args = process.argv.slice(2);
  const optie = (naam) => { const i = args.indexOf(naam); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const talen = (optie("--talen") || "puurUml05,componentDeployment05").split(",").map((x) => x.trim()).filter(Boolean);
  const uit = optie("--uit") || "3 Structuur";
  const oudBestand = optie("--opstelling");
  const proef = args.includes("--proef"), bijwerken = args.includes("--bijwerken");
  const [bestand, basis, tokenEnv, project, mapNaam] = args.filter((a) => a !== "--proef" && a !== "--bijwerken");
  const token = process.env[tokenEnv || ""] || "";
  if (!bestand || !basis || !tokenEnv || !project || !mapNaam) {
    console.error("gebruik: node naar-project.mjs <werkbestand.json> <basis> <token-env> <project> <nieuwe map> [--talen …] [--uit …] [--proef]");
    process.exit(2);
  }
  const werk = JSON.parse(fs.readFileSync(bestand, "utf8"));
  const deel = deelVoorMap(werk, { mapNaam, talen, uit });
  const ops = operaties(deel);
  const tel = Object.entries(deel.profielen).map(([pid, m]) => `${pid}: ${Object.keys(m.diagrams).length} diagrammen, ${Object.keys(m.elements).length} elementen`).join("; ");
  console.log(`map "${mapNaam}" met ${deel.mappen.length - 1} submappen; ${tel}; ${deel.links.length} kruisverbanden; ${ops.length} operaties (${Math.round(JSON.stringify(ops).length / 1024)} kB)`);
  if (!token) { console.error(`De omgevingsvariabele ${tokenEnv} is leeg.`); process.exit(2); }
  const api = maakApi({ basis, token });
  const lijst = (await api.get("/api/studio/projecten")) || [];
  const p = lijst.find((x) => x.id === project) || lijst.find((x) => x.naam === project);
  if (!p) { console.error(`Project "${project}" niet gevonden op ${basis}.`); process.exit(1); }
  if (!["schrijven", "beheren", "eigenaar"].includes(p.recht)) console.log(`let op: recht op "${p.naam}" is ${p.recht || "onbekend"}.`);
  const server = await leesProject(api, p.id);
  if (bijwerken) {
    const oudDeel = oudBestand ? deelVoorMap(JSON.parse(fs.readFileSync(oudBestand, "utf8")), { mapNaam, talen, uit }) : null;
    const { ops: bOps, telling: t } = bijwerkOperaties(deel, server, mapNaam, oudDeel);
    console.log(`bijwerken: ${t.gegevens} elementen met nieuwe gegevens, ${t.nieuweElementen} nieuwe elementen, ${t.lijnen} lijnstijlen, ${t.nieuweBlokken} nieuwe blokken, ${t.nieuweDiagrammen} nieuwe diagrammen, ${t.nieuweVerbanden} nieuwe kruisverbanden; ${t.alAanwezig || 0} relaties stonden er al (ander id); ${t.alleenOpServer} elementen alleen op de server (blijven staan)${oudBestand ? `; nieuwe opstelling op ${t.opstelling} diagrammen, ${t.metDeHand} met de hand veranderd (blijven staan)` : ""}. ${bOps.length} operaties (${Math.round(JSON.stringify(bOps).length / 1024)} kB).`);
    if (proef) { console.log(`proef: niets naar "${p.naam}" geschreven.`); process.exit(0); }
    for (const o of bOps) await api.post(`/api/studio/projecten/${p.id}/ops`, { clientId: "repo-modeller", ops: [o] });
    console.log(`bijgewerkt: map "${mapNaam}" in "${p.naam}".`);
    process.exit(0);
  }
  const al = Object.values(server.mappen || {}).find((m) => !m.ouderId && m.naam === mapNaam);
  if (al) { console.error(`Map "${mapNaam}" bestaat al in "${p.naam}"; niets gedaan.`); process.exit(1); }
  const botst = Object.entries(deel.profielen).flatMap(([pid, m]) => Object.keys(m.elements).filter((id) => server.profielen[pid]?.elements[id]));
  if (botst.length) { console.error(`${botst.length} id's bestaan al in "${p.naam}" (bv. ${botst[0]}); niets gedaan.`); process.exit(1); }
  if (proef) { console.log(`proef: niets naar "${p.naam}" geschreven.`); process.exit(0); }
  // Eén operatie per verzoek-brok; de server neemt tot ongeveer 20 MB per verzoek.
  let stuk = [], grootte = 0;
  const stuur = async () => { if (stuk.length) { await api.post(`/api/studio/projecten/${p.id}/ops`, { clientId: "repo-modeller", ops: stuk }); stuk = []; grootte = 0; } };
  for (const o of ops) {
    const g = JSON.stringify(o).length;
    if (grootte + g > 4 * 1024 * 1024) await stuur();
    stuk.push(o); grootte += g;
  }
  await stuur();
  console.log(`toegevoegd aan "${p.naam}": map "${mapNaam}".`);
}
