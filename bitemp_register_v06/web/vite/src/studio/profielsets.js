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
 * gebruikersnaam; de voorinstelling door de beheerder op de server is stap 3 en 4 van het plan.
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
  { id: "architectuur", naam: "Architectuur", uitleg: "samenhang, eisen en techniek", talen: ["archimate05", "requirements05", "componentDeployment05", "business05"] },
  { id: "inrichten", naam: "Inrichten", uitleg: "e-diensten: formulieren, processen en simulatie", talen: ["formulierdiagram", "simulatiemodel05", "bpmnMotor05", "dmnDrd05"] },
  { id: "umlUitgebreid", naam: "UML uitgebreid", uitleg: "de minder gebruikte UML- en SysML-diagrammen", talen: ["communication05", "compositeStructure05", "sysml05"] },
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
