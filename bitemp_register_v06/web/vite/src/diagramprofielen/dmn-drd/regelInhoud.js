// @ts-check
/**
 * regelInhoud — vingerafdruk van een regel in een beslistabel (17-12-2026). Los en zonder imports,
 * omdat ook de kruisverbanden (studio/koppelDeel.js) en het samenvoegen van een branch
 * (studio/takken/samenvoegen.js, op de server) hem gebruiken.
 */

/** Korte, vaste hash (FNV-1a, base36) van een tekst. */
export function korteHash(tekst) {
  let h = 2166136261;
  for (let i = 0; i < tekst.length; i++) {
    h ^= tekst.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 6);
}

/** Langere vaste hash (twee rondes): voor id's uit de inhoud. */
export const langeHash = (tekst) => korteHash(tekst) + korteHash(`~${tekst}`);

/**
 * De inhoud van een regel als vingerafdruk: de niet-lege cellen per kolom-id (een lege kolom erbij
 * verandert hem dus niet). Een kruisverband naar een regel bewaart hem (`deel.inhoud`), zodat te
 * zien is of de regel sinds het koppelen veranderde.
 * @param {{inputEntries?: Record<string, string>, outputEntries?: Record<string, string>}} regel
 */
export function regelInhoud(regel) {
  const cellen = (m, kant) =>
    Object.entries(m || {})
      .map(([k, v]) => [k, String(v ?? "").trim()])
      .filter(([, v]) => v && v !== "-")
      .map(([k, v]) => `${kant}:${k}=${v}`);
  return langeHash([...cellen(regel?.inputEntries, "i"), ...cellen(regel?.outputEntries, "o")].sort().join("\u0001"));
}
