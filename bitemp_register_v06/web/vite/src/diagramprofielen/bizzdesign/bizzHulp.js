// @ts-check
/**
 * bizzHulp — kleine hulpfuncties voor de Bizzdesign-lezers: rtf → platte tekst, kleuren, id's.
 */

/**
 * Bizzdesign tekent ruim: een klasse is standaard 400 breed met regels van 60 hoog. Met deze
 * factor komen maten en posities in de buurt van wat Omnium zelf tekent.
 */
export const BIZZ_SCHAAL = 0.5;

/**
 * Stabiel Omnium-id uit een Bizzdesign-id. De id's in een pakket zijn tellers (geen GUID's) en
 * alleen binnen dat pakket uniek; `sleutel` onderscheidt pakketten binnen één project.
 */
export const bizzId = (sleutel, id, voorvoegsel = "bz") => `${voorvoegsel}-${sleutel}-${id}`;

/** Naam → korte sleutel voor in een id (kleine letters, cijfers, koppeltekens). */
export function sleutelUitNaam(naam) {
  const s = String(naam || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "xma";
}

/** `<MM_Color mm_r mm_g mm_b>` → "#rrggbb". */
export function kleurUitRgb(a) {
  if (!a || a.mm_r === undefined) return null;
  const hex = (v) => Math.max(0, Math.min(255, Number(v) || 0)).toString(16).padStart(2, "0");
  return `#${hex(a.mm_r)}${hex(a.mm_g)}${hex(a.mm_b)}`;
}

/** Groepen die geen leesbare tekst bevatten. */
const RTF_BESTEMMING = new Set(["fonttbl", "colortbl", "stylesheet", "info", "pict", "object", "generator", "header", "footer"]);

let cp1252 = null;
const uitCp1252 = (byte) => {
  if (byte < 0x80) return String.fromCharCode(byte);
  try {
    cp1252 ||= new TextDecoder("windows-1252");
    return cp1252.decode(new Uint8Array([byte]));
  } catch {
    return String.fromCharCode(byte);
  }
};

/**
 * Rich Text Format → platte tekst. Bizzdesign bewaart documentatie (`doc`, type `rtf`) als RTF;
 * Omnium kent een beschrijving als platte tekst. Opmaak (vet, lijsten, kleur) gaat hier verloren;
 * de lezer bewaart daarom ook het origineel.
 * @param {string} rtf
 * @returns {string}
 */
export function rtfNaarTekst(rtf) {
  const s = String(rtf || "");
  if (!s.trimStart().startsWith("{\\rtf")) return s;
  let uit = "";
  /** Per groep: wordt de inhoud overgeslagen? */
  const stapel = [false];
  let i = 0;
  let unicodeOverslaan = 0;
  const overslaan = () => stapel[stapel.length - 1];
  while (i < s.length) {
    const c = s[i];
    if (c === "{") {
      stapel.push(overslaan());
      i += 1;
    } else if (c === "}") {
      if (stapel.length > 1) stapel.pop();
      i += 1;
    } else if (c === "\\") {
      const volgend = s[i + 1];
      if (volgend === "\\" || volgend === "{" || volgend === "}") {
        if (!overslaan()) uit += volgend;
        i += 2;
      } else if (volgend === "'") {
        const byte = parseInt(s.slice(i + 2, i + 4), 16);
        if (unicodeOverslaan > 0) unicodeOverslaan -= 1;
        else if (!overslaan() && Number.isFinite(byte)) uit += uitCp1252(byte);
        i += 4;
      } else if (volgend === "*") {
        stapel[stapel.length - 1] = true;
        i += 2;
      } else if (volgend === "\n" || volgend === "\r") {
        if (!overslaan()) uit += "\n";
        i += 2;
      } else {
        const m = /^\\([a-zA-Z]+)(-?\d+)?[ ]?/.exec(s.slice(i, i + 40));
        if (!m) {
          i += 2;
          continue;
        }
        const [heel, woord, getal] = m;
        i += heel.length;
        if (RTF_BESTEMMING.has(woord)) stapel[stapel.length - 1] = true;
        else if (overslaan()) continue;
        else if (woord === "par" || woord === "line") uit += "\n";
        else if (woord === "tab") uit += "\t";
        else if (woord === "u" && getal !== undefined) {
          const code = Number(getal);
          uit += String.fromCharCode(code < 0 ? code + 65536 : code);
          unicodeOverslaan = 1; // \uc1: één vervangend teken volgt
        }
      }
    } else if (c === "\n" || c === "\r") {
      i += 1; // regeleinden in de RTF-bron betekenen niets
    } else {
      if (unicodeOverslaan > 0) unicodeOverslaan -= 1;
      else if (!overslaan()) uit += c;
      i += 1;
    }
  }
  return uit.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
