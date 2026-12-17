/**
 * ElementInspector (diagramcore) — gegenereerd eigenschappen-paneel.
 *
 * Volledig metamodel-gedreven (vierde iteratie, plan §2):
 *   - een veld wordt bewerkt via de **PropertyTypes** van zijn FieldType;
 *   - een element-brede eigenschap (tekst, expressie, kleur) via de
 *     **PropertyTypes** van het ElementType (`properties`);
 *   - de widget per property komt uit de **registry datatype →
 *     PropertyTypeEditor** (propertyTypeEditors.jsx) — string, tekst,
 *     boolean, colour, en door profielen geregistreerde datatypes zoals
 *     "cel-expressie";
 *   - heeft een property `referenceTypes`, dan wint de VerwijzingsKiezer:
 *     kandidaten via de ReferenceResolvers van het DiagramType
 *     (keuzelijst + minibrowser, plan §4.5b).
 *
 * Props:
 *   element, elementType, fieldTypesById  — model + definitie
 *   kandidatenVoor(referenceTypeIds) → VerwijzingsKandidaat[]
 *   bewerkbaar, onUpdate(patch), onVerwijderVanDiagram?, onVerwijderUitModel?
 */
import { useCallback, useState } from "react";
import {
  getPropertyTypeEditor,
  VerwijzingsKiezer,
} from "./propertyTypeEditors.jsx";
import { metBeschrijving } from "../model/beschrijving.js";
import StempelRegels from "./StempelRegels.jsx";
import { metVerwijstNaar } from "../model/verwijstNaar.js";
import { isZichtbaar } from "../model/zichtbaarAls.js";
// Eigen opmaak, ook zonder open diagram: de stylesheet laadde alleen met de
// canvas mee, dus zonder diagram vielen de rijen terug op de browser-
// standaard (smal tekstvak, labels erboven — gemeld 2026-10-12).
import "../styles/diagramcore.css";
import { valideerElement } from "../model/validatie.js";

/** Eén property: kiezer bij referenceTypes, anders editor op datatype. */
function PropertyWidget({ regel, waarde, onChange, element, kandidatenVoor, editorContext }) {
  if (regel.referenceTypes?.length) {
    return (
      <VerwijzingsKiezer
        regel={regel}
        waarde={waarde}
        onChange={onChange}
        kandidaten={kandidatenVoor ? kandidatenVoor(regel.referenceTypes) : []}
      />
    );
  }
  const Editor = getPropertyTypeEditor(regel.datatype || "string") || getPropertyTypeEditor("string");
  return (
    <Editor regel={regel} waarde={waarde} onChange={onChange} element={element} context={editorContext} />
  );
}

/**
 * Eén veld-rij binnen een compartiment. Compact (MIM heeft 10 metagegevens
 * per attribuutsoort): de eerste drie "lichte" properties (typisch naam,
 * type, kardinaliteit) staan inline; de rest — vinkjes, definities — zit
 * achter de ⋯-knop in een detailpaneel met eigen labeltjes.
 */
/**
 * Welk focusbaar element in een veldregel heeft de focus (index), plus de
 * omringende lijst — zodat de focus na herordenen met het veld meegaat
 * (gemeld 2026-10-07: "de focus moet hem volgen, anders kun je in een lange
 * lijst niet verder omhoog").
 */
function focusPlek(rij) {
  if (!rij) return null;
  const focusbaar = [...rij.querySelectorAll("input, select, textarea, button")];
  const idx = focusbaar.indexOf(document.activeElement);
  // De regel zit in de VeldRij-wrapper (<div>), die in de compartimentlijst.
  return { lijst: rij.parentElement?.parentElement || null, index: idx };
}

/** Zet de focus op hetzelfde focusbare element in veldregel `rijIndex` van `lijst`. */
function focusNaarRij(plek, rijIndex) {
  if (!plek?.lijst || plek.index < 0) return;
  requestAnimationFrame(() => {
    const rijen = plek.lijst.querySelectorAll("[data-veld-rij]");
    const doel = rijen[rijIndex];
    const focusbaar = doel ? [...doel.querySelectorAll("input, select, textarea, button")] : [];
    focusbaar[plek.index]?.focus();
  });
}

/**
 * Uuid, alleen-lezen (beheer, `editorContext.toonUuids`; Mark 15-11): ingekort, voluit in de
 * tooltip, met kopiëren. Zonder uuid: wanneer hij ontstaat.
 */
function UuidRegel({ uuid, klein = false }) {
  const stijl = { fontSize: klein ? 10 : 11, color: "var(--s-fg-muted, #64748b)", fontFamily: "ui-monospace, monospace" };
  if (!uuid) return <div style={stijl} data-testid="uuid-regel" title="Een uuid komt zodra het element of veld een naam heeft en het project bewerkt mag worden">uuid: nog geen</div>;
  const kort = String(uuid).length > 13 ? `${String(uuid).slice(0, 8)}…${String(uuid).slice(-4)}` : String(uuid);
  return (
    <div style={{ ...stijl, display: "flex", alignItems: "center", gap: 6 }} data-testid="uuid-regel">
      <span title={String(uuid)}>uuid: {kort}</span>
      <button
        type="button"
        title="Kopieer de uuid"
        onClick={() => globalThis.navigator?.clipboard?.writeText?.(String(uuid))}
        style={{ font: "inherit", fontSize: 10, padding: "0 4px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 4, background: "transparent", color: "inherit", cursor: "pointer" }}
      >
        kopieer
      </button>
    </div>
  );
}

function VeldRij({ veld, fieldType, bewerkbaar, element, kandidatenVoor, editorContext, onChange, onVerwijder, onSchuif, eerste, laatste }) {
  // Vaste M3-beschrijving (2026-10-12): elk veld heeft er een, in het detail.
  const regels = metBeschrijving(fieldType?.properties || [{ key: "naam", datatype: "string" }], fieldType);
  const [detailOpen, setDetailOpen] = useState(false);
  const inline = [];
  const detail = [];
  for (const regel of regels) {
    if (!isZichtbaar(regel, { naam: veld.naam, ...veld.data })) continue; // M3 zichtbaarAls (27-10)
    const zwaar = regel.datatype === "boolean" || regel.datatype === "tekst";
    if (!zwaar && inline.length < 3) inline.push(regel);
    else detail.push(regel);
  }
  const waardeVan = (key) => (key === "naam" ? veld.naam : veld.data?.[key]);
  const zet = (key, waarde) => {
    if (key === "naam") onChange({ ...veld, naam: waarde });
    else onChange({ ...veld, data: { ...veld.data, [key]: waarde } });
  };
  const widget = (regel) => (
    <PropertyWidget
      key={regel.key}
      regel={regel}
      waarde={waardeVan(regel.key)}
      element={element}
      kandidatenVoor={kandidatenVoor}
      editorContext={editorContext}
      onChange={(w) => bewerkbaar && zet(regel.key, w)}
    />
  );
  // Aantal gevulde detail-properties: hint op de ⋯-knop.
  const gevuld = detail.filter((r) => {
    const w = waardeVan(r.key);
    return w !== undefined && w !== null && w !== "" && w !== false;
  }).length;
  return (
    <div>
      <div
        className="dc-inspector-rij"
        // Ctrl+↑/↓ met de focus in een veld van deze regel: herordenen.
        data-veld-rij=""
        onKeyDown={(e) => {
          if (!onSchuif || !(e.ctrlKey || e.metaKey) || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
          e.preventDefault();
          e.stopPropagation();
          onSchuif(e.key === "ArrowUp" ? "omhoog" : "omlaag", focusPlek(e.currentTarget));
        }}
      >
        {inline.map(widget)}
        {detail.length > 0 && (
          <button
            className="dc-mini-knop"
            title={detailOpen ? "Details verbergen" : `${detail.length} details${gevuld ? ` (${gevuld} gevuld)` : ""}`}
            style={gevuld && !detailOpen ? { borderColor: "var(--s-accent, #6366f1)" } : undefined}
            onClick={() => setDetailOpen((v) => !v)}
          >
            {detailOpen ? "▾" : "⋯"}
          </button>
        )}
        {bewerkbaar && onSchuif && (
          <>
            <button className="dc-mini-knop" title="Omhoog (Ctrl+↑)" disabled={eerste} onClick={(e) => onSchuif("omhoog", focusPlek(e.currentTarget.closest("[data-veld-rij]")))}>
              ↑
            </button>
            <button className="dc-mini-knop" title="Omlaag (Ctrl+↓)" disabled={laatste} onClick={(e) => onSchuif("omlaag", focusPlek(e.currentTarget.closest("[data-veld-rij]")))}>
              ↓
            </button>
          </>
        )}
        {bewerkbaar && (
          <button className="dc-mini-knop is-gevaar" title="Veld verwijderen" onClick={onVerwijder}>
            ×
          </button>
        )}
      </div>
      {editorContext?.toonUuids && <div style={{ margin: "-2px 0 4px 10px" }}><UuidRegel uuid={veld.data?.uuid} klein /></div>}
      {/* Wat de host onder een veld toont (editorContext.veldExtra; de Studio: verbanden, 17-12). */}
      {editorContext?.veldExtra?.(element, veld, detailOpen)}
      {detailOpen && (
        <div
          style={{
            margin: "0 0 8px 10px",
            padding: "4px 0 4px 10px",
            borderLeft: "2px solid var(--s-border, #cbd5e1)",
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          {detail.map((regel) => (
            <div key={regel.key} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <label className="dc-veldlabel" style={{ fontSize: 11 }}>
                {regel.label || regel.key}
              </label>
              {widget(regel)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Naam van een uiteinde van een connector; klik selecteert het (Mark, 07-11). */
function UiteindeNaam({ id, elements, onSelecteer }) {
  const el = elements?.[id];
  if (!el) return <span className="dc-inspector-uiteinde">{id}</span>;
  if (!onSelecteer) {
    return (
      <span className="dc-inspector-uiteinde" title={el.elementType}>
        <strong>{el.naam || "(naamloos)"}</strong>
      </span>
    );
  }
  return (
    <button type="button" className="dc-inspector-uiteinde dc-inspector-uiteinde-knop" title={`Selecteer ${el.naam || id}`} onClick={() => onSelecteer(id)}>
      <strong>{el.naam || "(naamloos)"}</strong>
    </button>
  );
}

export default function ElementInspector({
  element,
  elementType,
  fieldTypesById,
  kandidatenVoor,
  editorContext,
  bewerkbaar = false,
  onUpdate,
  onVerwijderVanDiagram,
  onVerwijderUitModel,
  verwijderUitModelUit = null,
  onSelecteerElement,
}) {
  const compartimenten = element.compartimenten || [];

  // Weergave-compartimenten uit de profiel-hook (bv. overgeërfde velden):
  // read-only getoond in de bijbehorende sectie, nooit opgeslagen.
  const extraCompartimenten =
    elementType?.hooks?.extraCompartimenten?.(element, {
      elements: editorContext?.elements || {},
    }) || [];

  // Profielregels (ElementType.hooks.valideer, 18-10): meldingen bovenaan de inspector, bv. een
  // use case zonder primaire actor en zonder trigger. Zie diagramcore/model/validatie.js.
  const meldingen = valideerElement(elementType, element, { elements: editorContext?.elements || {} });

  // Afgeleide eigenschappen (M3-hook, 08-11): alleen-lezen regels die het profiel uitrekent, bv.
  // het domein uit het package in de boom. Eén met inOndertitel staat ook in de ondertitel.
  const afgeleid = elementType?.hooks?.afgeleideEigenschappen?.(element, { elements: editorContext?.elements || {}, diagrams: editorContext?.diagrams || {} }) || [];
  const inOndertitel = afgeleid.find((r) => r.inOndertitel);
  const ondertitel = inOndertitel ? inOndertitel.waarde : element.data?.domein;

  /** Vervang de velden van één compartiment (maakt het aan als het ontbreekt). */
  const zetCompartiment = useCallback(
    (compartmentTypeId, velden) => {
      const bestaand = compartimenten.some((c) => c.compartmentType === compartmentTypeId);
      const volgende = bestaand
        ? compartimenten.map((c) => (c.compartmentType === compartmentTypeId ? { ...c, velden } : c))
        : [...compartimenten, { compartmentType: compartmentTypeId, velden }];
      onUpdate({ compartimenten: volgende });
    },
    [compartimenten, onUpdate]
  );

  return (
    <div className="dc-inspector">
      <h3>{element.naam || "(naamloos)"}</h3>
      <p className="dc-inspector-sub">
        {elementType?.label || element.elementType}
        {ondertitel ? ` · ${ondertitel}` : ""}
      </p>
      {editorContext?.toonUuids && <UuidRegel uuid={element.data?.uuid} />}
      {/* Wie maakte en wie wijzigde (Stempel, 12-12-2026). */}
      <StempelRegels x={element} />
      {/* Tussen welke elementen loopt deze verbinding? (Mark, 06-11: "ik kan op een REL niet
          zien wie A en B zijn"). Voor elke connector, in elke taal: bron → doel. */}
      {element.source && element.target && (
        <p className="dc-inspector-uiteinden" data-testid="inspector-uiteinden">
          <UiteindeNaam id={element.source} elements={editorContext?.elements} onSelecteer={onSelecteerElement} />
          <span className="dc-inspector-pijl" aria-label="naar"> → </span>
          <UiteindeNaam id={element.target} elements={editorContext?.elements} onSelecteer={onSelecteerElement} />
        </p>
      )}
      {meldingen.length > 0 && (
        <ul className="dc-inspector-meldingen" data-testid="inspector-meldingen">
          {meldingen.map((m, i) => (
            <li key={i} className={`dc-inspector-melding dc-inspector-melding--${m.niveau}`}>
              {m.niveau === "fout" ? "✖ " : m.niveau === "info" ? "ℹ " : "⚠ "}
              {m.tekst}
            </li>
          ))}
        </ul>
      )}

      {/* Naam */}
      <div className="dc-inspector-rij">
        <label className="dc-veldlabel">naam</label>
        <input
          type="text"
          value={element.naam || ""}
          readOnly={!bewerkbaar}
          onChange={(e) => bewerkbaar && onUpdate({ naam: e.target.value })}
        />
      </div>

      {afgeleid.map((r) =>
        r.blok ? (
          // Een lange afgeleide waarde (bv. de JSON van een Profiel, 22-11): alleen-lezen blok met kopieerknop.
          <div className="dc-inspector-rij is-afgeleid is-blok" key={`afg-${r.key}`} data-testid={`inspector-afgeleid-${r.key}`} title={r.uitleg || undefined}>
            <label className="dc-veldlabel">
              {r.label || r.key}{" "}
              <button type="button" className="dc-inspector-kopieer" onClick={() => navigator.clipboard?.writeText(String(r.waarde || ""))} title="Kopieer naar het klembord">
                Kopieer
              </button>
            </label>
            <pre className="dc-inspector-blok">{r.waarde || "—"}</pre>
            {r.uitleg && <span className="dc-inspector-uit">{r.uitleg}</span>}
          </div>
        ) : (
        <div className="dc-inspector-rij is-afgeleid" key={`afg-${r.key}`} data-testid={`inspector-afgeleid-${r.key}`} title={r.uitleg || undefined}>
          <label className="dc-veldlabel">{r.label || r.key}</label>
          <span className="dc-inspector-afgeleid">
            {r.waarde || "—"}
            {r.uitleg && <span className="dc-inspector-uit"> · {r.uitleg}</span>}
          </span>
        </div>
        )
      )}

      {/* PropertyTypes van het ElementType (tekst, expressie, kleur, …), met
          vooraan de vaste M3-beschrijving (diagramcore/model/beschrijving.js)
          en achteraan de vaste doorklik (model/verwijstNaar.js); een eigenschap met
          zichtbaarAls pas als haar voorwaarde geldt (model/zichtbaarAls.js). */}
      {metVerwijstNaar(metBeschrijving(elementType?.properties, elementType), elementType)
        .filter((regel) => isZichtbaar(regel, element.data))
        .map((regel) => {
          // M3-hook eigenschapUit (06-11): het profiel zet een eigenschap hier uit, met de reden
          // (canoniek: materieel/tijdprecisie bij een subtype — de tijdlijn komt van de ouder).
          const uit = elementType?.hooks?.eigenschapUit?.(element, regel.key, { elements: editorContext?.elements || {} }) || null;
          return (
            <div className={"dc-inspector-rij" + (uit ? " is-uit" : "")} key={regel.key} title={uit || undefined} data-uit={uit ? regel.key : undefined}>
              <label className="dc-veldlabel">{regel.label || regel.key}</label>
              <fieldset disabled={!!uit} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, flex: 1, display: "flex", alignItems: "center", gap: 6 }}>
                <PropertyWidget
                  regel={regel}
                  waarde={element.data?.[regel.key]}
                  element={element}
                  kandidatenVoor={kandidatenVoor}
                  editorContext={editorContext}
                  onChange={(w) => bewerkbaar && !uit && onUpdate({ data: { [regel.key]: w } })}
                />
                {uit && <span className="dc-inspector-uit">{uit}</span>}
              </fieldset>
            </div>
          );
        })}

      {/* z-order (voor/achter op het canvas) — generiek, altijd zichtbaar
          zodat de werking van "naar voor-/achtergrond" verifieerbaar is. */}
      {bewerkbaar && (
        <div className="dc-inspector-rij">
          <label className="dc-veldlabel">z-order</label>
          <input
            type="number"
            style={{ width: 90, flex: "0 0 auto" }}
            value={element.data?.zOrde ?? 0}
            onChange={(e) => onUpdate({ data: { zOrde: Number(e.target.value) || 0 } })}
          />
          <span style={{ fontSize: 11, color: "var(--s-fg-muted, #64748b)" }}>
            hoger = meer naar voren{elementType?.achtergrond ? " (kader start op −10)" : ""}
          </span>
        </div>
      )}

      {/* Compartimenten volgens het ElementType */}
      {(elementType?.compartments || []).map((def) => {
        if (def.verbergInInspector) return null;
        const instantie = compartimenten.find((c) => c.compartmentType === def.id);
        const velden = instantie?.velden || [];
        const fieldType = fieldTypesById?.[def.fieldType];
        const weergaveVelden = extraCompartimenten
          .filter((c) => c.compartmentType === def.id)
          .flatMap((c) => c.velden || []);
        return (
          <div className="dc-inspector-sectie" key={def.id}>
            <div className="dc-inspector-sectie-titel">{def.label || def.id}</div>
            {/* Weergave-velden: platte viewer-rijen (PropertyTypeViewer-kant),
                geen editors — dit is afgeleide informatie, geen invoer. */}
            {weergaveVelden.map((veld, i) => (
              <div
                key={`w${i}`}
                className="dc-inspector-rij"
                style={{ color: "var(--s-fg-muted, #64748b)", fontSize: 12 }}
              >
                <span style={{ flex: 1, fontStyle: veld.data?.cursief ? "italic" : undefined }}>
                  {veld.naam}
                </span>
                {veld.data?.typeLabel ? (
                  <span style={{ fontSize: 11 }}>{veld.data.typeLabel}</span>
                ) : null}
              </div>
            ))}
            {velden.map((veld, i) => (
              <VeldRij
                key={i}
                veld={veld}
                fieldType={fieldType}
                bewerkbaar={bewerkbaar}
                element={element}
                kandidatenVoor={kandidatenVoor}
                editorContext={editorContext}
                onChange={(nieuw) => zetCompartiment(def.id, velden.map((v, j) => (j === i ? nieuw : v)))}
                onVerwijder={() => zetCompartiment(def.id, velden.filter((_, j) => j !== i))}
                // Herordenen (↑/↓, Ctrl+↑/↓): wissel met de buur, één stap.
                onSchuif={(richting, plek) => {
                  const j = i + (richting === "omhoog" ? -1 : 1);
                  if (j < 0 || j >= velden.length) return;
                  const nieuw = velden.slice();
                  [nieuw[i], nieuw[j]] = [nieuw[j], nieuw[i]];
                  zetCompartiment(def.id, nieuw);
                  focusNaarRij(plek, j);
                }}
                eerste={i === 0}
                laatste={i === velden.length - 1}
              />
            ))}
            {bewerkbaar && !def.alleenWeergave && (
              <button
                className="dc-mini-knop"
                onClick={() =>
                  zetCompartiment(def.id, [...velden, { naam: "", fieldType: def.fieldType, data: {} }])
                }
              >
                + veld
              </button>
            )}
          </div>
        );
      })}

      {bewerkbaar && (
        <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
          {onVerwijderVanDiagram && (
            <button className="dc-mini-knop" onClick={onVerwijderVanDiagram}>
              Van diagram halen
            </button>
          )}
          {onVerwijderUitModel && (
            // `verwijderUitModelUit`: een reden waarom het hier niet kan (bv. een verwijzing naar
            // een element uit een andere taal, model/vreemd.js) — dan uitgegrijsd met die uitleg.
            <button
              className="dc-mini-knop is-gevaar"
              onClick={verwijderUitModelUit ? undefined : onVerwijderUitModel}
              disabled={!!verwijderUitModelUit}
              title={verwijderUitModelUit || undefined}
              data-testid="inspector-verwijder-uit-model"
            >
              Verwijder uit model
            </button>
          )}
        </div>
      )}
    </div>
  );
}
