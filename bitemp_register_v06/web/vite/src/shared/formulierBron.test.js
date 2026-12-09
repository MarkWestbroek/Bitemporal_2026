import test from "node:test";
import assert from "node:assert/strict";
import { leesAdres, schrijfAdres, adresVanVeld, isGebonden, valideerAfleiding, plaatshouders, isAdresPlaatshouder, isTaakformulier, berekenAfleiding, vulPlaatshouders } from "./formulierBron.js";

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

test("berekenAfleiding: samenvoegen, huidige gebruiker, datum plus dagen", () => {
  const data = { "dossier:/voornaam": "Fenna", "dossier:/achternaam": "Dijkstra", "dossier:/ontvangen": "2026-03-28" };
  const waarde = (a) => data[a];
  assert.equal(berekenAfleiding({ soort: "samenvoegen", delen: ["dossier:/voornaam", "dossier:/tussen", "dossier:/achternaam"] }, { waarde }), "Fenna Dijkstra");
  assert.equal(berekenAfleiding({ soort: "samenvoegen", delen: ["dossier:/achternaam", "dossier:/voornaam"], scheiding: ", " }, { waarde }), "Dijkstra, Fenna");
  assert.equal(berekenAfleiding({ soort: "huidigeGebruiker" }, { gebruiker: { naam: "behandelaar1", email: "b@voorbeeld.nl" } }), "behandelaar1");
  assert.equal(berekenAfleiding({ soort: "huidigeGebruiker", eigenschap: "email" }, { gebruiker: { naam: "behandelaar1", email: "b@voorbeeld.nl" } }), "b@voorbeeld.nl");
  assert.equal(berekenAfleiding({ soort: "huidigeGebruiker" }, {}), undefined);
  assert.equal(berekenAfleiding({ soort: "datumPlus", dagen: 3 }, { vandaag: "2026-12-30" }), "2027-01-02");
  // Over de zomertijd heen blijft een dag een dag.
  assert.equal(berekenAfleiding({ soort: "datumPlus", dagen: 2, vanaf: "dossier:/ontvangen" }, { waarde }), "2026-03-30");
  assert.equal(berekenAfleiding({ soort: "datumPlus", dagen: 1, vanaf: "dossier:/leeg" }, { waarde }), undefined);
  assert.equal(berekenAfleiding({ soort: "javascript" }, {}), undefined);
});

test("vulPlaatshouders: alleen adressen; een expressie blijft staan", () => {
  const waarde = (a) => ({ "dossier:/advies/auteur": "Fenna" })[a];
  assert.equal(vulPlaatshouders("Advies van {{ dossier:/advies/auteur }} ({{dossier:/leeg}}).", waarde), "Advies van Fenna ().");
  assert.equal(vulPlaatshouders("{{ data.a + data.b }}", waarde), "{{ data.a + data.b }}");
});
