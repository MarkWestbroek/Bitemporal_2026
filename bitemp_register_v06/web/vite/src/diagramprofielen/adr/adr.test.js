// adr.test.js — descriptor geldig, MADR-velden aanwezig, lijnen met het juiste bereik, inhoud van de doos.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/adr/adr.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { valideerDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../diagramcore/types/erfenis.js";
import { adrDiagramType, elementTypes, STATUS_OPTIES } from "./descriptor.js";
import { besluitInhoud, optieInhoud } from "./vormen.js";

const type = (id) => elementTypes.find((t) => t.id === id);

test("descriptor is geldig", () => {
  assert.deepEqual(valideerDiagramType(adrDiagramType), []);
  assert.deepEqual(normaliseerErfenis(kopieVoorNormalisatie(adrDiagramType)), []);
});

test("het besluit heeft de velden van MADR", () => {
  const sleutels = type("besluit").properties.map((p) => p.key);
  for (const k of ["status", "datum", "beslissers", "geraadpleegd", "geinformeerd", "context", "beslisfactoren", "besluit", "gevolgen", "bevestiging", "meerInformatie"]) {
    assert.ok(sleutels.includes(k), k);
  }
  assert.deepEqual(STATUS_OPTIES.map((o) => o.waarde).filter(Boolean), ["voorgesteld", "aanvaard", "afgewezen", "verouderd", "vervangen"]);
});

test("opties hangen aan het besluit; vervangt loopt tussen besluiten; raakt gaat naar een verwijzing", () => {
  for (const id of ["overweegt", "kiest"]) {
    assert.deepEqual(type(id).bron.elementTypes, ["besluit"]);
    assert.deepEqual(type(id).doel.elementTypes, ["optie"]);
  }
  for (const id of ["vervangt", "werktUit", "hangtSamen"]) {
    assert.deepEqual(type(id).bron.elementTypes, ["besluit"]);
    assert.deepEqual(type(id).doel.elementTypes, ["besluit"]);
  }
  assert.deepEqual(type("raakt").doel.elementTypes, ["verwijzing"]);
  assert.equal(type("vervangt").hooks.edgeLabels().kaal[0].delen[0].tekst, "vervangt");
});

test("de doos van een besluit toont nummer, uitkomst en status met datum", () => {
  assert.deepEqual(besluitInhoud({ data: {} }), []);
  const regels = besluitInhoud({ data: { nummer: "ADR-0015", besluit: "MADR als formaat", status: "aanvaard", datum: "2026-12-03", context: "lang verhaal" } });
  assert.equal(regels.length, 3);
  assert.equal(regels[0].delen[0].tekst, "ADR-0015");
  assert.equal(regels[1].delen[0].veld, "besluit");
  assert.deepEqual(regels[2].delen.map((d) => d.tekst), ["aanvaard", "2026-12-03"]);
});

test("de doos van een optie toont voor- en nadelen per regel", () => {
  assert.deepEqual(optieInhoud({ data: {} }), []);
  const regels = optieInhoud({ data: { voordelen: "bekend\n\nsuperset", nadelen: "meer velden" } });
  assert.deepEqual(regels.map((r) => r.delen[0].tekst), ["+ bekend", "+ superset", "− meer velden"]);
  assert.equal(regels[0].divider, true);
  assert.equal(regels[1].divider, false);
});
