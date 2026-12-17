/**
 * paneelActivity — "Paneel": het paneel van een apparaat of module als model. Een front is een diagram;
 * een realisatie koppelt de controls aan wat erachter zit. De simulatie van een schakeling speelt op
 * zo'n paneel. Descriptor + fabriek, verder niets — zie diagramprofielen/paneel/.
 */
import { IconPaneel05 } from "../icons";
import { registreerPaneel, paneelDiagramType, maakElement } from "../../diagramprofielen/paneel/index.js";
import { maakDiagramActiviteit } from "./maakDiagramActiviteit.jsx";

registreerPaneel();

export default maakDiagramActiviteit({
  id: "paneel05",
  label: "Paneel",
  icon: <IconPaneel05 />,
  descriptor: paneelDiagramType,
  maakElement,
  persistKey: "studio05-paneel",
  taakbalkSleutel: "studio05-taakbalken-paneel",
  menuPrefix: "pan05",
  menuLabel: "Paneel",
  kleur: "#475569",
  standaardVerborgen: true, // preview-profiel; via Modelleren + instellingen bereikbaar
  previewTekst: "Paneel — knoppen, schakelaars en aansluitingen van een apparaat, in een of meer fronts; gekoppeld aan een schema om erop te spelen.",
  devHookNaam: "__paneel05Store",
});
