/**
 * DiagramCanvas (diagramcore) — dunne React Flow-wrapper voor de generieke motor.
 *
 * Props-gedreven en store-loos; kent geen profiel. Alles komt binnen via props:
 *
 *   diagramType        — DiagramType-descriptor (element-/field-type-lookups)
 *   elements           — Record<id, Element> (model/schema.js)
 *   diagram            — Diagram (nodes/edges/viewport)
 *   bewerkbaar?        — false (default, fase 1-spiegel) | true (fase 2)
 *   verbindingsType?   — expliciet gekozen connector-ElementType-id (taakbalk
 *                        "Verbinding"); null → automatisch afleiden uit de regels
 *   onSelectElement?   — (element|null) => void
 *   onAchtergrondKlik? — () => void — klik op de lege achtergrond (de host toont dan bv. de
 *                        eigenschappen van het diagram; Mark, 06-11)
 *   onNodePositie?     — (elementId, {x,y}) => void          (na slepen)
 *   onNodeSize?        — (voorkomenId, {width,height}, positie|null) => void — na
 *                        resizen; `positie` (absoluut) als de node daarbij
 *                        verschoof (linker-/bovenrand getrokken)
 *   onVerbind?         — ({connectorType, source, target, sourceHandle, targetHandle}) => void
 *   onVerwijder?       — (elementIds: string[], losseConnectorIds: string[]) => void
 *   onVoorVerwijder?   — (elementIds, losseConnectorIds) => string[]: de ids die blijven staan
 *                        (Delete op selectie; de lijnen van die nodes zitten er niet in,
 *                        alleen lijnen die zelf geselecteerd waren — één undo-stap)
 *   onViewport?        — ({x,y,zoom}) => void                (na pannen/zoomen)
 *   onHangConnectorOm? — (connectorId, {source, target, sourceHandle, targetHandle, bronNodeId, doelNodeId}) => void
 *                         (de node-id's: het voorkomen waarop het uiteinde nu zit)
 *                        — uiteinde van een lijn elders aangehecht (§31.5)
 *   onMaakEnVerbind? — ({elementTypeId, positie, connectorType, bronId, bronHandle, omgekeerd}) => void
 *                        — magic link op het lege vlak: nieuw element + verbinding (§31.8)
 *   onVerbindMetLijn? — ({bronId, connectorId, punt}) => void — een verbindsleep losgelaten op een
 *                        lijn; alleen gezet als het profiel hooks.naVerbindenMetLijn heeft (09-12)
 *   onRandAanhechting? — (elementId, ouderId|null, {x,y}) => void — rand-element
 *                        aangehecht (positie relatief) of losgemaakt (absoluut)
 *   onNodeDoubleClick? — (element) => boolean|void — gedragsverwijzing openen (alleen
 *                        bij een gevulde verwijzing), of bij een type met `uitwerking`
 *                        de eerste uitwerking uit de projectboom (geeft dan `true`);
 *                        anders start dubbelklik het inline hernoemen
 *   onSchuifVeld?      — (elementId, veldSleutel, "omhoog"|"omlaag") => nieuweSleutel|null —
 *                        veld (attribuut) herordenen vanuit het inline-veld (Ctrl+↑/↓)
 *   onNodeMaten?       — ({voorkomenId → {width,height}}) => void — zelfde
 *                        breedte/hoogte/maat op de selectie (één stap)
 *   onHernoem?         — (elementId, naam, veldSleutel|null) => void — inline
 *                        hernoemd (F2, dubbelklik of klik op de naam); met
 *                        veldSleutel "<compartmentType>:<index>" is het de
 *                        naam van dat veld (klik op een attribuut). Zie inlineNaam.js
 *
 * Edges = geïmporteerde presentatie-edges (diagram.edges, fase 1-adapter)
 *       + gematerialiseerde connector-elementen (materialiseerConnectoren).
 */
import { useMemo, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  useReactFlow,
  useStore as useRFStore,
  useStoreApi,
  getNodesBounds,
  ViewportPortal,
} from "@xyflow/react";
import { createPortal } from "react-dom";
import { exporteerViewport } from "../export/exporteerCanvas.js";
import { maakExportFilter } from "../export/exportFilter.js";
import { tekenBounds } from "../export/tekenBounds.js";
import "@xyflow/react/dist/style.css";
import "../styles/diagramcore.css";
import "../tekenaar/basisVormen.js"; // registreert de basis-ShapeTypes en de bibliotheek-renderers
import ElementNode from "./ElementNode.jsx";
import { TekenContext, sjabloonBegrensdeMaat } from "./SjabloonShape.jsx";
import { stapelVanGehelen } from "../tekenaar/delenBinnen.js";
import { herrouteerNaVerplaatsing } from "./haakseLijn.js";
import { InlineNaamContext, isVlakHandle } from "./inlineNaam.js";
import ConnectorEdge from "./ConnectorEdge.jsx";
import { weigeringTekst } from "./afbakening.js";
import { materialiseerConnectoren, vindConnectorType, vindConnectorTypes, geweigerdDoorAfbakening, ANKER_PREFIX, effectieveConnectorGedaante, uiteindeConnectoren, normaliseerHandle, geimporteerdeEdges } from "./materialiseerConnectoren.js";
import { voorkomenId, voorkomensPerElement } from "../model/voorkomens.js";
import { bepaalNesting, nakomelingenVan, containerVanElementen } from "./nesting.js";
import { bepaalOpnames, verrijkElement } from "./opname.js";

import { ELEMENT_REF_MIME } from "./externDrop.js";
import { rasterVan, opRasterpunt } from "./raster.js";

/** Intern core-ElementType voor de synthetische anker-nodes (ASOC-patroon). */
const ANKER_ELEMENT_TYPE = {
  id: "__anker",
  label: "Anker",
  shape: "anker",
  handleStijl: "onzichtbaar",
  resizebaar: false,
};
import { berekenUitlijning, berekenRasterSnap, berekenMaten, MAAT_MODES } from "../layout/uitlijnen.js";
import { skinElementType } from "../model/shapeSet.js";
import { doorklikVan } from "../model/verwijstNaar.js";
import { valideerElement } from "../model/validatie.js";

const nodeTypes = { element: ElementNode };
const edgeTypes = { connector: ConnectorEdge };

/** "#rrggbb" → rgba met alpha (voor subtiele kader-preview in de minimap). */
function hexTransparant(hex, alpha) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return `rgba(148, 163, 184, ${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Minimap-preview per node: de vorm volgt de ShapeType — een bol wordt een
 * cirkel, een kader blijft een subtiel transparant vlak (ook mét eigen
 * achtergrondkleur), de rest een rechthoek in de elementkleur.
 */
function MiniMapNode({ id, x, y, width, height }) {
  const node = useRFStore((s) => s.nodeLookup?.get(id));
  const et = node?.data?.elementType;
  const el = node?.data?.element;
  if (et?.achtergrond) {
    return (
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={4}
        fill={el?.data?.achtergrondKleur ? hexTransparant(el.data.achtergrondKleur, 0.22) : "rgba(148, 163, 184, 0.18)"}
        stroke={el?.data?.kleur || "#94a3b8"}
        strokeWidth={1}
      />
    );
  }
  const vulling = el?.data?.kleur || et?.kleur || "#e2e8f0";
  if (et?.shape === "bol") {
    return (
      <circle cx={x + width / 2} cy={y + height / 2} r={Math.min(width, height) / 2} fill={vulling} />
    );
  }
  return <rect x={x} y={y} width={width} height={height} rx={2} fill={vulling} />;
}

function bouwLookups(diagramType) {
  const elementTypesById = {};
  // De profiel-default voor randAanhechting hier één keer inbakken, zodat al
  // het verderop liggende werk (materialisatie, edge) alleen nog naar het
  // elementtype hoeft te kijken.
  const randDefault = diagramType?.randAanhechting || "zijden";
  for (const et of diagramType?.elementTypes || []) {
    elementTypesById[et.id] = et.randAanhechting
      ? et
      : { ...et, randAanhechting: randDefault };
  }
  const fieldTypesById = {};
  for (const ft of diagramType?.fieldTypes || []) fieldTypesById[ft.id] = ft;
  const compartmentTypesById = {};
  for (const et of diagramType?.elementTypes || []) {
    for (const ct of et.compartments || []) compartmentTypesById[ct.id] = ct;
  }
  return { elementTypesById, fieldTypesById, compartmentTypesById };
}

function CanvasBinnenkant({
  diagramType,
  elements,
  diagram,
  viewport = null,
  bewerkbaar = false,
  verbindingsType = null,
  selectieId = null,
  onSelectElement,
  onAchtergrondKlik,
  onVerschuifLijn,
  onNodePositie,
  onNodePosities,
  onNodeSize,
  onVerbind,
  onVerwijder,
  onVoorVerwijder,
  onVerwijderConnectoren,
  onNormaliseer,
  onViewport,
  onLabelOffset,
  onKnikken,
  onHangConnectorOm,
  onMaakEnVerbind,
  onVerbindMetLijn,
  onContainerDrop,
  onRandAanhechting,
  onNodeDoubleClick,
  opRaster = false,
  onPlaatsKlik,
  onHernoem,
  onSchuifVeld,
  onNodeMaten,
  onExternDrop,
  shapeSet,
  layoutApiRef,
  bouwContextMenu,
}) {
  const lookups = useMemo(() => {
    const basis = bouwLookups(diagramType);
    // Shape-set (P07): een gekozen set overschrijft per elementtype de vorm —
    // zelfde Definitie, andere gedaante (bv. MIM-vormgrammatica vs klassiek).
    // Een entry is een volledige "skin": shape + icoon + kleur. Terugwaarts
    // compatibel: een kale string telt als alleen-shape.
    if (!shapeSet) return basis;
    const overlay = { ...basis.elementTypesById };
    for (const [etId, waarde] of Object.entries(shapeSet)) {
      if (overlay[etId] && waarde) overlay[etId] = skinElementType(overlay[etId], waarde);
    }
    return { ...basis, elementTypesById: overlay };
  }, [diagramType, shapeSet]);
  const { getNodes, getInternalNode, screenToFlowPosition, getViewport, setViewport } = useReactFlow();
  const rfStoreApi = useStoreApi();
  // Contextmenu (rechtsklik): positie in schermcoördinaten, of null.
  const [contextMenu, setContextMenu] = useState(null);
  // Open submenu (één niveau; item met `sub: [...]`, bv. Auto-layout ▸): sleutel, items en
  // positie naast het ouder-item. Sluit mee met het menu.
  const [subMenu, setSubMenu] = useState(null);
  useEffect(() => setSubMenu(null), [contextMenu]);
  useEffect(() => {
    if (!contextMenu) return;
    const dicht = (e) => {
      if (!e.target.closest?.(".dc-contextmenu")) setContextMenu(null);
    };
    const esc = (e) => e.key === "Escape" && !e.defaultPrevented && setContextMenu(null);
    window.addEventListener("pointerdown", dicht, true);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", dicht, true);
      window.removeEventListener("keydown", esc);
    };
  }, [contextMenu]);

  // Opname (opname.js): welke deel-voorkomens op dít diagram ín hun geheel
  // staan. Die renderen niet als node; het geheel toont ze als sub-vak.
  const opnames = useMemo(
    () => bepaalOpnames(elements, diagram, lookups.elementTypesById),
    [elements, diagram, lookups]
  );

  // Afgeleide weergave-compartimenten (bv. overgeërfde velden) via de
  // profiel-hook elementType.hooks.extraCompartimenten(element, ctx), plus
  // de sub-vakken van opgenomen delen.
  const verrijk = useCallback(
    // Dezelfde functie als de tekenaar (opname.js), zodat een plaatje toont wat het canvas toont.
    (element, elementType) => verrijkElement(element, elementType, { elements, opnames, elementTypesById: lookups.elementTypesById }),
    [elements, opnames, lookups]
  );

  // Nodes als interne React Flow-state, gevoed vanuit de props. Nodig omdat
  // selectie en slepen via node-changes lopen; de store blijft de waarheid
  // (posities gaan bij dragstop via onNodePositie terug).
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  // Inline bewerken: { nodeId, veld: sleutel|null } | null — en een wachtend
  // verzoek dat het nodes-effect ná de eerstvolgende rebuild toepast (zie
  // InlineNaamContext.schuifVeld).
  const [hernoem, setHernoem] = useState(null);
  const wachtendHernoemRef = useRef(null);

  // Programmatische selectie (bv. klik in een projectboom) vs. canvas-echo:
  // selectiePropRef ziet wanneer de selectieId-prop wijzigt; gemeldeSelectieRef
  // onthoudt de laatst gemelde/gezette selectie-handtekening zodat
  // handleSelectionChange geen oude canvas-selectie terug de context in duwt
  // (dat hield elke nieuwe boomselectie op de eerste geselecteerde vast).
  const selectiePropRef = useRef(selectieId);
  // Het diagram waarvan de huidige React Flow-nodes zijn (zie de node-rebuild hieronder).
  const nodesDiagramRef = useRef(null);
  const gemeldeSelectieRef = useRef("");
  // Programmatische selectie van een element dat (nog) niet op de canvas
  // staat — bv. net aangemaakt: de prop wijzigt vóór de node bestaat. Zodra
  // de node verschijnt, wordt hij alsnog geselecteerd (zie nodes-effect).
  const wachtendeSelectieRef = useRef(null);
  const selectieSig = (nodeIds, edgeIds = []) =>
    nodeIds.slice().sort().join("|") + "//" + edgeIds.slice().sort().join("|");

  // Gemeten node-maten (React Flow): de kortste-weg-keuze rekent daarmee in
  // plaats van met de 200×80-schatting — anders kiest hij bij brede/lage
  // nodes de verkeerde zijde (Marks normaliseer-melding, 2026-07-04).
  const [maten, setMaten] = useState({});
  useEffect(() => {
    const volgende = {};
    for (const n of nodes) {
      if (n.measured?.width) {
        volgende[n.id] = { width: n.measured.width, height: n.measured.height };
      }
    }
    setMaten((huidig) => {
      const items = Object.entries(volgende);
      const zelfde =
        items.length === Object.keys(huidig).length &&
        items.every(([k, v]) => huidig[k]?.width === v.width && huidig[k]?.height === v.height);
      return zelfde ? huidig : volgende;
    });
  }, [nodes]);

  // Connector-materialisatie: kale edges + (bij velden) anker/box-structuur.
  const gematerialiseerd = useMemo(
    () => materialiseerConnectoren(elements, diagram, lookups.elementTypesById, maten),
    [elements, diagram, lookups, maten]
  );

  // Nesting (§31.3): leden die ín hun container liggen renderen als React
  // Flow-kind daarvan — ze reizen mee en blijven binnen de rand. De store
  // houdt absolute posities; omrekenen gebeurt hier en bij dragstop.
  const nesting = useMemo(
    () => bepaalNesting(elements, diagram, lookups.elementTypesById, maten),
    [elements, diagram, lookups, maten]
  );
  // Een geheel met een deel in zijn buik (delenBinnen.js, 06-12) ligt onder zijn delen: nesting
  // als weergave van een compositie of aggregatie, geen lidmaatschap.
  const stapel = useMemo(
    () =>
      stapelVanGehelen(
        elements,
        diagram,
        lookups.elementTypesById,
        (ref) => ({ w: ref.size?.width ?? maten?.[voorkomenId(ref)]?.width ?? 200, h: ref.size?.height ?? maten?.[voorkomenId(ref)]?.height ?? 80 }),
        voorkomenId
      ),
    [elements, diagram, lookups, maten]
  );
  // Alt ingedrukt = begrenzing tijdelijk uit, zodat je een lid over de rand
  // van zijn container kunt tillen (loslaten erbuiten = losmaken).
  const [altTilt, setAltTilt] = useState(false);
  // Shift bij het loslaten van een lijn = aanhechting vastzetten (zie
  // handleVoorOpslag). Een ref: onConnect krijgt zelf geen event mee.
  const shiftRef = useRef(false);
  // Shift ingedrukt = verbind-modus: de hele vorm is grijpplek voor een lijn
  // (vlak-handle, zie inlineNaam.js) — als state, want het stuurt een
  // CSS-klasse op de canvas. Zolang er een lijn gesleept wordt (`verbindt`)
  // is ook zonder Shift élke plek op een doelvorm losplek.
  const [shiftVast, setShiftVast] = useState(false);
  const verbindt = useRFStore((s) => !!s.connection?.inProgress);
  useEffect(() => {
    const zet = (e) => {
      setAltTilt(!!e.altKey);
      setShiftVast(!!e.shiftKey);
      shiftRef.current = !!e.shiftKey;
    };
    const uit = () => {
      setAltTilt(false);
      setShiftVast(false);
      shiftRef.current = false;
    };
    window.addEventListener("keydown", zet);
    window.addEventListener("keyup", zet);
    window.addEventListener("blur", uit);
    return () => {
      window.removeEventListener("keydown", zet);
      window.removeEventListener("keyup", zet);
      window.removeEventListener("blur", uit);
    };
  }, []);
  /** Absolute flow-positie van een (mogelijk geneste) React Flow-node. */
  const absVan = useCallback(
    (n) => getInternalNode(n.id)?.internals?.positionAbsolute || n.position,
    [getInternalNode]
  );
  // Resize-einde vanuit ElementNode: maat + (absolute) positie in één melding,
  // zodat de activiteit ze in één store-stap kan opslaan.
  const handleNodeResize = useCallback(
    (nodeId, size, relPositie) => {
      if (!onNodeSize) return;
      const intern = getInternalNode(nodeId);
      const ouder = intern?.parentId ? getInternalNode(intern.parentId) : null;
      const positie =
        relPositie && ouder?.internals?.positionAbsolute
          ? { x: ouder.internals.positionAbsolute.x + relPositie.x, y: ouder.internals.positionAbsolute.y + relPositie.y }
          : relPositie || null;
      onNodeSize(nodeId, size, positie ? { x: Math.round(positie.x), y: Math.round(positie.y) } : null);
    },
    [onNodeSize, getInternalNode]
  );

  useEffect(() => {
    // Element-ids op dít diagram — een rand-element (randVan) kan alleen
    // parent-relatief renderen als zijn gastheer hier ook staat.
    const voorkomens = voorkomensPerElement(diagram?.nodes || []);
    const opDiagram = new Set(voorkomens.keys());
    // Connectoren waar een andere lijn aan vastzit: die tonen als vak.
    const uiteinden = uiteindeConnectoren(elements, diagram);
    const flowNodes = (diagram?.nodes || [])
      .map((ref) => {
        const element = elements[ref.elementId];
        if (!element) return null;
        const elementType = lookups.elementTypesById[element.elementType];
        if (!elementType) return null;
        // Een connector in de lijn-gedaante heeft geen box-node: zijn
        // lidmaatschap bewaart alleen posities voor als hij weer een box
        // wordt. De gedaante is per diagram overschrijfbaar (ASOC-principe).
        if (elementType.isConnector && effectieveConnectorGedaante(element, diagram, uiteinden) !== "box") {
          return null;
        }
        // Opgenomen in zijn geheel (opname): geen eigen node; het lidmaatschap
        // bewaart positie en maat voor als het deel weer losgemaakt wordt.
        if (opnames.ingebedVoorkomens.has(voorkomenId(ref))) return null;
        // Rand-aanhechting (§3.1): een aangehecht rand-element rendert als
        // React Flow-kind van zijn gastheer (position = relatief) en beweegt
        // dus automatisch mee. De aanhechting zelf gebeurt in dragstop.
        const randVanElement =
          elementType.randElement && element.data?.randVan && opDiagram.has(element.data.randVan)
            ? element.data.randVan
            : null;
        // Rand-elementen blijven in C0 enkelvoudig. Bij meerdere voorkomens
        // van de gastheer hechten ze aan diens eerste voorkomen.
        const randVan = randVanElement ? voorkomenId(voorkomens.get(randVanElement)?.[0]) : null;
        // Nesting: positie relatief aan het container-voorkomen (de store
        // blijft absoluut), begrensd door de container tenzij Alt = tillen.
        const containerVk = randVan ? null : nesting.ouderVan.get(voorkomenId(ref)) || null;
        const containerRef = containerVk
          ? (diagram?.nodes || []).find((k) => voorkomenId(k) === containerVk)
          : null;
        const absoluut = ref.position || { x: 0, y: 0 };
        return {
          id: voorkomenId(ref),
          type: "element",
          position: containerRef?.position
            ? { x: absoluut.x - containerRef.position.x, y: absoluut.y - containerRef.position.y }
            : absoluut,
          ...(randVan ? { parentId: randVan, zIndex: 20 } : {}),
          ...(containerRef?.position
            ? { parentId: containerVk, ...(altTilt ? {} : { extent: "parent" }) }
            : {}),
          // Grootte per diagram-lidmaatschap (metamodel: Position.elementSize).
          // `--dc-node-max: none` heft de automatische breedtegrens van
          // .dc-node op: wie zelf een maat kiest, wordt niet teruggeduwd naar
          // de wrap-grens waar niet-geresizede nodes op staan.
          // Een ingeklapt voorkomen (gedaante, bv. lollipop-bolletje) negeert
          // de bewaarde maat: die hoort bij de volledige gedaante en komt
          // terug zodra het voorkomen weer wordt uitgeklapt.
          // --dc-node-min: ElementType.minBreedte stuurt ook de CSS-minimum-
          // breedte van de shape (.dc-node), niet alleen de resizer — anders
          // kon bv. een activity-actie niet smaller dan 180px (2026-10-07).
          style: {
            ...(ref.size && (!ref.gedaante || ref.gedaante === "kop" || ref.gedaante === "vol")
              ? { ...sjabloonBegrensdeMaat(elementType.shape, elementType, ref.size, element), "--dc-node-max": "none" }
              : {}),
            ...(elementType.minBreedte ? { "--dc-node-min": `${elementType.minBreedte}px` } : {}),
            ...(elementType.minHoogte ? { "--dc-node-min-h": `${elementType.minHoogte}px` } : {}),
            // Een bewaarde maat kleiner dan het minimum wint (EA-import: een
            // BPMN-taak van 70 punten in een subproces werd 180px breed en
            // overlapte zijn buurman — Mark, 10-10).
            ...(ref.size && (!ref.gedaante || ref.gedaante === "kop" || ref.gedaante === "vol") && ref.size.width < (elementType.minBreedte || 180)
              ? { "--dc-node-min": `${ref.size.width}px` }
              : {}),
            ...(ref.size && (!ref.gedaante || ref.gedaante === "kop" || ref.gedaante === "vol") && elementType.minHoogte && ref.size.height < elementType.minHoogte
              ? { "--dc-node-min-h": `${ref.size.height}px` }
              : {}),
          },
          // Achtergrond-elementen (kaders) starten diep onder de rest (-10);
          // de handmatige z-order (contextmenu) telt daar bovenop, zodat ook
          // kaders onderling naar voren/achteren kunnen.
          // Notities liggen bovenop (5): een levenslijn of kader dat later in
          // de volgorde komt, tekende er anders dwars doorheen (Mark, 14-10).
          // Een geheel met een deel in zijn buik ligt onder zijn delen (stapel, −9 … −1).
          ...(elementType.achtergrond || elementType.shape === "note" || element.data?.zOrde || stapel.has(voorkomenId(ref))
            ? { zIndex: (elementType.achtergrond ? -10 : elementType.shape === "note" ? 5 : stapel.get(voorkomenId(ref)) || 0) + (element.data?.zOrde || 0) }
            : {}),
          // Achtergrondkaders (systeemkader, kader, groepering, laag): het lege
          // binnenvlak is "canvas" — klikken deselecteert, slepen maakt
          // een kader-selectie. Het kader pak je bij naam of rand (zie
          // ElementNode en diagramcore.css .dc-achtergrond-node).
          ...(elementType.achtergrond ? { className: "dc-achtergrond-node" } : {}),
          // Een vast randelement (M3 `randElement.vast`, 09-12: het pootje van een onderdeel) is
          // niet te verslepen en is zelf het handvat: slepen begint een verbinding, zonder Shift
          // en zonder de bolletjes eromheen (diagramcore.css .dc-rand-vast).
          ...(elementType.randElement?.vast ? { draggable: false, className: "dc-rand-vast" } : {}),
          data: {
            element: verrijk(element, elementType),
            elementType,
            bewerkbaar,
            onResize: handleNodeResize,
            // Profielregels met niveau "fout" (bv. een dubbele naam in het domein, 31-10)
            // tonen ook op het canvas een ⚠-badge — niet alleen in de inspector.
            fouten: valideerElement(elementType, element, { elements }).filter((m) => m.niveau === "fout"),
            // Voorkomen-gedaante (samentrekking): ElementNode rendert bv. het
            // lollipop-bolletje in plaats van de volledige shape.
            gedaante: ref.gedaante || null,
            // Compartimenten verbergen (EA "HideAtts", Mark 10-10): per diagram
            // (`diagram.verbergCompartimenten`, Position-default) met per
            // voorkomen een override: gedaante "kop" = verbergen, "vol" = tonen.
            compartimentenVerborgen: ref.gedaante === "kop" || (!!diagram?.verbergCompartimenten && ref.gedaante !== "vol"),
            // Zichtbaarheid (+ - # ~) verbergen op dit diagram (Mark 07-12; EA "Show Qualifiers and
            // Visibility Indicators" uit = HideQuals=1).
            zichtbaarheidVerborgen: !!diagram?.verbergZichtbaarheid,
            // De bewaarde maat ook als gegeven (sjabloonvormen tekenen op die maat; zie
            // SjabloonShape), naast de wrapper-stijl hierboven.
            size: ref.size && (!ref.gedaante || ref.gedaante === "kop" || ref.gedaante === "vol") ? ref.size : null,
            fieldTypesById: lookups.fieldTypesById,
            compartmentTypesById: lookups.compartmentTypesById,
          },
        };
      })
      .filter(Boolean);
    // React Flow eist ouders vóór kinderen in de array: sorteer op
    // nestdiepte (lane in pool, taak in lane); een rand-element komt direct
    // ná zijn gastheer-niveau.
    const diepteVan = (n) =>
      n.parentId ? (nesting.diepte.get(n.id) ?? (nesting.diepte.get(n.parentId) ?? 0) + 1) : 0;
    flowNodes.sort((a, b) => diepteVan(a) - diepteVan(b));

    // Synthetische nodes uit de connector-materialisatie: ankers (klein
    // rondje op de lijn) en auto-geplaatste connector-boxen zonder eigen
    // diagram-lidmaatschap.
    for (const extra of gematerialiseerd.extraNodes) {
      if (extra.soort === "anker") {
        flowNodes.push({
          id: extra.id,
          type: "element",
          position: extra.position,
          data: {
            element: { id: extra.id, naam: "", elementType: "__anker", data: { connectorId: extra.connectorId } },
            elementType: ANKER_ELEMENT_TYPE,
            bewerkbaar,
            fieldTypesById: lookups.fieldTypesById,
            compartmentTypesById: lookups.compartmentTypesById,
          },
        });
      } else if (extra.soort === "box") {
        const element = elements[extra.connectorId];
        const elementType = element ? lookups.elementTypesById[element.elementType] : null;
        if (!element || !elementType) continue;
        flowNodes.push({
          id: element.id,
          type: "element",
          position: extra.position,
          data: {
            element: verrijk(element, elementType),
            elementType,
            bewerkbaar,
            onResize: handleNodeResize,
            fieldTypesById: lookups.fieldTypesById,
            compartmentTypesById: lookups.compartmentTypesById,
          },
        });
      }
    }

    // Behoud selectie én node-identiteit over rebuilds heen. Elke
    // store-wijziging (bv. typen in de inspector) bouwt de nodes opnieuw op;
    // door per id het bestaande node-object als basis te nemen blijven de
    // interne React Flow-velden (measured, dragging, …) bewaard. Zonder dat
    // werden alle nodes opnieuw geïnitialiseerd — met React Flow-fout #015
    // ("trying to drag a node that is not initialized") bij slepen tijdens
    // dat venster, en incidenteel een (transient) leeg canvas doordat de
    // hermeting alles verborg.
    // Wijziging van de selectieId-prop = programmatische selectie (boom,
    // inspector, net geplaatst element): die wint dan van de bewaarde
    // canvas-selectie. Ongewijzigde prop = gewone rebuild: selectie behouden.
    const selectiePropGewijzigd = selectiePropRef.current !== selectieId;
    selectiePropRef.current = selectieId;
    // Alleen een échte, nog niet geselecteerde node op dit diagram
    // rechtvaardigt het vervangen van de canvas-selectie (programmatische
    // selectie vanuit bv. de projectboom). Connector-ids (geselecteerd via
    // edge of ASOC-anker), al geselecteerde nodes (gewone canvas-klik) en
    // elementen die hier niet staan laten de canvas met rust — de
    // echo-demping in handleSelectionChange voorkomt dat een oude selectie
    // de context alsnog overschrijft. (Breder ingrijpen liet de selectie
    // oscilleren.)
    const gedekt = nodes.some(
      (n) => n.selected && (n.data?.element?.id === selectieId || n.id === ANKER_PREFIX + selectieId)
    );
    const doelVoorkomen = flowNodes.find((n) => n.data?.element?.id === selectieId)?.id || null;
    const opDitDiagram = !!doelVoorkomen;
    const programmatisch = selectiePropGewijzigd && !!selectieId && opDitDiagram && !gedekt;
    // Programmatische selectie van een element dat hier níet staat: haal dan
    // de oude node-highlight weg — anders lopen boom en canvas uiteen en
    // "sterft" een klik op de nog geselecteerde node (React Flow meldt geen
    // wijziging). Edges blijven met rust (zie flipper-les hierboven).
    const programmatischElders = selectiePropGewijzigd && !!selectieId && !opDitDiagram && !gedekt;
    if (selectiePropGewijzigd) wachtendeSelectieRef.current = selectieId && !opDitDiagram ? selectieId : null;
    // Ander diagram in hetzelfde canvas (tabwissel; het canvas heeft geen key per diagram): de
    // oude nodes NIET hergebruiken. De node-id is het elementId, dus "Aanvraag" van het vorige
    // diagram nam anders zijn React Flow-maat mee (width/height na resizen, measured): het vak
    // tekende op zijn eigen maat, maar de omhulling en de aanhechtpunten bleven op de oude, en de
    // lijnen eindigden naast het vak in het niets (Mark, 10-11, evenementen-branch: 462 breed van
    // het Besluit-diagram).
    const zelfdeDiagram = nodesDiagramRef.current === (diagram?.id ?? null);
    nodesDiagramRef.current = diagram?.id ?? null;
    setNodes((huidige) => {
      const perIdHuidig = new Map(zelfdeDiagram ? huidige.map((n) => [n.id, n]) : []);
      let geselecteerd = new Set(huidige.filter((n) => n.selected).map((n) => n.id));
      if (programmatisch) {
        // Programmatische selectie (bv. klik in de projectboom) wint: de
        // handtekening vooraf melden zodat de React Flow-echo van deze
        // wijziging de context niet overschrijft.
        geselecteerd = new Set([doelVoorkomen]);
        gemeldeSelectieRef.current = selectieSig([doelVoorkomen]);
      } else if (programmatischElders && geselecteerd.size) {
        geselecteerd = new Set();
        gemeldeSelectieRef.current = selectieSig([]);
      } else if (doelVoorkomen && (!huidige.length || wachtendeSelectieRef.current === selectieId)) {
        // Eerste opbouw, of een programmatische selectie (bv. net geplaatst
        // element) waarvan de node nu pas verschijnt: alsnog markeren, anders
        // "verliest" de inspector het element bij de eerstvolgende rebuild.
        // NIET bij elke rebuild met een lege selectie: een klik op leeg met
        // een paar pixels muisbeweging levert een pan-einde → viewport naar
        // de store → rebuild, terwijl de selectieId-prop nog de oude is. De
        // oude vangregel ("niets geselecteerd → selecteer selectieId") zette
        // de selectie dan terug (gemeld 2026-10-09: "deselect werkt niet").
        geselecteerd = new Set([doelVoorkomen]);
        gemeldeSelectieRef.current = selectieSig([doelVoorkomen]);
      }
      if (doelVoorkomen) wachtendeSelectieRef.current = null;
      return flowNodes.map((n) => {
        const oud = perIdHuidig.get(n.id);
        const selected = geselecteerd.has(n.id);
        if (!oud) return selected ? { ...n, selected: true } : n;
        return {
          ...oud,
          // Tijdens een actieve drag óf resize wint de live positie; de store
          // volgt pas bij dragstop/resize-einde. Resizen hermeet de node →
          // `maten` → deze rebuild; zonder `resizing` hier sprong de node bij
          // trekken aan de boven-/linkerrand elke muisstap terug naar zijn
          // store-positie en kromp hij dus vanaf de onder-/rechterkant
          // (gemeld 2026-10-07: "bovenrand omlaag haalt de onderrand omhoog").
          position: oud.dragging || oud.resizing ? oud.position : n.position,
          style: n.style,
          // De NodeResizer zet tijdens het slepen width/height óp de React Flow-node, en die winnen
          // van `style`. Via `...oud` bleven ze daarna staan: kwam de maat langs een andere weg
          // terug (ongedaan maken, een wijziging van een ander, uitlijnen), dan tekende het vak op
          // de nieuwe maat, maar bleven omhulling en aanhechtpunten op de oude en eindigden de
          // lijnen naast het vak (Mark, 16-11). Buiten een lopende resize beslist de store (style).
          width: oud.resizing ? oud.width : n.width,
          height: oud.resizing ? oud.height : n.height,
          zIndex: n.zIndex,
          data: n.data,
          selected,
          // Rand-aanhechting: expliciet overnemen — `...oud` zou een net
          // toegekende parent wissen (of een losgemaakte juist vasthouden).
          parentId: n.parentId,
          extent: n.extent,
        };
      });
    });
    // Alleen bij zo'n echte node-vervanging ruimen we ook een hangende
    // edge-selectie op (anders meldt die zich later alsnog bij de context).
    // Bij edge-/connector-selecties en gewone canvas-kliks blijven de edges
    // met rust — deselecteren van de zojuist aangeklikte edge liet de
    // selectie flipperen.
    if (programmatisch) {
      setEdges((hd) =>
        hd.some((e) => e.selected) ? hd.map((e) => (e.selected ? { ...e, selected: false } : e)) : hd
      );
    }
    // Wachtend heropenen (schuifVeld): markeren zodra dit element écht
    // vernieuwd is; het heropenen zelf gebeurt in het effect op `nodes`
    // hieronder — de node-data bereikt ElementNode via de React Flow-store,
    // en die loopt één render achter op onze nodes-state.
    const w = wachtendHernoemRef.current;
    if (w && elements[w.elementId] !== w.vorige) w.klaar = true;
  }, [diagram, elements, lookups, gematerialiseerd, opnames, nesting, stapel, altTilt, verrijk, setNodes, bewerkbaar, handleNodeResize, selectieId]);
  useEffect(() => {
    const w = wachtendHernoemRef.current;
    if (!w?.klaar) return;
    wachtendHernoemRef.current = null;
    // Nog één tik: de StoreUpdater van React Flow (kind) heeft de nieuwe
    // nodes nu in zijn store; ElementNode leest daaruit bij de volgende render.
    const t = setTimeout(() => setHernoem({ nodeId: w.nodeId, veld: w.veld }), 0);
    return () => clearTimeout(t);
  }, [nodes]);

  // Edges óók als interne React Flow-state: edge-selectie loopt (net als bij
  // nodes) via changes, en zonder toegepaste changes "plakt" een klik niet —
  // waardoor Delete op een connector nooit kon werken.
  const [edges, setEdges, pasEdgeChangesToe] = useEdgesState([]);

  /** Hangt deze lijn met beide uiteinden aan een geselecteerde node? */
  const heelInSelectie = useCallback(
    (edgeId) => {
      const st = rfStoreApi.getState();
      const e = st.edgeLookup?.get(edgeId);
      if (!e) return false;
      return !!st.nodeLookup?.get(e.source)?.selected && !!st.nodeLookup?.get(e.target)?.selected;
    },
    [rfStoreApi]
  );

  // Kader-selectie (Shift+slepen): React Flow selecteert élke lijn die aan een
  // geselecteerde node hangt — óók lijnen naar elementen buiten het kader. Zo'n
  // "halve" lijn hoort niet bij de selectie: verwijderen sloopt dan stilletjes
  // een verbinding met een element dat je niet had geselecteerd, en een
  // selectie-export zou het kader oprekken tot buiten de selectie. We laten die
  // select-changes vallen zolang het kader open staat.
  const onEdgesChange = useCallback(
    (changes) => {
      if (!rfStoreApi.getState().userSelectionActive) return pasEdgeChangesToe(changes);
      pasEdgeChangesToe(changes.filter((c) => c.type !== "select" || !c.selected || heelInSelectie(c.id)));
    },
    [pasEdgeChangesToe, rfStoreApi, heelInSelectie]
  );

  // Naveegje bij het loslaten van het kader: de node-selectie van de láátste
  // muisbeweging is pas ná die beweging in de store beland, dus daar kan nog
  // een halve lijn tussen zijn geglipt.
  const handleSelectionEnd = useCallback(() => {
    setEdges((es) => {
      let veranderd = false;
      const volgende = es.map((e) => {
        if (!e.selected || heelInSelectie(e.id)) return e;
        veranderd = true;
        return { ...e, selected: false };
      });
      return veranderd ? volgende : es;
    });
  }, [setEdges, heelInSelectie]);
  // Geen groepskader na een selectie-rechthoek (Shift+slepen, Ctrl+A).
  // React Flow tekent dan een blauw kader (NodesSelection) om alle
  // geselecteerde nodes, en dat kader vangt élke klik erbinnen — ook op het
  // lege vlak tussen de elementen. Deselecteren "naast een element" werkte
  // daar dus niet (gemeld 2026-10-09). Zonder dat kader blijven de nodes
  // gewoon geselecteerd: slepen aan één ervan verplaatst ze allemaal,
  // rechtsklik geeft het node-menu, en een klik op leeg deselecteert.
  // onSelectionEnd komt vóór React Flow het kader aanzet, vandaar een
  // abonnement op de store.
  useEffect(
    () =>
      rfStoreApi.subscribe((st) => {
        if (st.nodesSelectionActive) rfStoreApi.setState({ nodesSelectionActive: false });
      }),
    [rfStoreApi]
  );
  useEffect(() => {
    // Geïmporteerde presentatie-edges (diagram.edges), met kortste-weg-handles waar ze
    // ontbreken: dezelfde functie als de tekenaar (materialiseerConnectoren.js).
    const geimporteerd = geimporteerdeEdges(diagram, maten).map((e) => ({
      ...e,
      type: "connector",
      selectable: false, // geïmporteerde presentatie-edges zijn geen elementen
    }));
    // Gematerialiseerde connectoren zijn wél selecteerbaar (en dus met Delete
    // te wissen) zodra de canvas bewerkbaar is.
    const connectorEdges = gematerialiseerd.edges.map((e) => ({
      ...e,
      type: "connector",
      selectable: bewerkbaar,
      // Uiteinden lostrekken (§31.5): alleen de directe gedaante — daar zet
      // de materialisatie het knikken-veld. Bij een ASOC-box zijn de drie
      // edges geen zelfstandige verbinding.
      reconnectable: !!(bewerkbaar && onHangConnectorOm && e.data?.connectorId && e.data.knikken !== undefined),
      // Sleepbare labels (vgl. 0.2): de edge meldt de nieuwe offset per
      // zijde; de activiteit bewaart hem op het connector-element.
      data:
        bewerkbaar && e.data?.connectorId
          ? {
              ...e.data,
              ...(onLabelOffset
                ? { onLabelOffset: (zijde, offset) => onLabelOffset(e.data.connectorId, zijde, offset) }
                : {}),
              // Knikpunten alleen op de directe gedaante (daar zet de
              // materialisatie het knikken-veld, evt. null).
              ...(onKnikken && e.data.knikken !== undefined
                ? { onKnikken: (lijst) => onKnikken(e.data.connectorId, lijst) }
                : {}),
              // Rechte lijn zijwaarts schuiven (06-11): verschuiving per diagram.
              ...(onVerschuifLijn && e.data.knikken !== undefined
                ? { onVerschuifLijn: (n) => onVerschuifLijn(e.data.connectorId, n) }
                : {}),
              // Lijn verticaal verschuiven (hook verschuifConnector, bv.
              // sequence-berichten): de hook levert nieuwe posities per voorkomen.
              ...(() => {
                const conn = elements?.[e.data.connectorId];
                const hook = lookups.elementTypesById[conn?.elementType]?.hooks?.verschuifConnector;
                if (!hook || !onNodePosities) return {};
                return {
                  onVerschuif: (dy) => {
                    const record = hook(conn, dy, { elements, diagram });
                    if (record && Object.keys(record).length) onNodePosities(record);
                  },
                };
              })(),
            }
          : e.data,
    }));
    const flowEdges = [...geimporteerd, ...connectorEdges];
    setEdges((huidige) => {
      const geselecteerd = new Set(huidige.filter((e) => e.selected).map((e) => e.id));
      return flowEdges.map((e) => (geselecteerd.has(e.id) ? { ...e, selected: true } : e));
    });
  }, [diagram, gematerialiseerd, bewerkbaar, setEdges, onLabelOffset, onKnikken, onVerschuifLijn, onHangConnectorOm, maten, elements, lookups, onNodePosities]);

  // Directe kliks altijd melden, óók als React Flow geen selectie-wijziging
  // ziet (node stond intern nog geselecteerd terwijl de inspector inmiddels
  // iets anders toonde via de projectboom — de klik leek dan "dood").
  // Pointer-startpunt van de laatste klik (capture op de wrapper): een klik
  // ná een sleep mag geen inline bewerking starten.
  const klikStartRef = useRef(null);
  /** Uitgesteld hernoemen bij een element met doorklik (zie handleNodeClick). */
  const hernoemTimerRef = useRef(null);
  const handleNodeClick = useCallback(
    (e, node) => {
      if (!node) return;
      const isAnker = node.id.startsWith(ANKER_PREFIX);
      const id = isAnker ? node.id.slice(ANKER_PREFIX.length) : node.data?.element?.id;
      if (onSelectElement) {
        gemeldeSelectieRef.current = selectieSig([node.id]);
        onSelectElement(elements[id] || null, node.id);
      }
      // Klik op de naam (`data-dc-naam`/.dc-naam) of op een veldregel
      // (`data-dc-veld`) = inline bewerken, zoals in de oude IDE. De handles
      // liggen in de DOM bovenop de tekst en winnen dus van deze klik.
      if (!bewerkbaar || !onHernoem || isAnker) return;
      // Ctrl/Shift-klik = (multi)selectie, geen bewerken.
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      const start = klikStartRef.current;
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return;
      // Het teken van een mark achter een veldnaam: de sectie Marks in beeld, niet hernoemen.
      if (e.target?.closest?.("[data-dc-mark]")) {
        // Even later: de klik selecteert het element eerst, en dan pas staat het paneel er.
        setTimeout(() => window.dispatchEvent(new CustomEvent("omnium:marks-toon", { detail: { elementId: id } })), 80);
        return;
      }
      const doel = e.target?.closest?.("[data-dc-veld], [data-dc-naam], .dc-naam");
      if (!doel) return;
      const veld = doel.getAttribute("data-dc-veld") || null;
      // Een element met een doorklik (verwijst naar / gedragsverwijzing): dubbelklik op de naam
      // moet openen, niet hernoemen (Mark, 20-10). Dus pas hernoemen als er geen tweede klik volgt.
      const el = elements[id];
      if (el && doorklikVan(el, lookups.elementTypesById[el.elementType])) {
        clearTimeout(hernoemTimerRef.current);
        hernoemTimerRef.current = setTimeout(() => setHernoem({ nodeId: node.id, veld }), 320);
        return;
      }
      setHernoem({ nodeId: node.id, veld });
    },
    [onSelectElement, elements, bewerkbaar, onHernoem, lookups]
  );
  const handleEdgeClick = useCallback(
    (_e, edge) => {
      if (!onSelectElement || !edge) return;
      const connectorId = edge.data?.connectorId;
      gemeldeSelectieRef.current = selectieSig([], [edge.id]);
      onSelectElement(connectorId ? elements[connectorId] || null : null);
    },
    [onSelectElement, elements]
  );

  // Escape = selectie leegmaken (backlog §31.2). Klikken op het lege vlak
  // deselecteert ook, maar binnen een container (lane, package, stage) ís er
  // geen leeg vlak — elke klik selecteert dan de container — en een
  // kader-selectie liet React Flow's eigen Escape ongemoeid. Niet tijdens
  // typen, en een open contextmenu sluit eerst zichzelf.
  useEffect(() => {
    const esc = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || contextMenu) return;
      const doel = e.target;
      if (doel?.closest?.("input, textarea, select, [contenteditable='true'], [role='dialog']")) return;
      const ietsGeselecteerd =
        getNodes().some((n) => n.selected) || rfStoreApi.getState().edges.some((ed) => ed.selected);
      if (!ietsGeselecteerd) return;
      setNodes((hd) => hd.map((n) => (n.selected ? { ...n, selected: false } : n)));
      setEdges((hd) => hd.map((ed) => (ed.selected ? { ...ed, selected: false } : ed)));
      rfStoreApi.setState({ nodesSelectionActive: false });
      gemeldeSelectieRef.current = selectieSig([]);
      onSelectElement?.(null);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [contextMenu, getNodes, rfStoreApi, setNodes, setEdges, onSelectElement]);

  // Selectievolgorde (laatst geselecteerde achteraan): de maat-modi nemen
  // de maat van de laatst geselecteerde node over (zoals EA), zodat je ook
  // kleiner kunt maken.
  const selectieVolgordeRef = useRef([]);
  const handleSelectionChange = useCallback(
    ({ nodes: sel, edges: selEdges }) => {
      {
        const ids = new Set((sel || []).map((n) => n.id));
        const oud = selectieVolgordeRef.current.filter((id) => ids.has(id));
        const nieuw = [...ids].filter((id) => !oud.includes(id));
        selectieVolgordeRef.current = [...oud, ...nieuw];
      }
      if (!onSelectElement) return;
      // Echo-demping: React Flow meldt de selectie ook na node-rebuilds
      // (nieuwe objecten, zelfde selectie). Alleen échte wijzigingen
      // doorgeven, anders overschrijft de oude canvas-selectie elke
      // programmatische selectie uit de projectboom.
      const sig = selectieSig((sel || []).map((n) => n.id), (selEdges || []).map((e) => e.id));
      if (sig === gemeldeSelectieRef.current) return;
      gemeldeSelectieRef.current = sig;
      if (sel?.length) {
        const eerste = sel[0];
        // Anker aangeklikt → selecteer de achterliggende connector.
        const id = eerste.id.startsWith(ANKER_PREFIX)
          ? eerste.id.slice(ANKER_PREFIX.length)
          : eerste.data?.element?.id;
        onSelectElement(elements[id] || null, eerste.id);
        return;
      }
      // Edge van een connector aangeklikt → selecteer dat connector-element,
      // zodat je een kale connector (bv. lege REL) in de inspector kunt
      // bewerken en er velden aan kunt geven (waarna hij materialiseert).
      const connectorId = selEdges?.find((e) => e.data?.connectorId)?.data?.connectorId;
      onSelectElement(connectorId ? elements[connectorId] || null : null);
    },
    [onSelectElement, elements]
  );

  /**
   * Rand-aanhechting (§3.1) bij dragstop van een enkel rand-element:
   *  - middelpunt binnen (gastheer-rect + marge) → klik vast op de omtrek
   *    (relatieve positie) en meld { ouderId, positie };
   *  - was aangehecht maar buiten elke gastheer → losmaken (absolute positie).
   * Retourneert true als de aanhechting de positie-persist overneemt.
   */
  const verwerkRandAanhechting = useCallback(
    (node) => {
      const elementType = node?.data?.elementType;
      if (!elementType?.randElement || !onRandAanhechting) return false;
      const MARGE = 28;
      const intern = getInternalNode(node.id);
      const abs = intern?.internals?.positionAbsolute || node.position;
      const w = node.measured?.width ?? 24;
      const h = node.measured?.height ?? 24;
      const midden = { x: abs.x + w / 2, y: abs.y + h / 2 };
      const ouderTypes = new Set(elementType.randElement.ouderTypes || []);
      // Kandidaat-gastheren: juiste type, middelpunt binnen rect+marge.
      const kandidaten = getNodes().filter((k) => {
        // Een gastheer mag zelf in een container genest zijn (taak in lane);
        // alleen een ander aangehecht rand-element is geen gastheer.
        if (k.id === node.id || (k.parentId && k.data?.elementType?.randElement)) return false;
        if (!ouderTypes.has(k.data?.element?.elementType)) return false;
        const kw = k.measured?.width ?? 200;
        const kh = k.measured?.height ?? 80;
        const kp = absVan(k);
        return (
          midden.x >= kp.x - MARGE &&
          midden.x <= kp.x + kw + MARGE &&
          midden.y >= kp.y - MARGE &&
          midden.y <= kp.y + kh + MARGE
        );
      });
      if (kandidaten.length) {
        // Kleinste (binnenste) wint, net als bij containers.
        kandidaten.sort(
          (a, b) =>
            (a.measured?.width ?? 200) * (a.measured?.height ?? 80) -
            (b.measured?.width ?? 200) * (b.measured?.height ?? 80)
        );
        const gastheer = kandidaten[0];
        const gw = gastheer.measured?.width ?? 200;
        const gh = gastheer.measured?.height ?? 80;
        const gp = absVan(gastheer);
        let px = Math.min(Math.max(midden.x - gp.x, 0), gw);
        let py = Math.min(Math.max(midden.y - gp.y, 0), gh);
        if (elementType.randElement.klem === "as") {
          // Klem op de verticale as (lijn-achtige gastheren, bv. een
          // sequence-levenslijn): x gecentreerd, y vrij langs de lijn.
          px = gw / 2;
        } else {
          // Projecteer het middelpunt op de omtrek: naar de dichtstbijzijnde
          // zijde duwen (boundary events, entry/exit-points, pins).
          const afstanden = [
            { d: px, zet: () => (px = 0) },
            { d: gw - px, zet: () => (px = gw) },
            { d: py, zet: () => (py = 0) },
            { d: gh - py, zet: () => (py = gh) },
          ];
          afstanden.sort((a, b) => a.d - b.d)[0].zet();
        }
        onRandAanhechting(node.data?.element?.id, gastheer.data?.element?.id, { x: px - w / 2, y: py - h / 2 }, node.id);
        return true;
      }
      if (node.data?.element?.data?.randVan) {
        // Losgesleept: terug naar een vrije (absolute) positie.
        onRandAanhechting(node.data?.element?.id, null, abs, node.id);
        return true;
      }
      return false;
    },
    [onRandAanhechting, getNodes, getInternalNode, absVan]
  );

  // Informeel kader (ElementType.sleeptInhoudMee): bij het begin van een
  // sleep bepalen we welke losse (niet-geneste) nodes met hun middelpunt in
  // het kader liggen; tijdens de sleep schuiven die visueel mee, en bij het
  // loslaten gaan hun posities in één store-stap mee. Geen modelrelatie —
  // alleen het gebaar, anders dan containerVoor (formeel lidmaatschap).
  const meesleepRef = useRef(null);
  const handleNodeDragStart = useCallback(
    (_ev, node, nodes) => {
      meesleepRef.current = null;
      if (!bewerkbaar || !node) return;
      const et = lookups.elementTypesById[node.data?.element?.elementType];
      if (!et?.sleeptInhoudMee) return;
      const gesleept = new Set((nodes?.length ? nodes : [node]).map((n) => n.id));
      const kp = absVan(node);
      const kw = node.measured?.width ?? node.width ?? 0;
      const kh = node.measured?.height ?? node.height ?? 0;
      if (!kw || !kh) return;
      const leden = new Map();
      for (const n of getNodes()) {
        if (n.id === node.id || gesleept.has(n.id) || n.parentId || n.id.startsWith(ANKER_PREFIX)) continue;
        const nEt = lookups.elementTypesById[n.data?.element?.elementType];
        if (nEt?.achtergrond) continue;
        const p = absVan(n);
        const nw = n.measured?.width ?? 0;
        const nh = n.measured?.height ?? 0;
        // Alleen wat kleiner is dan het kader ligt erin. Het midden van een groter vlak kan ook
        // binnen het kader vallen: een deel in de buik van zijn geheel sleepte anders het geheel
        // mee (ArchiMate, 06-12).
        if (nw * nh >= kw * kh) continue;
        const mx = p.x + nw / 2;
        const my = p.y + nh / 2;
        if (mx >= kp.x && mx <= kp.x + kw && my >= kp.y && my <= kp.y + kh) leden.set(n.id, { ...n.position });
      }
      if (leden.size) meesleepRef.current = { kaderId: node.id, start: kp, leden };
    },
    [bewerkbaar, lookups, absVan, getNodes]
  );
  /**
   * Layout-dimensie (M3, plan "Sequence — volgorde in het model" §5.1):
   * `ElementType.layoutDimensie: "x"` beweegt alleen opzij (sequence-
   * levenslijn), `"y"` alleen op en neer. De andere coördinaat blijft wat
   * het diagram bewaart.
   */
  const vastgezet = useCallback(
    (node, pos) => {
      const dim = node?.data?.elementType?.layoutDimensie;
      if (!dim || dim === "xy") return pos;
      const oud = (diagram?.nodes || []).find((k) => voorkomenId(k) === node.id)?.position;
      if (!oud) return pos;
      return dim === "x" ? { x: pos.x, y: oud.y } : { x: oud.x, y: pos.y };
    },
    [diagram]
  );

  const handleNodeDrag = useCallback(
    (_ev, node, nodes) => {
      // Vastgezette dimensie: de sleep zelf al klemmen (niet pas bij loslaten).
      const gesleept = nodes?.length ? nodes : node ? [node] : [];
      const klem = gesleept.filter((n) => n?.data?.elementType?.layoutDimensie && n.data.elementType.layoutDimensie !== "xy");
      if (klem.length) {
        setNodes((hd) =>
          hd.map((n) => {
            const k = klem.find((x) => x.id === n.id);
            if (!k) return n;
            const pos = vastgezet(k, k.position);
            return pos.x === n.position.x && pos.y === n.position.y ? n : { ...n, position: pos };
          })
        );
      }
      const m = meesleepRef.current;
      if (!m || node?.id !== m.kaderId) return;
      const kp = absVan(node);
      const dx = kp.x - m.start.x;
      const dy = kp.y - m.start.y;
      setNodes((hd) =>
        hd.map((n) => {
          const st = m.leden.get(n.id);
          return st ? { ...n, position: { x: st.x + dx, y: st.y + dy } } : n;
        })
      );
    },
    [absVan, setNodes, vastgezet]
  );

  const handleNodeDragStop = useCallback(
    (_ev, node, nodes) => {
      if (!bewerkbaar) return;
      // Bij multi-drag geeft React Flow álle meegesleepte nodes als derde
      // argument — alleen `node` persisteren liet de rest terugspringen.
      const gesleept = nodes?.length ? nodes : node ? [node] : [];
      const meesleep = meesleepRef.current;
      meesleepRef.current = null;
      // Rand-element (enkel gesleept): aanhechten/losmaken persisteert zelf.
      if (gesleept.length === 1 && verwerkRandAanhechting(gesleept[0])) return;
      // Meerdere nodes tegelijk (bv. de levenslijn stond nog geselecteerd toen
      // de activatie werd gesleept, Mark 15-10): elk rand-element hecht toch
      // zelf aan of los; de rest gaat de gewone weg.
      const randAfgehandeld = new Set();
      if (gesleept.length > 1) {
        for (const n of gesleept) if (n?.data?.elementType?.randElement && verwerkRandAanhechting(n)) randAfgehandeld.add(n.id);
      }
      // De store voert absolute posities; een genest lid meldt React Flow
      // relatief aan zijn container → omrekenen. Alleen een aangehecht
      // rand-element bewaart zijn positie relatief (aan zijn gastheer).
      const isAangehechtRand = (n) => !!n.parentId && !!n.data?.elementType?.randElement;
      const record = {};
      for (const n of gesleept) {
        if (!n?.id || randAfgehandeld.has(n.id)) continue;
        record[n.id] = vastgezet(n, isAangehechtRand(n) ? n.position : absVan(n));
      }
      // Container versleept: alle (ook diepere) geneste leden schuiven in de
      // store mee — React Flow verplaatste ze visueel al.
      const opgeslagen = new Map((diagram?.nodes || []).map((k) => [voorkomenId(k), k]));
      for (const n of gesleept) {
        const oud = opgeslagen.get(n?.id)?.position;
        if (!oud || !record[n.id] || isAangehechtRand(n)) continue;
        const dx = record[n.id].x - oud.x;
        const dy = record[n.id].y - oud.y;
        if (!dx && !dy) continue;
        for (const kindId of nakomelingenVan(nesting, n.id)) {
          const kp = opgeslagen.get(kindId)?.position;
          if (kp && !record[kindId]) record[kindId] = { x: kp.x + dx, y: kp.y + dy };
        }
      }
      // Inhoud van een informeel kader (sleeptInhoudMee): dezelfde
      // eindverschuiving als het kader (niet de laatste tussenstand van de
      // sleep — die loopt een muisstap achter), inclusief geneste leden;
      // zelfde record, dus één store-stap.
      if (meesleep && record[meesleep.kaderId]) {
        const dx = record[meesleep.kaderId].x - meesleep.start.x;
        const dy = record[meesleep.kaderId].y - meesleep.start.y;
        for (const [lidId, st] of meesleep.leden) {
          if (record[lidId]) continue;
          record[lidId] = { x: st.x + dx, y: st.y + dy };
          for (const kindId of nakomelingenVan(nesting, lidId)) {
            const kp = opgeslagen.get(kindId)?.position;
            if (kp && !record[kindId]) record[kindId] = { x: kp.x + dx, y: kp.y + dy };
          }
        }
      }
      // Orthogonal Square (haakseLijn.js, plan stap 4, Mark 07-12): de bewaarde knikken van de
      // hoekige lijnen aan de versleepte elementen bijwerken — in dezelfde store-stap (één undo).
      const verplaatst = new Map();
      for (const [id, pos] of Object.entries(record)) {
        const oud = opgeslagen.get(id)?.position;
        if (oud && (pos.x !== oud.x || pos.y !== oud.y)) verplaatst.set(id, { dx: pos.x - oud.x, dy: pos.y - oud.y });
      }
      let lijnPatches = null;
      if (verplaatst.size) {
        const huidig = new Map(getNodes().map((k) => [k.id, k]));
        const rectVoor = (id) => {
          const k = huidig.get(id);
          const w = k?.measured?.width, h = k?.measured?.height;
          if (!k || !w || !h) return null;
          const pos = record[id] && !isAangehechtRand(k) ? record[id] : absVan(k);
          return { x: pos.x, y: pos.y, width: w, height: h };
        };
        const p = herrouteerNaVerplaatsing({ edges, verplaatst, rectVoor });
        if (Object.keys(p).length) lijnPatches = p;
      }
      const ids = Object.keys(record);
      if (ids.length > 1 && onNodePosities) onNodePosities(record, lijnPatches);
      else if (ids.length === 1 && onNodePositie) onNodePositie(ids[0], record[ids[0]], lijnPatches);
      else if (ids.length > 1 && onNodePositie) ids.forEach((id, i) => onNodePositie(id, record[id], i === 0 ? lijnPatches : null));
      // "Slepen ín een package": eindigt een enkele sleep met het middelpunt
      // binnen een container-node (ElementType.containerVoor), meld dat aan
      // de activiteit — die legt de lidmaatschaps-connector of hangt hem om.
      if (onContainerDrop && gesleept.length === 1 && gesleept[0]?.id && !isAangehechtRand(gesleept[0])) {
        const n = gesleept[0];
        const np = record[n.id];
        const mid = {
          x: np.x + (n.measured?.width ?? 200) / 2,
          y: np.y + (n.measured?.height ?? 80) / 2,
        };
        // Eigen nakomelingen zijn geen doel (pool niet in zijn eigen lane).
        const eigen = new Set(nakomelingenVan(nesting, n.id));
        const kandidaten = getNodes().filter((k) => {
          if (k.id === n.id || eigen.has(k.id)) return false;
          const et = lookups.elementTypesById[k.data?.element?.elementType];
          if (!et?.containerVoor) return false;
          const w = k.measured?.width ?? 200;
          const h = k.measured?.height ?? 80;
          const kp = absVan(k);
          return mid.x >= kp.x && mid.x <= kp.x + w && mid.y >= kp.y && mid.y <= kp.y + h;
        });
        if (kandidaten.length) {
          // Bij geneste containers wint de kleinste (binnenste).
          kandidaten.sort(
            (a, b) =>
              (a.measured?.width ?? 200) * (a.measured?.height ?? 80) -
              (b.measured?.width ?? 200) * (b.measured?.height ?? 80)
          );
          onContainerDrop(n.data?.element?.id, kandidaten[0].data?.element?.id);
        } else if (nesting.ouderVan.has(n.id)) {
          // Was genest en is (met Alt) over de rand getild tot buiten elke
          // container → het lidmaatschap vervalt.
          onContainerDrop(n.data?.element?.id, null);
        }
      }
    },
    [bewerkbaar, onNodePositie, onNodePosities, onContainerDrop, getNodes, lookups, verwerkRandAanhechting, absVan, nesting, diagram, vastgezet, edges]
  );
  // (handleNodeDragStart/handleNodeDrag hierboven: informeel kader.)

  // Externe drop (ELEMENT_REF_MIME uit de elementen-/projectbrowser): zoek
  // de node onder de cursor en meld {nodeId|null, ref, positie} — de
  // activiteit beslist (bv. elementType.hooks.ontvangtDrop → levenslijn
  // typeren met instantie-van).
  const handleExternDragOver = useCallback(
    (ev) => {
      if (!onExternDrop) return;
      if (![...(ev.dataTransfer?.types || [])].includes(ELEMENT_REF_MIME)) return;
      ev.preventDefault();
      // dropEffect moet binnen effectAllowed van de bron vallen, anders
      // weigert de browser de drop (verbodsbord). De projectboom en de
      // elementen-browser slepen met "copyMove"; "link" is dan niet toegestaan
      // (gemeld 2026-10-07: elementen uit de boom landden niet op het canvas).
      const toegestaan = ev.dataTransfer.effectAllowed || "all";
      ev.dataTransfer.dropEffect = /all|link|uninitialized/i.test(toegestaan)
        ? "link"
        : /copy/i.test(toegestaan)
          ? "copy"
          : "move";
    },
    [onExternDrop]
  );
  const handleExternDrop = useCallback(
    (ev) => {
      if (!onExternDrop) return;
      const rauw = ev.dataTransfer?.getData(ELEMENT_REF_MIME);
      if (!rauw) return;
      ev.preventDefault();
      let ref = null;
      try {
        ref = JSON.parse(rauw);
      } catch {
        return;
      }
      const punt = screenToFlowPosition({ x: ev.clientX, y: ev.clientY });
      // Kleinste (bovenste) raakvlak wint — zelfde regel als containers.
      const raak = getNodes()
        .filter((n) => {
          const w = n.measured?.width ?? 200;
          const h = n.measured?.height ?? 80;
          const abs = getInternalNode(n.id)?.internals?.positionAbsolute || n.position;
          return punt.x >= abs.x && punt.x <= abs.x + w && punt.y >= abs.y && punt.y <= abs.y + h;
        })
        .sort(
          (a, b) =>
            (a.measured?.width ?? 200) * (a.measured?.height ?? 80) -
            (b.measured?.width ?? 200) * (b.measured?.height ?? 80)
        );
      onExternDrop(raak[0]?.data?.element?.id || null, ref, punt);
    },
    [onExternDrop, screenToFlowPosition, getNodes, getInternalNode]
  );

  // Dubbelklik op een node: gedragsverwijzing (§3.2) — de activiteit opent
  // het gerefereerde diagram (data.gedragDiagramId). Generiek doorgegeven;
  // de activiteit beslist wat "openen" betekent (tab, actief diagram, …).
  // Zonder gevulde verwijzing start dubbelklik het inline hernoemen (F2 doet
  // dat ook, zie onKeyDown op de ReactFlow-wrapper). De toestand gaat via
  // InlineNaamContext naar ElementNode — geen node-rebuild voor één veldje.
  // (hernoem-state staat bovenaan bij de nodes-state: het nodes-effect gebruikt hem.)
  const handleNodeDoubleClick = useCallback(
    (_ev, node) => {
      clearTimeout(hernoemTimerRef.current); // geen uitgesteld hernoemen na een dubbelklik
      const isAnker = node.id.startsWith(ANKER_PREFIX);
      const id = isAnker ? node.id.slice(ANKER_PREFIX.length) : node.data?.element?.id;
      const element = elements[id];
      if (!element) return;
      const et = lookups.elementTypesById[element.elementType];
      // Doorklik (M3 verwijstNaar, 20-10): de gedragsverwijzing of `verwijst naar`, ook naar
      // een ander profiel — de host opent het diagram.
      if (onNodeDoubleClick && doorklikVan(element, et)) {
        onNodeDoubleClick(element);
        return;
      }
      // Uitwerking (M3 `uitwerking`, 15-10): de host weet of er in de projectboom een diagram
      // onder dit element hangt — geeft hij `true` terug, dan is dat geopend; anders is
      // dubbelklik gewoon hernoemen.
      if (onNodeDoubleClick && et?.uitwerking && onNodeDoubleClick(element) === true) return;
      if (bewerkbaar && onHernoem && !isAnker) setHernoem({ nodeId: node.id, veld: null });
      else onNodeDoubleClick?.(element);
    },
    [onNodeDoubleClick, onHernoem, bewerkbaar, elements, lookups]
  );
  // Diagramkennis voor renderers met `leestDiagram` (SjabloonShape): de elementen van het model
  // (de berichten van een sequence zijn geen nodes); de posities leest de vorm live uit de
  // React Flow-store.
  const tekenWaarde = useMemo(() => ({ elements, diagramId: diagram?.id || null, elementTypesById: lookups.elementTypesById, connectorVoorkomens: diagram?.connectorVoorkomens || null, lijnen: diagram?.lijnen || null }), [elements, diagram?.id, diagram?.connectorVoorkomens, diagram?.lijnen, lookups]);
  const inlineNaamWaarde = useMemo(
    () => ({
      nodeId: hernoem?.nodeId ?? null,
      veld: hernoem?.veld ?? null,
      // Een node of edge (ConnectorEdge: klik op het naamlabel) start zelf
      // het bewerken; alleen beschikbaar als de canvas bewerkbaar is.
      start: bewerkbaar && onHernoem ? (nodeId, veld) => setHernoem({ nodeId, veld: veld || null }) : null,
      klaar: (nodeId, naam, veld) => {
        setHernoem((huidig) => (huidig?.nodeId === nodeId ? null : huidig));
        if (naam == null || !onHernoem) return;
        // Node-id → element-id; een edge-id → zijn connector-element.
        const node = getNodes().find((n) => n.id === nodeId);
        const edge = node ? null : rfStoreApi.getState().edges.find((ed) => ed.id === nodeId);
        const elementId = node?.data?.element?.id || edge?.data?.connectorId || nodeId;
        onHernoem(elementId, naam, veld || null);
      },
      // Ctrl+↑/↓ in het inline-veld van een attribuut: eerst de getypte naam
      // bewaren, dan het veld verplaatsen en het veld op de nieuwe plek
      // opnieuw openen.
      schuifVeld: (nodeId, veldSleutel, richting, waarde) => {
        if (!onSchuifVeld || !veldSleutel) return;
        const node = getNodes().find((n) => n.id === nodeId);
        const elementId = node?.data?.element?.id || nodeId;
        if (waarde != null && onHernoem) onHernoem(elementId, waarde, veldSleutel);
        const nieuw = onSchuifVeld(elementId, veldSleutel, richting);
        // Niet meteen heropenen: de node draagt nog de oude volgorde tot de
        // rebuild (store → nodes-effect). Het veld opende dan met de naam van
        // de buur en schreef die bij bevestigen over het verplaatste veld
        // (gemeld 2026-10-07). Het nodes-effect opent hem na de rebuild.
        setHernoem(null);
        // `vorige` = het element vóór de wijziging: het effect wacht tot de
        // elements-prop een ander object voor dit element draagt.
        wachtendHernoemRef.current = nieuw ? { nodeId, veld: nieuw, elementId, vorige: elements[elementId] } : null;
      },
    }),
    [hernoem, onHernoem, onSchuifVeld, bewerkbaar, getNodes, rfStoreApi, elements]
  );
  // F2 op precies één geselecteerde node (de node heeft focus na een klik,
  // dus de toets bubbelt naar de ReactFlow-wrapper). Niet tijdens typen.
  const handleKeyDown = useCallback(
    (e) => {
      if (e.key !== "F2" || !bewerkbaar || !onHernoem || hernoem) return;
      if (e.target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      const sel = getNodes().filter((n) => n.selected && !n.id.startsWith(ANKER_PREFIX));
      if (sel.length === 1) {
        e.preventDefault();
        setHernoem({ nodeId: sel[0].id, veld: null });
        return;
      }
      // Geen node maar precies één connector-lijn geselecteerd: relatienaam.
      if (sel.length === 0) {
        const lijnen = rfStoreApi.getState().edges.filter((ed) => ed.selected && ed.data?.connectorId);
        if (lijnen.length === 1) {
          e.preventDefault();
          setHernoem({ nodeId: lijnen[0].id, veld: null });
        }
      }
    },
    [bewerkbaar, onHernoem, hernoem, getNodes, rfStoreApi]
  );

  // De edge die op dit moment aan een uiteinde versleept wordt (§31.5).
  const omTeHangenRef = useRef(null);
  const isValidConnection = useCallback(
    (verbinding) => {
      if (!bewerkbaar) return false;
      const bronNode = getNodes().find((node) => node.id === verbinding.source);
      const doelNode = getNodes().find((node) => node.id === verbinding.target);
      const bron = elements[bronNode?.data?.element?.id || verbinding.source];
      const doel = elements[doelNode?.data?.element?.id || verbinding.target];
      // Tijdens het omhangen van een bestaande lijn geldt háár type, niet de
      // keuze in de taakbalk.
      const typeOmTeHangen = elements[omTeHangenRef.current?.data?.connectorId]?.elementType;
      return !!vindConnectorType(diagramType, bron, doel, typeOmTeHangen || verbindingsType, elements);
    },
    [bewerkbaar, elements, diagramType, verbindingsType, getNodes]
  );

  // "Magic link" (backlog §31.7): is er in de taakbalk geen verbindingstype
  // gekozen en passen er meerdere, dan kiest de gebruiker op de losplek.
  // onConnect kent die plek nog niet — React Flow roept daarna onConnectEnd
  // mét het pointer-event aan; de keuze wacht daar in deze ref op.
  const wachtendeKeuzeRef = useRef(null);
  const magicMenuTijdRef = useRef(0);
  // Waar de lijn-sleep begon en waar de muis het laatst was (flow-coördinaten):
  // onConnect krijgt geen event, maar een profiel wil de hoogte weten (een
  // sequence-bericht zet daar zijn punten; hook naVerbinden, 15-10).
  const verbindStartRef = useRef(null);
  // Een lijn tekenen met een klik per hoek (M3 `DiagramType.lijnTekenen: "hoeken"`, 09-12): na
  // een klik op een aansluitpunt volgt de lijn de muis; elke klik op een lege plek legt een hoek
  // vast, een klik op een element of een lijn eindigt daar, een dubbelklik op een lege plek biedt
  // een nieuw element aan, Escape breekt af. `{ nodeId, handleId, handleType, start, knikken, muis }`.
  const [tekenLijn, setTekenLijn] = useState(null);
  const tekenRef = useRef(null);
  tekenRef.current = tekenLijn;
  // De hoeken van de lijn die net is afgemaakt, voor handleConnect / het magic-menu.
  const tekenKnikkenRef = useRef(null);
  useEffect(() => {
    if (!tekenLijn) return undefined;
    const esc = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setTekenLijn(null);
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [!!tekenLijn]);
  const laatsteMuisRef = useRef(null);
  const elementVanNode = useCallback(
    (nodeId) => {
      const node = getNodes().find((n) => n.id === nodeId);
      const id = node?.data?.element?.id || nodeId;
      return { id, element: elements[id] };
    },
    [getNodes, elements]
  );
  const omschrijf = useCallback(
    (element) =>
      element?.naam || lookups.elementTypesById[element?.elementType]?.label || element?.elementType || "?",
    [lookups]
  );

  /**
   * Welke handle bewaren we bij een net getekende of omgehangen lijn?
   * Bij een **zwevend** elementtype (randAanhechting) géén: je sleept nu
   * eenmaal altijd van handle naar handle, en die toevallige keuze vastleggen
   * pinde elke nieuwe lijn op het midden van een zijde — zweven werkte dan
   * alleen na "normaliseer relaties". Vastzetten is nu een bewuste handeling:
   * **Shift** ingedrukt bij het loslaten, of het contextmenu van de lijn
   * (Bron-/Doel-uiteinde vastzetten). Bij "zijden"-types blijft de handle
   * gewoon bewaard.
   */
  const handleVoorOpslag = useCallback(
    (elementId, handleId, soort = "source") => {
      // Eerst normaliseren naar `<soort>-<zijde>`: in de losse verbindmodus
      // (connectionMode "loose") kan een lijn op een source-stip eindigen, en
      // de vlak-handle (`source-vlak`, verbind-modus) is geen zijde — die
      // wordt null, dus automatisch de beste zijde (besteZijde).
      handleId = normaliseerHandle(handleId, soort);
      if (!handleId) return null;
      if (shiftRef.current) return handleId;
      const et = lookups.elementTypesById[elements[elementId]?.elementType];
      return et?.randAanhechting === "zwevend" ? null : handleId;
    },
    [lookups, elements]
  );

  /** Element-id van de kleinste container onder een flow-punt (of null). */
  const containerOpPunt = useCallback(
    (punt) => {
      const raak = getNodes()
        .filter((k) => {
          if (!lookups.elementTypesById[k.data?.element?.elementType]?.containerVoor) return false;
          const kp = absVan(k);
          const w = k.measured?.width ?? 200;
          const h = k.measured?.height ?? 80;
          return punt.x >= kp.x && punt.x <= kp.x + w && punt.y >= kp.y && punt.y <= kp.y + h;
        })
        .sort(
          (a, b) =>
            (a.measured?.width ?? 200) * (a.measured?.height ?? 80) -
            (b.measured?.width ?? 200) * (b.measured?.height ?? 80)
        );
      return raak[0]?.data?.element?.id || null;
    },
    [getNodes, lookups, absVan]
  );

  const handleConnect = useCallback(
    (verbinding) => {
      if (!bewerkbaar || !onVerbind) return;
      const { id: bronId, element: bron } = elementVanNode(verbinding.source);
      const { id: doelId, element: doel } = elementVanNode(verbinding.target);
      const passend = verbindingsType
        ? [vindConnectorType(diagramType, bron, doel, verbindingsType, elements)].filter(Boolean)
        : vindConnectorTypes(diagramType, bron, doel, elements);
      if (!passend.length) return;
      // Getekend met een klik per hoek (tekenLijn): de hoeken gaan mee als knikken.
      const knikken = tekenKnikkenRef.current;
      const leg = (connectorType) =>
        onVerbind({
          connectorType,
          source: bronId,
          target: doelId,
          sourceHandle: handleVoorOpslag(bronId, verbinding.sourceHandle),
          targetHandle: handleVoorOpslag(doelId, verbinding.targetHandle, "target"),
          ...(knikken?.length ? { knikken } : {}),
          van: verbindStartRef.current,
          naar: laatsteMuisRef.current ? screenToFlowPosition(laatsteMuisRef.current) : null,
        });
      if (passend.length === 1) {
        leg(passend[0]);
        return;
      }
      wachtendeKeuzeRef.current = { passend, leg, bron, doel };
    },
    [bewerkbaar, onVerbind, elementVanNode, diagramType, verbindingsType, elements, handleVoorOpslag]
  );

  const handleConnectEnd = useCallback(
    (ev, toestand) => {
      const wacht = wachtendeKeuzeRef.current;
      wachtendeKeuzeRef.current = null;
      if (!bewerkbaar) return;
      const punt = ev?.changedTouches?.[0] || ev;
      if (punt?.clientX == null) return;
      const vlak = ev?.target?.closest?.(".dc-canvasvlak") || null;
      const keuzes = (typen, leg) =>
        typen.map((et) => ({
          id: `magic-${et.id}`,
          label: et.label,
          icoon: et.kort || null,
          onClick: () => leg(et),
        }));
      if (wacht) {
        setContextMenu({
          x: punt.clientX,
          y: punt.clientY,
          vlak,
          items: [
            { kop: true, label: `${omschrijf(wacht.bron)} → ${omschrijf(wacht.doel)}` },
            ...keuzes(wacht.passend, wacht.leg),
          ],
        });
        return;
      }
      // Losgelaten op een node waar het (gekozen) type niet mag: zeg waarom,
      // en bied aan wat wél kan in plaats van de lijn stil te laten verdwijnen.
      if (toestand?.isValid || !toestand?.fromNode) return;
      const onder = document.elementFromPoint(punt.clientX, punt.clientY);
      const doelNodeId =
        toestand.toNode?.id || onder?.closest?.(".react-flow__node")?.getAttribute("data-id");
      // Losgelaten op de **eigen** node (zelf-verbinding, bv. een sequence-
      // zelfbericht van een levenslijn naar zichzelf, 15-10): React Flow
      // weigert een handle die op zichzelf uitkomt (de vlak-handle in de
      // verbind-modus), dus hier alsnog verbinden als het type dat toestaat.
      if (doelNodeId && doelNodeId === toestand.fromNode.id && !toestand.fromNode.id.startsWith(ANKER_PREFIX)) {
        const { element: zelf } = elementVanNode(doelNodeId);
        if (zelf && vindConnectorTypes(diagramType, zelf, zelf, elements).length) {
          handleConnect({
            source: toestand.fromNode.id,
            target: toestand.fromNode.id,
            sourceHandle: isVlakHandle(toestand.fromHandle?.id) ? null : toestand.fromHandle?.id || null,
            targetHandle: null,
          });
          // Meerdere typen → het magic-menu op de losplek (zoals bij een gewone drop).
          const w = wachtendeKeuzeRef.current;
          wachtendeKeuzeRef.current = null;
          if (w) setContextMenu({ x: punt.clientX, y: punt.clientY, vlak, items: [{ kop: true, label: `${omschrijf(w.bron)} → ${omschrijf(w.doel)}` }, ...keuzes(w.passend, w.leg)] });
          return;
        }
      }
      // Losgelaten op een **lijn** (09-12, M3-hook naVerbindenMetLijn): alleen als het profiel
      // er iets mee doet. Er ontstaat geen lijn naar een lijn; het profiel sluit de bron aan op
      // wat die lijn is (schakeling: het net van de draad). `punt` = de losplek in flow-coördinaten.
      if (onVerbindMetLijn && !doelNodeId && !toestand.fromNode.id.startsWith(ANKER_PREFIX)) {
        const lijnId = onder?.closest?.(".react-flow__edge")?.getAttribute("data-id");
        const connectorId = lijnId ? edges.find((e) => e.id === lijnId)?.data?.connectorId : null;
        const bron = elementVanNode(toestand.fromNode.id);
        if (connectorId && bron.element) {
          onVerbindMetLijn({ bronId: bron.id, connectorId, punt: screenToFlowPosition({ x: punt.clientX, y: punt.clientY }) });
          return;
        }
      }
      // Losgelaten op het **lege vlak** (§31.8): bied de elementtypen aan die
      // vanaf deze bron bereikbaar zijn; kiezen maakt het element op de
      // losplek én legt de verbinding.
      // Binnen een container (pool, lane) ís het lege vlak de container zelf:
      // losgelaten op zijn vlak — dus niet op een van zijn handles, dan kent
      // React Flow een toNode — telt als "leeg vlak daarbinnen".
      const opContainerVlak =
        !toestand.toNode &&
        !!doelNodeId &&
        doelNodeId !== toestand.fromNode.id &&
        !!lookups.elementTypesById[elementVanNode(doelNodeId).element?.elementType]?.containerVoor;
      if (onMaakEnVerbind && (opContainerVlak || (!doelNodeId && onder?.closest?.(".react-flow__pane")))) {
        if (toestand.fromNode.id.startsWith(ANKER_PREFIX)) return;
        const andersom = toestand.fromHandle?.type === "target";
        const vast = elementVanNode(toestand.fromNode.id);
        if (!vast.element) return;
        const opties = [];
        const positie = screenToFlowPosition({ x: punt.clientX, y: punt.clientY });
        const knikken = tekenKnikkenRef.current;
        // Het nieuwe element komt in de container onder de losplek te liggen
        // (en wordt daar lid van) — dat bepaalt mede wat er mag (afbakening).
        const containerId = containerOpPunt(positie);
        const ouders = containerVanElementen(elements, lookups.elementTypesById);
        if (containerId) ouders.set("__nieuw", containerId);
        for (const et of diagramType?.elementTypes || []) {
          if (et.isConnector || !et.kort || et.inPalet === false) continue;
          const proef = { id: "__nieuw", elementType: et.id };
          const passend = vindConnectorTypes(
            diagramType,
            andersom ? proef : vast.element,
            andersom ? vast.element : proef,
            elements,
            ouders
          ).filter(
            (ct) =>
              // Lidmaatschapslijnen (container → lid) horen niet bij "trek een
              // lijn naar iets nieuws": dat doe je door erin te slepen.
              !ct.edgePresentatie?.verbergBijNesting && (!verbindingsType || ct.id === verbindingsType)
          );
          if (passend.length) opties.push({ et, ct: passend[0] });
        }
        if (!opties.length) return;
        // Het gangbaarste connectortype eerst (descriptor-volgorde: bv.
        // Sequence flow vóór Message flow), daarbinnen de elementvolgorde —
        // zo is de voorgeselecteerde eerste optie meestal de bedoelde.
        const rang = new Map((diagramType?.elementTypes || []).map((t, i) => [t.id, i]));
        opties.sort((a, b) => rang.get(a.ct.id) - rang.get(b.ct.id) || rang.get(a.et.id) - rang.get(b.et.id));
        magicMenuTijdRef.current = Date.now();
        setContextMenu({
          x: punt.clientX,
          y: punt.clientY,
          vlak,
          items: [
            { kop: true, label: `Nieuw ${andersom ? "vóór" : "na"} ${omschrijf(vast.element)}` },
            ...opties.map(({ et, ct }) => ({
              id: `magic-nieuw-${et.id}`,
              label: verbindingsType ? et.label : `${et.label}  ·  ${ct.label}`,
              icoon: ct.kort || null,
              onClick: () =>
                onMaakEnVerbind({
                  elementTypeId: et.id,
                  positie,
                  connectorType: ct,
                  bronId: vast.id,
                  bronHandle: handleVoorOpslag(vast.id, toestand.fromHandle?.id || null, andersom ? "target" : "source"),
                  omgekeerd: andersom,
                  containerId,
                  ...(knikken?.length ? { knikken: andersom ? [...knikken].reverse() : knikken } : {}),
                }),
            })),
          ],
        });
        return;
      }
      if (!doelNodeId || doelNodeId === toestand.fromNode.id) return;
      if (doelNodeId.startsWith(ANKER_PREFIX) || toestand.fromNode.id.startsWith(ANKER_PREFIX)) return;
      // Een lijn vanaf een doel-handle getrokken loopt andersom.
      const omgekeerd = toestand.fromHandle?.type === "target";
      const van = elementVanNode(omgekeerd ? doelNodeId : toestand.fromNode.id);
      const naar = elementVanNode(omgekeerd ? toestand.fromNode.id : doelNodeId);
      if (!van.element || !naar.element || !onVerbind) return;
      const alternatieven = vindConnectorTypes(diagramType, van.element, naar.element, elements);
      const gekozen = verbindingsType ? lookups.elementTypesById[verbindingsType]?.label : null;
      // Strandt het op een afbakening (poolgrens), zeg dát — "mag hier niet"
      // leert de gebruiker niets.
      const opGrens = geweigerdDoorAfbakening(diagramType, van.element, naar.element, elements);
      const grensReden = (verbindingsType ? opGrens.find((g) => g.connectorType.id === verbindingsType) : opGrens[0]) || null;
      const leg = (connectorType) =>
        onVerbind({ connectorType, source: van.id, target: naar.id, sourceHandle: null, targetHandle: null });
      setContextMenu({
        x: punt.clientX,
        y: punt.clientY,
        vlak,
        items: [
          { kop: true, label: `${omschrijf(van.element)} → ${omschrijf(naar.element)}` },
          {
            id: "magic-geen",
            disabled: true,
            label: grensReden
              ? `${weigeringTekst(grensReden.connectorType, grensReden.weigering)}${alternatieven.length ? " — wel mogelijk:" : ""}`
              : gekozen
                ? `${gekozen} mag hier niet${alternatieven.length ? " — wel mogelijk:" : ""}`
                : "Geen verbinding toegestaan tussen deze elementen",
          },
          ...(gekozen ? keuzes(alternatieven, leg) : []),
        ],
      });
    },
    [bewerkbaar, omschrijf, elementVanNode, diagramType, verbindingsType, lookups, onVerbind, onMaakEnVerbind, onVerbindMetLijn, edges, screenToFlowPosition, elements, containerOpPunt, handleVoorOpslag, handleConnect]
  );

  // ── Uiteinden lostrekken en elders aanhechten (§31.5) ─────────────────────
  // Het type blijft gelijk; geldig als dat type tussen het nieuwe paar mag
  // (isValidConnection hierboven). Knikpunten vervallen: de geometrie klopt
  // niet meer. De handle wordt de zijde waar je loslaat.
  const handleReconnectStart = useCallback((_ev, edge) => {
    omTeHangenRef.current = edge;
  }, []);
  const handleReconnect = useCallback(
    (oudeEdge, verbinding) => {
      const connectorId = oudeEdge?.data?.connectorId;
      if (!bewerkbaar || !onHangConnectorOm || !connectorId) return;
      const { id: bronId } = elementVanNode(verbinding.source);
      const { id: doelId } = elementVanNode(verbinding.target);
      omTeHangenRef.current = { ...oudeEdge, gelukt: true };
      onHangConnectorOm(connectorId, {
        source: bronId,
        target: doelId,
        sourceHandle: handleVoorOpslag(bronId, verbinding.sourceHandle),
        targetHandle: handleVoorOpslag(doelId, verbinding.targetHandle),
        bronNodeId: verbinding.source,
        doelNodeId: verbinding.target,
      });
    },
    [bewerkbaar, onHangConnectorOm, elementVanNode, handleVoorOpslag]
  );
  const handleReconnectEnd = useCallback(
    (ev, edge, handleType, toestand) => {
      const gelukt = omTeHangenRef.current?.gelukt;
      omTeHangenRef.current = null;
      if (gelukt || !bewerkbaar || toestand?.isValid) return;
      // Losgelaten op een node waar dit type niet heen mag: zeg waarom in
      // plaats van de lijn stil terug te laten springen.
      const punt = ev?.changedTouches?.[0] || ev;
      if (punt?.clientX == null) return;
      const doelNodeId =
        toestand?.toNode?.id ||
        document
          .elementFromPoint(punt.clientX, punt.clientY)
          ?.closest?.(".react-flow__node")
          ?.getAttribute("data-id");
      if (!doelNodeId || doelNodeId.startsWith(ANKER_PREFIX)) return;
      const connector = elements[edge?.data?.connectorId];
      if (!connector) return;
      // React Flow geeft als handleType het uiteinde dat bleef **staan**
      // (de sleep vertrekt vanaf de overkant).
      const nieuw = elementVanNode(doelNodeId).element;
      const van = handleType === "source" ? elements[connector.source] : nieuw;
      const naar = handleType === "source" ? nieuw : elements[connector.target];
      if (!van || !naar) return;
      const label = lookups.elementTypesById[connector.elementType]?.label || connector.elementType;
      const opGrens = geweigerdDoorAfbakening(diagramType, van, naar, elements).find(
        (g) => g.connectorType.id === connector.elementType
      );
      setContextMenu({
        x: punt.clientX,
        y: punt.clientY,
        vlak: ev?.target?.closest?.(".dc-canvasvlak") || null,
        items: [
          { kop: true, label: `${omschrijf(van)} → ${omschrijf(naar)}` },
          {
            id: "omhangen-geen",
            disabled: true,
            label: `${opGrens ? weigeringTekst(opGrens.connectorType, opGrens.weigering) : `${label} mag hier niet`} — de lijn blijft waar hij was`,
          },
        ],
      });
    },
    [bewerkbaar, elements, elementVanNode, lookups, omschrijf, diagramType]
  );

  /**
   * Delete op de selectie, als één melding (React Flow `onDelete`). React Flow neemt de lijnen
   * van een weggehaalde node mee als "verwijderd"; die verdwijnen vanzelf (hun uiteinde staat er
   * niet meer) en worden dus níet apart verborgen. Vroeger wel, via onEdgesDelete: dat was een
   * tweede store-wijziging, en Ctrl+Z zette dan eerst alleen de node terug en pas daarna de lijn
   * (Mark, 07-11). Losse lijnen in dezelfde selectie gaan mee in `onVerwijder(ids, connectorIds)`,
   * zodat de activiteit er één undo-stap van kan maken.
   */
  const handleDelete = useCallback(
    ({ nodes: wegNodes = [], edges: wegEdges = [] }) => {
      if (!bewerkbaar) return;
      const nodeIds = new Set(wegNodes.map((n) => n.id));
      const losseConnectoren = [
        ...new Set(
          wegEdges
            .filter((e) => !nodeIds.has(e.source) && !nodeIds.has(e.target))
            .map((e) => e.data?.connectorId)
            .filter(Boolean)
        ),
      ];
      if (nodeIds.size && onVerwijder) onVerwijder([...nodeIds], losseConnectoren);
      else if (losseConnectoren.length && onVerwijderConnectoren) onVerwijderConnectoren(losseConnectoren);
    },
    [bewerkbaar, onVerwijder, onVerwijderConnectoren]
  );

  const handleMoveEnd = useCallback(
    (_ev, viewport) => {
      if (onViewport) onViewport(viewport);
    },
    [onViewport]
  );

  // Dubbelklik op een connector-edge → normaliseer die connector (anker
  // terug naar het middelpunt), zoals in de oude editor.
  const handleEdgeDoubleClick = useCallback(
    (_ev, edge) => {
      if (bewerkbaar && onNormaliseer && edge.data?.connectorId) {
        onNormaliseer([edge.data.connectorId]);
      }
    },
    [bewerkbaar, onNormaliseer]
  );

  // Rechtsklik: contextmenu met acties uit de activiteit (bouwContextMenu).
  const openContextMenu = useCallback(
    (ev, doelwit) => {
      if (!bouwContextMenu) return;
      ev.preventDefault();
      const selectieAantal = getNodes().filter((n) => n.selected).length;
      // Rechtsklik op een node bínnen een selectie komt binnen als
      // selectie-menu (doelwit = array) — vis dan de node onder de cursor
      // uit de DOM, zodat node-acties ("Zelfde maat als dit element",
      // z-order) óók met een actieve selectie beschikbaar blijven.
      let doel = doelwit;
      if (Array.isArray(doelwit) || !doelwit?.id) {
        // elementsFromPoint prikt door de selectie-overlay heen naar de
        // node die er ónder ligt.
        const onder = document
          .elementsFromPoint(ev.clientX, ev.clientY)
          .map((el) => el.closest?.(".react-flow__node"))
          .find(Boolean);
        const domId = onder?.getAttribute("data-id");
        doel = domId ? getNodes().find((n) => n.id === domId) : null;
      }
      // Op een connector (edge of gematerialiseerde box/anker) krijgt de
      // activiteit het connector-id — voor connector-acties zoals lijnvorm.
      const connectorId =
        doel?.data?.connectorId ||
        (doel?.data?.elementType?.isConnector ? doel.data?.element?.id : null) ||
        (typeof doel?.id === "string" && doel.id.startsWith(ANKER_PREFIX)
          ? doel.id.slice(ANKER_PREFIX.length)
          : null);
      // Gewone element-node (geen connector/anker): voor node-acties zoals
      // z-order en "zelfde maat als deze".
      const voorkomenId =
        !connectorId && doel?.position && doel?.data?.element ? doel.id : null;
      const nodeId = voorkomenId ? doel.data.element.id : null;
      const items = bouwContextMenu({ selectieAantal, connectorId, nodeId, voorkomenId });
      // Portaaldoel: het canvasvlak buiten `.react-flow`. React Flow zet
      // `z-index: 0` op zijn wrapper en vormt daarmee een stacking context —
      // een menu daarbinnen verliest van de taakbalken (z-index 20) hoezeer
      // je zijn eigen z-index ook ophoogt (Mark, 07-09).
      const vlak = ev.target?.closest?.(".dc-canvasvlak") || null;
      if (items?.length) setContextMenu({ x: ev.clientX, y: ev.clientY, items, vlak });
    },
    [bouwContextMenu, getNodes]
  );

  // ── Imperatieve layout-API (plan §4.5) ─────────────────────────────────────
  // Uitlijnen/snap is core-geometrie op de live (gemeten) nodes; auto-layout
  // voert een LayoutStrategie van het profiel uit. Resultaten gaan als één
  // bulk-mutatie terug naar de store (één undo-stap).
  useImperativeHandle(
    layoutApiRef,
    () => {
      // Store-eenheid: absoluut, behalve een aangehecht rand-element (dat
      // bewaart zijn positie relatief aan zijn gastheer).
      const storePos = (n) => (n.parentId && n.data?.elementType?.randElement ? n.position : absVan(n));
      const naarItems = (flowNodes) =>
        flowNodes.map((n) => ({
          id: n.id,
          x: storePos(n).x,
          y: storePos(n).y,
          width: n.measured?.width ?? 200,
          height: n.measured?.height ?? 100,
        }));
      const pasToe = (posities) => {
        const record =
          posities instanceof Map ? Object.fromEntries(posities) : posities || {};
        if (Object.keys(record).length && onNodePosities) onNodePosities(record);
      };
      return {
        /** Uitlijnen/verdelen op de selectie (minimaal 2 nodes). */
        lijnUit: (mode) => {
          // Een aangehecht rand-element bewaart zijn positie *relatief* aan
          // zijn gastheer — die als absolute coördinaat meerekenen trok
          // boundary events los en verstoorde de verdeling (backlog §31.1).
          // Label-ankers idem. Leden van een container doen wél mee: die
          // rekenen (en bewaren) absoluut.
          const selectie = getNodes().filter(
            (n) =>
              n.selected &&
              !(n.parentId && n.data?.elementType?.randElement) &&
              !n.id.startsWith(ANKER_PREFIX)
          );
          if (MAAT_MODES.has(mode)) {
            const volgorde = selectieVolgordeRef.current;
            const referentie = [...volgorde].reverse().find((id) => selectie.some((n) => n.id === id)) || null;
            const maten = berekenMaten(mode, naarItems(selectie), referentie);
            if (Object.keys(maten).length && onNodeMaten) onNodeMaten(maten);
            return;
          }
          pasToe(berekenUitlijning(mode, naarItems(selectie)));
        },
        /** Geselecteerde nodes (zonder ankers): {nodeId, elementId}[] — voor sneltoetsen in de activiteit. */
        selectieIds: () =>
          getNodes()
            .filter((n) => n.selected && !n.id.startsWith(ANKER_PREFIX))
            .map((n) => ({ nodeId: n.id, elementId: n.data?.element?.id || n.id })),
        /** Connector-ids van geselecteerde lijnen (Ctrl+Delete = uit het model). */
        selectieConnectorIds: () => [
          ...new Set(
            rfStoreApi
              .getState()
              .edges.filter((e) => e.selected && e.data?.connectorId)
              .map((e) => e.data.connectorId)
          ),
        ],
        /**
         * Selecteer een node op het canvas (tree-klik). Alleen als hij
         * (deels) buiten beeld valt wordt het beeld minimaal bijgeschoven —
         * centreren op elke klik gaf te veel onrust.
         */
        focusNode: (elementId) => {
          const n = getNodes().find((x) => x.id === elementId || x.data?.element?.id === elementId);
          if (!n) return;
          setNodes((huidige) => huidige.map((x) => ({ ...x, selected: x.id === n.id })));
          const { width, height } = rfStoreApi.getState();
          const vp = getViewport();
          const w = n.measured?.width ?? 200;
          const h = n.measured?.height ?? 80;
          const marge = 32;
          const np = absVan(n);
          const links = np.x * vp.zoom + vp.x;
          const boven = np.y * vp.zoom + vp.y;
          const rechts = links + w * vp.zoom;
          const onder = boven + h * vp.zoom;
          let dx = 0;
          let dy = 0;
          if (links < marge) dx = marge - links;
          else if (rechts > width - marge) dx = width - marge - rechts;
          if (boven < marge) dy = marge - boven;
          else if (onder > height - marge) dy = height - marge - onder;
          // Node groter dan het beeld: lijn de linker-/bovenkant uit.
          if (w * vp.zoom > width - 2 * marge) dx = marge - links;
          if (h * vp.zoom > height - 2 * marge) dy = marge - boven;
          if (dx || dy) {
            setViewport({ x: vp.x + dx, y: vp.y + dy, zoom: vp.zoom }, { duration: 200 });
          }
        },
        /** Geselecteerde nodes dezelfde maat geven als de bron-node (L02). */
        maakGelijkeMaat: (bronId) => {
          const alle = getNodes();
          const maat = alle.find((n) => n.id === bronId)?.measured;
          if (!maat?.width || !onNodeSize) return;
          for (const n of alle) {
            if (!n.selected || n.id === bronId || n.id.startsWith(ANKER_PREFIX)) continue;
            onNodeSize(n.id, { width: maat.width, height: maat.height });
          }
        },
        /** Alle nodes op het raster. */
        snapRaster: (raster = rasterVan(diagramType)) => {
          pasToe(berekenRasterSnap(naarItems(getNodes()), raster));
        },
        /** Element-id van de kleinste container onder een flow-punt (of null). */
        containerOp: (punt) => containerOpPunt(punt),
        /** Flow-coördinaat van het midden van het zichtbare canvas. */
        viewportMidden: () => {
          const el = document.querySelector(".dc-canvas");
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
        },
        /** Voer een profiel-LayoutStrategie uit (heel diagram of selectie). */
        voerLayoutUit: (strategie, alleenSelectie = false) => {
          if (!strategie?.run) return;
          const flowNodes = getNodes().map((n) => ({
            id: n.id,
            type: n.data?.element?.elementType,
            // Absoluut (de store-eenheid); alleen een aangehecht rand-element
            // blijft relatief aan zijn gastheer.
            position: n.parentId && n.data?.elementType?.randElement ? n.position : absVan(n),
            measured: n.measured,
            hidden: n.hidden,
            data: n.data?.element?.data || {},
          }));
          const selectieIds = alleenSelectie
            ? getNodes().filter((n) => n.selected).map((n) => n.id)
            : null;
          if (alleenSelectie && (selectieIds?.length ?? 0) < 2) return;
          const uit = strategie.run({ flowNodes, flowEdges: edges, selectieIds, elements, diagram });
          // {posities, maten}: de algemene layout (leesvolgorde) laat containers meegroeien.
          if (uit && !(uit instanceof Map) && uit.posities) {
            if (uit.maten && Object.keys(uit.maten).length && onNodeMaten) onNodeMaten(uit.maten);
            pasToe(uit.posities);
          } else {
            pasToe(uit);
          }
        },
        /**
         * Exporteer het diagram (of de selectie) naar PNG/SVG — download of
         * naar het klembord (PNG). `alleenSelectie` valt terug op het hele
         * diagram als er niets geselecteerd is.
         */
        exporteerAfbeelding: async ({ formaat = "png", alleenSelectie = false, doel = "download", achtergrondModus = "canvas", schaal = 2, marge = 24 } = {}) => {
          const zichtbaar = getNodes().filter((n) => !n.hidden);
          const sel = zichtbaar.filter((n) => n.selected);
          const nodes = alleenSelectie && sel.length ? sel : zichtbaar;
          if (!nodes.length) return { ok: false, reden: "geen elementen op het diagram" };
          const root = rfStoreApi.getState().domNode;
          const viewportEl = root?.querySelector(".react-flow__viewport");
          if (!viewportEl) return { ok: false, reden: "canvas niet gevonden" };
          // Achtergrond: canvas-kleur (de .react-flow-root is transparant; de
          // kleur zit op een voorouder — zoek de eerste ondoorzichtige zodat
          // lichte tekst op donker thema leesbaar blijft), wit of transparant.
          const opaakBg = (el) => {
            for (let n = el; n; n = n.parentElement) {
              const bg = getComputedStyle(n).backgroundColor;
              if (bg && bg !== "transparent" && !/rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(bg)) return bg;
            }
            return "#ffffff";
          };
          const achtergrond =
            achtergrondModus === "transparant"
              ? undefined
              : achtergrondModus === "wit"
                ? "#ffffff"
                : root
                  ? opaakBg(root)
                  : "#ffffff";
          const naam =
            `${(diagram?.naam || "diagram").replace(/[^\w-]+/g, "_")}` +
            (alleenSelectie && sel.length ? "-selectie" : "");
          // Kader: meten wat er getekend staat, niet wat het model zegt. Shapes
          // tekenen buiten hun node-box (de graaf-bol zet zijn satellieten
          // eromheen), edges bochten buiten de rechthoek van hun eindpunten en
          // edge-labels staan daar weer naast — op `getNodesBounds` sneed de
          // export dat allemaal af. Zie tekenBounds.js.
          const beperkt = alleenSelectie && sel.length > 0;
          const nodeIds = new Set(nodes.map((n) => n.id));
          // Alleen lijnen waarvan beide uiteinden meedoen: een lijn naar buiten
          // de selectie zou het kader oprekken tot aan een node die er niet in
          // staat.
          const edgeIds = new Set(edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target)).map((e) => e.id));
          const beperkTot = beperkt ? { nodeIds, edgeIds } : undefined;
          const neemMee = maakExportFilter({ beperkTot });
          const labelLaag = root?.querySelector(".react-flow__edgelabel-renderer");
          const wortels = [
            ...(root?.querySelectorAll(".react-flow__node") || []),
            ...(root?.querySelectorAll(".react-flow__edge") || []),
            ...(labelLaag?.children || []),
          ];
          const zoom = rfStoreApi.getState().transform?.[2] || 1;
          const bounds =
            tekenBounds({ wortels, oorsprong: viewportEl.getBoundingClientRect(), zoom, neemMee }) ||
            // Terugval als er (nog) niets gemeten kan worden: het modelkader.
            getNodesBounds(nodes);
          // Selectie tijdelijk opheffen: selectiekleur, resize-hoekjes en
          // handles horen niet in een afbeelding. In een diagram dat vol
          // kaders/groeperingen ligt is er geen leeg vlak om op te klikken,
          // dus deselecteren vóór het exporteren was lastig (gemeld
          // 2026-10-09). Na de export komt de selectie terug.
          const geselecteerdeNodes = getNodes().filter((n) => n.selected).map((n) => n.id);
          const geselecteerdeEdges = rfStoreApi.getState().edges.filter((e) => e.selected).map((e) => e.id);
          const hadSelectie = geselecteerdeNodes.length + geselecteerdeEdges.length > 0;
          if (hadSelectie) {
            setNodes((hd) => hd.map((n) => (n.selected ? { ...n, selected: false } : n)));
            setEdges((hd) => hd.map((e) => (e.selected ? { ...e, selected: false } : e)));
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          }
          try {
            return await exporteerViewport({
              viewportEl,
              bounds,
              beperkTot,
              formaat,
              doel,
              achtergrond,
              naam,
              schaal,
              marge,
            });
          } finally {
            if (hadSelectie) {
              const nIds = new Set(geselecteerdeNodes);
              const eIds = new Set(geselecteerdeEdges);
              setNodes((hd) => hd.map((n) => (nIds.has(n.id) ? { ...n, selected: true } : n)));
              setEdges((hd) => hd.map((e) => (eIds.has(e.id) ? { ...e, selected: true } : e)));
            }
          }
        },
      };
    },
    [getNodes, screenToFlowPosition, edges, elements, diagram, onNodePosities, onNodeMaten, rfStoreApi, absVan, containerOpPunt]
  );

  const tekentHoeken = bewerkbaar && diagramType?.lijnTekenen === "hoeken";
  const opTekenRaster = (p) => (opRaster ? opRasterpunt(p, rasterVan(diagramType)) : { x: Math.round(p.x), y: Math.round(p.y) });
  /** Een klik terwijl er een lijn getekend wordt: hoek erbij, of de lijn afmaken. */
  const verwerkTekenKlik = (e) => {
    const t = tekenRef.current;
    if (!t || e.button !== 0) return;
    if (e.target?.closest?.(".react-flow__panel, .react-flow__controls, .react-flow__minimap")) return;
    e.stopPropagation();
    e.preventDefault();
    const punt = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const andersom = t.handleType === "target";
    const bronHandle = isVlakHandle(t.handleId) ? null : t.handleId || null;
    const doelNodeId = e.target?.closest?.(".react-flow__node")?.getAttribute("data-id") || null;
    const klaar = (knikken) => {
      tekenKnikkenRef.current = knikken;
      setTekenLijn(null);
    };
    try {
      if (doelNodeId && doelNodeId !== t.nodeId && !doelNodeId.startsWith(ANKER_PREFIX)) {
        // Op een element: de verbinding, met de hoeken als knikken (van bron naar doel).
        klaar(andersom ? [...t.knikken].reverse() : t.knikken);
        const verbinding = andersom
          ? { source: doelNodeId, target: t.nodeId, sourceHandle: null, targetHandle: bronHandle }
          : { source: t.nodeId, target: doelNodeId, sourceHandle: bronHandle, targetHandle: null };
        if (isValidConnection(verbinding)) {
          handleConnect(verbinding);
          // Meer typen mogelijk: het keuzemenu op de klikplek, zoals bij een sleep.
          if (wachtendeKeuzeRef.current) handleConnectEnd(e.nativeEvent, { isValid: true });
        } else {
          // Mag niet: dezelfde uitleg als bij een sleep die op dit element eindigt.
          handleConnectEnd(e.nativeEvent, { isValid: false, fromNode: { id: t.nodeId }, fromHandle: { id: t.handleId, type: t.handleType }, toNode: { id: doelNodeId } });
        }
        return;
      }
      const lijnId = doelNodeId ? null : e.target?.closest?.(".react-flow__edge")?.getAttribute("data-id");
      const connectorId = lijnId ? edges.find((ed) => ed.id === lijnId)?.data?.connectorId : null;
      if (connectorId && onVerbindMetLijn) {
        // Op een lijn: het profiel sluit aan op wat die lijn is (naVerbindenMetLijn).
        const bron = elementVanNode(t.nodeId);
        klaar(null);
        if (bron.element) onVerbindMetLijn({ bronId: bron.id, connectorId, punt, knikken: t.knikken });
        return;
      }
      if (doelNodeId) return; // het eigen element: niets
      if (e.detail >= 2) {
        // Dubbelklik op een lege plek: daar eindigt de lijn, met het aanbod van een nieuw element.
        // De eerste klik van de dubbelklik legde op dezelfde plek al een hoek; die vervalt.
        const knikken = t.knikken.filter((k, i) => i < t.knikken.length - 1 || Math.hypot(k.x - punt.x, k.y - punt.y) > 12);
        klaar(knikken);
        handleConnectEnd(e.nativeEvent, { isValid: false, fromNode: { id: t.nodeId }, fromHandle: { id: t.handleId, type: t.handleType }, toNode: null });
        return;
      }
      // Een lege plek: een hoek erbij.
      setTekenLijn({ ...t, knikken: [...t.knikken, opTekenRaster(punt)], muis: punt });
    } finally {
      // De hoeken gelden alleen voor wat deze klik in gang zet (de menu-keuzes hebben ze al vast).
      tekenKnikkenRef.current = null;
    }
  };

  return (
    <TekenContext.Provider value={tekenWaarde}>
    <InlineNaamContext.Provider value={inlineNaamWaarde}>
    <ReactFlow
      key={diagram?.id || "leeg"}
      // Alleen-lezen: niets verslepen of verbinden (selecteren, schuiven en zoomen wel).
      nodesDraggable={bewerkbaar}
      nodesConnectable={bewerkbaar}
      // dc-verbindmodus (Shift, of een verbindingstype gekozen in de taakbalk
      // — "Verbindingsmodus: …", 15-10) / dc-verbindt (lijn in sleep): dan
      // vangt de vlak-handle van elke node muis-input — zie diagramcore.css.
      // Zo trek je een sequence-bericht van lijn naar lijn op de hoogte van de muis.
      className={"dc-canvas" + ((shiftVast || verbindingsType) && bewerkbaar ? " dc-verbindmodus" : "") + (verbindt || tekenLijn ? " dc-verbindt" : "") + (tekenLijn ? " dc-tekent" : "") + (onPlaatsKlik && bewerkbaar ? " dc-plaatsmodus" : "")}
      // Plaatsen als gebaar (DiagramType.plaatsen "klik"): met een gereedschap gekozen bepaalt de
      // eerstvolgende klik op het canvas de plek van het nieuwe element. In de capture-fase, zodat
      // de klik niets selecteert; de knoppen van React Flow (zoom) blijven gewoon werken.
      onClickCapture={onPlaatsKlik && bewerkbaar ? (e) => {
        if (e.button !== 0 || e.target?.closest?.(".react-flow__panel, .react-flow__controls, .react-flow__minimap")) return;
        e.stopPropagation();
        e.preventDefault();
        onPlaatsKlik(screenToFlowPosition({ x: e.clientX, y: e.clientY }));
      } : tekenLijn ? verwerkTekenKlik : undefined}
      // Rechtsklik tijdens het tekenen van een lijn breekt af (zoals Escape).
      onContextMenuCapture={tekenLijn ? (e) => {
        e.preventDefault();
        e.stopPropagation();
        setTekenLijn(null);
      } : undefined}
      // Klik (zonder slepen) op een aansluitpunt: het begin van een lijn met een klik per hoek.
      // React Flow onthoudt zelf ook een beginpunt voor "klik-verbinden"; dat wissen we, de
      // afhandeling is hier (verwerkTekenKlik).
      onClickConnectStart={tekentHoeken ? (ev, { nodeId, handleId, handleType }) => {
        if (!nodeId || nodeId.startsWith(ANKER_PREFIX)) return;
        const n = getNodes().find((k) => k.id === nodeId);
        if (!n) return;
        const p = absVan(n);
        const start = { x: p.x + (n.measured?.width ?? 0) / 2, y: p.y + (n.measured?.height ?? 0) / 2 };
        const muis = ev?.clientX != null ? screenToFlowPosition({ x: ev.clientX, y: ev.clientY }) : start;
        verbindStartRef.current = muis;
        setTekenLijn({ nodeId, handleId: handleId || null, handleType: handleType || "source", start, knikken: [], muis });
        setTimeout(() => rfStoreApi.setState({ connectionClickStartHandle: null }), 0);
      } : undefined}
      onKeyDown={handleKeyDown}
      onPointerMoveCapture={(e) => {
        laatsteMuisRef.current = { x: e.clientX, y: e.clientY };
        if (tekenRef.current) setTekenLijn((t) => (t ? { ...t, muis: screenToFlowPosition({ x: e.clientX, y: e.clientY }) } : t));
      }}
      onPointerDownCapture={(e) => {
        klikStartRef.current = {
          x: e.clientX,
          y: e.clientY,
          // Begon de klik op het lege vlak (zonder modifier, linkerknop)?
          leeg:
            e.button === 0 &&
            !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey &&
            !!e.target?.classList?.contains("react-flow__pane"),
        };
      }}
      onPointerUpCapture={(e) => {
        // Klik op leeg = deselecteren, óók als de muis een paar pixels
        // bewoog. d3-zoom maakt daar een pan van en slikt dan het click-event
        // in, zodat React Flow niet deselecteert (gemeld 2026-10-09: "ik klik
        // toch echt op leeg"). Wie verder sleept, pant gewoon.
        const start = klikStartRef.current;
        if (!start?.leeg || e.button !== 0) return;
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) return;
        if (Date.now() - magicMenuTijdRef.current < 400) return;
        const ietsGeselecteerd =
          getNodes().some((n) => n.selected) || rfStoreApi.getState().edges.some((ed) => ed.selected);
        if (!ietsGeselecteerd) return;
        setNodes((hd) => hd.map((n) => (n.selected ? { ...n, selected: false } : n)));
        setEdges((hd) => hd.map((ed) => (ed.selected ? { ...ed, selected: false } : ed)));
        gemeldeSelectieRef.current = selectieSig([]);
        onSelectElement?.(null);
      }}
      // "loose": een lijn mag ook op een source-stip (of de vlak-handle)
      // eindigen; handleVoorOpslag normaliseert de zijde bij opslag. De
      // vangstraal maakt loslaten vlak náást een stip vergevingsgezind.
      connectionMode="loose"
      connectionRadius={24}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      // Kader-selectie (Shift+slepen) selecteert alles wat het kader RAAKT.
      // React Flow's default is "full" (alleen volledig omsloten nodes) —
      // in een vol diagram vangt een krap kader dan stilletjes níets en
      // lijkt uitlijnen kapot ("er gebeurt niks").
      selectionMode="partial"
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onSelectionChange={handleSelectionChange}
      onSelectionEnd={handleSelectionEnd}
      onNodeClick={handleNodeClick}
      onEdgeClick={handleEdgeClick}
      onNodeDragStart={handleNodeDragStart}
      onNodeDrag={handleNodeDrag}
      onNodeDragStop={handleNodeDragStop}
      onConnectStart={(ev) => {
        const pt = ev?.changedTouches?.[0] || ev;
        verbindStartRef.current = pt?.clientX != null ? screenToFlowPosition({ x: pt.clientX, y: pt.clientY }) : null;
      }}
      onConnect={handleConnect}
      onConnectEnd={handleConnectEnd}
      onReconnectStart={handleReconnectStart}
      onReconnect={handleReconnect}
      onReconnectEnd={handleReconnectEnd}
      isValidConnection={isValidConnection}
      // Vóór Delete: de activiteit mag voorkomens weigeren (ElementType.vanDiagram); die blijven
      // staan, met hun lijnen.
      onBeforeDelete={onVoorVerwijder ? async ({ nodes: wegNodes = [], edges: wegEdges = [] }) => {
        const nodeIds = new Set(wegNodes.map((n) => n.id));
        if (!nodeIds.size) return true;
        const los = wegEdges.filter((e) => !nodeIds.has(e.source) && !nodeIds.has(e.target)).map((e) => e.data?.connectorId).filter(Boolean);
        const blijft = new Set(onVoorVerwijder([...nodeIds], los) || []);
        if (!blijft.size) return true;
        return {
          nodes: wegNodes.filter((n) => !blijft.has(n.id)),
          edges: wegEdges.filter((e) => !blijft.has(e.source) && !blijft.has(e.target)),
        };
      } : undefined}
      onDelete={handleDelete}
      onEdgeDoubleClick={handleEdgeDoubleClick}
      onNodeDoubleClick={handleNodeDoubleClick}
      onDragOver={handleExternDragOver}
      onDrop={handleExternDrop}
      onPaneContextMenu={openContextMenu}
      onNodeContextMenu={openContextMenu}
      onEdgeContextMenu={openContextMenu}
      onSelectionContextMenu={openContextMenu}
      onPaneClick={() => {
        // Een verbinding loslaten op het lege vlak levert óók een pane-klik op
        // (het vlak is de gezamenlijke voorouder van handle en losplek); die
        // mag het zojuist geopende magic-link-menu niet meteen sluiten.
        if (Date.now() - magicMenuTijdRef.current < 400) return;
        setContextMenu(null);
        // De host toont dan bv. de eigenschappen van het diagram (Mark, 06-11).
        onAchtergrondKlik?.();
      }}
      onMoveEnd={handleMoveEnd}
      // Een echte muisklik beweegt vaak een paar pixels tussen indrukken en
      // loslaten. Met React Flow's standaard (1px) maakt d3-zoom daar een pan
      // van en komt er geen paneelklik, dus ook geen deselectie. Tot 6px is
      // het een klik; verder slepen pant gewoon (gemeld 2026-10-09).
      paneClickDistance={6}
      nodesDraggable={bewerkbaar}
      nodesConnectable={bewerkbaar}
      elementsSelectable
      deleteKeyCode={bewerkbaar ? ["Delete"] : null}
      elevateNodesOnSelect={false}
      // Zonder opgeslagen viewport: fitView op bestaande inhoud, maar een leeg
      // (nieuw) diagram start gewoon op zoom 1 — anders is de eerste node mini.
      defaultViewport={viewport || { x: 0, y: 0, zoom: 1 }}
      fitView={!viewport && (diagram?.nodes?.length || 0) > 0}
      minZoom={0.1}
      // Op raster (melding #7, Hugo): slepen klikt vast op het puntenraster. De maat komt van het
      // profiel (DiagramType.raster, standaard 16) en geldt ook voor de achtergrond: raster.js.
      snapToGrid={!!opRaster}
      snapGrid={[rasterVan(diagramType), rasterVan(diagramType)]}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={rasterVan(diagramType)} size={1} />
      {tekenLijn && (
        <ViewportPortal>
          {/* De lijn in wording: van het beginpunt via de gelegde hoeken naar de muis. */}
          <svg className="dc-tekenlijn" style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, overflow: "visible", pointerEvents: "none" }}>
            <polyline points={[tekenLijn.start, ...tekenLijn.knikken, tekenLijn.muis].map((p) => `${p.x},${p.y}`).join(" ")} />
            {tekenLijn.knikken.map((k, i) => (
              <circle key={i} cx={k.x} cy={k.y} r={3} />
            ))}
          </svg>
        </ViewportPortal>
      )}
      <Controls showInteractive={false} />
      {contextMenu && createPortal(
        <div
          className="dc-contextmenu"
          ref={(el) => {
            if (!el) return;
            // Binnen het venster houden (lange menu's scrollen intern).
            const r = el.getBoundingClientRect();
            const maxTop = window.innerHeight - r.height - 8;
            const maxLeft = window.innerWidth - r.width - 8;
            if (contextMenu.y > maxTop) el.style.top = `${Math.max(8, maxTop)}px`;
            if (contextMenu.x > maxLeft) el.style.left = `${Math.max(8, maxLeft)}px`;
            // Eerste bruikbare optie voorselecteren (één keer per menu).
            if (!el.dataset.gefocust) {
              el.dataset.gefocust = "1";
              el.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
            }
          }}
          style={{ left: contextMenu.x, top: contextMenu.y, maxHeight: "calc(100vh - 16px)", overflowY: "auto" }}
          onContextMenu={(e) => e.preventDefault()}
          // Toetsenbord (§31.8): ↑/↓ wandelt langs de opties, Enter kiest (de
          // knop heeft focus), Escape sluit. Handig na een magic link: je
          // hand hoeft niet terug naar de muis voor de eerste optie.
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            const knoppen = [...e.currentTarget.querySelectorAll("button:not(:disabled)")];
            if (!knoppen.length) return;
            const i = knoppen.indexOf(document.activeElement);
            const stap = e.key === "ArrowDown" ? 1 : -1;
            knoppen[(i + stap + knoppen.length) % knoppen.length].focus();
          }}
        >
          {contextMenu.items.map((item, i) => {
            if (item.sep) return <div key={i} className="dc-contextmenu-sep" />;
            if (item.kop) return <div key={i} className="dc-contextmenu-kop">{item.label}</div>;
            const sleutel = item.id || `i${i}`;
            if (item.sub) {
              // Submenu (Mark, 18-10: layouts "als subitems, niet als hoofditems"). Opent bij
              // aanwijzen, klikken of →; ← of Escape gaat terug naar dit item.
              const open = (el, focus) => {
                const r = el.getBoundingClientRect();
                setSubMenu({ sleutel, items: item.sub, x: r.right - 2, y: r.top - 5, links: r.left, focus });
              };
              return (
                <button
                  key={sleutel}
                  className={"dc-contextmenu-item dc-contextmenu-item--sub" + (subMenu?.sleutel === sleutel ? " is-open" : "")}
                  data-sub={sleutel}
                  aria-haspopup="menu"
                  aria-expanded={subMenu?.sleutel === sleutel}
                  disabled={item.disabled || !item.sub.length}
                  onMouseEnter={(e) => open(e.currentTarget, false)}
                  onClick={(e) => open(e.currentTarget, true)}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowRight") return;
                    e.preventDefault();
                    open(e.currentTarget, true);
                  }}
                >
                  {item.icoon ? <span className="dc-contextmenu-icoon">{item.icoon}</span> : null}
                  {item.label}
                  <span className="dc-contextmenu-pijl" aria-hidden="true">▸</span>
                </button>
              );
            }
            return (
              <button
                key={sleutel}
                className="dc-contextmenu-item"
                disabled={item.disabled}
                onMouseEnter={subMenu ? () => setSubMenu(null) : undefined}
                onClick={() => {
                  setContextMenu(null);
                  item.onClick?.();
                }}
              >
                {item.icoon ? <span className="dc-contextmenu-icoon">{item.icoon}</span> : null}
                {item.label}
                {item.shortcut ? <span className="dc-contextmenu-sneltoets">{item.shortcut}</span> : null}
              </button>
            );
          })}
        </div>,
        contextMenu.vlak || document.body
      )}
      {contextMenu && subMenu && createPortal(
        <div
          className="dc-contextmenu dc-contextmenu--sub"
          role="menu"
          data-testid="contextmenu-sub"
          ref={(el) => {
            if (!el) return;
            // Past het niet rechts, dan links van het menu; en binnen het venster.
            const r = el.getBoundingClientRect();
            // Links van het hoofdmenu: verankerd aan de rechterkant, dus nooit over het ouder-item.
            if (subMenu.x + r.width > window.innerWidth - 8) {
              el.style.left = "auto";
              el.style.right = `${Math.max(8, window.innerWidth - subMenu.links - 2)}px`;
            }
            if (subMenu.y + r.height > window.innerHeight - 8) el.style.top = `${Math.max(8, window.innerHeight - r.height - 8)}px`;
            if (subMenu.focus && !el.dataset.gefocust) {
              el.dataset.gefocust = "1";
              el.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
            }
          }}
          style={{ left: subMenu.x, top: subMenu.y }}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "Escape") {
              // Terug naar het ouder-item; Escape sluit niet meteen het hele menu.
              e.preventDefault();
              e.stopPropagation();
              const sleutel = subMenu.sleutel;
              setSubMenu(null);
              document.querySelector(`.dc-contextmenu [data-sub="${CSS.escape(sleutel)}"]`)?.focus();
              return;
            }
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            const knoppen = [...e.currentTarget.querySelectorAll("button:not(:disabled)")];
            if (!knoppen.length) return;
            const i = knoppen.indexOf(document.activeElement);
            const stap = e.key === "ArrowDown" ? 1 : -1;
            knoppen[(i + stap + knoppen.length) % knoppen.length].focus();
          }}
        >
          {subMenu.items.map((item, i) =>
            item.sep ? (
              <div key={i} className="dc-contextmenu-sep" />
            ) : item.kop ? (
              <div key={i} className="dc-contextmenu-kop">{item.label}</div>
            ) : (
              <button
                key={item.id || i}
                className="dc-contextmenu-item"
                role="menuitem"
                disabled={item.disabled}
                title={item.titel || undefined}
                onClick={() => {
                  setContextMenu(null);
                  item.onClick?.();
                }}
              >
                {item.icoon ? <span className="dc-contextmenu-icoon">{item.icoon}</span> : null}
                {item.label}
                {item.shortcut ? <span className="dc-contextmenu-sneltoets">{item.shortcut}</span> : null}
              </button>
            )
          )}
        </div>,
        contextMenu.vlak || document.body
      )}
      <MiniMap pannable zoomable nodeComponent={MiniMapNode} />
    </ReactFlow>
    </InlineNaamContext.Provider>
    </TekenContext.Provider>
  );
}

export default function DiagramCanvas(props) {
  return (
    <ReactFlowProvider>
      <CanvasBinnenkant {...props} />
    </ReactFlowProvider>
  );
}
