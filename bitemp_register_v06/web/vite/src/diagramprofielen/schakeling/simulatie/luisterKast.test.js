import test from "node:test";
import assert from "node:assert/strict";
import { KAST_FILTERS, kastRespons } from "./luisterKast.js";

test("kast: weinig onder de 70 Hz, een bult bij de conusresonantie, een piek rond 2,6 kHz en daarboven snel niets", () => {
  assert.ok(kastRespons(30) < -12, `30 Hz: ${kastRespons(30)}`);
  assert.ok(kastRespons(110) > 2 && kastRespons(110) < 8, `110 Hz: ${kastRespons(110)}`);
  assert.ok(Math.abs(kastRespons(1000)) < 3, `1 kHz: ${kastRespons(1000)}`);
  assert.ok(kastRespons(2600) > 3 && kastRespons(2600) < 8, `2,6 kHz: ${kastRespons(2600)}`);
  assert.ok(kastRespons(10000) < -20, `10 kHz: ${kastRespons(10000)}`);
  // Het dal in het midden ligt lager dan de bult en de piek.
  assert.ok(kastRespons(450) < kastRespons(110) && kastRespons(450) < kastRespons(2600));
});

test("kast: een filter zonder werking laat alles door, en een laagdoorlaat zit bij zijn frequentie op zijn Q (in dB, zoals de browser)", () => {
  assert.ok(Math.abs(kastRespons(1000, 48000, [{ type: "peaking", f: 500, Q: 1, gain: 0 }])) < 1e-9);
  assert.ok(Math.abs(kastRespons(1000, 48000, [{ type: "lowpass", f: 1000, Q: -3.01 }]) + 3.01) < 0.05);
  assert.ok(Math.abs(kastRespons(1000, 48000, [{ type: "highpass", f: 1000, Q: 3 }]) - 3) < 0.05);
  assert.ok(kastRespons(100, 48000, [{ type: "lowpass", f: 1000, Q: 0 }]) > -0.1);
  assert.equal(KAST_FILTERS.length, 6);
});
