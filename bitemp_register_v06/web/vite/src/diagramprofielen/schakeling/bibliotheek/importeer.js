// @ts-check
/**
 * bibliotheek/importeer — gelezen onderdeeldefinities (leesKicadSym.js) in het model zetten.
 *
 * Een definitie die er al is (zelfde id, dus zelfde lib_id) wordt bijgewerkt: wat uit KiCad komt
 * wint, wat in Omnium is toegevoegd blijft (een beschrijving van een pootje, de binnenkant, de
 * kleur), en de versie hoogt op als wat een geplaatst onderdeel overneemt veranderde
 * (`metVersie`). De uuid's van de pootjes zijn afgeleid uit lib_id en nummer, dus een pootje dat
 * blijft houdt zijn uuid en de geplaatste pootjes vinden het terug.
 *
 * Puur: geen store, geen dialoog. De Studio (schakelingActivity.jsx) kiest de bestanden en de
 * symbolen.
 */
import { metVersie, handtekening } from "./definitie.js";

/** Velden die in Omnium bij een definitie horen en niet uit KiCad komen: die blijven. */
const EIGEN = ["gedragDiagramId", "kleur", "beschrijving"];

/**
 * @param {Record<string, any>} elements - het model van nu
 * @param {any[]} definities - uit leesKicadSym/verzamel
 * @returns {{zet: Record<string, any>, nieuw: string[], bijgewerkt: string[], ongewijzigd: string[]}}
 */
export function voegDefinitiesToe(elements, definities) {
  /** @type {Record<string, any>} */
  const zet = {};
  const nieuw = [];
  const bijgewerkt = [];
  const ongewijzigd = [];
  for (const d of definities) {
    const oud = elements?.[d.id];
    if (!oud) {
      zet[d.id] = d;
      nieuw.push(d.id);
      continue;
    }
    // Wat de gebruiker bij een pootje schreef (functie) blijft, op uuid.
    const oudeVelden = new Map((oud.compartimenten?.[0]?.velden || []).map((v) => [v.data?.uuid, v]));
    const compartimenten = d.compartimenten.map((c) => ({
      ...c,
      velden: c.velden.map((v) => {
        const o = oudeVelden.get(v.data?.uuid);
        return o?.data?.functie ? { ...v, data: { ...v.data, functie: o.data.functie } } : v;
      }),
    }));
    const behouden = Object.fromEntries(EIGEN.filter((k) => oud.data?.[k] !== undefined).map((k) => [k, oud.data[k]]));
    const samen = metVersie(oud, { ...oud, naam: d.naam, compartimenten, data: { ...d.data, ...behouden, versie: oud.data?.versie ?? d.data.versie } });
    if (handtekening(samen) === handtekening(oud) && JSON.stringify(samen.data) === JSON.stringify(oud.data)) {
      ongewijzigd.push(d.id);
      continue;
    }
    zet[d.id] = samen;
    bijgewerkt.push(d.id);
  }
  return { zet, nieuw, bijgewerkt, ongewijzigd };
}

/**
 * De keuzelijst voor het zoekvenster: per definitie het lib_id met omschrijving en het aantal
 * pootjes; bovenaan "alle".
 * @param {any[]} definities
 * @returns {{waarde: string, label: string}[]}
 */
export function keuzelijst(definities) {
  const regels = definities
    .map((d) => {
      const n = d.compartimenten?.[0]?.velden?.length || 0;
      const uitleg = [d.data?.omschrijving, `${n} pootje${n === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
      return { waarde: d.id, label: `${d.data?.bibliotheek || d.naam} — ${uitleg}` };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  return definities.length > 1 ? [{ waarde: "*", label: `(alle ${definities.length})` }, ...regels] : regels;
}
