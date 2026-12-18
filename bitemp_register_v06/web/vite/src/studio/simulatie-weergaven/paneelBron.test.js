import { test } from "node:test";
import assert from "node:assert/strict";
import { panelenBij, paneelModelVoor, namenUitSchema } from "./paneelBron.js";
import { paneelUitSchema, poortUitNaam } from "../../diagramprofielen/paneel/uitSchema.js";
import { STEM } from "./panelen.js";
import { modelUitPaneel } from "../../diagramprofielen/paneel/omzetten.js";
import { VOORBEELDEN } from "../../diagramprofielen/schakeling/voorbeelden/schakelingen.js";
import { bouwProject } from "../../../../../docs/schematics/bouw.mjs";

const voorbeeld = (id) => VOORBEELDEN.find((v) => v.id === id);
const ids = (v) => v.diagram.nodes.map((n) => n.elementId);
const koppel = (aan, poort) => ({ profielId: "schakeling05", elementId: `vb:stem:${aan}${poort ? ".1" : ""}` });

test("paneelbron: zonder paneel in het model geldt het vaste paneel, met dezelfde fronts en controls", () => {
  const v = voorbeeld("stem");
  const [p, ...rest] = panelenBij(v.elements, ids(v), null);
  assert.equal(rest.length, 0);
  assert.equal(p.uitModel, false);
  assert.equal(p.gemeten, true);
  assert.equal(p.paneel.id, "stem");
  assert.deepEqual(p.paneel.controls, STEM.controls);
  assert.deepEqual(p.paneel.fronts.map((f) => f.naam), ["Spelen", "Alles"]);
  assert.equal(v.elements[p.controls.afsnijfrequentie].naam, "P7");
  assert.equal(panelenBij(voorbeeld("fuzz").elements, ids(voorbeeld("fuzz")), null).length, 0);
});

test("paneelbron: een realisatie in het model gaat voor, op id en niet op naam", () => {
  const v = voorbeeld("stem");
  const staat = modelUitPaneel({ ...STEM, naam: "Mijn stem" }, { koppel });
  const [p] = panelenBij(v.elements, ids(v), staat);
  assert.equal(p.uitModel, true);
  assert.equal(p.paneel.naam, "Mijn stem");
  assert.equal(p.controls.attack, "vb:stem:P1");
  assert.equal(p.poorten.uit, "vb:stem:UIT.1");
  assert.equal(p.gemeten, true);
  // Een schema waar deze realisatie niet naar wijst, krijgt dit paneel niet.
  const f = voorbeeld("fuzz");
  assert.deepEqual(panelenBij(f.elements, ids(f), staat), []);
});

test("paneelbron: wat niet gekoppeld is blijft weg, een hele aansluiting mag ook, en een ander project telt niet", () => {
  const f = voorbeeld("fuzz");
  const paneel = {
    id: "fuzz", naam: "Fuzz",
    controls: { fuzz: { naam: "Fuzz", soort: "knob", aan: "P1" }, volume: { naam: "Volume", soort: "slider", aan: "P2" }, los: { naam: "Los", soort: "toggle", aan: "" } },
    poorten: { uit: { naam: "UIT", richting: "uit", signaal: "audio", aan: "UIT" } },
    fronts: [{ id: "voor", naam: "Voorkant", breedte: 60, hoogte: 40, vakken: [], controls: { fuzz: { x: 10, y: 10 }, volume: { x: 30, y: 15 }, los: { x: 45, y: 10 } }, poorten: { uit: { x: 50, y: 30 } } }],
  };
  const maak = (extra) => modelUitPaneel(paneel, { koppel: (aan) => (aan ? { profielId: "schakeling05", elementId: `vb:fuzz:${aan}`, ...extra } : null) });
  const [p] = panelenBij(f.elements, ids(f), maak({}));
  assert.deepEqual(p.controls, { fuzz: "vb:fuzz:P1", volume: "vb:fuzz:P2" });
  assert.equal(p.poorten.uit, "vb:fuzz:UIT.1");
  assert.equal(p.gemeten, false); // niets gemeten: procenten
  assert.deepEqual(panelenBij(f.elements, ids(f), maak({ projectId: "elders" })), []);
});

test("paneelbron: het project Schematics heeft het paneel van de stem, gekoppeld aan zijn schema", () => {
  const { schakeling05, paneel05 } = bouwProject().profielen;
  const stem = schakeling05.diagrams.vb_stem_diagram;
  const [p] = panelenBij(schakeling05.elements, stem.nodes.map((n) => n.elementId), paneel05);
  assert.equal(p.uitModel, true);
  assert.equal(Object.keys(p.controls).length, 10);
  assert.equal(Object.keys(p.poorten).length, 5);
  assert.equal(p.gemeten, true);
});

test("paneel uit een schema: de fuzz krijgt een knop per potmeter en een poort per stekker, en speelt meteen", () => {
  const f = voorbeeld("fuzz");
  assert.equal(panelenBij(f.elements, ids(f), null).length, 0);
  const m = paneelModelVoor(f.elements, ids(f), { naam: "Fuzz", prefix: "pan_fuzz" });
  assert.equal(m.vast, false);
  const [p] = panelenBij(f.elements, ids(f), m.staat);
  assert.equal(p.id, m.realisatieId);
  assert.equal(p.paneel.naam, "Fuzz");
  const potmeters = ids(f).filter((id) => f.elements[id].elementType === "potmeter");
  assert.ok(potmeters.length >= 2);
  assert.deepEqual(Object.values(p.controls).sort(), potmeters.sort());
  assert.ok(Object.values(p.paneel.controls).every((c) => c.soort === "knob"));
  assert.equal(p.poorten.uit, "vb:fuzz:UIT.1");
  assert.equal(p.paneel.poorten.uit.richting, "uit");
  assert.equal(p.gemeten, false);
  // Alles ligt op de plaat, en niets op dezelfde plek.
  const [front] = p.paneel.fronts;
  const plekken = [...Object.values(front.controls), ...Object.values(front.poorten)];
  assert.ok(plekken.every((q) => q.x > 0 && q.x < front.breedte && q.y > 0 && q.y < front.hoogte));
  assert.equal(new Set(plekken.map((q) => `${q.x},${q.y}`)).size, plekken.length);
});

test("paneel uit een schema: de naam komt uit de functie, en dezelfde naam twee keer geeft twee sleutels", () => {
  const elements = {
    a: { id: "a", naam: "P1", elementType: "potmeter", data: { functie: "attack" } },
    b: { id: "b", naam: "P2", elementType: "potmeter", data: { functie: "attack" } },
    c: { id: "c", naam: "S1", elementType: "schakelaar", data: {} },
    d: { id: "d", naam: "D1", elementType: "diode", data: { bibliotheek: "LED:rood" } },
    e: { id: "e", naam: "R1", elementType: "weerstand", data: {} },
  };
  const u = paneelUitSchema(elements, Object.keys(elements), { naam: "Proef" });
  assert.deepEqual(u.controls, { attack: "a", attack2: "b", s1: "c", d1: "d" });
  assert.deepEqual(Object.values(u.paneel.controls).map((c) => c.soort), ["knob", "knob", "toggle", "led"]);
  const m = paneelModelVoor(elements, Object.keys(elements), { naam: "Proef", prefix: "x" });
  const regels = m.staat.elements[m.realisatieId].compartimenten[0].velden.map((v) => [v.data.typeLabel, v.data.onderdeel.elementId]);
  assert.deepEqual(regels, [["P1", "a"], ["P2", "b"], ["S1", "c"], ["D1", "d"]]);
  assert.equal(paneelUitSchema({ e: elements.e }, ["e"]), null);
  assert.deepEqual(poortUitNaam("Gate in"), { richting: "in", signaal: "gate" });
  assert.deepEqual(poortUitNaam("CV"), { richting: "in", signaal: "cv" });
});

test("paneel uit een schema: de stem houdt haar vaste paneel, met fronts en gemeten waarden", () => {
  const v = voorbeeld("stem");
  const m = paneelModelVoor(v.elements, ids(v), { naam: "Stem", prefix: "pan_stem" });
  assert.equal(m.vast, true);
  const [p] = panelenBij(v.elements, ids(v), m.staat);
  assert.equal(p.uitModel, true);
  assert.equal(p.gemeten, true);
  assert.deepEqual(p.paneel.fronts.map((f) => f.naam), ["Spelen", "Alles"]);
  assert.equal(p.controls.attack, "vb:stem:P1");
});

test("namen uit het schema: wie nog P1 heet krijgt de functie, een eigen naam en de sleutel blijven", () => {
  const elements = {
    a: { id: "a", naam: "P1", elementType: "potmeter", data: {} },
    b: { id: "b", naam: "P2", elementType: "potmeter", data: {} },
    c: { id: "c", naam: "P3", elementType: "potmeter", data: {} },
  };
  const m = paneelModelVoor(elements, Object.keys(elements), { naam: "Filter", prefix: "x" });
  // Zonder functies valt er niets bij te werken.
  assert.deepEqual(namenUitSchema(m.staat.elements, m.realisatieId, elements).namen, []);
  // Daarna vul je functies in, en hernoem je één knop zelf.
  const later = { ...elements, a: { ...elements.a, data: { functie: "cutoff" } }, b: { ...elements.b, data: { functie: "resonance" } }, c: { ...elements.c, data: { functie: "drive" } } };
  const model = { ...m.staat.elements, x_p3: { ...m.staat.elements.x_p3, naam: "Vervorming" } };
  const { zet, namen } = namenUitSchema(model, m.realisatieId, later);
  assert.deepEqual(namen, [{ van: "P1", naar: "cutoff" }, { van: "P2", naar: "resonance" }]);
  assert.equal(zet.x_p1.naam, "cutoff");
  assert.equal(zet.x_p1.data.sleutel, "p1");
  assert.equal(zet.x_p3, undefined);
  assert.deepEqual(zet[m.realisatieId].compartimenten[0].velden.map((v) => v.naam), ["cutoff", "resonance", "P3"]);
  // Het paneel speelt daarna onder de nieuwe naam, met dezelfde koppeling.
  const [p] = panelenBij(later, Object.keys(later), { elements: { ...model, ...zet }, diagrams: m.staat.diagrams });
  assert.equal(p.paneel.controls.p1.naam, "cutoff");
  assert.equal(p.controls.p1, "a");
  // Nog een keer: niets meer te doen.
  assert.deepEqual(namenUitSchema({ ...model, ...zet }, m.realisatieId, later).namen, []);
});
