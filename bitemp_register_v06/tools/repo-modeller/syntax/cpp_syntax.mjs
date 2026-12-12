// cpp_syntax.mjs — syntaxsamenvatting van C- en C++-bestanden voor de repo modeller (plan "C++ als
// UML" §4.1, stap 3).
//
// Ontleedt tekst met tree-sitter (web-tree-sitter + de grammatica tree-sitter-cpp, allebei als WASM,
// in Node). Er wordt NIETS uit de repo uitgevoerd, gebouwd of geconfigureerd: geen cmake, geen pio,
// geen compiler. Macro's worden niet uitgeklapt en headers niet gevolgd; wat in een #if staat wordt
// gewoon gelezen. Dat is het verschil met clang (de preciezere optie, stap 7).
//
// De vorm volgt python_syntax.py: per bestand imports (hier: includes), klassen (basisklassen,
// attributen, methoden), functies en toekenningen (hier: variabelen). Daarbij wat C++ extra heeft:
// namespace, zichtbaarheid, virtual, abstract (`= 0`), static, const (query), override,
// templateparameters, enums met waarden, aliassen (`using`, typedef), macro's (#define), en per
// functie de stringconstanten waarmee een parameter vergeleken wordt (`portId == "gate"`), met wat er
// dan gebeurt. Die vergelijkingen zijn de grondstof voor poorten en controls (herkenner, stap 4).
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const MAX = 160; // langere broncode in een waarde kappen we af

let parser = null;

/** Laadt tree-sitter één keer. Geeft null (met de reden) als de pakketten er niet zijn. */
export async function laadParser() {
  if (parser) return { parser };
  try {
    const { Parser, Language } = await import("web-tree-sitter");
    await Parser.init();
    const cpp = await Language.load(require.resolve("tree-sitter-cpp/tree-sitter-cpp.wasm"));
    parser = new Parser();
    parser.setLanguage(cpp);
    return { parser };
  } catch (e) {
    return { parser: null, reden: `${e?.code || e?.name || "fout"}: ${String(e?.message || e).slice(0, 200)}` };
  }
}

const kap = (s) => (s.length > MAX ? `${s.slice(0, MAX)}…` : s);
const tekst = (n) => (n ? kap(n.text.replace(/\s+/g, " ").trim()) : null);
const regel = (n) => n.startPosition.row + 1;
const eind = (n) => n.endPosition.row + 1;
const veld = (n, naam) => n?.childForFieldName(naam) || null;
const heeft = (n, woord) => n.children.some((c) => c.text === woord && c.type !== "comment");
const PREPROC = new Set(["preproc_if", "preproc_ifdef", "preproc_else", "preproc_elif", "preproc_elifdef"]);

/** Doc-commentaar direct boven een knoop (aaneengesloten commentaarregels), zonder sterretjes en @brief. */
function doc(n) {
  const delen = [];
  for (let s = n.previousSibling; s && s.type === "comment"; s = s.previousSibling) {
    if (s.endPosition.row < (delen.length ? delen[0].startPosition.row : n.startPosition.row) - 1) break;
    delen.unshift(s);
  }
  return delen
    .map((c) => c.text.replace(/^\/\*+|\*+\/$/g, "").replace(/^\s*\/\/+\s?/gm, "").replace(/^\s*\*\s?/gm, ""))
    .join("\n").replace(/@brief\s*/g, "").replace(/\r/g, "").trim().slice(0, 400);
}

/** De kinderen van een blok, met wat binnen #if/#ifdef staat erbij (macro's worden niet uitgeklapt). */
function leden(blok) {
  const uit = [];
  const loop = (n) => {
    for (const c of n.namedChildren) {
      if (PREPROC.has(c.type)) loop(c);
      else uit.push(c);
    }
  };
  if (blok) loop(blok);
  return uit;
}

/**
 * Een declarator uitpellen tot de naam: `*f(int)`, `&g()`, `x[4]`, `y = 3`.
 * @returns {{naam: string|null, functie: any, suffix: string, waarde: any}}
 */
function pel(d) {
  let suffix = "", functie = null, waarde = null;
  while (d) {
    if (d.type === "function_declarator") { functie = d; d = veld(d, "declarator"); continue; }
    if (d.type === "pointer_declarator") { suffix += "*"; d = veld(d, "declarator"); continue; }
    if (d.type === "reference_declarator") { suffix += d.text.trim().startsWith("&&") ? "&&" : "&"; d = d.namedChildren[0]; continue; }
    if (d.type === "array_declarator") { suffix += "[]"; d = veld(d, "declarator"); continue; }
    if (d.type === "init_declarator") { waarde = veld(d, "value"); d = veld(d, "declarator"); continue; }
    if (d.type === "parenthesized_declarator") { d = d.namedChildren[0]; continue; }
    break;
  }
  return { naam: d ? d.text : null, functie, suffix, waarde };
}

/** Parameters van een function_declarator: [{naam, type, standaard}]. */
function parameters(fd) {
  const lijst = veld(fd, "parameters");
  if (!lijst) return [];
  return lijst.namedChildren.filter((p) => /parameter_declaration$/.test(p.type)).map((p) => {
    const d = veld(p, "declarator");
    const { naam: kaal, suffix } = d ? pel(d) : { naam: null, suffix: d ? "" : "" };
    const naam = /^[A-Za-z_]\w*$/.test(kaal || "") ? kaal : null; // naamloos (`const int16_t*`)
    const type = [...p.children.filter((c) => c.type === "type_qualifier").map((c) => c.text), veld(p, "type")?.text].filter(Boolean).join(" ") + suffix;
    const standaard = tekst(veld(p, "default_value"));
    const ptr = d && !naam ? d.text.replace(/[^*&]/g, "") : "";
    return standaard ? { naam, type: kap(type + ptr), standaard } : { naam, type: kap(type + ptr) };
  });
}

/** Klimt vanaf een vergelijking naar wat er gebeurt als ze waar is: het `?`-deel of het if-blok. */
function gevolg(n) {
  let k = n;
  while (k.parent && ["binary_expression", "parenthesized_expression", "condition_clause"].includes(k.parent.type)) k = k.parent;
  const p = k.parent;
  if (!p) return null;
  if (p.type === "conditional_expression" && veld(p, "condition")?.id === k.id) return tekst(veld(p, "consequence"));
  if (p.type === "if_statement") {
    let c = veld(p, "consequence");
    if (c?.type === "compound_statement") c = c.namedChildren.find((x) => x.type !== "comment") || null;
    if (c?.type === "return_statement") return tekst(c.namedChildren[0]) ?? "return";
    return tekst(c);
  }
  return null;
}

/**
 * Stringvergelijkingen met een parameter in een functielichaam: `p == "x"`, `"x" == p`, `p != "x"`,
 * `strcmp(p, "x") == 0`, `p.compare("x") == 0`.
 */
function vergelijkingen(lijf, paramNamen) {
  if (!lijf || !paramNamen.length) return [];
  const uit = [];
  const str = (n) => (n?.type === "string_literal" ? n.namedChildren.filter((c) => c.type === "string_content").map((c) => c.text).join("") : null);
  for (const b of lijf.descendantsOfType("binary_expression")) {
    const op = veld(b, "operator")?.text;
    if (op !== "==" && op !== "!=") continue;
    let l = veld(b, "left"), r = veld(b, "right");
    // strcmp(p, "x") == 0 / p.compare("x") == 0
    for (const kant of [l, r]) {
      if (kant?.type !== "call_expression") continue;
      const f = veld(kant, "function"), args = veld(kant, "arguments")?.namedChildren || [];
      if (/(^|::)(strcmp|strcasecmp)$/.test(f?.text || "") && args.length === 2) { l = args[0]; r = args[1]; }
      else if (f?.type === "field_expression" && veld(f, "field")?.text === "compare" && args.length === 1) { l = veld(f, "argument"); r = args[0]; }
    }
    const [p, w] = paramNamen.includes(l?.text) && str(r) !== null ? [l.text, str(r)] : paramNamen.includes(r?.text) && str(l) !== null ? [r.text, str(l)] : [null, null];
    if (p === null) continue;
    uit.push({ parameter: p, waarde: w, regel: regel(b), ontkend: op === "!=" || undefined, gevolg: op === "==" ? gevolg(b) : null });
  }
  // Een hulpfunctie die de parameter met een tekst vergelijkt: `cvPortIs(portId, "rate")`. Wat die
  // functie precies accepteert (rate én rate_cv?) weet alleen de catalogus van de codebasis.
  for (const c of lijf.descendantsOfType("call_expression")) {
    const f = veld(c, "function")?.text || "";
    if (/(^|::)(strcmp|strcasecmp)$/.test(f) || /\.compare$/.test(f)) continue;
    const args = veld(c, "arguments")?.namedChildren || [];
    const p = args.find((a) => paramNamen.includes(a.text))?.text;
    const teksten = args.map(str).filter((x) => x !== null);
    if (!p || !teksten.length) continue;
    if (c.parent?.type === "binary_expression" && ["==", "!="].includes(veld(c.parent, "operator")?.text)) continue; // al geteld
    for (const w of teksten) uit.push({ parameter: p, waarde: w, regel: regel(c), functie: kap(f), gevolg: gevolg(c) });
  }
  return uit;
}

/** Namen van wat in een lichaam aangeroepen wordt, met de regel (zoals python_syntax). */
function aanroepen(lijf) {
  if (!lijf) return [];
  return lijf.descendantsOfType("call_expression").map((c) => [kap(veld(c, "function")?.text || "?"), regel(c)]).slice(0, 200);
}

/** Specifiers voor een declaratie (static, virtual, inline, constexpr, const …). */
function kenmerken(n) {
  const woorden = new Set(n.children.filter((c) => ["storage_class_specifier", "type_qualifier", "virtual", "function_specifier", "explicit_function_specifier"].includes(c.type) || c.text === "virtual").map((c) => c.text));
  return { statisch: woorden.has("static") || undefined, virtueel: woorden.has("virtual") || undefined, inline: woorden.has("inline") || undefined, constexpr: woorden.has("constexpr") || undefined, constant: woorden.has("const") || undefined };
}

/**
 * Een initialisatielijst als gegevens: `{ { "gate", MMB_GATE, 0, {} }, … }` → [["gate", "MMB_GATE", "0", []], …].
 * Teksten zonder aanhalingstekens, de rest als broncode. Voor tabellen van poorten en controls (stap 7).
 */
function lijstWaarde(n, diepte = 0) {
  if (!n) return undefined;
  if (n.type === "initializer_list") return diepte > 4 ? [] : n.namedChildren.filter((c) => c.type !== "comment").slice(0, 400).map((c) => lijstWaarde(c, diepte + 1));
  if (n.type === "string_literal") return n.namedChildren.filter((c) => c.type === "string_content").map((c) => c.text).join("");
  return kap(n.text.replace(/\s+/g, " ").trim());
}

/** Een functie of methode (definitie of alleen declaratie). */
function functie(n, d, extra = {}) {
  const { naam, functie: fd, suffix } = pel(d);
  if (!fd) return null;
  const lijf = veld(n, "body");
  const params = parameters(fd);
  const specs = veld(fd, "declarator") ? fd.children : [];
  const wat = (t) => specs.some((c) => c.type === "virtual_specifier" && c.text === t);
  const type = veld(n, "type");
  const leeg = (v) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== null && !(Array.isArray(x) && !x.length)));
  const kale = String(naam || "").split("::").pop();
  return leeg({
    naam: kale, scope: String(naam || "").includes("::") ? String(naam).split("::").slice(0, -1).join("::") : undefined,
    regel: regel(n), eind: eind(n),
    soort: kale.startsWith("~") ? "destructor" : kale.startsWith("operator") ? "operator" : !type ? "constructor" : "functie",
    terug: type ? kap([...n.children.filter((c) => c.type === "type_qualifier").map((c) => c.text), type.text].join(" ") + suffix) : undefined,
    parameters: params,
    ...kenmerken(n),
    query: fd.children.some((c) => c.type === "type_qualifier" && c.text === "const") || undefined,
    override: wat("override") || undefined,
    final: wat("final") || undefined,
    abstract: (n.type === "field_declaration" || n.type === "declaration") && veld(n, "default_value")?.text === "0" ? true : undefined,
    standaard: n.namedChildren.some((c) => c.type === "default_method_clause") || undefined,
    verwijderd: n.namedChildren.some((c) => c.type === "delete_method_clause") || undefined,
    definitie: !!lijf || undefined,
    vergelijkingen: vergelijkingen(lijf, params.map((p) => p.naam).filter(Boolean)),
    aanroepen: aanroepen(lijf),
    doc: doc(n) || undefined,
    ...extra,
  });
}

function enumeratie(n, ns, extra = {}) {
  const lijst = veld(n, "body");
  return {
    naam: veld(n, "name")?.text || null, namespace: ns || undefined, regel: regel(n), eind: eind(n),
    scoped: heeft(n, "class") || heeft(n, "struct") || undefined,
    basis: tekst(veld(n, "base")) || undefined,
    waarden: (lijst?.namedChildren || []).filter((e) => e.type === "enumerator").map((e) => ({ naam: veld(e, "name")?.text, waarde: tekst(veld(e, "value")) || undefined })),
    doc: doc(n) || undefined, ...extra,
  };
}

/** Een veld of methode in een klasse; kan meerdere declaratoren hebben (`int a, b;`). */
function lid(n, k, toegang) {
  // Per declarator zijn eigen standaardwaarde: `float a = 0.0f, b{1.0f};` (default_value volgt hem).
  const paren = [];
  for (let i = 0; i < n.childCount; i++) {
    const veldnaam = n.fieldNameForChild(i);
    if (veldnaam === "declarator") paren.push({ d: n.child(i), standaard: null });
    else if (veldnaam === "default_value" && paren.length) paren[paren.length - 1].standaard = n.child(i);
  }
  for (const { d, standaard } of paren) {
    const { functie: fd, naam, suffix, waarde } = pel(d);
    if (fd) {
      const f = functie(n, d, { zichtbaarheid: toegang });
      if (f) k.methoden.push(f);
    } else if (naam) {
      k.attributen.push({
        naam, regel: regel(n), type: kap([...n.children.filter((c) => c.type === "type_qualifier").map((c) => c.text), veld(n, "type")?.text].filter(Boolean).join(" ") + suffix),
        zichtbaarheid: toegang, ...kenmerken(n),
        waarde: tekst(waarde || standaard) || undefined, doc: doc(n) || undefined,
      });
    }
  }
}

/** Een klasse, struct of union met haar leden. `template` = de templateparameters als tekst. */
function klasse(n, ns, template = null) {
  const soort = n.type.replace(/_specifier$/, "");
  const basis = [];
  const clause = n.namedChildren.find((c) => c.type === "base_class_clause");
  if (clause) {
    let toegang = soort === "class" ? "private" : "public", virtueel = false;
    for (const c of clause.children) {
      if (c.type === "access_specifier") toegang = c.text;
      else if (c.text === "virtual") virtueel = true;
      else if (c.text === ",") { toegang = soort === "class" ? "private" : "public"; virtueel = false; }
      else if (c.isNamed && c.type !== "comment") basis.push(virtueel ? { naam: kap(c.text), toegang, virtueel } : { naam: kap(c.text), toegang });
    }
  }
  const k = {
    naam: veld(n, "name")?.text || null, namespace: ns || undefined, soort, regel: regel(n), eind: eind(n),
    template: template || undefined, basis,
    attributen: [], methoden: [], binnen: [], enums: [], aliassen: [], vrienden: [],
    final: n.namedChildren.some((c) => c.type === "virtual_specifier" && c.text === "final") || undefined,
    doc: doc(n) || undefined,
  };
  let toegang = soort === "class" ? "private" : "public";
  for (const c of leden(veld(n, "body"))) {
    if (c.type === "access_specifier") { toegang = c.text.replace(/:$/, "").trim(); continue; }
    if (c.type === "comment") continue;
    let decl = c, tmpl = null;
    if (c.type === "template_declaration") { tmpl = tekst(veld(c, "parameters"))?.replace(/^<|>$/g, "").trim() || ""; decl = c.namedChildren.find((x) => x.type !== "template_parameter_list") || c; }
    const type = veld(decl, "type");
    if (decl.type === "friend_declaration") { k.vrienden.push(tekst(decl.namedChildren[0])); continue; }
    if (decl.type === "alias_declaration" || decl.type === "type_definition") { k.aliassen.push(alias(decl, null, { zichtbaarheid: toegang })); continue; }
    // geneste klasse/enum: als type van een declaratie (`struct X { … };` of `enum class Y { … } y;`)
    if (type && /^(class|struct|union)_specifier$/.test(type.type) && veld(type, "body")) k.binnen.push({ ...klasse(type, ns, tmpl), zichtbaarheid: toegang });
    if (type?.type === "enum_specifier" && veld(type, "body")) k.enums.push(enumeratie(type, ns, { zichtbaarheid: toegang }));
    if (/^(class|struct|union)_specifier$/.test(decl.type) && veld(decl, "body")) { k.binnen.push({ ...klasse(decl, ns, tmpl), zichtbaarheid: toegang }); continue; }
    if (decl.type === "enum_specifier" && veld(decl, "body")) { k.enums.push(enumeratie(decl, ns, { zichtbaarheid: toegang })); continue; }
    if (["field_declaration", "function_definition", "declaration"].includes(decl.type)) {
      const voor = k.methoden.length;
      lid(decl, k, toegang);
      if (tmpl !== null) for (const m of k.methoden.slice(voor)) m.template = tmpl;
    }
  }
  return k;
}

function alias(n, ns, extra = {}) {
  if (n.type === "alias_declaration") return { naam: veld(n, "name")?.text, namespace: ns || undefined, type: tekst(veld(n, "type")), regel: regel(n), doc: doc(n) || undefined, ...extra };
  const d = veld(n, "declarator");
  return { naam: d ? pel(d).naam : null, namespace: ns || undefined, type: tekst(veld(n, "type")), regel: regel(n), typedef: true, doc: doc(n) || undefined, ...extra };
}

/** Eén bestand: de samenvatting. */
export function samenvat(bron) {
  const boom = parser.parse(bron);
  const s = { imports: [], namespaces: [], klassen: [], enums: [], functies: [], aliassen: [], variabelen: [], macros: [], regels: bron.split("\n").length, doc: "", fouten: 0 };
  const eersteCommentaar = boom.rootNode.namedChildren.find((c) => c.type === "comment");
  if (eersteCommentaar && eersteCommentaar.startPosition.row < 5) s.doc = eersteCommentaar.text.replace(/^\/\*+|\*+\/$/g, "").replace(/^\s*(\*|\/\/+)\s?/gm, "").replace(/\r/g, "").trim().slice(0, 400);
  s.fouten = boom.rootNode.descendantsOfType("ERROR").length;

  const loop = (blok, ns) => {
    for (const c of leden(blok)) {
      let decl = c, tmpl = null;
      if (c.type === "template_declaration") { tmpl = tekst(veld(c, "parameters"))?.replace(/^<|>$/g, "").trim() || ""; decl = c.namedChildren.find((x) => x.type !== "template_parameter_list") || c; }
      switch (decl.type) {
        case "preproc_include": {
          const p = veld(decl, "path");
          if (p) s.imports.push({ pad: p.text.replace(/^["<]|[">]$/g, ""), systeem: p.type === "system_lib_string" || undefined, regel: regel(decl) });
          break;
        }
        case "preproc_def": case "preproc_function_def":
          s.macros.push({ naam: veld(decl, "name")?.text, regel: regel(decl), waarde: tekst(veld(decl, "value")) || undefined });
          break;
        case "namespace_definition": {
          const naam = veld(decl, "name")?.text?.replace(/\s+/g, "") || "";
          const vol = [ns, naam].filter(Boolean).join("::");
          if (vol && !s.namespaces.includes(vol)) s.namespaces.push(vol);
          loop(veld(decl, "body"), vol || ns);
          break;
        }
        case "linkage_specification": // extern "C" { … }
          loop(veld(decl, "body"), ns);
          break;
        case "class_specifier": case "struct_specifier": case "union_specifier":
          if (veld(decl, "body")) s.klassen.push(klasse(decl, ns, tmpl));
          break;
        case "enum_specifier":
          if (veld(decl, "body")) s.enums.push(enumeratie(decl, ns));
          break;
        case "alias_declaration": case "type_definition": {
          const t = veld(decl, "type");
          const a = alias(decl, ns);
          if (t && /^(class|struct|union)_specifier$/.test(t.type) && veld(t, "body")) {
            const k = klasse(t, ns, tmpl);
            if (!k.naam) k.naam = a.naam; // typedef struct { … } X;  — de struct heet X
            s.klassen.push(k);
          }
          s.aliassen.push(a);
          break;
        }
        case "function_definition": case "declaration": {
          const t = veld(decl, "type");
          if (t && /^(class|struct|union)_specifier$/.test(t.type) && veld(t, "body")) s.klassen.push(klasse(t, ns, tmpl));
          if (t?.type === "enum_specifier" && veld(t, "body")) s.enums.push(enumeratie(t, ns));
          for (const d of decl.childrenForFieldName("declarator")) {
            if (!d) continue;
            const { functie: fd, naam, suffix, waarde } = pel(d);
            if (fd) { const f = functie(decl, d, { namespace: ns || undefined, template: tmpl ?? undefined }); if (f) s.functies.push(f); }
            else if (naam) s.variabelen.push({ naam, namespace: ns || undefined, regel: regel(decl), type: kap([...decl.children.filter((x) => x.type === "type_qualifier").map((x) => x.text), t?.text].filter(Boolean).join(" ") + suffix), ...kenmerken(decl), waarde: tekst(waarde) || undefined, ...(waarde?.type === "initializer_list" || waarde?.type === "string_literal" ? { gegevens: lijstWaarde(waarde) } : {}) });
          }
          break;
        }
        default: break;
      }
    }
  };
  loop(boom.rootNode, "");
  boom.delete();
  return s;
}

/** De extensies die deze lezer leest. Een .h kan C of C++ zijn; de grammatica van C++ leest allebei. */
export const CPP_EXTENSIES = /\.(c|cc|cpp|cxx|c\+\+|h|hh|hpp|hxx|ipp|inl|ino)$/i;

/**
 * Samenvatting van een reeks bestanden. `lees(pad)` geeft de tekst (null = overslaan).
 * @returns {Promise<{syntax: Record<string, any>, reden?: string}>}
 */
export async function samenvatBestanden(paden, lees) {
  const { parser: p, reden } = await laadParser();
  if (!p) return { syntax: {}, reden };
  const syntax = {};
  for (const pad of paden) {
    const t = lees(pad);
    if (t === null || t === undefined) continue;
    try { syntax[pad] = samenvat(t); } catch (e) { syntax[pad] = { fout: `${e?.name || "Error"}: ${String(e?.message || e).slice(0, 200)}` }; }
  }
  return { syntax };
}
