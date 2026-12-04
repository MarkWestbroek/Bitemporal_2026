/**
 * De rijen van een tegel ophalen — alle pagina's, niet alleen de eerste honderd.
 *
 * Een GraphQL-lijst geeft hooguit PAGINA_GROOTTE rijen per aanroep. Voor een tabel van tien
 * regels is dat genoeg; een kengetal, grafiek of kruistabel die optelt moet alle rijen zien,
 * anders is het getal stil te laag. Daarom bladert de tegel door met `$limit` en `$offset`.
 *
 * Twee uitzonderingen:
 *   - Zet de tegel zelf een `limit` van hooguit een pagina in zijn variabelen ("de tien
 *     nieuwste"), dan is dat de bedoeling: één aanroep, zoals het was.
 *   - Neemt het document `$offset` niet aan, dan geeft elke aanroep dezelfde rijen. Dat is te
 *     zien aan een pagina die gelijk begint als de vorige; dan stopt het bladeren en blijft het
 *     bij de eerste pagina.
 *
 * Zonder React en zonder netwerk (de aanroeper geeft `voer` mee), zodat het met node:test te
 * testen is.
 */
import { eersteLijst, PAGINA_GROOTTE } from "../publicatie/publicatieData.js";

/** Bovengrens: twintig pagina's is tweeduizend rijen; daarboven is optellen in de browser geen goed idee meer. */
export const MAX_PAGINAS = 20;

const kenmerk = (rij) => (rij && rij.id != null ? `id:${rij.id}` : JSON.stringify(rij));

/**
 * @param {(variabelen: object) => Promise<object>} voer  voert het document uit en geeft `data`
 * @param {object} [variabelen]  de variabelen van de tegel
 * @returns {Promise<{rijen: object[], eersteData: object, afgekapt: boolean}>}
 *   `eersteData` is het antwoord van de eerste aanroep (voor de naam van het lijstveld);
 *   `afgekapt` is waar als er na MAX_PAGINAS nog rijen waren.
 */
export async function haalAlleRijen(voer, variabelen = {}, { paginaGrootte = PAGINA_GROOTTE, maxPaginas = MAX_PAGINAS } = {}) {
  const eigenLimiet = Number(variabelen?.limit);
  if (Number.isFinite(eigenLimiet) && eigenLimiet > 0 && eigenLimiet <= paginaGrootte) {
    const data = await voer(variabelen);
    return { rijen: eersteLijst(data), eersteData: data, afgekapt: false };
  }
  const rijen = [];
  let eersteData = null;
  let vorigBegin = null;
  for (let pagina = 0; pagina < maxPaginas; pagina += 1) {
    const data = await voer({ ...variabelen, limit: paginaGrootte, offset: pagina * paginaGrootte });
    const deel = eersteLijst(data);
    if (pagina === 0) eersteData = data;
    const begin = deel.length ? kenmerk(deel[0]) : null;
    // Dezelfde pagina nog eens: het document bladert niet.
    if (pagina > 0 && begin != null && begin === vorigBegin) return { rijen, eersteData, afgekapt: false };
    rijen.push(...deel);
    vorigBegin = begin;
    if (deel.length < paginaGrootte) return { rijen, eersteData, afgekapt: false };
  }
  return { rijen, eersteData, afgekapt: true };
}
