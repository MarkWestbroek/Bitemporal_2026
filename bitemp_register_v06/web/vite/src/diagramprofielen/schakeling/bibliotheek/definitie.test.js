// definitie.test.js — de onderdeeldefinitie (bibliotheek, stap 1): pootjes, afgeleid symbool,
// controle, versie, en wat de export naar KiCad vraagt (symboolVoorOnderdeel).
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bibliotheek/definitie.test.js

import test from "node:test";
import assert from "node:assert/strict";

import {
  onderdeelVoorDefinitie,
  DEFINITIE_TYPE,
  definitieId,
  pootjesVan,
  metPootjeUuids,
  indeling,
  symboolVanDefinitie,
  symboolVoorOnderdeel,
  controleerDefinitie,
  metVersie,
  versieVan,
  pootjesUitDefinitie,
} from "./definitie.js";
import { tekenOnderdeel } from "../plaats.js";

/** Een definitie met pootjes `[nummer, naam, soort?, kant?, plek?]`. */
function definitie(pootjes, data = {}) {
  return {
    id: "def-ne555",
    naam: "NE555",
    elementType: DEFINITIE_TYPE,
    data: { onderdeeltype: "ic", ...data },
    compartimenten: [
      {
        compartmentType: "pootjes",
        velden: pootjes.map(([nummer, naam, soort, kant, plek], i) => ({ naam, fieldType: "pootje", data: { uuid: `u${i + 1}`, nummer, ...(soort ? { soort } : {}), ...(kant ? { kant } : {}), ...(plek ? { plek } : {}) } })),
      },
    ],
  };
}

const NE555 = [
  ["1", "GND", "voeding in"],
  ["2", "TRIG", "ingang"],
  ["3", "OUT", "uitgang"],
  ["4", "R", "ingang"],
  ["5", "CV", "ingang"],
  ["6", "THR", "ingang"],
  ["7", "DIS", "open collector"],
  ["8", "VCC", "voeding in"],
];

test("pootjesVan: nummer, naam, soort; kant en plek alleen als ze geldig zijn", () => {
  const p = pootjesVan(definitie([["1", "A", "ingang", "links", 2], ["2", "B", undefined, "schuin", -1]]));
  assert.deepEqual(p[0], { uuid: "u1", nummer: "1", naam: "A", soort: "ingang", functie: "", kant: "links", plek: 2, verborgen: false, eenheid: null });
  assert.equal(p[1].soort, "passief");
  assert.equal(p[1].kant, null);
  assert.equal(p[1].plek, null);
});

test("definitieId: element-verwijzing of kaal id", () => {
  assert.equal(definitieId({ profielId: "schakeling05", elementId: "x" }), "x");
  assert.equal(definitieId("y"), "y");
  assert.equal(definitieId(null), null);
});

test("metPootjeUuids vult alleen wat ontbreekt en laat een complete definitie ongemoeid", () => {
  const d = definitie(NE555);
  assert.equal(metPootjeUuids(d), d);
  d.compartimenten[0].velden[2].data.uuid = undefined;
  let n = 0;
  const uit = metPootjeUuids(d, () => `nieuw${++n}`);
  assert.notEqual(uit, d);
  assert.equal(uit.compartimenten[0].velden[2].data.uuid, "nieuw1");
  assert.equal(uit.compartimenten[0].velden[0].data.uuid, "u1");
});

test("indeling zonder kant: DIP, links 1..4 omlaag, rechts 8..5 (zoals het standaard-IC)", () => {
  const k = indeling(pootjesVan(definitie(NE555)));
  assert.deepEqual(k.links.map((p) => p?.nummer), ["1", "2", "3", "4"]);
  assert.deepEqual(k.rechts.map((p) => p?.nummer), ["8", "7", "6", "5"]);
  // Oneven aantal: rechts begint een rij lager.
  const k5 = indeling(pootjesVan(definitie(NE555.slice(0, 5))));
  assert.deepEqual(k5.links.map((p) => p?.nummer), ["1", "2", "3"]);
  assert.deepEqual(k5.rechts.map((p) => p?.nummer), [undefined, "5", "4"]);
});

test("indeling met kant en plek: gaten blijven open, zonder plek sluit achteraan aan", () => {
  const k = indeling(pootjesVan(definitie([["8", "VCC", "voeding in", "boven", 1], ["2", "TRIG", "ingang", "links", 3], ["6", "THR", "ingang", "links"], ["1", "GND", "voeding in", "onder"]])));
  assert.deepEqual(k.links.map((p) => p?.nummer), [undefined, undefined, "2", "6"]);
  assert.deepEqual(k.boven.map((p) => p?.nummer), ["8"]);
  assert.deepEqual(k.onder.map((p) => p?.nummer), ["1"]);
  assert.deepEqual(k.rechts, []);
});

test("symboolVanDefinitie: afgeleide doos met alle pootjes, tekenbaar met plaats.js", () => {
  const s = symboolVanDefinitie(definitie(NE555));
  assert.ok(s);
  assert.equal(s.type, "ic");
  assert.deepEqual(s.pennen.map((p) => p[1]).sort(), ["1", "2", "3", "4", "5", "6", "7", "8"]);
  assert.deepEqual(s.pennen.find((p) => p[1] === "2").slice(0, 2), ["TRIG", "2"]);
  const { pennen } = tekenOnderdeel(s, 0, 0);
  assert.equal(pennen.length, 8);
  // Geen pootjes: geen symbool.
  assert.equal(symboolVanDefinitie(definitie([])), null);
});

test("symboolVanDefinitie: een eigen tekening (uit KiCad) gaat voor", () => {
  const eigen = { vormen: [{ soort: "rechthoek", a: [-2, -2], b: [2, 2], vul: "vlak" }], pennen: [["A", "1", -4, 0, 1, 0, 2], ["B", "2", 4, 0, -1, 0, 2]] };
  const s = symboolVanDefinitie(definitie([["1", "A"], ["2", "B"]], { symbool: eigen, onderdeeltype: "opamp" }));
  assert.equal(s?.type, "opamp");
  assert.deepEqual(s?.pennen, eigen.pennen);
});

test("symboolVoorOnderdeel: symbool en lib_id voor de export; zonder definitie null", () => {
  const d = definitie(NE555, { bibliotheek: "Timer:NE555P", versie: 3 });
  const elements = { [d.id]: d, U1: { id: "U1", elementType: "ic", data: { definitie: { profielId: "schakeling05", elementId: d.id } } }, U2: { id: "U2", elementType: "ic", data: {} } };
  const uit = symboolVoorOnderdeel(elements.U1, elements);
  assert.equal(uit?.libId, "Timer:NE555P");
  assert.equal(uit?.versie, 3);
  assert.equal(uit?.definitieId, d.id);
  assert.equal(uit?.symbool.pennen.length, 8);
  assert.equal(uit?.kicadSymbool, null);
  d.data.kicadSymbool = '(symbol "NE555P" (pin_names (offset 1.016)))';
  assert.equal(symboolVoorOnderdeel(elements.U1, elements)?.kicadSymbool, d.data.kicadSymbool);
  // Omnium:… komt uit onze eigen export, niet uit een KiCad-bibliotheek.
  d.data.bibliotheek = "Omnium:ic";
  const eigen = symboolVoorOnderdeel(elements.U1, elements);
  assert.equal(eigen?.libId, null);
  assert.equal(eigen?.kicadSymbool, null);
  assert.equal(symboolVoorOnderdeel(elements.U2, elements), null);
  // Verwijst naar iets dat geen definitie is.
  assert.equal(symboolVoorOnderdeel({ data: { definitie: "U2" } }, elements), null);
});

test("controleerDefinitie: dubbel nummer en leeg nummer zijn fouten", () => {
  assert.deepEqual(controleerDefinitie(definitie(NE555)), []);
  const m = controleerDefinitie(definitie([["1", "A"], ["1", "B"], ["", "C"]]));
  assert.equal(m.filter((x) => x.niveau === "fout").length, 2);
  assert.match(m.map((x) => x.tekst).join(" "), /Nummer 1 komt meer dan eens voor/);
  assert.match(controleerDefinitie(definitie([]))[0].tekst, /nog geen pootjes/);
});

test("controleerDefinitie: tekening en lijst moeten dezelfde nummers hebben; dubbele plek", () => {
  const eigen = { vormen: [], pennen: [["A", "1", -4, 0, 1, 0, 2], ["X", "9", 4, 0, -1, 0, 2]] };
  const t = controleerDefinitie(definitie([["1", "A"], ["2", "B"]], { symbool: eigen })).map((x) => x.tekst).join(" ");
  assert.match(t, /Pootje 2 staat niet op de tekening/);
  assert.match(t, /De tekening heeft pootje 9/);
  const p = controleerDefinitie(definitie([["1", "A", undefined, "links", 1], ["2", "B", undefined, "links", 1]]));
  assert.match(p[0].tekst, /dezelfde plek \(links 1\)/);
});

test("metVersie: ophogen bij andere pootjes, niet bij een andere omschrijving", () => {
  const oud = definitie(NE555, { versie: 2 });
  assert.equal(versieVan(definitie(NE555)), 1);
  const omschrijving = { ...oud, data: { ...oud.data, omschrijving: "timer" } };
  assert.equal(metVersie(oud, omschrijving), omschrijving);
  const hernoemd = definitie(NE555.map((p) => (p[0] === "4" ? ["4", "RESET", "ingang"] : p)), { versie: 2 });
  assert.equal(versieVan(metVersie(oud, hernoemd)), 3);
});

test("pootjesUitDefinitie: id zoals plaats.js, binding via de uuid van het veld", () => {
  const p = pootjesUitDefinitie(definitie(NE555), "U1");
  assert.equal(p.length, 8);
  assert.deepEqual(p[1], { id: "U1_p2", naam: "TRIG", elementType: "pootje", compartimenten: [], data: { randVan: "U1", nummer: "2", soort: "ingang", definitieVeld: "u2" } });
});

test("onderdeelVoorDefinitie: een definitie uit de boom wordt een onderdeel dat ernaar verwijst", () => {
  const soorten = new Set(["onderdeel", "ic", "opamp"]);
  const def = { id: "kicad_Timer_NE555P", elementType: "onderdeeldefinitie", naam: "NE555P", data: { onderdeeltype: "ic", bibliotheek: "Timer:NE555P", footprint: "Package_DIP:DIP-8_W7.62mm" } };
  assert.deepEqual(onderdeelVoorDefinitie(def, { soorten }), {
    elementType: "ic",
    data: { definitie: { profielId: "schakeling05", elementId: "kicad_Timer_NE555P" }, waarde: "NE555P", bibliotheek: "Timer:NE555P", footprint: "Package_DIP:DIP-8_W7.62mm" },
  });
  // Een soort die geen elementtype is, of geen soort: een gewoon onderdeel.
  assert.equal(onderdeelVoorDefinitie({ ...def, data: { onderdeeltype: "raket" } }, { soorten }).elementType, "onderdeel");
  assert.equal(onderdeelVoorDefinitie({ ...def, data: {} }, { soorten }).elementType, "onderdeel");
  // Iets anders dan een definitie brengt niets voort.
  assert.equal(onderdeelVoorDefinitie({ id: "U1", elementType: "ic" }, { soorten }), null);
});
