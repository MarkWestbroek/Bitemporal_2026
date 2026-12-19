// @ts-check
/**
 * Het gedrag van digitale chips als toestandsdiagram (profiel statemachine), voor `digitaleChips.js`
 * (Schakeling 1.37.0). Signaalnamen zijn de poorten van het subcircuit in kleine letters; tellen is
 * `n++` (de vertaler naar JS voor de live motor weigert `n + 1` nog); een opgaande flank is `when(clk)`.
 *
 *  - de 4017 (CNT4017): tien toestanden in een ring in een samengestelde toestand, waar de reset aan
 *    hangt; het ontwerp van SIMULATIE (simulatie/fixtures/toestandsdiagrammen.js);
 *  - de helft van een 4013 (DFF4013H): Laag, Hoog en Beide (SET en RESET allebei hoog).
 *
 * Elk levert `{ elements, diagrams }` met één diagram, zoals de store van het profiel statemachine.
 */

/**
 * Een diagram uit korte notatie, met plekken.
 * @param {string} id - voorvoegsel en id van het diagram
 * @param {string} naam
 * @param {Record<string, [string, {in?: string, doe?: string[], x?: number, y?: number, w?: number, h?: number}]>} knopen
 * @param {[string, string, string?, string?, string?][]} transities - [van, naar, trigger, guard, effect]
 */
function diagram(id, naam, knopen, transities) {
  /** @type {Record<string, any>} */
  const elements = {};
  const nodes = [];
  const sleutel = (k) => `${id}:${k}`;
  for (const [k, [elementType, { in: ouder, doe = [], x = 0, y = 0, w, h }]] of Object.entries(knopen)) {
    const eid = sleutel(k);
    const klein = elementType === "begin" || elementType === "eind";
    elements[eid] = { id: eid, naam: klein ? "" : k, elementType, data: {}, compartimenten: elementType === "toestand" ? [{ compartmentType: "activiteiten", velden: doe.map((tekst) => ({ naam: tekst, fieldType: "activiteit" })) }] : [] };
    if (ouder) elements[`${eid}:bevat`] = { id: `${eid}:bevat`, elementType: "bevat", source: sleutel(ouder), target: eid, data: {} };
    nodes.push({ elementId: eid, position: { x, y }, size: { width: w ?? (klein ? 24 : 120), height: h ?? (klein ? 24 : 70) } });
  }
  transities.forEach(([van, naar, trigger = "", guard = "", effect = ""], i) => {
    const eid = `${id}:t${i + 1}`;
    elements[eid] = { id: eid, naam: "", elementType: "transitie", source: sleutel(van), target: sleutel(naar), data: { trigger, guard, effect } };
  });
  return { elements, diagrams: { [id]: { id, naam, diagramType: "statemachine", nodes, edges: [] } } };
}

const Q10 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** De 4017 (CNT4017): telt op een opgaande flank van CLK zolang CKEN laag is; RESET zet hem op Q0. */
export const teller4017 = () => diagram("gedrag-4017", "4017 (decadeteller)", {
  begin: ["begin", { x: 0, y: 140 }],
  Telt: ["composiet", { x: 80, y: 0, w: 760, h: 340 }],
  begin2: ["begin", { in: "Telt", x: 110, y: 60 }],
  ...Object.fromEntries(Q10.map((n) => [`Q${n}`, ["toestand", {
    in: "Telt", x: 160 + (n < 5 ? n : 9 - n) * 135, y: n < 5 ? 40 : 220,
    doe: [`entry / q${n} = true`, `exit / q${n} = false`, ...(n === 0 ? ["entry / co = true"] : n === 5 ? ["entry / co = false"] : [])],
  }]])),
}, [
  ["begin", "Telt", "", "", Q10.map((n) => `q${n} = false`).join("; ")],
  ["begin2", "Q0"],
  ...Q10.map((n) => /** @type {[string, string, string, string]} */ ([`Q${n}`, `Q${(n + 1) % 10}`, "when(clk && !cken)", "!rst"])),
  ["Telt", "Q0", "when(rst)"],
]);

/**
 * Eén helft van de 4013 (DFF4013H): D op de opgaande flank van CLK; SET en RESET meteen, ook zonder
 * klok. Beide hoog: Q en Q̄ hoog (toestand Beide). Valt er één weg, dan wint de ander; vallen ze
 * tegelijk, dan Hoog (zoals het gedragsmodel). Het begint in Laag; een SET die al hoog is bij het
 * aanzetten telt pas als hij opnieuw hoog wordt (een `when` gaat bij het begin niet af).
 */
export const flipflop4013 = () => diagram("gedrag-4013", "4013 (D-flipflop, één helft)", {
  begin: ["begin", { x: 0, y: 30 }],
  Laag: ["toestand", { x: 80, y: 0, doe: ["entry / q = false", "entry / qn = true"] }],
  Hoog: ["toestand", { x: 380, y: 0, doe: ["entry / q = true", "entry / qn = false"] }],
  Beide: ["toestand", { x: 230, y: 180, doe: ["entry / q = true", "entry / qn = true"] }],
}, [
  ["begin", "Laag"],
  ["Laag", "Hoog", "when(clk)", "d && !r && !s"],
  ["Hoog", "Laag", "when(clk)", "!d && !r && !s"],
  ["Laag", "Hoog", "when(s && !r)"],
  ["Hoog", "Laag", "when(r && !s)"],
  ["Laag", "Beide", "when(s && r)"],
  ["Hoog", "Beide", "when(s && r)"],
  ["Beide", "Laag", "when(!s)", "r"],
  ["Beide", "Hoog", "when(!r)", "s"],
  ["Beide", "Hoog", "when(!s && !r)"],
]);
