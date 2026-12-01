// @ts-check
/**
 * centrale — de Studio van een instantie praat met de centrale (plan 2026-11-30 "Centrale server —
 * openen en branchen vanaf elke instantie", stap 4).
 *
 * De eigen API geeft een kort geldig **instantiebewijs** af (`POST /api/centraal/bewijs`, vijf
 * minuten; gebruikers/centraal.go). Daarmee praat de browser rechtstreeks met de centrale: het
 * bewijs gaat mee in de `Authorization`-header, zonder cookies. Op de centrale heet je
 * `naam@instantie`.
 *
 * Dit bestand bewaart het bewijs in het geheugen (nooit in localStorage) en vernieuwt het ruim
 * voor het verloopt. Welke aanroep naar de centrale gaat, beslist projectSync.js.
 */
import { apiBase } from "../../shared/apiBase.js";

/** Zo lang voor het verlopen halen we al een nieuw bewijs. */
export const VERNIEUW_MARGE_MS = 60_000;

/** Fout van de eigen API bij het vragen van toegang of een bewijs. */
export class CentraleFout extends Error {
  /** @param {string} bericht @param {number} status @param {string|null} [reden] */
  constructor(bericht, status, reden = null) {
    super(bericht);
    this.name = "CentraleFout";
    this.status = status;
    this.reden = reden;
  }
}

let omgeving = {
  fetch: (/** @type {any} */ url, /** @type {any} */ opties) => fetch(url, opties),
  nu: () => Date.now(),
  basis: () => apiBase(),
};

/** @type {{bewijs: string, centrale: string, instantie: string, naam: string, geldigTot: number} | null} */
let stand = null;
/** @type {Promise<any> | null} */
let bezig = null;
/** @type {Promise<any> | null} */
let toegangBelofte = null;

/**
 * Is deze instantie aan een centrale gekoppeld, en mag ik erheen? Eén keer per sessie gevraagd
 * (`vers` vraagt opnieuw). Gooit niet: zonder antwoord is het "niet gekoppeld".
 * @returns {Promise<{gekoppeld: boolean, toegestaan: boolean, instantie?: string, centrale?: string, naam_op_centrale?: string, reden?: string}>}
 */
export function centraleToegang({ vers = false } = {}) {
  if (toegangBelofte && !vers) return toegangBelofte;
  const belofte = (async () => {
    try {
      const resp = await omgeving.fetch(`${omgeving.basis()}/api/centraal/toegang`, { credentials: "include" });
      // 404: een API van vóór stap 3. 401: niet ingelogd. Beide: geen centrale voor deze sessie.
      if (!resp.ok) return { gekoppeld: false, toegestaan: false, reden: resp.status === 401 ? "niet_ingelogd" : "onbekend" };
      const json = await resp.json();
      return { ...json, gekoppeld: !!json?.gekoppeld, toegestaan: !!json?.toegestaan };
    } catch {
      return { gekoppeld: false, toegestaan: false, reden: "onbereikbaar" };
    }
  })();
  toegangBelofte = belofte;
  // Een mislukte poging (offline, nog niet ingelogd) niet de hele sessie onthouden.
  belofte.then((t) => {
    if (!t.gekoppeld && toegangBelofte === belofte) toegangBelofte = null;
  });
  return belofte;
}

/** @type {Promise<any> | null} */
let instantiesBelofte = null;

/**
 * De instanties die déze server als centrale vertrouwt (GET /api/centraal/instanties): namen en
 * plafond, zonder sleutels. Voor het beheer op de centrale. Gooit niet; geen centrale of een
 * oudere API = een lege lijst.
 * @returns {Promise<{instanties: Array<{naam: string, plafond: string}>, eigen_url?: string, min_studio?: string, fout?: string}>}
 */
export function centraleInstanties({ vers = false } = {}) {
  if (instantiesBelofte && !vers) return instantiesBelofte;
  const belofte = (async () => {
    try {
      const resp = await omgeving.fetch(`${omgeving.basis()}/api/centraal/instanties`, { credentials: "include" });
      if (!resp.ok) return { instanties: [], onbekend: true };
      const json = await resp.json();
      return { ...json, instanties: Array.isArray(json?.instanties) ? json.instanties : [] };
    } catch {
      return { instanties: [], onbekend: true };
    }
  })();
  instantiesBelofte = belofte;
  // Zonder antwoord (offline, nog niet ingelogd) de volgende keer opnieuw vragen.
  belofte.then((t) => {
    if (t.onbekend && instantiesBelofte === belofte) instantiesBelofte = null;
  });
  return belofte;
}

/** Het bewaarde bewijs is nog bruikbaar (ruim genoeg voor het verloopt). Zuiver op `nu`. */
export function bewijsBruikbaar(s, nu) {
  return !!s && nu < s.geldigTot - VERNIEUW_MARGE_MS;
}

/**
 * Een geldig bewijs, uit het geheugen of vers van de eigen API. Gelijktijdige aanroepen delen
 * één verzoek. `vers` slaat het geheugen over (na een 401 van de centrale).
 * @returns {Promise<{bewijs: string, centrale: string, instantie: string, naam: string}>}
 */
export function centraalBewijs({ vers = false } = {}) {
  if (!vers && bewijsBruikbaar(stand, omgeving.nu())) return Promise.resolve(/** @type {any} */ (stand));
  if (bezig) return bezig;
  bezig = (async () => {
    let resp;
    try {
      resp = await omgeving.fetch(`${omgeving.basis()}/api/centraal/bewijs`, { method: "POST", credentials: "include" });
    } catch (e) {
      throw new CentraleFout(`Geen verbinding met de eigen server; zonder kun je niet naar de centrale (${e?.message || e}).`, 0);
    }
    let json = null;
    try {
      json = await resp.json();
    } catch {
      /* geen JSON */
    }
    if (!resp.ok || !json?.bewijs || !json?.centrale) {
      const bericht =
        json?.error ||
        (resp.status === 401
          ? "Niet ingelogd — log eerst in (rechtsboven); daarna kun je naar de centrale."
          : resp.status === 404
            ? "Deze instantie is niet aan een centrale gekoppeld."
            : `De eigen server gaf geen bewijs voor de centrale (${resp.status}).`);
      throw new CentraleFout(bericht, resp.status, json?.reden || null);
    }
    // De eigen klok telt, niet `verloopt` van de server: een klokverschil met de server mag het
    // vernieuwen niet verschuiven.
    const seconden = Number(json.geldig_seconden) > 0 ? Number(json.geldig_seconden) : 300;
    stand = {
      bewijs: json.bewijs,
      centrale: String(json.centrale).replace(/\/+$/, ""),
      instantie: json.instantie || "",
      naam: json.naam_op_centrale || "",
      geldigTot: omgeving.nu() + seconden * 1000,
    };
    return stand;
  })();
  const klaar = bezig;
  const ruimOp = () => {
    if (bezig === klaar) bezig = null;
  };
  klaar.then(ruimOp, ruimOp);
  return klaar;
}

/** Gooi het bewaarde bewijs weg (de centrale weigerde het, of je logde uit). */
export function vergeetBewijs() {
  stand = null;
}

/** Jouw naam op de centrale volgens het laatste bewijs ("" als er nog geen is). */
export function naamOpCentrale() {
  return stand?.naam || "";
}

/** Voor tests: eigen fetch/klok/basis, en de stand terugzetten. */
export function _configureerVoorTest(patch = {}) {
  omgeving = { ...omgeving, ...patch };
  stand = null;
  bezig = null;
  toegangBelofte = null;
  instantiesBelofte = null;
}
