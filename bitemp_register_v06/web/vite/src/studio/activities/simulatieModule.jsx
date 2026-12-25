/**
 * simulatieModule — het proefscherm voor een WASM-module van MusicBrain (voorstel "Paneel op een
 * WASM-module", stap 1; Mark 18-12): kies een `.wasm`-bestand, zie wat de module over zichzelf zegt,
 * laat haar klinken op een toon of ruis en zet haar controls. Nog los van het paneel: de realisatie
 * van soort WASM-module is stap 2.
 *
 * De gastheer staat in ../simulatie-wasm/ (mmbModule.js: lezen en rekenen; wasmGeluid.js: de worklet).
 */
import { useEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { laadModule, beschrijf, bereikVan, meetSnelheid, klavierIngangen } from "../simulatie-wasm/mmbModule.js";
import { maakWasmGeluid } from "../simulatie-wasm/wasmGeluid.js";
import { onthoud, onthouden, vergeet } from "../simulatie-wasm/bestandOnthouden.js";
import { KlavierBalk } from "./simulatieKlavierBalk.jsx";
import { maakStapel } from "./simulatieKlavier.js";
import { useFragment, fragmentMonsters } from "./simulatieFragment.js";
import { FragmentKeuze } from "./simulatieFragmentKeuze.jsx";
import { midiNaarHz, nootNaam } from "./simulatieMidi.js";
import { ZweefVenster } from "../simulatie-weergaven/ZweefVenster.jsx";
import { ScoopSchaal, ScoopVolgen, ScoopGreep, GolfBeeld, useGrafiekMaat } from "../simulatie-weergaven/Scoop.jsx";
import { GOLF_TOT, TIJD_DIV, VAKKEN_T, VAKKEN_V } from "./simulatieScoop.js";
import { toonVan } from "../../diagramprofielen/schakeling/simulatie/ijken.js";
import { scoopLengte, vensterVan, SCOOP_MAX } from "../../diagramprofielen/schakeling/simulatie/scoop.js";

const knop = { padding: "3px 10px", fontSize: 12, borderRadius: 4, border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-panel-head, #eceef2)", color: "var(--s-fg, #1f2937)", cursor: "pointer" };
const hoofdknop = { ...knop, background: "linear-gradient(90deg, #60a5fa, #6366f1)", color: "#fff", border: "1px solid #6366f1" };
const kop = { fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, color: "var(--s-fg-muted, #64748b)", margin: "12px 0 4px" };
const veld = { fontSize: 12, padding: "2px 4px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 3, background: "var(--s-bg, #fff)", color: "var(--s-fg, #1f2937)" };
const zacht = { fontSize: 12, color: "var(--s-fg-muted, #64748b)" };

const LEEG = { naam: "", gewijzigd: null, bytes: null, beschrijving: null, snelheid: null, fout: "", speelt: false, standen: {}, ingang: -1, uitgang: 0, piek: 0, onderbrekingen: null, noot: null };

/**
 * `klavier`: bepaalt het klavier de toon van de invoer (bij een module zonder ingang voor toonhoogte of gate)?
 * `tijdDiv`, `voltDiv`, `ac`, `volgen`, `perioden`: de stand van de scoop, zoals bij een schakeling.
 */
export const useModuleRun = create(() => ({ ...LEEG, bron: { soort: "ruis", f: 110, ampl: 0.5 }, volume: 0.3, compressie: false, klavier: false, klavierLos: false, tijdDiv: 0, voltDiv: 0, ac: false, eigen: false, volgen: true, perioden: 3 }));
const zet = (deel) => useModuleRun.setState(deel);

/** Het geluid dat nu loopt. */
let geluid = null;
/** Het laatste beeld van de scoop: de invoer en de uitgang. In een eigen store: het komt twintig keer per seconde. */
const useScoopBeeld = create(() => ({ beeld: /** @type {{in: Float32Array, uit: Float32Array} | null} */ (null) }));

/** Lees een bestand in: controleren, beschrijven en meten. De fout is een zin voor de gebruiker. */
/** `gewijzigd`: wanneer het bestand voor het laatst gewijzigd is (ms), als de browser dat weet: zo zie je welke build het is. */
export async function kiesBestand(naam, bytes, { bewaar = true, gewijzigd = null } = {}) {
  await stop();
  try {
    const beschrijving = beschrijf(laadModule(bytes));
    const ingang = beschrijving.ingangen.findIndex((p) => p.soort === "audio");
    const uitgang = Math.max(0, beschrijving.uitgangen.findIndex((p) => p.soort === "audio"));
    zet({ ...LEEG, naam, gewijzigd, bytes, beschrijving, ingang, uitgang, snelheid: meetSnelheid(bytes, { seconden: 1 }).keerSnellerDanEcht });
    if (bewaar) onthoud({ naam, bytes, gewijzigd });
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
      fragment: fragmentMonsters(),
      ingang: s.ingang,
      uitgang: s.uitgang,
      volume: s.volume,
      compressie: s.compressie,
      controls: Object.entries(s.standen).map(([i, v]) => [Number(i), v]),
      scoop: SCOOP_MAX,
      opBeeld: (beeld, piek) => {
        useScoopBeeld.setState({ beeld });
        if (Math.abs(piek - useModuleRun.getState().piek) > 0.005) zet({ piek, onderbrekingen: geluid?.onderbrekingen() ?? null });
      },
      opFout: (fout) => zet({ fout, speelt: false }),
    });
    // Een gate-ingang begint laag: anders weet de module niet dat er iets op zit.
    const { gate } = klavierIngangen(s.beschrijving);
    if (gate >= 0) geluid.zetVast(gate, 0);
    if (klavierOpToon(s)) geluid.zetBron({ ...s.bron, ampl: 0 });
    zet({ speelt: true, fout: "" });
  } catch (fout) {
    geluid = null;
    zet({ speelt: false, fout: String(fout?.message || fout) });
  }
}

export async function stop() {
  const g = geluid;
  geluid = null;
  useScoopBeeld.setState({ beeld: null });
  if (g) await g.stop();
  stapel.leeg();
  if (useModuleRun.getState().speelt) zet({ speelt: false, piek: 0, noot: null });
}

/** De invoervormen met een toonhoogte. */
const TONEN = ["zaagtand", "blok", "sinus"];
/** Vormen met een toonhoogte: de tonen en de getokkelde snaar (die bij elke toets opnieuw aanslaat). */
const MET_HOOGTE = [...TONEN, "snaar"];
// Een ander fragment gekozen terwijl de module speelt: meteen naar de worklet.
useFragment.subscribe((nu, was) => { if (nu.nr !== was.nr) geluid?.zetFragment(fragmentMonsters()); });

/** Wat er ingedrukt is; één stem, de laatste toets klinkt (zoals bij een schakeling). */
const stapel = maakStapel();

/** Heeft de module ingangen voor het klavier (toonhoogte of gate)? */
const heeftPoort = (d) => { const k = klavierIngangen(d); return k.voct >= 0 || k.gate >= 0; };
/** Bepaalt het klavier de toon van de invoer? Dan zwijgt de toon zonder toets. */
const klavierOpToon = (s) => !!s.beschrijving && !heeftPoort(s.beschrijving) && s.klavier && s.ingang >= 0 && MET_HOOGTE.includes(s.bron.soort);
const klavierAan = (s) => !!s.beschrijving && (heeftPoort(s.beschrijving) || klavierOpToon(s));

/**
 * Een toets van het klavier. Heeft de module een ingang voor toonhoogte of gate, dan gaat de noot
 * daarheen (1 V per octaaf met 0 V op de middelste C; gate 1 of 0). Anders zet hij de toon van de invoer.
 */
export function speelNoot(bron, noot) {
  const n = stapel.zet(bron, noot);
  const s = useModuleRun.getState();
  if (n === s.noot || !s.beschrijving) return;
  zet({ noot: n });
  const { voct, gate } = klavierIngangen(s.beschrijving);
  if (voct >= 0 || gate >= 0) {
    if (n != null && voct >= 0) geluid?.zetVast(voct, (n - 60) / 12);
    if (gate >= 0) geluid?.zetVast(gate, n == null ? 0 : 1);
  } else if (klavierOpToon(s)) {
    const f = n == null ? s.bron.f : Math.round(midiNaarHz(n) * 100) / 100;
    zet({ bron: { ...s.bron, f } });
    geluid?.zetBron({ ...s.bron, f, ampl: n == null ? 0 : s.bron.ampl });
  }
}

function zetControl(i, v) {
  if (!Number.isFinite(v)) return;
  zet({ standen: { ...useModuleRun.getState().standen, [i]: v } });
  geluid?.zetControl(i, v);
}
const zetBron = (deel) => {
  const bron = { ...useModuleRun.getState().bron, ...deel };
  zet({ bron });
  const s = useModuleRun.getState();
  geluid?.zetBron(klavierOpToon(s) && s.noot == null ? { ...bron, ampl: 0 } : bron);
};
const zetKlavier = (aan) => { zet({ klavier: aan }); zetBron({}); };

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

/** Een tijdstip als "12-12-2026 23:29". */
const datumTekst = (ms) => { const d = new Date(ms), n = (x) => String(x).padStart(2, "0"); return `${n(d.getDate())}-${n(d.getMonth() + 1)}-${d.getFullYear()} ${n(d.getHours())}:${n(d.getMinutes())}`; };

const poorten = (lijst) => lijst.map((p) => `${p.id} (${p.soort})`).join(", ") || "geen";

export function Sidebar() {
  const s = useModuleRun();
  const kies = useRef(null);
  // Het bestand van de vorige keer, als de browser het nog heeft.
  useEffect(() => {
    if (useModuleRun.getState().bytes) return;
    onthouden().then((b) => { if (b && !useModuleRun.getState().bytes) kiesBestand(b.naam, b.bytes, { bewaar: false, gewijzigd: b.gewijzigd ?? null }); });
  }, []);
  // Wie het scherm verlaat, hoort niets meer.
  useEffect(() => () => { stop(); }, []);
  const d = s.beschrijving;
  const audioIn = d ? d.ingangen.map((p, i) => [i, p]).filter(([, p]) => p.soort === "audio") : [];
  return (
    <div style={{ padding: "8px 10px", overflow: "auto" }} data-testid="simulatie-module">
      <p style={{ ...kop, marginTop: 0 }}>WASM-module (proef)</p>
      <input ref={kies} type="file" accept=".wasm,application/wasm" style={{ display: "none" }} data-testid="module-bestand" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) kiesBestand(f.name, await f.arrayBuffer(), { gewijzigd: f.lastModified || null }); }} />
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
            <div data-testid="module-bestand-kenmerk" title="De module geeft zelf geen versie; aan de datum en de grootte zie je welke build dit is">Bestand: {s.gewijzigd ? `${datumTekst(s.gewijzigd)}, ` : ""}{s.bytes.byteLength.toLocaleString("nl-NL")} bytes</div>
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
                <option value="zaagtand">zaagtand</option>
                <option value="blok">blok</option>
                <option value="sinus">sinus</option>
                <option value="snaar">snaar</option>
                <option value="fragment">fragment</option>
                <option value="geen">geen</option>
              </select>
              {/* Dezelfde schuif als bij de toon op een schakeling. */}
              {s.bron.soort === "fragment" && <FragmentKeuze />}
              {MET_HOOGTE.includes(s.bron.soort) && (
                <>
                  <input data-testid="module-bron-f" type="range" min="1.3" max="3.7" step="0.01" value={Math.log10(s.bron.f)} onChange={(e) => zetBron({ f: Math.round(10 ** Number(e.target.value)) })} style={{ flex: 1, minWidth: 40 }} title="Toonhoogte (20 Hz tot 5 kHz)" />
                  <span style={{ ...zacht, minWidth: 48, textAlign: "right" }}>{s.noot != null && klavierOpToon(s) ? nootNaam(s.noot) : `${Math.round(s.bron.f)} Hz`}</span>
                </>
              )}
              {audioIn.length > 1 && (
                <select style={veld} aria-label="Op ingang" value={s.ingang} onChange={(e) => { const ingang = Number(e.target.value); zet({ ingang }); geluid?.kiesIngang(ingang); }}>
                  {audioIn.map(([i, p]) => <option key={i} value={i}>op {p.id}</option>)}
                </select>
              )}
            </div>
          ) : (
            <p style={{ ...zacht, margin: 0 }}>Deze module heeft geen audio-ingang.</p>
          )}
          {heeftPoort(d) ? (
            <p style={{ ...zacht, margin: "4px 0 0" }}>Het klavier speelt op {[klavierIngangen(d).voct >= 0 && "de toonhoogte", klavierIngangen(d).gate >= 0 && "de gate"].filter(Boolean).join(" en ")} van de module.</p>
          ) : audioIn.length > 0 && MET_HOOGTE.includes(s.bron.soort) ? (
            <label style={{ ...zacht, display: "flex", alignItems: "center", gap: 4, margin: "4px 0 0", cursor: "pointer" }} title="De toon klinkt dan alleen als je een toets indrukt, op de hoogte van die toets">
              <input type="checkbox" data-testid="module-klavier-aan" checked={s.klavier} onChange={(e) => zetKlavier(e.target.checked)} /> klavier bepaalt de toon
            </label>
          ) : null}

          <div style={{ display: "flex", gap: 6, alignItems: "center", margin: "10px 0 0" }}>
            <button type="button" style={s.speelt ? knop : hoofdknop} data-testid="module-start" onClick={() => (s.speelt ? stop() : start())}>{s.speelt ? "Stop" : "Laat horen"}</button>
            <label style={{ ...zacht, display: "flex", alignItems: "center", gap: 4 }}>volume <input type="range" min={0} max={100} value={Math.round(s.volume * 100)} onChange={(e) => { const volume = Number(e.target.value) / 100; zet({ volume }); geluid?.zetVolume(volume); }} /></label>
            <label style={{ ...zacht, display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }} title="Compressie: elk signaal komt even hard uit de luidspreker, zwak of sterk. Zo beoordeel je de aard van het geluid en niet het volume. Alleen voor het oor: de meters, de scoop en de opname veranderen niet."><input type="checkbox" data-testid="module-compressie" checked={s.compressie} onChange={(e) => { zet({ compressie: e.target.checked }); geluid?.zetCompressie(e.target.checked); }} />compressie</label>
          </div>

          <p style={kop}>Controls</p>
          {d.controls.length ? d.controls.map((c, i) => <Control key={c.id} i={i} control={c} />) : <p style={{ ...zacht, margin: 0 }}>geen</p>}
          <p style={{ ...zacht, margin: "6px 0 0" }}>De module zegt niet welk bereik een control heeft. De schuif is daarom geraden uit de beginwaarde; in het getalveld kan elke waarde.</p>
        </>
      )}
    </div>
  );
}

/** De kleuren van de lijnen: de invoer en de uitgang, zoals de toon en de eerste meter bij een schakeling. */
const KLEUR_IN = "#06b6d4", KLEUR_UIT = "#f97316";
/** De scoop houdt 0,3 s vast: langer dan 20 ms per vakje past niet. */
const TIJDEN = TIJD_DIV.filter((x) => x <= GOLF_TOT);

/**
 * De scoop van de module: dezelfde als bij een schakeling (simulatie-weergaven/Scoop.jsx), met de invoer
 * en de uitgang als lijnen. Hij staat stil op de toon van de invoer; zwijgt die, dan op de toon die de
 * module zelf maakt (een oscillator, of een filter dat zelf oscilleert).
 */
function Scoop() {
  const { maat, vak, greep } = useGrafiekMaat();
  const s = useModuleRun(useShallow((x) => ({ tijdDiv: x.tijdDiv, voltDiv: x.voltDiv, ac: x.ac, eigen: x.eigen, volgen: x.volgen, perioden: x.perioden, bron: x.bron, noot: x.noot, ingang: x.ingang, uitgang: x.uitgang, speelt: x.speelt, fs: x.beschrijving?.rate || 44100, voct: x.beschrijving ? klavierIngangen(x.beschrijving).voct : -1, opToon: klavierOpToon(x), uitNaam: x.beschrijving?.uitgangen[x.uitgang]?.id || "uit" })));
  const beeld = useScoopBeeld((x) => x.beeld);
  const invoerAan = s.ingang >= 0 && s.bron.soort !== "geen";
  // De toon van de invoer is bekend zolang hij klinkt.
  const bekend = invoerAan && MET_HOOGTE.includes(s.bron.soort) && s.bron.ampl > 0 && !(s.opToon && s.noot == null) ? s.bron.f : null;
  const x = beeld ? (bekend ? beeld.in : beeld.uit) : null;
  const vasteBreedte = s.tijdDiv ? s.tijdDiv * VAKKEN_T * s.fs : 0;
  const verwacht = s.voct >= 0 && s.noot != null ? midiNaarHz(s.noot) : null;
  const toon = useMemo(() => (x && s.volgen ? toonVan(x, s.fs, { bekend, verwacht }) : null), [x, s.fs, bekend, verwacht, s.volgen]);
  // De gemeten toon beweegt iets; de lengte hoeft pas mee als het een stap van een achtste octaaf is.
  const grof = toon ? 2 ** (Math.floor(Math.log2(toon.f) * 8) / 8) : null;
  useEffect(() => {
    if (s.speelt) geluid?.zetScoop(scoopLengte(grof, s.perioden, s.fs, vasteBreedte));
  }, [grof, s.perioden, s.fs, vasteBreedte, s.speelt]);
  const venster = x?.length && toon ? vensterVan(x, s.fs, toon.f, s.perioden, vasteBreedte) : null;
  const reeksen = [
    ...(invoerAan ? [{ sleutel: "in", naam: "invoer", kleur: KLEUR_IN, y: beeld?.in }] : []),
    { sleutel: "uit", naam: `uitgang ${s.uitNaam}`, kleur: KLEUR_UIT, y: beeld?.uit },
  ];
  const stip = (kleur) => <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: kleur, marginRight: 4 }} />;
  return (
    <div ref={vak} data-testid="simulatie-module-scoop" style={{ flexShrink: 0, padding: "0 12px 8px" }}>
      <ScoopGreep greep={greep} />
      <div style={{ ...zacht, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {invoerAan && <span>{stip(KLEUR_IN)}invoer</span>}
        <span style={{ marginRight: "auto" }}>{stip(KLEUR_UIT)}uitgang {s.uitNaam}</span>
        <ScoopSchaal stand={s} zet={zet} tijden={TIJDEN} nuT={0.002} nuV={2 / VAKKEN_V} eenheid="" />
        <ScoopVolgen stand={s} zet={zet} />
      </div>
      <GolfBeeld maat={maat} reeksen={reeksen} lengte={x?.length || 0} fs={s.fs} toon={toon} venster={venster} vasteBreedte={vasteBreedte} stand={s} eenheid="" leeg="De golfvorm verschijnt zodra de module speelt (Laat horen)." />
    </div>
  );
}

/** Het klavier van de simulatie, hier op de module; vast onder de golfvorm of in een los venster. */
function Klavier() {
  const s = useModuleRun();
  if (!klavierAan(s)) return null;
  const k = klavierIngangen(s.beschrijving);
  let tekst = "Speel met de muis of de letters; + en − voor een octaaf.";
  if (!s.speelt) tekst = "Druk eerst op Laat horen.";
  else if (s.noot != null) tekst = `${nootNaam(s.noot)}${k.voct >= 0 ? ` · CV ${((s.noot - 60) / 12).toFixed(3).replace(".", ",")} V` : k.gate >= 0 ? "" : ` · ${midiNaarHz(s.noot).toFixed(1).replace(".", ",")} Hz`}`;
  const balk = <KlavierBalk noot={s.noot} speel={speelNoot} tekst={tekst} extra={s.klavierLos ? null : <button type="button" data-testid="simulatie-klavier-los" style={{ ...knop, padding: "1px 8px", fontSize: 11 }} title="Zet het klavier in een los venster dat je neerzet waar je wilt" onClick={() => zet({ klavierLos: true })}>Los</button>} />;
  if (!s.klavierLos) return balk;
  return (
    <ZweefVenster sleutel="klavier" testid="zweef-klavier" titel="Klavier" begin={{ x: 360, y: 640, b: 720, h: 150 }} minB={360} minH={110} sluit={() => zet({ klavierLos: false })}>
      {balk}
    </ZweefVenster>
  );
}

/**
 * Dezelfde indeling als bij een schakeling: bovenaan wat er speelt, in het midden de plek van het paneel,
 * onderaan het klavier en de scoop.
 */
export function Main() {
  const { beschrijving: d, speelt, piek, onderbrekingen, uitgang } = useModuleRun(useShallow((s) => ({ beschrijving: s.beschrijving, speelt: s.speelt, piek: s.piek, onderbrekingen: s.onderbrekingen, uitgang: s.uitgang })));
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }} data-testid="simulatie-module-main">
      {!d ? (
        <p style={{ ...zacht, padding: 16, margin: 0 }}>Kies links een .wasm-bestand van een module. Je hoort haar daarna op ruis of een toon, of speelt haar met het klavier, en zet haar controls.</p>
      ) : (
        <>
          <div style={{ padding: "8px 12px", fontSize: 13 }}>
            <b>{d.typeId}</b> <span style={zacht}>— uitgang {d.uitgangen[uitgang]?.id || "geen"}</span>
            <div style={zacht} data-testid="module-status" data-speelt={speelt ? "ja" : "nee"} data-piek={piek.toFixed(3)}>
              {speelt ? `Speelt. Piek ${piek.toFixed(2)} (1 is vol).` : "Staat stil."}
              {speelt && onderbrekingen != null ? ` Onderbrekingen in het geluid: ${onderbrekingen}.` : ""}
            </div>
          </div>
          <div style={{ ...zacht, flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, textAlign: "center" }}>Hier komt het paneel van de module. Tot die tijd staan haar controls links.</div>
          <Klavier />
          <Scoop />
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
