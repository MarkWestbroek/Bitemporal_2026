// cpp.mjs (bouwer) — de C++-feiten als modellen (plan "C++ als UML", stap 5), in drie submappen van
// "3 Structuur":
//   Klassen      per namespace een package; klassendiagrammen per overervingsboom     (Puur UML)
//   Componenten  bouweenheden met wie wie gebruikt; per moduletype een component met poorten op de
//                rand en controls, en zijn wasm-module als artifact met pin             (Component & deployment)
//   Uitrol       borden uit platformio.ini met de firmware; de uitvoeromgeving van de wasm
// Alles vast: de feiten komen van lezers/cpp.mjs en herkenners/cpp.mjs. Wat een plan niet kan
// (een poort op de rand, vlaggen op een veld) gaat er daarna als operatie bij.
import { bronTekst } from "../lib/feiten.mjs";
import { lagenVan } from "./code.mjs";
import { routeTussenPackages } from "./opstelling.mjs";

const UML = "puurUml05", CD = "componentDeployment05";
const PER_DIAGRAM = 24; // hooguit zoveel klassen of componenten op één plaat (MAX_LEESBAAR is 30)
const s = (id) => String(id).replace(/[^A-Za-z0-9]/g, "_");
const bron = (b) => `Bron: ${bronTekst(b)} (vast, uitgelezen).`;
const ZICHT = { public: "Public", private: "Private", protected: "Protected" };

/**
 * Boomstijl voor de lijnen van een diagram (zoals de Studio, diagramcore/model/lijnvorm.js `boomLijn`):
 * de ouder boven, één gedeelde stam naar de kinderen. `kies(relatie, bron, doel)` geeft "doel" als de
 * ouder het doel is (generalisatie: kind → ouder), "bron" als de ouder de bron is («use» van boven naar
 * onder), of null. Alleen relaties waarvan beide kanten op het diagram staan, en de ouder echt hoger.
 */
export async function zetBoomLijnen(project, profiel, titels, kies) {
  const proj = await project.lees();
  const m = proj.profielen[profiel];
  const zet = {};
  for (const titel of titels) {
    const d = Object.values(m?.diagrams || {}).find((x) => x.naam === titel);
    if (!d) continue;
    const plek = new Map(d.nodes.map((n) => [n.elementId, n.position || { x: 0, y: 0 }]));
    const lijnen = { ...(d.lijnen || {}) };
    let n = 0;
    for (const e of Object.values(m.elements)) {
      if (!e.source || !plek.has(e.source) || !plek.has(e.target)) continue;
      const ouder = kies(e, m.elements[e.source], m.elements[e.target]);
      if (!ouder) continue;
      const [o, k] = ouder === "doel" ? [e.target, e.source] : [e.source, e.target];
      if (!(plek.get(o).y < plek.get(k).y)) continue; // alleen als de ouder echt boven staat
      lijnen[e.id] = ouder === "doel"
        ? { vorm: "boom", knikken: [], sourceHandle: "source-top", targetHandle: "target-bottom", boomOuder: "doel" }
        : { vorm: "boom", knikken: [], sourceHandle: "source-bottom", targetHandle: "target-top", boomOuder: null };
      n += 1;
    }
    if (n) zet[d.id] = { ...d, lijnen };
  }
  if (Object.keys(zet).length) await project.voegOpsToe([{ store: `model:${profiel}`, op: "patchDiagrammen", args: [{ zet, wis: [] }] }]);
  return Object.keys(zet).length;
}

/**
 * Lijnen om blokken heen (13-12): voor de gekozen relaties op de genoemde diagrammen een haakse route die
 * geen blok doorkruist (de router van het gegevensmodel, opstelling.mjs `routeTussenPackages`). Een blok
 * dat een uiteinde bevat (een groep) is voor die lijn geen hindernis; randelementen (poorten) tellen niet.
 * Een lijn die al een vorm heeft (een boom, of met de hand) blijft. `kies(relatie)` → true of false.
 */
const BANEN = [24, 48, 36, 60, 30, 54, 42, 66, 72];
export async function zetRoutes(project, profiel, titels, kies) {
  const proj = await project.lees();
  const m = proj.profielen[profiel];
  const zet = {};
  let routes = 0;
  for (const titel of titels) {
    const d = Object.values(m?.diagrams || {}).find((x) => x.naam === titel);
    if (!d) continue;
    const rect = new Map();
    for (const n of d.nodes) {
      const e = m.elements[n.elementId];
      if (!e || e.source || e.data?.randVan || !n.size) continue;
      rect.set(n.elementId, { x: n.position.x, y: n.position.y, w: n.size.width, h: n.size.height });
    }
    const bevat = (a, b) => a !== b && a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;
    const lijnen = { ...(d.lijnen || {}) };
    let n = 0;
    for (const e of Object.values(m.elements)) {
      if (!e.source || !rect.has(e.source) || !rect.has(e.target) || e.source === e.target || lijnen[e.id] || !kies(e)) continue;
      const ra = rect.get(e.source), rb = rect.get(e.target);
      const blokken = new Map([...rect].filter(([, r]) => !bevat(r, ra) && !bevat(r, rb)));
      // Elke lijn een eigen baan in de gangen (24..72 van de blokken), zodat lijnen niet samenvallen.
      const route = routeTussenPackages(blokken, e.source, e.target, [], { GANG: BANEN[n % BANEN.length] });
      if (!route) continue;
      lijnen[e.id] = { vorm: "hoekig", knikken: route.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })) };
      n += 1;
    }
    if (n) { zet[d.id] = { ...d, lijnen }; routes += n; }
  }
  if (Object.keys(zet).length) await project.voegOpsToe([{ store: `model:${profiel}`, op: "patchDiagrammen", args: [{ zet, wis: [] }] }]);
  return routes;
}

/** Past een naam op een patroon met * (`mb::*`)? */
const past = (patronen, naam) => !patronen?.length || patronen.some((p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`).test(naam || ""));

/** Bladen van de bomen in een lijst: per element de breedte (aantal bladeren) onder zich. */
function boomOpstelling(ids, ouderVan, maat, { TX = 60, TY = 90, X0 = 40, Y0 = 60 } = {}) {
  const set = new Set(ids);
  const kinderen = new Map(ids.map((i) => [i, []]));
  const wortels = [];
  for (const i of ids) { const o = ouderVan(i); if (o && set.has(o) && o !== i) kinderen.get(o).push(i); else wortels.push(i); }
  const breedte = new Map();
  const meet = (i, pad = new Set()) => {
    if (pad.has(i)) return maat(i).w;
    pad.add(i);
    const k = kinderen.get(i);
    const b = k.length ? Math.max(maat(i).w, k.reduce((n, c) => n + meet(c, pad), 0) + TX * (k.length - 1)) : maat(i).w;
    breedte.set(i, b);
    return b;
  };
  // diepte → hoogste blok op die diepte, zodat een rij onder de vorige begint
  const diepte = new Map(), rijHoog = [];
  const peil = (i, d) => { diepte.set(i, d); rijHoog[d] = Math.max(rijHoog[d] || 0, maat(i).h); for (const c of kinderen.get(i)) peil(c, d + 1); };
  // wortels zonder kinderen (losse klassen) achteraan, in een eigen rij onder de bomen
  const bomen = wortels.filter((w) => kinderen.get(w).length), los = wortels.filter((w) => !kinderen.get(w).length);
  bomen.forEach((w) => { meet(w); peil(w, 0); });
  const yVan = (d) => Y0 + rijHoog.slice(0, d).reduce((n, h) => n + h + TY, 0);
  const plek = new Map();
  const zet = (i, x) => {
    const b = breedte.get(i), m = maat(i);
    plek.set(i, { x: Math.round(x + (b - m.w) / 2), y: yVan(diepte.get(i)), ...m });
    let cx = x + (b - (kinderen.get(i).reduce((n, c) => n + breedte.get(c), 0) + TX * (kinderen.get(i).length - 1))) / 2;
    for (const c of kinderen.get(i)) { zet(c, cx); cx += breedte.get(c) + TX; }
  };
  let x = X0;
  for (const w of bomen) { zet(w, x); x += breedte.get(w) + 2 * TX; }
  // Zonder bomen (of naast smalle bomen) een liggend blok: ongeveer twee keer zo breed als hoog
  // (Mark 06-12: een scherm is breder dan hoog).
  const oppervlak = los.reduce((n, i) => n + (maat(i).w + TX) * (maat(i).h + TY), 0);
  const breedBomen = Math.max(x - 2 * TX, X0 + 600, X0 + Math.sqrt(2 * oppervlak));
  let y = bomen.length ? yVan(rijHoog.length) : Y0, lx = X0, rij = 0;
  for (const i of los) {
    const m = maat(i);
    if (lx > X0 && lx + m.w > breedBomen) { lx = X0; y += rij + TY; rij = 0; }
    plek.set(i, { x: lx, y, ...m });
    lx += m.w + TX; rij = Math.max(rij, m.h);
  }
  return plek;
}

/**
 * Opstelling op betekenis voor een klassendiagram (modelleerstijl, plan repo modeller §15.6):
 *   14 de overervingsboom: basis boven, afstammelingen eronder (boomOpstelling);
 *   15 wat bij een klasse uit de boom hoort ernaast: wie haar gebruikt links, wat zij gebruikt rechts;
 *   16 geneste typen (en enums) direct onder hun eigenaar;
 *   17 een klasse zonder relaties naar de hoek rechtsboven.
 * `partnerVan(id)` → {id, kant: "links" | "rechts" | "onder"} of null. Zonder boom op de plaat: groepjes in een
 * liggend raster (rasterMetPartners).
 */
export function opstellingOpBetekenis(ids, ouderVan, maat, partnerVan, { TX = 60, TY = 90, X0 = 40, Y0 = 40 } = {}) {
  const set = new Set(ids);
  const inBoom = new Set(ids.filter((i) => (ouderVan(i) && set.has(ouderVan(i))) || ids.some((j) => j !== i && ouderVan(j) === i)));
  if (!inBoom.size) return rasterMetPartners(ids, maat, partnerVan, { TX, TY, X0, Y0 });
  const plek = boomOpstelling([...inBoom], ouderVan, maat, { TX, TY, X0, Y0 });
  const rest = ids.filter((i) => !inBoom.has(i));
  // Onder een eigenaar met afstammelingen loopt de stam: dan rechts ernaast (zoals PortKind naast Module).
  const kantVan = (i) => {
    const p = partnerVan(i);
    return p?.kant === "onder" && ids.some((j) => j !== p.id && inBoom.has(j) && ouderVan(j) === p.id) ? { ...p, kant: "rechts" } : p;
  };
  const hoek = plaatsBijPartners(plek, rest, maat, kantVan, TX);
  // de hoek rechtsboven, onder elkaar
  let hx = Math.max(...[...plek.values()].map((b) => b.x + b.w)) + 2 * TX, hy = Y0;
  for (const i of hoek) { const m = maat(i); plek.set(i, { x: hx, y: hy, ...m }); hy += m.h + 40; }
  schuifBinnen(plek, X0, -Infinity);
  return plek;
}

/**
 * Zet elk element uit `rest` naast zijn partner zodra die een plek heeft (in rondes: zo komen ook
 * partners van partners goed). Wat geen geplaatste partner vindt, komt terug.
 */
function plaatsBijPartners(plek, rest, maat, partnerVan, TX, { stapel = false } = {}) {
  rest = [...rest];
  const overlapt = (a) => [...plek.values()].some((b) => a.x < b.x + b.w + 20 && b.x < a.x + a.w + 20 && a.y < b.y + b.h + 20 && b.y < a.y + a.h + 20);
  for (let ronde = 0, gezet = true; gezet && rest.length && ronde < 6; ronde++) {
    gezet = false;
    for (const i of [...rest]) {
      const p = partnerVan(i), doel = p && plek.get(p.id);
      if (!doel) continue;
      const m = maat(i);
      let x = p.kant === "links" ? doel.x - m.w - TX : p.kant === "rechts" ? doel.x + doel.w + TX : doel.x;
      let y = p.kant === "onder" ? doel.y + doel.h + 40 : doel.y;
      for (let n = 0; n < 200 && overlapt({ x, y, ...m }); n++) {
        // stapel: naast elkaar bezet → eronder in dezelfde kolom (geen trap)
        if (p.kant === "onder" || stapel) y += 30; else if (n % 2) x += p.kant === "links" ? -30 : 30; else y += 30;
      }
      plek.set(i, { x: Math.round(x), y: Math.round(y), ...m });
      rest.splice(rest.indexOf(i), 1);
      gezet = true;
    }
  }
  return rest;
}

/** Schuift alles zo dat niets links van x0 (of boven y0) valt. */
function schuifBinnen(plek, x0, y0) {
  const minX = Math.min(...[...plek.values()].map((b) => b.x)), minY = Math.min(...[...plek.values()].map((b) => b.y));
  for (const b of plek.values()) { if (minX < x0) b.x += x0 - minX; if (minY < y0) b.y += y0 - minY; }
}

/**
 * Een plaat zonder overerving: eerst groepjes van klassen die bij elkaar horen (een klasse met wat
 * zij gebruikt en wie haar gebruikt, regel 15; geneste typen eronder, regel 16), elk groepje rond
 * een anker opgesteld; dan de groepjes liggend in rijen, de grootste eerst. Losse klassen achteraan.
 */
export function rasterMetPartners(ids, maat, partnerVan, { TX = 60, TY = 90, X0 = 40, Y0 = 40 } = {}) {
  const set = new Set(ids);
  const partner = (i) => { const p = partnerVan(i); return p && set.has(p.id) && p.id !== i ? p : null; };
  // groepjes: samenhangende delen van de partnergraaf
  const wortel = new Map(ids.map((i) => [i, i]));
  const vind = (i) => (wortel.get(i) === i ? i : (wortel.set(i, vind(wortel.get(i))), wortel.get(i)));
  for (const i of ids) { const p = partner(i); if (p) wortel.set(vind(i), vind(p.id)); }
  const groepjes = [...Map.groupBy(ids, vind).values()];
  const blokken = groepjes.map((leden) => {
    // anker: wie zelf geen partner heeft (in een kring: wie het vaakst partner is)
    const vaak = (i) => leden.filter((j) => partner(j)?.id === i).length;
    const anker = leden.find((i) => !partner(i)) ?? [...leden].sort((a, b) => vaak(b) - vaak(a))[0];
    const plek = new Map([[anker, { x: 0, y: 0, ...maat(anker) }]]);
    const over = plaatsBijPartners(plek, leden.filter((i) => i !== anker), maat, partner, TX, { stapel: true });
    let y = Math.max(...[...plek.values()].map((b) => b.y + b.h)) + 40;
    for (const i of over) { const m = maat(i); plek.set(i, { x: 0, y, ...m }); y += m.h + 40; }
    schuifBinnen(plek, 0, 0);
    const w = Math.max(...[...plek.values()].map((b) => b.x + b.w)), h = Math.max(...[...plek.values()].map((b) => b.y + b.h));
    return { leden, plek, w, h };
  });
  blokken.sort((a, b) => b.leden.length - a.leden.length);
  // liggend: ongeveer twee keer zo breed als hoog (Mark 06-12)
  const oppervlak = blokken.reduce((n, b) => n + (b.w + 2 * TX) * (b.h + TY), 0);
  const breed = Math.max(X0 + 600, X0 + Math.sqrt(2 * oppervlak));
  const plek = new Map();
  let x = X0, y = Y0, rij = 0;
  for (const b of blokken) {
    if (x > X0 && x + b.w > breed) { x = X0; y += rij + TY; rij = 0; }
    for (const [i, p] of b.plek) plek.set(i, { ...p, x: p.x + x, y: p.y + y });
    x += b.w + 2 * TX; rij = Math.max(rij, b.h); // tussen groepjes meer ruimte dan binnen een groepje
  }
  return plek;
}

/** Verdeelt een lijst bomen (elk een lijst ids, wortel eerst) over platen van hooguit `max`. */
function verdeel(bomen, max, isBoom = (b) => b.length > 1) {
  const platen = [];
  for (const boom of [...bomen].sort((a, b) => Number(isBoom(b)) - Number(isBoom(a)) || b.length - a.length)) {
    if (boom.length > max) { for (let i = 0; i < boom.length; i += max) platen.push({ ids: boom.slice(i, i + max), boom: boom[0], deel: i / max + 1 }); continue; }
    // Een groepje zonder overerving (een klasse met haar enums) mag bij de overige klassen.
    const plaat = !isBoom(boom) && platen.find((p) => p.ids.length + boom.length <= max && !p.boom);
    if (plaat) plaat.ids.push(...boom);
    else platen.push({ ids: [...boom], boom: isBoom(boom) ? boom[0] : null });
  }
  return platen;
}

/**
 * @param {*} project
 * @param {*} feiten
 * @param {*} cpp - lezers/cpp.mjs
 * @param {*} herkend - herkenners/cpp.mjs (moduletypen, catalogus)
 * @param {{mapOuder: string}} opties
 */
export async function bouwCpp(project, feiten, cpp, herkend, { mapOuder = "3 Structuur", repo }) {
  if (!cpp) return null;
  // De map van een diagram in een plan is een submap van de map waarin het plan draait; die ontstaat vanzelf.
  const telling = {};
  telling.klassen = await bouwKlassen(project, feiten, cpp, herkend, { ouder: mapOuder, map: "Klassen" });
  telling.componenten = await bouwComponenten(project, feiten, cpp, herkend, { ouder: mapOuder, map: "Componenten" }, repo);
  telling.uitrol = await bouwUitrol(project, feiten, cpp, herkend, { ouder: mapOuder, map: "Uitrol" }, repo);
  // Kruisverband: de klasse realiseert het moduletype (alleen als de klasse in de klassendiagrammen staat).
  const naam = telling.klassen?.naam;
  if (naam) {
    const verbanden = feiten.soort("moduletype").map((m) => {
      const d = cpp.klassen.get(m.klasse.replace(/^cppKlasse:/, ""));
      const n = d && naam.get(d.sleutel);
      const t = d && ({ interface: "interface", datatype: "datatype" })[feiten.knopen.get(m.klasse)?.rol] || "klasse";
      return n ? { van: { profiel: UML, naam: n, type: t }, naar: { profiel: CD, naam: m.typeId || m.naam, type: "component" }, soort: "realiseert" } : null;
    }).filter(Boolean);
    telling.kruisverbanden = await project.voegVerbandenToe(verbanden);
    delete telling.klassen.naam;
  }
  return telling;
}

// ── Klassen ──────────────────────────────────────────────────────────────────────────────────
async function bouwKlassen(project, feiten, cpp, herkend, { ouder, map }) {
  const { klassen, isExtern, isTest } = cpp;
  const patronen = herkend?.structuur?.namespaces || null;
  const gekozen = [...klassen.values()].filter((d) => !isExtern(d.bestand) && !isTest(d.bestand) && past(patronen, d.ns || "(geen)"));
  if (!gekozen.length) return { klassen: 0, diagrammen: 0 };
  const opSleutel = new Map(gekozen.map((d) => [d.sleutel, d]));
  // Een naam per klasse die uniek is in de taal: kaal, anders met namespace, anders met eenheid.
  const naam = new Map();
  const tel = (f) => { const m = new Map(); for (const d of gekozen) m.set(f(d), (m.get(f(d)) || 0) + 1); return m; };
  const kaalTel = tel((d) => (d.binnen ? `${d.binnen}::${d.naam}` : d.naam)), volTel = tel((d) => d.vol);
  for (const d of gekozen) {
    const kort = d.binnen ? `${d.binnen}::${d.naam}` : d.naam;
    naam.set(d.sleutel, kaalTel.get(kort) === 1 ? kort : volTel.get(d.vol) === 1 ? d.vol : `${d.vol} (${(d.eenheid || "repo").split("/").pop()})`);
  }
  const knoop = (d) => feiten.knopen.get(`cppKlasse:${d.sleutel}`) || {};
  const typeVan = (d) => ({ interface: "interface", datatype: "datatype" })[knoop(d).rol] || "klasse";
  const ouderVan = (sleutel) => feiten.vanuit(`cppKlasse:${sleutel}`, "erft").map((v) => v.naar.replace(/^cppKlasse:/, "")).find((o) => opSleutel.has(o)) || null;
  const attributen = (d) => d.k.attributen;
  const operaties = (d) => d.k.methoden.filter((m) => m.soort !== "destructor" && !m.verwijderd);
  const maat = (sleutel) => {
    const d = opSleutel.get(sleutel);
    const attr = typeVan(d) === "interface" ? [] : attributen(d), ops = typeVan(d) === "datatype" ? [] : operaties(d);
    // Breedte uit de langste regel (naam + type), hoogte uit het aantal regels: geen afgekapt vak.
    const langste = Math.max(d.naam.length + 6, ...attr.map((a) => a.naam.length + String(a.type || "").length + 4), ...ops.map((m) => signatuur(m).length + String(m.terug || "").length + 4));
    return { w: Math.round(Math.min(560, Math.max(240, 30 + 5.4 * langste))), h: 60 + 16 * Math.max(1, attr.length + ops.length) + (attr.length && ops.length ? 14 : 0) };
  };
  const signatuur = (m) => `${m.naam}(${(m.parameters || []).map((p) => (p.naam ? `${p.naam}: ${p.type}` : p.type)).join(", ")})`;

  // Enums (regel 16): geneste enums onder hun klasse, enums in een namespace bij de klasse die ze als type
  // van een attribuut gebruikt. Sleutel `enum:<volle naam>`; elementtype enumeratie met de waarden.
  const enums = new Map();
  for (const d of gekozen) for (const e of d.k.enums || []) if (e.naam) enums.set(`enum:${d.vol}::${e.naam}`, { e, ns: d.ns, eigenaar: d.sleutel, kort: `${naam.get(d.sleutel)}::${e.naam}` });
  for (const [b, sx] of Object.entries(cpp.syntax)) {
    if (isExtern(b) || isTest(b)) continue;
    for (const e of sx.enums || []) if (e.naam && past(patronen, e.namespace || "(geen)")) {
      const vol = [e.namespace, e.naam].filter(Boolean).join("::");
      if (!enums.has(`enum:${vol}`)) enums.set(`enum:${vol}`, { e, ns: e.namespace || "(geen namespace)", eigenaar: null, kort: e.naam, bestand: b });
    }
  }
  const enumTel = new Map(); for (const x of enums.values()) enumTel.set(x.kort, (enumTel.get(x.kort) || 0) + 1);
  for (const [k, x] of enums) if (enumTel.get(x.kort) > 1) x.kort = k.slice(5);
  // wie gebruikt een enum uit een namespace (attribuuttype)?
  const typeNaam = (t) => String(t || "").replace(/\b(const|static|constexpr|volatile)\b|[*&]/g, "").replace(/<.*$/, "").trim().split("::").pop();
  for (const x of enums.values()) if (!x.eigenaar) {
    const gebruiker = gekozen.find((d) => (d.ns || "(geen namespace)") === x.ns && d.k.attributen.some((a) => typeNaam(a.type) === x.e.naam));
    if (gebruiker) x.gebruiker = gebruiker.sleutel;
  }
  const isEnum = (id) => String(id).startsWith("enum:");
  // Partner van een klasse of enum die niet in een boom zit (regels 15 en 16).
  const nestEigenaar = (d) => (d.binnen ? gekozen.find((o) => o.vol === [d.ns, d.binnen].filter(Boolean).join("::"))?.sleutel : null);
  const partnerVan = (id) => {
    if (isEnum(id)) { const x = enums.get(id); return x.eigenaar ? { id: x.eigenaar, kant: "onder" } : x.gebruiker ? { id: x.gebruiker, kant: "rechts" } : null; }
    const d = opSleutel.get(id);
    if (!d) return null;
    const eig = nestEigenaar(d);
    if (eig) return { id: eig, kant: "onder" };
    const uit = [...feiten.vanuit(`cppKlasse:${id}`, "bevat"), ...feiten.vanuit(`cppKlasse:${id}`, "verwijstNaar")].map((v) => v.naar.replace(/^cppKlasse:/, "")).find((x) => opSleutel.has(x) && x !== id);
    if (uit) return { id: uit, kant: "links" };
    const in_ = feiten.verbanden.find((v) => (v.soort === "bevat" || v.soort === "verwijstNaar") && v.naar === `cppKlasse:${id}` && opSleutel.has(v.van.replace(/^cppKlasse:/, "")) && v.van !== `cppKlasse:${id}`);
    if (in_) return { id: in_.van.replace(/^cppKlasse:/, ""), kant: "rechts" };
    const typeGebruiker = gekozen.find((o) => o !== d && (o.ns || "") === (d.ns || "") && o.k.attributen.some((a) => typeNaam(a.type) === d.naam));
    return typeGebruiker ? { id: typeGebruiker.sleutel, kant: "rechts" } : null;
  };
  const maatEnum = (id) => { const x = enums.get(id); const n = x.e.waarden.length; return { w: Math.round(Math.min(420, Math.max(200, 30 + 6 * Math.max(x.kort.length + 4, ...x.e.waarden.map((w) => w.naam.length + (w.waarde ? w.waarde.length + 3 : 0)))))), h: 56 + 15 * Math.max(1, n) }; };
  const maatAlles = (id) => (isEnum(id) ? maatEnum(id) : maat(id));

  const elementen = [], connectoren = [], posities = [], diagrammen = [], maten = new Map(), gegevens = [];
  const plaatVan = new Map(); // klasse → diagramsleutel
  let nr = 0;
  // Overzicht: per namespace een package (de klassen staan op hun eigen platen; een package om de
  // klassen heen zou op elke plaat moeten staan).
  const nsLijst = [...Map.groupBy(gekozen, (d) => d.ns || "(geen namespace)")];
  {
    const dia = "dNs", titel = `${feiten.knopen.get("repo:repo").naam} — namespaces`, m = [];
    diagrammen.push({ sleutel: dia, taal: UML, naam: titel, map });
    nsLijst.forEach(([ns, lijst], i) => {
      const x = 40 + (i % 4) * 280, y = 40 + Math.floor(i / 4) * 170;
      elementen.push({ sleutel: s(`ns:${ns}`), type: "package", naam: ns, diagram: dia });
      posities.push({ diagram: dia, element: s(`ns:${ns}`), x, y });
      m.push({ naam: ns, type: "package", x, y, w: 240, h: 120 });
      gegevens.push({ naam: ns, type: "package", data: { beschrijving: `Namespace \`${ns}\`: ${lijst.length} klassen, in ${[...new Set(lijst.map((d) => d.eenheid || "de repo"))].join(", ")}.` } });
    });
    maten.set(titel, m);
  }
  for (const [ns, lijst] of nsLijst) {
    // bomen binnen de namespace: wortel en zijn afstammelingen
    const inNs = new Set(lijst.map((d) => d.sleutel));
    const kinderen = new Map();
    for (const d of lijst) { const o = ouderVan(d.sleutel); if (o && inNs.has(o)) (kinderen.get(o) || kinderen.set(o, []).get(o)).push(d.sleutel); }
    const boomVan = (w) => { const uit = [w]; for (let i = 0; i < uit.length; i++) uit.push(...(kinderen.get(uit[i]) || [])); return uit; };
    const wortels = lijst.filter((d) => { const o = ouderVan(d.sleutel); return !o || !inNs.has(o); }).map((d) => d.sleutel);
    // Losse klassen en enums met een partner in een boom gaan mee naar de plaat van die boom (regel 15/16).
    const bomen = wortels.map(boomVan);
    const boomMet = (id) => bomen.find((b) => b.length > 1 && b.includes(id));
    const losse = bomen.filter((b) => b.length === 1).map((b) => b[0]);
    const nsEnums = [...enums.keys()].filter((k) => (enums.get(k).ns || "(geen namespace)") === ns);
    for (const id of [...losse, ...nsEnums]) {
      let p = partnerVan(id), stap = 0;
      while (p && !boomMet(p.id) && stap++ < 3) p = partnerVan(p.id);
      const b = p && boomMet(p.id);
      if (b && b.length < PER_DIAGRAM) { b.push(id); if (!isEnum(id)) bomen.splice(bomen.findIndex((x) => x.length === 1 && x[0] === id), 1); }
      else if (isEnum(id)) { const eig = enums.get(id).eigenaar || enums.get(id).gebruiker; const bij = bomen.find((x) => x.includes(eig)); (bij || bomen[0]).push(id); }
    }
    const platen = verdeel(bomen, PER_DIAGRAM, (b) => b.length > 1 && (kinderen.get(b[0]) || []).length > 0);
    platen.forEach((plaat, i) => {
      const dia = `dKl${nr++}`;
      const wortel = plaat.boom ? naam.get(plaat.boom).replace(new RegExp(`^${ns.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}::`), "") : "";
      const titel = platen.length === 1 ? `${ns} — klassen` : plaat.boom ? `${ns} — ${wortel} en afstammelingen${plaat.deel ? ` (${plaat.deel})` : ""}` : `${ns} — overige klassen${platen.filter((p) => !p.boom).length > 1 ? ` (${i + 1})` : ""}`;
      diagrammen.push({ sleutel: dia, taal: UML, naam: titel, map });
      const plek = opstellingOpBetekenis(plaat.ids, (i) => (isEnum(i) ? null : ouderVan(i)), maatAlles, partnerVan, { Y0: 40 });
      const m = [];
      for (const id of plaat.ids.filter(isEnum)) {
        const x = enums.get(id), p = plek.get(id);
        elementen.push({ sleutel: s(id), type: "enumeratie", naam: x.kort, diagram: dia, velden: x.e.waarden.map((w) => ({ naam: w.waarde ? `${w.naam} = ${w.waarde}` : w.naam })) });
        posities.push({ diagram: dia, element: s(id), x: p.x, y: p.y });
        m.push({ naam: x.kort, type: "enumeratie", x: p.x, y: p.y, w: p.w, h: p.h });
        gegevens.push({ naam: x.kort, type: "enumeratie", data: { beschrijving: [x.e.doc, `enum${x.e.scoped ? " class" : ""} \`${id.slice(5)}\`${x.e.basis ? ` : ${x.e.basis}` : ""}.`, x.eigenaar ? `Genest in ${naam.get(x.eigenaar)}.` : ""].filter(Boolean).join("\n\n") } });
      }
      for (const sleutel of plaat.ids.filter((i) => !isEnum(i))) {
        const d = opSleutel.get(sleutel), t = typeVan(d), p = plek.get(sleutel), n = naam.get(sleutel);
        const eig = {};
        if (d.k.template) eig.templateparameters = d.k.template;
        if (t === "klasse" && knoop(d).rol === "abstract") eig.abstract = true;
        if (t === "klasse" && d.k.soort !== "class") eig.stereotype = d.k.soort;
        elementen.push({
          sleutel: s(sleutel), type: t, naam: n, diagram: dia,
          ...(Object.keys(eig).length ? { eigenschappen: eig } : {}),
          ...(t !== "interface" && attributen(d).length ? { velden: attributen(d).map((a) => ({ naam: a.naam, type: a.type })) } : {}),
        });
        posities.push({ diagram: dia, element: s(sleutel), x: p.x, y: p.y });
        plaatVan.set(sleutel, dia);
        m.push({ naam: n, type: t, x: p.x, y: p.y, w: p.w, h: p.h });
        gegevens.push({ naam: n, type: t, data: { beschrijving: [d.k.doc, `${d.k.soort} \`${d.vol}\`${d.eenheid ? ` in ${d.eenheid}` : ""}.`, knoop(d).varianten ? `Ook in: ${knoop(d).varianten.join(", ")} (variant).` : "", knoop(d).externeBasis ? `Erft ook van: ${knoop(d).externeBasis.join(", ")} (buiten de repo).` : "", bron({ bestand: d.bestand, regel: d.k.regel })].filter(Boolean).join("\n\n") } });
      }
      maten.set(titel, m);
    });
  }
  // Relaties tussen gekozen klassen. Op dezelfde plaat via het plan; tussen twee platen rechtstreeks
  // in het model (het plan zou het andere uiteinde op de plaat erbij zetten).
  const tussen = [];
  const lijn = (c, van, naar) => {
    if (plaatVan.get(van) === plaatVan.get(naar)) { connectoren.push(c); return; }
    const ruit = c.type === "compositie";
    tussen.push({ type: ruit ? "associatie" : c.type, sleutel: `${c.bron}_${c.doel}_${c.eigenschappen?.bronRolNaam || c.eigenschappen?.doelRolNaam || ""}`.slice(0, 60),
      bron: { naam: naam.get(c.bronSleutel), type: typeVan(opSleutel.get(c.bronSleutel)) }, doel: { naam: naam.get(c.doelSleutel), type: typeVan(opSleutel.get(c.doelSleutel)) },
      data: { ...(c.eigenschappen || {}), ...(ruit ? { aggregatie: "samengesteld" } : {}) } });
  };
  for (const d of gekozen) {
    const id = `cppKlasse:${d.sleutel}`;
    for (const v of feiten.vanuit(id, "erft")) {
      const doel = opSleutel.get(v.naar.replace(/^cppKlasse:/, ""));
      if (doel) lijn({ type: typeVan(doel) === "interface" && typeVan(d) !== "interface" ? "realisatie" : "generalisatie", bron: s(d.sleutel), doel: s(doel.sleutel), bronSleutel: d.sleutel, doelSleutel: doel.sleutel }, d.sleutel, doel.sleutel);
    }
    for (const v of [...feiten.vanuit(id, "bevat"), ...feiten.vanuit(id, "verwijstNaar")]) {
      const doel = opSleutel.get(v.naar.replace(/^cppKlasse:/, ""));
      // Een lid van een datatype is een waarde: het blijft een attribuut, zonder lijn (UML).
      if (!doel || doel === d || typeVan(doel) === "datatype" || typeVan(d) === "datatype") continue;
      const kard = v.veel ? "*" : v.soort === "bevat" ? "1" : "0..1";
      // Puur UML (zoals EA): bij compositie is het deel de bron, het geheel het doel (de ruit).
      if (v.soort === "bevat") lijn({ type: "compositie", bron: s(doel.sleutel), doel: s(d.sleutel), bronSleutel: doel.sleutel, doelSleutel: d.sleutel, eigenschappen: { bronRolNaam: v.naam, bronKardinaliteit: kard, doelKardinaliteit: "1" } }, doel.sleutel, d.sleutel);
      else lijn({ type: "associatie", bron: s(d.sleutel), doel: s(doel.sleutel), bronSleutel: d.sleutel, doelSleutel: doel.sleutel, eigenschappen: { doelRolNaam: v.naam, doelKardinaliteit: kard, doelNavigeerbaar: "ja" } }, d.sleutel, doel.sleutel);
    }
  }
  await project.plan(ouder, { uitleg: "Klassen uit de C++-code.", diagrammen, elementen, connectoren: connectoren.map(({ bronSleutel, doelSleutel, ...c }) => c), posities });
  await project.voegRelatiesToe(UML, tussen);
  // operaties in hun eigen vak (een plan zet velden per element in één vak)
  const proj = await project.lees();
  const els = Object.values(proj.profielen[UML]?.elements || {});
  const idVan = (n, t) => els.find((e) => e.naam === n && e.elementType === t)?.id;
  const veldenBij = [];
  for (const d of gekozen) {
    const t = typeVan(d);
    if (t === "datatype" || !operaties(d).length) continue;
    const id = idVan(naam.get(d.sleutel), t);
    if (id) veldenBij.push({ bestaand: id, velden: operaties(d).map((m) => ({ naam: signatuur(m), type: m.terug || "", compartiment: "operaties" })) });
  }
  for (let i = 0; i < veldenBij.length; i += 40) await project.plan(`${ouder}/${map}`, { uitleg: "Operaties.", elementen: veldenBij.slice(i, i + 40) });
  await project.zetGegevens(UML, gegevens);
  for (const [titel, m] of maten) await project.zetMaten(UML, titel, m);
  // Na de maten (de router heeft de echte blokken nodig):
  // Overerving als boom: ouder boven, één stam (modelleerstijl, regel 14).
  await zetBoomLijnen(project, UML, [...maten.keys()], (e) => (e.elementType === "generalisatie" || e.elementType === "realisatie" ? "doel" : null));
  // De andere lijnen (associatie, compositie, ook overerving die geen boom werd) om de blokken heen.
  await zetRoutes(project, UML, [...maten.keys()], () => true);

  // vlaggen op velden: zichtbaarheid, statisch, abstract (= 0), query (const)
  const na = await project.lees();
  const zet = {};
  for (const d of gekozen) {
    const t = typeVan(d), id = Object.values(na.profielen[UML].elements).find((e) => e.naam === naam.get(d.sleutel) && e.elementType === t)?.id;
    const e = id && na.profielen[UML].elements[id];
    if (!e) continue;
    const perNaam = new Map([...attributen(d).map((a) => [`a:${a.naam}`, { zichtbaarheid: ZICHT[a.zichtbaarheid] || "", statisch: !!a.statisch }]), ...operaties(d).map((m) => [`o:${signatuur(m)}`, { zichtbaarheid: ZICHT[m.zichtbaarheid] || "", statisch: !!m.statisch, abstract: !!m.abstract, query: !!m.query }])]);
    const compartimenten = (e.compartimenten || []).map((c) => ({ ...c, velden: (c.velden || []).map((v) => { const x = perNaam.get(`${c.compartmentType === "operaties" ? "o" : "a"}:${v.naam}`); return x ? { ...v, data: { ...(v.data || {}), ...Object.fromEntries(Object.entries(x).filter(([, w]) => w)) } } : v; }) }));
    zet[id] = { ...e, compartimenten };
  }
  if (Object.keys(zet).length) await project.voegOpsToe([{ store: `model:${UML}`, op: "patchElementen", args: [{ zet, wis: [] }] }]);
  return { klassen: gekozen.length, diagrammen: diagrammen.length, naam };
}

// ── Bouweenheden ─────────────────────────────────────────────────────────────────────────────
/** Groepen op naam: eenheden met hetzelfde voorvoegsel voor het eerste streepje (`mi-beads`, `mi-clouds`,
 *  …), minstens drie. Geeft Map voorvoegsel → sleutels. */
export function naamGroepen(sleutels, minimaal = 3) {
  const per = Map.groupBy(sleutels.filter((k) => k.split("/").pop().includes("-")), (k) => k.split("/").pop().split("-")[0]);
  return new Map([...per].filter(([, l]) => l.length >= minimaal));
}

/**
 * De plaat met bouweenheden (Mark 12-12): eenheden met hetzelfde voorvoegsel samen in een component
 * (UML: een component bevat componenten); wie twee of meer leden van een groep gebruikt, krijgt één
 * «use» naar de groep, met de leden in de beschrijving. Eenheden onder een andere hoofdmap dan de
 * meeste (zoals tools/) staan in een eigen blok rechts. Per blok: gebruiker boven, gebruikte eronder,
 * losse eenheden onderaan (modelleerstijl, regels 14–17). Geeft de teksten voor de lijnen terug.
 */
function eenhedenPlaat(feiten, repo, { map, elementen, connectoren, posities, gegevens, maten, diagrammen }) {
  const eenheden = feiten.soort("bouweenheid").filter((e) => !/(^|\/)tests?$/.test(e.sleutel));
  if (!eenheden.length) return [];
  const dia = "dEenheden", titel = `${repo.naam} — bouweenheden`;
  diagrammen.push({ sleutel: dia, taal: CD, naam: titel, map });
  const opSleutel = new Map(eenheden.map((e) => [e.sleutel, e]));
  // Alleen bibliotheken vormen een familie op naam; programma's (app-*) blijven los.
  const groepen = naamGroepen(eenheden.filter((e) => e.aard === "bibliotheek").map((e) => e.sleutel));
  const groepVan = new Map([...groepen].flatMap(([g, l]) => l.map((k) => [k, g])));
  const groepNaam = (g) => `${g}-* (${groepen.get(g).length})`;
  const knoop = (k) => (groepVan.has(k) ? `groep:${groepVan.get(k)}` : k); // eenheid of groep
  // gebruik tussen eenheden
  const gebruik = [];
  for (const e of eenheden) for (const v of feiten.vanuit(e.id, "gebruikt")) { const n = v.naar.replace(/^bouweenheid:/, ""); if (opSleutel.has(n)) gebruik.push([e.sleutel, n]); }
  // lijnen: binnen een groep gewoon; naar een groep: één lijn als het twee of meer leden zijn
  const lijnen = new Map(), teksten = [];
  for (const [van, naar] of gebruik) {
    const gv = groepVan.get(van), gn = groepVan.get(naar);
    if (gn && gn !== gv) {
      const sl = `${van}→groep:${gn}`;
      (lijnen.get(sl) || lijnen.set(sl, { van, naar: `groep:${gn}`, leden: [] }).get(sl)).leden.push(naar);
    } else lijnen.set(`${van}→${naar}`, { van, naar, leden: [naar] });
  }
  for (const [sl, l] of [...lijnen]) if (l.naar.startsWith("groep:") && l.leden.length === 1) { lijnen.delete(sl); lijnen.set(`${l.van}→${l.leden[0]}`, { van: l.van, naar: l.leden[0], leden: l.leden }); }
  // blokken: de hoofdmap die de meeste eenheden heeft links, de andere rechts
  const hoofd = (k) => k.split("/")[0];
  const telHoofd = Map.groupBy(eenheden, (e) => hoofd(e.sleutel));
  const volgorde = [...telHoofd.keys()].sort((a, b) => telHoofd.get(b).length - telHoofd.get(a).length);
  const B = 230, H = 80, TX = 90, TY = 170, PER_RIJ = 7, RIJ_BREED = 2600, m = []; // ruim: banen voor de lijnen
  const maatGroep = (g) => { const n = groepen.get(g).length, k = Math.min(3, n); return { w: k * (B + 30) + 30, h: 70 + Math.ceil(n / k) * (H + 30) }; };
  const maat = (n) => (n.startsWith("groep:") ? maatGroep(n.slice(6)) : { w: B, h: H });
  let x0 = 40;
  for (const h of volgorde) {
    const knopen = [...new Set(eenheden.filter((e) => hoofd(e.sleutel) === h).map((e) => knoop(e.sleutel)))];
    const paren = new Map();
    for (const l of lijnen.values()) { const a = knoop(l.van), b = l.naar.startsWith("groep:") ? l.naar : knoop(l.naar); if (a !== b && knopen.includes(a) && knopen.includes(b)) paren.set(`${a}→${b}`, 1); }
    const laag = lagenVan(knopen, paren);
    const verbonden = new Set([...lijnen.values()].flatMap((l) => [knoop(l.van), l.naar.startsWith("groep:") ? l.naar : knoop(l.naar)]));
    for (const n of knopen) if (!verbonden.has(n)) laag.set(n, -1);
    const hoogste = Math.max(0, ...laag.values());
    let y = 40, breedst = 0;
    for (let l = hoogste; l >= -1; l--) {
      const rij = knopen.filter((n) => laag.get(n) === l).sort((a, b) => maat(b).w - maat(a).w || a.localeCompare(b));
      if (!rij.length) continue;
      if (l === -1) y += 60;
      let x = x0, rijHoog = 0, inRij = 0;
      for (const n of rij) {
        const mt = maat(n);
        if (inRij >= PER_RIJ || (inRij && x + mt.w > x0 + RIJ_BREED)) { x = x0; y += rijHoog + 40; rijHoog = 0; inRij = 0; }
        if (n.startsWith("groep:")) {
          const g = n.slice(6), naam = groepNaam(g), sl = s(`ehg:${g}`);
          elementen.push({ sleutel: sl, type: "component", naam, diagram: dia });
          posities.push({ diagram: dia, element: sl, x, y });
          m.push({ naam, type: "component", x, y, w: mt.w, h: mt.h });
          gegevens.push({ naam, type: "component", data: { beschrijving: `Groep op naam: ${groepen.get(g).length} eenheden waarvan de naam begint met \`${g}-\` (${groepen.get(g).map((k) => k.split("/").pop()).join(", ")}). Gegroepeerd door de bouwer, niet uit de code.` } });
          groepen.get(g).forEach((k, i) => {
            const e = opSleutel.get(k), kx = x + 30 + (i % 3) * (B + 30), ky = y + 60 + Math.floor(i / 3) * (H + 30);
            elementen.push({ sleutel: s(`eh:${k}`), type: "component", naam: k, diagram: dia, in: sl });
            posities.push({ diagram: dia, element: s(`eh:${k}`), x: kx, y: ky });
            m.push({ naam: k, type: "component", x: kx, y: ky, w: B, h: H });
            gegevens.push({ naam: k, type: "component", data: { beschrijving: `${e.aard}: ${e.bestanden} bronbestanden; buildbestand ${e.buildbestanden.join(", ") || "(map onder lib/)"}.\n\n${bron(e.bron)}` } });
          });
        } else {
          const e = opSleutel.get(n);
          elementen.push({ sleutel: s(`eh:${n}`), type: "component", naam: n, diagram: dia });
          posities.push({ diagram: dia, element: s(`eh:${n}`), x, y });
          m.push({ naam: n, type: "component", x, y, w: B, h: H });
          gegevens.push({ naam: n, type: "component", data: { beschrijving: `${e.aard}: ${e.bestanden} bronbestanden; buildbestand ${e.buildbestanden.join(", ") || "(map onder lib/)"}.\n\n${bron(e.bron)}` } });
        }
        x += mt.w + TX; rijHoog = Math.max(rijHoog, mt.h); inRij += 1; breedst = Math.max(breedst, x - x0);
      }
      y += rijHoog + TY;
    }
    x0 += breedst + 120;
  }
  for (const l of lijnen.values()) {
    const doel = l.naar.startsWith("groep:") ? s(`ehg:${l.naar.slice(6)}`) : s(`eh:${l.naar}`);
    connectoren.push({ type: "gebruikt", bron: s(`eh:${l.van}`), doel });
    if (l.naar.startsWith("groep:")) teksten.push({ type: "gebruikt", bron: l.van, doel: groepNaam(l.naar.slice(6)), tekst: `${l.van} gebruikt ${l.leden.length} eenheden uit deze groep: ${l.leden.map((k) => k.split("/").pop()).join(", ")} (uit de includes).` });
  }
  maten.set(titel, m);
  return teksten;
}

// ── Componenten ──────────────────────────────────────────────────────────────────────────────
async function bouwComponenten(project, feiten, cpp, herkend, { ouder, map }, repo) {
  const elementen = [], connectoren = [], posities = [], diagrammen = [], maten = new Map(), gegevens = [];
  // bouweenheden met wie wie gebruikt (eenhedenPlaat)
  const eenhedenTeksten = eenhedenPlaat(feiten, repo, { map, elementen, connectoren, posities, gegevens, maten, diagrammen });
  // moduletypen: per groep (de directe basisklasse), hooguit PER_DIAGRAM per plaat
  const mt = feiten.soort("moduletype").sort((a, b) => String(a.typeId || a.naam).localeCompare(String(b.typeId || b.naam)));
  const wasm = herkend?.uitrol?.wasm || null;
  const klok = herkend?.klok || {};
  const poortOps = [];
  if (mt.length) {
    const basisVan = (m) => feiten.vanuit(m.klasse, "erft").map((v) => v.naar.replace(/^cppKlasse:/, "").replace(/@.*$/, "").split("::").pop())[0] || "overig";
    const groepen = [...Map.groupBy(mt, basisVan)].sort((a, b) => b[1].length - a[1].length);
    const term = mt[0].term || "moduletype";
    for (const [basis, lijst] of groepen) {
      for (let i = 0; i < lijst.length; i += PER_DIAGRAM / 2) {
        const deel = lijst.slice(i, i + PER_DIAGRAM / 2); // een component en zijn artifact: twee blokken
        const dia = `dMt_${s(basis)}_${i}`;
        const titel = `${term}n onder ${basis}${lijst.length > PER_DIAGRAM / 2 ? ` (${i / (PER_DIAGRAM / 2) + 1})` : ""}`;
        diagrammen.push({ sleutel: dia, taal: CD, naam: titel, map });
        const m = [];
        deel.forEach((x, j) => {
          const inP = x.poorten.filter((p) => p.richting === "in"), uitP = x.poorten.filter((p) => p.richting !== "in");
          const hoogVan = (o) => Math.max(110, 56 + 26 * Math.max(o.poorten.filter((p) => p.richting === "in").length, o.poorten.filter((p) => p.richting !== "in").length), 66 + 16 * o.controls.length);
          const B = 220, H = hoogVan(x);
          const kol = j % 3, px = 80 + kol * (B + 320), rijY = 60 + Math.floor(j / 3) * 0;
          const y = deel.slice(0, j).filter((_, q) => q % 3 === kol).reduce((n, o) => n + hoogVan(o) + 90, rijY);
          const naamC = x.typeId || x.naam;
          const heeftAudio = x.poorten.some((p) => p.soort === "audio");
          elementen.push({ sleutel: s(`mt:${naamC}`), type: "component", naam: naamC, diagram: dia,
            ...(klok[heeftAudio ? "audio" : "cv"] ? { eigenschappen: { klok: klok[heeftAudio ? "audio" : "cv"] } } : {}),
            ...(x.controls.length ? { velden: x.controls.map((c) => ({ naam: c, type: "control" })) } : {}) });
          posities.push({ diagram: dia, element: s(`mt:${naamC}`), x: px, y });
          m.push({ naam: naamC, type: "component", x: px, y, w: B, h: H });
          gegevens.push({ naam: naamC, type: "component", data: { beschrijving: `${term} \`${naamC}\`, gerealiseerd door de klasse ${x.naam}${x.eenheid ? ` (${x.eenheid})` : ""}. ${inP.length} poorten in, ${uitP.length} uit, ${x.controls.length} controls.${x.registreert === false ? " Registreert zich niet zelf (geen registerFactory)." : ""}\n\n${bron(x.bron)}` } });
          poortOps.push({ component: naamC, x: px, y, w: B, h: H, inP, uitP, dia: titel, klok: klok[heeftAudio ? "audio" : "cv"] || null });
          // de wasm-module van dit moduletype, als ze in de repo staat
          const pad = wasm?.pad ? wasm.pad.replace("{typeId}", x.typeId || "") : null;
          if (pad && cpp && feiten.knopen.get("repo:repo") && repoHeeft(repo, pad)) {
            const an = `${naamC}.wasm`;
            elementen.push({ sleutel: s(`wasm:${naamC}`), type: "artifact", naam: an, diagram: dia, eigenschappen: { bestandsnaam: pad.split("/").pop(), repo: repo.url || repo.naam, versie: repo.commit || "", pad } });
            posities.push({ diagram: dia, element: s(`wasm:${naamC}`), x: px + B + 110, y });
            m.push({ naam: an, type: "artifact", x: px + B + 110, y, w: 150, h: 64 });
            connectoren.push({ type: "manifest", bron: s(`wasm:${naamC}`), doel: s(`mt:${naamC}`) });
            const wt = x.wasm ? `\n\nPoorten in de wasm (${x.wasm.bestand}): ${x.wasm.poorten.map((p) => `${p.naam} (${p.richting}${p.soort ? `, ${p.soort}` : ""})`).join(", ") || "geen"}. Controls: ${x.wasm.controls.join(", ") || "geen"}.` : "";
            const verschil = feiten.meldingen.find((mm) => mm.lezer === "cpp-wasm" && mm.tekst.startsWith(`${x.typeId}:`));
            gegevens.push({ naam: an, type: "artifact", data: { beschrijving: `De wasm-module van ${naamC}; vastgepind op commit ${repo.commit || "?"} van de repo.${wt}${verschil ? `\n\nVerschil met de firmware: ${verschil.tekst.slice(x.typeId.length + 2)}` : ""}` } });
          }
        });
        maten.set(titel, m);
      }
    }
  }
  if (!diagrammen.length) return { componenten: 0 };
  await project.plan(ouder, { uitleg: "Componenten uit de C++-code.", diagrammen, elementen, connectoren, posities });
  await project.zetGegevens(CD, gegevens);
  for (const [titel, m] of maten) await project.zetMaten(CD, titel, m);
  if (eenhedenTeksten.length) await project.zetRelatieTeksten(CD, eenhedenTeksten);
  await zetRoutes(project, CD, [`${repo.naam} — bouweenheden`], (e) => e.elementType === "gebruikt");
  // Geen boomstijl voor «use» (13-12 geprobeerd): gebruikers in dezelfde rij krijgen hun stam op dezelfde
  // hoogte, de stammen vallen samen en je ziet niet meer wie wat gebruikt. Overerving (één ouder) wel.
  await zetPoorten(project, poortOps);
  return { componenten: elementen.filter((e) => e.type === "component").length, poorten: poortOps.reduce((n, p) => n + p.inP.length + p.uitP.length, 0), diagrammen: diagrammen.length };
}

function repoHeeft(repo, pad) {
  return !!repo && (repo.bestaat?.(pad) || false);
}

/** Poorten op de rand van hun component: in links, uit rechts (een plan kan niets op een rand zetten). */
async function zetPoorten(project, lijst) {
  if (!lijst.length) return;
  const proj = await project.lees();
  const m = proj.profielen[CD];
  const comp = (n) => Object.values(m.elements).find((e) => e.naam === n && e.elementType === "component");
  const zetEl = {}, perDia = new Map();
  const P = 14;
  for (const x of lijst) {
    const c = comp(x.component);
    if (!c) continue;
    const kant = (poorten, links) => poorten.forEach((p, i) => {
      const id = `rm_poort_${c.id}_${links ? "in" : "uit"}_${s(p.naam)}`.slice(0, 120);
      zetEl[id] = { id, naam: p.naam, elementType: "poort", compartimenten: [], data: { randVan: c.id, richting: links ? "in" : "uit", ...(p.soort ? { soort: p.soort } : {}) } };
      // Een randelement staat ten opzichte van zijn gastheer (tekenaar/index.js), niet van het diagram.
      const y = 40 + i * 26;
      (perDia.get(x.dia) || perDia.set(x.dia, []).get(x.dia)).push({ id: `n_${id}`, elementId: id, position: { x: links ? -P / 2 : x.w - P / 2, y }, size: { width: P, height: P } });
    });
    kant(x.inP, true);
    kant(x.uitP, false);
  }
  const zetDia = {};
  for (const [titel, nodes] of perDia) {
    const d = Object.values(m.diagrams).find((x) => x.naam === titel);
    if (d) zetDia[d.id] = { ...d, nodes: [...d.nodes, ...nodes] };
  }
  await project.voegOpsToe([
    { store: `model:${CD}`, op: "patchElementen", args: [{ zet: zetEl, wis: [] }] },
    { store: `model:${CD}`, op: "patchDiagrammen", args: [{ zet: zetDia, wis: [] }] },
  ]);
}

// ── Uitrol ───────────────────────────────────────────────────────────────────────────────────
/** Omgevingen uit een platformio.ini: [env:naam] met board en platform. */
export function pioOmgevingen(tekst) {
  const uit = [];
  let huidig = null;
  for (const r of String(tekst || "").split("\n")) {
    const kop = r.match(/^\s*\[env:([^\]]+)\]/);
    if (kop) { huidig = { naam: kop[1].trim() }; uit.push(huidig); continue; }
    if (/^\s*\[/.test(r)) { huidig = null; continue; }
    const kv = huidig && r.match(/^\s*(board|platform|framework)\s*=\s*(.+?)\s*(;.*)?$/);
    if (kv) huidig[kv[1]] = kv[2];
  }
  return uit;
}

async function bouwUitrol(project, feiten, cpp, herkend, { ouder, map }, repo) {
  const projecten = feiten.soort("bouweenheid").filter((e) => e.buildbestanden.includes("platformio.ini"));
  const wasm = herkend?.uitrol?.wasm || null;
  if (!projecten.length && !wasm) return { omgevingen: 0 };
  const dia = "dUitrol", titel = `${repo.naam} — uitrol`;
  const elementen = [], connectoren = [], posities = [], gegevens = [], m = [];
  const borden = new Map();
  let x = 40;
  for (const p of projecten) {
    for (const o of pioOmgevingen(repo.lees(`${p.sleutel}/platformio.ini`))) {
      const bord = o.board || o.platform || "onbekend bord";
      if (!borden.has(bord)) {
        borden.set(bord, { x, artefacten: 0 });
        elementen.push({ sleutel: s(`bord:${bord}`), type: "device", naam: bord, diagram: dia });
        gegevens.push({ naam: bord, type: "device", data: { beschrijving: `Bord uit platformio.ini (board = ${bord}${o.platform ? `, platform ${o.platform}` : ""}).` } });
        x += 360;
      }
      const b = borden.get(bord);
      const an = `firmware ${p.naam} (${o.naam})`;
      elementen.push({ sleutel: s(`fw:${p.sleutel}:${o.naam}`), type: "artifact", naam: an, diagram: dia, in: s(`bord:${bord}`), eigenschappen: { bestandsnaam: "firmware.hex", repo: repo.url || repo.naam, versie: repo.commit || "", pad: `${p.sleutel}/.pio/build/${o.naam}/firmware.hex` } });
      gegevens.push({ naam: an, type: "artifact", data: { beschrijving: `Gebouwd uit ${p.sleutel} met PlatformIO-omgeving ${o.naam}${o.framework ? ` (${o.framework})` : ""}.\n\n${bron({ bestand: `${p.sleutel}/platformio.ini` })}` } });
      const ay = 100 + b.artefacten * 90;
      posities.push({ diagram: dia, element: s(`fw:${p.sleutel}:${o.naam}`), x: b.x + 20, y: ay });
      m.push({ naam: an, type: "artifact", x: b.x + 20, y: ay, w: 280, h: 64 });
      b.artefacten += 1;
    }
  }
  for (const [bord, b] of borden) {
    posities.push({ diagram: dia, element: s(`bord:${bord}`), x: b.x, y: 40 });
    m.push({ naam: bord, type: "device", x: b.x, y: 40, w: 320, h: 80 + b.artefacten * 90 });
  }
  if (wasm?.omgeving) {
    elementen.push({ sleutel: "omgeving_wasm", type: "executieomgeving", naam: wasm.omgeving, diagram: dia });
    posities.push({ diagram: dia, element: "omgeving_wasm", x, y: 40 });
    m.push({ naam: wasm.omgeving, type: "executieomgeving", x, y: 40, w: 300, h: 140 });
    const aantal = feiten.soort("moduletype").filter((x2) => x2.typeId && repoHeeft(repo, wasm.pad.replace("{typeId}", x2.typeId))).length;
    gegevens.push({ naam: wasm.omgeving, type: "executieomgeving", data: { beschrijving: `Hier draaien de wasm-modules (${aantal} in de repo, onder ${wasm.pad}); ze staan bij hun component in de map Componenten.` } });
  }
  if (!elementen.length) return { omgevingen: 0 };
  await project.plan(ouder, { uitleg: "Uitrol uit de buildbestanden.", diagrammen: [{ sleutel: dia, taal: CD, naam: titel, map }], elementen, connectoren, posities });
  await project.zetGegevens(CD, gegevens);
  await project.zetMaten(CD, titel, m);
  return { borden: borden.size, artefacten: elementen.filter((e) => e.type === "artifact").length };
}
