// Gedeeld door de tests van de toestandsmachine: een diagram uit korte notatie, en de teller 4017.

/**
 * Een diagram uit korte notatie.
 * knopen: {id: [type, {in?, doe?: string[], ...data}]}; transities: [[van, naar, trigger, guard, effect]]
 */
export function model(knopen, transities) {
  const elements = {};
  for (const [id, [elementType, { in: ouder, doe = [], ...data } = {}]] of Object.entries(knopen)) {
    elements[id] = { id, naam: id, elementType, data, compartimenten: [{ compartmentType: "activiteiten", velden: doe.map((naam) => ({ naam, fieldType: "activiteit" })) }] };
    if (ouder) elements[`bevat_${id}`] = { id: `bevat_${id}`, elementType: "bevat", source: ouder, target: id, data: {} };
  }
  transities.forEach(([source, target, trigger = "", guard = "", effect = ""], i) => {
    elements[`t${i}`] = { id: `t${i}`, elementType: "transitie", source, target, data: { trigger, guard, effect } };
  });
  return { model: { elements, diagrams: { d: { id: "d", naam: "Proef", nodes: Object.keys(knopen).map((elementId) => ({ elementId })) } } } };
}

export const Q10 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
/**
 * De 4017 als toestandsdiagram: tien toestanden in een ring, in een samengestelde toestand waar de
 * reset aan hangt. De klok telt als CKEN laag is; `when` over beide samen telt ook als CKEN zakt
 * terwijl de klok hoog is, zoals de chip. CO is hoog van Q0 tot en met Q4.
 */
export const teller4017 = () => model({
  b: ["begin"], Telt: ["composiet"], b2: ["begin", { in: "Telt" }],
  ...Object.fromEntries(Q10.map((n) => [`Q${n}`, ["toestand", { in: "Telt", doe: [`entry / q${n} = true`, `exit / q${n} = false`, ...(n === 0 ? ["entry / co = true"] : n === 5 ? ["entry / co = false"] : [])] }]])),
}, [
  ["b", "Telt", "", "", Q10.map((n) => `q${n} = false`).join("; ")],
  ["b2", "Q0"],
  ...Q10.map((n) => [`Q${n}`, `Q${(n + 1) % 10}`, "when(clk && !cken)", "!rst"]),
  ["Telt", "Q0", "when(rst)"],
]);
