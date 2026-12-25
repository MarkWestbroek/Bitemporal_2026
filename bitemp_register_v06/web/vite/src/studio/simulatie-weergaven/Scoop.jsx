/**
 * Scoop — de scoop van de simulatie, gedeeld door een schakeling en een WASM-module (Mark 18-12: twee
 * soortgelijke simulaties horen er hetzelfde uit te zien). Hier staat alles wat niet weet waar de
 * monsters vandaan komen: de schaal (tijd en hoogte per vakje, AC), de maat met de greep, de vakjes en
 * de stilstaande golfvorm. Wie de scoop gebruikt levert de reeksen en bewaart de stand.
 *
 * De testids zijn die van de schakeling (`simulatie-golfvorm`, `simulatie-scoop-tijd`, …): er staat
 * altijd maar één scoop in beeld.
 */
import { useEffect, useId, useRef, useState } from "react";
import { bereikTekst, eigenBereik, gemiddelde, TIJD_DIV, tijdTekst, VAKKEN_T, VAKKEN_V, VOLT_DIV, voltTekst, volgendeDiv } from "../activities/simulatieScoop.js";

const knop = { padding: "3px 10px", fontSize: 12, borderRadius: 4, border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-panel-head, #eceef2)", color: "var(--s-fg, #1f2937)", cursor: "pointer" };
const veld = { fontSize: 12, padding: "2px 4px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 3, background: "var(--s-bg, #fff)", color: "var(--s-fg, #1f2937)" };
const zacht = { fontSize: 12, color: "var(--s-fg-muted, #64748b)" };

/** Een keuze in stappen: een keuzelijst met − en +, zoals de draaiknop van een scoop. */
export function Stappen({ naam, testid, titel, lijst, waarde, nu, tekst, zetWaarde }) {
  const stap = (d) => zetWaarde(volgendeDiv(lijst, waarde, d, nu));
  const klein = { ...knop, padding: "0 6px" };
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 3 }} title={titel}>
      {naam}
      <button type="button" data-testid={`${testid}-min`} style={klein} aria-label={`${naam}: fijner`} onClick={() => stap(-1)}>−</button>
      {/* Na een keuze de focus los: de lettertoetsen van het klavier spelen dan weer. */}
      <select data-testid={testid} aria-label={naam} style={veld} value={waarde} onChange={(e) => { zetWaarde(Number(e.target.value)); e.target.blur(); }}>
        <option value={0}>auto</option>
        {lijst.map((x) => <option key={x} value={x}>{tekst(x)}</option>)}
      </select>
      <button type="button" data-testid={`${testid}-plus`} style={klein} aria-label={`${naam}: grover`} onClick={() => stap(1)}>+</button>
    </span>
  );
}

/** Een hoogte zonder eenheid, voor audio van −1 tot 1. */
const kaalTekst = (/** @type {number} */ v) => String(v).replace(".", ",");

/**
 * De schaal van de scoop instellen. `stand`: `{tijdDiv, voltDiv, ac, eigen}` (0 is automatisch; `eigen`:
 * elk signaal zijn eigen schaal, de hoogte per vakje geldt dan niet); `zet` bewaart
 * een deel ervan. `tijden`: de keuzes voor de tijd per vakje. `nuT` en `nuV`: wat er nu per vakje in
 * beeld staat. `eenheid`: "V" bij een schakeling, leeg bij audio van −1 tot 1.
 */
export function ScoopSchaal({ stand, zet, tijden = TIJD_DIV, nuT, nuV, eenheid = "V" }) {
  const hoogte = eenheid === "V" ? "Volt/vakje" : "Hoogte/vakje";
  return (
    <>
      <Stappen naam="Tijd/vakje" testid="simulatie-scoop-tijd" titel={`Hoeveel tijd één vakje is; het scherm is ${VAKKEN_T} vakjes breed`} lijst={tijden} waarde={tijden.includes(stand.tijdDiv) ? stand.tijdDiv : 0} nu={nuT} tekst={tijdTekst} zetWaarde={(v) => zet({ tijdDiv: v })} />
      <Stappen naam={hoogte} testid="simulatie-scoop-volt" titel={`Hoeveel ${eenheid === "V" ? "volt " : ""}één vakje is; het scherm is ${VAKKEN_V} vakjes hoog, met 0 in het midden`} lijst={VOLT_DIV} waarde={stand.voltDiv} nu={nuV} tekst={eenheid === "V" ? voltTekst : kaalTekst} zetWaarde={(v) => zet({ voltDiv: v })} />
      <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }} title="AC: het gemiddelde gaat eraf, zodat een kleine golf op een grote gelijkspanning te zien is. Geldt alleen voor het beeld.">
        <input type="checkbox" data-testid="simulatie-scoop-ac" checked={stand.ac} onChange={(e) => zet({ ac: e.target.checked })} />
        AC
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }} title="Elk signaal zijn eigen schaal: zo zie je een kleine ingang naast een grote uitgang. Een signaal dat door nul gaat staat rond nul; het bereik van elk signaal staat onder de grafiek.">
        <input type="checkbox" data-testid="simulatie-scoop-eigen" checked={!!stand.eigen} onChange={(e) => zet({ eigen: e.target.checked })} />
        Eigen schaal
      </label>
    </>
  );
}

/**
 * Het bereik van elk signaal, in zijn kleur, onder de grafiek: bij een eigen schaal per signaal zegt de
 * as niets meer. `reeksen`: `{sleutel, kleur, naam?, min, max}`.
 */
export function EigenSchalen({ reeksen, eenheid = "V" }) {
  return (
    <p data-testid="simulatie-scoop-schalen" style={{ ...zacht, margin: 0, display: "flex", gap: 12, flexWrap: "wrap" }}>
      {reeksen.map((r) => (
        <span key={r.sleutel} data-schaal-van={r.sleutel} data-min={r.min} data-max={r.max}>
          <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: r.kleur, marginRight: 4 }} />
          {r.naam || r.sleutel}: {bereikTekst(r.min, r.max, eenheid)}
        </span>
      ))}
    </p>
  );
}

/** Stilstaan op de toon: hoeveel perioden, en aan of uit. `stand`: `{volgen, perioden, tijdDiv}`. */
export function ScoopVolgen({ stand, zet }) {
  return (
    <>
      {stand.volgen && !stand.tijdDiv && (
        <label style={{ display: "flex", alignItems: "center", gap: 4 }} title="Hoeveel perioden van de toon er in beeld staan">
          Perioden
          <input type="range" data-testid="simulatie-golfvorm-perioden" min={1} max={16} step={1} value={stand.perioden} onChange={(e) => zet({ perioden: Number(e.target.value) })} style={{ width: 90 }} />
          <span style={{ minWidth: 14, textAlign: "right" }}>{stand.perioden}</span>
        </label>
      )}
      <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }} title="Toon de golfvorm, stilstaand: een paar perioden van de toon die je erop zet of die het schema of de module zelf maakt. Uit: het beeld loopt vrij.">
        <input type="checkbox" data-testid="simulatie-toon-volgen" checked={stand.volgen} onChange={(e) => zet({ volgen: e.target.checked })} />
        Toon volgen
      </label>
    </>
  );
}

const GRAFIEK_SLEUTEL = "studio05-scoop-hoogte";
const GRAFIEK_MIN = 70, GRAFIEK_STANDAARD = 110;

/**
 * De maat van de grafiek: zo breed als het vak, en zo hoog als de gebruiker wil (Mark 17-12): een greep
 * aan de bovenrand, bewaard per browser. De tekening krijgt er ruimte bij; de letters blijven even groot.
 * B en H: het tekenvlak; R en O: de rechter- en onderrand van de assen.
 */
export function useGrafiekMaat() {
  const [vak, setVak] = useState(/** @type {HTMLDivElement|null} */ (null));
  const [breedte, setBreedte] = useState(0);
  const [hoogte, setHoogte] = useState(() => {
    try {
      const h = Number(localStorage.getItem(GRAFIEK_SLEUTEL));
      return h >= GRAFIEK_MIN ? h : GRAFIEK_STANDAARD;
    } catch {
      return GRAFIEK_STANDAARD;
    }
  });
  useEffect(() => {
    if (!vak) return undefined;
    const kijk = new ResizeObserver(() => setBreedte(vak.clientWidth - 24));
    kijk.observe(vak);
    return () => kijk.disconnect();
  }, [vak]);
  const zetHoogte = (h) => {
    // Het schema, het paneel en het klavier moeten er ook nog bij.
    const nieuw = Math.round(Math.max(GRAFIEK_MIN, Math.min(h, window.innerHeight * 0.6)));
    setHoogte(nieuw);
    try {
      localStorage.setItem(GRAFIEK_SLEUTEL, String(nieuw));
    } catch {
      /* geen opslag: de hoogte geldt dan tot je weggaat */
    }
  };
  const sleep = useRef(/** @type {null | {y: number, h: number}} */ (null));
  const greep = {
    onPointerDown: (e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); sleep.current = { y: e.clientY, h: hoogte }; },
    onPointerMove: (e) => { if (sleep.current) zetHoogte(sleep.current.h + sleep.current.y - e.clientY); },
    onPointerUp: () => { sleep.current = null; },
    onPointerCancel: () => { sleep.current = null; },
    onDoubleClick: () => zetHoogte(GRAFIEK_STANDAARD),
  };
  // 1,1 beeldpunt per eenheid: op de standaardhoogte is het tekenvlak 100 hoog.
  const B = Math.max(300, Math.round((breedte || 660) / 1.1)), H = hoogte / 1.1;
  return { maat: { hoogte, B, H, R: B - 8, O: H - 8 }, vak: setVak, greep };
}

/** De greep aan de bovenrand van de scoop: slepen maakt hem groter of kleiner. */
export function ScoopGreep({ greep }) {
  return <div {...greep} data-testid="simulatie-grafiek-greep" title="Sleep om de grafiek groter of kleiner te maken; dubbelklik: standaardhoogte" style={{ height: 7, margin: "0 -12px", cursor: "row-resize", touchAction: "none", borderTop: "1px solid var(--s-border, #e2e8f0)" }} />;
}

/** De vakjes van de scoop, over het tekenvlak van de grafiek; alleen in de richting met een vaste schaal. */
export function Vakjes({ tijd, volt, maat: { R, O } }) {
  const stijl = { stroke: "var(--s-fg-muted, #64748b)", strokeOpacity: 0.55, strokeWidth: 0.5, strokeDasharray: "1 3" };
  return (
    <g data-vakjes="" pointerEvents="none">
      {tijd && Array.from({ length: VAKKEN_T }, (_, k) => <line key={`t${k}`} x1={44 + ((k + 1) * (R - 44)) / VAKKEN_T} x2={44 + ((k + 1) * (R - 44)) / VAKKEN_T} y1="8" y2={O} {...stijl} />)}
      {volt && Array.from({ length: VAKKEN_V }, (_, k) => <line key={`v${k}`} x1="44" x2={R} y1={8 + (k * (O - 8)) / VAKKEN_V} y2={8 + (k * (O - 8)) / VAKKEN_V} {...stijl} strokeDasharray={k === VAKKEN_V / 2 ? undefined : "1 3"} />)}
    </g>
  );
}

/**
 * De golfvorm, van elk monster: de reeksen over hetzelfde stuk tijd, stilstaand als er een venster is.
 * @param {{
 *   maat: {hoogte: number, B: number, H: number, R: number, O: number},
 *   reeksen: {sleutel: string, kleur: string, y: ArrayLike<number> | null | undefined}[],
 *   lengte: number, hoeveel monsters elke reeks hoort te hebben (die van de reeks waarop gemeten is)
 *   fs: number,
 *   toon: {f: number, gemeten: boolean} | null,
 *   venster: {begin: number, lengte: number, perioden: number} | null,
 *   vasteBreedte: number, in monsters; 0: het venster of de laatste 20 ms
 *   stand: {voltDiv: number, ac: boolean, volgen: boolean, eigen?: boolean},
 *   eenheid?: string,
 *   leeg?: string,
 * }} p
 */
export function GolfBeeld({ maat, reeksen: alle, lengte, fs, toon, venster, vasteBreedte, stand, eenheid = "V", leeg = "De golfvorm verschijnt zodra de simulatie loopt." }) {
  const { B, H, R, O } = maat;
  // De schaal groeit meteen mee en krimpt langzaam, zodat een uitstervende toon ook klein oogt.
  const schaal = useRef({ min: 0, max: 0 });
  // Bij een eigen schaal per signaal: het bereik van elk signaal, dat net zo meegroeit en krimpt.
  const eigenSchaal = useRef(/** @type {Record<string, {min: number, max: number}>} */ ({}));
  const eigen = !!stand.eigen;
  const knipId = useId();
  const breed = venster ? venster.lengte : Math.min(vasteBreedte || 0.02 * fs, (lengte || 1) - 1);
  const begin = venster ? venster.begin : (lengte || 1) - 1 - breed;
  const reeksen = [];
  let min = Infinity, max = -Infinity;
  for (const m of alle) {
    const y = m.y;
    if (!y || y.length < 2 || y.length !== lengte) continue;
    const i0 = Math.max(0, Math.floor(begin)), i1 = Math.min(y.length - 1, Math.ceil(begin + breed));
    const nul = stand.ac ? gemiddelde(y, i0, i1) : 0;
    let lo = Infinity, hi = -Infinity;
    for (let i = i0; i <= i1; i++) { const w = y[i] - nul; if (w < lo) lo = w; if (w > hi) hi = w; }
    if (lo < min) min = lo;
    if (hi > max) max = hi;
    reeksen.push({ ...m, y, i0, i1, nul, min: lo, max: hi });
  }
  if (!reeksen.length) return <p data-testid="simulatie-golfvorm-leeg" style={{ ...zacht, margin: 0 }}>{leeg}</p>;
  const oud = schaal.current;
  if (oud.max > oud.min) {
    min = Math.min(min, oud.min + 0.04 * (oud.max - oud.min));
    max = Math.max(max, oud.max - 0.04 * (oud.max - oud.min));
  }
  if (max - min < 0.01) { const midden = (min + max) / 2; min = midden - 0.005; max = midden + 0.005; }
  schaal.current = { min, max };
  if (stand.voltDiv && !eigen) { max = (stand.voltDiv * VAKKEN_V) / 2; min = -max; }
  if (eigen) {
    for (const r of reeksen) {
      const was = eigenSchaal.current[r.sleutel], zwaai = was ? was.max - was.min : 0;
      const b = was ? eigenBereik(Math.min(r.min, was.min + 0.04 * zwaai), Math.max(r.max, was.max - 0.04 * zwaai)) : eigenBereik(r.min, r.max);
      eigenSchaal.current[r.sleutel] = b;
      r.min = b.min;
      r.max = b.max;
    }
  } else eigenSchaal.current = {};
  const X = (i) => 44 + ((i - begin) / breed) * (R - 44);
  const Y = (v, r) => { const a = eigen ? r.min : min, b = eigen ? r.max : max; return 8 + (1 - (v - a) / (b - a)) * (O - 8); };
  const decimalen = max - min < 1 ? 3 : max - min < 4 ? 2 : 1;
  const ms = (breed / fs) * 1000;
  const achter = eenheid ? ` ${eenheid}` : "";
  return (
    <>
      <svg data-testid="simulatie-golfvorm" data-begin={begin.toFixed(2)} data-perioden={venster?.perioden ?? 0} viewBox={`0 0 ${B} ${H}`} style={{ width: "100%", height: maat.hoogte, display: "block" }} role="img" aria-label="De golfvorm op de meters">
        <line x1="44" y1="8" x2="44" y2={O} stroke="var(--s-border, #cbd5e1)" />
        <line x1="44" y1={O} x2={R} y2={O} stroke="var(--s-border, #cbd5e1)" />
        <Vakjes maat={maat} tijd={!!vasteBreedte} volt={!!stand.voltDiv && !eigen} />
        <defs><clipPath id={knipId}><rect x="44" y="7" width={R - 44} height={O - 6} /></clipPath></defs>
        {venster && !vasteBreedte && Array.from({ length: venster.perioden }, (_, k) => {
          const px = 44 + ((k + 1) / venster.perioden) * (R - 44);
          return <line key={k} x1={px} x2={px} y1="8" y2={O} stroke="var(--s-border, #cbd5e1)" strokeDasharray="2 3" />;
        })}
        {!eigen && <text x="40" y="12" fontSize="9" textAnchor="end" fill="var(--s-fg-muted, #64748b)">{max.toFixed(decimalen)}{achter}</text>}
        {!eigen && <text x="40" y={O + 2} fontSize="9" textAnchor="end" fill="var(--s-fg-muted, #64748b)">{min.toFixed(decimalen)}{achter}</text>}
        {reeksen.map((r) => {
          // Hooguit ongeveer 1200 punten per lijn; meer ziet niemand.
          const stap = Math.max(1, Math.floor((r.i1 - r.i0) / 1200));
          let punten = "";
          for (let i = r.i0; i <= r.i1; i += stap) punten += `${X(i).toFixed(1)},${Y(r.y[i] - r.nul, r).toFixed(1)} `;
          return <polyline key={r.sleutel} data-golf-van={r.sleutel} points={punten} fill="none" stroke={r.kleur} strokeWidth="1.5" clipPath={`url(#${knipId})`}>{r.naam ? <title>{r.naam}</title> : null}</polyline>;
        })}
        <text x="44" y={H - 1} fontSize="8" fill="var(--s-fg-muted, #64748b)">0 ms</text>
        <text x={R} y={H - 1} fontSize="8" textAnchor="end" fill="var(--s-fg-muted, #64748b)">{ms.toFixed(ms < 10 ? 2 : 1)} ms</text>
      </svg>
      {eigen && <EigenSchalen reeksen={reeksen} eenheid={eenheid} />}
      <p data-testid="simulatie-golfvorm-toon" style={{ ...zacht, margin: 0 }}>
        {venster && toon ? `${toon.f.toFixed(1).replace(".", ",")} Hz${toon.gemeten ? " (gemeten)" : ""}${vasteBreedte ? "" : `, ${venster.perioden} ${venster.perioden === 1 ? "periode" : "perioden"}`}` : `${stand.volgen ? "Geen toon te volgen" : "Vrijlopend"}: de laatste ${ms < 10 ? ms.toFixed(1).replace(".", ",") : Math.round(ms)} ms.`}
      </p>
    </>
  );
}
