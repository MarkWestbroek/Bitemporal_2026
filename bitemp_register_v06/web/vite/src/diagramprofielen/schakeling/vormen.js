// @ts-check
/**
 * schakeling/vormen — de vormen van het profiel "elektronische schakeling" als ShapeType met
 * eigen renderers. Pure `.js`: canvas, documenten en render-svc tekenen hetzelfde.
 *
 *  - `sch-onderdeel`: het symbool van een onderdeel. Een geïmporteerd onderdeel draagt zijn
 *    tekening als gegevens (`data.symbool`, zie kicad/naarCoreModel.js): paden en tekstplekken
 *    in de maat van het voorkomen, al gedraaid en gespiegeld. Zonder die gegevens een
 *    standaardsymbool per type.
 *  - `sch-pootje`: het aansluitpunt op de rand van een onderdeel; een kruis als het bewust
 *    niet aangesloten is.
 *  - `sch-net`: het punt waar draden samenkomen. De stip staat er alleen als er op dít
 *    voorkomen drie of meer draden aankomen (de afspraak van elk schema); bij minder loopt de
 *    draad door.
 *  - `sch-aarde`, `sch-voeding`: het net als aarde- of voedingssymbool.
 *
 * Afwijking van de regel "inhoud is van de motor": de naam (R1) en de waarde (10k) van een
 * onderdeel en de naam van een net tekent de vorm zelf, op de plek waar een schema die zet.
 * De motor kent maar twee plekken (in de vorm of eronder), en daar lopen hier de draden.
 */
import { registreerShapeType, registreerRenderer, vorm } from "../../diagramcore/types/shapeType.js";
import "../../diagramcore/tekenaar/bibliotheek.js";
import { functieTekst } from "./functie.js";
import { staatOpVlak } from "./opVlak.js";

/** De kleur van draden, stippen en netnamen (ook in descriptor.js voor de lijn). */
export const DRAADKLEUR = "#15803d";
export const POOTJE_MAAT = 6;
export const NET_MAAT = 8;
/** Een pootje als poort op het binnendiagram van een subschakeling (groter: het toont zijn naam). */
export const POORT_MAAT = 12;
/** Aarde en voeding: het aansluitpunt is het midden; het symbool staat in de onder- of bovenhelft. */
export const AARDE_MAAT = { w: 20, h: 24 };
export const VOEDING_MAAT = { w: 20, h: 24 };

const n1 = (v) => Math.round(v * 10) / 10;

/** Tekst op een vaste plek; `staand` leest van onder naar boven. */
function tekst(t, x, y, { anker = "start", grootte = 10, staand = false, kleur, vet = false } = {}) {
  if (t === undefined || t === null || t === "") return null;
  const attrs = { x: n1(x), y: n1(y + grootte * 0.35), "text-anchor": anker, "font-size": grootte, fill: kleur };
  if (vet) attrs["font-weight"] = 600;
  if (staand) attrs.transform = `rotate(-90 ${n1(x)} ${n1(y)})`;
  return vorm("text", attrs, String(t));
}

/**
 * Het vak dat de doos én de teksten erbuiten omvat. De motor zet er niets in (`inhoud: "geen"`),
 * maar rekent het mee voor de omvang van de tekening: een naam naast een onderdeel aan de rand
 * van het diagram valt anders buiten beeld.
 * @param {{w: number, h: number}} maat
 * @param {{t: any, x: number, y: number, anker?: string, grootte?: number, staand?: boolean}[]} teksten
 */
export function vakMetTeksten(maat, teksten) {
  let [x0, y0, x1, y1] = [0, 0, maat.w, maat.h];
  for (const { t, x, y, anker = "start", grootte = 10, staand = false } of teksten) {
    if (t === undefined || t === null || t === "") continue;
    const lang = String(t).length * grootte * 0.62;
    const van = anker === "middle" ? -lang / 2 : anker === "end" ? -lang : 0;
    const [ax0, ax1, ay0, ay1] = staand ? [x - grootte * 0.7, x + grootte * 0.7, y - (van + lang), y - van] : [x + van, x + van + lang, y - grootte * 0.7, y + grootte * 0.7];
    x0 = Math.min(x0, ax0);
    x1 = Math.max(x1, ax1);
    y0 = Math.min(y0, ay0);
    y1 = Math.max(y1, ay1);
  }
  return x0 === 0 && y0 === 0 && x1 === maat.w && y1 === maat.h ? null : { x: n1(x0), y: n1(y0), w: n1(x1 - x0), h: n1(y1 - y0) };
}

// ── Onderdeel ─────────────────────────────────────────────────────────────

/**
 * Standaardsymbolen voor een onderdeel zonder eigen tekening (met de hand gemaakt). Elk in een
 * vak van 60 × 30, liggend; `d` = lijnen, `vlak` = gevuld met de achtergrond.
 */
const STANDAARD = {
  weerstand: { vlak: "M 12 8 H 48 V 22 H 12 Z", d: "M 0 15 H 12 M 48 15 H 60" },
  condensator: { d: "M 0 15 H 27 M 33 15 H 60 M 27 4 V 26 M 33 4 V 26" },
  diode: { vlak: "M 22 6 L 38 15 L 22 24 Z", d: "M 0 15 H 22 M 38 15 H 60 M 38 6 V 24" },
  transistor: { vlak: "M 30 15 m -13 0 a 13 13 0 1 0 26 0 a 13 13 0 1 0 -26 0", d: "M 0 15 H 26 M 26 7 V 23 M 26 11 L 36 4 V 0 M 26 19 L 36 26 V 30" },
  potmeter: { vlak: "M 12 12 H 48 V 26 H 12 Z", d: "M 0 19 H 12 M 48 19 H 60 M 30 0 V 10 M 26.5 6 L 30 11 L 33.5 6" },
  dubbelepotmeter: { vlak: "M 4 14 H 24 V 24 H 4 Z M 36 14 H 56 V 24 H 36 Z", d: "M 0 19 H 4 M 24 19 H 36 M 56 19 H 60 M 14 2 V 12 M 46 2 V 12 M 11 8 L 14 13 L 17 8 M 43 8 L 46 13 L 49 8 M 14 4 H 46" },
  spoel: { d: "M 0 15 H 12 a 4.5 4.5 0 0 1 9 0 a 4.5 4.5 0 0 1 9 0 a 4.5 4.5 0 0 1 9 0 a 4.5 4.5 0 0 1 9 0 H 60" },
  led: { vlak: "M 22 8 L 38 17 L 22 26 Z", d: "M 0 17 H 22 M 38 17 H 60 M 38 8 V 26 M 32 5 L 37 0 M 38 7 L 43 2" },
  buis: { vlak: "M 30 15 m -14 0 a 14 14 0 1 0 28 0 a 14 14 0 1 0 -28 0", d: "M 24 8 H 36 M 30 8 V 0 M 21 15 H 25 M 28 15 H 32 M 35 15 H 39 M 0 15 H 21 M 24 22 H 36 M 30 22 V 30" },
  trafo: { d: "M 0 3 H 24 a 4 4 0 0 1 0 8 a 4 4 0 0 1 0 8 a 4 4 0 0 1 0 8 H 0 M 60 3 H 36 a 4 4 0 0 0 0 8 a 4 4 0 0 0 0 8 a 4 4 0 0 0 0 8 H 60 M 30 2 V 28" },
  opamp: { vlak: "M 16 1 L 46 15 L 16 29 Z", d: "M 0 8 H 16 M 0 22 H 16 M 46 15 H 60 M 19 8 H 24 M 19 22 H 24 M 21.5 19.5 V 24.5" },
  regelaar: { vlak: "M 12 3 H 48 V 21 H 12 Z", d: "M 0 12 H 12 M 48 12 H 60 M 30 21 V 30" },
  ic: { vlak: "M 12 1 H 48 V 29 H 12 Z", d: "M 26 1 a 4 4 0 0 0 8 0 M 4 8 H 12 M 4 15 H 12 M 4 22 H 12 M 48 8 H 56 M 48 15 H 56 M 48 22 H 56" },
  schakelaar: { d: "M 0 17 H 20 M 40 17 H 60 M 20 17 L 38 7 M 20 17 h 0.1 M 40 17 h 0.1" },
  kristal: { vlak: "M 25 5 H 35 V 25 H 25 Z", d: "M 0 15 H 20 M 40 15 H 60 M 20 6 V 24 M 40 6 V 24" },
  zekering: { vlak: "M 12 9 H 48 V 21 H 12 Z", d: "M 0 15 H 60" },
  relais: { vlak: "M 12 3 H 48 V 27 H 12 Z", d: "M 12 27 L 48 3" },
  stekker: { vlak: "M 14 2 H 46 V 28 H 14 Z", d: "M 22 10 h 0.1 M 22 20 h 0.1 M 38 10 h 0.1 M 38 20 h 0.1" },
  onderdeel: { vlak: "M 6 2 H 54 V 28 H 6 Z", d: "" },
};
const STANDAARD_MAAT = { w: 60, h: 30 };
/** Naam boven en waarde onder een onderdeel zonder eigen tekening. */
const standaardTeksten = ({ w, h }) => [{ x: w / 2, y: -8, anker: "middle", grootte: 10, rol: "naam" }, { x: w / 2, y: h + 8, anker: "middle", grootte: 9, rol: "waarde" }];
/** Wat er bij een tekst van het symbool staat. Het label van de functie komt uit functieTekst. */
const inhoudVan = (t, element) => (t.rol === "naam" ? element?.naam : t.rol === "waarde" ? element?.data?.waarde : t.rol === "functie" ? null : t.tekst);
const tekenFunctie = (f, thema) => f && tekst(f.tekst, f.x, f.y, { anker: f.anker, grootte: f.grootte, staand: !!f.staand, kleur: thema.gedempt });

const onderdeel = {
  maat: ({ element }) => {
    const s = element?.data?.symbool;
    return s?.w && s?.h ? { w: s.w, h: s.h } : STANDAARD_MAAT;
  },
  omtrek(ctx) {
    const { element, thema } = ctx;
    const s = element?.data?.symbool;
    const lijn = { stroke: thema.rand, "stroke-width": 1.5, "stroke-linejoin": "round", "stroke-linecap": "round" };
    if (!s?.w) {
      const st = STANDAARD[ctx.elementType?.id] || STANDAARD.onderdeel;
      const { w, h } = ctx.maat;
      return vorm(
        "g",
        {},
        vorm("g", { transform: `scale(${n1(w / STANDAARD_MAAT.w)} ${n1(h / STANDAARD_MAAT.h)})` }, st.vlak ? vorm("path", { d: st.vlak, fill: thema.vulling, ...lijn }) : null, st.d ? vorm("path", { d: st.d, fill: "none", ...lijn }) : null),
        tekst(element?.naam, w / 2, -8, { anker: "middle", grootte: 10, kleur: thema.inkt, vet: true }),
        tekst(element?.data?.waarde, w / 2, h + 8, { anker: "middle", grootte: 9, kleur: thema.gedempt }),
        tekenFunctie(functieTekst(element, ctx.maat, standaardTeksten(ctx.maat)), thema)
      );
    }
    const kinderen = [];
    for (const p of s.paden || []) {
      const fill = p.vul === "vlak" ? thema.vulling : p.vul === "rand" ? thema.rand : "none";
      kinderen.push(vorm("path", { d: p.d, fill, ...lijn }));
    }
    for (const t of s.teksten || []) {
      const inhoud = inhoudVan(t, element);
      const kleur = t.rol === "nummer" ? thema.gedempt : staatOpVlak(s.paden, t, inhoud) ? thema.inktOpVlak : thema.inkt;
      kinderen.push(tekst(inhoud, t.x, t.y, { anker: t.anker || "start", grootte: t.grootte || 9, staand: !!t.staand, kleur, vet: t.rol === "naam" }));
    }
    kinderen.push(tekenFunctie(functieTekst(element, { w: s.w, h: s.h }, s.teksten), thema));
    return vorm("g", {}, ...kinderen);
  },
  inhoudsvak(ctx) {
    const { element, maat } = ctx;
    const s = element?.data?.symbool;
    const teksten = s?.w ? s.teksten || [] : standaardTeksten(maat);
    const functie = functieTekst(element, maat, teksten);
    return vakMetTeksten(maat, [...teksten.map((t) => ({ ...t, t: inhoudVan(t, element) })), ...(functie ? [{ ...functie, t: functie.tekst }] : [])]);
  },
};
registreerRenderer("sch-onderdeel", onderdeel);

// ── Pootje ────────────────────────────────────────────────────────────────

const pootje = {
  omtrek(ctx) {
    const { w, h } = ctx.maat;
    const k = [];
    if (w > POOTJE_MAAT + 2) {
      // Groter getekend = als poort los op een diagram (de binnenkant van een subschakeling):
      // een open blokje met de naam erboven.
      k.push(vorm("rect", { x: 1, y: 1, width: w - 2, height: h - 2, fill: ctx.thema.vulling, stroke: ctx.thema.rand, "stroke-width": 1.5 }));
      k.push(tekst(ctx.element?.naam, w / 2, -6, { anker: "middle", grootte: 10, kleur: ctx.thema.inkt, vet: true }));
    } else {
      k.push(vorm("rect", { x: n1(w / 2 - 2.5), y: n1(h / 2 - 2.5), width: 5, height: 5, fill: ctx.thema.rand, stroke: "none" }));
    }
    if (ctx.element?.data?.nietAangesloten) {
      const a = 4.5;
      k.push(vorm("path", { d: `M ${n1(w / 2 - a)} ${n1(h / 2 - a)} L ${n1(w / 2 + a)} ${n1(h / 2 + a)} M ${n1(w / 2 + a)} ${n1(h / 2 - a)} L ${n1(w / 2 - a)} ${n1(h / 2 + a)}`, fill: "none", stroke: "#2563eb", "stroke-width": 1.3, "stroke-linecap": "round" }));
    }
    return vorm("g", {}, ...k);
  },
  inhoudsvak: () => null,
};
registreerRenderer("sch-pootje", pootje);

// ── Net ───────────────────────────────────────────────────────────────────

/** Per elementenverzameling: net-id → de draden die erop uitkomen (één keer bepaald). */
const _dradenPerNet = new WeakMap();
function dradenNaar(elementen, netId) {
  if (!elementen) return [];
  let perNet = _dradenPerNet.get(elementen);
  if (!perNet) {
    perNet = new Map();
    for (const e of Object.values(elementen)) {
      if (e?.elementType !== "draad" || !e.target) continue;
      const lijst = perNet.get(e.target);
      if (lijst) lijst.push(e);
      else perNet.set(e.target, [e]);
    }
    _dradenPerNet.set(elementen, perNet);
  }
  return perNet.get(netId) || [];
}

const idVan = (n) => n?.nodeId ?? n?.elementId;

/**
 * De draden die op dít voorkomen van het net aankomen, elk met de kant waar hij vandaan komt
 * ("links", "rechts", "boven", "onder"; null als dat niet te bepalen is).
 *
 * Welk voorkomen een draad kiest staat in `diagram.connectorVoorkomens`; zonder die keuze telt
 * de draad mee als het net hier maar één keer staat. Kent de vorm zijn eigen voorkomen niet
 * (`ctx.node` ontbreekt), dan is de uitkomst `null`: onbekend.
 *
 * @returns {{draad: Object, kant: string|null, punten: {x: number, y: number}[]}[]|null} `punten`: de draad
 *   zoals hij ligt, van het pootje via zijn knikken tot het punt van het net
 */
export function dradenOpVoorkomen(ctx) {
  const { element, diagram, elementen, node } = ctx;
  if (!element || !diagram?.nodes || !elementen) return null;
  const mijnId = idVan(node);
  const voorkomens = diagram.nodes.filter((n) => n.elementId === element.id);
  if (!mijnId && voorkomens.length > 1) return null;
  const ik = (mijnId && voorkomens.find((n) => idVan(n) === mijnId)) || voorkomens[0];
  if (!ik) return null;
  const opDiagram = new Map(diagram.nodes.map((n) => [idVan(n), n]));
  const eerste = new Map();
  for (const n of diagram.nodes) if (!eerste.has(n.elementId)) eerste.set(n.elementId, n);
  const midden = (n, maat) => {
    // Een pootje staat relatief aan zijn onderdeel. Een poort (het pootje van een blok, los op de
    // binnenkant) heeft geen onderdeel op dit diagram en is groter: met de maat van een pootje lag zijn
    // draad een paar pixels scheef, en vielen de stippen van dat net weg (1.52.0).
    const gastheer = eerste.get(elementen[n.elementId]?.data?.randVan);
    const half = (n !== ik && !gastheer && n.size?.width ? n.size.width : maat) / 2;
    const basis = gastheer?.position || { x: 0, y: 0 };
    return { x: (n.position?.x || 0) + basis.x + half, y: (n.position?.y || 0) + basis.y + half };
  };
  const hier = midden(ik, ctx.maat.w);
  const uit = [];
  for (const d of dradenNaar(elementen, element.id)) {
    const paar = diagram.connectorVoorkomens?.[d.id];
    if (paar ? paar.doelNodeId !== idVan(ik) : voorkomens.length > 1) continue;
    // Het vastgelegde voorkomen van de bron telt alleen als het nog het pootje van deze draad is
    // (na het omhangen van een draad kan het achterlopen).
    const vast = paar && opDiagram.get(paar.bronNodeId);
    const bron = (vast?.elementId === d.source ? vast : null) || eerste.get(d.source);
    if (!bron) continue; // het pootje staat niet op dit diagram
    const knikken = diagram.lijnen?.[d.id]?.knikken;
    const doel = Array.isArray(knikken) && knikken.length ? knikken[knikken.length - 1] : midden(bron, POOTJE_MAAT);
    const dx = doel.x - hier.x;
    const dy = doel.y - hier.y;
    const kant = Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 ? null : Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? "links" : "rechts") : dy < 0 ? "boven" : "onder";
    uit.push({ draad: d, kant, punten: [midden(bron, POOTJE_MAAT), ...(Array.isArray(knikken) ? knikken : []), { x: (ik.position?.x || 0) + ctx.maat.w / 2, y: (ik.position?.y || 0) + ctx.maat.h / 2 }] });
  }
  return uit;
}

/**
 * Waar de draden van dit voorkomen uit elkaar gaan: de splitsingen van het net. De draden van
 * één net liggen als een boom over elkaar (router.js); waar drie of meer takken samenkomen hoort
 * een stip.
 *
 * @returns {{stippen: {x: number, y: number}[], opPunt: boolean}|null} de splitsingen naast het
 *   punt van het net (in diagramcoördinaten), en of het punt zelf een splitsing is. Null als dat
 *   niet te zeggen is: een draad ligt scheef (handwerk, import) of de vorm kent zijn draden niet.
 */
export function splitsingen(draden) {
  if (!draden?.length) return null;
  const bij = (a, b) => Math.abs(a - b) < 0.5;
  const stukken = [];
  const hoeken = [];
  let hier = null;
  for (const { punten } of draden) {
    if (!punten || punten.length < 2) return null;
    hier = punten[punten.length - 1];
    for (let i = 0; i + 1 < punten.length; i++) {
      const [a, b] = [punten[i], punten[i + 1]];
      if (!bij(a.x, b.x) && !bij(a.y, b.y)) return null;
      stukken.push([a, b]);
    }
    hoeken.push(...punten);
  }
  // Een splitsing ligt altijd op een hoek of een eind van een van de draden: tel daar de kanten
  // waar een draad vandaan komt.
  const kanten = (p) => {
    const naar = new Set();
    for (const [a, b] of stukken) {
      const op = bij(a.x, b.x) ? bij(p.x, a.x) && p.y >= Math.min(a.y, b.y) - 0.5 && p.y <= Math.max(a.y, b.y) + 0.5 : bij(p.y, a.y) && p.x >= Math.min(a.x, b.x) - 0.5 && p.x <= Math.max(a.x, b.x) + 0.5;
      if (!op) continue;
      for (const e of [a, b]) if (!bij(e.x, p.x) || !bij(e.y, p.y)) naar.add(`${Math.sign(Math.round(e.x - p.x))},${Math.sign(Math.round(e.y - p.y))}`);
    }
    return naar.size;
  };
  const stippen = [];
  for (const p of hoeken) {
    if ((bij(p.x, hier.x) && bij(p.y, hier.y)) || stippen.some((q) => bij(q.x, p.x) && bij(q.y, p.y))) continue;
    if (kanten(p) >= 3) stippen.push({ x: p.x, y: p.y });
  }
  return { stippen, opPunt: kanten(hier) >= 3 };
}

/** De stippen op de splitsingen naast het punt zelf, getekend vanuit het voorkomen van het net. */
function stippenBuiten(ctx, draden) {
  const s = splitsingen(draden);
  if (!s?.stippen.length) return [];
  // De oorsprong van dit voorkomen: het punt van het net is het midden (het eind van elke draad).
  const hier = draden[0].punten[draden[0].punten.length - 1];
  const pos = { x: hier.x - ctx.maat.w / 2, y: hier.y - ctx.maat.h / 2 };
  return s.stippen.map((p) => vorm("circle", { class: "dc-sch-stip", cx: n1(p.x - pos.x), cy: n1(p.y - pos.y), r: 3.6, fill: DRAADKLEUR, stroke: "none" }));
}

/** De korte lijnstukjes van het midden naar de rand, waar een draad aankomt. */
function stompjes(draden, w, h) {
  const kanten = new Set((draden || []).map((d) => d.kant).filter(Boolean));
  const m = { x: w / 2, y: h / 2 };
  const d = [];
  if (kanten.has("links")) d.push(`M 0 ${n1(m.y)} H ${n1(m.x)}`);
  if (kanten.has("rechts")) d.push(`M ${n1(w)} ${n1(m.y)} H ${n1(m.x)}`);
  if (kanten.has("boven")) d.push(`M ${n1(m.x)} 0 V ${n1(m.y)}`);
  if (kanten.has("onder")) d.push(`M ${n1(m.x)} ${n1(h)} V ${n1(m.y)}`);
  return d.length ? vorm("path", { d: d.join(" "), fill: "none", stroke: DRAADKLEUR, "stroke-width": 1.5, "stroke-linecap": "round" }) : null;
}

/** Hoeveel draden hangen er in het hele model aan dit net? */
const totaalDraden = (ctx) => dradenNaar(ctx.elementen, ctx.element?.id).length;

/** Waar de naam van een net staat: rechtsboven het punt, of boven de enige draad. */
function naamPlek(draden, w) {
  const kanten = [...new Set((draden || []).map((d) => d.kant).filter(Boolean))];
  const naarLinks = kanten.length === 1 && kanten[0] === "links";
  const boven = kanten.length === 1 && (kanten[0] === "links" || kanten[0] === "rechts");
  return { x: naarLinks ? w / 2 - 1 : boven ? w / 2 + 1 : w / 2 + 5, y: -3, anker: naarLinks ? "end" : "start" };
}

const net = {
  leestDiagram: true,
  omtrek(ctx) {
    const { w, h } = ctx.maat;
    const draden = dradenOpVoorkomen(ctx);
    // Onbekend (de vorm kent zijn voorkomen niet): een kleine stip, zodat het punt te zien is.
    // Een stip waar drie of meer takken samenkomen. Liggen de draden als een boom, dan telt de
    // ligging (het punt kan midden op een draad liggen, de aftakking ernaast); anders het aantal.
    const split = splitsingen(draden);
    const graad = draden ? (split ? (split.opPunt ? 3 : Math.min(draden.length, 2)) : draden.length) : 3;
    const kinderen = [stompjes(draden, w, h), ...stippenBuiten(ctx, draden)];
    if (graad >= 3) kinderen.push(vorm("circle", { class: "dc-sch-stip", cx: n1(w / 2), cy: n1(h / 2), r: draden ? 3.6 : 2.4, fill: DRAADKLEUR, stroke: "none" }));
    // Een net waar in het hele model nog geen twee draden aan hangen: een open rondje, zodat
    // het punt te zien en te pakken is. Een label aan het eind van één draad is geen los eind.
    else if (graad < 2 && totaalDraden(ctx) < 2) kinderen.push(vorm("circle", { class: "dc-sch-los", cx: n1(w / 2), cy: n1(h / 2), r: 2.6, fill: ctx.thema.vulling, stroke: DRAADKLEUR, "stroke-width": 1.2 }));
    else kinderen.push(vorm("circle", { cx: n1(w / 2), cy: n1(h / 2), r: 0.75, fill: DRAADKLEUR, stroke: "none" }));
    // De naam boven de draad, zoals een label in een schema: komt de enige draad van rechts,
    // dan loopt de naam naar rechts over de draad; van links naar links.
    const plek = naamPlek(draden, w);
    kinderen.push(tekst(ctx.element?.naam, plek.x, plek.y, { anker: plek.anker, grootte: 10, kleur: DRAADKLEUR }));
    return vorm("g", {}, ...kinderen);
  },
  inhoudsvak: (ctx) => vakMetTeksten(ctx.maat, [{ t: ctx.element?.naam, ...naamPlek(dradenOpVoorkomen(ctx), ctx.maat.w) }]),
};
registreerRenderer("sch-net", net);

/**
 * Aarde: drie strepen onder een steel. Het aansluitpunt is het midden van het voorkomen (zoals
 * bij een net), het symbool hangt eronder; de draad mag dus van elke kant komen.
 */
const aarde = {
  leestDiagram: true,
  omtrek(ctx) {
    const { w, h } = ctx.maat;
    const m = w / 2;
    const c = h / 2;
    const naam = ctx.element?.naam;
    return vorm(
      "g",
      {},
      stompjes(dradenOpVoorkomen(ctx), w, h),
      ...stippenBuiten(ctx, dradenOpVoorkomen(ctx)),
      vorm("path", { d: `M ${n1(m)} ${n1(c)} V ${n1(c + 4)} M ${n1(m - 9)} ${n1(c + 4)} H ${n1(m + 9)} M ${n1(m - 6)} ${n1(c + 7.5)} H ${n1(m + 6)} M ${n1(m - 3)} ${n1(c + 11)} H ${n1(m + 3)}`, fill: "none", stroke: DRAADKLEUR, "stroke-width": 1.6, "stroke-linecap": "round" }),
      // De gewone aarde spreekt voor zich; een andere (AGND, GNDA) krijgt haar naam.
      naam && !/^GND$/i.test(naam) ? tekst(naam, m, h + 6, { anker: "middle", grootte: 9, kleur: DRAADKLEUR }) : null
    );
  },
  inhoudsvak: (ctx) => (ctx.element?.naam && !/^GND$/i.test(ctx.element.naam) ? vakMetTeksten(ctx.maat, [{ t: ctx.element.naam, x: ctx.maat.w / 2, y: ctx.maat.h + 6, anker: "middle", grootte: 9 }]) : null),
};
registreerRenderer("sch-aarde", aarde);

/** Voeding: een streep op een steel boven het aansluitpunt (het midden), met de naam erboven. */
const voeding = {
  leestDiagram: true,
  omtrek(ctx) {
    const { w, h } = ctx.maat;
    const m = w / 2;
    const c = h / 2;
    return vorm(
      "g",
      {},
      stompjes(dradenOpVoorkomen(ctx), w, h),
      ...stippenBuiten(ctx, dradenOpVoorkomen(ctx)),
      vorm("path", { d: `M ${n1(m)} ${n1(c)} V ${n1(c - 8)} M ${n1(m - 8)} ${n1(c - 8)} H ${n1(m + 8)}`, fill: "none", stroke: DRAADKLEUR, "stroke-width": 1.6, "stroke-linecap": "round" }),
      tekst(ctx.element?.naam, m, c - 15, { anker: "middle", grootte: 9, kleur: DRAADKLEUR })
    );
  },
  inhoudsvak: (ctx) => vakMetTeksten(ctx.maat, [{ t: ctx.element?.naam, x: ctx.maat.w / 2, y: ctx.maat.h / 2 - 15, anker: "middle", grootte: 9 }]),
};
registreerRenderer("sch-voeding", voeding);

/**
 * Het titelblok van een blad (elementtype `blad`): zoals in de hoek van een KiCad-blad. Titel
 * bovenaan, daaronder datum, revisie en pagina, het bedrijf en de eerste opmerking. Alleen
 * weergave: de gegevens staan in het element, je bewerkt ze in de eigenschappen.
 */
const titelblok = {
  omtrek(ctx) {
    const { w, h } = ctx.maat;
    const d = ctx.element?.data || {};
    const inkt = ctx.thema.inkt;
    const lijn = { fill: "none", stroke: ctx.thema.rand, "stroke-width": 1 };
    const rij = h / 4;
    const eerste = String(d.opmerkingen || "").split("\n")[0];
    return vorm(
      "g",
      {},
      vorm("rect", { x: 0, y: 0, width: n1(w), height: n1(h), fill: ctx.thema.vulling, stroke: ctx.thema.rand, "stroke-width": 1.5 }),
      vorm("path", { d: `M 0 ${n1(rij)} H ${n1(w)} M 0 ${n1(2 * rij)} H ${n1(w)} M 0 ${n1(3 * rij)} H ${n1(w)} M ${n1(w * 0.45)} ${n1(rij)} V ${n1(2 * rij)} M ${n1(w * 0.72)} ${n1(rij)} V ${n1(2 * rij)}`, ...lijn }),
      tekst(d.titel || ctx.element?.naam || "Titel", 6, rij / 2, { grootte: 12, vet: true, kleur: inkt }),
      tekst(d.datum ? `Datum ${d.datum}` : "Datum", 6, rij * 1.5, { grootte: 9, kleur: d.datum ? inkt : ctx.thema.gedempt }),
      tekst(d.revisie ? `Rev ${d.revisie}` : "Rev", w * 0.45 + 6, rij * 1.5, { grootte: 9, kleur: d.revisie ? inkt : ctx.thema.gedempt }),
      tekst(d.pagina ? `Blad ${d.pagina}` : "Blad", w * 0.72 + 6, rij * 1.5, { grootte: 9, kleur: d.pagina ? inkt : ctx.thema.gedempt }),
      tekst(d.bedrijf || "", 6, rij * 2.5, { grootte: 9, kleur: inkt }),
      tekst(eerste, 6, rij * 3.5, { grootte: 9, kleur: ctx.thema.gedempt })
    );
  },
  // Alles staat binnen het vak.
  inhoudsvak: () => null,
};
registreerRenderer("sch-titelblok", titelblok);

/** @type {import("../../diagramcore/types/schema.js").ShapeType[]} */
export const SCHAKELING_SHAPETYPES = [
  { id: "sch-onderdeel", renderer: "sch-onderdeel", parameters: { inhoud: "geen", inktOpCanvas: true }, minMaat: { w: 6, h: 6 } },
  // Subschakeling: een gewoon blok met de naam erin (de motor tekent de naam en het doorklikteken).
  { id: "sch-blok", renderer: "rechthoek", parameters: { inhoud: "naam", naamGrootte: 12, hoekRadius: 2, uitlijning: "midden", randDikte: 1.5 }, minMaat: { w: 80, h: 40 } },
  { id: "sch-pootje", renderer: "sch-pootje", parameters: { inhoud: "geen", inktOpCanvas: true }, minMaat: { w: POOTJE_MAAT, h: POOTJE_MAAT } },
  { id: "sch-net", renderer: "sch-net", parameters: { inhoud: "geen" }, minMaat: { w: NET_MAAT, h: NET_MAAT } },
  { id: "sch-aarde", renderer: "sch-aarde", parameters: { inhoud: "geen" }, minMaat: AARDE_MAAT },
  { id: "sch-voeding", renderer: "sch-voeding", parameters: { inhoud: "geen" }, minMaat: VOEDING_MAAT },
  { id: "sch-titelblok", renderer: "sch-titelblok", parameters: { inhoud: "geen" }, minMaat: { w: 200, h: 80 } },
];

for (const st of SCHAKELING_SHAPETYPES) registreerShapeType(st);
