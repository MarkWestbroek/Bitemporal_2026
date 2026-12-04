import { test } from "node:test";
import assert from "node:assert/strict";
import { bedrag, datum, jaNee, kosten, maandenTussen, normaliseerProject, ontwikkelwijze, rapportages, realisatie, registratieVoor, soortActiviteit, status } from "./normaliseer.mjs";

test("vaste waarden uit vrije tekst", () => {
  assert.equal(status("In heroriëntatie"), "in_herorientatie");
  assert.equal(status("Iets anders"), null);
  assert.equal(soortActiviteit("Nieuwe dienstverlening"), "nieuwe_dienstverlening");
  assert.equal(soortActiviteit(null), "onbekend");
  assert.equal(jaNee("Ja"), "ja");
  assert.equal(jaNee(""), "onbekend");
});

test("ontwikkelwijze: één, meer of geen bekende wijze", () => {
  assert.equal(ontwikkelwijze("Agile"), "agile");
  assert.equal(ontwikkelwijze("Agile (SAFe);Agile (Scrum)"), "agile");
  assert.equal(ontwikkelwijze("Standaard product"), "standaardproduct");
  assert.equal(ontwikkelwijze("Agile;DevOps;Waterval"), "gemengd");
  assert.equal(ontwikkelwijze("combinatie van waterval en agile"), "gemengd");
  assert.equal(ontwikkelwijze("Agifall"), "gemengd");
  assert.equal(ontwikkelwijze("N.v.t."), "onbekend");
  assert.equal(ontwikkelwijze(undefined), "onbekend");
});

test("bedrag, datum en maanden", () => {
  assert.equal(bedrag("54.8"), 54.8);
  assert.equal(bedrag("1,5"), 1.5);
  assert.equal(bedrag(null), null);
  assert.equal(bedrag("veel"), null);
  assert.equal(datum("2025-12-31T00:00:00"), "2025-12-31");
  assert.equal(datum("eind 2025"), null);
  assert.equal(maandenTussen("2020-12-01", "2027-06-30"), 78);
  assert.equal(maandenTussen("2024-01-31", "2024-02-28"), 0);
  assert.equal(maandenTussen("2024-06-01", "2024-03-01"), -3);
  assert.equal(maandenTussen(null, "2024-03-01"), null);
});

const bron = {
  Naam: " Proefproject ", Ministerie: "Binnenlandse Zaken en Koninkrijksrelaties",
  Algemeen: [{ Startdatum: "2022-01-01", Maatwerk: "Ja", Ontwikkelwijze: "Agile;Waterval", "Soort ICT-activiteit": "Vernieuwing", "Heeft AcICT-advies gehad": "Nee", Doelstelling: "x".repeat(2500), Organisatie: "-" }],
  "Peildatum en Status": [{ Status: "In uitvoering", Peildatum: "2026-06-30" }],
  "Doorlooptijd en Kosten": [
    { Datum: "2024-12-31", "Soort actie": "Rapportage", "Actueel totaal projectkosten (correct)": "15.0", "Daadwerkelijk totale projectenkosten (correct)": "8", "Actueel geschatte einddatum": "2026-01-01", "Daadwerkelijk intern personeel (correct)": "2", "Daadwerkelijk extern personeel (correct)": "6" },
    { Datum: "2022-03-01", "Soort actie": "Initieel", "Actueel geschat totale projectkosten": "10", "Actueel geschatte einddatum": "2025-01-01" },
    { Datum: null, "Actueel totaal projectkosten (correct)": "99" },
  ],
  Ontwikkelpartijen: [{ Ontwikkelpartij: "Bouwer BV", Rol: "Ontwikkeling", "Intern/extern": "Extern" }, { Ontwikkelpartij: "-", Rol: "nvt" }],
};

test("rapportages staan op datum; de gecorrigeerde kolom gaat voor; zonder datum valt af", () => {
  const r = rapportages(bron);
  assert.deepEqual(r.map((x) => x.rapportagedatum), ["2022-03-01", "2024-12-31"]);
  assert.equal(r[0].geschatte_kosten, 10);
  assert.equal(r[1].geschatte_kosten, 15);
});

test("kosten: laatste stand, ontwikkeling, doorlooptijd, uitloop en aandeel extern", () => {
  const k = kosten("2022-01-01", rapportages(bron));
  assert.equal(k.geschatte_kosten, 15);
  assert.equal(k.werkelijke_kosten, 8);
  assert.equal(k.eerste_schatting, 10);
  assert.equal(k.kostenontwikkeling_pct, 50);
  assert.equal(k.geschatte_einddatum, "2026-01-01");
  assert.equal(k.doorlooptijd_maanden, 48);
  assert.equal(k.uitloop_maanden, 12);
  assert.equal(k.aandeel_extern_pct, 75);
  assert.equal(k.aantal_rapportages, 2);
  assert.deepEqual(kosten("2022-01-01", []), { aantal_rapportages: 0, aandeel_extern_pct: null });
});

test("realisatie volgt het aandeel extern", () => {
  assert.equal(realisatie(10), "overwegend_intern");
  assert.equal(realisatie(50), "gemengd");
  assert.equal(realisatie(75), "overwegend_extern");
  assert.equal(realisatie(null), "onbekend");
});

test("normaliseerProject: het hele project, zonder lege velden en zonder hulpvelden", () => {
  const p = normaliseerProject(bron);
  assert.equal(p.projectgegevens.naam, "Proefproject");
  assert.equal(p.projectgegevens.startjaar, 2022);
  assert.equal(p.projectgegevens.organisatie, undefined);
  assert.equal(p.projectgegevens.acict_advies, false);
  assert.equal(p.projectgegevens.doelstelling.length, 2000);
  assert.deepEqual(p.projectaanpak, { maatwerk: "ja", ontwikkelwijze: "gemengd", realisatie: "overwegend_extern" });
  assert.deepEqual(p.projectstatus, { status: "in_uitvoering", peildatum: "2026-06-30" });
  assert.equal(p.projectkosten._laatsteDatum, undefined);
  assert.equal(p.rapportages[0]._intern, undefined);
  assert.deepEqual(p.ontwikkelpartijen, [{ partijnaam: "Bouwer BV", rol: "Ontwikkeling", intern_extern: "extern" }]);
  assert.equal(normaliseerProject({ Naam: "x", Ministerie: "y" }), null, "zonder bekende status geen project");
});

test("registratieVoor: één registratie met alle onderdelen aan hetzelfde nieuwe id", () => {
  const r = registratieVoor(normaliseerProject(bron), "proef");
  assert.equal(r.registratie.opmerking, "proef");
  assert.deepEqual(r.wijzigingen.map((w) => Object.keys(w.opvoer)[0]), ["ictproject", "projectgegevens", "projectaanpak", "projectstatus", "projectkosten", "rapportage", "rapportage", "ontwikkelpartij"]);
  assert.ok(r.wijzigingen.slice(1).every((w) => Object.values(w.opvoer)[0].ictproject_id === "$nieuw.p"));
});

test("bedrag rondt rekenruis uit de bron af op twee decimalen", () => {
  assert.equal(bedrag("58.379999999999995"), 58.38);
  assert.equal(bedrag(6.8500000000000005), 6.85);
});
