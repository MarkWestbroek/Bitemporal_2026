// @ts-check
/**
 * voorbeelden/bouw — een schakeling uit een korte beschrijving als model en diagram van het
 * profiel "schakeling". Voor de voorbeelden en voor tests: je noemt de onderdelen met hun plek
 * en de netten met wat eraan hangt; de pootjes, de draden en hun routes volgen daaruit.
 *
 * Maat: rastereenheden (1 = 10 px). Een beschrijving:
 *
 *   bouwSchakeling({
 *     id: "spanningsdeler", naam: "Spanningsdeler",
 *     onderdelen: [["R1", "weerstand", "10k", 20, 10, { rot: 90 }], …],
 *     netten: [net("UIT", [20, 16], "R1.2", "R2.1"), aarde("R2.2"), voeding("+9V", "R1.1")],
 *   })
 *
 * Een verbinding is "R1.2" (onderdeel.pootje, op naam of nummer) of ["R1.2", [x, y], …] met
 * eigen knikpunten. Zonder knikpunten loopt de draad recht, of met één haakse knik: eerst in
 * de richting van het pootje, dan naar het net.
 */
import { tekenSymbool } from "../kicad/naarCoreModel.js";
import { SYMBOLEN } from "./symbolen.js";
import { POOTJE_MAAT, POORT_MAAT, NET_MAAT, AARDE_MAAT, VOEDING_MAAT } from "../vormen.js";
import { SCHAKELING_ID } from "../descriptor.js";

const MM = 1.27; // één rastereenheid in mm (de maat van de tekenfunctie van de KiCad-lezer)
const PX = 10;

/** Eén voorkomen van een net op `op`, met wat eraan hangt. */
export const net = (naam, op, ...aan) => ({ naam, soort: "net", voorkomens: [{ op, aan }] });
/** Aarde: elk genoemd pootje krijgt zijn eigen aardesymbool, twee eenheden voorbij het pootje. */
export const aarde = (...aan) => ({ naam: "GND", soort: "aarde", voorkomens: aan.map((a) => ({ op: null, aan: [a] })) });
/** Aarde op een eigen plek, met meer pootjes eraan. */
export const aardeBij = (op, ...aan) => ({ naam: "GND", soort: "aarde", voorkomens: [{ op, aan }] });
/** Voeding: elk genoemd pootje krijgt zijn eigen voedingssymbool. */
export const voeding = (naam, ...aan) => ({ naam, soort: "voeding", voorkomens: aan.map((a) => ({ op: null, aan: [a] })) });
/** Voeding op een eigen plek, met meer pootjes eraan. */
export const voedingBij = (naam, op, ...aan) => ({ naam, soort: "voeding", voorkomens: [{ op, aan }] });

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
 * @param {Object} spec
 * @param {string} spec.id
 * @param {string} spec.naam
 * @param {any[][]} spec.onderdelen - `[referentie, symbool, waarde, x, y, {rot?, spiegel?, nc?, label?}]`
 *   (`label`: waar naam en waarde staan: boven-onder, rechts, links, boven, onder of hoek);
 *   `symbool` is een naam uit SYMBOLEN of een symbool (icSymbool)
 * @param {any[]} spec.netten
 * @param {any[][]} [spec.notities] - `[x, y, breedte, tekst]`
 * @param {Record<string, any[]>} [spec.poorten] - de binnenkant van een subschakeling:
 *   `{naam: [pootje-id, x, y]}` zet een pootje van het blok (uit een ander diagram) los op dit
 *   diagram; een net verbindt ermee als "@naam"
 * @param {Record<string, string>} [spec.deelNetten] - aarde en voeding die meer diagrammen delen:
 *   "soort|naam" → net-id. Wordt aangevuld met wat hier ontstaat (hetzelfde object doorgeven).
 * @param {string} [spec.prefix]
 */
export function bouwSchakeling(spec) {
  const pre = spec.prefix || `vb:${spec.id}`;
  /** @type {Record<string, any>} */
  const elements = {};
  /** @type {any[]} */
  const nodes = [];
  /** @type {Record<string, any>} */
  const connectorVoorkomens = {};
  /** @type {Record<string, any>} */
  const lijnen = {};
  /** "R1.2" en "R1.naam" → {id, x, y (rastereenheden), uit: [dx, dy]} */
  const pootjes = new Map();

  for (const [ref, symboolNaam, waarde, x, y, opties = {}] of spec.onderdelen) {
    const symbool = typeof symboolNaam === "string" ? SYMBOLEN[symboolNaam] : symboolNaam;
    if (!symbool) throw new Error(`${spec.id}: onbekend symbool "${symboolNaam}" voor ${ref}`);
    if (symbool.blok) {
      // Subschakeling: een blok met zijn poorten op de rand; de binnenkant is een ander diagram.
      const [w, h] = symbool.blok;
      const id = `${pre}:${ref}`;
      elements[id] = { id, naam: ref, elementType: "subschakeling", compartimenten: [], data: { ...(opties.binnen ? { gedragDiagramId: opties.binnen } : {}), ...(waarde ? { beschrijving: waarde } : {}) } };
      nodes.push({ elementId: id, position: { x: (x - w / 2) * PX, y: (y - h / 2) * PX }, size: { width: w * PX, height: h * PX } });
      for (const [naam, nummer, px, py, dx, dy] of symbool.pennen) {
        const pid = `${id}.${nummer}`;
        elements[pid] = { id: pid, naam, elementType: "pootje", compartimenten: [], data: { randVan: id, nummer, soort: "onbepaald" } };
        nodes.push({ elementId: pid, position: { x: (px + w / 2) * PX - POOTJE_MAAT / 2, y: (py + h / 2) * PX - POOTJE_MAAT / 2 }, size: { width: POOTJE_MAAT, height: POOTJE_MAAT } });
        const info = { id: pid, x: x + px, y: y + py, uit: [-dx, -dy] };
        pootjes.set(`${ref}.${nummer}`, info);
        pootjes.set(`${ref}.${naam}`, info);
      }
      continue;
    }
    const beeld = afbeelding(opties.rot, opties.spiegel);
    const naarBlad = (p) => {
      const [dx, dy] = beeld(p);
      return [(x + dx) * MM, (y + dy) * MM];
    };
    const pennen = symbool.pennen.map(([naam, nummer, px, py, dx, dy, lengte]) => {
      const [bx, by] = naarBlad([px, py]);
      return { naam, nummer, x: bx, y: by, richting: beeld([dx, dy]), lengte: lengte * MM, verborgen: false, soort: "passive", nietAangesloten: (opties.nc || []).includes(nummer) || (opties.nc || []).includes(naam) };
    });
    const vormen = symbool.vormen.map((v) => {
      if (v.soort === "lijn") return { ...v, punten: v.punten.map(naarBlad) };
      if (v.soort === "rechthoek") return { ...v, a: naarBlad(v.a), b: naarBlad(v.b) };
      if (v.soort === "cirkel") return { ...v, m: naarBlad(v.m), r: v.r * MM };
      return { ...v, a: naarBlad(v.a), m: naarBlad(v.m), b: naarBlad(v.b) };
    });

    // Naam en waarde aan een kant waar geen pootje uitkomt.
    const xs = [];
    const ys = [];
    for (const v of vormen) {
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

    const id = `${pre}:${ref}`;
    if (elements[id]) throw new Error(`${spec.id}: onderdeel ${ref} staat er twee keer`);
    elements[id] = { id, naam: ref, elementType: opties.type || symbool.type, compartimenten: [], data: { ...(waarde ? { waarde } : {}), symbool: t.symbool } };
    nodes.push({ elementId: id, position: t.positie, size: { width: t.w, height: t.h } });
    for (const pen of pennen) {
      const pid = `${id}.${pen.nummer}`;
      elements[pid] = {
        id: pid,
        naam: pen.naam,
        elementType: "pootje",
        compartimenten: [],
        data: { randVan: id, nummer: pen.nummer, soort: "passief", ...(symbool.uitwisselbaar ? { uitwisselbaar: "a" } : {}), ...(pen.nietAangesloten ? { nietAangesloten: true } : {}) },
      };
      const [lx, ly] = t.lok([pen.x, pen.y]);
      nodes.push({ elementId: pid, position: { x: lx - POOTJE_MAAT / 2, y: ly - POOTJE_MAAT / 2 }, size: { width: POOTJE_MAAT, height: POOTJE_MAAT } });
      const info = { id: pid, x: pen.x / MM, y: pen.y / MM, uit: [-pen.richting[0], -pen.richting[1]] };
      pootjes.set(`${ref}.${pen.nummer}`, info);
      pootjes.set(`${ref}.${pen.naam}`, info);
    }
  }

  // ── Poorten: de pootjes van het blok, hier aan de binnenkant ─────────
  for (const [naam, [pid, x, y]] of Object.entries(spec.poorten || {})) {
    nodes.push({ elementId: pid, position: { x: x * PX - POORT_MAAT / 2, y: y * PX - POORT_MAAT / 2 }, size: { width: POORT_MAAT, height: POORT_MAAT } });
    pootjes.set(`@${naam}`, { id: pid, x, y, uit: [1, 0], binnen: true });
  }

  // ── Netten ───────────────────────────────────────────────────────────
  let naamloos = 0;
  const gedeeld = spec.deelNetten || null;
  const netIds = new Map(Object.entries(gedeeld || {}));
  const aangesloten = new Set();
  spec.netten.forEach((n) => {
    const sleutel = n.naam ? `${n.soort}|${n.naam}` : `anoniem|${++naamloos}`;
    if (!netIds.has(sleutel)) {
      const nid = `${pre}:net:${n.naam || `n${naamloos}`}`;
      netIds.set(sleutel, nid);
      if (gedeeld && n.naam && n.soort !== "net") gedeeld[sleutel] = nid;
      elements[nid] = { id: nid, naam: n.naam || "", elementType: n.soort, compartimenten: [], data: {} };
    }
    const nid = netIds.get(sleutel);
    for (const vk of n.voorkomens) {
      const aan = vk.aan.map((a) => (Array.isArray(a) ? { pin: a[0], via: a.slice(1) } : { pin: a, via: [] }));
      const eerste = pootjes.get(aan[0]?.pin);
      if (!eerste) throw new Error(`${spec.id}: net "${n.naam}": onbekend pootje ${aan[0]?.pin}`);
      // Zonder eigen plek: twee eenheden voorbij het (eerste) pootje, in zijn richting.
      const op = vk.op || [eerste.x + eerste.uit[0] * 2, eerste.y + eerste.uit[1] * 2];
      const maat = n.soort === "aarde" ? AARDE_MAAT : n.soort === "voeding" ? VOEDING_MAAT : { w: NET_MAAT, h: NET_MAAT };
      const nodeId = `${nid}@${nodes.length}`;
      nodes.push({ nodeId, elementId: nid, position: { x: op[0] * PX - maat.w / 2, y: op[1] * PX - maat.h / 2 }, size: { width: maat.w, height: maat.h } });
      for (const { pin, via } of aan) {
        const p = pootjes.get(pin);
        if (!p) throw new Error(`${spec.id}: net "${n.naam}": onbekend pootje ${pin}`);
        if (aangesloten.has(p.id)) throw new Error(`${spec.id}: pootje ${pin} hangt al aan een net`);
        aangesloten.add(p.id);
        const did = `${p.id}:${p.binnen ? "in" : "d"}`;
        elements[did] = { id: did, naam: "", elementType: "draad", source: p.id, target: nid, compartimenten: [], data: {} };
        connectorVoorkomens[did] = { bronNodeId: p.id, doelNodeId: nodeId };
        let knikken = via;
        if (!knikken.length && Math.abs(p.x - op[0]) > 1e-6 && Math.abs(p.y - op[1]) > 1e-6) {
          // Eén haakse knik: eerst in de richting van het pootje.
          knikken = [Math.abs(p.uit[0]) > 0.5 ? [op[0], p.y] : [p.x, op[1]]];
        }
        if (knikken.length) lijnen[did] = { knikken: knikken.map(([kx, ky]) => ({ x: kx * PX, y: ky * PX })) };
      }
    }
  });

  (spec.notities || []).forEach(([x, y, breedte, tekst], i) => {
    const id = `${pre}:notitie${i + 1}`;
    elements[id] = { id, naam: "", elementType: "notitie", compartimenten: [], data: { tekst } };
    const regels = Math.ceil((tekst.length * 6.4) / (breedte * PX - 24)) + tekst.split("\n").length - 1;
    nodes.push({ elementId: id, position: { x: x * PX, y: y * PX }, size: { width: breedte * PX, height: Math.max(36, regels * 17 + 20) } });
  });

  const diagram = { id: `${pre}:diagram`, naam: spec.naam, diagramType: SCHAKELING_ID, nodes, edges: [], connectorVoorkomens, lijnen };
  return { id: spec.id, naam: spec.naam, rubriek: spec.rubriek || "", beschrijving: spec.beschrijving || "", elements, diagram };
}
