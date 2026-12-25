// @ts-check
/**
 * runModeldelen — waar een run van een schakeling op draaide, en wat hij opleverde, in de vorm
 * waarin het bewaard wordt (domein `simulatie`, plan "Simulaties bewaren in het register" §2.2).
 * Puur; het hashen en opslaan gebeurt elders (studio/simulatieOpslag.js).
 *
 *  - het **schema**: de onderdelen die meededen, hun pootjes, de draden en de netten. De
 *    tekening (posities, lijnroutes) hoort er niet bij: schuiven verandert de schakeling niet;
 *  - de **standen**: hoe schakelaars en potmeters stonden;
 *  - het **toestandsdiagram** van een digitale chip, als de live motor daaruit rekende;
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
 * Een toestandsdiagram als momentopname: wat `leesToestandsmachine` ervan leest, zonder de tekening.
 * `volgorde` hoort erbij: vallen er twee flanken tegelijk, dan beslist de volgorde van de transities
 * in het model, en JCS sorteert de elementen op id. Teruglezen: `diagramUitSubject`.
 * @param {{elements?: Record<string, any>, diagrams?: Record<string, any>}} model
 * @param {string} diagramId
 * @returns {{elements: Record<string, any>, volgorde: string[], diagrams: Record<string, any>}}
 */
export function diagramSubject(model, diagramId) {
  const elements = model.elements || {};
  const d = Object.values(model.diagrams || {}).find((x) => x?.id === diagramId);
  const knopen = (d?.nodes || []).map((n) => n.elementId).filter((id) => elements[id] && elements[id].elementType !== "notitie");
  const mee = new Set(knopen);
  const volgorde = Object.keys(elements).filter((id) => {
    const e = elements[id];
    return mee.has(id) || ((e?.elementType === "transitie" || e?.elementType === "bevat") && mee.has(e.source) && mee.has(e.target));
  });
  return {
    elements: Object.fromEntries(volgorde.map((id) => [id, elements[id]])),
    volgorde,
    diagrams: { [diagramId]: { id: diagramId, naam: d?.naam || "", nodes: knopen.map((elementId) => ({ elementId })) } },
  };
}

/**
 * Het model uit een bewaarde momentopname, met de elementen weer in hun eigen volgorde; te lezen met
 * `leesToestandsmachine`.
 * @param {{elements: Record<string, any>, volgorde: string[], diagrams: Record<string, any>}} subject
 */
export const diagramUitSubject = ({ elements, volgorde, diagrams }) => ({ elements: Object.fromEntries(volgorde.map((id) => [id, elements[id]])), diagrams });

/**
 * De digitale chips van een live run, om te bewaren: per chip uit een toestandsdiagram een modeldeel
 * (het diagram zelf), en één overzicht voor `<naam>.chips.json` met wat de motor ervan maakte en wat
 * niet lukte. Twee subcircuits uit hetzelfde diagram geven één modeldeel.
 * @param {{bronnen?: Record<string, import("./digitaleChips.js").Bron>, vertaald?: Record<string, any>, meldingen?: any[]}|null|undefined} chips - `chips` uit de run-store
 * @returns {{modeldelen: {rol: "onderdeeldefinitie", naam: string, onderwerp: string, herkomst?: string, subject: any}[], overzicht: any|null}}
 */
export function chipsBewaren(chips) {
  const bronnen = Object.entries(chips?.bronnen || {});
  const meldingen = chips?.meldingen || [];
  if (!bronnen.length && !meldingen.length) return { modeldelen: [], overzicht: null };
  /** @type {Map<string, any>} */
  const delen = new Map();
  for (const [, b] of bronnen) {
    const sleutel = `${b.ref.projectId || ""}/${b.ref.diagramId}`;
    if (!delen.has(sleutel)) delen.set(sleutel, { rol: "onderdeeldefinitie", naam: `${b.naam}: toestandsdiagram`, onderwerp: b.ref.diagramId, ...(b.ref.projectId ? { herkomst: `project ${b.ref.projectId}` } : {}), subject: b.subject });
  }
  return {
    modeldelen: [...delen.values()],
    overzicht: {
      uitDiagram: bronnen.map(([subcircuit, b]) => {
        const c = chips?.vertaald?.[subcircuit] || {};
        return { subcircuit, naam: b.naam, onderdeel: b.onderdeel, toestandsdiagram: b.ref, schmitt: b.schmitt, vertaling: { lees: c.lees, uit: c.uit, lengte: c.lengte, js: c.js } };
      }),
      meldingen,
    },
  };
}

/**
 * De standen van de bedienbare onderdelen, op naam (R-nummer), voor het modeldeel `invoer`.
 * @param {{naam: string, soort: string, pos?: number, dicht?: boolean, plug?: boolean}[]} bedienbaar
 * @returns {Record<string, {soort: string, pos?: number, dicht?: boolean, plug?: boolean}>|null} null zonder bedienbare onderdelen
 */
export function standenSubject(bedienbaar) {
  if (!bedienbaar?.length) return null;
  return Object.fromEntries(
    [...bedienbaar]
      .sort((a, b) => a.naam.localeCompare(b.naam, "nl", { numeric: true }))
      .map((b) => [b.naam, b.soort === "jack" ? { soort: b.soort, plug: Boolean(b.plug) } : b.soort === "schakelaar" ? { soort: b.soort, dicht: Boolean(b.dicht) } : { soort: b.soort, pos: Number(b.pos ?? 0.5) }])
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
