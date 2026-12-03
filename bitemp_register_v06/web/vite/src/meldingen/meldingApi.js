// @ts-check
/**
 * meldingApi — bugs, wensen en vragen melden (plan docs/plans/meldingen/; Go: package
 * meldingen). Gedeeld door de Studio (Help → Melden…, F8, Alt+M, rechtsklik) en de losse pagina
 * melden.html (voor als de Studio hangt).
 */
import { apiBase } from "../shared/apiBase.js";

export const SOORTEN = [
  { waarde: "bug", label: "Bug", uitleg: "iets werkt niet zoals het hoort" },
  { waarde: "wens", label: "Wens", uitleg: "iets dat je graag zou willen" },
  { waarde: "vraag", label: "Vraag", uitleg: "je weet niet hoe iets moet" },
  { waarde: "compliment", label: "Compliment", uitleg: "iets werkt fijn (melding #4)" },
];
export const STATUSSEN = ["nieuw", "in_behandeling", "opgelost", "afgewezen", "dubbel"];
/**
 * "Klaar om op te pakken" (HELP-5, Mark 16-10): uitgezocht en duidelijk, nog niet in behandeling.
 * De status hoort in de enum Meldingstatus van het domein `meldingen` (codegen, dus een
 * api-release). De Studio biedt hem pas aan als de server hem noemt (`statussen` in de lijst).
 */
export const STATUS_KLAAR = "klaar";
/** Alle statussen die de Studio kan tonen, in de volgorde van het werk. */
export const STATUS_VOLGORDE = ["nieuw", STATUS_KLAAR, "in_behandeling", "opgelost", "afgewezen", "dubbel"];
export const STATUS_LABEL = { nieuw: "nieuw", [STATUS_KLAAR]: "klaar om op te pakken", in_behandeling: "in behandeling", opgelost: "opgelost", afgewezen: "afgewezen", dubbel: "dubbel" };
export const PRIORITEITEN = ["laag", "normaal", "hoog"];
export const MAX_BIJLAGE = 10 * 1024 * 1024;
export const BIJLAGE_TYPEN = ["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf", "text/plain"];

async function roep(pad, opties = {}) {
  const res = await fetch(`${apiBase()}${pad}`, { credentials: "include", ...opties });
  if (res.status === 204) return null;
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || (res.status === 401 ? "Log eerst in." : `Serverfout ${res.status}.`));
  return d;
}
const json = (methode, body) => ({ method: methode, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const maakMelding = (melding) => roep("/api/meldingen", json("POST", melding));
export const lijstMeldingen = () => roep("/api/meldingen");
export const haalMeldingOp = (id) => roep(`/api/meldingen/${id}`);
export const reageer = (id, tekst) => roep(`/api/meldingen/${id}/reacties`, json("POST", { tekst }));
export const behandel = (id, wijziging) => roep(`/api/meldingen/${id}/behandeling`, json("PUT", wijziging));
export const bestandUrl = (bestand) => `${apiBase()}/api/meldingen/bestanden/${encodeURIComponent(bestand)}`;

/** Eén bijlage (File of Blob) uploaden. */
export function uploadBijlage(id, bestand, omschrijving = "") {
  const fd = new FormData();
  fd.append("bestand", bestand, bestand.name || "schermafbeelding.png");
  if (omschrijving) fd.append("omschrijving", omschrijving);
  return roep(`/api/meldingen/${id}/bijlagen`, { method: "POST", body: fd });
}

/** Controle vóór het versturen: lege string = goed. */
export function controleerMelding({ soort, titel }) {
  if (!SOORTEN.some((s) => s.waarde === soort)) return "Kies bug, wens, vraag of compliment.";
  if (!String(titel || "").trim()) return "Geef een titel: in één regel wat er misging of wat je wilt.";
  if (String(titel).trim().length > 255) return "De titel is te lang (max 255 tekens).";
  return "";
}

/** Een bijlage die we niet kunnen versturen: reden, of "" als hij goed is. */
export function bijlageProbleem(bestand) {
  if (!bestand) return "Geen bestand.";
  if (bestand.size > MAX_BIJLAGE) return `${bestand.name || "Bestand"} is groter dan 10 MB.`;
  if (bestand.type && !BIJLAGE_TYPEN.includes(bestand.type)) return `${bestand.name || "Bestand"}: alleen afbeeldingen, pdf of tekst.`;
  return "";
}

/** Korte omschrijving van browser en venster, zonder de hele user-agent. */
export function browserOmschrijving(nav = globalThis.navigator, win = globalThis.window) {
  const ua = String(nav?.userAgent || "");
  // Volgorde telt: Edge en Opera noemen zich ook Chrome, Chrome noemt zich ook Safari.
  let m = [];
  for (const b of ["Edg", "OPR", "Firefox", "Chrome", "Safari"]) {
    const t = ua.match(new RegExp(`${b}\\/(\\d+)`));
    if (t) { m = [t[0], b, t[1]]; break; }
  }
  const naam = { Edg: "Edge", OPR: "Opera" }[m[1]] || m[1] || "onbekende browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  const maat = win ? `${win.innerWidth}×${win.innerHeight}` : "";
  return [naam + (m[2] ? ` ${m[2]}` : ""), os, maat].filter(Boolean).join(", ");
}

/** Kader uit twee punten: altijd positieve breedte/hoogte, binnen het venster. */
export function normaliseerKader(a, b, venster) {
  const x = Math.max(0, Math.min(a.x, b.x));
  const y = Math.max(0, Math.min(a.y, b.y));
  const r = Math.min(venster.w, Math.max(a.x, b.x));
  const o = Math.min(venster.h, Math.max(a.y, b.y));
  return { x, y, w: Math.max(0, r - x), h: Math.max(0, o - y) };
}

/**
 * Een leesbare "plek" voor wat onder een punt ligt: de dichtstbijzijnde benoemde onderdelen,
 * van buiten naar binnen ("Eigenschappen › Relaties › knop van diagram").
 */
/** Leesbare namen voor de vaste ankers van de Studio (data-tour). */
const ANKER_NAMEN = {
  activiteiten: "activiteitenbalk", "paneel-left": "linkerpaneel", "paneel-right": "eigenschappen",
  "nieuw-diagram": "nieuw diagram", "menu-help": "menu Help",
};

export function plekVan(el) {
  const delen = [];
  for (let n = el; n && n.nodeType === 1 && delen.length < 5; n = n.parentElement) {
    const tour = n.getAttribute?.("data-tour");
    const naam =
      n.getAttribute?.("aria-label") ||
      (tour ? ANKER_NAMEN[tour] || tour.replace(/^menu-/, "menu ") : "") ||
      n.getAttribute?.("data-testid") ||
      (n.tagName === "BUTTON" ? `knop ${String(n.textContent || "").trim().slice(0, 40)}` : "") ||
      (n.classList?.contains("react-flow__node") ? `element ${n.getAttribute("data-id")}` : "");
    if (naam && !delen.includes(naam)) delen.unshift(naam);
  }
  return delen.join(" › ");
}

// ── Het overzicht (HELP-5): filteren, sorteren, tellen ───────────────────────────────────────

/** Is deze melding afgerond (opgelost, afgewezen of dubbel)? */
export const isAfgerond = (m) => ["opgelost", "afgewezen", "dubbel"].includes(m?.status);

/** De statussen die de server kent (uit de lijst), in de volgorde van het werk; anders de vaste. */
export function statussenVan(stand) {
  const vanServer = Array.isArray(stand?.statussen) ? stand.statussen.filter((s) => typeof s === "string") : null;
  if (!vanServer?.length) return STATUSSEN;
  return [...vanServer].sort((a, b) => rang(STATUS_VOLGORDE, a) - rang(STATUS_VOLGORDE, b));
}

const rang = (lijst, waarde) => {
  const i = lijst.indexOf(waarde);
  return i < 0 ? lijst.length : i;
};
const PRIO_VOLGORDE = ["hoog", "normaal", "laag"];

/** Kolommen waarop het overzicht sorteert, met de richting waarmee een eerste klik begint. */
export const SORTEERBAAR = { gemeld: "af", prioriteit: "op", status: "op", soort: "op", titel: "op", melder: "op", behandelaar: "op", id: "af" };

const SLEUTEL = {
  gemeld: (m) => m.gemeld_op || "",
  prioriteit: (m) => rang(PRIO_VOLGORDE, m.prioriteit || ""),
  status: (m) => rang(STATUS_VOLGORDE, m.status),
  soort: (m) => m.soort || "",
  titel: (m) => String(m.titel || "").toLowerCase(),
  melder: (m) => String(m.melder || "").toLowerCase(),
  behandelaar: (m) => String(m.behandelaar || "").toLowerCase(),
  id: (m) => Number(m.id) || 0,
};

/**
 * De meldingen voor het overzicht. `status`: "open" (niet afgerond), "alle" of één status;
 * `soort`: "" of één soort; `zoek`: tekst in titel, beschrijving, melder of nummer.
 * Bij gelijke sleutel staat de nieuwste melding bovenaan.
 * @param {any[]} meldingen
 * @param {{status?: string, soort?: string, zoek?: string, sorteer?: string, richting?: "op"|"af"}} [keuze]
 */
export function filterEnSorteer(meldingen, { status = "open", soort = "", zoek = "", sorteer = "gemeld", richting } = {}) {
  const naald = String(zoek || "").trim().toLowerCase();
  const sleutel = SLEUTEL[sorteer] || SLEUTEL.gemeld;
  const teken = (richting || SORTEERBAAR[sorteer] || "af") === "af" ? -1 : 1;
  return (meldingen || [])
    .filter((m) => (status === "alle" ? true : status === "open" ? !isAfgerond(m) : m.status === status))
    .filter((m) => !soort || m.soort === soort)
    .filter((m) => !naald || [m.titel, m.beschrijving, m.melder, m.behandelaar, `#${m.id}`].some((v) => String(v || "").toLowerCase().includes(naald)))
    .sort((a, b) => {
      const x = sleutel(a), y = sleutel(b);
      if (x < y) return -teken;
      if (x > y) return teken;
      return String(b.gemeld_op || "").localeCompare(String(a.gemeld_op || "")) || (Number(b.id) || 0) - (Number(a.id) || 0);
    });
}

/** Aantallen per status, plus `open` (niet afgerond) en `alle`. */
export function telMeldingen(meldingen) {
  const uit = { open: 0, alle: 0 };
  for (const m of meldingen || []) {
    uit.alle += 1;
    if (!isAfgerond(m)) uit.open += 1;
    uit[m.status] = (uit[m.status] || 0) + 1;
  }
  return uit;
}

/** Laat de rest van de Studio weten dat er iets aan de meldingen veranderde (de badge telt opnieuw). */
export const MELDINGEN_GEWIJZIGD = "omnium:meldingen-gewijzigd";
export function meldGewijzigd() {
  try {
    globalThis.window?.dispatchEvent(new Event(MELDINGEN_GEWIJZIGD));
  } catch {
    /* geen venster (tests) */
  }
}
