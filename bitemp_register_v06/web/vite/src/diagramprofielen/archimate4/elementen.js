// @ts-check
/**
 * archimate4/elementen — de elemententabel van ArchiMate 4 als pure data (plan "2026-12-03
 * ArchiMate 4 als M2").
 *
 * ArchiMate 4 (The Open Group Standard, 2026; bijlage E.4) heeft 42 concepten in zeven domeinen.
 * Ten opzichte van 3.2: gedrag (service, proces, functie, event), collaboratie en rol bestaan nog
 * één keer, in het nieuwe Common Domain; de drie interacties, constraint, contract, gap,
 * representatie en het implementatie-event zijn geen concept meer. Wat verdween of samenviel,
 * gebruik je volgens de specificatie (§14.2) als **specialisatie** van het generieke concept, met
 * het stereotype op het element («Business service»).
 *
 * Keuze hier: elk elementtype-id van ons 3.2-profiel bestaat ook in dit profiel, als concept
 * (36 ongewijzigd) of als specialisatie (24). Een 3.2-model past daardoor zonder omnummeren, en
 * "dienst = Business service" (besluit Mark 23-11) blijft een eigen type. Nieuw zijn de zes
 * generieke concepten: rol, collaboratie, service, proces, functie, event.
 *
 * De rijen komen uit de 3.2-tabel (`../archimate/elementen.js`): zelfde labels, iconen en
 * omschrijvingen. Geen teksten of figuren uit de specificatie.
 */
import { ELEMENTEN as ELEMENTEN_32, STRATEGY, BUSINESS, APPLICATION, TECHNOLOGY, MOTIVATION, IMPLEMENTATIE, facettenVan } from "../archimate/elementen.js";

/** Kleur van het Common Domain (de specificatie gebruikt warm grijs in haar voorbeelden). */
export const COMMON = "#e7e2da";

/** Domeinen (facet `domein`), in de leesvolgorde van de gelaagde weergave. */
export const DOMEINEN = ["motivatie", "strategie", "common", "business", "applicatie", "technologie", "implementatie"];

export const FACETTEN = {
  domein: DOMEINEN,
  aspect: ["passief", "gedrag", "actief", "samengesteld"],
};

const DOMEIN_VAN_KLEUR = {
  [STRATEGY]: "strategie",
  [BUSINESS]: "business",
  [APPLICATION]: "applicatie",
  [TECHNOLOGY]: "technologie",
  [MOTIVATION]: "motivatie",
  [IMPLEMENTATIE]: "implementatie",
  [COMMON]: "common",
};

/** Domein → taakbalkgroep (scheidingstekens in de Maken-balk). */
export const DOMEIN_GROEP = Object.fromEntries(DOMEINEN.map((d) => [d, d]));

/**
 * De zes generieke concepten van het Common Domain die 3.2 niet als eigen type had.
 * Tuple als in de 3.2-tabel: [id, label, kleur, icoon, rond, omschrijving].
 * @type {[string, string, string, string, boolean, string][]}
 */
const GENERIEK = [
  ["rol", "Rol", COMMON, "am-rol", false, "Verantwoordelijkheid voor bepaald gedrag; toe te wijzen aan elk intern actief structuurelement."],
  ["collaboratie", "Collaboratie", COMMON, "am-collaboratie", false, "Twee of meer actieve structuurelementen die samen gedrag uitvoeren."],
  ["service", "Service", COMMON, "am-service", true, "Expliciet aangeboden gedrag, zichtbaar voor de omgeving."],
  ["proces", "Proces", COMMON, "am-proces", true, "Reeks gedragingen die een resultaat oplevert."],
  ["functie", "Functie", COMMON, "am-functie", true, "Gedrag gebundeld naar benodigde middelen of kunde."],
  ["event", "Event", COMMON, "am-event", true, "Gebeurtenis die gedrag start of beïnvloedt."],
];

/** In ArchiMate 4 horen pad, locatie en grouping bij het Common Domain. */
const NAAR_COMMON = new Set(["pad", "locatie", "grouping"]);

/**
 * 3.2-type → het concept waarvan het in ArchiMate 4 een specialisatie is (bijlage E.4 en §14.2).
 * Waar de specificatie een keuze laat, staat de keuze erbij.
 * @type {Record<string, string>}
 */
export const SPECIALISATIE_VAN = {
  "business-rol": "rol",
  "business-collaboratie": "collaboratie",
  "app-collaboratie": "collaboratie",
  "tech-collaboratie": "collaboratie",
  "business-service": "service",
  "app-service": "service",
  "tech-service": "service",
  "business-proces": "proces",
  "app-proces": "proces",
  "tech-proces": "proces",
  "business-functie": "functie",
  "app-functie": "functie",
  "tech-functie": "functie",
  "business-event": "event",
  "app-event": "event",
  "tech-event": "event",
  "implementatie-event": "event",
  // Interactie: "functie of proces" → proces (gedrag van meer uitvoerders, met multipliciteit op de toewijzing).
  "business-interactie": "proces",
  "app-interactie": "proces",
  "tech-interactie": "proces",
  constraint: "requirement",
  contract: "business-object",
  // Gap: "assessment of deliverable" → assessment (het verschil tussen twee plateaus is een bevinding).
  gap: "assessment",
  // Representatie: "data-object, artifact of materiaal" → data-object (bij ons vrijwel altijd digitaal).
  representatie: "data-object",
};

const rij = (r, kleur = r[2]) => /** @type {[string, string, string, string, boolean, string, string?]} */ ([r[0], r[1], kleur, r[3], r[4], r[5], r[6]]);

/** De 42 concepten: 36 uit de 3.2-tabel plus de zes generieke. */
export const CONCEPTEN = [
  ...GENERIEK.map((r) => rij(r)),
  ...ELEMENTEN_32.filter(([id]) => !SPECIALISATIE_VAN[id]).map((r) => rij(r, NAAR_COMMON.has(r[0]) ? COMMON : r[2])),
];

/** De 24 specialisaties: de 3.2-typen die geen eigen concept meer zijn, in hun oude laagkleur. */
export const SPECIALISATIES = ELEMENTEN_32.filter(([id]) => SPECIALISATIE_VAN[id]).map((r) => rij(r));

const ASPECT_GENERIEK = { rol: "actief", collaboratie: "actief", service: "gedrag", proces: "gedrag", functie: "gedrag", event: "gedrag" };

/**
 * Facetten van één element: domein (uit de kleur) en aspect (als in 3.2).
 * @param {string} id @param {string} kleur @param {boolean} rond
 * @returns {Record<string, string>}
 */
export function facettenVan4(id, kleur, rond) {
  const domein = DOMEIN_VAN_KLEUR[kleur];
  const aspect = ASPECT_GENERIEK[id] || facettenVan(id, kleur, rond)?.aspect;
  return { ...(domein ? { domein } : {}), ...(aspect ? { aspect } : {}) };
}
