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
 * Puur: de motor komt als functie binnen (in de Studio `draaiSpice`), dus dit draait ook in Node.
 */
import { leesUitkomst, opVasteStap, plakVast, toestandOp } from "./transient.js";

/**
 * Een netlijst klaarzetten voor één stuk: de analyse over `duur` op het raster `stap`, en zo
 * gevraagd de knoopspanningen waarmee het stuk begint. Wat er al aan `.ic` en `.tran` stond, gaat weg.
 * @param {string} tekst
 * @param {{duur: number, stap: number, begin?: Record<string, number>}} opties
 */
export function alsStuk(tekst, { duur, stap, begin }) {
  const regels = tekst.split("\n").filter((r) => !/^\.(ic|tran|end)\b/i.test(r.trim()));
  while (regels.length && !regels[regels.length - 1].trim()) regels.pop();
  // Alleen knopen die in deze netlijst voorkomen: een andere stand kan een knoop laten vervallen.
  const aanwezig = new Set(regels.filter((r) => r && !/^[*.+]/.test(r)).flatMap((r) => r.split(/[\s(),=]+/)).map((w) => w.toUpperCase()));
  const paren = Object.entries(begin || {}).filter(([k, v]) => k !== "0" && Number.isFinite(v) && aanwezig.has(k.toUpperCase()));
  for (let i = 0; i < paren.length; i += 8) regels.push(`.ic ${paren.slice(i, i + 8).map(([k, v]) => `v(${k})=${+v.toPrecision(6)}`).join(" ")}`);
  regels.push(`.tran ${stap} ${duur} 0 ${stap}`, ".end", "");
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
    const r = await draai(alsStuk(stukken[k].netlijst, { duur, stap, begin: ref ? toestandOp(ref, vanaf) : undefined }));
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
