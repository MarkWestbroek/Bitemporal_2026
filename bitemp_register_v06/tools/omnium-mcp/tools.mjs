// tools.mjs — de tools van de Omnium-MCP-server (AI-1, 14-10-2026). Zuiver: elke tool krijgt
// een `api` (zie api.mjs) en geeft MCP-inhoud terug; testbaar met een nep-api (tools.test.mjs).
//
// Alles loopt via de gewone Omnium-API met een persoonlijk token, dus met de rechten van die
// gebruiker: een melder ziet de eigen meldingen, een beheerder alle; projecten volgen
// "alles dicht tenzij".
//
// AI-1 stap 2 (14-10): modellen lezen en wijzigen (modeltalen, project_bekijken, model_wijzigen)
// met dezelfde regelset en toepasser als de ✨ assistent in de Studio — zie model.mjs.
import { codeStand, codeStandTekst } from "./codestand.mjs";
import { gestructureerd, VOORGELEGD_SCHEMA } from "./meldingen.mjs";
import { profielen, zoekProject, leesProject, zoekMap, mapPad, boomTekst, wijzigModel, wijzigingTekst, vulBeslistabelInProject, beslistabelTekst, vulFormulierInProject, formulierVullenTekst, tabellenEnVerbandenTekst, zoekElementen, vergelijkOverzicht, vergelijkTekst } from "./model.mjs";

/** Wat de drie vul-tools over hun antwoord zeggen (19-12): één vorm, zie meldingen.mjs. */
const ANTWOORD_UITLEG =
  "Het antwoord begint met een oordeel: in orde, met waarschuwingen of met fouten. Fout = gevraagd maar het gebeurt niet; waarschuwing (Let op, verbanden om na te kijken) = het gebeurt, maar er raakt iets los of klopt iets niet; informatie (Bijgestuurd) = iets anders dan letterlijk gevraagd. Dezelfde meldingen staan gestructureerd in structuredContent: {oordeel, toegepast, toepasbaar, meldingen: [{niveau, code, tekst, element?}]}. Heeft het voorstel waarschuwingen, leg die dan aan de gebruiker voor en geef bij toepassen: true ook waarschuwingenVoorgelegd: true; zonder weigert de tool en verandert er niets. ";
const tekst = (t) => ({ content: [{ type: "text", text: t }] });
/** Antwoord op een voorstel of een toepassing: de tekst, plus oordeel en meldingen gestructureerd (meldingen.mjs). */
const metOordeel = (t, uit, { isFout = false, toepasbaar = true } = {}) => ({ content: [{ type: "text", text: t }], structuredContent: gestructureerd(uit.meldingen || [], { toegepast: uit.verstuurd > 0, toepasbaar }), ...(isFout || uit.geweigerd ? { isError: true } : {}) });
const tekstVan = (x) => String(x ?? "").trim();
const fout = (t) => ({ content: [{ type: "text", text: t }], isError: true });

const STATUS = { nieuw: "nieuw", klaar: "klaar om op te pakken", in_behandeling: "in behandeling", opgelost: "opgelost", afgewezen: "afgewezen", dubbel: "dubbel" };
const AFGEROND = new Set(["opgelost", "afgewezen", "dubbel"]);
const datum = (iso) => (iso ? String(iso).slice(0, 16).replace("T", " ") : "");

function meldingKort(m, metMelder) {
  return `#${m.id} [${m.soort}, ${STATUS[m.status] || m.status}${m.prioriteit ? `, ${m.prioriteit}` : ""}] ${m.titel}` +
    `${metMelder && m.melder ? ` — ${m.melder}` : ""} (${datum(m.gemeld_op)})` +
    `${m.reacties?.length ? ` · ${m.reacties.length} reactie(s)` : ""}${m.bijlagen?.length ? ` · ${m.bijlagen.length} bijlage(n)` : ""}`;
}

function meldingLang(m) {
  const r = [`# Melding #${m.id}: ${m.titel}`, `soort: ${m.soort} · status: ${STATUS[m.status] || m.status}` +
    `${m.prioriteit ? ` · prioriteit: ${m.prioriteit}` : ""}${m.melder ? ` · melder: ${m.melder}` : ""}` +
    `${m.behandelaar ? ` · behandelaar: ${m.behandelaar}` : ""} · gemeld: ${datum(m.gemeld_op)}`];
  if (m.beschrijving) r.push("", m.beschrijving);
  if (m.toelichting) r.push("", `Toelichting: ${m.toelichting}`);
  if (m.context && Object.keys(m.context).length) {
    r.push("", "Context:");
    for (const [k, v] of Object.entries(m.context)) r.push(`- ${k}: ${v}`);
  }
  if (m.reacties?.length) {
    r.push("", "Gesprek:");
    for (const x of m.reacties) r.push(`- ${x.auteur} (${datum(x.wanneer)}): ${x.tekst}`);
  }
  if (m.bijlagen?.length) r.push("", `Bijlagen: ${m.bijlagen.map((b) => b.omschrijving || b.bestand).join(", ")} (afbeeldingen staan hieronder)`);
  return r.join("\n");
}

/** De tools: naam, beschrijving, invoerschema, en de uitvoering. */
export const TOOLS = [
  {
    name: "omnium_wie_ben_ik",
    description: "Met welke Omnium-gebruiker en rol deze MCP-server werkt, tegen welke instantie, en welke code hij draait (met een waarschuwing als de repo verder is: dan herstarten).",
    inputSchema: { type: "object", properties: {} },
    async run(api) {
      const me = await api.get("/api/auth/me");
      return tekst(`Ingelogd als ${me.gebruikersnaam} (rol ${me.rol}) op ${api.basis}.
${codeStandTekst()}`);
    },
  },
  {
    name: "meldingen_lijst",
    description: "De meldingen (bugs, wensen, vragen, complimenten) uit Omnium. Een melder ziet de eigen meldingen, een beheerder alle. Standaard alleen de openstaande.",
    inputSchema: {
      type: "object",
      properties: { filter: { type: "string", enum: ["open", "alle"], description: "open (standaard) of alle" } },
    },
    async run(api, { filter = "open" } = {}) {
      const d = await api.get("/api/meldingen");
      const lijst = (d.meldingen || []).filter((m) => filter === "alle" || !AFGEROND.has(m.status));
      if (!lijst.length) return tekst(filter === "alle" ? "Geen meldingen." : "Geen openstaande meldingen.");
      return tekst(`${lijst.length} melding(en)${d.beheerder ? " (beheerder: alle meldingen)" : ""}:\n` + lijst.map((m) => meldingKort(m, d.beheerder)).join("\n"));
    },
  },
  {
    name: "melding_bekijken",
    description: "Eén melding met beschrijving, context (versie, browser, plek, pad in de projectboom), gesprek en de bijlagen als afbeelding.",
    inputSchema: { type: "object", properties: { id: { type: "integer", description: "nummer van de melding" } }, required: ["id"] },
    async run(api, { id }) {
      const m = await api.get(`/api/meldingen/${Number(id)}`);
      const inhoud = [{ type: "text", text: meldingLang(m) }];
      for (const b of m.bijlagen || []) {
        try {
          const { data, mimeType } = await api.bestand(`/api/meldingen/bestanden/${encodeURIComponent(b.bestand)}`);
          if (mimeType.startsWith("image/")) inhoud.push({ type: "image", data, mimeType });
          else inhoud.push({ type: "text", text: `(bijlage ${b.bestand}: ${mimeType}, niet als afbeelding)` });
        } catch (e) {
          inhoud.push({ type: "text", text: `(bijlage ${b.bestand} niet op te halen: ${e.message})` });
        }
      }
      return { content: inhoud };
    },
  },
  {
    name: "melding_reageren",
    description: "Een reactie in het gesprek bij een melding plaatsen (als de ingelogde gebruiker).",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" }, tekst: { type: "string", description: "de reactie" } },
      required: ["id", "tekst"],
    },
    async run(api, { id, tekst: t }) {
      if (!String(t || "").trim()) return fout("Geef een reactie.");
      await api.post(`/api/meldingen/${Number(id)}/reacties`, { tekst: String(t).trim() });
      return tekst(`Reactie geplaatst bij melding #${id}.`);
    },
  },
  {
    name: "melding_behandelen",
    description: "Status, toelichting, prioriteit of behandelaar van een melding zetten (alleen een beheerder).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer" },
        status: { type: "string", enum: ["nieuw", "klaar", "in_behandeling", "opgelost", "afgewezen", "dubbel"], description: "klaar = klaar om op te pakken (vraagt api 0.39.0 of nieuwer)" },
        toelichting: { type: "string", description: "uitleg voor de melder, bv. 'opgelost in 0.20.2'" },
        prioriteit: { type: "string", enum: ["laag", "normaal", "hoog"] },
        behandelaar: { type: "string", description: "gebruikersnaam" },
      },
      required: ["id"],
    },
    async run(api, { id, ...w }) {
      const body = Object.fromEntries(Object.entries(w).filter(([, v]) => v !== undefined && v !== ""));
      if (!Object.keys(body).length) return fout("Geef minstens status, prioriteit of behandelaar.");
      await api.put(`/api/meldingen/${Number(id)}/behandeling`, body);
      return tekst(`Melding #${id} bijgewerkt: ${Object.entries(body).map(([k, v]) => `${k}=${v}`).join(", ")}.`);
    },
  },
  {
    name: "projecten_lijst",
    description: "De Studio-projecten op de server waar de gebruiker bij mag, met het recht (lezen, schrijven, beheren).",
    inputSchema: { type: "object", properties: {} },
    async run(api) {
      const lijst = await api.get("/api/studio/projecten");
      if (!lijst?.length) return tekst("Geen projecten (of geen toegang).");
      return tekst(lijst.map((p) => `${p.naam} — id ${p.id} · ${p.recht || "?"} · eigenaar ${p.eigenaar || "—"} · v${p.versie} · bijgewerkt ${datum(p.bijgewerkt)}`).join("\n"));
    },
  },
  {
    name: "modeltalen",
    description:
      "De modelleertalen (M2-profielen) van Omnium: zonder `taal` een lijst; met `taal` (id) de element- en relatietypen, " +
      "de verbindingsregels (bron → doel), eigenschappen en modelleeraanwijzingen. Lees dit vóór je een plan maakt voor model_wijzigen.",
    inputSchema: { type: "object", properties: { taal: { type: "string", description: "profiel-id, bv. usecase05 of activity05" } } },
    async run(_api, { taal } = {}) {
      const lijst = profielen();
      if (!taal) return tekst(lijst.map((p) => `${p.id} — ${p.naam} (${p.elementen.length} elementtypen, ${p.connectoren.length} relatietypen)`).join("\n"));
      const p = lijst.find((x) => x.id === taal || x.naam.toLowerCase() === String(taal).toLowerCase());
      if (!p) return fout(`Onbekende taal ${taal}; zie modeltalen zonder argument.`);
      const { eigenschappenTekst } = await import("../../web/vite/src/studio/assistent/eigenschapWaarde.js");
      const r = [`# ${p.naam} (${p.id})`, "Elementtypen:"];
      for (const e of p.elementen) r.push(`- ${e.id}: ${e.label}${e.omschrijving ? ` — ${e.omschrijving}` : ""}${e.container ? ` (container; leden via \`in\`: ${(e.leden || []).join(", ")})` : ""}${e.uitwerking ? " (kan een uitwerking dragen: diagrammen eronder via map)" : ""}${e.eigenschappen ? ` [eigenschappen: ${eigenschappenTekst(e)}]` : ""}`);
      r.push("Relaties (bron → doel):");
      for (const c of p.connectoren) r.push(`- ${c.id}: ${c.label} — ${(p.paren?.[c.id] || c.regels.map((x) => [x.bron.join("|"), x.doel.join("|")])).map(([b, d]) => `${b} → ${d}`).join("; ")}${c.eigenschappen ? ` [eigenschappen: ${eigenschappenTekst(c)}]` : ""}`);
      // Handelingen van de taal (M3 `acties`): in model_wijzigen als `handelingen`.
      if (p.handelingen?.length) {
        r.push("Handelingen (in model_wijzigen: handelingen):");
        for (const h of p.handelingen) r.push(`- ${h.id}: ${h.label} — ${[h.diagram ? "op het hele diagram" : null, h.typen?.length ? `op elementen van type ${h.typen.join(", ")}` : null].filter(Boolean).join("; of ")}${h.omschrijving ? ` (${h.omschrijving})` : ""}`);
      }
      if (p.aanwijzingen?.length) r.push("Aanwijzingen:", ...p.aanwijzingen.map((a) => `- ${a}`));
      return tekst(r.join("\n"));
    },
  },
  {
    name: "project_bekijken",
    description:
      "Een Studio-project: zonder `map` de boom (mappen met hun diagrammen per taal); met `map` (pad zoals Test/Uitwerking, of \"/\" " +
      "voor de hoofdmap) wat erin staat: diagrammen, elementen en relaties mét hun ids (voor verwijzingen in model_wijzigen), beslistabellen met de ids van regels en kolommen, en de verbanden tussen talen.",
    inputSchema: {
      type: "object",
      properties: { project: { type: "string", description: "naam of id (zie projecten_lijst)" }, map: { type: "string" } },
      required: ["project"],
    },
    async run(api, { project, map }) {
      const p = await zoekProject(api, project);
      const proj = await leesProject(api, p.id);
      if (map === undefined) return tekst(`# ${p.naam} (${p.recht || "?"})\n${boomTekst(proj)}`);
      const { bestaandInMap, bestaandTekst } = await import("../../web/vite/src/studio/assistent/assistentKern.js");
      const doel = zoekMap(proj.mappen, map);
      const bestaand = bestaandInMap(proj, doel?.id || null, profielen().map((x) => x.id));
      const inhoud = [bestaandTekst(bestaand, { max: 500 }), await tabellenEnVerbandenTekst(proj, bestaand)].filter(Boolean).join("\n");
      const sub = Object.values(proj.mappen).filter((m) => (m.ouderId || null) === (doel?.id || null)).map((m) => m.naam);
      return tekst(`# ${p.naam} / ${doel ? mapPad(proj, doel.id) : "(hoofdmap)"}${sub.length ? `\nsubmappen: ${sub.join(", ")}` : ""}\n${inhoud || "(leeg)"}`);
    },
  },
  {
    name: "elementen_zoeken",
    description:
      "Elementen in een project zoeken op naam of op een eigenschap, over alle mappen en talen heen. Met `veld` (bv. bwbVerwijzing, " +
      "url of iri van een wetsartikel) moet de waarde precies gelijk zijn: zo vind je een bestaand element en maak je het niet dubbel. " +
      "Geeft per treffer id, taal, type en waar het staat (voor verwijzingen in model_wijzigen).",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "naam of id (zie projecten_lijst)" },
        tekst: { type: "string", description: "zoekterm; met veld: de exacte waarde" },
        veld: { type: "string", description: "optioneel: alleen deze eigenschap, exacte waarde (bv. bwbVerwijzing)" },
        taal: { type: "string", description: "optioneel: alleen deze taal (profiel-id, zie modeltalen)" },
      },
      required: ["project", "tekst"],
    },
    async run(api, { project, tekst: q, veld, taal }) {
      const p = await zoekProject(api, project);
      const proj = await leesProject(api, p.id);
      const lijst = zoekElementen(proj, { tekst: q, veld, taal });
      if (!lijst.length) return tekst(`Geen elementen gevonden voor "${q}"${veld ? ` in ${veld}` : ""}.`);
      const max = 100;
      const regels = lijst.slice(0, max).map((e) => `- ${e.naam} [${e.profielId}, ${e.type}, ${e.id}]${e.waar ? ` in ${e.waar}` : ""} — ${e.treffer}`);
      return tekst(`${lijst.length} element(en) in ${p.naam}${lijst.length > max ? ` (eerste ${max})` : ""}:\n${regels.join("\n")}`);
    },
  },
  {
    name: "project_afsplitsen",
    description:
      "Een branch maken van een map in een project (een voorstel naast MAIN): een eigen project met dezelfde ids, beperkt tot die map. " +
      "Bestaat er al een open branch voor die map, dan krijg je die terug in plaats van een tweede. Schrijf daarna met model_wijzigen in de " +
      "branch (project = het id van de branch) en bekijk het verschil met project_vergelijken. Samenvoegen naar MAIN doet een modelleur in de Studio.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "MAIN: naam of id (zie projecten_lijst)" },
        map: { type: "string", description: "de map (pad zoals Diensten/Bijstand, of id) waarvoor de branch is" },
        naam: { type: "string", description: "optioneel: naam van de branch (standaard \"<project> — <map>\")" },
      },
      required: ["project", "map"],
    },
    async run(api, { project, map, naam }) {
      const p = await zoekProject(api, project);
      if (p.herkomst?.ouderProject) return tekst(`"${p.naam}" is zelf een branch; splits af van MAIN.`);
      const proj = await leesProject(api, p.id);
      const doel = zoekMap(proj.mappen, map);
      if (!doel) return tekst("Kies een map (niet de hoofdmap): een branch hoort bij één map, bv. de map van een dienst.");
      const pad = mapPad(proj, doel.id);
      const { bestaandeBranch, standaardBranchNaam } = await import("../../web/vite/src/studio/takken/branchMaken.js");
      const lijst = (await api.get("/api/studio/projecten")) || [];
      const al = bestaandeBranch(lijst, p.id, doel.id);
      const klaar = (id, n, nieuw) => tekst(
        `${nieuw ? "Branch gemaakt" : "Er was al een branch voor deze map"}: ${n} (id ${id}), van ${p.naam}, map ${pad}.\n` +
        `Schrijf met model_wijzigen in project ${id}; project_vergelijken ${id} toont het verschil met MAIN.`,
      );
      if (al) return klaar(al.id, al.naam, false);
      try {
        const meta = await api.post(`/api/studio/projecten/${encodeURIComponent(p.id)}/afsplitsen`, { naam: tekstVan(naam) || standaardBranchNaam(p.naam, doel.naam), mapId: doel.id });
        return klaar(meta.id, meta.naam, true);
      } catch (e) {
        if (e?.status === 409 && e.data?.reden === "branch_bestaat" && e.data.projectId) {
          const b = lijst.find((x) => x.id === e.data.projectId);
          return klaar(e.data.projectId, b?.naam || e.data.projectId, false);
        }
        throw e;
      }
    },
  },
  {
    name: "project_vergelijken",
    description:
      "Het verschil van een branch met MAIN: wat in de afgesplitste map nieuw, gewijzigd, weg of in conflict is, wat buiten de map " +
      "veranderde, en wat alleen op MAIN veranderde. Met vorm \"json\" een gestructureerde uitkomst ({telling, inMap, buitenMap, opMain}).",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "de branch: naam of id" },
        vorm: { type: "string", enum: ["tekst", "json"], description: "tekst (standaard) of json" },
      },
      required: ["project"],
    },
    async run(api, { project, vorm = "tekst" }) {
      const p = await zoekProject(api, project);
      if (!p.herkomst?.ouderProject) return tekst(`"${p.naam}" is geen branch (geen herkomst); er is niets om mee te vergelijken.`);
      const d = await api.get(`/api/studio/projecten/${encodeURIComponent(p.id)}/vergelijk`);
      const o = vergelijkOverzicht(d);
      if (vorm === "json") return tekst(JSON.stringify({ branch: p.id, ouder: p.herkomst.ouderProject, ...o }, null, 2));
      return tekst(`# ${p.naam} tegen MAIN\n${vergelijkTekst(o)}`);
    },
  },
  {
    name: "model_wijzigen",
    description:
      "Maak of wijzig modellen in een map van een Studio-project met een plan (JSON), gecontroleerd tegen de modeltalen. " +
      "Standaard alleen een voorstel; met toepassen: true gaat het als projectsync-operaties naar de server en zien open Studio's het live. " +
      ANTWOORD_UITLEG +
      "Plan: {uitleg, diagrammen: [{sleutel, taal, naam, map?} | {sleutel, bestaand: <diagram-id>, naam?}] (naam bij bestaand = diagram hernoemen), " +
      "elementen: [{sleutel, type, naam, diagram: <sleutel>, in?: <container>, eigenschappen?, velden?} | {bestaand: <element-id>, naam?, diagram?, velden?: [{naam, type?, verplicht?, nieuweNaam?, verwijderen?}], verwijstNaar?: <diagram-id of sleutel>}] (eigenschappen: zie modeltalen per type; staat er iets tussen haakjes achter, dan mag alleen dat: een van de waarden, true/false, of een verwijzing zoals <element-id>.<veldnaam>; een waarde die niet klopt wordt niet gezet en gemeld; `beschrijving` kan altijd; velden = attributen of enumeratiewaarden; een veld met een bestaande naam wordt gewijzigd: geef dan alleen wat verandert — verplicht true/false, type, nieuweNaam; met verwijderen: true gaat het veld weg, en het voorstel noemt onder Let op de verbanden die daardoor losraken: leg die aan de gebruiker voor vóór toepassen; verwijstNaar = doorklik naar een diagram, ook in een andere taal), " +
      "connectoren: [{type, bron, doel, naam?, eigenschappen?}] (bron/doel = sleutel van een nieuw element of id van een bestaand; komt een id in meer talen voor, schrijf dan overal <taal>::<id>), " +
      "verbanden: [{van, naar, soort: komt voort uit|heeft te maken met|genereert|realiseert, vanDeel?, naarDeel?}] (tussen talen; met vanDeel/naarDeel komt het verband uit op een veld, of op een regel of kolom van een beslistabel: de id of naam, bv. een rule_… uit beslistabel_vullen, of uitvoer:tarief als een naam dubbel is), " +
      "opstelling: [{diagram, actie: naast-elkaar|boven-elkaar|verdeel-horizontaal|verdeel-verticaal|links|rechts|boven|onder|automatisch, of een layout van de taal (modeltalen; bv. canoniek: gelaagd, gelaagd-lr, hierarchisch), elementen?}], " +
      "posities: [{diagram, element, x, y} | {diagram, element, naast: <element>, kant: rechts|links|onder|boven, afstand?}] (verplaatsen; x/y = linkerbovenhoek, zoals project_bekijken met map ze toont na @), " +
      "lijnen: [{diagram, relatie: <relatie-id> | ouder: <element>, vorm?: krom|hoekig|afgerond|recht|boom, boom?: boven|onder|links|rechts, bron?: boven|onder|links|rechts|auto, doel?: …}] (lijnvorm, boomstijl met de ouder aan die kant — bij overerving is het doel de ouder, dat gaat vanzelf goed — en vaste uiteinden; `ouder` = al zijn kinderen; alleen op een bestaand diagram), " +
      "handelingen: [{diagram, actie: <handeling-id van de taal, zie modeltalen>, elementen?: [<element>]}] (een handeling van de taal uitvoeren, bv. draden opnieuw leggen in een schakeling of een onderdeel een kwartslag draaien; zonder elementen = op het hele diagram; het voorstel zegt wat ze verandert), " +
      "boom: [{maak: <pad>, in?} | {hernoem: <map>, naam} | {verschuif: <map>, naar: <map>|\"/\"} | {zet: <id van een bestaand element of diagram>, in: <map>|\"/\"}] (de projectboom, in volgorde; een map noem je met haar pad vanaf de doelmap, met \"/\" ervoor vanaf de hoofdmap, of met haar id; zie project_bekijken zonder map), " +
      "nietGedaan: [<zin>] (wat je van de opdracht niet kunt; komt apart in het antwoord). " +
      "verwijderen: [<id van een bestaand element of relatie>] (weg uit het model en van alle diagrammen)}. " +
      "Kan NIET: diagrammen of mappen weghalen, kleuren of lettertypen, knikpunten of een eigen route van een lijn, maten van elementen kiezen. Meld dat aan de gebruiker in plaats van het te proberen; een onderdeel dat niet kan staat onder 'Weggelaten' of 'NIET GEDAAN' in het antwoord. " +
      "`map` op een diagram = (nieuwe) submap van de doelmap, of de naam/het id van een element dat een uitwerking kan dragen (bv. een use case; zie modeltalen): dan hangt het diagram daaronder. Kijk eerst met modeltalen en project_bekijken.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string" },
        map: { type: "string", description: "pad van de doelmap, \"/\" of leeg = hoofdmap" },
        plan: { type: "object", description: "het plan, zie de beschrijving" },
        toepassen: { type: "boolean", description: "false (standaard): alleen voorstel; true: doorvoeren" },
        waarschuwingenVoorgelegd: VOORGELEGD_SCHEMA,
      },
      required: ["project", "plan"],
    },
    async run(api, { project, map, plan, toepassen = false, waarschuwingenVoorgelegd = false }) {
      const uit = await wijzigModel(api, { project, map, plan: typeof plan === "string" ? JSON.parse(plan) : plan, toepassen, waarschuwingenVoorgelegd });
      // AI-3 (08-11): draait deze server oude code, zeg dat erbij (07-11 gaf dat lege sequence-diagrammen).
      const stand = codeStand();
      return metOordeel(`${stand.verouderd ? `${codeStandTekst(stand)}

` : ""}${wijzigingTekst(uit, toepassen)}`, uit);
    },
  },
  {
    name: "beslistabel_vullen",
    description:
      "Vul de beslistabel van een DMN-beslissing (taal DMN DRD), gecontroleerd. Standaard een voorstel; met toepassen: true gaat de tabel als één wijziging naar de server (open Studio's zien het live). Met fouten verandert er niets. " +
      ANTWOORD_UITLEG +
      "De invoerkolommen volgen uit het diagram: elke pijl (information requirement) van een invoergegeven of beslissing naar deze beslissing is één kolom; maak die eerst met model_wijzigen. Uitvoerkolommen maak je hier. " +
      "tabel: {hitPolicy?: UNIQUE|FIRST|PRIORITY|ANY|COLLECT|RULE ORDER|OUTPUT ORDER, uitvoer?: [{naam, type?: string|number|boolean|date, waarden?: [vaste waarden]}], " +
      "regels: [{id?, invoer: {<kolomnaam of id>: <cel>}, uitvoer: {<kolomnaam of id>: <cel>}}], erbij?: boolean}. " +
      "Een invoercel: \"tekst\", getal, true/false/null, < > <= >= met een waarde, komma = of, not(...). Leeg of - = elke waarde past. null = alleen een lege waarde past (ook als je een JSON-null geeft); gebruik dat om 'niet ingevuld' te vangen, niet not(...) met alle andere waarden. Kale tekst wordt tekst tussen aanhalingstekens. Een uitvoercel: een waarde of een CEL-expressie over de invoerkolommen; rekenen kan met - * / en haakjes (+ plakt tekst), en met leeftijd(geboortedatum, peildatum) en dagenTussen(van, tot). Een expressie die de export niet kan omzetten (een functie die niet bestaat, leeftijd zonder peildatum) is een fout. " +
      "Zonder erbij vervangt de opdracht alle regels; met erbij: true komen ze erbij en werkt een regel met de id van een bestaande regel alleen de genoemde cellen bij. " +
      "Het antwoord geeft de hele tabel met de id's van kolommen (in_…, out_…) en regels (rule_…); die volgen uit de inhoud: voorstel en toepassen geven dezelfde id's, en dezelfde regel opnieuw houdt zijn id. Wijst een verband naar een regel of kolom die verdwijnt of verandert, dan staat dat in het antwoord. Koppel een regel aan bv. een wetsartikel met model_wijzigen (verbanden, vanDeel). Vind de beslissing met project_bekijken of elementen_zoeken.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string" },
        beslissing: { type: "string", description: "id of naam van de beslissing (elementtype decision)" },
        tabel: { type: "object", description: "de opdracht, zie de beschrijving" },
        toepassen: { type: "boolean", description: "false (standaard): alleen voorstel; true: doorvoeren" },
        waarschuwingenVoorgelegd: VOORGELEGD_SCHEMA,
      },
      required: ["project", "beslissing", "tabel"],
    },
    async run(api, { project, beslissing, tabel, toepassen = false, waarschuwingenVoorgelegd = false }) {
      const uit = await vulBeslistabelInProject(api, { project, beslissing, tabel, toepassen, waarschuwingenVoorgelegd });
      const t = await beslistabelTekst(uit, toepassen);
      const fouten = uit.uitkomst.fouten.length > 0;
      return metOordeel(t, uit, { isFout: fouten, toepasbaar: !fouten });
    },
  },
  {
    name: "formulier_vullen",
    description:
      "Lees of vul een formulier (taal formulierdiagram: een inwonerformulier of een taakformulier voor een behandelaar), gecontroleerd. Zonder layout: de huidige layout als JSON, met een id per onderdeel. Met layout: een voorstel; met toepassen: true gaat het als één wijziging naar de server. Met fouten verandert er niets. " +
      ANTWOORD_UITLEG +
      "Het formulier zelf maak je eerst met model_wijzigen (type formulier op een diagram). De layout beschrijft het hele formulier: wat er niet in staat gaat weg. Wijzig dus de gelezen layout en laat de id's staan van wat blijft (een veld met id mag een andere key, label of plek krijgen). " +
      "layout: {soort?: \"taak\", code?, doeltype?, elementen: [onderdeel]}. Onderdelen: " +
      "{type: \"veld\", key?, label, veld?: \"ENT.rol.veld\" (pad in het canonieke model) of bron: \"dossier\"|\"proces\" met bronPad, verplicht?, beschrijving?, readonly?, verborgen?, leesUit?, afleiding?, vorm?, vormConfig?, breedte?}; " +
      "{type: \"stap\"|\"groep\", label, elementen} (stappen alleen direct onder het formulier); {type: \"rij\", richting?, elementen}; {type: \"lijst\", bron: \"ENT.GE\", label?, min?, max?, elementen}; " +
      "{type: \"conditioneel\", conditie: {veld: <adres>, op, waarde?}, dan: [onderdeel]}; {type: \"tekst\", soort?: \"instructie\"|\"waarschuwing\", tekst: markdown met {{adres}}}; {type: \"knop\", label, actie?: \"indienen\"|\"opslaan\"|eigen}; {type: \"invoegen\", formulier: <code>}. " +
      "Een adres is een veldpad, dossier:/pad of proces:naam. Elk veld krijgt een vaste id (uuid) naast de wijzigbare key; gebruik die in model_wijzigen (verbanden, vanDeel/naarDeel, met als element het onderdeel waar het veld in staat).",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string" },
        formulier: { type: "string", description: "id, code of naam van het formulier" },
        layout: { type: "object", description: "het hele formulier, zie de beschrijving; weglaten = lezen" },
        toepassen: { type: "boolean", description: "false (standaard): alleen voorstel; true: doorvoeren" },
        waarschuwingenVoorgelegd: VOORGELEGD_SCHEMA,
      },
      required: ["project", "formulier"],
    },
    async run(api, { project, formulier, layout, toepassen = false, waarschuwingenVoorgelegd = false }) {
      const uit = await vulFormulierInProject(api, { project, formulier, layout, toepassen, waarschuwingenVoorgelegd });
      const t = await formulierVullenTekst(uit, toepassen);
      if (!uit.uitkomst) return tekst(t); // alleen lezen: geen voorstel, dus geen oordeel
      const fouten = uit.uitkomst.fouten.length > 0;
      return metOordeel(t, uit, { isFout: fouten, toepasbaar: !fouten });
    },
  },
];

/** Voer een tool uit; fouten van de API worden een nette foutmelding voor het model. */
export async function voerUit(api, naam, args) {
  const tool = TOOLS.find((t) => t.name === naam);
  if (!tool) return fout(`Onbekende tool ${naam}.`);
  try {
    return await tool.run(api, args || {});
  } catch (e) {
    return fout(`${naam} mislukt: ${e.message}`);
  }
}
