/**
 * ZweefVenster — een los venster boven de simulatie (Mark 18-12): het paneel of het klavier zet je neer
 * waar je wilt, in plaats van vast onder het schema. Niet blokkerend: het schema, de scoop en de zijbalk
 * blijven te bedienen.
 *
 * Verslepen aan de kop, van grootte veranderen aan de hoek rechtsonder. Plek en grootte worden per
 * `sleutel` onthouden in de browser en blijven binnen het scherm. *Vastzetten* (`sluit`) zet de inhoud
 * terug op zijn vaste plek. Het venster staat in de boom van de Studio, zodat de kleuren van het thema
 * gelden.
 */
import { useEffect, useRef, useState } from "react";
import { binnenScherm } from "./zweefPlek.js";

const VOORVOEGSEL = "studio05-zweef-";

function bewaard(sleutel, begin) {
  try {
    const p = JSON.parse(localStorage.getItem(VOORVOEGSEL + sleutel) || "null");
    if (p && [p.x, p.y, p.b, p.h].every(Number.isFinite)) return p;
  } catch {
    /* geen opslag of kapotte waarde: de beginplek */
  }
  return begin;
}

const scherm = () => ({ b: window.innerWidth, h: window.innerHeight });

/**
 * @param {{sleutel: string, titel: string, begin: {x: number, y: number, b: number, h: number},
 *   sluit: () => void, kinderen?: any, children?: any, minB?: number, minH?: number, testid?: string}} props
 */
export function ZweefVenster({ sleutel, titel, begin, sluit, children, minB = 220, minH = 120, testid = "zweefvenster" }) {
  const [plek, zetPlek] = useState(() => binnenScherm(bewaard(sleutel, begin), scherm(), { minB, minH }));
  const sleep = useRef(/** @type {null|{soort: string, px: number, py: number, van: any}} */ (null));

  useEffect(() => {
    try {
      localStorage.setItem(VOORVOEGSEL + sleutel, JSON.stringify(plek));
    } catch {
      /* geen opslag: de plek geldt tot je weggaat */
    }
  }, [sleutel, plek]);
  // Een kleiner scherm: het venster schuift mee naar binnen.
  useEffect(() => {
    const pas = () => zetPlek((p) => binnenScherm(p, scherm(), { minB, minH }));
    window.addEventListener("resize", pas);
    return () => window.removeEventListener("resize", pas);
  }, [minB, minH]);

  const begint = (soort) => (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    sleep.current = { soort, px: e.clientX, py: e.clientY, van: plek };
  };
  const beweegt = (e) => {
    const s = sleep.current;
    if (!s) return;
    const dx = e.clientX - s.px, dy = e.clientY - s.py;
    const nieuw = s.soort === "plek" ? { ...s.van, x: s.van.x + dx, y: s.van.y + dy } : { ...s.van, b: s.van.b + dx, h: s.van.h + dy };
    zetPlek(binnenScherm(nieuw, scherm(), { minB, minH }));
  };
  const eindigt = () => { sleep.current = null; };
  const greep = { onPointerMove: beweegt, onPointerUp: eindigt, onPointerCancel: eindigt, onLostPointerCapture: eindigt };

  return (
    <div
      role="dialog"
      aria-label={titel}
      data-testid={testid}
      style={{ position: "fixed", left: plek.x, top: plek.y, width: plek.b, height: plek.h, zIndex: 40, display: "flex", flexDirection: "column", background: "var(--s-bg, #fff)", color: "var(--s-fg, #1f2937)", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 6, boxShadow: "0 8px 28px rgba(0, 0, 0, 0.28)", overflow: "hidden" }}
    >
      <div
        data-testid={`${testid}-kop`}
        onPointerDown={begint("plek")}
        {...greep}
        style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 4px 3px 10px", background: "var(--s-panel-head, #eceef2)", borderBottom: "1px solid var(--s-border, #e2e8f0)", cursor: "move", userSelect: "none", touchAction: "none", flex: "0 0 auto" }}
      >
        <span style={{ flex: 1, fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titel}</span>
        <button
          type="button"
          data-testid={`${testid}-vast`}
          title="Zet terug op de vaste plek in het scherm"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={sluit}
          style={{ fontSize: 11, padding: "1px 8px", borderRadius: 4, border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-bg, #fff)", color: "inherit", cursor: "pointer" }}
        >
          Vastzetten
        </button>
      </div>
      <div style={{ flex: "1 1 0", minHeight: 0, display: "flex", flexDirection: "column", overflow: "auto" }}>{children}</div>
      <div
        data-testid={`${testid}-hoek`}
        title="Sleep om groter of kleiner te maken"
        onPointerDown={begint("maat")}
        {...greep}
        style={{ position: "absolute", right: 0, bottom: 0, width: 16, height: 16, cursor: "nwse-resize", touchAction: "none", background: "linear-gradient(135deg, transparent 50%, var(--s-border, #94a3b8) 50%)" }}
      />
    </div>
  );
}
