/**
 * GebruiktElementPaneel — de inspector voor een element uit een **gebruikt project** dat op een
 * diagram van het werkproject staat (plan "2026-12-10 Gebruikte projecten", fase 3). Alleen
 * lezen: het element woont in zijn eigen project; hier staat een verwijzing.
 */
import React from "react";
import { getProfieltype } from "../profieltypeRegistry.js";
import { standVan } from "../projectContext.js";
import { useGebruikteProjecten } from "./gebruikteProjectenStore.js";
import { openVerwijzing, naamVanVerwijzing } from "../doorklik.js";
import { normaliseerVerwijzing } from "../../diagramcore/model/verwijstNaar.js";

/**
 * @param {{verwijzing: {projectId: string, profielId: string, elementId: string}, onVanDiagram?: (() => void)|null}} props
 */
export function GebruiktElementPaneel({ verwijzing, onVanDiagram = null }) {
  // Abonneer op de geladen projecten: het paneel vult zich zodra het project binnen is.
  useGebruikteProjecten((s) => s.projecten);
  const stand = standVan(verwijzing.projectId, verwijzing.profielId);
  const element = stand?.elements?.[verwijzing.elementId] || null;
  const profiel = getProfieltype(verwijzing.profielId);
  const type = (profiel?.descriptor?.elementTypes || []).find((t) => t.id === element?.elementType);
  // Diagramverwijzingen van het element (een binnenkant, `verwijst naar`; 12-12): zonder
  // projectId wijzen ze binnen het gebruikte project.
  const diagramVerwijzingen = (type?.properties || [])
    .filter((p) => p?.datatype === "diagram-verwijzing" && element?.data?.[p.key])
    .map((p) => {
      const v = normaliseerVerwijzing(element.data[p.key], verwijzing.profielId);
      const verw = v ? { ...v, projectId: v.projectId || verwijzing.projectId } : null;
      return verw ? { label: p.label || p.key, verw, naam: naamVanVerwijzing(verw) || verw.diagramId } : null;
    })
    .filter(Boolean);
  const velden = (element?.compartimenten || []).flatMap((c) => (c.velden || []).map((v) => `${v.naam || ""}${v.type ? ` : ${v.type}` : ""}`)).filter(Boolean);
  const rij = (label, waarde) => (
    <div style={{ display: "flex", gap: 8, fontSize: 12 }}>
      <span style={{ flex: "0 0 96px", color: "var(--s-fg-muted)" }}>{label}</span>
      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{waarde}</span>
    </div>
  );
  return (
    <div className="studio-inspector-pad" data-testid="gebruikt-element-paneel" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>🔒 {element ? element.naam || element.id : verwijzing.elementId}</div>
      <div style={{ fontSize: 12, color: "var(--s-fg-muted)" }}>
        {element
          ? "Dit element komt uit een gebruikt project en staat hier als verwijzing. Je kunt het hier niet wijzigen; dat doe je in zijn eigen project."
          : "Dit element komt uit een gebruikt project dat nu niet geladen is, of het bestaat daar niet meer."}
      </div>
      {rij("project", stand?.projectNaam || verwijzing.projectId)}
      {rij("taal", profiel?.label || verwijzing.profielId)}
      {element && rij("type", type?.label || element.elementType)}
      {element?.data?.beschrijving && rij("beschrijving", element.data.beschrijving)}
      {velden.length > 0 && rij("velden", velden.join(", "))}
      {diagramVerwijzingen.map((d) => (
        <React.Fragment key={d.label}>
          {rij(
            d.label,
            <button type="button" className="studio-knop" data-testid="gebruikt-open-diagram" title="Bekijk dit diagram (alleen-lezen)" onClick={() => openVerwijzing(d.verw)}>
              ↗ {d.naam}
            </button>
          )}
        </React.Fragment>
      ))}
      {onVanDiagram && (
        <button type="button" className="studio-knop" style={{ alignSelf: "flex-start", marginTop: 6 }} data-testid="gebruikt-van-diagram" onClick={onVanDiagram}>
          Haal van dit diagram
        </button>
      )}
    </div>
  );
}
