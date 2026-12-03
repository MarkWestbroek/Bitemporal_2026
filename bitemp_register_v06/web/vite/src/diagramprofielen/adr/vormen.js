// @ts-check
/**
 * adr/vormen — het besluit en de optie als ShapeType (één tekenaar): de bibliotheek-`rechthoek`,
 * met eigen inhoud via `hooks.inhoudsregels` (descriptor.js). Een besluit toont zijn nummer, de
 * uitkomst en onderaan status en datum; een optie toont zijn voor- en nadelen. Pure `.js`.
 */
import { registreerShapeType } from "../../diagramcore/types/shapeType.js";
import "../../diagramcore/tekenaar/bibliotheek.js";

/** @type {import("../../diagramcore/types/schema.js").ShapeType[]} */
export const ADR_SHAPETYPES = [
  { id: "adr-besluit", renderer: "rechthoek", parameters: { inhoud: "volledig", naamGrootte: 13 }, minMaat: { w: 200, h: 56 } },
  { id: "adr-optie", renderer: "rechthoek", parameters: { inhoud: "volledig", naamGrootte: 12 }, minMaat: { w: 160, h: 44 } },
];

for (const st of ADR_SHAPETYPES) registreerShapeType(st);

/** Niet-lege regels van een tekstveld. */
const regels = (tekst) =>
  String(tekst || "")
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean);

/**
 * De eigen inhoud van een besluit: het nummer, de uitkomst en de badges; alleen wat gevuld is.
 * Context, beslisfactoren en gevolgen staan in het eigenschappenpaneel en in het document, niet
 * in de doos: die zou anders te groot worden.
 * @type {(element: Object) => import("../../diagramcore/types/schema.js").InhoudsRegel[]}
 */
export function besluitInhoud(element) {
  const d = element?.data || {};
  const uit = [];
  let eerste = true;
  if (d.nummer) {
    uit.push({ divider: true, delen: [{ tekst: String(d.nummer), soort: "mono", kleur: "#075985", veld: "nummer" }] });
    eerste = false;
  }
  if (d.besluit) {
    uit.push({ divider: eerste, delen: [{ tekst: String(d.besluit), soort: "tekst", kleur: "#334155", veld: "besluit" }] });
    eerste = false;
  }
  const badges = [d.status, d.datum].filter(Boolean);
  if (badges.length) uit.push({ delen: badges.map((tekst) => ({ tekst: String(tekst), soort: "badge" })) });
  return uit;
}

/**
 * De eigen inhoud van een optie: voordelen met een plus, nadelen met een min.
 * @type {(element: Object) => import("../../diagramcore/types/schema.js").InhoudsRegel[]}
 */
export function optieInhoud(element) {
  const d = element?.data || {};
  const voor = regels(d.voordelen).map((r) => ({ tekst: `+ ${r}`, kleur: "#166534", veld: "voordelen" }));
  const tegen = regels(d.nadelen).map((r) => ({ tekst: `− ${r}`, kleur: "#991b1b", veld: "nadelen" }));
  return [...voor, ...tegen].map((deel, i) => ({ divider: i === 0, delen: [{ ...deel, soort: "tekst" }] }));
}
