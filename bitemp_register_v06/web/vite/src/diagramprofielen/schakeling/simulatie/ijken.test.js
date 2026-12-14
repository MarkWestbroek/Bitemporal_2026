import test from "node:test";
import assert from "node:assert/strict";
import { meetFrequentie, ijkTabel, cvVoorNoot, afwijking, ijk } from "./ijken.js";
import { VOORBEELDEN } from "../voorbeelden/schakelingen.js";
import { simulatieNetlijst } from "./transient.js";

const cent = (a, b) => 1200 * Math.log2(a / b);

test("ijken: frequentie van een sinus en van een blok met ruis", () => {
  const fs = 48000;
  const sin = Array.from({ length: fs / 10 }, (_, i) => Math.sin((2 * Math.PI * 261.63 * i) / fs));
  assert.ok(Math.abs(cent(meetFrequentie(sin, fs), 261.63)) < 1);
  let s = 1;
  const ruis = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4;
  const blok = Array.from({ length: fs / 10 }, (_, i) => (Math.sin((2 * Math.PI * 1000 * i) / fs) >= 0 ? 5 : -5) + ruis());
  assert.ok(Math.abs(cent(meetFrequentie(blok, fs), 1000)) < 2);
  assert.equal(meetFrequentie(new Array(100).fill(1), fs), null);
});

test("ijken: de tabel keert om, ook buiten de meetpunten", () => {
  // Een oscillator met een te kleine schaal (0,95 octaaf per volt) en 200 Hz op 0 V.
  const f = (cv) => 200 * 2 ** (0.95 * cv);
  const tabel = ijkTabel([-2, -1, 0, 1, 2, 3].map((cv) => ({ cv, f: f(cv) })).concat([{ cv: 4, f: null }]));
  assert.equal(tabel.length, 6);
  for (const noot of [24, 48, 60, 69, 81, 100]) {
    const hz = 440 * 2 ** ((noot - 69) / 12);
    assert.ok(Math.abs(cent(f(cvVoorNoot(tabel, noot)), hz)) < 0.5, `noot ${noot}`);
  }
  // Tussen de punten glad (geen rechte stukken): ook op een halve volt exact bij deze kromme.
  assert.ok(Math.abs(cvVoorNoot(tabel, 66) - 6 / 12 / 0.95 + (Math.log2(200 / 261.6256) / 0.95)) < 0.01);
  // Ongeijkt (geen tabel): 1 V/oct, C4 = 0 V.
  assert.equal(cvVoorNoot([], 72), 1);
  assert.deepEqual(afwijking(tabel).map((a) => a.cent), [120, 60, 0, -60, -120, -180]);
});

test("ijken: een punt waar de oscillator niet hoger gaat valt weg", () => {
  const tabel = ijkTabel([{ cv: 0, f: 100 }, { cv: 1, f: 200 }, { cv: 2, f: 190 }, { cv: 3, f: 800 }]);
  assert.deepEqual(tabel.map((m) => m.cv), [0, 1, 3]);
});

test("ijken: de stem na het ijken binnen 3 cent", async () => {
  const v = VOORBEELDEN.find((x) => x.id === "stem");
  const n = simulatieNetlijst(v.elements, { duur: 1 });
  const k = (x) => n.knoopVan[`vb:stem:${x}`];
  const voor = (cv) => n.tekst.replace(/^\.save/m, `VGATE ${k("GATE.1")} 0 DC 15\nVCV ${k("CV.1")} 0 DC ${cv}\n.save`);
  // Op 48 kHz: sinds het omklapmoment tussen twee monsters (CC-SPICE, eb5fd585) verspringt de
  // toon niet meer in hele monsters (plan Live simulatie §8.23).
  const os = 1;
  const tabel = ijkTabel(await ijk(voor, "SQV", { cv: [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3], overbemonster: os }));
  assert.equal(tabel.length, 11);
  // Ongeijkt is hij vals (14-12: octaven 1,89 tot 2,01): meer dan 20 cent ergens.
  assert.ok(afwijking(tabel).some((a) => Math.abs(a.cent) > 20), JSON.stringify(afwijking(tabel)));
  // Geijkt: speel noten tussen de meetpunten en meet opnieuw.
  for (const noot of [43, 57, 64, 76, 91]) {
    const [m] = await ijk(voor, "SQV", { cv: [cvVoorNoot(tabel, noot)], overbemonster: os });
    const hz = 440 * 2 ** ((noot - 69) / 12);
    assert.ok(Math.abs(cent(m.f, hz)) < 3, `noot ${noot}: ${m.f} Hz tegen ${hz.toFixed(1)} Hz`);
  }
});
