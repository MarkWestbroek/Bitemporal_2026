/**
 * adrActivity — "Besluiten (ADR)": architectuurbeslissingen in de vorm van MADR, met overwogen
 * opties en de lijnen kiest/vervangt/werkt uit. Descriptor + fabriek, verder niets; zie
 * diagramprofielen/adr/.
 */
import { IconAdr05 } from "../icons";
import { registreerAdr, adrDiagramType, maakElement } from "../../diagramprofielen/adr/index.js";
import { maakDiagramActiviteit } from "./maakDiagramActiviteit.jsx";

registreerAdr();

export default maakDiagramActiviteit({
  id: "adr05",
  label: "Besluiten (ADR)",
  icon: <IconAdr05 />,
  descriptor: adrDiagramType,
  maakElement,
  persistKey: "studio05-adr",
  taakbalkSleutel: "studio05-taakbalken-adr",
  menuPrefix: "adr05",
  menuLabel: "Besluiten (ADR)",
  kleur: "#0284c7",
  standaardVerborgen: true, // preview-profiel; via Modelleren + instellingen bereikbaar
  previewTekst: "Besluiten (ADR) — architectuurbeslissingen in de vorm van MADR: context, overwogen opties, het besluit en de gevolgen.",
  devHookNaam: "__adr05Store",
});
