import test from "node:test";
import assert from "node:assert/strict";
import { soortSubject, vasteRijTekst } from "./toegangSubject.js";

const bekend = { gebruikers: ["mark", "anna", "eva@voorbeeld.nl", "piet@pf2"], instanties: ["pf", "fundament"] };

test("soortSubject: eigen gebruikers, iedereen en leeg", () => {
  assert.deepEqual(soortSubject("", bekend), { soort: "leeg", onbekend: "" });
  assert.deepEqual(soortSubject("*", bekend), { soort: "iedereen", onbekend: "" });
  assert.deepEqual(soortSubject(" mark ", bekend), { soort: "gebruiker", naam: "mark", onbekend: "" });
  assert.equal(soortSubject("onbekende", bekend).onbekend, "gebruiker");
  // Een e-mailadres als gebruikersnaam is een eigen account, geen instantie.
  assert.deepEqual(soortSubject("eva@voorbeeld.nl", bekend), { soort: "gebruiker", naam: "eva@voorbeeld.nl", onbekend: "" });
  // Zonder de gebruikerslijst (geen beheerder) valt er niets te waarschuwen.
  assert.equal(soortSubject("wie-dan-ook", { instanties: ["pf"] }).onbekend, "");
});

test("soortSubject: gebruikers van een gekoppelde instantie zijn niet 'onbekend'", () => {
  assert.deepEqual(soortSubject("mark@pf", bekend), { soort: "instantiegebruiker", instantie: "pf", naam: "mark", onbekend: "" });
  assert.deepEqual(soortSubject("*@pf", bekend), { soort: "instantie", instantie: "pf", onbekend: "" });
  // Een instantie die deze centrale niet kent.
  assert.equal(soortSubject("mark@elders", bekend).onbekend, "instantie");
  assert.equal(soortSubject("*@elders", bekend).onbekend, "instantie");
  assert.equal(soortSubject("*@PF", bekend).onbekend, "instantie");
  // Een eigen account dat toevallig zo heet (van vóór de koppeling) blijft een gebruiker.
  assert.deepEqual(soortSubject("piet@pf2", bekend), { soort: "gebruiker", naam: "piet@pf2", onbekend: "" });
});

test("soortSubject: zonder kennis van de instanties (bv. vanaf een instantie) geen waarschuwing", () => {
  assert.equal(soortSubject("mark@pf", {}).onbekend, "");
  assert.equal(soortSubject("*@pf", {}).onbekend, "");
  assert.equal(soortSubject("mark@pf", { gebruikers: ["mark"] }).soort, "instantiegebruiker");
});

test("vasteRijTekst: * en *@instantie zijn vaste rijen", () => {
  assert.equal(vasteRijTekst("*"), "Iedereen die is ingelogd");
  assert.equal(vasteRijTekst("*@pf"), "Iedereen van pf (met toegang tot de centrale)");
  assert.equal(vasteRijTekst("mark@pf"), null);
  assert.equal(vasteRijTekst("mark"), null);
});
