/**
 * StempelRegels — "Aangemaakt …" en "Laatst gewijzigd …" onder de kop van een element, diagram of
 * map (Stempel, besluiten Mark 12-12-2026). Alleen-lezen; niets als er geen stempel is.
 */
import React from "react";
import { stempelTekst } from "../model/stempel.js";

export default function StempelRegels({ x, stijl = null }) {
  const a = stempelTekst(x?.aangemaakt);
  const g = stempelTekst(x?.gewijzigd);
  if (!a && !g) return null;
  return (
    <div data-testid="stempel-regels" style={{ fontSize: 11, color: "var(--s-fg-muted, #64748b)", margin: "2px 0 6px", lineHeight: 1.4, ...(stijl || {}) }}>
      {a && <div data-testid="stempel-aangemaakt">Aangemaakt {a}</div>}
      {g && <div data-testid="stempel-gewijzigd">Laatst gewijzigd {g}</div>}
    </div>
  );
}
