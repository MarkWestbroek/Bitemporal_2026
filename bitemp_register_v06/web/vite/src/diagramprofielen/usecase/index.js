// @ts-check
/**
 * usecase — een UML use case-profiel op de generieke diagram-motor
 * (sessie 2026-07-17). Structureel het kleinste gedragsdiagram: in essentie
 * "een class-diagram met andere symbolen" — actoren, use cases en een
 * systeemkader, verbonden met associaties, «include»/«extend» en
 * generalisatie. Geen nieuwe motor-primitieven nodig:
 *
 *   - **actor** / **use case** — eigen shapes (strekfiguur, ellips);
 *   - **systeemkader** — container (containerVoor "bevat", zoals packages):
 *     use cases erin slepen legt het lidmaatschap;
 *   - **include/extend** — gestippelde pijl met een vast «stereotype»-label
 *     via de edgeLabels-hook;
 *   - **generalisatie** — dichte driehoekspunt (actor→actor, uc→uc).
 *
 * De verbindingsregels dragen de basisvalidatie: een associatie loopt
 * tussen actor en use case, include/extend alleen tussen use cases,
 * generalisatie alleen binnen dezelfde soort.
 */
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { registreerGedragTypeIconen } from "../gedragTypeIconen.jsx";
import "./vormen.js"; // de ShapeTypes (één tekenaar, stap 4): canvas, documenten en render-svc
import { controleerUseCase } from "./controle.js";

export const USECASE_ID = "usecase";

const KLEUR_VELD = { key: "kleur", datatype: "colour" };

/** Vast stereotype-label («include»/«extend») midden op de lijn. */
const stereotypeLabel = (tekst) => ({
  edgeLabels: () => ({ kaal: [{ zijde: "midden", delen: [{ tekst, soort: "constraint" }] }] }),
});

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
const elementTypes = [
  {
    id: "actor",
    label: "Actor",
    omschrijving: "Rol buiten het systeem die ermee interacteert.",
    kort: "Actor",
    icoon: "uc-actor",
    shape: "uc-actor",
    resizebaar: false,
    properties: [],
  },
  {
    id: "usecase",
    uitwerking: true, // M3: diagrammen (bv. een activiteitendiagram) hangen er in de boom onder
    omtrek: "ellips",
    label: "Use case",
    omschrijving: "Samenhangend stuk functionaliteit met waarde voor een actor.",
    kort: "UC",
    icoon: "uc-usecase",
    shape: "uc-ellips",
    kleur: "#e0f2fe",
    // Use case-sjabloon (18-10, Mark; naar Cockburn): doel en trigger, pre- en
    // postconditie, en de flow of events als vrije tekst. Later preciezer: de
    // flows als afleiding uit het activiteitendiagram eronder (uitwerking), en
    // scenario's als benoemde, geprioriteerde paden — zie docs/plans/
    // 2026-10-18 Use case — doel, trigger, condities, flows en scenario's.
    properties: [
      { key: "doel", label: "doel", datatype: "tekst" },
      { key: "trigger", label: "trigger", datatype: "tekst" },
      {
        key: "triggerSoort",
        label: "soort trigger",
        datatype: "keuze",
        opties: [
          { waarde: "", label: "—" },
          { waarde: "actor", label: "actor (de primaire actor start)" },
          { waarde: "tijd", label: "tijd (bv. elke nacht, batch)" },
          { waarde: "gebeurtenis", label: "gebeurtenis (bv. een bericht komt binnen)" },
        ],
      },
      { key: "preconditie", label: "preconditie", datatype: "tekst" },
      { key: "postconditie", label: "postconditie", datatype: "tekst" },
      { key: "flowOfEvents", label: "flow of events", datatype: "tekst" },
      KLEUR_VELD,
    ],
    hooks: {
      /** Waarschuwing: geen primaire actor én geen trigger (controle.js). */
      valideer: controleerUseCase,
    },
  },
  {
    id: "systeem",
    label: "Systeemkader",
    omschrijving: "Systeemgrens: sleep de use cases van dit systeem erin.",
    kort: "Systeem",
    icoon: "uc-systeem",
    shape: "uc-systeem",
    // Container zoals een package: use cases erin slepen legt "bevat".
    containerVoor: "bevat",
    achtergrond: true,
    properties: [KLEUR_VELD],
  },
  {
    // UML 2 Collaboration (§11.7): gestippelde ellips — EA's "use case
    // realization". Realiseert een use case; in EA ook een map voor de
    // uitwerking (diagrammen eronder), dat doet hier de projectmap.
    id: "collaboratie",
    uitwerking: true, // M3: diagrammen (bv. een activiteitendiagram) hangen er in de boom onder
    omtrek: "ellips",
    label: "Collaboratie",
    omschrijving: "Use case-realisatie: de samenwerking die een use case uitwerkt (gestippelde ellips).",
    kort: "Collab",
    icoon: "uc-usecase",
    shape: "uc-ellips",
    randStijl: "dashed",
    kleur: "#f8fafc",
    properties: [KLEUR_VELD],
  },
  {
    // Klassen die EA op een use case-diagram zet (de registraties die een use
    // case «legt vast»): alleen de naam, het echte klassediagram leeft in puur-uml.
    id: "klasse",
    label: "Klasse",
    omschrijving: "Klasse of interface uit het klassemodel, op dit diagram alleen als verwijzing.",
    kort: "KL",
    icoon: "klasse",
    shape: "class-box",
    kleur: "#fef9c3",
    properties: [KLEUR_VELD],
  },
  {
    id: "notitie",
    label: "Notitie",
    omschrijving: "Vrije notitie op het diagram.",
    kort: "NOT",
    shape: "note",
    handleStijl: "onzichtbaar",
    properties: [{ key: "tekst", datatype: "tekst" }, KLEUR_VELD],
  },
  {
    // Informeel kader (zoals in puur-uml): gestippeld, achter de rest, geen
    // lidmaatschap — om het even wat mag er visueel in liggen (actoren,
    // use cases, een systeemkader). Het systeemkader blijft de formele
    // grens met "bevat".
    id: "boundary",
    label: "Kader",
    // Informeel: geen lidmaatschap, maar wat erin ligt sleept wel mee.
    sleeptInhoudMee: true,
    // Een kader mag klein (één element omlijsten).
    minBreedte: 140,
    minHoogte: 90,
    omschrijving: "Informeel kader: groepeert visueel, zonder betekenis in het model.",
    kort: "KADER",
    shape: "boundary",
    icoon: "kader",
    achtergrond: true,
    handleStijl: "onzichtbaar",
    properties: [
      { key: "kleur", label: "rand", datatype: "colour" },
      { key: "achtergrondKleur", label: "achtergrond", datatype: "colour" },
    ],
  },

  // ── Connectoren ────────────────────────────────────────────────────────
  {
    id: "associatie",
    aard: "associatie",
    label: "Associatie",
    omschrijving: "De actor neemt deel aan de use case.",
    // Primaire actor (Cockburn): de belanghebbende wiens doel de use case dient.
    // Betekenis, geen weergave: geen pijl (UML 2 kent het begrip niet; Mark wil
    // een rustig plaatje). De layout zet primaire actoren links, de rest rechts.
    properties: [{ key: "primair", label: "primaire actor", datatype: "boolean" }],
    kort: "—",
    shape: "edge",
    isConnector: true,
    bron: { elementTypes: ["actor", "usecase", "klasse"] },
    doel: { elementTypes: ["actor", "usecase", "klasse"] },
    edgePresentatie: { lijn: "solid", vorm: "recht", kleur: "#475569" },
  },
  {
    id: "include",
    aard: "afhankelijkheid",
    label: "Include",
    omschrijving: "De basis-use case omvat de geïncludeerde altijd.",
    kort: "«i»",
    shape: "edge",
    isConnector: true,
    // Een use case sluit zichzelf niet in en breidt zichzelf niet uit (M3 naarZichzelf, 06-12).
    naarZichzelf: false,
    bron: { elementTypes: ["usecase"] },
    doel: { elementTypes: ["usecase"] },
    properties: [{ key: "voorwaarde", label: "voorwaarde", datatype: "string" }],
    edgePresentatie: { lijn: "dash-4-3", vorm: "recht", kleur: "#475569", markerEnd: "pijl-open" },
    hooks: stereotypeLabel("«include»"),
  },
  {
    id: "extend",
    aard: "afhankelijkheid",
    label: "Extend",
    omschrijving: "Optionele uitbreiding die invoegt op de basis-use case.",
    kort: "«e»",
    shape: "edge",
    isConnector: true,
    // Een use case sluit zichzelf niet in en breidt zichzelf niet uit (M3 naarZichzelf, 06-12).
    naarZichzelf: false,
    bron: { elementTypes: ["usecase"] },
    doel: { elementTypes: ["usecase"] },
    properties: [{ key: "voorwaarde", label: "voorwaarde", datatype: "string" }],
    edgePresentatie: { lijn: "dash-4-3", vorm: "recht", kleur: "#475569", markerEnd: "pijl-open" },
    hooks: stereotypeLabel("«extend»"),
  },
  {
    id: "generalisatie",
    aard: "specialisatie",
    label: "Generalisatie",
    omschrijving: "Specialisatie tussen actoren of tussen use cases.",
    kort: "▷",
    shape: "edge",
    isConnector: true,
    // Binnen dezelfde soort: actor→actor en usecase→usecase.
    verbindingsregels: [
      { bron: { elementTypes: ["actor"] }, doel: { elementTypes: ["actor"] } },
      { bron: { elementTypes: ["usecase"] }, doel: { elementTypes: ["usecase"] } },
      { bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] } },
    ],
    edgePresentatie: { lijn: "solid", vorm: "recht", kleur: "#475569", markerEnd: "driehoek" },
  },
  {
    id: "realiseert",
    aard: "realisatie",
    label: "Realiseert",
    omschrijving: "Collaboratie realiseert een use case (gestippeld, driehoek).",
    kort: "⊳┄",
    shape: "edge",
    icoon: "realisatie",
    isConnector: true,
    bron: { elementTypes: ["collaboratie", "klasse"] },
    doel: { elementTypes: ["usecase"] },
    edgePresentatie: { lijn: "dash-6-3", vorm: "recht", kleur: "#475569", markerEnd: "driehoek" },
  },
  {
    id: "dependency",
    aard: "afhankelijkheid",
    label: "Dependency",
    omschrijving: "Afhankelijkheid (bv. «legt vast» van een use case naar een registratie).",
    kort: "use",
    shape: "edge",
    icoon: "dependency",
    isConnector: true,
    bron: { elementTypes: ["actor", "usecase", "klasse", "collaboratie"] },
    doel: { elementTypes: ["actor", "usecase", "klasse", "collaboratie"] },
    edgePresentatie: { lijn: "dash-6-3", vorm: "recht", kleur: "#64748b", markerEnd: "pijl-open" },
    properties: [{ key: "voorwaarde", label: "voorwaarde", datatype: "string" }],
  },
  {
    id: "notitielijn",
    aard: "annotatie",
    label: "Notitie-lijn",
    omschrijving: "Koppelt een notitie aan het element waar hij over gaat; geen modelrelatie.",
    kort: "not",
    shape: "edge",
    isConnector: true,
    bron: { elementTypes: ["notitie"] },
    doel: { elementTypes: ["actor", "usecase", "systeem", "klasse", "collaboratie", "boundary"] },
    edgePresentatie: { lijn: "dash-4-4", vorm: "recht", kleur: "#94a3b8" },
  },
  {
    // Lidmaatschap van het systeemkader — subtiel; het kind ligt er visueel al in.
    id: "bevat",
    aard: "insluiting",
    label: "Bevat (systeem)",
    omschrijving: "Lidmaatschap van het systeemkader; verborgen zolang het lid erin ligt.",
    kort: "SYS ∋",
    shape: "edge",
    isConnector: true,
    bron: { elementTypes: ["systeem"] },
    // Ook een systeemkader zelf: een deelsysteem (of groepering) binnen het systeem.
    doel: { elementTypes: ["usecase", "notitie", "systeem"] },
    edgePresentatie: { lijn: "dash-4-3", vorm: "hoekig", kleur: "#cbd5e1", verbergBijNesting: true },
  },
];

export const usecaseDiagramType = {
  id: USECASE_ID,
  label: "Use case",
  // Voor de AI-assistent (AI-2 stap 1b, 14-10): aanwijzingen in de prompt en voorkeursparen
  // die de controle afdwingt (omgekeerd wordt gedraaid, andere paren vallen weg). M2-kennis,
  // dus hier en niet in de assistent.
  assistent: {
    aanwijzingen: [
      "Een associatie verbindt een actor met een use case, van de actor naar de use case; nooit actor–actor of use case–use case.",
      "Include: de basis-use case omvat de andere altijd (pijl van basis naar deel, bv. 'Leen boek' include 'Log in').",
      "Extend: een optionele uitbreiding; pijl van de uitbreidende naar de basis-use case (bv. 'Bereken boete' extend 'Lever boek in').",
      "Een extern systeem dat meedoet (betaalsysteem, e-mailserver) is een actor.",
      "Gebruik alleen een systeemkader als de opdracht een systeem noemt; use cases liggen er dan in via `in`, actoren erbuiten.",
      "Use case-namen als werkwoordzin vanuit de actor ('Leen boek', 'Behandel melding').",
    ],
    paren: { associatie: [["actor", "usecase"]], include: [["usecase", "usecase"]], extend: [["usecase", "usecase"]] },
  },
  // Vóór 2026-10-12 stond de beschrijving onder "toelichting" (en uit EA onder
  // "notes"); bij het laden migreert die naar data.beschrijving (M3).
  oudeBeschrijvingSleutels: ["toelichting", "notes"],
  style: "uml-klassiek",
  // Connectoren hechten aan de omtrek i.p.v. aan vier handles: dozen
  // dragen vaak veel lijnen, en die moeten kunnen uitwaaieren.
  randAanhechting: "zwevend",
  fieldTypes: [],
  elementTypes,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
  // Weergave (M3 LayoutStijl, 18-10): de auto-layout leest de aard van de typen
  // (types/layoutStijl.js → diagramcore/layout/leesvolgorde.js). Use case (meting ARCH-PROJECT,
  // 18-10): secundaire actoren rechts, het kader staand (2 kolommen), en een specialisatie geeft
  // geen eigen kolom — het kind komt naast zijn ouder.
  layoutStijlen: [{ id: "leesvolgorde", label: "Leesvolgorde", renderer: "leesvolgorde", richting: "LR", secundairAchteraan: true, secundairUit: "primair", kaderKolommen: 2, regels: [{ selector: { elementType: "actor" }, opties: { positie: "begin" } }, { selector: { connectorType: "extend" }, opties: { volgorde: "omgekeerd" } }, { selector: { aard: "specialisatie" }, opties: { volgorde: "negeer" } }] }],
};

let _teller = 0;

/** Nieuw (niet-connector-)element van het gegeven type. */
export function maakElement(elementTypeId) {
  const et = elementTypes.find((t) => t.id === elementTypeId);
  if (!et || et.isConnector) return null;
  _teller += 1;
  const element = {
    id: `uc_${Date.now()}_${_teller}`,
    naam: et.id === "notitie" ? "" : et.label,
    elementType: et.id,
    compartimenten: [],
    data: {},
  };
  if (et.id === "notitie") element.data.tekst = "";
  return element;
}

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerUseCase() {
  registreerGedragTypeIconen();
  if (!getDiagramType(USECASE_ID)) {
    registreerDiagramType(usecaseDiagramType);
  }
}
