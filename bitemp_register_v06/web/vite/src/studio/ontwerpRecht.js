// @ts-check
/**
 * ontwerpRecht — wie profielen, weergaven en transformaties mag wijzigen (besluit Mark 16-10:
 * "Profielen read-only voor modelleur is beter. Hij mag ze wel zien."; gebouwd 17-12).
 *
 * Wijzigen mag vanaf de rol **ontwerper** (shared/rollen.js), of als de login uit staat. Een
 * modelleur of lezer ziet alles, maar alleen-lezen:
 *   - de talen van de set Ontwerper (profielsets.js): Profiel (M3), Weergave, Transformatie;
 *   - het gereedschap Profiel-ontwerp en Profiel-editor;
 *   - eigen vormen en iconen (Studio-instellingen).
 * Acties die de tool zelf veranderen (een profiel activeren, weergaven uit een project laden of er
 * mee starten) staan er dan niet; in een activiteit dragen ze `ontwerp: true`.
 *
 * Twee lagen: de schermen tonen alleen-lezen, en `magModelActie` is de grendel op de modelstores
 * (sync/operaties.js `zetActieWacht`), zodat ook een menu in de boom, een sneltoets of de assistent
 * niets wijzigt. Een project openen en het werk van anderen binnenhalen blijft gewoon werken.
 * Dit is de Studio; de server kent de regel (nog) niet per taal, alleen het schrijfrecht op het
 * project. De MAIN van het centrale profielenproject is daar wel van de beheerder.
 *
 * Puur (geen React): de shell houdt de stand bij.
 */
import { PROFIELSETS } from "./profielsets.js";
import { rolToegestaan } from "../shared/rollen.js";

/** De talen waarin je de tool zelf ontwerpt, plus het kladblok Profiel-ontwerp. */
const KLADBLOK = "profielOntwerp05";
export const ONTWERPTALEN = new Set([...(PROFIELSETS.find((s) => s.id === "ontwerper")?.talen || []), KLADBLOK]);

let _mag = true; // tot de shell de rol kent (en in tests zonder login)

/** @param {{authEnabled?: boolean, gebruiker?: {rol?: string}|null}|null|undefined} auth */
export const ontwerpRechtVan = (auth) => !!auth && (!auth.authEnabled || rolToegestaan(auth.gebruiker?.rol, "ontwerper"));

/** @param {boolean} mag */
export function zetOntwerpRecht(mag) {
  _mag = !!mag;
}
export const magOntwerpen = () => _mag;

/** Mag deze gebruiker in deze taal wijzigen? @param {string} profielId */
export const magTaalWijzigen = (profielId) => _mag || !ONTWERPTALEN.has(profielId);

/** Acties (menu, startpagina) zonder wat alleen een ontwerper mag (`ontwerp: true`). */
export const metOntwerpRecht = (acties) => (_mag ? acties : (acties || []).filter((a) => !a?.ontwerp));

/**
 * De grendel op de modelstores: mag deze eigen actie? Het kladblok valt erbuiten: het wordt niet
 * bewaard, en "Bekijk bestaand profiel" zet er een diagram in.
 * @param {string} store - "model:<taal>"
 */
export function magModelActie(store) {
  const taal = store.startsWith("model:") ? store.slice("model:".length) : "";
  return !taal || taal === KLADBLOK || magTaalWijzigen(taal);
}

export const ALLEEN_LEZEN_TEKST = "Alleen-lezen: profielen, weergaven en transformaties wijzigt een ontwerper. Je kunt ze wel bekijken.";
