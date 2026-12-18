/**
 * maakDiagramActiviteit — fabriek voor diagramcore-activiteiten (fase 5).
 *
 * Alles wat "Diagrammen (0.5)" kan (bewerkbare sandbox met eigen persistente
 * store, taakbalken, gegenereerde inspector, layout, undo/redo, contextmenu)
 * maar geparametriseerd op een DiagramType-descriptor — dé lakmoesproef van
 * het plan (§7, fase 5): een tweede profiel mag géén core- of shell-wijziging
 * vragen, alleen een tweede aanroep van deze fabriek.
 *
 * @param {Object} opties
 * @param {string} opties.id                - activiteit-id ("diagram05")
 * @param {string} opties.label             - activity-bar-label
 * @param {import("react").ReactNode} opties.icon
 * @param {Object} opties.descriptor        - DiagramType-descriptor (geregistreerd)
 * @param {(elementTypeId: string) => Object|null} opties.maakElement
 * @param {string} opties.persistKey        - localStorage-sleutel van de store
 * @param {string} opties.taakbalkSleutel   - localStorage-sleutel taakbalk-voorkeuren
 * @param {Object} [opties.taakbalkDefaults]
 * @param {string} opties.menuPrefix        - menuBus-eventprefix ("d05")
 * @param {string} opties.menuLabel         - hoofdmenu-label ("Diagram (0.5)")
 * @param {string} [opties.previewTekst]    - korte beschrijving van de taal (tooltip op het tabblad)
 * @param {string} [opties.status]          - "preview" (default)
 * @param {string} [opties.devHookNaam]     - window-hook voor e2e (alleen dev)
 * @param {Object} [opties.koppeling]       - optionele model-koppeling:
 *   {herlaadUitModel?, zetTerugNaarModel?, exporteerV3?, importeerV3?,
 *    DialogenComponent?, importBestand?} — zonder koppeling start de
 *   activiteit leeg en ontbreken de bijbehorende Bestand-menu-items.
 *   importBestand = {label, accept, binair?, verwerk(inhoud, bestandsnaam) → coreModel | null}
 *     (binair: true → `inhoud` is een ArrayBuffer i.p.v. tekst, bv. een EA .qea;
 *      null terug = de gebruiker brak af, bv. in een keuzedialoog)
 *   voor profiel-eigen bestandsformaten (bv. OAS 3.1 YAML).
 */
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useLayoutEffect,
  useCallback,
  useMemo,
  useRef,
  lazy,
  Suspense,
} from "react";
import { menuBus } from "../menuBus";
import useStudioStore from "../useStudioStore";
import { useToonUuids } from "../uuidZichtbaar.js";
import { vraagNaam, vraagBevestiging, vraagKeuze, vraagReview, toonMelding } from "../naamDialog.jsx";
import { useBeeldenStore, kopieerDiagramAlsLink, kopieerDiagramAlsSvgLink } from "../gedeeldeBeelden.js";

/** Boomstijl-keuzes in het menu: [kant, label]; de lijndata komt uit diagramcore/model/lijnvorm.js. */
const BOOM_KANTEN = [
  ["boven", "Verticaal"],
  ["onder", "Verticaal"],
  ["links", "Horizontaal"],
  ["rechts", "Horizontaal"],
];

/**
 * Lijndata van een connector zoals hij op het actieve diagram ligt: de
 * per-diagram override (diagram.lijnen) over de element-standaard. Alle
 * lijn-bewerkingen op de canvas (knikken, lijnvorm, boomstijl, uiteinden,
 * labels) schrijven naar het diagram — zie createDiagramStore.zetLijnen.
 */
function effectieveLijn(s, connectorId) {
  return { ...(s.elements[connectorId]?.data || {}), ...(s.diagrams[s.actiefDiagramId]?.lijnen?.[connectorId] || {}) };
}

import { hernoemBotsendeIds } from "../../diagramcore/model/hernoemBotsendeIds.js";
import { migreerBeschrijving } from "../../diagramcore/model/beschrijving.js";
import { migreerHernoemdeTypen, maakSuperprofielElement } from "../../diagramcore/types/superprofiel.js";
// Side-effect: registreert de datatypes "element-verwijzing" en
// "operatie-keuze" (instantie-van-concept) op het core-koppelvlak.
import "../elementVerwijzing.jsx";
import { ELEMENT_REF_MIME as REF_MIME } from "../../diagramcore/canvas/externDrop.js";
import { registreerProfieltype, getProfieltype, getProfieltypen } from "../profieltypeRegistry";
import { standVan, isWerkproject } from "../projectContext.js";
import { useGebruikteProjecten } from "../gebruikt/gebruikteProjectenStore.js";
import { GebruiktElementPaneel } from "../gebruikt/GebruiktElementPaneel.jsx";
import { haalGebruikteElementen } from "../gebruikt/gebruiktActies.js";
import { metVreemdeElementen, ontleedVreemdeId, vreemdeId, vreemdeProfielen } from "../../diagramcore/model/vreemd.js";
import { useVreemdeSelectie, zetVreemdeSelectie, LosGetoondContext } from "../vreemdeSelectie.js";
import { gebruikInHetProject } from "../gebruikInProject.js";
import { metKoppelingen, isKoppelingId, isKoppelType, linkIdVan, refVanCanvasId } from "../../diagramcore/model/koppellijnen.js";
import { afgeleideKoppelingen, isAfgeleideLink } from "../../diagramcore/model/afgeleideKoppelingen.js";
import MarksPaneel from "../MarksPaneel.jsx";
import MarksPopup from "../MarksPopup.jsx";
import { useMarksStore } from "../marksStore.js";
import { markRegels, markTeken, schermContext } from "../../marks/marksPaneel.js";
import { metMarksBijlage } from "../../marks/v3Bijlage.js";
import { effectieveMarks } from "../../marks/marks.js";
import { useKruisStore, useKoppelsoorten } from "./koppelingenActivity.jsx";
import { magTaalWijzigen, metOntwerpRecht, ALLEEN_LEZEN_TEKST } from "../ontwerpRecht.js";
import { deelTekst, volgVerhuisd, zoekUiteinde } from "../koppelDeel.js";
import { elementenVan as elementenVanTaal } from "../verbandActies.js";
import { ElementVerbanden, VeldVerbanden } from "../Verbanden.jsx";
import { openVerwijzing, alleDiagrammen, naamVanVerwijzing, diagrammenViaType } from "../doorklik.js";
import VerwezenDoorPaneel from "../VerwezenDoorPaneel.jsx";
import { doorklikVan } from "../../diagramcore/model/verwijstNaar.js";
import { lidConnectoren } from "../../diagramcore/types/containerVoor.js";
import { hangOmNaarContainer as hangOmNaarContainerKern, hangOmOnder as hangOmOnderKern } from "../../diagramcore/model/omhangen.js";
import { useExportInstellingen } from "../exportInstellingen.js";
import useUIStore from "../../store/useUIStore";
import { handelingenVanDiagram } from "../../diagramcore/types/handelingen.js";
import { paarNaOmhangen, staatMeerdereVoorkomensToe, vindVoorkomen } from "../../diagramcore/model/voorkomens.js";
import { effectieveConnectorGedaante, uiteindeConnectoren } from "../../diagramcore/canvas/materialiseerConnectoren.js";
import { bepaalOpnames } from "../../diagramcore/canvas/opname.js";
import { metGroepScheidingen } from "../../diagramcore/taskbar/scheidingen.js";

/** Huidige export-voorkeuren → opties voor layoutApi.exporteerAfbeelding. */
const leesExportOpties = () => {
  const s = useExportInstellingen.getState();
  return { achtergrondModus: s.achtergrond, schaal: s.schaal, marge: s.marge };
};
import { koppelModelStore, alsAfleiding } from "../sync/operaties.js";
import { startUuidAanvulling } from "../uuidAanvulling.js";
import { createDiagramStore, inEenUndoStap } from "../../diagramcore/model/createDiagramStore.js";
import { UITLIJN_MODES } from "../../diagramcore/layout/uitlijnen.js";
import { ANKER_PREFIX } from "../../diagramcore/canvas/materialiseerConnectoren.js";
import { UITLIJN_ICONEN } from "../../diagramcore/taskbar/uitlijnIcons.jsx";
import { Taskbar, useTaakbalkVoorkeuren, leesTaakbalkVoorkeuren } from "../../diagramcore/taskbar/Taskbar.jsx";
import ElementInspector from "../../diagramcore/inspector/ElementInspector.jsx";
import RelatiesPaneel from "../../diagramcore/inspector/RelatiesPaneel.jsx";
import GebruikPaneel from "../../diagramcore/inspector/GebruikPaneel.jsx";
import { gebruikteIds } from "../../diagramcore/model/gebruik.js";
import { relatiesVan, verborgenRelatiesVan, zichtbareLijnenVan } from "../../diagramcore/model/relaties.js";
import { gerelateerdeElementen, vrijePosities, kruisGraaf } from "../../diagramcore/model/gerelateerd.js";
import { wijstNaarOuder } from "../../diagramcore/types/layoutStijl.js";
import { knopTekst } from "./taakbalkTekst.js";
import { rasterVan, opRasterpunt, opRasterVoor } from "../../diagramcore/canvas/raster.js";
import { plaatsMaat, hoekRondPunt } from "../../diagramcore/canvas/plaatsMaat.js";
import { effectiefType, soortenVan, splitsSleutel, beginwaarden, hierarchieRegels, hierarchieRegelVoor } from "../../diagramcore/types/subtype.js";
import { boomLijn, boomKinderen, stijlLijn, getoondeStijl } from "../../diagramcore/model/lijnvorm.js";
import { TypeIcoon } from "../../diagramcore/shapes/typeIconen.jsx";
import { registreerIconenVocabulaire } from "../../diagramcore/shapes/iconenVocabulaire.jsx";
import { hernoemElement } from "../../diagramcore/model/hernoemen.js";
import { weergaveNaam } from "../../diagramcore/model/weergaveNaam.js";
import { splitsVeldSleutel } from "../../diagramcore/canvas/inlineNaam.js";
import { actieVoorEvent, bindingVoor, bindingVanEvent, toonBinding } from "../sneltoetsen.js";
import { schuifVeld } from "../../diagramcore/model/velden.js";
import { vindShapeSet } from "../../diagramcore/model/shapeSet.js";
import LegeCanvas from "./LegeCanvas.jsx";
import { toonHint, hintEersteElement, hintEersteRelatie } from "../hints.js";
import { zetKlembord, leesKlembord, uitAnderProject, verzamelInhoud, bereidPlakVoor, plakSamenvatting } from "../klembord.js";
import { bouwHierarchie } from "../boomRegels.js";
import { versieVan } from "../../diagramcore/types/profielVersie.js";
import { neemWachtendeFocus } from "../diepeLink.js";

/**
 * Inline naamveld voor lijstregels (elementenbrowser, diagramlijst): Enter
 * of focus verliezen bevestigt, Escape annuleert (onKlaar(null)). Vervangt
 * de window.prompt-popup; dezelfde stijl als in de projectboom.
 */
function NaamInvoer({ waarde, onKlaar, stijl }) {
  const klaarRef = useRef(false);
  const klaar = (v) => {
    if (klaarRef.current) return;
    klaarRef.current = true;
    onKlaar(v);
  };
  return (
    <input
      className="studio-project__mapnaam-invoer"
      style={{ flex: 1, minWidth: 0, font: "inherit", ...stijl }}
      defaultValue={waarde || ""}
      autoFocus
      onFocus={(e) => e.target.select()}
      onBlur={(e) => klaar(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" || e.key === "Escape") {
          // Focus terug naar de lijst (voor een volgende F2); niet bij blur.
          const blok = e.currentTarget.closest("[tabindex]");
          if (blok) setTimeout(() => blok.focus(), 0);
        }
        if (e.key === "Enter") klaar(e.target.value);
        else if (e.key === "Escape") klaar(null);
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onDragStart={(e) => e.preventDefault()}
    />
  );
}

/** Focus op een lijstcontainer leggen bij een klik erin (voor F2). */
function focusLijst(e) {
  if (!e.target.closest?.("input, textarea, select")) e.currentTarget.focus();
}

const DiagramCanvas = lazy(() => import("../../diagramcore/canvas/DiagramCanvas.jsx"));

// De integrale iconenset (vormgevingssessie §8.6a) — één keer registreren,
// vóór de eerste TypeIcoon-render; alle 0.5-activiteiten lopen langs deze
// fabriek, dus dit dekt taakbalken, elementen-browser én profiel-ontwerper.
registreerIconenVocabulaire();

const STANDAARD_TAAKBALK_DEFAULTS = {
  // Startposities: een stapel bovenin links (Maken, Verbinding, Uitlijnen,
  // Auto-layout) — niet meer verspreid tot halverwege het canvas, waar de
  // balken over het diagram heen vielen (gemeld 2026-10-07). De gebruiker
  // sleept ze zelf verder; de posities worden per balk bewaard.
  // `auto: true`: op één rij bovenin, links→rechts in deze volgorde, en
  // doorlopend naar een tweede rij als de rij vol is (gemeten breedtes, zie
  // de rij-indeling in de activiteit). Zelf slepen zet auto uit; Beeld →
  // "Taakbalken op een rij bovenin" zet alles weer op auto.
  maken: { zichtbaar: true, auto: true, positie: { x: 12, y: 12 } },
  verbinding: { zichtbaar: true, auto: true, positie: { x: 12, y: 66 } },
  uitlijnen: { zichtbaar: true, auto: true, positie: { x: 12, y: 120 } },
  "auto-layout": { zichtbaar: true, auto: true, positie: { x: 12, y: 174 } },
};

// Het Studio-klembord voor elementen (Ctrl+C / Ctrl+V op het canvas, Mark 06-11) staat in
// ../klembord.js: gedeeld door alle diagram-activiteiten én, sinds 11-11 (KLEM-1), door alle
// tabs van deze Studio. Plakken kan alleen in dezelfde taal.

export function maakDiagramActiviteit(opties) {
  const {
    id,
    label,
    icon,
    descriptor,
    maakElement: maakProfielElement,
    persistKey,
    taakbalkSleutel,
    taakbalkDefaults = STANDAARD_TAAKBALK_DEFAULTS,
    menuPrefix,
    menuLabel,
    // Korte beschrijving van de taal: tooltip op het tabblad in Modelleren (08-11; was de
    // "0.5 preview"-strook boven het canvas, Mark: "klopt die wel?").
    previewTekst = null,
    status = "preview",
    groep = "modelleren",
    // true → niet in de activity bar; alleen bereikbaar via menu Ga naar
    // (bv. de 0.5-DRD zolang DMN één ingang in de balk heeft).
    verborgenInBalk = false,
    // true → default niet in de balk; de gebruiker kan hem via Studio-
    // instellingen → Activiteiten weer aanzetten. Voor losse editors die
    // de Modelleren-host al dekt.
    standaardVerborgen = false,
    // Accentkleur van het profieltype (tab-streepje en sectie-stip in de
    // Modelleren-projectbrowser). Optioneel; zonder kleur een neutrale stip.
    kleur,
    devHookNaam,
    koppeling = null,
    // Activiteit-eigen menu-acties bovenin het hoofdmenu:
    // [{id, label, run(useStore)}] — bv. "Activeer profiel…" (trede 2).
    hoofdmenuExtra = [],
    // Zelfde vorm, maar dan in het rechtsklik-menu op een leeg stuk canvas.
    canvasMenuExtra = [],
    // Hoe heet een "diagram" in deze activiteit? De profiel-ontwerper zegt
    // bv. "profiel" — elk diagram stelt daar een profiel voor.
    diagramTerm = "diagram",
    // PE: één profiel per diagram — de browser toont dan alleen de elementen
    // van het actieve diagram (plus wat nergens op een diagram staat).
    browserAlleenActiefDiagram = false,
    // Optioneel onder-dock (verstelbaar + inklapbaar) onder de canvas:
    // { id, label, Component }. De Component krijgt { useStore } als props.
    // Bv. het shape-set-matrixpaneel van de profiel-editor.
    onderPaneel = null,
    // Extra startacties in de lege staat van een diagram: [{id, label, run(useStore)}],
    // bv. "Laad voorbeeld" (ontwerp Begeleiding in de Studio §2.1).
    startActies = [],
    // OperatieResolver-facet (ontwerp "Sequence hermetisch" §2):
    // (element, elements) => [{id, naam, …}] — welke operaties dit profiel
    // voor een element aanbiedt (UML-operaties, OAS-operations, …).
    operatiesVan = null,
  } = opties;
  // Superprofiel-typen (constraint, diagramverwijzing, …) kent de maakElement van een profiel
  // niet altijd; dan maakt het superprofiel ze (types/superprofiel.js, 20-10).
  const maakElement = (elementTypeId) => maakProfielElement(elementTypeId) || maakSuperprofielElement(elementTypeId);

  const ev = (naam) => `${menuPrefix}:${naam}`;
  const diagramTermMv = diagramTerm === "diagram" ? "diagrammen" : `${diagramTerm}en`;

  // hooks.nieuwElement: wat via een handeling binnenkomt afmaken (puur-uml: geheel-deel-merkteken).
  const useStore = createDiagramStore({ persistKey, nieuwElement: descriptor.hooks?.nieuwElement || null });

  /**
   * Een andere taal als bron van vreemde elementen op een diagram van deze taal (vreemd.js):
   * de elementen uit zijn store en zijn descriptor. Klassieke editors (BPMN/DMN-shim) hebben
   * geen elementen in deze vorm en doen niet mee.
   * Met `projectId` (11-12, plan Gebruikte projecten fase 3): die taal in een **gebruikt project**,
   * alleen-lezen via de projectcontext. Dat mag ook de taal van dit diagram zelf zijn.
   * @param {string} profielId
   * @param {string|null} [projectId]
   */
  const vreemdeBron = (profielId, projectId = null) => {
    if (!projectId && profielId === id) return null;
    const p = getProfieltype(profielId);
    if (!p || p.klassiek || !p.useStore || !p.descriptor) return null;
    if (projectId) {
      const stand = standVan(projectId, profielId);
      return stand?.alleenLezen ? { elements: stand.elements, descriptor: p.descriptor, label: p.label, projectNaam: stand.projectNaam || projectId } : null;
    }
    return { elements: p.useStore.getState().elements || {}, descriptor: p.descriptor, label: p.label };
  };
  // Projectsync (plan 2026-10-07, stap 2): elke modelactie wordt een benoemde
  // operatie in de outbox; undo/redo en migraties vangt het diff-vangnet.
  koppelModelStore(id, useStore);
  // Projectformaat 4 (15-11): ontbrekende uuid's aanvullen, afgeleid (uuid v5; studio/uuidAanvulling.js).
  if (koppeling?.vulUuids) startUuidAanvulling(id, useStore, koppeling.vulUuids);
  // Model-migratie (DiagramType.hooks.migreerModel): een persistente sandbox
  // bewaart de vorm van het moment van inladen. Breng hem bij — direct na het
  // hydrateren én na elke latere laad (project-import, herlaad). Buiten de
  // undo-historie: een migratie is geen gebruikershandeling.
  // Plus de generieke M3-migratie van de beschrijving (2026-10-12): oude
  // profielsleutels (DiagramType.oudeBeschrijvingSleutels) → data.beschrijving.
  const oudeSleutels = descriptor.oudeBeschrijvingSleutels || [];
  // En de hernoemde typen (M3 DiagramType.hernoemdeTypen, 20-10: ArchiMate toelichting → notitielijn).
  const hernoemd = descriptor.hernoemdeTypen || null;
  if (descriptor.hooks?.migreerModel || oudeSleutels.length || hernoemd) {
    const typeVan = (id) => descriptor.elementTypes.find((et) => et.id === id);
    const migreer = (state) => {
      const naHernoemen = migreerHernoemdeTypen(state.elements, hernoemd);
      const elements = migreerBeschrijving(naHernoemen || state.elements, oudeSleutels, typeVan) || naHernoemen;
      const vanHook = descriptor.hooks?.migreerModel?.({
        elements: elements || state.elements,
        diagrams: state.diagrams,
        meta: state.meta,
      });
      const bijgewerkt = vanHook || (elements ? { elements } : null);
      if (!bijgewerkt) return;
      const temporal = useStore.temporal?.getState?.();
      temporal?.pause?.();
      // Een migratie of afleiding is geen handeling: geen stempels (12-12-2026, sync/operaties.js).
      alsAfleiding(() => useStore.setState(bijgewerkt));
      temporal?.resume?.();
    };
    migreer(useStore.getState());
    useStore.subscribe((state, vorige) => {
      if (state.elements !== vorige.elements || state.diagrams !== vorige.diagrams || state.meta !== vorige.meta) {
        migreer(state);
      }
    });
  }
  if (devHookNaam && typeof window !== "undefined" && import.meta.env && import.meta.env.DEV) {
    window[devHookNaam] = useStore;
  }

  const fieldTypesById = Object.fromEntries((descriptor.fieldTypes || []).map((ft) => [ft.id, ft]));
  const elementTypesById = Object.fromEntries(descriptor.elementTypes.map((et) => [et.id, et]));
  // Containertypen ("slepen in een package"): ElementType.containerVoor wijst
  // naar het connectortype dat het lidmaatschap vastlegt (bv. "bevat") — of
  // naar een lijst (ArchiMate-grouping: aggregatie én compositie, 20-10).
  const containerConnectorIds = new Set(descriptor.elementTypes.flatMap((et) => lidConnectoren(et)));
  // Verbindingen die van kind naar ouder wijzen (M3 `wijstNaarOuder`: aard specialisatie/realisatie,
  // bv. generalisatie in UML/CM/use case, specialisatie in ArchiMate): in de boomstijl staat de
  // ouder daar aan het doel (Mark, 07-11).
  // Per element, niet per type: een elementsubtype kan de richting bepalen (M3 ElementSubtype,
  // 09-12: een associatie met een ruit wijst van deel naar geheel).
  const wijstElementNaarOuder = (c) => !!c && wijstNaarOuder(effectiefType(elementTypesById[c.elementType], c));

  /**
   * Hang een element om naar een container (of maak het los met containerId = null). De regels
   * (alleen lidmaatschapslijnen, verbindingsregels, geen kring, één container) staan sinds 06-11
   * in diagramcore/model/omhangen.js, gedeeld met de projectboom.
   */
  function hangOmNaarContainer(useStoreRef, elementId, containerId) {
    return hangOmNaarContainerKern(useStoreRef, elementTypesById, elementId, containerId);
  }

  let _connTeller = 0;
  let _plaatsTeller = 0;

  const Ctx = createContext(null);

  /**
   * Verbinding van één diagram halen zonder hem uit het model te verwijderen:
   * een eventuele box-gedaante (node) gaat van het diagram en de lijn wordt
   * hier verborgen (`diagram.verborgenConnectoren`). "Toon verborgen relaties"
   * (menu Beeld) of het relatiepaneel zet hem terug.
   */
  /**
   * Na het (terug)zetten van een bestaand element op een diagram: zijn op dit
   * diagram verborgen relaties komen mee terug — als de gebruiker dat wil
   * (Studio-instellingen → Modelleren, standaard aan; 13-10).
   */
  function naTerugzetten(diagramId, elementId) {
    if (!useStudioStore.getState().relatiesMeeTerug) return;
    const s = useStore.getState();
    for (const cid of verborgenRelatiesVan(s.diagrams[diagramId], s.elements, elementId)) s.toonConnectorOpDiagram(diagramId, cid);
  }

  /**
   * Eén undo-stap voor een actie plus wat het profiel er met een hook aan
   * toevoegt (naVerbinden, naVerwijderen): de eerste mutatie wordt bijgehouden,
   * de rest gebeurt met de historie gepauzeerd — Ctrl+Z zet dan alles terug.
   * Binnen `inEenUndoStap` staat de historie al op pauze: dan niets pauzeren of hervatten, anders
   * zou de rest van die ene stap weer los in de historie komen.
   */
  function metHookInEenStap(eerste, hook) {
    const temporal = useStore.temporal?.getState?.();
    const liep = temporal?.isTracking !== false;
    eerste();
    if (!liep) return hook();
    temporal?.pause?.();
    try {
      hook();
    } finally {
      temporal?.resume?.();
    }
  }

  /**
   * Zet een nieuw element op het diagram en laat het elementtype het afmaken (M3-hook
   * `naPlaatsen`, 09-12): het profiel mag er delen bij zetten (de pootjes van een onderdeel),
   * het element bijwerken (de volgende vrije naam) en de maat van het voorkomen zetten. In één
   * undo-stap met het plaatsen. Zonder hook is het alleen `addElementToDiagram`.
   */
  function zetOpDiagramMetHook(diagramId, el, positie, klik = null) {
    const et = descriptor.elementTypes.find((t) => t.id === el.elementType);
    metHookInEenStap(
      () => useStore.getState().addElementToDiagram(diagramId, el.id, positie),
      () => {
        const s = useStore.getState();
        // `klik`: de plek waar geklikt is (DiagramType.plaatsen "klik"), anders null. `positie` is de
        // hoek van het standaardvak; een type met een eigen maat rekent vanaf de klik.
        et?.hooks?.naPlaatsen?.(s.elements[el.id] || el, { s, diagramId, positie, klik });
      }
    );
  }

  /**
   * Een element uit de boom op het canvas gezet waarvan het type zegt: niet ik, maar een nieuw
   * element dat naar mij verwijst (M3-hook `neerzettenAls`, 10-12). Bv. een onderdeeldefinitie
   * (NE555) uit de bibliotheek wordt een onderdeel U1 met die definitie. Het nieuwe element gaat
   * de gewone weg (maakElement, naPlaatsen), in één undo-stap; zijn midden komt op de losplek.
   * Komt het element uit een **gebruikt project** (11-12, plan Gebruikte projecten fase 3; bv. de
   * bibliotheek als eigen project), dan krijgt de hook `projectId` en de elementen van dát project
   * mee: de verwijzing in het nieuwe element hoort dan het project te noemen.
   * @param {{elements?: Record<string, any>, projectId?: string|null}} [bron]
   * @returns {string|null} het id van het nieuwe element, of null (het type brengt niets voort)
   */
  function zetNeerAls(diagramId, bronEl, punt, { elements = null, projectId = null } = {}) {
    const s = useStore.getState();
    const spec = elementTypesById[bronEl?.elementType]?.hooks?.neerzettenAls?.(bronEl, { elements: elements || s.elements, diagramTypeId: s.diagrams[diagramId]?.diagramTypeId ?? s.diagramTypeId, projectId });
    if (!spec?.elementType) return null;
    const nieuw = maakElement(spec.elementType);
    if (!nieuw) return null;
    if (spec.data) nieuw.data = { ...(nieuw.data || {}), ...spec.data };
    if (spec.naam) nieuw.naam = spec.naam;
    let hoek = hoekRondPunt(punt, plaatsMaat(elementTypesById[spec.elementType], { width: 160, height: 70 }));
    if (opRasterVoor(descriptor, useStudioStore.getState().opRaster)) hoek = opRasterpunt(hoek, rasterVan(descriptor));
    metHookInEenStap(
      () => useStore.getState().addElement(nieuw),
      () => zetOpDiagramMetHook(diagramId, nieuw, hoek, punt)
    );
    return nieuw.id;
  }

  /**
   * Verplaats knopen op het canvas en laat het profiel daarna de weergave bijwerken (M3-hook
   * `naVerplaatsen` op het DiagramType, 09-12): Schakeling legt de draden van de geraakte netten
   * opnieuw. In één undo-stap met het verplaatsen. Zonder hook is het alleen de verplaatsing.
   * @param {string} diagramId
   * @param {string[]} nodeIds - de voorkomens die een nieuwe plek krijgen
   * @param {() => void} verplaats - de store-mutatie
   */
  function verplaatsMetHook(diagramId, nodeIds, verplaats) {
    const hook = descriptor.hooks?.naVerplaatsen;
    if (!hook) return verplaats();
    metHookInEenStap(verplaats, () => {
      const s = useStore.getState();
      const perNode = new Map((s.diagrams[diagramId]?.nodes || []).map((n) => [n.nodeId || n.elementId, n.elementId]));
      const voorkomens = nodeIds.filter((nodeId) => perNode.has(nodeId)).map((nodeId) => ({ nodeId, elementId: perNode.get(nodeId) }));
      if (voorkomens.length) hook(voorkomens, { s, diagramId });
    });
  }

  /** Uit het model, met de opruiming van het profiel (hooks.naVerwijderen) in dezelfde undo-stap. */
  function verwijderUitModel(elementId) {
    const el = useStore.getState().elements[elementId];
    if (!el) return;
    const et = descriptor.elementTypes.find((t) => t.id === el.elementType);
    metHookInEenStap(
      () => useStore.getState().deleteElement(elementId),
      () => et?.hooks?.naVerwijderen?.(el, { s: useStore.getState() })
    );
  }

  /**
   * Handelingen van een elementtype (M3 `ElementType.acties`, 09-12: draaien en spiegelen van een
   * onderdeel). `handelingenVan` geeft de handelingen van het type van één element; `doeHandeling`
   * voert er één uit op de voorkomens (`[{ nodeId, elementId }]`) waarvan het type die handeling
   * kent, samen in één undo-stap.
   */
  function handelingenVan(elementId) {
    const el = useStore.getState().elements[elementId];
    const et = el && descriptor.elementTypes.find((t) => t.id === el.elementType);
    return (et?.acties || []).filter((a) => a?.id && typeof a.doe === "function");
  }
  function doeHandeling(actieId, voorkomens) {
    const diagramId = useStore.getState().actiefDiagramId;
    if (!diagramId) return false;
    const werk = voorkomens
      .map((v) => ({ ...v, actie: handelingenVan(v.elementId).find((a) => a.id === actieId) }))
      .filter((v) => v.actie);
    if (!werk.length) return false;
    // Alle elementen in deze ronde (M3 `ActionType.doe`, ctx.selectie).
    const selectie = [...new Set(werk.map((v) => v.elementId))];
    inEenUndoStap(useStore, () => {
      for (const { nodeId, elementId, actie } of werk) {
        const s = useStore.getState();
        // Een eerdere handeling in dezelfde stap kan het element hebben weggehaald.
        if (s.elements[elementId]) actie.doe(s.elements[elementId], { s, diagramId, nodeId, selectie });
      }
    });
    return true;
  }

  /**
   * Handelingen van het diagramtype (M3 `DiagramType.acties`, 10-12: bv. alle draden van een
   * schakeling opnieuw leggen): op het open diagram, in één undo-stap. Verandert de handeling
   * niets, dan zegt de Studio dat.
   */
  const diagramHandelingen = () => handelingenVanDiagram(descriptor);
  function doeDiagramHandeling(actieId) {
    const actie = diagramHandelingen().find((a) => a.id === actieId);
    const voor = useStore.getState();
    const diagramId = voor.actiefDiagramId;
    if (!actie || !diagramId) return false;
    inEenUndoStap(useStore, () => actie.doe({ s: useStore.getState(), diagramId }));
    const na = useStore.getState();
    if (na.elements === voor.elements && na.diagrams === voor.diagrams) toonMelding({ titel: actie.label || actie.id, tekst: "Er is niets veranderd." });
    return true;
  }

  function haalConnectorVanDiagram(diagramId, connectorId) {
    const s = useStore.getState();
    const d = s.diagrams[diagramId];
    if (!d) return;
    // Een koppeling (koppellijnen.js) of een relatie van een andere taal (vreemd.js) is geen
    // element van deze taal: alleen op dit diagram verbergen.
    if (!s.elements[connectorId] && (isKoppelingId(connectorId) || ontleedVreemdeId(connectorId))) {
      s.verbergConnectorOpDiagram(diagramId, connectorId);
      return;
    }
    if (!s.elements[connectorId]) return;
    // M3 `verwijderen: "model"` (sequence-bericht): Delete haalt hem uit het model.
    if (descriptor.elementTypes.find((t) => t.id === s.elements[connectorId].elementType)?.verwijderen === "model") {
      verwijderUitModel(connectorId);
      return;
    }
    if ((d.nodes || []).some((n) => n.elementId === connectorId)) s.removeElementFromDiagram(diagramId, connectorId);
    s.verbergConnectorOpDiagram(diagramId, connectorId);
  }

  function Provider({ children }) {
    const [selectieId, setSelectieIdState] = useState(null);
    const [selectieVoorkomenId, setSelectieVoorkomenId] = useState(null);
    const setSelectieId = useCallback((elementId) => {
      setSelectieIdState(elementId);
      setSelectieVoorkomenId(null);
    }, []);
    const selecteerVoorkomen = useCallback((elementId, voorkomenId) => {
      setSelectieIdState(elementId);
      setSelectieVoorkomenId(voorkomenId || null);
    }, []);
    // Een klik op een mark-teken selecteert het element erbij (op een lijn is dat de verbinding:
    // het label hangt los van de lijn, dus de gewone klik selecteert daar niet).
    useEffect(() => {
      const toon = (e) => {
        const eid = e.detail?.elementId;
        if (eid && useStore.getState().elements[eid]) setSelectieId(eid);
      };
      window.addEventListener("omnium:marks-toon", toon);
      return () => window.removeEventListener("omnium:marks-toon", toon);
    }, [setSelectieId]);
    const [verbindingsType, setVerbindingsType] = useState(null);
    // Het elementsubtype dat bij de verbindingsmodus gekozen is (M3 ElementSubtype, 09-12): de
    // knop "Compositie" is de associatie met de ruit alvast gezet. In een ref, zodat `verbind`
    // (zonder afhankelijkheden) de actuele keuze leest.
    const [verbindingsSubtype, setVerbindingsSubtype] = useState(null);
    const verbindingsSubtypeRef = useRef(null);
    verbindingsSubtypeRef.current = verbindingsType && verbindingsSubtype ? { typeId: verbindingsType, subtypeId: verbindingsSubtype } : null;
    const verbindingsTypeRef = useRef(null);
    verbindingsTypeRef.current = verbindingsType;
    /** Kies de verbindingsmodus op een soortsleutel ("associatie" of "associatie#compositie"); nogmaals = uit. */
    const kiesVerbindingsSoort = useCallback((sleutel) => {
      const { typeId, subtypeId } = splitsSleutel(sleutel);
      const zelfde = verbindingsTypeRef.current === typeId && (verbindingsSubtypeRef.current?.subtypeId || null) === subtypeId;
      setVerbindingsSubtype(zelfde ? null : subtypeId);
      setVerbindingsType(zelfde ? null : typeId);
    }, []);
    /** De verbindingsmodus op een type zetten of uitzetten (zonder elementsubtype). */
    const zetVerbindingsType = useCallback((typeId) => {
      setVerbindingsSubtype(null);
      setVerbindingsType(typeId);
    }, []);
    // Werkbestand-import met keuze: het gelezen bestand wacht hier tot de
    // gebruiker kiest (over huidig diagram / ernaast / alles vervangen).
    const [importWacht, setImportWacht] = useState(null);
    // Export-keuzedialoog: {naam} zolang de gebruiker bereik/naam kiest.
    const [exportWacht, setExportWacht] = useState(null);
    // Imperatieve layout-API van de canvas (uitlijnen/snap/auto-layout/viewport).
    const layoutApiRef = useRef(null);
    // Diepe link (studio/diepeLink.js): zodra het gevraagde diagram open is, het element
    // selecteren en in beeld schuiven. Het canvas tekent en meet de knopen pas na een paar
    // frames, dus een paar pogingen; focusNode schuift alleen als de knoop buiten beeld valt.
    const actiefVoorLink = useStore((s) => s.actiefDiagramId);
    useEffect(() => {
      const timers = [];
      const probeer = () => {
        const did = useStore.getState().actiefDiagramId;
        const eid = did ? neemWachtendeFocus(id, did) : null;
        if (!eid) return;
        setSelectieId(eid);
        for (const ms of [150, 500, 1200]) timers.push(setTimeout(() => layoutApiRef.current?.focusNode?.(eid), ms));
      };
      probeer();
      const af = menuBus.on("studio:diepe-link-focus", probeer);
      return () => {
        af();
        timers.forEach(clearTimeout);
      };
    }, [actiefVoorLink, setSelectieId]);

    /** Spiegel het gekoppelde model in de sandbox (vervangt alles). */
    const herlaad = useCallback(async (metBevestiging = true) => {
      if (!koppeling?.herlaadUitModel) return;
      const s = useStore.getState();
      const heeftInhoud = Object.keys(s.elements).length > 0;
      if (metBevestiging && heeftInhoud && s.isDirty) {
        const ok = await vraagBevestiging({
          titel: "Herladen",
          tekst: "Herladen vervangt de hele sandbox door het actuele model.\nJe lokale wijzigingen gaan verloren. Doorgaan?",
          bevestig: "Herlaad",
          gevaar: true,
        });
        if (!ok) return;
      }
      s.laadModel(koppeling.herlaadUitModel());
      useStore.temporal.getState().clear();
      setSelectieId(null);
    }, []);

    // Eerste keer: alleen laden als de (persistente) sandbox nog leeg is.
    // `herlaad` wist zelf de history. Wis hier niet onvoorwaardelijk bij mount:
    // een mapimport kan plaatsvinden voordat dit profiel voor het eerst opent;
    // die ene atomaire undo-stap moet na het openen beschikbaar blijven.
    useEffect(() => {
      const s = useStore.getState();
      // Alleen de allereerste keer spiegelen: als de (persistente) sandbox nog
      // helemaal leeg is. Ook `diagrams` meetellen — een net aangemaakt maar nog
      // leeg diagram voegt géén elements toe, dus met alleen de elements-check
      // wiste deze herlaad dat diagram bij de volgende mount/reload weer weg
      // (bug: "Nieuw diagram" leek bij canoniek/MIM niets te doen).
      if (
        koppeling?.herlaadUitModel &&
        Object.keys(s.elements).length === 0 &&
        Object.keys(s.diagrams).length === 0
      ) {
        herlaad(false);
      }
    }, [herlaad]);

    // Meld element-selecties aan de buitenwereld: de Modelleren-inspector
    // laat dan zijn map-/diagram-eigenschappen los (die wonnen anders van
    // élke element-klik — de inspector leek dood).
    // Met het element erbij volgt de selectie in de projectboom het canvas
    // (en houdt de inspector geen element uit de boom vast nadat je op het
    // canvas iets anders koos — 2026-10-12).
    useEffect(() => {
      // Een element uit een andere taal (vreemd.js): de host toont het in de inspector van die
      // taal (LosElementInspector) en de boom selecteert het daar.
      // Een koppeling (koppellijnen.js) is geen element: de inspector van deze taal toont haar zelf.
      // (Met deze taal als profielId: dan toont de host de inspector van dit diagram.)
      if (isKoppelingId(selectieId)) {
        zetVreemdeSelectie(null);
        menuBus.emit("studio:element-geselecteerd", { profielId: id, elementId: selectieId });
        return;
      }
      const vreemd = ontleedVreemdeId(selectieId);
      if (vreemd?.projectId) {
        // Een element uit een gebruikt project: alleen-lezen, het staat in geen store van dit
        // project. De inspector van dit diagram toont het (GebruiktElementPaneel).
        zetVreemdeSelectie(null);
        menuBus.emit("studio:element-geselecteerd", { profielId: id, elementId: selectieId });
      } else if (vreemd) {
        // Eerst de context (vreemdeSelectie.js), dan de selectie: de inspector van die taal
        // toont het als verwijzing op dít diagram.
        const diagramId = useStore.getState().actiefDiagramId;
        zetVreemdeSelectie({
          ...vreemd,
          canvasProfielId: id,
          diagramId,
          sleutel: selectieId,
          haalVanDiagram: () => useStore.getState().removeElementFromDiagram(diagramId, selectieId),
        });
        menuBus.emit("studio:element-geselecteerd", vreemd);
      } else if (selectieId) {
        // De LosElementInspector van deze taal selecteert hetzelfde element zelf ook: dan blijft
        // de verwijzings-context staan.
        const vs = useVreemdeSelectie.getState().selectie;
        if (!(vs?.profielId === id && vs?.elementId === selectieId)) zetVreemdeSelectie(null);
        menuBus.emit("studio:element-geselecteerd", { profielId: id, elementId: selectieId });
      } else if (useVreemdeSelectie.getState().selectie?.canvasProfielId === id) {
        zetVreemdeSelectie(null);
      }
    }, [selectieId]);

    // Menubalk-acties via de menuBus.
    useEffect(() => {
      const af = [
        menuBus.on(ev("undo"), () => useStore.temporal.getState().undo()),
        menuBus.on(ev("redo"), () => useStore.temporal.getState().redo()),
        // Externe selectie (bv. klik op een element in de Modelleren-
        // projectboom): selecteer in de inspector van dit profiel.
        menuBus.on(ev("selecteer-element"), (elementId) => setSelectieId(elementId || null)),
        menuBus.on(ev("nieuw-diagram"), async () => {
          // Via de gedeelde naam-modal (vraagNaam) i.p.v. window.prompt: dat
          // werd door sommige browsers onderdrukt waardoor "Nieuw diagram"
          // stil mislukte. Standaardnaam uniek t.o.v. bestaande diagrammen.
          const bestaand = new Set(
            Object.values(useStore.getState().diagrams).map((d) => d.naam)
          );
          let voorstel = `Nieuw ${diagramTerm}`;
          for (let n = 2; bestaand.has(voorstel); n++) voorstel = `Nieuw ${diagramTerm} ${n}`;
          const naam = await vraagNaam({
            titel: `Nieuw ${diagramTerm}`,
            waarde: voorstel,
            bevestig: "Aanmaken",
          });
          if (!naam) return;
          useStore.getState().addDiagram({
            id: `${menuPrefix}_${Date.now()}`,
            naam,
            diagramType: descriptor.id,
          });
        }),
      ];
      if (koppeling?.herlaadUitModel) {
        af.push(menuBus.on(ev("herlaad"), () => herlaad(true)));
      }
      // Fase 4B: terugschrijven — de sandbox vervangt het gekoppelde model.
      if (koppeling?.zetTerugNaarModel) {
        af.push(
          menuBus.on(ev("zet-terug"), async () => {
            const ok = await vraagBevestiging({
              titel: "Terugschrijven naar het model",
              tekst:
                koppeling.zetTerugBevestiging ||
                "Dit vervangt het model in de klassieke UML-activiteit door de sandbox.\n" +
                  "Het oude model in die activiteit gaat verloren (de API blijft onaangeroerd). Doorgaan?",
              bevestig: "Terugschrijven",
              gevaar: true,
            });
            if (!ok) return;
            const overgeslagen = koppeling.zetTerugNaarModel(useStore.getState());
            if (overgeslagen?.length) {
              toonMelding({
                titel: "Niet alles meegenomen",
                tekst: `Niet meegenomen (geen tegenhanger in het oude model):\n• ${overgeslagen.join("\n• ")}`,
              });
            }
          })
        );
      }
      // Fase 4: V3-serialisatie (spiegel + delta) via de profiel-helpers.
      if (koppeling?.exporteerV3) {
        af.push(
          menuBus.on(ev("exporteer-v3"), () => {
            koppeling.vulUuids?.(useStore);
            const { v3: kaal, overgeslagen } = koppeling.exporteerV3(useStore.getState());
            // Marks als bijlage naast het model (18-11), voor de lagen die jij nu toepast.
            const ms = useMarksStore.getState();
            const v3 = metMarksBijlage(kaal, { lagen: ms.lagen, contexten: ms.contexten, marks: ms.marks }, ms.actieveContext);
            const naam = (v3.model?.naam || "model").toLowerCase().replace(/[^a-z0-9]+/g, "-");
            const blob = new Blob([JSON.stringify(v3, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${naam}-v3.json`;
            a.click();
            URL.revokeObjectURL(url);
            if (overgeslagen.length) {
              toonMelding({
                titel: "Niet alles meegenomen",
                tekst: `Niet meegenomen in de V3-export (geen V3-tegenhanger):\n• ${overgeslagen.join("\n• ")}`,
              });
            }
          })
        );
      }
      if (koppeling?.importeerV3) {
        af.push(
          menuBus.on(ev("importeer-v3"), () => {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = ".json,application/json";
            input.onchange = () => {
              const file = input.files?.[0];
              if (!file) return;
              file.text().then(async (tekst) => {
                let v3;
                try {
                  v3 = JSON.parse(tekst);
                } catch {
                  toonMelding({ tekst: "Dit bestand is geen geldige JSON." });
                  return;
                }
                const s = useStore.getState();
                if (Object.keys(s.elements).length > 0) {
                  const ok = await vraagBevestiging({
                    titel: "Sandbox vervangen",
                    tekst: "Importeren vervangt de hele sandbox door het gekozen V3-model.\nJe lokale wijzigingen gaan verloren. Doorgaan?",
                    bevestig: "Importeer",
                    gevaar: true,
                  });
                  if (!ok) return;
                }
                try {
                  s.laadModel(koppeling.importeerV3(v3));
                } catch (e) {
                  toonMelding({ tekst: `Import mislukt: ${e?.message || e}` });
                  return;
                }
                useStore.temporal.getState().clear();
                setSelectieId(null);
              });
            };
            input.click();
          })
        );
      }
      // 0.5-werkbestand: het eigen formaat integraal (elements + diagrammen
      // incl. viewports + meta) — voor élk profiel beschikbaar, zodat een
      // zorgvuldig geschoven view niet in localStorage gevangen zit.
      af.push(
        menuBus.on(ev("exporteer-05"), () => {
          const s = useStore.getState();
          const basis = s.diagrams[s.actiefDiagramId]?.naam || Object.values(s.diagrams)[0]?.naam || id;
          setExportWacht({
            naam: `${basis.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-05`,
          });
        })
      );
      af.push(
        menuBus.on(ev("importeer-05"), () => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".json,application/json";
          input.onchange = () => {
            const file = input.files?.[0];
            if (!file) return;
            file.text().then((tekst) => {
              let inhoud;
              try {
                inhoud = JSON.parse(tekst);
              } catch {
                toonMelding({ tekst: "Dit bestand is geen geldige JSON." });
                return;
              }
              if (inhoud?.formaat !== "studio05-diagram") {
                toonMelding({ tekst: "Dit is geen 0.5-werkbestand (formaat-veld ontbreekt)." });
                return;
              }
              if (inhoud.diagramType !== descriptor.id) {
                toonMelding({
                  titel: "Ander profiel",
                  tekst: `Dit werkbestand hoort bij het profiel "${inhoud.diagramType}" — open het in die activiteit.`,
                });
                return;
              }
              const s = useStore.getState();
              if (Object.keys(s.elements).length > 0) {
                // Keuzedialoog: over het huidige diagram heen, ernaast, of
                // alles vervangen (zie de import-helpers hieronder).
                setImportWacht(inhoud);
                return;
              }
              s.laadModel({
                diagramTypeId: descriptor.id,
                elements: inhoud.elements || {},
                diagrams: inhoud.diagrams || {},
                meta: inhoud.meta || null,
              });
              useStore.temporal.getState().clear();
              setSelectieId(null);
            });
          };
          input.click();
        })
      );
      // Profiel-eigen bestandsexport (bv. coreModel → OAS 3.1 YAML).
      if (koppeling?.exportBestand) {
        af.push(
          menuBus.on(ev("export-bestand"), () => {
            const staat = useStore.getState();
            let tekst;
            try {
              tekst = koppeling.exportBestand.maak(staat);
            } catch (e) {
              toonMelding({ tekst: `Export mislukt: ${e?.message || e}` });
              return;
            }
            const blob = new Blob([tekst], { type: "text/plain;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = koppeling.exportBestand.bestandsnaam?.(staat) || "export.txt";
            a.click();
            URL.revokeObjectURL(url);
          })
        );
      }
      // Profiel-eigen bestandsformaat (bv. OAS 3.1 YAML → coreModel).
      if (koppeling?.importBestand) {
        af.push(
          menuBus.on(ev("import-bestand"), () => {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = koppeling.importBestand.accept || "";
            input.onchange = () => {
              const file = input.files?.[0];
              if (!file) return;
              const inhoud = koppeling.importBestand.binair ? file.arrayBuffer() : file.text();
              inhoud.then(async (tekst) => {
                let model;
                try {
                  // `verwerk` mag async zijn (bv. een dialectkeuze via een dialoog).
                  model = await koppeling.importBestand.verwerk(tekst, file.name);
                } catch (e) {
                  toonMelding({ tekst: `Import mislukt: ${e?.message || e}` });
                  return;
                }
                if (!model) return; // afgebroken in een keuzedialoog
                const s = useStore.getState();
                // Niet-lege sandbox: toevoegen (één undo-stap) of vervangen
                // (geen undo). Toevoegen is de veilige standaard: de UML-
                // sandbox is ook het puur-uml-model van het Modelleren-project.
                let modus = "toevoegen";
                if (Object.keys(s.elements).length > 0) {
                  modus = await vraagKeuze({
                    titel: "Importeren",
                    label: "Wat moet er met wat er al staat gebeuren?",
                    opties: [
                      { waarde: "toevoegen", label: "Toevoegen naast wat er is (Ctrl+Z maakt het ongedaan)" },
                      { waarde: "vervangen", label: "Alles vervangen door het bestand (geen undo)" },
                    ],
                    bevestig: "Importeer",
                  });
                  if (!modus) return;
                }
                if (modus === "vervangen") {
                  s.laadModel(model);
                  useStore.temporal.getState().clear();
                } else {
                  const { elements, diagrams, eersteDiagramId } = hernoemBotsendeIds(model, s);
                  try {
                    s.importeerModel({ diagramTypeId: model.diagramTypeId ?? descriptor.id, elements, diagrams }, { modus: "toevoegen" });
                  } catch (e) {
                    toonMelding({ tekst: `Import geweigerd: ${e?.message || e}` });
                    return;
                  }
                  if (eersteDiagramId) useStore.getState().setActiefDiagram(eersteDiagramId);
                }
                setSelectieId(null);
              });
            };
            input.click();
          })
        );
      }
      return () => af.forEach((off) => off());
    }, [herlaad]);

    /** Import-keuze: toevoegen náást de bestaande diagrammen (id-remap). */
    const importErnaast = useCallback((inhoud) => {
      const s = useStore.getState();
      const ts = Date.now();
      const idMap = new Map(
        Object.keys(inhoud.elements || {}).map((oudId) => [
          oudId,
          s.elements[oudId] ? `imp${ts}_${oudId}` : oudId,
        ])
      );
      const her = (x) => idMap.get(x) || x;
      const nieuweEls = {};
      for (const [oudId, el] of Object.entries(inhoud.elements || {})) {
        nieuweEls[her(oudId)] = {
          ...el,
          id: her(oudId),
          ...(el.source ? { source: her(el.source) } : {}),
          ...(el.target ? { target: her(el.target) } : {}),
        };
      }
      const bestaande = Object.fromEntries(
        Object.entries(s.diagrams).map(([dk, d]) => [
          dk,
          { ...d, ...(s.viewports?.[dk] ? { viewport: s.viewports[dk] } : {}) },
        ])
      );
      let eersteNieuw = null;
      for (const [dk, d] of Object.entries(inhoud.diagrams || {})) {
        const nieuwDk = bestaande[dk] ? `imp${ts}_${dk}` : dk;
        if (!eersteNieuw) eersteNieuw = nieuwDk;
        bestaande[nieuwDk] = {
          ...d,
          id: nieuwDk,
          nodes: (d.nodes || []).map((n) => ({ ...n, elementId: her(n.elementId) })),
          edges: (d.edges || []).map((e) => ({ ...e, source: her(e.source), target: her(e.target) })),
        };
      }
      s.laadModel({
        diagramTypeId: descriptor.id,
        elements: { ...s.elements, ...nieuweEls },
        diagrams: bestaande,
        meta: s.meta || inhoud.meta || null,
        actiefDiagramId: eersteNieuw || s.actiefDiagramId,
      });
      useStore.temporal.getState().clear();
      setSelectieId(null);
    }, []);

    /**
     * Import-keuze: over het huidige diagram heen — bv. een eerdere layout
     * terughalen. Vervangt alleen het actieve diagram (nodes/edges/viewport)
     * door het overeenkomstige diagram uit het bestand; onbekende elementen
     * worden toegevoegd, bestaande element-data blijft ongemoeid.
     */
    const importOverHuidig = useCallback((inhoud) => {
      const s = useStore.getState();
      const actief = s.actiefDiagramId;
      if (!actief) return;
      const bronDiag =
        (inhoud.diagrams || {})[actief] || Object.values(inhoud.diagrams || {})[0];
      if (!bronDiag) {
        toonMelding({ tekst: "Het werkbestand bevat geen diagram." });
        return;
      }
      const elements = { ...s.elements };
      // Alleen elementen die bij het gekozen diagram horen: een werkbestand
      // met meerdere diagrammen sleepte anders tientallen zwevende elementen
      // mee de sandbox in (boom vol schuingedrukte rijen met ＋-knoppen).
      const opBron = new Set((bronDiag.nodes || []).map((n) => n.elementId));
      for (const [eid, el] of Object.entries(inhoud.elements || {})) {
        if (elements[eid]) continue;
        const hoortErbij =
          opBron.has(eid) ||
          (el.source && el.target && opBron.has(el.source) && opBron.has(el.target));
        if (hoortErbij) elements[eid] = el;
      }
      const diagrams = Object.fromEntries(
        Object.entries(s.diagrams).map(([dk, d]) => [
          dk,
          { ...d, ...(s.viewports?.[dk] ? { viewport: s.viewports[dk] } : {}) },
        ])
      );
      diagrams[actief] = {
        ...bronDiag,
        id: actief,
        naam: s.diagrams[actief]?.naam || bronDiag.naam,
        nodes: (bronDiag.nodes || []).filter((n) => elements[n.elementId]),
      };
      s.laadModel({
        diagramTypeId: descriptor.id,
        elements,
        diagrams,
        meta: s.meta || inhoud.meta || null,
        actiefDiagramId: actief,
      });
      useStore.temporal.getState().clear();
      setSelectieId(null);
    }, []);

    /** Import-keuze: alles vervangen door het werkbestand. */
    const importVervangAlles = useCallback((inhoud) => {
      useStore.getState().laadModel({
        diagramTypeId: descriptor.id,
        elements: inhoud.elements || {},
        diagrams: inhoud.diagrams || {},
        meta: inhoud.meta || null,
      });
      useStore.temporal.getState().clear();
      setSelectieId(null);
    }, []);

    /** Bouw en download het 0.5-werkbestand (alleen het huidige diagram, of alles). */
    const voerExportUit = useCallback((naam, alleenHuidig) => {
      const s = useStore.getState();
      let elements = s.elements;
      let diagramIds = Object.keys(s.diagrams);
      if (alleenHuidig && s.actiefDiagramId) {
        diagramIds = [s.actiefDiagramId];
        const opDiag = new Set(
          (s.diagrams[s.actiefDiagramId]?.nodes || []).map((n) => n.elementId)
        );
        elements = Object.fromEntries(
          Object.entries(s.elements).filter(
            ([eid, el]) =>
              opDiag.has(eid) ||
              (el.source && el.target && opDiag.has(el.source) && opDiag.has(el.target))
          )
        );
      }
      const diagrams = Object.fromEntries(
        diagramIds.map((did) => [
          did,
          { ...s.diagrams[did], ...(s.viewports?.[did] ? { viewport: s.viewports[did] } : {}) },
        ])
      );
      const inhoud = {
        formaat: "studio05-diagram",
        versie: 1,
        diagramType: descriptor.id,
        geexporteerd: new Date().toISOString(),
        elements,
        diagrams,
        meta: s.meta || null,
      };
      const blob = new Blob([JSON.stringify(inhoud, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(naam || "diagram").trim().replace(/\.json$/i, "") || "diagram"}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }, []);

    /** Nieuw element plaatsen op het actieve diagram (cascade rond het zwaartepunt). */
    // `opPunt` (flow-coördinaten): het midden van het nieuwe element, gekozen met een klik op het
    // canvas (M3 `DiagramType.plaatsen: "klik"`, 09-12). Zonder punt: een vrije plek in beeld.
    const plaatsNieuwElement = useCallback(async (elementTypeId, beginData = null, opPunt = null) => {
      // Een keuze bij het plaatsen (M3-hook `keuzeBijPlaatsen`, 11-12): het type biedt een zoekbare
      // lijst aan (Schakeling: de onderdeeldefinities in de bibliotheek). Bovenaan "zonder" = het
      // gewone element; een keuze geeft het type en de beginwaarden; annuleren = niet plaatsen.
      const keuzeHook = beginData ? null : descriptor.elementTypes.find((t) => t.id === elementTypeId)?.hooks?.keuzeBijPlaatsen;
      const keuzeSpec = keuzeHook?.(elementTypeId, { elements: useStore.getState().elements });
      if (keuzeSpec?.opties?.length) {
        const ZONDER = "__zonder__";
        const opties = [...(keuzeSpec.zonder ? [{ waarde: ZONDER, label: keuzeSpec.zonder }] : []), ...keuzeSpec.opties];
        const keuze = await vraagKeuze({ titel: keuzeSpec.titel || "Plaatsen", label: keuzeSpec.label || "Kies", opties, zoekbaar: opties.length > 8, bevestig: "Plaatsen" });
        if (!keuze) return;
        if (keuze !== ZONDER) {
          const spec = keuzeSpec.naarElement?.(keuze);
          if (spec?.elementType) {
            elementTypeId = spec.elementType;
            beginData = spec.data || null;
          }
        }
      }
      const el = maakElement(elementTypeId);
      if (!el) return;
      // Beginwaarden van een elementsubtype (de knop van een elementsubtype in de taakbalk).
      if (beginData) el.data = { ...(el.data || {}), ...beginData };
      if (!useStore.getState().actiefDiagramId) return;
      // Diagramverwijzing (superprofiel, 20-10): eerst kiezen waar hij naar wijst — zonder doel
      // is hij niets. Annuleren = niet plaatsen.
      if (elementTypeId === "diagramverwijzing" && !el.data?.verwijstNaar) {
        const huidig = useStore.getState().actiefDiagramId;
        const opties = alleDiagrammen().flatMap((g) =>
          g.diagrams
            .filter((d) => !(g.profielId === id && d.id === huidig))
            .map((d) => ({ waarde: `${g.profielId}::${d.id}`, label: `${d.naam || d.id} · ${g.label}` }))
        );
        if (!opties.length) {
          toonMelding({ titel: "Geen ander diagram", tekst: "Een diagramverwijzing wijst naar een ander diagram; dit project heeft er nog geen." });
          return;
        }
        const keuze = await vraagKeuze({ titel: "Diagramverwijzing", label: "Naar welk diagram wijst hij?", opties, zoekbaar: opties.length > 8, bevestig: "Plaatsen" });
        if (!keuze) return;
        const [profielId, ...rest] = keuze.split("::");
        el.data = { ...(el.data || {}), verwijstNaar: { profielId, diagramId: rest.join("::") } };
      }
      const s = useStore.getState();
      const dId = s.actiefDiagramId;
      if (!dId) return;
      _plaatsTeller += 1;
      // Plaats in het midden van wat de gebruiker nu ziet (kleine cascade zodat
      // opeenvolgende elementen elkaar niet exact bedekken).
      const midden = layoutApiRef.current?.viewportMidden?.();
      const cascade = (_plaatsTeller % 4) * 28;
      const et = descriptor.elementTypes.find((t) => t.id === elementTypeId);
      // De maat van een nieuw element van dit type: zijn midden komt op het punt (plaatsMaat.js).
      const maat = plaatsMaat(et, { width: 180, height: 100 });
      let positie = midden
        ? { x: midden.x - maat.width / 2 + cascade, y: midden.y - maat.height / 2 + cascade }
        : { x: 120 + cascade, y: 120 + cascade };
      // Elementen die alleen opzij bewegen (layoutDimensie "x", bv. een
      // sequence-levenslijn) staan in een rij: naast de rechterste soortgenoot,
      // op dezelfde hoogte — niet in de cascade (Mark, 15-10).
      if (opPunt) {
        positie = hoekRondPunt(opPunt, maat);
      } else if (et?.layoutDimensie === "x") {
        const soortgenoten = (s.diagrams[dId]?.nodes || []).filter((n) => s.elements[n.elementId]?.elementType === et.id && n.position);
        if (soortgenoten.length) {
          const rechts = soortgenoten.reduce((a, n) => (n.position.x > a.position.x ? n : a));
          positie = { x: rechts.position.x + (rechts.size?.width ?? 14) + 170, y: rechts.position.y };
        } else {
          positie = midden ? { x: midden.x - 300, y: midden.y - 200 } : { x: 120, y: 80 };
        }
      }
      // Op raster (melding #7, Hugo): ook een nieuw element valt op het raster.
      if (opRasterVoor(descriptor, useStudioStore.getState().opRaster)) positie = opRasterpunt(positie, rasterVan(descriptor));
      s.addElement(el);
      zetOpDiagramMetHook(dId, el, positie, opPunt);
      // De projectboom zet het nieuwe element in de map van dit diagram (boomregel
      // BOOM-1 in modellerenActivity: reageert op de nieuwe knoop in de store).
      // Belandt het nieuwe element in een container (lane/pool), dan wordt het
      // daar meteen lid van — anders ligt het er wél in maar hoort het er
      // niet bij, en weigert de afbakening onbegrijpelijk een sequence flow.
      // Een container zelf (nieuwe lane) alleen in een ándere container.
      const containerId = layoutApiRef.current?.containerOp?.(opPunt || { x: positie.x + maat.width / 2, y: positie.y + maat.height / 2 });
      if (containerId) hangOmNaarContainer(useStore, el.id, containerId);
      setSelectieId(el.id);
    }, []);

    /** Nieuwe connector (edge-drag op de canvas, regels al gecheckt). */
    const verbind = useCallback(({ connectorType, source, target, sourceHandle, targetHandle, van = null, naar = null, knikken = null }) => {
      // Een koppeling tussen twee talen (koppellijnen.js) is geen element van deze taal: ze komt in
      // de koppelingen-store, dezelfde als die van de matrix. Was ze hier verborgen, dan weer tonen.
      if (isKoppelType(connectorType?.id)) {
        const leg = (soort) => {
          const vanRef = refVanCanvasId(source, id);
          const naarRef = refVanCanvasId(target, id);
          useKruisStore.getState().legLink(vanRef, naarRef, soort);
          const s = useStore.getState();
          const linkId = `${vanRef.profielId}::${vanRef.elementId}##${naarRef.profielId}::${naarRef.elementId}`;
          if (s.actiefDiagramId) s.toonConnectorOpDiagram(s.actiefDiagramId, `koppeling:${linkId}`);
        };
        // "Andere soort…": een vrije soort (stereotype), Mark 07-11.
        if (connectorType.koppelSoort) leg(connectorType.koppelSoort);
        else vraagNaam({ titel: "Soort koppeling", label: "Soort (stereotype), bv. «gebruikt»" }).then((s) => s?.trim() && leg(s.trim()));
        return;
      }
      _connTeller += 1;
      const conn = {
        id: `conn_${Date.now()}_${_connTeller}`,
        naam: "",
        elementType: connectorType.id,
        source,
        target,
        compartimenten: [],
        data: {
          sourceHandle,
          targetHandle,
          // Gekozen via de knop van een elementsubtype: de eigenschap alvast gezet.
          ...(verbindingsSubtypeRef.current?.typeId === connectorType.id
            ? beginwaarden((connectorType.subtypes || []).find((st) => st.id === verbindingsSubtypeRef.current.subtypeId))
            : {}),
        },
      };
      const s = useStore.getState();
      // M3-hook naVerbinden: het profiel mag de nieuwe verbinding afmaken —
      // bv. een sequence-bericht krijgt zijn punten op de hoogte van de muis
      // (van/naar: flow-coördinaten bij begin en eind van de sleep). Eén
      // undo-stap met het leggen zelf (Ctrl+Z liet anders losse punten achter).
      metHookInEenStap(
        () => s.addElement(conn),
        () => {
          // Getekend met een klik per hoek: de hoeken zijn de knikken van de lijn op dit diagram.
          if (knikken?.length && s.actiefDiagramId) useStore.getState().zetLijn(s.actiefDiagramId, conn.id, { knikken });
          connectorType.hooks?.naVerbinden?.(conn, { s: useStore.getState(), diagramId: s.actiefDiagramId, van, naar, knikken: knikken || [] });
        }
      );
    }, []);

    const Dialogen = koppeling?.DialogenComponent || null;

    return (
      <Ctx.Provider
        value={{
          selectieId,
          setSelectieId,
          selectieVoorkomenId,
          selecteerVoorkomen,
          verbindingsType,
          setVerbindingsType: zetVerbindingsType,
          verbindingsSubtype,
          kiesVerbindingsSoort,
          herlaad,
          heeftKoppeling: !!koppeling?.herlaadUitModel,
          plaatsNieuwElement,
          verbind,
          layoutApiRef,
        }}
      >
        {children}
        {Dialogen && <Dialogen store={useStore} onGeladen={() => setSelectieId(null)} />}
        {importWacht && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 10000,
            }}
            onClick={(e) => e.target === e.currentTarget && setImportWacht(null)}
          >
            <div
              style={{
                background: "var(--s-panel, #fff)",
                color: "var(--s-fg, #1e293b)",
                border: "1px solid var(--s-border, #cbd5e1)",
                borderRadius: 10,
                boxShadow: "0 12px 40px rgba(15, 23, 42, 0.25)",
                width: 420,
                maxWidth: "92vw",
                padding: "14px 16px",
                fontSize: 13,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <strong>Werkbestand importeren — hoe?</strong>
              <span style={{ color: "var(--s-fg-muted, #64748b)", fontSize: 12 }}>
                De sandbox bevat al inhoud. Kies wat er met het werkbestand moet gebeuren.
              </span>
              <button
                className="dc-mini-knop"
                onClick={() => {
                  importOverHuidig(importWacht);
                  setImportWacht(null);
                }}
              >
                Over het huidige {diagramTerm} heen (layout terughalen)
              </button>
              <button
                className="dc-mini-knop"
                onClick={() => {
                  importErnaast(importWacht);
                  setImportWacht(null);
                }}
              >
                Ernaast toevoegen (als extra {diagramTermMv})
              </button>
              <button
                className="dc-mini-knop is-gevaar"
                onClick={async () => {
                  const ok = await vraagBevestiging({
                    titel: "Alles vervangen?",
                    tekst: "Je huidige sandbox gaat verloren.",
                    bevestig: "Vervang alles",
                    gevaar: true,
                  });
                  if (ok) {
                    importVervangAlles(importWacht);
                    setImportWacht(null);
                  }
                }}
              >
                Alles vervangen
              </button>
              <button className="dc-mini-knop" onClick={() => setImportWacht(null)}>
                Annuleren
              </button>
            </div>
          </div>
        )}
        {exportWacht && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 10000,
            }}
            onClick={(e) => e.target === e.currentTarget && setExportWacht(null)}
          >
            <div
              style={{
                background: "var(--s-panel, #fff)",
                color: "var(--s-fg, #1e293b)",
                border: "1px solid var(--s-border, #cbd5e1)",
                borderRadius: 10,
                boxShadow: "0 12px 40px rgba(15, 23, 42, 0.25)",
                width: 420,
                maxWidth: "92vw",
                padding: "14px 16px",
                fontSize: 13,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <strong>Werkbestand exporteren</strong>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                Bestandsnaam
                <input
                  type="text"
                  autoFocus
                  value={exportWacht.naam}
                  onChange={(e) => setExportWacht({ naam: e.target.value })}
                  style={{
                    font: "inherit",
                    fontSize: 13,
                    padding: "4px 8px",
                    border: "1px solid var(--s-border, #cbd5e1)",
                    borderRadius: 6,
                    background: "transparent",
                    color: "var(--s-fg)",
                  }}
                />
              </label>
              <button
                className="dc-mini-knop"
                onClick={() => {
                  voerExportUit(exportWacht.naam, true);
                  setExportWacht(null);
                }}
              >
                Alleen dit {diagramTerm}
              </button>
              <button
                className="dc-mini-knop"
                onClick={() => {
                  voerExportUit(exportWacht.naam, false);
                  setExportWacht(null);
                }}
              >
                Alles (alle {diagramTermMv})
              </button>
              <button className="dc-mini-knop" onClick={() => setExportWacht(null)}>
                Annuleren
              </button>
            </div>
          </div>
        )}
      </Ctx.Provider>
    );
  }

  /**
   * Klein rechtsklik-menu voor de sidebar (boom + diagrammen-/profielenlijst),
   * in dezelfde look als het canvas-contextmenu (dc-contextmenu) maar
   * fixed-positioned, met viewport-klem.
   */
  // Een item mag `items: [...]` dragen: klikken opent die lijst in hetzelfde
  // menu (drill-down met ‹ terug) — vgl. het ContextMenu van de projectboom;
  // gebruikt voor "Verplaats naar map ▸".
  function ZijContextMenu({ menu, sluit }) {
    const [sub, setSub] = useState(null);
    useEffect(() => setSub(null), [menu]);
    useEffect(() => {
      if (!menu) return undefined;
      const dicht = (e) => {
        if (!e.target.closest?.(".dc-contextmenu")) sluit();
      };
      const esc = (e) => e.key === "Escape" && sluit();
      window.addEventListener("pointerdown", dicht, true);
      window.addEventListener("keydown", esc);
      return () => {
        window.removeEventListener("pointerdown", dicht, true);
        window.removeEventListener("keydown", esc);
      };
    }, [menu, sluit]);
    if (!menu) return null;
    const items = sub ? sub.items : menu.items;
    const links = Math.max(8, Math.min(menu.x, window.innerWidth - 250));
    const boven = Math.max(8, Math.min(menu.y, window.innerHeight - 16 - (items.length + (sub ? 1 : 0)) * 28));
    return (
      <div
        className="dc-contextmenu"
        style={{ position: "fixed", left: links, top: boven, zIndex: 400, maxHeight: "70vh", overflowY: "auto" }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {sub && (
          <button className="dc-contextmenu-item" onClick={() => setSub(null)}>
            ‹ {sub.label}
          </button>
        )}
        {items.length === 0 && (
          <div className="dc-contextmenu-item" style={{ opacity: 0.6, cursor: "default" }}>
            geen opties
          </div>
        )}
        {items.map((item, i) =>
          item.sep ? (
            <div key={i} className="dc-contextmenu-sep" />
          ) : item.items ? (
            <button key={item.id || i} className="dc-contextmenu-item" onClick={() => setSub(item)}>
              {item.label} <span style={{ float: "right", opacity: 0.6 }}>▸</span>
            </button>
          ) : (
            <button
              key={item.id || i}
              className="dc-contextmenu-item"
              onClick={() => {
                sluit();
                item.onClick?.();
              }}
            >
              {item.label}
            </button>
          )
        )}
      </div>
    );
  }

  /**
   * Elementen-browser (plan §8.8): alle model-elementen, gegroepeerd per
   * elementtype — óók wat op geen enkel diagram staat (na een import het
   * grootste gat). Klik = selecteren in de inspector; ＋ = toevoegen aan
   * het actieve diagram (in het zichtbare viewport-midden); rechtsklik =
   * acties (toevoegen/losmaken/verwijderen — vgl. de IDE-ProjectBrowser).
   */
  /**
   * @param {{verbergIds?: Set<string>, naarMapItems?: (ids: string[], opts?: {voorstel?: string}) => Object[]}} props
   *   `naarMapItems` (Modelleren-host): bouwt het submenu "Verplaats naar
   *   map ▸" voor een bundel element-ids — zonder host is er geen mappenboom
   *   en blijft dat menupunt weg.
   */
  function ElementenBrowser({ verbergIds, naarMapItems } = {}) {
    const elements = useStore((s) => s.elements);
    const diagrams = useStore((s) => s.diagrams);
    const actiefDiagram = useStore((s) => s.actiefDiagramId);
    // Melding #5 (Hugo): wat op geen enkel diagram staat, toont cursief.
    // Ook als verwijzing op een diagram van een andere taal (Mark 07-11).
    const gebruikt = React.useMemo(() => {
      const ids = gebruikteIds(diagrams);
      for (const p of getProfieltypen()) {
        if (p.id === id || p.klassiek || !p.useStore) continue;
        for (const vid of gebruikteIds(p.useStore.getState().diagrams)) {
          const v = ontleedVreemdeId(vid);
          // Alleen verwijzingen binnen het werkproject; een element uit een gebruikt project is een ander element.
          if (v?.profielId === id && !v.projectId) ids.add(v.elementId);
        }
      }
      return ids;
    }, [diagrams]);
    const { selectieId, setSelectieId, layoutApiRef } = useContext(Ctx);
    const [zoek, setZoek] = useState("");
    const [dicht, setDicht] = useState({});
    // Ctrl-klik multiselect: samen (als bundel) naar de projectboom slepen.
    const [multiIds, setMultiIds] = useState(() => new Set());
    // Inline hernoemen (element-id in bewerking): via F2 op de selectie, een
    // klik op de al geselecteerde regel, of het contextmenu.
    const [hernoemId, setHernoemId] = useState(null);
    const commitNaam = (elId, naam) => {
      setHernoemId(null);
      const schoon = (naam || "").trim();
      const el = useStore.getState().elements[elId];
      if (el && schoon && schoon !== el.naam) hernoemElement(useStore, descriptor, elId, schoon);
    };
    // Gedeelde multiselect-handlers (tree-rijen én connector-groep-items).
    const multiDragStart = (el) => (e) => {
      const ids = multiIds.has(el.id) ? [...multiIds] : [el.id];
      e.dataTransfer.setData(SLEEP_MIME, JSON.stringify({ elementId: el.id, elementIds: ids }));
      // Cross-profiel referentie (instantie-van-concept): mét profiel-id,
      // zodat een ander profiel de drop kan duiden (bv. levenslijn typeren).
      e.dataTransfer.setData(REF_MIME, JSON.stringify({ profielId: id, elementId: el.id }));
      e.dataTransfer.setData("text/plain", el.naam || el.id);
      e.dataTransfer.effectAllowed = "copyMove";
    };
    const multiClick = (el, zichtbaar) => (e) => {
      if (e.ctrlKey || e.metaKey) {
        setMultiIds((prev) => {
          const n = new Set(prev);
          if (n.has(el.id)) n.delete(el.id);
          else n.add(el.id);
          return n;
        });
        return;
      }
      if (multiIds.size) setMultiIds(new Set());
      // Klik op de al geselecteerde regel = hernoemen (Verkenner).
      if (el.id === selectieId && hernoemId !== el.id) {
        setHernoemId(el.id);
        return;
      }
      setSelectieId(el.id);
      if (zichtbaar) layoutApiRef.current?.focusNode?.(el.id);
    };
    // In-/uitklappen van boomrijen (per element-id, alleen deze sessie).
    const [ingeklapt, setIngeklapt] = useState({});
    // Rechtsklik-menu op boomrijen (vgl. de IDE-ProjectBrowser).
    const [zijMenu, setZijMenu] = useState(null);
    const openRijMenu = (e, el, et, zichtbaar) => {
      e.preventDefault();
      e.stopPropagation();
      const s = useStore.getState();
      const items = [];
      if (zichtbaar) {
        items.push({
          label: "Toon op canvas",
          onClick: () => {
            setSelectieId(el.id);
            layoutApiRef.current?.focusNode?.(el.id);
          },
        });
        if (!et?.isConnector && actiefDiagram) {
          items.push({
            label: `Verwijderen van dit ${diagramTerm}`,
            onClick: () => useStore.getState().removeElementFromDiagram(actiefDiagram, el.id),
          });
        }
      } else if (!et?.isConnector && actiefDiagram) {
        items.push({ label: `Toevoegen aan dit ${diagramTerm}`, onClick: () => voegToe(el) });
      }
      items.push({ label: "Toon details", onClick: () => setSelectieId(el.id) });
      // Naar een map van de projectboom: de multiselectie als bundel als
      // de aangeklikte regel erin zit, anders alleen deze regel.
      if (naarMapItems) {
        const bundel = multiIds.has(el.id) ? [...multiIds] : [el.id];
        items.push({
          label: bundel.length > 1 ? `Verplaats ${bundel.length} geselecteerde naar map` : "Verplaats naar map",
          items: naarMapItems(bundel),
        });
      }
      // Hernoemen inline (studio 0.13.0), geen window.prompt meer.
      items.push({ label: "Hernoemen", onClick: () => setHernoemId(el.id) });
      items.push({ sep: true });
      items.push({ label: "Kopieer ID", onClick: () => navigator.clipboard?.writeText(el.id) });
      // Verplaatsen/losmaken (vgl. "Verplaats naar domein…" in de IDE).
      const containers = Object.values(s.elements).filter(
        (c) => elementTypesById[c.elementType]?.containerVoor && c.id !== el.id
      );
      if (containers.length && !et?.isConnector) {
        items.push({
          label: "Verplaats naar package…",
          onClick: async () => {
            const namen = containers.map((c) => c.naam || c.id);
            const keuze = await vraagNaam({
              titel: "Verplaats naar package",
              label: `Package (beschikbaar: ${namen.join(", ")})`,
              waarde: namen[0],
              bevestig: "Verplaats",
            });
            if (!keuze) return;
            const doel = containers.find((c) => (c.naam || c.id) === keuze.trim());
            if (doel) hangOmNaarContainer(useStore, el.id, doel.id);
            else toonMelding({ tekst: `Onbekend package "${keuze}".` });
          },
        });
      }
      const lidmaatschappen = Object.values(s.elements).filter(
        (c) => containerConnectorIds.has(c.elementType) && c.target === el.id
      );
      if (lidmaatschappen.length) {
        items.push({
          label: `Losmaken uit "${s.elements[lidmaatschappen[0].source]?.naam || "package"}"`,
          onClick: () => hangOmNaarContainer(useStore, el.id, null),
        });
      }
      items.push({ sep: true });
      items.push({
        label: "Verwijderen uit model…",
        onClick: async () => {
          const ok = await vraagBevestiging({
            titel: "Uit het model verwijderen",
            tekst: `"${el.naam || el.id}" uit het model verwijderen?`,
            bevestig: "Verwijder",
            gevaar: true,
          });
          if (ok) useStore.getState().deleteElement(el.id);
        },
      });
      setZijMenu({ x: e.clientX, y: e.clientY, items });
    };
    // Drag & drop in de boom (vgl. IDE-ProjectBrowser): element op een
    // container (package) slepen = omhangen; op de achtergrond = losmaken.
    const [sleepDoel, setSleepDoel] = useState(null);
    const SLEEP_MIME = "application/studio05-element";
    // Rechtsklik op een typekop ("Actor 13"): de hele groep in één keer
    // selecteren of naar een map verplaatsen (bv. alle actoren → map Actoren).
    const openGroepMenu = (e, et, items) => {
      e.preventDefault();
      e.stopPropagation();
      const ids = items.map((el) => el.id);
      const menu = [
        {
          label: `Selecteer alle ${ids.length}`,
          onClick: () => setMultiIds(new Set(ids)),
        },
        { label: dicht[et.id] ? "Uitklappen" : "Inklappen", onClick: () => setDicht((v) => ({ ...v, [et.id]: !v[et.id] })) },
      ];
      if (naarMapItems) {
        menu.push({ sep: true });
        menu.push({
          label: `Verplaats alle ${ids.length} naar map`,
          items: naarMapItems(ids, { voorstel: et.label || et.id }),
        });
      }
      setZijMenu({ x: e.clientX, y: e.clientY, items: menu });
    };
    const sleepProps = (el, et) => ({
      // Ook connectoren (associatie, ASOC) zijn versleepbaar — naar de
      // Modelleren-projectboom; binnen de browser landen ze nergens.
      draggable: true,
      onDragStart: (e) => {
        e.dataTransfer.setData(SLEEP_MIME, JSON.stringify({ elementId: el.id }));
        e.dataTransfer.setData(REF_MIME, JSON.stringify({ profielId: id, elementId: el.id }));
        e.dataTransfer.setData("text/plain", el.naam || el.id);
        // Les uit de IDE: alléén "move" laat sommige browsers geen
        // drop-event vuren — copyMove houdt beide routes open.
        e.dataTransfer.effectAllowed = "copyMove";
      },
      ...(et?.containerVoor
        ? {
            onDragOver: (e) => {
              if (![...e.dataTransfer.types].includes(SLEEP_MIME)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setSleepDoel(el.id);
            },
            onDragLeave: (e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) {
                setSleepDoel((v) => (v === el.id ? null : v));
              }
            },
            onDrop: (e) => {
              e.preventDefault();
              e.stopPropagation();
              setSleepDoel(null);
              const rauw = e.dataTransfer.getData(SLEEP_MIME);
              if (!rauw) return;
              try {
                const { elementId } = JSON.parse(rauw);
                // Connectoren horen niet in een container omhangen te worden.
                const bronEt = elementTypesById[elements[elementId]?.elementType];
                if (elementId && !bronEt?.isConnector) hangOmNaarContainer(useStore, elementId, el.id);
              } catch {
                /* geen geldig sleep-pakketje */
              }
            },
          }
        : {}),
    });

    const opDiagram = new Set(
      (diagrams[actiefDiagram]?.nodes || []).map((n) => n.elementId)
    );
    // Standaard toont de browser het hele model; met browserAlleenActiefDiagram
    // (PE) alleen het actieve diagram/profiel — anders stapelen bv. de
    // verbindingsregels van álle geladen profielen op tot één lange lijst.
    let bronElementen = Object.values(elements);
    if (browserAlleenActiefDiagram) {
      const ergens = new Set();
      for (const d of Object.values(diagrams)) {
        for (const n of d.nodes || []) ergens.add(n.elementId);
      }
      bronElementen = bronElementen.filter(
        (el) =>
          opDiagram.has(el.id) ||
          (el.source && el.target && opDiagram.has(el.source) && opDiagram.has(el.target)) ||
          (!ergens.has(el.id) && !(el.source && el.target))
      );
    }
    // Elementen die al in een map van de projectboom geplaatst zijn (+ hun
    // hiërarchie-nazaten) verdwijnen uit deze pool: de boom is de eigendom-
    // plek, de browser is de nog-niet-ingedeelde rest (Modelleren-host).
    if (verbergIds?.size) bronElementen = bronElementen.filter((el) => !verbergIds.has(el.id));
    const inbegrepen = new Map(bronElementen.map((el) => [el.id, el]));
    const term = zoek.trim().toLowerCase();
    // E01/P02: met één of meer hierarchie-connectortypen in de descriptor
    // nesten we de niet-connector-elementen als boom (zoeken → plat).
    // Meerdere typen stapelen; een entry mag ook {type, omgekeerd} zijn —
    // bv. DMN, waar de requirement-pijl náár de ouder (beslissing) wijst.
    const hierRegels = hierarchieRegels(descriptor.hierarchie);
    const boomModus = hierRegels.length > 0 && !term;
    const kinderenVan = new Map();
    const heeftOuder = new Set();
    if (boomModus) {
      const voegPaar = (ouder, kind) => {
        // Zelf-verwijzing (bv. een recursief OAS-schema) zou het element uit
        // de wortels halen én alleen onder zichzelf tonen — overslaan.
        if (ouder === kind) return;
        if (!inbegrepen.has(ouder) || !inbegrepen.has(kind)) return;
        // Een verbinding als ouder (een associatieklasse als geheel): de boom toont verbindingen
        // niet als knoop; het kind blijft dan een wortel in plaats van te verdwijnen.
        if (elements[ouder]?.source && elements[ouder]?.target) return;
        if (!kinderenVan.has(ouder)) kinderenVan.set(ouder, []);
        if (!kinderenVan.get(ouder).includes(kind)) kinderenVan.get(ouder).push(kind);
        heeftOuder.add(kind);
      };
      for (const el of bronElementen) {
        const regel = hierarchieRegelVoor(hierRegels, el);
        if (!regel || !el.source || !el.target) continue;
        if (regel.omgekeerd) voegPaar(el.target, el.source);
        else voegPaar(el.source, el.target);
      }
      // Profiel-hook voor extra paren (bv. canoniek-uml: gespiegelde
      // composities zijn presentatie-edges, geen connector-elementen).
      for (const [ouder, kind] of descriptor.hooks?.hierarchieParen?.({ elements, diagrams }) || []) {
        voegPaar(ouder, kind);
      }
    }
    const sorteer = (lijst) => lijst.sort((a, b) => (a.naam || a.id).localeCompare(b.naam || b.id));
    const wortels = boomModus
      ? (() => {
          const alle = sorteer(
            bronElementen.filter((el) => {
              const et = elementTypesById[el.elementType];
              return et && !et.isConnector && !heeftOuder.has(el.id);
            })
          );
          // Containers (packages, ElementType.containerVoor) bovenaan; de
          // "losse flodders" volgen daaronder, elk alfabetisch.
          const isContainer = (el) => !!elementTypesById[el.elementType]?.containerVoor;
          return [...alle.filter(isContainer), ...alle.filter((el) => !isContainer(el))];
        })()
      : [];
    const groepen = descriptor.elementTypes
      .filter((et) => !boomModus || et.isConnector)
      .map((et) => ({
        et,
        items: bronElementen
          .filter((el) => el.elementType === et.id)
          // Naamloze connectoren ("(oascon_ref_32)" enz.) zijn ruis in de
          // browser: ze zijn via hun uiteinden op de canvas te vinden.
          .filter((el) => !et.isConnector || (el.naam || "").trim())
          .filter((el) => !term || (el.naam || el.id).toLowerCase().includes(term))
          .sort((a, b) => (a.naam || a.id).localeCompare(b.naam || b.id)),
      }))
      .filter((g) => g.items.length > 0);

    const voegToe = (el) => {
      const midden = layoutApiRef.current?.viewportMidden?.() || { x: 200, y: 160 };
      const elementType = elementTypesById[el.elementType];
      const meerdereVoorkomens = staatMeerdereVoorkomensToe(descriptor, elementType);
      useStore.getState().addElementToDiagram(actiefDiagram, el.id, {
        x: midden.x - 90,
        y: midden.y - 50,
      }, { meerdereVoorkomens });
      naTerugzetten(actiefDiagram, el.id);
      setSelectieId(el.id);
    };

    const Rij = (el, diepte = 0) => {
      const et = elementTypesById[el.elementType];
      const zichtbaar = opDiagram.has(el.id);
      const meerdereVoorkomens = staatMeerdereVoorkomensToe(descriptor, et);
      const kinderen =
        diepte < 8
          ? sorteer((kinderenVan.get(el.id) || []).map((kid) => inbegrepen.get(kid)).filter(Boolean))
          : [];
      // Profiel-vlag standaardDichtInBoom (bv. packages) = beginstand;
      // een klik op de chevron wint daarna altijd.
      const dichtgeklapt = ingeklapt[el.id] ?? !!et?.standaardDichtInBoom;
      return (
        <div key={el.id}>
          <div
            {...sleepProps(el, et)}
            onDragStart={(e) => {
              // Multiselectie sleept als bundel (elementIds); enkel element
              // blijft compatibel via elementId.
              const ids = multiIds.has(el.id) ? [...multiIds] : [el.id];
              e.dataTransfer.setData(SLEEP_MIME, JSON.stringify({ elementId: el.id, elementIds: ids }));
              // Ook de element-referentie (mét profiel-id): die leest de canvas
              // bij een drop op het diagram. Deze handler overschrijft die van
              // sleepProps, en liet hem weg — slepen uit de boom naar het
              // diagram deed daardoor niets (gemeld 2026-10-07).
              e.dataTransfer.setData(REF_MIME, JSON.stringify({ profielId: id, elementId: el.id }));
              e.dataTransfer.setData("text/plain", el.naam || el.id);
              e.dataTransfer.effectAllowed = "copyMove";
            }}
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey) {
                setMultiIds((prev) => {
                  const n = new Set(prev);
                  if (n.has(el.id)) n.delete(el.id);
                  else n.add(el.id);
                  return n;
                });
                return;
              }
              if (multiIds.size) setMultiIds(new Set());
              // Klik op de al geselecteerde regel = hernoemen (Verkenner).
              if (el.id === selectieId && hernoemId !== el.id) {
                setHernoemId(el.id);
                return;
              }
              setSelectieId(el.id);
              if (zichtbaar) layoutApiRef.current?.focusNode?.(el.id);
            }}
            onContextMenu={(e) => openRijMenu(e, el, et, zichtbaar)}
            title={zichtbaar ? el.naam || el.id : `${el.naam || el.id} — niet op dit diagram`}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: `2px 6px 2px ${6 + diepte * 14}px`,
              borderRadius: 6,
              cursor: "pointer",
              color: zichtbaar ? "var(--s-fg)" : "var(--s-fg-muted)",
              background: multiIds.has(el.id)
                ? "rgba(99, 102, 241, 0.22)"
                : el.id === selectieId
                  ? "var(--s-hover)"
                  : "transparent",
              outline:
                sleepDoel === el.id
                  ? "1px dashed var(--s-accent, #6366f1)"
                  : multiIds.has(el.id)
                    ? "1.5px solid var(--s-accent, #6366f1)"
                    : "none",
              outlineOffset: -1.5,
            }}
          >
            <span
              style={{
                width: 12,
                flexShrink: 0,
                fontSize: 10,
                color: "var(--s-fg-muted)",
                userSelect: "none",
                cursor: kinderen.length ? "pointer" : "default",
                textAlign: "center",
              }}
              title={kinderen.length ? (dichtgeklapt ? "Uitklappen" : "Inklappen") : undefined}
              onClick={(e) => {
                if (!kinderen.length) return;
                e.stopPropagation();
                // Expliciet de éffectieve stand omkeren: de default kan per
                // type "dicht" zijn (standaardDichtInBoom) zonder map-entry.
                setIngeklapt((v) => ({ ...v, [el.id]: !dichtgeklapt }));
              }}
            >
              {kinderen.length ? (dichtgeklapt ? "▸" : "▾") : ""}
            </span>
            <TypeIcoon elementType={et} maat={11} />
            {hernoemId === el.id ? (
              <NaamInvoer waarde={el.naam} onKlaar={(v) => commitNaam(el.id, v)} />
            ) : (
              <span
                style={{
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  // Cursief = op geen enkel diagram: veilig weg te halen (melding #5, Hugo).
                  fontStyle: !et?.isConnector && !gebruikt.has(el.id) ? "italic" : undefined,
                  opacity: !et?.isConnector && !gebruikt.has(el.id) ? 0.75 : undefined,
                }}
              >
                {weergaveNaam(el, et)}
              </span>
            )}
            {(!zichtbaar || meerdereVoorkomens) && !et?.isConnector && actiefDiagram && (
              <button
                className="dc-mini-knop"
                title={zichtbaar ? "Nog een voorkomen op het huidige diagram" : "Toevoegen aan het huidige diagram"}
                onClick={(e) => {
                  e.stopPropagation();
                  voegToe(el);
                }}
              >
                ＋
              </button>
            )}
          </div>
          {!dichtgeklapt && kinderen.map((kind) => Rij(kind, diepte + 1))}
        </div>
      );
    };

    return (
      <div
        style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1, outline: "none" }}
        // F2 = hernoem het geselecteerde element; de klik legt de focus hier.
        tabIndex={-1}
        onMouseDown={focusLijst}
        onKeyDown={(e) => {
          if (e.key !== "F2" || !selectieId || hernoemId) return;
          if (e.target.closest?.("input, textarea, select")) return;
          e.preventDefault();
          e.stopPropagation();
          setHernoemId(selectieId);
        }}
      >
        <div
          style={{
            padding: "6px 8px",
            borderTop: "1px solid var(--s-border)",
            borderBottom: "1px solid var(--s-border)",
            display: "flex",
            gap: 6,
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: "var(--s-fg-muted)" }}>
            ELEMENTEN
          </span>
          <input
            type="text"
            value={zoek}
            onChange={(e) => setZoek(e.target.value)}
            placeholder="zoek…"
            style={{
              flex: 1,
              minWidth: 0,
              font: "inherit",
              fontSize: 12,
              padding: "2px 6px",
              border: "1px solid var(--s-border)",
              borderRadius: 6,
              background: "var(--s-panel, transparent)",
              color: "var(--s-fg)",
            }}
          />
        </div>
        <div
          style={{ flex: 1, overflow: "auto", padding: 6 }}
          onDragOver={(e) => {
            if ([...e.dataTransfer.types].includes(SLEEP_MIME)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
            }
          }}
          onDrop={(e) => {
            const rauw = e.dataTransfer.getData(SLEEP_MIME);
            if (!rauw) return;
            e.preventDefault();
            setSleepDoel(null);
            try {
              const { elementId } = JSON.parse(rauw);
              if (elementId) hangOmNaarContainer(useStore, elementId, null);
            } catch {
              /* geen geldig sleep-pakketje */
            }
          }}
        >
          {groepen.length === 0 && wortels.length === 0 && (
            <p style={{ margin: 8, color: "var(--s-fg-muted)" }}>Geen elementen{term ? " gevonden" : ""}.</p>
          )}
          {boomModus && wortels.map((el) => Rij(el))}
          {groepen.map(({ et, items }) => (
            <div key={et.id} style={{ marginBottom: 2 }}>
              <div
                onClick={() => setDicht((v) => ({ ...v, [et.id]: !v[et.id] }))}
                onContextMenu={(e) => openGroepMenu(e, et, items)}
                title="Rechtsklik: alles selecteren of naar een map verplaatsen"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "3px 6px",
                  cursor: "pointer",
                  color: "var(--s-fg-muted)",
                  fontSize: 11,
                  fontWeight: 600,
                  userSelect: "none",
                }}
              >
                <span style={{ width: 10 }}>{dicht[et.id] ? "▸" : "▾"}</span>
                <TypeIcoon elementType={et} maat={12} />
                <span style={{ flex: 1 }}>{et.label || et.id}</span>
                <span>{items.length}</span>
              </div>
              {!dicht[et.id] &&
                items.map((el) => {
                  const zichtbaar = opDiagram.has(el.id);
                  return (
                    <div
                      key={el.id}
                      {...sleepProps(el, et)}
                      onDragStart={multiDragStart(el)}
                      onClick={multiClick(el, zichtbaar)}
                      onContextMenu={(e) => openRijMenu(e, el, et, zichtbaar)}
                      title={zichtbaar ? el.naam || el.id : `${el.naam || el.id} — niet op dit diagram`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "2px 6px 2px 20px",
                        borderRadius: 6,
                        cursor: "pointer",
                        color: zichtbaar ? "var(--s-fg)" : "var(--s-fg-muted)",
                        background: multiIds.has(el.id)
                          ? "rgba(99, 102, 241, 0.22)"
                          : el.id === selectieId
                            ? "var(--s-hover)"
                            : "transparent",
                        outline:
                          sleepDoel === el.id
                            ? "1px dashed var(--s-accent, #6366f1)"
                            : multiIds.has(el.id)
                              ? "1.5px solid var(--s-accent, #6366f1)"
                              : "none",
                        outlineOffset: -1.5,
                      }}
                    >
                      {hernoemId === el.id ? (
                        <NaamInvoer waarde={el.naam} onKlaar={(v) => commitNaam(el.id, v)} />
                      ) : (
                        <span
                          style={{
                            flex: 1,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            // Cursief = op geen enkel diagram: veilig weg te halen (melding #5, Hugo).
                  fontStyle: !et?.isConnector && !gebruikt.has(el.id) ? "italic" : undefined,
                  opacity: !et?.isConnector && !gebruikt.has(el.id) ? 0.75 : undefined,
                          }}
                        >
                          {weergaveNaam(el, et)}
                        </span>
                      )}
                      {!zichtbaar && !et.isConnector && actiefDiagram && (
                        <button
                          className="dc-mini-knop"
                          title="Toevoegen aan het huidige diagram"
                          onClick={(e) => {
                            e.stopPropagation();
                            voegToe(el);
                          }}
                        >
                          ＋
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
        <ZijContextMenu menu={zijMenu} sluit={() => setZijMenu(null)} />
      </div>
    );
  }

  function Sidebar() {
    const diagrams = useStore((s) => s.diagrams);
    const actief = useStore((s) => s.actiefDiagramId);
    const setActief = useStore((s) => s.setActiefDiagram);
    const elements = useStore((s) => s.elements);
    const { herlaad, heeftKoppeling } = useContext(Ctx);
    const lijst = Object.values(diagrams);

    const [zijMenu, setZijMenu] = useState(null);
    // Inline hernoemen van een diagramregel (F2 op het actieve diagram, klik
    // op de al actieve regel, ✎ of het contextmenu) — geen prompt-popup.
    const [hernoemDiagramId, setHernoemDiagramId] = useState(null);
    const hernoem = (d) => setHernoemDiagramId(d.id);
    const commitDiagramNaam = (d, naam) => {
      setHernoemDiagramId(null);
      const schoon = (naam || "").trim();
      if (schoon && schoon !== d.naam) useStore.getState().renameDiagram(d.id, schoon);
    };
    /** Rechtsklik op een diagram-/profielrij: dezelfde acties als de knopjes
     *  plus exporteren en de activiteit-eigen acties (bv. Activeer profiel). */
    const openDiagramMenu = (e, d) => {
      e.preventDefault();
      const items = [
        { label: "Hernoemen", onClick: () => hernoem(d) },
        {
          label: `Exporteer dit ${diagramTerm}…`,
          onClick: () => {
            setActief(d.id);
            setTimeout(() => menuBus.emit(ev("exporteer-05")), 0);
          },
        },
        {
          label: `Importeer ${diagramTerm} uit bestand…`,
          onClick: () => menuBus.emit(ev("importeer-05")),
        },
        ...metOntwerpRecht(canvasMenuExtra).map((m) => ({
          label: m.label,
          onClick: () => {
            setActief(d.id);
            setTimeout(() => m.run(useStore), 0);
          },
        })),
        { sep: true },
        { label: "Verwijderen…", onClick: () => verwijder(d) },
      ];
      setZijMenu({ x: e.clientX, y: e.clientY, items });
    };
    const verwijder = async (d) => {
      const ok = await vraagBevestiging({
        titel: "Diagram verwijderen",
        tekst: `Diagram "${d.naam}" verwijderen? (Elementen blijven in het model.)`,
        bevestig: "Verwijder",
        gevaar: true,
      });
      if (ok) useStore.getState().deleteDiagram(d.id);
    };

    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", fontSize: 13 }}>
        <div style={{ padding: "6px 8px", borderBottom: "1px solid var(--s-border)" }}>
          <button
            className="dc-mini-knop"
            style={{ width: "100%" }}
            onClick={() => menuBus.emit(ev("nieuw-diagram"))}
          >
            ＋ Nieuw {diagramTerm}
          </button>
        </div>
        <div
          style={{ maxHeight: "40%", overflow: "auto", padding: 6, flexShrink: 0, outline: "none" }}
          tabIndex={-1}
          onMouseDown={focusLijst}
          onKeyDown={(e) => {
            if (e.key !== "F2" || !actief || hernoemDiagramId) return;
            if (e.target.closest?.("input, textarea, select")) return;
            e.preventDefault();
            e.stopPropagation();
            setHernoemDiagramId(actief);
          }}
        >
          {lijst.length === 0 && (
            <p style={{ margin: 8, color: "var(--s-fg-muted)" }}>
              Nog geen diagrammen — maak er een met ＋{heeftKoppeling ? ", of haal het UML-model op via ⟳" : ""}.
            </p>
          )}
          {lijst.map((d) => (
            <div
              key={d.id}
              onClick={() => (d.id === actief && hernoemDiagramId !== d.id ? hernoem(d) : setActief(d.id))}
              onContextMenu={(e) => openDiagramMenu(e, d)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "5px 8px",
                marginBottom: 2,
                borderRadius: 6,
                cursor: "pointer",
                color: "var(--s-fg)",
                background: d.id === actief ? "var(--s-hover)" : "transparent",
                border: `1px solid ${d.id === actief ? "var(--s-border)" : "transparent"}`,
              }}
            >
              {hernoemDiagramId === d.id ? (
                <NaamInvoer waarde={d.naam} onKlaar={(v) => commitDiagramNaam(d, v)} />
              ) : (
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  📐 {d.naam}
                </span>
              )}
              <span style={{ color: "var(--s-fg-muted)", fontSize: 11 }}>{d.nodes.length}</span>
              {d.id === actief && (
                <>
                  <button className="dc-mini-knop" title="Hernoemen" onClick={(e) => { e.stopPropagation(); hernoem(d); }}>
                    ✎
                  </button>
                  <button className="dc-mini-knop is-gevaar" title="Verwijderen" onClick={(e) => { e.stopPropagation(); verwijder(d); }}>
                    ×
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
        <ElementenBrowser />
        <ZijContextMenu menu={zijMenu} sluit={() => setZijMenu(null)} />
        <div
          style={{
            padding: "6px 10px",
            borderTop: "1px solid var(--s-border)",
            color: "var(--s-fg-muted)",
            fontSize: 11,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{Object.keys(elements).length} elementen</span>
          {heeftKoppeling && (
            <button
              className="dc-mini-knop"
              onClick={() => herlaad(true)}
              title="Herlaad uit UML-model (vervangt de sandbox)"
            >
              ⟳ herlaad
            </button>
          )}
        </div>
      </div>
    );
  }

  /** Vers uit localStorage, zodat menu-checkmarks kloppen bij elke menu-opbouw. */
  const taakbalkZichtbaar = (balkId) =>
    leesTaakbalkVoorkeuren(taakbalkSleutel, taakbalkDefaults)[balkId]?.zichtbaar ?? true;

  // Typering-weergave (MIM-besluit 2026-07-07): "geen" (alleen vorm),
  // "icoon" (mini-icoon in de kop) of "tekst" (stereotype-regel, het oude
  // gedrag). Profieldefault via descriptor.typeWeergave; gebruikerskeuze
  // wint en wordt per activiteit bewaard.
  const typeringSleutel = `${taakbalkSleutel}-typering`;
  // Shape-set (P07): welke van de descriptor.shapeSets actief is ("" =
  // standaard, d.w.z. de shapes van de elementtypen zelf).
  const shapeSetSleutel = `${taakbalkSleutel}-shapeset`;
  /** Gedaante van het actieve diagram (eigen keuze), anders de voorkeur. */
  const effectieveShapeSet = () => {
    const st = useStore.getState();
    const d = st.diagrams?.[st.actiefDiagramId];
    if (d && d.shapeSetId !== undefined) return d.shapeSetId || "";
    try {
      return window.localStorage.getItem(shapeSetSleutel) || "";
    } catch {
      return "";
    }
  };
  const leesShapeSet = () => {
    try {
      return window.localStorage.getItem(shapeSetSleutel) || "";
    } catch {
      return "";
    }
  };
  const leesTypering = () => {
    try {
      return window.localStorage.getItem(typeringSleutel) || descriptor.typeWeergave || "tekst";
    } catch {
      return descriptor.typeWeergave || "tekst";
    }
  };
  // Buitenlabels: de namen die de motor ónder kleine vaste vormen zet
  // (ElementType.naamLabel = "buiten"). Eén schakelaar op het canvasvlak, dus
  // hij werkt in élk profiel — vandaar ook hier, naast typering en shape-set.
  const labelsSleutel = `${taakbalkSleutel}-buitenlabels`;
  const leesLabels = () => {
    try {
      return window.localStorage.getItem(labelsSleutel) || "aan";
    } catch {
      return "aan";
    }
  };
  // Compacte taakbalken (Marks optie d, 07-09): alleen het icoon, iets
  // groter, met de elementkleur als chip — de naam via de eigen tooltip.
  const compactSleutel = `${taakbalkSleutel}-compact`;
  const leesCompact = () => {
    try {
      return window.localStorage.getItem(compactSleutel) === "aan";
    } catch {
      return false;
    }
  };

  function Main() {
    const { selectieId, selecteerVoorkomen, verbindingsType, setVerbindingsType, verbindingsSubtype, kiesVerbindingsSoort, plaatsNieuwElement, verbind, layoutApiRef } =
      useContext(Ctx);
    const theme = useUIStore((s) => s.theme);

    // Typering-weergave: CSS op het canvasvlak schakelt wat de shapes tonen
    // (mini-icoon of stereotype-tekst renderen ze allebei al).
    const [typering, setTypering] = useState(leesTypering);
    const [shapeSetId, setShapeSetId] = useState(leesShapeSet);
    const [buitenlabels, setBuitenlabels] = useState(leesLabels);
    const [compacteBalk, setCompacteBalk] = useState(leesCompact);
    // N.B. beide abonnementen in één effect-body. (Hier zat een venijnige
    // bug: de typering-subscribe stond per ongeluk op de deps-positie van
    // useEffect, waardoor hij bij élke render opnieuw registreerde en nooit
    // opruimde — handler-lek + React-warning "final argument is not an array".)
    useEffect(() => {
      const af = [
        menuBus.on(ev("shape-set"), (setId) => {
          try {
            window.localStorage.setItem(shapeSetSleutel, setId || "");
          } catch {
            /* opslag vol — niet kritisch */
          }
          // De gedaante hoort bij het diagram (ook voor gegenereerde
          // documenten); de localStorage-waarde is de voorkeur voor diagrammen
          // zonder eigen keuze.
          const st = useStore.getState();
          if (st.actiefDiagramId) st.updateDiagramStijl(st.actiefDiagramId, { shapeSetId: setId || "" });
          setShapeSetId(setId || "");
          setTimeout(() => menuBus.emit("menu:ververs"), 0);
        }),
        menuBus.on(ev("typering"), (waarde) => {
          try {
            window.localStorage.setItem(typeringSleutel, waarde);
          } catch {
            /* localStorage kan uit staan; de state werkt dan alleen deze sessie */
          }
          setTypering(waarde);
          // Zonder ververs blijft het menu-vinkje op de vórige stand hangen.
          setTimeout(() => menuBus.emit("menu:ververs"), 0);
        }),
        menuBus.on(ev("taakbalk-compact"), (aan) => {
          try {
            window.localStorage.setItem(compactSleutel, aan ? "aan" : "uit");
          } catch {
            /* localStorage kan uit staan; de state werkt dan alleen deze sessie */
          }
          setCompacteBalk(!!aan);
          setTimeout(() => menuBus.emit("menu:ververs"), 0);
        }),
        menuBus.on(ev("buitenlabels"), (waarde) => {
          try {
            window.localStorage.setItem(labelsSleutel, waarde);
          } catch {
            /* localStorage kan uit staan; de state werkt dan alleen deze sessie */
          }
          setBuitenlabels(waarde);
          setTimeout(() => menuBus.emit("menu:ververs"), 0);
        }),
      ];
      return () => af.forEach((off) => off());
    }, []);

    // Spiegel het studio-thema naar body[data-ide-theme] zolang deze activiteit
    // actief is: hergebruikte umleditor-componenten (o.a. de CEL-ExpressieEditor)
    // hebben hun licht-thema-overrides op dat attribuut.
    useEffect(() => {
      document.body.setAttribute("data-ide-theme", theme);
    }, [theme]);
    const elements = useStore((s) => s.elements);
    const diagrams = useStore((s) => s.diagrams);
    const viewports = useStore((s) => s.viewports);
    const actief = useStore((s) => s.actiefDiagramId);
    // Fallback: na undo van "nieuw diagram" kan het actieve id verdwenen zijn.
    const diagram = (actief && diagrams[actief]) || Object.values(diagrams)[0] || null;

    // Elementen uit een andere taal op dit diagram (diagramcore/model/vreemd.js; Mark 07-11).
    // Abonneer op de elementen van die talen, zodat een wijziging daar (inspector, hernoemen)
    // hier meteen te zien is.
    // En op de gebruikte projecten: een element daaruit verschijnt zodra het project geladen is.
    const gebruikteGeladen = useGebruikteProjecten((s) => s.projecten);
    // Een gepinde versie (fase 4) laadt eerst alleen de index: vraag de elementen op die dit
    // diagram toont; het canvas tekent opnieuw zodra ze binnen zijn.
    useEffect(() => {
      const perProject = new Map();
      for (const n of diagram?.nodes || []) {
        const v = ontleedVreemdeId(n?.elementId);
        if (!v?.projectId) continue;
        if (!perProject.has(v.projectId)) perProject.set(v.projectId, []);
        perProject.get(v.projectId).push({ profielId: v.profielId, elementId: v.elementId });
      }
      for (const [pid, refs] of perProject) haalGebruikteElementen(pid, refs);
    }, [diagram, gebruikteGeladen]);
    const vreemdeTalen = [...vreemdeProfielen(diagram)].sort().join("|");
    const [vreemdTik, setVreemdTik] = useState(0);
    useEffect(() => {
      if (!vreemdeTalen) return undefined;
      const af = vreemdeTalen.split("|").map((pid) =>
        getProfieltype(pid)?.useStore?.subscribe?.((s, vorig) => {
          if (s.elements !== vorig?.elements) setVreemdTik((t) => t + 1);
        })
      );
      return () => af.forEach((f) => typeof f === "function" && f());
    }, [vreemdeTalen]);
    // Koppelingen (kruisverbanden) als lijnen: wat in de matrix staat, staat ook hier zodra beide
    // uiteinden op het diagram staan (diagramcore/model/koppellijnen.js; Mark 07-11, stap 2).
    const kruisLinks = useKruisStore((s) => s.links);
    // De soortenlijst van het project (bewerkbaar in Koppelingen): de lijntypen en hun stijl.
    const koppelsoorten = useKoppelsoorten();
    // Marks van het project en de context van deze gebruiker (voor het teken op het canvas).
    const markLagen = useMarksStore((s) => s.lagen);
    const markContexten = useMarksStore((s) => s.contexten);
    const markLijst = useMarksStore((s) => s.marks);
    const markContext = useMarksStore((s) => s.actieveContext);
    const markSoorten = useMarksStore((s) => s.soorten);
    const markStand = useMemo(() => ({ lagen: markLagen, contexten: markContexten, marks: markLijst }), [markLagen, markContexten, markLijst]);
    const canvasModel = useMemo(() => {
      const v = metVreemdeElementen({ elements, descriptor, diagram, bron: vreemdeBron, eigenProfielId: id });
      // Plus de afgeleide koppelingen (15-11): een eigenschap met een koppelsoort (het type van
      // een BPMN-data-object «traceert naar» het cm-element) tekent als koppellijn.
      const links = [...volgVerhuisd(kruisLinks, (pid) => (pid === id ? elements : elementenVanTaal(pid))), ...afgeleideKoppelingen({ profielId: id, elements, elementTypes: descriptor.elementTypes , fieldTypes: descriptor.fieldTypes })];
      const model = metKoppelingen({ elements: v.elements, descriptor: v.descriptor, diagram, eigenProfielId: id, links, soorten: koppelsoorten });
      // Marks (18-11): een teken rechtsboven op een element met marks op het element zelf, en
      // achter de veldnaam bij een veld met marks. Afgeleide gegevens (`data._marks`, veld
      // `data._mark`), zoals `vreemd`; ze worden niet bewaard.
      if (!markStand.marks.length) return model;
      const context = schermContext(markStand, markContext);
      const eff = effectieveMarks(markStand, context);
      if (!eff.size) return model;
      let metMarks = null;
      // Alle eigen elementen: ook een verbinding, en een relatie die als lijn getekend is.
      for (const el of Object.values(elements)) {
        if (!model.elements[el.id]) continue;
        const regels = markRegels({ st: markStand, context, profielId: id, descriptorId: descriptor.id, element: el, eff });
        if (!regels) continue;
        metMarks = metMarks || { ...model.elements };
        const bron = model.elements[el.id];
        // Op het veld zelf: het teken achter de veldnaam (de tekenaar leest `data._mark`).
        const compartimenten = Object.keys(regels.velden).length
          ? (bron.compartimenten || []).map((c) => ({
              ...c,
              velden: (c.velden || []).map((v) => (regels.velden[v.naam] ? { ...v, data: { ...v.data, _mark: markTeken(regels.velden[v.naam].length) } } : v)),
            }))
          : bron.compartimenten;
        metMarks[el.id] = { ...bron, compartimenten, data: { ...bron.data, _marks: regels } };
      }
      return metMarks ? { ...model, elements: metMarks } : model;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [elements, diagram, vreemdTik, gebruikteGeladen, kruisLinks, koppelsoorten, markStand, markContext, markSoorten]);

    // Tips na een toestandsovergang (hints.js): het eerste element op een diagram, en de
    // eerste relatie in dit profiel. Alleen bij een toename tijdens de sessie, niet bij laden.
    const aantalNodes = diagram?.nodes?.length || 0;
    const aantalConnectoren = useMemo(
      () => Object.values(elements).filter((el) => elementTypesById[el.elementType]?.isConnector).length,
      [elements]
    );
    const vorigeTelling = useRef(null);
    useEffect(() => {
      const vorig = vorigeTelling.current;
      vorigeTelling.current = { diagramId: diagram?.id, nodes: aantalNodes, connectoren: aantalConnectoren };
      if (!vorig) return;
      if (vorig.diagramId === diagram?.id && vorig.nodes === 0 && aantalNodes > 0) toonHint(hintEersteElement());
      if (aantalConnectoren > vorig.connectoren) toonHint(hintEersteRelatie(descriptor, id));
    }, [diagram?.id, aantalNodes, aantalConnectoren]);

    const { voorkeuren, zetZichtbaar, zetPositie, zetBreedte, zetAllesAuto } = useTaakbalkVoorkeuren(
      taakbalkSleutel,
      taakbalkDefaults
    );
    // Automatische rij-indeling: balken met `auto` (of zonder voorkeur) komen
    // op één rij bovenin, links→rechts in renderyvolgorde, met gemeten
    // breedtes; loopt de rij vol, dan een tweede rij. Herberekend bij
    // wijziging van voorkeuren/compact-stand/diagram en bij venster-resize.
    const [autoPos, setAutoPos] = useState({});
    const [vensterTik, setVensterTik] = useState(0);
    useEffect(() => {
      const f = () => setVensterTik((t) => t + 1);
      window.addEventListener("resize", f);
      return () => window.removeEventListener("resize", f);
    }, []);
    const isAutoBalk = (balkId) => voorkeuren[balkId]?.auto ?? !voorkeuren[balkId];
    const autoSig = JSON.stringify(
      Object.entries(voorkeuren).map(([k, v]) => [k, !!v?.auto, v?.zichtbaar !== false, v?.breedte || 0])
    );
    useLayoutEffect(() => {
      const balken = [...document.querySelectorAll(`.dc-canvasvlak[data-activiteit="${id}"] .dc-taakbalk[data-balk-id]`)];
      if (!balken.length) return;
      const vlak = balken[0].closest(".dc-canvasvlak");
      const breedteVlak = vlak?.clientWidth || window.innerWidth;
      let x = 12, y = 12, rijHoogte = 0;
      const nieuw = {};
      for (const el of balken) {
        const bid = el.dataset.balkId;
        if (!isAutoBalk(bid)) continue;
        const w = el.offsetWidth, h = el.offsetHeight;
        if (x > 12 && x + w > breedteVlak - 12) { x = 12; y += rijHoogte + 8; rijHoogte = 0; }
        nieuw[bid] = { x, y };
        x += w + 10;
        rijHoogte = Math.max(rijHoogte, h);
      }
      setAutoPos((oud) => (JSON.stringify(oud) === JSON.stringify(nieuw) ? oud : nieuw));
    }); // elke render: goedkoop (paar balken), en de breedte volgt de inhoud
    useEffect(() => menuBus.on(ev("taakbalk-rij"), () => zetAllesAuto()), [zetAllesAuto]);
    // Eigen taakbalk-tooltips (naam + uitleg) — toggle in Studio-instellingen.
    const tooltipsAan = useStudioStore((s) => s.tooltipsAan);

    // Menubalk → layout-acties.
    useEffect(() => {
      const af = [
        menuBus.on(ev("layout"), (mode) => {
          if (mode === "snap") layoutApiRef.current?.snapRaster();
          else layoutApiRef.current?.lijnUit(mode);
        }),
        menuBus.on(ev("auto-layout"), ({ id: stratId, selectie } = {}) => {
          const strategie = (descriptor.layouts || []).find(
            (l) => l.id === (stratId || descriptor.layouts?.[0]?.id)
          );
          if (strategie) layoutApiRef.current?.voerLayoutUit(strategie, !!selectie);
        }),
        menuBus.on(ev("normaliseer"), (connectorIds = null) => {
          // Normaliseren = kortste weg: wis expliciete handles op de
          // connector(en) én de anker-positie(s).
          const s = useStore.getState();
          if (!s.actiefDiagramId) return;
          const doelwit =
            connectorIds ||
            Object.values(s.elements)
              .filter((el) => el.source && el.target && elementTypesById[el.elementType]?.isConnector)
              .map((el) => el.id);
          // Eén stap: element-standaard én de override op dit diagram op "auto".
          s.zetLijnen(
            s.actiefDiagramId,
            Object.fromEntries(doelwit.map((cid) => [cid, { sourceHandle: null, targetHandle: null }])),
            Object.fromEntries(doelwit.map((cid) => [cid, { data: { sourceHandle: null, targetHandle: null } }]))
          );
          s.resetAnkerPositions(s.actiefDiagramId, connectorIds);
          if (!connectorIds) s.resetEdgeHandles(s.actiefDiagramId);
        }),
      ];
      return () => af.forEach((off) => off());
    }, [layoutApiRef]);

    // Rechtsklik-contextmenu: zelfde acties als taakbalken/menu.
    // Menu-volgorde: de sectie van het aangeklikte ding (element/verbinding)
    // stáát bovenaan — het menu is lang, en onderaan viel de sectie buiten
    // het eerste gezicht (Mark, 07-09: "ik zie alleen de alles-optie").
    const bouwContextMenu = useCallback(
      ({ selectieAantal, connectorId, nodeId, voorkomenId }) => {
        const algemeenDeel = [
        { kop: true, label: "Uitlijnen" },
        ...UITLIJN_MODES.flatMap((m, i) => {
          const item = {
            id: m.mode,
            label: m.titel,
            icoon: UITLIJN_ICONEN[m.mode] || m.label,
            shortcut: toonBinding(bindingVoor(`uitlijnen:${m.mode}`)) || undefined,
            disabled: selectieAantal < 2,
            onClick: () => layoutApiRef.current?.lijnUit(m.mode),
          };
          return i === 3 || i === 6 || i === 8 ? [{ sep: true }, item] : [item];
        }),
        { sep: true },
        // Auto-layout als submenu (Mark, 18-10): elke strategie van het profiel, bv. de zes
        // richtingen van de IDE. Met een selectie van twee of meer alleen de selectie.
        ...(descriptor.layouts?.length
          ? [
              {
                id: "auto",
                label: selectieAantal >= 2 ? `Auto-layout (selectie: ${selectieAantal})` : "Auto-layout",
                icoon: "🎯",
                // Eén strategie (DMN, GraphQL, OAS): gewoon een menuregel, geen submenu met één regel.
                ...(descriptor.layouts.length === 1
                  ? { onClick: () => menuBus.emit(ev("auto-layout"), { id: descriptor.layouts[0].id, selectie: selectieAantal >= 2 }) }
                  : {}),
                sub: descriptor.layouts.length === 1 ? undefined : descriptor.layouts.map((l) => ({
                  id: `auto-${l.id}`,
                  label: l.label,
                  icoon: l.kort || undefined,
                  onClick: () => menuBus.emit(ev("auto-layout"), { id: l.id, selectie: selectieAantal >= 2 }),
                })),
              },
            ]
          : []),
        { id: "normaliseer", label: "Normaliseer relaties", icoon: "↔", onClick: () => menuBus.emit(ev("normaliseer")) },
        { id: "snap", label: "Snap nodes naar grid", icoon: UITLIJN_ICONEN.snap, onClick: () => layoutApiRef.current?.snapRaster() },
        {
          id: "op-raster",
          // Een profiel met een verplicht raster (M3 rasterVast): de voorkeur is daar niet te wijzigen.
          label: descriptor.rasterVast ? "✓ Op raster (vast voor deze taal)" : useStudioStore.getState().opRaster ? "✓ Op raster (slepen en plaatsen)" : "Op raster (slepen en plaatsen)",
          icoon: "#",
          disabled: !!descriptor.rasterVast,
          onClick: () => !descriptor.rasterVast && useStudioStore.getState().zetVoorkeur("opRaster", !useStudioStore.getState().opRaster),
        },
        {
          id: "maten-inhoud",
          label: "Maten aanpassen aan inhoud (alles)",
          icoon: "◱",
          onClick: () => {
            const s = useStore.getState();
            if (s.actiefDiagramId) s.wisNodeMaten(s.actiefDiagramId);
          },
        },
        // Exporteren: selectie als er iets geselecteerd is, anders het hele
        // diagram. Achtergrond/schaal/marge komen uit Studio-instellingen →
        // Diagram-export (bij klik uitgelezen).
        { sep: true },
        { kop: true, label: "Exporteren" },
        {
          id: "exp-clip",
          label: (selectieAantal >= 1 ? "Kopieer selectie" : "Kopieer diagram") + " als afbeelding",
          icoon: "📋",
          onClick: async () => {
            const r = await layoutApiRef.current?.exporteerAfbeelding({ formaat: "png", alleenSelectie: selectieAantal >= 1, doel: "clipboard", ...leesExportOpties() });
            if (r && !r.ok) toonMelding({ tekst: `Kopiëren mislukt: ${r.reden}. Gebruik anders "Download PNG".` });
          },
        },
        { id: "exp-png", label: "Download PNG", icoon: "🖼", onClick: () => layoutApiRef.current?.exporteerAfbeelding({ formaat: "png", alleenSelectie: selectieAantal >= 1, ...leesExportOpties() }) },
        { id: "exp-svg", label: "Download SVG", icoon: "❖", onClick: () => layoutApiRef.current?.exporteerAfbeelding({ formaat: "svg", alleenSelectie: selectieAantal >= 1, ...leesExportOpties() }) },
        ];
        // Rechtsklik op een element-node: z-order (L01) en gelijke maat (L02).
        const elementDeel = (nodeId
          ? (() => {
              const s = useStore.getState();
              const zOrdes = Object.values(s.elements)
                .map((el) => el.data?.zOrde || 0);
              const voorkomenRef = (s.diagrams[s.actiefDiagramId]?.nodes || []).find((n) => (n.nodeId || n.elementId) === nodeId);
              const diagramVerbergt = !!s.diagrams[s.actiefDiagramId]?.verbergCompartimenten;
              const nuVerborgen = voorkomenRef?.gedaante === "kop" || (diagramVerbergt && voorkomenRef?.gedaante !== "vol");
              // Kopiëren (Mark 06-11): het aangeklikte element, of de hele selectie als het daarin zit.
              const selectie = (layoutApiRef.current?.selectieIds?.() || []).map((x) => x.elementId);
              const teKopieren = selectie.includes(voorkomenRef?.elementId || nodeId) && selectie.length > 1 ? selectie : [voorkomenRef?.elementId || nodeId];
              const items = [
                { sep: true },
                { kop: true, label: "Element" },
                {
                  id: "kopieer",
                  label: teKopieren.length > 1 ? `Kopiëren (${teKopieren.length})` : "Kopiëren",
                  shortcut: "Ctrl+C",
                  onClick: () => kopieerElementen(teKopieren),
                },
                // Handelingen van het elementtype (M3 `acties`): op het aangeklikte element, of op
                // de hele selectie als het daarin zit.
                ...handelingenVan(voorkomenRef?.elementId || nodeId).map((a) => ({
                  id: `handeling-${a.id}`,
                  label: a.label || a.id,
                  icoon: a.icoon || undefined,
                  shortcut: a.shortcut ? toonBinding(a.shortcut) : undefined,
                  onClick: () => {
                    const sel = layoutApiRef.current?.selectieIds?.() || [];
                    const eigen = { nodeId: voorkomenRef ? voorkomenRef.nodeId || voorkomenRef.elementId : nodeId, elementId: voorkomenRef?.elementId || nodeId };
                    doeHandeling(a.id, sel.some((x) => x.elementId === eigen.elementId) ? sel : [eigen]);
                  },
                })),
                // Compartimenten per voorkomen: override op de diagramvlag (gedaante "kop"/"vol").
                ...(voorkomenRef && (elementTypesById[s.elements[voorkomenRef.elementId]?.elementType]?.compartments?.length || 0) > 0
                  ? [
                      {
                        id: "compartimenten-toggle",
                        label: nuVerborgen ? "Compartimenten tonen (dit voorkomen)" : "Compartimenten verbergen (dit voorkomen)",
                        onClick: () => {
                          const doel = nuVerborgen ? (diagramVerbergt ? "vol" : null) : diagramVerbergt ? null : "kop";
                          useStore.getState().zetNodeGedaante(s.actiefDiagramId, nodeId, doel);
                        },
                      },
                    ]
                  : []),
                // Doorklik (M3 verwijstNaar / gedragsverwijzing, 20-10): open het diagram waar dit
                // element naar verwijst, ook in een ander profiel.
                ...(() => {
                  const elDk = s.elements[voorkomenRef?.elementId || nodeId];
                  const verw = doorklikVan(elDk, elementTypesById[elDk?.elementType], id);
                  const naam = verw ? naamVanVerwijzing(verw) : null;
                  if (naam) return [{ id: "open-verwijzing", label: `Open ${naam}`, icoon: "⧉", onClick: () => openVerwijzing(verw) }];
                  // Zonder eigen doorklik: de diagrammen waarop het type staat (15-11).
                  if (verw) return [];
                  return diagrammenViaType(elDk, elementTypesById[elDk?.elementType]).map((d) => ({
                    id: `open-via-type-${d.profielId}-${d.diagramId}`,
                    label: `Open ${d.naam}`,
                    icoon: "⧉",
                    onClick: () => openVerwijzing(d),
                  }));
                })(),
                {
                  id: "zoek-in-boom",
                  label: "Zoek in projectboom",
                  icoon: "🔎",
                  // De Modelleren-activiteit luistert (map-keten openklappen
                  // + regel laten oplichten); elders is dit een no-op.
                  onClick: () =>
                    menuBus.emit("studio:zoek-in-boom", { profielId: id, elementId: nodeId }),
                },
                // Mark, 07-11: vanuit elk element de verwante elementen die hier nog ontbreken.
                {
                  id: "gerelateerd-toevoegen",
                  label: "Gerelateerde elementen toevoegen…",
                  icoon: "⊕",
                  onClick: () => {
                    const sel = (layoutApiRef.current?.selectieIds?.() || []).map((x) => x.elementId);
                    const eigen = voorkomenRef?.elementId || nodeId;
                    voegGerelateerdeToe(sel.includes(eigen) && sel.length > 1 ? sel : [eigen]);
                  },
                },
                // Uitwerking (M3 `uitwerking`, 15-10): wat in de projectboom onder dit element
                // hangt (bv. het activiteitendiagram onder een use case). Ook via dubbelklik op
                // de vorm; dubbelklik op de naam blijft hernoemen.
                {
                  id: "assistent",
                  label: "✨ Vraag de assistent…",
                  // AI-2 stap 2 (16-10): gesprek over de map van dit diagram, met dit element als
                  // onderwerp; nieuwe elementen komen op dit diagram.
                  onClick: () =>
                    menuBus.emit("assistent:open", {
                      soort: "model",
                      diagram: { profielId: id, diagramId: s.actiefDiagramId },
                      focus: { profielId: id, elementId: voorkomenRef?.elementId || nodeId },
                    }),
                },
                ...(elementTypesById[s.elements[voorkomenRef?.elementId || nodeId]?.elementType]?.uitwerking
                  ? [
                      {
                        id: "open-uitwerking",
                        label: "Open uitwerking",
                        icoon: "⧉",
                        onClick: () => menuBus.emit("studio:open-uitwerking", { profielId: id, elementId: voorkomenRef?.elementId || nodeId }),
                      },
                    ]
                  : []),
                {
                  id: "naar-voren",
                  label: "Naar voorgrond",
                  icoon: "⬆",
                  onClick: () =>
                    useStore.getState().updateElement(nodeId, {
                      data: { zOrde: Math.max(0, ...zOrdes) + 1 },
                    }),
                },
                {
                  id: "naar-achteren",
                  label: "Naar achtergrond",
                  icoon: "⬇",
                  onClick: () =>
                    useStore.getState().updateElement(nodeId, {
                      data: { zOrde: Math.min(0, ...zOrdes) - 1 },
                    }),
                },
              ];
              // Wist de expliciete maat: terug naar de natuurlijke inhoud-maat (bv.
              // het figuur i.p.v. de bewaarde Archi-boxmaat na een Exchange-import).
              // Hoort het element bij een selectie van meer, dan geldt het voor de
              // hele selectie, zoals Alt+Z (Mark, 06-11: "werkt niet op een selectie").
              const selectieMaat = (layoutApiRef.current?.selectieIds?.() || []).map((x) => x.nodeId);
              const opSelectie = selectieMaat.length >= 2 && (selectieMaat.includes(nodeId) || selectieMaat.includes(voorkomenId));
              items.push({
                id: "maat-inhoud",
                label: opSelectie ? `Maat aanpassen aan inhoud (${selectieMaat.length} geselecteerd)` : "Maat aanpassen aan inhoud",
                icoon: "◱",
                onClick: () => {
                  const s = useStore.getState();
                  if (!s.actiefDiagramId) return;
                  for (const sleutel of opSelectie ? selectieMaat : [voorkomenId || nodeId]) s.wisNodeMaten(s.actiefDiagramId, sleutel);
                },
              });
              if (selectieAantal >= 2) {
                items.push({
                  id: "gelijke-maat",
                  label: "Zelfde maat als dit element",
                  icoon: "⧉",
                  onClick: () => layoutApiRef.current?.maakGelijkeMaat(voorkomenId || nodeId),
                });
              }
              // Samentrekking (gedaanten van een samenstel): heen en weer
              // schakelen tussen de volledige vorm en bv. het lollipop-
              // bolletje — per vóórkomen, het model blijft ongemoeid.
              const samentrekking = elementTypesById[s.elements[nodeId]?.elementType]?.samentrekking;
              if (samentrekking && s.actiefDiagramId) {
                const diagram = s.diagrams[s.actiefDiagramId];
                const voorkomen = vindVoorkomen(diagram?.nodes || [], voorkomenId || nodeId);
                const ingeklapt = voorkomen?.gedaante === samentrekking.gedaante;
                items.push({
                  id: "gedaante-samentrek",
                  label: ingeklapt
                    ? `Toon als ${samentrekking.labelUitgeklapt || "volledige vorm"}`
                    : `Toon als ${samentrekking.labelIngeklapt || samentrekking.gedaante}`,
                  icoon: ingeklapt ? "▣" : "◯",
                  onClick: () => {
                    const st = useStore.getState();
                    st.zetNodeGedaante(
                      st.actiefDiagramId,
                      voorkomenId || nodeId,
                      ingeklapt ? null : samentrekking.gedaante
                    );
                  },
                });
              }
              // Opname (gedaanten van een samenstel): een deel (bv. GE) ín zijn
              // geheel (ENT) tonen, of weer los — per voorkomen, dus per
              // diagram. Op het deel: "neem op"; op het geheel: per deel
              // opnemen of losmaken.
              if (s.actiefDiagramId) {
                const diagram = s.diagrams[s.actiefDiagramId];
                const nodes = diagram?.nodes || [];
                const opDiagram = (elId) => nodes.some((n) => n.elementId === elId);
                const opnameRelatie = (deelId) => {
                  const opname = elementTypesById[s.elements[deelId]?.elementType]?.opname;
                  if (!opname) return null;
                  const conn = Object.values(s.elements).find(
                    (el) => el.target === deelId && el.source !== deelId &&
                      (opname.relatieTypes || []).includes(el.elementType)
                  );
                  return conn ? { opname, conn } : null;
                };
                const zetDeel = (deelId, gedaante, alleenVoorkomen = null) => {
                  const st = useStore.getState();
                  const d = st.diagrams[st.actiefDiagramId];
                  const doelen = alleenVoorkomen
                    ? [alleenVoorkomen]
                    : (d?.nodes || []).filter((n) => n.elementId === deelId).map((n) => n.nodeId || n.elementId);
                  for (const sleutel of doelen) st.zetNodeGedaante(st.actiefDiagramId, sleutel, gedaante);
                };
                const opnameItems = [];
                const alsDeel = opnameRelatie(nodeId);
                if (alsDeel && opDiagram(alsDeel.conn.source)) {
                  const geheel = s.elements[alsDeel.conn.source];
                  opnameItems.push({
                    id: "opname-neem-op",
                    label: `${alsDeel.opname.labelIngebed || "Neem op in geheel"}${geheel?.naam ? ` (${geheel.naam})` : ""}`,
                    icoon: "⊟",
                    onClick: () => zetDeel(nodeId, alsDeel.opname.gedaante, voorkomenId || nodeId),
                  });
                }
                const opgenomen = bepaalOpnames(s.elements, diagram, elementTypesById).delenVan.get(nodeId) || [];
                const opgenomenIds = new Set(opgenomen.map((x) => x.deel.id));
                for (const { deel } of opgenomen) {
                  const opname = elementTypesById[deel.elementType]?.opname;
                  opnameItems.push({
                    id: `opname-los-${deel.id}`,
                    label: `${opname?.labelLos || "Toon los"}: ${deel.naam || deel.id}`,
                    icoon: "⊞",
                    onClick: () => zetDeel(deel.id, null),
                  });
                }
                for (const el of Object.values(s.elements)) {
                  if (el.source !== nodeId || el.target === nodeId || opgenomenIds.has(el.target)) continue;
                  const rel = opnameRelatie(el.target);
                  if (!rel || rel.conn.id !== el.id || !opDiagram(el.target)) continue;
                  const deel = s.elements[el.target];
                  opnameItems.push({
                    id: `opname-neem-op-${deel.id}`,
                    label: `${rel.opname.labelIngebed || "Neem op in geheel"}: ${deel.naam || deel.id}`,
                    icoon: "⊟",
                    onClick: () => zetDeel(deel.id, rel.opname.gedaante),
                  });
                }
                if (opnameItems.length) items.push({ sep: true }, { kop: true, label: "Opname" }, ...opnameItems);
              }
              return items;
            })()
          : []);
        // Rechtsklik op een connector: lijnvorm per connector (§8.5c).
        const connectorDeel = (connectorId
          ? (() => {
              // De lijnstijl zoals hij op dit diagram ligt (diagram.lijnen over het element).
              // De uiteinden ophalen (Mark, 06-11: "een REL onder Artefact, maar ik weet niet waar
              // ik de andere ENT vandaan moet halen"): wat niet op dit diagram staat, erbij zetten.
              const st0 = useStore.getState();
              const conn = st0.elements[connectorId];
              const connType = elementTypesById[conn?.elementType];
              // Zonder eigen keuze volgt het vinkje de vorm van het type (lijnvorm.js, 09-12).
              const huidig = getoondeStijl(effectieveLijn(st0, connectorId), connType, conn, st0.elements);
              // M3 `lijnVast`: het profiel legt de lijn; lijnvorm, boomstijl, uiteinden en
              // "Knikpunten wissen" vervallen.
              const lijnVast = !!connType?.lijnVast;
              const opDiagram0 = new Set((st0.diagrams[st0.actiefDiagramId]?.nodes || []).map((n) => n.elementId));
              const ontbreekt = conn?.source && conn?.target ? [conn.source, conn.target].filter((eid) => st0.elements[eid] && !opDiagram0.has(eid)) : [];
              const uiteindenItem = ontbreekt.length
                ? [{
                    id: "uiteinden-erbij",
                    label: ontbreekt.length === 2 ? "Zet beide uiteinden op dit diagram" : `Zet ${st0.elements[ontbreekt[0]]?.naam || "het andere uiteinde"} op dit diagram`,
                    onClick: () => zetUiteindenOpDiagram(connectorId),
                  }]
                : [];
              return [
                { sep: true },
                ...uiteindenItem,
                {
                  id: "verberg-connector",
                  label: "Verberg op dit diagram",
                  onClick: () => {
                    const s = useStore.getState();
                    if (s.actiefDiagramId) {
                      s.verbergConnectorOpDiagram(s.actiefDiagramId, connectorId);
                      menuBus.emit("menu:ververs");
                    }
                  },
                },
                // ASOC-gedaante (gedaanten van een samenstel): een connector
                // die inhoud kán dragen (compartments) is per diagram om te
                // schakelen tussen lijn en associatieklasse-box. In de
                // lijn-gedaante blijven aanwezige attributen verborgen.
                ...(() => {
                  const s = useStore.getState();
                  const conn = s.elements[connectorId];
                  const et = elementTypesById[conn?.elementType];
                  if (!et?.compartments?.length || !s.actiefDiagramId) return [];
                  const diagram = s.diagrams[s.actiefDiagramId];
                  const alsBox = effectieveConnectorGedaante(conn, diagram, uiteindeConnectoren(s.elements, diagram)) === "box";
                  const heeftInhoud = (conn.compartimenten || []).some((c) => (c.velden || []).length > 0);
                  return [
                    {
                      id: "gedaante-connector",
                      label: alsBox
                        ? `Toon als lijn${heeftInhoud ? " (verbergt attributen)" : ""}`
                        : "Toon als associatieklasse (box)",
                      icoon: alsBox ? "—" : "▣",
                      onClick: () => {
                        const st = useStore.getState();
                        // Terug naar de automatische keuze waar dat kan:
                        // alleen een keuze bewaren die van de inhoud afwijkt.
                        const doel = alsBox ? "lijn" : "box";
                        st.zetConnectorGedaante(
                          st.actiefDiagramId,
                          connectorId,
                          (doel === "box") === heeftInhoud ? null : doel
                        );
                      },
                    },
                  ];
                })(),
                // Opname: de relatie geheel ◆── deel "inklappen" door het deel
                // ín het geheel te tonen (zet de gedaante op de deel-voorkomens).
                ...(() => {
                  const s = useStore.getState();
                  const conn = s.elements[connectorId];
                  const deel = s.elements[conn?.target];
                  const opname = elementTypesById[deel?.elementType]?.opname;
                  if (!opname || !s.actiefDiagramId || conn.source === conn.target) return [];
                  if (!(opname.relatieTypes || []).includes(conn.elementType)) return [];
                  const geheel = s.elements[conn.source];
                  return [
                    {
                      id: "opname-neem-op",
                      label: `${opname.labelIngebed || "Neem op in geheel"}${geheel?.naam ? ` (${deel.naam || deel.id} → ${geheel.naam})` : ""}`,
                      icoon: "⊟",
                      onClick: () => {
                        const st = useStore.getState();
                        const d = st.diagrams[st.actiefDiagramId];
                        for (const n of (d?.nodes || []).filter((x) => x.elementId === deel.id)) {
                          st.zetNodeGedaante(st.actiefDiagramId, n.nodeId || n.elementId, opname.gedaante);
                        }
                      },
                    },
                  ];
                })(),
                // Knikpunten: toevoegen gaat met ctrl-klik óp de lijn; hier
                // alleen het wissen.
                ...(() => {
                  const knikken = effectieveLijn(useStore.getState(), connectorId).knikken || [];
                  // Niet bij een lijn die het profiel legt (lijnVast): zonder knikken valt hij terug
                  // op de algemene lijnlegger.
                  return knikken.length && !lijnVast
                    ? [
                        {
                          id: "knikken-wissen",
                          label: `Knikpunten wissen (${knikken.length})`,
                          onClick: () => useStore.getState().zetLijn(useStore.getState().actiefDiagramId, connectorId, { knikken: [] }),
                        },
                      ]
                    : [];
                })(),
                ...(lijnVast ? [] : [
                { kop: true, label: "Lijnvorm" },
                ...[
                  ["bezier", "Kromme (bezier)", "∿"],
                  ["hoekig", "Hoekig", "⌐"],
                  // EA's Orthogonal - Rounded (Mark 08-12): dezelfde lijn, een boogje in elke hoek.
                  ["afgerond", "Hoekig, afgerond", "╭"],
                  ["recht", "Recht", "—"],
                  ["boom", "Boom (haaks)", "⊦"],
                ].map(([vorm, vormLabel, icoon]) => ({
                  id: `vorm-${vorm}`,
                  label: vormLabel + (huidig === vorm ? "  ✓" : ""),
                  icoon,
                  // Recht en hoekig hebben een sneltoets (EA: Ctrl+Shift+D / A; sneltoetsen.js).
                  shortcut: toonBinding(bindingVoor(`lijn:${vorm}`)) || undefined,
                  // Expliciet (ook "bezier"): de keuze geldt voor dít diagram.
                  // Knikpunten gaan weg: die winnen anders van de vorm, en een
                  // EA-import brengt ze mee — "Hoekig" deed dan niets (Mark,
                  // 10-10; zoals Boomstijl hieronder). Ctrl+Z zet ze terug.
                  // Tussen hoekig en afgerond wisselen verandert alleen de hoeken: de knikken blijven.
                  // Een andere vorm begint schoon: ook de zijwaartse verschuiving gaat weg (19-12).
                  onClick: () => {
                    const blijft = ["hoekig", "afgerond"].includes(vorm) && ["hoekig", "afgerond"].includes(huidig);
                    useStore.getState().zetLijn(useStore.getState().actiefDiagramId, connectorId, { ...stijlLijn(vorm), ...(blijft ? {} : { knikken: [], verschuiving: null }) });
                  },
                })),
                // Boomstijl in één klik: haakse vorm + uiteinden vastgezet
                // (EA "tree style") — verticaal = ouder boven de kinderen,
                // horizontaal = ouder links van de kinderen. Knikken gaan
                // weg: die winnen anders van de vorm (een EA-import brengt
                // ze mee, en dan "deed" de boomstijl niets — Mark, 09-10).
                { kop: true, label: "Boomstijl" },
                ...BOOM_KANTEN.map(([kant, label]) => ({
                  id: `boom-${kant}`,
                  label: `${label} (ouder ${kant})`,
                  onClick: () =>
                    useStore.getState().zetLijn(useStore.getState().actiefDiagramId, connectorId, boomLijn(kant, wijstElementNaarOuder(useStore.getState().elements[connectorId]))),
                })),
                // L03: uiteinden vastzetten (wint van de kortste weg; "auto"
                // geeft het uiteinde weer vrij — normaliseren doet dat ook).
                ...(() => {
                  const conn = { data: effectieveLijn(useStore.getState(), connectorId) };
                  const zijden = [
                    ["top", "boven"],
                    ["bottom", "onder"],
                    ["left", "links"],
                    ["right", "rechts"],
                    [null, "automatisch"],
                  ];
                  const sectie = (kant, veld, prefix) => [
                    { kop: true, label: `${kant}-uiteinde vastzetten` },
                    ...zijden.map(([zijde, zijdeLabel]) => {
                      const waarde = zijde ? `${prefix}-${zijde}` : null;
                      const actief = (conn?.data?.[veld] || null) === waarde;
                      return {
                        id: `${veld}-${zijde || "auto"}`,
                        label: zijdeLabel + (actief ? "  ✓" : ""),
                        onClick: () => useStore.getState().zetLijn(useStore.getState().actiefDiagramId, connectorId, { [veld]: waarde }),
                      };
                    }),
                  ];
                  return [
                    { sep: true },
                    ...sectie("Bron", "sourceHandle", "source"),
                    { sep: true },
                    ...sectie("Doel", "targetHandle", "target"),
                  ];
                })(),
                ]),
              ];
            })()
          : []);
        // Rechtsklik op een node: kinderen in boomstijl + losmaken uit container.
        const boomDeel = (nodeId && !connectorId
          ? (() => {
              const s = useStore.getState();
              const items = [];
              // Alle uitgaande connectoren van deze node in één keer in
              // boomstijl (vgl. EA "alle kinderen") — niet beperkt tot
              // hiërarchie-typen: in de profiel-ontwerper zijn de
              // bevat-lijnen bv. gewone verbindingsregels. Zelf-lussen
              // (oortjes) slaan we over: die hebben hun eigen vorm.
              // Kinderen = de verbindingen waarvan deze node de ouder is: de bron, of het doel bij
              // een verbinding die van kind naar ouder wijst (generalisatie; Mark 07-11: "overerving
              // wordt andersom geïnterpreteerd").
              const uitgaand = boomKinderen(s.elements, nodeId, (t) => !!elementTypesById[t]?.isConnector, (_t, c) => wijstElementNaarOuder(c));
              if (uitgaand.length > 0) {
                // Eén store-stap voor alle kinderen (één Ctrl+Z).
                const zetBoomstijl = (kant) => {
                  s.zetLijnen(s.actiefDiagramId, Object.fromEntries(uitgaand.map((c) => [c.id, boomLijn(kant, wijstElementNaarOuder(c))])));
                };
                items.push(
                  { sep: true },
                  { kop: true, label: `Kinderen in boomstijl (${uitgaand.length})` },
                  // Mark, 07-11: ook "onder" en "rechts".
                  ...BOOM_KANTEN.map(([kant, label]) => ({ id: `kinderen-boom-${kant}`, label: `${label} (deze ouder ${kant})`, onClick: () => zetBoomstijl(kant) }))
                );
              }
              const lidmaatschappen = Object.values(s.elements).filter(
                (c) => containerConnectorIds.has(c.elementType) && c.target === nodeId
              );
              if (!lidmaatschappen.length) return items;
              const containerNaam = s.elements[lidmaatschappen[0].source]?.naam || "package";
              return [
                ...items,
                { sep: true },
                {
                  id: "uit-container",
                  label: `Losmaken uit "${containerNaam}"`,
                  onClick: () => hangOmNaarContainer(useStore, nodeId, null),
                },
              ];
            })()
          : []);
        // Rechtsklik op leeg canvas: activiteit-eigen acties (bv. "Activeer
        // profiel…") + exporteren zonder eerst naar het menu te hoeven.
        // Rechtsklik op leeg canvas: bovenaan het kopje "Diagram" (zoals "Element" bij een element;
        // Mark, 20-10) met zoeken in de boom, de assistent en de plaatje-link; onderaan de
        // activiteit-eigen acties en de werkbestanden.
        const diagramDeel = (!nodeId && !connectorId
          ? [
              { kop: true, label: "Diagram" },
              {
                id: "zoek-diagram-in-boom",
                label: "Zoek in projectboom",
                icoon: "🔎",
                // Mark, 20-10: ook voor een diagram (klapt mappen open, licht de regel op).
                onClick: () => menuBus.emit("studio:zoek-diagram-in-boom", { profielId: id, diagramId: useStore.getState().actiefDiagramId }),
              },
              {
                id: "assistent",
                label: "✨ Vraag de assistent…",
                // AI-2 stap 2 (16-10): over de map van het open diagram; nieuwe elementen komen hierop.
                onClick: () => menuBus.emit("assistent:open", { soort: "model", diagram: { profielId: id, diagramId: useStore.getState().actiefDiagramId } }),
              },
              // Gedeelde plaatjes (16-10): dit diagram als <img>-link voor Confluence of een wiki.
              // Alleen voor een project op de server (de wachter zet dan het project-id).
              ...(useBeeldenStore.getState().projectId
                ? [
                    {
                      id: "plaatje-link",
                      label: "🔗 Kopieer als plaatje-link (Confluence)…",
                      onClick: async () => {
                        const diagramId = useStore.getState().actiefDiagramId;
                        const soort = await vraagKeuze({
                          titel: "Plaatje-link kopiëren",
                          label: "Het plaatje komt op een eigen adres; wie het adres kent, ziet dit diagram.",
                          opties: [
                            { waarde: "actueel", label: "Houd up to date — volgt dit diagram" },
                            { waarde: "momentopname", label: "Momentopname — zoals het nu is" },
                          ],
                          waarde: "actueel",
                          bevestig: "Kopiëren",
                        });
                        if (!soort) return;
                        try {
                          await kopieerDiagramAlsLink(id, diagramId, soort);
                          toonMelding({ titel: "Plaatje-link gekopieerd", tekst: "Plak het in Confluence met Ctrl+V. Intrekken kan in een documentvoorbeeld onder Gedeelde plaatjes." });
                        } catch (e) {
                          toonMelding({ titel: "Kopiëren mislukt", tekst: e?.message || String(e) });
                        }
                      },
                    },
                    // SVG-link (06-11, render-API stap 6): geen plaatje, de server tekent het
                    // diagram bij elke aanvraag op een eigen, onraadbaar adres.
                    {
                      id: "svg-link",
                      label: "🔗 Kopieer als SVG-link (de server tekent)",
                      onClick: async () => {
                        const diagramId = useStore.getState().actiefDiagramId;
                        try {
                          const { bij } = await kopieerDiagramAlsSvgLink(id, diagramId);
                          toonMelding({
                            titel: "SVG-link gekopieerd",
                            tekst:
                              "Wie het adres kent, ziet dit diagram als SVG; de server tekent het bij elke aanvraag. " +
                              (bij
                                ? "De server heeft de stand van nu. Latere wijzigingen verschijnen zodra het project opnieuw op de server is bewaard."
                                : "De server tekent de laatst bewaarde stand van het project; die kan achterlopen op wat je hier ziet.") +
                              " Intrekken kan in een documentvoorbeeld onder Gedeelde plaatjes.",
                          });
                        } catch (e) {
                          toonMelding({ titel: "Kopiëren mislukt", tekst: e?.message || String(e) });
                        }
                      },
                    },
                  ]
                : []),
              // Handelingen van het diagramtype (M3 `DiagramType.acties`): op het hele diagram.
              ...diagramHandelingen().map((a) => ({
                id: `diagramhandeling-${a.id}`,
                label: a.label || a.id,
                icoon: a.icoon || undefined,
                shortcut: a.shortcut ? toonBinding(a.shortcut) : undefined,
                onClick: () => doeDiagramHandeling(a.id),
              })),
              { sep: true },
            ]
          : []);
        const canvasDeel = (!nodeId && !connectorId
          ? [
              // Plakken (Mark 06-11: "rechtsklik ook graag"); alleen met iets van deze taal op het klembord.
              ...(leesKlembord("elementen")?.profielId === id
                ? [
                    { sep: true },
                    { id: "plak", label: `Plakken (${leesKlembord("elementen").elementIds.length})`, shortcut: "Ctrl+V", onClick: () => plakKlembord() },
                    { id: "plak-kopie", label: "Plakken als kopie…", shortcut: "Ctrl+Shift+V", onClick: () => plakKlembord({ alsKopie: true }) },
                  ]
                : []),
              { sep: true },
              ...metOntwerpRecht(canvasMenuExtra).map((m) => ({
                id: m.id,
                label: m.label,
                onClick: () => m.run(useStore),
              })),
              {
                id: "ctx-export-05",
                label: "Exporteer 0.5-werkbestand…",
                onClick: () => menuBus.emit(ev("exporteer-05")),
              },
              {
                id: "ctx-import-05",
                label: "Importeer 0.5-werkbestand…",
                onClick: () => menuBus.emit(ev("importeer-05")),
              },
            ]
          : []);
        // Aangeklikte ding eerst, dan het algemene deel (uitlijnen/exporteren).
        const items = [...diagramDeel, ...elementDeel, ...boomDeel, ...connectorDeel, ...algemeenDeel, ...canvasDeel];
        while (items[0]?.sep) items.shift();
        return items;
      },
      [layoutApiRef]
    );

    // Taakbalk-toggles vanuit het menu.
    useEffect(() => {
      return menuBus.on(ev("taakbalk-toggle"), (balkId) => {
        zetZichtbaar(balkId, !(voorkeuren[balkId]?.zichtbaar ?? true));
        setTimeout(() => menuBus.emit("menu:ververs"), 0);
      });
    }, [voorkeuren, zetZichtbaar]);

    /**
     * Zet de uiteinden van een connector die nog niet op het actieve diagram staan erbij (rechtsklik
     * op een relatie of lijn, Mark 06-11). Plek: naast de doos van de connector, of naast het
     * uiteinde dat er al staat; bron links, doel rechts. Eén Ctrl+Z.
     */
    const zetUiteindenOpDiagram = (connectorId) => {
      const s = useStore.getState();
      const dId = s.actiefDiagramId;
      const conn = s.elements[connectorId];
      if (!dId || !conn?.source || !conn?.target) return;
      const nodes = s.diagrams[dId]?.nodes || [];
      const posVan = (eid) => nodes.find((n) => n.elementId === eid)?.position || null;
      const anker = posVan(connectorId) || posVan(conn.source) || posVan(conn.target) || layoutApiRef.current?.viewportMidden?.() || { x: 200, y: 200 };
      const plek = (rol) => {
        const andere = rol === "bron" ? posVan(conn.target) : posVan(conn.source);
        if (posVan(connectorId)) return rol === "bron" ? { x: anker.x - 320, y: anker.y } : { x: anker.x + 360, y: anker.y };
        if (andere) return rol === "bron" ? { x: andere.x - 380, y: andere.y } : { x: andere.x + 380, y: andere.y };
        return rol === "bron" ? { x: anker.x - 200, y: anker.y } : { x: anker.x + 200, y: anker.y };
      };
      const teDoen = [["bron", conn.source], ["doel", conn.target]].filter(([, eid]) => s.elements[eid] && !posVan(eid));
      if (!teDoen.length) return;
      const [eerste, ...rest] = teDoen;
      metHookInEenStap(
        () => { useStore.getState().addElementToDiagram(dId, eerste[1], plek(eerste[0])); naTerugzetten(dId, eerste[1]); },
        () => { for (const [rol, eid] of rest) { useStore.getState().addElementToDiagram(dId, eid, plek(rol)); naTerugzetten(dId, eid); } }
      );
    };

    /**
     * Gerelateerde elementen toevoegen (Mark, 07-11): een lijst van wat via een verbinding (elk
     * soort) aan de start hangt en nog niet op dit diagram staat; een relatie expandeert naar
     * haar andere uiteinde (diagramcore/model/gerelateerd.js). Keuzes: diepte (1, 2, 3, alles) en
     * layout achteraf (standaard uit). Nieuwe elementen komen in ringen rond de start, in één
     * undo-stap. Wat via een container-verbinding (package/map) hangt, staat standaard uit.
     * @param {string[]} startIds
     */
    const voegGerelateerdeToe = async (startIds) => {
      const s0 = useStore.getState();
      const dId = s0.actiefDiagramId;
      if (!dId || !startIds.length) return;
      const opDiagram = new Set((s0.diagrams[dId]?.nodes || []).map((n) => n.elementId));
      // Kruisverbanden (de matrix én de afgeleide, 15-11) doen mee, en ook de verbindingen binnen
      // die andere taal (Mark: "mag ook in een vreemde taal verder gaan"): een element daar komt
      // als verwijzing (vreemd element) op dit diagram.
      const { koppelingen, vreemdeKnopen } = kruisGraaf({
        eigenProfielId: id,
        startIds,
        links: [...volgVerhuisd(useKruisStore.getState().links, elementenVanTaal), ...afgeleideKoppelingen({ profielId: id, elements: s0.elements, elementTypes: descriptor.elementTypes , fieldTypes: descriptor.fieldTypes })],
        bronVan: vreemdeBron,
      });
      const kandidatenVoor = (diepte) =>
        gerelateerdeElementen({ startIds, elements: s0.elements, opDiagram, elementTypesById, diepte, koppelingen, vreemdeKnopen });
      const startNaam = startIds.length === 1 ? s0.elements[startIds[0]]?.naam || vreemdeKnopen[startIds[0]]?.naam || startIds[0] : `${startIds.length} elementen`;
      const heeftLayout = (descriptor.layouts || []).length > 0;
      const uitkomst = await vraagReview({
        titel: `Gerelateerde elementen van ${startNaam}`,
        tekst: "Wat via een verbinding aan dit element hangt en nog niet op dit diagram staat. Een relatie neemt haar andere uiteinde mee; de lijnen verschijnen vanzelf.",
        bevestig: "Toevoegen",
        instellingen: [
          {
            sleutel: "diepte",
            label: "Diepte",
            soort: "keuze",
            waarde: 1,
            opties: [
              { waarde: 1, label: "1 (direct verbonden)" },
              { waarde: 2, label: "2" },
              { waarde: 3, label: "3" },
              { waarde: Infinity, label: "alles wat bereikbaar is" },
            ],
          },
          ...(heeftLayout ? [{ sleutel: "layout", label: "Daarna auto-layout (hele diagram)", soort: "vink", waarde: false }] : []),
        ],
        herbereken: ({ diepte }) => {
          const lijst = kandidatenVoor(diepte);
          const niveaus = [...new Set(lijst.map((k) => k.niveau))];
          return niveaus.map((n) => ({
            label: n === 1 ? "Direct verbonden" : `Niveau ${n}`,
            kinderen: lijst
              .filter((k) => k.niveau === n)
              .map((k) => ({
                sleutel: k.id,
                label: `${k.naam} (${k.typeLabel})`,
                detail: `${k.via.typeLabel}${k.via.naam ? ` "${k.via.naam}"` : ""} ${k.via.vanNaam}`,
                aan: !containerConnectorIds.has(s0.elements[k.via.connectorId]?.elementType),
              })),
          }));
        },
      });
      if (!uitkomst || !uitkomst.vinken.size) return;
      const gekozen = kandidatenVoor(uitkomst.instellingen.diepte).filter((k) => uitkomst.vinken.has(k.id));
      if (!gekozen.length) return;
      const s = useStore.getState();
      const nodes = s.diagrams[dId]?.nodes || [];
      // In de vrije ruimte rechts van het startelement, naar beneden (Mark 15-11: de kring zette
      // elementen boven het startpunt, onder de werkbalken).
      const maatVan = (n) => ({ width: n.size?.width || 160, height: n.size?.height || 80 });
      const startNode = nodes.find((n) => n.elementId === startIds[0]);
      const anker = startNode ? { ...startNode.position, width: maatVan(startNode).width } : layoutApiRef.current?.viewportMidden?.() || { x: 200, y: 200 };
      const bezet = nodes.filter((n) => n.position).map((n) => ({ x: n.position.x, y: n.position.y, ...maatVan(n) }));
      const posities = vrijePosities(anker, gekozen, bezet);
      const [eerste, ...rest] = gekozen;
      metHookInEenStap(
        () => { useStore.getState().addElementToDiagram(dId, eerste.id, posities[eerste.id]); naTerugzetten(dId, eerste.id); },
        () => { for (const k of rest) { useStore.getState().addElementToDiagram(dId, k.id, posities[k.id]); naTerugzetten(dId, k.id); } }
      );
      if (uitkomst.instellingen.layout && heeftLayout) {
        // Even wachten tot de nieuwe nodes gemeten zijn (de layout gebruikt hun maat).
        setTimeout(() => layoutApiRef.current?.voerLayoutUit(descriptor.layouts[0], false), 120);
      }
    };

    /**
     * Kopiëren (Ctrl+C of rechtsklik → Kopiëren): elementen (geen connectoren; die volgen
     * vanzelf) naar het Studio-klembord, met hun posities op dit diagram. Zonder `ids` de
     * selectie op het canvas. Geeft true als er iets gekopieerd is.
     * @param {string[]|null} [ids]
     */
    const kopieerElementen = (ids = null) => {
      const s = useStore.getState();
      const dId = s.actiefDiagramId;
      const bron = ids || (layoutApiRef.current?.selectieIds?.() || []).map((x) => x.elementId);
      const sel = [...new Set(bron)].filter((eid) => s.elements[eid] && !s.elements[eid].source);
      if (!dId || !sel.length) return false;
      const nodes = s.diagrams[dId]?.nodes || [];
      const posities = {};
      for (const eid of sel) {
        const n = nodes.find((x) => x.elementId === eid);
        if (n) posities[eid] = { ...n.position, ...(n.size ? { size: n.size } : {}) };
      }
      // De inhoud reist mee (KLEM-1, 11-11): de elementen, hun kinderen in de boom en de
      // connectoren ertussen. Daarmee kan een andere tab ze in een ander project plakken.
      const extra = descriptor.hierarchie ? descriptor.hooks?.hierarchieParen?.({ elements: s.elements, diagrams: s.diagrams }) || [] : [];
      const { kinderenVan } = bouwHierarchie(s.elements, descriptor.hierarchie, extra);
      // Stil: een melding met OK zou bij elke Ctrl+C in de weg zitten (de Studio heeft geen toast).
      zetKlembord("elementen", {
        profielId: id,
        profielVersie: versieVan(descriptor),
        diagramId: dId,
        elementIds: sel,
        posities,
        inhoud: { elements: verzamelInhoud(s.elements, sel, kinderenVan) },
      });
      return true;
    };
    const kopieerSelectie = () => kopieerElementen(null);

    /**
     * Plakken (Ctrl+V, rechtsklik → Plakken): dezelfde elementen op het actieve diagram, als
     * verwijzing (zoals in de IDE). Met `alsKopie` (Ctrl+Shift+V, Mark 06-11): na de vraag
     * "Wil je deze elementen dupliceren?" nieuwe elementen in het model, met de connectoren
     * tússen de gekopieerde elementen; namen krijgen "(kopie)", de uuid gaat niet mee (een
     * kopie is een ander ding). Ze landen in de map van dit diagram via de boomregel (BOOM-1).
     * De onderlinge posities blijven; het geheel komt midden in beeld (op hetzelfde diagram
     * iets verschoven). Eén Ctrl+Z zet alles terug. Geeft true als de toets is afgehandeld.
     * @param {{alsKopie?: boolean}} [opties]
     */
    /**
     * Plakken uit een ander project (andere tab; KLEM-1, 11-11). De elementen bestaan hier nog
     * niet, dus ze komen uit de inhoud van het klembord. De keuze: *als hetzelfde element* (id
     * en uuid blijven; wat hier al staat wordt hergebruikt en niet overschreven) of *als kopie*
     * (nieuwe id's, geen uuid). Ctrl+Shift+V kiest meteen de kopie. Regels: ../klembord.js.
     */
    const plakUitAnderProject = async (kb, { alsKopie = false } = {}) => {
      const dId = useStore.getState().actiefDiagramId;
      if (!dId) return;
      const hoofd = (v) => String(v || "").split(".")[0];
      if (kb.profielVersie && hoofd(kb.profielVersie) !== hoofd(versieVan(descriptor))) {
        toonMelding({ tekst: `Het klembord komt uit een Studio met een andere hoofdversie van dit profiel (${kb.profielVersie}, hier ${versieVan(descriptor)}). Werk beide tabs bij en kopieer opnieuw.` });
        return;
      }
      const n = kb.elementIds.length;
      const wijze = alsKopie
        ? "kopie"
        : await vraagKeuze({
            titel: `Plakken uit ${kb.projectNaam ? `"${kb.projectNaam}"` : "een ander project"}`,
            label: `${n === 1 ? "Dit element komt" : `Deze ${n} elementen komen`} uit een ander project. Hoe wil je plakken?`,
            opties: [
              { waarde: "zelfde", label: "Als hetzelfde element (zelfde identiteit; bestaande blijven staan)" },
              { waarde: "kopie", label: "Als kopie (nieuwe elementen)" },
            ],
            waarde: "zelfde",
            bevestig: "Plak",
          });
      if (!wijze) return;
      const plan = bereidPlakVoor({
        inhoud: kb.inhoud?.elements || {},
        doelElements: useStore.getState().elements,
        wijze,
        maakId: (el, i) => {
          if (el.source) {
            _connTeller += 1;
            return `conn_${Date.now()}_${_connTeller}_${i}`;
          }
          return maakElement(el.elementType)?.id || `${el.elementType}_${Date.now()}_${i}`;
        },
      });
      // Op het diagram: wat geselecteerd was, voor zover het er nog niet staat.
      const opDiagram = new Set((useStore.getState().diagrams[dId]?.nodes || []).map((x) => x.elementId));
      const wortels = kb.elementIds.filter((eid) => plan.idMap.has(eid) && !opDiagram.has(plan.idMap.get(eid)));
      const ps = wortels.map((eid) => kb.posities?.[eid] || { x: 0, y: 0 });
      const minX = Math.min(...ps.map((q) => q.x));
      const minY = Math.min(...ps.map((q) => q.y));
      const midden = layoutApiRef.current?.viewportMidden?.() || { x: 200, y: 200 };
      const acties = [
        ...plan.toevoegen.map((el) => () => useStore.getState().addElement(el)),
        ...wortels.map((eid, i) => () => {
          const doelId = plan.idMap.get(eid);
          useStore.getState().addElementToDiagram(dId, doelId, { x: midden.x - 150 + (ps[i].x - minX), y: midden.y - 100 + (ps[i].y - minY) });
          if (plan.hergebruikt.includes(doelId)) naTerugzetten(dId, doelId);
        }),
      ];
      // Eén Ctrl+Z voor de hele plak.
      if (acties.length) metHookInEenStap(acties[0], () => acties.slice(1).forEach((f) => f()));
      const samenvatting = plakSamenvatting(plan);
      if (!acties.length) toonMelding({ tekst: samenvatting || "Alles van het klembord staat al op dit diagram." });
      else if (samenvatting) toonMelding({ titel: "Geplakt uit een ander project", tekst: samenvatting });
    };

    const plakKlembord = ({ alsKopie = false } = {}) => {
      const kb = leesKlembord("elementen");
      if (!kb) return false;
      if (kb.profielId !== id) {
        toonMelding({ tekst: "Het klembord bevat elementen van een andere taal; plakken kan alleen in dezelfde taal." });
        return true;
      }
      const s = useStore.getState();
      const dId = s.actiefDiagramId;
      if (!dId) return false;
      if (uitAnderProject(kb)) {
        plakUitAnderProject(kb, { alsKopie });
        return true;
      }
      const opDiagram = new Set((s.diagrams[dId]?.nodes || []).map((n) => n.elementId));
      const zelfdeDiagram = kb.diagramId === dId;
      const bestaand = kb.elementIds.filter((eid) => s.elements[eid]);
      // Als verwijzing: op een ander diagram slaat over wat er al staat; op hetzelfde diagram een
      // extra voorkomen als de taal dat toestaat. Als kopie: altijd alles (het worden nieuwe).
      const teDoen = alsKopie
        ? bestaand
        : bestaand.filter((eid) => !opDiagram.has(eid) || (zelfdeDiagram && staatMeerdereVoorkomensToe(descriptor, elementTypesById[s.elements[eid].elementType])));
      if (!teDoen.length) {
        toonMelding({ tekst: bestaand.length ? "Alles van het klembord staat al op dit diagram. Plakken als kopie kan met Ctrl+Shift+V." : "De gekopieerde elementen bestaan niet meer." });
        return true;
      }
      const ps = teDoen.map((eid) => kb.posities[eid] || { x: 0, y: 0 });
      const minX = Math.min(...ps.map((q) => q.x));
      const minY = Math.min(...ps.map((q) => q.y));
      const midden = layoutApiRef.current?.viewportMidden?.() || { x: 200, y: 200 };
      const positieVan = (i) => {
        const q = ps[i];
        return zelfdeDiagram ? { x: q.x + 40, y: q.y + 40 } : { x: midden.x - 150 + (q.x - minX), y: midden.y - 100 + (q.y - minY) };
      };
      if (!alsKopie) {
        // Eén Ctrl+Z voor de hele plak: de eerste plaatsing telt, de rest in dezelfde stap.
        const [eerste, ...rest] = teDoen.map((eid, i) => ({ eid, i }));
        metHookInEenStap(
          () => {
            const st = useStore.getState();
            st.addElementToDiagram(dId, eerste.eid, positieVan(eerste.i), { meerdereVoorkomens: staatMeerdereVoorkomensToe(descriptor, elementTypesById[st.elements[eerste.eid].elementType]) });
            naTerugzetten(dId, eerste.eid);
          },
          () => {
            const st = useStore.getState();
            for (const { eid, i } of rest) {
              st.addElementToDiagram(dId, eid, positieVan(i), { meerdereVoorkomens: staatMeerdereVoorkomensToe(descriptor, elementTypesById[st.elements[eid].elementType]) });
              naTerugzetten(dId, eid);
            }
          }
        );
        return true;
      }
      (async () => {
        const n = teDoen.length;
        const ok = await vraagBevestiging({
          titel: "Plakken als kopie",
          tekst: `Wil je ${n === 1 ? "dit element" : `deze ${n} elementen`} dupliceren?\n\nEr ${n === 1 ? "komt een nieuw element" : "komen nieuwe elementen"} in het model, met "(kopie)" achter de naam en de verbindingen ertussen. ${n === 1 ? "Het landt" : "Ze landen"} in de map van dit diagram.`,
          bevestig: "Dupliceer",
        });
        if (!ok) return;
        const st0 = useStore.getState();
        const nieuwId = new Map();
        const kopieen = teDoen.map((eid, i) => {
          const el = st0.elements[eid];
          const basis = maakElement(el.elementType);
          const nid = basis?.id || `${el.elementType}_${Date.now()}_${i}`;
          nieuwId.set(eid, nid);
          const data = { ...(el.data || {}) };
          delete data.uuid; // identiteit: een kopie is een ander ding (besluit Mark 31-10)
          return {
            ...el,
            id: nid,
            naam: el.naam ? `${el.naam} (kopie)` : el.naam,
            data,
            compartimenten: JSON.parse(JSON.stringify(el.compartimenten || [])),
          };
        });
        _connTeller += 1;
        const verbindingen = Object.values(st0.elements)
          .filter((c) => c.source && c.target && nieuwId.has(c.source) && nieuwId.has(c.target))
          .map((c, i) => {
            const data = { ...(c.data || {}) };
            delete data.uuid;
            return { ...c, id: `conn_${Date.now()}_${_connTeller}_${i}`, source: nieuwId.get(c.source), target: nieuwId.get(c.target), data, compartimenten: JSON.parse(JSON.stringify(c.compartimenten || [])) };
          });
        metHookInEenStap(
          () => useStore.getState().addElement(kopieen[0]),
          () => {
            const st = useStore.getState();
            for (const k of kopieen.slice(1)) st.addElement(k);
            for (const c of verbindingen) st.addElement(c);
            kopieen.forEach((k, i) => st.addElementToDiagram(dId, k.id, positieVan(i)));
          }
        );
      })();
      return true;
    };

    // Sneltoetsen: Ctrl+Z / Ctrl+Y (Delete doet React Flow zelf).
    useEffect(() => {
      const onKey = (e) => {
        const doel = e.target;
        if (doel && (doel.tagName === "INPUT" || doel.tagName === "TEXTAREA" || doel.isContentEditable)) return;
        const inBoom = !!doel?.closest?.(".studio-project");
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "c" && !inBoom) {
          // Kopiëren (Mark, 06-11: "werkte in de IDE"): de geselecteerde elementen van dit
          // diagram, met hun onderlinge posities. Geen tekstselectie in de pagina overschrijven.
          if (window.getSelection?.()?.toString()) return;
          if (kopieerSelectie()) e.preventDefault();
        } else if (!magTaalWijzigen(id) && !/^(help:|canvas:zoek-in-boom)/.test(actieVoorEvent(e) || "")) {
          return; // alleen-lezen (ontwerpRecht.js): kopiëren en zoeken wel, wijzigen niet
        } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "v" && !inBoom) {
          // Ctrl+V = dezelfde elementen; Ctrl+Shift+V = als kopie (na een vraag; Mark 06-11).
          if (plakKlembord({ alsKopie: e.shiftKey })) e.preventDefault();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
          e.preventDefault();
          useStore.temporal.getState().undo();
        } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
          e.preventDefault();
          useStore.temporal.getState().redo();
        } else {
          // Instelbare sneltoetsen (Studio-instellingen → Sneltoetsen,
          // EA-achtige standaarden): uitlijnen, maat, verwijderen, zoeken.
          const actie = actieVoorEvent(e);
          if (!actie) {
            // Geen sneltoets van de Studio: dan de toets van een handeling van het elementtype
            // (M3 `acties[].shortcut`, bv. R = kwartslag), op de hele selectie. Alleen op het canvas.
            const toets = bindingVanEvent(e);
            const sel = (!inBoom && toets && layoutApiRef.current?.selectieIds?.()) || [];
            const gevonden = sel.flatMap((x) => handelingenVan(x.elementId)).find((a) => a.shortcut && String(a.shortcut).toLowerCase() === toets.toLowerCase());
            if (gevonden && doeHandeling(gevonden.id, sel)) { e.preventDefault(); return; }
            // Daarna de toets van een handeling van het diagramtype (`DiagramType.acties[].shortcut`).
            const opDiagram = !inBoom && toets ? diagramHandelingen().find((a) => a.shortcut && String(a.shortcut).toLowerCase() === toets.toLowerCase()) : null;
            if (opDiagram && doeDiagramHandeling(opDiagram.id)) e.preventDefault();
            return;
          }
          if (actie.startsWith("help:")) return; // help: doet MeldenHost
          const api = layoutApiRef.current;
          e.preventDefault();
          if (actie.startsWith("uitlijnen:")) api?.lijnUit(actie.slice("uitlijnen:".length));
          else if (actie === "canvas:snap") api?.snapRaster();
          else if (actie === "canvas:normaliseer") menuBus.emit(ev("normaliseer"));
          else if (actie.startsWith("lijn:")) {
            // Lijnvorm van de geselecteerde lijnen (EA Ctrl+Shift+D / A), zoals het contextmenu:
            // knikpunten gaan weg, anders winnen die van de vorm. Eén store-stap, één Ctrl+Z.
            const s = useStore.getState();
            const vorm = actie.slice("lijn:".length);
            // Een lijn die het profiel zelf legt (M3 `lijnVast`) doet niet mee.
            const ids = (api?.selectieConnectorIds?.() || []).filter((cid) => !isKoppelingId(cid) && !ontleedVreemdeId(cid) && s.elements[cid] && !elementTypesById[s.elements[cid].elementType]?.lijnVast);
            if (s.actiefDiagramId && ids.length) s.zetLijnen(s.actiefDiagramId, Object.fromEntries(ids.map((cid) => [cid, { vorm, knikken: [], verschuiving: null }])));
          } else if (actie === "canvas:maat-inhoud") {
            const s = useStore.getState();
            if (s.actiefDiagramId) for (const { nodeId } of api?.selectieIds?.() || []) s.wisNodeMaten(s.actiefDiagramId, nodeId);
          } else if (actie === "canvas:zoek-in-boom") {
            const sel = api?.selectieIds?.() || [];
            if (sel.length === 1) menuBus.emit("studio:zoek-in-boom", { profielId: id, elementId: sel[0].elementId });
          } else if (actie === "canvas:verwijder-uit-model") {
            // Elementen én geselecteerde lijnen (verbindingen).
            const knopen = api?.selectieIds?.() || [];
            const gezien = new Set(knopen.map((x) => x.elementId));
            const lijnen = (api?.selectieConnectorIds?.() || []).filter((cid) => !gezien.has(cid)).map((cid) => ({ nodeId: cid, elementId: cid }));
            const alles = [...knopen, ...lijnen];
            // Koppelingen (koppellijnen.js) gaan uit de koppelingen-store (ook uit de matrix).
            // Elementen en relaties van een andere taal (vreemd.js) horen daar: overslaan.
            const koppelingen = alles.filter((x) => isKoppelingId(x.elementId));
            const sel = alles.filter((x) => !isKoppelingId(x.elementId) && !ontleedVreemdeId(x.elementId));
            if (!sel.length && !koppelingen.length) {
              if (alles.length) toonMelding({ tekst: "Dit hoort bij een andere taal; hier staat alleen een verwijzing. Verwijder het in een diagram van die taal of in de projectboom." });
              return;
            }
            const naam = sel.length ? useStore.getState().elements[sel[0].elementId]?.naam || sel[0].elementId : "deze koppeling";
            const aantal = sel.length + koppelingen.length;
            vraagBevestiging({
              titel: "Uit het model verwijderen",
              tekst: aantal === 1
                ? (sel.length ? `"${naam}" uit het model verwijderen?` : "Deze koppeling verwijderen? Ze verdwijnt ook uit de matrix.")
                : `${aantal} elementen${koppelingen.length ? " en koppelingen" : ""} uit het model verwijderen?`,
              bevestig: "Verwijder",
              gevaar: true,
            }).then((ok) => {
              if (!ok) return;
              const kruis = useKruisStore.getState();
              for (const k of koppelingen) kruis.verwijderLink(linkIdVan(k.elementId));
              if (!sel.length) return;
              // Dezelfde weg als de knop in de inspector: met de opruiming van het profiel
              // (hooks.naVerwijderen, bv. de pootjes van een onderdeel), de hele selectie in één
              // undo-stap. Wat een hook al weghaalde slaat verwijderUitModel over.
              inEenUndoStap(useStore, () => {
                for (const { elementId } of sel) verwijderUitModel(elementId);
              });
              // Ook de plek in de projectboom weg, zoals het boommenu (Mark, 10-10).
              menuBus.emit("studio:uit-model-verwijderd", { profielId: id, elementIds: sel.map((x) => x.elementId) });
            });
          }
        }
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, []);

    // Op raster (melding #7, Hugo): voorkeur per gebruiker, schakelaar in Uitlijnen.
    const opRaster = opRasterVoor(descriptor, useStudioStore((s) => s.opRaster));
    // Plaatsen als gebaar (M3 `DiagramType.plaatsen: "klik"`, 09-12): een knop van de balk Maken
    // kiest het gereedschap, de volgende klik op het canvas bepaalt de plek. Escape of nog een
    // klik op de knop breekt af. `{ sleutel, typeId, begin }` of null.
    const [plaatsGereedschap, setPlaatsGereedschap] = useState(null);
    useEffect(() => {
      if (!plaatsGereedschap) return undefined;
      const esc = (e) => e.key === "Escape" && setPlaatsGereedschap(null);
      window.addEventListener("keydown", esc);
      return () => window.removeEventListener("keydown", esc);
    }, [plaatsGereedschap]);
    // Taakbalken uit de DiagramType-descriptor (§4.6): acties afgeleid.
    // Profielen, weergaven en transformaties: alleen-lezen onder de rol ontwerper (ontwerpRecht.js).
    const wijzigbaar = magTaalWijzigen(id);
    const taakbalken = (descriptor.taakbalken || []).map((balk) => {
      let acties = [];
      // Compact: alleen het (grotere) icoon op een chip in de elementkleur;
      // naam en uitleg blijven via de taakbalk-tooltip beschikbaar.
      const knopInhoud = (et, tekst) =>
        compacteBalk ? (
          <span
            className="dc-taakbalk-icoonlabel is-compact"
            style={et.kleur ? { background: et.kleur } : undefined}
          >
            <TypeIcoon elementType={et} maat={18} />
          </span>
        ) : (
          <span className="dc-taakbalk-icoonlabel">
            <TypeIcoon elementType={et} />
            {tekst}
          </span>
        );
      if (balk.acties === "elementTypes") {
        // Per type zijn eigen knop, en een knop per elementsubtype met `inPalet` (M3 ElementSubtype,
        // 09-12): die maakt het type met de eigenschap alvast gezet.
        const types = descriptor.elementTypes
          .filter((et) => !et.isConnector && et.kort && !et.isAbstract)
          .flatMap((et) => soortenVan(et).filter(({ subtype }) => (subtype ? subtype.inPalet === true : et.inPalet !== false)).map(({ sleutel, type, subtype }) => ({ ...type, _sleutel: sleutel, _begin: subtype ? beginwaarden(subtype) : null })));
        acties = types
          .map((et) => ({
            id: et._sleutel,
            label: et.kort,
            icoon: knopInhoud(et, et.kort),
            titel: descriptor.plaatsen === "klik" ? `Nieuw: ${et.label} — klik daarna op de plek in het diagram (Esc breekt af)` : `Nieuw: ${et.label}`,
            uitleg: et.omschrijving || null,
            actief: plaatsGereedschap?.sleutel === et._sleutel,
            onClick: () =>
              descriptor.plaatsen === "klik"
                ? setPlaatsGereedschap((nu) => (nu?.sleutel === et._sleutel ? null : { sleutel: et._sleutel, typeId: et.id, begin: et._begin }))
                : plaatsNieuwElement(et.id, et._begin),
          }));
        acties = metGroepScheidingen(acties, (i) => types[i].taakbalkGroep);
      } else if (balk.acties === "connectorTypes") {
        // Per connectortype zijn knop, en een knop per elementsubtype met `inPalet` (de ruit van
        // een UML-associatie): dezelfde verbinding, met de eigenschap alvast gezet.
        const types = descriptor.elementTypes
          .filter((et) => et.isConnector && !et.isAbstract)
          .flatMap((et) => soortenVan(et).filter(({ subtype }) => !subtype || subtype.inPalet === true).map(({ sleutel, type, subtype }) => ({ ...type, _sleutel: sleutel, _subtypeId: subtype?.id || null })));
        // De knoptekst (label, met de korte naam ervoor als die iets toevoegt): taakbalkTekst.js.
        acties = types
          .map((et) => ({
            id: et._sleutel,
            label: knopTekst(et),
            icoon: knopInhoud(et, knopTekst(et)),
            titel: `Verbindingsmodus: ${et.label} (klik nogmaals voor automatisch)`,
            uitleg: et.omschrijving || null,
            actief: verbindingsType === et.id && (verbindingsSubtype || null) === et._subtypeId,
            onClick: () => kiesVerbindingsSoort(et._sleutel),
          }));
        acties = metGroepScheidingen(acties, (i) => types[i].taakbalkGroep);
      } else if (balk.acties === "layouts") {
        acties = (descriptor.layouts || []).map((strategie) => ({
          id: strategie.id,
          label: strategie.kort || strategie.label,
          titel: `${strategie.label} (heel diagram)`,
          onClick: () => layoutApiRef.current?.voerLayoutUit(strategie, false),
        }));
      }
      return { ...balk, actieLijst: acties };
    });

    // Core-taakbalk "Uitlijnen": pure geometrie, bij élk diagramtype.
    taakbalken.push({
      id: "uitlijnen",
      label: "Uitlijnen",
      actieLijst: UITLIJN_MODES.flatMap((m, i) => {
        const toets = toonBinding(bindingVoor(`uitlijnen:${m.mode}`));
        const knop = {
          id: m.mode,
          label: m.label,
          icoon: UITLIJN_ICONEN[m.mode],
          titel: `${m.titel}${toets ? ` — ${toets}` : ""} (selectie: Shift+sleep een kader)`,
          onClick: () => layoutApiRef.current?.lijnUit(m.mode),
        };
        return i === 3 || i === 6 || i === 8 ? [{ id: `sep-${i}`, sep: true }, knop] : [knop];
      }).concat([
        { id: "snap", label: "▦", icoon: UITLIJN_ICONEN.snap, titel: "Alles op raster (eenmalig)", onClick: () => layoutApiRef.current?.snapRaster() },
        {
          id: "op-raster",
          label: "#",
          actief: opRaster,
          titel: descriptor.rasterVast ? "Op raster: vast voor deze taal" : opRaster ? "Op raster: aan — klik om uit te zetten" : "Op raster: uit — elementen vallen bij slepen en plaatsen op het raster",
          onClick: () => !descriptor.rasterVast && useStudioStore.getState().zetVoorkeur("opRaster", !useStudioStore.getState().opRaster),
        },
        { id: "sep-norm", sep: true },
        { id: "normaliseer", label: "↔", titel: "Normaliseer relaties (kortste weg)", onClick: () => menuBus.emit(ev("normaliseer")) },
      ]),
    });

    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
        {/* Eigen canvas (geen third-party zoals bpmn/dmn-js) → volgt het
            studio-thema via dc-canvasvlak, i.p.v. het vaste witte papier. */}
        <div
          className="dc-canvasvlak"
          data-activiteit={id}
          data-dc-typering={typering}
          data-dc-labels={buitenlabels}
          style={{ flex: 1, minHeight: 0, position: "relative" }}
        >
          {diagram ? (
            <>
              <Suspense fallback={<div style={{ padding: 16, color: "#64748b" }}>Canvas laden…</div>}>
                <DiagramCanvas
                  opRaster={opRaster}
                  onPlaatsKlik={plaatsGereedschap ? (punt) => {
                    const g = plaatsGereedschap;
                    setPlaatsGereedschap(null);
                    plaatsNieuwElement(g.typeId, g.begin, punt);
                  } : undefined}
                  diagramType={canvasModel.descriptor}
                  elements={canvasModel.elements}
                  diagram={diagram}
                  viewport={viewports[diagram.id] || null}
                  bewerkbaar={wijzigbaar}
                  verbindingsType={verbindingsType}
                  selectieId={selectieId}
                  onSelectElement={(el, voorkomenId) => selecteerVoorkomen(el?.id || null, voorkomenId)}
                  onNodePositie={(voorkomenId, positie, lijnen = null) => {
                    const s = useStore.getState();
                    if (voorkomenId.startsWith(ANKER_PREFIX)) {
                      s.updateAnkerPosition(diagram.id, voorkomenId.slice(ANKER_PREFIX.length), positie);
                    } else if (!s.diagrams[diagram.id]?.nodes.some((n) => (n.nodeId || n.elementId) === voorkomenId)) {
                      s.addElementToDiagram(diagram.id, voorkomenId, positie);
                    } else {
                      // Met de bijgewerkte knikken van de hoekige lijnen (haakseLijn.js): één stap.
                      verplaatsMetHook(diagram.id, [voorkomenId], () =>
                        lijnen ? s.updateNodePositions(diagram.id, { [voorkomenId]: positie }, lijnen) : s.updateNodePosition(diagram.id, voorkomenId, positie)
                      );
                    }
                  }}
                  onNodePosities={(posities, lijnen = null) => {
                    const s = useStore.getState();
                    const leden = new Set(
                      (s.diagrams[diagram.id]?.nodes || []).map((n) => n.nodeId || n.elementId)
                    );
                    const rest = {};
                    for (const [pid, pos] of Object.entries(posities)) {
                      if (pid.startsWith(ANKER_PREFIX)) {
                        s.updateAnkerPosition(diagram.id, pid.slice(ANKER_PREFIX.length), pos);
                      } else if (!leden.has(pid)) {
                        // Auto-geplaatste connector-box in een multi-drag:
                        // eerst lidmaatschap aanmaken, anders is de positie
                        // niet persistent (zelfde regel als onNodePositie).
                        s.addElementToDiagram(diagram.id, pid, pos);
                      } else {
                        rest[pid] = pos;
                      }
                    }
                    if (Object.keys(rest).length) verplaatsMetHook(diagram.id, Object.keys(rest), () => s.updateNodePositions(diagram.id, rest, lijnen));
                  }}
                  layoutApiRef={layoutApiRef}
                  onNodeSize={(voorkomenId, size, positie) =>
                    useStore.getState().updateNodeSize(diagram.id, voorkomenId, size, positie)
                  }
                  onVerbind={verbind}
                  // Delete = van het diagram halen, ook voor verbindingen (lijn,
                  // anker of box-gedaante): het model houdt de relatie; Ctrl+Delete
                  // haalt hem uit het model (gemeld 2026-10-13: "Delete lijkt hem
                  // uit het model te halen").
                  // Eén Delete = één undo-stap, ook bij meer nodes en losse lijnen samen (Mark 07-11).
                  // M3 `vanDiagram: "nietMetLijnen"` (09-12: de stip van een net): zo'n voorkomen
                  // blijft staan zolang er lijnen aan hangen die niet zelf meegaan; anders zijn
                  // die lijnen op dit diagram niet meer te vinden. Een melding, geen stil
                  // weghalen. Het canvas vraagt het vóór Delete en laat de geweigerde staan.
                  onVoorVerwijder={(ids, losseConnectoren = []) => {
                    const s = useStore.getState();
                    const d = s.diagrams[diagram.id];
                    const elVan = (did) => s.elements[did] || s.elements[(d?.nodes || []).find((n) => n.nodeId === did)?.elementId] || null;
                    const weg = new Set([...ids.map((did) => (did.startsWith(ANKER_PREFIX) ? did.slice(ANKER_PREFIX.length) : elVan(did)?.id || did)), ...losseConnectoren]);
                    const blijft = ids.filter((did) => {
                      const el = elVan(did);
                      return !!el && elementTypesById[el.elementType]?.vanDiagram === "nietMetLijnen" && zichtbareLijnenVan(d, s.elements, el.id, weg).length > 0;
                    });
                    if (blijft.length) {
                      const namen = blijft.map((did) => `"${elVan(did)?.naam || elementTypesById[elVan(did)?.elementType]?.label || did}"`);
                      toonMelding({
                        titel: "Niet van het diagram gehaald",
                        tekst: `${namen.join(", ")} ${blijft.length === 1 ? "blijft" : "blijven"} staan: er hangen lijnen aan. Haal eerst die lijnen weg, of verwijder het element uit het model.`,
                      });
                    }
                    return blijft;
                  }}
                  onVerwijder={(ids, losseConnectoren = []) =>
                    inEenUndoStap(useStore, () => {
                      const s = useStore.getState();
                      ids.forEach((did) => {
                        if (did.startsWith(ANKER_PREFIX)) {
                          haalConnectorVanDiagram(diagram.id, did.slice(ANKER_PREFIX.length));
                          return;
                        }
                        const el = s.elements[did];
                        if (el && elementTypesById[el.elementType]?.isConnector) {
                          haalConnectorVanDiagram(diagram.id, did);
                        } else {
                          s.removeElementFromDiagram(diagram.id, did);
                          // De randelementen van deze gastheer (data.randVan: de pootjes van een
                          // onderdeel, een BPMN-grensgebeurtenis) gaan mee van het diagram; het
                          // model verandert niet (09-12).
                          const hier = useStore.getState();
                          for (const n of hier.diagrams[diagram.id]?.nodes || []) {
                            if (hier.elements[n.elementId]?.data?.randVan === (el?.id || did)) hier.removeElementFromDiagram(diagram.id, n.nodeId || n.elementId);
                          }
                        }
                      });
                      losseConnectoren.forEach((cid) => haalConnectorVanDiagram(diagram.id, cid));
                    })
                  }
                  onVerwijderConnectoren={(connectorIds) =>
                    inEenUndoStap(useStore, () => connectorIds.forEach((cid) => haalConnectorVanDiagram(diagram.id, cid)))
                  }
                  onNormaliseer={(connectorIds) => menuBus.emit(ev("normaliseer"), connectorIds)}
                  onLabelOffset={(connectorId, zijde, offset) => {
                    const s = useStore.getState();
                    if (!s.elements[connectorId] || !s.actiefDiagramId) return;
                    s.zetLijn(s.actiefDiagramId, connectorId, {
                      labelOffsets: { ...(effectieveLijn(s, connectorId).labelOffsets || {}), [zijde]: offset },
                    });
                  }}
                  onKnikken={(connectorId, lijst) => {
                    const s = useStore.getState();
                    if (s.actiefDiagramId) s.zetLijn(s.actiefDiagramId, connectorId, { knikken: lijst || [] });
                  }}
                  // Een rechte lijn zijwaarts geschoven (Mark 06-11): de verschuiving per diagram.
                  onVerschuifLijn={(connectorId, n) => {
                    const s = useStore.getState();
                    if (s.actiefDiagramId) s.zetLijn(s.actiefDiagramId, connectorId, { verschuiving: n });
                  }}
                  // Magic link op het lege vlak (§31.8): nieuw element,
                  // gecentreerd op de losplek, plus de verbinding — samen.
                  onMaakEnVerbind={({ elementTypeId, positie, connectorType, bronId, bronHandle, omgekeerd, containerId, knikken = null }) => {
                    const nieuw = maakElement(elementTypeId);
                    const st = useStore.getState();
                    if (!nieuw || !st.actiefDiagramId) return;
                    // Het midden van het nieuwe element komt op de losplek (plaatsMaat.js); de hook
                    // naPlaatsen krijgt die plek als `klik`, voor een type dat zijn eigen maat zet.
                    const hoek = hoekRondPunt(positie, plaatsMaat(elementTypesById[elementTypeId], { width: 160, height: 70 }));
                    st.addElement(nieuw);
                    const maatRaster = rasterVan(descriptor);
                    const raster = (v) => (opRasterVoor(descriptor, useStudioStore.getState().opRaster) ? Math.round(v / maatRaster) * maatRaster : v);
                    zetOpDiagramMetHook(st.actiefDiagramId, nieuw, { x: raster(hoek.x), y: raster(hoek.y) }, positie);
                    // Losgelaten in een container (lane/pool): meteen lid.
                    if (containerId) hangOmNaarContainer(useStore, nieuw.id, containerId);
                    verbind({
                      connectorType,
                      source: omgekeerd ? nieuw.id : bronId,
                      target: omgekeerd ? bronId : nieuw.id,
                      sourceHandle: omgekeerd ? null : bronHandle,
                      targetHandle: omgekeerd ? bronHandle : null,
                      knikken,
                    });
                    selecteerVoorkomen(nieuw.id, null);
                  }}
                  // Een verbindsleep losgelaten op een lijn (M3-hook naVerbindenMetLijn op het
                  // DiagramType, 09-12): het profiel sluit aan op wat die lijn is (schakeling: het
                  // net van de draad). Er ontstaat geen lijn naar een lijn. Eén undo-stap; geeft de
                  // hook false, dan is er niets gebeurd.
                  onVerbindMetLijn={
                    descriptor.hooks?.naVerbindenMetLijn
                      ? ({ bronId, connectorId, punt, knikken = [] }) => {
                          const s = useStore.getState();
                          if (!s.actiefDiagramId) return;
                          inEenUndoStap(useStore, () =>
                            descriptor.hooks.naVerbindenMetLijn({ bronId, connectorId, punt, knikken }, { s: useStore.getState(), diagramId: s.actiefDiagramId })
                          );
                        }
                      : undefined
                  }
                  // Uiteinde van een lijn elders aangehecht (§31.5): zelfde
                  // connector, nieuw paar; knikpunten vervallen. Het voorkomenpaar van de
                  // lijn (`connectorVoorkomens`) volgt het voorkomen waarop is losgelaten,
                  // in dezelfde undo-stap (10-12; zie paarNaOmhangen).
                  onHangConnectorOm={(connectorId, { source, target, sourceHandle, targetHandle, bronNodeId, doelNodeId }) => {
                    const s = useStore.getState();
                    const dId = s.actiefDiagramId;
                    const paren = paarNaOmhangen(s.diagrams[dId], connectorId, { source, target, bronNodeId, doelNodeId });
                    inEenUndoStap(useStore, () => {
                      s.zetLijnen(
                        dId,
                        { [connectorId]: { sourceHandle, targetHandle, knikken: [] } },
                        { [connectorId]: { source, target, data: { sourceHandle: null, targetHandle: null, knikken: null } } }
                      );
                      if (paren) useStore.getState().zetDiagram(dId, { connectorVoorkomens: paren });
                    });
                  }}
                  onContainerDrop={(elementId, containerId) =>
                    hangOmNaarContainer(useStore, elementId, containerId)
                  }
                  onRandAanhechting={(elementId, ouderId, positie, voorkomenId) => {
                    // Rand-aanhechting (§3.1): gastheer op het element zelf
                    // (model-feit), relatieve/vrije positie op het diagram.
                    const s = useStore.getState();
                    const el = s.elements[elementId];
                    if (!el) return;
                    s.updateElement(elementId, { data: { randVan: ouderId || null } });
                    s.updateNodePosition(diagram.id, voorkomenId || elementId, positie);
                  }}
                  onNodeDoubleClick={(element) => {
                    // Een element uit een andere taal: dubbelklik zoekt het op in de projectboom
                    // (de inspector van die taal toont het al bij selectie).
                    const vreemd = element?.data?.vreemd;
                    // Uit een gebruikt project: heeft het daar een doorklik (een binnenkant, `verwijst
                    // naar`), dan opent dat diagram alleen-lezen (12-12). Nooit hernoemen.
                    if (vreemd?.projectId) {
                      const echt = standVan(vreemd.projectId, vreemd.profielId)?.elements?.[vreemd.elementId];
                      const typeG = (getProfieltype(vreemd.profielId)?.descriptor?.elementTypes || []).find((t) => t.id === echt?.elementType);
                      const verwG = echt ? doorklikVan(echt, typeG, vreemd.profielId) : null;
                      if (verwG) openVerwijzing({ ...verwG, projectId: verwG.projectId || vreemd.projectId });
                      return true;
                    }
                    if (vreemd) {
                      menuBus.emit("studio:zoek-in-boom", { profielId: vreemd.profielId, elementId: vreemd.elementId });
                      return true;
                    }
                    // Doorklik (gedragsverwijzing §3.2 of M3 `verwijst naar`, 20-10): dubbelklik
                    // opent het diagram — ook in een ander profiel (tab in Modelleren).
                    const etDk = element && (descriptor.elementTypes || []).find((t) => t.id === element.elementType);
                    const verw = doorklikVan(element, etDk, id);
                    if (verw && openVerwijzing(verw)) return true;
                    // Zonder eigen doorklik: via het type (15-11) het eerste diagram waarop dat staat.
                    if (!verw) {
                      const viaType = diagrammenViaType(element, etDk)[0];
                      if (viaType && openVerwijzing(viaType)) return true;
                    }
                    const doelId = element?.data?.gedragDiagramId;
                    if (!doelId || !useStore.getState().diagrams[doelId]) {
                      // Uitwerking (M3 `uitwerking`, 15-10): de projectboom weet welke
                      // diagrammen onder dit element hangen en opent de eerste; `true`
                      // terug = geopend (anders hernoemt het canvas).
                      const et = element && (descriptor.elementTypes || []).find((t) => t.id === element.elementType);
                      if (!et?.uitwerking) return false;
                      const uit = { gevonden: false };
                      menuBus.emit("studio:open-uitwerking", { profielId: id, elementId: element.id, uit });
                      return uit.gevonden;
                    }
                    useStore.getState().setActiefDiagram(doelId);
                    menuBus.emit("studio:open-diagram", { profielId: id, diagramId: doelId });
                  }}
                  // Inline bewerken op het canvas (F2 / klik op de naam / klik
                  // op een veld). Naam: via hernoemElement, zodat velden die
                  // bij naam naar dit element verwijzen (attribuuttype) mee
                  // veranderen. Veld: de naam van dat veld in het compartiment.
                  onHernoem={(canvasId, naam, veldSleutel) => {
                    // Een element uit een andere taal hernoem je in zijn eigen store (vreemd.js).
                    const vreemd = ontleedVreemdeId(canvasId);
                    if (vreemd?.projectId) return; // uit een gebruikt project: alleen-lezen
                    const vp = vreemd ? getProfieltype(vreemd.profielId) : null;
                    if (vreemd && !vp?.useStore) return;
                    const doelStore = vp?.useStore || useStore;
                    const elementId = vreemd ? vreemd.elementId : canvasId;
                    const s = doelStore.getState();
                    if (!veldSleutel) {
                      hernoemElement(doelStore, vp?.descriptor || descriptor, elementId, naam);
                      return;
                    }
                    const { compartmentType, index } = splitsVeldSleutel(veldSleutel);
                    const el = s.elements[elementId];
                    if (!el) return;
                    const compartimenten = (el.compartimenten || []).map((c) =>
                      c.compartmentType === compartmentType
                        ? { ...c, velden: (c.velden || []).map((v, j) => (j === index ? { ...v, naam } : v)) }
                        : c
                    );
                    s.updateElement(elementId, { compartimenten });
                  }}
                  // Zelfde breedte/hoogte/maat (uitlijn-balk, sneltoetsen): één stap.
                  onNodeMaten={(maten) => useStore.getState().updateNodeSizes(diagram.id, maten)}
                  // Ctrl+↑/↓ in het inline-veld van een attribuut.
                  onSchuifVeld={(elementId, veldSleutel, richting) => {
                    if (ontleedVreemdeId(elementId)) return null; // velden schuiven in de eigen taal
                    const s = useStore.getState();
                    const { compartmentType, index } = splitsVeldSleutel(veldSleutel);
                    const uit = schuifVeld(s.elements[elementId], compartmentType, index, richting);
                    if (!uit) return null;
                    s.updateElement(elementId, { compartimenten: uit.compartimenten });
                    return `${compartmentType}:${uit.nieuweIndex}`;
                  }}
                  // Klik op de achtergrond: de host (Modelleren) toont de eigenschappen van dit
                  // diagram in de inspector (Mark, 06-11).
                  onAchtergrondKlik={() => menuBus.emit("studio:diagram-achtergrond", { profielId: id, diagramId: diagram.id })}
                  onExternDrop={(nodeId, ref, positie) => {
                    const s = useStore.getState();
                    // Een element uit de eigen elementen-/projectboom op het
                    // canvas plaatsen: op lege ruimte, of óp een container
                    // (systeemkader, package, pool) — dan wordt het meteen lid,
                    // zoals bij slepen van een bestaande node (gemeld
                    // 2026-10-07: droppen in een kader deed niets). Alleen
                    // profielen/typen met de voorkomen-vlag laten een tweede
                    // plaatsing toe.
                    // Meer elementen tegelijk (Ctrl-selectie in de boom, of Ctrl-slepen = met
                    // kinderen; Mark, 06-11): het gesleepte element komt op de plek van de drop
                    // (met de containerregel hieronder), de rest in een raster eronder.
                    // Wat al op het diagram staat, slaat over.
                    if (ref?.profielId === id && isWerkproject(ref.projectId) && Array.isArray(ref.elementIds) && ref.elementIds.length > 1) {
                      const opDiagram = new Set((s.diagrams[diagram.id]?.nodes || []).map((n) => n.elementId));
                      const rest = ref.elementIds.filter((eid) => eid !== ref.elementId && s.elements[eid] && !s.elements[eid].source && !opDiagram.has(eid));
                      rest.forEach((eid, i) => {
                        const pos = { x: positie.x + (i % 4) * 240, y: positie.y + 180 + Math.floor(i / 4) * 150 };
                        // Een type dat een nieuw element voortbrengt (neerzettenAls) komt niet zelf.
                        if (zetNeerAls(diagram.id, s.elements[eid], pos)) return;
                        s.addElementToDiagram(diagram.id, eid, pos);
                        naTerugzetten(diagram.id, eid);
                      });
                      if (opDiagram.has(ref.elementId)) return;
                    }
                    if (ref?.profielId === id && isWerkproject(ref.projectId) && s.elements[ref.elementId]) {
                      const doelEl = nodeId ? s.elements[nodeId] : null;
                      const doelEt = doelEl ? elementTypesById[doelEl.elementType] : null;
                      // Een achtergrondkader zonder lidmaatschap (los kader,
                      // ArchiMate Grouping) geldt als lege ruimte: plaatsen
                      // zonder omhangen (gemeld 2026-10-09).
                      if (
                        !nodeId ||
                        ((doelEt?.containerVoor || doelEt?.achtergrond) && doelEl.id !== ref.elementId)
                      ) {
                        const el = s.elements[ref.elementId];
                        // Een onderdeeldefinitie e.d. (neerzettenAls): er komt een nieuw element.
                        const nieuwId = zetNeerAls(diagram.id, el, positie);
                        if (nieuwId) {
                          if (doelEt?.containerVoor) hangOmNaarContainer(useStore, nieuwId, doelEl.id);
                          selecteerVoorkomen(nieuwId, null);
                          return;
                        }
                        const et = elementTypesById[el.elementType];
                        const meerdereVoorkomens = staatMeerdereVoorkomensToe(descriptor, et);
                        s.addElementToDiagram(diagram.id, el.id, positie, { meerdereVoorkomens });
                        naTerugzetten(diagram.id, el.id);
                        if (doelEt?.containerVoor) hangOmNaarContainer(useStore, el.id, doelEl.id);
                        selecteerVoorkomen(el.id, null);
                        return;
                      }
                    }
                    // Cross-profiel drop (instantie-van-concept): het
                    // elementtype van de geraakte node beslist via zijn
                    // ontvangtDrop-hook (bv. levenslijn typeren).
                    const el = nodeId ? s.elements[nodeId] : null;
                    const et = el ? elementTypesById[el.elementType] : null;
                    if (el && et?.hooks?.ontvangtDrop) {
                      et.hooks.ontvangtDrop(el, ref, {
                        updateElement: s.updateElement,
                        positie,
                      });
                      return;
                    }
                    // Een element uit een andere taal (Mark 07-11): als verwijzing op dit diagram,
                    // getekend in de notatie van zijn eigen taal (diagramcore/model/vreemd.js).
                    // Ook met meer elementen tegelijk; een relatie zelf plaats je niet (die
                    // verschijnt zodra beide uiteinden er staan).
                    // Uit een gebruikt project (11-12): ook in de taal van dit diagram zelf.
                    const uitProject = ref?.projectId && !isWerkproject(ref.projectId) ? ref.projectId : null;
                    const ids = [ref.elementId, ...((ref.elementIds || []).filter((e) => e !== ref.elementId))];
                    // Een gepinde versie (fase 4) heeft eerst alleen een index: haal de gesleepte
                    // elementen op en plaats daarna (één verzoek voor de hele sleep).
                    if (uitProject && ref.profielId) {
                      const eerst = vreemdeBron(ref.profielId, uitProject);
                      if (eerst && ids.some((eid) => !eerst.elements[eid])) {
                        haalGebruikteElementen(uitProject, ids.map((eid) => ({ profielId: ref.profielId, elementId: eid }))).then(() => plaatsVreemd());
                        return;
                      }
                    }
                    plaatsVreemd();
                    function plaatsVreemd() {
                    const s = useStore.getState();
                    const bron = ref?.profielId && (uitProject || ref.profielId !== id) ? vreemdeBron(ref.profielId, uitProject) : null;
                    if (!bron) return;
                    const opDiagram = new Set((s.diagrams[diagram.id]?.nodes || []).map((n) => n.elementId));
                    let i = 0;
                    for (const eid of ids) {
                      const vel = bron.elements[eid];
                      if (!vel || (vel.source && vel.target)) continue;
                      const vid = vreemdeId(ref.profielId, eid, uitProject);
                      if (opDiagram.has(vid)) continue;
                      // Uit een gebruikt project in de taal van dit diagram: een type dat een nieuw
                      // element voortbrengt (neerzettenAls, bv. een onderdeeldefinitie uit de
                      // bibliotheek) komt niet zelf op het diagram.
                      if (uitProject && ref.profielId === id) {
                        const nieuwId = zetNeerAls(diagram.id, vel, i === 0 ? positie : { x: positie.x + ((i - 1) % 4) * 240, y: positie.y + 180 + Math.floor((i - 1) / 4) * 150 }, { elements: bron.elements, projectId: uitProject });
                        if (nieuwId) {
                          if (i === 0) selecteerVoorkomen(nieuwId, null);
                          i += 1;
                          continue;
                        }
                      }
                      const pos = i === 0 ? positie : { x: positie.x + ((i - 1) % 4) * 240, y: positie.y + 180 + Math.floor((i - 1) / 4) * 150 };
                      s.addElementToDiagram(diagram.id, vid, pos);
                      i += 1;
                    }
                    if (i && s.diagrams[diagram.id] && (useStore.getState().diagrams[diagram.id]?.nodes || []).some((n) => n.elementId === vreemdeId(ref.profielId, ref.elementId, uitProject))) {
                      selecteerVoorkomen(vreemdeId(ref.profielId, ref.elementId, uitProject), null);
                    }
                    }
                  }}
                  shapeSet={vindShapeSet(descriptor, diagram.shapeSetId ?? shapeSetId, diagram)}
                  bouwContextMenu={bouwContextMenu}
                  onViewport={(vp) => useStore.getState().updateDiagramViewport(diagram.id, vp)}
                />
              </Suspense>
              {/* De inhoud van een mark-teken: bij erboven hangen, vast na een klik (18-11). */}
              <MarksPopup profielId={id} descriptorId={descriptor.id} elements={elements} diagram={diagram} />
              {!wijzigbaar && <div className="studio-alleen-lezen" data-testid="alleen-lezen">{ALLEEN_LEZEN_TEKST}</div>}
              {aantalNodes === 0 && wijzigbaar && (
                <LegeCanvas
                  descriptor={descriptor}
                  diagramTerm={diagramTerm}
                  // Bij plaatsen met een klik kiest ook de knop in de hint het gereedschap (09-12).
                  plaatsNieuwElement={descriptor.plaatsen === "klik" ? (typeId) => setPlaatsGereedschap({ sleutel: typeId, typeId, begin: null }) : plaatsNieuwElement}
                  startActies={startActies}
                  useStore={useStore}
                />
              )}
              {wijzigbaar && taakbalken
                .filter((b) => voorkeuren[b.id]?.zichtbaar ?? true)
                .map((b) => (
                  <Taskbar
                    key={b.id}
                    balkId={b.id}
                    label={b.label || b.id}
                    acties={b.actieLijst}
                    positie={
                      (isAutoBalk(b.id) ? autoPos[b.id] : null) || voorkeuren[b.id]?.positie || { x: 12, y: 12 }
                    }
                    breedte={voorkeuren[b.id]?.breedte}
                    compact={compacteBalk}
                    onPositie={(p) => zetPositie(b.id, p)}
                    onBreedte={(breedte) => zetBreedte(b.id, breedte)}
                    tooltips={tooltipsAan}
                  />
                ))}
            </>
          ) : (
            <div style={{ padding: 24, color: "#64748b" }}>
              Geen diagram geselecteerd — kies of maak er een in het linkerpaneel.
            </div>
          )}
        </div>
        {onderPaneel && diagram && <OnderDock useStore={useStore} />}
      </div>
    );
  }

  /**
   * Onder-dock: een verstelbare, inklapbare strook onder de canvas voor het
   * activiteit-eigen `onderPaneel` (bv. het shape-set-matrixpaneel). Hoogte en
   * open/dicht blijven in localStorage per activiteit.
   */
  function OnderDock({ useStore }) {
    const hoogteSleutel = `${taakbalkSleutel}-onderdock-h`;
    const openSleutel = `${taakbalkSleutel}-onderdock-open`;
    const [hoogte, setHoogte] = useState(() => {
      const v = Number(window.localStorage.getItem(hoogteSleutel));
      return v >= 80 ? v : 240;
    });
    const [open, setOpen] = useState(() => window.localStorage.getItem(openSleutel) !== "0");
    const Component = onderPaneel.Component;
    const sleep = (e) => {
      e.preventDefault();
      const startY = e.clientY;
      const startH = hoogte;
      const beweeg = (ev) => {
        const nieuw = Math.max(80, Math.min(startH + (startY - ev.clientY), window.innerHeight - 200));
        setHoogte(nieuw);
      };
      const klaar = () => {
        window.removeEventListener("pointermove", beweeg);
        window.removeEventListener("pointerup", klaar);
        setHoogte((h) => {
          window.localStorage.setItem(hoogteSleutel, String(h));
          return h;
        });
      };
      window.addEventListener("pointermove", beweeg);
      window.addEventListener("pointerup", klaar);
    };
    const toggle = () => {
      setOpen((v) => {
        window.localStorage.setItem(openSleutel, v ? "0" : "1");
        return !v;
      });
    };
    return (
      <div
        className="dc-onderdock"
        style={{
          flexShrink: 0,
          borderTop: "1px solid var(--s-border, #cbd5e1)",
          display: "flex",
          flexDirection: "column",
          height: open ? hoogte : 30,
          background: "var(--s-panel, #fff)",
        }}
      >
        {open && (
          <div
            onPointerDown={sleep}
            title="Sleep om de hoogte aan te passen"
            style={{ height: 5, cursor: "ns-resize", flexShrink: 0, background: "transparent" }}
          />
        )}
        <div
          onClick={toggle}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "4px 10px",
            cursor: "pointer",
            fontSize: 12,
            fontWeight: 600,
            color: "var(--s-fg-muted, #64748b)",
            userSelect: "none",
            flexShrink: 0,
          }}
        >
          <span style={{ width: 10 }}>{open ? "▾" : "▸"}</span>
          <span>{onderPaneel.label}</span>
        </div>
        {open && (
          <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
            {/* Alleen-lezen (ontwerpRecht.js): alles zichtbaar, niets in te vullen. */}
            <fieldset className="studio-vast" disabled={!magTaalWijzigen(id)}><Component useStore={useStore} /></fieldset>
          </div>
        )}
      </div>
    );
  }

  /**
   * Een koppeling (kruisverband) die als lijn op dit diagram staat (koppellijnen.js): van → naar,
   * de soort, omdraaien, van dit diagram halen (verbergen) of de koppeling verwijderen (ook uit de
   * matrix). Mark 07-11, stap 2 van het koppeldiagram.
   */
  function KoppelingInspector({ linkId, diagramId, onKlaar }) {
    const link = useKruisStore((s) => s.links.find((l) => l.id === linkId));
    const soorten = useKoppelsoorten();
    if (isAfgeleideLink(linkId)) {
      // Afgeleid uit een eigenschap (15-11): hier niets te wijzigen.
      return (
        <div className="studio-inspector-pad dc-inspector" data-testid="koppeling-afgeleid">
          <h3>Koppeling (afgeleid)</h3>
          <div className="dc-inspector-type">
            Volgt uit een eigenschap van het element (bv. het type van een data-object). Wijzig of wis die eigenschap om de koppeling te veranderen.
          </div>
        </div>
      );
    }
    if (!link) {
      return <div className="studio-inspector-pad" style={{ color: "var(--s-fg-muted)" }}>Deze koppeling bestaat niet meer.</div>;
    }
    const naamVan = (ref) => {
      const p = getProfieltype(ref.profielId);
      const el = zoekUiteinde(p?.useStore?.getState().elements || {}, ref).element;
      return { naam: el?.naam || ref.elementId, taal: p?.label || ref.profielId, deel: deelTekst(el, ref.deel) };
    };
    const van = naamVan(link.omgekeerd ? link.kolom : link.rij);
    const naar = naamVan(link.omgekeerd ? link.rij : link.kolom);
    const kruis = useKruisStore.getState();
    return (
      <div className="studio-inspector-pad dc-inspector" data-testid="koppeling-inspector">
        <h3>Koppeling</h3>
        <div className="dc-inspector-type">Kruisverband tussen twee talen; staat ook in de matrix (Koppelingen).</div>
        <p data-testid="koppeling-uiteinden">
          <strong>{van.naam}</strong> <span style={{ color: "var(--s-fg-muted)" }}>({van.taal}){van.deel ? ` · ${van.deel}` : ""}</span>
          {" → "}
          <strong>{naar.naam}</strong> <span style={{ color: "var(--s-fg-muted)" }}>({naar.taal}){naar.deel ? ` · ${naar.deel}` : ""}</span>
        </p>
        <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0" }}>
          soort
          {/* Kies uit de lijst of typ een eigen soort (stereotype); vastgelegd bij Enter of verlaten. */}
          <input
            key={link.soort}
            defaultValue={link.soort}
            list="koppel-soorten"
            data-testid="koppeling-soort"
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v && v !== link.soort) kruis.zetSoort(link.rij, link.kolom, v);
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            style={{ flex: 1 }}
          />
          <datalist id="koppel-soorten">
            {soorten.map((t) => (
              <option key={t.soort} value={t.soort} />
            ))}
          </datalist>
        </label>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
          <button className="dc-mini-knop" onClick={() => kruis.draaiOm(link.id)}>Richting omdraaien</button>
          <button
            className="dc-mini-knop"
            onClick={() => {
              if (diagramId) useStore.getState().verbergConnectorOpDiagram(diagramId, `koppeling:${link.id}`);
              onKlaar();
            }}
          >
            Van diagram halen
          </button>
          <button
            className="dc-mini-knop is-gevaar"
            onClick={async () => {
              const ok = await vraagBevestiging({ titel: "Koppeling verwijderen", tekst: "Deze koppeling verwijderen? Ze verdwijnt ook uit de matrix.", bevestig: "Verwijder", gevaar: true });
              if (!ok) return;
              kruis.verwijderLink(link.id);
              onKlaar();
            }}
          >
            Verwijder koppeling
          </button>
        </div>
      </div>
    );
  }

  function Inspector() {
    const { selectieId, setSelectieId, selectieVoorkomenId } = useContext(Ctx);
    const relatiesPaneelOpen = useStudioStore((s) => s.relatiesPaneelOpen);
    const vreemdeSelStore = useVreemdeSelectie((s) => s.selectie);
    // Alleen in de LosElementInspector (element van een andere taal dan het actieve diagram).
    const vreemdeSel = useContext(LosGetoondContext) ? vreemdeSelStore : null;
    const element = useStore((s) => (selectieId ? s.elements[selectieId] : null));
    const actief = useStore((s) => s.actiefDiagramId);
    const elements = useStore((s) => s.elements);
    const diagrams = useStore((s) => s.diagrams);
    // Kiezer over alle profielen (verwijst naar, 20-10) en ↗ om het gekozen diagram te openen.
    // toonUuids: beheer-voorkeur (uuidZichtbaar.js); de inspector toont dan de uuid's.
    const toonUuids = useToonUuids();
    // Ook de diagrammen van gebruikte projecten (12-12); opnieuw zodra die geladen zijn.
    const gebruikteProjecten = useGebruikteProjecten((s) => s.projecten);
    const editorContext = React.useMemo(
      () => ({ elements, diagrams, profielId: id, alleDiagrammen: alleDiagrammen({ metGebruikt: true }), openDiagram: openVerwijzing, toonUuids,
        // Verbanden van een veld (17-12): altijd zichtbaar als ze er zijn, leggen via de details (⋯).
        veldExtra: (element, veld, open) => <VeldVerbanden profielId={id} element={element} veld={veld} open={open} /> }),
      [elements, diagrams, toonUuids, gebruikteProjecten]
    );

    // Kandidaten via de ReferenceResolvers van het profiel (plan §4.5b).
    const kandidatenVoor = useCallback(
      (referenceTypeIds) => {
        const resolvers = descriptor.referenceResolvers || {};
        return (referenceTypeIds || []).flatMap((rid) =>
          resolvers[rid] ? resolvers[rid]({ elements }) : []
        );
      },
      [elements]
    );

    if (isKoppelingId(selectieId)) {
      return <KoppelingInspector linkId={linkIdVan(selectieId)} diagramId={actief} onKlaar={() => setSelectieId(null)} />;
    }

    // Een element uit een gebruikt project (11-12): alleen-lezen, het staat in geen store hier.
    const uitGebruikt = ontleedVreemdeId(selectieId);
    if (uitGebruikt?.projectId) {
      return <GebruiktElementPaneel verwijzing={uitGebruikt} onVanDiagram={actief ? () => { useStore.getState().removeElementFromDiagram(actief, selectieId); setSelectieId(null); } : null} />;
    }

    if (!element) {
      return (
        <div className="studio-inspector-pad" style={{ color: "var(--s-fg-muted)", fontSize: 13 }}>
          Selecteer een element op het canvas om het te bewerken. Nieuwe elementen maak je met de
          &ldquo;Maken&rdquo;-taakbalk; verbindingen sleep je tussen de aansluitpunten (kies eventueel
          eerst een type in &ldquo;Verbinding&rdquo;).
          {/* Welke elementen naar dít diagram doorklikken (Mark, 20-10). */}
          {actief && <VerwezenDoorPaneel profielId={id} diagramId={actief} />}
        </div>
      );
    }

    const elementType = elementTypesById[element.elementType];
    // Getoond als verwijzing op een diagram van een andere taal (vreemdeSelectie.js): "Van diagram
    // halen" geldt dát diagram, en uit het model verwijderen kan hier niet.
    const alsVerwijzing = vreemdeSel && vreemdeSel.profielId === id && vreemdeSel.elementId === element.id ? vreemdeSel : null;
    return (
      <div className="studio-inspector-pad">
        {alsVerwijzing && (
          <div className="studio-inspector-verwijzing" data-testid="inspector-verwijzing">
            Staat als verwijzing op een diagram van {getProfieltype(alsVerwijzing.canvasProfielId)?.label || "een andere taal"}.
          </div>
        )}
        <fieldset className="studio-vast" disabled={!magTaalWijzigen(id)}>
        <ElementInspector
          element={element}
          elementType={elementType}
          fieldTypesById={fieldTypesById}
          kandidatenVoor={kandidatenVoor}
          editorContext={editorContext}
          bewerkbaar={magTaalWijzigen(id)}
          verwijderUitModelUit={alsVerwijzing ? `"${element.naam || element.id}" hoort bij ${descriptor.label || id}; op dit diagram staat alleen een verwijzing. Verwijderen uit het model doe je in een diagram van die taal of in de projectboom.` : null}
          onSelecteerElement={(eid) => setSelectieId(eid)}
          onUpdate={(patch) => {
            // Een naamwijziging loopt via hernoemElement (verwijzingen bij
            // naam volgen mee); lukt dat niet (leeg/gelijk), dan gewoon opslaan.
            const alleenNaam = patch.naam !== undefined && Object.keys(patch).length === 1;
            if (alleenNaam && hernoemElement(useStore, descriptor, element.id, patch.naam)) return;
            useStore.getState().updateElement(element.id, patch);
          }}
          onVerwijderVanDiagram={() => {
            if (alsVerwijzing) {
              alsVerwijzing.haalVanDiagram();
              setSelectieId(null);
              return;
            }
            if (actief) {
              // Een verbinding is geen node: verbergen op dit diagram (13-10).
              if (elementType?.isConnector) haalConnectorVanDiagram(actief, element.id);
              else useStore.getState().removeElementFromDiagram(actief, selectieVoorkomenId || element.id);
            }
            setSelectieId(null);
          }}
          onVerwijderUitModel={async () => {
            const ok = await vraagBevestiging({
              titel: "Uit het model verwijderen",
              tekst: `"${element.naam || element.id}" uit het hele model verwijderen?`,
              bevestig: "Verwijder",
              gevaar: true,
            });
            if (ok) {
              verwijderUitModel(element.id);
              menuBus.emit("studio:uit-model-verwijderd", { profielId: id, elementIds: [element.id] });
              setSelectieId(null);
            }
          }}
        />
        </fieldset>
        {/* Marks (18-11): aanwijzingen voor transformaties, los van het model. */}
        <MarksPaneel profielId={id} descriptorId={descriptor.id} element={element} />
        {!elementType?.isConnector && (
          <RelatiesPaneel
            relaties={relatiesVan(element.id, elements, diagrams[actief], elementTypesById)}
            open={relatiesPaneelOpen}
            onOpen={(v) => useStudioStore.getState().zetVoorkeur("relatiesPaneelOpen", v)}
            onSelecteer={(cid) => setSelectieId(cid)}
            onSelecteerAnder={(eid) => setSelectieId(eid)}
            onVerberg={(cid) => actief && haalConnectorVanDiagram(actief, cid)}
            onToon={(cid) => actief && useStore.getState().toonConnectorOpDiagram(actief, cid)}
            onVerwijder={async (cid) => {
              const c = elements[cid];
              const ok = await vraagBevestiging({
                titel: "Relatie uit het model verwijderen",
                tekst: `Deze relatie (${elementTypesById[c?.elementType]?.label || "relatie"}) uit het hele model verwijderen? Ctrl+Z maakt het ongedaan.`,
                bevestig: "Verwijder",
                gevaar: true,
              });
              if (ok) useStore.getState().deleteElement(cid);
            }}
          />
        )}
        {!elementType?.isConnector && <ElementVerbanden profielId={id} element={element} />}
        {/* Melding #5 (Hugo, 16-10): waar wordt dit element gebruikt? */}
        {!elementType?.isConnector && (
          <GebruikPaneel
            // Ook diagrammen van andere talen waar het als verwijzing staat (Mark 07-11).
            gebruik={gebruikInHetProject(id, element.id)}
            isActief={(d) =>
              alsVerwijzing ? d.profielId === alsVerwijzing.canvasProfielId && d.id === alsVerwijzing.diagramId : d.profielId === id && d.id === actief
            }
            onOpen={(did, d) => {
              const pid = d?.profielId || id;
              if (pid === id) useStore.getState().setActiefDiagram(did);
              else getProfieltype(pid)?.useStore?.getState().setActiefDiagram(did);
              menuBus.emit("studio:open-diagram", { profielId: pid, diagramId: did });
            }}
          />
        )}
      </div>
    );
  }

  /** Geen dubbele/voorloop-separators als koppeling-onderdelen ontbreken. */
  const schoonSeparators = (items) =>
    items.filter(
      (it, i, arr) => !(it.type === "separator" && (i === 0 || arr[i - 1]?.type === "separator"))
    );

  const menus = () => [
    // Eigen Bestand-menu (overschrijft de standaard op ankerplek "bestand",
    // zelfde patroon als umlActivity). Het 0.5-werkbestand is er altijd;
    // API/V3/profielformaat alleen per koppeling-onderdeel.
    {
      id: "bestand",
      label: "Bestand",
      items: schoonSeparators([
        ...(koppeling?.DialogenComponent
          ? [
              { id: `${menuPrefix}-api-laden`, label: "Laden vanaf API…", onClick: () => menuBus.emit(ev("api-laden")) },
              { id: `${menuPrefix}-api-publiceer`, label: "Publiceer naar API…", onClick: () => menuBus.emit(ev("api-publiceer")) },
              { type: "separator" },
            ]
          : []),
        ...(koppeling?.importBestand
          ? [
              {
                id: `${menuPrefix}-import-bestand`,
                label: koppeling.importBestand.label || "Importeer bestand…",
                onClick: () => menuBus.emit(ev("import-bestand")),
              },
            ]
          : []),
        ...(koppeling?.exportBestand
          ? [
              {
                id: `${menuPrefix}-export-bestand`,
                label: koppeling.exportBestand.label || "Exporteer bestand…",
                onClick: () => menuBus.emit(ev("export-bestand")),
              },
            ]
          : []),
        ...(koppeling?.importBestand || koppeling?.exportBestand ? [{ type: "separator" }] : []),
        ...(koppeling?.importeerV3
          ? [{ id: `${menuPrefix}-import-v3`, label: "Importeer V3 JSON…", onClick: () => menuBus.emit(ev("importeer-v3")) }]
          : []),
        ...(koppeling?.exporteerV3
          ? [{ id: `${menuPrefix}-export-v3`, label: "Exporteer V3 JSON…", onClick: () => menuBus.emit(ev("exporteer-v3")) }]
          : []),
        { type: "separator" },
        { id: `${menuPrefix}-import-05`, label: "Importeer 0.5-werkbestand…", onClick: () => menuBus.emit(ev("importeer-05")) },
        { id: `${menuPrefix}-export-05`, label: "Exporteer 0.5-werkbestand…", onClick: () => menuBus.emit(ev("exporteer-05")) },
        { type: "separator" },
        {
          id: "index",
          label: "Overzicht (index)…",
          onClick: () => {
            window.location.href = window.location.pathname.replace(/[^/]*$/, "") || "/";
          },
        },
        { id: "herlaad-pagina", label: "Pagina herladen", shortcut: "F5", onClick: () => window.location.reload() },
      ]),
    },
    {
      id: "bewerken",
      label: "Bewerken",
      items: [
        { id: `${menuPrefix}-undo`, label: "Ongedaan maken", shortcut: "Ctrl+Z", onClick: () => menuBus.emit(ev("undo")) },
        { id: `${menuPrefix}-redo`, label: "Opnieuw", shortcut: "Ctrl+Y", onClick: () => menuBus.emit(ev("redo")) },
      ],
    },
    {
      id: `${menuPrefix}-hoofdmenu`,
      label: menuLabel,
      items: [
        ...metOntwerpRecht(hoofdmenuExtra).map((actie) => ({
          id: `${menuPrefix}-${actie.id}`,
          label: actie.label,
          onClick: () => actie.run(useStore),
        })),
        // Handelingen van het diagramtype (M3 `DiagramType.acties`), op het open diagram.
        ...diagramHandelingen().map((actie) => ({
          id: `${menuPrefix}-handeling-${actie.id}`,
          label: actie.label || actie.id,
          ...(actie.shortcut ? { shortcut: toonBinding(actie.shortcut) } : {}),
          onClick: () => doeDiagramHandeling(actie.id),
        })),
        ...(hoofdmenuExtra.length || diagramHandelingen().length ? [{ type: "separator" }] : []),
        ...(magTaalWijzigen(id) ? [{ id: `${menuPrefix}-nieuw-diagram`, label: `Nieuw ${diagramTerm}…`, onClick: () => menuBus.emit(ev("nieuw-diagram")) }] : []),
        ...(koppeling?.herlaadUitModel
          ? [{ id: `${menuPrefix}-herlaad`, label: koppeling.herlaadLabel || "Herlaad uit UML-model…", onClick: () => menuBus.emit(ev("herlaad")) }]
          : []),
        ...(koppeling?.zetTerugNaarModel
          ? [{ id: `${menuPrefix}-zet-terug`, label: koppeling.zetTerugLabel || "Zet terug naar UML-model…", onClick: () => menuBus.emit(ev("zet-terug")) }]
          : []),
        { type: "separator" },
        ...(descriptor.layouts?.length
          ? [
              {
                id: `${menuPrefix}-auto`,
                label: "Auto-layout (heel diagram)",
                items: descriptor.layouts.map((l) => ({ id: `${menuPrefix}-auto-${l.id}`, label: l.label, onClick: () => menuBus.emit(ev("auto-layout"), { id: l.id, selectie: false }) })),
              },
              {
                id: `${menuPrefix}-auto-sel`,
                label: "Auto-layout (selectie)",
                items: descriptor.layouts.map((l) => ({ id: `${menuPrefix}-auto-sel-${l.id}`, label: l.label, onClick: () => menuBus.emit(ev("auto-layout"), { id: l.id, selectie: true }) })),
              },
            ]
          : []),
        { id: `${menuPrefix}-snap`, label: "Uitlijnen op raster", onClick: () => menuBus.emit(ev("layout"), "snap") },
        { id: `${menuPrefix}-normaliseer`, label: "Normaliseer relaties", onClick: () => menuBus.emit(ev("normaliseer")) },
        {
          id: `${menuPrefix}-uitlijnen`,
          label: "Uitlijnen (selectie)",
          items: [
            { id: `${menuPrefix}-align-left`, label: "Links", onClick: () => menuBus.emit(ev("layout"), "left") },
            { id: `${menuPrefix}-align-right`, label: "Rechts", onClick: () => menuBus.emit(ev("layout"), "right") },
            { id: `${menuPrefix}-align-top`, label: "Boven", onClick: () => menuBus.emit(ev("layout"), "top") },
            { id: `${menuPrefix}-align-bottom`, label: "Onder", onClick: () => menuBus.emit(ev("layout"), "bottom") },
            { type: "separator" },
            { id: `${menuPrefix}-align-ch`, label: "Verticaal centreren (boven elkaar)", shortcut: toonBinding(bindingVoor("uitlijnen:center-h")) || undefined, onClick: () => menuBus.emit(ev("layout"), "center-h") },
            { id: `${menuPrefix}-align-cv`, label: "Horizontaal centreren (naast elkaar)", shortcut: toonBinding(bindingVoor("uitlijnen:center-v")) || undefined, onClick: () => menuBus.emit(ev("layout"), "center-v") },
            { type: "separator" },
            { id: `${menuPrefix}-dist-h`, label: "Horizontaal verdelen", onClick: () => menuBus.emit(ev("layout"), "distribute-h") },
            { id: `${menuPrefix}-dist-v`, label: "Verticaal verdelen", onClick: () => menuBus.emit(ev("layout"), "distribute-v") },
          ],
        },

      ],
    },
    // Weergave-instellingen (taakbalken, shape-set, typering) vullen het
    // standaard Beeld-menu aan — daar zoekt iedereen ze.
    {
      id: "beeld",
      aanvullen: true,
      items: [
        // Compartimenten (attributen, operaties, velden) verbergen op dít
        // diagram — EA's "Hide attributes"; per voorkomen te overrulen via het
        // contextmenu (gedaante "kop"/"vol"). Bewaard op het diagram.
        ...(() => {
          const st = useStore.getState();
          const d = st.diagrams?.[st.actiefDiagramId];
          return d
            ? [
                {
                  id: `${menuPrefix}-verberg-compartimenten`,
                  label: "Compartimenten verbergen op dit diagram",
                  checked: !!d.verbergCompartimenten,
                  onClick: () => useStore.getState().updateDiagramStijl(d.id, { verbergCompartimenten: !d.verbergCompartimenten }),
                },
                // Zichtbaarheid (+ - # ~) tonen op dit diagram (Mark 07-12): EA's "Show Qualifiers
                // and Visibility Indicators" (HideQuals). Alleen voor talen met een zichtbaarheid op
                // hun velden (UML); voor een LGM laat je hem uit.
                ...((descriptor.fieldTypes || []).some((ft) => (ft.properties || []).some((p) => p.betekenis === "zichtbaarheid"))
                  ? [
                      {
                        id: `${menuPrefix}-toon-zichtbaarheid`,
                        label: "Zichtbaarheid tonen (+ - #)",
                        checked: !d.verbergZichtbaarheid,
                        onClick: () => useStore.getState().updateDiagramStijl(d.id, { verbergZichtbaarheid: !d.verbergZichtbaarheid }),
                      },
                    ]
                  : []),
                { type: "separator" },
              ]
            : [];
        })(),
        {
          id: `${menuPrefix}-taakbalken`,
          label: "Taakbalken",
          items: [
            ...(descriptor.taakbalken || []).map((b) => [b.id, b.label || b.id]),
            ["uitlijnen", "Uitlijnen"],
          ].map(([balkId, balkLabel]) => ({
            id: `${menuPrefix}-tb-${balkId}`,
            label: balkLabel,
            checked: taakbalkZichtbaar(balkId),
            onClick: () => menuBus.emit(ev("taakbalk-toggle"), balkId),
          })),
        },
        ...(descriptor.shapeSets?.length
          ? [
              {
                id: `${menuPrefix}-shapesets`,
                label: "Shape-set",
                items: [
                  { id: `${menuPrefix}-ss-standaard`, label: "Standaard", checked: !effectieveShapeSet(), onClick: () => menuBus.emit(ev("shape-set"), "") },
                  ...descriptor.shapeSets.map((set) => ({
                    id: `${menuPrefix}-ss-${set.id}`,
                    label: set.label || set.id,
                    checked: effectieveShapeSet() === set.id,
                    onClick: () => menuBus.emit(ev("shape-set"), set.id),
                  })),
                ],
              },
            ]
          : []),
        {
          id: `${menuPrefix}-typering`,
          label: "Typering",
          items: [
            ["geen", "Alleen vorm"],
            ["icoon", "Mini-icoon"],
            ["tekst", "Stereotype (tekst)"],
          ].map(([waarde, waardeLabel]) => ({
            id: `${menuPrefix}-typ-${waarde}`,
            label: waardeLabel,
            checked: leesTypering() === waarde,
            onClick: () => menuBus.emit(ev("typering"), waarde),
          })),
        },
        {
          id: `${menuPrefix}-taakbalk-compact`,
          label: "Compacte taakbalken",
          checked: leesCompact(),
          onClick: () => menuBus.emit(ev("taakbalk-compact"), !leesCompact()),
        },
        {
          id: `${menuPrefix}-taakbalk-rij`,
          label: "Taakbalken op een rij bovenin",
          onClick: () => menuBus.emit(ev("taakbalk-rij")),
        },
        {
          id: `${menuPrefix}-buitenlabels`,
          label: "Buitenlabels",
          items: [
            ["aan", "Namen bij kleine vormen tonen"],
            ["uit", "Verbergen"],
          ].map(([waarde, waardeLabel]) => ({
            id: `${menuPrefix}-bl-${waarde}`,
            label: waardeLabel,
            checked: leesLabels() === waarde,
            onClick: () => menuBus.emit(ev("buitenlabels"), waarde),
          })),
        },
        ...(() => {
          const s = useStore.getState();
          const actiefDiagram = s.diagrams[s.actiefDiagramId];
          const aantal = actiefDiagram?.verborgenConnectoren?.length || 0;
          return aantal
            ? [{
                id: `${menuPrefix}-toon-verborgen`,
                label: `Toon verborgen relaties (${aantal})`,
                onClick: () => {
                  s.toonVerborgenConnectoren(s.actiefDiagramId);
                  menuBus.emit("menu:ververs");
                },
              }]
            : [];
        })(),
      ],
    },
  ];

  // Fase 2: meld dit profiel bij het profieltype-register, zodat de
  // "Modelleren"-activiteit het in haar projectbrowser + tab-host kan tonen.
  // Zelfde store en componenten — de inhoud is identiek, hoe je hem ook opent.
  // Alleen modelleerprofielen; gereedschap (groep "beheer", zoals de
  // profiel-ontwerper) hoort niet in de projectbrowser.
  if (groep === "modelleren") {
    registreerProfieltype({
      id,
      label,
      icon,
      kleur,
      // Beschrijving van de taal (tooltip op het tabblad).
      omschrijving: previewTekst || null,
      useStore,
      descriptor,
      Provider,
      Main,
      Inspector,
      // De elementen-boom (zoekveld, hiërarchie, ＋ naar actief diagram).
      // Vereist de Provider van dit profiel als voorouder (context).
      ElementenBrowser,
      menus,
      menuPrefix,
      diagramTerm,
      // OperatieResolver-facet: operaties van een element in dit profiel.
      operatiesVan,
      // Projectboom (fase 0 "Linked data als M2", 06-11): elementen maken en nesten zonder diagram.
      maakElement,
      hangOmNaarContainer: (elementId, containerId) => hangOmNaarContainer(useStore, elementId, containerId),
      // Onder een ouder in de boom: lidmaatschap of insluitende relatie (bv. ENT ◆ GE).
      hangOmOnder: (elementId, ouderId) => hangOmOnderKern(useStore, elementTypesById, descriptor.hierarchie, elementId, ouderId),
    });
  }

  return {
    id,
    label,
    icon,
    groep,
    status,
    verborgenInBalk,
    standaardVerborgen,
    Provider,
    Sidebar,
    Main,
    Inspector,
    sidebarLabel: "Diagrammen",
    inspectorLabel: "Element",
    menus,
  };
}
