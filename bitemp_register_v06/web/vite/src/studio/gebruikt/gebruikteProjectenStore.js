// @ts-check
/**
 * gebruikteProjectenStore — de **geladen** gebruikte projecten (plan "2026-12-10 Gebruikte
 * projecten", fase 1). Welke projecten het werkproject gebruikt staat in het werkproject zelf
 * (`structuur.gebruikt`, de Modelleren-store); hier staat hun inhoud, alleen-lezen en los van de
 * stores van het werkproject.
 *
 * Per project: `{ id, naam, status: "laden" | "geladen" | "fout" | "ontbreekt", stand?, index?,
 * fout?, geladenOp? }`. `ontbreekt`: de regel noemt een project uit een bestand dat in deze
 * browser niet (meer) geladen is; de gebruiker kiest het bestand opnieuw.
 *
 * Fase 1 laadt het hele project (snapshot plus de operaties daarna) en leidt de index hier af; de
 * server levert de index later los, per uitgebrachte versie (plan §7, fase 4).
 */
import { create } from "zustand";
import { standUitWerkbestand, maakIndex, standUitIndex, indexAlsLijst, metElementen, nogOpTeHalen } from "./gebruiktProject.js";

/**
 * @typedef {Object} GeladenProject
 * @property {string} id
 * @property {string} naam
 * @property {"laden"|"geladen"|"fout"|"ontbreekt"} status
 * @property {import("./gebruiktProject.js").GebruikteStand} [stand]
 * @property {ReturnType<typeof maakIndex>} [index]
 * @property {string} [fout]
 * @property {number} [geladenOp]
 * @property {string} [versie] - gepind (fase 4): de uitgebrachte versie
 * @property {string} [lijn]
 * @property {import("./gebruiktProject.js").UitgaveIndex} [uitgave] - de volledige index van de uitgave
 * @property {boolean} [volledig] - gepind en de hele uitgave is geladen (niet alleen de index)
 */

export const useGebruikteProjecten = create((set) => ({
  /** @type {Record<string, GeladenProject>} */
  projecten: {},
  /** @param {GeladenProject} p */
  zet: (p) => set((s) => ({ projecten: { ...s.projecten, [p.id]: p } })),
  /** @param {string} id */
  wis: (id) =>
    set((s) => {
      if (!s.projecten[id]) return {};
      const projecten = { ...s.projecten };
      delete projecten[id];
      return { projecten };
    }),
  leeg: () => set({ projecten: {} }),
}));

/** De stand van een geladen gebruikt project, of null. */
export function standVanGebruikt(projectId) {
  const p = useGebruikteProjecten.getState().projecten[projectId];
  return p?.status === "geladen" ? p.stand || null : null;
}

/** Zet een stand als geladen. */
function zetGeladen(stand) {
  useGebruikteProjecten.getState().zet({ id: stand.project.id, naam: stand.project.naam, status: "geladen", stand, index: maakIndex(stand), geladenOp: Date.now() });
  return stand;
}

/**
 * Laad een gebruikt project van de server: de snapshot en alle operaties daarna.
 *
 * @param {string} id
 * @param {{haalProject: (id: string) => Promise<any>, haalOps: (id: string, vanaf?: number, limiet?: number) => Promise<any>, naam?: string}} api
 * @returns {Promise<import("./gebruiktProject.js").GebruikteStand>}
 */
export async function laadGebruiktProject(id, { haalProject, haalOps, naam = id }) {
  const st = useGebruikteProjecten.getState();
  st.zet({ ...(st.projecten[id] || {}), id, naam: st.projecten[id]?.naam || naam, status: "laden" });
  try {
    for (let poging = 0; poging < 3; poging += 1) {
      const p = await haalProject(id);
      const inhoud = typeof p?.inhoud === "string" ? JSON.parse(p.inhoud) : p?.inhoud || {};
      const ops = [];
      let vanaf = p?.tot_volgnummer || 0;
      let opnieuw = false;
      for (;;) {
        const d = await haalOps(id, vanaf, 1000);
        if (d?.snapshotNodig) { opnieuw = true; break; }
        ops.push(...(d?.ops || []));
        vanaf = d?.laatste ?? vanaf;
        if (!d?.meer) break;
      }
      if (opnieuw) continue;
      const stand = standUitWerkbestand({ ...inhoud, project: { ...(inhoud.project || {}), id, naam: p?.naam || inhoud.project?.naam || naam } }, ops);
      return zetGeladen(stand);
    }
    throw new Error("Het project werd tijdens het laden steeds gecompacteerd; probeer het zo nog eens.");
  } catch (e) {
    const fout = String(/** @type {any} */ (e)?.message || e);
    useGebruikteProjecten.getState().zet({ id, naam: useGebruikteProjecten.getState().projecten[id]?.naam || naam, status: "fout", fout });
    throw e;
  }
}

/**
 * Een gebruikt project uit een werkbestand (een geëxporteerd project): voor lokaal werken zonder
 * server. Blijft alleen in het geheugen van deze tab.
 * @param {any} werkbestand
 */
export function zetGebruiktUitBestand(werkbestand) {
  return zetGeladen(standUitWerkbestand(werkbestand, []));
}

// ── Fase 4: een gepinde, uitgebrachte versie (plan §16) ──────────────────────────────────────

/** Elementen die al gevraagd zijn (per project), zodat een tweede vraag niet nog eens ophaalt. */
const _bezig = new Map();

/**
 * Laad een gepinde versie: alleen de index. Elementen komen erbij met `vraagElementen`.
 * @param {{id: string, naam: string, lijn: string, versie: string}} regel
 * @param {{modelIndex: (lijn: string, versie: string) => Promise<any>}} api
 */
export async function laadGepind(regel, { modelIndex }) {
  const st = useGebruikteProjecten.getState();
  st.zet({ id: regel.id, naam: regel.naam, status: "laden", lijn: regel.lijn, versie: regel.versie });
  try {
    const index = await modelIndex(regel.lijn, regel.versie);
    if (!index || index.formaat !== 1) throw new Error(`De index van ${regel.naam} ${regel.versie} heeft een onbekende vorm (formaat ${index?.formaat ?? "?"}); werk de Studio bij.`);
    const stand = standUitIndex(index, regel.id);
    useGebruikteProjecten.getState().zet({ id: regel.id, naam: index.naam || regel.naam, status: "geladen", stand, index: indexAlsLijst(index), uitgave: index, lijn: regel.lijn, versie: regel.versie, geladenOp: Date.now() });
    return stand;
  } catch (e) {
    useGebruikteProjecten.getState().zet({ id: regel.id, naam: regel.naam, status: "fout", fout: String(/** @type {any} */ (e)?.message || e), lijn: regel.lijn, versie: regel.versie });
    throw e;
  }
}

/**
 * Zorg dat deze elementen van een gepind project geladen zijn (plus de relaties tussen hen uit de
 * index). Een project dat in zijn geheel geladen is (laatste stand) heeft niets nodig. Gooit niet;
 * een fout blijft bij het project staan.
 * @param {string} projectId
 * @param {{profielId: string, elementId: string}[]} refs
 * @param {{modelElementen: (lijn: string, versie: string, ids: string[]) => Promise<Record<string, any>>}} api
 */
export async function vraagElementen(projectId, refs, { modelElementen }) {
  const p = useGebruikteProjecten.getState().projecten[projectId];
  if (p?.status !== "geladen" || !p.uitgave || !refs?.length) return;
  const ids = nogOpTeHalen(p.uitgave, p.stand, refs).filter((s) => !_bezig.get(projectId)?.has(s));
  if (!ids.length) return;
  const bezig = _bezig.get(projectId) || new Set();
  ids.forEach((s) => bezig.add(s));
  _bezig.set(projectId, bezig);
  try {
    const elementen = await modelElementen(p.lijn, p.versie, ids);
    const nu = useGebruikteProjecten.getState().projecten[projectId];
    if (nu?.status === "geladen" && nu.versie === p.versie) useGebruikteProjecten.getState().zet({ ...nu, stand: metElementen(nu.stand, elementen) });
  } catch (e) {
    const nu = useGebruikteProjecten.getState().projecten[projectId];
    if (nu) useGebruikteProjecten.getState().zet({ ...nu, fout: `Elementen niet op te halen: ${String(/** @type {any} */ (e)?.message || e)}` });
  } finally {
    ids.forEach((s) => bezig.delete(s));
  }
}

/** Volledige uitgaven die al gevraagd zijn (per project): één verzoek tegelijk. */
const _volledigBezig = new Map();

/**
 * Laad een gepinde versie in zijn geheel (12-12): de index heeft de diagrammen alleen bij naam,
 * en wie een diagram van een gebruikt project opent, wil de inhoud. Een project dat al in zijn
 * geheel geladen is (laatste stand, bestand, of eerder volledig) geeft meteen zijn stand.
 * @param {string} projectId
 * @param {{modelUitgave: (lijn: string, versie: string) => Promise<any>}} api
 * @returns {Promise<import("./gebruiktProject.js").GebruikteStand|null>}
 */
export function laadVolledig(projectId, { modelUitgave }) {
  const p = useGebruikteProjecten.getState().projecten[projectId];
  if (p?.status !== "geladen") return Promise.resolve(null);
  if (!p.uitgave || p.volledig) return Promise.resolve(p.stand || null);
  if (_volledigBezig.has(projectId)) return _volledigBezig.get(projectId);
  const belofte = (async () => {
    try {
      const u = await modelUitgave(/** @type {string} */ (p.lijn), /** @type {string} */ (p.versie));
      const inhoud = typeof u?.inhoud === "string" ? JSON.parse(u.inhoud) : u?.inhoud;
      if (!inhoud || typeof inhoud !== "object") throw new Error(`De uitgave ${p.versie} van ${p.naam} heeft geen inhoud.`);
      const stand = standUitWerkbestand({ ...inhoud, project: { ...(inhoud.project || {}), id: projectId, naam: p.naam } }, []);
      const nu = useGebruikteProjecten.getState().projecten[projectId];
      if (nu?.status === "geladen" && nu.versie === p.versie) useGebruikteProjecten.getState().zet({ ...nu, stand, volledig: true, fout: undefined });
      return stand;
    } catch (e) {
      const nu = useGebruikteProjecten.getState().projecten[projectId];
      if (nu) useGebruikteProjecten.getState().zet({ ...nu, fout: `Uitgave niet op te halen: ${String(/** @type {any} */ (e)?.message || e)}` });
      return null;
    } finally {
      _volledigBezig.delete(projectId);
    }
  })();
  _volledigBezig.set(projectId, belofte);
  return belofte;
}

/**
 * Breng de geladen projecten in lijn met de regels van het werkproject: wat niet meer gebruikt
 * wordt gaat weg, wat nog niet geladen is wordt geladen (van de server), en een project uit een
 * bestand dat hier niet geladen is heet `ontbreekt`. Fouten bij het laden blijven per project
 * staan (status `fout`); deze functie gooit niet.
 *
 * Een gepinde regel (met `versie`) laadt de index van die uitgave (fase 4); een andere versie dan
 * die geladen is, laadt opnieuw.
 *
 * @param {Record<string, import("./gebruiktProject.js").GebruiktRegel>} regels
 * @param {{haalProject: (id: string) => Promise<any>, haalOps: (id: string, vanaf?: number, limiet?: number) => Promise<any>, modelIndex?: (lijn: string, versie: string) => Promise<any>}} api
 * @returns {Promise<void>}
 */
export async function synchroniseerGebruikt(regels, api) {
  const st = useGebruikteProjecten.getState();
  for (const id of Object.keys(st.projecten)) if (!regels?.[id]) st.wis(id);
  const werk = [];
  for (const regel of Object.values(regels || {})) {
    const nu = useGebruikteProjecten.getState().projecten[regel.id];
    if (regel.versie && !regel.concept) {
      if (nu && (nu.status === "geladen" || nu.status === "laden") && nu.versie === regel.versie) continue;
      if (api.modelIndex) werk.push(laadGepind(/** @type {any} */ (regel), { modelIndex: api.modelIndex }).catch(() => {}));
      continue;
    }
    if (nu && (nu.status === "geladen" || nu.status === "laden")) continue;
    if (regel.bron === "bestand") {
      if (!nu) useGebruikteProjecten.getState().zet({ id: regel.id, naam: regel.naam, status: "ontbreekt" });
      continue;
    }
    werk.push(laadGebruiktProject(regel.id, { ...api, naam: regel.naam }).catch(() => {}));
  }
  await Promise.all(werk);
}
