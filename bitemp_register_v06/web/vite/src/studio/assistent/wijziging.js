// @ts-check
/**
 * wijziging — de toepasser van de AI-assistent (AI-2 stap 1b, 14-10-2026), zuiver.
 *
 * Gecontroleerd plan (assistentKern.controleerPlan) + de huidige stand van het project →
 * één **wijziging**: nieuwe mappen, per profiel de elementen en diagrammen die gezet worden
 * (nieuw of aangevuld), de plaatsing in de boom en kruisverbanden. Alle ids worden hier
 * bepaald, zodat elke ontvanger hetzelfde toepast:
 *  - de Studio via de stores (nieuweMap, pasWijzigingToe, plaatsPerMap, patchLinks — gesynct);
 *  - de MCP via `naarOps` als projectsync-operaties (POST /api/studio/projecten/:id/ops).
 *
 * Opstelling: een nieuw diagram krijgt de kolommen-opstelling (kolommenLayout); op een
 * bestaand diagram komen de nieuwe knopen rechts naast wat er al staat.
 */
import { legUit } from "../../transformatie/kolommenLayout.js";
import { berekenUitlijning } from "../../diagramcore/layout/uitlijnen.js";
import { plaatsSequenceUitPlan } from "../../diagramprofielen/sequence/plaatsUitPlan.js";
import { boomLijn, boomKinderen, stijlLijn, ZIJDE } from "../../diagramcore/model/lijnvorm.js";
import { voerHandelingUit, voerNaVerplaatsenUit, standVerschil } from "../../diagramcore/types/handelingen.js";
import { vindDeel, linkIdVan, delenVan, nietKloppendeDelen, deelTekst } from "../koppelDeel.js";
import { metVeldUuid } from "../veldUuid.js";
import { zoekVerwijzing } from "./eigenschapWaarde.js";
import { controleerProces, controleerHerkomst } from "./procesControle.js";
import { voorkomenId } from "../../diagramcore/model/voorkomens.js";

const slug = (tekst) =>
  String(tekst || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .toLowerCase();

const STANDAARD = { breedte: 160, hoogte: 70 };

/**
 * Profiel-nazorg na het plaatsen, per diagramtype: wat het canvas via de hooks van het profiel
 * doet (`naVerbinden`), maar wat een plan niet kan vragen. De hooks zelf laden niet in Node (de
 * profielmodules importeren JSX), dus de MCP kan ze niet aanroepen; daarom hier als pure functie,
 * voor de ✨ assistent en de MCP gelijk. Sequence: levenslijnen op één rij en bij elk bericht
 * zijn punten, zodat de activaties ontstaan (06-11).
 * @type {Record<string, typeof plaatsSequenceUitPlan>}
 */
const NA_PLAATSEN = { sequence: plaatsSequenceUitPlan };

/** Velden ({compartiment, fieldType, soort, velden}) toevoegen aan compartimenten; namen niet dubbel (hoofdletterongevoelig). */
function voegVeldenToe(compartimenten, { compartiment, fieldType, soort, velden }) {
  const oud = compartimenten.find((c) => c.compartmentType === compartiment);
  const namen = new Set((oud?.velden || []).map((v) => String(v.naam).toLowerCase()));
  const nieuw = [];
  for (const v of velden) {
    if (v.verwijderen || namen.has(v.naam.toLowerCase())) continue; // weghalen is geen veld erbij
    namen.add(v.naam.toLowerCase());
    nieuw.push({ naam: v.naam, fieldType, data: soort === "waarde" ? {} : { ...(v.type ? { typeLabel: v.type } : {}), ...(v.verplicht ? { verplicht: true } : {}) } });
  }
  if (!nieuw.length) return compartimenten;
  return oud
    ? compartimenten.map((c) => (c === oud ? { ...c, velden: [...(c.velden || []), ...nieuw] } : c))
    : [...compartimenten, { compartmentType: compartiment, velden: nieuw }];
}
/**
 * Velden van het plan op een bestaand element (08-11, Mark: "alle velden optioneel" werd "velden
 * erbij"): een veld met een bestaande naam (hoofdletterongevoelig, in elk compartiment) wordt
 * **gewijzigd** — alleen wat het plan noemt (verplicht, type, nieuweNaam) — en een nieuwe naam
 * komt erbij. Met `verwijderen: true` gaat het veld **weg** (19-12); bestaat het niet, dan staat het
 * onder `nietGevonden` en komt er niets bij. Uit: de nieuwe compartimenten plus wat er echt gebeurt, zodat het voorstel eerlijk
 * kan zeggen wat erbij komt, wat verandert en wat al zo was.
 * @returns {{compartimenten: any[], toegevoegd: string[], gewijzigd: {naam: string, wat: string[]}[], ongewijzigd: string[], verwijderd: string[], nietGevonden: string[]}}
 */
export function werkVeldenBij(compartimenten, v) {
  const toegevoegd = [];
  const gewijzigd = [];
  const ongewijzigd = [];
  const verwijderd = [];
  const nietGevonden = [];
  let comps = compartimenten || [];
  const nieuweVelden = [];
  for (const veld of v.velden || []) {
    const sleutel = veld.naam.toLowerCase();
    let gevonden = null;
    comps = comps.map((c) => {
      if (gevonden) return c;
      const i = (c.velden || []).findIndex((x) => String(x.naam).toLowerCase() === sleutel);
      if (i < 0) return c;
      const oud = c.velden[i];
      if (veld.verwijderen) {
        gevonden = { naam: oud.naam, weg: true };
        return { ...c, velden: c.velden.filter((_, j) => j !== i) };
      }
      const data = { ...(oud.data || {}) };
      const wat = [];
      if (v.soort !== "waarde" && typeof veld.verplicht === "boolean" && !!data.verplicht !== veld.verplicht) {
        data.verplicht = veld.verplicht;
        wat.push(veld.verplicht ? "verplicht" : "optioneel");
      }
      if (v.soort !== "waarde" && veld.type && veld.type !== (data.typeLabel || "")) {
        wat.push(`type ${data.typeLabel || "—"} → ${veld.type}`);
        data.typeLabel = veld.type;
      }
      let naam = oud.naam;
      if (veld.nieuweNaam && veld.nieuweNaam !== oud.naam) {
        wat.push(`naam → ${veld.nieuweNaam}`);
        naam = veld.nieuweNaam;
      }
      gevonden = { naam: oud.naam, wat };
      if (!wat.length) return c;
      const velden = [...c.velden];
      velden[i] = { ...oud, naam, data };
      return { ...c, velden };
    });
    if (gevonden?.weg) verwijderd.push(gevonden.naam);
    else if (veld.verwijderen) nietGevonden.push(veld.naam);
    else if (gevonden) (gevonden.wat.length ? gewijzigd : ongewijzigd).push(gevonden.wat.length ? gevonden : gevonden.naam);
    else if (!nieuweVelden.some((x) => x.naam.toLowerCase() === sleutel)) nieuweVelden.push(veld);
  }
  if (nieuweVelden.length) {
    const voor = comps;
    comps = voegVeldenToe(comps, { ...v, velden: nieuweVelden });
    if (comps !== voor) toegevoegd.push(...nieuweVelden.map((x) => x.naam));
  }
  return { compartimenten: comps, toegevoegd, gewijzigd, ongewijzigd, verwijderd, nietGevonden };
}
const CONTAINER = { breedte: 320, hoogte: 200 };

/**
 * @param {any} plan          - uitvoer van controleerPlan
 * @param {{mappen?: Record<string, any>, plaatsing?: Record<string, string>, profielen: Record<string, {elements?: Record<string, any>, diagrams?: Record<string, any>}>}} stand
 * @param {{mapId?: string|null, samenvattingen: any[], prefix?: string, nu?: number, gemeten?: Record<string, {w: number, h: number}>}} opties
 *   `gemeten`: maten van knopen zoals het canvas ze tekent (voorkomen-id → {w, h}); uitlijnen
 *   rekent daarmee, net als de werkbalk (melding #11: een actor is 64×~70, geen schatting).
 *   `layouts`: (profielId) → de layout-strategieën van dat profiel (descriptor.layouts, met `run`),
 *   voor opstel-acties als "hierarchisch" (18-10). Zonder: zo'n actie wordt overgeslagen en gemeld.
 *   `descriptor`: (profielId) → de descriptor van dat profiel, met de code van zijn handelingen
 *   (M3 `acties`, 10-12). De handeling draait hier op een tijdelijke store
 *   (`diagramcore/types/handelingen.js`); wat ze verandert komt als gewone wijziging in het
 *   voorstel. Zonder descriptor: de handeling wordt overgeslagen en gemeld.
 *   `aardVan`: (profielId, type) → de M3-aard van een elementtype, voor een verwijzing die alleen
 *   naar een bepaalde aard mag. Zonder: daar wordt niet op gelet.
 *   `stand.profielen` bevat bij voorkeur alle talen van het project: een nieuw id moet in geen enkele
 *   taal voorkomen, en een verwijzing mag naar elke taal wijzen.
 *   `stam`: id van het stamproject (een branch: zijn MAIN), voor de uuid van een veld (veldUuid.js).
 */
export function maakWijziging(plan, stand, { mapId = null, samenvattingen, prefix = "ai", nu = Date.now(), gemeten = {}, layouts = () => [], descriptor = () => null, aardVan = undefined, stam = null }) {
  const taal = new Map(samenvattingen.map((s) => [s.id, s]));
  const etVan = (profielId, type) => taal.get(profielId)?.elementen.find((e) => e.id === type);
  const profielen = {}; // profielId → {elements, diagrams}
  const bij = (profielId) => (profielen[profielId] ||= { elements: {}, diagrams: {} });
  const huidig = (profielId) => stand.profielen?.[profielId] || { elements: {}, diagrams: {} };
  const elementVan = (profielId, id) => bij(profielId).elements[id] || huidig(profielId).elements?.[id];
  // Wat het plan vroeg maar hier niet kon (layout onbekend, element niet op het diagram).
  const nietUitgevoerd = [];

  // ── Ids ── Uniek over alle talen van het project (17-12): een beslissing en een taak met dezelfde
  // naam kregen hetzelfde id, en dan wijst dat id in een volgend plan er niet meer één aan.
  const uniek = (_profielId, basis) => {
    const alles = [...Object.values(stand.profielen || {}), ...Object.values(profielen)];
    const bezet = (id) => alles.some((p) => p?.elements?.[id] || p?.diagrams?.[id]);
    let id = basis;
    for (let n = 2; bezet(id); n += 1) id = `${basis}_${n}`;
    return id;
  };

  // ── 1. Mappen ──
  const mappen = [];
  const alleMappen = { ...(stand.mappen || {}) };
  const zoekSubmap = (naam) => {
    const n = String(naam).toLowerCase();
    return Object.values(alleMappen).find((m) => (m.ouderId || null) === (mapId || null) && String(m.naam).toLowerCase() === n)?.id || null;
  };
  const submap = (naam) => {
    if (!naam) return mapId;
    const al = zoekSubmap(naam);
    if (al) return al;
    const id = `map_${nu}_${prefix}${mappen.length + 1}`;
    const m = { id, naam, ouderId: mapId || null };
    mappen.push(m);
    alleMappen[id] = m;
    return id;
  };

  // ── 2. Diagrammen: id en map ──
  const diagramId = new Map(); // sleutel → {profielId, id, map, nieuw}
  for (const d of plan.diagrammen) {
    if (d.bestaandId) { diagramId.set(d.sleutel, { profielId: d.profielId, id: d.bestaandId, nieuw: false, map: stand.plaatsing?.[`${d.profielId}::${d.bestaandId}`] ?? mapId }); continue; }
    const id = uniek(d.profielId, `${prefix}_diagram_${slug(d.naam) || "nieuw"}`);
    bij(d.profielId).diagrams[id] = { id, naam: d.naam, diagramType: taal.get(d.profielId)?.diagramTypeId || d.profielId, nodes: [], edges: [] };
    diagramId.set(d.sleutel, { profielId: d.profielId, id, nieuw: true, map: null, mapRef: d.map }); // map: zie 3b
  }

  // ── 3. Elementen ──
  const idVan = new Map(); // sleutel → id
  const plaatsing = {}; // key → mapId
  for (const e of plan.elementen) {
    const id = uniek(e.profielId, `${prefix}_${slug(e.naam) || e.type}`);
    idVan.set(e.sleutel, id);
    bij(e.profielId).elements[id] = { id, naam: e.naam, elementType: e.type, compartimenten: e.velden ? voegVeldenToe([], e.velden) : [], data: { ...e.data } };
  }
  // ── 3b. De "map" van een nieuw diagram: een bestaande submap, een element met een
  // uitwerking (M3 `uitwerking`: bestaand en geplaatst, of nieuw in dit plan — het diagram hangt
  // dan in de boom onder dat element, zoals een activiteitendiagram onder een use case), of
  // anders een nieuwe submap. ──
  const uitwerkingOuder = (naam) => {
    const n = String(naam).toLowerCase();
    for (const e of plan.elementen) {
      if ((e.sleutel.toLowerCase() === n || (e.naam || "").toLowerCase() === n) && etVan(e.profielId, e.type)?.uitwerking) {
        return `el::${e.profielId}::${idVan.get(e.sleutel)}`;
      }
    }
    for (const [pid, p] of Object.entries(stand.profielen || {})) {
      for (const el of Object.values(p.elements || {})) {
        if (el.source || !etVan(pid, el.elementType)?.uitwerking) continue;
        if (el.id !== naam && String(el.naam || "").toLowerCase() !== n) continue;
        const key = `el::${pid}::${el.id}`;
        if (stand.plaatsing?.[key]) return key;
      }
    }
    return null;
  };
  for (const d of diagramId.values()) {
    if (!d.nieuw) continue;
    d.map = d.mapRef ? zoekSubmap(d.mapRef) || uitwerkingOuder(d.mapRef) || submap(d.mapRef) : mapId;
  }
  for (const e of plan.elementen) plaatsing[`el::${e.profielId}::${idVan.get(e.sleutel)}`] = diagramId.get(e.diagram)?.map ?? mapId;
  const ref = (r) => (r?.nieuw ? idVan.get(r.nieuw) : r?.id);
  // Velden erbij op bestaande elementen (melding #4: waarden aan een enumeratie); bestaande namen niet dubbel.
  const telVelden = (comps) => (comps || []).reduce((t, c) => t + (c.velden || []).length, 0);
  let nVelden = 0;
  let nVeldenGewijzigd = 0;
  let nVeldenWeg = 0;
  /** Waarschuwingen bij weggehaalde velden; gaan onderaan in `letOp`. */
  const veldenLetOp = [];
  /** Per Let op-tekst een vaste code en het element, voor wie het antwoord gestructureerd leest (de MCP). */
  const letOpInfo = {};
  for (const e of plan.elementen) nVelden += telVelden(bij(e.profielId).elements[idVan.get(e.sleutel)]?.compartimenten);
  /** Per element wat de velden van het plan echt doen (voorstel: erbij / gewijzigd / al zo). */
  const veldenEffect = [];
  for (const v of plan.veldenBij || []) {
    const el = elementVan(v.profielId, v.id);
    if (!el) continue;
    const r = werkVeldenBij(el.compartimenten || [], v);
    nVelden += r.toegevoegd.length;
    nVeldenGewijzigd += r.gewijzigd.length;
    nVeldenWeg += r.verwijderd.length;
    veldenEffect.push({ profielId: v.profielId, id: v.id, naam: v.naam, soort: v.soort, toegevoegd: r.toegevoegd, gewijzigd: r.gewijzigd, ongewijzigd: r.ongewijzigd, verwijderd: r.verwijderd });
    for (const n of r.nietGevonden) nietUitgevoerd.push(`${v.naam || v.id} heeft geen ${v.soort === "waarde" ? "waarde" : "veld"} "${n}"; niets weggehaald.`);
    if (r.compartimenten !== el.compartimenten) bij(v.profielId).elements[v.id] = { ...el, compartimenten: r.compartimenten };
    // Wat naar een weggehaald veld wees (19-12): kruisverbanden raken los. Ze blijven staan, zoals
    // in de Studio; de modelleur of de agent beslist. Alleen wat dóór dit plan losraakt.
    if (r.verwijderd.length) {
      const nieuwEl = { ...el, compartimenten: r.compartimenten };
      const alLos = new Set(nietKloppendeDelen({ links: stand.links, profielId: v.profielId, element: el }).filter((x) => x.stand === "los").map((x) => x.link));
      for (const { link, deel, ander, stand: st } of nietKloppendeDelen({ links: stand.links, profielId: v.profielId, element: nieuwEl })) {
        if (st !== "los" || alLos.has(link)) continue;
        const anderEl = elementVan(ander?.profielId, ander?.elementId);
        const tekst = `Veld "${deel.naam || deel.id}" van ${v.naam || v.id} gaat weg: het verband "${link.soort}" met "${anderEl?.naam || ander?.elementId}"${ander?.deel ? ` (${deelTekst(anderEl, ander.deel)})` : ""} raakt los. Het blijft staan; haal het weg of leg het opnieuw.`;
        veldenLetOp.push(tekst);
        letOpInfo[tekst] = { code: "verband-raakt-los", element: v.id };
      }
    }
  }
  for (const h of plan.hernoemd) {
    const el = elementVan(h.profielId, h.id);
    if (el) bij(h.profielId).elements[h.id] = { ...el, naam: h.naam };
  }
  // Eigenschappen van een bestaand element (15-12): alleen de genoemde sleutels, de rest blijft.
  for (const z of plan.eigenschapZet || []) {
    const el = elementVan(z.profielId, z.id);
    if (el && Object.keys(z.data).length) bij(z.profielId).elements[z.id] = { ...el, data: { ...(el.data || {}), ...z.data } };
  }
  // Diagrammen hernoemen (06-11). Later in deze functie kan hetzelfde diagram knopen krijgen;
  // die lezen eerst uit `bij`, dus de nieuwe naam blijft.
  for (const h of plan.diagramHernoemd || []) {
    const d = bij(h.profielId).diagrams[h.id] || huidig(h.profielId).diagrams?.[h.id];
    if (d) bij(h.profielId).diagrams[h.id] = { ...d, naam: h.naam };
  }
  // Doorklik (M3 verwijstNaar, 20-10): data.verwijstNaar = {profielId, diagramId}, ook naar een
  // diagram in een andere taal of een diagram dat dit plan pas maakt.
  let nVerwijzingen = 0;
  for (const v of plan.verwijzingen || []) {
    const elId = ref(v.element);
    const el = elementVan(v.profielId, elId);
    const d = v.naar.sleutel ? diagramId.get(v.naar.sleutel) : { profielId: v.naar.profielId, id: v.naar.id };
    if (!el || !d?.id) continue;
    bij(v.profielId).elements[elId] = { ...el, data: { ...(el.data || {}), verwijstNaar: { profielId: d.profielId, diagramId: d.id } } };
    nVerwijzingen += 1;
  }

  // Lidmaatschap → container-connector ("bevat") + groep voor de opstelling.
  const groepVan = new Map(); // elementId → containerId
  for (const e of plan.elementen) {
    if (!e.in) continue;
    const lid = idVan.get(e.sleutel), container = ref(e.in);
    const ct = etVan(e.profielId, elementVan(e.profielId, container)?.elementType);
    if (!container || !ct?.container) continue;
    const id = uniek(e.profielId, `${prefix}_${ct.container}_${slug(e.naam)}`);
    bij(e.profielId).elements[id] = { id, naam: "", elementType: ct.container, source: container, target: lid, compartimenten: [], data: {} };
    groepVan.set(lid, container);
  }
  // Bestaande elementen in een container (melding #9): bevat-connector, tenzij die er al is.
  const containerOpDiagrammen = [];
  for (const l of plan.leden || []) {
    const container = ref(l.in);
    const ct = etVan(l.profielId, elementVan(l.profielId, container)?.elementType);
    if (!container || !ct?.container) continue;
    const al = Object.values(huidig(l.profielId).elements || {}).some((x) => x.elementType === ct.container && x.source === container && x.target === l.id);
    if (!al) {
      const id = uniek(l.profielId, `${prefix}_${ct.container}_${slug(elementVan(l.profielId, l.id)?.naam) || l.id}`);
      bij(l.profielId).elements[id] = { id, naam: "", elementType: ct.container, source: container, target: l.id, compartimenten: [], data: {} };
    }
    groepVan.set(l.id, container);
    containerOpDiagrammen.push({ profielId: l.profielId, lid: l.id, container });
  }

  // ── 4. Connectoren ──
  const nodesBij = new Map(); // diagram-sleutel → Set(elementId)
  const zetOp = (sleutel, id) => { if (!nodesBij.has(sleutel)) nodesBij.set(sleutel, new Set()); nodesBij.get(sleutel).add(id); };
  for (const e of plan.elementen) zetOp(e.diagram, idVan.get(e.sleutel));
  for (const o of plan.opDiagram) zetOp(o.diagram, o.id);
  const diagramVanElement = new Map(plan.elementen.map((e) => [idVan.get(e.sleutel), e.diagram]));
  const opBestaand = (profielId, elementId) =>
    Object.values(huidig(profielId).diagrams || {}).filter((d) => (d.nodes || []).some((n) => n.elementId === elementId)).map((d) => d.id);
  for (const { profielId, lid, container } of containerOpDiagrammen) {
    for (const did of opBestaand(profielId, lid)) {
      const sleutel = `bestaand:${profielId}::${did}`;
      if (!diagramId.has(sleutel)) diagramId.set(sleutel, { profielId, id: did, nieuw: false, map: null });
      zetOp(sleutel, container);
    }
  }
  const zonderDiagram = [];
  const relatiesOp = new Map(); // diagram-sleutel → relatie-ids, in planvolgorde (voor de nazorg)
  const onthoudRelatie = (sleutel, id) => { if (!relatiesOp.has(sleutel)) relatiesOp.set(sleutel, []); relatiesOp.get(sleutel).push(id); };
  const bestaandSleutel = (profielId, did) => {
    const sleutel = `bestaand:${profielId}::${did}`;
    if (!diagramId.has(sleutel)) diagramId.set(sleutel, { profielId, id: did, nieuw: false, map: null });
    return sleutel;
  };
  const connectorIds = []; // in planvolgorde
  for (const c of plan.connectoren) {
    const bron = ref(c.bron), doel = ref(c.doel);
    const bronEl = elementVan(c.profielId, bron), doelEl = elementVan(c.profielId, doel);
    const id = uniek(c.profielId, `${prefix}_${c.type}_${slug(bronEl?.naam)}_${slug(doelEl?.naam)}`.slice(0, 60));
    connectorIds.push(id);
    // Deel → geheel (puur-uml 2.0.0): het plan volgt de huidige richting; het merkteken voorkomt dat
    // de migratie in de Studio hem omdraait (puur-uml/geheelDeel.js).
    const deelNaarGeheel = taal.get(c.profielId)?.connectoren?.find((x) => x.id === c.type)?.deelNaarGeheel;
    bij(c.profielId).elements[id] = { id, naam: c.naam || "", elementType: c.type, source: bron, target: doel, compartimenten: [], data: { ...c.data }, ...(deelNaarGeheel ? { geheelAanDoel: true } : {}) };
    // Op welk diagram? Expliciet, anders dat van een nieuw uiteinde, anders een bestaand
    // diagram waar beide al staan (dan niets te doen), anders een plandiagram van die taal,
    // anders een bestaand diagram met één uiteinde.
    let sleutel = c.diagram || diagramVanElement.get(bron) || diagramVanElement.get(doel) || null;
    if (!sleutel) {
      const opB = opBestaand(c.profielId, bron), opD = opBestaand(c.profielId, doel);
      const samen = opB.find((d) => opD.includes(d));
      if (samen) { onthoudRelatie(bestaandSleutel(c.profielId, samen), id); continue; }
      const plan1 = plan.diagrammen.find((d) => d.profielId === c.profielId);
      if (plan1) sleutel = plan1.sleutel;
      else if (opB.length || opD.length) {
        const doelDiagram = opB[0] || opD[0];
        sleutel = `bestaand:${c.profielId}::${doelDiagram}`;
        if (!diagramId.has(sleutel)) diagramId.set(sleutel, { profielId: c.profielId, id: doelDiagram, nieuw: false, map: null });
      } else { zonderDiagram.push(id); continue; }
    }
    zetOp(sleutel, bron);
    zetOp(sleutel, doel);
    onthoudRelatie(sleutel, id);
  }

  // ── 5. Knopen en opstelling per diagram ──
  const openen = [];
  const knopenOp = new Map(); // diagram-sleutel → nieuwe element-ids, in planvolgorde (voor de nazorg)
  for (const [sleutel, ids] of nodesBij) {
    const d = diagramId.get(sleutel);
    if (!d) continue;
    const huidigDiagram = bij(d.profielId).diagrams[d.id] || huidig(d.profielId).diagrams?.[d.id];
    if (!huidigDiagram) continue;
    const al = new Set((huidigDiagram.nodes || []).map((n) => n.elementId));
    // Een lid zonder zijn container: de container erbij (als die nog niet op het diagram staat).
    for (const id of [...ids]) { const g = groepVan.get(id); if (g && !al.has(g)) ids.add(g); }
    const nieuw = [...ids].filter((id) => id && !al.has(id) && elementVan(d.profielId, id));
    if (!nieuw.length) continue;
    const maat = (id) => {
      const et = etVan(d.profielId, elementVan(d.profielId, id)?.elementType);
      return et?.container ? CONTAINER : STANDAARD;
    };
    const verbindingen = Object.values({ ...huidig(d.profielId).elements, ...bij(d.profielId).elements })
      .filter((x) => x.source && nieuw.includes(x.source) && nieuw.includes(x.target))
      .map((x) => ({ bron: x.source, doel: x.target }));
    // Rechts naast wat er al staat (bestaand diagram), anders linksboven.
    let oorsprong = { x: 40, y: 40 };
    const oud = huidigDiagram.nodes || [];
    if (oud.length) {
      const rechts = Math.max(...oud.map((n) => (n.position?.x || 0) + (n.size?.width || STANDAARD.breedte)));
      const boven = Math.min(...oud.map((n) => n.position?.y || 0));
      oorsprong = { x: rechts + 120, y: boven };
    }
    const plekken = legUit({
      knopen: nieuw.map((id) => ({ id, groep: nieuw.includes(groepVan.get(id)) ? groepVan.get(id) : null, container: !!etVan(d.profielId, elementVan(d.profielId, id)?.elementType)?.container, ...maat(id) })),
      verbindingen,
      oorsprong,
    });
    const nodes = nieuw.map((id) => {
      const p = plekken.get(id) || { x: oorsprong.x, y: oorsprong.y, ...maat(id) };
      const vast = etVan(d.profielId, elementVan(d.profielId, id)?.elementType)?.vast;
      return { elementId: id, position: { x: Math.round(p.x), y: Math.round(p.y) }, ...(vast ? {} : { size: { width: Math.round(p.breedte), height: Math.round(p.hoogte) } }) };
    });
    // Containers eerst (ze liggen onder hun leden).
    const isC = (n) => (etVan(d.profielId, elementVan(d.profielId, n.elementId)?.elementType)?.container ? 1 : 0);
    nodes.sort((a, b) => isC(b) - isC(a));
    bij(d.profielId).diagrams[d.id] = { ...huidigDiagram, nodes: [...oud, ...nodes] };
    knopenOp.set(sleutel, nieuw);
    openen.push({ profielId: d.profielId, diagramId: d.id });
  }

  // ── 5a. Profiel-nazorg (NA_PLAATSEN): op elk diagram waar dit plan knopen of relaties zette ──
  for (const sleutel of new Set([...knopenOp.keys(), ...relatiesOp.keys()])) {
    const d = diagramId.get(sleutel);
    const nazorg = d && NA_PLAATSEN[taal.get(d.profielId)?.diagramTypeId];
    if (!nazorg) continue;
    const diagram = bij(d.profielId).diagrams[d.id] || huidig(d.profielId).diagrams?.[d.id];
    if (!diagram) continue;
    const uitgegeven = new Set();
    const uit = nazorg({
      diagram,
      elements: { ...huidig(d.profielId).elements, ...bij(d.profielId).elements },
      nieuweKnopen: knopenOp.get(sleutel) || [],
      nieuweRelaties: relatiesOp.get(sleutel) || [],
      maakPuntId: (berichtId, rol) => {
        let id = uniek(d.profielId, `${berichtId}_${rol}`);
        for (let n = 2; uitgegeven.has(id); n += 1) id = uniek(d.profielId, `${berichtId}_${rol}_${n}`);
        uitgegeven.add(id);
        return id;
      },
    });
    if (!uit) continue;
    bij(d.profielId).diagrams[d.id] = { ...diagram, nodes: uit.nodes };
    Object.assign(bij(d.profielId).elements, uit.elements);
    // De punten volgen hun diagram in de boom, zoals de elementen uit het plan.
    const map = d.nieuw ? d.map ?? mapId : stand.plaatsing?.[`${d.profielId}::${d.id}`] ?? mapId;
    for (const id of uit.punten) plaatsing[`el::${d.profielId}::${id}`] = map;
    if (!openen.some((o) => o.profielId === d.profielId && o.diagramId === d.id)) openen.push({ profielId: d.profielId, diagramId: d.id });
  }
  // Leden die (nog) buiten hun container liggen, erin zetten — onder wat er al in ligt — en de
  // container zo nodig groter maken. Op elk gewijzigd diagram, en op bestaande diagrammen waar
  // een lid en zijn container allebei al staan.
  const maatVan = (profielId, n) => {
    const g = gemeten[n.nodeId || n.elementId];
    if (g?.w && g?.h) return g;
    if (n.size) return { w: n.size.width, h: n.size.height };
    const et = etVan(profielId, elementVan(profielId, n.elementId)?.elementType);
    // Zonder canvas (MCP): vaste vormen zoals een actor zijn ongeveer 64×70 (figuur + naam).
    return et?.container ? { w: CONTAINER.breedte, h: CONTAINER.hoogte } : et?.vast ? { w: 64, h: 70 } : { w: STANDAARD.breedte, h: STANDAARD.hoogte };
  };
  const nestel = (profielId, diagram) => {
    const nodes = (diagram.nodes || []).map((n) => ({ ...n, position: { ...n.position } }));
    const opId = new Map();
    for (const n of nodes) if (!opId.has(n.elementId)) opId.set(n.elementId, n);
    const perContainer = new Map();
    for (const [lid, c] of groepVan) {
      if (!opId.has(lid) || !opId.has(c) || !elementVan(profielId, lid) || !elementVan(profielId, c)) continue;
      if (!perContainer.has(c)) perContainer.set(c, []);
      perContainer.get(c).push(lid);
    }
    let veranderd = false;
    for (const [c, lids] of perContainer) {
      const cn = opId.get(c);
      const cm = maatVan(profielId, cn);
      const binnen = (n) => {
        const m = maatVan(profielId, n);
        return n.position.x >= cn.position.x && n.position.y >= cn.position.y && n.position.x + m.w <= cn.position.x + cm.w && n.position.y + m.h <= cn.position.y + cm.h;
      };
      const buiten = lids.map((id) => opId.get(id)).filter((n) => !binnen(n));
      if (!buiten.length) continue;
      const erin = nodes.filter((n) => n !== cn && binnen(n));
      let y = Math.max(cn.position.y + 50, ...erin.map((n) => n.position.y + maatVan(profielId, n).h + 16));
      const x = cn.position.x + 24;
      let rechts = cn.position.x + cm.w, onder = cn.position.y + cm.h;
      for (const n of buiten) {
        const m = maatVan(profielId, n);
        n.position = { x: Math.round(x), y: Math.round(y) };
        y += m.h + 16;
        rechts = Math.max(rechts, x + m.w + 24);
        onder = Math.max(onder, n.position.y + m.h + 24);
      }
      cn.size = { width: Math.round(rechts - cn.position.x), height: Math.round(onder - cn.position.y) };
      veranderd = true;
    }
    return veranderd ? nodes : null;
  };
  if (groepVan.size) {
    const profielIds = new Set([...Object.keys(profielen), ...(plan.leden || []).map((l) => l.profielId)]);
    for (const profielId of profielIds) {
      const kandidaten = { ...(huidig(profielId).diagrams || {}), ...bij(profielId).diagrams };
      for (const diagram of Object.values(kandidaten)) {
        const nodes = nestel(profielId, diagram);
        if (!nodes) continue;
        bij(profielId).diagrams[diagram.id] = { ...diagram, nodes };
        if (!openen.some((o) => o.profielId === profielId && o.diagramId === diagram.id)) openen.push({ profielId, diagramId: diagram.id });
      }
    }
  }

  // ── 5b. Opstelling (melding #11: "lijn alles horizontaal uit") ──
  // Zelfde rekenwerk als de werkbalk Uitlijnen; een container neemt zijn leden mee (tenzij die
  // zelf meedoen). "automatisch" = kolommen-opstelling over het hele diagram.
  const uitgelijnd = new Set();
  const ledenVan = (profielId) => {
    const m = new Map();
    for (const e of Object.values({ ...huidig(profielId).elements, ...bij(profielId).elements })) {
      if (!e?.source) continue;
      const ct = etVan(profielId, elementVan(profielId, e.source)?.elementType);
      if (ct?.container && ct.container === e.elementType) {
        if (!m.has(e.source)) m.set(e.source, []);
        m.get(e.source).push(e.target);
      }
    }
    return m;
  };
  for (const o of plan.opstelling || []) {
    const d = diagramId.get(o.diagram) || (plan.diagrammen.find((x) => x.sleutel === o.diagram) && diagramId.get(o.diagram));
    if (!d) continue;
    const diagram = bij(d.profielId).diagrams[d.id] || huidig(d.profielId).diagrams?.[d.id];
    if (!diagram) continue;
    const nodes = (diagram.nodes || []).map((n) => ({ ...n, position: { ...n.position } }));
    const opId = new Map();
    // Rand-elementen (punten op een levenslijn) staan relatief aan hun gastheer: ze doen niet zelf mee.
    for (const n of nodes) if (!opId.has(n.elementId) && elementVan(d.profielId, n.elementId) && !elementVan(d.profielId, n.elementId).source && !elementVan(d.profielId, n.elementId).data?.randVan) opId.set(n.elementId, n);
    const leden = ledenVan(d.profielId);
    // "Alles" bij verdelen: zonder de leden van een container die ook meedoet — die schuiven met
    // hem mee (anders verdeel je een kader en zijn inhoud naast elkaar). Bij uitlijnen doen ze
    // wel mee: dan komt een lid op dezelfde lijn, midden in zijn kader.
    const lidVanIets = new Set([...leden].filter(([c]) => opId.has(c)).flatMap(([, ls]) => ls));
    const verdelen = o.modus.startsWith("distribute");
    const gekozen = o.elementen.length ? o.elementen.map(ref).filter((id) => opId.has(id)) : [...opId.keys()].filter((id) => !verdelen || !lidVanIets.has(id));
    const item = (id) => { const n = opId.get(id), m = maatVan(d.profielId, n); return { id, x: n.position.x, y: n.position.y, width: m.w, height: m.h }; };
    let posities = {};
    if (o.modus.startsWith("layout:")) {
      // Een layout van het profiel (bv. hierarchisch), met dezelfde invoer als op het canvas.
      const strategie = (layouts(d.profielId) || []).find((l) => `layout:${l.id}` === o.modus);
      if (!strategie?.run) { nietUitgevoerd.push(`Layout "${o.actie}" is hier niet beschikbaar; diagram niet opgesteld.`); continue; }
      const alle = { ...huidig(d.profielId).elements, ...bij(d.profielId).elements };
      const flowNodes = [...opId.keys()].map((id) => {
        const it = item(id);
        return { id, type: elementVan(d.profielId, id)?.elementType, position: { x: it.x, y: it.y }, measured: { width: it.width, height: it.height }, data: elementVan(d.profielId, id)?.data || {} };
      });
      const flowEdges = Object.values(alle).filter((x) => x.source && opId.has(x.source) && opId.has(x.target)).map((x) => ({ id: x.id, source: x.source, target: x.target, data: { connectorId: x.id } }));
      const uit = strategie.run({ flowNodes, flowEdges, selectieIds: o.elementen.length ? gekozen : null, elements: alle, diagram });
      // Map, record, of {posities, maten} (de algemene layout laat containers meegroeien).
      const pos = uit instanceof Map ? uit : uit?.posities ? Object.entries(uit.posities) : Object.entries(uit || {});
      for (const [id, p] of pos) if (opId.has(id) && p) posities[id] = { x: p.x, y: p.y };
      for (const [id, m] of Object.entries((!(uit instanceof Map) && uit?.maten) || {})) if (opId.has(id)) opId.get(id).size = { width: m.width, height: m.height };
    } else if (o.modus === "automatisch") {
      const groep = new Map();
      for (const [c, ls] of leden) for (const l of ls) if (opId.has(c) && opId.has(l)) groep.set(l, c);
      const plekken = legUit({
        knopen: [...opId.keys()].map((id) => ({ id, groep: groep.get(id) ?? null, container: !!etVan(d.profielId, elementVan(d.profielId, id)?.elementType)?.container, breedte: item(id).width, hoogte: item(id).height })),
        verbindingen: Object.values({ ...huidig(d.profielId).elements, ...bij(d.profielId).elements }).filter((x) => x.source && opId.has(x.source) && opId.has(x.target)).map((x) => ({ bron: x.source, doel: x.target })),
      });
      for (const [id, p] of plekken) posities[id] = { x: p.x, y: p.y };
      for (const [id, p] of plekken) if (etVan(d.profielId, elementVan(d.profielId, id)?.elementType)?.container) opId.get(id).size = { width: Math.round(p.breedte), height: Math.round(p.hoogte) };
    } else {
      posities = berekenUitlijning(o.modus, gekozen.map(item));
      // Op één rij of in één kolom: wat dan over elkaar valt, schuift uit elkaar (16-12). Nieuwe
      // elementen beginnen in één kolom; alleen de middens uitlijnen legde ze op één plek.
      if (o.modus === "center-v" || o.modus === "center-h") {
        const as = o.modus === "center-v" ? "x" : "y";
        // Een lid ligt binnen zijn container: dat is geen overlap, dat blijft zo.
        const binnen = new Set(gekozen.flatMap((c) => leden.get(c) || []));
        const na = gekozen.filter((id) => !binnen.has(id)).map((id) => ({ ...item(id), ...(posities[id] || {}) }));
        for (const [id, p] of Object.entries(spreidOverlap(na, as))) posities[id] = p;
      }
      // Leden van een verschoven container schuiven mee (als ze zelf niet meedoen).
      for (const [id, p] of Object.entries({ ...posities })) {
        const n = opId.get(id);
        const dx = p.x - n.position.x, dy = p.y - n.position.y;
        for (const l of leden.get(id) || []) if (opId.has(l) && !gekozen.includes(l) && !posities[l]) posities[l] = { x: opId.get(l).position.x + dx, y: opId.get(l).position.y + dy };
      }
    }
    if (!Object.keys(posities).length) continue;
    for (const [id, p] of Object.entries(posities)) opId.get(id).position = { x: Math.round(p.x), y: Math.round(p.y) };
    bij(d.profielId).diagrams[d.id] = { ...diagram, nodes };
    uitgelijnd.add(`${d.profielId}::${d.id}`);
    if (!openen.some((x) => x.profielId === d.profielId && x.diagramId === d.id)) openen.push({ profielId: d.profielId, diagramId: d.id });
  }

  const verplaatst = new Set();
  // ── 5c. Posities (18-10): een element naar x/y, of naast een ander element. Leden van een
  // container schuiven mee. Na de opstelling, zodat "naast" de nieuwe plek van de buur ziet.
  for (const p of plan.posities || []) {
    const d = diagramId.get(p.diagram);
    if (!d) continue;
    const diagram = bij(d.profielId).diagrams[d.id] || huidig(d.profielId).diagrams?.[d.id];
    if (!diagram) continue;
    const nodes = (diagram.nodes || []).map((n) => ({ ...n, position: { ...n.position } }));
    const knoop = (id) => nodes.find((n) => n.elementId === id);
    const n = knoop(ref(p.element));
    if (!n) { nietUitgevoerd.push(`${p.element.id || p.element.nieuw} staat niet op het diagram; niet verplaatst.`); continue; }
    let doel;
    if (p.naast) {
      const b = knoop(ref(p.naast));
      if (!b) { nietUitgevoerd.push(`${p.naast.id || p.naast.nieuw} staat niet op het diagram; niet verplaatst.`); continue; }
      const m = maatVan(d.profielId, n), mb = maatVan(d.profielId, b);
      const midX = b.position.x + mb.w / 2 - m.w / 2, midY = b.position.y + mb.h / 2 - m.h / 2;
      doel =
        p.kant === "links" ? { x: b.position.x - p.afstand - m.w, y: midY }
        : p.kant === "onder" ? { x: midX, y: b.position.y + mb.h + p.afstand }
        : p.kant === "boven" ? { x: midX, y: b.position.y - p.afstand - m.h }
        : { x: b.position.x + mb.w + p.afstand, y: midY };
    } else {
      doel = { x: p.x, y: p.y };
    }
    const dx = Math.round(doel.x) - n.position.x, dy = Math.round(doel.y) - n.position.y;
    if (!dx && !dy) continue;
    const leden = ledenVan(d.profielId);
    const schuif = new Set([n.elementId]);
    const loop = (id) => { for (const l of leden.get(id) || []) if (!schuif.has(l)) { schuif.add(l); loop(l); } };
    loop(n.elementId);
    for (const k of nodes) if (schuif.has(k.elementId)) k.position = { x: k.position.x + dx, y: k.position.y + dy };
    verplaatst.add(`${d.profielId}::${n.elementId}`);
    bij(d.profielId).diagrams[d.id] = { ...diagram, nodes };
    if (!openen.some((x) => x.profielId === d.profielId && x.diagramId === d.id)) openen.push({ profielId: d.profielId, diagramId: d.id });
  }

  // ── 5d. Lijnen (07-11): vorm, boomstijl, vaste uiteinden van bestaande relaties op een diagram
  // (diagram.lijnen, zoals het rechtsklikmenu van het canvas; diagramcore/model/lijnvorm.js). Bij
  // `ouder` al zijn kinderen; een generalisatie (naarOuder) heeft de ouder aan het doel.
  let nLijnen = 0;
  for (const l of plan.lijnen || []) {
    const d = diagramId.get(l.diagram);
    if (!d) continue;
    const diagram = bij(d.profielId).diagrams[d.id] || huidig(d.profielId).diagrams?.[d.id];
    if (!diagram) continue;
    const alle = { ...huidig(d.profielId).elements, ...bij(d.profielId).elements };
    const naarOuder = (type) => !!taal.get(d.profielId)?.connectoren?.find((c) => c.id === type)?.naarOuder;
    const doelen = l.relatie
      ? (alle[l.relatie]?.source ? [alle[l.relatie]] : [])
      : boomKinderen(alle, ref(l.ouder), () => true, naarOuder);
    if (!doelen.length) {
      nietUitgevoerd.push(l.relatie ? `Relatie ${l.relatie} bestaat niet; lijn niet gewijzigd.` : `${l.ouder?.id || l.ouder?.nieuw} heeft geen kinderen; geen lijnen gewijzigd.`);
      continue;
    }
    const lijnen = { ...(diagram.lijnen || {}) };
    for (const c of doelen) {
      const patch = l.boom ? boomLijn(l.boom, naarOuder(c.elementType)) : l.vorm ? { ...stijlLijn(l.vorm), knikken: [] } : {};
      if (l.bron) patch.sourceHandle = l.bron === "auto" ? null : `source-${ZIJDE[l.bron]}`;
      if (l.doel) patch.targetHandle = l.doel === "auto" ? null : `target-${ZIJDE[l.doel]}`;
      lijnen[c.id] = { ...(lijnen[c.id] || {}), ...patch };
    }
    nLijnen += doelen.length;
    bij(d.profielId).diagrams[d.id] = { ...diagram, lijnen };
    if (!openen.some((x) => x.profielId === d.profielId && x.diagramId === d.id)) openen.push({ profielId: d.profielId, diagramId: d.id });
  }

  // ── 5d2. Na verplaatsen (10-12): heeft het profiel de hook `naVerplaatsen` (Schakeling legt
  // daarin de draden opnieuw), dan loopt die hier over de knopen die de opstelling of `posities`
  // op een bestaand diagram verplaatste, zoals op het canvas na slepen. ──
  for (const [profielId, p] of Object.entries(profielen)) {
    const desc = descriptor(profielId);
    if (typeof desc?.hooks?.naVerplaatsen !== "function") continue;
    for (const d of Object.values(p.diagrams)) {
      const oud = huidig(profielId).diagrams?.[d.id];
      if (!oud) continue; // een nieuw diagram: daar is geplaatst, niet verplaatst
      const plekVoor = new Map((oud.nodes || []).map((n) => [voorkomenId(n), n.position]));
      const voorkomens = (d.nodes || [])
        .filter((n) => plekVoor.has(voorkomenId(n)) && (plekVoor.get(voorkomenId(n))?.x !== n.position?.x || plekVoor.get(voorkomenId(n))?.y !== n.position?.y))
        .map((n) => ({ nodeId: voorkomenId(n), elementId: n.elementId }));
      if (!voorkomens.length) continue;
      const voor = { elements: { ...huidig(profielId).elements, ...p.elements }, diagrams: { ...huidig(profielId).diagrams, ...p.diagrams } };
      const na = voerNaVerplaatsenUit(desc, { ...voor, diagramId: d.id, voorkomens });
      if (na.fout) { nietUitgevoerd.push(`De lijnen op "${d.naam || d.id}" zijn na het verplaatsen niet bijgewerkt: ${na.fout}.`); continue; }
      const v = standVerschil(voor, na);
      Object.assign(p.elements, v.elements.zet);
      Object.assign(p.diagrams, v.diagrams.zet);
    }
  }

  // ── 5e. Handelingen van de taal (10-12): de code van het profiel op een tijdelijke store, na
  // al het andere op het diagram (een handeling als "draden opnieuw leggen" ziet dan de nieuwe
  // plekken). Het verschil met de stand ervoor wordt deel van deze wijziging. ──
  const handelingWis = {}; // profielId → ids
  const handelingEffect = [];
  for (const [index, h] of (plan.handelingen || []).entries()) {
    const d = diagramId.get(h.diagram);
    if (!d) continue;
    const wat = `Handeling "${h.label || h.actie}"`;
    const desc = descriptor(d.profielId);
    if (!desc) { nietUitgevoerd.push(`${wat} kan hier niet draaien (de code van de taal is niet geladen).`); continue; }
    const weg = new Set(handelingWis[d.profielId] || []);
    const voor = {
      elements: Object.fromEntries(Object.entries({ ...huidig(d.profielId).elements, ...bij(d.profielId).elements }).filter(([id]) => !weg.has(id))),
      diagrams: { ...huidig(d.profielId).diagrams, ...bij(d.profielId).diagrams },
    };
    const elementIds = h.elementen.map(ref).filter(Boolean);
    if (h.elementen.length && !elementIds.length) continue;
    const na = voerHandelingUit(desc, h.actie, { ...voor, diagramId: d.id, elementIds });
    if (na.fout) { nietUitgevoerd.push(`${wat} is niet uitgevoerd: ${na.fout}.`); continue; }
    for (const id of na.overgeslagen) nietUitgevoerd.push(`${wat}: ${elementVan(d.profielId, id)?.naam || id} staat niet op het diagram of kent de handeling niet; overgeslagen.`);
    const v = standVerschil(voor, na);
    Object.assign(bij(d.profielId).elements, v.elements.zet);
    Object.assign(bij(d.profielId).diagrams, v.diagrams.zet);
    for (const id of v.elements.wis) { delete bij(d.profielId).elements[id]; (handelingWis[d.profielId] ||= []).push(id); }
    const nEl = Object.keys(v.elements.zet).length, nDi = Object.keys(v.diagrams.zet).length, nWeg = v.elements.wis.length;
    handelingEffect.push({ index, actie: h.actie, label: h.label || h.actie, diagram: d.id, elementen: nEl, diagrammen: nDi, weg: nWeg, ...(nEl || nDi || nWeg ? {} : { nietsVeranderd: true }) });
    if ((nEl || nDi || nWeg) && !openen.some((x) => x.profielId === d.profielId && x.diagramId === d.id)) openen.push({ profielId: d.profielId, diagramId: d.id });
  }

  for (const [, d] of diagramId) {
    if (d.nieuw) plaatsing[`${d.profielId}::${d.id}`] = d.map ?? mapId;
    if (d.nieuw && !openen.some((o) => o.diagramId === d.id && o.profielId === d.profielId)) openen.push({ profielId: d.profielId, diagramId: d.id });
  }

  // ── 5f. De projectboom (11-12): mappen maken, hernoemen, verschuiven; bestaande elementen en
  // diagrammen in een map zetten. In volgorde: een map die eerder in dit plan ontstaat, kan
  // daarna meteen doel zijn. ──
  const mapPatches = {}; // map-id → de map zoals ze wordt (hernoemd of verschoven)
  let nBoom = 0;
  const kinderenVan = (ouderId) => Object.values(alleMappen).filter((m) => (m.ouderId || null) === (ouderId || null));
  const kindMetNaam = (ouderId, naam) => kinderenVan(ouderId).find((m) => String(m.naam).toLowerCase() === String(naam).toLowerCase()) || null;
  /** Een map op id of pad: "/A/B" vanaf de hoofdmap, "A/B" vanaf de huidige map (anders de hoofdmap). "/" = de hoofdmap (null). */
  const zoekMap = (ref) => {
    const r = String(ref ?? "").trim();
    if (!r || r === "/") return { id: null };
    if (alleMappen[r]) return { id: r };
    const volg = (start, delen) => {
      let id = start;
      for (const deel of delen) {
        const m = kindMetNaam(id, deel);
        if (!m) return undefined;
        id = m.id;
      }
      return id;
    };
    const delen = r.replace(/^\/+/, "").split("/").map((d) => d.trim()).filter(Boolean);
    const gevonden = r.startsWith("/") ? volg(null, delen) : volg(mapId, delen) ?? volg(null, delen);
    return gevonden === undefined ? null : { id: gevonden };
  };
  const padVan = (id) => {
    const delen = [];
    for (let x = id, i = 0; x && alleMappen[x] && i < 50; x = alleMappen[x].ouderId, i++) delen.unshift(alleMappen[x].naam);
    return delen.length ? delen.join("/") : "(hoofdmap)";
  };
  const isOnder = (id, ouder) => {
    for (let x = ouder, i = 0; x && i < 50; x = alleMappen[x]?.ouderId, i++) if (x === id) return true;
    return false;
  };
  for (const b of plan.boom || []) {
    if (b.soort === "maak") {
      const basis = b.in ? zoekMap(b.in) : { id: mapId };
      if (!basis) { nietUitgevoerd.push(`Map "${b.in}" bestaat niet; "${b.pad}" niet gemaakt.`); continue; }
      let ouder = basis.id;
      let nieuw = 0;
      for (const deel of b.pad.replace(/^\/+/, "").split("/").map((d) => d.trim()).filter(Boolean)) {
        const al = kindMetNaam(ouder, deel);
        if (al) { ouder = al.id; continue; }
        const id = `map_${nu}_${prefix}${mappen.length + 1}`;
        const m = { id, naam: deel, ouderId: ouder || null };
        mappen.push(m);
        alleMappen[id] = m;
        ouder = id;
        nieuw += 1;
      }
      if (!nieuw) nietUitgevoerd.push(`Map "${b.pad}" bestond al; niets gemaakt.`);
      continue;
    }
    if (b.soort === "hernoem" || b.soort === "verschuif") {
      const m = zoekMap(b.map);
      if (!m?.id) { nietUitgevoerd.push(`Map "${b.map}" bestaat niet; niet ${b.soort === "hernoem" ? "hernoemd" : "verschoven"}.`); continue; }
      const map = alleMappen[m.id];
      if (b.soort === "hernoem") {
        if (map.naam === b.naam) continue;
        if (kindMetNaam(map.ouderId, b.naam)) { nietUitgevoerd.push(`Naast "${map.naam}" staat al een map "${b.naam}"; niet hernoemd.`); continue; }
        alleMappen[m.id] = { ...map, naam: b.naam };
      } else {
        const doel = zoekMap(b.naar);
        if (!doel) { nietUitgevoerd.push(`Map "${b.naar}" bestaat niet; "${map.naam}" niet verschoven.`); continue; }
        if (doel.id === m.id || isOnder(m.id, doel.id)) { nietUitgevoerd.push(`"${map.naam}" kan niet onder zichzelf of een eigen submap; niet verschoven.`); continue; }
        if ((map.ouderId || null) === (doel.id || null)) continue;
        if (kindMetNaam(doel.id, map.naam)) { nietUitgevoerd.push(`In ${padVan(doel.id)} staat al een map "${map.naam}"; niet verschoven.`); continue; }
        alleMappen[m.id] = { ...map, ouderId: doel.id || null };
      }
      // Een map die in dit plan nieuw is, gaat met de nieuwe stand mee in `mappen`; een bestaande als patch.
      const i = mappen.findIndex((x) => x.id === m.id);
      if (i >= 0) mappen[i] = { ...alleMappen[m.id] };
      else mapPatches[m.id] = alleMappen[m.id];
      nBoom += 1;
      continue;
    }
    if (b.soort === "zet") {
      const doel = zoekMap(b.in);
      if (!doel) { nietUitgevoerd.push(`Map "${b.in}" bestaat niet; "${b.id}" niet verplaatst.`); continue; }
      // `taal::id`, of een id dat maar één keer voorkomt; bij meer geen gok (17-12).
      const past = [];
      let relatie = false;
      for (const [profielId, p] of Object.entries(stand.profielen || {})) {
        const id = b.id.startsWith(`${profielId}::`) ? b.id.slice(profielId.length + 2) : b.id;
        const el = profielen[profielId]?.elements[id] || p.elements?.[id];
        if (el?.source) relatie = true;
        else if (el) past.push({ sleutel: `el::${profielId}::${id}`, als: `${profielId}::${id}` });
        else if (profielen[profielId]?.diagrams[id] || p.diagrams?.[id]) past.push({ sleutel: `${profielId}::${id}`, als: `${profielId}::${id}` });
      }
      if (past.length > 1) { nietUitgevoerd.push(`"${b.id}" bestaat in meer talen; niet verplaatst. Schrijf ${past.map((x) => x.als).join(" of ")}.`); continue; }
      if (!past.length && relatie) { nietUitgevoerd.push(`"${b.id}" is een relatie; een relatie staat niet in de boom.`); continue; }
      const sleutel = past[0]?.sleutel;
      if (!sleutel) { nietUitgevoerd.push(`"${b.id}" is geen bestaand element of diagram (in de talen van deze opdracht); niet verplaatst.`); continue; }
      if ((stand.plaatsing?.[sleutel] ?? null) === (doel.id || null) && !(sleutel in plaatsing)) continue;
      plaatsing[sleutel] = doel.id || null;
      nBoom += 1;
    }
  }

  // ── 6. Kruisverbanden ──
  const verbandOvergeslagen = []; // index in plan.verbanden: niet gelegd, de reden staat in nietUitgevoerd
  // Een veld zonder uuid krijgt er een als er een verband op komt (veldUuid.js). Een bestaand element
  // dat verder niet wijzigt gaat apart mee, zonder stempel: het is geen inhoudelijke wijziging.
  const uuidPatches = {}; // profielId → {id: element}
  const geefVeldUuid = (r) => {
    const el = uuidPatches[r.profielId]?.[r.elementId] || elementVan(r.profielId, r.elementId);
    if (r.deel.soort !== "veld" || delenVan(el).some((d) => d.soort === "veld" && d.id === r.deel.id && d.uuid)) return;
    const met = metVeldUuid(el, r.deel.naam, stam);
    if (!met) {
      // Al eerder in dit plan een uuid gekregen (een tweede verwijzing naar hetzelfde veld).
      const al = delenVan(el).find((d) => d.soort === "veld" && d.uuid && d.naam === r.deel.naam);
      if (al) r.deel = { ...r.deel, id: al.id };
      return;
    }
    if (bij(r.profielId).elements[r.elementId]) bij(r.profielId).elements[r.elementId] = met.element;
    else (uuidPatches[r.profielId] ||= {})[r.elementId] = met.element;
    r.deel = { ...r.deel, id: met.uuid };
  };
  const links = plan.verbanden
    .map((v, i) => {
      const rij = { profielId: v.vanProfiel, elementId: ref(v.van) };
      const kolom = { profielId: v.naarProfiel, elementId: ref(v.naar) };
      if (!rij.elementId || !kolom.elementId) return null;
      // Op een deel (17-12): klopt dat niet, dan geen verband op het hele element in de plaats.
      for (const [r, opgave] of [[rij, v.vanDeel], [kolom, v.naarDeel]]) {
        if (!opgave) continue;
        const g = vindDeel(elementVan(r.profielId, r.elementId), opgave);
        if ("fout" in g) { nietUitgevoerd.push(`Verband "${v.soort}" niet gelegd: ${g.fout}.`); verbandOvergeslagen.push(i); return null; }
        r.deel = g.deel;
      }
      for (const r of [rij, kolom]) if (r.deel) geefVeldUuid(r);
      return { id: linkIdVan(rij, kolom), rij, kolom, soort: v.soort, omgekeerd: false };
    })
    .filter(Boolean);

  // ── 6b. Eigenschappen die naar een element, veld of diagram wijzen (eigenschapWaarde.js), in de
  // vorm waarin de Studio ze bewaart. Na de elementen en velden van dit plan, want die mogen ook. ──
  const verwijsEffect = []; // {profielId, id, naam, key, naar}
  const verwijzers = [
    ...plan.elementen.map((e) => ({ profielId: e.profielId, id: idVan.get(e.sleutel), naam: e.naam || e.type, verwijs: e.verwijs })),
    ...(plan.eigenschapZet || []).map((z) => ({ profielId: z.profielId, id: z.id, naam: z.naam || z.id, verwijs: z.verwijs })),
    ...plan.connectoren.map((c, i) => ({ profielId: c.profielId, id: connectorIds[i], naam: c.naam || c.type, verwijs: c.verwijs })),
  ].filter((x) => x.id && x.verwijs?.length);
  if (verwijzers.length) {
    const alles = {};
    for (const pid of new Set([...Object.keys(stand.profielen || {}), ...Object.keys(profielen)])) {
      alles[pid] = { elements: { ...huidig(pid).elements, ...(uuidPatches[pid] || {}), ...profielen[pid]?.elements }, diagrams: { ...huidig(pid).diagrams, ...profielen[pid]?.diagrams } };
    }
    const zoek = {
      profielen: alles,
      sleutel: (s) => { const e = plan.elementen.find((x) => x.sleutel === s); return e ? { profielId: e.profielId, id: idVan.get(s) } : null; },
      diagramSleutel: (s) => { const d = diagramId.get(s); return d ? { profielId: d.profielId, id: d.id } : null; },
      aardVan,
    };
    for (const x of verwijzers) {
      for (const { key, opgave, regel } of x.verwijs) {
        const naar = zoekVerwijzing(opgave, regel, zoek);
        if ("fout" in naar) { nietUitgevoerd.push(`${x.naam}: ${key} niet gezet: ${naar.fout}.`); continue; }
        let waarde = /** @type {any} */ (naar);
        if (naar.veldNaam) {
          // Het veld krijgt een uuid als het die nog niet had: dat is de blijvende binding.
          const r = { profielId: naar.profielId, elementId: naar.elementId, deel: { soort: "veld", id: naar.uuid || naar.veldNaam, naam: naar.veldNaam } };
          geefVeldUuid(r);
          waarde = { profielId: naar.profielId, elementId: naar.elementId, veldNaam: naar.veldNaam, ...(r.deel.id !== naar.veldNaam ? { uuid: r.deel.id } : {}) };
        } else if (naar.diagramId && naar.profielId === x.profielId) {
          waarde = naar.diagramId; // binnen de eigen taal een kale id, zoals de kiezer in de Studio
        }
        const el = profielen[x.profielId]?.elements[x.id] || uuidPatches[x.profielId]?.[x.id] || elementVan(x.profielId, x.id);
        if (!el) continue;
        if (uuidPatches[x.profielId]) delete uuidPatches[x.profielId][x.id];
        bij(x.profielId).elements[x.id] = { ...el, data: { ...(el.data || {}), [key]: waarde } };
        const doel = alles[naar.profielId]?.elements?.[naar.elementId] || alles[naar.profielId]?.diagrams?.[naar.diagramId];
        verwijsEffect.push({ profielId: x.profielId, id: x.id, naam: x.naam, key, naar: `${doel?.naam || naar.elementId || naar.diagramId}${naar.veldNaam ? `.${naar.veldNaam}` : ""}` });
      }
    }
    for (const pid of Object.keys(uuidPatches)) if (!Object.keys(uuidPatches[pid]).length) delete uuidPatches[pid];
  }

  // ── 7. Weghalen (AI-2 stap 2): een element met zijn connectoren uit het model en van alle
  // diagrammen (knopen en lijndata), en uit de boom; een relatie alleen zelf. ──
  const wis = {}; // profielId → ids
  for (const [pid, ids] of Object.entries(handelingWis)) wis[pid] = [...ids];
  const plaatsingWis = [];
  for (const v of plan.verwijderen || []) {
    const alle = { ...huidig(v.profielId).elements, ...bij(v.profielId).elements };
    const ids = new Set([v.id]);
    if (v.soort === "element") {
      for (const e of Object.values(alle)) if (e?.source && (e.source === v.id || e.target === v.id)) ids.add(e.id);
      plaatsingWis.push(`el::${v.profielId}::${v.id}`);
    }
    (wis[v.profielId] ||= []).push(...ids);
    for (const id of ids) delete bij(v.profielId).elements[id];
    const diagrams = { ...huidig(v.profielId).diagrams, ...bij(v.profielId).diagrams };
    for (const d of Object.values(diagrams)) {
      const nodes = (d.nodes || []).filter((n) => !ids.has(n.elementId));
      const lijnen = d.lijnen ? Object.fromEntries(Object.entries(d.lijnen).filter(([k]) => !ids.has(k))) : null;
      const lijnenWeg = lijnen && Object.keys(lijnen).length !== Object.keys(d.lijnen).length;
      if (nodes.length !== (d.nodes || []).length || lijnenWeg) bij(v.profielId).diagrams[d.id] = { ...d, nodes, ...(lijnen ? { lijnen } : {}) };
    }
  }

  // ── 8. Processen: wijst een taak een beslissing aan, gebruiken de condities haar uitkomst goed, en
  // zijn de vaste procesvariabelen te lezen (naam=waarde)?
  // Na alles, want de taak, de conditie en de tabel kunnen in hetzelfde plan zitten. Een verkeerde
  // conditie uit dit plan wordt niet gezet; wat er al stond blijft staan en wordt gemeld. ──
  const letOp = [...veldenLetOp];
  const nieuw = (p) => { const uit = { ...huidig(p).elements, ...profielen[p]?.elements }; for (const id of wis[p] || []) delete uit[id]; return uit; };
  const alleTalen = [...new Set([...Object.keys(stand.profielen || {}), ...Object.keys(profielen)])];
  const vanSoort = (soort) => alleTalen.filter((p) => taal.get(p)?.diagramTypeId === soort).map(nieuw);
  // De herkomst van invoergegevens (DMN, 18-12): opgave, oordeel of register, en compleet.
  for (const pid of Object.keys(profielen)) {
    if (taal.get(pid)?.diagramTypeId === "dmn-drd") letOp.push(...controleerHerkomst({ oud: huidig(pid).elements || {}, elementen: nieuw(pid) }));
  }
  for (const pid of Object.keys(profielen)) {
    if (taal.get(pid)?.diagramTypeId !== "bpmn-motor") continue;
    const r = controleerProces({
      oud: huidig(pid).elements || {},
      elementen: nieuw(pid),
      diagrammen: Object.values({ ...huidig(pid).diagrams, ...profielen[pid].diagrams }),
      beslissingen: alleTalen.flatMap((p) => Object.values(nieuw(p)).filter((e) => e?.elementType === "decision")),
      dmn: vanSoort("dmn-drd"),
      formulieren: vanSoort("formulier"),
    });
    letOp.push(...r.letOp);
    nietUitgevoerd.push(...r.nietGezet.map((x) => x.melding));
    for (const { id, sleutel } of r.nietGezet) {
      const el = profielen[pid].elements[id];
      const { [sleutel]: _weg, ...data } = el.data || {};
      const oud = huidig(pid).elements?.[id]?.data?.[sleutel];
      profielen[pid].elements[id] = { ...el, data: oud === undefined ? data : { ...data, [sleutel]: oud } };
    }
  }

  // ── Samenvatting ──
  const nEl = plan.elementen.length;
  const nRel = plan.connectoren.length;
  const nDia = [...diagramId.values()].filter((d) => d.nieuw).length;
  const delen = [];
  if (mappen.length) delen.push(`${mappen.length} map${mappen.length === 1 ? "" : "pen"}`);
  if (nDia) delen.push(`${nDia} diagram${nDia === 1 ? "" : "men"}`);
  if (nEl) delen.push(`${nEl} element${nEl === 1 ? "" : "en"}`);
  if (nRel) delen.push(`${nRel} relatie${nRel === 1 ? "" : "s"}`);
  if (plan.hernoemd.length) delen.push(`${plan.hernoemd.length} hernoemd`);
  // Alleen wat echt gezet is: een verwijzing die niets aanwijst telt niet mee.
  const nEig = (plan.eigenschapZet || []).filter((z) => Object.keys(z.data).length || verwijsEffect.some((v) => v.profielId === z.profielId && v.id === z.id)).length;
  if (nEig) delen.push(`eigenschappen van ${nEig} element${nEig === 1 ? "" : "en"}`);
  if (plan.diagramHernoemd?.length) delen.push(`${plan.diagramHernoemd.length} diagram${plan.diagramHernoemd.length === 1 ? "" : "men"} hernoemd`);
  if (nVerwijzingen) delen.push(`${nVerwijzingen} doorklik${nVerwijzingen === 1 ? "" : "ken"}`);
  if (nVelden) delen.push(`${nVelden} veld${nVelden === 1 ? "" : "en"}`);
  if (nVeldenGewijzigd) delen.push(`${nVeldenGewijzigd} veld${nVeldenGewijzigd === 1 ? "" : "en"} gewijzigd`);
  if (nVeldenWeg) delen.push(`${nVeldenWeg} veld${nVeldenWeg === 1 ? "" : "en"} weggehaald`);
  if (plan.leden?.length) delen.push(`${plan.leden.length} in een container gezet`);
  if (uitgelijnd.size) delen.push(`${uitgelijnd.size === 1 ? "diagram" : `${uitgelijnd.size} diagrammen`} opnieuw opgesteld`);
  if (links.length) delen.push(`${links.length} verband${links.length === 1 ? "" : "en"}`);
  if (plan.verwijderen?.length) delen.push(`${plan.verwijderen.length} weggehaald`);
  if (verplaatst.size) delen.push(`${verplaatst.size} verplaatst`);
  if (nLijnen) delen.push(`${nLijnen} lijn${nLijnen === 1 ? "" : "en"} gewijzigd`);
  const nHandelingen = handelingEffect.filter((h) => !h.nietsVeranderd).length;
  if (nHandelingen) delen.push(`${nHandelingen} handeling${nHandelingen === 1 ? "" : "en"} uitgevoerd`);
  if (nBoom) delen.push(`${nBoom} wijziging${nBoom === 1 ? "" : "en"} in de boom`);

  return {
    mappen,
    profielen,
    plaatsing,
    links,
    verbandOvergeslagen,
    uuidPatches,
    openen,
    zonderDiagram,
    wis,
    plaatsingWis,
    nietUitgevoerd,
    letOp,
    letOpInfo,
    veldenEffect,
    verwijsEffect,
    handelingEffect,
    mapPatches,
    samenvatting: delen.length ? delen.join(", ") : "geen wijzigingen",
  };
}

/**
 * De wijziging als projectsync-operaties (zelfde vorm als de Studio ze verstuurt; zie
 * studio/sync/operaties.js). Alleen ops die hun ids meedragen, zodat elke client precies
 * hetzelfde toepast; patchElementen/patchDiagrammen gooien bij het naspelen nooit.
 * Het is een handeling (Stempel, 12-12-2026): de patch-ops krijgen `handeling: true`, zodat
 * elke Studio er de stempel uit de kop van de server bij zet.
 */
export function naarOps(w) {
  const ops = [];
  for (const m of w.mappen) ops.push({ store: "structuur", op: "nieuweMap", args: [m.naam, m.ouderId, m.id] });
  // Bestaande mappen hernoemd of verschoven (boom, 11-12): de hele map, zoals de Studio het ook stuurt.
  if (Object.keys(w.mapPatches || {}).length) ops.push({ store: "structuur", op: "patchStructuur", args: [{ zetMappen: w.mapPatches }] });
  const wis = w.wis || {};
  for (const profielId of new Set([...Object.keys(w.profielen), ...Object.keys(wis)])) {
    const p = w.profielen[profielId] || { elements: {}, diagrams: {} };
    const weg = wis[profielId] || [];
    // Eerst de diagrammen zonder de knopen, dan de elementen weg (volgorde maakt bij naspelen niet uit).
    if (Object.keys(p.diagrams).length) ops.push({ store: `model:${profielId}`, op: "patchDiagrammen", args: [{ zet: p.diagrams, wis: [] }] });
    if (Object.keys(p.elements).length || weg.length) ops.push({ store: `model:${profielId}`, op: "patchElementen", args: [{ zet: p.elements, wis: weg }] });
  }
  const perMap = {};
  for (const [key, mapId] of Object.entries(w.plaatsing)) (perMap[mapId ?? "null"] ||= []).push(key);
  for (const key of w.plaatsingWis || []) (perMap["null"] ||= []).push(key);
  if (Object.keys(perMap).length) ops.push({ store: "structuur", op: "plaatsPerMap", args: [perMap] });
  if (w.links.length) ops.push({ store: "kruis", op: "patchLinks", args: [{ zet: w.links, wis: [] }] });
  // Zonder `handeling`: geen stempel gewijzigd (veldUuid.js).
  const zonderStempel = Object.entries(w.uuidPatches || {}).map(([pid, zet]) => ({ store: `model:${pid}`, op: "patchElementen", args: [{ zet, wis: [] }] }));
  return zonderStempel.concat(ops.map((o) => (o.op.startsWith("patch") ? { ...o, args: [{ ...o.args[0], handeling: true }, ...o.args.slice(1)] } : o)));
}

/**
 * Elementen op één rij (`as` = "x") of in één kolom (`as` = "y") die elkaar overlappen, uit elkaar
 * schuiven: op volgorde langs de as (bij gelijke plek: de volgorde van de andere as, dan de
 * invoer), met een vaste tussenruimte. Wat al vrij staat, blijft staan.
 * @param {{id: string, x: number, y: number, width: number, height: number}[]} items
 * @param {"x"|"y"} as
 * @param {number} [ruimte]
 * @returns {Record<string, {x: number, y: number}>}
 */
export function spreidOverlap(items, as, ruimte = 60) {
  const ander = as === "x" ? "y" : "x";
  const maat = as === "x" ? "width" : "height";
  const rij = items.map((it, i) => ({ ...it, i })).sort((a, b) => a[as] - b[as] || a[ander] - b[ander] || a.i - b.i);
  const uit = {};
  let eind = -Infinity;
  for (const it of rij) {
    // Alleen wat overlapt schuift op; een element dat vrij staat, houdt zijn plek.
    const begin = it[as] < eind ? eind + ruimte : it[as];
    uit[it.id] = { x: it.x, y: it.y, [as]: begin };
    eind = begin + (it[maat] || 0);
  }
  return uit;
}

