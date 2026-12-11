// @ts-check
/**
 * leesKicad — een KiCad-schema (`.kicad_sch`, formaat van KiCad 6 en later) lezen tot een
 * netlijst met tekening: per blad de geplaatste symbolen (al gedraaid en gespiegeld, in mm op
 * het blad), de bedrading in groepen, en over alle bladen heen de netten.
 *
 * Zonder Omnium-kennis: `naarCoreModel.js` maakt er elementen en diagrammen van. De uitkomst is
 * te toetsen aan de netlijst die KiCad zelf schrijft (`netlijst.js`).
 *
 * Verbindingsregels (zoals KiCad):
 *  - draden verbinden op hun eindpunten; een pootje, label, knooppunt of draadeinde dat óp een
 *    draad ligt, verbindt ook. Twee draden die elkaar alleen kruisen, verbinden niet;
 *  - een lokaal label verbindt binnen het blad, een globaal label en een voedingssymbool over
 *    alle bladen; een hiërarchisch label verbindt met de gelijknamige pen op het bladsymbool;
 *  - een verborgen voedingspootje van een gewoon symbool is een globaal net met de pootjesnaam.
 *
 * Niet gelezen: bussen en busingangen (gemeld in de diagnostiek).
 */
import { leesSexpr, tak, takken, waarde, getal, isVerborgen } from "./sexpr.js";

/** Punt als sleutel, op 0,0001 mm: de eenheid waarin KiCad zelf rekent. Wat daar niet samenvalt, verbindt niet. */
const sleutel = (x, y) => `${Math.round(x * 10000)},${Math.round(y * 10000)}`;

/** Vereniging van verzamelingen (union-find) op tekstsleutels. */
function maakVereniging() {
  /** @type {Map<string, string>} */
  const ouder = new Map();
  const vind = (a) => {
    if (!ouder.has(a)) ouder.set(a, a);
    let w = a;
    while (ouder.get(w) !== w) w = /** @type {string} */ (ouder.get(w));
    let k = a;
    while (ouder.get(k) !== w) {
      const v = /** @type {string} */ (ouder.get(k));
      ouder.set(k, w);
      k = v;
    }
    return w;
  };
  return {
    vind,
    voegSamen: (a, b) => {
      const ra = vind(a);
      const rb = vind(b);
      if (ra !== rb) ouder.set(ra, rb);
    },
    heeft: (a) => ouder.has(a),
  };
}

const VUL = { none: "geen", outline: "rand", background: "vlak" };
const vulVan = (lijst) => VUL[waarde(tak(lijst, "fill"), "type", "none")] || "geen";
const xy = (l) => [getal(l?.[1]), getal(l?.[2])];

/** De tekenprimitieven en pootjes van één deelsymbool (`R_1_1`). */
function leesDeel(deel) {
  const vormen = [];
  const pennen = [];
  for (const k of deel) {
    if (!Array.isArray(k)) continue;
    if (k[0] === "polyline") vormen.push({ soort: "lijn", punten: takken(tak(k, "pts"), "xy").map(xy), vul: vulVan(k) });
    else if (k[0] === "rectangle") vormen.push({ soort: "rechthoek", a: xy(tak(k, "start")), b: xy(tak(k, "end")), vul: vulVan(k) });
    else if (k[0] === "circle") vormen.push({ soort: "cirkel", m: xy(tak(k, "center")), r: getal(waarde(k, "radius")), vul: vulVan(k) });
    else if (k[0] === "arc") vormen.push({ soort: "boog", a: xy(tak(k, "start")), m: xy(tak(k, "mid")), b: xy(tak(k, "end")), vul: vulVan(k) });
    else if (k[0] === "bezier") vormen.push({ soort: "lijn", punten: takken(tak(k, "pts"), "xy").map(xy), vul: vulVan(k) });
    else if (k[0] === "text") vormen.push({ soort: "tekst", tekst: String(k[1] ?? ""), op: xy(tak(k, "at")) });
    else if (k[0] === "pin") {
      const at = tak(k, "at");
      pennen.push({
        soort: String(k[1] ?? ""),
        stijl: String(k[2] ?? ""),
        x: getal(at?.[1]),
        y: getal(at?.[2]),
        hoek: getal(at?.[3]),
        lengte: getal(waarde(k, "length")),
        naam: String(waarde(k, "name", "")),
        nummer: String(waarde(k, "number", "")),
        verborgen: isVerborgen(k),
      });
    }
  }
  return { vormen, pennen };
}

/** `lib_symbols` → bibliotheek-id → symbool met zijn eenheden. */
export function leesBibliotheek(wortel, { stijl = 1 } = {}) {
  const uit = new Map();
  for (const s of takken(tak(wortel, "lib_symbols"), "symbol")) {
    const id = String(s[1]);
    const namen = tak(s, "pin_names");
    const sym = {
      id,
      voeding: !!tak(s, "power"),
      erftVan: waarde(s, "extends", null),
      pinNamenOffset: namen && tak(namen, "offset") ? getal(waarde(namen, "offset")) : 0.508,
      pinNamenVerborgen: isVerborgen(namen),
      pinNummersVerborgen: isVerborgen(tak(s, "pin_numbers")),
      /** @type {Map<number, {vormen: any[], pennen: any[]}>} */
      eenheden: new Map(),
    };
    for (const deel of takken(s, "symbol")) {
      const m = /_(\d+)_(\d+)$/.exec(String(deel[1]));
      if (!m) continue;
      // Stijl 2 is de De Morgan-weergave; wij tekenen de gewone (1) en de gedeelde (0).
      // Stijl 0 is gedeeld door alle stijlen; daarnaast de gevraagde (1 = gewoon, 2 = De Morgan).
      if (Number(m[2]) !== 0 && Number(m[2]) !== stijl) continue;
      const eenheid = Number(m[1]);
      const inhoud = leesDeel(deel);
      const al = sym.eenheden.get(eenheid) || { vormen: [], pennen: [] };
      al.vormen.push(...inhoud.vormen);
      al.pennen.push(...inhoud.pennen);
      sym.eenheden.set(eenheid, al);
    }
    uit.set(id, sym);
  }
  // Afgeleid symbool (`extends`): de tekening van de ouder.
  for (const sym of uit.values()) {
    if (!sym.erftVan || sym.eenheden.size) continue;
    const prefix = sym.id.includes(":") ? `${sym.id.split(":")[0]}:` : "";
    const ouderSym = uit.get(prefix + sym.erftVan) || uit.get(sym.erftVan);
    if (ouderSym) Object.assign(sym, { eenheden: ouderSym.eenheden, pinNamenOffset: ouderSym.pinNamenOffset, pinNamenVerborgen: ouderSym.pinNamenVerborgen, pinNummersVerborgen: ouderSym.pinNummersVerborgen, voeding: sym.voeding || ouderSym.voeding });
  }
  return uit;
}

/**
 * De afbeelding van symboolcoördinaten (y omhoog) naar het blad (y omlaag), zoals KiCad:
 * draaiing 0/90/180/270 tegen de klok in, daarna spiegelen om de x- of de y-as.
 * @returns {(p: number[]) => number[]} zonder de verplaatsing
 */
export function maakAfbeelding(hoek, spiegel) {
  let [x1, y1, x2, y2] = { 0: [1, 0, 0, -1], 90: [0, -1, -1, 0], 180: [-1, 0, 0, 1], 270: [0, 1, 1, 0] }[((hoek % 360) + 360) % 360] || [1, 0, 0, -1];
  // Spiegelen komt ná het draaien, op het blad: om de x-as keert boven en onder om (de tweede
  // rij), om de y-as links en rechts (de eerste rij). Bij 0 en 180 graden maakt de volgorde niet
  // uit; bij een kwartslag wel (getoetst met kicad-cli, 10-12).
  if (spiegel === "x") {
    x2 = -x2;
    y2 = -y2;
  } else if (spiegel === "y") {
    x1 = -x1;
    y1 = -y1;
  }
  return ([px, py]) => [x1 * px + y1 * py, x2 * px + y2 * py];
}

const RICHTING = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };

/** Eén geplaatst symbool, in bladcoördinaten. */
export function leesSymbool(s, bibliotheek, bladPad, diagnostiek, bibliotheekStijl2 = null) {
  // De tweede tekenstijl (De Morgan): `(body_style 2)`, in KiCad 8 en ouder `(convert 2)`.
  const stijl = Number(waarde(s, "body_style") || waarde(s, "convert") || 1) === 2 && bibliotheekStijl2 ? 2 : 1;
  if (stijl === 2) bibliotheek = bibliotheekStijl2;
  const libId = String(waarde(s, "lib_name") || waarde(s, "lib_id", ""));
  const lib = bibliotheek.get(libId) || bibliotheek.get(String(waarde(s, "lib_id", "")));
  const at = tak(s, "at");
  const ox = getal(at?.[1]);
  const oy = getal(at?.[2]);
  const hoek = getal(at?.[3]);
  const spiegel = waarde(s, "mirror", null);
  const beeld = maakAfbeelding(hoek, spiegel);
  const naarBlad = (p) => {
    const [dx, dy] = beeld(p);
    return [ox + dx, oy + dy];
  };
  const eenheid = getal(waarde(s, "unit"), 1);

  /** @type {Record<string, any>} */
  const velden = {};
  for (const p of takken(s, "property")) {
    const pat = tak(p, "at");
    const eff = tak(p, "effects");
    const uitlijning = tak(eff, "justify") || [];
    velden[String(p[1])] = {
      tekst: String(p[2] ?? ""),
      x: getal(pat?.[1]),
      y: getal(pat?.[2]),
      hoek: getal(pat?.[3]),
      verborgen: isVerborgen(eff) || isVerborgen(p),
      links: uitlijning.includes("left"),
      rechts: uitlijning.includes("right"),
    };
  }
  // De referentie van dít bladexemplaar (een blad kan vaker gebruikt zijn).
  let ref = velden.Reference?.tekst || "?";
  const paden = takken(tak(s, "instances"), "project").flatMap((pr) => takken(pr, "path"));
  const eigen = paden.find((p) => p[1] === bladPad) || (paden.length === 1 ? paden[0] : null);
  if (eigen && waarde(eigen, "reference")) ref = String(waarde(eigen, "reference"));

  if (!lib) diagnostiek.push({ niveau: "waarschuwing", tekst: `Symbool ${ref}: bibliotheeksymbool "${libId}" staat niet in het bestand; getekend zonder pootjes.` });
  const delen = lib ? [lib.eenheden.get(0), lib.eenheden.get(eenheid)].filter(Boolean) : [];
  const eenhedenMetPennen = lib ? [...lib.eenheden.keys()].filter((e) => e > 0) : [];

  const vormen = delen.flatMap((d) => d.vormen).map((v) => {
    if (v.soort === "lijn") return { ...v, punten: v.punten.map(naarBlad) };
    if (v.soort === "rechthoek") return { ...v, a: naarBlad(v.a), b: naarBlad(v.b) };
    if (v.soort === "cirkel") return { ...v, m: naarBlad(v.m) };
    if (v.soort === "boog") return { ...v, a: naarBlad(v.a), m: naarBlad(v.m), b: naarBlad(v.b) };
    return { ...v, op: naarBlad(v.op) };
  });
  const pennen = delen.flatMap((d) => d.pennen).map((p) => {
    const [x, y] = naarBlad([p.x, p.y]);
    const r = RICHTING[((p.hoek % 360) + 360) % 360] || [1, 0];
    const [dx, dy] = beeld(r);
    return { nummer: p.nummer, naam: p.naam, soort: p.soort, stijl: p.stijl, verborgen: p.verborgen, lengte: p.lengte, x, y, richting: [dx, dy], nietAangesloten: false };
  });

  return {
    uuid: String(waarde(s, "uuid", "")),
    libId: String(waarde(s, "lib_id", libId)),
    ref,
    waarde: velden.Value?.tekst || "",
    eenheid,
    aantalEenheden: Math.max(1, eenhedenMetPennen.length),
    voeding: !!lib?.voeding,
    // PWR_FLAG vertelt alleen de regelcontrole van KiCad dat een net gevoed wordt.
    vlag: /(^|:)PWR_FLAG$/.test(libId),
    x: ox,
    y: oy,
    hoek,
    spiegel,
    // Spiegelt de afbeelding links en rechts? Dan wisselt de uitlijning van tekst.
    gespiegeldX: beeld([1, 0])[0] < 0,
    staand: Math.abs(beeld([1, 0])[1]) > 0.5,
    vormen,
    pennen,
    velden,
    pinNamenOffset: lib?.pinNamenOffset ?? 0.508,
    pinNamenVerborgen: !!lib?.pinNamenVerborgen,
    pinNummersVerborgen: !!lib?.pinNummersVerborgen,
    nietPlaatsen: waarde(s, "dnp") === "yes",
    stijl,
  };
}

/** Ligt p strikt binnen het stuk a–b (niet op een eindpunt)? */
function opStuk(p, a, b) {
  const kruis = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  if (Math.abs(kruis) > 1e-6) return false;
  const inproduct = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
  const lengte2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  return inproduct > 1e-6 && inproduct < lengte2 - 1e-6;
}

/**
 * Lees een schema met zijn onderliggende bladen.
 *
 * @param {string} tekst - de inhoud van het hoofdbestand
 * @param {{bestandsnaam?: string, leesBlad?: (bestandsnaam: string) => (string|null|undefined)}} [opties]
 *   `leesBlad` levert de inhoud van een onderliggend blad (`Sheetfile`), of niets als het ontbreekt
 */
export function leesKicad(tekst, { bestandsnaam = "schema.kicad_sch", leesBlad = () => null } = {}) {
  /** @type {{niveau: string, tekst: string}[]} */
  const diagnostiek = [];
  const wortel = leesSexpr(tekst);
  if (wortel[0] !== "kicad_sch") throw new Error("Geen KiCad-schema: het bestand begint niet met (kicad_sch …).");
  const versie = getal(waarde(wortel, "version"));
  if (versie && versie < 20200000) throw new Error("Dit is een schema van KiCad 5 of ouder; open en bewaar het eerst in een nieuwere KiCad.");

  const netten = maakVereniging(); // over groepen van alle bladen
  /** @type {Map<string, {naam: string, gewicht: number}[]>} */
  const naamKandidaten = new Map();
  /** @type {any[]} */
  const bladen = [];
  const gelezen = new Map([[bestandsnaam, wortel]]);
  /** De tekst van elk gelezen bestand, ongewijzigd: voor de weg terug naar KiCad (naarKicad.js). */
  /** @type {Record<string, string>} */
  const bronnen = { [bestandsnaam]: tekst };

  const leesBladInhoud = (naam) => {
    if (gelezen.has(naam)) return gelezen.get(naam);
    const inhoud = leesBlad(naam);
    const boom = inhoud ? leesSexpr(inhoud) : null;
    if (inhoud) bronnen[naam] = inhoud;
    gelezen.set(naam, boom);
    return boom;
  };

  /**
   * @param {any[]} boom @param {string} pad - het bladpad (`/uuid/uuid`) @param {string} naam
   * @param {string} bestand @param {number} diepte
   * @returns {any} het blad
   */
  const verwerkBlad = (boom, pad, naam, bestand, diepte) => {
    const bladNr = bladen.length;
    const bibliotheek = leesBibliotheek(boom);
    const bibliotheek2 = leesBibliotheek(boom, { stijl: 2 });
    const symbolen = takken(boom, "symbol").map((s) => leesSymbool(s, bibliotheek, pad, diagnostiek, bibliotheek2));
    const kop = tak(boom, "title_block");
    const titel = String(waarde(kop, "title", ""));
    // Het titelblok van dit blad (elk bestand heeft het zijne) en het papierformaat.
    const titelblok = {
      titel,
      datum: String(waarde(kop, "date", "")),
      revisie: String(waarde(kop, "rev", "")),
      bedrijf: String(waarde(kop, "company", "")),
      opmerkingen: takken(kop, "comment").sort((a, b) => getal(a[1]) - getal(b[1])).map((c) => String(c[2] ?? "")),
    };
    const papier = String(waarde(boom, "paper", ""));
    const blad = { nr: bladNr, pad, naam, bestand, titel, titelblok, papier, /** @type {string} */ pagina: "", symbolen, /** @type {number[][]} */ stukken: [], /** @type {any[]} */ groepen: [], /** @type {any[]} */ teksten: [], /** @type {any[]} */ bladsymbolen: [] };
    bladen.push(blad);

    if (takken(boom, "bus").length || takken(boom, "bus_entry").length) diagnostiek.push({ niveau: "waarschuwing", tekst: `Blad "${naam}": bussen worden niet gelezen; de netten in een bus ontbreken.` });

    // ── Punten die kunnen verbinden ──────────────────────────────────────
    const draden = takken(boom, "wire").flatMap((w) => {
      const pts = takken(tak(w, "pts"), "xy").map(xy);
      return pts.slice(1).map((p, i) => [pts[i], p]);
    });
    const labels = [];
    for (const [tag, soort] of [["label", "lokaal"], ["global_label", "globaal"], ["hierarchical_label", "hierarchisch"]]) {
      for (const l of takken(boom, tag)) {
        const at = tak(l, "at");
        labels.push({ naam: String(l[1]), soort, x: getal(at?.[1]), y: getal(at?.[2]), hoek: getal(at?.[3]) });
      }
    }
    const knooppunten = takken(boom, "junction").map((j) => xy(tak(j, "at")));
    const nietAangesloten = new Set(takken(boom, "no_connect").map((n) => sleutel(...(/** @type {[number, number]} */ (xy(tak(n, "at")))))));
    const bladsymbolen = takken(boom, "sheet").map((sh) => {
      const eigenschap = (n) => String(takken(sh, "property").find((p) => p[1] === n)?.[2] ?? "");
      const at = tak(sh, "at");
      const maat = tak(sh, "size");
      return {
        uuid: String(waarde(sh, "uuid", "")),
        naam: eigenschap("Sheetname") || eigenschap("Sheet name"),
        bestand: eigenschap("Sheetfile") || eigenschap("Sheet file"),
        x: getal(at?.[1]),
        y: getal(at?.[2]),
        w: getal(maat?.[1]),
        h: getal(maat?.[2]),
        pennen: takken(sh, "pin").map((p) => ({ naam: String(p[1]), soort: String(p[2] ?? ""), x: getal(tak(p, "at")?.[1]), y: getal(tak(p, "at")?.[2]) })),
        // Het paginanummer van dit gebruik van het blad (KiCad 7 en later: bij het bladsymbool).
        pagina: String(takken(tak(sh, "instances"), "project").flatMap((pr) => takken(pr, "path")).map((pa) => waarde(pa, "page", "")).find(Boolean) || ""),
        /** @type {number|null} */ kindNr: null,
      };
    });
    blad.bladsymbolen = bladsymbolen;

    const aanhechtpunten = [];
    for (const sym of symbolen) for (const p of sym.pennen) aanhechtpunten.push([p.x, p.y]);
    for (const l of labels) aanhechtpunten.push([l.x, l.y]);
    for (const j of knooppunten) aanhechtpunten.push(j);
    for (const sh of bladsymbolen) for (const p of sh.pennen) aanhechtpunten.push([p.x, p.y]);
    for (const [a, b] of draden) aanhechtpunten.push(a, b);

    // ── Draden opdelen op de punten die erop liggen, en verenigen ───────
    const punten = maakVereniging();
    for (const [a, b] of draden) {
      const x0 = Math.min(a[0], b[0]) - 1e-6;
      const x1 = Math.max(a[0], b[0]) + 1e-6;
      const y0 = Math.min(a[1], b[1]) - 1e-6;
      const y1 = Math.max(a[1], b[1]) + 1e-6;
      const tussen = new Map();
      for (const p of aanhechtpunten) {
        if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) continue;
        if (opStuk(p, a, b)) tussen.set(sleutel(p[0], p[1]), p);
      }
      const reeks = [a, ...[...tussen.values()].sort((p, q) => (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2 - ((q[0] - a[0]) ** 2 + (q[1] - a[1]) ** 2)), b];
      for (let i = 1; i < reeks.length; i++) {
        const p = reeks[i - 1];
        const q = reeks[i];
        if (sleutel(p[0], p[1]) === sleutel(q[0], q[1])) continue;
        blad.stukken.push([p[0], p[1], q[0], q[1]]);
        punten.voegSamen(sleutel(p[0], p[1]), sleutel(q[0], q[1]));
      }
    }

    // ── Groepen: een aaneengesloten stuk bedrading met wat eraan hangt ──
    /** @type {Map<string, any>} */
    const groepen = new Map();
    const groepVan = (x, y) => {
      const w = punten.vind(sleutel(x, y));
      if (!groepen.has(w)) {
        const g = { id: `${bladNr}#${w}`, blad: bladNr, pennen: [], voedingen: [], labels: [], bladpennen: [], stukken: [] };
        groepen.set(w, g);
        blad.groepen.push(g);
      }
      return groepen.get(w);
    };
    // Namen per groep; verenigen op naam gebeurt hieronder, de beste naam per net aan het eind.
    const namen = [];
    for (const st of blad.stukken) groepVan(st[0], st[1]).stukken.push(st);
    for (const sym of symbolen) {
      if (sym.vlag) continue;
      for (const pen of sym.pennen) {
        if (nietAangesloten.has(sleutel(pen.x, pen.y))) pen.nietAangesloten = true;
        const g = groepVan(pen.x, pen.y);
        if (sym.voeding) {
          g.voedingen.push({ sym, pen });
          namen.push({ groep: g.id, naam: sym.waarde, bereik: "globaal", gewicht: 3 });
        } else {
          g.pennen.push({ sym, pen });
          if (pen.verborgen && pen.soort === "power_in" && pen.naam) namen.push({ groep: g.id, naam: pen.naam, bereik: "globaal", gewicht: 3 });
        }
      }
    }
    for (const l of labels) {
      const g = groepVan(l.x, l.y);
      g.labels.push(l);
      if (l.soort === "globaal") namen.push({ groep: g.id, naam: l.naam, bereik: "globaal", gewicht: 4 });
      else if (l.soort === "lokaal") namen.push({ groep: g.id, naam: l.naam, bereik: `blad:${pad}`, gewicht: 2 });
      else namen.push({ groep: g.id, naam: l.naam, bereik: `hier:${pad}`, gewicht: 1 });
    }
    for (const n of namen) {
      netten.voegSamen(n.groep, `naam|${n.bereik}|${n.naam}`);
    }
    blad._namen = namen;

    // ── Onderliggende bladen ─────────────────────────────────────────────
    for (const sh of bladsymbolen) {
      const kindPad = `${pad}/${sh.uuid}`;
      // De pennen op het bladsymbool hangen aan het hiërarchische label met die naam in het kind.
      for (const p of sh.pennen) {
        const g = groepVan(p.x, p.y);
        g.bladpennen.push({ bladsymbool: sh, pen: p });
        netten.voegSamen(g.id, `naam|hier:${kindPad}|${p.naam}`);
      }
      if (diepte > 12) {
        diagnostiek.push({ niveau: "fout", tekst: `Blad "${sh.naam}": te diep genest (verwijst een blad naar zichzelf?).` });
        continue;
      }
      const kind = sh.bestand ? leesBladInhoud(sh.bestand) : null;
      if (!kind) {
        diagnostiek.push({ niveau: "waarschuwing", tekst: `Onderliggend blad "${sh.naam}" (${sh.bestand || "geen bestand"}) is niet meegeleverd; zijn onderdelen en netten ontbreken.` });
        continue;
      }
      const kindBlad = verwerkBlad(kind, kindPad, sh.naam || sh.bestand, sh.bestand, diepte + 1);
      sh.kindNr = kindBlad.nr;
      // KiCad 6 bewaarde de paginanummers in het hoofdbestand, op het pad zonder de wortel.
      kindBlad.pagina = sh.pagina || paginaVanPad.get(kindPad.replace(/^\/[^/]+/, "")) || paginaVanPad.get(kindPad) || "";
    }

    // Vrije teksten op het blad.
    for (const t of takken(boom, "text")) {
      const at = tak(t, "at");
      blad.teksten.push({ tekst: String(t[1] ?? ""), x: getal(at?.[1]), y: getal(at?.[2]) });
    }
    return blad;
  };

  const wortelUuid = String(waarde(wortel, "uuid", ""));
  /** Paginanummers uit het hoofdbestand (`sheet_instances`): `/` is het hoofdblad. */
  const paginaVanPad = new Map(takken(tak(wortel, "sheet_instances"), "path").map((pa) => [String(pa[1]), String(waarde(pa, "page", ""))]));
  const hoofd = verwerkBlad(wortel, `/${wortelUuid}`, "/", bestandsnaam, 0);
  hoofd.pagina = paginaVanPad.get("/") || "1";

  // ── Netten: groepen per wortel, met de beste naam ──────────────────────
  for (const blad of bladen) {
    for (const n of blad._namen) {
      const w = netten.vind(n.groep);
      const lijst = naamKandidaten.get(w) || [];
      lijst.push({ naam: n.naam, gewicht: n.gewicht });
      naamKandidaten.set(w, lijst);
    }
    delete blad._namen;
  }
  /** @type {Map<string, any>} */
  const perWortel = new Map();
  for (const blad of bladen) {
    for (const g of blad.groepen) {
      const w = netten.vind(g.id);
      if (!perWortel.has(w)) perWortel.set(w, { groepen: [], leden: [], voeding: false });
      const net = perWortel.get(w);
      net.groepen.push(g);
      for (const { sym, pen } of g.pennen) net.leden.push({ ref: sym.ref, pen: pen.nummer, naam: pen.naam, soort: pen.soort });
      if (g.voedingen.length) net.voeding = true;
    }
  }
  const AARDE = /^(A|D|P)?(GND|VSS|EARTH|AARDE|0V)[A-Z0-9_]*$|^GND/i;
  const nettenUit = [];
  for (const net of perWortel.values()) {
    // Zonder echt pootje is er niets verbonden (een los label of voedingssymbool).
    if (!net.leden.length) continue;
    const kandidaten = (naamKandidaten.get(netten.vind(net.groepen[0].id)) || []).sort((a, b) => b.gewicht - a.gewicht || a.naam.localeCompare(b.naam));
    const naam = kandidaten[0]?.naam || "";
    // Eén los pootje zonder naam of voeding is geen net.
    if (net.leden.length < 2 && !naam) continue;
    const soort = net.voeding ? (AARDE.test(naam) ? "aarde" : "voeding") : "net";
    const uit = { nr: nettenUit.length, naam, soort, globaal: (kandidaten[0]?.gewicht || 0) >= 3, leden: net.leden, groepen: net.groepen };
    for (const g of net.groepen) g.net = uit;
    nettenUit.push(uit);
  }

  const aantalOnderdelen = bladen.reduce((n, b) => n + b.symbolen.filter((s) => !s.voeding && !s.vlag).length, 0);
  return { titel: hoofd.titel, bestandsnaam, bladen, netten: nettenUit, diagnostiek, aantalOnderdelen, bronnen };
}
