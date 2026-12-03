// @ts-check
/**
 * togaf — registratie van het TOGAF-profiel. De descriptor staat in `descriptor.js`, de inhoud
 * van het metamodel als data in `metamodel.js`.
 */
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { registreerUml2Iconen } from "../uml2Iconen.jsx";
import { maakElementFabriek } from "../uml2Basis.js";
import { TOGAF_ID, togafDiagramType, elementTypes } from "./descriptor.js";

export { TOGAF_ID, togafDiagramType };

export const maakElement = maakElementFabriek(elementTypes, "tg");

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerTogaf() {
  registreerUml2Iconen();
  if (!getDiagramType(TOGAF_ID)) registreerDiagramType(togafDiagramType);
}
