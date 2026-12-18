// @ts-check
/**
 * profielsets — welke talen (M2-profielen) de Studio een gebruiker **aanbiedt** (plan 2026-12-02
 * "Profielsets — een voorinstelling van talen per gebruiker", besluiten Mark 02-12).
 *
 * Een profielset is een naam met een lijst talen. Een gebruiker heeft een keuze: welke sets aan
 * staan, met losse uitzonderingen. Het is een voorinstelling, geen beperking:
 *
 * - **Uitzetten verbergt, het schakelt niets uit.** Een taal die uit staat blijft geladen; trace,
 *   doorklikken, kruisverbanden, simulatie, import en export werken er gewoon mee.
 * - **Je raakt nooit iets kwijt.** Heeft het open project inhoud in een taal die uit staat, dan
 *   blijft die taal zichtbaar (`inGebruik`).
 * - **Zonder keuze verandert er niets**: geen keuze = alle talen.
 *
 * Dit bestand is zuiver (geen React), dus testbaar in node. De keuze staat in localStorage, per
 * gebruikersnaam, en met api 0.38.0 of nieuwer ook bij het account op de server (onderaan).
 */

/**
 * De sets. Een taal mag in meer dan één set staan. Een taal die in geen enkele set staat (een
 * eigen profiel uit de profiel-ontwerper, of een taal die hier nog niet is ingedeeld) valt in
 * *Ontwerper*.
 * @type {Array<{id: string, naam: string, uitleg: string, talen: string[]}>}
 */
export const PROFIELSETS = [
  { id: "gegevens", naam: "Gegevens", uitleg: "informatiemodellen en hun instanties", talen: ["diagram05", "mim05", "puurUml05", "erd05", "object05"] },
  { id: "processen", naam: "Processen en regels", uitleg: "gedrag, beslissingen en scenario's", talen: ["bpmnMotor05", "dmnDrd05", "cmmn05", "activity05", "usecase05", "statemachine05", "sequence05"] },
  { id: "koppelvlakken", naam: "Koppelvlakken", uitleg: "API's, berichten en schema's", talen: ["oas05", "graphql05", "xsd05", "wsdl05", "shacl05"] },
  { id: "toegang", naam: "Toegang", uitleg: "toegangsbeleid", talen: ["toegangsregels", "cedar05"] },
  { id: "architectuur", naam: "Architectuur", uitleg: "samenhang, eisen en techniek", talen: ["archimate05", "archimate4", "requirements05", "adr05", "togaf05", "componentDeployment05", "business05"] },
  { id: "inrichten", naam: "Inrichten", uitleg: "e-diensten: formulieren, processen en simulatie", talen: ["formulierdiagram", "simulatiemodel05", "bpmnMotor05", "dmnDrd05"] },
  { id: "umlUitgebreid", naam: "UML uitgebreid", uitleg: "de minder gebruikte UML- en SysML-diagrammen", talen: ["communication05", "compositeStructure05", "sysml05"] },
  { id: "elektronica", naam: "Elektronica", uitleg: "elektronische schema's en panelen", talen: ["schakeling05", "paneel05"] },
  { id: "ontwerper", naam: "Ontwerper", uitleg: "profielen, weergaven en transformaties ontwerpen", talen: ["m3Profiel05", "weergave05", "transformatie05"] },
];

/** De set voor een taal die nergens is ingedeeld. */
export const RESTSET = "ontwerper";

/** Wat een nieuw account krijgt als de beheerder niets kiest (besluit Mark 02-12). */
export const STANDAARD_SETS = ["gegevens", "processen"];

/**
 * @typedef {{sets: string[], aan: string[], uit: string[]}} Profielkeuze
 * `sets`: de sets die aan staan; `aan`/`uit`: losse talen die daarvan afwijken.
 */

/** De keuze waarmee iemand begint die "alles tonen" uitzet. @returns {Profielkeuze} */
export function standaardKeuze() {
  return { sets: [...STANDAARD_SETS], aan: [], uit: [] };
}

/** De sets waarin een taal staat (nergens ingedeeld = de restset). @param {string} taalId */
export function setsVan(taalId) {
  const sets = PROFIELSETS.filter((s) => s.talen.includes(taalId)).map((s) => s.id);
  return sets.length ? sets : [RESTSET];
}

/**
 * Staat deze taal aan volgens de keuze? Zonder keuze staat alles aan.
 * @param {string} taalId @param {Profielkeuze|null|undefined} keuze
 */
export function staatAan(taalId, keuze) {
  if (!keuze) return true;
  if ((keuze.uit || []).includes(taalId)) return false;
  if ((keuze.aan || []).includes(taalId)) return true;
  const sets = keuze.sets || [];
  return setsVan(taalId).some((s) => sets.includes(s));
}

/**
 * De talen die de Studio aanbiedt op een plek waar je kiest: wat aan staat, plus wat in het open
 * project in gebruik is.
 * @template {{id: string}} P
 * @param {P[]} profielen
 * @param {Profielkeuze|null|undefined} keuze
 * @param {(p: P) => boolean} [inGebruik]
 * @returns {P[]}
 */
export function aangebodenTalen(profielen, keuze, inGebruik = () => false) {
  if (!keuze) return profielen;
  return profielen.filter((p) => staatAan(p.id, keuze) || inGebruik(p));
}

/**
 * Zet een set aan of uit. De losse uitzonderingen op talen van die set vervallen: wie de set
 * omzet, bedoelt de hele set.
 * @param {Profielkeuze} keuze @param {string} setId @param {boolean} aan @returns {Profielkeuze}
 */
export function metSet(keuze, setId, aan) {
  const set = PROFIELSETS.find((s) => s.id === setId);
  const talen = set ? set.talen : [];
  const sets = (keuze.sets || []).filter((s) => s !== setId);
  if (aan) sets.push(setId);
  return {
    sets,
    aan: (keuze.aan || []).filter((t) => !talen.includes(t)),
    uit: (keuze.uit || []).filter((t) => !talen.includes(t)),
  };
}

/**
 * Zet één taal aan of uit. Komt dat overeen met wat de sets al zeggen, dan is er geen
 * uitzondering nodig.
 * @param {Profielkeuze} keuze @param {string} taalId @param {boolean} aan @returns {Profielkeuze}
 */
export function metTaal(keuze, taalId, aan) {
  const kaal = { sets: [...(keuze.sets || [])], aan: (keuze.aan || []).filter((t) => t !== taalId), uit: (keuze.uit || []).filter((t) => t !== taalId) };
  if (staatAan(taalId, kaal) === aan) return kaal;
  return aan ? { ...kaal, aan: [...kaal.aan, taalId] } : { ...kaal, uit: [...kaal.uit, taalId] };
}

/** Een bewaarde waarde als keuze, of null als ze onbruikbaar is. @returns {Profielkeuze|null} */
export function leesKeuze(ruw) {
  if (!ruw || typeof ruw !== "object") return null;
  const lijst = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  return { sets: lijst(ruw.sets), aan: lijst(ruw.aan), uit: lijst(ruw.uit) };
}

// ── De keuze van de gebruiker van deze browser ───────────────────────────────────────────────

const SLEUTEL = "studio05-profielkeuze";
let _gebruiker = "";
/** @type {Profielkeuze|null} */
let _keuze = null;
let _versie = 0;
const _luisteraars = new Set();

const opslag = () => {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
};
const sleutel = (gebruiker) => (gebruiker ? `${SLEUTEL}:${gebruiker}` : SLEUTEL);

function laad() {
  try {
    const ruw = opslag()?.getItem(sleutel(_gebruiker));
    _keuze = ruw ? leesKeuze(JSON.parse(ruw)) : null;
  } catch {
    _keuze = null;
  }
}
laad();

function meld() {
  _versie += 1;
  _luisteraars.forEach((fn) => fn());
}

/** De keuze hoort bij een gebruiker; een andere gebruiker in dezelfde browser heeft een eigen. */
export function zetProfielGebruiker(gebruikersnaam) {
  const naam = String(gebruikersnaam || "");
  if (naam === _gebruiker) return;
  _gebruiker = naam;
  _serverVoorkeuren = null;
  _genomen = undefined;
  laad();
  meld();
}

/** De keuze van de huidige gebruiker; null = alle talen. @returns {Profielkeuze|null} */
export function profielkeuze() {
  return _keuze;
}

/** Bewaar de keuze (null = alle talen). @param {Profielkeuze|null} keuze */
export function zetProfielkeuze(keuze) {
  _keuze = keuze ? leesKeuze(keuze) : null;
  try {
    if (_keuze) opslag()?.setItem(sleutel(_gebruiker), JSON.stringify(_keuze));
    else opslag()?.removeItem(sleutel(_gebruiker));
  } catch {
    /* geen opslag: de keuze geldt tot de pagina sluit */
  }
  stuur();
  meld();
}

/** @param {() => void} fn @returns {() => void} afmelden */
export function abonneerOpProfielkeuze(fn) {
  _luisteraars.add(fn);
  return () => _luisteraars.delete(fn);
}

/** Snapshot voor useSyncExternalStore. */
export function profielkeuzeVersie() {
  return _versie;
}

// ── De keuze bij het account op de server (stap 3 en 4 van het plan; api 0.38.0) ─────────────
//
// De server bewaart per account een vrij object `voorkeuren`; de keuze van talen staat erin als
// `profielkeuze`. Met een api die dat kent is de server de bron (zo kan de beheerder voorinstellen
// en reist de keuze mee naar een ander apparaat); de browser houdt een kopie voor als de server
// niet antwoordt. Met een oudere api (geen `voorkeuren` in de inlogstatus) blijft alles in de
// browser, zoals in stap 1.

/** @type {Record<string, any>|null} het object van de server, of null = de server kent het niet */
let _serverVoorkeuren = null;
/** @type {((voorkeuren: Record<string, any>) => Promise<any>)|null} */
let _zender = null;
/** Het laatst verwerkte antwoord van de server (op identiteit). */
let _genomen;

const VLAG = "studio05-profielkeuze-server";
const vlagSleutel = () => (_gebruiker ? `${VLAG}:${_gebruiker}` : VLAG);

/** Hoe de keuze naar de server gaat (PUT /api/auth/voorkeuren); gezet door beheerZicht.js. */
export function zetVoorkeurenZender(fn) {
  _zender = fn;
}

/** `voorkeuren` met deze keuze erin; de andere sleutels blijven staan. Zuiver. */
export function voorkeurenMetKeuze(voorkeuren, keuze) {
  const { profielkeuze: _weg, ...rest } = voorkeuren && typeof voorkeuren === "object" ? voorkeuren : {};
  const k = keuze ? leesKeuze(keuze) : null;
  return k ? { ...rest, profielkeuze: k } : rest;
}

function stuur() {
  if (!_serverVoorkeuren || !_zender) return;
  _serverVoorkeuren = voorkeurenMetKeuze(_serverVoorkeuren, _keuze);
  // Mislukt het (offline, of naam@instantie op een centrale: 409), dan geldt de keuze in deze browser.
  Promise.resolve()
    .then(() => _zender?.(_serverVoorkeuren || {}))
    .catch(() => {});
}

/**
 * De voorkeuren uit de inlogstatus. `undefined` = een api die ze niet kent: niets doen.
 * Anders is de server de bron, met één uitzondering: wie in deze browser al een keuze had van vóór
 * de server ze bewaarde, en op de server nog niets heeft staan, neemt die keuze één keer mee.
 * @param {Record<string, any>|undefined|null} voorkeuren
 */
export function neemServerVoorkeuren(voorkeuren) {
  // Eén keer per antwoord van de server: de inlogstatus blijft hetzelfde object zolang er niet
  // opnieuw is ingelogd, en mag een keuze van daarna niet terugdraaien.
  if (voorkeuren === _genomen) return;
  _genomen = voorkeuren;
  if (voorkeuren === undefined || voorkeuren === null || typeof voorkeuren !== "object") {
    _serverVoorkeuren = null;
    return;
  }
  _serverVoorkeuren = { ...voorkeuren };
  const vanServer = leesKeuze(voorkeuren.profielkeuze);
  let gezien = false;
  try {
    gezien = opslag()?.getItem(vlagSleutel()) === "1";
    opslag()?.setItem(vlagSleutel(), "1");
  } catch {
    /* geen opslag */
  }
  if (!vanServer && _keuze && !gezien) {
    stuur();
    return;
  }
  const was = JSON.stringify(_keuze);
  _keuze = vanServer;
  try {
    if (_keuze) opslag()?.setItem(sleutel(_gebruiker), JSON.stringify(_keuze));
    else opslag()?.removeItem(sleutel(_gebruiker));
  } catch {
    /* geen opslag */
  }
  if (JSON.stringify(_keuze) !== was) meld();
}

/** Voor tests: de stand terugzetten, met een eigen opslag. */
export function _herstelVoorTest() {
  _gebruiker = "";
  _keuze = null;
  _serverVoorkeuren = null;
  _genomen = undefined;
  _zender = null;
}
