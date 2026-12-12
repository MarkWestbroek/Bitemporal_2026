// Patronen (12-12, Mark): veelvoorkomende stukjes schakeling steeds op dezelfde manier tekenen.
//
// Een patroon herkennen we aan de netlijst, niet aan de tekening. Het gaat om onderdelen met twee
// pootjes (weerstand, condensator, diode, spoel). Elk patroon zegt alleen hoe zo'n onderdeel
// **staat**; het onderdeel blijft waar het is, en de draden gaan daarna opnieuw.
//
//   1. naar aarde of voeding: staand, het pootje aan aarde onder (aan voeding boven);
//   2. ingangsweerstand: één pootje hangt alleen aan een label (een net dat op dit diagram verder
//      nergens aan zit). Liggend, het label aan de kant weg van waar het andere net heen gaat;
//   3. een condensator tussen twee pootjes van dezelfde chip (bv. tussen CAP en IN): staand, het
//      pootje met de hoogste chippoot boven. Een weerstand tussen twee chippoten (zoals R106 van
//      OUT2 naar IN2 op stem1) laten we liggen: Mark tekent die liggend, met het label ervoor.
//
// Wat al goed staat, blijft staan. Gespiegeld of niet maakt voor deze onderdelen niet uit.

import { netVan, legSelectieOpnieuw, schuifUitElkaar } from "./bedraad.js";
import { draaiOnderdeel } from "./plaats.js";
import { draaiGeimporteerd } from "./kicad/draaiKicad.js";
import { POOTJE_MAAT } from "./vormen.js";

const isPootje = (el) => el?.elementType === "pootje";
const SOORT_VAN_NET = new Set(["net", "aarde", "voeding"]);

/** Het midden van een pootje op het diagram, of null. */
function midden(d, elements, pootjeId) {
  const pen = d.nodes.find((n) => n.elementId === pootjeId);
  const g = pen && d.nodes.find((n) => n.elementId === elements[pootjeId]?.data?.randVan);
  if (!g) return null;
  return {
    x: (g.position?.x || 0) + (pen.position?.x || 0) + (pen.size?.width ?? POOTJE_MAAT) / 2,
    y: (g.position?.y || 0) + (pen.position?.y || 0) + (pen.size?.height ?? POOTJE_MAAT) / 2,
  };
}

/** De pootjes (op dit diagram) aan een net, behalve die van `behalve`. */
function pootjesAanNet(d, elements, netId, behalve) {
  const uit = [];
  for (const e of Object.values(elements)) {
    if (e?.elementType !== "draad" || e.target !== netId) continue;
    const p = elements[e.source];
    if (!isPootje(p) || p.data?.randVan === behalve) continue;
    if (d.nodes.some((n) => n.elementId === p.id)) uit.push(p);
  }
  return uit;
}

/**
 * Welk patroon past op dit onderdeel, en hoe moet het dan staan?
 * @returns {null|{patroon: string, eerste: string, richting: {x: number, y: number}}} `richting`:
 *   de gewenste richting van pootje `eerste` naar het andere pootje
 */
export function patroonVan(onderdeel, d, elements) {
  const pennen = Object.values(elements).filter((e) => isPootje(e) && e.data?.randVan === onderdeel.id && d.nodes.some((n) => n.elementId === e.id));
  if (pennen.length !== 2) return null;
  const netten = pennen.map((p) => netVan(elements, p.id));
  const soort = netten.map((n) => elements[n || ""]?.elementType);
  if (!netten.every(Boolean) || !soort.every((s) => SOORT_VAN_NET.has(s))) return null;
  // 1. Naar aarde of voeding (niet allebei).
  const i = soort.findIndex((s) => s === "aarde" || s === "voeding");
  if (i >= 0 && soort.filter((s) => s === "aarde" || s === "voeding").length === 1) {
    // Van het pootje aan aarde naar het andere: omhoog; bij voeding omlaag.
    return { patroon: "naar-aarde", eerste: pennen[i].id, richting: { x: 0, y: soort[i] === "aarde" ? -1 : 1 } };
  }
  if (i >= 0) return null;
  const anderen = netten.map((n) => pootjesAanNet(d, elements, n, onderdeel.id));
  // 2. Ingangsweerstand: het ene net heeft verder niets op dit diagram, het andere wel.
  const los = anderen.findIndex((a) => a.length === 0);
  if (los >= 0 && anderen[1 - los].length > 0) {
    const ik = midden(d, elements, pennen[0].id);
    const daar = anderen[1 - los].map((p) => midden(d, elements, p.id)).filter(Boolean);
    if (!ik || !daar.length) return null;
    const cx = daar.reduce((s, p) => s + p.x, 0) / daar.length;
    // Van het label-pootje naar het andere: naar de kant waar het andere net heen gaat.
    return { patroon: "ingang", eerste: pennen[los].id, richting: { x: cx >= ik.x ? 1 : -1, y: 0 } };
  }
  // 3. Een condensator tussen twee pootjes van dezelfde chip (een onderdeel met meer dan twee pootjes).
  if (onderdeel.elementType !== "condensator") return null;
  const telPennen = (g) => Object.values(elements).filter((e) => isPootje(e) && e.data?.randVan === g).length;
  const chipPoten = anderen.map((a) => a.filter((p) => telPennen(p.data?.randVan) > 2));
  const chip = chipPoten[0].map((p) => p.data?.randVan).find((g) => chipPoten[1].some((q) => q.data?.randVan === g));
  if (chip) {
    const y = chipPoten.map((a) => Math.min(...a.filter((p) => p.data?.randVan === chip).map((p) => midden(d, elements, p.id)?.y ?? Infinity)));
    const boven = y[0] <= y[1] ? 0 : 1;
    return { patroon: "chip", eerste: pennen[boven].id, richting: { x: 0, y: 1 } };
  }
  return null;
}

/** Klopt de stand: ligt het andere pootje vanaf `eerste` in `richting`? */
function staatGoed(d, elements, onderdeel, { eerste, richting }) {
  const pennen = Object.values(elements).filter((e) => isPootje(e) && e.data?.randVan === onderdeel.id);
  const a = midden(d, elements, eerste);
  const b = midden(d, elements, pennen.find((p) => p.id !== eerste)?.id || "");
  if (!a || !b) return false;
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  return richting.x ? Math.sign(dx) === richting.x && Math.abs(dx) > Math.abs(dy) : Math.sign(dy) === richting.y && Math.abs(dy) > Math.abs(dx);
}

/**
 * Zet de onderdelen op het diagram (of alleen `elementIds`) volgens hun patroon, schuift een
 * gedraaid onderdeel dat nu over een ander ligt opzij, en legt hun draden opnieuw. Null als er
 * niets te doen is.
 * @param {null|string[]} elementIds
 * @returns {null|{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>, patronen: Record<string, string>}}
 */
export function zetInPatroon(elementIds, stand, diagramId) {
  const d0 = diagramId ? stand.diagrams[diagramId] : null;
  if (!d0) return null;
  let elements = stand.elements;
  let diagrams = stand.diagrams;
  const zet = {};
  /** @type {Record<string, string>} */
  const patronen = {};
  const kandidaten = (elementIds || d0.nodes.map((n) => n.elementId)).filter((id, i, a) => a.indexOf(id) === i && elements[id] && !isPootje(elements[id]) && !SOORT_VAN_NET.has(elements[id].elementType));
  for (const id of kandidaten) {
    const d = diagrams[diagramId];
    const el = elements[id];
    const wens = patroonVan(el, d, elements);
    if (!wens || staatGoed(d, elements, el, wens)) continue;
    // Probeer de kwartslagen; de eerste die goed staat wint.
    for (const kwartslag of [1, -1, 2]) {
      const w = draaiOnderdeel(el, { kwartslag }, { elements, diagrams }, diagramId) || draaiGeimporteerd(el, { kwartslag }, { elements, diagrams }, diagramId);
      if (!w) break;
      const e2 = { ...elements, ...w.zet };
      const d2 = { ...diagrams, ...w.diagrammen };
      if (staatGoed(d2[diagramId], e2, e2[id], wens)) {
        elements = e2;
        diagrams = d2;
        Object.assign(zet, w.zet);
        patronen[id] = wens.patroon;
        break;
      }
    }
  }
  const gedraaid = Object.keys(patronen);
  if (!gedraaid.length) return null;
  // Een gedraaid onderdeel kan nu over een buur heen liggen: dan schuift het (alleen het gedraaide)
  // naar een vrije plek. Daarna, of anders meteen, gaan de draden opnieuw.
  const gelegd = schuifUitElkaar(gedraaid, { elements, diagrams }, diagramId) || legSelectieOpnieuw(gedraaid, { elements, diagrams }, diagramId);
  return { zet, wis: [], diagrammen: { [diagramId]: gelegd ? gelegd.diagrammen[diagramId] : diagrams[diagramId] }, patronen };
}
