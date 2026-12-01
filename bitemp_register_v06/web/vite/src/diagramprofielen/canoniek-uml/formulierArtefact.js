// @ts-check
/**
 * formulierArtefact — aansluiting "canoniek model + e-dienst → formulier-
 * artefact (Open Formulieren-export)" voor de inrichting van e-diensten
 * (docs/TRANSFORMATIES.md §11.6).
 *
 * Route:
 *
 *   V3-model ┐
 *   e-dienst ├─ formulierGraaf ─▶ graaf ─ formulierRegels ─▶ plan ─ openformsSchrijver ─▶ {bestand: inhoud}
 *   (M0)     ┘                                                                                 ─▶ artefact
 *
 * Zelfde artefactvorm als het objecttype (objecttypeArtefact.js): identificatie,
 * inhoud met payloadHash = sha256 over JCS(payload), herkomst, traceregels per
 * modelknoop. De payload is het JSON-object {bestandsnaam: inhoud} dat de
 * uitrol-adapter van FUNDAMENT aanneemt.
 *
 * **Aansluiting key ↔ property.** Het formulier registreert in het objecttype
 * waarvan het afhangt. Wordt dat objecttype-artefact meegegeven, dan toetst de
 * aansluiting per component of zijn modelknoop ook een property in het
 * objecttype is (via de traceregels van beide), en idem voor de vaste waarden
 * en de waarden uit de inlog. Een veld dat het objecttype niet kent is een
 * waarschuwing: het gegeven gaat bij de registratie verloren.
 *
 * Puur op de hashfunctie na, die wordt meegegeven.
 */
import { formulierGraaf } from "../../transformatie/formulierGraaf.js";
import { pasRegelsToe } from "../../transformatie/regels.js";
import { planNaarOpenforms, OF_RELEASE, ZAC_PRODUCTAANVRAAG } from "../../transformatie/openformsSchrijver.js";
import { jcsHash } from "../../transformatie/jcs.js";
import { afhankelijkhedenVan } from "../../transformatie/afhankelijkheden.js";
import { doelVersieRange } from "../../transformatie/doelVersie.js";
import { CANONIEK_NAAR_FORMULIER } from "./formulierRegels.js";

export const SCHRIJVER_ID = "openforms-schrijver@0.2.0";

const ACTIE = { gemaakt: "aangemaakt", genegeerd: "weggelaten", "geen-regel": "geen-regel", overgeslagen: "overgeslagen", opgegaan: "opgegaan", gezet: "gezet" };

/** Een uuid (vorm v5) uit een sha256-hex: deterministisch per formulier en deel. */
function alsUuid(hex) {
  const h = hex.slice(0, 32).split("");
  h[12] = "5";
  h[16] = "89ab"[parseInt(h[16], 16) % 4];
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

/**
 * @param {Object} invoer
 * @param {any} invoer.modelBestand
 * @param {any} invoer.edienst
 * @param {string} invoer.identifier          - de slug van het formulier in het e-dienstmodel
 * @param {any[]} [invoer.datatypen]
 * @param {Record<string, any[]>} [invoer.referentielijsten] - M0-items per referentielijst (keuzelijsten)
 * @param {any} [invoer.objecttype]            - het objecttype-artefact waarin het formulier registreert (aansluiting)
 * @param {string|null} [invoer.peiltijdstip]
 * @param {string} [invoer.versienummer]
 * @param {(tekst: string) => string | Promise<string>} invoer.sha256Hex
 * @param {any} [invoer.regelset]
 */
export async function maakFormulierArtefact({
  modelBestand,
  edienst,
  identifier,
  datatypen = [],
  referentielijsten = {},
  objecttype = null,
  peiltijdstip = null,
  versienummer,
  sha256Hex,
  regelset = CANONIEK_NAAR_FORMULIER,
}) {
  const model = modelBestand?.model || modelBestand;
  const keuzes = (edienst?.artefacten || []).find((a) => a.identifier === identifier);
  if (!keuzes) throw new Error(`Artefact "${identifier}" staat niet in het e-dienstmodel.`);
  if (keuzes.soort !== "formulier") throw new Error(`Artefact "${identifier}" is een ${keuzes.soort}, geen formulier.`);

  const diagnostics = [];
  const bronmodelHash = await jcsHash(model, sha256Hex);
  const verwacht = String(edienst?.bronmodel?.hash || "").replace(/^sha256:/, "");
  if (verwacht && verwacht !== bronmodelHash) {
    diagnostics.push({ severity: "warning", code: "ART-BRONMODEL", message: `Het model (sha256 ${bronmodelHash}) is niet de versie uit het e-dienstmodel (${verwacht})`, sourceId: null, path: null });
  }

  const graaf = formulierGraaf({ model, keuzes, datatypen, referentielijsten });
  for (const w of graaf.waarschuwingen) diagnostics.push({ severity: "warning", code: "FRM-LEZER", message: w.melding, sourceId: w.tekst || null, path: null });

  const plan = pasRegelsToe(graaf, regelset);
  diagnostics.push(...plan.diagnostics);

  // Deterministische uuid's: vooraf berekend, zodat de schrijver puur blijft.
  const delen = [
    "formulier",
    ...(keuzes.stappen || []).flatMap((s) => [`stap:${s.slug}`, `definitie:${s.slug}`]),
    ...Object.keys(keuzes.registratie?.bijAfronden || {}).flatMap((pad) => [`logica:${afrondKey(pad)}`, `actie:${afrondKey(pad)}`]),
  ];
  const uuids = new Map();
  for (const deel of delen) uuids.set(deel, alsUuid(await sha256Hex(`omnium-inrichting:formulier:${keuzes.identifier}:${deel}`)));
  // Eerst de aansluiting: daaruit volgt de registratie naar het objecttype.
  // Twee routes (registratie.route): de GZAC-envelop in ons eigen objecttype (standaard), of een
  // productaanvraag die ZAC oppakt (besluit Mark 01-12, proef "zaak in ZAC" op waterstede).
  const route = keuzes.registratie?.route || ROUTE_GZAC;
  if (![ROUTE_GZAC, ZAC_PRODUCTAANVRAAG].includes(route)) {
    diagnostics.push({ severity: "error", code: "FRM-ROUTE", message: `Onbekende registratie.route "${route}"; kies "${ROUTE_GZAC}" of "${ZAC_PRODUCTAANVRAAG}"`, sourceId: null, path: null });
  }
  const zac = route === ZAC_PRODUCTAANVRAAG;
  const aansluiting = zac ? [] : sluitAan({ graaf, keuzes, objecttype, diagnostics });
  const registratie = zac ? zacRegistratieUit(keuzes, diagnostics) : objecttype ? registratieUit(aansluiting, objecttype, diagnostics, keuzes.registratie) : null;
  if (!objecttype && !zac) diagnostics.push({ severity: "info", code: "FRM-GEEN-REGISTRATIE", message: "Geen objecttype meegegeven: het formulier registreert nergens (registration_backends leeg)", sourceId: null, path: null });

  const geschreven = planNaarOpenforms(plan, { uuidVoor: (deel) => uuids.get(deel), ofRelease: keuzes.doelVersie || OF_RELEASE, registratie });
  diagnostics.push(...geschreven.diagnostics);
  if (!geschreven.bestanden) throw Object.assign(new Error("Geen formulier geschreven."), { diagnostics });

  const traceregels = plan.trace.map((spoor) => ({
    bronGE: spoor.bronId,
    regel: spoor.regel,
    doelPad: geschreven.paden.get(spoor.doel) ?? null,
    actie: ACTIE[spoor.actie] || spoor.actie,
  }));
  // De registratie hoort ook in de trace: per component de mapping, per vaste
  // waarde de variabele, en het pad voor de BSN uit de inlog.
  for (const r of registratie ? aansluiting.filter((a) => a.objectPad) : []) {
    const sleutel = { component: `mapping:${r.key}`, vasteWaarde: `vast:${r.variabele}`, uitOpenFormulieren: `of:${r.key}`, bijAfronden: `afronden:${r.key}`, uitInlog: `auth:${r.inlogKey}:${r.modelknoop}` }[r.bron];
    const regel = {
      component: "Registratie: component → objecttype",
      vasteWaarde: "Registratie: vaste waarde (e-dienstmodel)",
      uitOpenFormulieren: "Registratie: variabele van Open Formulieren (e-dienstmodel)",
      bijAfronden: "Registratie: bij afronden van de laatste stap (e-dienstmodel)",
      uitInlog: "Registratie: waarde uit de inlog (e-dienstmodel)",
    }[r.bron];
    if (geschreven.paden.has(sleutel)) traceregels.push({ bronGE: r.modelknoop, regel, doelPad: geschreven.paden.get(sleutel), actie: "aangemaakt" });
  }
  if (zac) {
    // ZAC-route: de inlogwaarden en het type in het sjabloon; aanvraaggegevens is de hele inzending.
    const regel = "Registratie: productaanvraag voor ZAC (e-dienstmodel)";
    const pad = (sleutel) => geschreven.paden.get(sleutel) ?? null;
    traceregels.push({ bronGE: "registratie:productaanvraagtype", regel, doelPad: pad("zac:type"), actie: "aangemaakt" });
    for (const m of registratie.inlog) traceregels.push({ bronGE: m.modelknoop, regel, doelPad: pad(`zac:inlog:${m.variable_key}:${m.modelknoop}`), actie: "aangemaakt" });
  }
  for (const e of registratie?.envelop || []) {
    const pad = geschreven.paden.get(e.veld === "type" ? `vast:${e.variable_key}` : `envelop:${e.veld}`);
    if (pad) traceregels.push({ bronGE: `envelop:${e.veld}`, regel: "Registratie: envelop van het objecttype", doelPad: pad, actie: "aangemaakt" });
  }

  const payload = geschreven.bestanden;
  const payloadHash = await jcsHash(payload, sha256Hex);
  const artefact = {
    artefactIdentificatie: {
      soort: keuzes.soort,
      identifier: keuzes.identifier,
      naam: keuzes.naam || `Formulier ${keuzes.identifier}`,
      versienummer: versienummer || keuzes.versienummer || edienst?.edienst?.versienummer || "0.1.0",
      doelVersieRange: doelVersieRange(keuzes),
    },
    artefactInhoud: { formaat: keuzes.formaat, payload, payloadHash },
    artefactHerkomst: {
      regelsetId: regelset.id,
      regelsetVersie: regelset.versie,
      bronmodelHash,
      bronmodelVersie: edienst?.bronmodel?.versie || null,
      schrijverId: SCHRIJVER_ID,
      peiltijdstip,
    },
    traceregels,
    edienstversie: { edienst: edienst?.edienst?.naam, versienummer: edienst?.edienst?.versienummer },
    doelcomponent: keuzes.doelcomponent,
    afhankelijkheden: afhankelijkhedenVan(edienst, keuzes),
  };
  return { artefact, graaf, plan, aansluiting, diagnostics };
}

/**
 * Key ↔ property via dezelfde modelknoop. Geeft per component (en per vaste
 * waarde / inlogwaarde) het pad in het objecttype, of null.
 */
function sluitAan({ graaf, keuzes, objecttype, diagnostics }) {
  if (!objecttype) return [];
  const naarPad = new Map((objecttype.traceregels || []).filter((t) => t.bronGE && t.actie === "aangemaakt").map((t) => [t.bronGE, t.doelPad]));
  // Ligt het schema in een envelop (objecttype-regelset 0.4.0), dan begint elk
  // pad met ["data"]; de variabelenamen (vast_partijen) blijven zonder.
  const voorvoegsel = naarPad.has("envelop:data") ? objectPadUit(naarPad.get("envelop:data")).length : 0;
  const naam = objecttype.artefactIdentificatie?.identifier || "het objecttype";
  if (keuzes.registratie?.objecttype && keuzes.registratie.objecttype !== naam) {
    diagnostics.push({ severity: "warning", code: "FRM-OBJECTTYPE", message: `Het formulier registreert in "${keuzes.registratie.objecttype}", maar het meegegeven objecttype is "${naam}"`, sourceId: null, path: null });
  }
  const regels = [
    ...graaf.knopen.map((k) => ({ bron: "component", key: k.eigenschappen.key, modelknoop: k.id })),
    ...Object.entries(keuzes.registratie?.vasteWaarden || {}).map(([pad, waarde]) => ({ bron: "vasteWaarde", key: null, modelknoop: pad, waarde })),
    // Elke waarde uit de inlog met haar eigen statische variabele ("auth_kvk (eHerkenning)" → auth_kvk).
    ...Object.entries(keuzes.registratie?.uitInlog || {}).map(([pad, inlogVariabele]) => ({ bron: "uitInlog", key: null, modelknoop: pad, inlogVariabele, inlogKey: inlogKeyUit(inlogVariabele) })),
    // Waarden die Open Formulieren zelf kent: registratievariabele (public_reference) of statische variabele (now).
    ...Object.entries(keuzes.registratie?.uitOpenFormulieren || {}).map(([pad, variabele]) => ({ bron: "uitOpenFormulieren", key: variabele, modelknoop: pad })),
    // Bij afronden: een eigen variabele die een logica-regel op de laatste stap vult (bv. met `now`).
    ...Object.entries(keuzes.registratie?.bijAfronden || {}).map(([pad, waarde]) => ({ bron: "bijAfronden", key: afrondKey(pad), modelknoop: pad, waarde })),
  ].map((r) => {
    const objecttypePad = naarPad.get(r.modelknoop) ?? null;
    const objectPad = objecttypePad ? objectPadUit(objecttypePad) : null;
    return { ...r, objecttypePad, objectPad, voorvoegsel, variabele: r.bron === "vasteWaarde" && objectPad ? `vast_${objectPad.slice(voorvoegsel).join("_")}` : null };
  });
  for (const r of regels.filter((r) => !r.objecttypePad)) {
    diagnostics.push({
      severity: "warning",
      code: "FRM-AANSLUITING",
      message: `${r.key ? `Component "${r.key}"` : `Een ${{ uitInlog: "waarde uit de inlog", uitOpenFormulieren: "variabele van Open Formulieren", bijAfronden: "waarde bij afronden", vasteWaarde: "vaste waarde" }[r.bron]}`} (${r.modelknoop}) heeft geen property in ${naam}`,
      sourceId: r.modelknoop,
      path: null,
    });
  }
  return regels;
}

/**
 * Pad in het JSON-schema (trace van het objecttype) → padsegmenten in het
 * object, zoals de registratie van Open Formulieren ze wil:
 * "/jsonSchema/properties/partijen/items/properties/partijrol" →
 * ["partijen", 0, "partijrol"]. Een lijst wordt het eerste item: het formulier
 * levert één voorkomen (de aanvrager, de pasfoto).
 */
function objectPadUit(schemaPad) {
  const delen = schemaPad.replace(/^\/jsonSchema/, "").split("/").slice(1).map((d) => d.replace(/~1/g, "/").replace(/~0/g, "~"));
  const uit = [];
  for (let i = 0; i < delen.length; i += 1) {
    if (delen[i] === "properties") uit.push(delen[++i]);
    else if (delen[i] === "items") uit.push(0);
  }
  return uit;
}

/** De statische variabele van Open Formulieren in een inlogwaarde: "auth_kvk (eHerkenning)" → "auth_kvk". */
const inlogKeyUit = (tekst) => (String(tekst || "").match(/^auth_\w+/) || ["auth_bsn"])[0];

/**
 * De waarden uit de inlog in een vaste volgorde, los van de sleutelvolgorde in
 * het e-dienstmodel (de hash daarvan, JCS, hangt er ook niet van af;
 * AI-INRICHTEN 01-12): eerst auth_bsn, dan op variabele en modelpad.
 */
const inlogVolgorde = (a, b) =>
  (a.inlogKey !== "auth_bsn") - (b.inlogKey !== "auth_bsn") || a.inlogKey.localeCompare(b.inlogKey) || a.modelknoop.localeCompare(b.modelknoop);

const ROUTE_GZAC = "gzac-envelop";

/** Het laatste deel van een modelpad naar de identificatie van een betrokkene in Productaanvraag-Dimpact. */
const BETROKKENE_ID = { bsn: "inpBsn", kvkNummer: "kvkNummer", vestigingsnummer: "vestigingsNummer" };

/**
 * De registratie voor de ZAC-route (objecttype Productaanvraag-Dimpact, bestaat al
 * in de stack: geen objecttype-artefact, geen aansluiting; de uitrol vult
 * `${PRODUCTAANVRAAG_OBJECTTYPE}` en `${PRODUCTAANVRAAG_OBJECTTYPE_VERSION}` per
 * omgeving). Uit het e-dienstmodel: `registratie.productaanvraagtype` (verplicht; in ZAC
 * het productaanvraagtype), `registratie.rol` (standaard "initiator"),
 * `registratie.uitInlog` (de betrokkene per inlogmiddel), `bijlagen` en `rapport`.
 * Vaste waarden, bijAfronden en uitOpenFormulieren gelden alleen voor de GZAC-envelop.
 */
function zacRegistratieUit(keuzes, diagnostics) {
  const r = keuzes.registratie || {};
  const productaanvraagtype = String(r.productaanvraagtype || "").trim();
  if (!productaanvraagtype) {
    diagnostics.push({ severity: "error", code: "FRM-ZAC-TYPE", message: "Route zac-productaanvraag zonder registratie.productaanvraagtype: ZAC weet dan niet welk zaaktype het moet starten", sourceId: null, path: null });
  }
  for (const veld of ["vasteWaarden", "bijAfronden", "uitOpenFormulieren"].filter((v) => Object.keys(r[v] || {}).length)) {
    diagnostics.push({ severity: "warning", code: "FRM-ZAC-GENEGEERD", message: `registratie.${veld} geldt niet voor de route zac-productaanvraag: aanvraaggegevens is de hele inzending, bron.kenmerk het inzendingskenmerk`, sourceId: null, path: null });
  }
  const inlog = [];
  for (const [pad, tekst] of Object.entries(r.uitInlog || {})) {
    const veld = BETROKKENE_ID[pad.split(".").pop()];
    if (!veld) {
      diagnostics.push({ severity: "warning", code: "FRM-ZAC-INLOG", message: `Inlogwaarde ${pad} is geen bsn, kvkNummer of vestigingsnummer: ZAC kent er geen betrokkene voor, ze blijft weg`, sourceId: pad, path: null });
      continue;
    }
    inlog.push({ modelknoop: pad, inlogKey: inlogKeyUit(tekst), veld });
  }
  inlog.sort(inlogVolgorde);
  return {
    route: ZAC_PRODUCTAANVRAAG,
    productaanvraagtype,
    rol: r.rol || "initiator",
    bronNaam: r.bronNaam || "open-formulieren",
    inlog: inlog.map((a) => ({ variable_key: a.inlogKey, veld: a.veld, modelknoop: a.modelknoop })),
    iotBijlagen: r.bijlagen?.informatieobjecttype || null,
    iotRapport: r.rapport?.informatieobjecttype || null,
  };
}

/** Variabele voor een waarde bij afronden: "Aanvraag.AanvraagIndiening.ingediendOp" → "afronden_ingediendOp". */
const afrondKey = (pad) => `afronden_${pad.split(".").pop()}`;

/**
 * Open Formulieren schrijft een indexpad (["partijen", 0, "partijrol"]) alleen
 * goed in een lijst die al bestaat; anders wordt "0" een sleutel en weigert
 * Open Object het object ("is not of type 'array'", FUNDAMENT 27-10). Daarom per
 * lijst een gebruikersvariabele `vast_<lijst>` met één item als aanzet: de
 * vaste waarden van dat item plus lege objecten op de tussenliggende paden.
 * Een vaste waarde in een lijst wordt geen eigen variabele; de trace wijst naar
 * de aanzet.
 */
function lijstAanzetten(metPad, diagnostics) {
  const perLijst = new Map();
  const binnenLijst = new Set();
  for (const a of metPad) {
    const i = a.objectPad.findIndex((d) => typeof d === "number");
    if (i < 0) continue;
    const rest = a.objectPad.slice(i + 1);
    if (rest.some((d) => typeof d === "number")) {
      diagnostics.push({ severity: "warning", code: "FRM-LIJST", message: `Lijst in een lijst (${a.objectPad.join(".")}): alleen de buitenste lijst krijgt een aanzet`, sourceId: a.modelknoop, path: null });
    }
    const pad = a.objectPad.slice(0, i);
    const sleutel = `vast_${pad.slice(a.voorvoegsel || 0).join("_")}`;
    if (!perLijst.has(sleutel)) perLijst.set(sleutel, { key: sleutel, waarde: [{}], target_path: pad });
    let doel = perLijst.get(sleutel).waarde[0];
    for (const d of rest.slice(0, -1)) doel = doel[d] ??= {};
    if (a.bron === "vasteWaarde") {
      doel[rest[rest.length - 1]] = a.waarde;
      a.variabele = sleutel;
      binnenLijst.add(a);
    }
  }
  return { aanzetten: [...perLijst.values()], binnenLijst };
}

/** De registratie voor de schrijver: mapping per component, vaste waarden, BSN-pad. */
function registratieUit(aansluiting, objecttype, diagnostics, keuzes) {
  const bijlagen = keuzes?.bijlagen;
  const metPad = aansluiting.filter((a) => a.objectPad);
  const inlog = metPad.filter((a) => a.bron === "uitInlog").sort(inlogVolgorde);
  // auth_attribute_path is één pad (eigenaarschap bij update_existing_object): dat van het BSN, anders de eerste.
  const authRegel = inlog.find((a) => a.inlogKey === "auth_bsn") || inlog[0] || null;
  if (inlog.length > 1) {
    diagnostics.push({
      severity: "warning",
      code: "FRM-INLOG",
      message: `Meer dan één waarde uit de inlog (${inlog.map((a) => a.inlogKey).join(", ")}): elke waarde krijgt een eigen regel in de mapping, auth_attribute_path wordt die van ${authRegel.inlogKey}. Wie met een ander middel inlogt, krijgt in de andere velden een lege tekst; Open Formulieren kan een veld in de mapping niet weglaten.`,
      sourceId: inlog[1].modelknoop,
      path: null,
    });
  }
  const { aanzetten, binnenLijst } = lijstAanzetten(metPad, diagnostics);
  // Het BSN van de envelop komt altijd uit auth_bsn, niet uit de eerste inlogwaarde.
  const envelop = envelopUit(objecttype, keuzes, "auth_bsn", diagnostics);
  return {
    objecttype: objecttype.artefactIdentificatie?.identifier,
    mapping: metPad.filter((a) => a.bron === "component").map((a) => ({ variable_key: a.key, target_path: a.objectPad })),
    // Eerst de lijst-aanzetten (met de vaste waarden van hun item), dan de vaste waarden buiten een lijst.
    vast: [
      ...aanzetten,
      ...metPad.filter((a) => a.bron === "vasteWaarde" && !binnenLijst.has(a)).map((a) => ({ key: a.variabele, waarde: a.waarde, target_path: a.objectPad })),
      ...envelop.filter((e) => e.veld === "type").map((e) => ({ key: e.variable_key, waarde: e.waarde, target_path: e.target_path })),
    ],
    // Elke waarde uit de inlog met haar eigen statische variabele; de e-dienst noemt hem ("auth_bsn (DigiD)").
    inlog: inlog.map((a) => ({ variable_key: a.inlogKey, target_path: a.objectPad, modelknoop: a.modelknoop })),
    uitOF: metPad.filter((a) => a.bron === "uitOpenFormulieren").map((a) => ({ variable_key: a.key, target_path: a.objectPad })),
    bijAfronden: metPad.filter((a) => a.bron === "bijAfronden").map((a) => ({ key: a.key, waarde: a.waarde, target_path: a.objectPad })),
    authPad: authRegel?.objectPad || null,
    // Bestanden naar de Documenten API onder dit informatieobjecttype (omschrijving).
    iotBijlagen: bijlagen?.informatieobjecttype || null,
    // De envelop (type staat ook onder vast) en het inzendingsrapport.
    envelop,
    iotRapport: envelop.some((e) => e.veld === "pdf_url") ? keuzes.rapport.informatieobjecttype : null,
  };
}

/**
 * De velden van een envelop (objecttype-regelset 0.4.0, trace `envelop:<veld>`)
 * en waar Open Formulieren ze vandaan haalt: het type als vaste waarde (de
 * `const` uit het schema), het BSN uit de inlog, de bijlagen als
 * registratievariabele `attachment_urls` en het inzendingsrapport als `pdf_url`.
 * Dat laatste vult Open Formulieren alleen als het rapport een
 * informatieobjecttype heeft (`registratie.rapport` in de e-dienst).
 */
function envelopUit(objecttype, keuzes, authVariabele, diagnostics) {
  const paden = new Map((objecttype.traceregels || []).filter((t) => String(t.bronGE).startsWith("envelop:")).map((t) => [t.bronGE.slice(8), objectPadUit(t.doelPad)]));
  const bron = {
    type: { variable_key: "verzoek_type", waarde: objecttype.artefactInhoud?.payload?.jsonSchema?.properties?.type?.const },
    bsn: { variable_key: authVariabele },
    attachments: { variable_key: "attachment_urls" },
    pdf_url: { variable_key: "pdf_url" },
  };
  const uit = [];
  for (const [veld, padSegmenten] of paden) {
    if (!(veld in bron)) continue;
    if (veld === "pdf_url" && !keuzes?.rapport?.informatieobjecttype) {
      diagnostics.push({ severity: "warning", code: "FRM-ENVELOP", message: "Envelopveld pdf_url zonder registratie.rapport.informatieobjecttype: Open Formulieren levert dan geen rapport-url", sourceId: "envelop:pdf_url", path: null });
      continue;
    }
    if (veld === "attachments" && !keuzes?.bijlagen?.informatieobjecttype) {
      diagnostics.push({ severity: "warning", code: "FRM-ENVELOP", message: "Envelopveld attachments zonder registratie.bijlagen.informatieobjecttype: de bijlagen krijgen geen document-url", sourceId: "envelop:attachments", path: null });
    }
    uit.push({ veld, ...bron[veld], target_path: padSegmenten });
  }
  return uit;
}
