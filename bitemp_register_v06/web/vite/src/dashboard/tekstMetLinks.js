/**
 * tekstMetLinks.js — knipt een tekst in stukken gewone tekst en webadressen, zodat de pagina van
 * een adres een link kan maken (de beschrijving van een dashboard noemt zo de bron van de gegevens).
 *
 * Alleen http(s)-adressen worden een link; er wordt geen HTML uit de tekst overgenomen. Leestekens
 * aan het eind van een adres (punt, komma, haakje sluiten zonder haakje openen) horen bij de zin.
 */
const ADRES = /https?:\/\/[^\s<>"']+/g;

/** @returns {{ tekst: string, url?: string }[]} de stukken in volgorde; `url` alleen bij een adres. */
export function tekstMetLinks(tekst) {
  const bron = String(tekst ?? "");
  const stukken = [];
  let vanaf = 0;
  for (const m of bron.matchAll(ADRES)) {
    let adres = m[0];
    // Sluitende leestekens horen bij de zin; een ")" alleen als er in het adres geen "(" bij hoort.
    for (;;) {
      const laatste = adres.at(-1);
      if (/[.,;:!?]/.test(laatste)) adres = adres.slice(0, -1);
      else if (laatste === ")" && !adres.includes("(")) adres = adres.slice(0, -1);
      else break;
    }
    if (!/^https?:\/\/[^/]/.test(adres)) continue;
    if (m.index > vanaf) stukken.push({ tekst: bron.slice(vanaf, m.index) });
    stukken.push({ tekst: adres, url: adres });
    vanaf = m.index + adres.length;
  }
  if (vanaf < bron.length) stukken.push({ tekst: bron.slice(vanaf) });
  return stukken;
}
