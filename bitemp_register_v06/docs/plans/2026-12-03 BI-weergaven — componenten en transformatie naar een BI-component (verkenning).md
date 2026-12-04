# BI-weergaven — componenten en transformatie naar een BI-component (verkenning)

> Datum: 03-12-2026 · Status: **verkenning**; spoor A (§5) is op 03-12 gebouwd en op 04-12 uitgebreid met kengetal met verschil, gestapeld en kruistabel (plan 2026-09-25 §8), de rest niet · Sessie: BI (Claude), op vraag van Mark
> Bronnen: de code op main (0e422935), een zoekronde op het web (03-12), en eigen kennis waar
> dat erbij staat. Wat niet is nagetrokken staat als zodanig gemerkt.

## 1. De vraag

Mark kreeg de vraag of Omnium "Power BI-functionaliteit" kan bieden. Bij doorvragen ging het om
een **tabel met doorklikken naar details** en een **spider-diagram** van wat gegevens.

Daaruit volgen twee vragen:

1. Zijn er open source componenten voor BI-achtige weergaven (taart, lijn, staaf, radar) op
   willekeurige gegevens? Liefst EUPL of Europees, goed te installeren op Kubernetes of in een
   container, en dicht bij de gegevens te zetten: geen SaaS.
2. Kan dat **functioneel los** van Omnium: je tekent of importeert de gegevensstructuur in
   Omnium en genereert daaruit de inrichting van een BI-component dat elders draait, zoals de
   Fundament-transformaties een zaaksysteem inrichten?

## 2. Conclusie vooraf

- **De gestelde vraag kan Omnium bijna zelf.** De tabel met doorklikken bestaat al als
  dashboardtegel (§3). Wat ontbreekt is een tegelweergave `grafiek`; die stond al als "nog niet"
  in het dashboardontwerp. Met Apache ECharts is dat een kleine uitbreiding (§5).
- **Een BI-tool onder EUPL is niet gevonden.** De Europese optie is Knowage (Italië, AGPL).
- **Voor het lostrekken past Apache Superset het best**: Apache 2.0, bij de Apache Software
  Foundation, en de hele inrichting is te importeren als bundel met YAML-bestanden. Evidence
  (MIT) is de lichte variant: markdown met SQL die compileert naar een statische site.
- **Het echte werk zit niet in de grafieken maar in de gegevenstoegang.** BI-tools willen SQL
  op platte tabellen; het register is hub + `_Data` met formele tijd in `wijziging` en
  `registratie`. Er is een leeslaag nodig die uit het model wordt gegenereerd (§6), en die
  leeslaag gaat langs het toegangsbeleid heen als we daar niets voor regelen.

## 3. Wat er al is

| Onderdeel | Stand | Waar |
|---|---|---|
| `DashboardDefinitie` (configuratiedomein): naam, status, tegels | gebouwd 25-09-2026 | `docs/plans/2026-09-25 Notificeren en dashboards — NORA FDS verwerkt (ontwerp).md` §3 en §6 |
| Dashboardpagina `dashboard.html?dashboard=<naam>[&embed=1]`, achter login, ververst elke 60 s | gebouwd | `web/vite/dashboard.html`, `web/vite/src/dashboard/main.jsx` |
| Tegelweergaven `aantal`, `tabel`, `lijst`; in tabel en lijst linkt de eerste kolom naar het detail in INHOUD | gebouwd | `main.jsx`, functie `Tegel` |
| Selectie per tegel: een `QueryDefinitie` (opgeslagen GraphQL-document) met variabelen | gebouwd | `dynql/opgeslagen_documenten.go` |
| Tegelweergave `grafiek` | **nog niet** (zo genoemd in het ontwerp van 25-09) | — |
| Studio-activiteit voor dashboards | **nog niet**; bewerken gaat via de inhoud-editor | — |
| Grafiekbibliotheek in `web/vite` | geen | `web/vite/package.json` |
| Basisview voor formele tijd `vw_formele_wijziging_basis` | gebouwd; peiltijdstip is een parameter in de SELECT | `dbsetup/createviews.go` |
| Zoektabel: een tabel buiten de formele historie die de API bijhoudt op grond van een definitie | ontwerp 18-11 | `docs/plans/2026-11-18 Zoekdefinities — zoektabellen als inrichting (ontwerp).md` |

De zoektabel is hier van belang als **voorbeeld van het patroon**: een afgeleide tabel die bij
het register hoort maar er niet in zit, en die het register niet kent.

Wat op de CG-website binnen Imprint voor de webstats wordt gebruikt is niet nagegaan; dat staat
niet in deze repo.

## 4. Componenten

### 4.1 Complete BI-toepassingen, zelf te hosten

| Component | Licentie | Herkomst | Inrichting als bestand | Opmerking |
|---|---|---|---|---|
| **Apache Superset** | Apache 2.0 | Apache Software Foundation | ja: zip met YAML via `POST /api/v1/assets/import/` of de CLI | de zwaarste: vraagt Celery en Redis voor meldingen, rapporten en asynchrone query's; draait op Docker en Kubernetes |
| **Knowage** | AGPL (community-editie) | Engineering (Italië), OW2; in de EU-catalogus voor open source | niet onderzocht | één Java-webapplicatie, officiële Helm-chart; er is een aparte betaalde Enterprise-editie |
| **Metabase** | AGPL, open core | VS | niet onderzocht | gericht op gebruikers zonder SQL |
| **Evidence** | MIT | — | ja: markdown met SQL, compileert naar een statische site | er draait geen server |
| **Lightdash** | open core | — | ja: YAML in git | past alleen bij dbt, dus hier niet |
| **Grafana** | AGPL | — | niet onderzocht | gericht op monitoring en tijdreeksen |

De licenties komen deels uit vergelijkingsartikelen van leveranciers. **Controleer ze in de
repository** voordat we erop bouwen. Voor Superset geldt hetzelfde voor de exacte importroute:
de gevonden bronnen lopen over meerdere versies en spreken elkaar tegen over de namen van de
CLI-commando's.

Uit eigen kennis, **niet nagetrokken** in de zoekronde:

- Superset heeft een radardiagram, doorklikken naar details en beveiliging per rij.
- Evidence tekent met ECharts; een spider-diagram zou daar dus ook moeten kunnen.
- Grist (Apache 2.0, veel gebruikt door de Franse overheid) biedt tabellen met doorklikken en
  grafieken, maar beheert zijn eigen gegevens. Het is geen view op gegevens elders.

### 4.2 Losse grafiekcomponenten

Uit eigen kennis, niet nagetrokken:

| Bibliotheek | Licentie | Vorm |
|---|---|---|
| **Apache ECharts** | Apache 2.0 | declaratief: één JSON-object per grafiek; taart, lijn, staaf en radar ingebouwd |
| Vega-Lite | BSD | declaratief, een grammatica van grafieken |
| Chart.js | MIT | imperatief, klein |
| Plotly.js | MIT | declaratief, groot |

## 5. Spoor A — grafiek als tegelweergave in Omnium

Dit beantwoordt de vraag die gesteld is, zonder nieuw component.

> **Gebouwd op 03-12.** De beschrijving van wat er staat, met voorbeeld, keuzes en grenzen:
> `2026-09-25 Notificeren en dashboards — NORA FDS verwerkt (ontwerp).md` §7. Bij het bouwen
> heet het veld `meetwaarde` in plaats van `waarde`, en is er een veld `aggregatie` bijgekomen
> (som, gemiddelde, minimum, maximum): een spider-diagram van scores vraagt een gemiddelde, geen
> som. Het voorstel hieronder is de oorspronkelijke tekst.

**Voorstel:** `DashboarddefinitieTegel.weergave` krijgt de waarde `grafiek`, met op de tegel:

| Veld | Betekenis |
|---|---|
| `grafieksoort` | `staaf`, `lijn`, `taart`, `radar` |
| `categorie` | veldpad waarop gegroepeerd wordt (de as, de taartpunten, de spaken) |
| `waarde` | veldpad dat opgeteld wordt, of leeg voor "aantal rijen" |
| `reeks` | optioneel veldpad voor meerdere reeksen (bij radar: één veelhoek per waarde) |

Dit volgt het besluit "inhoud en vorm van invoer": de tegel zegt **wat** (categorie, waarde,
reeks), de pagina bepaalt **hoe** (ECharts). De definitie noemt de bibliotheek niet.

**Open punt: waar wordt opgeteld?** De pagina telt nu rijen aan de kant van de browser
(`st.rijen.length`). Voor een paar honderd rijen kan de grafiek dat ook zo doen. Voor meer is
optellen op de server nodig, en dat raakt GraphQL (een aggregatieveld) of de leeslaag van §6.
Begin met de browser en leg de grens vast.

**Omvang:** een delta op het configuratiemodel (V3 + codegen), ECharts als afhankelijkheid, een
component in `src/dashboard/`. Schemawijziging: ja (nieuwe kolommen op de tegel).

## 6. De leeslaag — voorwaarde voor spoor B

Een BI-component leest SQL. Drie manieren om het register zo aan te bieden:

| Optie | Hoe | Voor | Tegen |
|---|---|---|---|
| **a. Gegenereerde views** | de codegen maakt per entiteit een platte view in een eigen schema (bv. `bi`): hub plus de actuele `_Data`-rij van elk enkelvoudig gegevenselement als kolommen; elk meervoudig gegevenselement als eigen view met de hub-id | altijd actueel, geen extra opslag, volgt het model vanzelf | zwaar bij grote tabellen; het peilmoment is in een view geen parameter |
| **b. Leestabellen die de API bijhoudt** | zoals de zoektabel: een afgeleide tabel per definitie, bijgewerkt na elke registratie | snel, en te plaatsen in een aparte database | meer bouwwerk; een tweede waarheid die kan achterlopen |
| **c. Export** | periodiek naar Parquet of DuckDB | volledig los van het register; past bij Evidence | niet actueel |

**Advies:** begin met **a** voor de actuele stand, en houd **b** achter de hand voor als het te
traag wordt. De richting van de afhankelijkheid blijft zoals bij de zoektabel: leeslaag →
register, nooit andersom.

Drie punten die bij elke optie spelen:

- **Tijd.** De views tonen de actuele stand: formeel nu, materieel nu. Tijdreizen in een
  BI-tool vraagt een peilmoment als parameter. Of Superset dat via sjablonen in een dataset
  kan, is niet nagetrokken. Leesconsistentie op het formele leesmoment (BACKLOG §32) geldt hier
  ook: views in één query zijn consistent, een dashboard met tien losse query's is dat niet.
- **Toegang.** Wie rechtstreeks op de database leest, gaat langs het toegangsbeleid (PxP) heen.
  Minimaal: een eigen databaserol met alleen `SELECT` op het schema `bi`. Beter: de generator
  laat velden weg die het beleid voor de BI-doelgroep niet toestaat. Beveiliging per rij in de
  BI-tool zelf is dan een tweede beleid naast het onze; dat willen we liever niet.
- **Namen.** Kolomnamen komen uit het model. Hernoemen in het model breekt een bestaande
  BI-inrichting, tenzij die ook opnieuw wordt gegenereerd. Dat pleit voor genereren boven met
  de hand klikken in de BI-tool.

## 7. Spoor B — transformatie naar een BI-component

### 7.1 Niveaus

- De **bron** is het canonieke M1-model (de structuur) plus de dashboarddefinities. Die
  definities zijn M0-gegevens in het configuratiedomein; hun type `DashboardDefinitie` is M1.
- Het **doel** is de inrichting van het BI-component: voor Superset een bundel, voor Evidence
  een map met pagina's.

Dat is dezelfde vorm als `TRANSFORMATIES.md` §11 (canoniek model + e-dienst → objecttype): een
model plus inrichtingsgegevens geven samen een artefact voor een ander component. Een eigen
M2-profiel voor "BI-inrichting" is voor een eerste versie niet nodig; dat wordt pas zinvol als
we de inrichting ook in de Studio willen tekenen of terug willen lezen.

### 7.2 Schets van de regelset voor Superset

In de vorm lezer → regelset → toepasser → schrijver (`TRANSFORMATIES.md` §3):

| Bron | Doel in de bundel | Opmerking |
|---|---|---|
| het register (één per bundel) | `databases/<naam>.yaml` | de verbinding zelf bevat geen wachtwoord; dat zet de beheerder |
| entiteit | `datasets/…/<entiteit>.yaml` op de view uit §6 | |
| veld | kolom met type; datum en tijdstip gemerkt als tijdkolom | |
| enumeratie | kolom die als filter bruikbaar is | |
| relatie | kolom met de id van het doel; eventueel een tweede dataset met de join | keuze: joinen in de view of in de dataset |
| `DashboardDefinitie` | `dashboards/<naam>.yaml` | |
| tegel `aantal` | grafiek van het type "groot getal" | |
| tegel `tabel` | grafiek van het type tabel, kolommen uit `kolommen` | doorklikken: een kolom met de link naar INHOUD |
| tegel `grafiek` (§5) | grafiek van het type staaf, lijn, taart of radar | `categorie` → dimensie, `waarde` → meetwaarde |

De **schrijver** maakt YAML en pakt de bundel in als zip met een `metadata.yaml`. De indeling
van de bundel en de namen van de grafiektypen komen uit eigen kennis en uit een oudere
GitHub-issue; **leg ze vast aan de hand van een export uit de versie waarop we mikken** voordat
de regelset wordt geschreven. De eenvoudigste weg: één dashboard met de hand maken in Superset,
exporteren, en die bundel als gouden voorbeeld in `testdata/` zetten.

De tegel uit spoor A en de regel uit spoor B gebruiken dezelfde velden. Spoor A is daarmee
geen omweg: het levert de definitie waar spoor B uit genereert.

### 7.3 Evidence als tweede doel

Dezelfde bron, een andere schrijver: per dashboard een markdownbestand met per tegel een
SQL-blok en een grafiekcomponent. Het resultaat is een statische site achter een willekeurige
webserver. Geschikt als een alleen-lezen rapportage op het intranet volstaat; er is dan geen
doorklikken naar bewerken en geen aanmelden, tenzij de webserver dat regelt.

## 8. Voorgestelde volgorde

| Stap | Wat | Omvang | Hangt af van |
|---|---|---|---|
| 1 | Tegelweergave `grafiek` met ECharts (§5) — **gebouwd 03-12** | S–M | — |
| 2 | Gegenereerde views in het schema `bi`, met eigen leesrol (§6, optie a) | M | keuze 2 en 3 hieronder |
| 3 | Superset naast een register zetten en met de hand één dashboard maken op de views; exporteren als gouden voorbeeld | S | stap 2 |
| 4 | Regelset + schrijver canoniek model + dashboarddefinitie → Superset-bundel (§7.2) | M | stap 1 en 3 |
| 5 | Schrijver voor Evidence (§7.3) | S | stap 4 |

Stap 1 staat los van de rest en beantwoordt de oorspronkelijke vraag.

## 9. Keuzes voor Mark

1. **Spoor A eerst?** Dan is de vraag van de klant beantwoord zonder extern component.
2. **Leeslaag:** views (a), leestabellen (b) of export (c)? Advies: a.
3. **Toegang op de leeslaag:** alleen een leesrol, of ook velden weglaten op grond van het
   beleid?
4. **Eerste doel:** Superset (advies), Knowage (Europees, niet onderzocht op genereerbaarheid)
   of Evidence (licht)?
5. **Tijdreizen in BI:** alleen de actuele stand, of ook een peilmoment?

## Bronnen

- [Holistics — 12 Best Open Source BI Tools (2026)](https://www.holistics.io/blog/best-open-source-bi-tools)
- [Elestio — Superset vs Metabase vs Redash (2026)](https://blog.elest.io/apache-superset-vs-metabase-vs-redash-which-open-source-bi-tool-to-self-host-in-2026/)
- [Basedash — best open source BI tools compared 2026](https://www.basedash.com/blog/best-open-source-bi-tools-compared-2026)
- [Interoperable Europe — Knowage Server](https://interoperable-europe.ec.europa.eu/eu-oss-catalogue/solutions/knowage-server)
- [Knowage-Server README](https://raw.githubusercontent.com/KnowageLabs/Knowage-Server/master/README.md)
- [Knowage Helm](https://github.com/KnowageLabs/Knowage-Helm)
- [OW2 — Knowage](https://projects.ow2.org/knowage/)
- [Superset — importing/exporting](https://superset.apache.org/admin-docs/configuration/importing-exporting-datasources)
- [Superset API-documentatie](https://superset.apache.org/docs/api)
- [Superset discussie — assets import](https://github.com/apache/superset/discussions/34573)
- [Evidence op GitHub](https://github.com/evidence-dev/evidence)
- [Lightdash — dashboards as code](https://www.lightdash.com/blogpost/introducing-dashboards-as-code)
