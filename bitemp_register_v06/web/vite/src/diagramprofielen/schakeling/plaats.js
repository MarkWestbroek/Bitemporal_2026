// @ts-check
/**
 * plaats — een onderdeel met zijn symbool en pootjes neerzetten: de tekening uit een symbool van
 * de bibliotheek (`voorbeelden/symbolen.js`), en wat er bij het plaatsen in de Studio ontstaat
 * (hook `naPlaatsen` op het onderdeel: het symbool, de pootjes op hun plek en de volgende vrije
 * naam, R7). Puur: geen store, geen React. De voorbeelden (`voorbeelden/bouw.js`) gebruiken
 * dezelfde tekenfunctie.
 *
 * Maat: rastereenheden (1 = 10 px), zoals de symbolen.
 */
import { tekenSymbool } from "./kicad/naarCoreModel.js";
import { SYMBOLEN, icSymbool } from "./voorbeelden/symbolen.js";
import { POOTJE_MAAT } from "./vormen.js";
import { definitieVan, symboolVanDefinitie, pootjesUitDefinitie, versieVan, stempel, eenheidVan, deelLetter, stijlVan } from "./bibliotheek/definitie.js";
import { binnenkantVoorOnderdeel } from "./bibliotheek/binnenwerk.js";

/** Eén rastereenheid in mm: de maat van de tekenfunctie van de KiCad-lezer. */
export const MM = 1.27;
const PX = 10;

/** Draai (met de klok mee, in kwartslagen) en spiegel (links-rechts, vóór het draaien). */
function afbeelding(rot = 0, spiegel = false) {
  const slagen = ((Math.round(rot / 90) % 4) + 4) % 4;
  return ([x, y]) => {
    let p = [spiegel ? -x : x, y];
    for (let i = 0; i < slagen; i++) p = [-p[1], p[0]];
    return p;
  };
}

/**
 * De tekening van een symbool op (x, y), gedraaid en gespiegeld.
 * @param {any} symbool - uit SYMBOLEN, of van `icSymbool`
 * @param {number} x @param {number} y - het midden, in rastereenheden
 * @param {{rot?: number, spiegel?: boolean, nc?: string[], label?: string}} [opties]
 * @returns {{t: ReturnType<typeof tekenSymbool>, pennen: any[]}} `t`: positie, maat en `symbool`
 *   (voor `data.symbool`); `pennen`: de pootjes met hun aansluitpunt (mm) en richting
 */
export function tekenOnderdeel(symbool, x, y, opties = {}) {
  const beeld = afbeelding(opties.rot, opties.spiegel);
  const naarBlad = (p) => {
    const [dx, dy] = beeld(p);
    return [(x + dx) * MM, (y + dy) * MM];
  };
  const pennen = symbool.pennen.map(([naam, nummer, px, py, dx, dy, lengte, stijl]) => {
    const [bx, by] = naarBlad([px, py]);
    // Een bolletje (inverted) neemt het binnenste stuk van het pootje in (zoals KiCad).
    const kort = /inverted/.test(stijl || "") ? Math.max(0, lengte - 1) : lengte;
    return { naam, nummer, x: bx, y: by, richting: beeld([dx, dy]), lengte: kort * MM, verborgen: false, soort: "passive", nietAangesloten: (opties.nc || []).includes(nummer) || (opties.nc || []).includes(naam) };
  });
  const vormen = [...symbool.vormen, ...penStijlVormen(symbool.pennen)].map((v) => {
    if (v.soort === "lijn") return { ...v, punten: v.punten.map(naarBlad) };
    if (v.soort === "rechthoek") return { ...v, a: naarBlad(v.a), b: naarBlad(v.b) };
    if (v.soort === "cirkel") return { ...v, m: naarBlad(v.m), r: v.r * MM };
    // Tekst in het symbool (KiCad `text`, bv. "&" of "≥1" in een IEEE-symbool): tekenSymbool zet haar.
    if (v.soort === "tekst") return { ...v, op: naarBlad(v.op) };
    return { ...v, a: naarBlad(v.a), m: naarBlad(v.m), b: naarBlad(v.b) };
  });

  // Naam en waarde aan een kant waar geen pootje uitkomt.
  const xs = [];
  const ys = [];
  for (const v of vormen) {
    if (v.soort === "tekst") continue; // de maat komt van de tekening, niet van de teksten
    const pts = v.soort === "lijn" ? v.punten : v.soort === "rechthoek" ? [v.a, v.b] : v.soort === "cirkel" ? [[v.m[0] - v.r, v.m[1] - v.r], [v.m[0] + v.r, v.m[1] + v.r]] : [v.a, v.m, v.b];
    for (const p of pts) xs.push(p[0]), ys.push(p[1]);
  }
  const bezet = new Set(pennen.map((p) => (Math.abs(p.richting[0]) > 0.5 ? (p.richting[0] > 0 ? "links" : "rechts") : p.richting[1] > 0 ? "boven" : "onder")));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const kant = opties.label || (!bezet.has("boven") && !bezet.has("onder") ? "boven-onder" : !bezet.has("rechts") ? "rechts" : !bezet.has("links") ? "links" : !bezet.has("boven") ? "boven" : "onder");
  const veld = (rol) => {
    const tweede = rol === "waarde";
    // Op de hoek linksboven en linksonder: voor een IC of buis met pootjes aan alle kanten.
    if (kant === "hoek") return { x: x0, y: tweede ? y1 + 1.0 : y0 - 1.0, links: true };
    if (kant === "boven-onder") return { x: mx, y: tweede ? y1 + 1.1 : y0 - 1.1 };
    if (kant === "rechts") return { x: x1 + 0.6, y: my + (tweede ? 0.9 : -0.9), links: true };
    if (kant === "links") return { x: x0 - 0.6, y: my + (tweede ? 0.9 : -0.9), rechts: true };
    if (kant === "boven") return { x: mx, y: y0 - (tweede ? 1.1 : 2.8) };
    return { x: mx, y: y1 + (tweede ? 2.8 : 1.1) };
  };
  const t = tekenSymbool({
    x: x * MM,
    y: y * MM,
    vormen,
    pennen,
    velden: { Reference: { ...veld("naam"), hoek: 0 }, Value: { ...veld("waarde"), hoek: 0 } },
    pinNamenOffset: 0.4,
    pinNamenVerborgen: !symbool.toonNamen,
    pinNummersVerborgen: !symbool.toonNummers,
    gespiegeldX: false,
    staand: false,
  });
  return { t, pennen };
}

/**
 * De stijl van een pootje als vormen (KiCad tekent die bij het pootje, niet in de tekening): een
 * bolletje bij "inverted" (een negatie, bv. de uitgang van een NAND of de ingangen van De Morgan),
 * een driehoekje bij "clock". In rastereenheden, in de stand van het symbool zelf.
 * @param {any[]} pennen - `[naam, nummer, x, y, dx, dy, lengte, stijl?]`
 */
function penStijlVormen(pennen) {
  const uit = [];
  for (const [, , x, y, dx, dy, lengte, stijl] of pennen) {
    if (!stijl) continue;
    const binnen = [x + dx * lengte, y + dy * lengte];
    if (/inverted/.test(stijl)) uit.push({ soort: "cirkel", m: [binnen[0] - dx * 0.5, binnen[1] - dy * 0.5], r: 0.5, vul: "geen" });
    if (/_low$/.test(stijl)) {
      // De polariteitsdriehoek van IEEE (input_low, output_low, clock_low): buiten het symbool op het
      // pootje, de schuine zijde van een eenheid buiten naar een halve eenheid hoog op de rand.
      const [px, py] = Math.abs(dx) > 0.5 ? [0, -1] : [-1, 0];
      uit.push({ soort: "lijn", punten: [[binnen[0] - dx, binnen[1] - dy], [binnen[0] + px * 0.5, binnen[1] + py * 0.5], binnen], vul: "geen" });
    }
    if (/clock/.test(stijl)) {
      const [px, py] = [-dy, dx];
      uit.push({ soort: "lijn", punten: [[binnen[0] + px * 0.5, binnen[1] + py * 0.5], [binnen[0] + dx * 0.8, binnen[1] + dy * 0.8], [binnen[0] - px * 0.5, binnen[1] - py * 0.5]], vul: "geen" });
    }
  }
  return uit;
}

/** Het standaardsymbool per soort onderdeel (wat de taakbalk neerzet). */
const STANDAARD = {
  weerstand: "weerstand",
  potmeter: "potmeter",
  condensator: "condensator",
  spoel: "spoel",
  diode: "diode",
  led: "led",
  transistor: "npn",
  buis: "triode",
  trafo: "trafo",
  opamp: "opamp",
  regelaar: "regelaar",
  schakelaar: "schakelaar",
  kristal: "kristal",
  zekering: "zekering",
  stekker: "aansluiting",
};
const IC8 = icSymbool("ic", { links: [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]], rechts: [["8", "8"], ["7", "7"], ["6", "6"], ["5", "5"]], nok: true });
const BLOKJE = icSymbool("onderdeel", { links: [["1", "1"], ["2", "2"]], rechts: [["4", "4"], ["3", "3"]] });

/** Het symbool waarmee een nieuw element van dit type begint; `null` = geen (subschakeling, net). */
export function standaardSymbool(elementType) {
  if (STANDAARD[elementType]) return SYMBOLEN[STANDAARD[elementType]];
  if (elementType === "ic") return IC8;
  if (elementType === "onderdeel" || elementType === "relais") return BLOKJE;
  return null;
}

/**
 * Het symbool van dit onderdeel: uit zijn definitie als het die heeft (bibliotheek, 10-12), anders
 * het standaardsymbool van zijn soort.
 * @param {any} element @param {Record<string, any>} [elements]
 */
export function symboolVoor(element, elements) {
  const d = definitieVan(element, elements || {});
  return (d && symboolVanDefinitie(d, eenheidVan(element, d), stijlVan(element, d, elements))) || standaardSymbool(element?.elementType);
}

/** De letters van de referentie per soort (R1, C2, T3). */
const LETTERS = { weerstand: "R", potmeter: "RV", condensator: "C", spoel: "L", diode: "D", led: "D", transistor: "T", buis: "V", trafo: "TR", opamp: "U", regelaar: "U", ic: "U", onderdeel: "U", schakelaar: "SW", kristal: "Y", zekering: "F", relais: "K", stekker: "J" };

/**
 * De volgende vrije referentie voor dit soort onderdeel: R7 als R1 t/m R6 er zijn (ook als er
 * een gat zit: het hoogste nummer plus één, zoals KiCad).
 * @param {string} elementType
 * @param {Record<string, any>} elements
 * @param {string} [behalve] - id dat niet meetelt (het element zelf)
 */
export function volgendeReferentie(elementType, elements, behalve = "") {
  const letters = LETTERS[elementType] || "U";
  const patroon = new RegExp(`^${letters}(\\d+)[A-Z]?$`);
  let hoogste = 0;
  for (const e of Object.values(elements || {})) {
    if (!e || e.id === behalve || e.source) continue;
    const m = patroon.exec(String(e.data?.referentie || e.naam || ""));
    if (m) hoogste = Math.max(hoogste, Number(m[1]));
  }
  return `${letters}${hoogste + 1}`;
}

/**
 * De naam van een nieuw onderdeel: de volgende vrije referentie (R7), of bij een deel van een
 * meerdelig onderdeel de naam van zijn behuizing met de letter van het deel (U1A; stap 6).
 * @param {any} element @param {Record<string, any>} elements
 */
function naamVoor(element, elements) {
  const behuizing = element?.data?.behuizing ? elements?.[element.data.behuizing] : null;
  if (behuizing?.naam) return `${behuizing.naam}${deelLetter(element.data.eenheid)}`;
  return volgendeReferentie(element.elementType, elements, element.id);
}

/**
 * Wat er bij het plaatsen van een nieuw onderdeel ontstaat.
 * @param {{id: string, elementType: string, naam?: string, data?: any}} element - het geplaatste element
 * @param {{x: number, y: number}} positie - de linkerbovenhoek van zijn voorkomen op het diagram
 * @param {Record<string, any>} elements - de elementen van het model (voor de vrije naam)
 * @returns {null|{element: any, positie: {x: number, y: number}, maat: {width: number, height: number},
 *   pootjes: {element: any, positie: {x: number, y: number}, maat: {width: number, height: number}}[]}}
 *   `null` = dit type heeft geen symbool. `positie` ligt op het raster van 10 px, zodat de
 *   pootjes van twee onderdelen op één lijn kunnen liggen; die van de pootjes is relatief aan
 *   het onderdeel.
 */
export function onderdeelMetDelen(element, positie, elements) {
  const symbool = symboolVoor(element, elements);
  if (!symbool || element.data?.symbool) return null;
  const stand = { rot: 0, spiegel: false };
  // Met een definitie: naam, soort en de binding aan het veld komen daaruit (bibliotheek/definitie.js).
  const definitie = definitieVan(element, elements || {});
  const uitDefinitie = new Map((definitie ? pootjesUitDefinitie(definitie, element.id, eenheidVan(element, definitie)) : []).map((p) => [p.data.nummer, p]));
  const { t, pennen } = tekenOnderdeel(symbool, 0, 0, stand);
  // Het midden van het symbool op het raster; de hoek volgt daaruit.
  const hoek = { x: Math.round((positie.x - t.positie.x) / PX) * PX + t.positie.x, y: Math.round((positie.y - t.positie.y) / PX) * PX + t.positie.y };
  return {
    element: { ...element, naam: naamVoor(element, elements), data: { ...(element.data || {}), symbool: t.symbool, stand, ...(definitie ? { definitieVersie: versieVan(definitie), definitieStempel: stempel(definitie), ...binnenkantVoorOnderdeel(definitie) } : {}) } },
    positie: hoek,
    maat: { width: t.w, height: t.h },
    pootjes: pennen.map((pen) => {
      const [lx, ly] = t.lok([pen.x, pen.y]);
      const uitDef = uitDefinitie.get(String(pen.nummer));
      return {
        element: uitDef || { id: `${element.id}_p${pen.nummer}`, naam: pen.naam, elementType: "pootje", compartimenten: [], data: { randVan: element.id, nummer: pen.nummer, soort: "passief", ...(symbool.uitwisselbaar ? { uitwisselbaar: "a" } : {}) } },
        positie: { x: lx - POOTJE_MAAT / 2, y: ly - POOTJE_MAAT / 2 },
        maat: { width: POOTJE_MAAT, height: POOTJE_MAAT },
      };
    }),
  };
}

/**
 * Draai of spiegel een onderdeel op een diagram (handeling van het elementtype, stap C). Het
 * symbool wordt opnieuw getekend in de nieuwe stand, de pootjes verhuizen mee en het midden van
 * het symbool blijft op zijn plek; de draden leggen zich opnieuw. Weergave én model: de stand
 * staat op het element (`data.stand`), zoals het symbool zelf.
 *
 * Alleen voor een onderdeel dat in de Studio is geplaatst (het heeft `data.stand` en het
 * standaardsymbool van zijn soort). Een onderdeel uit KiCad draai je in KiCad: daar is KiCad de
 * tekentafel.
 * @param {any} element - het onderdeel
 * @param {{kwartslag?: number, spiegel?: boolean}} hoe - kwartslagen met de klok mee (−1 = links), of spiegelen
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @param {string|null} diagramId
 * @returns {null|{zet: Record<string, any>, wis: string[], diagrammen: Record<string, any>}}
 */
export function draaiOnderdeel(element, hoe, { elements, diagrams }, diagramId) {
  // Uit de definitie als die er is. Een onderdeel uit KiCad heeft geen `data.stand`: dan null, en
  // draait kicad/draaiKicad.js het.
  const symbool = symboolVoor(element, elements);
  const oud = element?.data?.stand;
  if (!symbool || !oud) return null;
  const nieuw = {
    rot: (((oud.rot || 0) + (hoe.kwartslag || 0) * 90) % 360 + 360) % 360,
    spiegel: hoe.spiegel ? !oud.spiegel : !!oud.spiegel,
  };
  const voor = tekenOnderdeel(symbool, 0, 0, oud).t;
  const { t, pennen } = tekenOnderdeel(symbool, 0, 0, nieuw);
  const zet = { [element.id]: { ...element, data: { ...element.data, symbool: t.symbool, stand: nieuw } } };
  const plekVan = new Map(pennen.map((pen) => [String(pen.nummer), t.lok([pen.x, pen.y])]));
  const pootjes = new Map(Object.values(elements).filter((e) => e?.elementType === "pootje" && e.data?.randVan === element.id).map((e) => [e.id, e]));
  /** @type {Record<string, any>} */
  const diagrammen = {};
  for (const d of Object.values(diagrams || {})) {
    if (diagramId && d.id !== diagramId) continue;
    if (!(d.nodes || []).some((n) => n.elementId === element.id)) continue;
    diagrammen[d.id] = {
      ...d,
      nodes: d.nodes.map((n) => {
        if (n.elementId === element.id) {
          // Het midden van het symbool (de oorsprong van de tekening) blijft waar het was.
          const oorsprong = { x: (n.position?.x || 0) - voor.positie.x, y: (n.position?.y || 0) - voor.positie.y };
          return { ...n, position: { x: oorsprong.x + t.positie.x, y: oorsprong.y + t.positie.y }, size: { width: t.w, height: t.h } };
        }
        const plek = pootjes.has(n.elementId) ? plekVan.get(String(pootjes.get(n.elementId).data?.nummer)) : null;
        return plek ? { ...n, position: { x: plek[0] - POOTJE_MAAT / 2, y: plek[1] - POOTJE_MAAT / 2 } } : n;
      }),
    };
  }
  return { zet, wis: [], diagrammen };
}
