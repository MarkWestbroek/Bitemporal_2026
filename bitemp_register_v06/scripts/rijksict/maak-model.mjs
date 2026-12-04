// Schrijft het V3-model van het voorbeelddomein `rijksict` (grote ICT-activiteiten van het Rijk).
// Het model is klein en staat los van de andere domeinen: alleen tekst, getal, datum, ja/nee en
// eigen enumeraties. Zie docs/demo-rijksict/README.md.
//
//   node scripts/rijksict/maak-model.mjs > "docs/Model files (V3)/rijksict 2026-12-04 — v3-model.json"
//   go run ./cmd/codegen --input "<dat bestand>" --mode additive --domein rijksict --prefix rijksict --output model/
const D = "rijksict";

const tekst = (naam, verplicht = false) => ({ naam, goType: verplicht ? "string" : "*string", type: "string", ...(verplicht ? { verplicht: true } : {}) });
const geheel = (naam) => ({ naam, goType: "*int", type: "integer" });
const decimaal = (naam) => ({ naam, goType: "*float64", type: "number" });
const datum = (naam, verplicht = false) => ({ naam, goType: verplicht ? "string" : "*string", type: "date", ...(verplicht ? { verplicht: true } : {}) });
const jaNee = (naam) => ({ naam, goType: "*bool", type: "boolean" });
const keuze = (naam, enumNaam, verplicht = true) => ({ naam, goType: verplicht ? enumNaam : `*${enumNaam}`, type: "string", enum: enumNaam, ...(verplicht ? { verplicht: true } : {}) });

const enumVan = (goType, waarden, y) => ({
  goType, baseType: "string", domein: D, positie: { x: 900, y },
  waarden: waarden.map((w) => ({ constNaam: goType + w.split("_").map((d) => d[0].toUpperCase() + d.slice(1)).join(""), waarde: w })),
});

const ge = (naam, meervoud, description, velden, x, extra = {}) => ({
  naam, description, domein: D, meervoud, momentvoorkomen: "enkelvoudig", positie: { x, y: 220 }, velden, ...extra,
});

const model = {
  versie: "v3",
  enums: [
    enumVan("IctProjectstatus", ["nog_niet_gestart", "in_uitvoering", "in_herorientatie", "afgerond", "geannuleerd"], 0),
    enumVan("IctSoortActiviteit", ["vernieuwing", "legacy", "onderhoud", "nieuwe_dienstverlening", "innovatie", "doorontwikkeling", "onbekend"], 110),
    enumVan("IctJaNee", ["ja", "nee", "onbekend"], 220),
    enumVan("IctOntwikkelwijze", ["agile", "waterval", "devops", "standaardproduct", "gemengd", "onbekend"], 330),
    enumVan("IctRealisatie", ["overwegend_intern", "gemengd", "overwegend_extern", "onbekend"], 440),
  ],
  entiteiten: [{
    typenaam: "IctProject",
    description: "Een grote ICT-activiteit van de Rijksoverheid, zoals gerapporteerd op het Rijks ICT-dashboard (open data, CC0). Voorbeelddomein voor dashboards: alle gegevens komen uit die bron of zijn er bij het laden uit afgeleid (zie docs/demo-rijksict/README.md).",
    domein: D,
    meervoud: "ict_projecten",
    positie: { x: 300, y: 0 },
    afgeleideVelden: [{ naam: "weergavenaam", goType: "string", afleidingsregelTaal: "cel", afleidingsregel: "Projectgegevens.naam", isWeergaveVeld: true }],
    gegevenselementen: [
      ge("Projectgegevens", "ict_projectgegevens", "Wat het project is: naam, ministerie en organisatie, onderwerp, soort activiteit, start en doelstelling. Startjaar is afgeleid uit de startdatum (om op te groeperen).", [
        tekst("naam", true), tekst("ministerie", true), tekst("organisatie"), tekst("onderwerp"),
        keuze("soort_activiteit", "IctSoortActiviteit"), datum("startdatum"), geheel("startjaar"), tekst("doelstelling"), jaNee("acict_advies"),
      ], 0),
      ge("Projectaanpak", "ict_projectaanpakken", "Hoe het gemaakt wordt: maatwerk of niet, de ontwikkelwijze (teruggebracht tot vaste waarden), wie het werk overwegend doet (afgeleid uit het aandeel extern personeel in de werkelijke kosten) en of het resultaat open source is (niet in de bron; leeg tot iemand het invult).", [
        keuze("maatwerk", "IctJaNee"), keuze("ontwikkelwijze", "IctOntwikkelwijze"), keuze("realisatie", "IctRealisatie"), keuze("open_source", "IctJaNee", false),
      ], 150),
      ge("Projectstatus", "ict_projectstatussen", "De status op de laatste peildatum.", [
        keuze("status", "IctProjectstatus"), datum("peildatum"),
      ], 300),
      ge("Projectkosten", "ict_projectkosten", "De stand van de laatste rapportage, in miljoenen euro, met wat daaruit is afgeleid: de eerste schatting, de ontwikkeling van de schatting in procenten, de doorlooptijd en de uitloop in maanden, en het aandeel extern personeel in de werkelijke personeelskosten.", [
        decimaal("geschatte_kosten"), decimaal("werkelijke_kosten"), decimaal("eerste_schatting"), decimaal("kostenontwikkeling_pct"),
        datum("geschatte_einddatum"), geheel("doorlooptijd_maanden"), geheel("uitloop_maanden"), decimaal("aandeel_extern_pct"), geheel("aantal_rapportages"),
      ], 450),
      ge("Rapportage", "ict_rapportages", "Eén rapportage of herijking: de geschatte en werkelijke kosten (miljoenen euro) en de geschatte einddatum op die datum. Meervoudig: het verloop van de schattingen.", [
        datum("rapportagedatum", true), tekst("soort_actie"), decimaal("geschatte_kosten"), decimaal("werkelijke_kosten"), datum("geschatte_einddatum"), tekst("reden_herijking"),
      ], 600, { momentvoorkomen: "meervoudig" }),
      ge("Ontwikkelpartij", "ict_ontwikkelpartijen", "Een partij die aan het project werkt, met haar rol en of ze intern of extern is (voor zover de bron dat zegt).", [
        tekst("partijnaam", true), tekst("rol"), tekst("intern_extern"),
      ], 750, { momentvoorkomen: "meervoudig" }),
    ],
  }],
};
process.stdout.write(JSON.stringify(model, null, 2) + "\n");
