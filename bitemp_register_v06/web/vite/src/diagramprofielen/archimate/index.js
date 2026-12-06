// @ts-check
/**
 * archimate — ArchiMate 3.2 op de generieke diagram-motor (v0, sessie
 * 2026-07-17; plan: "2026-07-17 ArchiMate en verdere notaties" §3 fase 1).
 *
 * ArchiMate is notationeel uniform — (vrijwel) elk element is een rechthoek
 * in de laag-kleur met een type-icoon rechtsboven; gedrag heeft afgeronde
 * hoeken, structuur rechte. Eén `archimate-box`-shape + iconen dekt dus de
 * hele elemententaal. v0-subset (~22 typen) over Business (geel),
 * Application (blauw), Technology (groen) en Motivation (paars), plus de
 * junction (en/of). De **tweede officiële notatie** — het symbool zélf als
 * vorm (poppetje, 3D-doos, …) — zit als shape-set "Iconen als vorm" naast de
 * boxen: `vormSet.js` (mapping) + `vormen.js` (de ShapeTypes), te kiezen via
 * menu Beeld → Shape-set.
 *
 * Alle **elf relaties** zijn er, op bestaande lijn-/markermiddelen:
 * compositie/aggregatie (ruit aan de bron), toewijzing (bol→pijl),
 * realisatie (stippel + open driehoek), bediening (open pijl), toegang
 * (stippel; `toegang` lezen/schrijven → label), beïnvloeding (stippel;
 * `invloed` bv. "+"/"−" → label), trigger (dichte pijl), stroom (streepjes +
 * dichte pijl; naam = label), specialisatie (dichte→open driehoek) en
 * associatie (kaal). **v0 is bewust permissief**: de regels beperken alleen
 * junction-gebruik niet; de échte geldigheidsmatrix (spec-bijlage B) komt in
 * v1 als datatabel → gegenereerde verbindingsregels. Nesting (containers)
 * en viewpoints: eveneens v1/v2 — zie het plan.
 */
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { registreerArchimateIconen } from "./iconen.jsx";
import { VORMEN_SET } from "./vormSet.js";
import { BLOK_SET } from "./blokSet.js";
import "./vormen.js"; // de ShapeTypes (één tekenaar, stap 4): canvas, documenten en render-svc
import { ELEMENTEN, FACETTEN } from "./elementen.js";
import { basisType, elementTypeVan, junctionEnKader, relatieTypen } from "./typen.js";

export const ARCHIMATE_ID = "archimate";

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
const elementTypes = [basisType(), ...ELEMENTEN.map(elementTypeVan), ...junctionEnKader(), ...relatieTypen()];

export const archimateDiagramType = {
  id: ARCHIMATE_ID,
  label: "ArchiMate 3.2",
  // 1.1.0 (19-11): abstract basistype "archimate-element" als bereik van de relaties. Voor een
  // model verandert er niets: dezelfde concrete typen, dezelfde toegestane verbindingen.
  // 1.2.0 (06-12): een deel in de buik van het geheel als weergave van compositie of aggregatie
  // (naam boven, geheel onder zijn delen, meeslepen); geen lidmaatschap, het model verandert niet.
  versie: "1.2.0",
  style: "uml-klassiek",
  // Connectoren hechten aan de omtrek i.p.v. aan vier handles: dozen
  // dragen vaak veel lijnen, en die moeten kunnen uitwaaieren.
  randAanhechting: "zwevend",
  meerdereVoorkomens: true,
  typeWeergave: "geen", // het hoek-icoon zit al in de shape
  // Tweede officiële notatie (P07): het symbool *als* vorm i.p.v. de box met
  // hoek-icoon — menu Beeld → Shape-set. Mapping en motivatie: `vormSet.js`.
  // Gedaanten (Beeld → Shape-set, per diagram bewaard): de formele ArchiMate-
  // notatie is de standaard; "Iconen als vorm" en "Blokken (informeel)".
  shapeSets: [VORMEN_SET, BLOK_SET],
  fieldTypes: [],
  elementTypes,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
  ],
  layouts: [],
  // Facetten (betekenis) en de gelaagde weergave (M3 LayoutStijl, 18-10): rijen per laag, in de
  // volgorde van FACETTEN.laag — motivatie, strategie, business, applicatie, technologie, fysiek,
  // implementatie — los van de pijlrichting.
  facetten: FACETTEN,
  // Notitie, notitielijn en constraint-annotatie komen uit het superprofiel (M3, 20-10); de
  // eigen "toelichting"-lijn ging erin op. ArchiMate's eigen Constraint (motivatie) blijft.
  hernoemdeTypen: { toelichting: "notitielijn" },
  layoutStijlen: [{ id: "lagen", label: "Lagen", renderer: "leesvolgorde", richting: "TB", rijen: "laag", maxPerRij: 6 }],
};

let _teller = 0;

/** Nieuw (niet-connector-)element van het gegeven type. */
export function maakElement(elementTypeId) {
  const et = elementTypes.find((t) => t.id === elementTypeId);
  if (!et || et.isConnector) return null;
  _teller += 1;
  const NAAMLOOS = new Set(["junction", "notitie"]);
  const element = {
    id: `am_${Date.now()}_${_teller}`,
    naam: NAAMLOOS.has(et.id) ? "" : et.label,
    elementType: et.id,
    compartimenten: [],
    data: {},
  };
  if (et.id === "notitie") element.data.tekst = "";
  return element;
}

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerArchimate() {
  registreerArchimateIconen();
  if (!getDiagramType(ARCHIMATE_ID)) {
    registreerDiagramType(archimateDiagramType);
  }
}
