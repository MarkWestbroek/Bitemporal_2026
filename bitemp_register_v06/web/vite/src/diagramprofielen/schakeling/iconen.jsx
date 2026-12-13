/**
 * schakeling/iconen — taakbalk- en boomglyphs voor het profiel "elektronische schakeling".
 * 14px-vormen in currentColor op het typeIconen-koppelvlak (zoals uml2Iconen.jsx). Het icoon is
 * het silhouet van het schemasymbool. Namespace `sch-`.
 */
import React from "react";
import { registreerTypeIcoon } from "../../diagramcore/shapes/typeIconen.jsx";

const basis = (maat, kinderen) => (
  <svg width={maat} height={maat} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    {kinderen}
  </svg>
);
const vul = { fill: "currentColor", stroke: "none" };

/** @type {Record<string, (m: number) => JSX.Element>} */
const GLYPHS = {
  /** Onderdeel (IC): doosje met pootjes aan weerszijden. */
  "sch-onderdeel": (m) => basis(m, <><rect x="4" y="2" width="6" height="10" /><path d="M1.5 4.5 H4 M1.5 9.5 H4 M10 4.5 H12.5 M10 9.5 H12.5" /></>),
  /** Weerstand: het rechthoekje (IEC) tussen twee draden. */
  "sch-weerstand": (m) => basis(m, <><rect x="3.5" y="5" width="7" height="4" /><path d="M1 7 H3.5 M10.5 7 H13" /></>),
  /** Condensator: twee platen. */
  "sch-condensator": (m) => basis(m, <path d="M1 7 H5.5 M8.5 7 H13 M5.5 3 V11 M8.5 3 V11" />),
  /** Diode: driehoek tegen een streep. */
  "sch-diode": (m) => basis(m, <><path d="M1 7 H4.5 M9.5 7 H13 M9.5 3.5 V10.5" /><path d="M4.5 3.5 L9.5 7 L4.5 10.5 Z" {...vul} /></>),
  /** Transistor: basisstreep met collector en emitter. */
  "sch-transistor": (m) => basis(m, <path d="M1.5 7 H6 M6 3.5 V10.5 M6 5.5 L10.5 2.5 M6 8.5 L10.5 11.5" />),
  /** Potmeter: weerstand met een loper van boven. */
  "sch-potmeter": (m) => basis(m, <><rect x="3.5" y="6.5" width="7" height="4" /><path d="M1 8.5 H3.5 M10.5 8.5 H13 M7 1.5 V5.5 M5.6 4 L7 5.8 L8.4 4" /></>),
  /** Dubbele potmeter: twee helften met de lopers aan één as. */
  "sch-dubbelepotmeter": (m) => basis(m, <><rect x="1.5" y="7.5" width="4" height="3" /><rect x="8.5" y="7.5" width="4" height="3" /><path d="M0.5 9 H1.5 M5.5 9 H8.5 M12.5 9 H13.5 M3.5 3 V7 M10.5 3 V7 M3.5 3 H10.5" /></>),
  /** Spoel: drie windingen. */
  "sch-spoel": (m) => basis(m, <path d="M1 8 H2.5 a1.5 1.5 0 0 1 3 0 a1.5 1.5 0 0 1 3 0 a1.5 1.5 0 0 1 3 0 H13" />),
  /** Led: diode met twee pijltjes. */
  "sch-led": (m) => basis(m, <><path d="M1 8.5 H4.5 M9.5 8.5 H13 M9.5 5.5 V11.5 M8 3.5 L10 1.5 M10.5 4.5 L12.5 2.5" /><path d="M4.5 5.5 L9.5 8.5 L4.5 11.5 Z" {...vul} /></>),
  /** Buis: ballon met anode, rooster en kathode. */
  "sch-buis": (m) => basis(m, <><circle cx="7" cy="7" r="5" /><path d="M4.5 4.5 H9.5 M7 4.5 V1 M4 7 H5.2 M6.4 7 H7.6 M8.8 7 H10 M4.8 9.5 H9.2 M7 9.5 V13" /></>),
  /** Transformator: twee wikkelingen om een kern. */
  "sch-trafo": (m) => basis(m, <path d="M4.5 2 a1.6 1.6 0 0 1 0 3.3 a1.6 1.6 0 0 1 0 3.3 a1.6 1.6 0 0 1 0 3.4 M9.5 2 a1.6 1.6 0 0 0 0 3.3 a1.6 1.6 0 0 0 0 3.3 a1.6 1.6 0 0 0 0 3.4 M7 2 V12" />),
  /** Opamp: de driehoek met twee ingangen en een uitgang. */
  "sch-opamp": (m) => basis(m, <path d="M4 2 L11.5 7 L4 12 Z M1.5 4.5 H4 M1.5 9.5 H4 M11.5 7 H13" />),
  /** Spanningsregelaar: blok met in, uit en een poot naar aarde. */
  "sch-regelaar": (m) => basis(m, <><rect x="3.5" y="3" width="7" height="6" /><path d="M1 6 H3.5 M10.5 6 H13 M7 9 V12.5" /></>),
  /** IC: behuizing met een kerf en pootjes aan twee kanten. */
  "sch-ic": (m) => basis(m, <><rect x="4" y="1.5" width="6" height="11" /><path d="M6 1.5 a1 1 0 0 0 2 0 M2 4 H4 M2 7 H4 M2 10 H4 M10 4 H12 M10 7 H12 M10 10 H12" /></>),
  /** Schakelaar: open contact. */
  "sch-schakelaar": (m) => basis(m, <><path d="M1 9 H4.5 M9.5 9 H13 M4.5 9 L9 5" /><circle cx="4.5" cy="9" r="0.9" {...vul} /><circle cx="9.5" cy="9" r="0.9" {...vul} /></>),
  /** Kristal: plaatje tussen twee platen. */
  "sch-kristal": (m) => basis(m, <><rect x="5.5" y="3.5" width="3" height="7" /><path d="M1 7 H3.5 M10.5 7 H13 M3.5 4 V10 M10.5 4 V10" /></>),
  /** Zekering: doorlopende draad door een doosje. */
  "sch-zekering": (m) => basis(m, <><rect x="3.5" y="5" width="7" height="4" /><path d="M1 7 H13" /></>),
  /** Relais: spoelblok met een schuine streep. */
  "sch-relais": (m) => basis(m, <><rect x="3" y="3" width="8" height="8" /><path d="M3 11 L11 3" /></>),
  /** Subschakeling: blok met een kleiner blok erin. */
  "sch-subschakeling": (m) => basis(m, <><rect x="1.5" y="2" width="11" height="10" /><rect x="5" y="5.5" width="4" height="3" {...vul} /><path d="M1.5 7 H5 M9 7 H12.5" /></>),
  /** Stekker: rij contacten in een behuizing. */
  "sch-stekker": (m) => basis(m, <><rect x="4" y="1.5" width="6" height="11" /><circle cx="7" cy="4.5" r="0.9" {...vul} /><circle cx="7" cy="7" r="0.9" {...vul} /><circle cx="7" cy="9.5" r="0.9" {...vul} /></>),
  /** Pootje: blokje op een rand. */
  "sch-pootje": (m) => basis(m, <><path d="M3 2 V12" /><rect x="3" y="5.5" width="3" height="3" {...vul} /><path d="M6 7 H12" /></>),
  /** Net: drie draden die in een stip samenkomen. */
  "sch-net": (m) => basis(m, <><path d="M1.5 7 H12.5 M7 7 V12.5" /><circle cx="7" cy="7" r="1.9" {...vul} /></>),
  /** Aarde: de drie strepen. */
  "sch-aarde": (m) => basis(m, <path d="M7 1.5 V6 M2.5 6 H11.5 M4.5 8.8 H9.5 M6 11.5 H8" />),
  /** Voeding: streep op een steel. */
  "sch-voeding": (m) => basis(m, <path d="M7 12.5 V4 M3 4 H11" />),
  /** Draad: een haakse lijn. */
  "sch-draad": (m) => basis(m, <path d="M2 4 H8 V10 H12" />),
};

let _geregistreerd = false;

/** Registreer de iconen (idempotent). */
export function registreerSchakelingIconen() {
  if (_geregistreerd) return;
  _geregistreerd = true;
  for (const [id, teken] of Object.entries(GLYPHS)) registreerTypeIcoon(id, ({ maat = 14 }) => teken(maat));
}

export const SCHAKELING_ICOON_IDS = Object.keys(GLYPHS);
