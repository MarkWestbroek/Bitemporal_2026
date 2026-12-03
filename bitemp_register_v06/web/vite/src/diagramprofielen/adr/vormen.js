// @ts-check
/**
 * adr/vormen — het besluit en de optie als ShapeType (één tekenaar): de bibliotheek-`rechthoek`
 * als kaart. Een besluit toont bovenaan zijn nummer (links) en datum met status (rechts), dan de
 * naam, de uitkomst in hooguit vier regels en de compartimenten (betrokkenen, beslisfactoren,
 * gevolgen). Wat niet past eindigt op …; de volledige tekst staat als hint op de regel. Pure `.js`.
 */
import { registreerShapeType } from "../../diagramcore/types/shapeType.js";
import "../../diagramcore/tekenaar/bibliotheek.js";

/** @type {import("../../diagramcore/types/schema.js").ShapeType[]} */
export const ADR_SHAPETYPES = [
  { id: "adr-besluit", renderer: "rechthoek", parameters: { inhoud: "volledig", naamGrootte: 13, stereotype: false, veldAfkappen: true, maxBreedte: 300 }, minMaat: { w: 220, h: 56 } },
  { id: "adr-optie", renderer: "rechthoek", parameters: { inhoud: "volledig", naamGrootte: 12, veldAfkappen: true, maxBreedte: 260 }, minMaat: { w: 160, h: 44 } },
];

for (const st of ADR_SHAPETYPES) registreerShapeType(st);

/** Hoeveel regels van het besluit de kaart toont. */
export const BESLUIT_REGELS = 4;

/**
 * De eigen inhoud van een besluit. De kopregel staat boven de naam: het nummer links, de datum en
 * de status rechts. Zonder nummer staat er "ADR", zodat de status rechts blijft. De uitkomst komt
 * onder de naam, afgekapt op BESLUIT_REGELS. Context, bevestiging en meer informatie staan in het
 * eigenschappenpaneel en in het document, niet op de kaart.
 * @type {(element: Object) => import("../../diagramcore/types/schema.js").InhoudsRegel[]}
 */
export function besluitInhoud(element) {
  const d = element?.data || {};
  const uit = [];
  const kop = [d.nummer ? { tekst: String(d.nummer), soort: "mono", kleur: "#075985", vet: true, veld: "nummer" } : { tekst: "ADR", soort: "staart" }];
  if (d.datum) kop.push({ tekst: String(d.datum), soort: "staart", veld: "datum" });
  if (d.status) kop.push({ tekst: String(d.status), soort: "badge" });
  uit.push({ plek: "kop", anker: "uiteinden", delen: kop });
  if (d.besluit) uit.push({ divider: true, maxRegels: BESLUIT_REGELS, delen: [{ tekst: String(d.besluit), soort: "tekst", kleur: "#334155", veld: "besluit" }] });
  return uit;
}
