import { test } from "node:test";
import assert from "node:assert/strict";
import { maakWav, zonderGelijkspanning, bedieningenTekst, OPNAME_PIEK } from "./opnameWav.js";

test("opname: een wav met kop, INFO en genormaliseerde monsters", () => {
  const fs = 48000;
  const x = new Float32Array(fs).map((_, i) => 0.5 + 0.01 * Math.sin((2 * Math.PI * 440 * i) / fs));
  const wav = maakWav(x, fs, { naam: "Fuzz", opmerking: "0.50 s P1 op 30%" });
  const dv = new DataView(wav.buffer);
  const tekst = (p) => String.fromCharCode(...wav.slice(p, p + 4));
  assert.equal(tekst(0), "RIFF");
  assert.equal(dv.getUint32(4, true), wav.length - 8);
  assert.equal(tekst(8), "WAVE");
  assert.equal(dv.getUint32(24, true), fs);
  assert.equal(dv.getUint16(34, true), 16);
  const s = new TextDecoder().decode(wav.slice(36, 200));
  assert.ok(s.includes("INAM") && s.includes("Fuzz") && s.includes("ICMT") && s.includes("P1 op 30%"));
  const d = new TextDecoder().decode(wav).indexOf("data");
  const n = dv.getUint32(d + 4, true) / 2;
  assert.equal(n, fs);
  // De gelijkspanning (0,5) is eraf en de piek staat op −1 dBFS.
  let piek = 0, som = 0;
  for (let i = 0; i < fs; i++) piek = Math.max(piek, Math.abs(dv.getInt16(d + 8 + 2 * i, true)));
  for (let i = fs / 2; i < fs; i++) som += dv.getInt16(d + 8 + 2 * i, true);
  assert.ok(Math.abs(piek / 32767 - OPNAME_PIEK) < 0.02, `piek ${piek}`);
  assert.ok(Math.abs(som / (fs / 2)) < 300, `gemiddelde ${som / (fs / 2)}`);
});

test("opname: stilte blijft stil, NaN wordt geen ruis", () => {
  const wav = maakWav(new Float32Array(100).fill(NaN), 48000);
  const dv = new DataView(wav.buffer);
  const d = new TextDecoder().decode(wav).indexOf("data");
  for (let i = 0; i < 100; i++) assert.equal(dv.getInt16(d + 8 + 2 * i, true), 0);
  assert.equal(zonderGelijkspanning(new Float32Array([1, 1, 1]), 48000)[2], 0);
});

test("opname: de bedieningen vanaf het begin van de opname", () => {
  const t = bedieningenTekst([{ t: 1, naam: "P1", stand: { pos: 0.2 } }, { t: 3.5, naam: "P1", stand: { pos: 0.75 } }, { t: 4, naam: "S1", stand: { dicht: true } }], 2);
  assert.equal(t, "1.50 s P1 op 75%; 2.00 s S1 dicht");
});
