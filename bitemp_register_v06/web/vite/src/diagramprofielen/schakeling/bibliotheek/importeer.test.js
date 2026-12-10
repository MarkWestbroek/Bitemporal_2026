// importeer.test.js — gelezen definities in het model zetten: nieuw, bijwerken met behoud van wat
// in Omnium is toegevoegd, en de keuzelijst van het zoekvenster.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bibliotheek/importeer.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { voegDefinitiesToe, keuzelijst } from "./importeer.js";
import { leesKicadSym } from "./leesKicadSym.js";

const pin = (x, y, hoek, naam, nummer) => `(pin input line (at ${x} ${y} ${hoek}) (length 2.54) (name "${naam}" (effects (font (size 1.27 1.27)))) (number "${nummer}" (effects (font (size 1.27 1.27)))))`;
const bib = (pennen, omschrijving = "Proef") => `(kicad_symbol_lib (version 20251024)
  (symbol "P3" (property "Reference" "U" (at 0 0 0)) (property "Value" "P3" (at 0 0 0)) (property "Description" "${omschrijving}" (at 0 0 0))
    (symbol "P3_1_1" ${pennen})))`;
const lees = (tekst) => leesKicadSym(tekst, { bibliotheek: "Proef" }).definities;
const DRIE = `${pin(-5.08, 2.54, 0, "A", "1")} ${pin(-5.08, 0, 0, "B", "2")} ${pin(-5.08, -2.54, 0, "C", "3")}`;

test("nieuw: de definitie komt erbij", () => {
  const uit = voegDefinitiesToe({}, lees(bib(DRIE)));
  assert.deepEqual(uit.nieuw, ["kicad_Proef_P3"]);
  assert.equal(uit.zet.kicad_Proef_P3.data.versie, 1);
});

test("opnieuw: ongewijzigd blijft ongewijzigd", () => {
  const [d] = lees(bib(DRIE));
  const uit = voegDefinitiesToe({ [d.id]: d }, lees(bib(DRIE)));
  assert.deepEqual(uit.ongewijzigd, [d.id]);
  assert.deepEqual(uit.zet, {});
});

test("bijwerken: versie omhoog bij andere pootjes; functie, binnenkant en kleur uit Omnium blijven", () => {
  const [d] = lees(bib(DRIE));
  const bewerkt = {
    ...d,
    data: { ...d.data, gedragDiagramId: "binnen", kleur: "#fff" },
    compartimenten: [{ ...d.compartimenten[0], velden: d.compartimenten[0].velden.map((v) => (v.data.nummer === "2" ? { ...v, data: { ...v.data, functie: "drempel" } } : v)) }],
  };
  const vier = `${DRIE} ${pin(5.08, 0, 180, "D", "4")}`;
  const uit = voegDefinitiesToe({ [d.id]: bewerkt }, lees(bib(vier, "Proef, nieuw")));
  const nu = uit.zet[d.id];
  assert.deepEqual(uit.bijgewerkt, [d.id]);
  assert.equal(nu.data.versie, 2);
  assert.equal(nu.data.omschrijving, "Proef, nieuw");
  assert.equal(nu.data.gedragDiagramId, "binnen");
  assert.equal(nu.data.kleur, "#fff");
  const twee = nu.compartimenten[0].velden.find((v) => v.data.nummer === "2");
  assert.equal(twee.data.functie, "drempel");
  assert.equal(twee.data.uuid, bewerkt.compartimenten[0].velden[1].data.uuid);
  // Alleen de omschrijving anders: bijgewerkt, maar geen nieuwe versie.
  const alleenTekst = voegDefinitiesToe({ [d.id]: d }, lees(bib(DRIE, "Andere tekst")));
  assert.equal(alleenTekst.zet[d.id].data.versie, 1);
});

test("keuzelijst: alle bovenaan, per regel lib_id, omschrijving en aantal pootjes", () => {
  const defs = [...lees(bib(DRIE)), ...leesKicadSym(bib(DRIE).replaceAll("P3", "Q1"), { bibliotheek: "Proef" }).definities];
  const lijst = keuzelijst(defs);
  assert.deepEqual(lijst[0], { waarde: "*", label: "(alle 2)" });
  assert.equal(lijst[1].label, "Proef:P3 — Proef · 3 pootjes");
});
