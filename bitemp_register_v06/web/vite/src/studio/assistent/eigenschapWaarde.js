// @ts-check
/**
 * eigenschapWaarde — de waarde van een eigenschap uit een plan controleren (17-12-2026, na de eerste
 * proefrun van de dienstenagent). Een plan geeft elke waarde als tekst. Tot nu toe ging die tekst
 * ongezien het model in: een taaktype "bedrijfsregel" dat niet bestaat, of een tekst waar het model
 * een verwijzing naar een veld verwacht. Niets meldde dat.
 *
 * Nu zegt de samenvatting van een taal per eigenschap wat er mag (`waarden`, alleen als het geen
 * gewone tekst is), en:
 *   - een keuze, ja/nee of getal wordt gecontroleerd en omgezet (`leesWaarde`);
 *   - een verwijzing naar een element, veld of diagram wordt opgezocht (`zoekVerwijzing`), in het
 *     hele project, en bewaard zoals de Studio dat doet;
 *   - wat niet klopt wordt niet gezet, met de reden en wat er wel kan.
 *
 * Puur en store-loos; de ✨ assistent en de MCP gebruiken hetzelfde.
 */
import { veldenVanElement } from "../traceNaarGegeven.js";

/**
 * @typedef {{soort: "keuze"|"boolean"|"integer"|"element-verwijzing"|"veld-verwijzing"|"diagram-verwijzing"|"eigen",
 *   opties?: {waarde: string, label?: string}[], elementTypes?: string[], profielen?: string[], aard?: string, datatype?: string}} Waarderegel
 */

const tekst = (x) => String(x ?? "").trim();
const norm = (x) => tekst(x).toLowerCase();

const VERWIJZINGEN = new Set(["element-verwijzing", "veld-verwijzing", "diagram-verwijzing"]);
/** Datatypes met een eigen editor en een gestructureerde waarde: die zet je niet als tekst. */
const EIGEN = new Set(["beslistabel", "weergaveregels", "validatieregels", "operatie-keuze"]);

/** Wat mag er in deze eigenschap (PropertyType, M3)? null = gewone tekst. */
function waarderegel(p) {
  const d = p?.datatype;
  if (d === "keuze") {
    const opties = (p.opties || []).map((o) => (o && typeof o === "object" ? { waarde: String(o.waarde ?? ""), ...(o.label ? { label: String(o.label) } : {}) } : { waarde: String(o) })).filter((o) => o.waarde);
    return opties.length ? { soort: "keuze", opties } : null;
  }
  if (d === "boolean" || d === "integer") return { soort: d };
  if (VERWIJZINGEN.has(d)) return { soort: d, ...(p.elementTypes ? { elementTypes: p.elementTypes } : {}), ...(p.profielen ? { profielen: p.profielen } : {}), ...(p.aard ? { aard: p.aard } : {}) };
  if (EIGEN.has(d)) return { soort: "eigen", datatype: d };
  return null;
}

/** De waarderegels van een ElementType: {eigenschap: regel}; alleen voor `sleutels`. null als er geen zijn. */
export function waarderegelsVan(et, sleutels) {
  const uit = {};
  for (const p of et?.properties || []) {
    const r = sleutels.includes(p.key) ? waarderegel(p) : null;
    if (r) uit[p.key] = r;
  }
  return Object.keys(uit).length ? uit : null;
}

const VORM = {
  "element-verwijzing": "<element-id>",
  "veld-verwijzing": "<element-id>.<veldnaam>",
  "diagram-verwijzing": "<diagram-id>",
};

/** De eigenschappen van een type als tekst, met wat er mag: `taakSoort (user|service), gegeven (<element-id>.<veldnaam>)`. */
export function eigenschappenTekst(t) {
  return (t?.eigenschappen || [])
    .map((k) => {
      const r = t.waarden?.[k];
      if (!r) return k;
      if (r.soort === "keuze") return `${k} (${r.opties.map((o) => o.waarde).join("|")})`;
      if (r.soort === "boolean") return `${k} (true|false)`;
      if (r.soort === "integer") return `${k} (geheel getal)`;
      if (r.soort === "eigen") return `${k} (${r.datatype === "beslistabel" ? "via beslistabel_vullen" : "alleen in de Studio"})`;
      return `${k} (${VORM[r.soort]}${r.elementTypes ? ` van type ${r.elementTypes.join("/")}` : ""}${r.profielen ? ` in ${r.profielen.join("/")}` : ""})`;
    })
    .join(", ");
}

const JA = new Set(["true", "ja", "waar", "1"]);
const NEE = new Set(["false", "nee", "onwaar", "0"]);

/**
 * Eén waarde uit het plan.
 * @param {any} ruw
 * @param {Waarderegel|null|undefined} regel
 * @returns {{waarde: any, opmerking?: string} | {verwijs: true} | {fout: string}}
 */
export function leesWaarde(ruw, regel) {
  if (regel && VERWIJZINGEN.has(regel.soort)) return { verwijs: true };
  if (regel?.soort === "eigen") return { fout: regel.datatype === "beslistabel" ? "een beslistabel zet je met beslistabel_vullen" : "deze eigenschap is alleen in de Studio te zetten" };
  if (ruw && typeof ruw === "object") return { fout: "geef één waarde, geen lijst of object" };
  const t = tekst(ruw);
  if (!regel) return { waarde: t };
  if (regel.soort === "keuze") {
    const opties = regel.opties || [];
    if (opties.some((o) => o.waarde === t)) return { waarde: t };
    const past = opties.filter((o) => norm(o.waarde) === norm(t) || norm(o.label) === norm(t));
    if (past.length === 1) return { waarde: past[0].waarde, opmerking: `"${t}" gelezen als "${past[0].waarde}"` };
    return { fout: `"${t}" bestaat niet; kies uit ${opties.map((o) => (o.label && norm(o.label) !== norm(o.waarde) ? `${o.waarde} (${o.label})` : o.waarde)).join(", ")}` };
  }
  if (regel.soort === "boolean") {
    if (JA.has(norm(t))) return { waarde: true };
    if (NEE.has(norm(t))) return { waarde: false };
    return { fout: `"${t}" is geen ja/nee; geef true of false` };
  }
  if (/^-?\d+$/.test(t)) return { waarde: Number(t) };
  return { fout: `"${t}" is geen geheel getal` };
}

const heeftVelden = (el) => veldenVanElement(el).length > 0;

/**
 * Een verwijzing uit het plan opzoeken. Element: een sleutel uit het plan, een id, `taal::id`, of een
 * naam die maar één keer voorkomt. Veld: hetzelfde met `.veldnaam` erachter, of de uuid van het veld.
 * @param {any} ruw - tekst, of {profielId?, elementId, veldNaam?|uuid?} / {profielId?, diagramId}
 * @param {Waarderegel} regel
 * @param {{profielen: Record<string, {elements: Record<string, any>, diagrams: Record<string, any>}>,
 *   sleutel: (s: string) => {profielId: string, id: string}|null,
 *   diagramSleutel: (s: string) => {profielId: string, id: string}|null,
 *   aardVan?: (profielId: string, type: string) => string|null|undefined}} stand
 * @returns {{profielId: string, elementId?: string, veldNaam?: string, uuid?: string, diagramId?: string} | {fout: string}}
 */
export function zoekVerwijzing(ruw, regel, stand) {
  const talen = Object.entries(stand.profielen || {});
  if (ruw && typeof ruw === "object" && ruw.projectId) return { fout: "een verwijzing naar een ander project kan alleen in de Studio" };

  if (regel.soort === "diagram-verwijzing") {
    const t = ruw && typeof ruw === "object" ? (ruw.profielId ? `${ruw.profielId}::${tekst(ruw.diagramId)}` : tekst(ruw.diagramId)) : tekst(ruw);
    const nieuw = stand.diagramSleutel(t);
    if (nieuw) return { profielId: nieuw.profielId, diagramId: nieuw.id };
    const past = talen.flatMap(([pid, p]) => Object.keys(p.diagrams || {}).filter((id) => id === t || `${pid}::${id}` === t).map((id) => ({ profielId: pid, diagramId: id })));
    if (past.length === 1) return past[0];
    return { fout: past.length ? `"${t}" bestaat in meer talen; schrijf ${past.map((x) => `${x.profielId}::${x.diagramId}`).join(" of ")}` : `diagram "${t}" bestaat niet` };
  }

  const veld = regel.soort === "veld-verwijzing";
  const mag = (pid, el) =>
    !!el && !el.source && (!veld || heeftVelden(el)) &&
    (!regel.profielen || regel.profielen.includes(pid)) &&
    (!regel.elementTypes || regel.elementTypes.includes(el.elementType)) &&
    (!regel.aard || !stand.aardVan || [undefined, regel.aard].includes(stand.aardVan(pid, el.elementType) ?? undefined));
  const alle = talen.flatMap(([pid, p]) => Object.values(p.elements || {}).filter((el) => mag(pid, el)).map((el) => ({ pid, el })));
  /** Eén element; een lijst als het er meer zijn. */
  const element = (t) => {
    const nieuw = stand.sleutel(t);
    if (nieuw) return alle.filter((x) => x.pid === nieuw.profielId && x.el.id === nieuw.id);
    const opId = alle.filter((x) => `${x.pid}::${x.el.id}` === t || x.el.id === t);
    return opId.length ? opId : alle.filter((x) => norm(x.el.naam) === norm(t));
  };
  const noem = (l) => l.slice(0, 8).map((x) => `${x.pid}::${x.el.id}`).join(" of ");

  if (!veld) {
    const t = ruw && typeof ruw === "object" ? (ruw.profielId ? `${ruw.profielId}::${tekst(ruw.elementId)}` : tekst(ruw.elementId)) : tekst(ruw);
    const past = element(t);
    if (past.length === 1) return { profielId: past[0].pid, elementId: past[0].el.id };
    if (past.length) return { fout: `"${t}" past op meer elementen; schrijf ${noem(past)}` };
    return { fout: `"${t}" is geen element waar deze eigenschap naar kan wijzen; geef ${VORM[regel.soort]}${regel.elementTypes ? ` van type ${regel.elementTypes.join("/")}` : ""}` };
  }

  const uit = (x, v) => ({ profielId: x.pid, elementId: x.el.id, veldNaam: v.naam, ...(v.uuid ? { uuid: v.uuid } : {}) });
  const metVeld = (lijst, naam) => lijst.flatMap((x) => veldenVanElement(x.el).filter((v) => v.uuid === naam || v.naam === naam).map((v) => ({ x, v })));
  let wie, wat, t;
  if (ruw && typeof ruw === "object") {
    wie = ruw.profielId ? `${ruw.profielId}::${tekst(ruw.elementId)}` : tekst(ruw.elementId);
    wat = tekst(ruw.uuid) || tekst(ruw.veldNaam);
    t = `${wie}.${wat || "?"}`;
  } else {
    t = tekst(ruw);
    const opUuid = alle.flatMap((x) => veldenVanElement(x.el).filter((v) => v.uuid && v.uuid === t).map((v) => ({ x, v })));
    if (opUuid.length === 1) return uit(opUuid[0].x, opUuid[0].v);
    const punt = t.lastIndexOf(".");
    wie = punt > 0 ? t.slice(0, punt).trim() : t;
    wat = punt > 0 ? t.slice(punt + 1).trim() : "";
  }
  const past = element(wie);
  const velden = metVeld(past, wat);
  if (velden.length === 1) return uit(velden[0].x, velden[0].v);
  if (velden.length) return { fout: `"${t}" past op meer velden; schrijf ${velden.slice(0, 8).map(({ x, v }) => `${x.pid}::${x.el.id}.${v.naam}`).join(" of ")}` };
  if (past.length === 1) return { fout: `"${past[0].el.naam || past[0].el.id}" heeft geen veld "${wat}"; wel: ${veldenVanElement(past[0].el).slice(0, 20).map((v) => v.naam).join(", ")}` };
  // Niet gevonden. Een veld met die naam elders noemen we, maar kiezen we niet.
  const elders = metVeld(alle, wat || wie).slice(0, 5).map(({ x, v }) => `${x.el.id}.${v.naam}`);
  return { fout: `"${t}" wijst geen veld aan; geef ${VORM[regel.soort]}${elders.length ? `, bv. ${elders.join(" of ")}` : ""}` };
}
