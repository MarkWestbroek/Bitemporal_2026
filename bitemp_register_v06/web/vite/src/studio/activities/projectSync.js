// @ts-check
/**
 * projectSync — het Studio-project als geheel naar en van de server
 * (plan docs/plans/2026-10-07 Projectsync, stap 1).
 *
 * De server (`/api/studio/projecten`, Go) bewaart per project één JSONB-blob:
 * precies het project-werkbestand dat ook "Exporteer project…" oplevert
 * (formaat "studio-project" v2, met `project: {id, naam}`). Samenwerken is
 * hier "om de beurt": de versieteller van de server voorkomt dat je ongemerkt
 * andermans opslag overschrijft (409 → de Studio vraagt of je wilt overschrijven).
 *
 * Dit bestand bevat alleen zuivere helpers en de API-aanroepen; de koppeling
 * met de stores staat in modellerenActivity.jsx.
 */
import { apiBase } from "../../shared/apiBase.js";
import { clientId } from "../sync/outbox.js";
import { nieuwRuimteId } from "../../diagramcore/model/opslagRuimte.js";
import { centraalBewijs, vergeetBewijs } from "../sync/centrale.js";
import { FetchEventBron } from "../sync/sseStroom.js";

export const PROJECT_FORMAAT = "studio-project";
// v3: zonder tabs/actieveTab en zonder viewports (werkruimte-laag).
// v4 (15-11): elk modelelement en veld van canoniek-uml heeft een uuid (`data.uuid`); de Studio
// vult ontbrekende aan bij het openen en na elke eigen wijziging (studio/uuidAanvulling.js).
export const PROJECT_FORMAAT_VERSIE = 4;
export const STANDAARD_PROJECTNAAM = "Naamloos project";

/** Nieuw project-id: UUID (de server accepteert 8–64 tekens uit [A-Za-z0-9_-]). */
export function nieuwProjectId() {
  return nieuwRuimteId();
}

/** "studio-project-2026-10-07.json" → "studio-project-2026-10-07"; leeg → standaardnaam. */
export function projectNaamUitBestandsnaam(bestandsnaam) {
  const stam = String(bestandsnaam || "")
    .replace(/\.json$/i, "")
    .trim();
  return stam || STANDAARD_PROJECTNAAM;
}

/** Projectnaam → veilige bestandsstam voor de export ("Mijn project!" → "mijn-project"). */
export function bestandsstamVoor(naam) {
  const s = String(naam || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "studio-project";
}

/**
 * Controleer en normaliseer een werkbestand naar het huidige formaat.
 *
 * - v1 (zonder `project`): krijgt een nieuw id en een naam uit de
 *   bestandsnaam (of de standaardnaam);
 * - v2: `project.id`/`project.naam` worden aangevuld als ze ontbreken; de
 *   tabs uit v1/v2 blijven in `data.tabs` staan en dienen als eerste
 *   werkruimte als die lokaal nog niet bestaat;
 * - v3 (2026-10-07): tabs, actieve tab en viewports zitten niet meer in het
 *   werkbestand — dat is werkruimte (per gebruiker), geen project;
 * - v4 (2026-11-15): uuid's op modelelementen en velden. Een v3-bestand laadt gewoon; de
 *   uuid-aanvulling (uuidAanvulling.js) maakt het daarna v4.
 *
 * @param {any} data
 * @param {{bestandsnaam?: string}} [opties]
 * @returns {{ok: true, data: any} | {ok: false, fout: string}}
 */
export function normaliseerProjectData(data, { bestandsnaam = "" } = {}) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, fout: "Dit is geen project-werkbestand (geen JSON-object)." };
  }
  if (data.formaat !== PROJECT_FORMAAT) {
    return { ok: false, fout: `Dit is geen project-werkbestand (formaat '${PROJECT_FORMAAT}' ontbreekt).` };
  }
  const versie = Number(data.versie || 1);
  if (versie > PROJECT_FORMAAT_VERSIE) {
    return { ok: false, fout: `Dit werkbestand is van een nieuwere Studio (formaatversie ${versie}); werk de Studio bij.` };
  }
  const project = data.project && typeof data.project === "object" ? data.project : {};
  const id = typeof project.id === "string" && project.id.trim() ? project.id.trim() : nieuwProjectId();
  const naam =
    typeof project.naam === "string" && project.naam.trim()
      ? project.naam.trim()
      : projectNaamUitBestandsnaam(bestandsnaam);
  return {
    ok: true,
    // soort, versie en gebruikt (plan Sidecar-project §7 stap 4, studio/projectGebruik.js) gaan mee.
    data: {
      ...data,
      versie: PROJECT_FORMAAT_VERSIE,
      project: {
        id,
        naam,
        ...(typeof project.soort === "string" && project.soort ? { soort: project.soort } : {}),
        ...(typeof project.versie === "string" && project.versie ? { versie: project.versie } : {}),
        ...(project.gebruikt && typeof project.gebruikt === "object" ? { gebruikt: project.gebruikt } : {}),
        // Een gegenereerde klantversie (stap 8) en een onderhoudsproject (stap 10).
        ...(project.klant && typeof project.klant === "object" ? { klant: project.klant } : {}),
        ...(typeof project.onderhoudslijn === "string" && /^\d+\.\d+$/.test(project.onderhoudslijn) ? { onderhoudslijn: project.onderhoudslijn } : {}),
      },
    },
  };
}

// ── API ───────────────────────────────────────────────────────────────

/** Fout met HTTP-status en (bij 409) de servermeta, zodat de UI kan kiezen. */
export class ProjectSyncFout extends Error {
  /**
   * @param {string} bericht @param {number} status @param {any} [server]
   * @param {{reden?: string, anderen?: Array<{clientId: string, actor?: string, bron?: string, laatst?: string}>}} [extra]
   *   bij 409: `reden` "versie_verouderd" of "project_in_gebruik" (api 0.20.0), en wie er bezig is
   */
  constructor(bericht, status, server, extra = {}) {
    super(bericht);
    this.name = "ProjectSyncFout";
    this.status = status;
    this.server = server || null;
    this.reden = extra.reden || null;
    this.anderen = Array.isArray(extra.anderen) ? extra.anderen : [];
    /** bij 409 branch_bestaat (afsplitsen): het id van de bestaande branch */
    this.projectId = extra.projectId || null;
    /** bij 409 van …/samenvoegen: de conflicten, of de wijzigingen buiten de map */
    this.conflicten = Array.isArray(extra.conflicten) ? extra.conflicten : [];
    this.buitenMap = Array.isArray(extra.buitenMap) ? extra.buitenMap : [];
    /** bij 409 samenhang (stap 2): verwijzingen die de keuze stuk zou maken, `{kant, fout}` */
    this.samenhang = Array.isArray(extra.samenhang) ? extra.samenhang : [];
  }
}

// ── Eigen server of de centrale (plan 2026-11-30 Centrale server, stap 4) ──
// Een project staat op de eigen server of op de centrale. Het open project draagt dat zelf
// (`project.opCentrale`, modellerenActivity); elke aanroep voor dát project-id gaat dan naar de
// centrale, met een instantiebewijs in plaats van de cookie (studio/sync/centrale.js). Aanroepen
// zonder project-id (de lijst) of voor een ander project kiezen met `opCentrale(() => …)`.

const PROJECT_PAD = /^\/api\/studio\/projecten(?:\/([^/?]+))?(?:[/?]|$)/;

// Versiebewaking (stap 5; middleware/studio_versiebewaking.go): de Studio stuurt haar versie mee
// naar de centrale. Is zij ouder dan de centrale toelaat, dan is alles daar alleen-lezen en zegt
// de centrale in de antwoordheader welke versie nodig is.
export const STUDIO_VERSIE_HEADER = "X-Omnium-Studio";
export const STUDIO_TE_OUD_HEADER = "X-Omnium-Studio-Te-Oud";
/** @type {string} */
let studioVersie = typeof __APP_VERSION__ !== "undefined" ? String(__APP_VERSION__) : "";
/** de versie die de centrale minimaal vraagt, als deze Studio te oud is; anders "" */
let teOudMinimum = "";
/** @type {(info: {minimaal: string, versie: string}) => void} */
let teOudMelder = () => {};

/** De versie die de centrale minimaal vraagt als deze Studio te oud is ("" = niet te oud, of nog onbekend). */
export const studioTeOudVoorCentrale = () => teOudMinimum;
/** Wie het de gebruiker vertelt (modellerenActivity); aangeroepen als het minimum verandert. */
export function zetStudioTeOudMelder(fn) {
  teOudMelder = typeof fn === "function" ? fn : () => {};
}
/** De headers voor een verzoek aan de centrale: het bewijs en de versie van deze Studio. */
export function centraleHeaders(bewijs) {
  return { Authorization: `Bearer ${bewijs}`, ...(studioVersie ? { [STUDIO_VERSIE_HEADER]: studioVersie } : {}) };
}
/** Verwerk het antwoord van de centrale: te oud (met de vereiste versie) of niet. */
function noteerTeOud(resp) {
  const min = resp?.headers?.get?.(STUDIO_TE_OUD_HEADER) || "";
  if (min === teOudMinimum) return;
  teOudMinimum = min;
  if (min) teOudMelder({ minimaal: min, versie: studioVersie });
}
/** Voor tests: de versie van deze Studio zetten en de stand wissen. */
export function _zetStudioVersieVoorTest(versie = "") {
  studioVersie = versie;
  teOudMinimum = "";
}

/** @type {(projectId: string) => boolean} */
let centraalBepaler = () => false;
let forceerCentrale = false;

/** Wie weet of een project-id op de centrale staat (modellerenActivity: het open project). */
export function zetCentraalBepaler(fn) {
  centraalBepaler = typeof fn === "function" ? fn : () => false;
}

/**
 * Voer de API-aanroep in `fn` uit tegen de centrale, bv. `opCentrale(() => lijstProjecten())`.
 * De keuze valt bij het begin van de aanroep, dus `fn` roept de API direct aan (niet na een await).
 * @template T @param {() => T} fn @returns {T}
 */
export function opCentrale(fn) {
  forceerCentrale = true;
  try {
    return fn();
  } finally {
    forceerCentrale = false;
  }
}

/** Zoals `opCentrale`, maar alleen als `centraal` waar is; anders gewoon de eigen server. */
export const opCentraleAls = (centraal, fn) => (centraal ? opCentrale(fn) : fn());

/**
 * Gaat dit pad naar de centrale? Alleen de Studio-projecten kunnen dat: de centrale aanvaardt een
 * bewijs nergens anders. Zuiver op de bepaler en de keuze van `opCentrale`.
 */
export function naarCentrale(pad) {
  const m = PROJECT_PAD.exec(pad);
  if (!m) return false;
  if (forceerCentrale) return true;
  if (!m[1]) return false;
  let id = m[1];
  try {
    id = decodeURIComponent(id);
  } catch {
    /* geen geldige codering: vergelijk letterlijk */
  }
  return !!centraalBepaler(id);
}

async function roep(pad, { methode = "GET", body, headers = {} } = {}) {
  // Vóór de eerste await: `opCentrale` geldt alleen tijdens het begin van de aanroep.
  const centraal = naarCentrale(pad);
  const wie = centraal ? "de centrale" : "de server";
  let resp;
  for (let poging = 0; ; poging++) {
    let basis = apiBase();
    let extra = {};
    if (centraal) {
      let bewijs;
      try {
        bewijs = await centraalBewijs({ vers: poging > 0 });
      } catch (e) {
        throw new ProjectSyncFout(e?.message || String(e), e?.status || 0, null, { reden: e?.reden });
      }
      basis = bewijs.centrale;
      extra = centraleHeaders(bewijs.bewijs);
    }
    const alle = { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers, ...extra };
    try {
      resp = await fetch(`${basis}${pad}`, {
        method: methode,
        // Naar de centrale zonder cookies: daar telt alleen het bewijs.
        credentials: centraal ? "omit" : "include",
        headers: Object.keys(alle).length ? alle : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new ProjectSyncFout(`Geen verbinding met ${wie} (${e?.message || e}).`, 0);
    }
    // De centrale weigert het bewijs (net verlopen, klokverschil): één keer met een vers bewijs.
    if (centraal && resp.status === 401 && poging === 0) {
      vergeetBewijs();
      continue;
    }
    if (centraal) noteerTeOud(resp);
    break;
  }
  if (resp.status === 204) return null;
  let json = null;
  try {
    json = await resp.json();
  } catch {
    /* geen JSON-body */
  }
  if (!resp.ok) {
    const bericht =
      json?.error ||
      (resp.status === 401
        ? centraal
          ? "De centrale aanvaardt je bewijs niet. Vraag de beheerder of deze instantie daar bekend is."
          : "Niet ingelogd — log eerst in (rechtsboven)."
        : resp.status === 403
          ? centraal && teOudMinimum
            ? `Deze Studio is te oud voor de centrale (minimaal ${teOudMinimum} nodig); je kunt daar alleen lezen.`
            : `Geen rechten voor deze actie${centraal ? " op de centrale" : ""}.`
          : `Serverfout ${resp.status}${centraal ? " van de centrale" : ""}.`);
    throw new ProjectSyncFout(bericht, resp.status, json?.server, {
      reden: json?.reden, anderen: json?.anderen, projectId: json?.projectId, conflicten: json?.conflicten, buitenMap: json?.buitenMap, samenhang: json?.samenhang,
    });
  }
  return json;
}

/** @returns {Promise<Array<{id:string,naam:string,eigenaar:string,versie:number,bijgewerkt:string,bijgewerkt_door:string,grootte:number}>>} */
export const lijstProjecten = () => roep("/api/studio/projecten");
/** De projecten op de centrale waar je bij mag (als `naam@instantie`). */
export const lijstCentraleProjecten = () => opCentrale(() => roep("/api/studio/projecten"));

/**
 * Een branch afsplitsen (api 0.23.0): het hele project wordt gekopieerd, `mapId` is de context
 * (herkomst). → 201 meta van de branch. Een 409 `branch_bestaat` (met `projectId`) betekent dat er
 * al een niet-gearchiveerde branch voor die map is.
 */
export const afsplitsen = (id, { naam, mapId = null }) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/afsplitsen`, { methode: "POST", body: { naam, ...(mapId ? { mapId } : {}) } });

/** Volledig record, incl. `inhoud` (het werkbestand) en `herkomst` (null, of de herkomst van een branch). */
export const haalProjectOp = (id) => roep(`/api/studio/projecten/${encodeURIComponent(id)}`);

/**
 * Verschil van een afgeleid project (branch) met MAIN (09-11, branch stap 1). De API haalt basis,
 * branch en MAIN op en laat de render-sidecar vergelijken (POST /vergelijk). 404 = geen branch.
 * @returns {Promise<{verschillen: Array<any>, telling: Record<string, number>, scope: string[], meldingen: Array<any>,
 *                    main?: {laatsteVolgnummer: number}, tak?: {laatsteVolgnummer: number}}>}
 */
export const vergelijkMetMain = (id) => roep(`/api/studio/projecten/${encodeURIComponent(id)}/vergelijk`);

/**
 * Branch terugmergen (14-11): naar MAIN, daarna haalt de branch MAIN op. Stap 1 zonder `keuze`:
 * alles mee. Stap 2 met `keuze` (sleutel → bool): alleen het gekozene; wat niet gekozen is blijft
 * in de branch. → `{main: {ops}, tak: {ops}, basisVolgnummer, telling, opgelost}`. 409 met `reden`
 * "conflicten" (`conflicten`, alleen zonder keuze), "samenhang" (`samenhang`), "buiten_map"
 * (`buitenMap`; opnieuw met `ookBuitenMap`) of "volgnummer_verschoven" (opnieuw vergelijken).
 */
export const samenvoegenMetMain = (id, { ookBuitenMap = false, keuze = null } = {}) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/samenvoegen`, { methode: "POST", body: { ookBuitenMap, ...(keuze ? { keuze } : {}) } });

// ── De centrale plek (plan Sidecar-project §8, stap 5; handlers/studio_centraal.go) ──

/**
 * Een versie van het profielen- of weergaveproject uitbrengen (beheerder, op de centrale). `inhoud`
 * is het werkbestand, `totVolgnummer` het laatste volgnummer dat het bevat. → 201 de uitgave. 409
 * met `reden` achterstand | versie_niet_hoger | ander_project | spiegel.
 */
export const brengVersieUit = (id, { versie, inhoud, totVolgnummer, notitie = "", ouders = null, index = null }) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/uitbrengen`, {
    methode: "POST",
    // `index`: bij een modelproject (fase 4 van Gebruikte projecten) de index van de uitgave.
    body: { versie, inhoud, totVolgnummer, notitie, ...(ouders?.length ? { ouders } : {}), ...(index ? { index } : {}) },
  });

// ── Uitgebrachte versies van een modelproject (plan Gebruikte projecten §16, afgestemd met
// BACKEND 11-12). Een lijn is een vast id (bij de eerste uitgave het id van het project). ──

const modelPad = (lijn, versie = null) => `/api/studio/centraal/model/${encodeURIComponent(lijn)}${versie ? `/${encodeURIComponent(versie)}` : ""}`;

/** De versies van een lijn: `{lijn, naam, versies: [{versie, ouders, notitie, uitgebracht}]}`. 404 = geen lijn of geen leesrecht. */
export const modelVersies = (lijn) => nieuweRoute(modelPad(lijn), "uitgebrachte versies van een project");

/**
 * Een uitgebrachte versie in zijn geheel: `{versie, inhoud, index, lijnNaam, …}`; `inhoud` is het
 * werkbestand van het project zoals het werd uitgebracht. Voor wat de index niet heeft, zoals de
 * inhoud van een diagram (alleen-lezen openen, 12-12).
 */
export const modelUitgave = (lijn, versie) => roep(modelPad(lijn, versie));

/** De index van een uitgebrachte versie (`docs/api/studio-uitgave-index.schema.json`). */
export const modelIndex = (lijn, versie) => roep(`${modelPad(lijn, versie)}/index`);

/** Hooguit zoveel ids per verzoek om elementen (afspraak met BACKEND). */
export const MAX_IDS_PER_VERZOEK = 500;

/**
 * Elementen op id uit een uitgebrachte versie: `ids` als "<profielId>::<id>". Splitst in
 * verzoeken van hooguit 500. → `{"<profielId>::<id>": element}`; onbekende ids ontbreken.
 */
export async function modelElementen(lijn, versie, ids) {
  const uit = {};
  for (let i = 0; i < ids.length; i += MAX_IDS_PER_VERZOEK) {
    const r = await roep(`${modelPad(lijn, versie)}/elementen`, { methode: "POST", body: { ids: ids.slice(i, i + MAX_IDS_PER_VERZOEK) } });
    Object.assign(uit, r?.elementen || {});
  }
  return uit;
}

/**
 * Een 404 op een route die de API pas sinds kort heeft: de API is ouder dan deze Studio. Een
 * leesbare melding in plaats van "Serverfout 404" (Mark 23-11, tegen een oude lokale API).
 */
async function nieuweRoute(pad, wat) {
  try {
    return await roep(pad);
  } catch (e) {
    if (e?.status === 404 && !e?.reden) {
      throw new ProjectSyncFout(`De API achter deze Studio kent ${wat} nog niet (${pad} geeft 404): ze is ouder dan deze Studio. Start de API van dezelfde versie.`, 404);
    }
    throw e;
  }
}

/** De uitgebrachte versies (zonder inhoud): `{centrale, fout?, versies: [{soort, versie, ouders, hier, …}]}`. */
export const centraleVersies = () => nieuweRoute("/api/studio/centraal", "de centrale plek");

/** Eén uitgebrachte versie met `inhoud` (het werkbestand); een spiegel haalt hem bij de centrale. */
export const haalCentraleVersie = (soort, versie) =>
  roep(`/api/studio/centraal/${encodeURIComponent(soort)}/${encodeURIComponent(versie)}`);

/**
 * Klantaanpassingen (stap 8, handlers/studio_klantaanpassing.go): de delta van een klant op een
 * uitgebrachte versie. Vastleggen = een nieuwe, onveranderlijke versie (beheerder). 409 met reden
 * versie_niet_hoger; 404 als de basisversie hier niet staat.
 */
export const legKlantAanpassingVast = ({ klant, soort, versie, basisVersie, delta, notitie = "" }) =>
  roep("/api/studio/klantaanpassingen", { methode: "POST", body: { klant, soort, versie, basisVersie, delta, notitie } });

/** Alle klantaanpassingen, zonder delta: `{aanpassingen: [{klant, soort, versie, basisVersie, eenheden, ouders, …}]}`. */
export const klantAanpassingen = () => nieuweRoute("/api/studio/klantaanpassingen", "klantaanpassingen");

/** Eén klantaanpassing met `delta`. */
export const haalKlantAanpassing = (klant, soort, versie) =>
  roep(`/api/studio/klantaanpassingen/${encodeURIComponent(klant)}/${encodeURIComponent(soort)}/${encodeURIComponent(versie)}`);

/** Aanmaken (versie 1). 409 als het id al bestaat. */
export const maakProjectAan = ({ id, naam, inhoud }) =>
  roep("/api/studio/projecten", { methode: "POST", body: { id, naam, inhoud } });

/** Opslaan met versiecontrole. 409 (met `server`-meta) als de server verder is; 404 als het daar niet (meer) staat. */
export const slaProjectOp = (id, { naam, inhoud, versie, tot_volgnummer }) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}`, {
    methode: "PUT",
    // tot_volgnummer = snapshot-grens (compactie): zonder dit veld bleef de grens 0 en
    // speelde een client na het ophalen álle operaties nogmaals af (gemeld 2026-10-08).
    // clientId (06-11, api 0.20.0): de server weigert een PUT zolang een ándere client in het
    // project bezig is (409 "project_in_gebruik", besluit Mark); zo telt deze tab niet mee. Een
    // oudere server negeert veld en header.
    body: { naam, inhoud, versie, clientId, ...(tot_volgnummer != null ? { tot_volgnummer } : {}) },
    headers: { "X-Omnium-Client": clientId },
  });

/** Verwijderen (eigenaar of beheerder). */
export const verwijderProject = (id) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}`, { methode: "DELETE" });

// ── Toegang per project ("alles dicht tenzij", plan 2026-10-12 §5) ────
// De lijst en het ophalen geven per project `recht`: lezen, schrijven of beheren.

/** → {project_id, eigenaar, toegang: [{subject, recht, aangemaakt, aangemaakt_door}]} (beheren). */
export const haalToegangOp = (id) => roep(`/api/studio/projecten/${encodeURIComponent(id)}/toegang`);

/** Rijen schoonmaken voor de PUT: trimmen, lege weg, dubbele subjecten: de laatste telt. */
export function toegangVoorOpslaan(rijen) {
  const perSubject = new Map();
  for (const r of rijen || []) {
    const subject = String(r?.subject || "").trim();
    if (!subject) continue;
    perSubject.set(subject, { subject, recht: r.recht === "schrijven" ? "schrijven" : "lezen" });
  }
  return [...perSubject.values()];
}

/** Vervangt alle rijen: [{subject: gebruikersnaam | "*", recht: "lezen" | "schrijven"}] (beheren). */
/**
 * De toegangsrijen van een project met het recht van één gebruiker aangepast (gebruikersbeheer →
 * Projecten…, 16-11). `recht` = "lezen" | "schrijven" | "" (geen rij: geen toegang, tenzij via "*",
 * eigenaarschap of de beheerdersrol). De overige rijen blijven staan.
 * @param {{subject: string, recht: string}[]} rijen
 * @param {string} subject
 * @param {string} recht
 */
export function metRechtVoor(rijen, subject, recht) {
  const zonder = (rijen || []).filter((r) => r.subject !== subject);
  return toegangVoorOpslaan(recht ? [...zonder, { subject, recht }] : zonder);
}

export const zetToegang = (id, toegang) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/toegang`, { methode: "PUT", body: { toegang } });

// ── Operatielog (stap 2, onderdeel 3/4) ───────────────────────────────

/**
 * Batch naar het operatielog. → {van, tot, laatsteLokaalNr, tijd, actor, namens?, via?}; 404 als
 * het project er niet is. `via` (Stempel, 12-12-2026): het werktuig van de hele batch.
 */
export const stuurOps = (id, { clientId, ops, via }) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/ops`, { methode: "POST", body: { clientId, ops, ...(via ? { via } : {}) } });

/**
 * Operaties ná `vanaf`. → {ops: [{volgnummer, clientId, actor, namens?, store, op, args, …}], laatste, meer}
 * `namens` (api 0.24.0): voor wie de actor het deed (bv. de werkplaats namens een gebruiker);
 * een historie-weergave toont dan "actor namens X".
 */
export const haalOpsOp = (id, vanaf = 0, limiet = 1000) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/ops?vanaf=${Number(vanaf) || 0}&limiet=${limiet}`);

/** Studio-instellingen van de instantie (admin, via omgevingsvariabelen): {poll_ms}. */
export const haalStudioInstellingenOp = () => roep("/api/studio/instellingen");

const eventsPad = (id, vanaf = 0, clientId = "") =>
  `/api/studio/projecten/${encodeURIComponent(id)}/events?vanaf=${Number(vanaf) || 0}` +
  (clientId ? `&client=${encodeURIComponent(clientId)}` : "");

/** URL van het SSE-kanaal (EventSource met withCredentials; Last-Event-ID regelt de browser). */
export const eventsUrl = (id, vanaf = 0, clientId = "") => `${apiBase()}${eventsPad(id, vanaf, clientId)}`;

/**
 * Het live kanaal van een project op de centrale, of null voor een project op de eigen server
 * (dan gebruikt de verzender een gewone EventSource). EventSource kan geen Authorization-header
 * sturen, dus lezen we het kanaal met fetch (sync/sseStroom.js). Elke (her)verbinding vraagt een
 * geldig bewijs en begint bij het volgnummer van dat moment.
 * @param {string} id @param {() => number} vanaf @param {string} [clientId]
 */
export function centraleEventBron(id, vanaf, clientId = "") {
  if (!naarCentrale(eventsPad(id))) return null;
  return new FetchEventBron(async ({ vers }) => {
    const bewijs = await centraalBewijs({ vers });
    return { url: `${bewijs.centrale}${eventsPad(id, vanaf(), clientId)}`, headers: centraleHeaders(bewijs.bewijs) };
  });
}

// ── EA-import via de server (onderzoeksdoc 2026-10-07 §7.6–7.8) ──────
// De server biedt repo's en bestanden aan; de Studio kiest alleen daaruit.
/** → {repos: [{naam, branch, commit, wijzigingen}], pull, ingericht}. */
export const eaImportRepos = () => roep("/api/studio/ea-import/repos");
/** → [{pad, grootte, gewijzigd}] — de .qea/.qeax in die repo, nieuwste eerst. */
export const eaImportBestanden = (repo) => roep(`/api/studio/ea-import/repos/${encodeURIComponent(repo)}/bestanden`);
/** → [{id, pad}] — de pakketten in dat EA-bestand. */
export const eaImportPakketten = (repo, bestand) =>
  roep(`/api/studio/ea-import/repos/${encodeURIComponent(repo)}/pakketten?bestand=${encodeURIComponent(bestand)}`);
/** Taak starten → {taak, status}; 409 als er al een loopt, 501 als het niet is ingericht. */
export const startEaImport = (id, { repo, bestand, pakket, map = "", pull = false, verdwenenVerwijderen = false, droog = false }) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/ea-import`, { methode: "POST", body: { repo, bestand, pakket, map, pull, verdwenenVerwijderen, droog } });
/** Stand van een taak (zonder taak-id: de laatste van dit project) → {id, status, verslag?, fout?, log?, branch?, commit?}. */
export const eaImportTaak = (id, taak = "") =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/ea-import${taak ? `/${encodeURIComponent(taak)}` : ""}`);

// ── Werkruimte (tabs, open mappen) per gebruiker per project ──────────
/** → {inhoud, bijgewerkt}; 404 als er nog geen is. */
export const haalWerkruimteOp = (id) => roep(`/api/studio/projecten/${encodeURIComponent(id)}/werkruimte`);
/** Laatste schrijver wint op `bijgewerkt` (ISO). → {bijgewerkt, overgenomen} */
export const slaWerkruimteOp = (id, { inhoud, bijgewerkt }) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/werkruimte`, { methode: "PUT", body: { inhoud, bijgewerkt } });

// Gedeelde plaatjes (handlers/studio_beeld_handler.go): een diagram als PNG op een onraadbaar
// adres voor Confluence en wiki's. Zie studio/gedeeldeBeelden.js.
/** @param {{profiel_id:string, diagram_id:string, diagram_naam?:string, soort:"momentopname"|"actueel", png:string, breedte?:number, hoogte?:number, alleen_bijwerken?:boolean}} invoer */
export const deelBeeld = (id, invoer) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/beelden`, { methode: "POST", body: invoer });
export const lijstBeelden = (id) => roep(`/api/studio/projecten/${encodeURIComponent(id)}/beelden`);
export const trekBeeldIn = (id, token) =>
  roep(`/api/studio/projecten/${encodeURIComponent(id)}/beelden/${encodeURIComponent(token)}`, { methode: "DELETE" });
