import { test } from "node:test";
import assert from "node:assert/strict";
import { metVeldUuid } from "./veldUuid.js";
import { controleerPlan } from "./assistent/assistentKern.js";
import { maakWijziging, naarOps } from "./assistent/wijziging.js";

const el = () => ({ id: "e", naam: "Tabel", elementType: "tabel", data: {}, compartimenten: [{ compartmentType: "velden", velden: [{ naam: "a", data: {} }, { naam: "a", data: {} }, { naam: "b", data: { uuid: "vast" } }] }] });

test("metVeldUuid: voorspelbaar per stam, uniek bij gelijke namen, bestaande uuid blijft", () => {
  const x = metVeldUuid(el(), "a", "p1");
  assert.equal(x.uuid, metVeldUuid(el(), "a", "p1").uuid);
  assert.notEqual(x.uuid, metVeldUuid(el(), "a", "p2").uuid);
  const y = metVeldUuid(x.element, "a", "p1");
  assert.notEqual(y.uuid, x.uuid);
  assert.equal(metVeldUuid(y.element, "a", "p1"), null);
  assert.equal(metVeldUuid(el(), "b", "p1"), null);
});

test("een verband uit een plan op een veld zonder uuid: aparte operatie zonder stempel, en het deel draagt de uuid", () => {
  const b = el(); b.compartimenten[0].velden.shift();
  const stand = { mappen: {}, plaatsing: {}, profielen: { erd: { elements: { e: b }, diagrams: {} }, w: { elements: { art: { id: "art", naam: "Awb", elementType: "constraint", data: {} } }, diagrams: {} } } };
  const talen = [{ id: "erd", naam: "ERD", elementen: [{ id: "tabel" }], connectoren: [] }, { id: "w", naam: "Wet", elementen: [{ id: "constraint" }], connectoren: [] }];
  const bestaand = [["erd", "e", "tabel"], ["w", "art", "constraint"]].map(([profielId, id, type]) => ({ profielId, diagrammen: [], elementen: [{ id, naam: id, type, diagrammen: [] }], relaties: [] }));
  const plan = controleerPlan({ verbanden: [{ van: "e", vanDeel: "a", naar: "art", soort: "komt voort uit" }] }, talen, bestaand);
  const w = maakWijziging(plan, stand, { samenvattingen: talen, stam: "p1" });
  const ops = naarOps(w);
  const patch = ops.find((o) => o.op === "patchElementen");
  assert.equal(patch.args[0].handeling, undefined);
  const uuid = patch.args[0].zet.e.compartimenten[0].velden[0].data.uuid;
  const link = ops.find((o) => o.op === "patchLinks").args[0];
  assert.equal(link.handeling, true);
  assert.deepEqual(link.zet[0].rij.deel, { soort: "veld", id: uuid, naam: "a" });
  assert.equal(ops.filter((o) => o.op === "patchElementen").length, 1);
});
