// @ts-check
/**
 * bpmnTimer — wat een timer-event draagt: een duur, een tijdstip of een herhaling
 * (BPMN 2.0 §10.4.6: timeDuration, timeDate, timeCycle). Eén plek voor de drie soorten,
 * zodat het profiel (de eigenschappen), de schrijver, de lezer en de controle van een plan
 * hetzelfde verstaan (20-12, akkoord Mark via INRICHTEN_VIZ).
 *
 * In het model: `data.timerSoort` ("" = duur, "tijdstip", "herhaling") en `data.timer` (de waarde).
 * De waarde is ISO 8601, of een expressie (`${termijn}`) die de engine bij het starten van de
 * timer uitrekent, bijvoorbeeld een termijn uit een procesvariabele.
 */

/** timerSoort → het BPMN-element onder timerEventDefinition. */
export const TIMER_TAG = { "": "timeDuration", tijdstip: "timeDate", herhaling: "timeCycle" };
/** Omgekeerd, voor de lezer. */
export const TIMER_SOORT_VAN_TAG = { timeDuration: "", timeDate: "tijdstip", timeCycle: "herhaling" };

export const TIMER_SOORT_OPTIES = [
  { waarde: "", label: "duur (wacht zo lang)" },
  { waarde: "tijdstip", label: "tijdstip (wacht tot dan)" },
  { waarde: "herhaling", label: "herhaling (telkens opnieuw)" },
];

const DUUR = /^P(?=\d|T\d)(\d+Y)?(\d+M)?(\d+W)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?$/;
const TIJDSTIP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}([.,]\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
const CRON = /^\S+(\s+\S+){4,6}$/;

/** Een expressie die de engine uitrekent (`${…}` of `#{…}`): die toetsen wij niet. */
export const isTimerExpressie = (waarde) => /[$#]\{[^}]*\}/.test(String(waarde || ""));

/**
 * Klopt de waarde bij de soort? Geeft "" als het goed is, anders wat er mis is, in gewone taal.
 * Een lege waarde is hier ook een fout: de aanroeper bepaalt of dat een melding wordt.
 *
 * @param {string|undefined} soort  "" | "tijdstip" | "herhaling"
 * @param {string|undefined} waarde
 * @returns {string}
 */
export function timerFout(soort, waarde) {
  const w = String(waarde ?? "").trim();
  const s = soort || "";
  if (!(s in TIMER_TAG)) return `onbekende soort timer "${s}" (kies duur, tijdstip of herhaling)`;
  if (!w) return "geen duur of tijdstip ingevuld";
  if (isTimerExpressie(w)) return "";
  if (s === "") return DUUR.test(w) ? "" : `"${w}" is geen duur; schrijf hem als ISO 8601, bv. PT5M (vijf minuten), P6W (zes weken) of P1DT12H`;
  if (s === "tijdstip") return TIJDSTIP.test(w) ? "" : `"${w}" is geen tijdstip; schrijf datum en tijd als ISO 8601, bv. 2027-01-31T12:00:00Z`;
  const m = /^R\d*\/(.+)$/.exec(w);
  if (m) {
    const delen = m[1].split("/");
    const duur = delen[delen.length - 1];
    const begin = delen.length === 2 ? delen[0] : "";
    if (delen.length <= 2 && DUUR.test(duur) && (!begin || TIJDSTIP.test(begin))) return "";
  } else if (CRON.test(w)) return "";
  return `"${w}" is geen herhaling; schrijf hem als ISO 8601, bv. R3/PT10M (drie keer, elke tien minuten) of R/P1D (elke dag)`;
}
