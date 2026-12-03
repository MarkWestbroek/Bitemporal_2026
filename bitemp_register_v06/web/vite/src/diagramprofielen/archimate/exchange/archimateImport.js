// @ts-check
import { registreerTransformatie } from "../../../studio/activities/transformatieRegistry.js";
import { parseExchange, lijktOpExchange } from "./parseExchange.js";
import { naarCoreModel } from "./naarCoreModel.js";

let importTeller = 0;
const standaardImportId = (modelId) => {
  importTeller += 1;
  return `${String(modelId || "model").replace(/[^a-zA-Z0-9_.-]+/g, "_")}-${Date.now()}-${importTeller}`;
};

/**
 * Registreer de transformatie met geïnjecteerde stores, zodat de uitvoering
 * zonder React/JSX als één integratiepad testbaar blijft.
 *
 * `variant` (04-12) maakt dezelfde import voor een ander profiel met dezelfde elementtype-ids:
 * ArchiMate 4 (`archimate4/exchangeImport.js`). `bewerk(core)` mag het core-model aanpassen vóór
 * het de store ingaat en geeft extra diagnostics en een staart voor de samenvatting terug.
 *
 * @param {object} deps
 * @param {{id?: string, label?: string, profielId?: string, toelichting?: string,
 *   bewerk?: (core: any) => {diagnostics?: any[], samenvatting?: string} | void, herkenning?: number}} [variant]
 */
export function registreerArchimateImport(
  { getProfieltype, getModellerenState, DOMParser = globalThis.DOMParser, maakImportId = standaardImportId },
  {
    id = "import-archimate-model-exchange",
    label = "ArchiMate Model Exchange → ArchiMate-model",
    profielId = "archimate05",
    toelichting = "Importeert standaard Exchange XML met elementen, relaties, views en view-only annotaties.",
    bewerk = null,
    herkenning = 1,
  } = {}
) {
  registreerTransformatie({
    id,
    label,
    richting: "import",
    profielTypes: [profielId],
    toelichting,
    bron: {
      types: ["file"],
      accept: [".xml", ".archimate"],
      mediaTypes: ["application/xml", "text/xml"],
      // Een variant herkent hetzelfde bestand iets minder sterk, zodat de gewone import de eerste
      // keus blijft, in welke volgorde ze ook geregistreerd zijn.
      detecteer: herkenning === 1 ? lijktOpExchange : (bron) => (Number(lijktOpExchange(bron)) || 0) * herkenning,
    },
    opties: [
      { key: "taal", label: "Voorkeurstaal", datatype: "string", default: "nl" },
      { key: "stijlen", label: "Kleuren uit views overnemen", datatype: "boolean", default: true },
      { key: "mappen", label: "Mappen uit het bestand overnemen", datatype: "boolean", default: true },
    ],
    run: async ({ bron, doelMap, opties = {} }) => {
      if (!bron?.tekst) throw new Error("Kies een ArchiMate Exchange-bestand.");
      const modelleren = getModellerenState();
      if (!doelMap || !modelleren?.mappen?.[doelMap]) throw new Error("Kies een bestaande doelmap.");
      const profiel = getProfieltype(profielId);
      if (!profiel?.useStore?.getState) throw new Error("Het ArchiMate-profiel is niet beschikbaar.");

      const exchange = parseExchange(bron.tekst, { DOMParser });
      const importId = maakImportId(exchange.model?.identifier);
      const core = naarCoreModel(exchange, { importId, taal: opties.taal || "nl", stijlen: opties.stijlen !== false });
      const extra = (bewerk && bewerk(core)) || {};
      const diagnostics = [...core.diagnostics, ...(extra.diagnostics || [])];
      const profielState = profiel.useStore.getState();

      // `importeerModel` valideert alle ids/referenties vóór zijn ene set().
      // Mapplaatsing volgt pas als die atomaire modelmutatie geslaagd is.
      profielState.importeerModel(core, { modus: "toevoegen" });
      const diagramIds = Object.keys(core.diagrams);
      // Mappen uit het bestand (`organizations`, 03-12): een view en een element zonder view komen
      // in een submap van de doelmap met de naam uit het bestand; een bestaande submap met die naam
      // wordt hergebruikt. Elementen op een view volgen hun diagram in de boom; hun map blijft als
      // bronmetadata bewaard (`exchange.map`) en gaat bij een export terug.
      const metMappen = opties.mappen !== false;
      const mapPerPad = new Map();
      const mapVoor = (pad) => {
        if (!metMappen || !Array.isArray(pad) || !pad.length) return doelMap;
        const sleutel = pad.join("\u0000");
        if (mapPerPad.has(sleutel)) return mapPerPad.get(sleutel);
        let huidig = doelMap;
        for (const naam of pad) {
          const staat = getModellerenState();
          const bestaand = Object.values(staat.mappen || {}).find((m) => m.ouderId === huidig && m.naam === naam);
          huidig = bestaand ? bestaand.id : staat.nieuweMap(naam, huidig);
        }
        mapPerPad.set(sleutel, huidig);
        return huidig;
      };
      for (const diagramId of diagramIds) {
        modelleren.plaatsDiagram(`${profielId}::${diagramId}`, mapVoor(core.diagrams[diagramId].exchange?.map));
      }
      for (const elementId of core.stats.ongevisualiseerdeElementIds) {
        modelleren.plaatsDiagram(`el::${profielId}::${elementId}`, mapVoor(core.elements[elementId]?.data?.exchange?.map));
      }

      const waarschuwingen = diagnostics.filter((item) => item.severity === "warning").length;
      return {
        status: waarschuwingen ? "warning" : "success",
        summary: `${core.stats.views} views, ${core.stats.modelElementen} elementen en ${core.stats.relaties} relaties geïmporteerd${mapPerPad.size ? `, in ${mapPerPad.size} ${mapPerPad.size === 1 ? "map" : "mappen"}` : ""}${extra.samenvatting ? `; ${extra.samenvatting}` : ""}`,
        diagnostics,
        created: {
          profielId,
          diagramIds,
          elementIds: Object.keys(core.elements),
        },
      };
    },
  });
}