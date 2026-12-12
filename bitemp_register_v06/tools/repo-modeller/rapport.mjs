// rapport.mjs — de verantwoording bij een run: wat is gelezen, wat staat in het project, wat
// ontbreekt. Bedoeld voor de mens die het model gaat beoordelen.
import { bronTekst } from "./lib/feiten.mjs";

const tabel = (kop, rijen) => (rijen.length ? [`| ${kop.join(" | ")} |`, `|${kop.map(() => "---").join("|")}|`, ...rijen.map((r) => `| ${r.map((c) => String(c ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ")).join(" | ")} |`)].join("\n") : "_Niets gevonden._");

/** Wat uit de code is herkend: apps, handlers met hun keten, mechanismen. */
function codeDeel(feiten) {
  const handlers = feiten.soort("handler");
  if (!handlers.length && !feiten.soort("gegevensklasse").length) return "";
  const n = (id) => (id ? feiten.knopen.get(id)?.naam || String(id).split(".").pop() : "");
  const laatste = (x) => String(x).split(".").pop();
  const ops = feiten.soort("operatie");
  const gekoppeld = ops.filter((o) => feiten.vanuit(o.id, "afgehandeldDoor").length);
  const mech = feiten.soort("mechanisme");
  const dragers = handlers.filter((h) => h.viewset);
  const anders = feiten.soort("afhankelijkheid").filter((a) => a.importnaam && !a.direct && a.bereik === "runtime").sort((a, b) => b.gebruiktDoor - a.gebruiktDoor);
  return `## Code

${tabel(["App", "Modules", "Regels"], feiten.soort("app").map((a) => [a.sleutel, a.modules, a.regels]))}

### Van aanroep tot gegevens

${gekoppeld.length} van de ${ops.length} API-operaties zijn aan een handler in de code gekoppeld (via de routes).

${tabel(["Handler", "Operaties", "Gegevensklasse", "Serializer", "Toegang", "Bouwstenen uit bibliotheken", "Eigen methoden", "Bron"], handlers.map((h) => [
    h.naam, feiten.verbanden.filter((v) => v.soort === "afgehandeldDoor" && v.naar === h.id).length || "", n(h.model), n(h.serializer),
    [...h.authenticatie, ...h.toegang].map(laatste).join(", "), h.externeBasis.map(laatste).join(", "), h.methoden.map((m) => m.naam).join(", "), bronTekst(h.bron)]))}

### Gegevensklassen

${tabel(["Klasse", "App", "Velden", "Verwijst naar", "Bron"], feiten.soort("gegevensklasse").map((g) => [g.naam, laatste(g.app || ""), g.velden.length, g.velden.filter((v) => v.relatie).map((v) => `${v.naam} → ${laatste(v.relatie.doel || "?")}`).join(", "), bronTekst(g.bron)]))}

### Mechanismen

Herkend met de catalogus (\`catalogus/django.json\`): een kenmerk in de code past op een regel of niet.

${tabel(["Groep", "Mechanisme", "Kenmerken", "Werkt op", "Eerste kenmerken"], mech.map((m) => [m.groep, m.naam, m.kenmerken.length, [...new Set(feiten.vanuit(m.id, "werktOp").map((v) => n(v.naar)))].slice(0, 6).join(", ") || "hele applicatie", m.kenmerken.slice(0, 3).map((k) => `${k.soort}: ${laatste(k.tekst)}`).join("; ")]))}

${dragers.length ? `Per API-handler:\n\n${tabel(["Handler", ...mech.map((m) => m.naam)], dragers.map((h) => [h.naam, ...mech.map((m) => (feiten.verbanden.some((v) => v.soort === "werktOp" && v.van === m.id && v.naar === h.id) ? "×" : ""))]))}` : ""}

${anders.length ? `### Gebruikt, maar niet zelf gevraagd\n\nDeze pakketten importeert de code rechtstreeks, terwijl ze alleen meekomen met een ander pakket:\n\n${tabel(["Pakket", "Importnaam", "Modules die het gebruiken"], anders.map((a) => [a.naam, a.importnaam, a.gebruiktDoor]))}` : ""}
`;
}

/** Wat de catalogus herkende: moduletypen met poorten en controls, en de vergelijking met het contract. */
function moduletypenDeel(feiten) {
  const mt = feiten.soort("moduletype").sort((a, b) => String(a.typeId || a.naam).localeCompare(String(b.typeId || b.naam)));
  if (!mt.length) return "";
  const term = mt[0].term || "moduletype";
  const lijst = (m, r) => m.poorten.filter((p) => p.richting === r).map((p) => (p.soort ? `${p.naam} (${p.soort})` : p.naam)).join(", ");
  const contract = feiten.soort("contract")[0];
  const tweede = feiten.soort("tweedeBron")[0];
  const rijen = mt.slice(0, 40).map((m) => [m.typeId || "", m.naam, lijst(m, "in"), lijst(m, "uit"), m.controls.length, bronTekst(m.bron)]);
  return `\n### Herkend met de catalogus: ${mt.length} keer ${term}\n\n${tabel([term, "Klasse", "Poorten in", "Poorten uit", "Controls", "Bron"], rijen)}${mt.length > 40 ? `\n\nEn nog ${mt.length - 40}.` : ""}
${tweede ? `\nTweede bron \`${tweede.sleutel}\` (bv. de wasm-wrappers): ${tweede.modules} modules, ${tweede.verschillen} met een verschil in poorten of controls; zie de meldingen (cpp-wasm). Aliassen (\`in\`/\`in_l\`, \`rate\`/\`rate_cv\`) tellen als gelijk.\n` : ""}${contract ? `\nContract \`${contract.sleutel}\`: ${contract.moduletypen} in het contract, ${contract.herkend} herkend, ${contract.verschillen} verschil(len); zie de meldingen (cpp-contract).\n` : ""}`;
}

/** Wat uit de C/C++-code is gelezen (plan "C++ als UML", stap 3): namespaces en de grootste hiërarchieën. */
function cppDeel(feiten) {
  const bestanden = feiten.soort("bronbestand");
  if (!bestanden.length) return "";
  const klassen = feiten.soort("cppKlasse");
  const erft = feiten.verbanden.filter((v) => v.soort === "erft");
  const kinderen = new Map();
  for (const v of erft) kinderen.set(v.naar, (kinderen.get(v.naar) || 0) + 1);
  const basissen = [...kinderen].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([id, n]) => [id.replace(/^cppKlasse:/, ""), n, bronTekst(feiten.knopen.get(id)?.bron)]);
  const extern = new Map();
  for (const k of klassen) for (const b of k.externeBasis || []) extern.set(b, (extern.get(b) || 0) + 1);
  const namespaces = feiten.soort("namespace").sort((a, b) => b.klassen - a.klassen);
  const eenheden = feiten.soort("bouweenheid").sort((a, b) => b.bestanden - a.bestanden);
  const dubbel = feiten.meldingen.filter((m) => m.lezer === "cpp" && m.tekst.includes("staat binnen")).length;
  return `## C en C++

${bestanden.length} bronbestanden (${bestanden.filter((b) => b.extern).length} meegeleverd, ${bestanden.filter((b) => b.test).length} test) · ${klassen.length} eigen klassen · ${erft.length} keer overerving · ${feiten.verbanden.filter((v) => v.soort === "include").length} includes binnen de repo. Gelezen met tree-sitter: macro's zijn niet uitgeklapt en typen op naam gevonden.

Bouweenheden (map met een buildbestand, of een bibliotheek onder \`lib/\`); wie wie gebruikt volgt uit de includes. Dezelfde klasse in twee eenheden is een variant (${klassen.filter((k) => k.varianten).length} klassen), geen fout; ${dubbel} keer staat een klasse twee keer binnen één eenheid (zie de meldingen).

${tabel(["Eenheid", "Soort", "Bestanden", "Gebruikt"], eenheden.slice(0, 12).map((e) => [e.sleutel, e.aard, e.bestanden, feiten.vanuit(e.id, "gebruikt").map((v) => v.naar.replace(/^bouweenheid:/, "")).join(", ")]))}${eenheden.length > 12 ? `\n\nEn nog ${eenheden.length - 12} eenheden.` : ""}

${tabel(["Namespace", "Klassen", "Bestanden"], namespaces.slice(0, 12).map((n) => [n.sleutel, n.klassen, n.bestanden]))}${namespaces.length > 12 ? `\n\nEn nog ${namespaces.length - 12} namespaces.` : ""}

Basisklassen met de meeste afstammelingen:

${tabel(["Basisklasse", "Directe afstammelingen", "Bron"], basissen)}
${moduletypenDeel(feiten)}
${extern.size ? `\nBasisklassen buiten de repo: ${[...extern].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([n, x]) => `\`${n}\` (${x})`).join(", ")}.` : ""}
`;
}

export function maakRapport(feiten, { project, apiTelling, transitief, versie }) {
  const repo = feiten.knopen.get("repo:repo");
  const afh = feiten.soort("afhankelijkheid");
  const direct = afh.filter((a) => a.direct);
  const docs = feiten.soort("document");
  const proj = project.stand;
  const heeftCode = feiten.soort("gegevensklasse").length > 0 || feiten.soort("handler").length > 0;
  const perProfiel = Object.entries(proj.profielen).map(([pid, m]) => [pid, Object.keys(m.diagrams).length, Object.values(m.elements).filter((e) => !e.source).length, Object.values(m.elements).filter((e) => e.source).length]);
  return `# ${repo.naam} — rapport van de repo modeller

Repo: ${repo.url || repo.naam} · commit \`${repo.commit || "?"}\` (${repo.datum || "?"}) · repo modeller ${versie}

Dit rapport hoort bij het Omnium-project **${project.naam}** (\`${project.id}\`). Alles in deze run is
**vast**: uitgelezen uit bestanden, zonder AI. De code van de repo is niet uitgevoerd.

## Inventaris

${repo.bestanden} bestanden · hoofdtaal ${repo.hoofdtaal || "onbekend"} · licentie ${repo.licentie || "onbekend"}

${tabel(["Taal", "Bestanden", "Regels"], Object.entries(repo.talen).sort((a, b) => b[1].regels - a[1].regels || b[1].bestanden - a[1].bestanden).map(([t, x]) => [t, x.bestanden, x.code ? x.regels : ""]))}

## API's

${tabel(["API", "Versie", "OAS", "Operaties", "Schema's", "Bron"], feiten.soort("api").map((a) => [a.naam, a.versie, a.oasVersie, feiten.vanuit(a.id, "biedt").length, feiten.vanuit(a.id, "beschrijft").length, bronTekst(a.bron)]))}

## Diensten (uitrol)

${tabel(["Dienst", "Rol", "Image", "Eigen", "Gebruikt", "Bron"], feiten.soort("dienst").map((d) => [d.naam, d.rol, d.image, d.eigen ? "ja" : "nee", feiten.vanuit(d.id, "gebruikt").map((v) => `${v.naar.replace(/^dienst:/, "")} (${v.naam})`).join(", "), bronTekst(d.bron)]))}

${feiten.soort("image").map((i) => `- \`${i.sleutel}\`: basis ${i.basis.join(", ") || "?"}${i.poorten.length ? `; poort ${i.poorten.join(", ")}` : ""}${i.start ? `; ${i.start}` : ""}`).join("\n")}
${feiten.soort("helmchart").map((h) => `- Helm-chart \`${h.sleutel}\`: ${h.naam} ${h.versie}`).join("\n")}
${feiten.soort("workflow").length ? `- CI-workflows: ${feiten.soort("workflow").map((w) => w.naam).join(", ")}` : ""}

## Afhankelijkheden

${direct.filter((a) => a.bereik === "runtime").length} directe runtime-pakketten, ${direct.filter((a) => a.bereik !== "runtime").length} directe ontwikkelpakketten, ${transitief} pakketten die daardoor meekomen (vastgezet, niet getekend).

${tabel(["Pakket", "Eis", "Vastgezet", "Extra's", "Bereik", "Bron"], direct.sort((a, b) => a.bereik.localeCompare(b.bereik) * -1 || a.naam.localeCompare(b.naam)).map((a) => [a.naam, a.eis, a.versie || "", a.extras.join(", "), a.bereik, bronTekst(a.bron)]))}

${codeDeel(feiten)}
## Documentatie

${docs.length} documenten, ${docs.reduce((n, d) => n + d.woorden, 0)} woorden. Deze run leest alleen de koppen; de inhoud is invoer voor de AI-stappen (use cases, omschrijving).

${tabel(["Document", "Soort", "Titel", "Koppen", "Woorden"], docs.sort((a, b) => b.woorden - a.woorden).map((d) => [d.sleutel, d.aard, d.titel, d.koppen.length, d.woorden]))}
${feiten.soort("diagrambron").length ? `\nDiagrambronnen in de repo: ${feiten.soort("diagrambron").map((d) => `\`${d.sleutel}\``).join(", ")}` : ""}

${cppDeel(feiten)}
## Wat in het project staat

${tabel(["Modeltaal", "Diagrammen", "Elementen", "Relaties"], perProfiel)}

${tabel(["Map", "Inhoud", "Stand"], [
    ["1 Overzicht", "component, API's, diensten (ArchiMate)", "vast"],
    ["2 API", `${apiTelling.length} OpenAPI-document(en) (OAS)`, "vast"],
    ["3 Structuur", `externe pakketten${heeftCode ? "; apps en hun onderdelen" : ""} (ArchiMate)`, heeftCode ? "vast; indeling in lagen en functies: fase 4 (AI)" : "deels: geen herkenner voor deze code"],
    ["4 Use cases", "", "nog niet: fase 4 (AI)"],
    ["5 Realisaties", "", "nog niet: de ketens staan in de feiten, het sequence-diagram volgt"],
    ["6 Mechanismen", heeftCode ? `${feiten.soort("mechanisme").length} mechanismen uit de catalogus (ArchiMate)` : "", heeftCode ? "vast" : "nog niet"],
    ["7 Database", "", "nog niet: fase 3 (migraties lezen, ERD met indexen)"],
    ["8 Logisch gegevensmodel", heeftCode ? `${feiten.soort("gegevensklasse").length} klassen uit de ORM (Puur UML), ${project.stand.links.length} kruisverbanden naar API-schema's` : "", heeftCode ? "vast; definities en opschonen: fase 4 (AI)" : "nog niet"],
  ])}

## Niet gevonden of niet gelezen

${feiten.meldingen.length ? feiten.meldingen.map((m) => `- **${m.lezer}**: ${m.tekst}${m.bron ? ` (\`${bronTekst(m.bron)}\`)` : ""}`).join("\n") : "_Niets te melden._"}
${project.weggelaten.length ? `\n## Door de modeltoets weggelaten\n\n\`\`\`\n${project.weggelaten.join("\n")}\n\`\`\`` : ""}
`;
}
