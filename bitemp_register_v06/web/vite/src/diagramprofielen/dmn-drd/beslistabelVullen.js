// @ts-check
/**
 * beslistabelVullen — een beslistabel vullen uit een opdracht, gecontroleerd (17-12-2026,
 * dienstenmodule punt 4a; de MCP-tool `beslistabel_vullen` roept dit aan).
 *
 * Een agent (bv. de inrichtingsagent in Imprint) levert regels in de vorm
 *   { hitPolicy?, uitvoer?: [{naam, type?, waarden?}], regels: [{id?, invoer: {kolom: cel}, uitvoer: {kolom: cel}}], erbij? }
 * en krijgt een tabel terug in de vorm van dmn/dmnModel.js, met vaste id's voor kolommen en
 * regels, plus wat er mis is.
 *
 * Regels die hier gelden:
 *   - De **invoerkolommen volgen uit het DRD** (invoerUitDrd.js): een pijl naar de beslissing is
 *     een kolom. De opdracht maakt geen invoerkolommen; een onbekende kolomnaam is een fout die de
 *     bestaande kolommen noemt. Een kolom noem je met haar naam, label of id.
 *   - **Uitvoerkolommen** maakt de opdracht wel (naam + type, eventueel vaste waarden). Een
 *     bestaande uitvoer (zelfde naam of id) wordt bijgewerkt; een lege, naamloze uitvoer van
 *     "Maken…" in de Studio wordt hergebruikt. Nieuwe uitvoer is ad-hoc (niet aan een modelveld
 *     gebonden); binden aan een veld gebeurt in de Studio.
 *   - **Cellen** in de notatie die de simulatie leest (simulatie/beslistabel.js): tekst tussen
 *     aanhalingstekens, getal, true/false/null, `< > <= >=`, komma = of, `not(…)`, leeg of `-` =
 *     elke waarde. Kale tekst wordt tekst tussen aanhalingstekens (met een opmerking). Bij een
 *     kolom met vaste waarden (enum) moet de waarde daarin staan; bij een getal- of waarheidskolom
 *     moet het type kloppen. Een uitvoercel mag ook een CEL-expressie zijn.
 *   - **Id's** zijn voorspelbaar: `rule_<h>_<n>` en `out_<h>_<n>`, met <h> een korte hash van de
 *     beslissing (uniek in één DMN-document) en <n> het eerste vrije nummer. Een voorstel en het
 *     toepassen daarna geven dus dezelfde id's.
 *   - Standaard **vervangt** de opdracht alle regels; met `erbij: true` komen ze erbij, en een
 *     regel met de `id` van een bestaande regel werkt alleen de genoemde cellen bij.
 *
 * Puur en store-loos.
 */
import { bronnenVan, metInvoerUitDrd } from "./invoerUitDrd.js";
import { invoerCelFout, leesWaarde, celDelen } from "../../simulatie/beslistabel.js";
import { typeRef } from "../../transformatie/dmnXmlSchrijver.js";
import { parseCelExpressie } from "../../shared/celEvaluator.js";
import { vrijeVariabelen } from "../../transformatie/celOmzetting.js";

export const HIT_POLICIES = ["UNIQUE", "FIRST", "PRIORITY", "ANY", "COLLECT", "RULE ORDER", "OUTPUT ORDER"];
const BEKENDE_TYPES = ["string", "tekst", "number", "integer", "int", "int64", "float64", "double", "boolean", "bool", "date", "datum"];

/** Korte, vaste hash (base36) van een tekst. */
export function korteHash(tekst) {
  let h = 2166136261;
  for (let i = 0; i < tekst.length; i++) {
    h ^= tekst.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 6);
}

const norm = (x) => String(x ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const citeer = (t) => `"${String(t).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const kolomNaam = (k) => k.naam || k.label || k.fieldRef?.veldnaam || k.id;

/** Vind een kolom op id, naam, label of veldnaam. */
function zoekKolom(kolommen, sleutel) {
  const s = norm(sleutel);
  return kolommen.find((k) => k.id === sleutel) || kolommen.find((k) => [k.naam, k.label, k.fieldRef?.veldnaam, k.veldNaam].some((n) => n && norm(n) === s)) || null;
}

/** Het soort waarde dat een kolom draagt. */
function soortVan(kolom) {
  if (Array.isArray(kolom.enum) && kolom.enum.length) return "enum";
  return typeRef(kolom.type); // string | number | boolean | date
}

/** Past een gelezen waarde bij de kolom? Een fout of null. */
function waardeFout(waarde, kolom) {
  if (waarde === null) return null;
  const soort = soortVan(kolom);
  if (soort === "enum" && !kolom.enum.map(String).includes(String(waarde))) return `${JSON.stringify(waarde)} staat niet in de waarden van "${kolomNaam(kolom)}" (${kolom.enum.join(", ")})`;
  if (soort === "number" && typeof waarde !== "number") return `"${kolomNaam(kolom)}" is een getal; ${JSON.stringify(waarde)} is dat niet`;
  if (soort === "boolean" && typeof waarde !== "boolean") return `"${kolomNaam(kolom)}" is waar/onwaar (true/false); ${JSON.stringify(waarde)} is dat niet`;
  return null;
}

/**
 * Een invoercel nakijken en in de vaste notatie zetten.
 * @returns {{cel: string, fout?: string, opmerking?: string}}
 */
export function normaliseerInvoerCel(ruw, kolom) {
  const t = String(ruw ?? "").trim();
  if (!t || t === "-") return { cel: "" };
  const niet = /^not\s*\(([\s\S]*)\)$/.exec(t);
  if (niet) {
    const binnen = normaliseerInvoerCel(niet[1], kolom);
    return binnen.fout ? binnen : { ...binnen, cel: `not(${binnen.cel})` };
  }
  const delen = [];
  const opmerkingen = [];
  for (const deel of celDelen(t)) {
    const v = /^(<=|>=|<|>)\s*(.+)$/.exec(deel);
    const ruwe = v ? v[2].trim() : deel;
    let gelezen = leesWaarde(ruwe);
    let tekst = ruwe;
    if (!gelezen) {
      // Kale tekst: als tekst lezen, maar niet bij een getal- of waarheidskolom of na < >.
      const soort = soortVan(kolom);
      if (v || soort === "number" || soort === "boolean") return { cel: t, fout: `"${t}" is geen geldige cel voor "${kolomNaam(kolom)}"` };
      tekst = citeer(ruwe);
      gelezen = { waarde: ruwe };
      opmerkingen.push(`${ruwe} → ${tekst}`);
    }
    const fout = waardeFout(gelezen.waarde, kolom);
    if (fout) return { cel: t, fout };
    delen.push(v ? `${v[1]} ${tekst}` : tekst);
  }
  const cel = delen.join(", ");
  const fout = invoerCelFout(cel);
  if (fout) return { cel: t, fout };
  return { cel, ...(opmerkingen.length ? { opmerking: `als tekst gelezen: ${opmerkingen.join("; ")}` } : {}) };
}

/**
 * Een uitvoercel nakijken: een waarde, of een CEL-expressie over de invoer.
 * @param {string} ruw
 * @param {any} kolom
 * @param {Set<string>} bekend - namen die een expressie mag gebruiken (de invoerkolommen)
 * @returns {{cel: string, fout?: string, opmerking?: string, waarschuwing?: string}}
 */
export function normaliseerUitvoerCel(ruw, kolom, bekend) {
  const t = String(ruw ?? "").trim();
  if (!t) return { cel: "" };
  const gelezen = leesWaarde(t);
  if (gelezen) {
    const fout = waardeFout(gelezen.waarde, kolom);
    return fout ? { cel: t, fout } : { cel: t };
  }
  const soort = soortVan(kolom);
  if (soort === "enum" && kolom.enum.map(String).includes(t)) return { cel: citeer(t) };
  let boom = null;
  try {
    boom = parseCelExpressie(t);
  } catch {
    boom = null;
  }
  const vrij = boom ? [...vrijeVariabelen(boom)] : [];
  // Kale tekst (geen expressie, of één onbekende naam): tekst tussen aanhalingstekens.
  if (!boom || (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(t) && !bekend.has(t))) {
    if (soort === "number" || soort === "boolean") return { cel: t, fout: `"${t}" is geen ${soort === "number" ? "getal" : "true/false"} en geen expressie over de invoer` };
    const fout = waardeFout(t, kolom);
    if (fout) return { cel: t, fout };
    return { cel: citeer(t), opmerking: `als tekst gelezen: ${t} → ${citeer(t)}` };
  }
  const onbekend = vrij.filter((v) => !bekend.has(v));
  return {
    cel: t,
    opmerking: `expressie (CEL): ${t}`,
    ...(onbekend.length ? { waarschuwing: `"${t}" gebruikt ${onbekend.join(", ")}; dat is geen invoerkolom van deze beslissing` } : {}),
  };
}

/** Het eerste vrije id `<prefix>_<h>_<n>`. */
function volgendId(prefix, h, gebruikt) {
  for (let n = 1; ; n++) {
    const id = `${prefix}_${h}_${n}`;
    if (!gebruikt.has(id)) {
      gebruikt.add(id);
      return id;
    }
  }
}

/**
 * Vul de beslistabel van een beslissing.
 * @param {{elements: Record<string, any>, beslissingId: string, opdracht: any,
 *   losVeldOp?: (gegeven: any, bestaand: any) => any}} invoer
 * @returns {{tabel: any, fouten: string[], waarschuwingen: string[], opmerkingen: string[],
 *   regels: {id: string, status: "nieuw"|"gewijzigd"|"ongewijzigd"}[], weg: string[]}}
 */
export function vulBeslistabel({ elements, beslissingId, opdracht, losVeldOp }) {
  const el = elements?.[beslissingId];
  if (!el || el.elementType !== "decision") throw new Error(`"${beslissingId}" is geen beslissing in een DMN DRD`);
  const o = opdracht || {};
  const fouten = [];
  const waarschuwingen = [];
  const opmerkingen = [];
  const h = korteHash(beslissingId);

  // Beginstand: wat er staat, met de invoerkolommen uit het diagram.
  const opgeslagen = el.data?.beslistabel && typeof el.data.beslistabel === "object" ? el.data.beslistabel : null;
  const basis = {
    hitPolicy: "UNIQUE",
    ...(opgeslagen || {}),
    naam: el.naam || opgeslagen?.naam || "",
    inputs: Array.isArray(opgeslagen?.inputs) ? opgeslagen.inputs : [],
    outputs: Array.isArray(opgeslagen?.outputs) ? opgeslagen.outputs : [],
    rules: (Array.isArray(opgeslagen?.rules) ? opgeslagen.rules : []).map((r) => ({ ...r, inputEntries: r.inputEntries || {}, outputEntries: r.outputEntries || {} })),
  };
  // Zonder resolver blijft de veldkoppeling van een kolom staan; de Studio lost haar opnieuw op.
  const tabel = metInvoerUitDrd(basis, bronnenVan(elements, beslissingId), losVeldOp || ((_, bestaand) => bestaand?.fieldRef || null));
  const gebruikt = new Set([...tabel.inputs, ...tabel.outputs, ...tabel.rules].map((x) => x.id));

  // Hit policy.
  let hitPolicy = tabel.hitPolicy || "UNIQUE";
  if (o.hitPolicy !== undefined) {
    const hp = String(o.hitPolicy).trim().toUpperCase().replace(/_/g, " ");
    if (HIT_POLICIES.includes(hp)) hitPolicy = hp;
    else fouten.push(`Hit policy "${o.hitPolicy}" bestaat niet; kies uit ${HIT_POLICIES.join(", ")}`);
  }

  // Uitvoerkolommen.
  let outputs = tabel.outputs.map((c) => ({ ...c }));
  for (const [i, u] of (Array.isArray(o.uitvoer) ? o.uitvoer : []).entries()) {
    const naam = String(u?.naam ?? "").trim();
    if (!naam && !u?.id) {
      fouten.push(`Uitvoer ${i + 1} heeft geen naam`);
      continue;
    }
    if (u.type !== undefined && !BEKENDE_TYPES.includes(String(u.type).toLowerCase())) {
      fouten.push(`Uitvoer "${naam}": type "${u.type}" kennen we niet; kies uit string, number, boolean, date`);
      continue;
    }
    const waarden = Array.isArray(u.waarden) ? u.waarden.map(String) : null;
    let k = (u.id && outputs.find((c) => c.id === u.id)) || (naam && zoekKolom(outputs, naam));
    if (!k) {
      // De lege uitvoer van "Maken…" in de Studio hergebruiken.
      k = outputs.find((c) => !c.naam && !c.label && !c.fieldRef && !tabel.rules.some((r) => String(r.outputEntries?.[c.id] ?? "").trim())) || null;
      if (k) Object.assign(k, { adhoc: true, naam, label: naam });
    }
    if (!k) {
      k = { id: volgendId("out", h, gebruikt), fieldRef: null, adhoc: true, naam, label: naam, type: "", datatype: "", enum: [] };
      outputs.push(k);
    } else if (naam && k.naam !== naam && !k.fieldRef) {
      Object.assign(k, { naam, label: naam });
    }
    if (u.type !== undefined) {
      if (k.fieldRef && typeRef(k.fieldRef.type) !== typeRef(u.type)) waarschuwingen.push(`Uitvoer "${kolomNaam(k)}" is gebonden aan een veld van type ${k.fieldRef.type}; type ${u.type} genegeerd`);
      else k.type = String(u.type);
    } else if (!k.type) k.type = "string";
    if (waarden) {
      if (k.fieldRef) waarschuwingen.push(`Uitvoer "${kolomNaam(k)}" is gebonden aan een veld; de waarden komen daarvandaan`);
      else k.enum = waarden;
    }
  }
  if (!outputs.length) fouten.push("De tabel heeft nog geen uitvoer; geef `uitvoer: [{naam, type}]`");

  // Regels.
  const invoerNamen = new Set(tabel.inputs.flatMap((k) => [k.naam, k.label, k.fieldRef?.veldnaam, k.veldNaam].filter(Boolean)));
  const erbij = o.erbij === true;
  const oud = new Map(tabel.rules.map((r) => [r.id, r]));
  const status = [];
  let rules = erbij ? tabel.rules.map((r) => ({ ...r })) : [];
  for (const [i, spec] of (Array.isArray(o.regels) ? o.regels : []).entries()) {
    const wie = `Regel ${i + 1}${spec?.id ? ` (${spec.id})` : ""}`;
    const bestaand = spec?.id ? rules.find((r) => r.id === spec.id) || (oud.has(spec.id) ? { ...oud.get(spec.id) } : null) : null;
    if (spec?.id && !bestaand) {
      fouten.push(`${wie}: er is geen regel met die id`);
      continue;
    }
    const regel = bestaand
      ? { ...bestaand, inputEntries: { ...bestaand.inputEntries }, outputEntries: { ...bestaand.outputEntries } }
      : { id: volgendId("rule", h, gebruikt), inputEntries: {}, outputEntries: {} };
    let goed = true;
    for (const [kant, lijst, cellen, normaliseer] of /** @type {const} */ ([
      ["invoer", tabel.inputs, "inputEntries", (c, k) => normaliseerInvoerCel(c, k)],
      ["uitvoer", outputs, "outputEntries", (c, k) => normaliseerUitvoerCel(c, k, invoerNamen)],
    ])) {
      for (const [sleutel, ruw] of Object.entries(spec?.[kant] || {})) {
        const k = zoekKolom(lijst, sleutel);
        if (!k) {
          goed = false;
          fouten.push(`${wie}: geen ${kant}kolom "${sleutel}"; ${kant}kolommen: ${lijst.map(kolomNaam).join(", ") || "geen"}${kant === "invoer" ? " (een invoerkolom komt uit een pijl naar de beslissing in het DRD)" : ""}`);
          continue;
        }
        const n = normaliseer(ruw, k);
        if (n.fout) {
          goed = false;
          fouten.push(`${wie}, ${kolomNaam(k)}: ${n.fout}`);
          continue;
        }
        if (n.opmerking) opmerkingen.push(`${wie}, ${kolomNaam(k)}: ${n.opmerking}`);
        if ("waarschuwing" in n && n.waarschuwing) waarschuwingen.push(`${wie}, ${kolomNaam(k)}: ${n.waarschuwing}`);
        regel[cellen][k.id] = n.cel;
      }
    }
    if (!goed) continue;
    // Elke kolom een cel (leeg = elke waarde / geen uitkomst).
    for (const k of tabel.inputs) regel.inputEntries[k.id] ??= "";
    for (const k of outputs) regel.outputEntries[k.id] ??= "";
    const leeg = outputs.filter((k) => !String(regel.outputEntries[k.id]).trim());
    if (leeg.length) waarschuwingen.push(`${wie}: geen uitkomst voor ${leeg.map(kolomNaam).join(", ")}`);
    if (bestaand) {
      rules = rules.some((r) => r.id === regel.id) ? rules.map((r) => (r.id === regel.id ? regel : r)) : [...rules, regel];
      status.push({ id: regel.id, status: JSON.stringify(oud.get(regel.id)) === JSON.stringify(regel) ? "ongewijzigd" : "gewijzigd" });
    } else {
      rules.push(regel);
      status.push({ id: regel.id, status: "nieuw" });
    }
  }
  // Nieuwe uitvoer: lege cel in regels die al stonden.
  rules = rules.map((r) => {
    const mist = outputs.filter((k) => !(k.id in (r.outputEntries || {})));
    return mist.length ? { ...r, outputEntries: { ...r.outputEntries, ...Object.fromEntries(mist.map((k) => [k.id, ""])) } } : r;
  });

  // Dubbele invoer: twee regels die op precies dezelfde invoer passen.
  const perInvoer = new Map();
  for (const r of rules) {
    const sleutel = JSON.stringify(tabel.inputs.map((k) => r.inputEntries?.[k.id] ?? ""));
    if (perInvoer.has(sleutel)) {
      const tekst = `Regels ${perInvoer.get(sleutel)} en ${r.id} hebben dezelfde invoer`;
      if (hitPolicy === "UNIQUE") fouten.push(`${tekst}; bij hit policy UNIQUE mag er maar één passen (kies FIRST, of maak ze verschillend)`);
      else waarschuwingen.push(tekst);
    } else perInvoer.set(sleutel, r.id);
  }
  for (const k of tabel.inputs) {
    if (k.bronWeg) waarschuwingen.push(`De bron van invoerkolom "${k.naam}" staat niet meer in het diagram`);
    else if (k.bron?.soort === "invoer" && !k.fieldRef && !k.veldNaam) waarschuwingen.push(`Invoergegeven "${k.naam}" wijst nog niet naar een veld (eigenschap "gegeven")`);
  }
  if (!tabel.inputs.length) waarschuwingen.push("De beslissing heeft geen invoer: teken een invoergegeven met een pijl (information requirement) naar de beslissing");

  const weg = erbij ? [] : tabel.rules.map((r) => r.id).filter((id) => !rules.some((r) => r.id === id));
  return { tabel: { ...tabel, hitPolicy, outputs, rules }, fouten, waarschuwingen, opmerkingen, regels: status, weg };
}

/** De tabel als leesbare tekst: kolommen met id, en per regel de cellen. */
export function tabelTekst(tabel) {
  const r = [];
  const kol = (k) => `${kolomNaam(k)} [${k.id}]${k.type ? ` : ${k.type}` : ""}${k.enum?.length ? ` {${k.enum.join(", ")}}` : ""}`;
  r.push(`Hit policy: ${tabel.hitPolicy}`);
  r.push(`Invoer: ${tabel.inputs.map(kol).join(" · ") || "geen"}`);
  r.push(`Uitvoer: ${tabel.outputs.map(kol).join(" · ") || "geen"}`);
  for (const regel of tabel.rules) {
    const inv = tabel.inputs.map((k) => regel.inputEntries?.[k.id] || "-").join(" | ");
    const uit = tabel.outputs.map((k) => regel.outputEntries?.[k.id] || "").join(" | ");
    r.push(`  ${regel.id}: ${inv} → ${uit}`);
  }
  return r.join("\n");
}
