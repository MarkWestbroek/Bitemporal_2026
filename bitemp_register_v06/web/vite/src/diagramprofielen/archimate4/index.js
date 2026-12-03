// @ts-check
/**
 * archimate4 — registratie van het ArchiMate 4-profiel. Descriptor in `descriptor.js`, de
 * elemententabel in `elementen.js`; iconen en vormen deelt het met het 3.2-profiel.
 */
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { registreerShapeType } from "../../diagramcore/types/shapeType.js";
import { registreerArchimateIconen } from "../archimate/iconen.jsx";
import "../archimate/vormen.js"; // de gedeelde ShapeTypes (archimate-box, am-vorm-*, am-blok)
import { ARCHIMATE4_ID, SPECIALISATIE_SHAPE, archimate4DiagramType, elementTypes } from "./descriptor.js";

export { ARCHIMATE4_ID, archimate4DiagramType };

// De doos van een specialisatie: als archimate-box, maar met het stereotype boven de naam.
registreerShapeType({ id: SPECIALISATIE_SHAPE, renderer: "am-box", parameters: { inhoud: "volledig", naamGrootte: 12, randDikte: 1.5, hoekRadius: 2 }, minMaat: { w: 150, h: 54 } });

let _teller = 0;

/** Nieuw (niet-connector-)element van het gegeven type. */
export function maakElement(elementTypeId) {
  const et = elementTypes.find((t) => t.id === elementTypeId);
  if (!et || et.isConnector || et.isAbstract) return null;
  _teller += 1;
  return { id: `am4_${Date.now()}_${_teller}`, naam: et.id === "junction" ? "" : et.label, elementType: et.id, compartimenten: [], data: {} };
}

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerArchimate4() {
  registreerArchimateIconen();
  if (!getDiagramType(ARCHIMATE4_ID)) registreerDiagramType(archimate4DiagramType);
}
