import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutNaarFormulierModel } from "./adapter.js";

const layout = {
  type: "formulier",
  elementen: [
    { type: "groep", label: "Product", elementen: [
      { type: "veld", veld: "Initiatief.producten.naam" },
      { type: "rij", elementen: [
        { type: "veld", veld: "Initiatief.producten.website", breedte: "50%" },
        { type: "veld", veld: "Initiatief.producten.git_repo", breedte: "50%" },
      ] },
      { type: "veld", veld: "Initiatief.producten.pitch", label: "Pitch!" },
    ] },
    { type: "lijst", bron: "Initiatief.bijdragen", label: "Bijdragen", elementen: [
      { type: "veld", veld: "toelichting" },
    ] },
    { type: "conditioneel", conditie: { veld: "Initiatief.producten.git_repo", op: "nietleeg" }, dan: [
      { type: "groep", label: "Repo aanwezig", elementen: [{ type: "veld", veld: "Initiatief.producten.git_repo", readonly: true }] },
    ] },
  ],
};
const meta = { naam: "Testformulier", doeltype: "Initiatief", status: "actief", isStandaard: true, definitieVersie: "1.0" };

function alle(model, type) {
  return Object.values(model.elements).filter((e) => e.elementType === type);
}

test("containers worden nodes; velden compartiment-regels", () => {
  const m = layoutNaarFormulierModel(layout, meta);
  assert.equal(alle(m, "formulier").length, 1);
  assert.equal(alle(m, "groep").length, 2);
  assert.equal(alle(m, "rij").length, 1);
  assert.equal(alle(m, "lijst").length, 1);
  assert.equal(alle(m, "conditioneel").length, 1);

  const groepProduct = alle(m, "groep").find((g) => g.naam === "Product");
  const velden = groepProduct.compartimenten[0].velden;
  assert.equal(velden.length, 2, "naam + pitch (rij is sub-container)");
  assert.equal(velden[0].data.veld, "Initiatief.producten.naam");
  assert.equal(velden[1].naam, "Pitch!", "label wint als weergavenaam");
  assert.equal(velden[1].data.volgorde, "2", "volgorde-index behouden");
});

test("nesting via bevat-connectoren met volgorde", () => {
  const m = layoutNaarFormulierModel(layout, meta);
  const bevat = alle(m, "bevat");
  // formulier→groep, formulier→lijst, formulier→conditioneel, groep→rij, conditioneel→groep
  assert.equal(bevat.length, 5);
  const vanFormulier = bevat.filter((c) => m.elements[c.source].elementType === "formulier");
  assert.deepEqual(vanFormulier.map((c) => c.data.volgorde), ["0", "1", "2"]);
  for (const c of bevat) {
    assert.ok(m.elements[c.source] && m.elements[c.target], "source/target bestaan");
  }
});

test("meta landt op het formulier-element + coreModel", () => {
  const m = layoutNaarFormulierModel(layout, meta);
  const frm = alle(m, "formulier")[0];
  assert.equal(frm.naam, "Testformulier");
  assert.equal(frm.data.doeltype, "Initiatief");
  assert.equal(frm.data.status, "actief");
  assert.equal(frm.data.isStandaard, true);
  assert.equal(m.meta.naam, "Testformulier");
});

test("conditie + lijst-bron als properties; diagram met posities", () => {
  const m = layoutNaarFormulierModel(layout, meta);
  const cond = alle(m, "conditioneel")[0];
  assert.equal(cond.data.conditieVeld, "Initiatief.producten.git_repo");
  const lijst = alle(m, "lijst")[0];
  assert.equal(lijst.data.bron, "Initiatief.bijdragen");
  const diag = Object.values(m.diagrams)[0];
  assert.equal(diag.nodes.length, 6, "elke container een node");
  assert.ok(diag.nodes.every((n) => Number.isFinite(n.position.x) && Number.isFinite(n.position.y)));
});

test("string-als (legacy) wordt nietleeg-conditie; lege layout → leeg model", () => {
  const m1 = layoutNaarFormulierModel({ type: "formulier", elementen: [{ type: "conditioneel", als: "git_repo", dan: [] }] });
  const cond = Object.values(m1.elements).find((e) => e.elementType === "conditioneel");
  assert.equal(cond.data.conditieVeld, "git_repo");
  const m2 = layoutNaarFormulierModel(null);
  assert.equal(Object.keys(m2.elements).length, 0);
});

// ── P2: reverse + round-trip ─────────────────────────────────────────────
import { formulierModelNaarLayout } from "./adapter.js";

test("round-trip: layout → model → layout is verliesvrij", () => {
  const m = layoutNaarFormulierModel(layout, meta);
  const terug = formulierModelNaarLayout(m);
  assert.deepEqual(terug.layout, layout);
  assert.deepEqual(terug.meta, meta);
});

test("reverse: volgorde gereconstrueerd uit indices (veld tussen containers)", () => {
  const gemengd = {
    type: "formulier",
    elementen: [
      { type: "veld", veld: "A.b.x" },
      { type: "groep", label: "G", elementen: [] },
      { type: "veld", veld: "A.b.y" },
    ],
  };
  const terug = formulierModelNaarLayout(layoutNaarFormulierModel(gemengd, {}));
  assert.deepEqual(terug.layout.elementen.map((e) => e.type), ["veld", "groep", "veld"]);
  assert.equal(terug.layout.elementen[2].veld, "A.b.y");
});

test("reverse: notities genegeerd, geen formulier-root → layout null", () => {
  const m = layoutNaarFormulierModel(layout, meta);
  m.elements["noot"] = { id: "noot", elementType: "notitie", data: { tekst: "x" }, compartimenten: [] };
  const terug = formulierModelNaarLayout(m);
  assert.deepEqual(terug.layout, layout, "notitie verandert de layout niet");
  assert.equal(formulierModelNaarLayout({ elements: {} }).layout, null);
});

test("round-trip: vasteWaarde/kopieerNaar op veld en widget/min/max op lijst blijven behouden (stap A)", () => {
  const lay = {
    type: "formulier",
    elementen: [
      { type: "veld", veld: "Initiatief.aanmeldstatussen.status", vasteWaarde: "nieuwe_aanmelding" },
      { type: "veld", veld: "Initiatief.planningen.startdatum", kopieerNaar: "Initiatief.aanvang.datum", widget: "radio" },
      { type: "veld", veld: "Initiatief.initiatief_organisaties.organisatie_id", nieuwFormulier: "3" },
      { type: "lijst", bron: "Initiatief.betrokken_organisatie", widget: "meerkeuze", elementen: [{ type: "veld", veld: "type" }] },
      { type: "lijst", bron: "Initiatief.bijdragen", label: "Regie", min: 1, max: 1, elementen: [{ type: "veld", veld: "type_bijdrage", vasteWaarde: "Regie" }, { type: "veld", veld: "schaal" }] },
    ],
  };
  const m = layoutNaarFormulierModel(lay, { naam: "t" });
  const lijst = Object.values(m.elements).find((e) => e.elementType === "lijst" && e.data.widget === "meerkeuze");
  assert.ok(lijst, "widget landt in lijst-data");
  assert.deepEqual(formulierModelNaarLayout(m).layout, lay);
});

test("round-trip: vorm + vormConfig (image-map) op veld en lijst blijven behouden", () => {
  const vormConfig = { image: "/plattegrond.svg", areas: [{ value: "zaal-a", shape: "rect", coords: [0, 0, 0.5, 0.5] }] };
  const lay = {
    type: "formulier",
    elementen: [
      { type: "veld", veld: "Reservering.ruimtes.ruimte", vorm: "image-map", vormConfig },
      { type: "lijst", bron: "Reservering.voorzieningen", vorm: "image-map", vormConfig, elementen: [{ type: "veld", veld: "voorziening" }] },
    ],
  };
  const m = layoutNaarFormulierModel(lay, { naam: "t" });
  const lijst = Object.values(m.elements).find((e) => e.elementType === "lijst");
  assert.equal(typeof lijst.data.vormConfig, "string", "node-data zijn strings");
  assert.deepEqual(formulierModelNaarLayout(m).layout, lay);
});

// ── FD-uitbreidingen voor e-diensten (10-11) ─────────────────────────────
test("round-trip: stap, invoegen, key/verplicht/elementId, getypte conditie, code en onbekende eigenschappen", () => {
  const gpk = {
    type: "formulier",
    elementen: [
      { type: "stap", key: "soort-kaart", label: "Soort kaart", elementen: [
        { type: "veld", veld: "Gpk.kaart.soort", key: "soort", label: "Welke kaart?", verplicht: true, elementId: "Gpk_Kaart", uitleg: "gpk-soort" },
        { type: "conditioneel", conditie: { veld: "Gpk.kaart.eerdereKaart", op: "==", waarde: true }, dan: [
          { type: "veld", veld: "Gpk.kaart.nummer", validatie: { pattern: "^[0-9]+$" } },
        ] },
      ] },
      { type: "stap", key: "pasfoto", label: "Pasfoto", elementen: [
        { type: "lijst", bron: "Gpk.bijlagen", min: 1, max: 1, elementen: [
          { type: "veld", veld: "naam", vasteWaarde: "pasfoto" },
          { type: "veld", veld: "documentUrl", key: "pasfoto", verplicht: true, vorm: "bestand", vormConfig: { accept: ["image/jpeg"], resizeTo: { width: 2000, height: 2000 } } },
        ] },
        { type: "invoegen", formulier: "aanvraag-algemeen" },
      ] },
    ],
  };
  const m = layoutNaarFormulierModel(gpk, { naam: "GPK", code: "gpk-aanvragen", doeltype: "Gpk" });
  const typen = Object.values(m.elements).map((e) => e.elementType);
  assert.ok(typen.includes("stap") && typen.includes("invoegen"));
  const terug = formulierModelNaarLayout(m);
  assert.deepEqual(terug.layout, gpk);
  assert.equal(terug.meta.code, "gpk-aanvragen");
  assert.strictEqual(terug.layout.elementen[0].elementen[1].conditie.waarde, true, "vinkje blijft boolean");
});

// ── Taakformulieren (09-12) ──────────────────────────────────────────────
const taak = {
  type: "formulier",
  soort: "taak",
  elementen: [
    { type: "tekst", tekst: "## Beoordeel het advies\nAdvies van {{dossier:/advies/auteur}}.", soort: "instructie", key: "uitleg" },
    { type: "veld", bron: "proces", bronPad: "behandelaar", key: "behandelaar", verborgen: true, afleiding: { soort: "huidigeGebruiker" } },
    { type: "groep", label: "Advies", elementen: [
      { type: "veld", bron: "dossier", bronPad: "/advies/antwoord", key: "antwoord", label: "Antwoord", verplicht: true, leesUit: "dossier:/adviesvraag/concept" },
      // Later gebonden: het veldpad en het elementId komen erbij, de sleutel blijft.
      { type: "veld", veld: "Zaak.advies.datum", elementId: "Zaak_Advies", bron: "dossier", bronPad: "/advies/datum", key: "datum", afleiding: { soort: "datumPlus", dagen: 3 } },
    ] },
    { type: "knop", label: "Advies geven", actie: "indienen", key: "geef" },
    { type: "knop", label: "Terug naar aanvrager", actie: "terugsturen", component: "eigen" },
  ],
};

test("taakformulier: round-trip van soort, bron, leesUit, verborgen, afleiding, tekst en knop", () => {
  const m = layoutNaarFormulierModel(taak, { naam: "Advies beoordelen", code: "advies-beoordelen" });
  const els = Object.values(m.elements);
  const wortel = els.find((e) => e.elementType === "formulier");
  assert.equal(wortel.data.soort, "taak");
  assert.equal(els.filter((e) => e.elementType === "knop").length, 2);
  const tekst = els.find((e) => e.elementType === "tekst");
  assert.equal(tekst.naam, "Beoordeel het advies", "de eerste regel is de titel van het vak");
  const verborgen = wortel.compartimenten[0].velden[0];
  assert.equal(verborgen.naam, "behandelaar", "zonder label of veldpad heet het veld naar zijn pad");
  assert.equal(typeof verborgen.data.afleiding, "string", "node-data zijn strings");
  assert.deepEqual(formulierModelNaarLayout(m).layout, taak);
});

test("taakformulier: het profiel kent de nieuwe typen en eigenschappen", async () => {
  const { formulierDiagramType } = await import("./index.js");
  const typen = formulierDiagramType.elementTypes.map((t) => t.id);
  assert.ok(typen.includes("tekst") && typen.includes("knop"));
  const bevat = formulierDiagramType.elementTypes.find((t) => t.id === "bevat");
  assert.ok(bevat.doel.elementTypes.includes("tekst") && bevat.doel.elementTypes.includes("knop"));
  assert.ok(!bevat.bron.elementTypes.includes("tekst"), "een tekstblok is een blad");
  const veld = formulierDiagramType.fieldTypes[0].properties;
  for (const k of ["bron", "bronPad", "leesUit", "verborgen", "afleiding"]) assert.ok(veld.some((p) => p.key === k), k);
  assert.ok(!veld.find((p) => p.key === "veld").verplicht, "het veldpad is niet meer hard verplicht");
});

test("twee formulieren in het model: het formulier van het actieve diagram gaat terug", () => {
  const leeg = layoutNaarFormulierModel({ type: "formulier", elementen: [] }, { naam: "Formulier" });
  const taak = layoutNaarFormulierModel({ type: "formulier", soort: "taak", elementen: [{ type: "knop", label: "Verstuur", actie: "indienen" }] }, { naam: "advies-geven" });
  // Het tweede model naast het eerste, met eigen id's (zoals de import "toevoegen" doet).
  const her = (id) => `imp_${id}`;
  const elements = { ...leeg.elements };
  for (const e of Object.values(taak.elements)) {
    elements[her(e.id)] = { ...e, id: her(e.id), ...(e.source ? { source: her(e.source), target: her(e.target) } : {}) };
  }
  const [dLeeg] = Object.values(leeg.diagrams);
  const [dTaak] = Object.values(taak.diagrams);
  const diagrams = {
    [dLeeg.id]: dLeeg,
    imp_d: { ...dTaak, id: "imp_d", nodes: dTaak.nodes.map((n) => ({ ...n, id: her(n.id), elementId: her(n.elementId) })) },
  };
  assert.equal(formulierModelNaarLayout({ elements, diagrams, actiefDiagramId: "imp_d" }).meta.naam, "advies-geven");
  assert.equal(formulierModelNaarLayout({ elements, diagrams, actiefDiagramId: "imp_d" }).layout.elementen.length, 1);
  assert.equal(formulierModelNaarLayout({ elements, diagrams, actiefDiagramId: dLeeg.id }).meta.naam, "Formulier");
  // Zonder actief diagram: het eerste, zoals voorheen.
  assert.equal(formulierModelNaarLayout({ elements }).meta.naam, "Formulier");
});
