// @ts-check
/**
 * ZoomVak — een tekening (SVG als HTML) die je kunt zoomen en verschuiven zoals het canvas van de
 * Studio (React Flow): het muiswiel zoomt rond de muis, slepen op een leeg stuk schuift de
 * tekening, en linksonder staan −, + en "passend". Een beweging tot 6 px is een klik (zoals
 * `paneClickDistance` op het canvas), zodat prikken op een draad gewoon blijft werken.
 *
 * Gebruikt door de simulatie van een schakeling. De weergaven op het schema (leds, knoppen,
 * meters) zitten in dezelfde SVG en schalen dus vanzelf mee; ze krijgen voorrang: op een knop
 * draait het wiel de knop en slepen bedient hem.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const MIN = 0.1;
const MAX = 4;
/** Tot zoveel pixels is een beweging een klik, geen verschuiving. */
const KLIK_PX = 6;
/** Waar het wiel en slepen niet de tekening raken maar een weergave of een veld. */
const NIET_VAN_MIJ = "[data-bedien], [data-meter], input, select, button, textarea";

/** Per tekening (sleutel) het laatste beeld, zodat terugkomen op een schema niet opnieuw past. */
const BEELDEN = new Map();

/**
 * @param {{html: string, sleutel: string, binnenRef: import("react").MutableRefObject<HTMLDivElement|null>,
 *   testId?: string}} props
 *   `sleutel`: wisselt de tekening (een ander schema), dan past ze opnieuw in het vak.
 */
export function ZoomVak({ html, sleutel, binnenRef, testId }) {
  const vak = useRef(/** @type {HTMLDivElement|null} */ (null));
  const [beeld, setBeeld] = useState(() => BEELDEN.get(sleutel) || null);
  const beeldRef = useRef(beeld);
  beeldRef.current = beeld;
  const zet = useCallback((/** @type {{x: number, y: number, k: number}} */ b) => {
    BEELDEN.set(sleutel, b);
    setBeeld(b);
  }, [sleutel]);

  /** De tekening passend in het vak, gecentreerd (niet groter dan 2×). */
  const pas = useCallback(() => {
    const v = vak.current, svg = binnenRef.current?.querySelector("svg");
    if (!v || !svg) return;
    const w = Number(svg.getAttribute("width")) || svg.viewBox?.baseVal?.width || svg.getBBox().width;
    const h = Number(svg.getAttribute("height")) || svg.viewBox?.baseVal?.height || svg.getBBox().height;
    const marge = 24;
    const k = Math.max(MIN, Math.min(2, (v.clientWidth - 2 * marge) / w, (v.clientHeight - 2 * marge) / h));
    zet({ k, x: (v.clientWidth - w * k) / 2, y: (v.clientHeight - h * k) / 2 });
  }, [binnenRef, zet]);

  // Een nieuwe tekening: vaste maat (de schaal doet het zoomen), en passend als er nog geen beeld is.
  useLayoutEffect(() => {
    const svg = binnenRef.current?.querySelector("svg");
    if (svg) {
      svg.style.maxWidth = "none";
      svg.style.height = "";
      svg.style.display = "block";
    }
    const bewaard = BEELDEN.get(sleutel);
    if (bewaard) setBeeld(bewaard);
    else pas();
  }, [sleutel, html, pas, binnenRef]);

  /** Zoom met factor `f` rond het punt (px, py) in het vak. */
  const zoomRond = useCallback((/** @type {number} */ f, /** @type {number} */ px, /** @type {number} */ py) => {
    const b = beeldRef.current;
    if (!b) return;
    const k = Math.max(MIN, Math.min(MAX, b.k * f));
    const r = k / b.k;
    zet({ k, x: px - (px - b.x) * r, y: py - (py - b.y) * r });
  }, [zet]);

  // Het wiel: een gewone (niet-passieve) luisteraar, anders mag preventDefault niet.
  useEffect(() => {
    const v = vak.current;
    if (!v) return undefined;
    const wiel = (/** @type {WheelEvent} */ e) => {
      if (/** @type {Element} */ (e.target).closest?.(NIET_VAN_MIJ)) return;
      e.preventDefault();
      const r = v.getBoundingClientRect();
      const stap = e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 0.002);
      zoomRond(Math.exp(-stap), e.clientX - r.left, e.clientY - r.top);
    };
    v.addEventListener("wheel", wiel, { passive: false });
    return () => v.removeEventListener("wheel", wiel);
  }, [zoomRond]);

  // Slepen schuift; tot KLIK_PX is het een klik. Na echt slepen telt de klik die volgt niet.
  const sleep = useRef(/** @type {null | {id: number, sx: number, sy: number, x: number, y: number, bezig: boolean}} */ (null));
  const neer = (/** @type {import("react").PointerEvent} */ e) => {
    if (e.button !== 0 || /** @type {Element} */ (e.target).closest?.(NIET_VAN_MIJ) || !beeldRef.current) return;
    sleep.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: beeldRef.current.x, y: beeldRef.current.y, bezig: false };
  };
  const beweeg = (/** @type {import("react").PointerEvent} */ e) => {
    const s = sleep.current;
    if (!s || s.id !== e.pointerId || !beeldRef.current) return;
    const dx = e.clientX - s.sx, dy = e.clientY - s.sy;
    if (!s.bezig) {
      if (Math.hypot(dx, dy) <= KLIK_PX) return;
      s.bezig = true;
      try { vak.current?.setPointerCapture(e.pointerId); } catch { /* geen actieve pointer */ }
    }
    zet({ ...beeldRef.current, x: s.x + dx, y: s.y + dy });
  };
  const op = (/** @type {import("react").PointerEvent} */ e) => {
    const s = sleep.current;
    sleep.current = null;
    if (!s?.bezig) return;
    // De klik die na het loslaten komt, hoort bij het slepen: niet doorgeven (geen meter prikken).
    const slik = (/** @type {Event} */ k) => { k.stopPropagation(); k.preventDefault(); };
    vak.current?.addEventListener("click", slik, { capture: true, once: true });
    setTimeout(() => vak.current?.removeEventListener("click", slik, { capture: true }), 0);
  };

  const knop = { border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-bg, #fff)", color: "var(--s-fg, #1f2937)", width: 26, height: 24, cursor: "pointer", padding: 0, fontSize: 14, lineHeight: "20px" };
  const midden = () => [(vak.current?.clientWidth || 0) / 2, (vak.current?.clientHeight || 0) / 2];
  return (
    <div
      ref={vak}
      // Dezelfde thema-kleuren als het canvas: zonder deze klasse blijft de tekst in het donkere thema donker.
      className="dc-canvasvlak"
      data-testid={testId}
      data-zoom={beeld ? beeld.k.toFixed(3) : ""}
      style={{ position: "relative", overflow: "hidden", flex: 1, minHeight: 120, cursor: sleep.current?.bezig ? "grabbing" : "default", touchAction: "none" }}
      onPointerDown={neer}
      onPointerMove={beweeg}
      onPointerUp={op}
      onPointerCancel={op}
    >
      <div
        ref={binnenRef}
        style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: beeld ? `translate(${beeld.x}px, ${beeld.y}px) scale(${beeld.k})` : undefined, visibility: beeld ? "visible" : "hidden" }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <div style={{ position: "absolute", left: 10, bottom: 10, display: "flex", alignItems: "center", gap: 0, boxShadow: "0 1px 3px rgba(0,0,0,.15)" }} onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" data-testid="simulatie-zoom-uit" title="Uitzoomen" style={knop} onClick={() => zoomRond(1 / 1.25, ...midden())}>
          −
        </button>
        <button type="button" data-testid="simulatie-zoom-in" title="Inzoomen" style={{ ...knop, borderLeft: "none" }} onClick={() => zoomRond(1.25, ...midden())}>
          +
        </button>
        <button type="button" data-testid="simulatie-zoom-passend" title="Passend in het vak" style={{ ...knop, borderLeft: "none", width: "auto", padding: "0 6px", fontSize: 11 }} onClick={pas}>
          passend
        </button>
        <span style={{ fontSize: 11, color: "var(--s-fg-muted, #64748b)", marginLeft: 6, fontVariantNumeric: "tabular-nums", background: "var(--s-bg, #fff)", padding: "0 4px" }}>{beeld ? Math.round(beeld.k * 100) : 100}%</span>
      </div>
    </div>
  );
}
