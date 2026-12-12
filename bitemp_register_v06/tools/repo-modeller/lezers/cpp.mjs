// cpp.mjs — de C- en C++-code als feiten: bronbestanden, wie wat include't, namespaces, klassen en
// wie van wie erft. De syntax komt uit syntax/cpp_syntax.mjs (tree-sitter: ontleden, niet uitvoeren,
// geen build). De samenvatting per bestand blijft bewaard voor de herkenners (stap 4: poorten,
// controls, moduletypen uit een catalogus per codebasis).
//
// Bouweenheden: een repo kan meer programma's en bibliotheken bevatten die elk hun eigen kopie van
// dezelfde code meenemen (twee firmwares met een eigen `AudioModule.h`, elke bibliotheek een eigen
// stmlib). Een eenheid is een map met een buildbestand (platformio.ini, CMakeLists.txt, library.json,
// library.properties) of een map direct onder `lib/` (PlatformIO). Een bestand hoort bij de diepste
// eenheid erboven. Welke eenheden een eenheid gebruikt, volgt uit de includes.
//
// Wat deze lezer niet doet: macro's uitklappen, typen exact oplossen of templates instantiëren. Een
// basisklasse wordt op naam gevonden: eigen namespace en de omliggende, en daarbij eerst in de eigen
// eenheid, dan in de eenheden die zij gebruikt, dan uniek in de repo. Wat zo niet te vinden is,
// blijft een naam (extern, zoals `AudioStream`).
import { samenvatBestanden, CPP_EXTENSIES } from "../syntax/cpp_syntax.mjs";

const TEST = /(^|\/)(tests?|testing|unittests?)(\/|$)|(^|\/)test_[^/]*$|_tests?\.(c|cc|cpp|cxx)$/i;
// Meegeleverde code van anderen: gelezen, maar niet als eigen klassen in het model.
const EXTERN = /(^|\/)(third[_-]?party|external|extern|vendor|vendored|deps)(\/|$)/i;

const BUILD = /(^|\/)(platformio\.ini|CMakeLists\.txt|library\.json|library\.properties)$/;

/** Een gekwalificeerde naam opsplitsen: `mb::runtime::Module` → ["mb", "runtime", "Module"]. Templateargumenten vallen weg. */
const delen = (naam) => String(naam || "").replace(/<.*$/s, "").split("::").map((s) => s.trim()).filter(Boolean);

/**
 * @returns {Promise<null | {syntax, klassen: Map<string, any>, eenheden: Map<string, any>, eenheidVan(bestand): string, zoekKlasse(naam, ns, bestand?): string|null, bestandVan(include, vanuit): string|null, isTest(bestand): boolean, isExtern(bestand): boolean}>}
 */
export async function leesCpp(repo, feiten) {
  const bestanden = repo.bestanden.filter((p) => CPP_EXTENSIES.test(p));
  if (!bestanden.length) return null;
  const { syntax, reden } = await samenvatBestanden(bestanden, (p) => repo.lees(p));
  if (reden) { feiten.meld("cpp", `De C++-code is niet gelezen: tree-sitter is niet te laden (${reden}). Draai \`npm install\` in tools/repo-modeller.`); return null; }
  for (const [b, s] of Object.entries(syntax)) {
    if (s.fout) { feiten.meld("cpp", `Niet te ontleden: ${s.fout}`, { bestand: b }); delete syntax[b]; }
    else if (s.fouten > 0) feiten.meld("cpp", `${s.fouten} stuk(ken) niet herkend (vaak een macro); de rest is gelezen.`, { bestand: b });
  }
  const isTest = (b) => TEST.test(b);
  const isExtern = (b) => EXTERN.test(b);

  // ── includes: relatief aan het bestand, anders uniek op het eind van het pad ─────────────────
  const opNaam = new Map();
  for (const b of Object.keys(syntax)) {
    const naam = b.split("/").pop();
    (opNaam.get(naam) || opNaam.set(naam, []).get(naam)).push(b);
  }
  const normaal = (p) => {
    const uit = [];
    for (const d of p.split("/")) {
      if (d === "..") uit.pop();
      else if (d && d !== ".") uit.push(d);
    }
    return uit.join("/");
  };
  /** Het bestand in de repo dat een include bedoelt, of null (systeem of extern). `systeem` = `<…>`. */
  const bestandVan = (include, vanuit, systeem = false) => {
    const map = vanuit.split("/").slice(0, -1).join("/");
    const relatief = normaal(map ? `${map}/${include}` : include);
    if (syntax[relatief]) return relatief;
    let kandidaten = (opNaam.get(include.split("/").pop()) || []).filter((b) => b === include || b.endsWith(`/${include}`));
    // Een kale naam alleen dichtbij: anders wijst een systeemheader (<string.h>, <usb_midi.h>) of een
    // bestand dat niet in git staat ("secrets.h") naar een gelijknamig bestand van een ander programma.
    // Tussen aanhalingstekens mag het ook een bibliotheek zijn (PlatformIO zet lib/ op het pad).
    if (!include.includes("/")) kandidaten = kandidaten.filter((b) => eenheidVan(b) === eenheidVan(vanuit) || (!systeem && isBibliotheek(eenheidVan(b))));
    if (kandidaten.length === 1) return kandidaten[0];
    // meer dan één: de dichtstbijzijnde (langste gemeenschappelijke map met het bestand dat include't)
    if (kandidaten.length > 1) {
      const gemeen = (b) => { let i = 0; const a = b.split("/"), c = vanuit.split("/"); while (i < a.length && a[i] === c[i]) i++; return i; };
      return kandidaten.sort((a, b) => gemeen(b) - gemeen(a) || a.localeCompare(b))[0];
    }
    return null;
  };

  // ── bouweenheden ───────────────────────────────────────────────────────────────────────────
  /** @type {Map<string, {map: string, buildbestanden: string[], bestanden: number}>} */
  const eenheden = new Map();
  const eenheid = (map) => eenheden.get(map) || eenheden.set(map, { map, buildbestanden: [], bestanden: 0 }).get(map);
  for (const p of repo.bestanden) if (BUILD.test(p)) eenheid(p.split("/").slice(0, -1).join("/")).buildbestanden.push(p.split("/").pop());
  for (const b of Object.keys(syntax)) {
    const m = b.match(/^(.*?(?:^|\/)lib\/[^/]+)\//); // PlatformIO: elke map onder lib/ is een bibliotheek
    if (m) eenheid(m[1]);
  }
  /** Een bibliotheek: library.json/.properties, of een map direct onder lib/. */
  const isBibliotheek = (map) => !!map && (/(^|\/)lib\/[^/]+$/.test(map) || (eenheden.get(map)?.buildbestanden || []).some((b) => b.startsWith("library.")));
  const eenheidCache = new Map();
  /** De diepste eenheid boven een bestand ("" = de repo zelf). */
  const eenheidVan = (bestand) => {
    if (eenheidCache.has(bestand)) return eenheidCache.get(bestand);
    const d = bestand.split("/");
    let uit = "";
    for (let i = d.length - 1; i > 0; i--) { const map = d.slice(0, i).join("/"); if (eenheden.has(map)) { uit = map; break; } }
    eenheidCache.set(bestand, uit);
    return uit;
  };
  // Welke eenheid welke gebruikt: uit de includes, en hoe vaak een bestand ge-include wordt.
  const gebruikt = new Map();
  const includeTelling = new Map();
  for (const [b, s] of Object.entries(syntax)) {
    const e = eenheidVan(b);
    for (const inc of s.imports) {
      const doel = bestandVan(inc.pad, b, inc.systeem);
      if (!doel || doel === b) continue;
      includeTelling.set(doel, (includeTelling.get(doel) || 0) + 1);
      const ed = eenheidVan(doel);
      if (ed !== e) (gebruikt.get(e) || gebruikt.set(e, new Set()).get(e)).add(ed);
    }
  }
  /** De eenheden die een eenheid (direct of verder) gebruikt, dichtstbij eerst. */
  const bereik = (e) => {
    const uit = [], gezien = new Set([e]);
    let rij = [e];
    while (rij.length) {
      const volgende = [];
      for (const x of rij) for (const y of gebruikt.get(x) || []) if (!gezien.has(y)) { gezien.add(y); uit.push(y); volgende.push(y); }
      rij = volgende;
    }
    return uit;
  };

  // ── klassen, eerst allemaal verzamelen (een basisklasse kan later in de lijst staan) ─────────
  /** vol → definities, één per eenheid: {vol, naam, ns, bestand, eenheid, k, binnen, ook} */
  const definities = new Map();
  const opKaleNaam = new Map();
  const verzamel = (k, ns, bestand, buiten = []) => {
    if (!k.naam) return;
    const kaal = delen(k.naam).pop();
    const vol = [ns, ...buiten, ...delen(k.naam)].filter(Boolean).join("::");
    const e = eenheidVan(bestand);
    const lijst = definities.get(vol) || definities.set(vol, []).get(vol);
    const nieuw = { vol, naam: kaal, ns, bestand, eenheid: e, k, binnen: buiten.join("::") || null, ook: [] };
    const i = lijst.findIndex((x) => x.eenheid === e);
    if (i < 0) lijst.push(nieuw);
    else if (lijst[i].bestand !== bestand) {
      // Twee keer binnen één eenheid: die in het vaakst ge-include bestand telt (eigen code vóór meegeleverde).
      const oud = lijst[i];
      const gewicht = (b) => (isExtern(b) || isTest(b) ? -1e6 : 0) + (includeTelling.get(b) || 0);
      const [blijft, ander] = gewicht(bestand) > gewicht(oud.bestand) ? [nieuw, oud] : [oud, nieuw];
      blijft.ook = [...oud.ook, ander.bestand];
      lijst[i] = blijft;
    }
    (opKaleNaam.get(kaal) || opKaleNaam.set(kaal, new Set()).get(kaal)).add(vol);
    for (const b of k.binnen || []) verzamel(b, ns, bestand, [...buiten, kaal]);
  };
  for (const [b, s] of Object.entries(syntax)) for (const k of s.klassen) verzamel(k, k.namespace || "", b);

  // De sleutel van een klasse: de volle naam, met de eenheid erachter als dezelfde naam in meer
  // eenheden voorkomt (varianten, geen fout).
  /** @type {Map<string, any>} sleutel → definitie */
  const klassen = new Map();
  for (const [vol, lijst] of definities) for (const d of lijst) {
    d.sleutel = lijst.length > 1 ? `${vol}@${d.eenheid || "."}` : vol;
    d.varianten = lijst.length > 1 ? lijst.filter((x) => x !== d).map((x) => x.eenheid || ".") : [];
    klassen.set(d.sleutel, d);
    if (d.ook.length && !isExtern(d.bestand)) feiten.meld("cpp", `Klasse ${vol} staat binnen ${d.eenheid || "de repo"} ook in ${d.ook.join(", ")}; gekozen: deze (het vaakst ge-include). Lopen ze uiteen?`, { bestand: d.bestand, regel: d.k.regel });
  }

  /**
   * Zoekt een klassenaam zoals hij in namespace `ns` (en bestand `vanuit`) staat: eigen namespace en de
   * omliggende; per volle naam de definitie in de eigen eenheid, dan in wat die gebruikt, dan de enige.
   * Geeft de sleutel, of null.
   */
  const zoekKlasse = (naam, ns = "", vanuit = null) => {
    const d = delen(naam);
    if (!d.length) return null;
    const e = vanuit !== null ? eenheidVan(vanuit) : null;
    const kies = (vol) => {
      const lijst = definities.get(vol);
      if (!lijst?.length) return null;
      if (lijst.length === 1) return lijst[0].sleutel;
      if (e === null) return null;
      const volgorde = [e, ...bereik(e)];
      for (const x of volgorde) { const raak = lijst.find((y) => y.eenheid === x); if (raak) return raak.sleutel; }
      return null; // meer varianten, geen in bereik: niet raden
    };
    if (String(naam).startsWith("::")) return kies(d.join("::"));
    const nsDelen = delen(ns);
    for (let i = nsDelen.length; i >= 0; i--) {
      const raak = kies([...nsDelen.slice(0, i), ...d].join("::"));
      if (raak) return raak;
    }
    const uniek = [...(opKaleNaam.get(d.at(-1)) || [])].filter((v) => v.endsWith(d.join("::")));
    return uniek.length === 1 ? kies(uniek[0]) : null;
  };

  // ── feiten ─────────────────────────────────────────────────────────────────────────────────
  const nsTelling = new Map();
  for (const [bestand, s] of Object.entries(syntax)) {
    const e = eenheidVan(bestand);
    if (eenheden.has(e)) eenheden.get(e).bestanden += 1;
    const id = feiten.knoop("bronbestand", bestand, {
      taal: /\.(c)$/i.test(bestand) ? "C" : "C++", regels: s.regels, eenheid: e || null,
      klassen: s.klassen.length, functies: s.functies.length, namespaces: s.namespaces,
      test: isTest(bestand) || undefined, extern: isExtern(bestand) || undefined,
    }, { bestand, regel: 1 });
    for (const inc of s.imports) {
      const doel = bestandVan(inc.pad, bestand, inc.systeem);
      if (doel && doel !== bestand) feiten.verband("include", id, `bronbestand:${doel}`, {}, { bestand, regel: inc.regel });
    }
    if (isExtern(bestand) || isTest(bestand)) continue;
    for (const ns of s.namespaces) {
      const t = nsTelling.get(ns) || nsTelling.set(ns, { bestanden: new Set(), klassen: 0 }).get(ns);
      t.bestanden.add(bestand);
    }
  }
  for (const [map, x] of eenheden) {
    if (!x.bestanden) continue;
    const id = feiten.knoop("bouweenheid", map, {
      naam: map.split("/").pop(), buildbestanden: x.buildbestanden, bestanden: x.bestanden,
      aard: x.buildbestanden.includes("platformio.ini") ? "PlatformIO-project" : isBibliotheek(map) ? "bibliotheek" : x.buildbestanden.includes("CMakeLists.txt") ? "CMake-project" : "map",
    }, { bestand: x.buildbestanden.length ? `${map}/${x.buildbestanden[0]}` : map });
    for (const y of gebruikt.get(map) || []) if (y && eenheden.get(y)?.bestanden) feiten.verband("gebruikt", id, `bouweenheid:${y}`, {});
  }
  for (const d of klassen.values()) {
    const { sleutel, naam, ns, bestand, k, binnen, eenheid: e, varianten } = d;
    if (isExtern(bestand) || isTest(bestand)) continue;
    if (ns) { const t = nsTelling.get(ns) || nsTelling.set(ns, { bestanden: new Set([bestand]), klassen: 0 }).get(ns); t.klassen += 1; }
    const abstract = k.methoden.some((m) => m.abstract);
    const id = feiten.knoop("cppKlasse", sleutel, {
      naam, namespace: ns || null, binnen, aard: k.soort, bestand, eenheid: e || null, // aard: class, struct of union
      varianten: varianten.length ? varianten : undefined,
      template: k.template || null, abstract: abstract || undefined,
      attributen: k.attributen.length, methoden: k.methoden.length,
      enums: k.enums.map((x) => x.naam).filter(Boolean),
    }, { bestand, regel: k.regel });
    for (const b of k.basis) {
      const doel = zoekKlasse(b.naam, ns, bestand);
      if (doel) feiten.verband("erft", id, `cppKlasse:${doel}`, { toegang: b.toegang }, { bestand, regel: k.regel });
      else feiten.knoop("cppKlasse", sleutel, { externeBasis: [...(feiten.knopen.get(id).externeBasis || []), b.naam] });
    }
  }
  for (const [ns, t] of nsTelling) feiten.knoop("namespace", ns, { bestanden: t.bestanden.size, klassen: t.klassen });
  return { syntax, klassen, eenheden, eenheidVan, zoekKlasse, bestandVan, isTest, isExtern };
}
