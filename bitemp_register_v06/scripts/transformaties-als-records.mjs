// transformaties-als-records.mjs — maakt van de regelsets die inrichtingsartefacten maken de
// records voor het inrichtingsregister (entiteiten Transformatie en Transformatieversie, model
// van FUNDAMENT 25-11), plus per transformatie een voorbeeld (bron → resultaat) waar dat kan.
//
// Dit script schrijft alleen bestanden in docs/transformaties-records/. Het registreert niets:
// dat doet FUNDAMENT.
//
// Gebruik (vanuit bitemp_register_v06/web/vite, zodat de aliassen kloppen):
//   node --import ./test/register-aliases.mjs ../../scripts/transformaties-als-records.mjs [bronmap] [uitmap]
// bronmap = web/vite/src van de boom waaruit de regelsets komen (standaard: naast dit script).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const hier = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(process.argv[2] || path.join(hier, "../web/vite/src"));
const UIT = path.resolve(process.argv[3] || path.join(hier, "../docs/transformaties-records"));
const laad = (rel) => import(pathToFileURL(path.join(SRC, rel)).href);
const bestaat = (rel) => fs.existsSync(path.join(SRC, rel));
const json = (rel) => JSON.parse(fs.readFileSync(path.join(SRC, rel), "utf8"));
const sha256Hex = (tekst) => crypto.createHash("sha256").update(tekst, "utf8").digest("hex");

const { jcsHash } = await laad("transformatie/jcs.js");
const { CANONIEK_NAAR_OBJECTTYPE } = await laad("diagramprofielen/canoniek-uml/objecttypeRegels.js");
const { CANONIEK_NAAR_FORMULIER } = await laad("diagramprofielen/canoniek-uml/formulierRegels.js");
const { CANONIEK_NAAR_ZAAKTYPE } = await laad("diagramprofielen/canoniek-uml/zaaktypeRegels.js");
const { CANONIEK_NAAR_DOSSIER } = await laad("diagramprofielen/canoniek-uml/dossierRegels.js");
const { BPMN_NAAR_GZAC } = await laad("diagramprofielen/bpmn/bpmnGzacRegels.js");
const objecttype = await laad("diagramprofielen/canoniek-uml/objecttypeArtefact.js");
const formulier = await laad("diagramprofielen/canoniek-uml/formulierArtefact.js");
const zaaktype = await laad("diagramprofielen/canoniek-uml/zaaktypeArtefact.js");
const dossier = await laad("diagramprofielen/canoniek-uml/dossierArtefact.js");
const bpmn = await laad("diagramprofielen/bpmn/bpmnArtefact.js");
const procesLink = await laad("diagramprofielen/bpmn/procesLinkArtefact.js");
const dmn = await laad("diagramprofielen/dmn-drd/dmnArtefact.js");
const { schrijfBpmn } = await laad("transformatie/bpmnXmlSchrijver.js");
const { v3Graaf } = await laad("transformatie/v3Graaf.js");
const { formulierGraaf } = await laad("transformatie/formulierGraaf.js");
const ZAC = bestaat("diagramprofielen/bpmn/bpmnZacRegels.js") ? (await laad("diagramprofielen/bpmn/bpmnZacRegels.js")).BPMN_NAAR_ZAC : null;

// Doelcomponent per artefactsoort: uit het dienstmodel van cg-test (de enige bron die het zegt).
const CG = "diagramprofielen/canoniek-uml/fixtures/cg-test/";
const gpk = json(CG + "gpk-edienst.json");
const componentVan = (soorten) => [...new Set(gpk.artefacten.filter((a) => soorten.includes(a.soort)).map((a) => a.doelcomponent).filter(Boolean))];
const dossierSoorten = [...new Set([...dossier.DOSSIER_SOORTEN, ...gpk.artefacten.map((a) => a.soort).filter((s) => s.startsWith("dossier"))])].sort();

const REPO = "bitemp_register_v06/web/vite/src/";
/**
 * De indeling per transformatie. `bronSoorten` gebruikt de enum ModelelementSoort van het
 * inrichtingsmodel (domein, entiteit, gegevenselement, proces, beslistabel, formulier); dat is de
 * indeling van TRANSFORMATIES en staat niet in de code.
 */
const LIJST = [
  { regelset: CANONIEK_NAAR_OBJECTTYPE, pad: "diagramprofielen/canoniek-uml/objecttypeRegels.js", schrijvers: [[objecttype.SCHRIJVER_ID, "diagramprofielen/canoniek-uml/objecttypeArtefact.js"]], bronSoorten: ["entiteit", "gegevenselement"], artefactsoorten: ["objecttype"], status: "actief" },
  { regelset: CANONIEK_NAAR_FORMULIER, pad: "diagramprofielen/canoniek-uml/formulierRegels.js", schrijvers: [[formulier.SCHRIJVER_ID, "diagramprofielen/canoniek-uml/formulierArtefact.js"]], bronSoorten: ["entiteit", "gegevenselement"], artefactsoorten: ["formulier"], status: "actief", opmerking: "Leest ook het objecttype dat canoniek-naar-objecttype maakt." },
  { regelset: CANONIEK_NAAR_ZAAKTYPE, pad: "diagramprofielen/canoniek-uml/zaaktypeRegels.js", schrijvers: [[zaaktype.SCHRIJVER_ID, "diagramprofielen/canoniek-uml/zaaktypeArtefact.js"]], bronSoorten: ["entiteit"], artefactsoorten: ["zaaktype"], status: "actief", opmerking: "Leest vooral het dienstmodel (zaaktype, statussen, rollen); daarvoor heeft ModelelementSoort geen waarde." },
  { regelset: CANONIEK_NAAR_DOSSIER, pad: "diagramprofielen/canoniek-uml/dossierRegels.js", schrijvers: [[dossier.SCHRIJVER_ID, "diagramprofielen/canoniek-uml/dossierArtefact.js"]], bronSoorten: ["entiteit", "gegevenselement", "proces"], artefactsoorten: dossierSoorten, status: "actief", opmerking: "Leest ook het dienstmodel en de BPMN-modellen (statussen, processen)." },
  { regelset: BPMN_NAAR_GZAC, pad: "diagramprofielen/bpmn/bpmnGzacRegels.js", schrijvers: [[bpmn.SCHRIJVER_ID, "transformatie/bpmnXmlSchrijver.js"], [procesLink.SCHRIJVER_ID, "diagramprofielen/bpmn/procesLinkArtefact.js"]], bronSoorten: ["proces"], artefactsoorten: ["bpmn", "proceskoppeling"], status: "actief" },
  { regelset: { ...dmn.REGELSET, titel: "DMN-profiel → beslistabel (DMN-XML)" }, pad: "diagramprofielen/dmn-drd/dmnArtefact.js", schrijvers: [[dmn.SCHRIJVER_ID, "transformatie/dmnXmlSchrijver.js"]], bronSoorten: ["beslistabel"], artefactsoorten: ["dmn"], status: "actief", vorm: "code", opmerking: "Geen regelset als data: alleen een id en een versie; het werk zit in de schrijver." },
  ...(ZAC ? [{ regelset: ZAC, pad: "diagramprofielen/bpmn/bpmnZacRegels.js", schrijvers: [[bpmn.SCHRIJVER_ID, "transformatie/bpmnXmlSchrijver.js"]], bronSoorten: ["proces"], artefactsoorten: ["bpmn"], componenten: ["zac"], status: "proef", opmerking: "Proef (24-11): niet in de Studio te kiezen, niet op ZAC beproefd, nog niet op main. De componentnaam zac is een aanname." }] : []),
];

const heeftFuncties = (o) => typeof o === "function" || (o && typeof o === "object" && Object.values(o).some(heeftFuncties));
const records = [];
for (const t of LIJST) {
  const r = t.regelset;
  const vorm = t.vorm || (Array.isArray(r.regels) && r.regels.length ? "regels" : "instellingen");
  records.push({
    transformatie: {
      identifier: r.id,
      naam: r.titel,
      omschrijving: t.opmerking || null,
      bronSoorten: t.bronSoorten,
      artefactsoorten: t.artefactsoorten,
    },
    versie: {
      versienummer: String(r.versie),
      vorm,
      verwijzing: null, // GitAdres van de repo: vult FUNDAMENT in
      pad: REPO + t.pad,
      revisie: null, // commit of tag waarop deze versie staat: bij het registreren invullen
      codeHash: vorm === "code" ? null : await jcsHash(JSON.parse(JSON.stringify(r)), sha256Hex),
      codeHashOver: vorm === "code" ? null : heeftFuncties(r) ? "de regelset als JSON, zonder de functies die erin staan" : "de regelset als JSON (JCS, sha-256)",
      schrijvers: t.schrijvers.map(([id, p]) => ({ schrijverId: id.split("@")[0], schrijverVersie: id.split("@")[1] || null, pad: REPO + p })),
      aantalRegels: vorm === "regels" ? r.regels.length : null,
      status: t.status,
      componenten: (t.componenten || componentVan(t.artefactsoorten)).map((c) => ({ component: c, versieRange: null })),
    },
  });
}

// ── Voorbeelden: bron → resultaat, uit de fixtures van de tests ──
fs.mkdirSync(path.join(UIT, "voorbeelden"), { recursive: true });
const schrijf = (naam, inhoud) => fs.writeFileSync(path.join(UIT, "voorbeelden", naam), typeof inhoud === "string" ? inhoud : JSON.stringify(inhoud, null, 2) + "\n");
const datatypen = JSON.parse(fs.readFileSync(path.join(SRC, "../../../testdata/gegevenstypen.json"), "utf8")).datatypes;
const voorbeelden = {};
const FIX = "diagramprofielen/canoniek-uml/fixtures/";
{
  const modelBestand = json(FIX + "aanvraag/aanvraag-domein-v3.json");
  const edienst = json(FIX + "aanvraag/aanvraag-edienst.json");
  const uit = await objecttype.maakObjecttypeArtefact({ modelBestand, edienst, identifier: "aanvraag", datatypen, peiltijdstip: "2026-10-25T06:51:13Z", sha256Hex });
  schrijf("canoniek-naar-objecttype.bron.json", { toelichting: "De keuze in het dienstmodel; het model zelf staat in " + REPO + FIX + "aanvraag/aanvraag-domein-v3.json", artefact: edienst.artefacten.find((a) => a.identifier === "aanvraag") });
  schrijf("canoniek-naar-objecttype.resultaat.json", uit.artefact.artefactInhoud.payload);
  // De brongraaf van de lezer: daarop passen de regels (niet op het V3-model zelf).
  schrijf("canoniek-naar-objecttype.graaf.json", v3Graaf({ model: modelBestand.model || modelBestand, keuzes: edienst.artefacten.find((a) => a.identifier === "aanvraag"), datatypen, referentielijsten: {} }));
  voorbeelden["canoniek-naar-objecttype"] = { graaf: "voorbeelden/canoniek-naar-objecttype.graaf.json", bron: "voorbeelden/canoniek-naar-objecttype.bron.json", model: REPO + FIX + "aanvraag/aanvraag-domein-v3.json", resultaat: "voorbeelden/canoniek-naar-objecttype.resultaat.json" };
}
{
  const modelBestand = json(CG + "inrichten-domeinen-v3.json");
  const referentielijsten = { Aanvraagtype: json(CG + "aanvraag-aanvraagtypen.json") };
  const ot = (await objecttype.maakObjecttypeArtefact({ modelBestand, edienst: gpk, identifier: "gehandicaptenparkeerkaartaanvraag", datatypen, sha256Hex })).artefact;
  const uit = await formulier.maakFormulierArtefact({ modelBestand, edienst: gpk, identifier: "gehandicaptenparkeerkaart-aanvragen", datatypen, referentielijsten, objecttype: ot, peiltijdstip: "2026-10-27T12:00:00Z", sha256Hex });
  schrijf("canoniek-naar-formulier.bron.json", { toelichting: "De keuze in het dienstmodel; het model staat in " + REPO + CG + "inrichten-domeinen-v3.json", artefact: gpk.artefacten.find((a) => a.identifier === "gehandicaptenparkeerkaart-aanvragen" && a.soort === "formulier") });
  schrijf("canoniek-naar-formulier.resultaat.json", uit.artefact.artefactInhoud.payload);
  schrijf("canoniek-naar-formulier.graaf.json", formulierGraaf({ model: modelBestand.model || modelBestand, keuzes: gpk.artefacten.find((a) => a.identifier === "gehandicaptenparkeerkaart-aanvragen" && a.soort === "formulier"), datatypen, referentielijsten }));
  voorbeelden["canoniek-naar-formulier"] = { graaf: "voorbeelden/canoniek-naar-formulier.graaf.json", bron: "voorbeelden/canoniek-naar-formulier.bron.json", model: REPO + CG + "inrichten-domeinen-v3.json", resultaat: "voorbeelden/canoniek-naar-formulier.resultaat.json" };
}
{
  const bestand = json(CG + "inrichten-bpmn.bpmn-model.json");
  const model = bestand.model || bestand;
  const d = Object.values(model.diagrams).find((x) => x.naam === "Aanvraag oppakken");
  schrijf("bpmn.bron.json", { toelichting: "Proces Aanvraag oppakken (diagram " + d.id + ") uit " + REPO + CG + "inrichten-bpmn.bpmn-model.json", diagram: d });
  for (const [id, engine] of [["bpmn-naar-gzac", BPMN_NAAR_GZAC], ...(ZAC ? [["bpmn-naar-zac", ZAC]] : [])]) {
    const r = schrijfBpmn({ model, diagramId: d.id, proces: { id: "aanvraag-oppakken", naam: d.naam }, engine });
    schrijf(`${id}.resultaat.bpmn`, r.xml);
    schrijf(`${id}.meldingen.json`, r.diagnostics.map((x) => ({ ernst: x.severity, melding: x.message })));
    voorbeelden[id] = { bron: "voorbeelden/bpmn.bron.json", model: REPO + CG + "inrichten-bpmn.bpmn-model.json", resultaat: `voorbeelden/${id}.resultaat.bpmn`, meldingen: `voorbeelden/${id}.meldingen.json` };
  }
}
for (const r of records) r.voorbeeld = voorbeelden[r.transformatie.identifier] || null;

fs.writeFileSync(
  path.join(UIT, "transformaties.json"),
  JSON.stringify(
    {
      toelichting: "Gegenereerd door scripts/transformaties-als-records.mjs; niet met de hand wijzigen. Velden volgen de entiteiten Transformatie en Transformatieversie van het inrichtingsmodel (FUNDAMENT, 25-11).",
      records,
    },
    null,
    2,
  ) + "\n",
);
for (const r of records) console.log(r.transformatie.identifier.padEnd(28), r.versie.versienummer.padEnd(6), r.versie.vorm.padEnd(13), r.versie.status.padEnd(7), r.versie.componenten.map((c) => c.component).join(",") || "-", "|", r.transformatie.artefactsoorten.length, "soorten", r.voorbeeld ? "| voorbeeld" : "");
