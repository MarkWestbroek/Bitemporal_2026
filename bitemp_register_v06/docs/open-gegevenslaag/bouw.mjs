// bouw.mjs — bouwt het UML-model "Open Gegevenslaag (Maykin)" als Studio-project (studio-project v3,
// taal puurUml05) uit de draw.io-plaat van Maykin Media
// (https://github.com/maykinmedia/open-gegevenslaag, assets/open-gegevenslaag.drawio.xml).
//
//   node docs/open-gegevenslaag/bouw.mjs [--stil]      (vanuit bitemp_register_v06/)
//
// Langs dezelfde weg als docs/demo-project/bouw.mjs: een plan zoals de MCP-tool model_wijzigen dat
// krijgt, gecontroleerd tegen de modeltalen, uitgevoerd tegen een server in het geheugen. Het model
// zelf staat hieronder als tabel (PAKKETTEN, KLASSEN, RELATIES), met de id's uit de draw.io, zodat je
// het naast de bron kunt leggen. Hoe de tekening op UML is afgebeeld: README.md in deze map.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { wijzigModel, wijzigingTekst, leesProject } from "../../tools/omnium-mcp/model.mjs";
import { naWerk } from "../demo-project/bouw.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ID = "6f3c2a10-4b7e-4d2a-9e51-0a6e9b7c0915";
export const PROJECT_NAAM = "Open Gegevenslaag (Maykin)";
export const UIT = path.join(HIER, "open-gegevenslaag.studio-project.json");
const TAAL = "puurUml05";
const DIAGRAM = "Open Gegevenslaag — informatiemodel op hoofdlijnen";

// Kleuren zoals de legenda van de bron: blauw = typen & configuratie, oranje = instanties,
// geel = extern register, paars = infrastructuur. In de bron is dat een band achter de klassen;
// hier de kleur van de klasse zelf.
const KLEUR = { type: "#dae8fc", instantie: "#ffe6cc", extern: "#fff2cc", infra: "#e1d5e7" };

// Schaal van draw.io-coördinaten naar het canvas (een UML-klasse is groter dan een draw.io-blok).
const SX = 1.45, SY = 1.25, Y0 = 260; // Y0: de infrastructuur ligt in de bron boven y=0

/** Componenten (draw.io-frames) → UML-packages. [sleutel, naam, beschrijving, x, y, b, h] */
const PAKKETTEN = [
  ["frame_klant", "Open Klant", "Klantinteracties API · Contactgegevens API. Kanalen: partijen, klantcontacten, internetaken.", 40, 260, 580, 850],
  ["frame_plan", "Open Plan", "Plannen API. Geen kanalen.", 650, 260, 580, 850],
  ["frame_object", "Open Object", "Objecten API · ObjectTypen API. Kanaal: objecten + CloudEvents.", 1260, 260, 300, 850],
  ["frame_zaak", "Open Zaak", "Catalogi · Zaken · Documenten · Besluiten API. Kanalen: zaken, documenten, besluiten, zaaktypen, informatieobjecttypen, besluittypen.", 1590, 260, 720, 850],
  ["frame_vtb", "Open VTB", "Verzoeken · Taken · Berichten API. CloudEvents: taken, berichten.", 2340, 260, 440, 850],
  ["frame_product", "Open Product", "ProductTypen API · Producten API. Kanaal: producten + CloudEvents.", 2810, 260, 440, 850],
  ["frame_org", "Open Organisatie", "Organisatie API · Identiteit API. Kanalen: medewerkers, users.", 3280, 260, 440, 850],
  ["frame_ref", "Referentielijsten", "Referentielijsten API. Geen kanalen.", 3750, 260, 160, 850],
  ["infra_nrc", "Open Notificaties", "Notificaties API (infrastructuur). Autorisatie via de Autorisaties API van Open Zaak.", 40, -220, 600, 200],
  ["infra_ac", "Open Zaak — Autorisaties", "Autorisaties API (infrastructuur).", 660, -220, 420, 200],
];

/**
 * Klassen. [draw.io-id, naam, package (sleutel) of null, soort (KLEUR), x, y, beschrijving?]
 * Een ondertitel in het draw.io-blok en de tooltip worden de beschrijving.
 */
const KLASSEN = [
  // Open Klant
  ["categorie", "Categorie", "frame_klant", "type", 480, 450],
  ["contactgegevens", "Persoon / Organisatie", "frame_klant", "instantie", 60, 660, "Contactgegevens API. Geen relaties met Klantinteracties."],
  ["digitaaladres", "DigitaalAdres / Rekeningnummer", "frame_klant", "instantie", 340, 660],
  ["internetaak", "InterneTaak", "frame_klant", "instantie", 60, 770],
  ["betrokkene", "Betrokkene", "frame_klant", "instantie", 340, 770],
  ["partij", "Partij", "frame_klant", "instantie", 480, 770, "Persoon, organisatie of contactpersoon. Vertegenwoordiging: partij vertegenwoordigt partij."],
  ["actor", "Actor", "frame_klant", "instantie", 60, 880, "Medewerker, organisatorische eenheid of geautomatiseerde actor (identificator, deprecated)."],
  ["klantcontact", "Klantcontact", "frame_klant", "instantie", 200, 880, "Contactmoment. Onderwerpobject (bijv. zaak), bijlage (document), hoofdOnderwerpType (bijv. zaaktype, URL)."],
  ["partijid", "PartijIdentificator", "frame_klant", "instantie", 340, 880, "Identificatie in BRP / HR (bsn, kvk, vestigingsnummer, rsin)."],
  // Open Plan
  ["domein", "Domein", "frame_plan", "type", 810, 340],
  ["configuratie", "Configuratie", "frame_plan", "type", 950, 340],
  ["subdoeltype", "SubdoelType", "frame_plan", "type", 1090, 340],
  ["positietype", "PositieType", "frame_plan", "type", 670, 450],
  ["doeltype", "DoelType", "frame_plan", "type", 810, 450],
  ["evaluatietype", "Evaluatietype", "frame_plan", "type", 950, 450],
  ["positie", "Positie", "frame_plan", "instantie", 670, 770],
  ["doel", "Doel", "frame_plan", "instantie", 810, 770],
  ["subject", "Subject", "frame_plan", "instantie", 670, 880, "Persoon (klant / bsn) of fysiek object (ruimtelijk object)."],
  ["plan", "Plan", "frame_plan", "instantie", 810, 880],
  ["evaluatie", "Evaluatie", "frame_plan", "instantie", 950, 880, "Evalueert posities, doelen, subdoelen; verwijst ook naar zaak, contactmoment, eigenaar."],
  ["subdoel", "Subdoel", "frame_plan", "instantie", 1090, 880],
  // Open Object
  ["objecttype", "ObjectType", "frame_object", "type", 1420, 340],
  ["objecttypeversie", "ObjectTypeVersie", "frame_object", "type", 1280, 450, "JSON schema."],
  ["object", "Object", "frame_object", "instantie", 1420, 660],
  ["objectrecord", "ObjectRecord", "frame_object", "instantie", 1280, 770, "data · geometrie · geldigheid."],
  // Open Zaak
  ["zaakobjecttype", "ZaakObjectType", "frame_zaak", "type", 1610, 340],
  ["catalogus", "Catalogus", "frame_zaak", "type", 1750, 340],
  ["iot", "InformatieObjectType", "frame_zaak", "type", 2030, 340],
  ["deeltypen", "StatusType · RolType · ResultaatType · Eigenschap", "frame_zaak", "type", 1750, 450, "In de bron één blok voor vier typen."],
  ["zaaktype", "ZaakType", "frame_zaak", "type", 1890, 450],
  ["besluittype", "BesluitType", "frame_zaak", "type", 2170, 450],
  ["zaakobject", "ZaakObject", "frame_zaak", "instantie", 1610, 770, "Object waar de zaak over gaat (URL, o.a. Objecten API)."],
  ["besluit", "Besluit", "frame_zaak", "instantie", 2170, 770],
  ["deel", "Status · Rol · Resultaat · ZaakEigenschap", "frame_zaak", "instantie", 1750, 880, "In de bron één blok voor vier resources. Rol.betrokkene (URL) en betrokkeneIdentificatie (bsn, kvk, vestigingsnummer, medewerker)."],
  ["zaak", "Zaak", "frame_zaak", "instantie", 1890, 880],
  ["document", "Document", "frame_zaak", "instantie", 2030, 880, "EnkelvoudigInformatieObject."],
  // Open VTB
  ["verzoektype", "VerzoekType", "frame_vtb", "type", 2640, 340, "Versies + JSON schema."],
  ["berichttype", "BerichtType", "frame_vtb", "type", 2500, 450],
  ["bericht", "Bericht", "frame_vtb", "instantie", 2500, 770],
  ["externetaak", "ExterneTaak", "frame_vtb", "instantie", 2360, 880, "Soorten: betaal · url · formulier."],
  ["verzoek", "Verzoek", "frame_vtb", "instantie", 2640, 880, "Aanvraag van burger/bedrijf; aanvraaggegevens gevalideerd tegen de verzoektypeversie; betaling."],
  // Open Product
  ["prijsactie", "Prijs · Actie · Content · Link", "frame_product", "type", 2970, 340, "In de bron één blok voor vier resources."],
  ["pdcorg", "Organisatie · Locatie · Contact", "frame_product", "type", 3110, 340, "In de bron één blok voor drie resources."],
  ["producttype", "ProductType", "frame_product", "type", 2830, 450],
  ["jsonschema", "JsonSchema", "frame_product", "type", 2970, 450, "Verbruik / data."],
  ["thema", "Thema", "frame_product", "type", 3110, 450],
  ["product", "Product", "frame_product", "instantie", 2830, 880, "Eigenaren (bsn, kvk, vestigingsnummer, klantnummer), zaken, taken, documenten."],
  // Open Organisatie
  ["functietype", "FunctieType", "frame_org", "type", 3300, 450],
  ["group", "Group", "frame_org", "instantie", 3580, 660, "Identiteit API (ook SCIM)."],
  ["functie", "Functie", "frame_org", "instantie", 3300, 770],
  ["team", "Team", "frame_org", "instantie", 3440, 770],
  ["user", "User", "frame_org", "instantie", 3580, 770, "Identiteit API (ook SCIM)."],
  ["medewerker", "Medewerker", "frame_org", "instantie", 3300, 880],
  ["orgeenheid", "Organisatorische eenheid", "frame_org", "instantie", 3440, 880, "Afdeling of onderdeel, hiërarchisch (hoofd-eenheid)."],
  ["vestiging", "Vestiging", "frame_org", "instantie", 3580, 880, "Fysieke vestiging met adres en KVK-gegevens."],
  // Referentielijsten
  ["tabel", "Tabel", "frame_ref", "type", 3770, 450],
  ["item", "Item", "frame_ref", "instantie", 3770, 660],
  // Infrastructuur
  ["notificatie", "Notificatie", "infra_nrc", "infra", 80, -180],
  ["kanaal", "Kanaal", "infra_nrc", "infra", 80, -95, "Bron-kanaal, bijv. zaken, objecten; filters (kenmerken)."],
  ["abonnement", "Abonnement", "infra_nrc", "infra", 280, -95, "Callback-URL + auth van een afnemer; filtergroepen per kanaal of CloudEvent-type."],
  ["cloudevent", "CloudEvent", "infra_nrc", "infra", 480, -95, "Ontvangen CloudEvent (type, source, subject, data)."],
  ["applicatie", "Applicatie", "infra_ac", "infra", 700, -95, "Client-applicatie met client_ids."],
  ["autorisatie", "Autorisatie", "infra_ac", "infra", 900, -95, "Scopes + max. vertrouwelijkheid per component, per zaaktype / informatieobjecttype / besluittype (of per catalogus)."],
  // Externe registers (in de bron buiten de componenten)
  ["selectielijst", "Selectielijst", null, "extern", 1890, 70],
  ["upl", "UPL", null, "extern", 2830, 70, "Uniforme productnaam."],
  ["dmn", "DMN-engine", null, "extern", 2970, 70],
  ["basis", "Basisregistraties", null, "extern", 40, 1150, "BRP (bsn) · HR / KVK (kvk-nummer, vestigingsnummer, rsin) · BAG (nummeraanduiding, ruimtelijk object) · klantnummer (= Partij in Open Klant)."],
];

// Attributen die de bron letterlijk noemt (alleen waar het blok echt velden opsomt).
const VELDEN = {
  objectrecord: ["data", "geometrie", "geldigheid"],
  basis: ["bsn", "kvkNummer", "vestigingsnummer", "rsin", "nummeraanduiding", "ruimtelijkObject"],
};

/**
 * Relaties. [draw.io-id, bron, doel, label, soort, beide?]
 *   soort "binnen": open pijl in de bron — relatie binnen een component (label = naam + kardinaliteit;
 *                   zonder label: instantie → type, "is van soort")
 *   soort "verwijzing": holle pijl — verwijzing naar een ander component of register (URL, URN of
 *                   identificator); het label is de rolnaam aan de doelkant
 *   beide: in de bron aan beide kanten een pijl
 */
const RELATIES = [
  ["e1", "functie", "functietype", "", "binnen"], ["e2", "functie", "medewerker", "0-1", "binnen"],
  ["e3", "functie", "orgeenheid", "*", "binnen"], ["e4", "functie", "team", "*", "binnen"],
  ["e5", "orgeenheid", "vestiging", "*", "binnen"], ["e6", "team", "vestiging", "*", "binnen"],
  ["e7", "user", "medewerker", "0-1", "binnen"], ["e8", "user", "group", "*", "binnen"],
  ["e9", "partij", "categorie", "CategorieRelatie *", "binnen"], ["e10", "partij", "digitaaladres", "*", "binnen"],
  ["e11", "partij", "partijid", "*", "binnen"], ["e12", "betrokkene", "partij", "0-1", "binnen"],
  ["e13", "betrokkene", "klantcontact", "1", "binnen"], ["e14", "actor", "klantcontact", "*", "binnen"],
  ["e15", "internetaak", "actor", "*", "binnen"], ["e16", "internetaak", "klantcontact", "1", "binnen"],
  ["e17", "configuratie", "domein", "1", "binnen"], ["e18", "positietype", "configuratie", "*", "binnen"],
  ["e19", "doeltype", "configuratie", "*", "binnen"], ["e20", "subdoeltype", "configuratie", "*", "binnen"],
  ["e21", "evaluatietype", "configuratie", "*", "binnen"], ["e22", "positie", "positietype", "", "binnen"],
  ["e23", "doel", "doeltype", "", "binnen"], ["e24", "subdoel", "subdoeltype", "", "binnen"],
  ["e25", "evaluatie", "evaluatietype", "", "binnen"], ["e26", "positie", "doel", "*", "binnen"],
  ["e27", "doel", "subdoel", "*", "binnen"], ["e28", "subject", "positie", "*", "binnen"],
  ["e29", "plan", "subject", "1-*", "binnen"], ["e30", "plan", "evaluatie", "*", "binnen"],
  ["e31", "evaluatie", "positie", "evalueert *", "binnen"], ["e32", "evaluatie", "doel", "evalueert *", "binnen"],
  ["e33", "evaluatie", "subdoel", "evalueert *", "binnen"], ["e34", "catalogus", "zaaktype", "*", "binnen"],
  ["e35", "catalogus", "iot", "*", "binnen"], ["e36", "catalogus", "besluittype", "*", "binnen"],
  ["e37", "zaaktype", "deeltypen", "*", "binnen"], ["e38", "zaakobjecttype", "zaaktype", "1", "binnen"],
  ["e39", "besluittype", "iot", "*", "binnen"], ["e40", "zaaktype", "iot", "ZTIOT *", "binnen"],
  ["e41", "zaakobject", "zaakobjecttype", "", "binnen"], ["e42", "zaak", "zaaktype", "", "binnen"],
  ["e43", "deel", "deeltypen", "", "binnen"], ["e44", "document", "iot", "", "binnen"],
  ["e45", "besluit", "besluittype", "", "binnen"], ["e46", "zaak", "zaakobject", "*", "binnen"],
  ["e47", "zaak", "deel", "*", "binnen"], ["e49", "besluit", "zaak", "0-1", "binnen"],
  ["e50", "besluit", "document", "BesluitInformatieObject *", "binnen"], ["e51", "verzoek", "verzoektype", "", "binnen"],
  ["e52", "bericht", "berichttype", "", "binnen"], ["e53", "producttype", "thema", "*", "binnen"],
  ["e54", "producttype", "pdcorg", "*", "binnen"], ["e55", "producttype", "prijsactie", "*", "binnen"],
  ["e56", "producttype", "jsonschema", "0-2", "binnen"], ["e57", "product", "producttype", "", "binnen"],
  ["e58", "objecttype", "objecttypeversie", "1-*", "binnen"], ["e59", "object", "objecttype", "", "binnen"],
  ["e60", "object", "objectrecord", "1-*", "binnen"], ["e61", "objectrecord", "objecttypeversie", "valideert tegen", "binnen"],
  ["e62", "item", "tabel", "", "binnen"],
  ["e101", "notificatie", "kanaal", "1", "binnen"], ["e102", "abonnement", "kanaal", "*", "binnen"],
  ["e103", "abonnement", "cloudevent", "*", "binnen"], ["e104", "applicatie", "autorisatie", "*", "binnen"],
  // Verwijzingen tussen componenten en naar registers
  ["e63", "bericht", "product", "isGerelateerdAan", "verwijzing"],
  ["e64", "verzoek", "product", "isGerelateerdAan", "verwijzing"],
  ["e65", "externetaak", "product", "isGerelateerdAan / taken", "verwijzing", true],
  ["e66", "verzoektype", "iot", "BijlageType *", "verwijzing"],
  ["e67", "berichttype", "iot", "BijlageType *", "verwijzing"],
  ["e68", "producttype", "zaaktype", "zaaktypen *", "verwijzing"],
  ["e69", "producttype", "verzoektype", "verzoektypen *", "verwijzing"],
  ["e70", "zaakobjecttype", "objecttype", "objecttype", "verwijzing"],
  ["e71", "producttype", "medewerker", "eigenaar", "verwijzing"],
  ["e72", "bericht", "orgeenheid", "verantwoordelijke organisatie", "verwijzing"],
  ["e73", "verzoek", "zaak", "zaakverzoek / isGerelateerdAan", "verwijzing", true],
  ["e74", "externetaak", "zaak", "isGerelateerdAan", "verwijzing"],
  ["e75", "bericht", "zaak", "isGerelateerdAan", "verwijzing"],
  ["e76", "verzoek", "document", "informatieobject / bijlagen *", "verwijzing"],
  ["e77", "bericht", "document", "bijlagen *", "verwijzing"],
  ["e78", "product", "zaak", "zaken / aanvraagzaak", "verwijzing"],
  ["e79", "product", "document", "documenten", "verwijzing"],
  ["e80", "objectrecord", "zaakobject", "zaakobject ↔ reference (zaak)", "verwijzing", true],
  ["e81", "plan", "zaak", "zaak", "verwijzing"],
  ["e82", "evaluatie", "document", "verslag", "verwijzing"],
  ["e83", "zaak", "klantcontact", "zaakcontactmoment / onderwerpobject", "verwijzing", true],
  ["e84", "klantcontact", "document", "bijlage", "verwijzing"],
  ["e85", "plan", "klantcontact", "contactmoment", "verwijzing"],
  ["e86", "deel", "partij", "Rol.betrokkene", "verwijzing"],
  ["e87", "subject", "partij", "klant", "verwijzing"],
  ["e88", "subdoel", "product", "producten *", "verwijzing"],
  ["e89", "plan", "medewerker", "eigenaar", "verwijzing"],
  ["RErhbbG7Rjiu5_t6YRbG-2", "document", "zaak", "", "verwijzing", true],
  ["e90", "vestiging", "basis", "kvk / vestigingsnr", "verwijzing"],
  ["e91", "partijid", "basis", "bsn / kvk / rsin", "verwijzing"],
  ["e92", "subject", "basis", "bsn / ruimtelijk object", "verwijzing"],
  ["e93", "deel", "basis", "betrokkeneIdentificatie", "verwijzing"],
  ["e94", "verzoek", "basis", "initiator", "verwijzing"],
  ["e95", "externetaak", "basis", "toegewezen aan", "verwijzing"],
  ["e96", "bericht", "basis", "ontvanger", "verwijzing"],
  ["e97", "product", "basis", "eigenaren", "verwijzing"],
  ["e98", "zaaktype", "selectielijst", "procestype / resultaat", "verwijzing"],
  ["e99", "producttype", "upl", "", "verwijzing"],
  ["e100", "prijsactie", "dmn", "DMN-tabel", "verwijzing"],
];

// Wat in UML geen relatie tussen klassen is: de paarse stippellijnen (component publiceert
// notificaties) en "autorisatie via" (tussen twee infrastructuurblokken). Als notities.
const NOTITIES = [
  ["notPubliceert", "Notificaties: Open Klant, Open Object, Open Zaak, Open Product en Open Organisatie publiceren notificaties op een kanaal; Open VTB publiceert CloudEvents (taken, berichten). Open Plan en Referentielijsten hebben geen kanalen.", 40, 0, ["kanaal", "cloudevent"]],
  ["notLegenda", "Legenda. Blauw: typen & configuratie · oranje: instanties · geel: extern register · paars: infrastructuur. Relatie met naam of kardinaliteit en zonder naam (instantie → type, 'is van soort'): binnen een component. Relatie met rolnaam aan de doelkant: verwijzing naar een ander component of register (URL, URN of identificator). Bron: maykinmedia/open-gegevenslaag (draw.io).", 1650, -220, []],
];

const kard = (k) => ({ "0-1": "0..1", "1-*": "1..*", "0-2": "0..2" })[k] || k;
/** "evalueert *" → {tekst: "evalueert", kard: "*"} */
function leesLabel(label) {
  const m = /^(.*?)\s*(\*|1|0-1|1-\*|0-2)$/.exec(label.trim());
  return m ? { tekst: m[1].trim(), kard: kard(m[2]) } : { tekst: label.trim(), kard: "" };
}

const px = (x) => Math.round(x * SX);
const py = (y) => Math.round((y + Y0) * SY);

export function maakPlan() {
  const elementen = [], connectoren = [], posities = [];
  for (const [s, naam] of PAKKETTEN) {
    elementen.push({ sleutel: s, type: "package", naam, diagram: "d" });
  }
  for (const [s, naam, pkg, , x, y] of KLASSEN) {
    elementen.push({
      sleutel: s, type: "klasse", naam, diagram: "d", ...(pkg ? { in: pkg } : {}),
      ...(VELDEN[s] ? { velden: VELDEN[s].map((v) => ({ naam: v, type: "string" })) } : {}),
    });
    posities.push({ diagram: "d", element: s, x: px(x), y: py(y) });
  }
  for (const [, bron, doel, label, soort, beide] of RELATIES) {
    const { tekst, kard: k } = leesLabel(label);
    const eig = { doelNavigeerbaar: "ja", ...(beide ? { bronNavigeerbaar: "ja" } : {}), ...(k ? { doelKardinaliteit: k } : {}) };
    let naam = "";
    if (soort === "binnen") {
      naam = tekst;
    } else if (beide) {
      naam = tekst; // tweezijdig: het label hoort niet bij één kant
    } else {
      if (tekst) eig.doelRolNaam = tekst;
    }
    connectoren.push({ type: "associatie", bron, doel, ...(naam ? { naam } : {}), eigenschappen: eig });
  }
  return {
    uitleg: "Het informatiemodel van de Open Gegevenslaag (Maykin Media) als UML-klassediagram: een package per component, de resources als klassen, relaties binnen een component en verwijzingen tussen componenten als associaties.",
    diagrammen: [{ sleutel: "d", taal: TAAL, naam: DIAGRAM }],
    elementen, connectoren, posities,
  };
}

/**
 * Nawerk, als rechtstreekse operaties: wat een plan niet meeneemt. De kleur en de M3-beschrijving
 * (data.beschrijving) van klassen, packages en relaties, en de notities met hun notitielijnen
 * (een notitie is geen modelelement en zit daarom niet in de plantaal).
 */
function nawerkOps(proj) {
  const m = proj.profielen[TAAL];
  const els = Object.values(m.elements);
  const zet = {};
  const opNaam = (naam, type) => {
    const raak = els.filter((e) => e.naam === naam && e.elementType === type);
    if (raak.length !== 1) throw new Error(`${type} "${naam}": ${raak.length} gevonden`);
    return raak[0];
  };
  const idVan = Object.fromEntries(KLASSEN.map(([s, naam]) => [s, opNaam(naam, "klasse").id]));
  const metData = (e, data) => (zet[e.id] = { ...e, data: { ...e.data, ...data } });
  for (const [, naam, beschrijving] of PAKKETTEN) metData(opNaam(naam, "package"), { beschrijving });
  for (const [s, , , soort, , , beschrijving] of KLASSEN) metData(m.elements[idVan[s]], { kleur: KLEUR[soort], ...(beschrijving ? { beschrijving } : {}) });
  for (const [bronId, bron, doel, label, soort, beide] of RELATIES) {
    const raak = els.filter((e) => e.elementType === "associatie" && e.source === idVan[bron] && e.target === idVan[doel]);
    const e = raak.length === 1 ? raak[0] : raak.find((x) => x.naam === leesLabel(label).tekst || x.data?.doelRolNaam === leesLabel(label).tekst);
    if (!e) throw new Error(`relatie ${bronId} (${bron} → ${doel}) niet gevonden`);
    const beschrijving = soort === "binnen"
      ? (label ? "relatie binnen het component" : "is van soort (instantie → type)")
      : `verwijzing naar een ander component of register (URL, URN of identificator)${beide ? ", in beide richtingen" : ""}`;
    metData(e, { beschrijving: `${beschrijving}. Draw.io: ${bronId}.` });
  }
  const dia = Object.values(m.diagrams).find((d) => d.naam === DIAGRAM);
  const nodes = [...dia.nodes];
  for (const [s, tekst, x, y, doelen] of NOTITIES) {
    const id = `ogl_${s}`;
    zet[id] = { id, naam: "", elementType: "notitie", compartimenten: [], data: { tekst } };
    const brede = s === "notPubliceert";
    nodes.push({ elementId: id, position: { x: px(x), y: py(y) }, size: brede ? { width: 1500, height: 70 } : { width: 560, height: 150 } });
    for (const d of doelen) zet[`${id}_${d}`] = { id: `${id}_${d}`, naam: "", elementType: "notitielijn", source: id, target: idVan[d], compartimenten: [], data: {} };
  }
  return [
    { store: `model:${TAAL}`, op: "patchElementen", args: [{ zet, wis: [] }] },
    { store: `model:${TAAL}`, op: "patchDiagrammen", args: [{ zet: { [dia.id]: { ...dia, nodes } }, wis: [] }] },
  ];
}

/** Maat en plaats van de packages (een plan kan geen maat zetten): als nawerk. */
function pakketNodes() {
  return [
    ...PAKKETTEN.map(([, naam, , x, y, b, h]) => ({ profiel: TAAL, diagram: DIAGRAM, element: naam, type: "package", x: px(x), y: py(y), w: Math.round(b * SX), h: Math.round(h * SY) })),
    // Basisregistraties als brede balk onderlangs, zoals in de bron.
    { profiel: TAAL, diagram: DIAGRAM, element: "Basisregistraties", type: "klasse", w: Math.round(3870 * SX), h: 170 },
  ];
}

function geheugenApi() {
  const inhoud = { formaat: "studio-project", versie: 3, project: { id: PROJECT_ID, naam: PROJECT_NAAM }, structuur: { mappen: {}, plaatsing: {}, plaatsingVolgorde: [] }, kruisverbanden: [], profielen: {} };
  const ops = [];
  const meta = { id: PROJECT_ID, naam: PROJECT_NAAM, recht: "beheren" };
  return {
    ops,
    async get(pad) {
      if (pad === "/api/studio/projecten") return [meta];
      if (pad.includes("/ops?")) {
        const vanaf = Number(/vanaf=(\d+)/.exec(pad)?.[1] || 0);
        return { ops: ops.filter((o) => o.volgnummer > vanaf), laatste: ops.length, meer: false };
      }
      return { ...meta, inhoud, tot_volgnummer: 0 };
    },
    async post(pad, body) {
      for (const o of body.ops || []) ops.push({ ...o, volgnummer: ops.length + 1 });
      return { laatste: ops.length };
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const api = geheugenApi();
  const uit = await wijzigModel(api, { project: PROJECT_ID, map: "", plan: maakPlan(), toepassen: true });
  const tekst = wijzigingTekst(uit, true);
  if (!process.argv.includes("--stil")) console.log(tekst);
  const nieuw = naWerk(await leesProject(api, PROJECT_ID), { nodes: pakketNodes() });
  await api.post(`/api/studio/projecten/${PROJECT_ID}/ops`, { ops: nieuw });
  await api.post(`/api/studio/projecten/${PROJECT_ID}/ops`, { ops: nawerkOps(await leesProject(api, PROJECT_ID)) });
  const proj = await leesProject(api, PROJECT_ID);
  const profielen = {};
  for (const [pid, m] of Object.entries(proj.profielen)) {
    if (!Object.keys(m.elements).length && !Object.keys(m.diagrams).length) continue;
    profielen[pid] = { diagramTypeId: pid, elements: m.elements, diagrams: m.diagrams, actiefDiagramId: Object.keys(m.diagrams)[0] || null, meta: null };
  }
  const data = { formaat: "studio-project", versie: 3, project: { id: PROJECT_ID, naam: PROJECT_NAAM }, structuur: { mappen: proj.mappen, plaatsing: proj.plaatsing, plaatsingVolgorde: Object.keys(proj.plaatsing) }, kruisverbanden: proj.links || [], profielen };
  fs.writeFileSync(UIT, JSON.stringify(data, null, 2) + "\n");
  const m = profielen[TAAL];
  console.log(`geschreven: ${path.basename(UIT)} — ${Object.keys(m.elements).length} elementen/relaties, ${api.ops.length} operaties`);
  const i = tekst.search(/Weggelaten|NIET GEDAAN/);
  if (i >= 0) {
    console.error(`\nLET OP, niet alles is gedaan:\n${tekst.slice(i)}`);
    process.exitCode = 1;
  }
}
