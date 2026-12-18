/**
 * simulatieSubject — wat de activiteit Simulatie doorrekent: een proces (BPMN met DMN, zoals het
 * was), een WASM-module (proef, 18-12) of een schakeling (plan "Simulatie van software en hardware" §5.9, Mark 13-12). Bewust een
 * klein los bestand: de activiteit wisselt hierop, en het scherm voor de schakeling
 * (activities/simulatieSchakeling.jsx) wordt pas geladen als iemand "schakeling" kiest.
 */
import { create } from "zustand";

const SLEUTEL = "studio-simulatie-subject";
const lees = () => {
  try {
    const bewaard = globalThis.localStorage?.getItem(SLEUTEL);
    return bewaard === "schakeling" || bewaard === "module" ? bewaard : "proces";
  } catch {
    return "proces";
  }
};

export const useSimulatieSubject = create((set) => ({
  subject: lees(),
  kies: (subject) => {
    try {
      globalThis.localStorage?.setItem(SLEUTEL, subject);
    } catch {
      /* geen opslag: dan alleen voor deze sessie */
    }
    set({ subject });
  },
}));

const SUBJECTEN = [
  ["proces", "Proces", "Een BPMN-proces met zijn beslistabellen"],
  ["schakeling", "Schakeling", "Een elektronisch schema, doorgerekend in de tijd"],
  ["module", "Module", "Proef: een WASM-module van MusicBrain laten klinken"],
];

/** De keuze bovenaan de zijbalk van de activiteit. */
export function SubjectKeuze() {
  const subject = useSimulatieSubject((s) => s.subject);
  const kies = useSimulatieSubject((s) => s.kies);
  return (
    <div data-testid="simulatie-subject" style={{ display: "flex", gap: 4, padding: "8px 10px 6px", borderBottom: "1px solid var(--s-border, #e2e8f0)" }}>
      {SUBJECTEN.map(([id, label, titel]) => (
        <button
          key={id}
          type="button"
          title={titel}
          data-testid={`simulatie-subject-${id}`}
          aria-pressed={subject === id}
          onClick={() => kies(id)}
          style={{
            flex: 1,
            padding: "3px 8px",
            fontSize: 12,
            borderRadius: 4,
            cursor: "pointer",
            border: subject === id ? "1px solid #6366f1" : "1px solid var(--s-border, #cbd5e1)",
            background: subject === id ? "linear-gradient(90deg, #60a5fa, #6366f1)" : "var(--s-panel-head, #eceef2)",
            color: subject === id ? "#fff" : "var(--s-fg, #1f2937)",
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
