// @ts-check
/**
 * bpmnXmlExport — de Studio-transformatie "BPMN-model → BPMN 2.0 XML"
 * (Modelleren ▸ Transformeren): elk BPMN-diagram van de map als een eigen
 * .bpmn-bestand, zonder engine-regelset (kale BPMN 2.0 met BPMNDI). Los van
 * een e-dienst: de export voor een engine is `bpmnArtefact.js`
 * (exit-garantie, 02-12).
 *
 * Eén diagram geeft één .bpmn; meer diagrammen één zip met een bestand per
 * diagram, omdat de schrijver per diagram één proces schrijft. De process-id
 * komt uit de naam van het diagram. Wat de schrijver nog niet kan (notities,
 * boundary events, de inhoud van subprocessen; pools en lanes zijn notatie)
 * komt als melding terug, per diagram.
 *
 * Stores worden geïnjecteerd (patroon shaclRegistry.js).
 */
import { registreerTransformatie } from "../../studio/activities/transformatieRegistry.js";
import { schrijfBpmn, bpmnIdUit } from "../../transformatie/bpmnXmlSchrijver.js";
import { maakZip } from "../../transformatie/sjabloon/zip.js";
import { BPMN_PROFIEL_ID } from "./bpmnXmlImport.js";

const bestandsnaam = (naam, terugval) => String(naam || terugval).replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || terugval;

/**
 * Schrijft elk diagram van het model als BPMN 2.0 XML. Puur.
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} model
 * @param {{targetNamespace?: string, typeNaam?: (ref: any) => string|null}} [opties]
 * @returns {{bestanden: {naam: string, inhoud: string, procesId: string}[], diagnostics: any[]}}
 */
export function bpmnModelNaarXml(model, { targetNamespace, typeNaam } = {}) {
  const bestanden = [];
  const diagnostics = [];
  const procesIds = new Set();
  const namen = new Set();
  const uniek = (verzameling, basis) => {
    let waarde = basis;
    for (let i = 2; verzameling.has(waarde); i++) waarde = `${basis}-${i}`;
    verzameling.add(waarde);
    return waarde;
  };
  const meer = Object.keys(model?.diagrams || {}).length > 1;
  for (const diagram of Object.values(model?.diagrams || {})) {
    const procesId = uniek(procesIds, bpmnIdUit(diagram.naam) || bpmnIdUit(diagram.id) || "proces");
    const uit = schrijfBpmn({
      model,
      diagramId: diagram.id,
      proces: { id: procesId, naam: diagram.naam || procesId },
      ...(targetNamespace ? { targetNamespace } : {}),
      ...(typeNaam ? { typeNaam } : {}),
    });
    bestanden.push({ naam: `${uniek(namen, bestandsnaam(diagram.naam, procesId))}.bpmn`, inhoud: uit.xml, procesId });
    // Bij meer diagrammen: zeg bij elke melding om welk diagram het gaat.
    diagnostics.push(...uit.diagnostics.map((d) => (meer ? { ...d, message: `${diagram.naam || diagram.id}: ${d.message}` } : d)));
  }
  return { bestanden, diagnostics };
}

/**
 * @param {{getProfieltypen?: () => any[], collectMapModel: (mapId: string) => any, download?: (naam: string, inhoud: string|Uint8Array) => void}} deps
 */
export function registreerBpmnXmlExport({ getProfieltypen = () => [], collectMapModel, download }) {
  registreerTransformatie({
    id: "export-bpmn-xml",
    label: "BPMN-model → BPMN 2.0 XML",
    richting: "export",
    profielTypes: [BPMN_PROFIEL_ID],
    toelichting:
      "Schrijft elk BPMN-diagram van deze map als BPMN 2.0-bestand (.bpmn) met de diagramopmaak (BPMNDI), zonder " +
      "engine-toevoegingen; in te lezen in bpmn.io, Camunda Modeler en Sparx EA. Eén diagram geeft één bestand, meer " +
      "diagrammen een zip. Pools en lanes zijn notatie; notities, boundary events en de inhoud van subprocessen " +
      "schrijft de export nog niet (melding per geval).",
    opties: [{ key: "targetNamespace", label: "Target namespace", datatype: "string", default: "http://omnium-ide.nl/schema/bpmn" }],
    run: async ({ bronMap, mapNaam, opties = {} }) => {
      const deel = collectMapModel(bronMap)?.[BPMN_PROFIEL_ID];
      if (!deel || !Object.keys(deel.diagrams || {}).length) throw new Error("Geen BPMN-diagrammen in deze map.");
      // Het type van een data-object is een verwijzing naar een element in een andere taal: schrijf de naam.
      const typeNaam = (ref) => {
        const profiel = getProfieltypen().find((p) => p?.id === ref?.profielId);
        return profiel?.useStore?.getState?.().elements?.[ref?.elementId]?.naam || ref?.elementId || null;
      };
      const { bestanden, diagnostics } = bpmnModelNaarXml(deel, { targetNamespace: opties.targetNamespace || undefined, typeNaam });
      let naam;
      if (bestanden.length === 1) {
        naam = bestanden[0].naam;
        download?.(naam, bestanden[0].inhoud);
      } else {
        naam = `${bestandsnaam(mapNaam, "bpmn")}-bpmn.zip`;
        download?.(naam, maakZip(bestanden));
      }
      const fouten = diagnostics.filter((d) => d.severity === "error").length;
      const waarschuwingen = diagnostics.filter((d) => d.severity === "warning").length;
      return {
        status: fouten || waarschuwingen ? "warning" : "success",
        summary: `${naam} geschreven: ${bestanden.length} ${bestanden.length === 1 ? "proces" : "processen"}${waarschuwingen ? `, ${waarschuwingen} onderdelen niet geschreven` : ""}${fouten ? `, ${fouten} fouten` : ""}.`,
        diagnostics,
      };
    },
  });
}
