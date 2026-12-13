/**
 * Vastleggen in de bibliotheek (profiel Schakeling 1.12.0, 11-12): een getekend onderdeel wordt
 * een onderdeeldefinitie, en het onderdeel verwijst er daarna naar. Zo vul je de bibliotheek aan
 * uit je eigen schema's (besluit Mark 09-12), ook met onderdelen die je hier tekent en niet in
 * KiCad.
 *
 * Twee gevallen:
 *  - **Uit KiCad** (het onderdeel heeft een lib_id en een bronbestand): de definitie komt uit het
 *    symbool in dat bestand, met de echte tekening, de soorten van de pootjes en de ruwe tekst
 *    voor de export (`leesKicadSym`). Bestaat de definitie met dat lib_id al, dan verwijst het
 *    onderdeel ernaar en komt er niets bij.
 *  - **Hier getekend**: de pootjes (naam, nummer, soort, functie) komen van de pootjes van het
 *    onderdeel, de tekening is het standaardsymbool van zijn soort met de namen van de pootjes
 *    (zonder standaardsymbool: een doos uit de lijst, `symboolVanDefinitie`).
 *
 * Een handeling raakt alleen de store (geen dialoog): de assistent en de MCP draaien haar ook.
 * Pure functies; de handeling in descriptor.js past de uitkomst toe.
 */
import { DEFINITIE_TYPE, POOTJES_COMPARTIMENT, PROFIEL_ID, definitieVan, definitieRef, uitKicad, versieVan, stempel } from "./definitie.js";
import { leesKicadSym, definitieIdVan } from "./leesKicadSym.js";
import { standaardSymbool, variantSymbool } from "../plaats.js";

/** Een id dat nog niet bestaat: `def_ne555`, `def_ne555_2`, … */
function vrijId(basis, elements) {
  const stam = `def_${String(basis || "onderdeel").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "onderdeel"}`;
  let id = stam;
  for (let i = 2; elements[id]; i++) id = `${stam}_${i}`;
  return id;
}

/** Pootjesnummers natuurlijk gesorteerd (2 vóór 10, A1 vóór A2). */
const opNummer = (a, b) => String(a.data?.nummer ?? "").localeCompare(String(b.data?.nummer ?? ""), "nl", { numeric: true });

/** De pootjes van een geplaatst onderdeel, op nummer. */
export function pootjesVanOnderdeel(onderdeel, elements) {
  return Object.values(elements || {})
    .filter((e) => e?.elementType === "pootje" && e.data?.randVan === onderdeel.id)
    .sort(opNummer);
}

/**
 * Het bronbestand (de tekst van het .kicad_sch) van een onderdeel dat uit KiCad is ingelezen, of
 * null. De ids volgen de import (kicad/naarCoreModel.js, M2-ELECTRONICA): een onderdeel heet
 * `<blad>:b<n>:<uuid>`, zijn bestand `<blad>:bron:<n>` (zoals kicad/draaiKicad.js).
 */
export function bronInhoudVan(onderdeel, elements) {
  const m = /^(.*):b(\d+):([^:]+)$/.exec(String(onderdeel?.id || ""));
  if (!m) return null;
  const bron = elements?.[`${m[1]}:bron:${m[2]}`];
  return bron?.elementType === "bronbestand" && typeof bron.data?.inhoud === "string" ? bron.data.inhoud : null;
}

/** De definitie van een hier getekend onderdeel, uit zijn pootjes en het symbool van zijn soort. */
function definitieUitTekening(onderdeel, pootjes, elements, maakUuid) {
  const d = onderdeel.data || {};
  const naam = String(d.waarde || "").trim() || onderdeel.elementType;
  const velden = pootjes.map((p) => ({
    naam: p.naam || String(p.data?.nummer ?? ""),
    data: { uuid: maakUuid(), nummer: String(p.data?.nummer ?? ""), soort: p.data?.soort || "passief", ...(p.data?.functie ? { functie: p.data.functie } : {}) },
  }));
  // De tekening: het standaardsymbool van de soort, als het precies deze nummers heeft; de namen
  // van de pennen worden die van de pootjes. Anders geen eigen tekening: dan tekent
  // symboolVanDefinitie een doos uit de lijst.
  const std = variantSymbool(onderdeel) || standaardSymbool(onderdeel.elementType);
  const namen = new Map(velden.map((v) => [v.data.nummer, v.naam]));
  const zelfdeNummers = std?.pennen?.length === velden.length && std.pennen.every((p) => namen.has(String(p[1])));
  const symbool = zelfdeNummers ? { ...std, pennen: std.pennen.map(([n, nr, ...rest]) => [namen.get(String(nr)) ?? n, nr, ...rest]) } : null;
  const data = { onderdeeltype: onderdeel.elementType, versie: "1" };
  if (symbool) data.symbool = symbool;
  for (const k of ["datasheet", "footprint", "omschrijving"]) if (d[k]) data[k] = d[k];
  return {
    id: vrijId(naam, elements),
    naam,
    elementType: DEFINITIE_TYPE,
    compartimenten: [{ compartmentType: POOTJES_COMPARTIMENT, velden }],
    data,
  };
}

/**
 * Leg een onderdeel vast in de bibliotheek.
 * @param {any} onderdeel
 * @param {{elements: Record<string, any>}} stand
 * @param {{maakUuid?: () => string}} [opties]
 * @returns {null|{zet: Record<string, any>, definitieId: string, nieuw: boolean, reden?: string}}
 *   null = niets te doen (geen onderdeel met pootjes, of het verwijst al naar een definitie die
 *   bestaat)
 */
export function vastleggen(onderdeel, { elements }, { maakUuid = () => globalThis.crypto.randomUUID() } = {}) {
  if (!onderdeel || onderdeel.elementType === DEFINITIE_TYPE) return null;
  // Staat al in de bibliotheek, of verwijst naar een definitie in een gebruikt project (ook als
  // dat niet geladen is: dan niet stilletjes een eigen kopie maken).
  if (definitieRef(onderdeel.data?.definitie)?.projectId || definitieVan(onderdeel, elements)) return null;
  const pootjes = pootjesVanOnderdeel(onderdeel, elements);
  if (!pootjes.length) return null;

  let def = null;
  let nieuw = true;
  const libId = onderdeel.data?.bibliotheek;
  if (uitKicad(libId)) {
    const id = definitieIdVan(libId);
    if (elements[id]?.elementType === DEFINITIE_TYPE) {
      def = elements[id];
      nieuw = false;
    } else {
      const inhoud = bronInhoudVan(onderdeel, elements);
      const gelezen = inhoud ? leesKicadSym(inhoud).definities.find((x) => x.data?.bibliotheek === libId) : null;
      if (gelezen) def = gelezen;
    }
  }
  if (!def) def = definitieUitTekening(onderdeel, pootjes, elements, maakUuid);

  // Het onderdeel verwijst naar de definitie; zijn pootjes naar hun veld (op nummer). Omdat de
  // definitie uit dit onderdeel komt is het meteen bij: versie en stempel van nu.
  const veldOpNummer = new Map(((def.compartimenten || []).find((c) => c.compartmentType === POOTJES_COMPARTIMENT)?.velden || []).map((v) => [String(v.data?.nummer ?? ""), v]));
  const zet = {};
  if (nieuw) zet[def.id] = def;
  zet[onderdeel.id] = { ...onderdeel, data: { ...onderdeel.data, definitie: { profielId: PROFIEL_ID, elementId: def.id }, definitieVersie: versieVan(def), definitieStempel: stempel(def) } };
  for (const p of pootjes) {
    const v = veldOpNummer.get(String(p.data?.nummer ?? ""));
    if (v?.data?.uuid && p.data?.definitieVeld !== v.data.uuid) zet[p.id] = { ...p, data: { ...p.data, definitieVeld: v.data.uuid } };
  }
  return { zet, definitieId: def.id, nieuw };
}
