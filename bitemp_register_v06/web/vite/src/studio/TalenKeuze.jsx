/**
 * TalenKeuze — de sets van talen voor één account, voor de beheerder (plan 2026-12-02
 * "Profielsets", stap 4). `waarde` is een keuze of null (= alle talen). Per set een vinkje; de
 * losse talen stelt de gebruiker zelf in (Studio-instellingen → Talen).
 */
import React from "react";
import { PROFIELSETS, metSet, standaardKeuze } from "./profielsets.js";

export default function TalenKeuze({ waarde, onChange, naam = "talen" }) {
  const alles = !waarde;
  const los = waarde ? (waarde.aan || []).length + (waarde.uit || []).length : 0;
  return (
    <div data-testid={naam} style={{ fontSize: 12 }}>
      <div style={{ marginBottom: 4 }}>Talen in de Studio <span style={{ color: "var(--s-fg-muted, #64748b)" }}>(een voorinstelling; de gebruiker kan het zelf wijzigen)</span></div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 14px", alignItems: "center" }}>
        <label style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
          <input type="checkbox" checked={alles} onChange={(e) => onChange(e.target.checked ? null : standaardKeuze())} />
          alle talen
        </label>
        {!alles &&
          PROFIELSETS.map((s) => (
            <label key={s.id} style={{ display: "inline-flex", gap: 5, alignItems: "center" }} title={s.uitleg}>
              <input type="checkbox" data-set={s.id} checked={waarde.sets.includes(s.id)} onChange={(e) => onChange(metSet(waarde, s.id, e.target.checked))} />
              {s.naam}
            </label>
          ))}
        {los > 0 && <span style={{ color: "var(--s-fg-muted, #64748b)" }}>en {los} losse {los === 1 ? "taal" : "talen"} door de gebruiker gezet</span>}
      </div>
    </div>
  );
}
