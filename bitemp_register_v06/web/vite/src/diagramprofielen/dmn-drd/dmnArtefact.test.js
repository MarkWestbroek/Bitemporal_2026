// Beslistabel "Aanvraag ontvankelijk" (Mark 30-10, plan Beslissing en
// beschikking §6.1): DMN-model + objecttype → dmn-artefact, met per kolom waar
// de engine de waarde vindt.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { DOMParser } from "@xmldom/xmldom";

import { maakDmnArtefact, invoerVoorVeld } from "./dmnArtefact.js";
import { schrijfDmn, typeRef } from "../../transformatie/dmnXmlSchrijver.js";
import { maakObjecttypeArtefact } from "../canoniek-uml/objecttypeArtefact.js";

const CG = new URL("../canoniek-uml/fixtures/cg-test/", import.meta.url);
const lees = (naam) => JSON.parse(fs.readFileSync(new URL(naam, CG), "utf8"));
const sha256Hex = (t) => crypto.createHash("sha256").update(t, "utf8").digest("hex");

/**
 * De GPK-fixture noemt (nog) geen bewaartermijn; dat meldt de export bij elk proces en elke beslissing.
 * De tests hieronder gaan over de andere meldingen; die over de termijn staan apart.
 */
const zonderTermijn = (ds) => ds.filter((d) => !/-BEWAARTERMIJN$/.test(d.code));
const datatypen = JSON.parse(fs.readFileSync(new URL("../../../../../testdata/gegevenstypen.json", import.meta.url), "utf8")).datatypes;

const objecttype = async () =>
  (
    await maakObjecttypeArtefact({
      modelBestand: lees("inrichten-domeinen-v3.json"),
      edienst: lees("gpk-edienst.json"),
      datatypen,
      referentielijsten: { Aanvraagtype: lees("aanvraag-aanvraagtypen.json"), Verzoekpartijrol: lees("relatiebeheer-verzoekpartijrollen.json") },
      identifier: "gehandicaptenparkeerkaartaanvraag",
      sha256Hex,
    })
  ).artefact;

test("typeRef: model- en Go-typen naar FEEL-basistypen", () => {
  assert.equal(typeRef("bool"), "boolean");
  assert.equal(typeRef("int64"), "number");
  assert.equal(typeRef(""), "string");
});

test("invoerVoorVeld: veld → JSON-pointer, meervoudig GE → lijst, envelop → procesvariabele", async () => {
  const ot = await objecttype();
  assert.deepEqual(invoerVoorVeld("Gehandicaptenparkeerkaartaanvraag.GpkAanvraagKaart.soort", ot), { bron: "dossier", pointer: "/soort", lijst: false });
  assert.deepEqual(invoerVoorVeld("Aanvraag.Aanvraagbijlage.naam", ot), { bron: "dossier", pointer: "/bijlagen", lijst: true });
  assert.deepEqual(invoerVoorVeld("envelop:bsn", ot), { bron: "variabele", variabele: "bsn" });
  assert.equal(invoerVoorVeld("Bestaat.Niet.veld", ot), null);
});

test("aanvraag-ontvankelijk: DMN 1.3, FIRST, vijf regels, invoer per kolom", async () => {
  const { artefact, diagnostics, invoer } = await maakDmnArtefact({
    modelBestand: lees("gpk-beslissingen.dmn-model.json"),
    edienst: lees("gpk-edienst.json"),
    identifier: "aanvraag-ontvankelijk",
    objecttype: await objecttype(),
    sha256Hex,
  });
  // Sinds Mark het rijbewijsnummer toevoegde (31-10) staat elk veld in het objecttype.
  assert.deepEqual(zonderTermijn(diagnostics), []);

  const xml = artefact.artefactInhoud.payload;
  assert.equal(artefact.artefactInhoud.payloadHash, sha256Hex(xml));
  assert.equal(artefact.artefactInhoud.formaat, "dmn-xml");
  assert.equal(artefact.artefactHerkomst.schrijverId, "dmn-xml-schrijver@0.1.0");
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const decision = doc.getElementsByTagName("dmn:decision")[0];
  assert.equal(decision.getAttribute("id"), "aanvraag-ontvankelijk");
  assert.equal(doc.getElementsByTagName("dmn:decisionTable")[0].getAttribute("hitPolicy"), "FIRST");
  assert.equal(doc.getElementsByTagName("dmn:rule").length, 5);
  assert.deepEqual([...doc.getElementsByTagName("dmn:output")].map((o) => [o.getAttribute("name"), o.getAttribute("typeRef")]), [
    ["ontvankelijk", "boolean"],
    ["reden", "string"],
  ]);
  // Zonder bijlagen is `some …` null, en null matcht de regel "false" niet; feel-scala eist haakjes om
  // een kwantor rechts van `and` (FUNDAMENT 31-10).
  assert.match(xml, /<dmn:text>bijlagen != null and \(some b in bijlagen satisfies b.naam = &quot;pasfoto&quot;\)<\/dmn:text>/);

  assert.deepEqual(invoer.map((x) => [x.naam, x.bron, x.pointer || x.variabele]), [
    ["bsn", "variabele", "bsn"],
    ["bijlagen", "dossier", "/bijlagen"],
    ["eerdereKaart", "dossier", "/eerdereKaart"],
    ["eerderKaartnummer", "dossier", "/eerderKaartnummer"],
    ["soort", "dossier", "/soort"],
    ["rijbewijsnummer", "dossier", "/rijbewijsnummer"],
  ]);
  assert.deepEqual(artefact.afhankelijkheden.map((a) => [a.identifier, a.soort]), [["gehandicaptenparkeerkaart", "dossierdefinitie"], ["gehandicaptenparkeerkaartaanvraag", "objecttype"]]);
});

test("schrijver: lege cel = '-', ontbrekende uitkomst geeft een melding", () => {
  const tabel = {
    hitPolicy: "unique",
    inputs: [{ id: "i", naam: "x", type: "int" }],
    outputs: [{ id: "o", naam: "y", type: "string" }],
    rules: [{ id: "r", inputEntries: { i: "" }, outputEntries: {} }],
  };
  const { xml, diagnostics } = schrijfDmn({ beslissing: { id: "b", tabel } });
  assert.match(xml, /<dmn:inputEntry id="r-i"><dmn:text>-<\/dmn:text><\/dmn:inputEntry>/);
  assert.match(xml, /hitPolicy="UNIQUE"/);
  assert.deepEqual(diagnostics.map((d) => d.code), ["DMN-SCHRIJVER"]);
});

// Binding via de uuid (besluit Mark 31-10, BACKLOG §40): hernoem je het veld in het model, dan
// volgt de kolom; de export schrijft het naampad van dát moment.
test("kolom gebonden via de uuid volgt een hernoeming; export op het naampad van nu", async () => {
  const v3 = lees("inrichten-domeinen-v3.json");
  const ge = (v3.model || v3).entiteiten.flatMap((e) => e.gegevenselementen || []).find((g) => g.naam === "GpkAanvraagKaart");
  const veld = ge.velden.find((v) => v.naam === "soort");
  veld.uuid = "8f1c2d3e-0000-4000-8000-000000000001";
  veld.naam = "kaartsoort";
  const edienst = lees("gpk-edienst.json");
  const ot = edienst.artefacten.find((a) => a.identifier === "gehandicaptenparkeerkaartaanvraag");
  const s = JSON.stringify(ot).split('"Gehandicaptenparkeerkaartaanvraag.GpkAanvraagKaart.soort"').join('"Gehandicaptenparkeerkaartaanvraag.GpkAanvraagKaart.kaartsoort"');
  Object.assign(ot, JSON.parse(s));
  const objecttypeNu = (
    await maakObjecttypeArtefact({
      modelBestand: v3,
      edienst,
      datatypen,
      referentielijsten: { Aanvraagtype: lees("aanvraag-aanvraagtypen.json"), Verzoekpartijrol: lees("relatiebeheer-verzoekpartijrollen.json") },
      identifier: "gehandicaptenparkeerkaartaanvraag",
      sha256Hex,
    })
  ).artefact;

  const dmn = lees("gpk-beslissingen.dmn-model.json");
  const besl = Object.values((dmn.model || dmn).elements).find((e) => e.elementType === "decision");
  const kolom = besl.data.beslistabel.inputs.find((c) => c.naam === "soort");
  kolom.fieldRef.uuid = veld.uuid; // opgeslagen met de oude naam

  const { artefact, diagnostics, invoer } = await maakDmnArtefact({ modelBestand: dmn, edienst, identifier: "aanvraag-ontvankelijk", objecttype: objecttypeNu, v3Model: v3, sha256Hex });
  assert.deepEqual(zonderTermijn(diagnostics), []);
  assert.deepEqual(invoer.find((x) => x.naam === "soort"), { naam: "soort", bron: "dossier", pointer: "/kaartsoort", lijst: false });
  const trace = artefact.traceregels.find((t) => t.doelPad === "#aanvraag-ontvankelijk/input/soort");
  assert.equal(trace.bronGE, "Gehandicaptenparkeerkaartaanvraag.GpkAanvraagKaart.kaartsoort");
  assert.equal(trace.bronUuid, veld.uuid);

  // Veld met die uuid weg uit het model: melding, en het opgeslagen naampad blijft.
  ge.velden = ge.velden.filter((v) => v !== veld);
  const weg = await maakDmnArtefact({ modelBestand: dmn, edienst, identifier: "aanvraag-ontvankelijk", objecttype: objecttypeNu, v3Model: v3, sha256Hex });
  assert.ok(weg.diagnostics.some((d) => d.code === "DMN-UUID"));
});

// Keten (16-11): Top leest het resultaat van Onderliggend; die gaat mee in hetzelfde bestand.
const ketenModel = () => ({
  elements: {
    top: { id: "top", naam: "Top", elementType: "decision", data: { beslistabel: {
      hitPolicy: "FIRST",
      inputs: [
        { id: "in_onder", bron: { soort: "beslissing", elementId: "onder", uitvoerId: "o1" }, naam: "Onderliggend", label: "Onderliggend" },
        { id: "in_inkomen", bron: { soort: "invoer", elementId: "c" }, naam: "inkomen", fieldRef: { veldpad: "envelop:inkomen", veldnaam: "inkomen" } },
      ],
      outputs: [{ id: "t1", naam: "tarief", type: "string" }],
      rules: [{ id: "r1", inputEntries: { in_onder: "\"hoog\"", in_inkomen: "" }, outputEntries: { t1: "\"vol\"" } }],
    } } },
    onder: { id: "onder", naam: "Onderliggend", elementType: "decision", data: { beslistabel: {
      hitPolicy: "UNIQUE",
      inputs: [{ id: "in_a", bron: { soort: "invoer", elementId: "a" }, naam: "naam", fieldRef: { veldpad: "envelop:naam", veldnaam: "naam" } }],
      outputs: [{ id: "o1", naam: "categorie", type: "string" }],
      rules: [{ id: "r2", inputEntries: { in_a: "" }, outputEntries: { o1: "\"hoog\"" } }],
    } } },
    a: { id: "a", naam: "naam", elementType: "inputData", data: {} },
    c: { id: "c", naam: "inkomen", elementType: "inputData", data: {} },
    p1: { id: "p1", elementType: "infoReq", source: "a", target: "onder" },
    p3: { id: "p3", elementType: "infoReq", source: "onder", target: "top" },
    p4: { id: "p4", elementType: "infoReq", source: "c", target: "top" },
  },
});

test("keten: een vereiste beslissing gaat mee als requiredDecision; de kolom leest haar uitvoer", async () => {
  const edienst = { edienst: { naam: "proef", versienummer: "1.0.0" }, artefacten: [{ soort: "dmn", identifier: "bepaal-tarief", formaat: "dmn-xml", bron: { beslissing: "Top" } }] };
  const ot = { traceregels: [{ bronGE: "envelop:naam", doelPad: "x" }, { bronGE: "envelop:inkomen", doelPad: "x" }] };
  const { artefact, diagnostics, invoer } = await maakDmnArtefact({ modelBestand: ketenModel(), edienst, identifier: "bepaal-tarief", objecttype: ot, sha256Hex });
  assert.deepEqual(diagnostics.filter((d) => d.severity === "error"), []);
  const doc = new DOMParser().parseFromString(artefact.artefactInhoud.payload, "text/xml");
  const besl = [...doc.getElementsByTagName("dmn:decision")];
  assert.deepEqual(besl.map((b) => b.getAttribute("id")), ["bepaal-tarief", "onderliggend"]);
  const req = besl[0].getElementsByTagName("dmn:requiredDecision")[0];
  assert.equal(req.getAttribute("href"), "#onderliggend");
  assert.equal(besl[1].getElementsByTagName("dmn:requiredDecision").length, 0);
  // De invoerkolom van Top leest "categorie" (de uitvoer van Onderliggend); het label blijft.
  const input = besl[0].getElementsByTagName("dmn:input")[0];
  assert.equal(input.getAttribute("label"), "Onderliggend");
  assert.equal(input.getElementsByTagName("dmn:text")[0].textContent, "categorie");
  // De procesinvoer: de dossierwaarden van de hele keten, niet het tussenresultaat.
  assert.deepEqual(invoer.map((x) => x.naam).sort(), ["inkomen", "naam"]);
  assert.ok(artefact.traceregels.some((t) => t.bronGE === "onder" && t.doelPad === "#onderliggend"));
});

test("keten: een vereiste beslissing zonder tabel is een fout", async () => {
  const m = ketenModel();
  delete m.elements.onder.data.beslistabel;
  const edienst = { artefacten: [{ soort: "dmn", identifier: "bepaal-tarief", bron: { beslissing: "Top" } }] };
  const { diagnostics } = await maakDmnArtefact({ modelBestand: m, edienst, identifier: "bepaal-tarief", objecttype: { traceregels: [] }, sha256Hex });
  assert.ok(diagnostics.some((d) => d.code === "DMN-KETEN" && d.severity === "error"));
});

// Namen (17-12): een kolom uit het DRD heet naar het invoergegeven; de engine krijgt een geldige variabelenaam.
test("namen: een kolom met spaties krijgt een geldige variabelenaam, gelijk in tabel en invoer; het label blijft", async () => {
  const edienst = { artefacten: [{ soort: "dmn", identifier: "bepaal-tarief", formaat: "dmn-xml", bron: { beslissing: "Top" } }] };
  const ot = { traceregels: [{ bronGE: "envelop:naam", doelPad: "x" }, { bronGE: "envelop:inkomen", doelPad: "x" }] };
  const m = ketenModel();
  Object.assign(m.elements.c, { naam: "Inkomen per jaar" });
  Object.assign(m.elements.a, { naam: "inkomenPerJaar" }); // komt op dezelfde naam uit, maar is een ander gegeven
  m.elements.onder.data.beslistabel.outputs[0].naam = "Soort klant";
  const { artefact, invoer } = await maakDmnArtefact({ modelBestand: m, edienst, identifier: "bepaal-tarief", objecttype: ot, sha256Hex });
  assert.deepEqual(invoer.map((x) => [x.naam, x.variabele]).sort(), [["inkomenPerJaar", "naam"], ["inkomenPerJaar2", "inkomen"]]);
  const doc = new DOMParser().parseFromString(artefact.artefactInhoud.payload, "text/xml");
  const inputs = [...doc.getElementsByTagName("dmn:input")].map((i) => [i.getAttribute("label"), i.getElementsByTagName("dmn:text")[0].textContent]);
  assert.deepEqual(inputs, [["Onderliggend", "soortKlant"], ["Inkomen per jaar", "inkomenPerJaar2"], ["inkomenPerJaar", "inkomenPerJaar"]]);
  assert.deepEqual([...doc.getElementsByTagName("dmn:output")].map((o) => o.getAttribute("name")), ["tarief", "soortKlant"]);
});

test("namen: hetzelfde gegeven in twee beslissingen van de keten is één variabele", async () => {
  const edienst = { artefacten: [{ soort: "dmn", identifier: "bepaal-tarief", formaat: "dmn-xml", bron: { beslissing: "Top" } }] };
  const m = ketenModel();
  m.elements.top.data.beslistabel.inputs[1] = { id: "in_a2", bron: { soort: "invoer", elementId: "a" }, naam: "x", fieldRef: { veldpad: "envelop:naam", veldnaam: "naam" } };
  m.elements.p4.source = "a";
  m.elements.a.naam = "De naam";
  const { invoer } = await maakDmnArtefact({ modelBestand: m, edienst, identifier: "bepaal-tarief", objecttype: { traceregels: [{ bronGE: "envelop:naam", doelPad: "x" }] }, sha256Hex });
  assert.deepEqual(invoer.map((x) => x.naam), ["deNaam"]);
});

// Proef op een kale Operaton (18-12): typeRef="string" op een kolom zonder type maakt van een echte
// ja/nee of een echt getal tekst, en dan past de cel `false` of `60` niet meer.
test("schrijver: een kolom zonder type krijgt geen typeRef; met type wel", () => {
  const tabel = {
    hitPolicy: "FIRST",
    inputs: [{ id: "a", naam: "spoed" }, { id: "b", naam: "termijn", type: "integer" }],
    outputs: [{ id: "o", naam: "ok" }, { id: "p", naam: "reden", type: "string" }],
    rules: [{ id: "r", inputEntries: { a: "false", b: "60" }, outputEntries: { o: "true", p: '"x"' } }],
  };
  const { xml } = schrijfDmn({ beslissing: { id: "d", tabel } });
  assert.match(xml, /<dmn:inputExpression id="a-expressie">/);
  assert.match(xml, /<dmn:inputExpression id="b-expressie" typeRef="number">/);
  assert.match(xml, /<dmn:output id="o" label="ok" name="ok" \/>/);
  assert.match(xml, /<dmn:output id="p" label="reden" name="reden" typeRef="string" \/>/);
});

test("bewaartermijn: op de beslissing en op elke vereiste beslissing; zonder waarde niets, met een melding", async () => {
  const maak = (edienstExtra = {}, artefactExtra = {}) =>
    maakDmnArtefact({
      modelBestand: ketenModel(),
      edienst: { edienst: { naam: "proef", versienummer: "1.0.0", ...edienstExtra }, artefacten: [{ soort: "dmn", identifier: "bepaal-tarief", formaat: "dmn-xml", bron: { beslissing: "Top" }, ...artefactExtra }] },
      identifier: "bepaal-tarief",
      objecttype: { traceregels: [{ bronGE: "envelop:naam", doelPad: "x" }, { bronGE: "envelop:inkomen", doelPad: "x" }] },
      sha256Hex,
    });
  const termijnen = (xml) => [...new DOMParser().parseFromString(xml, "text/xml").getElementsByTagName("dmn:decision")].map((b) => b.getAttribute("camunda:historyTimeToLive"));

  // Zonder waarde: de XML is die van voorheen, en er is een waarschuwing. Geen standaard.
  const zonder = await maak();
  assert.doesNotMatch(zonder.artefact.artefactInhoud.payload, /camunda|historyTimeToLive/);
  assert.deepEqual(zonder.diagnostics.filter((d) => d.code === "DMN-BEWAARTERMIJN").map((d) => d.severity), ["warning"]);

  // Met een waarde in de e-dienst: op beide beslissingen, met de namespace van de engine voor DMN.
  const met = await maak({ bewaartermijn: "P5Y" });
  assert.deepEqual(termijnen(met.artefact.artefactInhoud.payload), ["P5Y", "P5Y"]);
  assert.match(met.artefact.artefactInhoud.payload, /xmlns:camunda="http:\/\/camunda\.org\/schema\/1\.0\/dmn"/);
  assert.deepEqual(met.diagnostics.filter((d) => d.code === "DMN-BEWAARTERMIJN"), []);
  // Op de termijn na is het bestand gelijk.
  assert.equal(met.artefact.artefactInhoud.payload.replace(/ camunda:historyTimeToLive="P5Y"/g, "").replace(/ xmlns:camunda="[^"]+"/, ""), zonder.artefact.artefactInhoud.payload);

  // Het artefact wijkt af; een onleesbare waarde is een fout en wordt niet geschreven.
  assert.deepEqual(termijnen((await maak({ bewaartermijn: "P5Y" }, { bewaartermijn: "30" })).artefact.artefactInhoud.payload), ["30", "30"]);
  const fout = await maak({ bewaartermijn: "vijf jaar" });
  assert.doesNotMatch(fout.artefact.artefactInhoud.payload, /historyTimeToLive/);
  assert.deepEqual(fout.diagnostics.filter((d) => d.code === "DMN-BEWAARTERMIJN").map((d) => d.severity), ["error"]);
});

test("schrijver: een uitkomst met een expressie gaat als FEEL naar de engine; een waarde blijft zoals ze is", () => {
  const tabel = (uit) => ({ hitPolicy: "FIRST", inputs: [{ id: "i1", naam: "inkomen", type: "number" }], outputs: [{ id: "o1", naam: "bedrag", type: "number" }], rules: [{ id: "r1", inputEntries: { i1: "" }, outputEntries: { o1: uit } }] });
  const schrijf = (uit) => {
    const { xml, diagnostics } = schrijfDmn({ beslissing: { id: "b", naam: "B", tabel: tabel(uit) } });
    return { tekst: new DOMParser().parseFromString(xml, "text/xml").getElementsByTagName("dmn:outputEntry")[0].getElementsByTagName("dmn:text")[0].textContent, diagnostics };
  };
  assert.equal(schrijf('"vol"').tekst, '"vol"');
  assert.equal(schrijf("12.5").tekst, "12.5");
  assert.equal(schrijf("inkomen * 0.1 - 5").tekst, "inkomen * 0.1 - 5");
  assert.equal(schrijf("inkomen == 0 ? 0 : 100 / inkomen").tekst, "if inkomen = 0 then 0 else 100 / inkomen");
  assert.equal(schrijf("leeftijd(geboortedatum, peildatum)").tekst, "years and months duration(date(geboortedatum), date(peildatum)).years");
  assert.equal(schrijf("dagenTussen(ontvangen, peildatum)").tekst, "(date(peildatum) - date(ontvangen)).days");
  assert.deepEqual(schrijf("inkomen * 2").diagnostics, []);
  // Niet om te zetten: een fout, de tekst blijft staan.
  const fout = schrijf("ouderdom(geboortedatum)");
  assert.equal(fout.tekst, "ouderdom(geboortedatum)");
  assert.deepEqual(fout.diagnostics.map((d) => [d.severity, d.code]), [["error", "DMN-EXPRESSIE"]]);
});
