// @ts-check
/**
 * adr — registratie van het profiel (descriptor + vormen + iconen). De descriptor staat in
 * `descriptor.js` (puur, testbaar).
 */
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { registreerUml2Iconen } from "../uml2Iconen.jsx";
import { maakElementFabriek } from "../uml2Basis.js";
import { registreerAdrIconen } from "./iconen.jsx";
import { ADR_ID, adrDiagramType, elementTypes } from "./descriptor.js";
import "./vormen.js";

export { ADR_ID, adrDiagramType };

export const maakElement = maakElementFabriek(elementTypes, "adr");

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerAdr() {
  registreerUml2Iconen(); // package, notitie, kader, dependency
  registreerAdrIconen();
  if (!getDiagramType(ADR_ID)) registreerDiagramType(adrDiagramType);
}
