// @ts-check
/**
 * luidspreker — de luidspreker als elektrisch vervangingsschema (Schakeling 1.53.0), in plaats van een weerstand.
 * Alleen weerstanden, spoelen en condensatoren: beide rekenmotoren kennen het al en het kost live bijna niets.
 *
 *   + ── Re ──┬─ Le ─┬──┬───────┬───────┐
 *             └─ Rle ┘  Res     Lces    Cmes    (de bewegende conus, gezien vanaf de klemmen)
 *   − ──────────────────┴───────┴───────┘
 *
 * `Re` is de draad van de spreekspoel, `Le` zijn zelfinductie (de impedantie loopt op naar hoge tonen) en `Rle`
 * de wervelstroomverliezen in het ijzer: daardoor vlakt de impedantie boven 10 kHz af (op Re + Rle), zoals bij een
 * echte luidspreker. Zonder `Rle` slingert de live motor bovendien van monster tot monster als een stroombron
 * (een pentode) de spoel aanstuurt. De
 * parallelkring is de mechanische resonantie: bij `fs` staat de conus het makkelijkst in beweging en is de impedantie
 * het hoogst (Re + Res). Uit de Thiele-Small-getallen: Res = Re·Qms/Qes, Cmes = Qes/(2π·fs·Re), Lces = 1/((2π·fs)²·Cmes).
 *
 * De getallen zijn die van een 12-inch gitaarluidspreker in een open kast (fs 75 Hz, Qms 8, Qes 0,6; Re is 0,8 keer
 * de nominale impedantie, Le 0,6 mH en Rle 40 Ω bij 8 Ω), geschaald op de nominale impedantie uit de waarde ("8 Ω", "16R").
 * Een eigen luidspreker krijgt zijn getallen in de naam: `Luidspreker 8 Ω fs=40 Qms=3 Qes=0.4 Le=1m`.
 *
 * **Anders dan een echte luidspreker:** geen kast (een gesloten of basreflexkast verschuift de resonantie), geen
 * vervorming en geen grens aan de uitslag. Hij maakt geen geluid: wat je hoort komt van de luidsprekerkast in het scherm (SIMSCH).
 */

const getal = (/** @type {string} */ tekst, /** @type {RegExp} */ re) => {
  const m = re.exec(tekst);
  if (!m) return null;
  const v = Number(m[1].replace(",", ".")) * ({ m: 1e-3, u: 1e-6, "µ": 1e-6 }[m[2] || ""] ?? 1);
  return Number.isFinite(v) && v > 0 ? v : null;
};

/** De getallen van de luidspreker uit zijn naam of waarde. */
export function luidsprekerGetallen(/** @type {string} */ waarde) {
  const t = String(waarde || "");
  const z = getal(t, /(\d+(?:[.,]\d+)?)\s*(?:Ω|OHM|R)(?![A-Z])/i) ?? 8;
  const fs = getal(t, /\bfs\s*=\s*(\d+(?:[.,]\d+)?)/i) ?? 75;
  const qms = getal(t, /\bqms\s*=\s*(\d+(?:[.,]\d+)?)/i) ?? 8;
  const qes = getal(t, /\bqes\s*=\s*(\d+(?:[.,]\d+)?)/i) ?? 0.6;
  const re = getal(t, /\bre\s*=\s*(\d+(?:[.,]\d+)?)/i) ?? 0.8 * z;
  const le = getal(t, /\ble\s*=\s*(\d+(?:[.,]\d+)?)\s*([mµu])?H?/i) ?? 0.6e-3 * (z / 8);
  const cmes = qes / (2 * Math.PI * fs * re);
  return { z, fs, qms, qes, re, le, rle: 5 * z, res: (re * qms) / qes, cmes, lces: 1 / ((2 * Math.PI * fs) ** 2 * cmes) };
}

const kort = (/** @type {number} */ v) => String(+v.toPrecision(4));

/** @param {string} waarde */
export function luidsprekerModel(waarde) {
  const g = luidsprekerGetallen(waarde);
  const naam = `LS_${[g.z, g.fs, g.qms, g.qes, g.re, g.le * 1e6].map((v) => kort(v).replace(".", "p")).join("_")}`;
  return {
    naam,
    tekst: [
      `* Luidspreker ${kort(g.z)} ohm: spreekspoel en resonantie bij ${kort(g.fs)} Hz (Omnium).`,
      `.subckt ${naam} p m`,
      `R_e p a ${kort(g.re)}`, `L_e a b ${kort(g.le)}`, `R_le a b ${kort(g.rle)}`,
      `R_es b m ${kort(g.res)}`, `L_ces b m ${kort(g.lces)}`, `C_mes b m ${kort(g.cmes)}`,
      `.ends ${naam}`,
    ].join("\n"),
    pinnen: [
      { pin: "p", re: /^(\+|1|P|POS|PLUS)$/, nodig: true },
      { pin: "m", re: /^(-|−|2|N|M|NEG|MIN)$/, nodig: true },
    ],
    uitleg: `luidspreker ${kort(g.z).replace(".", ",")} Ω (spreekspoel ${kort(g.re).replace(".", ",")} Ω, resonantie bij ${kort(g.fs).replace(".", ",")} Hz tot ${kort(g.re + g.res).replace(".", ",")} Ω)`,
  };
}

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const LUIDSPREKER_CATALOGUS = [
  { id: "luidspreker", herken: /^(SPEAKER|LOUDSPEAKER|LUIDSPREKER)(?![A-Z])/i, soort: "subckt", maak: (m) => luidsprekerModel(m.input) },
];
