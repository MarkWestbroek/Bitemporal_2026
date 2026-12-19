/**
 * Eén vorm voor het antwoord op een voorstel (19-12, Mark: "een voorstel en een definitief
 * uitvoeren", en "doe het maar congruent"): model_wijzigen, beslistabel_vullen en formulier_vullen
 * geven dezelfde meldingen met hetzelfde oordeel.
 *
 * Een **melding** is `{niveau, code, tekst, element?}`. De niveaus zijn de gangbare drie van editors
 * en controleprogramma's (LSP, SARIF):
 * - `fout`: gevraagd, maar het gebeurt niet;
 * - `waarschuwing`: het gebeurt, maar er raakt iets los of er klopt iets niet;
 * - `informatie`: er gebeurt iets anders dan letterlijk gevraagd, of iets om te weten.
 *
 * Het **oordeel** volgt uit het zwaarste niveau: `in orde`, `met waarschuwingen` of `met fouten`.
 * De `code` is vast (kleine letters met koppeltekens) en zegt om wat voor melding het gaat; de
 * tekst is voor mensen en mag veranderen. De meeste meldingen dragen de code van hun groep
 * (`weggelaten`, `niet-gedaan`, `let-op`, `bijgestuurd`); waar de bron het weet staat er een
 * preciezere (bv. `verband-raakt-los`).
 *
 * **Toepassen met waarschuwingen** vraagt `waarschuwingenVoorgelegd: true` in dezelfde aanroep:
 * geen extra stap, wel een uitdrukkelijke verklaring van de agent. Zonder weigert de tool.
 */

export const NIVEAUS = ["fout", "waarschuwing", "informatie"];
const MEERVOUD = { fout: "fouten", waarschuwing: "waarschuwingen", informatie: "ter informatie" };
const ENKEL = { fout: "fout", waarschuwing: "waarschuwing", informatie: "ter informatie" };

/**
 * Groepen teksten → meldingen. `info`: per tekst een preciezere code en het element (optioneel).
 * @param {{niveau: string, code: string, lijst?: string[], info?: Record<string, {code?: string, element?: string}>}[]} groepen
 * @returns {{niveau: string, code: string, tekst: string, element?: string}[]}
 */
export function maakMeldingen(groepen) {
  const uit = [];
  for (const g of groepen) {
    for (const tekst of g.lijst || []) {
      const i = g.info?.[tekst];
      uit.push({ niveau: g.niveau, code: i?.code || g.code, tekst, ...(i?.element ? { element: i.element } : {}) });
    }
  }
  // Zwaarste eerst; binnen een niveau de volgorde van de bron.
  return NIVEAUS.flatMap((n) => uit.filter((m) => m.niveau === n));
}

/** Het oordeel: het zwaarste niveau dat voorkomt. */
export function oordeelVan(meldingen) {
  if (meldingen.some((m) => m.niveau === "fout")) return "met fouten";
  if (meldingen.some((m) => m.niveau === "waarschuwing")) return "met waarschuwingen";
  return "in orde";
}

export const aantal = (meldingen, niveau) => meldingen.filter((m) => m.niveau === niveau).length;

/** Eén regel voor mensen: `Oordeel: met waarschuwingen (2 waarschuwingen, 1 ter informatie).` */
export function oordeelRegel(meldingen) {
  const delen = NIVEAUS.map((n) => [n, aantal(meldingen, n)]).filter(([, k]) => k).map(([n, k]) => `${k} ${k === 1 ? ENKEL[n] : MEERVOUD[n]}`);
  return `Oordeel: ${oordeelVan(meldingen)}${delen.length ? ` (${delen.join(", ")})` : ""}.`;
}

/** Moet de tool het toepassen weigeren? Alleen bij waarschuwingen die niet voorgelegd zijn. */
export function weigerToepassen(meldingen, { toepassen, waarschuwingenVoorgelegd }) {
  return !!toepassen && !waarschuwingenVoorgelegd && aantal(meldingen, "waarschuwing") > 0;
}

/** De slotregel van een voorstel of een weigering: wat de agent nu moet doen. */
export function vervolgRegel(tool, meldingen, { geweigerd = false, extra = "" } = {}) {
  const n = aantal(meldingen, "waarschuwing");
  if (geweigerd) return `NIET toegepast: dit voorstel heeft ${n} waarschuwing${n === 1 ? "" : "en"} (onder Let op en bij de verbanden). Leg ze aan de gebruiker voor en roep ${tool} daarna opnieuw aan met toepassen: true én waarschuwingenVoorgelegd: true. Er is niets veranderd.`;
  if (n) return `Dit voorstel heeft ${n} waarschuwing${n === 1 ? "" : "en"}: leg ze eerst aan de gebruiker voor. Roep ${tool} daarna opnieuw aan met toepassen: true én waarschuwingenVoorgelegd: true om dit door te voeren${extra}.`;
  return `Roep ${tool} opnieuw aan met toepassen: true om dit door te voeren${extra}.`;
}

/** Het gestructureerde deel van het antwoord (MCP `structuredContent`). */
export function gestructureerd(meldingen, { toegepast, toepasbaar = true }) {
  return { oordeel: oordeelVan(meldingen), toegepast: !!toegepast, toepasbaar, meldingen };
}

/** De eigenschap die de drie tools delen. */
export const VOORGELEGD_SCHEMA = {
  type: "boolean",
  description:
    "Alleen bij toepassen: true. Zet op true als het voorstel waarschuwingen had en je die aan de gebruiker hebt voorgelegd (werk je zonder gebruiker: dat je ze zelf hebt gewogen). Zonder weigert de tool het toepassen van een voorstel met waarschuwingen; er verandert dan niets.",
};
