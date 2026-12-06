// @ts-check
/**
 * archimate4 — ArchiMate 4 als M2-profiel, naast het 3.2-profiel (besluit Mark 03-12; plan
 * "2026-12-03 ArchiMate 4 als M2").
 *
 *  - 42 concepten in zeven domeinen (facet `domein`; "laag" heet in ArchiMate 4 domein), met het
 *    nieuwe Common Domain voor rol, collaboratie, pad, service, proces, functie, event, grouping
 *    en locatie;
 *  - de 24 typen die in 3.2 een eigen concept waren, als **specialisatie** (`erft`) van hun
 *    generieke concept, met het stereotype op het element en hun oude domeinkleur. De ids zijn
 *    die van het 3.2-profiel: een 3.2-model past zonder omnummeren;
 *  - de elf relaties, gedeeld met 3.2 (`../archimate/typen.js`), met **multipliciteit** op beide
 *    uiteinden (§5.6: `1`, `*`, `n..m`), getoond bij het uiteinde;
 *  - de **relatietabel** van de specificatie (bijlage B.5, `relatietabel.js`) via de hook
 *    `magVerbinden`: een relatie mag alleen waar de tabel haar toestaat, direct of afgeleid.
 *    Een specialisatie volgt haar concept; de junction mag aan elke relatie.
 *
 * Pure `.js` (node-testbaar); registratie, iconen en vormen in `index.js`.
 */
import { BASIS_ID, basisType, elementTypeVan, junctionEnKader, relatieTypen } from "../archimate/typen.js";
import { VORM_SHAPES } from "../archimate/vormSet.js";
import { BLOK_KLEUR } from "../archimate/blokSet.js";
import { CONCEPTEN, SPECIALISATIES, SPECIALISATIE_VAN, FACETTEN, DOMEIN_GROEP, facettenVan4 } from "./elementen.js";
import { cel, magRelatie } from "./relatietabel.js";

export const ARCHIMATE4_ID = "archimate4";

/** De vorm van een specialisatie: de ArchiMate-doos met het stereotype boven de naam. */
export const SPECIALISATIE_SHAPE = "archimate4-specialisatie";

/** Eigen kenmerken bovenop het gedeelde elementtype: domein in plaats van laag. */
const eigen = ([id, , kleur, , rond]) => {
  const facetten = facettenVan4(id, kleur, rond);
  return { taakbalkGroep: DOMEIN_GROEP[facetten.domein] || "overig", facetten };
};

/** Knoptekst: het hele label, met het domein afgekort ("Bus. service", "App. functie"). */
const kortLabel = (label) =>
  label
    .replace(/^Business /, "Bus. ")
    .replace(/^Applicatie-?/, "App. ")
    .replace(/^Technology-?\s?/, "Tech. ")
    .replace(/ \(.*\)$/, "");

const concept = (rij) => ({ ...elementTypeVan(rij), ...eigen(rij), kort: kortLabel(rij[1]) });

const specialisatie = (rij) => {
  const basis = elementTypeVan(rij);
  return {
    ...basis,
    ...eigen(rij),
    // Eigen groep achteraan in de Maken-balk: eerst de 42 concepten, dan de specialisaties.
    taakbalkGroep: "specialisatie",
    kort: kortLabel(rij[1]),
    erft: SPECIALISATIE_VAN[rij[0]],
    shape: SPECIALISATIE_SHAPE,
    stereotype: `«${rij[1]}»`,
    omschrijving: `${basis.omschrijving} In ArchiMate 4 een specialisatie.`,
  };
};

const MULTIPLICITEIT = [
  { key: "multipliciteitBron", label: "multipliciteit bron", datatype: "string", placeholder: "bv. 1, * of 0..1" },
  { key: "multipliciteitDoel", label: "multipliciteit doel", datatype: "string", placeholder: "bv. 1, * of 1..*" },
];

/** Multipliciteit zoals §5.6 haar toestaat: n (positief), * of n..m met m > n (of m = *). */
export function geldigeMultipliciteit(tekst) {
  const t = String(tekst ?? "").trim();
  if (!t || t === "*") return true;
  if (/^[1-9]\d*$/.test(t)) return true;
  const m = /^(\d+)\.\.(\d+|\*)$/.exec(t);
  return !!m && (m[2] === "*" || Number(m[2]) > Number(m[1]));
}

/** Het concept van een elementtype: een specialisatie telt als haar concept. */
const conceptVan = (elementType) => SPECIALISATIE_VAN[elementType] || elementType;

/**
 * Mag dit relatietype tussen deze twee elementtypen, volgens de relatietabel? Een specialisatie
 * volgt haar concept; de junction (tussenstation voor relaties van hetzelfde type) mag altijd.
 * Een type buiten de tabel (kader) laat de beslissing aan de verbindingsregels.
 * @param {string} relatie @param {string} bronType @param {string} doelType
 */
export function magVolgensTabel(relatie, bronType, doelType) {
  if (bronType === "junction" || doelType === "junction") return true;
  const bron = conceptVan(bronType);
  const doel = conceptVan(doelType);
  if (!cel(bron, doel)) return true;
  return magRelatie(relatie, bron, doel);
}

/**
 * Een relatie met de relatietabel als M3-hook `magVerbinden`, bovenop de ene verbindingsregel
 * "tussen alle elementen". Bewust geen verbindingsregel per paar: het Profiel-ontwerp en het
 * sidecar-project tekenen elk paar als lijn, en dat zijn er hier duizenden.
 */
const metTabel = (t) => ({
  ...t,
  hooks: { ...(t.hooks || {}), magVerbinden: (bron, doel) => magVolgensTabel(t.id, bron?.elementType, doel?.elementType) },
});

/** Een relatie met multipliciteit: twee eigenschappen en hun label bij het uiteinde. */
const metMultipliciteit = (t) => ({
  ...t,
  properties: [...(t.properties || []), ...MULTIPLICITEIT],
  hooks: {
    ...(t.hooks || {}),
    edgeLabels: (conn, ...rest) => {
      const basis = t.hooks?.edgeLabels?.(conn, ...rest) || {};
      const extra = [];
      for (const [key, zijde] of [["multipliciteitBron", "bron"], ["multipliciteitDoel", "doel"]]) {
        const tekst = String(conn?.data?.[key] ?? "").trim();
        if (tekst) extra.push({ zijde, delen: [{ tekst, soort: "kardinaliteit" }] });
      }
      return extra.length ? { ...basis, kaal: [...(basis.kaal || []), ...extra] } : basis;
    },
    valideer: (conn) => {
      const fout = MULTIPLICITEIT.filter((p) => !geldigeMultipliciteit(conn?.data?.[p.key])).map((p) => p.label);
      return fout.length ? [{ niveau: "waarschuwing", tekst: `Ongeldige ${fout.join(" en ")}: gebruik een getal, * of n..m.` }] : [];
    },
  },
});

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
export const elementTypes = [
  basisType(),
  ...CONCEPTEN.map(concept),
  ...SPECIALISATIES.map(specialisatie),
  ...junctionEnKader(),
  ...relatieTypen().map(metTabel).map(metMultipliciteit),
];

const GENERIEKE_VORM = { rol: "am-vorm-rol", service: "am-vorm-service", proces: "am-vorm-proces", functie: "am-vorm-functie", event: "am-vorm-event" };

/** De twee gedaanten van 3.2, aangevuld met de generieke concepten. */
const VORMEN_SET = { id: "vormen", label: "Iconen als vorm", shapes: { ...VORM_SHAPES, ...GENERIEKE_VORM } };
const BLOK_SET = {
  id: "blokken",
  label: "Blokken (informeel)",
  shapes: {
    ...Object.fromEntries([...CONCEPTEN, ...SPECIALISATIES].map(([id]) => [id, id === "grouping" ? { shape: "am-blok-laag", achtergrond: true } : { shape: "am-blok", kleur: BLOK_KLEUR }])),
    bediening: { markerStart: "pijl-open", markerEnd: null },
  },
};

/** @type {import("../../diagramcore/types/schema.js").DiagramType} */
export const archimate4DiagramType = {
  id: ARCHIMATE4_ID,
  label: "ArchiMate 4",
  // 1.1.0 (06-12): een deel in de buik van het geheel als weergave van compositie of aggregatie,
  // gedeeld met 3.2 (typen.js, vormen.js); het model verandert niet.
  versie: "1.1.0",
  style: "uml-klassiek",
  randAanhechting: "zwevend",
  meerdereVoorkomens: true,
  // "tekst": het stereotype van een specialisatie staat op het element (§14.2 van de specificatie).
  // Een concept heeft geen stereotype; zijn type toont het hoek-icoon.
  typeWeergave: "tekst",
  shapeSets: [VORMEN_SET, BLOK_SET],
  fieldTypes: [],
  elementTypes,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
  facetten: FACETTEN,
  layoutStijlen: [{ id: "domeinen", label: "Domeinen", renderer: "leesvolgorde", richting: "TB", rijen: "domein", maxPerRij: 6 }],
};

export { BASIS_ID };
