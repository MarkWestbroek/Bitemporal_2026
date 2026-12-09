// code.mjs — wat uit de code is herkend, als modellen:
//   map 3 Structuur              apps en hun onderdelen, wie wie gebruikt        (ArchiMate)
//   map 6 Mechanismen            de mechanismen uit de catalogus, per groep      (ArchiMate)
//   map 8 Logisch gegevensmodel  de gegevensklassen met attributen en relaties   (Puur UML)
// Alles vast: de feiten komen van lezers/python.mjs en de herkenners. Omschrijvingen en een
// indeling op een hoger niveau zijn werk voor de AI-stappen.
import { bronTekst } from "../lib/feiten.mjs";
import { niveausVan, rijenUitNiveaus, schudOp, schuifOmhoog, zetBladeren, zetLosse, zetTussenklassen, rechteLijnen, routesOmBlokken, routeTussenPackages, lusKnikken } from "./opstelling.mjs";

const AM = "archimate05", UML = "puurUml05", OAS = "oas05";
const s = (id) => id.replace(/[^A-Za-z0-9]/g, "_");
const bronRegel = (k) => `Bron: ${bronTekst(k.bron)} (vast, uitgelezen).`;
const kort = (id) => String(id).replace(/^[a-zA-Z]+:/, "");

// ── map 3: apps en hun onderdelen ───────────────────────────────────────────
/** Het aantal kolommen waarmee `n` vakken (stap `stapX` bij `stapY`) een liggend blok vormen, ongeveer 2 : 1. */
export function kolommenLiggend(n, stapX, stapY) {
  return Math.max(1, Math.min(n, Math.ceil(Math.sqrt((2 * n * stapY) / stapX))));
}

/** Lagen op de richting van de imports: wat niets van de anderen gebruikt is laag 0 (onderaan),
 *  wie iets gebruikt staat een laag boven het hoogste dat hij gebruikt. Gebruiken twee apps
 *  elkaar, dan telt alleen de zwaarste richting (de meeste imports); wat dan nog een kring is,
 *  wordt doorgeknipt waar hij gevonden wordt. `gebruik`: Map "gebruiker→gebruikte" → aantal. */
export function lagenVan(apps, gebruik) {
  const gebruikt = new Map(apps.map((a) => [a, []]));
  for (const [paar, n] of gebruik) {
    const [van, naar] = paar.split("→");
    if (!gebruikt.has(van) || !gebruikt.has(naar)) continue;
    const terug = gebruik.get(`${naar}→${van}`) || 0;
    if (n > terug || (n === terug && van < naar)) gebruikt.get(van).push(naar);
  }
  const laag = new Map(), bezig = new Set();
  const bepaal = (a) => {
    if (laag.has(a)) return laag.get(a);
    if (bezig.has(a)) return -1; // kring: deze lijn telt niet mee
    bezig.add(a);
    const l = Math.max(-1, ...gebruikt.get(a).map(bepaal)) + 1;
    bezig.delete(a);
    laag.set(a, l);
    return l;
  };
  apps.forEach(bepaal);
  return laag;
}

/** Groepen apps die onderling (direct of via een ander) verbonden zijn; elke groep is een eigen plaat. */
export function samenhangendeGroepen(apps, gebruik) {
  const ouder = new Map(apps.map((a) => [a, a]));
  const wortel = (a) => (ouder.get(a) === a ? a : (ouder.set(a, wortel(ouder.get(a))), ouder.get(a)));
  for (const paar of gebruik.keys()) {
    const [van, naar] = paar.split("→");
    if (ouder.has(van) && ouder.has(naar)) ouder.set(wortel(van), wortel(naar));
  }
  return [...Map.groupBy(apps, wortel).values()];
}

export async function bouwApps(project, feiten, django, map) {
  const repo = feiten.knopen.get("repo:repo");
  const apps = feiten.soort("app");
  if (!apps.length) return;
  const modules = feiten.soort("module").filter((m) => !m.test && !m.migratie);
  const appVan = (m) => django.appVan(m.sleutel) || m.sleutel.split(".")[0];
  const groepen = Map.groupBy(modules, appVan);
  // Een vak per onderdeel met ruimte eronder: in de icoonnotatie staat de naam onder het teken.
  // Een component is zo breed als zijn figuur (ArchiMate "Iconen als vorm": 84x60, hier 90x64), niet als zijn naam:
  // de naam mag uitsteken (Mark, 06-12). TX laat ruimte voor het buitenlabel van 132 breed.
  const B = 90, H = 64, TX = 60, TY = 44, RAND = 24, KOP = 48, TUSSEN_APPS = 90, TUSSEN_LAGEN = 130;
  const elementen = [], connectoren = [], posities = [], gegevens = [], diagrammen = [], maten = new Map();
  // Wie gebruikt wie: imports tussen modules, opgeteld per app.
  const perModule = new Map(modules.map((m) => [m.id, appVan(m)]));
  const gebruik = new Map();
  for (const v of feiten.verbanden.filter((x) => x.soort === "importeert")) {
    const a = perModule.get(v.van), b = perModule.get(v.naar);
    if (a && b && a !== b) gebruik.set(`${a}→${b}`, (gebruik.get(`${a}→${b}`) || 0) + 1);
  }
  const alle = [...groepen.keys()].sort();
  const laag = lagenVan(alle, gebruik);
  const kort = (app) => (apps.some((x) => x.sleutel === app) ? app.split(".").pop() : `${app} (project)`);
  const platen = samenhangendeGroepen(alle, gebruik).sort((a, b) => b.length - a.length);
  // Apps die niemand gebruiken en zelf niets gebruiken: samen op één plaat.
  const los = platen.filter((g) => g.length === 1).flat();
  const lijsten = [...platen.filter((g) => g.length > 1), ...(los.length ? [los] : [])];
  // Onderdelen: het eerste niveau onder de app (een submap telt als één onderdeel).
  const delenVan = (app) => [...Map.groupBy(groepen.get(app).filter((m) => m.sleutel !== app), (m) => m.sleutel.slice(app.length + 1).split(".")[0]).entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const breedVan = (app) => { const k = kolommenLiggend(delenVan(app).length, B + TX, H + TY); return 2 * RAND + k * B + (k - 1) * TX; };
  lijsten.forEach((lijst, nr) => {
    const d = `dApps${nr}`;
    const naamD = lijsten.length === 1 ? `${repo.naam} — apps en hun onderdelen` : `${repo.naam} — apps: ${lijst.map(kort).join(", ")}`;
    diagrammen.push({ sleutel: d, taal: AM, naam: naamD, map });
    maten.set(naamD, []);
    let y = 40;
    const hoogsteLaag = Math.max(...lijst.map((a) => laag.get(a)));
    // Ruim de helft van de breedste app: een rechte lijn van midden naar midden gaat dan links langs de tussenlaag.
    const VERSPRINGING = Math.max(...lijst.map(breedVan)) / 2 + 80;
    for (let l = hoogsteLaag; l >= 0; l--) {
      // Om en om een stuk naar rechts: een lijn die een laag overslaat loopt dan langs de tussenlaag, niet erdoor.
      let x = 40 + ((hoogsteLaag - l) % 2) * VERSPRINGING, rijHoog = 0;
      for (const app of lijst.filter((a) => laag.get(a) === l)) {
        const isApp = apps.some((x) => x.sleutel === app);
        const naam = kort(app);
        const delen = delenVan(app);
        // Liggend, niet staand: een scherm is breder dan hoog (Mark, 06-12). Ongeveer twee keer zo breed als hoog.
        const kolommen = kolommenLiggend(delen.length, B + TX, H + TY), rijen = Math.max(1, Math.ceil(delen.length / kolommen));
        const breed = 2 * RAND + kolommen * B + (kolommen - 1) * TX, hoog = KOP + rijen * (H + TY) + RAND;
        // De app zelf is een grouping: in het ArchiMate-profiel kan een component geen leden bevatten.
        elementen.push({ sleutel: s(`app:${app}`), type: "grouping", naam, diagram: d });
        gegevens.push({ naam, type: "grouping", data: { beschrijving: `${isApp ? "Django-app" : "Projectcode buiten de apps"} \`${app}\`: ${groepen.get(app).length} modules, ${groepen.get(app).reduce((n, m) => n + m.regels, 0)} regels (zonder tests en migraties).\n\n${bronRegel(feiten.knopen.get(`app:${app}`) || groepen.get(app)[0])}` } });
        posities.push({ diagram: d, element: s(`app:${app}`), x, y });
        maten.get(naamD).push({ naam, type: "grouping", x, y, w: breed, h: hoog });
        delen.forEach(([deel, mods], j) => {
          const sleutel = s(`deel:${app}.${deel}`);
          const naamDeel = isApp ? `${naam}.${deel}` : `${deel} (project)`;
          const px = x + RAND + (j % kolommen) * (B + TX), py = y + KOP + Math.floor(j / kolommen) * (H + TY);
          elementen.push({ sleutel, type: "app-component", naam: naamDeel, diagram: d, in: s(`app:${app}`) });
          gegevens.push({ naam: naamDeel, type: "app-component", data: { beschrijving: `${mods.length > 1 ? `Pakket met ${mods.length} modules` : "Module"}, ${mods.reduce((n, m) => n + m.regels, 0)} regels; ${mods.reduce((n, m) => n + m.klassen, 0)} klassen, ${mods.reduce((n, m) => n + m.functies, 0)} functies.\n\n${bronRegel(mods[0])}` } });
          posities.push({ diagram: d, element: sleutel, x: px, y: py });
          maten.get(naamD).push({ naam: naamDeel, type: "app-component", x: px, y: py, w: B, h: H });
        });
        x += breed + TUSSEN_APPS;
        rijHoog = Math.max(rijHoog, hoog);
      }
      y += rijHoog + TUSSEN_LAGEN;
    }
  });
  // De lijn loopt van wat gebruikt wordt naar wie het gebruikt (bediening), dus omhoog.
  for (const [paar, n] of gebruik) {
    const [van, naar] = paar.split("→");
    connectoren.push({ type: "bediening", bron: s(`app:${naar}`), doel: s(`app:${van}`), naam: `${n}×` });
  }
  await project.plan("", { uitleg: "Apps en onderdelen uit de code.", diagrammen, elementen, connectoren, posities });
  await project.zetGegevens(AM, gegevens);
  for (const [naamD, lijst] of maten) await project.zetMaten(AM, naamD, lijst);
}

// ── map 6: mechanismen ──────────────────────────────────────────────────────
export async function bouwMechanismen(project, feiten, map) {
  const repo = feiten.knopen.get("repo:repo");
  const mech = feiten.soort("mechanisme");
  if (!mech.length) return;
  const B = 200, H = 60, T = 20, RAND = 24, KOP = 44, KOLOMMEN = 4;
  const d = "dMech", naamD = `${repo.naam} — mechanismen`;
  const elementen = [], posities = [], maten = [], gegevens = [];
  let y = 40;
  for (const [groep, lijst] of Map.groupBy(mech, (m) => m.groep)) {
    const rijen = Math.ceil(lijst.length / KOLOMMEN), kol = Math.min(KOLOMMEN, lijst.length);
    const hoog = KOP + rijen * H + (rijen - 1) * T + RAND;
    elementen.push({ sleutel: s(`grp:${groep}`), type: "grouping", naam: groep, diagram: d });
    posities.push({ diagram: d, element: s(`grp:${groep}`), x: 40, y });
    maten.push({ naam: groep, type: "grouping", x: 40, y, w: 2 * RAND + KOLOMMEN * B + (KOLOMMEN - 1) * T, h: hoog });
    lijst.forEach((m, i) => {
      const dragers = feiten.vanuit(m.id, "werktOp").map((v) => feiten.knopen.get(v.naar)).filter(Boolean);
      elementen.push({ sleutel: s(m.id), type: "app-functie", naam: m.naam, diagram: d, in: s(`grp:${groep}`) });
      gegevens.push({ naam: m.naam, type: "app-functie", data: { beschrijving: [
        m.omschrijving,
        `Te zien aan (${m.kenmerken.length}):\n${m.kenmerken.slice(0, 12).map((k) => `- ${k.soort}: ${k.tekst}${k.bron ? ` (${bronTekst(k.bron)})` : ""}`).join("\n")}${m.kenmerken.length > 12 ? `\n- … en ${m.kenmerken.length - 12} meer (zie het rapport)` : ""}`,
        dragers.length ? `Werkt op: ${[...new Set(dragers.map((x) => x.naam))].join(", ")}.` : "Geldt voor de hele applicatie (instelling of pakket), niet voor één klasse.",
        "Herkend met de catalogus (vast).",
      ].join("\n\n") } });
      posities.push({ diagram: d, element: s(m.id), x: 40 + RAND + (i % KOLOMMEN) * (B + T), y: y + KOP + Math.floor(i / KOLOMMEN) * (H + T) });
      maten.push({ naam: m.naam, type: "app-functie", x: 40 + RAND + (i % KOLOMMEN) * (B + T), y: y + KOP + Math.floor(i / KOLOMMEN) * (H + T), w: B, h: H });
      void kol;
    });
    y += hoog + 30;
  }
  await project.plan("", { uitleg: "Mechanismen uit de catalogus.", diagrammen: [{ sleutel: d, taal: AM, naam: naamD, map }], elementen, connectoren: [], posities });
  await project.zetGegevens(AM, gegevens);
  await project.zetMaten(AM, naamD, maten);
}

/** Wat de code over een verwijzing zegt: het veld, wat er bij verwijderen gebeurt, de tussenklasse. */
const BIJ_VERWIJDEREN = { CASCADE: "deze klasse verdwijnt mee", PROTECT: "verwijderen wordt geweigerd", SET_NULL: "de verwijzing wordt leeggemaakt", SET_DEFAULT: "de verwijzing krijgt de standaardwaarde", DO_NOTHING: "er gebeurt niets (de database bewaakt het)", RESTRICT: "verwijderen wordt geweigerd" };
function relatieTekst(k, v) {
  const r = v.relatie;
  return [
    v.uitleg || "",
    `Veld \`${k.naam}.${v.naam}\` (${{ fk: "verwijzing", o2o: "een-op-een", m2m: "veel-op-veel" }[r.soort] || r.soort}).`,
    r.bijVerwijderen ? `Bij verwijderen van het doel: ${BIJ_VERWIJDEREN[r.bijVerwijderen] || r.bijVerwijderen} (\`${r.bijVerwijderen}\`).` : "",
    `Bron: ${bronTekst({ bestand: k.bron.bestand, regel: v.regel })} (vast, uitgelezen).`,
  ].filter(Boolean).join("\n\n");
}
/** Typering herken je aan de naam: een verwijzing naar een …Type/…Soort is geen onderdeel-relatie. */
const TYPERING = /(type|soort|categorie|kind|status)$/i;
/**
 * Is klasse `k` via veld `v` een deel van het doel (compositie)? Alleen als de levensloop het zegt:
 * `on_delete=CASCADE`, het is de enige zulke verwijzing van de klasse die geen typering is (een
 * koppelklasse met twee CASCADE's hoort bij geen van beide alleen), en het veld wijst niet naar
 * de eigen klasse. Aggregatie is uit de code niet af te leiden; dat blijft een associatie.
 */
export function isDeelVan(k, v, eigenaarVan = null) {
  // Een koppelklasse hoort bij de klasse die het veel-op-veel-veld met `through` draagt: daar
  // wordt de koppeling geschreven.
  if (eigenaarVan?.has(k.id)) return v.relatie?.doel === eigenaarVan.get(k.id) && v.relatie.bijVerwijderen === "CASCADE";

  const kandidaat = (f) => f.relatie && f.relatie.soort !== "m2m" && f.relatie.bijVerwijderen === "CASCADE" && f.relatie.doel !== k.id && !TYPERING.test(f.naam) && !TYPERING.test(String(f.relatie.doel));
  return kandidaat(v) && k.velden.filter(kandidaat).length === 1;
}

/** Koppelklasse → de klasse die haar als `through` noemt (de eigenaar van de koppeling). */
function eigenaarVanKoppelklasse(klassen) {
  return new Map(klassen.flatMap((k) => k.velden.filter((v) => v.relatie?.via).map((v) => [klassen.find((o) => o.id === v.relatie.via || o.naam === String(v.relatie.via).split(".").pop())?.id, k.id])).filter(([id]) => id));
}
/** De relaties waar de vaste regels compositie zeggen, als "klasse|veld" (klasse zonder voorvoegsel). Daar wint de regel van de AI. */
export function vasteComposities(feiten) {
  const klassen = feiten.soort("gegevensklasse"), eigenaarVan = eigenaarVanKoppelklasse(klassen), ids = new Set(klassen.map((k) => k.id));
  return new Set(klassen.flatMap((k) => k.velden.filter((v) => v.relatie && ids.has(v.relatie.doel) && v.relatie.doel !== k.id && isDeelVan(k, v, eigenaarVan)).map((v) => `${kort(k.id)}|${v.naam}`)));
}

// ── map 8: logisch gegevensmodel ────────────────────────────────────────────
/** `aanwijzingen`: de goedgekeurde aanwijzingen van AI-stap G (`{ rang, nadruk, relaties, bron }`), of null. */
export async function bouwGegevensmodel(project, feiten, map, aanwijzingen = null) {
  const aw = aanwijzingen || { plek: [], rang: [], nadruk: [], relaties: [] };
  const awBron = aanwijzingen?.bron ? `AI, ${aanwijzingen.bron}` : "AI";
  const awRelatie = new Map((aw.relaties || []).map((x) => [`${x.klasse}|${x.veld}`, x]));
  const awNadruk = new Map((aw.nadruk || []).map((x) => [x.klasse, x.reden]));
  const awPlek = new Map((aw.plek || []).map((x) => [x.klasse, x]));
  const repo = feiten.knopen.get("repo:repo");
  const klassen = feiten.soort("gegevensklasse");
  if (!klassen.length) return;
  const ids = new Set(klassen.map((k) => k.id));
  const d = "dLgm", naamD = `${repo.naam} — logisch gegevensmodel (uit de code)`;
  const elementen = [], connectoren = [], posities = [], maten = [], gegevens = [], verbanden = [], zelf = [], teksten = [];
  const B = 250, KOPK = 44, REGEL = 20, T = 110, RAND = 40, KOP = 50;
  // Welke keuzelijsten worden door een veld gebruikt? Die komen als enumeratie in het model.
  const lijsten = feiten.soort("bouwsteen").filter((b) => b.aard === "keuzelijst");
  const serializers = feiten.soort("serializer");
  const oasSchema = (klasseId) => serializers.filter((x) => x.model === klasseId).map((x) => feiten.soort("schema").find((sc) => sc.naam === x.naam.replace(/Serializer$/, ""))).filter(Boolean);

  // Voor de opstelling: de relaties tussen klassen (een veel-op-veel via een tussenklasse loopt via die klasse),
  // het aantal relaties per klasse, en de tussenklassen met hun twee kanten.
  const eigenaarVan = eigenaarVanKoppelklasse(klassen);
  const appVanKlasse = new Map(klassen.map((k) => [kort(k.id), k.app || "(buiten de apps)"]));
  const appVolgorde = [...new Set(klassen.map((k) => k.app || "(buiten de apps)"))];
  const paren = new Map();
  for (const k of klassen) for (const v of k.velden.filter((f) => f.relatie && ids.has(f.relatie.doel) && !f.relatie.via)) {
    const p = kort(k.id), q = kort(v.relatie.doel);
    if (p !== q) paren.set([p, q].sort().join("|"), (paren.get([p, q].sort().join("|")) || 0) + 1);
  }
  const alleRanden = [...paren].map(([paar, n]) => [...paar.split("|"), n]);
  // De ruimte die de labels van een relatie op een horizontale lijn vragen: twee rolnamen met hun
  // kardinaliteit en de naam uit de AI-stap. Een geschatte breedte per teken; de tekenaar zet ze naast elkaar.
  const labelB = (t) => (t ? t.length * 6.5 + 18 : 0);
  const labelRuimte = new Map();
  for (const k of klassen) for (const v of k.velden.filter((f) => f.relatie && ids.has(f.relatie.doel) && !f.relatie.via)) {
    const p = kort(k.id), q = kort(v.relatie.doel), r = v.relatie, paar = [p, q].sort().join("|");
    const nodig = labelB(`${v.naam} 0..1`) + labelB(r.terug && r.terug !== "+" ? `${r.terug} *` : "*") + labelB(awRelatie.get(`${p}|${v.naam}`)?.naam) + 30;
    if (p !== q) labelRuimte.set(paar, Math.max(labelRuimte.get(paar) || 0, nodig));
  }
  const ruimteVoor = (p, q) => labelRuimte.get([p, q].sort().join("|")) || 0;
  const graad = new Map();
  for (const k of klassen) for (const v of k.velden.filter((f) => f.relatie && ids.has(f.relatie.doel) && !f.relatie.via)) for (const id of new Set([kort(k.id), kort(v.relatie.doel)])) graad.set(id, (graad.get(id) || 0) + 1);
  // Tussenklasse: een koppelklasse van een veel-op-veel-veld, of een klasse met precies twee verplichte verwijzingen naar twee andere klassen.
  const lijnWensen = [], blokVan = new Map(); // routes en blokken (in diagramcoördinaten), voor de knikpunten
  const tussenklassen = new Map(klassen.flatMap((k) => {
    const fk = k.velden.filter((f) => f.relatie && f.relatie.soort !== "m2m" && ids.has(f.relatie.doel) && f.relatie.doel !== k.id);
    const doelen = [...new Set(fk.filter((f) => !f.leeg).map((f) => kort(f.relatie.doel)))];
    return (eigenaarVan.has(k.id) || fk.length === 2) && doelen.length === 2 ? [[kort(k.id), doelen]] : [];
  }));

  // Met aanwijzingen komen er twee diagrammen: het raster (naamD) en de opstelling op betekenis (naamAI).
  // Zo blijft een opstelling die iemand op het eerste diagram met de hand maakte staan (naar-server --behoud).
  const naamAI = `${repo.naam} — logisch gegevensmodel (opstelling AI-stap G)`, matenAI = [];
  // Is er een opstelling op betekenis? Alleen als een plek of rang een klasse uit de repo noemt.
  const kortIds = new Set(klassen.map((k) => kort(k.id)));
  const opBetekenis = (aw.plek || []).some((p) => kortIds.has(p.klasse)) || (aw.rang || []).some((r) => kortIds.has(r.boven) && kortIds.has(r.onder));
  let x = 40, xR = 40;
  for (const [app, lijst] of Map.groupBy(klassen, (k) => k.app || "(buiten de apps)")) {
    const appNaam = app.split(".").pop();
    const enums = lijsten.filter((l) => l.app === app);
    const items = [
      ...lijst.map((k) => ({ soort: "klasse", k, regels: k.velden.filter((v) => !v.relatie).length })),
      ...enums.map((k) => ({ soort: "enum", k, regels: k.waarden?.length || 0 })),
    ];
    const kolommen = Math.max(1, Math.ceil(Math.sqrt(items.length)));
    const hoogVan = (it) => KOPK + Math.max(1, it.regels) * REGEL + 14;
    const plek = new Map(), plekR = new Map();
    let breed, hoogPkg;
    // Met aanwijzingen van de AI-stap: boven en onder op betekenis, daarna opschudden (bouwers/opstelling.mjs).
    const klasseItems = items.filter((it) => it.soort === "klasse");
    // Raakt geen aanwijzing dit package (of staat alles er "terzijde"), dan staan zijn klassen op één rij:
    // elk package krijgt een plek in het tweede diagram, anders houdt het die van het raster en komt het
    // volgende package eroverheen.
    const niveau = aanwijzingen ? niveausVan(klasseItems.map((it) => ({ id: kort(it.k.id), doelen: it.k.velden.filter((v) => v.relatie).map((v) => kort(v.relatie.doel || "")) })), aw, tussenklassen) || (opBetekenis ? new Map(klasseItems.map((it) => [kort(it.k.id), 0])) : null) : null;
    if (niveau) {
      const idVan = (it) => (it.soort === "klasse" ? kort(it.k.id) : `enum:${kort(it.k.id)}`), itemVan = new Map(items.map((it) => [idVan(it), it]));
      const onderste = Math.max(...niveau.values());
      const hier = new Set(klasseItems.map((it) => kort(it.k.id)));
      // Een blad: één relatie, en zelf niet uitdrukkelijk "boven". Het komt naast zijn eigenaar, niet in een rij
      // (een rang die het blad boven zijn eigenaar wil, vervalt: een blad gaat naar de kant).
      const bladeren = alleRanden.flatMap(([p, q]) => [[p, q], [q, p]]).filter(([blad, eig]) => hier.has(blad) && hier.has(eig) && (graad.get(blad) || 0) === 1 && !tussenklassen.has(blad) && (niveau.get(eig) < niveau.get(blad) || awPlek.get(blad)?.plek !== "boven")).map(([id, eigenaar]) => ({ id, eigenaar }));
      const isBlad = new Set(bladeren.map((b) => b.id));
      // Wat geen relaties heeft (technische klasse, keuzelijst) komt daarna op een rij onderaan.
      const losse = items.map(idVan).filter((id) => !(graad.get(id) > 0));
      const isLos = new Set(losse);
      const rijen = rijenUitNiveaus(items.filter((it) => !isBlad.has(idVan(it)) && !isLos.has(idVan(it))), (it) => (it.soort === "klasse" ? niveau.get(kort(it.k.id)) : onderste + 1)).map((rij) => rij.map(idVan));
      // Een spil (veel relaties) krijgt een groter blok: meer ruimte voor haar lijnen.
      const maat = (id) => { const it = itemVan.get(id), extra = Math.max(0, (graad.get(id) || 0) - 3); return { w: B + Math.min(120, 30 * extra), h: hoogVan(it) + Math.min(160, 40 * extra) }; };
      const leeg = { plek: new Map(), randen: [], gangen: [], zuilen: new Map(), rijen: [], breed: 0, hoog: 0 };
      const opLijn = [...tussenklassen].map(([tk, [p, q]]) => [tk, p, q]);
      const metLus = new Set(lijst.filter((k) => k.velden.some((v) => v.relatie && v.relatie.doel === k.id)).map((k) => kort(k.id)));
      // Volgorde van het opschudden: rijen, omhoog, tussenklassen recht tussen hun kanten, en als laatste
      // de bladeren in de ruimte die over is.
      const uit = !rijen.length ? leeg : zetBladeren(zetTussenklassen(schuifOmhoog(schudOp(rijen, {
        // Getekend wordt met ruimte tussen de kolommen voor de labels van de langste relatie in dit package (met een grens).
        maat, TX: 2 * T, TXruim: Math.max(2 * T, Math.min(340, Math.max(0, ...alleRanden.filter(([p, q]) => hier.has(p) && hier.has(q)).map(([p, q]) => ruimteVoor(p, q))))), TY: Math.round(1.3 * T),
        randen: alleRanden.filter(([p, q]) => hier.has(p) && hier.has(q)),
        buiten: alleRanden.flatMap(([p, q]) => (hier.has(p) !== hier.has(q) ? [[hier.has(p) ? p : q, appVolgorde.indexOf(appVanKlasse.get(hier.has(p) ? q : p)) < appVolgorde.indexOf(app) ? "links" : "rechts"]] : [])),
        // Een klasse, haar tussenklasse en de andere kant vormen een eenheid: liefst op één lijn.
        opLijn,
      })), opLijn, metLus), bladeren, maat, { tussenVan: (blad, eigenaar) => Math.max(170, Math.min(420, ruimteVoor(blad, eigenaar))) });
      // Een lijn die door een klasse zou lopen krijgt een route door een gang tussen de rijen.
      const routes = rijen.length ? routesOmBlokken(uit.plek, uit.randen, uit.gangen, uit.zuilen) : new Map();
      if (rijen.length) rechteLijnen(uit.plek, uit.randen, routes, uit.zuilen);
      zetLosse(uit, losse, maat);
      const ox = x + RAND, oy = 40 + KOP + (metLus.size ? 30 : 0); // een lus steekt boven haar blok uit
      // Het eerste en laatste punt van een route liggen op de rand van het blok. Sinds Orthogonal Square
      // (studio 0.58.0) vervalt een knik op of in het element en leidt het canvas het uiteinde af uit de
      // eerste knik ernaast. Daarom schuiven die twee punten een stukje van de rand af, langs hun eigen stuk.
      const vanRand = (p, naar) => { const dx = naar.x - p.x, dy = naar.y - p.y, l = Math.hypot(dx, dy); const s = Math.min(20, l / 2 - 1); return l < 4 ? p : { x: p.x + (dx / l) * s, y: p.y + (dy / l) * s }; };
      for (const [paar, pad] of routes) {
        const los = pad.length < 2 ? pad : [vanRand(pad[0], pad[1]), ...pad.slice(1, -1), vanRand(pad[pad.length - 1], pad[pad.length - 2])];
        lijnWensen.push({ paar, knikken: los.map((p) => ({ x: Math.round(ox + p.x), y: Math.round(oy + p.y) })) });
      }
      for (const [id, r] of uit.plek) {
        plek.set(itemVan.get(id), { px: ox + Math.round(r.x), y: oy + r.y, hoog: r.h, breedBlok: r.w });
        blokVan.set(id, { x: ox + Math.round(r.x), y: oy + r.y, w: r.w, h: r.h });
      }
      breed = Math.round(uit.breed) + 2 * RAND;
      hoogPkg = (metLus.size ? 30 : 0) + KOP + Math.max(uit.hoog, ...[...uit.plek.values()].map((r) => r.y + r.h)) + RAND;
    }
    {
      const rijen = Array.from({ length: Math.ceil(items.length / kolommen) }, (_, i) => items.slice(i * kolommen, (i + 1) * kolommen));
      const breedste = Math.max(...rijen.map((rij) => rij.length));
      let yRij = 40 + KOP;
      for (const rij of rijen) {
        // Een kortere rij staat in het midden onder de breedste.
        const inspring = ((breedste - rij.length) * (B + T)) / 2;
        rij.forEach((it, i) => plekR.set(it, { px: xR + RAND + inspring + i * (B + T), y: yRij, hoog: hoogVan(it), breedBlok: B }));
        yRij += Math.max(...rij.map(hoogVan)) + T;
      }
      var breedR = 2 * RAND + breedste * B + (breedste - 1) * T, hoogR = yRij - T + RAND - 40;
    }
    elementen.push({ sleutel: s(`pkg:${app}`), type: "package", naam: appNaam, diagram: d });
    gegevens.push({ naam: appNaam, type: "package", data: { beschrijving: `Django-app \`${app}\`: ${lijst.length} gegevensklassen.` } });
    items.forEach((it) => {
      const { px, y, hoog, breedBlok } = plekR.get(it), k = it.k;
      // Twee apps kunnen een klasse met dezelfde naam hebben; dan de app erbij.
      const dubbel = klassen.filter((o) => o.naam === k.naam).length > 1 || lijsten.filter((o) => o.naam === k.naam).length > 1;
      const naam = dubbel ? `${k.naam} (${appNaam})` : k.naam;
      k.modelNaam = naam;
      if (it.soort === "klasse") {
        elementen.push({ sleutel: s(k.id), type: "klasse", naam, diagram: d, in: s(`pkg:${app}`), ...(k.abstract ? { eigenschappen: { abstract: true } } : {}),
          velden: k.velden.filter((v) => !v.relatie).map((v) => ({ naam: v.naam, type: v.type + (v.max ? `(${v.max})` : ""), verplicht: v.verplicht })) });
        const schemas = oasSchema(k.id);
        gegevens.push({ naam, type: "klasse", data: { beschrijving: [
          k.meta.naam && k.meta.naam !== k.naam ? `In de code: "${k.meta.naam}".` : "", k.doc,
          `Attributen met uitleg uit de code:\n${k.velden.filter((v) => v.uitleg).map((v) => `- ${v.naam}: ${v.uitleg}`).join("\n") || "- (geen)"}`,
          k.velden.some((v) => v.uniek) ? `Uniek: ${k.velden.filter((v) => v.uniek).map((v) => v.naam).join(", ")}.` : "",
          schemas.length ? `In de API als schema: ${schemas.map((x) => x.naam).join(", ")}.` : "Niet als eigen schema in de API gevonden.",
          k.externeBasis.filter((b) => b !== "django.db.models.Model").length ? `Erft ook van: ${k.externeBasis.filter((b) => b !== "django.db.models.Model").join(", ")} (bibliotheek; velden daaruit staan hier niet).` : "",
          bronRegel(k),
          awNadruk.has(kort(k.id)) ? `Hoofdzaak van het domein (afgeleid, ${awBron}): ${awNadruk.get(kort(k.id))}` : "",
          awPlek.has(kort(k.id)) ? `Plek in het diagram: ${awPlek.get(kort(k.id)).plek} (afgeleid, ${awBron}): ${awPlek.get(kort(k.id)).reden}` : "",
        ].filter(Boolean).join("\n\n") } });
        for (const sc of schemas) verbanden.push({ van: { profiel: OAS, id: `${sc.api}__${sc.naam}` }, naar: { profiel: UML, naam, type: "klasse" }, soort: "komt voort uit" });
      } else {
        elementen.push({ sleutel: s(k.id), type: "enumeratie", naam, diagram: d, in: s(`pkg:${app}`), velden: (k.waarden || []).map((w) => ({ naam: typeof w.waarde === "string" ? w.waarde : w.naam })) });
        gegevens.push({ naam, type: "enumeratie", data: { beschrijving: `Keuzelijst in de code.\n\n${bronRegel(k)}` } });
      }
      posities.push({ diagram: d, element: s(k.id), x: px, y });
      maten.push({ naam, type: it.soort === "klasse" ? "klasse" : "enumeratie", x: px, y, w: breedBlok, h: hoog });
      if (niveau) { const p = plek.get(it); matenAI.push({ naam, type: it.soort === "klasse" ? "klasse" : "enumeratie", x: p.px, y: p.y, w: p.breedBlok, h: p.hoog }); }
    });
    posities.push({ diagram: d, element: s(`pkg:${app}`), x: xR, y: 40 });
    maten.push({ naam: appNaam, type: "package", x: xR, y: 40, w: breedR, h: hoogR });
    xR += breedR + 60;
    if (niveau) { matenAI.push({ naam: appNaam, type: "package", x, y: 40, w: breed, h: hoogPkg }); // Tussen twee packages is ruimte voor de labels van een relatie die ertussen loopt (de blokken staan RAND van de rand).
      const naarBuiten = Math.max(0, ...alleRanden.filter(([p, q]) => (appVanKlasse.get(p) === app) !== (appVanKlasse.get(q) === app)).map(([p, q]) => ruimteVoor(p, q)));
      x += breed + Math.max(60, Math.min(340, naarBuiten) - 2 * RAND); }
  }
  // Een relatie tussen twee packages: zonder route tekent het canvas haar van midden naar midden, dwars door
  // wat ertussen staat. Hier krijgt ze een route: recht als de twee blokken een vrije hoogte delen, anders
  // de kortste haakse weg om de blokken heen.
  for (const [p, q] of alleRanden) {
    const route = routeTussenPackages(blokVan, p, q, appVanKlasse.get(p) === appVanKlasse.get(q) ? null : matenAI.filter((m) => m.type === "package"));
    if (route) lijnWensen.push({ paar: `${p}|${q}`, knikken: route.map((pt) => ({ x: Math.round(pt.x), y: Math.round(pt.y) })) });
  }
  // Koppelklasse → de klasse die haar als `through` noemt (de eigenaar van de koppeling).
  const doorTussenklasse = new Set(klassen.flatMap((k) => k.velden.filter((v) => v.relatie?.via).map((v) => `${k.id}|${v.naam}`)));
  for (const k of klassen) {
    for (const v of k.velden.filter((f) => f.relatie)) {
      const r = v.relatie;
      if (!ids.has(r.doel)) { feiten.meld("gegevensmodel", `${k.naam}.${v.naam} verwijst naar ${kort(r.doel || "?")}, dat niet in de repo is gevonden; niet getekend.`, { bestand: k.bron.bestand, regel: v.regel }); continue; }
      if (doorTussenklasse.has(`${k.id}|${v.naam}`)) continue; // de tussenklasse staat zelf in het model, met haar eigen relaties
      const veel = r.soort === "m2m";
      const eigenschappen = {
        doelRolNaam: v.naam, doelKardinaliteit: veel ? "*" : v.leeg ? "0..1" : "1", doelNavigeerbaar: "ja",
        bronKardinaliteit: r.soort === "o2o" ? "0..1" : "*", ...(r.terug && r.terug !== "+" ? { bronRolNaam: r.terug } : {}),
      };
      // Wat de AI-stap over deze relatie zei (al getoetst): een naam, en soms aggregatie of compositie.
      const a = awRelatie.get(`${kort(k.id)}|${v.naam}`);
      const awTekst = a ? `\n\nAfgeleid (${awBron}): ${[a.naam || a.naamTerug ? `naam "${[a.naam, a.naamTerug].filter(Boolean).join(" / ")}"` : "", a.soort === "aggregatie" || a.soort === "compositie" ? `${a.soort}, het geheel is ${a.geheel}` : ""].filter(Boolean).join("; ")}. ${a.reden}${a.citaat ? ` Citaat: "${a.citaat}".` : ""}` : "";
      // Een verwijzing naar de eigen klasse neemt de plantoets niet aan; die gaat er daarna als operatie bij.
      if (r.doel === k.id) zelf.push({ type: "associatie", sleutel: v.naam, naam: a?.naam || "", bron: { naam: k.modelNaam, type: "klasse" }, doel: { naam: k.modelNaam, type: "klasse" }, data: { ...eigenschappen, beschrijving: relatieTekst(k, v) + awTekst } });
      else if (isDeelVan(k, v, eigenaarVan)) {
        // Compositie: de bron is het geheel (de ruit), dus de uiteinden wisselen om.
        connectoren.push({ type: "compositie", bron: s(r.doel), doel: s(k.id), eigenschappen: {
          bronRolNaam: v.naam, bronKardinaliteit: v.leeg ? "0..1" : "1", doelKardinaliteit: r.soort === "o2o" ? "0..1" : "*", ...(r.terug && r.terug !== "+" ? { doelRolNaam: r.terug } : {}),
        } });
        teksten.push({ type: "compositie", bron: r.doel, doel: k.id, naam: a?.naam, tekst: `${relatieTekst(k, v)}${awTekst}\n\nCompositie afgeleid (vast): verdwijnt het doel, dan verdwijnt deze klasse mee (CASCADE), ${eigenaarVan.has(k.id) ? "en het geheel is de klasse die deze koppelklasse als `through` van een veel-op-veel-veld noemt" : "het is de enige zulke verwijzing van de klasse en het doel is geen typering"}. Een aanname over de bedoeling; controleer haar.` });
      } else if (a && (a.soort === "aggregatie" || a.soort === "compositie")) {
        // De AI wijst een geheel aan, met een feit als reden. De bron van de relatie is het geheel (de ruit).
        const deelIsK = a.geheel !== kort(k.id);
        connectoren.push(deelIsK
          ? { type: a.soort, bron: s(r.doel), doel: s(k.id), eigenschappen: { bronRolNaam: v.naam, bronKardinaliteit: veel ? "*" : v.leeg ? "0..1" : "1", doelKardinaliteit: r.soort === "o2o" ? "0..1" : "*", ...(r.terug && r.terug !== "+" ? { doelRolNaam: r.terug } : {}) } }
          : { type: a.soort, bron: s(k.id), doel: s(r.doel), eigenschappen: { doelRolNaam: v.naam, doelKardinaliteit: eigenschappen.doelKardinaliteit, bronKardinaliteit: eigenschappen.bronKardinaliteit, ...(eigenschappen.bronRolNaam ? { bronRolNaam: eigenschappen.bronRolNaam } : {}) } });
        teksten.push({ type: a.soort, bron: deelIsK ? r.doel : k.id, doel: deelIsK ? k.id : r.doel, naam: deelIsK ? a.naam : a.naamTerug, tekst: relatieTekst(k, v) + awTekst });
      } else {
        connectoren.push({ type: "associatie", bron: s(k.id), doel: s(r.doel), eigenschappen });
        teksten.push({ type: "associatie", bron: k.id, doel: r.doel, naam: a?.naam, tekst: relatieTekst(k, v) + awTekst });
      }
    }
    for (const ouder of k.erftVan.filter((o) => ids.has(o))) connectoren.push({ type: "generalisatie", bron: s(k.id), doel: s(ouder) });
  }
  // Geheel en deel zoals EA (puur-uml 2.0.0, 07-12): het deel is de bron, het geheel het doel, de ruit aan
  // het doel. Hierboven staat het geheel nog als bron; hier draait elke aggregatie en compositie om, met
  // de gegevens per uiteinde. De naam leest van bron naar doel, dus van deel naar geheel.
  const wissel = (e = {}) => Object.fromEntries(Object.entries(e).map(([k, v]) => [/^bron[A-Z]/.test(k) ? `doel${k.slice(4)}` : /^doel[A-Z]/.test(k) ? `bron${k.slice(4)}` : k, v]));
  const geheelDeel = (t) => t === "aggregatie" || t === "compositie";
  for (const c of connectoren) if (geheelDeel(c.type)) Object.assign(c, { bron: c.doel, doel: c.bron, eigenschappen: wissel(c.eigenschappen) });
  for (const t of teksten) if (geheelDeel(t.type)) Object.assign(t, { bron: t.doel, doel: t.bron });
  await project.plan("", { uitleg: "Logisch gegevensmodel uit de ORM-klassen.", diagrammen: [{ sleutel: d, taal: UML, naam: naamD, map }], elementen, connectoren, posities });
  await project.zetGegevens(UML, gegevens);
  await project.zetMaten(UML, naamD, maten);
  await project.voegRelatiesToe(UML, zelf);
  // Knikpunten: de routes om klassen heen, en een kleine lus voor een relatie naar zichzelf.
  if (blokVan.size) {
    // Het tweede diagram: dezelfde elementen, met de opstelling op betekenis (een plan kan geen bestaande
    // elementen op een nieuw diagram zetten, dus een kopie van het eerste).
    await project.kopieerDiagram(UML, naamD, naamAI);
    await project.zetMaten(UML, naamAI, matenAI);
    const kortVanNaam = new Map(klassen.map((k) => [k.modelNaam, kort(k.id)]));
    await project.zetLijnen(UML, naamAI, (el) => {
      const lijnen = {}, lussen = new Map();
      for (const e of Object.values(el)) {
        if (!e.source || !e.target || e.elementType === "bevat") continue;
        const a = kortVanNaam.get(el[e.source]?.naam), b = kortVanNaam.get(el[e.target]?.naam);
        if (!a || !b) continue;
        if (a === b) {
          if (!blokVan.has(a)) continue;
          const nr = lussen.get(a) || 0;
          lussen.set(a, nr + 1);
          lijnen[e.id] = { vorm: "hoekig", knikken: lusKnikken(blokVan.get(a), nr).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })) };
          continue;
        }
        const w = lijnWensen.find((x) => x.paar === `${a}|${b}` || x.paar === `${b}|${a}`);
        if (w) lijnen[e.id] = { vorm: "hoekig", knikken: w.paar === `${a}|${b}` ? w.knikken : [...w.knikken].reverse() };
      }
      return lijnen;
    });
  }
  await project.zetRelatieTeksten(UML, teksten.map((t) => ({ ...t, bron: feiten.knopen.get(t.bron).modelNaam, doel: feiten.knopen.get(t.doel).modelNaam })));
  // Kruisverband: het API-schema komt voort uit de klasse (serializer → model in de code, en de
  // naam van het schema is de naam van de serializer zonder "Serializer").
  return { verbanden: await project.voegVerbandenToe(verbanden) };
}
