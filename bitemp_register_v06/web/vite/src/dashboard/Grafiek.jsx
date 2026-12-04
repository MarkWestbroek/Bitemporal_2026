import React, { useEffect, useMemo, useRef, useState } from "react";
// Alleen wat de vier grafieksoorten nodig hebben: de volledige ECharts-bundel is ruim 1 MB.
import * as echarts from "echarts/core";
import { BarChart, LineChart, PieChart, RadarChart } from "echarts/charts";
import { AriaComponent, GridComponent, LegendComponent, RadarComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { bouwGrafiekgegevens, getalTekst, grafiekFout, grafiekOptie, isGestapeld } from "./grafiek.js";

echarts.use([BarChart, LineChart, PieChart, RadarChart, AriaComponent, GridComponent, LegendComponent, RadarComponent, TooltipComponent, CanvasRenderer]);

const HOOGTE = 320;
const zacht = { color: "var(--cg-donkergrijs, #666)", fontSize: "0.8125rem" };

/**
 * Grafiektegel: tekent de rijen van een QueryDefinitie als staaf, lijn, taart of radar;
 * met `gestapeld` staan de reeksen van een staaf- of lijndiagram op elkaar.
 *
 * `waardeVan(rij, veldpad)` komt van de tegel (dezelfde veldpaden als de tabelkolommen).
 * Onder de grafiek staat dezelfde inhoud als tabel, uitklapbaar: kleur is zo nooit de enige
 * drager van de betekenis, en de getallen zijn te kopiëren.
 */
export default function Grafiek({ tegel, rijen, waardeVan, laden }) {
  const houder = useRef(null);
  const [tabel, setTabel] = useState(false);
  const definitieFout = grafiekFout(tegel, null);
  const gegevens = useMemo(
    () => (definitieFout ? null : bouwGrafiekgegevens(rijen, waardeVan, tegel)),
    // waardeVan verandert elke render; de uitkomst hangt af van de rijen en de definitie.
    [rijen, definitieFout, tegel.categorie, tegel.meetwaarde, tegel.aggregatie, tegel.reeks], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const fout = definitieFout || grafiekFout(tegel, gegevens);
  const leeg = !fout && gegevens && gegevens.categorieen.length === 0;
  const gestapeld = isGestapeld(tegel);

  useEffect(() => {
    if (fout || leeg || !gegevens || !houder.current) return undefined;
    const grafiek = echarts.init(houder.current);
    grafiek.setOption(grafiekOptie(tegel.grafieksoort, gegevens, { gestapeld }));
    const pasAan = () => grafiek.resize();
    const kijker = typeof ResizeObserver !== "undefined" ? new ResizeObserver(pasAan) : null;
    if (kijker) kijker.observe(houder.current); else window.addEventListener("resize", pasAan);
    return () => {
      if (kijker) kijker.disconnect(); else window.removeEventListener("resize", pasAan);
      grafiek.dispose();
    };
  }, [fout, leeg, gegevens, tegel.grafieksoort, gestapeld]);

  if (fout) return <div className="cg-feedback--fout">{fout}</div>;
  if (leeg) return <div style={zacht}>{laden ? "Laden…" : "Niets te tonen."}</div>;

  const { categorieen, reeksen, overgeslagen, samengevoegd } = gegevens;
  const cel = { padding: "0.25rem 0.5rem", borderBottom: "1px solid var(--cg-rand, #e2e8f0)" };
  return (
    <div>
      <div ref={houder} role="img" aria-label={`${tegel.titel}: ${gestapeld ? "gestapeld " : ""}${tegel.grafieksoort}diagram`} style={{ width: "100%", height: HOOGTE }} />
      {(overgeslagen > 0 || samengevoegd > 0) && (
        <div style={zacht}>
          {overgeslagen > 0 && <span>{overgeslagen} {overgeslagen === 1 ? "rij" : "rijen"} zonder getal in <code>{tegel.meetwaarde}</code> overgeslagen. </span>}
          {samengevoegd > 0 && <span>{samengevoegd} reeksen samengevoegd of weggelaten: er zijn meer reeksen dan kleuren.</span>}
        </div>
      )}
      <button type="button" onClick={() => setTabel((t) => !t)} aria-expanded={tabel}
        style={{ ...zacht, background: "none", border: 0, padding: "0.25rem 0", cursor: "pointer", textDecoration: "underline" }}>
        {tabel ? "Verberg de tabel" : "Toon als tabel"}
      </button>
      {tabel && (
        <div style={{ overflowX: "auto" }}>
          <table className="utrecht-table" style={{ borderCollapse: "collapse", fontSize: "0.8125rem", fontVariantNumeric: "tabular-nums" }}>
            <thead>
              <tr>
                <th style={{ ...cel, textAlign: "left" }}>{tegel.categorie.split(".").pop().replace(/_/g, " ")}</th>
                {reeksen.map((r) => <th key={r.naam} style={{ ...cel, textAlign: "right" }}>{r.naam}</th>)}
              </tr>
            </thead>
            <tbody>
              {categorieen.map((c, i) => (
                <tr key={c}>
                  <td style={cel}>{c}</td>
                  {reeksen.map((r) => <td key={r.naam} style={{ ...cel, textAlign: "right" }}>{getalTekst(r.waarden[i])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
