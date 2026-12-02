// Wiring van de native BPMN 2.0- en DMN-XML-imports en -exports: het pure deel staat in
// diagramprofielen/bpmn/, diagramprofielen/dmn-drd/ en transformatie/, hier
// krijgen ze de echte stores. Zelfde opzet als usecaseTransformaties.js.
import { getProfieltype, getProfieltypen } from "../profieltypeRegistry.js";
import { registreerBpmnXmlImport } from "../../diagramprofielen/bpmn/bpmnXmlImport.js";
import { registreerBpmnXmlExport } from "../../diagramprofielen/bpmn/bpmnXmlExport.js";
import { registreerDmnXmlImport } from "../../diagramprofielen/dmn-drd/dmnXmlImport.js";
import { registreerDmnXmlExport } from "../../diagramprofielen/dmn-drd/dmnXmlExport.js";
import { useModellerenStore } from "./modellerenActivity.jsx";
import { collectMapModel } from "./transformaties.js";
import { bewaar } from "../bewaarBestand.js";

const deps = {
  getProfieltype,
  getProfieltypen,
  getModellerenState: () => useModellerenStore.getState(),
};

registreerBpmnXmlImport(deps);
registreerDmnXmlImport(deps);

// Los exporteren (zonder e-dienst): kale BPMN 2.0 en DMN 1.3, voor een ander pakket.
registreerBpmnXmlExport({
  getProfieltypen,
  collectMapModel,
  download: (naam, inhoud) => bewaar(naam, inhoud, naam.endsWith(".zip") ? "application/zip" : "application/xml;charset=utf-8"),
});
registreerDmnXmlExport({
  collectMapModel,
  download: (naam, tekst) => bewaar(naam, tekst, "application/xml;charset=utf-8"),
});
