// De bundel geeft per artefact precies wat de CLI per artefact geeft (zelfde
// payloadHash), met het objecttype doorgegeven aan formulier en dossier.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";

import { maakInrichtingsBundel, artefactBestandsnaam } from "./inrichtingsBundel.js";
import { maakObjecttypeArtefact } from "../diagramprofielen/canoniek-uml/objecttypeArtefact.js";
import { maakFormulierArtefact } from "../diagramprofielen/canoniek-uml/formulierArtefact.js";
import { maakDossierArtefact } from "../diagramprofielen/canoniek-uml/dossierArtefact.js";

const lees = (naam) => JSON.parse(fs.readFileSync(new URL(`../diagramprofielen/canoniek-uml/fixtures/cg-test/${naam}`, import.meta.url), "utf8"));
const datatypen = JSON.parse(fs.readFileSync(new URL("../../../../testdata/gegevenstypen.json", import.meta.url), "utf8")).datatypes;
const sha256Hex = (tekst) => crypto.createHash("sha256").update(tekst, "utf8").digest("hex");

const invoer = () => ({
  modelBestand: lees("inrichten-domeinen-v3.json"),
  edienst: lees("gpk-edienst.json"),
  datatypen,
  referentielijsten: { Aanvraagtype: lees("aanvraag-aanvraagtypen.json"), Verzoekpartijrol: lees("relatiebeheer-verzoekpartijrollen.json") },
  peiltijdstip: "2026-10-27T12:00:00Z",
  sha256Hex,
  bpmnModellen: { "project:bpmnMotor05": lees("inrichten-bpmn.bpmn-model.json"), "gpk-beslissingen.dmn-model.json": lees("gpk-beslissingen.dmn-model.json") },
});

test("bestandsnaam volgt de CLI", () => {
  assert.equal(artefactBestandsnaam({ soort: "objecttype", identifier: "aanvraag" }), "aanvraag.artefact.json");
  assert.equal(artefactBestandsnaam({ soort: "dossierschema", identifier: "gpk" }), "gpk.dossierschema.artefact.json");
});

test("GPK: alle artefacten in de volgorde van de e-dienst, zonder fouten", async () => {
  const bundel = await maakInrichtingsBundel(invoer());
  const e = lees("gpk-edienst.json");
  // De e-dienst, en daarna bij elk formulier de neutrale beschrijving (werkplaats §5.8, 09-11).
  assert.deepEqual(bundel.map((b) => [b.soort, b.identifier]), [
    ...e.artefacten.map((a) => [a.soort, a.identifier]),
    ...e.artefacten.filter((a) => a.soort === "formulier").map((a) => ["formulier-neutraal", a.identifier]),
  ]);
  for (const b of bundel) {
    assert.equal(b.fout, null, `${b.soort} ${b.identifier}: ${b.fout}`);
    assert.match(b.artefact.artefactInhoud.payloadHash, /^[0-9a-f]{64}$/);
  }
  assert.equal(new Set(bundel.map((b) => b.bestandsnaam)).size, bundel.length, "bestandsnamen uniek");
});

test("doelVersieRange: elk artefact draagt het bereik van zijn doelcomponent; de e-dienst kan het overschrijven (Mark 07-11)", async () => {
  const i = invoer();
  i.edienst.artefacten.find((a) => a.soort === "zaaktype").doelVersieRange = ">=1.30 <2";
  const bundel = await maakInrichtingsBundel(i);
  const per = Object.fromEntries(bundel.map((b) => [`${b.soort}:${b.artefact.doelcomponent}`, b.artefact.artefactIdentificatie.doelVersieRange]));
  assert.equal(per["objecttype:openobject"], "^4.3");
  assert.equal(per["formulier:openforms"], "^4.0");
  assert.equal(per["zaaktype:openzaak"], ">=1.30 <2");
  for (const [sleutel, bereik] of Object.entries(per)) if (sleutel.endsWith(":gzac")) assert.equal(bereik, "^13.50", sleutel);
  assert.ok(bundel.every((b) => typeof b.artefact.artefactIdentificatie.doelVersieRange === "string"));
});

test("GPK: zelfde payloadHash als de losse aanroepen (zoals de CLI met --objecttype)", async () => {
  const i = invoer();
  const bundel = await maakInrichtingsBundel(i);
  const hash = (soort, id) => bundel.find((b) => b.soort === soort && b.identifier === id).artefact.artefactInhoud.payloadHash;

  const ot = (await maakObjecttypeArtefact({ ...i, identifier: "gehandicaptenparkeerkaartaanvraag" })).artefact;
  assert.equal(hash("objecttype", "gehandicaptenparkeerkaartaanvraag"), ot.artefactInhoud.payloadHash);

  const frm = await maakFormulierArtefact({ ...i, identifier: "gehandicaptenparkeerkaart-aanvragen", objecttype: ot });
  assert.equal(hash("formulier", "gehandicaptenparkeerkaart-aanvragen"), frm.artefact.artefactInhoud.payloadHash);
  assert.ok(!frm.diagnostics.some((d) => d.code === "FRM-GEEN-REGISTRATIE"));

  const ds = await maakDossierArtefact({ ...i, identifier: "gehandicaptenparkeerkaart", soort: "dossierschema", objecttype: ot });
  assert.equal(hash("dossierschema", "gehandicaptenparkeerkaart"), ds.artefact.artefactInhoud.payloadHash);
  const df = await maakDossierArtefact({ ...i, identifier: "aanvraag-beoordelen", soort: "dossierformulier", objecttype: ot });
  assert.equal(hash("dossierformulier", "aanvraag-beoordelen"), df.artefact.artefactInhoud.payloadHash);
});

test("kies: alleen het formulier, het objecttype wordt wel gemaakt maar niet teruggegeven", async () => {
  const bundel = await maakInrichtingsBundel({ ...invoer(), kies: (k) => k.soort === "formulier" });
  assert.deepEqual(bundel.map((b) => b.soort), ["formulier", "formulier-neutraal"]);
  assert.ok(!bundel[0].diagnostics.some((d) => d.code === "FRM-GEEN-REGISTRATIE"));
});

test("een fout bij één artefact stopt de rest niet", async () => {
  const i = invoer();
  i.edienst.artefacten.push({ soort: "onbekend", identifier: "x" });
  const bundel = await maakInrichtingsBundel(i);
  const x = bundel.find((b) => b.identifier === "x");
  assert.match(x.fout, /Onbekende artefactsoort/);
  assert.equal(bundel.filter((b) => b.fout).length, 1);
});

// Op een lege omgeving mislukte de uitrol van de tabbladen: het zaaktype bestond nog niet
// (FUNDAMENT, cg-test 05-11). Wie naar een type verwijst, hangt af van het artefact dat het maakt.
test("ART-PLAATSHOUDER: een plaatshouder zonder afhankelijkheid geeft een waarschuwing", async () => {
  const { toetsPlaatshouders } = await import("./inrichtingsBundel.js");
  const artefact = (payload, afhankelijkheden) => ({ artefactInhoud: { payload }, afhankelijkheden });
  assert.deepEqual(toetsPlaatshouders(artefact({ url: "${ZAAKTYPE_URL:GPK}" }, [{ identifier: "GPK" }])), []);
  assert.deepEqual(toetsPlaatshouders(artefact("<x a='${OBJECTTYPE_URL:aanvraag}' b='${OBJECTTYPE_VERSION:aanvraag}'/>", [])).map((d) => d.code), ["ART-PLAATSHOUDER"]);
  // Rol- en statustype: het eerste deel is het zaaktype; het tweede is geen artefact.
  assert.deepEqual(toetsPlaatshouders(artefact({ rol: "${ROLTYPE_URL:GPK:initiator}", status: "${STATUSTYPE_URL:GPK:1}" }, [{ identifier: "GPK" }])), []);
  assert.match(toetsPlaatshouders(artefact({ rol: "${ROLTYPE_URL:GPK:initiator}" }, []))[0].message, /"GPK" \(\$\{ROLTYPE_URL:GPK:initiator\}\)/);
  // Omgevingsgegevens vragen geen afhankelijkheid; een andere kale naam is een geheim.
  assert.deepEqual(toetsPlaatshouders(artefact({ a: "${PLUGINCONFIG_ID:zakenapi}", b: "${ORGANISATIE_RSIN}", c: "${CATALOGUS_DOMEIN}" }, [])), []);
  assert.deepEqual(toetsPlaatshouders(artefact({ a: "${OPENZAAK_CLIENT_SECRET}" }, [])).map((d) => d.code), ["ART-GEHEIM"]);
  // Een expressie van de engine is geen plaatshouder.
  assert.deepEqual(toetsPlaatshouders(artefact("<f>${ontvankelijkheid.ontvankelijk}</f><g>${execution.getVariable('bsn')}</g>", [])), []);

  // De GPK-bundel: het formulier draagt plaatshouders naar het objecttype en heeft die afhankelijkheid.
  const bundel = await maakInrichtingsBundel(invoer());
  assert.match(JSON.stringify(bundel.find((b) => b.soort === "formulier").artefact.artefactInhoud.payload), /\$\{OBJECTTYPE_URL:gehandicaptenparkeerkaartaanvraag\}/);
  assert.deepEqual(bundel.flatMap((b) => b.diagnostics).filter((d) => d.code === "ART-PLAATSHOUDER"), []);
  const edienst = lees("gpk-edienst.json");
  edienst.afhankelijkheden = edienst.afhankelijkheden.filter((a) => a.artefact !== "gehandicaptenparkeerkaart-aanvragen");
  const zonder = await maakInrichtingsBundel({ ...invoer(), edienst });
  assert.deepEqual(zonder.find((b) => b.soort === "formulier").diagnostics.filter((d) => d.code === "ART-PLAATSHOUDER").length, 1);
});

test("de zaaktypekoppeling hangt af van het dossierschema en het zaaktype (volgorde op een lege omgeving)", async () => {
  const bundel = await maakInrichtingsBundel(invoer());
  const link = bundel.find((b) => b.soort === "dossierzaaktypelink");
  assert.equal(link.bestandsnaam, "gehandicaptenparkeerkaart.dossierzaaktypelink.artefact.json");
  assert.deepEqual(link.diagnostics, []); // ook geen ART-PLAATSHOUDER: de plaatshouder naar GPK heeft zijn afhankelijkheid
  assert.deepEqual(link.artefact.afhankelijkheden.map((a) => [a.identifier, a.soort]), [["gehandicaptenparkeerkaart", "dossierschema"], ["GPK", "zaaktype"]]);
  const tab = bundel.find((b) => b.soort === "dossiertabbladen").artefact;
  assert.deepEqual(tab.afhankelijkheden.map((a) => [a.identifier, a.soort]), [["gehandicaptenparkeerkaart", "dossierschema"], ["gehandicaptenparkeerkaart", "dossierwidgettabbladen"]]);
});

// Een identifier is niet uniek over soorten; het register weigert een afhankelijkheid zonder
// soort als dubbelzinnig (FUNDAMENT 05-11). In de e-diensten noemt daarom elke afhankelijkheid de soort.
test("ART-AFHANKELIJKHEID: een afhankelijkheid zonder soort geeft een waarschuwing", async () => {
  const { toetsAfhankelijkheden } = await import("./inrichtingsBundel.js");
  const edienst = lees("gpk-edienst.json");
  assert.ok(edienst.afhankelijkheden.every((a) => a.soort && a.afhankelijkVanSoort), "elke afhankelijkheid in de GPK-e-dienst noemt beide soorten");
  assert.ok(lees("aanvraag-edienst.json").afhankelijkheden.every((a) => a.soort && a.afhankelijkVanSoort));
  const bundel = await maakInrichtingsBundel(invoer());
  assert.deepEqual(bundel.flatMap((b) => b.diagnostics).filter((d) => d.code === "ART-AFHANKELIJKHEID"), []);
  assert.ok(bundel.every((b) => b.artefact.afhankelijkheden.every((a) => a.soort)));

  const zonder = { afhankelijkheden: [{ identifier: "gehandicaptenparkeerkaart-beoordelen" }, { identifier: "GPK" }, { identifier: "GPK", soort: "zaaktype" }] };
  const meldingen = toetsAfhankelijkheden(zonder, edienst);
  assert.deepEqual(meldingen.map((d) => d.code), ["ART-AFHANKELIJKHEID", "ART-AFHANKELIJKHEID"]);
  assert.match(meldingen[0].message, /dubbelzinnig \(bpmn, proceskoppeling\)/);
  assert.doesNotMatch(meldingen[1].message, /dubbelzinnig/);
});

// 17-12: de e-dienst die op Fundament draait. De aanpassingen voor beslissing-op-id, condities en
// variabelenamen mogen hier niets aan veranderen. Verandert een regelset bewust, werk dan de hash bij.
test("GPK: de processen en de beslistabel blijven byte-gelijk", async () => {
  const bundel = await maakInrichtingsBundel(invoer());
  const hashes = Object.fromEntries(bundel.filter((b) => ["bpmn", "dmn", "proceskoppeling"].includes(b.soort)).map((b) => [`${b.soort} ${b.identifier}`, b.artefact.artefactInhoud.payloadHash.slice(0, 16)]));
  assert.deepEqual(hashes, {
    "bpmn aanvraag-oppakken": "49b261ae5d8c7807",
    "dmn aanvraag-ontvankelijk": "8a7e0b4a7942135d",
    "bpmn gehandicaptenparkeerkaart-beoordelen": "85e2a64516c38f50",
    "bpmn aanvraag-behandelen": "0f11c3e4d693ffbf",
    "proceskoppeling gehandicaptenparkeerkaart-beoordelen": "48a8b3b555314644",
    "proceskoppeling aanvraag-oppakken": "295b3556adeea7d9",
    "proceskoppeling aanvraag-behandelen": "727bd5a54a1ee84d",
  });
});

test("GPK: beslissing als element-id of naam geeft hetzelfde proces als de decision-id", async () => {
  const proces = async (ref, conditie) => {
    const i = invoer();
    const m = i.bpmnModellen["project:bpmnMotor05"];
    const els = Object.values((m.model || m).elements);
    if (ref) els.find((e) => e.data?.beslissing === "aanvraag-ontvankelijk").data.beslissing = ref;
    if (conditie) els.find((e) => e.data?.conditie === "ontvankelijkheid.ontvankelijk").data.conditie = conditie;
    return (await maakInrichtingsBundel(i)).find((b) => b.soort === "bpmn" && b.identifier === "aanvraag-oppakken");
  };
  const goed = await proces();
  for (const ref of ["dmn_aanvraag_ontvankelijk", "Aanvraag ontvankelijk"]) {
    const r = await proces(ref);
    assert.equal(r.artefact.artefactInhoud.payload, goed.artefact.artefactInhoud.payload, ref);
    assert.deepEqual(r.diagnostics.filter((d) => d.code === "BPMN-BESLISSING").map((d) => d.severity), ["info"]);
  }
  const onbekend = await proces("bestaat-niet");
  assert.match(onbekend.diagnostics.find((d) => d.code === "BPMN-BESLISSING" && d.severity === "error").message, /geen dmn-artefact van deze e-dienst \(wel: aanvraag-ontvankelijk\)/);
  // Een conditie op de hele uitkomst: een fout, met de kolommen erbij.
  const fout = (await proces(null, "ontvankelijkheid")).diagnostics.filter((d) => d.code === "BPMN-CONDITIE");
  assert.deepEqual(fout.map((d) => d.severity), ["error"]);
  assert.match(fout[0].message, /noem de kolom \(ontvankelijk, reden\)/);
});

test("GPK: de export meldt procesvariabelen die niet te lezen zijn of tekst zetten in plaats van ja/nee (18-12)", async () => {
  const zet = async (tekst) => {
    const i = invoer();
    const m = i.bpmnModellen["project:bpmnMotor05"];
    const taak = Object.values((m.model || m).elements).find((e) => e.elementType === "taak" && e.data?.zetVariabelen);
    if (tekst !== undefined) taak.data.zetVariabelen = tekst;
    const b = (await maakInrichtingsBundel(i)).filter((x) => x.soort === "bpmn");
    return b.flatMap((x) => x.diagnostics).filter((d) => d.code === "BPMN-ZET");
  };
  assert.deepEqual(await zet(), []);
  const json = await zet('{"spoed": false, "termijn": 60}');
  assert.deepEqual(json.map((d) => d.severity), ["error"]);
  assert.match(json[0].message, /niet te lezen en vallen weg.*Schrijf: spoed=\$\{false\}, termijn=\$\{60\}/);
  const tekst = await zet("spoed=false");
  assert.deepEqual(tekst.map((d) => d.severity), ["warning"]);
  assert.match(tekst[0].message, /spoed=false zet tekst.*Schrijf: spoed=\$\{false\}/);
});
