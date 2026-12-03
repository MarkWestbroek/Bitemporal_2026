/**
 * adr/iconen — de twee typeiconen van het ADR-profiel (besluit, optie), in het raster van
 * uml2Iconen (14×14, lijn 1,2, één gevuld accent).
 */
import React from "react";
import { registreerTypeIcoon } from "../../diagramcore/shapes/typeIconen.jsx";

const basis = (maat, kinderen) => (
  <svg width={maat} height={maat} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    {kinderen}
  </svg>
);

const GLYPHS = {
  /** Besluit: een splitsing waarvan één tak gekozen is (gevulde punt). */
  "adr-besluit": (m) =>
    basis(m, (
      <>
        <path d="M2 7 H6 M6 7 L11 3 M6 7 L11 11" />
        <circle cx="11.2" cy="3" r="1.6" fill="currentColor" stroke="none" />
        <circle cx="11.2" cy="11" r="1.3" />
      </>
    )),
  /** Optie: een open keuzerondje met een regel. */
  "adr-optie": (m) =>
    basis(m, (
      <>
        <circle cx="4" cy="7" r="2.2" />
        <path d="M8 7 H12.5" />
      </>
    )),
};

let _geregistreerd = false;

/** Registreer de iconen (idempotent). */
export function registreerAdrIconen() {
  if (_geregistreerd) return;
  _geregistreerd = true;
  for (const [id, teken] of Object.entries(GLYPHS)) registreerTypeIcoon(id, ({ maat = 14 }) => teken(maat));
}

export const ADR_ICOON_IDS = Object.keys(GLYPHS);
