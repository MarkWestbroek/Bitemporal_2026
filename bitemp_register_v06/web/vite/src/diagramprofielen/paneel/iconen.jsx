/**
 * paneel/iconen — de typeiconen van het profiel Paneel, in het raster van uml2Iconen (14×14, lijn 1,2,
 * één gevuld accent).
 */
import React from "react";
import { registreerTypeIcoon } from "../../diagramcore/shapes/typeIconen.jsx";

const basis = (maat, kinderen) => (
  <svg width={maat} height={maat} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    {kinderen}
  </svg>
);
const vol = { fill: "currentColor", stroke: "none" };

const GLYPHS = {
  "paneel-module": (
    <>
      <rect x="1.5" y="2" width="11" height="10" rx="1.2" />
      <circle cx="5" cy="6" r="1.6" />
      <circle cx="9.6" cy="6" r="1.2" {...vol} />
      <path d="M4 10h6" />
    </>
  ),
  "paneel-vak": (
    <>
      <rect x="1.5" y="2" width="11" height="10" rx="1.2" />
      <path d="M3.5 4.5h3.5" />
    </>
  ),
  "paneel-draaiknop": (
    <>
      <circle cx="7" cy="7" r="4.8" />
      <path d="M7 7V3.4" />
    </>
  ),
  "paneel-schuif": (
    <>
      <path d="M7 1.8v10.4" />
      <rect x="4" y="5.2" width="6" height="2.6" rx="0.6" {...vol} />
    </>
  ),
  "paneel-tuimelschakelaar": (
    <>
      <rect x="4.2" y="1.8" width="5.6" height="10.4" rx="1.4" />
      <rect x="5.6" y="3.2" width="2.8" height="3" rx="0.5" {...vol} />
    </>
  ),
  "paneel-keuzeschakelaar": (
    <>
      <path d="M4 2v10" />
      <circle cx="4" cy="4" r="1.6" {...vol} />
      <path d="M7.5 4h4.5M7.5 7.5h4.5M7.5 11h4.5" />
    </>
  ),
  "paneel-drukknop": (
    <>
      <circle cx="7" cy="7" r="4.8" />
      <circle cx="7" cy="7" r="2.4" {...vol} />
    </>
  ),
  "paneel-led": (
    <>
      <circle cx="7" cy="7" r="2.4" {...vol} />
      <path d="M7 1.6v1.4M7 11v1.4M1.6 7H3M11 7h1.4" />
    </>
  ),
  "paneel-display": (
    <>
      <rect x="1.5" y="3.5" width="11" height="7" rx="1" />
      <path d="M4.5 5.5v3M7 5.5h2.5v1.5H7v1.5h2.5" />
    </>
  ),
  "paneel-meter": (
    <>
      <path d="M1.8 10.5a5.2 5.2 0 0 1 10.4 0z" />
      <path d="M7 10.2l2.2-3.6" />
    </>
  ),
  "paneel-poort": (
    <>
      <circle cx="7" cy="7" r="4.8" />
      <circle cx="7" cy="7" r="1.8" {...vol} />
    </>
  ),
  "paneel-realisatie": (
    <>
      <rect x="1.5" y="2.5" width="4" height="9" rx="0.8" />
      <rect x="8.5" y="2.5" width="4" height="9" rx="0.8" />
      <path d="M5.5 5h3M5.5 9h3" />
    </>
  ),
};

let _geregistreerd = false;

/** Registreer de iconen (idempotent). */
export function registreerPaneelIconen() {
  if (_geregistreerd) return;
  _geregistreerd = true;
  for (const [id, glyph] of Object.entries(GLYPHS)) registreerTypeIcoon(id, ({ maat = 14 }) => basis(maat, glyph));
}

export const PANEEL_ICOON_IDS = Object.keys(GLYPHS);
