// @ts-check
/**
 * diodes — een diode op haar typenaam (Schakeling 1.55.0). Tot nu toe rekende elke diode zonder eigen model als
 * dezelfde ideale siliciumdiode: een germaniumdiode knipte dan te laat af, een Schottky had te veel spanningsval en
 * een zener sloeg nooit door. Voor het geluid van een vervormer en voor elke stabilisatie maakt dat uit.
 *
 * Vijf families, elk met het gewone diodemodel van SPICE (IS, N, RS en voor de doorslag BV en IBV). De
 * serieweerstand (RS) zit er sinds 1.62.0 in: in 1.55.0 ontbrak hij, omdat de live kern er bij het draaien aan een
 * potmeter door van vorm wisselde; dat is in de kern opgelost (CC-SPICE, 25-12).
 *
 * | Familie | Voorbeelden | Spanning bij 1 mA |
 * |---|---|---|
 * | signaaldiode (silicium) | 1N4148, 1N914, BAV21, BAS16 | 0,58 V |
 * | gelijkrichter (silicium) | 1N4001 … 1N4007, 1N5400 … 1N5408 | 0,57 V |
 * | Schottky, klein | BAT41 … BAT48, BAT85, 1N5711, SD101 | 0,25 V |
 * | Schottky, vermogen | 1N5817 … 1N5822, SS12 … SS36 | 0,13 V |
 * | germanium | 1N34A, 1N60, 1N270, OA90, AA119 | 0,29 V |
 *
 * Een **zener** slaat door op haar spanning (bij 5 mA): 1N4728 … 1N4752 en 1N5221 … 1N5250 (ook MMSZ52xx) uit de
 * tabel, en elke naam met de spanning erin: BZX55C5V1, BZX84-C12, BZT52C3V3, ZPD6.2, "Zener 9V1".
 *
 * **Anders dan echte diodes:** geen capaciteit en geen hersteltijd, geen temperatuur; binnen een familie is elke
 * diode gelijk. De getallen van de 1N4148 en de 1N4001 zijn de gangbare SPICE-modellen; die van de andere families
 * zijn gekozen op de spanning bij 1 mA uit de datasheets.
 */

const VT = 0.025852;

/** 1N4728 (3,3 V) … 1N4752 (33 V): de E24-reeks. */
const E24 = [3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1, 10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33];
/** 1N5221 (2,4 V) … 1N5250 (20 V). */
const N52 = [2.4, 2.5, 2.7, 2.8, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.0, 6.2, 6.8, 7.5, 8.2, 8.7, 9.1, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

/** De zenerspanning uit een typenaam, of null. */
export function zenerspanning(/** @type {string} */ naam) {
  const t = String(naam || "").trim().toUpperCase();
  let m = /^1N47(2[89]|[34]\d|5[0-2])(?!\d)/.exec(t);
  if (m) return E24[Number(m[1]) - 28];
  m = /^(?:1N|MMSZ|MMBZ)52(2[1-9]|[34]\d|50)(?!\d)/.exec(t);
  if (m) return N52[Number(m[1]) - 21];
  // De spanning in de naam: 5V1, of 12 achter de C of B van een BZX.
  if (!/^(BZX|BZT|BZV|BZG|ZPD|ZPY|ZD|ZENER|DZ|MMSZ|TZM|ZMM|D_ZENER)/.test(t)) return null;
  m = /(\d{1,2})V(\d)(?!\d)/.exec(t);
  if (m) return Number(`${m[1]}.${m[2]}`);
  m = /(?:[-_ ]?[BC]|ZPD|ZPY|ZMM|TZM[BC]?|ZENER[-_ ]*|ZD[-_ ]*)(\d{1,2}(?:\.\d)?)(?:V)?(?![\dV])/.exec(t);
  return m && Number(m[1]) >= 2 ? Number(m[1]) : null;
}

const FAMILIES = /** @type {[RegExp, string, string, string][]} */ ([
  [/^(1N4148|1N914|1N4448|1N4150|1N4151|LL4148|BAV\d|BAS16|BAS21|BAW\d)/i, "DSIGNAAL", "is=2.52n n=1.752 rs=0.568 bv=100 ibv=5u", "signaaldiode (silicium)"],
  [/^(1N400[1-7]|1N540[0-8]|UF400[1-7]|RL20[1-7]|M[1-7]$|S1[A-M]$)/i, "DGELIJKRICHTER", "is=14.11n n=1.984 rs=0.034", "gelijkrichter (silicium)"],
  [/^(1N581[7-9]|1N582[0-2]|SS[1-3][2-6]|SB[1-5][2-6]0|MBR\d)/i, "DSCHOTTKYGROOT", "is=1e-5 n=1.1 rs=0.05 bv=40 ibv=1m", "Schottky (vermogen)"],
  [/^(BAT4[1-8]|BAT8[5-6]|1N5711|1N6263|SD10[13]|BAR\d|BAS40|BAS70|D_SCHOTTKY|SCHOTTKY)/i, "DSCHOTTKY", "is=1e-7 n=1.05 rs=5 bv=30 ibv=10u", "Schottky"],
  [/^(1N34A?|1N60P?|1N270|1N695|OA\d{1,3}|AA1\d\d|D9[A-Z]|GERMANIUM)(?![0-9])/i, "DGERMANIUM", "is=2e-7 n=1.3 rs=7 bv=60 ibv=50u", "germaniumdiode"],
]);

/**
 * Het model van een diode op haar typenaam, of null (dan geldt het standaardmodel).
 * @param {string[]} namen - de waarde op het schema en de naam in de bibliotheek
 * @returns {null | {naam: string, model: string, uitleg: string}}
 */
export function diodeModel(namen) {
  for (const n of namen.map((x) => String(x || "").trim()).filter(Boolean)) {
    const vz = zenerspanning(n);
    if (vz) {
      const naam = `DZENER_${String(vz).replace(".", "V")}`;
      return { naam, model: `.model ${naam} D(is=1e-14 n=1 rs=2 bv=${vz} ibv=5m)`, uitleg: `zener ${String(vz).replace(".", ",")} V` };
    }
    for (const [re, naam, p, uitleg] of FAMILIES) if (re.test(n)) return { naam, model: `.model ${naam} D(${p})`, uitleg };
  }
  return null;
}

/** De doorlaatspanning (V) van een model bij een stroom: om de tabel hierboven na te rekenen. */
export function doorlaatspanning(/** @type {string} */ model, /** @type {number} */ stroom) {
  const p = Object.fromEntries([...model.matchAll(/(\w+)=([-\d.e]+)([munpk]?)/gi)].map((m) => [m[1].toLowerCase(), Number(m[2]) * ({ m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, k: 1e3 }[m[3]] ?? 1)]));
  return (p.n ?? 1) * VT * Math.log(stroom / (p.is ?? 1e-14) + 1) + stroom * (p.rs ?? 0);
}
