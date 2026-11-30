/**
 * TransformatiePaneel — het generieke transformeer-scherm (modal).
 *
 * Opbouw (sessiebesluit 2026-07-13):
 *   1. Actie: Importeren · Transformeren · Exporteren (in die volgorde).
 *      Wordt de actie al via het (rechtsklik-/hoofd)menu gekozen, dan opent
 *      het scherm direct in die vorm en vervalt deze keuze bovenaan.
 *   2. Bron — afhankelijk van de actie: een map, of een bestand/API.
 *   3. Doel — idem; bij een map is er extra een veld
 *      "nieuwe (sub)map in de gekozen map" (leeg = de gekozen map zelf).
 *
 * Zie transformatieRegistry.js (contract) en transformaties.js (ingebouwde
 * generatoren). Aangesloten generatoren krijgen bronMap/doelMap of bron/doel.
 *
 * Uitvoer (Mark 30-11): een export bewaart zijn bestanden met `bewaar` (../bewaarBestand.js);
 * het paneel vangt ze op en schrijft ze naar de downloadmap, of laat de gebruiker zelf map en
 * naam kiezen ("Opslaan als…", ook een nieuw bestand). Bestandsopties zijn invoer en staan
 * daarom apart onder "Invoer".
 */
import React from "react";
import { create } from "zustand";
import { useModellerenStore } from "./modellerenActivity.jsx";
import { bundelDiagnostics } from "./diagnosticsBundel.js";
import {
  acceptVoor,
  detecteerTransformatie,
  getTransformaties,
  normaliseerTransformatieResultaat,
  standaardOpties,
  verplichteOptiesIngevuld,
} from "./transformatieRegistry.js";
import { mapProfielen } from "./transformaties.js";
import { getProfieltype } from "../profieltypeRegistry";
import { download, kanOpslaanAls, slaOpAls, verzamelUitvoer } from "../bewaarBestand.js";

const BEWAAR_SLEUTEL = "studio.transformeren.bewaren";
const leesBewaarModus = () => {
  try {
    return localStorage.getItem(BEWAAR_SLEUTEL) === "opslaan-als" && kanOpslaanAls() ? "opslaan-als" : "download";
  } catch {
    return "download";
  }
};

export const useTransformStore = create((set) => ({
  open: false,
  mapId: null,
  actie: null,
  /** @param {string|null} mapId @param {"import"|"export"|"transform"|null} actie */
  openen: (mapId = null, actie = null) => set({ open: true, mapId: mapId || null, actie: actie || null }),
  sluiten: () => set({ open: false }),
}));

const ACTIES = [
  { id: "import", label: "Importeren", uitleg: "van buiten (bestand/API) naar een map" },
  { id: "transform", label: "Transformeren", uitleg: "van een map naar een (andere) map" },
  { id: "export", label: "Exporteren", uitleg: "van een map naar buiten (bestand/API)" },
];

/** Bestandskiezer voor een optie: één bestand ({naam, tekst}) of meerdere (lijst). */
function kiesOptieBestanden(accept, meerdere, klaar) {
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = accept || ".json,application/json";
  inp.multiple = !!meerdere;
  inp.onchange = () => {
    const files = [...(inp.files || [])];
    Promise.all(files.map((f) => f.text().then((tekst) => ({ naam: f.name, tekst })))).then((lijst) => {
      if (lijst.length) klaar(meerdere ? lijst : lijst[0]);
    });
  };
  inp.click();
}

const veld = { font: "inherit", fontSize: 13, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--s-border)", background: "var(--s-panel)", color: "var(--s-fg)" };
const knop = { font: "inherit", fontSize: 13, padding: "6px 12px", borderRadius: 6, border: "1px solid var(--s-border)", background: "var(--s-panel-head)", color: "var(--s-fg)", cursor: "pointer" };
const kopje = { fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em", color: "var(--s-fg-muted)", margin: "10px 0 4px" };

/** Doel-map met optioneel een nieuwe (sub)map erin. */
function DoelMapKiezer({ mappen, doelMapId, setDoelMapId, nieuweNaam, setNieuweNaam }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <select value={doelMapId} onChange={(e) => setDoelMapId(e.target.value)} style={{ ...veld, width: "100%" }}>
        <option value="">— kies een map —</option>
        {Object.values(mappen).map((m) => (
          <option key={m.id} value={m.id}>{m.naam}</option>
        ))}
      </select>
      <input
        value={nieuweNaam}
        onChange={(e) => setNieuweNaam(e.target.value)}
        placeholder="nieuwe (sub)map in de gekozen map — leeg = de gekozen map zelf"
        style={{ ...veld, width: "100%" }}
      />
    </div>
  );
}

export default function TransformatiePaneel() {
  const open = useTransformStore((s) => s.open);
  const mapId = useTransformStore((s) => s.mapId);
  const actie = useTransformStore((s) => s.actie);
  const sluiten = useTransformStore((s) => s.sluiten);
  const mappen = useModellerenStore((s) => s.mappen);

  // Afgeleid van de actie zodat er geen render-race is: is de actie via het
  // menu gekozen (vasteActie), dan wint die; anders de tab-keuze.
  const [richtingState, setRichtingState] = React.useState("import");
  const vasteActie = !!actie;
  const richting = actie || richtingState;
  const [generatorId, setGeneratorId] = React.useState(null);
  const [bronMapId, setBronMapId] = React.useState("");
  const [bestandTekst, setBestandTekst] = React.useState(null);
  const [bestandNaam, setBestandNaam] = React.useState(null);
  const [doelMapId, setDoelMapId] = React.useState("");
  const [doelNieuweNaam, setDoelNieuweNaam] = React.useState("");
  const [optieWaarden, setOptieWaarden] = React.useState({});
  const [bezig, setBezig] = React.useState(false);
  const [resultaat, setResultaat] = React.useState(null);
  // Waar het resultaat heen gaat: de downloadmap, of zelf kiezen (Opslaan als…).
  const [bewaarModus, setBewaarModusState] = React.useState(leesBewaarModus);
  const setBewaarModus = (m) => {
    setBewaarModusState(m);
    try { localStorage.setItem(BEWAAR_SLEUTEL, m); } catch { /* geen opslag: alleen deze sessie */ }
  };
  // Bestanden die nog bewaard moeten worden (het opslagvenster kwam niet, of is geannuleerd).
  const [teBewaren, setTeBewaren] = React.useState([]);
  const [bewaardNaar, setBewaardNaar] = React.useState([]);

  React.useEffect(() => {
    if (!open) return;
    const a = actie || "import";
    setRichtingState(a);
    setGeneratorId(null);
    setBestandTekst(null);
    setBestandNaam(null);
    setDoelNieuweNaam("");
    setResultaat(null);
    setTeBewaren([]);
    setBewaardNaar([]);
    setOptieWaarden({});
    // De aangewezen map vult de relevante kant: bij import het doel, anders de bron.
    if (a === "import") { setDoelMapId(mapId || ""); setBronMapId(""); }
    else { setBronMapId(mapId || ""); setDoelMapId(""); }
  }, [open, mapId, actie]);

  // Profielen van de bron-map bepalen welke export/transform-generatoren gelden.
  // N.B. deze afleidingen en het effect hieronder staan bewust VÓÓR de
  // early return bij een gesloten paneel: een hook na een conditionele
  // return geeft "Rendered more hooks than during the previous render"
  // zodra het paneel opent (gevonden 31-08, crash bij Project → Transformeren).
  const bronProfielen = bronMapId ? mapProfielen(bronMapId) : [];
  const filter = richting === "import" ? null : (bronProfielen.length ? bronProfielen : null);
  const generatoren = getTransformaties(richting, filter);
  const gekozen = generatoren.find((g) => g.id === generatorId) || null;

  React.useEffect(() => {
    setOptieWaarden(standaardOpties(gekozen));
    setResultaat(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generatorId]);

  if (!open) return null;

  const kiesBestand = () => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = acceptVoor(gekozen);
    inp.onchange = () => {
      const f = inp.files?.[0];
      if (!f) return;
      f.text().then((tekst) => {
        setBestandTekst(tekst);
        setBestandNaam(f.name);
        if (!gekozen) {
          const herkend = detecteerTransformatie(generatoren, { naam: f.name, tekst });
          if (herkend) setGeneratorId(herkend.id);
        }
      });
    };
    inp.click();
  };

  // Geplakte tekst is dezelfde bron als een bestand, alleen zonder naam.
  const plakTekst = (tekst) => {
    setBestandTekst(tekst.trim() ? tekst : null);
    setBestandNaam(tekst.trim() ? "geplakte tekst" : null);
    if (!gekozen && tekst.trim()) {
      const herkend = detecteerTransformatie(generatoren, { naam: "", tekst });
      if (herkend) setGeneratorId(herkend.id);
    }
  };

  const doelGekozen = !!(doelMapId || doelNieuweNaam.trim());
  const kanUitvoeren =
    gekozen &&
    verplichteOptiesIngevuld(gekozen, optieWaarden) &&
    (richting === "import" ? bestandTekst && doelGekozen : true) &&
    (richting === "export" ? bronMapId : true) &&
    (richting === "transform" ? bronMapId && doelGekozen : true);

  /** Resolveert de doelmap: nieuwe (sub)map aanmaken als er een naam staat. */
  const resolveerDoelMap = () => {
    if (doelNieuweNaam.trim()) return useModellerenStore.getState().nieuweMap(doelNieuweNaam.trim(), doelMapId || null);
    return doelMapId || null;
  };

  /** Eén bestand opslaan via het opslagvenster; geeft false als het (nog) niet lukte. */
  const bewaarZelf = async (bestand) => {
    try {
      const naam = await slaOpAls(bestand.naam, bestand.inhoud, bestand.type);
      if (!naam) return false;
      setBewaardNaar((huidig) => [...huidig, naam]);
      setTeBewaren((huidig) => huidig.filter((b) => b !== bestand));
      return true;
    } catch {
      // De browser staat het venster alleen kort na een klik toe; dan blijft de knop staan.
      return false;
    }
  };

  const uitvoeren = async () => {
    if (!kanUitvoeren) return;
    setBezig(true);
    setResultaat(null);
    setTeBewaren([]);
    setBewaardNaar([]);
    try {
      const context = { richting };
      if (richting === "import") {
        context.bron = { type: "file", tekst: bestandTekst, naam: bestandNaam };
        context.doelMap = resolveerDoelMap();
      } else if (richting === "export") {
        context.bronMap = bronMapId;
        context.mapNaam = mappen[bronMapId]?.naam;
      } else {
        context.bronMap = bronMapId;
        context.doelMap = resolveerDoelMap();
      }
      context.opties = optieWaarden;
      const { resultaat: runResultaat, bestanden } = await verzamelUitvoer(() => gekozen.run(context));
      setResultaat(normaliseerTransformatieResultaat(runResultaat));
      if (bewaarModus === "opslaan-als" && kanOpslaanAls()) {
        setTeBewaren(bestanden);
        for (const b of bestanden) if (!(await bewaarZelf(b))) break;
      } else {
        for (const b of bestanden) download(b.naam, b.inhoud, b.type);
      }
    } catch (e) {
      setResultaat({
        status: "error",
        summary: `Mislukt: ${e?.message || String(e)}`.slice(0, 500),
        diagnostics: Array.isArray(e?.diagnostics) ? e.diagnostics : [],
      });
    } finally {
      setBezig(false);
    }
  };

  const bronMapNaam = bronMapId ? mappen[bronMapId]?.naam : null;

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 260, background: "rgba(0,0,0,0.35)", display: "flex", justifyContent: "center", alignItems: "flex-start", paddingTop: "8vh" }}
      onMouseDown={sluiten}
    >
      <div
        style={{ width: "min(600px, 92vw)", maxHeight: "82vh", overflow: "auto", background: "var(--s-panel)", color: "var(--s-fg)", border: "1px solid var(--s-border)", borderRadius: 10, boxShadow: "0 16px 48px rgba(0,0,0,0.4)", padding: 16 }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Transformeren</h2>
          <button type="button" onClick={sluiten} style={{ ...knop, padding: "2px 8px" }}>×</button>
        </div>

        {/* 1. Actie */}
        {vasteActie ? (
          <p style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 600 }}>
            {ACTIES.find((a) => a.id === richting)?.label}
            <span style={{ fontWeight: 400, color: "var(--s-fg-muted)" }}> — {ACTIES.find((a) => a.id === richting)?.uitleg}</span>
          </p>
        ) : (
          <>
            <div style={{ display: "flex", gap: 6, margin: "4px 0 4px" }}>
              {ACTIES.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => { setRichtingState(a.id); setGeneratorId(null); setResultaat(null); }}
                  style={{ ...knop, flex: 1, fontWeight: richting === a.id ? 700 : 400, borderColor: richting === a.id ? "var(--s-accent, #4f46e5)" : "var(--s-border)", background: richting === a.id ? "var(--s-hover)" : "var(--s-panel-head)" }}
                >
                  {a.label}
                </button>
              ))}
            </div>
            <p style={{ margin: "0 0 4px", fontSize: 12, color: "var(--s-fg-muted)" }}>
              {ACTIES.find((a) => a.id === richting)?.uitleg}.
            </p>
          </>
        )}

        {/* 2. Bron */}
        <div style={kopje}>Bron</div>
        {richting === "import" ? (
          <div style={{ fontSize: 13 }}>
            <button type="button" style={knop} onClick={kiesBestand}>Kies bestand…</button>
            {bestandNaam && <span style={{ marginLeft: 8, color: "var(--s-fg-muted)" }}>{bestandNaam}</span>}
            <details style={{ marginTop: 6 }}>
              <summary style={{ cursor: "pointer", fontSize: 12, color: "var(--s-fg-muted)" }}>of plak tekst</summary>
              <textarea
                value={bestandNaam === "geplakte tekst" ? bestandTekst || "" : ""}
                onChange={(e) => plakTekst(e.target.value)}
                placeholder="Plak hier de bron (bv. Mermaid, YAML of JSON)"
                spellCheck={false}
                style={{ ...veld, width: "100%", height: 120, marginTop: 4, fontFamily: "ui-monospace, monospace", fontSize: 12, resize: "vertical", boxSizing: "border-box" }}
              />
            </details>
            <label style={{ display: "block", marginTop: 4, color: "var(--s-fg-muted)", fontSize: 12 }}>
              <input type="radio" disabled /> API (binnenkort)
            </label>
          </div>
        ) : (
          <select value={bronMapId} onChange={(e) => setBronMapId(e.target.value)} style={{ ...veld, width: "100%" }}>
            <option value="">— kies bron-map —</option>
            {Object.values(mappen).map((m) => (
              <option key={m.id} value={m.id}>{m.naam}</option>
            ))}
          </select>
        )}
        {bronMapId && richting !== "import" && (
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--s-fg-muted)" }}>
            Profielen in {bronMapNaam}: {bronProfielen.length ? bronProfielen.map((pid) => getProfieltype(pid)?.label || pid).join(", ") : "— (nog leeg)"}
          </p>
        )}

        {/* 3. Doel */}
        <div style={kopje}>Doel</div>
        {richting === "export" ? (
          <div style={{ fontSize: 13, display: "flex", flexDirection: "column", gap: 3 }} data-doel="bestand">
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="radio" name="bewaar" checked={bewaarModus === "download"} onChange={() => setBewaarModus("download")} />
              bestand, naar de downloadmap
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", color: kanOpslaanAls() ? undefined : "var(--s-fg-muted)" }}>
              <input type="radio" name="bewaar" disabled={!kanOpslaanAls()} checked={bewaarModus === "opslaan-als"} onChange={() => setBewaarModus("opslaan-als")} />
              bestand, zelf map en naam kiezen (Opslaan als…)
              {!kanOpslaanAls() && <span style={{ fontSize: 11 }}> — kan niet in deze browser; wel in Chrome en Edge</span>}
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "var(--s-fg-muted)" }}>
              <input type="radio" disabled /> API (binnenkort)
            </label>
          </div>
        ) : (
          <DoelMapKiezer mappen={mappen} doelMapId={doelMapId} setDoelMapId={setDoelMapId} nieuweNaam={doelNieuweNaam} setNieuweNaam={setDoelNieuweNaam} />
        )}

        {/* Generator */}
        <div style={kopje}>Transformatie</div>
        {generatoren.length === 0 ? (
          <p style={{ fontSize: 12, color: "var(--s-fg-muted)", fontStyle: "italic" }}>
            Nog geen {ACTIES.find((a) => a.id === richting)?.label.toLowerCase()}-transformatie aangesloten
            {richting !== "import" && bronMapId ? " voor deze profielen" : ""}.
          </p>
        ) : (
          generatoren.map((g) => (
            <label key={g.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "4px 0", fontSize: 13, cursor: "pointer" }}>
              <input type="radio" name="gen" checked={generatorId === g.id} onChange={() => setGeneratorId(g.id)} style={{ marginTop: 3 }} />
              <span>
                {g.label}
                {g.toelichting && <span style={{ display: "block", fontSize: 11, color: "var(--s-fg-muted)" }}>{g.toelichting}</span>}
              </span>
            </label>
          ))
        )}

        {[
          { kop: "Invoer", uitleg: richting === "export" ? "Bestanden die de export leest. Het resultaat gaat naar het doel hierboven." : "Bestanden die de transformatie leest.", lijst: (gekozen?.opties || []).filter((o) => o.datatype === "bestand" || o.datatype === "bestanden") },
          { kop: "Opties", uitleg: null, lijst: (gekozen?.opties || []).filter((o) => o.datatype !== "bestand" && o.datatype !== "bestanden") },
        ].filter((groep) => groep.lijst.length > 0).map((groep) => (
          <React.Fragment key={groep.kop}>
            <div style={kopje}>{groep.kop}</div>
            {groep.uitleg && <p style={{ margin: "0 0 6px", fontSize: 12, color: "var(--s-fg-muted)" }}>{groep.uitleg}</p>}
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {groep.lijst.map((optie) => {
                const waarde = optieWaarden[optie.key];
                const zet = (w) => setOptieWaarden((huidig) => ({ ...huidig, [optie.key]: w }));
                if (optie.datatype === "bestand" || optie.datatype === "bestanden") {
                  const meerdere = optie.datatype === "bestanden";
                  const namen = meerdere ? (waarde || []).map((b) => b.naam) : waarde ? [waarde.naam] : [];
                  return (
                    <div key={optie.key} data-optie={optie.key} style={{ display: "grid", gridTemplateColumns: "minmax(130px, 1fr) 2fr", gap: 8, alignItems: "center", fontSize: 13 }}>
                      <span>{optie.label}{optie.verplicht ? " *" : ""}</span>
                      <span style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}>
                        <button type="button" style={{ ...knop, padding: "3px 8px" }} onClick={() => kiesOptieBestanden(optie.accept, meerdere, zet)}>
                          {meerdere ? "Kies bestanden…" : "Kies bestand…"}
                        </button>
                        <span style={{ fontSize: 12, color: "var(--s-fg-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {namen.length ? namen.join(", ") : "—"}
                        </span>
                        {namen.length > 0 && (
                          <button type="button" title="Wissen" style={{ ...knop, padding: "1px 6px" }} onClick={() => zet(meerdere ? [] : null)}>×</button>
                        )}
                      </span>
                    </div>
                  );
                }
                if (optie.datatype === "boolean") {
                  return (
                    <label key={optie.key} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
                      <input
                        type="checkbox"
                        checked={!!waarde}
                        onChange={(e) => setOptieWaarden((huidig) => ({ ...huidig, [optie.key]: e.target.checked }))}
                      />
                      {optie.label}
                    </label>
                  );
                }
                return (
                  <label key={optie.key} style={{ display: "grid", gridTemplateColumns: "minmax(130px, 1fr) 2fr", gap: 8, alignItems: "center", fontSize: 13 }}>
                    <span>{optie.label}</span>
                    <input
                      type={optie.datatype === "number" ? "number" : optie.datatype === "wachtwoord" ? "password" : "text"}
                      autoComplete={optie.datatype === "wachtwoord" ? "off" : undefined}
                      value={waarde ?? ""}
                      onChange={(e) => setOptieWaarden((huidig) => ({
                        ...huidig,
                        [optie.key]: optie.datatype === "number" ? Number(e.target.value) : e.target.value,
                      }))}
                      style={{ ...veld, width: "100%" }}
                    />
                  </label>
                );
              })}
            </div>
          </React.Fragment>
        ))}

        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14 }}>
          <button type="button" onClick={uitvoeren} disabled={!kanUitvoeren || bezig} style={{ ...knop, fontWeight: 600, opacity: !kanUitvoeren || bezig ? 0.5 : 1, cursor: !kanUitvoeren || bezig ? "default" : "pointer" }}>
            {bezig ? "Bezig…" : "Uitvoeren"}
          </button>
          {resultaat?.summary && (
            <span style={{ fontSize: 12, color: resultaat.status === "error" ? "#ef4444" : resultaat.status === "warning" ? "#f59e0b" : "#22c55e" }}>
              {resultaat.summary}
            </span>
          )}
        </div>
        {(teBewaren.length > 0 || bewaardNaar.length > 0) && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 8, fontSize: 12 }} data-bewaren>
            {bewaardNaar.map((naam) => (
              <span key={naam} style={{ color: "#22c55e" }}>Opgeslagen: {naam}</span>
            ))}
            {teBewaren.map((b) => (
              <span key={b.naam} style={{ display: "inline-flex", gap: 4 }}>
                <button type="button" style={{ ...knop, padding: "3px 8px", fontWeight: 600 }} onClick={() => bewaarZelf(b)}>Opslaan als… ({b.naam})</button>
                <button type="button" style={{ ...knop, padding: "3px 8px" }} onClick={() => { download(b.naam, b.inhoud, b.type); setTeBewaren((h) => h.filter((x) => x !== b)); }}>Downloaden</button>
              </span>
            ))}
          </div>
        )}
        {resultaat?.rapport?.rijen?.length > 0 && (
          <table data-rapport style={{ width: "100%", marginTop: 10, borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr>
                {resultaat.rapport.kolommen.map((k) => (
                  <th key={k} style={{ textAlign: "left", padding: "3px 6px", borderBottom: "1px solid var(--s-border)", color: "var(--s-fg-muted)", fontWeight: 600 }}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {resultaat.rapport.rijen.map((rij, i) => (
                <tr key={i}>
                  {rij.map((cel, j) => (
                    <td key={j} style={{ padding: "3px 6px", borderBottom: "1px solid var(--s-border)", fontFamily: j === 2 ? "ui-monospace, monospace" : undefined }}>{cel}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {resultaat?.diagnostics?.length > 0 && (
          <details open={resultaat.status === "error"} style={{ marginTop: 10, fontSize: 12 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>
              Meldingen ({resultaat.diagnostics.length})
            </summary>
            {/* Identieke meldingen gebundeld ("8× — …", bronnen uitklapbaar).
                Weergave-only: de diagnostics in het resultaat blijven los. */}
            <ul style={{ margin: "6px 0 0", paddingLeft: 20, maxHeight: 220, overflow: "auto" }}>
              {bundelDiagnostics(resultaat.diagnostics).map((bundel, index) =>
                bundel.items.length === 1 ? (
                  <li key={`${bundel.code || "melding"}-${index}`} style={{ marginBottom: 4 }}>
                    <strong>{bundel.severity}{bundel.code ? ` · ${bundel.code}` : ""}</strong>
                    {bundel.items[0].sourceId ? ` · ${bundel.items[0].sourceId}` : ""}
                    {bundel.items[0].path ? ` · ${bundel.items[0].path}` : ""}
                    {`: ${bundel.message}`}
                  </li>
                ) : (
                  <li key={`${bundel.code || "melding"}-${index}`} style={{ marginBottom: 4 }}>
                    <strong>{bundel.severity}{bundel.code ? ` · ${bundel.code}` : ""}</strong>
                    {` · ${bundel.items.length}× — ${bundel.message}`}
                    <details style={{ marginTop: 2 }}>
                      <summary style={{ cursor: "pointer", fontSize: 11, color: "var(--s-fg-muted, #64748b)" }}>
                        {bundel.items.length} bronnen
                      </summary>
                      <ul style={{ margin: "2px 0 0", paddingLeft: 16 }}>
                        {bundel.items.map((item, i) => (
                          <li key={i} style={{ fontSize: 11 }}>
                            {item.sourceId || "(zonder bron-id)"}
                            {item.path ? ` · ${item.path}` : ""}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </li>
                )
              )}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
