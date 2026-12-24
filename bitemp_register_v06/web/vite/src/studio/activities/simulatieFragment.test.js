// simulatieFragment.test.js — kanalen samen tot één fragment.
import test from "node:test";
import assert from "node:assert/strict";
import { alsFragment } from "./simulatieFragment.js";

test("alsFragment: mono, zonder gelijkspanning, top 1, begrensd in lengte", () => {
  // Links en rechts gemiddeld; de gelijkspanning (0,25) eraf; de top wordt 1.
  const f = alsFragment([[0.5, 0.5, 0.0, 0.0], [0.5, 0.5, 0.0, 0.0]], 4, 10);
  assert.deepEqual([...(f || [])], [1, 1, -1, -1]);
  // Hooguit maxS seconden.
  assert.equal(alsFragment([Float32Array.from({ length: 100 }, (_, i) => Math.sin(i))], 10, 3)?.length, 30);
  // Stilte of niets is geen fragment.
  assert.equal(alsFragment([[0, 0, 0, 0]], 4, 10), null);
  assert.equal(alsFragment([], 4, 10), null);
});
