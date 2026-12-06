// afhankelijkheden.mjs — externe pakketten uit de manifests: wat de repo zelf vraagt (direct) en
// wat is vastgezet (versie). Alleen lezen; er wordt niets geïnstalleerd.
//   Python: requirements/*.in en *.txt (pip-compile), requirements.txt, pyproject.toml
//   Node:   package.json
const pyNaam = (n) => n.toLowerCase().replace(/[-_.]+/g, "-");
const REGEL = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(\[[^\]]*\])?\s*([^#;]*)/;
// Een bestandsnaam zegt waarvoor het pakket nodig is.
const bereikVan = (bestand) => (/(^|[\/-])(dev|test|tests|ci|docs?|lint|type-checking|test-tools)[^/]*\.(in|txt)$/i.test(bestand) ? "ontwikkel" : "runtime");

function pyRegels(tekst) {
  const uit = [];
  tekst.split("\n").forEach((r, i) => {
    const schoon = r.trim();
    if (!schoon || schoon.startsWith("#") || schoon.startsWith("-")) return;
    const m = REGEL.exec(schoon);
    if (m) uit.push({ naam: pyNaam(m[1]), extras: m[2] ? m[2].slice(1, -1).split(",").map((s) => s.trim()) : [], eis: m[3].trim(), regel: i + 1, toelichting: (/#\s*(.+)$/.exec(schoon)?.[1] || "").trim() });
  });
  return uit;
}

export function leesAfhankelijkheden(repo, feiten) {
  const py = repo.bestanden.filter((p) => /(^|\/)requirements[^/]*\.(in|txt)$|^requirements\/[^/]+\.(in|txt)$/.test(p));
  const heeftIn = py.some((p) => p.endsWith(".in"));
  // Eerst wat de repo zelf vraagt (.in, of .txt als er geen .in is), daarna de vastgezette versies.
  for (const bestand of py.filter((p) => p.endsWith(".in") || !heeftIn)) {
    for (const r of pyRegels(repo.lees(bestand) || "")) {
      const id = `afhankelijkheid:pypi/${r.naam}`;
      const bereik = bereikVan(bestand);
      const oud = feiten.knopen.get(id);
      feiten.knoop("afhankelijkheid", `pypi/${r.naam}`, {
        ecosysteem: "pypi", naam: r.naam, direct: true, eis: r.eis || oud?.eis || "", extras: [...new Set([...(oud?.extras || []), ...r.extras])],
        bereik: oud?.bereik === "runtime" ? "runtime" : bereik, toelichting: r.toelichting || oud?.toelichting || "",
      }, { bestand, regel: r.regel });
    }
  }
  let transitief = 0;
  for (const bestand of py.filter((p) => p.endsWith(".txt") && heeftIn)) {
    for (const r of pyRegels(repo.lees(bestand) || "")) {
      const versie = /^==\s*([^\s\\]+)/.exec(r.eis)?.[1];
      const id = `afhankelijkheid:pypi/${r.naam}`;
      if (feiten.knopen.has(id)) { if (versie) feiten.knoop("afhankelijkheid", `pypi/${r.naam}`, { versie }); continue; }
      transitief += 1;
      feiten.knoop("afhankelijkheid", `pypi/${r.naam}`, { ecosysteem: "pypi", naam: r.naam, direct: false, versie: versie || "", extras: r.extras, bereik: bereikVan(bestand) }, { bestand, regel: r.regel });
    }
  }
  if (repo.bestaat("pyproject.toml")) {
    const tekst = repo.lees("pyproject.toml") || "";
    const blok = /^\[project\][\s\S]*?^dependencies\s*=\s*\[([\s\S]*?)^\]/m.exec(tekst)?.[1];
    for (const m of (blok || "").matchAll(/"([^"]+)"/g)) {
      const r = REGEL.exec(m[1]);
      if (r) feiten.knoop("afhankelijkheid", `pypi/${pyNaam(r[1])}`, { ecosysteem: "pypi", naam: pyNaam(r[1]), direct: true, eis: r[3].trim(), extras: [], bereik: "runtime" }, { bestand: "pyproject.toml", regel: tekst.slice(0, tekst.indexOf(m[1])).split("\n").length });
    }
  }
  for (const bestand of repo.bestanden.filter((p) => /(^|\/)package\.json$/.test(p))) {
    let pkg;
    try { pkg = JSON.parse(repo.lees(bestand) || "{}"); } catch { feiten.meld("afhankelijkheden", "Niet te parsen.", { bestand }); continue; }
    for (const [veld, bereik] of [["dependencies", "runtime"], ["devDependencies", "ontwikkel"]]) {
      for (const [naam, eis] of Object.entries(pkg[veld] || {})) feiten.knoop("afhankelijkheid", `npm/${naam}`, { ecosysteem: "npm", naam, direct: true, eis, extras: [], bereik }, { bestand });
    }
  }
  for (const [re, wat] of [[/(^|\/)go\.mod$/, "Go"], [/(^|\/)pom\.xml$/, "Maven"], [/(^|\/)build\.gradle(\.kts)?$/, "Gradle"], [/(^|\/)Cargo\.toml$/, "Rust"]]) {
    const b = repo.bestanden.find((p) => re.test(p));
    if (b) feiten.meld("afhankelijkheden", `${wat}-manifest gevonden; daar is nog geen lezer voor.`, { bestand: b });
  }
  if (!feiten.soort("afhankelijkheid").length) feiten.meld("afhankelijkheden", "Geen manifest met afhankelijkheden gevonden.");
  return { transitief };
}
