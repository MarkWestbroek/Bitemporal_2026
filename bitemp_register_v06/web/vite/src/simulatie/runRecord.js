// @ts-check
/**
 * runRecord — een simulatierun als registratie voor het register (domein `simulatie`; plan
 * "Simulaties bewaren in het register"). Eén recordvorm voor elke soort run (proces met
 * beslistabellen, schakeling, keten): elke simulatie houdt haar eigen store, en levert hier haar
 * run aan in dezelfde termen. Puur: geen netwerk, geen store.
 *
 * De vorm is die van `POST /registratie/` in de platte vorm (docs/API_REFERENCE.md §16 "Een run
 * bewaren"): een lijst opvoeren, met plaatshouders (`$nieuw.run`, `$nieuw.md1`) voor de id's van
 * wat in deze registratie ontstaat. Een modeldeel dat al bestaat (zelfde hash) wordt niet opnieuw
 * opgevoerd: de run verwijst naar zijn id. De run en zijn nieuwe modeldelen gaan in één
 * registratie; een los modeldeel weigert het register.
 */

/** @typedef {"scenario"|"cm"|"proces"|"beslissingen"|"edienst"|"schakeling"|"onderdeeldefinitie"|"firmware"|"invoer"} ModeldeelRol */
/**
 * @typedef {{rol: ModeldeelRol, naam: string, hash: string, onderwerp: string, herkomst?: string,
 *   versienummer?: string, inhoud?: string, bestaandId?: number|null}} Modeldeel
 *   `inhoud`: het id van het bestand met de momentopname; `bestaandId`: het id van het modeldeel
 *   in het register als deze stand er al is
 */
/**
 * @typedef {object} Run
 * @property {"bpmn-dmn"|"schakeling"|"keten"} soort
 * @property {string} project id van het Studio-project
 * @property {string} [projectversie] de vastgelegde versie (m.n.o), als de run daarop draaide
 * @property {string} scenario id van het scenario-element; bij een schema zonder scenario het diagram
 * @property {string} scenarionaam
 * @property {string} motor bv. "ngspice 45.2 (eecircuit-engine 1.9.0)"
 * @property {string|Date} gestart wanneer het rekenen begon (de materiële aanvang van de run)
 * @property {number} duur rekentijd in seconden
 * @property {number} [simulatietijd] gesimuleerde tijd in seconden
 * @property {"zakelijke-uitkomst"|"uitzondering"|"vastgelopen"|"afgebroken"} einde
 * @property {unknown} [eindtoestand] wordt als JSON bewaard
 * @property {boolean} [vastgezet]
 * @property {{tekst: string, gehaald: boolean, gemeten?: string}[]} [verwachtingen]
 * @property {{plek: string, soort: string, gegevens?: unknown, bestandshash?: string}[]} [invoer]
 * @property {{volgnummer: number, tijd: number, plek?: string, mutaties?: unknown}[]} [stappen]
 * @property {{soort: string, naam: string, hash: string, grootte: number, inhoud: string}[]} [bestanden]
 * @property {{gebruikerId: number, gebruikersnaam: string}} [uitgevoerdDoor]
 * @property {Modeldeel[]} modeldelen
 * @property {number} [deelVan] id van de overkoepelende run
 */

const json = (waarde) => (waarde == null ? undefined : typeof waarde === "string" ? waarde : JSON.stringify(waarde));
/** Zonder lege velden: een leeg optioneel veld sturen we niet mee. */
const zonderLeeg = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));
const opvoer = (type, velden) => ({ opvoer: { [type]: zonderLeeg(velden) } });

/**
 * De registratie van één run.
 * @param {Run} run
 * @param {{opmerking?: string}} [opties]
 * @returns {{registratie: {registratietype: string, opmerking: string}, wijzigingen: {opvoer: Record<string, any>}[]}}
 */
export function runRegistratie(run, { opmerking = "run uit de Studio" } = {}) {
  const RUN = "$nieuw.run";
  /** @type {{opvoer: Record<string, any>}[]} */
  const w = [];
  // Eerst de nieuwe modeldelen: de run verwijst ernaar.
  const idVan = run.modeldelen.map((m, i) => {
    if (m.bestaandId != null) return m.bestaandId;
    const id = `$nieuw.md${i + 1}`;
    w.push(opvoer("simulatiemodeldeel", { id }));
    w.push(opvoer("simulatiemodeldeelstand", { simulatiemodeldeel_id: id, rol: m.rol, naam: m.naam, hash: m.hash, onderwerp: m.onderwerp, herkomst: m.herkomst, versienummer: m.versienummer, inhoud: m.inhoud }));
    return id;
  });
  w.push(opvoer("simulatierun", { id: RUN }));
  w.push(opvoer("simulatierun_aanvang", { simulatierun_id: RUN, datum: run.gestart instanceof Date ? run.gestart.toISOString() : run.gestart }));
  w.push(opvoer("simulatierunkenmerk", { simulatierun_id: RUN, soort: run.soort, project: run.project, projectversie: run.projectversie, scenario: run.scenario, scenarionaam: run.scenarionaam, motor: run.motor }));
  w.push(opvoer("simulatierunverloop", { simulatierun_id: RUN, duur: run.duur, simulatietijd: run.simulatietijd, einde: run.einde, eindtoestand: json(run.eindtoestand) }));
  // `vastgezet: false` is een waarde, geen leeg veld.
  w.push({ opvoer: { simulatierunvastgezet: { simulatierun_id: RUN, vastgezet: Boolean(run.vastgezet) } } });
  for (const v of run.verwachtingen || []) w.push({ opvoer: { simulatierunverwachting: zonderLeeg({ simulatierun_id: RUN, tekst: v.tekst, gemeten: v.gemeten, gehaald: Boolean(v.gehaald) }) } });
  for (const i of run.invoer || []) w.push(opvoer("simulatieruninvoer", { simulatierun_id: RUN, plek: i.plek, soort: i.soort, gegevens: json(i.gegevens), bestandshash: i.bestandshash }));
  for (const s of run.stappen || []) w.push(opvoer("simulatierunstap", { simulatierun_id: RUN, volgnummer: s.volgnummer, tijd: s.tijd, plek: s.plek, mutaties: json(s.mutaties) }));
  for (const b of run.bestanden || []) w.push(opvoer("simulatierunbestand", { simulatierun_id: RUN, soort: b.soort, naam: b.naam, hash: b.hash, grootte: b.grootte, inhoud: b.inhoud }));
  if (run.deelVan != null) w.push(opvoer("simulatierundeelvan", { simulatierun_id: RUN, doel_simulatierun_id: run.deelVan }));
  if (run.uitgevoerdDoor) w.push(opvoer("simulatierunuitgevoerddoor", { simulatierun_id: RUN, gebruiker_id: run.uitgevoerdDoor.gebruikerId, gebruikersnaam: run.uitgevoerdDoor.gebruikersnaam }));
  for (const id of idVan) w.push(opvoer("simulatierundraaideop", { simulatierun_id: RUN, simulatiemodeldeel_id: id }));
  return { registratie: { registratietype: "registratie", opmerking }, wijzigingen: w };
}

/**
 * Het id van de run uit het antwoord van het register (`toegekendeIds`), of null.
 * @param {any} antwoord
 * @returns {number|null}
 */
export const runIdUit = (antwoord) => antwoord?.toegekendeIds?.["$nieuw.run"] ?? null;
