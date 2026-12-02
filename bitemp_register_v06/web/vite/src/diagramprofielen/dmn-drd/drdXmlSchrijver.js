// @ts-check
/**
 * drdXmlSchrijver — **schrijver** voor een heel DRD als DMN 1.3 XML: het
 * core-model van het DMN DRD-profiel → `dmn:definitions` met alle
 * beslissingen, invoergegevens, business knowledge models, kennisbronnen,
 * hun requirements, notities en de DMNDI-diagramlaag. De terugweg van
 * `transformatie/dmnXml.js` + `dmnXmlRegels.js` (exit-garantie, 02-12).
 *
 * Verschil met `dmnArtefact.js`: dat schrijft één beslissing met haar keten
 * voor een engine, gebonden aan een e-dienst en een objecttype. Dit schrijft
 * het model zoals het is, zonder e-dienst: elk element, ook zonder
 * beslistabel, en de opmaak van elk diagram.
 *
 * Een beslissing met een beslistabel krijgt haar `decisionTable` van dezelfde
 * schrijver als het artefact (`schrijfBeslistabel`): invoerexpressies gaan van
 * CEL naar FEEL, en een kolom die het resultaat van een andere beslissing
 * leest, heet naar de uitvoer van die beslissing.
 *
 * Wat niet meegaat (met een melding): kaders (`boundary`, alleen opmaak) en
 * kleuren. Id's komen uit de naam; de import bewaart de oorspronkelijke id's
 * niet, dus een rondreis geeft dezelfde inhoud met andere id's.
 *
 * Puur: geen DOM nodig, de uitvoer is tekst.
 */
import { schrijfBeslistabel } from "../../transformatie/dmnXmlSchrijver.js";
import { bpmnIdUit, randpunt, midden } from "../../transformatie/bpmnXmlSchrijver.js";
import { bronnenVan, metInvoerUitDrd } from "./invoerUitDrd.js";

const NS = {
  dmn: "https://www.omg.org/spec/DMN/20191111/MODEL/",
  dmndi: "https://www.omg.org/spec/DMN/20191111/DMNDI/",
  dc: "http://www.omg.org/spec/DMN/20180521/DC/",
  di: "http://www.omg.org/spec/DMN/20180521/DI/",
};

/** Elementtype → DMN-element (in de volgorde waarin ze in het bestand komen). */
const DRG = { decision: "decision", inputData: "inputData", bkm: "businessKnowledgeModel", knowledgeSource: "knowledgeSource" };

/**
 * Per requirement-connector: het DMN-element, wie het mag dragen (het doel) en hoe het vereiste
 * (de bron) heet. De volgorde is de volgorde binnen het dragende element (DMN-schema).
 */
const REQUIREMENTS = [
  { type: "infoReq", tag: "informationRequirement", doel: ["decision"], ref: { decision: "requiredDecision", inputData: "requiredInput" } },
  { type: "knowReq", tag: "knowledgeRequirement", doel: ["decision", "bkm"], ref: { bkm: "requiredKnowledge" } },
  { type: "authReq", tag: "authorityRequirement", doel: ["decision", "bkm", "knowledgeSource"], ref: { knowledgeSource: "requiredAuthority", decision: "requiredDecision", inputData: "requiredInput" } },
];

const STANDAARD_MAAT = { width: 180, height: 70 };

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attrs = (obj) =>
  Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join("");

/**
 * De beslistabel zoals ze de deur uitgaat: kolommen volgen het DRD van nu (zonder er kolommen bij
 * te maken), en een kolom uit een andere beslissing leest de uitvoer onder de naam van die uitvoer.
 */
function tabelVoorExport(elements, el, diagnostics) {
  const tabel = metInvoerUitDrd(el.data.beslistabel, bronnenVan(elements, el.id), (_gegeven, kolom) => kolom?.fieldRef || null, { alleenBestaand: true });
  return {
    ...tabel,
    inputs: (tabel.inputs || []).map((c) => {
      if (c.bron?.soort !== "beslissing" || c.bronWeg) return c;
      const outs = elements[c.bron.elementId]?.data?.beslistabel?.outputs || [];
      const out = c.bron.uitvoerId ? outs.find((o) => o.id === c.bron.uitvoerId) : outs[0];
      const uitvoerNaam = out?.naam || out?.fieldRef?.veldnaam;
      if (!uitvoerNaam) {
        diagnostics.push({ severity: "warning", code: "DMN-KETEN", message: `Kolom "${c.naam}" in "${el.naam}": de uitvoer van "${elements[c.bron.elementId]?.naam || c.bron.elementId}" is niet gevonden of heeft geen naam`, sourceId: c.id, path: null });
        return c;
      }
      return { ...c, naam: uitvoerNaam, label: c.label || c.naam };
    }),
  };
}

/**
 * @param {Object} invoer
 * @param {{elements: Record<string, any>, diagrams?: Record<string, any>}} invoer.model - core-model van het DRD-profiel
 * @param {string} [invoer.naam]        - naam van de definitions (bv. de mapnaam)
 * @param {string} [invoer.namespace]
 * @returns {{xml: string, ids: Map<string,string>, diagnostics: any[], stats: Record<string, number>}}
 */
export function schrijfDrd({ model, naam = "DRD", namespace = "http://omnium-ide.nl/schema/dmn" }) {
  const elements = model?.elements || {};
  const lijst = Object.values(elements);
  const diagnostics = [];
  const meld = (severity, message, sourceId = null) => diagnostics.push({ severity, code: "DMN-SCHRIJVER", message, sourceId, path: null });

  const bezet = new Set();
  const uniek = (wens, terugval) => {
    const basis = bpmnIdUit(wens) || bpmnIdUit(terugval) || "id";
    let id = basis;
    for (let i = 2; bezet.has(id); i++) id = `${basis}-${i}`;
    bezet.add(id);
    return id;
  };
  const definitiesId = uniek(`definitions-${naam}`, "definitions");

  /** Omnium-id → XML-id, voor alles wat in het bestand komt. */
  const ids = new Map();
  const knopen = lijst.filter((e) => !(e.source && e.target));
  for (const el of knopen) {
    if (DRG[el.elementType]) ids.set(el.id, uniek(el.naam, el.id));
    else if (el.elementType === "notitie") ids.set(el.id, uniek(`notitie-${el.id}`, "notitie"));
    else if (el.elementType === "boundary") meld("info", `Kader "${el.naam || el.id}" is opmaak; DMN kent het niet`, el.id);
    else meld("warning", `${el.elementType} "${el.naam || el.id}" kent DMN niet; overgeslagen`, el.id);
  }

  // ── Requirements per dragend element ──
  /** doel-id → per requirement-tag de regels. */
  const eisen = new Map();
  let aantalEisen = 0;
  for (const conn of lijst.filter((e) => e.source && e.target)) {
    if (conn.elementType === "notitielijn") continue; // zie de artefacten
    const soort = REQUIREMENTS.find((r) => r.type === conn.elementType);
    const bron = elements[conn.source];
    const doel = elements[conn.target];
    const ref = soort?.ref[bron?.elementType];
    if (!soort || !ref || !soort.doel.includes(doel?.elementType) || !ids.has(conn.source) || !ids.has(conn.target)) {
      meld("warning", `Verbinding ${conn.elementType} van "${bron?.naam || conn.source}" naar "${doel?.naam || conn.target}" past niet in DMN; overgeslagen`, conn.id);
      continue;
    }
    const id = uniek(`${ids.get(conn.target)}-vereist-${ids.get(conn.source)}`, conn.id);
    ids.set(conn.id, id);
    aantalEisen += 1;
    if (!eisen.has(conn.target)) eisen.set(conn.target, {});
    const perTag = eisen.get(conn.target);
    (perTag[soort.tag] ||= []).push(`    <dmn:${soort.tag}${attrs({ id })}>`, `      <dmn:${ref}${attrs({ href: `#${ids.get(conn.source)}` })} />`, `    </dmn:${soort.tag}>`);
  }
  const eisRegels = (elementId) => REQUIREMENTS.flatMap((r) => eisen.get(elementId)?.[r.tag] || []);

  // ── DRG-elementen ──
  const r = [];
  let tabellen = 0;
  for (const type of Object.keys(DRG)) {
    for (const el of knopen.filter((e) => e.elementType === type)) {
      const id = ids.get(el.id);
      const binnen = [];
      if (el.data?.beschrijving) binnen.push(`    <dmn:description>${esc(el.data.beschrijving)}</dmn:description>`);
      if (type === "decision" && el.data?.vraag) binnen.push(`    <dmn:question>${esc(el.data.vraag)}</dmn:question>`);
      binnen.push(...eisRegels(el.id));
      if (type === "decision" && el.data?.beslistabel) {
        tabellen += 1;
        binnen.push(...schrijfBeslistabel({ id, tabel: tabelVoorExport(elements, el, diagnostics) }, diagnostics));
      }
      const kop = `dmn:${DRG[type]}${attrs({ id, name: el.naam || id })}`;
      if (binnen.length) r.push(`  <${kop}>`, ...binnen, `  </dmn:${DRG[type]}>`);
      else r.push(`  <${kop} />`);
    }
  }

  // ── Artefacten: notities en hun lijnen ──
  for (const el of knopen.filter((e) => e.elementType === "notitie")) {
    r.push(`  <dmn:textAnnotation${attrs({ id: ids.get(el.id) })}>`, `    <dmn:text>${esc(el.data?.tekst || el.naam || "")}</dmn:text>`, `  </dmn:textAnnotation>`);
  }
  for (const conn of lijst.filter((e) => e.source && e.target && e.elementType === "notitielijn")) {
    if (!ids.has(conn.source) || !ids.has(conn.target)) continue;
    const id = uniek(`lijn-${ids.get(conn.source)}-${ids.get(conn.target)}`, conn.id);
    ids.set(conn.id, id);
    r.push(`  <dmn:association${attrs({ id })}>`, `    <dmn:sourceRef${attrs({ href: `#${ids.get(conn.source)}` })} />`, `    <dmn:targetRef${attrs({ href: `#${ids.get(conn.target)}` })} />`, `  </dmn:association>`);
  }

  // ── DMNDI: per diagram de vormen en de lijnen ──
  const di = [];
  const diagrammen = Object.values(model?.diagrams || {});
  for (const diagram of diagrammen) {
    const diagramId = uniek(`drd-${diagram.naam || diagram.id}`, "drd");
    /** element-id → vorm van het eerste voorkomen (een lijn hoort bij een element, niet bij een voorkomen). */
    const vormen = new Map();
    di.push(`    <dmndi:DMNDiagram${attrs({ id: diagramId, name: diagram.naam })}>`);
    for (const n of diagram.nodes || []) {
      const xmlId = ids.get(n.elementId);
      const el = elements[n.elementId];
      if (!xmlId || !el || (el.source && el.target)) continue;
      const maat = n.size || STANDAARD_MAAT;
      const vorm = { x: Math.round(n.position?.x || 0), y: Math.round(n.position?.y || 0), width: Math.round(maat.width), height: Math.round(maat.height) };
      if (!vormen.has(el.id)) vormen.set(el.id, vorm);
      di.push(`      <dmndi:DMNShape${attrs({ id: uniek(`${xmlId}-vorm`, "vorm"), dmnElementRef: xmlId })}><dc:Bounds${attrs(vorm)} /></dmndi:DMNShape>`);
    }
    const verborgen = new Set(diagram.verborgenConnectoren || []);
    for (const conn of lijst.filter((e) => e.source && e.target && ids.has(e.id) && !verborgen.has(e.id))) {
      const bron = vormen.get(conn.source);
      const doel = vormen.get(conn.target);
      if (!bron || !doel) continue;
      const knikken = (conn.data?.knikken || []).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
      const punten = [randpunt(bron, knikken[0] || midden(doel)), ...knikken, randpunt(doel, knikken[knikken.length - 1] || midden(bron))];
      di.push(`      <dmndi:DMNEdge${attrs({ id: uniek(`${ids.get(conn.id)}-lijn`, "lijn"), dmnElementRef: ids.get(conn.id) })}>${punten.map((p) => `<di:waypoint${attrs({ x: p.x, y: p.y })} />`).join("")}</dmndi:DMNEdge>`);
    }
    di.push(`    </dmndi:DMNDiagram>`);
  }

  const ns = { "xmlns:dmn": NS.dmn, ...(di.length ? { "xmlns:dmndi": NS.dmndi, "xmlns:dc": NS.dc, "xmlns:di": NS.di } : {}) };
  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<dmn:definitions${attrs({ ...ns, id: definitiesId, name: naam, namespace })}>`,
    ...r,
    ...(di.length ? [`  <dmndi:DMNDI>`, ...di, `  </dmndi:DMNDI>`] : []),
    `</dmn:definitions>`,
    "",
  ].join("\n");

  const tel = (type) => knopen.filter((e) => e.elementType === type && ids.has(e.id)).length;
  return {
    xml,
    ids,
    diagnostics,
    stats: { beslissingen: tel("decision"), tabellen, invoergegevens: tel("inputData"), bkms: tel("bkm"), kennisbronnen: tel("knowledgeSource"), requirements: aantalEisen, diagrammen: diagrammen.length },
  };
}
