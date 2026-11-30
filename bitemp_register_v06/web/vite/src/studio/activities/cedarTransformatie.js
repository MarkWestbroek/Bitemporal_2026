/**
 * cedarTransformatie — Cedar in het transformatiepaneel: import (tekst, JSON, Open FTV-lijst) en
 * de vier exports. De aansluiting zelf staat in diagramprofielen/cedar/cedarRegistry.js.
 */
import { bewaar } from "../bewaarBestand.js";
import { registreerCedarTransformaties } from "../../diagramprofielen/cedar/cedarRegistry.js";
import { getProfieltype } from "../profieltypeRegistry";
import { useModellerenStore } from "./modellerenActivity.jsx";
import { collectMapModel } from "./transformaties.js";

registreerCedarTransformaties({
  getProfieltype,
  getModellerenState: () => useModellerenStore.getState(),
  collectMapModel,
  download: (naam, tekst) => bewaar(naam, tekst, naam.endsWith(".json") ? "application/json;charset=utf-8" : "text/plain;charset=utf-8"),
});
