/**
 * ElementNode — dé generieke React Flow-node van de diagramcore.
 *
 * Vervangt de per-type node-componenten: de vorm is het ShapeType achter
 * elementType.shape, getekend door de ene tekenaar (SjabloonShape.jsx); de
 * inhoud komt uit element.compartimenten. De node zelf
 * levert alleen de acht standaard-handles (zelfde id's als de umleditor-nodes:
 * source/target × top/bottom/left/right), zodat bestaande edge-handles
 * één-op-één blijven werken — plus de vlak-handle voor de verbind-modus
 * (zie inlineNaam.js) en het inline-tekstveld (NaamEditor.jsx: F2 / klik op
 * de naam of op een veld).
 *
 * `data` (aangeleverd door DiagramCanvas):
 *   - element      — het core-Element (model/schema.js)
 *   - elementType  — de opgeloste ElementType-descriptor
 *   - fieldTypesById / compartmentTypesById — opgeloste lookups uit het DiagramType
 */
import { memo, useContext, useLayoutEffect, useRef, useState } from "react";
import { Handle, NodeResizer, Position, useInternalNode } from "@xyflow/react";
import { buitenlabelZijde } from "../model/buitenlabel.js";
import { InlineNaamContext, VLAK_HANDLE, splitsVeldSleutel } from "./inlineNaam.js";
import NaamEditor from "./NaamEditor.jsx";
import { doorklikVan } from "../model/verwijstNaar.js";
import { zonderZichtbaarheid } from "../model/afgeleid.js";
import { SjabloonShape, sjabloonOpCanvas, sjabloonMinMaat, sjabloonNaamBuiten } from "./SjabloonShape.jsx";

const ONZICHTBAAR = {
  opacity: 0,
  width: 3,
  height: 3,
  minWidth: 0,
  minHeight: 0,
  pointerEvents: "none",
};

/* De vlak-handle beslaat de hele node. Inline stijl wint van React Flow's
   positieklassen (right/top/transform) en maatregels; of hij muis-input vangt
   regelt diagramcore.css (.dc-handle-vlak) op basis van de canvas-modus. */
const VLAK_STIJL = {
  position: "absolute",
  left: 0,
  top: 0,
  right: "auto",
  bottom: "auto",
  width: "100%",
  height: "100%",
  minWidth: 0,
  minHeight: 0,
  transform: "none",
  borderRadius: 0,
  border: "none",
  background: "transparent",
};

function StandaardHandles({ stijl, vlak }) {
  const s = stijl === "onzichtbaar" ? ONZICHTBAAR : undefined;
  return (
    <>

      {/* Vlak-handle éérst: de acht stippen komen later in de DOM en liggen
          dus bovenop — een precieze zijde kiezen blijft mogelijk, en een
          stip die over de naam ligt wint van "klik op de naam".
          `nokey`: met Shift ingedrukt (React Flow's selectionKeyCode) slikt
          het Pane anders élke pointerdown in om een kader-selectie te
          starten (onPointerDownCapture) — alleen een doel met .nokey
          ontsnapt daaraan. Zonder die klasse begint Shift+slepen vanaf een
          handle dus nooit een lijn. */}
      {vlak && (
        <Handle type="source" position={Position.Right} id={VLAK_HANDLE} className="dc-handle-vlak nokey" style={VLAK_STIJL} />
      )}
      {/* target-* eerst, source-* laatst — zelfde volgorde/z-index-truc als
          de umleditor-nodes, zodat slepen vanaf een rand de juiste kant op gaat. */}
      <Handle type="target" position={Position.Top} id="target-top" className="nokey" style={s} />
      <Handle type="target" position={Position.Bottom} id="target-bottom" className="nokey" style={s} />
      <Handle type="target" position={Position.Left} id="target-left" className="nokey" style={s} />
      <Handle type="target" position={Position.Right} id="target-right" className="nokey" style={s} />
      <Handle type="source" position={Position.Top} id="source-top" className="nokey" style={s} />
      <Handle type="source" position={Position.Bottom} id="source-bottom" className="nokey" style={s} />
      <Handle type="source" position={Position.Left} id="source-left" className="nokey" style={s} />
      <Handle type="source" position={Position.Right} id="source-right" className="nokey" style={s} />
    </>
  );
}

const vindNaamDoel = (wrapper) => wrapper.querySelector("[data-dc-naam], .dc-naam");

/**
 * NodeResizer die niet kleiner wil dan de shape zelf toestaat. Shapes dragen
 * eigen minima (inline minWidth/minHeight of .dc-node's min-width); was het
 * resizer-minimum lager, dan kromp het blauwe resize-kader wél en de vorm
 * níet — die stak dan rechts/onder uit het kader ("raar met extra lijnen",
 * gemeld 2026-10-07). Het anker-span zit ín de shape-root (children), dus
 * parentElement is die root; de computed min-width/height is de waarheid.
 */
function ShapeResizer({ minWidth, minHeight, ...rest }) {
  const ankerRef = useRef(null);
  const [shapeMin, setShapeMin] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const root = ankerRef.current?.parentElement;
    if (!root) return;
    const cs = getComputedStyle(root);
    const px = (v) => (typeof v === "string" && v.endsWith("px") ? parseFloat(v) || 0 : 0);
    const w = px(cs.minWidth);
    const h = px(cs.minHeight);
    setShapeMin((oud) => (oud.w === w && oud.h === h ? oud : { w, h }));
  });
  return (
    <>
      <span ref={ankerRef} style={{ display: "none" }} aria-hidden="true" />
      <NodeResizer minWidth={Math.max(minWidth, shapeMin.w)} minHeight={Math.max(minHeight, shapeMin.h)} {...rest} />
    </>
  );
}

/** Het veld (uit de eigen compartimenten) achter een veldsleutel, of null. */
function veldBijSleutel(element, sleutel) {
  const { compartmentType, index } = splitsVeldSleutel(sleutel);
  const comp = (element.compartimenten || []).find((c) => c.compartmentType === compartmentType && !c.extra);
  return comp?.velden?.[index] || null;
}

function ElementNode({ id, data, selected }) {
  const { element, elementType, bewerkbaar, onResize, fieldTypesById, compartmentTypesById } = data;
  const inlineNaam = useContext(InlineNaamContext);
  // Live maat tijdens het slepen aan de resizer: de vorm tekent zichzelf op die maat. Weg na
  // het loslaten; dan staat de maat in het voorkomen (data.size).
  const [liveMaat, setLiveMaat] = useState(null);
  // Een randelement dat op zijn gastheer zit (parentId): het buitenlabel staat aan de buitenkant
  // van de gastheer, niet altijd eronder (model/buitenlabel.js).
  const zelf = useInternalNode(id);
  const gastheer = useInternalNode(elementType?.randElement && zelf?.parentId ? zelf.parentId : "");
  if (!element || !elementType) return null;
  const labelZijde = gastheer?.measured?.width
    ? buitenlabelZijde(zelf.position, { w: zelf.measured?.width || 0, h: zelf.measured?.height || 0 }, { w: gastheer.measured.width, h: gastheer.measured.height })
    : "onder";
  const hernoemt = inlineNaam.nodeId === id;
  const veldSleutel = hernoemt ? inlineNaam.veld || null : null;
  const veld = veldSleutel ? veldBijSleutel(element, veldSleutel) : null;
  // Eén tekenaar: elk shape-id tekent via SjabloonShape (dezelfde tekenaar als documenten en
  // de render-API); een id zonder ShapeType krijgt de terugval per familie.
  const vormInfo = sjabloonOpCanvas(elementType.shape, elementType);
  // De naam onder de vorm: het type zegt het (`naamLabel: "buiten"`), of de vorm heeft geen
  // inhoudsvak (stap 4: begin/eind, ruit, junction, ArchiMate-figuren).
  const naamBuiten = elementType.naamLabel === "buiten" || sjabloonNaamBuiten(vormInfo, elementType);
  // Het tekstveld: de naam, of (bij een veldsleutel) de naam van dat veld.
  const editor = hernoemt && (!veldSleutel || veld) && (
    <NaamEditor
      key={veldSleutel || "naam"}
      waarde={veldSleutel ? veld.naam : element.naam}
      vindDoel={
        veldSleutel
          ? (wrapper) => {
              const rij = wrapper.querySelector(`[data-dc-veld="${CSS.escape(veldSleutel)}"]`);
              return rij?.querySelector(".dc-veld-naam") || rij;
            }
          : vindNaamDoel
      }
      plaats={naamBuiten || data.gedaante === "bol" ? "buiten" : elementType.compartments?.length ? "boven" : "midden"}
      klaar={(nieuw) => inlineNaam.klaar(id, nieuw, veldSleutel)}
      onSchuif={
        veldSleutel && inlineNaam.schuifVeld
          ? (richting, waarde) => inlineNaam.schuifVeld(id, veldSleutel, richting, waarde)
          : undefined
      }
    />
  );

  // Samentrekking (ontwerpprincipe "gedaanten van een samenstel"): een
  // voorkomen met gedaante "bol" rendert als lollipop-bolletje met de naam
  // eronder — de inhoud (operaties enz.) verdwijnt bewust uit beeld. De
  // relatielijnen blijven gewoon aan dit (kleine) voorkomen hangen.
  if (data.gedaante === "bol") {
    return (
      <>
        <div className={"dc-samentrek-bol" + (selected ? " is-geselecteerd" : "")}>
          <StandaardHandles stijl={elementType.handleStijl} />
        </div>
        {element.naam && !hernoemt && <span className="dc-buitenlabel" data-dc-naam="">{element.naam}</span>}
        {editor}
      </>
    );
  }

  const Shape = SjabloonShape;
  // Compartimenten verborgen op dit diagram/voorkomen: de shape krijgt een
  // type zonder compartimenten en een element zonder inhoud — alleen de kop.
  const verborgen = !!data.compartimentenVerborgen && (elementType.compartments?.length || element.compartimenten?.length);
  const shapeType = verborgen ? { ...elementType, compartments: [] } : elementType;
  const shapeElement = verborgen ? { ...element, compartimenten: [] } : data.zichtbaarheidVerborgen ? zonderZichtbaarheid(element) : element;
  const sjabloonMaat = liveMaat || (data.size ? { w: data.size.width, h: data.size.height } : null);
  const sjabloonMin = sjabloonMinMaat(vormInfo, elementType);

  const magResizen = bewerkbaar && elementType.resizebaar !== false;
  // Gedragsverwijzing (§3.2): een gevulde verwijzing toont een ⧉-badge in de
  // hoek — dubbelklik opent het gerefereerde diagram. Generiek in de node
  // (via children in de shape-root), zodat élke shape hem meekrijgt.
  // Sinds 20-10 via doorklikVan: ook de vaste M3-doorklik `verwijst naar` krijgt de badge.
  // De diagramverwijzing (superprofiel) ís de doorklik: geen extra badge.
  const heeftGedrag = elementType.shape !== "diagramverwijzing" && !!doorklikVan(element, elementType);
  // Buitenlabel (motor-primitief): kleine vaste vormen — BPMN-events en
  // -gateways, state machine begin/eind/keuze, activity-knooppunten — kunnen
  // hun naam niet ín de vorm dragen. `naamLabel: "buiten"` laat de motor hem
  // eronder zetten. Bewust een broer van de shape en niet een kind: shapes met
  // `.dc-node` hebben `overflow: hidden` en zouden het label wegknippen. De
  // React Flow-node-wrapper is `position: absolute` en dus het referentiekader.
  const toonBuitenlabel = naamBuiten && !!element.naam;
  // Verbind-modus: containers (pool, lane, package, systeemkader) krijgen
  // géén vlak-handle — een lijn op hun vlak loslaten is "leeg vlak dáárbinnen"
  // (magic link), en erin slepen legt al het lidmaatschap. Ankers evenmin.
  const vlakHandle = bewerkbaar && !elementType.containerVoor && elementType.id !== "__anker";

  return (
    <>
      <Shape
        element={shapeElement}
        elementType={shapeType}
        selected={!!selected}
        fieldTypesById={fieldTypesById}
        compartmentTypesById={compartmentTypesById}
        vormInfo={vormInfo}
        maat={sjabloonMaat}
      >
        {magResizen && (
          <ShapeResizer
            // Minimum-maten uit het elementtype (bv. smalle activatie-balken in
            // een sequence-diagram); default de klassieke box-minima, of de
            // minMaat van het ShapeType (sjabloonvorm). De shape zelf kan een
            // hoger minimum afdwingen (zie ShapeResizer).
            minWidth={sjabloonMin.w}
            minHeight={sjabloonMin.h}
            isVisible={!!selected}
            lineStyle={{ borderColor: "#2563eb" }}
            handleStyle={{ width: 10, height: 10, borderRadius: 3, borderColor: "#2563eb", background: "#ffffff" }}
            onResize={(_ev, params) => setLiveMaat({ w: Math.round(params.width), h: Math.round(params.height) })}
            // Trekken aan de linker-/bovenrand verschuift ook de positie
            // (params.x/y, relatief aan een eventuele parent): meegeven,
            // anders sprong de node na de rebuild terug naar zijn oude plek
            // met de nieuwe maat (gemeld 2026-10-07, mp4).
            onResizeEnd={(_ev, params) => {
              setLiveMaat(null);
              onResize?.(
                id,
                { width: Math.round(params.width), height: Math.round(params.height) },
                { x: params.x, y: params.y }
              );
            }}
          />
        )}
        {element.data?.vreemd && (
          // Element uit een andere taal (model/vreemd.js): het woont daar, hier staat een verwijzing.
          <span
            className="dc-vreemd-badge"
            data-testid="node-vreemd"
            title={element.data.vreemd.projectId ? `Uit het gebruikte project ${element.data.vreemd.projectNaam}; staat hier als verwijzing, alleen-lezen` : `Uit ${element.data.vreemd.taal}; staat hier als verwijzing`}
          >
            {element.data.vreemd.projectId ? `🔒 ${element.data.vreemd.projectNaam}` : element.data.vreemd.taal}
          </span>
        )}
        {data.fouten?.length > 0 && (
          // Profielregel met niveau "fout" (bv. dubbele naam per domein, 31-10); de tekst staat
          // ook bovenaan de inspector.
          <span className="dc-fout-badge" data-testid="node-fout" title={data.fouten.map((m) => m.tekst).join(" · ")}>
            ⚠
          </span>
        )}
        {(() => {
          // Marks (MDA): rechtsboven een teken voor de marks op het element zelf. Marks op een
          // veld staan achter de veldnaam (tekenaar); zijn de velden verborgen, dan tellen ze
          // hier mee. Eén mark: alleen het ruitje; meer: met het aantal.
          const m = element.data?._marks;
          if (!m) return null;
          const opVelden = Object.entries(m.velden || {});
          const mee = data.compartimentenVerborgen ? opVelden : [];
          const n = m.element.length + mee.reduce((som, [, lijst]) => som + lijst.length, 0);
          if (!n) return null;
          const tekst = [...m.element, ...mee.map(([naam, lijst]) => `${naam}: ${lijst.join(", ")}`)].join(" · ");
          return (
            <span
              className={"dc-mark-badge" + (data.fouten?.length ? " is-naast-fout" : "")}
              data-testid="node-marks"
              title={`Marks: ${tekst}`}
              onClick={() => setTimeout(() => window.dispatchEvent(new CustomEvent("omnium:marks-toon", { detail: { elementId: element.id } })), 80)}
            >
              {n > 1 ? `◆${n}` : "◆"}
            </span>
          );
        })()}
        {heeftGedrag && (
          <span className="dc-gedrag-badge" title="Dubbelklik: open het diagram waar dit element naar verwijst">
            ⧉
          </span>
        )}
        <StandaardHandles stijl={elementType.handleStijl} vlak={vlakHandle} />
        {/* Achtergrondkader: grijprand rondom (het binnenvlak laat klikken door
            naar het canvas, zie diagramcore.css). */}
        {elementType.achtergrond && (
          <>
            <span className="dc-kaderrand is-boven" aria-hidden="true" />
            <span className="dc-kaderrand is-onder" aria-hidden="true" />
            <span className="dc-kaderrand is-links" aria-hidden="true" />
            <span className="dc-kaderrand is-rechts" aria-hidden="true" />
          </>
        )}
      </Shape>
      {toonBuitenlabel && !(hernoemt && !veldSleutel) && (
        <span className={"dc-buitenlabel" + (labelZijde !== "onder" ? ` is-${labelZijde}` : "")} data-dc-naam="">{element.naam}</span>
      )}
      {editor}
    </>
  );
}

export default memo(ElementNode);
