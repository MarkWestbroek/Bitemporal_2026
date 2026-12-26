// @ts-check
/**
 * simulatie/transient — een schakeling in de tijd doorrekenen en zien wat ze doet (profiel
 * Schakeling; plan "Simulatie van software en hardware" §5.9: het schema als subject, de uitkomst
 * op het schema). Pure functies: de netlijst met haar analyse, en wat een zichtbaar onderdeel (nu
 * de led) op elk tijdstip laat zien. Het rekenen zelf gebeurt in een Web Worker (spiceMotor.js).
 */
import { naarSpice } from "../spice.js";
import { getal } from "./toestandsmodel/netlijst.js";

/**
 * De spanning van een voedingsnet uit zijn naam: `+9V` → 9, `-12V` → -12, `+3V3` → 3.3,
 * `VCC` → null (onbekend).
 * @param {string} naam
 * @returns {number|null}
 */
export function voedingsSpanning(naam) {
  const m = /^\s*([+\-−])?\s*(\d+)(?:[.,](\d+))?\s*V(\d+)?\s*[A-Za-z]*\s*$/.exec(String(naam || ""));
  if (!m) return null;
  const getal = Number(`${m[2]}.${m[3] || m[4] || "0"}`);
  return m[1] === "-" || m[1] === "−" ? -getal : getal;
}

/**
 * De netlijst voor een simulatie in de tijd: de schakeling (naarSpice), een bron op elk
 * voedingsnet waarvan de naam een spanning noemt, de analyse en wat er bewaard wordt.
 * @param {Record<string, any>} elements
 * @param {{titel?: string, onderdelen?: Iterable<string>, duur?: number, stap?: number,
 *   stuur?: Record<string, number|string>, voeding?: Record<string, number>,
 *   stand?: Record<string, {pos?: number, dicht?: boolean, plug?: boolean}>, begin?: Record<string, number>}} [opties]
 *   `duur` en `stap` in seconden; `voeding`: de spanning van een voedingsnet op naam, als die
 *   niet uit de naam volgt (of anders moet); `stand`: hoe een potmeter of schakelaar staat;
 *   `begin`: de spanning per knoop waarmee de analyse begint (`.ic`), om verder te rekenen vanaf
 *   een tijdstip van een eerdere run (zie `toestandOp`)
 * @returns {{tekst: string, duur: number, stap: number,
 *   zichtbaar: {id: string, naam: string, soort: string, bewaar: string, vector: string}[],
 *   voedingen: {naam: string, knoop: string, volt: number|null}[],
 *   bedienbaar: import("../spice.js").Bedienbaar[],
 *   knoopVan: Record<string, string>,
 *   overgeslagen: {naam: string, reden: string}[], kaart: string[]}}
 */
/** De grootste rekenstap van ngspice (s), los van het raster van de uitkomst. */
export const MAX_STAP = 50e-6;
/** Fijner dan dit rekent ngspice niet om een toon te volgen: de rekentijd loopt anders te hard op. */
export const MIN_STAP = 5e-6;

/**
 * De grootste rekenstap die past bij de bronnen in een netlijst: minstens vijftig stappen per periode
 * van de snelste toon (SIN of een herhalende PULSE), tussen 5 en 50 µs. Een schakeling die hard knipt
 * (een fuzz) rekent ngspice op 50 µs merkbaar fout: gemeten door M2-ELECTRONICA (25-12) op de Big Muff
 * met 1 kHz, 7% te veel effectieve waarde op de uitgang bij 50 µs, goed bij 20 µs. Zonder toon: 50 µs.
 * @param {string} tekst
 */
export function bronStap(tekst) {
  let snelst = 0;
  for (const regel of tekst.split("\n")) {
    if (/^\s*[*.+]/.test(regel)) continue;
    for (const m of regel.matchAll(/\b(SIN|PULSE)\s*\(([^)]*)\)/gi)) {
      let p;
      try { p = m[2].trim().split(/[\s,]+/).filter(Boolean).map(getal); } catch { continue; }
      const f = m[1].toUpperCase() === "SIN" ? p[2] : p[6] > 0 ? 1 / p[6] : 0;
      if (f > snelst && Number.isFinite(f)) snelst = f;
    }
  }
  return snelst > 0 ? Math.max(MIN_STAP, Math.min(MAX_STAP, 1 / (50 * snelst))) : MAX_STAP;
}

/**
 * De `.tran`-regel van een netlijst op de rekenstap van zijn bronnen zetten (zie `bronStap`): nodig als
 * er na het maken van de netlijst nog een toon in gezet is. Grover dan hij was wordt de stap niet.
 * @param {string} tekst
 */
export function metBronStap(tekst) {
  const stap = bronStap(tekst);
  return tekst.replace(/^(\.tran\s+\S+\s+\S+\s+\S+\s+)(\S+)(.*)$/im, (heel, voor, max, na) => {
    let was;
    try { was = getal(max); } catch { return heel; }
    return was > stap ? `${voor}${Number(stap.toPrecision(6))}${na}` : heel;
  });
}

export function simulatieNetlijst(elements, { titel = "Schakeling", onderdelen, duur = 3, stap, stuur, voeding = {}, stand, begin } = {}) {
  const uit = binnenBereik(naarSpice(elements, { titel, onderdelen, stuur, stand }), elements, onderdelen);
  const dt = stap || duur / 600;
  const voedingen = uit.voedingen.map((v) => ({ ...v, volt: voeding[v.naam] ?? voedingsSpanning(v.naam) }));
  const zichtbaar = uit.apparaten.filter((a) => a.soort === "led").map((a) => {
    // `bewaar` is wat de analyse vastlegt, `vector` de naam waaronder de motor het teruggeeft.
    const bewaar = `@${a.spice.toLowerCase()}[id]`;
    return { id: a.id, naam: a.naam, soort: a.soort, bewaar, vector: `i(${bewaar})` };
  });
  const extra = [
    ...voedingen.filter((v) => v.volt != null).map((v) => `Vvoed_${v.knoop} ${v.knoop} 0 DC ${v.volt}`),
    // Alle knopen, plus de stroom door elk zichtbaar onderdeel.
    `.save all ${zichtbaar.map((z) => z.bewaar).join(" ")}`.trim(),
    // Verder rekenen vanaf een eerdere toestand: de knopen beginnen op hun spanning van toen.
    // Zonder `uic`: ngspice zoekt een werkpunt met deze knopen vast, zodat de rest (de
    // binnenkant van een transistor) erbij past. Acht knopen per regel.
    ...icRegels(begin),
    // De uitkomst komt op het raster `dt` (de duur / 600), maar ngspice mag niet grover rekenen
    // dan 50 µs: een stap van een paar ms is langer dan een halve periode van een toon, en dan
    // volgt geen enkel model een oscillator (M2-ELECTRONICA 13-12: 202 Hz waar het 172 Hz is).
    `.tran ${dt} ${duur} 0 ${Math.min(dt, MAX_STAP)}`,
  ];
  return {
    // Alleen ASCII: de motor (ngspice als WASM) loopt vast op een streepje of µ in een regel.
    tekst: uit.tekst.replace(/\.end\n$/, `${extra.join("\n")}\n.end\n`).replace(/[^\x09\x0a\x20-\x7e]/g, "-"),
    duur,
    stap: dt,
    zichtbaar,
    voedingen,
    bedienbaar: uit.bedienbaar,
    knoopVan: uit.knoopVan,
    overgeslagen: uit.overgeslagen,
    aangepast: uit.aangepast,
    kaart: uit.kaart,
  };
}

/**
 * Alleen de knopen en voedingen van dit schema. In een project met meer schema's kent `naarSpice` de
 * knopen van allemaal; het scherm vroeg de live motor dan om een knoop die niet in de netlijst staat
 * ("de uitgang IABC is geen knoop"), en toonde de spanningen van andermans voedingen (16-12).
 * Een knoop hoort erbij als er een pootje van een van de `onderdelen` aan zit.
 * @template {{knoopVan: Record<string, string>, voedingen: {naam: string, knoop: string}[]}} T
 * @param {T} uit
 * @param {Record<string, any>} elements
 * @param {Iterable<string>} [onderdelen] de ids op het schema; zonder: alles
 * @returns {T}
 */
function binnenBereik(uit, elements, onderdelen) {
  if (!onderdelen) return uit;
  const gekozen = new Set(onderdelen);
  const eigen = (id) => elements[id]?.elementType !== "pootje" || gekozen.has(elements[id].data?.randVan);
  const knopen = new Set(Object.entries(uit.knoopVan).filter(([id]) => elements[id]?.elementType === "pootje" && eigen(id)).map(([, k]) => k));
  return {
    ...uit,
    knoopVan: Object.fromEntries(Object.entries(uit.knoopVan).filter(([id, k]) => eigen(id) && knopen.has(k))),
    voedingen: uit.voedingen.filter((v) => knopen.has(v.knoop)),
  };
}

/** `.ic`-regels voor een begintoestand (knoop → volt), acht knopen per regel. */
function icRegels(begin) {
  const paren = Object.entries(begin || {}).filter(([k, v]) => k !== "0" && Number.isFinite(v));
  const regels = [];
  for (let i = 0; i < paren.length; i += 8) regels.push(`.ic ${paren.slice(i, i + 8).map(([k, v]) => `v(${k})=${+v.toPrecision(6)}`).join(" ")}`);
  return regels;
}

/**
 * De toestand van de schakeling op tijdstip `t`: de spanning op elke knoop (zonder aarde en
 * zonder de binnenkant van een subschakeling, `x1.n3`), om er een nieuwe analyse mee te beginnen.
 * Wat de spanningen niet vastleggen (de stroom door een spoel) begint opnieuw.
 * @param {{tijd: number[], vectoren: Record<string, number[]>}} uitkomst
 * @param {number} t
 * @returns {Record<string, number>} knoop (zoals in de netlijst, hoofdletters) → volt
 */
export function toestandOp(uitkomst, t) {
  const i = indexOpTijd(uitkomst.tijd, t);
  /** @type {Record<string, number>} */
  const uit = {};
  for (const [naam, w] of Object.entries(uitkomst.vectoren)) {
    const m = /^v\(([^().#]+)\)$/.exec(naam);
    if (m && m[1] !== "0" && Number.isFinite(w[i])) uit[m[1].toUpperCase()] = w[i];
  }
  return uit;
}

/**
 * Een vervolg aan een eerdere uitkomst vastmaken: alles van `oud` vóór `vanaf`, daarna `nieuw`
 * (dat bij 0 begint) verschoven naar `vanaf`. Vectoren die maar in één van de twee staan, worden
 * aan de andere kant met 0 aangevuld.
 * @param {{tijd: number[], vectoren: Record<string, number[]>}} oud
 * @param {{tijd: number[], vectoren: Record<string, number[]>}} nieuw
 * @param {number} vanaf
 */
export function plakVast(oud, nieuw, vanaf) {
  let n = 0;
  while (n < oud.tijd.length && oud.tijd[n] < vanaf - 1e-12) n++;
  const tijd = [...oud.tijd.slice(0, n), ...nieuw.tijd.map((x) => x + vanaf)];
  /** @type {Record<string, number[]>} */
  const vectoren = {};
  for (const naam of new Set([...Object.keys(oud.vectoren), ...Object.keys(nieuw.vectoren)])) {
    const a = oud.vectoren[naam], b = nieuw.vectoren[naam];
    vectoren[naam] = [...(a ? a.slice(0, n) : Array(n).fill(0)), ...(b || Array(nieuw.tijd.length).fill(0))];
  }
  return { tijd, vectoren };
}

/**
 * De uitkomst van de motor als tijdas met vectoren op naam (kleine letters).
 * @param {{data?: {name: string, values: ArrayLike<number|{real: number}>}[]}} resultaat
 * @returns {{tijd: number[], vectoren: Record<string, number[]>}}
 */
export function leesUitkomst(resultaat) {
  /** @type {Record<string, number[]>} */
  const vectoren = {};
  for (const d of resultaat?.data || []) {
    vectoren[String(d.name).toLowerCase()] = Array.from(d.values, (v) => (typeof v === "number" ? v : Number(/** @type {any} */ (v)?.real ?? 0)));
  }
  const tijd = vectoren.time || [];
  delete vectoren.time;
  return { tijd, vectoren };
}

/**
 * De uitkomst op een gelijkmatige tijdas van `stap` seconden (de motor rekent met wisselende,
 * soms heel kleine stappen: een knipperlicht van drie seconden geeft ruim honderdduizend punten).
 * Per stap de laatste waarde op of vóór dat tijdstip.
 * @param {{tijd: number[], vectoren: Record<string, number[]>}} uitkomst
 * @param {number} stap
 * @param {number} [duur] standaard tot het laatste tijdstip
 * @returns {{tijd: number[], vectoren: Record<string, number[]>}}
 */
export function opVasteStap(uitkomst, stap, duur) {
  const eind = duur ?? uitkomst.tijd[uitkomst.tijd.length - 1] ?? 0;
  const n = Math.max(1, Math.round(eind / stap) + 1);
  const tijd = Array.from({ length: n }, (_, i) => i * stap);
  const index = [];
  let j = 0;
  for (const t of tijd) {
    while (j + 1 < uitkomst.tijd.length && uitkomst.tijd[j + 1] <= t) j++;
    index.push(j);
  }
  /** @type {Record<string, number[]>} */
  const vectoren = {};
  for (const [naam, w] of Object.entries(uitkomst.vectoren)) vectoren[naam] = index.map((i) => w[i] ?? 0);
  return { tijd, vectoren };
}

/**
 * Hoe fel elk zichtbaar onderdeel op elk tijdstip is: 0 (uit) tot 1 (vol), naar de stroom erdoor.
 * @param {{tijd: number[], vectoren: Record<string, number[]>}} uitkomst
 * @param {{id: string, vector: string}[]} zichtbaar
 * @param {{volStroom?: number}} [opties] de stroom waarbij een led vol brandt (standaard 5 mA)
 * @returns {Record<string, number[]>} element-id → sterkte per tijdstip
 */
export function sterkteVan(uitkomst, zichtbaar, { volStroom = 5e-3 } = {}) {
  /** @type {Record<string, number[]>} */
  const uit = {};
  for (const z of zichtbaar) {
    const stroom = uitkomst.vectoren[z.vector.toLowerCase()];
    if (stroom) uit[z.id] = stroom.map((i) => Math.max(0, Math.min(1, i / volStroom)));
  }
  return uit;
}

/**
 * De spanning op een knoop in de tijd; aarde (knoop 0) is overal 0 V. Null als de knoop niet in
 * de uitkomst zit.
 * @param {{tijd: number[], vectoren: Record<string, number[]>}} uitkomst
 * @param {string} knoop
 * @returns {number[]|null}
 */
export function spanningVan(uitkomst, knoop) {
  if (knoop === "0") return uitkomst.tijd.map(() => 0);
  return uitkomst.vectoren[`v(${String(knoop).toLowerCase()})`] || null;
}

/**
 * De index van het laatste tijdstip op of vóór `t` (de tijdas is oplopend, niet gelijkmatig).
 * @param {number[]} tijd
 * @param {number} t
 */
export function indexOpTijd(tijd, t) {
  let lo = 0, hi = tijd.length - 1;
  if (hi < 0 || t <= tijd[0]) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tijd[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
