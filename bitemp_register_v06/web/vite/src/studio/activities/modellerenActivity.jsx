/**
 * modellerenActivity — "Modelleren": één ingang voor alle modelleerprofielen
 * (consolidatieplan fase 2, eerste trede richting de projectbrowser van
 * fase 3).
 *
 *  - Sidebar = projectbrowser v0: per profieltype een sectie met zijn
 *    diagrammen (uit de eigen profiel-store); klik = openen in een tab.
 *  - Main = tab-host: open diagrammen als tabs (profiel-icoon + accent-
 *    streepje in de profielkleur), daaronder de echte editor van het
 *    profiel — exact dezelfde Main-component en store als de losse
 *    profiel-activiteit, dus de inhoud is identiek hoe je hem ook opent.
 *  - Inspector en menubalk volgen het profiel van de actieve tab
 *    (menu's her-evalueren via menuBus "menu:ververs").
 *
 * Open tabs persisteren in localStorage ("studio-modelleren"); een tab
 * waarvan het diagram elders verwijderd is, sluit zichzelf.
 */
import React, { Fragment, useEffect, useState, useSyncExternalStore } from "react";
import { create } from "zustand";
import { menuBus } from "../menuBus";
import { registreerMeldContext } from "../meldContext.js";
import { zetUuidContext, planUuidAanvulling } from "../uuidAanvulling.js";
import { useBeheerZicht, zetBeheerZicht, zichtbareProfielen, aangebodenProfielen, metProfielkeuze, useProfielkeuze, useTalenInGebruik } from "../beheerZicht.js";
import { useMarksStore, marksVanProject, marksVoorWerkruimte, laadMarksUitWerkruimte, opEigenWijziging } from "../marksStore.js";
import { heeftMarks } from "../../marks/marks.js";
import { veldCompartimenten } from "../assistent/assistentKern.js";
import { vraagNaam, vraagBevestiging, vraagKeuze, toonMelding } from "../naamDialog.jsx";
import { normaliseerBewaarbeleid, BEWAARBELEIDEN, bewaarbeleidTekst } from "../simulatieBewaarbeleid.js";
import { ELEMENT_REF_MIME } from "../../diagramcore/canvas/externDrop.js";
import { LosGetoondContext } from "../vreemdeSelectie.js";
import { gebruikInHetProject } from "../gebruikInProject.js";
import { vreemdeId } from "../../diagramcore/model/vreemd.js";
import useStudioStore from "../useStudioStore";
import { useKruisStore } from "./koppelingenActivity.jsx";
import TransformatiePaneel, { useTransformStore } from "./TransformatiePaneel.jsx";
import ProjectServerDialoog, { useProjectServerStore } from "./ProjectServerDialoog.jsx";
import VerschilMetMainDialoog, { useVerschilMetMainStore } from "../takken/VerschilMetMainDialoog.jsx";
import GebruiktDiagramVenster from "../gebruikt/GebruiktDiagramVenster.jsx";
import { herkomstRegel, isBranch, projectKop } from "../takken/herkomst.js";
import { bestaandeBranch, standaardBranchNaam, waaromGeenBranch } from "../takken/branchMaken.js";
import { magTaalWijzigen } from "../ontwerpRecht.js";
import { koppelStore, zonderVastleggen, rebaseStand, herschikOpVolgorde, structuurNet, STRUCTUUR_OPS, STRUCTUUR_VELDEN, isStil, genesteUndoPauze } from "../sync/operaties.js";
import { structuurStempels, heeftStempels, zonderBewerkers } from "../sync/stempels.js";
import StempelRegels from "../../diagramcore/inspector/StempelRegels.jsx";
import { volgDiagram, bouwHierarchie } from "../boomRegels.js";
import { mappenInZicht, inZicht } from "../boomZicht.js";
import { brengVersieUitActie, toonCentraleVersiesActie, toonVersieGraafActie } from "./centraalActies.jsx";
import VersieGraafDialoog from "./VersieGraafDialoog.jsx";
import { legKlantAanpassingVastActie, toonKlantAanpassingenActie } from "./klantActies.jsx";
import { overzichtPerGroep } from "../profielGroepen.js";
import { waaromNietOnder, boomRelatieVoor, boomRelatiesVan, REDEN_NIET_OMHANGEN } from "../../diagramcore/model/omhangen.js";
import VerwezenDoorPaneel from "../VerwezenDoorPaneel.jsx";
import { startBeeldWachter } from "../gedeeldeBeelden.js";
import { gebruikVan } from "../../diagramcore/model/gebruik.js";
import { useOutboxStore } from "../sync/outbox.js";
import { heeftDiepeLink, neemDiepeLink, zoekDoel, zetWachtendeFocus } from "../diepeLink.js";
import { diagramHeeftOnverzonden } from "../sync/onverzonden.js";
import { zonderWeesPlaatsingen, mappenMetBeschrijving, volgendeMapVolgorde } from "../sync/structuurKern.js";
import { configureerWerkruimte, werkruimteGewijzigd, haalWerkruimteOp as haalWerkruimteVanServer, nieuwste as nieuwsteWerkruimte } from "../sync/werkruimte.js";
import { registerBouwenBeschikbaar, bouwRegister } from "../registerBouwen.js";
import { configureer as configureerVerzender, verzend, haalBinnen, startPoll, stopPoll, startKanaal, stopKanaal, useSyncStore, aanwezigSamengevat } from "../sync/verzender.js";
import {
  PROJECT_FORMAAT,
  PROJECT_FORMAAT_VERSIE,
  STANDAARD_PROJECTNAAM,
  nieuwProjectId,
  normaliseerProjectData,
  bestandsstamVoor,
  haalProjectOp,
  lijstProjecten,
  afsplitsen,
  maakProjectAan,
  slaProjectOp,
  haalStudioInstellingenOp,
  eaImportRepos,
  eaImportBestanden,
  eaImportPakketten,
  startEaImport,
  eaImportTaak,
  opCentraleAls,
  zetCentraalBepaler,
  zetStudioTeOudMelder,
  studioTeOudVoorCentrale,
} from "./projectSync.js";
import { centraleToegang } from "../sync/centrale.js";
import { versieVan, noteerProfielVersies, beoordeelProfielVersies, profielVersieMelding } from "../../diagramcore/types/profielVersie.js";
import { opslagRuimte, sleutelIn, neemtOudeOver, zetOpslagRuimte, markeerLaatsteProject } from "../../diagramcore/model/opslagRuimte.js";
import { LS_PROJECT, noteerWerkkopie, ruimOudeWerkkopieenOp } from "../werkkopie.js";
import { zetKlembord, leesKlembord, uitAnderProject, zetKlembordProject, vervangIds, vervangIdsInElement, verzamelInhoud, bereidPlakVoor, plakSamenvatting } from "../klembord.js";
import { IconModelleren } from "../icons";
import {
  getProfieltypen,
  getProfieltype,
  abonneerOpProfieltypen,
  profieltypenVersie,
  effectieveStijl,
} from "../profieltypeRegistry";
import ProfielIcoon from "../ProfielIcoon.jsx";
import { TypeIcoon } from "../../diagramcore/shapes/typeIconen.jsx";
import { hernoemElement } from "../../diagramcore/model/hernoemen.js";
import { importeerQeaInProject } from "../../diagramprofielen/ea/importQeaProject.js";
import { plaatsEaInProjectboomPlan } from "../../diagramprofielen/ea/eaProjectboom.js";
import { importeerV3InProject } from "./v3ImportProject.js";
import { weergaveNaam } from "../../diagramcore/model/weergaveNaam.js";
import { zetWerkprojectBron, zetWerkprojectOpServerBron } from "../projectContext.js";
import { houdGebruiktBij, beheerGebruikteProjecten, gebruiktOverzicht, zetWerkstores } from "../gebruikt/gebruiktActies.js";
import { GebruikteProjectenSectie } from "../gebruikt/GebruikteProjectenSectie.jsx";
import { zetToolVersie, noteerGebruikt, soortVan, vergelijkGebruikt, gebruiktMelding, geladen, beschrijf, afhankelijkVan, SOORT_MODEL } from "../projectGebruik.js";
import { inEenUndoStap } from "../../diagramcore/model/createDiagramStore.js";

// "Uit de code" = deze Studio-versie (projectGebruik.js; release en de centrale projecten gaan samen).
zetToolVersie(typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "dev");

const ELEMENTEN_HOOGTE_SLEUTEL = "studio05-project-elementen-hoogte";
function leesElementenHoogte() {
  try {
    const v = Number(window.localStorage.getItem(ELEMENTEN_HOOGTE_SLEUTEL));
    return v > 40 ? v : 260;
  } catch {
    return 260;
  }
}
function bewaarElementenHoogte(h) {
  try {
    window.localStorage.setItem(ELEMENTEN_HOOGTE_SLEUTEL, String(Math.round(h)));
  } catch {
    /* opslag uit */
  }
}

// Drag-and-drop MIME-types in de projectboom.
// PLAATSING draagt een plaatsing-sleutel (diagram- of element-regel die al
// in de boom staat); MAP draagt een map-id; ELEMENT is de bestaande sleep
// uit de 0.5-ElementenBrowser ({elementId}).
const PLAATSING_MIME = "text/studio-diagram";
const MAP_MIME = "text/studio-map";
const ELEMENT_MIME = "application/studio05-element";
/**
 * Een element uit de boom zelf (ook een kind zonder eigen plaatsing), om het onder een ander
 * element te hangen of in een map te zetten (fase 0 "Linked data als M2", 06-11).
 */
const BOOM_ELEMENT_MIME = "application/x-studio-boomelement";

/** Plaatsing-sleutels: diagram = "profielId::diagramId", element = "el::profielId::elementId". */
const elementKey = (profielId, elementId) => `el::${profielId}::${elementId}`;

const isElementKey = (key) => key.startsWith("el::");

// ── Tab-store (shell-state, los van de profiel-stores) ──────────────
// Twee lagen in localStorage (2026-10-07, "werkruimte"):
//  - `studio-modelleren`: de project-laag (mappen, plaatsing, projectidentiteit);
//    gedeeld, gaat als operaties/snapshot naar de server;
//  - `studio-werkruimte:<projectId>`: de werkruimte-laag (open tabs, actieve tab,
//    open/dicht mappen) — van jou, per project; wisselen van project bewaart hem.
// Apparaat-instellingen (paneelbreedtes, taakbalken) staan in studio-shell e.d.
//
// Werkkopie per project (TAB-1, 11-11): de project-laag staat onder
// `studio-project::<projectId>`, en een tab onthoudt zelf welk project hij open heeft
// (diagramcore/model/opslagRuimte.js). `studio-modelleren` is de oude, gedeelde sleutel: die
// wordt alleen nog gelezen, door het project dat erin stond, en niet meer geschreven.
const LS_KEY = "studio-modelleren";
const werkruimteSleutel = (projectId) => `studio-werkruimte:${projectId}`;

function leesOpslag() {
  try {
    const eigen = localStorage.getItem(sleutelIn(LS_PROJECT));
    if (eigen) return JSON.parse(eigen);
    if (neemtOudeOver()) {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) return JSON.parse(raw);
    }
  } catch { /* ignore */ }
  return {};
}

/** Werkruimte van een project; `bestaat` = er is al iets bewaard; `bijgewerkt` = ISO (LWW met de server). */
function leesWerkruimte(projectId) {
  try {
    const raw = projectId ? localStorage.getItem(werkruimteSleutel(projectId)) : null;
    if (raw) {
      const d = JSON.parse(raw);
      return { bestaat: true, tabs: d.tabs || [], actieveTab: d.actieveTab || null, mapOpen: d.mapOpen || {}, mijnBundels: d.bundels || [], bijgewerkt: d.bijgewerkt || null };
    }
  } catch { /* ignore */ }
  return { bestaat: false, tabs: [], actieveTab: null, mapOpen: {}, mijnBundels: [], bijgewerkt: null };
}

// Wat de werkruimte-sleutel het laatst bevatte, om alleen echte wijzigingen
// een nieuw tijdstip (en een PUT naar de server) te geven.
let _werkruimteLaatst = "";

function schrijfOpslag(state) {
  try {
    // Onder de sleutel van het project zelf: een tab schrijft nooit in andermans werkkopie.
    if (state.project?.id) noteerWerkkopie(state.project);
    markeerLaatsteProject();
    localStorage.setItem(
      sleutelIn(LS_PROJECT, state.project?.id || opslagRuimte()),
      JSON.stringify({
        mappen: state.mappen,
        plaatsing: state.plaatsing,
        bundels: state.bundels,
        gebruikt: state.gebruikt,
        simulatie: state.simulatie,
        project: state.project,
      })
    );
    if (state.project?.id) {
      // `marks`: wat van de gebruiker is (eigen lagen, welke lagen meedoen); alleen als er iets is.
      const eigenMarks = marksVoorWerkruimte();
      const inhoud = { tabs: state.tabs, actieveTab: state.actieveTab, mapOpen: state.mapOpen, bundels: state.mijnBundels || [], ...(eigenMarks ? { marks: eigenMarks } : {}) };
      const tekst = JSON.stringify(inhoud);
      const sleutel = werkruimteSleutel(state.project.id);
      if (tekst !== _werkruimteLaatst) {
        _werkruimteLaatst = tekst;
        const bijgewerkt = new Date().toISOString();
        localStorage.setItem(sleutel, JSON.stringify({ ...inhoud, bijgewerkt }));
        // Naar de server (als het project daar staat), met debounce — zie sync/werkruimte.js.
        werkruimteGewijzigd(state.project.id, inhoud, bijgewerkt);
      }
    }
  } catch { /* ignore */ }
}

/**
 * Werkruimte van de server overnemen als die nieuwer is dan de lokale (bv. op
 * een andere computer verder). Tabs alleen als profiel + diagram bestaan.
 */
async function haalWerkruimteBinnen() {
  const s = useModellerenStore.getState();
  const projectId = s.project.id;
  const server = await haalWerkruimteVanServer(projectId);
  if (!server) return false;
  if (useModellerenStore.getState().project.id !== projectId) return false; // intussen gewisseld
  const lokaal = leesWerkruimte(projectId);
  if (lokaal.bestaat && nieuwsteWerkruimte(lokaal, server) === "lokaal") return false;
  const inhoud = server.inhoud || {};
  const tabs = (inhoud.tabs || []).filter((t) => {
    const p = getProfieltype(t.profielId);
    return p && !!p.useStore.getState().diagrams[t.diagramId];
  });
  const actieveTab = tabs.some((t) => t.id === inhoud.actieveTab) ? inhoud.actieveTab : tabs[0]?.id || null;
  // Overnemen zonder nieuwe PUT: wat we schrijven is precies wat de server heeft.
  const mijnBundels = Array.isArray(inhoud.bundels) ? inhoud.bundels : [];
  // De eigen marks van de server overnemen (vóór het vastleggen van "laatst", zodat het geen PUT geeft).
  laadMarksUitWerkruimte(inhoud.marks || null);
  const eigenMarks = marksVoorWerkruimte();
  const overgenomen = { tabs, actieveTab, mapOpen: inhoud.mapOpen || {}, bundels: mijnBundels, ...(eigenMarks ? { marks: eigenMarks } : {}) };
  _werkruimteLaatst = JSON.stringify(overgenomen);
  try {
    localStorage.setItem(werkruimteSleutel(projectId), JSON.stringify({ ...overgenomen, bijgewerkt: server.bijgewerkt }));
  } catch { /* ignore */ }
  useModellerenStore.setState({ tabs, actieveTab, mapOpen: inhoud.mapOpen || {}, mijnBundels });
  if (actieveTab) useModellerenStore.getState().activeer(actieveTab);
  menuBus.emit("menu:ververs");
  return true;
}

// Een wijziging in de eigen marks (eigen laag, welke lagen meedoen) schrijft de werkruimte weg.
opEigenWijziging(() => schrijfOpslag(useModellerenStore.getState()));

const tabId = (profielId, diagramId) => `${profielId}::${diagramId}`;

/** Plaatsing-sleutel van de enkelvoudige boomselectie (diagram of element), of null. */
const selectieSleutel = (s) =>
  s.diagramSelectie
    ? tabId(s.diagramSelectie.profielId, s.diagramSelectie.diagramId)
    : s.elementSelectie
      ? elementKey(s.elementSelectie.profielId, s.elementSelectie.elementId)
      : null;

/**
 * Sleutels van alle boomregels in dezelfde lijst (map-inhoud of profielsectie,
 * `data-lijst`) in schermvolgorde — voor Shift+klik (bereik). De DOM is hier de
 * eenvoudigste waarheid: de volgorde is precies wat de gebruiker ziet.
 */
function rijenInLijst(el) {
  const lijst = el.closest?.("[data-lijst]");
  const rijen = lijst ? [...lijst.querySelectorAll("[data-sleutel]")] : [el];
  return rijen.map((x) => x.dataset.sleutel).filter(Boolean);
}

const opgeslagen = leesOpslag();
// Zonder bewaarde projectlaag: een leeg project op het id van deze tab (de modelstores zijn
// al onder dat id gemaakt).
const projectBegin = opgeslagen.project?.id
  ? { serverVersie: null, ...opgeslagen.project }
  : { id: opslagRuimte() || nieuwProjectId(), naam: STANDAARD_PROJECTNAAM, serverVersie: null };
// Werkkopieën die lang niet zijn aangeraakt mogen weg (studio/werkkopie.js); na het opstarten.
if (typeof window !== "undefined") setTimeout(() => ruimOudeWerkkopieenOp(opslagRuimte()), 15_000);
// Een nieuwe tab opent het project van de tab die je het laatst gebruikte (focus), of bewerkte.
if (typeof window !== "undefined") {
  window.addEventListener("focus", () => markeerLaatsteProject());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") markeerLaatsteProject(); });
}
// Werkruimte van dit project; een oude `studio-modelleren` met tabs erin
// (vóór 2026-10-07) wordt eenmalig als werkruimte overgenomen.
const werkruimteBegin = (() => {
  const wr = leesWerkruimte(projectBegin.id);
  if (wr.bestaat || !opgeslagen.tabs) return wr;
  return { bestaat: false, tabs: opgeslagen.tabs || [], actieveTab: opgeslagen.actieveTab || null, mapOpen: opgeslagen.mapOpen || {}, mijnBundels: [] };
})();

// ── Undo/redo voor de projectstructuur (mappen + plaatsingen) ───────
// Eigen stapel, los van de model-undo per profiel: Ctrl+Z met de focus in
// de boom draait boom-acties terug (map verslept, plaatsing, hernoemen, …),
// Ctrl+Z op de canvas blijft de model-undo van het profiel.
const _structuurVerleden = [];
const _structuurToekomst = [];
const structuurFoto = (s) => ({ mappen: s.mappen, plaatsing: s.plaatsing });
// Tijdens het toepassen van een operatie van een ander (projectsync) hoort
// de wijziging niet in de eigen undo-stapel.
let _structuurUndoUit = false;
/** Vastleggen vóór een structuur-wijziging (wist de redo-stapel). */
const legStructuurVast = (s) => {
  if (_structuurUndoUit) return;
  _structuurVerleden.push(structuurFoto(s));
  if (_structuurVerleden.length > 60) _structuurVerleden.shift();
  _structuurToekomst.length = 0;
};

let _mapTeller = 0;
/** Nieuw map-id: uniek ook binnen dezelfde milliseconde. */
/**
 * Open/dicht van een map: wat de gebruiker koos, anders de standaard: open
 * tot twee niveaus diep, dieper dicht (een EA-import maakt honderden geneste
 * mappen; alles open tekende bij de Zandbak 100.000 DOM-knopen, 10-10).
 */
const standaardMapOpen = (diepte) => diepte < 2;
function mapDiepte(mappen, id) {
  let d = 0;
  for (let c = mappen[id]; c?.ouderId && d < 64; c = mappen[c.ouderId]) d++;
  return d;
}
function isMapOpen(s, id) {
  return s.mapOpen?.[id] ?? standaardMapOpen(mapDiepte(s.mappen || {}, id));
}

const nieuwMapId = () => `map_${Date.now()}_${(_mapTeller += 1)}`;
/** Nieuw bundel-id (diagrambundels, 06-11). */
const nieuwBundelId = () => `bundel_${Date.now()}_${(_mapTeller += 1)}`;

export const useModellerenStore = create((set, get) => ({
  /** @type {{id:string, profielId:string, diagramId:string}[]} — werkruimte-laag */
  tabs: werkruimteBegin.tabs,
  /** id van de actieve tab, of null — werkruimte-laag */
  actieveTab: werkruimteBegin.actieveTab,

  // ── Diagrambundels (Mark, 06-11) ──────────────────────────────────
  // Een bundel is een benoemde set diagrammen (de open tabs op een moment). Van jou in je
  // werkruimte (`mijnBundels`, lijst), of gedeeld in het project (`bundels`, id → bundel;
  // gaat als patchStructuur via het vangnet naar de anderen). Openen vóegt de tabs toe.
  /** @type {{id:string, naam:string, tabs:{profielId:string, diagramId:string}[]}[]} — werkruimte-laag */
  mijnBundels: werkruimteBegin.mijnBundels || [],
  /** @type {Record<string, {id:string, naam:string, tabs:{profielId:string, diagramId:string}[], volgorde:number}>} — project-laag */
  bundels: opgeslagen.bundels || {},
  // Gebruikte projecten (10-12, plan "Gebruikte projecten"): andere projecten waarnaar dit project
  // verwijst, by reference. Hier staat alleen de regel (id, naam, versie); de inhoud laadt
  // `studio/gebruikt/gebruikteProjectenStore.js`. Project-laag, gaat mee als patchStructuur.
  /** @type {Record<string, {id:string, naam:string, versie?:string, concept?:boolean, bron?:string}>} */
  gebruikt: opgeslagen.gebruikt || {},
  // Bewaarbeleid van simulatieruns (13-12, plan "Simulaties bewaren in het register" stap 1a):
  // {bewaarbeleid, bewaarAantal} of null (= alles). In het werkbestand `project.simulatie`; hier bij
  // de structuur, zodat het met de projectsync meegaat (patchStructuur) en een snapshot van een
  // andere tab het niet terugzet. Zie studio/simulatieBewaarbeleid.js.
  simulatie: normaliseerBewaarbeleid(opgeslagen.simulatie),
  /** Zet het bewaarbeleid van het project (null of "alles" = alle runs bewaren). */
  zetSimulatieBewaarbeleid: (inst) =>
    set((s) => {
      const simulatie = normaliseerBewaarbeleid(inst);
      schrijfOpslag({ ...s, simulatie });
      return { simulatie };
    }),
  /** Een project gaan gebruiken, of zijn regel bijwerken. */
  zetGebruiktProject: (regel) =>
    set((s) => {
      if (!regel?.id) return {};
      const gebruikt = { ...s.gebruikt, [regel.id]: { ...regel } };
      schrijfOpslag({ ...s, gebruikt });
      return { gebruikt };
    }),
  /** Een project niet meer gebruiken. Verwijzingen ernaar blijven staan en lossen niet meer op. */
  wisGebruiktProject: (id) =>
    set((s) => {
      if (!s.gebruikt[id]) return {};
      const gebruikt = { ...s.gebruikt };
      delete gebruikt[id];
      schrijfOpslag({ ...s, gebruikt });
      return { gebruikt };
    }),

  /** De open tabs als nieuwe eigen bundel. Geeft het id, of null zonder tabs. */
  bewaarBundel: (naam) => {
    const s = get();
    if (!s.tabs.length) return null;
    const id = nieuwBundelId();
    const bundel = { id, naam, tabs: s.tabs.map(({ profielId, diagramId }) => ({ profielId, diagramId })) };
    set((st) => {
      const next = { ...st, mijnBundels: [...st.mijnBundels, bundel] };
      schrijfOpslag(next);
      return { mijnBundels: next.mijnBundels };
    });
    return id;
  },

  /** Open de diagrammen van een bundel erbij (bestaande tabs blijven); de eerste wordt actief. */
  openBundel: (bundel) => {
    const bestaand = (bundel?.tabs || []).filter((t) => !!getProfieltype(t.profielId)?.useStore.getState().diagrams[t.diagramId]);
    if (!bestaand.length) return 0;
    set((s) => {
      const open = new Set(s.tabs.map((t) => t.id));
      const erbij = bestaand.map((t) => ({ id: tabId(t.profielId, t.diagramId), profielId: t.profielId, diagramId: t.diagramId })).filter((t) => !open.has(t.id));
      const tabs = [...s.tabs, ...erbij];
      const next = { ...s, tabs };
      schrijfOpslag(next);
      return { tabs };
    });
    get().activeer(tabId(bestaand[0].profielId, bestaand[0].diagramId));
    return bestaand.length;
  },

  /** Wijzig een bundel (naam en/of tabs); `gedeeld` = de bundel van het project. */
  wijzigBundel: (id, patch, gedeeld = false) =>
    set((s) => {
      if (gedeeld) {
        if (!s.bundels[id]) return {};
        const bundels = { ...s.bundels, [id]: { ...s.bundels[id], ...patch } };
        schrijfOpslag({ ...s, bundels });
        return { bundels };
      }
      const mijnBundels = s.mijnBundels.map((b) => (b.id === id ? { ...b, ...patch } : b));
      schrijfOpslag({ ...s, mijnBundels });
      return { mijnBundels };
    }),

  verwijderBundel: (id, gedeeld = false) =>
    set((s) => {
      if (gedeeld) {
        if (!s.bundels[id]) return {};
        const bundels = { ...s.bundels };
        delete bundels[id];
        schrijfOpslag({ ...s, bundels });
        return { bundels };
      }
      const mijnBundels = s.mijnBundels.filter((b) => b.id !== id);
      schrijfOpslag({ ...s, mijnBundels });
      return { mijnBundels };
    }),

  /** Deel een eigen bundel: een kopie in het project (de eigen blijft). Geeft het nieuwe id. */
  deelBundel: (id) => {
    const b = get().mijnBundels.find((x) => x.id === id);
    if (!b) return null;
    const nieuw = nieuwBundelId();
    set((s) => {
      const bundels = { ...s.bundels, [nieuw]: { id: nieuw, naam: b.naam, tabs: b.tabs.map((t) => ({ ...t })), volgorde: Date.now() } };
      schrijfOpslag({ ...s, bundels });
      return { bundels };
    });
    return nieuw;
  },

  /** Een gedeelde bundel als eigen kopie (om zelf aan te passen). */
  kopieerBundel: (id) => {
    const b = get().bundels[id];
    if (!b) return null;
    const nieuw = nieuwBundelId();
    set((s) => {
      const mijnBundels = [...s.mijnBundels, { id: nieuw, naam: b.naam, tabs: b.tabs.map((t) => ({ ...t })) }];
      schrijfOpslag({ ...s, mijnBundels });
      return { mijnBundels };
    });
    return nieuw;
  },

  /**
   * Identiteit van het project in deze browser (plan 2026-10-07 Projectsync):
   * `id` (UUID, ook de sleutel op de server), `naam`, en `serverVersie` = de
   * versie die we het laatst met de server hebben uitgewisseld (null = alleen
   * lokaal). Een bestaande browser zonder project krijgt er hier één.
   */
  project: projectBegin,

  /**
   * Werk project-identiteit bij (naam, serverVersie, laatsteVolgnummer, liveSync,
   * of alles bij ophalen/nieuw). Een ander id = projectwissel: de werkruimte
   * (tabs, open mappen) van dat project komt mee uit zijn eigen sleutel.
   */
  zetProject: (patch) =>
    set((s) => {
      const project = { ...s.project, ...patch };
      const wissel = patch.id && patch.id !== s.project.id;
      // Ander project: de tab en al zijn bewaarde stores verhuizen naar de werkkopie van dát
      // project (TAB-1). De werkkopie van het vorige project blijft staan.
      if (wissel) zetOpslagRuimte(project.id);
      const wr = wissel ? leesWerkruimte(project.id) : null;
      const next = wissel
        ? { ...s, project, tabs: wr.tabs, actieveTab: wr.actieveTab, mapOpen: wr.mapOpen, mijnBundels: wr.mijnBundels, mapSelectie: null, diagramSelectie: null, elementSelectie: null, multiSelectie: [] }
        : { ...s, project };
      schrijfOpslag(next);
      menuBus.emit("menu:ververs");
      return wissel ? { project, tabs: next.tabs, actieveTab: next.actieveTab, mapOpen: next.mapOpen, mijnBundels: next.mijnBundels, mapSelectie: null, diagramSelectie: null, elementSelectie: null, multiSelectie: [] } : { project };
    }),

  openTab: (profielId, diagramId) => {
    const id = tabId(profielId, diagramId);
    set((s) => {
      const tabs = s.tabs.some((t) => t.id === id)
        ? s.tabs
        : [...s.tabs, { id, profielId, diagramId }];
      const next = { ...s, tabs, actieveTab: id };
      schrijfOpslag(next);
      // Een diagram openen haalt de focus van een eventueel geselecteerde
      // map of diagram-eigenschap — de inspector toont dan weer het profiel.
      return { tabs, actieveTab: id, mapSelectie: null, diagramSelectie: null, elementSelectie: null };
    });
    get().activeer(id);
  },

  /** Maak de tab actief én zet het diagram actief in zijn profiel-store. */
  activeer: (id) => {
    const tab = get().tabs.find((t) => t.id === id);
    // Profielwissel op komst? Laat de vertrekkende klassieke editor zijn
    // actieve document eerst bewaren (de editor leeft nog tot de remount).
    const vorige = get().tabs.find((t) => t.id === get().actieveTab);
    if (vorige && tab && vorige.profielId !== tab.profielId) {
      getProfieltype(vorige.profielId)?.useStore.getState().bewaarActieveInhoud?.();
    }
    set((s) => {
      const next = { ...s, actieveTab: id };
      schrijfOpslag(next);
      return { actieveTab: id };
    });
    if (tab) {
      const profiel = getProfieltype(tab.profielId);
      if (profiel && profiel.useStore.getState().actiefDiagramId !== tab.diagramId) {
        profiel.useStore.getState().setActiefDiagram(tab.diagramId);
      }
    }
    // De menubalk volgt het profiel van de actieve tab.
    menuBus.emit("menu:ververs");
  },

  /**
   * Zet een tab op een andere plek (slepen in de tabbalk, Mark 06-11). `naar` is de index in
   * de lijst zónder de verplaatste tab. De volgorde hoort bij de werkruimte en gaat mee naar
   * de server.
   */
  verplaatsTab: (id, naar) =>
    set((s) => {
      const tab = s.tabs.find((t) => t.id === id);
      if (!tab) return {};
      const rest = s.tabs.filter((t) => t.id !== id);
      const plek = Math.max(0, Math.min(naar, rest.length));
      const tabs = [...rest.slice(0, plek), tab, ...rest.slice(plek)];
      if (tabs.every((t, i) => t === s.tabs[i])) return {};
      const next = { ...s, tabs };
      schrijfOpslag(next);
      return { tabs };
    }),

  /**
   * Sluit meerdere tabs tegelijk (rechtsklik op een tab: andere, links, rechts, alle; Mark
   * 06-11). Blijft de actieve tab niet over, dan wordt de dichtstbijzijnde overgebleven tab
   * actief.
   */
  sluitTabs: (ids) => {
    const weg = new Set(ids);
    set((s) => {
      if (!s.tabs.some((t) => weg.has(t.id))) return {};
      const tabs = s.tabs.filter((t) => !weg.has(t.id));
      let actieveTab = s.actieveTab;
      if (weg.has(actieveTab)) {
        const idx = s.tabs.findIndex((t) => t.id === actieveTab);
        const na = s.tabs.slice(idx + 1).find((t) => !weg.has(t.id));
        const voor = s.tabs.slice(0, idx).reverse().find((t) => !weg.has(t.id));
        actieveTab = (na || voor)?.id || null;
      }
      const next = { ...s, tabs, actieveTab };
      schrijfOpslag(next);
      return { tabs, actieveTab };
    });
    const actief = get().actieveTab;
    if (actief) get().activeer(actief);
    else menuBus.emit("menu:ververs");
  },

  sluitTab: (id) =>
    set((s) => {
      const idx = s.tabs.findIndex((t) => t.id === id);
      const tabs = s.tabs.filter((t) => t.id !== id);
      let actieveTab = s.actieveTab;
      if (actieveTab === id) {
        const buur = tabs[Math.min(idx, tabs.length - 1)];
        actieveTab = buur ? buur.id : null;
      }
      const next = { ...s, tabs, actieveTab };
      schrijfOpslag(next);
      menuBus.emit("menu:ververs");
      return { tabs, actieveTab };
    }),

  // ── Projectstructuur (fase 3 v0): vrije mappen, Sparx-principe ────
  // De boom is van de gebruiker: mappen mogen vrij nesten en diagrammen
  // van álle profieltypen door elkaar bevatten. Wat nergens geplaatst is
  // staat in de root van de boom (16-11; was "Niet ingedeeld").
  /** @type {Record<string,{id:string,naam:string,ouderId:string|null}>} */
  mappen: mappenMetBeschrijving(opgeslagen.mappen) || {},
  /** open/dicht per map (default open) — werkruimte-laag */
  mapOpen: werkruimteBegin.mapOpen,
  /** { [tabId(profielId,diagramId)]: mapId } — plaatsing van diagrammen */
  plaatsing: opgeslagen.plaatsing || {},

  nieuweMap: (naam, ouderId = null, mapId = null) => {
    // `mapId` komt mee als de operatie van een ander wordt toegepast
    // (projectsync): dezelfde map, hetzelfde id, op elke client.
    // Uniek ook binnen dezelfde milliseconde (twee mappen in één batch kregen
    // hetzelfde id en de tweede overschreef de eerste — 2026-10-07).
    const id = mapId || nieuwMapId();
    set((s) => {
      legStructuurVast(s);
      // volgorde = handmatige sortering per niveau; nieuw komt achteraan.
      // Uit de stand, niet de klok: elke client komt zo op dezelfde volgorde (10-11).
      const mappen = { ...s.mappen, [id]: { id, naam, ouderId, volgorde: volgendeMapVolgorde(s.mappen) } };
      const next = { ...s, mappen };
      schrijfOpslag(next);
      return { mappen };
    });
    return id;
  },

  /**
   * Meerdere mappen in één stap (één structuur-undo, één keer bewaren, één
   * render) — een EA-import van de Zandbak maakt er 1.860; los kostte dat
   * tientallen seconden (10-10). `mapId` mag meekomen (projectsync: dezelfde
   * ids op elke client); anders wordt hij hier gemaakt. Geeft de ids terug.
   * Een ouder mag in dezelfde lijst zitten (eerder in de volgorde).
   * @param {{naam:string, ouderId?:string|null, mapId?:string}[]} lijst
   * @returns {string[]}
   */
  nieuweMappen: (lijst) => {
    const ids = (lijst || []).map((m) => m.mapId || nieuwMapId());
    if (!ids.length) return ids;
    set((s) => {
      legStructuurVast(s);
      const mappen = { ...s.mappen };
      const basis = volgendeMapVolgorde(mappen);
      (lijst || []).forEach((m, i) => {
        mappen[ids[i]] = { id: ids[i], naam: m.naam, ouderId: m.ouderId || null, volgorde: basis + i };
      });
      const next = { ...s, mappen };
      schrijfOpslag(next);
      return { mappen };
    });
    return ids;
  },

  /** Schuif een map één plek omhoog/omlaag tussen zijn broertjes. */
  schuifMap: (id, richting) =>
    set((s) => {
      const m = s.mappen[id];
      if (!m) return {};
      const broers = Object.values(s.mappen)
        .filter((x) => (x.ouderId || null) === (m.ouderId || null))
        .sort((a, b) => (a.volgorde || 0) - (b.volgorde || 0));
      const idx = broers.findIndex((x) => x.id === id);
      const buurIdx = idx + (richting === "omhoog" ? -1 : 1);
      const buur = broers[buurIdx];
      if (!buur) return {};
      legStructuurVast(s);
      const mappen = {
        ...s.mappen,
        [id]: { ...m, volgorde: buur.volgorde || 0 },
        [buur.id]: { ...buur, volgorde: m.volgorde || 0 },
      };
      const next = { ...s, mappen };
      schrijfOpslag(next);
      return { mappen };
    }),

  hernoemMap: (id, naam) =>
    set((s) => {
      const m = s.mappen[id];
      if (!m || m.naam === naam) return {};
      legStructuurVast(s);
      const mappen = { ...s.mappen, [id]: { ...m, naam } };
      const next = { ...s, mappen };
      schrijfOpslag(next);
      return { mappen };
    }),

  /** Eigenschap van een map (kleur van het map-icoon). */
  /**
   * Beschrijving van een map (vrije tekst, Markdown). Wordt in gegenereerde
   * documenten de tekst onder de kop van die map (docs/DOCUMENTEN.md).
   */
  zetMapBeschrijving: (id, beschrijving) =>
    set((s) => {
      const m = s.mappen[id];
      if (!m || (m.beschrijving || "") === (beschrijving || "")) return {};
      legStructuurVast(s);
      const { omschrijving: _oud, ...rest } = m;
      const mappen = { ...s.mappen, [id]: { ...rest, beschrijving: beschrijving || undefined } };
      const next = { ...s, mappen };
      schrijfOpslag(next);
      return { mappen };
    }),
  /** Oude naam (sync-operaties in bestaande serverlogs): zelfde als zetMapBeschrijving. */
  zetMapOmschrijving: (id, tekst) => get().zetMapBeschrijving(id, tekst),

  zetMapKleur: (id, kleur) =>
    set((s) => {
      const m = s.mappen[id];
      if (!m) return {};
      legStructuurVast(s);
      const mappen = { ...s.mappen, [id]: { ...m, kleur: kleur || undefined } };
      const next = { ...s, mappen };
      schrijfOpslag(next);
      return { mappen };
    }),

  /** Geselecteerde map (voor het eigenschappen-paneel), of null. */
  mapSelectie: null,
  selecteerMap: (id) => set({ mapSelectie: id, diagramSelectie: null, elementSelectie: null }),

  /** Geselecteerd diagram (eigenschappen-paneel): {profielId, diagramId}|null. */
  diagramSelectie: null,
  selecteerDiagram: (profielId, diagramId) =>
    set({
      diagramSelectie: profielId ? { profielId, diagramId } : null,
      mapSelectie: null,
      elementSelectie: null,
      ankerSleutel: profielId ? tabId(profielId, diagramId) : null,
    }),

  /**
   * Geselecteerde elementregel in de boom: {profielId, elementId}|null. Nodig
   * voor "nog eens klikken of F2 = hernoemen" op elementen (de inspector
   * volgt het element al via de profiel-store, dit is alleen de boomselectie).
   */
  elementSelectie: null,
  selecteerElement: (profielId, elementId) =>
    set({
      elementSelectie: profielId ? { profielId, elementId } : null,
      mapSelectie: null,
      diagramSelectie: null,
      ankerSleutel: profielId ? elementKey(profielId, elementId) : null,
    }),

  /**
   * Hernoem-verzoek voor een boomregel (F2 op de selectie): "map:<id>",
   * "diag:<tabId>" of "el:<profielId>::<elementId>". De regel die hem herkent
   * zet zijn invoerveld aan en wist het verzoek weer.
   */
  hernoemDoel: null,
  vraagHernoem: (sleutel) => set({ hernoemDoel: sleutel }),

  /** Ctrl-klik multiselect in de boom: set van plaatsing-sleutels. */
  multiSelectie: [],
  /** Anker voor Shift+klik: de laatst (enkel- of Ctrl-)geklikte regel. */
  ankerSleutel: null,
  toggleMulti: (key) =>
    set((s) => {
      // Explorer-gedrag: de eerste Ctrl+klik neemt de al geselecteerde regel
      // mee, anders sleept die ene straks niet mee met de bundel.
      let basis = s.multiSelectie;
      if (!basis.length) {
        const huidig = selectieSleutel(s);
        if (huidig && huidig !== key) basis = [huidig];
      }
      return {
        ankerSleutel: key,
        multiSelectie: basis.includes(key) ? basis.filter((k) => k !== key) : [...basis, key],
      };
    }),
  /** Shift+klik: alles tussen het anker en `key` binnen dezelfde lijst (`rijen`). */
  selecteerBereik: (key, rijen) =>
    set((s) => {
      const kandidaat = s.ankerSleutel || selectieSleutel(s);
      const anker = kandidaat && rijen.includes(kandidaat) ? kandidaat : key;
      const a = rijen.indexOf(anker);
      const b = rijen.indexOf(key);
      if (a < 0 || b < 0) return { multiSelectie: [key], ankerSleutel: key };
      return { multiSelectie: rijen.slice(Math.min(a, b), Math.max(a, b) + 1), ankerSleutel: anker };
    }),
  wisMulti: () => set((s) => (s.multiSelectie.length ? { multiSelectie: [] } : {})),

  /** Kort oplichtende boomregel ("Zoek in projectboom"). */
  flitsSleutel: null,
  /**
   * Elementen die hun kinderen moeten tonen (elementKey → tijdstempel), zodat
   * "Zoek in projectboom" een kind onder een domein/entiteit kan bereiken. De
   * tijdstempel laat een tweede zoekactie de rij opnieuw openklappen.
   */
  boomUitklap: {},
  /** Klap een element in de boom open (na het maken of erin hangen van een kind). */
  zetBoomUitklap: (elKey) => set((s) => ({ boomUitklap: { ...s.boomUitklap, [elKey]: Date.now() } })),
  flits: (sleutel) => {
    set({ flitsSleutel: sleutel });
    setTimeout(() => {
      if (useModellerenStore.getState().flitsSleutel === sleutel) {
        useModellerenStore.setState({ flitsSleutel: null });
      }
    }, 1800);
  },

  /** Verwijder een map; submappen en plaatsingen vallen naar de ouder. */
  verwijderMap: (id) =>
    set((s) => {
      const weg = s.mappen[id];
      if (!weg) return {};
      legStructuurVast(s);
      if (s.mapSelectie === id) queueMicrotask(() => useModellerenStore.setState({ mapSelectie: null }));
      const mappen = {};
      for (const [k, m] of Object.entries(s.mappen)) {
        if (k === id) continue;
        mappen[k] = m.ouderId === id ? { ...m, ouderId: weg.ouderId } : m;
      }
      const plaatsing = {};
      for (const [k, mapId] of Object.entries(s.plaatsing)) {
        const nieuw = mapId === id ? weg.ouderId : mapId;
        if (nieuw) plaatsing[k] = nieuw;
      }
      const next = { ...s, mappen, plaatsing };
      schrijfOpslag(next);
      return { mappen, plaatsing };
    }),

  toggleMap: (id) =>
    set((s) => {
      const mapOpen = { ...s.mapOpen, [id]: !isMapOpen(s, id) };
      const next = { ...s, mapOpen };
      schrijfOpslag(next);
      return { mapOpen };
    }),

  /**
   * Zet een map met al zijn submappen open of dicht ("Alles openen" / "Alles sluiten" in het
   * rechtsklikmenu van een map, Mark 09-12). Elke map krijgt een eigen stand, zodat de
   * standaard per diepte (standaardMapOpen) er niet meer doorheen komt.
   */
  zetMapMetSubmappenOpen: (id, open) =>
    set((s) => {
      if (!s.mappen[id]) return {};
      const mapOpen = { ...s.mapOpen };
      for (const mapId of nazatenVan(s.mappen, id)) mapOpen[mapId] = open;
      const next = { ...s, mapOpen };
      schrijfOpslag(next);
      return { mapOpen };
    }),

  /** Alle mappen van het project open of dicht (contextmenu op de kop "Mappen", Mark 17-12). */
  zetAlleMappenOpen: (open) =>
    set((s) => {
      const mapOpen = Object.fromEntries(Object.keys(s.mappen).map((id) => [id, open]));
      schrijfOpslag({ ...s, mapOpen });
      return { mapOpen };
    }),

  /** Hang een map om (ouderId null = naar de wortel). Weigert cycli. */
  verplaatsMap: (id, ouderId) =>
    set((s) => {
      if (id === ouderId) return {};
      const m = s.mappen[id];
      if (!m) return {};
      // Cyclus-check: het doel mag geen nazaat van de gesleepte map zijn.
      let cursor = ouderId;
      while (cursor) {
        if (cursor === id) return {};
        cursor = s.mappen[cursor]?.ouderId || null;
      }
      // Van niveau gewisseld → achteraan in de nieuwe ouder.
      legStructuurVast(s);
      const mappen = { ...s.mappen, [id]: { ...m, ouderId: ouderId || null, volgorde: volgendeMapVolgorde(s.mappen) } };
      const next = { ...s, mappen };
      schrijfOpslag(next);
      return { mappen };
    }),

  /** Plaats (of ont-plaats met mapId null) een diagram in een map. */
  plaatsDiagram: (key, mapId) => get().plaatsMeerdere([key], mapId),

  /**
   * Verplaats een geplaatste regel (diagram/element) één plek omhoog of
   * omlaag binnen zijn map. De sleutelvolgorde van `plaatsing` ís de
   * volgorde in de boom (JSON bewaart die), dus wisselen = sleutels
   * herschikken. Eén structuur-undo-stap.
   */
  schuifPlaatsing: (key, richting) =>
    set((s) => {
      const mapId = s.plaatsing[key];
      if (!mapId) return {};
      const sleutels = Object.keys(s.plaatsing);
      const broers = sleutels.filter((k) => s.plaatsing[k] === mapId);
      const idx = broers.indexOf(key);
      const buur = broers[idx + (richting === "omhoog" ? -1 : 1)];
      if (!buur) return {};
      legStructuurVast(s);
      const volgorde = sleutels.slice();
      const a = volgorde.indexOf(key);
      const b = volgorde.indexOf(buur);
      [volgorde[a], volgorde[b]] = [volgorde[b], volgorde[a]];
      const plaatsing = {};
      for (const k of volgorde) plaatsing[k] = s.plaatsing[k];
      const next = { ...s, plaatsing };
      schrijfOpslag(next);
      return { plaatsing };
    }),

  /**
   * Plaats meerdere sleutels (diagrammen/elementen) tegelijk in een map —
   * één structuur-undo-stap voor de hele bundel (bv. "alle 13 actoren naar
   * map Actoren"), in plaats van één stap per regel.
   */
  plaatsMeerdere: (keys, mapId) =>
    set((s) => {
      const doel = mapId || null;
      const teDoen = keys.filter((key) => (s.plaatsing[key] || null) !== doel);
      if (!teDoen.length) return {};
      legStructuurVast(s);
      const plaatsing = { ...s.plaatsing };
      for (const key of teDoen) {
        if (doel) plaatsing[key] = doel;
        else delete plaatsing[key];
      }
      const next = { ...s, plaatsing };
      schrijfOpslag(next);
      return { plaatsing };
    }),

  /**
   * Plaatsingen voor meerdere mappen in één stap: { mapId: keys[] } — zelfde
   * semantiek als plaatsMeerdere, maar één undo-stap en één keer bewaren.
   * @param {Record<string, string[]>} keysPerMap
   */
  plaatsPerMap: (keysPerMap) =>
    set((s) => {
      const plaatsing = { ...s.plaatsing };
      let veranderd = false;
      for (const [mapId, keys] of Object.entries(keysPerMap || {})) {
        const doel = mapId && mapId !== "null" ? mapId : null;
        for (const key of keys || []) {
          if ((plaatsing[key] || null) === doel) continue;
          if (doel) plaatsing[key] = doel;
          else delete plaatsing[key];
          veranderd = true;
        }
      }
      if (!veranderd) return {};
      legStructuurVast(s);
      const next = { ...s, plaatsing };
      schrijfOpslag(next);
      return { plaatsing };
    }),

  /**
   * Patch-operatie (projectsync-vangnet): mappen/plaatsingen van een ander
   * upserten of wissen. Buiten de structuur-undo (die staat dan uit).
   */
  patchStructuur: ({ zetMappen = {}, wisMappen = [], zetPlaatsing = {}, wisPlaatsing = [], volgordePlaatsing = null, zetBundels = null, wisBundels = null, zetGebruikt = null, wisGebruikt = null, zetSimulatie } = {}) =>
    set((s) => {
      // Bewaarbeleid van simulaties (13-12): `undefined` = niet aangeraakt, null = alles.
      if (zetSimulatie !== undefined) {
        const simulatie = normaliseerBewaarbeleid(zetSimulatie);
        s = { ...s, simulatie };
        const alleenSimulatie = !zetGebruikt && !wisGebruikt && !zetBundels && !wisBundels && !Object.keys(zetMappen).length && !wisMappen.length && !Object.keys(zetPlaatsing).length && !wisPlaatsing.length && !volgordePlaatsing;
        if (alleenSimulatie) {
          schrijfOpslag(s);
          return { simulatie };
        }
      }
      // Gebruikte projecten: zoals de bundels geen boomstap, dus buiten de structuur-undo.
      if (zetGebruikt || wisGebruikt) {
        const gebruikt = { ...s.gebruikt, ...(zetGebruikt || {}) };
        for (const id of wisGebruikt || []) delete gebruikt[id];
        s = { ...s, gebruikt };
        const alleenGebruikt = !zetBundels && !wisBundels && !Object.keys(zetMappen).length && !wisMappen.length && !Object.keys(zetPlaatsing).length && !wisPlaatsing.length && !volgordePlaatsing;
        if (alleenGebruikt) {
          schrijfOpslag(s);
          return { gebruikt, simulatie: s.simulatie };
        }
      }
      // Gedeelde diagrambundels: geen boomstap, dus niet in de structuur-undo.
      if (zetBundels || wisBundels) {
        const bundels = { ...s.bundels, ...(zetBundels || {}) };
        for (const id of wisBundels || []) delete bundels[id];
        const alleenBundels = !Object.keys(zetMappen).length && !wisMappen.length && !Object.keys(zetPlaatsing).length && !wisPlaatsing.length && !volgordePlaatsing;
        if (alleenBundels) {
          schrijfOpslag({ ...s, bundels });
          return { bundels, gebruikt: s.gebruikt, simulatie: s.simulatie };
        }
        s = { ...s, bundels };
      }
      legStructuurVast(s);
      const mappen = { ...s.mappen, ...mappenMetBeschrijving(zetMappen) };
      for (const id of wisMappen) delete mappen[id];
      let plaatsing = { ...s.plaatsing, ...zetPlaatsing };
      for (const key of wisPlaatsing) delete plaatsing[key];
      // Volgorde in de boom = sleutelvolgorde: herschik naar de gegeven lijst,
      // onbekende sleutels (nog niet bij de ander) blijven achteraan.
      plaatsing = herschikOpVolgorde(plaatsing, volgordePlaatsing);
      const next = { ...s, mappen, plaatsing };
      schrijfOpslag(next);
      return { mappen, plaatsing, bundels: s.bundels, gebruikt: s.gebruikt, simulatie: s.simulatie };
    }),

  /** Vervang de projectstructuur (project-werkbestand-import). */
  laadStructuur: ({ mappen, plaatsing, bundels, gebruikt, simulatie, tabs, actieveTab }) =>
    set((s) => {
      legStructuurVast(s);
      const next = {
        ...s,
        mappen: mappenMetBeschrijving(mappen) || {},
        plaatsing: plaatsing || {},
        bundels: bundels || {},
        gebruikt: gebruikt || {},
        simulatie: normaliseerBewaarbeleid(simulatie),
        tabs: tabs || [],
        actieveTab: actieveTab || null,
        mapSelectie: null,
        diagramSelectie: null,
        multiSelectie: [],
      };
      schrijfOpslag(next);
      menuBus.emit("menu:ververs");
      return next;
    }),

  /** Ctrl+Z / Ctrl+Y op de boom: structuur-undo/redo (mappen + plaatsing). */
  structuurUndo: () =>
    set((s) => {
      const vorige = _structuurVerleden.pop();
      if (!vorige) return {};
      _structuurToekomst.push(structuurFoto(s));
      const next = { ...s, ...vorige };
      schrijfOpslag(next);
      return vorige;
    }),
  structuurRedo: () =>
    set((s) => {
      const volgende = _structuurToekomst.pop();
      if (!volgende) return {};
      _structuurVerleden.push(structuurFoto(s));
      const next = { ...s, ...volgende };
      schrijfOpslag(next);
      return volgende;
    }),
}));

// ── Melden (plan docs/plans/meldingen/) ─────────────────────────────
// Pad in de projectboom (map/map/naam) en het stabiele id gaan mee met een melding.
function meldPad(mapId, naam) {
  const { mappen, plaatsing } = useModellerenStore.getState();
  const delen = [];
  for (let id = mapId, i = 0; id && i < 50; id = ouderVanBoomId(mappen, plaatsing, id), i++) delen.unshift(boomOuderNaam(mappen, id));
  if (naam) delen.push(naam);
  return delen.join("/");
}
/** Rechtsklik-items "Melden over dit item…" voor een boomregel. */
function meldItems(context) {
  return [
    { sep: true },
    { label: "Melden over dit item…", onClick: () => menuBus.emit("help:melden", { context }) },
    { label: "Melden met schermafbeelding…", onClick: () => menuBus.emit("help:melden-kader", { context }) },
  ];
}
// Altijd mee: het project, de open tab, en wat er geselecteerd is.
registreerMeldContext("modelleren", () => {
  const s = useModellerenStore.getState();
  const tab = s.tabs.find((t) => t.id === s.actieveTab);
  const uit = { projectid: s.project?.id, activiteit: tab ? `modelleren / ${tab.profielId}` : undefined };
  if (s.elementSelectie) {
    const { profielId, elementId } = s.elementSelectie;
    const el = getProfieltype(profielId)?.useStore?.getState?.().elements?.[elementId];
    uit.onderwerpid = `${profielId}/${elementId}`;
    uit.pad = meldPad(s.plaatsing[elementKey(profielId, elementId)], el?.naam || elementId);
  } else if (s.diagramSelectie) {
    const { profielId, diagramId } = s.diagramSelectie;
    const d = getProfieltype(profielId)?.useStore?.getState?.().diagrams?.[diagramId];
    uit.onderwerpid = `${profielId}/${diagramId}`;
    uit.pad = meldPad(s.plaatsing[tabId(profielId, diagramId)], d?.naam || diagramId);
  } else if (s.mapSelectie) {
    uit.onderwerpid = `map/${s.mapSelectie}`;
    uit.pad = meldPad(s.mapSelectie);
  }
  return uit;
});

// Projectformaat 4 (15-11): de uuid-aanvulling werkt in het open project. Stam = MAIN van een
// branch (zelfde afgeleide uuid's), anders het project zelf; met alleen leesrecht niets aanvullen.
const uuidContextVan = (p) => ({ stam: p?.herkomst?.ouderProject || p?.id || null, magSchrijven: p?.recht !== "lezen" });
zetUuidContext(uuidContextVan(useModellerenStore.getState().project));
useModellerenStore.subscribe((s, vorige) => {
  if (s.project !== vorige.project) zetUuidContext(uuidContextVan(s.project));
});

// Projectsync (plan 2026-10-07, stap 2): structuuracties als operaties; de
// structuur-undo/redo en laadStructuur vangt het diff-vangnet.
koppelStore("structuur", useModellerenStore, {
  ops: STRUCTUUR_OPS,
  velden: STRUCTUUR_VELDEN,
  net: structuurNet,
  // Stempels op mappen (12-12-2026): naam, beschrijving en wat erin staat.
  stempel: structuurStempels,
  // Genest (12-12-2026): hervatten zet terug wat er was (een stempel binnen een gepauzeerde stap).
  undoPauze: genesteUndoPauze(
    () => !_structuurUndoUit,
    (aan) => {
      _structuurUndoUit = aan;
    }
  ),
  // Een eigen Ctrl+Z mag andermans map/plaatsing niet terugdraaien: verwerk
  // de remote wijziging in elke bewaarde stand (zie pasOperatieToe).
  naRemote: (voor, na) => {
    // Alleen wat de structuur-undo bewaart (structuurFoto); gedeelde bundels zitten er niet in.
    const rb = (stand) => rebaseStand(stand, voor, na, ["mappen", "plaatsing"]);
    _structuurVerleden.splice(0, _structuurVerleden.length, ..._structuurVerleden.map(rb));
    _structuurToekomst.splice(0, _structuurToekomst.length, ..._structuurToekomst.map(rb));
  },
});

// Gedragsverwijzing (gedragsdiagram-primitief §3.2): dubbelklik op bv. een
// submachine state of call-activity opent het gekoppelde diagram. De canvas-
// activiteit emit "studio:open-diagram"; hier (module-niveau, dus altijd
// actief) vertalen we dat naar een tab in de Modelleren-host. Buiten de host
// zet de activiteit zelf al het actieve diagram; de tab staat dan alvast
// klaar voor wie naar Modelleren wisselt.
menuBus.on("studio:open-diagram", ({ profielId, diagramId } = {}) => {
  if (!profielId || !diagramId) return;
  useModellerenStore.getState().openTab(profielId, diagramId);
});

/** Studio-instellingen van de instantie, eenmalig opgehaald (gedeeld door alle Providers). */
let _studioInstellingen = null;
function studioInstellingen() {
  if (!_studioInstellingen) {
    _studioInstellingen = haalStudioInstellingenOp().catch(() => null);
  }
  return _studioInstellingen;
}

/** Actieve tab + bijbehorend profieltype (of nulls). */
function actieveTabInfo() {
  const s = useModellerenStore.getState();
  const tab = s.tabs.find((t) => t.id === s.actieveTab) || null;
  return { tab, profiel: tab ? getProfieltype(tab.profielId) || null : null };
}

// ── Sidebar: projectbrowser — vrije mappen + "Niet ingedeeld" ───────

/**
 * Eén diagram-regel; overal dezelfde. Klikmodel (sessiebesluit 2026-07-12):
 * klik = eigenschappen in de inspector, dubbelklik = openen (tab) — zoals
 * in Sparx EA. Rechtsklik biedt beide expliciet.
 */
/**
 * Klik op een al geselecteerde regel = hernoemen (Verkenner-gedrag; zo
 * werkte het ook in de oude IDE), met uitstel zodat een dubbelklik (openen)
 * hem nog kan afbreken.
 */
function useKlikHernoem(start) {
  const timer = React.useRef(null);
  const annuleer = () => {
    clearTimeout(timer.current);
    timer.current = null;
  };
  const plan = () => {
    annuleer();
    timer.current = setTimeout(() => {
      timer.current = null;
      start();
    }, 320);
  };
  return { plan, annuleer };
}

/**
 * Na Enter/Escape in een naamveld de toetsenbordfocus teruggeven aan de
 * boom (het dichtstbijzijnde focusbare blok), zodat een volgende F2 landt.
 * Niet bij blur: dan klikte de gebruiker bewust ergens anders.
 */
function focusTerug(e) {
  const blok = e.currentTarget.closest("[tabindex]");
  if (blok) setTimeout(() => blok.focus(), 0);
}

/** Reageert op een F2-hernoemverzoek uit de sidebar (store.hernoemDoel). */
function useHernoemDoel(sleutel, start) {
  const hernoemDoel = useModellerenStore((s) => s.hernoemDoel);
  useEffect(() => {
    if (hernoemDoel && hernoemDoel === sleutel) {
      start();
      useModellerenStore.getState().vraagHernoem(null);
    }
  }, [hernoemDoel, sleutel]); // eslint-disable-line react-hooks/exhaustive-deps
}

function DiagramRegel({ profiel, diagram, inMap = false, metIcoon = inMap }) {
  const actieveTab = useModellerenStore((s) => s.actieveTab);
  const openTab = useModellerenStore((s) => s.openTab);
  const plaatsDiagram = useModellerenStore((s) => s.plaatsDiagram);
  const id = tabId(profiel.id, diagram.id);
  const stijl = effectieveStijl(profiel);
  const selecteerDiagram = useModellerenStore((s) => s.selecteerDiagram);
  const toggleMulti = useModellerenStore((s) => s.toggleMulti);
  const wisMulti = useModellerenStore((s) => s.wisMulti);
  const inMulti = useModellerenStore((s) => s.multiSelectie.includes(id));
  // "Geselecteerd" (eigenschappen in de inspector) is iets anders dan
  // "open als tab" — de open tab krijgt een subtiel accentstreepje, de
  // selectie de blauwe rij.
  const isSelectie = useModellerenStore(
    (s) =>
      !!s.diagramSelectie &&
      s.diagramSelectie.profielId === profiel.id &&
      s.diagramSelectie.diagramId === diagram.id
  );
  // "Zoek in projectboom" voor een diagram (Mark, 20-10): de regel licht op en scrolt in beeld.
  const flitst = useModellerenStore((s) => s.flitsSleutel === "diag:" + id);
  const diagRef = React.useRef(null);
  useEffect(() => {
    if (flitst) diagRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [flitst]);
  const verplaats = (mapId) =>
    meeTeNemen(id).forEach((k) => {
      if (mapId || !isElementKey(k)) plaatsDiagram(k, mapId);
    });
  // Inline hernoemen: F2 (via hernoemDoel), klik op de al geselecteerde
  // regel, of het contextmenu — geen prompt-popup meer.
  const [bewerk, setBewerk] = React.useState(false);
  useHernoemDoel("diag:" + id, () => setBewerk(true));
  const klikHernoem = useKlikHernoem(() => setBewerk(true));
  const commitNaam = (naam) => {
    setBewerk(false);
    const schoon = (naam || "").trim();
    if (schoon && schoon !== diagram.naam) profiel.useStore.getState().renameDiagram(diagram.id, schoon);
  };
  const ctx = (e) =>
    openCtxMenu(e, [
      { label: "Openen", onClick: () => openTab(profiel.id, diagram.id) },
      { label: "Eigenschappen", onClick: () => selecteerDiagram(profiel.id, diagram.id) },
      { label: "Hernoemen", onClick: () => setBewerk(true) },
      // Mark, 06-11: kopiëren, en elders plakken via "Plak diagram ▸" op een map of package.
      { label: "Kopieer diagram", onClick: () => kopieerDiagram(profiel, diagram.id) },
      ...(inMap
        ? [
            { label: "Omhoog", onClick: () => useModellerenStore.getState().schuifPlaatsing(id, "omhoog") },
            { label: "Omlaag", onClick: () => useModellerenStore.getState().schuifPlaatsing(id, "omlaag") },
          ]
        : []),
      {
        label: "Verplaats naar",
        items: verplaatsNaarItems(verplaats, {
          bovenaan: inMap ? { label: "(Root van het project)" } : null,
        }),
      },
      ...(inMap ? [{ sep: true }, { label: "Uit de map halen (naar de root)", onClick: () => verplaats(null) }] : []),
      ...meldItems({ pad: meldPad(useModellerenStore.getState().plaatsing[id], diagram.naam), onderwerpid: `${profiel.id}/${diagram.id}` }),
      // Diagram weggooien — voor elk profiel (gemeld 2026-10-07: in de
      // Modelleren-host was er buiten documentenbeheer-editors geen weg).
      // Elementen blijven in het model; bij documentenbeheer (BPMN/DMN) gaat
      // de documentinhoud mee. Open tab sluit, boomplaatsing vervalt.
      { sep: true },
      {
        label: "Verwijderen…",
        onClick: async () => {
          const vraag = profiel.documentenBeheer
            ? `"${diagram.naam}" verwijderen? De inhoud van dit document gaat verloren.`
            : `Diagram "${diagram.naam}" verwijderen? (Elementen blijven in het model.)`;
          if (!(await vraagBevestiging({ titel: "Diagram verwijderen", tekst: vraag, bevestig: "Verwijder", gevaar: true }))) return;
          const st = profiel.useStore.getState();
          if (profiel.documentenBeheer) st.verwijderDiagram(diagram.id);
          else st.deleteDiagram(diagram.id);
          useModellerenStore.getState().sluitTab(id);
          plaatsDiagram(id, null);
        },
      },
    ]);
  if (bewerk) {
    return (
      <input
        className="studio-project__mapnaam-invoer"
        style={{ display: "block", width: "100%", boxSizing: "border-box", font: "inherit" }}
        defaultValue={diagram.naam}
        autoFocus
        onFocus={(e) => e.target.select()}
        onBlur={(e) => commitNaam(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" || e.key === "Escape") focusTerug(e);
          if (e.key === "Enter") commitNaam(e.target.value);
          else if (e.key === "Escape") setBewerk(false);
        }}
      />
    );
  }
  return (
    <button
      type="button"
      data-boomsleutel={"diag:" + id}
      ref={diagRef}
      className={
        "studio-project__diagram" +
        (id === actieveTab ? " is-actief" : "") +
        (isSelectie ? " is-selectie" : "") +
        (inMulti ? " is-multi" : "") +
        (flitst ? " is-flits" : "")
      }
      data-sleutel={id}
      onMouseDown={(e) => {
        if (e.shiftKey) e.preventDefault(); // geen tekstselectie bij Shift+klik
      }}
      onClick={(e) => {
        if (e.shiftKey) useModellerenStore.getState().selecteerBereik(id, rijenInLijst(e.currentTarget));
        else if (e.ctrlKey || e.metaKey) toggleMulti(id);
        else if (isSelectie && !inMulti) klikHernoem.plan();
        else {
          wisMulti();
          selecteerDiagram(profiel.id, diagram.id);
        }
      }}
      onDoubleClick={() => {
        klikHernoem.annuleer();
        openTab(profiel.id, diagram.id);
      }}
      onContextMenu={ctx}
      title={`${diagram.naam} — ${profiel.label} (klik = eigenschappen, nog eens klikken of F2 = hernoemen, dubbelklik = openen, Ctrl+klik = meervoudig)`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(PLAATSING_MIME, meeTeNemen(id).join("\n"));
        e.dataTransfer.effectAllowed = "move";
      }}
    >
      {metIcoon && (
        <span className="studio-project__regel-profiel" style={{ color: stijl.kleur || "inherit" }}>
          <ProfielIcoon profiel={profiel} />
        </span>
      )}
      {diagram.naam}
    </button>
  );
}

/**
 * Drop-gedrag voor mappen en "Niet ingedeeld": `handlers` = { [mime]: fn },
 * de fn krijgt de dataTransfer-payload (string) van dat mime.
 */
function useDrop(handlers) {
  const [over, setOver] = React.useState(false);
  const mimes = Object.keys(handlers);
  return {
    over,
    props: {
      onDragOver: (e) => {
        if (mimes.some((m) => e.dataTransfer.types.includes(m))) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
        }
      },
      onDragEnter: () => setOver(true),
      onDragLeave: () => setOver(false),
      onDrop: (e) => {
        setOver(false);
        // Een handler die false teruggeeft, laat de volgende soort proberen (06-11: een
        // boomelement dat hier niet in kan, valt terug op de plaatsing als uitwerking).
        for (const m of mimes) {
          const data = e.dataTransfer.getData(m);
          if (data) {
            e.preventDefault();
            e.stopPropagation();
            if (handlers[m](data) !== false) return;
          }
        }
      },
    },
  };
}

/**
 * Hiërarchie van een profiel (E01/P02): kind→ouder en ouder→kinderen, uit de
 * hierarchie-connectortypen van de descriptor (incl. `omgekeerd`) plus de
 * hierarchieParen-hook — dezelfde regels als de 0.5-ElementenBrowser.
 */
// Eén berekening per modelstand: elke elementregel in de boom vroeg de hele
// hiërarchie opnieuw op — bij de Zandbak (25.000 MIM-elementen, duizenden
// regels) kostte dat minuten en bevroor de pagina bij elke hertekening, ook bij
// het openen van een diagram (gemeten 10-10: 190 van 210 s). De store is
// immutable, dus `elements` (en `diagrams`, die de hierarchieParen-hook leest)
// wisselt van referentie bij elke wijziging: dat is de cachesleutel.
const _hierarchieCache = new WeakMap(); // elements → Map(profielId → {diagrams, uit})
function bepaalHierarchie(profiel, elements) {
  const diagrams = profiel.useStore.getState().diagrams;
  let perProfiel = _hierarchieCache.get(elements);
  if (!perProfiel) {
    perProfiel = new Map();
    _hierarchieCache.set(elements, perProfiel);
  }
  const hit = perProfiel.get(profiel.id);
  if (hit && hit.diagrams === diagrams) return hit.uit;
  const uit = berekenHierarchie(profiel, elements);
  perProfiel.set(profiel.id, { diagrams, uit });
  return uit;
}

function berekenHierarchie(profiel, elements) {
  // Pure regel in boomRegels.js: weergave onder elke ouder, boomouder = de eerste (06-11).
  const extra = profiel.descriptor.hierarchie ? profiel.descriptor.hooks?.hierarchieParen?.(profiel.useStore.getState()) || [] : [];
  return bouwHierarchie(elements, profiel.descriptor.hierarchie, extra);
}

/** Wandel naar de top van de hiërarchie (GE → zijn ENT). */
function topVoorouder(ouderVan, elementId) {
  let cursor = elementId;
  for (let i = 0; i < 16 && ouderVan.has(cursor); i++) cursor = ouderVan.get(cursor);
  return cursor;
}

/**
 * Boomregel (BOOM-1, boomRegels.volgDiagram): niet-ingedeelde elementen van een
 * profiel in de map van het eerste geplaatste diagram waarop ze staan.
 * `diagramIds` = alleen elementen op die (gewijzigde) diagrammen; null = alles.
 * plaatsPerMap is gesynct: anderen zien dezelfde plaatsing.
 *
 * Ná de lopende actie, niet erbinnen (gemeld door Mark 14-11: een nieuw element stond lokaal in
 * de map van zijn diagram, maar niet op de server, en dus niet in *Verschil met MAIN*). De
 * triggers zijn store-abonnementen die vuren tíjdens een omwikkelde actie (addElementToDiagram,
 * plaatsDiagram). De sync legt alleen de buitenste actie vast (`actieDiepte` in operaties.js geldt
 * voor alle stores samen), dus plaatsPerMap binnen die actie werd nooit een operatie. Als
 * microtaak is het een eigen, buitenste actie; die draait direct na de lopende actie, vóór er
 * iets anders kan gebeuren, dus de berekende indeling is nog actueel.
 */
function plaatsBijDiagrammen(profiel, diagramIds = null) {
  const st = profiel.useStore?.getState?.();
  if (!st?.elements || !st?.diagrams) return;
  const ms = useModellerenStore.getState();
  const { ouderVan } = bepaalHierarchie(profiel, st.elements);
  const perMap = volgDiagram({ profielId: profiel.id, elements: st.elements, diagrams: st.diagrams, plaatsing: ms.plaatsing, ouderVan, diagramIds });
  if (Object.keys(perMap).length) queueMicrotask(() => useModellerenStore.getState().plaatsPerMap(perMap));
}

/** Alle profielen opruimen (project geladen): wat op een geplaatst diagram staat, in die map. */
function ruimNietIngedeeldOp() {
  for (const p of getProfieltypen()) if (!p.klassiek) plaatsBijDiagrammen(p, null);
}

// ── Contextmenu (rechtsklik in de boom) ─────────────────────────────
// Een item mag `items: [...]` dragen: klikken opent die lijst in hetzelfde
// menu (drill-down met ‹ terug) — gebruikt voor "Verplaats naar ▸".
function ContextMenu({ menu, sluit }) {
  const [sub, setSub] = React.useState(null);
  const menuRef = React.useRef(null);
  useEffect(() => setSub(null), [menu]);
  // Binnen het venster blijven: naar boven/links schuiven als het menu
  // anders uit beeld loopt (lange lijsten scrollen bovendien intern).
  React.useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const boven = Math.max(8, Math.min(menu?.y ?? 0, window.innerHeight - r.height - 8));
    const links = Math.max(8, Math.min(menu?.x ?? 0, window.innerWidth - r.width - 8));
    el.style.top = `${boven}px`;
    el.style.left = `${links}px`;
  }, [menu, sub]);
  useEffect(() => {
    if (!menu) return;
    const onDown = () => sluit();
    const onKey = (e) => e.key === "Escape" && sluit();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu, sluit]);
  if (!menu) return null;
  const items = sub ? sub.items : menu.items;
  return (
    <div ref={menuRef} className="studio-ctxmenu" style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.stopPropagation()}>
      {sub && (
        <button type="button" className="studio-ctxmenu__item studio-ctxmenu__terug" onClick={() => setSub(null)}>
          ‹ {sub.label}
        </button>
      )}
      {items.length === 0 && <div className="studio-ctxmenu__leeg">geen opties</div>}
      {items.map((it, i) =>
        it.sep ? (
          <div key={`sep-${i}`} className="studio-ctxmenu__sep" />
        ) : it.items ? (
          <button
            key={it.label}
            type="button"
            className="studio-ctxmenu__item"
            onClick={() => setSub(it)}
          >
            {it.label} <span style={{ float: "right", opacity: 0.6 }}>▸</span>
          </button>
        ) : (
          <button
            key={it.label + i}
            type="button"
            className="studio-ctxmenu__item"
            onClick={() => {
              sluit();
              it.onClick();
            }}
          >
            {it.label}
          </button>
        )
      )}
    </div>
  );
}

/** Gedeelde contextmenu-stand (één menu tegelijk in de hele boom). */
const useCtxMenu = create(() => ({ menu: null }));
const openCtxMenu = (e, items) => {
  e.preventDefault();
  e.stopPropagation();
  useCtxMenu.setState({ menu: { x: e.clientX, y: e.clientY, items } });
};

/** Mappen op handmatige volgorde (Omhoog/Omlaag in het contextmenu). */
const opVolgorde = (a, b) => (a.volgorde || 0) - (b.volgorde || 0);

/**
 * Submenu-items "Verplaats naar ▸": alle mappen (ingesprongen op diepte),
 * optioneel "(wortel)" of "(Niet ingedeeld)" bovenaan, en met uitsluitingen
 * (bv. een map zelf + zijn nazaten). `doe(mapId|null)` voert de zet uit.
 */
function verplaatsNaarItems(doe, { bovenaan = null, uitgesloten = new Set() } = {}) {
  const { mappen } = useModellerenStore.getState();
  const items = bovenaan ? [{ label: bovenaan.label, onClick: () => doe(null) }] : [];
  const loop = (ouderId, diepte) => {
    Object.values(mappen)
      .filter((m) => (m.ouderId || null) === ouderId)
      .sort(opVolgorde)
      .forEach((m) => {
        if (!uitgesloten.has(m.id)) {
          items.push({ label: `${"  ".repeat(diepte)}📁 ${m.naam}`, onClick: () => doe(m.id) });
        }
        // Nazaten van een uitgesloten map zijn ook uitgesloten (cyclus).
        if (!uitgesloten.has(m.id)) loop(m.id, diepte + 1);
      });
  };
  loop(null, 0);
  return items;
}

// ── Diagram kopiëren en plakken in de boom (Mark, 06-11) ──────────────
// "Dupliceren" in dezelfde map werd een puinhoop; je kopieert een diagram en plakt het elders:
// met dezelfde elementen, of met kopieën van de elementen op die plek.

// Het klembord staat in ../klembord.js en is sinds 11-11 (KLEM-1) gedeeld over de tabs van deze
// Studio, mét de inhoud: zo plak je een diagram ook in een ander project. Het klembord weet
// daarvoor welk project in deze tab open is.
zetKlembordProject(useModellerenStore.getState().project);
useModellerenStore.subscribe((s) => zetKlembordProject(s.project));

// Gebruikte projecten (10-12, plan "Gebruikte projecten"): de projectcontext weet welk project het
// werkproject is, en de geladen inhoud volgt de regels van het werkproject (bij openen, bij een
// wijziging van jou of van een ander via de projectsync).
zetWerkprojectBron(() => useModellerenStore.getState().project?.id || null);
zetWerkprojectOpServerBron(() => useModellerenStore.getState().project?.serverVersie != null);
zetWerkstores(() => getProfieltypen().filter((p) => !p.klassiek && p.useStore).map((p) => p.useStore.getState()));
useModellerenStore.subscribe((s, vorige) => {
  if (s.gebruikt !== vorige.gebruikt || s.project?.id !== vorige.project?.id) houdGebruiktBij(s.gebruikt);
});
houdGebruiktBij(useModellerenStore.getState().gebruikt);

/** Project → Gebruikte projecten… */
function openGebruikteProjecten() {
  const s = useModellerenStore.getState();
  return beheerGebruikteProjecten({ werkprojectId: s.project.id, regels: s.gebruikt, zetRegel: s.zetGebruiktProject, wisRegel: s.wisGebruiktProject });
}

/** Rechtsklik op een diagram → Kopiëren. */
function kopieerDiagram(profiel, diagramId) {
  const st = profiel.useStore.getState();
  const diagram = st.diagrams[diagramId];
  const opDiagram = [...new Set((diagram?.nodes || []).map((n) => n.elementId))];
  const { kinderenVan } = bepaalHierarchie(profiel, st.elements);
  zetKlembord("diagram", {
    profielId: profiel.id,
    profielVersie: versieVan(profiel.descriptor),
    diagramId,
    inhoud: { diagram: diagram ? JSON.parse(JSON.stringify(diagram)) : null, elements: verzamelInhoud(st.elements, opDiagram, kinderenVan) },
  });
}

/**
 * Plak een diagram dat in een ander project is gekopieerd (andere tab; KLEM-1, 11-11).
 *   - `metKopieen` false: met **dezelfde** elementen: id en uuid blijven; wat hier al staat
 *     wordt hergebruikt en niet overschreven, de rest komt erbij;
 *   - `metKopieen` true: alle elementen als kopie (nieuwe id's, geen uuid).
 * Regels: ../klembord.js. Het diagram zelf is altijd een nieuw diagram.
 * @returns {string|null} het nieuwe diagram-id
 */
function plakDiagramUitAnderProject(kb, ouderSleutel, { metKopieen = false } = {}) {
  const profiel = getProfieltype(kb.profielId);
  const bron = kb.inhoud?.diagram;
  if (!profiel || profiel.klassiek || !bron) {
    toonMelding({ tekst: "Het gekopieerde diagram is hier niet te plakken (onbekende taal)." });
    return null;
  }
  const hoofd = (v) => String(v || "").split(".")[0];
  if (kb.profielVersie && hoofd(kb.profielVersie) !== hoofd(versieVan(profiel.descriptor))) {
    toonMelding({ tekst: `Het klembord komt uit een Studio met een andere hoofdversie van dit profiel (${kb.profielVersie}, hier ${versieVan(profiel.descriptor)}). Werk beide tabs bij en kopieer opnieuw.` });
    return null;
  }
  const st = profiel.useStore.getState();
  let n = 0;
  const plan = bereidPlakVoor({
    inhoud: kb.inhoud.elements || {},
    doelElements: st.elements,
    wijze: metKopieen ? "kopie" : "zelfde",
    maakId: (el) => (el.source ? `conn_${Date.now()}_${(n += 1)}` : profiel.maakElement?.(el.elementType)?.id || `${el.elementType}_${Date.now()}_${(n += 1)}`),
  });
  const nietMee = new Set(plan.conflicten.map((c) => c.id));
  const diagram = vervangIds({ ...bron, nodes: (bron.nodes || []).filter((x) => !nietMee.has(x.elementId)) }, plan.idMap);
  const nieuweDiagramId = `${profiel.menuPrefix}_${Date.now()}`;
  diagram.id = nieuweDiagramId;
  delete diagram.uuid;
  // Nieuwe elementen zonder (mee geplakte) ouder krijgen een eigen plek in de boom.
  const extra = profiel.descriptor.hierarchie ? profiel.descriptor.hooks?.hierarchieParen?.({ elements: kb.inhoud.elements, diagrams: {} }) || [] : [];
  const { ouderVan } = bouwHierarchie(kb.inhoud.elements || {}, profiel.descriptor.hierarchie, extra);
  const bronIdVan = new Map([...plan.idMap].map(([oud, nieuw]) => [nieuw, oud]));
  const los = plan.toevoegen.filter((e) => !e.source && !plan.idMap.has(ouderVan.get(bronIdVan.get(e.id)))).map((e) => e.id);
  // Eén Ctrl+Z voor model én diagram: de rest met de historie gepauzeerd.
  if (plan.toevoegen.length) {
    st.zetElementen({ ...st.elements, ...Object.fromEntries(plan.toevoegen.map((e) => [e.id, e])) });
    const temporal = profiel.useStore.temporal?.getState?.();
    temporal?.pause?.();
    try {
      profiel.useStore.getState().addDiagram(diagram);
    } finally {
      temporal?.resume?.();
    }
  } else {
    st.addDiagram(diagram);
  }
  const ms = useModellerenStore.getState();
  if (ouderSleutel) {
    ms.plaatsDiagram(tabId(profiel.id, nieuweDiagramId), ouderSleutel);
    if (los.length) ms.plaatsPerMap({ [ouderSleutel]: los.map((id) => elementKey(profiel.id, id)) });
  }
  ms.openTab(profiel.id, nieuweDiagramId);
  ms.flits("diag:" + tabId(profiel.id, nieuweDiagramId));
  const samenvatting = plakSamenvatting(plan);
  if (samenvatting) toonMelding({ titel: "Geplakt uit een ander project", tekst: samenvatting });
  return nieuweDiagramId;
}

/**
 * Plak het gekopieerde diagram onder `ouderSleutel` (een map, of een element met uitwerking).
 *   - `metKopieen` false: een nieuw diagram met dezelfde elementen (verwijzingen);
 *   - `metKopieen` true: de elementen op het diagram én hun kinderen in de boom (bv. de GE's van
 *     een ENT) worden gekopieerd, met de connectoren tússen de kopieën; het diagram toont de
 *     kopieën, en die landen op dezelfde plek in de boom. Uuids gaan niet mee.
 * Namen blijven; plakken in dezelfde map als het origineel geeft "(kopie)". Opent als tab.
 * @returns {string|null} het nieuwe diagram-id
 */
function plakDiagram(ouderSleutel, { metKopieen = false } = {}) {
  const kb = leesKlembord("diagram");
  if (kb && uitAnderProject(kb)) return plakDiagramUitAnderProject(kb, ouderSleutel, { metKopieen });
  const profiel = kb ? getProfieltype(kb.profielId) : null;
  const st = profiel?.useStore.getState();
  const bron = st?.diagrams[kb?.diagramId];
  if (!bron) {
    toonMelding({ tekst: "Het gekopieerde diagram bestaat niet meer." });
    return null;
  }
  const ms = useModellerenStore.getState();
  const zelfdePlek = (ms.plaatsing[tabId(profiel.id, kb.diagramId)] || null) === (ouderSleutel || null);
  const metKopie = (naam) => (zelfdePlek && naam ? `${naam} (kopie)` : naam);
  const nieuweDiagramId = `${profiel.menuPrefix}_${Date.now()}`;
  const nieuwId = new Map();
  const kopieen = {};
  const loskopieen = [];
  if (metKopieen) {
    const { kinderenVan, ouderVan } = bepaalHierarchie(profiel, st.elements);
    const opDiagram = [...new Set((bron.nodes || []).map((n) => n.elementId))].filter((eid) => st.elements[eid] && !st.elements[eid].source);
    const alle = new Set();
    const voeg = (eid, d) => {
      if (alle.has(eid) || d > 8 || !st.elements[eid] || st.elements[eid].source) return;
      alle.add(eid);
      for (const k of kinderenVan.get(eid) || []) voeg(k, d + 1);
    };
    opDiagram.forEach((eid) => voeg(eid, 0));
    let n = 0;
    for (const eid of alle) {
      const basis = profiel.maakElement?.(st.elements[eid].elementType);
      nieuwId.set(eid, basis?.id || `${st.elements[eid].elementType}_${Date.now()}_${(n += 1)}`);
    }
    // Connectoren tússen gekopieerde elementen (ook een relatie met een eigen doos op het diagram).
    for (const c of Object.values(st.elements)) {
      if (c.source && c.target && nieuwId.has(c.source) && nieuwId.has(c.target)) nieuwId.set(c.id, `conn_${Date.now()}_${(n += 1)}`);
    }
    for (const [oudId, nid] of nieuwId) {
      // Met zijn eigen namen: een id is vaak ook de naam (11-11).
      const kopie = vervangIdsInElement(st.elements[oudId], nieuwId);
      kopie.id = nid;
      if (!kopie.source) kopie.naam = metKopie(kopie.naam);
      if (kopie.data) delete kopie.data.uuid; // een kopie is een ander ding (besluit Mark 31-10)
      kopieen[nid] = kopie;
      // Zonder gekopieerde ouder: eigen plek in de boom (anders reist hij met zijn ouder mee).
      if (!kopie.source && !(ouderVan.has(oudId) && nieuwId.has(ouderVan.get(oudId)))) loskopieen.push(nid);
    }
  }
  const diagram = vervangIds(bron, nieuwId);
  diagram.id = nieuweDiagramId;
  diagram.naam = metKopie(bron.naam || kb.diagramId);
  delete diagram.uuid;
  // Eén Ctrl+Z voor model én diagram: de rest met de historie gepauzeerd.
  if (Object.keys(kopieen).length) {
    st.zetElementen({ ...st.elements, ...kopieen });
    const temporal = profiel.useStore.temporal?.getState?.();
    temporal?.pause?.();
    try {
      profiel.useStore.getState().addDiagram(diagram);
    } finally {
      temporal?.resume?.();
    }
  } else {
    st.addDiagram(diagram);
  }
  if (ouderSleutel) {
    ms.plaatsDiagram(tabId(profiel.id, nieuweDiagramId), ouderSleutel);
    if (loskopieen.length) ms.plaatsPerMap({ [ouderSleutel]: loskopieen.map((id) => elementKey(profiel.id, id)) });
  }
  ms.openTab(profiel.id, nieuweDiagramId);
  ms.flits("diag:" + tabId(profiel.id, nieuweDiagramId));
  return nieuweDiagramId;
}

/** Menu-item "Plak diagram ▸" voor een map of element-ouder (alleen met een gekopieerd diagram). */
function plakDiagramItems(ouderSleutel) {
  const kb = leesKlembord("diagram");
  if (!kb) return [];
  const p = getProfieltype(kb.profielId);
  if (uitAnderProject(kb)) {
    const bron = kb.inhoud?.diagram;
    if (!p || p.klassiek || !bron) return [];
    return [{
      label: `Plak diagram "${bron.naam || bron.id}" uit ${kb.projectNaam ? `"${kb.projectNaam}"` : "een ander project"}`,
      items: [
        { label: "Met dezelfde elementen (zelfde identiteit; bestaande blijven staan)", onClick: () => plakDiagram(ouderSleutel, { metKopieen: false }) },
        { label: "Elementen kopiëren naar deze plek", onClick: () => plakDiagram(ouderSleutel, { metKopieen: true }) },
      ],
    }];
  }
  const d = p?.useStore.getState().diagrams[kb.diagramId];
  if (!d) return [];
  return [{
    label: `Plak diagram "${d.naam || d.id}"`,
    items: [
      { label: "Elementen niet dupliceren (dezelfde elementen)", onClick: () => plakDiagram(ouderSleutel, { metKopieen: false }) },
      { label: "Elementen kopiëren naar deze plek", onClick: () => plakDiagram(ouderSleutel, { metKopieen: true }) },
    ],
  }];
}

/**
 * Submenu-items "Nieuw diagram ▸": één per profieltype dat documenten kan
 * aanmaken; het nieuwe diagram landt meteen in de gegeven map (of los).
 */
/**
 * De regel onderaan een keuzemenu als er talen verborgen zijn (profielsets.js): de weg naar het
 * scherm waar je ze aanzet.
 */
function meerTalenItem(alle, getoond) {
  if (getoond.length >= alle.length) return [];
  return [{ label: "Meer talen…", onClick: () => useStudioStore.getState().setActief("studio-instellingen") }];
}

/** Vanaf zoveel talen krijgt een keuzemenu een laag met de groepen (profielGroepen.js). */
const GROEPEER_VANAF = 9;

/**
 * Een lange lijst talen in de groepen van de startpagina (Mark 04-12: "het is wel een lange lijst;
 * eventueel met submenu's"): UML, Gegevensmodellering, Architectuur, … Een groep met één taal blijft
 * een gewone regel; een korte lijst blijft plat. `profielId` op een item is het descriptor-id.
 * @param {Array<{label: string, profielId?: string}>} items
 */
function inGroepen(items) {
  if (items.length < GROEPEER_VANAF) return items;
  return overzichtPerGroep(items, (i) => i.profielId || "").flatMap((g) => (g.items.length === 1 ? g.items : [{ label: g.naam, items: g.items }]));
}

function nieuwDiagramItems(mapId) {
  // Klassieke editors (dmn-js, bpmn.io) alleen voor een beheerder (beheerZicht.js, 16-11); daarna
  // de talen die de gebruiker aan heeft staan (profielsets.js).
  // Een taal die je niet mag wijzigen (ontwerpRecht.js) staat er niet bij.
  const alle = zichtbareProfielen(getProfieltypen()).filter((p) => !p.vasteDocumenten && magTaalWijzigen(p.id));
  const getoond = metProfielkeuze(alle);
  return inGroepen(getoond
    .map((p) => ({
      label: p.label,
      profielId: p.descriptor?.id || p.id,
      onClick: async () => {
        const naam = await vraagNaam({
          titel: `Nieuw ${p.diagramTerm} (${p.label})`,
          waarde: `Nieuw ${p.diagramTerm}`,
          bevestig: "Aanmaken",
        });
        if (!naam) return;
        const id = `${p.menuPrefix}_${Date.now()}`;
        p.useStore.getState().addDiagram({ id, naam, diagramType: p.descriptor.id });
        const s = useModellerenStore.getState();
        if (mapId) s.plaatsDiagram(tabId(p.id, id), mapId);
        s.openTab(p.id, id);
      },
    })))
    .concat(meerTalenItem(alle, getoond));
}

/** Alle nazaat-map-ids van een map (voor uitsluiting bij verplaatsen). */
function nazatenVan(mappen, id) {
  const uit = new Set([id]);
  let gegroeid = true;
  while (gegroeid) {
    gegroeid = false;
    for (const m of Object.values(mappen)) {
      if (m.ouderId && uit.has(m.ouderId) && !uit.has(m.id)) {
        uit.add(m.id);
        gegroeid = true;
      }
    }
  }
  return uit;
}

/** Sleutels die meegaan bij slepen/verplaatsen: de multiselectie als de
 *  aangeklikte regel erin zit, anders alleen die regel. */
function meeTeNemen(sleutel) {
  const { multiSelectie, plaatsing } = useModellerenStore.getState();
  if (!multiSelectie.includes(sleutel)) return [sleutel];
  // Een kind in de selectie (06-11: ook kinderen zijn Ctrl/Shift-selecteerbaar) heeft geen eigen
  // plaatsing: het reist met zijn ouder mee en hoort niet los in een map.
  return multiSelectie.filter((k) => k === sleutel || !isElementKey(k) || k in plaatsing);
}

// ── Elementen maken en nesten in de boom (fase 0 "Linked data als M2" §8, 06-11) ──
// Een element hoeft niet op een diagram te staan: je maakt het in een map, of ín een ander
// element. "Erin" is een échte relatie die ook de `hierarchie` van het profiel is: een
// lidmaatschap (M3 `containerVoor`; xsd, wsdl, package `bevat`) of een insluitende relatie (M3
// aard "insluiting"; ENT ◆ GE in het canonieke model). Zie diagramcore/model/omhangen.js.

const typenPerId = (profiel) => Object.fromEntries((profiel.descriptor?.elementTypes || []).map((et) => [et.id, et]));

/** Elementtypen die je in de boom kunt maken: zoals de Maken-balk, zonder annotaties en randelementen. */
function maakbareTypen(profiel) {
  if (!profiel?.maakElement || profiel.klassiek) return [];
  return (profiel.descriptor?.elementTypes || []).filter(
    (et) => !et.isConnector && !et.isAbstract && et.inPalet !== false && !et._superprofiel && !et.randElement && et.id !== "diagramverwijzing"
  );
}

/** Kan `container` (element) een element van type `typeId` onder zich krijgen, zó dat de boom het onder hem toont? */
function kanBevatten(profiel, container, typeId) {
  return !!boomRelatieVoor(typenPerId(profiel), profiel.descriptor?.hierarchie, container, typeId);
}

/**
 * Maak een element in de boom: naam vragen, aanmaken, en dan óf in een container hangen
 * (`containerId`, echte relatie) óf plaatsen onder een map of element-ouder (`ouderSleutel`).
 * Het element staat op geen enkel diagram; zet je het later op een diagram, dan blijft de
 * plaatsing staan (de boomregel raakt alleen niet-ingedeelde elementen).
 */
async function maakElementInBoom(profiel, et, { ouderSleutel = null, containerId = null } = {}) {
  const naam = await vraagNaam({
    titel: `Nieuw: ${et.label}`,
    label: `Naam (${profiel.label})`,
    waarde: et.label,
    bevestig: "Aanmaken",
  });
  if (!naam) return null;
  const el = profiel.maakElement(et.id);
  if (!el) return null;
  el.naam = naam;
  profiel.useStore.getState().addElement(el);
  const ms = useModellerenStore.getState();
  if (containerId) {
    const uit = profiel.hangOmOnder(el.id, containerId);
    if (!uit?.ok) toonMelding({ tekst: REDEN_NIET_OMHANGEN[uit?.reden] || "Dat kan hier niet." });
    else ms.zetBoomUitklap?.(elementKey(profiel.id, containerId));
  } else if (ouderSleutel) {
    ms.plaatsDiagram(elementKey(profiel.id, el.id), ouderSleutel);
  }
  ms.selecteerElement(profiel.id, el.id);
  ms.flits("el:" + elementKey(profiel.id, el.id));
  return el.id;
}

/**
 * Submenu "Nieuw element ▸": per taal de maakbare typen. `filter(profiel, et)` beperkt de lijst
 * (bv. alleen wat een container mag bevatten); `doe(profiel, et)` maakt het element.
 */
function nieuwElementItems({ filter = () => true, doe }) {
  // Alleen de talen die de gebruiker aan heeft staan, of die in dit project in gebruik zijn.
  return metProfielkeuze(getProfieltypen())
    .filter((p) => magTaalWijzigen(p.id))
    .map((p) => ({ p, typen: maakbareTypen(p).filter((et) => filter(p, et)) }))
    .filter(({ typen }) => typen.length)
    .map(({ p, typen }) => ({
      label: p.label,
      profielId: p.descriptor?.id || p.id,
      items: typen.map((et) => ({ label: et.label, onClick: () => doe(p, et) })),
    }));
}

/**
 * Nieuw diagram met elementen uit de boom (Mark, 06-11: "een diagram starten met een ENT en zijn
 * GE's"). Elk element komt erop met zijn directe kinderen in de boom; ouders op de bovenste rij,
 * kinderen eronder. Het diagram komt in de map van het (eerste) element, opent als tab, en krijgt
 * de eerste auto-layout van de taal. Connectoren tussen de elementen tekent het canvas zelf.
 * @param {any} profiel
 * @param {string[]} elementIds - de gekozen elementen (zelfde taal)
 */
async function nieuwDiagramMet(profiel, elementIds) {
  const st = profiel.useStore.getState();
  const { kinderenVan, ouderVan } = bepaalHierarchie(profiel, st.elements);
  const gekozen = elementIds.filter((id) => st.elements[id] && !st.elements[id].source);
  if (!gekozen.length) return;
  const alle = [...new Set(gekozen.flatMap((id) => [id, ...(kinderenVan.get(id) || [])]))].filter((id) => st.elements[id] && !st.elements[id].source);
  const eerste = st.elements[gekozen[0]];
  const naam = await vraagNaam({
    titel: `Nieuw ${profiel.diagramTerm} (${profiel.label})`,
    label: `Met ${alle.length} ${alle.length === 1 ? "element" : "elementen"}`,
    waarde: gekozen.length === 1 ? eerste.naam || "Nieuw diagram" : `Nieuw ${profiel.diagramTerm}`,
    bevestig: "Aanmaken",
  });
  if (!naam) return;
  const s = profiel.useStore.getState();
  const id = `${profiel.menuPrefix}_${Date.now()}`;
  s.addDiagram({ id, naam, diagramType: profiel.descriptor.id });
  // Rij per diepte binnen de keuze: wie zijn ouder ook op het diagram heeft, staat een rij lager.
  const inKeuze = new Set(alle);
  const diepte = (eid) => {
    let d = 0;
    for (let c = ouderVan.get(eid); c && d < 8; c = ouderVan.get(c)) if (inKeuze.has(c)) d += 1; else break;
    return d;
  };
  const kolom = new Map();
  for (const eid of alle) {
    const rij = diepte(eid);
    const k = kolom.get(rij) || 0;
    kolom.set(rij, k + 1);
    s.addElementToDiagram(id, eid, { x: 40 + k * 260, y: 40 + rij * 220 });
  }
  const ms = useModellerenStore.getState();
  const top = topVoorouder(ouderVan, gekozen[0]);
  const map = ms.plaatsing[elementKey(profiel.id, gekozen[0])] || ms.plaatsing[elementKey(profiel.id, top)] || null;
  if (map) ms.plaatsDiagram(tabId(profiel.id, id), map);
  ms.openTab(profiel.id, id);
  const layout = profiel.descriptor.layouts?.[0];
  if (layout) setTimeout(() => menuBus.emit(`${profiel.menuPrefix}:auto-layout`, { id: layout.id }), 600);
}

/** Alle kinderen (transitief, tot diepte 8) van een element in de boom van zijn taal. */
function kinderenVanAlle(profiel, elementId) {
  const { kinderenVan } = bepaalHierarchie(profiel, profiel.useStore.getState().elements);
  const uit = [];
  const loop = (id, d) => {
    if (d > 8) return;
    for (const k of kinderenVan.get(id) || []) if (!uit.includes(k)) { uit.push(k); loop(k, d + 1); }
  };
  loop(elementId, 0);
  return uit;
}

/** "Gegevenselement" → "gegevenselement" in een zin; een afkorting ("XSD") blijft. */
const inZin = (label) => (/^.[a-z]/.test(label || "") ? label[0].toLowerCase() + label.slice(1) : label || "");

/**
 * Het menu-item "Nieuw … ▸" zo kort als het kan (Mark, 06-11: "als het maar oplost tot 1
 * elementtype, dan direct"):
 *   - één taal met één type   → één item: "Nieuw gegevenselement hierin";
 *   - één taal, meer typen    → "Nieuw element hierin ▸ typen" (zonder de taal-laag);
 *   - meer talen              → "Nieuw element hierin ▸ taal ▸ typen".
 * @param {string} achter - wat na "Nieuw …" komt ("hierin", "als uitwerking", of "")
 * @param {Array<{label: string, items: Array<{label: string, onClick: Function}>}>} perTaal - uit nieuwElementItems
 * @returns {Array<object>} nul of één menu-item
 */
function nieuwMenu(achter, perTaal) {
  const staart = achter ? ` ${achter}` : "";
  if (!perTaal.length) return [];
  if (perTaal.length === 1 && perTaal[0].items.length === 1) {
    const enig = perTaal[0].items[0];
    return [{ label: `Nieuw ${inZin(enig.label)}${staart}`, onClick: enig.onClick }];
  }
  return [{ label: `Nieuw element${staart}`, items: perTaal.length === 1 ? perTaal[0].items : inGroepen(perTaal) }];
}

/**
 * Hang een boomelement onder `container` (zelfde taal, echte relatie). Zijn eigen plaatsing
 * vervalt: hij reist voortaan met de container mee. Geeft false als het niet kan.
 */
function hangInBoomOm(profiel, elementId, container) {
  const st = profiel.useStore.getState();
  const reden = waaromNietOnder(st.elements, typenPerId(profiel), profiel.descriptor?.hierarchie, elementId, container.id);
  if (reden) return reden;
  const uit = profiel.hangOmOnder(elementId, container.id);
  if (!uit?.ok) return uit?.reden || "geen-container";
  const ms = useModellerenStore.getState();
  const key = elementKey(profiel.id, elementId);
  if (ms.plaatsing[key]) ms.plaatsDiagram(key, null);
  ms.zetBoomUitklap?.(elementKey(profiel.id, container.id));
  return null;
}

/**
 * Plaats elementen van een profiel in een map (drop op een map, of
 * "Verplaats naar map" in de ElementenBrowser). Een hiërarchie-kind (GE)
 * kan niet los geplaatst worden: we plaatsen zijn top-voorouder (ENT) — de
 * kinderen reizen als boomregels vanzelf mee. Eén undo-stap voor de bundel.
 */
function plaatsElementenInMap(profiel, elementIds, mapId) {
  if (!elementIds?.length || !mapId) return;
  const { ouderVan } = bepaalHierarchie(profiel, profiel.useStore.getState().elements);
  const keys = [...new Set(elementIds.map((eid) => topVoorouder(ouderVan, eid)))].map((id) =>
    elementKey(profiel.id, id)
  );
  useModellerenStore.getState().plaatsMeerdere(keys.filter((k) => k !== mapId), mapId);
}

// ── Uitwerking (M3 `ElementType.uitwerking`, 15-10-2026) ────────────
// Een element van zo'n type kan in de boom óuder zijn: zijn sleutel
// `el::profiel::id` staat dan als "map" in `plaatsing`. Mappen en zulke
// elementen vormen samen één ouder-keten; de boomregel (volgDiagram) en de
// sync zien er niets van, voor hen is een ouder een ondoorzichtig id.

/** Ouder van een boom-id: van een map zijn ouderId, van een element-sleutel zijn plaatsing. */
function ouderVanBoomId(mappen, plaatsing, id) {
  if (!id) return null;
  if (mappen[id]) return mappen[id].ouderId || null;
  if (isElementKey(id)) return plaatsing[id] || null;
  return null;
}

/** Naam van een ouder: mapnaam of elementnaam. */
function boomOuderNaam(mappen, id) {
  if (mappen[id]) return mappen[id].naam;
  if (isElementKey(id)) {
    const [, profielId, elementId] = id.split("::");
    const el = getProfieltype(profielId)?.useStore?.getState?.().elements?.[elementId];
    return el?.naam || elementId;
  }
  return "";
}

/** Mag `key` onder element-ouder `ouder` komen? Niet onder zichzelf of een eigen nazaat. */
function magOnderElement(plaatsing, mappen, key, ouder) {
  for (let cursor = ouder, i = 0; cursor && i < 50; cursor = ouderVanBoomId(mappen, plaatsing, cursor), i++) {
    if (cursor === key) return false;
  }
  return true;
}

/** Niet (geldig) ingedeeld: geen ouder, of een element-ouder die zelf nergens staat. */
function isWees(plaatsing, key) {
  const ouder = plaatsing[key];
  return !ouder || (isElementKey(ouder) && !plaatsing[ouder]);
}

/** Alles wat (transitief) onder deze ouders hangt, element-ouders meegenomen. */
function ouderBereik(plaatsing, ouders) {
  const bereik = new Set(ouders);
  for (let groei = true; groei;) {
    groei = false;
    for (const [key, ouder] of Object.entries(plaatsing)) {
      if (isElementKey(key) && bereik.has(ouder) && !bereik.has(key)) { bereik.add(key); groei = true; }
    }
  }
  return bereik;
}

/** Wat onder een verwijderd of losgemaakt element hing, valt terug naar zijn ouder (map). */
function herplaatsUitwerking(elKey, naarOuder) {
  const s = useModellerenStore.getState();
  const keys = Object.entries(s.plaatsing).filter(([, o]) => o === elKey).map(([k]) => k);
  if (keys.length) s.plaatsMeerdere(keys, naarOuder || null);
}

/**
 * Submenu "Verplaats naar map ▸" voor de ElementenBrowser van een profiel:
 * alle bestaande mappen, plus "Nieuwe map…" (met een voorgestelde naam, bv.
 * het typelabel bij "alle actoren naar een map Actoren"). Wordt als
 * `naarMapItems(ids, {voorstel})` aan de browser gegeven.
 */
function naarMapItemsVoor(profiel) {
  return (elementIds, { voorstel = "Nieuwe map" } = {}) => [
    ...verplaatsNaarItems((mapId) => plaatsElementenInMap(profiel, elementIds, mapId)),
    ...(Object.keys(useModellerenStore.getState().mappen).length ? [{ sep: true }] : []),
    {
      // Direct aanmaken met een voorstelnaam en meteen inline hernoemen —
      // geen prompt-popup (2026-10-07).
      label: "Nieuwe map",
      onClick: () => {
        const ms = useModellerenStore.getState();
        const mapId = ms.nieuweMap(voorstel);
        plaatsElementenInMap(profiel, elementIds, mapId);
        ms.vraagHernoem("map:" + mapId);
      },
    },
  ];
}

/**
 * Element-regel in een map (eigendom-plek; het element woont hier éénmaal).
 * Hiërarchie-kinderen (GE's onder hun ENT, compositie) reizen automatisch
 * mee als geneste regels; `standaardDichtInBoom` van het elementtype bepaalt
 * de beginstand van de chevron.
 */
function ElementRegel({ profiel, elementId, sleutel, diepte = 0 }) {
  const elements = profiel.useStore((s) => s.elements);
  const plaatsDiagram = useModellerenStore((s) => s.plaatsDiagram);
  // Uitwerking (M3 `uitwerking`): wat in de boom onder dit element hangt.
  const mappenAlle = useModellerenStore((s) => s.mappen);
  const plaatsingAlle = useModellerenStore((s) => s.plaatsing);
  const elKey = elementKey(profiel.id, elementId);
  const uitwerking = boomIndex(mappenAlle, plaatsingAlle).inhoud.get(elKey) || GEEN;
  const toggleMulti = useModellerenStore((s) => s.toggleMulti);
  const wisMulti = useModellerenStore((s) => s.wisMulti);
  // Selectiesleutel: ook een kind zonder eigen plaatsing is Ctrl/Shift-selecteerbaar (Mark, 06-11).
  const multiSleutel = sleutel || elKey;
  const inMulti = useModellerenStore((s) => s.multiSelectie.includes(multiSleutel));
  const flitst = useModellerenStore(
    (s) => (!!sleutel && s.flitsSleutel === sleutel) || s.flitsSleutel === "el:" + elementKey(profiel.id, elementId)
  );
  const uitklapSignaal = useModellerenStore((s) => s.boomUitklap?.[elementKey(profiel.id, elementId)] || 0);
  const isSelectie = useModellerenStore(
    (s) => !!s.elementSelectie && s.elementSelectie.profielId === profiel.id && s.elementSelectie.elementId === elementId
  );
  const rijRef = React.useRef(null);
  useEffect(() => {
    if (flitst) rijRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [flitst]);
  const element = elements[elementId];
  const et = element
    ? (profiel.descriptor.elementTypes || []).find((t) => t.id === element.elementType)
    : null;
  const [dicht, setDicht] = React.useState(null); // null = volg profiel-default
  const [bewerk, setBewerk] = React.useState(false);
  // "Zoek in projectboom" naar een kind: deze regel klapt open.
  useEffect(() => {
    if (uitklapSignaal) setDicht(false);
  }, [uitklapSignaal]);
  // Inline hernoemen zoals mappen en diagrammen (0.13.0): F2 op de selectie,
  // nog eens klikken op de al geselecteerde regel, dubbelklik, of het contextmenu.
  useHernoemDoel("el:" + elementKey(profiel.id, elementId), () => setBewerk(true));
  const klikHernoem = useKlikHernoem(() => setBewerk(true));
  // Sleepdoel als dit type een uitwerking mag dragen én zelf een plek in de boom heeft.
  const kanUitwerking = !!et?.uitwerking && !!sleutel;
  const diagramsVanProfiel = profiel.useStore((s) => s.diagrams);
  // Ook als verwijzing op een diagram van een andere taal telt als gebruik (Mark 07-11).
  const ongebruikt = !!element && !element.source && gebruikVan(elementId, diagramsVanProfiel).length === 0 && gebruikInHetProject(profiel.id, elementId).length === 0;
  // Bevatten (fase 0, 06-11): dit element is een container waarvan de lidmaatschapsrelatie ook de
  // hiërarchie van het profiel is — dan kun je er in de boom elementen in slepen of in maken.
  const bevatTypen = element ? maakbareTypen(profiel).filter((t) => kanBevatten(profiel, element, t.id)) : [];
  const kanBevat = bevatTypen.length > 0;
  const dropUit = useDrop({
    // Een element uit de boom: erin hangen als dat kan; anders (false) de plaatsing hieronder.
    [BOOM_ELEMENT_MIME]: (rauw) => {
      try {
        const { profielId, elementId: eid } = JSON.parse(rauw);
        if (profielId === profiel.id && kanBevat) {
          const reden = hangInBoomOm(profiel, eid, element);
          if (!reden) return true;
          if (!kanUitwerking) { toonMelding({ tekst: REDEN_NIET_OMHANGEN[reden] || "Dat kan hier niet." }); return true; }
        }
      } catch { /* ignore */ }
      return false;
    },
    [PLAATSING_MIME]: (data) =>
      data.split("\n").forEach((key) => {
        if (key !== elKey && magOnderElement(plaatsingAlle, mappenAlle, key, elKey)) plaatsDiagram(key, elKey);
      }),
    [ELEMENT_MIME]: (rauw) => {
      try {
        const { elementId: eid, elementIds } = JSON.parse(rauw);
        const { profiel: bron } = actieveTabInfo();
        if (!bron) return;
        plaatsElementenInMap(bron, elementIds?.length ? elementIds : eid ? [eid] : [], elKey);
      } catch { /* ignore */ }
    },
  });
  if (!element) return null;

  const { kinderenVan } = bepaalHierarchie(profiel, elements);
  const kinderen = diepte < 8 ? kinderenVan.get(elementId) || [] : [];
  const isDicht = dicht ?? !!et?.standaardDichtInBoom;
  const stijl = effectieveStijl(profiel);

  /**
   * Klik = eigenschappen in de inspector (sessiebesluit 2026-07-12). Je blijft in het huidige
   * diagram (Mark, 06-11: de Studio sprong naar het eerste open diagram met het element, ook als
   * het op meer diagrammen staat): staat het element op het actieve diagram, dan wordt het daar
   * geselecteerd; anders verandert alleen de inspector. Naar een ander diagram ga je met
   * rechtsklik → *Toon gebruik ▸* of via "Gebruikt op" in de inspector.
   */
  const selecteer = () => {
    const ms = useModellerenStore.getState();
    ms.selecteerElement(profiel.id, elementId);
    if (actieveTabInfo().profiel?.id === profiel.id) menuBus.emit(`${profiel.menuPrefix}:selecteer-element`, elementId);
  };

  /**
   * De diagrammen waarop dit element staat, ook die van andere talen waar het als verwijzing staat
   * (met de taal erachter); kiezen opent of activeert de tab en selecteert het.
   */
  const toonGebruikItems = () => {
    const lijst = gebruikInHetProject(profiel.id, elementId);
    if (!lijst.length) return [{ label: "(op geen enkel diagram)", onClick: () => {} }];
    return lijst.map((d) => ({
      label: `${d.naam}${d.aantal > 1 ? ` (${d.aantal}×)` : ""}${d.taal ? ` — ${d.taal}` : ""}`,
      onClick: () => {
        const ms = useModellerenStore.getState();
        ms.openTab(d.profielId, d.id);
        const doel = getProfieltype(d.profielId);
        const sleutel = d.profielId === profiel.id ? elementId : vreemdeId(profiel.id, elementId);
        if (doel) setTimeout(() => menuBus.emit(`${doel.menuPrefix}:selecteer-element`, sleutel), 150);
      },
    }));
  };

  const commitNaam = (naam) => {
    setBewerk(false);
    const schoon = (naam || "").trim();
    if (schoon && schoon !== element.naam) {
      hernoemElement(profiel.useStore, profiel.descriptor, elementId, schoon);
    }
  };

  /**
   * "Uit de map halen" bestaat bewust niet voor elementen (waar zou hij
   * heen moeten?); wel verwijderen uit het model — achter een bevestiging,
   * met Ctrl+Z als vangnet (zundo).
   */
  const verwijderUitModel = async () => {
    const ok = await vraagBevestiging({
      titel: "Uit het model verwijderen",
      tekst:
        `"${element.naam || elementId}" uit het model verwijderen?\n` +
        "Dit haalt het element (en zijn connectoren) ook van alle diagrammen. Ctrl+Z maakt het ongedaan.",
      bevestig: "Verwijder",
      gevaar: true,
    });
    if (!ok) return;
    herplaatsUitwerking(elKey, plaatsingAlle[elKey] || null);
    profiel.useStore.getState().deleteElement(elementId);
    if (sleutel) plaatsDiagram(sleutel, null);
  };

  const ctx = (e) =>
    openCtxMenu(e, [
      { label: "Selecteer in inspector", onClick: selecteer },
      // Waar staat dit element? (Mark, 06-11; klikken springt niet meer zelf naar een diagram.)
      ...(element?.source ? [] : [{ label: `Toon gebruik (${gebruikInHetProject(profiel.id, elementId).length})`, items: toonGebruikItems() }]),
      { label: "Hernoemen", onClick: () => setBewerk(true) },
      // De handelingen van het type die geen voorkomen op een diagram nodig hebben (M3
      // `ActionType.withoutDiagram`, 11-12), bv. "Binnenkant maken" op een onderdeeldefinitie
      // (Schakeling). In één undo-stap, op het actieve diagram van deze taal als er een is.
      ...(() => {
        const acties = (et?.acties || []).filter((a) => a?.id && typeof a.doe === "function" && a.withoutDiagram);
        if (!acties.length || !profiel.useStore) return [];
        const doe = (a) =>
          inEenUndoStap(profiel.useStore, () => {
            const s = profiel.useStore.getState();
            if (s.elements[elementId]) a.doe(s.elements[elementId], { s, diagramId: s.actiefDiagramId || null, nodeId: null });
          });
        return [{ label: "Handelingen", items: acties.map((a) => ({ label: a.label || a.id, title: a.omschrijving, onClick: () => doe(a) })) }];
      })(),
      // Een diagram starten met dit element en zijn kinderen, of met de Ctrl-selectie (06-11).
      ...(() => {
        if (element?.source || profiel.klassiek || profiel.vasteDocumenten) return [];
        const sel = useModellerenStore.getState().multiSelectie;
        const metSelectie = sel.includes(multiSleutel)
          ? sel.filter((k) => k.startsWith(`el::${profiel.id}::`)).map((k) => k.slice(`el::${profiel.id}::`.length))
          : [];
        if (metSelectie.length > 1) return [{ label: `Nieuw diagram met de selectie (${metSelectie.length})`, onClick: () => nieuwDiagramMet(profiel, metSelectie) }];
        const n = (kinderen || []).length;
        return [{ label: n ? `Nieuw diagram hiermee (met ${n} ${n === 1 ? "kind" : "kinderen"})` : "Nieuw diagram hiermee", onClick: () => nieuwDiagramMet(profiel, [elementId]) }];
      })(),
      // Fase 0 (06-11). Een type dat zowel container als uitwerking-ouder is (vaste keuze, zie
      // STUDIO.md): wat het kan bevatten wordt een échte relatie ("Nieuw element hierin"), de
      // rest alleen ordening ("Nieuw element als uitwerking").
      ...(kanBevat
        ? nieuwMenu("hierin", nieuwElementItems({ filter: (p, t) => p.id === profiel.id && bevatTypen.includes(t), doe: (p, t) => maakElementInBoom(p, t, { containerId: elementId }) }))
        : []),
      // Een leeg diagram eronder (uitwerking), naast "Nieuw diagram hiermee" (Mark, 06-11).
      ...(kanUitwerking ? [{ label: "Nieuw diagram", items: nieuwDiagramItems(elKey) }, ...plakDiagramItems(elKey)] : []),
      ...(kanUitwerking
        ? nieuwMenu("als uitwerking", nieuwElementItems({ filter: (p, t) => !(p.id === profiel.id && bevatTypen.includes(t)), doe: (p, t) => maakElementInBoom(p, t, { ouderSleutel: elKey }) }))
        : []),
      ...(element?.source || !boomRelatiesVan(elements, typenPerId(profiel), profiel.descriptor?.hierarchie, elementId).length
        ? []
        : [{ label: "Uit de container halen", onClick: () => {
            profiel.hangOmOnder(elementId, null);
            // Waar moet hij heen? Naar de map van zijn vroegere container, zodat hij zichtbaar blijft.
            const ms = useModellerenStore.getState();
            const { ouderVan } = bepaalHierarchie(profiel, elements);
            const top = topVoorouder(ouderVan, elementId);
            const map = ms.plaatsing[elementKey(profiel.id, top)] || null;
            if (map) ms.plaatsDiagram(elementKey(profiel.id, elementId), map);
          } }]),
      ...(sleutel
        ? [
            { label: "Omhoog", onClick: () => useModellerenStore.getState().schuifPlaatsing(sleutel, "omhoog") },
            { label: "Omlaag", onClick: () => useModellerenStore.getState().schuifPlaatsing(sleutel, "omlaag") },
            {
              label: "Verplaats naar",
              items: verplaatsNaarItems((mapId) => {
                if (mapId) meeTeNemen(sleutel).forEach((k) => plaatsDiagram(k, mapId));
              }),
            },
          ]
        : []),
      { sep: true },
      { label: "Verwijderen uit model…", onClick: verwijderUitModel },
      { sep: true },
      // Assistent over de map waar dit element staat, met dit element als onderwerp (AI-2 stap 1b).
      {
        label: "✨ Vraag de assistent…",
        onClick: () => {
          const mapId = useModellerenStore.getState().plaatsing[sleutel || elementKey(profiel.id, elementId)] || null;
          const mapNaam = mapId ? useModellerenStore.getState().mappen[mapId]?.naam || "" : "";
          menuBus.emit("assistent:open", { soort: "model", mapId, mapNaam, focus: { profielId: profiel.id, elementId } });
        },
      },
      ...(element && veldCompartimenten(profiel.descriptor, element.elementType).length
        ? [{ label: "✨ Velden toevoegen met de assistent…", onClick: () => menuBus.emit("assistent:open", { soort: "velden", profielId: profiel.id, elementId }) }]
        : []),
      ...meldItems({
        pad: meldPad(useModellerenStore.getState().plaatsing[sleutel || elementKey(profiel.id, elementId)], element?.naam || elementId),
        onderwerpid: `${profiel.id}/${elementId}`,
      }),
    ]);

  return (
    <div>
      <div
        ref={rijRef}
        className={"studio-project__elementrij" + (flitst ? " is-flits" : "") + ((kanUitwerking || kanBevat) && dropUit.over ? " is-dropdoel" : "")}
        style={{ paddingLeft: diepte ? diepte * 12 : 0 }}
        data-testid={"boom-el-" + elementId}
        {...(kanUitwerking || kanBevat ? dropUit.props : {})}
      >
        {kinderen.length > 0 || uitwerking.length > 0 ? (
          <button type="button" className="studio-project__caret" onClick={() => setDicht(!isDicht)}>
            {isDicht ? "▸" : "▾"}
          </button>
        ) : (
          <span className="studio-project__caret" />
        )}
        {bewerk ? (
          // Zelfde "regel" als de knop (klasse, padding, icoon), zodat het
          // invoerveld precies op de plek van de naam staat en meeloopt met
          // de diepte in de boom.
          <span className="studio-project__diagram studio-project__element" style={{ display: "flex", alignItems: "center" }}>
            <span className="studio-project__regel-profiel" style={{ color: stijl.kleur || "inherit" }}>
              {et ? <TypeIcoon elementType={et} maat={13} /> : <ProfielIcoon profiel={profiel} />}
            </span>
            <input
              className="studio-project__mapnaam-invoer"
              style={{ flex: 1, minWidth: 0, font: "inherit" }}
              defaultValue={element.naam || ""}
              autoFocus
              onFocus={(e) => e.target.select()}
              onBlur={(e) => commitNaam(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter" || e.key === "Escape") focusTerug(e);
                if (e.key === "Enter") commitNaam(e.target.value);
                else if (e.key === "Escape") setBewerk(false);
              }}
            />
          </span>
        ) : (
          <button
            type="button"
            data-boomsleutel={"el:" + elementKey(profiel.id, elementId)}
            className={
              "studio-project__diagram studio-project__element" +
              (inMulti ? " is-multi" : "") +
              (isSelectie && !inMulti ? " is-selectie" : "")
            }
            data-sleutel={multiSleutel}
            onMouseDown={(e) => {
              if (e.shiftKey) e.preventDefault();
            }}
            onClick={(e) => {
              if (e.shiftKey) useModellerenStore.getState().selecteerBereik(multiSleutel, rijenInLijst(e.currentTarget));
              else if (e.ctrlKey || e.metaKey) toggleMulti(multiSleutel);
              else if (isSelectie && !inMulti) klikHernoem.plan();
              else {
                wisMulti();
                selecteer();
              }
            }}
            onDoubleClick={() => {
              klikHernoem.annuleer();
              setBewerk(true);
            }}
            onContextMenu={ctx}
            title={`${element.naam || elementId} — ${et?.label || "element"} (${profiel.label}; klik = eigenschappen, nog eens klikken of F2 = hernoemen${kanUitwerking ? "; sleep hier een diagram of element in als uitwerking" : ""})`}
            // Ook kinderen in de hiërarchie (elementen onder een package /
            // V3-domein, GE's onder hun entiteit) zijn sleepbaar naar een
            // diagram. Ze hebben geen eigen plaatsing, dus alleen de
            // canvas-referentie gaat mee; het lidmaatschap van het domein blijft
            // ongemoeid (gemeld 2026-10-12: "ik kan alleen de map op het
            // diagram plaatsen").
            draggable
            onDragStart={(e) => {
              // Verplaatsen binnen de boom alleen voor rijen met een eigen plaatsing.
              if (sleutel) e.dataTransfer.setData(PLAATSING_MIME, meeTeNemen(sleutel).join("\n"));
              // Elk element (ook een kind) kan in een container of map gesleept worden (06-11).
              e.dataTransfer.setData(BOOM_ELEMENT_MIME, JSON.stringify({ profielId: profiel.id, elementId }));
              // Canvas-referentie: plaatsen op een diagram, of cross-profiel op
              // een canvas-node droppen (bv. levenslijn typeren) — zie ELEMENT_REF_MIME.
              // Met de Ctrl-selectie gaan alle geselecteerde elementen van deze taal mee; met Ctrl
              // (of Alt) bij het begin van het slepen ook hun kinderen in de boom (Mark, 06-11:
              // "Ctrl slepen = inclusief kinderen").
              const sel = useModellerenStore.getState().multiSelectie;
              const prefix = `el::${profiel.id}::`;
              const ids = sel.includes(multiSleutel) ? sel.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)) : [elementId];
              const metKinderen = e.ctrlKey || e.metaKey || e.altKey;
              const alle = metKinderen ? [...new Set(ids.flatMap((eid) => [eid, ...(kinderenVanAlle(profiel, eid))]))] : ids;
              e.dataTransfer.setData(ELEMENT_REF_MIME, JSON.stringify({ profielId: profiel.id, elementId, ...(alle.length > 1 ? { elementIds: alle } : {}) }));
              // copyMove ook voor een kind: in de boom kan het naar een container of map (06-11).
              e.dataTransfer.effectAllowed = "copyMove";
            }}
          >
            <span className="studio-project__regel-profiel" style={{ color: stijl.kleur || "inherit" }}>
              {et ? <TypeIcoon elementType={et} maat={13} /> : <ProfielIcoon profiel={profiel} />}
            </span>
            <span>{weergaveNaam(element, et)}</span>
            {/* Op geen enkel diagram (melding #5, Hugo, 16-10). Sinds 06-11 kun je elementen in de
                boom maken; dan is "nog op geen diagram" gewoon, geen fout. Daarom geen cursief meer
                maar een rustig teken met uitleg; weghalen blijft veilig. */}
            {ongebruikt && (
              <span className="studio-project__geen-diagram" data-testid="geen-diagram" title="Staat (nog) op geen diagram. Dat mag: zet het op een diagram wanneer je wilt. Weghalen verandert geen diagram.">
                ◌
              </span>
            )}
          </button>
        )}
      </div>
      {!isDicht &&
        kinderen.map((kindId) => (
          <ElementRegel key={kindId} profiel={profiel} elementId={kindId} diepte={diepte + 1} />
        ))}
      {/* Uitwerking: diagrammen (eerst) en elementen uit welke taal ook, onder dit element. */}
      {!isDicht && uitwerking.length > 0 && (
        <div className="studio-project__uitwerking" data-lijst>
          {uitwerking.filter((k) => !isElementKey(k)).map((k) => (
            <GeplaatstItem key={k} sleutel={k} />
          ))}
          {uitwerking.filter(isElementKey).map((k) => (
            <GeplaatstItem key={k} sleutel={k} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Eén geplaatste boomregel: diagram- of element-sleutel. Concept-besluit
 * (2026-07-12): een diagram is GEEN map — het toont elementen alleen maar,
 * en elementen staan typisch op meerdere diagrammen. In de boom is een
 * diagram dus een gewoon blad-element, visueel exact gelijkwaardig aan de
 * andere regels (zelfde chevron-kolom, nooit kinderen).
 */
function GeplaatstItem({ sleutel }) {
  if (isElementKey(sleutel)) {
    const [, profielId, elementId] = sleutel.split("::");
    const profiel = getProfieltype(profielId);
    if (!profiel) return null;
    return <GeplaatstElement profiel={profiel} elementId={elementId} sleutel={sleutel} />;
  }
  const [profielId, diagramId] = sleutel.split("::");
  const profiel = getProfieltype(profielId);
  if (!profiel) return null;
  return <GeplaatstDiagram profiel={profiel} diagramId={diagramId} />;
}

/**
 * Een element met een eigen plaats in de boom. Hangt het (ook) via een boomrelatie onder een
 * ouder die zelf in de boom staat, dan toont de boom het alleen daar (Mark, 06-11: "control sleep
 * ENT en daarna control Z een paar keer leverde een kopie op"). De relatie zit in het model en de
 * plaats in de structuur; elk heeft een eigen Ctrl+Z, dus een oude plaats kan terugkomen terwijl
 * de relatie blijft. De plaats blijft bewaard: valt de relatie weg, dan staat het element weer in
 * die map.
 */
function GeplaatstElement({ profiel, elementId, sleutel }) {
  const elements = profiel.useStore((s) => s.elements);
  const plaatsing = useModellerenStore((s) => s.plaatsing);
  const { ouderVan } = bepaalHierarchie(profiel, elements);
  if (ouderVan.has(elementId)) {
    const top = topVoorouder(ouderVan, elementId);
    if (top !== elementId && plaatsing[elementKey(profiel.id, top)]) return null;
  }
  return <ElementRegel profiel={profiel} elementId={elementId} sleutel={sleutel} />;
}

function GeplaatstDiagram({ profiel, diagramId }) {
  const diagram = profiel.useStore((s) => s.diagrams[diagramId]);
  if (!diagram) return null;
  return (
    <div className="studio-project__elementrij">
      <span className="studio-project__caret" />
      <DiagramRegel profiel={profiel} diagram={diagram} inMap />
    </div>
  );
}

// Index van de boom: submappen per ouder en inhoud per map, één keer per
// stand van `mappen`/`plaatsing` (beide immutable, dus de referentie is de
// sleutel). Zonder index liep elke map álle mappen en plaatsingen door — bij
// de Zandbak 1.900 × 12.000 per hertekening (gemeten 10-10).
const _boomIndexCache = new WeakMap(); // mappen → {plaatsing, kinderen, inhoud}
function boomIndex(mappen, plaatsing) {
  const hit = _boomIndexCache.get(mappen);
  if (hit && hit.plaatsing === plaatsing) return hit;
  const kinderen = new Map();
  for (const m of Object.values(mappen)) {
    const k = m.ouderId || null;
    if (!kinderen.has(k)) kinderen.set(k, []);
    kinderen.get(k).push(m);
  }
  for (const lijst of kinderen.values()) lijst.sort(opVolgorde);
  const inhoud = new Map();
  for (const [key, mapId] of Object.entries(plaatsing)) {
    if (!inhoud.has(mapId)) inhoud.set(mapId, []);
    inhoud.get(mapId).push(key);
  }
  const uit = { plaatsing, kinderen, inhoud };
  _boomIndexCache.set(mappen, uit);
  return uit;
}
const GEEN = [];

/**
 * Het zicht op de boom (boomZicht.js, stap 9 deel 2): null = de hele boom (Modelleren); anders
 * `{talen, mappen}` — alleen de mappen in het zicht en daarin alleen de diagrammen en elementen van
 * die talen (de activiteiten Profielen en Transformaties, projectZicht.jsx).
 */
const BoomZichtCtx = React.createContext(null);

function Map_({ map, diepte }) {
  const zicht = React.useContext(BoomZichtCtx);
  const mappen = useModellerenStore((s) => s.mappen);
  const mapOpen = useModellerenStore((s) => s.mapOpen);
  const plaatsing = useModellerenStore((s) => s.plaatsing);
  const toggleMap = useModellerenStore((s) => s.toggleMap);
  const nieuweMap = useModellerenStore((s) => s.nieuweMap);
  const hernoemMap = useModellerenStore((s) => s.hernoemMap);
  const verwijderMap = useModellerenStore((s) => s.verwijderMap);
  const plaatsDiagram = useModellerenStore((s) => s.plaatsDiagram);
  const verplaatsMap = useModellerenStore((s) => s.verplaatsMap);

  // Standaard open tot twee niveaus diep; dieper standaard dicht (een EA-import
  // maakt honderden geneste mappen; alles open tekende 100.000 DOM-knopen).
  const open = mapOpen[map.id] ?? standaardMapOpen(diepte);
  const index = boomIndex(mappen, plaatsing);
  const alleKinderen = index.kinderen.get(map.id) || GEEN;
  const alleInhoud = index.inhoud.get(map.id) || GEEN;
  const kinderen = zicht ? alleKinderen.filter((m) => zicht.mappen.has(m.id)) : alleKinderen;
  const inhoud = zicht ? alleInhoud.filter((k) => inZicht(zicht, k)) : alleInhoud;
  const selecteerMap = useModellerenStore((s) => s.selecteerMap);
  const mapSelectie = useModellerenStore((s) => s.mapSelectie);
  const [bewerk, setBewerk] = React.useState(false);
  useHernoemDoel("map:" + map.id, () => setBewerk(true));
  const klikHernoem = useKlikHernoem(() => setBewerk(true));
  const drop = useDrop({
    // Boomregel(s): één sleutel, of de hele multiselectie (regel per regel).
    [PLAATSING_MIME]: (data) => data.split("\n").forEach((key) => plaatsDiagram(key, map.id)),
    // Andere map: omhangen (met cyclus-check in de store).
    [MAP_MIME]: (id) => verplaatsMap(id, map.id),
    // Een element uit de boom zonder eigen plaatsing (een kind in een container): uit de
    // container halen (de relatie gaat weg) en in deze map zetten (06-11).
    [BOOM_ELEMENT_MIME]: (rauw) => {
      try {
        const { profielId, elementId } = JSON.parse(rauw);
        const p = getProfieltype(profielId);
        if (!p) return;
        const st = p.useStore.getState();
        if (boomRelatiesVan(st.elements, typenPerId(p), p.descriptor?.hierarchie, elementId).length) p.hangOmOnder(elementId, null);
        plaatsDiagram(elementKey(profielId, elementId), map.id);
      } catch { /* ignore */ }
    },
    // Element(en) uit de ElementenBrowser (van het actieve tab-profiel);
    // een Ctrl-klik-multiselectie komt als bundel (elementIds). Een
    // hiërarchie-kind (GE) kan niet los geplaatst worden: we plaatsen zijn
    // top-voorouder (ENT) — de kinderen reizen als boomregels vanzelf mee.
    [ELEMENT_MIME]: (rauw) => {
      try {
        const { elementId, elementIds } = JSON.parse(rauw);
        const { profiel } = actieveTabInfo();
        if (!profiel) return;
        const ids = elementIds?.length ? elementIds : elementId ? [elementId] : [];
        plaatsElementenInMap(profiel, ids, map.id);
      } catch { /* ignore */ }
    },
  });

  // Nieuwe submap: meteen aanmaken en inline hernoemen (geen prompt); de
  // ouder gaat open zodat je de nieuwe regel ziet.
  const nieuweSubmap = () => {
    const ms = useModellerenStore.getState();
    const id = ms.nieuweMap("Nieuwe map", map.id);
    if (!open) toggleMap(map.id);
    ms.vraagHernoem("map:" + id);
  };
  // Verwijderen = de map mét alles erin (diagrammen, elementen, submappen),
  // achter een dubbele bevestiging; "opheffen" laat de inhoud naar het niveau
  // erboven vallen (dat gaf chaos als standaard — Mark, 09-10).
  const verwijder = () => verwijderMapMetInhoud(map);
  const opheffen = async () => {
    const ok = await vraagBevestiging({
      titel: "Map opheffen",
      tekst: `Map "${map.naam}" opheffen? De inhoud valt terug naar het niveau erboven.`,
      bevestig: "Opheffen",
      gevaar: true,
    });
    if (ok) verwijderMap(map.id);
  };
  const schuifMap = useModellerenStore((s) => s.schuifMap);
  const ctx = (e) =>
    openCtxMenu(e, [
      { label: "Nieuw diagram", items: nieuwDiagramItems(map.id) },
      ...plakDiagramItems(map.id),
      // Fase 0 (06-11): een element zonder diagram, meteen in deze map.
      ...nieuwMenu("", nieuwElementItems({ doe: (p, et) => maakElementInBoom(p, et, { ouderSleutel: map.id }) })),
      { label: "Nieuwe submap…", onClick: nieuweSubmap },
      { label: "Hernoemen", onClick: () => setBewerk(true) },
      // Branch van deze map (10-11): een afgeleid project met deze map als context.
      { label: "Branch maken…", onClick: () => maakBranchVanMap(map) },
      { label: "Eigenschappen", onClick: () => selecteerMap(map.id) },
      { sep: true },
      // Deze map met al zijn submappen in één keer open of dicht (Mark, 09-12).
      { label: "Alles openen", onClick: () => useModellerenStore.getState().zetMapMetSubmappenOpen(map.id, true) },
      { label: "Alles sluiten", onClick: () => useModellerenStore.getState().zetMapMetSubmappenOpen(map.id, false) },
      { sep: true },
      {
        label: "Transformeren",
        items: [
          { label: "Importeren…", onClick: () => useTransformStore.getState().openen(map.id, "import") },
          { label: "Transformeren…", onClick: () => useTransformStore.getState().openen(map.id, "transform") },
          { label: "Exporteren…", onClick: () => useTransformStore.getState().openen(map.id, "export") },
        ],
      },
      // Documentsjablonen: een document uit deze map (use case-overzicht,
      // gegevenswoordenboek, …) — de "Document: …"-generatoren onder Exporteren.
      { label: "Document maken…", onClick: () => useTransformStore.getState().openen(map.id, "export") },
      { sep: true },
      { label: "✨ Vraag de assistent…", onClick: () => menuBus.emit("assistent:open", { soort: "model", mapId: map.id, mapNaam: map.naam }) },
      ...meldItems({ pad: meldPad(map.id), onderwerpid: `map/${map.id}` }),
      { sep: true },
      { label: "Omhoog", onClick: () => schuifMap(map.id, "omhoog") },
      { label: "Omlaag", onClick: () => schuifMap(map.id, "omlaag") },
      {
        label: "Verplaats naar",
        items: verplaatsNaarItems((mapId) => verplaatsMap(map.id, mapId), {
          bovenaan: map.ouderId ? { label: "(wortel)" } : null,
          uitgesloten: nazatenVan(useModellerenStore.getState().mappen, map.id),
        }),
      },
      { sep: true },
      { label: "Opheffen (inhoud naar het niveau erboven)…", onClick: opheffen },
      { label: "Verwijderen met inhoud…", onClick: verwijder },
    ]);

  const commitNaam = (naam) => {
    setBewerk(false);
    const schoon = (naam || "").trim();
    if (schoon && schoon !== map.naam) hernoemMap(map.id, schoon);
  };

  return (
    <div className="studio-project__map" style={{ marginLeft: diepte ? 12 : 0 }}>
      <div
        data-boomsleutel={"map:" + map.id}
        className={
          "studio-project__mapkop" +
          (drop.over ? " is-dropdoel" : "") +
          (mapSelectie === map.id ? " is-selectie" : "")
        }
        draggable={!bewerk}
        onDragStart={(e) => {
          e.dataTransfer.setData(MAP_MIME, map.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onContextMenu={ctx}
        {...drop.props}
      >
        <button type="button" className="studio-project__caret" onClick={() => toggleMap(map.id)}>
          {open ? "▾" : "▸"}
        </button>
        <span className="studio-project__mapstip" style={{ background: map.kleur || "var(--s-fg-muted)" }} />
        {bewerk ? (
          <input
            className="studio-project__mapnaam-invoer"
            defaultValue={map.naam}
            autoFocus
            onFocus={(e) => e.target.select()}
            onBlur={(e) => commitNaam(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter" || e.key === "Escape") focusTerug(e);
              if (e.key === "Enter") commitNaam(e.target.value);
              else if (e.key === "Escape") setBewerk(false);
            }}
          />
        ) : (
          <span
            className="studio-project__mapnaam"
            onClick={() => {
              if (mapSelectie === map.id) klikHernoem.plan();
              else selecteerMap(map.id);
            }}
            onDoubleClick={() => {
              klikHernoem.annuleer();
              setBewerk(true);
            }}
            title="Klik = eigenschappen; nog eens klikken, F2, dubbelklik of ✎ = hernoemen; sleep = verplaatsen; rechtsklik = menu"
          >
            {map.naam}
          </span>
        )}
        <button type="button" className="studio-project__nieuw" title="Hernoemen" onClick={() => setBewerk(true)}>
          ✎
        </button>
        <button type="button" className="studio-project__nieuw" title="Nieuwe submap" onClick={nieuweSubmap}>
          ＋
        </button>
        <button
          type="button"
          className="studio-project__nieuw"
          title="Map verwijderen, met inhoud (dubbele bevestiging)"
          onClick={verwijder}
        >
          ×
        </button>
      </div>
      {open && (
        <div data-lijst>
          {/* Volgorde zoals EA: eerst de diagrammen, dan de submappen, dan de
              elementen (Mark, 10-10: diagrammen verdwenen onder lange pools). */}
          {inhoud.filter((k) => !isElementKey(k)).map((k) => (
            <GeplaatstItem key={k} sleutel={k} />
          ))}
          {kinderen.map((m) => (
            <Map_ key={m.id} map={m} diepte={diepte + 1} />
          ))}
          {inhoud.filter(isElementKey).map((k) => (
            <GeplaatstItem key={k} sleutel={k} />
          ))}
          {kinderen.length === 0 && inhoud.length === 0 && (
            <div className="studio-project__leeg">sleep hier diagrammen of elementen in</div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Diagrammen van één profiel die in geen map staan: die staan in de root van de projectboom, onder
 * de mappen (Mark 16-11; was de kop "Niet ingedeeld"). Het projectformaat verandert niet: geen
 * plaatsing = root. Een nieuw diagram van de startpagina of de ＋ bij "Mappen" komt dus hier.
 */
function RootDiagrammen({ profiel }) {
  const diagrams = profiel.useStore((s) => s.diagrams);
  const plaatsing = useModellerenStore((s) => s.plaatsing);
  const entries = Object.values(diagrams)
    .filter((d) => isWees(plaatsing, tabId(profiel.id, d.id)))
    .sort((a, b) => (a.naam || "").localeCompare(b.naam || "", "nl"));
  return entries.map((d) => <DiagramRegel key={d.id} profiel={profiel} diagram={d} metIcoon />);
}

// Scrollpositie van de projectboom, buiten React: de boom is je navigatie
// en moet blijven staan — ook als de sidebar hermonteert (profielwissel van
// de actieve tab) of de elementen-sectie eronder verschijnt.
let _projectScroll = 0;

// ── Diagrambundels in de zijbalk (Mark, 06-11) ─────────────────────
/** Vraag een naam en bewaar de open tabs als eigen bundel. */
async function bewaarOpenTabsAlsBundel() {
  const ms = useModellerenStore.getState();
  if (!ms.tabs.length) return;
  const naam = await vraagNaam({
    titel: "Bewaar als diagrambundel",
    label: `Naam van de bundel (${ms.tabs.length} ${ms.tabs.length === 1 ? "diagram" : "diagrammen"})`,
    waarde: "Nieuwe bundel",
    bevestig: "Bewaar",
  });
  if (naam) ms.bewaarBundel(naam);
}

/** Bundels in weergavevolgorde: eerst de gedeelde (op volgorde), dan de eigen. */
function bundelLijst(s) {
  const gedeeld = Object.values(s.bundels || {}).sort(opVolgorde).map((b) => ({ ...b, gedeeld: true }));
  return [...gedeeld, ...(s.mijnBundels || []).map((b) => ({ ...b, gedeeld: false }))];
}

function bundelMenuItems(b) {
  const ms = useModellerenStore.getState();
  const items = [
    { label: "Openen (bij de open tabs)", onClick: () => ms.openBundel(b) },
    {
      label: "Vervang door de open tabs",
      onClick: () => {
        const s = useModellerenStore.getState();
        if (s.tabs.length) s.wijzigBundel(b.id, { tabs: s.tabs.map(({ profielId, diagramId }) => ({ profielId, diagramId })) }, b.gedeeld);
      },
    },
    {
      label: "Hernoemen…",
      onClick: async () => {
        const naam = await vraagNaam({ titel: "Hernoem bundel", label: "Naam", waarde: b.naam, bevestig: "Hernoem" });
        if (naam && naam !== b.naam) ms.wijzigBundel(b.id, { naam }, b.gedeeld);
      },
    },
    b.gedeeld
      ? { label: "Kopieer naar mijn bundels", onClick: () => ms.kopieerBundel(b.id) }
      : { label: "Deel met het project", onClick: () => ms.deelBundel(b.id) },
    { sep: true },
    {
      label: "Verwijderen…",
      onClick: async () => {
        const ok = await vraagBevestiging({
          titel: "Bundel verwijderen",
          tekst: b.gedeeld
            ? `De gedeelde bundel "${b.naam}" verdwijnt voor iedereen in het project. De diagrammen blijven.`
            : `De bundel "${b.naam}" verdwijnt. De diagrammen blijven.`,
          bevestig: "Verwijder",
          gevaar: true,
        });
        if (ok) ms.verwijderBundel(b.id, b.gedeeld);
      },
    },
  ];
  return items;
}

function BundelSectie() {
  const bundels = useModellerenStore((s) => s.bundels);
  const mijnBundels = useModellerenStore((s) => s.mijnBundels);
  const aantalTabs = useModellerenStore((s) => s.tabs.length);
  const lijst = bundelLijst({ bundels, mijnBundels });
  return (
    <div className="studio-bundels" data-testid="bundels">
      <div className="studio-project__kop">
        <span className="studio-project__naam" title="Diagrambundels: een benoemde set diagrammen. Eigen bundels staan in je werkruimte; gedeelde (👥) horen bij het project.">
          Bundels
        </span>
        <button
          type="button"
          className="studio-project__nieuw"
          title={aantalTabs ? "Bewaar de open tabs als bundel" : "Open eerst diagrammen; die bewaar je dan als bundel"}
          disabled={!aantalTabs}
          data-testid="bundel-bewaar"
          onClick={bewaarOpenTabsAlsBundel}
        >
          ＋
        </button>
      </div>
      {lijst.map((b) => (
        <button
          key={(b.gedeeld ? "g:" : "e:") + b.id}
          type="button"
          className="studio-project__diagram studio-bundel"
          data-bundel={b.id}
          title={`${b.naam} — ${b.tabs.length} ${b.tabs.length === 1 ? "diagram" : "diagrammen"}${b.gedeeld ? ", gedeeld in het project" : ", van jou"} (klik = openen bij de open tabs, rechtsklik = meer)`}
          onClick={() => useModellerenStore.getState().openBundel(b)}
          onContextMenu={(e) => openCtxMenu(e, bundelMenuItems(b))}
        >
          <span className="studio-bundel__icoon" aria-hidden="true">{b.gedeeld ? "👥" : "🗂"}</span>
          <span className="studio-bundel__naam">{b.naam}</span>
          <span className="studio-bundel__aantal">{b.tabs.length}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * De projectboom. `talen` (optioneel) maakt er een zicht van: alleen wat bij die talen hoort
 * (boomZicht.js; de activiteiten Profielen en Transformaties, projectZicht.jsx).
 * @param {{talen?: string[]|null}} [props]
 */
function Sidebar({ talen = null } = {}) {
  useSyncExternalStore(abonneerOpProfieltypen, profieltypenVersie);
  const beheer = useBeheerZicht();
  zetBeheerZicht(beheer);
  // Een zicht op vaste talen (Profielen, Transformaties) negeert de keuze van de gebruiker; de
  // gewone boom toont wat aan staat of in dit project in gebruik is (profielsets.js).
  const keuze = useProfielkeuze();
  useTalenInGebruik(talen ? null : keuze);
  const alleProfielen = talen ? zichtbareProfielen(getProfieltypen(), beheer) : aangebodenProfielen(getProfieltypen(), beheer, keuze);
  const profielen = talen ? alleProfielen.filter((p) => talen.includes(p.id)) : alleProfielen;
  const scrollRef = React.useRef(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = _projectScroll;
    const onScroll = () => {
      _projectScroll = el.scrollTop;
    };
    el.addEventListener("scroll", onScroll);
    return () => el.removeEventListener("scroll", onScroll);
  }, []);
  const mappen = useModellerenStore((s) => s.mappen);
  const nieuweMap = useModellerenStore((s) => s.nieuweMap);
  const plaatsDiagram = useModellerenStore((s) => s.plaatsDiagram);
  const actieveTab = useModellerenStore((s) => s.actieveTab);
  const tabs = useModellerenStore((s) => s.tabs);
  const verplaatsMap = useModellerenStore((s) => s.verplaatsMap);
  const plaatsingVoorZicht = useModellerenStore((s) => s.plaatsing);
  const gebruikteRegels = useModellerenStore((s) => s.gebruikt);
  const talenSleutel = talen ? talen.join("|") : "";
  const zicht = React.useMemo(
    () => (talen ? { talen: new Set(talen), mappen: mappenInZicht(mappen, plaatsingVoorZicht, talen) } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [talenSleutel, mappen, plaatsingVoorZicht]
  );
  const rootMappen = Object.values(mappen).filter((m) => !m.ouderId && (!zicht || zicht.mappen.has(m.id))).sort(opVolgorde);
  // Droppen op de "Mappen"-kop (of het vlak eronder): een map hangt terug aan de root, een diagram
  // gaat uit zijn map naar de root. Elementen niet: die hebben geen plek in de root (verwijderen
  // kan wél, via het contextmenu — met bevestiging).
  const naarRoot = (data) =>
    data.split("\n").forEach((key) => {
      if (!isElementKey(key)) plaatsDiagram(key, null);
    });
  const drop = useDrop({ [PLAATSING_MIME]: naarRoot });
  const dropWortel = useDrop({ [MAP_MIME]: (id) => verplaatsMap(id, null), [PLAATSING_MIME]: naarRoot });

  // Auto-scroll tijdens slepen: met "iets in de hand" tegen de boven- of
  // onderrand duwen scrollt de boom mee (anders zijn hoger gelegen mappen
  // onbereikbaar als sleepdoel).
  const dragScroll = (e) => {
    const el = scrollRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (e.clientY < r.top + 40) el.scrollTop -= 14;
    else if (e.clientY > r.bottom - 40) el.scrollTop += 14;
  };

  // "Verwijder uit model" vanaf het canvas (Ctrl+Delete) of de inspector: de
  // plek in de boom gaat mee weg, net als bij het boommenu. Eén structuur-
  // undo-stap voor de hele selectie.
  useEffect(
    () =>
      menuBus.on("studio:uit-model-verwijderd", ({ profielId, elementIds = [] } = {}) => {
        // Wat als uitwerking onder zo'n element hing, valt terug naar zijn ouder.
        for (const eid of elementIds) {
          const k = elementKey(profielId, eid);
          herplaatsUitwerking(k, useModellerenStore.getState().plaatsing[k] || null);
        }
        const s = useModellerenStore.getState();
        const keys = elementIds.map((eid) => elementKey(profielId, eid)).filter((k) => s.plaatsing[k]);
        if (keys.length) s.plaatsMeerdere(keys, null);
      }),
    []
  );

  // Dubbelklik op een element met `uitwerking` op het canvas (zonder
  // gedragDiagramId): open de eerste uitwerking die in de boom onder het element hangt.
  useEffect(
    () =>
      menuBus.on("studio:open-uitwerking", ({ profielId, elementId, uit } = {}) => {
        const s = useModellerenStore.getState();
        const key = elementKey(profielId, elementId);
        const eerste = Object.entries(s.plaatsing).find(([k, o]) => o === key && !isElementKey(k));
        if (!eerste) return;
        const [pid, did] = eerste[0].split("::");
        if (!getProfieltype(pid)?.useStore?.getState?.().diagrams?.[did]) return;
        if (uit) uit.gevonden = true; // synchroon terug naar het canvas: niet hernoemen
        s.openTab(pid, did);
      }),
    []
  );

  // Boomregel (BOOM-1): een niet-ingedeeld element volgt het eerste geplaatste
  // diagram waarop het staat. Drie triggers: (1) een lokale modelwijziging —
  // nieuwe knopen op een diagram (paletknop, magic link, slepen uit de lijst,
  // import); (2) een diagram dat in een map komt (ook na een import); (3) het
  // laden (hydratatie) — de migratie van bestaande projecten. Niet bij andermans
  // operaties of tijdens een snapshot (isStil): die brengen hun plaatsing mee.
  useEffect(() => {
    const af = [];
    for (const p of getProfieltypen()) {
      if (p.klassiek || !p.useStore?.subscribe) continue;
      let vorige = p.useStore.getState().diagrams;
      af.push(
        p.useStore.subscribe((s) => {
          const na = s.diagrams;
          if (na === vorige) return;
          const voor = vorige;
          vorige = na;
          if (isStil() || !na) return;
          const veranderd = Object.keys(na).filter((id) => na[id] !== voor?.[id]);
          if (veranderd.length) plaatsBijDiagrammen(p, veranderd);
        })
      );
      // Al gehydrateerd vóór dit abonnement (profiel zonder persist, of HMR): nu opruimen;
      // anders doet de hydratatie-wijziging hierboven het.
      if (!p.useStore.persist?.hasHydrated || p.useStore.persist.hasHydrated()) plaatsBijDiagrammen(p, null);
    }
    let vorigePlaatsing = useModellerenStore.getState().plaatsing;
    af.push(
      useModellerenStore.subscribe((s) => {
        const na = s.plaatsing;
        if (na === vorigePlaatsing) return;
        const voor = vorigePlaatsing;
        vorigePlaatsing = na;
        if (isStil()) return;
        const perProfiel = new Map();
        for (const [key, mapId] of Object.entries(na || {})) {
          if (!mapId || isElementKey(key) || voor?.[key] === mapId) continue;
          const i = key.indexOf("::");
          if (i < 0) continue;
          const pid = key.slice(0, i);
          if (!perProfiel.has(pid)) perProfiel.set(pid, []);
          perProfiel.get(pid).push(key.slice(i + 2));
        }
        for (const [pid, ids] of perProfiel) {
          const p = getProfieltype(pid);
          if (p && !p.klassiek) plaatsBijDiagrammen(p, ids);
        }
      })
    );
    return () => af.forEach((f) => f?.());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profieltypenVersie()]);

  // "Zoek in projectboom" (rechtsklik op een canvas-element): klap de
  // map-keten open en laat de regel even oplichten.
  useEffect(
    () =>
      menuBus.on("studio:zoek-diagram-in-boom", ({ profielId, diagramId } = {}) => {
        if (!profielId || !diagramId) return;
        const s = useModellerenStore.getState();
        const sleutel = tabId(profielId, diagramId);
        const mapOpen = { ...s.mapOpen };
        const boomUitklap = { ...s.boomUitklap };
        // Ouder: een map, of (uitwerking) een element dat zelf weer in een map of onder een element hangt.
        let ouder = s.plaatsing[sleutel] || null;
        for (let i = 0; ouder && i < 24; i++) {
          if (isElementKey(ouder)) {
            boomUitklap[ouder] = Date.now();
            ouder = s.plaatsing[ouder] || null;
          } else {
            mapOpen[ouder] = true;
            ouder = s.mappen[ouder]?.ouderId || null;
          }
        }
        useModellerenStore.setState({ mapOpen, boomUitklap });
        s.flits("diag:" + sleutel);
      }),
    []
  );
  // Een eigen effect: samen met het vorige in één useEffect (gescheiden door een komma) was dit diens
  // tweede argument, en kwam er bij elke hertekening een luisteraar bij die nooit wegging (17-12).
  useEffect(
    () =>
      menuBus.on("studio:zoek-in-boom", ({ profielId, elementId } = {}) => {
        const p = getProfieltype(profielId);
        if (!p || !elementId) return;
        const { ouderVan } = bepaalHierarchie(p, p.useStore.getState().elements);
        const topId = topVoorouder(ouderVan, elementId);
        const sleutel = elementKey(profielId, topId);
        const s = useModellerenStore.getState();
        const mapId = s.plaatsing[sleutel];
        if (!mapId) return; // element woont (nog) niet in een map
        const mapOpen = { ...s.mapOpen };
        let cursor = mapId;
        while (cursor) {
          mapOpen[cursor] = true;
          cursor = s.mappen[cursor]?.ouderId || null;
        }
        // Een kind (onder een domein-package of entiteit) heeft geen eigen
        // plaatsing: klap de voorouders open en laat de kindregel zelf
        // oplichten, niet het domein (gemeld 2026-10-12: "NP zoeken levert het
        // domein op").
        if (topId !== elementId) {
          const nu = Date.now();
          const boomUitklap = { ...s.boomUitklap };
          for (let c = ouderVan.get(elementId), i = 0; c && i < 16; c = ouderVan.get(c), i++) {
            boomUitklap[elementKey(profielId, c)] = nu;
          }
          useModellerenStore.setState({ mapOpen, boomUitklap });
          s.flits("el:" + elementKey(profielId, elementId));
          return;
        }
        useModellerenStore.setState({ mapOpen });
        s.flits(sleutel);
      }),
    []
  );

  // Elementen-boom van het profiel van de actieve tab (vereist diens
  // Provider — die wrapt alle slots, dus ook deze sidebar).
  const tab = tabs.find((t) => t.id === actieveTab) || null;
  const profiel = tab ? getProfieltype(tab.profielId) : null;
  const Browser = profiel?.ElementenBrowser;
  // Hoogte van de elementenlijst onder de boom: versleepbaar (splitter) en
  // per browser bewaard — de vaste 45% liet de boom te krap (2026-10-07).
  const [elementenHoogte, setElementenHoogte] = React.useState(leesElementenHoogte);
  const startSplitter = (e) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = elementenHoogte;
    const ouder = e.currentTarget.parentElement;
    const maxH = Math.max(120, (ouder?.clientHeight || 600) - 120);
    const beweeg = (m) => setElementenHoogte(Math.max(80, Math.min(maxH, startH - (m.clientY - startY))));
    const klaar = () => {
      window.removeEventListener("pointermove", beweeg);
      window.removeEventListener("pointerup", klaar);
      setElementenHoogte((h) => {
        bewaarElementenHoogte(h);
        return h;
      });
    };
    window.addEventListener("pointermove", beweeg);
    window.addEventListener("pointerup", klaar);
  };

  const maakMap = () => {
    const ms = useModellerenStore.getState();
    const id = ms.nieuweMap("Nieuwe map");
    ms.vraagHernoem("map:" + id);
  };

  // Ctrl+Z / Ctrl+Y met de focus in de boom = structuur-undo/redo.
  // stopPropagation zodat de model-undo van het actieve profiel (globale
  // keydown-listener) niet óók afgaat.
  const structuurUndo = useModellerenStore((s) => s.structuurUndo);
  const structuurRedo = useModellerenStore((s) => s.structuurRedo);
  const onKey = (e) => {
    const doel = e.target;
    if (doel && (doel.tagName === "INPUT" || doel.tagName === "TEXTAREA" || doel.isContentEditable)) return;
    // F2 = hernoem de geselecteerde map, het geselecteerde diagram of het
    // geselecteerde element (de regel zelf toont het invoerveld, zie useHernoemDoel).
    if (e.key === "F2") {
      const s = useModellerenStore.getState();
      const sleutel = s.mapSelectie
        ? "map:" + s.mapSelectie
        : s.diagramSelectie
          ? "diag:" + tabId(s.diagramSelectie.profielId, s.diagramSelectie.diagramId)
          : s.elementSelectie
            ? "el:" + elementKey(s.elementSelectie.profielId, s.elementSelectie.elementId)
            : null;
      if (!sleutel) return;
      e.preventDefault();
      e.stopPropagation();
      s.vraagHernoem(sleutel);
      return;
    }
    // Pijltjes zonder modifier: door de zichtbare regels lopen (↑/↓), een
    // map sluiten of naar de ouder (←), een map openen of naar het eerste
    // kind (→) — zoals een verkenner. De zichtbare volgorde is de DOM-
    // volgorde van de regels met data-boomsleutel (dichte mappen renderen
    // hun inhoud niet). Enter opent een diagram.
    if (!e.ctrlKey && !e.metaKey && !e.altKey && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) {
      const s = useModellerenStore.getState();
      const huidig = s.mapSelectie
        ? "map:" + s.mapSelectie
        : s.diagramSelectie
          ? "diag:" + tabId(s.diagramSelectie.profielId, s.diagramSelectie.diagramId)
          : s.elementSelectie
            ? "el:" + elementKey(s.elementSelectie.profielId, s.elementSelectie.elementId)
            : null;
      const regels = [...e.currentTarget.querySelectorAll("[data-boomsleutel]")];
      if (!regels.length) return;
      const idx = regels.findIndex((r) => r.dataset.boomsleutel === huidig);
      const selecteer = (regel) => {
        const sl = regel?.dataset.boomsleutel;
        if (!sl) return;
        if (sl.startsWith("map:")) s.selecteerMap(sl.slice(4));
        else if (sl.startsWith("diag:")) {
          const [pid, did] = sl.slice(5).split("::");
          s.selecteerDiagram(pid, did);
        } else if (sl.startsWith("el:")) {
          const [, pid, eid] = sl.slice(3).split("::");
          s.selecteerElement(pid, eid);
          // Ook de inspector: die volgt de selectie van de actieve tab (zoals
          // een klik in de boom via selecteer-element). Alleen binnen het
          // profiel van de actieve tab — pijltjes wisselen geen tabs (gemeld
          // 2026-10-12: eigenschappen bleven leeg bij pijltjesnavigatie).
          const actief = s.tabs.find((t) => t.id === s.actieveTab);
          const profiel = actief?.profielId === pid ? getProfieltype(pid) : null;
          if (profiel?.menuPrefix) menuBus.emit(`${profiel.menuPrefix}:selecteer-element`, eid);
        }
        regel.scrollIntoView({ block: "nearest" });
      };
      const mapOpenVan = (id) => isMapOpen(s, id);
      let doel = null;
      if (e.key === "ArrowDown") doel = regels[idx < 0 ? 0 : Math.min(idx + 1, regels.length - 1)];
      else if (e.key === "ArrowUp") doel = regels[idx < 0 ? 0 : Math.max(idx - 1, 0)];
      else if (e.key === "ArrowRight") {
        if (idx < 0) doel = regels[0];
        else if (huidig.startsWith("map:") && !mapOpenVan(huidig.slice(4))) s.toggleMap(huidig.slice(4));
        else doel = regels[Math.min(idx + 1, regels.length - 1)];
      } else if (e.key === "ArrowLeft") {
        if (idx < 0) return;
        const regel = regels[idx];
        if (huidig.startsWith("map:") && mapOpenVan(huidig.slice(4))) s.toggleMap(huidig.slice(4));
        else {
          // Naar de ouder-map: de dichtstbijzijnde map-regel vóór deze regel
          // die deze regel omsluit (.studio-project__map bevat zijn inhoud).
          const ouderMap = regel.closest(".studio-project__map")?.parentElement?.closest(".studio-project__map");
          const eigenMap = regel.classList.contains("studio-project__mapkop") ? ouderMap : regel.closest(".studio-project__map");
          doel = eigenMap?.querySelector(":scope > .studio-project__mapkop[data-boomsleutel]") || null;
        }
      } else if (e.key === "Enter") {
        if (huidig?.startsWith("diag:")) {
          const [pid, did] = huidig.slice(5).split("::");
          s.openTab(pid, did);
        } else if (huidig?.startsWith("map:")) s.toggleMap(huidig.slice(4));
        else return;
      }
      if (doel) selecteer(doel);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // Ctrl+↑/↓ = de geselecteerde regel (map, diagram, element) een plek
    // omhoog/omlaag tussen zijn broers (ook via het contextmenu).
    if ((e.ctrlKey || e.metaKey) && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      const s = useModellerenStore.getState();
      const richting = e.key === "ArrowUp" ? "omhoog" : "omlaag";
      if (s.mapSelectie) s.schuifMap(s.mapSelectie, richting);
      else if (s.diagramSelectie) s.schuifPlaatsing(tabId(s.diagramSelectie.profielId, s.diagramSelectie.diagramId), richting);
      else if (s.elementSelectie) s.schuifPlaatsing(elementKey(s.elementSelectie.profielId, s.elementSelectie.elementId), richting);
      else return;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      structuurUndo();
    } else if (k === "y" || (k === "z" && e.shiftKey)) {
      e.preventDefault();
      e.stopPropagation();
      structuurRedo();
    }
  };

  return (
    <BoomZichtCtx.Provider value={zicht}>
    <div
      style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, outline: "none" }}
      onKeyDown={onKey}
      // Elke muisklik in de boom legt de toetsenbord-focus óp de boom, zodat
      // Ctrl+Z/Ctrl+Y daar landen (een klik op een span/mapnaam focust
      // anders niets en de toetsen vielen op <body>). Invoervelden houden
      // hun eigen focus.
      tabIndex={-1}
      onMouseDown={(e) => {
        if (e.target.closest && e.target.closest("input, textarea")) return;
        e.currentTarget.focus({ preventScroll: true });
      }}
    >
      <div
        ref={scrollRef}
        className="studio-project"
        style={{ flex: 1, overflow: "auto", minHeight: 0 }}
        onDragOver={dragScroll}
      >
        <BundelSectie />
        <div
          className={"studio-project__kop" + (dropWortel.over ? " is-dropdoel" : "")}
          data-testid="boom-kop-mappen"
          // Rechtsklik op de kop (Mark 17-12): wat voor het hele project zin heeft, in plaats van het
          // menu van de browser. Het menu van één map staat bij Map_.
          onContextMenu={(e) =>
            openCtxMenu(e, [
              { label: "Nieuwe map", onClick: maakMap },
              { label: "Nieuw diagram (in de root)", items: nieuwDiagramItems(null) },
              ...plakDiagramItems(null),
              { sep: true },
              { label: "Alles openen", onClick: () => useModellerenStore.getState().zetAlleMappenOpen(true) },
              { label: "Alles sluiten", onClick: () => useModellerenStore.getState().zetAlleMappenOpen(false) },
              { sep: true },
              { label: "✨ Vraag de assistent (hele project)…", onClick: () => menuBus.emit("assistent:open", { soort: "model", mapId: null, mapNaam: "", heelProject: true }) },
            ])
          }
          {...dropWortel.props}
        >
          <span className="studio-project__naam">Mappen</span>
          {/* Eén ＋: een map, of een diagram in de root (16-11; was de ＋ bij "Niet ingedeeld"). */}
          <button
            type="button"
            className="studio-project__nieuw"
            title="Nieuwe map, of een nieuw diagram in de root"
            data-testid="nieuw-diagram-los"
            onClick={(e) =>
              openCtxMenu(e, [
                { label: "Nieuwe map", onClick: maakMap },
                { label: "Nieuw diagram (in de root)", items: nieuwDiagramItems(null) },
              ])
            }
          >
            ＋
          </button>
        </div>
        {/* De grote knop "＋ Nieuwe map" is weg (Mark 16-11): de ＋ hierboven doet hetzelfde. */}
        {rootMappen.map((m) => (
          <Map_ key={m.id} map={m} diepte={0} />
        ))}

        {/* Diagrammen zonder map staan in de root, onder de mappen (16-11; was "Niet ingedeeld").
            Het vlak is ook een sleepdoel: een diagram hierheen slepen haalt het uit zijn map. */}
        <div className={"studio-project__root" + (drop.over ? " is-dropdoel" : "")} data-testid="boom-root" {...drop.props}>
          {profielen.map((p) => (
            <RootDiagrammen key={p.id} profiel={p} />
          ))}
        </div>
        <GebruikteProjectenSectie regels={gebruikteRegels} onBeheer={openGebruikteProjecten} />
      </div>

      {Browser && (
        <ElementenVak profiel={profiel} Browser={Browser} hoogte={elementenHoogte} startSplitter={startSplitter} />
      )}
      <BoomContextMenu />
    </div>
    </BoomZichtCtx.Provider>
  );
}

/**
 * Rendert de elementen-browser van het actieve profiel, maar verbergt de
 * elementen (+ hun hiërarchie-nazaten) die al in een map van de projectboom
 * geplaatst zijn: de boom is de eigendom-plek, de browser toont de rest.
 * Eigen component (met stabiele hooks per profiel) zodat de filter meebeweegt
 * met zowel de plaatsing als het model.
 */
function ElementenVak({ profiel, Browser, hoogte, startSplitter }) {
  const { verbergIds, wezen } = useWezen(profiel);
  const naarMapItems = React.useMemo(() => naarMapItemsVoor(profiel), [profiel]);
  // Geen wezen? Dan geen vak (Mark 16-11: het laatste restje "niet ingedeeld" in de zijbalk). Het
  // komt vanzelf terug zodra een element nergens meer staat.
  if (wezen === 0) return null;
  return (
    <>
      <div className="studio-project__splitter" title="Sleep om de verdeling boom/elementen te wijzigen" onPointerDown={startSplitter} />
      <div className="studio-project__elementen" style={{ flex: `0 0 ${hoogte}px` }} data-testid="elementen-wezen">
        <div className="studio-project__elementen-kop" title="Elementen van dit profiel die nergens in de boom staan en op geen enkel geplaatst diagram (wezen). Sleep ze in een map of op een diagram.">
          <span
            className="studio-project__stip"
            style={{ background: effectieveStijl(profiel).kleur || "var(--s-fg-muted)" }}
          />
          <ProfielIcoon profiel={profiel} />
          <span className="studio-project__naam">{profiel.label} — niet op een diagram</span>
        </div>
        <Browser verbergIds={verbergIds} naarMapItems={naarMapItems} />
      </div>
    </>
  );
}

function useWezen(profiel) {
  const elements = profiel.useStore((s) => s.elements);
  const plaatsing = useModellerenStore((s) => s.plaatsing);
  const verbergIds = React.useMemo(() => {
    const set = new Set();
    const { kinderenVan } = bepaalHierarchie(profiel, elements);
    const voegMetNazaten = (id) => {
      if (set.has(id)) return;
      set.add(id);
      for (const kind of kinderenVan.get(id) || []) voegMetNazaten(kind);
    };
    const prefix = `el::${profiel.id}::`;
    for (const key of Object.keys(plaatsing)) {
      if (key.startsWith(prefix) && !isWees(plaatsing, key)) voegMetNazaten(key.slice(prefix.length));
    }
    return set;
  }, [profiel, elements, plaatsing]);
  // BOOM-1 (16-10): alleen wezen. Sinds de boomregel staat alles wat op een geplaatst diagram
  // staat in de boom; wat hier overblijft is echt zwervend. Niets over? Dan geen vak (16-11).
  const ets = profiel.descriptor?.elementTypes || [];
  const wezen = Object.values(elements).filter((el) => {
    if (verbergIds.has(el.id) || el.source) return false;
    const et = ets.find((t) => t.id === el.elementType);
    return !et?.isConnector;
  }).length;
  return { verbergIds, wezen };
}

function BoomContextMenu() {
  const menu = useCtxMenu((s) => s.menu);
  return <ContextMenu menu={menu} sluit={() => useCtxMenu.setState({ menu: null })} />;
}

/** Eigenschappen-paneel van een geselecteerde map (naam + kleur). */
function MapEigenschappen({ mapId }) {
  const map = useModellerenStore((s) => s.mappen[mapId]);
  const hernoemMap = useModellerenStore((s) => s.hernoemMap);
  const zetMapKleur = useModellerenStore((s) => s.zetMapKleur);
  const zetMapBeschrijving = useModellerenStore((s) => s.zetMapBeschrijving);
  const selecteerMap = useModellerenStore((s) => s.selecteerMap);
  if (!map) return null;
  const rij = { display: "flex", flexDirection: "row", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 13 };
  return (
    <div style={{ padding: 12, color: "var(--s-fg)" }}>
      <div style={{ fontWeight: 700, marginBottom: 2 }}>{map.naam}</div>
      <div style={{ fontSize: 11, color: "var(--s-fg-muted)", marginBottom: 10 }}>Map (projectstructuur)</div>
      <label style={rij}>
        <span style={{ width: 44, color: "var(--s-fg-muted)" }}>naam</span>
        <input
          key={map.id + map.naam}
          type="text"
          defaultValue={map.naam}
          onBlur={(e) => {
            const naam = e.target.value.trim();
            if (naam && naam !== map.naam) hernoemMap(map.id, naam);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
          style={{ flex: 1, font: "inherit", fontSize: 13, padding: "3px 6px", border: "1px solid var(--s-border)", borderRadius: 5, background: "transparent", color: "var(--s-fg)" }}
        />
      </label>
      <label style={rij}>
        <span style={{ width: 44, color: "var(--s-fg-muted)" }}>kleur</span>
        <input
          type="color"
          value={map.kleur || "#94a3b8"}
          onChange={(e) => zetMapKleur(map.id, e.target.value)}
          style={{ width: 34, height: 24, padding: 0, border: "1px solid var(--s-border)", borderRadius: 5, background: "transparent", cursor: "pointer" }}
        />
        {map.kleur && (
          <button
            type="button"
            onClick={() => zetMapKleur(map.id, null)}
            style={{ font: "inherit", fontSize: 12, padding: "2px 8px", border: "1px solid var(--s-border)", borderRadius: 5, background: "transparent", color: "var(--s-fg-muted)", cursor: "pointer" }}
          >
            herstel
          </button>
        )}
      </label>
      <StempelRegels x={map} stijl={{ margin: "4px 0" }} />
      <label style={{ display: "flex", flexDirection: "column", gap: 4, padding: "6px 0", fontSize: 13 }}>
        <span style={{ color: "var(--s-fg-muted)" }}>beschrijving</span>
        <textarea
          key={map.id}
          defaultValue={map.beschrijving || ""}
          rows={8}
          placeholder="Tekst voor dit hoofdstuk in een gegenereerd document (Markdown)"
          onBlur={(e) => zetMapBeschrijving(map.id, e.target.value.trim())}
          style={{ font: "inherit", fontSize: 13, padding: "4px 6px", border: "1px solid var(--s-border)", borderRadius: 5, background: "transparent", color: "var(--s-fg)", resize: "vertical" }}
        />
      </label>
      <button
        type="button"
        onClick={() => selecteerMap(null)}
        style={{ marginTop: 10, font: "inherit", fontSize: 12, padding: "3px 10px", border: "1px solid var(--s-border)", borderRadius: 5, background: "transparent", color: "var(--s-fg-muted)", cursor: "pointer" }}
      >
        sluit eigenschappen
      </button>
    </div>
  );
}

// ── Main: tab-host ──────────────────────────────────────────────────
/** Rechtsklikmenu van de tabbalk (los van dat van de boom). */
const useTabMenu = create(() => ({ menu: null }));

/** De items van het tab-menu: sluiten, andere, links, rechts, alle (Mark, 06-11). */
function tabMenuItems(id) {
  const ms = useModellerenStore.getState();
  const ids = ms.tabs.map((t) => t.id);
  const i = ids.indexOf(id);
  const links = ids.slice(0, i);
  const rechts = ids.slice(i + 1);
  const andere = ids.filter((x) => x !== id);
  const items = [{ label: "Sluiten", onClick: () => ms.sluitTabs([id]) }];
  if (andere.length) items.push({ label: "Sluit andere tabs", onClick: () => ms.sluitTabs(andere) });
  if (links.length) items.push({ label: `Sluit alle tabs links (${links.length})`, onClick: () => ms.sluitTabs(links) });
  if (rechts.length) items.push({ label: `Sluit alle tabs rechts (${rechts.length})`, onClick: () => ms.sluitTabs(rechts) });
  items.push({ label: "Sluit alle tabs", onClick: () => ms.sluitTabs(ids) });
  items.push({ sep: true }, { label: `Bewaar open tabs als bundel… (${ids.length})`, onClick: bewaarOpenTabsAlsBundel });
  return items;
}

function TabContextMenu() {
  const menu = useTabMenu((s) => s.menu);
  return <ContextMenu menu={menu} sluit={() => useTabMenu.setState({ menu: null })} />;
}

/** Het dataTransfer-type van een versleepte tab (los van diagrammen uit de boom). */
const TAB_SLEEP_TYPE = "application/x-studio-tab";

function Tab({ tab, actief, index, sleep, setSleep }) {
  const profiel = getProfieltype(tab.profielId);
  const activeer = useModellerenStore((s) => s.activeer);
  const sluitTab = useModellerenStore((s) => s.sluitTab);
  // Volg de naam live; een elders verwijderd diagram sluit zijn tab.
  const diagram = profiel ? profiel.useStore((s) => s.diagrams[tab.diagramId]) : null;
  useEffect(() => {
    if (!profiel || !diagram) sluitTab(tab.id);
  }, [profiel, diagram, sluitTab, tab.id]);
  // Cursief zolang de server een wijziging aan dit diagram nog niet heeft (Mark 08-11). Alleen
  // met live-sync: een lokaal project heeft niets "op te slaan" bij de server.
  const syncAan = useSyncStore((s) => s.stand !== "uit");
  const onverzonden = useOutboxStore((s) => syncAan && diagramHeeftOnverzonden(s.ops, tab.profielId, diagram));
  if (!profiel || !diagram) return null;

  const stijl = effectieveStijl(profiel);
  return (
    <span
      className={
        "studio-tab" +
        (actief ? " is-actief" : "") +
        (onverzonden ? " is-onverzonden" : "") +
        (sleep?.id === tab.id ? " is-gesleept" : "") +
        (sleep && sleep.id !== tab.id && sleep.boven === index ? ` is-doel-${sleep.kant}` : "")
      }
      style={actief ? { borderTopColor: stijl.kleur || "var(--s-accent)" } : undefined}
      title={`${diagram.naam} — ${profiel.label}${onverzonden ? " · nog niet op de server opgeslagen" : ""}${profiel.omschrijving ? `
${profiel.omschrijving}` : ""}`}
      data-tab-id={tab.id}
      // Slepen naar een andere plek in de tabbalk (Mark, 06-11).
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(TAB_SLEEP_TYPE, tab.id);
        e.dataTransfer.effectAllowed = "move";
        setSleep({ id: tab.id, boven: null, kant: null });
      }}
      onDragOver={(e) => {
        if (!sleep || !e.dataTransfer.types.includes(TAB_SLEEP_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        const r = e.currentTarget.getBoundingClientRect();
        const kant = e.clientX < r.left + r.width / 2 ? "links" : "rechts";
        if (sleep.boven !== index || sleep.kant !== kant) setSleep({ ...sleep, boven: index, kant });
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(TAB_SLEEP_TYPE);
        if (!id || !sleep) return;
        e.preventDefault();
        const tabs = useModellerenStore.getState().tabs;
        const van = tabs.findIndex((t) => t.id === id);
        let naar = index + (sleep.kant === "rechts" ? 1 : 0);
        if (van >= 0 && van < naar) naar -= 1; // index in de lijst zonder de versleepte tab
        useModellerenStore.getState().verplaatsTab(id, naar);
        setSleep(null);
      }}
      onDragEnd={() => setSleep(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        useTabMenu.setState({ menu: { x: e.clientX, y: e.clientY, items: tabMenuItems(tab.id) } });
      }}
    >
      <button type="button" className="studio-tab__kies" onClick={() => activeer(tab.id)}>
        <span className="studio-tab__icoon"><ProfielIcoon profiel={profiel} /></span>
        <span className="studio-tab__naam">{diagram.naam}</span>
      </button>
      <button
        type="button"
        className="studio-tab__sluit"
        onClick={() => sluitTab(tab.id)}
        title="Tab sluiten"
        aria-label={`Sluit ${diagram.naam}`}
      >
        ×
      </button>
    </span>
  );
}

function LegeStaat() {
  useSyncExternalStore(abonneerOpProfieltypen, profieltypenVersie);
  const openTab = useModellerenStore((s) => s.openTab);
  // Klassieke editors alleen voor een beheerder (beheerZicht.js). Een nieuw diagram komt in de root.
  const keuze = useProfielkeuze();
  useTalenInGebruik(keuze);
  const beheer = useBeheerZicht();
  const profielen = aangebodenProfielen(getProfieltypen(), beheer, keuze);
  const verborgen = zichtbareProfielen(getProfieltypen(), beheer).length - profielen.length;
  return (
    <div className="studio-modelleren__leeg">
      <p>
        Geen open diagrammen. Kies links een diagram in de projectbrowser, of begin
        met een nieuw diagram in een van de profielen:
      </p>
      {/* Per groep, zoals de mappen in het profielenproject (profielGroepen.js; Mark 23-11). */}
      <div data-tour="nieuw-diagram">
      {overzichtPerGroep(profielen.filter((p) => !p.vasteDocumenten), (p) => p.descriptor?.id || p.id).map((groep) => (
      <div key={groep.id} className="studio-modelleren__leeg-groep" data-groep={groep.id}>
      <div className="studio-modelleren__leeg-groepnaam">{groep.naam}</div>
      <div className="studio-modelleren__leeg-knoppen">
        {groep.items.map((p) => (
          <button
            key={p.id}
            type="button"
            className="studio-modelleren__leeg-knop"
            onClick={async () => {
              const naam = await vraagNaam({
                titel: `Nieuw ${p.diagramTerm}`,
                waarde: `Nieuw ${p.diagramTerm}`,
                bevestig: "Aanmaken",
              });
              if (!naam) return;
              const id = `${p.menuPrefix}_${Date.now()}`;
              p.useStore.getState().addDiagram({ id, naam, diagramType: p.descriptor.id });
              openTab(p.id, id);
            }}
          >
            <span className="studio-project__stip" style={{ background: effectieveStijl(p).kleur || "var(--s-fg-muted)" }} />
            <ProfielIcoon profiel={p} /> {p.label}
          </button>
        ))}
      </div>
      </div>
      ))}
      </div>
      {verborgen > 0 && (
        <p data-testid="meer-talen" style={{ fontSize: 12, color: "var(--s-fg-muted, #64748b)" }}>
          Je ziet een deel van de talen.{" "}
          <button type="button" style={{ font: "inherit", color: "var(--s-accent, #6366f1)", background: "none", border: 0, padding: 0, cursor: "pointer", textDecoration: "underline" }} onClick={() => useStudioStore.getState().setActief("studio-instellingen")}>
            Meer talen…
          </button>
        </p>
      )}
    </div>
  );
}

function Main() {
  // Hertekent ook bij stijl-overrides (kleur/embleem) uit de instellingen.
  useSyncExternalStore(abonneerOpProfieltypen, profieltypenVersie);
  const tabs = useModellerenStore((s) => s.tabs);
  const actieveTab = useModellerenStore((s) => s.actieveTab);
  const tab = tabs.find((t) => t.id === actieveTab) || null;
  const profiel = tab ? getProfieltype(tab.profielId) : null;
  const ProfielMain = profiel?.Main;
  // Een tab die versleept wordt: {id, boven: index waar hij boven hangt, kant: links|rechts}.
  const [sleep, setSleep] = useState(null);
  // Een diepe link (?project=&diagram=&element=&map=) volgen, één keer na het opstarten.
  // Na de effecten van de Provider (die zet de sync klaar): vandaar de setTimeout.
  useEffect(() => {
    const t = setTimeout(volgDiepeLink, 0);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="studio-modelleren">
      {tabs.length > 0 && (
        <div className="studio-tabbalk" role="tablist">
          {tabs.map((t, i) => (
            <Tab key={t.id} tab={t} index={i} actief={t.id === actieveTab} sleep={sleep} setSleep={setSleep} />
          ))}
        </div>
      )}
      <div className="studio-modelleren__inhoud">
        {ProfielMain ? <ProfielMain /> : <LegeStaat />}
      </div>
      <TabContextMenu />
      <TransformatiePaneel />
      <ProjectServerDialoog />
      <VerschilMetMainDialoog />
      <VersieGraafDialoog />
      <GebruiktDiagramVenster />
    </div>
  );
}

/**
 * Eigenschappen-paneel van een diagram (naam bewerkbaar; type readonly —
 * net als mappen zijn diagrammen "superprofiel"-achtige elementen met
 * eigen properties; er kan hier altijd meer bij).
 */
function DiagramEigenschappen({ profielId, diagramId }) {
  const profiel = getProfieltype(profielId);
  const diagram = profiel ? profiel.useStore((s) => s.diagrams[diagramId]) : null;
  const selecteerDiagram = useModellerenStore((s) => s.selecteerDiagram);
  if (!profiel || !diagram) return null;
  const rij = { display: "flex", flexDirection: "row", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 13 };
  const readonly = { flex: 1, color: "var(--s-fg)", display: "inline-flex", alignItems: "center", gap: 6 };
  return (
    <div style={{ padding: 12, color: "var(--s-fg)" }}>
      <div style={{ fontWeight: 700, marginBottom: 2 }}>{diagram.naam}</div>
      <div style={{ fontSize: 11, color: "var(--s-fg-muted)", marginBottom: 10 }}>
        {profiel.diagramTerm === "diagram" ? "Diagram" : `${profiel.diagramTerm} (diagram)`}
      </div>
      <label style={rij}>
        <span style={{ width: 60, color: "var(--s-fg-muted)" }}>naam</span>
        <input
          key={diagram.id + diagram.naam}
          type="text"
          defaultValue={diagram.naam}
          onBlur={(e) => {
            const naam = e.target.value.trim();
            if (naam && naam !== diagram.naam) profiel.useStore.getState().renameDiagram(diagram.id, naam);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
          style={{ flex: 1, font: "inherit", fontSize: 13, padding: "3px 6px", border: "1px solid var(--s-border)", borderRadius: 5, background: "transparent", color: "var(--s-fg)" }}
        />
      </label>
      <div style={rij}>
        <span style={{ width: 60, color: "var(--s-fg-muted)" }}>type</span>
        <span style={readonly}>
          <ProfielIcoon profiel={profiel} /> {profiel.label}
          <code style={{ fontSize: 11, color: "var(--s-fg-muted)" }}>({diagram.diagramType || profiel.descriptor.id})</code>
        </span>
      </div>
      {!profiel.klassiek && (
        <div style={rij}>
          <span style={{ width: 60, color: "var(--s-fg-muted)" }}>inhoud</span>
          <span style={readonly}>{(diagram.nodes || []).length} element(en) op dit diagram</span>
        </div>
      )}
      <StempelRegels x={diagram} stijl={{ margin: "4px 0" }} />
      {/* Beschrijving van het diagram (Mark, 13-10): komt in gegenereerde
          documenten onder de plaat ({{beschrijving}} in een diagram-lus). */}
      {typeof profiel.useStore?.getState?.().zetDiagram === "function" && (
        <label style={{ display: "flex", flexDirection: "column", gap: 4, padding: "6px 0", fontSize: 13 }}>
          <span style={{ color: "var(--s-fg-muted)" }}>beschrijving</span>
          <textarea
            key={diagram.id}
            defaultValue={diagram.beschrijving || ""}
            rows={5}
            placeholder="Wat laat dit diagram zien? (Markdown; komt in gegenereerde documenten)"
            onBlur={(e) => {
              const tekst = e.target.value.trim();
              if (tekst !== (diagram.beschrijving || "")) profiel.useStore.getState().zetDiagram(diagram.id, { beschrijving: tekst || undefined });
            }}
            style={{ font: "inherit", fontSize: 13, padding: "4px 6px", border: "1px solid var(--s-border)", borderRadius: 5, background: "transparent", color: "var(--s-fg)", resize: "vertical" }}
          />
        </label>
      )}
      {/* Welke elementen naar dit diagram doorklikken (Mark, 20-10). */}
      <VerwezenDoorPaneel profielId={profielId} diagramId={diagramId} />
      <button
        type="button"
        onClick={() => selecteerDiagram(null)}
        style={{ marginTop: 10, font: "inherit", fontSize: 12, padding: "3px 10px", border: "1px solid var(--s-border)", borderRadius: 5, background: "transparent", color: "var(--s-fg-muted)", cursor: "pointer" }}
      >
        sluit eigenschappen
      </button>
    </div>
  );
}

// ── Inspector + Provider: volgen het profiel van de actieve tab ────
function Inspector() {
  const actieveTab = useModellerenStore((s) => s.actieveTab);
  const tabs = useModellerenStore((s) => s.tabs);
  const mapSelectie = useModellerenStore((s) => s.mapSelectie);
  const diagramSelectie = useModellerenStore((s) => s.diagramSelectie);
  const elementSelectie = useModellerenStore((s) => s.elementSelectie);
  // Een geselecteerde map of diagram wint: structuur-elementen met eigen
  // eigenschappen (naam, kleur, type) — consolidatieplan, "superprofiel"-spoor.
  if (mapSelectie) return <MapEigenschappen mapId={mapSelectie} />;
  if (diagramSelectie) {
    return <DiagramEigenschappen profielId={diagramSelectie.profielId} diagramId={diagramSelectie.diagramId} />;
  }
  const tab = tabs.find((t) => t.id === actieveTab) || null;
  const profiel = tab ? getProfieltype(tab.profielId) : null;
  // Een element heeft eigenschappen, ook zonder open diagram (Mark, 12-10):
  // zit het geselecteerde element in een ander profiel dan de actieve tab
  // (of is er geen tab), toon het dan in een eigen Provider van zijn profiel.
  if (elementSelectie && elementSelectie.profielId !== profiel?.id) {
    const elProfiel = getProfieltype(elementSelectie.profielId);
    if (elProfiel?.Inspector) {
      return <LosElementInspector key={elProfiel.id} profiel={elProfiel} elementId={elementSelectie.elementId} />;
    }
  }
  const ProfielInspector = profiel?.Inspector;
  if (!ProfielInspector) {
    return <div className="studio-project__leeg" style={{ padding: 12 }}>Geen open diagram.</div>;
  }
  return <ProfielInspector />;
}

/**
 * Inspector voor een element buiten het profiel van de actieve tab: een
 * eigen Provider-instantie van dat profiel (selectie, context), waarin we
 * het element selecteren via `<menuPrefix>:selecteer-element`. De emit
 * wacht één tik: de Provider abonneert zich pas in zijn eigen effect, dat ná
 * dat van dit kind draait.
 */
function LosElementInspector({ profiel, elementId }) {
  const P = profiel.Provider || Fragment;
  const ProfielInspector = profiel.Inspector;
  return (
    <LosGetoondContext.Provider value>
      <P>
        <SelecteerInProfiel prefix={profiel.menuPrefix} elementId={elementId} />
        <ProfielInspector />
      </P>
    </LosGetoondContext.Provider>
  );
}

function SelecteerInProfiel({ prefix, elementId }) {
  useEffect(() => {
    if (!prefix) return undefined;
    const t = setTimeout(() => menuBus.emit(`${prefix}:selecteer-element`, elementId), 0);
    return () => clearTimeout(t);
  }, [prefix, elementId]);
  return null;
}

/**
 * Wrapt de slots in de Provider van het actieve profiel (context + menuBus-
 * abonnementen). key = profiel-id: wisselen van profiel hermonteert de
 * editor netjes.
 */
// Bewaart of wíj de panelen sloten (voor een editor met eigen schil), zodat
// we ze bij het verlaten van die tab weer terugzetten — maar een handmatige
// keuze van de gebruiker niet overschrijven.
let _panelenGeslotenDoorSchil = null;

function Provider({ children }) {
  const actieveTab = useModellerenStore((s) => s.actieveTab);
  const tabs = useModellerenStore((s) => s.tabs);
  const tab = tabs.find((t) => t.id === actieveTab) || null;
  const profiel = tab ? getProfieltype(tab.profielId) : null;
  const P = profiel?.Provider || Fragment;
  // Editor met eigen schil (bv. de Canoniek model IDE, FlexLayout): klap de
  // host-zijpanelen automatisch in; terug bij een gewone tab.
  const eigenSchil = !!profiel?.eigenSchil;
  useEffect(() => {
    const st = useStudioStore.getState();
    const stand = st.paneelStand["modelleren"] || {};
    if (eigenSchil) {
      const open = { sidebar: stand.sidebar ?? true, inspector: stand.inspector ?? true };
      if (open.sidebar || open.inspector) {
        _panelenGeslotenDoorSchil = open;
        st.zetPaneelStand("modelleren", { sidebar: false, inspector: false });
      }
    } else if (_panelenGeslotenDoorSchil) {
      st.zetPaneelStand("modelleren", _panelenGeslotenDoorSchil);
      _panelenGeslotenDoorSchil = null;
    }
  }, [eigenSchil]);
  // Klik op de achtergrond van een diagram → de eigenschappen van dát diagram in de inspector
  // (Mark, 06-11). Een element-klik daarna laat ze weer los (hieronder).
  useEffect(
    () =>
      menuBus.on("studio:diagram-achtergrond", ({ profielId, diagramId } = {}) => {
        if (!profielId || !diagramId) return;
        const s = useModellerenStore.getState();
        const d = s.diagramSelectie;
        if (d?.profielId === profielId && d?.diagramId === diagramId && !s.elementSelectie && !s.mapSelectie) return;
        useModellerenStore.setState({ diagramSelectie: { profielId, diagramId }, elementSelectie: null, mapSelectie: null, multiSelectie: [] });
      }),
    []
  );
  // Element geselecteerd (canvas of boom) → map-/diagram-eigenschappen
  // loslaten, anders blijven die de inspector bezet houden en lijkt elke
  // element-klik dood.
  useEffect(
    () =>
      menuBus.on("studio:element-geselecteerd", (sel) => {
        const s = useModellerenStore.getState();
        // Met element: de boomselectie volgt (inspector en boom blijven gelijk).
        if (sel?.profielId && sel?.elementId) {
          const e = s.elementSelectie;
          if (e?.profielId !== sel.profielId || e?.elementId !== sel.elementId || s.mapSelectie || s.diagramSelectie) {
            useModellerenStore.setState({
              elementSelectie: { profielId: sel.profielId, elementId: sel.elementId },
              mapSelectie: null,
              diagramSelectie: null,
            });
          }
          return;
        }
        if (s.mapSelectie || s.diagramSelectie) {
          useModellerenStore.setState({ mapSelectie: null, diagramSelectie: null });
        }
      }),
    []
  );
  // Projectsync (stap 2, onderdeel 4): de verzender volgt het project (id,
  // live-sync, laatst bekende volgnummer) en pollt zolang de tab zichtbaar is
  // (SSE komt in onderdeel 5 in de plaats van de poll).
  const projectId = useModellerenStore((s) => s.project.id);
  const opServer = useModellerenStore((s) => s.project.serverVersie != null);
  const liveSync = useModellerenStore((s) => s.project.liveSync ?? true);
  useEffect(() => {
    let actueel = true;
    configureerWerkruimte({ actief: () => useModellerenStore.getState().project.serverVersie != null });
    if (opServer) haalWerkruimteBinnen();
    configureerVerzender({
      projectId: () => useModellerenStore.getState().project.id,
      actief: () => {
        const p = useModellerenStore.getState().project;
        return p.serverVersie != null && (p.liveSync ?? true);
      },
      laatsteVolgnummer: () => useModellerenStore.getState().project.laatsteVolgnummer || 0,
      zetLaatsteVolgnummer: (n) => {
        const s = useModellerenStore.getState();
        if ((s.project.laatsteVolgnummer || 0) !== n) s.zetProject({ laatsteVolgnummer: n });
      },
      totVolgnummer: () => useModellerenStore.getState().project.totVolgnummer || 0,
      maakSnapshot: maakSnapshotStil,
      herlaadSnapshot: herlaadSnapshotStil,
    });
    // Poll-interval is een admin-instelling van de instantie (STUDIO_SYNC_POLL_MS);
    // eerst ophalen, dan (her)starten. Zonder antwoord geldt de standaard.
    studioInstellingen().then((inst) => {
      if (!actueel) return;
      if (inst?.poll_ms) configureerVerzender({ pollMs: inst.poll_ms });
      if (opServer && liveSync) {
        startKanaal(); // SSE: live; de poll blijft als terugval en voor het verzenden
        startPoll();
      } else {
        stopKanaal();
        stopPoll();
      }
    });
    return () => {
      actueel = false;
      stopKanaal();
      stopPoll();
    };
  }, [projectId, opServer, liveSync]);
  // Gedeelde plaatjes (gedeeldeBeelden.js): plaatjes met "houd up to date" volgen het diagram
  // zolang het project hier open is.
  useEffect(() => (opServer && projectId ? startBeeldWachter(projectId) : undefined), [projectId, opServer]);
  // Menu-kop (sync-stand) volgt de verzender, met een kleine rem.
  useEffect(() => {
    let timer = null;
    return useSyncStore.subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => menuBus.emit("menu:ververs"), 250);
    });
  }, []);
  return <P key={profiel?.id || "leeg"}>{children}</P>;
}

// ── Project-werkbestand: de hele boom + alle profiel-sandboxes als JSON ──
// Eerste trede van "projectstructuur voorbij localStorage" (fase 3.3):
// deelbaar, back-upbaar — en sinds plan 2026-10-07 (Projectsync, stap 1) ook
// de blob die als geheel naar /api/studio/projecten gaat en terugkomt.
// Formaat "studio-project" v2 = v1 + `project: {id, naam}`; v3 (2026-10-07) =
// zonder tabs/actieveTab en zonder viewports: dat is werkruimte, geen project.

/** Bouw het werkbestand (v3) uit de stores. Gedeeld door export en server-sync. */
/**
 * Profielen uit het laatst geladen werkbestand die deze Studio niet kent
 * (bv. de EA-profielen van een andere branch). Ze gaan ongewijzigd mee terug
 * in elke snapshot; anders wiste "Naar server sturen" (of de automatische
 * snapshot na 200 operaties) hun inhoud op de server (10-10).
 */
let _onbekendeProfielen = {};
/**
 * De notitie `profielVersies` uit het laatst geladen werkbestand (11-11): per profiel de versie
 * waarmee het project is bewaard. Was dat nieuwer dan deze Studio, dan blijft het staan.
 */
let _geladenProfielVersies = {};

/** Profiel-id → versie van het profiel in deze Studio. */
function beschikbareProfielVersies() {
  return Object.fromEntries(
    getProfieltypen()
      .filter((p) => !p.klassiek && p.descriptor)
      .map((p) => [p.id, versieVan(p.descriptor)]),
  );
}

/**
 * Meld het als het project met een nieuwere profielversie is bewaard dan deze Studio heeft, of met
 * andere profielen of weergaven dan er nu geladen zijn (projectGebruik.js; een waarschuwing).
 */
function meldProfielVersies(data) {
  const tekst = profielVersieMelding(
    beoordeelProfielVersies(data?.profielVersies, beschikbareProfielVersies()),
    (pid) => getProfieltype(pid)?.label || pid,
  );
  const gebruikt = gebruiktMelding(vergelijkGebruikt(data?.project));
  if (tekst && gebruikt) toonMelding({ titel: "Andere versies", tekst: `${tekst}\n\n${gebruikt}` });
  else if (tekst) toonMelding({ titel: "Nieuwere profielversie", tekst });
  else if (gebruikt) toonMelding({ titel: "Andere profielen of weergaven", tekst: gebruikt });
}

/** De kop van het open project (id, naam, soort, versie, …). */
export const huidigProjectKop = () => ({ ...useModellerenStore.getState().project });

/** Project → Projectinformatie: soort, versie, wat het gebruikt en wat er nu geladen is. */
async function toonProjectInformatie() {
  const { leesStart } = await import("../startUitProject.js");
  const { project } = useModellerenStore.getState();
  const soort = soortVan(project);
  const regels = [`Naam: ${project.naam}`, `Soort: ${soort === SOORT_MODEL ? "model (gewoon project)" : soort}`];
  if (soort !== SOORT_MODEL) regels.push(`Versie: ${project.versie || "(geen)"}`);
  for (const s of afhankelijkVan(soort)) {
    regels.push("", `${s[0].toUpperCase()}${s.slice(1)}:`);
    regels.push(`  nu geladen: ${beschrijf(geladen(s))}`);
    regels.push(`  bij het laatste bewaren: ${project.gebruikt?.[s] ? beschrijf(project.gebruikt[s]) : "(nog niet genoteerd)"}`);
    const start = await leesStart(s);
    regels.push(`  bij het starten van de Studio: ${start ? beschrijf({ bron: "project", ...start.kop }) : "uit de code"}`);
  }
  const gebruikt = gebruiktOverzicht(useModellerenStore.getState().gebruikt);
  if (gebruikt.length) regels.push("", "Gebruikte projecten:", ...gebruikt.map((r) => `  ${r}`));
  toonMelding({ titel: "Projectinformatie", tekst: regels.join("\n") });
}

function bouwProjectData() {
  const s = useModellerenStore.getState();
  const profielen = { ..._onbekendeProfielen };
  for (const p of getProfieltypen()) {
    // Klassieke editors (shim) hebben hun inhoud in eigen stores/opslag —
    // niets te exporteren hier (BPMN/DMN-documentinhoud volgt later).
    if (p.klassiek) continue;
    const st = p.useStore.getState();
    if (!Object.keys(st.elements).length && !Object.keys(st.diagrams).length) continue;
    profielen[p.id] = {
      diagramTypeId: st.diagramTypeId,
      elements: st.elements,
      // Zonder viewports (v3): pan/zoom is kijkstand van de gebruiker.
      diagrams: st.diagrams,
      actiefDiagramId: st.actiefDiagramId,
      meta: st.meta,
    };
  }
  // Wees-plaatsingen (element/diagram verwijderd buiten het boommenu om) niet
  // meenemen in export en snapshot; live blijven ze staan voor Ctrl+Z.
  const bekend = new Set(getProfieltypen().filter((p) => !p.klassiek).map((p) => p.id));
  const { plaatsing } = zonderWeesPlaatsingen(s.plaatsing, profielen, bekend);
  return {
    formaat: PROJECT_FORMAAT,
    versie: PROJECT_FORMAAT_VERSIE,
    geexporteerd: new Date().toISOString(),
    // De kop: soort en versie (profielen- en weergaveproject) en wat het nu gebruikt (projectGebruik.js).
    project: {
      id: s.project.id,
      naam: s.project.naam,
      ...(soortVan(s.project) !== SOORT_MODEL ? { soort: s.project.soort, ...(s.project.versie ? { versie: s.project.versie } : {}), ...(s.project.klant ? { klant: s.project.klant } : {}), ...(s.project.onderhoudslijn ? { onderhoudslijn: s.project.onderhoudslijn } : {}) } : {}),
      gebruikt: noteerGebruikt(soortVan(s.project)),
      // Bewaarbeleid van simulatieruns; ontbreekt = alles (13-12, studio/simulatieBewaarbeleid.js).
      ...(s.simulatie ? { simulatie: s.simulatie } : {}),
    },
    // plaatsingVolgorde: de boomvolgorde expliciet — jsonb op de server bewaart
    // de sleutelvolgorde van `plaatsing` niet (gemeld 2026-10-08).
    structuur: { mappen: s.mappen, plaatsing, plaatsingVolgorde: Object.keys(plaatsing), ...(Object.keys(s.bundels || {}).length ? { bundels: s.bundels } : {}), ...(Object.keys(s.gebruikt || {}).length ? { gebruikt: s.gebruikt } : {}) },
    kruisverbanden: useKruisStore.getState().links,
    // De soortenlijst van het project (07-11); ontbreekt = de standaardlijst.
    ...(useKruisStore.getState().soorten ? { koppelsoorten: useKruisStore.getState().soorten } : {}),
    // Marks (18-11): lagen, contexten en marks, los van het model; alleen als er iets is.
    ...(heeftMarks(marksVanProject()) ? { marks: marksVanProject() } : {}),
    // Per profiel de versie waarmee dit is bewaard (M1 leunt op M2; types/profielVersie.js).
    profielVersies: noteerProfielVersies(Object.keys(profielen), beschikbareProfielVersies(), _geladenProfielVersies),
    profielen,
  };
}

async function exporteerProject({ vraag = true } = {}) {
  let data = bouwProjectData();
  // Stempels (12-12-2026): wie maakte en wijzigde zijn accountnamen. Bij doorgeven of een publieke
  // repo kun je ze weglaten; alleen gevraagd als het project ze heeft.
  if (vraag && heeftStempels(data)) {
    const keuze = await vraagBevestiging({
      titel: "Exporteer project",
      tekst: "Het project vermeldt wie elementen, diagrammen en mappen maakte en wijzigde (accountnamen).",
      bevestig: "Exporteer",
      opties: [{ sleutel: "bewerkers", label: "Met bewerkers (uitvinken voor een publieke repo of om door te geven)", aan: true }],
    });
    if (!keuze) return;
    if (!keuze.opties?.bewerkers) data = zonderBewerkers(data);
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${bestandsstamVoor(data.project.naam)}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Zet een genormaliseerd werkbestand (v2) in de stores: vervangt de inhoud van
 * de genoemde profielen, de structuur, de kruisverbanden én de projectidentiteit.
 * Gedeeld door JSON-import en "Van server ophalen". Onbekende profielen worden
 * overgeslagen (de aanroeper heeft dat al gemeld).
 */
// Een project op de centrale (plan 2026-11-30 Centrale server, stap 4): elke aanroep voor het open
// project gaat dan naar de centrale in plaats van de eigen server (projectSync.js).
zetCentraalBepaler((id) => {
  const p = useModellerenStore.getState().project;
  return !!p.opCentrale && p.id === id;
});

// Versiebewaking (stap 5): de centrale laat een te oude Studio alleen lezen. Eén melding per
// vereiste versie; het menu toont het daarna bij het project.
zetStudioTeOudMelder(({ minimaal, versie }) => {
  toonMelding({
    titel: "Deze Studio is te oud voor de centrale",
    tekst: [
      `De centrale vraagt Studio ${minimaal} of nieuwer${versie ? `; dit is ${versie}` : ""}.`,
      "Je kunt projecten op de centrale bekijken, maar niet wijzigen en er geen branch van maken. Wat je toch verandert, gaat niet naar de centrale.",
      "Vraag de beheerder van deze instantie om de Studio bij te werken.",
    ].join("\n\n"),
  });
  menuBus.emit("menu:ververs");
});

function pasProjectToe(data, { serverVersie = null, laatsteVolgnummer = 0, herkomst = null, recht = null, opCentrale = false } = {}) {
  // Projectwissel eerst: zetProject laadt de werkruimte (tabs, open mappen) van
  // dit project uit zijn eigen sleutel. Bestaat die nog niet, dan zijn de tabs
  // uit een v1/v2-werkbestand de eerste werkruimte.
  const wrBestond = leesWerkruimte(data.project.id).bestaat;
  useModellerenStore.getState().zetProject({
    id: data.project.id,
    naam: data.project.naam,
    // Soort, versie en wat het gebruikte (projectGebruik.js); null wist die van het vorige project.
    soort: data.project.soort || null,
    versie: data.project.versie || null,
    gebruikt: data.project.gebruikt || null,
    // Een gegenereerde klantversie (stap 8, klantActies.jsx): {naam, versie} van de aanpassing.
    klant: data.project.klant || null,
    // Een onderhoudsproject (stap 10, centraalActies.jsx): de lijn "X.Y" waarop het patches uitbrengt.
    onderhoudslijn: data.project.onderhoudslijn || null,
    serverVersie,
    laatsteVolgnummer,
    totVolgnummer: laatsteVolgnummer,
    liveSync: true,
    laatsteSync: null,
    // Branch (afgeleid project, 09-11): {ouderProject, basisVolgnummer, mapId, …} of null.
    herkomst,
    // Jouw recht op het serverproject ("lezen" | "schrijven" | "beheren"; null = lokaal/onbekend).
    recht,
    // Staat dit project op de centrale (true) of op de eigen server/lokaal (false)?
    opCentrale: !!opCentrale,
    ouderNaam: null,
  });
  // Een snapshot laden is geen reeks handelingen: niets in de outbox, en de
  // outbox van het vorige project vervalt (de snapshot is de nieuwe basis).
  _onbekendeProfielen = Object.fromEntries(Object.entries(data.profielen || {}).filter(([pid]) => !getProfieltype(pid)));
  _geladenProfielVersies = data.profielVersies && typeof data.profielVersies === "object" ? { ...data.profielVersies } : {};
  zonderVastleggen(() => {
    for (const [pid, inhoud] of Object.entries(data.profielen || {})) {
      const p = getProfieltype(pid);
      if (!p) continue;
      p.useStore.getState().laadModel(inhoud);
      p.useStore.temporal?.getState().clear();
    }
    // Profielen die in de snapshot ontbreken maar hier nog inhoud hebben: leeg.
    for (const p of getProfieltypen()) {
      if (p.klassiek || data.profielen?.[p.id]) continue;
      const st = p.useStore.getState();
      if (Object.keys(st.elements).length || Object.keys(st.diagrams).length) {
        st.clear();
        p.useStore.temporal?.getState().clear();
      }
    }
    // Tabs: de lokale werkruimte van dit project, anders die uit het
    // werkbestand (v1/v2); alleen als profiel + diagram na de import bestaan.
    const ms = useModellerenStore.getState();
    const bron = wrBestond ? ms.tabs : data.tabs || [];
    const tabs = bron.filter((t) => {
      const p = getProfieltype(t.profielId);
      return p && !!p.useStore.getState().diagrams[t.diagramId];
    });
    const gewenstActief = wrBestond ? ms.actieveTab : data.actieveTab;
    ms.laadStructuur({
      mappen: data.structuur?.mappen,
      plaatsing: herschikOpVolgorde(data.structuur?.plaatsing || {}, data.structuur?.plaatsingVolgorde),
      bundels: data.structuur?.bundels || {},
      gebruikt: data.structuur?.gebruikt || {},
      simulatie: data.project?.simulatie || null,
      tabs,
      actieveTab: tabs.some((t) => t.id === gewenstActief) ? gewenstActief : tabs[0]?.id || null,
    });
    useKruisStore.getState().laadLinks(Array.isArray(data.kruisverbanden) ? data.kruisverbanden : [], data.koppelsoorten ?? null);
    useMarksStore.getState().laadMarks(data.marks);
  });
  useOutboxStore.getState().wis();
  // Boomregel (BOOM-1): wat op een geplaatst diagram staat, in die map (migratie van
  // bestaande projecten; idempotent, dus bij een tweede client niets te doen).
  ruimNietIngedeeldOp();
  // Projectformaat 4: ontbrekende uuid's aanvullen (afgeleid, dus ook idempotent).
  planUuidAanvulling();
}

/** Alles leeg en een nieuwe projectidentiteit (na "parkeren"). */
function leegProject({ naam = STANDAARD_PROJECTNAAM } = {}) {
  _onbekendeProfielen = {}; // nieuw project: niets van het vorige mee
  _geladenProfielVersies = {};
  // Eerst naar het nieuwe project, dan leegmaken: andersom zou het leegmaken in de werkkopie
  // van het vorige project landen (TAB-1, 11-11).
  useModellerenStore.getState().zetProject({ id: nieuwProjectId(), naam, serverVersie: null, laatsteVolgnummer: 0, totVolgnummer: 0, liveSync: true, laatsteSync: null, herkomst: null, ouderNaam: null, recht: null, opCentrale: false, soort: null, versie: null, gebruikt: null, klant: null, onderhoudslijn: null });
  zonderVastleggen(() => {
    for (const p of getProfieltypen()) {
      if (p.klassiek) continue;
      p.useStore.getState().clear();
      p.useStore.temporal?.getState().clear();
    }
    useModellerenStore.getState().laadStructuur({});
    useKruisStore.getState().laadLinks([], null);
  });
  useOutboxStore.getState().wis();
}

async function importeerProjectTekst(tekst, bestandsnaam = "") {
  let ruw;
  try {
    ruw = JSON.parse(tekst);
  } catch {
    toonMelding({ tekst: "Dit is geen geldig JSON-bestand." });
    return;
  }
  const uit = normaliseerProjectData(ruw, { bestandsnaam });
  if (!uit.ok) {
    toonMelding({ tekst: uit.fout });
    return;
  }
  const data = uit.data;
  const profielIds = Object.keys(data.profielen || {});
  const onbekend = profielIds.filter((pid) => !getProfieltype(pid));
  const ok = await vraagBevestiging({
    titel: "Project importeren",
    tekst:
      `Project "${data.project.naam}" importeren?\n\nDit vervangt de projectstructuur (mappen, plaatsingen, tabs) én de inhoud van deze profielen:\n` +
      `  ${profielIds.filter((pid) => getProfieltype(pid)).join(", ") || "(geen)"}` +
      (onbekend.length ? `\n\nOnbekend hier (overgeslagen): ${onbekend.join(", ")}` : ""),
    bevestig: "Importeer",
  });
  if (!ok) {
    return;
  }
  meldProfielVersies(data);
  pasProjectToe(data);
}

/** De id van het project dat nu open is. */
export const huidigProjectId = () => useModellerenStore.getState().project?.id || null;

/**
 * Een gegenereerd werkbestand (het weergaveproject, het sidecar-project) als **eigen project**
 * openen, in plaats van het in het huidige project te zetten (Mark 22-11: de weergaven waren in
 * het gewone project beland). De Studio heeft één project tegelijk; het huidige wordt vervangen, dus
 * eerst de vraag of het als bestand bewaard moet worden (zoals bij Nieuw project).
 * @param {any} data - een werkbestand (formaat studio-project)
 * @returns {Promise<boolean>} geopend
 */
export async function openAlsProject(data) {
  const { project } = useModellerenStore.getState();
  const heeftInhoud = getProfieltypen().some((p) => {
    if (p.klassiek) return false;
    const st = p.useStore.getState();
    return Object.keys(st.elements).length || Object.keys(st.diagrams).length;
  });
  const ok = await vraagBevestiging({
    titel: `${data.project.naam} openen`,
    tekst:
      `"${data.project.naam}" is een eigen project. Het opent in plaats van "${project.naam}".` +
      (heeftInhoud ? `\n\nStaat "${project.naam}" op de server, dan haal je het daar later weer op; anders kun je het hierna eerst als bestand bewaren.` : ""),
    bevestig: "Openen",
  });
  if (!ok) return false;
  if (heeftInhoud && project.serverVersie == null) {
    const bewaar = await vraagBevestiging({
      titel: "Eerst bewaren?",
      tekst: `"${project.naam}" staat niet op de server. Eerst als JSON-bestand bewaren?`,
      bevestig: "Exporteren",
      annuleer: "Niet exporteren",
    });
    // Een reservekopie: alles erin, zonder extra vraag.
    if (bewaar) exporteerProject({ vraag: false });
  }
  meldProfielVersies(data);
  pasProjectToe(data);
  return true;
}

function kiesEnImporteerProject() {
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = "application/json,.json";
  inp.onchange = () => {
    const f = inp.files?.[0];
    if (!f) return;
    f.text()
      .then((tekst) => importeerProjectTekst(tekst, f.name))
      .catch((e) => toonMelding({ tekst: `Lezen mislukt: ${e}` }));
  };
  inp.click();
}

// ── Sparx EA-import: de EA-boom als mappen ──────────────────────────────

/**
 * Zet wat de EA-import in een profiel heeft gezet op zijn plek in de
 * projectboom, zoals EA het toont (Mark, 09-10): pakketten als mappen, en
 * daarbinnen de elementen die diagrammen "bezitten" (use case → activity)
 * óók als map — het diagram staat erin, met de knopen (acties, beslissingen)
 * ernaast. Elementen zonder zo'n eigenaar staan in de map van hun pakket.
 * Mappen worden hergebruikt (zelfde naam onder dezelfde ouder), dus een
 * tweede import maakt geen dubbele boom.
 *
 * @param {string} profielId
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} model - de ingevoegde delen (definitieve ids)
 * @param {{bron: any, packageId: number, geheugen: Map<any, any>}} ctx
 */
/**
 * Waar de EA-boom in het project komt: een bestaande map (op pad gekozen) of
 * de wortel. `undefined` = afgebroken. De bron bepaalt wát het is, de
 * gebruiker wáár het komt (Mark, 09-10).
 */
async function kiesDoelmapVoorEa(pakketLabel) {
  const { mappen } = useModellerenStore.getState();
  const pad = (id) => {
    const uit = [];
    let c = mappen[id];
    let n = 0;
    while (c && n++ < 30) {
      uit.unshift(c.naam);
      c = c.ouderId ? mappen[c.ouderId] : null;
    }
    return uit.join(" / ");
  };
  const opties = [
    { waarde: "__wortel__", label: "(wortel van het project)" },
    ...Object.values(mappen)
      .map((m) => ({ waarde: m.id, label: pad(m.id) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];
  const keuze = await vraagKeuze({
    titel: "Waar in het project?",
    label: `Map voor "${(pakketLabel || "").split(" / ").pop() || "het pakket"}" (het EA-pakket wordt daarin een map)`,
    opties,
    bevestig: "Importeer",
    zoekbaar: opties.length > 8,
    // Nieuwe map maken in de gekozen map (Mark, 10-10); leeg = de gekozen map zelf.
    nieuw: { label: "Of een nieuwe map in de gekozen map:", placeholder: "naam van de nieuwe map (leeg = niet)" },
  });
  if (!keuze) return undefined;
  const ouder = keuze.waarde === "__wortel__" ? null : keuze.waarde;
  if (keuze.nieuw) return useModellerenStore.getState().nieuweMap(keuze.nieuw, ouder);
  return ouder;
}

function plaatsEaInProjectboom(profielId, model, ctx) {
  // Het plan is puur (eaProjectboom.js, gedeeld met de node-sidecar); hier
  // alleen de store: nieuwe mappen in één stap, plaatsingen in één stap.
  const st = useModellerenStore.getState();
  const { teMaken, keysPerMap } = plaatsEaInProjectboomPlan(profielId, model, { ...ctx, mappen: st.mappen, nieuwMapId });
  if (teMaken.length) useModellerenStore.getState().nieuweMappen(teMaken);
  if (Object.keys(keysPerMap).length) useModellerenStore.getState().plaatsPerMap(keysPerMap);
}

// ── Map met inhoud verwijderen ──────────────────────────────────────────

/** Alle submappen (recursief) van een map, diepste laatst. */
function submappenVan(mappen, mapId) {
  const uit = [];
  const loop = (id) => {
    for (const m of Object.values(mappen)) if (m.ouderId === id) { uit.push(m.id); loop(m.id); }
  };
  loop(mapId);
  return uit;
}

/**
 * Verwijder een map én alles erin: de geplaatste diagrammen en elementen (uit
 * hun profielstore, per profiel één undo-stap per soort) en de submappen.
 * Vraagt eerst om een bevestiging met een verplicht vinkje.
 */
async function verwijderMapMetInhoud(map) {
  const ms = useModellerenStore.getState();
  const mapIds = new Set([map.id, ...submappenVan(ms.mappen, map.id)]);
  const bereik = ouderBereik(ms.plaatsing, mapIds); // ook wat onder elementen in die mappen hangt (uitwerking)
  // Inhoud per profiel: diagram-keys `profiel::diagram`, element-keys `el::profiel::element`.
  const perProfiel = new Map();
  for (const [key, mapId] of Object.entries(ms.plaatsing)) {
    if (!bereik.has(mapId)) continue;
    const isEl = isElementKey(key);
    const rest = isEl ? key.slice(4) : key;
    const i = rest.indexOf("::");
    if (i < 0) continue;
    const profielId = rest.slice(0, i), id = rest.slice(i + 2);
    if (!perProfiel.has(profielId)) perProfiel.set(profielId, { diagrammen: [], elementen: [], keys: [] });
    const p = perProfiel.get(profielId);
    (isEl ? p.elementen : p.diagrammen).push(id);
    p.keys.push(key);
  }
  let nDia = 0, nEl = 0;
  for (const p of perProfiel.values()) { nDia += p.diagrammen.length; nEl += p.elementen.length; }
  const nSub = mapIds.size - 1;
  const ok = await vraagBevestiging({
    titel: "Map met inhoud verwijderen",
    tekst:
      `Map "${map.naam}" verwijderen, inclusief alles erin?\n` +
      `  • ${nDia} diagram${nDia === 1 ? "" : "men"}\n  • ${nEl} element${nEl === 1 ? "" : "en"} (uit het model, ook van andere diagrammen)\n  • ${nSub} submap${nSub === 1 ? "" : "pen"}\n\n` +
      `Ctrl+Z maakt het per profiel ongedaan.`,
    vinkje: "Ja, verwijder de map én de inhoud",
    vinkjeVerplicht: true,
    bevestig: "Verwijder alles",
    gevaar: true,
  });
  if (!ok) return;
  for (const [profielId, p] of perProfiel) {
    const profiel = getProfieltype(profielId);
    const st = profiel?.useStore?.getState();
    if (!st) continue;
    for (const id of p.diagrammen) (profiel.documentenBeheer ? st.verwijderDiagram(id) : st.deleteDiagram(id));
    for (const id of p.elementen) if (st.elements[id]) st.deleteElement(id);
    // Tabs van verwijderde diagrammen dicht.
    for (const t of useModellerenStore.getState().tabs) {
      if (t.profielId === profielId && p.diagrammen.includes(t.diagramId)) useModellerenStore.getState().sluitTab(t.id);
    }
  }
  // Plaatsingen weg en de mappen (diepste eerst, zodat niets promoveert).
  const alleKeys = [...perProfiel.values()].flatMap((p) => p.keys);
  if (alleKeys.length) useModellerenStore.getState().plaatsMeerdere(alleKeys, null);
  for (const id of [...mapIds].reverse()) useModellerenStore.getState().verwijderMap(id);
}

// ── Projectacties in het menu ─────────────────────────────────────────

/**
 * Bewaarbeleid van simulatieruns voor het hele project (13-12, plan "Simulaties bewaren in het
 * register" stap 1a). Een scenario met een eigen beleid gaat voor; de opruimtaak op de server
 * (BACKEND) voert runs af als registratie, dus de geschiedenis blijft.
 */
async function kiesSimulatieBewaarbeleid() {
  const { simulatie, zetSimulatieBewaarbeleid } = useModellerenStore.getState();
  const huidig = normaliseerBewaarbeleid(simulatie);
  const beleid = await vraagKeuze({
    titel: "Bewaarbeleid van simulaties",
    label: `Nu: ${bewaarbeleidTekst(huidig)}. Een scenario met een eigen beleid gaat voor.`,
    opties: BEWAARBELEIDEN,
    waarde: huidig?.bewaarbeleid || "alles",
  });
  if (beleid == null) return;
  if (beleid === "alles") return zetSimulatieBewaarbeleid(null);
  const tekst = await vraagNaam({
    titel: "Bewaarbeleid van simulaties",
    label: beleid === "laatste" ? "Hoeveel runs per scenario bewaren?" : "Runs ouder dan hoeveel dagen opruimen?",
    waarde: String(huidig?.bewaarbeleid === beleid ? huidig.bewaarAantal : beleid === "laatste" ? 10 : 30),
  });
  if (tekst == null) return;
  const nieuw = normaliseerBewaarbeleid({ bewaarbeleid: beleid, bewaarAantal: tekst });
  if (!nieuw) return toonMelding({ titel: "Bewaarbeleid van simulaties", tekst: "Vul een heel getal van 1 of meer in." });
  zetSimulatieBewaarbeleid(nieuw);
}

async function hernoemProject() {
  const { project, zetProject } = useModellerenStore.getState();
  const naam = await vraagNaam({ titel: "Hernoem project", label: "Projectnaam", waarde: project.naam, bevestig: "Hernoem" });
  if (naam && naam.trim() && naam.trim() !== project.naam) zetProject({ naam: naam.trim() });
}

/** "Nieuw project…": het huidige parkeren (optioneel als JSON) en leeg beginnen. */
async function nieuwProject() {
  const { project } = useModellerenStore.getState();
  const heeftInhoud = getProfieltypen().some((p) => {
    if (p.klassiek) return false;
    const st = p.useStore.getState();
    return Object.keys(st.elements).length || Object.keys(st.diagrams).length;
  });
  if (heeftInhoud) {
    const bewaar = await vraagBevestiging({
      titel: "Eerst bewaren?",
      tekst:
        `Het huidige project "${project.naam}" eerst als JSON-bestand bewaren?\n\n` +
        "Exporteren = bestand bewaren en daarna leeg beginnen.\nNiet exporteren = het project is dan alleen nog op de server als je het daarheen hebt gestuurd.",
      bevestig: "Exporteren",
      annuleer: "Niet exporteren",
    });
    // Een reservekopie: alles erin, zonder extra vraag.
    if (bewaar) exporteerProject({ vraag: false });
    const leeg = await vraagBevestiging({
      titel: "Leeg beginnen",
      tekst: `Leeg beginnen? Alle lokale inhoud van "${project.naam}" wordt uit deze browser verwijderd.`,
      bevestig: "Leeg beginnen",
      gevaar: true,
    });
    if (!leeg) return;
  }
  const naam = await vraagNaam({ titel: "Nieuw project", label: "Projectnaam", waarde: STANDAARD_PROJECTNAAM, bevestig: "Maak" });
  if (naam === null) return;
  leegProject({ naam: naam.trim() || STANDAARD_PROJECTNAAM });
}

/**
 * "Naar server sturen": POST als dit project de server nog nooit zag, anders
 * PUT met de bekende versie. Bij een conflict (iemand anders heeft intussen
 * opgeslagen) kiest de gebruiker: overschrijven of afbreken.
 */
async function stuurNaarServer() {
  // Eerst de outbox leeg (de snapshot hoort alles te bevatten wat al als
  // operatie onderweg is), dan de blob met de grens `tot_volgnummer`.
  if (useModellerenStore.getState().project.serverVersie != null) await verzend();
  const { project, zetProject } = useModellerenStore.getState();
  const inhoud = bouwProjectData();
  const basis = { naam: project.naam, inhoud, tot_volgnummer: project.laatsteVolgnummer || 0 };
  const bevestigOverschrijven = (server) =>
    vraagBevestiging({
      titel: "Overschrijven op de server?",
      tekst:
        `Op de server staat al versie ${server.versie} van "${server.naam}"` +
        (server.bijgewerkt_door ? ` (laatst opgeslagen door ${server.bijgewerkt_door})` : "") +
        `, nieuwer dan wat deze browser kent.\n\nOverschrijven met jouw versie?\n(Annuleren = niets doen; haal eerst op als je hun werk wilt zien.)`,
      bevestig: "Overschrijf",
      gevaar: true,
    });
  try {
    let meta;
    if (project.serverVersie == null) {
      try {
        meta = await maakProjectAan({ id: project.id, ...basis });
      } catch (e) {
        if (e.status !== 409) throw e;
        // Zelfde id al op de server (bv. een collega stuurde dezelfde JSON-import op).
        const bestaand = await haalProjectOp(project.id);
        if (!(await bevestigOverschrijven(bestaand))) return;
        meta = await slaProjectOp(project.id, { ...basis, versie: bestaand.versie });
      }
    } else {
      try {
        meta = await slaProjectOp(project.id, { ...basis, versie: project.serverVersie });
      } catch (e) {
        if (e.status === 409 && e.reden === "project_in_gebruik") {
          // Iemand anders is bezig (api 0.20.0): overschrijven kan niet en wordt niet gevraagd.
          // Je eigen wijzigingen gaan al als operaties mee (besluit Mark 06-11, "defensief").
          const wie = [...new Set(e.anderen.map((a) => a.actor).filter(Boolean))].join(", ");
          toonMelding({
            titel: "Project in gebruik",
            tekst: `${wie ? `${wie} werkt` : "Iemand anders werkt"} nu in dit project. Het hele project vervangen kan dan niet; je eigen wijzigingen gaan al live mee.`,
          });
          return;
        } else if (e.status === 409 && e.server) {
          if (!(await bevestigOverschrijven(e.server))) return;
          meta = await slaProjectOp(project.id, { ...basis, versie: e.server.versie });
        } else if (e.status === 404) {
          // Op de server verwijderd: opnieuw aanmaken.
          meta = await maakProjectAan({ id: project.id, ...basis });
        } else {
          throw e;
        }
      }
    }
    zetProject({
      serverVersie: meta.versie,
      laatsteVolgnummer: Math.max(project.laatsteVolgnummer || 0, meta.laatste_volgnummer || 0),
      totVolgnummer: meta.tot_volgnummer || 0,
      liveSync: project.liveSync ?? true,
      laatsteSync: new Date().toISOString(),
    });
  } catch (e) {
    toonMelding({ tekst: `Naar server sturen mislukt: ${e?.message || e}` });
  }
}

/** Laatste keuze (repo + bestand) van deze browser: de volgende import begint daar. */
const EA_IMPORT_LAATSTE = "studio-ea-import-laatste";
function leesEaImportLaatste() {
  try {
    return JSON.parse(localStorage.getItem(EA_IMPORT_LAATSTE) || "{}") || {};
  } catch {
    return {};
  }
}
function bewaarEaImportLaatste(v) {
  try {
    localStorage.setItem(EA_IMPORT_LAATSTE, JSON.stringify(v));
  } catch {
    /* privémodus: niet erg */
  }
}
const mb = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} kB`);

/**
 * EA-import via de server (onderzoeksdoc 2026-10-07 §7.6–7.8): de api start de
 * node-sidecar, die een EA-bestand uit een git-checkout leest en het verschil
 * als operaties in het log van dít project zet. De server biedt de repo's en
 * de .qea's aan; wij kiezen repo → bestand → pakket → doelmap, volgen de taak
 * en halen daarna de operaties binnen. Het project moet op de server staan.
 */
async function eaImportViaServer() {
  const { project } = useModellerenStore.getState();
  if (project.serverVersie == null) {
    toonMelding({ tekst: "Stuur het project eerst naar de server; de import landt in het operatielog daar." });
    return;
  }
  try {
    const { repos = [], pull: pullStandaard = false, ingericht = false } = (await eaImportRepos()) || {};
    if (!repos.length) {
      toonMelding({
        titel: "Geen repo's",
        tekst: ingericht
          ? "De server vond geen git-checkouts in de ingestelde mappen (STUDIO_EA_IMPORT_MAPPEN)."
          : "Deze server heeft de EA-import niet ingericht (STUDIO_EA_IMPORT_MAPPEN). Vraag de beheerder, of importeer lokaal via Bestand → Importeer Sparx EA.",
      });
      return;
    }
    const laatste = leesEaImportLaatste();
    // 1. Repo — met de branch die er nu is uitgecheckt (dáár leest de server uit).
    const repoLabel = (r) =>
      `${r.naam}${r.branch ? ` — ${r.branch}` : ""}${r.commit ? ` @ ${r.commit}` : ""}${r.wijzigingen ? ` (${r.wijzigingen} lokale wijziging${r.wijzigingen === 1 ? "" : "en"})` : ""}`;
    const repoNaam = await vraagKeuze({
      titel: "EA-import via de server — repo",
      label: "Git-checkout op de server; gelezen wordt wat daar nu is uitgecheckt",
      opties: repos.map((r) => ({ waarde: r.naam, label: repoLabel(r) })),
      waarde: repos.some((r) => r.naam === laatste.repo) ? laatste.repo : repos[0].naam,
      bevestig: "Verder",
      zoekbaar: repos.length > 8,
    });
    if (!repoNaam) return;
    const repo = repos.find((r) => r.naam === repoNaam);
    // 2. Bestand — de server zoekt de .qea's (nieuwste eerst).
    const bestanden = await eaImportBestanden(repoNaam);
    if (!bestanden.length) {
      toonMelding({ titel: "Geen EA-bestanden", tekst: `In ${repoNaam} staan geen .qea- of .qeax-bestanden.` });
      return;
    }
    const bestand = await vraagKeuze({
      titel: `EA-import — ${repoNaam}`,
      label: `EA-bestand — ${bestanden.length} gevonden, nieuwste eerst`,
      opties: bestanden.map((b) => ({
        waarde: b.pad,
        label: `${b.pad}  (${mb(b.grootte)}, ${new Date(b.gewijzigd).toLocaleDateString("nl-NL")})`,
      })),
      waarde: laatste.repo === repoNaam && bestanden.some((b) => b.pad === laatste.bestand) ? laatste.bestand : bestanden[0].pad,
      bevestig: "Verder",
      zoekbaar: true,
    });
    if (!bestand) return;
    bewaarEaImportLaatste({ repo: repoNaam, bestand });
    // 3. Pakket.
    const pakketten = await eaImportPakketten(repoNaam, bestand);
    const pakket = await vraagKeuze({
      titel: `EA-import — ${bestand.split("/").pop()}`,
      label: `Pakket (met deelpakketten) — ${pakketten.length} pakketten; elk diagram gaat naar zijn eigen profiel`,
      opties: pakketten.map((p) => ({ waarde: String(p.id), label: p.pad })),
      bevestig: "Verder",
      zoekbaar: true,
    });
    if (!pakket) return;
    const pad = pakketten.find((p) => String(p.id) === pakket)?.pad || pakket;
    // 4. Waar in het project.
    const map = await vraagNaam({
      titel: "Waar in het project?",
      label: `Mappad voor "${pad.split(" / ").pop()}" (leeg = wortel; "A / B" maakt wat ontbreekt)`,
      waarde: "",
      bevestig: "Verder",
      leegToegestaan: true,
    });
    if (map === null) return;
    // 5. Bevestigen, met de twee keuzes die ertoe doen.
    const antwoord = await vraagBevestiging({
      titel: "EA-import starten?",
      tekst:
        `${repoNaam}${repo?.branch ? ` (${repo.branch})` : ""} / ${bestand}\n${pad}\n→ project "${project.naam}"${map ? `, map "${map}"` : ""}\n\n` +
        "Het verschil gaat als operaties in het log. Nieuw en gewijzigd komt mee; wat in EA weg is blijft staan, tenzij je dat hieronder aanvinkt.",
      bevestig: "Start",
      opties: [
        { sleutel: "pull", label: "Eerst git pull (fast-forward) op de checkout", aan: pullStandaard },
        { sleutel: "verwijderen", label: "Ook verwijderen wat in EA verdwenen is", aan: false },
      ],
    });
    if (!antwoord) return;
    const { taak } = await startEaImport(project.id, {
      repo: repoNaam,
      bestand,
      pakket,
      map,
      pull: !!antwoord.opties.pull,
      verdwenenVerwijderen: !!antwoord.opties.verwijderen,
    });
    // Volgen tot klaar/fout (de api houdt de taak in het geheugen).
    let stand;
    for (let n = 0; n < 900; n++) {
      await new Promise((r) => setTimeout(r, 2000));
      stand = await eaImportTaak(project.id, taak);
      if (stand.status !== "bezig") break;
    }
    if (!stand || stand.status === "bezig") {
      toonMelding({ titel: "EA-import loopt nog", tekst: "De taak is nog bezig op de server; de operaties komen vanzelf binnen via live synchroniseren." });
      return;
    }
    if (stand.status === "fout") {
      toonMelding({ titel: "EA-import mislukt", tekst: `${stand.fout || "onbekende fout"}\n\n${(stand.log || "").slice(-1500)}` });
      return;
    }
    const v = stand.verslag || {};
    const regels = Object.entries(v.profielen || {}).map(([naam, t]) => {
      const delen = [];
      if (t.diagrammen || t.elementen) delen.push(`${t.diagrammen} diagram${t.diagrammen === 1 ? "" : "men"} en ${t.elementen} elementen nieuw`);
      if (t.bijgewerkt) delen.push(`${t.bijgewerkt} bijgewerkt`);
      if (t.verwijderd) delen.push(`${t.verwijderd} verwijderd`);
      if (t.ongewijzigd) delen.push(`${t.ongewijzigd} ongewijzigd`);
      return `  • ${naam}: ${delen.join(", ") || "niets"}`;
    });
    // Direct binnenhalen (live sync doet het anders bij de volgende poll).
    if (useModellerenStore.getState().project.liveSync ?? true) await haalBinnen();
    toonMelding({
      titel: v.operaties ? "EA-import klaar" : "Niets te importeren",
      tekst:
        `${repoNaam} / ${bestand}${stand.branch ? `\n${stand.branch}${stand.commit ? ` @ ${stand.commit}` : ""}` : ""}\n${pad}\n\n` +
        (regels.length ? `Verwerkt via het operatielog (${v.operaties} operaties):\n${regels.join("\n")}` : "Geen verschil met wat er al stond.") +
        (v.mappenNieuw ? `\n${v.mappenNieuw} nieuwe mappen, ${v.plaatsingen} plaatsingen.` : "") +
        (v.meldingen?.length ? `\n\n${v.meldingen.join("\n")}` : ""),
    });
  } catch (e) {
    toonMelding({ titel: "EA-import via de server", tekst: e?.message || String(e) });
  }
}

/**
 * Stille snapshot (compactie, onderdeel 6): zoals "Naar server sturen", maar
 * zonder dialogen. 409 = een ander was eerder: neem de servergrens over.
 * Aangeroepen door de verzender als het log ver genoeg voorbij de grens staat.
 */
async function maakSnapshotStil() {
  const { project, zetProject } = useModellerenStore.getState();
  if (project.serverVersie == null) return;
  const inhoud = bouwProjectData();
  try {
    const meta = await slaProjectOp(project.id, {
      naam: project.naam,
      inhoud,
      versie: project.serverVersie,
      tot_volgnummer: project.laatsteVolgnummer || 0,
    });
    zetProject({ serverVersie: meta.versie, totVolgnummer: meta.tot_volgnummer || 0, laatsteSync: new Date().toISOString() });
  } catch (e) {
    // In gebruik door een ander (api 0.20.0): stil; de verzender probeert het later opnieuw.
    if (e?.status === 409 && e.reden === "project_in_gebruik") return;
    if (e?.status === 409 && e.server) {
      zetProject({ serverVersie: e.server.versie, totVolgnummer: e.server.tot_volgnummer || 0 });
    }
    // 404/offline: de verzender meldt dat al; niets te doen.
  }
}

/**
 * Snapshot opnieuw laden zonder dialogen (de server zei: te oud om bij te
 * praten). De werkruimte (tabs) blijft; daarna de operaties ná de grens.
 */
async function herlaadSnapshotStil() {
  const { project } = useModellerenStore.getState();
  if (project.serverVersie == null) return;
  try {
    const rec = await haalProjectOp(project.id);
    const uit = normaliseerProjectData(rec.inhoud);
    if (!uit.ok) return;
    // De kop (soort, versie, …) uit het werkbestand houden; naam en id van de server zijn leidend.
    const data = { ...uit.data, project: { ...uit.data.project, id: rec.id, naam: rec.naam } };
    pasProjectToe(data, { serverVersie: rec.versie, laatsteVolgnummer: rec.tot_volgnummer || 0, herkomst: rec.herkomst ?? null, recht: rec.recht ?? null });
    await haalBinnen({ inclusiefEigen: true });
    useModellerenStore.getState().zetProject({ laatsteSync: new Date().toISOString() });
    menuBus.emit("menu:ververs");
  } catch {
    /* offline: de verzender meldt dat al */
  }
}

/**
 * "Van server ophalen…" en "Open van de centrale…": kies uit de lijst; vervangt het huidige
 * project. Met `opCentrale` komt de lijst van de centrale en blijft het project daar staan.
 */
function haalVanServer({ opCentrale = false } = {}) {
  const { project } = useModellerenStore.getState();
  const waar = opCentrale ? "de centrale" : "de server";
  useProjectServerStore.getState().openen({
    // "huidig" alleen bij het project dat van dezelfde plek komt.
    huidigId: !!project.opCentrale === opCentrale ? project.id : null,
    opCentrale,
    onKies: async (meta) => {
      const zelfde = meta.id === project.id && !!project.opCentrale === opCentrale;
      const ok = await vraagBevestiging({
        titel: opCentrale ? "Van de centrale openen" : "Van de server ophalen",
        tekst: zelfde
          ? `"${meta.naam}" (versie ${meta.versie}) van ${waar} ophalen?\n\nJe lokale wijzigingen sinds de laatste sync worden overschreven.`
          : `"${meta.naam}" ophalen?\n\nDit vervangt je huidige project "${project.naam}" in deze browser. Annuleer en parkeer het eerst (Nieuw project… / Exporteer project…) als je het wilt bewaren.`,
        bevestig: "Ophalen",
      });
      if (!ok) {
        return;
      }
      await openServerProject(meta.id, { opCentrale });
    },
  });
}

/**
 * Toegang tot de centrale voor het menu: één keer gevraagd per sessie; het menu ververst als het
 * antwoord er is. null = nog niet bekend.
 */
let _centraleToegang = null;
let _centraleToegangGevraagdOp = 0;
const CENTRALE_OPNIEUW_MS = 60_000;
function zorgVoorCentraleToegang() {
  // Gekoppeld: klaar voor deze sessie. Nog niet (bv. pas later ingelogd): hooguit eens per minuut opnieuw.
  if (_centraleToegang?.gekoppeld) return;
  const nu = Date.now();
  if (_centraleToegangGevraagdOp && nu - _centraleToegangGevraagdOp < CENTRALE_OPNIEUW_MS) return;
  _centraleToegangGevraagdOp = nu;
  centraleToegang().then((t) => {
    _centraleToegang = t;
    if (t.gekoppeld) menuBus.emit("menu:ververs");
  });
}

/** "Open van de centrale…": eerst vers vragen of het (nog) mag, dan de lijst. */
async function openVanCentrale() {
  const t = await centraleToegang({ vers: true });
  _centraleToegang = t;
  if (!t.gekoppeld) {
    toonMelding({ titel: "Centrale", tekst: "Deze instantie is (nu) niet aan een centrale gekoppeld, of je bent niet ingelogd." });
    return;
  }
  if (!t.toegestaan) {
    toonMelding({
      titel: "Centrale",
      tekst: `Je hebt hier geen permissie om naar de centrale te gaan (${t.centrale || "centrale"}).\n\nVraag de beheerder van deze instantie om je die te geven.`,
    });
    return;
  }
  haalVanServer({ opCentrale: true });
}

/**
 * Een project van de server in deze browser zetten (vervangt het huidige). Gedeeld door
 * "Van server ophalen…" en "Branch maken…" (10-11). → true als het gelukt is.
 */
async function openServerProject(id, { opCentrale = false } = {}) {
  try {
    const rec = await opCentraleAls(opCentrale, () => haalProjectOp(id));
    const uit = normaliseerProjectData(rec.inhoud);
    if (!uit.ok) {
      toonMelding({ tekst: `Serverproject onbruikbaar: ${uit.fout}` });
      return false;
    }
    // Naam en id van de server zijn leidend (hernoemd op de server telt).
    // De kop (soort, versie, …) uit het werkbestand houden; naam en id van de server zijn leidend.
    const data = { ...uit.data, project: { ...uit.data.project, id: rec.id, naam: rec.naam } };
    const onbekend = Object.keys(data.profielen || {}).filter((pid) => !getProfieltype(pid));
    if (onbekend.length) toonMelding({ tekst: `Profielen onbekend in deze Studio: ${onbekend.join(", ")}.
Niet te zien of te bewerken hier, maar ze blijven bewaard en gaan ongewijzigd mee terug naar de server.` });
    meldProfielVersies(data);
    pasProjectToe(data, { serverVersie: rec.versie, laatsteVolgnummer: rec.tot_volgnummer || 0, herkomst: rec.herkomst ?? null, recht: rec.recht ?? null, opCentrale });
    // Snapshot + wat er daarna in het operatielog kwam (ook eigen oude operaties).
    const n = await haalBinnen({ inclusiefEigen: true });
    useModellerenStore.getState().zetProject({ laatsteSync: new Date().toISOString() });
    // Ook wat er ná de snapshot in het log kwam (van een oudere Studio) krijgt zijn uuid's.
    planUuidAanvulling();
    if (n) menuBus.emit("menu:ververs");
    // Stap 7 (handlers/studio_centraal_rol.go): de MAIN van een centraal project is van de beheerder.
    if (rec.centraal && rec.recht === "lezen") {
      toonMelding({
        titel: "Centraal project",
        tekst: [
          `"${rec.naam}" is een centraal project: alleen de beheerder wijzigt het, voegt branches samen en brengt versies uit.`,
          "Als ontwerper werk je in een branch: rechtsklik op een map → Branch maken…. Daar is het jouw concept.",
          "Wat je hier verandert, gaat niet naar de server.",
        ].join("\n\n"),
      });
    }
    return true;
  } catch (e) {
    toonMelding({ tekst: `Ophalen mislukt: ${e?.message || e}` });
    return false;
  }
}

/** Wacht tot de modelstores uit de browseropslag geladen zijn (hooguit 5 s). */
function wachtOpModelStores() {
  const stores = getProfieltypen().filter((p) => !p.klassiek && p.useStore?.persist?.hasHydrated);
  return Promise.race([
    Promise.all(
      stores.map((p) => (p.useStore.persist.hasHydrated() ? null : new Promise((klaar) => p.useStore.persist.onFinishHydration?.(klaar))))
    ),
    new Promise((klaar) => setTimeout(klaar, 5000)),
  ]);
}

/**
 * Diepe link (dienstenmodule punt 2, 15-12): `/studio?project=&diagram=&element=&map=` opent
 * het project (als dat nog niet open is), het diagram als tab, het element geselecteerd en in
 * beeld, en de map open in de boom (geselecteerd als er geen diagram of element bij staat). Eén keer per pagina; zie studio/diepeLink.js.
 */
let _diepeLinkGevolgd = false;
// De link volgt Modelleren: staat de Studio op een andere activiteit, dan eerst daarheen.
if (typeof window !== "undefined" && heeftDiepeLink()) setTimeout(() => useStudioStore.getState().setActief("modelleren"), 0);
async function volgDiepeLink() {
  if (_diepeLinkGevolgd) return;
  _diepeLinkGevolgd = true;
  const link = neemDiepeLink();
  if (!link) return;
  const begin = useModellerenStore.getState();
  if (link.project && link.project !== begin.project.id) {
    // Eigen wijzigingen eerst naar de server; wat niet lukt, blijft in deze browser bij dat project.
    if (useOutboxStore.getState().ops.length) {
      try {
        await verzend();
      } catch {
        /* hieronder gevraagd */
      }
    }
    if (useOutboxStore.getState().ops.length) {
      const ok = await vraagBevestiging({
        titel: "Link openen",
        tekst: `De link opent een ander project in deze tab. Van "${begin.project.naam}" staan nog wijzigingen klaar die de server niet heeft; ze blijven in deze browser bewaard bij dat project.\n\nToch openen?`,
        bevestig: "Openen",
      });
      if (!ok) return;
    }
    if (!(await openServerProject(link.project))) return;
  } else {
    await wachtOpModelStores();
  }

  const talen = getProfieltypen()
    .filter((p) => !p.klassiek && p.useStore?.getState)
    .map((p) => {
      const st = p.useStore.getState();
      return { id: p.id, elements: st.elements || {}, diagrams: st.diagrams || {} };
    });
  const doel = zoekDoel(link, talen);
  const s = useModellerenStore.getState();

  if (doel.mapId) {
    if (s.mappen?.[doel.mapId]) {
      // De map en al zijn oudermappen open, dan selecteren en in beeld.
      for (let m = s.mappen[doel.mapId], n = 0; m && n < 64; m = s.mappen[m.ouderId], n++) {
        if (!isMapOpen(useModellerenStore.getState(), m.id)) useModellerenStore.getState().toggleMap(m.id);
      }
      // Selecteren alleen als de map het doel is; met een diagram of element wint dat.
      if (!doel.diagramId) s.selecteerMap(doel.mapId);
      setTimeout(() => document.querySelector(`[data-boomsleutel="map:${CSS.escape(doel.mapId)}"]`)?.scrollIntoView({ block: "center" }), 300);
    } else doel.problemen.push(`Map "${doel.mapId}" staat niet in dit project.`);
  }
  if (doel.profielId && doel.diagramId) {
    if (doel.elementId) zetWachtendeFocus({ profielId: doel.profielId, diagramId: doel.diagramId, elementId: doel.elementId });
    s.openTab(doel.profielId, doel.diagramId);
    // Stond het diagram al open, dan verandert er niets aan de tab: vraag het canvas zelf.
    setTimeout(() => menuBus.emit("studio:diepe-link-focus"), 0);
    if (doel.elementId) s.flits("el:" + elementKey(doel.profielId, doel.elementId));
  }
  if (doel.problemen.length) toonMelding({ titel: "Link", tekst: doel.problemen.join("\n") });
}

/** Biedt een bestaande branch aan; → true als die geopend is (of de gebruiker koos niets te doen). */
async function biedBestaandeBranchAan(branch, map) {
  const wie = branch.bijgewerkt_door || branch.eigenaar;
  const ok = await vraagBevestiging({
    titel: "Er is al een branch voor deze map",
    tekst: `Voor map "${map.naam}" bestaat al een branch: "${branch.naam || branch.id}"${wie ? ` (${wie})` : ""}.\n\nEén map heeft één branch; de werkplaats vindt hem ook terug. Openen? Dit vervangt het huidige project in deze browser.`,
    bevestig: "Openen",
  });
  // Een branch staat waar zijn MAIN staat: op de centrale als het open project daar staat.
  if (ok) await openServerProject(branch.id, { opCentrale: !!useModellerenStore.getState().project.opCentrale });
}

/**
 * "Branch maken…" op een map (10-11, Mark): afsplitsen met deze map als context. Bestaat er al
 * een niet-gearchiveerde branch voor de map (ook een van de werkplaats), dan die openen in plaats
 * van een tweede maken. Eigen wijzigingen gaan eerst naar de server, anders mist de branch ze.
 */
async function maakBranchVanMap(map) {
  const { project } = useModellerenStore.getState();
  const reden = waaromGeenBranch(project);
  if (reden) {
    toonMelding({ titel: "Branch maken", tekst: reden });
    return;
  }
  try {
    const bestaand = bestaandeBranch(await opCentraleAls(project.opCentrale, () => lijstProjecten()), project.id, map.id);
    if (bestaand) {
      await biedBestaandeBranchAan(bestaand, map);
      return;
    }
    if (useOutboxStore.getState().ops.length) {
      await verzend();
      if (useOutboxStore.getState().ops.length) {
        toonMelding({ titel: "Branch maken", tekst: "Je laatste wijzigingen staan nog niet op de server, dus de branch zou ze missen. Probeer het zo opnieuw." });
        return;
      }
    }
    const naam = await vraagNaam({
      titel: `Branch maken van map "${map.naam}"`,
      label: "Naam van de branch",
      waarde: standaardBranchNaam(project.naam, map.naam),
      bevestig: "Maken",
    });
    if (!naam) return;
    let meta;
    try {
      meta = await afsplitsen(project.id, { naam, mapId: map.id });
    } catch (e) {
      if (e?.status === 409 && e.reden === "branch_bestaat" && e.projectId) {
        // Net tegelijk gemaakt (bv. door de werkplaats): dezelfde branch gebruiken.
        await biedBestaandeBranchAan({ id: e.projectId, naam: "" }, map);
        return;
      }
      throw e;
    }
    const open = await vraagBevestiging({
      titel: "Branch gemaakt",
      tekst: `"${meta?.naam || naam}" staat op ${project.opCentrale ? "de centrale" : "de server"}, met map "${map.naam}" als context.\n\nNu openen? Dit vervangt "${project.naam}" in deze browser; MAIN blijft op ${project.opCentrale ? "de centrale" : "de server"}.`,
      bevestig: "Openen",
      annuleer: "Hier blijven",
    });
    if (open) await openServerProject(meta.id, { opCentrale: !!project.opCentrale });
  } catch (e) {
    toonMelding({ titel: "Branch maken", tekst: `Mislukt: ${e?.message || e}` });
  }
}

/**
 * Herkomst van het open serverproject bijwerken (branch, 09-11): een project dat vóór deze
 * Studio-versie geladen werd, kent `herkomst` nog niet (undefined). Eenmalig per project-id; de
 * naam van MAIN komt uit de projectenlijst.
 */
let _herkomstGevraagd = null;
function zorgVoorHerkomst(project) {
  if (project.serverVersie == null || _herkomstGevraagd === project.id) return;
  if (project.herkomst !== undefined && (!isBranch(project.herkomst) || project.ouderNaam)) return;
  _herkomstGevraagd = project.id;
  (async () => {
    try {
      const herkomst = project.herkomst !== undefined ? project.herkomst : ((await haalProjectOp(project.id))?.herkomst ?? null);
      let ouderNaam = null;
      if (isBranch(herkomst)) {
        const lijst = await opCentraleAls(project.opCentrale, () => lijstProjecten()).catch(() => []);
        ouderNaam = (lijst || []).find((m) => m.id === herkomst.ouderProject)?.naam || null;
      }
      if (useModellerenStore.getState().project.id === project.id) useModellerenStore.getState().zetProject({ herkomst, ouderNaam });
    } catch {
      _herkomstGevraagd = null; // offline: later opnieuw
    }
  })();
}

/** Menubalk = eigen Project-menu + de menu's van het profiel van de actieve tab. */
function menus(ctx) {
  const { project } = useModellerenStore.getState();
  zorgVoorHerkomst(project);
  zorgVoorCentraleToegang();
  const branch = isBranch(project.herkomst);
  const branchRegel = branch
    ? herkomstRegel(project.herkomst, { ouderNaam: project.ouderNaam, mapNaam: useModellerenStore.getState().mappen?.[project.herkomst.mapId]?.naam })
    : "";
  const sync = useSyncStore.getState();
  const liveAan = project.serverVersie != null && (project.liveSync ?? true);
  const syncStand =
    project.serverVersie == null
      ? "alleen lokaal"
      : `${project.opCentrale ? "centrale" : "server"} v${project.serverVersie}` +
        (!liveAan
          ? " · live-sync uit"
          : sync.stand === "ok"
            ? sync.teVerzenden
              ? ` · ${sync.teVerzenden} te verzenden`
              : sync.kanaal === "verbonden"
                ? " · live"
                : " · gesynchroniseerd (poll)"
            : sync.stand === "bezig"
              ? " · verzenden…"
              : sync.stand === "offline"
                ? ` · offline (${sync.teVerzenden} wachten)`
                : sync.stand === "nietOpServer"
                  ? ` · niet (meer) op de ${project.opCentrale ? "centrale" : "server"}`
                  : sync.stand === "fout"
                    ? " · fout bij verzenden"
                    : "");
  const projectMenu = {
    id: "project",
    label: "Project",
    // Naam (en branch) van het open project naast de titel (10-11).
    ...projectKop(project, { mapNaam: branch ? useModellerenStore.getState().mappen?.[project.herkomst.mapId]?.naam : null }),
    items: [
      { type: "kop", label: `${project.naam} — ${syncStand}` },
      ...(project.opCentrale && studioTeOudVoorCentrale()
        ? [{ type: "kop", label: `Alleen lezen: de centrale vraagt Studio ${studioTeOudVoorCentrale()} of nieuwer` }]
        : []),
      ...(branch ? [{ type: "kop", label: branchRegel }] : []),
      ...(liveAan && sync.kanaal === "verbonden" && aanwezigSamengevat().anderen
        ? [
            {
              type: "kop",
              label:
                "Online: " +
                aanwezigSamengevat()
                  .personen.map((p) => `${p.naam}${p.ik ? " (jij)" : ""}${p.tabs > 1 ? ` ×${p.tabs}` : ""}`)
                  .join(", "),
            },
          ]
        : []),
      { id: "proj-hernoem", label: "Hernoem project…", onClick: hernoemProject },
      { id: "proj-simulatie-bewaren", label: "Bewaarbeleid van simulaties…", uitleg: "Hoe lang bewaarde simulatieruns blijven staan; een scenario kan het zelf anders zeggen.", onClick: kiesSimulatieBewaarbeleid },
      { id: "proj-gebruikt", label: "Gebruikte projecten…", uitleg: "Een ander project gebruiken (bv. een bibliotheek): zijn elementen staan hier alleen-lezen en je verwijst ernaar, zonder kopiëren.", onClick: openGebruikteProjecten },
      { id: "proj-info", label: "Projectinformatie…", uitleg: "Soort, versie en welke profielen en weergaven dit project gebruikt.", onClick: toonProjectInformatie },
      // De centrale plek (plan Sidecar-project §8, stap 5; centraalActies.jsx). Sinds 11-12 ook
      // voor een modelproject: een versie voor wie het project gebruikt (Gebruikte projecten fase 4).
      ...(true
        ? [{
            id: "proj-uitbrengen",
            label: soortVan(project) === SOORT_MODEL ? "Versie uitbrengen (voor wie dit project gebruikt)…" : "Breng versie uit…",
            uitleg: soortVan(project) === SOORT_MODEL
              ? "De huidige stand als onveranderlijke versie op de server; andere projecten kunnen haar gebruiken en vastpinnen."
              : "De huidige stand als onveranderlijke versie op de server (beheerder, op de centrale).",
            disabled: project.serverVersie == null,
            onClick: () =>
              brengVersieUitActie({
                huidig: () => useModellerenStore.getState().project,
                verzend,
                bouwInhoud: bouwProjectData,
                zetProject: (patch) => useModellerenStore.getState().zetProject(patch),
              }),
          }]
        : []),
      { id: "proj-centraal", label: "Centrale versies…", uitleg: "De uitgebrachte versies van de profielen en weergaven; laden of openen.", onClick: () => toonCentraleVersiesActie({ openAlsProject }) },
      { id: "proj-graaf", label: "Versiegraaf…", uitleg: "De versies als graaf: hoofdlijn, onderhoudslijnen, merges; een onderhoudslijn starten.", onClick: () => toonVersieGraafActie({ openServerProject }) },
      // Klantaanpassingen als delta (stap 8; klantActies.jsx).
      ...(soortVan(project) !== SOORT_MODEL
        ? [{
            id: "proj-klant-vastleggen",
            label: "Klantaanpassing vastleggen…",
            uitleg: "Wat er anders is dan de basisversie, als delta van een klant (beheerder).",
            disabled: !project.versie,
            onClick: () => legKlantAanpassingVastActie({ huidig: () => useModellerenStore.getState().project, bouwInhoud: bouwProjectData }),
          }]
        : []),
      { id: "proj-klant", label: "Klantaanpassingen…", uitleg: "De delta's per klant: de klantversie openen of laden, of op een nieuwe basis zetten.", onClick: () => toonKlantAanpassingenActie({ openAlsProject }) },
      { id: "proj-nieuw", label: "Nieuw project… (huidige parkeren)", uitleg: "Begin leeg; het huidige project blijft in deze browser bewaard.", onClick: nieuwProject },
      { type: "separator" },
      { id: "proj-push", label: "Naar server sturen (snapshot)", uitleg: "Zet het project op de server, zodat anderen erin kunnen meewerken.", onClick: stuurNaarServer },
      { id: "proj-pull", label: "Van server ophalen…", uitleg: "Open een project van de server; daar regel je ook wie toegang heeft.", onClick: () => haalVanServer() },
      // De centrale (plan 2026-11-30, stap 4): alleen als deze instantie eraan gekoppeld is.
      ...(_centraleToegang?.gekoppeld
        ? [{
            id: "proj-centrale-open",
            label: "Open van de centrale…",
            uitleg: _centraleToegang.toegestaan
              ? `Open een project dat op de centrale staat${_centraleToegang.naam_op_centrale ? `; daar ben je ${_centraleToegang.naam_op_centrale}` : ""}. Het blijft daar staan; een branch ook.`
              : "Je hebt hier (nog) geen permissie voor de centrale; vraag de beheerder van deze instantie.",
            onClick: openVanCentrale,
          }]
        : []),
      // Marks (18-11): het beheer is ook bereikbaar zonder dat er al een laag of mark is.
      { id: "proj-marks", label: "Marks: lagen en soorten…", uitleg: "Lagen maken en kiezen, en eigen marksoorten van dit project.", onClick: () => window.dispatchEvent(new CustomEvent("omnium:marks-beheer")) },
      // Branch (afgeleid project, 09-11, stap 1): het verschil met MAIN; mergen nog met de hand.
      ...(branch
        ? [{
            id: "proj-verschil-main",
            label: "Verschil met MAIN…",
            uitleg: "Wat deze branch en MAIN sinds het afsplitsen veranderden: nieuw, gewijzigd, weg, conflict.",
            onClick: () => useVerschilMetMainStore.getState().openen({ projectId: project.id, regel: branchRegel, teVerzenden: useSyncStore.getState().teVerzenden || 0 }),
          }]
        : []),
      // Register bouwen uit dit project (07-11): alleen waar de server een devloop is.
      ...(registerBouwenBeschikbaar()
        ? [{ id: "proj-register", label: "Register bouwen…", uitleg: "De server bouwt het register uit dit project (beheerwachtwoord nodig).", disabled: project.serverVersie == null, onClick: () => bouwRegister(project) }]
        : []),
      {
        id: "proj-ea-import",
        label: "EA-import via de server (uit git)…",
        disabled: project.serverVersie == null,
        onClick: eaImportViaServer,
      },
      {
        id: "proj-live",
        label: "Live synchroniseren (wijzigingen heen en terug)",
        checked: liveAan,
        disabled: project.serverVersie == null,
        onClick: () => useModellerenStore.getState().zetProject({ liveSync: !(project.liveSync ?? true) }),
      },
      {
        id: "proj-ververs",
        label: "Nu verversen (wijzigingen van anderen)",
        disabled: !liveAan,
        onClick: async () => {
          await verzend();
          const n = await haalBinnen();
          const st = useSyncStore.getState();
          if (st.stand === "offline" || st.stand === "fout" || st.stand === "nietOpServer") toonMelding({ titel: "Verversen", tekst: `${st.fout || st.stand}` });
          else if (n) menuBus.emit("menu:ververs");
        },
      },
      { type: "separator" },
      { id: "proj-export", label: "Exporteer project (structuur + modellen)…", uitleg: "Het hele project als JSON-bestand (back-up, doorgeven).", onClick: () => exporteerProject() },
      { id: "proj-import", label: "Importeer project…", uitleg: "Een geëxporteerd project-bestand openen.", onClick: kiesEnImporteerProject },
      { type: "separator" },
      { id: "proj-transform", label: "Transformeren…", uitleg: "Importeren, omzetten tussen talen en exporteren.", onClick: () => useTransformStore.getState().openen(null) },
      // Ook in het rechtsklikmenu van een map; hier zodat het opdrachtenpalet het vindt
      // (Mark, 14-10). Werkt op de geselecteerde map.
      {
        id: "proj-document",
        label: "Document maken…",
        uitleg: "Een document uit een map: use case-overzicht, gegevenswoordenboek, … (ook via rechtsklik op een map).",
        onClick: () => useTransformStore.getState().openen(useModellerenStore.getState().mapSelectie || null, "export"),
      },
    ],
  };
  const { profiel } = actieveTabInfo();
  const ruw = profiel
    ? typeof profiel.menus === "function"
      ? profiel.menus(ctx)
      : profiel.menus
    : [];
  const profielMenus = Array.isArray(ruw) ? ruw : [];
  // Bestand → Importeer Sparx EA: één pakket, elk diagram naar zijn eigen
  // profiel (UML/MIM, Activity, Use case) — los van het actieve tabblad, zie
  // diagramprofielen/ea/importQeaProject.js. Komt onder het Bestand-menu van
  // het actieve profiel als dat er een heeft, anders onder het standaard-Bestand.
  // Bovenaan in Bestand, vóór de profiel-eigen import ("… alleen dit
  // profiel …"): dit is de import die je in Modelleren wilt (Mark, 09-10
  // pakte de profiel-variant en kreeg alleen het use case-diagram).
  const eaItem = {
    id: "proj-import-ea",
    label: "Importeer Sparx EA (.qea)…",
    onClick: () => importeerQeaInProject({ kiesDoel: kiesDoelmapVoorEa, naImport: plaatsEaInProjectboom }),
  };
  // V3 (bestand of API) als delta in het canonieke model van het project — zelfde vorm
  // als de EA-merge; vervangt niets (Mark, 31-10). Zie studio/activities/v3ImportProject.js.
  const v3Item = {
    id: "proj-import-v3",
    label: "Importeer V3 in project (alleen wijzigingen)…",
    onClick: () => importeerV3InProject(),
  };
  // In Modelleren is er maar één EA-import, en die doet altijd hetzelfde,
  // welk tabblad ook actief is (Mark, 09-10): de profiel-eigen varianten
  // ("… alleen dit profiel …") verdwijnen hier uit het Bestand-menu; ze
  // blijven bestaan in de losse profiel-activiteiten.
  const isSep = (it) => it?.type === "separator" || it?.sep === true;
  const zonderProfielEa = (items) => {
    const uit = (items || []).filter((it) => !(typeof it?.label === "string" && /Sparx EA/.test(it.label) && /alleen dit profiel/.test(it.label)));
    // De profiel-import stond vooraan met een scheidingslijn erachter; zonder
    // dat item blijft de lijn over en staan er twee onder elkaar (Mark, 10-10).
    while (uit.length && isSep(uit[0])) uit.shift();
    return uit.filter((it, i) => !(isSep(it) && isSep(uit[i - 1])));
  };
  const bestandIdx = profielMenus.findIndex((m) => m?.id === "bestand");
  const metEa =
    bestandIdx >= 0
      ? profielMenus.map((m, i) => (i === bestandIdx ? { ...m, items: [eaItem, v3Item, { type: "separator" }, ...zonderProfielEa(m.items)] } : m))
      : [...profielMenus, { id: "bestand", aanvullen: true, items: [eaItem, v3Item] }];
  return [projectMenu, ...metEa];
}

export default {
  id: "modelleren",
  label: "Modelleren",
  icon: <IconModelleren />,
  groep: "modelleren",
  // Geen status meer (Mark 13-11): uit preview, dus geen stip en ook zichtbaar met Labs uit.
  Provider,
  Sidebar,
  Main,
  Inspector,
  sidebarLabel: "Project",
  inspectorLabel: "Eigenschappen",
  menus,
};
