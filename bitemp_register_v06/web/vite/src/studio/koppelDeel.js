// @ts-check
/**
 * koppelDeel — een kruisverband dat op een **deel** van een element uitkomt (17-12-2026,
 * dienstenmodule punt 5a): een veld, of een regel of kolom van een beslistabel. Het gebruik dat
 * telt: "deze beslisregel komt voort uit dit wetsartikel".
 *
 * Een uiteinde van een kruisverband (`rij`/`kolom`) is `{profielId, elementId}`; met een deel komt
 * daar `deel: {soort, id, naam, inhoud?}` bij:
 *   - soort "veld":    id = de uuid van het veld, of zonder uuid de naam;
 *   - soort "regel":   id = de id van de regel; `inhoud` = zijn vingerafdruk bij het koppelen;
 *   - soort "invoer" / "uitvoer": id = de id van de kolom.
 * Wie het deel niet kent leest het uiteinde als het element, zoals altijd. Het link-id draagt het
 * deel wel (`linkIdVan`), zodat elke regel van één beslissing een eigen kruisverband kan hebben.
 *
 * `deelToestand` zegt of een verwijzing nog klopt: "goed", "gewijzigd" (de regel heeft dezelfde id
 * maar andere cellen dan bij het koppelen) of "los" (het deel is er niet meer). Niets wordt stil
 * weggehaald of omgehangen: los en gewijzigd worden getoond, en bij het samenvoegen van een branch
 * gemeld (takken/samenvoegen.js).
 *
 * Puur en store-loos (ook in de MCP en op de server).
 */
import { veldenVanElement } from "./traceNaarGegeven.js";
import { regelInhoud } from "../diagramprofielen/dmn-drd/regelInhoud.js";

/** @typedef {{soort: "veld"|"regel"|"invoer"|"uitvoer", id: string, naam?: string, inhoud?: string, key?: string}} Deel */

export const DEEL_LABEL = { veld: "veld", regel: "regel", invoer: "invoerkolom", uitvoer: "uitvoerkolom" };

/** Sleutel van een uiteinde, met het deel erbij. Zonder deel: `profiel::element`, zoals altijd. */
export const uiteindeSleutel = (r) => `${r.profielId}::${r.elementId}${r.deel ? `#${r.deel.soort}:${r.deel.id}` : ""}`;

/** Id van een kruisverband: rij##kolom. */
export const linkIdVan = (rij, kolom) => `${uiteindeSleutel(rij)}##${uiteindeSleutel(kolom)}`;

const tekst = (x) => String(x ?? "").trim();
const norm = (x) => tekst(x).toLowerCase();
const kolomNaam = (k) => k.naam || k.label || k.fieldRef?.veldnaam || k.id;

/**
 * De delen van een element waar een kruisverband op kan uitkomen.
 * @param {any} element
 * @returns {Deel[]}
 */
export function delenVan(element) {
  const uit = [];
  for (const v of veldenVanElement(element)) uit.push({ soort: "veld", id: v.uuid || v.naam, naam: v.naam, ...(v.key ? { key: v.key } : {}) });
  const t = element?.data?.beslistabel;
  if (t && typeof t === "object") {
    const inv = Array.isArray(t.inputs) ? t.inputs : [];
    const uitv = Array.isArray(t.outputs) ? t.outputs : [];
    for (const k of inv) uit.push({ soort: "invoer", id: k.id, naam: kolomNaam(k) });
    for (const k of uitv) uit.push({ soort: "uitvoer", id: k.id, naam: kolomNaam(k) });
    for (const r of Array.isArray(t.rules) ? t.rules : []) {
      const links = inv.map((k) => [kolomNaam(k), tekst(r.inputEntries?.[k.id])]).filter(([, c]) => c && c !== "-").map(([n, c]) => `${n} ${c}`).join(", ");
      const rechts = uitv.map((k) => tekst(r.outputEntries?.[k.id])).filter(Boolean).join(", ");
      uit.push({ soort: "regel", id: r.id, naam: `${links || "anders"} → ${rechts || "?"}`, inhoud: regelInhoud(r) });
    }
  }
  return uit;
}

/**
 * Zoek een deel op id of naam; `soort:naam` (bv. "uitvoer:tarief") maakt een dubbele naam eenduidig.
 * @param {any} element
 * @param {string} opgave
 * @returns {{deel: Deel} | {fout: string}}
 */
export function vindDeel(element, opgave) {
  const o = tekst(opgave);
  const naam = element?.naam || element?.id || "?";
  const alle = delenVan(element);
  let soort = null;
  let wat = o;
  const m = /^(veld|regel|invoer|uitvoer)\s*:\s*(.+)$/i.exec(o);
  if (m) [soort, wat] = [m[1].toLowerCase(), m[2].trim()];
  const kandidaten = alle.filter((d) => !soort || d.soort === soort);
  let gevonden = kandidaten.filter((d) => d.id === wat);
  // Een formulierveld ook op zijn key (stabieler dan het label).
  if (!gevonden.length) gevonden = kandidaten.filter((d) => d.key === wat);
  if (!gevonden.length) gevonden = kandidaten.filter((d) => norm(d.naam) === norm(wat));
  if (gevonden.length === 1) {
    const { key: _key, ...deel } = gevonden[0];
    return { deel };
  }
  if (gevonden.length > 1) return { fout: `"${o}" past op meer delen van "${naam}": ${gevonden.map((d) => `${d.soort}:${d.id}`).join(", ")}` };
  const lijst = alle.slice(0, 20).map((d) => `${d.soort}:${d.soort === "regel" ? `${d.id} (${d.naam})` : d.naam}`).join("; ");
  return { fout: `"${naam}" heeft geen deel "${o}"${lijst ? `; wel: ${lijst}${alle.length > 20 ? "; …" : ""}` : " (geen velden en geen beslistabel)"}` };
}

/**
 * De stand van een deel nu. `nu` is het deel zoals het er staat (naam en inhoud kunnen gewijzigd zijn).
 * @param {any} element
 * @param {Deel|undefined|null} deel
 * @returns {{stand: "goed"|"gewijzigd"|"los", nu: Deel|null}}
 */
export function deelToestand(element, deel) {
  if (!deel) return { stand: "goed", nu: null };
  const delen = delenVan(element).filter((d) => d.soort === deel.soort);
  // Een veld dat bij het koppelen nog geen uuid had, staat op zijn naam; intussen kan het er een hebben.
  const nu = delen.find((d) => d.id === deel.id) || (deel.soort === "veld" && delen.find((d) => d.naam === deel.id)) || null;
  if (!nu) return { stand: "los", nu: null };
  return { stand: deel.inhoud && nu.inhoud !== deel.inhoud ? "gewijzigd" : "goed", nu };
}

/** Het deel als tekst, met zijn stand: `regel "leeftijd < 18 → 5"`, of `… (los)`. */
export function deelTekst(element, deel) {
  if (!deel) return "";
  const { stand, nu } = deelToestand(element, deel);
  const kop = `${DEEL_LABEL[deel.soort] || deel.soort} "${(nu || deel).naam || deel.id}"`;
  if (stand === "los") return `${kop} (los: bestaat niet meer)`;
  if (stand === "gewijzigd") return `${kop} (gewijzigd; bij het koppelen: "${deel.naam || deel.id}")`;
  return kop;
}

/**
 * De kruisverbanden die op een deel van dit element uitkomen en niet (meer) kloppen.
 * @param {{links: any[], profielId: string, element: any}} p - `element`: de (nieuwe) stand
 * @returns {{link: any, deel: Deel, ander: any, stand: "gewijzigd"|"los"}[]}
 */
export function nietKloppendeDelen({ links, profielId, element }) {
  const uit = [];
  for (const l of links || []) {
    for (const [kant, over] of [["rij", "kolom"], ["kolom", "rij"]]) {
      const r = l?.[kant];
      if (!r?.deel || r.profielId !== profielId || r.elementId !== element?.id) continue;
      const { stand } = deelToestand(element, r.deel);
      if (stand !== "goed") uit.push({ link: l, deel: r.deel, ander: l[over], stand });
    }
  }
  return uit;
}
