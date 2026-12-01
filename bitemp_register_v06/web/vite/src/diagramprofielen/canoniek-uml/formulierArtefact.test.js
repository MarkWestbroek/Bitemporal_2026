// Formulier (Open Formulieren-export) uit het samengestelde model van cg-test
// en het e-dienstmodel: de GPK-aanvraag, en het aanvraagformulier tegen de
// golden file van FUNDAMENT. Regelset canoniek-naar-formulier 0.2.0.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";

import { valideerRegelset } from "../../transformatie/regels.js";
import { maakFormulierArtefact } from "./formulierArtefact.js";
import { CANONIEK_NAAR_FORMULIER } from "./formulierRegels.js";
import { maakObjecttypeArtefact, verschillen } from "./objecttypeArtefact.js";
import { toetsPlaatshouders } from "../../transformatie/inrichtingsBundel.js";

const lees = (naam) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${naam}`, import.meta.url), "utf8"));
const datatypen = JSON.parse(fs.readFileSync(new URL("../../../../../testdata/gegevenstypen.json", import.meta.url), "utf8")).datatypes;
const sha256Hex = (tekst) => crypto.createHash("sha256").update(tekst, "utf8").digest("hex");
const modelBestand = lees("cg-test/inrichten-domeinen-v3.json");
const referentielijsten = { Aanvraagtype: lees("cg-test/aanvraag-aanvraagtypen.json") };

async function maak(edienstBestand, identifier, objecttypeId) {
  const edienst = lees(`cg-test/${edienstBestand}`);
  const objecttype = objecttypeId ? (await maakObjecttypeArtefact({ modelBestand, edienst, identifier: objecttypeId, datatypen, sha256Hex })).artefact : null;
  return maakFormulierArtefact({ modelBestand, edienst, identifier, datatypen, referentielijsten, objecttype, peiltijdstip: "2026-10-27T12:00:00Z", sha256Hex });
}
const gpk = () => maak("gpk-edienst.json", "gehandicaptenparkeerkaart-aanvragen", "gehandicaptenparkeerkaartaanvraag");
const componenten = (artefact) => artefact.artefactInhoud.payload["formDefinitions.json"].flatMap((d) => d.configuration.components);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test("de regelset is geldig", () => {
  assert.deepEqual(valideerRegelset(CANONIEK_NAAR_FORMULIER), []);
});

test("GPK: export met drie stappen, zonder meldingen, aansluitend op het objecttype", async () => {
  const { artefact, diagnostics, aansluiting } = await gpk();
  assert.deepEqual(diagnostics, []);
  const p = artefact.artefactInhoud.payload;
  assert.deepEqual(Object.keys(p).sort(), ["_meta.json", "formDefinitions.json", "formLogic.json", "formSteps.json", "formVariables.json", "forms.json"]);
  assert.equal(artefact.artefactInhoud.formaat, "openforms-export");
  assert.deepEqual(artefact.artefactHerkomst.regelsetId, "canoniek-naar-formulier");
  assert.equal(p["forms.json"][0].slug, "gehandicaptenparkeerkaart-aanvragen");
  assert.equal(p["forms.json"][0].login_required, true);
  assert.deepEqual(p["forms.json"][0].auth_backends, [{ backend: "digid", options: {} }]);
  assert.deepEqual(p["formSteps.json"].map((s) => s.slug), ["soort-kaart", "beperking", "pasfoto"]);
  // Stap en definitie hangen aan elkaar via de url; uuid's zijn deterministisch.
  p["formSteps.json"].forEach((s, i) => assert.equal(s.form_definition, p["formDefinitions.json"][i].url));
  assert.match(p["forms.json"][0].uuid, UUID);
  // Elke component, vaste waarde en inlogwaarde heeft een property in het objecttype
  // (het aanvraagtype telt sinds 07-11 als twee vaste waarden: code en omschrijving).
  assert.ok(aansluiting.length === 17 && aansluiting.every((r) => r.objecttypePad));
  assert.deepEqual(artefact.afhankelijkheden.map((a) => a.identifier), ["gehandicaptenparkeerkaartaanvraag", "GPK"]);
});

test("GPK: de vorm volgt uit de inhoud van het model", async () => {
  const per = Object.fromEntries(componenten((await gpk()).artefact).map((c) => [c.key, c]));
  assert.deepEqual(Object.fromEntries(Object.entries(per).map(([k, c]) => [k, c.type])), {
    soort: "radio", kenteken: "textfield", rijbewijsnummer: "textfield", eerdereKaart: "checkbox", eerderKaartnummer: "textfield",
    loopafstandMeter: "number", hulpmiddel: "textfield", toelichting: "textarea", pasfoto: "file",
  });
  assert.deepEqual(per.soort.values.map((w) => w.value), ["bestuurder", "passagier", "instelling"]);
  assert.deepEqual(per.soort.validate, { required: true });
  // Lengte en patroon uit het datatype; tonen-als uit de e-dienst.
  assert.deepEqual(per.kenteken.validate, { maxLength: 11, pattern: "^[A-Z0-9]{1,3}-[A-Z0-9]{1,3}-[A-Z0-9]{1,3}$" });
  assert.deepEqual(per.kenteken.conditional, { show: true, when: "soort", eq: "bestuurder" });
  assert.deepEqual(per.eerderKaartnummer.conditional, { show: true, when: "eerdereKaart", eq: true });
  // Rijbewijsnummer (Mark 31-10): patroon uit het datatype Rijbewijsnummer, verplicht en alleen bij een bestuurderskaart.
  assert.deepEqual(per.rijbewijsnummer.validate, { required: true, maxLength: 10, pattern: "^[0-9]{10}$" });
  assert.deepEqual(per.rijbewijsnummer.conditional, { show: true, when: "soort", eq: "bestuurder" });
  // Een vorm die de e-dienst noemt krijgt geen patroon van het datatype (URL).
  assert.deepEqual(per.pasfoto.validate, { required: true });
  // Het uploadveld met de volledige standaarddefinitie van de formulierbouwer
  // (de minimale liet de SDK vastlopen, inzending FUNDAMENT 27-10).
  assert.equal(per.pasfoto.fileMaxSize, "10MB");
  assert.deepEqual(per.pasfoto.openForms, { softRequired: false, translations: {} });
  assert.equal(per.pasfoto.maxNumberOfFiles, null);
  // Uit de e-dienst: alleen jpeg/png, en verkleinen bij upload (Open Zaak weigert > 2,5 MB).
  assert.deepEqual(per.pasfoto.file, { name: "", type: ["image/jpeg", "image/png"], allowedTypesLabels: [".jpeg", ".png"] });
  assert.equal(per.pasfoto.filePattern, "image/jpeg,image/png");
  assert.equal(per.pasfoto.useConfigFiletypes, false);
  assert.deepEqual(per.pasfoto.of, { image: { resize: { apply: true, width: 2000, height: 2000 } } });
  assert.equal(per.pasfoto.storage, undefined);
  // Registratie: titel = label, anders heet het document zoals het formulier (GZAC-WIDGET 08-11).
  assert.deepEqual(per.pasfoto.registration, { informatieobjecttype: "", bronorganisatie: "", docVertrouwelijkheidaanduiding: "", titel: "Pasfoto" });
  // Geen validate zonder keuze en zonder verplicht in het model.
  assert.equal(per.toelichting.validate, undefined);
  // Geheel getal (integer in het schema): geen decimalen in het getalveld.
  assert.equal(per.loopafstandMeter.decimalLimit, 0);
});

test("GPK: inloggen verplicht op de eerste stapdefinitie", async () => {
  const p = (await gpk()).artefact.artefactInhoud.payload;
  assert.deepEqual(p["formDefinitions.json"].map((d) => d.login_required), [true, false, false]);
  assert.deepEqual(p["formSteps.json"].map((d) => d.login_required), [true, false, false]);
});

test("GPK: registratie naar Open Object met plaatshouders, uit de trace van het objecttype", async () => {
  const p = (await gpk()).artefact.artefactInhoud.payload;
  const [backend] = p["forms.json"][0].registration_backends;
  assert.equal(backend.backend, "objects_api");
  const o = backend.options;
  // Wat per omgeving verschilt vult de uitrol-adapter in (afspraak FUNDAMENT 27-10).
  assert.equal(o.objecttype, "${OBJECTTYPE_URL:gehandicaptenparkeerkaartaanvraag}");
  assert.equal(o.objecttype_version, "${OBJECTTYPE_VERSION:gehandicaptenparkeerkaartaanvraag}");
  assert.equal(o.objects_api_group, "${OBJECTS_API_GROUP}");
  assert.equal(o.version, 2);
  assert.equal(o.update_existing_object, false);
  // Het objecttype legt het schema in de verzoek-envelop (objecttype-regelset
  // 0.4.0): elk modelpad begint met "data"; de variabelenamen blijven gelijk.
  // De BSN uit de inlog in de eerste partij; een lijst wordt het eerste item.
  assert.deepEqual(o.auth_attribute_path, ["data", "partijen", 0, "partij", "bsn"]);
  const naar = {};
  for (const m of o.variables_mapping) (naar[m.variable_key] ??= []).push(m.target_path);
  assert.deepEqual(naar.kenteken, [["data", "kenteken"]]);
  assert.deepEqual(naar.pasfoto, [["data", "bijlagen", 0, "documentUrl"]]);
  // Aanvraagnummer en indientijdstip uit Open Formulieren zelf (besluit Mark 27-10).
  assert.deepEqual(naar.public_reference, [["data", "aanvraagnummer"]]);
  // Indientijdstip: eigen variabele, gevuld bij afronden (weg c, besluit Mark 27-10), niet `now` bij registratie.
  assert.deepEqual(naar.afronden_ingediendOp, [["data", "ingediendOp"]]);
  assert.equal(naar.now, undefined);
  // De envelop: type als vaste waarde, het BSN ook bovenin, bijlagen en rapport als url's.
  assert.deepEqual(naar.verzoek_type, [["type"]]);
  assert.deepEqual(naar.auth_bsn, [["data", "partijen", 0, "partij", "bsn"], ["bsn"]]);
  assert.deepEqual(naar.attachment_urls, [["attachments"]]);
  assert.deepEqual(naar.pdf_url, [["pdf_url"]]);
  // Het aanvraagtype als object achter de relatie (07-11): code en omschrijving
  // als vaste waarden in het geneste object `data.aanvraagtype`.
  assert.deepEqual(naar.vast_aanvraagtype_code, [["data", "aanvraagtype", "code"]]);
  assert.deepEqual(naar.vast_aanvraagtype_omschrijving, [["data", "aanvraagtype", "omschrijving"]]);
  assert.equal(o.variables_mapping.length, 21);
  // Volgorde telt (glom, FUNDAMENT 27-10): eerst de lijst-aanzetten, dan het BSN
  // expliciet (auth_attribute_path schrijft niets), dan wat in de items schrijft.
  const volgorde = o.variables_mapping.map((m) => m.variable_key);
  assert.deepEqual(volgorde.slice(0, 7), ["vast_bijlagen", "vast_partijen", "vast_aanvraagtype_code", "vast_aanvraagtype_omschrijving", "vast_status", "verzoek_type", "auth_bsn"]);
  assert.deepEqual(volgorde.slice(-3), ["auth_bsn", "attachment_urls", "pdf_url"]);
  assert.deepEqual(naar.vast_partijen, [["data", "partijen"]]);
  assert.ok(volgorde.indexOf("pasfoto") > volgorde.indexOf("vast_bijlagen"));
  // Bestanden naar de Documenten API: informatieobjecttype uit de e-dienst, catalogus per omgeving.
  assert.deepEqual(o.catalogue, { domain: "${CATALOGUS_DOMEIN}", rsin: "${CATALOGUS_RSIN}" });
  // Exportformaat: snake_case; de import negeert iotAttachment (uitrol 14, FUNDAMENT 27-10).
  assert.equal(o.iot_attachment, "Bijlage");
  assert.equal(o.iotAttachment, undefined);
  // Het inzendingsrapport als document, anders blijft pdf_url leeg.
  assert.equal(o.iot_submission_report, "Aanvraagformulier");
  // Vaste waarden als gebruikersvariabelen met hun beginwaarde.
  // Een lijst krijgt een aanzet met één item (vaste waarden + lege tussenobjecten).
  assert.deepEqual(p["formVariables.json"].map((v) => [v.key, v.initial_value, v.data_type, v.source]), [
    ["vast_bijlagen", [{ naam: "pasfoto" }], "array", "user_defined"],
    ["vast_partijen", [{ partijrol: "aanvrager", partij: {} }], "array", "user_defined"],
    ["vast_aanvraagtype_code", "gehandicaptenparkeerkaart", "string", "user_defined"],
    ["vast_aanvraagtype_omschrijving", "Gehandicaptenparkeerkaart", "string", "user_defined"],
    ["vast_status", "ingediend", "string", "user_defined"],
    ["verzoek_type", "gehandicaptenparkeerkaart", "string", "user_defined"],
    ["afronden_ingediendOp", null, "datetime", "user_defined"],
  ]);
  // De logica-regel: trigger op het verplichte component van de laatste stap
  // (4.0.3 leidt de stap af uit de trigger), actie zet de variabele op `now`.
  const [regel, ...meer] = p["formLogic.json"];
  assert.equal(meer.length, 0);
  assert.match(regel.uuid, UUID);
  assert.equal(regel.form, p["forms.json"][0].url);
  assert.deepEqual(regel.json_logic_trigger, { "!!": [{ var: "pasfoto" }] });
  assert.equal(regel.order, 0);
  assert.equal(regel.is_advanced, false);
  assert.equal(regel.form_steps, undefined);
  assert.deepEqual(regel.actions.map(({ uuid, ...a }) => a), [
    { component: "", variable: "afronden_ingediendOp", form_step_uuid: null, action: { type: "variable", value: { var: "now" } } },
  ]);
});

test("GPK: trace van modelknoop naar component", async () => {
  const { artefact } = await gpk();
  const spoor = artefact.traceregels.find((t) => t.bronGE === "Gehandicaptenparkeerkaartaanvraag.GpkAanvraagKaart.kenteken");
  assert.deepEqual(spoor, {
    bronGE: "Gehandicaptenparkeerkaartaanvraag.GpkAanvraagKaart.kenteken",
    regel: "Overig → tekstveld",
    doelPad: "/formDefinitions.json/0/configuration/components/1",
    actie: "aangemaakt",
  });
  assert.equal(artefact.traceregels.filter((t) => t.actie !== "aangemaakt").length, 0);
  // De registratie staat ook in de trace.
  const bsn = artefact.traceregels.find((t) => t.regel === "Registratie: waarde uit de inlog (e-dienstmodel)");
  assert.deepEqual(bsn, {
    bronGE: "Aanvraag.AanvraagPartij.Partij.PartijNatuurlijkPersoon.bsn",
    regel: "Registratie: waarde uit de inlog (e-dienstmodel)",
    doelPad: "/forms.json/0/registration_backends/0/options/variables_mapping/6",
    actie: "aangemaakt",
  });
  const nummer = artefact.traceregels.find((t) => t.bronGE === "Aanvraag.Aanvraagidentificatie.aanvraagnummer");
  assert.equal(nummer.regel, "Registratie: variabele van Open Formulieren (e-dienstmodel)");
  assert.equal(nummer.doelPad, "/forms.json/0/registration_backends/0/options/variables_mapping/16");
  // De envelop in de trace.
  assert.deepEqual(
    artefact.traceregels.filter((t) => t.bronGE.startsWith("envelop:")).map((t) => [t.bronGE, t.doelPad]),
    [
      ["envelop:type", "/formVariables.json/5"],
      ["envelop:bsn", "/forms.json/0/registration_backends/0/options/variables_mapping/18"],
      ["envelop:attachments", "/forms.json/0/registration_backends/0/options/variables_mapping/19"],
      ["envelop:pdf_url", "/forms.json/0/registration_backends/0/options/variables_mapping/20"],
    ]
  );
});

test("deterministisch: twee keer genereren geeft dezelfde hash", async () => {
  assert.equal((await gpk()).artefact.artefactInhoud.payloadHash, (await gpk()).artefact.artefactInhoud.payloadHash);
});

test("aanvraagformulier: de toelichting bij de indiening zit niet in objecttype aanvraag", async () => {
  const { diagnostics, artefact } = await maak("aanvraag-edienst.json", "aanvraag-voorbeeld", "aanvraag");
  assert.deepEqual(diagnostics.map((d) => `${d.code} ${d.sourceId}`), ["FRM-AANSLUITING Aanvraag.Aanvraagindiening.toelichting"]);
  // Zonder property geen mapping: het gegeven gaat bij de registratie verloren.
  const mapping = artefact.artefactInhoud.payload["forms.json"][0].registration_backends[0].options.variables_mapping;
  assert.equal(mapping.find((m) => m.variable_key === "toelichting"), undefined);
});

test("aanvraagformulier: de code van het aanvraagtype achter de relatie is een keuzelijst uit het register", async () => {
  // Sinds 07-11 is het aanvraagtype een relatie; het formulier laat de invuller de
  // code (de sleutel van het referentielijst-item) kiezen en registreert die in
  // het object `aanvraagtype`; de omschrijving zet het formulier niet.
  const { artefact, diagnostics } = await maak("aanvraag-edienst.json", "aanvraag-voorbeeld", "aanvraag");
  assert.ok(!diagnostics.some((d) => String(d.sourceId).includes("Aanvraagtype")));
  const c = componenten(artefact).find((c) => c.key === "aanvraagtype");
  assert.equal(c.type, "select");
  assert.deepEqual(c.data.values.map((w) => w.value), ["parkeervergunning", "evenement", "gehandicaptenparkeerkaart"]);
  const mapping = artefact.artefactInhoud.payload["forms.json"][0].registration_backends[0].options.variables_mapping;
  assert.deepEqual(mapping.find((m) => m.variable_key === "aanvraagtype").target_path, ["aanvraagtype", "code"]);
  assert.equal(mapping.find((m) => String(m.target_path).includes("omschrijving")), undefined);
});

test("aanvraagformulier (zonder registratie) tegen de golden file: precies deze verschillen", async () => {
  // Zonder objecttype: de golden file heeft ook geen registratie.
  const { artefact, diagnostics } = await maak("aanvraag-edienst.json", "aanvraag-voorbeeld", null);
  assert.deepEqual(diagnostics.map((d) => d.code), ["FRM-GEEN-REGISTRATIE"]);
  const zonderUuid = (x) => JSON.parse(JSON.stringify(x).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<uuid>"));
  const ons = zonderUuid(artefact.artefactInhoud.payload);
  const doel = zonderUuid(Object.fromEntries(fs.readdirSync(new URL("./fixtures/openforms-export-aanvraag/", import.meta.url)).map((f) => [f, lees(`openforms-export-aanvraag/${f}`)])));
  const uit = [];
  for (const f of Object.keys(doel)) {
    const [a, b] = Array.isArray(ons[f]) ? [ons[f][0], doel[f][0]] : [ons[f], doel[f]];
    if (a?.configuration) {
      a.configuration.components.forEach((c, i) => uit.push(...verschillen(c, b.configuration.components[i]).map((v) => `${f} ${c.key}${v.pad}`)));
      delete a.configuration;
      delete b.configuration;
    }
    uit.push(...verschillen(a, b).map((v) => `${f} ${v.pad}`));
  }
  assert.deepEqual([...new Set(uit)].sort(), [
    // De export draagt een tijdstip en een commit; de schrijver niet (deterministisch).
    "_meta.json /created",
    "_meta.json /of_git_sha",
    // Keuzelijst uit het register in plaats van met de hand.
    "formDefinitions.json aanvraagtype/data/values",
    // Lengte en patroon uit de datatypen KorteTekst en Emailadres.
    "formDefinitions.json aanvragerEmail/validate/pattern",
    "formDefinitions.json aanvragerNaam/validate/maxLength",
    "formSteps.json aanvraagtype/data/values",
    "formSteps.json aanvragerEmail/validate/pattern",
    "formSteps.json aanvragerNaam/validate/maxLength",
  ]);
});

// Twee waarden uit de inlog (AI-INRICHTEN 01-12, evenementenvergunning Waterstede):
// elk een eigen regel met de eigen variabele, het BSN van de envelop altijd uit
// auth_bsn, en een uitkomst die niet afhangt van de sleutelvolgorde in uitInlog.
async function gpkMetTweeInlog(volgorde) {
  const edienst = lees("cg-test/gpk-edienst.json");
  const formulier = edienst.artefacten.find((a) => a.identifier === "gehandicaptenparkeerkaart-aanvragen");
  formulier.inloggen = ["eherkenning", "digid"];
  const waarden = {
    "Aanvraag.AanvraagPartij.Partij.PartijMaatschappelijkeActiviteit.kvkNummer": "auth_kvk (eHerkenning)",
    "Aanvraag.AanvraagPartij.Partij.PartijNatuurlijkPersoon.bsn": "auth_bsn (DigiD)",
  };
  const sleutels = volgorde === "kvk-eerst" ? Object.keys(waarden) : Object.keys(waarden).reverse();
  formulier.registratie.uitInlog = Object.fromEntries(sleutels.map((k) => [k, waarden[k]]));
  const objecttype = (await maakObjecttypeArtefact({ modelBestand, edienst, identifier: "gehandicaptenparkeerkaartaanvraag", datatypen, sha256Hex })).artefact;
  return maakFormulierArtefact({ modelBestand, edienst, identifier: "gehandicaptenparkeerkaart-aanvragen", datatypen, referentielijsten, objecttype, peiltijdstip: "2026-10-27T12:00:00Z", sha256Hex });
}

test("twee waarden uit de inlog: eigen variabelen, BSN in de envelop uit auth_bsn, volgorde-onafhankelijk", async () => {
  const kvkEerst = await gpkMetTweeInlog("kvk-eerst");
  const o = kvkEerst.artefact.artefactInhoud.payload["forms.json"][0].registration_backends[0].options;
  const naar = {};
  for (const m of o.variables_mapping) (naar[m.variable_key] ??= []).push(m.target_path);
  assert.deepEqual(naar.auth_bsn, [["data", "partijen", 0, "partij", "bsn"], ["bsn"]]);
  assert.equal(naar.auth_kvk.length, 1);
  assert.equal(naar.auth_kvk[0].at(-1), "kvkNummer");
  assert.deepEqual(o.auth_attribute_path, ["data", "partijen", 0, "partij", "bsn"]);
  const melding = kvkEerst.diagnostics.find((d) => d.code === "FRM-INLOG");
  assert.ok(melding && /auth_bsn, auth_kvk/.test(melding.message) && /lege tekst/.test(melding.message));
  // Beide inlogregels in de trace.
  assert.equal(kvkEerst.artefact.traceregels.filter((t) => t.regel === "Registratie: waarde uit de inlog (e-dienstmodel)").length, 2);
  // Andere sleutelvolgorde, zelfde formulier.
  const bsnEerst = await gpkMetTweeInlog("bsn-eerst");
  assert.equal(bsnEerst.artefact.artefactInhoud.payloadHash, kvkEerst.artefact.artefactInhoud.payloadHash);
});

// Route zac-productaanvraag (besluit Mark 01-12, proef "zaak in ZAC" op waterstede): Objects API
// versie 1 met een sjabloon in de vorm van Productaanvraag-Dimpact; geen objecttype-artefact nodig.
async function gpkVoorZac(aanpassen = () => {}) {
  const edienst = lees("cg-test/gpk-edienst.json");
  const formulier = edienst.artefacten.find((a) => a.identifier === "gehandicaptenparkeerkaart-aanvragen");
  formulier.inloggen = ["eherkenning", "digid"];
  formulier.registratie = {
    route: "zac-productaanvraag",
    productaanvraagtype: "gehandicaptenparkeerkaart",
    uitInlog: {
      "Aanvraag.AanvraagPartij.Partij.PartijMaatschappelijkeActiviteit.kvkNummer": "auth_kvk (eHerkenning)",
      "Aanvraag.AanvraagPartij.Partij.PartijNatuurlijkPersoon.bsn": "auth_bsn (DigiD)",
    },
    bijlagen: formulier.registratie.bijlagen,
    rapport: formulier.registratie.rapport,
  };
  aanpassen(formulier);
  return maakFormulierArtefact({ modelBestand, edienst, identifier: "gehandicaptenparkeerkaart-aanvragen", datatypen, referentielijsten, peiltijdstip: "2026-10-27T12:00:00Z", sha256Hex });
}

/**
 * Het sjabloon invullen zoals Open Formulieren 4.0.7 het zou doen (nagebootst, met de
 * uitkomsten die FUNDAMENT op ws 01-12 zag): as_json = json.dumps, een onbekende
 * variabele = "", het date-filter op een Date, een for-lus over bestanden en de if/elif van de betrokkenen.
 */
function vulSjabloonIn(sjabloon, variabelen = {}) {
  const zoek = (pad) => pad.split(".").reduce((w, deel) => (w == null ? undefined : w[deel]), { variables: variabelen });
  const isoDatum = (d) => d.toISOString().slice(0, 10);
  const tekst = sjabloon
    .replace(/\{% for b in ([\w.]+) %\}\{% as_json b\.(\w+) %\}\{% if not forloop\.last %\}, \{% endif %\}\{% endfor %\}/g, (_, pad, veld) =>
      (zoek(pad) || []).map((b) => JSON.stringify(b[veld])).join(", "))
    .replace(/\{% if ([\w.]+) %\}"\{\{ \1\|date:'([^']+)' \}\}"\{% else %\}null\{% endif %\}/g, (_, pad, vorm) => {
      const w = zoek(pad);
      return w ? JSON.stringify(vorm === "c" ? w.toISOString() : isoDatum(w)) : "null";
    })
    .replace(/\{% as_json ([\w.]+) %\}/g, (_, pad) => (zoek(pad) === undefined ? '""' : JSON.stringify(zoek(pad))))
    .replace(/\{% if variables\.\w+ %\}[\s\S]*?\{% endif %\}/, (blok) => {
      const takken = [...blok.matchAll(/\{% (?:if|elif) (variables\.\w+) %\}([^\n]*\n)/g)];
      const gekozen = takken.find(([, pad]) => zoek(pad));
      return gekozen ? gekozen[2] : "";
    });
  return JSON.parse(
    tekst
      .replace(/\{\{ (variables\.\w+) \}\}/g, (_, pad) => zoek(pad))
      .replace("{{ submission.public_reference }}", "OF-PROEF")
      .replace("{{ productaanvraag_type }}", "gehandicaptenparkeerkaart")
      .replace("{{ submission.pdf_url }}", "https://voorbeeld/pdf")
      .replace("{% uploaded_attachment_urls %}", '["https://voorbeeld/bijlage"]')
  );
}

test("ZAC-route: Objects API versie 1 met een sjabloon voor Productaanvraag-Dimpact", async () => {
  const { artefact, diagnostics } = await gpkVoorZac();
  const p = artefact.artefactInhoud.payload;
  const [backend] = p["forms.json"][0].registration_backends;
  const o = backend.options;
  assert.equal(o.version, 1);
  // Het objecttype bestaat al in de stack: omgevingsgegevens, geen geheim en geen afhankelijkheid.
  assert.equal(o.objecttype, "${PRODUCTAANVRAAG_OBJECTTYPE}");
  assert.equal(o.objecttype_version, "${PRODUCTAANVRAAG_OBJECTTYPE_VERSION}");
  assert.deepEqual(toetsPlaatshouders(artefact), []);
  assert.equal(o.productaanvraag_type, "gehandicaptenparkeerkaart");
  assert.equal(o.upload_submission_csv, false);
  assert.equal(o.variables_mapping, undefined);
  assert.equal(o.iot_attachment, "Bijlage");
  assert.equal(o.iot_submission_report, "Aanvraagformulier");
  // Geen vaste waarden of envelop: alles staat in het sjabloon.
  assert.deepEqual(p["formVariables.json"], []);
  assert.ok(!diagnostics.some((d) => d.severity === "error"), JSON.stringify(diagnostics.filter((d) => d.severity === "error")));

  // DigiD: alleen de inpBsn-betrokkene; eHerkenning: alleen kvkNummer; zonder inlog: geen.
  const digid = vulSjabloonIn(o.content_json, { auth_bsn: "999990755" });
  assert.deepEqual(digid.betrokkenen, [{ inpBsn: "999990755", rolOmschrijvingGeneriek: "initiator" }]);
  assert.deepEqual(digid.bron, { naam: "open-formulieren", kenmerk: "OF-PROEF" });
  assert.equal(digid.type, "gehandicaptenparkeerkaart");
  assert.equal(o.content_json.includes("json_summary"), false);
  assert.equal(digid.pdf, "https://voorbeeld/pdf");
  assert.deepEqual(digid.bijlagen, ["https://voorbeeld/bijlage"]);
  assert.deepEqual(vulSjabloonIn(o.content_json, { auth_kvk: "12345678" }).betrokkenen, [{ kvkNummer: "12345678", rolOmschrijvingGeneriek: "initiator" }]);
  assert.deepEqual(vulSjabloonIn(o.content_json, {}).betrokkenen, []);

  // Trace: het type en beide inlogwaarden naar de opties.
  const zacTrace = artefact.traceregels.filter((t) => t.regel === "Registratie: productaanvraag voor ZAC (e-dienstmodel)");
  assert.equal(zacTrace.length, 3);
  assert.ok(zacTrace.every((t) => t.doelPad?.startsWith("/forms.json/0/registration_backends/0/options/")));
});

test("ZAC-route: zonder productaanvraagtype een fout; zonder rapport geen pdf", async () => {
  const zonderType = await gpkVoorZac((f) => { delete f.registratie.productaanvraagtype; });
  assert.ok(zonderType.diagnostics.some((d) => d.code === "FRM-ZAC-TYPE" && d.severity === "error"));
  const zonderRapport = await gpkVoorZac((f) => { delete f.registratie.rapport; f.registratie.vasteWaarden = { "Aanvraag.status": "x" }; });
  const o = zonderRapport.artefact.artefactInhoud.payload["forms.json"][0].registration_backends[0].options;
  assert.equal("pdf" in vulSjabloonIn(o.content_json, { auth_bsn: "999990755" }), false);
  assert.ok(zonderRapport.diagnostics.some((d) => d.code === "FRM-ZAC-GENEGEERD"));
});

test("onbekende registratie.route is een fout", async () => {
  const { diagnostics } = await gpkVoorZac((f) => { f.registratie.route = "iets-anders"; });
  assert.ok(diagnostics.some((d) => d.code === "FRM-ROUTE" && d.severity === "error"));
});

// aanvraaggegevens per stap en per component in plaats van json_summary (FUNDAMENT 01-12):
// een bestand geeft alleen zijn naam, geen upload-structuur.
test("ZAC-route: aanvraaggegevens per stap, een bestand alleen met zijn naam", async () => {
  const { artefact } = await gpkVoorZac();
  const p = artefact.artefactInhoud.payload;
  const o = p["forms.json"][0].registration_backends[0].options;
  const stapSlugs = p["formSteps.json"].map((s) => s.slug);
  const keys = p["formDefinitions.json"].flatMap((d) => d.configuration.components.map((c) => c.key));
  const object = vulSjabloonIn(o.content_json, {
    auth_bsn: "999990755",
    kenteken: 'AB-"12"-CD',
    loopafstandMeter: 50,
    eerdereKaart: false,
    pasfoto: [{ name: "pasfoto-abc.jpg", originalName: "foto.jpg", url: "http://intern/upload/1", data: { geheim: true }, storage: "url" }],
  });
  const ag = object.aanvraaggegevens;
  assert.deepEqual(Object.keys(ag), stapSlugs);
  assert.deepEqual(Object.values(ag).flatMap((s) => Object.keys(s)), keys);
  const plat = Object.assign({}, ...Object.values(ag));
  assert.equal(plat.kenteken, 'AB-"12"-CD');
  assert.equal(plat.loopafstandMeter, 50);
  assert.equal(plat.eerdereKaart, false);
  assert.equal(plat.pasfoto, "foto.jpg");
  // Niet ingevuld: "" (as_json op een onbekende variabele).
  assert.equal(plat.hulpmiddel, "");
  assert.equal(JSON.stringify(ag).includes("intern/upload"), false);
});

test("ZAC-route: datum, tijdstip en meer bestanden in aanvraaggegevens", async () => {
  const { zacAanvraaggegevens } = await import("../../transformatie/openformsSchrijver.js");
  const sjabloon = `{"a": ${zacAanvraaggegevens([
    { stap: "evenement", key: "datumVan", type: "date" },
    { stap: "evenement", key: "aanvang", type: "datetime" },
    { stap: "bijlagen", key: "plannen", type: "file", multiple: true },
    { stap: "bijlagen", key: "leeg", type: "date" },
  ])}}`;
  const { a } = vulSjabloonIn(sjabloon, {
    datumVan: new Date("2027-06-12T00:00:00Z"),
    aanvang: new Date("2027-06-12T14:30:00Z"),
    plannen: [{ originalName: "route.pdf" }, { originalName: "plattegrond.png" }],
  });
  assert.deepEqual(a, {
    evenement: { datumVan: "2027-06-12", aanvang: "2027-06-12T14:30:00.000Z" },
    bijlagen: { plannen: ["route.pdf", "plattegrond.png"], leeg: null },
  });
});
