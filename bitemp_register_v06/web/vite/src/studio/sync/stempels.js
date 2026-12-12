// @ts-check
/**
 * stempels — wie iets maakte en wie het het laatst inhoudelijk wijzigde (besluiten Mark
 * 12-12-2026; datatype `Stempel` in studio/projectMetamodel.js).
 *
 * Een stempel is `{door, namens?, via?, tijdstip}` en staat als `aangemaakt` en `gewijzigd`
 * op een Element, Diagram, Map of Kruisverband. Dit bestand is puur: het zegt per soort wat
 * "inhoudelijk" is, berekent welke ids een overgang voor → na inhoudelijk raakte, en zet de
 * stempels. Wanneer dat gebeurt (alleen bij een handeling van een gebruiker, niet bij een
 * migratie of afleiding) regelt sync/operaties.js.
 *
 * - Element: alles behalve de stempels zelf, `data.uuid` (de aanvulling) en de weergavesleutels
 *   in `data` (kleur, achtergrondKleur, randStijl, zOrde).
 * - Diagram: naam, beschrijving en welke elementen erop staan; niet posities, maten of lijnen.
 * - Map: naam en beschrijving, en wat erin staat (de plaatsing en de submappen); niet kleur
 *   of volgorde. Verhuist iets, dan zijn de oude en de nieuwe map gewijzigd.
 * - Kruisverband: soort en richting.
 *
 * Nieuw = `aangemaakt` (een nieuw ding heeft nog geen `gewijzigd`); bestaand en inhoudelijk
 * anders = `gewijzigd`. Weghalen stempelt niets.
 *
 * Geen DOM-afhankelijkheden: testbaar met `node --test`.
 */

/** @typedef {{door: string, namens?: string, via?: string, tijdstip: string}} Stempel */
/** @typedef {"nieuw" | "gewijzigd"} Soort */
/** @typedef {Record<string, Record<string, Soort>>} Verschil  veld → id → soort */

export const STEMPEL_SLEUTELS = ["aangemaakt", "gewijzigd"];

/** Weergavesleutels in ElementData: tellen niet als inhoud (projectMetamodel.js, Element). */
export const WEERGAVE_DATA = ["kleur", "achtergrondKleur", "randStijl", "zOrde"];

/** Een via van een client is tekst tot 80 tekens zonder stuurtekens (zoals de server toetst). */
export function schoonVia(via) {
  // eslint-disable-next-line no-control-regex
  const t = String(via || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return t.length > 80 ? t.slice(0, 80) : t;
}

/**
 * De stempel van een operatie uit de kop die de server zette (actor, namens, via, tijd).
 * `door` is de actor precies zoals de server hem gaf, ook leeg (zonder auth): de server
 * controleert de stempels in een snapshot tegen die kop.
 * @returns {Stempel | null}
 */
export function stempelUitKop(kop) {
  if (!kop || !kop.tijd) return null;
  /** @type {Stempel} */
  const s = { door: String(kop.actor || ""), tijdstip: String(kop.tijd) };
  if (kop.namens) s.namens = String(kop.namens);
  if (kop.via) s.via = String(kop.via);
  return s;
}

/**
 * Een voorlopige stempel van deze Studio (eigen klok): voor een lokaal project de enige, voor
 * een gedeeld project tot de server zijn kop terugstuurt (sync/operaties.js `vervangVoorlopig`).
 * @returns {Stempel}
 */
export function lokaleStempel({ door = "", via = "", nu = new Date() } = {}) {
  /** @type {Stempel} */
  const s = { door: String(door || ""), tijdstip: nu.toISOString() };
  const v = schoonVia(via);
  if (v) s.via = v;
  return s;
}

// ── Wat inhoud is ─────────────────────────────────────────────────────

const zonder = (obj, sleutels) => {
  if (!obj || typeof obj !== "object") return obj;
  const uit = { ...obj };
  for (const k of sleutels) delete uit[k];
  return uit;
};

export function inhoudElement(el) {
  if (!el || typeof el !== "object") return el;
  const uit = zonder(el, STEMPEL_SLEUTELS);
  // De uuid (data.uuid) vult de aanvulling aan: identiteit, geen inhoud.
  if (uit.data && typeof uit.data === "object") uit.data = zonder(uit.data, [...WEERGAVE_DATA, "uuid"]);
  return uit;
}

export function inhoudDiagram(d) {
  if (!d || typeof d !== "object") return d;
  const ids = [...new Set((d.nodes || []).map((n) => n?.elementId).filter(Boolean))].sort();
  return { naam: d.naam ?? null, beschrijving: d.beschrijving ?? null, elementen: ids };
}

export function inhoudMap(m) {
  if (!m || typeof m !== "object") return m;
  return { naam: m.naam ?? null, beschrijving: m.beschrijving ?? null };
}

export function inhoudLink(l) {
  if (!l || typeof l !== "object") return l;
  return { soort: l.soort ?? null, omgekeerd: !!l.omgekeerd };
}

/** Inhoudelijk gelijk (JSON-achtige waarden). */
function gelijk(a, b) {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => gelijk(x, b[i]));
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => gelijk(a[k], b[k]));
}

/** Verschil van één id-map onder een inhoudsfunctie. */
function verschilMap(voor = {}, na = {}, inhoud) {
  /** @type {Record<string, Soort>} */
  const uit = {};
  if (voor === na) return uit;
  for (const [id, x] of Object.entries(na || {})) {
    const oud = voor?.[id];
    if (oud === x) continue;
    if (oud === undefined || oud === null) uit[id] = "nieuw";
    else if (!gelijk(inhoud(oud), inhoud(x))) uit[id] = "gewijzigd";
  }
  return uit;
}

const leeg = (v) => !v || Object.values(v).every((m) => !m || !Object.keys(m).length);

/** Voeg twee verschillen samen: "nieuw" wint (gemaakt en daarna gewijzigd = gemaakt). */
export function voegSamen(a, b) {
  if (leeg(b)) return a || null;
  if (leeg(a)) return b;
  /** @type {Verschil} */
  const uit = {};
  for (const veld of new Set([...Object.keys(a), ...Object.keys(b)])) {
    uit[veld] = { ...(a[veld] || {}) };
    for (const [id, s] of Object.entries(b[veld] || {})) if (uit[veld][id] !== "nieuw") uit[veld][id] = s;
  }
  return uit;
}

export const isLeeg = leeg;

// ── Per store: verschil en zetten ─────────────────────────────────────

/** Modelstore (createDiagramStore): elementen en diagrammen. */
export const modelStempels = {
  /** @returns {Verschil | null} */
  verschil(voor, na) {
    const v = { elements: verschilMap(voor?.elements, na?.elements, inhoudElement), diagrams: verschilMap(voor?.diagrams, na?.diagrams, inhoudDiagram) };
    return leeg(v) ? null : v;
  },
  zet(state, verschil, stempel) {
    const uit = {};
    for (const veld of ["elements", "diagrams"]) {
      const ids = Object.entries(verschil?.[veld] || {}).filter(([id]) => state?.[veld]?.[id]);
      if (!ids.length) continue;
      const map = { ...state[veld] };
      for (const [id, soort] of ids) map[id] = metStempel(map[id], soort, stempel);
      uit[veld] = map;
    }
    return Object.keys(uit).length ? uit : null;
  },
  /** De huidige waarde van een stempel (voor `vervangVoorlopig`). */
  lees: (state, veld, id, sleutel) => state?.[veld]?.[id]?.[sleutel],
  vervang(state, veld, id, sleutel, stempel) {
    const x = state?.[veld]?.[id];
    return x ? { [veld]: { ...state[veld], [id]: { ...x, [sleutel]: stempel } } } : null;
  },
};

/** De map van een plaatsingswaarde: een map-id, of null (wortel / een element als ouder). */
const mapVan = (waarde, mappen) => (waarde && mappen?.[waarde] ? waarde : null);

/** Structuurstore: mappen; wat erin staat volgt uit de plaatsing en de ouder van submappen. */
export const structuurStempels = {
  verschil(voor, na) {
    const mappenNa = na?.mappen || {};
    const mappen = verschilMap(voor?.mappen, mappenNa, inhoudMap);
    const raak = (id) => {
      if (id && mappenNa[id] && !mappen[id]) mappen[id] = "gewijzigd";
    };
    if (voor?.plaatsing !== na?.plaatsing) {
      const pv = voor?.plaatsing || {};
      const pn = na?.plaatsing || {};
      for (const k of new Set([...Object.keys(pv), ...Object.keys(pn)])) {
        const a = mapVan(pv[k], voor?.mappen);
        const b = mapVan(pn[k], mappenNa);
        if (a !== b) {
          raak(a);
          raak(b);
        }
      }
    }
    if (voor?.mappen !== na?.mappen) {
      for (const [id, m] of Object.entries(mappenNa)) {
        const oud = voor?.mappen?.[id];
        const ouderNa = m?.ouderId || null;
        const ouderVoor = oud ? oud.ouderId || null : null;
        if (!oud) raak(ouderNa);
        else if (ouderVoor !== ouderNa) {
          raak(ouderVoor);
          raak(ouderNa);
        }
      }
      for (const [id, oud] of Object.entries(voor?.mappen || {})) if (!mappenNa[id]) raak(oud?.ouderId || null);
    }
    const v = { mappen };
    return leeg(v) ? null : v;
  },
  zet(state, verschil, stempel) {
    const ids = Object.entries(verschil?.mappen || {}).filter(([id]) => state?.mappen?.[id]);
    if (!ids.length) return null;
    const mappen = { ...state.mappen };
    for (const [id, soort] of ids) mappen[id] = metStempel(mappen[id], soort, stempel);
    return { mappen };
  },
  lees: (state, _veld, id, sleutel) => state?.mappen?.[id]?.[sleutel],
  vervang(state, _veld, id, sleutel, stempel) {
    const m = state?.mappen?.[id];
    return m ? { mappen: { ...state.mappen, [id]: { ...m, [sleutel]: stempel } } } : null;
  },
};

/** Kruisverbanden: een lijst met `id`. */
export const kruisStempels = {
  verschil(voor, na) {
    if (voor?.links === na?.links) return null;
    const v = { links: verschilMap(perId(voor?.links), perId(na?.links), inhoudLink) };
    return leeg(v) ? null : v;
  },
  zet(state, verschil, stempel) {
    const soort = verschil?.links || {};
    if (!Object.keys(soort).length) return null;
    let raak = false;
    const links = (state?.links || []).map((l) => {
      if (!soort[l.id]) return l;
      raak = true;
      return metStempel(l, soort[l.id], stempel);
    });
    return raak ? { links } : null;
  },
  lees: (state, _veld, id, sleutel) => (state?.links || []).find((l) => l.id === id)?.[sleutel],
  vervang(state, _veld, id, sleutel, stempel) {
    if (!(state?.links || []).some((l) => l.id === id)) return null;
    return { links: state.links.map((l) => (l.id === id ? { ...l, [sleutel]: stempel } : l)) };
  },
};

function perId(lijst) {
  /** @type {Record<string, any>} */
  const uit = {};
  for (const x of lijst || []) if (x?.id) uit[x.id] = x;
  return uit;
}

function metStempel(x, soort, stempel) {
  return soort === "nieuw" ? { ...x, aangemaakt: stempel } : { ...x, gewijzigd: stempel };
}

// ── Weergave en export ────────────────────────────────────────────────

/** De weergave woont in de motor (de inspector toont hem). */
export { stempelTekst } from "../../diagramcore/model/stempel.js";

/**
 * Een werkbestand zonder bewerkers (Exporteer project, de git-export, generatoren in de repo):
 * alle `aangemaakt`/`gewijzigd` met de vorm van een stempel weg. De repo is publiek; zo komen
 * er geen accountnamen in. Laat de rest ongemoeid (nieuwe objecten waar iets weg moest).
 */
export function zonderBewerkers(waarde) {
  if (Array.isArray(waarde)) {
    let anders = false;
    const uit = waarde.map((x) => {
      const y = zonderBewerkers(x);
      if (y !== x) anders = true;
      return y;
    });
    return anders ? uit : waarde;
  }
  if (!waarde || typeof waarde !== "object") return waarde;
  let uit = null;
  for (const [k, v] of Object.entries(waarde)) {
    if (STEMPEL_SLEUTELS.includes(k) && isStempel(v)) {
      uit ||= { ...waarde };
      delete uit[k];
      continue;
    }
    const w = zonderBewerkers(v);
    if (w !== v) {
      uit ||= { ...waarde };
      uit[k] = w;
    }
  }
  return uit || waarde;
}

/** Heeft deze waarde de vorm van een stempel (zoals de server hem herkent)? */
export function isStempel(v) {
  return !!v && typeof v === "object" && !Array.isArray(v) && ("door" in v || "tijdstip" in v);
}

/** Bevat een werkbestand ergens een stempel? (de bewaking van de bestanden in de repo) */
export function heeftStempels(waarde) {
  return zonderBewerkers(waarde) !== waarde;
}
