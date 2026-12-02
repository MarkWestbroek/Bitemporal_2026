// @ts-check
/**
 * archimateExport — de Studio-transformatie "ArchiMate-model → ArchiMate Model
 * Exchange" (Modelleren ▸ Transformeren). Het pure deel is `schrijfExchange.js`;
 * hier alleen de aansluiting, met de stores geïnjecteerd (patroon shaclRegistry.js).
 */
import { registreerTransformatie } from "../../../studio/activities/transformatieRegistry.js";
import { naarExchangeXml } from "./schrijfExchange.js";

export const ARCHIMATE_PROFIEL_ID = "archimate05";

const bestandsnaam = (naam, terugval) => String(naam || terugval).replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || terugval;

/**
 * @param {{collectMapModel: (mapId: string) => any, download?: (naam: string, tekst: string) => void}} deps
 */
export function registreerArchimateExport({ collectMapModel, download }) {
  registreerTransformatie({
    id: "export-archimate-model-exchange",
    label: "ArchiMate-model → ArchiMate Model Exchange (XML)",
    richting: "export",
    profielTypes: [ARCHIMATE_PROFIEL_ID],
    toelichting:
      "Schrijft de ArchiMate-elementen, relaties en diagrammen van deze map als Open Group Exchange-bestand (.xml), " +
      "in te lezen in Archi, BiZZdesign en Sparx EA. Views gaan mee met posities, maten, kleuren en knikpunten. " +
      "Nesting in de view, de mappenstructuur en lijnstijlen gaan niet mee.",
    opties: [{ key: "taal", label: "Taal van namen (xml:lang)", datatype: "string", default: "nl" }],
    run: async ({ bronMap, mapNaam, opties = {} }) => {
      const deel = collectMapModel(bronMap)?.[ARCHIMATE_PROFIEL_ID];
      if (!deel || !Object.keys(deel.elements || {}).length) throw new Error("Geen ArchiMate-elementen in deze map.");
      const { xml, diagnostics, stats } = naarExchangeXml(deel, { naam: mapNaam || "ArchiMate-model", identifier: `model-${bronMap}`, taal: opties.taal || "nl" });
      const naam = `${bestandsnaam(mapNaam, "archimate-model")}.xml`;
      download?.(naam, xml);
      return {
        status: diagnostics.some((d) => d.severity === "warning") ? "warning" : "success",
        summary: `${naam} geschreven: ${stats.elementen} elementen, ${stats.relaties} relaties, ${stats.views} views${stats.overgeslagen ? `, ${stats.overgeslagen} overgeslagen` : ""}.`,
        diagnostics,
      };
    },
  });
}
