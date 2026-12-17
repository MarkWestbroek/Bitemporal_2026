import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { paneelDiagramType, elementTypes } from "./descriptor.js";
import { controleerControl, controleerRealisatie, CONTROLS, inhoudVan, moduleVan, sleutelVan } from "./controle.js";
import { modelUitPaneel, panelenUitModel, paneelUitModel, SOORT } from "./omzetten.js";
import { STEM } from "../../studio/simulatie-weergaven/panelen.js";
import { tekenDiagram } from "../../diagramcore/tekenaar/index.js";
import { getDiagramType, registreerDiagramType, valideerDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { afgeleideKoppelingen } from "../../diagramcore/model/afgeleideKoppelingen.js";

registreerDiagramType(paneelDiagramType);
// iconen.jsx laadt niet in node: als tekst lezen.
const ICONEN = fs.readFileSync(new URL("./iconen.jsx", import.meta.url), "utf8");
const koppel = (aan, poort) => ({ profielId: "schakeling05", elementId: poort ? `stem:${aan}.1` : `stem:${aan}` });
const stem = () => modelUitPaneel(STEM, { koppel });

test("paneel: het profiel is geldig, en elke soort control heeft een icoon en een weergave", () => {
  assert.deepEqual(valideerDiagramType(paneelDiagramType), []);
  for (const c of CONTROLS) {
    assert.ok(elementTypes.some((t) => t.id === c && t.erft === "control"), c);
    assert.ok(SOORT[c], c);
    assert.ok(ICONEN.includes(`"paneel-${c}": (`), c);
  }
});

test("paneel: de stem gaat heen en terug: dezelfde fronts, controls, poorten, omkering en waarden", () => {
  const [p, ...rest] = panelenUitModel(stem());
  assert.equal(rest.length, 0);
  const zonderMaat = (fronts) => fronts.map((f) => ({ ...f, id: undefined, vakken: f.vakken, controls: Object.fromEntries(Object.entries(f.controls).map(([k, { x, y, maat }]) => [k, { x, y, maat: maat === "medium" ? undefined : maat }])) }));
  assert.deepEqual(zonderMaat(p.paneel.fronts).map((f) => JSON.parse(JSON.stringify(f))), zonderMaat(STEM.fronts).map((f) => JSON.parse(JSON.stringify(f))));
  assert.equal(p.paneel.id, "stem"); // dus ook dezelfde patches
  assert.deepEqual(p.paneel.controls, STEM.controls);
  assert.deepEqual(p.paneel.poorten, STEM.poorten);
  assert.equal(p.paneel.gemetenBij, STEM.gemetenBij);
  assert.equal(p.koppeling.attack.elementId, "stem:P1");
  assert.equal(p.koppeling["poort:uit"].elementId, "stem:UIT.1");
});

test("paneel: een control mag op een front ontbreken, en een front zonder plaat telt niet", () => {
  const s = stem();
  const { paneel } = paneelUitModel(s, "paneel_stem_module", null);
  assert.deepEqual(paneel.fronts.map((f) => [f.naam, Object.keys(f.controls).length]), [["Spelen", 8], ["Alles", 10]]);
  assert.equal(paneelUitModel({ ...s, diagrams: { k: s.diagrams.paneel_stem_koppeling } }, "paneel_stem_module", null), null);
});

test("paneel: de boom: controls zitten in hun vak, en dat in de module", () => {
  const { elements } = stem();
  assert.equal(elements["paneel_stem_vak_envelop_bevat_paneel_stem_attack"].target, "paneel_stem_attack");
  assert.equal(moduleVan("paneel_stem_attack", elements), "paneel_stem_module");
  assert.equal(inhoudVan("paneel_stem_module", elements).length, 5 + 10 + 5);
});

test("paneel: een regel in de realisatie is vanzelf een kruisverband naar het schema", () => {
  const dt = getDiagramType("paneel");
  const links = afgeleideKoppelingen({ profielId: "paneel05", elements: stem().elements, elementTypes: dt.elementTypes, fieldTypes: dt.fieldTypes });
  assert.equal(links.length, 15);
  assert.ok(links.some((l) => l.kolom.profielId === "schakeling05" && l.kolom.elementId === "stem:P7" && l.soort === "realiseert"));
});

test("paneel: sleutels uit de naam, en de meldingen", () => {
  assert.equal(sleutelVan({ naam: "LFO aan", data: {} }), "lfoAan");
  assert.equal(sleutelVan({ naam: "Één/twee", data: {} }), "eenTwee");
  assert.equal(sleutelVan({ naam: "Cutoff", data: { sleutel: "afsnijfrequentie" } }), "afsnijfrequentie");
  const { elements } = stem();
  const meld = (id, els = elements) => controleerControl(els[id], { elements: els }).map((m) => m.tekst);
  assert.deepEqual(meld("paneel_stem_attack"), []);
  assert.deepEqual(controleerRealisatie(elements.paneel_stem_realisatie, { elements }), []);
  const dubbel = { ...elements, paneel_stem_decay: { ...elements.paneel_stem_decay, data: { sleutel: "attack" } } };
  assert.match(meld("paneel_stem_attack", dubbel)[0], /ook die van Decay/);
  const los = { ...elements, nieuw: { id: "nieuw", naam: "Los", elementType: "draaiknop", data: {} } };
  assert.match(meld("nieuw", los)[0], /nog niet bij een module/);
  const r = structuredClone(elements.paneel_stem_realisatie);
  r.compartimenten[0].velden[0].data.onderdeel = null;
  const half = { ...elements, paneel_stem_realisatie: r };
  assert.match(meld("paneel_stem_attack", half)[0], /hangt hier nog niets aan/);
  assert.match(controleerRealisatie(r, { elements: half })[0].tekst, /kies het onderdeel/);
});

test("paneel: een front tekent: plaat, vakken en controls, met leesbare namen op de plaat", () => {
  const s = stem();
  const uit = tekenDiagram({ diagram: s.diagrams.paneel_stem_front_alles, elements: s.elements, descriptor: getDiagramType("paneel"), controleer: true });
  assert.deepEqual(uit.terugval, []);
  const tekst = JSON.stringify(uit.boom);
  for (const naam of ["Cutoff", "Envelop", "UIT", "audio uit", "Stemming"]) assert.ok(tekst.includes(`"${naam}"`), naam);
  assert.ok(uit.viewBox.w >= 680 && uit.viewBox.h >= 312);
});
