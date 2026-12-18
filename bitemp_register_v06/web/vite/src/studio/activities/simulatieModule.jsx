/**
 * simulatieModule — het proefscherm voor een WASM-module van MusicBrain (voorstel "Paneel op een
 * WASM-module", stap 1; Mark 18-12): kies een `.wasm`-bestand, zie wat de module over zichzelf zegt,
 * laat haar klinken op een toon of ruis en zet haar controls. Nog los van het paneel: de realisatie
 * van soort WASM-module is stap 2.
 *
 * De gastheer staat in ../simulatie-wasm/ (mmbModule.js: lezen en rekenen; wasmGeluid.js: de worklet).
 */
import { useEffect, useRef } from "react";
import { create } from "zustand";
import { laadModule, beschrijf, bereikVan, meetSnelheid } from "../simulatie-wasm/mmbModule.js";
import { maakWasmGeluid } from "../simulatie-wasm/wasmGeluid.js";
import { onthoud, onthouden, vergeet } from "../simulatie-wasm/bestandOnthouden.js";

const knop = { padding: "3px 10px", fontSize: 12, borderRadius: 4, border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-panel-head, #eceef2)", color: "var(--s-fg, #1f2937)", cursor: "pointer" };
const hoofdknop = { ...knop, background: "linear-gradient(90deg, #60a5fa, #6366f1)", color: "#fff", border: "1px solid #6366f1" };
const kop = { fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, color: "var(--s-fg-muted, #64748b)", margin: "12px 0 4px" };
const veld = { fontSize: 12, padding: "2px 4px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 3, background: "var(--s-bg, #fff)", color: "var(--s-fg, #1f2937)" };
const zacht = { fontSize: 12, color: "var(--s-fg-muted, #64748b)" };

const LEEG = { naam: "", bytes: null, beschrijving: null, snelheid: null, fout: "", speelt: false, standen: {}, ingang: -1, uitgang: 0, piek: 0, onderbrekingen: null };

export const useModuleRun = create(() => ({ ...LEEG, bron: { soort: "ruis", f: 110, ampl: 0.5 }, volume: 0.3 }));
const zet = (deel) => useModuleRun.setState(deel);

/** Het geluid dat nu loopt, en het laatste beeld van de golfvorm (buiten de store: tien keer per seconde). */
let geluid = null;
let laatsteBeeld = null;
const kijkers = new Set();

/** Lees een bestand in: controleren, beschrijven en meten. De fout is een zin voor de gebruiker. */
export async function kiesBestand(naam, bytes, { bewaar = true } = {}) {
  await stop();
  try {
    const beschrijving = beschrijf(laadModule(bytes));
    const ingang = beschrijving.ingangen.findIndex((p) => p.soort === "audio");
    const uitgang = Math.max(0, beschrijving.uitgangen.findIndex((p) => p.soort === "audio"));
    zet({ ...LEEG, naam, bytes, beschrijving, ingang, uitgang, snelheid: meetSnelheid(bytes, { seconden: 1 }).keerSnellerDanEcht });
    if (bewaar) onthoud({ naam, bytes });
  } catch (fout) {
    zet({ ...LEEG, naam, fout: String(fout?.message || fout) });
  }
}

export async function start() {
  const s = useModuleRun.getState();
  if (!s.bytes || geluid) return;
  try {
    geluid = await maakWasmGeluid(s.bytes, {
      bron: s.bron,
      ingang: s.ingang,
      uitgang: s.uitgang,
      volume: s.volume,
      controls: Object.entries(s.standen).map(([i, v]) => [Number(i), v]),
      opBeeld: (beeld, piek) => {
        laatsteBeeld = beeld;
        for (const k of kijkers) k(beeld);
        if (Math.abs(piek - useModuleRun.getState().piek) > 0.005) zet({ piek, onderbrekingen: geluid?.onderbrekingen() ?? null });
      },
      opFout: (fout) => zet({ fout, speelt: false }),
    });
    zet({ speelt: true, fout: "" });
  } catch (fout) {
    geluid = null;
    zet({ speelt: false, fout: String(fout?.message || fout) });
  }
}

export async function stop() {
  const g = geluid;
  geluid = null;
  laatsteBeeld = null;
  if (g) await g.stop();
  if (useModuleRun.getState().speelt) zet({ speelt: false, piek: 0 });
}

function zetControl(i, v) {
  if (!Number.isFinite(v)) return;
  zet({ standen: { ...useModuleRun.getState().standen, [i]: v } });
  geluid?.zetControl(i, v);
}
const zetBron = (deel) => { const bron = { ...useModuleRun.getState().bron, ...deel }; zet({ bron }); geluid?.zetBron(bron); };

/** Een schuif van 0 tot 1000 over het bereik, logaritmisch bij een frequentie. */
const naarSchuif = (b, v) => Math.round(1000 * (b.log ? Math.log(Math.max(v, b.min) / b.min) / Math.log(b.max / b.min) : (v - b.min) / (b.max - b.min || 1)));
const vanSchuif = (b, x) => (b.log ? b.min * Math.pow(b.max / b.min, x / 1000) : b.min + (x / 1000) * (b.max - b.min));
const getal = (v) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(+v.toFixed(3)));

function Control({ i, control }) {
  const stand = useModuleRun((s) => s.standen[i]);
  const v = stand ?? control.waarde;
  const b = bereikVan(control);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "80px minmax(0, 1fr) 62px", gap: 6, alignItems: "center", marginBottom: 3 }} data-testid={`module-control-${control.id}`}>
      <span style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis" }} title={control.id}>{control.id}</span>
      <input type="range" min={0} max={1000} value={Math.max(0, Math.min(1000, naarSchuif(b, v)))} aria-label={control.id} onChange={(e) => zetControl(i, vanSchuif(b, Number(e.target.value)))} />
      <input type="number" step="any" style={{ ...veld, width: "100%", boxSizing: "border-box" }} value={getal(v)} aria-label={`${control.id}, waarde`} onChange={(e) => zetControl(i, Number(e.target.value))} />
    </div>
  );
}

const poorten = (lijst) => lijst.map((p) => `${p.id} (${p.soort})`).join(", ") || "geen";

export function Sidebar() {
  const s = useModuleRun();
  const kies = useRef(null);
  // Het bestand van de vorige keer, als de browser het nog heeft.
  useEffect(() => {
    if (useModuleRun.getState().bytes) return;
    onthouden().then((b) => { if (b && !useModuleRun.getState().bytes) kiesBestand(b.naam, b.bytes, { bewaar: false }); });
  }, []);
  // Wie het scherm verlaat, hoort niets meer.
  useEffect(() => () => { stop(); }, []);
  const d = s.beschrijving;
  const audioIn = d ? d.ingangen.map((p, i) => [i, p]).filter(([, p]) => p.soort === "audio") : [];
  return (
    <div style={{ padding: "8px 10px", overflow: "auto" }} data-testid="simulatie-module">
      <p style={{ ...kop, marginTop: 0 }}>WASM-module (proef)</p>
      <input ref={kies} type="file" accept=".wasm,application/wasm" style={{ display: "none" }} data-testid="module-bestand" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) kiesBestand(f.name, await f.arrayBuffer()); }} />
      <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={knop} onClick={() => kies.current?.click()}>Kies een .wasm-bestand…</button>
        {s.bytes && <button type="button" style={knop} title="Haalt het bestand uit de browser; het bestand op je pc blijft" onClick={async () => { await stop(); await vergeet(); zet({ ...LEEG }); }}>Vergeet</button>}
      </div>
      <p style={{ ...zacht, margin: "4px 0 0" }}>{s.naam || "Een module van MusicBrain, bijvoorbeeld tp_mmb_ms20.wasm uit editor/public/wasm. Het bestand blijft in deze browser."}</p>
      {s.fout && <p role="alert" data-testid="module-fout" style={{ fontSize: 12, color: "#b91c1c", margin: "6px 0 0" }}>{s.fout}</p>}
      {d && (
        <>
          <p style={kop}>Wat de module zegt</p>
          <div style={{ fontSize: 12, lineHeight: 1.5 }} data-testid="module-beschrijving">
            <div><b>{d.typeId}</b></div>
            <div>Klok: {d.rate} Hz, blok van {d.blok}</div>
            <div>In: {poorten(d.ingangen)}</div>
            <div>Uit: {poorten(d.uitgangen)}</div>
            {s.snelheid != null && <div title="Gemeten in de pagina, met ruis als invoer">Rekent {Math.round(s.snelheid)}× sneller dan de werkelijke tijd</div>}
          </div>

          <p style={kop}>Invoer</p>
          {audioIn.length ? (
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <select style={veld} aria-label="Invoer" data-testid="module-bron" value={s.bron.soort} onChange={(e) => zetBron({ soort: e.target.value })}>
                <option value="ruis">ruis</option>
                <option value="toon">toon (zaagtand)</option>
                <option value="geen">geen</option>
              </select>
              {s.bron.soort === "toon" && <label style={zacht}><input type="number" min={20} max={5000} style={{ ...veld, width: 60 }} value={s.bron.f} onChange={(e) => zetBron({ f: Number(e.target.value) || 110 })} /> Hz</label>}
              {audioIn.length > 1 && (
                <select style={veld} aria-label="Op ingang" value={s.ingang} onChange={(e) => { const ingang = Number(e.target.value); zet({ ingang }); geluid?.kiesIngang(ingang); }}>
                  {audioIn.map(([i, p]) => <option key={i} value={i}>op {p.id}</option>)}
                </select>
              )}
            </div>
          ) : (
            <p style={{ ...zacht, margin: 0 }}>Deze module heeft geen audio-ingang. Toonhoogte en gate komen in een volgende stap.</p>
          )}

          <div style={{ display: "flex", gap: 6, alignItems: "center", margin: "10px 0 0" }}>
            <button type="button" style={s.speelt ? knop : hoofdknop} data-testid="module-start" onClick={() => (s.speelt ? stop() : start())}>{s.speelt ? "Stop" : "Laat horen"}</button>
            <label style={{ ...zacht, display: "flex", alignItems: "center", gap: 4 }}>volume <input type="range" min={0} max={100} value={Math.round(s.volume * 100)} onChange={(e) => { const volume = Number(e.target.value) / 100; zet({ volume }); geluid?.zetVolume(volume); }} /></label>
          </div>

          <p style={kop}>Controls</p>
          {d.controls.length ? d.controls.map((c, i) => <Control key={c.id} i={i} control={c} />) : <p style={{ ...zacht, margin: 0 }}>geen</p>}
          <p style={{ ...zacht, margin: "6px 0 0" }}>De module zegt niet welk bereik een control heeft. De schuif is daarom geraden uit de beginwaarde; in het getalveld kan elke waarde.</p>
        </>
      )}
    </div>
  );
}

/** De golfvorm van de uitgang, zoals de worklet hem tien keer per seconde stuurt. */
function Golfvorm() {
  const doek = useRef(null);
  useEffect(() => {
    const teken = (beeld) => {
      const c = doek.current;
      if (!c) return;
      const g = c.getContext("2d"), w = c.width, h = c.height;
      g.clearRect(0, 0, w, h);
      g.strokeStyle = "#94a3b8";
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
      if (!beeld) return;
      g.strokeStyle = "#6366f1";
      g.lineWidth = 1.5;
      g.beginPath();
      for (let k = 0; k < beeld.length; k++) {
        const x = (k / (beeld.length - 1)) * w, y = h / 2 - Math.max(-1, Math.min(1, beeld[k])) * (h / 2 - 4);
        if (k) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    };
    teken(laatsteBeeld);
    kijkers.add(teken);
    return () => { kijkers.delete(teken); };
  }, []);
  return <canvas ref={doek} width={900} height={260} data-testid="module-golfvorm" style={{ width: "100%", maxWidth: 900, height: 260, border: "1px solid var(--s-border, #e2e8f0)", borderRadius: 4, background: "var(--s-bg, #fff)" }} />;
}

export function Main() {
  const { beschrijving: d, speelt, piek, onderbrekingen } = useModuleRun();
  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, height: "100%", minHeight: 0, overflow: "auto" }} data-testid="simulatie-module-main">
      {!d ? (
        <p style={zacht}>Kies links een .wasm-bestand van een module. Je hoort haar daarna op ruis of een toon, en zet haar controls.</p>
      ) : (
        <>
          <div style={{ fontSize: 13 }}><b>{d.typeId}</b> <span style={zacht}>— uitgang {d.uitgangen[useModuleRun.getState().uitgang]?.id || "geen"}</span></div>
          <Golfvorm />
          <div style={zacht} data-testid="module-status" data-speelt={speelt ? "ja" : "nee"} data-piek={piek.toFixed(3)}>
            {speelt ? `Speelt. Piek ${piek.toFixed(2)} (1 is vol).` : "Staat stil."}
            {speelt && onderbrekingen != null ? ` Onderbrekingen in het geluid: ${onderbrekingen}.` : ""}
          </div>
        </>
      )}
    </div>
  );
}

export function Inspector() {
  return (
    <div style={{ padding: "10px 12px", fontSize: 12, lineHeight: 1.5, color: "var(--s-fg-muted, #64748b)" }}>
      <p style={{ margin: "0 0 8px" }}>Dit is een proef: één module, los van een paneel. De module draait in de zandbak van de browser en krijgt geen toegang tot bestanden of het netwerk.</p>
      <p style={{ margin: 0 }}>Afspraken van MusicBrain: audio loopt van −1 tot 1, cv is in volt (1 V per octaaf) en een gate is hoog vanaf 0,5.</p>
    </div>
  );
}
