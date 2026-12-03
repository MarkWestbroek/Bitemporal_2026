// archimate4.test.js — 42 concepten, elk 3.2-type bestaat (concept of specialisatie), relaties met
// multipliciteit, descriptor geldig.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/archimate4/archimate4.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { valideerDiagramType, verbindingsregelsVan } from "../../diagramcore/types/typeRegistry.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../diagramcore/types/erfenis.js";
import { valideerElement } from "../../diagramcore/model/validatie.js";
import { vindConnectorTypes } from "../../diagramcore/canvas/materialiseerConnectoren.js";
import { ELEMENTEN as ELEMENTEN_32 } from "../archimate/elementen.js";
import { archimate4DiagramType, geldigeMultipliciteit, magVolgensTabel, SPECIALISATIE_SHAPE } from "./descriptor.js";
import { CONCEPTEN, SPECIALISATIES, SPECIALISATIE_VAN, DOMEINEN } from "./elementen.js";
import { ORDE, LETTER, cel, magRelatie } from "./relatietabel.js";

const genormaliseerd = () => {
  const dt = kopieVoorNormalisatie(archimate4DiagramType);
  assert.deepEqual(normaliseerErfenis(dt), []);
  return dt;
};
const type = (dt, id) => dt.elementTypes.find((t) => t.id === id);

test("descriptor is geldig", () => {
  assert.deepEqual(valideerDiagramType(archimate4DiagramType), []);
});

test("42 concepten, verdeeld over de zeven domeinen zoals de specificatie", () => {
  assert.equal(CONCEPTEN.length, 42);
  const dt = genormaliseerd();
  const tel = Object.fromEntries(DOMEINEN.map((d) => [d, CONCEPTEN.filter(([id]) => type(dt, id).facetten?.domein === d).length]));
  assert.deepEqual(tel, { motivatie: 9, strategie: 4, common: 9, business: 4, applicatie: 3, technologie: 10, implementatie: 3 });
});

test("elk 3.2-type bestaat ook hier: 36 als concept, 24 als specialisatie", () => {
  const dt = genormaliseerd();
  assert.equal(SPECIALISATIES.length, 24);
  for (const [id] of ELEMENTEN_32) assert.ok(type(dt, id), id);
  const concepten = new Set(CONCEPTEN.map(([id]) => id));
  for (const [id, ouder] of Object.entries(SPECIALISATIE_VAN)) assert.ok(concepten.has(ouder), `${id} → ${ouder}`);
  // De zeven verwijderde concepten van bijlage E.4 (interactie telt drie keer) plus het implementatie-event.
  for (const id of ["business-interactie", "app-interactie", "tech-interactie", "constraint", "contract", "gap", "representatie", "implementatie-event"]) {
    assert.ok(SPECIALISATIE_VAN[id], id);
  }
});

test("een specialisatie: stereotype, eigen domeinkleur, erft van het generieke concept", () => {
  const dt = genormaliseerd();
  const dienst = type(dt, "business-service");
  assert.equal(dienst.erft, "service");
  assert.equal(dienst.stereotype, "«Business service»");
  assert.equal(dienst.shape, SPECIALISATIE_SHAPE);
  assert.equal(dienst.facetten.domein, "business");
  assert.equal(type(dt, "service").facetten.domein, "common");
  assert.equal(type(dt, "service").shape, "archimate-box");
  assert.equal(type(dt, "constraint").erft, "requirement");
});

test("relaties: de elf van 3.2, met multipliciteit op beide uiteinden", () => {
  const dt = genormaliseerd();
  const relaties = dt.elementTypes.filter((t) => t.isConnector && t.aard);
  assert.equal(relaties.length, 11);
  const bediening = type(dt, "bediening");
  assert.deepEqual(bediening.properties.map((p) => p.key), ["multipliciteitBron", "multipliciteitDoel"]);
  assert.deepEqual(type(dt, "toegang").properties.map((p) => p.key), ["toegang", "multipliciteitBron", "multipliciteitDoel"]);
  const labels = bediening.hooks.edgeLabels({ data: { multipliciteitBron: "1", multipliciteitDoel: "0..*" } });
  assert.deepEqual(labels.kaal.map((l) => [l.zijde, l.delen[0].tekst]), [["bron", "1"], ["doel", "0..*"]]);
  // Het eigen label van toegang (lezen/schrijven) blijft ernaast staan.
  assert.equal(type(dt, "toegang").hooks.edgeLabels({ data: { toegang: "r", multipliciteitDoel: "*" } }).kaal.length, 2);
  assert.deepEqual(valideerElement(bediening, { data: { multipliciteitBron: "1..1" } }).map((m) => m.niveau), ["waarschuwing"]);
  assert.deepEqual(valideerElement(bediening, { data: { multipliciteitBron: "1..*" } }), []);
});

test("multipliciteit volgens §5.6", () => {
  for (const goed of ["", "*", "1", "12", "0..1", "1..*", "2..5", "0..*"]) assert.ok(geldigeMultipliciteit(goed), goed);
  for (const fout of ["0", "n", "1..1", "5..2", "1.5", "-1", "..3"]) assert.ok(!geldigeMultipliciteit(fout), fout);
});

// ── Fase 2: de relatietabel ─────────────────────────────────────────────────────────────────────

/** Zoals het canvas beslist: de verbindingsregels én de hook magVerbinden. */
const mag = (dt, relatie, van, naar) => {
  const t = type(dt, relatie);
  return verbindingsregelsVan(t).some((r) => r.bron.includes(van) && r.doel.includes(naar)) && t.hooks.magVerbinden({ elementType: van }, { elementType: naar }) !== false;
};

test("relatietabel: 42 × 42 cellen, elke cel met een O, letters in de volgorde van de tabel", () => {
  assert.equal(ORDE.length, 42);
  assert.deepEqual([...ORDE].sort(), CONCEPTEN.map(([id]) => id).sort());
  let direct = 0;
  for (const van of ORDE) {
    for (const naar of ORDE) {
      const c = cel(van, naar);
      assert.ok(c.includes("O"), `${van} → ${naar}: ${c}`);
      const hoofd = [...c].filter((ch) => ch === ch.toUpperCase());
      const klein = [...c].filter((ch) => ch !== ch.toUpperCase());
      assert.equal(c, [...hoofd].sort().join("") + [...klein].sort().join(""), `${van} → ${naar}`);
      assert.ok([...c].every((ch) => LETTER[ch.toLowerCase()]), c);
      assert.equal(new Set(c.toLowerCase()).size, c.length, c);
      direct += hoofd.length - 1;
    }
  }
  assert.equal(direct, 668); // directe relaties buiten de associatie
});

test("relatietabel: steekproef tegen het metamodel van de specificatie", () => {
  // Proces realiseert service, niet andersom; actor → rol → proces is toewijzing.
  assert.ok(magRelatie("realisatie", "proces", "service", { direct: true }));
  assert.ok(!magRelatie("realisatie", "service", "proces"));
  assert.ok(magRelatie("toewijzing", "business-actor", "rol", { direct: true }));
  assert.ok(magRelatie("toewijzing", "rol", "proces", { direct: true }));
  // Nieuw in 4 (bijlage E.4): toewijzing aan passieve structuur; realisatie van structuur naar pad.
  assert.ok(magRelatie("toewijzing", "app-component", "data-object", { direct: true }));
  assert.ok(magRelatie("toewijzing", "business-actor", "business-object", { direct: true }));
  assert.ok(magRelatie("realisatie", "node", "pad", { direct: true }));
  assert.ok(!magRelatie("aggregatie", "pad", "node"));
  // Motivatie: beïnvloeding onderling, realisatie van requirement naar outcome; geen trigger.
  assert.ok(magRelatie("beinvloeding", "driver", "goal", { direct: true }));
  assert.ok(magRelatie("realisatie", "requirement", "outcome", { direct: true }));
  assert.ok(!magRelatie("trigger", "goal", "outcome"));
  // Afgeleid mag ook: een actor triggert een proces (via zijn toewijzing).
  assert.ok(magRelatie("trigger", "business-actor", "proces") && !magRelatie("trigger", "business-actor", "proces", { direct: true }));
});

test("de tabel beslist op het canvas: een specialisatie volgt haar concept; associatie en junction overal", () => {
  const dt = genormaliseerd();
  assert.ok(mag(dt, "realisatie", "proces", "service"));
  assert.ok(mag(dt, "realisatie", "business-proces", "business-service"), "specialisaties volgen hun concept");
  assert.ok(mag(dt, "realisatie", "business-interactie", "app-service"));
  assert.ok(!mag(dt, "realisatie", "business-service", "business-proces"));
  assert.ok(!mag(dt, "trigger", "goal", "outcome"));
  assert.ok(mag(dt, "realisatie", "constraint", "outcome"), "constraint is een requirement");
  for (const [van, naar] of [["goal", "node"], ["contract", "gap"], ["junction", "proces"], ["proces", "junction"]]) assert.ok(mag(dt, "associatie", van, naar), `${van} → ${naar}`);
  assert.ok(mag(dt, "trigger", "junction", "business-proces") && mag(dt, "trigger", "event", "junction"));
  // Eén verbindingsregel per relatie (het Profiel-ontwerp tekent elk paar als lijn); de tabel zit in de hook.
  for (const r of dt.elementTypes.filter((t) => t.isConnector && t.aard)) assert.equal(verbindingsregelsVan(r).length, 1, r.id);
  assert.equal(magVolgensTabel("realisatie", "kader", "proces"), true, "buiten de tabel: de regels beslissen");
});

test("het canvas biedt bij verbinden alleen de relaties van de tabel", () => {
  const dt = genormaliseerd();
  const aanbod = (van, naar) => vindConnectorTypes(dt, { id: "a", elementType: van }, { id: "b", elementType: naar }).map((t) => t.id).filter((id) => type(dt, id).aard).sort();
  // Goal → outcome: de cel is "NO" (beïnvloeding en associatie).
  assert.deepEqual(aanbod("goal", "outcome"), ["associatie", "beinvloeding"]);
  // Business proces → business service: als proces → service ("ORftv").
  assert.deepEqual(aanbod("business-proces", "business-service"), ["associatie", "bediening", "realisatie", "stroom", "trigger"]);
  // Naar een junction: alle elf.
  assert.equal(aanbod("goal", "junction").length, 11);
});
