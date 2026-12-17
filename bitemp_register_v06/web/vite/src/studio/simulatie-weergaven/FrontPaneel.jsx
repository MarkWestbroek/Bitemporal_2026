/**
 * FrontPaneel — een front van een paneel (panelen.js), getekend met de knoppen en schakelaars van de
 * simulatieweergaven. Eén SVG in millimeters, die meeschaalt met de ruimte. Het kent geen schakeling:
 * `standen` geeft per control de stand op het paneel, `zet` meldt een nieuwe.
 */
import { Weergave } from "./glyphs.jsx";
import { waardeTekst } from "./panelen.js";

const KNOP_ONDER = { small: 3.2, medium: 5.5, large: 8.5 };
const INKT = "#1f2937", ZACHT = "#6b7280";

/**
 * @param {{paneel: import("./panelen.js").Paneel, front: import("./panelen.js").Front,
 *   standen: Record<string, number|boolean|undefined>, zet: (control: string, stand: number|boolean) => void,
 *   actief?: Record<string, boolean>, gemeten?: boolean, stijl?: any}} props `actief`: welke poorten oplichten;
 *   `gemeten`: toon ms en Hz in plaats van procenten
 */
export function FrontPaneel({ paneel, front, standen, zet, actief = {}, gemeten = false, stijl }) {
  return (
    <svg data-testid="simulatie-paneel" data-front={front.id} viewBox={`0 0 ${front.breedte} ${front.hoogte}`} role="group" aria-label={`Paneel ${paneel.naam}, ${front.naam}`} style={{ display: "block", width: "100%", userSelect: "none", ...stijl }}>
      <rect x={0.3} y={0.3} width={front.breedte - 0.6} height={front.hoogte - 0.6} rx={2} fill="#d4d4d8" stroke="#71717a" strokeWidth={0.4} />
      {front.vakken.map((v) => (
        <g key={v.naam}>
          <rect x={v.x} y={v.y} width={v.b} height={v.h} rx={1.5} fill="#e4e4e7" stroke="#a1a1aa" strokeWidth={0.25} />
          <text x={v.x + 2} y={v.y + 4} fontSize={2.8} fontWeight={700} fill={ZACHT}>{v.naam}</text>
        </g>
      ))}
      {Object.entries(front.controls).map(([id, p]) => {
        const c = paneel.controls[id], stand = standen[id], maat = p.maat || "medium";
        const onder = p.y + (c.soort === "knob" ? KNOP_ONDER[maat] : 5.5);
        const waarde = c.soort === "knob" ? `${Math.round(Number(stand ?? 0.5) * 100)}%` : stand ? "aan" : "uit";
        const echt = gemeten && c.waarden ? waardeTekst(c.waarden, Number(stand ?? 0.5)) : null;
        return (
          <g key={id} data-control={id} data-stand={waarde}>
            <title>{`${c.naam}: ${echt ? `${echt} ${c.waarden?.wat} (knop op ${waarde})` : waarde}. ${c.uitleg} (${c.aan} in het schema)`}</title>
            <Weergave
              weergave={c.soort === "knob" ? { soort: "knob", min: 0, max: 1, maat } : { soort: "toggle", aanTekst: "", uitTekst: "" }}
              x={p.x}
              y={p.y}
              waarde={c.soort === "knob" ? Number(stand ?? 0.5) : !!stand}
              opWijzig={(w) => zet(id, w)}
            />
            <text x={p.x} y={onder + 4.2} fontSize={3.1} fontWeight={600} textAnchor="middle" fill={INKT}>{c.naam}</text>
            <text x={p.x} y={onder + 7.4} fontSize={2.5} textAnchor="middle" fill={ZACHT} data-waarde-tekst="">{echt || waarde}</text>
          </g>
        );
      })}
      {Object.entries(front.poorten || {}).map(([id, p]) => {
        const c = paneel.poorten[id];
        return (
          <g key={id} data-poort={id} data-actief={actief[id] ? "ja" : "nee"}>
            <title>{`${c.naam}: ${c.signaal} ${c.richting}`}</title>
            <circle cx={p.x} cy={p.y} r={4.2} fill="#a1a1aa" stroke="#52525b" strokeWidth={0.4} />
            <circle cx={p.x} cy={p.y} r={2.4} fill={actief[id] ? "#22d3ee" : "#18181b"} />
            <text x={p.x} y={p.y + 8.4} fontSize={2.9} fontWeight={600} textAnchor="middle" fill={INKT}>{c.naam}</text>
            <text x={p.x} y={p.y + 11.6} fontSize={2.3} textAnchor="middle" fill={ZACHT}>{`${c.signaal} ${c.richting}`}</text>
          </g>
        );
      })}
    </svg>
  );
}
