// @ts-check
/**
 * jfet — gangbare JFET's op hun typenaam (Schakeling 1.54.0): J201, 2N5457, 2N5952, MPF102, BF245 en dergelijke.
 * Tot nu toe rekende een JFET alleen met eigen Sim-velden (Sim.Device NJFET en een modelnaam).
 *
 * Het model is de JFET van SPICE (kwadratisch): I = BETA·(Vgs − VTO)², met VTO de afknijpspanning en
 * BETA = Idss / VTO². Beide rekenmotoren kennen hem. De getallen zijn een **gangbaar exemplaar binnen het bereik
 * van de datasheet**, waar het kan het midden: JFET's spreiden sterk (een J201 knijpt af tussen −0,3 en −1,5 V, een
 * 2N5457 tussen −0,5 en −6 V), dus een echte schakeling is vaak op een uitgezocht exemplaar afgeregeld. Een eigen
 * exemplaar krijgt zijn getallen in de naam: `2N5952 Vp=-2.1 Idss=5m`.
 *
 * Alle typen zijn op 25-12-2026 naast de datasheets gelegd (ON Semiconductor/onsemi, Fairchild, Vishay Siliconix,
 * InterFET, Central, Philips, Toshiba): elk getal ligt binnen het opgegeven bereik. Waar het geen midden is:
 * - J111, J112, J113: de datasheet geeft voor Idss alleen een minimum (20, 5 en 2 mA); de waarde hier is een keuze.
 * - 2N5457/58/59: Idss is de typische waarde (3, 6, 9 mA); de afknijpspanning past daarbij en ligt onder het midden.
 * - MPF102 en 2N3819: de datasheet geeft voor de afknijpspanning alleen een maximum (−8 V); 2N3819 typisch −3 V.
 * - BF245A/B/C: de afknijpspanning is voor de hele reeks −0,25 tot −8 V; hier staat Vgs bij 200 µA per klasse.
 * - 2SK30: de klasse Y (Idss 1,2 tot 3 mA); de andere klassen lopen van 0,3 tot 6,5 mA.
 *
 * **Anders dan een echte JFET:** geen capaciteiten (dus geen afval bij hoge tonen), geen ruis, geen temperatuur;
 * de gate-diode is ideaal. LAMBDA is 0,01 per volt.
 */

/** Type → [P-kanaal?, afknijpspanning (V, als grootte), Idss (mA)]: het midden van het bereik in de datasheet. */
const TYPEN = /** @type {Record<string, [boolean, number, number]>} */ ({
  J201: [false, 0.8, 0.6], J202: [false, 2.4, 2.7], J111: [false, 6, 40], J112: [false, 3, 20], J113: [false, 1.7, 8],
  "2N5457": [false, 1.4, 3], "2N5458": [false, 2.5, 6], "2N5459": [false, 4.5, 9],
  "2N5484": [false, 1.5, 3], "2N5485": [false, 2.3, 7], "2N5486": [false, 4, 14],
  "2N5951": [false, 3.5, 10], "2N5952": [false, 2.2, 6], "2N5953": [false, 1.5, 3.7],
  MPF102: [false, 3, 8], "2N3819": [false, 3, 10], BF245A: [false, 1.3, 4], BF245B: [false, 2.6, 10], BF245C: [false, 5, 17], "2SK30": [false, 1.5, 2],
  J175: [true, 4.5, 30], J176: [true, 2.5, 15], "2N5460": [true, 3, 3], "2N5461": [true, 3.5, 5.5], "2N5462": [true, 5, 10],
});

const uitNaam = (/** @type {string} */ tekst, /** @type {RegExp} */ re) => {
  const m = re.exec(tekst);
  if (!m) return null;
  const v = Math.abs(Number(m[1].replace(",", "."))) * (m[2] ? 1e-3 : 1);
  return Number.isFinite(v) && v > 0 ? v : null;
};

/** De getallen van een JFET uit zijn typenaam, met `Vp=` en `Idss=` uit de naam als die er staan; null als het type onbekend is. */
export function jfetGetallen(/** @type {string} */ waarde) {
  const t = String(waarde || "").trim();
  const kaal = t.toUpperCase().replace(/^MMBF|^PN|^SST|^PMBF/, "");
  const type = Object.keys(TYPEN).sort((a, b) => b.length - a.length).find((k) => new RegExp(`^${k}(?![0-9])`).test(kaal));
  if (!type) return null;
  const [p, vp0, idss0] = TYPEN[type];
  const vp = uitNaam(t, /\bV(?:p|gs\(?off\)?|to)\s*=\s*(-?\d+(?:[.,]\d+)?)/i) ?? vp0;
  // Idss in ampere (5m, 0.005) of in milliampere als het getal 0,1 of groter is zonder m.
  const idssTekst = /\bIdss\s*=\s*(\d+(?:[.,]\d+)?)\s*(m)?/i.exec(t);
  const idss = idssTekst ? Number(idssTekst[1].replace(",", ".")) * (idssTekst[2] || Number(idssTekst[1].replace(",", ".")) >= 0.1 ? 1e-3 : 1) : idss0 * 1e-3;
  return { type, p, vp, idss, beta: idss / (vp * vp) };
}

const kort = (/** @type {number} */ v) => String(+v.toPrecision(4));

/** @param {string} waarde */
export function jfetModel(waarde) {
  const g = jfetGetallen(waarde);
  if (!g) return null;
  const naam = `JF_${g.type}_${kort(g.vp).replace(".", "p")}_${kort(g.idss * 1e6).replace(".", "p")}`;
  return {
    naam,
    tekst: [
      `* ${g.type}: ${g.p ? "P" : "N"}-kanaal JFET, afknijpen bij ${g.p ? "" : "-"}${kort(g.vp)} V, Idss ${kort(g.idss * 1e3)} mA (Omnium).`,
      `.subckt ${naam} d g s`,
      `J1 d g s M${naam}`,
      `.model M${naam} ${g.p ? "PJF" : "NJF"}(vto=-${kort(g.vp)} beta=${kort(g.beta)} lambda=0.01 is=1e-14)`,
      `.ends ${naam}`,
    ].join("\n"),
    pinnen: [
      { pin: "d", re: /^(D|DRAIN)$/, nodig: true },
      { pin: "g", re: /^(G|GATE)$/, nodig: true },
      { pin: "s", re: /^(S|SOURCE)$/, nodig: true },
    ],
    uitleg: `${g.p ? "P" : "N"}-kanaal JFET ${g.type} (afknijpen bij ${g.p ? "" : "−"}${kort(g.vp).replace(".", ",")} V, Idss ${kort(g.idss * 1e3).replace(".", ",")} mA: het midden van de datasheet)`,
  };
}

/** @type {{id: string, herken: RegExp, soort: "subckt", maak: (m: RegExpExecArray) => any}[]} */
export const JFET_CATALOGUS = [
  { id: "jfet", herken: new RegExp(`^(?:MMBF|PN|SST|PMBF)?(?:${Object.keys(TYPEN).join("|")})(?![0-9])`, "i"), soort: "subckt", maak: (m) => jfetModel(m.input) },
];
