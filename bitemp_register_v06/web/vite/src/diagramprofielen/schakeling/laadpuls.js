// @ts-check
/**
 * laadpuls - de korte laadpuls van een schuifregister 74x165 in de simulatie (Schakeling 1.70.0, besluit Mark 26-12).
 *
 * Een condensator van een stuursignaal (CS) naar PL, met een weerstand van PL naar de voeding, maakt van de dalende
 * flank een laadpuls van een paar microseconden. Voor de echte chip is dat genoeg. Voor de simulatie niet: live
 * rekent in stappen van 21 us en ziet de puls niet, en in ngspice volgt het geheugen van het model met 20 us. Dan
 * leest de kaart verkeerde bits. Gemeten op musicbrain-gatein8: vanaf R x C = 30 us lezen beide motoren goed.
 *
 * Daarom rekent de simulatie zo'n condensator groter, tot R x C = 60 us. Het schema verandert niet, en de vertaler
 * meldt het (`aangepast`). De eerste klok moet daardoor minstens 50 us na de flank komen.
 */
import { spiceGetal } from "./grenswaarden.js";

/** De tijdconstante waarmee de simulatie rekent, in seconden. */
export const LAADPULS = 60e-6;

/**
 * Zoekt de truc in de regels van de netlijst en vergroot de condensator (in `regels` zelf).
 * Alleen als het eenduidig is: precies een condensator van PL naar een ander net dan aarde of de voeding, en een
 * weerstand van PL naar de voeding van dezelfde chip. Een condensator naar aarde is een filter en blijft zoals hij is.
 * @param {string[]} regels
 * @param {{chip: string, pl: string, vdd: string, vss: string}[]} chips
 * @returns {{regel: string, chip: string, was: string, wordt: string, rc: number}[]}
 */
export function verlengLaadpulsen(regels, chips) {
  const uit = [];
  /** @type {Map<string, string[]>} chips die een PL delen, samen */
  const perPl = new Map();
  for (const c of chips) perPl.set(c.pl, [...(perPl.get(c.pl) || []), c.chip]);
  for (const [pl, namen] of perPl) {
    const { vdd, vss } = /** @type {any} */ (chips.find((c) => c.pl === pl));
    const delen = regels.map((r, i) => ({ i, d: r.split(/\s+/) })).filter(({ d }) => d.length === 4 && (d[1] === pl) !== (d[2] === pl));
    const ander = (/** @type {string[]} */ d) => (d[1] === pl ? d[2] : d[1]);
    const cs = delen.filter(({ d }) => d[0][0] === "C");
    const geleiding = delen.filter(({ d }) => d[0][0] === "R" && ander(d) === vdd).reduce((s, { d }) => s + 1 / (spiceGetal(d[3]) || Infinity), 0);
    if (cs.length !== 1 || !geleiding || [vdd, vss, "0"].includes(ander(cs[0].d))) continue;
    const { i, d } = cs[0], c = spiceGetal(d[3]);
    if (!c || c / geleiding >= LAADPULS) continue;
    const wordt = `${Number((LAADPULS * geleiding * 1e9).toPrecision(3))}n`;
    regels[i] = `${d[0]} ${d[1]} ${d[2]} ${wordt}`;
    uit.push({ regel: d[0], chip: namen.join(" en "), was: d[3], wordt, rc: c / geleiding });
  }
  return uit;
}
