// @ts-check
/**
 * xmaNaarPuurUml — lezer: één UML-model uit een Bizzdesign-modelpakket (`xmaLezer.js`) → een
 * puur-uml-model ({elements, diagrams}) mét diagrammen, posities, maten en knikpunten.
 *
 * Zelfde principe als de EA-lezer (`../ea/qeaNaarPuurUml.js`): de lezer gooit niets weg. Wat
 * puur-uml niet kent, reist mee op `data` (`bizzId` = externe identiteit, `bizzType`,
 * `bizzDocRtf` = de documentatie zoals Bizzdesign hem bewaart) of staat in het verslag.
 *
 * Hoe Bizzdesign UML bewaart:
 *   - de inhoud staat in de SemanticModule: schema's (`UML_ElementsScheme`) met elementen
 *     (`UML_Class`, `UML_Package`, …) en een lijst relaties met `from`/`to`;
 *   - een view (`UML_ClassDiagram`) heeft per getekend element een verwijzing (`UML_ClassRef
 *     to=…`); de tekening zelf staat in een eigen GraphicalModule, waarin een vorm via
 *     `mm_semanticObject` naar die verwijzing wijst;
 *   - posities van geneste vormen zijn relatief aan de vorm waarin ze staan;
 *   - bij een associatie zegt `aggregation` op een uiteinde dat dáár het geheel zit (de ruit);
 *   - een associatieklasse is een associatie, een klasse en een koppeling (`UML_AssociationClass`)
 *     ertussen. In puur-uml is dat één ding: de associatie mét attributen of operaties, getekend
 *     als lijn met een anker en een klasse-box aan een stippellijn. De klasse gaat hier dus op in
 *     de associatie (blok "Associatieklassen"), ook als de lijn een ruit heeft.
 *
 * puur-uml 3.0.0 (09-12-2026): aggregatie en compositie zijn geen eigen typen meer maar de
 * associatie met de eigenschap `aggregatie` (`AGGREGATIE_WAARDE` in `../puur-uml/geheelDeel.js`);
 * het geheel is het doel.
 *
 * Pure functie; de invoer is een `XmaModel` van `xmaLezer.js`.
 */
import { kind, kinderen, eigenschappen, naamVan, labels, lokaal } from "./xmaLezer.js";
import { BIZZ_SCHAAL, bizzId, kleurUitRgb, rtfNaarTekst } from "./bizzHulp.js";
import { maakVerslag, sla, maakBevat } from "../ea/qeaKern.js";
import { kardinaliteitUitGrenzen } from "../ea/qeaHulp.js";
import { AGGREGATIE_WAARDE } from "../puur-uml/geheelDeel.js";

export const PUUR_UML_DIAGRAMTYPE = "puur-uml";

/** Bizzdesign-type → puur-uml elementtype. */
const TYPE_NAAR_ELEMENTTYPE = {
  UML_Class: "klasse",
  UML_Interface: "interface",
  UML_Enumeration: "enumeratie",
  UML_DataType: "datatype",
  UML_PrimitiveType: "datatype",
  UML_Package: "package",
};

/** Views die deze lezer omzet; de andere (use case, sequence, …) hebben hun eigen profiel. */
const VIEWTYPEN = new Set(["UML_ClassDiagram", "UML_PackageDiagram"]);

/** Relaties die als dependency met een «…»-naam overkomen. */
const ALS_DEPENDENCY = { UML_ElementImport: "«import»", UML_PackageImport: "«import»", UML_PackageMerge: "«merge»", UML_Usage: "«use»", UML_Abstraction: "" };

/**
 * Waar de lijn van `binnen` (een punt in de rechthoek) naar `naar` de rand van de rechthoek kruist.
 * Ligt `binnen` al op de rand, dan blijft het punt staan; ligt het buiten de vorm (de vorm is
 * na het leggen van de lijn verkleind), dan telt het niet (`null`).
 */
function opRand(r, binnen, naar) {
  if (binnen.x < r.x - 2 || binnen.x > r.x + r.w + 2 || binnen.y < r.y - 2 || binnen.y > r.y + r.h + 2) return null;
  const dx = naar.x - binnen.x, dy = naar.y - binnen.y;
  let t = Infinity;
  if (dx > 0) t = Math.min(t, (r.x + r.w - binnen.x) / dx);
  if (dx < 0) t = Math.min(t, (r.x - binnen.x) / dx);
  if (dy > 0) t = Math.min(t, (r.y + r.h - binnen.y) / dy);
  if (dy < 0) t = Math.min(t, (r.y - binnen.y) / dy);
  if (!Number.isFinite(t) || t <= 0 || t >= 1) return binnen;
  return { x: binnen.x + dx * t, y: binnen.y + dy * t };
}

const waar = (v) => v === true || v === "true";
const hoofdletter = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * @param {import("./xmaLezer.js").XmaModel} model
 * @param {{sleutel?: string, schaal?: number, diagramTypeId?: string}} [opties]
 *   `sleutel` komt in elk id (zie `bizzId`); neem per modelpakket steeds dezelfde.
 */
export function xmaNaarPuurUml(model, { sleutel = "xma", schaal = BIZZ_SCHAAL, diagramTypeId = PUUR_UML_DIAGRAMTYPE } = {}) {
  const verslag = maakVerslag();
  /** @type {Record<string, any>} */
  const elements = {};
  /** Bizzdesign-id → element-id (elementen én relaties). */
  const idVan = new Map();
  /** Bizzdesign-id van een classifier → naam (voor het type van een attribuut). */
  const naamVanType = new Map();
  /** Element-id's van relaties waarvan bron en doel omgedraaid zijn (de knikken draaien mee). */
  const omgedraaid = new Set();
  /** @type {{knoop: any, pad: string[]}[]} */
  const views = [];
  /** @type {any[]} */
  const relaties = [];
  /** Attributen waarvan het type nog opgezocht moet worden: [veld, Bizzdesign-id van het type]. */
  const typeNogZoeken = [];

  const modules = kind(model.knoop, "MM_Modules")?.k || [];
  const semantisch = modules.find((m) => m.a.nm === "SemanticModule");
  const wortel = semantisch ? semantisch.k.find((c) => c.a.name === "root") : null;
  if (!wortel) {
    verslag.meldingen.push(model.gelezen === false ? "De inhoud van dit model is niet gelezen." : "Geen SemanticModule in dit model.");
    return { diagramTypeId, elements, diagrams: {}, verslag };
  }

  // ── Inhoud ────────────────────────────────────────────────────────────
  /** Documentatie en vaste gegevens die elk object meekrijgt. */
  const basisData = (knoop, waarden) => ({
    bizzId: knoop.a.id,
    bizzType: lokaal(knoop.naam),
    ...(waarden.doc ? { beschrijving: rtfNaarTekst(waarden.doc), bizzDocRtf: waarden.doc } : {}),
  });

  const veld = (knoop, fieldType) => {
    const { waarden } = eigenschappen(knoop);
    // Bizzdesign bewaart alleen wat van de standaard (1..1) afwijkt: een ontbrekende grens is 1.
    const kard = waarden.lower || waarden.upper ? kardinaliteitUitGrenzen(waarden.lower || "1", waarden.upper || "1") : null;
    const v = {
      naam: fieldType === "operatie" ? `${waarden.nm || ""}()` : waarden.nm || "",
      fieldType,
      data: {
        ...basisData(knoop, waarden),
        ...(waarden.visibility ? { zichtbaarheid: hoofdletter(waarden.visibility) } : {}),
        ...(waar(waarden.isDerived) ? { afgeleid: true } : {}),
        ...(kard ? { kardinaliteit: kard } : {}),
        ...(waar(waarden.isOrdered) ? { geordend: true } : {}),
        ...(waarden.isUnique === "false" ? { nietUniek: true } : {}),
      },
    };
    if (waarden.ttype) typeNogZoeken.push([v, waarden.ttype]);
    idVan.set(knoop.a.id, null); // bekend, maar geen eigen element (staat niet los op een diagram)
    return v;
  };

  const compartimenten = (knoop, elementType) => {
    const comps = [];
    const lijst = (houder, soort) => kinderen(kind(knoop, houder), soort);
    if (elementType === "enumeratie") {
      const lits = lijst("UML_EnumerationLiterals", "UML_EnumerationLiteral");
      if (lits.length) comps.push({ compartmentType: "literals", velden: lits.map((l) => veld(l, "literal")) });
      return comps;
    }
    const attrs = lijst("UML_Attributes", "UML_Attribute");
    const ops = lijst("UML_Operations", "UML_Operation");
    if (["klasse", "datatype"].includes(elementType) && attrs.length) comps.push({ compartmentType: "attributen", velden: attrs.map((a) => veld(a, "attribuut")) });
    else if (attrs.length) sla(verslag, `attributen op ${elementType}`);
    if (["klasse", "interface"].includes(elementType) && ops.length) comps.push({ compartmentType: "operaties", velden: ops.map((o) => veld(o, "operatie")) });
    else if (ops.length) sla(verslag, `operaties op ${elementType}`);
    return comps;
  };

  const maakElement = (knoop, elementType, ouderId, extra = {}) => {
    const { waarden } = eigenschappen(knoop);
    const id = bizzId(sleutel, knoop.a.id);
    idVan.set(knoop.a.id, id);
    const naam = (waarden.nm ?? naamVan(knoop) ?? "").trim();
    naamVanType.set(knoop.a.id, naam);
    elements[id] = {
      id,
      naam,
      elementType,
      compartimenten: elementType === "package" ? [] : compartimenten(knoop, elementType),
      data: { ...basisData(knoop, waarden), ...(waar(waarden.isAbstract) ? { abstract: true } : {}), ...extra },
    };
    verslag.elementen += 1;
    if (ouderId) maakBevat(elements, ouderId, id);
    return id;
  };

  /** Een lijst elementen (in een schema of een package). */
  const loopElementen = (lijstKnoop, ouderId) => {
    for (const c of lijstKnoop?.k || []) {
      const soort = lokaal(c.naam);
      const elementType = TYPE_NAAR_ELEMENTTYPE[soort];
      if (!elementType) {
        sla(verslag, soort);
        continue;
      }
      const id = maakElement(c, elementType, ouderId);
      if (elementType === "package") loopInhoud(c, id);
    }
  };

  /** Wat in een schema of package kan zitten: deelpackages, elementen en relaties. */
  const loopInhoud = (knoop, ouderId) => {
    loopElementen(kind(knoop, "UML_Packages"), ouderId);
    loopElementen(kind(knoop, "UML_PackageableElements"), ouderId);
    relaties.push(...(kind(knoop, "Relations")?.k || []));
  };

  /** Het model, of een map erin: schema's, views en deelmappen. */
  const loopHouder = (knoop, pad) => {
    for (const schema of kind(knoop, "AbstractSchemes")?.k || []) {
      if (lokaal(schema.naam) !== "UML_ElementsScheme") {
        sla(verslag, `schema ${lokaal(schema.naam)}`);
        continue;
      }
      // Een schema is in Bizzdesign de bovenste indeling van een model: hier een package.
      const voorgedefinieerd = labels(schema).__PREDEFINED__ === true;
      const id = maakElement(schema, "package", null, voorgedefinieerd ? { bizzVoorgedefinieerd: true } : {});
      loopInhoud(schema, id);
    }
    for (const v of kind(knoop, "AbstractViews")?.k || []) views.push({ knoop: v, pad });
    for (const map of kinderen(kind(knoop, "AbstractFolders"), "AbstractFolder")) loopHouder(map, [...pad, naamVan(map)]);
  };
  loopHouder(wortel, []);

  for (const [v, typeId] of typeNogZoeken) {
    const naam = naamVanType.get(typeId);
    if (naam) v.data.typeLabel = naam;
    v.data.bizzTypeId = typeId;
  }

  // ── Relaties ──────────────────────────────────────────────────────────
  /** Eén uiteinde van een associatie → gegevens voor "bron" of "doel". */
  const kant = (p, onzeKant) => {
    if (!p) return {};
    const onder = p.lower || "1", boven = p.upper || "1";
    const kard = p.lower || p.upper ? (onder === boven ? boven : `${onder}..${boven}`) : null;
    return {
      ...(kard ? { [`${onzeKant}Kardinaliteit`]: kard } : {}),
      ...(p.nm ? { [`${onzeKant}RolNaam`]: p.nm } : {}),
      ...(waar(p.isOrdered) ? { [`${onzeKant}Geordend`]: true } : {}),
      ...(p.isUnique === "false" ? { [`${onzeKant}NietUniek`]: true } : {}),
    };
  };
  // Navigeerbaarheid: Bizzdesign tekent bij één niet-navigeerbare kant alleen een pijl naar de
  // andere (→ `directioneel`), geen kruisje. Alleen als béíde kanten dicht staan, zeggen we dat.
  const beideDicht = (f, t) => (f?.isNavigable === "false" && t?.isNavigable === "false" ? { bronNavigeerbaar: "nee", doelNavigeerbaar: "nee" } : {});

  const vertaalAssociatie = (waarden, van, naar) => {
    const f = waarden.fromProperty, t = waarden.toProperty;
    const geheelBijVan = f?.aggregation && f.aggregation !== "none";
    const geheelBijNaar = t?.aggregation && t.aggregation !== "none";
    const afgeleid = waar(f?.isDerived) || waar(t?.isDerived);
    const naam = waarden.nm || "";
    if (geheelBijVan || geheelBijNaar) {
      // puur-uml: het deel is de bron, het geheel (de ruit) het doel; de ruit is een eigenschap
      // van de associatie (3.0.0).
      const draai = !geheelBijNaar;
      const soort = (draai ? f : t).aggregation;
      return {
        elementType: "associatie",
        naam,
        source: draai ? naar : van,
        target: draai ? van : naar,
        omgedraaid: draai,
        data: {
          aggregatie: soort === "composite" ? AGGREGATIE_WAARDE.compositie : AGGREGATIE_WAARDE.aggregatie,
          ...kant(draai ? t : f, "bron"),
          ...kant(draai ? f : t, "doel"),
          ...(afgeleid ? { afgeleid: true } : {}),
        },
      };
    }
    // Eén kant niet navigeerbaar: de pijl wijst naar de andere. Wijst hij naar `van`, dan omdraaien.
    const alleenNaarVan = t?.isNavigable === "false" && f?.isNavigable !== "false";
    const alleenNaarNaar = f?.isNavigable === "false" && t?.isNavigable !== "false";
    return {
      elementType: "associatie",
      naam,
      source: alleenNaarVan ? naar : van,
      target: alleenNaarVan ? van : naar,
      omgedraaid: alleenNaarVan,
      data: {
        ...kant(alleenNaarVan ? t : f, "bron"),
        ...kant(alleenNaarVan ? f : t, "doel"),
        ...(alleenNaarVan || alleenNaarNaar ? { directioneel: true } : {}),
        ...beideDicht(f, t),
        ...(afgeleid ? { afgeleid: true } : {}),
        // Leesrichting van de naam (fromTo/toFrom): Omnium tekent die niet, maar hij gaat mee terug.
        ...(waarden.direction ? { bizzLeesrichting: waarden.direction } : {}),
      },
    };
  };

  /** Koppelingen associatie ↔ klasse: [element-id van de associatie, element-id van de klasse]. */
  const koppelingen = [];
  /** Element-id's van associaties waarin een klasse is opgegaan (associatieklassen). */
  const associatieklassen = new Set();

  // Eerst alle relaties een id geven: een associatieklasse wijst naar een associatie.
  for (const r of relaties) idVan.set(r.a.id, bizzId(sleutel, r.a.id));
  for (const r of relaties) {
    const soort = lokaal(r.naam);
    const { waarden } = eigenschappen(r);
    const van = idVan.get(r.a.from), naar = idVan.get(r.a.to);
    if (soort === "UML_AssociationClass") {
      // De stippellijn tussen een associatie en haar klasse: na de relaties samengevoegd.
      const klasse = elements[naar] && !elements[naar].source ? naar : van, associatie = klasse === naar ? van : naar;
      if (elements[klasse] && associatie) koppelingen.push([associatie, klasse]);
      idVan.set(r.a.id, null);
      continue;
    }
    if (!van || !naar || !elements[van] || !elements[naar]) {
      idVan.set(r.a.id, null);
      sla(verslag, `relatie buiten bereik (${soort})`);
      continue;
    }
    let vertaald = null;
    if (soort === "UML_Association") vertaald = vertaalAssociatie(waarden, van, naar);
    else if (soort === "UML_Generalization") vertaald = { elementType: "generalisatie", naam: waarden.nm || "", source: van, target: naar, data: {} };
    else if (soort === "UML_Dependency") vertaald = { elementType: "dependency", naam: waarden.nm || "", source: van, target: naar, data: {} };
    else if (soort === "UML_Realization" || soort === "UML_InterfaceRealization") {
      vertaald = elements[naar].elementType === "interface"
        ? { elementType: "realisatie", naam: waarden.nm || "", source: van, target: naar, data: {} }
        : { elementType: "dependency", naam: waarden.nm || "«realize»", source: van, target: naar, data: {} };
    } else if (soort in ALS_DEPENDENCY) vertaald = { elementType: "dependency", naam: waarden.nm || ALS_DEPENDENCY[soort], source: van, target: naar, data: {} };
    if (!vertaald) {
      idVan.set(r.a.id, null);
      sla(verslag, `relatie ${soort}`);
      continue;
    }
    const id = idVan.get(r.a.id);
    if (vertaald.omgedraaid) omgedraaid.add(id);
    elements[id] = {
      id,
      naam: vertaald.naam,
      elementType: vertaald.elementType,
      source: vertaald.source,
      target: vertaald.target,
      compartimenten: [],
      data: { ...basisData(r, waarden), ...vertaald.data },
    };
    verslag.connectoren += 1;
  }

  // ── Associatieklassen ─────────────────────────────────────────────────
  // puur-uml: de associatie ís de klasse (naam, attributen, operaties, en wat aan de klasse hing),
  // met of zonder ruit. Kan dat niet (de klasse is zelf een uiteinde van die lijn, of de lijn is
  // geen associatie), dan blijft de klasse los en staat de koppeling als gegeven op de klasse.
  for (const [associatie, klasse] of koppelingen) {
    const a = elements[associatie], k = elements[klasse];
    if (!k) continue;
    const reden = !a ? "de associatie is niet omgezet"
      : a.elementType !== "associatie" ? `de lijn is een ${a.elementType}`
      : k.elementType !== "klasse" ? `het is een ${k.elementType}`
      : a.source === klasse || a.target === klasse ? "de klasse is zelf een uiteinde"
      : associatieklassen.has(associatie) ? "de associatie heeft al een klasse"
      : null;
    if (reden) {
      k.data.associatieklasseVan = associatie;
      sla(verslag, `associatieklasse niet samengevoegd: ${reden}`);
      continue;
    }
    elements[associatie] = {
      ...a,
      naam: k.naam || a.naam,
      compartimenten: k.compartimenten,
      data: {
        ...a.data,
        ...(k.data.beschrijving ? { beschrijving: k.data.beschrijving, bizzDocRtf: k.data.bizzDocRtf } : {}),
        ...(k.data.abstract ? { abstract: true } : {}),
        // Terug naar Bizzdesign zijn het weer twee dingen: de klasse en de naam van de lijn reizen mee.
        bizzKlasseId: k.data.bizzId,
        ...(a.naam && a.naam !== k.naam ? { bizzAssociatieNaam: a.naam } : {}),
      },
    };
    delete elements[klasse];
    verslag.elementen -= 1;
    associatieklassen.add(associatie);
    idVan.set(k.data.bizzId, associatie);
    // Wat naar de klasse wees (ook het lidmaatschap van haar package), wijst nu naar de associatie.
    for (const e of Object.values(elements)) {
      if (e.source === klasse) e.source = associatie;
      if (e.target === klasse) e.target = associatie;
    }
  }

  // ── Diagrammen ────────────────────────────────────────────────────────
  /** View-id → de canvas-vorm van zijn tekening. */
  const canvasVan = new Map();
  for (const m of modules) {
    if (m.a.nm !== "GraphicalModule") continue;
    const canvas = kind(m, "MM_Diagram")?.k.find((c) => c.a.name === "mm_canvas");
    if (canvas?.a.mm_semanticObject) canvasVan.set(canvas.a.mm_semanticObject, canvas);
  }
  const lijnElementen = Object.values(elements).filter((e) => e.source && e.elementType !== "bevat");
  const rond = (n) => Math.round(Number(n) * schaal);

  /** @type {Record<string, any>} */
  const diagrams = {};
  for (const { knoop: view, pad } of views) {
    const soort = lokaal(view.naam);
    if (!VIEWTYPEN.has(soort)) {
      sla(verslag, `view ${soort}`);
      continue;
    }
    // Verwijzing op de view → Bizzdesign-id van het element of de relatie, en de vrije vormen
    // (`ViewGraphic`). Ze staan genest: een verwijzing in een kader hangt onder dat kader, een
    // attribuut onder zijn klasse. Daarom de hele view doorlopen.
    const verwijst = new Map();
    const tekeningen = new Map();
    const loopView = (houder) => {
      for (const c of houder.k) {
        if (lokaal(c.naam) === "ViewGraphic") tekeningen.set(c.a.id, c);
        else if (c.a.to && c.a.id) verwijst.set(c.a.id, c.a.to);
        if (c.k.length) loopView(c);
      }
    };
    loopView(view);

    const nodes = [];
    const lijnen = {};
    const opDiagram = new Set();
    const getekend = new Set();
    /** Associatieklassen waarvan de klasse-vorm op deze view staat: [element-id, node]. */
    const boxen = new Map();
    /** Id van een vorm → zijn rechthoek op de view (niet geschaald). */
    const rechthoeken = new Map();
    const lijnVormen = [];
    /** Id van een lijn-vorm → zijn pad (niet geschaald), en het anker van zijn associatieklasse. */
    const paden = new Map();
    const ankers = new Map();
    let veldVormen = 0;

    const loopVormen = (vorm, dx, dy) => {
      for (const c of kind(vorm, "MM_Graphics")?.k || []) {
        const naam = lokaal(c.naam);
        if (naam === "MM_Node") {
          const r = c.k.find((x) => x.naam === "MM_Rect" && x.a.name === "mm_rect");
          const x = dx + Number(r?.a.x || 0), y = dy + Number(r?.a.y || 0);
          if (r) rechthoeken.set(c.a.id, { x, y, w: Number(r.a.w), h: Number(r.a.h) });
          const kleur = kleurUitRgb(kind(c.k.find((k) => k.a.name === "mm_fillColors"), "MM_Color")?.a);
          let elementId = null;
          const tekening = tekeningen.get(c.a.mm_semanticObject);
          if (tekening) {
            // Vrije vorm op de view: een notitie (ezelsoor) of een kader (groep).
            elementId = bizzId(sleutel, tekening.a.id);
            if (!elements[elementId]) {
              const { waarden } = eigenschappen(tekening);
              const tekst = waarden.formattednm || waarden.nm || "";
              const kader = c.a.mm_symbolName === "group";
              elements[elementId] = {
                id: elementId,
                naam: kader ? tekst : "",
                elementType: kader ? "boundary" : "notitie",
                compartimenten: [],
                data: { bizzId: tekening.a.id, bizzType: "ViewGraphic", ...(c.a.mm_symbolName ? { bizzSymbool: c.a.mm_symbolName } : {}), ...(kader ? {} : { tekst }) },
              };
              verslag.elementen += 1;
            }
          } else if (verwijst.has(c.a.mm_semanticObject)) {
            const doel = verwijst.get(c.a.mm_semanticObject);
            elementId = idVan.get(doel) || null;
            if (elementId === null && idVan.has(doel)) veldVormen += 1; // attribuut, literal of operatie
            else if (!elementId) sla(verslag, c.a.mm_concept?.endsWith("Diagram") ? "verwijzing naar een ander diagram" : `vorm ${c.a.mm_concept} zonder element`);
          } else if (c.a.mm_concept !== "Canvas") {
            sla(verslag, `vorm ${c.a.mm_concept}`);
          }
          if (elementId && elements[elementId] && r) {
            if (kleur && !elements[elementId].data.kleur) elements[elementId].data.kleur = kleur;
            const node = { elementId, position: { x: rond(x), y: rond(y) }, size: { width: rond(r.a.w), height: rond(r.a.h) } };
            if (opDiagram.has(elementId)) node.nodeId = `${elementId}#${c.a.id}`;
            else if (associatieklassen.has(elementId)) boxen.set(elementId, node);
            opDiagram.add(elementId);
            nodes.push(node);
          }
          loopVormen(c, x, y);
        } else if (naam === "MM_DirectedRel") {
          // Een lijn kan vóór zijn vormen staan: eerst verzamelen, na de vormen uitwerken.
          lijnVormen.push({ c, dx, dy });
        }
      }
    };
    const canvas = canvasVan.get(view.a.id);
    if (canvas) loopVormen(canvas, 0, 0);
    else verslag.meldingen.push(`View "${naamVan(view)}" heeft geen tekening.`);

    // Lijnen. Bizzdesign bewaart per uiteinde een aanhechtpunt binnen de vorm (`mm_fromx/y`,
    // `mm_tox/y`, gemeten vanaf de linkerbovenhoek) en trekt rechte stukken naar de tussenpunten;
    // de lijn begint waar hij de rand van de vorm kruist. Dat beginpunt en eindpunt gaan hier als
    // eerste en laatste knik mee, zodat de lijn in Omnium op dezelfde plek aan de vorm zit (zo
    // doet de EA-lezer het ook).
    for (const { c, dx, dy } of lijnVormen) {
      if (c.a.mm_concept === "UML_AssociationClass") continue;
      const id = idVan.get(verwijst.get(c.a.mm_semanticObject));
      if (!id || !elements[id]) {
        sla(verslag, `lijn ${c.a.mm_concept} zonder relatie`);
        continue;
      }
      const tussen = (c.k.find((k) => k.a.name === "mm_line")?.k || [])
        .filter((p) => lokaal(p.naam) === "MM_Point")
        .map((p) => ({ x: dx + Number(p.a.mm_x), y: dy + Number(p.a.mm_y) }));
      const rb = rechthoeken.get(c.a.mm_from), rd = rechthoeken.get(c.a.mm_to);
      const hecht = (r, px, py) => (r && px !== undefined && py !== undefined ? { x: r.x + Number(px), y: r.y + Number(py) } : null);
      const begin = hecht(rb, c.a.mm_fromx, c.a.mm_fromy), eind = hecht(rd, c.a.mm_tox, c.a.mm_toy);
      const inMidden = (r, p) => !p || (Math.abs(p.x - (r.x + r.w / 2)) <= 3 && Math.abs(p.y - (r.y + r.h / 2)) <= 3);
      // Een uiteinde in het midden van de vorm hoeft geen eigen punt: de tekenaar richt zo'n lijn
      // al op het midden.
      const eerste = begin && !inMidden(rb, begin) ? opRand(rb, begin, tussen[0] || eind || begin) : null;
      const laatste = eind && !inMidden(rd, eind) ? opRand(rd, eind, tussen[tussen.length - 1] || begin || eind) : null;
      const pad = [eerste, ...tussen, laatste].filter(Boolean);
      paden.set(c.a.id, pad);
      let knikken = pad.map((p) => ({ x: rond(p.x), y: rond(p.y) }));
      if (omgedraaid.has(id)) knikken = knikken.reverse();
      lijnen[id] = knikken.length ? { knikken } : { vorm: "recht" };
      getekend.add(id);
    }
    // De stippellijn van een associatieklasse zegt waar op de lijn het anker zit: op een deel
    // (`mm_fromLineSegment`) en hoe ver daarop (`…Percentage`, 0–1).
    for (const { c } of lijnVormen) {
      if (c.a.mm_concept !== "UML_AssociationClass") continue;
      const pad = paden.get(c.a.mm_from);
      if (!pad || pad.length < 2 || c.a.mm_fromLineSegmentPercentage === undefined) continue;
      const i = Math.max(0, Math.min(pad.length - 2, Number(c.a.mm_fromLineSegment || 0)));
      const t = Number(c.a.mm_fromLineSegmentPercentage);
      ankers.set(c.a.mm_from, { x: pad[i].x + (pad[i + 1].x - pad[i].x) * t, y: pad[i].y + (pad[i + 1].y - pad[i].y) * t });
    }
    for (const { c } of lijnVormen) {
      const id = idVan.get(verwijst.get(c.a.mm_semanticObject));
      const anker = ankers.get(c.a.id), node = id ? boxen.get(id) : null;
      if (anker && node) node.ankerPosition = { x: rond(anker.x) - 7, y: rond(anker.y) - 7 };
    }

    // Bizzdesign tekent alleen de relaties die op de view gezet zijn; Omnium tekent elke relatie
    // tussen twee vormen op het diagram. Wat niet getekend was, wordt hier dus verborgen.
    // Een associatieklasse waarvan de klasse-vorm op de view staat, blijft zichtbaar: als box.
    const verborgen = lijnElementen.filter((e) => opDiagram.has(e.source) && opDiagram.has(e.target) && !getekend.has(e.id) && !boxen.has(e.id)).map((e) => e.id);
    // De box-gedaante: anker op de lijn, de klasse-vorm aan een stippellijn.
    const gedaanten = {};
    for (const elementId of boxen.keys()) gedaanten[elementId] = "box";
    const metVelden = [...opDiagram].some((id) => elements[id].compartimenten?.some((comp) => comp.velden?.length));
    const id = bizzId(sleutel, view.a.id, "bzd");
    diagrams[id] = {
      id,
      naam: naamVan(view) || `View ${view.a.id}`,
      diagramType: diagramTypeId,
      bizzId: view.a.id,
      bizzType: soort,
      ...(pad.length ? { bizzMap: pad } : {}),
      nodes,
      edges: [],
      ...(verborgen.length ? { verborgenConnectoren: verborgen } : {}),
      ...(boxen.size ? { gedaanteOverrides: gedaanten } : {}),
      ...(Object.keys(lijnen).length ? { lijnen } : {}),
      // Geen enkel attribuut getekend terwijl de klassen er wel hebben: attributen staan uit.
      ...(metVelden && veldVormen === 0 ? { verbergCompartimenten: true } : {}),
    };
    verslag.diagrammen += 1;
  }

  return { diagramTypeId, elements, diagrams, verslag };
}
