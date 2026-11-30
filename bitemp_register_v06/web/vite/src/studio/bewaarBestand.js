/**
 * bewaarBestand — waar het resultaat van een export heen gaat (Mark 30-11: "bij exporteren kan ik
 * niet zelf een bestand aanmaken").
 *
 * Een export roept `bewaar(naam, inhoud, type)` aan in plaats van zelf een download te starten.
 * - Buiten het transformatiepaneel (of zonder verzamelaar) is dat een gewone download naar de
 *   downloadmap, zoals voorheen.
 * - Het transformatiepaneel draait een export binnen `verzamelUitvoer`. Dan komen de bestanden
 *   terug bij het paneel, en dat kiest: downloaden, of "Opslaan als…" waarbij de gebruiker zelf
 *   de map en de naam kiest, ook een nieuw bestand.
 *
 * "Opslaan als…" gebruikt `showSaveFilePicker` (File System Access API: Chrome en Edge; Firefox en
 * Safari hebben hem niet). De browser staat het venster alleen toe kort na een klik. Na een export
 * die lang duurt kan dat verlopen zijn; het paneel toont dan een knop "Opslaan als…".
 */

/** De MIME-type bij een bestandsnaam, als de export er geen meegeeft. */
export function typeVoor(naam) {
  const ext = String(naam || "").toLowerCase().split(".").pop();
  return (
    {
      json: "application/json",
      zip: "application/zip",
      md: "text/markdown",
      ttl: "text/turtle",
      xml: "application/xml",
      bpmn: "application/xml",
      dmn: "application/xml",
      html: "text/html",
      svg: "image/svg+xml",
      cedar: "text/plain",
      txt: "text/plain",
    }[ext] || "application/octet-stream"
  );
}

/** Start een download naar de downloadmap van de browser. */
export function download(naam, inhoud, type = typeVoor(naam)) {
  const url = URL.createObjectURL(inhoud instanceof Blob ? inhoud : new Blob([inhoud], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = naam;
  a.click();
  URL.revokeObjectURL(url);
}

/** Kan deze browser een opslagvenster tonen waarin je zelf map en naam kiest? */
export function kanOpslaanAls() {
  return typeof globalThis.window?.showSaveFilePicker === "function";
}

/**
 * Toon het opslagvenster en schrijf het bestand.
 * @returns {Promise<string|null>} de gekozen naam, of null als de gebruiker annuleerde
 * @throws een fout als de browser het venster niet toestaat (bijvoorbeeld: geen klik kort ervoor)
 */
export async function slaOpAls(naam, inhoud, type = typeVoor(naam)) {
  const ext = String(naam).includes(".") ? `.${String(naam).split(".").pop()}` : null;
  let handle;
  try {
    handle = await window.showSaveFilePicker({
      suggestedName: naam,
      ...(ext ? { types: [{ description: ext.slice(1).toUpperCase(), accept: { [type]: [ext] } }] } : {}),
    });
  } catch (e) {
    if (e?.name === "AbortError") return null;
    throw e;
  }
  const schrijver = await handle.createWritable();
  await schrijver.write(inhoud instanceof Blob ? inhoud : new Blob([inhoud], { type }));
  await schrijver.close();
  return handle.name || naam;
}

/** @type {null | ((bestand: {naam: string, inhoud: any, type: string}) => void)} */
let verzamelaar = null;

/** Bewaar het resultaat van een export: naar de verzamelaar van het paneel, anders een download. */
export function bewaar(naam, inhoud, type = typeVoor(naam)) {
  if (verzamelaar) verzamelaar({ naam, inhoud, type });
  else download(naam, inhoud, type);
}

/**
 * Draai `werk` en vang de bestanden die het bewaart op, in plaats van ze te downloaden.
 * @template T
 * @param {() => Promise<T>} werk
 * @returns {Promise<{resultaat: T, bestanden: Array<{naam: string, inhoud: any, type: string}>}>}
 */
export async function verzamelUitvoer(werk) {
  const bestanden = [];
  const vorige = verzamelaar;
  verzamelaar = (b) => bestanden.push(b);
  try {
    const resultaat = await werk();
    return { resultaat, bestanden };
  } finally {
    verzamelaar = vorige;
  }
}
