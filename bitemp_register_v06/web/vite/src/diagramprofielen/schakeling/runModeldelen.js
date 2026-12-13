// @ts-check
/**
 * runModeldelen — waar een run van een schakeling op draaide, en wat hij opleverde, in de vorm
 * waarin het bewaard wordt (domein `simulatie`, plan "Simulaties bewaren in het register" §2.2).
 * Puur; het hashen en opslaan gebeurt elders (studio/simulatieOpslag.js).
 *
 *  - het **schema**: de onderdelen die meededen, hun pootjes, de draden en de netten. De
 *    tekening (posities, lijnroutes) hoort er niet bij: schuiven verandert de schakeling niet;
 *  - de **standen**: hoe schakelaars en potmeters stonden;
 *  - de **golfvorm**: de uitkomst als CSV.
 */

/**
 * Het deel van het model dat bij deze onderdelen hoort, als momentopname.
 * @param {Record<string, any>} elements
 * @param {Iterable<string>} onderdelen de ids uit `spiceBereik`
 * @returns {{elements: Record<string, any>}}
 */
export function schemaSubject(elements, onderdelen) {
  const mee = new Set(onderdelen);
  /** @type {Record<string, any>} */
  const uit = {};
  const neem = (id) => {
    if (id && elements[id] && !uit[id]) uit[id] = elements[id];
  };
  for (const id of mee) neem(id);
  // De pootjes van die onderdelen, en van hun behuizing.
  for (const e of Object.values(elements)) {
    if (e?.elementType === "pootje" && mee.has(e.data?.randVan)) neem(e.id);
  }
  for (const id of Object.keys({ ...uit })) neem(uit[id].data?.behuizing);
  // De draden aan die pootjes, en waar ze op uitkomen.
  for (const e of Object.values(elements)) {
    if (e?.elementType !== "draad") continue;
    if (!uit[e.source] && !uit[e.target]) continue;
    neem(e.id);
    neem(e.source);
    neem(e.target);
  }
  // Op volgorde van id: dezelfde schakeling geeft dezelfde tekst, hoe ze ook is opgebouwd.
  return { elements: Object.fromEntries(Object.keys(uit).sort().map((id) => [id, uit[id]])) };
}

/**
 * De standen van de bedienbare onderdelen, op naam (R-nummer), voor het modeldeel `invoer`.
 * @param {{naam: string, soort: string, pos?: number, dicht?: boolean}[]} bedienbaar
 * @returns {Record<string, {soort: string, pos?: number, dicht?: boolean}>|null} null zonder bedienbare onderdelen
 */
export function standenSubject(bedienbaar) {
  if (!bedienbaar?.length) return null;
  return Object.fromEntries(
    [...bedienbaar]
      .sort((a, b) => a.naam.localeCompare(b.naam, "nl", { numeric: true }))
      .map((b) => [b.naam, b.soort === "schakelaar" ? { soort: b.soort, dicht: Boolean(b.dicht) } : { soort: b.soort, pos: Number(b.pos ?? 0.5) }])
  );
}

/**
 * De uitkomst als CSV: een kolom tijd en een kolom per vector.
 * @param {{tijd: number[], vectoren: Record<string, number[]>}} uitkomst
 * @returns {string}
 */
export function uitkomstAlsCsv(uitkomst) {
  const namen = Object.keys(uitkomst.vectoren).sort();
  const getal = (x) => (Number.isFinite(x) ? String(+Number(x).toPrecision(6)) : "");
  const regels = [["tijd", ...namen].join(",")];
  for (let i = 0; i < uitkomst.tijd.length; i++) regels.push([getal(uitkomst.tijd[i]), ...namen.map((n) => getal(uitkomst.vectoren[n][i]))].join(","));
  return regels.join("\n") + "\n";
}
