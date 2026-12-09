/**
 * puurUmlActivity — "UML (0.5)": het puur-UML-profiel (klassediagrammen) op
 * de generieke diagram-motor. Fase 5-lakmoesproef: dit bestand is bewust
 * niet meer dan een descriptor + een fabriek-aanroep — geen koppeling met
 * het canonieke model, geen serialisatie, geen eigen componenten.
 */
import { IconUML05 } from "../icons";
import { registreerPuurUml, puurUmlDiagramType, maakElement, operatiesVan } from "../../diagramprofielen/puur-uml/index.js";
import { maakDiagramActiviteit } from "./maakDiagramActiviteit.jsx";
import { schrijfXmi } from "../../diagramprofielen/ea/schrijfXmi.js";
import { importeerEaAlsPuurUml } from "../../diagramprofielen/ea/importQea.js";
import { importeerXmaAlsPuurUml } from "../../diagramprofielen/bizzdesign/importXma.js";
import { isXmaBestand } from "../../diagramprofielen/bizzdesign/xmaLezer.js";

registreerPuurUml();

export default maakDiagramActiviteit({
  id: "puurUml05",
  label: "Klassediagram",
  icon: <IconUML05 />,
  descriptor: puurUmlDiagramType,
  maakElement,
  persistKey: "studio05-puur-uml",
  taakbalkSleutel: "studio05-taakbalken-puur-uml",
  menuPrefix: "u05",
  menuLabel: "Klassediagram",
  kleur: "#60a5fa",
  standaardVerborgen: true, // gedekt door de Modelleren-host
  previewTekst: "Puur UML-klassediagram — tweede profiel (fase 5-lakmoesproef), lege sandbox.",
  devHookNaam: "__puurUml05Store",
  // OperatieResolver: operaties-compartiment van klassen/interfaces.
  operatiesVan,
  koppeling: {
    /** Terugweg naar EA: XMI 2.1 in EA's vorm, met de bewaarde GUIDs (schrijfXmi.js). */
    exportBestand: {
      label: "Exporteer naar Sparx EA (XMI 2.1)…",
      maak: (staat) => {
        const { xml, nieuweGuids } = schrijfXmi({ elements: staat.elements, diagrams: staat.diagrams }, { naam: "omnium-uml" });
        // Nieuwe GUIDs op de elementen bewaren: de volgende export houdt dezelfde identiteit.
        const patches = {};
        for (const [id, guid] of nieuweGuids) if (staat.elements[id]) patches[id] = { data: { eaGuid: guid } };
        if (Object.keys(patches).length) staat.updateElementen(patches);
        return xml;
      },
      bestandsnaam: () => `${"omnium-uml"}.xmi`,
    },
    /**
     * Sparx EA → puur-uml, één pakket met deelpakketten: een repository (.qea = SQLite) of EA's
     * XMI 1.1-export (.xml/.xmi, sinds 07-12; xmi11NaarQea.js).
     * Bizzdesign Enterprise Studio → puur-uml, één UML-model uit een modelpakket (.xma/.xmam,
     * sinds 08-12; docs/BIZZDESIGN.md).
     */
    importBestand: {
      label: "Importeer Sparx EA (.qea of XMI 1.1) of Bizzdesign (.xma/.xmam) — alleen dit profiel, zonder projectboom…",
      accept: ".qea,.qeax,.xml,.xmi,.xma,.xmam",
      binair: true,
      verwerk: (bytes, bestandsnaam) => (isXmaBestand(bytes, bestandsnaam) ? importeerXmaAlsPuurUml(bytes, bestandsnaam) : importeerEaAlsPuurUml(bytes, bestandsnaam)),
    },
  },
});
