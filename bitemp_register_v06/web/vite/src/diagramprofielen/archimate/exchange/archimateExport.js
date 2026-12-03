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
 * De map met haar submappen: per map het pad van namen vanaf de bronmap (de bronmap zelf = []).
 * @returns {Map<string, string[]>}
 */
export function mappenOnder(mappen, bronMap, metSubmappen = true) {
  const pad = new Map([[bronMap, []]]);
  for (let gegroeid = metSubmappen; gegroeid; ) {
    gegroeid = false;
    for (const m of Object.values(mappen || {})) {
      if (pad.has(m.id) || !pad.has(m.ouderId)) continue;
      pad.set(m.id, [...pad.get(m.ouderId), m.naam]);
      gegroeid = true;
    }
  }
  return pad;
}

/**
 * @param {{collectMapModel: (mapId: string) => any, getModellerenState?: () => any, getProfieltype?: (id: string) => any, download?: (naam: string, tekst: string) => void}} deps
 */
export function registreerArchimateExport({ collectMapModel, getModellerenState = () => null, getProfieltype = () => null, download }) {
  registreerTransformatie({
    id: "export-archimate-model-exchange",
    label: "ArchiMate-model → ArchiMate Model Exchange (XML)",
    richting: "export",
    profielTypes: [ARCHIMATE_PROFIEL_ID],
    toelichting:
      "Schrijft de ArchiMate-elementen, relaties en diagrammen van deze map als Open Group Exchange-bestand (.xml), " +
      "in te lezen in Archi, BiZZdesign en Sparx EA. Views gaan mee met posities, maten, kleuren, knikpunten en " +
      "nesting (een element dat binnen een ander ligt). De submappen gaan mee als mappen in het bestand. " +
      "Lijnstijlen gaan niet mee.",
    opties: [
      { key: "taal", label: "Taal van namen (xml:lang)", datatype: "string", default: "nl" },
      { key: "submappen", label: "Submappen meenemen, als mappen in het bestand", datatype: "boolean", default: true },
      { key: "nesting", label: "Nesting uit de plek op het diagram", datatype: "boolean", default: true },
    ],
    run: async ({ bronMap, mapNaam, opties = {} }) => {
      const staat = getModellerenState() || {};
      const padVan = mappenOnder(staat.mappen, bronMap, opties.submappen !== false);
      // Het model van de map en haar submappen samen.
      const deel = { elements: {}, diagrams: {} };
      for (const mapId of padVan.keys()) {
        const d = collectMapModel(mapId)?.[ARCHIMATE_PROFIEL_ID];
        if (!d) continue;
        Object.assign(deel.elements, d.elements);
        Object.assign(deel.diagrams, d.diagrams);
      }
      if (!Object.keys(deel.elements).length) throw new Error("Geen ArchiMate-elementen in deze map.");
      // Relaties tussen elementen uit verschillende mappen (per map kent de verzameling alleen haar eigen).
      const alle = getProfieltype(ARCHIMATE_PROFIEL_ID)?.useStore?.getState?.().elements || {};
      for (let gegroeid = padVan.size > 1; gegroeid; ) {
        gegroeid = false;
        for (const el of Object.values(alle)) {
          if (!el.source || !el.target || deel.elements[el.id] || !deel.elements[el.source] || !deel.elements[el.target]) continue;
          deel.elements[el.id] = el;
          gegroeid = true;
        }
      }
      // Wat in een submap geplaatst is, staat in het bestand in de map met die naam.
      const plek = new Map();
      for (const [sleutel, mapId] of Object.entries(staat.plaatsing || {})) {
        const pad = padVan.get(mapId);
        if (!pad?.length) continue;
        if (sleutel.startsWith(`el::${ARCHIMATE_PROFIEL_ID}::`)) plek.set(`element:${sleutel.slice(`el::${ARCHIMATE_PROFIEL_ID}::`.length)}`, pad);
        else if (sleutel.startsWith(`${ARCHIMATE_PROFIEL_ID}::`)) plek.set(`diagram:${sleutel.slice(`${ARCHIMATE_PROFIEL_ID}::`.length)}`, pad);
      }
      const { xml, diagnostics, stats } = naarExchangeXml(deel, {
        naam: mapNaam || "ArchiMate-model",
        identifier: `model-${bronMap}`,
        taal: opties.taal || "nl",
        nesting: opties.nesting !== false,
        mapVan: (soort, id) => plek.get(`${soort}:${id}`) || null,
      });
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
