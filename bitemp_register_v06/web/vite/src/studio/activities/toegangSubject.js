// @ts-check
/**
 * toegangSubject — wat voor naam staat er in een toegangsrij van een project?
 *
 * Een rij geldt voor één gebruiker van deze server (`anna`), voor iedereen die hier is ingelogd
 * (`*`), en op een centrale ook voor een gebruiker van een andere instantie (`anna@pf`) of voor
 * die hele instantie (`*@pf`). Zie plan 2026-11-30 "Centrale server" en
 * handlers/studio_project_toegang.go (subjectPatroon). Zuiver.
 */

const INSTANTIE = /^[a-z][a-z0-9-]{1,31}$/;

/**
 * @param {string} subject
 * @param {{gebruikers?: string[] | null, instanties?: string[] | null}} [bekend]
 *   `gebruikers`: de gebruikersnamen van deze server, of null als je die niet mag zien;
 *   `instanties`: de namen van de gekoppelde instanties, of null als onbekend
 * @returns {{soort: "leeg" | "iedereen" | "instantie" | "instantiegebruiker" | "gebruiker",
 *            instantie?: string, naam?: string, onbekend: "" | "gebruiker" | "instantie"}}
 */
export function soortSubject(subject, { gebruikers = null, instanties = null } = {}) {
  const s = String(subject || "").trim();
  if (!s) return { soort: "leeg", onbekend: "" };
  if (s === "*") return { soort: "iedereen", onbekend: "" };
  const at = s.lastIndexOf("@");
  const naam = at >= 0 ? s.slice(0, at) : s;
  const achter = at >= 0 ? s.slice(at + 1) : "";
  const kentInstantie = (/** @type {string} */ i) => !instanties || instanties.includes(i);
  if (naam === "*" && at >= 0) {
    return { soort: "instantie", instantie: achter, onbekend: INSTANTIE.test(achter) && kentInstantie(achter) ? "" : "instantie" };
  }
  // Een naam met een '@' is een gebruiker van een andere instantie als wat erachter staat een
  // instantienaam kan zijn. Een e-mailadres (met een punt erachter) is een gewone gebruikersnaam.
  if (at > 0 && INSTANTIE.test(achter)) {
    if (instanties && instanties.includes(achter)) return { soort: "instantiegebruiker", instantie: achter, naam, onbekend: "" };
    // Geen bekende instantie: misschien toch een eigen account dat zo heet.
    if (gebruikers && gebruikers.includes(s)) return { soort: "gebruiker", naam: s, onbekend: "" };
    return { soort: "instantiegebruiker", instantie: achter, naam, onbekend: instanties ? "instantie" : "" };
  }
  return { soort: "gebruiker", naam: s, onbekend: gebruikers && !gebruikers.includes(s) ? "gebruiker" : "" };
}

/** De tekst voor een rij die niet met de hand te bewerken is (`*` en `*@instantie`), of null. */
export function vasteRijTekst(subject) {
  const s = soortSubject(subject);
  if (s.soort === "iedereen") return "Iedereen die is ingelogd";
  if (s.soort === "instantie") return `Iedereen van ${s.instantie} (met toegang tot de centrale)`;
  return null;
}
