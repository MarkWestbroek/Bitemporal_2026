// @ts-check
/**
 * simulatieSoftware — het softwareonderdeel in het simulatiescherm (SIMSCH, 26-12; plan Digitale
 * onderdelen stap 5). Een softwareonderdeel is code als onderdeel: een WASM-module van MusicBrain die
 * midden in een schakeling rekent. `softwareOnderdelen` (M2-ELECTRONICA) leest het model, `mmbSoftware`
 * (CC-SPICE) voert de module uit; hier komt het artefact vandaan en staan de knoppen.
 *
 * Het artefact is voorlopig een bestand dat je zelf kiest (zoals in het modulescherm): het blijft in
 * deze browser bewaard, per artefact (bron en versie uit de onderdeeldefinitie). Een onderdeel
 * waarvan het bestand ontbreekt staat stil en geeft een melding; het houdt de run nooit tegen.
 *
 * Een knop van een softwareonderdeel is geen bediening van de schakeling: verdraaien geeft geen
 * nieuwe netlijst, de module krijgt de waarde direct (`zetKnop`). De waarden zijn in de eenheid van
 * de module; bereik en eenheid komen uit de instelling van de definitie.
 */
import { softwareOnderdelen } from "../../diagramprofielen/schakeling/softwareOnderdeel.js";
import { onthoud, onthouden } from "../simulatie-wasm/bestandOnthouden.js";

/**
 * @typedef {{bron: string, repo?: string, versie?: string, projectId?: string}} SoftwareRef
 * @typedef {{naam: string, bytes: ArrayBuffer, gewijzigd?: number|null, module?: WebAssembly.Module}} Bestand
 * @typedef {{sleutel: string, bron: string, versie: string, repo: string, bestand: string|null, grootte: number|null, gewijzigd: number|null}} Artefact
 * @typedef {{subckt: string, onderdeel: string, id: string, sleutel: string, waarde: number, soort: "knop"|"schakelaar", bereik?: [number, number], eenheid?: string}} Knop
 */

/** Onder welke sleutel een artefact bewaard en doorgegeven wordt: zijn bron en versie. */
export const artefactSleutel = (/** @type {SoftwareRef} */ ref) => `${ref.bron}${ref.versie ? `@${ref.versie}` : ""}`;

/** De gekozen bestanden, per artefact. @type {Map<string, Bestand>} */
const geladen = new Map();

/** Een bestand kiezen voor een artefact; het blijft in deze browser bewaard. */
export async function kiesSoftwareBestand(/** @type {string} */ sleutel, /** @type {{name: string, lastModified?: number, arrayBuffer: () => Promise<ArrayBuffer>}} */ bestand) {
  const b = { naam: bestand.name, bytes: await bestand.arrayBuffer(), gewijzigd: bestand.lastModified ?? null };
  geladen.set(sleutel, b);
  await onthoud(b, `software:${sleutel}`);
  return b;
}

/** Alleen voor tests: vergeet wat er in het geheugen staat. */
export const vergeetSoftwareBestanden = () => geladen.clear();

/**
 * De softwareonderdelen van een run: de chips en de code voor de kern, de artefacten die het schema
 * vraagt (met of zonder bestand) en de bytes voor de worklet. Gooit niet.
 * @param {Record<string, any>} elements
 * @param {string} netlijst
 * @param {{haal?: (sleutel: string) => Promise<Bestand|null>, maak?: any}} [opties] `haal`: een eerder gekozen bestand terugvinden
 */
export async function softwareVanRun(elements, netlijst, { haal = (s) => onthouden(`software:${s}`), maak } = {}) {
  /** @type {Map<string, SoftwareRef>} */
  const gevraagd = new Map();
  const artefactVan = (/** @type {SoftwareRef} */ ref) => {
    const s = artefactSleutel(ref);
    gevraagd.set(s, ref);
    const b = geladen.get(s);
    // Eén keer compileren per bestand, niet bij elke run.
    return b ? (b.module ??= new WebAssembly.Module(b.bytes)) : null;
  };
  const lees = () => softwareOnderdelen(elements, netlijst, /** @type {any} */ (artefactVan), maak ? { maak } : undefined);
  /** @type {ReturnType<typeof softwareOnderdelen>} */
  let uit;
  try {
    uit = lees();
    const mist = [...gevraagd.keys()].filter((s) => !geladen.has(s));
    if (mist.length) {
      const terug = await Promise.all(mist.map((s) => Promise.resolve(haal(s)).catch(() => null)));
      let nieuw = false;
      mist.forEach((s, i) => { const b = terug[i]; if (b?.bytes) { geladen.set(s, { naam: b.naam, bytes: b.bytes, gewijzigd: b.gewijzigd ?? null }); nieuw = true; } });
      if (nieuw) uit = lees();
    }
  } catch (e) {
    uit = { chips: {}, extern: {}, software: {}, bronnen: {}, meldingen: [{ subckt: "", onderdeel: "Software", reden: String(/** @type {any} */ (e)?.message || e) }] };
  }
  /** @type {Artefact[]} */
  const artefacten = [...gevraagd].map(([sleutel, ref]) => {
    const b = geladen.get(sleutel);
    return { sleutel, bron: ref.bron, versie: ref.versie || "", repo: ref.repo || "", bestand: b?.naam ?? null, grootte: b ? b.bytes.byteLength : null, gewijzigd: b?.gewijzigd ?? null };
  });
  /** @type {Record<string, ArrayBuffer>} */
  const bytes = Object.fromEntries(artefacten.filter((a) => a.bestand).map((a) => [a.sleutel, /** @type {Bestand} */ (geladen.get(a.sleutel)).bytes]));
  return { ...uit, artefacten, bytes };
}

/**
 * De knoppen van alle softwareonderdelen op een rij, met de stand die het scherm bewaart.
 * @param {Record<string, any>} bronnen per subcircuit (van `softwareOnderdelen`)
 * @param {Record<string, number>} [stand] per sleutel (`<element-id>#<knop-id>`) de stand die je zelf zette
 * @returns {Knop[]}
 */
export function knoppenVan(bronnen, stand = {}) {
  return Object.entries(bronnen || {}).flatMap(([subckt, b]) =>
    (b.knoppen || []).map((/** @type {any} */ k) => ({ subckt, onderdeel: b.onderdeel, ...k, waarde: binnen(k, stand[k.sleutel] ?? k.waarde) }))
  );
}

/** Een waarde binnen het bereik van de knop (zonder bereik: zoals ze is). */
export const binnen = (/** @type {{bereik?: [number, number]}} */ k, /** @type {number} */ w) => (k.bereik ? Math.min(k.bereik[1], Math.max(k.bereik[0], w)) : w);

/**
 * De bronnen met de standen van het scherm erin: zo begint de module in de worklet met de knoppen
 * zoals je ze had gezet. Geeft een kopie van platte gegevens.
 * @param {Record<string, any>} bronnen @param {Record<string, number>} stand
 */
export function metStanden(bronnen, stand = {}) {
  /** @type {Record<string, any>} */
  const uit = JSON.parse(JSON.stringify(bronnen || {}));
  for (const b of Object.values(uit)) {
    for (const k of b.knoppen || []) {
      if (stand[k.sleutel] === undefined) continue;
      k.waarde = binnen(k, stand[k.sleutel]);
      (b.opties.knoppen ||= {})[k.id] = k.waarde;
    }
  }
  return uit;
}

/** Loopt de schuif van deze knop logaritmisch? Bij een groot bereik boven nul (1 tot 2000 ms): anders is het lage eind onbruikbaar. */
export const knopLog = (/** @type {{bereik?: [number, number]}} */ k) => !!k.bereik && k.bereik[0] > 0 && k.bereik[1] / k.bereik[0] >= 100;

/** De stand van de schuif (0–1) bij een waarde van de knop. */
export function naarSchuif(/** @type {{bereik?: [number, number]}} */ k, /** @type {number} */ w) {
  if (!k.bereik) return 0;
  const [lo, hi] = k.bereik, v = binnen(k, w);
  return knopLog(k) ? Math.log(v / lo) / Math.log(hi / lo) : hi === lo ? 0 : (v - lo) / (hi - lo);
}

/** De waarde van de knop bij een stand van de schuif (0–1), op drie cijfers. */
export function vanSchuif(/** @type {{bereik?: [number, number]}} */ k, /** @type {number} */ t) {
  if (!k.bereik) return t;
  const [lo, hi] = k.bereik, x = Math.min(1, Math.max(0, t));
  return binnen(k, Number((knopLog(k) ? lo * (hi / lo) ** x : lo + x * (hi - lo)).toPrecision(3)));
}

/**
 * De laag van het softwareonderdeel als tekst voor de AudioWorklet: de bron van `software.js` (CC-SPICE)
 * en `softwareBron.js` (M2-ELECTRONICA) zonder hun import- en exportwoorden, in één afgesloten blok
 * dat `globalThis.softwareUitBronnen` zet. Een worklet-module laadt geen modules van de bundel, en
 * functies als tekst meegeven (`toString`) gaat mis zodra de bundel namen verkort.
 * @param {string} laag de brontekst van software.js
 * @param {string} bron de brontekst van softwareBron.js
 */
export function werkletTekst(laag, bron) {
  const kaal = (/** @type {string} */ t) => t.replace(/^\s*import\s[^;]*;[ \t]*$/gm, "").replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|class)\b)/gm, "");
  return `(() => {\n${kaal(laag)}\n${kaal(bron)}\nglobalThis.softwareUitBronnen = softwareUitBronnen;\n})();`;
}
