// bbd.test.js — de emmertjeslijn en haar klokchip (Schakeling 1.57.0).
// De vertraging die meeloopt met de klok rekent alleen de live motor; ze is hier getoetst tegen een eigen
// berekening. ngspice rekent een vaste vertraging op 40 kHz.
//   node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bbd.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { chipmodelVoor, pootjesBijPinnen } from "./chipmodellen.js";
import { CHIPS, KLOK_TRAGER, BBD_RING, keurChip } from "./simulatie/toestandsmodel/digitaal.js";

const chip = (waarde) => chipmodelVoor({ elementType: "ic", data: { waarde } });
const FS = 48000;
const pin = (m, aan) => m.pinnen.map((p) => aan[p.pin] ?? `nc_${m.naam}_${p.pin}`).join(" ");
const kop = ["proef", ".options rshunt=1e12"];
/** De tijd van de kern als knoop `tt`, om de eigen berekening op dezelfde momenten te doen. */
const TIJD = "Vtt tt 0 PWL(0 0 1e6 1e6)";

async function live(regels, knopen, seconden) {
  const { maakLive } = await import("./simulatie/live.js");
  const kern = maakLive([...kop, ...regels, ".tran 2e-6 1", ".end", ""].join("\n"), { knopen, stap: 1 / FS });
  const u = kern.verder(Math.round(seconden * FS));
  assert.equal(kern.teller().nietGeconvergeerd, 0, "live: elk monster een oplossing");
  return Object.fromEntries(knopen.map((k) => [k, u[`v(${k})`]]));
}
async function ngspice(regels, knopen, seconden, stap = 2e-6) {
  const { Simulation } = await import("eecircuit-engine");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList([...kop, ...regels, `.tran ${stap} ${seconden} 0 ${stap}`, ".end", ""].join("\n"));
  const r = await sim.runSim();
  const tijd = r.data.find((d) => d.name === "time").values;
  return { tijd, ...Object.fromEntries(knopen.map((k) => [k, r.data.find((d) => d.name.toLowerCase() === `v(${k})`).values])) };
}

test("herkenning, het aantal trappen, en de chips van de live kern met de pinnen van hun kern", () => {
  for (const [w, trappen] of [["MN3007", 1024], ["MN3207", 1024], ["MN3005", 4096], ["MN3205", 4096], ["MN3008", 2048], ["MN3004", 512], ["MN3009", 256], ["MN3206", 128], ["V3207", 1024], ["BL3208B", 2048]]) {
    assert.equal(chip(w)?.naam, `EMMERS${trappen}`, w);
  }
  for (const w of ["MN3101", "MN3102", "V3102D"]) assert.equal(chip(w)?.naam, "BBDKLOK", w);
  for (const w of ["MN3001", "MN3010", "MN3011", "MN3003", "MN32070", "MN3100", "SAD1024"]) assert.equal(chip(w), null, w);
  const poorten = (tekst, n) => new RegExp(`^\\.subckt ${n} (.*)$`, "m").exec(tekst)[1].split(" ");
  for (const w of ["MN3007", "MN3005", "MN3102"]) {
    const c = chip(w);
    assert.match(c.tekst, /^[\x20-\x7e\n]*$/);
    assert.deepEqual(poorten(c.tekst, c.naam), c.pinnen.map((p) => p.pin));
  }
  for (const n of [128, 256, 512, 1024, 2048, 4096]) {
    const k = keurChip(`BBD${n}`, CHIPS[`BBD${n}`]);
    assert.deepEqual([...k.lees, ...k.uit, "vdd", "vss"], poorten(chip({ 128: "MN3006", 256: "MN3009", 512: "MN3004", 1024: "MN3007", 2048: "MN3008", 4096: "MN3005" }[n]).tekst, `BBD${n}`));
    assert.equal(k.lengte, 6 + 2 * BBD_RING);
  }
  assert.deepEqual([...CHIPS.KLOKTELLER.lees, ...CHIPS.KLOKTELLER.uit, "vdd", "vss"], poorten(chip("MN3101").tekst, "KLOKTELLER"));
  assert.match(chip("MN3101").tekst, new RegExp(`V = ${KLOK_TRAGER}\\*V\\(hi,lo\\)\\*V\\(q,gnd\\)-${KLOK_TRAGER - 1}\\*V\\(ox1,lo\\)`));
});

test("de pootjes gaan op naam: de MN3005 is anders genummerd dan de MN3007", () => {
  const c = chip("MN3005");
  const namen = (rij) => rij.map((naam, i) => ({ naam, data: { nummer: String(i + 1) } }));
  for (const rij of [["GND", "CP2", "OUT1", "OUT2", "VDD", "CP1", "IN", "VGG"], ["GND", "CP1", "IN", "VGG", "VDD", "CP2", "OUT1", "OUT2"]]) {
    const bij = pootjesBijPinnen(c.pinnen, namen(rij));
    for (const p of c.pinnen) assert.equal(bij.get(p.pin)?.naam, p.pin.toUpperCase());
  }
  const k = chip("MN3102");
  const bij = pootjesBijPinnen(k.pinnen, namen(["VDD", "CP1", "GND", "CP2", "OX3", "OX2", "OX1", "VGG(OUT)"]));
  assert.deepEqual(k.pinnen.map((p) => bij.get(p.pin)?.data.nummer), ["3", "2", "1", "4", "5", "6", "7", "8"]);
});

// De MN3007 op -15 V: signaal op -8 V voorspanning, uitgang (1k) met 100k belast.
const MN3007 = chip("MN3007");
const lijn = (cp) => [MN3007.tekst, "Vd d 0 DC -15", TIJD, cp, `XB ${pin(MN3007, { gnd: "0", cp1: "cp", in: "s", vdd: "d", out1: "u", out2: "w" })} ${MN3007.naam}`, "RL u 0 100k", "RM w 0 100k"];
const DEEL = 100 / 101;

test("vaste klok: 1024 trappen op 40 kHz vertragen 12,8 ms, op 80 kHz de helft", async () => {
  for (const [volt, ms] of [[0.4, 12.8], [0.8, 6.4]]) {
    const u = await live([...lijn(`Vc cp 0 DC ${volt}`), "Vs s 0 SIN(-8 1 300)"], ["u", "w", "tt"], 0.06);
    let fout = 0;
    // De uitgang van een chip geldt een monster later.
    for (let n = Math.round(0.03 * FS); n < u.u.length; ++n) {
      const t = u.tt[n] - ms / 1e3 - 1 / FS;
      fout = Math.max(fout, Math.abs(u.u[n] - DEEL * (-8 + Math.sin(2 * Math.PI * 300 * t))), Math.abs(u.w[n] - u.u[n]));
    }
    assert.ok(fout < 0.002, `${volt} V: grootste verschil ${fout.toFixed(5)} V`);
    // Tot de eerste vertraging om is, staat de uitgang op wat er bij het begin op de ingang stond.
    assert.ok(Math.abs(u.u[100] - DEEL * -8) < 0.05 && u.u[100] === u.u[200], `aan het begin: ${u.u[100]}`);
  }
});

test("een klok die beweegt: de uitkomst is die van een eigen berekening op de fase van de klok", async () => {
  // De klok loopt in 60 ms van 40 naar 80 kHz en weer terug; een toon van 440 Hz.
  const u = await live([...lijn("Vc cp 0 PWL(0 0.4 40m 0.4 100m 0.8 160m 0.4)"), "Vs s 0 SIN(-8 1 440)"], ["u", "s", "cp", "tt"], 0.2);
  // Eigen berekening: de fase (getelde klokperioden) per monster, met de afvlakking van 3 ms, en dan voor elk
  // monster terugzoeken wanneer de fase 512 lager was (lineair ertussen).
  const N = u.tt.length, fase = new Float64Array(N), x = u.s;
  let f = Math.abs(u.cp[0]) * 1e5;
  for (let n = 1; n < N; ++n) {
    const dt = u.tt[n] - u.tt[n - 1];
    f += (Math.abs(u.cp[n]) * 1e5 - f) * Math.min(1, dt / 0.003);
    fase[n] = fase[n - 1] + f * dt;
  }
  let fout = 0, j = 0, smal = Infinity, breed = 0;
  for (let n = 1; n < N - 1; ++n) {
    const doel = fase[n] - 512;
    // De chip begint zijn ring een monster na het begin: vanaf daar is er iets terug te vinden.
    if (doel < fase[2]) continue;
    while (fase[j + 1] <= doel) ++j;
    const y = x[j] + (x[j + 1] - x[j]) * (doel - fase[j]) / (fase[j + 1] - fase[j]);
    fout = Math.max(fout, Math.abs(u.u[n + 1] - DEEL * y));
    const vertraging = u.tt[n] - (u.tt[j] + (u.tt[j + 1] - u.tt[j]) * (doel - fase[j]) / (fase[j + 1] - fase[j]));
    smal = Math.min(smal, vertraging); breed = Math.max(breed, vertraging);
  }
  assert.ok(fout < 1e-6, `grootste verschil met de eigen berekening: ${fout} V`);
  // En de berekening zelf klopt met de chip: de vertraging loopt van 12,8 ms naar ongeveer de helft.
  assert.ok(Math.abs(breed - 0.0128) < 1e-4 && smal > 0.0064 && smal < 0.0075, `vertraging van ${(breed * 1e3).toFixed(2)} naar ${(smal * 1e3).toFixed(2)} ms`);
});

test("buiten het rechte deel wordt het signaal afgekapt: P-kanaal op -15 V en N-kanaal op 5 V", async () => {
  const p = await live([...lijn("Vc cp 0 DC 0.8"), "Vs s 0 SIN(-9 5 300)"], ["u"], 0.03);
  const tail = (y) => Array.from(y).slice(Math.round(0.015 * FS));
  assert.ok(Math.abs(Math.max(...tail(p.u)) - DEEL * -6) < 1e-3 && Math.abs(Math.min(...tail(p.u)) - DEEL * -12) < 1e-3, `-15 V: ${Math.min(...tail(p.u)).toFixed(3)} tot ${Math.max(...tail(p.u)).toFixed(3)}`);
  const m = chip("MN3207");
  const n = await live([m.tekst, "Vd d 0 DC 5", "Vc cp 0 DC 0.8", "Vs s 0 SIN(3 2 300)", `XB ${pin(m, { gnd: "0", cp1: "cp", in: "s", vdd: "d", out1: "u" })} ${m.naam}`, "RL u 0 100k"], ["u"], 0.03);
  assert.ok(Math.abs(Math.max(...tail(n.u)) - DEEL * 4) < 1e-3 && Math.abs(Math.min(...tail(n.u)) - DEEL * 2) < 1e-3, `5 V: ${Math.min(...tail(n.u)).toFixed(3)} tot ${Math.max(...tail(n.u)).toFixed(3)}`);
});

test("ngspice: een vaste vertraging op 40 kHz, wat er ook op CP1 staat", async () => {
  // Een sprong van -9 naar -7 V op 5 ms komt 12,8 ms later aan, ook met 0,8 V op de klok.
  const r = await ngspice([...lijn("Vc cp 0 DC 0.8"), "Vs s 0 PWL(0 -9 5m -9 5.01m -7)"], ["u"], 0.025, 1e-5);
  const op = (ms) => r.u[r.tijd.findIndex((t) => t >= ms / 1e3)];
  assert.ok(Math.abs(op(17) - DEEL * -9) < 0.01, `voor de sprong: ${op(17)}`);
  assert.ok(Math.abs(op(18.5) - DEEL * -7) < 0.01, `na de sprong: ${op(18.5)}`);
});

// De klokchip MN3102 op 5 V, zoals het voorbeeld in de datasheet: R van OX2 en C van OX3 naar OX1.
const KLOK = chip("MN3102");
const klok = (r, c, voeding = 5, extra = []) => [KLOK.tekst, `Vp p 0 DC ${voeding}`, `XK ${pin(KLOK, { gnd: "0", cp1: "cp", cp2: "cq", vdd: "p", ox3: "o3", ox2: "o2", ox1: "x", vgg: "g" })} ${KLOK.naam}`,
  `R2 o2 x ${r}`, `C1 o3 x ${c}`, "Rc cp 0 1Meg", "Rq cq 0 1Meg", "Rg g 0 1Meg", ...extra];
const laatste = (y) => y[y.length - 1];

test("klokchip: de frequentie komt uit R en C op het schema, en staat stil", async () => {
  const a = await live(klok("100k", "100p"), ["cp", "cq", "x", "g"], 0.4);
  const khz = laatste(a.cp) * 100;
  // Datasheet MN3102, voorbeeld 2 (100 pF): 3,2 kHz bij 1 MΩ tot 260 kHz bij 5 kΩ; bij 100 kΩ dus 32 kHz.
  assert.ok(khz > 29 && khz < 33, `100k en 100p: ${khz.toFixed(2)} kHz`);
  assert.equal(laatste(a.cq), laatste(a.cp), "CP1 en CP2 geven dezelfde spanning");
  const stuk = Array.from(a.cp).slice(Math.round(0.2 * FS));
  assert.ok((Math.max(...stuk) - Math.min(...stuk)) / laatste(a.cp) < 0.002, `de klok wiebelt niet: ${Math.min(...stuk)} tot ${Math.max(...stuk)}`);
  // De ingang zwaait tot een diode voorbij de voeding; VGG is 14/15 van VDD.
  const x = Array.from(a.x).slice(Math.round(0.2 * FS));
  assert.ok(Math.max(...x) > 5.5 && Math.max(...x) < 5.9 && Math.min(...x) < -0.5 && Math.min(...x) > -0.9, `OX1 van ${Math.min(...x).toFixed(2)} tot ${Math.max(...x).toFixed(2)} V`);
  assert.ok(Math.abs(laatste(a.g) - (5 * 14) / 15) < 0.01);
  // Twee keer zo veel weerstand of capaciteit: de helft.
  const [b, c] = await Promise.all([live(klok("200k", "100p"), ["cp"], 0.4), live(klok("100k", "200p"), ["cp"], 0.4)]);
  for (const [wat, y] of [["200k", b], ["200p", c]]) assert.ok(Math.abs((laatste(y.cp) * 100) / khz - 0.5) < 0.02, `${wat}: ${(laatste(y.cp) * 100).toFixed(2)} kHz`);
});

test("klokchip MN3101 op -15 V met 22k voor de ingang; een stroom in het knooppunt verzet de klok", async () => {
  const m = chip("MN3101");
  const net = (extra = []) => [m.tekst, "Vd d 0 DC -15", `XK ${pin(m, { gnd: "0", cp1: "cp", vdd: "d", ox3: "o3", ox2: "o2", ox1: "i", vgg: "g" })} ${m.naam}`,
    "R1 i x 22k", "R2 o2 x 100k", "C1 o3 x 100p", "Rc cp 0 1Meg", ...extra];
  const a = await live(net(), ["cp", "g"], 0.4);
  // Datasheet MN3101, voorbeeld 2: 2,6 kHz bij 1 MΩ tot 220 kHz bij 5 kΩ; bij 100 kΩ dus 26 kHz.
  // Het model komt hoger uit (33 kHz): de drempels en de vertraging van de echte chip zitten er niet in.
  assert.ok(laatste(a.cp) * 100 > 24 && laatste(a.cp) * 100 < 35, `${(laatste(a.cp) * 100).toFixed(2)} kHz`);
  assert.ok(Math.abs(laatste(a.g) - -14) < 0.01);
  // Een tweede weerstand naast R2 (samen 50k): twee keer zo snel.
  const b = await live(net(["R3 o2 x 100k"]), ["cp"], 0.4);
  assert.ok(Math.abs(laatste(b.cp) / laatste(a.cp) - 2) < 0.15, `met 50k: ${(laatste(b.cp) * 100).toFixed(2)} kHz`);
});

test("samen: de klokchip stuurt de emmertjeslijn, en ngspice rekent de oscillator ook", async () => {
  const m = chip("MN3207");
  const regels = [...klok("100k", "100p"), m.tekst, TIJD, "Vs s 0 SIN(3 0.5 300)", `XB ${pin(m, { gnd: "0", cp1: "cp", in: "s", vgg: "g", vdd: "p", out1: "u" })} ${m.naam}`, "RL u 0 100k"];
  const u = await live(regels, ["u", "cp", "tt"], 0.5);
  const f = laatste(u.cp) * 1e5, vertraging = 1024 / (2 * f);
  let fout = 0;
  for (let n = Math.round(0.4 * FS); n < u.u.length; ++n) fout = Math.max(fout, Math.abs(u.u[n] - DEEL * (3 + 0.5 * Math.sin(2 * Math.PI * 300 * (u.tt[n] - vertraging - 1 / FS)))));
  assert.ok(fout < 0.003, `vertraging ${(vertraging * 1e3).toFixed(2)} ms: grootste verschil ${fout.toFixed(5)} V`);
  // ngspice: de oscillator slaat om (1024 keer te traag: 16 ms per periode) en de klok is altijd 0,4 V.
  const r = await ngspice(klok("100k", "100p"), ["x", "cp"], 0.05, 1e-5);
  assert.ok(Math.abs(laatste(r.cp) - 0.4) < 1e-3, `ngspice CP1: ${laatste(r.cp)}`);
  const x = Array.from(r.x).filter((_, i) => r.tijd[i] > 0.01);
  assert.ok(Math.max(...x) > 5.5 && Math.min(...x) < -0.5, `ngspice OX1 van ${Math.min(...x).toFixed(2)} tot ${Math.max(...x).toFixed(2)} V`);
});
