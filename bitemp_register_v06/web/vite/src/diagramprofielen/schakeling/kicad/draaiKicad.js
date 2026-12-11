// @ts-check
/**
 * draaiKicad — een onderdeel dat uit KiCad komt draaien of spiegelen in Omnium.
 *
 * Een geïmporteerd onderdeel heeft zijn tekening in de stand waarin het in KiCad stond. Draaien
 * gaat daarom terug naar de bron: het symbool uit het bronbestand van het blad wordt opnieuw
 * getekend in de nieuwe stand, precies zoals KiCad het zou doen. De stand staat op het element
 * (`data.kicadStand`: de hoek en de spiegeling van KiCad); de export schrijft hem terug
 * (naarKicad.js), dus het onderdeel staat daarna in KiCad net zo.
 *
 * De stand van KiCad: een hoek van 0, 90, 180 of 270 graden en daarna spiegelen om de x- of de
 * y-as. Draaien en spiegelen hier zijn een afbeelding op het scherm (een kwartslag met de klok
 * mee, links-rechts spiegelen); de nieuwe stand van KiCad is de stand die hetzelfde beeld geeft.
 */
import { leesSexpr, tak, takken, waarde, getal } from "./sexpr.js";
import { leesBibliotheek, leesSymbool, maakAfbeelding } from "./leesKicad.js";
import { tekenSymbool } from "./naarCoreModel.js";
import { veldWeergave, veldStand } from "./kicadSymbolen.js";
import { POOTJE_MAAT } from "../vormen.js";

const n1 = (v) => Math.round(v * 10) / 10;
const zelfde = (a, b) => Math.abs(a - b) < 1e-6;

/** De stand als matrix op het scherm: [a, b, c, d] met (x, y) → (a·x + b·y, c·x + d·y). */
function matrixVan(hoek, spiegel) {
  const beeld = maakAfbeelding(hoek, spiegel);
  const [a, c] = beeld([1, 0]);
  const [b, d] = beeld([0, 1]);
  return [a, b, c, d];
}
const maal = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3]];
/** De inverse van een draaiing of spiegeling is haar getransponeerde. */
const omgekeerd = (m) => [m[0], m[2], m[1], m[3]];

/**
 * De stand van KiCad die deze matrix geeft. Hetzelfde beeld is op meer manieren te schrijven
 * (180 graden met spiegelen om x is spiegelen om y): kies wat het dichtst bij `vanaf` ligt, zoals
 * KiCad zelf doet (spiegelen laat de hoek staan, draaien de spiegeling).
 */
function standVan(m, vanaf) {
  let beste = null;
  let laagste = Infinity;
  for (const spiegel of [null, "x", "y"]) {
    for (const hoek of [0, 90, 180, 270]) {
      if (!matrixVan(hoek, spiegel).every((v, i) => zelfde(v, m[i]))) continue;
      const afstand = (hoek === vanaf.hoek ? 0 : 1) + (spiegel === (vanaf.spiegel || null) ? 0 : 1) + (spiegel ? 0.1 : 0);
      if (afstand < laagste) [beste, laagste] = [{ hoek, spiegel }, afstand];
    }
  }
  return beste;
}

/** De stand van een symbool in een bestand (`at … hoek` en `mirror`). */
export function standUitLijst(sym) {
  const m = waarde(sym, "mirror", null);
  return { hoek: ((getal(tak(sym, "at")?.[3]) % 360) + 360) % 360, spiegel: m === "x" || m === "y" ? m : null };
}

/**
 * De stand na een handeling op het scherm.
 * @param {{hoek: number, spiegel: string|null}} stand
 * @param {{kwartslag?: number, spiegel?: boolean}} hoe - kwartslagen met de klok mee (−1 = links), of links-rechts spiegelen
 */
export function nieuweStand(stand, hoe) {
  let m = matrixVan(stand.hoek, stand.spiegel);
  const slagen = (((hoe.kwartslag || 0) % 4) + 4) % 4;
  for (let i = 0; i < slagen; i++) m = maal([0, -1, 1, 0], m); // (x, y) → (−y, x): met de klok mee (y omlaag)
  if (hoe.spiegel) m = maal([-1, 0, 0, 1], m);
  return standVan(m, stand) || stand;
}

/**
 * Zet een geplaatst symbool (de lijst uit het bestand) in een andere stand: de hoek, `mirror`, en
 * de tekstvelden, die om de oorsprong van het symbool meedraaien. Werkt op de boom van `sexpr.js`
 * en op die van `sexprRuw.js` (getallen en `x`/`y` zijn in beide gewone atomen).
 * @returns {number[]} de afbeelding van de oude naar de nieuwe stand (matrix op het blad)
 */
export function zetStand(sym, nieuw) {
  const oud = standUitLijst(sym);
  const t = maal(matrixVan(nieuw.hoek, nieuw.spiegel), omgekeerd(matrixVan(oud.hoek, oud.spiegel)));
  const at = tak(sym, "at");
  if (!at) return t;
  const [ox, oy] = [getal(at[1]), getal(at[2])];
  at[3] = String(nieuw.hoek);
  const i = sym.findIndex((k) => Array.isArray(k) && k[0] === "mirror");
  if (i >= 0) sym.splice(i, 1);
  if (nieuw.spiegel) sym.splice(sym.indexOf(at) + 1, 0, ["mirror", nieuw.spiegel]);
  const rond = (v) => String(Math.round(v * 10000) / 10000);
  for (const p of takken(sym, "property")) {
    const pat = tak(p, "at");
    if (!pat) continue;
    const [dx, dy] = [getal(pat[1]) - ox, getal(pat[2]) - oy];
    pat[1] = rond(ox + t[0] * dx + t[1] * dy);
    pat[2] = rond(oy + t[2] * dx + t[3] * dy);
    // De tekst blijft zoals je hem zag (liggend, links of rechts uitgelijnd): KiCad draait en
    // spiegelt een veld met zijn symbool mee, dus hoek en uitlijning worden opnieuw berekend.
    const eff = tak(p, "effects");
    const just = eff ? tak(eff, "justify") : null;
    const oudeUitlijning = just?.includes("left") ? "left" : just?.includes("right") ? "right" : "";
    const zicht = veldWeergave(oud.hoek, oud.spiegel, getal(pat[3]), oudeUitlijning);
    const nu = veldStand(nieuw.hoek, nieuw.spiegel, zicht.as, zicht.uitlijning);
    pat[3] = nu.veldHoek;
    if (eff) {
      const rest = just ? just.slice(1).filter((x) => x !== "left" && x !== "right") : [];
      const nieuwJust = nu.uitlijning ? ["justify", nu.uitlijning, ...rest] : rest.length ? ["justify", ...rest] : null;
      const i = eff.indexOf(just);
      if (i >= 0 && nieuwJust) eff.splice(i, 1, nieuwJust);
      else if (i >= 0) eff.splice(i, 1);
      else if (nieuwJust) eff.push(nieuwJust);
    }
  }
  return t;
}

/** De laatst gelezen bronbestanden: een bestand ontleden kost tijd, draaien doe je vaak achter elkaar. */
/** @type {Map<string, {boom: any[], bibliotheek: any}>} */
const gelezen = new Map();
function leesBron(inhoud) {
  let uit = gelezen.get(inhoud);
  if (!uit) {
    const boom = leesSexpr(inhoud);
    uit = { boom, bibliotheek: leesBibliotheek(boom), bibliotheek2: leesBibliotheek(boom, { stijl: 2 }) };
    if (gelezen.size >= 6) gelezen.delete(gelezen.keys().next().value);
    gelezen.set(inhoud, uit);
  }
  return uit;
}

/** Het bronbestand en het symbool van een geïmporteerd onderdeel, of null. */
function bronVan(element, elements) {
  const m = /^(.*):b(\d+):([^:]+)$/.exec(String(element?.id || ""));
  if (!m) return null;
  const bron = elements[`${m[1]}:bron:${m[2]}`];
  if (bron?.elementType !== "bronbestand" || !bron.data?.inhoud) return null;
  const { boom, bibliotheek, bibliotheek2 } = leesBron(bron.data.inhoud);
  const sym = takken(boom, "symbol").find((s) => waarde(s, "uuid") === m[3]);
  return sym ? { sym, bibliotheek, bibliotheek2 } : null;
}

/** Een eigen kopie van een lijst (de gelezen boom blijft zoals hij is). */
const kopie = (k) => (Array.isArray(k) ? k.map(kopie) : k);

/**
 * Het symbool van een geïmporteerd onderdeel, getekend in een stand.
 * @returns {null|{t: ReturnType<typeof tekenSymbool>, pennen: any[]}}
 */
function getekendIn(bron, stand) {
  const sym = kopie(bron.sym);
  zetStand(sym, stand);
  const gelezenSym = leesSymbool(sym, bron.bibliotheek, "", [], bron.bibliotheek2);
  return { t: tekenSymbool(gelezenSym), pennen: gelezenSym.pennen };
}

/**
 * Waar het voorkomen van een geïmporteerd onderdeel in een stand hoort te staan als het niet
 * verplaatst is (de hoek van zijn vlak, px), of null als het geen bron heeft.
 */
export function plekInStand(element, elements, stand) {
  const bron = bronVan(element, elements);
  return bron ? getekendIn(bron, stand).t.positie : null;
}

/**
 * Draai of spiegel een geïmporteerd onderdeel (handeling van het elementtype). De oorsprong van
 * het symbool blijft op zijn plek; de pootjes verhuizen mee.
 * @param {any} element
 * @param {{kwartslag?: number, spiegel?: boolean}} hoe
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @param {string|null} diagramId
 * @returns {null|{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>}} null:
 *   dit onderdeel komt niet uit KiCad, of zijn bronbestand is er niet (meer)
 */
export function draaiGeimporteerd(element, hoe, { elements, diagrams }, diagramId) {
  const bron = bronVan(element, elements);
  if (!bron) return null;
  const oud = element.data?.kicadStand || standUitLijst(bron.sym);
  const nieuw = nieuweStand(oud, hoe);
  if (nieuw.hoek === oud.hoek && nieuw.spiegel === oud.spiegel) return null;
  const voor = getekendIn(bron, oud);
  const na = getekendIn(bron, nieuw);
  if (!voor || !na) return null;
  // De pootjes heten zoals bij het importeren (naarCoreModel.js): op nummer, dubbele met een accent.
  const plekVan = new Map();
  const gebruikt = new Set();
  for (const pen of na.pennen) {
    let pid = `${element.id}:p${pen.nummer || "x"}`;
    while (gebruikt.has(pid)) pid += "'";
    gebruikt.add(pid);
    plekVan.set(pid, na.t.lok([pen.x, pen.y]));
  }
  // Waar elk pootje lag en komt te liggen, relatief aan het vlak van het onderdeel.
  const plekWas = new Map();
  const gebruiktWas = new Set();
  for (const pen of voor.pennen) {
    let pid = `${element.id}:p${pen.nummer || "x"}`;
    while (gebruiktWas.has(pid)) pid += "'";
    gebruiktWas.add(pid);
    plekWas.set(pid, voor.t.lok([pen.x, pen.y]));
  }
  // De afbeelding van de oude naar de nieuwe stand, op het blad.
  const t = maal(matrixVan(nieuw.hoek, nieuw.spiegel), omgekeerd(matrixVan(oud.hoek, oud.spiegel)));
  const zet = { [element.id]: { ...element, data: { ...element.data, symbool: na.t.symbool, kicadStand: nieuw } } };
  /** @type {Record<string, any>} */
  const diagrammen = {};
  for (const d of Object.values(diagrams || {})) {
    if (diagramId && d.id !== diagramId) continue;
    if (!(d.nodes || []).some((n) => n.elementId === element.id)) continue;
    const gastheer = d.nodes.find((n) => n.elementId === element.id);
    const oorsprongNu = { x: (gastheer.position?.x || 0) - voor.t.positie.x, y: (gastheer.position?.y || 0) - voor.t.positie.y };
    // Een label of symbool dat alleen aan één pootje van dit onderdeel hangt (één draad op dat
    // voorkomen van het net) draait mee met zijn pootje: anders blijft het achter op de oude plek,
    // vaak onder het gedraaide onderdeel.
    /** @type {Map<string, {x: number, y: number}>} */
    const meegedraaid = new Map();
    const idVan = (n) => n?.nodeId ?? n?.elementId;
    const draden = Object.values(elements).filter((e) => e?.elementType === "draad");
    for (const e of draden) {
      if (!plekVan.has(e.source) || !plekWas.has(e.source)) continue;
      const voorkomens = d.nodes.filter((n) => n.elementId === e.target);
      const vk = voorkomens.find((n) => idVan(n) === d.connectorVoorkomens?.[e.id]?.doelNodeId) || (voorkomens.length === 1 ? voorkomens[0] : null);
      if (!vk) continue;
      const aantal = draden.filter((x) => x.target === e.target && (d.connectorVoorkomens?.[x.id] ? d.connectorVoorkomens[x.id].doelNodeId === idVan(vk) : voorkomens.length === 1)).length;
      if (aantal !== 1) continue;
      const [w, h] = [vk.size?.width ?? 8, vk.size?.height ?? 8];
      const [was, wordt] = [plekWas.get(e.source), plekVan.get(e.source)];
      // Pootje en punt in de coördinaten van het blad, vóór en na.
      const penWas = { x: oorsprongNu.x + voor.t.positie.x + was[0], y: oorsprongNu.y + voor.t.positie.y + was[1] };
      const penWordt = { x: oorsprongNu.x + na.t.positie.x + wordt[0], y: oorsprongNu.y + na.t.positie.y + wordt[1] };
      const [dx, dy] = [(vk.position?.x || 0) + w / 2 - penWas.x, (vk.position?.y || 0) + h / 2 - penWas.y];
      meegedraaid.set(idVan(vk), { x: n1(penWordt.x + t[0] * dx + t[1] * dy - w / 2), y: n1(penWordt.y + t[2] * dx + t[3] * dy - h / 2) });
    }
    diagrammen[d.id] = {
      ...d,
      nodes: d.nodes.map((n) => {
        if (meegedraaid.has(idVan(n))) return { ...n, position: meegedraaid.get(idVan(n)) };
        if (n.elementId === element.id) {
          // De oorsprong van het symbool blijft waar hij was (ook als het onderdeel hier verplaatst is).
          const oorsprong = { x: (n.position?.x || 0) - voor.t.positie.x, y: (n.position?.y || 0) - voor.t.positie.y };
          return { ...n, position: { x: n1(oorsprong.x + na.t.positie.x), y: n1(oorsprong.y + na.t.positie.y) }, size: { width: na.t.w, height: na.t.h } };
        }
        const plek = plekVan.get(n.elementId);
        return plek ? { ...n, position: { x: n1(plek[0] - POOTJE_MAAT / 2), y: n1(plek[1] - POOTJE_MAAT / 2) } } : n;
      }),
    };
  }
  return { zet, wis: [], diagrammen };
}
