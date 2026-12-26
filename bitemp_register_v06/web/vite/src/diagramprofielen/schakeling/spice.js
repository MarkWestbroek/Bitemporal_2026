// @ts-check
/**
 * spice — de schakeling als SPICE-netlijst (profiel Schakeling 1.25.0, 12-12; stap 3 van het plan
 * "Simulatie van software en hardware"). Een M2 → M2-afbeelding: van het model (onderdelen,
 * pootjes, netten) naar een netlijst die ngspice, Circuit Studio of KiCad zelf kan doorrekenen.
 *
 * Het simulatiemodel van een onderdeel volgt de velden van KiCad (`Sim.Device`, `Sim.Type`,
 * `Sim.Pins`, `Sim.Params`, `Sim.Library`, `Sim.Name`, `Sim.Enable`), zodat het de rondreis meemaakt:
 *  1. de velden op het geplaatste onderdeel (`data.sim`, uit een KiCad-schema), anders
 *  2. die van zijn onderdeeldefinitie in de bibliotheek (`data.sim`), met eventueel een eigen
 *     modeltekst (`data.simModel`: een `.subckt` of `.model`, bv. een gedragsmodel uit de datasheet);
 *  3. zonder velden een ingebouwd model voor de eenvoudige soorten: weerstand, condensator, spoel,
 *     potmeter (loper in het midden), dubbele potmeter (twee potmeters, één stand), diode en led (standaarddiode), transistor (standaard NPN/PNP)
 *     en opamp (ideaal, per deel); en voor een paar gangbare chips een gedragsmodel op typenaam
 *     (`chipmodellen.js`: multiplexer 4051, comparator LM311, referentie ADR42x, DAC-uitgangen
 *     als stuurbare bron);
 *  4. anders slaat de vertaler het onderdeel over en zegt waarom.
 *
 * Aarde (het net van soort aarde, of een net met de naam GND) is knoop 0. Een bibliotheek van
 * KiCad (`Sim.Library`) wordt een `.include`; het pad moet de simulator zelf kunnen vinden.
 * Analyses (`.tran`, `.ac`) voegt de gebruiker of de simulatieketen toe.
 */
import { definitieVan } from "./bibliotheek/definitie.js";
import { diodeModel } from "./diodes.js";
import { netVanPootje } from "./controle.js";
import { chipmodelVoor, pootjesBijPinnen, kaleNaam } from "./chipmodellen.js";
import { jackBussen } from "./jack.js";
import { jumperBruggen } from "./jumper.js";
import { encoderPootjes, encoderContacten } from "./draaiknop.js";
import { isPoortuitbreider, poortRegels } from "./poortuitbreider.js";
import { grenzenVan, pootjeBij, spiceGetal } from "./grenswaarden.js";
import { verlengLaadpulsen } from "./laadpuls.js";
import { softwareSubckt } from "./softwareOnderdeel.js";

/**
 * Wat de gebruiker in de simulatie kan bedienen. Een jack (1.63.0) heeft `plug`, `pen` (de naam van de tip) en
 * `knoop` (waar de tip aan hangt); bij een dubbele jack is `id` `<element-id>#TOP` en staat het element in `element`.
 * Een jumper met drie pootjes (1.64.0) is twee schakelaars: `<element-id>#12` en `#23`, ook met `element`.
 * Een draaiknop (1.66.0) heeft `stap` (kwartstappen, zonder grens) en `perKlik`; zijn drukknop is een eigen regel
 * `<element-id>#SW`, een schakelaar met `vasthouden` en `element`.
 * @typedef {{id: string, naam: string, soort: string, pos?: number, dicht?: boolean, plug?: boolean, pen?: string,
 *   knoop?: string|null, element?: string, stap?: number, perKlik?: number, vasthouden?: boolean}} Bedienbaar
 */

/** Bekende PNP-typenummers (BC556–BC560, BC327/328, BC856–BC860, 2N3906, 2N2907). */
const PNP_TYPEN = /^(BC5[56]\d|BC32[78]|BC8[56]\d|2N3906|2N2907)/i;

/**
 * Is deze transistor een PNP? Ja als het symbool de variant `pnp` heeft (voorbeelden, plaatsen),
 * als het KiCad-symbool PNP heet (Device:Q_PNP_BEC) of als de waarde een bekend PNP-typenummer is.
 * Heet het KiCad-symbool NPN, dan is het een NPN, wat de waarde ook zegt.
 * Bibliotheek en waarde worden elk apart getoetst: samen in één tekst paste `^BC557` nooit
 * (1.36.2, gevonden door SIMSCH).
 * @param {any} e - het element @param {string} waarde
 */
export function isPnp(e, waarde) {
  if (e?.data?.symboolVariant === "pnp") return true;
  const bieb = e?.data?.bibliotheek || "";
  // Het KiCad-symbool zegt wat er getekend staat; dat gaat voor het typenummer.
  if (/PNP/i.test(bieb)) return true;
  if (/NPN/i.test(bieb)) return false;
  const w = String(waarde || "").trim();
  return /PNP/i.test(w) || PNP_TYPEN.test(w);
}

/** De velden van KiCad en onze sleutels in `data.sim`. */
export const SIM_VELDEN = { "Sim.Device": "device", "Sim.Type": "type", "Sim.Pins": "pins", "Sim.Params": "params", "Sim.Library": "library", "Sim.Name": "name", "Sim.Enable": "enable" };

/**
 * De `Sim.*`-velden van KiCad als `data.sim`, of null als er geen zijn.
 * @param {Record<string, any>} velden naam → tekst (of {tekst})
 */
export function simUitVelden(velden) {
  /** @type {Record<string, string>} */
  const sim = {};
  for (const [veld, sleutel] of Object.entries(SIM_VELDEN)) {
    const v = velden?.[veld];
    const tekst = typeof v === "object" && v ? v.tekst : v;
    if (tekst != null && tekst !== "" && tekst !== "~") sim[sleutel] = String(tekst);
  }
  return Object.keys(sim).length ? sim : null;
}

/**
 * Het simulatiemodel van een onderdeel: de velden van de definitie, aangevuld en overschreven door
 * die van het onderdeel zelf; plus de modeltekst van de definitie.
 * @param {any} onderdeel
 * @param {Record<string, any>} elements
 * @returns {{sim: Record<string, string>, model: string|null}}
 */
export function simVan(onderdeel, elements) {
  const def = definitieVan(onderdeel, elements);
  const behuizing = onderdeel?.data?.behuizing ? elements?.[onderdeel.data.behuizing] : null;
  return {
    sim: { ...(def?.data?.sim || {}), ...(behuizing?.data?.sim || {}), ...(onderdeel?.data?.sim || {}) },
    model: def?.data?.simModel || null,
  };
}

/** `1=K 2=A` → [["1","K"],["2","A"]], in de volgorde van het veld. */
export function leesPins(tekst) {
  return String(tekst || "").trim().split(/\s+/).filter(Boolean).map((p) => {
    const i = p.indexOf("=");
    return i > 0 ? [p.slice(0, i), p.slice(i + 1)] : [p, p];
  });
}

/** `r=10k pos=0.3 type="Q" model="x y"` → {r: "10k", pos: "0.3", type: "Q", model: "x y"}. */
export function leesParams(tekst) {
  /** @type {Record<string, string>} */
  const uit = {};
  const re = /([A-Za-z_][\w.]*)\s*=\s*("([^"]*)"|\S+)/g;
  let m;
  while ((m = re.exec(String(tekst || "")))) uit[m[1].toLowerCase()] = m[3] ?? m[2];
  return uit;
}

/**
 * Een waarde zoals op een schema (`4k7`, `10R`, `1M`, `100nF`, `2µ2`) als SPICE-getal. Let op: in
 * SPICE is `M` milli; een weerstand van 1M is `1Meg`. Wat er achter de waarde staat (`10uF/25V`, `10k 1/4W`)
 * hoort er niet bij: ngspice loopt op de schuine streep vast.
 * @param {string} w
 */
export function spiceWaarde(w) {
  const heel = String(w || "").trim();
  const kop = /^[\d.]+\s*(?:(?:Meg|[pPnNuUµμmMkKgGrR])\d*)?\s*(?:F|H|[ΩΩω]|ohms?)?(?=$|[\s/,])/.exec(heel)?.[0];
  let s = (kop ?? heel).replace(/\s+/g, "").replace(/[Ωω]|ohms?$/i, "").replace(/µ|μ/g, "u");
  s = s.replace(/^([\d.]+)([kKmMuUnNpPgGrR])(\d+)$/, (_, a, e, b) => `${a}.${b}${/[rR]/.test(e) ? "" : e}`);
  s = s.replace(/[FH]$/, "").replace(/[rR]$/, "");
  s = s.replace(/^([\d.]+)M$/, "$1Meg").replace(/^([\d.]+)K$/, "$1k");
  return s;
}

/** Een knoopnaam die elke simulator slikt: `+12V` → `P12V`, `-12V` → `M12V`, `IN1-` → `IN1M`. */
const knoopNaam = (n) => String(n).replace(/\+/g, "P").replace(/[-−]/g, "M").replace(/[^A-Za-z0-9_]/g, "_").replace(/^(\d)/, "N$1");

/**
 * De knopen: per net een naam; aarde is 0, een naamloos net krijgt N1, N2, …
 * @param {Record<string, any>} elements
 * @returns {Map<string, string>} pootje-id → knoop
 */
export function knopenVan(elements) {
  const perPootje = netVanPootje(elements);
  /** @type {Map<string, string>} */
  const vanNet = new Map();
  const bezet = new Set(["0"]);
  let naamloos = 0;
  for (const net of new Set(perPootje.values())) {
    const e = elements[net];
    const naam = e?.naam || "";
    if (e?.elementType === "aarde" || /^(GND|0|AGND|GNDA)$/i.test(naam)) {
      vanNet.set(net, "0");
      continue;
    }
    let k = naam ? knoopNaam(naam) : `N${++naamloos}`;
    for (let i = 2; bezet.has(k); i++) k = naam ? `${knoopNaam(naam)}_${i}` : `N${++naamloos}`;
    bezet.add(k);
    vanNet.set(net, k);
  }
  return new Map([...perPootje].map(([p, net]) => [p, /** @type {string} */ (vanNet.get(net))]));
}

/**
 * Soorten zonder simulatiegedrag: die laten we stil weg. Een zekering met twee pootjes (1.50.0) en een relais
 * (1.51.0, chipmodellen.js) rekenen wel: een zekering met een ander aantal pootjes blijft stil, een relais waarvan
 * de spoel niet te vinden is wordt overgeslagen met de reden.
 */
const STIL = new Set(["stekker", "zekering", "schakelaar", "relais", "kristal"]);

/** Sperspanning (V) waarbij de basis-emitterovergang van een standaardtransistor doorslaat. */
export const EB_DOORSLAG = 6;

/**
 * Doorlaatspanning (V) van een led bij 10 mA, per kleur. Typische waarden voor een gewone
 * 5 mm-led; een led met een eigen model (`Sim.Name` of `simModel`) gebruikt dat.
 * @type {[RegExp, string, number][]}
 */
const LEDKLEUREN = [
  [/infra|\bIR\b/i, "infrarood", 1.2],
  [/rood|red/i, "rood", 1.8],
  [/oranje|orange/i, "oranje", 2.0],
  [/geel|yellow|amber/i, "geel", 2.0],
  [/groen|green/i, "groen", 2.1],
  [/blauw|blue/i, "blauw", 3.0],
  [/wit|white/i, "wit", 3.0],
];

/**
 * Het standaardmodel van een led: een diode met N=2 en 5 ohm in serie, waarvan de lekstroom
 * zo gekozen is dat er bij 10 mA de doorlaatspanning van de kleur over staat. In sperrichting
 * slaat hij bij 5 V door, zoals een echte led. Onbekende kleur: rood.
 * @param {string} tekst waarde en bibliotheek van de led ("groen", "LED_Blue", …)
 * @returns {{naam: string, kleur: string, vf: number, model: string}}
 */
export function ledModel(tekst) {
  const [, kleur, vf] = LEDKLEUREN.find(([re]) => re.test(String(tekst || ""))) || LEDKLEUREN[1];
  const N = 2, RS = 5, VT = 0.025852, I = 0.01;
  const is = I / Math.exp((vf - I * RS) / (N * VT));
  const naam = `LED_${kleur.toUpperCase()}`;
  return { naam, kleur, vf, model: `.model ${naam} D(is=${is.toExponential(3)} n=${N} rs=${RS} bv=5 ibv=1e-5)` };
}

/**
 * De schakeling als SPICE-netlijst.
 * @param {Record<string, any>} elements
 * @param {{titel?: string, onderdelen?: Iterable<string>, stuur?: Record<string, number|string>,
 *   stand?: Record<string, {pos?: number, dicht?: boolean, plug?: boolean, stap?: number}>}} [opties]
 *   `onderdelen`: alleen deze (ids; bv. die op één diagram); anders alle. `stuur`: de waarde van
 *   een stuurbare bron, op sleutel `U31.VOUTA`: een getal (volt) of een SPICE-bronvorm
 *   (`PWL(0 0 1m 2.5)`). Zonder waarde geldt `Sim.Params` van het onderdeel (`VOUTA=2.5`), anders 0 V.
 *   `stand`: hoe een bedienbaar onderdeel staat, op element-id: `pos` (0..1) van de loper van een
 *   potmeter, `dicht` van een schakelaar of jumper, `plug` van een jack met schakelcontact, `stap` van een draaiknop. Zonder stand: de loper in
 *   het midden, de schakelaar open, geen plug in de jack.
 * @returns {{tekst: string, kaart: string[], overgeslagen: {naam: string, reden: string}[],
 *   aangepast: {naam: string, uitleg: string}[],
 *   stuurbaar: {sleutel: string, onderdeel: string, pootje: string, knoop: string}[],
 *   apparaten: {id: string, naam: string, soort: string, spice: string}[],
 *   bedienbaar: Bedienbaar[],
 *   voedingen: {naam: string, knoop: string}[], knoopVan: Record<string, string>,
 *   grenzen: import("./grenswaarden.js").GrensInNetlijst[]}}
 *   `aangepast`: onderdelen die met een andere waarde rekenen dan op het schema (laadpuls.js).
 *   `grenzen`: wat elk onderdeel hooguit verdraagt (grenswaarden.js), met de knopen en de
 *   stroomvector van de netlijst; `meetGrenzen` rekent ze na op een uitkomst.
 *   `apparaten`: welk SPICE-element bij welk onderdeel hoort (nu diode en led; voor de
 *   simulatie, die de stroom erdoor opvraagt). `voedingen`: de voedingsnetten met hun knoop.
 *   `knoopVan`: de knoop van elk pootje, elk net en elke draad (op id), zodat je op een plek in
 *   het schema kunt meten.
 */
export function naarSpice(elements, { titel = "Schakeling", onderdelen, stuur = {}, stand = {} } = {}) {
  const knopen = knopenVan(elements);
  const alle = Object.values(elements || {});
  /** @type {Map<string, any[]>} onderdeel-id → pootjes */
  const pootjesVan = new Map();
  for (const p of alle) {
    if (p?.elementType !== "pootje" || !p.data?.randVan) continue;
    if (!pootjesVan.has(p.data.randVan)) pootjesVan.set(p.data.randVan, []);
    pootjesVan.get(p.data.randVan).push(p);
  }
  const gekozen = onderdelen ? new Set(onderdelen) : null;
  const regels = [];
  const modellen = new Map(); // naam/tekst → regel(s), één keer
  const kaart = [];
  /** @type {{naam: string, reden: string}[]} */
  const overgeslagen = [];
  /** @type {{sleutel: string, onderdeel: string, pootje: string, knoop: string}[]} */
  const stuurbaar = [];
  /** De chips met een laadingang (laadpuls.js). @type {{chip: string, pl: string, vdd: string, vss: string}[]} */
  const laders = [];
  /** @type {{id: string, naam: string, soort: string, spice: string}[]} */
  const apparaten = [];
  /** @type {Bedienbaar[]} */
  const bedienbaar = [];
  /** @type {import("./grenswaarden.js").GrensInNetlijst[]} */
  const grenzen = [];

  // Een meerdelig onderdeel (U21A…D) is één onderdeel: zijn behuizing.
  /** @type {Map<string, {id: string, naam: string, element: any, pootjes: any[], delen: any[]}>} */
  const eenheden = new Map();
  for (const [id, pootjes] of pootjesVan) {
    const e = elements[id];
    if (!e || e.elementType === "subschakeling" || e.elementType === "onderdeeldefinitie") continue;
    if (gekozen && !gekozen.has(id)) continue;
    const sleutel = e.data?.behuizing || id;
    const naam = e.data?.referentie || e.naam || id;
    if (!eenheden.has(sleutel)) eenheden.set(sleutel, { id: sleutel, naam, element: e, pootjes: [], delen: [] });
    const u = /** @type {any} */ (eenheden.get(sleutel));
    u.pootjes.push(...pootjes);
    u.delen.push({ element: e, pootjes });
  }

  for (const u of [...eenheden.values()].sort((a, b) => a.naam.localeCompare(b.naam, "nl", { numeric: true }))) {
    const { element: e, naam } = u;
    const soort = e.elementType;
    if (e.data?.nietSimuleren) continue;
    const { sim, model } = simVan(e, elements);
    if (sim.enable === "0" || /^(false|nee|no)$/i.test(sim.enable || "")) {
      overgeslagen.push({ naam, reden: "uitgezet voor simulatie (Sim.Enable)" });
      continue;
    }
    /** nummer → knoop */
    const opNummer = new Map(u.pootjes.map((p) => [String(p.data?.nummer ?? p.naam), knopen.get(p.id)]));
    const knoop = (nr) => opNummer.get(String(nr)) || null;
    /** De pootjesnummers op volgorde (een gedeeld pootje van een meerdelig onderdeel één keer). */
    const nummers = () => [...opNummer.keys()].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    const ref = knoopNaam(naam);
    const params = leesParams(sim.params);
    const pins = sim.pins ? leesPins(sim.pins) : null;
    /** De knopen in de volgorde van de modelpinnen `namen`; null als er een niet aangesloten is. */
    const opModelpin = (namen, standaard) => {
      // Zonder Sim.Pins eerst op de naam van het pootje (B, C, E; A, K): een symbool dat hier
      // getekend is nummert anders dan KiCad (transistor 1=B 2=C 3=E, led 1=A 2=K). Alleen als
      // élke modelpin zo een pootje heeft; anders de nummers van KiCad (`standaard`).
      if (!pins) {
        const opNaam = new Map(u.pootjes.map((p) => [kaleNaam(p.naam).replace("−", "-"), p]));
        const ps = namen.map((n) => opNaam.get(n.toUpperCase()));
        if (ps.every(Boolean) && new Set(ps).size === namen.length) {
          const k = ps.map((p) => knopen.get(p.id));
          return k.every(Boolean) ? k : null;
        }
      }
      const paren = pins || standaard;
      const vanPin = new Map(paren.map(([nr, mp]) => [String(mp).toUpperCase(), nr]));
      const k = namen.map((n) => knoop(vanPin.get(n.toUpperCase())));
      return k.every(Boolean) ? k : null;
    };
    const voegModel = (sleutel, tekst) => {
      if (tekst && !modellen.has(sleutel)) modellen.set(sleutel, tekst);
    };
    if (sim.library) voegModel(`lib:${sim.library}`, `.include "${sim.library}"`);
    if (model) voegModel(`def:${model}`, model.trim());
    // Een deel (U1A) zonder eigen waarde of bibliotheek heeft die van zijn behuizing (1.44.0).
    const typeBron = e.data?.waarde || e.data?.bibliotheek ? e : elements[e.data?.behuizing] || e;
    const waarde = typeBron.data?.waarde || "";
    const device = (sim.device || "").toUpperCase();
    const nietAan = () => overgeslagen.push({ naam, reden: "niet alle pootjes aangesloten" });

    // ── Twee-polen: R, C, L ──
    const tweePool = (letter, sleutel) => {
      const k = opModelpin(["+", "-"], [["1", "+"], ["2", "-"]]);
      const w = params[sleutel] || spiceWaarde(waarde);
      if (!k) return nietAan();
      if (!w) return overgeslagen.push({ naam, reden: "geen waarde" });
      regels.push(`${letter}${ref} ${k[0]} ${k[1]} ${w}`);
      kaart.push(`${naam}: ${letter} ${w}`);
    };
    // ── Potmeter: twee weerstanden, de loper op pos (0..1) ──
    const potmeter = () => {
      // Een hier getekende potmeter noemt zijn loper bij naam (1, 2, loper); KiCad nummert 1, 2 (loper), 3.
      const loper = !pins && u.pootjes.find((p) => /^(LOPER|WIPER|W)$/.test(kaleNaam(p.naam)));
      const einden = loper ? u.pootjes.filter((p) => p !== loper).sort((a, b) => String(a.data?.nummer ?? a.naam).localeCompare(String(b.data?.nummer ?? b.naam), "en", { numeric: true })) : [];
      const opNaam = loper && einden.length === 2 ? [einden[0], loper, einden[1]].map((p) => knopen.get(p.id)) : null;
      const k = opNaam ? (opNaam.every(Boolean) ? opNaam : null) : opModelpin(["r0", "wiper", "r1"], [["1", "r0"], ["2", "wiper"], ["3", "r1"]]);
      if (!k) return nietAan();
      const r = Number(spiceWaarde(params.r || waarde).replace(/Meg$/, "e6").replace(/k$/, "e3")) || 10e3;
      const ingesteld = stand[e.id]?.pos ?? params.pos ?? 0.5;
      const pos = Math.min(0.999, Math.max(0.001, Number(ingesteld)));
      regels.push(`R${ref}_a ${k[0]} ${k[1]} ${+(r * pos).toPrecision(4)}`, `R${ref}_b ${k[1]} ${k[2]} ${+(r * (1 - pos)).toPrecision(4)}`);
      kaart.push(`${naam}: potmeter ${waarde || r}, loper op ${pos}`);
      bedienbaar.push({ id: e.id, naam, soort: "potmeter", pos: Number(ingesteld) });
    };
    // ── Dubbele potmeter: twee potmeters op één as, beide helften op dezelfde stand ──
    // De pootjes op nummer, zoals R_Potentiometer_Dual van KiCad en ons eigen symbool: 1-2-3 helft
    // A (loper op 2), 4-5-6 helft B (loper op 5). Eén regel in `bedienbaar`, dus één knop.
    const dubbelePotmeter = () => {
      const opNummer = new Map(u.pootjes.map((p) => [String(p.data?.nummer ?? ""), p]));
      const k = ["1", "2", "3", "4", "5", "6"].map((nr) => knopen.get(opNummer.get(nr)?.id));
      if (!k.every(Boolean)) return nietAan();
      const r = Number(spiceWaarde(params.r || waarde).replace(/Meg$/, "e6").replace(/k$/, "e3")) || 10e3;
      const ingesteld = stand[e.id]?.pos ?? params.pos ?? 0.5;
      const pos = Math.min(0.999, Math.max(0.001, Number(ingesteld)));
      const [ra, rb] = [+(r * pos).toPrecision(4), +(r * (1 - pos)).toPrecision(4)];
      regels.push(`R${ref}A_a ${k[0]} ${k[1]} ${ra}`, `R${ref}A_b ${k[1]} ${k[2]} ${rb}`, `R${ref}B_a ${k[3]} ${k[4]} ${ra}`, `R${ref}B_b ${k[4]} ${k[5]} ${rb}`);
      kaart.push(`${naam}: dubbele potmeter ${waarde || r}, beide lopers op ${pos}`);
      bedienbaar.push({ id: e.id, naam, soort: "potmeter", pos: Number(ingesteld) });
    };
    // ── Schakelaar met twee pootjes: dicht een kleine weerstand, open een heel grote ──
    const schakelaar = () => {
      const ps = [...u.pootjes].sort((a, b) => String(a.data?.nummer ?? a.naam).localeCompare(String(b.data?.nummer ?? b.naam), "en", { numeric: true }));
      if (ps.length !== 2) return false;
      const k = ps.map((p) => knopen.get(p.id));
      const dicht = Boolean(stand[e.id]?.dicht ?? e.data?.dicht ?? false);
      bedienbaar.push({ id: e.id, naam, soort: "schakelaar", dicht });
      if (!k.every(Boolean)) return true; // een los einde: er loopt niets
      regels.push(`R${ref} ${k[0]} ${k[1]} ${dicht ? "0.01" : "1G"}`);
      kaart.push(`${naam}: schakelaar ${dicht ? "dicht" : "open"}`);
      return true;
    };
    // ── Jack met schakelcontact (1.63.0): zonder plug dicht, met plug open; een dubbele jack heeft twee plugs ──
    const jack = () => {
      const bussen = jackBussen(e, u.pootjes);
      for (const { bus, label, tip, paren } of bussen) {
        // Een contact dat nergens aan hangt doet niets; hangt er geen enkel aan, dan valt er niets te bedienen.
        const aan = paren.map((p) => ({ pen: p.pen, k: [knopen.get(p.contact.id), knopen.get(p.schakel.id)] })).filter(({ k }) => k[0] && k[1] && k[0] !== k[1]);
        if (!aan.length) continue;
        const dubbel = bussen.length > 1;
        const id = dubbel ? `${e.id}#${bus}` : e.id;
        const plug = Boolean(stand[id]?.plug);
        const eigenNaam = dubbel ? `${naam} ${label}` : naam;
        bedienbaar.push({ id, naam: eigenNaam, soort: "jack", plug, pen: tip.pen, knoop: knopen.get(tip.pootje.id) || null, ...(dubbel ? { element: e.id } : {}) });
        for (const { pen, k } of aan) regels.push(`R${ref}_${pen} ${k[0]} ${k[1]} ${plug ? "1G" : "0.01"}`);
        kaart.push(`${eigenNaam}: jack ${plug ? "met plug, schakelcontact open" : "zonder plug, schakelcontact dicht"}`);
      }
      return bussen.length > 0;
    };
    // ── Jumper (1.64.0): een schakelaar per brug; met drie pootjes zijn dat er twee, met het element in `element` ──
    const jumper = () => {
      const bruggen = jumperBruggen(e, u.pootjes, definitieVan(e, elements));
      for (const { brug, label, van, naar, dicht: vanFabriek } of bruggen) {
        const k = [knopen.get(van.id), knopen.get(naar.id)];
        if (!k[0] || !k[1] || k[0] === k[1]) continue; // een los einde, of al verbonden: niets te bedienen
        const id = brug ? `${e.id}#${brug}` : e.id;
        const eigenNaam = brug ? `${naam} ${label}` : naam;
        const dicht = Boolean(stand[id]?.dicht ?? (brug ? undefined : e.data?.dicht) ?? vanFabriek);
        bedienbaar.push({ id, naam: eigenNaam, soort: "schakelaar", dicht, ...(brug ? { element: e.id } : {}) });
        regels.push(`R${ref}${brug ? `_${brug}` : ""} ${k[0]} ${k[1]} ${dicht ? "0.01" : "1G"}`);
        kaart.push(`${eigenNaam}: jumper ${dicht ? "dicht" : "open"}`);
      }
      return bruggen.length > 0;
    };
    // ── Draaiknop (1.66.0): A en B naar C in kwartstappen, en de drukknop als eigen schakelaar ──
    const draaiknop = () => {
      const d = encoderPootjes(e, u.pootjes.map((p) => ({ naam: kaleNaam(p.naam || p.data?.nummer), pootje: p })), definitieVan(e, elements));
      if (!d) return false;
      const contact = (sleutel, van, naar, dicht) => {
        const k = [knopen.get(van.id), knopen.get(naar.id)];
        if (!k[0] || !k[1] || k[0] === k[1]) return false; // een los einde, of al verbonden
        regels.push(`R${ref}_${sleutel} ${k[0]} ${k[1]} ${dicht ? "0.01" : "1G"}`);
        return true;
      };
      const stap = Math.round(Number(stand[e.id]?.stap) || 0), aan = encoderContacten(stap);
      if ([contact("A", d.a, d.c, aan.a), contact("B", d.b, d.c, aan.b)].some(Boolean)) {
        const perKlik = Math.round(Number(params.perklik));
        bedienbaar.push({ id: e.id, naam, soort: "encoder", stap, perKlik: perKlik > 0 ? perKlik : 4 });
        kaart.push(`${naam}: draaiknop, A ${aan.a ? "dicht" : "open"} en B ${aan.b ? "dicht" : "open"}`);
      }
      const id = `${e.id}#SW`, dicht = Boolean(stand[id]?.dicht);
      if (d.druk && contact("SW", d.druk[0], d.druk[1], dicht)) {
        bedienbaar.push({ id, naam: `${naam} druk`, soort: "schakelaar", dicht, vasthouden: true, element: e.id });
        kaart.push(`${naam} druk: schakelaar ${dicht ? "dicht" : "open"}`);
      }
      return true;
    };
    // ── Poortuitbreider MCP23017 (1.66.0): per pootje een vaste instelling uit Sim.Params, geen I2C ──
    const poorten = () => {
      const bieb = String(typeBron.data?.bibliotheek || "");
      if (!isPoortuitbreider([waarde, bieb.slice(bieb.indexOf(":") + 1)])) return false;
      const aan = u.pootjes.map((p) => ({ naam: kaleNaam(p.naam), knoop: knopen.get(p.id) || "" })).filter((p) => p.knoop);
      const { regels: rs, telling, fout, mist } = poortRegels(aan, params);
      if (mist) overgeslagen.push({ naam, reden: `poortuitbreider: pootje ${mist} niet gevonden of niet aangesloten` });
      else {
        for (const r of rs) regels.push(`R${ref}_${r.naam} ${r.van} ${r.naar} ${r.ohm}`);
        if (fout) overgeslagen.push({ naam, reden: `${fout}; dat pootje rekent als ingang met pull-up` });
        kaart.push(`${naam}: poortuitbreider zonder firmware (${Object.entries(telling).map(([s, n]) => `${n}× ${s}`).join(", ") || "geen pootje aangesloten"}; te zetten in Sim.Params)`);
      }
      return true;
    };
    // ── Zekering met twee pootjes (1.50.0): 0,1 ohm. Hij smelt niet; zonder dit was de rail erachter onderbroken ──
    const zekering = () => {
      if (u.pootjes.length !== 2) return false;
      const k = u.pootjes.map((p) => knopen.get(p.id));
      if (!k.every(Boolean)) return true; // een los einde: er loopt niets
      regels.push(`R${ref} ${k[0]} ${k[1]} 0.1`);
      kaart.push(`${naam}: zekering (0,1 ohm; hij smelt niet)`);
      return true;
    };
    // ── Diode ──
    const diode = () => {
      // Een brug of dubbele diode is geen losse diode (1.43.0): liever overslaan dan stil iets anders
      // rekenen. Een extra pootje op hetzelfde net (een koelvlak) mag.
      if (!pins && new Set([...opNummer.values()].filter(Boolean)).size > 2) {
        return overgeslagen.push({ naam, reden: `geen simulatiemodel voor een diode met ${opNummer.size} pootjes (${waarde || soort}); vul Sim.* of een modeltekst in de definitie` });
      }
      const k = opModelpin(["A", "K"], [["1", "K"], ["2", "A"]]);
      if (!k) return nietAan();
      // Een led zonder eigen model krijgt het standaardmodel van zijn kleur: een gewone diode
      // (0,7 V) geeft te veel stroom en een te lage spanning over de led.
      const led = soort === "led" || /\bLED/i.test(`${e.data?.bibliotheek || ""}`);
      const kleur = led && !sim.name && !sim.library ? ledModel(`${waarde} ${e.data?.bibliotheek || ""}`) : null;
      // Een diode op haar typenaam (1.55.0): zener, Schottky, germanium, signaaldiode of gelijkrichter (diodes.js).
      const bieb = String(typeBron.data?.bibliotheek || "");
      const type = !kleur && !sim.name && !sim.library ? diodeModel([waarde, bieb.slice(bieb.indexOf(":") + 1)]) : null;
      const m = sim.name || (sim.library ? "" : kleur ? kleur.naam : type ? type.naam : "DSTANDAARD");
      if (!m) return overgeslagen.push({ naam, reden: "bibliotheek zonder modelnaam (Sim.Name)" });
      if (kleur) voegModel(kleur.naam, kleur.model);
      else if (type) voegModel(type.naam, type.model);
      else if (m === "DSTANDAARD") voegModel("DSTANDAARD", ".model DSTANDAARD D");
      regels.push(`D${ref} ${k[0]} ${k[1]} ${m}`);
      apparaten.push({ id: e.id, naam, soort, spice: `D${ref}` });
      kaart.push(`${naam}: ${kleur ? `led ${kleur.kleur}, ${kleur.vf} V bij 10 mA (standaardmodel)` : type ? `${type.uitleg} (model op typenaam)` : `diode ${m === "DSTANDAARD" ? "(standaardmodel)" : m}`}`);
    };
    // ── Transistor ──
    const transistor = (pnp) => {
      // Een FET of een reeks (ULN2803) heeft ook de soort transistor. Zonder model is dat geen NPN
      // op pootje 1, 2 en 3 (1.43.0): overslaan, met de reden.
      const isFet = u.pootjes.some((p) => /^(G|GATE)$/.test(kaleNaam(p.naam)));
      if (!pins && !device && (isFet || opNummer.size > 4)) {
        return overgeslagen.push({ naam, reden: `geen simulatiemodel voor ${isFet ? "deze FET" : `een transistor met ${opNummer.size} pootjes`} (${waarde || soort}); vul Sim.* of een modeltekst in de definitie` });
      }
      const k = opModelpin(["C", "B", "E"], [["1", "C"], ["2", "B"], ["3", "E"]]);
      if (!k) return nietAan();
      const std = pnp ? "QPNP" : "QNPN";
      const m = sim.name || std;
      if (m === std) voegModel(std, `.model ${std} ${pnp ? "PNP" : "NPN"}(bf=200)`);
      regels.push(`Q${ref} ${k[0]} ${k[1]} ${k[2]} ${m}`);
      if (m === std) {
        // Het transistormodel van SPICE kent geen doorslag van de basis-emitterovergang. Een
        // kleine transistor slaat rond 6 V sperspanning door (BC547: 6 V); zonder dat zakt de
        // basis in bv. een multivibrator verder dan een echte ooit doet. Een diode naast de
        // overgang, met een verwaarloosbare doorlaatstroom, geeft alleen die doorslag.
        voegModel("DEBDOORSLAG", `.model DEBDOORSLAG D(is=1e-18 bv=${EB_DOORSLAG} ibv=1e-6)`);
        regels.push(pnp ? `D${ref}_eb ${k[2]} ${k[1]} DEBDOORSLAG` : `D${ref}_eb ${k[1]} ${k[2]} DEBDOORSLAG`);
      }
      kaart.push(`${naam}: ${pnp ? "PNP" : "NPN"} ${m === std ? "(standaardmodel)" : m}`);
    };
    // ── FET ──
    const fet = (letter, vier) => {
      const k = opModelpin(vier ? ["D", "G", "S", "B"] : ["D", "G", "S"], [["1", "D"], ["2", "G"], ["3", "S"]]) || (vier ? opModelpin(["D", "G", "S", "S"], [["1", "D"], ["2", "G"], ["3", "S"]]) : null);
      if (!k) return nietAan();
      if (!sim.name) return overgeslagen.push({ naam, reden: "geen modelnaam (Sim.Name)" });
      regels.push(`${letter}${ref} ${k.join(" ")} ${sim.name}`);
      kaart.push(`${naam}: ${device} ${sim.name}`);
    };
    // ── Bron (V, I): DC, SIN, PULSE, PWL ──
    const bron = (letter) => {
      const k = opModelpin(["+", "-"], [["1", "+"], ["2", "-"]]);
      if (!k) return nietAan();
      const t = (sim.type || "DC").toUpperCase();
      const p = (n, s = "0") => params[n] ?? s;
      const vorm = t === "DC" ? `DC ${p("dc", spiceWaarde(waarde) || "0")}`
        : t === "SIN" ? `DC ${p("dc")} SIN(${p("dc")} ${p("ampl", "1")} ${p("f", "1k")})`
        : t === "PULSE" ? `PULSE(${p("y1")} ${p("y2", "1")} ${p("td")} ${p("tr", "1n")} ${p("tf", "1n")} ${p("tw", "1m")} ${p("per", "2m")})`
        : t === "PWL" ? `PWL(${String(params.pwl || "").replace(/[()]/g, "")})`
        : null;
      if (!vorm) return overgeslagen.push({ naam, reden: `brontype ${t} nog niet` });
      regels.push(`${letter}${ref} ${k[0]} ${k[1]} ${vorm}`);
      kaart.push(`${naam}: bron ${t}`);
    };
    // ── Subcircuit uit een bibliotheek of de eigen modeltekst ──
    const subckt = () => {
      const subNaam = sim.name || /\.subckt\s+(\S+)/i.exec(model || "")?.[1];
      if (!subNaam) return overgeslagen.push({ naam, reden: "subcircuit zonder naam (Sim.Name)" });
      const paren = pins || nummers().map((nr) => [nr, nr]);
      const k = paren.map(([nr]) => knoop(nr) || `NC_${ref}_${knoopNaam(nr)}`);
      regels.push(`X${ref} ${k.join(" ")} ${subNaam}`);
      kaart.push(`${naam}: subcircuit ${subNaam}${model ? " (model in de definitie)" : sim.library ? ` uit ${sim.library}` : ""}`);
      if (!model && !sim.library) overgeslagen.push({ naam, reden: `het subcircuit ${subNaam} staat nergens (geen Sim.Library of modeltekst)` });
    };
    // ── Letterlijk SPICE-element (Sim.Device = SPICE) ──
    const letterlijk = () => {
      const type = params.type || "X";
      const k = (pins || nummers().map((nr) => [nr, nr])).map(([nr]) => knoop(nr) || `NC_${ref}_${knoopNaam(nr)}`);
      regels.push(`${type}${ref} ${k.join(" ")} ${params.model || sim.name || ""}`.trim());
      kaart.push(`${naam}: SPICE ${type}`);
    };
    // ── Ideale opamp, per deel (geen model in definitie of schema) ──
    const opamp = () => {
      voegModel("OPAMP_IDEAAL", [".subckt OPAMP_IDEAAL inp inn out", "E1 int 0 inp inn 2e5", "R1 int out 50", ".ends OPAMP_IDEAAL"].join("\n"));
      let n = 0;
      const naamloos = (p) => p.data?.nummer != null && String(p.naam || "") === String(p.data.nummer);
      for (const d of u.delen) {
        // Eén symbool met meer opamps (IN1+ IN1- OUT1 … OUT4): per cijfer een opamp.
        const signaal = d.pootjes.filter((p) => !/^V[+-]|^V(CC|EE|DD|SS)/i.test(String(p.naam || "")));
        const groepen = new Map();
        for (const p of signaal) {
          // Een pootje zonder naam (de uitgang bij KiCad) heet naar zijn nummer: dat is geen opamp-cijfer.
          const g = naamloos(p) ? "" : /(\d+)/.exec(String(p.naam || ""))?.[1] ?? "";
          if (!groepen.has(g)) groepen.set(g, []);
          groepen.get(g).push(p);
        }
        for (const [g, ps] of groepen) {
          const vind = (re) => ps.find((p) => re.test(String(p.naam || "")));
          const plus = vind(/\+/), min = vind(/-|−/), uit = vind(/OUT|UIT|^~$/i) || ps.find((p) => p.data?.soort === "uitgang") || ps.find(naamloos);
          if (!plus || !min || !uit) continue;
          const k = [plus, min, uit].map((p) => knopen.get(p.id));
          if (!k.every(Boolean)) continue;
          regels.push(`X${knoopNaam(d.element.naam || naam)}${groepen.size > 1 && g ? `_${g}` : ""} ${k.join(" ")} OPAMP_IDEAAL`);
          n++;
        }
      }
      if (n) kaart.push(`${naam}: ${n}× ideale opamp`);
      else overgeslagen.push({ naam, reden: "opamp zonder herkenbare + − en uitgang" });
    };

    // ── Ingebouwd gedragsmodel voor een gangbare chip (chipmodellen.js) ──
    const chip = () => {
      let c = chipmodelVoor(typeBron);
      if (!c) return false;
      if (c.soort === "bronnen") {
        // Een DAC: elke uitgang een bron; de waarde komt van buiten (de grens met de software).
        const uit = u.pootjes.filter((p) => c.uitgang.test(kaleNaam(p.naam)) && knopen.get(p.id));
        if (!uit.length) {
          overgeslagen.push({ naam, reden: "geen aangesloten uitgang (VOUT…) gevonden" });
          return true;
        }
        for (const p of uit.sort((a, b) => kaleNaam(a.naam).localeCompare(kaleNaam(b.naam)))) {
          const pin = kaleNaam(p.naam);
          const sleutel = `${naam}.${pin}`;
          const w = stuur[sleutel] ?? params[pin.toLowerCase()] ?? 0;
          const k = /** @type {string} */ (knopen.get(p.id));
          regels.push(`V${ref}_${knoopNaam(pin)} ${k} 0 ${typeof w === "number" || /^[-+]?[\d.]/.test(String(w)) ? `DC ${w}` : w}`);
          stuurbaar.push({ sleutel, onderdeel: naam, pootje: pin, knoop: k });
        }
        kaart.push(`${naam}: ${c.uitleg} (${uit.length}×; waarde via stuur of Sim.Params)`);
        return true;
      }
      const bij = pootjesBijPinnen(c.pinnen, u.pootjes);
      const mist = c.pinnen.filter((x) => x.nodig && !knopen.get(bij.get(x.pin)?.id)).map((x) => x.pin);
      if (mist.length) {
        overgeslagen.push({ naam, reden: `ingebouwd model ${c.naam}: pootje ${mist.join(", ")} niet gevonden of niet aangesloten` });
        return true;
      }
      // Een lichter model als twee pinnen aan elkaar liggen (de 595 met OE aan VSS, 1.68.0); de pinnen zijn dezelfde.
      if (c.samen) {
        const [k1, k2] = c.samen.pinnen.map((x) => knopen.get(bij.get(x)?.id));
        if (k1 != null && k1 === k2) c = { ...c, ...c.samen.maak() };
      }
      voegModel(`chip:${c.naam}`, c.tekst);
      regels.push(`X${ref} ${c.pinnen.map((x) => knopen.get(bij.get(x.pin)?.id) || `NC_${ref}_${x.pin}`).join(" ")} ${c.naam}`);
      kaart.push(`${naam}: ${c.uitleg}`);
      if (c.laad) {
        const [pl, vdd, vss] = [c.laad, "vdd", "vss"].map((x) => knopen.get(bij.get(x)?.id));
        if (pl && vdd && vss) laders.push({ chip: naam, pl, vdd, vss });
      }
      return true;
    };

    // ── Softwareonderdeel (1.71.0): het gedrag is code; in de netlijst een subcircuit met plaatshouders ──
    const software = () => {
      const sw = softwareSubckt(definitieVan(e, elements), u.pootjes, ref);
      if (!sw) return false;
      if ("reden" in sw) { overgeslagen.push({ naam, reden: sw.reden }); return true; }
      voegModel(`software:${sw.naam}`, sw.tekst);
      const k = sw.signaal.map((p) => knopen.get(p.id) || `NC_${ref}_${knoopNaam(p.data?.nummer ?? p.naam)}`);
      regels.push(`X${ref} ${k.join(" ")} ${(sw.vdd && knopen.get(sw.vdd.id)) || `NC_${ref}_VDD`} ${(sw.vss && knopen.get(sw.vss.id)) || "0"} ${sw.naam}`);
      kaart.push(`${naam}: software ${sw.artefact.bron}${sw.artefact.versie ? ` @ ${sw.artefact.versie}` : ""} (rekent alleen live)`);
      return true;
    };

    const voorRegels = regels.length;
    if (device === "R" && (sim.type || "").toUpperCase() === "POT") potmeter();
    else if (device === "R") tweePool("R", "r");
    else if (device === "C") tweePool("C", "c");
    else if (device === "L") tweePool("L", "l");
    else if (device === "D") diode();
    else if (device === "NPN" || device === "PNP") transistor(device === "PNP");
    else if (/^[NP]MOS$/.test(device)) fet("M", true);
    else if (/^[NP]JFET$/.test(device)) fet("J", false);
    else if (device === "V" || device === "I") bron(device);
    else if (device === "SUBCKT") subckt();
    else if (device === "SPICE") letterlijk();
    else if (device) overgeslagen.push({ naam, reden: `Sim.Device ${device} nog niet` });
    else if (model) subckt();
    else if (software()) { /* code als gedrag: alleen live */ }
    else if (chip()) { /* ingebouwd gedragsmodel */ }
    else if (poorten()) { /* pull-ups en vaste uitgangen */ }
    else if (draaiknop()) { /* kwartstappen en de drukknop */ }
    else if (jack()) { /* schakelcontacten: dicht zonder plug */ }
    else if (jumper()) { /* open of dicht, per brug */ }
    else if (soort === "weerstand") tweePool("R", "r");
    else if (soort === "condensator") tweePool("C", "c");
    else if (soort === "spoel") tweePool("L", "l");
    else if (soort === "potmeter") potmeter();
    else if (soort === "dubbelepotmeter") dubbelePotmeter();
    else if (soort === "diode" || soort === "led") diode();
    else if (soort === "transistor") transistor(isPnp(e, waarde));
    else if (soort === "opamp") opamp();
    else if (soort === "schakelaar" && schakelaar()) { /* twee pootjes: open of dicht */ }
    else if (soort === "zekering" && zekering()) { /* twee pootjes: een doorverbinding */ }
    // Een schakelaar met meer dan twee pootjes viel tot 1.66.0 stil weg.
    else if (soort === "schakelaar") overgeslagen.push({ naam, reden: `geen simulatiemodel voor een schakelaar met ${opNummer.size} pootjes (${waarde || "zonder waarde"})` });
    else if (!STIL.has(soort)) overgeslagen.push({ naam, reden: `geen simulatiemodel (${waarde || soort}); vul Sim.* of een modeltekst in de definitie` });

    // ── Grenswaarden (1.33.0): wat dit onderdeel hooguit verdraagt, in knopen en vectoren ──
    const eigen = regels.slice(voorRegels).map((r) => r.split(/\s+/));
    const eerste = eigen[0] || [];
    const letter = (eerste[0] || "")[0] || "";
    for (const g of grenzenVan(e, elements)) {
      const [pv, pn] = [pootjeBij(u.pootjes, g.van), pootjeBij(u.pootjes, g.naar)];
      /** @type {import("./grenswaarden.js").GrensInNetlijst} */
      const grens = { id: u.id, onderdeel: naam, naam: g.naam, grootheid: g.grootheid, max: g.max, tekst: g.tekst, absoluut: g.absoluut, plus: null, min: null, vector: null, delen: [] };
      if (g.grootheid === "spanning") {
        if (pv) [grens.plus, grens.min] = [knopen.get(pv.id) || null, g.naar ? (pn && knopen.get(pn.id)) || null : "0"];
        else if (!g.van && "RCL".includes(letter) && eigen.length === 1) [grens.plus, grens.min] = [eerste[1], eerste[2]];
      } else if (g.grootheid === "stroom") {
        const apparaat = (eerste[0] || "").toLowerCase();
        if (eigen.length === 1 && "RD".includes(letter) && letter) grens.vector = `@${apparaat}[${letter === "D" ? "id" : "i"}]`;
        else if (eigen.length === 1 && letter === "L") grens.vector = `${apparaat}#branch`;
        else if (letter === "Q" && pv) {
          // Welke modelpin is dit pootje: op de knoop als die er maar één keer staat, anders op naam.
          const k = knopen.get(pv.id);
          const plekken = [1, 2, 3].filter((i) => eerste[i] === k);
          const pin = plekken.length === 1 ? "cbe"[plekken[0] - 1] : /^[CBE]$/.test(kaleNaam(pv.naam)) ? kaleNaam(pv.naam).toLowerCase() : null;
          if (pin) grens.vector = `@${apparaat}[i${pin}]`;
        }
      } else if (eigen.length && eigen.every((r) => r[0][0] === "R" && r.length === 4 && spiceGetal(r[3]))) {
        grens.delen = eigen.map((r) => ({ plus: r[1], min: r[2], ohm: /** @type {number} */ (spiceGetal(r[3])) }));
        // Een dubbele potmeter: het vermogen geldt per helft, dus één grens per helft (A en B).
        if (soort === "dubbelepotmeter" && grens.delen.length === 4) {
          grenzen.push({ ...grens, naam: `${g.naam} (A)`, delen: grens.delen.slice(0, 2) }, { ...grens, naam: `${g.naam} (B)`, delen: grens.delen.slice(2) });
          continue;
        }
      }
      grenzen.push(grens);
    }
  }

  // Een laadpuls die te kort is om te rekenen, maakt de simulatie langer; het schema blijft zoals het is.
  const aangepast = verlengLaadpulsen(regels, laders).map((x) => {
    const naam = x.regel.slice(1), i = kaart.findIndex((k) => knoopNaam(k.split(":")[0]) === naam);
    const uitleg = `rekent met ${x.wordt} in plaats van ${x.was}: de laadpuls van ${x.chip} (${(x.rc * 1e6).toPrecision(2)} us) is te kort voor de simulatie`;
    const echt = i < 0 ? naam : kaart[i].split(":")[0];
    if (i >= 0) kaart[i] = `${echt}: C ${x.wordt} (${uitleg})`;
    return { naam: echt, uitleg };
  });

  const tekst = [
    `* ${titel} — uit Omnium (profiel Schakeling)`,
    // Een open ingang (een net dat alleen aan een stekker hangt) zweeft, en dan vindt de simulator
    // geen werkpunt. Een lek van 1 TΩ op elke knoop lost dat op en verandert verder niets.
    ".options rshunt=1e12",
    ...[...modellen.values()],
    ...aangepast.map((x) => `* ${knoopNaam(x.naam)} ${x.uitleg.replace(/[^\x20-\x7e]/g, "_")}`),
    ...regels,
    ".end",
    "",
  ].join("\n");
  // De voedingsnetten (+9V, -12V) met hun knoop: de simulatie zet er een bron op.
  const netten = netVanPootje(elements);
  /** @type {Map<string, {naam: string, knoop: string}>} */
  const voedingen = new Map();
  for (const [pootje, net] of netten) {
    const n = elements[net];
    const k = knopen.get(pootje);
    if (n?.elementType === "voeding" && k && k !== "0" && !voedingen.has(k)) voedingen.set(k, { naam: n.naam || k, knoop: k });
  }
  /** @type {Record<string, string>} */
  const knoopVan = {};
  for (const [pootje, net] of netten) {
    const k = knopen.get(pootje);
    if (!k) continue;
    knoopVan[pootje] = k;
    knoopVan[net] = k;
  }
  for (const d of alle) {
    if (d?.elementType !== "draad") continue;
    const k = knoopVan[d.source] || knoopVan[d.target];
    if (k) knoopVan[d.id] = k;
  }
  return { tekst, kaart, overgeslagen, aangepast, stuurbaar, apparaten, bedienbaar, voedingen: [...voedingen.values()], knoopVan, grenzen };
}

/**
 * Wat er van het open diagram gesimuleerd wordt: alle bladen van zijn schema (als het bij een
 * schema hoort), anders het diagram met de binnenkant van zijn subschakelingen, diep.
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} staat
 * @param {string} diagramId
 * @returns {{titel: string, onderdelen: Set<string>}}
 */
export function spiceBereik({ elements, diagrams }, diagramId) {
  const schema = Object.values(elements || {}).find((e) => e?.elementType === "schema" && e.data?.gedragDiagramId === diagramId)
    || (() => {
      const blad = Object.values(elements || {}).find((e) => e?.elementType === "blad" && e.data?.gedragDiagramId === diagramId);
      const id = blad?.data?.schema?.elementId || blad?.data?.schema;
      return id ? elements[id] : null;
    })();
  /** @type {string[]} */
  const start = schema
    ? [schema.data?.gedragDiagramId, ...Object.values(elements).filter((e) => e?.elementType === "blad" && (e.data?.schema?.elementId || e.data?.schema) === schema.id).map((b) => b.data?.gedragDiagramId)].filter(Boolean)
    : [diagramId];
  const gezien = new Set();
  const onderdelen = new Set();
  const rij = [...start];
  while (rij.length) {
    const id = /** @type {string} */ (rij.shift());
    if (gezien.has(id) || !diagrams?.[id]) continue;
    gezien.add(id);
    for (const n of diagrams[id].nodes || []) {
      const e = elements[n.elementId];
      if (!e) continue;
      onderdelen.add(e.id);
      const binnen = e.data?.gedragDiagramId;
      if (e.elementType === "subschakeling" && typeof binnen === "string") rij.push(binnen);
    }
  }
  return { titel: schema?.naam || diagrams?.[diagramId]?.naam || "Schakeling", onderdelen };
}
