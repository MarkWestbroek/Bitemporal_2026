/**
 * useUIStore — Zustand store voor IDE UI-state.
 *
 * Bevat selectie, clipboard, actief diagram, layout-voorkeuren, thema, etc.
 * Wordt NIET gepersisteerd (behalve layout en thema).
 */
import { create } from "zustand";

const THEMA_SLEUTEL = "ide-theme";
/** Sleutels die Studio en IDE zelf bewaren: staat er een, dan is deze browser al eerder gebruikt. */
const GEBRUIKT = ["studio-shell", "studio-modelleren", "ide-model-store", "ide-layout"];

/**
 * Het thema bij het openen (17-12-2026, Mark: "nieuwe accounts krijgen eerst licht"). Een gemaakte
 * keuze gaat voor. Zonder keuze: licht, behalve in een browser die al in gebruik was toen donker nog
 * de standaard was; die houdt wat ze had. De uitkomst wordt meteen bewaard, want na het eerste
 * gebruik is "nieuw" niet meer van "al in gebruik" te onderscheiden.
 * @param {Pick<Storage, "getItem"|"setItem">} opslag
 * @returns {"light"|"dark"}
 */
export function beginThema(opslag) {
  try {
    const bewaard = opslag.getItem(THEMA_SLEUTEL);
    if (bewaard === "light" || bewaard === "dark") return bewaard;
    const thema = GEBRUIKT.some((k) => opslag.getItem(k) !== null) ? "dark" : "light";
    opslag.setItem(THEMA_SLEUTEL, thema);
    return thema;
  } catch {
    return "light";
  }
}

const useUIStore = create((set) => ({
  // === Thema ===
  /** "dark" | "light" — persisteert in localStorage */
  theme: beginThema(globalThis.localStorage),

  toggleTheme: () =>
    set((state) => {
      const next = state.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem(THEMA_SLEUTEL, next); } catch { /* ignore */ }
      return { theme: next };
    }),

  // === Selectie ===
  /** ID van het geselecteerde model-element (voor details panel + browser highlight) */
  selectedElementId: null,
  /** ID van de geselecteerde edge (voor edge details panel) */
  selectedEdgeId: null,
  /** Verhoogt bij elke selectie-actie, ook als hetzelfde element opnieuw wordt aangeklikt */
  selectieVersie: 0,
  /** ID van het actieve diagram (dat focus heeft) */
  activeDiagramId: null,
  /** Actief domein-filter (null = alles zichtbaar) */
  actiefDomein: null,

  // === Clipboard ===
  clipboard: null, // { type: "copy"|"cut", elementIds: string[] }

  // === Acties ===
  setSelectedElementId: (id) =>
    set((state) => ({
      selectedElementId: id,
      selectedEdgeId: null,
      selectieVersie: state.selectieVersie + 1,
    })),

  setSelectedEdgeId: (id) =>
    set((state) => ({
      selectedEdgeId: id,
      selectedElementId: null,
      selectieVersie: state.selectieVersie + 1,
    })),

  clearSelection: () =>
    set((state) => ({
      selectedElementId: null,
      selectedEdgeId: null,
      selectieVersie: state.selectieVersie + 1,
    })),

  setActiveDiagramId: (id) => set({ activeDiagramId: id }),

  setActiefDomein: (domein) => set({ actiefDomein: domein }),

  setClipboard: (clipboard) => set({ clipboard }),
}));

export default useUIStore;
