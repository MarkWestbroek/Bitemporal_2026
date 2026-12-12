// cpp.mjs (herkenner) — wat de C++-feiten betekenen (plan "C++ als UML", stap 4).
//
// Twee lagen:
//   1. Algemene C++-regels, voor elke repo (plan §2): de rol van een klasse (interface, datatype,
//      abstract, klasse), een namespace met vrije functies als «utility», en verbanden uit de leden:
//      een lid van een bekende klasse is compositie (waarde, unique_ptr, array, vector), een pointer of
//      verwijzing is een associatie.
//   2. Een catalogus per codebasis (gegevens, geen code; aan te reiken met --catalogus). Die zegt wat in
//      díe code een moduletype, een poort of een control is: een niet-abstracte afstammeling van een
//      basisklasse, met zijn typeId uit een attribuut, en poorten en controls uit de stringvergelijkingen
//      in bepaalde methoden. Zo doet de herkenner op de syntaxboom wat een codebasis anders met regexen
//      doet. Noemt de catalogus een contract (JSON), dan meldt hij waar code en contract uiteenlopen.
//
// Een catalogus met namen uit een besloten codebasis hoort niet in deze (publieke) repo: geef hem mee
// van buiten. In de repo staat alleen de catalogus van de proefrepo (test/fixture/cppmini.catalogus.json).
import fs from "node:fs";

const kaal = (sleutel) => String(sleutel).replace(/@.*$/, "");

/** Het type van een lid zonder versiering: `const std::unique_ptr<Foo>&` → {naam: "Foo", bezit: true}. */
export function lidType(type) {
  let t = String(type || "").replace(/\b(const|volatile|mutable|static|constexpr|inline)\b/g, "").trim();
  let bezit = true, veel = false;
  const pointer = /[*&]\s*$/.test(t);
  t = t.replace(/[*&\s]+$/, "");
  const sjabloon = t.match(/^(?:std::)?(unique_ptr|shared_ptr|weak_ptr|optional|vector|array|deque|list|span)\s*<\s*([^,<>]+)/);
  if (sjabloon) {
    const [, soort, binnen] = sjabloon;
    if (soort === "shared_ptr" || soort === "weak_ptr" || soort === "span") bezit = false;
    if (["vector", "array", "deque", "list", "span"].includes(soort)) veel = true;
    t = binnen.trim().replace(/[*&\s]+$/, "");
    if (/[*&]$/.test(binnen.trim())) bezit = false;
  }
  if (pointer) bezit = false;
  return { naam: t.replace(/<.*$/, "").trim(), bezit, veel };
}

/**
 * @param {*} feiten
 * @param {*} cpp - wat lezers/cpp.mjs teruggaf
 * @param {{catalogi?: string[]}} [opties] - paden naar catalogusbestanden (JSON)
 */
export function herkenCpp(repo, feiten, cpp, { catalogi = [] } = {}) {
  if (!cpp) return null;
  const { syntax, klassen, zoekKlasse, isExtern, isTest } = cpp;
  const eigen = [...klassen.values()].filter((d) => !isExtern(d.bestand) && !isTest(d.bestand));

  // ── 1. algemene regels ─────────────────────────────────────────────────────────────────────
  for (const d of eigen) {
    const { k } = d;
    const methoden = k.methoden.filter((m) => !["constructor", "destructor"].includes(m.soort));
    // Interface: alleen pure virtuele methoden, geen velden, en geen basis die zelf iets uitvoert
    // (Envelope : CvModule met alleen `= 0` is een abstracte klasse, geen interface).
    const basisIsInterface = k.basis.every((b) => { const doel = zoekKlasse(b.naam, d.ns, d.bestand); const x = doel && klassen.get(doel); return x && x.k.methoden.filter((m) => !["constructor", "destructor"].includes(m.soort)).every((m) => m.abstract) && !x.k.attributen.some((a) => !a.statisch); });
    const rol = methoden.length && methoden.every((m) => m.abstract) && !k.attributen.some((a) => !a.statisch) && basisIsInterface
      ? "interface"
      : !methoden.length && k.attributen.length && k.attributen.every((a) => a.zichtbaarheid === "public") && !k.basis.length
        ? "datatype"
        : methoden.some((m) => m.abstract) ? "abstract" : "klasse";
    feiten.knoop("cppKlasse", d.sleutel, { rol });
    for (const a of k.attributen) {
      if (a.statisch) continue;
      const t = lidType(a.type);
      const doel = t.naam && zoekKlasse(t.naam, d.ns, d.bestand);
      if (!doel || doel === d.sleutel) continue;
      feiten.verband(t.bezit ? "bevat" : "verwijstNaar", `cppKlasse:${d.sleutel}`, `cppKlasse:${doel}`, { naam: a.naam, veel: t.veel || undefined }, { bestand: d.bestand, regel: a.regel });
    }
  }
  // «utility»: vrije functies per namespace (eigen code, geen definities van methoden)
  const vrij = new Map();
  for (const [b, s] of Object.entries(syntax)) {
    if (isExtern(b) || isTest(b)) continue;
    for (const f of s.functies) if (!f.scope && f.namespace && f.naam !== "main") (vrij.get(f.namespace) || vrij.set(f.namespace, new Set()).get(f.namespace)).add(f.naam);
  }
  for (const [ns, namen] of vrij) feiten.knoop("namespace", ns, { vrijeFuncties: [...namen].sort() });

  // ── 2. catalogi ────────────────────────────────────────────────────────────────────────────
  const resultaat = { moduletypen: [] };
  for (const pad of catalogi) {
    let cat;
    try { cat = JSON.parse(fs.readFileSync(pad, "utf8")); } catch (e) { feiten.meld("cpp-catalogus", `Catalogus niet te lezen: ${pad} (${e.message})`); continue; }
    if (cat.taal && cat.taal !== "cpp") continue;
    feiten.meld("cpp-catalogus", `Catalogus "${cat.naam || pad}" toegepast.`);
    // Keuzes voor de bouwers (stap 5): welke namespaces in de klassendiagrammen, waar de wasm staat, de klok.
    if (cat.structuur) resultaat.structuur = { ...(resultaat.structuur || {}), ...cat.structuur };
    if (cat.uitrol) resultaat.uitrol = { ...(resultaat.uitrol || {}), ...cat.uitrol };
    if (cat.klok) resultaat.klok = { ...(resultaat.klok || {}), ...cat.klok };
    for (const regel of cat.moduletypen || []) resultaat.moduletypen.push(...pasModuletypenToe(regel, cat, { repo, feiten, cpp, eigen }));
  }
  return resultaat;
}

/** Afstammelingen van een basisklasse (sleutel), via de erft-verbanden. */
function afstammelingen(feiten, basisSleutels) {
  const kinderen = new Map();
  for (const v of feiten.verbanden) if (v.soort === "erft") (kinderen.get(v.naar) || kinderen.set(v.naar, []).get(v.naar)).push(v.van);
  const uit = new Set(), rij = basisSleutels.map((s) => `cppKlasse:${s}`);
  while (rij.length) for (const k of kinderen.get(rij.shift()) || []) if (!uit.has(k)) { uit.add(k); rij.push(k); }
  return uit;
}

/** De ouders van een klasse, dichtstbij eerst. */
function voorouders(feiten, id) {
  const uit = [], rij = [id], gezien = new Set([id]);
  while (rij.length) for (const v of feiten.vanuit(rij.shift(), "erft")) if (!gezien.has(v.naar)) { gezien.add(v.naar); uit.push(v.naar); rij.push(v.naar); }
  return uit;
}

function pasModuletypenToe(regel, cat, { repo, feiten, cpp, eigen }) {
  const { syntax, klassen, eenheidVan } = cpp;
  const basis = [...klassen.keys()].filter((s) => kaal(s) === regel.basis);
  if (!basis.length) { feiten.meld("cpp-catalogus", `Basisklasse ${regel.basis} niet gevonden; regel "${regel.naam || "moduletype"}" niet toegepast.`); return []; }
  const kandidaten = afstammelingen(feiten, basis);
  const term = regel.naam || "moduletype";

  /** Een methode van een klasse: in de klasse (inline of declaratie) en/of buiten de klasse in dezelfde eenheid. */
  const methode = (d, naam) => {
    const binnen = d.k.methoden.filter((m) => m.naam === naam);
    const buiten = [];
    for (const [b, s] of Object.entries(syntax)) {
      if (eenheidVan(b) !== d.eenheid) continue;
      for (const f of s.functies) if (f.naam === naam && f.scope && f.scope.split("::").pop() === d.naam && (f.namespace || "") === (d.ns || "")) buiten.push({ ...f, bestand: b });
    }
    return [...binnen.map((m) => ({ ...m, bestand: d.bestand })), ...buiten];
  };
  /** De dichtstbijzijnde klasse in de keten (zelf, dan voorouders) die de methode heeft. */
  const vanKeten = (d, naam) => {
    for (const id of [`cppKlasse:${d.sleutel}`, ...voorouders(feiten, `cppKlasse:${d.sleutel}`)]) {
      const x = klassen.get(id.replace(/^cppKlasse:/, ""));
      if (!x) continue;
      const m = methode(x, naam);
      if (m.length) return { klasse: x, varianten: m };
    }
    return null;
  };
  // Hulpfuncties (`cvPortIs(portId, "rate")`): de catalogus zegt welke namen ze dekken, met {w} voor de
  // tekst ("{w}", "{w}_cv"). Een onbekende hulpfunctie wordt één keer gemeld.
  const hulp = regel.hulpfuncties || {};
  const onbekend = new Map();
  const vergelijkingenVan = (varianten, index = 0) => {
    const uit = [];
    for (const m of varianten) {
      const p = (m.parameters || [])[index]?.naam;
      for (const v of m.vergelijkingen || []) {
        if ((p && v.parameter !== p) || v.ontkend) continue;
        if (!v.functie) { uit.push({ ...v, bestand: m.bestand }); continue; }
        const naam = v.functie.split(/::|\.|->/).pop();
        if (hulp[naam]) for (const sjabloon of [].concat(hulp[naam])) uit.push({ ...v, waarde: sjabloon.replace(/\{w\}/g, v.waarde), bestand: m.bestand, hulpVan: v.waarde });
        else onbekend.set(naam, (onbekend.get(naam) || 0) + 1);
      }
    }
    return uit;
  };
  const soortUit = (gevolg, kaart = {}) => {
    if (!gevolg) return null;
    for (const [patroon, soort] of Object.entries(kaart)) if (gevolg === patroon || gevolg.includes(patroon)) return soort;
    return null;
  };

  const gevonden = [];
  for (const id of kandidaten) {
    const d = klassen.get(id.replace(/^cppKlasse:/, ""));
    if (!d || !eigen.includes(d)) continue;
    // Abstract: ergens in de keten een `= 0` die geen klasse dichterbij (of de klasse zelf) invult.
    const keten = [d, ...voorouders(feiten, id).map((v) => klassen.get(v.replace(/^cppKlasse:/, ""))).filter(Boolean)];
    const vult = (x, naam) => x.k.methoden.some((m) => m.naam === naam && !m.abstract) || methode(x, naam).some((m) => m.definitie);
    const abstract = keten.some((x, i) => x.k.methoden.some((m) => m.abstract && !keten.slice(0, i).some((y) => vult(y, m.naam))));
    if (regel.alleenConcreet !== false && abstract) continue;

    const attr = regel.typeId?.attribuut;
    const tid = attr ? d.k.attributen.find((a) => a.naam === attr) : null;
    const typeId = tid?.waarde ? tid.waarde.replace(/^"|"$/g, "") : null;
    if (regel.typeId?.verplicht && !typeId) continue;

    // poorten: per methode uit de catalogus, samengevoegd op (richting, naam)
    const poorten = new Map();
    // Aliassen: wat één hulpfunctie dekt (`cvPortIs(portId, "rate")` → rate en rate_cv), en in een methode
    // met `aliassen: true` in de catalogus namen in dezelfde voorwaarde met hetzelfde gevolg
    // (`portId == "in_l" || portId == "in"` → dezelfde stroom). Niet in een soort-methode: daar hebben
    // verschillende poorten hetzelfde gevolg (`PortKind::Cv`).
    const aliasGroep = new Map();
    for (const pr of regel.poorten || []) {
      const m = vanKeten(d, pr.methode);
      if (!m) continue;
      for (const v of vergelijkingenVan(m.varianten, pr.parameter || 0)) {
        const sleutel = `${pr.richting || ""}:${v.waarde}`;
        const groep = v.hulpVan !== undefined ? `${pr.richting || ""}|hulp|${v.bestand}|${v.regel}|${v.hulpVan}` : pr.aliassen ? `${pr.richting || ""}|${pr.methode}|${v.bestand}|${v.regel}|${v.gevolg ?? ""}` : null;
        if (groep) (aliasGroep.get(groep) || aliasGroep.set(groep, new Set()).get(groep)).add(v.waarde);
        const oud = poorten.get(sleutel) || { naam: v.waarde, richting: pr.richting || null, soort: null, bron: { bestand: v.bestand, regel: v.regel }, methoden: [] };
        oud.soort ||= pr.soort || soortUit(v.gevolg, pr.soortUitGevolg);
        if (!oud.methoden.includes(pr.methode)) oud.methoden.push(pr.methode);
        poorten.set(sleutel, oud);
      }
    }
    for (const [groep, namen] of aliasGroep) if (namen.size > 1) {
      const richting = groep.split("|")[0];
      for (const n of namen) { const p = poorten.get(`${richting}:${n}`); if (p) p.aliassen = [...new Set([...(p.aliassen || []), ...[...namen].filter((x) => x !== n)])]; }
    }
    // fijner dan de code: soort op naam (bv. trig → trigger, waar de code alleen gate kent)
    for (const p of poorten.values()) {
      const naarNaam = Object.entries(regel.soortOpNaam || {}).find(([re]) => new RegExp(re).test(p.naam));
      if (naarNaam && (!naarNaam[1].alleenAls || naarNaam[1].alleenAls === p.soort)) p.soort = naarNaam[1].soort || naarNaam[1];
    }
    const controls = new Map();
    for (const cr of regel.controls || []) {
      const m = vanKeten(d, cr.methode);
      if (!m) continue;
      for (const v of vergelijkingenVan(m.varianten, cr.parameter || 0)) if (!controls.has(v.waarde)) controls.set(v.waarde, { naam: v.waarde, bron: { bestand: v.bestand, regel: v.regel } });
    }
    const registreert = regel.registratie ? methode(d, regel.registratie.methode).length > 0 : undefined;

    const mid = feiten.knoop("moduletype", typeId || d.sleutel, {
      naam: d.naam, term, typeId, klasse: `cppKlasse:${d.sleutel}`, eenheid: d.eenheid || null,
      poorten: [...poorten.values()].map((p) => ({ naam: p.naam, richting: p.richting, soort: p.soort || null, ...(p.aliassen?.length ? { aliassen: p.aliassen } : {}) })),
      controls: [...controls.keys()],
      registreert,
    }, { bestand: d.bestand, regel: d.k.regel });
    feiten.verband("realiseert", `cppKlasse:${d.sleutel}`, mid, {}, { bestand: d.bestand, regel: d.k.regel });
    for (const p of poorten.values()) {
      const pid = feiten.knoop("poort", `${typeId || d.sleutel}/${p.richting || "?"}/${p.naam}`, { naam: p.naam, richting: p.richting, soort: p.soort || null, moduletype: mid, methoden: p.methoden }, p.bron);
      feiten.verband("heeftPoort", mid, pid, {});
    }
    for (const c of controls.values()) {
      const cid = feiten.knoop("control", `${typeId || d.sleutel}/${c.naam}`, { naam: c.naam, moduletype: mid }, c.bron);
      feiten.verband("heeftControl", mid, cid, {});
    }
    gevonden.push(mid);
  }
  for (const [naam, n] of onbekend) feiten.meld("cpp-catalogus", `Hulpfunctie ${naam} vergelijkt ${n} keer een poort- of controlnaam met een tekst, maar staat niet in de catalogus (hulpfuncties): die namen zijn niet meegeteld.`);
  if (regel.wasm) vergelijkWasm(regel.wasm, cpp, feiten, gevonden);
  if (cat.contract && regel.contract !== false) vergelijkContract(cat.contract, repo, feiten, gevonden);
  return gevonden;
}

/** Leg de herkende moduletypen naast een contract (JSON in de repo) en meld de verschillen. */
function vergelijkContract(c, repo, feiten, gevonden) {
  const tekst = repo.lees(c.bestand);
  if (!tekst) { feiten.meld("cpp-contract", `Contract ${c.bestand} niet gevonden.`); return; }
  let lijst;
  try {
    let j = JSON.parse(tekst);
    for (const stap of String(c.pad || "").split(".").filter(Boolean)) j = j?.[stap];
    lijst = Array.isArray(j) ? j : Object.values(j || {});
  } catch (e) { feiten.meld("cpp-contract", `Contract ${c.bestand} is geen JSON (${e.message}).`); return; }
  const veld = { typeId: c.typeId || "typeId", poorten: c.poorten || "ports", controls: c.controls || "controls" };
  const contract = new Map(lijst.filter((x) => x && x[veld.typeId]).map((x) => [x[veld.typeId], x]));
  const code = new Map(gevonden.map((id) => feiten.knopen.get(id)).filter((m) => m.typeId).map((m) => [m.typeId, m]));
  const bron = { bestand: c.bestand };
  let verschillen = 0;
  for (const [tid, m] of code) {
    const x = contract.get(tid);
    if (!x) { feiten.meld("cpp-contract", `${tid} (${m.naam}) staat in de code, niet in het contract.`, m.bron); verschillen++; continue; }
    const vergelijk = (soort, inCode, inContract) => {
      const a = new Set(inCode), b = new Set(inContract || []);
      const alleenCode = [...a].filter((n) => !b.has(n)), alleenContract = [...b].filter((n) => !a.has(n));
      if (alleenCode.length || alleenContract.length) {
        verschillen++;
        feiten.meld("cpp-contract", `${tid}: ${soort}${alleenCode.length ? ` alleen in de code: ${alleenCode.join(", ")}` : ""}${alleenCode.length && alleenContract.length ? ";" : ""}${alleenContract.length ? ` alleen in het contract: ${alleenContract.join(", ")}` : ""}.`, m.bron);
      }
    };
    vergelijk("poorten", m.poorten.map((p) => p.naam), x[veld.poorten]);
    vergelijk("controls", m.controls, x[veld.controls]);
  }
  for (const [tid] of contract) if (!code.has(tid)) { feiten.meld("cpp-contract", `${tid} staat in het contract, niet als ${gevonden.length ? "herkend moduletype" : "moduletype"} in de code.`, bron); verschillen++; }
  feiten.knoop("contract", c.bestand, { moduletypen: contract.size, herkend: code.size, verschillen }, bron);
}


/** Past een pad op een patroon met * (`tools/mmb-wasm/*_wasm.cc`)? */
const padPast = (patroon, pad) => new RegExp(`^${String(patroon).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*")}$`).test(pad);

/**
 * Tweede bron voor de poorten (plan "C++ als UML", stap 7): een tabel per module in een ander deel van de
 * repo (bij MusicBrain de wasm-wrappers). De catalogus noemt de bestanden, de namen van de variabelen en
 * hoe een soort heet. Per moduletype: de poorten en controls naast die uit de code, met een melding
 * per verschil. Wat de tabel noemt zonder moduletype in de code, wordt ook gemeld.
 */
function vergelijkWasm(w, cpp, feiten, gevonden) {
  const opTypeId = new Map(gevonden.map((id) => feiten.knopen.get(id)).filter((m) => m.typeId).map((m) => [m.typeId, m]));
  const soort = w.soort || {};
  const tabel = (vars, naam, richting) => {
    const v = vars.find((x) => x.naam === naam);
    return Array.isArray(v?.gegevens) ? v.gegevens.filter((r) => Array.isArray(r) && typeof r[0] === "string" && r[0]).map((r) => ({ naam: r[0], richting, soort: soort[r[1]] || null })) : [];
  };
  let modules = 0, verschillen = 0;
  for (const [bestand, s] of Object.entries(cpp.syntax)) {
    if (!padPast(w.bestanden, bestand)) continue;
    const vars = s.variabelen || [];
    const tid = vars.find((x) => x.naam === (w.typeId || "MMB_TYPE_ID"))?.gegevens;
    if (typeof tid !== "string" || !tid) continue;
    modules += 1;
    const poorten = [...tabel(vars, w.ingangen || "MMB_INPUTS", "in"), ...tabel(vars, w.uitgangen || "MMB_OUTPUTS", "uit")];
    const controls = (vars.find((x) => x.naam === (w.controls || "MMB_CONTROLS"))?.gegevens || []).filter((r) => Array.isArray(r) && typeof r[0] === "string").map((r) => r[0]);
    const bron = { bestand, regel: vars.find((x) => x.naam === (w.typeId || "MMB_TYPE_ID"))?.regel };
    const m = opTypeId.get(tid);
    if (!m) { feiten.meld("cpp-wasm", `${tid} heeft een wasm-module (${bestand}), maar geen moduletype in de code.`, bron); verschillen++; continue; }
    feiten.knoop("moduletype", m.sleutel, { wasm: { bestand, poorten, controls } });
    const sleutel = (p) => `${p.richting}:${p.naam}`;
    const inCode = new Map(m.poorten.map((p) => [sleutel(p), p])), inWasm = new Map(poorten.map((p) => [sleutel(p), p]));
    // Een poort uit de code telt als aanwezig als hij of een alias in de wasm staat.
    const gedekt = (k) => inWasm.has(k) || (inCode.get(k).aliassen || []).some((a) => inWasm.has(`${inCode.get(k).richting}:${a}`));
    const alleenCode = [...inCode.keys()].filter((k) => !gedekt(k)), alleenWasm = [...inWasm.keys()].filter((k) => !inCode.has(k));
    // Soort: het model mag fijner zijn (trigger is in de wasm een gate).
    const anders = [...inCode.keys()].filter((k) => inWasm.has(k) && inCode.get(k).soort && inWasm.get(k).soort && inCode.get(k).soort !== inWasm.get(k).soort && !(inCode.get(k).soort === "trigger" && inWasm.get(k).soort === "gate"));
    const cAlleenCode = m.controls.filter((c) => !controls.includes(c)), cAlleenWasm = controls.filter((c) => !m.controls.includes(c));
    const delen = [
      alleenWasm.length ? `poorten alleen in de wasm: ${alleenWasm.join(", ")}` : "",
      alleenCode.length ? `poorten alleen in de code: ${alleenCode.join(", ")}` : "",
      anders.length ? `andere soort: ${anders.map((k) => `${k} (${inCode.get(k).soort} / ${inWasm.get(k).soort})`).join(", ")}` : "",
      cAlleenWasm.length ? `controls alleen in de wasm: ${cAlleenWasm.join(", ")}` : "",
      cAlleenCode.length ? `controls alleen in de code: ${cAlleenCode.join(", ")}` : "",
    ].filter(Boolean);
    if (delen.length) { verschillen++; feiten.meld("cpp-wasm", `${tid}: ${delen.join("; ")}.`, bron); }
  }
  feiten.knoop("tweedeBron", w.bestanden, { modules, verschillen, herkend: opTypeId.size }, null);
}
