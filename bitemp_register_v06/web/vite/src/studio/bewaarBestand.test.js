/** bewaarBestand.test.js — een export binnen het paneel downloadt niet zelf; het paneel krijgt de bestanden. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bewaar, verzamelUitvoer, typeVoor, kanOpslaanAls } from "./bewaarBestand.js";

test("binnen verzamelUitvoer komen de bestanden bij de aanroeper, met de MIME-type", async () => {
  const { resultaat, bestanden } = await verzamelUitvoer(async () => {
    bewaar("inrichting-gpk-1.zip", "zip-inhoud");
    bewaar("model.json", "{}", "application/json");
    return { status: "success" };
  });
  assert.deepEqual(resultaat, { status: "success" });
  assert.deepEqual(bestanden.map((b) => [b.naam, b.type]), [["inrichting-gpk-1.zip", "application/zip"], ["model.json", "application/json"]]);
});

test("de verzamelaar is na afloop weg, ook na een fout", async () => {
  await assert.rejects(verzamelUitvoer(async () => { throw new Error("mis"); }), /mis/);
  // Zonder verzamelaar is bewaar een download; die vraagt een document en faalt dus in node.
  assert.throws(() => bewaar("x.json", "{}"));
});

test("typeVoor en kanOpslaanAls", () => {
  assert.equal(typeVoor("a.md"), "text/markdown");
  assert.equal(typeVoor("a.ttl"), "text/turtle");
  assert.equal(typeVoor("a.onbekend"), "application/octet-stream");
  assert.equal(kanOpslaanAls(), false);
});
