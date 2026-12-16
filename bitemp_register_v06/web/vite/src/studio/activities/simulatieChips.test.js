// @ts-check
/** Digitale chips uit hun toestandsdiagram in de live motor (stap 3b, SIMSCH 16-12). */
import test from "node:test";
import assert from "node:assert/strict";
import { chipsVanRun } from "./simulatieChips.js";
import { VOORBEELDEN } from "../../diagramprofielen/schakeling/voorbeelden/schakelingen.js";
import { teller4017, flipflop4013 } from "../../diagramprofielen/schakeling/voorbeelden/toestandsdiagrammen.js";
import { chipmodelVoor } from "../../diagramprofielen/schakeling/chipmodellen.js";
import { simulatieNetlijst } from "../../diagramprofielen/schakeling/simulatie/transient.js";
import { maakLive } from "../../diagramprofielen/schakeling/simulatie/live.js";
import { ijk } from "../../diagramprofielen/schakeling/simulatie/ijken.js";

const REF = { profielId: "statemachine05", diagramId: "gedrag-4017" };
const leeg = async () => null;
const eigen = (projectId, profielId) => (!projectId && profielId === "statemachine05" ? teller4017() : null);

/** De sequencer, met een definitie voor de 4017 die naar het diagram wijst. */
function sequencer(toestandsdiagram = REF) {
  const v = VOORBEELDEN.find((x) => x.id === "sequencer");
  const elements = structuredClone(v.elements);
  const u1 = Object.values(elements).find((e) => e.data?.waarde === "CD4017");
  elements.def4017 = { id: "def4017", naam: "CD4017", elementType: "onderdeeldefinitie", compartimenten: [], data: { toestandsdiagram, schmitt: "clk" } };
  u1.data.definitie = "def4017";
  const p5 = Object.values(elements).find((e) => e.naam === "P5" || e.data?.referentie === "P5").id;
  const netlijst = (stand) => simulatieNetlijst(elements, { duur: 1, stand });
  const n = netlijst();
  const knopen = [...new Set(Object.values(n.knoopVan))].filter((k) => k && k !== "0");
  return { elements, n, knopen, p5, netlijst };
}

test("de sequencer met de 4017 uit het diagram geeft dezelfde tonen, ook na een draai aan het tempo", async () => {
  const s = sequencer();
  const { chips, meldingen } = await chipsVanRun(s.elements, s.n.tekst, { standVan: eigen, laadVolledig: leeg });
  assert.deepEqual(meldingen, []);
  assert.deepEqual(Object.keys(chips), ["CNT4017"]);
  const speel = (c) => {
    const live = maakLive(s.n.tekst, { knopen: s.knopen, stap: 1 / 48000, chips: c });
    const a = live.verder(24000);
    live.wissel(s.netlijst({ [s.p5]: { pos: 0.1 } }).tekst, { glijden: 0.008 });
    return [a, live.verder(24000)];
  };
  assert.deepEqual(speel(chips), speel(undefined));
});

test("de motor rekent echt uit het diagram, ook na een wissel en bij het ijken", async () => {
  const s = sequencer();
  const { chips } = await chipsVanRun(s.elements, s.n.tekst, { standVan: eigen, laadVolledig: leeg });
  // Een chip die nooit telt: dan moet er iets anders uitkomen dan uit de ingebouwde teller.
  const stil = { CNT4017: { ...chips.CNT4017, js: "{ begin(s, inp, uit) { uit.fill(0); }, stap(s, inp, uit) { uit.fill(0); } }" } };
  const q0 = s.n.knoopVan[Object.values(s.elements).find((e) => e.elementType === "pootje" && e.naam === "Q0").id];
  const hoogste = (c) => {
    const live = maakLive(s.n.tekst, { knopen: [q0], stap: 1 / 48000, chips: c });
    live.wissel(s.n.tekst);
    return Math.max(...Object.values(live.verder(4800))[0]);
  };
  assert.ok(hoogste(chips) > 10);
  assert.ok(hoogste(stil) < 1);
  /** @type {any[]} */
  const gezien = [];
  const bespied = { CNT4017: new Proxy(chips.CNT4017, { get: (o, k) => { gezien.push(k); return o[k]; } }) };
  await ijk(() => s.n.tekst, q0, { cv: [0], inloop: 0.001, meetduur: 0.001, chips: bespied });
  assert.ok(gezien.includes("js"));
});

test("een diagram uit een gepinde bibliotheek: eerst alleen de naam, dan één keer volledig ophalen", async () => {
  const s = sequencer({ ...REF, projectId: "bieb" });
  const model = teller4017();
  let volledig = false;
  let keren = 0;
  const standVan = (projectId) => (projectId !== "bieb" ? null : volledig ? model : { elements: {}, diagrams: { "gedrag-4017": { id: "gedrag-4017", naam: "4017", nodes: [] } } });
  const r = await chipsVanRun(s.elements, s.n.tekst, { standVan, laadVolledig: async () => { keren++; volledig = true; } });
  assert.deepEqual([Object.keys(r.chips), r.meldingen, keren], [["CNT4017"], [], 1]);
});

test("niet te vinden of niet op te halen: een melding, en de chip rekent uit zijn gedragsmodel", async () => {
  const s = sequencer({ ...REF, projectId: "bieb" });
  const r = await chipsVanRun(s.elements, s.n.tekst, { standVan: () => null, laadVolledig: async () => { throw new Error("geen verbinding"); } });
  assert.deepEqual(r.chips, {});
  assert.equal(r.meldingen.length, 1);
  assert.equal(r.meldingen[0].onderdeel, "U1");
  maakLive(s.n.tekst, { knopen: s.knopen.slice(0, 2), stap: 1 / 48000, chips: r.chips }).verder(10);
});

test("de 4013: twee helften in één subcircuit, beide uit het diagram", async () => {
  const model = chipmodelVoor({ elementType: "ic", data: { waarde: "CD4013" } }).tekst;
  const { chips } = await chipsVanRun(
    (() => {
      const e = { def: { id: "def", naam: "CD4013", elementType: "onderdeeldefinitie", data: { toestandsdiagram: { ...REF, diagramId: "gedrag-4013" }, schmitt: "clk" } }, U1: { id: "U1", naam: "U1", elementType: "ic", data: { waarde: "CD4013", definitie: "def" } } };
      return e;
    })(),
    `t\nXU1 a b c d e f g h i j k l m n CD4013\n${model}\n.end\n`,
    { standVan: () => flipflop4013(), laadVolledig: leeg },
  );
  assert.deepEqual(Object.keys(chips), ["DFF4013H"]);
});
