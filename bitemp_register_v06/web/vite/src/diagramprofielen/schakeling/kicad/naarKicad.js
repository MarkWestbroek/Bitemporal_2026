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
 *  - een onderdeel dat **verplaatst** is: het symbool en zijn tekstvelden schuiven mee;
 *  - een andere **waarde** of **naam** (referentie);
 *  - een onderdeel dat uit het model is **gehaald**: het symbool verdwijnt;
 *  - een aarde- of voedingssymbool dat verplaatst of weggehaald is;
 *  - **bedrading** die anders ligt of anders verbindt: alle draden en knooppunten van het blad
 *    worden opnieuw geschreven uit de draden van het model.
 *
 * Wat nog niet kan (gemeld in de diagnostiek): een onderdeel of symbool dat in Omnium is
 * toegevoegd, een gedraaid onderdeel, en een diagram dat niet uit KiCad komt.
 *
 * Na het schrijven leest de export zijn eigen uitkomst terug en vergelijkt de netlijst met die
 * van het model; een verschil staat in de diagnostiek.
 */
import { leesRuw, schrijfRuw, takRuw, takkenRuw, str, getalRuw, Tekst } from "./sexprRuw.js";
import { leesKicad } from "./leesKicad.js";
import { kicadNaarCoreModel, SCHAAL } from "./naarCoreModel.js";
import { netlijstVan } from "../controle.js";

const mm = (px) => px / SCHAAL;
const bij = (a, b) => Math.abs(a - b) < 0.05;
/** Precies gelijk (KiCad verbindt alleen punten die samenvallen). */
const gelijk = (a, b) => Math.abs(a - b) < 0.0005;
const idVan = (n) => n?.nodeId ?? n?.elementId;
const NETSOORTEN = new Set(["net", "aarde", "voeding"]);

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
  return { x: (node.position?.x || 0) + basis.x + (node.size?.width ?? 0) / 2, y: (node.position?.y || 0) + basis.y + (node.size?.height ?? 0) / 2 };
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
    const einden = samen.flat();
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
      const op = splitsingen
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

/**
 * Schrijf het blad van een diagram terug als KiCad-schema.
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} staat
 * @param {string} diagramId
 * @returns {{bestandsnaam: string, tekst: string, gewijzigd: boolean, diagnostiek: {niveau: string, tekst: string}[]}}
 */
export function exporteerKicad(staat, diagramId) {
  const { elements, diagrams } = staat;
  const d = diagrams?.[diagramId];
  if (!d) throw new Error("Geen diagram om te exporteren.");
  const bron = bronVanDiagram(elements, diagramId);
  if (!bron) throw new Error("Dit diagram komt niet uit een KiCad-schema. Exporteren kan nu alleen voor een geïmporteerd blad; een hier getekend schema volgt.");
  /** @type {{niveau: string, tekst: string}[]} */
  const diagnostiek = [];
  const { prefix: pre, bladNr, hoofdbestand, inhoud } = bron.data;

  // De stand van toen: de bronbestanden van dit schema opnieuw gelezen.
  const bronnen = Object.values(elements).filter((e) => e?.elementType === "bronbestand" && e.data?.prefix === pre);
  const perNaam = new Map(bronnen.map((b) => [b.naam, b.data.inhoud]));
  const schema = leesKicad(perNaam.get(hoofdbestand) ?? inhoud, { bestandsnaam: hoofdbestand, leesBlad: (n) => perNaam.get(n) ?? null });
  const toen = kicadNaarCoreModel(schema, { prefix: pre });
  const od = toen.diagrams[diagramId];
  const blad = schema.bladen[bladNr];
  if (!od || !blad) throw new Error("Het bronbestand past niet meer bij dit diagram.");

  const boom = leesRuw(inhoud);
  let gewijzigd = false;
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
  const eigenschap = (sym, naam) => takkenRuw(sym, "property").find((p) => str(p[1]) === naam) || null;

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
    const [a, b] = [plek(od, id), plek(d, id)];
    const [dx, dy] = [mm(b.x - a.x), mm(b.y - a.y)];
    if (!bij(dx, 0) || !bij(dy, 0)) {
      verschoven.set(uuid, schuif(sym, dx, dy));
      for (const p of takkenRuw(sym, "property")) schuif(p, dx, dy);
      gewijzigd = true;
    }
    if (nu.data?.stand?.rot || nu.data?.stand?.spiegel) diagnostiek.push({ niveau: "waarschuwing", tekst: `${nu.naam}: in Omnium gedraaid of gespiegeld; in de export staat het zoals het in KiCad stond.` });
    if ((nu.data?.waarde || "") !== (was.data?.waarde || "")) {
      const p = eigenschap(sym, "Value");
      if (p) (p[2] = new Tekst(nu.data?.waarde || "")), (gewijzigd = true);
    }
    if (nu.naam !== was.naam) {
      if (was.data?.referentie) diagnostiek.push({ niveau: "waarschuwing", tekst: `${nu.naam}: de naam van een onderdeel met meer delen (${was.data.referentie}) wijzig je in KiCad; de export houdt ${was.naam}.` });
      else {
        const p = eigenschap(sym, "Reference");
        if (p) p[2] = new Tekst(nu.naam);
        for (const pr of takkenRuw(takRuw(sym, "instances"), "project")) for (const pad of takkenRuw(pr, "path")) if (takRuw(pad, "reference")) /** @type {any[]} */ (takRuw(pad, "reference"))[1] = new Tekst(nu.naam);
        gewijzigd = true;
      }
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
    if (!bij(dx, 0) || !bij(dy, 0)) {
      verschoven.set(sym.uuid, schuif(ruw, dx, dy));
      for (const p of takkenRuw(ruw, "property")) schuif(p, dx, dy);
      gewijzigd = true;
    }
  }

  // ── Labels: het voorkomen van een net dat verplaatst is neemt zijn label mee ──
  const labels = ["label", "global_label", "hierarchical_label"].flatMap((soort) => takkenRuw(boom, soort));
  for (const node of od.nodes) {
    if (toen.elements[node.elementId]?.elementType !== "net") continue;
    const nu = d.nodes.find((n) => idVan(n) === idVan(node));
    if (!nu) continue;
    const [dx, dy] = [mm((nu.position?.x || 0) - (node.position?.x || 0)), mm((nu.position?.y || 0) - (node.position?.y || 0))];
    if (bij(dx, 0) && bij(dy, 0)) continue;
    const m = middenVan(od, toen.elements, node);
    for (const l of labels) {
      const at = takRuw(l, "at");
      if (at && Math.abs(Number(str(at[1])) - mm(m.x)) < 0.02 && Math.abs(Number(str(at[2])) - mm(m.y)) < 0.02) (schuif(l, dx, dy), (gewijzigd = true));
    }
  }

  // ── Wat hier is toegevoegd en nog niet naar KiCad kan ───────────────
  const nieuw = d.nodes.filter((n) => !od.nodes.some((o) => idVan(o) === idVan(n)));
  const nieuweOnderdelen = nieuw.filter((n) => Object.values(elements).some((e) => e?.data?.randVan === n.elementId));
  const nieuweSymbolen = nieuw.filter((n) => ["aarde", "voeding"].includes(elements[n.elementId]?.elementType));
  if (nieuweOnderdelen.length) diagnostiek.push({ niveau: "waarschuwing", tekst: `${nieuweOnderdelen.length} onderdeel/onderdelen zijn in Omnium toegevoegd en staan nog niet in de export: ${nieuweOnderdelen.map((n) => elements[n.elementId]?.naam || "?").join(", ")}.` });
  if (nieuweSymbolen.length) diagnostiek.push({ niveau: "waarschuwing", tekst: `${nieuweSymbolen.length} aarde- of voedingssymbool/-symbolen zijn in Omnium toegevoegd en staan nog niet in de export.` });

  // ── Bedrading: opnieuw als ze anders ligt of anders verbindt ────────
  const [dradenToen, dradenNu] = [dradenVan(od, toen.elements), dradenVan(d, elements)];
  if (handtekening(dradenToen) !== handtekening(dradenNu)) {
    const oud = [...takkenRuw(boom, "wire"), ...takkenRuw(boom, "junction")];
    let op = oud.length ? boom.indexOf(oud[0]) : boom.findIndex((k) => Array.isArray(k) && (k[0] === "symbol" || k[0] === "sheet" || k[0] === "sheet_instances"));
    for (const k of oud) boom.splice(boom.indexOf(k), 1);
    if (op < 0 || op > boom.length) op = boom.length;
    // KiCad verbindt alleen wat precies samenvalt. De plekken in het model zijn afgerond (0,1 px);
    // een draadeinde bij een pootje, een label of een bladpen krijgt daarom de plek uit het bestand.
    /** @type {number[][]} */
    const vast = [];
    for (const sym of blad.symbolen) {
      if (weg.has(sym.uuid)) continue;
      const [sx, sy] = verschoven.get(sym.uuid) || [0, 0];
      for (const p of sym.pennen) vast.push([p.x + sx, p.y + sy]);
    }
    for (const soort of ["label", "global_label", "hierarchical_label"]) for (const l of takkenRuw(boom, soort)) vast.push([Number(str(takRuw(l, "at")?.[1])), Number(str(takRuw(l, "at")?.[2]))]);
    for (const sh of takkenRuw(boom, "sheet")) for (const p of takkenRuw(sh, "pin")) vast.push([Number(str(takRuw(p, "at")?.[1])), Number(str(takRuw(p, "at")?.[2]))]);
    const precies = (q) => {
      const p = [mm(q.x), mm(q.y)];
      const v = vast.find((w) => Math.abs(w[0] - p[0]) < 0.02 && Math.abs(w[1] - p[1]) < 0.02);
      return v ? [Number(getalRuw(v[0])), Number(getalRuw(v[1]))] : [Number(getalRuw(p[0])), Number(getalRuw(p[1]))];
    };
    const { stukken, knooppunten } = stukkenEnKnooppunten(dradenNu.map((x) => ({ ...x, punten: x.punten.map(precies) })));
    const erbij = [
      ...knooppunten.map((p) => lijst("junction", paar("at", p), lijst("diameter", "0"), lijst("color", "0", "0", "0", "0"), lijst("uuid", new Tekst(vasteUuid(`${bron.naam}:j:${getalRuw(p[0])},${getalRuw(p[1])}`))))),
      ...stukken.map(([a, b]) => lijst("wire", lijst("pts", paar("xy", a), paar("xy", b)), lijst("stroke", lijst("width", "0"), lijst("type", "default")), lijst("uuid", new Tekst(vasteUuid(`${bron.naam}:w:${getalRuw(a[0])},${getalRuw(a[1])}:${getalRuw(b[0])},${getalRuw(b[1])}`))))),
    ];
    boom.splice(op, 0, ...erbij);
    gewijzigd = true;
  }

  const tekst = gewijzigd ? schrijfRuw(boom) : inhoud;

  // ── Controle: de eigen uitkomst teruglezen en de netlijst vergelijken ──
  if (gewijzigd && bronnen.length === 1) {
    try {
      const terug = kicadNaarCoreModel(leesKicad(tekst, { bestandsnaam: hoofdbestand }), { prefix: pre });
      const leden = (els) => netlijstVan(els).map((x) => [...x.leden].sort().join(" ")).filter((x) => x.includes(" ")).sort();
      const [a, b] = [leden(terug.elements), leden(Object.fromEntries(Object.entries(elements).filter(([id]) => id.startsWith(`${pre}:`))))];
      const weg = b.filter((x) => !a.includes(x));
      const extra = a.filter((x) => !b.includes(x));
      if (weg.length || extra.length) diagnostiek.push({ niveau: "fout", tekst: `De netlijst van de export wijkt af van het model. In het model maar niet in de export: ${weg.join(" | ") || "–"}. In de export maar niet in het model: ${extra.join(" | ") || "–"}.` });
    } catch (e) {
      diagnostiek.push({ niveau: "fout", tekst: `De export is niet terug te lezen: ${/** @type {any} */ (e)?.message || e}` });
    }
  }
  return { bestandsnaam: bron.naam, tekst, gewijzigd, diagnostiek };
}
