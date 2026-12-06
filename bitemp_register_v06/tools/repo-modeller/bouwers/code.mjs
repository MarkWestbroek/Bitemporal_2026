// code.mjs — wat uit de code is herkend, als modellen:
//   map 3 Structuur              apps en hun onderdelen, wie wie gebruikt        (ArchiMate)
//   map 6 Mechanismen            de mechanismen uit de catalogus, per groep      (ArchiMate)
//   map 8 Logisch gegevensmodel  de gegevensklassen met attributen en relaties   (Puur UML)
// Alles vast: de feiten komen van lezers/python.mjs en de herkenners. Omschrijvingen en een
// indeling op een hoger niveau zijn werk voor de AI-stappen.
import { bronTekst } from "../lib/feiten.mjs";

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

// ── map 8: logisch gegevensmodel ────────────────────────────────────────────
export async function bouwGegevensmodel(project, feiten, map) {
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

  let x = 40;
  for (const [app, lijst] of Map.groupBy(klassen, (k) => k.app || "(buiten de apps)")) {
    const appNaam = app.split(".").pop();
    const enums = lijsten.filter((l) => l.app === app);
    const items = [
      ...lijst.map((k) => ({ soort: "klasse", k, regels: k.velden.filter((v) => !v.relatie).length })),
      ...enums.map((k) => ({ soort: "enum", k, regels: k.waarden?.length || 0 })),
    ];
    const kolommen = Math.max(1, Math.ceil(Math.sqrt(items.length)));
    elementen.push({ sleutel: s(`pkg:${app}`), type: "package", naam: appNaam, diagram: d });
    gegevens.push({ naam: appNaam, type: "package", data: { beschrijving: `Django-app \`${app}\`: ${lijst.length} gegevensklassen.` } });
    let y = 40 + KOP, rijHoog = 0, breedste = 0;
    items.forEach((it, i) => {
      const kol = i % kolommen;
      if (kol === 0 && i) { y += rijHoog + T; rijHoog = 0; }
      const hoog = KOPK + Math.max(1, it.regels) * REGEL + 14;
      rijHoog = Math.max(rijHoog, hoog);
      breedste = Math.max(breedste, kol + 1);
      const px = x + RAND + kol * (B + T), k = it.k;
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
        ].filter(Boolean).join("\n\n") } });
        for (const sc of schemas) verbanden.push({ van: { profiel: OAS, id: `${sc.api}__${sc.naam}` }, naar: { profiel: UML, naam, type: "klasse" }, soort: "komt voort uit" });
      } else {
        elementen.push({ sleutel: s(k.id), type: "enumeratie", naam, diagram: d, in: s(`pkg:${app}`), velden: (k.waarden || []).map((w) => ({ naam: typeof w.waarde === "string" ? w.waarde : w.naam })) });
        gegevens.push({ naam, type: "enumeratie", data: { beschrijving: `Keuzelijst in de code.\n\n${bronRegel(k)}` } });
      }
      posities.push({ diagram: d, element: s(k.id), x: px, y });
      maten.push({ naam, type: it.soort === "klasse" ? "klasse" : "enumeratie", x: px, y, w: B, h: hoog });
    });
    const breed = 2 * RAND + breedste * B + (breedste - 1) * T;
    posities.push({ diagram: d, element: s(`pkg:${app}`), x, y: 40 });
    maten.push({ naam: appNaam, type: "package", x, y: 40, w: breed, h: y + rijHoog + RAND - 40 });
    x += breed + 60;
  }
  // Koppelklasse → de klasse die haar als `through` noemt (de eigenaar van de koppeling).
  const eigenaarVan = new Map(klassen.flatMap((k) => k.velden.filter((v) => v.relatie?.via).map((v) => [klassen.find((o) => o.id === v.relatie.via || o.naam === String(v.relatie.via).split(".").pop())?.id, k.id])).filter(([id]) => id));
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
      // Een verwijzing naar de eigen klasse neemt de plantoets niet aan; die gaat er daarna als operatie bij.
      if (r.doel === k.id) zelf.push({ type: "associatie", sleutel: v.naam, bron: { naam: k.modelNaam, type: "klasse" }, doel: { naam: k.modelNaam, type: "klasse" }, data: { ...eigenschappen, beschrijving: relatieTekst(k, v) } });
      else if (isDeelVan(k, v, eigenaarVan)) {
        // Compositie: de bron is het geheel (de ruit), dus de uiteinden wisselen om.
        connectoren.push({ type: "compositie", bron: s(r.doel), doel: s(k.id), eigenschappen: {
          bronRolNaam: v.naam, bronKardinaliteit: v.leeg ? "0..1" : "1", doelKardinaliteit: r.soort === "o2o" ? "0..1" : "*", ...(r.terug && r.terug !== "+" ? { doelRolNaam: r.terug } : {}),
        } });
        teksten.push({ type: "compositie", bron: r.doel, doel: k.id, tekst: `${relatieTekst(k, v)}\n\nCompositie afgeleid (vast): verdwijnt het doel, dan verdwijnt deze klasse mee (CASCADE), ${eigenaarVan.has(k.id) ? "en het geheel is de klasse die deze koppelklasse als `through` van een veel-op-veel-veld noemt" : "het is de enige zulke verwijzing van de klasse en het doel is geen typering"}. Een aanname over de bedoeling; controleer haar.` });
      } else {
        connectoren.push({ type: "associatie", bron: s(k.id), doel: s(r.doel), eigenschappen });
        teksten.push({ type: "associatie", bron: k.id, doel: r.doel, tekst: relatieTekst(k, v) });
      }
    }
    for (const ouder of k.erftVan.filter((o) => ids.has(o))) connectoren.push({ type: "generalisatie", bron: s(k.id), doel: s(ouder) });
  }
  await project.plan("", { uitleg: "Logisch gegevensmodel uit de ORM-klassen.", diagrammen: [{ sleutel: d, taal: UML, naam: naamD, map }], elementen, connectoren, posities });
  await project.zetGegevens(UML, gegevens);
  await project.zetMaten(UML, naamD, maten);
  await project.voegRelatiesToe(UML, zelf);
  await project.zetRelatieTeksten(UML, teksten.map((t) => ({ ...t, bron: feiten.knopen.get(t.bron).modelNaam, doel: feiten.knopen.get(t.doel).modelNaam })));
  // Kruisverband: het API-schema komt voort uit de klasse (serializer → model in de code, en de
  // naam van het schema is de naam van de serializer zonder "Serializer").
  return { verbanden: await project.voegVerbandenToe(verbanden) };
}
