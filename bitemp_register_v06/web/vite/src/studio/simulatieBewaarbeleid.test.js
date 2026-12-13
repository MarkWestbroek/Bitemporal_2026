// Run: node --import ./test/register-aliases.mjs --test src/studio/simulatieBewaarbeleid.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { normaliseerBewaarbeleid, bewaarbeleidTekst } from "./simulatieBewaarbeleid.js";

test("normaliseerBewaarbeleid: alles of ongeldig = null, anders een heel getal ≥ 1", () => {
  assert.equal(normaliseerBewaarbeleid(null), null);
  assert.equal(normaliseerBewaarbeleid({ bewaarbeleid: "alles", bewaarAantal: 3 }), null);
  assert.equal(normaliseerBewaarbeleid({ bewaarbeleid: "laatste", bewaarAantal: 0 }), null);
  assert.equal(normaliseerBewaarbeleid({ bewaarbeleid: "laatste" }), null);
  assert.equal(normaliseerBewaarbeleid({ bewaarbeleid: "raar", bewaarAantal: 3 }), null);
  assert.deepEqual(normaliseerBewaarbeleid({ bewaarbeleid: "laatste", bewaarAantal: "5" }), { bewaarbeleid: "laatste", bewaarAantal: 5 });
  assert.deepEqual(normaliseerBewaarbeleid({ bewaarbeleid: "ouderdan", bewaarAantal: 30.7 }), { bewaarbeleid: "ouderdan", bewaarAantal: 30 });
});

test("bewaarbeleidTekst", () => {
  assert.equal(bewaarbeleidTekst(null), "Alle runs bewaren");
  assert.equal(bewaarbeleidTekst({ bewaarbeleid: "laatste", bewaarAantal: 1 }), "Per scenario de laatste 1 run bewaren");
  assert.equal(bewaarbeleidTekst({ bewaarbeleid: "ouderdan", bewaarAantal: 30 }), "Runs ouder dan 30 dagen opruimen");
});
