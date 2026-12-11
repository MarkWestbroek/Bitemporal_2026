import test from "node:test";
import assert from "node:assert/strict";

import { verwijzingTekst, leesVerwijzing, isAnderProject, zelfdeVerwijzing } from "./projectVerwijzing.js";

test("tekstvorm heen en terug, met en zonder project", () => {
  const ref = { projectId: "p1", profielId: "schakeling05", elementId: "def_ne555" };
  assert.equal(verwijzingTekst(ref), "@p1::schakeling05::def_ne555");
  assert.deepEqual(leesVerwijzing("@p1::schakeling05::def_ne555"), ref);
  assert.equal(verwijzingTekst({ profielId: "a", elementId: "b" }), "a::b");
  assert.deepEqual(leesVerwijzing("a::b"), { projectId: null, profielId: "a", elementId: "b" });
  assert.equal(verwijzingTekst({ profielId: "a" }), null);
  assert.equal(leesVerwijzing("los"), null);
  assert.equal(leesVerwijzing("a::"), null);
  assert.equal(leesVerwijzing("@p1::a"), null, "met project horen er drie delen te zijn");
  assert.equal(leesVerwijzing(null), null);
});

test("een element-id met :: erin blijft heel; de @ zegt of er een project voor staat", () => {
  assert.deepEqual(leesVerwijzing("@p1::uml::archimate05::el-12"), { projectId: "p1", profielId: "uml", elementId: "archimate05::el-12" });
  assert.deepEqual(leesVerwijzing("uml::archimate05::el-12"), { projectId: null, profielId: "uml", elementId: "archimate05::el-12" });
});

test("ander project, en gelijkheid", () => {
  assert.equal(isAnderProject({ projectId: "p1", profielId: "a", elementId: "b" }, "werk"), true);
  assert.equal(isAnderProject({ projectId: "werk", profielId: "a", elementId: "b" }, "werk"), false);
  assert.equal(isAnderProject({ profielId: "a", elementId: "b" }, "werk"), false);
  assert.equal(zelfdeVerwijzing({ profielId: "a", elementId: "b" }, { projectId: null, profielId: "a", elementId: "b" }), true);
  assert.equal(zelfdeVerwijzing({ projectId: "p", profielId: "a", elementId: "b" }, { profielId: "a", elementId: "b" }), false);
});
