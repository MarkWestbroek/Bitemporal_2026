// togaf.test.js — descriptor geldig; metamodel sluitend; de overeenkomst met ArchiMate wijst naar
// bestaande ArchiMate-typen; relaties alleen tussen de paren uit het metamodel.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/togaf/togaf.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { valideerDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../diagramcore/types/erfenis.js";
import { afgeleideKoppelingen } from "../../diagramcore/model/afgeleideKoppelingen.js";
import { ELEMENTEN as ARCHIMATE_ELEMENTEN } from "../archimate/elementen.js";
import { CONCEPTEN as CONCEPTEN_4 } from "../archimate4/elementen.js";
import { togafDiagramType, KOPPELSOORT, ARCHIMATE_PROFIEL } from "./descriptor.js";
import { ENTITEITEN, ARCHIMATE, RELATIES, REALISATIES, ASSOCIATIES, DOMEINEN, relatieId } from "./metamodel.js";

const genormaliseerd = () => {
  const dt = kopieVoorNormalisatie(togafDiagramType);
  assert.deepEqual(normaliseerErfenis(dt), []);
  return dt;
};

test("descriptor is geldig", () => {
  assert.deepEqual(valideerDiagramType(togafDiagramType), []);
});

test("36 entiteiten in vijf domeinen; Role staat er niet in", () => {
  assert.equal(ENTITEITEN.length, 36);
  const ids = ENTITEITEN.map(([id]) => id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.includes("role"));
  const tel = Object.fromEntries(DOMEINEN.map((d) => [d, ENTITEITEN.filter((e) => e[2] === d).length]));
  assert.deepEqual(tel, { algemeen: 9, business: 18, data: 3, applicatie: 3, technologie: 3 });
});

test("relaties en realisaties noemen alleen bestaande entiteiten", () => {
  const ids = new Set(ENTITEITEN.map(([id]) => id));
  for (const [b, naam, d] of RELATIES) assert.ok(ids.has(b) && ids.has(d), `${b} ${naam} ${d}`);
  for (const [b, d] of [...REALISATIES, ...ASSOCIATIES]) assert.ok(ids.has(b) && ids.has(d), `${b} → ${d}`);
  assert.equal(RELATIES.length, 44);
  assert.equal(REALISATIES.length, 5);
});

test("de overeenkomst wijst naar bestaande ArchiMate-typen", () => {
  // Elk type bestaat in 3.2 of in ArchiMate 4 (dat alle 3.2-ids kent plus de generieke concepten).
  const am = new Set([...ARCHIMATE_ELEMENTEN, ...CONCEPTEN_4].map(([id]) => id));
  const togaf = new Set(ENTITEITEN.map(([id]) => id));
  for (const [id, typen] of Object.entries(ARCHIMATE)) {
    assert.ok(togaf.has(id), `onbekende TOGAF-entiteit ${id}`);
    for (const t of typen) assert.ok(am.has(t), `${id} → onbekend ArchiMate-type ${t}`);
  }
});

test("na uitvlakken: elke entiteit heeft de verwijzing, beperkt waar een tegenhanger is", () => {
  const dt = genormaliseerd();
  const goal = dt.elementTypes.find((t) => t.id === "goal");
  const p = goal.properties.find((x) => x.key === "archimate");
  assert.equal(p.datatype, "element-verwijzing");
  assert.equal(p.koppelsoort, KOPPELSOORT);
  assert.deepEqual(p.profielen, [ARCHIMATE_PROFIEL, "archimate4"]);
  assert.deepEqual(p.elementTypes, ["goal"]);
  assert.ok(goal.properties.some((x) => x.key === "kleur"), "kleur erft mee");
  const aanname = dt.elementTypes.find((t) => t.id === "assumption").properties.find((x) => x.key === "archimate");
  assert.equal(aanname.elementTypes, undefined, "geen tegenhanger: geen beperking");
});

test("een relatiesoort per naam, met precies de paren uit het metamodel", () => {
  const dt = genormaliseerd();
  const invloed = dt.elementTypes.find((t) => t.id === "influences");
  assert.equal(invloed.verbindingsregels.length, 6);
  assert.ok(invloed.verbindingsregels.every((r) => r.bron.elementTypes[0] === "course-of-action"));
  const namen = new Set(RELATIES.map(([, n]) => n));
  for (const n of namen) assert.ok(dt.elementTypes.find((t) => t.id === relatieId(n) && t.isConnector), n);
  assert.equal(dt.elementTypes.find((t) => t.id === "realizes").verbindingsregels.length, 5);
});

test("de overeenkomst is een afgeleid kruisverband naar het ArchiMate-model", () => {
  const dt = genormaliseerd();
  const links = afgeleideKoppelingen({
    profielId: "togaf05",
    elementTypes: dt.elementTypes,
    elements: {
      tg_1: { id: "tg_1", elementType: "goal", naam: "Dienstverlening digitaal", data: { archimate: { profielId: "archimate05", elementId: "am_9" } } },
      tg_2: { id: "tg_2", elementType: "driver", naam: "Wetgeving", data: {} },
    },
  });
  assert.deepEqual(links.map((l) => [l.rij.elementId, l.kolom.profielId, l.kolom.elementId, l.soort]), [["tg_1", "archimate05", "am_9", KOPPELSOORT]]);
});
