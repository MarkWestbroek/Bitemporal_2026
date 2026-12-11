// De projectboom via de assistent en de MCP (11-12, Mark: "mappen maken, hernoemen, verschuiven
// en elementen in mappen zetten").
import test from "node:test";
import assert from "node:assert/strict";

import { profielSamenvatting, bestaandInMap, controleerPlan, vraagVoorOpdracht } from "./assistentKern.js";
import { maakWijziging, naarOps } from "./wijziging.js";

const descriptor = { id: "proef", label: "Proef", elementTypes: [{ id: "ding", label: "Ding" }, { id: "lijn", label: "Lijn", isConnector: true, bron: { elementTypes: ["ding"] }, doel: { elementTypes: ["ding"] } }] };
const taal = profielSamenvatting(descriptor, "proef05");
const stand = () => ({
  mappen: {
    m_a: { id: "m_a", naam: "Partijen", ouderId: null, volgorde: 1 },
    m_b: { id: "m_b", naam: "Personen", ouderId: "m_a", volgorde: 1 },
    m_c: { id: "m_c", naam: "Archief", ouderId: null, volgorde: 2 },
  },
  plaatsing: { "el::proef05::e1": "m_a", "proef05::d1": "m_a" },
  profielen: { proef05: {
    elements: { e1: { id: "e1", naam: "Een", elementType: "ding", data: {} }, r1: { id: "r1", elementType: "lijn", source: "e1", target: "e1" } },
    diagrams: { d1: { id: "d1", naam: "Diagram", nodes: [{ elementId: "e1", position: { x: 0, y: 0 } }] } },
  } },
});
const maak = (boom, mapId = null) => {
  const s = stand();
  const plan = controleerPlan({ uitleg: "", diagrammen: [], elementen: [], connectoren: [], boom }, [taal], bestaandInMap(s, mapId, ["proef05"]));
  return { plan, w: maakWijziging(plan, s, { mapId, samenvattingen: [taal], nu: 1, prefix: "t" }) };
};

test("de prompt legt de boom uit, en het schema kent hem", () => {
  const v = vraagVoorOpdracht([taal], "zet alles in een map");
  assert.match(JSON.stringify(v), /De projectboom \(mappen\): `boom`/);
  assert.ok(v.jsonSchema.properties.boom);
});

test("mappen maken op een pad: ontbrekende mappen onderweg, bestaande hergebruikt", () => {
  const { w } = maak([{ maak: "Partijen/Personen/Kinderen" }, { maak: "Nieuw/Dieper", in: "/Archief" }]);
  assert.deepEqual(w.mappen.map((m) => [m.naam, m.ouderId]), [["Kinderen", "m_b"], ["Nieuw", "m_c"], ["Dieper", w.mappen[1].id]]);
  assert.deepEqual(naarOps(w).filter((o) => o.op === "nieuweMap").map((o) => o.args[0]), ["Kinderen", "Nieuw", "Dieper"]);
  assert.match(w.samenvatting, /3 mappen/);
  const al = maak([{ maak: "Partijen" }]).w;
  assert.equal(al.mappen.length, 0);
  assert.match(al.nietUitgevoerd.join("\n"), /bestond al/);
});

test("hernoemen en verschuiven van bestaande mappen: een patch van de hele map", () => {
  const { w } = maak([{ hernoem: "Partijen", naam: "Betrokkenen" }, { verschuif: "Betrokkenen/Personen", naar: "Archief" }]); // in volgorde: na het hernoemen
  assert.deepEqual(w.mapPatches, {
    m_a: { id: "m_a", naam: "Betrokkenen", ouderId: null, volgorde: 1 },
    m_b: { id: "m_b", naam: "Personen", ouderId: "m_c", volgorde: 1 },
  });
  assert.deepEqual(naarOps(w).find((o) => o.op === "patchStructuur").args[0].zetMappen, w.mapPatches);
  assert.match(w.samenvatting, /2 wijzigingen in de boom/);
});

test("in volgorde: een map die in dit plan ontstaat, is meteen doel; hernoemen raakt de nieuwe map zelf", () => {
  const { w } = maak([{ maak: "Tijdelijk" }, { hernoem: "Tijdelijk", naam: "Blijvend" }, { zet: "e1", in: "Blijvend" }]);
  assert.deepEqual(w.mappen.map((m) => m.naam), ["Blijvend"]);
  assert.deepEqual(w.mapPatches, {});
  assert.equal(w.plaatsing["el::proef05::e1"], w.mappen[0].id);
});

test("bestaande elementen en diagrammen in een map, of in de hoofdmap", () => {
  const { w } = maak([{ zet: "e1", in: "/Archief" }, { zet: "d1", in: "/" }]);
  assert.equal(w.plaatsing["el::proef05::e1"], "m_c");
  assert.equal(w.plaatsing["proef05::d1"], null);
  const ops = naarOps(w).find((o) => o.op === "plaatsPerMap").args[0];
  assert.deepEqual(ops, { m_c: ["el::proef05::e1"], null: ["proef05::d1"] });
});

test("wat niet kan, staat bij nietUitgevoerd; vormfouten bij de problemen", () => {
  const { plan, w } = maak([
    { verschuif: "Partijen", naar: "Partijen/Personen" },
    { hernoem: "Partijen", naam: "Archief" },
    { hernoem: "Bestaat niet", naam: "X" },
    { zet: "r1", in: "Archief" },
    { zet: "onbekend", in: "Archief" },
    { zet: "e1", in: "Nergens" },
    { hernoem: "Partijen" },
    { iets: "anders" },
  ]);
  const niet = w.nietUitgevoerd.join("\n");
  assert.match(niet, /kan niet onder zichzelf/);
  assert.match(niet, /staat al een map "Archief"/);
  assert.match(niet, /"Bestaat niet" bestaat niet/);
  assert.match(niet, /"r1" is een relatie/);
  assert.match(niet, /"onbekend" is geen bestaand element of diagram/);
  assert.match(niet, /"Nergens" bestaat niet/);
  assert.match(plan.problemen.join("\n"), /zonder nieuwe naam/);
  assert.match(plan.problemen.join("\n"), /zonder maak, hernoem, verschuif of zet/);
  assert.deepEqual(w.mapPatches, {});
  assert.equal(w.samenvatting, "geen wijzigingen");
});

test("een pad zonder / vooraan zoekt eerst vanaf de huidige map", () => {
  const { w } = maak([{ zet: "e1", in: "Personen" }], "m_a");
  assert.equal(w.plaatsing["el::proef05::e1"], "m_b");
});
