// Lezer form.io → taakformulier. Het formulier hieronder is zelf opgesteld (verzonnen), in de vorm
// van een taakformulier van GZAC/Valtimo.
import test from "node:test";
import assert from "node:assert/strict";
import { formioNaarLayout, bronVanSleutel } from "./formioNaarLayout.js";
import { formioNaarFormulierModel, naamUitBestand } from "./importFormio.js";
import { formulierModelNaarLayout } from "./adapter.js";
import { valideer, parseLayout } from "../../formuliereditor/layoutModel.js";

const formio = () => ({
  display: "form",
  components: [
    { type: "content", key: "uitleg", input: false, html: "<p>Beoordeel het <strong>advies</strong> van {{ data.advies?.auteur }}.</p><p>Op {{ moment().format('DD MMMM') }}</p>" },
    { type: "htmlelement", key: "letOp", tag: "p", className: "alert alert-warning", content: "Let op: de termijn loopt.", input: false, tableView: false },
    { type: "hidden", key: "pv.behandelaar", input: true, calculateValue: "var user = Formio.getUser(); value = user ? user.name : '';" },
    { type: "hidden", key: "ingevuldOp", input: true, calculateValue: "value = new Date().toISOString();" },
    {
      type: "columns", key: "kolommen", input: false,
      columns: [
        { width: 6, components: [{ type: "textfield", key: "aanvrager.voornaam", label: "Voornaam", input: true, tableView: true, validate: { required: true, maxLength: 40 } }] },
        { width: 6, components: [{ type: "textfield", key: "aanvrager.achternaam", label: "Achternaam", input: true, disabled: true, properties: { sourceKey: "doc:/persoon/achternaam" } }] },
      ],
    },
    { type: "textfield", key: "volledigeNaam", label: "Naam", input: true, calculateValue: "value = [data.aanvrager.voornaam, data.aanvrager.achternaam].filter(Boolean).join(' ');" },
    { type: "radio", key: "advies.oordeel", label: "Oordeel", input: true, values: [{ label: "Akkoord", value: "AKKOORD" }, { label: "Niet akkoord", value: "NIET_AKKOORD" }], validate: { required: true } },
    { type: "checkbox", key: "advies.spoed", label: "Spoed", input: true },
    { type: "textarea", key: "advies.toelichting", label: "Toelichting", input: true, conditional: { show: true, when: "advies.oordeel", eq: "NIET_AKKOORD" }, tooltip: "Waarom niet?" },
    { type: "datetime", key: "advies.uiterlijk", label: "Uiterlijk", input: true, conditional: { show: true, when: "advies.oordeel", eq: "NIET_AKKOORD" }, enableTime: false, format: "dd-MM-yyyy",
      customDefaultValue: "value = moment().add(3, 'days').startOf('day').toISOString();" },
    { type: "textfield", key: "advies.spoedreden", label: "Reden van spoed", input: true, customConditional: "show = data.advies.spoed;" },
    { type: "textfield", key: "advies.vervolg", label: "Vervolg", input: true, customConditional: "show = data.advies?.toelichting !== null && data.advies?.toelichting !== undefined && data.advies?.toelichting !== '';" },
    { type: "textfield", key: "advies.bijzonder", label: "Bijzonder", input: true, customConditional: "show = data.a == 'x' || data.b == 'y';" },
    { type: "select", key: "advies.collega", label: "Collega", input: true, dataSrc: "url", data: { url: "../api/v1/users/authority/ROLE_X" }, valueProperty: "fullName",
      properties: { targetKey: "pv:collega" }, logic: [{ name: "Verplicht", trigger: { type: "simple" }, actions: [] }] },
    { type: "textfield", key: "zaaknaam", label: "Zaak", input: true, properties: { sourceKey: "zaak:omschrijving" } },
    {
      type: "container", key: "melder", input: true, label: "Container", title: "Melder",
      components: [{ type: "email", key: "email", label: "E-mail", input: true, validate: { pattern: ".+@.+", customMessage: "Geen e-mailadres" } }],
    },
    {
      type: "datagrid", key: "advies.gedeeldMet", label: "Gedeeld met", input: true,
      components: [{ type: "textfield", key: "naam", label: "Naam", input: true }],
    },
    { type: "fieldset", key: "bijlagen", legend: "Bijlagen", input: false, components: [{ type: "documenten-api-file", key: "bijlage", label: "Bijlage", input: true, customOptions: { status: "definitief" } }] },
    { type: "button", key: "submit", label: "Advies geven", input: true, action: "custom", custom: "component.disabled = true; form.submit();", disableOnInvalid: true },
  ],
});

const lees = () => formioNaarLayout(formio(), { naam: "advies-geven" });
/** Alle elementen van een layout, plat. */
function plat(el, uit = []) {
  uit.push(el);
  for (const k of [...(el.elementen || []), ...(el.dan || [])]) plat(k, uit);
  return uit;
}
const metKey = (layout, key) => plat(layout).find((e) => e.key === key);

test("waar een waarde woont: dossier, procesvariabele, doc: en pv:", () => {
  assert.deepEqual(bronVanSleutel("advies.oordeel"), { bron: "dossier", pad: "/advies/oordeel" });
  assert.deepEqual(bronVanSleutel("kaal"), { bron: "dossier", pad: "/kaal" });
  assert.deepEqual(bronVanSleutel("pv.behandelaar"), { bron: "proces", pad: "behandelaar" });
  assert.deepEqual(bronVanSleutel("pv:behandelaar"), { bron: "proces", pad: "behandelaar" });
  assert.deepEqual(bronVanSleutel("doc:/a/b"), { bron: "dossier", pad: "/a/b" });
});

test("de wortel is een taakformulier en haalt de toets zonder fouten", () => {
  const { layout, meta } = lees();
  assert.equal(layout.type, "formulier");
  assert.equal(layout.soort, "taak");
  assert.equal(meta.naam, "advies-geven");
  const fouten = valideer(parseLayout(layout).root).filter((m) => m.niveau === "fout");
  assert.deepEqual(fouten, []);
});

test("velden: bron en pad, vorm, verplicht, alleen-lezen, validatie en uitleg", () => {
  const { layout } = lees();
  const voornaam = metKey(layout, "aanvrager.voornaam");
  assert.deepEqual(
    { type: voornaam.type, bron: voornaam.bron, bronPad: voornaam.bronPad, verplicht: voornaam.verplicht, breedte: voornaam.breedte, validatie: voornaam.validatie, formioType: voornaam.formioType },
    { type: "veld", bron: "dossier", bronPad: "/aanvrager/voornaam", verplicht: true, breedte: "50%", validatie: { maxLength: 40 }, formioType: "textfield" }
  );
  assert.equal(voornaam.tableView, undefined, "ruis van de bouwer komt niet mee");
  const achternaam = metKey(layout, "aanvrager.achternaam");
  assert.equal(achternaam.readonly, true);
  assert.equal(achternaam.leesUit, "dossier:/persoon/achternaam");
  assert.equal(achternaam.properties, undefined, "de sourceKey is vertaald");
  assert.equal(metKey(layout, "advies.oordeel").vorm, "radio-group");
  assert.equal(metKey(layout, "advies.oordeel").values.length, 2, "de keuzes reizen mee");
  assert.equal(metKey(layout, "advies.toelichting").vorm, "text-area");
  assert.equal(metKey(layout, "advies.toelichting").uitlegTekst, "Waarom niet?");
  assert.equal(metKey(layout, "bijlage").vorm, "bestand");
  assert.deepEqual(metKey(layout, "bijlage").customOptions, { status: "definitief" });
  // Een container nest de data: de sleutel van het kind is relatief aan de zijne.
  const email = metKey(layout, "melder.email");
  assert.equal(email.bronPad, "/melder/email");
  assert.deepEqual(email.validatie, { pattern: ".+@.+", foutmelding: "Geen e-mailadres" });
  // targetKey wint van de sleutel.
  const collega = metKey(layout, "advies.collega");
  assert.deepEqual([collega.bron, collega.bronPad], ["proces", "collega"]);
});

test("afleidingen: huidige gebruiker, samenvoegen, datum plus dagen", () => {
  const { layout, verslag } = lees();
  const behandelaar = metKey(layout, "pv.behandelaar");
  assert.deepEqual([behandelaar.bron, behandelaar.bronPad, behandelaar.verborgen], ["proces", "behandelaar", true]);
  assert.deepEqual(behandelaar.afleiding, { soort: "huidigeGebruiker" });
  assert.equal(behandelaar.calculateValue, undefined, "vertaald: de code hoeft niet mee");
  assert.deepEqual(metKey(layout, "volledigeNaam").afleiding, { soort: "samenvoegen", delen: ["dossier:/aanvrager/voornaam", "dossier:/aanvrager/achternaam"] });
  // Het moment van invullen wordt de datum van vandaag; het tijdstip valt weg, dus de code blijft erbij.
  const op = metKey(layout, "ingevuldOp");
  assert.deepEqual(op.afleiding, { soort: "datumPlus", dagen: 0 });
  assert.match(op.calculateValue, /toISOString/);
  assert.ok(verslag.meldingen.some((m) => m.key === "ingevuldOp" && m.code === "FORMIO-AFLEIDING"));
  // Een beginwaarde in code op een veld dat de invuller kan wijzigen is geen afleiding.
  const uiterlijk = metKey(layout, "advies.uiterlijk");
  assert.equal(uiterlijk.afleiding, undefined);
  assert.match(uiterlijk.customDefaultValue, /add\(3/);
  assert.equal(uiterlijk.enableTime, false, "een afwijking van de standaard blijft staan");
});

test("tonen-als: eenvoudig en uit JavaScript; buren met dezelfde conditie delen één blok", () => {
  const { layout, verslag } = lees();
  const blokken = plat(layout).filter((e) => e.type === "conditioneel");
  const opOordeel = blokken.find((b) => b.conditie.veld === "dossier:/advies/oordeel");
  assert.deepEqual(opOordeel.conditie, { veld: "dossier:/advies/oordeel", op: "==", waarde: "NIET_AKKOORD" });
  assert.deepEqual(opOordeel.dan.map((e) => e.key), ["advies.toelichting", "advies.uiterlijk"]);
  // Een vinkje vergelijkt met true; "niet leeg" in drie delen is nietleeg.
  assert.deepEqual(blokken.find((b) => b.dan[0].key === "advies.spoedreden").conditie, { veld: "dossier:/advies/spoed", op: "==", waarde: true });
  assert.deepEqual(blokken.find((b) => b.dan[0].key === "advies.vervolg").conditie, { veld: "dossier:/advies/toelichting", op: "nietleeg" });
  // Wat geen vaste vorm is, blijft als code op het element en staat in het verslag.
  const bijzonder = metKey(layout, "advies.bijzonder");
  assert.match(bijzonder.customConditional, /\|\|/);
  assert.ok(!blokken.some((b) => b.dan.includes(bijzonder)));
  assert.equal(verslag.bewaard["tonen-als in JavaScript"], 1);
});

test("tekst en knop", () => {
  const { layout, verslag } = lees();
  const uitleg = metKey(layout, "uitleg");
  assert.equal(uitleg.type, "tekst");
  // Een data-pad wordt een adres; een expressie blijft staan en staat in het verslag.
  assert.equal(uitleg.tekst, "Beoordeel het **advies** van {{dossier:/advies/auteur}}.\n\nOp {{ moment().format('DD MMMM') }}");
  assert.equal(verslag.bewaard["expressie in een tekst"], 1);
  assert.deepEqual([metKey(layout, "letOp").soort, metKey(layout, "letOp").tekst], ["waarschuwing", "Let op: de termijn loopt."]);
  const knop = metKey(layout, "submit");
  assert.deepEqual({ type: knop.type, label: knop.label, actie: knop.actie }, { type: "knop", label: "Advies geven", actie: "indienen" });
  assert.equal(knop.custom, undefined, "indienen via code is gewoon indienen");
});

test("indeling: kolommen, groep, container en lijst", () => {
  const { layout } = lees();
  const rij = plat(layout).find((e) => e.type === "rij");
  assert.deepEqual(rij.elementen.map((e) => e.key), ["aanvrager.voornaam", "aanvrager.achternaam"]);
  assert.equal(plat(layout).find((e) => e.type === "groep" && e.formioType === "fieldset").label, "Bijlagen");
  const container = plat(layout).find((e) => e.formioType === "container");
  assert.deepEqual([container.type, container.label, container.formioKey], ["groep", "Melder", "melder"]);
  const lijst = plat(layout).find((e) => e.type === "lijst");
  assert.equal(lijst.bron, "dossier:/advies/gedeeldMet");
  assert.deepEqual(lijst.elementen.map((e) => [e.veld, e.bron]), [["naam", undefined]]);
});

test("wat niet vertaald is, staat in het verslag", () => {
  const { verslag } = lees();
  assert.equal(verslag.bewaard["keuzelijst uit een API of code"], 1);
  assert.equal(verslag.bewaard["logica (verplicht of uitgeschakeld onder voorwaarde)"], 1);
  assert.equal(verslag.bewaard["sourceKey met een onbekend voorvoegsel"], 1);
  assert.ok(verslag.meldingen.some((m) => m.key === "zaaknaam" && m.code === "FORMIO-BRON"));
  assert.equal(verslag.velden, 17);
});

test("door het profiel en terug geeft dezelfde layout", () => {
  const { model, layout } = formioNaarFormulierModel(JSON.stringify(formio()), "C:\\pakket\\form\\advies-geven.form.json");
  assert.equal(model.meta.naam, "advies-geven");
  assert.equal(model.meta.code, "advies-geven");
  const canoniek = (v) => (Array.isArray(v) ? v.map(canoniek) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canoniek(v[k])])) : v);
  assert.deepEqual(canoniek(formulierModelNaarLayout(model).layout), canoniek(layout));
});

test("bestand: naam uit de bestandsnaam, en een duidelijke fout bij iets anders", () => {
  assert.equal(naamUitBestand("a/b/advies-geven.form.json"), "advies-geven");
  assert.equal(naamUitBestand("los.json"), "los");
  assert.throws(() => formioNaarFormulierModel("{", "x.json"), /geen geldige JSON/);
  assert.throws(() => formioNaarFormulierModel('{"naam":"x"}', "x.json"), /components/);
});
