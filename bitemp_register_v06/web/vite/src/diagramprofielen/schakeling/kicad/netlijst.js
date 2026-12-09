// @ts-check
/**
 * netlijst — de netlijst die KiCad zelf schrijft (`.net`, S-expressies) lezen, en de uitkomst van
 * `leesKicad` ermee vergelijken. De toets van de lezer: gelijke netten als verzameling van
 * "onderdeel:pootje", wat de namen ook zijn.
 */
import { leesSexpr, tak, takken, waarde } from "./sexpr.js";

/**
 * @param {string} tekst - inhoud van een `.net`-bestand van KiCad
 * @returns {{onderdelen: {ref: string, waarde: string}[], netten: {naam: string, leden: string[]}[]}}
 */
export function leesKicadNetlijst(tekst) {
  const wortel = leesSexpr(tekst);
  if (wortel[0] !== "export") throw new Error("Geen KiCad-netlijst: het bestand begint niet met (export …).");
  return {
    onderdelen: takken(tak(wortel, "components"), "comp").map((c) => ({ ref: String(waarde(c, "ref", "")), waarde: String(waarde(c, "value", "")) })),
    netten: takken(tak(wortel, "nets"), "net").map((n) => ({
      naam: String(waarde(n, "name", "")),
      leden: takken(n, "node").map((k) => `${waarde(k, "ref")}:${waarde(k, "pin")}`),
    })),
  };
}

/** De netten van `leesKicad` als verzamelingen "onderdeel:pootje". */
export function nettenAlsLeden(schema) {
  return schema.netten.map((n) => ({ naam: n.naam, leden: [...new Set(n.leden.map((l) => `${l.ref}:${l.pen}`))] }));
}

/** KiCad zet het bladpad voor een lokale naam (`/SCLK`, `/stem1/UIT`); wij vergelijken de kale naam. */
const kaal = (naam) => String(naam || "").split("/").pop() || "";

/**
 * Vergelijk onze netten met die van KiCad. Een net van KiCad met één pootje en een gemaakte naam
 * (`unconnected-…`, `Net-(…)`) slaan we over: dat is bij ons geen net.
 *
 * @returns {{gelijk: number, verschillen: string[], naamVerschillen: string[], overgeslagen: number}}
 */
export function vergelijkNetten(onze, kicad) {
  const vanLid = new Map();
  onze.forEach((n, i) => n.leden.forEach((l) => vanLid.set(l, i)));
  const verschillen = [];
  const naamVerschillen = [];
  const gezien = new Set();
  let gelijk = 0;
  let overgeslagen = 0;
  for (const k of kicad) {
    const gemaakt = /^(unconnected-|Net-\()/.test(k.naam);
    if (k.leden.length < 2 && gemaakt) {
      overgeslagen++;
      continue;
    }
    const i = vanLid.get(k.leden[0]);
    if (i === undefined) {
      verschillen.push(`KiCad-net "${k.naam}" (${k.leden.join(" ")}): bij ons hangt ${k.leden[0]} aan geen net`);
      continue;
    }
    gezien.add(i);
    const ons = onze[i];
    const a = new Set(ons.leden);
    const b = new Set(k.leden);
    const mist = [...b].filter((l) => !a.has(l));
    const teveel = [...a].filter((l) => !b.has(l));
    if (mist.length || teveel.length) {
      verschillen.push(`net "${k.naam}": ${mist.length ? `bij ons ontbreekt ${mist.join(" ")}` : ""}${mist.length && teveel.length ? "; " : ""}${teveel.length ? `bij ons te veel ${teveel.join(" ")}` : ""}`);
      continue;
    }
    gelijk++;
    if (!gemaakt && kaal(k.naam) !== kaal(ons.naam)) naamVerschillen.push(`KiCad "${k.naam}" ↔ wij "${ons.naam}"`);
    if (gemaakt && ons.naam) naamVerschillen.push(`KiCad "${k.naam}" ↔ wij "${ons.naam}"`);
  }
  onze.forEach((n, i) => {
    if (!gezien.has(i)) verschillen.push(`ons net "${n.naam}" (${n.leden.join(" ")}) komt in de netlijst van KiCad niet voor`);
  });
  return { gelijk, verschillen, naamVerschillen, overgeslagen };
}
