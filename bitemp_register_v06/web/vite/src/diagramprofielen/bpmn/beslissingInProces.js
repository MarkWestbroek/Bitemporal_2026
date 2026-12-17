// @ts-check
/**
 * beslissingInProces — hoe een BPMN-proces een beslistabel gebruikt, gecontroleerd (17-12-2026, na
 * de tweede proefrun van de dienstenagent). Twee dingen gingen stil fout:
 *
 *  1. **Welke beslistabel** (`data.beslissing` op een business rule task). De engine wil de
 *     decision-id: de identifier van het dmn-artefact in de e-dienst. Wie alleen het model ziet,
 *     vult het element-id of de naam van de beslissing in. `zoekBeslissing` vindt haar op alle drie;
 *     de identifier gaat voor.
 *  2. **Wat er in de uitkomstvariabele zit** (`data.resultaat`). De uitkomst is een rij van de
 *     tabel: een of meer kolommen met een waarde (`mapDecisionResult="singleResult"`). Een conditie
 *     `besluit == "verstrekken"` vergelijkt die hele rij met een tekst en is dus nooit waar, zonder
 *     foutmelding: het proces neemt altijd de standaardpijl. Goed is `besluit.besluit == "verstrekken"`.
 *     `conditieFouten` vindt zulke condities en stelt de goede schrijfwijze voor.
 *
 * Gebruikt door de export (bpmnArtefact.js) en door het plan van de ✨ assistent en de MCP
 * (studio/assistent/wijziging.js). Puur en store-loos; ook in Node te laden.
 */
import { parseCelExpressie } from "../../shared/celEvaluator.js";
import { juelNaarCel } from "../../transformatie/celOmzetting.js";
import { variabelenLijst, zetLijst } from "../../transformatie/bpmnXmlSchrijver.js";
import { isVariabelenaam } from "../../transformatie/feelNaam.js";

/**
 * @typedef {{naam: string, waarden: string[]}} Uitkomstkolom
 * @typedef {{identifier?: string, elementId: string, naam: string, kolommen: Uitkomstkolom[]}} Beslistabel
 */

/** De uitkomstkolommen van een beslissing (element van het DMN-model), met de waarden die erin voorkomen. */
export function uitkomstkolommen(beslissing) {
  const tabel = beslissing?.data?.beslistabel;
  return (tabel?.outputs || [])
    .map((o) => ({
      naam: o.naam || o.fieldRef?.veldnaam || "",
      waarden: [...(Array.isArray(o.enum) ? o.enum : []), ...(tabel.rules || []).map((r) => String(r.outputEntries?.[o.id] ?? "").trim().replace(/^"(.*)"$/, "$1"))].filter(Boolean),
    }))
    .filter((k) => k.naam);
}

/**
 * Welke beslistabel bedoelt `data.beslissing`? Eerst de identifier (decision-id), dan het
 * element-id, dan de naam. Meer dan één treffer = niet te zeggen welke.
 * @param {string} ref
 * @param {Beslistabel[]} tabellen
 * @returns {Beslistabel[]}
 */
export function zoekBeslissing(ref, tabellen) {
  const t = String(ref ?? "").trim();
  for (const past of [(x) => x.identifier === t, (x) => x.elementId === t, (x) => String(x.naam || "").trim().toLowerCase() === t.toLowerCase()]) {
    const gevonden = t ? tabellen.filter(past) : [];
    if (gevonden.length) return gevonden;
  }
  return [];
}

/** Vervang de kale variabele door `variabele.kolom`, buiten teksten tussen aanhalingstekens. */
function metKolom(conditie, variabele, kolom) {
  const kaal = new RegExp(`(?<![\\w.])${variabele}(?![\\w]|\\s*[.\\[(])`, "g");
  return conditie
    .split(/('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/)
    .map((s, i) => (i % 2 ? s : s.replace(kaal, () => (isVariabelenaam(kolom) ? `${variabele}.${kolom}` : `${variabele}[${JSON.stringify(kolom)}]`))))
    .join("");
}

/**
 * Waar een expressie een uitkomstvariabele verkeerd gebruikt: zonder kolom (`kaal`), of met een
 * kolom die de tabel niet heeft. Vergelijken met null mag wel zonder kolom: dan is de vraag of er
 * een uitkomst is.
 * @param {any} boom
 * @param {Map<string, {kolommen: Uitkomstkolom[]}>} variabelen
 */
function verkeerdGebruik(boom, variabelen) {
  const uit = [];
  const loop = (n, kaalMag) => {
    if (!n || typeof n !== "object") return;
    if (n.type === "ident") {
      if (!kaalMag && variabelen.has(n.name)) uit.push({ variabele: n.name, kolom: null, tekst: null });
      return;
    }
    const opKolom = n.type === "field" ? n.field : n.type === "index" && n.key?.type === "string" ? n.key.value : null;
    if (opKolom !== null && n.obj?.type === "ident" && variabelen.has(n.obj.name)) {
      const { kolommen } = /** @type {any} */ (variabelen.get(n.obj.name));
      if (kolommen.length && !kolommen.some((k) => k.naam === opKolom)) uit.push({ variabele: n.obj.name, kolom: opKolom, tekst: null });
      return;
    }
    if (n.type === "eq" || n.type === "neq") {
      for (const [kant, ander] of [[n.left, n.right], [n.right, n.left]]) {
        const voor = uit.length;
        loop(kant, ander?.type === "null");
        // De tekst waar de variabele mee vergeleken wordt, wijst de kolom aan.
        if (uit.length > voor && kant.type === "ident" && ander?.type === "string") uit[voor].tekst = ander.value;
      }
      return;
    }
    if (n.type === "methodcall" || n.type === "funcall" || n.type === "field" || n.type === "index") {
      for (const k of ["obj", "key"]) loop(n[k], true);
      loop(n.body, false);
      for (const a of n.args || []) loop(a, true);
      return;
    }
    for (const k of ["left", "right", "expr", "cond", "then", "else"]) loop(n[k], false);
  };
  loop(boom, false);
  return uit;
}

/**
 * De condities in een proces die de uitkomst van een beslistabel verkeerd gebruiken.
 * @param {any[]} elementen - de elementen en sequence flows van één proces
 * @param {(ref: string) => Uitkomstkolom[]} kolommenVan - de kolommen bij `data.beslissing`; leeg = onbekend
 * @returns {{id: string, naam: string, conditie: string, melding: string, taken: string[]}[]}
 */
export function conditieFouten(elementen, kolommenVan) {
  /** @type {Map<string, {kolommen: Uitkomstkolom[], taken: string[], onbekend: boolean}>} */
  const variabelen = new Map();
  for (const e of elementen) {
    const naam = String(e?.data?.resultaat || "").trim();
    if (e?.elementType !== "taak" || !e.data?.beslissing || !naam) continue;
    const kolommen = kolommenVan(e.data.beslissing);
    const al = variabelen.get(naam) || { kolommen: [], taken: [], onbekend: false };
    al.onbekend ||= !kolommen.length;
    // Twee tabellen in dezelfde variabele: een kolom van een van beide is goed.
    al.kolommen = al.onbekend ? [] : [...al.kolommen, ...kolommen.filter((k) => !al.kolommen.some((x) => x.naam === k.naam))];
    al.taken.push(e.id);
    variabelen.set(naam, al);
  }
  // Zet ook een andere taak die variabele, dan is niet te zeggen wat erin zit.
  for (const e of elementen) {
    for (const { naam } of zetLijst(e?.data?.zetVariabelen)) variabelen.delete(naam);
    const terug = variabelenLijst(e?.data?.aangeroepenUit);
    if (Array.isArray(terug)) for (const { doel } of terug) variabelen.delete(doel);
  }
  if (!variabelen.size) return [];

  const uit = [];
  for (const e of elementen) {
    const conditie = String(e?.data?.conditie || "").trim();
    if (!conditie) continue;
    const { tekst } = juelNaarCel(conditie);
    let boom;
    try {
      boom = parseCelExpressie(tekst || "");
    } catch {
      continue; // geen CEL: dat meldt de schrijver zelf
    }
    const gebruik = verkeerdGebruik(boom, variabelen);
    if (!gebruik.length) continue;
    const delen = [];
    let beter = tekst;
    let compleet = true;
    for (const g of gebruik) {
      const { kolommen } = /** @type {any} */ (variabelen.get(g.variabele));
      const namen = kolommen.map((k) => k.naam).join(", ");
      if (g.kolom !== null) {
        delen.push(`"${g.variabele}" heeft geen kolom "${g.kolom}"; wel: ${namen}`);
        compleet = false;
        continue;
      }
      const opWaarde = g.tekst === null ? [] : kolommen.filter((k) => k.waarden.includes(g.tekst));
      const kolom = kolommen.length === 1 ? kolommen[0] : opWaarde.length === 1 ? opWaarde[0] : null;
      delen.push(`"${g.variabele}" is de hele uitkomst van een beslistabel, niet één waarde; noem de kolom${namen ? ` (${namen})` : `, bv. ${g.variabele}.<kolom>`}`);
      if (kolom) beter = metKolom(beter, g.variabele, kolom.naam);
      else compleet = false;
    }
    uit.push({
      id: e.id,
      naam: e.naam || "",
      conditie,
      melding: `${[...new Set(delen)].join("; ")}${compleet && beter !== tekst ? `. Bedoeld is waarschijnlijk: ${beter}` : ""}`,
      taken: [...new Set(gebruik.flatMap((g) => /** @type {any} */ (variabelen.get(g.variabele)).taken))],
    });
  }
  return uit;
}
