/**
 * SjabloonShape — de canvas-adapter van "één tekenaar" (plan 2026-11-04, stap 3): een vorm met
 * een ShapeType + ShapeRenderer (types/shapeType.js, `tekenbareVorm`) tekent op het canvas met
 * dezelfde tekenaar als documenten, gedeelde plaatjes en render-svc (tekenaar/voorkomen.js),
 * als <svg> ter grootte van het voorkomen. Eromheen blijft alles van React Flow en ElementNode:
 * handles, resizer, badges, buitenlabel en de inline-editor (die vindt `data-dc-naam` en
 * `data-dc-veld` nu op <text>-regels).
 *
 * Maat: de bewaarde maat van het voorkomen (`data.size`), tijdens resizen de live maat uit de
 * NodeResizer, anders de gemeten inhoud (tekenaar/maat.js) — dezelfde regels als op de server.
 * Thema: de tekenaar kleurt met `var(--diagram-*)`; diagramcore.css wijst die op het canvas naar
 * de canvas-tokens (--dc-node-vulling, --dc-node-rand). Selectie: CSS zet de omtrek in de
 * selectiekleur (`.dc-sjabloon.is-geselecteerd .dc-omtrek`).
 *
 * Sinds de opruimstap (05-11) is dit de enige route: `sjabloonOpCanvas(shapeId, elementType)`
 * geeft voor élk shape-id een tekenbare vorm — het geregistreerde ShapeType, of voor een
 * onbekend id dezelfde terugval per familie als documenten en de server (`tekenaar/vormen.js`).
 * De oude React-componenten per profiel en de shape-registry zijn weg.
 *
 * Diagramverwijzing: de naam van het doeldiagram komt live uit `model/diagramNamen.js`
 * (hertekent als het doel hernoemd of verwijderd wordt); is het doel weg, dan is de naam
 * doorgestreept en de rand rood.
 *
 * Diagramkennis: een renderer met `leestDiagram: true` (de sequence-levenslijn: activaties uit
 * de berichten, lengte tot onder haar laagste punt) krijgt hier het **levende** diagram — de
 * nodes uit de React Flow-store, dus ook de posities tijdens het slepen — en de elementen uit
 * `TekenContext` (DiagramCanvas). Buiten een canvas (vormvoorbeelden) is er geen context en
 * tekent zo'n vorm zonder diagram.
 */
import { createContext, useContext, useId, useMemo } from "react";
import { useStore, useNodeId } from "@xyflow/react";
import { tekenbareVorm, minMaatVan } from "../types/shapeType.js";
import { vormVoor } from "../tekenaar/vormen.js";
import { useDiagramNaam, heeftDiagramNaamBron } from "../model/diagramNamen.js";
import { normaliseerVerwijzing } from "../model/verwijstNaar.js";
import { maakPalet } from "../../diagramsvg/thema.js";
import { bouwVoorkomen, tekenVoorkomen, basisVanPalet, isPuntNode } from "../tekenaar/voorkomen.js";
import { naarReact } from "../tekenaar/naarReact.js";
import { delenVan, heeftDeelBinnen } from "../tekenaar/delenBinnen.js";
import "../tekenaar/basisVormen.js"; // registreert de basis-ShapeTypes en de bibliotheek-renderers

/**
 * Wat het canvas aan diagramkennis meegeeft aan een renderer met `leestDiagram`: de elementen
 * van het model (ook de connectoren — berichten zijn geen nodes). DiagramCanvas zet hem.
 * Voor `leestDelen` ook de typen (welke relatie verbergt haar lijn bij nesting).
 * Sinds 09-12 ook `connectorVoorkomens` en `lijnen` van het diagram (welk voorkomen een lijn kiest).
 * @type {import("react").Context<{elements: Record<string, Object>, diagramId: string|null, elementTypesById?: Record<string, Object>, connectorVoorkomens?: Object, lijnen?: Object}|null>}
 */
export const TekenContext = createContext(null);

/** De canvas-palet: thema-tokens, door diagramcore.css gekoppeld aan de canvas-tokens. */
const BASIS = basisVanPalet(maakPalet("auto"));

/**
 * De tekenbare vorm voor een shape-id: het ShapeType, of de terugval per familie voor een id
 * zonder ShapeType (een vorm uit een ouder profiel, een typefout in een eigen profiel).
 * @param {string} shapeId
 * @param {Object} [elementType]
 * @returns {{shapeType: Object, renderer: Object}}
 */
export function sjabloonOpCanvas(shapeId, elementType = null) {
  return tekenbareVorm(shapeId) || vormVoor(shapeId || "class-box", elementType);
}

/** Minimummaat voor de resizer: ShapeType, overschreven door ElementType.minBreedte/minHoogte. */
export function sjabloonMinMaat(vormInfo, elementType) {
  return minMaatVan(vormInfo.shapeType, elementType) || { w: 0, h: 0 };
}

/**
 * De bewaarde maat van een voorkomen binnen de bovengrens van zijn renderer (levenslijn: nooit
 * breder dan 14). De tekenaar knipt de vorm zelf al af (voorkomen.js); hiermee volgt ook de
 * node-wrapper van React Flow, en dus het selectiekader.
 * @param {string} shapeId
 * @param {Object} elementType
 * @param {{width: number, height: number}} size
 * @param {Object} element
 * @returns {{width: number, height: number}}
 */
export function sjabloonBegrensdeMaat(shapeId, elementType, size, element) {
  const info = sjabloonOpCanvas(shapeId, elementType);
  const grens = info?.renderer?.bovengrens?.({ element, elementType, parameters: info.shapeType.parameters || {}, stijl: {}, diagram: null, elementen: null, node: null });
  if (!grens || !size) return size;
  return { width: Math.min(size.width, grens.w ?? Infinity), height: Math.min(size.height, grens.h ?? Infinity) };
}

/**
 * Een vorm zonder inhoudsvak (`parameters.inhoud: "geen"`: begin/eind, ruit, junction, de
 * ArchiMate-figuren) draagt zijn naam als buitenlabel — dezelfde regel als in de tekenaar
 * (index.js: geen vak → buitenlabel, tenzij `naamLabel: "geen"`).
 */
export function sjabloonNaamBuiten(vormInfo, elementType) {
  return !!vormInfo && vormInfo.shapeType.parameters?.inhoud === "geen" && elementType?.naamLabel !== "geen";
}


export function SjabloonShape(props) {
  const teken = useContext(TekenContext);
  // Alleen een renderer die het diagram leest volgt de canvas-store; de rest hertekent niet bij
  // elke verplaatsing van een andere node.
  if (teken && props.vormInfo.renderer.leestDiagram) return <SjabloonMetDiagram {...props} teken={teken} />;
  if (teken && props.vormInfo.renderer.leestDelen) return <SjabloonMetDelen {...props} teken={teken} />;
  if (props.vormInfo.shapeType.id === "diagramverwijzing") return <SjabloonVerwijzing {...props} />;
  return <SjabloonKern {...props} />;
}

/** Diagramverwijzing: de naam van het doel live; een verdwenen doel doorgestreept en rood. */
function SjabloonVerwijzing(props) {
  const verw = normaliseerVerwijzing(props.element.data?.verwijstNaar);
  const doelNaam = useDiagramNaam(verw);
  const weg = !!verw && heeftDiagramNaamBron() && !doelNaam;
  const diagramId = verw?.diagramId || null;
  const verwijzing = useMemo(() => ({ naam: doelNaam || diagramId || "(kies een diagram)", weg }), [doelNaam, diagramId, weg]);
  return <SjabloonKern {...props} verwijzing={verwijzing} titel={weg ? "Het diagram bestaat niet meer" : "Dubbelklik: open dit diagram"} />;
}

/** Het levende diagram uit de React Flow-store, in de vorm van het model (elementId, position, size). */
function SjabloonMetDiagram({ teken, ...props }) {
  const nodes = useStore((s) => s.nodes);
  // Het eigen voorkomen (`ctx.node`, 09-12): een element dat vaker op het diagram staat (een net
  // in een schakeling) tekent per voorkomen anders, bv. een stip waar drie draden samenkomen.
  const nodeId = useNodeId();
  const diagram = useMemo(
    () => ({
      id: teken.diagramId,
      nodes: nodes.filter((n) => n.data?.element).map((n) => ({ elementId: n.data.element.id, nodeId: n.id, position: n.position, ...(n.data.size ? { size: n.data.size } : {}) })),
      // Welk voorkomen een lijn kiest en hoe hij loopt, zoals in het model (alleen-lezen).
      ...(teken.connectorVoorkomens ? { connectorVoorkomens: teken.connectorVoorkomens } : {}),
      ...(teken.lijnen ? { lijnen: teken.lijnen } : {}),
    }),
    [nodes, teken.diagramId, teken.connectorVoorkomens, teken.lijnen]
  );
  const node = useMemo(() => (nodeId ? { nodeId, elementId: props.element?.id } : null), [nodeId, props.element?.id]);
  return <SjabloonKern {...props} diagram={diagram} elements={teken.elements} node={node} />;
}

/**
 * Een deel in de buik van het geheel (`leestDelen`, tekenaar/delenBinnen.js): volgt alleen de
 * uitkomst ja/nee uit de React Flow-store, met de absolute vlakken (een geheel of deel kan zelf
 * in een grouping liggen). De selector geeft een boolean, dus de vorm hertekent alleen als die omslaat.
 */
function SjabloonMetDelen({ teken, ...props }) {
  const nodeId = useNodeId();
  const elementId = props.element.id;
  const delen = useMemo(() => delenVan(elementId, teken.elements, teken.elementTypesById), [elementId, teken.elements, teken.elementTypesById]);
  const delenBinnen = useStore((s) => {
    if (!delen.size || !nodeId) return false;
    const vlakVan = (n) => {
      const p = n?.internals?.positionAbsolute || n?.position;
      return p ? { elementId: n.data?.element?.id, x: p.x, y: p.y, w: n.measured?.width ?? n.width ?? 0, h: n.measured?.height ?? n.height ?? 0 } : null;
    };
    const zelf = vlakVan(s.nodeLookup.get(nodeId));
    if (!zelf) return false;
    const vlakken = [];
    for (const n of s.nodeLookup.values()) {
      if (n.id === nodeId || !delen.has(n.data?.element?.id)) continue;
      const v = vlakVan(n);
      if (v) vlakken.push(v);
    }
    return heeftDeelBinnen(zelf, delen, vlakken);
  });
  return <SjabloonKern {...props} delenBinnen={delenBinnen} />;
}

function SjabloonKern({ element, elementType, selected, fieldTypesById, compartmentTypesById, vormInfo, maat, diagram = null, elements = null, node = null, verwijzing = null, delenBinnen = false, titel = undefined, children }) {
  // Uniek per node-instantie (clip-id); twee canvassen in één document delen anders id's.
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const getekend = useMemo(() => {
    const box = bouwVoorkomen({
      element,
      elementType,
      shapeType: vormInfo.shapeType,
      renderer: vormInfo.renderer,
      maat: maat && maat.w > 0 && maat.h > 0 ? maat : null,
      // Alleen `leestDiagram` krijgt zijn voorkomen mee (zonder maat: die komt uit `maat`).
      ref: node,
      diagram,
      elements,
      verwijzing,
      delenBinnen,
      fieldTypesById,
      compartmentTypesById,
      basis: BASIS,
      idPrefix: `sj${uid}`,
    });
    const { omtrek, inhoud, ornament, vak } = tekenVoorkomen(box);
    // Knipvlak: de vorm, verruimd met een inhoudsvak dat erbuiten ligt (een renderer mag de naam
    // naast of onder de vorm zetten).
    const knip = { x0: Math.min(0, vak?.x ?? 0), y0: Math.min(0, vak?.y ?? 0), x1: Math.max(box.w, vak ? vak.x + vak.w : 0), y1: Math.max(box.h, vak ? vak.y + vak.h : 0) };
    return { w: box.w, h: box.h, omtrek, inhoud, ornament, knip, ondergrens: box.ondergrens };
  }, [element, elementType, vormInfo, maat, diagram, elements, node, verwijzing, fieldTypesById, compartmentTypesById, uid]);
  const { w, h, knip } = getekend;
  // De resizer leest het minimum van deze root (ShapeResizer): een dynamische ondergrens van de
  // renderer telt mee, anders krimpt het resize-kader wel en de vorm niet.
  const vast = sjabloonMinMaat(vormInfo, elementType);
  // Een bewaarde maat kleiner dan het minimum wint (zoals --dc-node-min in DiagramCanvas): de vorm
  // tekent op die maat, dus het kader ook — anders stak het selectiekader ver buiten een smalle
  // taak uit (MCP/import maakte 100 px, het minimum was 180; Mark 08-11).
  const min = {
    w: Math.min(w, Math.max(vast.w, getekend.ondergrens?.w ?? 0)),
    h: Math.min(h, Math.max(vast.h, getekend.ondergrens?.h ?? 0)),
  };
  const clipId = `sj${uid}-knip`;
  return (
    <div
      className={
        "dc-sjabloon" +
        (selected ? " is-geselecteerd" : "") +
        (isPuntNode(vormInfo.shapeType, elementType) ? " dc-punt-node" : "") +
        // Canvas-klasse uit het ShapeType (bv. dc-seq-punt: handles op de rand, zichtbaar bij hover).
        (vormInfo.shapeType.parameters?.klasse ? ` ${vormInfo.shapeType.parameters.klasse}` : "")
      }
      data-shape={vormInfo.shapeType.id}
      data-testid={vormInfo.shapeType.parameters?.testId}
      title={titel}
      style={{ width: w, height: h, minWidth: min.w, minHeight: min.h }}
    >
      <svg className="dc-sjabloon-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
        <defs>
          {/* Inhoud nooit buiten de vorm (zoals `overflow: hidden` op .dc-node); het ornament mag wél uitsteken. */}
          <clipPath id={clipId}>
            <rect x={knip.x0} y={knip.y0} width={knip.x1 - knip.x0} height={knip.y1 - knip.y0} />
          </clipPath>
        </defs>
        <g className="dc-omtrek">{naarReact(getekend.omtrek)}</g>
        {getekend.inhoud && <g clipPath={`url(#${clipId})`}>{naarReact(getekend.inhoud)}</g>}
        {getekend.ornament && <g className="dc-ornament">{naarReact(getekend.ornament)}</g>}
      </svg>
      {children}
    </div>
  );
}
