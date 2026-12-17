// opVlak.test.js — staat een tekst van een symbool op een gevuld vlak, en welke kleur krijgt hij?
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/opVlak.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { staatOpVlak, veelhoeken } from "./opVlak.js";
import { kleurenVoor } from "../../diagramcore/tekenaar/voorkomen.js";
import { tekenbareVorm } from "../../diagramcore/types/shapeType.js";
import "./vormen.js";

const DOOS = [{ d: "M 20 0 H 100 V 80 H 20 Z", vul: "vlak" }];

test("op het vlak of ernaast: het midden van de tekst telt, met anker en richting", () => {
  assert.equal(staatOpVlak(DOOS, { x: 24, y: 20 }, "CLK1"), true);
  assert.equal(staatOpVlak(DOOS, { x: 96, y: 20, anker: "end" }, "Q1"), true);
  assert.equal(staatOpVlak(DOOS, { x: 10, y: 16, anker: "middle" }, "3"), false);
  assert.equal(staatOpVlak(DOOS, { x: 60, y: -8, anker: "middle" }, "U1"), false);
  assert.equal(staatOpVlak(DOOS, { x: 60, y: 76, staand: true }, "VSS"), true);
  assert.equal(staatOpVlak(DOOS, { x: 60, y: -4, staand: true }, "VSS"), false);
  assert.equal(staatOpVlak([{ ...DOOS[0], vul: "geen" }], { x: 24, y: 20 }, "CLK1"), false, "een open symbool");
  assert.equal(staatOpVlak(undefined, { x: 24, y: 20 }, "CLK1"), false);
});

test("driehoek, cirkel en boog", () => {
  const opamp = [{ d: "M 20 0 L 20 60 L 70 30 Z", vul: "vlak" }];
  assert.equal(staatOpVlak(opamp, { x: 35, y: 30, anker: "middle" }, "A"), true);
  assert.equal(staatOpVlak(opamp, { x: 65, y: 5, anker: "middle" }, "A"), false, "naast de schuine kant");
  const cirkel = [{ d: "M 0 10 a 10 10 0 1 0 20 0 a 10 10 0 1 0 -20 0", vul: "vlak" }];
  assert.equal(staatOpVlak(cirkel, { x: 10, y: 3, anker: "middle" }, "M"), true);
  assert.equal(staatOpVlak(cirkel, { x: 10, y: 17, anker: "middle" }, "M"), true);
  assert.equal(staatOpVlak(cirkel, { x: 1, y: 1, anker: "middle" }, "M"), false);
  // Een halve cirkel naar rechts (met de klok mee van boven naar onder).
  const [boog] = veelhoeken("M 0 0 A 10 10 0 0 1 0 20");
  assert.ok(Math.abs(Math.max(...boog.map((p) => p[0])) - 10) < 0.2, JSON.stringify(boog));
  assert.ok(Math.min(...boog.map((p) => p[0])) > -0.01);
});

const basis = { surface: "var(--diagram-surface, #ffffff)", border: "#000000", text: "var(--diagram-text, #1e293b)", muted: "#64748b", accent: "#000000" };
const OP_CANVAS = `var(--diagram-canvastekst, ${basis.text})`;
const kleurVan = (boom, t) => {
  const zoek = (k) => (k?.kinderen || []).flatMap((c) => (typeof c === "object" ? [c, ...zoek(c)] : []));
  const el = zoek(boom).find((k) => JSON.stringify(k.kinderen) === JSON.stringify([t]));
  return el?.attrs.fill;
};

test("de pinnaam in een chip heeft de gewone tekstkleur, de naam ernaast die van het canvas", () => {
  const symbool = { w: 120, h: 80, paden: DOOS, teksten: [{ x: 60, y: -8, anker: "middle", rol: "naam" }, { x: 60, y: 40, anker: "middle", rol: "waarde" }, { x: 24, y: 20, rol: "pen", tekst: "CLK1" }, { x: 10, y: 16, anker: "middle", rol: "nummer", tekst: "3" }] };
  const element = { id: "u", naam: "U1", data: { waarde: "CD4013", symbool } };
  const teken = (stijl) => tekenbareVorm("sch-onderdeel").renderer.omtrek({ element, maat: { w: 120, h: 80 }, elementType: { id: "ic" }, thema: kleurenVoor(basis, stijl, { inktOpCanvas: true }) });
  const boom = teken({});
  assert.equal(kleurVan(boom, "U1"), OP_CANVAS);
  assert.equal(kleurVan(boom, "CLK1"), basis.text);
  assert.equal(kleurVan(boom, "CD4013"), basis.text, "de waarde staat in de chip");
  assert.equal(kleurVan(boom, "3"), basis.muted);
  // Een eigen kleur: op het vlak contrasteert de tekst met die kleur.
  assert.equal(kleurVan(teken({ kleur: "#111827" }), "CLK1"), "#ffffff");
});
