# Devloop — Self-rebuilding Register in Docker

## Concept

De **devloop** omgeving is een Docker-setup waarin het register zichzelf kan
hergenereren en hercompileren. De container bevat niet alleen de draaiende
API, maar ook de volledige Go-toolchain en broncode. Hierdoor kun je via de
UML-editor het model wijzigen, code laten genereren, en de API herstarten —
allemaal binnen dezelfde container.

```
┌──────────────────────────────────────────────────────┐
│  Docker: bitemp-devloop-api                          │
│                                                      │
│   ┌──────────┐   V3 JSON    ┌──────────┐            │
│   │  Frontend │ ──────────→ │ /admin/  │            │
│   │  Editor   │             │ rebuild  │            │
│   └──────────┘             └────┬─────┘            │
│                                  │                   │
│                    ┌─────────────▼──────────────┐   │
│                    │  1. codegen (V3 → Go)      │   │
│                    │  2. go build               │   │
│                    │  3. herstart API (exit 42)  │   │
│                    └────────────────────────────┘   │
│                                                      │
│   ┌──────────────────────────────────┐              │
│   │  entrypoint.sh (restart loop)    │              │
│   │  → start binary                  │              │
│   │  → exit 42? → herstart           │              │
│   └──────────────────────────────────┘              │
└──────────────────────────────────────────────────────┘
         │
         ▼
┌──────────────────┐
│  PostgreSQL DB   │
└──────────────────┘
```

## Bestanden

| Bestand | Doel |
|---------|------|
| `Dockerfile.devloop` | Docker image met Go + Node + volledige source |
| `docker-compose.devloop.yml` | Compose met PostgreSQL + devloop container |
| `scripts/devloop-entrypoint.sh` | Entrypoint met automatische herstart loop |
| `handlers/rebuild_handler.go` | API endpoint voor rebuild |

## Starten

```bash
cd bitemp_register_v06

# Bouw en start de devloop omgeving
docker compose -f docker-compose.devloop.yml up --build
```

De API is standaard bereikbaar op `http://localhost:8182` in de devloop-compose.

> In de UML-editor wordt bij lokaal Vite-dev (`:5173`/`:5174`/`:5175`) standaard ook `http://localhost:8182` als API-basis voorgesteld. Buiten Vite-dev valt de editor terug op `window.location.origin`.

### Lokaal testen buiten Docker

De rebuild-flow heeft **geen harde afhankelijkheid op poort `8182`**. Je kunt hem dus ook lokaal testen, bijvoorbeeld op `http://localhost:8082`, zolang de API met `DEVLOOP=true` gestart is.

Sinds 2026-04-04 is de automatische `os.Exit(42)` herstart **alleen actief in container-modus** (`DEVLOOP_CONTAINER=true`). Daardoor geldt:

- **Docker / devloop-compose** → na een succesvolle rebuild sluit de API af met exit code `42`, waarna `devloop-entrypoint.sh` automatisch de nieuwe binary herstart.
- **Lokale Go-run op Windows/macOS/Linux** → de rebuild werkt ook, maar het proces blijft na succes gewoon draaien; je hoeft dus niet handmatig opnieuw te starten.
- Een UI op `http://localhost:8182` mag daarbij ook een lokale API op `http://localhost:8082` aanroepen; de CORS-middleware staat deze lokale dev-origins expliciet toe.

## Model wijzigen en rebuilden

### Via de frontend editor

1. Open de UML-editor: `http://localhost:8182/viz/react/editor-v2.html`
2. Wijzig het model
3. Klik **Publiceer naar Schema Registry** (de V3 JSON wordt opgeslagen)
4. Stuur een rebuild request:

```bash
# Haal het gepubliceerde model op en stuur het door naar rebuild
curl -s http://localhost:8182/api/schema/model | \
  curl -X POST http://localhost:8182/admin/rebuild/1234 \
    -H "Content-Type: application/json" \
    -d @-
```

### Via een V3 JSON bestand

```bash
curl -X POST http://localhost:8182/admin/rebuild/1234 \
  -H "Content-Type: application/json" \
  -d '{
    "domein": "register",
    "prefix": "register",
    "mode": "additive",
    "model": { ... V3 JSON hier ... }
  }'
```

### Multi-domein rebuild/codegen

De rebuild-endpoint ondersteunt ook meerdere codegen-runs in één keer. Dat is de standaardroute voor het schema waarin bijvoorbeeld `register`, `np-loc` en `abuvwxy` naast elkaar bestaan.

Alle domeinen gebruiken **additive** mode met een eigen prefix:
- `register` → `prefix: register`
- `np-loc` → `prefix: np_loc`
- `abuvwxy` → `prefix: abuvwxy`

Standalone mode is niet meer nodig: elk domein genereert zijn eigen `{prefix}_*` bestanden. De lege `var MetaRegistry` en `var DatatypeRegistry` declaraties staan in `metaregistry_plumbing.go`; domein-specifieke entries worden via `initXxxMetaRegistry()`/`initXxxDatatypeRegistry()`/`initXxxEnumRegistry()` functies toegevoegd.

> **Let op**: het abuvwxy-domein (A, B entiteiten) is handmatig onderhouden referentiecode en staat *niet* in het V3 model JSON. De `abuvwxy_*` bestanden worden daarom niet door de codegen gegenereerd, maar handmatig beheerd in dezelfde additive structuur als de andere domeinen.

```bash
curl -X POST http://localhost:8182/admin/rebuild/1234 \
  -H "Content-Type: application/json" \
  -d '{
    "schema_versie_id": 27,
    "domeinen": [
      { "domein": "register", "prefix": "register", "mode": "additive" },
      { "domein": "np-loc",   "prefix": "np_loc",   "mode": "additive" },
      { "domein": "abuvwxy",  "prefix": "abuvwxy",  "mode": "additive" }
    ]
  }'
```

> In de editor wordt dit nu via checkboxen ondersteund: je kunt één of meer beschikbare domeinen aankruisen voor `Rebuild` of `Publiceer + Rebuild`.

### Rebuild vanuit databaseversie

Het endpoint kan het model ook rechtstreeks uit `schema_versies` laden. Dat is handig om een eerder gepubliceerd model opnieuw te genereren zonder eerst iets vanuit de editor op te halen.

```bash
curl -X POST http://localhost:8182/admin/rebuild/1234 \
  -H "Content-Type: application/json" \
  -d '{
    "schema_versie_id": 27,
    "domeinen": [
      { "domein": "register", "prefix": "register", "mode": "additive" },
      { "domein": "np-loc",   "prefix": "np_loc",   "mode": "additive" },
      { "domein": "abuvwxy",  "prefix": "abuvwxy",  "mode": "additive" }
    ]
  }'
```

Ondersteunde bronnen zijn:
- `model` in de request body — actuele editorinhoud
- `schema_versie_id` — expliciet record uit `schema_versies`
- `schema_bron: "actief"`
- `schema_bron: "latest_proposed"`
- `project_id` — een **Studio-project** (sinds 07-11-2026, zie hieronder)
- geen body — export vanuit de huidige code/MetaRegistry

### Rebuild uit een Studio-project (07-11-2026, besluit Mark: "het model is de bron")

`POST /admin/rebuild {"project_id": "<id>", "domeinen"?: [...], "profiel"?: "diagram05"}` bouwt het
register uit het canonieke model van een Studio-project. Code: `handlers/rebuild_uit_project.go`.

1. De API knipt het canonieke profiel (`inhoud->'profielen'->'diagram05'`) uit de snapshot, net als
   diagram.svg.
2. De render-sidecar maakt er V3 van (`POST /export/v3`, render 0.3.5 of later). Dat is dezelfde
   terugreis als *Exporteer V3* in de Studio, inclusief de modelmigraties (overerving, «gebruikt»).
   Er is geen Go-kopie van die omzetting. De envelop van de export wordt uitgepakt.
3. Daarna volgt het gewone pad. Welke domeinen er gebouwd worden, staat in
   [Domeinen van het register](#domeinen-van-het-register-07-11-2026). Zonder `domeinen` zijn dat
   sinds api 0.22.0 de **bestaande** domeinen (tot 0.21.x waren het alle domeinen van het model).
4. De gebouwde versie wordt actief, met `bron: "studio-project"` en de herkomst `bron_project_id`,
   `bron_project_versie` en `bron_tot_volgnummer`. Die staan ook in `GET /api/schema/versies`, zodat
   je ziet of het register achterloopt op de Studio.

Het antwoord heeft dezelfde vorm als altijd (`status`, `stappen`, `build_output`, `error`), plus
`bron` (project, versie, volgnummer, render-versie) en `meldingen` (uit de V3-controle van de
Studio). Bij een weigering staat er een `reden` in:

| Status | `reden` | Wanneer |
|---|---|---|
| 409 | `achterstand` | het operatielog heeft wijzigingen ná de snapshot (`tot_volgnummer`, `laatste_volgnummer` erbij); zet eerst een snapshot. De Studio-knop *Register bouwen* doet dat zelf. |
| 409 | `bezig` | er loopt al een rebuild |
| 404 | `geen_project` | onbekend project |
| 422 | `geen_profiel` / `export` | geen canoniek profiel in de snapshot / de terugreis faalt (`meldingen` erbij) |
| 502 | `sidecar` | sidecar onbereikbaar, of te oud (kent `/export/v3` niet) |
| 500 | – | codegen of go build faalt (`stappen`, `build_output`), bv. een subtype met `isMaterieel` |

Ops ná de snapshot spelen we (nog) niet na (keuze Mark 07-11). De sidecar kan het al (`ops`).

Alleen het model bekijken, zonder te bouwen: `GET /api/studio/projecten/:id/v3[?profiel=]`. Daarvoor
moet je ingelogd zijn met leesrecht op het project (ook met een API-token); de route bestaat ook
buiten devloop. Het antwoord is `{model, meldingen, bron}` met de headers `X-Omnium-Achterstand`,
`X-Omnium-Project-Versie` en `X-Render-Versie`. Bij achterstand komt het model van de snapshot toch
mee; `bron.achterstand` zegt hoeveel wijzigingen er niet in zitten. Dit is handig om de pariteit
met een V3-bestand te controleren.

### Domeinen van het register (07-11-2026)

Besluit Mark: een model mag meer domeinen hebben dan er gegenereerd worden ("goed
bouwmateriaal"), maar wat er in het register komt moet expliciet zijn. Code:
`handlers/rebuild_domeinen.go`.

**Kiezen** in `POST /admin/rebuild`:

| Body | Wat er gebouwd wordt |
|---|---|
| `"domeinen": ["inrichting", "aanvraag"]` | die domeinen. Een kale naam mag; de objectvorm `{"domein", "prefix"}` blijft werken. Een naam die niet in het model staat → 400 `reden: "domeinen"`. |
| `"alle_domeinen": true` | alle domeinen van het model (bewust kiezen) |
| `project_id` zonder lijst | de **bestaande** domeinen: wat het register nu heeft en ook in het model staat |
| geen van beide (model in de body, schema-versie, …) | zoals vroeger: één domein, afgeleid uit het model |

`gegevenstypen` hoort bij het standaardpakket en blijft dus altijd staan. Het wordt **niet**
vanzelf opnieuw gegenereerd. `gegevenstypen_datatype_registry.go` is het handgemaakte, canonieke
bestand met de datatypes van de NL-overheid-voorkeurslijst, en het vervangt duplicaten uit andere
domeinen. Codegen zou dat bestand overschrijven met de versie uit het model. Alleen een
expliciete lijst met `gegevenstypen`, of `alle_domeinen`, genereert het uit het model. Een nieuw
algemeen datatype, zoals `GitAdres`, zet je dus in dat bestand; dat is een codewijziging. Go-aliassen
krijgen alle datatypes van het model sowieso (`datatype_aliases.go`), dus het compileert altijd.
Daarom controleert `precies` ook datatypes (zie hieronder).

**`"precies": true`** maakt de keuze de samenstelling van het register. Domeinen die niet gekozen
zijn en niet bij het standaardpakket horen, gaan eruit: hun zeven gegenereerde bestanden en hun
init-aanroepen in `metaregistry_plumbing.go`. Dat is hetzelfde mechanisme als
`scripts/bouw-domeinen.ps1`. Zonder `precies` blijft het additief: de rest blijft staan.

Het **standaardpakket** gaat altijd mee: `register`, `ide_bestanden` (allebei compile-time nodig),
`configuratie`, `beheer`, `financieel`, `meldingen`, `simulatie` en `gegevenstypen` (`standaardDomeinPrefixen`).
Komt er een nieuw systeemdomein bij, zet het dan in dezelfde release in die lijst. Anders haalt de
startup-rebuild het weg op een container waarvan de actieve versie een oudere lijst heeft.

`meldingen` staat er pas sinds 08-12-2026 in. Het domein hoort bij het handgeschreven package
`meldingen` (`/api/meldingen`, de knop Melden in de Studio), maar ontbrak op de lijst. Op een
register met domeinenlijst (common-ground) haalde de startup-rebuild het daardoor weg: geen
registry, geen tabellen, en melden werkte er niet. Met een image vanaf die datum blijft het staan
zoals het image het meebrengt; de tabellen komen bij de eerstvolgende start, zonder rebuild. Net
als de andere systeemdomeinen wordt het niet vanzelf uit een Studio-project gegenereerd: noem het
in `domeinen` als je dat wilt.

`simulatie` hoort er sinds 12-12-2026 bij (besluit Mark: "simulatie hoort bij de rebuild"): runs en
modeldelen van simulaties, op elke instantie (plan *2026-12-12 Simulaties bewaren in het register*).
Het model staat in `docs/plans/simulatie/`; de gegenereerde `model/simulatie_*.go` zitten in elke
image, zoals bij meldingen. Toegang: het ingebouwde beleid "Simulatie volgt het project"
(`pep/standaardbeleid/`, sinds 13-12; van 12-12 tot 13-12 alleen voor beheerders). Lezen en
schrijven volgen de projectrechten in de Studio; zie `docs/TOEGANGSSPRAAK.md` §Ingebouwd beleid.
Bestanden van simulaties staan in een eigen bucket (`SIMULATIE_BUCKET`, standaard `simulatie`). Een
opruimtaak voert runs af volgens het bewaarbeleid en ruimt bestanden op die niets meer noemt
(`SIMULATIE_OPRUIMEN`, standaard elke 6 uur; `docs/API_REFERENCE.md` §16).

Na de codegen controleert `precies` of een overgebleven domein naar een weggelaten type verwijst.
Het kijkt naar relatie-doelen, onderliggende elementen, secundaire relatiekolommen en
`$ref`-velden. Het kijkt ook naar velden met een datatype (`schema:"datatype:X"`) waarvan de
registryregel alleen in een weggelaten domein stond, en dat nergens anders gedefinieerd is.
Voorbeeld: `inrichting.Component` gebruikt `GitAdres`, dat in CG staat. Zulke verwijzingen compileren vaak gewoon, maar de relatie werkt dan niet. De
rebuild weigert in dat geval, draait `model/` terug en noemt de plek. Bekend geval (07-11):
`register_metaregistry.go` heeft een relatie van `Referentielijst` naar `AdellijkeTitel` uit
np-loc. Zolang dat zo is, kan np-loc niet weg.

**Onthouden.** Elke rebuild die een versie activeert, zet de domeinen die het register daarna
heeft op die versie: `schema_versies.gebouwde_domeinen`, `[{domein, prefix}]`. Dat geldt ook bij
`schema_bron: "actief"`, op de actieve versie. De lijst staat ook in het antwoord
(`gebouwde_domeinen`) en in `GET /api/schema/versies`. De startup-rebuild bouwt daarna **precies**
die lijst: zie hieronder.

**Standaardpakket bij de startup-rebuild (08-11-2026).** Elk domein op de lijst draagt sinds api
0.22.3 de vlag `gegenereerd`: is het bij die rebuild uit het model gegenereerd, of stond het er al
zoals het image het meebrengt?
- Domeinen buiten het standaardpakket genereert de startup-rebuild altijd opnieuw uit het model.
- Van het standaardpakket alleen de domeinen met `gegenereerd`.
- Een lijst zonder vlaggen (van vóór 0.22.3): van het standaardpakket alleen `register`.
- Een project-rebuild zonder lijst ("bestaande domeinen") neemt van het standaardpakket ook alleen
  `register` mee.

Waarom: op cg-test genereerde de startup-rebuild `ide_bestanden` uit het Studio-model. Dat paste
niet bij de handgeschreven handlers (`IdeBestandFormaatJSON`, `GrootteBytes int64`). De build faalde,
en elke nieuwe pod startte met de ingebakken code, zonder inrichting.

**Wees-tabellen opruimen.** Een rebuild gooit nooit tabellen weg. Wat er na `precies` overblijft,
ruim je in twee stappen op. Allebei zijn alleen beschikbaar in een devloop, met het
beheerwachtwoord (`handlers/wees_tabellen.go`):

1. `GET /admin/wees-tabellen` geeft de tabellen van domeinen die de draaiende code niet meer
   kent, met per tabel het aantal rijen. Daarnaast het aantal `wijziging`-rijen dat naar hun types
   wijst, en `leeg: true/false`. Dit verandert niets.
2. `POST /admin/wees-tabellen/opruimen {"tabellen": [...]}` gooit ze weg. Dat gebeurt alleen als
   de lijst precies gelijk is aan wat stap 1 nu geeft, en `leeg` waar is: alle tabellen leeg en
   geen enkele wijziging. Alles gaat in één transactie met één `DROP TABLE a, b, …` zonder
   CASCADE. Een view of tabel die eraan hangt laat het geheel mislukken (409); er is dan niets
   weggegooid.

Kandidaten komen alleen uit gegenereerde registerbestanden:
- `_image/model/`: de onveranderde kopie die `Dockerfile.devloop` bij de build maakt;
- `_pre_rebuild/model/`;
- `_baseline/model/`;
- `model/`.

Een systeemtabel of handgemaakte tabel staat daar niet in en komt er dus nooit in.

Voorbeeld (Fundament, na de rebuild die de demo-domeinen weglaat):

```bash
curl -X POST "$API/admin/rebuild" -H "X-Beheer-Wachtwoord: $PW" -H 'Content-Type: application/json' \
  -d '{"project_id":"<id>","domeinen":["inrichting","aanvraag","parkeren","relatiebeheer","zorg"],"precies":true}'
curl "$API/admin/wees-tabellen" -H "X-Beheer-Wachtwoord: $PW"            # bekijken
curl -X POST "$API/admin/wees-tabellen/opruimen" -H "X-Beheer-Wachtwoord: $PW" \
  -H 'Content-Type: application/json' -d '{"tabellen":[ …de lijst uit het overzicht… ]}'
```

### Startup-rebuild: de actieve databaseversie als bron van waarheid (sinds 22-10-2026)

Op Kubernetes (Fundament) is het bestandssysteem van de container weg bij elke herstart of
herschedule, en een nieuw image bevat het model van de *release*, niet de code die in de vorige
container gegenereerd was. Daarom roept `scripts/devloop-entrypoint.sh` in container-modus
(`DEVLOOP_CONTAINER=true`) vóór de restart-loop éénmalig `bitemp-go-api startup-rebuild` aan:

1. laadt de **actieve** `schema_versies`-rij (status `active`); geen actieve versie → niets doen;
2. vergelijkt de hash van dat model (sha256, opmaak-ongevoelig) met `_baseline/actieve-schema.sha256`,
   de hash van het model waaruit de huidige code gebouwd is (geschreven na elke geslaagde rebuild);
   gelijk → niets doen;
3. anders: codegen voor **elk domein dat in het model voorkomt** (prefix = die van het bestaande
   `model/<prefix>_metaregistry.go`, anders de domeinnaam met `-` → `_`), `go build -tags devtools`,
   zelftest (zie hieronder), baseline bijwerken, exit 43 → de entrypoint start de nieuwe binary.
   **Heeft de actieve versie `gebouwde_domeinen`** (sinds api 0.22.0 / devloop 0.25.0), dan
   alleen de domeinen van die lijst die in het model staan, als `precies`. Wat het image verder
   meebrengt gaat eruit, behalve het standaardpakket. Dat wordt alleen opnieuw gegenereerd als
   het bij die rebuild expliciet gegenereerd was (vlag `gegenereerd`, sinds 0.22.3; zie
   "Standaardpakket bij de startup-rebuild"). Zonder lijst (oudere versies) blijft het
   additief, zoals vroeger. De kolom wordt pas gelezen als hij bestaat, want deze stap draait vóór
   de migraties;
4. mislukt het, dan start de ingebakken binary en staat de reden in het log. De hash van de mislukte
   versie komt in `/app/mislukte-schema.sha256`; bij een volgende start wordt die versie **niet
   opnieuw** gebouwd (anders kost elke herstart minuten en loopt de pod in een lus). Een andere
   actieve versie, of het bestand verwijderen, heft dat op.

**Database niet klaar is geen "geen actieve versie"** (aanleiding Fundament 24-11-2026: na een
herstart van de node startte de API vóór PostgreSQL klaar was, de startup-rebuild las de fout als
"geen versie" en de devloop viel terug op het baseline-model zonder de inrichtingsdomeinen). Nu
geldt (`db_wachten.go`):

- Alleen "geen rij met status `active`" of "geen tabel `schema_versies`" (verse database) is
  *geen actieve versie*. Elke andere fout bij het lezen (verbinding geweigerd, "the database
  system is shutting down/starting up", ook bij het lezen van `gebouwde_domeinen`) is een
  databasefout.
- Bij een databasefout probeert de startup-rebuild opnieuw met oplopende pauzes (1, 2, 4, 8 s,
  daarna elke 15 s) tot `DB_WACHT_TIJD` om is (Go-duur, standaard `5m`). Daarna exit **44**: de
  entrypoint stopt de container, Kubernetes start hem opnieuw. De ingebakken code start dan
  **niet**.
- De API zelf wacht bij het starten op dezelfde manier op de database, en stopt met exit 44 als
  die wegblijft of wegvalt tijdens de tabelaanmaak. De entrypoint zet bij 44 het baseline-model
  **niet** terug (de crash-terugval geldt alleen voor een snelle crash met een andere code).
- Valt de database weg tijdens de databaseproef van de startup-rebuild (`dbproef` geeft dan 44),
  dan wordt de versie niet als mislukt gemarkeerd; de volgende start bouwt haar gewoon.

Een `initContainer` die met `pg_isready` op de database wacht, vangt het meeste al op; deze regel
dekt ook een database die vlak daarna nog herstart.

Reken op 1–3 minuten extra starttijd bij een verschil (Kubernetes: `startupProbe` ruim zetten,
en ruimer dan `DB_WACHT_TIJD` als de database traag opkomt).
Uitzetten met `STARTUP_REBUILD=false`. De exit-42-herstart ná een `/admin/rebuild` loopt hier
niet opnieuw doorheen (de stap staat vóór de loop).

> **De rebuild activeert wat hij bouwt** (besluit Mark 23-10-2026, `handlers/rebuild_activeer.go`).
> *Publiceer + Rebuild* in de Studio slaat het model op als `proposed` en bouwt uit de
> editor-inhoud; omdat de startup-rebuild alleen naar de **actieve** versie kijkt, slaat
> `/admin/rebuild` na een geslaagde build het gebouwde model zelf op als `active` (bron
> `rebuild`; de vorige actieve wordt gearchiveerd), of activeert de `schema_versie_id`/laatste
> voorgestelde versie waaruit hij bouwde. Bron `code` en `actief` veranderen niets. Zo komt een
> herstart van de pod altijd bij de laatst gebouwde code uit. Sinds 25-10-2026 zet hij in dezelfde
> transactie ook de domeinen van het gebouwde model in de domeincatalogus (`schema_domeinen`,
> `GET /api/schema/domeinen`), zoals publiceren al deed.

De pijplijn zelf (baseline-sync, opschonen, backup, codegen, build, rollback) staat sinds dezelfde
datum in `handlers/rebuild_core.go` en wordt gedeeld door `/admin/rebuild` en de startup-rebuild.
Daarbij is één gedrag veranderd: er worden alleen nog bestanden van de **doeldomeinen** opgeschoond;
een lege domeinopgave kon voorheen alle gegenereerde bestanden wissen.

#### Zelftest vóór vervangen en activeren (sinds 23-10-2026)

Op Fundament activeerde een rebuild een model waarvan de binary wel compileerde maar bij het
opstarten paniekte (gin: `handlers are already registered for path '/producten'`, twee typen uit
verschillende domeinen met dezelfde padnaam). Omdat de versie al actief was en in de baseline
stond, liep de pod daarna in een crashlus. Sindsdien:

1. `go build` schrijft naar `bitemp-go-api.nieuw`; de draaiende binary blijft staan;
2. `bitemp-go-api.nieuw zelftest` bouwt de router (alle routes, GraphQL-schema, PEP) zonder
   database en zonder te luisteren, en vangt een panic op (exit 0 = goed, 1 = mislukt);
3. `bitemp-go-api.nieuw dbproef` (sinds 27-10-2026): de tabelaanmaak van het nieuwe model op de
   echte database, in één transactie die wordt teruggedraaid (`dbsetup.Proef`). Vangt wat de
   zelftest niet ziet: een trigger of constraint die op de bestaande tabellen faalt (bv. een
   hernoemde entiteit met oude tabellen) en de API bij de start zou laten stoppen (`CreateTables`
   is fataal in `main.go`). Stappen die een fout bewust slikken lopen via een SAVEPOINT
   (`veiligeStap`), anders zou één gevangen fout de hele proeftransactie afbreken.
4. pas na een geslaagde zelftest én databaseproef: binary vervangen, baseline en marker bijwerken,
   versie activeren. Mislukt een van beide, dan wordt `model/` teruggezet en wordt er **niets**
   geactiveerd; de uitvoer staat in `build_output`.

Sinds dezelfde datum zijn de FK-constraints van subtypen en van `_Data`-tabellen naar hun hub
**niet-fataal** bij het opstarten (waarschuwing in het log), net als de enkelvoudig-constraint.

Daarnaast weigert de codegen een padnaam die al bij een type uit een ander domein bestaat (zie
`CODEGEN.md` §4, validatieregels), zodat deze fout al bij de generatie stopt.

Readiness en liveness: `GET /health` (200 als de database binnen 2 s antwoordt, anders 503) en
`GET /version` (antwoordt zolang het proces leeft).

**De startup-rebuild draait vóór de migraties** (07-11-2026, gevonden bij de upgrade van cg-test
naar devloop 0.24.13). Hij leest `schema_versies` voordat dbsetup nieuwe kolommen toevoegt. Een
SELECT op het hele model (`bron_project_id` was net nieuw) gaf "column does not exist", waarna de
ingebakken code startte. Het register gaf daardoor ongeveer twee minuten 404, tot een tweede
herstart. Sinds 0.24.14 lezen de laders van de schema-versie alleen `id`, `schema_json` en
`status`. Komt er een kolom bij die de startup-rebuild zelf nodig heeft, laat hem dan eerst
migreren.

### Zonder model (huidige code re-exporteren en rebuilden)

```bash
curl -X POST http://localhost:8182/admin/rebuild/1234 \
  -H "Content-Type: application/json" \
  -d '{"domein": "register"}'
```

## Devloop status controleren

```bash
curl http://localhost:8182/admin/rebuild/status
```

Retourneert:
```json
{
  "devloop": true,
  "go_versie": "go version go1.24 linux/amd64",
  "codegen_beschikbaar": true,
  "werkdirectory": "/app",
  "model_directory": "/app/model"
}
```

## Hoe het werkt

### Overzicht

1. **Entrypoint** (`devloop-entrypoint.sh`) start de API binary in een loop.
2. **Rebuild endpoint** (`POST /admin/rebuild/:password`) ontvangt een V3 model of haalt er één uit de database/code.
3. De rebuild-handler voert een veilige **backup → opschoning → codegen → build** cyclus uit (zie stappen hieronder).
4. Alleen bij succes wordt de baseline bijgewerkt en herstart de API.

### Rebuild-stappen in detail

De rebuild-handler (`MaakRebuildHandler()` in `handlers/rebuild_handler.go`) doorloopt deze stappen:

#### Stap 0a: Baseline-synchronisatie van kernbestanden

Functie: `syncBaselineKernModelBestanden(appDir)`

Handmatige kernbestanden in `model/` worden **gekopieerd** naar `_baseline/model/`, zodat de baseline altijd de meest recente versie bevat. Dit is nodig voor de crash-fallback (zie [Fallback / rollback gedrag](#fallback--rollback-gedrag)).

De gesynchroniseerde bestanden (`baselineKernModelBestanden`):
- `model_plumbing.go` — interfaces, plumbing-types
- `metaregistry_plumbing.go` — `TypeMeta`-struct, `var MetaRegistry`, `init()` met alle `initXxx()` calls
- `v3_format.go` — V3 JSON structs
- `v3_exporter.go` — MetaRegistry → V3 JSON export
- `gebruiker.go` — gebruiker/autorisatie-model
- `json/` — bewust bewaarde V3 JSON-bronbestanden (zoals `model/json/model v3/*`)

> **Let op:** deze stap **kopieert** de bestanden naar `_baseline/model/` maar haalt ze **niet** weg uit `model/`. Het is een synchronisatie, geen verplaatsing.

#### Stap 0b: Opschoning van codegen-bestanden

Functie: `herstelModelDirectoryVanuitBaseline(appDir, prefixen)`

Nu worden de codegen-gegenereerde bestanden voor de doeldomeinen **verwijderd** uit `model/`. Per domeinprefix worden exact **7 bestanden** verwijderd:

| # | Suffix | Inhoud |
|---|--------|--------|
| 1 | `{prefix}_datatype_registry.go` | Custom datatype-registraties voor dit domein |
| 2 | `{prefix}_enum_registry.go` | Enum-registraties voor dit domein |
| 3 | `{prefix}_metaregistry.go` | `TypeMeta`-entries + `initXxxMetaRegistry()` functie |
| 4 | `{prefix}_modellen_entiteiten.go` | Entiteitstructs + materiële plumbing |
| 5 | `{prefix}_modellen_ge_rel.go` | GE/relatie hubs + \_Data + \_Aanvang/\_Einde structs |
| 6 | `{prefix}_modellen_input.go` | Afgevlakte input-structs voor registratie-API |
| 7 | `{prefix}_modellen_methods.go` | Interface-implementaties (GetID, Metatype, etc.) |

Bij een **single-domein rebuild** (bijv. `prefix=np_loc`) worden alleen die 7 bestanden verwijderd; bestanden van andere domeinen blijven staan. Bij een **volledige rebuild** (alle domeinen) worden de 7 bestanden van elk domein verwijderd, én ook het gedeelde bestand `datatype_aliases.go` (zie [Gedeelde bestanden](#gedeelde-bestanden-bij-rebuild)).

Alle handmatige bestanden, tests, utilities en submappen (`json/`, `*_test.go`, etc.) blijven altijd intact.

#### Stap 0c: Backup van model/ naar \_pre\_rebuild/

Functie: `backupModelDirectory(appDir)`

De **gehele** `model/`-directory (na opschoning) wordt gekopieerd naar `_pre_rebuild/model/`. Dit is de rollback-bron: als codegen of build mislukt, wordt `model/` vanuit deze backup hersteld. Sinds 22-10-2026 wordt de backup **vóór** de opschoning gemaakt (handlers/rebuild_core.go), zodat een rollback de complete, compilerende toestand van vóór de rebuild terugzet. Daarvoor kwam de backup ná de opschoning en ontbraken na een mislukte codegen de bestanden van het doeldomein tot de volgende rebuild.

#### Stap 1: Modelbron bepalen en opslaan

Het V3 model wordt uit één van de bronnen opgehaald (request body, schema_versie, code-export) en tijdelijk weggeschreven als `_devloop_model.json`.

#### Stap 2: Codegen per domein

Per geselecteerd domein wordt een aparte codegen-run uitgevoerd (altijd in `additive` mode). Elk domein genereert opnieuw de 7 bestanden.

De codegen doet daarbij twee extra dingen met gedeelde bestanden:

1. **`datatype_aliases.go`** — nieuw gegenereerde type-aliases worden **gemerged** met de bestaande types in dit bestand (via `mergeGedeeldBestand()`). Hierdoor verdwijnen types van andere domeinen niet. Zie [Gedeelde bestanden bij rebuild](#gedeelde-bestanden-bij-rebuild).

2. **`metaregistry_plumbing.go`** — de codegen controleert via `ensureInitRegistration()` of de drie init-calls (`initXxxMetaRegistry()`, `initXxxDatatypeRegistry()`, `initXxxEnumRegistry()`) voor het domein al in de `init()` functie staan. Zo niet, worden ze automatisch toegevoegd vóór `propageerDomeinNaarOnderliggende()`. Bij afwijkende casing worden bestaande calls gecorrigeerd.

Bij een fout in codegen wordt `model/` direct gerestored vanuit `_pre_rebuild/model/` (rollback).

#### Stap 3: Go build

`go build` compileert de nieuwe binary. Bij een buildfout wordt `model/` eveneens gerestored vanuit `_pre_rebuild/model/`.

#### Stap 4: Succes-afhandeling

Alleen bij een succesvolle build:
- `updateBaseline(appDir)` overschrijft `_baseline/model/` met de nieuw bewezen `model/`
- de API stuurt een succes-response terug
- **alleen als `DEVLOOP_CONTAINER=true`**: de API exit met code `42`
- het tijdelijke `_devloop_model.json` wordt opgeruimd
- een auto-snapshot wordt opgeslagen als `IdeBestand`

#### Stap 5: Herstart (Docker)

Het Docker-entrypoint detecteert exit code `42` en herstart de nieuwe binary. Buiten Docker blijft de lokale server na een rebuild gewoon actief.

### Sequence diagram: rebuild function calls

```mermaid
sequenceDiagram
    participant FE as Frontend/Editor
    participant RH as MaakRebuildHandler
    participant Sync as syncBaselineKern<br/>ModelBestanden
    participant Backup as backupModel<br/>Directory
    participant Opschoning as herstelModelDirectory<br/>VanuitBaseline
    participant CG as cmd/codegen
    participant Build as go build
    participant BL as updateBaseline
    participant EP as entrypoint.sh

    FE->>RH: POST /admin/rebuild/:password
    Note over RH: Parse request (domein, prefix, model)

    RH->>Sync: syncBaselineKernModelBestanden(appDir)
    Sync-->>RH: kernbestanden → _baseline/model/

    RH->>Opschoning: herstelModelDirectoryVanuitBaseline(appDir, prefixen)
    Opschoning-->>RH: codegen-bestanden verwijderd (N×7)

    RH->>Backup: backupModelDirectory(appDir)
    Backup-->>RH: model/ (na opschoning) → _pre_rebuild/model/

    loop Per domein
        RH->>CG: codegen --input model.json --mode additive --domein X --prefix Y
        CG->>CG: genereer 7 bestanden ({prefix}_*.go)
        CG->>CG: merge datatype_aliases.go
        CG->>CG: ensureInitRegistration → metaregistry_plumbing.go
        CG-->>RH: OK
    end

    alt Codegen of build mislukt
        RH->>RH: rollbackModelDirectory(appDir)
        Note over RH: _pre_rebuild/model/ → model/
        RH-->>FE: 500 + foutmelding
    else Alles OK
        RH->>Build: go build -o bitemp-go-api .
        Build-->>RH: OK
        RH->>BL: updateBaseline(appDir)
        BL-->>RH: model/ → _baseline/model/
        RH-->>FE: 200 + succesbericht
        RH->>EP: os.Exit(42) (alleen in container)
        EP->>EP: herstart binary
    end
```

### Gedeelde bestanden bij rebuild

Twee bestanden in `model/` zijn **niet** domeinspecifiek maar worden wél door de codegen aangepast:

#### `datatype_aliases.go` — gedeelde Go type-aliases

Dit bestand bevat Go type-aliases voor custom datatypes die in het V3 model zijn gedefinieerd:

```go
type NLPostcode string
type BSN string
type Datum string
type URL string
type Emailadres string
type Telefoonnummer string
type GitAdres string
```

Deze aliases worden in de hele codebase gebruikt (structs, handlers, GraphQL-types, etc.) en zijn **gedeeld over alle domeinen**. Meerdere domeinen kunnen dezelfde datatypes gebruiken (bijv. `BSN` wordt in zowel `np-loc` als `register` gebruikt).

**Bij rebuild:**
- **Single-domein**: `datatype_aliases.go` wordt **niet** verwijderd. De codegen merget nieuwe types in het bestaande bestand via `mergeGedeeldBestand()`, zodat types van andere domeinen behouden blijven.
- **Volledige rebuild**: `datatype_aliases.go` wordt wél verwijderd en opnieuw gegenereerd door de codegen-runs van alle domeinen (de eerste run creëert, vervolgrunnen mergen).

#### `metaregistry_plumbing.go` — centrale init-registratie

Dit bestand bevat de `init()` functie die bij het starten van de applicatie de domein-specifieke init-functies aanroept:

```go
func init() {
    initAbuvwxyEnumRegistry()
    initAbuvwxyDatatypeRegistry()
    initAbuvwxyMetaRegistry()
    initRegisterEnumRegistry()
    initRegisterDatatypeRegistry()
    initRegisterMetaRegistry()
    // ... etc. per domein ...
    propageerDomeinNaarOnderliggende()
}
```

De codegen past dit bestand aan via `ensureInitRegistration()`:
- Als de init-calls voor het domein **ontbreken**, worden ze automatisch toegevoegd vóór `propageerDomeinNaarOnderliggende()`.
- Als de init-calls bestaan maar met **afwijkende casing** (bijv. `initCGMetaRegistry` i.p.v. `initCgMetaRegistry`), worden ze gecorrigeerd.
- Als de init-calls al correct aanwezig zijn, wordt het bestand niet gewijzigd.

### Drie typen rebuild-scenario's

De rebuild-flow ondersteunt drie fundamenteel verschillende scenario's. Het gedrag verschilt per scenario:

#### 1. Domein vervangen (standaard)

De code van één of meer bestaande domeinen wordt opnieuw gegenereerd. Dit is de meest voorkomende flow.

| Aspect | Gedrag |
|--------|--------|
| Codegen-bestanden | 7 bestanden per domein verwijderd + opnieuw gegenereerd |
| `datatype_aliases.go` | Gemerged (bestaande types blijven, nieuwe worden toegevoegd) |
| `metaregistry_plumbing.go` | Ongewijzigd (init-calls bestaan al) |

#### 2. Nieuw domein toevoegen

Er wordt een domein gegenereerd dat er voorheen niet was.

| Aspect | Gedrag |
|--------|--------|
| Codegen-bestanden | 7 nieuwe bestanden aangemaakt |
| `datatype_aliases.go` | Gemerged (nieuwe types worden toegevoegd aan bestaande) |
| `metaregistry_plumbing.go` | **Uitgebreid**: `ensureInitRegistration()` voegt de 3 init-calls toe (`initXxxEnumRegistry()`, `initXxxDatatypeRegistry()`, `initXxxMetaRegistry()`) |

#### 3. Domein verwijderen

Een domein dat voorheen bestond wordt niet meer meegenomen.

> **Sinds 07-11-2026 (api 0.22.0):** `"precies": true` doet dit. Het verwijdert de zeven bestanden
> en de init-aanroepen, en weigert bij verwijzingen naar het weggelaten domein. De tabellen ruim je
> daarna op met `/admin/wees-tabellen`. Zie
> [Domeinen van het register](#domeinen-van-het-register-07-11-2026). De tabel hieronder beschrijft
> de additieve rebuild zonder `precies`.

| Aspect | Huidige situatie | Nodig |
|--------|-----------------|-------|
| Codegen-bestanden | Worden niet automatisch verwijderd als het domein niet meer in de request zit | Opschoning van de 7 bestanden van het verwijderde domein |
| `datatype_aliases.go` | Types van het verwijderde domein blijven staan | Opschoning van niet meer gebruikte type-aliases |
| `metaregistry_plumbing.go` | Init-calls van het verwijderde domein blijven staan | Verwijdering van de 3 init-calls + eventueel de `VoegOnderliggendGEToe()` cross-domein calls |

> **Status:** Het basisdomein `register` kan nooit verwijderd worden. Er is nog geen flow in de frontend voor het verwijderen van een domein. Dit staat op de backlog als **DM7** (zie [BACKLOG.md](BACKLOG.md)). Handmatig is het mogelijk door de 7 domeinbestanden en de relevante regels in `datatype_aliases.go` en `metaregistry_plumbing.go` te verwijderen.
>
> **Zie ook:** Voor het bouwen van een Docker-image met een **deelverzameling** van domeinen (zonder een domein definitief te verwijderen) bestaat het selectieve-build script `scripts/selectieve-build.ps1`. Dit verplaatst tijdelijk de codegen-bestanden van uitgesloten domeinen en commentarieert hun init-calls uit in `metaregistry_plumbing.go`. Zie [docker.md §2C](docker.md#2c-selectieve-domeinbuild-deelverzameling-van-modellen).

### Rebuild-flow per scenario (visueel)

#### Single-domein rebuild (bijv. alleen np-loc)

```
model/
├── model_plumbing.go                ← blijft (handmatig)
├── metaregistry_plumbing.go         ← blijft (codegen past init-calls aan indien nodig)
├── gebruiker.go                     ← blijft (handmatig)
├── nested.go                        ← blijft (handmatig)
├── datatype_aliases.go              ← blijft (gedeeld, codegen merget nieuwe types)
├── register_datatype_registry.go    ← blijft (ander domein)
├── register_enum_registry.go        ← blijft (ander domein)
├── register_metaregistry.go         ← blijft (ander domein)
├── register_modellen_entiteiten.go  ← blijft (ander domein)
├── register_modellen_ge_rel.go      ← blijft (ander domein)
├── register_modellen_input.go       ← blijft (ander domein)
├── register_modellen_methods.go     ← blijft (ander domein)
├── np_loc_datatype_registry.go      ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
├── np_loc_enum_registry.go          ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
├── np_loc_metaregistry.go           ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
├── np_loc_modellen_entiteiten.go    ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
├── np_loc_modellen_ge_rel.go        ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
├── np_loc_modellen_input.go         ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
├── np_loc_modellen_methods.go       ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
└── json/                            ← blijft (submap)
```

Na opschoning draait codegen alleen voor np-loc → 7 bestanden worden (her)gegenereerd.
Bij een codegen- of buildfout wordt `model/` volledig teruggedraaid vanuit `_pre_rebuild/model/`.

#### Volledige rebuild (alle domeinen)

```
model/
├── model_plumbing.go                ← blijft (handmatig)
├── metaregistry_plumbing.go         ← blijft (codegen past init-calls aan)
├── gebruiker.go                     ← blijft (handmatig)
├── nested.go                        ← blijft (handmatig)
├── datatype_aliases.go              ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
├── register_*.go (7 bestanden)      ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
├── np_loc_*.go (7 bestanden)        ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
├── cg_*.go (7 bestanden)            ← GEBACKUPPED → VERWIJDERD → OPNIEUW GEGENEREERD
└── json/                            ← blijft (submap)
```

Alle domein-specifieke (N×7) en gedeelde codegen-bestanden worden verwijderd en daarna per domein opnieuw gegenereerd.

### Fallback / rollback gedrag

De devloop is expliciet defensief gemaakt zodat een mislukte generatie niet meteen de hele applicatie onbruikbaar maakt:

| Situatie | Actie | Bron |
|----------|-------|------|
| **Codegen fout** | `model/` wordt direct gerestored | `_pre_rebuild/model/` |
| **Build fout** | `model/` wordt gerestored | `_pre_rebuild/model/` |
| **Nieuwe binary start niet** (zelftest, sinds 23-10-2026) | `model/` gerestored, oude binary blijft, niets geactiveerd | `_pre_rebuild/model/` |
| **Crash kort na herstart** (< 10 sec) | Entrypoint herstelt `model/` en hercompileert | `_baseline/model/` |
| **Ongeldige rebuild-JSON** | Directe `400` response | Geen restore nodig (er is niets verwijderd) |

De twee niveaus van bescherming:

1. **`_pre_rebuild/model/`** — snapshot van `model/` vlak vóór de opschoning. Beschermt tegen codegen- en buildfouten. Wordt aangemaakt bij elke rebuild en weggegooid bij succes.
2. **`_baseline/model/`** — snapshot van de laatst succesvol gebouwde `model/`. Beschermt tegen crashes na herstart. Wordt pas bijgewerkt ná een succesvolle build. De baseline-synchronisatie in stap 0a zorgt dat ook recente handmatige wijzigingen meegenomen worden.

Hierdoor blijft er altijd een laatste bewezen toestand beschikbaar.

> **Architectuurwijziging 2026-04-18:** De rebuild strategie is gewijzigd van "wipe-alles + herstel vanuit baseline" naar "backup + verwijder codegen-bestanden + regenereer". Dit voorkomt dat handmatige bestanden (zoals `gebruiker.go`, `nested.go`, `date.go`, tests) verloren gaan bij een rebuild. De `baselineKernModelBestanden` whitelist is nu alleen nog nodig voor de `_baseline` → herstart-fallback, niet meer voor de reguliere rebuild-flow.

### Verificatie op 2026-04-04 (schema_versie_id = 27)

Voor het record `schema_versie_id=27` is gecontroleerd dat opnieuw genereren naar tijdelijke output dezelfde code oplevert als de huidige codebasis, met deze uitkomst:

| Domein | Uitkomst |
|--------|----------|
| `register` | modelbestanden identiek; verschillen alleen in editorposities/layout |
| `np-loc` | model grotendeels identiek; inhoudelijk alleen verbetering naar getypeerde velden zoals `BSN` en `NLPostcode` |
| `abuvwxy` | nu ook additive met prefix `abuvwxy`; handmatig onderhouden referentiecode (A, B entiteiten) is geconverteerd naar dezelfde `{prefix}_*` structuur als de andere domeinen |

Praktisch betekent dit dat **1x publiceren naar de schema registry + meervoudige codegen per domein** een werkbare en controleerbare workflow is.

### Fix multi-domein codegen (2026-04-07)

Bij het toevoegen van het CG Portfolio domein (`cg_` prefix) bleek de rebuild te falen met `exit code 1` doordat `go build` dubbele type-declaraties tegenkwam. Oorzaak: elke additive codegen-run genereerde een eigen `{prefix}_datatype_aliases.go` met dezelfde Go types (`NLPostcode`, `BSN`, etc.), en de baseline bevatte stale bestanden van eerdere runs.

**Aanpassingen in `cmd/codegen`**:

1. **Gedeeld `datatype_aliases.go`** — het bestand wordt nu zonder prefix gegenereerd (`noPrefix: true`). In additive mode worden nieuwe types gemerged met bestaande types via `mergeGedeeldBestand()`, zodat de types uit alle domeinen in één bestand staan zonder duplicaten.
2. **Automatische opruiming** — bij elke additive run verwijdert `verwijderPrefixSpecifiekeAliases()` eventuele stale `{prefix}_datatype_aliases.go` bestanden, zodat er geen conflicten meer ontstaan.
3. **Conditionele imports** — `gen_structs.go` en `gen_methods.go` genereren `import "time"` en `import "bun"` nu alleen als er daadwerkelijk entiteiten of GE's/relaties in het domein zitten. Dit voorkomt `unused import` fouten wanneer een domeinfilter alle entities uitsluit.
4. **stderr → stdout** — informatieve "Overgeslagen" berichten gaan nu naar stdout i.p.v. stderr, zodat PowerShell geen `NativeCommandError` genereert.

## Beveiliging

- Het rebuild endpoint is beveiligd met een wachtwoord (`DEVLOOP_PASSWORD`)
- Het endpoint is alleen actief als `DEVLOOP=true` is ingesteld
- **Gebruik dit NIET in productie** — de Go toolchain en broncode horen
  niet in een productie-image

## Bestandsstructuur model/

Na de refactoring (2026-04-04) heeft elk domein een eigen set van **7 bestanden** met prefix:

| Prefix | Bestanden (7 per domein) | Bron |
|--------|-----------|------|
| `abuvwxy_` | `abuvwxy_datatype_registry.go`, `abuvwxy_enum_registry.go`, `abuvwxy_metaregistry.go`, `abuvwxy_modellen_entiteiten.go`, `abuvwxy_modellen_ge_rel.go`, `abuvwxy_modellen_input.go`, `abuvwxy_modellen_methods.go` | Handmatig (geconverteerd uit v05-basismodel) |
| `register_` | idem patroon met `register_` prefix | Gegenereerd door codegen |
| `np_loc_` | idem patroon met `np_loc_` prefix | Gegenereerd door codegen |
| `cg_` | idem patroon met `cg_` prefix | Gegenereerd door codegen (CG Portfolio domein) |
| *(geen prefix)* | `metaregistry_plumbing.go`, `model_plumbing.go`, `datatype_aliases.go`, `gebruiker.go`, `v3_format.go`, `v3_exporter.go`, `nested.go`, `date.go` | Handmatig/plumbing |

De **lege `var MetaRegistry`** en **`var DatatypeRegistry`** declaraties staan in `metaregistry_plumbing.go`. Domein-entries worden via `initXxx()` functies vanuit de plumbing `init()` aangeroepen:

```go
func init() {
    initAbuvwxyMetaRegistry()     // abuvwxy-basisdomein
    initAbuvwxyDatatypeRegistry()
    initAbuvwxyEnumRegistry()
    initRegisterMetaRegistry()    // register-domein
    initRegisterDatatypeRegistry()
    initRegisterEnumRegistry()
    initNpLocEnumRegistry()       // np-loc-domein
    initNpLocDatatypeRegistry()
    initNpLocMetaRegistry()
    initCgEnumRegistry()          // cg — CG Portfolio domein
    initCgDatatypeRegistry()
    initCgMetaRegistry()
    propageerDomeinNaarOnderliggende()
}
```

### `datatype_aliases.go` (gedeeld)

`datatype_aliases.go` bevat **Go type-aliases voor custom datatypes** die in het V3 model gedefinieerd zijn. Deze aliases zorgen ervoor dat domeinspecifieke concepten een eigen Go-type krijgen in plaats van een generiek `string`:

```go
type NLPostcode string   // Nederlandse postcode (1234 AB)
type BSN string          // Burgerservicenummer
type Datum string        // Datum in YYYY-MM-DD formaat
type URL string          // URL/URI
type Emailadres string   // E-mailadres
type Telefoonnummer string
type GitAdres string
```

Deze types worden in de hele codebase gebruikt: in struct-velden (bijv. `BSN` in `NP_Bsn_Data`), in handlers, in de GraphQL-laag en bij JSON-serialisatie. Doordat het benoemde types zijn (geen plain `string`), biedt Go compile-time bescherming tegen het per ongeluk verwisselen van bijv. een BSN en een postcode.

Het bestand is **gedeeld over alle domeinen** (geen prefix). Meerdere domeinen kunnen dezelfde datatypes gebruiken. In additive mode worden nieuwe types gemerged met bestaande types via `mergeGedeeldBestand()`, zodat er geen duplicaten ontstaan. Prefix-specifieke alias-bestanden (`{prefix}_datatype_aliases.go`) worden automatisch verwijderd door de codegen bij een additive run, om dubbele type-declaraties te voorkomen.

De aliases worden afgeleid uit de `datatypes` sectie van het V3 model.

## Configuratie

Omgevingsvariabelen in `docker-compose.devloop.yml`:

| Variabele | Default | Betekenis |
|-----------|---------|-----------|
| `DEVLOOP` | `true` | Activeert devloop modus |
| `DEVLOOP_CONTAINER` | `true` in Docker compose | Activeert de automatische `exit 42` herstartlus; lokaal meestal weglaten |
| `DEVLOOP_PASSWORD` | `1234` | Wachtwoord voor rebuild endpoint |
| `ALLOW_DROP_TABLES` | `true` | Staat admin drop-tables toe |
| `DB_USER` | `postgres` | PostgreSQL gebruiker |
| `DB_PASSWORD` | `1234` | PostgreSQL wachtwoord |
| `DB_NAME` | `bitemp_go_db_v06` | Database naam |
| `API_PORT` | `8182` | Externe poort voor de API (mapped naar `:8080` intern) |

## Verschil met productie Docker

| Aspect | Productie (`Dockerfile`) | Devloop (`Dockerfile.devloop`) |
|--------|--------------------------|-------------------------------|
| Image grootte | ~30 MB (Alpine + binary) | ~800 MB (Go + Node + source) |
| Go toolchain | Niet aanwezig | Aanwezig |
| Broncode | Niet aanwezig | Volledig aanwezig |
| Rebuild mogelijk | Nee | Ja |
| Doel | Deployment | Ontwikkeling / demo |

## Beveiliging van de devloop-endpoints (BE-review 2026-07-07, §3.3)

De `/admin/*`-endpoints (droptables, createtables, rebuild, diff) zijn nu op drie
manieren afgeschermd:

1. **Build-tag `devtools`** — de routes worden alleen geregistreerd in builds met
   `go build -tags devtools`. `Dockerfile.devloop` en `scripts/devloop-entrypoint.sh`
   bouwen met deze tag (ook de in-container rebuild zelf, anders zou de herbouwde
   binary zijn eigen rebuild-endpoint verliezen). Productie-images (`Dockerfile`,
   `Dockerfile.api`) bouwen zónder tag: daar bestaan de endpoints niet (404).
   **Let op bij lokale devloop buiten Docker:** start de API dan ook met
   `go run -tags devtools .` (of build met die tag), anders geeft `/admin/rebuild` 404.
2. **Rol "admin"** zodra `AUTH_ENABLED=true` (no-op zolang auth uit staat).
3. **Wachtwoordcheck in de handler** — constante-tijd vergelijking; wachtwoord bij
   voorkeur via de header `X-Beheer-Wachtwoord` op `POST /admin/rebuild` /
   `POST /admin/diff` / `DELETE /admin/db/droptables` (de `:password`-padvariant
   blijft werken voor bestaande clients, maar padsegmenten lekken via access-logs).
   De dev-default `1234` geldt alléén buiten productie; in productiecontext zonder
   `DEVLOOP_PASSWORD`/`ADMIN_DROP_PASSWORD` weigert het endpoint (403).

Rebuilds zijn bovendien geserialiseerd met een mutex: een tweede gelijktijdige
rebuild krijgt direct `409 Conflict` in plaats van een corrupte backup/rollback.
