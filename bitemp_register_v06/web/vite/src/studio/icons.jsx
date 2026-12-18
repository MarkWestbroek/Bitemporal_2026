/**
 * icons — kleine inline SVG-iconen voor de Studio activity bar.
 * Eén stijl (currentColor, stroke), zodat thema-kleuren automatisch volgen.
 * Uitbreidbaar: voeg een nieuw icoon toe en gebruik het in een activiteit-descriptor.
 */
import React from "react";

const base = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
};

/** Modelleren: projectbrowser-boom met diagramknopen (fase 2-tab-host). */
export const IconModelleren = (p) => (
  <svg {...base} {...p}>
    <path d="M5 3v18" />
    <path d="M5 8h4M5 15h4" />
    <rect x="11" y="5" width="9" height="6" rx="1" />
    <rect x="11" y="13" width="9" height="6" rx="1" />
  </svg>
);

/** State machine: begin-stip → toestand → eind, met transities. */
export const IconStateMachine = (p) => (
  <svg {...base} {...p}>
    <circle cx="4" cy="6" r="1.6" fill="currentColor" stroke="none" />
    <rect x="9" y="3.5" width="11" height="5" rx="2.5" />
    <rect x="4" y="15" width="11" height="5" rx="2.5" />
    <path d="M6 7.5l3 -0.5M13 8.5v6" />
  </svg>
);

/** Use case: actor (strekfiguur) naast een use case-ellips. */
export const IconUseCase = (p) => (
  <svg {...base} {...p}>
    <circle cx="6" cy="5" r="2" />
    <path d="M6 7v5M3 9h6M6 12l-2.5 5M6 12l2.5 5" />
    <ellipse cx="16.5" cy="10" rx="5" ry="3.2" />
  </svg>
);

/** Sequence: twee levenslijnen met een bericht ertussen. */
export const IconSequence = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3" width="6" height="4" rx="1" />
    <rect x="15" y="3" width="6" height="4" rx="1" />
    <path d="M6 7v13M18 7v13" strokeDasharray="2.6 2.2" />
    <path d="M6 12h10.5M14.5 10l2 2-2 2" />
  </svg>
);

/** ArchiMate: drie gelaagde vlakken (business/application/technology). */
export const IconArchiMate = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3" width="18" height="4.6" rx="1" />
    <rect x="3" y="9.7" width="18" height="4.6" rx="1" />
    <rect x="3" y="16.4" width="18" height="4.6" rx="1" />
  </svg>
);

/** Activity: actie → beslissing (ruit) met vertakking. */
export const IconActivity = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3.5" width="10" height="5.5" rx="2.7" />
    <path d="M8 9v3.5" />
    <path d="M8 12.5 L11.5 16 L8 19.5 L4.5 16 Z" />
    <path d="M11.5 16h6M17.5 16v-6" />
  </svg>
);

/** Koppelingen: twee werelden met een trace-link ertussen. */
export const IconKoppeling = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
    <path d="M10 10l4 4" strokeDasharray="2.5 2" />
  </svg>
);

export const IconUML = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3" width="8" height="6" rx="1" />
    <rect x="13" y="15" width="8" height="6" rx="1" />
    <path d="M7 9v3a2 2 0 0 0 2 2h4" />
  </svg>
);

export const IconDMN = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="4" width="18" height="16" rx="1.5" />
    <path d="M3 9h18M9 4v16M15 9v11" />
  </svg>
);

export const IconBPMN = (p) => (
  <svg {...base} {...p}>
    <circle cx="4.5" cy="12" r="2" />
    <rect x="9" y="9" width="6" height="6" rx="1" />
    <circle cx="19.5" cy="12" r="2" />
    <path d="M6.5 12H9M15 12h2.5" />
  </svg>
);

/** Simulatie: een token (bolletje) dat over een flow naar een taak loopt. */
export const IconSimulatie = (p) => (
  <svg {...base} {...p}>
    <path d="M3 12h7" />
    <circle cx="6.5" cy="12" r="2.2" fill="currentColor" />
    <rect x="12" y="7.5" width="9" height="9" rx="1.5" />
    <path d="M15.2 10.2v3.6l3-1.8z" fill="currentColor" />
  </svg>
);

export const IconBericht = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </svg>
);

export const IconAPI = (p) => (
  <svg {...base} {...p}>
    <path d="M8 3 4 7l4 4M16 3l4 4-4 4" />
    <path d="M14 4 10 20" />
  </svg>
);

export const IconToegang = (p) => (
  <svg {...base} {...p}>
    <circle cx="8" cy="8" r="3" />
    <path d="M11 11l6 6M14 14l2-2 2 2-2 2zM17 17l1 3" />
  </svg>
);

/** AI-toegang: een vonk (✨), zoals de knop van de AI-assistent. */
export const IconAI = (p) => (
  <svg {...base} {...p}>
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
    <path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z" />
  </svg>
);

/** Gebruikers: persoon met sleutel (accounts, rollen, wachtwoorden). */
export const IconGebruikers = (p) => (
  <svg {...base} {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 20a6 6 0 0 1 9.5-4.9" />
    <circle cx="17" cy="15" r="2.2" />
    <path d="M18.6 16.6L21.5 19.5M20.2 18.2l-1 1" />
  </svg>
);

export const IconRollen = (p) => (
  <svg {...base} {...p}>
    <circle cx="9" cy="8" r="3" />
    <path d="M3 20a6 6 0 0 1 12 0" />
    <path d="M16 11a3 3 0 1 0-1-5.8M21 20a6 6 0 0 0-5-5.9" />
  </svg>
);

export const IconReferentielijst = (p) => (
  <svg {...base} {...p}>
    <path d="M8 6h12M8 12h12M8 18h12" />
    <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
  </svg>
);

/* Diagrammen (0.5): drie verbonden element-boxen — de generieke diagram-motor. */
export const IconDiagram = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3" width="7" height="5" rx="1" />
    <rect x="14" y="3" width="7" height="5" rx="1" />
    <rect x="14" y="16" width="7" height="5" rx="1" />
    <path d="M10 5.5h4M6.5 8v8a2.5 2.5 0 0 0 2.5 2.5h5" />
  </svg>
);

/* ── 0.5-familie (vormgevingssessie 2026-07-05, agendapunt 7) ─────────────
   Elk 0.5-profiel draagt zijn familie-embleem: het kenmerkende taakbalk-
   icoon uit diagramcore/shapes/iconenVocabulaire.jsx, hertekend op het
   24-raster. Familiekenmerk: precies één gevuld vlak in currentColor —
   klassieke activiteiten blijven puur outline (gevuld = 0.5). */
const vul = { fill: "currentColor", stroke: "none" };

/* Diagrammen (0.5): mini-datamodel, accent = compositie-ruit ◆. */
export const IconDiagram05 = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3" width="9" height="7" rx="1" />
    <line x1="3" y1="6" x2="12" y2="6" />
    <rect x="14" y="15" width="7" height="6" rx="1" />
    <path d="M7.5 10v5.5a2.5 2.5 0 0 0 2.5 2.5h0.8" />
    <path d="M14 18 12.4 16.6 10.8 18 12.4 19.4Z" {...vul} />
  </svg>
);

/* UML (0.5): klasse met gevulde kopbalk + open generalisatie-driehoek ▷. */
export const IconUML05 = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3" width="11" height="9" rx="1" />
    <path d="M3 6.5V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v2.5Z" {...vul} />
    <line x1="5" y1="9.5" x2="11" y2="9.5" />
    <line x1="4.5" y1="19" x2="13.5" y2="19" />
    <path d="M13.5 15.8 19.5 19 13.5 22.2Z" />
  </svg>
);

/* OAS (0.5): schema-accolade, accent = de property-keys. */
export const IconOAS05 = (p) => (
  <svg {...base} {...p}>
    <path d="M9.5 3.5c-2.7 0-1.3 5.4-4.2 8 2.9 2.6 1.5 8 4.2 8" />
    <circle cx="13" cy="9" r="1.4" {...vul} />
    <line x1="16" y1="9" x2="20.5" y2="9" />
    <circle cx="13" cy="15" r="1.4" {...vul} />
    <line x1="16" y1="15" x2="20.5" y2="15" />
  </svg>
);

/* Profiel (0.5): register van gestapelde kaders, accent = de naam-tab. */
export const IconProfiel05 = (p) => (
  <svg {...base} {...p}>
    <path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h10A1.5 1.5 0 0 1 21 4.5v10a1.5 1.5 0 0 1-1.5 1.5H18" />
    <rect x="3" y="7" width="14" height="13" rx="1.5" />
    <path d="M3 11.5V8.5A1.5 1.5 0 0 1 4.5 7H9v4.5Z" {...vul} />
  </svg>
);

/* MIM (0.5): de vormgrammatica in het klein — objecttype (scherpe rechthoek
   met dikke rand = identiteit) + waarde-chip (accent, gevuld). */
export const IconMIM05 = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3" width="12" height="8.5" rx="1" strokeWidth="2.4" />
    <line x1="5.5" y1="6.6" x2="12.5" y2="6.6" />
    <path d="M9 11.5v3.5a2.5 2.5 0 0 0 2.5 2.5h0.5" />
    <rect x="12" y="14.8" width="9" height="6.2" rx="3.1" {...vul} />
  </svg>
);

/* SysML (0.5): een blok met een poort op de rand — het onderscheidende
   ibd-motief; de tweede poort verbindt naar buiten. */
export const IconSysML05 = (p) => (
  <svg {...base} {...p}>
    <rect x="4" y="5" width="14" height="14" rx="1" />
    <rect x="16" y="8" width="4" height="4" {...vul} />
    <rect x="16" y="15" width="4" height="4" />
    <path d="M20 17h1.5" />
    <path d="M7 9h6" />
  </svg>
);

/* CMMN (0.5): de casus-map met een sentry-ruit op de rand — sentries zijn
   wat CMMN onderscheidt van een procesnotatie. */
export const IconCMMN05 = (p) => (
  <svg {...base} {...p}>
    <path d="M3 7V5.5A1.5 1.5 0 0 1 4.5 4h4L10 6h9.5A1.5 1.5 0 0 1 21 7.5v11A1.5 1.5 0 0 1 19.5 20h-15A1.5 1.5 0 0 1 3 18.5Z" />
    <rect x="8" y="10.5" width="9" height="6" rx="2.5" />
    <path d="M8 10.5 6 13.5 8 16.5 10 13.5Z" {...vul} />
  </svg>
);

/* GraphQL (0.5): een zeshoek van typen met de query-driehoek erin — de
   graaf waar een query doorheen loopt. Knopen gevuld, als de OAS-bolletjes. */
export const IconGraphQL05 = (p) => (
  <svg {...base} {...p}>
    <path d="M12 3 19.8 7.5v9L12 21l-7.8-4.5v-9Z" />
    <path d="M12 3 4.2 16.5h15.6Z" />
    <circle cx="12" cy="3" r="1.3" {...vul} />
    <circle cx="4.2" cy="16.5" r="1.3" {...vul} />
    <circle cx="19.8" cy="16.5" r="1.3" {...vul} />
  </svg>
);

/* SHACL (0.5): een shape (box met regel) die met een pijl een knoop van de
   graaf controleert — linked data als gevuld bolletje, zoals bij GraphQL. */
export const IconSHACL05 = (p) => (
  <svg {...base} {...p}>
    <rect x="2.5" y="3" width="11" height="9" rx="1" />
    <path d="M2.5 6.5h11" />
    <path d="M5 9.2h6" />
    <path d="M13.5 9 18 15.5" />
    <circle cx="19" cy="17.5" r="2.5" {...vul} />
    <circle cx="6" cy="18" r="1.6" />
    <path d="M7.6 18h8.9" />
  </svg>
);

/* Cedar: een policykaart met een vinkje (permit) en een schild-rand (toegang). */
export const IconCedar05 = (p) => (
  <svg {...base} {...p}>
    <path d="M12 2.5 19.5 5v6.2c0 4.6-3.2 8.4-7.5 10.3-4.3-1.9-7.5-5.7-7.5-10.3V5Z" />
    <path d="m8.5 12 2.5 2.5 4.5-5" />
  </svg>
);

/* ERD (0.5): twee entiteitsdozen, verbonden door de kraaienpoot zelf —
   het symbool dat deze notatie herkenbaar maakt. */
export const IconERD05 = (p) => (
  <svg {...base} {...p}>
    <rect x="2.5" y="3" width="9" height="7" rx="1" />
    <path d="M2.5 6h9" />
    <rect x="12.5" y="14" width="9" height="7" rx="1" />
    <path d="M12.5 17h9" />
    <path d="M7 10v3.5a1.5 1.5 0 0 0 1.5 1.5h1" />
    <path d="M9.5 15 12.5 12.8M9.5 15h3M9.5 15 12.5 17.2" />
  </svg>
);

/* Profiel-ontwerp (0.5): elementtype-stencil (gevuld sjabloonblok) + afgeleide. */
export const IconProfielOntwerp05 = (p) => (
  <svg {...base} {...p}>
    <rect x="3.5" y="3" width="13" height="10.5" rx="1" />
    <rect x="6" y="5.5" width="5" height="3.5" rx="0.7" {...vul} />
    <line x1="6" y1="11" x2="14" y2="11" />
    <line x1="10" y1="13.5" x2="10" y2="16.5" />
    <rect x="6.5" y="16.5" width="7" height="4.5" rx="0.8" />
  </svg>
);

/**
 * Transformaties: een ronde helft gaat erin, een hoekige komt eruit; de pijl springt door de naad
 * (van taal A naar taal B, van model naar code, van tool X naar Omnium). Ontwerp DESIGN (18-11),
 * variant H; bewust geen twee dozen (Koppelingen, modeliconen).
 */
export const IconTransformatie = (p) => (
  <svg {...base} {...p}>
    <path d="M10 5H9a7 7 0 0 0 0 14h1" />
    <path d="M14 5h4.5A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5H14" fill="currentColor" fillOpacity="0.2" />
    <path d="M6.5 12h10M14 9.5 16.5 12 14 14.5" />
  </svg>
);

/**
 * Weergave: een vorm en een icoon naast elkaar op een palet (plan 2026-11-21 Sidecar-project §3).
 */
export const IconWeergave = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="4" width="8" height="7" rx="1.5" />
    <circle cx="17" cy="7.5" r="3.5" />
    <path d="M4 20l3.5-6 3.5 6z" />
    <path d="M14 14h6v6h-6z" fill="currentColor" fillOpacity="0.2" />
  </svg>
);

/**
 * OmniumMark — het productmerk-logo (de "O" als orbit met facet-knooppunten rond
 * een centrale hub). Eigen kleurstijl (gradient-spectrum), los van de currentColor-
 * iconenset, zodat het merk altijd herkenbaar blijft. Gebruikt in de menubalk.
 */
export const OmniumMark = ({ size = 22, ...p }) => (
  <svg viewBox="0 0 48 48" width={size} height={size} role="img" aria-label="Omnium Studio" {...p}>
    <defs>
      <linearGradient id="om-ring-studio" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#60a5fa" />
        <stop offset="0.5" stopColor="#6366f1" />
        <stop offset="1" stopColor="#22d3ee" />
      </linearGradient>
      <linearGradient id="om-hub-studio" x1="18" y1="18" x2="30" y2="30" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#a5b4fc" />
        <stop offset="1" stopColor="#38bdf8" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="18" fill="none" stroke="url(#om-ring-studio)" strokeWidth="3" />
    <circle cx="24" cy="6" r="3.4" fill="#3b82f6" />
    <circle cx="39.59" cy="15" r="3.4" fill="#6366f1" />
    <circle cx="39.59" cy="33" r="3.4" fill="#8b5cf6" />
    <circle cx="24" cy="42" r="3.4" fill="#22d3ee" />
    <circle cx="8.41" cy="33" r="3.4" fill="#0ea5e9" />
    <circle cx="8.41" cy="15" r="3.4" fill="#38bdf8" />
    <rect x="19.5" y="19.5" width="9" height="9" rx="2.2" transform="rotate(45 24 24)" fill="url(#om-hub-studio)" />
  </svg>
);

// Tandwiel als één gesloten contour met brede tanden (vorm zoals Lucide
// "settings", ISC). Losse streepjes rond een ring — ook korte dikke — lazen
// op 20px nog steeds als een zon, naast de ☀-themaknop (gemeld 2026-10-09).
export const IconInstellingen = (p) => (
  <svg {...base} {...p}>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

/** Formulieren: een formulier met velden en een invulregel. */
export const IconFormulier = (p) => (
  <svg {...base} {...p}>
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M8 8h8M8 12h8M8 16h4" />
  </svg>
);

export const IconChevronLeft = (p) => (
  <svg {...base} width={16} height={16} {...p}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);

export const IconChevronRight = (p) => (
  <svg {...base} width={16} height={16} {...p}>
    <path d="m9 18 6-6-6-6" />
  </svg>
);

// ── EA-aanvulling-profielen (2026-10-09): component/deployment, object,
// requirements, business (EP), XSD, WSDL, composite structure, communication ──

/** Component & deployment: component-doos met stekkertjes op een kubus. */
export const IconComponent05 = (p) => (
  <svg {...base} {...p}>
    <path d="M4 9h11v11H4z" />
    <path d="M4 9l3-3h11v11l-3 3M15 9l3-3" />
    <path d="M2 12h4M2 16h4" strokeWidth="2.2" />
  </svg>
);

/** Object: doos met onderstreepte instantienaam en slots. */
export const IconObject05 = (p) => (
  <svg {...base} {...p}>
    <rect x="4" y="4" width="16" height="16" rx="1" />
    <path d="M7 8.5h10" strokeWidth="2.2" />
    <path d="M7 13h7M7 16.5h5" />
  </svg>
);

/** Simulatiemodel: een doos (de simulatie) met een afspeeldriehoek en twee scenario's eronder. */
export const IconSimulatiemodel05 = (p) => (
  <svg {...base} {...p}>
    <rect x="7" y="3" width="10" height="7" rx="1" />
    <path d="M11 5l3 1.5-3 1.5z" />
    <path d="M12 10v3M6 13h12M6 13v2M18 13v2" />
    <rect x="3" y="15" width="6" height="5" rx="1" />
    <rect x="15" y="15" width="6" height="5" rx="1" />
  </svg>
);

/** Requirements: doos met gevulde kop en vinkregels. */
export const IconRequirements05 = (p) => (
  <svg {...base} {...p}>
    <rect x="4" y="4" width="16" height="16" rx="1" />
    <path d="M4 8h16" />
    <path d="M7 12.5l1.5 1.5 3-3M7 17l1.5 1.5 3-3M13.5 13h3.5M13.5 17.5h3.5" />
  </svg>
);

/** Besluiten (ADR): een splitsing waarvan één tak gekozen is. */
export const IconAdr05 = (p) => (
  <svg {...base} {...p}>
    <path d="M3 12h7M10 12l8-6M10 12l8 6" />
    <circle cx="18.5" cy="6" r="2.2" fill="currentColor" stroke="none" />
    <circle cx="18.5" cy="18" r="1.8" />
  </svg>
);

/** TOGAF: vier gestapelde domeinlagen onder een algemene balk. */
export const IconTogaf05 = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3" width="18" height="4" rx="1" />
    <rect x="3" y="9" width="18" height="4" rx="1" />
    <rect x="3" y="15" width="5" height="6" rx="1" />
    <rect x="9.5" y="15" width="5" height="6" rx="1" />
    <rect x="16" y="15" width="5" height="6" rx="1" />
  </svg>
);

/** Schakeling: weerstand tussen twee draden, met een stip en een aftakking naar aarde. */
export const IconSchakeling05 = (p) => (
  <svg {...base} {...p}>
    <path d="M2 8h4M14 8h8M18 8v6M14.5 14h7M16 17h4M17.2 20h1.6" />
    <rect x="6" y="5.5" width="8" height="5" rx="0.5" />
    <circle cx="18" cy="8" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

/** Paneel: een plaat met twee knoppen en een schakelaar. */
export const IconPaneel05 = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="8.5" cy="10" r="2.8" />
    <path d="M8.5 10V7.6" />
    <rect x="14.5" y="7.5" width="3" height="5" rx="1" fill="currentColor" stroke="none" />
    <path d="M6.5 16.5h11" />
  </svg>
);

/** Business (Eriksson-Penker): de proces-pijl. */
export const IconBusiness05 = (p) => (
  <svg {...base} {...p}>
    <path d="M3 6h12l6 6-6 6H3l4-6z" />
    <circle cx="10" cy="12" r="1.6" fill="currentColor" stroke="none" />
  </svg>
);

/** XSD: document met <>. */
export const IconXsd05 = (p) => (
  <svg {...base} {...p}>
    <path d="M6 3h8l5 5v13H6z" />
    <path d="M14 3v5h5" />
    <path d="M10 12l-2.5 2.5L10 17M14 12l2.5 2.5L14 17" />
  </svg>
);

/** WSDL: wolk met stekker. */
export const IconWsdl05 = (p) => (
  <svg {...base} {...p}>
    <path d="M7 18a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6.6A3.7 3.7 0 0 1 17 18z" />
    <path d="M9.5 13h5v3h-5z" />
  </svg>
);

/** Composite structure: doos met part en poort op de rand. */
export const IconCompositeStructure05 = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="4" width="18" height="16" rx="1" />
    <rect x="8" y="9" width="8" height="6" />
    <rect x="1.5" y="10.5" width="3" height="3" fill="currentColor" stroke="none" />
    <path d="M4.5 12H8" />
  </svg>
);

/** Communication: drie objecten in een graaf met een genummerd bericht. */
export const IconCommunication05 = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="4" width="7" height="5" rx="1" />
    <rect x="14" y="4" width="7" height="5" rx="1" />
    <rect x="8.5" y="15" width="7" height="5" rx="1" />
    <path d="M10 6.5h4M12 9l-1 6" />
    <path d="M12 2.5l0.5 0 0 1" strokeWidth="1" />
  </svg>
);
