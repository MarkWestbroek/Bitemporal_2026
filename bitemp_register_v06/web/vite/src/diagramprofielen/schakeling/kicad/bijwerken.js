// @ts-check
/**
 * bijwerken — een KiCad-schema opnieuw importeren werkt het model bij in plaats van het te
 * verdubbelen (KiCad als tekentafel: je tekent en wijzigt daar, het model in Omnium volgt).
 *
 * De identiteit is het id dat de lezer geeft: het komt uit de bestandsnaam en het uuid van
 * KiCad (onderdeel), het nummer van het pootje, en de naam van het net (een net zonder naam:
 * zijn eerste pootje). Het vergelijken en toepassen is de algemene samenvoeging van de
 * EA-lezer (`ea/vergelijkImport.js`), met eigen sleutels.
 *
 * Wat de bron levert, wint: naam, waarde, symbool, plek en bedrading komen uit KiCad, ook als ze
 * in Omnium verplaatst zijn. Wat de bron niet kent, blijft: een beschrijving, een kleur, een
 * doorklik, de map in de projectboom en kruisverbanden (die hangen aan het id).
 */
import { vergelijkMetStore, pasPlanToe, standaardKeuzes, overgeslagenTekst } from "../../ea/vergelijkImport.js";

/**
 * De gegevens die de lezer zet; al het andere op een element is van Omnium en blijft staan. De
 * `functie` staat er niet bij: heeft het symbool in KiCad geen veld `Functie`, dan blijft wat hier
 * is ingevuld. Heeft het dat veld wel, dan wint KiCad, ook als het leeg is.
 */
const VAN_KICAD = new Set(["waarde", "referentie", "eenheid", "bibliotheek", "footprint", "datasheet", "nietPlaatsen", "symbool", "randVan", "nummer", "soort", "uitwisselbaar", "nietAangesloten", "gedragDiagramId", "tekst", "sim"]);

/**
 * Staat dit schema al in het model? Dan het plan van de verschillen, anders `null` (een eerste
 * import).
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>, meta?: any}} model - uit `kicadNaarCoreModel`
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} state - de stand van de store
 */
export function vergelijkKicad(model, state) {
  const pre = `${model.meta?.prefix || ""}:`;
  if (pre === ":") return null;
  const vanDitSchema = (x) => String(x?.id || "").startsWith(pre);
  if (![...Object.values(state?.elements || {}), ...Object.values(state?.diagrams || {})].some(vanDitSchema)) return null;
  return vergelijkMetStore(model, state, {
    sleutelVan: (el) => (vanDitSchema(el) ? el.id : null),
    diagramSleutelVan: (d) => (vanDitSchema(d) ? d.id : null),
    opIdTerugval: () => true,
    opUiteinden: [],
    verdwenenKandidaat: vanDitSchema,
    verdwenenDiagram: vanDitSchema,
  });
}

/** Het plan in één zin, voor de vraag aan de gebruiker. */
export function planSamenvatting(plan) {
  const tel = (soort) => {
    const e = plan.elementen[soort].filter((r) => r.elementType !== "draad" && r.elementType !== "pootje");
    return e.length;
  };
  const delen = [];
  const voeg = (n, enkel, meer) => n && delen.push(`${n} ${n === 1 ? enkel : meer}`);
  voeg(tel("nieuw"), "nieuw onderdeel of net", "nieuwe onderdelen en netten");
  voeg(tel("gewijzigd"), "gewijzigd", "gewijzigd");
  voeg(tel("verdwenen"), "verdwenen", "verdwenen");
  const draden = plan.elementen.nieuw.filter((r) => r.elementType === "draad").length + plan.elementen.verdwenen.filter((r) => r.elementType === "draad").length + plan.elementen.gewijzigd.filter((r) => r.elementType === "draad").length;
  voeg(draden, "draad anders", "draden anders");
  voeg(plan.diagrammen.nieuw.length, "nieuw blad", "nieuwe bladen");
  voeg(plan.diagrammen.gewijzigd.length, "blad anders getekend", "bladen anders getekend");
  return delen.length ? delen.join(", ") : "geen verschillen";
}

/**
 * Pas het plan toe.
 * @param {any} st - store-state met acties (zoals `pasPlanToe`)
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>, diagramTypeId?: string}} model
 * @param {ReturnType<typeof vergelijkMetStore>} plan
 * @param {{verdwenenWeg?: boolean}} [opties] - wat niet meer in het schema staat ook weghalen (standaard ja)
 */
export function werkKicadBij(st, model, plan, { verdwenenWeg = true } = {}) {
  const { aan } = standaardKeuzes(plan);
  if (verdwenenWeg) {
    // Eerst de draden, dan de rest: een draad naar een verdwenen pootje mag niet blijven hangen.
    for (const r of [...plan.elementen.verdwenen, ...plan.diagrammen.verdwenen]) aan.add(`weg:${r.bestaandId}`);
  }
  const uit = pasPlanToe(st, model, plan, { aan, behoudData: (k) => !VAN_KICAD.has(k) });
  // Welk voorkomen van een net een draad kiest hoort bij de bedrading van het blad; de algemene
  // samenvoeging kent dat niet.
  for (const r of [...plan.diagrammen.gewijzigd, ...plan.diagrammen.ongewijzigd]) {
    const d = model.diagrams[r.id];
    if (d) st.zetDiagram(r.bestaandId, { connectorVoorkomens: d.connectorVoorkomens || {} });
  }
  return { ...uit, melding: overgeslagenTekst(uit.overgeslagen) };
}
