// @ts-check
/**
 * diepeLink — een link die de Studio op één modelonderdeel opent (dienstenmodule punt 2, 15-12).
 *
 *   /viz/react/studio?project=<id>&diagram=<id>&element=<id>&map=<id>
 *   (het pad van de Studio op een instantie; `/studio` zonder voorvoegsel bestaat daar niet)
 *
 * - `project`: het project-id op de server. Staat er een ander project open in deze tab, dan
 *   haalt de Studio dit project op (zoals "Van server ophalen…").
 * - `diagram`: het diagram-id, of `<profielId>::<diagramId>` (de sleutel van de projectboom).
 *   Zonder profiel zoekt de Studio het diagram in alle talen.
 * - `element`: het element-id of de uuid van het element (`data.uuid`, projectformaat 4).
 *   Zonder `diagram` opent de Studio het eerste diagram waarop het element staat.
 * - `map`: het map-id; de map en zijn oudermappen gaan open. Zonder diagram of element wordt de
 *   map ook geselecteerd (met een diagram of element is dat het doel).
 *
 * Alleen ids, geen namen: een naam kan veranderen, een id niet (UUID = identiteit).
 *
 * De link moet het inlogscherm overleven. Het inloggen gebeurt op dezelfde pagina, dus de URL
 * blijft meestal staan; voor de zekerheid bewaart `bewaarDiepeLink` hem bij het laden van de
 * pagina in sessionStorage (deze tab). `neemDiepeLink` geeft hem één keer terug en haalt hem
 * daarna uit de URL, zodat herladen het project niet opnieuw ophaalt.
 */

const SS_LINK = "studio-diepe-link";
const SLEUTELS = /** @type {const} */ (["project", "diagram", "element", "map"]);
// Zoals de server voor project-ids, ruimer voor `<profiel>::<diagram>` en profiel-ids met punten.
const GELDIG = /^[A-Za-z0-9_.:-]{1,200}$/;

/**
 * @typedef {{project?: string, diagram?: string, element?: string, map?: string}} DiepeLink
 */

/**
 * De link uit een querystring; null als er niets bruikbaars in staat. Ongeldige waarden vallen weg.
 * @param {string} zoek bv. `location.search`
 * @returns {DiepeLink|null}
 */
export function leesDiepeLink(zoek) {
  let p;
  try {
    p = new URLSearchParams(zoek || "");
  } catch {
    return null;
  }
  /** @type {DiepeLink} */
  const link = {};
  for (const k of SLEUTELS) {
    const v = (p.get(k) || "").trim();
    if (v && GELDIG.test(v)) link[k] = v;
  }
  return Object.keys(link).length ? link : null;
}

/** De querystring zonder de link-parameters (de rest blijft staan). @param {string} zoek */
export function zonderDiepeLink(zoek) {
  const p = new URLSearchParams(zoek || "");
  for (const k of SLEUTELS) p.delete(k);
  const s = p.toString();
  return s ? `?${s}` : "";
}

const ss = () => {
  try {
    return globalThis.sessionStorage || null;
  } catch {
    return null;
  }
};

/** Bij het laden van /studio: de link uit de URL in deze tab bewaren (overleeft het inloggen). */
export function bewaarDiepeLink() {
  const link = leesDiepeLink(globalThis.location?.search || "");
  if (link) ss()?.setItem(SS_LINK, JSON.stringify(link));
}

/** Is er een link die nog gevolgd moet worden (zonder hem te nemen)? */
export function heeftDiepeLink() {
  if (leesDiepeLink(globalThis.location?.search || "")) return true;
  try {
    return !!ss()?.getItem(SS_LINK);
  } catch {
    return false;
  }
}

/**
 * De link, één keer: uit de URL of anders uit sessionStorage. Daarna weg uit beide.
 * @returns {DiepeLink|null}
 */
export function neemDiepeLink() {
  const loc = globalThis.location;
  let link = leesDiepeLink(loc?.search || "");
  if (!link) {
    try {
      const raw = ss()?.getItem(SS_LINK);
      link = raw ? leesDiepeLink(new URLSearchParams(JSON.parse(raw)).toString()) : null;
    } catch {
      link = null;
    }
  }
  ss()?.removeItem(SS_LINK);
  if (loc && globalThis.history?.replaceState && leesDiepeLink(loc.search)) {
    globalThis.history.replaceState(globalThis.history.state, "", loc.pathname + zonderDiepeLink(loc.search) + loc.hash);
  }
  return link;
}

/**
 * @typedef {{id: string, elements: Record<string, any>, diagrams: Record<string, any>}} TaalInhoud
 *   de modelstore van één taal: `elements` en `diagrams` (met `nodes: [{elementId}]`)
 */

/** Het element-id bij een id of uuid in één taal, of null. @param {TaalInhoud} taal @param {string} sleutel */
function elementIn(taal, sleutel) {
  const els = taal.elements || {};
  if (els[sleutel]) return sleutel;
  for (const [id, el] of Object.entries(els)) if (el?.data?.uuid === sleutel) return id;
  return null;
}

/** Staat het element op het diagram? @param {any} diagram @param {string} elementId */
const staatOp = (diagram, elementId) => (diagram?.nodes || []).some((n) => (n.elementId ?? n.id) === elementId);

/**
 * Waar de link heen wijst in het geopende project.
 *
 * @param {DiepeLink} link
 * @param {TaalInhoud[]} talen de modelstores van het project
 * @returns {{profielId?: string, diagramId?: string, elementId?: string, mapId?: string, problemen: string[]}}
 */
export function zoekDoel(link, talen) {
  /** @type {{profielId?: string, diagramId?: string, elementId?: string, mapId?: string, problemen: string[]}} */
  const uit = { problemen: [] };
  if (link.map) uit.mapId = link.map;

  // Het diagram: met profiel (boomsleutel) of in alle talen.
  if (link.diagram) {
    const [a, b] = link.diagram.includes("::") ? link.diagram.split("::") : [null, link.diagram];
    const taal = talen.find((t) => (a ? t.id === a : true) && t.diagrams?.[b]);
    if (taal) {
      uit.profielId = taal.id;
      uit.diagramId = b;
    } else uit.problemen.push(`Diagram "${link.diagram}" staat niet in dit project.`);
  }

  if (link.element) {
    // Eerst in de taal van het diagram, dan in de andere.
    const volgorde = uit.profielId ? [...talen.filter((t) => t.id === uit.profielId), ...talen.filter((t) => t.id !== uit.profielId)] : talen;
    let gevonden = null;
    for (const t of volgorde) {
      const id = elementIn(t, link.element);
      if (id) {
        gevonden = { taal: t, id };
        break;
      }
    }
    if (!gevonden) {
      uit.problemen.push(`Element "${link.element}" staat niet in dit project.`);
      return uit;
    }
    uit.elementId = gevonden.id;
    if (uit.diagramId && uit.profielId === gevonden.taal.id) {
      if (!staatOp(gevonden.taal.diagrams[uit.diagramId], gevonden.id)) uit.problemen.push("Het element staat niet op dit diagram.");
      return uit;
    }
    if (!link.diagram) {
      // Geen diagram gevraagd: het eerste diagram (op naam) waarop het element staat.
      const kandidaten = Object.entries(gevonden.taal.diagrams || {})
        .filter(([, d]) => staatOp(d, gevonden.id))
        .sort(([, x], [, y]) => String(x?.naam || x?.name || "").localeCompare(String(y?.naam || y?.name || ""), "nl"));
      uit.profielId = gevonden.taal.id;
      if (kandidaten.length) uit.diagramId = kandidaten[0][0];
      else uit.problemen.push("Het element staat op geen enkel diagram.");
    } else uit.problemen.push("Het element hoort bij een andere taal dan het diagram.");
  }
  return uit;
}

// ── Wachtende focus: het diagram moet eerst open en getekend zijn ──
/** @type {{profielId: string, diagramId: string, elementId: string}|null} */
let _wachtend = null;

/** Onthoud welk element geselecteerd moet worden zodra zijn diagram open is. */
export function zetWachtendeFocus(/** @type {{profielId: string, diagramId: string, elementId: string}} */ doel) {
  _wachtend = doel;
}

/** Het element voor dit diagram (één keer), of null. @param {string} profielId @param {string} diagramId */
export function neemWachtendeFocus(profielId, diagramId) {
  if (!_wachtend || _wachtend.profielId !== profielId || _wachtend.diagramId !== diagramId) return null;
  const id = _wachtend.elementId;
  _wachtend = null;
  return id;
}
