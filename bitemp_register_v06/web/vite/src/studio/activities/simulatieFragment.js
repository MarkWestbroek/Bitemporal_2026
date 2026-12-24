// @ts-check
/**
 * simulatieFragment — het geluidsfragment dat als testsignaal op de invoer speelt (de vorm "fragment"
 * van een schakeling en van een module; wens Mark 24-12: een schone gitaar door de buizenversterker).
 *
 * Je kiest zelf een bestand (wav, mp3, wat de browser kan lezen); het staat niet in het project en
 * gaat niet naar de server. De browser onthoudt het (IndexedDB), net als het `.wasm`-bestand van een
 * module. Eén fragment voor beide schermen: mono, op 48 kHz, hooguit een halve minuut, en zo sterk
 * gemaakt dat de top 1 is. De sterkte van de invoer bepaalt dan hoeveel volt dat is.
 */
import { create } from "zustand";
import { onthoud, onthouden } from "../simulatie-wasm/bestandOnthouden.js";

export const FRAGMENT_RATE = 48000;
export const FRAGMENT_MAX_S = 30;
const SLEUTEL = "fragment";

/** Wat het scherm toont; `nr` telt op bij elk nieuw fragment (wie de monsters gebruikt, luistert daarnaar). */
export const useFragment = create(() => ({ naam: "", duur: 0, fout: "", bezig: false, nr: 0 }));

/** @type {Float32Array|null} */
let monsters = null;

/** Het fragment zelf, of null als er geen gekozen is. */
export const fragmentMonsters = () => (monsters ? { monsters, rate: FRAGMENT_RATE } : null);

/**
 * Kanalen samen tot één fragment: mono (het gemiddelde), hooguit `maxS` seconden, zonder
 * gelijkspanning en met de top op 1. Stilte (of niets) geeft null.
 * @param {ArrayLike<number>[]} kanalen
 * @returns {Float32Array|null}
 */
export function alsFragment(kanalen, rate = FRAGMENT_RATE, maxS = FRAGMENT_MAX_S) {
  const n = Math.min(kanalen[0]?.length || 0, Math.round(maxS * rate));
  if (n < 2) return null;
  const uit = new Float32Array(n);
  let som = 0;
  for (let i = 0; i < n; i++) {
    let w = 0;
    for (const k of kanalen) w += k[i] || 0;
    uit[i] = w / kanalen.length;
    som += uit[i];
  }
  let top = 0;
  for (let i = 0; i < n; i++) { uit[i] -= som / n; top = Math.max(top, Math.abs(uit[i])); }
  if (!(top > 1e-6)) return null;
  for (let i = 0; i < n; i++) uit[i] /= top;
  return uit;
}

/**
 * Een gekozen bestand als fragment nemen. De browser leest het en rekent het om naar 48 kHz.
 * @param {string} naam
 * @param {ArrayBuffer} bytes
 */
export async function kiesFragment(naam, bytes, { bewaar = true } = {}) {
  useFragment.setState({ bezig: true, fout: "" });
  try {
    const Ctx = globalThis.OfflineAudioContext || /** @type {any} */ (globalThis).webkitOfflineAudioContext;
    if (!Ctx) throw new Error("Deze browser kan geen geluidsbestand lezen.");
    // decodeAudioData maakt de buffer leeg: een kopie, het origineel gaat de browser in om te onthouden.
    const buffer = await new Ctx(1, 1, FRAGMENT_RATE).decodeAudioData(bytes.slice(0));
    const kanalen = Array.from({ length: buffer.numberOfChannels }, (_, k) => buffer.getChannelData(k));
    const nieuw = alsFragment(kanalen, buffer.sampleRate);
    if (!nieuw) throw new Error("Er zit geen geluid in dit bestand.");
    monsters = nieuw;
    useFragment.setState((s) => ({ naam, duur: nieuw.length / FRAGMENT_RATE, bezig: false, fout: "", nr: s.nr + 1 }));
    if (bewaar) onthoud({ naam, bytes }, SLEUTEL);
  } catch (e) {
    const reden = e instanceof Error && e.message && !/decod/i.test(e.message) ? e.message : "De browser kan dit bestand niet als geluid lezen (probeer wav of mp3).";
    useFragment.setState({ bezig: false, fout: reden });
  }
}

let gezocht = false;
/** Het onthouden fragment terughalen (één keer per pagina; een gekozen fragment gaat voor). */
export function haalFragmentTerug() {
  if (gezocht || monsters) return;
  gezocht = true;
  onthouden(SLEUTEL).then((b) => { if (b && !monsters) kiesFragment(b.naam, b.bytes, { bewaar: false }); });
}
