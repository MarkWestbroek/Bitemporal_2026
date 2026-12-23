// Tests voor de bibliotheek van simulatieweergaven (notitie "Simulatieweergaven" §3–4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { SOORTEN, soortInfo, standaardWeergave, standaardMeter, weergaveVoor, ledHelderheid, ledKleurUitWaarde, formatteerMeting, meterWijzer, meterSchaal, effectieveWaarde, displayTekst, METER_HALVE_SLAG } from "./weergaven.js";
import { vanTaper, naarTaper, effectieveTaper, wielStap, sleepwegPx, draaiStap } from "./taper.js";

test("acht soorten, elk toont of bedient", () => {
  assert.deepEqual(SOORTEN.map((s) => s.soort), ["led", "display", "meter", "knob", "slider", "toggle", "switch", "button"]);
  for (const s of SOORTEN) assert.ok(s.rol === "toont" || s.rol === "bedient", s.soort);
  assert.equal(soortInfo("meter")?.rol, "toont");
  assert.equal(soortInfo("bestaat-niet"), null);
});

test("standaardweergave op elementtype: led, schakelaar, potmeter; de rest niets", () => {
  assert.deepEqual(standaardWeergave({ elementType: "led", naam: "D1", data: { waarde: "rood" } }), { soort: "led", kleur: "#ef4444", vol: 0.005, label: "D1" });
  assert.equal(standaardWeergave({ elementType: "led", data: { waarde: "LED" } })?.kleur, "#fbbf24");
  assert.equal(standaardWeergave({ elementType: "schakelaar", naam: "SW1" })?.soort, "toggle");
  assert.deepEqual(standaardWeergave({ elementType: "potmeter", naam: "RV1" }), { soort: "knob", min: 0, max: 1, taper: "lin", label: "RV1" });
  assert.equal(standaardWeergave({ elementType: "weerstand" }), null);
  assert.equal(standaardWeergave(null), null);
  assert.deepEqual(standaardMeter(), { soort: "meter", stijl: "digitaal", eenheid: "V" });
});

test("een concreet onderdeel brengt zijn eigen weergave mee", () => {
  const display = { elementType: "ic", data: { simWeergave: { soort: "display", cijfers: 4, stijl: "led" } } };
  assert.deepEqual(standaardWeergave(display), { soort: "display", cijfers: 4, stijl: "led" });
  // Een onbekende soort telt niet: dan de gewone standaard.
  assert.equal(standaardWeergave({ elementType: "led", data: { simWeergave: { soort: "hologram" } } })?.soort, "led");
});

test("weergaveVoor: de opstelling vult aan of vervangt", () => {
  const rv1 = { id: "rv1", elementType: "potmeter", naam: "RV1" };
  assert.equal(weergaveVoor(rv1, null)?.soort, "knob");
  // Zelfde soort: aanvullen.
  assert.deepEqual(weergaveVoor(rv1, { koppelingen: [{ onderdeel: "rv1", weergave: { maat: "large" } }] }), { soort: "knob", min: 0, max: 1, taper: "lin", label: "RV1", maat: "large" });
  // Andere soort: vervangen.
  assert.deepEqual(weergaveVoor(rv1, { koppelingen: [{ onderdeel: "rv1", weergave: { soort: "slider", richting: "h" } }] }), { soort: "slider", richting: "h" });
  // Onbekende soort: de standaard blijft.
  assert.equal(weergaveVoor(rv1, { koppelingen: [{ onderdeel: "rv1", weergave: { soort: "hologram" } }] })?.soort, "knob");
  // Een koppeling voor een ander onderdeel doet niets.
  assert.equal(weergaveVoor(rv1, { koppelingen: [{ onderdeel: "x", weergave: { soort: "slider" } }] })?.soort, "knob");
});

test("led: helderheid naar de stroom, geklemd", () => {
  assert.equal(ledHelderheid(0.0025), 0.5);
  assert.equal(ledHelderheid(0.02), 1);
  assert.equal(ledHelderheid(-0.001), 0);
  assert.equal(ledHelderheid(NaN), 0);
  assert.equal(ledHelderheid(0.01, 0.02), 0.5);
  assert.equal(ledKleurUitWaarde("groen"), "#22c55e");
});

test("meting met voorvoegsel en drie cijfers", () => {
  assert.equal(formatteerMeting(8.517), "8.52 V");
  assert.equal(formatteerMeting(0.0052, "A"), "5.20 mA");
  assert.equal(formatteerMeting(-7.71), "-7.71 V");
  assert.equal(formatteerMeting(12.34), "12.3 V");
  assert.equal(formatteerMeting(230), "230 V");
  assert.equal(formatteerMeting(1500), "1.50 kV");
  assert.equal(formatteerMeting(3.3e-6, "A"), "3.30 µA");
  assert.equal(formatteerMeting(0), "0.00 V");
  assert.equal(formatteerMeting(null), "– V");
});

test("analoge meter: wijzer van −50° tot +50°, buiten de schaal tegen de aanslag", () => {
  assert.deepEqual(meterWijzer(0, -10, 10), { hoek: 0, buiten: false });
  assert.deepEqual(meterWijzer(10, -10, 10), { hoek: METER_HALVE_SLAG, buiten: false });
  assert.deepEqual(meterWijzer(-20, -10, 10), { hoek: -METER_HALVE_SLAG, buiten: true });
  assert.equal(meterWijzer(null, 0, 1).hoek, -METER_HALVE_SLAG);
});

test("meterschaal: ronde grenzen rond de waarden", () => {
  // De basis van T1 in de multivibrator: van −7,7 tot 0,8 V.
  assert.deepEqual(meterSchaal([-7.7, 0.83]), { min: -8, max: 1 });
  assert.deepEqual(meterSchaal([0.1, 8.52]), { min: 0, max: 9 });
  assert.deepEqual(meterSchaal([]), { min: 0, max: 10 });
});

test("display: formaat en breedte", () => {
  assert.equal(displayTekst(42, { cijfers: 4 }), "  42");
  assert.equal(displayTekst(3.14159, { cijfers: 4, formaat: "float2" }), "3.14");
  assert.equal(displayTekst(123456, { cijfers: 4 }), "1234");
  assert.equal(displayTekst(true, { cijfers: 3 }), " ON");
  assert.equal(displayTekst(null, { cijfers: 2 }), "--");
});

test("taper: lin, log en exp heen en terug", () => {
  const lin = { min: 0, max: 1 }, log = { min: 20, max: 20000, taper: "log" }, exp = { min: 0, max: 1, taper: "exp" };
  assert.equal(vanTaper(0.5, lin), 0.5);
  assert.ok(Math.abs(vanTaper(0.5, log) - Math.sqrt(20 * 20000)) < 1e-9);
  assert.equal(vanTaper(0.5, exp), 0.25);
  for (const r of [lin, log, exp]) for (const t of [0, 0.3, 1]) assert.ok(Math.abs(naarTaper(vanTaper(t, r), r) - t) < 1e-9);
  // log met een bereik door nul wordt lineair.
  assert.equal(effectieveTaper({ min: 0, max: 1, taper: "log" }), "lin");
  // Een log-knop stapt per wielklik een halve toon.
  assert.ok(Math.abs(wielStap(log) * Math.log2(1000) * 12 - 1) < 1e-9);
  assert.equal(sleepwegPx(lin), 120);
  assert.equal(draaiStap(170, -170), 20);
});

test("een dubbele potmeter krijgt één draaiknop, zoals een potmeter", () => {
  assert.equal(standaardWeergave({ elementType: "dubbelepotmeter", naam: "P1", data: {} })?.soort, "knob");
});

test("effectieveWaarde: het wisselende deel, zonder de gelijkspanning (VU-meter)", () => {
  // Een sinus van 10 V top op 250 V gelijkspanning, 1 kHz, bemonsterd op 48 kHz: 10/√2 = 7,07 V.
  const n = 48000, tijd = Array.from({ length: n }, (_, k) => k / 48000);
  const sinus = tijd.map((t) => 250 + 10 * Math.sin(2 * Math.PI * 1000 * t));
  assert.ok(Math.abs(effectieveWaarde(tijd, sinus, n - 1) - 10 / Math.SQRT2) < 0.01);
  // Zuivere gelijkspanning geeft 0, geen uitslag van honderden volt.
  assert.ok(effectieveWaarde(tijd, tijd.map(() => 250), n - 1) < 1e-6);
  // Een ongelijkmatige tijdas (ngspice) weegt op tijd: een blok van ±2 V is 2 V effectief.
  const t2 = [0, 0.001, 0.0011, 0.002, 0.0021, 0.003], blok = [2, 2, -2, -2, 2, 2];
  assert.ok(Math.abs(effectieveWaarde(t2, blok, 5) - 2) < 0.2);
  assert.equal(effectieveWaarde(tijd, null, 10), null);
  assert.equal(effectieveWaarde(tijd, sinus, 0), null);
});
