// @ts-check
/**
 * samenvoegen — een branch (afgeleid project) terug naar MAIN, als zuivere functies op drie
 * werkbestanden ("studio-project" v3). Plan
 * `docs/plans/2026-11-14 Branch terugmergen — keuze per wijziging en samenhang (plan).md`.
 *
 * Stap 1 (14-11): alles uit de branch gaat mee, een conflict blokkeert, en daarna haalt de branch
 * MAIN helemaal op (optie A, "bijwerken").
 *
 * Stap 2 (14-11): **keuze per eenheid** (`keuze`, sleutel → true | false | "terug", zie
 * `verschilSleutel`).
 *   - true (gekozen): de versie van de branch gaat naar MAIN. Bij een conflict: de branch wint.
 *   - false (niet gekozen): MAIN houdt zijn versie. De branch houdt de zijne, dus de wijziging
 *     blijft een wijziging in de branch en komt bij de volgende vergelijking terug.
 *   - "terug" (terugzetten naar MAIN, Mark 14-11: "per ongeluk een kleur gewijzigd"): de branch
 *     neemt de versie van MAIN letterlijk over (ook "geen kleur"); de wijziging verdwijnt.
 *     Een element dat alleen in de branch bestaat, gaat er dan uit; een in de branch verwijderd
 *     element komt terug.
 *   - Wat alleen op MAIN veranderde, komt altijd in de branch (A).
 *   Zonder `keuze` geldt stap 1: alles mee en conflicten blokkeren (de aanroeper beslist dat;
 *   `voegSamen` meldt ze). Met `keuze` blokkeert een conflict niet meer: niet gekozen = MAIN.
 *   Een sleutel die in `keuze` ontbreekt: mee, behalve bij een conflict (dan MAIN).
 *
 * Drie standen, al gematerialiseerd (snapshot + ops, zie render-svc `materialiseer`):
 *   - basis: MAIN zoals hij was bij het afsplitsen (of bij de vorige merge);
 *   - tak:   de branch nu;
 *   - main:  MAIN nu.
 *
 * Uitkomst: `samengevoegd` (de nieuwe stand van MAIN, en de nieuwe basis van de branch) en
 * `nieuwTak` (de nieuwe stand van de branch: samengevoegd, plus wat niet gekozen werd).
 *
 * `opsVoorVerschil(van, naar)` geeft de operaties die stand `van` in stand `naar` veranderen, in de
 * vorm die de projectsync ook stuurt (`patchElementen`, `patchDiagrammen`, `patchStructuur`,
 * `patchLinks`, `zetSoorten`), zodat elke open Studio ze gewoon toepast. Twee keer gebruikt: MAIN →
 * samengevoegd (de merge) en tak → nieuwTak (het bijwerken van de branch).
 *
 * **Per veld** (stap 2b, Mark 14-11: "het is nog niet op veld niveau, toch?"): een element dat in
 * alle drie de standen bestaat, wordt per veld samengevoegd (`veldenVan`: elke eigenschap, elke
 * `data.*`-sleutel, elk compartiment). Wijzigen branch en MAIN verschillende velden, dan gaan
 * beide mee (geen conflict meer); alleen hetzelfde veld aan beide kanten is een conflict. Een keuze
 * per veld heet `<elementsleutel>#<veld>` (bv. `element:uml:C#data.kleur`) en gaat voor de keuze
 * op het element; de plaatsing van een element is het veld `map`. De velden binnen een compartiment
 * (een veldenlijst zonder id's) gaan nog als geheel.
 *
 * `samenhangFouten(stand)` is het vangnet van stap 2 (de samenhanggraaf is stap 3): verwijzingen
 * naar iets wat er niet is. Alleen wat de keuze nieuw stuk maakt telt (`nieuweSamenhangFouten`).
 */
import { gelijk, diffMap, structuurNet, modelStoreNaam } from "../sync/operaties.js";
import { normaliseerMarks, heeftMarks, diffMarks } from "../../marks/marks.js";
import { zoekUiteinde } from "../koppelDeel.js";
import { verschilSleutel, elementVanPlaatsing, veldenVan, uuidPerVeldnaam, compartimentVeld, lijnVeldenUit } from "./verschilMetMain.js";

export { veldenVan };

const leeg = Object.freeze({});

/**
 * Drieweg-samenvoeging van één id-map. Wat alleen in de tak veranderde komt erin als `neem` het
 * wil (standaard: ja; bij een conflict standaard nee), de rest volgt MAIN. De sleutelvolgorde is die van MAIN, met nieuwe
 * sleutels uit de tak achteraan (in hun volgorde in de tak): de volgorde van `plaatsing` is de
 * volgorde in de boom.
 *
 * `takUit` is de nieuwe stand van de tak: gelijk aan `uit`, behalve waar de tak iets veranderde
 * wat niet gekozen werd (dan houdt de tak zijn eigen waarde).
 * @param {Record<string, any>} basis @param {Record<string, any>} tak @param {Record<string, any>} main
 * `perEenheid(k, b, t, m)` (optioneel): voegt één eenheid zelf samen als die in alle drie bestaat
 * (per veld); geeft `{uit, takUit, conflicten, gekozen}` van die eenheid, of null voor het gewone
 * gedrag. Een eenheid met conflicterende velden staat in `conflicten`, met de velden in
 * `veldConflicten[k]`.
 * @param {Record<string, any>} basis @param {Record<string, any>} tak @param {Record<string, any>} main
 * @param {(sleutel: string, conflict: boolean) => boolean|"terug"} [neem]
 * @param {((k: string, b: any, t: any, m: any) => ({uit: any, takUit: any, conflicten: string[], gekozen: Record<string, boolean>}|null))|null} [perEenheid]
 * @returns {{uit: Record<string, any>, takUit: Record<string, any>, conflicten: string[], gekozen: Record<string, boolean>, veldConflicten: Record<string, {velden: string[], gekozen: Record<string, boolean>}>}}
 */
export function voegMapSamen(basis = leeg, tak = leeg, main = leeg, neem = (_k, conflict) => !conflict, perEenheid = null) {
  basis = basis || leeg; tak = tak || leeg; main = main || leeg;
  const uit = {};
  const takUit = {};
  const conflicten = [];
  /** per conflict: koos de gebruiker de tak? */
  const gekozen = {};
  /** per eenheid die per veld is samengevoegd met conflicterende velden */
  const veldConflicten = {};
  const sleutels = [...Object.keys(main), ...Object.keys(tak).filter((k) => !(k in main)), ...Object.keys(basis).filter((k) => !(k in main) && !(k in tak))];
  for (const k of sleutels) {
    const b = basis[k], t = tak[k], m = main[k];
    const takAnders = !gelijk(b, t);
    const mainAnders = !gelijk(b, m);
    let waarde = m;
    let takWaarde = m;
    const perVeld = takAnders && perEenheid && b !== undefined && t !== undefined && m !== undefined ? perEenheid(k, b, t, m) : null;
    if (perVeld) {
      waarde = perVeld.uit;
      takWaarde = perVeld.takUit;
      if (perVeld.conflicten.length) {
        conflicten.push(k);
        gekozen[k] = Object.values(perVeld.gekozen).some(Boolean);
        veldConflicten[k] = { velden: perVeld.conflicten, gekozen: perVeld.gekozen };
      }
    } else if (takAnders && !mainAnders) {
      const n = neem(k, false);
      if (n === "terug") takWaarde = m; // de branch neemt MAIN over
      else if (n) { waarde = t; takWaarde = t; } else takWaarde = t;
    } else if (takAnders && mainAnders && !gelijk(t, m)) {
      conflicten.push(k);
      const n = neem(k, true);
      gekozen[k] = n === true;
      waarde = n === true ? t : m;
      takWaarde = n === "terug" ? m : t;
    }
    if (waarde !== undefined) uit[k] = waarde;
    if (takWaarde !== undefined) takUit[k] = takWaarde;
  }
  return { uit, takUit, conflicten, gekozen, veldConflicten };
}

const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Bouw een element terug uit zijn velden; `vormen` zeggen of er een `data`/`compartimenten` hoort.
 * Een compartiment is zijn schil plus zijn velden, in de volgorde van de sleutels (die van MAIN,
 * nieuwe velden uit de branch achteraan).
 */
function elementUitVelden(id, velden, ...vormen) {
  const el = { id };
  const data = {};
  /** @type {Map<string, {schil: any, velden: any[]}>} */
  const comps = new Map();
  const comp = (ct) => {
    if (!comps.has(ct)) comps.set(ct, { schil: null, velden: [] });
    return comps.get(ct);
  };
  let heeftData = vormen.some((v) => isObject(v?.data));
  let heeftComp = vormen.some((v) => Array.isArray(v?.compartimenten));
  for (const [k, v] of Object.entries(velden)) {
    if (v === undefined) continue;
    const cv = compartimentVeld(k);
    if (cv) { comp(cv.compartiment).velden.push(v); heeftComp = true; }
    else if (k.startsWith("data.")) { data[k.slice(5)] = v; heeftData = true; }
    else if (k.startsWith("compartiment.")) { comp(k.slice(13)).schil = v; heeftComp = true; }
    else el[k] = v;
  }
  if (heeftData) el.data = data;
  if (heeftComp) {
    el.compartimenten = [...comps.entries()]
      .filter(([, c]) => c.schil || c.velden.length)
      .map(([ct, c]) => {
        if (c.schil && !isObject(c.schil)) return c.schil;
        const schil = c.schil || { compartmentType: ct };
        // Alleen een compartiment dat een veldenlijst had (in een van de vormen) krijgt die terug.
        const hadVelden = c.velden.length > 0 || vormen.some((v) => (Array.isArray(v?.compartimenten) ? v.compartimenten : [])
          .some((x, i) => String(x?.compartmentType ?? x?.id ?? i) === ct && Array.isArray(x?.velden)));
        return hadVelden ? { ...schil, velden: c.velden } : schil;
      });
  }
  return el;
}

/**
 * Eén element per veld samenvoegen (in alle drie de standen aanwezig). `neemVeld(veld, conflict)`
 * zoals `neem` bij `voegMapSamen`. De volgorde van de compartimenten is die van MAIN.
 * @returns {{uit: any, takUit: any, conflicten: string[], gekozen: Record<string, boolean>}}
 */
export function voegElementSamen(b, t, m, neemVeld) {
  const kaart = uuidPerVeldnaam(m, t, b);
  const lijn = lijnVeldenUit(b, t, m);
  const r = voegMapSamen(veldenVan(b, kaart, lijn), veldenVan(t, kaart, lijn), veldenVan(m, kaart, lijn), neemVeld);
  const id = m?.id ?? t?.id ?? b?.id;
  return {
    uit: elementUitVelden(id, r.uit, m, t),
    takUit: elementUitVelden(id, r.takUit, t, m),
    conflicten: r.conflicten,
    gekozen: r.gekozen,
  };
}

/** Lijst met `id` → map op id. */
const opId = (lijst) => Object.fromEntries((Array.isArray(lijst) ? lijst : []).filter((x) => x?.id != null).map((x) => [x.id, x]));

/** De sleutel van de eenheid waar een plaatsing bij hoort (`el::<pid>::<id>` of `<pid>::<id>`). */
export function plaatsingSleutel(p) {
  const isEl = p.startsWith("el::");
  const rest = isEl ? p.slice(4) : p;
  const i = rest.indexOf("::");
  return verschilSleutel({ soort: isEl ? "element" : "diagram", profielId: rest.slice(0, i), id: rest.slice(i + 2) });
}

/** De verschilsoort per onderdeel van de marks (verschilMetMain en de keuzeboom gebruiken dezelfde). */
export const MARK_SOORT = { lagen: "marklaag", contexten: "markcontext", marks: "mark", soorten: "marksoort" };

/**
 * @typedef {{soort: "element"|"diagram"|"map"|"plaatsing"|"bundel"|"kruisverband"|"koppelsoorten"|"marklaag"|"markcontext"|"mark"|"marksoort",
 *            profielId: string|null, id: string, gekozen?: "tak"|"main", velden?: string[]}} Conflict
 * `velden`: bij een element dat per veld is samengevoegd, de velden die aan beide kanten anders
 * veranderden.
 */

/**
 * Voeg tak en MAIN samen ten opzichte van de basis.
 * @param {{basis: any, tak: any, main: any, keuze?: Record<string, boolean|"terug">|null}} p
 * @returns {{samengevoegd: any, nieuwTak: any, conflicten: Conflict[]}}
 */
export function voegSamen({ basis, tak, main, keuze = null }) {
  const st = { basis: basis || leeg, tak: tak || leeg, main: main || leeg };
  /** @type {Conflict[]} */
  const conflicten = [];
  // Zonder keuze: alles mee, een conflict houdt MAIN (stap 1; de aanroeper blokkeert dan).
  // Met keuze: wat ontbreekt gaat mee, behalve een conflict.
  const neemVoor = (sleutelVan) => (k, conflict) => {
    if (!keuze) return !conflict;
    const w = keuze[sleutelVan(k)];
    if (w === "terug") return "terug";
    return w === undefined ? !conflict : w === true;
  };
  const meld = (r, soort, profielId) => {
    for (const id of r.conflicten) {
      const pv = r.veldConflicten?.[id];
      conflicten.push({ soort, profielId, id, ...(pv ? { velden: pv.velden } : {}), ...(keuze ? { gekozen: r.gekozen[id] ? "tak" : "main" } : {}) });
    }
  };
  // Keuze per veld: `<sleutel>#<veld>` gaat voor de keuze op de eenheid.
  const neemVeldVoor = (sleutel) => (veld, conflict) => {
    if (!keuze) return !conflict;
    let w = keuze[`${sleutel}#${veld}`];
    if (w === undefined) w = keuze[sleutel];
    if (w === "terug") return "terug";
    return w === undefined ? !conflict : w === true;
  };

  // Profielen: elementen en diagrammen per id; de overige velden (diagramTypeId, meta) van MAIN,
  // of van de tak als het profiel alleen daar bestaat.
  const profielen = {};
  const takProfielen = {};
  const pids = new Set(["main", "tak", "basis"].flatMap((k) => Object.keys(st[k].profielen || leeg)));
  for (const pid of pids) {
    const b = st.basis.profielen?.[pid], t = st.tak.profielen?.[pid], m = st.main.profielen?.[pid];
    const elSleutel = (id) => verschilSleutel({ soort: "element", profielId: pid, id });
    const el = voegMapSamen(b?.elements, t?.elements, m?.elements, neemVoor(elSleutel),
      (id, eb, et, em) => voegElementSamen(eb, et, em, neemVeldVoor(elSleutel(id))));
    const di = voegMapSamen(b?.diagrams, t?.diagrams, m?.diagrams, neemVoor((id) => verschilSleutel({ soort: "diagram", profielId: pid, id })));
    meld(el, "element", pid);
    meld(di, "diagram", pid);
    if (Object.keys(el.uit).length || Object.keys(di.uit).length) {
      profielen[pid] = { ...(t || {}), ...(m || {}), elements: el.uit, diagrams: di.uit };
    }
    if (Object.keys(el.takUit).length || Object.keys(di.takUit).length) {
      takProfielen[pid] = { ...(m || {}), ...(t || {}), elements: el.takUit, diagrams: di.takUit };
    }
  }

  // Structuur. Een plaatsing hoort bij haar element of diagram (verplaatsen = wijziging daarvan).
  const s = (k) => st[k].structuur || leeg;
  const mappen = voegMapSamen(s("basis").mappen, s("tak").mappen, s("main").mappen, neemVoor((id) => verschilSleutel({ soort: "map", id })));
  // De plaatsing van een element of diagram is zijn veld `map`.
  const plaatsing = voegMapSamen(s("basis").plaatsing, s("tak").plaatsing, s("main").plaatsing, (k, conflict) => neemVeldVoor(plaatsingSleutel(k))("map", conflict));
  const bundels = voegMapSamen(s("basis").bundels, s("tak").bundels, s("main").bundels, neemVoor((id) => verschilSleutel({ soort: "bundel", id })));
  meld(mappen, "map", null);
  meld(plaatsing, "plaatsing", null);
  meld(bundels, "bundel", null);

  // Kruisverbanden op id; de soortenlijst als geheel.
  const kruis = voegMapSamen(opId(st.basis.kruisverbanden), opId(st.tak.kruisverbanden), opId(st.main.kruisverbanden), neemVoor((id) => verschilSleutel({ soort: "kruisverband", id })));
  meld(kruis, "kruisverband", null);
  const soorten = voegMapSamen({ s: st.basis.koppelsoorten }, { s: st.tak.koppelsoorten }, { s: st.main.koppelsoorten }, neemVoor(() => verschilSleutel({ soort: "koppelsoorten", id: "koppelsoorten" })));
  if (soorten.conflicten.length) {
    conflicten.push({ soort: "koppelsoorten", profielId: null, id: "koppelsoorten", ...(keuze ? { gekozen: soorten.gekozen.s ? "tak" : "main" } : {}) });
  }

  // Marks (18-11): lagen, contexten en marks elk op id. Een mark is één eenheid (laag, soort, doel).
  const mk = (deel) => voegMapSamen(opId(st.basis.marks?.[deel]), opId(st.tak.marks?.[deel]), opId(st.main.marks?.[deel]), neemVoor((id) => verschilSleutel({ soort: MARK_SOORT[deel], id })));
  const markDelen = { lagen: mk("lagen"), contexten: mk("contexten"), marks: mk("marks"), soorten: mk("soorten") };
  for (const deel of Object.keys(markDelen)) meld(markDelen[deel], MARK_SOORT[deel], null);
  const marksVoor = (kant) => normaliseerMarks({ lagen: Object.values(markDelen.lagen[kant]), contexten: Object.values(markDelen.contexten[kant]), marks: Object.values(markDelen.marks[kant]), soorten: Object.values(markDelen.soorten[kant]) });

  const bouw = (basisStand, kant) => {
    const uit = {
      ...basisStand,
      structuur: {
        mappen: mappen[kant],
        plaatsing: plaatsing[kant],
        plaatsingVolgorde: Object.keys(plaatsing[kant]),
        ...(Object.keys(bundels[kant]).length ? { bundels: bundels[kant] } : {}),
      },
      kruisverbanden: Object.values(kruis[kant]),
      profielen: kant === "uit" ? profielen : takProfielen,
    };
    if (soorten[kant].s !== undefined) uit.koppelsoorten = soorten[kant].s;
    else delete uit.koppelsoorten;
    const marks = marksVoor(kant);
    if (heeftMarks(marks) || basisStand.marks !== undefined) uit.marks = marks;
    else delete uit.marks;
    return uit;
  };
  return { samengevoegd: bouw(st.main, "uit"), nieuwTak: bouw(st.tak, "takUit"), conflicten };
}

/**
 * Verwijzingen naar iets wat er niet is, als tekst (vergelijkbaar tussen standen):
 *   - een relatie (element met `source`/`target`) naar een element dat ontbreekt;
 *   - een node op een diagram (`nodes[].elementId`) naar een element dat ontbreekt;
 *   - een kruisverband met een kant naar een element dat ontbreekt, of naar een deel (veld,
 *     beslisregel, kolom; koppelDeel.js) dat ontbreekt of sinds het koppelen een andere inhoud heeft;
 *   - een plaatsing of map met een map die ontbreekt, of een plaatsing onder een element dat
 *     ontbreekt (element als ouder in de boom, `el::<profiel>::<id>`);
 *   - een diagrambundel met een tab naar een diagram dat ontbreekt.
 * @param {any} stand
 * @returns {string[]}
 */
export function samenhangFouten(stand) {
  stand = stand || leeg;
  const uit = [];
  const profielen = stand.profielen || leeg;
  const heeft = (pid, id) => !!profielen[pid]?.elements?.[id];
  for (const [pid, p] of Object.entries(profielen)) {
    for (const [id, el] of Object.entries(p?.elements || leeg)) {
      for (const kant of ["source", "target"]) {
        if (el?.[kant] && !heeft(pid, el[kant])) uit.push(`element ${pid}/${id}: ${kant} ${el[kant]} ontbreekt`);
      }
    }
    for (const [id, d] of Object.entries(p?.diagrams || leeg)) {
      for (const n of Array.isArray(d?.nodes) ? d.nodes : []) {
        if (n?.elementId && !heeft(pid, n.elementId)) uit.push(`diagram ${pid}/${id}: element ${n.elementId} ontbreekt`);
      }
    }
  }
  for (const x of Array.isArray(stand.kruisverbanden) ? stand.kruisverbanden : []) {
    for (const kant of ["rij", "kolom"]) {
      const r = x?.[kant];
      // Een veld dat naar een ander element verhuisde telt als aanwezig (zoekUiteinde).
      const z = r?.profielId && r?.elementId ? zoekUiteinde(profielen[r.profielId]?.elements || leeg, r) : null;
      if (z && !z.element) uit.push(`koppeling ${x.id}: ${kant} ${r.profielId}/${r.elementId} ontbreekt`);
      else if (r?.deel) {
        const s = z?.stand;
        const wat = `${r.deel.soort} ${r.deel.id} van ${r.profielId}/${r.elementId}`;
        if (s === "los") uit.push(`koppeling ${x.id}: ${kant} ${wat} ontbreekt`);
        else if (s === "gewijzigd") uit.push(`koppeling ${x.id}: ${kant} ${wat} heeft een andere inhoud dan bij het koppelen ("${r.deel.naam || r.deel.id}")`);
      }
    }
  }
  const mappen = stand.structuur?.mappen || leeg;
  for (const [sleutel, mapId] of Object.entries(stand.structuur?.plaatsing || leeg)) {
    const ouderEl = elementVanPlaatsing(mapId);
    if (ouderEl) {
      if (!heeft(ouderEl.profielId, ouderEl.id)) uit.push(`plaatsing ${sleutel}: element ${ouderEl.profielId}/${ouderEl.id} ontbreekt`);
    } else if (mapId && !mappen[mapId]) uit.push(`plaatsing ${sleutel}: map ${mapId} ontbreekt`);
  }
  for (const [id, b] of Object.entries(stand.structuur?.bundels || leeg)) {
    for (const tab of Array.isArray(b?.tabs) ? b.tabs : []) {
      if (tab?.profielId && tab?.diagramId && !profielen[tab.profielId]?.diagrams?.[tab.diagramId]) {
        uit.push(`bundel ${id}: diagram ${tab.profielId}/${tab.diagramId} ontbreekt`);
      }
    }
  }
  for (const [id, m] of Object.entries(mappen)) {
    if (m?.ouderId && !mappen[m.ouderId]) uit.push(`map ${id}: bovenliggende map ${m.ouderId} ontbreekt`);
  }
  return uit.sort();
}

/**
 * De samenhangfouten in `na` die in geen van de standen `voor` al zaten: wat een samenvoeging
 * nieuw stuk maakt. (Bestaande losse eindjes laten we staan; die zijn niet van deze merge.)
 * @param {any} na @param {...any} voor
 */
export function nieuweSamenhangFouten(na, ...voor) {
  const al = new Set(voor.flatMap((v) => samenhangFouten(v)));
  return samenhangFouten(na).filter((f) => !al.has(f));
}

/** Eén patch ongesplitst (de sidecar geeft hier `splitsPatch` mee). */
const heel = (patch) => [patch];

/**
 * De operaties die werkbestand `van` in werkbestand `naar` veranderen. Per profiel eerst de
 * elementen, dan de diagrammen (een diagram verwijst naar zijn elementen); daarna de structuur,
 * dan de kruisverbanden.
 * @param {any} van @param {any} naar
 * @param {{splits?: (patch: {zet: Record<string, any>, wis: string[]}) => {zet: Record<string, any>, wis: string[]}[]}} [opties]
 * @returns {{store: string, op: string, args: any[]}[]}
 */
export function opsVoorVerschil(van, naar, { splits = heel } = {}) {
  van = van || leeg; naar = naar || leeg;
  const ops = [];
  const pids = [...new Set([...Object.keys(van.profielen || leeg), ...Object.keys(naar.profielen || leeg)])].sort();
  for (const pid of pids) {
    const store = modelStoreNaam(pid);
    const el = diffMap(van.profielen?.[pid]?.elements, naar.profielen?.[pid]?.elements);
    if (!el.leeg) for (const stuk of splits({ zet: el.zet, wis: el.wis })) ops.push({ store, op: "patchElementen", args: [stuk] });
    const di = diffMap(van.profielen?.[pid]?.diagrams, naar.profielen?.[pid]?.diagrams);
    if (!di.leeg) for (const stuk of splits({ zet: di.zet, wis: di.wis })) ops.push({ store, op: "patchDiagrammen", args: [stuk] });
  }
  const sv = van.structuur || leeg, sn = naar.structuur || leeg;
  ops.push(...structuurNet(
    { mappen: sv.mappen || {}, plaatsing: sv.plaatsing || {}, bundels: sv.bundels || {} },
    { mappen: sn.mappen || {}, plaatsing: sn.plaatsing || {}, bundels: sn.bundels || {} },
  ));
  if (!gelijk(van.koppelsoorten, naar.koppelsoorten) && naar.koppelsoorten !== undefined) {
    ops.push({ store: "kruis", op: "zetSoorten", args: [naar.koppelsoorten ?? null] });
  }
  // Kruisverbanden: inhoudelijk vergelijken (twee gematerialiseerde standen delen geen objecten).
  const kv = diffMap(opId(van.kruisverbanden), opId(naar.kruisverbanden));
  if (!kv.leeg) ops.push({ store: "kruis", op: "patchLinks", args: [{ zet: Object.values(kv.zet), wis: kv.wis }] });
  // Marks: één patch (lagen vóór hun marks; patchMarks regelt de volgorde).
  const mp = diffMarks(normaliseerMarks(van.marks), normaliseerMarks(naar.marks));
  if (mp) ops.push({ store: "marks", op: "patchMarks", args: [mp] });
  return ops;
}
