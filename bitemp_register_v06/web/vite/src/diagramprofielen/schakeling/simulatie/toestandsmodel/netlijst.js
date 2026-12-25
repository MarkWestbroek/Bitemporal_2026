/**
 * Leest een SPICE-netlijst tot de onderdelen waar het toestandsmodel mee kan rekenen.
 *
 * Woordenschat: R, C, L en K (gekoppelde spoelen), V en I (DC, SIN, PULSE, PWL), E, G, B met `I=` of `V=<uitdrukking>`, `.param`, S met een SW-model,
 * D, Q (NPN en PNP), J (NJF en PJF), M (NMOS en PMOS, level 1) en X. Een X wordt uitgeschreven uit zijn `.subckt` (genest mag); alleen de
 * opamp `TL07X` heeft een vaste lineaire vorm met een klem (zie hieronder). Alles wat hier niet
 * in past geeft een {@link NietAfleidbaar} met het onderdeel dat het tegenhoudt.
 *
 * Diode en transistor worden B-bronnen: Shockley (met doorslag als het model `bv` heeft) en
 * Ebers-Moll in transportvorm. Niet meegenomen: Early-effect, junctiecapaciteiten, looptijd.
 *
 * Een FET wordt één B-bron voor het kanaal, de kwadratische wet in symmetrische vorm:
 *   I(d→s) = k·(max(Vgs − Vto, 0)² − max(Vgd − Vto, 0)²)·(1 + λ·|Vds|)
 * Dat dekt in één uitdrukking afknijpen, het lineaire gebied, verzadiging én een omgekeerde Vds
 * (dan wisselen drain en source van rol), en is één keer continu af te leiden: genoeg voor Newton.
 * JFET (Shichman-Hodges, zoals ngspice level 1): k = BETA·area, plus de twee gate-diodes
 * (IS·area, N). MOSFET level 1: k = KP/2·W/(L − 2·LD); het body-effect (GAMMA) alleen als de bulk
 * aan de source zit, anders een NietAfleidbaar. Niet meegenomen: capaciteiten, de bulkdiodes van
 * een MOSFET, de doping-staart B ≠ 1 van een JFET (die geeft een NietAfleidbaar).
 */

import { CHIPS, keurChip } from "./digitaal.js";

/**
 * Een spoel wordt een gyrator met een condensator: twee gestuurde stroombronnen (geleiding GYR) en
 * een knoop `<naam>_i` waarvan de spanning de spoelstroom is, gedeeld door GYR. De condensator op
 * die knoop is L·GYR². Zo is een spoel voor de rest van de motor een gewone toestand: dezelfde
 * trapeziumregel, en in het werkpunt (condensator open) een kortsluiting, zoals het hoort.
 * Gekoppelde spoelen (K) delen hun condensatoren: tussen de twee stroomknopen staat −M·GYR²,
 * met M = k·√(L1·L2), en naar aarde (L + de som van zijn M's)·GYR². Dat is de inductiematrix,
 * geschreven als capaciteitsmatrix; een enkele condensator daarin mag negatief zijn.
 * GYR = 1 mS: een stroom van 1 mA staat als 1 V op de stroomknoop.
 */
export const GYR = 1e-3;

const SUFFIX = { meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, g: 1e9, t: 1e12 };
/** kT/q bij 27 graden (300,15 K), zoals ngspice. */
export const VT = 0.0258649;

/** Dit schema past niet in de woordenschat van het toestandsmodel. */
export class NietAfleidbaar extends Error {
  /** @param {string} onderdeel @param {string} reden */
  constructor(onderdeel, reden) {
    super(onderdeel ? `${onderdeel}: ${reden}` : reden);
    this.name = "NietAfleidbaar";
    this.onderdeel = onderdeel;
    this.reden = reden;
  }
}

/** Een SPICE-getal (`10k`, `53.05p`, `1Meg`, `2e5`) als getal. */
export function getal(s) {
  const m = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(meg|[kmunpfgt])?[a-z]*$/i.exec(String(s).trim());
  if (!m) throw new NietAfleidbaar("", `geen getal: ${s}`);
  return Number(m[1]) * (m[2] ? SUFFIX[m[2].toLowerCase()] : 1);
}

const params = (tekst) => Object.fromEntries([...String(tekst || "").matchAll(/(\w+)\s*=\s*([-+.\w]+)/g)].map((m) => [m[1].toLowerCase(), getal(m[2])]));

/** De bron van een V-kaart als beschrijving. */
function leesBron(naam, tekst) {
  const f = /\b(SIN|PULSE|PWL)\s*\(([^)]*)\)/i.exec(tekst);
  if (!f) {
    const dc = /^(?:DC\s+)?([-+.\w]+)\s*$/i.exec(tekst.trim());
    if (!dc) throw new NietAfleidbaar(naam, `bron niet herkend: ${tekst}`);
    return { soort: "DC", waarde: getal(dc[1]) };
  }
  const a = f[2].trim().split(/[\s,]+/).filter(Boolean).map(getal);
  const soort = f[1].toUpperCase();
  if (soort === "SIN") {
    if (a.length < 3) throw new NietAfleidbaar(naam, "SIN vraagt offset, amplitude en frequentie");
    return { soort, offset: a[0], amplitude: a[1], frequentie: a[2], vertraging: a[3] ?? 0, demping: a[4] ?? 0 };
  }
  if (soort === "PULSE") {
    if (a.length < 7) throw new NietAfleidbaar(naam, "PULSE vraagt zeven waarden");
    return { soort, v1: a[0], v2: a[1], vertraging: a[2], stijgtijd: a[3], daaltijd: a[4], breedte: a[5], periode: a[6] };
  }
  if (a.length < 2 || a.length % 2) throw new NietAfleidbaar(naam, "PWL vraagt paren van tijd en waarde");
  return { soort, tijden: a.filter((_, k) => k % 2 === 0), waarden: a.filter((_, k) => k % 2 === 1) };
}

/**
 * Een digitale chip in de netlijst: naar de analoge kant blijven alleen zijn pootjes over.
 *  - Een ingang is een lek van 1 GΩ naar VSS, zoals in het gedragsmodel (een los pootje is laag).
 *  - Een uitgang is een spanningsbron achter 500 Ω: VSS + (VDD − VSS) × de logische waarde. Die
 *    waarde (0 of 1) komt uit een bron `V<chip>_<pin>` die de kern per monster zet.
 * @param {Onderdelen} o
 * @param {string} naam de naam van de aanroep (XU3)
 * @param {string} subckt de naam van het subcircuit (CNT4017)
 * @param {import("./digitaal.js").Chip} dig
 * @param {string[]} subPinnen de pinnen van het subcircuit (clk, cken, …)
 * @param {string[]} knopen de knopen van de aanroep, in dezelfde volgorde
 */
function digitaalDeel(o, naam, subckt, dig, subPinnen, knopen) {
  const pin = Object.fromEntries(subPinnen.map((p, k) => [p.toLowerCase(), knopen[k]]));
  for (const p of [...dig.lees, ...dig.uit, "vdd", "vss"]) {
    if (pin[p] === undefined) throw new NietAfleidbaar(naam, `het subcircuit mist de pin ${p}`);
  }
  const { vdd, vss } = pin;
  for (const p of [...dig.lees, "vdd"]) if (pin[p] !== vss) o.R.push({ naam: `R${naam}_l${p}`, a: pin[p], b: vss, w: 1e9 });
  const zet = {};
  for (const p of dig.uit) {
    const [d, u] = [`${naam}.d_${p}`, `${naam}.u_${p}`];
    const bron = `V${naam}_${p}`;
    o.V.push({ naam: bron, a: d, b: "0", bron: { soort: "DC", waarde: 0 } });
    if (dig.analoogUit?.includes(p)) {
      // Een analoge uitgang: de chip geeft volt ten opzichte van VSS, achter zijn uitgangsweerstand.
      if (vss === "0") o.R.push({ naam: `R${naam}_${p}`, a: d, b: pin[p], w: dig.uitWeerstand ?? 500 });
      else {
        o.E.push({ naam: `E${naam}_${p}`, a: u, b: vss, c: d, d: "0", w: 1, stroom: false });
        o.R.push({ naam: `R${naam}_${p}`, a: u, b: pin[p], w: dig.uitWeerstand ?? 500 });
      }
      zet[p] = bron;
      continue;
    }
    const voeding = vss === "0" ? `V(${vdd})` : `V(${vdd},${vss})`;
    o.B.push({ naam: `B${naam}_${p}`, a: u, b: "0", u: `${vss === "0" ? "" : `V(${vss})+`}${voeding}*V(${d})`, spanning: true, params: {} });
    o.R.push({ naam: `R${naam}_${p}`, a: u, b: pin[p], w: 500 });
    zet[p] = bron;
  }
  o.digitaal.push({ naam, soort: dig.soort ?? subckt, chip: dig, lees: Object.fromEntries([...dig.lees, "vdd", "vss"].map((p) => [p, pin[p]])), zet });
}

/**
 * @typedef {object} Onderdelen
 * @property {{naam: string, a: string, b: string, w: number, lijn?: boolean}[]} R  lijn: de Z0 van een T-kaart (in het werkpunt open)
 * @property {{naam: string, a: string, b: string, w: number, stijf: boolean}[]} C  stijf: de pool van een opamp (achterwaarts Euler)
 * @property {{naam: string, a: string, b: string, bron: any}[]} V
 * @property {{naam: string, a: string, b: string, bron: any}[]} I  stroombron: de stroom van a door de bron naar b
 * @property {{naam: string, a: string, b: string, c: string, d: string, w: number, stroom: boolean}[]} E  E (spanning) en G (stroom van a naar b)
 * @property {{naam: string, a: string, b: string, u: string, spanning: boolean, params: Record<string, number>}[]} B
 *   niet-lineaire bron: de stroom van a door de bron naar b, of (spanning) de spanning V(a) − V(b); params: uit `.param`
 * @property {{naam: string, a: string, b: string, stuur: string, ron: number, roff: number, vt: number}[]} SW
 * @property {Record<string, string>} richtlijnen  uit `* @naam waarde`
 * @property {Map<string, any>} apparaten  per onderdeel (naam in kleine letters) hoe zijn stroom te vinden is
 * @property {{naam: string, soort: string, chip: import("./digitaal.js").Chip, lees: Record<string, string>, zet: Record<string, string>}[]} digitaal
 *   digitale chips die de kern als gebeurtenis rekent: welke knopen hij leest, welke bron per uitgang
 * @property {{naam: string, z0: number, td: number, poorten: [string, string][], zet: string[]}[]} tlijnen
 *   T-kaarten (tlijn.js): de vertraging in seconden, per poort de knopen + en −, en de bron achter Z0
 */

/**
 * @param {string} tekst de netlijst
 * @param {{digitaal?: boolean, chips?: Record<string, import("./digitaal.js").Chip>}} [opties] digitaal: false rekent een digitale
 *   chip uit zijn gedragsmodel (om te vergelijken); chips: digitale chips op de naam van hun subcircuit, naast of in plaats van CHIPS
 * @returns {Onderdelen}
 */
export function leesNetlijst(tekst, opties = {}) {
  /** @type {Onderdelen} */
  const o = { R: [], C: [], V: [], I: [], E: [], B: [], SW: [], digitaal: [], tlijnen: [], richtlijnen: {}, apparaten: new Map() };
  /** @type {{naam: string, a: string, b: string, w: number, x: string, m: number}[]} */
  const spoelen = [];
  /** @type {{naam: string, l1: string, l2: string, k: number}[]} */
  const koppelingen = [];
  for (const m of tekst.matchAll(/^\*\s*@(\w+)\s+(\S+)/gm)) o.richtlijnen[m[1]] = m[2];

  // Regels: de titel eraf, vervolgregels (+) aan elkaar, commentaar weg.
  const regels = [];
  for (const ruw of tekst.split(/\r?\n/).slice(1)) {
    const r = ruw.replace(/\s;.*$/, "").trim();
    if (!r || r[0] === "*" || r[0] === ";") continue;
    if (r[0] === "+" && regels.length) regels[regels.length - 1] += " " + r.slice(1).trim();
    else regels.push(r);
  }

  /** @type {Map<string, {soort: string, p: Record<string, number>}>} */
  const modellen = new Map();
  /** @type {Map<string, {pinnen: string[], regels: string[], params: Record<string, number>}>} */
  const subckts = new Map();
  /** @type {Record<string, number>} */
  const globaal = {};
  const leesParams = (r, doel) => { for (const m of r.matchAll(/(\w+)\s*=\s*([-+.\w]+)/g)) doel[m[1].toLowerCase()] = getal(m[2]); };
  const kaarten = [];
  let rshunt = 0;
  /** @type {{pinnen: string[], regels: string[], params: Record<string, number>}[]} */
  const stapel = [];
  for (const r of regels) {
    if (r[0] !== ".") { (stapel.length ? stapel[stapel.length - 1].regels : kaarten).push(r); continue; }
    const kop = r.split(/\s+/);
    const wat = kop[0].toLowerCase();
    if (wat === ".subckt") {
      const s = { pinnen: kop.slice(2), regels: [], params: {} };
      subckts.set(kop[1].toUpperCase(), s);
      stapel.push(s);
    } else if (wat === ".ends") stapel.pop();
    else if (wat === ".param" || wat === ".params") leesParams(r.slice(wat.length), stapel.length ? stapel[stapel.length - 1].params : globaal);
    else if (wat === ".model") {
      const m = /^\.model\s+(\S+)\s+(\w+)\s*(?:\((.*)\))?/i.exec(r);
      if (m) modellen.set(m[1].toUpperCase(), { soort: m[2].toUpperCase(), p: params(m[3]) });
    } else if (wat === ".options" || wat === ".option") {
      const m = /\brshunt\s*=\s*([-+.\w]+)/i.exec(r);
      if (m) rshunt = getal(m[1]);
    } else if (wat === ".include" || wat === ".lib") {
      throw new NietAfleidbaar("", `een bibliotheek van buiten (${r}) kan het toestandsmodel niet lezen`);
    }
    // .tran, .save, .end en dergelijke horen bij de andere motor.
  }

  const model = (naam, modelnaam, soorten) => {
    const m = modellen.get(String(modelnaam).toUpperCase());
    if (!m) throw new NietAfleidbaar(naam, `het model ${modelnaam} staat niet in de netlijst`);
    if (!soorten.includes(m.soort)) throw new NietAfleidbaar(naam, `het model ${modelnaam} is een ${m.soort}; dat kent het toestandsmodel hier niet`);
    return m;
  };

  /**
   * @param {string} r de kaart
   * @param {(knoop: string) => string} kn hernoemt een knoop (binnen een subcircuit)
   * @param {string} achter achtervoegsel voor namen binnen een subcircuit
   * @param {number} diepte
   * @param {Record<string, number>} par de parameters die hier gelden
   */
  const kaart = (r, kn, achter, diepte, par) => {
    const sp = r.indexOf(" ");
    const naam = (sp < 0 ? r : r.slice(0, sp)) + achter;
    const rest = sp < 0 ? "" : r.slice(sp + 1).trim();
    const d = rest.split(/\s+/);
    const eis = (n) => { if (d.length !== n) throw new NietAfleidbaar(naam, `onverwachte vorm: ${r}`); };
    const k = naam[0].toUpperCase();
    if (k === "R") { eis(3); o.R.push({ naam, a: kn(d[0]), b: kn(d[1]), w: getal(d[2]) }); o.apparaten.set(naam.toLowerCase(), { soort: "R", ...o.R[o.R.length - 1] }); }
    else if (k === "C") { eis(3); o.C.push({ naam, a: kn(d[0]), b: kn(d[1]), w: getal(d[2]), stijf: false }); }
    else if (k === "L") {
      eis(3);
      const w = getal(d[2]);
      if (!(w > 0)) throw new NietAfleidbaar(naam, `een spoel vraagt een zelfinductie groter dan nul: ${r}`);
      spoelen.push({ naam, a: kn(d[0]), b: kn(d[1]), w, x: naam + "_i", m: 0 });
    } else if (k === "K") {
      eis(3);
      const kf = getal(d[2]);
      if (!(Math.abs(kf) <= 1)) throw new NietAfleidbaar(naam, `de koppelfactor ligt tussen −1 en 1: ${r}`);
      koppelingen.push({ naam, l1: (d[0] + achter).toLowerCase(), l2: (d[1] + achter).toLowerCase(), k: kf });
    }
    else if (k === "T") {
      // Verliesvrije lijn met een vaste vertraging: T1 a+ a- b+ b- Z0=600 TD=33m (zie tlijn.js).
      const p = Object.fromEntries(d.slice(4).map((x) => { const [sleutel, w] = x.split("="); return [sleutel.toLowerCase(), w]; }));
      if (d.length !== 6 || p.z0 === undefined || p.td === undefined) throw new NietAfleidbaar(naam, `een lijn vraagt vier knopen, Z0= en TD=: ${r}`);
      const [z0, td] = [getal(p.z0), getal(p.td)];
      if (!(z0 > 0) || !(td > 0)) throw new NietAfleidbaar(naam, `Z0 en TD van een lijn zijn groter dan nul: ${r}`);
      /** @type {[string, string][]} */
      const poorten = [[kn(d[0]), kn(d[1])], [kn(d[2]), kn(d[3])]];
      const zet = poorten.map(([plus, min], j) => {
        const [e, x] = [`${naam}.e${j + 1}`, `${naam}.x${j + 1}`];
        const bron = `V${naam}_e${j + 1}`;
        o.V.push({ naam: bron, a: e, b: "0", bron: { soort: "DC", waarde: 0 } });
        if (min === "0") o.R.push({ naam: `R${naam}_z${j + 1}`, a: plus, b: e, w: z0, lijn: true });
        else {
          o.E.push({ naam: `E${naam}_e${j + 1}`, a: x, b: min, c: e, d: "0", w: 1, stroom: false });
          o.R.push({ naam: `R${naam}_z${j + 1}`, a: plus, b: x, w: z0, lijn: true });
        }
        return bron;
      });
      o.tlijnen.push({ naam, z0, td, poorten, zet });
    }
    else if (k === "V" || k === "I") o[k].push({ naam, a: kn(d[0]), b: kn(d[1]), bron: leesBron(naam, d.slice(2).join(" ")) });
    else if (k === "E" || k === "G") { eis(5); o.E.push({ naam, a: kn(d[0]), b: kn(d[1]), c: kn(d[2]), d: kn(d[3]), w: getal(d[4]), stroom: k === "G" }); }
    else if (k === "S") {
      eis(5);
      if (kn(d[3]) !== "0") throw new NietAfleidbaar(naam, "de stuuringang van een schakelaar moet tegen aarde staan");
      const m = model(naam, d[4], ["SW"]).p;
      o.SW.push({ naam, a: kn(d[0]), b: kn(d[1]), stuur: kn(d[2]), ron: m.ron ?? 1, roff: m.roff ?? 1e12, vt: m.vt ?? 0 });
    } else if (k === "B") {
      const m = /^(\S+)\s+(\S+)\s+([IV])\s*=\s*(.+)$/i.exec(rest);
      if (!m) throw new NietAfleidbaar(naam, "een B-bron vraagt I=... of V=...");
      // De stroom door een bron uit hetzelfde subcircuit: I(Vq) wordt I(Vq.XU1).
      const u = m[4].replace(/\bI\(\s*([^()\s]+)\s*\)/gi, (_, bron) => `I(${bron}${achter})`).replace(/\bV\(\s*([^,()\s]+)\s*(?:,\s*([^,()\s]+)\s*)?\)/gi, (_, a, b) => (b === undefined ? `V(${kn(a)})` : `V(${kn(a)},${kn(b)})`));
      o.B.push({ naam, a: kn(m[1]), b: kn(m[2]), u, spanning: m[3].toUpperCase() === "V", params: par });
    } else if (k === "D") {
      eis(3);
      const m = model(naam, d[2], ["D"]).p;
      let a = kn(d[0]);
      const kat = kn(d[1]);
      if ((m.rs ?? 0) > 0) { o.R.push({ naam: naam + "_rs", a, b: naam + "_i", w: m.rs }); a = naam + "_i"; }
      const nvt = (m.n ?? 1) * VT;
      let u = `${m.is ?? 1e-14}*(exp(V(${a},${kat})/${nvt})-1)`;
      // Doorslag: -IBV bij V = -BV, exponentieel daaronder (zoals ngspice).
      if (m.bv !== undefined) u += `-${m.ibv ?? 1e-3}*exp((0.0-V(${a},${kat})-${m.bv})/${nvt})`;
      o.B.push({ naam, a, b: kat, u, spanning: false, params: {} });
      o.apparaten.set(naam.toLowerCase(), { soort: "D", naam });
    } else if (k === "Q") {
      eis(4);
      const mm = model(naam, d[3], ["NPN", "PNP"]);
      const [c, b, e] = [kn(d[0]), kn(d[1]), kn(d[2])];
      const is = mm.p.is ?? 1e-16, bf = mm.p.bf ?? 100, br = mm.p.br ?? 1;
      o.apparaten.set(naam.toLowerCase(), { soort: "Q", naam, pnp: mm.soort === "PNP" });
      if (mm.soort === "NPN") {
        o.B.push({ naam: naam + "_ce", a: c, b: e, u: `${is}*(exp(V(${b},${e})/${VT})-exp(V(${b},${c})/${VT}))`, spanning: false, params: {} });
        o.B.push({ naam: naam + "_be", a: b, b: e, u: `${is / bf}*(exp(V(${b},${e})/${VT})-1)`, spanning: false, params: {} });
        o.B.push({ naam: naam + "_bc", a: b, b: c, u: `${is / br}*(exp(V(${b},${c})/${VT})-1)`, spanning: false, params: {} });
      } else {
        // PNP: dezelfde vergelijkingen met alle spanningen en stromen omgekeerd.
        o.B.push({ naam: naam + "_ce", a: e, b: c, u: `${is}*(exp(V(${e},${b})/${VT})-exp(V(${c},${b})/${VT}))`, spanning: false, params: {} });
        o.B.push({ naam: naam + "_be", a: e, b, u: `${is / bf}*(exp(V(${e},${b})/${VT})-1)`, spanning: false, params: {} });
        o.B.push({ naam: naam + "_bc", a: c, b, u: `${is / br}*(exp(V(${c},${b})/${VT})-1)`, spanning: false, params: {} });
      }
    } else if (k === "J" || k === "M") {
      // FET: J d g s model [area] | M d g s b model [W=.. L=..]
      const mos = k === "M";
      const nk = mos ? 4 : 3;
      if (d.length < nk + 1) throw new NietAfleidbaar(naam, `onverwachte vorm: ${r}`);
      const mm = model(naam, d[nk], mos ? ["NMOS", "PMOS"] : ["NJF", "PJF"]);
      const p = mm.p;
      const pol = mm.soort === "PJF" || mm.soort === "PMOS" ? -1 : 1;
      let [dr, g, sr] = [kn(d[0]), kn(d[1]), kn(d[2])];
      const inst = params(d.slice(nk + 1).join(" "));
      const area = !mos && d[nk + 1] && /^[-+.\d]/.test(d[nk + 1]) ? getal(d[nk + 1]) : (inst.area ?? 1);
      let kf, vto;
      if (mos) {
        if ((p.level ?? 1) !== 1) throw new NietAfleidbaar(naam, `MOSFET level ${p.level}: het toestandsmodel kent alleen level 1`);
        if ((p.gamma ?? 0) !== 0 && kn(d[3]) !== sr) throw new NietAfleidbaar(naam, "body-effect (GAMMA) met de bulk los van de source kent het toestandsmodel niet");
        const w = inst.w ?? 100e-6, l = (inst.l ?? 100e-6) - 2 * (p.ld ?? 0);
        if (!(l > 0)) throw new NietAfleidbaar(naam, "de kanaallengte min 2·LD is niet positief");
        kf = ((p.kp ?? 2e-5) / 2) * (w / l) * (inst.m ?? 1);
        vto = pol * (p.vto ?? 0); // ngspice: VTO van een PMOS is negatief opgegeven
      } else {
        if ((p.b ?? 1) !== 1) throw new NietAfleidbaar(naam, "de doping-staart B ≠ 1 van een JFET kent het toestandsmodel niet");
        kf = (p.beta ?? 1e-4) * area;
        vto = p.vto ?? -2; // ngspice: ook bij een PJF zoals opgegeven
      }
      const lam = p.lambda ?? 0;
      if ((p.rd ?? 0) > 0) { o.R.push({ naam: naam + "_rd", a: dr, b: naam + "_d", w: p.rd / area }); dr = naam + "_d"; }
      if ((p.rs ?? 0) > 0) { o.R.push({ naam: naam + "_rs", a: naam + "_s", b: sr, w: p.rs / area }); sr = naam + "_s"; }
      // In het eigen assenstelsel: bij een P-kanaal alle spanningen en de stroom omgekeerd.
      const V = (a, b) => (pol > 0 ? `V(${a},${b})` : `V(${b},${a})`);
      const kw = (v) => `max(${v}-(${vto}),0)*max(${v}-(${vto}),0)`;
      let u = `${kf}*(${kw(V(g, sr))}-${kw(V(g, dr))})`;
      if (lam !== 0) u += `*(1+${lam}*max(${V(dr, sr)},${V(sr, dr)}))`;
      const [van, naar] = pol > 0 ? [dr, sr] : [sr, dr];
      o.B.push({ naam, a: van, b: naar, u, spanning: false, params: {} });
      if (!mos) {
        const is = (p.is ?? 1e-14) * area, nvt = (p.n ?? 1) * VT;
        for (const [x, ext] of [[sr, "_gs"], [dr, "_gd"]]) {
          const [a, b] = pol > 0 ? [g, x] : [x, g];
          o.B.push({ naam: naam + ext, a, b, u: `${is}*(exp(V(${a},${b})/${nvt})-1)`, spanning: false, params: {} });
        }
      }
      o.apparaten.set(naam.toLowerCase(), { soort: k, naam });
    } else if (k === "X") {
      const sub = d[d.length - 1].toUpperCase();
      const pinnen = d.slice(0, -1).map(kn);
      if (sub === "TL07X") {
        // De opamp van stem 1: eenpolig en lineair, met een harde klem op de uitgang van het model
        // (richtlijn @klem). Een tanh binnen een lus met een versterking van 2e5 laat Newton heen en
        // weer klappen tussen de twee verzadigingen; daarom staat hij hier vast uitgeschreven.
        if (pinnen.length !== 3) throw new NietAfleidbaar(naam, "TL07X heeft drie pinnen");
        const [p, n, uit] = pinnen, x = naam + "_x";
        o.R.push({ naam: naam + "_rin", a: p, b: n, w: 1e12 });
        o.R.push({ naam: naam + "_rp", a: x, b: "0", w: 2e8 });
        o.C.push({ naam: naam + "_cp", a: x, b: "0", w: 53.05e-12, stijf: true });
        o.E.push({ naam: "G" + naam, a: "0", b: x, c: p, d: n, w: 1e-3, stroom: true });
        o.R.push({ naam: naam + "_ro", a: uit, b: "0", w: 50 });
        o.E.push({ naam: "G" + naam + "_o", a: "0", b: uit, c: x, d: "0", w: 1 / 50, stroom: true });
        return;
      }
      const s = subckts.get(sub);
      if (!s) throw new NietAfleidbaar(naam, `het subcircuit ${d[d.length - 1]} staat niet in de netlijst`);
      if (s.pinnen.length !== pinnen.length) throw new NietAfleidbaar(naam, `het subcircuit ${sub} heeft ${s.pinnen.length} pinnen, de aanroep ${pinnen.length}`);
      const dig = opties.chips?.[sub] ?? CHIPS[sub];
      if (dig && opties.digitaal !== false) { digitaalDeel(o, naam, sub, keurChip(sub, dig), s.pinnen, pinnen); return; }
      if (diepte > 8) throw new NietAfleidbaar(naam, "subcircuits te diep genest");
      const op = new Map(s.pinnen.map((pin, i) => [pin, pinnen[i]]));
      const binnen = (knoop) => (knoop === "0" ? "0" : op.get(knoop) ?? `${naam}.${knoop}`);
      for (const rr of s.regels) kaart(rr, binnen, "." + naam, diepte + 1, { ...globaal, ...s.params });
    } else {
      throw new NietAfleidbaar(naam, `een onderdeel van soort ${k} kent het toestandsmodel nog niet`);
    }
  };
  for (const r of kaarten) kaart(r, (x) => x, "", 0, globaal);

  // Spoelen en hun koppelingen (zie GYR). Pas hier, omdat een K naar spoelen wijst die later in de netlijst mogen staan.
  const spoel = new Map(spoelen.map((s) => [s.naam.toLowerCase(), s]));
  for (const kp of koppelingen) {
    const s1 = spoel.get(kp.l1), s2 = spoel.get(kp.l2);
    if (!s1 || !s2 || s1 === s2) throw new NietAfleidbaar(kp.naam, `de koppeling wijst naar een spoel die niet in de netlijst staat (${!s1 ? kp.l1 : kp.l2})`);
    const M = kp.k * Math.sqrt(s1.w * s2.w);
    s1.m += M; s2.m += M;
    if (M !== 0) o.C.push({ naam: kp.naam + "_m", a: s1.x, b: s2.x, w: -M * GYR * GYR, stijf: false });
  }
  for (const s of spoelen) {
    o.E.push({ naam: "G" + s.naam, a: s.a, b: s.b, c: s.x, d: "0", w: GYR, stroom: true });        // de spoelstroom, van a naar b
    o.E.push({ naam: "G" + s.naam + "_v", a: "0", b: s.x, c: s.a, d: s.b, w: GYR, stroom: true });  // de spanning over de spoel laadt de stroomknoop
    if (s.w + s.m !== 0) o.C.push({ naam: s.naam + "_l", a: s.x, b: "0", w: (s.w + s.m) * GYR * GYR, stijf: false });
    o.apparaten.set(s.naam.toLowerCase(), { soort: "L", naam: s.naam, x: s.x });
  }

  if (rshunt > 0) {
    // Zoals ngspice: een lek op elke knoop, zodat een open ingang niet zweeft. Ook op een knoop
    // die alleen een stuuringang is (de + van een opamp waar niets aan hangt).
    const knopen = new Set();
    for (const lijst of [o.R, o.C, o.V, o.I, o.B, o.E, o.SW]) for (const e of lijst) { knopen.add(e.a); knopen.add(e.b); }
    for (const e of o.E) { knopen.add(e.c); knopen.add(e.d); }
    for (const e of o.SW) knopen.add(e.stuur);
    for (const e of o.B) for (const m of e.u.replace(/\bI\([^()]*\)/gi, "0").matchAll(/\bV\(([^,()]+)(?:,([^,()]+))?\)/g)) { knopen.add(m[1]); if (m[2]) knopen.add(m[2]); }
    knopen.delete("0");
    for (const x of [...knopen].sort()) o.R.push({ naam: "Rshunt_" + x, a: x, b: "0", w: rshunt });
  }
  return o;
}
