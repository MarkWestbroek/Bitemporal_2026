/**
 * Meerdelige onderdelen (profiel Schakeling 1.14.0, stap 6 van de overdracht; velden afgesproken met
 * M2-ELECTRONICA 11-12). Een 74LS00 is één behuizing met vijf delen: vier NAND-poorten en een
 * voedingsdeel. Zo is het geregeld "wie de poorten bezit":
 *
 * - De **behuizing** (U1) is een onderdeel met `data.definitie`, zonder pootjes en op geen enkel
 *   diagram: ze staat in het model (de boom). Haar naam is de bron van de namen van de delen.
 * - Een **deel** (U1A) is een onderdeel met `data.behuizing` (het id van de behuizing),
 *   `data.eenheid` (1 = A) en `data.referentie` (de naam van de behuizing, hulp voor de import).
 *   Het deel heeft de pootjes: die van zijn eenheid en de gedeelde (eenheid 0, op elk deel). Het
 *   heeft geen eigen `data.definitie`; die loopt via de behuizing (`definitieVan`).
 * - Nummers zijn uniek binnen de behuizing, behalve de gedeelde: die staan op elk deel en zijn
 *   hetzelfde fysieke pootje, dus ze horen op hetzelfde net (anders: fout).
 * - De Morgan per deel: `data.stijl = 2` (export: `(body_style 2)`, M2-ELECTRONICA).
 *
 * Pure functies; descriptor.js haakt ze in (plaatsen, handeling, controle, hernoemen).
 */
import { DEFINITIE_TYPE, definitieVan, isMeerdelig, eenhedenVan, deelLetter, versieVan, stempel } from "./definitie.js";
import { volgendeReferentie, onderdeelMetDelen } from "../plaats.js";

/** De delen van een behuizing, op eenheid. */
export function delenVan(behuizing, elements) {
  return Object.values(elements || {})
    .filter((e) => e?.data?.behuizing === behuizing?.id && e.id !== behuizing?.id)
    .sort((a, b) => (Number(a.data?.eenheid) || 1) - (Number(b.data?.eenheid) || 1));
}

/** Is dit onderdeel een behuizing (een onderdeel met een meerdelige definitie, zonder eigen eenheid)? */
export function isBehuizing(el, elements) {
  if (!el || el.data?.behuizing) return false;
  const d = definitieVan(el, elements);
  return !!d && isMeerdelig(d);
}

/**
 * Een nieuw geplaatst onderdeel met een meerdelige definitie (uit de boom of de taakbalk) wordt deel
 * A van een nieuwe behuizing. Geeft de behuizing en het deel zoals ze in het model komen, of null
 * als er niets te doen is (geen meerdelige definitie, of het is al een deel).
 * @param {any} el - het pas geplaatste onderdeel, met `data.definitie`
 * @param {Record<string, any>} elements
 * @returns {null|{behuizing: any, deel: any}}
 */
export function alsDeelVanNieuweBehuizing(el, elements) {
  if (!el?.data?.definitie || el.data?.behuizing) return null;
  const d = definitieVan(el, elements);
  if (!d || !isMeerdelig(d)) return null;
  let id = `${el.id}:behuizing`;
  for (let i = 2; elements?.[id]; i++) id = `${el.id}:behuizing${i}`;
  const naam = volgendeReferentie(el.elementType, elements, el.id);
  const { definitie, ...rest } = el.data || {};
  const behuizing = {
    id,
    naam,
    elementType: el.elementType,
    compartimenten: [],
    data: { ...(rest.waarde ? { waarde: rest.waarde } : {}), definitie, definitieVersie: versieVan(d), definitieStempel: stempel(d), referentie: naam },
  };
  const eerste = eenhedenVan(d)[0] || 1;
  const deel = { ...el, naam: `${naam}${deelLetter(eerste)}`, data: { ...rest, behuizing: id, eenheid: eerste, referentie: naam } };
  return { behuizing, deel };
}

/**
 * Het volgende deel van een behuizing dat nog niet geplaatst is (eenheid), of null.
 * @param {any} behuizing @param {Record<string, any>} elements
 */
export function volgendeEenheid(behuizing, elements) {
  const d = definitieVan(behuizing, elements);
  if (!d) return null;
  const er = new Set(delenVan(behuizing, elements).map((x) => Number(x.data?.eenheid) || 1));
  return eenhedenVan(d).find((n) => !er.has(n)) ?? null;
}

/**
 * Een nieuw deel (zonder pootjes; die geeft `onderdeelMetDelen` bij het plaatsen).
 * @param {any} behuizing @param {number} eenheid @param {Record<string, any>} elements
 */
export function nieuwDeel(behuizing, eenheid, elements) {
  let id = `${behuizing.id.replace(/:behuizing\d*$/, "")}_${deelLetter(eenheid)}`;
  for (let i = 2; elements?.[id]; i++) id = `${behuizing.id}_${deelLetter(eenheid)}${i}`;
  return {
    id,
    naam: `${behuizing.naam}${deelLetter(eenheid)}`,
    elementType: behuizing.elementType,
    compartimenten: [],
    data: { ...(behuizing.data?.waarde ? { waarde: behuizing.data.waarde } : {}), behuizing: behuizing.id, eenheid, referentie: behuizing.naam },
  };
}

/**
 * Na het hernoemen van een behuizing (M3-hook `naHernoemen`): de delen heten mee (U3 → U3A, U3B) en
 * hun `data.referentie` volgt (afspraak M2-ELECTRONICA: de naam van de behuizing is de bron).
 * @param {any} el - het hernoemde element (met zijn nieuwe naam)
 * @param {{elements: Record<string, any>}} ctx
 * @returns {null|Record<string, any>} de elementen die veranderen
 */
export function hernoemDelen(el, { elements }) {
  const delen = delenVan(el, elements);
  if (!delen.length) return null;
  /** @type {Record<string, any>} */
  const zet = {};
  if (el.data?.referentie !== el.naam) zet[el.id] = { ...el, data: { ...el.data, referentie: el.naam } };
  for (const deel of delen) {
    const naam = `${el.naam}${deelLetter(deel.data?.eenheid)}`;
    if (deel.naam !== naam || deel.data?.referentie !== el.naam) zet[deel.id] = { ...deel, naam, data: { ...deel.data, referentie: el.naam } };
  }
  return Object.keys(zet).length ? zet : null;
}

/**
 * Zet een geplaatst onderdeel met zijn pootjes op een diagram: de wijziging voor `pasToe`.
 * @param {any} el @param {{x: number, y: number}} positie
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand @param {string} diagramId
 * @param {Record<string, any>} [extra] - elementen die er nog bij komen (de behuizing)
 */
export function opDiagram(el, positie, { elements, diagrams }, diagramId, extra = {}) {
  const d = diagrams?.[diagramId];
  const alle = { ...elements, ...extra, [el.id]: el };
  const uit = onderdeelMetDelen(el, positie, alle);
  if (!uit || !d) return null;
  const nodes = (d.nodes || []).filter((n) => n.elementId !== el.id).concat(
    [{ elementId: el.id, position: uit.positie, size: uit.maat }],
    uit.pootjes.map((p) => ({ elementId: p.element.id, position: p.positie, size: p.maat })),
  );
  return { zet: { ...extra, [el.id]: uit.element, ...Object.fromEntries(uit.pootjes.map((p) => [p.element.id, p.element])) }, wis: [], diagrammen: { [d.id]: { ...d, nodes } } };
}

/**
 * Handeling "Volgend deel plaatsen": het eerste deel van de behuizing dat nog niet geplaatst is,
 * rechts naast dit deel. Geeft null als alle delen er zijn of dit geen deel of behuizing is.
 * @param {any} el - een deel (of de behuizing) @param {{elements: Record<string, any>, diagrams: Record<string, any>}} stand
 * @param {string|null} diagramId
 */
export function plaatsVolgendDeel(el, { elements, diagrams }, diagramId) {
  const behuizing = el?.data?.behuizing ? elements[el.data.behuizing] : isBehuizing(el, elements) ? el : null;
  if (!behuizing || !diagramId || !diagrams?.[diagramId]) return null;
  const eenheid = volgendeEenheid(behuizing, elements);
  if (eenheid == null) return null;
  const deel = nieuwDeel(behuizing, eenheid, elements);
  const naast = (diagrams[diagramId].nodes || []).find((n) => n.elementId === el.id);
  const positie = naast ? { x: (naast.position?.x || 0) + (naast.size?.width || 80) + 60, y: naast.position?.y || 0 } : { x: 100, y: 100 };
  return opDiagram(deel, positie, { elements, diagrams }, diagramId);
}

/** Het net waar een pootje aan hangt (via zijn draad), of null. */
function netVan(pootjeId, elements) {
  for (const e of Object.values(elements || {})) if (e?.elementType === "draad" && e.source === pootjeId) return e.target;
  return null;
}

/**
 * Controle van een behuizing (hook `valideer`): een deel dat twee keer geplaatst is (fout), een
 * gedeeld pootje dat op de delen aan verschillende netten hangt (fout), en welke delen nog niet
 * geplaatst zijn (info).
 * @param {any} el @param {{elements?: Record<string, any>}} ctx
 */
export function controleerBehuizing(el, { elements } = {}) {
  if (!elements || !isBehuizing(el, elements)) return [];
  const d = definitieVan(el, elements);
  const delen = delenVan(el, elements);
  /** @type {{niveau: string, tekst: string}[]} */
  const uit = [];
  const perEenheid = new Map();
  for (const x of delen) {
    const n = Number(x.data?.eenheid) || 1;
    perEenheid.set(n, [...(perEenheid.get(n) || []), x.naam || x.id]);
  }
  for (const [n, namen] of perEenheid) if (namen.length > 1) uit.push({ niveau: "fout", tekst: `Deel ${deelLetter(n)} staat er ${namen.length} keer (${namen.join(", ")}); elk deel hoort één keer.` });
  // Gedeelde pootjes (eenheid 0 in de definitie): één fysiek pootje, dus één net.
  const gedeeld = new Set((d?.compartimenten?.[0]?.velden || []).filter((v) => Number(v.data?.eenheid) === 0 && v.data?.eenheid !== undefined && v.data?.eenheid !== "").map((v) => String(v.data?.nummer)));
  if (gedeeld.size) {
    const netten = new Map();
    for (const x of delen) {
      for (const p of Object.values(elements)) {
        if (p?.elementType !== "pootje" || p.data?.randVan !== x.id || !gedeeld.has(String(p.data?.nummer))) continue;
        const net = netVan(p.id, elements);
        if (!net) continue;
        const nr = String(p.data.nummer);
        netten.set(nr, new Set([...(netten.get(nr) || []), net]));
      }
    }
    for (const [nr, set] of netten) if (set.size > 1) uit.push({ niveau: "fout", tekst: `Pootje ${nr} is gedeeld (het staat op elk deel en is één pootje), maar hangt op de delen aan ${set.size} verschillende netten.` });
  }
  const ontbreekt = d ? eenhedenVan(d).filter((n) => !perEenheid.has(n)) : [];
  if (ontbreekt.length) uit.push({ niveau: "info", tekst: `Nog niet geplaatst: ${ontbreekt.map((n) => `${el.naam || ""}${deelLetter(n)}`).join(", ")}. Kies "Volgend deel plaatsen" op een deel.` });
  return uit;
}

/** Een definitie-element? (Voor de hooks die op alle onderdelen staan.) */
export const isDefinitie = (el) => el?.elementType === DEFINITIE_TYPE;
