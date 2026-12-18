// Herkomst van beslisgegevens (18-12-2026; besluit Mark "per soort", modelleerregel P13):
// opgave, oordeel of register. Het model, de export, het plan en de simulatie.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { herkomstMeldingen, invoergegevensVan } from "./herkomst.js";
import { maakDmnArtefact } from "./dmnArtefact.js";
import { herkomstFouten, voorgangers } from "../bpmn/herkomstInProces.js";
import { maakBpmnArtefact } from "../bpmn/bpmnArtefact.js";
import { maakProcesLinkArtefact } from "../bpmn/procesLinkArtefact.js";
import { controleerProces, controleerHerkomst, formulierVelden } from "../../studio/assistent/procesControle.js";
import { rekenBeslissingUit, Onleesbaar } from "../../simulatie/beslistabel.js";
import { maakSimulatie } from "../../simulatie/simulatie.js";

const sha256Hex = (t) => crypto.createHash("sha256").update(t, "utf8").digest("hex");
const veld = (elementId, veldNaam, uuid) => ({ profielId: "diagram05", elementId, veldNaam, ...(uuid ? { uuid } : {}) });

/** Bevoegd: een feit uit de BRP, een oordeel en een opgave. */
const dmn = () => ({
  elements: {
    bevoegd: { id: "bevoegd", naam: "Bevoegd", elementType: "decision", data: { beslistabel: {
      hitPolicy: "FIRST",
      inputs: [
        { id: "k1", bron: { soort: "invoer", elementId: "gem" }, naam: "Gemeente van inschrijving", label: "Gemeente van inschrijving", fieldRef: null },
        { id: "k2", bron: { soort: "invoer", elementId: "oord" }, naam: "bewonersVoldoen", label: "bewonersVoldoen", fieldRef: { veldpad: "Aanvraag.Beoordeling.bewonersVoldoen", veldnaam: "bewonersVoldoen", uuid: "u-oord" } },
        { id: "k3", bron: { soort: "invoer", elementId: "soort" }, naam: "kaartsoort", label: "kaartsoort", fieldRef: { veldpad: "Aanvraag.Keuze.kaartsoort", veldnaam: "kaartsoort", uuid: "u-soort" } },
      ],
      outputs: [{ id: "o1", naam: "bevoegd", type: "boolean" }],
      rules: [
        { id: "r1", inputEntries: { k1: '"0518"', k2: "true", k3: "" }, outputEntries: { o1: "true" } },
        { id: "r2", inputEntries: { k1: "", k2: "", k3: "" }, outputEntries: { o1: "false" } },
      ],
    } } },
    gem: { id: "gem", naam: "Gemeente van inschrijving", elementType: "inputData", data: { herkomst: "register", register: "brp", gegeven: { profielId: "oas", elementId: "persoon", veldNaam: "gemeenteVanInschrijving" }, zoeksleutel: veld("partij", "bsn", "u-bsn") } },
    oord: { id: "oord", naam: "bewonersVoldoen", elementType: "inputData", data: { herkomst: "oordeel", gegeven: veld("beoordeling", "bewonersVoldoen", "u-oord") } },
    soort: { id: "soort", naam: "kaartsoort", elementType: "inputData", data: { herkomst: "opgave", gegeven: veld("keuze", "kaartsoort", "u-soort") } },
    p1: { id: "p1", elementType: "infoReq", source: "gem", target: "bevoegd" },
    p2: { id: "p2", elementType: "infoReq", source: "oord", target: "bevoegd" },
    p3: { id: "p3", elementType: "infoReq", source: "soort", target: "bevoegd" },
  },
});
const edienst = () => ({ edienst: { naam: "proef", versienummer: "1.0.0", bewaartermijn: "P5Y" }, artefacten: [
  { soort: "dmn", identifier: "bevoegd", formaat: "dmn-xml", bron: { model: "dmn", beslissing: "Bevoegd" } },
  { soort: "bpmn", identifier: "behandelen", formaat: "bpmn-xml", engine: "gzac", bron: { model: "bpmn", diagram: "Behandelen" } },
  { soort: "proceskoppeling", identifier: "behandelen", formaat: "gzac-process-link-json" },
] });
const objecttype = { traceregels: [
  { bronGE: "Aanvraag.Beoordeling.bewonersVoldoen", doelPad: "/jsonSchema/properties/data/properties/bewonersVoldoen" },
  { bronGE: "Aanvraag.Keuze.kaartsoort", doelPad: "/jsonSchema/properties/data/properties/kaartsoort" },
] };

/** Proces: start → [ophalen] → beoordelen (gebruikerstaak) → bepalen (beslistaak) → einde. */
const proces = ({ ophalen = true, formulier = "beoordelen", zet = "" } = {}) => {
  const el = (id, elementType, data = {}, naam = id) => ({ id, naam, elementType, compartimenten: [], data });
  const flow = (id, source, target) => ({ id, naam: "", elementType: "sequence-flow", source, target, data: {} });
  const lijst = [
    el("s", "start-event"),
    ...(ophalen ? [el("haal", "taak", { taakSoort: "service", actie: "registerOphalen", register: "brp", bpmnId: "brp-ophalen" }, "BRP bevragen")] : []),
    el("oordeel", "taak", { taakSoort: "user", bpmnId: "beoordelen", ...(formulier ? { formulier } : {}), ...(zet ? { zetVariabelen: zet } : {}) }, "Bewoners beoordelen"),
    el("bepaal", "taak", { taakSoort: "businessRule", bpmnId: "bepalen", beslissing: "bevoegd", resultaat: "uitkomst" }, "Bevoegdheid bepalen"),
    el("e", "eind-event"),
    ...(ophalen ? [flow("f1", "s", "haal"), flow("f2", "haal", "oordeel")] : [flow("f1", "s", "oordeel")]),
    flow("f3", "oordeel", "bepaal"), flow("f4", "bepaal", "e"),
  ];
  const elements = Object.fromEntries(lijst.map((e) => [e.id, e]));
  return { elements, diagrams: { d: { id: "d", naam: "Behandelen", diagramType: "bpmn-motor", nodes: lijst.filter((e) => !e.source).map((e, i) => ({ elementId: e.id, position: { x: i * 150, y: 0 } })), edges: [] } } };
};
const formulieren = () => [{
  f: { id: "f", naam: "Beoordelen", elementType: "formulier", data: { code: "beoordelen" }, compartimenten: [] },
  st: { id: "st", naam: "Stap", elementType: "stap", data: {}, compartimenten: [{ velden: [{ naam: "Voldoen de bewoners?", data: { uuid: "u-oord", veld: "Aanvraag.beoordeling.bewonersVoldoen" } }] }] },
  b: { id: "b", elementType: "bevat", source: "f", target: "st" },
}];

test("herkomst: wat een invoergegeven mist; leeg alleen als erom gevraagd is", () => {
  const e = dmn().elements;
  for (const id of ["gem", "oord", "soort"]) assert.deepEqual(herkomstMeldingen(e[id], { leegMelden: true }), [], id);
  assert.deepEqual(herkomstMeldingen({ id: "x", naam: "x", data: {} }), []);
  assert.match(herkomstMeldingen({ id: "x", naam: "x", data: {} }, { leegMelden: true })[0], /geen herkomst; kies opgave .* oordeel .* register/);
  assert.match(herkomstMeldingen({ id: "x", data: { herkomst: "register", register: "brp" } })[0], /mist: gegeven .*; zoeksleutel/);
  assert.match(herkomstMeldingen({ id: "x", data: { herkomst: "oordeel" } })[0], /oordeel en heeft dus een veld in het dossier nodig/);
});

test("herkomst: de invoergegevens van een beslissing, ook die van de beslissing waar zij op steunt", () => {
  const e = dmn().elements;
  e.afl = { id: "afl", naam: "Ingezetene", elementType: "decision", data: {} };
  e.p1.target = "afl";
  e.p9 = { id: "p9", elementType: "infoReq", source: "afl", target: "bevoegd" };
  assert.deepEqual(invoergegevensVan(e, "bevoegd").map((g) => [g.id, g.variabele, g.herkomst]), [["oord", "bewonersVoldoen", "oordeel"], ["gem", "gemeenteVanInschrijving", "register"], ["soort", "kaartsoort", "opgave"]]);
});

test("export: een registerfeit leest de beslistaak streng uit een procesvariabele, niet uit het dossier", async () => {
  const d = await maakDmnArtefact({ modelBestand: dmn(), edienst: edienst(), identifier: "bevoegd", objecttype, sha256Hex });
  assert.deepEqual(d.diagnostics.filter((x) => x.severity !== "info"), []);
  assert.deepEqual(d.invoer.map((x) => [x.naam, x.bron, x.herkomst]), [["gemeenteVanInschrijving", "register", "register"], ["bewonersVoldoen", "dossier", "oordeel"], ["kaartsoort", "dossier", "opgave"]]);
  assert.match(d.artefact.artefactInhoud.payload, /<dmn:text>gemeenteVanInschrijving<\/dmn:text>/);
  assert.ok(d.artefact.traceregels.some((t) => t.bronGE === "register:brp:gemeenteVanInschrijving" && /Registergegeven/.test(t.regel)));

  const b = await maakBpmnArtefact({ modelBestand: proces(), edienst: edienst(), identifier: "behandelen", sha256Hex, beslissingen: { bevoegd: d.invoer }, beslistabellen: [] });
  const xml = b.artefact.artefactInhoud.payload;
  assert.match(xml, /<camunda:inputParameter name="gemeenteVanInschrijving">\$\{gemeenteVanInschrijving\}<\/camunda:inputParameter>/);
  assert.match(xml, /<camunda:inputParameter name="bewonersVoldoen">\$\{documentDelegateService\.findValueByJsonPointerOrDefault\(&quot;\/bewonersVoldoen&quot;/);
  assert.deepEqual(b.diagnostics.filter((x) => /REGISTER|VERDRONGEN|OORDEEL/.test(x.code)), []);
});

test("export: onvolledige herkomst, geen ophaaltaak, verdringing en een oordeel zonder werkstap worden gemeld", async () => {
  const m = dmn();
  delete m.elements.gem.data.zoeksleutel;
  const d = await maakDmnArtefact({ modelBestand: m, edienst: edienst(), identifier: "bevoegd", objecttype, sha256Hex });
  assert.match(d.diagnostics.find((x) => x.code === "DMN-HERKOMST" && x.severity === "error").message, /"Gemeente van inschrijving" komt uit een register, maar mist: zoeksleutel/);

  const goed = (await maakDmnArtefact({ modelBestand: dmn(), edienst: edienst(), identifier: "bevoegd", objecttype, sha256Hex })).invoer;
  const meld = async (p) => (await maakBpmnArtefact({ modelBestand: proces(p), edienst: edienst(), identifier: "behandelen", sha256Hex, beslissingen: { bevoegd: goed }, beslistabellen: [] })).diagnostics.filter((x) => /REGISTER|VERDRONGEN|OORDEEL/.test(x.code)).map((x) => [x.code, x.severity, x.message]);
  const [zonder] = await meld({ ophalen: false });
  assert.deepEqual(zonder.slice(0, 2), ["BPMN-REGISTER", "warning"]);
  assert.match(zonder[2], /Bevoegdheid bepalen leest "Gemeente van inschrijving" \(gemeenteVanInschrijving\) uit register brp, maar geen taak in dit proces haalt het op/);
  const [verdrongen] = await meld({ zet: "kaartsoort=bestuurder" });
  assert.deepEqual(verdrongen.slice(0, 2), ["BPMN-VERDRONGEN", "warning"]);
  assert.match(verdrongen[2], /procesvariabele kaartsoort die "Bewoners beoordelen" zet heeft daar geen effect/);
  const [oordeel] = await meld({ formulier: "" });
  assert.deepEqual(oordeel.slice(0, 2), ["BPMN-OORDEEL", "warning"]);
});

test("proceskoppeling: de regelset kent nog geen aansluiting voor het register (waarschuwing, geen fout)", async () => {
  const r = await maakProcesLinkArtefact({ modelBestand: proces(), edienst: edienst(), identifier: "behandelen", sha256Hex });
  const m = r.diagnostics.filter((x) => x.code === "PL-REGISTER");
  assert.deepEqual(m.map((x) => x.severity), ["warning"]);
  assert.ok(!r.diagnostics.some((x) => x.code === "PL-ACTIE" && x.severity === "error"));
});

test("proces: een ophaaltaak ná de beslissing is te laat; voorgangers volgt de pijlen terug", () => {
  const p = proces();
  const els = Object.values(p.elements);
  assert.deepEqual([...voorgangers(els, "bepaal")].sort(), ["haal", "oordeel", "s"]);
  p.elements.f1.target = "oordeel";
  p.elements.f2 = { ...p.elements.f2, source: "bepaal", target: "haal" };
  const lees = () => [{ naam: "gemeenteVanInschrijving", herkomst: "register", register: "brp" }];
  assert.deepEqual(herkomstFouten(Object.values(p.elements), lees).map((f) => f.soort), ["register-later"]);
});

test("plan: herkomst van een nieuw invoergegeven, en het proces dat de beslissing gebruikt", () => {
  assert.deepEqual(controleerHerkomst({ oud: {}, elementen: dmn().elements }), []);
  const kaal = { x: { id: "x", naam: "ingezetene", elementType: "inputData", data: {} } };
  assert.match(controleerHerkomst({ oud: {}, elementen: kaal })[0], /^Invoergegeven "ingezetene" heeft geen herkomst/);
  assert.deepEqual(controleerHerkomst({ oud: kaal, elementen: kaal }), []);

  const beslissingen = [dmn().elements.bevoegd];
  const controleer = (p, form = formulieren()) => controleerProces({ oud: {}, elementen: p.elements, diagrammen: Object.values(p.diagrams), beslissingen, dmn: [dmn().elements], formulieren: form }).letOp;
  assert.deepEqual(controleer(proces()), []);
  assert.match(controleer(proces({ ophalen: false }))[0], /uit register brp, maar geen taak in dit proces haalt het op/);
  // Het formulier staat in het project maar heeft het veld niet: geen werkstap.
  const leeg = formulieren();
  leeg[0].st.compartimenten = [];
  assert.match(controleer(proces(), leeg)[0], /leest het oordeel "bewonersVoldoen", maar geen werkstap/);
  // Een formulier dat alleen in de e-dienst staat is hier niet te zien: geen melding.
  assert.deepEqual(controleer(proces(), []), []);
  assert.equal(formulierVelden(formulieren(), "Beoordelen").has("u-oord"), true);
  // Een proces dat het plan niet raakt, blijft stil.
  const p = proces({ ophalen: false });
  assert.deepEqual(controleerProces({ oud: p.elements, elementen: p.elements, diagrammen: Object.values(p.diagrams), beslissingen, dmn: [dmn().elements] }).letOp, []);
});

test("simulatie: een registerfeit komt uit de procesvariabele; zonder die variabele is er geen antwoord", () => {
  const m = dmn();
  const object = { bewonersVoldoen: true, kaartsoort: "instelling", gemeenteVanInschrijving: "9999" };
  const uit = rekenBeslissingUit({ model: m, beslissing: m.elements.bevoegd }, { object, variabelen: { gemeenteVanInschrijving: "0518" } });
  assert.equal(uit.uitkomst.bevoegd, true);
  // De waarde in het dossier telt niet: geen terugval.
  assert.throws(() => rekenBeslissingUit({ model: m, beslissing: m.elements.bevoegd }, { object, variabelen: {} }), (e) => e instanceof Onleesbaar && /komt uit register brp, maar is niet opgehaald/.test(e.message));
});

test("simulatie: de ophaaltaak vraagt de registerfeiten en zet ze als procesvariabele", () => {
  const sim = maakSimulatie({ m1: { proces: { model: proces() }, beslissingen: [{ model: dmn() }] }, scenario: { vulwijze: "hand", start: { type: "Aanvraag", id: "a1", object: { bewonersVoldoen: true } } } });
  let stand = sim.loop();
  const gat = stand.einde?.gaten?.[0] || stand.gaten?.[0];
  assert.equal(gat.naam, "BRP bevragen");
  assert.deepEqual(gat.velden.map((v) => v.naam), ["gemeenteVanInschrijving"]);
});
