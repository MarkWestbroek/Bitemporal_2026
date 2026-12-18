// @ts-check
/**
 * zetVariabelen — de vaste procesvariabelen van een taak (`data.zetVariabelen`) nagekeken
 * (18-12-2026, na de derde proefrun van de dienstenagent). Twee dingen gingen stil fout:
 *
 *  1. **De vorm.** De export leest `naam=waarde, naam=waarde`. Wie JSON schrijft
 *     (`{"a": false}`) of `a: false`, krijgt nul variabelen, zonder melding.
 *  2. **Het soort waarde.** Een waarde is tekst, tenzij ze een expressie is. `a=false` zet de
 *     tekst "false", en een beslistabel met `false` in een cel herkent die niet. Ja/nee en
 *     getallen schrijf je als expressie: `a=${false}`, `n=${60}`.
 *
 * Gebruikt door de export (bpmnArtefact.js) en door het plan van de ✨ assistent en de MCP
 * (studio/assistent/procesControle.js). Het lezen zelf (`zetLijst`) verandert niet.
 *
 * Puur en store-loos.
 */
import { zetLijst } from "../../transformatie/bpmnXmlSchrijver.js";

const NAAM_IS = /^[A-Za-z_]\w*\s*=/;
// Een waarde met een voorloopnul (0518, een gemeentecode) is een code en geen getal.
const KAAL = /^(true|false|-?(0|[1-9]\d*)(\.\d+)?)$/;

/** Een waarde zoals ze in `naam=waarde` hoort: ja/nee en getallen als expressie, de rest als tekst. */
const alsWaarde = (w) => (typeof w === "boolean" || typeof w === "number" ? `\${${w}}` : KAAL.test(String(w).trim()) ? `\${${String(w).trim()}}` : String(w ?? ""));

/** Paren uit een andere vorm (JSON-object, of `naam: waarde`), of null. */
function andereVorm(tekst) {
  try {
    const o = JSON.parse(tekst);
    if (o && typeof o === "object" && !Array.isArray(o)) {
      const paren = Object.entries(o).filter(([, w]) => w === null || typeof w !== "object");
      if (paren.length && paren.length === Object.keys(o).length) return paren.map(([naam, w]) => ({ naam, waarde: w === null ? "${null}" : alsWaarde(w) }));
    }
  } catch { /* geen JSON */ }
  const delen = tekst.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  const paren = delen.map((s) => /^"?([A-Za-z_]\w*)"?\s*:\s*(.*)$/.exec(s));
  if (paren.length && paren.every(Boolean)) return paren.map((m) => ({ naam: /** @type {any} */ (m)[1], waarde: alsWaarde(/** @type {any} */ (m)[2].replace(/^"(.*)"$/, "$1")) }));
  return null;
}

/**
 * @param {string} tekst - `data.zetVariabelen`
 * @returns {{onleesbaar: string|null, voorstel: string|null, kaal: {naam: string, waarde: string}[], goed: string|null}}
 *   onleesbaar: het deel dat geen `naam=waarde` is (dat valt weg); voorstel: dezelfde inhoud in de
 *   goede vorm, als die te raden is; kaal: variabelen met true, false of een getal als tekst;
 *   goed: de hele tekst met die waarden als expressie.
 */
export function zetMeldingen(tekst) {
  const t = String(tekst || "").trim();
  if (!t) return { onleesbaar: null, voorstel: null, kaal: [], goed: null };
  const fout = t.split(/[,\n](?=\s*[A-Za-z_]\w*\s*=)/).map((s) => s.trim()).filter((s) => s && !NAAM_IS.test(s));
  if (fout.length) {
    const paren = andereVorm(t);
    return { onleesbaar: fout.join(", "), voorstel: paren ? paren.map((p) => `${p.naam}=${p.waarde}`).join(", ") : null, kaal: [], goed: null };
  }
  const lijst = zetLijst(t);
  const kaal = lijst.filter((x) => KAAL.test(x.waarde));
  return { onleesbaar: null, voorstel: null, kaal, goed: kaal.length ? lijst.map((x) => `${x.naam}=${alsWaarde(x.waarde)}`).join(", ") : null };
}
