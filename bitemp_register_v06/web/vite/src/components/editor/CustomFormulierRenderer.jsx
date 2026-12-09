import SchemaFormField from "./SchemaFormField";
import { bepaalWidgetOverride } from "./widgetOverrides";
import { vasteWaardenVanLijst, rijPastBijLijst } from "./nieuwFormulierMapping";
import RefMeerkeuze from "./RefMeerkeuze";
import MatrixKeuze from "../../vormen/MatrixKeuze";
import VormInvoer, { VORMINVOER } from "./VormInvoer";
import DragSortKeuze from "../../vormen/DragSortKeuze";
import PeriodKeuze from "../../vormen/PeriodKeuze";
import AddressSearch from "../../vormen/AddressSearch";
import { matrixAssen, matrixRijen, zetMatrixCel, zetMatrixExtra } from "../../vormen/matrix";
import { lijstVorm, keuzesNaarRijen, normaliseerVorm, VORMEN } from "../../vormen/vormen";
import { matchRefId } from "../../vormen/refMatch";
import { useSchema } from "../../context/SchemaContext";
import Uitleg, { UitlegContext } from "./Uitleg";
import useUitleggen from "../../hooks/useUitleggen";
import { layoutGebruiktUitleg, STANDAARD_TAAL } from "../../shared/uitleg";
import { waardeSleutel, berekenAfleiding, vulPlaatshouders } from "../../shared/formulierBron.js";
import { markdownNaarHtml } from "../../publicatie/markdown.js";

/** Stijl van een tekstblok per soort (taakformulier, FORMULIERDEFINITIES.md §2.7). */
const TEKST_STIJL = {
  "": { marginBottom: "0.75rem" },
  instructie: { marginBottom: "0.75rem", padding: "0.5rem 0.75rem", borderLeft: "4px solid var(--cg-accent, #6366f1)", background: "var(--cg-vlak, rgba(99,102,241,0.08))" },
  waarschuwing: { marginBottom: "0.75rem", padding: "0.5rem 0.75rem", borderLeft: "4px solid var(--cg-waarschuwing, #d97706)", background: "rgba(217,119,6,0.10)" },
};

// Opties per referentielijst, één keer per pagina opgehaald (voor matchRefId).
const refOptieCache = new Map();
function refOpties(baseUrl, refType) {
  if (!refOptieCache.has(refType)) {
    refOptieCache.set(refType, fetch(`${baseUrl}/api/viz/reflijst/${encodeURIComponent(refType)}/opties?size=1000`)
      .then((r) => (r.ok ? r.json() : { opties: [] })).then((d) => d?.opties || []).catch(() => []));
  }
  return refOptieCache.get(refType);
}

const LEGENDE_STIJL = { fontSize: "1rem", fontWeight: 600, padding: "0 0.5rem" };

/** De legend van een fieldset (groep, lijst) met het (i)-rondje erin en de uitleg eronder. */
function Legende({ element, id, vorm, label, children }) {
  return (
    <Uitleg element={element} vorm={vorm} label={label}>
      {({ knop, paneel }) => (
        <>
          <legend id={id} className="utrecht-heading-3" style={LEGENDE_STIJL}>{children}{knop}</legend>
          {paneel}
        </>
      )}
    </Uitleg>
  );
}

/**
 * CustomFormulierRenderer — rendert een formulier op basis van een layout-JSON
 * (uit een FormulierDefinitie_Layout record) en de velden van een entiteittype.
 *
 * Layout elementen:
 *  - { type: "formulier", elementen: [...] }         → root container
 *  - { type: "groep", label: "...", elementen: [...] } → section met heading
 *  - { type: "rij", elementen: [...] }               → horizontal flex row
 *  - { type: "veld", veld: "veldnaam", breedte: "50%" } → enkel invoerveld
 *  - { type: "conditioneel", als: "veld == 'waarde'", dan: [...] } → conditionele zichtbaarheid
 *  - { type: "lijst", bron: "ENT.GE", label, elementen: [...] } → herhaalbare sectie (meervoudig)
 *
 * Extra eigenschappen (plan 2026-09-22 §5.5, stap A):
 *  - veld.vasteWaarde   → niet getoond; buiten een lijst een vaste waarde, binnen een lijst
 *                         óók het filter: meerdere lijsten op dezelfde bron delen één array
 *                         en tonen elk alleen de rijen die bij hun vaste waarden passen.
 *  - veld.kopieerNaar   → bij invoer wordt de waarde ook naar dat (volle) pad geschreven.
 *  - lijst.min / max    → min rijen worden altijd getoond (vaste rij: min = max = 1),
 *                         boven max geen "toevoegen", op of onder min geen "verwijder".
 *  - lijst.widget       → "meerkeuze": één veld in het sjabloon; enum → checkboxes, referentielijst
 *                         → chips + zoekveld (RefMeerkeuze); per keuze een rij { ...vast, [veld]: keuze }.
 *  - veld.vorm / lijst.vorm (+ vormConfig) → de VORM van de invoer, los van de inhoud
 *                         (src/vormen/vormen.js). Een lijst met een vorm is een meer-uit-lijst;
 *                         `widget: "meerkeuze"` is daarvan de oude schrijfwijze. Nu gebouwd:
 *                         `image-map` (klikbare afbeelding, ImageMapKeuze) op veld en lijst.
 *  - uitleg / uitlegTekst / vormUitleg (veld, groep, lijst) → het (i)-rondje (Uitleg.jsx,
 *                         shared/uitleg.js): een code uit de uitleglijst, een eigen tekst, en
 *                         `vormUitleg: false` om de bediening-uitleg van de vorm weg te laten.
 *  - veld.nieuwFormulier→ (stap B) FD-id waarmee vanuit een relatieveld een nieuwe doel-ENT
 *                         ingebed kan worden aangemaakt (alleen op diepte 0, zie NieuwSubFormulier).
 *
 * Adressering: `veld` verwijst naar een veld-def in `velden` (op `naam`). Binnen
 * een `lijst` zijn veld-verwijzingen RELATIEF aan `bron`: de def-lookup gebruikt
 * `bron.veld`, terwijl de waarde in het item-object onder de relatieve naam leeft.
 *
 * Props:
 *  - layout:    geparsed layout-object (root element)
 *  - velden:    array van schema-API velddefinities [{ naam, type, format, enum, ... }]
 *  - values:    { veldnaam: waarde } huidige formulierwaarden
 *  - onChange:  (veldnaam, nieuweWaarde) => void
 *  - errors:    optioneel { veldnaam: foutmelding } voor validatie
 *  - readOnly:  forceer read-only voor alle velden
 *
 * Taakformulier (09-12, §2.7):
 *  - { type: "tekst", tekst, soort }  → tekstblok (markdown; {{adres}} vult een waarde in)
 *  - { type: "knop", label, actie }   → knop; roept `onActie(actie, element)` aan (zonder: geen werking)
 *  - veld.bron + bronPad              → een veld zonder velddefinitie uit het model is een tekstveld;
 *                                       zijn waarde staat in `values` onder zijn adres ("dossier:/a/b")
 *  - veld.verborgen                   → niet getoond
 *  - veld.leesUit                     → beginwaarde van dat adres, zolang het veld zelf leeg is
 *  - veld.afleiding                   → berekend en alleen-lezen (`gebruiker` voor de huidige gebruiker)
 */
export default function CustomFormulierRenderer({
  layout,
  velden,
  values,
  onChange,
  errors = {},
  readOnly = false,
  typeMeta = null,
  diepte = 0,
  toonValidatie,
  onActie = null,
  gebruiker = null,
}) {
  const { baseUrl = "" } = useSchema() || {};
  // De uitleglijst alleen ophalen als de layout ernaar verwijst (één keer per pagina, gedeeld).
  const uitlegIndex = useUitleggen(baseUrl, diepte === 0 && layoutGebruiktUitleg(layout));
  if (!layout || !velden) return null;

  // Velden lookup op naam voor snelle toegang
  const veldenByNaam = {};
  velden.forEach((v) => {
    if (v?.naam) veldenByNaam[v.naam] = v;
  });

  // scope = { values, onChange, padContext } — top-level is de flat prop-scope;
  // een lijst-rij levert een item-scope (relatieve velden + row-onChange).
  function renderElement(element, index, scope) {
    if (!element) return null;
    const { values: sVal, onChange: sOnChange, padContext } = scope;

    switch (element.type) {
      case "formulier":
        return (
          <div key={index} className="cg-custom-formulier">
            {(element.elementen || []).map((child, i) => renderElement(child, i, scope))}
          </div>
        );

      case "groep": {
        // Vorm op een groep (samengestelde invoer): periode (begin + einde als tijdlijn) of adres
        // zoeken (één zoekveld vult alle adresvelden). De velden blijven de opslag; een
        // `kopieerNaar` op zo'n veld blijft werken (bv. startdatum → Initiatief.aanvang.datum).
        const groepVorm = normaliseerVorm(element.vorm);
        if (groepVorm === "period" || groepVorm === "address-search") {
          const cfg = element.vormConfig || {};
          const kinderen = element.elementen || [];
          const zetVeld = (pad, val) => {
            sOnChange(pad, val);
            const el = kinderen.find((k) => k.type === "veld" && k.veld === pad);
            if (el?.kopieerNaar) onChange(el.kopieerNaar, val);
          };
          const labelId = `groep-${index}-label`;
          const periodeVelden = groepVorm === "period" ? [cfg.startField, cfg.endField] : [];
          return (
            <fieldset key={index} className="cg-form-section" style={{ marginBottom: "1rem", padding: "0.75rem", border: "1px solid var(--cg-rand, #ccc)", borderRadius: "6px" }}>
              {element.label && <Legende element={element} id={labelId} vorm={groepVorm} label={element.label}>{element.label}</Legende>}
              {element.beschrijving && <div className="utrecht-form-field-description" style={{ marginBottom: "0.5rem" }}>{element.beschrijving}</div>}
              {groepVorm === "period" ? (
                <PeriodKeuze begin={sVal?.[cfg.startField] ?? ""} einde={sVal?.[cfg.endField] ?? ""} config={cfg} readOnly={readOnly} labelId={labelId}
                  onChange={({ begin, einde }) => {
                    if (begin !== (sVal?.[cfg.startField] ?? "")) zetVeld(cfg.startField, begin);
                    if (einde !== (sVal?.[cfg.endField] ?? "")) zetVeld(cfg.endField, einde);
                  }} />
              ) : (
                <div style={{ marginBottom: "0.75rem" }}>
                  <AddressSearch waarden={sVal || {}} config={cfg} readOnly={readOnly} labelId={labelId}
                    onChange={(adresVelden) => Object.entries(adresVelden).forEach(([pad, val]) => {
                      // Een referentielijst-veld (bv. Locatie.adres.gemeente → Gemeente, land →
                      // LandenlijstLand) krijgt het id van het item: via de CBS-code of de naam.
                      const ref = veldenByNaam[pad]?.ref;
                      if (!ref || !val) { zetVeld(pad, val); return; }
                      refOpties(baseUrl, ref).then((opties) => { const id = matchRefId(val, opties); zetVeld(pad, id == null ? "" : String(id)); });
                    })} />
                </div>
              )}
              {/* De overige velden van de groep (bij adres: alle adresvelden, om na te kijken). */}
              {kinderen.filter((k) => !(k.type === "veld" && periodeVelden.includes(k.veld))).map((child, i) => renderElement(child, i, scope))}
            </fieldset>
          );
        }
        // Een groep zonder zichtbare inhoud (bv. alleen velden met vasteWaarde, of een
        // conditioneel blok dat dicht is) wordt niet getoond.
        const kinderen = (element.elementen || []).map((child, i) => renderElement(child, i, scope));
        if (kinderen.every((k) => k == null)) return null;
        return (
          <fieldset
            key={index}
            className="cg-form-section"
            style={{ marginBottom: "1rem", padding: "0.75rem", border: "1px solid var(--cg-rand, #ccc)", borderRadius: "6px" }}
          >
            {element.label && <Legende element={element} vorm={element.vorm} label={element.label}>{element.label}</Legende>}
            {kinderen}
          </fieldset>
        );
      }

      // Stap (10-11): een pagina. Hier nog als sectie met een kop onder elkaar; bladeren per
      // stap komt later. Zonder zichtbare inhoud niet tonen, net als een groep.
      case "stap": {
        const kinderen = (element.elementen || []).map((child, i) => renderElement(child, i, scope));
        if (kinderen.every((k) => k == null)) return null;
        return (
          <section key={index} className="cg-form-stap" data-stap={element.key || undefined} style={{ marginBottom: "1.5rem" }}>
            {element.label && <h2 className="utrecht-heading-2" style={{ fontSize: "1.2rem", margin: "0 0 0.5rem" }}>{element.label}</h2>}
            {element.beschrijving && <div className="utrecht-form-field-description" style={{ marginBottom: "0.5rem" }}>{element.beschrijving}</div>}
            {kinderen}
          </section>
        );
      }

      // Invoegen (10-11) lost de aanroeper op vóór het tekenen (shared/formulierInvoegen.js).
      // Staat het er nog, dan is het sjabloon niet gevonden of niet opgehaald: zeg dat.
      case "invoegen":
        return (
          <div key={index} style={{ color: "var(--cg-fout, red)", marginBottom: "0.75rem" }}>
            Formulier <code>{element.formulier || "?"}</code> is hier niet ingevoegd.
          </div>
        );

      case "rij": {
        const cellen = (element.elementen || []).map((child, i) => ({ child, inhoud: renderElement(child, i, scope) })).filter((c) => c.inhoud != null);
        if (cellen.length === 0) return null;
        return (
          <div key={index} style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
            {cellen.map(({ child, inhoud }, i) => (
              <div key={i} style={{ flex: child.breedte ? `0 0 ${child.breedte}` : "1 1 0", minWidth: 0 }}>
                {inhoud}
              </div>
            ))}
          </div>
        );
      }

      case "tekst": {
        const html = markdownNaarHtml(vulPlaatshouders(element.tekst, (adres) => sVal?.[adres] ?? values?.[adres]));
        return (
          <div key={index} className={`cg-formulier-tekst${element.soort ? ` cg-formulier-tekst--${element.soort}` : ""}`}
            role={element.soort === "waarschuwing" ? "note" : undefined}
            style={TEKST_STIJL[element.soort] || TEKST_STIJL[""]} dangerouslySetInnerHTML={{ __html: html }} />
        );
      }

      case "knop":
        return (
          <div key={index} style={{ marginBottom: "0.75rem" }}>
            <button type="button" className={`utrecht-button ${!element.actie || element.actie === "indienen" ? "utrecht-button--primary-action" : "utrecht-button--secondary-action"}`}
              data-actie={element.actie || "indienen"} disabled={readOnly}
              onClick={() => onActie?.(element.actie || "indienen", element)}>
              {element.label || "Verstuur"}
            </button>
          </div>
        );

      case "veld": {
        // Verborgen (taakformulier): het veld draagt een waarde mee, er is niets te tonen.
        if (element.verborgen) return null;
        // Vaste waarde: geen invoer. De waarde wordt bij opvoeren (nieuw-modus) of als
        // lijstfilter toegepast — zie nieuwFormulierMapping.
        if (element.vasteWaarde !== undefined && element.vasteWaarde !== null && element.vasteWaarde !== "") return null;
        // Def-lookup op het volle pad (padContext + relatieve naam); waarde en
        // onChange op de relatieve/scope-naam.
        const lookupNaam = padContext ? `${padContext}.${element.veld}` : element.veld;
        // Een veld met een bron (dossier, proces) bewaart zijn waarde onder zijn adres. Bindt het
        // (nog) niet aan het model, dan is er geen velddefinitie: het is dan een tekstveld.
        const sleutel = element.bron ? waardeSleutel(element) : element.veld;
        const veldDef = (element.veld && (veldenByNaam[lookupNaam] || veldenByNaam[element.veld]))
          || (element.bron ? { naam: element.label || element.key || element.bronPad || sleutel, type: "string" } : null);
        const afgeleid = element.afleiding
          ? berekenAfleiding(element.afleiding, { waarde: (adres) => sVal?.[adres] ?? values?.[adres], gebruiker })
          : undefined;
        if (!veldDef) {
          return (
            <div key={index} style={{ color: "var(--cg-fout, red)", marginBottom: "0.75rem" }}>
              Onbekend veld: <code>{lookupNaam}</code>
            </div>
          );
        }
        // Layout-overrides op het schema-veld: beschrijving, en eigen validatie (aanvullend op
        // het datatype, shared/datatypeValidatie.js).
        // `verplicht: true` (10-11) maakt strenger dan het model; opheffen kan niet.
        const veldMetOverride = element.beschrijving || element.validatie || element.verplicht === true
          ? { ...veldDef, ...(element.beschrijving ? { description: element.beschrijving } : {}), ...(element.validatie ? { validatie: element.validatie } : {}), ...(element.verplicht === true ? { verplicht: true } : {}) }
          : veldDef;
        return (
          <div key={index} style={element.breedte ? {} : undefined}>
            <SchemaFormField
              veld={veldMetOverride}
              value={element.afleiding ? afgeleid ?? "" : sVal?.[sleutel] ?? (element.leesUit ? sVal?.[element.leesUit] ?? values?.[element.leesUit] : undefined) ?? ""}
              onChange={(val) => {
                sOnChange(sleutel, val);
                // Eén invoer, twee doelen (bv. startdatum → Initiatief.aanvang.datum).
                if (element.kopieerNaar) onChange(element.kopieerNaar, val);
              }}
              error={errors[lookupNaam]}
              readOnly={readOnly || element.readonly || !!element.afleiding}
              widgetOverride={bepaalWidgetOverride(typeMeta, lookupNaam, element.widget)}
              vorm={element.vorm}
              vormConfig={element.vormConfig}
              labelOverride={element.label}
              uitlegElement={element}
              nieuwFormulier={element.nieuwFormulier}
              diepte={diepte}
              toonValidatie={toonValidatie}
            />
          </div>
        );
      }

      case "conditioneel": {
        const zichtbaar = element.conditie
          ? evalueerConditieObject(element.conditie, sVal)
          : evalueerConditie(element.als, sVal);
        if (!zichtbaar) return null;
        return (
          <div key={index}>
            {(element.dan || []).map((child, i) => renderElement(child, i, scope))}
          </div>
        );
      }

      case "lijst": {
        // Meervoudig: array van item-objecten onder `values[bron]`. Meerdere lijsten op
        // dezelfde bron delen die array; elke lijst ziet de rijen die bij haar vaste
        // waarden passen (vasteWaarde = filter én waarde).
        const bron = element.bron;
        const alle = Array.isArray(values?.[bron]) ? values[bron] : [];
        const vast = vasteWaardenVanLijst(element);
        const heeftFilter = Object.keys(vast).length > 0;
        const eigenIdx = alle.map((rij, i) => (heeftFilter ? (rijPastBijLijst(rij, vast) ? i : -1) : i)).filter((i) => i >= 0);
        const min = Number(element.min) > 0 ? Number(element.min) : 0;
        const max = Number(element.max) > 0 ? Number(element.max) : Infinity;
        const template = element.elementen || [];
        const zetAlle = (nieuw) => onChange(bron, nieuw);
        const isVasteRij = min > 0 && min === max;
        const legendaSuffix = isVasteRij ? null : "(meervoudig)";

        // Rijen die de lijst toont: eigen rijen, aangevuld tot `min` met virtuele lege
        // rijen (nog niet in de array; bij de eerste invoer worden ze toegevoegd).
        const getoond = eigenIdx.map((i) => ({ idx: i, rij: alle[i] }));
        while (getoond.length < min) getoond.push({ idx: -1, rij: { ...vast } });

        const rijScope = ({ idx, rij }) => ({
          values: rij,
          padContext: bron,
          onChange: (leaf, val) => {
            if (idx >= 0) zetAlle(alle.map((r, j) => (j === idx ? { ...r, [leaf]: val } : r)));
            else zetAlle([...alle, { ...vast, [leaf]: val }]);
          },
        });

        // Meerkeuze: één veld in het sjabloon → enum: checkbox per optie; referentielijst:
        // chips + zoekveld (RefMeerkeuze). Per keuze ontstaat een rij { ...vast, [veld]: keuze }.
        const vormVanLijst = lijstVorm(element);

        // Matrix (rating-grid): één lijstrij per rijwaarde (bv. type_bijdrage), per rij één
        // keuze voor het kolomveld (bv. schaal). Zelfde data als losse vaste-rij-lijsten.
        // Sorteren in manden (drag-sort): zelfde inhoud en data als de matrix, andere vorm.
        if (vormVanLijst === "drag-sort") {
          const assen = matrixAssen(element, (n) => veldenByNaam[`${bron}.${n}`]);
          const { rowField, columnField } = assen;
          const rijen = rowField ? matrixRijen(alle, eigenIdx, rowField) : {};
          const waarden = Object.fromEntries(Object.entries(rijen).map(([k, v]) => [k, String(v.rij?.[columnField] ?? "")]));
          const labelId = `lijst-${index}-${bron.replace(/\W/g, "_")}-label`;
          return (
            <fieldset key={index} className="cg-form-section" style={{ marginBottom: "1rem", padding: "0.75rem", border: "1px solid var(--cg-rand, #ccc)", borderRadius: "6px" }}>
              <Legende element={element} id={labelId} vorm={vormVanLijst} label={element.label || bron}>{element.label || bron}</Legende>
              {element.beschrijving && <div className="utrecht-form-field-description" style={{ marginBottom: "0.5rem" }}>{element.beschrijving}</div>}
              {assen.fouten.length > 0 && <ul style={{ color: "var(--cg-fout, red)", fontSize: "0.8rem", margin: "0 0 0.5rem", paddingLeft: "1rem" }}>{assen.fouten.map((f) => <li key={f}>{f}</li>)}</ul>}
              {rowField && columnField && (
                <DragSortKeuze rows={assen.rows} columns={assen.columns} waarden={waarden} config={element.vormConfig || {}}
                  onChange={(rij, kolom) => zetAlle(zetMatrixCel(alle, eigenIdx, vast, rowField, columnField, rij, kolom))}
                  readOnly={readOnly} labelId={labelId} />
              )}
            </fieldset>
          );
        }

        if (vormVanLijst === "rating-grid") {
          const assen = matrixAssen(element, (n) => veldenByNaam[`${bron}.${n}`]);
          const { rowField, columnField } = assen;
          const rijen = rowField ? matrixRijen(alle, eigenIdx, rowField) : {};
          const waarden = Object.fromEntries(Object.entries(rijen).map(([k, v]) => [k, String(v.rij?.[columnField] ?? "")]));
          const labelId = `lijst-${index}-${bron.replace(/\W/g, "_")}-label`;
          const extraScope = (rowValue) => ({
            values: rijen[rowValue]?.rij || {},
            padContext: bron,
            onChange: (leaf, val) => zetAlle(zetMatrixExtra(alle, eigenIdx, vast, rowField, rowValue, leaf, val)),
          });
          return (
            <fieldset key={index} className="cg-form-section" style={{ marginBottom: "1rem", padding: "0.75rem", border: "1px solid var(--cg-rand, #ccc)", borderRadius: "6px" }}>
              <Legende element={element} id={labelId} vorm={vormVanLijst} label={element.label || bron}>{element.label || bron}</Legende>
              {element.beschrijving && <div className="utrecht-form-field-description" style={{ marginBottom: "0.5rem" }}>{element.beschrijving}</div>}
              {assen.fouten.length > 0 && (
                <ul style={{ color: "var(--cg-fout, red)", fontSize: "0.8rem", margin: "0 0 0.5rem", paddingLeft: "1rem" }}>{assen.fouten.map((f) => <li key={f}>{f}</li>)}</ul>
              )}
              {rowField && columnField && (
                <MatrixKeuze
                  rows={assen.rows}
                  columns={assen.columns}
                  waarden={waarden}
                  onChange={(rij, kolom) => zetAlle(zetMatrixCel(alle, eigenIdx, vast, rowField, columnField, rij, kolom))}
                  hoekLabel={assen.rowElement?.label || ""}
                  kolomLabel={assen.columnElement?.label || ""}
                  required={assen.required}
                  toonFouten={toonValidatie !== false}
                  readOnly={readOnly}
                  labelId={labelId}
                  extraLabel={assen.extra[0]?.label || assen.extra[0]?.veld || "Toelichting"}
                  // Inklapbaar extra veld: open als er al iets staat.
                  heeftExtra={(rij) => assen.extra.some((e) => rijen[rij]?.rij?.[e.veld])}
                  // Een verplicht extra veld staat altijd open, zonder uitklapknop (anders staat
                  // "Toelichting" er twee keer en zit een verplicht veld verstopt).
                  extraInklapbaar={!assen.extra.some((e) => veldenByNaam[`${bron}.${e.veld}`]?.verplicht)}
                  renderExtra={assen.extra.length ? (rij) => assen.extra.map((e, ci) => renderElement({ ...e, label: e.label || e.veld }, ci, extraScope(rij))) : null}
                />
              )}
            </fieldset>
          );
        }

        if (vormVanLijst) {
          const keuzeEl = template.find((t) => t.type === "veld" && (t.vasteWaarde === undefined || t.vasteWaarde === null || t.vasteWaarde === ""));
          const keuzeDef = keuzeEl ? veldenByNaam[`${bron}.${keuzeEl.veld}`] : null;
          const opties = Array.isArray(keuzeDef?.enum) ? keuzeDef.enum.filter(Boolean) : [];
          const gekozen = new Set(getoond.filter((g) => g.idx >= 0).map((g) => String(g.rij?.[keuzeEl?.veld] ?? "")));
          const verwijder = (opt) => zetAlle(alle.filter((r, j) => !(eigenIdx.includes(j) && String(r?.[keuzeEl.veld] ?? "") === String(opt))));
          const toggle = (opt) => {
            if (gekozen.has(opt)) verwijder(opt);
            else zetAlle([...alle, { ...vast, [keuzeEl.veld]: opt }]);
          };
          // De vormenbibliotheek op een lijst (image-map, knoppen, kaarten, kaart van NL): zelfde
          // inhoud (meer uit een lijst), andere vorm. De vorm levert alleen sleutels;
          // keuzesNaarRijen maakt er dezelfde rijen van als de vinkjes.
          if (VORMINVOER.has(vormVanLijst)) {
            const labelId = `lijst-${index}-${bron.replace(/\W/g, "_")}-label`;
            return (
              <fieldset key={index} className="cg-form-section" style={{ marginBottom: "1rem", padding: "0.75rem", border: "1px dashed var(--cg-rand, #ccc)", borderRadius: "6px" }}>
              <Legende element={element} id={labelId} vorm={vormVanLijst} label={element.label || bron}>{element.label || bron}</Legende>
                {element.beschrijving && <div className="utrecht-form-field-description" style={{ marginBottom: "0.25rem" }}>{element.beschrijving}</div>}
                {!keuzeDef && <div style={{ color: "var(--cg-fout, red)" }}>{VORMEN[vormVanLijst]?.label || vormVanLijst} zonder keuzeveld: <code>{bron}</code></div>}
                {keuzeDef && (
                  <VormInvoer
                    vorm={vormVanLijst}
                    veld={keuzeDef}
                    config={element.vormConfig}
                    meervoudig
                    waarde={[...gekozen].filter(Boolean)}
                    onChange={(sleutels) => zetAlle(keuzesNaarRijen(alle, eigenIdx, keuzeEl.veld, vast, sleutels))}
                    readOnly={readOnly}
                    labelId={labelId}
                  />
                )}
              </fieldset>
            );
          }
          if (keuzeDef?.ref) {
            return (
              <fieldset key={index} className="cg-form-section" style={{ marginBottom: "1rem", padding: "0.75rem", border: "1px dashed var(--cg-rand, #ccc)", borderRadius: "6px" }}>
              <Legende element={element} vorm={vormVanLijst} label={element.label || bron}>{element.label || bron}</Legende>
                {element.beschrijving && <div className="utrecht-form-field-description" style={{ marginBottom: "0.25rem" }}>{element.beschrijving}</div>}
                <RefMeerkeuze
                  refType={keuzeDef.ref}
                  ids={[...gekozen].filter(Boolean)}
                  onAdd={(id) => zetAlle([...alle, { ...vast, [keuzeEl.veld]: id }])}
                  onRemove={verwijder}
                  readOnly={readOnly}
                />
              </fieldset>
            );
          }
          return (
            <fieldset key={index} className="cg-form-section" style={{ marginBottom: "1rem", padding: "0.75rem", border: "1px dashed var(--cg-rand, #ccc)", borderRadius: "6px" }}>
              <Legende element={element} vorm={vormVanLijst} label={element.label || bron}>{element.label || bron}</Legende>
              {element.beschrijving && <div className="utrecht-form-field-description" style={{ marginBottom: "0.25rem" }}>{element.beschrijving}</div>}
              {!keuzeDef && <div style={{ color: "var(--cg-fout, red)" }}>Meerkeuze zonder (enum-)veld: <code>{bron}</code></div>}
              {opties.length === 0 && keuzeDef && <div style={{ color: "var(--cg-fout, red)" }}>Meerkeuze vraagt een enum-veld: <code>{keuzeDef.naam}</code></div>}
              <div style={{ display: "flex", gap: "0.5rem 1.25rem", flexWrap: "wrap" }}>
                {opties.map((opt) => (
                  <label key={opt} style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: readOnly ? "default" : "pointer" }}>
                    <input type="checkbox" checked={gekozen.has(opt)} onChange={() => toggle(opt)} disabled={readOnly} />
                    {opt}
                  </label>
                ))}
              </div>
            </fieldset>
          );
        }

        return (
          <fieldset key={index} className="cg-form-section" style={{ marginBottom: "1rem", padding: "0.75rem", border: "1px dashed var(--cg-rand, #ccc)", borderRadius: "6px" }}>
              <Legende element={element} vorm={vormVanLijst} label={element.label || bron}>{element.label || bron} {legendaSuffix && <span style={{ fontWeight: 400, fontSize: "0.8em", color: "var(--cg-donkergrijs, #666)" }}>{legendaSuffix}</span>}</Legende>
            {element.beschrijving && <div className="utrecht-form-field-description" style={{ marginBottom: "0.25rem" }}>{element.beschrijving}</div>}
            {getoond.length === 0 && (
              <div style={{ color: "var(--cg-donkergrijs, #666)", fontSize: "0.875rem", marginBottom: "0.5rem" }}>Nog geen items.</div>
            )}
            {getoond.map((g, ri) => {
              const magWeg = !readOnly && g.idx >= 0 && getoond.length > min;
              return (
                <div key={ri} style={isVasteRij ? {} : { position: "relative", border: "1px solid var(--cg-rand, #e2e8f0)", borderRadius: "6px", padding: "0.5rem 0.75rem", marginBottom: "0.5rem" }}>
                  {!isVasteRij && (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.25rem" }}>
                      <span style={{ fontSize: "0.75rem", color: "var(--cg-donkergrijs, #666)" }}>#{ri + 1}</span>
                      {magWeg && (
                        <button type="button" onClick={() => zetAlle(alle.filter((_, j) => j !== g.idx))} style={{ border: "none", background: "none", color: "var(--cg-fout, #dc2626)", cursor: "pointer", fontSize: "0.9rem" }} title="Verwijder item">✕</button>
                      )}
                    </div>
                  )}
                  {template.map((child, ci) => renderElement(child, ci, rijScope(g)))}
                </div>
              );
            })}
            {!readOnly && getoond.length < max && (
              <button type="button" onClick={() => zetAlle([...alle, { ...vast }])} className="utrecht-button utrecht-button--secondary-action" style={{ fontSize: "0.8125rem", padding: "0.25rem 0.75rem" }}>
                ＋ {element.label || "item"} toevoegen
              </button>
            )}
          </fieldset>
        );
      }

      default:
        return null;
    }
  }

  const inhoud = renderElement(layout, 0, { values, onChange, padContext: null });
  if (diepte > 0) return inhoud; // een ingebed sub-formulier deelt de context van het hoofdformulier
  return <UitlegContext.Provider value={{ index: uitlegIndex, taal: documentTaal() }}>{inhoud}</UitlegContext.Provider>;
}

/** De taal van de pagina (<html lang>), anders Nederlands. */
function documentTaal() {
  const lang = typeof document !== "undefined" ? document.documentElement.lang : "";
  return (lang || STANDAARD_TAAL).slice(0, 2).toLowerCase();
}

/**
 * Evalueer een eenvoudige conditie-expressie tegen de huidige waarden.
 * Ondersteunt:
 *  - "veld == 'waarde'"     → gelijkheid
 *  - "veld != 'waarde'"     → ongelijkheid
 *  - "veld"                 → truthy check
 *  - "!veld"                → falsy check
 */
function evalueerConditie(expressie, values) {
  if (!expressie || typeof expressie !== "string") return true;

  const trimmed = expressie.trim();

  // veld == 'waarde' of veld == "waarde"
  const eqMatch = trimmed.match(/^(\w+)\s*==\s*['"](.*)['"]$/);
  if (eqMatch) {
    return String(values?.[eqMatch[1]] ?? "") === eqMatch[2];
  }

  // veld != 'waarde' of veld != "waarde"
  const neqMatch = trimmed.match(/^(\w+)\s*!=\s*['"](.*)['"]$/);
  if (neqMatch) {
    return String(values?.[neqMatch[1]] ?? "") !== neqMatch[2];
  }

  // !veld → falsy
  if (trimmed.startsWith("!")) {
    const veldNaam = trimmed.slice(1).trim();
    const val = values?.[veldNaam];
    return !val || val === "" || val === "false";
  }

  // veld → truthy
  const val = values?.[trimmed];
  return val != null && val !== "" && val !== "false";
}

/**
 * Evalueer een datagedreven conditie-object tegen de huidige waarden.
 * Vorm: { veld: "ENT.GE.veld", op: "==" | "!=" | "leeg" | "nietleeg", waarde? }
 * Robuuster dan de string-vorm en makkelijker te bouwen in de visuele editor.
 */
export function evalueerConditieObject(conditie, values) {
  if (!conditie || typeof conditie !== "object") return true;
  const { veld, op = "nietleeg", waarde } = conditie;
  const actueel = values?.[veld];
  const isLeeg = actueel == null || actueel === "" || actueel === "false";
  switch (op) {
    case "leeg": return isLeeg;
    case "nietleeg": return !isLeeg;
    case "==": return String(actueel ?? "") === String(waarde ?? "");
    case "!=": return String(actueel ?? "") !== String(waarde ?? "");
    default: return true;
  }
}
