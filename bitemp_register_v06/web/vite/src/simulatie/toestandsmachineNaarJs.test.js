// De vertaling van een toestandsdiagram naar JS doet hetzelfde als de uitvoerder (toestandsmachine.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { leesToestandsmachine, begin, stap } from "./toestandsmachine.js";
import { vertaalNaarJs, NietTeVertalen } from "./toestandsmachineNaarJs.js";
import { model, teller4017, Q10 } from "./fixtures/toestandsdiagrammen.js";
import { chipmodelVoor } from "../diagramprofielen/schakeling/chipmodellen.js";
import { leidAf, maakKern } from "../diagramprofielen/schakeling/simulatie/toestandsmodel/index.js";

const machineVan = (...a) => leesToestandsmachine(model(...a)).machine;
/** De chip zoals de kern hem gebruikt: s, inp en uit één keer aangemaakt. */
function maakChip(vertaald) {
  const code = new Function(`"use strict"; return ${vertaald.js};`)();
  const s = new Float64Array(vertaald.lengte);
  const inp = new Float64Array(vertaald.lees.length);
  const uit = new Float64Array(vertaald.uit.length);
  const doe = (wat) => (signalen) => {
    vertaald.lees.forEach((p, i) => { inp[i] = signalen[p] ? 1 : 0; });
    code[wat](s, inp, uit);
    return Object.fromEntries(vertaald.uit.map((p, i) => [p, uit[i] === 1]));
  };
  return { begin: doe("begin"), stap: doe("stap"), s };
}
/** Een toevalsgenerator met een zaadje (mulberry32), zodat een fout terug te vinden is. */
const toeval = (zaad) => () => {
  zaad = (zaad + 0x6d2b79f5) | 0;
  let t = Math.imul(zaad ^ (zaad >>> 15), 1 | zaad);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Een willekeurig diagram: geneste toestanden, pseudotoestanden, guards, variabelen, historie. */
function willekeurigDiagram(r) {
  const kies = (l) => l[Math.floor(r() * l.length)];
  const kans = (p) => r() < p;
  const knopen = {};
  const lijnen = [];
  const toestanden = [];
  const expr = () => kies(["a", "!a", "b", "!b", "a && !b", "n > 2", "n == 1", "v", "a || v", "n < 4 ? a : b", "v == b", "n + 1 > 3", "n + n == 4"]);
  const effect = () => [kans(0.3) && kies(["n++", "n--", "n = 0", "n = n + 1", "n = 2 + n"]), kans(0.3) && `v = ${kies([expr(), ...toestanden.map((t) => `in_${t}`)])}`].filter(Boolean).join("; ");
  const vul = (ouder, diepte) => {
    const bij = ouder ? { in: ouder } : {};
    const prefix = ouder || "r";
    const kinderen = Array.from({ length: 2 + Math.floor(r() * 2) }, (_, i) => `${prefix}${i}`);
    knopen[`${prefix}_b`] = ["begin", bij];
    for (const k of kinderen) {
      const samen = diepte < 2 && kans(0.4);
      toestanden.push(k);
      knopen[k] = [samen ? "composiet" : "toestand", { ...bij, doe: [`entry / in_${k} = true`, `exit / in_${k} = false`, ...(kans(0.3) ? [`exit / ${kies(["n++", "v = a", "v = !v"])}`] : []), ...(kans(0.2) ? [`when(${expr()}) [${expr()}] / n++`] : [])] }];
      if (samen) vul(k, diepte + 1);
      if (samen && kans(0.5)) knopen[`${k}_h`] = ["historie", { in: k, diep: kans(0.5) }];
      if (kans(0.2)) knopen[`${k}_i`] = ["entry", { randVan: k }];
    }
    lijnen.push([`${prefix}_b`, kies(kinderen), "", "", ouder ? effect() : ""]);
    if (kans(ouder ? 0.4 : 0.15)) knopen[`${prefix}_e`] = ["eind", bij];
    for (const type of ["keuze", "junction"]) if (kans(0.4)) knopen[`${prefix}_${type}`] = [type, bij];
  };
  vul(null, 0);
  const doelen = Object.keys(knopen).filter((k) => knopen[k][0] !== "begin");
  for (const [k, [type]] of Object.entries(knopen)) {
    if (type === "toestand" || type === "composiet") {
      const aantal = 1 + Math.floor(r() * 3);
      for (let i = 0; i < aantal; i++) {
        const trigger = kans(0.1) ? "" : kans(0.15) ? `when(${expr()}), when(${expr()})` : `when(${expr()})`;
        lijnen.push([k, kies(doelen), trigger, kans(0.4) ? expr() : kans(0.1) ? "else" : "", effect()]);
      }
    } else if (["keuze", "junction", "entry"].includes(type)) {
      lijnen.push([k, kies(doelen), "", "else", effect()]);
      if (kans(0.7)) lijnen.push([k, kies(doelen), "", expr(), effect()]);
    } else if (type === "historie" && kans(0.3)) lijnen.push([k, kies(toestanden)]);
  }
  // Alle variabelen gezet vóór er iets gelezen wordt: de uitvoerder geeft anders een fout.
  lijnen[0][4] = "";
  const eerste = lijnen.findIndex(([van]) => van === "r_b");
  lijnen[eerste][4] = ["n = 0", "v = false", ...toestanden.map((t) => `in_${t} = false`)].join("; ");
  return { knopen, lijnen, uit: [...toestanden.map((t) => `in_${t}`), "v"] };
}

test("willekeurige diagrammen: stap voor stap gelijk aan de uitvoerder", () => {
  const telling = { vergeleken: 0, geweigerd: 0, rond: 0, overgangen: 0 };
  const gezien = new Set();
  for (let zaad = 1; zaad <= 600; zaad++) {
    const r = toeval(zaad);
    const { knopen, lijnen, uit } = willekeurigDiagram(r);
    const machine = machineVan(knopen, lijnen);
    let chip;
    try { chip = maakChip(vertaalNaarJs(machine, { lees: ["a", "b"], uit })); }
    catch (e) { if (!(e instanceof NietTeVertalen)) throw e; telling.geweigerd++; continue; }
    const signalen = { a: r() < 0.5, b: r() < 0.5 };
    const beeld = (t) => Object.fromEntries(uit.map((p) => [p, t.variabelen[p]]));
    let { toestand } = begin(machine, { signalen });
    assert.deepEqual(chip.begin(signalen), beeld(toestand), `zaad ${zaad}, begin`);
    for (let i = 0; i < 60; i++) {
      if (r() < 0.6) signalen.a = !signalen.a;
      if (r() < 0.4) signalen.b = !signalen.b;
      let uitkomst;
      // Effecten die elkaars when(…) eindeloos laten afgaan: de uitvoerder stopt met een fout, de chip gaat door.
      try { uitkomst = stap(machine, toestand, { signalen: { ...signalen } }); } catch (e) { assert.match(e.message, /loopt rond/); telling.rond++; break; }
      toestand = uitkomst.toestand;
      telling.overgangen += uitkomst.overgangen.length;
      for (const id of uitkomst.overgangen) { const t = machine.knopen[lijnen[Number(id.slice(1))]?.[1]]; if (t) gezien.add(t.type); }
      assert.deepEqual(chip.stap(signalen), beeld(toestand), `zaad ${zaad}, stap ${i}`);
    }
    telling.vergeleken++;
  }
  assert.ok(telling.vergeleken > 300 && telling.overgangen > 10000, JSON.stringify(telling));
  for (const type of ["toestand", "composiet", "eind", "keuze", "junction", "historie", "entry"]) assert.ok(gezien.has(type), `${type} komt voor`);
});

const PINNEN = { lees: ["clk", "cken", "rst"], uit: [...Q10.map((n) => `q${n}`), "co"] };

test("4017: telt, reset, CKEN, CO; een klok die hoog begint is geen flank", () => {
  const vertaald = vertaalNaarJs(leesToestandsmachine(teller4017()).machine, PINNEN);
  assert.deepEqual(vertaald.meldingen, []);
  const chip = maakChip(vertaald);
  const stand = (u) => { const hoog = Q10.filter((n) => u[`q${n}`]); return hoog.length === 1 && u.co === hoog[0] < 5 ? hoog[0] : -1; };
  assert.equal(stand(chip.begin({ clk: false })), 0, "bij het maken van de kern, met alle ingangen laag");
  assert.equal(stand(chip.begin({ clk: true })), 0, "nog eens, op het eerste monster");
  assert.equal(stand(chip.stap({ clk: true })), 0);
  const tik = (bij = {}) => { chip.stap({ clk: false, ...bij }); return stand(chip.stap({ clk: true, ...bij })); };
  assert.deepEqual(Array.from({ length: 12 }, () => tik()), [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2]);
  assert.equal(tik({ cken: true }), 2);
  assert.equal(stand(chip.stap({ clk: true, cken: false })), 3, "CKEN zakt terwijl de klok hoog is: ook een tel");
  assert.equal(tik({ rst: true }), 0);
  assert.equal(tik(), 1);
  // De hele toestand zit in s: een nieuwe chip met dezelfde s telt door, zonder begin.
  const ander = maakChip(vertaald);
  ander.s.set(chip.s);
  ander.stap({ clk: false });
  assert.equal(stand(ander.stap({ clk: true })), 2);
});

test("optellen: n = n + 1 en n = n + stapje tellen zoals n++, gelijk aan de uitvoerder", () => {
  for (const [tel, tikken] of [["n++", 3], ["n = n + 1", 3], ["n = n + stapje + 1", 1], ["n = n + (a ? 1 : 5)", 3]]) {
    const machine = machineVan({ b: ["begin"], S: ["toestand"] }, [["b", "S", "", "", "n = 0; stapje = 2; q = false"], ["S", "S", "when(a)", "", `${tel}; q = n + 1 > 3`]]);
    const chip = maakChip(vertaalNaarJs(machine, { lees: ["a"], uit: ["q"] }));
    let { toestand } = begin(machine, { signalen: { a: false } });
    chip.begin({ a: false });
    let eerste = 0;
    for (let i = 1; i <= 5; i++) for (const a of [true, false]) {
      ({ toestand } = stap(machine, toestand, { signalen: { a } }));
      const { q } = chip.stap({ a });
      assert.equal(q, toestand.variabelen.q, `${tel}, tik ${i}`);
      if (q && !eerste) eerste = i;
    }
    assert.equal(eerste, tikken, tel);
  }
});

test("geweigerd wordt wat in een schakeling niet kan", () => {
  const S = { b: ["begin"], S: ["toestand", { doe: ["entry / q = true"] }], T: ["toestand", { doe: ["entry / q = false"] }] };
  const weigert = (lijnen, reden, pinnen = { lees: ["a"], uit: ["q"] }, knopen = S) =>
    assert.throws(() => vertaalNaarJs(machineVan(knopen, [["b", "S"], ...lijnen]), pinnen), (e) => e instanceof NietTeVertalen && reden.test(e.message), String(reden));
  weigert([["S", "T", "knop"]], /gebeurtenis op naam/);
  weigert([["S", "k", "when(a)"], ["k", "T", "", "a"]], /geen uitgang die altijd geldt/, undefined, { ...S, k: ["keuze"] });
  weigert([["S", "T"], ["T", "S", "", "a"]], /kring/);
  weigert([["S", "T", "when(x)"]], /"x" is geen ingang/);
  weigert([["S", "T", "when(a)", "", "n = 1; n = true"]], /de ene keer een getal/);
  weigert([["S", "T", "when(a)", "n"], ["T", "S", "when(a)", "", "n++"]], /geen voorwaarde/);
  weigert([["S", "T", "when(a)", "", "t = 'x'"]], /iets anders dan getallen/);
  weigert([["S", "T", "when(a)", "", "a = true"]], /is een ingang/);
  weigert([["S", "T", "when(a)", "", "n = 1; n = n + a"]], /alleen met getallen/);
  weigert([["S", "T", "when(a)", "", "n = 1; n = n + q"]], /alleen met getallen/);
  weigert([["S", "T", "when(a)", "", "n = 1; n = n + 'x'"]], /iets anders dan getallen/);
  weigert([["S", "T", "when(a)", "", "n = 0; n = n + 0.1"]], /alleen met hele getallen/);
  weigert([["S", "T", "when(a)", "", "m = 0.1; n = m + m"]], /alleen met hele getallen/);
  weigert([], /uitgang "z"/, { lees: ["a"], uit: ["z"] });
});

test("er komt geen tekst uit het model in de code", () => {
  const eng = "process.exit(1)//";
  const { js, meldingen } = vertaalNaarJs(machineVan({ b: ["begin"], S: ["toestand", { doe: [`do / ${eng}`] }], [`T*/${eng}`]: ["toestand"] }, [["b", "S", "", "", "kwaad = true"], ["S", `T*/${eng}`, "when(a)", "", eng]]), { lees: ["a"], uit: ["kwaad"] });
  assert.ok(!/process|exit|kwaad|\bS\b/.test(js));
  assert.equal(meldingen.length, 2, "een vrije actie en een do doen niets, met een melding");
});

test("4017 uit het diagram in de live motor: elk monster bit voor bit gelijk aan de ingebouwde", () => {
  const fs = 48000;
  const vertaald = { ...vertaalNaarJs(leesToestandsmachine(teller4017()).machine, PINNEN), schmitt: ["clk"] };
  const gevraagd = PINNEN.uit;
  // 15 V, zoals de stem en de sequencer. Een trage klok (flanken van 0,2 ms) die tussen 0 en 15 V
  // loopt, een die hoog begint, en reset en CKEN erdoorheen.
  for (const klok of ["PULSE(0 15 0.5m 10u 10u 0.5m 1m)", "PULSE(0 15 0.5m 0.2m 0.2m 0.3m 1m)", "PULSE(15 0 0.5m 10u 10u 0.5m 1m)"]) {
    const netlijst = ["teller", chipmodelVoor({ elementType: "ic", data: { waarde: "CD4017" } }).tekst, "Vdd vdd 0 DC 15",
      `Vclk clk 0 ${klok}`, "Vrst rst 0 PULSE(0 15 14.2m 10u 10u 0.6m 100)", "Vinh cken 0 PULSE(0 15 17.2m 10u 10u 3m 100)",
      `XU1 clk cken rst ${gevraagd.join(" ")} vdd 0 CNT4017`, ...gevraagd.map((q) => `R${q} ${q} 0 10k`), ".end", ""].join("\n");
    for (const os of [1, 4]) {
      const reken = (chips) => {
        const kern = maakKern(leidAf(netlijst, { fs: fs * os, uitgangen: gevraagd, ...(chips ? { chips } : {}) }));
        kern.werkpunt();
        const N = Math.round(0.03 * fs * os);
        const rijen = gevraagd.map(() => new Float64Array(N));
        kern.blok(N, rijen);
        return { rijen, s: kern.toestand().digitaal };
      };
      const [ingebouwd, diagram] = [reken(null), reken({ CNT4017: vertaald })];
      assert.notDeepEqual(diagram.s, ingebouwd.s, "het diagram rekent echt mee: het heeft een eigen toestand");
      gevraagd.forEach((q, i) => assert.deepEqual(diagram.rijen[i], ingebouwd.rijen[i], `${q}, ${klok}, ${os}×`));
      assert.ok(new Set(ingebouwd.rijen[5].map((x) => (x > 7.5 ? 1 : 0))).size === 2, "hij telt tot voorbij Q5");
    }
  }
});
