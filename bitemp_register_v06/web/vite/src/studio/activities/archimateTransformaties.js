// Wiring van de ArchiMate Model Exchange-import en -export: het pure deel staat in
// diagramprofielen/archimate/exchange/, hier krijgen ze de echte stores.
import { getProfieltype } from "../profieltypeRegistry.js";
import { registreerArchimateImport } from "../../diagramprofielen/archimate/exchange/archimateImport.js";
import { registreerArchimateExport } from "../../diagramprofielen/archimate/exchange/archimateExport.js";
import { useModellerenStore } from "./modellerenActivity.jsx";
import { collectMapModel } from "./transformaties.js";
import { bewaar } from "../bewaarBestand.js";

registreerArchimateImport({
  getProfieltype,
  getModellerenState: () => useModellerenStore.getState(),
});

registreerArchimateExport({
  collectMapModel,
  getProfieltype,
  getModellerenState: () => useModellerenStore.getState(),
  download: (naam, tekst) => bewaar(naam, tekst, "application/xml;charset=utf-8"),
});
