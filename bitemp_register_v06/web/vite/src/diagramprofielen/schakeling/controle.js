// @ts-check
/**
 * controle — de regels van een schakeling op M1 (hook `valideer`): een net verbindt minstens
 * twee pootjes, en een pootje hangt aan precies één net (of is bewust niet aangesloten).
 * Waarschuwingen, geen fouten: tijdens het tekenen is een schema altijd even onaf.
 *
 * `(element, {elements}) → [{niveau, tekst}]`. Het canvas roept dit per knoop aan; de telling
 * van de draden gebeurt daarom één keer per elementenverzameling.
 */

const _telling = new WeakMap();

/** @returns {{perNet: Map<string, number>, perPootje: Map<string, number>}} */
export function draadTelling(elements) {
  if (!elements) return { perNet: new Map(), perPootje: new Map() };
  let t = _telling.get(elements);
  if (!t) {
    t = { perNet: new Map(), perPootje: new Map() };
    for (const e of Object.values(elements)) {
      if (e?.elementType !== "draad") continue;
      if (e.target) t.perNet.set(e.target, (t.perNet.get(e.target) || 0) + 1);
      if (e.source) t.perPootje.set(e.source, (t.perPootje.get(e.source) || 0) + 1);
    }
    _telling.set(elements, t);
  }
  return t;
}

/**
 * Een net met minder dan twee draden verbindt niets. Aarde en voeding komen van buiten: daar is
 * één pootje al zinvol.
 */
export function controleerNet(element, { elements } = {}) {
  if (!element || !elements) return [];
  const n = draadTelling(elements).perNet.get(element.id) || 0;
  if (n >= 2 || (n === 1 && element.elementType !== "net")) return [];
  return [{ niveau: "waarschuwing", tekst: n === 0 ? "Er is niets op dit net aangesloten." : "Er is maar één pootje op dit net aangesloten: het verbindt niets." }];
}

/** Een pootje hangt aan één net, of is gemerkt als niet aangesloten. */
export function controleerPootje(element, { elements } = {}) {
  if (!element || !elements) return [];
  const n = draadTelling(elements).perPootje.get(element.id) || 0;
  // Een aansluiting loopt van pootje naar net; op het canvas zet het profiel een lijn van pootje
  // naar pootje daarin om, een plan van buiten niet.
  if (draadTelling(elements).perNet.get(element.id)) return [{ niveau: "waarschuwing", tekst: "Een aansluiting eindigt op dit pootje in plaats van op een net: zet er een net tussen." }];
  // De poort van een subschakeling heeft twee kanten: een draad buiten en een draad binnen.
  if (elements[element.data?.randVan]?.elementType === "subschakeling") {
    return n > 2 ? [{ niveau: "waarschuwing", tekst: `Deze poort is op ${n} netten aangesloten; hooguit één buiten en één binnen.` }] : [];
  }
  if (n > 1) return [{ niveau: "waarschuwing", tekst: `Dit pootje is op ${n} netten aangesloten; een pootje hoort aan één net (voeg de netten samen).` }];
  if (n === 1 && element.data?.nietAangesloten) return [{ niveau: "waarschuwing", tekst: "Gemerkt als niet aangesloten, maar het is wel op een net aangesloten." }];
  if (n === 0 && !element.data?.nietAangesloten && !element.data?.randVan) return [{ niveau: "waarschuwing", tekst: "Dit pootje zit niet op een onderdeel: sleep het op de rand van een onderdeel." }];
  if (n === 0 && !element.data?.nietAangesloten) return [{ niveau: "waarschuwing", tekst: "Niet aangesloten: trek een draad naar een net, of vink \"niet aangesloten\" aan." }];
  return [];
}

/**
 * De netlijst van een model: per net zijn naam en de pootjes als "onderdeel:nummer". Voor een
 * export en voor de toets van de KiCad-lezer.
 * @param {Record<string, any>} elements
 * @returns {{id: string, naam: string, soort: string, leden: string[]}[]}
 */
export function netlijstVan(elements) {
  const netVan = netVanPootje(elements);
  const perNet = new Map();
  for (const [pootjeId, net] of netVan) {
    const pootje = elements[pootjeId];
    const deel = elements[pootje.data?.randVan];
    const lid = `${deel.data?.referentie || deel.naam}:${pootje.data?.nummer ?? pootje.naam}`;
    if (!perNet.has(net)) perNet.set(net, new Set());
    perNet.get(net).add(lid);
  }
  return [...perNet].map(([id, leden]) => ({ id, naam: elements[id]?.naam || "", soort: elements[id]?.elementType || "net", leden: [...leden].sort() }));
}

/**
 * Bij elk aangesloten pootje van een onderdeel het net waar het aan hangt. Netten die elkaar in de
 * poort van een subschakeling raken zijn elektrisch één net: dan het net dat ze samen vertegenwoordigt.
 * (Ook voor de SPICE-netlijst, spice.js.)
 * @param {Record<string, any>} elements
 * @returns {Map<string, string>} pootje-id → net-id
 */
export function netVanPootje(elements) {
  // Netten die elkaar in de poort van een subschakeling raken zijn elektrisch één net.
  const ouder = new Map();
  const vind = (a) => {
    while (ouder.has(a) && ouder.get(a) !== a) a = ouder.get(a);
    return a;
  };
  const perPoort = new Map();
  const draden = Object.values(elements || {}).filter((e) => e?.elementType === "draad" && e.source && e.target);
  for (const e of draden) {
    const pootje = elements[e.source];
    if (elements[pootje?.data?.randVan]?.elementType !== "subschakeling") continue;
    const eerder = perPoort.get(e.source);
    if (eerder === undefined) perPoort.set(e.source, e.target);
    else if (vind(eerder) !== vind(e.target)) ouder.set(vind(e.target), vind(eerder));
  }
  /** @type {Map<string, string>} */
  const uit = new Map();
  for (const e of draden) {
    const pootje = elements[e.source];
    const deel = pootje && elements[pootje.data?.randVan];
    if (!pootje || !deel || deel.elementType === "subschakeling") continue;
    uit.set(e.source, vind(e.target));
  }
  return uit;
}

/** De netlijst als leesbare tekst: een regel per net, de benoemde netten eerst. */
export function netlijstTekst(elements) {
  const netten = netlijstVan(elements).sort((a, b) => (a.naam ? 0 : 1) - (b.naam ? 0 : 1) || a.naam.localeCompare(b.naam, "nl", { numeric: true }));
  let naamloos = 0;
  const NL = String.fromCharCode(10);
  return netten.map((n) => `${n.naam || `N${++naamloos}`}: ${n.leden.join(" ")}${NL}`).join("");
}
