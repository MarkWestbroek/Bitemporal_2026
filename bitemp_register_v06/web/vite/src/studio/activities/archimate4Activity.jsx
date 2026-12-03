/**
 * archimate4Activity — "ArchiMate 4": de 42 concepten in zeven domeinen, de typen van 3.2 als
 * specialisatie, de elf relaties met multipliciteit. Naast het 3.2-profiel (archimate05), niet in
 * plaats ervan — zie diagramprofielen/archimate4/ en het plan "2026-12-03 ArchiMate 4 als M2".
 */
import { IconArchiMate } from "../icons";
import { registreerArchimate4, archimate4DiagramType, maakElement } from "../../diagramprofielen/archimate4/index.js";
import { maakDiagramActiviteit } from "./maakDiagramActiviteit.jsx";

registreerArchimate4();

export default maakDiagramActiviteit({
  id: "archimate4",
  label: "ArchiMate 4",
  icon: <IconArchiMate />,
  descriptor: archimate4DiagramType,
  maakElement,
  persistKey: "studio05-archimate4",
  taakbalkSleutel: "studio05-taakbalken-archimate4",
  menuPrefix: "am4",
  menuLabel: "ArchiMate 4",
  kleur: "#0d9488",
  standaardVerborgen: true, // preview-profiel; via Modelleren + instellingen bereikbaar
  previewTekst: "ArchiMate 4 — 42 concepten in zeven domeinen, de typen van 3.2 als specialisatie, multipliciteit op relaties, relaties volgens de relatietabel.",
  devHookNaam: "__archimate4Store",
});
