/**
 * profielOntwerpActivity — "Profiel-ontwerp (0.5)": trede 2 van de
 * meta-editor (plan §8.9), conform het metamodel: Elementtype ◆
 * Compartimenttype ◆ Veldtype, elk met eigen properties.
 *
 * - Start met een geseed voorbeeld-ontwerp (het e2e-scenario: Ster/Planeet).
 * - *Ontwerp → Bekijk bestaand profiel…* laadt een geregistreerd profiel
 *   (canoniek-uml, puur-uml, oas31, eigen profielen) als ontwerp-diagram.
 * - *Ontwerp → Activeer profiel…* (voorheen "Genereer & registreer" — dat
 *   botste met het register-genereren) vertaalt de tekening naar een
 *   descriptor-kern en registreert hem live; bestaat het profiel al, dan
 *   wordt het ververst. Zelfde kanaal als trede 1, dus daarna ook te
 *   bekijken/bijschaven in "Profiel (0.5)". Ook via rechtsklik op de canvas.
 * - Elk diagram stelt hier een profiel voor: menu's en dialogen zeggen
 *   daarom "profiel" (diagramTerm).
 */
import { IconProfielOntwerp05 } from "../icons";
import useStudioStore from "../useStudioStore";
import { getDiagramType, alleDiagramTypes } from "../../diagramcore/types/typeRegistry.js";
import { maakDiagramActiviteit } from "./maakDiagramActiviteit.jsx";
import ShapeSetPaneel from "./shapeSetPaneel.jsx";
import { registreerM3Editors } from "./m3Editors.jsx";
import { maakGeneriekeMaakElement } from "./profielGereedschap.js";
import { ontwerpDescriptor, registreerProfielOntwerp } from "./m3Profiel.js";
import { ontwerpStaatVan } from "./profielContainer.js";
import "./regelsetsIngebouwd.js";
import { alleRegelsets } from "../../transformatie/regelsetCatalogus.js";
import { sidecarProject } from "../sidecarProject.js";
import { downloadJson } from "../studioUtils.js";
import { vraagNaam, vraagBevestiging, toonMelding } from "../naamDialog.jsx";
import {
  PROFIEL_ONTWERP_ID,
  bouwProfielUitOntwerp,
  ontwerpUitProfiel,
  ontwerpUitAlleProfielen,
  pasStandaardLayoutToe,
  layoutSleutels,
  voorbeeldOntwerpMetRegel,
  elementenVanDiagram,
} from "./profielOntwerp.js";
import {
  bewaarProfiel,
  registreerProfielAlsActiviteit,
  leesProfielLayouts,
  bewaarProfielLayout,
} from "./profielRegistratie.jsx";

// De ontwerptaal is het M3 (ontwerptaal.js): getallen en samengestelde waarden hebben een eigen invoer.
registreerM3Editors();
// De taal zelf staat in m3Profiel.js: de activiteit Profiel (M3) in Modelleren deelt hem.
const descriptor = ontwerpDescriptor;
registreerProfielOntwerp();

/**
 * Vertaal het áctieve diagram (= profiel) naar een descriptor en registreer
 * hem als activiteit; een bestaand profiel met dezelfde id wordt ververst.
 */
export async function activeerProfiel(useStore) {
  const id = await vraagNaam({ titel: "Profiel activeren", label: "Profiel-id (kleine letters en koppeltekens)", waarde: "mijn-profiel", bevestig: "Volgende" });
  if (!id) return;
  const label = (await vraagNaam({ titel: "Profiel activeren", label: "Naam in de activity bar", waarde: id, bevestig: "Volgende" })) || id;
  // P05: eigen embleem in de activity bar (1-2 tekens); git-persistent via
  // de kern. Leeg = het standaard profiel-icoon.
  const embleem = (
    (await vraagNaam({ titel: "Profiel activeren", label: "Embleem voor de activity bar (1-2 tekens, leeg = standaard)", waarde: "", bevestig: "Activeer", leegToegestaan: true })) || ""
  )
    .trim()
    .slice(0, 2);
  try {
    // P01: activeer het áctieve diagram — de sandbox kan meerdere
    // profielen naast elkaar bevatten (één per diagram). Shape-sets en de
    // typering-standaard zijn Style-data op het diagram (P07) en gaan
    // pass-through mee.
    const staat = useStore.getState();
    const diag = staat.diagrams[staat.actiefDiagramId] || {};
    // Sinds 22-11: hangt het diagram onder een Profiel (een view), dan is het hele Profiel het
    // profiel, met al zijn views (profielContainer.js). Anders, zoals voorheen, het diagram.
    const container = diag.profiel ? staat.elements[diag.profiel] : null;
    const kern = bouwProfielUitOntwerp(
      container
        ? ontwerpStaatVan(container, staat)
        : {
            elements: elementenVanDiagram(staat, staat.actiefDiagramId),
            shapeSets: diag.shapeSets,
            typeWeergave: diag.typeWeergave,
            m3Profiel: diag.m3Profiel,
          },
      { id, label }
    );
    if (embleem) kern.embleem = embleem;
    const activiteitId = registreerProfielAlsActiviteit(kern);
    bewaarProfiel(kern);
    useStudioStore.getState().setActief(activiteitId);
  } catch (e) {
    toonMelding({ tekst: `Activeren mislukt: ${e?.message || e}` });
  }
}

/** Laad een geregistreerd profiel als éxtra ontwerp-diagram in de sandbox. */
export async function bekijkBestaandProfiel(useStore) {
  const ids = alleDiagramTypes()
    .map((dt) => dt.id)
    .filter((dtId) => dtId !== PROFIEL_ONTWERP_ID);
  const keuze = await vraagNaam({ titel: "Profiel laden", label: `Welk profiel? (beschikbaar: ${ids.join(", ")})`, waarde: ids[0] || "", bevestig: "Laad" });
  if (!keuze) return;
  const gekozen = getDiagramType(keuze.trim());
  if (!gekozen) {
    toonMelding({ tekst: `Onbekend profiel "${keuze}".` });
    return;
  }
  // P01: elk bekeken profiel wordt een éigen diagram in de sandbox,
  // naast wat er al staat — activeren werkt per diagram.
  const ontwerp = ontwerpUitProfiel(gekozen);
  // De gegevens op diagram-niveau (shape-sets, typering, de eigenschappen van het profiel) gaan mee.
  const { id: _id, naam: _naam, nodes: _nodes, edges: _edges, ...diagramGegevens } = Object.values(ontwerp.diagrams)[0] || {};
  useStore.getState().addDiagram({
    ...diagramGegevens,
    id: `ontw_${gekozen.id}_${Date.now()}`,
    naam: gekozen.label || gekozen.id,
    diagramType: PROFIEL_ONTWERP_ID,
  });
  const dId = useStore.getState().actiefDiagramId;
  for (const el of Object.values(ontwerp.elements)) {
    useStore.getState().addElement(el);
  }
  // Een eerder bewaarde standaard-layout voor dit profiel wint van de
  // gegenereerde posities.
  const nodes = pasStandaardLayoutToe(
    ontwerp.elements,
    Object.values(ontwerp.diagrams)[0]?.nodes || [],
    leesProfielLayouts()[gekozen.id]
  );
  for (const n of nodes) {
    useStore.getState().addElementToDiagram(dId, n.elementId, n.position);
  }
}

/**
 * Bewaar de layout van het actieve ontwerp-diagram als standaard voor het
 * profiel: bij elk volgend laden (herlaad of "Bekijk bestaand…") komen de
 * nodes weer zo te staan. Sleutels zijn naam-gebaseerd (zie layoutSleutels),
 * want de gegenereerde element-ids verschillen per laadbeurt.
 */
function bewaarLayoutAlsStandaard(useStore) {
  const s = useStore.getState();
  const d = s.diagrams[s.actiefDiagramId];
  if (!d) return;
  const m = /^ontw_(.+?)(?:_\d{10,})?$/.exec(d.id);
  if (!m) {
    toonMelding({
      titel: "Geen geregistreerd profiel",
      tekst:
        "Dit ontwerp is niet uit een geregistreerd profiel geladen.\n" +
        "Activeer het eerst (dan krijgt het een profiel-id) en laad het opnieuw.",
    });
    return;
  }
  const layout = {};
  for (const { node, sleutel } of layoutSleutels(s.elements, d.nodes)) {
    layout[sleutel] = { x: Math.round(node.position.x), y: Math.round(node.position.y) };
  }
  bewaarProfielLayout(m[1], layout);
  toonMelding({ tekst: `Layout bewaard als standaard voor profiel "${m[1]}".` });
}

/**
 * Het sidecar-project (PROF-1): alle geregistreerde profielen in de M3-taal en alle regelsets uit
 * de catalogus als één projectbestand. Openen met Project → Importeer project…; dan staan ze in
 * Modelleren onder Profielen en Transformaties.
 */
/**
 * De profielen die in het sidecar-project horen: alles behalve de M3-taal zelf. Transformatie staat
 * er sinds 23-11 bij (map Plumbing; Mark: "transformatie staat niet als M2 tussen de profielen"),
 * maar wordt net als het M3 niet uit het project in de tool geladen (profielenUitProject.js).
 */
export const sidecarDescriptors = () => alleDiagramTypes().filter((dt) => dt.id !== PROFIEL_ONTWERP_ID);

export function exporteerSidecarProject() {
  const descriptors = sidecarDescriptors();
  const project = sidecarProject({
    descriptors,
    vermeldingen: alleRegelsets(),
    taalDescriptors: { m3: getDiagramType(PROFIEL_ONTWERP_ID), transformatie: getDiagramType("transformatie") },
  });
  downloadJson({ ...project, geexporteerd: new Date().toISOString() }, "omnium-sidecar.studio-project.json");
  toonMelding({ tekst: `Sidecar-project geëxporteerd: ${descriptors.length} profielen en ${alleRegelsets().length} regelsets. Openen kan met Project → Importeer project….` });
}

/** Voorbeeld-ontwerp (Ster ◆ Planeet) laden — vervangt de sandbox. */
async function laadVoorbeeld(useStore) {
  if (
    Object.keys(useStore.getState().elements).length &&
    !(await vraagBevestiging({ titel: "Voorbeeld laden", tekst: "Voorbeeld-ontwerp laden? De huidige sandbox wordt vervangen.", bevestig: "Laad voorbeeld", gevaar: true }))
  ) {
    return;
  }
  useStore.getState().laadModel(voorbeeldOntwerpMetRegel());
  useStore.temporal.getState().clear();
}

export default maakDiagramActiviteit({
  id: "profielOntwerp05",
  label: "Profiel-ontwerp",
  icon: <IconProfielOntwerp05 />,
  // De probeerhoek (blijft, Mark 23-11: iets uitproberen zonder project); de ingang is sinds stap 9 deel 2 de activiteit Profielen (projectZicht.jsx,
  // Mark 22-11). Via Ga naar en de instellingen van de balk blijft het bereikbaar.
  standaardVerborgen: true,
  // Gereedschap, geen modelleeractiviteit (zie profielActivity).
  groep: "beheer",
  descriptor,
  maakElement: maakGeneriekeMaakElement(descriptor),
  // Bewust géén persistKey. De inhoud van deze editor is afgeleid: herlaadUitModel
  // bouwt hem op uit álle geregistreerde profielen (twintig stuks) plus de layouts
  // uit studio05-profiel-layouts. Die materialisatie wegschrijven kostte meer dan de
  // 5 MB die localStorage biedt, waardoor setItem faalde en de React-app crashte bij
  // het openen van de editor — alleen in productie, want in dev schrijft de
  // studio05Map-plugin naar bestanden op schijf. createDiagramStore werkt zonder
  // persistKey (zie de vroege return daar); sandbox-werk overleeft nu geen herlaad,
  // maar dat deed het hiervoor ook niet — de schrijfactie mislukte immers.
  taakbalkSleutel: "studio05-taakbalken-profiel-ontwerp",
  menuPrefix: "po05",
  menuLabel: "Ontwerp",
  kleur: "#94a3b8",
  // Elk diagram is hier een profiel — menu's en dialogen praten mee.
  diagramTerm: "profiel",
  previewTekst:
    "Teken Elementtypen ◆ Compartimenttypen ◆ Veldtypen + verbindingsregels; Ontwerp → Activeer profiel maakt er een activiteit van.",
  devHookNaam: "__profielOntwerpStore",
  // Eén profiel per diagram: de browser toont alleen het actieve profiel
  // (anders stapelen de verbindingsregels van alle profielen op).
  browserAlleenActiefDiagram: true,
  // P07: shape-set-matrix in een verstelbaar onder-dock (Style-domein,
  // alleen in de profiel-editor — een gewoon diagram heeft dit niet).
  onderPaneel: { id: "shapesets", label: "Shape-sets (vorm per elementtype)", Component: ShapeSetPaneel },
  koppeling: {
    /**
     * Herlaad = álle geregistreerde profielen als ontwerp-diagrammen naast
     * elkaar (met hun bewaarde standaard-layouts); zonder registraties valt
     * hij terug op het voorbeeld-ontwerp.
     */
    herlaadUitModel: () => {
      const dts = alleDiagramTypes().filter((dt) => dt.id !== PROFIEL_ONTWERP_ID);
      if (!dts.length) return voorbeeldOntwerpMetRegel();
      const layouts = leesProfielLayouts();
      return ontwerpUitAlleProfielen(dts, (pid) => layouts[pid]);
    },
    herlaadLabel: "Laad alle geregistreerde profielen…",
  },
  hoofdmenuExtra: [
    { id: "activeer", ontwerp: true, label: "Activeer profiel… (registreer/ververs)", run: activeerProfiel },
    { id: "bekijk-profiel", label: "Bekijk bestaand profiel als ontwerp…", run: bekijkBestaandProfiel },
    { id: "bewaar-layout", ontwerp: true, label: "Bewaar layout als standaard voor dit profiel", run: bewaarLayoutAlsStandaard },
    { id: "voorbeeld", label: "Laad voorbeeld-ontwerp (Ster ◆ Planeet)…", run: laadVoorbeeld },
    { id: "sidecar", label: "Exporteer het sidecar-project (profielen en transformaties)", run: exporteerSidecarProject },
  ],
  // Zelfde acties onder de rechtermuisknop op een leeg stuk canvas.
  canvasMenuExtra: [
    { id: "activeer-ctx", ontwerp: true, label: "Activeer profiel…", run: activeerProfiel },
    { id: "bewaar-layout-ctx", ontwerp: true, label: "Bewaar layout als standaard", run: bewaarLayoutAlsStandaard },
  ],
});
