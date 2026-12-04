import { test } from "node:test";
import assert from "node:assert/strict";
import { kengetal, neemtPeiltijdstipAan, peilVoorVergelijking, vergelijkingOmschrijving, verschil, VERGELIJKINGEN } from "./kengetal.js";

const lees = (rij, pad) => rij[pad];

test("kengetal: zonder meetwaarde het aantal rijen, met meetwaarde de aggregatie", () => {
  const rijen = [{ n: 2 }, { n: "4,5" }, { n: null }];
  assert.deepEqual(kengetal(rijen, lees, {}), { waarde: 3, overgeslagen: 0 });
  assert.deepEqual(kengetal(rijen, lees, { meetwaarde: "n" }), { waarde: 6.5, overgeslagen: 1 });
  assert.equal(kengetal(rijen, lees, { meetwaarde: "n", aggregatie: "gemiddelde" }).waarde, 3.25);
  assert.equal(kengetal(rijen, lees, { meetwaarde: "n", aggregatie: "minimum" }).waarde, 2);
  assert.equal(kengetal(rijen, lees, { meetwaarde: "n", aggregatie: "maximum" }).waarde, 4.5);
  assert.deepEqual(kengetal([{ n: "x" }], lees, { meetwaarde: "n" }), { waarde: null, overgeslagen: 1 });
  assert.deepEqual(kengetal(null, lees, {}), { waarde: 0, overgeslagen: 0 });
});

test("peilVoorVergelijking: dag en week in dagen, de rest in maanden", () => {
  const nu = new Date("2026-12-04T10:30:00Z");
  assert.equal(peilVoorVergelijking("dag", nu).toISOString(), "2026-12-03T10:30:00.000Z");
  assert.equal(peilVoorVergelijking("week", nu).toISOString(), "2026-11-27T10:30:00.000Z");
  assert.equal(peilVoorVergelijking("maand", nu).toISOString(), "2026-11-04T10:30:00.000Z");
  assert.equal(peilVoorVergelijking("kwartaal", nu).toISOString(), "2026-09-04T10:30:00.000Z");
  assert.equal(peilVoorVergelijking("jaar", nu).toISOString(), "2025-12-04T10:30:00.000Z");
  assert.equal(peilVoorVergelijking("eeuw", nu), null);
  assert.equal(nu.toISOString(), "2026-12-04T10:30:00.000Z", "nu blijft ongewijzigd");
});

test("peilVoorVergelijking kapt af op de laatste dag van de maand", () => {
  assert.equal(peilVoorVergelijking("maand", new Date("2026-03-31T12:00:00Z")).toISOString(), "2026-02-28T12:00:00.000Z");
  assert.equal(peilVoorVergelijking("maand", new Date("2028-03-31T12:00:00Z")).toISOString(), "2028-02-29T12:00:00.000Z");
  assert.equal(peilVoorVergelijking("kwartaal", new Date("2026-05-31T12:00:00Z")).toISOString(), "2026-02-28T12:00:00.000Z");
  assert.equal(peilVoorVergelijking("jaar", new Date("2028-02-29T12:00:00Z")).toISOString(), "2027-02-28T12:00:00.000Z");
  assert.equal(peilVoorVergelijking("maand", new Date("2026-01-15T12:00:00Z")).toISOString(), "2025-12-15T12:00:00.000Z");
});

test("elke vergelijking heeft een omschrijving", () => {
  for (const v of VERGELIJKINGEN) assert.ok(vergelijkingOmschrijving(v), v);
  assert.equal(vergelijkingOmschrijving("eeuw"), null);
});

test("neemtPeiltijdstipAan zoekt de variabele, niet een voorvoegsel ervan", () => {
  assert.equal(neemtPeiltijdstipAan("query Q($peiltijdstip: DateTime) { a(peiltijdstip: $peiltijdstip) { id } }"), true);
  assert.equal(neemtPeiltijdstipAan("query Q($limit: Int) { a(limit: $limit) { id } }"), false);
  assert.equal(neemtPeiltijdstipAan("query Q($peiltijdstippen: Int) { a { id } }"), false);
  assert.equal(neemtPeiltijdstipAan(null), false);
});

test("verschil: richting, absoluut en procent; geen procent vanaf nul", () => {
  assert.deepEqual(verschil(12, 10), { richting: "omhoog", verschil: 2, procent: 20 });
  assert.deepEqual(verschil(8, 10), { richting: "omlaag", verschil: -2, procent: -20 });
  assert.deepEqual(verschil(5, 5), { richting: "gelijk", verschil: 0, procent: 0 });
  assert.deepEqual(verschil(3, 0), { richting: "omhoog", verschil: 3, procent: null });
  assert.equal(verschil(3, null), null);
  assert.equal(verschil(null, 3), null);
});
