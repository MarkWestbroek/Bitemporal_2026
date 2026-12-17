// functie.test.js — wat een onderdeel doet, als label en als veld in KiCad (Schakeling 1.38.0).
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/functie.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { functieTekst } from "./functie.js";
import { naarSpice } from "./spice.js";
import { VOORBEELDEN } from "./voorbeelden/schakelingen.js";
import { VOORBEELD_HOOFD } from "./kicad/voorbeeld.js";
import { leesRuw } from "./kicad/sexprRuw.js";
import { leesKicad } from "./kicad/leesKicad.js";
import { kicadNaarCoreModel } from "./kicad/naarCoreModel.js";
import { exporteerKicad } from "./kicad/naarKicad.js";
import { draaiGeimporteerd } from "./kicad/draaiKicad.js";
import { vergelijkKicad } from "./kicad/bijwerken.js";

const maat = { w: 60, h: 30 };
const el = (data = {}) => ({ id: "P1", naam: "P1", elementType: "potmeter", data: { waarde: "1M", functie: "attack", ...data } });
const t = (rol, x, y, meer = {}) => ({ rol, x, y, anker: "middle", ...meer });
const plek = (f) => f && [f.x, f.y, f.anker];

test("de plek volgt uit naam en waarde: eronder, erboven of ernaast", () => {
  assert.deepEqual(plek(functieTekst(el(), maat, [t("naam", 30, -8), t("waarde", 30, 38)])), [30, 50, "middle"]);
  // Naam en waarde naast het symbool, onder elkaar.
  assert.deepEqual(plek(functieTekst(el(), maat, [t("naam", 66, 8, { anker: "start" }), t("waarde", 66, 22, { anker: "start" })])), [66, 34, "start"]);
  // Beide erboven: de functie daar weer boven.
  assert.deepEqual(plek(functieTekst(el(), maat, [t("naam", 30, -22), t("waarde", 30, -9)])), [30, -34, "middle"]);
  // Zonder waarde telt de lege plek van de waarde niet.
  assert.deepEqual(plek(functieTekst(el({ waarde: "" }), maat, [t("naam", 30, -8), t("waarde", 30, 38)])), [30, -20, "middle"]);
  // Staande tekst: de volgende regel staat ernaast.
  const staand = functieTekst(el(), maat, [t("naam", 66, 15, { staand: true }), t("waarde", 78, 15, { staand: true })]);
  assert.deepEqual([staand.x, staand.y, staand.staand], [90, 15, true]);
  // Een plek uit KiCad gaat voor; zonder functie is er geen label.
  assert.deepEqual(plek(functieTekst(el(), maat, [t("naam", 30, -8), t("functie", 5, 6, { anker: "end" })])), [5, 6, "end"]);
  for (const leeg of [undefined, "", "  "]) assert.equal(functieTekst(el({ functie: leeg }), maat, []), null);
});

/** Een model met bij dit onderdeel deze functie. */
const met = (model, id, functie) => ({ ...model, elements: { ...model.elements, [id]: { ...model.elements[id], data: { ...model.elements[id].data, functie } } } });
const lees = (uit) => kicadNaarCoreModel(leesKicad(uit.tekst, { bestandsnaam: uit.bestandsnaam }));
const label = (e) => functieTekst(e, { w: e.data.symbool.w, h: e.data.symbool.h }, e.data.symbool.teksten);
const zelfdePlek = (a, b) => {
  assert.equal(a.anker, b.anker);
  assert.equal(!!a.staand, !!b.staand);
  assert.ok(Math.abs(a.x - b.x) < 0.2 && Math.abs(a.y - b.y) < 0.2, `${a.x},${a.y} tegen ${b.x},${b.y}`);
};

test("een hier getekend schema: de functie gaat als zichtbaar veld naar KiCad en komt op dezelfde plek terug", () => {
  const v = VOORBEELDEN.find((x) => x.id === "led-dimmer");
  const basis = { elements: v.elements, diagrams: { [v.diagram.id]: v.diagram } };
  const delen = Object.values(v.elements).filter((e) => e.data?.symbool && e.elementType !== "subschakeling");
  let model = basis;
  for (const e of delen) model = met(model, e.id, `doel ${e.naam}`);
  const uit = exporteerKicad(model, v.diagram.id);
  assert.deepEqual(uit.diagnostiek, []);
  assert.equal(uit.tekst.match(/\(property "Functie"/g).length, delen.length);
  const terug = lees(uit);
  for (const e of delen) {
    assert.equal(terug.elements[e.id].data.functie, `doel ${e.naam}`);
    zelfdePlek(label(terug.elements[e.id]), label(model.elements[e.id]));
  }
  assert.doesNotMatch(exporteerKicad(basis, v.diagram.id).tekst, /"Functie"/);
  assert.equal(naarSpice(model.elements).tekst, naarSpice(v.elements).tekst);
});

test("een onderdeel uit KiCad: erbij, anders en weg; ook gedraaid op de plek van het scherm", () => {
  const model = kicadNaarCoreModel(leesKicad(VOORBEELD_HOOFD, { bestandsnaam: "voorbeeld.kicad_sch" }));
  const [d] = Object.values(model.diagrams);
  const id = Object.values(model.elements).find((e) => e.naam === "R4").id;
  const erbij = met(model, id, "volume");
  const uit = exporteerKicad(erbij, d.id);
  assert.equal(uit.gewijzigd, true);
  const terug = lees(uit);
  assert.equal(terug.elements[id].data.functie, "volume");
  zelfdePlek(label(terug.elements[id]), label(erbij.elements[id]));
  assert.equal(exporteerKicad(terug, d.id).tekst, uit.tekst, "zonder wijziging blijft het bestand gelijk");
  assert.equal(lees(exporteerKicad(met(terug, id, "toon"), d.id)).elements[id].data.functie, "toon");
  assert.deepEqual(leesRuw(exporteerKicad(met(terug, id, ""), d.id).tekst), leesRuw(VOORBEELD_HOOFD), "weghalen geeft het bestand van voor het veld");
  // Gedraaid: KiCad draait velden met het symbool mee, dus hoek en uitlijning moeten kloppen.
  for (const hoe of [{ kwartslag: 1 }, { kwartslag: 2 }, { kwartslag: -1 }, { spiegel: true }]) {
    const r = draaiGeimporteerd(erbij.elements[id], hoe, erbij, d.id);
    const gedraaid = { elements: { ...erbij.elements, ...r.zet }, diagrams: { ...erbij.diagrams, ...r.diagrammen } };
    const na = lees(exporteerKicad(gedraaid, d.id));
    zelfdePlek(label(na.elements[id]), label(gedraaid.elements[id]));
  }
});

test("opnieuw importeren: zonder veld in KiCad blijft de functie staan, een leeg veld haalt haar weg", () => {
  const model = kicadNaarCoreModel(leesKicad(VOORBEELD_HOOFD, { bestandsnaam: "voorbeeld.kicad_sch" }));
  const [d] = Object.values(model.diagrams);
  const id = Object.values(model.elements).find((e) => e.naam === "R4").id;
  const uit = exporteerKicad(met(model, id, "volume"), d.id);
  const leeg = kicadNaarCoreModel(leesKicad(uit.tekst.replace('"Functie" "volume"', '"Functie" ""'), { bestandsnaam: "voorbeeld.kicad_sch" }));
  assert.equal(leeg.elements[id].data.functie, "");
  assert.equal("functie" in model.elements[id].data, false);
  assert.ok(vergelijkKicad(leeg, met(model, id, "volume")).elementen.gewijzigd.some((r) => r.bestaandId === id));
});
