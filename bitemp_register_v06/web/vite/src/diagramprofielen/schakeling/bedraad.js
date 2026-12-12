// @ts-check
/**
 * bedraad — wat een gebaar op het canvas met het model doet (plan "Schakelingen tekenen en
 * wijzigen", §2a: elk gebaar is weergave of een modelwijziging). Je tekent een draad; het model
 * krijgt een net met aansluitingen.
 *
 *  - `verbindAansluiting`: een verbinding is getrokken (hook `naVerbinden`). Van pootje naar
 *    pootje ontstaat een net met twee aansluitingen; hangt een van beide al aan een net, dan
 *    sluit het andere daarop aan; hangen ze aan verschillende netten, dan worden die één net.
 *  - `sluitAanOpLijn`: een sleep is losgelaten op een draad (hook `naVerbindenMetLijn`): het
 *    pootje komt aan het net van die draad, met de aftakking op de losplek.
 *  - `legDraden`: de draden van een net recht leggen (weergave; de meetkunde staat in route.js).
 *  - `legDradenOpnieuw`, `labelErbij`: handelingen in het rechtsklikmenu (motor: `acties`).
 *  - `voegNettenSamen`: twee netten worden één. Aarde en voeding winnen van een gewoon net, een
 *    naam wint van geen naam; twee verschillende namen gaan niet samen.
 *
 * Puur: elke functie leest de stand (`elements`, `diagrams`) en geeft een wijziging terug
 * (`{zet, wis, diagrammen}`), of `null` als er niets te doen is. `pasToe` voert haar door.
 */
import { NET_MAAT, AARDE_MAAT, VOEDING_MAAT, POOTJE_MAAT } from "./vormen.js";
import { routeTussen, puntOpRoute, knikNaarPunt } from "./route.js";
import { maakVeld, routeOpVeld, legBoom } from "./router.js";

const NETSOORTEN = new Set(["net", "aarde", "voeding"]);
const isNet = (el) => !!el && NETSOORTEN.has(el.elementType);
const isPootje = (el) => el?.elementType === "pootje";
const idVan = (n) => n?.nodeId ?? n?.elementId;
const RASTER = 10;
const opRaster = (v) => Math.round(v / RASTER) * RASTER;
const maatVan = (soort) => (soort === "aarde" ? AARDE_MAAT : soort === "voeding" ? VOEDING_MAAT : { w: NET_MAAT, h: NET_MAAT });

let _teller = 0;
const nieuwId = (soort) => `sch_${soort}_${Date.now()}_${++_teller}`;

/** Het net waar dit pootje op is aangesloten (via een andere aansluiting dan `behalve`), of null. */
export function netVan(elements, pootjeId, behalve = "") {
  for (const e of Object.values(elements || {})) {
    if (e?.elementType === "draad" && e.id !== behalve && e.source === pootjeId && isNet(elements[e.target])) return e.target;
  }
  return null;
}

/** Het midden van het (eerste) voorkomen van een element op het diagram; een pootje staat relatief aan zijn onderdeel. */
function middenVan(diagram, elements, elementId) {
  const node = (diagram?.nodes || []).find((n) => n.elementId === elementId);
  if (!node) return null;
  const gastheer = (diagram.nodes || []).find((n) => n.elementId === elements[elementId]?.data?.randVan);
  const basis = gastheer?.position || { x: 0, y: 0 };
  return { x: (node.position?.x || 0) + basis.x + (node.size?.width ?? POOTJE_MAAT) / 2, y: (node.position?.y || 0) + basis.y + (node.size?.height ?? POOTJE_MAAT) / 2 };
}

/** Een voorkomen van een net met zijn midden op `punt`. */
function netNode(netId, soort, punt, nodeId = null) {
  const m = maatVan(soort);
  return { ...(nodeId ? { nodeId } : {}), elementId: netId, position: { x: punt.x - m.w / 2, y: punt.y - m.h / 2 }, size: { width: m.w, height: m.h } };
}

const rang = (net) => (net.elementType !== "net" ? 2 : net.naam ? 1 : 0);

/**
 * Twee netten worden één.
 * @param {Record<string, any>} elements @param {Record<string, any>} diagrams
 * @param {string} a @param {string} b - net-id's
 * @returns {null|{blijft: string, zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>}}
 *   `null`: hetzelfde net, of twee netten met een eigen naam of soort die niet samen kunnen
 */
export function voegNettenSamen(elements, diagrams, a, b) {
  const [na, nb] = [elements[a], elements[b]];
  if (!isNet(na) || !isNet(nb) || a === b) return null;
  // Twee benoemde netten (of twee voedingen) met een andere naam: dat is kortsluiting, geen tekenwerk.
  if (rang(na) >= 1 && rang(nb) >= 1 && (na.naam !== nb.naam || na.elementType !== nb.elementType)) return null;
  const [blijft, weg] = rang(nb) > rang(na) ? [nb, na] : [na, nb];
  /** @type {Record<string, any>} */
  const zet = {};
  for (const e of Object.values(elements)) {
    if (e?.elementType === "draad" && e.target === weg.id) zet[e.id] = { ...e, target: blijft.id };
  }
  /** @type {Record<string, any>} */
  const diagrammen = {};
  for (const d of Object.values(diagrams || {})) {
    if (!(d.nodes || []).some((n) => n.elementId === weg.id)) continue;
    // Elke aansluiting houdt het voorkomen waar ze nu op uitkomt: leg dat vast voordat de twee
    // netten dezelfde naam dragen.
    const paren = { ...(d.connectorVoorkomens || {}) };
    for (const e of Object.values(elements)) {
      if (e?.elementType !== "draad" || paren[e.id] || (e.target !== weg.id && e.target !== blijft.id)) continue;
      const bron = (d.nodes || []).find((n) => n.elementId === e.source);
      const doel = (d.nodes || []).find((n) => n.elementId === e.target);
      if (bron && doel) paren[e.id] = { bronNodeId: idVan(bron), doelNodeId: idVan(doel) };
    }
    const m = maatVan(blijft.elementType);
    diagrammen[d.id] = {
      ...d,
      connectorVoorkomens: paren,
      nodes: d.nodes.map((n) => {
        if (n.elementId !== weg.id) return n;
        // Hetzelfde voorkomen (zijn id blijft), nu van het net dat blijft, in diens maat.
        const midden = { x: (n.position?.x || 0) + (n.size?.width ?? NET_MAAT) / 2, y: (n.position?.y || 0) + (n.size?.height ?? NET_MAAT) / 2 };
        return { ...n, nodeId: idVan(n), elementId: blijft.id, position: { x: midden.x - m.w / 2, y: midden.y - m.h / 2 }, size: { width: m.w, height: m.h } };
      }),
    };
  }
  return { blijft: blijft.id, zet, wis: [weg.id], diagrammen };
}

/** Het punt van een net tussen twee pootjes: de hoek van een haakse draad, of het midden als ze op één lijn liggen. */
function hoekpunt(pa, pb) {
  const opLijn = Math.abs(pa.x - pb.x) < 1 || Math.abs(pa.y - pb.y) < 1;
  const punt = opLijn ? { x: opRaster((pa.x + pb.x) / 2), y: opRaster((pa.y + pb.y) / 2) } : { x: pb.x, y: pa.y };
  if (Math.abs(pa.x - pb.x) < 1) punt.x = pa.x;
  if (Math.abs(pa.y - pb.y) < 1) punt.y = pa.y;
  return punt;
}

/** Twee wijzigingen na elkaar als één. */
function samen(...delen) {
  const uit = { zet: {}, wis: [], diagrammen: {} };
  for (const d of delen.filter(Boolean)) {
    Object.assign(uit.zet, d.zet || {});
    uit.wis.push(...(d.wis || []));
    Object.assign(uit.diagrammen, d.diagrammen || {});
  }
  for (const id of uit.wis) delete uit.zet[id];
  return uit;
}

/**
 * Een aansluiting is getrokken op het canvas: maak er een net met aansluitingen van.
 * @param {{id: string, source: string, target: string}} conn - de zojuist gelegde aansluiting (staat al in `elements`)
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @param {string|null} diagramId - het diagram waarop getekend is
 * @param {{x: number, y: number}[]} [knikken] - de hoeken van een draad die met een klik per hoek is
 *   getekend (van bron naar doel); leeg bij een sleep. Bij een nieuw net ligt het punt van het net
 *   op de laatste hoek, de hoeken ervoor horen bij de eerste aansluiting.
 * @returns {null|{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>}}
 */
export function verbindAansluiting(conn, { elements, diagrams }, diagramId, knikken = [], bij = null) {
  let bron = elements[conn.source];
  let doel = elements[conn.target];
  const draad = elements[conn.id] || conn;
  // Getrokken van een net naar een pootje: omdraaien, een aansluiting loopt van pootje naar net.
  if (isNet(bron) && isPootje(doel)) [bron, doel] = [doel, bron];
  if (!isPootje(bron)) return null;
  const omgedraaid = bron.id !== conn.source;

  if (isNet(doel)) {
    const al = netVan(elements, bron.id, conn.id);
    if (!al) {
      // Staat het net hier vaker (labels), dan hoort de draad bij het voorkomen waar hij is
      // losgelaten (`bij`), of anders het dichtstbijzijnde bij het pootje.
      const dg = diagramId ? diagrams[diagramId] : null;
      const voorkomens = (dg?.nodes || []).filter((n) => n.elementId === doel.id);
      const bronNode = (dg?.nodes || []).find((n) => n.elementId === bron.id);
      const diagrammen = {};
      if (dg && bronNode && voorkomens.length > 1 && !dg.connectorVoorkomens?.[conn.id]) {
        const punt = bij || middenVan(dg, elements, bron.id);
        const m = maatVan(doel.elementType);
        const afstand = (n) => Math.hypot((n.position?.x || 0) + m.w / 2 - punt.x, (n.position?.y || 0) + m.h / 2 - punt.y);
        const vk = voorkomens.reduce((beste, n) => (afstand(n) < afstand(beste) ? n : beste));
        diagrammen[dg.id] = { ...dg, connectorVoorkomens: { ...(dg.connectorVoorkomens || {}), [conn.id]: { bronNodeId: idVan(bronNode), doelNodeId: idVan(vk) } } };
      }
      if (omgedraaid) return { zet: { [conn.id]: { ...draad, source: bron.id, target: doel.id } }, wis: [], diagrammen };
      return Object.keys(diagrammen).length ? { zet: {}, wis: [], diagrammen } : null;
    }
    // Het pootje hing al aan een net: dan worden de twee netten één, en is deze aansluiting dubbel.
    if (al === doel.id) return { zet: {}, wis: [conn.id], diagrammen: {} };
    const s = voegNettenSamen(elements, diagrams, al, doel.id);
    return s ? samen(s, { wis: [conn.id] }) : omgedraaid ? { zet: { [conn.id]: { ...draad, source: bron.id, target: doel.id } }, wis: [], diagrammen: {} } : null;
  }
  if (!isPootje(doel) || bron.id === doel.id) return { zet: {}, wis: [conn.id], diagrammen: {} };

  // Van pootje naar pootje.
  const [netA, netB] = [netVan(elements, bron.id, conn.id), netVan(elements, doel.id, conn.id)];
  if (netA && netB) {
    // Beide hingen al aan een net: die worden één (of waren het al); de getekende lijn vervalt.
    return samen(netA === netB ? null : voegNettenSamen(elements, diagrams, netA, netB), { wis: [conn.id] });
  }
  if (netA || netB) {
    const [los, net] = netA ? [doel, netA] : [bron, netB];
    const uit = { zet: { [conn.id]: { ...draad, source: los.id, target: net } }, wis: [], diagrammen: {} };
    // Staat het net (nog) niet op dit diagram (het is eraf gehaald, of het onderdeel komt van een
    // ander diagram), dan komt het er nu op: anders ligt de nieuwe draad er wel, maar zie je niets.
    const dg = diagramId ? diagrams[diagramId] : null;
    if (dg && !(dg.nodes || []).some((n) => n.elementId === net)) {
      const [pa, pb] = [middenVan(dg, elements, bron.id), middenVan(dg, elements, doel.id)];
      if (pa && pb) uit.diagrammen[dg.id] = { ...dg, nodes: [...dg.nodes, netNode(net, elements[net].elementType, hoekpunt(pa, pb))] };
    }
    return uit;
  }

  // Geen van beide: een nieuw net met twee aansluitingen. Het punt van het net ligt op de hoek
  // van een haakse draad, of in het midden als de pootjes op één lijn liggen.
  const netId = nieuwId("net");
  const tweede = { id: nieuwId("draad"), naam: "", elementType: "draad", source: doel.id, target: netId, compartimenten: [], data: {} };
  const zet = {
    [netId]: { id: netId, naam: "", elementType: "net", compartimenten: [], data: {} },
    [conn.id]: { ...draad, source: bron.id, target: netId, data: { ...(draad.data || {}), sourceHandle: undefined, targetHandle: undefined } },
    [tweede.id]: tweede,
  };
  const d = diagramId ? diagrams[diagramId] : null;
  const [pa, pb] = d ? [middenVan(d, elements, bron.id), middenVan(d, elements, doel.id)] : [null, null];
  if (!d || !pa || !pb) return { zet, wis: [], diagrammen: {} };
  const getekend = Array.isArray(knikken) ? knikken.filter((k) => Number.isFinite(k?.x) && Number.isFinite(k?.y)) : [];
  const node = netNode(netId, "net", getekend.length ? getekend[getekend.length - 1] : hoekpunt(pa, pb));
  const lijnen = { ...(d.lijnen || {}) };
  delete lijnen[conn.id];
  if (getekend.length > 1) lijnen[conn.id] = { knikken: getekend.slice(0, -1) };
  const bronNode = (id) => idVan(d.nodes.find((n) => n.elementId === id));
  return {
    zet,
    wis: [],
    diagrammen: {
      [d.id]: {
        ...d,
        nodes: [...d.nodes, node],
        lijnen,
        connectorVoorkomens: { ...(d.connectorVoorkomens || {}), [conn.id]: { bronNodeId: bronNode(bron.id), doelNodeId: netId }, [tweede.id]: { bronNodeId: bronNode(doel.id), doelNodeId: netId } },
      },
    },
  };
}

/**
 * Een verbindsleep is losgelaten op een draad: sluit aan op het net van die draad, met de
 * aftakking op de losplek. Was het punt van het net daar nog onzichtbaar (twee aansluitingen),
 * dan schuift het naar de losplek en wordt het de stip.
 * @param {{bronId: string, connectorId: string, punt: {x: number, y: number}, knikken?: {x: number, y: number}[]}} gebaar
 *   `knikken`: de hoeken van een draad die met een klik per hoek is getekend
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @param {string|null} diagramId
 * @returns {null|{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>}}
 */
export function sluitAanOpLijn({ bronId, connectorId, punt, knikken = [] }, { elements, diagrams }, diagramId) {
  const lijn = elements[connectorId];
  const bron = elements[bronId];
  const d = diagramId ? diagrams[diagramId] : null;
  if (lijn?.elementType !== "draad" || !isNet(elements[lijn.target]) || !bron || !d) return null;
  const net = elements[lijn.target];
  if (isNet(bron)) return voegNettenSamen(elements, diagrams, bron.id, net.id);
  if (!isPootje(bron) || bron.id === lijn.source) return null;
  const al = netVan(elements, bron.id);
  if (al === net.id) return null;
  if (al) return voegNettenSamen(elements, diagrams, al, net.id);

  // Het voorkomen van het net waar de geraakte draad op uitkomt.
  const voorkomens = d.nodes.filter((n) => n.elementId === net.id);
  const doelId = d.connectorVoorkomens?.[connectorId]?.doelNodeId;
  const vk = voorkomens.find((n) => idVan(n) === doelId) || voorkomens[0];
  const bronNode = d.nodes.find((n) => n.elementId === bron.id);
  const nieuw = { id: nieuwId("draad"), naam: "", elementType: "draad", source: bron.id, target: net.id, compartimenten: [], data: {} };
  if (!vk || !bronNode) return { zet: { [nieuw.id]: nieuw }, wis: [], diagrammen: {} };
  const hier = Object.values(elements).filter((e) => e?.elementType === "draad" && e.target === net.id && (d.connectorVoorkomens?.[e.id] ? d.connectorVoorkomens[e.id].doelNodeId === idVan(vk) : voorkomens.length === 1));
  // De aftakking ligt óp de geraakte draad: loopt die recht, dan houdt de plek zijn hoogte (of
  // zijn x) aan in plaats van het raster, anders ontstaat er een knikje in de draad.
  const plek = { x: opRaster(punt.x), y: opRaster(punt.y) };
  const begin = middenVan(d, elements, lijn.source);
  const eind = { x: (vk.position?.x || 0) + (vk.size?.width ?? NET_MAAT) / 2, y: (vk.position?.y || 0) + (vk.size?.height ?? NET_MAAT) / 2 };
  if (begin && Math.abs(begin.y - eind.y) < 1) plek.y = begin.y;
  else if (begin && Math.abs(begin.x - eind.x) < 1) plek.x = begin.x;
  const paren = { ...(d.connectorVoorkomens || {}), [nieuw.id]: { bronNodeId: idVan(bronNode), doelNodeId: idVan(vk) } };
  const lijnen = { ...(d.lijnen || {}) };
  let nodes = d.nodes;
  if (net.elementType === "net" && hier.length <= 2) {
    // Het punt schuift naar de aftakking; de draden die erop uitkomen leggen zich opnieuw.
    nodes = d.nodes.map((n) => (n === vk ? { ...n, ...netNode(net.id, "net", plek, n.nodeId || null) } : n));
    for (const e of hier) delete lijnen[e.id];
    if (knikken.length) lijnen[nieuw.id] = { knikken: [...knikken] };
  } else {
    // Er is al een stip (of een symbool): de nieuwe draad loopt via de losplek daarheen.
    lijnen[nieuw.id] = { knikken: [...knikken, plek] };
  }
  return { zet: { [nieuw.id]: nieuw }, wis: [], diagrammen: { [d.id]: { ...d, nodes, connectorVoorkomens: paren, lijnen } } };
}

/** De draden van een net die op dit diagram op het voorkomen `vk` uitkomen. */
function dradenOp(elements, d, netId, vk) {
  const voorkomens = d.nodes.filter((n) => n.elementId === netId);
  return Object.values(elements).filter((e) => e?.elementType === "draad" && e.target === netId && (d.connectorVoorkomens?.[e.id] ? d.connectorVoorkomens[e.id].doelNodeId === idVan(vk) : voorkomens.length === 1));
}

/** De kant waar een pootje uit zijn onderdeel steekt (eenheidsvector), of null als dat niet te zeggen is. */
function richtingVan(d, elements, pootjeId) {
  const node = (d?.nodes || []).find((n) => n.elementId === pootjeId);
  const gastheer = (d?.nodes || []).find((n) => n.elementId === elements[pootjeId]?.data?.randVan);
  if (!node || !gastheer?.size) return null;
  const c = { x: (node.position?.x || 0) + (node.size?.width ?? POOTJE_MAAT) / 2, y: (node.position?.y || 0) + (node.size?.height ?? POOTJE_MAAT) / 2 };
  const kanten = [
    [c.x, { x: -1, y: 0 }],
    [gastheer.size.width - c.x, { x: 1, y: 0 }],
    [c.y, { x: 0, y: -1 }],
    [gastheer.size.height - c.y, { x: 0, y: 1 }],
  ];
  return kanten.reduce((beste, k) => (k[0] < beste[0] ? k : beste))[1];
}

/** Het midden van een voorkomen van een net. */
function middenVanNet(vk, soort) {
  const m = maatVan(soort);
  return { x: (vk.position?.x || 0) + (vk.size?.width ?? m.w) / 2, y: (vk.position?.y || 0) + (vk.size?.height ?? m.h) / 2 };
}

/** De punten van een draad zoals hij nu ligt: pootje, knikken, het punt van zijn net. Null als hij niet op het diagram staat. */
function puntenVanDraad(d, elements, e) {
  const pen = middenVan(d, elements, e.source);
  const net = elements[e.target];
  if (!pen || !isNet(net)) return null;
  const voorkomens = d.nodes.filter((n) => n.elementId === net.id);
  const vk = voorkomens.find((n) => idVan(n) === d.connectorVoorkomens?.[e.id]?.doelNodeId) || voorkomens[0];
  if (!vk) return null;
  return [pen, ...(d.lijnen?.[e.id]?.knikken || []), middenVanNet(vk, net.elementType)];
}

/** De elementen die een draad niet mag doorkruisen: alles met pootjes (onderdelen). */
function onderdelenOp(d, elements) {
  const metPootjes = new Set(Object.values(elements).filter(isPootje).map((e) => e.data?.randVan));
  return d.nodes.filter((n) => metPootjes.has(n.elementId) && n.size?.width);
}

/**
 * Het veld voor de router: de onderdelen en de symbolen (aarde, voeding) als obstakels, en de
 * draden van andere netten zoals ze nu liggen. Van een symbool is alleen de helft dicht waar
 * het getekend is; het aansluitpunt (het midden) blijft van boven of van onder bereikbaar.
 */
function veldVoor(d, elements, netId, punten, negeer = null) {
  const obstakels = onderdelenOp(d, elements).map((n) => ({ x: n.position?.x || 0, y: n.position?.y || 0, w: n.size.width, h: n.size.height }));
  for (const n of d.nodes) {
    const soort = elements[n.elementId]?.elementType;
    if (soort !== "aarde" && soort !== "voeding") continue;
    // Alleen een symbool dat het canvas neerzette (zijn hoek ligt op het raster) staat rechtop
    // onder of boven zijn punt. Een symbool uit KiCad kan gedraaid staan, vaak dicht tegen een
    // ander aan: daar telt alleen het punt zelf (het eind van zijn draden).
    if (opRaster(n.position?.x || 0) !== (n.position?.x || 0) || opRaster(n.position?.y || 0) !== (n.position?.y || 0)) continue;
    const m = middenVanNet(n, soort);
    const [w, h] = [n.size?.width ?? AARDE_MAAT.w, (n.size?.height ?? AARDE_MAAT.h) / 2];
    obstakels.push({ x: m.x - w / 2, y: soort === "aarde" ? m.y : m.y - h, w, h });
  }
  const draden = [];
  const stippen = [];
  for (const e of Object.values(elements)) {
    if (e?.elementType !== "draad" || e.target === netId) continue;
    const p = puntenVanDraad(d, elements, e);
    if (!p) continue;
    // Een net dat zo meteen zelf opnieuw gelegd wordt ligt nog op zijn oude plek: zijn draad telt
    // niet mee (anders zitten twee netten elkaar in de weg), zijn pootje en zijn punt wel.
    const voorkomens = d.nodes.filter((n) => n.elementId === e.target);
    const vk = voorkomens.find((n) => idVan(n) === d.connectorVoorkomens?.[e.id]?.doelNodeId) || voorkomens[0];
    if (negeer?.has(`${e.target}|${idVan(vk)}`)) stippen.push(p[0], p[p.length - 1]);
    else draden.push(p);
  }
  return maakVeld({ obstakels, draden, punten, stippen });
}

/**
 * Leg de draden van één voorkomen van een net (alleen weergave; plan "Draden leggen").
 *
 *  - Een gewoon net met precies twee draden is op het schema één draad van pootje naar pootje:
 *    recht, een L of een Z. Het punt van het net schuift mee naar die draad (de hoek van de L).
 *  - Anders ligt het punt vast (een stip, een symbool, een label, of `puntVast`: de gebruiker
 *    heeft het zelf versleept): elke draad loopt er recht of met één hoek naartoe.
 *
 * @param {{id: string, elementType: string}} net
 * @param {any} d - het diagram (de stand waarop gerekend wordt)
 * @param {Record<string, any>} elements
 * @param {string} [nodeId] - het voorkomen; zonder: het eerste
 * @param {{puntVast?: boolean, puntVrij?: boolean}} [opties] - `puntVrij`: het punt van een net met drie of meer draden mag verhuizen
 * @returns {any|null} het diagram met de nieuwe ligging, of null als er niets verandert
 */
function legNetOpDiagram(net, d, elements, nodeId = "", { puntVast = false, puntVrij = false, negeer = null } = {}) {
  const voorkomens = d.nodes.filter((n) => n.elementId === net.id);
  const vk = voorkomens.find((n) => idVan(n) === nodeId) || voorkomens[0];
  if (!vk) return null;
  const draden = dradenOp(elements, d, net.id, vk)
    .map((e) => ({ e, pen: middenVan(d, elements, e.source), richting: richtingVan(d, elements, e.source) }))
    .filter((x) => x.pen);
  if (!draden.length) return null;
  const m = maatVan(net.elementType);
  // Het punt ligt op het raster (het midden van het voorkomen, niet zijn hoek): alleen dan komen
  // de draden er recht op uit.
  // Dat geldt voor een voorkomen dat het canvas heeft neergezet (zijn hoek ligt op het raster).
  // Een geïmporteerd punt (een label of symbool uit KiCad) blijft precies waar het stond.
  const hoekOpRaster = opRaster(vk.position?.x || 0) === (vk.position?.x || 0) && opRaster(vk.position?.y || 0) === (vk.position?.y || 0);
  const midden = { x: (vk.position?.x || 0) + m.w / 2, y: (vk.position?.y || 0) + m.h / 2 };
  // Twee punten van verschillende netten die in KiCad vlak naast elkaar lagen (minder dan een
  // rasterstap) mogen niet op hetzelfde rasterpunt belanden: dat is een kortsluiting. Dan het
  // dichtstbijzijnde rasterpunt dat nog vrij is.
  const bezetDoorAnder = (p) =>
    d.nodes.some((n) => {
      const ander = elements[n.elementId];
      if (n === vk || !isNet(ander) || ander.id === net.id) return false;
      const c = middenVanNet(n, ander.elementType);
      return opRaster(c.x) === p.x && opRaster(c.y) === p.y;
    });
  const opVrijRaster = (c) => {
    const [x0, y0] = [Math.floor(c.x / RASTER) * RASTER, Math.floor(c.y / RASTER) * RASTER];
    const kandidaten = [[x0, y0], [x0 + RASTER, y0], [x0, y0 + RASTER], [x0 + RASTER, y0 + RASTER]].map(([x, y]) => ({ x, y })).sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y));
    return kandidaten.find((p) => !bezetDoorAnder(p)) || kandidaten[0];
  };
  let punt = hoekOpRaster ? opVrijRaster(midden) : midden;
  /** @type {Record<string, {x: number, y: number}[]>} */
  const knikken = {};
  // Een label of symbool aan één pootje dat zelf verplaatst is en bijna op de lijn van dat pootje
  // ligt (hooguit een rasterstap ernaast), komt er precies op: dan is de draad recht. Het canvas
  // rondt de hoek van het voorkomen af, het pootje heeft zijn eigen plek; zonder dit loopt elk
  // label na "alles op raster" een stapje uit de pas.
  if (puntVast && draden.length === 1) {
    const pen = draden[0].pen;
    if (Math.abs(punt.y - pen.y) <= RASTER && Math.abs(punt.x - pen.x) > RASTER) punt = { x: punt.x, y: pen.y };
    else if (Math.abs(punt.x - pen.x) <= RASTER && Math.abs(punt.y - pen.y) > RASTER) punt = { x: pen.x, y: punt.y };
  }
  const veld = veldVoor(d, elements, net.id, [punt, ...draden.map((x) => x.pen)], negeer);
  const pennen = draden.map((x) => ({ punt: x.pen, richting: x.richting }));
  if (net.elementType === "net" && draden.length === 2 && !puntVast) {
    const [a, b] = draden;
    const route = routeOpVeld(veld, pennen[0], pennen[1]) || routeTussen(a.pen, a.richting, b.pen, b.richting);
    const op = puntOpRoute(route);
    // Twee pootjes op één lijn: het punt blijft waar het was als het al op die lijn ligt.
    const opLijn = route.length === 2 && ((Math.abs(a.pen.x - b.pen.x) < 0.5 && Math.abs(punt.x - a.pen.x) < 0.5 && (punt.y - a.pen.y) * (punt.y - b.pen.y) < 0) || (Math.abs(a.pen.y - b.pen.y) < 0.5 && Math.abs(punt.y - a.pen.y) < 0.5 && (punt.x - a.pen.x) * (punt.x - b.pen.x) < 0));
    if (!opLijn) punt = op.punt;
    knikken[a.e.id] = opLijn ? [] : op.knikkenA;
    knikken[b.e.id] = opLijn ? [] : op.knikkenB;
  } else {
    // Een boom: het punt ligt vast (een symbool, een label, een stip die er al lag), of komt bij
    // "Draden opnieuw leggen" op de eerste aftakking (`puntVrij`).
    // Een symbool van het canvas krijgt zijn draad van boven (aarde) of van onder (voeding); bij
    // een symbool uit KiCad (naast het raster) is de kant vrij.
    const symbool = !hoekOpRaster ? null : net.elementType === "aarde" ? { x: 0, y: -1 } : net.elementType === "voeding" ? { x: 0, y: 1 } : null;
    const magVrij = !puntVast && net.elementType === "net" && voorkomens.length === 1 && draden.length >= 3;
    let boom = legBoom(veld, pennen, puntVrij && magVrij ? null : { punt, richting: symbool }, { ster: puntVast });
    // Het punt is geen aftakking (meer): het zou als een los eind aan het net hangen. Dan verhuist
    // het naar de eerste aftakking, tenzij de gebruiker het zelf heeft neergezet.
    if (magVrij && (!boom || boom.takken < 3)) boom = legBoom(veld, pennen, null) || boom;
    if (boom) punt = boom.punt;
    draden.forEach((x, i) => (knikken[x.e.id] = boom ? boom.knikken[i] : knikNaarPunt(x.pen, x.richting, punt)));
  }
  const lijnen = { ...(d.lijnen || {}) };
  let anders = false;
  // Een vastgelegd voorkomen van de bron dat niet meer bij het pootje van de draad hoort (de
  // draad is omgehangen) wordt rechtgezet.
  let paren = d.connectorVoorkomens;
  for (const { e } of draden) {
    const paar = paren?.[e.id];
    const bron = paar && d.nodes.find((n) => idVan(n) === paar.bronNodeId);
    const goed = d.nodes.find((n) => n.elementId === e.source);
    if (paar && goed && bron?.elementId !== e.source) (paren = { ...paren, [e.id]: { ...paar, bronNodeId: idVan(goed) } }), (anders = true);
  }
  for (const [id, nieuw] of Object.entries(knikken)) {
    const { knikken: oud = [], ...rest } = lijnen[id] || {};
    if (JSON.stringify(oud) !== JSON.stringify(nieuw)) anders = true;
    if (nieuw.length) lijnen[id] = { ...rest, knikken: nieuw };
    else if (Object.keys(rest).length) lijnen[id] = rest;
    else delete lijnen[id];
  }
  const node = netNode(net.id, net.elementType, punt, vk.nodeId || null);
  const verschoven = Math.abs(node.position.x - (vk.position?.x || 0)) > 0.5 || Math.abs(node.position.y - (vk.position?.y || 0)) > 0.5;
  if (!anders && !verschoven) return null;
  return { ...d, nodes: verschoven ? d.nodes.map((n) => (n === vk ? { ...n, position: node.position } : n)) : d.nodes, lijnen, ...(paren ? { connectorVoorkomens: paren } : {}) };
}

/**
 * Leg de draden opnieuw van alles wat aan de gegeven elementen hangt (alleen weergave, het model
 * blijft). Voor de handeling "Draden opnieuw leggen", na draaien, en na verplaatsen op het canvas.
 *
 *  - een **onderdeel** (of een pootje): de netten waar zijn pootjes op uitkomen;
 *  - een **net**: dat net. Is het punt zelf versleept (`versleept`), dan blijft het liggen waar
 *    de gebruiker het neerzette en lopen de draden ernaartoe.
 *
 * @param {string[]} elementIds
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @param {string|null} diagramId
 * @param {{nodeId?: string, versleept?: boolean, puntVrij?: boolean}} [opties] - `nodeId`: alleen dit voorkomen van het net;
 *   `puntVrij`: het punt van een net met drie of meer draden mag naar de eerste aftakking
 */
export function legDraden(elementIds, { elements, diagrams }, diagramId, { nodeId = "", versleept = false, puntVrij = false } = {}) {
  const oorspronkelijk = diagramId ? diagrams[diagramId] : null;
  if (!oorspronkelijk) return null;
  let begin = oorspronkelijk;
  // Een onderdeel dat naast het raster staat (van vóór het vaste raster, of uit een import die
  // ernaast viel) schuift erop: anders liggen zijn pootjes scheef ten opzichte van de draden.
  const metPootjes = new Set(Object.values(elements).filter(isPootje).map((e) => e.data?.randVan));
  // Niet voor een geïmporteerd onderdeel (`data.bibliotheek`): dat staat waar het in KiCad stond.
  const scheef = begin.nodes.filter((n) => metPootjes.has(n.elementId) && !elements[n.elementId]?.data?.bibliotheek && (opRaster(n.position?.x || 0) !== (n.position?.x || 0) || opRaster(n.position?.y || 0) !== (n.position?.y || 0)));
  if (scheef.length) {
    begin = { ...begin, nodes: begin.nodes.map((n) => (scheef.includes(n) ? { ...n, position: { x: opRaster(n.position?.x || 0), y: opRaster(n.position?.y || 0) } } : n)) };
    elementIds = [...new Set([...elementIds, ...scheef.map((n) => n.elementId)])];
  }
  /** @type {Map<string, {net: any, nodeId: string, puntVast: boolean}>} */
  const werk = new Map();
  const voegToe = (net, vkId, puntVast) => {
    const sleutel = `${net.id}|${vkId}`;
    const al = werk.get(sleutel);
    werk.set(sleutel, { net, nodeId: vkId, puntVast: puntVast || !!al?.puntVast });
  };
  for (const id of elementIds) {
    const el = elements[id];
    if (!el) continue;
    if (isNet(el)) {
      for (const n of begin.nodes) if (n.elementId === el.id && (!nodeId || idVan(n) === nodeId)) voegToe(el, idVan(n), versleept);
      continue;
    }
    const pootjes = new Set(isPootje(el) ? [el.id] : Object.values(elements).filter((e) => e?.data?.randVan === el.id).map((e) => e.id));
    for (const e of Object.values(elements)) {
      if (e?.elementType !== "draad" || !pootjes.has(e.source) || !isNet(elements[e.target])) continue;
      const voorkomens = begin.nodes.filter((n) => n.elementId === e.target);
      const vk = voorkomens.find((n) => idVan(n) === begin.connectorVoorkomens?.[e.id]?.doelNodeId) || (voorkomens.length === 1 ? voorkomens[0] : null);
      if (vk) voegToe(elements[e.target], idVan(vk), false);
    }
  }
  // Een draad van een ander net die nu dwars door een van deze onderdelen loopt (het onderdeel is
  // erop gezet) gaat ook opnieuw: hij moet eromheen.
  const vlakken = begin.nodes
    .filter((n) => elementIds.includes(n.elementId) && n.size?.width && !isPootje(elements[n.elementId]) && elements[n.elementId]?.elementType !== "net")
    .map((n) => ({ x0: n.position?.x || 0, y0: n.position?.y || 0, x1: (n.position?.x || 0) + n.size.width, y1: (n.position?.y || 0) + n.size.height }));
  if (vlakken.length) {
    for (const e of Object.values(elements)) {
      if (e?.elementType !== "draad" || !isNet(elements[e.target])) continue;
      const punten = puntenVanDraad(begin, elements, e);
      const raakt = punten?.some((p, i) => i > 0 && vlakken.some((v) => Math.max(p.x, punten[i - 1].x) > v.x0 && Math.min(p.x, punten[i - 1].x) < v.x1 && Math.max(p.y, punten[i - 1].y) > v.y0 && Math.min(p.y, punten[i - 1].y) < v.y1));
      if (!raakt) continue;
      const voorkomens = begin.nodes.filter((n) => n.elementId === e.target);
      const vk = voorkomens.find((n) => idVan(n) === begin.connectorVoorkomens?.[e.id]?.doelNodeId) || (voorkomens.length === 1 ? voorkomens[0] : null);
      if (vk) voegToe(elements[e.target], idVan(vk), false);
    }
  }
  let d = begin;
  // De netten gaan een voor een. Wat nog moet, ligt nog op zijn oude plek en telt voor de
  // netten ervoor niet mee als draad (wel zijn pootjes en zijn punt).
  const rij = [...werk.values()];
  rij.forEach(({ net, nodeId: vkId, puntVast }, i) => {
    const negeer = new Set(rij.slice(i + 1).map((x) => `${x.net.id}|${x.nodeId}`));
    d = legNetOpDiagram(net, d, elements, vkId, { puntVast, puntVrij, negeer }) || d;
  });
  return d === oorspronkelijk ? null : { zet: {}, wis: [], diagrammen: { [d.id]: d } };
}

/**
 * Zet verplaatste onderdelen met hun **pootjes** op het raster. Het canvas zet de hoek van een
 * onderdeel op het raster; bij een symbool uit KiCad liggen de pootjes dan nog ernaast (de hoek
 * van het vlak is geen rasterpunt van het symbool), en krijgt elke draad een knikje. Het onderdeel
 * schuift daarom het kleine stukje op waarmee zijn eerste pootje op een rasterpunt komt; de
 * pootjes van één symbool liggen onderling op het raster van 1,27 mm, dus dan liggen ze er
 * allemaal op.
 * @param {string[]} elementIds - de verplaatste elementen (alleen onderdelen tellen)
 * @returns {null|{zet: {}, wis: string[], diagrammen: Record<string, any>}}
 */
export function pootjesOpRaster(elementIds, { elements, diagrams }, diagramId) {
  const d = diagramId ? diagrams[diagramId] : null;
  if (!d) return null;
  const midden = (gastheer, pen) => ({ x: (gastheer.position?.x || 0) + (pen.position?.x || 0) + (pen.size?.width ?? POOTJE_MAAT) / 2, y: (gastheer.position?.y || 0) + (pen.position?.y || 0) + (pen.size?.height ?? POOTJE_MAAT) / 2 });
  const sleutel = (p) => `${opRaster(p.x)},${opRaster(p.y)}`;
  // Wat er van andere netten ligt, op het raster gezien: hun punten (labels, symbolen), de pootjes
  // van andere onderdelen en hun draden. Een pootje dat daarop belandt maakt een kortsluiting:
  // twee dingen die in KiCad een halve millimeter uit elkaar lagen vallen dan samen.
  /** @type {Map<string, Set<string>>} */
  const punten = new Map();
  const zet = (p, net) => {
    const k = sleutel(p);
    if (!punten.has(k)) punten.set(k, new Set());
    punten.get(k)?.add(net || "");
  };
  /** @type {{net: string, a: {x: number, y: number}, b: {x: number, y: number}}[]} */
  const stukken = [];
  const eigen = new Set(elementIds);
  for (const n of d.nodes) {
    const el = elements[n.elementId];
    if (isNet(el)) zet(middenVanNet(n, el.elementType), el.id);
    else if (isPootje(el) && !eigen.has(el.data?.randVan)) {
      const g = d.nodes.find((k) => k.elementId === el.data?.randVan);
      if (g) zet(midden(g, n), netVan(elements, el.id) || `los:${el.id}`);
    }
  }
  for (const e of Object.values(elements)) {
    if (e?.elementType !== "draad" || eigen.has(elements[e.source]?.data?.randVan)) continue;
    const p = puntenVanDraad(d, elements, e);
    for (let i = 0; p && i + 1 < p.length; i++) stukken.push({ net: e.target, a: { x: opRaster(p[i].x), y: opRaster(p[i].y) }, b: { x: opRaster(p[i + 1].x), y: opRaster(p[i + 1].y) } });
  }
  const botst = (p, net) => {
    const daar = punten.get(sleutel(p));
    if (daar && [...daar].some((n) => n !== net)) return true;
    return stukken.some((s) => s.net !== net && ((s.a.x === s.b.x && p.x === s.a.x && p.y >= Math.min(s.a.y, s.b.y) && p.y <= Math.max(s.a.y, s.b.y)) || (s.a.y === s.b.y && p.y === s.a.y && p.x >= Math.min(s.a.x, s.b.x) && p.x <= Math.max(s.a.x, s.b.x))));
  };
  const schuif = new Map();
  for (const id of elementIds) {
    const gastheer = d.nodes.find((n) => n.elementId === id);
    const pennen = gastheer ? d.nodes.filter((n) => isPootje(elements[n.elementId]) && elements[n.elementId].data?.randVan === id) : [];
    if (!pennen.length) continue;
    const c = midden(gastheer, pennen[0]);
    const [dx, dy] = [opRaster(c.x) - c.x, opRaster(c.y) - c.y];
    // Het dichtstbijzijnde rasterpunt, of het volgende aan de andere kant als daar iets van een ander net ligt.
    const anders = (v) => (v > 0 ? v - RASTER : v + RASTER);
    const keuzes = [[dx, dy], [dx, anders(dy)], [anders(dx), dy], [anders(dx), anders(dy)]];
    const vrij = keuzes.find(([sx, sy]) => !pennen.some((pen) => {
      const m = midden(gastheer, pen);
      return botst({ x: opRaster(m.x + sx), y: opRaster(m.y + sy) }, netVan(elements, pen.elementId) || `los:${pen.elementId}`);
    })) || keuzes[0];
    if (Math.abs(vrij[0]) > 0.05 || Math.abs(vrij[1]) > 0.05) schuif.set(id, { dx: vrij[0], dy: vrij[1] });
    // Wat dit onderdeel nu inneemt telt voor de volgende.
    for (const pen of pennen) {
      const m = midden(gastheer, pen);
      zet({ x: m.x + vrij[0], y: m.y + vrij[1] }, netVan(elements, pen.elementId) || `los:${pen.elementId}`);
    }
  }
  if (!schuif.size) return null;
  const rond = (v) => Math.round(v * 10) / 10;
  return { zet: {}, wis: [], diagrammen: { [d.id]: { ...d, nodes: d.nodes.map((n) => (schuif.has(n.elementId) ? { ...n, position: { x: rond((n.position?.x || 0) + schuif.get(n.elementId).dx), y: rond((n.position?.y || 0) + schuif.get(n.elementId).dy) } } : n)) } } };
}

/**
 * Een wijziging, en daarna de draden van `elementIds` opnieuw gelegd op de stand die dan
 * ontstaat: samen één wijziging (één stap voor de gebruiker).
 * @param {null|{zet?: Record<string, any>, wis?: string[], diagrammen?: Record<string, any>}} wijziging
 */
export function metLeggen(wijziging, { elements, diagrams }, diagramId, elementIds, opties = {}) {
  const els = { ...elements, ...(wijziging?.zet || {}) };
  for (const id of wijziging?.wis || []) delete els[id];
  // Een weggehaalde aansluiting telt niet meer mee; een pootje dat verviel evenmin.
  const gelegd = legDraden(elementIds.filter((id) => els[id]), { elements: els, diagrams: { ...diagrams, ...(wijziging?.diagrammen || {}) } }, diagramId, opties);
  if (!wijziging) return gelegd;
  return gelegd ? samen(wijziging, gelegd) : wijziging;
}

/**
 * Alle draden van een diagram opnieuw leggen, vanaf een schone lei: de oude ligging (ook zelf
 * getekende hoeken) vervalt. Korte netten eerst, aarde en voeding als laatste; zo krijgen de
 * korte verbindingen de rechte weg en lopen de lange eromheen.
 */
export function legAlleDraden(stand, diagramId) {
  return legNettenOpnieuw(stand, diagramId, null);
}

/**
 * De draden van een **selectie** samen opnieuw leggen (12-12): zoals `legAlleDraden`, maar alleen
 * voor de onderdelen en netten in `elementIds`. Een onderdeel neemt de netten aan zijn pootjes
 * mee; een net (of een pootje) zichzelf. Die netten krijgen een schone lei en gaan van klein naar
 * groot, zodat de volgorde van selecteren niet uitmaakt.
 * @param {string[]} elementIds
 */
export function legSelectieOpnieuw(elementIds, stand, diagramId) {
  const { elements } = stand;
  const netIds = new Set();
  const onderdelen = new Set();
  for (const id of elementIds) {
    const el = elements[id];
    if (!el) continue;
    if (isNet(el)) { netIds.add(id); continue; }
    const gastheer = isPootje(el) ? el.data?.randVan : id;
    if (gastheer) onderdelen.add(gastheer);
    const pootjes = new Set(isPootje(el) ? [id] : Object.values(elements).filter((e) => e?.data?.randVan === id).map((e) => e.id));
    for (const e of Object.values(elements)) if (e?.elementType === "draad" && pootjes.has(e.source) && isNet(elements[e.target])) netIds.add(e.target);
  }
  if (!netIds.size) return null;
  return legNettenOpnieuw(stand, diagramId, { onderdelen: [...onderdelen], netIds });
}

/**
 * Gemeen deel van `legAlleDraden` en `legSelectieOpnieuw`; `keuze` null = het hele diagram.
 * @param {null|{onderdelen: string[], netIds: Set<string>}} keuze
 */
function legNettenOpnieuw({ elements, diagrams }, diagramId, keuze) {
  const dBegin = diagramId ? diagrams[diagramId] : null;
  if (!dBegin) return null;
  // Eerst alles op het raster: de pootjes (het onderdeel schuift hooguit een halve stap) en de
  // punten en labels van netten. Een draad die niet op het raster ligt ziet de router niet, en
  // dan legt hij er een ander net vlak naast (Mark 11-12, stem1 van VCF8: de bron uit KiCad lag
  // overal 1,1 eenheid naast het raster).
  const onderdelen = keuze ? keuze.onderdelen : [...new Set(dBegin.nodes.map((n) => elements[n.elementId]?.data?.randVan).filter(Boolean))];
  const doetMee = (netId) => !keuze || keuze.netIds.has(netId);
  const opRasterGezet = pootjesOpRaster(onderdelen, { elements, diagrams }, diagramId);
  const dPen = opRasterGezet ? opRasterGezet.diagrammen[diagramId] : dBegin;
  const d0 = {
    ...dPen,
    nodes: dPen.nodes.map((n) => {
      const el = elements[n.elementId];
      if (!isNet(el) || !doetMee(el.id)) return n;
      const c = middenVanNet(n, el.elementType);
      const [dx, dy] = [opRaster(c.x) - c.x, opRaster(c.y) - c.y];
      return Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05 ? n : { ...n, position: { x: Math.round(((n.position?.x || 0) + dx) * 10) / 10, y: Math.round(((n.position?.y || 0) + dy) * 10) / 10 } };
    }),
  };
  const netten = [...new Set(d0.nodes.map((n) => n.elementId))].map((id) => elements[id]).filter((el) => isNet(el) && doetMee(el.id));
  if (!netten.length) return null;
  // De schone lei: geen knikken meer op de draden van dit diagram.
  const lijnen = { ...(d0.lijnen || {}) };
  for (const e of Object.values(elements)) {
    if (e?.elementType !== "draad" || !lijnen[e.id] || !doetMee(e.target)) continue;
    const { knikken: _weg, ...rest } = lijnen[e.id];
    if (Object.keys(rest).length) lijnen[e.id] = rest;
    else delete lijnen[e.id];
  }
  const schoon = { ...d0, lijnen };
  // De omvang van een net: de halve omtrek van het vlak om zijn pootjes.
  const omvang = (net) => {
    const p = Object.values(elements).filter((e) => e?.elementType === "draad" && e.target === net.id).map((e) => middenVan(schoon, elements, e.source)).filter(Boolean);
    if (!p.length) return 0;
    return Math.max(...p.map((q) => q.x)) - Math.min(...p.map((q) => q.x)) + Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y));
  };
  const volgorde = netten.map((net) => ({ net, rang: net.elementType === "net" ? 0 : 1, omvang: omvang(net) })).sort((a, b) => a.rang - b.rang || a.omvang - b.omvang);
  let stand = { elements, diagrams: { ...diagrams, [d0.id]: schoon } };
  for (const { net } of volgorde) {
    const w = legDraden([net.id], stand, diagramId, { puntVrij: true });
    if (w) stand = { elements, diagrams: { ...stand.diagrams, ...w.diagrammen } };
  }
  const uit = stand.diagrams[d0.id];
  return JSON.stringify(uit) === JSON.stringify(dBegin) ? null : { zet: {}, wis: [], diagrammen: { [d0.id]: uit } };
}

/** Draden opnieuw leggen (handeling op een net of een onderdeel). Zie `legDraden`. */
export function legDradenOpnieuw(element, stand, diagramId, nodeId = "") {
  return element ? legDraden([element.id], stand, diagramId, { nodeId, puntVrij: true }) : null;
}

/** De volgende vrije naam voor een net dat een label krijgt: N1, N2, … */
export function volgendeNetnaam(elements) {
  let hoogste = 0;
  for (const e of Object.values(elements || {})) {
    const m = isNet(e) ? /^N(\d+)$/.exec(String(e.naam || "")) : null;
    if (m) hoogste = Math.max(hoogste, Number(m[1]));
  }
  return `N${hoogste + 1}`;
}

/**
 * Een label erbij (handeling): hetzelfde net staat nog een keer op het diagram, naast het
 * voorkomen waarop de handeling is gekozen. Zo verbind je twee plekken zonder een draad ertussen
 * (het label van KiCad). Een net zonder naam krijgt er een (N1): anders is niet te zien dat de
 * twee punten hetzelfde net zijn. Aarde en voeding krijgen zo een tweede symbool.
 *
 * Model: alleen de naam van een naamloos net. De rest is weergave.
 * @param {{id: string, elementType: string, naam?: string}} net
 * @param {string} [nodeId] - het voorkomen waarnaast het nieuwe komt
 * @param {string} [nieuwNodeId] - id van het nieuwe voorkomen (voor tests)
 */
export function labelErbij(net, { elements, diagrams }, diagramId, nodeId = "", nieuwNodeId = "") {
  const d = diagramId ? diagrams[diagramId] : null;
  if (!isNet(net) || !d) return null;
  const voorkomens = d.nodes.filter((n) => n.elementId === net.id);
  const vk = voorkomens.find((n) => idVan(n) === nodeId) || voorkomens[0];
  if (!vk) return null;
  const m = maatVan(net.elementType);
  const hier = { x: (vk.position?.x || 0) + m.w / 2, y: (vk.position?.y || 0) + m.h / 2 };
  // Een vrije plek schuin onder het punt, op het raster.
  const bezet = (p) => d.nodes.some((n) => n.elementId === net.id && Math.abs((n.position?.x || 0) + m.w / 2 - p.x) < 1 && Math.abs((n.position?.y || 0) + m.h / 2 - p.y) < 1);
  let plek = { x: opRaster(hier.x) + 4 * RASTER, y: opRaster(hier.y) + 3 * RASTER };
  while (bezet(plek)) plek = { x: plek.x, y: plek.y + 2 * RASTER };
  const nieuw = netNode(net.id, net.elementType, plek, nieuwNodeId || `${net.id}__voorkomen_${Date.now()}_${++_teller}`);
  // Stond het net er maar één keer, dan hoefden de draden niet te kiezen; nu wel: ze blijven
  // op het voorkomen waar ze lagen.
  const paren = { ...(d.connectorVoorkomens || {}) };
  if (voorkomens.length === 1) {
    for (const e of dradenOp(elements, d, net.id, vk)) {
      const bron = d.nodes.find((n) => n.elementId === e.source);
      if (bron && !paren[e.id]) paren[e.id] = { bronNodeId: idVan(bron), doelNodeId: idVan(vk) };
    }
  }
  const zet = net.naam ? {} : { [net.id]: { ...net, naam: volgendeNetnaam(elements) } };
  return { zet, wis: [], diagrammen: { [d.id]: { ...d, nodes: [...d.nodes, nieuw], connectorVoorkomens: paren } } };
}

/**
 * Een eigen symbool bij elk pootje (handeling op aarde of voeding): elk pootje van dit net op het
 * diagram krijgt een eigen voorkomen van het net vlak naast zich, en de lange draad die alles met
 * elkaar verbond verdwijnt. Zo tekent KiCad aarde en voeding: het symbool ís de verbinding (Mark
 * 11-12, stem1: "de aardedraad kruist alles; een los aardepunt zou het leesbaarder maken").
 *
 * Het symbool komt twee rasterstappen buiten het pootje (staat daar al iets, dan verder naar
 * buiten, tot acht stappen); bij een pootje dat opzij wijst nog twee
 * stappen omlaag (aarde) of omhoog (voeding), zodat het symbool rechtop onder of boven de draad
 * staat. De draad krijgt dan één knik. Voorkomens die door de verhuizing leeg raken, gaan van het
 * diagram; een voorkomen zonder draden dat er al stond (een label) blijft. Alleen de tekening
 * verandert, de schakeling niet: elke aansluiting blijft op hetzelfde net.
 * @param {any} net - het aarde- of voedingselement
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @param {string} diagramId
 * @returns {null|{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>}}
 */
export function symboolPerPootje(net, { elements, diagrams }, diagramId) {
  const d = diagramId ? diagrams[diagramId] : null;
  if (!d || !net || (net.elementType !== "aarde" && net.elementType !== "voeding")) return null;
  const oud = d.nodes.filter((n) => n.elementId === net.id);
  if (!oud.length) return null;
  const draden = Object.values(elements).filter((e) => e?.elementType === "draad" && e.target === net.id && isPootje(elements[e.source]) && middenVan(d, elements, e.source));
  if (!draden.length) return null;
  const omhoog = net.elementType === "voeding";
  const paren = { ...(d.connectorVoorkomens || {}) };
  const lijnen = { ...(d.lijnen || {}) };
  const nieuw = [];
  // Wat er al staat: onderdelen en andere voorkomens (geen pootjes, en niet de oude punten van
  // dit net, die verdwijnen). Een nieuw symbool mag daar niet op landen, ook niet op een ander nieuw.
  const m = maatVan(net.elementType);
  const vak = (c) => ({ x0: c.x - m.w / 2, y0: c.y - m.h / 2, x1: c.x + m.w / 2, y1: c.y + m.h / 2 });
  const bezet = d.nodes
    .filter((n) => n.elementId !== net.id && !elements[n.elementId]?.data?.randVan && elements[n.elementId]?.elementType !== "draad")
    .map((n) => ({ x0: n.position?.x || 0, y0: n.position?.y || 0, x1: (n.position?.x || 0) + (n.size?.width ?? NET_MAAT), y1: (n.position?.y || 0) + (n.size?.height ?? NET_MAAT) }));
  const botst = (c) => { const a = vak(c); return bezet.some((b) => a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1); };
  for (const e of draden) {
    const pen = middenVan(d, elements, e.source);
    const r = richtingVan(d, elements, e.source) || { x: 0, y: omhoog ? -1 : 1 };
    const opzij = r.y === 0;
    // De eerste vrije plek: twee stappen naar buiten, anders verder naar buiten (tot acht stappen).
    let plek = null;
    for (let stap = 2; stap <= 8 && !plek; stap += 2) {
      const uit = { x: opRaster(pen.x + r.x * stap * RASTER), y: opRaster(pen.y + r.y * stap * RASTER) };
      const kandidaat = opzij ? { x: uit.x, y: uit.y + (omhoog ? -2 : 2) * RASTER } : uit;
      if (!botst(kandidaat)) plek = kandidaat;
    }
    plek ??= { x: opRaster(pen.x + r.x * 2 * RASTER), y: opRaster(pen.y + r.y * 2 * RASTER) + (opzij ? (omhoog ? -2 : 2) * RASTER : 0) };
    bezet.push(vak(plek));
    const bron = d.nodes.find((n) => n.elementId === e.source);
    const node = netNode(net.id, net.elementType, plek, `${net.id}__bij_${e.source}`);
    nieuw.push(node);
    paren[e.id] = { bronNodeId: idVan(bron), doelNodeId: idVan(node) };
    // Rechtdoor naar het symbool, of met één knik als het pootje opzij wijst.
    const { knikken: _weg, ...rest } = lijnen[e.id] || {};
    const knikken = opzij && plek.x !== pen.x ? [{ x: plek.x, y: pen.y }] : [];
    if (knikken.length) lijnen[e.id] = { ...rest, knikken };
    else if (Object.keys(rest).length) lijnen[e.id] = rest;
    else delete lijnen[e.id];
  }
  // Oude voorkomens: weg als er nu geen draad meer aan hangt, maar alleen als er eerst wel een hing.
  const verhuisd = new Set(draden.map((e) => e.id));
  const hingIets = (vk) => Object.values(elements).some((e) => e?.elementType === "draad" && e.target === net.id && verhuisd.has(e.id) && (d.connectorVoorkomens?.[e.id] ? d.connectorVoorkomens[e.id].doelNodeId === idVan(vk) : oud.length === 1));
  const nieuweIds = new Set(nieuw.map(idVan));
  const nodes = [...d.nodes.filter((n) => !nieuweIds.has(idVan(n)) && (n.elementId !== net.id || !hingIets(n))), ...nieuw];
  const uit = { ...d, nodes, connectorVoorkomens: paren, lijnen };
  return JSON.stringify(uit) === JSON.stringify(d) ? null : { zet: {}, wis: [], diagrammen: { [d.id]: uit } };
}

/** Alle aarde- en voedingsnetten van een diagram met een eigen symbool bij elk pootje (zie `symboolPerPootje`). */
export function symbolenPerPootje({ elements, diagrams }, diagramId) {
  const d0 = diagramId ? diagrams[diagramId] : null;
  if (!d0) return null;
  const netten = [...new Set(d0.nodes.map((n) => n.elementId))].map((id) => elements[id]).filter((e) => e?.elementType === "aarde" || e?.elementType === "voeding");
  let stand = { elements, diagrams };
  let iets = false;
  for (const net of netten) {
    const w = symboolPerPootje(net, stand, diagramId);
    if (w) { stand = { elements, diagrams: { ...stand.diagrams, ...w.diagrammen } }; iets = true; }
  }
  return iets ? { zet: {}, wis: [], diagrammen: { [d0.id]: stand.diagrams[d0.id] } } : null;
}

/**
 * Aarde of voeding **per groepje** (12-12, Mark: "de aarde losknippen en bij elk groepje los
 * zetten; dat scheelt lijnen"). De pootjes op dit net die dicht bij elkaar liggen (binnen
 * `afstand`, ketting na ketting) vormen een groepje; elk groepje krijgt één eigen symbool, onder
 * het groepje (aarde) of erboven (voeding), op de eerste vrije plek. De draden van het groepje gaan
 * daarna opnieuw, naar dat symbool. Een eenzaam pootje is een groepje van één. De schakeling blijft
 * gelijk: het blijft hetzelfde net, alleen met meer voorkomens.
 * @param {number} [afstand] - in eenheden; standaard 100 (vijf keer de steek van de pootjes)
 */
export function symboolPerGroepje(net, stand, diagramId, { afstand = 100 } = {}) {
  const { elements, diagrams } = stand;
  const d = diagramId ? diagrams[diagramId] : null;
  if (!d || !net || (net.elementType !== "aarde" && net.elementType !== "voeding")) return null;
  const oud = d.nodes.filter((n) => n.elementId === net.id);
  if (!oud.length) return null;
  const draden = Object.values(elements)
    .filter((e) => e?.elementType === "draad" && e.target === net.id && isPootje(elements[e.source]) && middenVan(d, elements, e.source))
    .map((e) => ({ e, pen: /** @type {{x: number, y: number}} */ (middenVan(d, elements, e.source)) }));
  if (!draden.length) return null;
  // Groepjes: wie binnen `afstand` van een ander pootje van het groepje ligt, hoort erbij.
  const groep = draden.map((_, i) => i);
  const wortel = (i) => (groep[i] === i ? i : (groep[i] = wortel(groep[i])));
  for (let i = 0; i < draden.length; i++) for (let j = i + 1; j < draden.length; j++) {
    const [a, b] = [draden[i].pen, draden[j].pen];
    if (Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= afstand) groep[wortel(i)] = wortel(j);
  }
  const groepjes = new Map();
  draden.forEach((x, i) => { const w = wortel(i); if (!groepjes.has(w)) groepjes.set(w, []); groepjes.get(w).push(x); });
  const omhoog = net.elementType === "voeding";
  const m = maatVan(net.elementType);
  const vak = (c) => ({ x0: c.x - m.w / 2 - RASTER, y0: c.y - m.h / 2 - RASTER, x1: c.x + m.w / 2 + RASTER, y1: c.y + m.h / 2 + RASTER });
  const bezet = d.nodes
    .filter((n) => n.elementId !== net.id && !elements[n.elementId]?.data?.randVan && elements[n.elementId]?.elementType !== "draad")
    .map((n) => ({ x0: n.position?.x || 0, y0: n.position?.y || 0, x1: (n.position?.x || 0) + (n.size?.width ?? NET_MAAT), y1: (n.position?.y || 0) + (n.size?.height ?? NET_MAAT) }));
  const botst = (c) => { const a = vak(c); return bezet.some((b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1); };
  const paren = { ...(d.connectorVoorkomens || {}) };
  const lijnen = { ...(d.lijnen || {}) };
  const nieuw = [];
  for (const leden of groepjes.values()) {
    // Onder het laagste pootje (aarde) of boven het hoogste (voeding), onder het midden van het groepje.
    const xs = leden.map((l) => l.pen.x).sort((a, b) => a - b);
    const x = opRaster(xs[Math.floor((xs.length - 1) / 2)]);
    const rand = omhoog ? Math.min(...leden.map((l) => l.pen.y)) : Math.max(...leden.map((l) => l.pen.y));
    const teken = omhoog ? -1 : 1;
    let plek = null;
    for (let stap = 3; stap <= 15 && !plek; stap++) for (const dx of [0, -2, 2, -4, 4, -6, 6]) {
      const c = { x: x + dx * RASTER, y: opRaster(rand + teken * stap * RASTER) };
      if (!botst(c)) { plek = c; break; }
    }
    plek ??= { x, y: opRaster(rand + teken * 3 * RASTER) };
    bezet.push(vak(plek));
    const node = netNode(net.id, net.elementType, plek, `${net.id}__groep_${leden[0].e.source}`);
    nieuw.push(node);
    for (const { e } of leden) {
      const bron = d.nodes.find((n) => n.elementId === e.source);
      paren[e.id] = { bronNodeId: idVan(bron), doelNodeId: idVan(node) };
      const { knikken: _weg, ...rest } = lijnen[e.id] || {};
      if (Object.keys(rest).length) lijnen[e.id] = rest;
      else delete lijnen[e.id];
    }
  }
  // De oude voorkomens van dit net verdwijnen: elke draad hangt nu aan het symbool van zijn groepje.
  const nodes = [...d.nodes.filter((n) => n.elementId !== net.id), ...nieuw];
  const verschoven = { ...d, nodes, connectorVoorkomens: paren, lijnen };
  const st2 = { elements, diagrams: { ...diagrams, [d.id]: verschoven } };
  const gelegd = legSelectieOpnieuw([net.id], st2, diagramId);
  const uit = gelegd ? gelegd.diagrammen[d.id] : verschoven;
  return JSON.stringify(uit) === JSON.stringify(d) ? null : { zet: {}, wis: [], diagrammen: { [d.id]: uit } };
}

/** Alle aarde- en voedingsnetten van een diagram met een eigen symbool per groepje (zie `symboolPerGroepje`). */
export function symbolenPerGroepje({ elements, diagrams }, diagramId) {
  const d0 = diagramId ? diagrams[diagramId] : null;
  if (!d0) return null;
  const netten = [...new Set(d0.nodes.map((n) => n.elementId))].map((id) => elements[id]).filter((e) => e?.elementType === "aarde" || e?.elementType === "voeding");
  let stand = { elements, diagrams };
  let iets = false;
  for (const net of netten) {
    const w = symboolPerGroepje(net, stand, diagramId);
    if (w) { stand = { elements, diagrams: { ...stand.diagrams, ...w.diagrammen } }; iets = true; }
  }
  return iets ? { zet: {}, wis: [], diagrammen: { [d0.id]: stand.diagrams[d0.id] } } : null;
}

/**
 * Wat er met een onderdeel mee uit het model gaat (hook `naVerwijderen`): zijn pootjes, en een
 * naamloos net waar daarna niets meer aan hangt. Een net met een naam, aarde en voeding blijven:
 * die zijn zelf iets in het model. De aansluitingen van de pootjes neemt de store mee.
 * @param {{id: string}} onderdeel - het verwijderde onderdeel
 * @param {Record<string, any>} elements - de stand ná het verwijderen
 * @returns {string[]} element-id's die ook weg moeten
 */
export function meeMetOnderdeel(onderdeel, elements) {
  const pootjes = new Set(Object.values(elements || {}).filter((e) => isPootje(e) && e.data?.randVan === onderdeel.id).map((e) => e.id));
  const draden = Object.values(elements || {}).filter((e) => e?.elementType === "draad");
  const geraakt = new Set(draden.filter((e) => pootjes.has(e.source)).map((e) => e.target));
  const leeg = [...geraakt].filter((id) => elements[id]?.elementType === "net" && !elements[id].naam && !draden.some((e) => e.target === id && !pootjes.has(e.source)));
  return [...pootjes, ...leeg];
}

/**
 * Voer een wijziging door in de store.
 * @param {any} s - store-state met acties (patchElementen, patchDiagrammen)
 * @param {null|{zet?: Record<string, any>, wis?: string[], diagrammen?: Record<string, any>}} wijziging
 * @returns {boolean} of er iets gewijzigd is
 */
export function pasToe(s, wijziging) {
  if (!wijziging) return false;
  const { zet = {}, wis = [], diagrammen = {} } = wijziging;
  if (!Object.keys(zet).length && !wis.length && !Object.keys(diagrammen).length) return false;
  if (Object.keys(zet).length || wis.length) s.patchElementen({ zet, wis });
  if (Object.keys(diagrammen).length) s.patchDiagrammen({ zet: diagrammen });
  return true;
}

/**
 * Onderdelen **uit elkaar schuiven** (12-12, Mark): onderdelen die over elkaar heen liggen (zoals
 * na een import uit een gegenereerd KiCad-schema) schuiven naar de dichtstbijzijnde vrije plek;
 * daarna gaan de draden opnieuw. Het grootste onderdeel blijft staan, de kleinere wijken. Een
 * onderdeel schuift in stappen van twee rasters (de steek van de pootjes), zodat pootjes op het
 * raster blijven. Een label of symbool van een net dat aan een pootje van een verschoven onderdeel
 * zit, schuift mee. Alleen de tekening verandert, de schakeling niet.
 * @param {null|string[]} elementIds - null: het hele diagram; anders schuiven alleen deze
 *   onderdelen (de andere staan vast)
 * @returns {null|{zet: {}, wis: [], diagrammen: Record<string, any>}}
 */
export function schuifUitElkaar(elementIds, stand, diagramId) {
  const { elements, diagrams } = stand;
  const d0 = diagramId ? diagrams[diagramId] : null;
  if (!d0) return null;
  // Eerst de pootjes op het raster (wat daarna nog schuift, schuift dan niet meer terug over een buur).
  // Bij een selectie alleen de geselecteerde: de rest blijft precies staan.
  const gerasterd = pootjesOpRaster(elementIds || [...new Set(d0.nodes.map((n) => elements[n.elementId]?.data?.randVan).filter(Boolean))], stand, diagramId);
  const d = gerasterd ? gerasterd.diagrammen[diagramId] : d0;
  const MARGE = RASTER;
  const STAP = 2 * RASTER;
  // Onderdelen: knopen met pootjes. Hun vlak omvat de pootjes, plus een marge.
  const pennenVan = new Map();
  for (const n of d.nodes) {
    const el = elements[n.elementId];
    if (isPootje(el)) {
      const g = el.data?.randVan;
      if (!pennenVan.has(g)) pennenVan.set(g, []);
      pennenVan.get(g).push(n);
    }
  }
  const delen = d.nodes.filter((n) => pennenVan.has(n.elementId) && n.size?.width);
  if (delen.length < 2) return null;
  const vlakVan = (n, dx = 0, dy = 0, marge = 0) => {
    const x = (n.position?.x || 0) + dx, y = (n.position?.y || 0) + dy;
    let x0 = x, y0 = y, x1 = x + n.size.width, y1 = y + n.size.height;
    for (const p of pennenVan.get(n.elementId) || []) {
      const px = x + (p.position?.x || 0), py = y + (p.position?.y || 0);
      x0 = Math.min(x0, px); y0 = Math.min(y0, py);
      x1 = Math.max(x1, px + (p.size?.width ?? POOTJE_MAAT)); y1 = Math.max(y1, py + (p.size?.height ?? POOTJE_MAAT));
    }
    return { x0: x0 - marge, y0: y0 - marge, x1: x1 + marge, y1: y1 + marge };
  };
  const overlapt = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const mag = elementIds ? new Set(elementIds) : null;
  const vast = delen.filter((n) => mag && !mag.has(n.elementId));
  const beweeglijk = delen
    .filter((n) => !mag || mag.has(n.elementId))
    .sort((a, b) => b.size.width * b.size.height - a.size.width * a.size.height || (a.position?.y || 0) - (b.position?.y || 0) || (a.position?.x || 0) - (b.position?.x || 0));
  const geplaatst = vast.map((n) => vlakVan(n));
  // Kandidaten rond de huidige plek, de dichtstbijzijnde eerst.
  const kandidaten = [];
  for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) if (i || j) kandidaten.push([i * STAP, j * STAP]);
  kandidaten.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
  const schuif = new Map();
  for (const n of beweeglijk) {
    // Alleen wat echt over een ander ligt wijkt; de nieuwe plek houdt dan een raster afstand.
    let v = vlakVan(n);
    if (geplaatst.some((g) => overlapt(v, g))) {
      const vrij = kandidaten.find(([dx, dy]) => {
        const w = vlakVan(n, dx, dy, MARGE);
        return !geplaatst.some((g) => overlapt(w, g));
      });
      if (vrij) {
        schuif.set(n.elementId, { dx: vrij[0], dy: vrij[1] });
        v = vlakVan(n, vrij[0], vrij[1]);
      }
    }
    geplaatst.push(v);
  }
  if (!schuif.size) return gerasterd;
  // Punten van netten die aan een pootje van een verschoven onderdeel zitten (het dichtstbijzijnde
  // pootje, binnen anderhalf raster), schuiven mee.
  const pootjesMidden = [];
  for (const [g, pennen] of pennenVan) for (const p of pennen) {
    const m = middenVan(d, elements, p.elementId);
    if (m) pootjesMidden.push({ gastheer: g, m });
  }
  const netMee = new Map();
  for (const n of d.nodes) {
    const el = elements[n.elementId];
    if (!isNet(el)) continue;
    const c = middenVanNet(n, el.elementType);
    let best = null, afstand = Infinity;
    for (const p of pootjesMidden) {
      const a = Math.hypot(p.m.x - c.x, p.m.y - c.y);
      if (a < afstand) { afstand = a; best = p; }
    }
    if (best && afstand <= 1.5 * RASTER && schuif.has(best.gastheer)) netMee.set(idVan(n), schuif.get(best.gastheer));
  }
  const verschoven = {
    ...d,
    nodes: d.nodes.map((n) => {
      const s = schuif.get(n.elementId) || (isNet(elements[n.elementId]) ? netMee.get(idVan(n)) : null);
      return s && !isPootje(elements[n.elementId]) ? { ...n, position: { x: (n.position?.x || 0) + s.dx, y: (n.position?.y || 0) + s.dy } } : n;
    }),
  };
  const stand1 = { elements, diagrams: { ...diagrams, [d.id]: verschoven } };
  let gelegd;
  if (!mag) gelegd = legAlleDraden(stand1, diagramId);
  else {
    // De verschoven onderdelen, en de netten waarvan een draad nu door een verschoven onderdeel loopt.
    const ids = new Set(schuif.keys());
    const vlakken = [...schuif.keys()].map((id) => vlakVan(verschoven.nodes.find((n) => n.elementId === id)));
    for (const e of Object.values(elements)) {
      if (e?.elementType !== "draad" || !isNet(elements[e.target])) continue;
      const pt = puntenVanDraad(verschoven, elements, e);
      if (pt?.some((p, i) => i > 0 && vlakken.some((v) => overlapt({ x0: Math.min(p.x, pt[i - 1].x), y0: Math.min(p.y, pt[i - 1].y), x1: Math.max(p.x, pt[i - 1].x) + 0.1, y1: Math.max(p.y, pt[i - 1].y) + 0.1 }, v)))) ids.add(e.target);
    }
    gelegd = legSelectieOpnieuw([...ids], stand1, diagramId);
  }
  return { zet: {}, wis: [], diagrammen: { [d.id]: gelegd ? gelegd.diagrammen[d.id] : verschoven } };
}
