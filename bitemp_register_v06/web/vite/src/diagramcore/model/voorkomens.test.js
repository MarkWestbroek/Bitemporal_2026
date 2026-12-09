import test from "node:test";
import assert from "node:assert/strict";

import {
  kortsteVoorkomenPaar,
  staatMeerdereVoorkomensToe,
  voorkomenId,
  vindVoorkomen,
} from "./voorkomens.js";

test("oude nodes gebruiken elementId en expliciete nodeId wint", () => {
  assert.equal(voorkomenId({ elementId: "A" }), "A");
  assert.equal(voorkomenId({ nodeId: "A-2", elementId: "A" }), "A-2");
  assert.equal(vindVoorkomen([{ elementId: "A" }, { nodeId: "A-2", elementId: "A" }], "A-2").nodeId, "A-2");
});

test("meerdere voorkomens staat standaard uit en ElementType-override wint", () => {
  assert.equal(staatMeerdereVoorkomensToe({}, {}), false);
  assert.equal(staatMeerdereVoorkomensToe({ meerdereVoorkomens: true }, {}), true);
  assert.equal(
    staatMeerdereVoorkomensToe({ meerdereVoorkomens: true }, { meerdereVoorkomens: false }),
    false
  );
});

test("kortste voorkomenpaar gebruikt voorkomenmaten", () => {
  const paar = kortsteVoorkomenPaar(
    [{ elementId: "A", position: { x: 0, y: 0 } }, { nodeId: "A-2", elementId: "A", position: { x: 500, y: 0 } }],
    [{ elementId: "B", position: { x: 800, y: 0 } }],
    { "A-2": { width: 400, height: 80 } }
  );
  assert.equal(paar.bron.nodeId, "A-2");
  assert.equal(paar.doel.elementId, "B");
});
test("paarNaOmhangen: bestaand paar volgt het nieuwe voorkomen", async () => {
  const { paarNaOmhangen } = await import("./voorkomens.js");
  const d = {
    nodes: [{ elementId: "p1" }, { elementId: "p2" }, { elementId: "net", nodeId: "net#1" }, { elementId: "net", nodeId: "net#2" }],
    connectorVoorkomens: { draad: { bronNodeId: "p1", doelNodeId: "net#1" }, ander: { bronNodeId: "p1", doelNodeId: "net#2" } },
  };
  assert.deepEqual(paarNaOmhangen(d, "draad", { source: "p2", target: "net", bronNodeId: "p2", doelNodeId: "net#2" }), {
    draad: { bronNodeId: "p2", doelNodeId: "net#2" },
    ander: { bronNodeId: "p1", doelNodeId: "net#2" },
  });
  // zelfde paar: niets te doen
  assert.equal(paarNaOmhangen(d, "draad", { source: "p1", target: "net", bronNodeId: "p1", doelNodeId: "net#1" }), null);
});

test("paarNaOmhangen: zonder paar alleen schrijven bij meer voorkomens", async () => {
  const { paarNaOmhangen } = await import("./voorkomens.js");
  const enkel = { nodes: [{ elementId: "a" }, { elementId: "b" }, { elementId: "c" }] };
  assert.equal(paarNaOmhangen(enkel, "l", { source: "a", target: "c", bronNodeId: "a", doelNodeId: "c" }), null);
  const dubbel = { nodes: [{ elementId: "a" }, { elementId: "c", nodeId: "c#1" }, { elementId: "c", nodeId: "c#2" }] };
  assert.deepEqual(paarNaOmhangen(dubbel, "l", { source: "a", target: "c", bronNodeId: "a", doelNodeId: "c#2" }), {
    l: { bronNodeId: "a", doelNodeId: "c#2" },
  });
});

test("paarNaOmhangen: onbekend voorkomen laat een bestaand paar vervallen", async () => {
  const { paarNaOmhangen } = await import("./voorkomens.js");
  const d = { nodes: [{ elementId: "a" }, { elementId: "b" }], connectorVoorkomens: { l: { bronNodeId: "a", doelNodeId: "x" }, m: { bronNodeId: "a", doelNodeId: "b" } } };
  assert.deepEqual(paarNaOmhangen(d, "l", { source: "a", target: "b", bronNodeId: "a", doelNodeId: null }), { m: { bronNodeId: "a", doelNodeId: "b" } });
  assert.equal(paarNaOmhangen({ nodes: d.nodes }, "l", { source: "a", target: "b", bronNodeId: null, doelNodeId: null }), null);
});
