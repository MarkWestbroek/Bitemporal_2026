/**
 * GebruikteProjectenSectie — de gebruikte projecten in de zijbalk van Modelleren, elk als eigen
 * wortel met een slotje (plan "2026-12-10 Gebruikte projecten", fase 1): je ziet de bibliotheek
 * naast je werk. Alleen-lezen: mappen, elementen en diagrammen zoals ze in dat project hangen.
 *
 * Een element gebruik je door ernaar te verwijzen in een eigenschap (fase 2), of door het naar een
 * diagram te slepen: het staat daar als verwijzing (fase 3). Een diagram van een gebruikt project
 * openen kan nog niet (fase 6: naast elkaar in één venster).
 */
import React from "react";
import { useGebruikteProjecten } from "./gebruikteProjectenStore.js";
import { beschrijfRegel } from "./gebruiktProject.js";
import { nieuwereVersieVan } from "./gebruiktActies.js";
import { getProfieltype } from "../profieltypeRegistry.js";
import { ELEMENT_REF_MIME } from "../../diagramcore/canvas/externDrop.js";
import { verwijzingTekst } from "../../diagramcore/model/projectVerwijzing.js";
import { openGebruiktDiagram } from "./gebruiktDiagram.js";

const STATUS = { laden: "wordt geladen…", fout: "niet geladen", ontbreekt: "bestand niet geladen" };

/** Het label van een elementtype in zijn taal, of het id. */
function typeLabel(profielId, elementType) {
  const et = (getProfieltype(profielId)?.descriptor?.elementTypes || []).find((t) => t.id === elementType);
  return et?.label || elementType;
}

function Rij({ diepte, children, ...rest }) {
  return (
    <div className="studio-project__diagram studio-gebruikt__rij" style={{ paddingLeft: 12 + diepte * 14, cursor: "default" }} {...rest}>
      {children}
    </div>
  );
}

/** De inhoud van één map (of van de wortel: mapId null) van een gebruikt project. */
function Inhoud({ project, mapId, diepte, open, wissel }) {
  const { stand, index } = project;
  const mappen = Object.values(stand.mappen || {})
    .filter((m) => (m.ouderId || null) === mapId)
    .sort((a, b) => (a.volgorde || 0) - (b.volgorde || 0));
  const elementen = (index || []).filter((e) => e.mapId === mapId).sort((a, b) => a.naam.localeCompare(b.naam));
  const diagrammen = [];
  for (const [profielId, p] of Object.entries(stand.profielen || {})) {
    for (const d of Object.values(p.diagrams || {})) {
      const ouder = stand.plaatsing?.[`${profielId}::${d.id}`] ?? null;
      const inMap = typeof ouder === "string" && stand.mappen?.[ouder] ? ouder : null;
      if (inMap === mapId) diagrammen.push({ profielId, id: d.id, naam: d.naam || d.id });
    }
  }
  return (
    <>
      {mappen.map((m) => {
        const sleutel = `${project.id}/${m.id}`;
        const isOpen = !!open[sleutel];
        return (
          <React.Fragment key={m.id}>
            <Rij diepte={diepte} data-testid="gebruikt-map" data-map={m.id} style={{ paddingLeft: 12 + diepte * 14, cursor: "pointer" }} onClick={() => wissel(sleutel)} title={`${m.naam} — map in ${project.naam} (alleen-lezen)`}>
              <span className="studio-project__caret">{isOpen ? "▾" : "▸"}</span> {m.naam}
            </Rij>
            {isOpen && <Inhoud project={project} mapId={m.id} diepte={diepte + 1} open={open} wissel={wissel} />}
          </React.Fragment>
        );
      })}
      {diagrammen.map((d) => (
        <Rij
          key={`${d.profielId}::${d.id}`}
          diepte={diepte}
          data-testid="gebruikt-diagram"
          data-diagram={d.id}
          style={{ paddingLeft: 12 + diepte * 14, cursor: "pointer" }}
          onClick={() => openGebruiktDiagram({ projectId: project.id, profielId: d.profielId, diagramId: d.id })}
          title={`${d.naam} — diagram in ${project.naam}. Klik om het te bekijken (alleen-lezen).`}
        >
          <span>◇ {d.naam}</span>
        </Rij>
      ))}
      {elementen.map((e) => (
        <Rij
          key={`${e.profielId}::${e.id}`}
          diepte={diepte}
          data-testid="gebruikt-element"
          data-verwijzing={verwijzingTekst({ projectId: project.id, profielId: e.profielId, elementId: e.id })}
          title={`${e.naam || e.id} — ${typeLabel(e.profielId, e.elementType)} in ${project.naam} (alleen-lezen). Sleep het naar een diagram om het daar als verwijzing te zetten, of kies het bij een eigenschap die naar een element verwijst.`}
          draggable
          style={{ paddingLeft: 12 + diepte * 14, cursor: "grab" }}
          onDragStart={(ev) => {
            // Zelfde vorm als een element uit de boom van het werkproject, met het project erbij.
            ev.dataTransfer.setData(ELEMENT_REF_MIME, JSON.stringify({ projectId: project.id, profielId: e.profielId, elementId: e.id }));
            ev.dataTransfer.setData("text/plain", e.naam || e.id);
            ev.dataTransfer.effectAllowed = "copy";
          }}
        >
          {e.naam || e.id} <span style={{ opacity: 0.55, fontSize: 11 }}>{typeLabel(e.profielId, e.elementType)}</span>
        </Rij>
      ))}
    </>
  );
}

/**
 * @param {{regels: Record<string, {id: string, naam: string, versie?: string, concept?: boolean}>, onBeheer: () => void}} props
 */
export function GebruikteProjectenSectie({ regels, onBeheer }) {
  const geladen = useGebruikteProjecten((s) => s.projecten);
  const [open, setOpen] = React.useState({});
  const wissel = (sleutel) => setOpen((o) => ({ ...o, [sleutel]: !o[sleutel] }));
  const lijst = Object.values(regels || {});
  if (!lijst.length) return null;
  return (
    <div className="studio-gebruikt" data-testid="gebruikte-projecten">
      <div className="studio-project__kop">
        <span className="studio-project__naam" title="Projecten die dit project gebruikt. Hun elementen staan hier alleen-lezen; je verwijst ernaar, ze worden niet gekopieerd.">
          Gebruikte projecten
        </span>
        <button type="button" className="studio-project__nieuw" title="Gebruikte projecten beheren" data-testid="gebruikt-beheer" onClick={onBeheer}>
          ⋯
        </button>
      </div>
      {lijst.map((regel) => {
        const p = geladen[regel.id];
        const isOpen = !!open[regel.id];
        const klaar = p?.status === "geladen" && p.stand;
        return (
          <React.Fragment key={regel.id}>
            <Rij
              diepte={0}
              data-testid="gebruikt-project"
              data-project={regel.id}
              data-status={p?.status || "onbekend"}
              style={{ paddingLeft: 12, cursor: klaar ? "pointer" : "default", fontWeight: 600 }}
              onClick={() => klaar && wissel(regel.id)}
              title={`${beschrijfRegel(regel)} — alleen-lezen${p?.fout ? `. ${p.fout}` : ""}`}
            >
              <span className="studio-project__caret">{klaar ? (isOpen ? "▾" : "▸") : "·"}</span> 🔒 {regel.naam}
              {regel.versie && !regel.concept && <span style={{ opacity: 0.7, fontWeight: 400 }} data-testid="gebruikt-versie"> {regel.versie}</span>}
              {nieuwereVersieVan(regel.id) && (
                <span style={{ fontWeight: 400, color: "var(--s-accent, #2563eb)" }} data-testid="gebruikt-nieuwer" title="Er is een nieuwere versie; bijwerken via ⋯">
                  {" "}↑ {nieuwereVersieVan(regel.id)}
                </span>
              )}
              {!klaar && <span style={{ opacity: 0.6, fontWeight: 400 }}> ({STATUS[p?.status] || "niet geladen"})</span>}
            </Rij>
            {klaar && isOpen && <Inhoud project={p} mapId={null} diepte={1} open={open} wissel={wissel} />}
          </React.Fragment>
        );
      })}
    </div>
  );
}
