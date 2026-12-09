// @ts-check
/**
 * xmaProject — een gelezen Bizzdesign-modelpakket als Studio-project (werkbestand
 * "studio-project" versie 3), met de boom van Bizzdesign als mappen.
 *
 * Boom, zoals Enterprise Studio hem toont:
 *
 *   <mappen van het pakket> / <model>
 *     ├─ <schema> / <package> / …     de elementen, per package
 *     └─ <map in het model> / …       de views (diagrammen), met hun notities en kaders
 *
 * Nu alleen UML (→ profiel puur-uml); ArchiMate en BPMN volgen met hun eigen lezer. Modellen
 * in een andere taal worden genoemd in het verslag en verder met rust gelaten.
 *
 * Pure functie: geen store, geen server. De id's van mappen zijn afgeleid van het pad, zodat
 * twee keer omzetten hetzelfde werkbestand geeft.
 */
import { xmaNaarPuurUml } from "./xmaNaarPuurUml.js";
import { sleutelUitNaam } from "./bizzHulp.js";

/** Bizzdesign-taal → {profiel in het project, lezer}. */
const LEZERS = {
  UML: { profielId: "puurUml05", lees: xmaNaarPuurUml },
};

/** Talen waarvoor er een lezer is. */
export const GELEZEN_TALEN = Object.keys(LEZERS);

const tabId = (profielId, diagramId) => `${profielId}::${diagramId}`;
const elementKey = (profielId, elementId) => `el::${profielId}::${elementId}`;

/**
 * @param {ReturnType<ReturnType<typeof import("./xmaLezer.js").maakXmaLezer>["resultaat"]>} pakket
 * @param {{sleutel?: string, project?: {id: string, naam: string}, wilModel?: (m: import("./xmaLezer.js").XmaModel) => boolean}} [opties]
 */
export function xmaNaarWerkbestand(pakket, { sleutel = sleutelUitNaam(pakket.naam), project = null, wilModel = () => true } = {}) {
  /** @type {Record<string, {id: string, naam: string, ouderId: string|null, volgorde: number}>} */
  const mappen = {};
  /** @type {Record<string, string>} */
  const plaatsing = {};
  /** @type {Record<string, any>} */
  const profielen = {};
  const verslag = { modellen: [], nietGelezen: {}, mappen: 0, elementen: 0, connectoren: 0, diagrammen: 0 };

  const mapPerPad = new Map();
  /** Map voor een pad van namen (maakt de ontbrekende schakels). */
  const mapVoor = (pad) => {
    let ouder = null, sleutelPad = "";
    for (const naam of pad) {
      sleutelPad += `/${naam}`;
      if (!mapPerPad.has(sleutelPad)) {
        const id = `map_bz_${sleutel}_${mapPerPad.size + 1}`;
        mappen[id] = { id, naam, ouderId: ouder, volgorde: mapPerPad.size };
        mapPerPad.set(sleutelPad, id);
      }
      ouder = mapPerPad.get(sleutelPad);
    }
    return ouder;
  };

  for (const model of pakket.modellen) {
    const lezer = LEZERS[model.taal];
    if (!lezer || !model.gelezen || !wilModel(model)) {
      verslag.nietGelezen[model.taal] = (verslag.nietGelezen[model.taal] || 0) + 1;
      continue;
    }
    const uit = lezer.lees(model, { sleutel });
    const pid = lezer.profielId;
    profielen[pid] ||= { diagramTypeId: pid, elements: {}, diagrams: {}, actiefDiagramId: null, meta: null };
    Object.assign(profielen[pid].elements, uit.elements);
    Object.assign(profielen[pid].diagrams, uit.diagrams);
    profielen[pid].actiefDiagramId ||= Object.keys(uit.diagrams)[0] || null;

    const modelPad = [...model.pad, model.naam || `Model ${model.id}`];
    // Elementen per package: de ouder van een element volgt uit de bevat-lijnen.
    const ouderVan = new Map();
    for (const e of Object.values(uit.elements)) if (e.elementType === "bevat") ouderVan.set(e.target, e.source);
    const padVan = (id) => {
      const delen = [];
      for (let x = ouderVan.get(id), i = 0; x && i < 50; x = ouderVan.get(x), i += 1) delen.unshift(uit.elements[x]?.naam || x);
      return delen;
    };
    // Notities en kaders horen bij de view waarop ze staan.
    const viewVan = new Map();
    for (const d of Object.values(uit.diagrams)) {
      const map = mapVoor([...modelPad, ...(d.bizzMap || [])]);
      plaatsing[tabId(pid, d.id)] = map;
      for (const n of d.nodes) if (uit.elements[n.elementId]?.data?.bizzType === "ViewGraphic") viewVan.set(n.elementId, map);
    }
    for (const e of Object.values(uit.elements)) {
      if (e.source) continue; // lijnen staan niet los in de boom
      plaatsing[elementKey(pid, e.id)] = viewVan.get(e.id) || mapVoor([...modelPad, ...padVan(e.id)]);
    }
    verslag.modellen.push({ taal: model.taal, naam: model.naam, pad: model.pad, ...uit.verslag });
    verslag.elementen += uit.verslag.elementen;
    verslag.connectoren += uit.verslag.connectoren;
    verslag.diagrammen += uit.verslag.diagrammen;
  }
  verslag.mappen = Object.keys(mappen).length;

  return {
    werkbestand: {
      formaat: "studio-project",
      versie: 3,
      ...(project ? { project } : {}),
      structuur: { mappen, plaatsing, plaatsingVolgorde: Object.keys(plaatsing) },
      kruisverbanden: [],
      profielen,
    },
    verslag,
  };
}
