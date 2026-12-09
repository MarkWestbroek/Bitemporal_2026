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
 *  - `legDradenOpnieuw`, `labelErbij`: handelingen in het rechtsklikmenu (motor: `acties`).
 *  - `voegNettenSamen`: twee netten worden één. Aarde en voeding winnen van een gewoon net, een
 *    naam wint van geen naam; twee verschillende namen gaan niet samen.
 *
 * Puur: elke functie leest de stand (`elements`, `diagrams`) en geeft een wijziging terug
 * (`{zet, wis, diagrammen}`), of `null` als er niets te doen is. `pasToe` voert haar door.
 */
import { NET_MAAT, AARDE_MAAT, VOEDING_MAAT, POOTJE_MAAT } from "./vormen.js";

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

/**
 * Draden opnieuw leggen (handeling, alleen weergave): de knikken van de draden gaan weg, zodat ze
 * zich opnieuw haaks leggen. Het model blijft wat het was.
 *
 *  - op een **net**: de draden die op dit voorkomen uitkomen. Een gewoon net met precies twee
 *    draden krijgt zijn punt weer op de hoek tussen de twee pootjes;
 *  - op een **onderdeel**: de draden van al zijn pootjes.
 *
 * @param {{id: string, elementType: string}} element - het net of het onderdeel
 * @param {string} [nodeId] - het voorkomen van het net waarop de handeling is gekozen
 */
export function legDradenOpnieuw(element, { elements, diagrams }, diagramId, nodeId = "") {
  const d = diagramId ? diagrams[diagramId] : null;
  if (!element || !d) return null;
  const lijnen = { ...(d.lijnen || {}) };
  let nodes = d.nodes;
  let gewijzigd = false;
  const zonderKnikken = (id) => {
    if (!lijnen[id]) return;
    const { knikken, ...rest } = lijnen[id];
    if (Object.keys(rest).length) lijnen[id] = rest;
    else delete lijnen[id];
    if (knikken?.length || !Object.keys(rest).length) gewijzigd = true;
  };
  if (isNet(element)) {
    const voorkomens = d.nodes.filter((n) => n.elementId === element.id);
    const vk = voorkomens.find((n) => idVan(n) === nodeId) || voorkomens[0];
    if (!vk) return null;
    const hier = dradenOp(elements, d, element.id, vk);
    hier.forEach((e) => zonderKnikken(e.id));
    if (element.elementType === "net" && hier.length === 2) {
      const [pa, pb] = hier.map((e) => middenVan(d, elements, e.source));
      if (pa && pb) {
        const node = netNode(element.id, "net", hoekpunt(pa, pb), vk.nodeId || null);
        if (node.position.x !== vk.position?.x || node.position.y !== vk.position?.y) gewijzigd = true;
        nodes = d.nodes.map((n) => (n === vk ? { ...n, ...node } : n));
      }
    }
  } else {
    const pootjes = new Set(Object.values(elements).filter((e) => e?.data?.randVan === element.id).map((e) => e.id));
    for (const e of Object.values(elements)) if (e?.elementType === "draad" && pootjes.has(e.source)) zonderKnikken(e.id);
  }
  return gewijzigd ? { zet: {}, wis: [], diagrammen: { [d.id]: { ...d, nodes, lijnen } } } : null;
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
