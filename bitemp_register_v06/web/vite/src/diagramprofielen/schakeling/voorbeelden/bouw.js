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
import { tekenOnderdeel, variantNaam, standaardSymbool, MM } from "../plaats.js";
import { SYMBOLEN } from "./symbolen.js";
import { POOTJE_MAAT, POORT_MAAT, NET_MAAT, AARDE_MAAT, VOEDING_MAAT } from "../vormen.js";
import { SCHAKELING_ID } from "../descriptor.js";
import { PROFIEL_ID } from "../bibliotheek/definitie.js";

const PX = 10;

/** Eén voorkomen van een net op `op`, met wat eraan hangt. */
export const net = (naam, op, ...aan) => ({ naam, soort: "net", voorkomens: [{ op, aan }] });
/** Aarde: elk genoemd pootje krijgt zijn eigen aardesymbool, twee eenheden voorbij het pootje. */
export const aarde = (...aan) => ({ naam: "GND", soort: "aarde", voorkomens: aan.map((a) => ({ op: null, aan: [a] })) });
/** Aarde op een eigen plek, met meer pootjes eraan. */
export const aardeBij = (op, ...aan) => ({ naam: "GND", soort: "aarde", voorkomens: [{ op, aan }] });
/** Voeding: elk genoemd pootje krijgt zijn eigen voedingssymbool. */
/**
 * De verwijzing naar een onderdeeldefinitie (`data.definitie`), in de vorm van het datatype
 * element-verwijzing. Met een kaal id rekende de simulatie wel, maar toonde de inspector "(geen)".
 * `profielId` is het profiel (schakeling05), niet het diagramtype (schakeling): met dat laatste rekende
 * de simulatie wel, maar toonde de inspector "(niet gevonden)" (hersteld 23-12).
 * @param {string} id
 */
export const naarDefinitie = (id) => ({ profielId: PROFIEL_ID, elementId: id });
export const voeding = (naam, ...aan) => ({ naam, soort: "voeding", voorkomens: aan.map((a) => ({ op: null, aan: [a] })) });
/** Voeding op een eigen plek, met meer pootjes eraan. */
export const voedingBij = (naam, op, ...aan) => ({ naam, soort: "voeding", voorkomens: [{ op, aan }] });

/**
 * @param {Object} spec
 * @param {string} spec.id
 * @param {string} spec.naam
 * @param {any[][]} spec.onderdelen - `[referentie, symbool, waarde, x, y, {rot?, spiegel?, nc?, label?, functie?}]`
 *   (`label`: waar naam en waarde staan: boven-onder, rechts, links, boven, onder of hoek;
 *   `functie`: wat het onderdeel doet, bv. "attack");
 *   `symbool` is een naam uit SYMBOLEN of een symbool (icSymbool)
 * @param {any[]} spec.netten
 * @param {any[][]} [spec.notities] - `[x, y, breedte, tekst]`
 * @param {Record<string, any[]>} [spec.poorten] - de binnenkant van een subschakeling:
 *   `{naam: [pootje-id, x, y]}` zet een pootje van het blok (uit een ander diagram) los op dit
 *   diagram; een net verbindt ermee als "@naam"
 * @param {Record<string, string>} [spec.deelNetten] - aarde en voeding die meer diagrammen delen:
 *   "soort|naam" → net-id. Wordt aangevuld met wat hier ontstaat (hetzelfde object doorgeven).
 * @param {Record<string, {naam: string, beschrijving?: string, sim: Record<string, string>, simModel?: string}>} [spec.definities]
 *   onderdeel → zijn onderdeeldefinitie met simulatiemodel (bv. V1 → ECC83). Eén definitie per
 *   naam; onderdelen met dezelfde naam delen haar.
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
    const { t, pennen } = tekenOnderdeel(symbool, x, y, opties);

    const id = `${pre}:${ref}`;
    if (elements[id]) throw new Error(`${spec.id}: onderdeel ${ref} staat er twee keer`);
    // De stand en (zo nodig) de symboolvariant erbij, zoals een hier geplaatst onderdeel: daarmee
    // kan het onderdeel draaien en naar KiCad (1.32.1). Een eigen symbool zonder naam (een IC uit
    // icSymbool) heeft geen van beide en blijft buiten de export.
    const elementType = opties.type || symbool.type;
    const variant = variantNaam(symbool, elementType);
    const bekend = !!variant || symbool === standaardSymbool(elementType);
    const stand = bekend ? { stand: { rot: opties.rot || 0, spiegel: !!opties.spiegel, ...(opties.label ? { label: opties.label } : {}) }, ...(variant ? { symboolVariant: variant } : {}) } : {};
    elements[id] = { id, naam: ref, elementType, compartimenten: [], data: { ...(waarde ? { waarde } : {}), ...(opties.functie ? { functie: opties.functie } : {}), symbool: t.symbool, ...stand } };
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

  // De onderdeeldefinities met hun simulatiemodel: zo vindt de vertaler (spice.js) het subcircuit.
  for (const [ref, d] of Object.entries(spec.definities || {})) {
    const did = `${pre}:def:${d.naam}`;
    elements[did] ??= { id: did, naam: d.naam, elementType: "onderdeeldefinitie", compartimenten: [], data: { ...(d.beschrijving ? { beschrijving: d.beschrijving } : {}), sim: d.sim, ...(d.simModel ? { simModel: d.simModel } : {}) } };
    const o = elements[`${pre}:${ref}`];
    if (!o) throw new Error(`${spec.id}: definitie voor onbekend onderdeel ${ref}`);
    o.data.definitie = naarDefinitie(did);
  }

  const diagram = { id: `${pre}:diagram`, naam: spec.naam, diagramType: SCHAKELING_ID, nodes, edges: [], connectorVoorkomens, lijnen };
  return { id: spec.id, naam: spec.naam, rubriek: spec.rubriek || "", beschrijving: spec.beschrijving || "", elements, diagram };
}

/**
 * Een bestaande schakeling als binnenkant van een subschakeling: de genoemde aansluitpunten
 * (IN, UIT) vervallen en worden de poorten van het blok; de onderdelen krijgen een eigen
 * nummerreeks, want in één toestel is er maar één R1.
 * @param {any} spec - de schakeling
 * @param {{id: string, naam: string, plus: number, poorten: Record<string, string>, voeding?: string[], hernoem?: Record<string, string>, deelNetten: Record<string, string>}} p
 *   `poorten`: aansluitpunt → pootje-id van het blok; `voeding`: netten die een voedingsnet worden;
 *   `hernoem`: netnaam → naam in het toestel (de "+250V" van de losse trap is hier B+)
 */
export function alsBinnenkant(spec, { id, naam, plus, poorten, voeding: voedingsNetten = [], hernoem = {}, deelNetten }) {
  const nieuw = (ref) => (ref in poorten ? ref : ref.replace(/^([A-Za-z]+)(\d+)(.*)$/, (_, l, n, rest) => `${l}${Number(n) + plus}${rest}`));
  const pin = (a) => {
    const [ref, ...rest] = a.split(".");
    return ref in poorten ? `@${ref}` : `${nieuw(ref)}.${rest.join(".")}`;
  };
  /** @type {Record<string, any[]>} */
  const plekken = {};
  const onderdelen = [];
  for (const o of spec.onderdelen) {
    const [ref, , , x, y, opties = {}] = o;
    // Het pootje van een aansluitpunt ligt twee eenheden naast zijn rondje.
    if (ref in poorten) plekken[ref] = [poorten[ref], x + (opties.rot === 180 ? -2 : 2), y];
    else onderdelen.push([nieuw(ref), ...o.slice(1)]);
  }
  const netten = spec.netten.map((n) => ({
    ...n,
    ...(n.naam in hernoem ? { naam: hernoem[n.naam] } : {}),
    ...(voedingsNetten.includes(n.naam) ? { soort: "voeding" } : {}),
    voorkomens: n.voorkomens.map((vk) => ({ ...vk, aan: vk.aan.map((a) => (Array.isArray(a) ? [pin(a[0]), ...a.slice(1)] : pin(a))) })),
  }));
  const definities = spec.definities ? Object.fromEntries(Object.entries(spec.definities).map(([ref, d]) => [nieuw(ref), d])) : undefined;
  return { ...spec, id, naam, prefix: `vb:${id}`, onderdelen, netten, poorten: plekken, deelNetten, ...(definities ? { definities } : {}) };
}
