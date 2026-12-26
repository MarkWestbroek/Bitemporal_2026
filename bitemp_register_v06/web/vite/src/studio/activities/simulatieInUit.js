// @ts-check
/**
 * simulatieInUit — waar de toon en het luisteren staan als je een schema opent (vraag Mark 26-12).
 *
 * Bijna elke geluidsschakeling heeft een aansluiting IN en een aansluiting UIT. Het scherm zet daar
 * bij het openen de toon en de meter waar je naar luistert, zodat je meteen kunt simuleren. Het gaat
 * op de naam van de aansluiting, zoals bij de poorten GATE en CV; wat je zelf kiest, wint. Later wijst
 * het model de ingang en de uitgang zelf aan (richting en signaal op de aansluiting).
 */

const IN = /^(IN|INPUT|INGANG|AUDIO[ _-]?IN)$/i;
const UIT = /^(UIT|OUT|OUTPUT|UITGANG|AUDIO[ _-]?(OUT|UIT))$/i;

/**
 * De ingang en de uitgang van een schema: het pootje van de aansluiting (de plek voor een meter) en
 * zijn knoop. Null als het schema er geen heeft.
 * @param {Record<string, any>} elements
 * @param {Record<string, string>} knoopVan  pootje-id → knoop
 * @param {object} [opties]
 * @param {Set<string>} [opties.eerst]   elementen die voorgaan (die van het geopende diagram, vóór de binnenkant van een blok)
 * @param {Set<string>} [opties.nietIn]  knopen (kleine letters) waar geen toon op kan: daar staat al een voeding
 * @returns {{in: {plek: string, knoop: string} | null, uit: {plek: string, knoop: string} | null}}
 */
export function inEnUit(elements, knoopVan, { eerst = new Set(), nietIn = new Set() } = {}) {
  const vind = (/** @type {RegExp} */ naam, /** @type {Set<string>} */ niet) => {
    let beste = null;
    for (const [plek, knoop] of Object.entries(knoopVan || {})) {
      const ouder = elements[elements[plek]?.data?.randVan];
      if (!ouder || !["aansluiting", "stekker"].includes(ouder.elementType) || !knoop || knoop === "0") continue;
      if (!naam.test(String(ouder.naam || "").trim()) || niet.has(String(knoop).toLowerCase())) continue;
      if (eerst.has(ouder.id)) return { plek, knoop };
      beste ??= { plek, knoop };
    }
    return beste;
  };
  return { in: vind(IN, nietIn), uit: vind(UIT, new Set()) };
}
