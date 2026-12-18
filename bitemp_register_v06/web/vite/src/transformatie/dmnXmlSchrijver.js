// @ts-check
/**
 * dmnXmlSchrijver — **schrijver** voor DMN 1.3 XML: één beslissing met een
 * beslistabel (de vorm van `dmn/dmnModel.js`: inputs, outputs, rules) →
 * `dmn:definitions` met één `decision` en zijn `decisionTable`
 * (docs/TRANSFORMATIES.md §11.12).
 *
 * Wat de schrijver per kolom nodig heeft:
 * - input: `naam` (de variabele die de engine aanbiedt), `expressie` (CEL in
 *   het model, hier omgezet naar FEEL; standaard = naam), `type` (typeRef) en `label`;
 * - output: `naam`, `type` en `label`;
 * - regel: per kolom-id de tekst van de cel (FEEL unary test of expressie;
 *   leeg = "-", elke waarde), en `toelichting` (description).
 *
 * Keten (16-11): `vereist` zijn de beslissingen die de hoofdbeslissing (direct of verder terug)
 * nodig heeft. Ze komen in hetzelfde bestand, en elke beslissing krijgt per vereiste beslissing een
 * `informationRequirement` met `requiredDecision`. De engine rekent ze eerst uit en biedt hun
 * uitvoer aan onder de naam van de uitvoerkolom; de invoerkolom leest die naam.
 *
 * Engine-neutraal: DMN 1.3 kent geen engine-dialect in de tabel zelf. Hoe de
 * engine de invoer vult (bij GZAC: input-parameters op de businessRuleTask)
 * staat in de BPMN-regelset.
 *
 * Puur: geen DOM nodig, de uitvoer is tekst.
 */
import { celNaarFeel } from "./celOmzetting.js";
import { leesWaarde } from "../simulatie/beslistabel.js";

const NS = {
  dmn: "https://www.omg.org/spec/DMN/20191111/MODEL/",
};

/**
 * Go- of modeltype → DMN typeRef (FEEL-basistypen). Getallen worden "number":
 * Valtimo geeft dossierwaarden via Jackson door, en een getal komt dan als
 * Double (50.0) binnen; "integer" kan daarop botsen (FUNDAMENT, cg-test 30-10).
 */
const TYPE_REF = {
  string: "string",
  tekst: "string",
  bool: "boolean",
  boolean: "boolean",
  int: "number",
  int64: "number",
  integer: "number",
  float64: "number",
  double: "number",
  number: "number",
  date: "date",
  datum: "date",
};
export const typeRef = (type) => TYPE_REF[String(type || "").toLowerCase()] || "string";
/** Een type dat de schrijver kent (anders wordt het "string"). */
export const isBekendType = (type) => String(type || "").toLowerCase() in TYPE_REF;
/**
 * De typeRef in de XML. Zonder type géén typeRef (18-12, proef op een kale Operaton): met
 * typeRef="string" zet de engine een echte ja/nee of een echt getal om naar tekst, en past een cel
 * `false` of `60` er niet meer op. Zonder typeRef vergelijkt de engine de waarde zoals ze is.
 */
const typeRefOf = (type) => (String(type || "").trim() ? typeRef(type) : undefined);

const HIT_POLICIES = new Set(["UNIQUE", "FIRST", "PRIORITY", "ANY", "COLLECT", "RULE ORDER", "OUTPUT ORDER"]);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attrs = (obj) =>
  Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join("");

/**
 * @param {Object} invoer
 * @param {{id: string, naam?: string, tabel: any, vereistIds?: string[]}} invoer.beslissing - decision-id (= artefact-identifier), naam en beslistabel
 * @param {{id: string, naam?: string, tabel: any, vereistIds?: string[]}[]} [invoer.vereist] - de vereiste beslissingen (keten)
 * @param {string} [invoer.namespace]
 * @param {{namespaces?: Record<string, string>, beslissing?: Record<string, string>}} [invoer.engine] - wat een
 *   engine extra wil: attributen op elke beslissing (ook de vereiste) met hun namespaces. Zonder: kale DMN.
 * @returns {{xml: string, diagnostics: any[]}}
 */
export function schrijfDmn({ beslissing, vereist = [], namespace = "http://bpmn.io/schema/dmn", engine = null }) {
  const diagnostics = [];
  const r = [];
  const extra = engine?.beslissing || {};
  const ns = {};
  for (const p of [...new Set(Object.keys(extra).filter((k) => k.includes(":")).map((k) => k.split(":")[0]))].sort()) {
    if (!engine?.namespaces?.[p]) throw new Error(`De engine gebruikt prefix "${p}" zonder namespace.`);
    ns[`xmlns:${p}`] = engine.namespaces[p];
  }
  for (const b of [beslissing, ...vereist]) r.push(...schrijfBeslissing(b, diagnostics, extra));
  const id = beslissing.id;
  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<dmn:definitions${attrs({ "xmlns:dmn": NS.dmn, ...ns, id: `Definitions_${id}`, name: beslissing.naam || id, namespace })}>`,
    ...r,
    `</dmn:definitions>`,
    "",
  ].join("\n");
  return { xml, diagnostics };
}

/** Eén `dmn:decision` met haar vereisten en tabel, als regels. */
function schrijfBeslissing(beslissing, diagnostics, extra = {}) {
  const id = beslissing.id;
  const r = [];
  r.push(`  <dmn:decision${attrs({ id, name: beslissing.naam || beslissing.tabel?.naam || id, ...extra })}>`);
  for (const v of beslissing.vereistIds || []) {
    r.push(`    <dmn:informationRequirement${attrs({ id: `${id}-vereist-${v}` })}>`);
    r.push(`      <dmn:requiredDecision${attrs({ href: `#${v}` })} />`);
    r.push(`    </dmn:informationRequirement>`);
  }
  r.push(...schrijfBeslistabel(beslissing, diagnostics));
  r.push(`  </dmn:decision>`);
  return r;
}

/**
 * Een uitkomstcel voor de engine (18-12). Een waarde ("tekst", 12, true) gaat ongewijzigd door. Een
 * expressie is CEL in het model en wordt FEEL, net als de invoerexpressie: `bedrag * 0.5`,
 * `leeftijd(geboortedatum, peildatum)`. Kan dat niet, dan is het een fout en blijft de tekst staan;
 * is het geen CEL, dan gaat ze door als FEEL, met een melding.
 */
function uitkomstNaarFeel(t, regel, kolom, diagnostics) {
  if (!t || leesWaarde(t)) return t;
  const om = celNaarFeel(t);
  if (om.tekst) return om.tekst;
  const wie = `Regel "${regel.id}", uitkomst "${kolom.naam || kolom.id}"`;
  if (om.geenCel) diagnostics.push({ severity: "warning", code: "DMN-SCHRIJVER", message: `${wie}: de expressie is geen CEL en gaat ongewijzigd door als FEEL`, sourceId: regel.id, path: null });
  else diagnostics.push({ severity: "error", code: "DMN-EXPRESSIE", message: `${wie}: ${om.fout}`, sourceId: regel.id, path: null });
  return t;
}

/**
 * De `dmn:decisionTable` van een beslissing, als regels (ingesprongen als kind van `dmn:decision`).
 * Los beschikbaar voor de DRD-schrijver (`drdXmlSchrijver.js`), die de beslissing zelf schrijft.
 * @param {{id: string, tabel: any}} beslissing
 * @param {any[]} diagnostics
 * @returns {string[]}
 */
export function schrijfBeslistabel(beslissing, diagnostics) {
  const meld = (message, sourceId = null) => diagnostics.push({ severity: "warning", code: "DMN-SCHRIJVER", message, sourceId, path: null });
  const tabel = beslissing.tabel || {};
  const inputs = tabel.inputs || [];
  const outputs = tabel.outputs || [];
  const hitPolicy = String(tabel.hitPolicy || "UNIQUE").toUpperCase();
  if (!HIT_POLICIES.has(hitPolicy)) meld(`Onbekende hitPolicy "${tabel.hitPolicy}"`);

  const id = beslissing.id;
  const r = [];
  r.push(`    <dmn:decisionTable${attrs({ id: `${id}-tabel`, hitPolicy })}>`);
  inputs.forEach((c, i) => {
    const naam = c.naam || c.fieldRef?.veldnaam;
    if (!naam && !c.expressie) meld(`Input-kolom ${i + 1} heeft geen naam of expressie`, c.id);
    r.push(`      <dmn:input${attrs({ id: c.id, label: c.label || naam })}>`);
    r.push(`        <dmn:inputExpression${attrs({ id: `${c.id}-expressie`, typeRef: typeRefOf(c.type) })}>`);
    // De invoerexpressie is CEL in het model; de engine krijgt FEEL (besluit Mark 12-11,
    // celOmzetting.js). Is het geen geldige CEL, dan is het nog FEEL: ongewijzigd door, met een melding.
    let expressie = c.expressie || "";
    if (expressie) {
      const om = celNaarFeel(expressie);
      if (om.tekst) expressie = om.tekst;
      else if (om.geenCel) meld(`Input-kolom "${c.label || naam}": de expressie is geen CEL en gaat ongewijzigd door als FEEL`, c.id);
      else diagnostics.push({ severity: "error", code: "DMN-EXPRESSIE", message: `Input-kolom "${c.label || naam}": ${om.fout}`, sourceId: c.id, path: null });
    }
    r.push(`          <dmn:text>${esc(expressie || naam || "")}</dmn:text>`);
    r.push(`        </dmn:inputExpression>`);
    r.push(`      </dmn:input>`);
  });
  outputs.forEach((c, i) => {
    if (!c.naam) meld(`Output-kolom ${i + 1} heeft geen naam`, c.id);
    r.push(`      <dmn:output${attrs({ id: c.id, label: c.label || c.naam, name: c.naam, typeRef: typeRefOf(c.type) })} />`);
  });
  for (const regel of tabel.rules || []) {
    r.push(`      <dmn:rule${attrs({ id: regel.id })}>`);
    if (regel.toelichting) r.push(`        <dmn:description>${esc(regel.toelichting)}</dmn:description>`);
    for (const c of inputs) {
      const t = String(regel.inputEntries?.[c.id] ?? "").trim();
      r.push(`        <dmn:inputEntry${attrs({ id: `${regel.id}-${c.id}` })}><dmn:text>${esc(t || "-")}</dmn:text></dmn:inputEntry>`);
    }
    for (const c of outputs) {
      const t = String(regel.outputEntries?.[c.id] ?? "").trim();
      if (!t) meld(`Regel "${regel.id}": geen uitkomst voor "${c.naam}"`, regel.id);
      r.push(`        <dmn:outputEntry${attrs({ id: `${regel.id}-${c.id}` })}><dmn:text>${esc(uitkomstNaarFeel(t, regel, c, diagnostics))}</dmn:text></dmn:outputEntry>`);
    }
    r.push(`      </dmn:rule>`);
  }
  r.push(`    </dmn:decisionTable>`);
  return r;
}
