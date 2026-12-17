// @ts-check
/**
 * naarCoreModel — de uitkomst van `leesKicad` als kernmodel van het profiel "schakeling":
 * elementen (onderdeel, pootje, net/aarde/voeding, draad) en één diagram per blad.
 *
 *  - Een geplaatst symbool wordt een onderdeel met zijn tekening in `data.symbool` (paden en
 *    tekstplekken in px, in de maat van het voorkomen) en een pootje per pen op zijn rand.
 *    Een symbool met meer eenheden (een viervoudige opamp) geeft een onderdeel per geplaatste
 *    eenheid (U1A, U1B) met dezelfde `data.referentie`.
 *  - Een net over alle bladen is één element. Elk aaneengesloten stuk bedrading (groep) is een
 *    voorkomen van dat net; een voedingssymbool is zelf zo'n voorkomen.
 *  - Elk pootje krijgt één draad naar zijn net, met het voorkomen in `connectorVoorkomens` en de
 *    route uit KiCad als knikpunten in `diagram.lijnen`.
 *
 *  - Per blad een `bronbestand`: de tekst van het KiCad-bestand, voor de weg terug.
 *  - Het `schema` als geheel (verwijst naar het hoofdblad) en per blad een `blad` met zijn
 *    titelblok, papierformaat en paginanummer (verwijst naar zijn diagram en naar het schema).
 *
 * Schaal: 1,27 mm (het raster van KiCad) = 10 px.
 */
import { FUNCTIE_VELD } from "../functie.js";
import { POOTJE_MAAT, POORT_MAAT, NET_MAAT, AARDE_MAAT, VOEDING_MAAT } from "../vormen.js";
import { simUitVelden } from "../spice.js";
import { SCHAKELING_ID } from "../descriptor.js";

/** px per mm. */
export const SCHAAL = 10 / 1.27;
const S = SCHAAL;
const px = (mm) => Math.round(mm * S * 10) / 10;
const n1 = (v) => Math.round(v * 10) / 10;
const sleutel = (x, y) => `${Math.round(x * 10000)},${Math.round(y * 10000)}`;

const SOORT_NL = {
  passive: "passief",
  input: "ingang",
  output: "uitgang",
  bidirectional: "tweerichting",
  tri_state: "tri-state",
  power_in: "voeding in",
  power_out: "voeding uit",
  open_collector: "open collector",
  open_emitter: "open emitter",
  free: "vrij",
  unspecified: "onbepaald",
  no_connect: "niet aangesloten",
};

/** `~{OE}` (streep erboven in KiCad) → OE met een streep boven elke letter. */
const schoneNaam = (naam) => String(naam || "").replace(/~\{([^}]*)\}/g, (_, t) => [...t].map((c) => `${c}̅`).join(""));

/**
 * Het elementtype van een geplaatst symbool: eerst uit het bibliotheeksymbool en de waarde (een
 * opamp en een regelaar heten allebei U), dan uit de letters van de referentie (R1 → weerstand).
 */
const EIGEN_TYPEN = new Set(["weerstand", "potmeter", "dubbelepotmeter", "condensator", "spoel", "diode", "led", "transistor", "buis", "trafo", "opamp", "regelaar", "ic", "onderdeel", "schakelaar", "kristal", "zekering", "relais", "stekker"]);

export function typeVan(sym) {
  const lib = String(sym.libId || "");
  // Een onderdeel dat in Omnium is getekend en naar KiCad is geschreven (kicadSymbolen.js).
  const eigen = /^Omnium:([a-z]+)$/.exec(lib)?.[1];
  if (eigen && EIGEN_TYPEN.has(eigen)) return eigen;
  const waarde = String(sym.waarde || "");
  if (/Amplifier_Operational|Opamp/i.test(lib) || /^(TL0[678]\d|LM358|LM324|LM741|NE5532|NE5534|OPA\d|MCP60\d|LMV\d|AD8\d|OP07|RC4558|NJM\d|LF35\d|TLV\d|TLC27)/i.test(waarde)) return "opamp";
  if (/Regulator|Reference_Voltage/i.test(lib) || /^(78[LM]?\d\d|79[LM]?\d\d|LM78|LM79|AMS1117|LD1117|LM317|LM337|LM1117|MCP1700|AP2112|LP29|XC62|TPS7|REF\d|LM4040|TL431)/i.test(waarde)) return "regelaar";
  if (/^Valve|(^|:)(ECC|EL|EF|GZ|EZ|PCC)d/i.test(lib) || /^(ECCd|ELd|EFd|GZd|EZd|12A[XTU]7|6L6|6V6|5Y3|KTd)/i.test(waarde)) return "buis";
  if (/Transformer/i.test(lib)) return "trafo";
  // R_Potentiometer_Dual: één symbool met zes pootjes. De variant _Separate (twee eenheden) blijft
  // een potmeter per eenheid; een behuizing met delen leest de lezer nog niet als één onderdeel.
  if (/(^|:)R_Potentiometer_Dual(_MountingPin)?$/i.test(lib)) return "dubbelepotmeter";
  if (/(^|:)R_Pot|Potentiometer/i.test(lib)) return "potmeter";
  if (/(^|:)LED/i.test(lib)) return "led";
  if (/^Switch|(^|:)SW_/i.test(lib)) return "schakelaar";
  if (/Crystal|Resonator/i.test(lib)) return "kristal";
  if (/(^|:)(Poly)?[Ff]use/.test(lib)) return "zekering";
  if (/^Relay/i.test(lib)) return "relais";
  if (/^Connector|(^|:)Conn_|Jack|TestPoint/i.test(lib)) return "stekker";
  if (/^Device:R(_|$)/.test(lib)) return "weerstand";
  if (/^Device:C(_|$)/.test(lib)) return "condensator";
  if (/^Device:L(_|$)|Ferrite/.test(lib)) return "spoel";
  if (/^Device:D(_|$)|^Diode/.test(lib)) return "diode";
  if (/^Device:Q_|^Transistor/.test(lib)) return "transistor";
  const letters = (/^[A-Za-z]+/.exec(sym.ref || "") || [""])[0].toUpperCase();
  if (["R", "RN", "TH"].includes(letters)) return "weerstand";
  if (["RV", "VR", "POT"].includes(letters)) return "potmeter";
  if (["C"].includes(letters)) return "condensator";
  if (["L", "FB"].includes(letters)) return "spoel";
  if (["D", "ZD"].includes(letters)) return "diode";
  if (["LED"].includes(letters)) return "led";
  if (["Q", "T"].includes(letters)) return "transistor";
  if (["J", "P", "CN", "X", "JP", "TP", "CON"].includes(letters)) return "stekker";
  if (["SW", "S", "BTN"].includes(letters)) return "schakelaar";
  if (["Y", "XTAL"].includes(letters)) return "kristal";
  if (["F"].includes(letters)) return "zekering";
  if (["K", "RL"].includes(letters)) return "relais";
  if (["V", "VT"].includes(letters)) return "buis";
  if (["TR", "TF"].includes(letters)) return "trafo";
  if (["U", "IC"].includes(letters)) return "ic";
  return "onderdeel";
}

/** Symmetrische tweepolers: de pootjes zijn gelijkwaardig (vuistregel op het bibliotheeksymbool). */
const SYMMETRISCH = /^Device:(R|C|L)(_Small|_US|_Small_US)?$/;

/** SVG-boog door drie punten (begin, midden, eind), in px. */
function boogPad(a, m, b) {
  const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1]));
  if (Math.abs(d) < 1e-9) return `M ${n1(a[0])} ${n1(a[1])} L ${n1(b[0])} ${n1(b[1])}`;
  const ux = ((a[0] ** 2 + a[1] ** 2) * (m[1] - b[1]) + (m[0] ** 2 + m[1] ** 2) * (b[1] - a[1]) + (b[0] ** 2 + b[1] ** 2) * (a[1] - m[1])) / d;
  const uy = ((a[0] ** 2 + a[1] ** 2) * (b[0] - m[0]) + (m[0] ** 2 + m[1] ** 2) * (a[0] - b[0]) + (b[0] ** 2 + b[1] ** 2) * (m[0] - a[0])) / d;
  const r = Math.hypot(a[0] - ux, a[1] - uy);
  // Met de klok mee op het scherm (y omlaag) als het midden rechts van a→b ligt.
  const kruis = (m[0] - a[0]) * (b[1] - m[1]) - (m[1] - a[1]) * (b[0] - m[0]);
  const veeg = kruis > 0 ? 1 : 0;
  const ha = Math.atan2(a[1] - uy, a[0] - ux);
  const hb = Math.atan2(b[1] - uy, b[0] - ux);
  let delta = veeg ? hb - ha : ha - hb;
  while (delta < 0) delta += 2 * Math.PI;
  return `M ${n1(a[0])} ${n1(a[1])} A ${n1(r)} ${n1(r)} 0 ${delta > Math.PI ? 1 : 0} ${veeg} ${n1(b[0])} ${n1(b[1])}`;
}

/**
 * De tekening van één geplaatst symbool: positie en maat van het voorkomen (px op het blad) en
 * `symbool` in de coördinaten van dat voorkomen.
 */
/**
 * De tekening die bij de stijl van een pootje hoort (KiCad `pin … <stijl>`), in mm op het blad:
 *  - `inverted` (ook `inverted_clock`): een bolletje aan de binnenkant van het pootje, dat daarvoor
 *    een eenheid korter wordt;
 *  - `clock` (ook `inverted_clock`, `clock_low`): een driehoekje in het symbool;
 *  - `input_low`, `output_low`, `clock_low`: de polariteitsdriehoek van IEEE, buiten het symbool.
 * Eén plek voor geïmporteerde en hier geplaatste onderdelen (afspraak ONDERDEELBIEB 11-12).
 * @returns {{vormen: any[], pennen: any[]}} de extra vormen, en de pootjes met hun lengte
 */
function metPootjesstijl(pennen) {
  const E = 1.27;
  const vormen = [];
  const uit = pennen.map((p) => {
    const stijl = String(p.stijl || "");
    if (!stijl || stijl === "line") return p;
    const [dx, dy] = p.richting;
    const binnen = [p.x + dx * p.lengte, p.y + dy * p.lengte];
    if (/inverted/.test(stijl)) vormen.push({ soort: "cirkel", m: [binnen[0] - dx * 0.5 * E, binnen[1] - dy * 0.5 * E], r: 0.5 * E, vul: "geen" });
    if (/_low$/.test(stijl)) {
      const [px, py] = Math.abs(dx) > 0.5 ? [0, -1] : [-1, 0];
      vormen.push({ soort: "lijn", punten: [[binnen[0] - dx * E, binnen[1] - dy * E], [binnen[0] + px * 0.5 * E, binnen[1] + py * 0.5 * E], binnen], vul: "geen" });
    }
    if (/clock/.test(stijl)) {
      const [qx, qy] = [-dy, dx];
      vormen.push({ soort: "lijn", punten: [[binnen[0] + qx * 0.5 * E, binnen[1] + qy * 0.5 * E], [binnen[0] + dx * 0.8 * E, binnen[1] + dy * 0.8 * E], [binnen[0] - qx * 0.5 * E, binnen[1] - qy * 0.5 * E]], vul: "geen" });
    }
    return /inverted/.test(stijl) ? { ...p, lengte: Math.max(0, p.lengte - E) } : p;
  });
  return { vormen, pennen: uit };
}

export function tekenSymbool(sym) {
  // De stijl van de pootjes (bolletje, klok, polariteit) hoort bij de tekening.
  const stijl = metPootjesstijl(sym.pennen || []);
  sym = { ...sym, vormen: [...(sym.vormen || []), ...stijl.vormen], pennen: stijl.pennen };
  // Omvang in mm: de tekening en de pootjes (niet de teksten).
  const xs = [];
  const ys = [];
  const neem = (p) => {
    xs.push(p[0]);
    ys.push(p[1]);
  };
  for (const v of sym.vormen) {
    if (v.soort === "lijn") v.punten.forEach(neem);
    else if (v.soort === "rechthoek") [v.a, v.b].forEach(neem);
    else if (v.soort === "cirkel") [[v.m[0] - v.r, v.m[1] - v.r], [v.m[0] + v.r, v.m[1] + v.r]].forEach(neem);
    else if (v.soort === "boog") [v.a, v.m, v.b].forEach(neem);
  }
  for (const p of sym.pennen) {
    neem([p.x, p.y]);
    neem([p.x + p.richting[0] * p.lengte, p.y + p.richting[1] * p.lengte]);
  }
  if (!xs.length) neem([sym.x - 1.27, sym.y - 1.27]), neem([sym.x + 1.27, sym.y + 1.27]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  // Het vak begint en eindigt op het raster van 10 px (de steek van KiCad, 1,27 mm). De Studio
  // sleept de linkerbovenhoek naar het raster: zo blijven de pootjes van twee onderdelen na
  // verslepen op één lijn liggen, wat hun symbool ook is.
  const R = 10;
  const positie = { x: Math.floor((px(x0) + 0.01) / R) * R, y: Math.floor((px(y0) + 0.01) / R) * R };
  const w = Math.max(R, Math.ceil((px(Math.max(...xs)) - positie.x - 0.01) / R) * R);
  const h = Math.max(R, Math.ceil((px(Math.max(...ys)) - positie.y - 0.01) / R) * R);
  const lok = (p) => [n1(px(p[0]) - positie.x), n1(px(p[1]) - positie.y)];

  /** @type {{d: string, vul: string}[]} */
  const paden = [];
  const open = []; // alle lijnen zonder vulling in één pad
  for (const v of sym.vormen) {
    let d = "";
    if (v.soort === "lijn") {
      const pts = v.punten.map(lok);
      if (pts.length < 2) continue;
      d = `M ${pts.map((p) => `${p[0]} ${p[1]}`).join(" L ")}${v.vul !== "geen" ? " Z" : ""}`;
    } else if (v.soort === "rechthoek") {
      const a = lok(v.a);
      const b = lok(v.b);
      d = `M ${Math.min(a[0], b[0])} ${Math.min(a[1], b[1])} H ${Math.max(a[0], b[0])} V ${Math.max(a[1], b[1])} H ${Math.min(a[0], b[0])} Z`;
    } else if (v.soort === "cirkel") {
      const m = lok(v.m);
      const r = n1(v.r * S);
      d = `M ${n1(m[0] - r)} ${m[1]} a ${r} ${r} 0 1 0 ${n1(2 * r)} 0 a ${r} ${r} 0 1 0 ${n1(-2 * r)} 0`;
    } else if (v.soort === "boog") {
      d = boogPad(lok(v.a), lok(v.m), lok(v.b));
    } else continue;
    if (v.vul === "geen") open.push(d);
    else paden.push({ d, vul: v.vul });
  }

  /** @type {any[]} */
  const teksten = [];
  for (const v of sym.vormen) if (v.soort === "tekst" && v.tekst) teksten.push({ x: lok(v.op)[0], y: lok(v.op)[1], anker: "middle", grootte: 9, rol: "vast", tekst: v.tekst });

  for (const p of sym.pennen) {
    if (p.verborgen) continue;
    const [dx, dy] = p.richting;
    const a = lok([p.x, p.y]);
    const b = lok([p.x + dx * p.lengte, p.y + dy * p.lengte]);
    if (p.lengte > 0) open.push(`M ${a[0]} ${a[1]} L ${b[0]} ${b[1]}`);
    const liggend = Math.abs(dx) > 0.5;
    const naam = schoneNaam(p.naam);
    const toonNaam = !sym.pinNamenVerborgen && naam && naam !== "~";
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (toonNaam && sym.pinNamenOffset > 0) {
      // In het symbool, voorbij het binnenste eind van het pootje.
      const o = sym.pinNamenOffset * S;
      teksten.push({
        x: n1(b[0] + dx * o),
        y: n1(b[1] + dy * o),
        anker: liggend ? (dx > 0 ? "start" : "end") : dy < 0 ? "start" : "end",
        grootte: 8,
        ...(liggend ? {} : { staand: true }),
        rol: "pen",
        tekst: naam,
      });
    } else if (toonNaam) {
      teksten.push({ x: n1(mid[0] + (liggend ? 0 : -5)), y: n1(mid[1] + (liggend ? -5 : 0)), anker: "middle", grootte: 8, ...(liggend ? {} : { staand: true }), rol: "pen", tekst: naam });
    }
    if (!sym.pinNummersVerborgen && p.nummer && !(p.lengte > 0)) {
      // Een pootje op de rand (geen streepje): het nummer buiten het symbool, naast de draad.
      teksten.push({ x: n1(a[0] - dx * 7 + (liggend ? 0 : -4)), y: n1(a[1] - dy * 7 + (liggend ? -4 : 0)), anker: "middle", grootte: 7, ...(liggend ? {} : { staand: true }), rol: "nummer", tekst: p.nummer });
    } else if (!sym.pinNummersVerborgen && p.nummer) {
      const onder = toonNaam && !(sym.pinNamenOffset > 0);
      teksten.push({ x: n1(mid[0] + (liggend ? 0 : onder ? 5 : -4)), y: n1(mid[1] + (liggend ? (onder ? 5 : -4) : 0)), anker: "middle", grootte: 7, ...(liggend ? {} : { staand: true }), rol: "nummer", tekst: p.nummer });
    }
  }
  if (open.length) paden.push({ d: open.join(" "), vul: "geen" });

  // Naam (referentie), waarde en functie op de plek die KiCad eraan gaf.
  for (const [veldNaam, rol] of [["Reference", "naam"], ["Value", "waarde"], [FUNCTIE_VELD, "functie"]]) {
    const veld = sym.velden[veldNaam];
    if (!veld || veld.verborgen) continue;
    const p = lok([veld.x, veld.y]);
    let anker = veld.links ? "start" : veld.rechts ? "end" : "middle";
    if (sym.gespiegeldX && anker !== "middle") anker = anker === "start" ? "end" : "start";
    const staand = (veld.hoek === 90 || veld.hoek === 270) !== sym.staand;
    teksten.push({ x: p[0], y: p[1], anker, grootte: rol === "naam" ? 10 : 9, ...(staand ? { staand: true } : {}), rol });
  }
  return { positie, w, h, lok, symbool: { w, h, paden, teksten } };
}

/**
 * Per groep: het punt (of de punten) waar het net staat, en per aansluitpunt (een pootje, of de
 * poort van een subschakeling) de route erheen.
 * @param {any} groep
 * @param {{x: number, y: number}[]} punten - de aansluitpunten van de groep
 * @returns {{knopen: {x: number, y: number, voeding: any|null}[], routes: Map<string, {knoop: number, knikken: number[][]}>}}
 */
function bedrading(groep, punten) {
  /** @type {Map<string, {p: number[], buren: Map<string, number>}>} */
  const graaf = new Map();
  const knoopVan = (x, y) => {
    const k = sleutel(x, y);
    if (!graaf.has(k)) graaf.set(k, { p: [x, y], buren: new Map() });
    return k;
  };
  for (const [x1, y1, x2, y2] of groep.stukken) {
    const a = knoopVan(x1, y1);
    const b = knoopVan(x2, y2);
    const lengte = Math.hypot(x2 - x1, y2 - y1);
    graaf.get(a)?.buren.set(b, lengte);
    graaf.get(b)?.buren.set(a, lengte);
  }
  const penSleutels = new Set(punten.map((pen) => sleutel(pen.x, pen.y)));
  for (const pen of punten) knoopVan(pen.x, pen.y);

  /** @type {{x: number, y: number, voeding: any|null, k: string}[]} */
  const knopen = [];
  if (groep.voedingen.length) {
    const gezien = new Set();
    for (const v of groep.voedingen) {
      const k = knoopVan(v.pen.x, v.pen.y);
      if (gezien.has(k)) continue;
      gezien.add(k);
      knopen.push({ x: v.pen.x, y: v.pen.y, voeding: v, k });
    }
  } else {
    const labelSleutels = new Set(groep.labels.map((l) => sleutel(l.x, l.y)));
    const cx = punten.reduce((s, pen) => s + pen.x, 0) / Math.max(1, punten.length);
    const cy = punten.reduce((s, pen) => s + pen.y, 0) / Math.max(1, punten.length);
    let beste = null;
    let besteScore = -Infinity;
    for (const [k, kn] of graaf) {
      if (penSleutels.has(k)) continue;
      // Een splitsing eerst (hoe drukker hoe beter), dan de plek van een label, dan het midden.
      const graad = kn.buren.size;
      const score = (graad >= 3 ? graad * 1000 : 0) + (labelSleutels.has(k) ? 500 : 0) - Math.hypot(kn.p[0] - cx, kn.p[1] - cy);
      if (score > besteScore) {
        besteScore = score;
        beste = k;
      }
    }
    if (!beste && groep.stukken.length) {
      // Alleen draden van pootje naar pootje: het net komt midden op de langste draad.
      const langste = [...groep.stukken].sort((a, b) => Math.hypot(b[2] - b[0], b[3] - b[1]) - Math.hypot(a[2] - a[0], a[3] - a[1]))[0];
      const [x1, y1, x2, y2] = langste;
      const raster = (v) => Math.round(v / 1.27) * 1.27;
      let mx = (x1 + x2) / 2;
      let my = (y1 + y2) / 2;
      // Op het raster als dat nog op de draad ligt.
      if (Math.abs(y1 - y2) < 1e-6 && Math.abs(raster(mx) - mx) < Math.abs(x2 - x1) / 2 - 0.1) mx = raster(mx);
      if (Math.abs(x1 - x2) < 1e-6 && Math.abs(raster(my) - my) < Math.abs(y2 - y1) / 2 - 0.1) my = raster(my);
      const a = sleutel(x1, y1);
      const b = sleutel(x2, y2);
      beste = knoopVan(mx, my);
      graaf.get(a)?.buren.delete(b);
      graaf.get(b)?.buren.delete(a);
      for (const [k, q] of [[a, [x1, y1]], [b, [x2, y2]]]) {
        const lengte = Math.hypot(q[0] - mx, q[1] - my);
        graaf.get(/** @type {string} */ (k))?.buren.set(beste, lengte);
        graaf.get(beste)?.buren.set(/** @type {string} */ (k), lengte);
      }
    }
    if (!beste) {
      // Geen draad: pootjes die elkaar raken, of een label recht op een pootje.
      beste = knoopVan(punten[0].x, punten[0].y);
    }
    const kn = /** @type {{p: number[]}} */ (graaf.get(beste));
    knopen.push({ x: kn.p[0], y: kn.p[1], voeding: null, k: beste });
  }

  // Kortste weg van elk punt naar het dichtstbijzijnde net-voorkomen (Dijkstra vanuit de knopen).
  const afstand = new Map();
  const via = new Map();
  const bij = new Map();
  const open = new Set();
  knopen.forEach((kn, i) => {
    afstand.set(kn.k, 0);
    bij.set(kn.k, i);
    open.add(kn.k);
  });
  while (open.size) {
    let hier = null;
    for (const k of open) if (hier === null || afstand.get(k) < afstand.get(hier)) hier = k;
    open.delete(hier);
    for (const [buur, lengte] of graaf.get(hier)?.buren || []) {
      const nieuw = afstand.get(hier) + lengte;
      if (nieuw < (afstand.get(buur) ?? Infinity)) {
        afstand.set(buur, nieuw);
        via.set(buur, hier);
        bij.set(buur, bij.get(hier));
        open.add(buur);
      }
    }
  }
  /** @type {Map<string, {knoop: number, knikken: number[][]}>} */
  const routes = new Map();
  for (const k of penSleutels) {
    if (!afstand.has(k)) {
      routes.set(k, { knoop: 0, knikken: [] });
      continue;
    }
    const pad = [];
    for (let s = k; s !== undefined; s = via.get(s)) pad.push(graaf.get(s)?.p);
    // Tussenpunten zonder de punten die op een rechte lijn liggen.
    const knikken = [];
    for (let i = 1; i < pad.length - 1; i++) {
      const [a, b, c] = [pad[i - 1], pad[i], pad[i + 1]];
      const kruis = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(kruis) > 1e-6) knikken.push(b);
    }
    routes.set(k, { knoop: bij.get(k) ?? 0, knikken });
  }
  return { knopen, routes };
}

/**
 * @param {ReturnType<typeof import("./leesKicad.js").leesKicad>} schema
 * @param {{prefix?: string}} [opties] - prefix voor de element-id's (standaard uit de bestandsnaam)
 */
export function kicadNaarCoreModel(schema, { prefix } = {}) {
  const stam = String(schema.bestandsnaam || "schema").replace(/\.kicad_sch$/i, "");
  const pre = prefix || `kc:${stam.replace(/[^\w-]+/g, "_")}`;
  /** @type {Record<string, any>} */
  const elements = {};
  /** @type {Record<string, any>} */
  const diagrams = {};
  const diagnostics = schema.diagnostiek.map((d) => ({ niveau: d.niveau, tekst: d.tekst }));

  // ── Netten: één element per net ──────────────────────────────────────
  const netId = new Map();
  const gebruikt = new Set();
  for (const net of schema.netten) {
    // Een net zonder naam heet naar zijn eerste pootje: dat blijft hetzelfde als er elders in het
    // schema iets verandert (bij opnieuw importeren is het id de identiteit, zie bijwerken.js).
    const eerste = net.leden.map((l) => `${l.ref}.${l.pen}`).sort()[0];
    let id = `${pre}:net:${net.naam ? net.naam.replace(/\s+/g, "_") : `~${eerste}`}`;
    while (gebruikt.has(id)) id += "'";
    gebruikt.add(id);
    netId.set(net, id);
    elements[id] = { id, naam: net.naam, elementType: net.soort, compartimenten: [], data: {} };
  }

  const meerBladen = schema.bladen.length > 1;
  /** `<bladpad van het kind>|<naam>` → het pootje op het bladsymbool (de poort van de subschakeling). */
  const poortVan = new Map();
  for (const blad of schema.bladen) {
    const diagramId = `${pre}:blad:${blad.nr}`;
    /** @type {any[]} */
    const nodes = [];
    /** @type {Record<string, any>} */
    const connectorVoorkomens = {};
    /** @type {Record<string, any>} */
    const lijnen = {};
    /** pen (object uit de lezer) → pootje-id */
    const pootjeVan = new Map();

    // ── Onderdelen met hun pootjes ─────────────────────────────────────
    for (const sym of blad.symbolen) {
      if (sym.voeding || sym.vlag) continue;
      // Een onderdeel dat in Omnium is getekend draagt zijn id mee (veld `Omnium`): het blijft
      // hetzelfde element, met de pootjes zoals het canvas ze noemt.
      const eigenId = sym.velden.Omnium?.tekst || "";
      const id = eigenId || `${pre}:b${blad.nr}:${sym.uuid || `${sym.ref}-${sym.eenheid}`}`;
      const t = tekenSymbool(sym);
      const meerEenheden = sym.aantalEenheden > 1;
      const veld = (n) => {
        const v = sym.velden[n]?.tekst;
        return v && v !== "~" ? v : undefined;
      };
      elements[id] = {
        id,
        naam: meerEenheden ? `${sym.ref}${String.fromCharCode(64 + sym.eenheid)}` : sym.ref,
        elementType: typeVan(sym),
        compartimenten: [],
        data: {
          ...(sym.waarde ? { waarde: sym.waarde } : {}),
          // Ook een leeg veld telt: daar is de functie in KiCad weggehaald (bijwerken.js).
          ...(sym.velden[FUNCTIE_VELD] ? { functie: sym.velden[FUNCTIE_VELD].tekst } : {}),
          ...(meerEenheden ? { referentie: sym.ref, eenheid: sym.eenheid, behuizing: sym.velden.OmniumBehuizing?.tekst || `${pre}:behuizing:${sym.ref}` } : {}),
          bibliotheek: sym.libId,
          ...(veld("Footprint") ? { footprint: veld("Footprint") } : {}),
          ...(veld("Datasheet") ? { datasheet: veld("Datasheet") } : {}),
          ...(sym.nietPlaatsen ? { nietPlaatsen: true } : {}),
          // Het simulatiemodel (KiCad Sim.*-velden; spice.js, 1.25.0).
          ...(simUitVelden(sym.velden) ? { sim: simUitVelden(sym.velden) } : {}),
          // De tweede tekenstijl van KiCad (De Morgan): afspraak ONDERDEELBIEB 11-12.
          ...(sym.stijl === 2 ? { stijl: "demorgan" } : {}),
          symbool: t.symbool,
        },
      };
      nodes.push({ elementId: id, position: t.positie, size: { width: t.w, height: t.h } });
      // Een symbool uit meer delen (een 74LS00: vier poorten en een voedingsdeel): de delen hangen
      // aan één behuizing per referentie in het hele schema (afspraak ONDERDEELBIEB 11-12). De
      // behuizing heeft geen pootjes en staat op geen diagram; zij draagt de definitie.
      if (meerEenheden) {
        // Een behuizing die in Omnium is gemaakt draagt haar id mee (veld `OmniumBehuizing`).
        const bid = sym.velden.OmniumBehuizing?.tekst || `${pre}:behuizing:${sym.ref}`;
        if (!elements[bid]) {
          elements[bid] = {
            id: bid,
            naam: sym.ref,
            elementType: typeVan(sym),
            compartimenten: [],
            data: {
              referentie: sym.ref,
              ...(sym.waarde ? { waarde: sym.waarde } : {}),
              bibliotheek: sym.libId,
              eenheden: sym.aantalEenheden,
              ...(veld("Footprint") ? { footprint: veld("Footprint") } : {}),
              ...(veld("Datasheet") ? { datasheet: veld("Datasheet") } : {}),
            },
          };
        }
      }

      const symmetrisch = SYMMETRISCH.test(sym.libId) && sym.pennen.length === 2;
      const nummers = new Set();
      for (const pen of sym.pennen) {
        let pid = eigenId ? `${id}_p${pen.nummer || "x"}` : `${id}:p${pen.nummer || "x"}`;
        while (nummers.has(pid)) pid += "'";
        nummers.add(pid);
        pootjeVan.set(pen, pid);
        const naam = schoneNaam(pen.naam);
        elements[pid] = {
          id: pid,
          naam: naam && naam !== "~" ? naam : pen.nummer,
          elementType: "pootje",
          compartimenten: [],
          data: {
            randVan: id,
            nummer: pen.nummer,
            soort: SOORT_NL[pen.soort] || "onbepaald",
            ...(symmetrisch ? { uitwisselbaar: "a" } : {}),
            ...(pen.nietAangesloten ? { nietAangesloten: true } : {}),
          },
        };
        const [lx, ly] = t.lok([pen.x, pen.y]);
        // Relatief aan het onderdeel (rand-element); het midden van het blokje op het aansluitpunt.
        nodes.push({ elementId: pid, position: { x: n1(lx - POOTJE_MAAT / 2), y: n1(ly - POOTJE_MAAT / 2) }, size: { width: POOTJE_MAAT, height: POOTJE_MAAT } });
      }
    }

    // ── Onderliggende bladen: een subschakeling met zijn pennen als pootjes ──
    blad.bladsymbolen.forEach((sh, i) => {
      const id = `${pre}:b${blad.nr}:blad${i}`;
      const kind = sh.kindNr === null || sh.kindNr === undefined ? null : `${pre}:blad:${sh.kindNr}`;
      elements[id] = { id, naam: sh.naam || sh.bestand, elementType: "subschakeling", compartimenten: [], data: { ...(kind ? { gedragDiagramId: kind } : {}), beschrijving: `Onderliggend blad ${sh.bestand}` } };
      const positie = { x: px(sh.x), y: px(sh.y) };
      nodes.push({ elementId: id, position: positie, size: { width: Math.max(80, px(sh.w)), height: Math.max(40, px(sh.h)) } });
      for (const pen of sh.pennen) {
        const pid = `${id}:p:${pen.naam}`;
        if (elements[pid]) continue;
        elements[pid] = { id: pid, naam: pen.naam, elementType: "pootje", compartimenten: [], data: { randVan: id, nummer: pen.naam, soort: SOORT_NL[pen.soort] || "onbepaald" } };
        nodes.push({ elementId: pid, position: { x: n1(px(pen.x) - positie.x - POOTJE_MAAT / 2), y: n1(px(pen.y) - positie.y - POOTJE_MAAT / 2) }, size: { width: POOTJE_MAAT, height: POOTJE_MAAT } });
        pootjeVan.set(pen, pid);
        poortVan.set(`${blad.pad}/${sh.uuid}|${pen.naam}`, pid);
      }
    });

    // ── Bedrading: per groep het net-voorkomen en de draden ────────────
    const poortGeplaatst = new Set();
    const binnen = new Set(); // de aansluitpunten die de binnenkant van een poort zijn
    blad.groepen.forEach((groep, gi) => {
      const net = groep.net;
      if (!net) return;
      const punten = [...groep.pennen.map((p) => p.pen), ...groep.bladpennen.map((b) => b.pen)];
      // Een hiërarchisch label is binnen het blad de poort van de subschakeling: hetzelfde
      // pootje als buiten op het bladsymbool, hier los op het diagram.
      for (const l of groep.labels) {
        if (l.soort !== "hierarchisch") continue;
        const pid = poortVan.get(`${blad.pad}|${l.naam}`);
        if (!pid || poortGeplaatst.has(pid)) continue;
        poortGeplaatst.add(pid);
        pootjeVan.set(l, pid);
        binnen.add(l);
        punten.push(l);
        nodes.push({ elementId: pid, position: { x: n1(px(l.x) - POORT_MAAT / 2), y: n1(px(l.y) - POORT_MAAT / 2) }, size: { width: POORT_MAAT, height: POORT_MAAT } });
      }
      if (!punten.length) return;
      const nid = netId.get(net);
      const { knopen, routes } = bedrading(groep, punten);
      const soort = net.soort;
      const nodeIds = knopen.map((kn, i) => {
        const nodeId = `${nid}@b${blad.nr}g${gi}${knopen.length > 1 ? `.${i}` : ""}`;
        const x = px(kn.x);
        const y = px(kn.y);
        // Elk voorkomen met zijn midden op het aansluitpunt (ook aarde en voeding).
        const maat = soort === "aarde" ? AARDE_MAAT : soort === "voeding" ? VOEDING_MAAT : { w: NET_MAAT, h: NET_MAAT };
        nodes.push({ nodeId, elementId: nid, position: { x: n1(x - maat.w / 2), y: n1(y - maat.h / 2) }, size: { width: maat.w, height: maat.h } });
        return nodeId;
      });
      for (const pen of punten) {
        const pid = pootjeVan.get(pen);
        if (!pid) continue;
        const did = `${pid}:${binnen.has(pen) ? "in" : "d"}`;
        elements[did] = { id: did, naam: "", elementType: "draad", source: pid, target: nid, compartimenten: [], data: {} };
        const route = routes.get(sleutel(pen.x, pen.y)) || { knoop: 0, knikken: [] };
        connectorVoorkomens[did] = { bronNodeId: pid, doelNodeId: nodeIds[route.knoop] };
        if (route.knikken.length) lijnen[did] = { knikken: route.knikken.map((p) => ({ x: px(p[0]), y: px(p[1]) })) };
      }
    });

    // ── Vrije tekst ─────────────────────────────────────────────────────
    blad.teksten.forEach((tk, i) => {
      if (!tk.tekst.trim()) return;
      const id = `${pre}:b${blad.nr}:tekst${i}`;
      const regels = tk.tekst.split("\n");
      const breed = Math.min(520, Math.max(120, Math.max(...regels.map((r) => r.length)) * 6.2 + 24));
      const hoog = Math.max(36, Math.ceil(regels.reduce((s, r) => s + Math.max(1, Math.ceil((r.length * 6.2) / (breed - 24))), 0)) * 16 + 18);
      elements[id] = { id, naam: "", elementType: "notitie", compartimenten: [], data: { tekst: tk.tekst } };
      // KiCad zet tekst met de linkeronderhoek op het punt.
      nodes.push({ elementId: id, position: { x: px(tk.x), y: n1(px(tk.y) - hoog) }, size: { width: Math.round(breed), height: hoog } });
    });

    // Het blad als element: titelblok, papier en paginanummer, met een doorklik naar zijn diagram.
    const tb = blad.titelblok || {};
    elements[`${pre}:pagina:${blad.nr}`] = {
      id: `${pre}:pagina:${blad.nr}`,
      naam: meerBladen && blad.nr > 0 ? blad.naam : schema.titel || stam,
      elementType: "blad",
      compartimenten: [],
      data: {
        schema: { profielId: "schakeling05", elementId: `${pre}:schema` },
        gedragDiagramId: diagramId,
        bestand: blad.bestand,
        ...(blad.pagina ? { pagina: blad.pagina } : {}),
        ...(blad.papier ? { papier: blad.papier } : {}),
        ...(tb.titel ? { titel: tb.titel } : {}),
        ...(tb.datum ? { datum: tb.datum } : {}),
        ...(tb.revisie ? { revisie: tb.revisie } : {}),
        ...(tb.bedrijf ? { bedrijf: tb.bedrijf } : {}),
        ...(tb.opmerkingen?.length ? { opmerkingen: tb.opmerkingen.join("\n") } : {}),
      },
    };

    // Het bestand waar dit blad uit komt, ongewijzigd: de export schrijft daarin alleen wat in
    // Omnium veranderd is, zodat alles wat wij niet lezen (bussen, tekstvelden, het titelblok)
    // de rondreis overleeft. Zie naarKicad.js.
    const inhoud = schema.bronnen?.[blad.bestand];
    if (inhoud) {
      const bid = `${pre}:bron:${blad.nr}`;
      elements[bid] = { id: bid, naam: blad.bestand, elementType: "bronbestand", compartimenten: [], data: { formaat: "kicad_sch", diagramId, prefix: pre, bladNr: blad.nr, hoofdbestand: schema.bestandsnaam, inhoud } };
    }

    diagrams[diagramId] = {
      id: diagramId,
      naam: meerBladen && blad.nr > 0 ? blad.naam : schema.titel || stam,
      diagramType: SCHAKELING_ID,
      nodes,
      edges: [],
      ...(Object.keys(connectorVoorkomens).length ? { connectorVoorkomens } : {}),
      ...(Object.keys(lijnen).length ? { lijnen } : {}),
    };
  }

  // Het schema als geheel: zijn naam, het hoofdbestand en een doorklik naar het hoofdblad.
  elements[`${pre}:schema`] = {
    id: `${pre}:schema`,
    naam: schema.titel || stam,
    elementType: "schema",
    compartimenten: [],
    data: { gedragDiagramId: `${pre}:blad:0`, hoofdbestand: schema.bestandsnaam, bladen: schema.bladen.length },
  };

  const tel = (type) => Object.values(elements).filter((e) => e.elementType === type).length;
  return {
    diagramTypeId: SCHAKELING_ID,
    elements,
    diagrams,
    meta: { bronFormaat: "kicad_sch", bron: schema.bestandsnaam, prefix: pre, diagnostics },
    diagnostics,
    stats: { bladen: schema.bladen.length, onderdelen: schema.aantalOnderdelen, pootjes: tel("pootje"), netten: schema.netten.length, draden: tel("draad") },
  };
}
