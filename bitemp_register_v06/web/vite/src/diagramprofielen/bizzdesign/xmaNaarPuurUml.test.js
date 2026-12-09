// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { maakXmlStroom, ontsnapXml } from "./xmlStroom.js";
import { leesXma, maakXmaLezer, isXmaBestand } from "./xmaLezer.js";
import { xmaNaarPuurUml } from "./xmaNaarPuurUml.js";
import { rtfNaarTekst, sleutelUitNaam } from "./bizzHulp.js";

const tekst = fs.readFileSync(new URL("./fixtures/bibliotheek.xmam", import.meta.url), "utf8");
const uml = (opties) => leesXma(tekst, opties).modellen.find((m) => m.taal === "UML");
const metNaam = (model, naam) => Object.values(model.elements).find((e) => e.naam === naam);

test("xmlStroom: elementen, attributen met > erin, entiteiten, CDATA en overslaan", () => {
  const gezien = [];
  const stroom = maakXmlStroom({
    open: (naam, a) => (naam === "weg" ? false : void gezien.push(["open", naam, a])),
    sluit: (naam) => gezien.push(["sluit", naam]),
    tekst: (t) => t.trim() && gezien.push(["tekst", t]),
  });
  stroom.voer(`<?xml version="1.0"?><a x="1 > 0" y='&amp;'><!-- <b> --><weg><b>niet</b><c/></weg><d>t &lt; u<![CDATA[<ruw>]]></d><e/></a>`);
  stroom.klaar();
  assert.deepEqual(gezien, [
    ["open", "a", { x: "1 > 0", y: "&" }],
    ["open", "d", {}],
    ["tekst", "t < u"],
    ["tekst", "<ruw>"],
    ["sluit", "d"],
    ["open", "e", {}],
    ["sluit", "e"],
    ["sluit", "a"],
  ]);
  assert.equal(ontsnapXml("&#233;&#xE9;&onbekend;"), "éé&onbekend;");
});

test("xmlStroom: het resultaat hangt niet af van waar de stukken breken", () => {
  const heel = leesXma(tekst);
  for (const maat of [1, 7, 64, 1000]) {
    const lezer = maakXmaLezer();
    for (let i = 0; i < tekst.length; i += maat) lezer.voer(tekst.slice(i, i + maat));
    assert.deepEqual(lezer.resultaat().pakket, heel.pakket, `stukken van ${maat}`);
  }
});

test("xmaLezer: pakket, modellen met map en taal; metamodellen en accounts blijven buiten", () => {
  const r = leesXma(tekst);
  assert.equal(r.naam, "Bibliotheek & Co");
  assert.deepEqual(r.formaat, { versie: "2.0", metMetamodellen: true });
  assert.deepEqual(r.modellen.map((m) => [m.taal, m.naam, m.pad, m.gelezen]), [
    ["BPMN", "Uitleenproces", [], true],
    ["UML", "Gegevensmodel", ["Architectuur"], true],
  ]);
  assert.ok(!JSON.stringify(r.pakket).includes("example.org"), "accounts worden niet gelezen");
  assert.ok(!JSON.stringify(r.pakket).includes("iVBOR"), "metamodellen worden niet gelezen");
  assert.ok(isXmaBestand(new TextEncoder().encode(tekst).buffer, "iets.xml"));
});

test("xmaLezer: wilModel slaat de inhoud van andere talen over, de naam blijft", () => {
  const r = leesXma(tekst, { wilModel: (m) => m.taal === "UML" });
  const bpmn = r.modellen.find((m) => m.taal === "BPMN");
  assert.equal(bpmn.naam, "Uitleenproces");
  assert.equal(bpmn.gelezen, false);
  assert.ok(!JSON.stringify(bpmn.knoop).includes("BPMN_Task"));
  assert.match(xmaNaarPuurUml(bpmn).verslag.meldingen[0], /niet gelezen/);
});

test("elementen: schema en package als package, velden, type, documentatie", () => {
  const m = xmaNaarPuurUml(uml(), { sleutel: "bieb" });
  const boek = metNaam(m, "Boek");
  assert.equal(boek.id, "bz-bieb-320");
  assert.equal(boek.elementType, "klasse");
  assert.equal(boek.data.beschrijving, "Een uitgave met één titel.\nTweede regel.");
  assert.match(boek.data.bizzDocRtf, /^\{\\rtf1/);
  const [attributen, operaties] = boek.compartimenten;
  assert.deepEqual(attributen.velden.map((v) => [v.naam, v.data.zichtbaarheid, v.data.typeLabel, v.data.afgeleid]), [
    ["titel", "Private", undefined, undefined],
    ["genre", undefined, "Genre", true],
  ]);
  assert.deepEqual(operaties.velden.map((v) => v.naam), ["leen uit()"]);
  assert.equal(metNaam(m, "Luisterboek").data.abstract, true);
  assert.deepEqual(metNaam(m, "Genre").compartimenten[0].velden.map((v) => v.naam), ["roman"]);
  // Schema "Model" → package; package "Collectie" erin; Boek in Collectie.
  assert.ok(m.elements["bz-bieb-300~bevat~bz-bieb-310"]);
  assert.ok(m.elements["bz-bieb-310~bevat~bz-bieb-320"]);
  assert.equal(m.verslag.overgeslagen.UML_AssociationJunction, 1);
});

test("relaties: het geheel wordt het doel, niet-navigeerbaar bepaalt de pijl", () => {
  const m = xmaNaarPuurUml(uml(), { sleutel: "bieb" });
  const heeft = m.elements["bz-bieb-361"];
  // Bizzdesign: composite aan de kant van Boek (from). puur-uml: deel = bron, geheel = doel.
  // puur-uml 3.0.0: de ruit is een eigenschap van de associatie, geen eigen type.
  assert.equal(heeft.elementType, "associatie");
  assert.equal(heeft.data.aggregatie, "samengesteld");
  assert.equal(heeft.geheelAanDoel, undefined);
  assert.equal(heeft.source, "bz-bieb-330");
  assert.equal(heeft.target, "bz-bieb-320");
  assert.equal(heeft.data.bronKardinaliteit, "0..*");
  assert.equal(heeft.data.bronRolNaam, "exemplaren");
  assert.equal(heeft.data.bronGeordend, true);
  assert.equal(heeft.data.doelKardinaliteit, "1");
  const gericht = m.elements["bz-bieb-363"];
  assert.equal(gericht.elementType, "associatie");
  assert.equal(gericht.data.directioneel, true);
  assert.deepEqual([gericht.source, gericht.target], ["bz-bieb-335", "bz-bieb-320"]);
  assert.equal(m.elements["bz-bieb-362"].elementType, "generalisatie");
  assert.equal(m.elements["bz-bieb-365"].naam, "«import»");
  // Associatieklasse: de koppeling is geen lijn; de klasse Uitlening is opgegaan in de compositie.
  assert.equal(metNaam(m, "Uitlening").id, "bz-bieb-361");
  assert.equal(m.elements["bz-bieb-364"], undefined);
  assert.equal(m.verslag.overgeslagen["relatie buiten bereik (UML_Dependency)"], 1);
});

test("diagram: geneste posities, schaal, knikken, notitie, verborgen lijnen", () => {
  const m = xmaNaarPuurUml(uml(), { sleutel: "bieb", schaal: 0.5 });
  const d = m.diagrams["bzd-bieb-400"];
  assert.equal(d.naam, "Overzicht collectie");
  assert.deepEqual(d.bizzMap, ["Views"]);
  const node = (id) => d.nodes.find((n) => n.elementId === id);
  assert.deepEqual(node("bz-bieb-310"), { elementId: "bz-bieb-310", position: { x: 50, y: 100 }, size: { width: 300, height: 200 } });
  // Boek staat in de package-vorm: (100+40, 200+100) × 0,5.
  assert.deepEqual(node("bz-bieb-320").position, { x: 70, y: 150 });
  assert.equal(m.elements["bz-bieb-320"].data.kleur, "#ff8000");
  // De package staat vóór zijn inhoud in de lijst (de inhoud tekent erbovenop).
  assert.ok(d.nodes.indexOf(node("bz-bieb-310")) < d.nodes.indexOf(node("bz-bieb-320")));
  // De compositie is omgedraaid, dus de knikken ook.
  assert.deepEqual(d.lijnen["bz-bieb-361"], { knikken: [{ x: 400, y: 100 }, { x: 400, y: 195 }] });
  assert.deepEqual(d.lijnen["bz-bieb-362"], { vorm: "recht" });
  // Luisterboek—Boek en de import Collectie→Genre bestaan wel, maar stonden niet op de view.
  assert.deepEqual(d.verborgenConnectoren, ["bz-bieb-365"]);
  const notitie = m.elements["bz-bieb-540"];
  assert.equal(notitie.elementType, "notitie");
  assert.equal(notitie.data.tekst, "Let op:\nverzonnen");
  assert.equal(notitie.data.kleur, "#ffffc8");
  assert.equal(d.verbergCompartimenten, undefined, "er is een attribuut getekend");
  assert.equal(m.verslag.overgeslagen["view UML_UseCaseDiagram"], 1);
  assert.equal(m.verslag.diagrammen, 1);
});

test("associatieklasse: de klasse gaat op in de associatie, met box, anker en aanhechtpunten", () => {
  const m = xmaNaarPuurUml(uml(), { sleutel: "bieb", schaal: 0.5 });
  // Bewerking (klasse 345) hoort bij de associatie Luisterboek–Boek (363): één element.
  assert.equal(m.elements["bz-bieb-345"], undefined);
  const ak = m.elements["bz-bieb-363"];
  assert.equal(ak.elementType, "associatie");
  assert.equal(ak.naam, "Bewerking");
  assert.equal(ak.data.bizzKlasseId, "345");
  assert.deepEqual(ak.compartimenten.map((c) => [c.compartmentType, c.velden.map((v) => v.naam)]), [["attributen", ["voorlezer"]]]);
  // Het lidmaatschap van de package wijst nu naar de associatie.
  assert.ok(Object.values(m.elements).some((e) => e.elementType === "bevat" && e.target === "bz-bieb-363"));
  // Ook op een lijn met een ruit (3.0.0): Uitlening gaat op in de compositie Boek–Exemplaar.
  assert.equal(m.elements["bz-bieb-340"], undefined);
  assert.equal(m.elements["bz-bieb-361"].naam, "Uitlening");
  assert.equal(m.elements["bz-bieb-361"].data.aggregatie, "samengesteld");
  assert.equal(Object.keys(m.verslag.overgeslagen).some((k) => k.startsWith("associatieklasse niet samengevoegd")), false);

  const d = m.diagrams["bzd-bieb-400"];
  assert.deepEqual(d.gedaanteOverrides, { "bz-bieb-363": "box" });
  // De klasse-vorm is de box; het anker ligt halverwege de lijn: (1000,890)–(340,480) → (670,685) × 0,5 − 7.
  assert.deepEqual(d.nodes.find((n) => n.elementId === "bz-bieb-363"), {
    elementId: "bz-bieb-363",
    position: { x: 100, y: 400 },
    size: { width: 200, height: 90 },
    ankerPosition: { x: 328, y: 336 },
  });
  // Aanhechtpunten buiten het midden (links-midden van Luisterboek, onder-midden van Boek) gaan mee als knik.
  assert.deepEqual(d.lijnen["bz-bieb-363"], { knikken: [{ x: 500, y: 445 }, { x: 170, y: 240 }] });
});

test("hulp: rtf naar tekst en sleutel uit naam", () => {
  assert.equal(rtfNaarTekst("gewone tekst"), "gewone tekst");
  assert.equal(rtfNaarTekst("{\\rtf1{\\fonttbl{\\f0 Arial;}}{\\*\\generator X;}\\b vet\\b0  en \\u8364?\\tab \\{x\\}\\par}"), "vet en €\t{x}");
  assert.equal(sleutelUitNaam("Gemeente Waterstede (één)"), "gemeente-waterstede-een");
});
