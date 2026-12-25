import test from "node:test";
import assert from "node:assert/strict";
import { Gelijkmaker } from "./gelijkmaker.js";

const FS = 48000;
/** Een sinus van `ampl` op een gelijkspanning, door de gelijkmaker; geeft de top van de laatste 0,1 s. */
function top(maker, ampl, { dc = 0, seconden = 1.5, f = 440 } = {}) {
  let t = 0, hoogste = 0;
  const blokken = Math.ceil((seconden * FS) / 128);
  for (let b = 0; b < blokken; b++) {
    const buf = new Float32Array(128);
    for (let i = 0; i < 128; i++, t++) buf[i] = dc + ampl * Math.sin((2 * Math.PI * f * t) / FS);
    maker.doe(buf, 128, FS);
    if (b >= blokken - 38) for (const x of buf) hoogste = Math.max(hoogste, Math.abs(x));
  }
  return hoogste;
}

test("gelijkmaker: uit laat het blok zoals het is", () => {
  const m = new Gelijkmaker();
  const buf = Float32Array.from([0.1, -0.2, 0.3]);
  m.doe(buf, 3, FS);
  assert.deepEqual(Array.from(buf), [0.1, -0.2, 0.3].map(Math.fround));
});

test("gelijkmaker: zwak en sterk komen op hetzelfde niveau uit", () => {
  for (const ampl of [0.002, 0.05, 1, 20]) {
    const m = new Gelijkmaker();
    m.zet(true);
    const t = top(m, ampl);
    assert.ok(t > 0.9 && t < 1.12, `ampl ${ampl}: top ${t}`);
  }
});

test("gelijkmaker: de gelijkspanning gaat eraf, ook een grote", () => {
  const m = new Gelijkmaker();
  m.zet(true);
  const t = top(m, 0.1, { dc: 50 });
  assert.ok(t > 0.9 && t < 1.12, `top ${t}`);
});

test("gelijkmaker: stilte blijft stilte en niets wordt meer dan duizend keer versterkt", () => {
  const m = new Gelijkmaker();
  m.zet(true);
  assert.equal(top(m, 0), 0);
  const zwak = top(new Gelijkmaker(), 0); // uit
  assert.equal(zwak, 0);
  const n = new Gelijkmaker();
  n.zet(true);
  const t = top(n, 1e-5);
  assert.ok(t <= 1e-5 * 1000 * 1.01, `top ${t}`);
});

test("gelijkmaker: een plotselinge sprong in sterkte blijft binnen de perken en zakt terug naar het doel", () => {
  const m = new Gelijkmaker();
  m.zet(true);
  top(m, 0.01);
  let t = 0, piek = 0;
  for (let b = 0; b < 400; b++) {
    const buf = new Float32Array(128);
    for (let i = 0; i < 128; i++, t++) buf[i] = 5 * Math.sin((2 * Math.PI * 440 * t) / FS);
    m.doe(buf, 128, FS);
    if (b > 20) for (const x of buf) piek = Math.max(piek, Math.abs(x));
  }
  assert.ok(piek < 1.2, `piek na 50 ms ${piek}`);
});

test("gelijkmaker: de klasse is uit haar eigen tekst opnieuw te maken (zo gaat ze de audiodraad in)", () => {
  const K = new Function(`return (${Gelijkmaker.toString()});`)();
  const m = new K();
  m.zet(true);
  const t = top(m, 0.05);
  assert.ok(t > 0.9 && t < 1.12);
});
