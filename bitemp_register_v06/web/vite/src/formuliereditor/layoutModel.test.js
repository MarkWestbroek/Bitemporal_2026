import { test } from "node:test";
import assert from "node:assert/strict";
import {
  nieuwFormulier,
  nieuwElement,
  parseLayout,
  serializeLayout,
  voegToe,
  verwijder,
  updateElement,
  verplaats,
  vindElement,
  vindLijstMetBron,
  valideer,
  kinderen,
  isContainer,
  elementLabel,
} from "./layoutModel.js";

test("parse + serialize is lossless en stript interne id's", () => {
  const bron = {
    type: "formulier",
    elementen: [
      { type: "groep", label: "Product", elementen: [{ type: "veld", veld: "Initiatief.Product.naam" }] },
    ],
  };
  const { root, fout } = parseLayout(bron);
  assert.equal(fout, null);
  assert.ok(root._id, "root krijgt intern id");
  const uit = serializeLayout(root);
  assert.deepEqual(uit, bron);
  assert.ok(!("_id" in uit));
});

test("parseLayout meldt ongeldige JSON", () => {
  const { root, fout } = parseLayout("{niet: geldig");
  assert.equal(root, null);
  assert.match(fout, /Ongeldige JSON/);
});

test("voegToe plaatst veld in de juiste groep", () => {
  let root = nieuwFormulier();
  const groep = nieuwElement("groep", { label: "G" });
  root = voegToe(root, root._id, groep);
  const veld = nieuwElement("veld", { veld: "A.B.c" });
  root = voegToe(root, groep._id, veld);
  const groepInBoom = vindElement(root, groep._id).element;
  assert.equal(kinderen(groepInBoom).length, 1);
  assert.equal(kinderen(groepInBoom)[0].veld, "A.B.c");
});

test("verplaats wisselt volgorde binnen parent", () => {
  let root = nieuwFormulier();
  const a = nieuwElement("veld", { veld: "x.y.a" });
  const b = nieuwElement("veld", { veld: "x.y.b" });
  root = voegToe(root, root._id, a);
  root = voegToe(root, root._id, b);
  root = verplaats(root, b._id, -1);
  assert.deepEqual(kinderen(root).map((e) => e.veld), ["x.y.b", "x.y.a"]);
});

test("updateElement mergt en verwijdert lege waarden", () => {
  let root = nieuwFormulier();
  const v = nieuwElement("veld", { veld: "x.y.z", label: "Oud" });
  root = voegToe(root, root._id, v);
  root = updateElement(root, v._id, { label: "" });
  assert.ok(!("label" in vindElement(root, v._id).element));
});

test("verwijder haalt element weg, root blijft", () => {
  let root = nieuwFormulier();
  const v = nieuwElement("veld", { veld: "a.b.c" });
  root = voegToe(root, root._id, v);
  root = verwijder(root, v._id);
  assert.equal(kinderen(root).length, 0);
});

test("lijst is een container en vindLijstMetBron vindt op bron", () => {
  let root = nieuwFormulier();
  const lijst = nieuwElement("lijst", { bron: "Initiatief.bijdragen", label: "bijdragen" });
  assert.ok(isContainer(lijst), "lijst is container");
  root = voegToe(root, root._id, lijst);
  root = voegToe(root, lijst._id, nieuwElement("veld", { veld: "toelichting" }));
  const gevonden = vindLijstMetBron(root, "Initiatief.bijdragen");
  assert.ok(gevonden, "lijst gevonden op bron");
  assert.equal(kinderen(gevonden).length, 1);
  assert.equal(kinderen(gevonden)[0].veld, "toelichting");
  assert.equal(vindLijstMetBron(root, "X.y"), null);
});

test("lijst overleeft parse+serialize met relatieve velden", () => {
  const bron = {
    type: "formulier",
    elementen: [
      { type: "lijst", bron: "Initiatief.bijdragen", label: "Bijdragen",
        elementen: [{ type: "veld", veld: "toelichting" }, { type: "veld", veld: "score" }] },
    ],
  };
  const { root } = parseLayout(bron);
  assert.deepEqual(serializeLayout(root), bron);
});

test("valideer vlagt dubbele paden en onbekende paden", () => {
  let root = nieuwFormulier();
  root = voegToe(root, root._id, nieuwElement("veld", { veld: "A.B.c" }));
  root = voegToe(root, root._id, nieuwElement("veld", { veld: "A.B.c" }));
  root = voegToe(root, root._id, nieuwElement("veld", { veld: "X.Y.z" }));
  const meldingen = valideer(root, new Set(["A.B.c"]));
  assert.ok(meldingen.some((m) => /2×/.test(m.tekst)), "dubbel pad gemeld");
  assert.ok(meldingen.some((m) => /Onbekend veldpad: X\.Y\.z/.test(m.tekst)), "onbekend pad gemeld");
});

test("valideer (10-11): stap alleen onder de wortel en alles-of-niets, invoegen met code, verplicht niet opheffen, key uniek", () => {
  const root = {
    type: "formulier",
    elementen: [
      { type: "stap", label: "Een", elementen: [
        { type: "veld", veld: "A.b.c", verplicht: false, key: "k" },
        { type: "groep", elementen: [{ type: "stap", label: "Fout", elementen: [] }] },
        { type: "invoegen" },
      ] },
      { type: "veld", veld: "A.b.d", key: "k" },
    ],
  };
  const teksten = valideer(root, null, { verplichtePaden: new Set(["A.b.c"]) }).map((m) => `${m.niveau}: ${m.tekst}`);
  assert.ok(teksten.some((t) => /helemaal uit stappen/.test(t)));
  assert.ok(teksten.some((t) => /^fout: Stap Fout staat niet direct/.test(t)));
  assert.ok(teksten.some((t) => /^fout: Invoegen zonder formulier-code/.test(t)));
  assert.ok(teksten.some((t) => /^fout: A\.b\.c is verplicht in het model/.test(t)));
  assert.ok(teksten.some((t) => /Sleutel k komt 2×/.test(t)));
});

test("valideer (09-12, taakformulier): bron en pad, binding als waarschuwing, afleiding, tekst en knop", () => {
  const { root } = parseLayout({
    type: "formulier",
    soort: "taak",
    elementen: [
      { type: "veld", bron: "proces", bronPad: "behandelaar", verborgen: true, afleiding: { soort: "huidigeGebruiker" } },
      { type: "veld", bron: "dossier", bronPad: "/advies/antwoord", key: "antwoord" },
      { type: "veld", bron: "dossier", bronPad: "/advies/datum", veld: "Zaak.advies.datum", elementId: "Zaak_Advies" },
      { type: "tekst", tekst: "Advies van {{dossier:/advies/auteur}}." },
      { type: "knop", label: "Advies geven" },
    ],
  });
  const m = valideer(root, new Set(["Zaak.advies.datum"]));
  assert.deepEqual(m.map((x) => [x.niveau, x.tekst]), [
    ["waarschuwing", "dossier:/advies/antwoord is niet gebonden aan een gegevenselement in het model."],
  ]);

  const fout = parseLayout({
    type: "formulier",
    soort: "vreemd",
    elementen: [
      { type: "veld", bron: "elders", bronPad: "x" },
      { type: "veld", bron: "dossier" },
      { type: "veld", key: "los" },
      { type: "veld", bron: "proces", bronPad: "d", afleiding: { soort: "javascript" } },
      { type: "tekst", tekst: "{{ data.a + data.b }}" },
      { type: "tekst" },
      { type: "knop" },
    ],
  }).root;
  const teksten = valideer(fout).map((x) => `${x.niveau}: ${x.tekst}`);
  assert.equal(teksten.length, 8, teksten.join("\n"));
  assert.ok(teksten.some((t) => /^fout: Onbekende soort formulier "vreemd"/.test(t)));
  assert.ok(teksten.some((t) => /^fout: .*onbekende bron "elders"/.test(t)));
  assert.ok(teksten.some((t) => /^fout: .*bron dossier zonder pad/.test(t)));
  assert.ok(teksten.some((t) => t === "fout: Veld zonder pad."));
  assert.ok(teksten.some((t) => /^fout: .*onbekende afleiding "javascript"/.test(t)));
  assert.ok(teksten.some((t) => /is geen adres/.test(t)));
  assert.ok(teksten.some((t) => t === "waarschuwing: Tekstblok zonder tekst."));
  assert.ok(teksten.some((t) => t === "waarschuwing: Knop zonder label."));
});

test("elementLabel: een veld met een bron heet naar zijn adres; tekst en knop", () => {
  assert.equal(elementLabel({ type: "veld", bron: "proces", bronPad: "behandelaar" }), "proces:behandelaar");
  assert.equal(elementLabel({ type: "veld", veld: "A.b.c", label: "C" }), "C (A.b.c)");
  assert.equal(elementLabel({ type: "tekst", tekst: "Let op\nmeer" }), "Tekst · Let op");
  assert.equal(elementLabel({ type: "knop", label: "Advies geven" }), "Knop · Advies geven");
});
