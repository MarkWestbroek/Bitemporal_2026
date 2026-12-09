// @ts-check
/**
 * sexpr — S-expressies lezen, het bestandsformaat van KiCad (`.kicad_sch`, `.net`).
 *
 * Een lijst wordt een array; een atoom en een tekst tussen aanhalingstekens worden allebei een
 * string (KiCad maakt het onderscheid niet betekenisvol voor wat wij lezen). Het eerste item van
 * een lijst is zijn naam: `(at 10 20 90)` → `["at", "10", "20", "90"]`.
 */

/**
 * @param {string} tekst
 * @returns {any[]} de buitenste lijst
 */
export function leesSexpr(tekst) {
  const n = tekst.length;
  /** @type {any[][]} */
  const stapel = [];
  /** @type {any[]|null} */
  let huidig = null;
  /** @type {any[]|null} */
  let wortel = null;
  let i = 0;
  while (i < n) {
    const c = tekst[i];
    if (c === "(") {
      /** @type {any[]} */
      const lijst = [];
      if (huidig) {
        huidig.push(lijst);
        stapel.push(huidig);
      } else if (wortel) {
        throw new Error("S-expressie: meer dan één buitenste lijst");
      } else {
        wortel = lijst;
      }
      huidig = lijst;
      i++;
    } else if (c === ")") {
      if (!huidig) throw new Error(`S-expressie: ')' zonder '(' op positie ${i}`);
      huidig = stapel.pop() ?? null;
      i++;
    } else if (c === '"') {
      let uit = "";
      i++;
      let stuk = i;
      while (i < n && tekst[i] !== '"') {
        if (tekst[i] === "\\") {
          uit += tekst.slice(stuk, i);
          const e = tekst[i + 1];
          uit += e === "n" ? "\n" : e === "t" ? "\t" : e === "r" ? "" : e;
          i += 2;
          stuk = i;
        } else {
          i++;
        }
      }
      if (i >= n) throw new Error("S-expressie: tekst zonder afsluitend aanhalingsteken");
      uit += tekst.slice(stuk, i);
      i++;
      if (!huidig) throw new Error("S-expressie: tekst buiten een lijst");
      huidig.push(uit);
    } else if (c === " " || c === "\n" || c === "\r" || c === "\t") {
      i++;
    } else {
      const begin = i;
      while (i < n) {
        const d = tekst[i];
        if (d === "(" || d === ")" || d === " " || d === "\n" || d === "\r" || d === "\t" || d === '"') break;
        i++;
      }
      if (!huidig) throw new Error("S-expressie: geen lijst (begint het bestand met een haakje?)");
      huidig.push(tekst.slice(begin, i));
    }
  }
  if (huidig || stapel.length) throw new Error("S-expressie: een lijst is niet afgesloten");
  if (!wortel) throw new Error("S-expressie: leeg");
  return wortel;
}

/** De eerste deellijst met deze naam, of null. */
export function tak(lijst, naam) {
  if (!Array.isArray(lijst)) return null;
  for (const k of lijst) if (Array.isArray(k) && k[0] === naam) return k;
  return null;
}

/** Alle deellijsten met deze naam. */
export function takken(lijst, naam) {
  return Array.isArray(lijst) ? lijst.filter((k) => Array.isArray(k) && k[0] === naam) : [];
}

/** De eerste waarde van de deellijst met deze naam: `(unit 2)` → "2". */
export function waarde(lijst, naam, anders = undefined) {
  const t = tak(lijst, naam);
  return t && t.length > 1 && !Array.isArray(t[1]) ? t[1] : anders;
}

/** Getal uit een atoom; `anders` als het geen getal is. */
export function getal(x, anders = 0) {
  const g = typeof x === "string" ? Number(x) : NaN;
  return Number.isFinite(g) ? g : anders;
}

/** Staat er `hide` (oud) of `(hide yes)` (nieuw) in deze lijst? */
export function isVerborgen(lijst) {
  if (!Array.isArray(lijst)) return false;
  if (lijst.includes("hide")) return true;
  const h = tak(lijst, "hide");
  return !!h && h[1] !== "no";
}
