// @ts-check
/**
 * oas31 — het derde diagramprofiel (fase 5, vuurproef): OpenAPI 3.1 als
 * diagram. Schemas zijn elementen, verwijzingen zijn connectoren:
 *
 *   - api («api»): het info-object van het document (titel/versie/
 *     beschrijving/licentie/contact) — één element per spec.
 *   - server («server»): één servers-item; de element-naam is de url.
 *   - schema («schema», object): properties-compartiment met JSON-typen;
 *     `verplicht` spiegelt de OAS `required`-lijst. Properties dragen ook
 *     description/example/pattern/default; primitieve schemas (string met
 *     format, …) tonen hun type als weergave-regel, externe $ref-schemas
 *     (./bestand.json) hun verwijzing.
 *   - enum («enum»): string-schema met een vaste waardenlijst.
 *   - operatie («operation», bv. GET /personen): method/pad/summary/
 *     description/tag/deprecated als element-properties, plus bewerkbare
 *     parameters- en responses-compartimenten (alle statussen, ook 4xx/5xx).
 *   - $ref        → gestippelde pijl (property of operatie verwijst naar een
 *                   schema; de rolnaam is de property-naam).
 *   - allOf       → dichte pijl met driehoek (compositie-overerving in OAS).
 *   - items       → «items»-pijl (array-elementtype).
 *   - servers     → pijl van de api naar zijn servers.
 *
 * Vuurproef-doel: een domein dat géén UML is op dezelfde motor, zonder core-
 * of shell-wijziging. Bewust nog niet: securitySchemes/headers/links als
 * eigen elementen (pass-through via meta), YAML-import/-export (serialisatie
 * is een eigen fase — vgl. canoniek-uml fase 4).
 */
import { startNaam } from "../../diagramcore/types/startNaam.js";
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { registreerHandlerInfo } from "../../diagramcore/types/handlerCatalogus.js";

// P02: benoem de OAS-resolvers voor de handler-catalogus (PE-weergave).
registreerHandlerInfo("resolver", "json-type", {
  naam: "JSON-typen",
  beschrijving: "Vaste lijst JSON-primitieven, eventueel met format (string «date», …).",
});
registreerHandlerInfo("resolver", "schema-ref", {
  naam: "Schemas ($ref)",
  beschrijving: "Alle getekende schemas/enums als $ref-doel voor een property.",
});

export const OAS31_ID = "oas31";

/** Kandidaat-types voor properties: JSON-primitieven of een schema-$ref. */
const TYPE_REFS = ["json-type", "schema-ref"];

/** @type {import("../../diagramcore/types/schema.js").FieldType[]} */
const fieldTypes = [
  {
    id: "property",
    viewer: "naam-type",
    properties: [
      { key: "naam", datatype: "string", verplicht: true },
      { key: "typeLabel", label: "type", referenceTypes: TYPE_REFS },
      { key: "verplicht", label: "required", datatype: "boolean" },
      { key: "beschrijving", label: "description", datatype: "tekst" },
      { key: "voorbeeld", label: "example", datatype: "string" },
      { key: "patroon", label: "pattern", datatype: "string" },
      { key: "standaard", label: "default", datatype: "string" },
    ],
  },
  {
    // Parameter van een operatie (query/path/header/cookie); `in` en de
    // description leven in de inspector, de node toont naam + type.
    id: "parameter",
    viewer: "naam-type",
    properties: [
      { key: "naam", datatype: "string", verplicht: true },
      { key: "in", label: "in (query/path/header/cookie)", datatype: "string" },
      { key: "typeLabel", label: "type", referenceTypes: TYPE_REFS },
      { key: "verplicht", label: "required", datatype: "boolean" },
      { key: "beschrijving", label: "description", datatype: "tekst" },
    ],
  },
  {
    // Response-regel van een operatie: statuscode + (schema)type + tekst.
    id: "response",
    viewer: "naam-type",
    properties: [
      { key: "naam", label: "status (200/400/…)", datatype: "string", verplicht: true },
      { key: "typeLabel", label: "schema", referenceTypes: TYPE_REFS },
      { key: "beschrijving", label: "description", datatype: "tekst" },
    ],
  },
  {
    id: "literal",
    viewer: "waarde",
    properties: [{ key: "naam", label: "waarde", datatype: "string", verplicht: true }],
  },
];

const KLEUR_VELD = { key: "kleur", datatype: "colour" };
const SCHEMAS = ["schema", "enum"];

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
const elementTypes = [
  {
    // Het info-object van het document: één element per spec; de element-
    // naam is de titel, versie/licentie verschijnen als weergave-regels.
    id: "api",
    label: "API (info)",
    lidwoord: "de",
    kort: "API",
    stereotype: "«api»",
    shape: "class-box",
    kleur: "#ede9fe",
    icoon: "interface",
    randDikte: 3,
    properties: [
      KLEUR_VELD,
      // De OAS-dialectversie van het document (3.0.x of 3.1.x): bepaalt hoe
      // de export serialiseert (nullable vs. type-arrays, $ref-siblings).
      { key: "oasVersie", label: "oas-version (3.0.x / 3.1.x)", datatype: "string" },
      { key: "versie", label: "version", datatype: "string" },
      { key: "beschrijving", label: "description", datatype: "tekst" },
      { key: "licentie", label: "license", datatype: "string" },
      { key: "contact", label: "contact (naam · e-mail · url)", datatype: "string" },
    ],
    compartments: [
      { id: "api-info", label: null, fieldType: "literal", alleenWeergave: true, verbergInInspector: true },
    ],
    hooks: {
      extraCompartimenten: (element) => {
        const d = element.data || {};
        const regels = [
          d.oasVersie ? `openapi ${d.oasVersie}` : null,
          d.versie ? `v${d.versie}` : null,
          d.licentie || null,
        ].filter(Boolean);
        return regels.length
          ? [{ compartmentType: "api-info", velden: regels.map((r) => ({ naam: r, fieldType: "literal" })) }]
          : [];
      },
    },
  },
  {
    // Eén servers-item; de element-naam is de url.
    id: "server",
    label: "Server",
    lidwoord: "de",
    kort: "SRV",
    stereotype: "«server»",
    shape: "class-box",
    kleur: "#fae8ff",
    icoon: "package",
    properties: [KLEUR_VELD, { key: "beschrijving", label: "description", datatype: "tekst" }],
  },
  {
    id: "schema",
    label: "Schema (object)",
    lidwoord: "het",
    kort: "SCH",
    stereotype: "«schema»",
    shape: "class-box",
    kleur: "#d1fae5",
    icoon: "schema",
    properties: [
      KLEUR_VELD,
      { key: "beschrijving", label: "description", datatype: "tekst" },
      // Primitieve schemas (TraceID: string «uuid», …) hebben géén
      // properties maar wel een type; externe $ref-schemas alleen een
      // verwijzing naar een ander bestand/URL.
      { key: "typeLabel", label: "type (primitief schema)", referenceTypes: ["json-type"] },
      { key: "voorbeeld", label: "example", datatype: "string" },
      { key: "patroon", label: "pattern", datatype: "string" },
      { key: "externRef", label: "$ref (extern bestand/URL)", datatype: "string" },
    ],
    compartments: [
      { id: "properties", label: null, fieldType: "property" },
      { id: "typering", label: null, fieldType: "literal", alleenWeergave: true, verbergInInspector: true },
    ],
    hooks: {
      // Weergave-regels voor wat niet in properties past: het primitieve
      // type en/of de externe verwijzing.
      extraCompartimenten: (element) => {
        const d = element.data || {};
        const regels = [];
        if (d.typeLabel) regels.push(`: ${d.typeLabel}`);
        if (d.externRef) regels.push(`→ ${d.externRef}`);
        return regels.length
          ? [{ compartmentType: "typering", velden: regels.map((r) => ({ naam: r, fieldType: "literal" })) }]
          : [];
      },
    },
  },
  {
    id: "enum",
    label: "Enum",
    lidwoord: "de",
    kort: "ENUM",
    stereotype: "«enum»",
    shape: "class-box",
    kleur: "#fef3c7",
    icoon: "enumeratie",
    properties: [KLEUR_VELD, { key: "beschrijving", label: "description", datatype: "tekst" }],
    compartments: [{ id: "waarden", label: null, fieldType: "literal" }],
  },
  {
    id: "operatie",
    label: "Operatie",
    lidwoord: "de",
    kort: "OP",
    stereotype: "«operation»",
    shape: "class-box",
    kleur: "#e0f2fe",
    icoon: "operatie",
    properties: [
      KLEUR_VELD,
      { key: "method", label: "method (GET/POST/…)", datatype: "string" },
      { key: "pad", label: "pad (/personen/{id})", datatype: "string" },
      { key: "samenvatting", label: "summary", datatype: "tekst" },
      { key: "beschrijving", label: "description", datatype: "tekst" },
      { key: "tag", label: "tag", datatype: "string" },
      { key: "verouderd", label: "deprecated", datatype: "boolean" },
    ],
    // Bewerkbare parameters- en responses-compartimenten, plus de live
    // signatuur "GET /personen/{id}" uit de properties (zelfde patroon als
    // de gegevenstype-validatie).
    compartments: [
      { id: "parameters", label: "parameters", fieldType: "parameter" },
      { id: "responses", label: "responses", fieldType: "response" },
      { id: "signatuur", label: null, fieldType: "literal", alleenWeergave: true, verbergInInspector: true },
    ],
    hooks: {
      extraCompartimenten: (element) => {
        const d = element.data || {};
        const regel = [d.method, d.pad].filter(Boolean).join(" ");
        return regel
          ? [{ compartmentType: "signatuur", velden: [{ naam: regel, fieldType: "literal" }] }]
          : [];
      },
    },
  },
  {
    id: "notitie",
    label: "Notitie",
    lidwoord: "de",
    kort: "NOT",
    shape: "note",
    icoon: "notitie",
    handleStijl: "onzichtbaar",
    properties: [{ key: "tekst", datatype: "tekst" }, KLEUR_VELD],
  },
  {
    id: "boundary",
    label: "Kader",
    lidwoord: "het",
    kort: "KADER",
    shape: "boundary",
    icoon: "kader",
    achtergrond: true,
    handleStijl: "onzichtbaar",
    properties: [
      { key: "kleur", label: "rand", datatype: "colour" },
      { key: "achtergrondKleur", label: "achtergrond", datatype: "colour" },
    ],
  },

  // ── Connectoren ────────────────────────────────────────────────────────
  {
    // $ref: een property (rolnaam) of operatie verwijst naar een schema.
    id: "ref",
    label: "$ref",
    kort: "$ref",
    shape: "edge",
    icoon: "verwijzing",
    isConnector: true,
    bron: { elementTypes: ["schema", "operatie"] },
    doel: { elementTypes: SCHEMAS },
    edgePresentatie: { lijn: "dash-6-3", kleur: "#059669", markerEnd: "pijl-open" },
    properties: [{ key: "rolnaam", label: "property (rolnaam)", datatype: "string" }],
    hooks: {
      edgeLabels: (conn) => {
        const kaal = [{ zijde: "midden", delen: [{ tekst: "«$ref»", soort: "constraint", kleur: "#059669" }] }];
        if (conn.data?.rolnaam) {
          kaal.push({ zijde: "bron", delen: [{ tekst: conn.data.rolnaam, soort: "rolnaam" }] });
        }
        return { bron: [], doel: [], kaal };
      },
    },
  },
  {
    // allOf: compositie-overerving — subtype-schema erft het supertype.
    id: "allOf",
    label: "allOf",
    kort: "▷ allOf",
    shape: "edge",
    icoon: "samenvoeging",
    isConnector: true,
    bron: { elementTypes: ["schema"] },
    doel: { elementTypes: ["schema"] },
    edgePresentatie: {
      lijn: "solid",
      kleur: "#0d9488",
      markerEnd: "driehoek",
      labels: [{ zijde: "midden", delen: [{ tekst: "«allOf»", soort: "constraint", kleur: "#0d9488" }] }],
    },
  },
  {
    // items: het elementtype van een array-property.
    id: "items",
    label: "items (array)",
    kort: "[ ]",
    shape: "edge",
    icoon: "reeks",
    isConnector: true,
    bron: { elementTypes: ["schema"] },
    doel: { elementTypes: SCHEMAS },
    edgePresentatie: {
      lijn: "dash-4-3",
      kleur: "#0284c7",
      markerEnd: "pijl-open",
      labels: [{ zijde: "midden", delen: [{ tekst: "«items»", soort: "constraint", kleur: "#0284c7" }] }],
    },
    properties: [{ key: "rolnaam", label: "property (rolnaam)", datatype: "string" }],
    hooks: {
      edgeLabels: (conn) =>
        conn.data?.rolnaam
          ? { bron: [], doel: [], kaal: [{ zijde: "bron", delen: [{ tekst: conn.data.rolnaam, soort: "rolnaam" }] }] }
          : { bron: [], doel: [], kaal: [] },
    },
  },
  {
    // oneOf/anyOf: variant-verwijzingen (discriminator-achtige structuren).
    id: "oneOf",
    label: "oneOf",
    kort: "1..1",
    shape: "edge",
    icoon: "keuze-een",
    isConnector: true,
    bron: { elementTypes: ["schema"] },
    doel: { elementTypes: SCHEMAS },
    edgePresentatie: {
      lijn: "dash-4-4",
      kleur: "#d946ef",
      markerEnd: "pijl-open",
      labels: [{ zijde: "midden", delen: [{ tekst: "«oneOf»", soort: "constraint", kleur: "#d946ef" }] }],
    },
  },
  {
    id: "anyOf",
    label: "anyOf",
    kort: "0..n",
    shape: "edge",
    icoon: "keuze-elk",
    isConnector: true,
    bron: { elementTypes: ["schema"] },
    doel: { elementTypes: SCHEMAS },
    edgePresentatie: {
      lijn: "dash-4-4",
      kleur: "#f59e0b",
      markerEnd: "pijl-open",
      labels: [{ zijde: "midden", delen: [{ tekst: "«anyOf»", soort: "constraint", kleur: "#f59e0b" }] }],
    },
  },
  {
    // servers: de api wijst naar zijn servers (één edge per servers-item).
    // NB: label ≠ "server" — de PE-terugvertaling slugificeert labels naar
    // ids en zou anders botsen met het server-élement.
    id: "servers",
    label: "servers",
    kort: "srv",
    shape: "edge",
    icoon: "dependency",
    isConnector: true,
    bron: { elementTypes: ["api"] },
    doel: { elementTypes: ["server"] },
    edgePresentatie: {
      lijn: "solid",
      kleur: "#7c3aed",
      markerEnd: "pijl-open",
      labels: [{ zijde: "midden", delen: [{ tekst: "«server»", soort: "constraint", kleur: "#7c3aed" }] }],
    },
  },
];

function elementKandidaten(elements, filter, icoon, groep) {
  return Object.values(elements || {})
    .filter((el) => el.naam && filter(el))
    .map((el) => ({ waarde: el.naam, label: el.naam, icoon, groep, pad: [] }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** @type {Record<string, import("../../diagramcore/types/schema.js").ReferenceResolver>} */
const referenceResolvers = {
  "json-type": () =>
    [
      "string",
      "integer",
      "number",
      "boolean",
      "array",
      "object",
      "string «date»",
      "string «date-time»",
      "string «uuid»",
      "string «email»",
      "string «uri»",
      "string «binary»",
      "integer «int32»",
      "integer «int64»",
      "number «float»",
      "number «double»",
    ].map((t) => ({ waarde: t, label: t, groep: "JSON-typen", pad: [] })),
  "schema-ref": ({ elements }) =>
    elementKandidaten(elements, (el) => SCHEMAS.includes(el.elementType), "▣", "Schemas ($ref)"),
};

/** @type {import("../../diagramcore/types/schema.js").ReferenceType[]} */
const referenceTypes = [
  { id: "json-type", label: "JSON-type (evt. met format)" },
  { id: "schema-ref", label: "Schema ($ref)" },
];

/** Geschatte maat van een blok, uit zijn inhoud: de layout moet weten hoe hoog een operatie met
 *  twintig parameters is, anders liggen de blokken over elkaar. Gemeten aan de tekenaar
 *  (regel 20, kop 46, padregel 34); een schatting, geen meting. */
export function oasSchatMaat(el) {
  const t = el?.elementType;
  if (t === "api" || t === "server") return { w: 260, h: 110 };
  const vakken = (el?.compartimenten || []).filter((c) => (c.velden || []).length);
  const velden = vakken.flatMap((c) => c.velden);
  const breedste = Math.max(0, ...velden.map((v) => (v.naam || "").length + String(v.data?.typeLabel || "").length + 2));
  const w = Math.round(Math.max(222, 24 + 7.2 * breedste, 40 + 9 * (el?.naam || "").length));
  const h = t === "operatie"
    ? 46 + 34 + vakken.reduce((som, c) => som + 30 + 20 * c.velden.length, 0)
    : 46 + 16 + 20 * Math.max(1, velden.length);
  return { w, h };
}

/** Rang van een operatie binnen haar resource: create, retrieve, list, update, partial update,
 *  destroy. Een pad dat op een parameter eindigt (`/x/{id}`) is één exemplaar, anders de lijst. */
function crudRang(el) {
  const m = (el?.data?.method || "").toLowerCase();
  const exemplaar = /\}\/?$/.test(el?.data?.pad || "");
  if (m === "post" && !exemplaar) return 0;
  if (m === "get") return exemplaar ? 1 : 2;
  return { put: 3, patch: 4, delete: 5 }[m] ?? 6;
}

/**
 * Gedeelde layout (auto-layout én import-plaatsing), per resource een blok onder elkaar:
 *
 *   create   retrieve   list   update   partial update   destroy      ← onderkanten op één lijn
 *                     PaginatedXList                                   ← wat alleen een operatie gebruikt
 *        X        [ gedeeld door X en PatchedX ]        PatchedX
 *                 wat daaronder hangt, per $ref-stap een rij
 *
 * Een resource is een tag, of zonder tag het eerste padsegment. Het hoofdschema X is het schema
 * waar de meeste operaties van de resource naar verwijzen; PatchedX is het schema dat alleen de
 * PATCH-operatie gebruikt. Zonder PatchedX staat X midden onder de operaties. De api en zijn
 * servers staan bovenaan; wat nergens aan hangt onderaan. De maten zijn geschat (`oasSchatMaat`).
 *
 * @param {{ids: string[], elements: Record<string, any>, edges: {source: string, target: string}[], perRij?: number}} opties
 * @returns {Record<string, {x: number, y: number}>} posities per element-id
 */
export function oasRijenPosities({ ids, elements, edges, perRij = 5 }) {
  const X0 = 80, TUSSEN = 60, KOLOM = 150, RIJ = 90, BLOK = 140;
  const idSet = new Set(ids);
  const uitgaand = new Map(), inkomend = new Map();
  for (const e of edges || []) {
    if (!idSet.has(e.source) || !idSet.has(e.target) || e.source === e.target) continue;
    (uitgaand.get(e.source) || uitgaand.set(e.source, []).get(e.source)).push(e.target);
    (inkomend.get(e.target) || inkomend.set(e.target, []).get(e.target)).push(e.source);
  }
  const el = (id) => elements?.[id];
  const maat = new Map(ids.map((id) => [id, oasSchatMaat(el(id))]));
  const naam = (id) => el(id)?.naam || id;
  const posities = {};
  const midden = (id) => posities[id].x + maat.get(id).w / 2;
  const onder = (lijst) => Math.max(...lijst.map((id) => posities[id].y + maat.get(id).h));

  /** Een rij op hoogte `y`: elk blok zo dicht mogelijk bij zijn gewenste midden, zonder overlap. */
  const zetRij = (lijst, y, wens) => {
    const gesorteerd = [...lijst].sort((a, b) => wens(a) - wens(b) || naam(a).localeCompare(naam(b)));
    let vrij = X0;
    for (const id of gesorteerd) {
      const w = maat.get(id).w;
      const x = Math.max(vrij, Math.round((Number.isFinite(wens(id)) ? wens(id) : vrij + w / 2) - w / 2));
      posities[id] = { x, y };
      vrij = x + w + TUSSEN;
    }
  };
  const zwaartepunt = (id) => {
    const xs = (inkomend.get(id) || []).filter((o) => posities[o]).map(midden);
    return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : Infinity;
  };

  let y = 60;
  // De api en zijn servers bovenaan: api eerst, dan de servers op url.
  const kop = ids.filter((id) => ["api", "server"].includes(el(id)?.elementType))
    .sort((a, b) => (el(a).elementType === "api" ? 0 : 1) - (el(b).elementType === "api" ? 0 : 1) || naam(a).localeCompare(naam(b)));
  if (kop.length) {
    let x = X0;
    for (const id of kop) { posities[id] = { x, y }; x += maat.get(id).w + KOLOM; }
    y = onder(kop) + BLOK;
  }

  const perResource = new Map();
  for (const id of ids) {
    if (el(id)?.elementType !== "operatie") continue;
    const d = el(id).data || {};
    const sleutel = d.tag || (d.pad || "").split("/").filter(Boolean)[0] || "overig";
    (perResource.get(sleutel) || perResource.set(sleutel, []).get(sleutel)).push(id);
  }
  for (const sleutel of [...perResource.keys()].sort((a, b) => a.localeCompare(b))) {
    const ops = perResource.get(sleutel).sort((a, b) => crudRang(el(a)) - crudRang(el(b)) || (el(a).data?.pad || a).localeCompare(el(b).data?.pad || b));
    // De operaties op een rij, met de onderkanten op één lijn: de lijnen vertrekken van één hoogte.
    const hoogste = Math.max(...ops.map((id) => maat.get(id).h));
    let x = X0;
    for (const id of ops) { posities[id] = { x, y: y + hoogste - maat.get(id).h }; x += maat.get(id).w + TUSSEN; }
    const opsMidden = (X0 + x - TUSSEN) / 2;
    y += hoogste + RIJ;

    const opSet = new Set(ops);
    const direct = [...new Set(ops.flatMap((id) => uitgaand.get(id) || []))].filter((id) => !posities[id]);
    const vanOps = (id) => (inkomend.get(id) || []).filter((o) => opSet.has(o));
    const hoofd = [...direct].sort((a, b) => new Set(vanOps(b)).size - new Set(vanOps(a)).size || naam(a).length - naam(b).length || naam(a).localeCompare(naam(b)))[0];
    const patched = direct.find((id) => id !== hoofd && vanOps(id).length && vanOps(id).every((o) => (el(o).data?.method || "").toLowerCase() === "patch"));
    // Wat alleen een operatie gebruikt (de gepagineerde lijst, een eigen request-schema): eronder.
    const tussen = direct.filter((id) => id !== hoofd && id !== patched);
    if (tussen.length) { zetRij(tussen, y, zwaartepunt); y = onder(tussen) + RIJ; }

    let rand = [];
    if (hoofd && patched) {
      const doelen = (id) => new Set(uitgaand.get(id) || []);
      const gedeeld = [...doelen(hoofd)].filter((id) => doelen(patched).has(id) && !posities[id]).sort((a, b) => naam(a).localeCompare(naam(b)));
      const wG = Math.max(0, ...gedeeld.map((id) => maat.get(id).w));
      // X onder de operaties die hem gebruiken (zonder de PATCH), PatchedX onder de PATCH; het
      // gedeelde ertussen. Zo lopen de lijnen naar X niet door PatchedX en omgekeerd.
      const gebruikers = vanOps(hoofd).filter((o) => !vanOps(patched).includes(o));
      const wensX = gebruikers.length ? gebruikers.map(midden).reduce((a, b) => a + b, 0) / gebruikers.length : opsMidden;
      let px = Math.max(X0, Math.round(wensX - maat.get(hoofd).w / 2));
      posities[hoofd] = { x: px, y };
      px += maat.get(hoofd).w + KOLOM;
      let gy = y;
      for (const id of gedeeld) { posities[id] = { x: px + Math.round((wG - maat.get(id).w) / 2), y: gy }; gy += maat.get(id).h + 40; }
      if (gedeeld.length) px += wG + KOLOM;
      const wensP = vanOps(patched).map(midden).reduce((a, b) => a + b, 0) / vanOps(patched).length;
      posities[patched] = { x: Math.max(px, Math.round(wensP - maat.get(patched).w / 2)), y };
      rand = [hoofd, ...gedeeld, patched];
    } else if (hoofd) {
      posities[hoofd] = { x: Math.max(X0, Math.round(opsMidden - maat.get(hoofd).w / 2)), y };
      rand = [hoofd];
    }
    const blok = [...ops, ...tussen, ...rand];
    rand = [...tussen, ...rand];
    // Wat eronder hangt: per $ref-stap een rij, onder zijn ouders.
    while (rand.length) {
      const volgende = [...new Set(rand.flatMap((id) => uitgaand.get(id) || []))].filter((id) => !posities[id]);
      if (!volgende.length) break;
      zetRij(volgende, onder(blok) + RIJ, zwaartepunt);
      blok.push(...volgende);
      rand = volgende;
    }
    y = onder(blok) + BLOK;
  }
  // Wat nergens aan hangt: onderaan, in rijen.
  const rest = ids.filter((id) => !posities[id]).sort((a, b) => naam(a).localeCompare(naam(b)));
  for (let i = 0; i < rest.length; i += perRij) {
    const rij = rest.slice(i, i + perRij);
    zetRij(rij, y, () => Infinity);
    y = onder(rij) + RIJ;
  }
  return posities;
}

export const oas31DiagramType = {
  id: OAS31_ID,
  label: "OpenAPI 3.1",
  style: "uml-klassiek",
  // Connectoren hechten aan de omtrek i.p.v. aan vier handles: dozen
  // dragen vaak veel lijnen, en die moeten kunnen uitwaaieren.
  randAanhechting: "zwevend",
  // Boomordening in de elementen-browser: operatie → ($ref) → schema → ….
  hierarchie: "ref",
  fieldTypes,
  elementTypes,
  referenceTypes,
  referenceResolvers,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
    { id: "auto-layout", label: "Auto-layout", acties: "layouts" },
  ],
  /** De OAS-layout per resource (CRUD-recept): zie `oasRijenPosities`. */
  layouts: [
    {
      id: "oas-lagen",
      label: "Auto-layout",
      run: ({ flowNodes, flowEdges, elements }) =>
        oasRijenPosities({
          ids: flowNodes.filter((n) => !n.hidden).map((n) => n.id),
          elements,
          edges: flowEdges || [],
        }),
    },
  ],
};

let _teller = 0;

/** Nieuw (niet-connector-)element van het gegeven type. */
export function maakElement(elementTypeId) {
  const et = elementTypes.find((t) => t.id === elementTypeId);
  if (!et || et.isConnector) return null;
  _teller += 1;
  const element = {
    id: `oas_${Date.now()}_${_teller}`,
    naam: startNaam(et),
    elementType: et.id,
    compartimenten: [],
    data: {},
  };
  if (et.id === "operatie") {
    element.naam = "nieuweOperatie";
    element.data.method = "GET";
    element.data.pad = "/";
  }
  if (et.id === "api") {
    element.naam = "Nieuwe API";
    element.data.versie = "1.0";
    element.data.oasVersie = "3.1.0";
  }
  if (et.id === "server") {
    element.naam = "https://voorbeeld.nl/api/v1";
  }
  if (et.id === "notitie") {
    element.naam = "";
    element.data.tekst = "";
  }
  return element;
}

/**
 * OperatieResolver-facet (ontwerp "Sequence hermetisch" §2): OAS-operations
 * als operaties. Een «operation»-element biedt zichzelf aan ("GET /pad");
 * elk ander element (bv. een schema of api-kader) biedt de operations aan
 * die er via een connector aan hangen.
 */
export function operatiesVan(element, elements) {
  const maak = (el) => ({
    id: el.id,
    naam: el.naam || `${el.data?.method || ""} ${el.data?.pad || ""}`.trim() || el.id,
  });
  if (!element) return [];
  if (element.elementType === "operatie") return [maak(element)];
  const buren = new Set();
  for (const el of Object.values(elements || {})) {
    if (!el.source || !el.target) continue;
    if (el.source === element.id) buren.add(el.target);
    if (el.target === element.id) buren.add(el.source);
  }
  return [...buren]
    .map((id) => elements[id])
    .filter((el) => el?.elementType === "operatie")
    .map(maak);
}

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerOas31() {
  if (!getDiagramType(OAS31_ID)) {
    registreerDiagramType(oas31DiagramType);
  }
}
