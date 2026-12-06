// api.mjs — map "2 API": elk OpenAPI-document als OAS-model, met de bestaande adapter van het
// profiel OAS (web/vite/src/diagramprofielen/oas31/adapter.js). Volledig vast: geen AI.
import { vanOasDocument } from "../../../web/vite/src/diagramprofielen/oas31/adapter.js";

import { MAX_LEESBAAR } from "../lib/project.mjs";

const PROFIEL = "oas05";

export async function bouwApi(project, documenten, mapId, feiten = null) {
  const telling = [];
  for (const { bestand, sleutel, titel, doc } of documenten) {
    const model = vanOasDocument(doc);
    // De adapter geeft id's per document (`__api__`, `op_get__users`); twee documenten in één
    // project botsen dan. Daarom een voorvoegsel per API.
    // Relaties krijgen in de adapter een volgnummer uit een teller die doorloopt over aanroepen;
    // hier een id uit soort, bron en doel, zodat een tweede run dezelfde id's geeft.
    const relId = new Map(), gezien = new Map();
    for (const e of Object.values(model.elements).filter((x) => x.source)) {
      const basis = `${e.elementType}__${e.source}__${e.target}`;
      const n = (gezien.get(basis) || 0) + 1;
      gezien.set(basis, n);
      relId.set(e.id, n > 1 ? `${basis}__${n}` : basis);
    }
    const nieuw = (id) => `${sleutel}__${relId.get(id) || id}`;
    const elements = {}, diagrams = {}, plaatsing = [];
    for (const e of Object.values(model.elements)) {
      const kopie = { ...e, id: nieuw(e.id) };
      if (e.source) kopie.source = nieuw(e.source);
      if (e.target) kopie.target = nieuw(e.target);
      if (e.elementType === "api") kopie.data = { ...e.data, beschrijving: `${e.data?.beschrijving || ""}\n\nBron: ${bestand} (vast, uitgelezen).`.trim() };
      elements[kopie.id] = kopie;
      plaatsing.push(`el::${PROFIEL}::${kopie.id}`);
    }
    const perResource = Object.keys(model.diagrams).length > 1;
    for (const d of Object.values(model.diagrams)) {
      // Te veel om te lezen: het diagram met alles vervalt als er diagrammen per resource naast staan.
      if (d.id === "componenten" && perResource && (d.nodes || []).length > MAX_LEESBAAR) {
        feiten?.meld("opstelling", `${titel}: het diagram met alle ${d.nodes.length} elementen is weggelaten (meer dan ${MAX_LEESBAAR}); lees de diagrammen per resource.`, { bestand });
        continue;
      }
      const id = nieuw(d.id);
      diagrams[id] = {
        ...d, id,
        naam: d.id === "componenten" ? titel : `${titel} — ${d.naam.replace(/^#[ ]*/, "")}`,
        nodes: (d.nodes || []).map((n) => ({ ...n, elementId: nieuw(n.elementId) })),
        edges: (d.edges || []).map((k) => ({ ...k, ...(k.elementId ? { elementId: nieuw(k.elementId) } : {}) })),
      };
      plaatsing.push(`${PROFIEL}::${id}`);
    }
    await project.voegOpsToe([
      { store: `model:${PROFIEL}`, op: "patchDiagrammen", args: [{ zet: diagrams, wis: [] }] },
      { store: `model:${PROFIEL}`, op: "patchElementen", args: [{ zet: elements, wis: [] }] },
      { store: "structuur", op: "plaatsPerMap", args: [{ [mapId]: plaatsing }] },
    ]);
    telling.push({ titel, bestand, diagrammen: Object.keys(diagrams).length, elementen: Object.keys(elements).length });
  }
  return telling;
}
