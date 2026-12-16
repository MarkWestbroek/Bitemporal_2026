// De uitvoerder van toestandsdiagrammen: de regels van UML, en de teller 4017 naast de live motor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { leesToestandsmachine, begin, stap, actieveNamen } from "./toestandsmachine.js";
import { Onleesbaar } from "./beslistabel.js";
import { chipmodelVoor } from "../diagramprofielen/schakeling/chipmodellen.js";
import { leidAf, maakKern } from "../diagramprofielen/schakeling/simulatie/toestandsmodel/index.js";

/**
 * Een diagram uit korte notatie.
 * knopen: {id: [type, {in?, doe?: string[], ...data}]}; transities: [[van, naar, trigger, guard, effect]]
 */
function model(knopen, transities) {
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
const lees = (...a) => {
  const { machine, meldingen } = leesToestandsmachine(model(...a));
  assert.deepEqual(meldingen, []);
  return machine;
};
/** Laat een rij gebeurtenissen los; geeft de namen van de actieve toestanden na elke stap. */
function loopDoor(machine, gebeurtenissen, bij) {
  let { toestand } = begin(machine, bij);
  return gebeurtenissen.map((gebeurtenis) => {
    ({ toestand } = stap(machine, toestand, { gebeurtenis }));
    return actieveNamen(machine, toestand).join("/");
  });
}
const teksten = (acties) => acties.map((a) => (a.soort === "zet" ? `${a.naam}=${a.waarde}` : a.tekst));

test("gebeurtenis, guard en effect; de oude toestand blijft zoals zij was", () => {
  const m = lees({ b: ["begin"], Dicht: ["toestand"], Open: ["toestand", { doe: ["entry / lamp aan", "do / zoemen", "exit / lamp uit"] }] }, [
    ["b", "Dicht", "", "", "keer = 0"],
    ["Dicht", "Open", "duw", "!slot", "keer++; bel"],
    ["Open", "Dicht", "trek, waai"],
  ]);
  const a = begin(m, { signalen: { slot: true } }).toestand;
  assert.deepEqual(stap(m, a, { gebeurtenis: "duw" }).overgangen, [], "de guard houdt hem tegen");
  const open = stap(m, a, { gebeurtenis: "duw", signalen: { slot: false } });
  assert.deepEqual(actieveNamen(m, open.toestand), ["Open"]);
  assert.deepEqual(teksten(open.acties), ["keer=1", "bel", "lamp aan", "zoemen"]);
  assert.deepEqual(actieveNamen(m, a), ["Dicht"]);
  assert.equal(a.variabelen.keer, 0);
  assert.deepEqual(teksten(stap(m, open.toestand, { gebeurtenis: "waai" }).acties), ["lamp uit"], "de tweede trigger van dezelfde transitie");
  assert.equal(stap(m, a, { gebeurtenis: "onbekend" }).overgangen.length, 0);
  assert.equal(stap(m, a, { signalen: { slot: true } }).toestand, a, "niets veranderd: dezelfde toestand");
});

test("when(…): alleen op het moment dat het waar wordt; hoog beginnen is geen flank", () => {
  const m = lees({ b: ["begin"], Uit: ["toestand"], Aan: ["toestand"] }, [["b", "Uit"], ["Uit", "Aan", "when(knop)"], ["Aan", "Uit", "when(knop)"]]);
  let { toestand } = begin(m, { signalen: { knop: true } });
  const namen = [true, false, true, true, false, true].map((knop) => {
    ({ toestand } = stap(m, toestand, { signalen: { knop } }));
    return actieveNamen(m, toestand)[0];
  });
  assert.deepEqual(namen, ["Uit", "Uit", "Aan", "Aan", "Aan", "Uit"]);
});

test("samengesteld: binnen gaat voor buiten, en de volgorde is exit, effect, entry", () => {
  const m = lees({
    b: ["begin"], Werkt: ["composiet", { doe: ["entry / in W", "exit / uit W"] }], b2: ["begin", { in: "Werkt" }],
    A: ["toestand", { in: "Werkt", doe: ["exit / uit A"] }], B: ["toestand", { in: "Werkt", doe: ["entry / in B", "exit / uit B"] }], Stil: ["toestand", { doe: ["entry / in S"] }],
  }, [["b", "Werkt"], ["b2", "A"], ["A", "B", "x", "", "e"], ["Werkt", "Stil", "x", "", "f"], ["Werkt", "A", "opnieuw"]]);
  const s0 = begin(m);
  assert.deepEqual(actieveNamen(m, s0.toestand), ["Werkt", "A"]);
  const s1 = stap(m, s0.toestand, { gebeurtenis: "x" });
  assert.deepEqual(teksten(s1.acties), ["uit A", "e", "in B"]);
  assert.deepEqual(teksten(stap(m, s1.toestand, { gebeurtenis: "x" }).acties), ["uit B", "uit W", "f", "in S"]);
  assert.deepEqual(teksten(stap(m, s1.toestand, { gebeurtenis: "opnieuw" }).acties), ["uit B", "uit W", "in W"], "extern: de samengestelde toestand gaat uit en weer in");
});

test("interne transitie: het effect zonder exit en entry", () => {
  const m = lees({ b: ["begin"], T: ["toestand", { doe: ["entry / in", "tik [n < 2] / n++", "exit / uit"] }] }, [["b", "T", "", "", "n = 0"]]);
  let { toestand } = begin(m);
  const uit = [1, 2, 3].map(() => { const r = stap(m, toestand, { gebeurtenis: "tik" }); toestand = r.toestand; return teksten(r.acties); });
  assert.deepEqual(uit, [["n=1"], ["n=2"], []]);
});

test("zonder trigger: meteen na binnenkomst, en bij een samengestelde pas als zijn eind bereikt is", () => {
  const m = lees({ b: ["begin"], C: ["composiet"], b2: ["begin", { in: "C" }], A: ["toestand", { in: "C" }], e2: ["eind", { in: "C" }], Na: ["toestand"], e: ["eind"] },
    [["b", "C"], ["b2", "A"], ["A", "e2", "klaar"], ["C", "Na"], ["Na", "e"]]);
  const s = begin(m).toestand;
  assert.deepEqual(actieveNamen(m, s), ["C", "A"]);
  const r = stap(m, s, { gebeurtenis: "klaar" });
  assert.equal(r.toestand.klaar, true);
  assert.deepEqual(r.overgangen, ["t2", "t3", "t4"]);
  assert.equal(stap(m, r.toestand, { gebeurtenis: "klaar" }).toestand, r.toestand, "klaar is klaar");
});

test("keuze kijkt na het effect, junction ervoor; else geldt als niets anders geldt", () => {
  for (const [type, verwacht] of [["keuze", "Groot"], ["junction", "Klein"]]) {
    const m = lees({ b: ["begin"], S: ["toestand"], k: [type], Groot: ["toestand"], Klein: ["toestand"] },
      [["b", "S", "", "", "n = 0"], ["S", "k", "x", "", "n = 5"], ["k", "Klein", "", "else"], ["k", "Groot", "", "n > 3"]]);
    assert.deepEqual(loopDoor(m, ["x"]), [verwacht], type);
  }
  const dicht = lees({ b: ["begin"], S: ["toestand"], j: ["junction"], T: ["toestand"] }, [["b", "S"], ["S", "j", "x"], ["j", "T", "", "false"]]);
  assert.deepEqual(loopDoor(dicht, ["x"]), ["S"], "een junction zonder geldige uitgang: de transitie gaat niet af");
  const vast = lees({ b: ["begin"], S: ["toestand"], k: ["keuze"], T: ["toestand"] }, [["b", "S"], ["S", "k", "x"], ["k", "T", "", "false"]]);
  assert.throws(() => loopDoor(vast, ["x"]), Onleesbaar, "een keuze zonder geldige uitgang is een fout in het diagram");
});

test("historie: ondiep begint de deeltoestand opnieuw, diep herstelt alles", () => {
  for (const [diep, verwacht] of [[false, "C/D/P"], [true, "C/D/Q"]]) {
    const m = lees({
      b: ["begin"], C: ["composiet"], b2: ["begin", { in: "C" }], A: ["toestand", { in: "C" }], h: ["historie", { in: "C", diep }],
      D: ["composiet", { in: "C" }], b3: ["begin", { in: "D" }], P: ["toestand", { in: "D" }], Q: ["toestand", { in: "D" }], Pauze: ["toestand"],
    }, [["b", "C"], ["b2", "A"], ["b3", "P"], ["A", "D", "x"], ["P", "Q", "x"], ["C", "Pauze", "pauze"], ["Pauze", "h", "verder"]]);
    assert.deepEqual(loopDoor(m, ["x", "x", "pauze", "verder"]), ["C/D/P", "C/D/Q", "Pauze", verwacht]);
  }
});

test("entry- en exit-point op de rand", () => {
  const m = lees({ b: ["begin"], Uit: ["toestand"], C: ["composiet", { doe: ["entry / in", "exit / uit"] }], A: ["toestand", { in: "C" }], i: ["entry", { randVan: "C" }], o: ["exit", { randVan: "C" }] },
    [["b", "Uit"], ["Uit", "i", "x"], ["i", "A"], ["A", "o", "x"], ["o", "Uit"]]);
  const s1 = stap(m, begin(m).toestand, { gebeurtenis: "x" });
  assert.deepEqual([actieveNamen(m, s1.toestand).join("/"), teksten(s1.acties)], ["C/A", ["in"]]);
  const s2 = stap(m, s1.toestand, { gebeurtenis: "x" });
  assert.deepEqual([actieveNamen(m, s2.toestand).join("/"), teksten(s2.acties)], ["Uit", ["uit"]]);
});

test("wat niet kan: een melding bij het lezen, of een fout in plaats van eindeloos rekenen", () => {
  const { meldingen } = leesToestandsmachine(model({ b: ["begin"], S: ["submachine"], T: ["toestand", { doe: ["iets"] }] }, [["b", "S"], ["S", "T", "after(5s)"], ["T", "S", "x", "", "a ="]]));
  assert.equal(meldingen.length, 4);
  const plus = leesToestandsmachine(model({ b: ["begin"], S: ["toestand"] }, [["b", "S", "", "", "n = 0"], ["S", "S", "x", "", "n = n + 1"]]));
  assert.match(plus.meldingen[0], /plakt tekst aan elkaar; tellen doe je met n\+\+/);
  const tekst = lees({ b: ["begin"], S: ["toestand"] }, [["b", "S", "", "", "n = 'a'"], ["S", "S", "x", "", "n++"]]);
  assert.throws(() => loopDoor(tekst, ["x"]), /"n" is geen getal/);
  assert.throws(() => leesToestandsmachine(model({ S: ["toestand"] }, [])), /geen begin/);
  assert.throws(() => leesToestandsmachine(model({ b: ["begin"] }, []), "Anders"), /geen toestandsdiagram "Anders"/);
  const rond = lees({ b: ["begin"], A: ["toestand"], B: ["toestand"] }, [["b", "A"], ["A", "B"], ["B", "A"]]);
  assert.throws(() => begin(rond), /loopt rond/);
  const onbekend = lees({ b: ["begin"], A: ["toestand"] }, [["b", "A"], ["A", "A", "x", "weg"]]);
  assert.throws(() => loopDoor(onbekend, ["x"]), /"weg" bestaat niet/);
});

// ── de teller 4017 ──────────────────────────────────────────────────────────

const Q10 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
/**
 * De 4017 als toestandsdiagram: tien toestanden in een ring, in een samengestelde toestand waar de
 * reset aan hangt. De klok telt als CKEN laag is; `when` over beide samen telt ook als CKEN zakt
 * terwijl de klok hoog is, zoals de chip.
 */
const teller4017 = () => lees({
  b: ["begin"], Telt: ["composiet"], b2: ["begin", { in: "Telt" }],
  ...Object.fromEntries(Q10.map((n) => [`Q${n}`, ["toestand", { in: "Telt", doe: [`entry / q${n} = true`, `exit / q${n} = false`] }]])),
}, [
  ["b", "Telt", "", "", Q10.map((n) => `q${n} = false`).join("; ")],
  ["b2", "Q0"],
  ...Q10.map((n) => [`Q${n}`, `Q${(n + 1) % 10}`, "when(clk && !cken)", "!rst"]),
  ["Telt", "Q0", "when(rst)"],
]);

test("4017 als toestandsdiagram: monster voor monster gelijk aan de live motor, met reset en CKEN", () => {
  const fs = 48000;
  const uit = Q10.map((n) => `q${n}`);
  const netlijst = ["teller", chipmodelVoor({ elementType: "ic", data: { waarde: "CD4017" } }).tekst, "Vdd vdd 0 DC 5",
    "Vclk clk 0 PULSE(0 5 0.5m 10u 10u 0.5m 1m)", "Vrst rst 0 PULSE(0 5 14.2m 10u 10u 0.6m 100)", "Vinh cken 0 PULSE(0 5 17.2m 10u 10u 3m 100)",
    `XU1 clk cken rst ${uit.join(" ")} co vdd 0 CNT4017`, ...uit.map((q) => `R${q} ${q} 0 10k`), "Rco co 0 10k", ".end", ""].join("\n");
  const kern = maakKern(leidAf(netlijst, { fs, uitgangen: ["clk", "cken", "rst", ...uit] }));
  kern.werkpunt();
  const N = Math.round(0.024 * fs);
  const rijen = Array.from({ length: 13 }, () => new Float64Array(N));
  kern.blok(N, rijen);

  const m = teller4017();
  const pinnen = (s) => ({ clk: rijen[0][s] > 2.5, cken: rijen[1][s] > 2.5, rst: rijen[2][s] > 2.5 });
  let { toestand } = begin(m, { signalen: pinnen(0) });
  let overgangen = 0;
  for (let s = 1; s < N; s++) {
    // De motor zet de uitgangen één monster na de flank: vergelijk met de stand van vóór deze stap.
    for (const n of Q10) assert.equal(rijen[3 + n][s] > 2.5, toestand.variabelen[`q${n}`], `q${n} op monster ${s}`);
    const r = stap(m, toestand, { signalen: pinnen(s) });
    toestand = r.toestand;
    overgangen += r.overgangen.length;
  }
  assert.ok(overgangen > 18, `${overgangen} overgangen`);
});
