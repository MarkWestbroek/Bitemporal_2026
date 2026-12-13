// @ts-check
/**
 * simulatieOpslag — een simulatierun bewaren in het register (domein `simulatie`; plan
 * "Simulaties bewaren in het register", API_REFERENCE §16). De aanroepen naar de API, en het
 * samenstellen van één registratie uit een run en zijn modeldelen:
 *
 *   1. elk bestand uploaden (dezelfde inhoud geeft hetzelfde id);
 *   2. per modeldeel op zijn hash zoeken of het er al is; zo ja, hergebruiken;
 *   3. de run met zijn nieuwe modeldelen in één registratie opvoeren.
 *
 * De recordvorm zelf staat in `simulatie/runRecord.js` en is voor elke soort run gelijk.
 */
import { apiBase } from "../shared/apiBase.js";
import { jcs } from "../transformatie/jcs.js";
import { runRegistratie, runIdUit } from "../simulatie/runRecord.js";

/** sha256 als hex over een tekst of bytes (SubtleCrypto). */
export async function sha256Hex(inhoud) {
  const bytes = typeof inhoud === "string" ? new TextEncoder().encode(inhoud) : inhoud;
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function vraag(pad, opties = {}) {
  const res = await fetch(`${apiBase()}${pad}`, { credentials: "include", ...opties });
  return res;
}
const fout = async (res, wat) => {
  let detail = "";
  try {
    const j = await res.clone().json();
    detail = j?.detail || j?.error || j?.melding || JSON.stringify(j).slice(0, 300);
  } catch {
    detail = (await res.text().catch(() => "")).slice(0, 300);
  }
  return new Error(`${wat} lukte niet (${res.status})${detail ? `: ${detail}` : ""}`);
};

/**
 * Een bestand bewaren; dezelfde inhoud geeft hetzelfde id.
 * @param {string} naam
 * @param {string} tekst
 * @param {string} [mediatype]
 * @returns {Promise<{id: string, hash: string, grootte: number}>}
 */
export async function bewaarBestand(naam, tekst, mediatype = "text/plain") {
  const blob = new Blob([tekst], { type: mediatype });
  const form = new FormData();
  form.append("bestand", blob, naam);
  form.append("naam", naam);
  const res = await vraag("/api/simulatie/bestanden", { method: "POST", body: form });
  if (!res.ok) throw await fout(res, `Het bestand ${naam} bewaren`);
  const j = await res.json();
  return { id: String(j.id), hash: j.hash, grootte: j.grootte ?? blob.size };
}

/** Het id van het modeldeel met deze hash, of null als het er nog niet is. */
export async function modeldeelOpHash(hash) {
  const res = await vraag(`/api/simulatie/modeldelen/hash/${encodeURIComponent(hash)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw await fout(res, "Het zoeken van een modeldeel");
  return (await res.json()).id ?? null;
}

/** Wie er is ingelogd: {gebruikerId, gebruikersnaam}, of null zonder bekende gebruiker. */
export async function ingelogdeGebruiker() {
  const res = await vraag("/api/auth/me");
  if (!res.ok) return null;
  const j = await res.json();
  const gebruikerId = j.gebruiker_id ?? null;
  const gebruikersnaam = j.gebruikersnaam || j.username || "";
  return gebruikerId != null && gebruikersnaam ? { gebruikerId, gebruikersnaam } : null;
}

/**
 * Bewaar een run. Elk modeldeel komt met zijn `subject` (het stuk model of de tekst waar de run
 * op draaide): een object wordt als JCS gehasht en als JSON bewaard, een tekst zoals ze is.
 * @param {Omit<import("../simulatie/runRecord.js").Run, "modeldelen"|"bestanden"|"uitgevoerdDoor">} run
 * @param {{modeldelen: {rol: import("../simulatie/runRecord.js").ModeldeelRol, naam: string, onderwerp: string, herkomst?: string, versienummer?: string, subject: unknown}[],
 *   bestanden?: {soort: string, naam: string, tekst: string, mediatype?: string}[]}} erbij
 * @returns {Promise<{runId: number|null, nieuweModeldelen: number, hergebruikt: number, bestanden: number}>}
 */
export async function bewaarRun(run, { modeldelen, bestanden = [] }) {
  const bewaardeBestanden = [];
  for (const b of bestanden) {
    const f = await bewaarBestand(b.naam, b.tekst, b.mediatype);
    bewaardeBestanden.push({ soort: b.soort, naam: b.naam, hash: f.hash || (await sha256Hex(b.tekst)), grootte: f.grootte, inhoud: f.id });
  }
  /** @type {import("../simulatie/runRecord.js").Modeldeel[]} */
  const delen = [];
  let hergebruikt = 0;
  for (const m of modeldelen) {
    const tekst = typeof m.subject === "string" ? m.subject : jcs(m.subject);
    const hash = await sha256Hex(tekst);
    const bestaandId = await modeldeelOpHash(hash);
    const deel = { rol: m.rol, naam: m.naam, hash, onderwerp: m.onderwerp, herkomst: m.herkomst, versienummer: m.versienummer };
    if (bestaandId != null) {
      hergebruikt++;
      delen.push({ ...deel, bestaandId });
    } else {
      // De momentopname gaat alleen mee bij een stand die het register nog niet kent.
      const f = await bewaarBestand(`${m.rol}-${hash.slice(0, 12)}.${typeof m.subject === "string" ? "txt" : "json"}`, tekst, typeof m.subject === "string" ? "text/plain" : "application/json");
      delen.push({ ...deel, inhoud: f.id });
    }
  }
  const uitgevoerdDoor = (await ingelogdeGebruiker()) || undefined;
  const body = runRegistratie({ ...run, modeldelen: delen, bestanden: bewaardeBestanden, uitgevoerdDoor });
  const res = await vraag("/registratie/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw await fout(res, "De run bewaren");
  const antwoord = await res.json().catch(() => ({}));
  return { runId: runIdUit(antwoord), nieuweModeldelen: delen.length - hergebruikt, hergebruikt, bestanden: bewaardeBestanden.length };
}
