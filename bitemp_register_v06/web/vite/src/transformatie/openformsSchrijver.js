// @ts-check
/**
 * openformsSchrijver — **schrijver**: plan → Open Formulieren-export.
 *
 * Laatste stap van een transformatie (docs/TRANSFORMATIES.md §3). Kent alleen
 * het exportformaat van Open Formulieren (4.0.3; golden file van FUNDAMENT in
 * CG-Fundament `docs/voorbeelden/openforms-export-aanvraag/`): de bestanden
 * `forms.json`, `formDefinitions.json`, `formSteps.json`, `formLogic.json`,
 * `formVariables.json` en `_meta.json`. Uitvoer is één JSON-object
 * {bestandsnaam: inhoud} — de payload die de uitrol-adapter van FUNDAMENT
 * aanneemt (RUNBOOK stap 14) en waarover de hash (JCS) gaat.
 *
 * Planvocabulaire:
 *
 *   element.type  "formulier" — precies één; naam → name, data.slug,
 *                               data.inloggen (lijst authenticatie-plugins)
 *                 "stap"      — een stap (formulierstap + definitie), in planvolgorde
 *                 "component" — een Form.io-component in een stap; data:
 *                               type, key, label, hulptekst, verplicht +
 *                               valideerVerplicht, maxLength, pattern, waarden,
 *                               conditional
 *
 * Een export bevat uuid's en url's. De schrijver krijgt ze van `uuidVoor`
 * (deterministisch, uit de identifier afgeleid), zodat dezelfde invoer
 * dezelfde bytes en dus dezelfde hash geeft. De url's volgen het patroon van
 * de export (`http://openforms/api/v2/…`): de import gebruikt ze alleen om
 * stappen aan definities te koppelen.
 *
 * **Inloggen.** In Open Formulieren is "inloggen verplicht" een eigenschap van
 * de formulierdefinities (Form.loginRequired is daarvan afgeleid): bij
 * `inloggen` staat `login_required` op de eerste stap.
 *
 * **Registratie naar Open Object** (`opties.registratie`, afgeleid uit de trace
 * van het objecttype): een `objects_api`-backend versie 2 met per component een
 * `variables_mapping` (key → padsegmenten in het object), vaste waarden als
 * gebruikersvariabelen (formVariables.json) met hun eigen mapping, en het pad
 * voor de BSN uit de inlog (`auth_attribute_path`). Waarden die Open
 * Formulieren zelf kent (registratievariabele `public_reference`, statische
 * variabele `now`) staan direct in de `variables_mapping`. Wat per omgeving verschilt,
 * staat er als plaatshouder (afspraak FUNDAMENT 27-10), de uitrol-adapter vult
 * in: `${OBJECTTYPE_URL:<identifier>}`, `${OBJECTTYPE_VERSION:<identifier>}`
 * en `${OBJECTS_API_GROUP}`; bij bestanden ook `${CATALOGUS_DOMEIN}` en
 * `${CATALOGUS_RSIN}` (catalogus van het informatieobjecttype). Zo blijft het artefact omgevingsvrij.
 *
 * **Route voor ZAC** (`registratie.route === "zac-productaanvraag"`, 01-12): in plaats daarvan een
 * backend versie 1 met een `content_json`-sjabloon in de vorm van Productaanvraag-Dimpact
 * (`zacSjabloon`); het objecttype is dan het omgevingsgegeven `${PRODUCTAANVRAAG_OBJECTTYPE}`.
 * Zie docs/TRANSFORMATIES.md §11.6, "Route voor ZAC".
 *
 * Nog niet: formulierlogica anders dan tonen-als; zie §11.6. Puur.
 */

export const OF_RELEASE = "4.0.3";
const BASIS_URL = "http://openforms/api/v2";

const isLeeg = (w) => w === undefined || w === null || w === "" || (Array.isArray(w) && w.length === 0);
const zonderLeeg = (o) => Object.fromEntries(Object.entries(o).filter(([, w]) => !isLeeg(w) && !(typeof w === "object" && !Array.isArray(w) && Object.keys(w).length === 0)));

const LITERAL = (resolved) => ({ resolved, value: "" });
const STAP_LITERALS = { previous_text: LITERAL("Previous page"), save_text: LITERAL("Save current information"), next_text: LITERAL("Next") };
const STAP_VERTALINGEN = { nl: { previous_text: "", save_text: "", next_text: "" }, en: { previous_text: "", save_text: "", next_text: "" } };

/**
 * Een file-component met alleen de basisgegevens laat de SDK van Open
 * Formulieren vastlopen ("Oeps! Er ging helaas iets fout", inzending FUNDAMENT
 * 27-10). Daarom de volledige standaarddefinitie van de formulierbouwer
 * (@open-formulieren/formio-builder, registry/file/edit.tsx). Geen
 * storage/url: die vult Open Formulieren zelf in.
 */
const FILE_STANDAARD = {
  description: "",
  tooltip: "",
  showInSummary: true,
  showInEmail: false,
  showInPDF: true,
  multiple: false,
  hidden: false,
  clearOnHide: true,
  isSensitiveData: true,
  translatedErrors: {},
  openForms: { softRequired: false, translations: {} },
  file: { name: "", type: [], allowedTypesLabels: [] },
  filePattern: "*",
  useConfigFiletypes: true,
  of: { image: { resize: { apply: false, width: 2000, height: 2000 } } },
  fileMaxSize: "10MB",
  maxNumberOfFiles: null,
};

/** Eén Form.io-component uit een plan-element. */
function component(el) {
  const basis = basisComponent(el);
  if (basis.type !== "file") return basis;
  // Volledige definitie; validate.required staat er altijd (de bouwer doet dat ook).
  const d = el.data || {};
  const uit = { ...FILE_STANDAARD, ...basis, validate: { required: d.verplicht === true, ...(basis.validate || {}) } };
  const b = d.bestand && typeof d.bestand === "object" ? d.bestand : {};
  // Alleen deze typen: eigen lijst in plaats van die uit de configuratie.
  if (Array.isArray(b.typen) && b.typen.length) {
    uit.file = { name: "", type: b.typen, allowedTypesLabels: b.typen.map((t) => `.${t.split("/")[1]}`) };
    uit.filePattern = b.typen.join(",");
    uit.useConfigFiletypes = false;
  }
  // Verkleinen bij upload: de Documenten API van Open Zaak weigert een
  // request-body boven 2,5 MB (RequestDataTooBig, inzending FUNDAMENT 27-10).
  if (b.verkleinTot) uit.of = { image: { resize: { apply: true, width: b.verkleinTot.breedte, height: b.verkleinTot.hoogte } } };
  // Registratie van het document (tab Registratie in de formulierbouwer). Zonder dit blok
  // gebruikt Open Formulieren zijn standaard: titel = formuliernaam, zodat het rapport en
  // de pasfoto in Open Zaak en GZAC hetzelfde heten (GZAC-WIDGET 08-11). De titel is het
  // label van het veld, tenzij bestand.registratie.titel iets anders zegt; een eigen
  // informatieobjecttype (de waarde die Open Formulieren daar verwacht) is optioneel.
  // Lege velden laten de standaard van het formulier staan.
  const reg = b.registratie && typeof b.registratie === "object" ? b.registratie : {};
  uit.registration = {
    informatieobjecttype: reg.informatieobjecttype || "",
    bronorganisatie: "",
    docVertrouwelijkheidaanduiding: "",
    titel: reg.titel || basis.label || "",
  };
  return uit;
}

function basisComponent(el) {
  const d = el.data || {};
  const validate = zonderLeeg({
    required: d.valideerVerplicht === true ? d.verplicht === true : undefined,
    maxLength: typeof d.maxLength === "number" ? d.maxLength : undefined,
    pattern: d.pattern,
  });
  const waarden = Array.isArray(d.waarden) ? d.waarden : [];
  return zonderLeeg({
    key: d.key || el.naam,
    type: d.type,
    input: true,
    label: d.label,
    description: d.hulptekst,
    // select: keuzes onder data.values; radio: direct onder values (Form.io).
    data: d.type === "select" ? { values: waarden } : undefined,
    dataSrc: d.type === "select" ? "values" : undefined,
    values: d.type === "radio" ? waarden : undefined,
    // Geheel getal: geen decimalen in het getalveld (het schema zegt integer).
    decimalLimit: typeof d.decimalLimit === "number" ? d.decimalLimit : undefined,
    validate,
    conditional: d.conditional && typeof d.conditional === "object" ? d.conditional : undefined,
  });
}

/**
 * @typedef {Object} Registratie
 * @property {string} objecttype                         - identifier van het objecttype-artefact
 * @property {{variable_key: string, target_path: (string|number)[]}[]} mapping - componenten
 * @property {{key: string, waarde: any, target_path: (string|number)[]}[]} vast - vaste waarden
 * @property {{variable_key: string, target_path: (string|number)[]}[]} uitOF - variabelen van Open Formulieren zelf
 * @property {(string|number)[]|null} authPad            - auth_attribute_path: waar het BSN uit de inlog landt
 * @property {{variable_key: string, target_path: (string|number)[], modelknoop?: string}[]} [inlog] - elke waarde uit de inlog
 *   met haar eigen statische variabele (auth_bsn, auth_kvk); zonder deze lijst alleen auth_bsn op authPad
 * @property {{key: string, waarde: string, target_path: (string|number)[]}[]} [bijAfronden] - waarde bij afronden (logica-regel)
 * @property {string|null} [iotBijlagen]                 - informatieobjecttype (omschrijving) voor bestanden
 * @property {{veld: string, variable_key: string, target_path: (string|number)[]}[]} [envelop] - envelop van het objecttype; `type` staat ook onder vast en komt niet nog eens in de mapping
 * @property {string|null} [iotRapport]                  - informatieobjecttype (omschrijving) voor het inzendingsrapport
 */

/**
 * @typedef {Object} ZacRegistratie - route "zac-productaanvraag" (Objects API versie 1, sjabloon)
 * @property {"zac-productaanvraag"} route
 * @property {string} productaanvraagtype                - `type` in het object; in ZAC het productaanvraagtype
 * @property {string} rol                                - rolOmschrijvingGeneriek van de aanvrager (initiator)
 * @property {string} bronNaam                           - bron.naam in het object
 * @property {{variable_key: string, veld: string, modelknoop?: string}[]} inlog - per inlogwaarde de betrokkene (inpBsn, kvkNummer, vestigingsNummer)
 * @property {string|null} [iotBijlagen]
 * @property {string|null} [iotRapport]
 */

/** Gebruikersvariabele voor een vaste waarde, zoals Open Formulieren hem exporteert. */
const vasteVariabele = (formUrl, v) => ({
  form: formUrl,
  form_definition: null,
  name: v.key,
  key: v.key,
  source: "user_defined",
  service_fetch_configuration: null,
  prefill_plugin: "",
  prefill_attribute: "",
  prefill_identifier_role: "main",
  prefill_options: {},
  data_type: Array.isArray(v.waarde) ? "array" : typeof v.waarde === "boolean" ? "boolean" : typeof v.waarde === "number" ? "float" : "string",
  data_format: "",
  is_sensitive_data: false,
  initial_value: v.waarde,
});

/** De waarden uit de inlog in de mapping; zonder `inlog` (oudere aanroepers) alleen auth_bsn op authPad. */
const inlogMapping = (r) => r.inlog || (r.authPad ? [{ variable_key: "auth_bsn", target_path: r.authPad }] : []);

/** De envelopvelden die de mapping vult; het type is al een vaste waarde. */
const envelopMapping = (r) => (r.envelop || []).filter((e) => e.veld !== "type");

/** Registratieroute "zac-productaanvraag": een object dat ZAC als productaanvraag oppakt. */
export const ZAC_PRODUCTAANVRAAG = "zac-productaanvraag";

/**
 * Het content_json-sjabloon (Django-template) voor Productaanvraag-Dimpact, zoals
 * ZAC het leest (bron, type, aanvraaggegevens, betrokkenen, pdf, bijlagen). Per
 * inlogwaarde één tak in een if/elif-keten: wie met DigiD inlogt krijgt alleen de
 * inpBsn-betrokkene, wie met eHerkenning inlogt alleen de kvkNummer-betrokkene.
 * Een lege identificatie zou op het schema falen; het sjabloon laat hem weg, wat
 * de koppeling per variabele (versie 2) niet kan. aanvraaggegevens: zie
 * `zacAanvraaggegevens`. Naar het voorbeeld van AI-INRICHTEN (01-12) en het
 * voorbeeldformulier van ZAC.
 *
 * @param {any} r - ZacRegistratie
 * @param {{stap: string, key: string, type: string, multiple?: boolean}[]} [velden] - de componenten per stap;
 *   zonder velden de samenvatting van Open Formulieren ({% json_summary %})
 */
export function zacSjabloon(r, velden = null) {
  const takken = (r.inlog || []).map(
    (m, i) => `{% ${i === 0 ? "if" : "elif"} variables.${m.variable_key} %}    {"${m.veld}": "{{ variables.${m.variable_key} }}", "rolOmschrijvingGeneriek": "${r.rol}"}\n`
  );
  const betrokkenen = takken.length ? `"betrokkenen": [\n${takken.join("")}{% endif %}  ]` : `"betrokkenen": []`;
  const delen = [
    `"bron": {"naam": "${r.bronNaam}", "kenmerk": "{{ submission.public_reference }}"}`,
    `"type": "{{ productaanvraag_type }}"`,
    `"aanvraaggegevens": ${velden ? zacAanvraaggegevens(velden) : "{% json_summary %}"}`,
    `"taal": "nld"`,
    betrokkenen,
    ...(r.iotRapport ? [`"pdf": "{{ submission.pdf_url }}"`] : []),
    ...(r.iotBijlagen ? [`"bijlagen": {% uploaded_attachment_urls %}`] : []),
  ];
  return `{\n${delen.map((v) => `  ${v}`).join(",\n")}\n}`;
}

/**
 * De waarde van één component in het sjabloon (tags van Open Formulieren 4.0.7,
 * nagekeken door FUNDAMENT op ws 01-12):
 * - bestand: alleen de bestandsnaam (`originalName`); het document zelf gaat via
 *   de bijlagen. De hele upload-structuur (url, data, storage, …) hoort niet in
 *   aanvraaggegevens: in een BPMN-zaaktype worden dat procesvariabelen.
 *   Meer bestanden: een lijst van namen;
 * - datum en tijdstip: `as_json` gebruikt json.dumps zonder Django-encoder en
 *   faalt op date/datetime; daarom het `date`-filter (ISO), leeg → null;
 * - de rest: `{% as_json %}` (tekst met escaping, getal, boolean, null, object).
 * Een variabele die niet bestaat geeft "" (geen fout).
 */
function zacWaarde(v) {
  const pad = `variables.${v.key}`;
  if (v.type === "file") {
    return v.multiple
      ? `[{% for b in ${pad} %}{% as_json b.originalName %}{% if not forloop.last %}, {% endif %}{% endfor %}]`
      : `{% as_json ${pad}.0.originalName %}`;
  }
  if (v.type === "date") return `{% if ${pad} %}"{{ ${pad}|date:'Y-m-d' }}"{% else %}null{% endif %}`;
  if (v.type === "datetime") return `{% if ${pad} %}"{{ ${pad}|date:'c' }}"{% else %}null{% endif %}`;
  return `{% as_json ${pad} %}`;
}

/**
 * aanvraaggegevens per stap en per component, zoals {% json_summary %} het
 * groepeert (stap-slug → {key: waarde}); ZAC slaat de stappen plat
 * (ProductaanvraagService.extractAanvraaggegevens). Zelf opgebouwd in plaats van
 * json_summary, zodat een bestand alleen zijn naam meegeeft (FUNDAMENT 01-12).
 */
export function zacAanvraaggegevens(velden) {
  const perStap = new Map();
  for (const v of velden) perStap.set(v.stap, [...(perStap.get(v.stap) || []), v]);
  const stappen = [...perStap].map(
    ([stap, lijst]) => `    ${JSON.stringify(stap)}: {\n${lijst.map((v) => `      ${JSON.stringify(v.key)}: ${zacWaarde(v)}`).join(",\n")}\n    }`
  );
  return stappen.length ? `{\n${stappen.join(",\n")}\n  }` : "{}";
}

/** De registratie-backend voor ZAC: Objects API versie 1 met een sjabloon (content_json). */
const zacBackend = (r, velden) => ({
  key: "objects_api",
  name: "Open Object (productaanvraag voor ZAC)",
  backend: "objects_api",
  options: {
    version: 1,
    objects_api_group: "${OBJECTS_API_GROUP}",
    // Het objecttype bestaat al in de stack (geen artefact van ons): omgevingsgegevens, geen afhankelijkheid.
    objecttype: "${PRODUCTAANVRAAG_OBJECTTYPE}",
    objecttype_version: "${PRODUCTAANVRAAG_OBJECTTYPE_VERSION}",
    update_existing_object: false,
    auth_attribute_path: [],
    productaanvraag_type: r.productaanvraagtype,
    content_json: zacSjabloon(r, velden),
    upload_submission_csv: false,
    ...(r.iotBijlagen || r.iotRapport ? { catalogue: { domain: "${CATALOGUS_DOMEIN}", rsin: "${CATALOGUS_RSIN}" } } : {}),
    ...(r.iotBijlagen ? { iot_attachment: r.iotBijlagen } : {}),
    ...(r.iotRapport ? { iot_submission_report: r.iotRapport } : {}),
  },
});

/** De registratie-backend naar Open Object (Objects API, versie 2), of die voor ZAC. */
const objectsApiBackend = (r, velden) => (r.route === ZAC_PRODUCTAANVRAAG ? zacBackend(r, velden) : objectsApiBackendV2(r));

/** De registratie-backend naar Open Object (Objects API, versie 2): de GZAC-envelop. */
const objectsApiBackendV2 = (r) => ({
  key: "objects_api",
  name: "Open Object",
  backend: "objects_api",
  options: {
    version: 2,
    objects_api_group: "${OBJECTS_API_GROUP}",
    objecttype: `\${OBJECTTYPE_URL:${r.objecttype}}`,
    objecttype_version: `\${OBJECTTYPE_VERSION:${r.objecttype}}`,
    update_existing_object: false,
    auth_attribute_path: r.authPad || [],
    // Open Formulieren verwerkt de mapping in volgorde (glom Assign, missing=dict):
    // een indexpad werkt alleen in een lijst die al bestaat. Dus eerst de vaste
    // waarden met de lijst-aanzetten, dan de inlog en de componenten, die in de
    // items schrijven. auth_attribute_path schrijft zelf niets in het object
    // (alleen eigenaarschap bij update_existing_object): het BSN expliciet.
    variables_mapping: [
      ...r.vast.map((v) => ({ variable_key: v.key, target_path: v.target_path })),
      ...inlogMapping(r).map((m) => ({ variable_key: m.variable_key, target_path: m.target_path })),
      ...r.mapping,
      ...(r.uitOF || []),
      ...(r.bijAfronden || []).map((b) => ({ variable_key: b.key, target_path: b.target_path })),
      // Envelop (verzoek): BSN, document-url's van de bijlagen, rapport-url.
      ...envelopMapping(r).map((e) => ({ variable_key: e.variable_key, target_path: e.target_path })),
    ],
    // Zonder catalogus en informatieobjecttype registreert Open Formulieren een
    // bestand niet in de Documenten API en levert het "" als url (FUNDAMENT
    // 27-10). De catalogus verschilt per omgeving: plaatshouders.
    ...(r.iotBijlagen || r.iotRapport ? { catalogue: { domain: "${CATALOGUS_DOMEIN}", rsin: "${CATALOGUS_RSIN}" } } : {}),
    ...(r.iotBijlagen ? { iot_attachment: r.iotBijlagen } : {}),
    // Zonder informatieobjecttype voor het rapport blijft pdf_url leeg.
    ...(r.iotRapport ? { iot_submission_report: r.iotRapport } : {}),
  },
});

/**
 * @param {{elementen: any[]}} plan
 * @param {{uuidVoor: (deel: string) => string, ofRelease?: string, registratie?: Registratie|ZacRegistratie|null}} opties
 * @returns {{bestanden: Record<string, any>|null, paden: Map<string, string>, diagnostics: any[]}}
 */
export function planNaarOpenforms(plan, { uuidVoor, ofRelease = OF_RELEASE, registratie = null }) {
  const diagnostics = [];
  const paden = new Map();
  const formulieren = plan.elementen.filter((el) => el.type === "formulier");
  if (formulieren.length !== 1) {
    diagnostics.push({ severity: "error", code: "OFS-FORMULIER", message: `Verwacht precies één formulier-element, gevonden: ${formulieren.length}`, sourceId: null, path: null });
    return { bestanden: null, paden, diagnostics };
  }
  const formulier = formulieren[0];
  const slug = formulier.data?.slug || formulier.naam;
  const formUuid = uuidVoor("formulier");
  const formUrl = `${BASIS_URL}/forms/${formUuid}`;
  paden.set(formulier.sleutel, "/forms.json/0");

  const inloggen = Array.isArray(formulier.data?.inloggen) ? formulier.data.inloggen : [];
  const stappen = plan.elementen.filter((el) => el.type === "stap" && el.groep === formulier.sleutel);
  const keys = new Set();
  const definities = [];
  const formStappen = [];
  const stapVerwijzingen = [];
  // De componenten per stap, voor aanvraaggegevens in de ZAC-route.
  const zacVelden = [];
  stappen.forEach((stap, index) => {
    const stapSlug = stap.data?.slug || stap.naam;
    const stapUuid = uuidVoor(`stap:${stapSlug}`);
    const defUuid = uuidVoor(`definitie:${stapSlug}`);
    const defUrl = `${BASIS_URL}/form-definitions/${defUuid}`;
    const stapUrl = `${formUrl}/steps/${stapUuid}`;
    const components = [];
    for (const el of plan.elementen.filter((e) => e.type === "component" && e.groep === stap.sleutel)) {
      const c = component(el);
      if (keys.has(c.key)) {
        diagnostics.push({ severity: "error", code: "OFS-DUBBEL", message: `Component-key "${c.key}" komt twee keer voor in het formulier`, sourceId: el.sleutel, path: null });
        continue;
      }
      keys.add(c.key);
      paden.set(el.sleutel, `/formDefinitions.json/${index}/configuration/components/${components.length}`);
      components.push(c);
      zacVelden.push({ stap: stapSlug, key: c.key, type: c.type, multiple: c.multiple === true });
    }
    paden.set(stap.sleutel, `/formSteps.json/${index}`);
    const configuration = { display: "form", components };
    // Inloggen verplicht zit op de definitie; de eerste stap volstaat.
    const loginRequired = inloggen.length > 0 && index === 0;
    definities.push({
      url: defUrl,
      uuid: defUuid,
      name: stap.naam,
      internal_name: "",
      slug: stapSlug,
      configuration,
      login_required: loginRequired,
      is_reusable: false,
      translations: { nl: { name: stap.naam }, en: { name: "" } },
    });
    formStappen.push({
      uuid: stapUuid,
      index,
      slug: stapSlug,
      configuration,
      form_definition: defUrl,
      name: stap.naam,
      internal_name: "",
      url: stapUrl,
      is_applicable: true,
      login_required: loginRequired,
      is_reusable: false,
      literals: STAP_LITERALS,
      translations: STAP_VERTALINGEN,
    });
    stapVerwijzingen.push({ uuid: stapUuid, slug: stapSlug, form_definition: stap.naam, index, literals: STAP_LITERALS, url: stapUrl, is_applicable: true });
  });

  if (registratie?.route === ZAC_PRODUCTAANVRAAG) {
    // ZAC-route: alles staat in het sjabloon; het type is een eigen optie.
    const optiePad = (naam) => `/forms.json/0/registration_backends/0/options/${naam}`;
    paden.set("zac:type", optiePad("productaanvraag_type"));
    for (const m of registratie.inlog || []) paden.set(`zac:inlog:${m.variable_key}:${m.modelknoop ?? ""}`, optiePad("content_json"));
    paden.set("zac:sjabloon", optiePad("content_json"));
  } else if (registratie) {
    // Volgorde zoals objectsApiBackend: vaste waarden (lijst-aanzetten eerst), inlog, componenten, Open Formulieren.
    const mappingPad = (i) => `/forms.json/0/registration_backends/0/options/variables_mapping/${i}`;
    registratie.vast.forEach((v, i) => paden.set(`vast:${v.key}`, `/formVariables.json/${i}`));
    const inlogRegels = inlogMapping(registratie);
    const inlog = inlogRegels.length;
    inlogRegels.forEach((m, i) => paden.set(`auth:${m.variable_key}:${m.modelknoop ?? ""}`, mappingPad(registratie.vast.length + i)));
    registratie.mapping.forEach((m, i) => {
      if (!keys.has(m.variable_key)) diagnostics.push({ severity: "warning", code: "OFS-MAPPING", message: `Mapping voor onbekende component "${m.variable_key}"`, sourceId: null, path: null });
      paden.set(`mapping:${m.variable_key}`, mappingPad(registratie.vast.length + inlog + i));
    });
    const na = registratie.vast.length + inlog + registratie.mapping.length;
    (registratie.uitOF || []).forEach((m, i) => paden.set(`of:${m.variable_key}`, mappingPad(na + i)));
    const naOF = na + (registratie.uitOF || []).length;
    (registratie.bijAfronden || []).forEach((b, i) => paden.set(`afronden:${b.key}`, mappingPad(naOF + i)));
    const naAfronden = naOF + (registratie.bijAfronden || []).length;
    envelopMapping(registratie).forEach((e, i) => paden.set(`envelop:${e.veld}`, mappingPad(naAfronden + i)));
  }

  // Bij afronden: per waarde een logica-regel. 4.0.3 kent geen trigger_from_step;
  // Open Formulieren leidt de stap af uit de variabelen in de trigger. Dus een
  // trigger op een (bij voorkeur verplicht) component van de laatste stap; een
  // letterlijke `true` mag niet (500), de eerste operand moet een var zijn
  // (proef FUNDAMENT 27-10). Het moment is de laatste evaluatie bij afronden,
  // dus vlak vóór het indienen en niet bij een herkansing; minuutprecisie.
  const formLogic = [];
  const afrondVariabelen = [];
  if (registratie?.bijAfronden?.length) {
    const laatste = stappen[stappen.length - 1];
    const kandidaten = laatste ? plan.elementen.filter((e) => e.type === "component" && e.groep === laatste.sleutel) : [];
    const trigger = kandidaten.find((e) => e.data?.verplicht === true) || kandidaten[0];
    if (!trigger) {
      diagnostics.push({ severity: "error", code: "OFS-AFRONDEN", message: "Geen component op de laatste stap om de logica-regel bij afronden aan te hangen", sourceId: null, path: null });
    } else {
      const triggerKey = trigger.data?.key || trigger.naam;
      registratie.bijAfronden.forEach((b, i) => {
        afrondVariabelen.push({ ...vasteVariabele(formUrl, { key: b.key, waarde: null }), data_type: "datetime" });
        formLogic.push({
          uuid: uuidVoor(`logica:${b.key}`),
          form: formUrl,
          json_logic_trigger: { "!!": [{ var: triggerKey }] },
          description: `Bij afronden: ${b.key} = ${b.waarde}`,
          order: i,
          is_advanced: false,
          actions: [{ uuid: uuidVoor(`actie:${b.key}`), component: "", variable: b.key, form_step_uuid: null, action: { type: "variable", value: { var: b.waarde } } }],
        });
      });
    }
  }
  const forms = [
    {
      ...FORMULIER_STANDAARD,
      uuid: formUuid,
      name: formulier.naam,
      internal_name: slug,
      login_required: inloggen.length > 0,
      auth_backends: inloggen.map((backend) => ({ backend, options: {} })),
      slug,
      url: formUrl,
      registration_backends: registratie ? [objectsApiBackend(registratie, zacVelden)] : [],
      steps: stapVerwijzingen,
      translations: { nl: { ...VERTALING_LEEG, name: formulier.naam }, en: { ...VERTALING_LEEG } },
    },
  ];

  return {
    bestanden: {
      "_meta.json": { of_release: ofRelease },
      "formDefinitions.json": definities,
      "formLogic.json": formLogic,
      "formSteps.json": formStappen,
      "formVariables.json": registratie ? [...(registratie.vast || []).map((v) => vasteVariabele(formUrl, v)), ...afrondVariabelen] : [],
      "forms.json": forms,
    },
    paden,
    diagnostics,
  };
}

const VERTALING_LEEG = {
  name: "",
  submission_confirmation_template: "",
  begin_text: "",
  previous_text: "",
  change_text: "",
  confirm_text: "",
  introduction_page_content: "",
  explanation_template: "",
  help_dialog_content: "",
};

/** De standaardwaarden van een formulier, zoals Open Formulieren 4.0.3 ze exporteert. */
const FORMULIER_STANDAARD = {
  internal_remarks: "",
  translation_enabled: false,
  registration_backends: [],
  auto_login_authentication_backend: "",
  payment_required: false,
  payment_backend: "",
  payment_backend_options: {},
  price_variable_key: "",
  appointment_options: { supports_multiple_products: null },
  literals: { previous_text: LITERAL("Previous page"), begin_text: LITERAL("Begin form"), change_text: LITERAL("Change"), confirm_text: LITERAL("Confirm") },
  product: null,
  type: "regular",
  category: null,
  theme: null,
  show_progress_indicator: true,
  show_summary_progress: false,
  maintenance_mode: false,
  active: true,
  activate_on: null,
  deactivate_on: null,
  is_deleted: false,
  submission_confirmation_template: "",
  introduction_page_content: "",
  explanation_template: "",
  submission_allowed: "yes",
  submission_limit: null,
  submission_counter: 0,
  submission_limit_reached: false,
  suspension_allowed: true,
  ask_privacy_consent: "global_setting",
  ask_statement_of_truth: "global_setting",
  submissions_removal_options: {
    successful_submissions_removal_limit: null,
    successful_submissions_removal_method: "",
    incomplete_submissions_removal_limit: null,
    incomplete_submissions_removal_method: "",
    errored_submissions_removal_limit: null,
    errored_submissions_removal_method: "",
    all_submissions_removal_limit: null,
  },
  confirmation_email_template: null,
  send_confirmation_email: true,
  display_main_website_link: true,
  include_confirmation_page_content_in_pdf: true,
  required_fields_with_asterisk: true,
  communication_preferences_portal_url: "",
  resume_link_lifetime: 7,
  hide_non_applicable_steps: false,
  cosign_login_options: [],
  cosign_has_link_in_email: true,
  submission_statements_configuration: [
    { key: "privacyPolicyAccepted", label: "Yes, I have read the  and explicitly agree to the processing of my submitted information.", validate: { required: true }, type: "checkbox" },
    { key: "statementOfTruthAccepted", label: "I declare that I have filled out the form truthfully and have not omitted any information.", validate: { required: false }, type: "checkbox" },
  ],
  submission_report_download_link_title: "Download PDF",
  brp_personen_request_options: null,
  help_callout_page: { display: "never", content: "", image: null },
  help_dialog: { content: "", image: null },
};
