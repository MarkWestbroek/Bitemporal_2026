// @ts-check
/**
 * gebruiktDiagram — welk diagram van een **gebruikt project** open staat (plan "2026-12-10
 * Gebruikte projecten", 12-12; vraag van M2-ELECTRONICA: de binnenkant van een onderdeel uit de
 * bibliotheek zien). Zo'n diagram is alleen-lezen; het venster (`GebruiktDiagramVenster.jsx`)
 * tekent het met dezelfde tekenaar als de documenten. Doorklikken binnen dat project zet het
 * vorige diagram op de terug-stapel.
 */
import { create } from "zustand";

/**
 * @typedef {{projectId: string, profielId: string, diagramId: string}} GebruiktDiagramRef
 */

export const useGebruiktDiagram = create(() => ({
  /** @type {GebruiktDiagramRef|null} */
  open: null,
  /** @type {GebruiktDiagramRef[]} */
  terug: [],
}));

/**
 * Open een diagram van een gebruikt project (alleen-lezen). Geeft false zonder volledige verwijzing.
 * @param {{projectId?: string|null, profielId?: string|null, diagramId?: string|null}|null|undefined} verw
 */
export function openGebruiktDiagram(verw) {
  if (!verw?.projectId || !verw.profielId || !verw.diagramId) return false;
  const nieuw = { projectId: verw.projectId, profielId: verw.profielId, diagramId: verw.diagramId };
  const { open, terug } = useGebruiktDiagram.getState();
  if (open && open.projectId === nieuw.projectId && open.profielId === nieuw.profielId && open.diagramId === nieuw.diagramId) return true;
  useGebruiktDiagram.setState({ open: nieuw, terug: open ? [...terug, open] : [] });
  return true;
}

/** Terug naar het vorige diagram in het venster, of sluiten als er geen is. */
export function terugGebruiktDiagram() {
  const { terug } = useGebruiktDiagram.getState();
  if (!terug.length) return sluitGebruiktDiagram();
  useGebruiktDiagram.setState({ open: terug[terug.length - 1], terug: terug.slice(0, -1) });
}

export function sluitGebruiktDiagram() {
  useGebruiktDiagram.setState({ open: null, terug: [] });
}
