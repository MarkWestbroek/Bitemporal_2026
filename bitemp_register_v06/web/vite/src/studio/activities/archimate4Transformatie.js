/**
 * archimate4Transformatie — "ArchiMate 3.2-model → ArchiMate 4" als transformatie (richting
 * transform) in Modelleren: bron = het 3.2-model in een map, doel = een map met het 4-model.
 * Fase 3 van docs/plans/"2026-12-03 ArchiMate 4 als M2 — profiel naast 3.2 (plan).md".
 *
 * De omzetting zelf is puur en getest (diagramprofielen/archimate4/van32.js); hier alleen de
 * aansluiting:
 *   - ids per bronmap (`a4_<map>_…`), zodat twee maps elkaar niet raken;
 *   - **opnieuw uitvoeren werkt bij**: wat een eerdere run uit dezelfde map maakte
 *     (`data.uit32`) wordt vervangen, knopen in een bestaand doeldiagram blijven staan, en wat in
 *     3.2 verdween, verdwijnt hier (met zijn kruisverbanden);
 *   - per element een **kruisverband** "genereert": het 3.2-element (kolom) genereert het
 *     4-element (rij). Het 3.2-model blijft staan; bestaande kruisverbanden blijven ernaar wijzen.
 *
 * En de import *ArchiMate Model Exchange (3.x) → ArchiMate 4-model*: hetzelfde in één stap vanuit een
 * bestand, zonder 3.2-model in de map (diagramprofielen/archimate4/exchangeImport.js).
 */
import { registreerTransformatie } from "./transformatieRegistry.js";
import { collectMapModel } from "./transformaties.js";
import { getProfieltype } from "../profieltypeRegistry";
import { useModellerenStore } from "./modellerenActivity.jsx";
import { useKruisStore, refKey } from "./koppelingenActivity.jsx";
import { archimate32Naar4, voegIn } from "../../diagramprofielen/archimate4/van32.js";
import { registreerArchimate4Import } from "../../diagramprofielen/archimate4/exchangeImport.js";

const A32 = "archimate05";
const A4 = "archimate4";

registreerTransformatie({
  id: "archimate32-naar-4",
  label: "ArchiMate 3.2-model → ArchiMate 4",
  richting: "transform",
  profielTypes: [A32],
  toelichting:
    "Maakt van het ArchiMate 3.2-model in deze map een ArchiMate 4-model in de doelmap, met dezelfde diagrammen. " +
    "Elementen gaan één op één (wat in 4 geen eigen concept meer is, wordt een specialisatie met stereotype). " +
    "Een relatie die in 4 niet meer mag, wordt omgezet en gemeld: pad-aggregatie wordt realisatie, realisatie tussen " +
    "services wordt specialisatie, de rest wordt een associatie. Het 3.2-model blijft staan; opnieuw uitvoeren werkt bij.",
  opties: [],
  run: async ({ bronMap, doelMap }) => {
    const bron = collectMapModel(bronMap)[A32];
    if (!bron || !Object.keys(bron.elements || {}).length) throw new Error("Geen ArchiMate 3.2-model in deze map.");
    const p = getProfieltype(A4);
    if (!p) throw new Error("Het ArchiMate 4-profiel is niet geladen.");
    const labels = new Map((p.descriptor?.elementTypes || []).map((t) => [t.id, t.label]));
    const uit = archimate32Naar4(bron, { mapId: bronMap, typeLabel: (id) => labels.get(id) || id });

    const st = p.useStore.getState();
    const { elements, diagrams, weg, diagramIds } = voegIn({ elements: st.elements, diagrams: st.diagrams }, uit, bronMap);
    p.useStore.setState({ elements, diagrams });
    const ms = useModellerenStore.getState();
    for (const id of diagramIds) ms.plaatsDiagram(`${A4}::${id}`, doelMap || bronMap);

    // Kruisverbanden: 3.2-element (kolom) genereert 4-element (rij).
    const kruis = useKruisStore.getState();
    const verweesd = new Set(weg.map((id) => refKey({ profielId: A4, elementId: id })));
    const wis = kruis.links.filter((l) => verweesd.has(refKey(l.rij))).map((l) => l.id);
    const zet = uit.kruisverbanden.map(({ id32, id4 }) => {
      const rij = { profielId: A4, elementId: id4 };
      const kolom = { profielId: A32, elementId: id32 };
      return { id: `${refKey(rij)}##${refKey(kolom)}`, rij, kolom, soort: "genereert", omgekeerd: true };
    });
    kruis.patchLinks({ zet, wis });

    const t = uit.telling;
    return {
      status: t.associatie ? "warning" : "success",
      summary: `${t.elementen} elementen en ${t.relaties} relaties in ${diagramIds.length} diagram(men); ${t.omgezet} relatie(s) omgezet, waarvan ${t.associatie} naar een associatie.`,
      diagnostics: uit.meldingen.map((m) => ({ severity: m.niveau === "fout" ? "error" : m.niveau === "waarschuwing" ? "warning" : "info", code: "AM32-4", message: m.bericht, sourceId: m.elementId })),
    };
  },
});

// Een uitwisselbestand van ArchiMate 3.x in één stap als ArchiMate 4-model (fase 4, optie B).
registreerArchimate4Import({
  getProfieltype,
  getModellerenState: () => useModellerenStore.getState(),
  typeLabel: (id) => getProfieltype(A4)?.descriptor?.elementTypes?.find((t) => t.id === id)?.label || id,
});
