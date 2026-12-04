import { test } from "node:test";
import assert from "node:assert/strict";
import { haalAlleRijen } from "./rijen.js";

const lijst = (n, vanaf = 0) => Array.from({ length: n }, (_, i) => ({ id: vanaf + i + 1 }));
/** Een document dat netjes bladert over `totaal` rijen. */
const bladerend = (totaal, aanroepen = []) => async (v) => {
  aanroepen.push(v);
  const van = v.offset ?? 0;
  const tot = Math.min(totaal, van + (v.limit ?? 20));
  return { full_x_list: lijst(Math.max(0, tot - van), van) };
};

test("bladert door alle pagina's en houdt de variabelen van de tegel", async () => {
  const aanroepen = [];
  const r = await haalAlleRijen(bladerend(250, aanroepen), { tijdlijn: "cg" });
  assert.equal(r.rijen.length, 250);
  assert.equal(r.afgekapt, false);
  assert.deepEqual(aanroepen.map((a) => [a.tijdlijn, a.limit, a.offset]), [["cg", 100, 0], ["cg", 100, 100], ["cg", 100, 200]]);
  assert.equal(r.eersteData.full_x_list.length, 100);
});

test("precies een volle pagina: nog één aanroep, die leeg is", async () => {
  const aanroepen = [];
  const r = await haalAlleRijen(bladerend(100, aanroepen));
  assert.equal(r.rijen.length, 100);
  assert.equal(aanroepen.length, 2);
});

test("een eigen limit van hooguit een pagina blijft één aanroep", async () => {
  const aanroepen = [];
  const r = await haalAlleRijen(bladerend(250, aanroepen), { limit: 10 });
  assert.equal(r.rijen.length, 10);
  assert.deepEqual(aanroepen, [{ limit: 10 }]);
});

test("een grotere eigen limit wordt bladeren (de server kapt toch af op een pagina)", async () => {
  const r = await haalAlleRijen(bladerend(250), { limit: 500 });
  assert.equal(r.rijen.length, 250);
});

test("een document dat niet bladert geeft de eerste pagina, niet tweeduizend keer dezelfde", async () => {
  let aantal = 0;
  const vast = async () => { aantal += 1; return { full_x_list: lijst(100) }; };
  const r = await haalAlleRijen(vast);
  assert.equal(r.rijen.length, 100);
  assert.equal(aantal, 2);
  assert.equal(r.afgekapt, false);
});

test("boven de bovengrens: afgekapt en gemeld", async () => {
  const r = await haalAlleRijen(bladerend(1000), {}, { maxPaginas: 3 });
  assert.equal(r.rijen.length, 300);
  assert.equal(r.afgekapt, true);
});

test("rijen zonder id: vergelijkt de hele rij", async () => {
  const vast = async () => ({ lijst: Array.from({ length: 100 }, (_, i) => ({ naam: `n${i}` })) });
  const r = await haalAlleRijen(vast);
  assert.equal(r.rijen.length, 100);
});
