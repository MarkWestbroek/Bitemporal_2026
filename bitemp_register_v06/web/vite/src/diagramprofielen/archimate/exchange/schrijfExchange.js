// @ts-check
/**
 * schrijfExchange — **schrijver** voor het ArchiMate Model Exchange File Format
 * (The Open Group, 3.x): het core-model van het ArchiMate-profiel → één
 * `<model>` met elementen, relaties, property definitions en views. De
 * terugweg van `parseExchange.js` + `naarCoreModel.js`; samen de rondreis
 * Omnium ↔ Archi / BiZZdesign / Sparx EA (exit-garantie, 02-12).
 *
 * Wat meegaat:
 * - elementen en relaties (alle elf relatietypen, And/Or-junction, accessType,
 *   influence-modifier), met naam en beschrijving (`documentation`);
 * - wat een eerdere import bewaarde in `data.exchange`: de oorspronkelijke
 *   identifier, meertalige namen en de properties (met hun definities);
 * - per diagram een view: een node per voorkomen (positie, maat, vulkleur),
 *   een connection per zichtbare relatie (met knikpunten als bendpoints),
 *   notities als Label, kaders als Container, notitielijnen als kale lijn.
 *
 * - nesting in de view (03-12): een node die geheel binnen een andere ligt,
 *   staat in het bestand in die node; coördinaten blijven absoluut;
 * - mappen (`organizations`, 03-12): een view in de map van het project
 *   (`mapVan`), een element in de map uit een eerdere import (`exchange.map`)
 *   en anders in de map van het project.
 *
 * Wat niet meegaat (elk met een melding):
 * - elementtypen die ArchiMate niet kent (uit het superprofiel, bv. een
 *   constraint-annotatie of een diagramverwijzing);
 * - lijnstijlen.
 *
 * Coördinaten zijn in het formaat niet-negatieve gehele getallen: een view met
 * negatieve posities schuift als geheel op (zoals Archi dat doet).
 *
 * Puur: geen DOM nodig, de uitvoer is tekst.
 */
import { ELEMENT_TYPE_MAPPING } from "./typeMapping.js";
import { kiesTaalwaarde } from "./naarCoreModel.js";

export const EXCHANGE_NAMESPACE = "http://www.opengroup.org/xsd/archimate/3.0/";
const XSI = "http://www.w3.org/2001/XMLSchema-instance";
const SCHEMA_LOCATION = `${EXCHANGE_NAMESPACE} http://www.opengroup.org/xsd/archimate/3.1/archimate3_Diagram.xsd`;

/** Omnium-elementtype → Exchange-type (junction apart: And/Or volgt uit `data.soort`). */
const ELEMENT_NAAR_EXCHANGE = Object.fromEntries(
  Object.entries(ELEMENT_TYPE_MAPPING)
    .filter(([, eigen]) => eigen !== "junction")
    .map(([exchange, eigen]) => [eigen, exchange])
);

/** Omnium-relatietype → Exchange-type (de korte 3.x-namen). */
export const RELATIE_NAAR_EXCHANGE = Object.freeze({
  compositie: "Composition",
  aggregatie: "Aggregation",
  toewijzing: "Assignment",
  realisatie: "Realization",
  bediening: "Serving",
  toegang: "Access",
  beinvloeding: "Influence",
  trigger: "Triggering",
  stroom: "Flow",
  specialisatie: "Specialization",
  associatie: "Association",
});

const TOEGANG = { r: "Read", w: "Write", rw: "ReadWrite" };
const STANDAARD_MAAT = { width: 160, height: 60 };
const JUNCTION_MAAT = { width: 14, height: 14 };

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attrs = (obj) =>
  Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join("");

/** Het Exchange-type van een element (of null als ArchiMate het niet kent). */
export function exchangeTypeVan(element) {
  if (element?.elementType === "junction") return element.data?.soort === "of" ? "OrJunction" : "AndJunction";
  return ELEMENT_NAAR_EXCHANGE[element?.elementType] || null;
}

/** Deelt identifiers uit die geldige en unieke xs:ID's zijn (NCName). */
function idUitdeler() {
  const bezet = new Set();
  return (wens, voorvoegsel = "id-") => {
    let basis = String(wens || "");
    if (!/^[A-Za-z_][\w.-]*$/.test(basis)) basis = `${voorvoegsel}${basis.replace(/[^\w.-]+/g, "_")}`;
    let id = basis;
    for (let i = 2; bezet.has(id); i++) id = `${basis}-${i}`;
    bezet.add(id);
    return id;
  };
}

/**
 * Naam of beschrijving als langStrings. De meertalige bron van een eerdere
 * import gaat ongewijzigd mee zolang de zichtbare waarde er nog uit volgt; is
 * de tekst in Omnium aangepast, dan telt die (in de exporttaal).
 */
function langRegels(tag, huidig, bron, taal, inspring) {
  const lijst = (bron || []).filter((item) => item?.value);
  if (lijst.length && kiesTaalwaarde(lijst, taal, "") === huidig) {
    return lijst.map((item) => `${inspring}<${tag}${attrs({ "xml:lang": item.lang })}>${esc(item.value)}</${tag}>`);
  }
  return huidig ? [`${inspring}<${tag}${attrs({ "xml:lang": taal })}>${esc(huidig)}</${tag}>`] : [];
}

function kleurRegel(hex, inspring) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ""));
  if (!m) return [];
  const [r, g, b] = m.slice(1).map((deel) => parseInt(deel, 16));
  return [`${inspring}<style><fillColor${attrs({ r, g, b })} /></style>`];
}

/**
 * @param {{elements: Record<string, any>, diagrams?: Record<string, any>}} model - core-model van het ArchiMate-profiel
 * @param {{naam?: string, identifier?: string, taal?: string, nesting?: boolean, mapVan?: (soort: "element"|"diagram", id: string) => string[]|null}} [opties]
 *   `nesting: false` schrijft alle nodes naast elkaar; `mapVan` geeft het pad van mapnamen waarin een
 *   element, relatie of diagram staat (null = volgens de eerdere import, of geen map)
 * @returns {{xml: string, diagnostics: any[], stats: {elementen: number, relaties: number, views: number, overgeslagen: number}}}
 */
export function naarExchangeXml(model, opties = {}) {
  const taal = opties.taal || "nl";
  const elements = model?.elements || {};
  const diagnostics = [];
  const meld = (severity, code, message, sourceId = null) => diagnostics.push({ severity, code, message, sourceId, path: null });
  const nieuwId = idUitdeler();
  const modelId = nieuwId(opties.identifier || "model", "model-");

  // ── Property definitions (uit een eerdere import) ──
  const definities = new Map();
  const propertyRegels = (el, inspring) => {
    const props = (el.data?.exchange?.properties || []).filter((p) => (p.waarden || []).some((w) => w?.value));
    if (!props.length) return [];
    const r = [`${inspring}<properties>`];
    for (const p of props) {
      if (!definities.has(p.definitionId)) definities.set(p.definitionId, { id: nieuwId(p.definitionId, "prop-"), naam: p.naam || p.definitionId, type: p.type || "string" });
      r.push(`${inspring}  <property${attrs({ propertyDefinitionRef: definities.get(p.definitionId).id })}>`);
      for (const w of p.waarden.filter((x) => x?.value)) r.push(`${inspring}    <value${attrs({ "xml:lang": w.lang })}>${esc(w.value)}</value>`);
      r.push(`${inspring}  </property>`);
    }
    r.push(`${inspring}</properties>`);
    return r;
  };

  // ── Elementen ──
  /** Omnium-id → Exchange-identifier, voor elementen én relaties. */
  const conceptId = new Map();
  const elementRegels = [];
  const lijst = Object.values(elements);
  const overgeslagen = new Set();
  for (const el of lijst.filter((e) => !(e.source && e.target))) {
    if (el.elementType === "notitie" || el.elementType === "kader") continue; // view-only, zie de views
    const type = exchangeTypeVan(el);
    if (!type) {
      meld("warning", "AMX-EXPORT-TYPE", `${el.elementType} "${el.naam || el.id}" kent ArchiMate Exchange niet; overgeslagen`, el.id);
      overgeslagen.add(el.id);
      continue;
    }
    const id = nieuwId(el.data?.exchange?.identifier || el.id);
    conceptId.set(el.id, id);
    const naam = el.naam || (el.elementType === "junction" ? "Junction" : "(naamloos)");
    elementRegels.push(`    <element${attrs({ identifier: id, "xsi:type": type })}>`);
    elementRegels.push(...langRegels("name", naam, el.data?.exchange?.names, taal, "      "));
    elementRegels.push(...langRegels("documentation", el.data?.beschrijving || "", el.data?.exchange?.documentation, taal, "      "));
    elementRegels.push(...propertyRegels(el, "      "));
    elementRegels.push(`    </element>`);
  }

  // ── Relaties (een uiteinde mag zelf een relatie zijn) ──
  const relaties = lijst.filter((e) => e.source && e.target && RELATIE_NAAR_EXCHANGE[e.elementType]);
  for (const el of relaties) conceptId.set(el.id, nieuwId(el.data?.exchange?.identifier || el.id));
  // Een relatie valt weg als een uiteinde wegvalt; dat kan doorwerken op een relatie die naar haar wijst.
  for (let gewijzigd = true; gewijzigd; ) {
    gewijzigd = false;
    for (const el of relaties) {
      if (conceptId.has(el.id) && !(conceptId.has(el.source) && conceptId.has(el.target))) {
        conceptId.delete(el.id);
        overgeslagen.add(el.id);
        meld("warning", "AMX-EXPORT-RELATIE", `Relatie "${el.naam || el.id}" (${el.elementType}) overgeslagen: een uiteinde gaat niet mee`, el.id);
        gewijzigd = true;
      }
    }
  }
  for (const el of lijst.filter((e) => e.source && e.target && !RELATIE_NAAR_EXCHANGE[e.elementType] && e.elementType !== "notitielijn")) {
    meld("warning", "AMX-EXPORT-TYPE", `Verbinding ${el.elementType} "${el.naam || el.id}" kent ArchiMate Exchange niet; overgeslagen`, el.id);
    overgeslagen.add(el.id);
  }
  const relatieRegels = [];
  for (const el of relaties.filter((e) => conceptId.has(e.id))) {
    const bron = el.data?.exchange?.attributes || {};
    const extra = {
      ...(el.elementType === "toegang" ? { accessType: TOEGANG[el.data?.toegang] || (el.data?.toegang ? undefined : bron.accessType === "Access" ? "Access" : undefined) } : {}),
      ...(el.elementType === "beinvloeding" ? { modifier: el.data?.invloed } : {}),
      ...(el.elementType === "associatie" && bron.isDirected ? { isDirected: bron.isDirected } : {}),
    };
    const kop = attrs({ identifier: conceptId.get(el.id), source: conceptId.get(el.source), target: conceptId.get(el.target), "xsi:type": RELATIE_NAAR_EXCHANGE[el.elementType], ...extra });
    const binnen = [
      ...langRegels("name", el.naam || "", el.data?.exchange?.names, taal, "      "),
      ...langRegels("documentation", el.data?.beschrijving || "", el.data?.exchange?.documentation, taal, "      "),
      ...propertyRegels(el, "      "),
    ];
    if (binnen.length) relatieRegels.push(`    <relationship${kop}>`, ...binnen, `    </relationship>`);
    else relatieRegels.push(`    <relationship${kop} />`);
  }

  // ── Mappen (`organizations`) ──
  // Een view staat in de map die de aanroeper aanwijst (`mapVan`: de mappen van het project),
  // anders in de map uit een eerdere import (`exchange.map`). Voor een element of relatie is het
  // andersom: in het project volgt een element zijn diagram (het staat dus altijd in de map van
  // dat diagram), terwijl het bronpakket elementen in eigen mappen ordent; de map uit de import
  // gaat daarom voor. Wat in geen map staat, krijgt geen item: het ontvangende pakket zet het dan
  // in zijn standaardmap.
  const mapWortel = { kinderen: new Map(), refs: [] };
  const inMap = (pad, ref) => {
    if (!Array.isArray(pad) || !pad.length || !ref) return;
    let map = mapWortel;
    for (const naam of pad) {
      if (!map.kinderen.has(naam)) map.kinderen.set(naam, { kinderen: new Map(), refs: [] });
      map = map.kinderen.get(naam);
    }
    map.refs.push(ref);
  };
  for (const el of lijst) if (conceptId.has(el.id)) inMap(el.data?.exchange?.map || opties.mapVan?.("element", el.id), conceptId.get(el.id));
  const mapRegels = (map, inspring) =>
    [...map.kinderen].flatMap(([naam, kind]) => [
      `${inspring}<item>`,
      `${inspring}  <label${attrs({ "xml:lang": taal })}>${esc(naam)}</label>`,
      ...mapRegels(kind, `${inspring}  `),
      ...kind.refs.map((ref) => `${inspring}  <item${attrs({ identifierRef: ref })} />`),
      `${inspring}</item>`,
    ]);

  // ── Views ──
  const viewRegels = [];
  for (const diagram of Object.values(model?.diagrams || {})) {
    const nodes = [];
    /** element-id → node-identifiers op deze view; nodeId (Omnium) → node-identifier. */
    const perElement = new Map();
    const perNode = new Map();
    for (const n of diagram.nodes || []) {
      const el = elements[n.elementId];
      if (!el || (el.source && el.target)) continue; // de box van een gematerialiseerde relatie is geen ArchiMate-node
      const soort = el.elementType === "notitie" ? "Label" : el.elementType === "kader" ? "Container" : conceptId.has(el.id) ? "Element" : null;
      if (!soort) continue; // al gemeld bij de elementen
      const maat = n.size || (el.elementType === "junction" ? JUNCTION_MAAT : STANDAARD_MAAT);
      const id = nieuwId(n.exchange?.identifier || n.nodeId || `${diagram.id}-${el.id}`, "node-");
      // Staat het voorkomen nog waar de import het neerzette, dan geldt de nesting uit de bron.
      const bron = n.exchange?.raw?.attributes;
      const opBronplek = typeof n.exchange?.ouder === "string" && bron && Number(bron.x) === (n.position?.x || 0) && Number(bron.y) === (n.position?.y || 0);
      nodes.push({ id, el, soort, x: n.position?.x || 0, y: n.position?.y || 0, w: maat.width, h: maat.height, bronId: n.exchange?.identifier || null, bronOuder: opBronplek ? n.exchange.ouder : null });
      if (!perElement.has(el.id)) perElement.set(el.id, []);
      perElement.get(el.id).push(id);
      perNode.set(n.nodeId || n.elementId, id);
    }

    // Connections: elke zichtbare relatie tussen twee voorkomens. Een uiteinde dat zelf een
    // relatie is, wijst naar de connection van die relatie (lijn-op-lijn); vandaar de herhaling.
    const verborgen = new Set(diagram.verborgenConnectoren || []);
    const connections = [];
    const perRelatie = new Map();
    const eindpunt = (elementId, voorkeurNodeId) => (voorkeurNodeId && perNode.get(voorkeurNodeId)) || perElement.get(elementId)?.[0] || perRelatie.get(elementId) || null;
    const kandidaten = lijst.filter((e) => e.source && e.target && !verborgen.has(e.id) && (conceptId.has(e.id) || e.elementType === "notitielijn"));
    for (let open = kandidaten, vorige = -1; open.length && open.length !== vorige; ) {
      vorige = open.length;
      const rest = [];
      for (const el of open) {
        const paar = diagram.connectorVoorkomens?.[el.id];
        const bron = eindpunt(el.source, paar?.bronNodeId);
        const doel = eindpunt(el.target, paar?.doelNodeId);
        if (!bron || !doel) {
          rest.push(el);
          continue;
        }
        const id = nieuwId(`${diagram.id}-${el.id}`, "conn-");
        perRelatie.set(el.id, id);
        connections.push({ id, el, bron, doel, knikken: (el.data?.knikken || []).map((p) => ({ x: p.x, y: p.y })) });
      }
      open = rest;
    }

    // Niet-negatieve coördinaten: schuif de hele view op als het moet.
    const xs = [...nodes.map((n) => n.x), ...connections.flatMap((c) => c.knikken.map((p) => p.x))];
    const ys = [...nodes.map((n) => n.y), ...connections.flatMap((c) => c.knikken.map((p) => p.y))];
    const dx = Math.max(0, -Math.floor(Math.min(0, ...xs)));
    const dy = Math.max(0, -Math.floor(Math.min(0, ...ys)));
    const px = (v) => Math.round(v + dx);
    const py = (v) => Math.round(v + dy);

    // Nesting: een node die geheel binnen een andere ligt, staat in het bestand in die node (de
    // kleinste die hem omvat). Het model kent geen nesting op het diagram; de plek op het diagram
    // is wat de gebruiker ziet. Een voorkomen uit een eerdere import dat niet verplaatst is, houdt
    // de nesting uit de bron (ook "los op de view", al ligt het binnen een andere node).
    // Coördinaten blijven absoluut. Een notitie of junction omvat niets.
    const kanOmvatten = (n) => n.soort === "Container" || (n.soort === "Element" && n.el.elementType !== "junction");
    const omvat = (a, b) => a !== b && b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h && a.w * a.h > b.w * b.h;
    const kinderenVan = new Map();
    const wortels = [];
    for (const n of nodes) {
      let ouder = null;
      if (opties.nesting === false) ouder = null;
      else if (n.bronOuder !== null) ouder = n.bronOuder ? nodes.find((a) => a !== n && a.bronId === n.bronOuder) || null : null;
      else for (const a of nodes) if (kanOmvatten(a) && omvat(a, n) && (!ouder || a.w * a.h < ouder.w * ouder.h)) ouder = a;
      if (!ouder) wortels.push(n);
      else if (kinderenVan.has(ouder)) kinderenVan.get(ouder).push(n);
      else kinderenVan.set(ouder, [n]);
    }
    const nodeRegels = (n, inspring) => {
      const kop = attrs({ identifier: n.id, elementRef: n.soort === "Element" ? conceptId.get(n.el.id) : undefined, "xsi:type": n.soort, x: px(n.x), y: py(n.y), w: Math.max(1, Math.round(n.w)), h: Math.max(1, Math.round(n.h)) });
      const tekst = n.soort === "Label" ? n.el.data?.tekst || n.el.naam || "" : n.soort === "Container" ? n.el.naam || "" : "";
      const binnen = [
        ...(tekst ? [`${inspring}  <label${attrs({ "xml:lang": taal })}>${esc(tekst)}</label>`] : []),
        ...kleurRegel(n.el.data?.kleur, `${inspring}  `),
        ...(kinderenVan.get(n) || []).flatMap((kind) => nodeRegels(kind, `${inspring}  `)),
      ];
      return binnen.length ? [`${inspring}<node${kop}>`, ...binnen, `${inspring}</node>`] : [`${inspring}<node${kop} />`];
    };

    const viewId = nieuwId(diagram.exchange?.identifier || diagram.id, "view-");
    inMap(opties.mapVan?.("diagram", diagram.id) || diagram.exchange?.map, viewId);
    viewRegels.push(`      <view${attrs({ identifier: viewId, "xsi:type": "Diagram" })}>`);
    viewRegels.push(...langRegels("name", diagram.naam || diagram.id, diagram.exchange?.names, taal, "        "));
    viewRegels.push(...langRegels("documentation", "", diagram.exchange?.documentation, taal, "        "));
    for (const n of wortels) viewRegels.push(...nodeRegels(n, "        "));
    for (const c of connections) {
      const relatie = conceptId.get(c.el.id);
      const kop = attrs({ identifier: c.id, relationshipRef: relatie, "xsi:type": relatie ? "Relationship" : "Line", source: c.bron, target: c.doel });
      if (c.knikken.length) viewRegels.push(`        <connection${kop}>`, ...c.knikken.map((p) => `          <bendpoint${attrs({ x: px(p.x), y: py(p.y) })} />`), `        </connection>`);
      else viewRegels.push(`        <connection${kop} />`);
    }
    viewRegels.push(`      </view>`);
  }

  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<model${attrs({ xmlns: EXCHANGE_NAMESPACE, "xmlns:xsi": XSI, "xsi:schemaLocation": SCHEMA_LOCATION, identifier: modelId })}>`,
    `  <name${attrs({ "xml:lang": taal })}>${esc(opties.naam || "ArchiMate-model")}</name>`,
    ...(elementRegels.length ? [`  <elements>`, ...elementRegels, `  </elements>`] : []),
    ...(relatieRegels.length ? [`  <relationships>`, ...relatieRegels, `  </relationships>`] : []),
    ...(mapWortel.kinderen.size ? [`  <organizations>`, ...mapRegels(mapWortel, "    "), `  </organizations>`] : []),
    ...(definities.size
      ? [`  <propertyDefinitions>`, ...[...definities.values()].flatMap((d) => [`    <propertyDefinition${attrs({ identifier: d.id, type: d.type })}>`, `      <name${attrs({ "xml:lang": taal })}>${esc(d.naam)}</name>`, `    </propertyDefinition>`]), `  </propertyDefinitions>`]
      : []),
    ...(viewRegels.length ? [`  <views>`, `    <diagrams>`, ...viewRegels, `    </diagrams>`, `  </views>`] : []),
    `</model>`,
    "",
  ].join("\n");

  return {
    xml,
    diagnostics,
    stats: {
      elementen: lijst.filter((e) => !(e.source && e.target) && conceptId.has(e.id)).length,
      relaties: relaties.filter((e) => conceptId.has(e.id)).length,
      views: Object.keys(model?.diagrams || {}).length,
      overgeslagen: overgeslagen.size,
    },
  };
}
