// grenswaarden.test.js — wat een onderdeel hooguit verdraagt: lezen uit de definitie en uit het
// onderdeel zelf, de vertaling naar knopen en vectoren van de netlijst, en het narekenen.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/grenswaarden.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { leesGrootte, spiceGetal, grenzenVan, grenzenVanDefinitie, controleerGrenswaarden, meetGrenzen } from "./grenswaarden.js";
import { naarSpice } from "./spice.js";
import { bouwSchakeling, net, aarde, voeding } from "./voorbeelden/bouw.js";
import { DEFINITIE_TYPE, pootjesVan } from "./bibliotheek/definitie.js";
import { elementTypes, schakelingDiagramType } from "./descriptor.js";

const grens = (naam, grootheid, max, van = "", naar = "", extra = {}) => ({ naam, data: { uuid: `g-${naam}`, grootheid, max, van, naar, ...extra } });
const BC547 = {
  id: "def-bc547",
  naam: "BC547",
  elementType: DEFINITIE_TYPE,
  data: { onderdeeltype: "transistor", versie: "1" },
  compartimenten: [
    { compartmentType: "pootjes", velden: [["B", "1"], ["C", "2"], ["E", "3"]].map(([naam, nummer]) => ({ naam, data: { uuid: `p${nummer}`, nummer, soort: "passief" } })) },
    { compartmentType: "grenswaarden", velden: [grens("VEBO", "spanning", "6 V", "E", "B"), grens("VCEO", "spanning", "45 V", "C", "E"), grens("IC", "stroom", "100 mA", "C"), grens("Ptot", "vermogen", "500 mW")] },
  ],
};

test("een grootte uit een datasheet als getal", () => {
  const gevallen = [["6 V", 6], ["100 mA", 0.1], ["0,25 W", 0.25], ["1/4 W", 0.25], ["500mW", 0.5], ["45V", 45], ["2", 2], ["1 kV", 1000], ["10 µA", 1e-5]];
  for (const [tekst, getal] of gevallen) assert.ok(Math.abs(/** @type {number} */ (leesGrootte(tekst)) - getal) < 1e-12, `${tekst} → ${leesGrootte(tekst)}`);
  for (const tekst of ["", "veel", "V", null]) assert.equal(leesGrootte(tekst), null);
  assert.deepEqual([spiceGetal("4.7k"), spiceGetal("1Meg"), spiceGetal("330"), spiceGetal("x")], [4700, 1e6, 330, null]);
});

test("de onderdeeldefinitie heeft een compartiment grenswaarden; een scheve regel geeft een melding", () => {
  const def = elementTypes.find((t) => t.id === DEFINITIE_TYPE);
  assert.deepEqual(def?.compartments?.[1], { id: "grenswaarden", label: "grenswaarden", fieldType: "grenswaarde" });
  assert.ok(schakelingDiagramType.fieldTypes?.some((f) => f.id === "grenswaarde"));
  assert.deepEqual(grenzenVanDefinitie(BC547).map((g) => [g.naam, g.grootheid, g.max, g.absoluut]), [["VEBO", "spanning", 6, false], ["VCEO", "spanning", 45, false], ["IC", "stroom", 0.1, true], ["Ptot", "vermogen", 0.5, true]]);
  assert.deepEqual(def.hooks.valideer(BC547), []);
  const scheef = { ...BC547, compartimenten: [BC547.compartimenten[0], { compartmentType: "grenswaarden", velden: [grens("VX", "spanning", "veel", "Q"), grens("IX", "stroom", "1 A")] }] };
  const meldingen = controleerGrenswaarden(scheef, pootjesVan(scheef)).map((m) => m.tekst);
  assert.equal(meldingen.length, 3, meldingen.join(" | "));
  assert.match(meldingen.join(" "), /geen grootte.*pootje Q staat niet in de lijst.*noem het pootje/);
  assert.deepEqual(grenzenVanDefinitie(scheef).map((g) => g.naam), ["IX"]);
});

const schakeling = () => {
  const v = bouwSchakeling({
    id: "g",
    naam: "Grenzen",
    onderdelen: [
      ["R1", "weerstand", "1k", 20, 10, { rot: 90 }],
      ["R2", "weerstand", "100k", 12, 20],
      ["T1", "npn", "BC547", 22, 20],
      ["C1", "condensator", "100n", 30, 14, { rot: 90 }],
    ],
    netten: [voeding("+9V", "R1.1"), net("col", [23, 16], "R1.2", "T1.C", "C1.1"), net("bas", [16, 20], "R2.2", "T1.B"), net("in", [6, 20], "R2.1"), aarde("T1.E", "C1.2")],
  });
  const el = { ...v.elements, [BC547.id]: BC547 };
  el["vb:g:T1"] = { ...el["vb:g:T1"], data: { ...el["vb:g:T1"].data, definitie: { elementId: BC547.id } } };
  el["vb:g:R1"] = { ...el["vb:g:R1"], data: { ...el["vb:g:R1"].data, vermogen: "0,25 W" } };
  el["vb:g:C1"] = { ...el["vb:g:C1"], data: { ...el["vb:g:C1"].data, maxSpanning: "16 V" } };
  return el;
};

test("de vertaler geeft de grenzen in knopen en vectoren van de netlijst", () => {
  const el = schakeling();
  assert.deepEqual(grenzenVan(el["vb:g:R1"], el).map((g) => [g.naam, g.max]), [["vermogen", 0.25]]);
  const uit = naarSpice(el);
  assert.deepEqual(uit.overgeslagen, []);
  const op = Object.fromEntries(uit.grenzen.map((g) => [`${g.onderdeel}.${g.naam}`, g]));
  assert.deepEqual(Object.keys(op).sort(), ["C1.maximale spanning", "R1.vermogen", "T1.IC", "T1.Ptot", "T1.VCEO", "T1.VEBO"]);
  assert.deepEqual([op["T1.VEBO"].plus, op["T1.VEBO"].min], ["0", "bas"]);
  assert.deepEqual([op["T1.VCEO"].plus, op["T1.VCEO"].min], ["col", "0"]);
  assert.equal(op["T1.IC"].vector, "@qt1[ic]");
  assert.deepEqual(op["R1.vermogen"].delen, [{ plus: "P9V", min: "col", ohm: 1000 }]);
  assert.deepEqual([op["C1.maximale spanning"].plus, op["C1.maximale spanning"].min, op["C1.maximale spanning"].absoluut], ["col", "0", true]);
  // Het vermogen van een transistor is niet uit de knoopspanningen alleen te halen.
  assert.deepEqual(op["T1.Ptot"].delen, []);
});

test("narekenen: een basis op −7 V overschrijdt VEBO, 20 V over een weerstand van 1k zijn vermogen", () => {
  const { grenzen } = naarSpice(schakeling());
  const meet = (spanningen, stromen = {}) => Object.fromEntries(meetGrenzen(grenzen, (k) => spanningen[k], (v) => stromen[v]).map((m) => [`${m.grens.onderdeel}.${m.grens.naam}`, m]));
  const rustig = meet({ P9V: 9, col: 4, bas: 0.65 }, { "@qt1[ic]": 0.005 });
  assert.deepEqual(Object.values(rustig).filter((m) => m.overschreden), []);
  assert.ok(Math.abs(rustig["T1.VEBO"].waarde - -0.65) < 1e-9);
  assert.ok(Math.abs(rustig["R1.vermogen"].waarde - 0.025) < 1e-9);
  assert.equal(rustig["T1.Ptot"].waarde, null);
  const wild = meet({ P9V: 20, col: 0, bas: -7 }, { "@qt1[ic]": -0.15 });
  assert.deepEqual(Object.entries(wild).filter(([, m]) => m.overschreden).map(([k]) => k).sort(), ["R1.vermogen", "T1.IC", "T1.VEBO"]);
  // Zonder stromen blijft de stroomgrens ongemeten, niet "goed".
  assert.equal(meet({ P9V: 9, col: 4, bas: 0.65 })["T1.IC"].waarde, null);
});
