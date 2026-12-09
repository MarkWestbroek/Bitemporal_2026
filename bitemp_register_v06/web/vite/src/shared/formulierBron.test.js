import test from "node:test";
import assert from "node:assert/strict";
import { leesAdres, schrijfAdres, adresVanVeld, isGebonden, valideerAfleiding, plaatshouders, isAdresPlaatshouder, isTaakformulier } from "./formulierBron.js";

test("adres: dossier, proces en een kaal veldpad", () => {
  assert.deepEqual(leesAdres("dossier:/adviesvraag/antwoord"), { bron: "dossier", pad: "/adviesvraag/antwoord" });
  assert.deepEqual(leesAdres("proces:huidigeGebruiker"), { bron: "proces", pad: "huidigeGebruiker" });
  assert.deepEqual(leesAdres("Zaak.advies.antwoord"), { bron: "", pad: "Zaak.advies.antwoord" });
  // Een onbekend voorvoegsel is geen bron.
  assert.deepEqual(leesAdres("iets:anders"), { bron: "", pad: "iets:anders" });
  for (const a of ["dossier:/a/b", "proces:x", "Zaak.a.b"]) assert.equal(schrijfAdres(leesAdres(a)), a);
});

test("adres van een veld: bron + bronPad gaat voor het veldpad", () => {
  assert.equal(adresVanVeld({ veld: "Zaak.a.b" }), "Zaak.a.b");
  assert.equal(adresVanVeld({ bron: "dossier", bronPad: "/a/b", veld: "Zaak.a.b" }), "dossier:/a/b");
  assert.equal(isGebonden({ bron: "dossier", bronPad: "/a/b" }), false);
  assert.equal(isGebonden({ bron: "dossier", bronPad: "/a/b", elementId: "ge1" }), true);
});

test("afleiding: alleen de vaste set", () => {
  assert.deepEqual(valideerAfleiding(null), []);
  assert.deepEqual(valideerAfleiding({ soort: "samenvoegen", delen: ["dossier:/voornaam", "dossier:/achternaam"], scheiding: " " }), []);
  assert.deepEqual(valideerAfleiding({ soort: "huidigeGebruiker" }), []);
  assert.deepEqual(valideerAfleiding({ soort: "datumPlus", dagen: 3 }), []);
  assert.equal(valideerAfleiding({ soort: "javascript", code: "x" }).length, 1);
  assert.equal(valideerAfleiding({ soort: "samenvoegen", delen: [] }).length, 1);
  assert.equal(valideerAfleiding({ soort: "datumPlus", dagen: "3" }).length, 1);
  assert.equal(valideerAfleiding("tekst").length, 1);
  // Geen eigenschap van Object.prototype als soort.
  assert.equal(valideerAfleiding({ soort: "toString" }).length, 1);
});

test("plaatshouders in een tekstblok: adressen, geen expressies", () => {
  assert.deepEqual(plaatshouders("Advies van {{ dossier:/advies/auteur }} op {{proces:datum}} ({{ dossier:/advies/auteur }})"), ["dossier:/advies/auteur", "proces:datum"]);
  assert.deepEqual(plaatshouders("geen"), []);
  assert.equal(isAdresPlaatshouder("dossier:/advies/auteur"), true);
  assert.equal(isAdresPlaatshouder("Zaak.advies.auteur"), true);
  assert.equal(isAdresPlaatshouder("data.a + data.b"), false);
  assert.equal(isAdresPlaatshouder("moment().format()"), false);
});

test("soort van het formulier", () => {
  assert.equal(isTaakformulier({ type: "formulier", soort: "taak" }), true);
  assert.equal(isTaakformulier({ type: "formulier" }), false);
});
