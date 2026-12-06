// python.mjs — de Python-code als feiten: modules, pakketten en wie wat importeert. De syntax komt
// uit syntax/python_syntax.py (ast.parse: ontleden, niet uitvoeren). De samenvatting per bestand
// blijft bewaard voor de herkenners (Django/DRF), die er klassen en ketens uit halen.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../syntax/python_syntax.py", import.meta.url));
const TEST = /(^|\/)(tests?|testing|conftest\.py|factories)(\/|$)|(^|\/)test_[^/]*\.py$|_tests?\.py$/;

// De naam waaronder je een pakket importeert is niet altijd de naam op PyPI.
const IMPORTNAAM = { rest_framework: "djangorestframework", django_filters: "django-filter", reversion: "django-reversion", axes: "django-axes", hijack: "django-hijack", rosetta: "django-rosetta", django_scim: "django-scim2", yaml: "pyyaml", PIL: "pillow", dateutil: "python-dateutil", decouple: "python-decouple", dotenv: "python-dotenv", sentry_sdk: "sentry-sdk", elasticapm: "elastic-apm", mozilla_django_oidc_db: "mozilla-django-oidc-db", mozilla_django_oidc: "mozilla-django-oidc", psycopg: "psycopg", drf_spectacular: "drf-spectacular", celery: "celery", structlog: "structlog", opentelemetry: "opentelemetry-api", vng_api_common: "commonground-api-common", git: "gitpython" };
// Standaardbibliotheek: geen pakket, dus niet melden.
const STANDAARD = new Set("abc argparse ast asyncio base64 collections contextlib copy csv dataclasses datetime decimal enum functools hashlib importlib inspect io itertools json logging math mimetypes operator os pathlib random re secrets shutil socket string subprocess sys tempfile textwrap threading time traceback typing unittest urllib uuid warnings zoneinfo __future__".split(" "));

function vindPython() {
  for (const exe of ["python", "python3"]) {
    try { execFileSync(exe, ["-I", "-c", "import ast"], { stdio: "ignore" }); return exe; } catch { /* volgende */ }
  }
  return null;
}

/**
 * @returns {null | {syntax, moduleVan(bestand), bestandVan(module), isEigen(module), tabel(bestand), klasse(module, naam), wortelPakketten}}
 */
export function leesPython(repo, feiten) {
  const bestanden = repo.bestanden.filter((p) => p.endsWith(".py"));
  if (!bestanden.length) return null;
  const python = vindPython();
  if (!python) { feiten.meld("python", "Python is niet gevonden op deze machine; de Python-code is niet gelezen."); return null; }
  const syntax = JSON.parse(execFileSync(python, ["-I", "-X", "utf8", SCRIPT, repo.wortel], { input: JSON.stringify(bestanden), encoding: "utf8", maxBuffer: 512 * 1024 * 1024 }));
  for (const [b, s] of Object.entries(syntax)) if (s.fout) { feiten.meld("python", `Niet te ontleden: ${s.fout}`, { bestand: b }); delete syntax[b]; }

  // De bronwortel: de map van manage.py, anders `src/`, anders de repo zelf.
  const manage = bestanden.find((p) => /(^|\/)manage\.py$/.test(p));
  const wortel = manage ? manage.replace(/manage\.py$/, "") : bestanden.some((p) => p.startsWith("src/")) ? "src/" : "";
  const moduleVan = (b) => (b.startsWith(wortel) ? b.slice(wortel.length) : b).replace(/\.py$/, "").replace(/\/__init__$/, "").replace(/\//g, ".");
  const perModule = new Map(Object.keys(syntax).map((b) => [moduleVan(b), b]));
  const pakketten = new Set([...perModule.entries()].filter(([, b]) => b.endsWith("/__init__.py")).map(([m]) => m));
  const wortelPakketten = new Set([...perModule.keys()].filter((m) => Object.keys(syntax).some((b) => b.startsWith(wortel))).map((m) => m.split(".")[0]).filter((m) => pakketten.has(m)));
  const isEigen = (m) => wortelPakketten.has(String(m).split(".")[0]);

  // Per bestand: onder welke naam is wat geïmporteerd. `als` → {module, naam}
  const tabellen = new Map();
  const tabel = (bestand) => {
    if (tabellen.has(bestand)) return tabellen.get(bestand);
    const t = new Map();
    const mod = moduleVan(bestand);
    const pakket = bestand.endsWith("/__init__.py") ? mod : mod.split(".").slice(0, -1).join(".");
    for (const i of syntax[bestand]?.imports || []) {
      let basis = i.module;
      if (i.niveau) {
        const op = pakket.split(".").slice(0, pakket.split(".").length - (i.niveau - 1));
        basis = [...op, ...(i.module ? [i.module] : [])].join(".");
      }
      if (i.naam === null) t.set(i.als, { module: i.module.includes(".") && i.als === i.module.split(".")[0] ? i.als : basis, naam: null, regel: i.regel });
      else if (perModule.has(`${basis}.${i.naam}`)) t.set(i.als, { module: `${basis}.${i.naam}`, naam: null, regel: i.regel });
      else t.set(i.als, { module: basis, naam: i.naam, regel: i.regel });
    }
    tabellen.set(bestand, t);
    return t;
  };

  /** Zoekt een klasse of functie in een eigen module; volgt her-export via __init__ (`from .x import Y`). */
  const zoek = (module, naam, soort = "klassen", diepte = 0) => {
    const bestand = perModule.get(module);
    if (!bestand || diepte > 5) return null;
    const raak = syntax[bestand][soort].find((k) => k.naam === naam);
    if (raak) return { module, bestand, ...raak };
    const door = tabel(bestand).get(naam);
    return door && door.naam && isEigen(door.module) ? zoek(door.module, door.naam, soort, diepte + 1) : null;
  };

  /** Een naam zoals hij in een bestand staat (`models.Model`, `MedewerkerViewSet`) → volledige naam. */
  const losOp = (bestand, ref) => {
    if (!ref) return null;
    const delen = String(ref).split(".");
    const t = tabel(bestand).get(delen[0]);
    if (!t) {
      const lokaal = [...syntax[bestand].klassen, ...syntax[bestand].functies].some((k) => k.naam === delen[0]);
      return lokaal ? { eigen: true, module: moduleVan(bestand), naam: delen.join("."), vol: `${moduleVan(bestand)}.${delen.join(".")}` } : { eigen: false, vol: ref, onbekend: true };
    }
    const rest = delen.slice(1);
    let module = t.module, naam = t.naam ? [t.naam, ...rest].join(".") : rest.join(".");
    // `import a.b` gevolgd door `a.b.C`: schuif modulesegmenten op zolang het een module is
    while (!t.naam && naam.includes(".") && (perModule.has(`${module}.${naam.split(".")[0]}`) || !isEigen(module))) {
      if (!isEigen(module) && naam.split(".").length <= 1) break;
      module = `${module}.${naam.split(".")[0]}`;
      naam = naam.split(".").slice(1).join(".");
      if (!isEigen(module) && !naam.includes(".")) break;
    }
    return { eigen: isEigen(module), module, naam, vol: naam ? `${module}.${naam}` : module };
  };

  // ── feiten: modules, pakketten, imports ──────────────────────────────────
  const extern = new Map();
  for (const [bestand, s] of Object.entries(syntax)) {
    const mod = moduleVan(bestand);
    if (!isEigen(mod)) continue;
    const test = TEST.test(bestand);
    const id = feiten.knoop("module", mod, { bestand, regels: s.regels, klassen: s.klassen.length, functies: s.functies.length, test, migratie: /\/migrations\//.test(bestand), pakket: bestand.endsWith("/__init__.py") }, { bestand, regel: 1 });
    for (const [, t] of tabel(bestand)) {
      if (isEigen(t.module)) {
        const doel = perModule.has(t.module) ? t.module : t.module.split(".").slice(0, -1).join(".");
        if (doel && doel !== mod && perModule.has(doel)) feiten.verband("importeert", id, `module:${doel}`, {}, { bestand, regel: t.regel });
      } else if (!test) {
        const top = t.module.split(".")[0];
        if (top && !STANDAARD.has(top)) (extern.get(top) || extern.set(top, new Set()).get(top)).add(mod);
      }
    }
  }
  // Externe modules koppelen aan de pakketten uit het manifest.
  const norm = (n) => n.toLowerCase().replace(/[-_.]+/g, "-");
  for (const [top, modules] of extern) {
    const kandidaten = [IMPORTNAAM[top], norm(top), `django-${norm(top)}`, norm(top).replace(/^django-/, "")].filter(Boolean);
    const pakket = kandidaten.map((k) => `afhankelijkheid:pypi/${k}`).find((id) => feiten.knopen.has(id));
    if (pakket) feiten.knoop("afhankelijkheid", pakket.replace(/^afhankelijkheid:/, ""), { importnaam: top, gebruiktDoor: modules.size });
    else feiten.knoop("externModule", top, { gebruiktDoor: modules.size, standaard: false });
  }
  return { syntax, wortel, moduleVan, bestandVan: (m) => perModule.get(m), isEigen, tabel, zoek, losOp, wortelPakketten: [...wortelPakketten], isTest: (b) => TEST.test(b) };
}
