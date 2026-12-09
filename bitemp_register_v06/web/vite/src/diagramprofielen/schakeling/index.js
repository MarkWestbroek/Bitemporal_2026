// @ts-check
/**
 * schakeling — registratie van het profiel "elektronische schakeling". De descriptor staat in
 * `descriptor.js`, de vormen in `vormen.js`, de KiCad-lezer in `kicad/`.
 */
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { registreerUml2Iconen } from "../uml2Iconen.jsx";
import { registreerSchakelingIconen } from "./iconen.jsx";
import { SCHAKELING_ID, schakelingDiagramType, elementTypes } from "./descriptor.js";

export { SCHAKELING_ID, schakelingDiagramType };

let _teller = 0;
const NAAMLOOS = new Set(["pootje", "net", "notitie"]);
const STANDAARDNAAM = { onderdeel: "U", weerstand: "R", condensator: "C", diode: "D", transistor: "T", stekker: "J", aarde: "GND", voeding: "+5V" };

/** Nieuw (niet-connector-)element van het gegeven type. */
export function maakElement(elementTypeId) {
  const et = elementTypes.find((t) => t.id === elementTypeId);
  if (!et || et.isConnector || et.isAbstract) return null;
  _teller += 1;
  const element = {
    id: `sch_${Date.now()}_${_teller}`,
    naam: NAAMLOOS.has(et.id) ? "" : STANDAARDNAAM[et.id] || et.label,
    elementType: et.id,
    compartimenten: [],
    data: {},
  };
  if (et.id === "notitie") element.data.tekst = "";
  return element;
}

/** Idempotente registratie (veilig bij HMR/dubbele import). */
export function registreerSchakeling() {
  registreerUml2Iconen();
  registreerSchakelingIconen();
  if (!getDiagramType(SCHAKELING_ID)) registreerDiagramType(schakelingDiagramType);
}
