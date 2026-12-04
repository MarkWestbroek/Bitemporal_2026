// adr.test.js — descriptor geldig, MADR-indeling (eigenschappen en compartimenten), lijnen, de kaart.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/adr/adr.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { valideerDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../diagramcore/types/erfenis.js";
import { afgeleideKoppelingen } from "../../diagramcore/model/afgeleideKoppelingen.js";
import { planInhoud } from "../../diagramcore/tekenaar/inhoud.js";
import { adrDiagramType, elementTypes, fieldTypes, STATUS_OPTIES } from "./descriptor.js";
import { besluitInhoud, ADR_SHAPETYPES, BESLUIT_REGELS } from "./vormen.js";

const type = (id) => elementTypes.find((t) => t.id === id);
const veldtype = (id) => fieldTypes.find((t) => t.id === id);

test("descriptor is geldig", () => {
  assert.deepEqual(valideerDiagramType(adrDiagramType), []);
  assert.deepEqual(normaliseerErfenis(kopieVoorNormalisatie(adrDiagramType)), []);
});

test("enkelvoudig is een eigenschap, meervoudig een compartiment", () => {
  const sleutels = type("besluit").properties.map((p) => p.key);
  for (const k of ["nummer", "status", "datum", "context", "besluit", "bevestiging", "meerInformatie"]) assert.ok(sleutels.includes(k), k);
  for (const k of ["beslissers", "beslisfactoren", "gevolgen"]) assert.ok(!sleutels.includes(k), k);
  assert.deepEqual(type("besluit").compartments.map((c) => [c.id, c.fieldType]), [["betrokkenen", "betrokkene"], ["beslisfactoren", "beslisfactor"], ["gevolgen", "gevolg"]]);
  assert.deepEqual(type("optie").compartments.map((c) => c.id), ["voordelen", "nadelen"]);
  assert.deepEqual(STATUS_OPTIES.map((o) => o.waarde).filter(Boolean), ["voorgesteld", "aanvaard", "afgewezen", "verouderd", "vervangen"]);
  assert.deepEqual(veldtype("betrokkene").properties.find((p) => p.key === "typeLabel").opties.map((o) => o.waarde), ["", "beslisser", "geraadpleegd", "geïnformeerd"]);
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

test("de kaart: nummer links en status rechts boven de naam; het besluit in hooguit vier regels", () => {
  const leeg = besluitInhoud({ data: {} });
  assert.equal(leeg.length, 1);
  assert.equal(leeg[0].delen[0].tekst, "ADR");
  const regels = besluitInhoud({ data: { nummer: "ADR-0015", besluit: "MADR als formaat", status: "aanvaard", datum: "2026-12-03", context: "lang verhaal" } });
  assert.equal(regels[0].plek, "kop");
  assert.equal(regels[0].anker, "uiteinden");
  assert.deepEqual(regels[0].delen.map((d) => d.tekst), ["ADR-0015", "2026-12-03", "aanvaard"]);
  assert.equal(regels[1].maxRegels, BESLUIT_REGELS);
  assert.equal(regels[1].delen[0].veld, "besluit");
});

test("de motor zet de kopregel boven de naam en kapt af met …, met de hele tekst als hint", () => {
  const lang = "We leggen architectuurbeslissingen vast in de vorm van MADR en houden daarbij de overwogen opties bij als eigen elementen zodat ze in meer besluiten kunnen terugkomen en we later kunnen zien waarom iets is afgewezen en door wie dat toen is besloten.";
  const element = {
    naam: "MADR als formaat",
    data: { nummer: "ADR-0015", status: "aanvaard", besluit: lang },
    compartimenten: [{ compartmentType: "gevolgen", velden: [{ naam: "De veertien bestaande besluiten moeten worden aangevuld met de overwogen opties", fieldType: "gevolg", data: { typeLabel: "slecht" } }] }],
  };
  const et = type("besluit");
  const plan = planInhoud({
    element,
    elementType: et,
    breedte: 260,
    parameters: ADR_SHAPETYPES[0].parameters,
    fieldTypesById: Object.fromEntries(fieldTypes.map((f) => [f.id, f])),
    compartmentTypesById: Object.fromEntries(et.compartments.map((c) => [c.id, c])),
    inhoudsregels: besluitInhoud(element),
  });
  const soorten = plan.blokken.map((b) => b.soort);
  assert.equal(soorten[0], "regel"); // de kopregel
  assert.equal(soorten[1], "naam");
  assert.ok(!soorten.includes("stereotype"));
  const besluit = plan.blokken.find((b) => b.regels && b.soort === "regel");
  assert.equal(besluit.regels.length, BESLUIT_REGELS);
  assert.ok(besluit.regels.at(-1).endsWith("…"));
  assert.equal(besluit.titel, lang);
  const veld = plan.blokken.find((b) => b.soort === "veld");
  assert.ok(veld.naam.endsWith("…"));
  assert.ok(veld.titel.startsWith("De veertien bestaande besluiten"));
  assert.equal(veld.type, "slecht");
});

test("een regel met een verwijzing is een afgeleid kruisverband van het besluit", () => {
  const elements = {
    b1: {
      id: "b1",
      elementType: "besluit",
      compartimenten: [
        { compartmentType: "betrokkenen", velden: [{ naam: "Mark", fieldType: "betrokkene", data: { typeLabel: "beslisser", verwijzing: { profielId: "archimate05", elementId: "actor1" } } }] },
        { compartmentType: "beslisfactoren", velden: [{ naam: "eenvoud", fieldType: "beslisfactor", data: {} }] },
        { compartmentType: "gevolgen", velden: [{ naam: "aanvullen", fieldType: "gevolg", data: { verwijzing: { profielId: "requirements05", elementId: "req9" } } }] },
      ],
    },
  };
  const links = afgeleideKoppelingen({ profielId: "adr05", elements, elementTypes, fieldTypes });
  assert.deepEqual(links.map((l) => [l.rij.elementId, l.kolom.profielId, l.kolom.elementId, l.soort]), [
    ["b1", "archimate05", "actor1", "heeft te maken met"],
    ["b1", "requirements05", "req9", "heeft te maken met"],
  ]);
  assert.ok(links.every((l) => l.afgeleid && l.id.startsWith("afgeleid:")));
  assert.equal(new Set(links.map((l) => l.id)).size, 2);
  // Zonder de veldtypen (oude aanroep) verandert er niets.
  assert.deepEqual(afgeleideKoppelingen({ profielId: "adr05", elements, elementTypes }), []);
});
