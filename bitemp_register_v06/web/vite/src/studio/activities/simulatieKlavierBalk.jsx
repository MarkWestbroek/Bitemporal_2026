/**
 * Het schermtoetsenbord onder het schema (Mark 17-12): spelen met de muis of een vinger (glijden
 * wisselt de noot) of met de lettertoetsen A W S E D F T G Y H U J K O L; + en − verschuiven het
 * klavier een octaaf. De letters gelden zolang het klavier in beeld is en je niet in een veld typt.
 *
 * Het klavier weet niets van de schakeling: `speel(bron, noot)` meldt wat er ingedrukt of (met
 * null) losgelaten is, `noot` is wat er klinkt (ook als een midi-keyboard speelt).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { eersteNoot, isTypveld, klavierToetsen, klemOctaaf, LETTERS, OCTAAF_MAX, OCTAAF_MIN, octaafStap, toetsOp, WIT_B, WIT_H } from "./simulatieKlavier.js";

const OCTAAF_SLEUTEL = "studio05-klavier-octaaf";
const BREEDTE = 15 * WIT_B;

function bewaardOctaaf() {
  try {
    const t = localStorage.getItem(OCTAAF_SLEUTEL);
    return t === null || !Number.isFinite(Number(t)) ? 4 : klemOctaaf(Number(t));
  } catch {
    return 4;
  }
}

/** @param {{noot: number|null, speel: (bron: string, noot: number|null) => void, tekst: string,
 *   modwiel?: number|null, zetModwiel?: (w: number) => void, extra?: any}} props `modwiel` (0–1): null = geen mod wheel;
 *   `extra`: iets achteraan op de balk (de knop *Los*) */
export function KlavierBalk({ noot, speel, tekst, modwiel = null, zetModwiel, extra = null }) {
  const [octaaf, zetOctaaf] = useState(bewaardOctaaf);
  const toetsen = useMemo(() => klavierToetsen(octaaf), [octaaf]);
  const vak = useRef(/** @type {HTMLDivElement|null} */ (null));
  const svg = useRef(/** @type {SVGSVGElement|null} */ (null));
  // Wat er nu vastgehouden wordt: bron → noot. Loslaten gaat op de bron, dus een octaafwissel met
  // een toets ingedrukt laat geen noot hangen.
  const vast = useRef(/** @type {Map<string, number>} */ (new Map()));

  const druk = (bron, n) => {
    if (vast.current.get(bron) === n) return;
    vast.current.set(bron, n);
    speel(bron, n);
  };
  const los = (bron) => {
    if (vast.current.delete(bron)) speel(bron, null);
  };
  const schuif = (stap) =>
    zetOctaaf((o) => {
      const nieuw = klemOctaaf(o + stap);
      try {
        localStorage.setItem(OCTAAF_SLEUTEL, String(nieuw));
      } catch {
        /* geen opslag: het octaaf geldt dan tot je weggaat */
      }
      return nieuw;
    });

  // De luisteraars hangen één keer; ze lezen de laatste stand hieruit.
  const nu = useRef({ octaaf, druk, los, schuif });
  nu.current = { octaaf, druk, los, schuif };
  useEffect(() => {
    const neer = (/** @type {KeyboardEvent} */ e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented || isTypveld(e.target)) return;
      if (!vak.current?.getClientRects().length) return; // de activiteit is niet in beeld (ook goed in een los venster)
      const stap = octaafStap(e.key);
      const i = LETTERS[e.code];
      if (!stap && i == null) return;
      e.preventDefault();
      if (e.repeat) return;
      if (stap) nu.current.schuif(stap);
      else nu.current.druk(`toets:${e.code}`, eersteNoot(nu.current.octaaf) + i);
    };
    // Loslaten telt altijd, ook als de focus intussen in een veld staat.
    const op = (/** @type {KeyboardEvent} */ e) => nu.current.los(`toets:${e.code}`);
    const alles = () => [...vast.current.keys()].forEach((b) => nu.current.los(b));
    window.addEventListener("keydown", neer);
    window.addEventListener("keyup", op);
    window.addEventListener("blur", alles);
    return () => {
      window.removeEventListener("keydown", neer);
      window.removeEventListener("keyup", op);
      window.removeEventListener("blur", alles);
      alles();
    };
  }, []);

  const toetsBij = (e) => {
    const r = /** @type {SVGSVGElement} */ (svg.current).getBoundingClientRect();
    return toetsOp(toetsen, ((e.clientX - r.left) * BREEDTE) / r.width, ((e.clientY - r.top) * WIT_H) / r.height);
  };
  const einde = (e) => los(`muis:${e.pointerId}`);
  const knop = { width: 30, height: 28, fontSize: 16, fontWeight: 700, borderRadius: 4, border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-panel-head, #eceef2)", color: "var(--s-fg, #1f2937)", cursor: "pointer" };
  return (
    <div ref={vak} data-testid="simulatie-klavier" data-octaaf={octaaf} data-klinkt={noot ?? ""} style={{ borderTop: "1px solid var(--s-border, #e2e8f0)", padding: "6px 12px", display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
      {modwiel != null && (
        <label style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: 11, color: "var(--s-fg-muted, #64748b)" }} title="Het mod wheel: hoe diep de LFO werkt. CC 1 van een midi-keyboard doet hetzelfde.">
          <input type="range" data-testid="simulatie-klavier-mod" min={0} max={127} step={1} value={Math.round(modwiel * 127)} onChange={(e) => zetModwiel?.(Number(e.target.value) / 127)} style={{ writingMode: "vertical-lr", direction: "rtl", height: 64, width: 18 }} />
          Mod
        </label>
      )}
      <button type="button" data-testid="simulatie-klavier-lager" style={knop} disabled={octaaf <= OCTAAF_MIN} onClick={() => schuif(-1)} title="Een octaaf lager (toets −)" aria-label="Een octaaf lager">−</button>
      <svg
        ref={svg}
        viewBox={`0 0 ${BREEDTE} ${WIT_H}`}
        tabIndex={0}
        role="group"
        aria-label={`Toetsenbord vanaf C${octaaf}`}
        style={{ flex: "0 1 480px", minWidth: 0, /* de tekst ernaast wisselt van lengte: het klavier mag daar niet van verschuiven */ height: "auto", aspectRatio: `${BREEDTE} / ${WIT_H}`, touchAction: "none", userSelect: "none", cursor: "pointer", outline: "none" }}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          // De focus hierheen: stond ze in een veld, dan werken de letters daarna ook.
          e.currentTarget.focus({ preventScroll: true });
          const t = toetsBij(e);
          if (!t) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          druk(`muis:${e.pointerId}`, t.noot);
        }}
        onPointerMove={(e) => {
          if (!vast.current.has(`muis:${e.pointerId}`)) return;
          const t = toetsBij(e);
          if (t) druk(`muis:${e.pointerId}`, t.noot);
        }}
        onPointerUp={einde}
        onPointerCancel={einde}
        onLostPointerCapture={einde}
      >
        <title>Muis of vinger (glijden mag), of de letters op de toetsen; + en − voor een octaaf</title>
        {[...toetsen].sort((a, b) => Number(a.zwart) - Number(b.zwart)).map((t) => {
          const aan = t.noot === noot;
          return (
            <g key={t.noot} data-noot={t.noot} data-aan={aan ? "ja" : "nee"} pointerEvents="none">
              <rect x={t.x + 0.4} y={0.4} width={t.b - 0.8} height={t.h - 0.8} rx={1.5} fill={aan ? "#22d3ee" : t.zwart ? "#1f2937" : "#fafafa"} stroke="#1f2937" strokeWidth={0.8} />
              {t.letter && <text x={t.x + t.b / 2} y={t.zwart ? t.h - 8 : t.h - 18} fontSize={8} textAnchor="middle" fill={t.zwart && !aan ? "#e5e7eb" : "#475569"}>{t.letter}</text>}
              {t.noot % 12 === 0 && <text x={t.x + t.b / 2} y={t.h - 5} fontSize={9} fontWeight={700} textAnchor="middle" fill="#1f2937">C{t.noot / 12 - 1}</text>}
            </g>
          );
        })}
      </svg>
      <button type="button" data-testid="simulatie-klavier-hoger" style={knop} disabled={octaaf >= OCTAAF_MAX} onClick={() => schuif(1)} title="Een octaaf hoger (toets +)" aria-label="Een octaaf hoger">+</button>
      <span data-testid="simulatie-klavier-noot" style={{ flex: "1 1 0", minWidth: 110, fontSize: 12, color: "var(--s-fg-muted, #64748b)", fontVariantNumeric: "tabular-nums" }}>{tekst}</span>
      {extra}
    </div>
  );
}
