// naarKicad.test.js — de rondreis met KiCad: een geïmporteerd blad terugschrijven.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/kicad/naarKicad.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { leesRuw, schrijfRuw, Tekst, str, takRuw, takkenRuw } from "./sexprRuw.js";
import { leesKicad } from "./leesKicad.js";
import { kicadNaarCoreModel } from "./naarCoreModel.js";
import { exporteerKicad, bronVanDiagram } from "./naarKicad.js";
import { VOORBEELD_HOOFD } from "./voorbeeld.js";
import { legDraden } from "../bedraad.js";
import { netlijstVan } from "../controle.js";

const NAAM = "voorbeeld.kicad_sch";
const importeer = (tekst = VOORBEELD_HOOFD) => kicadNaarCoreModel(leesKicad(tekst, { bestandsnaam: NAAM }));
const leden = (els) => netlijstVan(els).map((x) => [...x.leden].sort().join(" ")).filter((x) => x.includes(" ")).sort();
const metDiagram = (model, d) => ({ elements: model.elements, diagrams: { ...model.diagrams, [d.id]: d } });

test("S-expressies zonder verlies: atoom en tekst blijven verschillend, en wat je schrijft lees je terug", () => {
  const boom = leesRuw('(kicad_sch (version 20231120) (uuid "ab-12") (property "Value" "10k \\"x\\"\nregel" (at 1.27 -2.54 90)))');
  assert.equal(boom[0], "kicad_sch");
  assert.ok(takRuw(boom, "uuid")[1] instanceof Tekst);
  assert.equal(typeof takRuw(boom, "version")[1], "string");
  assert.equal(str(takRuw(boom, "property")[2]), '10k "x"\nregel');
  const tekst = schrijfRuw(boom);
  assert.match(tekst, /\(uuid "ab-12"\)/);
  assert.match(tekst, /\(at 1\.27 -2\.54 90\)/);
  assert.deepEqual(leesRuw(tekst), boom);
  // Het hele voorbeeld: schrijven en teruglezen geeft dezelfde boom.
  const groot = leesRuw(VOORBEELD_HOOFD);
  assert.deepEqual(leesRuw(schrijfRuw(groot)), groot);
});

test("rondreis zonder wijziging: het bestand komt letterlijk terug", () => {
  const model = importeer();
  const [d] = Object.values(model.diagrams);
  const bron = bronVanDiagram(model.elements, d.id);
  assert.equal(bron.naam, NAAM);
  assert.equal(bron.data.inhoud, VOORBEELD_HOOFD);
  const uit = exporteerKicad(model, d.id);
  assert.equal(uit.gewijzigd, false);
  assert.equal(uit.tekst, VOORBEELD_HOOFD);
  assert.equal(uit.bestandsnaam, NAAM);
  assert.deepEqual(uit.diagnostiek, []);
  // Een bronbestand hoort niet bij de schakeling: de netlijst kent het niet.
  assert.ok(!leden(model.elements).some((x) => x.includes(NAAM)));
});

test("een verplaatst onderdeel, een andere waarde en een andere naam staan in de export; de netlijst blijft", () => {
  const model = importeer();
  const [d0] = Object.values(model.diagrams);
  const r4 = Object.values(model.elements).find((e) => e.naam === "R4");
  const lijst = leden(model.elements);
  // R4 twee rasterstappen naar rechts en één omlaag; de draden leggen zich opnieuw (zoals het canvas doet).
  let d = { ...d0, nodes: d0.nodes.map((n) => (n.elementId === r4.id ? { ...n, position: { x: n.position.x + 20, y: n.position.y + 10 } } : n)) };
  const gelegd = legDraden([r4.id], metDiagram(model, d), d.id);
  if (gelegd) d = gelegd.diagrammen[d.id];
  const elements = { ...model.elements, [r4.id]: { ...r4, naam: "R40", data: { ...r4.data, waarde: "22k" } } };
  const uit = exporteerKicad({ elements, diagrams: { [d.id]: d } }, d.id);
  assert.equal(uit.gewijzigd, true);
  assert.deepEqual(uit.diagnostiek.filter((x) => x.niveau === "fout"), [], JSON.stringify(uit.diagnostiek));

  // In het bestand: het symbool is 2,54 mm naar rechts en 1,27 mm omlaag, met de nieuwe tekst.
  const plek = (tekst, ref) => {
    const sym = takkenRuw(leesRuw(tekst), "symbol").find((s) => takkenRuw(s, "property").some((p) => str(p[1]) === "Reference" && str(p[2]) === ref));
    const at = takRuw(sym, "at");
    return { x: Number(at[1]), y: Number(at[2]), waarde: str(takkenRuw(sym, "property").find((p) => str(p[1]) === "Value")[2]) };
  };
  const [was, nu] = [plek(VOORBEELD_HOOFD, "R4"), plek(uit.tekst, "R40")];
  assert.ok(Math.abs(nu.x - was.x - 2.54) < 0.001 && Math.abs(nu.y - was.y - 1.27) < 0.001, JSON.stringify([was, nu]));
  assert.equal(nu.waarde, "22k");

  // Teruggelezen: dezelfde schakeling (op de nieuwe naam na), en het onderdeel staat waar het hier stond.
  const terug = importeer(uit.tekst);
  assert.deepEqual(leden(terug.elements), lijst.map((x) => x.replace(/\bR4:/g, "R40:")).map((x) => x.split(" ").sort().join(" ")).sort());
  const r40 = Object.values(terug.elements).find((e) => e.naam === "R40");
  assert.equal(r40.id, r4.id, "dezelfde identiteit (de uuid uit KiCad)");
  assert.equal(r40.data.waarde, "22k");
  const [dt] = Object.values(terug.diagrams);
  assert.deepEqual(dt.nodes.find((n) => n.elementId === r4.id).position, d.nodes.find((n) => n.elementId === r4.id).position);
  // Nog een keer exporteren vanuit de teruggelezen stand: er is niets meer te doen.
  assert.equal(exporteerKicad(terug, dt.id).gewijzigd, false);
});

test("een onderdeel uit het model gehaald verdwijnt uit de export; wat hier is toegevoegd wordt gemeld", () => {
  const model = importeer();
  const [d0] = Object.values(model.diagrams);
  const r4 = Object.values(model.elements).find((e) => e.naam === "R4");
  const weg = new Set([r4.id, ...Object.values(model.elements).filter((e) => e.data?.randVan === r4.id || (e.elementType === "draad" && String(e.source).startsWith(r4.id))).map((e) => e.id)]);
  const elements = Object.fromEntries(Object.entries(model.elements).filter(([id]) => !weg.has(id)));
  const nieuw = { id: "hier_r9", naam: "R9", elementType: "weerstand", compartimenten: [], data: {} };
  const p9 = { id: "hier_r9_p1", naam: "1", elementType: "pootje", compartimenten: [], data: { randVan: "hier_r9", nummer: "1" } };
  const d = { ...d0, nodes: [...d0.nodes.filter((n) => !weg.has(n.elementId)), { elementId: "hier_r9", position: { x: 50, y: 50 }, size: { width: 60, height: 20 } }, { elementId: "hier_r9_p1", position: { x: -3, y: 7 }, size: { width: 6, height: 6 } }] };
  const uit = exporteerKicad({ elements: { ...elements, hier_r9: nieuw, hier_r9_p1: p9 }, diagrams: { [d.id]: d } }, d.id);
  assert.equal(uit.gewijzigd, true);
  assert.ok(!/"R4"/.test(uit.tekst), "R4 staat er niet meer in");
  assert.match(uit.diagnostiek.map((x) => x.tekst).join("\n"), /toegevoegd en staan nog niet in de export: R9/);
  // Een diagram dat niet uit KiCad komt: een duidelijke fout.
  assert.throws(() => exporteerKicad({ elements: {}, diagrams: { x: { id: "x", nodes: [] } } }, "x"), /komt niet uit een KiCad-schema/);
});
