/**
 * ProfielsetsInstellingen — instellingen-sectie "Talen": welke talen (M2-profielen) de Studio
 * deze gebruiker aanbiedt (plan 2026-12-02 "Profielsets"; regels in profielsets.js).
 *
 * Een voorkeur, geen beperking: een taal die uit staat blijft werken en blijft zichtbaar in een
 * project dat er inhoud in heeft. De keuze staat in de browser, per gebruikersnaam.
 */
import React, { useState, useSyncExternalStore } from "react";
import { getProfieltypen, abonneerOpProfieltypen, profieltypenVersie } from "./profieltypeRegistry";
import { PROFIELSETS, RESTSET, setsVan, staatAan, metSet, metTaal, standaardKeuze, zetProfielkeuze } from "./profielsets.js";
import { useBeheerZicht, useProfielkeuze, useTalenInGebruik, zichtbareProfielen, profielInGebruik } from "./beheerZicht.js";
import ProfielIcoon from "./ProfielIcoon.jsx";

const gedempt = { color: "var(--s-fg-muted, #64748b)" };

export default function ProfielsetsInstellingen() {
  useSyncExternalStore(abonneerOpProfieltypen, profieltypenVersie);
  const keuze = useProfielkeuze();
  useTalenInGebruik(keuze);
  const [open, setOpen] = useState(() => new Set());
  const profielen = zichtbareProfielen(getProfieltypen(), useBeheerZicht()).filter((p) => !p.vasteDocumenten);
  const alles = !keuze;
  const wissel = (id) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div data-testid="profielsets">
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 8 }}>
        <input type="checkbox" data-testid="talen-alles" checked={alles} onChange={(e) => zetProfielkeuze(e.target.checked ? null : standaardKeuze())} />
        Toon alle talen
      </label>
      {!alles && (
        <>
          <p style={{ margin: "0 0 8px", fontSize: 12, ...gedempt }}>
            Zet een set aan of uit, of klap hem open voor de talen afzonderlijk. Een taal die uit staat, blijft zichtbaar in een project
            dat er al diagrammen of elementen in heeft.
          </p>
          {PROFIELSETS.map((set) => {
            const talen = profielen.filter((p) => setsVan(p.id).includes(set.id));
            if (!talen.length) return null;
            const aan = keuze.sets.includes(set.id);
            const aantalAan = talen.filter((p) => staatAan(p.id, keuze)).length;
            const isOpen = open.has(set.id);
            return (
              <div key={set.id} data-set={set.id} style={{ padding: "3px 0" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  <button
                    type="button"
                    aria-label={isOpen ? `${set.naam} inklappen` : `${set.naam} uitklappen`}
                    aria-expanded={isOpen}
                    onClick={() => wissel(set.id)}
                    style={{ width: 18, border: 0, background: "none", color: "var(--s-fg)", cursor: "pointer", padding: 0, font: "inherit" }}
                  >
                    {isOpen ? "▾" : "▸"}
                  </button>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, flex: "0 0 220px" }}>
                    <input type="checkbox" checked={aan} onChange={(e) => zetProfielkeuze(metSet(keuze, set.id, e.target.checked))} />
                    <strong>{set.naam}</strong>
                  </label>
                  <span style={{ fontSize: 12, ...gedempt }}>
                    {set.uitleg}
                    {set.id === RESTSET ? ", en eigen profielen" : ""} · {aantalAan} van {talen.length} aan
                  </span>
                </div>
                {isOpen && (
                  <div style={{ padding: "2px 0 4px 44px" }}>
                    {talen.map((p) => {
                      const gebruikt = profielInGebruik(p);
                      const taalAan = staatAan(p.id, keuze);
                      return (
                        <label key={p.id} data-taal={p.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, padding: "1px 0" }}>
                          <input type="checkbox" checked={taalAan} onChange={(e) => zetProfielkeuze(metTaal(keuze, p.id, e.target.checked))} />
                          <span style={{ display: "inline-flex", width: 20, justifyContent: "center" }}>
                            <ProfielIcoon profiel={p} />
                          </span>
                          {p.label}
                          {!taalAan && gebruikt && <span style={{ fontSize: 12, ...gedempt }}>in dit project in gebruik, blijft zichtbaar</span>}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
