/**
 * togafActivity — "TOGAF": het TOGAF Enterprise Metamodel (36 entiteiten in vijf domeinen, de
 * genoemde relaties en de realisaties). Los profiel; de overlap met ArchiMate is per element
 * "komt overeen met", een afgeleid kruisverband. Descriptor + fabriek, verder niets — zie
 * diagramprofielen/togaf/.
 */
import { IconTogaf05 } from "../icons";
import { registreerTogaf, togafDiagramType, maakElement } from "../../diagramprofielen/togaf/index.js";
import { maakDiagramActiviteit } from "./maakDiagramActiviteit.jsx";

registreerTogaf();

export default maakDiagramActiviteit({
  id: "togaf05",
  label: "TOGAF",
  icon: <IconTogaf05 />,
  descriptor: togafDiagramType,
  maakElement,
  persistKey: "studio05-togaf",
  taakbalkSleutel: "studio05-taakbalken-togaf",
  menuPrefix: "tg05",
  menuLabel: "TOGAF",
  kleur: "#0f766e",
  standaardVerborgen: true, // preview-profiel; via Modelleren + instellingen bereikbaar
  previewTekst: "TOGAF Enterprise Metamodel — entiteiten per domein met de relaties uit het metamodel; overeenkomst met ArchiMate als kruisverband.",
  devHookNaam: "__togaf05Store",
});
