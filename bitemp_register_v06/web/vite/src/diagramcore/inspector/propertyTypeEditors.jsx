/**
 * propertyTypeEditors — de registry datatype → PropertyTypeEditor (metamodel
 * §2, Implementatie-domein).
 *
 * Een PropertyType is declaratief {key, datatype, referenceTypes?}; de widget
 * die hem bewerkt wordt hier op datatype opgezocht. De core levert de
 * standaard-datatypes (string, tekst, boolean, integer, colour); profielen registreren
 * er eigen bij (bv. "cel-expressie" → de CEL-editor van canoniek-uml) zonder
 * dat de core-inspector verandert.
 *
 * Heeft een PropertyType `referenceTypes`, dan wint de VerwijzingsKiezer
 * (keuzelijst + minibrowser) — kandidaten komen dan via ReferenceResolvers
 * uit het model/runtime (plan §4.5b).
 *
 * Editor-contract: component met props
 *   { regel, waarde, onChange, element?, kandidaten? }
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { alleShapeTypeIds } from "../types/shapeType.js";
import { VormVoorbeeld } from "../canvas/VormVoorbeeld.jsx";
import { TypeIcoon, alleIcoonIds } from "../shapes/typeIconen.jsx";
import { naarGeheelGetal } from "./geheelGetal.js";

const _editors = new Map();

/** @param {string} datatype @param {Function} Component */
export function registreerPropertyTypeEditor(datatype, Component) {
  _editors.set(datatype, Component);
}

/** @param {string} datatype */
export function getPropertyTypeEditor(datatype) {
  return _editors.get(datatype);
}

// ── Standaard-editors (core) ────────────────────────────────────────────────

function StringEditor({ regel, waarde, onChange }) {
  return (
    <input
      type="text"
      value={waarde ?? ""}
      placeholder={regel.placeholder || regel.label || regel.key}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/**
 * Geheel getal (datatype "integer", 14-12): slaat een getal op, geen tekst; leeg = het veld weg.
 * Een oude waarde die nog als tekst ("5") bewaard is, toont hij gewoon; bij de eerste wijziging
 * wordt het een getal. `regel.min` / `regel.max` gaan als grenzen naar het invoerveld.
 */
function GeheelGetalEditor({ regel, waarde, onChange }) {
  const getoond = naarGeheelGetal(waarde);
  return (
    <input
      type="number"
      step={1}
      min={regel.min}
      max={regel.max}
      value={getoond ?? ""}
      placeholder={regel.placeholder || regel.label || regel.key}
      onChange={(e) => onChange(naarGeheelGetal(e.target.value))}
    />
  );
}

/**
 * Grote tekst (datatype "tekst", tegenover "string" = één regel): groeit mee
 * met de inhoud (Mark, 12-10: "het toelichting-veld mag meegroeien"),
 * vanaf 2 regels tot ±14 regels; daarboven een schuifbalk. Met de hand
 * groter slepen kan nog steeds (resize: vertical) — dat wint tot de inhoud
 * weer verandert.
 */
const TEKST_MAX_HOOGTE = 260;
function TekstEditor({ waarde, onChange }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    ta.style.height = "auto";
    const hoogte = Math.min(ta.scrollHeight + 2, TEKST_MAX_HOOGTE);
    ta.style.height = `${hoogte}px`;
    ta.style.overflowY = ta.scrollHeight + 2 > TEKST_MAX_HOOGTE ? "auto" : "hidden";
  }, [waarde]);
  return <textarea ref={ref} rows={2} value={waarde || ""} onChange={(e) => onChange(e.target.value)} />;
}

function BooleanEditor({ regel, waarde, onChange }) {
  // Alleen de checkbox: het label staat al vóór de rij (element-properties)
  // of in het veld-detailpaneel — dubbel label maakte de inspector breed.
  return (
    <input
      type="checkbox"
      title={regel.label || regel.key}
      checked={!!waarde}
      onChange={(e) => onChange(e.target.checked)}
      style={{ flex: "0 0 auto" }}
    />
  );
}

function ColourEditor({ regel, waarde, onChange }) {
  return (
    <input
      type="color"
      value={waarde || "#e2e8f0"}
      title={regel.label || regel.key}
      style={{ width: 36, height: 24, padding: 1, border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 6, cursor: "pointer" }}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/**
 * Shape-kiezer (P06): keuzelijst over de shape-registry met een live
 * mini-preview van de gekozen shape — zo zie je in de PE wat een
 * ElementType gaat worden. De preview gebruikt de kleur van het ontwerp
 * (data["m3:kleur"], de M3-naam in het Profiel-ontwerp) als die er is.
 */
function ShapeKeuzeEditor({ regel, waarde, onChange, element }) {
  const ids = alleShapeTypeIds().filter((id) => !["anker", "edge"].includes(id));
  const gekozen = waarde || "class-box";
  // Een id dat (nog) niet in de lijst staat, bv. uit een ouder profiel: blijft kiesbaar.
  const opties = ids.includes(gekozen) ? ids : [gekozen, ...ids];
  return (
    <div style={{ flex: 1, minWidth: 0, display: "flex", gap: 6, alignItems: "center" }}>
      <select
        value={gekozen}
        onChange={(e) => onChange(e.target.value)}
        style={{ flex: 1, minWidth: 0, font: "inherit", fontSize: 12, padding: "3px 4px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 6, background: "var(--s-panel, #fff)", color: "var(--s-fg, #1e293b)" }}
      >
        {opties.map((id) => (
          <option key={id} value={id}>{id}</option>
        ))}
      </select>
      <div
        title={`preview: ${gekozen}`}
        style={{ flex: "0 0 auto", width: 78, height: 40, overflow: "hidden", borderRadius: 6, border: "1px dashed var(--s-border, #cbd5e1)", position: "relative", pointerEvents: "none" }}
      >
        <VormVoorbeeld shapeId={gekozen} naam={element?.naam || "Aa"} kleur={element?.data?.["m3:kleur"] ?? element?.data?.doelKleur} breedte={76} hoogte={38} />
      </div>
    </div>
  );
}

/** Icoon-kiezer (P05/P06): registry-lijst met het icoon zelf ernaast. */
function IcoonKeuzeEditor({ regel, waarde, onChange }) {
  const ids = alleIcoonIds();
  return (
    <div style={{ flex: 1, minWidth: 0, display: "flex", gap: 6, alignItems: "center" }}>
      <select
        value={waarde || ""}
        onChange={(e) => onChange(e.target.value)}
        style={{ flex: 1, minWidth: 0, font: "inherit", fontSize: 12, padding: "3px 4px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 6, background: "var(--s-panel, #fff)", color: "var(--s-fg, #1e293b)" }}
      >
        <option value="">(volgt de shape)</option>
        {ids.map((id) => (
          <option key={id} value={id}>{id}</option>
        ))}
      </select>
      <span style={{ flex: "0 0 auto", display: "inline-flex", width: 20, justifyContent: "center" }} title={waarde || "shape-fallback"}>
        <TypeIcoon elementType={{ icoon: waarde || undefined, shape: "class-box" }} maat={16} />
      </span>
    </div>
  );
}

/**
 * Keuze uit een vaste lijst (PropertyType.opties: [{waarde, label}]).
 * Declaratief alternatief voor vrije strings — bv. het soort BPMN-event
 * (bericht/timer/fout) of ArchiMate-access (lezen/schrijven). Een lege
 * eerste optie ("(geen)") ontstaat door een optie met waarde "".
 */
function KeuzeEditor({ regel, waarde, onChange }) {
  const basis = regel.opties || [];
  // Een opgeslagen waarde buiten de lijst (bv. "1" uit een oud model) blijft
  // zichtbaar als eigen optie — anders toont de select stil de eerste optie.
  const opties =
    waarde != null && waarde !== "" && !basis.some((o) => o.waarde === waarde)
      ? [...basis, { waarde, label: `${waarde} (buiten lijst)` }]
      : basis;
  return (
    <select
      value={waarde ?? ""}
      title={regel.label || regel.key}
      onChange={(e) => onChange(e.target.value)}
      style={{ flex: 1, minWidth: 0, font: "inherit", fontSize: 12, padding: "3px 4px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 6, background: "var(--s-panel, #fff)", color: "var(--s-fg, #1e293b)" }}
    >
      {opties.map((o) => (
        <option key={o.waarde} value={o.waarde}>{o.label}</option>
      ))}
    </select>
  );
}

/**
 * Diagram-kiezer (gedragsdiagram-primitief §3.2; over profielen heen sinds 20-10, M3 verwijstNaar).
 * Zonder `context.alleDiagrammen` een keuzelijst over de diagrammen van het eigen profiel; mét
 * een lijst per profiel (optgroups). Waarde: een kale diagram-id (dit profiel) of
 * {profielId, diagramId}. De gedragsverwijzing (`gedragDiagramId`) blijft binnen het eigen profiel
 * een kale id — de EA-lezer en XMI lezen die zo; `verwijst naar` bewaart altijd het object.
 * Een ↗-knop opent het gekozen diagram (`context.openDiagram`).
 */
function DiagramVerwijzingEditor({ regel, waarde, onChange, context }) {
  const eigen = context?.profielId || null;
  const groepen = context?.alleDiagrammen?.length
    ? context.alleDiagrammen
    : [{ profielId: eigen, label: "", diagrams: Object.values(context?.diagrams || {}).map((d) => ({ id: d.id, naam: d.naam })) }];
  // Een groep of waarde met `projectId` is een diagram in een gebruikt project (12-12).
  const huidig =
    typeof waarde === "object" && waarde
      ? { projectId: waarde.projectId || null, profielId: waarde.profielId || eigen, diagramId: waarde.diagramId }
      : waarde
        ? { projectId: null, profielId: eigen, diagramId: waarde }
        : null;
  const sleutel = (proj, p, d) => `${proj ? `@${proj}::` : ""}${p || ""}::${d}`;
  const gekozen = huidig ? sleutel(huidig.projectId, huidig.profielId, huidig.diagramId) : "";
  const bestaat =
    !huidig ||
    groepen.some((g) => (g.projectId || null) === huidig.projectId && (g.profielId || null) === (huidig.profielId || null) && g.diagrams.some((d) => d.id === huidig.diagramId));
  const kies = (v) => {
    if (!v) return onChange(null);
    let projectId = null;
    let rest = v;
    if (rest.startsWith("@")) {
      const i = rest.indexOf("::");
      projectId = rest.slice(1, i);
      rest = rest.slice(i + 2);
    }
    const [p, ...deel] = rest.split("::");
    const d = deel.join("::");
    const profielId = p || eigen;
    if (projectId) return onChange({ projectId, profielId, diagramId: d });
    // Gedragsverwijzing in het eigen profiel: kale id (achterwaarts); anders het object.
    onChange(regel.key !== "verwijstNaar" && profielId === eigen ? d : { profielId, diagramId: d });
  };
  // Dezelfde kiezer als elke andere verwijzing (keuzelijst + 🔍-minibrowser met zoekveld; Mark,
  // 21-10: "die hebben we op veel plaatsen al") — een volwassen model heeft honderden diagrammen.
  const kandidaten = useMemo(
    () => [
      ...(huidig && !bestaat ? [{ waarde: gekozen, label: `(verwijderd diagram: ${huidig.diagramId})`, groep: "" }] : []),
      ...groepen.flatMap((g) => g.diagrams.map((d) => ({ waarde: sleutel(g.projectId, g.profielId, d.id), label: d.naam || d.id, groep: groepen.length > 1 || g.label ? g.label || g.profielId : "" }))),
    ],
    [groepen, gekozen, bestaat]
  );
  const stijl = { flex: "none", font: "inherit", fontSize: 12, padding: "3px 6px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 6, background: "var(--s-panel, #fff)", color: "var(--s-fg, #1e293b)", cursor: "pointer" };
  return (
    <span style={{ display: "flex", gap: 4, flex: 1, minWidth: 0 }} data-testid={`diagram-verwijzing-${regel.key}`}>
      <VerwijzingsKiezer regel={{ ...regel, label: "geen" }} waarde={gekozen} onChange={kies} kandidaten={kandidaten} />
      {huidig && bestaat && context?.openDiagram && (
        <button type="button" title="Open dit diagram" onClick={() => context.openDiagram(huidig)} style={stijl}>
          ↗
        </button>
      )}
    </span>
  );
}

registreerPropertyTypeEditor("string", StringEditor);
registreerPropertyTypeEditor("shape-keuze", ShapeKeuzeEditor);
registreerPropertyTypeEditor("icoon-keuze", IcoonKeuzeEditor);
registreerPropertyTypeEditor("tekst", TekstEditor);
registreerPropertyTypeEditor("boolean", BooleanEditor);
registreerPropertyTypeEditor("integer", GeheelGetalEditor);
registreerPropertyTypeEditor("colour", ColourEditor);
registreerPropertyTypeEditor("keuze", KeuzeEditor);
registreerPropertyTypeEditor("diagram-verwijzing", DiagramVerwijzingEditor);

// ── VerwijzingsKiezer: keuzelijst + minibrowser op ReferenceResolvers ──────

/**
 * Keuzelijst (optgroups per ReferenceType) met een 🔍-knop die de
 * minibrowser opent: een popover met zoekveld en de kandidaten gegroepeerd
 * per soort en pad (package/domein). Zelfde kandidaten, rijkere kiezer.
 */
export function VerwijzingsKiezer({ regel, waarde, onChange, kandidaten = [] }) {
  const [open, setOpen] = useState(false);
  const [zoek, setZoek] = useState("");
  const ankerRef = useRef(null);
  const popRef = useRef(null);
  // Vaste positie in het venster (portal): in een smal paneel stak de
  // minibrowser (240px, rechts uitgelijnd op het anker) links buiten het
  // paneel en werd afgesneden (gemeld 2026-10-13). Nu binnen het venster
  // geklemd, en boven het anker als er onder te weinig ruimte is.
  const [pos, setPos] = useState(null);
  const BREED = 240;
  useLayoutEffect(() => {
    if (!open || !ankerRef.current) return;
    const r = ankerRef.current.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    const left = Math.max(8, Math.min(r.right - BREED, vw - BREED - 8));
    const onder = vh - r.bottom - 12, boven = r.top - 12;
    const naarBoven = onder < 220 && boven > onder;
    const maxHoogte = Math.max(140, Math.min(300, naarBoven ? boven : onder));
    setPos(naarBoven ? { left, bottom: vh - r.top + 4, maxHoogte } : { left, top: r.bottom + 4, maxHoogte });
  }, [open]);
  // Sluiten bij een klik buiten de minibrowser, of als het paneel scrollt of
  // het venster verandert (de vaste positie zou dan niet meer kloppen).
  useEffect(() => {
    if (!open) return undefined;
    const buiten = (e) => {
      if (popRef.current?.contains(e.target) || ankerRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const sluit = (e) => {
      if (popRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", buiten, true);
    window.addEventListener("scroll", sluit, true);
    window.addEventListener("resize", sluit);
    return () => {
      document.removeEventListener("mousedown", buiten, true);
      window.removeEventListener("scroll", sluit, true);
      window.removeEventListener("resize", sluit);
    };
  }, [open]);

  const groepeer = (lijst) => {
    const per = [];
    for (const k of lijst) {
      const naam = k.groep || "";
      let g = per.find((x) => x.naam === naam);
      if (!g) per.push((g = { naam, items: [] }));
      g.items.push(k);
    }
    return per;
  };

  // Ongefilterd voor de keuzelijst; gefilterd (zoekterm) voor de minibrowser.
  const alleGroepen = useMemo(() => groepeer(kandidaten), [kandidaten]);
  const groepen = useMemo(() => {
    const term = zoek.trim().toLowerCase();
    return groepeer(term ? kandidaten.filter((k) => k.label.toLowerCase().includes(term)) : kandidaten);
  }, [kandidaten, zoek]);

  const bekend = kandidaten.some((k) => k.waarde === waarde);
  const optie = (k) => (
    <option key={k.waarde} value={k.waarde}>
      {k.label}
      {k.icoon ? ` ${k.icoon}` : ""}
    </option>
  );

  return (
    <div ref={ankerRef} style={{ flex: 1, minWidth: 0, display: "flex", gap: 3, position: "relative" }}>
      <select
        value={waarde ?? ""}
        onChange={(e) => onChange(e.target.value)}
        style={{ flex: 1, minWidth: 0, font: "inherit", fontSize: 12, padding: "3px 4px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 6, background: "var(--s-panel, #fff)", color: "var(--s-fg, #1e293b)" }}
      >
        {waarde && !bekend && <option value={waarde}>{waarde}</option>}
        <option value="">{`(${regel.label || regel.key})`}</option>
        {alleGroepen.map((g) =>
          g.naam ? (
            <optgroup key={g.naam} label={g.naam}>
              {g.items.map(optie)}
            </optgroup>
          ) : (
            g.items.map(optie)
          )
        )}
      </select>
      <button
        className="dc-mini-knop"
        title="Bladeren…"
        onClick={() => {
          setZoek("");
          setOpen((v) => !v);
        }}
      >
        🔍
      </button>

      {open && pos && createPortal(
        <div
          ref={popRef}
          className="dc-minibrowser"
          style={{ position: "fixed", right: "auto", left: pos.left, top: pos.top ?? "auto", bottom: pos.bottom ?? "auto", maxHeight: pos.maxHoogte, zIndex: 400 }}
        >
          <input
            type="text"
            autoFocus
            placeholder="Zoek type…"
            value={zoek}
            onChange={(e) => setZoek(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          />
          <div className="dc-minibrowser-lijst">
            {groepen.length === 0 && <div className="dc-minibrowser-leeg">Geen kandidaten</div>}
            {groepen.map((g) => (
              <div key={g.naam || "_"}>
                {g.naam && <div className="dc-minibrowser-groep">{g.naam}</div>}
                {g.items.map((k) => (
                  <button
                    key={k.waarde}
                    className={"dc-minibrowser-item" + (k.waarde === waarde ? " is-actief" : "")}
                    onClick={() => {
                      onChange(k.waarde);
                      setOpen(false);
                    }}
                  >
                    <span>
                      {k.icoon ? `${k.icoon} ` : ""}
                      {k.label}
                    </span>
                    {k.pad?.filter(Boolean).length ? (
                      <span className="dc-minibrowser-pad">{k.pad.filter(Boolean).join(" / ")}</span>
                    ) : null}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
