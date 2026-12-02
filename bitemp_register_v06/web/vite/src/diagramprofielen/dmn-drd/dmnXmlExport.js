// @ts-check
/**
 * dmnXmlExport — de Studio-transformatie "DMN DRD-model → DMN XML"
 * (Modelleren ▸ Transformeren). Het pure deel is `drdXmlSchrijver.js`; hier
 * alleen de aansluiting, met de stores geïnjecteerd (patroon shaclRegistry.js).
 * Los van een e-dienst: de export voor een engine is `dmnArtefact.js`.
 */
import { registreerTransformatie } from "../../studio/activities/transformatieRegistry.js";
import { schrijfDrd } from "./drdXmlSchrijver.js";
import { DMN_PROFIEL_ID } from "./dmnXmlImport.js";

const bestandsnaam = (naam, terugval) => String(naam || terugval).replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || terugval;

/**
 * @param {{collectMapModel: (mapId: string) => any, download?: (naam: string, tekst: string) => void}} deps
 */
export function registreerDmnXmlExport({ collectMapModel, download }) {
  registreerTransformatie({
    id: "export-dmn-xml",
    label: "DMN DRD-model → DMN XML",
    richting: "export",
    profielTypes: [DMN_PROFIEL_ID],
    toelichting:
      "Schrijft het DRD van deze map als één DMN 1.3-bestand (.dmn): beslissingen met hun vraag en beslistabel (FEEL), " +
      "invoergegevens, business knowledge models, kennisbronnen, de requirements, notities en de diagramopmaak (DMNDI). " +
      "Kaders en kleuren gaan niet mee.",
    opties: [{ key: "namespace", label: "Namespace", datatype: "string", default: "http://omnium-ide.nl/schema/dmn" }],
    run: async ({ bronMap, mapNaam, opties = {} }) => {
      const deel = collectMapModel(bronMap)?.[DMN_PROFIEL_ID];
      if (!deel || !Object.keys(deel.elements || {}).length) throw new Error("Geen DMN-elementen in deze map.");
      const { xml, diagnostics, stats } = schrijfDrd({ model: deel, naam: mapNaam || "DRD", ...(opties.namespace ? { namespace: opties.namespace } : {}) });
      const naam = `${bestandsnaam(mapNaam, "drd")}.dmn`;
      download?.(naam, xml);
      return {
        status: diagnostics.some((d) => d.severity !== "info") ? "warning" : "success",
        summary: `${naam} geschreven: ${stats.beslissingen} beslissingen (${stats.tabellen} met tabel), ${stats.invoergegevens} invoergegevens, ${stats.requirements} requirements, ${stats.diagrammen} ${stats.diagrammen === 1 ? "diagram" : "diagrammen"}.`,
        diagnostics,
      };
    },
  });
}
