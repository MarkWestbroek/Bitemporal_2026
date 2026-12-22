/**
 * elementVerwijzing — het cross-profiel "instantie-van"-concept (ontwerp
 * "Sequence hermetisch" §1–2) op studio-niveau:
 *
 *   - `resolveerElementRef({profielId, elementId})` — zoek element + profiel
 *     op via de profieltypeRegistry (runtime; verwijderde doelen → null);
 *   - datatype **"element-verwijzing"** — picker profiel → element, waarde
 *     `{profielId, elementId}`. Declaratief inperkbaar met `regel.profielen`
 *     en/of `regel.elementTypes`. Gebruikt het project andere projecten (plan
 *     "2026-12-10 Gebruikte projecten", fase 2), dan kiest de picker eerst het
 *     project en is de waarde `{projectId, profielId, elementId}`: een verwijzing
 *     by reference, het element wordt niet gekopieerd;
 *   - datatype **"operatie-keuze"** — voor berichten in een sequence-
 *     diagram: volgt de keten bericht → doel-punt → levenslijn →
 *     instantieVan → profieltype.operatiesVan(type-element) en biedt die
 *     operaties als keuzelijst (waarde `{id, naam}`).
 *
 * De editors registreren zich hier (studio-laag) op het core-koppelvlak —
 * de diagramcore zelf kent de profieltypeRegistry bewust niet.
 */
import React from "react";
import { getProfieltypen, getProfieltype } from "./profieltypeRegistry";
import { registreerPropertyTypeEditor } from "../diagramcore/inspector/propertyTypeEditors.jsx";
import { zetHost } from "../diagramcore/tekenaar/host.js";
import { getDiagramType } from "../diagramcore/types/typeRegistry.js";
import { veldenVanElement } from "./traceNaarGegeven.js";
import { standVan, isWerkproject } from "./projectContext.js";
import { useGebruikteProjecten } from "./gebruikt/gebruikteProjectenStore.js";
import { haalGebruikteElementen } from "./gebruikt/gebruiktActies.js";

/**
 * Zoek het element van een verwijzing op, in het werkproject of (met `projectId`) in een gebruikt
 * project. `elements` zijn de elementen van dat project en die taal; `alleenLezen` en
 * `projectNaam` zeggen of het uit een gebruikt project komt.
 * @param {{projectId?: string|null, profielId?: string, elementId?: string}|null} ref
 */
export function resolveerElementRef(ref) {
  if (!ref?.profielId || !ref?.elementId) return null;
  const profiel = getProfieltype(ref.profielId);
  const stand = profiel ? standVan(ref.projectId || null, ref.profielId) : null;
  const element = stand?.elements?.[ref.elementId] || null;
  // Een gepinde versie (fase 4) heeft alleen een index: vraag het element op; de weergave volgt
  // zodra het binnen is.
  if (profiel && !element && stand?.alleenLezen && ref.projectId) haalGebruikteElementen(ref.projectId, [{ profielId: ref.profielId, elementId: ref.elementId }]);
  if (!profiel || !element) return null;
  return { profiel, element, label: element.naam || element.id, elements: stand.elements, alleenLezen: stand.alleenLezen, projectNaam: stand.projectNaam };
}

// Host-callback voor de tekenaar (één tekenaar, stap 4): een vorm die de naam van een element
// in een ander profiel toont (object "jan : Persoon") vraagt die aan de host; de server kent
// geen stores en krijgt null (tekenaar/host.js).
// `verwijzingVorm`: het element met zijn ElementType (uit het geregistreerde, uitgevlakte
// DiagramType van dat profiel), zodat de kop van een levenslijn het type kan tekenen zoals zijn
// eigen profiel dat doet.
zetHost({
  verwijzingLabel: (ref) => resolveerElementRef(ref)?.label ?? null,
  verwijzingVorm: (ref) => {
    const opgelost = resolveerElementRef(ref);
    if (!opgelost) return null;
    const descriptor = opgelost.profiel?.descriptor;
    const dt = (descriptor?.id && getDiagramType(descriptor.id)) || descriptor;
    const elementType = dt?.elementTypes?.find((t) => t.id === opgelost.element.elementType) || null;
    return elementType ? { element: opgelost.element, elementType } : null;
  },
});

/**
 * Operaties van een element volgens zijn profieltype (OperatieResolver-
 * facet): `profieltype.operatiesVan(element, elements)` → [{id, naam, …}].
 */
export function operatiesVanRef(ref) {
  const opgelost = resolveerElementRef(ref);
  if (!opgelost?.profiel?.operatiesVan) return [];
  const elements = opgelost.elements || {};
  try {
    return opgelost.profiel.operatiesVan(opgelost.element, elements) || [];
  } catch {
    return [];
  }
}

const selectStijl = {
  flex: 1,
  minWidth: 0,
  font: "inherit",
  fontSize: 12,
  padding: "3px 4px",
  border: "1px solid var(--s-border, #cbd5e1)",
  borderRadius: 6,
  background: "var(--s-panel, #fff)",
  color: "var(--s-fg, #1e293b)",
};

/**
 * De waarde van een element-verwijzing als `{projectId?, profielId, elementId}`. Een kaal id (oudere
 * projecten; de simulatie las het wel, de kiezer toonde "(geen)", 23-12) krijgt het profiel waarin
 * het element staat. Zonder vindplaats het eerste toegestane profiel, zodat de kiezer het id toont.
 * @param {any} waarde @param {{profielen?: string[]}} regel
 */
export function verwijzingUit(waarde, regel) {
  if (!waarde) return {};
  if (typeof waarde !== "string") return waarde;
  const ids = regel?.profielen || getProfieltypen().map((p) => p.id);
  const profielId = ids.find((id) => standVan(null, id)?.elements?.[waarde]) || ids[0] || null;
  return { profielId, elementId: waarde };
}

/**
 * Picker profiel → element; waarde {profielId, elementId}. Met `regel.aard` (M3-aard, bv.
 * "gegevens" voor het type van een BPMN-data-object, 15-11) alleen profielen en elementen
 * waarvan het elementtype die aard heeft.
 */
function ElementVerwijzingEditor({ regel, waarde, onChange }) {
  const ref = verwijzingUit(waarde, regel);
  // Gebruikte projecten die geladen zijn: dan kiest de picker eerst het project.
  const geladen = useGebruikteProjecten((s) => s.projecten);
  const gebruikt = Object.values(geladen).filter((p) => p.status === "geladen" && p.stand);
  const projectId = isWerkproject(ref.projectId) ? "" : ref.projectId;
  // Van een gebruikt project kiest de kiezer uit de index (naam en type volstaan; een gepinde
  // versie heeft de elementen zelf nog niet binnen).
  const indexVan = (pid) => {
    const p = projectId ? geladen[projectId] : null;
    if (!p?.index) return null;
    return Object.fromEntries(p.index.filter((e) => e.profielId === pid).map((e) => [e.id, { id: e.id, naam: e.naam, elementType: e.elementType }]));
  };
  const elementenVan = (pid) => (projectId ? indexVan(pid) : standVan(null, pid)?.elements || null);
  const pastType = (profiel, el) => {
    const t = getTypeVan(profiel, el);
    return !t?.isConnector && !el.source && (!regel.elementTypes || regel.elementTypes.includes(el.elementType)) && (!regel.aard || t?.aard === regel.aard);
  };
  const profielen = getProfieltypen().filter((p) => {
    const elementen = elementenVan(p.id);
    if (!elementen || (regel.profielen && !regel.profielen.includes(p.id))) return false;
    // In een gebruikt project alleen talen waar iets te kiezen valt; in het werkproject zoals het was.
    return projectId || regel.aard ? Object.values(elementen).some((el) => pastType(p, el)) : true;
  });
  const profiel = ref.profielId ? getProfieltype(ref.profielId) : null;
  const kandidaten = profiel ? Object.values(elementenVan(profiel.id) || {}).filter((el) => pastType(profiel, el)) : [];
  // Met een project erbij: alleen meegeven als het niet het werkproject is.
  const metProject = (w) => (w && projectId ? { projectId, ...w } : w);
  const nietGevonden = ref.elementId && !kandidaten.some((el) => el.id === ref.elementId);
  const projectWeg = projectId && !gebruikt.some((p) => p.id === projectId);
  return (
    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }} data-testid={`element-verwijzing-${regel.key}`}>
      {(gebruikt.length > 0 || projectId) && (
        <select
          value={projectId || ""}
          title="project: dit project, of een project dat het gebruikt (alleen-lezen, by reference)"
          style={selectStijl}
          data-testid={`element-verwijzing-project-${regel.key}`}
          onChange={(e) => onChange(e.target.value ? { projectId: e.target.value, profielId: null, elementId: null } : null)}
        >
          <option value="">(dit project)</option>
          {projectWeg && <option value={projectId}>{projectId} (niet geladen)</option>}
          {gebruikt.map((p) => (
            <option key={p.id} value={p.id}>🔒 {p.naam}</option>
          ))}
        </select>
      )}
      <div style={{ display: "flex", gap: 4 }}>
        <select
          value={ref.profielId || ""}
          title="profiel"
          style={{ ...selectStijl, flex: "0 1 40%" }}
          onChange={(e) => onChange(e.target.value ? metProject({ profielId: e.target.value, elementId: null }) : null)}
        >
          <option value="">(geen)</option>
          {ref.profielId && !profielen.some((p) => p.id === ref.profielId) && <option value={ref.profielId}>{profiel?.label || ref.profielId}</option>}
          {profielen.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        <select
          value={ref.elementId || ""}
          title={regel.label || regel.key}
          style={selectStijl}
          disabled={!profiel}
          onChange={(e) => onChange(metProject({ profielId: ref.profielId, elementId: e.target.value || null }))}
        >
          <option value="">(kies element)</option>
          {nietGevonden && <option value={ref.elementId}>{ref.elementId} (niet gevonden)</option>}
          {kandidaten
            .slice()
            .sort((a, b) => (a.naam || "").localeCompare(b.naam || ""))
            .map((el) => (
              <option key={el.id} value={el.id}>{el.naam || el.id}</option>
            ))}
        </select>
      </div>
    </div>
  );
}

function getTypeVan(profiel, element) {
  return (profiel.descriptor?.elementTypes || []).find((t) => t.id === element.elementType) || null;
}

/**
 * Operatie-keuze voor een bericht: doel-punt → levenslijn → instantieVan →
 * operaties. Waarde: {id, naam} (naam ook persistent, zodat het edge-label
 * geen cross-store-lookup nodig heeft).
 */
function OperatieKeuzeEditor({ regel, waarde, onChange, element, context }) {
  const elements = context?.elements || {};
  // Keten: bericht.target (punt/activatie) → randVan (levenslijn) → instantieVan.
  const doel = element?.target ? elements[element.target] : null;
  const lijn = doel?.data?.randVan ? elements[doel.data.randVan] : doel;
  const ref = lijn?.data?.instantieVan || null;
  const operaties = operatiesVanRef(ref);
  if (!ref) {
    return (
      <span style={{ fontSize: 11, color: "var(--s-fg-muted, #64748b)" }}>
        (typeer eerst de doel-levenslijn — "instantie van")
      </span>
    );
  }
  const bekend = waarde?.id && operaties.some((o) => o.id === waarde.id);
  return (
    <select
      value={waarde?.id || ""}
      title={regel.label || regel.key}
      style={selectStijl}
      onChange={(e) => {
        const op = operaties.find((o) => o.id === e.target.value);
        onChange(op ? { id: op.id, naam: op.naam } : null);
      }}
    >
      <option value="">(geen operatie)</option>
      {!bekend && waarde?.id && <option value={waarde.id}>{waarde.naam} (niet meer gevonden)</option>}
      {operaties.map((o) => (
        <option key={o.id} value={o.id}>{o.naam}</option>
      ))}
    </select>
  );
}

export { veldenVanElement };

/**
 * De actuele stand van een veldverwijzing: het veld zoals het nu in het model staat (naam en
 * uuid kunnen sinds het kiezen gewijzigd of aangevuld zijn), of null als het weg is.
 * @param {{profielId?: string, elementId?: string, veldNaam?: string, uuid?: string}|null} ref
 */
export function resolveerVeldRef(ref) {
  const opgelost = resolveerElementRef(ref);
  if (!opgelost) return null;
  const veld = zoekVeld(veldenVanElement(opgelost.element), ref);
  return veld ? { ...opgelost, veld } : null;
}

/** Het veld van een verwijzing: eerst op uuid (hernoemen gaat mee), anders op naam. */
function zoekVeld(velden, ref) {
  return (ref?.uuid && velden.find((v) => v.uuid === ref.uuid)) || velden.find((v) => v.naam === ref?.veldNaam) || null;
}

/**
 * Picker profiel → element → veld (datatype "veld-verwijzing", 16-11); waarde
 * `{profielId, elementId, veldNaam, uuid?}`. Alleen elementen die velden hebben.
 */
function VeldVerwijzingEditor({ regel, waarde, onChange }) {
  const ref = waarde || {};
  const heeftVelden = (el) => !el.source && veldenVanElement(el).length > 0;
  const profielen = getProfieltypen().filter(
    (p) => p.useStore?.getState?.().elements && (!regel.profielen || regel.profielen.includes(p.id)) && Object.values(p.useStore.getState().elements).some(heeftVelden)
  );
  const profiel = ref.profielId ? getProfieltype(ref.profielId) : null;
  const elementen = profiel ? Object.values(profiel.useStore.getState().elements || {}).filter(heeftVelden) : [];
  const element = profiel && ref.elementId ? profiel.useStore.getState().elements?.[ref.elementId] : null;
  const velden = veldenVanElement(element);
  const gekozen = zoekVeld(velden, ref);
  return (
    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }} data-testid={`veld-verwijzing-${regel.key}`}>
      <div style={{ display: "flex", gap: 4 }}>
        <select
          value={ref.profielId || ""}
          title="taal"
          style={{ ...selectStijl, flex: "0 1 40%" }}
          onChange={(e) => onChange(e.target.value ? { profielId: e.target.value, elementId: null } : null)}
        >
          <option value="">(geen)</option>
          {profielen.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        <select
          value={ref.elementId || ""}
          title="element"
          style={selectStijl}
          disabled={!profiel}
          onChange={(e) => onChange({ profielId: ref.profielId, elementId: e.target.value || null })}
        >
          <option value="">(kies element)</option>
          {elementen
            .slice()
            .sort((a, b) => (a.naam || "").localeCompare(b.naam || ""))
            .map((el) => (
              <option key={el.id} value={el.id}>{el.naam || el.id}</option>
            ))}
        </select>
      </div>
      <select
        value={gekozen?.naam || (ref.veldNaam ? "__weg__" : "")}
        title={regel.label || regel.key}
        style={selectStijl}
        disabled={!element}
        onChange={(e) => {
          const v = velden.find((x) => x.naam === e.target.value);
          onChange({ profielId: ref.profielId, elementId: ref.elementId, ...(v ? { veldNaam: v.naam, ...(v.uuid ? { uuid: v.uuid } : {}) } : {}) });
        }}
      >
        <option value="">(kies veld)</option>
        {!gekozen && ref.veldNaam && <option value={"__weg__"}>{ref.veldNaam} (niet meer gevonden)</option>}
        {velden.map((v) => (
          <option key={v.naam} value={v.naam}>{v.naam}{v.type ? ` : ${v.type}` : ""}</option>
        ))}
      </select>
    </div>
  );
}

registreerPropertyTypeEditor("veld-verwijzing", VeldVerwijzingEditor);
registreerPropertyTypeEditor("element-verwijzing", ElementVerwijzingEditor);
registreerPropertyTypeEditor("operatie-keuze", OperatieKeuzeEditor);
