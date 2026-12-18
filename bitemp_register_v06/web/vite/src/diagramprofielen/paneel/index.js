// @ts-check
/**
 * paneel — registratie van het profiel (descriptor, vormen, iconen). De descriptor staat in
 * `descriptor.js` (puur, testbaar).
 */
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { registreerUml2Iconen } from "../uml2Iconen.jsx";
import { maakElementFabriek } from "../uml2Basis.js";
import { registreerPaneelIconen } from "./iconen.jsx";
import { PANEEL_ID, paneelDiagramType, elementTypes } from "./descriptor.js";
import "./vormen.js";

export { PANEEL_ID, paneelDiagramType };

const fabriek = maakElementFabriek(elementTypes, "pan");

/** Nieuw element; een poort begint als cv-ingang. */
export function maakElement(/** @type {string} */ typeId) {
  const el = fabriek(typeId);
  if (el?.elementType === "poort") el.data = { richting: "in", signaal: "cv" };
  return el;
}

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerPaneel() {
  registreerUml2Iconen(); // notitie, kader, dependency
  registreerPaneelIconen();
  if (!getDiagramType(PANEEL_ID)) registreerDiagramType(paneelDiagramType);
}
