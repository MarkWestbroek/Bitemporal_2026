// @ts-check
/**
 * simulatieKast — de impulsrespons van je eigen luidsprekerkast bij het beluisteren (zie
 * `diagramprofielen/schakeling/simulatie/luisterKast.js`). Je kiest zelf een geluidsbestand (een
 * opname van een kast: een korte tik door de luidspreker); het staat niet in het project en gaat niet
 * naar de server. De browser onthoudt het (IndexedDB), net als het fragment.
 */
import { create } from "zustand";
import { onthoud, onthouden } from "../simulatie-wasm/bestandOnthouden.js";

const SLEUTEL = "kast";

/** Wat het scherm toont; `nr` telt op bij elk nieuw bestand (de geluidsmotor luistert daarnaar). */
export const useKast = create(() => ({ naam: "", fout: "", nr: 0 }));

/** @type {ArrayBuffer|null} */
let bytes = null;

/** De bytes van de gekozen impulsrespons, of null. */
export const kastBytes = () => bytes;

/** Een gekozen bestand als impulsrespons nemen. Of de browser het kan lezen blijkt bij het afspelen. */
export function kiesKast(/** @type {string} */ naam, /** @type {ArrayBuffer} */ nieuw, { bewaar = true } = {}) {
  bytes = nieuw;
  useKast.setState((s) => ({ naam, fout: "", nr: s.nr + 1 }));
  if (bewaar) onthoud({ naam, bytes: nieuw }, SLEUTEL);
}

/** De geluidsmotor kon het bestand niet lezen. */
export const kastFout = (/** @type {string} */ fout) => useKast.setState({ fout });

let gezocht = false;
/** De onthouden impulsrespons terughalen (één keer per pagina; een gekozen bestand gaat voor). */
export function haalKastTerug() {
  if (gezocht || bytes) return;
  gezocht = true;
  onthouden(SLEUTEL).then((b) => { if (b && !bytes) kiesKast(b.naam, b.bytes, { bewaar: false }); });
}
