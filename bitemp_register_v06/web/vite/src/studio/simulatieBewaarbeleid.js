// @ts-check
/**
 * simulatieBewaarbeleid — hoe lang bewaarde simulatieruns blijven staan (plan "Simulaties bewaren
 * in het register", stap 1a; vorm afgesproken met BACKEND 13-12-2026).
 *
 * Op het project: `werkbestand.project.simulatie = {bewaarbeleid, bewaarAantal}`. Op een scenario
 * (profiel simulatie, door SIMULATIE): `data.bewaarbeleid` en `data.bewaarAantal`; een scenario met
 * een waarde gaat voor, een leeg veld volgt het project, en niets betekent "alles". De opruimtaak
 * van BACKEND voert runs af als registratie, dus de geschiedenis blijft.
 *
 *   alles      alle runs blijven
 *   laatste    de laatste n runs per scenario blijven (bewaarAantal = n)
 *   ouderdan   runs ouder dan n dagen gaan weg (bewaarAantal = n dagen)
 *
 * Puur: testbaar met `node --test`.
 */

/** @typedef {{bewaarbeleid: "laatste" | "ouderdan", bewaarAantal: number}} SimulatieInstellingen */

export const BEWAARBELEIDEN = [
  { waarde: "alles", label: "Alle runs bewaren" },
  { waarde: "laatste", label: "Per scenario alleen de laatste runs bewaren" },
  { waarde: "ouderdan", label: "Runs ouder dan een aantal dagen opruimen" },
];

/**
 * Een geldige instelling, of null voor "alles" (dan staat er niets in het project).
 * @returns {SimulatieInstellingen | null}
 */
export function normaliseerBewaarbeleid(x) {
  const beleid = x?.bewaarbeleid;
  if (beleid !== "laatste" && beleid !== "ouderdan") return null;
  const n = Math.floor(Number(x?.bewaarAantal));
  if (!Number.isFinite(n) || n < 1) return null;
  return { bewaarbeleid: beleid, bewaarAantal: n };
}

/** "Alle runs bewaren", "De laatste 5 runs per scenario", "Runs ouder dan 30 dagen opruimen". */
export function bewaarbeleidTekst(x) {
  const b = normaliseerBewaarbeleid(x);
  if (!b) return "Alle runs bewaren";
  if (b.bewaarbeleid === "laatste") return `Per scenario de laatste ${b.bewaarAantal} ${b.bewaarAantal === 1 ? "run" : "runs"} bewaren`;
  return `Runs ouder dan ${b.bewaarAantal} ${b.bewaarAantal === 1 ? "dag" : "dagen"} opruimen`;
}
