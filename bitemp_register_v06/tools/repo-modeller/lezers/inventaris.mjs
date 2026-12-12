// inventaris.mjs — wat ligt er in de repo: talen, omvang, licentie, de kop van de README.
const TALEN = { py: "Python", js: "JavaScript", mjs: "JavaScript", jsx: "JavaScript", ts: "TypeScript", tsx: "TypeScript", go: "Go", java: "Java", kt: "Kotlin", cs: "C#", php: "PHP", rb: "Ruby", rs: "Rust", sql: "SQL", html: "HTML", scss: "SCSS", css: "CSS", sh: "Shell", yaml: "YAML", yml: "YAML", json: "JSON", md: "Markdown", rst: "reStructuredText", toml: "TOML", c: "C", h: "C/C++-header", cc: "C++", cpp: "C++", cxx: "C++", hh: "C/C++-header", hpp: "C/C++-header", hxx: "C/C++-header", ino: "C++" };
const CODE = new Set(["C", "C++", "C/C++-header", "Python", "JavaScript", "TypeScript", "Go", "Java", "Kotlin", "C#", "PHP", "Ruby", "Rust", "SQL"]);
const LICENTIES = [[/European Union Public Licen[cs]e|EUPL/i, "EUPL"], [/MIT License/i, "MIT"], [/Apache License/i, "Apache-2.0"], [/GNU AFFERO/i, "AGPL"], [/GNU GENERAL PUBLIC/i, "GPL"], [/BSD/i, "BSD"]];

export function leesInventaris(repo, feiten) {
  const talen = {};
  for (const p of repo.bestanden) {
    const taal = TALEN[p.split(".").pop().toLowerCase()];
    if (!taal) continue;
    const tekst = CODE.has(taal) ? repo.lees(p) : null;
    const t = (talen[taal] ||= { bestanden: 0, regels: 0, code: CODE.has(taal) });
    t.bestanden += 1;
    if (tekst) t.regels += tekst.split("\n").length;
  }
  const licBestand = repo.bestanden.find((p) => /^(LICEN[CS]E|COPYING)(\.\w+)?$/i.test(p));
  const licTekst = licBestand ? (repo.lees(licBestand) || "").slice(0, 2000) : "";
  const readme = repo.bestanden.find((p) => /^README(\.NL)?\.(md|rst)$/i.test(p)) || repo.bestanden.find((p) => /^README/i.test(p));
  const hoofdtaal = Object.entries(talen).filter(([, t]) => t.code).sort((a, b) => b[1].regels - a[1].regels)[0]?.[0] || "";
  feiten.knoop("repo", "repo", {
    naam: repo.naam, url: repo.url, commit: repo.commit, datum: repo.datum,
    bestanden: repo.bestanden.length, talen, hoofdtaal,
    licentie: LICENTIES.find(([re]) => re.test(licTekst))?.[1] || (licBestand ? "onbekend" : ""),
    readme: readme || "",
  }, licBestand ? { bestand: licBestand } : null);
  if (!licBestand) feiten.meld("inventaris", "Geen licentiebestand gevonden.");
  if (!readme) feiten.meld("inventaris", "Geen README gevonden.");
}
