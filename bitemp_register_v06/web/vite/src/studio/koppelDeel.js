// @ts-check
/**
 * koppelDeel — een kruisverband dat op een **deel** van een element uitkomt (17-12-2026,
 * dienstenmodule punt 5a): een veld, of een regel of kolom van een beslistabel. Het gebruik dat
 * telt: "deze beslisregel komt voort uit dit wetsartikel".
 *
 * Een uiteinde van een kruisverband (`rij`/`kolom`) is `{profielId, elementId}`; met een deel komt
 * daar `deel: {soort, id, naam, inhoud?}` bij:
 *   - soort "veld":    id = de uuid van het veld. Bij het leggen krijgt een veld er altijd een
 *     (veldUuid.js); de naam als id komt alleen nog voor in verbanden van vóór 5b;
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
 * Een veld dat naar een ander element van dezelfde taal verhuist (een formulierveld naar een andere
 * groep), houdt zijn verband: `zoekUiteinde` zoekt het op zijn uuid in de hele taal, en
 * `volgVerhuisd` geeft de verbanden met het element waar het veld nu staat. Het bewaarde verband
 * verandert daar niet van.
 *
 * Puur en store-loos (ook in de MCP en op de server).
 */
import { veldenVanElement } from "./traceNaarGegeven.js";
import { regelInhoud } from "../diagramprofielen/dmn-drd/regelInhoud.js";

/**
 * `key` (de sleutel van een formulierveld) en `uuid` geeft alleen `delenVan`, om een deel te vinden;
 * in een verband worden ze niet bewaard.
 * @typedef {{soort: "veld"|"regel"|"invoer"|"uitvoer", id: string, naam?: string, inhoud?: string, key?: string, uuid?: boolean}} Deel
 */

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
  for (const v of veldenVanElement(element)) uit.push({ soort: "veld", id: v.uuid || v.naam, naam: v.naam, ...(v.key ? { key: v.key } : {}), ...(v.uuid ? { uuid: true } : {}) });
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

/** Het deel zoals het in een verband staat. */
const zonderHulp = ({ key: _key, uuid: _uuid, ...deel }) => deel;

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
    return { deel: zonderHulp(gevonden[0]) };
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
  // En andersom: een veld waarvan Ctrl+Z de uuid weer weghaalde, heeft nog zijn naam.
  const gevonden = delen.find((d) => d.id === deel.id) || (deel.soort === "veld" && (delen.find((d) => d.naam === deel.id) || delen.find((d) => !d.uuid && d.naam === deel.naam))) || null;
  const nu = gevonden && zonderHulp(gevonden);
  if (!nu) return { stand: "los", nu: null };
  return { stand: deel.inhoud && nu.inhoud !== deel.inhoud ? "gewijzigd" : "goed", nu };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Waar een uiteinde nu uitkomt. Staat een veld niet meer in zijn element, dan wordt het op zijn uuid
 * in de hele taal gezocht.
 * @param {Record<string, any>} elements - alle elementen van de taal van het uiteinde
 * @param {{elementId: string, deel?: Deel}} ref
 * @returns {{element: any, stand: "goed"|"gewijzigd"|"los", nu: Deel|null, verhuisd: boolean}}
 */
export function zoekUiteinde(elements, ref) {
  const element = elements?.[ref?.elementId] || null;
  const hier = element ? deelToestand(element, ref.deel) : { stand: /** @type {const} */ ("los"), nu: null };
  if (hier.stand === "los" && ref?.deel?.soort === "veld" && UUID.test(ref.deel.id)) {
    for (const el of Object.values(elements || {})) {
      if (el === element || !(el?.compartimenten || []).some((c) => (c.velden || []).some((v) => v?.data?.uuid === ref.deel?.id))) continue;
      return { element: el, ...deelToestand(el, ref.deel), verhuisd: true };
    }
  }
  return { element, ...hier, verhuisd: false };
}

/**
 * De verbanden met als element dat waar het veld nu staat. Het link-id blijft. Dezelfde lijst terug
 * als er niets verhuisde.
 * @template {{rij: any, kolom: any}} L
 * @param {L[]} links
 * @param {(profielId: string) => Record<string, any>|null|undefined} elementenVan
 * @returns {L[]}
 */
export function volgVerhuisd(links, elementenVan) {
  let anders = false;
  const volg = (r) => {
    if (r?.deel?.soort !== "veld") return r;
    const z = zoekUiteinde(elementenVan(r.profielId) || {}, r);
    if (!z.verhuisd) return r;
    anders = true;
    return { ...r, elementId: z.element.id };
  };
  const uit = (links || []).map((l) => {
    const rij = volg(l?.rij), kolom = volg(l?.kolom);
    return rij === l?.rij && kolom === l?.kolom ? l : { ...l, rij, kolom };
  });
  return anders ? uit : links;
}

/**
 * De verbanden van één element, of van één deel ervan, gezien vanaf die kant.
 * @param {any[]} links - al door `volgVerhuisd`
 * @param {{profielId: string, elementId: string, deel?: Deel|null}} ref - zonder `deel`: alle
 *   verbanden van het element, ook die op zijn delen
 * @returns {{link: any, hier: any, ander: any, uit: boolean}[]} `uit`: het verband wijst van hier af
 */
export function verbandenVan(links, ref) {
  const uit = [];
  for (const l of links || []) {
    for (const [hier, ander, isRij] of [[l?.rij, l?.kolom, true], [l?.kolom, l?.rij, false]]) {
      if (hier?.profielId !== ref.profielId || hier?.elementId !== ref.elementId) continue;
      if (ref.deel && !(hier.deel?.soort === ref.deel.soort && (hier.deel.id === ref.deel.id || (ref.deel.soort === "veld" && hier.deel.id === ref.deel.naam)))) continue;
      uit.push({ link: l, hier, ander, uit: isRij !== !!l.omgekeerd });
    }
  }
  return uit;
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
