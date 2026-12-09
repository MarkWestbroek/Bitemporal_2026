// @ts-check
/**
 * sexprRuw — S-expressies lezen en schrijven zónder verlies, voor de rondreis met KiCad.
 *
 * `sexpr.js` leest om te begrijpen: een atoom en een tekst tussen aanhalingstekens worden allebei
 * een string. Om een bestand terug te schrijven moet dat onderscheid blijven: `(uuid "ab-12")` is
 * iets anders dan `(uuid ab-12)`. Hier is een atoom een string en een tekst een `Tekst`.
 *
 * Een lijst is een array; het eerste item is zijn naam.
 */

/** Een tekst tussen aanhalingstekens. */
export class Tekst {
  /** @param {string} tekst */
  constructor(tekst) {
    this.tekst = tekst;
  }
}

/** @typedef {string|Tekst|Knoop[]} Knoop */

/** De inhoud van een atoom of een tekst, als string; een lijst geeft `anders`. */
export const str = (k, anders = "") => (k instanceof Tekst ? k.tekst : typeof k === "string" ? k : anders);

/** @param {string} tekst @returns {Knoop[]} de buitenste lijst */
export function leesRuw(tekst) {
  const n = tekst.length;
  /** @type {Knoop[][]} */
  const stapel = [];
  /** @type {Knoop[]|null} */
  let huidig = null;
  /** @type {Knoop[]|null} */
  let wortel = null;
  let i = 0;
  while (i < n) {
    const c = tekst[i];
    if (c === "(") {
      /** @type {Knoop[]} */
      const lijst = [];
      if (huidig) {
        huidig.push(lijst);
        stapel.push(huidig);
      } else if (wortel) throw new Error("S-expressie: meer dan één buitenste lijst");
      else wortel = lijst;
      huidig = lijst;
      i++;
    } else if (c === ")") {
      if (!huidig) throw new Error(`S-expressie: ')' zonder '(' op positie ${i}`);
      huidig = stapel.pop() ?? null;
      i++;
    } else if (c === '"') {
      let uit = "";
      i++;
      while (i < n && tekst[i] !== '"') {
        if (tekst[i] === "\\" && i + 1 < n) {
          const e = tekst[i + 1];
          uit += e === "n" ? "\n" : e === "t" ? "\t" : e === "r" ? "\r" : e;
          i += 2;
        } else uit += tekst[i++];
      }
      if (i >= n) throw new Error("S-expressie: tekst zonder afsluitend aanhalingsteken");
      i++;
      if (!huidig) throw new Error("S-expressie: tekst buiten een lijst");
      huidig.push(new Tekst(uit));
    } else if (c === " " || c === "\n" || c === "\r" || c === "\t") {
      i++;
    } else {
      const begin = i;
      while (i < n && !'() \n\r\t"'.includes(tekst[i])) i++;
      if (!huidig) throw new Error("S-expressie: geen lijst (begint het bestand met een haakje?)");
      huidig.push(tekst.slice(begin, i));
    }
  }
  if (huidig || stapel.length) throw new Error("S-expressie: een lijst is niet afgesloten");
  if (!wortel) throw new Error("S-expressie: leeg");
  return wortel;
}

const tussenAanhalingstekens = (t) => `"${t.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t")}"`;
const blad = (k) => (k instanceof Tekst ? tussenAanhalingstekens(k.tekst) : String(k));

/** Lijsten die KiCad op één regel houdt, ook als ze deellijsten hebben. */
const OP_EEN_REGEL = new Set(["pts", "at", "xy", "size", "start", "end", "mid", "center", "offset", "color", "stroke", "fill", "font", "effects", "justify"]);

/**
 * Schrijf een boom zoals KiCad dat doet: een lijst zonder deellijsten op één regel, anders de
 * deellijsten elk op een eigen regel, ingesprongen met een tab.
 * @param {Knoop[]} wortel @returns {string}
 */
export function schrijfRuw(wortel) {
  /** @param {Knoop} k @param {number} diepte @returns {string} */
  const schrijf = (k, diepte) => {
    if (!Array.isArray(k)) return blad(k);
    const plat = () => `(${k.map((x) => (Array.isArray(x) ? schrijf(x, 0) : blad(x))).join(" ")})`;
    if (!k.some(Array.isArray)) return plat();
    if (OP_EEN_REGEL.has(str(k[0])) && k.every((x) => !Array.isArray(x) || !x.some(Array.isArray))) return plat();
    const tab = "\t".repeat(diepte + 1);
    let uit = "(";
    let opRegel = true;
    k.forEach((x, i) => {
      if (Array.isArray(x)) {
        uit += `\n${tab}${schrijf(x, diepte + 1)}`;
        opRegel = false;
      } else uit += `${i && opRegel ? " " : i ? `\n${tab}` : ""}${blad(x)}`;
    });
    return `${uit}\n${"\t".repeat(diepte)})`;
  };
  return `${schrijf(wortel, 0)}\n`;
}

/** De eerste deellijst met deze naam, of null. */
export function takRuw(lijst, naam) {
  if (!Array.isArray(lijst)) return null;
  for (const k of lijst) if (Array.isArray(k) && k[0] === naam) return k;
  return null;
}

/** Alle deellijsten met deze naam. */
export const takkenRuw = (lijst, naam) => (Array.isArray(lijst) ? lijst.filter((k) => Array.isArray(k) && k[0] === naam) : []);

/** Een getal als atoom, zoals KiCad het schrijft: hooguit vier decimalen, geen nullen aan het eind. */
export const getalRuw = (v) => String(Math.round(v * 10000) / 10000);
