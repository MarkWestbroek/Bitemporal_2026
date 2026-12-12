/**
 * GebruiktDiagramVenster — een diagram uit een **gebruikt project**, alleen-lezen (plan
 * "2026-12-10 Gebruikte projecten", 12-12; vraag van M2-ELECTRONICA: de binnenkant van een
 * onderdeel uit de bibliotheek zien).
 *
 * Het diagram woont in zijn eigen project; hier wordt het getekend met dezelfde tekenaar als de
 * documenten en de render-API (`diagramSvg`), niet op het canvas. Bij een vastgezette versie
 * heeft de index alleen de namen van de diagrammen; het venster haalt dan eerst de hele uitgave.
 *
 * Klik op een element met een doorklik (een binnenkant, `verwijst naar`) om dat diagram te
 * openen; ← gaat terug. Een doorklik naar het werkproject sluit het venster en opent daar een tab.
 */
import React, { useEffect, useMemo, useState } from "react";
import { getProfieltype } from "../profieltypeRegistry.js";
import { isWerkproject } from "../projectContext.js";
import { openVerwijzing, naamVanVerwijzing } from "../doorklik.js";
import { useGebruikteProjecten } from "./gebruikteProjectenStore.js";
import { haalGebruiktVolledig } from "./gebruiktActies.js";
import { useGebruiktDiagram, openGebruiktDiagram, terugGebruiktDiagram, sluitGebruiktDiagram } from "./gebruiktDiagram.js";
import { diagramSvg } from "../../diagramcore/tekenaar/index.js";
import { vindShapeSet, descriptorMetShapeSet } from "../../diagramcore/model/shapeSet.js";
import { doorklikVan } from "../../diagramcore/model/verwijstNaar.js";

export default function GebruiktDiagramVenster() {
  const open = useGebruiktDiagram((s) => s.open);
  const terug = useGebruiktDiagram((s) => s.terug);
  const project = useGebruikteProjecten((s) => (open ? s.projecten[open.projectId] : null));
  const [passend, setPassend] = useState(true);

  // Vastgezette versie: eerst de hele uitgave (de index kent alleen de namen van de diagrammen).
  const moetVolledig = !!(project?.status === "geladen" && project.uitgave && !project.volledig);
  useEffect(() => {
    if (open && moetVolledig) haalGebruiktVolledig(open.projectId);
  }, [open?.projectId, moetVolledig]);

  useEffect(() => {
    if (!open) return undefined;
    const toets = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        sluitGebruiktDiagram();
      }
    };
    window.addEventListener("keydown", toets, true);
    return () => window.removeEventListener("keydown", toets, true);
  }, [!!open]);

  const stand = project?.status === "geladen" && !moetVolledig ? project.stand : null;
  const taal = open ? stand?.profielen?.[open.profielId] : null;
  const diagram = open ? taal?.diagrams?.[open.diagramId] || null : null;
  const profiel = open ? getProfieltype(open.profielId) : null;

  const svg = useMemo(() => {
    if (!open || !diagram || !profiel?.descriptor) return "";
    // Een verwijzing zonder projectId wijst binnen het gebruikte project.
    const verwijzingNaam = (verw) => {
      const pid = verw?.projectId || open.projectId;
      if (pid !== open.projectId) return naamVanVerwijzing({ ...verw, projectId: pid });
      const d = stand?.profielen?.[verw?.profielId || open.profielId]?.diagrams?.[verw?.diagramId];
      return d ? d.naam || d.id : null;
    };
    try {
      return diagramSvg({
        diagram,
        elements: taal?.elements || {},
        descriptor: descriptorMetShapeSet(profiel.descriptor, vindShapeSet(profiel.descriptor, diagram.shapeSetId, diagram)),
        idPrefix: "g",
        verwijzingNaam,
      });
    } catch (e) {
      return `<p>Dit diagram is niet te tekenen: ${String(e?.message || e).replace(/</g, "&lt;")}</p>`;
    }
  }, [open, diagram, taal, profiel, stand]);

  if (!open) return null;

  const klik = (e) => {
    const g = e.target?.closest?.("g.dc-voorkomen[data-element-id]");
    const element = g ? taal?.elements?.[g.getAttribute("data-element-id")] : null;
    if (!element) return;
    const type = (profiel?.descriptor?.elementTypes || []).find((t) => t.id === element.elementType);
    const verw = doorklikVan(element, type, open.profielId);
    if (!verw) return;
    const pid = verw.projectId || open.projectId;
    if (isWerkproject(pid)) {
      if (openVerwijzing({ profielId: verw.profielId, diagramId: verw.diagramId })) sluitGebruiktDiagram();
      return;
    }
    openGebruiktDiagram({ projectId: pid, profielId: verw.profielId, diagramId: verw.diagramId });
  };

  const naam = diagram?.naam || project?.stand?.profielen?.[open.profielId]?.diagrams?.[open.diagramId]?.naam || open.diagramId;
  const projectNaam = project?.naam || open.projectId;
  const versie = project?.versie ? ` ${project.versie}` : "";
  let melding = null;
  if (!project) melding = `Het project ${open.projectId} wordt niet (meer) gebruikt door dit project.`;
  else if (moetVolledig && project.fout?.startsWith("Uitgave")) melding = project.fout;
  else if (project.status === "laden" || moetVolledig) melding = "Het diagram wordt opgehaald…";
  else if (project.status !== "geladen") melding = project.fout || `${projectNaam} is niet geladen.`;
  else if (!diagram) melding = `Dit diagram bestaat niet (meer) in ${projectNaam}${versie}.`;

  const knop = { font: "inherit", fontSize: 12, padding: "3px 8px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 6, background: "var(--s-panel, #fff)", color: "var(--s-fg, #1e293b)", cursor: "pointer" };
  return (
    <div
      data-testid="gebruikt-diagram-venster"
      onMouseDown={(e) => e.target === e.currentTarget && sluitGebruiktDiagram()}
      style={{ position: "fixed", inset: 0, zIndex: 260, background: "rgba(0,0,0,0.35)", display: "flex", justifyContent: "center", alignItems: "center" }}
    >
      <div
        role="dialog"
        aria-label={`${naam} — ${projectNaam}`}
        style={{ width: "min(1200px, 92vw)", height: "86vh", display: "flex", flexDirection: "column", background: "var(--s-panel, #fff)", color: "var(--s-fg, #1e293b)", borderRadius: 10, boxShadow: "0 12px 40px rgba(0,0,0,0.3)", overflow: "hidden" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderBottom: "1px solid var(--s-border, #e2e8f0)" }}>
          {terug.length > 0 && (
            <button type="button" style={knop} onClick={terugGebruiktDiagram} title="Terug naar het vorige diagram" data-testid="gebruikt-diagram-terug">
              ←
            </button>
          )}
          <span style={{ fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} data-testid="gebruikt-diagram-naam">
            🔒 {naam}
          </span>
          <span style={{ fontSize: 12, color: "var(--s-fg-muted, #64748b)", whiteSpace: "nowrap" }}>
            {projectNaam}
            {versie} · {profiel?.label || open.profielId} · alleen-lezen
          </span>
          <span style={{ flex: 1 }} />
          {svg && (
            <button type="button" style={knop} onClick={() => setPassend((v) => !v)} title={passend ? "Op ware grootte" : "Passend in het venster"}>
              {passend ? "100%" : "Passend"}
            </button>
          )}
          <button type="button" style={knop} onClick={sluitGebruiktDiagram} title="Sluiten (Esc)" data-testid="gebruikt-diagram-sluit">
            ✕
          </button>
        </div>
        {melding ? (
          <div style={{ padding: 24, fontSize: 13, color: "var(--s-fg-muted, #64748b)" }}>{melding}</div>
        ) : (
          <div
            data-testid="gebruikt-diagram-svg"
            onClick={klik}
            title="Alleen-lezen. Klik op een element met een binnenkant of doorklik om dat diagram te openen."
            style={{ flex: 1, overflow: "auto", padding: 16, background: "var(--s-canvas, #f8fafc)" }}
            // Dezelfde SVG als in de documenten; de tekenaar escapet de tekst uit het model.
            dangerouslySetInnerHTML={{ __html: passend ? svg.replace("<svg ", '<svg style="max-width:100%;max-height:100%;width:auto;height:auto" ') : svg }}
          />
        )}
      </div>
    </div>
  );
}
