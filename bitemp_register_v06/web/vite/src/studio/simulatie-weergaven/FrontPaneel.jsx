/**
 * FrontPaneel — een front om op te spelen. De tekening komt van de gewone tekenaar, uit het model (profiel
 * Paneel); daaroverheen liggen de bespeelbare knoppen van de simulatieweergaven. Zo zijn het getekende en
 * het bespeelbare paneel hetzelfde.
 *
 * Het kent geen schakeling: `standen` geeft per control de stand op het paneel, `zet` meldt een nieuwe.
 * Een control die nergens aan gekoppeld is, staat er bleek en doet niets.
 */
import { useId, useMemo } from "react";
import { diagramSvg } from "../../diagramcore/tekenaar/index.js";
import { getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { registreerPaneel, PANEEL_ID } from "../../diagramprofielen/paneel/index.js";
import { maatMm, MM } from "../../diagramprofielen/paneel/vormen.js";
import { Weergave } from "./glyphs.jsx";
import { waardeTekst } from "./panelen.js";

registreerPaneel();

const ZACHT = "#6b7280";
/** Elementtype per soort weergave, voor de hoogte van een control (waar komt de waarde te staan). */
const TYPE = { knob: "draaiknop", slider: "schuif", toggle: "tuimelschakelaar", switch: "keuzeschakelaar", button: "drukknop", led: "led", display: "display", meter: "meter" };

/** Hoe de bespeelbare weergave eruitziet; de maten zijn die van paneel/vormen.js. */
function weergaveVan(c, maat) {
  switch (c.soort) {
    case "knob": return { soort: "knob", min: 0, max: 1, maat: maat || "medium", kleur: c.kleur };
    case "slider": return { soort: "slider", min: 0, max: 1, richting: "v", lengte: 18 };
    case "toggle": return { soort: "toggle", aanTekst: "", uitTekst: "" };
    case "switch": return { soort: "switch", standen: c.standen?.length ? c.standen : ["1", "2"] };
    case "button": return { soort: "button", vasthouden: true, maat: "medium" };
    case "led": return { soort: "led", kleur: c.kleur };
    case "meter": return { soort: "meter", stijl: "digitaal", eenheid: "V" };
    default: return { soort: c.soort };
  }
}

/** Wat er onder een control staat: de stand, of wat hij in het echt doet. */
function tekstVan(c, stand, gemeten) {
  if (c.soort === "knob" || c.soort === "slider") {
    const procent = `${Math.round(Number(stand ?? 0.5) * 100)}%`;
    return { stand: procent, toon: gemeten && c.waarden ? waardeTekst(c.waarden, Number(stand ?? 0.5)) : procent };
  }
  if (c.soort === "toggle") return { stand: stand ? "aan" : "uit", toon: stand ? "aan" : "uit" };
  return { stand: stand ? "aan" : "uit", toon: "" };
}

/**
 * @param {{staat: {elements: Record<string, any>, diagrams: Record<string, any>}, paneel: any, front: any,
 *   standen: Record<string, number|boolean|undefined>, gekoppeld: Record<string, unknown>,
 *   zet: (control: string, stand: number|boolean) => void, actief?: Record<string, boolean>, gemeten?: boolean, stijl?: any}} props
 *   `gekoppeld`: welke controls ergens aan hangen; `actief`: welke poorten oplichten; `gemeten`: toon ms en
 *   Hz in plaats van procenten
 */
export function FrontPaneel({ staat, paneel, front, standen, gekoppeld, zet, actief = {}, gemeten = false, stijl }) {
  const knip = `front-${useId()}`;
  const diagram = staat.diagrams[front.id];
  const plaat = diagram?.nodes.find((n) => staat.elements[n.elementId]?.elementType === "module");
  // Alleen de inhoud van de tekening: het kijkvenster hieronder is precies de plaat.
  const inhoud = useMemo(() => {
    if (!diagram) return "";
    const svg = diagramSvg({ diagram, elements: staat.elements, descriptor: getDiagramType(PANEEL_ID), idPrefix: "front" });
    return svg.slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.lastIndexOf("</svg>"));
  }, [diagram, staat.elements]);
  if (!plaat) return null;
  const { x: px, y: py } = plaat.position;
  const op = (p) => [px + p.x * MM, py + p.y * MM];
  return (
    <svg data-testid="simulatie-paneel" data-front={front.id} viewBox={`${px} ${py} ${plaat.size.width} ${plaat.size.height}`} role="group" aria-label={`Paneel ${paneel.naam}, ${front.naam}`} style={{ display: "block", width: "100%", userSelect: "none", ...stijl }}>
      {/* De getekende knoppen wijken voor de bespeelbare; hun namen blijven. */}
      <style>{".sim-front .paneel-figuur{display:none}"}</style>
      {/* Niets buiten de plaat: daar staat op het canvas de naam van de module. */}
      <defs><clipPath id={knip}><rect x={px} y={py} width={plaat.size.width} height={plaat.size.height} /></clipPath></defs>
      <g className="sim-front" pointerEvents="none" clipPath={`url(#${knip})`} dangerouslySetInnerHTML={{ __html: inhoud }} />
      {Object.entries(front.controls).map(([id, p]) => {
        const c = paneel.controls[id];
        const [x, y] = op(p);
        const los = !(id in gekoppeld);
        const t = tekstVan(c, standen[id], gemeten);
        const onder = maatMm({ elementType: TYPE[c.soort], data: { maat: p.maat, standen: (c.standen || []).join(",") } }).h / 2;
        const aan = c.aan ? ` (${c.aan} in het schema)` : "";
        return (
          <g key={id} data-control={id} data-stand={t.stand} data-los={los ? "ja" : undefined} opacity={los ? 0.45 : 1} transform={`translate(${x} ${y}) scale(${MM})`}>
            <title>{los ? `${c.naam}: hangt nog nergens aan. Koppel hem in de realisatie van dit paneel.` : `${c.naam}: ${t.toon && t.toon !== t.stand ? `${t.toon} ${c.waarden?.wat} (knop op ${t.stand})` : t.stand}. ${c.uitleg || ""}${aan}`}</title>
            <Weergave weergave={weergaveVan(c, p.maat)} x={0} y={0} waarde={standen[id] ?? (c.soort === "knob" || c.soort === "slider" ? 0.5 : null)} opWijzig={los || c.soort === "switch" ? undefined : (w) => zet(id, w)} />
            {t.toon && <text x={0} y={onder + 7.4} fontSize={2.5} textAnchor="middle" fill={ZACHT} data-waarde-tekst="">{t.toon}</text>}
          </g>
        );
      })}
      {Object.entries(front.poorten || {}).map(([id, p]) => {
        const c = paneel.poorten[id];
        const [x, y] = op(p);
        return (
          <g key={id} data-poort={id} data-actief={actief[id] ? "ja" : "nee"}>
            <title>{`${c.naam}: ${c.signaal} ${c.richting}${c.aan ? ` (${c.aan} in het schema)` : ""}`}</title>
            <circle cx={x} cy={y} r={4 * MM} fill="transparent" />
            {actief[id] && <circle cx={x} cy={y} r={2.4 * MM} fill="#22d3ee" />}
          </g>
        );
      })}
    </svg>
  );
}
