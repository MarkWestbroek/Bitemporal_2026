/**
 * tijdlijn.js — de lijstweergave "tijdlijn" van de publicatiepagina (BACKLOG §44). Puur, getest.
 *
 * Een WeergaveDefinitie kiest hem in haar tabelconfig:
 *
 *   { "weergave": "tijdlijn", "query": "publieke-mijlpalen",
 *     "tijdlijn": { "datum": "mijlpaalmomenten.mijlpaaldatum", "label": "mijlpaalmomenten.label",
 *                   "rail": "mijlpaalmomenten.raillabel", "titel": "mijlpaalinhouden.titel",
 *                   "tekst": "mijlpaalinhouden.tekst", "status": "mijlpaalmomenten.status",
 *                   "volgorde": "mijlpaalplaatsen.volgorde",
 *                   "toekomst": ["gepland", "verwacht"] } }
 *
 * De paden zijn veldpaden zoals in de kolommen van de tabel (resolveVeldpad). Niets hier kent
 * Mijlpaal: elke entiteit met een datum en een titel kan een tijdlijn zijn.
 */

const MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];

/**
 * Een (onvolledige) datum als tekst: "2017", "juni 2027", "26 juni 2024". Een 00 voor maand of dag
 * telt als onbekend (zoals het datatype DatumIncompleet). Anders de waarde zelf.
 */
export function datumAlsTekst(waarde) {
  const m = String(waarde ?? "").trim().match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  if (!m) return String(waarde ?? "").trim();
  const [, jaar, maand, dag] = m;
  const mi = maand ? Number(maand) : 0;
  const di = dag ? Number(dag) : 0;
  if (!mi || mi > 12) return jaar;
  if (!di) return `${MAANDEN[mi - 1]} ${jaar}`;
  return `${di} ${MAANDEN[mi - 1]} ${jaar}`;
}

/** Het jaar van een (onvolledige) datum, voor de zijbalk; anders de waarde zelf. */
export function jaarVan(waarde) {
  const m = String(waarde ?? "").trim().match(/^(\d{4})/);
  return m ? m[1] : String(waarde ?? "").trim();
}

/** Sorteersleutel van een (onvolledige) datum: 2027 < 2027-06 < 2027-06-15. */
const datumSleutel = (waarde) => String(waarde ?? "").trim().padEnd(10, "-");

/**
 * Rijen (uit een QueryDefinitie of /full) → momenten op de tijdlijn.
 * @param {Array<object>} rijen
 * @param {object} cfg       tabelConfig.tijdlijn (paden en "toekomst")
 * @param {(rij: object, pad: string) => any} lees  leest een veldpad (resolveVeldpad)
 * @returns {Array<{ id, wanneer, rail, titel, tekst, status, toekomst }>}
 */
export function naarMomenten(rijen, cfg = {}, lees = (rij, pad) => rij?.[pad]) {
  const toekomst = new Set((cfg.toekomst || ["gepland", "verwacht"]).map(String));
  const waarde = (rij, pad) => {
    if (!pad) return null;
    const v = lees(rij, pad);
    return v == null || v === "" ? null : v;
  };
  const momenten = (Array.isArray(rijen) ? rijen : []).map((rij, index) => {
    const datum = waarde(rij, cfg.datum);
    const status = waarde(rij, cfg.status);
    const volgorde = Number(waarde(rij, cfg.volgorde));
    return {
      id: rij?.id ?? index,
      wanneer: String(waarde(rij, cfg.label) ?? datumAlsTekst(datum)),
      rail: String(waarde(rij, cfg.rail) ?? jaarVan(datum)),
      titel: String(waarde(rij, cfg.titel) ?? ""),
      tekst: String(waarde(rij, cfg.tekst) ?? ""),
      status: status == null ? "" : String(status),
      toekomst: status != null && toekomst.has(String(status)),
      _volgorde: Number.isFinite(volgorde) ? volgorde : null,
      _datum: datumSleutel(datum),
      _index: index,
    };
  });
  // Op volgorde, dan datum, dan de volgorde van de bron (een QueryDefinitie sorteert al; /full niet).
  momenten.sort((a, b) =>
    (a._volgorde ?? Infinity) - (b._volgorde ?? Infinity) ||
    a._datum.localeCompare(b._datum) ||
    a._index - b._index);
  return momenten.filter((m) => m.titel).map(({ _volgorde, _datum, _index, ...m }) => m);
}

/**
 * Welk moment is actief: het moment waarvan het midden het dichtst bij het midden van het
 * scherm ligt. `vakken` = [{ top, bottom }] (getBoundingClientRect), `midden` = innerHeight / 2.
 */
export function actiefMoment(vakken, midden) {
  let beste = 0;
  let afstand = Infinity;
  (vakken || []).forEach((v, i) => {
    const d = Math.abs((v.top + v.bottom) / 2 - midden);
    if (d < afstand) { afstand = d; beste = i; }
  });
  return beste;
}
