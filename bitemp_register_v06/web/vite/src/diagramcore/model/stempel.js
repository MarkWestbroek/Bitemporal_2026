// @ts-check
/**
 * stempel — de weergave van een Stempel (wie maakte, wie wijzigde; projectMetamodel.js, besluiten
 * Mark 12-12-2026). Hier, in de motor, zodat de inspector hem kan tonen zonder de Studio te kennen;
 * het zetten van stempels staat in studio/sync/stempels.js.
 */

/** @typedef {{door: string, namens?: string, via?: string, tijdstip: string}} Stempel */

/**
 * "door mark namens jan via assistent · deepseek-chat op 12-12-2026 14:03" — zonder `door` (een
 * lokaal project zonder inlog) alleen "op …".
 * @param {Stempel | undefined | null} s
 */
export function stempelTekst(s) {
  if (!s || !s.tijdstip) return "";
  const d = new Date(s.tijdstip);
  const op = Number.isNaN(d.getTime())
    ? s.tijdstip
    : d.toLocaleString("nl-NL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const wie = [s.door && `door ${s.door}`, s.namens && `namens ${s.namens}`, s.via && `via ${s.via}`].filter(Boolean).join(" ");
  return wie ? `${wie} op ${op}` : `op ${op}`;
}
