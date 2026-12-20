// @ts-check
/**
 * bpmnXmlSchrijver — **schrijver** voor BPMN 2.0 XML: één diagram van het
 * BPMN-profiel (bpmn-motor) → `bpmn:definitions` met één `bpmn:process` en de
 * BPMNDI-diagramlaag (shapes met bounds, edges met waypoints). De terugweg van
 * `bpmnXml.js` (de lezer); samen de rondgang Omnium ↔ engine (2026-10-30).
 *
 * Engine-neutraal: wat een engine extra wil (Operaton/Camunda 7:
 * candidateGroups, asyncAfter, een expressie op een servicetaak, de
 * multi-instance-verzameling, `camunda:in`/`camunda:out` bij een call activity) komt uit een
 * **engine-regelset** (bv. `diagramprofielen/bpmn/bpmnGzacRegels.js`). Zonder
 * regelset schrijft hij kale BPMN.
 *
 * Id's: `data.bpmnId` als die er is (de lezer bewaart de id uit de XML; een
 * engine bindt acties en formulieren op die activityId), anders een slug van de
 * naam, anders de Omnium-id. Uniek gemaakt binnen het proces.
 *
 * Berichten: een event met soort "bericht" en een `data.bericht` (de naam)
 * krijgt een `bpmn:message` op definitions-niveau en een messageRef. Een
 * werpend tussen-event (`data.richting` "werpt") wordt een
 * intermediateThrowEvent; wat de engine bij het werpen doet (Operaton: het
 * message start event van een ander proces correleren) komt uit de regelset
 * (`berichten.werpen`, met `{bericht}` voor de naam). Wacht er een lopend proces op het
 * bericht (`wekbareBerichten`), dan `berichten.wekken` (correlate). Een berichtnaam
 * `${variabele}` wordt de expressie uit `berichten.variabel` (0.8.0). Vaste
 * procesvariabelen van een taak (`data.zetVariabelen`) worden output-parameters.
 *
 * Beslistabellen: een businessRuleTask met `data.beslissing` (decision-id) en
 * `data.resultaat`. Waar de engine de kolommen van de tabel vandaan haalt,
 * komt mee in `beslissingen` (per decision-id de `invoer` uit dmnArtefact);
 * de regelset (`taken.businessRuleTask.invoer`) maakt er input-parameters van,
 * per bron (dossierwaarde of procesvariabele) een sjabloon.
 * Engine-attributen die een modelwaarde dragen staan in `uitData` van de
 * regelset (`{veld}` = data.veld; `{veld|kebab}` = dezelfde waarde als sleutel
 * met koppeltekens, zie `sleutel.js`).
 *
 * Pools, lanes en message flows zijn notatie (08-11): een pool die een deelnemer
 * buiten het proces is (bv. "Klantportaal") valt met zijn inhoud weg, met een
 * info-melding; zie `deelnemersBuitenProces`. Lanes en message flows ook (info).
 *
 * Data (16-11, ontwerp Simulatie §11.8): een data-object wordt een `dataObject` met een
 * `dataObjectReference`; met rol invoer/uitvoer een `dataInput`/`dataOutput` in de
 * `ioSpecification` van het proces; een data store een `dataStore` (definitions) met een
 * `dataStoreReference`. Het type wordt een `itemDefinition` (structureRef = de naam van het type,
 * via `typeNaam`) waar `itemSubjectRef` naar wijst; de toestand een `dataState`. Een lijn
 * data → taak is een `dataInputAssociation` (met een property `__targetRef_placeholder` als doel,
 * zoals bpmn.io), taak → data een `dataOutputAssociation`; "lezen en schrijven" allebei. Een lijn
 * naar iets anders dan een activiteit blijft weg (melding). Met een engine-regelset alleen als die
 * `data: true` zet; anders is data notatie (info-melding), zodat een uitrol niet ongemerkt verandert.
 *
 * Voor een engine nog niet: notities, boundary events en de inhoud van subprocessen. Die geven een
 * melding `BPMN-SCHRIJVER` en blijven weg.
 *
 * **Volledig** (03-12, de losse export; docs/TRANSFORMATIES.md §12.2): met `volledig` en zonder
 * engine-regelset is niets notatie. Elke pool wordt een `participant` in een `collaboration`, met
 * een eigen `process` als hij inhoud heeft; lanes worden een `laneSet`; een boundary event een
 * `boundaryEvent` op zijn gastheer; message flows, notities (`textAnnotation` + `association`) en
 * data gaan mee; de inhoud van een subproces (zijn eigen diagram, `gedragDiagramId`) komt ín het
 * `subProcess`, met een eigen `BPMNDiagram`. De id's uit de XML blijven zoals ze waren (`bpmnId`,
 * en `bronId` voor wat de engine-uitvoer geen bpmnId geeft). Zonder `volledig` verandert er niets
 * aan de uitvoer: de rondgang met een engine en de hashes van de artefacten blijven gelijk.
 *
 * Puur: geen DOM nodig, de uitvoer is tekst.
 */

import { kebab } from "./sleutel.js";
import { celNaarJuel, isJuel } from "./celOmzetting.js";
import { TIMER_TAG, timerFout } from "./bpmnTimer.js";

const TAAK_TAG = {
  "": "task",
  user: "userTask",
  service: "serviceTask",
  send: "sendTask",
  receive: "receiveTask",
  manual: "manualTask",
  script: "scriptTask",
  businessRule: "businessRuleTask",
};
const TAAK_AARDEN = new Set([...Object.values(TAAK_TAG), "callActivity"]);
const EVENT_TAG = { "start-event": "startEvent", "eind-event": "endEvent", "tussen-event": "intermediateCatchEvent" };
const GATEWAY_TAG = { exclusief: "exclusiveGateway", parallel: "parallelGateway", inclusief: "inclusiveGateway", "event-gateway": "eventBasedGateway", complex: "complexGateway" };
const SOORT_DEFINITIE = {
  bericht: "messageEventDefinition",
  timer: "timerEventDefinition",
  fout: "errorEventDefinition",
  signaal: "signalEventDefinition",
  escalatie: "escalationEventDefinition",
  compensatie: "compensateEventDefinition",
  conditioneel: "conditionalEventDefinition",
  link: "linkEventDefinition",
  annulering: "cancelEventDefinition",
  terminate: "terminateEventDefinition",
};
/** Standaardmaat in BPMNDI als het diagram er geen heeft (events en gateways hebben een vaste maat). */
const STANDAARD_MAAT = { event: { width: 36, height: 36 }, gateway: { width: 50, height: 50 }, taak: { width: 100, height: 80 }, "data-object": { width: 36, height: 50 }, "data-store": { width: 50, height: 50 }, pool: { width: 600, height: 250 }, lane: { width: 570, height: 125 }, notitie: { width: 100, height: 30 } };
const DATA_TYPEN = new Set(["data-object", "data-store"]);

const NS = {
  bpmn: "http://www.omg.org/spec/BPMN/20100524/MODEL",
  bpmndi: "http://www.omg.org/spec/BPMN/20100524/DI",
  dc: "http://www.omg.org/spec/DD/20100524/DC",
  di: "http://www.omg.org/spec/DD/20100524/DI",
  xsi: "http://www.w3.org/2001/XMLSchema-instance",
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attrs = (obj) =>
  Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join("");

/** Een geldige XML-id (NCName) uit vrije tekst: kleine letters, koppeltekens. */
export function bpmnIdUit(tekst) {
  const s = String(tekst || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s && /^[a-z_]/.test(s) ? s : s ? `_${s}` : "";
}

/**
 * Variabelen van een call activity uit de modeltekst: "a, b:c" → [{bron:"a",doel:"a"},
 * {bron:"b",doel:"c"}] (bron = de kant waar hij vandaan komt); "alle" (of "*") → "alle".
 * @param {string} tekst
 * @returns {"alle" | {bron: string, doel: string}[]}
 */
export function variabelenLijst(tekst) {
  const delen = String(tekst || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (delen.some((d) => d === "*" || d.toLowerCase() === "alle")) return "alle";
  return delen.map((d) => {
    const [bron, doel] = d.split(":").map((s) => s.trim());
    return { bron, doel: doel || bron };
  });
}

/**
 * Een berichtnaam die een variabele is: `${beoordelingsbericht}` → {naam:"beoordelingsbericht"};
 * een andere expressie (`${a.b}`) → {expressie:"a.b"}; een vaste naam → null.
 * @param {string} bericht
 */
export function berichtVariabele(bericht) {
  const m = /^\s*[$#]\{\s*(.*?)\s*\}\s*$/.exec(String(bericht || ""));
  if (!m) return null;
  return /^[A-Za-z_]\w*$/.test(m[1]) ? { naam: m[1] } : { expressie: m[1] };
}

/**
 * Vaste procesvariabelen uit de modeltekst: "a=x, b = y" → [{naam:"a",waarde:"x"},{naam:"b",waarde:"y"}].
 * Een komma hoort bij de waarde tenzij er een nieuwe `naam=` op volgt.
 * @param {string} tekst
 */
export function zetLijst(tekst) {
  return String(tekst || "")
    .split(/[,\n](?=\s*[A-Za-z_]\w*\s*=)/)
    .map((s) => s.trim())
    .filter((s) => s.includes("="))
    .map((s) => ({ naam: s.slice(0, s.indexOf("=")).trim(), waarde: s.slice(s.indexOf("=") + 1).trim() }))
    .filter((x) => x.naam);
}

/**
 * Pools op een diagram (08-11, TRANSFORMATIES): welke elementen buiten het proces vallen.
 * Lidmaatschap loopt via `bevat`-connectoren (pool → lid, ook via een lane). Staan er
 * stroomelementen buiten elke pool, dan is dát het proces en zijn alle pools deelnemers
 * (bv. "Klantportaal", documentatie); anders is de pool met de meeste stroomelementen het
 * proces. Een deelnemer valt met al zijn leden weg.
 * @param {{elements: Record<string, any>}} model
 * @param {{nodes?: {elementId: string}[]}} diagram
 * @returns {{buiten: Set<string>, procesPool: string|null}}
 */
export function deelnemersBuitenProces(model, diagram) {
  const ids = (diagram.nodes || []).map((n) => n.elementId).filter((id) => model.elements?.[id]);
  const pools = ids.filter((id) => model.elements[id].elementType === "pool");
  if (!pools.length) return { buiten: new Set(), procesPool: null };
  const ouder = new Map();
  for (const e of Object.values(model.elements || {})) if (e.elementType === "bevat" && e.source && e.target) ouder.set(e.target, e.source);
  const poolVan = (id) => {
    const gezien = new Set();
    for (let p = ouder.get(id); p && !gezien.has(p); p = ouder.get(p)) {
      gezien.add(p);
      if (model.elements[p]?.elementType === "pool") return p;
    }
    return null;
  };
  const leden = new Map(pools.map((p) => [p, /** @type {string[]} */ ([])]));
  let losse = 0;
  const stroom = (id) => !!tagVan(model.elements[id]);
  for (const id of ids) {
    if (model.elements[id].elementType === "pool") continue;
    const p = poolVan(id);
    if (p && leden.has(p)) leden.get(p).push(id);
    else if (stroom(id)) losse += 1;
  }
  let procesPool = null;
  if (!losse) {
    let meeste = -1;
    for (const [p, l] of leden) {
      const n = l.filter(stroom).length;
      if (n > meeste) [procesPool, meeste] = [p, n];
    }
  }
  const buiten = new Set();
  for (const [p, l] of leden) {
    if (p === procesPool) continue;
    buiten.add(p);
    for (const id of l) buiten.add(id);
  }
  return { buiten, procesPool };
}

/** Het BPMN-element van een Omnium-element (of null als de schrijver het niet kent). */
function tagVan(el) {
  const t = el.elementType;
  if (t === "taak") {
    if (el.data?.aangeroepenProces) return "callActivity";
    const aard = el.data?.bpmnAard;
    if (aard && TAAK_AARDEN.has(aard) && aard !== "callActivity") return aard;
    return TAAK_TAG[el.data?.taakSoort || ""] || "task";
  }
  if (t === "subproces") return "subProcess";
  if (t === "tussen-event" && el.data?.richting === "werpt") return "intermediateThrowEvent";
  return EVENT_TAG[t] || GATEWAY_TAG[t] || null;
}
const maatSoort = (t) => (EVENT_TAG[t] ? "event" : GATEWAY_TAG[t] ? "gateway" : "taak");

/**
 * De maat waarop de Studio een event of gateway tekent (de vormen bpmn-event en bpmn-gateway in
 * diagramprofielen/bpmn/vormen.js; vormen.test.js bewaakt dat ze gelijk blijven). BPMNDI rekent
 * met 36 en 50. Lezer en schrijver leggen de twee vakken met hun midden op elkaar, zodat de
 * waypoints uit een bestand midden op de figuur uitkomen en een rondreis niets verschuift.
 */
export const EIGEN_MAAT = Object.freeze({ event: Object.freeze({ w: 30, h: 30 }), rand: Object.freeze({ w: 26, h: 26 }), gateway: Object.freeze({ w: 34, h: 34 }) });
/** @param {string} typeId - elementtype van het BPMN-profiel @returns {{w: number, h: number} | null} */
export function eigenMaatVanType(typeId) {
  if (typeId === "boundary-event") return EIGEN_MAAT.rand;
  return EIGEN_MAAT[maatSoort(typeId)] || null;
}

/** Snijpunt van de lijn middelpunt → p met de rand van de rechthoek (vorm). */
export function randpunt(v, p) {
  const cx = v.x + v.width / 2;
  const cy = v.y + v.height / 2;
  const dx = p.x - cx;
  const dy = p.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const t = Math.min(dx ? v.width / 2 / Math.abs(dx) : Infinity, dy ? v.height / 2 / Math.abs(dy) : Infinity);
  return { x: Math.round(cx + dx * t), y: Math.round(cy + dy * t) };
}
export const midden = (v) => ({ x: v.x + v.width / 2, y: v.y + v.height / 2 });

/**
 * @param {Object} invoer
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} invoer.model - core-model van het BPMN-profiel
 * @param {string} [invoer.diagramId]          - welk diagram (standaard het eerste)
 * @param {{id: string, naam?: string}} invoer.proces - process-id (bij GZAC = de artefact-identifier) en naam
 * @param {string} [invoer.targetNamespace]
 * @param {any} [invoer.engine]                - engine-regelset (null = kale BPMN)
 * @param {Record<string, any[]>} [invoer.beslissingen] - per decision-id de invoer van de beslistabel
 * @param {Set<string>} [invoer.wekbareBerichten] - berichtnamen waar een lopend proces op wacht (vangend
 *   tussen-event in de e-dienst): een werpend event wekt dat proces (`berichten.wekken`) in plaats van
 *   er een te starten (`berichten.werpen`)
 * @param {(ref: {profielId: string, elementId: string}) => string|null} [invoer.typeNaam] - de naam van het type
 *   van een data-object (structureRef); standaard het elementId van de verwijzing
 * @param {boolean} [invoer.volledig] - de losse export (zonder engine-regelset): pools als deelnemers met elk hun
 *   proces, lanes, boundary events, message flows, notities en de inhoud van subprocessen gaan mee, en de id's
 *   uit de XML blijven zoals ze waren. Zonder: de uitvoer voor een engine, waarin dat notatie is
 * @returns {{xml: string, ids: Map<string,string>, diagnostics: any[]}}
 */
export function schrijfBpmn({ model, diagramId, proces, targetNamespace = "http://bpmn.io/schema/bpmn", engine = null, beslissingen = {}, wekbareBerichten = new Set(), typeNaam = (ref) => ref?.elementId || null, volledig = false }) {
  if (volledig && engine) throw new Error("De volledige BPMN (pools, lanes, notities) is voor de losse export, zonder engine-regelset.");
  const diagnostics = [];
  const meld = (message, sourceId = null) => diagnostics.push({ severity: "warning", code: "BPMN-SCHRIJVER", message, sourceId, path: null });
  const diagram = diagramId ? model.diagrams?.[diagramId] : Object.values(model.diagrams || {})[0];
  if (!diagram) throw new Error(`Diagram "${diagramId || "(eerste)"}" niet gevonden.`);

  const info = (message, sourceId = null) => diagnostics.push({ severity: "info", code: "BPMN-SCHRIJVER", message, sourceId, path: null });

  // ── Deelnemers buiten het proces (pools): met inhoud overgeslagen ──
  // Volledig: elke pool is een deelnemer met zijn eigen proces; niets valt weg.
  const stand = deelnemersBuitenProces(model, diagram);
  const buiten = volledig ? new Set() : stand.buiten;
  const procesPool = stand.procesPool;
  for (const id of buiten) {
    const el = model.elements[id];
    if (el?.elementType === "pool") info(`Pool "${el.naam || el.id}" is een deelnemer buiten het proces; met zijn inhoud overgeslagen (notatie)`, el.id);
  }

  // ── Lidmaatschap (volledig): pool → lane → knoop via `bevat`; een boundary event via zijn gastheer ──
  const ouder = new Map();
  if (volledig) for (const e of Object.values(model.elements || {})) if (e.elementType === "bevat" && e.source && e.target) ouder.set(e.target, e.source);
  const poolsOpDiagram = new Set(volledig ? (diagram.nodes || []).map((n) => n.elementId).filter((id) => model.elements?.[id]?.elementType === "pool") : []);
  /**
   * Waar een element thuishoort: "" = het proces zonder pool, `pool:<id>` = het proces van die
   * pool, `sub:<id>` = de inhoud van dat subproces. Zonder `volledig` is er één proces ("").
   */
  const scopeVan = (el) => {
    if (!volledig) return "";
    const gezien = new Set();
    for (let p = ouder.get(el.elementType === "boundary-event" ? el.data?.randVan : el.id); p && !gezien.has(p); p = ouder.get(p)) {
      gezien.add(p);
      if (poolsOpDiagram.has(p)) return `pool:${p}`;
    }
    return "";
  };

  // ── Knopen en verbindingen op dit diagram ──
  // `vlak`: null = dit diagram; anders het subproces waarvan dit de inhoud is (eigen BPMNDiagram).
  const opDiagram = new Map();
  /** Data-objecten en data stores op dit diagram (eigen BPMN-vorm, zie de kop). */
  const dataOpDiagram = new Map();
  /** Volledig: pools en lanes, notities, en de subprocessen waarvan de inhoud nog verzameld moet worden. */
  const banen = new Map();
  const notities = new Map();
  const wachtrij = [];
  const verzamel = (dg, vlak, subScope) => {
    const plek = new Map();
    for (const n of dg.nodes || []) if (!plek.has(n.elementId)) plek.set(n.elementId, n.position);
    for (const n of dg.nodes || []) {
      const el = model.elements?.[n.elementId];
      if (!el || buiten.has(el.id)) continue;
      if (vlak && (opDiagram.has(el.id) || dataOpDiagram.has(el.id) || notities.has(el.id))) continue; // al op een hoger vlak
      const scope = subScope ?? scopeVan(el);
      if (DATA_TYPEN.has(el.elementType)) {
        // Met een engine-regelset alleen als die erom vraagt (`data: true`): Operaton maakt van een
        // dataObject met een type procesvariabelen; dat is een keuze voor de uitrol, niet stilzwijgend.
        if (engine && !engine.data) {
          info(`${el.elementType} "${el.naam || el.id}" is notatie voor deze engine (de regelset schrijft geen data)`, el.id);
          continue;
        }
        const maat = n.size || STANDAARD_MAAT[el.elementType];
        dataOpDiagram.set(el.id, { el, vorm: { x: n.position.x, y: n.position.y, width: maat.width, height: maat.height }, scope, vlak });
        continue;
      }
      if (volledig && (el.elementType === "pool" || el.elementType === "lane")) {
        if (vlak) meld(`${el.elementType} "${el.naam || el.id}" staat in een subproces; daar kent BPMN geen pools of lanes`, el.id);
        else {
          const maat = n.size || STANDAARD_MAAT[el.elementType];
          banen.set(el.id, { el, vorm: { x: n.position.x, y: n.position.y, width: maat.width, height: maat.height } });
        }
        continue;
      }
      if (volledig && el.elementType === "notitie") {
        const maat = n.size || STANDAARD_MAAT.notitie;
        notities.set(el.id, { el, vorm: { x: n.position.x, y: n.position.y, width: maat.width, height: maat.height }, scope, vlak });
        continue;
      }
      // Een boundary event gaat ook mee in de uitvoer voor een engine (20-12): een timer op de rand
      // van een taak is de gewone vorm van een termijn.
      const rand = el.elementType === "boundary-event";
      const tag = rand ? "boundaryEvent" : tagVan(el);
      if (!tag) {
        if (el.id === procesPool) info(`Pool "${el.naam || el.id}" is het proces; de pool zelf is notatie`, el.id);
        else if (el.elementType === "lane") info(`Lane "${el.naam || el.id}" is notatie; haar leden staan in het proces`, el.id);
        else meld(`${el.elementType} "${el.naam || el.id}" schrijft de BPMN-schrijver (nog) niet`, el.id);
        continue;
      }
      if (el.elementType === "subproces" && el.data?.gedragDiagramId) {
        if (volledig) wachtrij.push(el);
        else meld(`De inhoud van subproces "${el.naam}" blijft weg (alleen samengevouwen)`, el.id);
      }
      const maat = n.size || STANDAARD_MAAT[rand ? "event" : maatSoort(el.elementType)];
      // Een boundary event staat in het model relatief aan zijn gastheer; BPMNDI wil de plek op het vlak.
      const gastheer = rand ? plek.get(el.data?.randVan) : null;
      // Zonder eigen maat is het BPMNDI-vak groter dan de getekende figuur: leg de middens gelijk.
      const eigen = n.size ? null : eigenMaatVanType(el.elementType);
      const x = n.position.x + (gastheer?.x || 0) - (eigen ? Math.round((maat.width - eigen.w) / 2) : 0);
      const y = n.position.y + (gastheer?.y || 0) - (eigen ? Math.round((maat.height - eigen.h) / 2) : 0);
      opDiagram.set(el.id, { el, tag, vorm: { x, y, width: maat.width, height: maat.height }, scope, vlak });
    }
  };
  verzamel(diagram, null, null);
  // Volledig: de inhoud van een subproces staat op zijn eigen diagram en komt in het subproces.
  const metInhoud = new Set();
  for (let i = 0; i < wachtrij.length; i += 1) {
    const sub = wachtrij[i];
    const dg = model.diagrams?.[sub.data.gedragDiagramId];
    if (!dg) meld(`De inhoud van subproces "${sub.naam || sub.id}" staat niet in dit model; alleen samengevouwen geschreven`, sub.id);
    else if (dg.id === diagram.id || metInhoud.has(sub.id)) continue;
    else {
      metInhoud.add(sub.id);
      verzamel(dg, sub.id, `sub:${sub.id}`);
    }
  }
  // Een boundary event zonder gastheer op het diagram kan nergens aan hangen.
  for (const [id, k] of [...opDiagram]) {
    if (k.tag !== "boundaryEvent" || opDiagram.has(k.el.data?.randVan)) continue;
    meld(`Boundary event "${k.el.naam || id}" heeft geen gastheer op dit diagram; overgeslagen`, id);
    opDiagram.delete(id);
  }

  const flows = Object.values(model.elements || {}).filter((e) => e.source && opDiagram.has(e.source) && opDiagram.has(e.target));
  // Message flows zijn notatie: de engine correleert een bericht op naam en businessKey.
  const opDitDiagram = new Set((diagram.nodes || []).map((n) => n.elementId));
  if (!volledig) {
    for (const e of Object.values(model.elements || {})) {
      if (e.elementType === "message-flow" && (opDitDiagram.has(e.source) || opDitDiagram.has(e.target))) info(`Message flow "${e.naam || e.id}" is notatie; de engine correleert berichten op naam`, e.id);
    }
  }
  for (const e of flows) if (e.elementType !== "sequence-flow" && e.elementType !== "message-flow") meld(`${e.elementType} "${e.naam || e.id}" schrijft de BPMN-schrijver (nog) niet`, e.id);
  const seq = flows.filter((e) => {
    if (e.elementType !== "sequence-flow") return false;
    if (opDiagram.get(e.source).scope === opDiagram.get(e.target).scope) return true;
    meld(`Sequence flow "${e.naam || e.id}" kruist de grens van een pool of subproces; overgeslagen`, e.id);
    return false;
  });
  // Volledig: message flows (tussen knopen en pools op dit diagram) en notitie-lijnen.
  const isPool = (id) => banen.get(id)?.el.elementType === "pool";
  const eindpunt = (id) => (opDiagram.has(id) && !opDiagram.get(id).vlak) || isPool(id);
  const berichtstromen = !volledig ? [] : Object.values(model.elements || {}).filter((e) => e.elementType === "message-flow" && eindpunt(e.source) && eindpunt(e.target));
  if (berichtstromen.length && !poolsOpDiagram.size) {
    for (const e of berichtstromen) meld(`Message flow "${e.naam || e.id}" vraagt pools op het diagram; overgeslagen`, e.id);
    berichtstromen.length = 0;
  }
  /** De vorm van alles waar een lijn aan kan hangen, met het vlak waarop het staat. */
  const vormVan = (id) => opDiagram.get(id) || dataOpDiagram.get(id) || notities.get(id) || (banen.has(id) ? { ...banen.get(id), vlak: null } : null);
  const notitielijnen = !volledig
    ? []
    : Object.values(model.elements || {}).filter((e) => e.elementType === "notitielijn" && (notities.has(e.source) || notities.has(e.target)) && vormVan(e.source) && vormVan(e.target) && vormVan(e.source).vlak === vormVan(e.target).vlak);

  // ── Id's: bpmnId, anders uit de naam, uniek ──
  // Volledig: de id uit de XML blijft zoals hij was (ook met hoofdletters); `bronId` is de id van
  // een element waar de engine-uitvoer geen bpmnId voor kent (gateway, subproces, data).
  const ids = new Map();
  const gebruikt = new Set([proces.id]);
  const NCNAME = /^[A-Za-z_][\w.-]*$/;
  const geefId = (el, reserve) => {
    const eigen = volledig ? [el.data?.bpmnId, el.data?.bronId].find((x) => typeof x === "string" && NCNAME.test(x)) : null;
    let basis = eigen || bpmnIdUit(el.data?.bpmnId) || bpmnIdUit(el.naam) || bpmnIdUit(reserve) || bpmnIdUit(el.id);
    let id = basis;
    for (let i = 2; gebruikt.has(id); i += 1) id = `${basis}-${i}`;
    if (el.data?.bpmnId && id !== el.data.bpmnId) meld(`bpmnId "${el.data.bpmnId}" is dubbel of ongeldig; geschreven als "${id}"`, el.id);
    gebruikt.add(id);
    ids.set(el.id, id);
  };
  for (const { el } of opDiagram.values()) geefId(el);
  for (const { el } of dataOpDiagram.values()) geefId(el);
  seq.forEach((e, i) => geefId({ ...e, naam: "" }, `flow-${i + 1}`));
  for (const { el } of banen.values()) geefId(el, el.elementType);
  [...notities.values()].forEach(({ el }, i) => geefId({ ...el, naam: "" }, `notitie-${i + 1}`));
  berichtstromen.forEach((e, i) => geefId({ ...e, naam: "" }, `bericht-${i + 1}`));
  notitielijnen.forEach((e, i) => geefId({ ...e, naam: "" }, `notitielijn-${i + 1}`));
  /** Een vrije id voor iets dat geen element is (proces van een pool, collaboration, laneSet). */
  const vrijId = (basis) => {
    let id = basis;
    for (let i = 2; gebruikt.has(id); i += 1) id = `${basis}-${i}`;
    gebruikt.add(id);
    return id;
  };

  // ── Data: typen, lijnen per activiteit ──
  /** @type {Map<string, string>} typenaam → itemDefinition-id */
  const items = new Map();
  const itemVan = (el) => {
    const ref = el.data?.type;
    if (!ref?.elementId) return undefined;
    const naam = typeNaam(ref) || ref.elementId;
    if (!items.has(naam)) items.set(naam, `Item_${bpmnIdUit(naam) || items.size + 1}`);
    return items.get(naam);
  };
  const ACTIVITEIT_TAGS = new Set([...TAAK_AARDEN, "subProcess"]);
  /** Per activiteit de data-lijnen: in (bron = data), uit (doel = data). */
  const dataLijnen = new Map();
  /** @type {{id: string, data: string, taak: string, uit: boolean}[]} */
  const associaties = [];
  for (const e of Object.values(model.elements || {})) {
    if (e.elementType !== "data-associatie") continue;
    const vanData = dataOpDiagram.has(e.source);
    const naarData = dataOpDiagram.has(e.target);
    if (!vanData && !naarData) continue;
    const taak = vanData ? e.target : e.source;
    const data = vanData ? e.source : e.target;
    if (!ACTIVITEIT_TAGS.has(opDiagram.get(taak)?.tag)) {
      meld(`Data-lijn "${e.naam || e.id}" hoort aan een activiteit; geschreven wordt hij niet`, e.id);
      continue;
    }
    const beide = e.data?.richting === "beide";
    const basis = bpmnIdUit(e.data?.bpmnId) || `${ids.get(taak)}-${ids.get(data)}`;
    const lijnen = dataLijnen.get(taak) || dataLijnen.set(taak, { in: [], uit: [] }).get(taak);
    const nieuwId = (achter) => {
      let id = `${basis}${achter}`;
      for (let i = 2; gebruikt.has(id); i += 1) id = `${basis}${achter}-${i}`;
      gebruikt.add(id);
      return id;
    };
    if (vanData || beide) {
      const id = nieuwId(vanData ? "-in" : "-in");
      lijnen.in.push({ id, data: ids.get(data) });
      associaties.push({ id, data, taak, uit: false });
    }
    if (naarData || beide) {
      const id = nieuwId("-uit");
      lijnen.uit.push({ id, data: ids.get(data) });
      associaties.push({ id, data, taak, uit: true });
    }
  }

  const inkomend = new Map();
  const uitgaand = new Map();
  for (const e of seq) {
    (uitgaand.get(e.source) || uitgaand.set(e.source, []).get(e.source)).push(ids.get(e.id));
    (inkomend.get(e.target) || inkomend.set(e.target, []).get(e.target)).push(ids.get(e.id));
  }

  // ── Engine: extra attributen en kinderen ──
  const eng = engine || {};
  const taakRegel = (tag) => eng.taken?.[tag] || {};
  const nsGebruikt = new Set();
  const metNs = (obj) => {
    for (const k of Object.keys(obj || {})) if (k.includes(":")) nsGebruikt.add(k.split(":")[0]);
    return obj || {};
  };

  // ── Berichten: één bpmn:message per naam ──
  const berichten = new Map();
  for (const { el } of opDiagram.values()) {
    const naam = el.data?.soort === "bericht" ? el.data?.bericht : "";
    if (naam && !berichten.has(naam)) berichten.set(naam, `Message_${bpmnIdUit(naam) || berichten.size + 1}`);
  }

  // ── Per proces (of subproces) de regels, in de volgorde van het BPMN-schema ──
  /** scope → { io, banen (laneSet), knopen, data, flows, artefacten } */
  const scopes = new Map();
  const sc = (sleutel) =>
    scopes.get(sleutel) ||
    scopes
      .set(sleutel, { io: { in: /** @type {string[]} */ ([]), uit: /** @type {string[]} */ ([]), inIds: /** @type {string[]} */ ([]), uitIds: /** @type {string[]} */ ([]) }, banen: [], knopen: [], data: [], flows: [], artefacten: [] })
      .get(sleutel);
  sc("");

  /** Een timer met een waarde gebruikt xsi:type, net als een conditie. */
  let timerMetWaarde = false;
  const naamVan = (el) => (el.naam ? el.naam : undefined);
  for (const { el, tag, scope } of opDiagram.values()) {
    const id = ids.get(el.id);
    const meervoudig = el.data?.meervoudig;
    const werpt = el.data?.soort === "bericht" && (tag === "intermediateThrowEvent" || tag === "endEvent");
    const bericht = el.data?.soort === "bericht" ? el.data?.bericht || "" : "";
    const variabel = berichtVariabele(bericht);
    // Werpen start een proces; wacht er een lopend proces op dit bericht, dan wekken (0.8.0).
    const wek = werpt && !variabel && wekbareBerichten.has(bericht) && eng.berichten?.wekken;
    const regel = werpt ? (wek ? eng.berichten.wekken : eng.berichten?.werpen) || {} : taakRegel(tag);
    const a = { id, name: naamVan(el) };
    if (tag === "callActivity") a.calledElement = el.data.aangeroepenProces;
    if (tag === "boundaryEvent") {
      a.attachedToRef = ids.get(el.data.randVan);
      if (el.data?.onderbrekend === false || el.data?.onderbrekend === "false") a.cancelActivity = "false";
    }
    Object.assign(a, metNs({ ...regel.attributen }));
    // Engine-attributen met een waarde uit het model (bv. decisionRef uit data.beslissing).
    for (const u of regel.uitData || []) {
      if (!el.data?.[u.als]) continue;
      for (const [k, v] of Object.entries(metNs(u.attributen))) {
        const w = Object.entries(el.data).reduce(
          (t, [veld, waarde]) => t.split(`{${veld}}`).join(String(waarde ?? "")).split(`{${veld}|kebab}`).join(kebab(waarde)),
          String(v),
        );
        if (/\{\w+(\|\w+)?\}/.test(w.replace(/\$\{[^}]*\}/g, ""))) meld(`"${el.naam || el.id}": ${k} mist een modelwaarde (${w})`, el.id);
        a[k] = w;
      }
    }
    // asyncAfter: op de taak, of bij multi-instance per instantie op de lus.
    if (regel.asyncAfter && eng.asyncAfter && !meervoudig) Object.assign(a, metNs({ [eng.asyncAfter]: "true" }));
    const std = seq.find((e) => e.source === el.id && e.data?.standaard);
    if (std) a.default = ids.get(std.id);
    const kinderen = [];
    for (const f of inkomend.get(el.id) || []) kinderen.push(`<bpmn:incoming>${f}</bpmn:incoming>`);
    for (const f of uitgaand.get(el.id) || []) kinderen.push(`<bpmn:outgoing>${f}</bpmn:outgoing>`);
    // Data-lijnen (tActivity: property, dataInputAssociation, dataOutputAssociation vóór de lus).
    const dl = dataLijnen.get(el.id);
    if (dl) {
      const plaats = `Property_${id}`;
      if (dl.in.length) kinderen.push(`<bpmn:property id="${plaats}" name="__targetRef_placeholder" />`);
      for (const x of dl.in) kinderen.push(`<bpmn:dataInputAssociation id="${x.id}"><bpmn:sourceRef>${x.data}</bpmn:sourceRef><bpmn:targetRef>${plaats}</bpmn:targetRef></bpmn:dataInputAssociation>`);
      for (const x of dl.uit) kinderen.push(`<bpmn:dataOutputAssociation id="${x.id}"><bpmn:targetRef>${x.data}</bpmn:targetRef></bpmn:dataOutputAssociation>`);
    }
    const definitie = SOORT_DEFINITIE[el.data?.soort];
    if (definitie && (EVENT_TAG[el.elementType] || tag === "boundaryEvent")) {
      const d = { id: `${id}-definitie`, messageRef: bericht ? berichten.get(bericht) : undefined };
      // Wat de engine bij het werpen doet; {bericht} = de naam als tekst ('naam'), of bij een
      // variabele naam (${beoordelingsbericht}) de expressie uit berichten.variabel.
      if (werpt) {
        const naamExpr = variabel
          ? variabel.naam
            ? String(eng.berichten?.variabel || "{variabele}").split("{variabele}").join(variabel.naam)
            : variabel.expressie
          : `'${bericht.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
        if (bericht) for (const [k, v] of Object.entries(metNs(regel.definitie))) d[k] = String(v).split("{bericht}").join(naamExpr);
        else meld(`Werpend bericht-event "${el.naam || el.id}" heeft geen berichtnaam`, el.id);
      }
      // Timer (20-12): de duur, het tijdstip of de herhaling als kind van de definitie. Zonder
      // waarde blijft de definitie leeg en volgt een melding; een engine weigert een lege timer.
      const timerTag = el.data?.soort === "timer" ? TIMER_TAG[el.data?.timerSoort || ""] : "";
      const timerWaarde = String(el.data?.timer ?? "").trim();
      if (el.data?.soort === "timer") {
        const fout = timerFout(el.data?.timerSoort, timerWaarde);
        if (fout) meld(`Timer "${el.naam || el.id}": ${fout}`, el.id);
      }
      if (timerTag && timerWaarde) timerMetWaarde = true;
      if (timerTag && timerWaarde) kinderen.push(`<bpmn:${definitie}${attrs(d)}><bpmn:${timerTag} xsi:type="bpmn:tFormalExpression">${esc(timerWaarde)}</bpmn:${timerTag}></bpmn:${definitie}>`);
      else kinderen.push(`<bpmn:${definitie}${attrs(d)} />`);
    }
    if (meervoudig) {
      const lus = { isSequential: meervoudig === "sequentieel" ? "true" : undefined };
      if (eng.lus) {
        if (regel.asyncAfter && eng.asyncAfter) lus[eng.asyncAfter] = "true";
        if (el.data?.lusVerzameling) lus[eng.lus.verzameling] = el.data.lusVerzameling;
        if (el.data?.lusElement) lus[eng.lus.element] = el.data.lusElement;
      } else if (el.data?.lusVerzameling) meld(`Multi-instance "${el.naam}": de verzameling vraagt een engine-regelset`, el.id);
      kinderen.push(`<bpmn:multiInstanceLoopCharacteristics${attrs(metNs(lus))} />`);
    }
    const ext = (regel.extensies || []).map((x) => {
      if (x.tag.includes(":")) nsGebruikt.add(x.tag.split(":")[0]);
      return `<${x.tag}${attrs(metNs(x.attributen))} />`;
    });
    // Call activity: variabelen erheen en terug (data.aangeroepenIn / aangeroepenUit, zie variabelenLijst).
    if (tag === "callActivity" && regel.variabelen) {
      const v = regel.variabelen;
      for (const [richting, veld, standaard] of [["in", "aangeroepenIn", v.standaardIn], ["uit", "aangeroepenUit", v.standaardUit]]) {
        const t = v[richting];
        if (!t) continue;
        const lijst = variabelenLijst(el.data?.[veld] || standaard || "");
        if (lijst !== "alle" && !lijst.length) continue;
        if (t.includes(":")) nsGebruikt.add(t.split(":")[0]);
        if (lijst === "alle") ext.push(`<${t} variables="all" />`);
        else for (const { bron, doel } of lijst) ext.push(`<${t}${attrs({ source: bron, target: doel })} />`);
      }
    }
    /** Eén camunda:inputOutput voor de invoer van een beslistabel en de vaste variabelen. */
    const io = { tag: "", regels: /** @type {string[]} */ ([]) };
    // Invoer van een beslistabel: per dossierkolom een input-parameter.
    if (regel.invoer && el.data?.beslissing) {
      const lijst = beslissingen[el.data.beslissing];
      if (!lijst) meld(`Beslistabel "${el.data.beslissing}" is niet meegegeven; de businessRuleTask krijgt geen invoer`, el.id);
      // Per kolom een sjabloon voor zijn bron (dossier: {pointer}, variabele: {variabele}).
      // Een feit uit een register (18-12) heeft een eigen, streng sjabloon; een regelset die dat niet
      // kent leest de variabele zoals elke andere.
      const sjabloon = (x) => (x.bron === "dossier" ? regel.invoer.dossier?.split("{pointer}").join(x.pointer) : ((x.bron === "register" && regel.invoer.register) || regel.invoer.variabele)?.split("{variabele}").join(x.variabele));
      const params = (lijst || []).filter((x) => sjabloon(x));
      if (params.length) {
        io.tag = regel.invoer.tag;
        for (const x of params) io.regels.push(`<${regel.invoer.parameter} name="${esc(x.naam)}">${esc(sjabloon(x))}</${regel.invoer.parameter}>`);
      }
    }
    // Vaste procesvariabelen (data.zetVariabelen "naam=waarde, …"): output-parameters (0.8.0).
    const zet = el.elementType === "taak" ? zetLijst(el.data?.zetVariabelen) : [];
    if (zet.length) {
      const z = eng.variabelenZetten;
      if (!z) meld(`"${el.naam || el.id}" zet procesvariabelen; dat vraagt een engine-regelset`, el.id);
      else {
        io.tag = io.tag || z.tag;
        for (const { naam, waarde } of zet) io.regels.push(`<${z.parameter} name="${esc(naam)}">${esc(waarde)}</${z.parameter}>`);
      }
    }
    if (io.regels.length) {
      for (const t of [io.tag, ...io.regels.map((x) => x.slice(1, x.indexOf(" ")))]) if (t.includes(":")) nsGebruikt.add(t.split(":")[0]);
      ext.push(`<${io.tag}>`, ...io.regels.map((x) => `  ${x}`), `</${io.tag}>`);
    }
    if (ext.length) kinderen.unshift(`<bpmn:extensionElements>`, ...ext.map((x) => `  ${x}`), `</bpmn:extensionElements>`);
    sc(scope).knopen.push({ elId: el.id, tag, a, kinderen });
  }
  // ── Data in het proces ──
  /** dataStore-definities (op definitions-niveau) */
  const opslag = [];
  for (const { el, scope } of dataOpDiagram.values()) {
    const id = ids.get(el.id);
    const item = itemVan(el);
    const toestand = String(el.data?.toestand || "").trim();
    const staat = toestand ? `<bpmn:dataState id="${id}-toestand" name="${esc(toestand)}" />` : "";
    const verzameling = el.data?.verzameling ? "true" : undefined;
    const met = (tag, a) => (staat ? [`    <bpmn:${tag}${attrs(a)}>`, `      ${staat}`, `    </bpmn:${tag}>`] : [`    <bpmn:${tag}${attrs(a)} />`]);
    const r = sc(scope).data;
    const io = sc(scope).io;
    if (el.elementType === "data-store") {
      opslag.push(`  <bpmn:dataStore${attrs({ id: `DataStore_${id}`, name: el.naam || undefined, itemSubjectRef: item })} />`);
      r.push(...met("dataStoreReference", { id, name: el.naam || undefined, dataStoreRef: `DataStore_${id}` }));
    } else if ((el.data?.rol === "invoer" || el.data?.rol === "uitvoer") && !scope.startsWith("sub:")) {
      // De invoer en uitvoer van het proces; binnen een subproces is het een gewoon data-object.
      const invoer = el.data.rol === "invoer";
      const regels = met(invoer ? "dataInput" : "dataOutput", { id, name: el.naam || undefined, itemSubjectRef: item, isCollection: verzameling }).map((x) => `  ${x}`);
      (invoer ? io.in : io.uit).push(...regels);
      (invoer ? io.inIds : io.uitIds).push(id);
    } else {
      r.push(`    <bpmn:dataObject${attrs({ id: `DataObject_${id}`, itemSubjectRef: item, isCollection: verzameling })} />`);
      r.push(...met("dataObjectReference", { id, name: el.naam || undefined, dataObjectRef: `DataObject_${id}` }));
    }
  }

  let xsi = timerMetWaarde;
  for (const e of seq) {
    const r = sc(opDiagram.get(e.source).scope).flows;
    const a = { id: ids.get(e.id), name: e.naam || undefined, sourceRef: ids.get(e.source), targetRef: ids.get(e.target) };
    if (e.data?.conditie) {
      xsi = true;
      // De conditie is CEL in het model; de engine krijgt JUEL (besluit Mark 12-11, celOmzetting.js).
      // Een conditie die al met ${ begint is nog JUEL en gaat ongewijzigd door.
      let conditie = e.data.conditie;
      if (!isJuel(conditie)) {
        const om = celNaarJuel(conditie);
        if (om.tekst) conditie = om.tekst;
        else diagnostics.push({ severity: "error", code: "BPMN-CONDITIE", message: `Conditie "${conditie}" op "${e.naam || ids.get(e.id)}": ${om.fout}`, sourceId: e.id, path: null });
      }
      r.push(`    <bpmn:sequenceFlow${attrs(a)}>`);
      r.push(`      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${esc(conditie)}</bpmn:conditionExpression>`);
      r.push(`    </bpmn:sequenceFlow>`);
    } else r.push(`    <bpmn:sequenceFlow${attrs(a)} />`);
  }

  // ── Volledig: lanes per proces, notities met hun lijnen, en de collaboration ──
  const heeftInhoud = (s) => !!s && !!(s.knopen.length || s.data.length || s.flows.length || s.banen.length || s.artefacten.length || s.io.inIds.length || s.io.uitIds.length);
  /** De lanes direct onder `ouderId` (een pool of een lane; null = buiten elke pool), als regels. */
  const laneRegels = (ouderId, inspring) => {
    const uit = [];
    for (const { el } of banen.values()) {
      if (el.elementType !== "lane") continue;
      const o = ouder.get(el.id);
      if ((banen.has(o) ? o : null) !== ouderId) continue;
      uit.push(`${inspring}<bpmn:lane${attrs({ id: ids.get(el.id), name: naamVan(el) })}>`);
      for (const k of opDiagram.values()) {
        const lid = k.tag === "boundaryEvent" ? k.el.data?.randVan : k.el.id;
        if (!k.vlak && ouder.get(lid) === el.id) uit.push(`${inspring}  <bpmn:flowNodeRef>${ids.get(k.el.id)}</bpmn:flowNodeRef>`);
      }
      const kinderen = laneRegels(el.id, `${inspring}    `);
      if (kinderen.length) uit.push(`${inspring}  <bpmn:childLaneSet${attrs({ id: vrijId(`LaneSet_${ids.get(el.id)}`) })}>`, ...kinderen, `${inspring}  </bpmn:childLaneSet>`);
      uit.push(`${inspring}</bpmn:lane>`);
    }
    return uit;
  };
  for (const sleutel of ["", ...[...poolsOpDiagram].map((p) => `pool:${p}`)]) {
    const lanes = laneRegels(sleutel ? sleutel.slice(5) : null, "      ");
    if (lanes.length) sc(sleutel).banen.push(`    <bpmn:laneSet${attrs({ id: vrijId(`LaneSet_${sleutel ? ids.get(sleutel.slice(5)) : proces.id}`) })}>`, ...lanes, `    </bpmn:laneSet>`);
  }
  const samenwerking = poolsOpDiagram.size ? { id: vrijId(`Collaboration_${proces.id}`), artefacten: /** @type {string[]} */ ([]) } : null;
  /** Waar een notitie of notitie-lijn komt: in haar subproces, anders in de collaboration of het proces. */
  const artefactRegels = (k) => (k.vlak ? sc(k.scope).artefacten : samenwerking ? samenwerking.artefacten : sc("").artefacten);
  for (const k of notities.values()) {
    artefactRegels(k).push(`    <bpmn:textAnnotation${attrs({ id: ids.get(k.el.id) })}>`, `      <bpmn:text>${esc(k.el.data?.tekst || k.el.naam || "")}</bpmn:text>`, `    </bpmn:textAnnotation>`);
  }
  for (const e of notitielijnen) {
    // De notitie is de bron van de lijn (zo leest de import haar terug).
    const [van, naar] = notities.has(e.source) ? [e.source, e.target] : [e.target, e.source];
    artefactRegels(notities.get(van)).push(`    <bpmn:association${attrs({ id: ids.get(e.id), sourceRef: ids.get(van), targetRef: ids.get(naar) })} />`);
  }

  // Elk proces zijn id: het gevraagde id is voor het proces zonder pool, anders voor de pool met het proces.
  const poolScopes = [...poolsOpDiagram].map((p) => `pool:${p}`).filter((s) => heeftInhoud(scopes.get(s)));
  const hoofd = !volledig || heeftInhoud(scopes.get("")) || !poolScopes.length ? "" : poolScopes.includes(`pool:${procesPool}`) ? `pool:${procesPool}` : poolScopes[0];
  const procesId = new Map([[hoofd, proces.id]]);
  for (const s of poolScopes) if (!procesId.has(s)) procesId.set(s, vrijId(bpmnIdUit(`proces-${model.elements[s.slice(5)].naam || ids.get(s.slice(5))}`) || "proces"));
  if (samenwerking && hoofd === "" && heeftInhoud(scopes.get(""))) info("Er staan elementen buiten de pools; die komen in een eigen proces zonder deelnemer");

  /** De regels van een proces of subproces; de inhoud van een subproces staat in het subproces. */
  const scopeRegels = (sleutel, eigenId) => {
    const s = scopes.get(sleutel);
    if (!s) return [];
    const uit = [];
    if (s.io.inIds.length || s.io.uitIds.length) {
      uit.push(
        `    <bpmn:ioSpecification id="${eigenId}-io">`,
        ...s.io.in,
        ...s.io.uit,
        `      <bpmn:inputSet id="${eigenId}-invoer">${s.io.inIds.map((x) => `<bpmn:dataInputRefs>${x}</bpmn:dataInputRefs>`).join("")}</bpmn:inputSet>`,
        `      <bpmn:outputSet id="${eigenId}-uitvoer">${s.io.uitIds.map((x) => `<bpmn:dataOutputRefs>${x}</bpmn:dataOutputRefs>`).join("")}</bpmn:outputSet>`,
        `    </bpmn:ioSpecification>`,
      );
    }
    uit.push(...s.banen);
    for (const k of s.knopen) {
      uit.push(`    <bpmn:${k.tag}${attrs(k.a)}>`);
      for (const x of k.kinderen) uit.push(`      ${x}`);
      for (const x of scopeRegels(`sub:${k.elId}`, ids.get(k.elId))) uit.push(`  ${x}`);
      uit.push(`    </bpmn:${k.tag}>`);
    }
    uit.push(...s.data, ...s.flows, ...s.artefacten);
    return uit;
  };

  // ── BPMNDI: per vlak (dit diagram, en de inhoud van elk subproces) de vormen en de lijnen ──
  const grenzen = (v) => `<dc:Bounds${attrs({ x: v.x, y: v.y, width: v.width, height: v.height })} />`;
  const lijn = (id, punten) => `      <bpmndi:BPMNEdge id="${id}_di" bpmnElement="${id}">${punten.map((p) => `<di:waypoint x="${p.x}" y="${p.y}" />`).join("")}</bpmndi:BPMNEdge>`;
  const metKnikken = (e, bron, doel) => {
    const knikken = (e.data?.knikken || []).map((p) => ({ x: p.x, y: p.y }));
    return [randpunt(bron, knikken[0] || midden(doel)), ...knikken, randpunt(doel, knikken[knikken.length - 1] || midden(bron))];
  };
  const diRegels = (vlak) => {
    const di = [];
    if (!vlak) for (const { el, vorm } of banen.values()) di.push(`      <bpmndi:BPMNShape id="${ids.get(el.id)}_di" bpmnElement="${ids.get(el.id)}" isHorizontal="true">${grenzen(vorm)}</bpmndi:BPMNShape>`);
    for (const k of opDiagram.values()) {
      if (k.vlak !== vlak) continue;
      const id = ids.get(k.el.id);
      // Een subproces met inhoud staat samengevouwen op dit vlak; zijn inhoud heeft een eigen diagram.
      const gevouwen = metInhoud.has(k.el.id) ? ` isExpanded="false"` : "";
      di.push(`      <bpmndi:BPMNShape id="${id}_di" bpmnElement="${id}"${gevouwen}>${grenzen(k.vorm)}</bpmndi:BPMNShape>`);
    }
    for (const k of dataOpDiagram.values()) {
      if (k.vlak !== vlak) continue;
      const id = ids.get(k.el.id);
      di.push(`      <bpmndi:BPMNShape id="${id}_di" bpmnElement="${id}">${grenzen(k.vorm)}</bpmndi:BPMNShape>`);
    }
    for (const k of notities.values()) if (k.vlak === vlak) di.push(`      <bpmndi:BPMNShape id="${ids.get(k.el.id)}_di" bpmnElement="${ids.get(k.el.id)}">${grenzen(k.vorm)}</bpmndi:BPMNShape>`);
    for (const a of associaties) {
      if (opDiagram.get(a.taak).vlak !== vlak || dataOpDiagram.get(a.data).vlak !== vlak) continue;
      const d = dataOpDiagram.get(a.data).vorm;
      const t = opDiagram.get(a.taak).vorm;
      const [van, naar] = a.uit ? [t, d] : [d, t];
      di.push(`      <bpmndi:BPMNEdge id="${a.id}_di" bpmnElement="${a.id}"><di:waypoint x="${randpunt(van, midden(naar)).x}" y="${randpunt(van, midden(naar)).y}" /><di:waypoint x="${randpunt(naar, midden(van)).x}" y="${randpunt(naar, midden(van)).y}" /></bpmndi:BPMNEdge>`);
    }
    for (const e of seq) {
      if (opDiagram.get(e.source).vlak !== vlak) continue;
      di.push(lijn(ids.get(e.id), metKnikken(e, opDiagram.get(e.source).vorm, opDiagram.get(e.target).vorm)));
    }
    if (!vlak) for (const e of berichtstromen) di.push(lijn(ids.get(e.id), metKnikken(e, vormVan(e.source).vorm, vormVan(e.target).vorm)));
    for (const e of notitielijnen) {
      const [van, naar] = notities.has(e.source) ? [e.source, e.target] : [e.target, e.source];
      if (vormVan(van).vlak === vlak) di.push(lijn(ids.get(e.id), metKnikken(e, vormVan(van).vorm, vormVan(naar).vorm)));
    }
    return di;
  };

  // ── Definities ──
  const procesAttr = { id: proces.id, name: proces.naam || diagram.naam || undefined, ...metNs(eng.proces || {}) };
  const ns = { "xmlns:bpmn": NS.bpmn, "xmlns:bpmndi": NS.bpmndi, "xmlns:dc": NS.dc, "xmlns:di": NS.di };
  if (xsi) ns["xmlns:xsi"] = NS.xsi;
  for (const p of [...nsGebruikt].sort()) {
    if (!eng.namespaces?.[p]) throw new Error(`Engine-regelset gebruikt prefix "${p}" zonder namespace.`);
    ns[`xmlns:${p}`] = eng.namespaces[p];
  }
  const processen = [];
  for (const sleutel of ["", ...poolScopes]) {
    if (sleutel === "" && sleutel !== hoofd && !heeftInhoud(scopes.get(""))) continue;
    const kop = sleutel === hoofd ? procesAttr : { id: procesId.get(sleutel), name: model.elements[sleutel.slice(5)]?.naam || undefined };
    processen.push(`  <bpmn:process${attrs(kop)}>`, ...scopeRegels(sleutel, procesId.get(sleutel)), `  </bpmn:process>`);
  }
  const collaboration = [];
  if (samenwerking) {
    collaboration.push(`  <bpmn:collaboration${attrs({ id: samenwerking.id })}>`);
    for (const p of poolsOpDiagram) collaboration.push(`    <bpmn:participant${attrs({ id: ids.get(p), name: naamVan(model.elements[p]), processRef: procesId.get(`pool:${p}`) })} />`);
    for (const e of berichtstromen) collaboration.push(`    <bpmn:messageFlow${attrs({ id: ids.get(e.id), name: e.naam || undefined, sourceRef: ids.get(e.source), targetRef: ids.get(e.target) })} />`);
    collaboration.push(...samenwerking.artefacten, `  </bpmn:collaboration>`);
  }
  const vlakId = samenwerking ? samenwerking.id : proces.id;
  const diagrammen = [
    // Volledig: het diagram draagt zijn naam, zodat een import met meer diagrammen hem terugvindt.
    `  <bpmndi:BPMNDiagram${attrs({ id: `BPMNDiagram_${proces.id}`, name: volledig ? diagram.naam : undefined })}>`,
    `    <bpmndi:BPMNPlane id="BPMNPlane_${proces.id}" bpmnElement="${vlakId}">`,
    ...diRegels(null),
    `    </bpmndi:BPMNPlane>`,
    `  </bpmndi:BPMNDiagram>`,
  ];
  for (const sub of metInhoud) {
    const id = ids.get(sub);
    if (!id) continue;
    diagrammen.push(`  <bpmndi:BPMNDiagram${attrs({ id: `BPMNDiagram_${id}`, name: model.elements[sub]?.naam || undefined })}>`, `    <bpmndi:BPMNPlane id="BPMNPlane_${id}" bpmnElement="${id}">`, ...diRegels(sub), `    </bpmndi:BPMNPlane>`, `  </bpmndi:BPMNDiagram>`);
  }
  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<bpmn:definitions${attrs({ ...ns, id: `Definitions_${proces.id}`, targetNamespace })}>`,
    ...[...items].map(([naam, id]) => `  <bpmn:itemDefinition${attrs({ id, structureRef: naam })} />`),
    ...[...berichten].map(([naam, id]) => `  <bpmn:message${attrs({ id, name: naam })} />`),
    ...opslag,
    ...collaboration,
    ...processen,
    ...diagrammen,
    `</bpmn:definitions>`,
    "",
  ].join("\n");
  return { xml, ids, diagnostics };
}
