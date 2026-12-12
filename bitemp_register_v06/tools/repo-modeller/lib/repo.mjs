// repo.mjs — de repo openen om te LEZEN. Er wordt niets uit de repo uitgevoerd: geen install,
// geen build, geen scripts. Git wordt aangeroepen zonder shell (execFileSync met losse argumenten).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { slug } from "./feiten.mjs";

const MAX_BESTAND = 2 * 1024 * 1024; // grotere bestanden lezen we niet in
// .pio: wat PlatformIO zelf ophaalt en bouwt (libdeps, build), soms per ongeluk in git.
const OVERSLAAN = /(^|\/)(\.git|node_modules|\.venv|venv|__pycache__|dist|build|\.tox|\.mypy_cache|\.pio)(\/|$)/;

const git = (map, ...args) => execFileSync("git", ["-C", map, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 }).trim();

function loop(wortel, rel = "", uit = []) {
  for (const d of fs.readdirSync(path.join(wortel, rel), { withFileTypes: true })) {
    const p = rel ? `${rel}/${d.name}` : d.name;
    if (OVERSLAAN.test(p)) continue;
    if (d.isDirectory()) loop(wortel, p, uit);
    else if (d.isFile()) uit.push(p);
  }
  return uit;
}

/**
 * Opent een repo: een map op schijf, of een https-URL die (ondiep) wordt opgehaald naar `werkmap`.
 * @returns {{wortel, naam, url, commit, datum, bestanden: string[], lees(pad): string|null, bestaat(pad): boolean}}
 */
export function openRepo(bron, { werkmap = path.join(os.tmpdir(), "repo-modeller") } = {}) {
  let wortel = bron;
  let url = "";
  if (/^https:\/\//.test(bron)) {
    url = bron.replace(/\.git$/, "").replace(/\/$/, "");
    wortel = path.join(werkmap, slug(url.replace(/^https:\/\//, "")));
    if (!fs.existsSync(path.join(wortel, ".git"))) {
      fs.mkdirSync(werkmap, { recursive: true });
      execFileSync("git", ["clone", "--depth", "1", "--quiet", "--", `${url}.git`, wortel], { stdio: ["ignore", "ignore", "inherit"] });
    }
  } else if (!fs.existsSync(wortel) || !fs.statSync(wortel).isDirectory()) {
    throw new Error(`Geen map en geen https-URL: ${bron}`);
  }
  wortel = path.resolve(wortel);
  let commit = "", datum = "", bestanden;
  try {
    // Alleen als dit zelf de wortel van een repo is; een map binnen een andere repo lezen we als map.
    if (!fs.existsSync(path.join(wortel, ".git"))) throw new Error("geen git-wortel");
    commit = git(wortel, "rev-parse", "--short", "HEAD");
    datum = git(wortel, "log", "-1", "--format=%cs");
    url ||= git(wortel, "remote", "get-url", "origin").replace(/\.git$/, "");
    bestanden = git(wortel, "ls-files", "-z").split("\0").filter((p) => p && !OVERSLAAN.test(p));
  } catch {
    bestanden = loop(wortel); // geen git-repo: de map zelf
  }
  bestanden.sort();
  const vol = (p) => {
    const doel = path.resolve(wortel, p);
    if (doel !== wortel && !doel.startsWith(wortel + path.sep)) throw new Error(`Pad buiten de repo: ${p}`);
    return doel;
  };
  return {
    wortel, url, commit, datum, bestanden,
    naam: (url || wortel).split(/[\\/]/).filter(Boolean).pop(),
    bestaat: (p) => bestanden.includes(p),
    /** De tekst van een bestand; null bij een link, een te groot of een binair bestand. */
    lees(p) {
      const doel = vol(p);
      const st = fs.lstatSync(doel, { throwIfNoEntry: false });
      if (!st || !st.isFile() || st.size > MAX_BESTAND) return null;
      const buf = fs.readFileSync(doel);
      if (buf.subarray(0, 8000).includes(0)) return null;
      return buf.toString("utf8").replace(/\r\n/g, "\n"); // een Windows-checkout geeft CRLF
    },
    grootte: (p) => fs.lstatSync(vol(p), { throwIfNoEntry: false })?.size || 0,
  };
}
