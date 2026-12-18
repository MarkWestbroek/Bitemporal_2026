// @ts-check
/**
 * patches — een patch is een klank: de standen van een paneel, met een naam (notitie "Speel en
 * verander patch", stap 2; Mark 17-12). De vorm is die van MusicBrain (`Patch` in
 * `editor/src/modular-mb/types.ts`), zodat een patch heen en weer kan:
 *
 *  - in de Studio: `{id, name, description, controlState: {<module>: {<control>: stand}}, …}`;
 *  - als bestand (`.patch.json`): een klein MusicBrain-project met de module, een rack en één patch.
 *
 * De standen staan zoals op het paneel: een knop van 0 tot 100, rechtsom meer. Niet de stand van de
 * potmeter: dan blijft een patch kloppen als er iets anders achter het paneel komt.
 *
 * Wat niet bij een patch hoort: het afstellen van het instrument (`afstellen` in panelen.js), het mod
 * wheel en de digitale LFO van de simulatie. Velden die wij niet kennen blijven staan (§7 van de notitie).
 * Een patch uit MusicBrain kan meer modules en kabels hebben: zijn rack gaat mee (`omhulsel`), zodat er
 * bij het exporteren niets verloren is.
 */

/** @typedef {import("./panelen.js").Paneel} Paneel */
/** @typedef {Record<string, number|boolean>} Standen stand op het paneel: een knop 0–1, een schakelaar aan of uit */
/**
 * @typedef {{id: string, name: string, description?: string, controlState: Record<string, Record<string, any>>,
 *   vast?: boolean, omhulsel?: {moduleId: string, project: any}, [veld: string]: any}} Patch
 *   `vast`: hoort bij de Studio, niet te overschrijven; `omhulsel`: het project waar hij uit kwam (zonder
 *   de andere patches), en welke module daarin de onze is
 */

const HP = 5.08;
export const typeIdVan = (/** @type {Paneel} */ paneel) => `omnium-${paneel.id}`;
const moduleIdVan = (/** @type {Paneel} */ paneel) => `mod_omnium_${paneel.id}`;
/** Onder welke module de standen van deze patch staan. */
const moduleIn = (/** @type {Paneel} */ paneel, /** @type {Patch|null|undefined} */ patch) => patch?.omhulsel?.moduleId || moduleIdVan(paneel);
const rackIdVan = (/** @type {Paneel} */ paneel) => `rack_omnium_${paneel.id}`;

/** Een control met een stand tussen 0 en 1; een schakelaar is aan of uit. */
const isRegelaar = (/** @type {{soort: string}} */ c) => c.soort === "knob" || c.soort === "slider";
/** De controls die in een patch horen: regelaars en schakelaars, zonder het afstellen. */
export const patchControls = (/** @type {Paneel} */ paneel) => Object.entries(paneel.controls).filter(([, c]) => !c.afstellen && (isRegelaar(c) || c.soort === "toggle")).map(([id]) => id);

const rond = (/** @type {number} */ x) => Math.round(x * 10) / 10;

/** De standen van het paneel als `controlState` van één module. */
export function naarControlState(/** @type {Paneel} */ paneel, /** @type {Standen} */ standen) {
  return Object.fromEntries(patchControls(paneel).map((id) => [id, isRegelaar(paneel.controls[id]) ? rond(Number(standen[id] ?? 0.5) * 100) : !!standen[id]]));
}

/** De standen die een patch zet. Wat er niet in staat (of geen getal is), blijft zoals het is. */
export function standenVan(/** @type {Paneel} */ paneel, /** @type {Patch} */ patch) {
  const staat = patch.controlState?.[moduleIn(paneel, patch)] || {};
  /** @type {Standen} */
  const uit = {};
  for (const id of patchControls(paneel)) {
    const w = staat[id];
    if (!isRegelaar(paneel.controls[id])) { if (typeof w === "boolean") uit[id] = w; }
    else if (typeof w === "number" && Number.isFinite(w)) uit[id] = Math.min(1, Math.max(0, w / 100));
  }
  return uit;
}

/** Wijkt het paneel af van de patch (een half procent telt niet)? */
export function isGewijzigd(/** @type {Paneel} */ paneel, /** @type {Patch} */ patch, /** @type {Standen} */ standen) {
  return Object.entries(standenVan(paneel, patch)).some(([id, w]) => (typeof w === "number" ? Math.abs(w - Number(standen[id] ?? 0.5)) > 0.005 : w !== !!standen[id]));
}

/** Een nieuwe patch uit de standen van nu. Met `uit`: een kopie daarvan, met alles wat wij niet kennen erbij. */
export function maakPatch(/** @type {Paneel} */ paneel, /** @type {Standen} */ standen, /** @type {{id: string, name: string, description?: string, uit?: Patch|null}} */ { id, name, description, uit = null }) {
  const { vast: _vast, ...rest } = uit || /** @type {any} */ ({});
  const module = moduleIn(paneel, uit);
  return /** @type {Patch} */ ({
    voiceCount: 1, rackIds: [rackIdVan(paneel)], connections: [], envelopes: [], lfos: [],
    ...rest,
    id, name, ...(description != null ? { description } : {}),
    controlState: { ...rest.controlState, [module]: { ...rest.controlState?.[module], ...naarControlState(paneel, standen) } },
  });
}

/**
 * Het paneel als moduletype van MusicBrain: controls, poorten en de plek van elk op het front met
 * de aansluitingen. Een module die MusicBrain niet kent blijft daar stil, maar is wel te zien en te bewaren.
 */
function moduleVan(/** @type {Paneel} */ paneel) {
  const front = paneel.fronts.find((f) => f.poorten) || paneel.fronts[0];
  const controls = Object.entries(paneel.controls).filter(([, c]) => isRegelaar(c) || c.soort === "toggle").map(([id, c]) => (isRegelaar(c)
    ? { kind: c.soort, ...(c.soort === "slider" ? { orientation: "v" } : {}), id, label: c.naam, min: 0, max: 100, defaultValue: 50, unit: "%", taper: "lin", size: front.controls[id]?.maat || "medium" }
    : { kind: "toggle", id, label: c.naam, defaultValue: false }));
  const ports = Object.entries(paneel.poorten).map(([id, p]) => ({ id, name: p.naam, signalType: p.signaal, direction: p.richting === "uit" ? "out" : "in" }));
  const plek = (/** @type {Record<string, {x: number, y: number}>} */ lijst = {}) => Object.fromEntries(Object.entries(lijst).map(([id, { x, y }]) => [id, { x, y }]));
  const visual = {
    hpWidth: Math.ceil(front.breedte / HP), heightMm: 128.5, texture: "aluminum",
    texts: front.vakken.map((v) => ({ x: v.x + 2, y: v.y + 4, text: v.naam, fontSize: 2.8 })),
    controlPlacements: plek(Object.fromEntries(Object.entries(front.controls).filter(([id]) => controls.some((c) => c.id === id)))), portPlacements: plek(front.poorten),
  };
  return {
    type: { id: typeIdVan(paneel), categoryId: "vco", variant: paneel.naam, notes: "Paneel uit Omnium Studio; het schema erachter staat in Omnium.", ports, controls },
    module: { id: moduleIdVan(paneel), typeId: typeIdVan(paneel), internal: false, name: paneel.naam, brand: "Omnium", visual },
  };
}

/** De inhoud van een `.patch.json` voor MusicBrain. Geeft een nieuw object; `vast` gaat niet mee. */
export function naarBestand(/** @type {Paneel} */ paneel, /** @type {Patch} */ patch) {
  const { vast: _vast, omhulsel, ...schoon } = patch;
  if (omhulsel) return { ...omhulsel.project, name: patch.name, patches: [schoon], activePatchId: patch.id, activeRackId: patch.rackIds?.[0] };
  const { type, module } = moduleVan(paneel);
  const rackId = rackIdVan(paneel);
  return {
    version: 2,
    name: patch.name,
    categories: [{ id: "vco", label: "VCO", kind: "vco" }],
    moduleTypes: [type],
    modules: [module],
    racks: [{ id: rackId, name: "Omnium", kind: "physical", rows: 1, hpPerRow: Math.max(84, module.visual.hpWidth), slots: [{ id: `slot_${paneel.id}`, moduleId: module.id, row: 0, hpOffset: 0 }] }],
    patches: [{ ...schoon, rackIds: [rackId] }],
    activeRackId: rackId,
    activePatchId: patch.id,
  };
}

/**
 * De patch uit een bestand van MusicBrain of van hier. De module is te herkennen aan haar type; haar
 * id kan anders zijn, want MusicBrain geeft bij het inlezen nieuwe id's.
 * @param {Paneel} paneel
 * @param {string} tekst
 * @param {(i: number) => string} nieuwId
 * @returns {Patch[]} elke patch in het bestand die deze module gebruikt
 * @throws {Error} met een melding voor de gebruiker
 */
export function uitBestand(paneel, tekst, nieuwId) {
  /** @type {any} */
  let d;
  try {
    d = JSON.parse(tekst);
  } catch {
    throw new Error("Dit bestand is geen geldige JSON.");
  }
  if (d?.version !== 2 || !Array.isArray(d.patches) || !Array.isArray(d.modules)) throw new Error("Dit is geen patch of project van MusicBrain (versie 2).");
  const onze = d.modules.filter((/** @type {any} */ m) => m?.typeId === typeIdVan(paneel)).map((/** @type {any} */ m) => m.id);
  const uit = [];
  for (const p of d.patches) {
    const moduleId = onze.find((/** @type {string} */ m) => p?.controlState?.[m]);
    if (!moduleId) continue;
    // Alleen wat deze patch gebruikt: zijn racks, de modules daarin en hun types. De rest vult
    // MusicBrain bij het laden zelf aan (zoals bij zijn eigen `slimSnapshot`).
    const racks = (d.racks || []).filter((/** @type {any} */ r) => p.rackIds?.includes(r.id));
    const inRack = new Set(racks.flatMap((/** @type {any} */ r) => (r.slots || []).map((/** @type {any} */ x) => x.moduleId)));
    const modules = d.modules.filter((/** @type {any} */ m) => inRack.has(m.id) || m.id === moduleId);
    const types = new Set(modules.map((/** @type {any} */ m) => m.typeId));
    const project = { version: 2, name: d.name, categories: d.categories || [], moduleTypes: (d.moduleTypes || []).filter((/** @type {any} */ t) => types.has(t.id)), modules, racks };
    const { vast: _vast, ...schoon } = p;
    uit.push({ ...schoon, id: nieuwId(uit.length), name: String(p.name || "Patch"), omhulsel: { moduleId, project } });
  }
  if (!uit.length) throw new Error(`Geen van de patches in dit bestand gebruikt de module ${paneel.naam}.`);
  return uit;
}

// ── Bewaren bij de gebruiker ─────────────────────────────────────────────

const sleutel = (/** @type {Paneel} */ paneel) => `studio05-patches-${paneel.id}`;

/** De eigen patches uit deze browser; onleesbaar of leeg geeft een lege lijst. */
export function leesEigen(/** @type {Paneel} */ paneel, /** @type {Pick<Storage, "getItem">|undefined} */ opslag = globalThis.localStorage) {
  try {
    const lijst = JSON.parse(opslag?.getItem(sleutel(paneel)) || "[]");
    return /** @type {Patch[]} */ (Array.isArray(lijst) ? lijst.filter((p) => p?.id && p?.name && p?.controlState) : []);
  } catch {
    return [];
  }
}

/** Schrijft de eigen patches weg. Gooit als de browser niet kan bewaren: dan moet de gebruiker dat weten. */
export function schrijfEigen(/** @type {Paneel} */ paneel, /** @type {Patch[]} */ lijst, /** @type {Pick<Storage, "setItem">|undefined} */ opslag = globalThis.localStorage) {
  if (!opslag) throw new Error("Deze browser heeft geen opslag.");
  opslag.setItem(sleutel(paneel), JSON.stringify(lijst));
}

// ── De patches die bij de Studio horen ───────────────────────────────────

/** @returns {Patch} */
const vast = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ description, /** @type {Record<string, number|boolean>} */ staat) => ({
  id: `vast:stem:${id}`, name, description, vast: true, voiceCount: 1, rackIds: ["rack_omnium_stem"], connections: [], envelopes: [], lfos: [], controlState: { mod_omnium_stem: staat },
});

/** Patches voor de stem. Gekozen op wat de live motor eruit laat komen (patches.test.js), niet op gehoor. */
export const STEM_PATCHES = [
  vast("bas", "Bas", "Donker en kort. Speel een of twee octaven lager.", { attack: 0, decay: 15, sustain: 45, release: 4, afsnijfrequentie: 32, resonantie: 35, lfoSnelheid: 50, lfoAan: false }),
  vast("lead", "Lead", "Helder, met wat resonantie. Het mod wheel geeft een langzame beweging in het filter.", { attack: 1, decay: 20, sustain: 80, release: 12, afsnijfrequentie: 65, resonantie: 45, lfoSnelheid: 80, lfoAan: true }),
  vast("pluk", "Pluk", "Slaat aan en sterft uit, ook als je de toets vasthoudt.", { attack: 0, decay: 10, sustain: 0, release: 8, afsnijfrequentie: 60, resonantie: 30, lfoSnelheid: 50, lfoAan: false }),
  vast("zwelling", "Zwelling", "Komt langzaam op en sterft lang uit. Houd de toetsen lang vast.", { attack: 60, decay: 40, sustain: 85, release: 75, afsnijfrequentie: 48, resonantie: 15, lfoSnelheid: 50, lfoAan: false }),
  vast("orgel", "Orgel", "Meteen aan, meteen uit, altijd even hard.", { attack: 0, decay: 0, sustain: 100, release: 2, afsnijfrequentie: 80, resonantie: 0, lfoSnelheid: 50, lfoAan: false }),
  vast("wobbel", "Wobbel", "De LFO duwt het filter open en dicht. Zet het mod wheel open.", { attack: 0, decay: 20, sustain: 90, release: 10, afsnijfrequentie: 38, resonantie: 65, lfoSnelheid: 90, lfoAan: true }),
];

/** De vaste patches van een paneel. */
export const vastePatches = (/** @type {Paneel} */ paneel) => (paneel.id === "stem" ? STEM_PATCHES : []);
