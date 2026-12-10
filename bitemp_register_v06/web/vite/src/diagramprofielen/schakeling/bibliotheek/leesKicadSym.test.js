// leesKicadSym.test.js — onderdeeldefinities uit een KiCad-symboolbibliotheek (stap 4).
// De symbolen hieronder zijn zelf geschreven in het formaat van KiCad, niet overgenomen uit de
// bibliotheken van KiCad (die vallen onder CC BY-SA 4.0; besluit Mark 10-12: inlezen, niet
// meeleveren). Getoetst is daarnaast, buiten de repo, op de hele installatie van KiCad 10 (22.588
// symbolen) en op de schema's van MusicBrain: elk symbool komt ongeschonden terug.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bibliotheek/leesKicadSym.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { leesKicadSym, verzamel, bibliotheekNaam, definitieIdVan } from "./leesKicadSym.js";
import { controleerDefinitie, symboolVanDefinitie, symboolVoorOnderdeel, pootjesVan } from "./definitie.js";
import { leesRuw, takRuw, takkenRuw, str } from "../kicad/sexprRuw.js";

const pin = (soort, x, y, hoek, naam, nummer, extra = "") => `(pin ${soort} line (at ${x} ${y} ${hoek}) (length 2.54)${extra} (name "${naam}" (effects (font (size 1.27 1.27)))) (number "${nummer}" (effects (font (size 1.27 1.27)))))`;
const eig = (naam, waarde) => `(property "${naam}" "${waarde}" (at 0 0 0) (effects (font (size 1.27 1.27))))`;

/** Een bibliotheek "Proef": een chip, een keten van afgeleide symbolen, een dubbel deel, een voeding. */
const PROEF = `(kicad_symbol_lib (version 20251024) (generator "proef")
  (symbol "CHIP4" (pin_names (offset 1.016)) (exclude_from_sim no) (in_bom yes) (on_board yes)
    ${eig("Reference", "U")} ${eig("Value", "CHIP4")} ${eig("Footprint", "Package_DIP:DIP-4")} ${eig("Datasheet", "https://voorbeeld.nl/chip4.pdf")}
    ${eig("Description", "Proefchip met vier pootjes")} ${eig("ki_keywords", "proef chip")}
    (symbol "CHIP4_0_1" (rectangle (start -5.08 5.08) (end 5.08 -5.08) (stroke (width 0.254) (type default)) (fill (type background))))
    (symbol "CHIP4_1_1"
      ${pin("input", -7.62, 2.54, 0, "IN", "1")}
      ${pin("power_in", 0, -7.62, 90, "GND", "2")}
      ${pin("output", 7.62, 2.54, 180, "OUT", "3")}
      ${pin("power_in", 0, 7.62, 270, "VCC", "4")}
      ${pin("power_in", 0, 0, 0, "VSS", "5", " hide")}))
  (symbol "CHIP4B" (extends "CHIP4") ${eig("Reference", "U")} ${eig("Value", "CHIP4B")} ${eig("Description", "Variant B")})
  (symbol "CHIP4C" (extends "CHIP4B") ${eig("Reference", "U")} ${eig("Value", "CHIP4C")})
  (symbol "DUBBEL" (exclude_from_sim no) (in_bom yes) (on_board yes)
    ${eig("Reference", "U")} ${eig("Value", "DUBBEL")}
    (symbol "DUBBEL_1_1" (polyline (pts (xy -2.54 2.54) (xy 2.54 0) (xy -2.54 -2.54) (xy -2.54 2.54)) (stroke (width 0.254) (type default)) (fill (type background)))
      ${pin("input", -5.08, 0, 0, "A", "1")} ${pin("output", 5.08, 0, 180, "Y", "2")})
    (symbol "DUBBEL_2_1" (polyline (pts (xy -2.54 2.54) (xy 2.54 0) (xy -2.54 -2.54) (xy -2.54 2.54)) (stroke (width 0.254) (type default)) (fill (type background)))
      ${pin("input", -5.08, 0, 0, "A", "3")} ${pin("output", 5.08, 0, 180, "Y", "4")})
    (symbol "DUBBEL_3_1" ${pin("power_in", 0, 5.08, 270, "V+", "8")} ${pin("power_in", 0, -5.08, 90, "V-", "5")}))
  (symbol "AARDE" (power) ${eig("Reference", "#PWR")} ${eig("Value", "AARDE")}
    (symbol "AARDE_0_1" ${pin("power_in", 0, 0, 270, "AARDE", "1", " hide")}))
  (symbol "LEEG" ${eig("Reference", "X")} ${eig("Value", "LEEG")})
)`;

const lees = () => leesKicadSym(PROEF, { bibliotheek: "Proef" });
const opNaam = (uit, naam) => uit.definities.find((d) => d.naam === naam);

test("een chip: pootjes met soort, kant en plek; eigenschappen; lib_id als herkomst", () => {
  const uit = lees();
  const d = opNaam(uit, "CHIP4");
  assert.ok(d);
  assert.equal(d.id, definitieIdVan("Proef:CHIP4"));
  assert.equal(d.elementType, "onderdeeldefinitie");
  assert.deepEqual(
    { ...d.data, symbool: undefined, kicadSymbool: undefined },
    { onderdeeltype: "ic", versie: 1, bibliotheek: "Proef:CHIP4", voorvoegsel: "U", omschrijving: "Proefchip met vier pootjes", datasheet: "https://voorbeeld.nl/chip4.pdf", trefwoorden: "proef chip", footprint: "Package_DIP:DIP-4", symbool: undefined, kicadSymbool: undefined },
  );
  const p = Object.fromEntries(pootjesVan(d).map((x) => [x.nummer, x]));
  assert.deepEqual([p["1"].naam, p["1"].soort, p["1"].kant, p["1"].plek], ["IN", "ingang", "links", 1]);
  assert.deepEqual([p["2"].soort, p["2"].kant], ["voeding in", "onder"]);
  assert.deepEqual([p["3"].soort, p["3"].kant], ["uitgang", "rechts"]);
  assert.equal(p["4"].kant, "boven");
  // Verborgen voedingspootje: bij het onderdeel, niet op de tekening en zonder plek.
  assert.equal(p["5"].verborgen, true);
  assert.equal(p["5"].kant, null);
  assert.deepEqual(controleerDefinitie(d), []);
});

test("de tekening in onze maat: rastereenheden, y omlaag, richting naar het symbool", () => {
  const s = opNaam(lees(), "CHIP4").data.symbool;
  assert.deepEqual(s.vormen, [{ soort: "rechthoek", a: [-4, -4], b: [4, 4], vul: "vlak" }]);
  const pen = Object.fromEntries(s.pennen.map((p) => [p[1], p]));
  assert.deepEqual(pen["1"], ["IN", "1", -6, -2, 1, 0, 2]); // links, y = 2,54 mm omhoog → −2
  assert.deepEqual(pen["2"], ["GND", "2", 0, 6, 0, -1, 2]); // onder, naar boven het symbool in
  assert.deepEqual(pen["4"], ["VCC", "4", 0, -6, 0, 1, 2]);
  assert.equal(pen["5"], undefined);
  assert.equal(s.toonNamen, true);
});

test("een keten van afgeleide symbolen: pootjes en tekening van de grootouder, eigenschappen van het kind", () => {
  const uit = lees();
  const c = opNaam(uit, "CHIP4C");
  assert.equal(pootjesVan(c).length, 5);
  assert.deepEqual(c.data.symbool, opNaam(uit, "CHIP4").data.symbool);
  assert.equal(c.data.omschrijving, "Variant B"); // van de ouder; het kind noemt geen Description
  assert.equal(c.data.footprint, "Package_DIP:DIP-4"); // van de grootouder
  // Letterlijk: plat, zonder extends, met het lib_id als naam en de deelsymbolen hernoemd.
  const ruw = leesRuw(c.data.kicadSymbool);
  assert.equal(str(ruw[1]), "Proef:CHIP4C");
  assert.equal(takRuw(ruw, "extends"), null);
  assert.deepEqual(takkenRuw(ruw, "symbol").map((s) => str(s[1])), ["CHIP4C_0_1", "CHIP4C_1_1"]);
  const waarde = takkenRuw(ruw, "property").find((p) => str(p[1]) === "Value");
  assert.equal(str(waarde?.[2]), "CHIP4C");
  // Het platte symbool opnieuw gelezen (zoals in lib_symbols van een schema) geeft hetzelfde.
  const terug = leesKicadSym(`(kicad_sch (lib_symbols ${c.data.kicadSymbool}))`).definities[0];
  assert.deepEqual(terug.compartimenten, c.compartimenten);
  assert.deepEqual(terug.data, c.data);
});

test("een meerdelig symbool: pootjes per eenheid, geen eigen tekening maar wel een afgeleide doos", () => {
  const d = opNaam(lees(), "DUBBEL");
  assert.equal(d.data.eenheden, 3);
  assert.equal(d.data.symbool, undefined);
  assert.deepEqual(pootjesVan(d).map((p) => [p.nummer, p.eenheid]), [["1", 1], ["2", 1], ["3", 2], ["4", 2], ["8", 3], ["5", 3]]); // volgorde van het bestand
  assert.equal(symboolVanDefinitie(d)?.pennen.length, 6);
  assert.ok(d.data.kicadSymbool.includes('"DUBBEL_3_1"'));
});

test("overgeslagen: voedingssymbool, symbool zonder pootjes", () => {
  const uit = lees();
  assert.deepEqual(uit.overgeslagen.map((o) => o.naam).sort(), ["Proef:AARDE", "Proef:LEEG"]);
  assert.equal(uit.definities.length, 4);
});

test("de symbolen van een schema: lib_id met bibliotheek; Omnium: en power: tellen niet", () => {
  const chip = opNaam(lees(), "CHIP4").data.kicadSymbool;
  const schema = `(kicad_sch (version 20250114) (lib_symbols ${chip}
    (symbol "Omnium:weerstand" ${eig("Reference", "R")} (symbol "weerstand_1_1" ${pin("passive", -3.81, 0, 0, "~", "1")} ${pin("passive", 3.81, 0, 180, "~", "2")}))
    (symbol "power:GND" ${eig("Reference", "#PWR")} (symbol "GND_0_1" ${pin("power_in", 0, 0, 270, "GND", "1")}))))`;
  const uit = leesKicadSym(schema);
  assert.deepEqual(uit.definities.map((d) => d.data.bibliotheek), ["Proef:CHIP4"]);
  assert.deepEqual(uit.overgeslagen.map((o) => o.naam).sort(), ["Omnium:weerstand", "power:GND"]);
});

test("de uuid's van de pootjes zijn afgeleid: opnieuw inlezen geeft dezelfde", () => {
  const a = pootjesVan(opNaam(lees(), "CHIP4")).map((p) => p.uuid);
  const b = pootjesVan(opNaam(lees(), "CHIP4")).map((p) => p.uuid);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, 5);
  assert.match(a[0], /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-/);
  // Een ander lib_id, een andere uuid.
  assert.notEqual(pootjesVan(opNaam(lees(), "CHIP4B"))[0].uuid, a[0]);
});

test("een onderdeel met zo'n definitie geeft de export het echte symbool", () => {
  const d = opNaam(lees(), "CHIP4");
  const uit = symboolVoorOnderdeel({ data: { definitie: { profielId: "schakeling05", elementId: d.id } } }, { [d.id]: d });
  assert.equal(uit?.libId, "Proef:CHIP4");
  assert.equal(uit?.kicadSymbool, d.data.kicadSymbool);
});

test("verzamel: eerdere bron wint; binnen een bron de versie met de meeste pootjes", () => {
  const def = (libId, n, merk) => ({ data: { bibliotheek: libId, kicadSymbool: merk }, compartimenten: [{ velden: Array.from({ length: n }, () => ({})) }] });
  const installatie = [def("Proef:CHIP4", 5, "installatie")];
  const schemas = [def("Proef:CHIP4", 8, "schema"), def("Eigen:ADR", 3, "klein"), def("Eigen:ADR", 8, "groot"), def("Eigen:ADR", 8, "ook groot")];
  const { definities, varianten } = verzamel([installatie, schemas]);
  assert.deepEqual(definities.map((d) => d.data.kicadSymbool), ["installatie", "groot"]);
  assert.deepEqual(varianten, [{ libId: "Eigen:ADR", aantal: 3 }]);
});

test("bibliotheekNaam uit een pad", () => {
  assert.equal(bibliotheekNaam("C:\\Program Files\\KiCad\\10.0\\share\\kicad\\symbols\\Timer.kicad_sym"), "Timer");
});
