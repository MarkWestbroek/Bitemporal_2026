/**
 * schakelingActivity — "Schakeling": een elektronisch schema als model. Onderdelen met pootjes,
 * netten als knoop en draden van pootje naar net (de netlijst als graaf); een subschakeling
 * opent zijn binnenkant. Importeert een KiCad-schema. Descriptor + fabriek, verder niets — zie
 * diagramprofielen/schakeling/.
 */
import { IconSchakeling05 } from "../icons";
import { registreerSchakeling, schakelingDiagramType, maakElement } from "../../diagramprofielen/schakeling/index.js";
import { leesKicad } from "../../diagramprofielen/schakeling/kicad/leesKicad.js";
import { kicadNaarCoreModel } from "../../diagramprofielen/schakeling/kicad/naarCoreModel.js";
import { netlijstTekst } from "../../diagramprofielen/schakeling/controle.js";
import { maakDiagramActiviteit } from "./maakDiagramActiviteit.jsx";

registreerSchakeling();

export default maakDiagramActiviteit({
  id: "schakeling05",
  label: "Schakeling",
  icon: <IconSchakeling05 />,
  descriptor: schakelingDiagramType,
  maakElement,
  persistKey: "studio05-schakeling",
  taakbalkSleutel: "studio05-taakbalken-schakeling",
  menuPrefix: "sch05",
  menuLabel: "Schakeling",
  kleur: "#15803d",
  standaardVerborgen: true, // preview-profiel; via Modelleren + instellingen bereikbaar
  previewTekst: "Elektronische schakeling — onderdelen met pootjes, netten en draden; subschakelingen met doorklik; import uit KiCad.",
  devHookNaam: "__schakeling05Store",
  koppeling: {
    /**
     * KiCad-schema (.kicad_sch, KiCad 6 en later) → onderdelen, netten en één diagram per blad.
     * Eén bestand: onderliggende bladen die in andere bestanden staan komen niet mee (het
     * script scripts/importeer-kicad.mjs leest ze wel van schijf).
     */
    importBestand: {
      label: "Importeer KiCad-schema (.kicad_sch)…",
      accept: ".kicad_sch",
      verwerk: (tekst, bestandsnaam) => kicadNaarCoreModel(leesKicad(tekst, { bestandsnaam })),
    },
    /** De netlijst als tekst: per net de pootjes die eraan hangen. */
    exportBestand: {
      label: "Exporteer netlijst (.txt)…",
      maak: (staat) => netlijstTekst(staat.elements),
      bestandsnaam: () => "netlijst.txt",
    },
  },
});
