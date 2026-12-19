/**
 * AssistentHost — de AI-assistent in context (AI-2). Rechtsklik in de projectboom:
 *  - op een **map** (of een element: dan de map waar het in staat): "Vraag de assistent…" →
 *    een gesprek over die map. De assistent kent wat er al is (diagrammen, elementen,
 *    relaties) en kan in één opdracht **meerdere talen** gebruiken (een use case met een
 *    activiteitendiagram eronder), **submappen** maken en op **bestaande elementen**
 *    aansluiten (relatie leggen, op een diagram zetten, hernoemen) — stap 1b, 14-10;
 *  - "Velden toevoegen met de assistent…" op een element met een veldencompartiment
 *    (bv. "aap: string, noot: int").
 *
 * Eerst een voorstel (gecontroleerd tegen de profielen, met wat is bijgestuurd of weggelaten
 * en waarom), dan pas **Toepassen**: per profiel één undo-stap, en via de projectsync zien
 * anderen het live. Het gesprek blijft daarna open: je kijkt, en stuurt bij ("de associatie
 * moet naar Leen boek"). Logica: assistentKern.js (regelset) en wijziging.js (toepasser),
 * dezelfde als de MCP (tools/omnium-mcp).
 *
 * menuBus: "assistent:open" {soort: "model", mapId, mapNaam, focus?: {profielId, elementId}, heelProject?}
 *   (heelProject: het hele project als context; nieuwe dingen komen in de hoofdmap, 17-12)
 *        | {soort: "velden", profielId, elementId}
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { menuBus } from "../menuBus";
import { getProfieltypen, getProfieltype } from "../profieltypeRegistry";
import { metProfielkeuze } from "../beheerZichtRegels.js";
import { apiBase } from "../studioUtils";
import { useAiInstellingen } from "../../shared/ai/useAiInstellingen";
import { actiefProfiel } from "../../shared/ai/aiProfielen";
import { vraagAi } from "../../shared/ai/vraagAi";
import { AiInstellingen } from "../../components/editor/AiAssistVeld.jsx";
import {
  profielSamenvatting, vraagVoorOpdracht, controleerPlan, bestaandInMap, genoemdeTalen,
  leesAntwoord, vraagVoorVelden, veldenToepassing, veldCompartimenten,
} from "./assistentKern.js";
import { maakWijziging } from "./wijziging.js";
import { alsHandeling, alsAfleiding } from "../sync/operaties.js";
import { uuidStam } from "../uuidAanvulling.js";
import "../../meldingen/meldingen.css";

const LAATSTE_TALEN = "studio05-assistent-talen";
const leesTalen = () => {
  try {
    const v = JSON.parse(localStorage.getItem(LAATSTE_TALEN) || "null");
    if (Array.isArray(v)) return v;
  } catch { /* */ }
  try { const oud = localStorage.getItem("studio05-assistent-taal"); return oud ? [oud] : []; } catch { return []; }
};
const bewaarTalen = (ids) => { try { localStorage.setItem(LAATSTE_TALEN, JSON.stringify(ids)); } catch { /* */ } };

/** Profielen waarin de assistent kan modelleren (eigen motor, met relaties). */
const modelTalen = () => metProfielkeuze(getProfieltypen()).filter((p) => !p.vasteDocumenten && (p.descriptor?.elementTypes || []).some((t) => t.isConnector));

/**
 * Maten van de knopen zoals het canvas ze tekent (voorkomen-id → {w, h}), zodat uitlijnen
 * hetzelfde uitkomt als met de werkbalk. offsetWidth/-Height staan los van de zoom.
 */
function meetKnopen() {
  const uit = {};
  try {
    for (const el of document.querySelectorAll(".react-flow__node[data-id]")) {
      if (el.offsetWidth && el.offsetHeight) uit[el.dataset.id] = { w: el.offsetWidth, h: el.offsetHeight };
    }
  } catch { /* geen DOM */ }
  return uit;
}

/** Stand van het project uit de stores, voor de gegeven profielen. */
async function leesStand(profielIds) {
  const { useModellerenStore } = await import("../activities/modellerenActivity.jsx");
  const ms = useModellerenStore.getState();
  const profielen = {};
  for (const id of profielIds) {
    const st = getProfieltype(id)?.useStore?.getState?.();
    if (st) profielen[id] = { elements: st.elements || {}, diagrams: st.diagrams || {} };
  }
  // De kruisverbanden: het voorstel waarschuwt als een verband losraakt (een veld weghalen, 19-12).
  const { useKruisStore } = await import("../activities/koppelingenActivity.jsx");
  return { mappen: ms.mappen, plaatsing: ms.plaatsing, profielen, links: useKruisStore.getState().links || [] };
}

function Voorstel({ voorstel, talen }) {
  if (voorstel.soort === "velden") {
    return (
      <div className="ast-voorstel" data-testid="assistent-voorstel">
        {voorstel.uitleg && <p>{voorstel.uitleg}</p>}
        <strong>Velden in “{voorstel.compartiment}”:</strong>
        <ul>{voorstel.nieuw.map((v) => <li key={v.naam}>{v.naam}{v.data.typeLabel ? ` : ${v.data.typeLabel}` : ""}{v.data.verplicht ? " (verplicht)" : ""}</li>)}</ul>
        {!voorstel.nieuw.length && <p className="mld-hulp">Geen nieuwe velden.</p>}
      </div>
    );
  }
  const { plan, wijziging, bestaand } = voorstel;
  const taal = new Map(talen.map((s) => [s.id, s]));
  const typeLabel = (profielId, id) => taal.get(profielId)?.elementen.find((t) => t.id === id)?.label || taal.get(profielId)?.connectoren.find((t) => t.id === id)?.label || id;
  // Naamloze elementen (begin, eind) heten naar hun type.
  const naamVanBestaand = new Map(bestaand.flatMap((p) => p.elementen.map((e) => [e.id, e.naam || `(${typeLabel(p.profielId, e.type)})`])));
  const naamVanNieuw = new Map(plan.elementen.map((e) => [e.sleutel, e.naam || `(${typeLabel(e.profielId, e.type)})`]));
  const naam = (r) => (r?.nieuw ? naamVanNieuw.get(r.nieuw) : naamVanBestaand.get(r?.id)) || "?";
  const mapNaam = new Map(wijziging.mappen.map((m) => [m.id, m.naam]));
  return (
    <div className="ast-voorstel" data-testid="assistent-voorstel">
      {plan.uitleg && <p>{plan.uitleg}</p>}
      {wijziging.mappen.length > 0 && <p><strong>Nieuwe map:</strong> {wijziging.mappen.map((m) => m.naam).join(", ")}</p>}
      {plan.diagrammen.map((d) => {
        const op = plan.elementen.filter((e) => e.diagram === d.sleutel);
        const perType = new Map();
        for (const e of op) { const t = typeLabel(e.profielId, e.type); perType.set(t, [...(perType.get(t) || []), e.naam || "—"]); }
        const doelMap = d.map ? ` — in map ${d.map}` : "";
        return (
          <div key={d.sleutel} className="ast-diagram">
            <p><strong>{d.bestaandId ? "Op diagram" : "Nieuw diagram"}:</strong> {d.naam} <span className="mld-hulp">({taal.get(d.profielId)?.naam || d.profielId}{doelMap})</span></p>
            {[...perType].map(([t, namen]) => <p key={t} className="ast-inspring">{t}: {namen.join(", ")}</p>)}
          </div>
        );
      })}
      {plan.connectoren.length > 0 && (
        <>
          <strong>Relaties:</strong>
          <ul>{plan.connectoren.map((c, i) => <li key={i}>{naam(c.bron)} —{typeLabel(c.profielId, c.type)}→ {naam(c.doel)}{c.data?.guard ? ` [${c.data.guard}]` : ""}</li>)}</ul>
        </>
      )}
      {plan.posities?.length > 0 && (
        <p><strong>Verplaatsen:</strong> {plan.posities.map((p) => (p.naast ? `${naam(p.element)} ${p.kant} van ${naam(p.naast)}` : `${naam(p.element)} naar ${p.x}, ${p.y}`)).join("; ")}</p>
      )}
      {plan.opstelling?.length > 0 && <p><strong>Opstelling:</strong> {plan.opstelling.map((o) => `${o.actie}${o.elementen.length ? `: ${o.elementen.map(naam).join(", ")}` : " (alles)"}`).join("; ")}</p>}
      {plan.handelingen?.length > 0 && (
        // Handelingen van de taal (10-12): de code is al op een proefstand gedraaid; het effect staat erbij.
        <p data-testid="assistent-handelingen"><strong>Handelingen:</strong> {plan.handelingen.map((h, i) => {
          const effect = (wijziging.handelingEffect || []).find((x) => x.index === i);
          const wat = !effect ? " (niet uitgevoerd)" : effect.nietsVeranderd ? " (verandert niets)" : ` (${[effect.elementen && `${effect.elementen} element${effect.elementen === 1 ? "" : "en"}`, effect.diagrammen && "het diagram", effect.weg && `${effect.weg} weg`].filter(Boolean).join(", ")} gewijzigd)`;
          return `${h.label}${h.elementen.length ? `: ${h.elementen.map(naam).join(", ")}` : " (heel diagram)"}${wat}`;
        }).join("; ")}</p>
      )}
      {plan.boom?.length > 0 && (
        <p data-testid="assistent-boom"><strong>Boom:</strong> {plan.boom.map((b) =>
          b.soort === "maak" ? `map ${b.pad} maken${b.in ? ` in ${b.in}` : ""}`
          : b.soort === "hernoem" ? `map ${b.map} → ${b.naam}`
          : b.soort === "verschuif" ? `map ${b.map} naar ${b.naar === "/" ? "de hoofdmap" : b.naar}`
          : `${naam({ id: b.id })} naar ${b.in === "/" ? "de hoofdmap" : b.in}`).join("; ")}</p>
      )}
      {plan.leden?.length > 0 && <p><strong>In een container:</strong> {plan.leden.map((l) => `${naam({ id: l.id })} in ${naam(l.in)}`).join(", ")}</p>}
      {plan.verwijderen?.length > 0 && (
        <p className="ast-weg"><strong>Weg:</strong> {plan.verwijderen.map((v) => (v.soort === "relatie" ? `${typeLabel(v.profielId, v.type)} ${v.id}` : v.naam || v.id)).join(", ")}</p>
      )}
      {/* Velden: wat er echt gebeurt (08-11, Mark: het voorstel noemde bestaande velden "erbij"). */}
      {(wijziging.veldenEffect || []).map((v) => {
        const soort = v.soort === "waarde" ? "waarden" : "velden";
        const plan1 = plan.veldenBij.find((x) => x.id === v.id);
        const typeVan = (n) => plan1?.velden.find((x) => x.naam === n)?.type;
        return (
          <div key={v.id} data-testid="assistent-velden">
            {v.toegevoegd.length > 0 && <p><strong>{v.naam || v.id}, {soort} erbij:</strong> {v.toegevoegd.map((n) => (typeVan(n) ? `${n}: ${typeVan(n)}` : n)).join(", ")}</p>}
            {v.gewijzigd.length > 0 && <p><strong>{v.naam || v.id}, {soort} gewijzigd:</strong> {v.gewijzigd.map((g) => `${g.naam} (${g.wat.join(", ")})`).join(", ")}</p>}
            {v.verwijderd?.length > 0 && <p className="ast-weg" data-testid="assistent-velden-weg"><strong>{v.naam || v.id}, {soort} weg:</strong> {v.verwijderd.join(", ")}</p>}
            {v.ongewijzigd.length > 0 && <p className="mld-hulp">{v.naam || v.id}: {v.ongewijzigd.length} {soort} al zo, niets veranderd ({v.ongewijzigd.slice(0, 8).join(", ")}{v.ongewijzigd.length > 8 ? ", …" : ""}).</p>}
          </div>
        );
      })}
      {plan.verwijzingen?.length > 0 && (
        <p><strong>Doorklikken:</strong> {plan.verwijzingen.map((v) => `${v.naam || naam(v.element)} → ${v.naar.naam || v.naar.sleutel || v.naar.id}`).join("; ")}</p>
      )}
      {plan.hernoemd.length > 0 && <p><strong>Hernoemd:</strong> {plan.hernoemd.map((h) => `${h.oud} → ${h.naam}`).join(", ")}</p>}
      {plan.diagramHernoemd?.length > 0 && <p><strong>Diagram hernoemd:</strong> {plan.diagramHernoemd.map((h) => `${h.oud} → ${h.naam}`).join(", ")}</p>}
      {plan.verbanden.length > 0 && <p><strong>Verbanden:</strong> {plan.verbanden.filter((_, i) => !wijziging.verbandOvergeslagen?.includes(i)).map((v) => `${naam(v.van)}${v.vanDeel ? ` (${v.vanDeel})` : ""} ${v.soort} ${naam(v.naar)}${v.naarDeel ? ` (${v.naarDeel})` : ""}`).join("; ")}</p>}
      {plan.opmerkingen.length > 0 && <ul className="ast-opmerkingen">{plan.opmerkingen.map((o, i) => <li key={i}>{o}</li>)}</ul>}
      {wijziging.letOp?.length > 0 && (
        <div className="ast-niet-gedaan" data-testid="assistent-let-op">
          <strong>Let op:</strong>
          <ul>{wijziging.letOp.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </div>
      )}
      {/* Wat de AI zelf niet kan, en wat de toepasser niet kon: apart en zichtbaar (Mark, 18-10:
          "een uitgebreid antwoord, maar geen effect"). */}
      {(plan.nietGedaan?.length > 0 || wijziging.nietUitgevoerd?.length > 0) && (
        <div className="ast-niet-gedaan" data-testid="assistent-niet-gedaan">
          <strong>Niet gedaan:</strong>
          <ul>{[...(plan.nietGedaan || []), ...(wijziging.nietUitgevoerd || [])].map((t, i) => <li key={i}>{t}</li>)}</ul>
        </div>
      )}
      {!mapNaam.size && !plan.diagrammen.length && !plan.connectoren.length && !plan.hernoemd.length && !plan.diagramHernoemd?.length && !plan.verbanden.length && !plan.leden?.length && !plan.opstelling?.length && !plan.posities?.length && !plan.boom?.length && !(wijziging.handelingEffect || []).some((h) => !h.nietsVeranderd) && !plan.verwijzingen?.length && !plan.verwijderen?.length && !(wijziging.veldenEffect || []).some((v) => v.toegevoegd.length || v.gewijzigd.length || v.verwijderd?.length) && (
        // Eerlijk (melding #11): de uitleg kan iets beloven wat de assistent niet kan.
        <p className="ast-niets" data-testid="assistent-niets">Dit voorstel verandert niets. De assistent kan elementen, relaties, diagrammen en mappen maken, hernoemen, mappen verschuiven, elementen en diagrammen in een map zetten, in een kader zetten, uitlijnen en verplaatsen, verbanden leggen en elementen of relaties weghalen, velden toevoegen, wijzigen (verplicht, type, naam) en weghalen — geen diagrammen of mappen weghalen, en geen kleuren of lijnroutes.</p>
      )}
    </div>
  );
}

export default function AssistentHost() {
  const [verzoek, setVerzoek] = useState(null);
  const [inst, bewaarInst] = useAiInstellingen();
  const [instellen, setInstellen] = useState(false);
  const [gekozen, setGekozen] = useState(leesTalen);
  const [opdracht, setOpdracht] = useState("");
  const [gesprek, setGesprek] = useState([]); // [{role, content}] — voor de AI
  const [log, setLog] = useState([]); // [{wie: "jij"|"assistent"|"klaar", tekst}] — voor jou
  const [voorstel, setVoorstel] = useState(null);
  const [toegepast, setToegepast] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState("");
  const logRef = useRef(null);

  useEffect(() => menuBus.on("assistent:open", async (v) => {
    let verzoek = v;
    if (v?.soort === "model" && v.diagram && v.mapId === undefined) {
      // Vanaf het canvas (AI-2 stap 2, 16-10): het gesprek gaat over de map van het open
      // diagram (een map, of een element met een uitwerking), en dat diagram is het doel.
      const { useModellerenStore } = await import("../activities/modellerenActivity.jsx");
      const ms = useModellerenStore.getState();
      const ouder = ms.plaatsing[`${v.diagram.profielId}::${v.diagram.diagramId}`] || null;
      let naam = "";
      if (ouder && ms.mappen[ouder]) naam = ms.mappen[ouder].naam;
      else if (ouder && ouder.startsWith("el::")) {
        const [, pid, eid] = ouder.split("::");
        naam = getProfieltype(pid)?.useStore?.getState?.().elements?.[eid]?.naam || "";
      }
      verzoek = { ...v, mapId: ouder, mapNaam: naam };
    }
    setVerzoek(verzoek); setOpdracht(""); setGesprek([]); setLog([]); setVoorstel(null); setToegepast(false); setFout("");
  }), []);
  useEffect(() => {
    if (!verzoek) return undefined;
    const onKey = (e) => e.key === "Escape" && !bezig && setVerzoek(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [verzoek, bezig]);
  useEffect(() => { logRef.current?.scrollTo?.(0, logRef.current.scrollHeight); }, [log, voorstel]);

  const alleTalen = useMemo(() => (verzoek?.soort === "model" ? modelTalen() : []), [verzoek]);
  const veldProfiel = verzoek?.soort === "velden" ? getProfieltype(verzoek.profielId) : null;
  const element = veldProfiel?.useStore?.getState?.().elements?.[verzoek.elementId] || null;
  const aiProfiel = actiefProfiel(inst);
  // Gekozen talen die (nog) bestaan; zonder keuze de eerste.
  const talenIds = useMemo(() => {
    const ids = gekozen.filter((id) => alleTalen.some((p) => p.id === id));
    return ids.length ? ids : alleTalen.slice(0, 1).map((p) => p.id);
  }, [gekozen, alleTalen]);

  if (!verzoek) return null;

  const zetTalen = (ids) => { setGekozen(ids); bewaarTalen(ids); };
  const samenvattingVan = (id) => { const p = getProfieltype(id); return p ? { ...profielSamenvatting(p.descriptor, p.id), naam: p.label || p.descriptor?.label || p.id } : null; };

  async function vraag() {
    if (!aiProfiel) { setInstellen(true); return; }
    const tekst = opdracht.trim();
    if (!tekst) return;
    setBezig(true); setFout("");
    try {
      if (verzoek.soort === "velden") {
        const v = vraagVoorVelden(veldProfiel.descriptor, element, tekst);
        const vraagTekst = voorstel ? `Pas het voorstel aan: ${tekst}` : v.vraag;
        const { tekst: antwoordTekst } = await vraagAi(aiProfiel, { systeem: v.systeem, vraag: vraagTekst, jsonSchema: v.jsonSchema, effort: "medium", geschiedenis: voorstel ? gesprek : [], baseUrl: apiBase() });
        const antwoord = leesAntwoord(antwoordTekst);
        if (!antwoord) throw new Error("Het antwoord was geen bruikbare JSON; probeer het nog eens.");
        setGesprek([...(voorstel ? gesprek : []), { role: "user", content: vraagTekst }, { role: "assistant", content: antwoordTekst }]);
        setVoorstel({ soort: "velden", ...veldenToepassing(antwoord, veldProfiel.descriptor, element) });
        setOpdracht("");
        return;
      }
      // Talen: gekozen + wat de opdracht noemt + wat al in de map staat (zodat de AI ernaar kan verwijzen).
      const alle = alleTalen.map((p) => samenvattingVan(p.id)).filter(Boolean);
      const standAlle = await leesStand(alleTalen.map((p) => p.id));
      const bestaand = bestaandInMap(standAlle, verzoek.mapId || null, undefined, { heelProject: !!verzoek.heelProject });
      const ids = [...new Set([...talenIds, ...genoemdeTalen(tekst, alle), ...bestaand.map((b) => b.profielId), ...(verzoek.diagram ? [verzoek.diagram.profielId] : [])])];
      const talen = ids.map(samenvattingVan).filter(Boolean);
      const ms = standAlle.mappen || {};
      const submappen = Object.values(ms).filter((m) => (m.ouderId || null) === (verzoek.mapId || null)).map((m) => m.naam);
      // Voorrang in de lijst van wat er al is: het open diagram en de diagrammen die de opdracht bij naam noemt.
      const laag = tekst.toLowerCase();
      const noemt = (naam) => {
        if (!naam) return false;
        const plek = laag.indexOf(naam.toLowerCase());
        const losWoord = (c) => !c || !/[\p{L}\p{N}]/u.test(c);
        return plek >= 0 && losWoord(laag[plek - 1]) && losWoord(laag[plek + naam.length]);
      };
      const voorrang = bestaand.flatMap((b) => b.diagrammen).filter((d) => d.id === verzoek.diagram?.diagramId || noemt(d.naam)).map((d) => d.id);
      const v = vraagVoorOpdracht(talen, tekst, { mapNaam: verzoek.mapNaam, submappen, bestaand, voorrang });
      const focus = verzoek.focus ? bestaand.flatMap((b) => b.elementen).find((e) => e.id === verzoek.focus.elementId) : null;
      // Vanaf het canvas: het open diagram is het doel voor nieuwe elementen.
      const openDiagram = verzoek.diagram
        ? bestaand.find((b) => b.profielId === verzoek.diagram.profielId)?.diagrammen.find((d) => d.id === verzoek.diagram.diagramId)
        : null;
      const diagramTekst = openDiagram
        ? `Het open diagram is "${openDiagram.naam}" (${openDiagram.id}, taal ${verzoek.diagram.profielId}); zet nieuwe elementen daarop ({"sleutel": "d1", "bestaand": "${openDiagram.id}"}) tenzij de opdracht iets anders vraagt. `
        : "";
      const vraagTekst = voorstel
        ? `Pas het voorstel aan: ${tekst}`
        : `${toegepast ? "Het vorige voorstel is toegepast; de ids staan nu onder WAT ER AL IS. " : ""}${diagramTekst}${focus ? `Het gaat om ${focus.type} "${focus.naam}" (${focus.id}). ` : ""}Opdracht:\n${tekst}`;
      const { tekst: antwoordTekst } = await vraagAi(aiProfiel, { systeem: v.systeem, vraag: vraagTekst, jsonSchema: v.jsonSchema, effort: "medium", geschiedenis: gesprek, baseUrl: apiBase() });
      const antwoord = leesAntwoord(antwoordTekst);
      if (!antwoord) throw new Error("Het antwoord was geen bruikbare JSON; probeer het nog eens.");
      const plan = controleerPlan(antwoord, talen, bestaand);
      // Alle talen van het project: een nieuw id moet overal uniek zijn, en een verwijzing of een
      // plaatsing in de boom mag naar elke taal wijzen.
      const stand = { mappen: standAlle.mappen, plaatsing: standAlle.plaatsing, links: standAlle.links, profielen: Object.fromEntries([...new Set([...ids, ...Object.keys(standAlle.profielen || {})])].map((id) => [id, standAlle.profielen[id] || { elements: {}, diagrams: {} }])) };
      // Layouts (hierarchisch, gelaagd-lr, …) draaien met de strategieën van het profiel.
      const wijziging = maakWijziging(plan, stand, { mapId: verzoek.mapId || null, samenvattingen: talen, gemeten: meetKnopen(), layouts: (pid) => getProfieltype(pid)?.descriptor?.layouts || [], descriptor: (pid) => getProfieltype(pid)?.descriptor || null, aardVan: (pid, type) => getProfieltype(pid)?.descriptor?.elementTypes?.find((t) => t.id === type)?.aard, stam: uuidStam() });
      setGesprek([...gesprek, { role: "user", content: vraagTekst }, { role: "assistant", content: antwoordTekst }]);
      setLog((l) => [...l, { wie: "jij", tekst }]);
      setVoorstel({ soort: "model", plan, wijziging, bestaand, talen });
      setToegepast(false);
      setOpdracht("");
    } catch (e) {
      setFout(e.message);
    } finally {
      setBezig(false);
    }
  }

  async function pasToe() {
    setFout("");
    try {
      // Stempel (12-12-2026): wat de assistent toepast, is een handeling van de gebruiker via het model.
      const via = `assistent · ${aiProfiel?.model || aiProfiel?.label || "AI"}`;
      if (voorstel.soort === "velden") {
        if (!voorstel.nieuw.length) return;
        alsHandeling({ via }, () => veldProfiel.useStore.getState().updateElement(element.id, { compartimenten: voorstel.compartimenten }));
        setLog((l) => [...l, { wie: "klaar", tekst: `${voorstel.nieuw.length} veld(en) toegevoegd aan ${element.naam || element.id}.` }]);
        setVoorstel(null);
        return;
      }
      const w = voorstel.wijziging;
      const { useModellerenStore } = await import("../activities/modellerenActivity.jsx");
      // Eerst laden, dan alles in één synchrone handeling (alsHandeling kan niet over een await heen).
      const { useKruisStore } = w.links.length ? await import("../activities/koppelingenActivity.jsx") : {};
      // De uuid van een veld waar een verband op komt: geen inhoudelijke wijziging (veldUuid.js).
      for (const [pid, zet] of Object.entries(w.uuidPatches || {})) alsAfleiding(() => getProfieltype(pid)?.useStore.getState().patchElementen({ zet, wis: [] }));
      alsHandeling({ via }, () => {
        const ms = useModellerenStore.getState();
        for (const m of w.mappen) ms.nieuweMap(m.naam, m.ouderId, m.id);
        // Mappen hernoemd of verschoven (boom): één structuurstap, die via de projectsync meegaat.
        if (Object.keys(w.mapPatches || {}).length) ms.patchStructuur({ zetMappen: w.mapPatches });
        for (const [profielId, p] of Object.entries(w.profielen)) {
          if (!Object.keys(p.elements).length && !Object.keys(p.diagrams).length) continue;
          getProfieltype(profielId)?.useStore.getState().pasWijzigingToe(p);
        }
        // Weghalen: eerst zijn de diagrammen al zonder de knopen gezet (hierboven), dan de elementen.
        for (const [profielId, ids] of Object.entries(w.wis || {})) {
          if (ids.length) getProfieltype(profielId)?.useStore.getState().patchElementen({ wis: ids });
        }
        if (w.plaatsingWis?.length) useModellerenStore.getState().plaatsPerMap({ null: w.plaatsingWis });
        const perMap = {};
        for (const [key, mapId] of Object.entries(w.plaatsing)) (perMap[mapId ?? "null"] ||= []).push(key);
        if (Object.keys(perMap).length) useModellerenStore.getState().plaatsPerMap(perMap);
        if (w.links.length) useKruisStore.getState().patchLinks({ zet: w.links, wis: [] });
      });
      for (const o of w.openen) useModellerenStore.getState().openTab(o.profielId, o.diagramId);
      setLog((l) => [...l, { wie: "assistent", tekst: voorstel.plan.uitleg }, { wie: "klaar", tekst: `Toegepast: ${w.samenvatting} (Ctrl+Z maakt het ongedaan).${w.zonderDiagram.length ? ` ${w.zonderDiagram.length} relatie(s) staan op geen diagram.` : ""}` }]);
      setVoorstel(null);
      setToegepast(true);
    } catch (e) {
      setFout(e.message);
    }
  }

  const nieuwGesprek = () => { setGesprek([]); setLog([]); setVoorstel(null); setToegepast(false); setFout(""); };
  const sluit = () => !bezig && setVerzoek(null);
  const titel = verzoek.soort === "velden" && element ? ` — ${element.naam || element.id}` : verzoek.heelProject ? " — hele project" : verzoek.mapNaam ? ` — ${verzoek.mapId?.startsWith?.("el::") ? "onder" : "map"} ${verzoek.mapNaam}` : verzoek.diagram ? " — open diagram" : "";
  const nietGekozen = alleTalen.filter((p) => !talenIds.includes(p.id));
  return (
    <div className="mld-dialoog-achter" onMouseDown={sluit}>
      <div className="mld-dialoog ast" role="dialog" aria-label="Assistent" onMouseDown={(e) => e.stopPropagation()} data-testid="assistent">
        <button type="button" className="mld-dialoog__sluit" onClick={sluit} aria-label="Sluiten">×</button>
        <h2 className="mld-titel">✨ Assistent{titel}</h2>
        {instellen ? (
          <div className="ast-instellen">
            <p className="mld-hulp">Kies eerst een AI-dienst: je eigen sleutel, of een toegangscode voor de AI van deze server.</p>
            <AiInstellingen inst={inst} baseUrl={apiBase()} onOpslaan={(n) => { bewaarInst(n); setInstellen(false); }} onAnnuleer={() => setInstellen(false)} />
          </div>
        ) : (
          <>
            {verzoek.soort === "model" && (
              <div className="ast-talen" data-testid="assistent-talen">
                <span className="mld-hulp">Talen:</span>
                {talenIds.map((id) => (
                  <span key={id} className="ast-chip">
                    {getProfieltype(id)?.label || id}
                    {talenIds.length > 1 && <button type="button" aria-label={`${getProfieltype(id)?.label || id} weghalen`} onClick={() => zetTalen(talenIds.filter((x) => x !== id))}>×</button>}
                  </span>
                ))}
                {nietGekozen.length > 0 && (
                  <select aria-label="Taal toevoegen" value="" onChange={(e) => e.target.value && zetTalen([...talenIds, e.target.value])}>
                    <option value="">＋ taal</option>
                    {nietGekozen.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                )}
                <span className="mld-hulp ast-talen-uitleg" title="Talen die je opdracht noemt (bv. 'activiteitendiagram') en die al in de map staan, gaan automatisch mee.">+ automatisch</span>
              </div>
            )}
            {verzoek.soort === "velden" && element && !veldCompartimenten(veldProfiel.descriptor, element.elementType).length && (
              <p className="mld-fout">Dit element heeft geen compartiment voor velden.</p>
            )}
            {(log.length > 0 || voorstel) && (
              <div className="ast-log" ref={logRef} data-testid="assistent-log">
                {log.map((r, i) => <p key={i} className={`ast-log__${r.wie}`}>{r.tekst}</p>)}
                {voorstel && <Voorstel voorstel={voorstel} talen={voorstel.talen || []} />}
                {voorstel?.plan?.problemen?.length > 0 && (
                  // Open: de uitleg van de AI kan meer beloven dan er overblijft (melding #9).
                  <details className="ast-problemen ast-problemen--let-op" open><summary>Let op: {voorstel.plan.problemen.length} onderdeel/onderdelen weggelaten</summary>
                    <ul>{voorstel.plan.problemen.map((p, i) => <li key={i}>{p}</li>)}</ul>
                  </details>
                )}
                {voorstel?.problemen?.length > 0 && (
                  <details className="ast-problemen"><summary>{voorstel.problemen.length} opmerking(en)</summary>
                    <ul>{voorstel.problemen.map((p, i) => <li key={i}>{p}</li>)}</ul>
                  </details>
                )}
              </div>
            )}
            <label className="mld-veld"><span>{voorstel ? "Je reactie op het voorstel" : log.length ? "Verder" : "Wat moet de assistent doen?"}</span>
              <textarea rows={log.length || voorstel ? 2 : 4} value={opdracht} onChange={(e) => setOpdracht(e.target.value)} disabled={bezig}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && opdracht.trim() && !bezig) vraag(); }}
                placeholder={voorstel ? "bv. noem de actor Klant, of: de associatie moet naar Leen boek"
                  : verzoek.soort === "velden" ? "bv. voeg de attributen toe: aap: string, noot: int, mies: tekst"
                  : log.length ? "bv. verbind gebruiker met test, of: maak er een activiteitendiagram onder"
                  : "bv. maak een map Bibliotheek met een use case-model: leden lenen en verlengen; met een activiteitendiagram voor lenen"} />
            </label>
            {fout && <p className="mld-fout" role="alert">{fout}</p>}
            <div className="mld-acties">
              <span className="mld-hulp" style={{ flex: 1 }}>{aiProfiel ? `AI: ${aiProfiel.label.split(" (")[0]}${aiProfiel.model ? ` · ${aiProfiel.model}` : ""} ` : "Nog geen AI ingesteld "}
                <button type="button" className="mld-knop mld-knop--link" onClick={() => setInstellen(true)}>instellen</button>
                {(log.length > 0 || voorstel) && <> · <button type="button" className="mld-knop mld-knop--link" onClick={nieuwGesprek} disabled={bezig}>nieuw gesprek</button></>}
              </span>
              {/* "Bijsturen" (08-11, was "Aanpassen"): stuurt je reactie als vervolgbericht en levert een nieuw
                  voorstel; er verandert pas iets bij Toepassen. */}
              <button
                type="button"
                className={`mld-knop${voorstel ? "" : " mld-knop--hoofd"}`}
                onClick={vraag}
                disabled={bezig || !opdracht.trim()}
                title={voorstel ? "Stuurt je reactie naar de assistent; je krijgt een nieuw voorstel. Er verandert pas iets bij Toepassen." : undefined}
              >
                {bezig ? "Bezig…" : voorstel ? "Bijsturen" : "Vraag"}
              </button>
              {voorstel && !(voorstel.soort === "model" && voorstel.wijziging.samenvatting === "geen wijzigingen") && <button type="button" className="mld-knop mld-knop--hoofd" onClick={pasToe} disabled={bezig}>Toepassen</button>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
