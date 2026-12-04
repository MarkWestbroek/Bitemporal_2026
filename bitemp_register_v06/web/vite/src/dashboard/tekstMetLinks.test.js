import test from "node:test";
import assert from "node:assert/strict";
import { tekstMetLinks } from "./tekstMetLinks.js";

test("tekst zonder adres blijft één stuk", () => {
  assert.deepEqual(tekstMetLinks("Geen bron."), [{ tekst: "Geen bron." }]);
  assert.deepEqual(tekstMetLinks(""), []);
  assert.deepEqual(tekstMetLinks(null), []);
});

test("een adres midden in de zin wordt een link; de punt en het haakje horen bij de zin", () => {
  assert.deepEqual(tekstMetLinks("Bron: https://voorbeeld.nl/open-data (CC0). Zie ook (https://voorbeeld.nl/a)."), [
    { tekst: "Bron: " },
    { tekst: "https://voorbeeld.nl/open-data", url: "https://voorbeeld.nl/open-data" },
    { tekst: " (CC0). Zie ook (" },
    { tekst: "https://voorbeeld.nl/a", url: "https://voorbeeld.nl/a" },
    { tekst: ")." },
  ]);
});

test("een adres aan het eind, en haakjes die bij het adres horen", () => {
  assert.deepEqual(tekstMetLinks("zie https://voorbeeld.nl/x_(y)"), [
    { tekst: "zie " }, { tekst: "https://voorbeeld.nl/x_(y)", url: "https://voorbeeld.nl/x_(y)" },
  ]);
});

test("alleen http en https; andere schema's en HTML blijven tekst", () => {
  assert.deepEqual(tekstMetLinks("javascript:alert(1) <a href='x'>y</a> ftp://x.nl"), [{ tekst: "javascript:alert(1) <a href='x'>y</a> ftp://x.nl" }]);
  assert.deepEqual(tekstMetLinks("https://"), [{ tekst: "https://" }]);
});
