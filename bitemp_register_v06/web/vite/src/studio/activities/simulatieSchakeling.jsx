/**
 * simulatieSchakeling — de activiteit Simulatie met een **schakeling** als subject (plan
 * "Simulatie van software en hardware" §5.9, Mark 13-12): het schema wordt in de tijd doorgerekend
 * en je ziet de uitkomst op het schema zelf. Een led licht op naar de stroom erdoor.
 *
 *   Sidebar    welk schema, hoe lang, de voedingen, wat niet meedoet
 *   Main       afspelen en tijdbalk, het schema met de oplichtende leds
 *   Inspector  de zichtbare onderdelen en de spanningen op dit tijdstip
 *
 * Het rekenen: de netlijst uit het profiel (schakeling/simulatie/transient.js), ngspice als WASM
 * in een Web Worker (spiceMotor.js), pas geladen bij de eerste run. De run staat in een eigen
 * store hier; `simulatieRun.js` is van de proces-simulatie en blijft ongemoeid. Het schema is een
 * tekening (dezelfde tekenaar als de documenten); per tijdstap verandert alleen de laag eroverheen.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { getProfieltype } from "../profieltypeRegistry";
import { tekenDiagram } from "../gedeeldeBeelden.js";
import { spiceBereik } from "../../diagramprofielen/schakeling/spice.js";
import { simulatieNetlijst, leesUitkomst, opVasteStap, sterkteVan, indexOpTijd } from "../../diagramprofielen/schakeling/simulatie/transient.js";

const PROFIEL = "schakeling05";
const SVG_NS = "http://www.w3.org/2000/svg";

const knop = { padding: "3px 10px", fontSize: 12, borderRadius: 4, border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-panel-head, #eceef2)", color: "var(--s-fg, #1f2937)", cursor: "pointer" };
const hoofdknop = { ...knop, background: "linear-gradient(90deg, #60a5fa, #6366f1)", color: "#fff", border: "1px solid #6366f1" };
const kop = { fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, color: "var(--s-fg-muted, #64748b)", margin: "0 0 4px" };
const veld = { fontSize: 12, padding: "2px 4px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 3, background: "var(--s-bg, #fff)", color: "var(--s-fg, #1f2937)" };
const zacht = { fontSize: 12, color: "var(--s-fg-muted, #64748b)" };

/** De kleur van een led uit zijn waarde (rood, groen, …); anders warm geel. */
const LEDKLEUR = [[/rood|red/i, "#ef4444"], [/groen|green/i, "#22c55e"], [/geel|yellow|amber/i, "#facc15"], [/blauw|blue/i, "#3b82f6"], [/wit|white/i, "#f8fafc"], [/oranje|orange/i, "#fb923c"]];
const kleurVan = (waarde) => LEDKLEUR.find(([re]) => re.test(String(waarde || "")))?.[1] || "#fbbf24";

const SNELHEDEN = [0.25, 0.5, 1, 2];

/**
 * De run van een schakeling: wat er gekozen is, de uitkomst en waar het afspelen staat.
 * status: leeg | rekent | klaar | fout.
 */
export const useSchakelingRun = create(() => ({
  diagramId: /** @type {string|null} */ (null),
  duur: 3,
  status: "leeg",
  fout: "",
  /** @type {null | {tijd: number[], vectoren: Record<string, number[]>}} */
  uitkomst: null,
  /** @type {Record<string, number[]>} */
  sterkte: {},
  /** @type {{id: string, naam: string, soort: string}[]} */
  zichtbaar: [],
  /** @type {{naam: string, knoop: string, volt: number|null}[]} */
  voedingen: [],
  /** @type {{naam: string, reden: string}[]} */
  overgeslagen: [],
  onderdelen: 0,
  rekentijd: 0,
  punten: 0,
  t: 0,
  speelt: false,
  snelheid: 1,
}));
const zet = (deel) => useSchakelingRun.setState(deel);

function useSchakeling() {
  const useStore = getProfieltype(PROFIEL)?.useStore;
  const elements = useStore ? useStore((s) => s.elements) : {};
  const diagrams = useStore ? useStore((s) => s.diagrams) : {};
  return { elements, diagrams };
}

/** Reken de gekozen schakeling door. */
export async function simuleer() {
  const { diagramId, duur } = useSchakelingRun.getState();
  const staat = getProfieltype(PROFIEL)?.useStore?.getState?.();
  if (!diagramId || !staat?.diagrams?.[diagramId]) return;
  const { titel, onderdelen } = spiceBereik(staat, diagramId);
  const n = simulatieNetlijst(staat.elements, { titel, onderdelen, duur });
  zet({ status: "rekent", fout: "", speelt: false, t: 0, uitkomst: null, sterkte: {}, zichtbaar: n.zichtbaar, voedingen: n.voedingen, overgeslagen: n.overgeslagen, onderdelen: n.kaart.length });
  const begin = performance.now();
  try {
    // De motor (20 MB) komt pas hier binnen.
    const { draaiSpice } = await import("../../diagramprofielen/schakeling/simulatie/spiceMotor.js");
    const r = await draaiSpice(n.tekst);
    const uitkomst = opVasteStap(leesUitkomst(r), n.stap, n.duur);
    zet({ status: "klaar", uitkomst, sterkte: sterkteVan(uitkomst, n.zichtbaar), rekentijd: (performance.now() - begin) / 1000, punten: r.punten, t: 0, speelt: n.zichtbaar.length > 0 });
  } catch (e) {
    zet({ status: "fout", fout: String(e?.message || e), rekentijd: (performance.now() - begin) / 1000 });
  }
}

/** Het afspelen: de tijd loopt mee met de klok, en begint aan het eind opnieuw. */
function useAfspelen() {
  const speelt = useSchakelingRun((s) => s.speelt);
  useEffect(() => {
    if (!speelt) return undefined;
    let vorige = performance.now();
    let frame = requestAnimationFrame(function stap(nu) {
      const { t, snelheid, uitkomst, duur } = useSchakelingRun.getState();
      const eind = uitkomst?.tijd?.[uitkomst.tijd.length - 1] ?? duur;
      const volgende = t + ((nu - vorige) / 1000) * snelheid;
      vorige = nu;
      zet({ t: volgende >= eind ? 0 : volgende });
      frame = requestAnimationFrame(stap);
    });
    return () => cancelAnimationFrame(frame);
  }, [speelt]);
}

/**
 * De duur in seconden. De tekst staat lokaal, zodat je "0.5" kunt typen zonder dat de
 * tussenstand "0." meteen iets anders wordt; de duur geldt bij Enter of bij het verlaten van
 * het veld (en bij Simuleer, dat het veld eerst verlaat). Een ongeldige invoer springt terug.
 */
function DuurVeld() {
  const duur = useSchakelingRun((s) => s.duur);
  const [tekst, setTekst] = useState(String(duur));
  useEffect(() => setTekst(String(duur)), [duur]);
  const leg = () => {
    const getal = Number(String(tekst).replace(",", "."));
    if (Number.isFinite(getal) && getal > 0) zet({ duur: getal });
    else setTekst(String(duur));
  };
  return (
    <label style={{ ...zacht, display: "flex", alignItems: "center", gap: 6 }}>
      <input
        data-testid="simulatie-schakeling-duur"
        inputMode="decimal"
        style={{ ...veld, width: 70 }}
        value={tekst}
        onChange={(e) => setTekst(e.target.value)}
        onBlur={leg}
        onKeyDown={(e) => {
          if (e.key === "Enter") leg();
        }}
      />
      seconden
    </label>
  );
}

export function Sidebar() {
  const { elements, diagrams } = useSchakeling();
  // Zonder `t`: tijdens het afspelen verandert die elk beeldje, en de zijbalk toont haar niet.
  const run = useSchakelingRun(useShallow((s) => ({ diagramId: s.diagramId, status: s.status, voedingen: s.voedingen, overgeslagen: s.overgeslagen })));
  // De schema's: diagrammen van het profiel; die met een led eerst (daar is iets te zien).
  const keuzes = useMemo(() => {
    const metLed = (d) => (d.nodes || []).some((n) => elements[n.elementId]?.elementType === "led");
    return Object.values(diagrams || {})
      .map((d) => ({ id: d.id, naam: d.naam || d.id, led: metLed(d) }))
      .sort((a, b) => Number(b.led) - Number(a.led) || a.naam.localeCompare(b.naam, "nl"));
  }, [diagrams, elements]);
  useEffect(() => {
    if ((!run.diagramId || !diagrams?.[run.diagramId]) && keuzes.length) zet({ diagramId: keuzes[0].id });
  }, [keuzes, run.diagramId, diagrams]);
  return (
    <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 12 }} data-testid="simulatie-schakeling-zijbalk">
      <div>
        <p style={kop}>Schema</p>
        {keuzes.length ? (
          <select data-testid="simulatie-schakeling-diagram" style={{ ...veld, width: "100%" }} value={run.diagramId || ""} onChange={(e) => zet({ diagramId: e.target.value, status: "leeg", uitkomst: null, sterkte: {}, zichtbaar: [], speelt: false, t: 0 })}>
            {keuzes.map((k) => (
              <option key={k.id} value={k.id}>
                {k.naam}
                {k.led ? " (met led)" : ""}
              </option>
            ))}
          </select>
        ) : (
          <p style={zacht}>Dit project heeft nog geen schakeling. Teken er een in Modelleren, of importeer een schema uit KiCad.</p>
        )}
      </div>
      <div>
        <p style={kop}>Duur</p>
        <DuurVeld />
      </div>
      <button type="button" data-testid="simulatie-schakeling-start" style={hoofdknop} disabled={!run.diagramId || run.status === "rekent"} onClick={() => simuleer()}>
        {run.status === "rekent" ? "Rekent…" : "Simuleer"}
      </button>
      {run.status !== "leeg" && (
        <div>
          <p style={kop}>Voeding</p>
          {run.voedingen.length ? (
            run.voedingen.map((v) => (
              <p key={v.knoop} style={{ ...zacht, margin: 0 }}>
                {v.naam}: {v.volt == null ? "geen spanning in de naam; staat niet aan" : `${v.volt} V`}
              </p>
            ))
          ) : (
            <p style={{ ...zacht, margin: 0 }}>Geen voedingsnet gevonden: er staat nergens spanning op.</p>
          )}
        </div>
      )}
      {run.overgeslagen.length > 0 && (
        <div>
          <p style={kop}>Doet niet mee</p>
          {run.overgeslagen.map((o, i) => (
            <p key={i} style={{ ...zacht, margin: 0 }}>
              {o.naam}: {o.reden}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** Het schema met de laag eroverheen: een gloed op elk zichtbaar onderdeel, naar zijn sterkte. */
function SchemaMetLicht({ diagramId }) {
  const { elements, diagrams } = useSchakeling();
  const doos = useRef(null);
  const zichtbaar = useSchakelingRun((s) => s.zichtbaar);
  const sterkte = useSchakelingRun((s) => s.sterkte);
  const uitkomst = useSchakelingRun((s) => s.uitkomst);
  const t = useSchakelingRun((s) => s.t);
  const svg = useMemo(() => (diagramId ? tekenDiagram(PROFIEL, diagramId) : ""), [diagramId, elements, diagrams]);
  // De laag: één keer per tekening of run opbouwen…
  useLayoutEffect(() => {
    const wortel = doos.current?.querySelector("svg");
    if (!wortel) return;
    wortel.querySelectorAll(".sim-licht").forEach((n) => n.remove());
    wortel.style.maxWidth = "100%";
    wortel.style.height = "auto";
    for (const z of zichtbaar) {
      const g = wortel.querySelector(`g.dc-voorkomen[data-element-id="${CSS.escape(z.id)}"]`);
      if (!g) continue;
      const b = /** @type {SVGGraphicsElement} */ (g).getBBox();
      const c = document.createElementNS(SVG_NS, "circle");
      c.setAttribute("class", "sim-licht");
      c.setAttribute("data-licht-van", z.id);
      c.setAttribute("cx", String(b.x + b.width / 2));
      c.setAttribute("cy", String(b.y + b.height / 2));
      c.setAttribute("r", String(Math.max(b.width, b.height) * 0.6));
      c.setAttribute("fill", kleurVan(elements[z.id]?.data?.waarde));
      c.setAttribute("pointer-events", "none");
      c.style.filter = "blur(3px)";
      c.style.opacity = "0";
      g.insertBefore(c, g.firstChild);
    }
  }, [svg, zichtbaar, elements]);
  // …en per tijdstap alleen de sterkte bijwerken.
  useLayoutEffect(() => {
    const wortel = doos.current?.querySelector("svg");
    if (!wortel) return;
    const i = uitkomst ? indexOpTijd(uitkomst.tijd, t) : 0;
    for (const c of wortel.querySelectorAll(".sim-licht")) {
      const w = sterkte[c.getAttribute("data-licht-van") || ""]?.[i] ?? 0;
      /** @type {SVGElement} */ (c).style.opacity = String(Math.round(w * 85) / 100);
      c.setAttribute("data-sterkte", w.toFixed(2));
    }
  }, [svg, zichtbaar, sterkte, uitkomst, t]);
  if (!svg) return <p style={{ ...zacht, padding: 16 }}>Kies een schema in de zijbalk.</p>;
  return <div ref={doos} data-testid="simulatie-schakeling-schema" style={{ padding: 16, overflow: "auto", flex: 1 }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Afspelen, de schuif en de klok: het enige deel van het hoofdvlak dat met de tijd meeloopt. */
function Bediening() {
  const { status, speelt, snelheid, t, duur, eind } = useSchakelingRun(
    useShallow((s) => ({ status: s.status, speelt: s.speelt, snelheid: s.snelheid, t: s.t, duur: s.duur, eind: s.uitkomst?.tijd?.[s.uitkomst.tijd.length - 1] ?? s.duur }))
  );
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", borderBottom: "1px solid var(--s-border, #e2e8f0)", flexWrap: "wrap" }}>
      <button type="button" data-testid="simulatie-schakeling-speel" style={knop} disabled={status !== "klaar"} onClick={() => zet({ speelt: !speelt })}>
        {speelt ? "Pauze" : "Speel af"}
      </button>
      <input
        data-testid="simulatie-schakeling-tijd"
        type="range"
        min="0"
        max={eind}
        step={eind / 600 || 0.001}
        value={Math.min(t, eind)}
        disabled={status !== "klaar"}
        onChange={(e) => zet({ t: Number(e.target.value), speelt: false })}
        style={{ flex: 1, minWidth: 160 }}
      />
      <span style={{ ...zacht, minWidth: 96, textAlign: "right", fontVariantNumeric: "tabular-nums" }} data-testid="simulatie-schakeling-klok">
        {t.toFixed(2)} / {(eind ?? duur).toFixed(2)} s
      </span>
      <select style={veld} title="Afspeelsnelheid" value={snelheid} onChange={(e) => zet({ snelheid: Number(e.target.value) })}>
        {SNELHEDEN.map((x) => (
          <option key={x} value={x}>
            {x}×
          </option>
        ))}
      </select>
    </div>
  );
}

/** Wat er gebeurt of gebeurd is, in één regel. */
function Status() {
  const run = useSchakelingRun(useShallow((s) => ({ status: s.status, fout: s.fout, onderdelen: s.onderdelen, rekentijd: s.rekentijd, punten: s.punten, leds: s.zichtbaar.length })));
  return (
    <p style={{ ...zacht, margin: 0, padding: "4px 12px" }} data-testid="simulatie-schakeling-status">
      {run.status === "leeg" && "Kies een schema en druk op Simuleer."}
      {run.status === "rekent" && "De schakeling wordt doorgerekend (de eerste keer laadt de simulator, dat duurt even)…"}
      {run.status === "fout" && `Het rekenen lukte niet: ${run.fout}`}
      {run.status === "klaar" &&
        `${run.onderdelen} onderdelen doorgerekend in ${run.rekentijd.toFixed(1)} s (${run.punten} tijdstappen).${run.leds ? "" : " Dit schema heeft geen led: er is niets dat oplicht; de spanningen staan rechts."}`}
    </p>
  );
}

export function Main() {
  const diagramId = useSchakelingRun((s) => s.diagramId);
  useAfspelen();
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }} data-testid="simulatie-schakeling">
      <Bediening />
      <Status />
      <SchemaMetLicht diagramId={diagramId} />
    </div>
  );
}

export function Inspector() {
  const run = useSchakelingRun();
  const { elements } = useSchakeling();
  if (run.status !== "klaar" || !run.uitkomst) return <p style={{ ...zacht, padding: 10 }}>Na het simuleren staan hier de leds en de spanningen op het gekozen tijdstip.</p>;
  const i = indexOpTijd(run.uitkomst.tijd, run.t);
  const spanningen = Object.entries(run.uitkomst.vectoren).filter(([naam]) => /^v\(/.test(naam));
  return (
    <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 12 }} data-testid="simulatie-schakeling-inspector">
      {run.zichtbaar.length > 0 && (
        <div>
          <p style={kop}>Leds</p>
          {run.zichtbaar.map((z) => {
            const w = run.sterkte[z.id]?.[i] ?? 0;
            return (
              <p key={z.id} style={{ fontSize: 12, margin: "0 0 2px", display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 5, background: kleurVan(elements[z.id]?.data?.waarde), opacity: 0.15 + 0.85 * w, border: "1px solid var(--s-border, #cbd5e1)" }} />
                {z.naam}: {w > 0.5 ? "aan" : w > 0.05 ? "zwak" : "uit"}
              </p>
            );
          })}
        </div>
      )}
      <div>
        <p style={kop}>Spanningen</p>
        {spanningen.map(([naam, w]) => (
          <p key={naam} style={{ fontSize: 12, margin: 0, display: "flex", justifyContent: "space-between", fontVariantNumeric: "tabular-nums" }}>
            <span>{naam.slice(2, -1).toUpperCase()}</span>
            <span>{(w[i] ?? 0).toFixed(2)} V</span>
          </p>
        ))}
      </div>
    </div>
  );
}
