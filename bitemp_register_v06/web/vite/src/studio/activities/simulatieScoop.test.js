import { test } from "node:test";
import assert from "node:assert/strict";
import { bereikTekst, eigenBereik, gemiddelde, TIJD_DIV, tijdTekst, VOLT_DIV, voltTekst, volgendeDiv } from "./simulatieScoop.js";

test("scoopschaal: stappen van 1-2-5 met een leesbare eenheid", () => {
  assert.deepEqual(TIJD_DIV.map(tijdTekst), ["100 µs", "200 µs", "500 µs", "1 ms", "2 ms", "5 ms", "10 ms", "20 ms", "50 ms", "100 ms", "200 ms", "500 ms", "1 s"]);
  assert.deepEqual(VOLT_DIV.map(voltTekst), ["10 mV", "20 mV", "50 mV", "100 mV", "200 mV", "500 mV", "1 V", "2 V", "5 V", "10 V", "20 V", "50 V", "100 V"]);
});

test("scoopschaal: stappen, niet voorbij het eind, en vanuit automatisch bij wat er in beeld staat", () => {
  assert.equal(volgendeDiv(VOLT_DIV, 1, 1), 2);
  assert.equal(volgendeDiv(VOLT_DIV, 1, -1), 0.5);
  assert.equal(volgendeDiv(VOLT_DIV, 10, 1), 20);
  assert.equal(volgendeDiv(VOLT_DIV, 100, 1), 100);
  assert.equal(volgendeDiv(VOLT_DIV, 0.01, -1), 0.01);
  assert.equal(volgendeDiv(TIJD_DIV, 0, 1, 0.00136), 1e-3);
  assert.equal(volgendeDiv(TIJD_DIV, 0, -1, 0.3), 0.2);
});

test("scoopschaal: AC haalt het gemiddelde van het zichtbare stuk eraf", () => {
  assert.equal(gemiddelde([100, 4, 6, 100], 1, 2), 5);
  assert.equal(gemiddelde([NaN, 4], 0, 5), 4);
  assert.equal(gemiddelde([], 0, 0), 0);
});

test("eigen schaal: door nul is de schaal rond nul, aan één kant de eigen zwaai, en nooit kleiner dan 1 mV", () => {
  assert.deepEqual(eigenBereik(-0.02, 0.1), { min: -0.1, max: 0.1 });
  assert.deepEqual(eigenBereik(249, 251), { min: 249, max: 251 });
  const stil = eigenBereik(3, 3);
  assert.ok(Math.abs(stil.max - stil.min - 1e-3) < 1e-12 && Math.abs((stil.min + stil.max) / 2 - 3) < 1e-12);
  assert.deepEqual(eigenBereik(Infinity, -Infinity), { min: -0.5, max: 0.5 });
});

test("eigen schaal: het bereik in woorden", () => {
  assert.equal(bereikTekst(-0.1, 0.1), "±100 mV");
  assert.equal(bereikTekst(-48.6, 48.6), "±48,6 V");
  assert.equal(bereikTekst(249, 251), "249 V … 251 V");
  assert.equal(bereikTekst(-12, -0.5), "−12 V … −500 mV");
  assert.equal(bereikTekst(-0.5, 0.5, ""), "±0,5");
});
