// @ts-check
/**
 * naarKicad — een geïmporteerd blad terugschrijven als KiCad-schema (`.kicad_sch`): de rondreis.
 *
 * De export begint bij het bestand zoals het binnenkwam (het `bronbestand` van het blad) en
 * schrijft daarin alleen wat in Omnium veranderd is. Alles wat wij niet lezen (bussen,
 * tekstvelden, het titelblok, de symbolen van de bibliotheek) blijft zo letterlijk staan. Wat er
 * veranderd is, blijkt uit een vergelijking: het bronbestand opnieuw gelezen (de stand van toen)
 * tegenover het model van nu.
 *
 * Wat de export bijwerkt:
 *  - een onderdeel dat **gedraaid of gespiegeld** is;
 *  - een onderdeel dat **verplaatst** is: het symbool en zijn tekstvelden schuiven mee;
 *  - een andere **waarde** of **naam** (referentie);
 *  - een onderdeel dat uit het model is **gehaald**: het symbool verdwijnt;
 *  - een aarde- of voedingssymbool dat verplaatst of weggehaald is;
 *  - **bedrading** die anders ligt of anders verbindt: alle draden en knooppunten van het blad
 *    worden opnieuw geschreven uit de draden van het model.
 *
 * Wat in Omnium is **toegevoegd** gaat mee als nieuw: een onderdeel (met ons eigen symbool in
 * `lib_symbols`, in de stand waarin het hier staat; kicadSymbolen.js), een aarde- of
 * voedingssymbool, en een label op elk voorkomen van een net met een naam. Een diagram dat niet
 * uit KiCad komt wordt zo een nieuw schema op een leeg blad. Een toegevoegd onderdeel krijgt het
 * verborgen veld `Omnium` met zijn id: bij opnieuw importeren is het dan hetzelfde element.
 *
 * Een geïmporteerd onderdeel dat hier gedraaid of gespiegeld is (`data.kicadStand`,
 * draaiKicad.js) krijgt zijn nieuwe stand, met de tekstvelden meegedraaid.
 *
 * Een hier getekend diagram met **blokken** (subschakelingen) gaat als meer bestanden
 * (`exporteerBlokkenKicad`, 1.34.0): het blok als bladsymbool, zijn binnenkant als eigen bestand,
 * de poort binnen als hiërarchisch label.
 *
 * Wat nog niet kan (gemeld in de diagnostiek): een onderdeel zonder standaardsymbool (een chip
 * met een eigen aantal pootjes), en een blok toevoegen aan een schema dat uit KiCad kwam.
 *
 * Na het schrijven leest de export zijn eigen uitkomst terug en vergelijkt de netlijst met die
 * van het model; een verschil staat in de diagnostiek.
 */
import { leesRuw, schrijfRuw, takRuw, takkenRuw, str, getalRuw, Tekst } from "./sexprRuw.js";
import { leesKicad } from "./leesKicad.js";
import { kicadNaarCoreModel, SCHAAL } from "./naarCoreModel.js";
import { netlijstVan } from "../controle.js";
import { standUitLijst, zetStand, plekInStand } from "./draaiKicad.js";
import { maakAfbeelding, leesBibliotheek } from "./leesKicad.js";
import { leesSexpr } from "./sexpr.js";
import { symboolVoor, variantSymbool, tekenOnderdeel } from "../plaats.js";
import { symboolVoorOnderdeel, symboolVanDefinitie, eenhedenVan, isMeerdelig } from "../bibliotheek/definitie.js";
import { AARDE_MAAT, VOEDING_MAAT, NET_MAAT } from "../vormen.js";
import { simVoorKicad } from "./simVelden.js";
import { SIM_VELDEN } from "../spice.js";
import { FUNCTIE_VELD, functieTekst } from "../functie.js";
import { bibliotheekId, bibliotheekIdVanDefinitie, bibliotheekIdVanVariant, bibliotheekSymbool, voedingSymbool, standInKicad, geplaatstSymbool, veldStand } from "./kicadSymbolen.js";

const mm = (px) => px / SCHAAL;
const bij = (a, b) => Math.abs(a - b) < 0.05;
/** Niet verplaatst: de plekken in het model zijn op 0,1 px afgerond, dus minder dan 0,05 px (0,006 mm) is stilstaan. Ook een verschuiving van een halve px (een pootje dat op het raster is gezet) telt. */
const stil = (dmm) => Math.abs(dmm) < 0.05 / SCHAAL;
/** Precies gelijk (KiCad verbindt alleen punten die samenvallen). */
const gelijk = (a, b) => Math.abs(a - b) < 0.00005;
const idVan = (n) => n?.nodeId ?? n?.elementId;
/** De uitlijning van een veld in KiCad bij het anker van onze tekst. */
const uitlijningVan = (anker) => (anker === "start" ? "left" : anker === "end" ? "right" : "");
const NETSOORTEN = new Set(["net", "aarde", "voeding"]);

/** De bestandsnaam van een hier getekend diagram in KiCad. */
const bestandsnaamVanDiagram = (d) => `${String(d?.naam || "schema").trim().replace(/[^\w.-]+/g, "_") || "schema"}.kicad_sch`;
/** De soort van een poort in KiCad (omgekeerd aan SOORT_NL in naarCoreModel.js). */
const SOORT_KICAD = { passief: "passive", ingang: "input", uitgang: "output", tweerichting: "bidirectional", driestanden: "tri_state" };
/** De naam van een poort: op het bladsymbool en op het hiërarchische label binnen dezelfde. */
const poortNaam = (pootje) => String(pootje?.naam || pootje?.data?.nummer || "");

/** Een vaste, uuid-vormige sleutel uit een tekst: dezelfde export geeft hetzelfde bestand. */
function vasteUuid(zaad) {
  let [a, b, c, d] = [0x811c9dc5, 0x01000193, 0xdeadbeef, 0x41c64e6d];
  for (let i = 0; i < zaad.length; i++) {
    const k = zaad.charCodeAt(i);
    a = Math.imul(a ^ k, 0x01000193);
    b = Math.imul(b + k, 0x85ebca6b) ^ (a >>> 13);
    c = Math.imul(c ^ b, 0xc2b2ae35) + k;
    d = Math.imul(d + c, 0x27d4eb2f) ^ (b >>> 7);
  }
  const h = [a, b, c, d].map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** De bronbestanden in een model, per diagram. */
export function bronVanDiagram(elements, diagramId) {
  return Object.values(elements || {}).find((e) => e?.elementType === "bronbestand" && e.data?.formaat === "kicad_sch" && e.data?.diagramId === diagramId) || null;
}

/** Het midden van een voorkomen in px; een pootje staat relatief aan zijn onderdeel. */
function middenVan(d, elements, node) {
  if (!node) return null;
  const gastheer = d.nodes.find((n) => n.elementId === elements[node.elementId]?.data?.randVan);
  const basis = gastheer?.position || { x: 0, y: 0 };
  // Een voorkomen zonder maat (een symbool dat het canvas neerzette) heeft de maat van zijn soort.
  const soort = elements[node.elementId]?.elementType;
  const m = soort === "aarde" ? AARDE_MAAT : soort === "voeding" ? VOEDING_MAAT : soort === "net" ? { w: NET_MAAT, h: NET_MAAT } : { w: 0, h: 0 };
  return { x: (node.position?.x || 0) + basis.x + (node.size?.width ?? m.w) / 2, y: (node.position?.y || 0) + basis.y + (node.size?.height ?? m.h) / 2 };
}

/** De draden van een diagram zoals ze liggen: per draad het net en de punten (px), van pootje tot het punt van het net. */
function dradenVan(d, elements) {
  const uit = [];
  for (const e of Object.values(elements)) {
    if (e?.elementType !== "draad" || !NETSOORTEN.has(elements[e.target]?.elementType)) continue;
    const bron = d.nodes.find((n) => n.elementId === e.source);
    if (!bron) continue;
    const voorkomens = d.nodes.filter((n) => n.elementId === e.target);
    const doel = voorkomens.find((n) => idVan(n) === d.connectorVoorkomens?.[e.id]?.doelNodeId) || voorkomens[0];
    if (!doel) continue;
    uit.push({ id: e.id, net: e.target, punten: [middenVan(d, elements, bron), ...(d.lijnen?.[e.id]?.knikken || []), middenVan(d, elements, doel)] });
  }
  return uit;
}

const afgerond = (p) => `${Math.round(p.x * 10)},${Math.round(p.y * 10)}`;
const handtekening = (draden) => JSON.stringify(draden.map((x) => `${x.net}|${x.punten.map(afgerond).join(" ")}`).sort());

/**
 * De draden als lijnstukken voor KiCad (de punten al in mm, precies): per net de langste rechte stukken (overlappende
 * stukken van draden die over elkaar liggen worden één), en de punten waar drie of meer takken
 * samenkomen (knooppunten).
 */
function stukkenEnKnooppunten(draden) {
  /** @type {Map<string, number[][][]>} */
  const perNet = new Map();
  for (const x of draden) {
    const p = x.punten;
    for (let i = 0; i + 1 < p.length; i++) {
      if (gelijk(p[i][0], p[i + 1][0]) && gelijk(p[i][1], p[i + 1][1])) continue;
      if (!perNet.has(x.net)) perNet.set(x.net, []);
      perNet.get(x.net)?.push([p[i], p[i + 1]]);
    }
  }
  const stukken = [];
  const knooppunten = [];
  for (const lijst of perNet.values()) {
    // Rechte stukken op dezelfde lijn samenvoegen waar ze elkaar raken of overlappen.
    const samen = [];
    const groepen = new Map();
    for (const [a, b] of lijst) {
      const staand = gelijk(a[0], b[0]);
      const liggend = gelijk(a[1], b[1]);
      if (!staand && !liggend) {
        // Een scheef stukje (van een pootje naast het raster naar zijn cel): één keer.
        const zelfde = (p, q) => gelijk(p[0], q[0]) && gelijk(p[1], q[1]);
        if (!samen.some(([p, q]) => (zelfde(p, a) && zelfde(q, b)) || (zelfde(p, b) && zelfde(q, a)))) samen.push([a, b]);
        continue;
      }
      const sleutel = staand ? `x${Math.round(a[0] * 10000)}` : `y${Math.round(a[1] * 10000)}`;
      if (!groepen.has(sleutel)) groepen.set(sleutel, { staand, vast: staand ? a[0] : a[1], delen: [] });
      const [u, v] = staand ? [a[1], b[1]] : [a[0], b[0]];
      groepen.get(sleutel).delen.push([Math.min(u, v), Math.max(u, v)]);
    }
    for (const g of groepen.values()) {
      g.delen.sort((p, q) => p[0] - q[0]);
      let [van, tot] = g.delen[0];
      const klaar = () => samen.push(g.staand ? [[g.vast, van], [g.vast, tot]] : [[van, g.vast], [tot, g.vast]]);
      for (const [u, v] of g.delen.slice(1)) {
        if (u <= tot + 0.0005) tot = Math.max(tot, v);
        else (klaar(), ([van, tot] = [u, v]));
      }
      klaar();
    }
    // Een knooppunt waar drie of meer takken samenkomen; KiCad wil daar ook een draadeinde, dus
    // een stuk dat door een knooppunt loopt wordt daar geknipt.
    // Ook de einden van vóór het samenvoegen: bij een kruising van vier takken in één punt zijn
    // beide doorgaande stukken samengevoegd en heeft geen van beide daar nog een eind (1.32.1).
    const einden = [...samen.flat(), ...lijst.flat()];
    const kanten = (p) => {
      const naar = new Set();
      for (const [a, b] of samen) {
        const op = gelijk(a[0], b[0]) ? gelijk(p[0], a[0]) && p[1] >= Math.min(a[1], b[1]) - 0.0005 && p[1] <= Math.max(a[1], b[1]) + 0.0005 : gelijk(a[1], b[1]) ? gelijk(p[1], a[1]) && p[0] >= Math.min(a[0], b[0]) - 0.0005 && p[0] <= Math.max(a[0], b[0]) + 0.0005 : (gelijk(p[0], a[0]) && gelijk(p[1], a[1])) || (gelijk(p[0], b[0]) && gelijk(p[1], b[1]));
        if (!op) continue;
        for (const e of [a, b]) if (!gelijk(e[0], p[0]) || !gelijk(e[1], p[1])) naar.add(`${Math.sign(Math.round((e[0] - p[0]) * 1000))},${Math.sign(Math.round((e[1] - p[1]) * 1000))}`);
      }
      return naar.size;
    };
    const splitsingen = [];
    for (const p of einden) if (!splitsingen.some((q) => gelijk(q[0], p[0]) && gelijk(q[1], p[1])) && kanten(p) >= 3) splitsingen.push(p);
    knooppunten.push(...splitsingen);
    for (const [a, b] of samen) {
      const staand = gelijk(a[0], b[0]);
      const liggend = gelijk(a[1], b[1]);
      // Ook waar een draad van het model midden op dit stuk eindigt (een aarde- of voedingssymbool,
      // een label of een pootje op een doorgaande draad): KiCad hangt een pen alleen aan een
      // draadeinde, niet aan het midden van een draad (1.34.0).
      const knippen = [...splitsingen];
      for (const e of lijst.flat()) if (!knippen.some((q) => gelijk(q[0], e[0]) && gelijk(q[1], e[1]))) knippen.push(e);
      const op = knippen
        .filter((p) => (staand ? gelijk(p[0], a[0]) && p[1] > Math.min(a[1], b[1]) + 0.0005 && p[1] < Math.max(a[1], b[1]) - 0.0005 : liggend ? gelijk(p[1], a[1]) && p[0] > Math.min(a[0], b[0]) + 0.0005 && p[0] < Math.max(a[0], b[0]) - 0.0005 : false))
        .sort((p, q) => (staand ? (p[1] - q[1]) * Math.sign(b[1] - a[1]) : (p[0] - q[0]) * Math.sign(b[0] - a[0])));
      const reeks = [a, ...op, b];
      for (let i = 0; i + 1 < reeks.length; i++) stukken.push([reeks[i], reeks[i + 1]]);
    }
  }
  return { stukken, knooppunten };
}

const lijst = (naam, ...rest) => [naam, ...rest];
const paar = (naam, p) => lijst(naam, getalRuw(p[0]), getalRuw(p[1]));

/**
 * Verschuif de `at` van een lijst (en niet zijn hoek).
 * @returns {number[]} de verschuiving zoals ze in het bestand staat (na afronden)
 */
function schuif(k, dx, dy) {
  const at = takRuw(k, "at");
  if (!at) return [0, 0];
  const [x, y] = [Number(str(at[1])), Number(str(at[2]))];
  at[1] = getalRuw(x + dx);
  at[2] = getalRuw(y + dy);
  return [Number(at[1]) - x, Number(at[2]) - y];
}

/** Het blad-element (titelblok, papier, pagina) van een diagram, of null. */
export function bladVanDiagram(elements, diagramId) {
  return Object.values(elements || {}).find((e) => e?.elementType === "blad" && e.data?.gedragDiagramId === diagramId) || null;
}

/** Het titelblok zoals het in een blad-element staat (de vorm van `leesKicad`). */
function titelblokVan(blad) {
  const d = blad?.data || {};
  const regels = String(d.opmerkingen || "").split("\n").map((r) => r.trimEnd());
  while (regels.length && !regels[regels.length - 1]) regels.pop();
  return { titel: d.titel || "", datum: d.datum || "", revisie: d.revisie || "", bedrijf: d.bedrijf || "", opmerkingen: regels };
}

const zelfdeTitelblok = (a, b) => JSON.stringify([a.titel, a.datum, a.revisie, a.bedrijf, a.opmerkingen.filter(Boolean)]) === JSON.stringify([b.titel || "", b.datum || "", b.revisie || "", b.bedrijf || "", (b.opmerkingen || []).filter(Boolean)]);

/** Zet een titelblok in de boom van een bestand (vervangt het bestaande, of komt na `paper`). */
function zetTitelblok(boom, tb) {
  const T = (v) => new Tekst(String(v ?? ""));
  const nieuw = ["title_block", ...(tb.titel ? [["title", T(tb.titel)]] : []), ...(tb.datum ? [["date", T(tb.datum)]] : []), ...(tb.revisie ? [["rev", T(tb.revisie)]] : []), ...(tb.bedrijf ? [["company", T(tb.bedrijf)]] : []), ...tb.opmerkingen.map((o, i) => (o ? ["comment", String(i + 1), T(o)] : null)).filter(Boolean)];
  const i = boom.findIndex((k) => Array.isArray(k) && k[0] === "title_block");
  if (i >= 0) boom.splice(i, 1, nieuw);
  else {
    const na = boom.findIndex((k) => Array.isArray(k) && k[0] === "paper");
    boom.splice(na >= 0 ? na + 1 : 3, 0, nieuw);
  }
}

/** Zet het paginanummer in de `instances` van een bladsymbool. Geeft false als die er niet zijn. */
function zetPagina(lijst, pagina) {
  let gezet = false;
  for (const pr of takkenRuw(takRuw(lijst, "instances"), "project")) {
    for (const pad of takkenRuw(pr, "path")) {
      const pg = takRuw(pad, "page");
      if (pg) pg[1] = new Tekst(pagina);
      else pad.push(["page", new Tekst(pagina)]);
      gezet = true;
    }
  }
  return gezet;
}

/**
 * Schrijf het blad van een diagram terug als KiCad-schema.
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} staat
 * @param {string} diagramId
 * @param {{bestandsnaam?: string, project?: string, pad?: string, paginaVanBlok?: (blokId: string) => string, voedingVanaf?: number, zonderControle?: boolean}} [opties]
 *   alleen voor een hier getekend schema met blokken (`exporteerBlokkenKicad`): de naam van dit
 *   bestand, het project en het pad van dit blad in de hiërarchie, en de pagina van elk blok.
 * @returns {{bestandsnaam: string, tekst: string, gewijzigd: boolean, diagnostiek: {niveau: string, tekst: string}[]}}
 */
export function exporteerKicad(staat, diagramId, opties = {}) {
  const { elements, diagrams } = staat;
  const d = diagrams?.[diagramId];
  if (!d) throw new Error("Geen diagram om te exporteren.");
  const bron = bronVanDiagram(elements, diagramId);
  /** @type {{niveau: string, tekst: string}[]} */
  const diagnostiek = [];
  const bestandsnaam = bron ? bron.naam : opties.bestandsnaam || bestandsnaamVanDiagram(d);
  const { bladNr = 0, hoofdbestand = bestandsnaam, inhoud = "" } = bron?.data || {};
  // Het voorvoegsel van de element-id's van dit schema. Uit het id van het bronbestand, niet uit
  // zijn gegevens: een schema dat als kopie naast zichzelf is geïmporteerd heeft hernoemde id's.
  const pre = bron ? String(bron.id).replace(/:bron:\d+$/, "") : null;
  /** @type {any} */ let toen = { elements: {}, diagrams: {} };
  /** @type {any} */ let od = { nodes: [] };
  /** @type {any} */ let blad = { symbolen: [] };
  /** @type {any[]} */ let bronnen = [];
  /** @type {any[]} */ let boom;
  // Verschuiving van het diagram naar het blad (px): alleen voor een hier getekend schema.
  let [ox, oy] = [0, 0];
  let gewijzigd = false;
  if (bron) {
    // De stand van toen: de bronbestanden van dit schema opnieuw gelezen.
    bronnen = Object.values(elements).filter((e) => e?.elementType === "bronbestand" && String(e.id).replace(/:bron:\d+$/, "") === pre);
    const perNaam = new Map(bronnen.map((b) => [b.naam, b.data.inhoud]));
    const schema = leesKicad(perNaam.get(hoofdbestand) ?? inhoud, { bestandsnaam: hoofdbestand, leesBlad: (n) => perNaam.get(n) ?? null });
    toen = kicadNaarCoreModel(schema, { prefix: pre });
    od = toen.diagrams[diagramId];
    blad = schema.bladen[bladNr];
    if (!od || !blad) throw new Error("Het bronbestand past niet meer bij dit diagram.");
    boom = leesRuw(inhoud);
  } else {
    // Een schema dat hier getekend is: een leeg blad, waar alles hieronder als nieuw op komt.
    const vlak = d.nodes.filter((n) => !elements[n.elementId]?.data?.randVan);
    const [x0, y0] = [Math.min(...vlak.map((n) => n.position?.x || 0), 0), Math.min(...vlak.map((n) => n.position?.y || 0), 0)];
    const [x1, y1] = [Math.max(...vlak.map((n) => (n.position?.x || 0) + (n.size?.width || 20)), 0), Math.max(...vlak.map((n) => (n.position?.y || 0) + (n.size?.height || 20)), 0)];
    const marge = 200; // 25,4 mm van de rand van het blad
    [ox, oy] = [Math.round((marge - x0) / 10) * 10, Math.round((marge - y0) / 10) * 10];
    const [breed, hoog] = [mm(x1 - x0 + 2 * marge), mm(y1 - y0 + 2 * marge)];
    const papier = [["A4", 297, 210], ["A3", 420, 297], ["A2", 594, 420], ["A1", 841, 594]].find(([, w, h]) => breed <= w && hoog <= h)?.[0] || "A0";
    const T = (v) => new Tekst(v);
    boom = ["kicad_sch", ["version", "20250114"], ["generator", T("omnium")], ["generator_version", T("9.0")], ["uuid", T(vasteUuid(`blad:${diagramId}`))], ["paper", T(papier)], ["title_block", ["title", T(d.naam || "")]], ["lib_symbols"], ["sheet_instances", ["path", T("/"), ["page", T("1")]]], ["embedded_fonts", "no"]];
    gewijzigd = true;
  }
  /** Een punt van het diagram (px) op het blad (mm). */
  const opBlad = (q) => [mm(q.x + ox), mm(q.y + oy)];
  const plek = (dg, id) => dg.nodes.find((n) => idVan(n) === id)?.position || null;
  const haalWeg = (k) => {
    const i = boom.indexOf(k);
    if (i >= 0) boom.splice(i, 1);
    gewijzigd = true;
  };
  /** Hoe ver elk symbool verschoven is (mm), per uuid. */
  /** @type {Map<string, number[]>} */
  const verschoven = new Map();
  const weg = new Set();
  /** Symbolen die hier gedraaid of gespiegeld zijn: de afbeelding van de oude naar de nieuwe stand, per uuid. */
  /** @type {Map<string, number[]>} */
  const gedraaid = new Map();
  const eigenschap = (sym, naam) => takkenRuw(sym, "property").find((p) => str(p[1]) === naam) || null;
  /** Modelbestanden die bij dit blad horen (kicad/simVelden.js): naam → tekst. */
  /** @type {Map<string, string>} */
  const bijlagen = new Map();
  /**
   * De Sim.*-velden van een bestaand symbool gelijk maken aan wat hier geldt: een veld erbij,
   * een andere tekst, of weg. Een leeg veld in het bestand blijft staan. Geeft terug of er iets
   * veranderde.
   */
  const zetSimVelden = (sym, velden) => {
    let anders = false;
    const wil = new Map(velden);
    for (const naam of Object.keys(SIM_VELDEN)) {
      const p = eigenschap(sym, naam);
      const heeft = p ? str(p[2]) : null;
      const moet = wil.get(naam) ?? null;
      if (moet == null) {
        if (p && heeft && heeft !== "~") (sym.splice(sym.indexOf(p), 1), (anders = true));
      } else if (p) {
        if (heeft !== moet) ((p[2] = new Tekst(moet)), (anders = true));
      } else {
        const at = takRuw(sym, "at");
        const nieuw = ["property", new Tekst(naam), new Tekst(moet), ["at", at?.[1] ?? "0", at?.[2] ?? "0", "0"], ["effects", ["font", ["size", "1.27", "1.27"]], ["hide", "yes"]]];
        voegVeldToe(sym, nieuw);
        anders = true;
      }
    }
    return anders;
  };

  /** Een veld op een bestaand symbool erbij zetten, bij de andere velden: vóór de pennen en de instanties. */
  const voegVeldToe = (sym, veld) => {
    const i = sym.findIndex((k) => Array.isArray(k) && (k[0] === "pin" || k[0] === "instances"));
    sym.splice(i < 0 ? sym.length : i, 0, veld);
  };
  /**
   * Het veld `Functie` van een bestaand symbool (functie.js): een andere tekst, erbij op de plek
   * waar het hier getekend staat, of weg. `op`: de plek van het onderdeel op het diagram.
   */
  const zetFunctie = (sym, nu, was, op) => {
    const moet = String(nu.data?.functie ?? "").trim();
    if (moet === String(was.data?.functie ?? "").trim()) return false;
    const p = eigenschap(sym, FUNCTIE_VELD);
    if (!moet) {
      if (p) sym.splice(sym.indexOf(p), 1);
      return !!p;
    }
    if (p) return (p[2] = new Tekst(moet)), true;
    const s = nu.data?.symbool;
    const f = functieTekst(nu, { w: s?.w || 60, h: s?.h || 30 }, s?.teksten || []);
    const [x, y] = opBlad({ x: op.x + (f?.x || 0), y: op.y + (f?.y || 0) });
    const { hoek, spiegel } = standUitLijst(sym);
    const st = veldStand(hoek, spiegel, f?.staand ? "v" : "h", uitlijningVan(f?.anker));
    voegVeldToe(sym, ["property", new Tekst(FUNCTIE_VELD), new Tekst(moet), ["at", getalRuw(x), getalRuw(y), st.veldHoek], ["effects", ["font", ["size", "1.27", "1.27"]], ...(st.uitlijning ? [["justify", st.uitlijning]] : [])]]);
    return true;
  };

  // ── Onderdelen ───────────────────────────────────────────────────────
  for (const sym of takkenRuw(boom, "symbol")) {
    const uuid = str(takRuw(sym, "uuid")?.[1]);
    const id = `${pre}:b${bladNr}:${uuid}`;
    const was = toen.elements[id];
    if (!was) continue; // een voedingssymbool of een vlag: hieronder
    const nu = elements[id];
    if (!nu || !plek(d, id)) {
      haalWeg(sym);
      weg.add(uuid);
      continue;
    }
    // Hier gedraaid of gespiegeld (draaiKicad.js): de stand en de tekstvelden om de oorsprong.
    const standNu = nu.data?.kicadStand;
    const standToen = standUitLijst(sym);
    const anders = !!standNu && (standNu.hoek !== standToen.hoek || (standNu.spiegel || null) !== standToen.spiegel);
    if (anders) {
      gedraaid.set(uuid, zetStand(sym, standNu));
      gewijzigd = true;
    }
    // Verplaatst: tegenover de plek waar het in deze stand zou staan als het niet verschoven was.
    const [a, b] = [(anders && plekInStand(nu, elements, standNu)) || plek(od, id), plek(d, id)];
    const [dx, dy] = [mm(b.x - a.x), mm(b.y - a.y)];
    if (!stil(dx) || !stil(dy)) {
      verschoven.set(uuid, schuif(sym, dx, dy));
      for (const p of takkenRuw(sym, "property")) schuif(p, dx, dy);
      gewijzigd = true;
    }
    if ((nu.data?.waarde || "") !== (was.data?.waarde || "")) {
      const p = eigenschap(sym, "Value");
      if (p) (p[2] = new Tekst(nu.data?.waarde || "")), (gewijzigd = true);
    }
    if (zetFunctie(sym, nu, was, b)) gewijzigd = true;
    // Het simulatiemodel: wat hier bij het onderdeel of zijn definitie gekozen is.
    const simNu = simVoorKicad(nu, elements);
    if (zetSimVelden(sym, simNu.velden)) gewijzigd = true;
    if (simNu.bijlage) bijlagen.set(simNu.bijlage.naam, simNu.bijlage.tekst);
    // De referentie: van de behuizing bij een deel (U1 voor U1A; hernoemen van de behuizing neemt
    // de delen mee), anders de naam van het onderdeel.
    const behuizingNu = nu.data?.behuizing ? elements[nu.data.behuizing] : null;
    const refNu = behuizingNu ? behuizingNu.naam : was.data?.referentie ? null : nu.naam;
    const refToen = was.data?.referentie || was.naam;
    if (refNu && refNu !== refToen) {
      const p = eigenschap(sym, "Reference");
      if (p) p[2] = new Tekst(refNu);
      for (const pr of takkenRuw(takRuw(sym, "instances"), "project")) for (const pad of takkenRuw(pr, "path")) if (takRuw(pad, "reference")) /** @type {any[]} */ (takRuw(pad, "reference"))[1] = new Tekst(refNu);
      gewijzigd = true;
    } else if (!refNu && nu.naam !== was.naam) {
      diagnostiek.push({ niveau: "waarschuwing", tekst: `${nu.naam}: dit deel hangt aan geen behuizing; hernoem de behuizing (${was.data?.referentie}) om de naam in KiCad te veranderen.` });
    }
  }

  // ── Aarde- en voedingssymbolen: een voorkomen van het net, met zijn midden op de pen ──
  const symbolenRuw = new Map(takkenRuw(boom, "symbol").map((s) => [str(takRuw(s, "uuid")?.[1]), s]));
  for (const node of od.nodes) {
    const soort = toen.elements[node.elementId]?.elementType;
    if (soort !== "aarde" && soort !== "voeding") continue;
    const m = middenVan(od, toen.elements, node);
    const sym = blad.symbolen.find((s) => s.voeding && !s.vlag && s.pennen.some((p) => bij(p.x, mm(m.x)) && bij(p.y, mm(m.y))));
    const ruw = sym && symbolenRuw.get(sym.uuid);
    if (!ruw) continue;
    const nu = d.nodes.find((n) => idVan(n) === idVan(node));
    if (!nu || !elements[node.elementId]) {
      haalWeg(ruw);
      weg.add(sym.uuid);
      continue;
    }
    const [dx, dy] = [mm((nu.position?.x || 0) - (node.position?.x || 0)), mm((nu.position?.y || 0) - (node.position?.y || 0))];
    if (!stil(dx) || !stil(dy)) {
      verschoven.set(sym.uuid, schuif(ruw, dx, dy));
      for (const p of takkenRuw(ruw, "property")) schuif(p, dx, dy);
      gewijzigd = true;
    }
  }

  // ── Labels: het voorkomen van een net dat verplaatst is neemt zijn label mee ──
  const labels = ["label", "global_label", "hierarchical_label"].flatMap((soort) => takkenRuw(boom, soort));
  /** @type {any[][]} */
  const teSchuiven = [];
  for (const node of od.nodes) {
    if (toen.elements[node.elementId]?.elementType !== "net") continue;
    const nu = d.nodes.find((n) => idVan(n) === idVan(node));
    if (!nu) continue;
    const [dx, dy] = [mm((nu.position?.x || 0) - (node.position?.x || 0)), mm((nu.position?.y || 0) - (node.position?.y || 0))];
    if (stil(dx) && stil(dy)) continue;
    const m = middenVan(od, toen.elements, node);
    for (const l of labels) {
      const at = takRuw(l, "at");
      if (at && Math.abs(Number(str(at[1])) - mm(m.x)) < 0.02 && Math.abs(Number(str(at[2])) - mm(m.y)) < 0.02) teSchuiven.push([l, dx, dy]);
    }
  }
  // Eerst zoeken, dan pas schuiven: twee labels kunnen van plek wisselen (een gespiegeld onderdeel).
  for (const [l, dx, dy] of teSchuiven) (schuif(l, dx, dy), (gewijzigd = true));

  // ── Wat hier is toegevoegd: onderdelen, aarde en voeding, labels ────
  const T = (v) => new Tekst(String(v ?? ""));
  const nieuw = d.nodes.filter((n) => !od.nodes.some((o) => idVan(o) === idVan(n)) && !elements[n.elementId]?.data?.randVan);
  /** De plekken (mm) waar een draad precies op moet uitkomen: de pootjes en punten van wat nieuw is. */
  /** @type {number[][]} */
  const nieuwVast = [];
  /** @type {any[]} */
  const erbijSymbolen = [];
  const eersteInstantie = takkenRuw(boom, "symbol").map((sy) => takkenRuw(takRuw(sy, "instances"), "project")[0]).find(Boolean);
  const project = eersteInstantie ? str(eersteInstantie[1]) : opties.project || hoofdbestand.replace(/\.kicad_sch$/i, "");
  const pad = eersteInstantie && takRuw(eersteInstantie, "path") ? str(/** @type {any[]} */ (takRuw(eersteInstantie, "path"))[1]) : opties.pad || `/${str(takRuw(boom, "uuid")?.[1])}`;
  const bibliotheek = () => {
    let lib = takRuw(boom, "lib_symbols");
    if (!lib) {
      lib = ["lib_symbols"];
      const na = boom.findIndex((k) => Array.isArray(k) && k[0] === "paper");
      boom.splice(na >= 0 ? na + 1 : boom.length, 0, lib);
    }
    return lib;
  };
  const zorgVoorSymbool = (id, maak) => {
    const lib = bibliotheek();
    if (!takkenRuw(lib, "symbol").some((sy) => str(sy[1]) === id)) lib.push(maak());
  };
  const rond = (v) => Number(getalRuw(v));
  // Een voorkomen van een net heeft een id per diagram; binnen een hiërarchie maakt het diagram het uniek over de bladen.
  const bladZaad = opties.pad ? `${diagramId}|` : "";
  const kanNiet = [];
  const blokkenNiet = [];
  const meerdelig = [];
  /** Delen zonder IEEE-vorm in een behuizing in IEEE-vorm, en het eerste geplaatste IEEE-deel per behuizing. */
  const zonderIeee = [];
  /** @type {Map<string, {x: number, y: number, hoek: number, spiegel: string|null, kicadSymbool: string}>} */
  const ieeeGeplaatst = new Map();
  // Binnen een hiërarchie telt elk blad vanaf een eigen getal: een referentie is in KiCad uniek over alle bladen.
  let voedingNr = opties.voedingVanaf || 900;
  for (const node of nieuw) {
    const el = elements[node.elementId];
    if (!el) continue;
    const pootjes = Object.values(elements).filter((e) => e?.elementType === "pootje" && e.data?.randVan === el.id);
    if (el.elementType === "subschakeling") {
      // Een blok: in KiCad een bladsymbool, met zijn poorten als pennen op de rand. De binnenkant
      // is een eigen bestand (`exporteerBlokkenKicad` schrijft dat erbij).
      const binnen = diagrams[el.data?.gedragDiagramId];
      if (bron || !binnen) {
        blokkenNiet.push(el.naam || "blok");
        continue;
      }
      const [x, y] = opBlad(node.position || { x: 0, y: 0 }).map(rond);
      const [w, h] = [rond(mm(node.size?.width || 80)), rond(mm(node.size?.height || 40))];
      const pennen = [];
      for (const pt of pootjes) {
        const plekPen = d.nodes.find((n) => n.elementId === pt.id);
        if (!plekPen) continue;
        const [px, py] = opBlad(/** @type {any} */ (middenVan(d, elements, plekPen))).map(rond);
        nieuwVast.push([px, py]);
        // De kant van het blok waar de pen het dichtst bij ligt: daar wijst hij naar buiten.
        const afstanden = [[180, Math.abs(px - x)], [0, Math.abs(px - (x + w))], [90, Math.abs(py - y)], [270, Math.abs(py - (y + h))]];
        const hoek = afstanden.sort((a, b) => a[1] - b[1])[0][0];
        pennen.push(["pin", T(poortNaam(pt)), SOORT_KICAD[pt.data?.soort] || "passive", ["at", getalRuw(px), getalRuw(py), String(hoek)], ["uuid", T(vasteUuid(`bladpen:${pt.id}`))], ["effects", ["font", ["size", "1.27", "1.27"]], ["justify", hoek === 0 ? "right" : "left"]]]);
      }
      const veld = (naam, tekst, vy, uitlijning) => ["property", T(naam), T(tekst), ["at", getalRuw(x), getalRuw(vy), "0"], ["effects", ["font", ["size", "1.27", "1.27"]], ["justify", "left", uitlijning]]];
      erbijSymbolen.push([
        "sheet",
        ["at", getalRuw(x), getalRuw(y)],
        ["size", getalRuw(w), getalRuw(h)],
        ["exclude_from_sim", "no"],
        ["in_bom", "yes"],
        ["on_board", "yes"],
        ["dnp", "no"],
        ["stroke", ["width", "0.1524"], ["type", "solid"]],
        ["fill", ["color", "0", "0", "0", "0.0000"]],
        ["uuid", T(vasteUuid(`blok:${el.id}`))],
        veld("Sheetname", el.naam || "blok", rond(y - 0.7), "bottom"),
        veld("Sheetfile", bestandsnaamVanDiagram(binnen), rond(y + h + 0.6), "top"),
        ...pennen,
        ["instances", ["project", T(project), ["path", T(pad), ["page", T(opties.paginaVanBlok?.(el.id) || "2")]]]],
      ]);
      continue;
    }
    if (pootjes.length) {
      // Het symbool: uit de onderdeeldefinitie als het onderdeel die heeft (bibliotheek/), anders
      // het standaardsymbool van zijn soort. Een definitie uit KiCad geeft het echte symbool mee.
      const symbool = symboolVoor(el, elements);
      const uitDefinitie = symboolVoorOnderdeel(el, elements);
      const definitie = uitDefinitie ? elements[uitDefinitie.definitieId] : null;
      const stand = el.data?.stand;
      const bekend = new Set((symbool?.pennen || []).map((p) => String(p[1])));
      const nummers = (lijstje) => lijstje.map(String).sort().join(",");
      // Zonder definitie horen de pootjes precies die van het standaardsymbool te zijn; met een
      // definitie mag het symbool er meer hebben (verborgen voedingspootjes).
      const past = uitDefinitie ? pootjes.every((p) => bekend.has(String(p.data?.nummer))) : nummers([...bekend]) === nummers(pootjes.map((p) => p.data?.nummer));
      if (!symbool || !stand || !past) {
        kanNiet.push(el.naam || el.elementType);
        continue;
      }
      // De tweede tekenstijl (De Morgan): alleen met het echte KiCad-symbool, dat haar meedraagt.
      // "demorgan" en 2 betekenen hetzelfde (afspraak ONDERDEELBIEB 11-12).
      const wilDeMorgan = uitDefinitie?.stijl === "demorgan" || (!uitDefinitie && (el.data?.stijl === "demorgan" || el.data?.stijl === 2 || el.data?.stijl === "2"));
      const deMorgan = wilDeMorgan && !!(uitDefinitie?.libId && uitDefinitie.kicadSymbool);
      if (wilDeMorgan && !deMorgan) diagnostiek.push({ niveau: "waarschuwing", tekst: `${el.naam}: de De Morgan-vorm gaat alleen mee met een symbool uit een KiCad-bibliotheek; in de export staat de gewone vorm.` });
      const versie = Number(str(takRuw(boom, "version")?.[1]) || 0);
      const oudFormaat = versie > 0 && versie < 20241200;
      // Een deel van een onderdeel uit meer delen (U1A): een KiCad-eenheid van de behuizing.
      const eenheid = uitDefinitie?.eenheid || null;
      const behuizing = el.data?.behuizing ? elements[el.data.behuizing] : null;
      if (definitie && isMeerdelig(definitie) && !behuizing) {
        meerdelig.push(el.naam || el.elementType);
        continue;
      }
      // De behuizing staat in IEEE-vorm, maar dit deel heeft die vorm niet (het voedingsdeel van een
      // 74LS00): in het IEEE-symbool zijn zijn pootjes gedeeld, op elke eenheid. Het model blijft
      // zoals het is (besluit Mark 11-12); hieronder komen zijn draden aan die gedeelde pootjes.
      if (behuizing?.data?.stijl === "ieee" && uitDefinitie && uitDefinitie.stijl !== "ieee") {
        zonderIeee.push({ el, pootjes, behuizing });
        continue;
      }
      // De oorsprong van het symbool (zijn midden) op het blad; de pootjes volgen uit de stand.
      const getekend = tekenOnderdeel(symbool, 0, 0, stand).t;
      const [x, y] = opBlad({ x: (node.position?.x || 0) - getekend.positie.x, y: (node.position?.y || 0) - getekend.positie.y }).map(rond);
      const { hoek, spiegel } = standInKicad(symbool, stand);
      const beeld = maakAfbeelding(hoek, spiegel);
      for (const p of symbool.pennen) {
        const [dx, dy] = beeld([p[2] * 1.27, -p[3] * 1.27]);
        nieuwVast.push([x + dx, y + dy]);
      }
      const functie = functieTekst(el, { w: getekend.w, h: getekend.h }, getekend.symbool.teksten);
      const velden = [...(getekend.symbool.teksten || []).filter((tk) => tk.rol === "naam" || tk.rol === "waarde"), ...(functie ? [functie] : [])].map((tk) => {
        const [vx, vy] = opBlad({ x: (node.position?.x || 0) + tk.x, y: (node.position?.y || 0) + tk.y });
        return { naam: tk.rol === "naam" ? "Reference" : tk.rol === "waarde" ? "Value" : FUNCTIE_VELD, x: vx, y: vy, uitlijning: uitlijningVan(tk.anker) };
      });
      const referentie = (behuizing ? behuizing.naam : el.naam) || "U?";
      const letters = /^[A-Za-z]+/.exec(referentie)?.[0] || "U";
      // Uit KiCad: het symbool zoals het in de bibliotheek stond. Een eigen definitie: getekend
      // zoals hier, onder zijn eigen naam. Anders het standaardsymbool van de soort.
      const echt = uitDefinitie?.libId && uitDefinitie.kicadSymbool ? uitDefinitie.libId : null;
      const variant = !definitie && variantSymbool(el) ? el.data.symboolVariant : null;
      const libId = echt || (definitie ? bibliotheekIdVanDefinitie(definitie.naam) : variant ? bibliotheekIdVanVariant(variant) : bibliotheekId(el.elementType));
      // Een eigen definitie uit meer delen: per eenheid haar eigen tekening.
      const eenheden = definitie && isMeerdelig(definitie) ? eenhedenVan(definitie).map((n) => ({ eenheid: n, symbool: symboolVanDefinitie(definitie, n) })).filter((x) => x.symbool) : null;
      zorgVoorSymbool(libId, () => (echt ? leesRuw(/** @type {string} */ (uitDefinitie?.kicadSymbool)) : bibliotheekSymbool(libId, symbool, letters, eenheden)));
      if (uitDefinitie?.stijl === "ieee" && behuizing && echt && !ieeeGeplaatst.has(behuizing.id)) ieeeGeplaatst.set(behuizing.id, { x, y, hoek, spiegel, kicadSymbool: uitDefinitie.kicadSymbool });
      const simNieuw = simVoorKicad(el, elements);
      if (simNieuw.bijlage) bijlagen.set(simNieuw.bijlage.naam, simNieuw.bijlage.tekst);
      erbijSymbolen.push(geplaatstSymbool({ libId, x, y, hoek, spiegel, uuid: vasteUuid(`sym:${el.id}`), referentie, waarde: el.data?.waarde || "", velden, ...(functie ? { functie: functie.tekst } : {}), sim: simNieuw.velden, pennen: pootjes.map((p) => String(p.data?.nummer)), omniumId: el.id, ...(eenheid ? { eenheid } : {}), ...(deMorgan ? { stijl: 2, oudFormaat } : {}), ...(behuizing ? { omniumBehuizing: behuizing.id } : {}), project, pad, pinUuid: (nr) => vasteUuid(`pin:${el.id}:${nr}`) }));
    } else if (el.elementType === "aarde" || el.elementType === "voeding") {
      const [x, y] = opBlad(middenVan(d, elements, node)).map(rond);
      nieuwVast.push([x, y]);
      zorgVoorSymbool(bibliotheekId(el.elementType), () => voedingSymbool(el.elementType));
      const referentie = `#PWR0${voedingNr++}`;
      const waarde = el.naam || (el.elementType === "aarde" ? "GND" : "VCC");
      erbijSymbolen.push(geplaatstSymbool({ libId: bibliotheekId(el.elementType), x, y, uuid: vasteUuid(`${bladZaad}sym:${idVan(node)}`), referentie, waarde, velden: [{ naam: "Value", x, y: y + (el.elementType === "aarde" ? 3.81 : -3.81) }], pennen: ["1"], project, pad, pinUuid: (nr) => vasteUuid(`${bladZaad}pin:${idVan(node)}:${nr}`), voeding: true }));
    } else if (el.elementType === "net" && el.naam) {
      // Een net met een naam: op elk voorkomen een label, zodat KiCad de naam en het verband kent.
      const [x, y] = opBlad(middenVan(d, elements, node)).map(rond);
      nieuwVast.push([x, y]);
      erbijSymbolen.push(["label", T(el.naam), ["at", getalRuw(x), getalRuw(y), "0"], ["effects", ["font", ["size", "1.27", "1.27"]], ["justify", "left", "bottom"]], ["uuid", T(vasteUuid(`${bladZaad}label:${idVan(node)}`))]]);
    }
  }
  // De draden van een deel zonder IEEE-vorm: een label op de plek van zijn pootje (waar de draad
  // eindigt) en hetzelfde label op het gedeelde pootje van het eerste IEEE-deel. Zo hangen ze in
  // KiCad aan hetzelfde net. Een naamloos net krijgt een naam naar behuizing en pootje (U1_VCC).
  for (const { el, pootjes, behuizing } of zonderIeee) {
    const a = ieeeGeplaatst.get(behuizing.id);
    if (!a) {
      diagnostiek.push({ niveau: "waarschuwing", tekst: `${el.naam}: in de IEEE-vorm heeft dit deel geen eigen symbool, en er staat geen ander deel van ${behuizing.naam} op het blad om zijn draden aan te hangen.` });
      continue;
    }
    const sym = [...leesBibliotheek(["wortel", ["lib_symbols", leesSexpr(a.kicadSymbool)]]).values()][0];
    const gedeeld = sym?.eenheden.get(0)?.pennen || [];
    const beeld = maakAfbeelding(a.hoek, a.spiegel);
    for (const p of pootjes) {
      const nummer = String(p.data?.nummer);
      const pen = gedeeld.find((q) => String(q.nummer) === nummer);
      const draad = Object.values(elements).find((e) => e?.elementType === "draad" && e.source === p.id);
      if (!pen || !draad) continue;
      const net = elements[draad.target];
      const naam = net?.naam || `${behuizing.naam}_${p.naam || nummer}`;
      const [dx, dy] = beeld([pen.x, pen.y]);
      const doel = [rond(a.x + dx), rond(a.y + dy)];
      const plek = d.nodes.find((n) => n.elementId === p.id);
      const bij = opBlad(/** @type {any} */ (middenVan(d, elements, plek))).map(rond);
      nieuwVast.push(doel, bij);
      for (const [x, y] of [doel, bij]) erbijSymbolen.push(["label", T(naam), ["at", getalRuw(x), getalRuw(y), "0"], ["effects", ["font", ["size", "1.27", "1.27"]], ["justify", "left", "bottom"]], ["uuid", T(vasteUuid(`label:${p.id}:${x},${y}`))]]);
    }
  }
  // De poorten van een blok, hier aan de binnenkant: in KiCad een hiërarchisch label met de naam
  // van de pen op het bladsymbool.
  for (const node of d.nodes) {
    const pt = elements[node.elementId];
    const blok = pt?.elementType === "pootje" ? elements[pt.data?.randVan] : null;
    if (bron || blok?.elementType !== "subschakeling" || d.nodes.some((n) => n.elementId === blok.id)) continue;
    const [x, y] = opBlad(/** @type {any} */ (middenVan(d, elements, node))).map(rond);
    nieuwVast.push([x, y]);
    // De tekst wijst van de draad af: staat de draad rechts, dan staat de naam links.
    const draad = dradenVan(d, elements).find((x) => elements[x.id]?.source === pt.id);
    const [m, q] = [middenVan(d, elements, node), draad?.punten[1]];
    const [dx, dy] = q && m ? [q.x - m.x, q.y - m.y] : [1, 0];
    const hoek = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 0 : 180) : dy < 0 ? 270 : 90;
    erbijSymbolen.push(["hierarchical_label", T(poortNaam(pt)), ["shape", SOORT_KICAD[pt.data?.soort] || "passive"], ["at", getalRuw(x), getalRuw(y), String(hoek)], ["effects", ["font", ["size", "1.27", "1.27"]], ["justify", hoek === 0 || hoek === 90 ? "left" : "right"]], ["uuid", T(vasteUuid(`poort:${diagramId}:${pt.id}`))]]);
  }
  if (blokkenNiet.length) diagnostiek.push({ niveau: "waarschuwing", tekst: `Niet in de export: ${blokkenNiet.join(", ")}. Een blok gaat alleen mee uit een hier getekend schema, en als het een binnenkant heeft.` });
  if (meerdelig.length) diagnostiek.push({ niveau: "waarschuwing", tekst: `Niet in de export: een deel van een onderdeel uit meer delen zonder behuizing: ${meerdelig.join(", ")}.` });
  if (kanNiet.length) diagnostiek.push({ niveau: "waarschuwing", tekst: `Niet in de export, omdat er geen standaardsymbool bij hoort: ${kanNiet.join(", ")}.` });
  if (erbijSymbolen.length) {
    const voor = boom.findIndex((k) => Array.isArray(k) && k[0] === "sheet_instances");
    boom.splice(voor >= 0 ? voor : boom.length, 0, ...erbijSymbolen);
    gewijzigd = true;
  }

  // ── Bedrading: opnieuw als ze anders ligt of anders verbindt ────────
  const [dradenToen, dradenNu] = [dradenVan(od, toen.elements), dradenVan(d, elements)];
  if (handtekening(dradenToen) !== handtekening(dradenNu)) {
    const oud = [...takkenRuw(boom, "wire"), ...takkenRuw(boom, "junction")];
    let op = oud.length ? boom.indexOf(oud[0]) : boom.findIndex((k) => Array.isArray(k) && (k[0] === "symbol" || k[0] === "label" || k[0] === "sheet" || k[0] === "sheet_instances"));
    for (const k of oud) boom.splice(boom.indexOf(k), 1);
    if (op < 0 || op > boom.length) op = boom.length;
    // KiCad verbindt alleen wat precies samenvalt. De plekken in het model zijn afgerond (0,1 px);
    // een draadeinde bij een pootje, een label of een bladpen krijgt daarom de plek uit het bestand.
    /** @type {number[][]} */
    const vast = [...nieuwVast];
    for (const sym of blad.symbolen) {
      if (weg.has(sym.uuid)) continue;
      const [sx, sy] = verschoven.get(sym.uuid) || [0, 0];
      const t = gedraaid.get(sym.uuid);
      for (const p of sym.pennen) {
        // Een gedraaid symbool: zijn pootjes draaien mee om de oorsprong.
        const [px, py] = t ? [sym.x + t[0] * (p.x - sym.x) + t[1] * (p.y - sym.y), sym.y + t[2] * (p.x - sym.x) + t[3] * (p.y - sym.y)] : [p.x, p.y];
        vast.push([px + sx, py + sy]);
      }
    }
    for (const soort of ["label", "global_label", "hierarchical_label"]) for (const l of takkenRuw(boom, soort)) vast.push([Number(str(takRuw(l, "at")?.[1])), Number(str(takRuw(l, "at")?.[2]))]);
    for (const sh of takkenRuw(boom, "sheet")) for (const p of takkenRuw(sh, "pin")) vast.push([Number(str(takRuw(p, "at")?.[1])), Number(str(takRuw(p, "at")?.[2]))]);
    const precies = (q) => {
      const p = opBlad(q);
      const v = vast.find((w) => Math.abs(w[0] - p[0]) < 0.02 && Math.abs(w[1] - p[1]) < 0.02);
      return v ? [Number(getalRuw(v[0])), Number(getalRuw(v[1]))] : [Number(getalRuw(p[0])), Number(getalRuw(p[1]))];
    };
    const { stukken, knooppunten } = stukkenEnKnooppunten(dradenNu.map((x) => ({ ...x, punten: x.punten.map(precies) })));
    const erbij = [
      ...knooppunten.map((p) => lijst("junction", paar("at", p), lijst("diameter", "0"), lijst("color", "0", "0", "0", "0"), lijst("uuid", new Tekst(vasteUuid(`${bestandsnaam}:j:${getalRuw(p[0])},${getalRuw(p[1])}`))))),
      ...stukken.map(([a, b]) => lijst("wire", lijst("pts", paar("xy", a), paar("xy", b)), lijst("stroke", lijst("width", "0"), lijst("type", "default")), lijst("uuid", new Tekst(vasteUuid(`${bestandsnaam}:w:${getalRuw(a[0])},${getalRuw(a[1])}:${getalRuw(b[0])},${getalRuw(b[1])}`))))),
    ];
    boom.splice(op, 0, ...erbij);
    gewijzigd = true;
  }

  // ── Het blad: titelblok, papierformaat en paginanummers (schema met bladen) ──
  const bladNu = bladVanDiagram(elements, diagramId);
  if (bladNu) {
    const tb = titelblokVan(bladNu);
    if (!bron || !zelfdeTitelblok(tb, blad.titelblok || {})) {
      zetTitelblok(boom, bron || tb.titel ? tb : { ...tb, titel: d.naam || "" });
      gewijzigd = true;
    }
    const papierNu = bladNu.data?.papier || "";
    const papierLijst = takRuw(boom, "paper");
    if (papierNu && papierLijst && str(papierLijst[1]) !== papierNu) {
      papierLijst.splice(1, papierLijst.length - 1, new Tekst(papierNu));
      gewijzigd = true;
    }
    // Het paginanummer van het hoofdblad staat in zijn eigen bestand.
    const paginaNu = bladNu.data?.pagina || "";
    if (bron && bladNr === 0 && paginaNu && paginaNu !== (blad.pagina || "1")) {
      const wortelPad = takkenRuw(takRuw(boom, "sheet_instances"), "path").find((pa) => str(pa[1]) === "/");
      const pg = wortelPad && takRuw(wortelPad, "page");
      if (pg) (pg[1] = new Tekst(paginaNu)), (gewijzigd = true);
    }
  }
  // Het paginanummer van een onderliggend blad staat bij zijn bladsymbool, in dit bestand.
  for (const sh of blad.bladsymbolen || []) {
    if (sh.kindNr === null || sh.kindNr === undefined) continue;
    const kind = bladVanDiagram(elements, `${pre}:blad:${sh.kindNr}`);
    const paginaNu = kind?.data?.pagina || "";
    if (!paginaNu || paginaNu === (sh.pagina || "")) continue;
    const ruw = takkenRuw(boom, "sheet").find((k) => str(takRuw(k, "uuid")?.[1]) === sh.uuid);
    if (ruw && zetPagina(ruw, paginaNu)) gewijzigd = true;
    else {
      // KiCad 6: in de sheet_instances van het hoofdbestand, op het pad naar het blad.
      const pad = takkenRuw(takRuw(boom, "sheet_instances"), "path").find((pa) => str(pa[1]).endsWith(`/${sh.uuid}`));
      const pg = pad && takRuw(pad, "page");
      if (pg) (pg[1] = new Tekst(paginaNu)), (gewijzigd = true);
      else diagnostiek.push({ niveau: "waarschuwing", tekst: `Het paginanummer van blad "${kind?.naam || sh.naam}" kon niet in het bestand worden gezet.` });
    }
  }

  const tekst = gewijzigd ? schrijfRuw(boom) : inhoud;

  // ── Controle: de eigen uitkomst teruglezen en de netlijst vergelijken ──
  if (gewijzigd && bronnen.length <= 1 && !opties.zonderControle) {
    try {
      const terug = kicadNaarCoreModel(leesKicad(tekst, { bestandsnaam: hoofdbestand }), pre ? { prefix: pre } : {});
      const leden = (els) => netlijstVan(els).map((x) => [...x.leden].sort().join(" ")).filter((x) => x.includes(" ")).sort();
      // Van het model telt wat op dit blad staat: de onderdelen, hun pootjes, de draden daaraan en hun netten.
      const opBladIds = new Set(d.nodes.map((n) => n.elementId));
      const hier = Object.fromEntries(
        Object.entries(elements).filter(([id, e]) => (e?.elementType === "draad" ? opBladIds.has(e.source) : e?.elementType === "pootje" ? opBladIds.has(id) || opBladIds.has(e.data?.randVan) : opBladIds.has(id) || NETSOORTEN.has(e?.elementType)))
      );
      const [a, b] = [leden(terug.elements), leden(hier)];
      const weg = b.filter((x) => !a.includes(x));
      const extra = a.filter((x) => !b.includes(x));
      if (weg.length || extra.length) diagnostiek.push({ niveau: "fout", tekst: `De netlijst van de export wijkt af van het model. In het model maar niet in de export: ${weg.join(" | ") || "–"}. In de export maar niet in het model: ${extra.join(" | ") || "–"}.` });
    } catch (e) {
      diagnostiek.push({ niveau: "fout", tekst: `De export is niet terug te lezen: ${/** @type {any} */ (e)?.message || e}` });
    }
  }
  return { bestandsnaam, tekst, gewijzigd, diagnostiek, bijlagen: [...bijlagen].map(([naam, tekst]) => ({ naam, tekst })) };
}

/**
 * Het schema waar een diagram bij hoort: via zijn blad-element, of als het het hoofdblad is.
 * @returns {any|null} het schema-element
 */
export function schemaVanDiagram(elements, diagramId) {
  const blad = bladVanDiagram(elements, diagramId);
  const id = blad?.data?.schema?.elementId || blad?.data?.schema;
  if (id && elements[id]?.elementType === "schema") return elements[id];
  return Object.values(elements || {}).find((e) => e?.elementType === "schema" && e.data?.gedragDiagramId === diagramId) || null;
}

/**
 * Een heel schema naar KiCad: elk blad als eigen bestand (zie `exporteerKicad`), in de volgorde
 * van de paginanummers. Een bestand dat twee bladen delen komt één keer mee.
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} staat
 * @param {string} schemaId
 * @returns {{naam: string, bestanden: {naam: string, tekst: string}[], gewijzigd: string[], diagnostiek: {niveau: string, tekst: string}[]}}
 */
export function exporteerSchemaKicad(staat, schemaId) {
  const schema = staat.elements?.[schemaId];
  if (schema?.elementType !== "schema") throw new Error("Geen schema om te exporteren.");
  const nummer = (b) => {
    const n = Number(b.data?.pagina);
    return Number.isFinite(n) ? n : Infinity;
  };
  const bladen = Object.values(staat.elements)
    .filter((e) => e?.elementType === "blad" && (e.data?.schema?.elementId || e.data?.schema) === schemaId && staat.diagrams[e.data?.gedragDiagramId])
    .sort((a, b) => nummer(a) - nummer(b) || String(a.data?.pagina || "").localeCompare(String(b.data?.pagina || "")));
  // Zonder blad-elementen: alleen het hoofdblad.
  const diagramIds = bladen.length ? bladen.map((b) => b.data.gedragDiagramId) : [schema.data?.gedragDiagramId].filter((id) => staat.diagrams[id]);
  if (!diagramIds.length) throw new Error(`Het schema "${schema.naam}" heeft geen bladen.`);
  /** @type {{naam: string, tekst: string}[]} */
  const bestanden = [];
  const gewijzigd = [];
  /** @type {{niveau: string, tekst: string}[]} */
  const diagnostiek = [];
  for (const id of diagramIds) {
    const uit = exporteerKicad(staat, id);
    const blad = staat.diagrams[id]?.naam || id;
    for (const x of uit.diagnostiek) diagnostiek.push({ niveau: x.niveau, tekst: `${blad}: ${x.tekst}` });
    const al = bestanden.find((b) => b.naam === uit.bestandsnaam);
    if (al) {
      if (al.tekst !== uit.tekst) diagnostiek.push({ niveau: "waarschuwing", tekst: `${blad}: ${uit.bestandsnaam} wordt door meer bladen gebruikt; alleen het eerste is meegenomen.` });
      continue;
    }
    bestanden.push({ naam: uit.bestandsnaam, tekst: uit.tekst });
    if (uit.gewijzigd) gewijzigd.push(uit.bestandsnaam);
    // Modelbestanden (Sim.Library) die bij de symbolen van dit blad horen, één keer per naam.
    for (const b of uit.bijlagen || []) if (!bestanden.some((x) => x.naam === b.naam)) bestanden.push(b);
  }
  const naam = String(schema.data?.hoofdbestand || schema.naam || "schema").replace(/\.kicad_sch$/i, "").replace(/[^\w.-]+/g, "_");
  return { naam, bestanden, gewijzigd, diagnostiek };
}

/** De blokken met een binnenkant op een diagram: `[blok, diagram van de binnenkant]`. */
function blokkenOp(staat, diagramId) {
  const d = staat.diagrams?.[diagramId];
  return (d?.nodes || [])
    .map((n) => staat.elements[n.elementId])
    .filter((e) => e?.elementType === "subschakeling" && staat.diagrams[e.data?.gedragDiagramId])
    .map((e) => /** @type {[any, any]} */ ([e, staat.diagrams[e.data.gedragDiagramId]]));
}

/** Heeft dit hier getekende diagram blokken met een binnenkant? Dan gaat het als meer bestanden naar KiCad. */
export function heeftBlokken(staat, diagramId) {
  return !bronVanDiagram(staat.elements, diagramId) && blokkenOp(staat, diagramId).length > 0;
}

/**
 * Een hier getekend schema met blokken naar KiCad: het diagram als hoofdblad en de binnenkant van
 * elk blok als eigen bestand, ook de blokken daarbinnen. Een blok wordt een bladsymbool, zijn
 * poort binnen een hiërarchisch label. Aan het eind leest de export het geheel terug en
 * vergelijkt de netlijst met die van het model, over alle bladen heen.
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} staat
 * @param {string} diagramId
 * @returns {{naam: string, bestanden: {naam: string, tekst: string}[], gewijzigd: string[], diagnostiek: {niveau: string, tekst: string}[]}}
 */
export function exporteerBlokkenKicad(staat, diagramId) {
  const wortel = staat.diagrams?.[diagramId];
  if (!wortel) throw new Error("Geen diagram om te exporteren.");
  const hoofdnaam = bestandsnaamVanDiagram(wortel);
  const project = hoofdnaam.replace(/\.kicad_sch$/i, "");
  /** @type {{niveau: string, tekst: string}[]} */
  const diagnostiek = [];
  // Eerst de boom: elk blad één keer, met zijn pad en zijn pagina.
  /** @type {{id: string, pad: string}[]} */
  const bladen = [{ id: diagramId, pad: `/${vasteUuid(`blad:${diagramId}`)}` }];
  const pagina = new Map();
  for (let i = 0; i < bladen.length; i++) {
    for (const [blok, binnen] of blokkenOp(staat, bladen[i].id)) {
      if (bladen.some((b) => b.id === binnen.id)) {
        diagnostiek.push({ niveau: "waarschuwing", tekst: `${blok.naam}: de binnenkant "${binnen.naam}" hangt al onder een ander blok; in KiCad staat ze één keer, de onderdelen krijgen daar geen eigen namen per blok.` });
        continue;
      }
      bladen.push({ id: binnen.id, pad: `${bladen[i].pad}/${vasteUuid(`blok:${blok.id}`)}` });
      pagina.set(blok.id, String(bladen.length));
    }
  }
  /** @type {{naam: string, tekst: string}[]} */
  const bestanden = [];
  bladen.forEach((b, i) => {
    const d = staat.diagrams[b.id];
    let naam = i === 0 ? hoofdnaam : bestandsnaamVanDiagram(d);
    if (bestanden.some((x) => x.naam === naam)) diagnostiek.push({ niveau: "fout", tekst: `Twee bladen heten in KiCad "${naam}": geef de diagrammen een eigen naam.` });
    const uit = exporteerKicad(staat, b.id, { bestandsnaam: naam, project, pad: b.pad, paginaVanBlok: (id) => pagina.get(id) || "", voedingVanaf: 900 + 1000 * i, zonderControle: true });
    for (const x of uit.diagnostiek) diagnostiek.push({ niveau: x.niveau, tekst: `${d.naam || naam}: ${x.tekst}` });
    bestanden.push({ naam, tekst: uit.tekst });
    for (const bij of /** @type {any} */ (uit).bijlagen || []) if (!bestanden.some((x) => x.naam === bij.naam)) bestanden.push(bij);
  });
  // ── Controle over alle bladen: teruglezen en de netlijst vergelijken ──
  try {
    const perNaam = new Map(bestanden.map((b) => [b.naam, b.tekst]));
    const terug = kicadNaarCoreModel(leesKicad(bestanden[0].tekst, { bestandsnaam: hoofdnaam, leesBlad: (n) => perNaam.get(n) ?? null }));
    const leden = (els) => netlijstVan(els).map((x) => [...x.leden].sort().join(" ")).filter((x) => x.includes(" ")).sort();
    const opBladIds = new Set(bladen.flatMap((b) => staat.diagrams[b.id].nodes.map((n) => n.elementId)));
    const els = staat.elements;
    const hier = Object.fromEntries(
      Object.entries(els).filter(([id, e]) => (e?.elementType === "draad" ? opBladIds.has(e.source) : e?.elementType === "pootje" ? opBladIds.has(id) || opBladIds.has(e.data?.randVan) : opBladIds.has(id) || NETSOORTEN.has(e?.elementType))),
    );
    const [a, b] = [leden(terug.elements), leden(hier)];
    const weg = b.filter((x) => !a.includes(x));
    const extra = a.filter((x) => !b.includes(x));
    if (weg.length || extra.length) diagnostiek.push({ niveau: "fout", tekst: `De netlijst van de export wijkt af van het model. In het model maar niet in de export: ${weg.join(" | ") || "–"}. In de export maar niet in het model: ${extra.join(" | ") || "–"}.` });
  } catch (e) {
    diagnostiek.push({ niveau: "fout", tekst: `De export is niet terug te lezen: ${/** @type {any} */ (e)?.message || e}` });
  }
  return { naam: project, bestanden, gewijzigd: bestanden.map((b) => b.naam), diagnostiek };
}
