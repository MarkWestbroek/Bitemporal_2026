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
import { standUitWerkbestand, maakIndex } from "./gebruiktProject.js";

/**
 * @typedef {Object} GeladenProject
 * @property {string} id
 * @property {string} naam
 * @property {"laden"|"geladen"|"fout"|"ontbreekt"} status
 * @property {import("./gebruiktProject.js").GebruikteStand} [stand]
 * @property {ReturnType<typeof maakIndex>} [index]
 * @property {string} [fout]
 * @property {number} [geladenOp]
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

/**
 * Breng de geladen projecten in lijn met de regels van het werkproject: wat niet meer gebruikt
 * wordt gaat weg, wat nog niet geladen is wordt geladen (van de server), en een project uit een
 * bestand dat hier niet geladen is heet `ontbreekt`. Fouten bij het laden blijven per project
 * staan (status `fout`); deze functie gooit niet.
 *
 * @param {Record<string, import("./gebruiktProject.js").GebruiktRegel>} regels
 * @param {{haalProject: (id: string) => Promise<any>, haalOps: (id: string, vanaf?: number, limiet?: number) => Promise<any>}} api
 * @returns {Promise<void>}
 */
export async function synchroniseerGebruikt(regels, api) {
  const st = useGebruikteProjecten.getState();
  for (const id of Object.keys(st.projecten)) if (!regels?.[id]) st.wis(id);
  const werk = [];
  for (const regel of Object.values(regels || {})) {
    const nu = useGebruikteProjecten.getState().projecten[regel.id];
    if (nu && (nu.status === "geladen" || nu.status === "laden")) continue;
    if (regel.bron === "bestand") {
      if (!nu) useGebruikteProjecten.getState().zet({ id: regel.id, naam: regel.naam, status: "ontbreekt" });
      continue;
    }
    werk.push(laadGebruiktProject(regel.id, { ...api, naam: regel.naam }).catch(() => {}));
  }
  await Promise.all(werk);
}
