// @ts-check
/**
 * materialiseerConnectoren — leidt de visuele gedaante af van connector-
 * elementen (metamodel: Connector = Element met source/target).
 *
 * Twee gedaanten (plan §4.4, het veralgemeniseerde ASOC-patroon):
 *
 *  1. **Kaal** (geen compartiment-velden): één edge bron→doel met de
 *     `edgePresentatie` van het connector-ElementType.
 *
 *  2. **Gematerialiseerd** (wél velden): het association-class-patroon —
 *     een klein **anker** op de lijn tussen bron en doel, en de connector
 *     zelf als **box-node** (klasse-box met de velden) via een dashed link:
 *
 *         [bron] ───o─── [doel]
 *                   ┆
 *              [connector-box]
 *
 *     De box-positie leeft als gewoon diagram-lidmaatschap (DiagramNode van
 *     het connector-element); de anker-positie als `ankerPosition` op
 *     datzelfde lidmaatschap. Ontbreken ze, dan worden middelpunt-defaults
 *     gebruikt (verschijnen "vanzelf" — het oude "normaliseer relaties" is
 *     hiermee ingebouwd gedrag).
 *
 * Labels komen uit de optionele profiel-hook
 * `elementType.hooks.edgeLabels(connector, { elements })` →
 *   { bron?: Label[], doel?: Label[], kaal?: Label[], rondNaam?: {voor?, na?} }
 *   (ConnectorEdge-vorm). `rondNaam` zet delen vóór en na de naam in hetzelfde
 *   label — bv. een guard `[x] ` en een retourwaarde `: T` om een
 *   sequence-bericht — zodat de naam zelf inline bewerkbaar blijft.
 *
 * Puur en store-loos: testbaar met kale objecten.
 */
import { toetsAfbakening } from "./afbakening.js";
import { effectiefType } from "../types/subtype.js";
import { kortsteVoorkomenPaar, voorkomenId, voorkomensPerElement } from "../model/voorkomens.js";
import { bepaalOpnames } from "./opname.js";
import { isAfgeleid } from "../model/afgeleid.js";
import { magNaarZichzelf } from "../types/naarZichzelf.js";
import { kiesLusHoek, LUS_HOEKEN } from "./zwevendeRand.js";

export const ANKER_PREFIX = "anker:";

const ZIJDEN = new Set(["top", "bottom", "left", "right"]);

/**
 * Normaliseer een opgeslagen handle-id naar de vorm die ElementNode kent
 * (`source-left`, `target-top`, …).
 *
 * Oudere modellen (de eerste umleditor) bewaarden kale zijden als `"left"` of
 * `"bottom"`. React Flow weigert een edge met een onbekend handle-id stil —
 * de lijn verdwijnt dan zonder foutmelding. Onherkenbare waarden worden
 * `null`, zodat de aanroeper terugvalt op de kortste weg.
 *
 * @param {unknown} waarde  opgeslagen handle ("left", "source-left", …)
 * @param {"source"|"target"} soort  welke kant van de verbinding
 * @returns {string|null}
 */
export function normaliseerHandle(waarde, soort) {
  if (typeof waarde !== "string" || !waarde) return null;
  const zijde = waarde.replace(/^(source|target)-/, "");
  return ZIJDEN.has(zijde) ? `${soort}-${zijde}` : null;
}

/** Connectortypen die volgens de elementtype-regels bron→doel toestaan. */
function passendOpType(diagramType, bronElement, doelElement) {
  if (!bronElement || !doelElement) return [];
  const kandidaten = (diagramType?.elementTypes || []).filter((et) => et.isConnector);
  // 1..* verbindingsregels (volledige vorm) of de verkorte bron/doel-vorm:
  // een verbinding past zodra één regel de combinatie toestaat.
  const regelsVan = (et) =>
    Array.isArray(et.verbindingsregels) && et.verbindingsregels.length
      ? et.verbindingsregels.map((r) => ({
          bron: r?.bron?.elementTypes || r?.bron || [],
          doel: r?.doel?.elementTypes || r?.doel || [],
        }))
      : [{ bron: et.bron?.elementTypes || [], doel: et.doel?.elementTypes || [] }];
  return kandidaten.filter(
    (et) =>
      regelsVan(et).some((r) => r.bron.includes(bronElement.elementType) && r.doel.includes(doelElement.elementType)) &&
      // Naar zichzelf (06-12): mag, tenzij het type het uitsluit (een generalisatie).
      (!bronElement.id || bronElement.id !== doelElement.id || magNaarZichzelf(et)) &&
      // M3-hook (06-11): een connectortype mag binnen zijn regels verder beperken, bv. op een
      // subtype van het doel (canoniek «gebruikt» naar een entiteit = alleen een ref.lijst-item).
      (typeof et.hooks?.magVerbinden !== "function" || et.hooks.magVerbinden(bronElement, doelElement) !== false)
  );
}

/**
 * Álle connector-ElementTypes die een verbinding bron→doel toestaan, in
 * descriptor-volgorde. Basis van de "magic link" (backlog §31.7): sleep een
 * lijn zonder vooraf een type te kiezen en de canvas biedt deze lijst aan.
 *
 * Met `elements` erbij telt ook de **afbakening** mee (§31.4, zie
 * `afbakening.js`): een sequence flow kruist geen poolgrens, een message flow
 * moet er juist een kruisen. Zonder `elements` gelden alleen de typeregels.
 *
 * @param {Object} diagramType
 * @param {Object} bronElement
 * @param {Object} doelElement
 * @param {Record<string, Object>} [elements]
 * @param {Map<string, string>} [containerVan]  lid → container; alleen nodig om
 *   een nog-niet-bestaand element een plek te geven
 * @returns {Array<Object>} passende connectortypen (leeg = niets mag)
 */
export function vindConnectorTypes(diagramType, bronElement, doelElement, elements = null, containerVan = null) {
  const opType = passendOpType(diagramType, bronElement, doelElement);
  if (!elements) return opType;
  return opType.filter(
    (ct) => !toetsAfbakening(diagramType, ct, bronElement, doelElement, elements, containerVan)
  );
}

/**
 * De connectortypen die op elementtype wél passen maar op de afbakening
 * stranden — met de reden, zodat de canvas kan uitleggen waarom.
 * @returns {Array<{connectorType: Object, weigering: Object}>}
 */
export function geweigerdDoorAfbakening(diagramType, bronElement, doelElement, elements, containerVan = null) {
  if (!elements) return [];
  return passendOpType(diagramType, bronElement, doelElement)
    .map((connectorType) => ({
      connectorType,
      weigering: toetsAfbakening(diagramType, connectorType, bronElement, doelElement, elements, containerVan),
    }))
    .filter((x) => x.weigering);
}

/**
 * Zoek het connector-ElementType dat een verbinding bron→doel toestaat.
 * Bij een expliciete voorkeur (taakbalk "Verbinding") is die leidend; zonder
 * voorkeur wint de eerste passende in descriptor-volgorde.
 */
export function vindConnectorType(diagramType, bronElement, doelElement, voorkeur = null, elements = null) {
  const passend = vindConnectorTypes(diagramType, bronElement, doelElement, elements);
  if (voorkeur) return passend.find((et) => et.id === voorkeur) || null;
  return passend[0] || null;
}

/** Heeft de connector inhoud die een box-gedaante rechtvaardigt? */
function heeftVelden(connector) {
  return (connector.compartimenten || []).some((c) => (c.velden || []).length > 0);
}

/**
 * Gedaante van een connector op dít diagram: "box" (gematerialiseerd, het
 * ASOC-patroon) of "lijn" (kaal). Automatisch bepaalt de inhoud het
 * (velden → box), maar een handmatige keuze per diagram wint —
 * `diagram.gedaanteOverrides[connectorId]` (ontwerpprincipe "gedaanten van
 * een samenstel": de gedaante hoort bij het voorkomen, niet bij het model).
 * Let op: in de lijn-gedaante worden aanwezige attributen niet getoond.
 */
export function effectieveConnectorGedaante(connector, diagram, uiteinden = null) {
  // Een connector waar op dit diagram een andere lijn aan vastzit, toont altijd als vak: een
  // lijn eindigt op een vak of een punt, nooit op een lijn (M3, 09-12; UML: alleen een
  // associatieklasse kan een uiteinde zijn). Dat wint ook van een handmatige keuze "lijn".
  if (uiteinden?.has(connector.id)) return "box";
  const keuze = diagram?.gedaanteOverrides?.[connector.id];
  if (keuze === "box" || keuze === "lijn") return keuze;
  return heeftVelden(connector) ? "box" : "lijn";
}

/**
 * De connectoren die op dit diagram uiteinde van een andere connector zijn. Het andere uiteinde
 * van die lijn moet zelf op het diagram staan (als knoop, of als connector die er dan ook als vak
 * komt), anders wordt de lijn niet getekend en hoeft het vak er niet om te komen.
 * @param {Record<string, any>} elements @param {any} diagram
 * @returns {Set<string>}
 */
export function uiteindeConnectoren(elements, diagram) {
  const opDiagram = new Set((diagram?.nodes || []).map((n) => n.elementId));
  const verborgen = new Set(diagram?.verborgenConnectoren || []);
  const isConn = (id) => !!(elements?.[id]?.source && elements?.[id]?.target);
  const uit = new Set();
  for (const c of Object.values(elements || {})) {
    if (!c?.source || !c?.target || verborgen.has(c.id)) continue;
    for (const [eind, ander] of [[c.source, c.target], [c.target, c.source]]) {
      if (eind !== c.id && isConn(eind) && (opDiagram.has(ander) || isConn(ander))) uit.add(eind);
    }
  }
  return uit;
}

/**
 * Samentrekking (lollipop-familie): staat het voorkomen aan deze kant
 * ingeklapt (DiagramNode.gedaante === samentrekking.gedaante van zijn
 * ElementType) én noemt die samentrekking dit relatietype, dan absorbeert
 * het samenstel de notatie van de lijn: die wordt over de héle lengte kaal
 * — het steeltje van de lollipop. Ook de marker aan de óverkant vervalt
 * (ArchiMate-compositie: de ruit bij de aanbieder), want de aanhechting is
 * juist wat het bolletje zelf al uitdrukt.
 */
function samengetrokkenKant(ref, elementId, connector, elements, elementTypesById) {
  const st = elementTypesById[elements[elementId]?.elementType]?.samentrekking;
  return !!(st && ref?.gedaante && ref.gedaante === st.gedaante &&
    (st.relatieTypes || []).includes(connector.elementType));
}

/**
 * Middelpunt van een node: expliciete size (diagram-lidmaatschap) wint,
 * daarna de gemeten maat (React Flow, via de `maten`-parameter), en pas
 * als laatste de 200×80-schatting. Zonder echte maten koos de kortste-weg
 * bij brede/lage nodes geregeld de verkeerde zijde.
 */
function midden(ref, maat) {
  const w = ref?.size?.width ?? maat?.width ?? 200;
  const h = ref?.size?.height ?? maat?.height ?? 80;
  return { x: ref.position.x + w / 2, y: ref.position.y + h / 2 };
}

/**
 * Kortste-weg-handlekeuze: de zijde van `van` die naar `naar` wijst.
 * Gebruikt wanneer een connector geen expliciete handles heeft — en dat is
 * precies wat "normaliseer relaties" afdwingt door de handles te wissen.
 */
/**
 * Aanhechtpunten van een elementtype (M3: ElementType.aanhechtpunten). Zonder
 * expliciete waarde volgt het uit de vorm: een ellips of ruit hecht aan op
 * zijn toppen, een rechthoek op het snijpunt langs de zijde. Zo werkt het voor
 * elk profiel zonder profielspecifieke code (Mark, 10-10).
 * @returns {"toppen"|"snijpunt"}
 */
export function aanhechtpuntenVan(et) {
  if (et?.aanhechtpunten === "toppen" || et?.aanhechtpunten === "snijpunt") return et.aanhechtpunten;
  return et?.omtrek === "ellips" || et?.omtrek === "ruit" ? "toppen" : "snijpunt";
}

export function besteZijde(van, naar) {
  const dx = naar.x - van.x;
  const dy = naar.y - van.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "bottom" : "top";
}

/**
 * De geïmporteerde presentatie-edges van een diagram (`diagram.edges`, bv. de «use»-lijnen van
 * het canonieke model): geen elementen, wel lijnen. Met genormaliseerde handles: oude modellen
 * bewaren kale zijden ("left"), en na "normaliseer relaties" zijn ze gewist; dan de kortste weg
 * tussen de middens. Gedeeld door het canvas en de tekenaar (die sloeg ze tot 06-11 over).
 *
 * @param {Object} diagram
 * @param {Record<string, {width: number, height: number}>} [maten] - gemeten maten per voorkomen
 * @returns {Array<Object>} edges met `sourceHandle`/`targetHandle` en `hidden`
 */
export function geimporteerdeEdges(diagram, maten = {}) {
  const refs = new Map((diagram?.nodes || []).flatMap((n) => [[voorkomenId(n), n], ...(n.nodeId ? [] : [[n.elementId, n]])]));
  const mid = (id) => {
    const r = refs.get(id);
    if (!r) return null;
    return {
      x: (r.position?.x || 0) + (r.size?.width ?? maten[id]?.width ?? 200) / 2,
      y: (r.position?.y || 0) + (r.size?.height ?? maten[id]?.height ?? 80) / 2,
    };
  };
  return (diagram?.edges || []).map((e) => {
    let sourceHandle = normaliseerHandle(e.sourceHandle, "source");
    let targetHandle = normaliseerHandle(e.targetHandle, "target");
    if (!sourceHandle || !targetHandle) {
      const b = mid(e.source);
      const d = mid(e.target);
      if (b && d) {
        sourceHandle = sourceHandle || `source-${besteZijde(b, d)}`;
        targetHandle = targetHandle || `target-${besteZijde(d, b)}`;
      }
    }
    return { ...e, sourceHandle, targetHandle, hidden: e.hidden || false };
  });
}

/**
 * @param {Record<string, Object>} elements
 * @param {Object} diagram
 * @param {Record<string, Object>} elementTypesById
 * @returns {{edges: Array<Object>, extraNodes: Array<Object>}}
 *   edges       — React Flow-compatibele edges (type zet de canvas)
 *   extraNodes  — synthetische nodes: ankers (id `anker:<conn>`) en, waar een
 *                 DiagramNode ontbreekt, de connector-box zelf (id = conn.id)
 */
export function materialiseerConnectoren(elements, diagram, elementTypesById, maten = null) {
  const nodeRefs = voorkomensPerElement(diagram?.nodes || []);
  const verborgenConnectoren = new Set(diagram?.verborgenConnectoren || []);
  const edges = [];
  const extraNodes = [];

  // Opname (zie opname.js): een ingebed deel-voorkomen is geen eigen node.
  // Lijnen van het deel hangen dan aan zijn geheel; een lijn die daardoor
  // binnen één geheel valt (de compositie zelf) vervalt — de nesting zegt het.
  const opnames = bepaalOpnames(elements, diagram, elementTypesById);
  const zichtbareVoorkomens = (elementId) => {
    const lijst = (nodeRefs.get(elementId) || []).filter(
      (ref) => !opnames.ingebedVoorkomens.has(voorkomenId(ref))
    );
    if (lijst.length) return { lijst, elementId };
    const geheel = opnames.geheelVan.get(elementId);
    return geheel ? { lijst: nodeRefs.get(geheel) || [], elementId: geheel } : { lijst, elementId };
  };

  // Oortjes (Mark 07-12): per voorkomen hoeveel andere lijnen op elke zijde aankomen (zelfde
  // zijdekeuze als hieronder, op het eerste voorkomen), zodat een zelf-lus de rustigste hoek kiest.
  const zijdenPerVoorkomen = new Map();
  for (const c of Object.values(elements || {})) {
    if (!elementTypesById[c.elementType]?.isConnector || !c.source || !c.target || c.source === c.target || verborgenConnectoren.has(c.id)) continue;
    const b = (nodeRefs.get(c.source) || [])[0];
    const d = (nodeRefs.get(c.target) || [])[0];
    if (!b || !d) continue;
    const bm = midden(b, maten?.[voorkomenId(b)]);
    const dm = midden(d, maten?.[voorkomenId(d)]);
    for (const [ref, zijde] of [[b, besteZijde(bm, dm)], [d, besteZijde(dm, bm)]]) {
      const t = zijdenPerVoorkomen.get(voorkomenId(ref)) || {};
      t[zijde] = (t[zijde] || 0) + 1;
      zijdenPerVoorkomen.set(voorkomenId(ref), t);
    }
  }

  // Connectoren die uiteinde van een andere lijn zijn, tonen als vak; en eerst de lijnen tussen
  // knopen, dan de lijnen die aan zo'n vak vastzitten (het vak moet er dan al zijn).
  const uiteinden = uiteindeConnectoren(elements, diagram);
  const isConn = (id) => !!(elements?.[id]?.source && elements?.[id]?.target);
  const diepte = (el, gezien = new Set()) => {
    if (gezien.has(el.id)) return 0;
    gezien.add(el.id);
    return Math.max(0, ...[el.source, el.target].filter((e) => e !== el.id && isConn(e)).map((e) => 1 + diepte(elements[e], gezien)));
  };
  const opVolgorde = Object.values(elements || {})
    .filter((el) => el?.source && el?.target)
    .map((el, i) => ({ el, d: diepte(el), i }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map((x) => x.el);

  for (const el of opVolgorde) {
    const et = elementTypesById[el.elementType];
    if (!et?.isConnector || !el.source || !el.target) continue;
    if (verborgenConnectoren.has(el.id)) continue;

    const bronKant = zichtbareVoorkomens(el.source);
    const doelKant = zichtbareVoorkomens(el.target);
    if (el.source !== el.target && bronKant.elementId === doelKant.elementId) continue;
    const bronVoorkomens = bronKant.lijst;
    const doelVoorkomens = doelKant.lijst;
    const expliciet = diagram?.connectorVoorkomens?.[el.id];
    const explicieteBron = expliciet
      ? bronVoorkomens.find((node) => voorkomenId(node) === expliciet.bronNodeId)
      : null;
    const explicietDoel = expliciet
      ? doelVoorkomens.find((node) => voorkomenId(node) === expliciet.doelNodeId)
      : null;
    const paar = explicieteBron && explicietDoel
      ? { bron: explicieteBron, doel: explicietDoel }
      : kortsteVoorkomenPaar(bronVoorkomens, doelVoorkomens, maten);
    if (!paar) continue; // beide uiteinden moeten op het diagram staan
    const { bron: bronRef, doel: doelRef } = paar;
    const bronVoorkomenId = voorkomenId(bronRef);
    const doelVoorkomenId = voorkomenId(doelRef);
    // Een aangehecht rand-element (sequence-punt op zijn levenslijn) bewaart
    // zijn positie relatief aan zijn gastheer: voor de zijdekeuze het
    // absolute midden nemen, anders lagen twee punten op x≈1 en kozen beide
    // uiteinden "rechts" (berichten 18px naar rechts; Mark, 14-10).
    const absMidden = (ref, vkId, elementId) => {
      const m = midden(ref, maten?.[vkId]);
      const gastheerId = elements[elementId]?.data?.randVan;
      const gastheer = gastheerId ? (diagram?.nodes || []).find((n) => n.elementId === gastheerId) : null;
      return gastheer?.position ? { x: m.x + gastheer.position.x, y: m.y + gastheer.position.y } : m;
    };
    const bronMid = absMidden(bronRef, bronVoorkomenId, el.source);
    const doelMid = absMidden(doelRef, doelVoorkomenId, el.target);

    // Zwevende aanhechting per uiteinde (zie zwevendeRand.js). Twee
    // voorwaarden: het elementtype aan die kant moet het toestaan, én de
    // gebruiker mag daar niet zélf een handle hebben gekozen — een met de hand
    // gelegde aanhechting blijft waar hij ligt. Een zelf-lus zweeft nooit; de
    // ConnectorEdge vangt dat op, want daar is het pas te zien.
    // Handles genormaliseerd: een kale oude waarde ("left") telt als geen keuze.
    // Lijndata van dít diagram (diagram.lijnen[connectorId]: knikken, vorm,
    // handles, labelposities) wint van dezelfde sleutels op element.data —
    // de "Position" van een connector op een diagram (M3), zie
    // createDiagramStore.zetLijnen. Een sleutel die op het diagram ontbreekt
    // valt terug op het element (standaard voor elk diagram, oude modellen).
    const lijn = { ...(el.data || {}), ...(diagram?.lijnen?.[el.id] || {}) };
    // Statisch (edgePresentatie) + dynamisch (hooks.edgePresentatie op basis
    // van de connector-data, bv. richting → pijl; §8.5c-familie). De hook mag
    // ook `sourceHandle`/`targetHandle`/`vorm` voorstellen (bv. een
    // sequence-zelfbericht: rechts eruit, rechts erin, hoekig); een keuze op
    // het diagram of het element wint daarvan.
    // Volgorde: type → elementsubtype (M3 ElementSubtype, 09-12: bv. de ruit van een
    // UML-associatie) → hook.
    const basisPresentatie = {
      ...(effectiefType(et, el).edgePresentatie || {}),
      ...(et.hooks?.edgePresentatie?.(el, { elements }) || {}),
    };
    const bronHandle = normaliseerHandle(lijn.sourceHandle || basisPresentatie.sourceHandle, "source");
    const doelHandle = normaliseerHandle(lijn.targetHandle || basisPresentatie.targetHandle, "target");
    const zwevendKant = (elementId, handle) =>
      elementTypesById[elements[elementId]?.elementType]?.randAanhechting === "zwevend" && !handle;
    const zwevendBron = zwevendKant(el.source, bronHandle);
    const zwevendDoel = zwevendKant(el.target, doelHandle);

    const labels = et.hooks?.edgeLabels?.(el, { elements }) || {};
    // Handmatig versleepte label-posities (data.labelOffsets, per zijde).
    const offsets = lijn.labelOffsets || null;
    const metOffsets = (lijst) =>
      offsets
        ? lijst.map((l) => (offsets[l.zijde] ? { ...l, offset: offsets[l.zijde] } : l))
        : lijst;
    // Samentrekking (lollipop): een ingeklapt uiteinde maakt de lijn kaal —
    // geen streepjespatroon, geen markers. Wat overblijft is het steeltje.
    if (
      samengetrokkenKant(bronRef, el.source, el, elements, elementTypesById) ||
      samengetrokkenKant(doelRef, el.target, el, elements, elementTypesById)
    ) {
      basisPresentatie.lijn = "solid";
      basisPresentatie.markerStart = null;
      basisPresentatie.markerEnd = null;
    }

    if (effectieveConnectorGedaante(el, diagram, uiteinden) !== "box") {
      // ── Kale gedaante: één edge ──────────────────────────────────────────
      const kaalLabels = [...(basisPresentatie.labels || []), ...(labels.kaal || [])];
      const voor = labels.rondNaam?.voor || [];
      const na = labels.rondNaam?.na || [];
      if (el.naam || isAfgeleid(el.data, et) || voor.length || na.length) {
        // `veld: "naam"`: dit deel toont de connector-naam en is op de canvas
        // inline te bewerken (klik op het label, zie ConnectorEdge.jsx).
        // Afgeleide relatie (UML 2.5.1 §11.5.4): "/" vóór de naam, als eigen
        // deel zodat het niet in de naam belandt bij inline bewerken.
        const delen = el.naam ? [{ tekst: el.naam, soort: "rolnaam", veld: "naam" }] : [];
        if (isAfgeleid(el.data, et)) delen.unshift({ tekst: "/", soort: "rolnaam" });
        kaalLabels.push({ zijde: "midden", delen: [...voor, ...delen, ...na] });
      }
      // Marks op de verbinding zelf (afgeleid gegeven `data._marks`, studio): het teken achter de
      // naam, of als eigen label midden op de lijn als die geen naam heeft.
      const opLijn = el.data?._marks?.element?.length || 0;
      if (opLijn) {
        const deel = { tekst: opLijn > 1 ? `◆${opLijn}` : "◆", soort: "mark", elementId: el.id };
        const midden = kaalLabels.findIndex((l) => l.zijde === "midden");
        if (midden >= 0) kaalLabels[midden] = { ...kaalLabels[midden], delen: [...kaalLabels[midden].delen, deel] };
        else kaalLabels.push({ zijde: "midden", delen: [deel] });
      }
      // Zelf-lus (oortje): standaard hoekig en van boven naar rechts —
      // de kortste weg is bij één punt betekenisloos.
      const isLus = el.source === el.target;
      // Een oortje zonder eigen zijden of knikken: klein, bij de rustigste hoek (zwevendeRand.lusGeometrie).
      const lusHoek =
        isLus && !bronHandle && !doelHandle && !(Array.isArray(lijn.knikken) && lijn.knikken.length)
          ? kiesLusHoek(zijdenPerVoorkomen.get(bronVoorkomenId) || {})
          : null;
      // Lidmaatschaps-lijnen (edgePresentatie.verbergBijNesting): de lijn is
      // ruis zolang het lid geometrisch ín zijn container ligt — de nesting
      // toont de relatie al. Ligt het lid erbuiten, dan is de lijn juist
      // informatief en blijft hij zichtbaar (vgl. EA/Archi-nesting).
      let verborgen = false;
      if (basisPresentatie.verbergBijNesting && !isLus) {
        const bw = bronRef?.size?.width ?? maten?.[el.source]?.width ?? 200;
        const bh = bronRef?.size?.height ?? maten?.[el.source]?.height ?? 80;
        verborgen =
          doelMid.x >= bronRef.position.x &&
          doelMid.x <= bronRef.position.x + bw &&
          doelMid.y >= bronRef.position.y &&
          doelMid.y <= bronRef.position.y + bh;
      }
      edges.push({
        ...(verborgen ? { hidden: true } : {}),
        id: `conn:${el.id}`,
        source: bronVoorkomenId,
        target: doelVoorkomenId,
        // Expliciete handles winnen; anders de kortste weg (of de lus-default).
        sourceHandle:
          bronHandle || (isLus ? `source-${lusHoek ? LUS_HOEKEN[lusHoek][0] : "top"}` : `source-${besteZijde(bronMid, doelMid)}`),
        targetHandle:
          doelHandle || (isLus ? `target-${lusHoek ? LUS_HOEKEN[lusHoek][1] : "right"}` : `target-${besteZijde(doelMid, bronMid)}`),
        data: {
          connectorId: el.id,
          // Handmatige knikpunten (ctrl-klik; alleen in deze directe gedaante —
          // de gematerialiseerde gedaante heeft het anker al als handvat).
          knikken:
            Array.isArray(lijn.knikken) && lijn.knikken.length ? lijn.knikken : null,
          presentatie: {
            ...basisPresentatie,
            // Per-connector lijnvorm (contextmenu) wint van het type-default;
            // een lus is standaard hoekig (het nette EA-oortje).
            vorm: lijn.vorm || (isLus ? "hoekig" : basisPresentatie.vorm),
            // Orthogonal Rounded (08-12): afgeronde hoeken, per diagram of van het type.
            hoeken: lijn.hoeken ?? basisPresentatie.hoeken ?? null,
            // Verschuiving langs de zijden (per diagram, 06-11); zonder waarde spreidt
            // spreidParallel() hieronder meer lijnen tussen hetzelfde paar.
            ...(typeof lijn.verschuiving === "number" ? { verschuiving: lijn.verschuiving } : {}),
            // Boomstijl met de ouder aan het doel (generalisatie: kind → ouder, 07-11).
            ...(lijn.boomOuder === "doel" ? { boomOuder: "doel" } : {}),
            zwevendBron,
            zwevendDoel,
            ...(lusHoek ? { lusHoek } : {}),
            // Door de gebruiker (of het type) vastgezette zijde: een haakse lijn met knikken
            // (Orthogonal Square, haakseLijn.js) houdt dat uiteinde op zijn handle.
            ...(bronHandle ? { bronVast: true } : {}),
            ...(doelHandle ? { doelVast: true } : {}),
            // Echte omtrek (ruit/ellips) voor het aanhechtpunt — zie zwevendeRand.
            ...(elementTypesById[elements[el.source]?.elementType]?.omtrek ? { bronOmtrek: elementTypesById[elements[el.source].elementType].omtrek } : {}),
            ...(elementTypesById[elements[el.target]?.elementType]?.omtrek ? { doelOmtrek: elementTypesById[elements[el.target].elementType].omtrek } : {}),
            // Toppen of snijpunt (ElementType.aanhechtpunten, default uit de omtrek).
            ...(aanhechtpuntenVan(elementTypesById[elements[el.source]?.elementType]) === "toppen" ? { bronToppen: true } : {}),
            ...(aanhechtpuntenVan(elementTypesById[elements[el.target]?.elementType]) === "toppen" ? { doelToppen: true } : {}),
            labels: metOffsets(kaalLabels),
          },
        },
      });
      continue;
    }

    // ── Gematerialiseerde gedaante: anker + box + 3 edges ──────────────────
    const connRef = nodeRefs.get(el.id)?.[0] || null;
    const connVoorkomenId = connRef ? voorkomenId(connRef) : el.id;
    // Zelf-relatie met velden (associatieklasse op een oortje, Mark 06-11: ArtefactAfhankelijkheid
    // op Artefact): het midden van bron en doel ligt ín de entiteit, dus beide lijnen hadden lengte
    // nul. Het anker gaat rechtsboven buiten de entiteit; een opgeslagen anker binnen de entiteit
    // (bv. na een import) telt niet.
    const isLusM = el.source === el.target;
    const bronW = bronRef?.size?.width ?? maten?.[bronVoorkomenId]?.width ?? maten?.[el.source]?.width ?? 200;
    const bronH = bronRef?.size?.height ?? maten?.[bronVoorkomenId]?.height ?? maten?.[el.source]?.height ?? 80;
    // Absoluut (ook binnen een container), afgeleid van het midden.
    const bronRect = { x: bronMid.x - bronW / 2, y: bronMid.y - bronH / 2, w: bronW, h: bronH };
    const binnenBron = (p) => p && p.x + 7 >= bronRect.x && p.x + 7 <= bronRect.x + bronRect.w && p.y + 7 >= bronRect.y && p.y + 7 <= bronRect.y + bronRect.h;
    const lusAnker = { x: bronRect.x + bronRect.w + 60 - 7, y: bronRect.y - 60 - 7 };
    const ankerPos = (isLusM ? (!binnenBron(connRef?.ankerPosition) && connRef?.ankerPosition) || lusAnker : connRef?.ankerPosition) || {
      x: (bronMid.x + doelMid.x) / 2 - 7,
      y: (bronMid.y + doelMid.y) / 2 - 7,
    };
    const ankerId = `${ANKER_PREFIX}${el.id}`;

    extraNodes.push({
      id: ankerId,
      position: ankerPos,
      connectorId: el.id,
      soort: "anker",
    });
    if (!connRef) {
      // Box nog niet op het diagram geplaatst → gecentreerd onder het anker.
      extraNodes.push({
        id: el.id,
        // Bij een lus rechts van het anker (onder het anker zou hij op de entiteit liggen).
        position: isLusM ? { x: ankerPos.x + 60, y: ankerPos.y - 30 } : { x: ankerPos.x - 93, y: ankerPos.y + 90 },
        connectorId: el.id,
        soort: "box",
      });
      // Bekend als voorkomen, zodat een lijn die aan dit vak vastzit het vindt.
      nodeRefs.set(el.id, [{ elementId: el.id, position: extraNodes[extraNodes.length - 1].position }]);
    }

    const ankerMid = { x: ankerPos.x + 7, y: ankerPos.y + 7 };
    edges.push({
      id: `conn:${el.id}:bron`,
      source: bronVoorkomenId,
      target: ankerId,
      sourceHandle: bronHandle || (isLusM ? "source-top" : `source-${besteZijde(bronMid, ankerMid)}`),
      targetHandle: isLusM ? "target-left" : `target-${besteZijde(ankerMid, bronMid)}`,
      data: {
        connectorId: el.id,
        // markerStart (bv. ruit) blijft in de gematerialiseerde gedaante
        // zichtbaar aan de bronzijde.
        presentatie: {
          lijn: "solid",
          vorm: lijn.vorm || (isLusM ? "hoekig" : basisPresentatie.vorm),
          hoeken: lijn.hoeken ?? basisPresentatie.hoeken ?? null,
          kleur: basisPresentatie.kleur || "#64748b",
          markerStart: basisPresentatie.markerStart,
          zwevendBron,
          labels: metOffsets(labels.bron || []),
        },
      },
    });
    edges.push({
      id: `conn:${el.id}:doel`,
      source: ankerId,
      target: doelVoorkomenId,
      sourceHandle: isLusM ? "source-bottom" : `source-${besteZijde(ankerMid, doelMid)}`,
      targetHandle: doelHandle || (isLusM ? "target-right" : `target-${besteZijde(doelMid, ankerMid)}`),
      data: {
        connectorId: el.id,
        presentatie: {
          lijn: "solid",
          vorm: lijn.vorm || (isLusM ? "hoekig" : basisPresentatie.vorm),
          hoeken: lijn.hoeken ?? basisPresentatie.hoeken ?? null,
          kleur: basisPresentatie.kleur || "#64748b",
          markerEnd: basisPresentatie.markerEnd ?? (el.data?.directioneel ? "pijl-open" : null),
          zwevendDoel,
          labels: metOffsets(labels.doel || []),
        },
      },
    });
    const boxRef = connRef || extraNodes.find((n) => n.soort === "box" && n.id === el.id);
    const boxMid = boxRef ? midden({ position: boxRef.position, size: boxRef.size }) : ankerMid;
    edges.push({
      id: `conn:${el.id}:link`,
      source: ankerId,
      target: connVoorkomenId,
      sourceHandle: `source-${besteZijde(ankerMid, boxMid)}`,
      targetHandle: `target-${besteZijde(boxMid, ankerMid)}`,
      data: {
        connectorId: el.id,
        presentatie: { lijn: "dash-4-3", kleur: "#94a3b8", labels: [] },
      },
    });
  }
  spreidParallel(edges);
  return { edges, extraNodes };
}

/** Afstand (px) tussen naast elkaar gespreide lijnen tussen hetzelfde paar. */
export const SPREIDING = 28;

/**
 * Meer kale lijnen tussen hetzelfde paar elementen (bv. twee relaties Partij ↔ MedischAdvies)
 * vielen over elkaar. Lijnen zonder eigen verschuiving, zonder knikken en geen lus waaieren nu
 * uit rond het midden, in vaste volgorde (connector-id), zoals EA dat doet. Een lijn met een
 * eigen verschuiving (versleept) telt niet mee. Muteert de edges.
 */
function spreidParallel(edges) {
  const groepen = new Map();
  for (const e of edges) {
    const p = e.data?.presentatie;
    if (!p || !e.id.startsWith("conn:") || e.id.split(":").length !== 2) continue; // alleen de kale gedaante
    if (e.source === e.target || e.data?.knikken || typeof p.verschuiving === "number" || e.hidden) continue;
    const sleutel = [e.source, e.target].sort().join("|");
    if (!groepen.has(sleutel)) groepen.set(sleutel, []);
    groepen.get(sleutel).push(e);
  }
  for (const groep of groepen.values()) {
    if (groep.length < 2) continue;
    groep.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    groep.forEach((e, i) => {
      e.data = { ...e.data, presentatie: { ...e.data.presentatie, verschuiving: Math.round((i - (groep.length - 1) / 2) * SPREIDING) } };
    });
  }
}
