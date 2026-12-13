// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { maakLive } from "./live.js";
import { simulatieNetlijst } from "./transient.js";
import { VOORBEELDEN } from "../voorbeelden/schakelingen.js";

/** De netlijst van een voorbeeld, met wat het scherm ervan wil zien. */
function van(id, stand) {
  const v = VOORBEELDEN.find((x) => x.id === id);
  const n = simulatieNetlijst(v.elements, { titel: v.naam, duur: 3, stand });
  const knopen = [...new Set([...Object.values(n.knoopVan), ...n.voedingen.map((x) => x.knoop)])];
  return { n, knopen, stromen: n.zichtbaar.map((z) => z.bewaar) };
}

test("live: de multivibrator knippert, onder de vectornamen van ngspice", () => {
  const { n, knopen, stromen } = van("multivibrator");
  const live = maakLive(n.tekst, { knopen, stromen, stap: n.stap });
  assert.equal(live.fs, 48000);
  assert.equal(live.werkpunt, true);
  const uit = live.verder(600); // 3 s
  const [d1, d2] = n.zichtbaar.map((z) => uit[z.vector.toLowerCase()]);
  assert.equal(d1.length, 600);
  // Na het inschakelen branden de leds om en om: elk een deel van de tijd, nooit samen vol.
  const aan = (rij) => rij.slice(200).filter((i) => i > 2e-3).length;
  assert.ok(aan(d1) > 100 && aan(d2) > 100, `aan: ${aan(d1)} en ${aan(d2)} van 400`);
  assert.ok(d1.slice(200).filter((i, k) => i > 2e-3 && d2[k + 200] > 2e-3).length < 20);
  // De voeding staat er als knoopspanning.
  const voeding = uit[`v(${n.voedingen[0].knoop.toLowerCase()})`];
  assert.ok(Math.abs(voeding[599] - n.voedingen[0].volt) < 1e-6);
});

test("live: een schakelaar omzetten is een wissel van netlijst; de schakeling loopt door", () => {
  const id = "multivibrator-instelbaar";
  const open = van(id);
  const s1 = open.n.bedienbaar.find((b) => b.soort === "schakelaar");
  const live = maakLive(open.n.tekst, { knopen: open.knopen, stromen: open.stromen, stap: open.n.stap });
  const voor = live.verder(200);
  const leds = open.n.zichtbaar.map((z) => z.vector.toLowerCase());
  assert.ok(leds.every((v) => Math.max(...voor[v]) < 1e-4), "S1 open: geen led brandt");
  const dicht = van(id, { [s1.id]: { dicht: true } });
  assert.deepEqual(live.wissel(dicht.n.tekst), []);
  const na = live.verder(600);
  assert.ok(leds.every((v) => Math.max(...na[v]) > 2e-3), "S1 dicht: beide leds branden om de beurt");
  assert.ok(live.teller().stappen === 800 * 240);
});
