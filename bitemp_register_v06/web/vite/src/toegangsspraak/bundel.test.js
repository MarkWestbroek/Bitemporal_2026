/**
 * bundel.test.js — Toegangsspraak → beleidsbundel, tegen de gedeelde testdata in
 * testdata/toegang/ (ook gebruikt door de Go-PDP, toegang/pdp_test.go).
 *
 * De bundels in testdata/toegang/*.bundel.json zijn het contract tussen de PAP (deze compiler)
 * en de PDP (Go). Bijwerken na een bewuste wijziging:
 *   BIJWERKEN=1 node --import ./test/register-aliases.mjs --test src/toegangsspraak/bundel.test.js
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseBeleid } from "./parser.js";
import { maakVeldIndex, resolveerBeleid } from "./metamodel.js";
import { compileerBundel, BUNDEL_FORMAAT } from "./bundel.js";
import { toegangsspraakNaarOdrl } from "./odrlExport.js";

/** De knopen van de ODRL-export (ODRL-AP-NL) op naam; `lijst` maakt van één of meer waarden een lijst van namen. */
const odrlKnopen = (beleid) => Object.fromEntries(toegangsspraakNaarOdrl(beleid).jsonld["@graph"].map((k) => [k["@id"], k]));
const lijst = (w) => [w ?? []].flat().map((x) => x?.["@id"] ?? x);
import { renderBeleid } from "./renderer.js";

const MAP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../testdata/toegang");
const laadIndex = (bestand) => maakVeldIndex(JSON.parse(readFileSync(path.join(MAP, bestand), "utf8")));
const index = laadIndex("np-loc-velden.json");
// Veldenfixture per beleid (standaard np-loc); uit verzamelVelden op het schema van app.
// simulatie-velden.json is een proefopstelling naar het plan voor het domein Simulatie (12-12); het
// domein zelf bestaat nog niet, de groepsnaam "uitvoering" is dus voorlopig.
const INDEX_PER_BELEID = {
  "cg-portfolio": laadIndex("cg-velden.json"),
  simulatie: laadIndex("simulatie-velden.json"),
};

function compileer(naam) {
  const idx = INDEX_PER_BELEID[naam] || index;
  const p = parseBeleid(readFileSync(path.join(MAP, `${naam}.toegangsspraak`), "utf8"));
  assert.ok(p.ok, JSON.stringify(p.fouten));
  const r = resolveerBeleid(p.beleid, idx);
  assert.deepEqual(r.fouten, [], "resolutiefouten");
  return { ...compileerBundel(r.beleid, { index: idx }), beleid: r.beleid };
}

for (const naam of ["np-loc-demo", "openbaar", "open-tenzij", "toestemming-wint", "cg-portfolio", "simulatie"]) {
  test(`bundel ${naam} = testdata/toegang/${naam}.bundel.json`, () => {
    const { bundel, meldingen } = compileer(naam);
    assert.deepEqual(meldingen, []);
    assert.equal(bundel.formaat, BUNDEL_FORMAAT);
    const bestand = path.join(MAP, `${naam}.bundel.json`);
    if (process.env.BIJWERKEN || !existsSync(bestand)) {
      writeFileSync(bestand, JSON.stringify(bundel, null, 2) + "\n");
    }
    assert.deepEqual(bundel, JSON.parse(readFileSync(bestand, "utf8")));
  });
}

test("betrokkene-paden worden volledig opgelost binnen de entiteit van de regel", () => {
  const { bundel } = compileer("np-loc-demo");
  const regel = bundel.regels.find((r) => r.id === "inzage-eigen-stadsdeel");
  // Eerst de binding aan het doel uit de kop (toestemming), dan de eigen voorwaarde van de regel.
  assert.deepEqual(regel.voorwaarden.en[1].links, {
    anker: "betrokkene",
    pad: "NatuurlijkPersoon.woonlocatie.gebiedsligging.wijkaanduiding.wijk",
  });
});

test("Iedereen: subject null in de bundel, geen assignee in ODRL, round-trip in de renderer", () => {
  const { bundel, beleid } = compileer("openbaar");
  const open = bundel.regels.find((r) => r.id === "namen-openbaar");
  assert.equal(open.subject, null);
  assert.deepEqual(open.gegevens, [{ pad: "NatuurlijkPersoon.namen" }]);

  // Iedereen is in de ODRL-export een groep zonder kenmerken: geen verfijning, dus elke partij.
  const g = odrlKnopen(beleid);
  assert.deepEqual(g["b:regel-namen-openbaar"]["odrl:assignee"], { "@id": "b:groep-iedereen" });
  assert.equal(g["b:groep-iedereen"]["odrl:refinement"], undefined);

  const tekst = renderBeleid(beleid);
  assert.match(tekst, /Iedereen mag alle gegevens van de namen van een natuurlijk persoon bekijken\./);
  const opnieuw = parseBeleid(tekst);
  assert.ok(opnieuw.ok, JSON.stringify(opnieuw.fouten));
  assert.equal(opnieuw.beleid.regels[0].wie.soort, "iedereen");
});

test("verbod en niet-gedefinieerd begrip", () => {
  const { bundel } = compileer("openbaar");
  const verbod = bundel.regels.find((r) => r.id === "bsn-niet-voor-medewerkers");
  assert.equal(verbod.effect, "verbieden");
  assert.deepEqual(verbod.gegevens, [{ pad: "NatuurlijkPersoon.persoonsidentificaties.bsn" }]);

  const p = parseBeleid('Beleid "x".\n  Regel "r".\n    Een kassier mag de achternaam van de namen van een natuurlijk persoon bekijken.\n');
  const { bundel: b, meldingen } = compileerBundel(resolveerBeleid(p.beleid, index).beleid, { index });
  assert.deepEqual(b.regels[0].subject, { kenmerken: [{ kenmerk: "rol", waarde: "kassier" }] });
  assert.equal(meldingen.length, 1);
});

test("superpolicy: Standaard en Bij conflict — bundel, ODRL en round-trip", () => {
  const { bundel, beleid } = compileer("open-tenzij");
  assert.equal(bundel.standaard, "toestaan");
  assert.equal(bundel.conflict, "eerste-geldt");
  const set = odrlKnopen(beleid)["b:beleid"];
  assert.deepEqual(set["odrl:conflict"], { "@id": "ts:eersteRegel" });
  assert.equal(set["ts:standaard"], "toestaan");
  assert.deepEqual(odrlKnopen(compileer("toestemming-wint").beleid)["b:beleid"]["odrl:conflict"], { "@id": "odrl:perm" });
  assert.deepEqual(odrlKnopen(compileer("openbaar").beleid)["b:beleid"]["odrl:conflict"], { "@id": "odrl:prohibit" });

  const tekst = renderBeleid(beleid);
  assert.match(tekst, /Standaard: toestaan\./);
  assert.match(tekst, /Bij conflict: de eerste regel geldt\./);
  const opnieuw = parseBeleid(tekst);
  assert.ok(opnieuw.ok, JSON.stringify(opnieuw.fouten));
  assert.equal(opnieuw.beleid.conflict, "eerste-geldt");

  const fout = parseBeleid('Beleid "x".\n  Bij conflict: wie het eerst komt.\n');
  assert.equal(fout.ok, false);
  assert.match(fout.fouten[0].bericht, /Onbekende conflictregel/);
});

test('"een van" met een verwijzing: een lijst met één term; "ongedaan maken" als handeling', () => {
  const p = parseBeleid(`Beleid "x".

  Regel "r".
    Iedereen mag alle gegevens van een run ongedaan maken
    als het project van de betrokkene een van de beheerprojecten van de aanvrager is.
`);
  assert.ok(p.ok, JSON.stringify(p.fouten));
  const { bundel } = compileerBundel(p.beleid);
  assert.equal(bundel.regels[0].handeling, "ongedaan maken");
  assert.deepEqual(bundel.regels[0].voorwaarden, {
    links: { anker: "betrokkene", pad: "project" },
    op: "isAnyOf",
    lijst: [{ anker: "aanvrager", pad: "beheerprojecten" }],
  });
});

test("Doel: in de kop is een binding op elke toestemming, niet op een verbod, en niet dubbel", () => {
  const p = parseBeleid(`Beleid "x".
  Doel: "schuldhulpverlening".

  Regel "met eigen doelvoorwaarde".
    Een kassier mag de achternaam van de namen van een natuurlijk persoon bekijken
    als aan alle volgende voorwaarden is voldaan:
      - het doel van de aanvraag is "schuldhulpverlening";
      - de achternaam van de namen van de betrokkene begint met "A".

  Regel "zonder voorwaarde".
    Een kassier mag de achternaam van de namen van een natuurlijk persoon bekijken.

  Regel "verbod".
    Een kassier mag de achternaam van de namen van een natuurlijk persoon niet exporteren.
`);
  assert.ok(p.ok, JSON.stringify(p.fouten));
  const { bundel } = compileerBundel(resolveerBeleid(p.beleid, index).beleid, { index });
  const binding = { links: { anker: "aanvraag", pad: "doel" }, op: "eq", rechts: { waarde: "schuldhulpverlening", type: "tekst" } };
  const [eigen, zonder, verbod] = bundel.regels;
  assert.equal(eigen.voorwaarden.en.filter((d) => JSON.stringify(d) === JSON.stringify(binding)).length, 1, "niet dubbel");
  assert.deepEqual(zonder.voorwaarden, binding);
  assert.equal(verbod.voorwaarden, null, "een verbod krijgt geen doelvoorwaarde (dat zou het ruimer maken)");
  assert.equal(bundel.beleid.doel, "schuldhulpverlening");
});

test("reikwijdte: de typen die het beleid noemt, uit toestemmingen én verboden", () => {
  assert.deepEqual(compileer("openbaar").bundel.reikwijdte, ["NatuurlijkPersoon"]);
  const p = parseBeleid(`Beleid "x".

  Regel "alles".
    Een kassier mag alle gegevens van de betrokkene bekijken.
`);
  assert.ok(p.ok, JSON.stringify(p.fouten));
  const { bundel, meldingen } = compileerBundel(resolveerBeleid(p.beleid, index).beleid, { index });
  assert.deepEqual(bundel.reikwijdte, ["*"]);
  assert.ok(meldingen.some((m) => /hele register/.test(m)), JSON.stringify(meldingen));
});
