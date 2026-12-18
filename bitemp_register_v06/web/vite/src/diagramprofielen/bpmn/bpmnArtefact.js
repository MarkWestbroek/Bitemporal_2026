// @ts-check
/**
 * bpmnArtefact — aansluiting "BPMN-model (Omnium-project) + e-dienst →
 * bpmn-artefact (uitvoerbare BPMN 2.0 XML)" voor de inrichting van e-diensten
 * (docs/TRANSFORMATIES.md §11.11).
 *
 * Route:
 *
 *   BPMN-model (profiel bpmn-motor) ─ diagram ─▶ bpmnXmlSchrijver + engine-regelset ─▶ XML ─▶ artefact
 *   e-dienst (identifier = process-id, engine)
 *
 * Bron is een BPMN-model in Omnium, niet het canonieke model: het proces is
 * zijn eigen M1-model (profiel bpmn-motor). De e-dienst kiest per artefact het
 * diagram (`bron.diagram`, de naam) en de engine (`engine`, nu alleen "gzac").
 * De process-id is de identifier van het artefact: daarop vervangt de uitrol
 * het vorige artefact, en de process-links van GZAC binden op de activityId's
 * (`bpmnId` in het model).
 *
 * Een vervolgproces start bij voorkeur op een bericht (losse processen, Mark
 * 30-10): toets BPMN-BERICHT kijkt of elk geworpen bericht een message start
 * event van een ander bpmn-artefact van de e-dienst raakt; `gestart` geeft die
 * processen terug. Wacht een lopend proces van de e-dienst op het bericht (vangend
 * tussen-event met die naam), dan wekt het werpende event dat proces (`gewekt`;
 * regelset `berichten.wekken`, 0.8.0). Een berichtnaam die een variabele is
 * (`${beoordelingsbericht}`) kan de toets niet nagaan: een melding. Een call activity (`aangeroepen`) mag nog, met toets
 * BPMN-AANGEROEPEN.
 *
 * Zelfde artefactvorm als de andere inrichtingsartefacten, met één verschil
 * (afspraak FUNDAMENT 28-10): de payload is de XML-tekst en payloadHash =
 * sha256 over de UTF-8-tekst, niet JCS (het is geen JSON). bronmodelHash is
 * wel sha256 over JCS(model).
 *
 * Puur op de hashfunctie na, die wordt meegegeven.
 */
import { zetMeldingen } from "./zetVariabelen.js";
import { ACTIE_REGISTER, herkomstFouten } from "./herkomstInProces.js";
import { jcsHash } from "../../transformatie/jcs.js";
import { afhankelijkhedenVan } from "../../transformatie/afhankelijkheden.js";
import { doelVersieRange } from "../../transformatie/doelVersie.js";
import { bewaartermijnVan } from "../../transformatie/bewaartermijn.js";
import { schrijfBpmn, berichtVariabele, deelnemersBuitenProces } from "../../transformatie/bpmnXmlSchrijver.js";
import { BPMN_NAAR_GZAC } from "./bpmnGzacRegels.js";
import { conditieFouten, zoekBeslissing } from "./beslissingInProces.js";

export const SCHRIJVER_ID = "bpmn-xml-schrijver@0.1.0";

export const ENGINES = { gzac: BPMN_NAAR_GZAC };

/**
 * @param {Object} invoer
 * @param {any} invoer.modelBestand          - het BPMN-model ({model_naam, model: {elements, diagrams}}) of het model zelf
 * @param {any} invoer.edienst               - het e-dienst-inrichtingsmodel
 * @param {string} invoer.identifier         - de identifier van het artefact = process-id
 * @param {string|null} [invoer.peiltijdstip]
 * @param {string} [invoer.versienummer]
 * @param {(tekst: string) => string | Promise<string>} invoer.sha256Hex
 * @param {any} [invoer.regelset]            - engine-regelset (anders volgens `engine` in de e-dienst)
 * @param {Record<string, any[]>} [invoer.beslissingen] - per decision-id de invoer van de beslistabel (uit maakDmnArtefact)
 * @param {import("./beslissingInProces.js").Beslistabel[]} [invoer.beslistabellen] - de beslissing achter elk
 *   dmn-artefact (beslistabellenVan): om `data.beslissing` ook op element-id of naam te vinden, en om
 *   condities op de uitkomst te controleren
 */
export async function maakBpmnArtefact({ modelBestand, edienst, identifier, peiltijdstip = null, versienummer, sha256Hex, regelset, beslissingen = {}, beslistabellen = [] }) {
  const model = modelBestand?.model || modelBestand;
  const keuzes = (edienst?.artefacten || []).find((a) => a.identifier === identifier && a.soort === "bpmn");
  if (!keuzes) throw new Error(`Geen bpmn-artefact "${identifier}" in het e-dienstmodel.`);
  const engine = regelset || ENGINES[keuzes.engine];
  if (!engine) throw new Error(`Onbekende engine "${keuzes.engine}" (bekend: ${Object.keys(ENGINES).join(", ")}).`);

  const diagnostics = [];
  const naam = keuzes.bron?.diagram;
  const diagram = Object.values(model?.diagrams || {}).find((d) => d.naam === naam || d.id === naam);
  if (!diagram) throw new Error(`Diagram "${naam}" niet gevonden in het BPMN-model.`);

  // Berichten: elk geworpen bericht start een proces van deze e-dienst (message
  // start event met dezelfde naam, in een diagram dat een bpmn-artefact is), of wekt
  // een proces dat er in een vangend tussen-event op wacht.
  const diagramNaarProces = new Map();
  for (const a of (edienst?.artefacten || []).filter((x) => x.soort === "bpmn")) {
    const d = Object.values(model.diagrams || {}).find((x) => x.naam === a.bron?.diagram || x.id === a.bron?.diagram);
    if (d) diagramNaarProces.set(d.id, a.identifier);
  }
  const startBericht = new Map();
  /** Berichtnaam → proces dat er in een vangend tussen-event op wacht (0.8.0). */
  const wachtBericht = new Map();
  for (const d of Object.values(model.diagrams || {})) {
    if (!diagramNaarProces.has(d.id)) continue;
    const { buiten } = deelnemersBuitenProces(model, d); // een pool als deelnemer is notatie
    for (const n of d.nodes || []) {
      if (buiten.has(n.elementId)) continue;
      const e = model.elements[n.elementId];
      if (e?.data?.soort !== "bericht" || !e.data?.bericht) continue;
      if (e.elementType === "start-event") startBericht.set(e.data.bericht, diagramNaarProces.get(d.id));
      if (e.elementType === "tussen-event" && e.data?.richting !== "werpt") wachtBericht.set(e.data.bericht, diagramNaarProces.get(d.id));
    }
  }

  // Beslistabellen: de engine wil de decision-id. Staat er op de taak een element-id of de naam van de
  // beslissing, dan wordt het die van het dmn-artefact dat haar als bron heeft (17-12). Alleen voor de
  // schrijver; het model (en zijn hash) blijft zoals het is.
  const dmns = new Set((edienst?.artefacten || []).filter((a) => a.soort === "dmn").map((a) => a.identifier));
  const tabellen = beslistabellen.filter((b) => dmns.has(b.identifier));
  /** `data.beslissing` → decision-id(s) van de e-dienst; leeg = geen. */
  const decisionIds = (ref) => (dmns.has(ref) ? [ref] : zoekBeslissing(ref, tabellen).map((b) => b.identifier));
  const vertaald = {};
  for (const e of Object.values(model.elements || {})) {
    const ref = e.elementType === "taak" ? e.data?.beslissing : null;
    const past = ref ? decisionIds(ref) : [];
    if (past.length === 1 && past[0] !== ref) vertaald[e.id] = { ...e, data: { ...e.data, beslissing: past[0] } };
  }
  // Bewaartermijn van de geschiedenis (18-12): uit het e-dienstmodel, op het proces. Zonder waarde
  // staat er niets en blijft de XML zoals ze was; dat geeft een melding, geen standaard.
  const bewaar = bewaartermijnVan(edienst, keuzes);
  if (bewaar.melding) diagnostics.push({ severity: bewaar.melding.severity, code: "BPMN-BEWAARTERMIJN", message: bewaar.melding.message, sourceId: null, path: null });
  if (bewaar.termijn && !engine.bewaartermijn) diagnostics.push({ severity: "warning", code: "BPMN-BEWAARTERMIJN", message: `De regelset ${engine.id} zegt niet in welk attribuut de bewaartermijn hoort; er is geen termijn geschreven`, sourceId: null, path: null });
  const metTermijn = bewaar.termijn && engine.bewaartermijn ? { ...engine, proces: { ...engine.proces, [engine.bewaartermijn]: bewaar.termijn } } : engine;
  const { xml, ids, diagnostics: schrijf } = schrijfBpmn({
    model: Object.keys(vertaald).length ? { ...model, elements: { ...model.elements, ...vertaald } } : model,
    diagramId: diagram.id,
    proces: { id: keuzes.identifier, naam: keuzes.naam || diagram.naam },
    targetNamespace: keuzes.targetNamespace,
    engine: metTermijn,
    beslissingen,
    wekbareBerichten: new Set(wachtBericht.keys()),
  });
  diagnostics.push(...schrijf);

  // Toetsen: wat een engine nodig heeft. `activityIds` in de e-dienst is een losse controle
  // voor process-links die niet uit het model komen; de proceskoppeling (procesLinkArtefact)
  // leest de taken zelf uit het model en heeft de lijst niet nodig.
  const elementen = Object.values(model.elements);
  for (const id of keuzes.activityIds || []) {
    if (![...ids.values()].includes(id)) diagnostics.push({ severity: "error", code: "BPMN-ACTIVITYID", message: `activityId "${id}" (process-link) staat niet in het proces`, sourceId: id, path: null });
  }
  for (const el of elementen) {
    if (!ids.has(el.id) || el.source) continue;
    if (el.elementType === "taak" && !el.data?.bpmnId) {
      diagnostics.push({ severity: "warning", code: "BPMN-GEEN-ID", message: `Taak "${el.naam}" heeft geen bpmnId; de activityId "${ids.get(el.id)}" komt uit de naam en verandert als die verandert`, sourceId: el.id, path: null });
    }
  }
  const aangeroepen = elementen.filter((e) => ids.has(e.id) && e.data?.aangeroepenProces).map((e) => e.data.aangeroepenProces);
  const processen = new Set((edienst?.artefacten || []).filter((a) => a.soort === "bpmn").map((a) => a.identifier));
  for (const sleutel of aangeroepen) {
    if (/[$#]\{/.test(sleutel)) {
      if (engine.taken?.callActivity?.vasteSleutel) diagnostics.push({ severity: "error", code: "BPMN-AANGEROEPEN", message: `Call activity met expressie "${sleutel}": ${engine.id} vraagt een vaste proces-id`, sourceId: sleutel, path: null });
    } else if (!processen.has(sleutel)) {
      diagnostics.push({ severity: "warning", code: "BPMN-AANGEROEPEN", message: `Aangeroepen proces "${sleutel}" is geen bpmn-artefact van deze e-dienst`, sourceId: sleutel, path: null });
    }
  }

  // Beslistabellen: een vaste decision-id die een dmn-artefact van de e-dienst is.
  for (const e of elementen.filter((x) => ids.has(x.id) && x.elementType === "taak" && x.data?.beslissing)) {
    const opgave = e.data.beslissing;
    const past = decisionIds(opgave);
    const ref = past.length === 1 ? past[0] : opgave;
    if (ref !== opgave) diagnostics.push({ severity: "info", code: "BPMN-BESLISSING", message: `Taak "${e.naam}": "${opgave}" is de beslissing achter het dmn-artefact "${ref}"; dat is de decision-id`, sourceId: e.id, path: null });
    if (/[$#]\{/.test(ref)) {
      if (engine.taken?.businessRuleTask?.vasteSleutel) diagnostics.push({ severity: "error", code: "BPMN-BESLISSING", message: `Beslistabel met expressie "${ref}": ${engine.id} vraagt een vaste decision-id`, sourceId: e.id, path: null });
    } else if (past.length > 1) {
      diagnostics.push({ severity: "error", code: "BPMN-BESLISSING", message: `Beslistabel "${ref}" past op meer dmn-artefacten (${past.join(", ")}); vul de identifier in`, sourceId: e.id, path: null });
    } else if (!dmns.has(ref)) {
      diagnostics.push({ severity: "error", code: "BPMN-BESLISSING", message: `Beslistabel "${ref}" is geen dmn-artefact van deze e-dienst${dmns.size ? ` (wel: ${[...dmns].join(", ")})` : ""}; voeg een dmn-artefact toe met deze beslissing als bron, of vul de identifier van een bestaand in`, sourceId: e.id, path: null });
    } else if (!beslissingen[ref]) {
      diagnostics.push({ severity: "error", code: "BPMN-BESLISSING", message: `Beslistabel "${ref}" is niet meegegeven; zonder haar kolommen krijgt de taak geen invoer`, sourceId: e.id, path: null });
    }
    if (!e.data?.resultaat) diagnostics.push({ severity: "warning", code: "BPMN-BESLISSING", message: `Taak "${e.naam}" zet de uitkomst van "${ref}" in geen variabele`, sourceId: e.id, path: null });
  }

  // Vaste procesvariabelen (18-12): een vorm die de schrijver niet leest valt stil weg; true, false
  // of een getal zonder ${…} is tekst.
  for (const e of elementen) {
    if (!ids.has(e.id) || e.elementType !== "taak" || !e.data?.zetVariabelen) continue;
    const m = zetMeldingen(e.data.zetVariabelen);
    if (m.onleesbaar) diagnostics.push({ severity: "error", code: "BPMN-ZET", message: `Taak "${e.naam}": de procesvariabelen zijn niet te lezen en vallen weg; de vorm is naam=waarde, met komma's ertussen${m.voorstel ? `. Schrijf: ${m.voorstel}` : ` (niet te lezen: ${m.onleesbaar.slice(0, 120)})`}`, sourceId: e.id, path: null });
    else if (m.kaal.length) diagnostics.push({ severity: "warning", code: "BPMN-ZET", message: `Taak "${e.naam}": ${m.kaal.map((x) => `${x.naam}=${x.waarde}`).join(", ")} zet tekst, geen ja/nee of getal. Schrijf: ${m.goed}`, sourceId: e.id, path: null });
  }

  // Herkomst van wat een beslistabel leest (18-12, herkomstInProces.js): een feit uit een register
  // wordt vóór de beslissing opgehaald, een dossierwaarde wordt niet verdrongen door een
  // procesvariabele, en een oordeel heeft een werkstap.
  const proces = elementen.filter((e) => ids.has(e.id));
  for (const e of proces) {
    if (e.elementType === "taak" && e.data?.actie === ACTIE_REGISTER && !String(e.data?.register || "").trim()) diagnostics.push({ severity: "error", code: "BPMN-REGISTER", message: `Taak "${e.naam}" haalt registergegevens op, maar noemt geen register`, sourceId: e.id, path: null });
  }
  const gelezenDoor = (taak) => {
    const past = decisionIds(taak.data.beslissing);
    return (beslissingen[past.length === 1 ? past[0] : taak.data.beslissing] || []).filter((x) => x.bron === "dossier" || x.bron === "register").map((x) => ({ naam: x.naam, label: x.label, herkomst: x.herkomst, register: x.register, uuid: x.uuid, veldNaam: x.veldNaam }));
  };
  for (const f of herkomstFouten(proces, gelezenDoor)) {
    const code = f.soort === "verdrongen" ? "BPMN-VERDRONGEN" : f.soort === "oordeel" ? "BPMN-OORDEEL" : "BPMN-REGISTER";
    diagnostics.push({ severity: f.soort === "register-later" ? "error" : "warning", code, message: f.melding, sourceId: f.id, path: null });
  }

  // Condities op de uitkomst van een beslistabel: die is een rij met kolommen, geen losse waarde (17-12).
  const kolommenVan = (ref) => {
    const past = decisionIds(ref);
    return (past.length === 1 && tabellen.find((b) => b.identifier === past[0])?.kolommen) || [];
  };
  for (const f of conditieFouten(elementen.filter((e) => ids.has(e.id)), kolommenVan)) {
    diagnostics.push({ severity: "error", code: "BPMN-CONDITIE", message: `Conditie "${f.conditie}" op "${f.naam || ids.get(f.id)}" werkt niet zoals bedoeld: ${f.melding}`, sourceId: f.id, path: null });
  }

  const werpend = elementen.filter((e) => ids.has(e.id) && e.data?.soort === "bericht" && e.data?.bericht && (e.elementType === "eind-event" || (e.elementType === "tussen-event" && e.data?.richting === "werpt")));
  const gestart = [];
  const gewekt = [];
  for (const e of werpend) {
    const naam = e.data.bericht;
    if (berichtVariabele(naam)) {
      diagnostics.push({ severity: "warning", code: "BPMN-BERICHT", message: `Berichtnaam "${naam}" is een variabele: welk proces hij start, blijkt pas bij het uitvoeren`, sourceId: e.id, path: null });
      continue;
    }
    const wacht = wachtBericht.get(naam);
    if (wacht) {
      if (startBericht.has(naam)) diagnostics.push({ severity: "warning", code: "BPMN-BERICHT", message: `Bericht "${naam}" start een proces én een lopend proces wacht erop; het werpende event wekt het wachtende`, sourceId: e.id, path: null });
      gewekt.push(wacht);
      continue;
    }
    const doel = startBericht.get(naam);
    if (!doel) diagnostics.push({ severity: "warning", code: "BPMN-BERICHT", message: `Bericht "${e.data.bericht}" start geen proces van deze e-dienst (geen message start event met die naam)`, sourceId: e.id, path: null });
    else if (doel === keuzes.identifier) diagnostics.push({ severity: "warning", code: "BPMN-BERICHT", message: `Bericht "${e.data.bericht}" start dit proces zelf`, sourceId: e.id, path: null });
    else gestart.push(doel);
  }

  const traceregels = [...ids.entries()].map(([bronGE, xmlId]) => ({ bronGE, regel: "BPMN-schrijver + engine-regelset", doelPad: `#${xmlId}`, actie: "aangemaakt" }));
  const artefact = {
    artefactIdentificatie: {
      soort: keuzes.soort,
      identifier: keuzes.identifier,
      naam: keuzes.naam || diagram.naam,
      versienummer: versienummer || keuzes.versienummer || edienst?.edienst?.versienummer || "0.1.0",
      doelVersieRange: doelVersieRange(keuzes),
    },
    artefactInhoud: { formaat: keuzes.formaat, payload: xml, payloadHash: await sha256Hex(xml) },
    artefactHerkomst: {
      regelsetId: engine.id,
      regelsetVersie: engine.versie,
      bronmodelHash: await jcsHash(model, sha256Hex),
      bronmodelVersie: modelBestand?.model_naam || null,
      schrijverId: SCHRIJVER_ID,
      peiltijdstip,
    },
    traceregels,
    edienstversie: { edienst: edienst?.edienst?.naam, versienummer: edienst?.edienst?.versienummer },
    doelcomponent: keuzes.doelcomponent,
    afhankelijkheden: afhankelijkhedenVan(edienst, keuzes),
  };
  return { artefact, diagnostics, aangeroepen, gestart, gewekt };
}
