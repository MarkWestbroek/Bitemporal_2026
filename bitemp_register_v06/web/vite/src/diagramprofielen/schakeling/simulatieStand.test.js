// simulatieStand.test.js — de regel "simulatie" bij een onderdeel: waaruit het rekent, en of dat live kan.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/simulatieStand.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../diagramcore/types/erfenis.js";
import { schakelingDiagramType } from "./descriptor.js";
import { simulatieStand } from "./simulatieStand.js";
import { VOORBEELDEN } from "./voorbeelden/schakelingen.js";

const stand = (vb, ref, wijzig) => {
  const { elements } = structuredClone({ elements: VOORBEELDEN.find((v) => v.id === vb).elements });
  const e = Object.values(elements).find((x) => x.naam === ref && x.elementType !== "pootje");
  wijzig?.(e, elements);
  return simulatieStand(e, elements);
};

test("de regel noemt het model: uit een definitie, ingebouwd, standaard, of geen", () => {
  assert.equal(stand("triodetrap", "V1").waarde, "model uit definitie ECC83 · nauwkeurig en live");
  assert.match(stand("sequencer", "U1").waarde, /^ingebouwd model CNT4017 · nauwkeurig en live$/);
  assert.equal(stand("triodetrap", "R1").waarde, "standaardmodel · nauwkeurig en live");
  const buis = stand("eindtrap-el34", "V1");
  assert.equal(buis.waarde, "doet niet mee");
  assert.match(buis.uitleg, /geen simulatiemodel \(EL34\)/);
  assert.equal(stand("triodetrap", "IN"), null, "een aansluitpunt heeft geen regel");
});

test("een model dat de live motor niet kent: alleen nauwkeurig, met de reden", () => {
  const s = stand("triodetrap", "V1", (e, els) => { els[e.data.definitie.elementId].data.simModel = ".subckt ECC83 A G K\nB1 A K I=atan2(V(G,K),1)\nR1 A G 1k\n.ends ECC83"; });
  assert.equal(s.waarde, "model uit definitie ECC83 · alleen nauwkeurig");
  assert.match(s.uitleg, /^live niet: /);
});

test("los pootje of niet: de regel gaat over het model; een kaal id werkt ook", () => {
  const s = stand("triodetrap", "V1", (e, els) => {
    e.data.definitie = e.data.definitie.elementId;
    for (const d of Object.values(els)) if (d.elementType === "draad") delete els[d.id];
  });
  assert.equal(s.live, true);
});

test("elke soort onderdeel heeft de regel, via de hook van het profiel", () => {
  const dt = kopieVoorNormalisatie(schakelingDiagramType);
  normaliseerErfenis(dt);
  const { elements } = VOORBEELDEN.find((v) => v.id === "triodetrap");
  const v1 = elements["vb:triodetrap:V1"];
  const [regel] = dt.elementTypes.find((t) => t.id === "buis").hooks.afgeleideEigenschappen(v1, { elements });
  assert.equal(regel.key, "simulatie");
  assert.match(regel.waarde, /ECC83/);
});

test("een definitie met alleen een model geeft geen advies om pootjes bij te werken", async () => {
  const { controleerOnderdeelTegenDefinitie } = await import("./bibliotheek/bijwerken.js");
  const { elements } = VOORBEELDEN.find((v) => v.id === "triodetrap");
  assert.deepEqual(controleerOnderdeelTegenDefinitie(elements["vb:triodetrap:V1"], { elements }), []);
});
