// @ts-check
/**
 * celOmzetting — CEL → JUEL en CEL → FEEL (besluit Mark 12-11-2026).
 *
 * CEL is de expressietaal in het model, ook voor de conditie op een sequence
 * flow (BPMN) en de invoerexpressie van een beslistabel (DMN). JUEL en FEEL
 * zijn uitvoer: de schrijvers (`bpmnXmlSchrijver`, `dmnXmlSchrijver`) zetten
 * om bij de export naar de engine. Ontwerp: docs/plans/2026-11-12 Simulatie
 * van BPMN en DMN met cm-objecten §3.6.
 *
 * Werkt op de boom van `parseCelExpressie`. Wat de doeltaal niet kan
 * uitdrukken geeft `fout` terug: de schrijver maakt er een melding van, geen
 * stille benadering.
 *
 * Overgang: een conditie die al met `${` begint is nog JUEL en gaat ongewijzigd
 * door (`isJuel`); `leesAlsCel` haalt de haakjes eraf voor wie CEL wil lezen
 * (de simulatie).
 *
 * Puur.
 */
import { parseCelExpressie } from "../shared/celEvaluator.js";

/** Begint de tekst met `${` of `#{`: nog JUEL. */
export const isJuel = (tekst) => /^\s*[$#]\{/.test(String(tekst || ""));

/**
 * De CEL-tekst van een conditie: `${a == 'b'}` → `a == 'b'`; CEL blijft CEL.
 * @param {string} tekst
 */
export function leesAlsCel(tekst) {
  const m = /^\s*[$#]\{([\s\S]*)\}\s*$/.exec(String(tekst || ""));
  return (m ? m[1] : String(tekst || "")).trim();
}

/**
 * De variabelen waar een expressie van afhangt: de eerste naam van elk pad,
 * zonder de lambda-variabelen. De evaluator geeft bij een onbekende variabele
 * stil null; wie dat wil weten (de simulatie: een gat) vraagt het hier.
 * @param {any} boom
 * @returns {Set<string>}
 */
export function vrijeVariabelen(boom) {
  const uit = new Set();
  const loop = (n, gebonden) => {
    if (!n || typeof n !== "object") return;
    if (n.type === "ident") {
      if (!gebonden.has(n.name)) uit.add(n.name);
      return;
    }
    if (n.type === "methodcall") {
      loop(n.obj, gebonden);
      if (n.varName) loop(n.body, new Set([...gebonden, n.varName]));
      for (const a of n.args || []) loop(a, gebonden);
      return;
    }
    for (const k of ["obj", "key", "left", "right", "expr", "cond", "then", "else"]) loop(n[k], gebonden);
    for (const a of n.args || []) loop(a, gebonden);
  };
  loop(boom, new Set());
  return uit;
}

class Onvertaalbaar extends Error {}
const kanNiet = (wat, taal) => {
  throw new Onvertaalbaar(`${wat} is niet uit te drukken in ${taal}`);
};

// Bindingssterkte, laag → hoog; een kind met een lagere sterkte dan de plek vraagt krijgt haakjes.
const STERKTE = { ternary: 1, or: 2, and: 3, eq: 4, neq: 4, gt: 4, gte: 4, lt: 4, lte: 4, add: 5, sub: 5, mul: 6, div: 6, not: 7, neg: 7 };
const sterkte = (n) => STERKTE[n.type] || 8;
/** Rekenen (18-12): het teken in JUEL en FEEL is hetzelfde als in CEL. Links-associatief: rechts een stap sterker. */
const REKEN = { sub: "-", mul: "*", div: "/" };
/** De functies van de expressietaal (shared/celEvaluator.js); een andere naam rekent de evaluator stil uit als null. */
const FUNCTIES = new Set(["string", "size", "int", "leeftijd", "dagenTussen"]);
const BESTAAT_NIET = (naam) => `de functie ${naam}(…) bestaat niet (wel: string, size, int, leeftijd(geboortedatum, peildatum), dagenTussen(van, tot))`;
/**
 * Wat een deel van een expressie zeker oplevert: "tekst", "getal" of null (onbekend: een naam, een veld).
 * Voor `+` (19-12): het model telt op bij twee getallen en plakt anders; FEEL geeft bij tekst + getal
 * stil `null` (proef op Operaton 2.1.0). Waar het zeker is, zet de export het getal daarom om met string(…).
 */
const GETALFUNCTIES = new Set(["int", "size", "leeftijd", "dagenTussen"]);
export function zekereSoort(n) {
  if (!n) return null;
  if (n.type === "string") return "tekst";
  if (n.type === "number" || n.type === "sub" || n.type === "mul" || n.type === "div" || n.type === "neg") return "getal";
  if (n.type === "funcall") return n.name === "string" ? "tekst" : GETALFUNCTIES.has(n.name) ? "getal" : null;
  if (n.type === "add") {
    const [l, r] = [zekereSoort(n.left), zekereSoort(n.right)];
    return l === "tekst" || r === "tekst" ? "tekst" : l === "getal" && r === "getal" ? "getal" : null;
  }
  return null;
}
const VERGELIJK = { eq: "==", neq: "!=", gt: ">", gte: ">=", lt: "<", lte: "<=" };

function juel(n, min = 0) {
  const haak = (s) => (sterkte(n) < min ? `(${s})` : s);
  switch (n.type) {
    case "string":
      return `'${n.value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
    case "number":
      return String(n.value);
    case "bool":
      return String(n.value);
    case "null":
      return "null";
    case "ident":
      return n.name;
    case "field":
      return `${juel(n.obj, 8)}.${n.field}`;
    case "index":
      return `${juel(n.obj, 8)}[${juel(n.key)}]`;
    case "not":
      return haak(`!${juel(n.expr, 7)}`);
    case "neg":
      return haak(`-${juel(n.expr, 7)}`);
    case "add":
      return haak(`${juel(n.left, 5)} + ${juel(n.right, 6)}`);
    case "sub":
    case "mul":
    case "div":
      return haak(`${juel(n.left, sterkte(n))} ${REKEN[n.type]} ${juel(n.right, sterkte(n) + 1)}`);
    case "and":
      return haak(`${juel(n.left, 3)} && ${juel(n.right, 4)}`);
    case "or":
      return haak(`${juel(n.left, 2)} || ${juel(n.right, 3)}`);
    case "ternary":
      return haak(`${juel(n.cond, 2)} ? ${juel(n.then, 1)} : ${juel(n.else, 1)}`);
    case "methodcall":
      return kanNiet(`.${n.method}(…)`, "JUEL");
    case "funcall":
      // JUEL kan niet met datums rekenen: dat hoort in een beslissing (FEEL), niet in een conditie.
      if (n.name === "leeftijd" || n.name === "dagenTussen") throw new Onvertaalbaar(`${n.name}(…) is niet uit te drukken in JUEL: reken met datums in een beslistabel en gebruik hier de uitkomst`);
      if (!FUNCTIES.has(n.name)) throw new Onvertaalbaar(BESTAAT_NIET(n.name));
      return kanNiet(`${n.name}(…)`, "JUEL");
    default:
      if (VERGELIJK[n.type]) return haak(`${juel(n.left, 5)} ${VERGELIJK[n.type]} ${juel(n.right, 5)}`);
      return kanNiet(`"${n.type}"`, "JUEL");
  }
}

const FEEL_VERGELIJK = { ...VERGELIJK, eq: "=" };

/** @param {any} n @param {number} min @param {Record<string, string>} namen - lambda-variabele → naam in FEEL */
function feel(n, min = 0, namen = {}) {
  const haak = (s) => (sterkte(n) < min ? `(${s})` : s);
  // some/every/if/for binden het zwakst: binnen een andere expressie altijd tussen haakjes.
  const zwak = (s) => (min > 0 ? `(${s})` : s);
  const f = (kind, m = 0, nm = namen) => feel(kind, m, nm);
  switch (n.type) {
    case "string":
      return `"${n.value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    case "number":
      return String(n.value);
    case "bool":
      return String(n.value);
    case "null":
      return "null";
    case "ident":
      return namen[n.name] || n.name;
    case "field":
      return `${f(n.obj, 8)}.${n.field}`;
    case "index":
      // FEEL telt vanaf 1.
      if (n.key.type === "number" && Number.isInteger(n.key.value) && n.key.value >= 0) return `${f(n.obj, 8)}[${n.key.value + 1}]`;
      return kanNiet("een index die geen vast getal is", "FEEL");
    case "not":
      return `not(${f(n.expr)})`;
    case "neg":
      return haak(`-${f(n.expr, 7)}`);
    case "add": {
      // Tekst + getal: FEEL geeft null, het model plakt. Zet het getal om waar dat zeker is.
      const [l, r] = [zekereSoort(n.left), zekereSoort(n.right)];
      const links = l === "getal" && r === "tekst" ? `string(${f(n.left)})` : f(n.left, 5);
      const rechts = l === "tekst" && r === "getal" ? `string(${f(n.right)})` : f(n.right, 6);
      return haak(`${links} + ${rechts}`);
    }
    case "sub":
    case "mul":
    case "div":
      return haak(`${f(n.left, sterkte(n))} ${REKEN[n.type]} ${f(n.right, sterkte(n) + 1)}`);
    case "and":
      return haak(`${f(n.left, 3)} and ${f(n.right, 4)}`);
    case "or":
      return haak(`${f(n.left, 2)} or ${f(n.right, 3)}`);
    case "ternary":
      return zwak(`if ${f(n.cond, 2)} then ${f(n.then, 2)} else ${f(n.else, 2)}`);
    case "methodcall": {
      const lijst = () => f(n.obj, 8);
      if (n.method === "exists") return zwak(`some ${n.varName} in ${lijst()} satisfies ${f(n.body, 2)}`);
      if (n.method === "all") return zwak(`every ${n.varName} in ${lijst()} satisfies ${f(n.body, 2)}`);
      if (n.method === "map") return zwak(`for ${n.varName} in ${lijst()} return ${f(n.body, 2)}`);
      if (n.method === "filter") return `${lijst()}[${feel(n.body, 0, { ...namen, [n.varName]: "item" })}]`;
      if (n.method === "size" && !(n.args || []).length) return `count(${f(n.obj)})`;
      return kanNiet(`.${n.method}(…)`, "FEEL");
    }
    case "funcall":
      if (n.name === "size" && n.args.length === 1) return `count(${f(n.args[0])})`;
      if (n.name === "string" && n.args.length === 1) return `string(${f(n.args[0])})`;
      if (n.name === "int" && n.args.length === 1) return `number(${f(n.args[0])})`;
      // Datums (18-12, besluit Mark: de peildatum is verplicht, geen "vandaag"). date(…) leest
      // een datum als tekst (JJJJ-MM-DD) of een datum met tijd; een halve datum geeft in FEEL null.
      if (n.name === "leeftijd") {
        if (n.args.length !== 2) throw new Onvertaalbaar("leeftijd(geboortedatum) zonder peildatum gaat niet naar de engine: geef de peildatum als tweede argument, leeftijd(geboortedatum, peildatum)");
        return `years and months duration(date(${f(n.args[0])}), date(${f(n.args[1])})).years`;
      }
      if (n.name === "dagenTussen") {
        if (n.args.length !== 2) throw new Onvertaalbaar("dagenTussen vraagt twee datums: dagenTussen(van, tot)");
        return `(date(${f(n.args[1])}) - date(${f(n.args[0])})).days`;
      }
      if (!FUNCTIES.has(n.name)) throw new Onvertaalbaar(BESTAAT_NIET(n.name));
      return kanNiet(`${n.name}(…)`, "FEEL");
    default:
      if (FEEL_VERGELIJK[n.type]) return haak(`${f(n.left, 5)} ${FEEL_VERGELIJK[n.type]} ${f(n.right, 5)}`);
      return kanNiet(`"${n.type}"`, "FEEL");
  }
}

function zetOm(expressie, schrijf) {
  let boom;
  try {
    boom = parseCelExpressie(String(expressie || ""));
  } catch (e) {
    return { tekst: null, fout: `geen geldige CEL: ${e.message}`, geenCel: true };
  }
  try {
    return { tekst: schrijf(boom), fout: null };
  } catch (e) {
    if (e instanceof Onvertaalbaar) return { tekst: null, fout: e.message };
    throw e;
  }
}

/**
 * CEL → JUEL, met `${…}` eromheen.
 * @param {string} expressie
 * @returns {{tekst: string|null, fout: string|null, geenCel?: boolean}}
 */
export const celNaarJuel = (expressie) => zetOm(expressie, (boom) => `\${${juel(boom)}}`);

/**
 * CEL → FEEL.
 * @param {string} expressie
 * @returns {{tekst: string|null, fout: string|null, geenCel?: boolean}}
 */
export const celNaarFeel = (expressie) => zetOm(expressie, (boom) => feel(boom));

/** De woordoperatoren van JUEL en hun CEL-teken. */
const JUEL_WOORD = { and: "&&", or: "||", not: "!", eq: "==", ne: "!=", lt: "<", gt: ">", le: "<=", ge: ">=" };

/**
 * JUEL → CEL, voor condities die nog in JUEL staan (een BPMN-import, een ouder
 * model). Haalt `${…}` eraf, zet de woordoperatoren (`and`, `eq`, …) om naar
 * hun teken, en toetst of het resultaat geldige CEL is. Teksten tussen
 * aanhalingstekens blijven ongemoeid. Wat geen CEL wordt (bv. `empty x`, een
 * methode-aanroep op een Java-bean) geeft `fout`: dan blijft de JUEL staan.
 * Een tekst die geen JUEL is, komt terug met `geenJuel: true`.
 * @param {string} tekst
 * @returns {{tekst: string|null, fout: string|null, geenJuel?: boolean}}
 */
export function juelNaarCel(tekst) {
  if (!isJuel(tekst)) return { tekst: String(tekst ?? ""), fout: null, geenJuel: true };
  const binnen = leesAlsCel(tekst);
  // Woordoperatoren buiten strings omzetten; strings in stukken overslaan.
  const stukken = binnen.split(/('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/);
  const cel = stukken
    .map((s, i) => (i % 2 ? s : s.replace(/\b(and|or|not|eq|ne|lt|gt|le|ge)\b/g, (w) => (w === "not" ? "!" : ` ${JUEL_WOORD[w]} `)).replace(/!\s+/g, "!").replace(/ {2,}/g, " ")))
    .join("")
    .trim();
  if (/\bempty\b/.test(stukken.filter((_, i) => i % 2 === 0).join(""))) return { tekst: null, fout: "`empty` heeft geen CEL-tegenhanger; schrijf het als `x == null` of `size(x) == 0`" };
  try {
    parseCelExpressie(cel);
  } catch (e) {
    return { tekst: null, fout: `geen CEL te maken van ${binnen}: ${e.message}` };
  }
  return { tekst: cel, fout: null };
}
