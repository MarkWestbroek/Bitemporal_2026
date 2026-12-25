// @ts-check
/**
 * narekenen — een live run (toestandsmodel) naast ngspice leggen: de scheidsrechter van ADR-0018.
 *
 * Een live run legt vast wat hij rekende: de netlijst van het begin en, bij elke bediening, de
 * netlijst met de nieuwe stand en het tijdstip waarop die inging (`opname.vervolgen`). Dezelfde
 * netlijsten gaan hier door de nauwkeurige motor: het eerste stuk vanaf het werkpunt, elk
 * volgend stuk vanaf de knoopspanningen aan het eind van het vorige (`.ic`, zoals
 * `simuleerVanaf`). De uitkomst staat op hetzelfde raster als de live run, zodat de twee punt
 * voor punt te vergelijken zijn.
 *
 * Voor ngspice begint elk stuk op t = 0, terwijl de live run doorloopt. Een bron die in de tijd
 * loopt (de toon op de ingang, het lichtnet van de voeding) zou in elk stuk dus vooraan zijn golf
 * beginnen; `verschuifBronnen` zet haar op het punt waar ze in de live run is.
 *
 * Een spoel onthoudt haar stroom zoals een condensator zijn spanning. Met alleen knoopspanningen
 * begint ngspice een vervolgstuk met de verkeerde stroom door elke spoel en transformator, en rekent
 * dan iets heel anders dan de live run (gemeten 25-12: een RLC-kring loopt uit de hand). Staat er een
 * spoel in de netlijst, dan krijgt het vervolgstuk daarom de hele toestand mee (`uic`): alle
 * knoopspanningen, ook die binnen een subcircuit, en per spoel haar stroom (`ic=`).
 *
 * Puur: de motor komt als functie binnen (in de Studio `draaiSpice`), dus dit draait ook in Node.
 */
import { bronStap, leesUitkomst, opVasteStap, plakVast } from "./transient.js";
import { getal } from "./toestandsmodel/netlijst.js";

const kort = (/** @type {number} */ x) => String(Number(x.toPrecision(12)));

/**
 * De bronnen van één netlijstregel `vanaf` seconden verder in hun golf zetten: een sinus krijgt de
 * fase van dat moment, een puls of zaagtand een vertraging die zoveel eerder ligt (ngspice rekent
 * een negatieve vertraging als "al zo lang bezig"). Een eenmalige puls (zonder periode), een
 * gedempte sinus en ruis blijven zoals ze zijn.
 * @param {string} regel
 * @param {number} vanaf
 */
export function verschuifBronnen(regel, vanaf) {
  if (!(vanaf > 0) || /^\s*[*.+]/.test(regel)) return regel;
  return regel.replace(/\b(SIN|PULSE)\s*\(([^)]*)\)/gi, (heel, soort, binnen) => {
    let p;
    try { p = binnen.trim().split(/[\s,]+/).filter(Boolean).map(getal); } catch { return heel; }
    if (soort.toUpperCase() === "SIN") {
      const [vo = 0, va = 0, f = 0, td = 0, theta = 0, fase = 0] = p;
      if (!(f > 0) || theta !== 0) return heel;
      if (td > vanaf) return `SIN(${kort(vo)} ${kort(va)} ${kort(f)} ${kort(td - vanaf)} 0 ${kort(fase)})`;
      const graden = (fase + 360 * (((vanaf - td) * f) % 1)) % 360;
      return `SIN(${kort(vo)} ${kort(va)} ${kort(f)} 0 0 ${kort(graden)})`;
    }
    if (p.length < 7 || !(p[6] > 0)) return heel;
    const [v1, v2, td, tr, tf, pw, per] = p;
    // Niet verder terug dan nodig: dezelfde plek in de periode, hooguit één periode eerder.
    const nieuw = td > vanaf ? td - vanaf : -(((vanaf - td) % per));
    return `PULSE(${kort(v1)} ${kort(v2)} ${kort(nieuw)} ${kort(tr)} ${kort(tf)} ${kort(pw)} ${kort(per)})`;
  });
}

/**
 * De toestand aan het eind van een stuk, voor het begin van het volgende: de knoopspanningen (ook die
 * binnen een subcircuit, als `XTR1.PA`) en de stroom door elke spoel. Een spoel heet in de uitkomst van
 * ngspice `i(l1)`, of binnen een subcircuit `i(l.xtr1.lp)`; hier `:L1` en `XTR1:LP`.
 * @param {{tijd: number[], vectoren: Record<string, number[]>}} uitkomst
 * @param {number} t
 * @returns {{knopen: Record<string, number>, stromen: Record<string, number>}}
 */
export function toestandVoorStuk(uitkomst, t) {
  let i = 0;
  while (i + 1 < uitkomst.tijd.length && uitkomst.tijd[i + 1] <= t + 1e-12) i++;
  /** @type {Record<string, number>} */
  const knopen = {}, stromen = {};
  for (const [naam, w] of Object.entries(uitkomst.vectoren)) {
    if (!Number.isFinite(w[i])) continue;
    const v = /^v\(([^()#]+)\)$/.exec(naam);
    if (v) { if (v[1] !== "0") knopen[v[1].toUpperCase()] = w[i]; continue; }
    const s = /^i\((l[^()#]*)\)$/.exec(naam);
    if (!s) continue;
    const delen = s[1].toUpperCase().split(".");
    // `l.xtr1.lp`: de spoel LP in XTR1. Dieper genest (`l.xa.xb.l1`) wordt het pad XA.XB.
    if (delen.length >= 3 && delen[0] === "L") stromen[`${delen.slice(1, -1).join(".")}:${delen[delen.length - 1]}`] = w[i];
    else stromen[`:${s[1].toUpperCase()}`] = w[i];
  }
  return { knopen, stromen };
}

const isSpoel = (/** @type {string} */ r) => /^\s*L/i.test(r);
const metStroom = (/** @type {string} */ r, /** @type {number} */ i) => `${r.replace(/\s+ic\s*=\s*\S+/i, "").trimEnd()} ic=${+i.toPrecision(6)}`;

/**
 * Elke spoel haar beginstroom geven (`ic=`). Een spoel in een subcircuit deelt haar regel met alle
 * exemplaren van dat subcircuit; een exemplaar met een spoelstroom krijgt daarom zijn eigen kopie van
 * het subcircuit (`NAAM__XTR1`). Eén niveau diep: een subcircuit binnen een subcircuit blijft zoals het is.
 * @param {string[]} regels
 * @param {Record<string, number>} stromen zoals `toestandVoorStuk` ze geeft
 */
export function zetSpoelstromen(regels, stromen) {
  /** @type {Record<string, string[]>} */
  const subs = {};
  let in_ = "";
  const uit = regels.map((r) => {
    const kop = /^\s*\.subckt\s+(\S+)/i.exec(r);
    if (kop) { in_ = kop[1].toUpperCase(); subs[in_] = [r]; return r; }
    if (in_) {
      subs[in_].push(r);
      if (/^\s*\.ends\b/i.test(r)) in_ = "";
      return r;
    }
    if (isSpoel(r)) {
      const i = stromen[`:${r.trim().split(/\s+/)[0].toUpperCase()}`];
      return i == null ? r : metStroom(r, i);
    }
    return r;
  });
  const kopieen = [];
  for (let k = 0; k < uit.length; k++) {
    const r = uit[k];
    if (!/^\s*X/i.test(r)) continue;
    const woorden = r.trim().split(/\s+/), x = woorden[0].toUpperCase();
    // De naam van het subcircuit: het laatste woord dat geen parameter (`a=b`) is.
    let w = woorden.length - 1;
    while (w > 0 && woorden[w].includes("=")) w--;
    const sub = subs[woorden[w]?.toUpperCase()];
    if (!sub || !sub.some(isSpoel) || !Object.keys(stromen).some((s) => s.startsWith(`${x}:`))) continue;
    const eigen = `${woorden[w]}__${x}`;
    kopieen.push(...sub.map((s, n) => {
      if (n === 0) return s.replace(/^(\s*\.subckt\s+)\S+/i, `$1${eigen}`);
      if (/^\s*\.ends\b/i.test(s)) return `.ends ${eigen}`;
      if (!isSpoel(s)) return s;
      const i = stromen[`${x}:${s.trim().split(/\s+/)[0].toUpperCase()}`];
      return i == null ? s : metStroom(s, i);
    }));
    woorden[w] = eigen;
    uit[k] = woorden.join(" ");
  }
  return [...uit, ...kopieen];
}

/**
 * Een netlijst klaarzetten voor één stuk: de analyse over `duur` op het raster `stap`, en zo
 * gevraagd de knoopspanningen waarmee het stuk begint. Wat er al aan `.ic` en `.tran` stond, gaat weg.
 * @param {string} tekst
 * @param {{duur: number, stap: number, begin?: Record<string, number>, vanaf?: number, stromen?: Record<string, number>}} opties
 *   `vanaf`: op welk tijdstip van de run dit stuk begint; de bronnen staan dan op dat punt van hun golf.
 *   `stromen`: de stroom door elke spoel aan het begin (zie `toestandVoorStuk`). Staat er een spoel in de
 *   netlijst, dan begint het stuk met de hele toestand (`uic`) in plaats van met een werkpunt.
 */
export function alsStuk(tekst, { duur, stap, begin, vanaf = 0, stromen }) {
  let regels = tekst.split("\n").filter((r) => !/^\.(ic|tran|end)\b/i.test(r.trim())).map((r) => verschuifBronnen(r, vanaf));
  while (regels.length && !regels[regels.length - 1].trim()) regels.pop();
  const heel = !!begin && !!stromen && regels.some(isSpoel);
  if (heel) regels = zetSpoelstromen(regels, /** @type {Record<string, number>} */ (stromen));
  // Alleen knopen die in deze netlijst voorkomen: een andere stand kan een knoop laten vervallen.
  const aanwezig = new Set(regels.filter((r) => r && !/^[*.+]/.test(r)).flatMap((r) => r.split(/[\s(),=]+/)).map((w) => w.toUpperCase()));
  // Een knoop binnen een subcircuit (`XTR1.PA`) telt alleen mee bij de hele toestand, en als zijn exemplaar er nog is.
  const paren = Object.entries(begin || {}).filter(([k, v]) => k !== "0" && Number.isFinite(v) && (k.includes(".") ? heel && aanwezig.has(k.split(".")[0].toUpperCase()) : aanwezig.has(k.toUpperCase())));
  for (let i = 0; i < paren.length; i += 8) regels.push(`.ic ${paren.slice(i, i + 8).map(([k, v]) => `v(${k})=${+v.toPrecision(6)}`).join(" ")}`);
  // De rekenstap: niet grover dan het raster, en fijn genoeg voor de snelste toon (zie `bronStap`).
  const reken = Math.min(stap, bronStap(regels.join("\n")));
  regels.push(`.tran ${stap} ${duur} 0 ${reken < stap ? Number(reken.toPrecision(6)) : stap}${heel ? " uic" : ""}`, ".end", "");
  return regels.join("\n");
}

/**
 * @param {object} wat
 * @param {string} wat.netlijst de netlijst waarmee de run begon
 * @param {{vanaf: number, netlijst: string}[]} [wat.vervolgen] per bediening: het tijdstip en de netlijst met de nieuwe stand
 * @param {number} wat.tot tot welk tijdstip (s) er nagerekend wordt
 * @param {number} wat.stap het raster van de live run (s)
 * @param {(netlijst: string) => Promise<any>} wat.draai de nauwkeurige motor: netlijst in, zijn uitkomst uit
 * @param {(deel: number) => void} [wat.voortgang] na elk stuk: welk deel (0..1) er gerekend is
 * @returns {Promise<{tijd: number[], vectoren: Record<string, number[]>}>}
 */
export async function rekenNa({ netlijst, vervolgen = [], tot, stap, draai, voortgang }) {
  const opRaster = (t) => Math.round(t / stap) * stap;
  const eind = opRaster(tot);
  const stukken = [{ vanaf: 0, netlijst }, ...vervolgen.map((v) => ({ vanaf: opRaster(v.vanaf), netlijst: v.netlijst })).filter((v) => v.vanaf > 0 && v.vanaf < eind - stap / 2).sort((a, b) => a.vanaf - b.vanaf)];
  /** @type {{tijd: number[], vectoren: Record<string, number[]>} | null} */
  let ref = null;
  for (let k = 0; k < stukken.length; k++) {
    const { vanaf } = stukken[k];
    const duur = (k + 1 < stukken.length ? stukken[k + 1].vanaf : eind) - vanaf;
    if (duur < stap / 2) continue;                     // twee bedieningen op hetzelfde rasterpunt: de laatste telt
    const toestand = ref ? toestandVoorStuk(ref, vanaf) : null;
    const r = await draai(alsStuk(stukken[k].netlijst, { duur, stap, vanaf, begin: toestand?.knopen, stromen: toestand?.stromen }));
    const deel = opVasteStap(leesUitkomst(r), stap, duur);
    ref = ref ? plakVast(ref, deel, vanaf) : deel;
    voortgang?.((vanaf + duur) / eind);
  }
  return ref || { tijd: [], vectoren: {} };
}

/**
 * Hoe ver twee uitkomsten op hetzelfde raster uit elkaar liggen, per vector die in beide staat.
 * @param {{tijd: number[], vectoren: Record<string, number[]>}} live
 * @param {{tijd: number[], vectoren: Record<string, number[]>}} ref
 * @returns {{naam: string, grootste: number, op: number, gemiddeld: number, bereik: number}[]}
 *   `grootste`: het grootste verschil en `op` welk tijdstip; `gemiddeld`: de effectieve waarde
 *   van het verschil; `bereik`: hoe ver de referentie zelf uitslaat (max − min)
 */
export function verschil(live, ref) {
  const n = Math.min(live.tijd.length, ref.tijd.length);
  const uit = [];
  for (const [naam, a] of Object.entries(live.vectoren)) {
    const b = ref.vectoren[naam];
    if (!b || !n) continue;
    let grootste = 0, op = 0, kwadraat = 0, min = Infinity, max = -Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(a[i] - b[i]);
      if (d > grootste) { grootste = d; op = live.tijd[i]; }
      kwadraat += d * d;
      if (b[i] < min) min = b[i];
      if (b[i] > max) max = b[i];
    }
    uit.push({ naam, grootste, op, gemiddeld: Math.sqrt(kwadraat / n), bereik: max - min });
  }
  return uit;
}
