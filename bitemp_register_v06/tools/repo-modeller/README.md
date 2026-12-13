# repo modeller — een Omnium-project afleiden uit een repo

Leest een repo uit en maakt er een Omnium-project van, met een vaste indeling. Eerst feiten
(deterministisch, met bron per feit), later AI-stappen die alleen feiten ordenen en benoemen.
Plan en fasen: [`docs/plans/2026-12-06 Repo modeller — … (plan).md`](../../docs/plans/).

**Stand (06-12-2026): fase 0, 1 en het grootste deel van fase 2.** De algemene lezers en de
herkenner voor Django/DRF, zonder AI. Nog niet: realisaties als sequence-diagram (map 5), de
database uit de migraties (map 7), en alles met AI (use cases, omschrijvingen, indeling).

Beproefd op [open-organisatie](https://github.com/maykinmedia/open-organisatie) (40 van 40
API-operaties aan hun handler gekoppeld, 12 gegevensklassen, 18 mechanismen) en op
[objects-api](https://github.com/maykinmedia/objects-api) (22 van 22, 13 klassen, 12 mechanismen).

```
node tools/repo-modeller/repo-modeller.mjs <map-of-https-url> [--uit <map>]      (vanuit bitemp_register_v06/)
node tools/repo-modeller/repo-modeller.mjs <map> --aanwijzingen <bestand.json>     AI-stap G uit een bestand
node tools/repo-modeller/repo-modeller.mjs <map> --catalogus <catalogus.json>     C++: catalogus van de codebasis (mag vaker)
node tools/repo-modeller/repo-modeller.mjs <map> --ai <NAAM_VAN_OMGEVINGSVARIABELE>   AI-stap G via een AI-dienst
node --test tools/repo-modeller/test/repo-modeller.test.mjs tools/repo-modeller/test/opstelling.test.mjs
node tools/repo-modeller/naar-server.mjs <werkbestand.json> <basis> <token-env> [schrijver …]
node tools/repo-modeller/naar-project.mjs <werkbestand.json> <basis> <token-env> <project> <nieuwe map> [--bijwerken] [--proef]
```

Eenmalig `npm install` in deze map (voor `yaml`, en `web-tree-sitter` + `tree-sitter-cpp` voor C en C++) en in `web/vite` (de modeltoets gebruikt de
Studio-code, net als `tools/omnium-mcp`). Voor Python-repo's moet `python` (3.9+) op het pad staan;
zonder Python slaat de modeller de code over en meldt dat. De `.npmrc` hier zet `ignore-scripts=true`:
`tree-sitter-cpp` wil bij installeren een native binding bouwen, maar de modeller gebruikt alleen de
meegeleverde WASM-grammatica. Een https-URL wordt ondiep opgehaald naar de tijdelijke
map van het systeem.

Uitvoer (standaard in `repo-modeller-uit/<naam>/`, niet in git):

| Bestand | Wat |
|---|---|
| `feiten.json` | wat is gelezen: knopen en verbanden, elk met `bron` (bestand, regel) |
| `<naam>.studio-project.json` | het project; in de Studio *Project → Importeer project…* |
| `rapport.md` | de verantwoording: inventaris, tabellen, wat niet gevonden is |

`naar-project.mjs` zet de diagrammen onder *3 Structuur* (standaard; `--uit`) uit een run als **nieuwe map in een bestaand project**,
langs de operaties van de projectsync: wat er al staat wordt niet geraakt, alle id's krijgen een voorvoegsel, kruisverbanden gaan
mee als beide kanten meegaan. Bestaat de map al of botst een id, dan doet het niets; `--proef` schrijft niets. Met `--bijwerken` werkt het een eerder geschreven map bij: gegevens van bestaande elementen erbij, lijnstijlen die de server nog niet heeft, nieuwe elementen en diagrammen; blokken en hun plaats, en lijnen die iemand met de hand legde, blijven staan; er verdwijnt niets. Met `--opstelling <oud werkbestand>` komt ook de nieuwe plaats van de blokken mee, maar alleen op diagrammen die op de server nog precies zo staan als in de oude run (routes die nog zo liggen als in die run gaan mee, een verlegde lijn blijft); een relatie die al op de server staat met een ander id komt er niet dubbel bij (haar lijndata komt onder het id van de server).

## Veiligheid

- **De repo wordt alleen gelezen.** Geen install, geen build, geen scripts. Python-code wordt
  ontleed met `ast.parse` (tekst → boom); er wordt niets geïmporteerd of uitgevoerd, en het hulpscript
  draait met `python -I`. C en C++ worden ontleed met tree-sitter (WASM, in Node): geen compiler,
  geen `cmake` of `pio` (PlatformIO voert Python-scripts uit de repo uit), macro's niet uitgeklapt.
  Git wordt zonder shell
  aangeroepen; paden buiten de repo en symbolische links worden geweigerd.
- **Van omgevingsvariabelen bewaren we alleen de naam.** Een waarde in een compose-bestand kan een
  geheim zijn. Wel bewaard: naar welke andere dienst een waarde wijst.

## Opbouw

| Map | Wat |
|---|---|
| `lib/feiten.mjs` | het feitenmodel. Een id is `<soort>:<sleutel>` en hangt alleen van de inhoud af |
| `lib/repo.mjs` | de repo openen (map of URL), bestanden lezen |
| `lib/project.mjs` | het project in het geheugen, via `tools/omnium-mcp/model.mjs` (plan → toets → operaties) |
| `lezers/` | per soort bestand een lezer die feiten toevoegt |
| `syntax/python_syntax.py` | syntaxsamenvatting per Python-bestand (klassen, basisklassen, attributen, methoden, imports, toekenningen). De vorm is taalonafhankelijk bedoeld: een lezer voor een andere taal kan dezelfde vorm leveren |
| `syntax/cpp_syntax.mjs` | dezelfde soort samenvatting voor C en C++ (tree-sitter): namespaces, klassen met zichtbaarheid, virtual, `= 0`, static, const, override, templates, enums, aliassen, macro's, en per functie de stringconstanten waarmee een parameter vergeleken wordt (`portId == "gate"`) met wat er dan gebeurt |
| `herkenners/django.mjs` | Django/DRF: apps, gegevensklassen, serializers, handlers, routes, en welke handler welke API-operatie afhandelt |
| `herkenners/cpp.mjs` | C++: algemene regels (rol van een klasse: interface, datatype, abstract, klasse; `bevat` en `verwijstNaar` uit de leden; vrije functies per namespace) en een **catalogus per codebasis** (`--catalogus`, JSON): welke klassen moduletypen zijn (niet-abstracte afstammelingen van een basis, typeId uit een attribuut), welke methoden poorten (richting, soort uit het gevolg, fijner op naam) en controls geven, welke hulpfuncties namen vergelijken, een contract om tegen te toetsen, en een **tweede bron** (`wasm`): tabellen in andere bestanden (bv. `MmbPort MMB_INPUTS[] = {…}` in de wasm-wrappers) die per moduletype naast de poorten en controls uit de code worden gelegd; aliassen (een hulpfunctie, of `aliassen: true` op een audiomethode) tellen als gelijk. Voorbeeld: `test/fixture/cppmini.catalogus.json`. Een catalogus met namen uit een besloten codebasis hoort niet in deze publieke repo |
| `herkenners/mechanismen.mjs` + `catalogus/django.json` | mechanismen: kenmerk in de code → mechanisme. De catalogus is een gegevensbestand; aanvullen vraagt geen code |
| `bouwers/` | per map van het project een bouwer die feiten omzet in een model |
| `bouwers/cpp.mjs` | C++: drie submappen van *3 Structuur*. **Klassen** (Puur UML): per namespace een package op een overzicht, klassendiagrammen per overervingsboom (hooguit 24 klassen) met een opstelling op betekenis (`opstellingOpBetekenis`: basis boven en overerving als boom, wie een klasse gebruikt links en wat zij gebruikt rechts, geneste typen en enums onder hun eigenaar, losse klassen rechtsboven; plan repo modeller §15.6; op een plaat zonder overerving groepjes rond hun partner in een liggend raster, `rasterMetPartners`), enums als enumeratie, de andere lijnen om de blokken heen (`zetRoutes`: de haakse router van het gegevensmodel, elke lijn een eigen baan), operaties met zichtbaarheid, statisch, abstract en query. **Componenten** (Component & deployment): bouweenheden met «use», per moduletype een component met poorten op de rand (in links, uit rechts, met soort) en controls, de wasm-module als artifact met pin en «manifest»; kruisverband klasse realiseert component. **Uitrol**: borden uit `platformio.ini` met de firmware, de uitvoeromgeving van de wasm. De catalogus kiest de namespaces (`structuur.namespaces`), de plek van de wasm (`uitrol.wasm`) en de klok (`klok`) |
| `rapport.mjs` | het rapport |

### Lezers

| Lezer | Leest | Feiten |
|---|---|---|
| `inventaris` | bestandsboom, licentie, README | `repo` (talen, omvang, commit) |
| `oas` | `*openapi*`/`*swagger*` `.yaml`/`.json` | `api`, `operatie`, `schema` |
| `afhankelijkheden` | `requirements/*.in` en `.txt`, `pyproject.toml`, `package.json` | `afhankelijkheid`: direct of meegekomen, eis, vastgezette versie, bereik (runtime of ontwikkel, uit de bestandsnaam) |
| `uitrol` | `Dockerfile`, `docker-compose*.yml`, `Chart.yaml`, workflows | `image`, `dienst` (rol, image, poorten), `gebruikt`, `wachtOp`, `helmchart`, `workflow` |
| `documentatie` | `.md`, `.rst` | `document` met koppen en omvang; `diagrambron` |

| `python` | alle `.py` (via `syntax/python_syntax.py`) | `module`, `importeert`; koppelt importnamen aan pakketten uit het manifest |
| `cpp` | `.c`, `.cc`, `.cpp`, `.cxx`, `.h`, `.hh`, `.hpp`, `.ino` … (via `syntax/cpp_syntax.mjs`) | `bronbestand` (taal, test, meegeleverd), `include` (relatief, anders op het eind van het pad), `namespace`, `bouweenheid` (map met `platformio.ini`, `CMakeLists.txt`, `library.json`/`.properties`, of een map onder `lib/`) met `gebruikt` uit de includes, `cppKlasse` (aard, eenheid, abstract, template, externe basis, varianten), `erft` (basis op naam: eigen namespace en de omliggende; eerst de eigen eenheid, dan wat die gebruikt, dan uniek). Dezelfde klasse in twee eenheden is een variant (sleutel `naam@eenheid`); twee keer binnen één eenheid geeft een melding. Een kale include (`<string.h>`) vindt alleen iets in de eigen eenheid, tussen aanhalingstekens ook in een bibliotheek. Herkenners en bouwers voor C++ volgen (plan *C++ als UML*, stap 4 en 5) |

### Herkenner Django/DRF

Wat een klasse is, volgt uit haar **voorouders**: de keten van basisklassen wordt gevolgd door de
eigen code heen tot de eerste klasse van buiten (`rest_framework.viewsets.ModelViewSet`,
`reversion.views.RevisionMixin`). Een instelling op een eigen basisklasse erft mee.

| Feit | Uit |
|---|---|
| `app` | `INSTALLED_APPS` (ook `+=` en `X = X + [...]`) en `apps.py` |
| `gegevensklasse` | klassen die van een Django-model erven: velden (type, verplicht, uniek, uitleg), relaties (`ForeignKey`, `OneToOne`, `ManyToMany`, ook `"self"` en `"app.Model"`), `Meta` |
| `serializer` | `Meta.model` → gegevensklasse, velden, `validate_*` |
| `handler` | viewsets en views: gegevensklasse (uit `queryset`), serializer, filter, toegang, authenticatie, eigen methoden met decorators en aanroepen |
| `route` | de URL-boom vanaf `ROOT_URLCONF`: `path`, `include` (module, lijst, router), `router.register`, geneste routers, f-strings met een instelling |
| `afgehandeldDoor` | API-operatie → handler met de actie (`list`, `create`, `retrieve`, …, of een eigen `@action`) |
| `bouwsteen` | admin, filter, middleware, keuzelijst, signaal, taak, … |
| `mechanisme` + `werktOp` | de catalogus toegepast: validatie, autorisatie, audit, notificaties, caching, … en op welke klasse |

Wat een lezer niet vindt of niet kan lezen, meldt hij (`feiten.meld`); dat staat onderaan het rapport.

### Hoe de feiten op de talen zijn afgebeeld

| Feit | In het project |
|---|---|
| OpenAPI-document | map **2 API**: OAS-model via de bestaande adapter (`diagramprofielen/oas31/adapter.js`), één diagram per resource (tag). Het diagram met alles vervalt boven de 30 blokken (niet te lezen; melding in het rapport). De opstelling is het CRUD-recept van het OAS-profiel (`oasRijenPosities`). Id's krijgen een voorvoegsel per API |
| de repo | **applicatiecomponent** (ArchiMate), map 1 Overzicht |
| OpenAPI-document | **applicatie-interface**, compositie vanuit de component |
| eigen dienst in de compose | **node**, in een grouping per image; de grouping realiseert de component |
| dienst van een ander (database, cache) | **systeemsoftware** |
| omgevingsvariabele die naar een andere dienst wijst | **bediening**. Gebruiken alle eigen diensten hetzelfde, dan één lijn naar de grouping. De naam zegt waarvoor (database, cache, broker); de variabelen staan in de beschrijving |
| `depends_on` tussen eigen diensten | **trigger** (startvolgorde, van links naar rechts; wat op hetzelfde wacht staat onder elkaar) |
| direct runtime-pakket | **systeemsoftware** in een grouping per ecosysteem, map 3 Structuur |

| app | **grouping** met haar onderdelen (pakketten, modules) als applicatiecomponent; `bediening` tussen apps = aantal imports. Lagen op de richting van de imports (wat niets gebruikt onderaan); apps die onderling niet verbonden zijn krijgen een eigen plaat. Een component heeft de maat van zijn figuur (90×64, de naam mag uitsteken) en de onderdelen van een app liggen in een blok dat breder is dan hoog (`kolommenLiggend`, ongeveer 2 : 1). Map 3 Structuur |
| mechanisme | **applicatiefunctie** in een grouping per soort (beveiliging, gegevens, integratie, …), map 6. De beschrijving noemt de kenmerken met hun bron en de klassen waarop het werkt |
| gegevensklasse | **klasse** (Puur UML) in een package per app, map 8; velden als attributen, relaties als associaties (rolnaam = veldnaam, kardinaliteit uit `null`), keuzelijsten als enumeratie. Een **compositie** waar de levensloop het zegt (`on_delete=CASCADE`, de enige zulke verwijzing, geen typering; een koppelklasse hoort bij de klasse die haar als `through` noemt); elke relatie noemt het veld, wat er bij verwijderen gebeurt en de bron |
| serializer → gegevensklasse, en schema met de naam van de serializer | **kruisverband** *komt voort uit* tussen het OAS-schema en de klasse |

Elk element noemt in zijn beschrijving de bron (`Bron: requirements/base.in:9 (vast, uitgelezen)`).

## Bekende beperkingen

- **Wat een bibliotheek doet, staat niet in de repo.** De herkenner weet dat een handler van
  `NotificationViewSetMixin` erft; wát die mixin doet zegt de catalogus. Basisklassen die de catalogus
  niet kent staan in het rapport. De bron van de pakketten uitpakken (zonder te installeren) is de
  volgende stap om de keten verder te volgen.
- **Velden uit een bibliotheekklasse** (bv. een SCIM-mixin op een model) ontbreken in het
  gegevensmodel; de klasse noemt wel waarvan ze erft.
- **De opstelling** van het gegevensmodel is een raster. Opstellen op betekenis (hoofdzaken, wat boven wat hoort) is een AI-stap; zie het plan §15. De apps en de API volgen vaste vormregels.
- **Compositie is een aanname** over de bedoeling, afgeleid uit `CASCADE`. Aggregatie is uit de code niet af te leiden.
- **Alleen Django/DRF.** Een andere stapel (Spring, Go) vraagt een eigen syntaxsamenvatting en
  herkenner; het feitenmodel en de bouwers blijven gelijk. C en C++ worden sinds 12-12 gelezen
  (feiten en rapport), nog zonder herkenner en bouwer: plan `docs/plans/2026-12-11 C++ als UML — …`.

- **Twee OAS-documenten in één project** delen de modeltaal OAS; de `meta` van het document
  (info, tags) gaat daarbij niet mee. Tekenen en lezen werkt; terugschrijven naar YAML per document
  nog niet.
- **Externe pakketten als systeemsoftware** is een keuze: een bibliotheek is geen zelfstandig
  inzetbare component. Een eigen specialisatie ("bibliotheek") zou netter zijn.
- **Go, Maven, Gradle, Cargo:** het manifest wordt gemeld, niet gelezen.
- **Opnieuw draaien** geeft dezelfde id's. `naar-server.mjs --bijwerken --behoud <deel van de naam>` zet een nieuwe run over een project op de server en laat van de genoemde diagrammen de opstelling staan; ander handwerk (hernoemd, toegevoegd) gaat daarbij nog verloren (fase 6).

## AI-stap G: opstelling op betekenis (gegevensmodel)

Met aanwijzingen komen er **twee diagrammen** van het gegevensmodel, met dezelfde elementen: `… (uit de code)`
houdt het raster, `… (opstelling AI-stap G)` krijgt de opstelling op betekenis. Zo blijft een opstelling die
iemand op het eerste diagram met de hand maakte staan: `naar-server.mjs --bijwerken --behoud "logisch
gegevensmodel (uit de code)"` laat daar plaats, maat en lijnen van de server staan.

De AI geeft aanwijzingen (rang, hoofdzaken, namen en soort van relaties), geen coördinaten; de repo
modeller toetst ze tegen de feiten en rekent er de opstelling mee uit. Zie het plan §15.2.

- Elke run schrijft de opdracht naar `opstelling.opdracht.json`. Geef haar aan een model naar keuze en
  lees het antwoord in met `--aanwijzingen`, of laat de repo modeller zelf vragen met `--ai`.
- `--ai` krijgt de **naam** van een omgevingsvariabele met de sleutel of toegangscode; de waarde komt
  nergens in een bestand. De dienst is standaard de AI-proxy van app.omnium-ide.nl
  (`REPO_MODELLER_AI_URL` om een andere te kiezen). `REPO_MODELLER_AI_MODEL` kiest het model, bv.
  `claude-sonnet-5-5`: de proxy biedt aan wat de toegangscode mag (`GET /ai/v1/models`). Weigert een dienst
  een parameter (Claude kent `response_format: json_object` niet), dan vraagt de repo modeller het nog eens zonder.
- Wat is overgenomen en wat is afgekeurd staat in `opstelling.aanwijzingen.json` en in het rapport.
- Voorbeelden: `voorbeelden/open-organisatie-opstelling-aanwijzingen-claude.json` (met de hand) en de antwoorden van
  `claude-sonnet-5-5`, `claude-opus-5-5` en DeepSeek via de proxy, in dezelfde map.
- Een relatie tussen twee packages krijgt een eigen route om de blokken heen; tussen kolommen, naast een blad en
  tussen packages is ruimte voor de labels op de lijn (`bouwers/opstelling.mjs`).
