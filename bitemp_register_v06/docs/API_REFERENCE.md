# v06 API Reference — Complete Endpoint Documentation

> Auto-generated from source analysis of `bitemp_register_v06/`.  
> All routes registered in `main.go`, `routes/addroutes.go`, and `routes/addroutes_helper.go`.

---

## Table of Contents

1. [Root & Static](#1-root--static)
2. [Documentation Endpoints](#2-documentation-endpoints)
3. [Test CRUD Endpoints](#3-test-crud-endpoints)
4. [MetaRegistry-driven Entity Endpoints (flat)](#4-metaregistry-driven-entity-endpoints-flat)
5. [MetaRegistry-driven Full Entity Endpoints (nested)](#5-metaregistry-driven-full-entity-endpoints-nested)
6. [Referentielijst Endpoints](#6-referentielijst-endpoints)
7. [Registratie & Wijziging Endpoints](#7-registratie--wijziging-endpoints)
8. [Bitemporele Registratie Endpoint](#8-bitemporele-registratie-endpoint)
9. [Schema Model Endpoints](#9-schema-model-endpoints)
10. [Viz / Frontend API Endpoints](#10-viz--frontend-api-endpoints)
11. [GraphQL Endpoints](#11-graphql-endpoints)
12. [Admin Endpoints](#12-admin-endpoints)
13. [Version Endpoint](#13-version-endpoint)
14. [Query Parameter Reference](#14-query-parameter-reference)
15. [Studio-projecten](#15-studio-projecten)

---

## 1. Root & Static

### `GET /`
- **Handler**: `handlers.HomePage` (`tasks_handler.go`)
- **Description**: Serves `./web/root_index.html` if it exists, otherwise returns a JSON welcome document with navigation links.
- **Query params**: none
- **URL params**: none

### `GET /viz/*` (static)
- **Source**: `router.Static("/viz", "./web")` in `main.go`
- **Description**: Serves all static files from `./web/` (React frontend, coverage reports, etc.)
- **Query params**: none
- **URL params**: filesystem path

---

## 2. Documentation Endpoints

### `GET /docs`
- **Handler**: `handlers.DocsIndex` (`docs_handler.go`)
- **Description**: Returns an HTML index page listing all `.md` files found under the project root.
- **Query params**: none
- **URL params**: none

### `GET /docs/*filepath`
- **Handler**: `handlers.DocsPage` (`docs_handler.go`)
- **Description**: Renders a specific Markdown file as HTML. Only `.md` files are supported. Path traversal (`../`) is rejected.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `*filepath` | string | Relative path to the `.md` file within the project root |
- **Query params**: none

---

## 3. Test CRUD Endpoints

Legacy test/demo entity for basic CRUD validation.

### `GET /tests`
- **Handler**: `handlers.GetTests` (`tests_handler.go`)
- **Description**: Returns all test records.
- **Query params**: none
- **URL params**: none

### `GET /tests/:id`
- **Handler**: `handlers.GetTest` (`tests_handler.go`)
- **Description**: Returns a single test record by ID.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:id` | string | Test record ID |

### `POST /tests`
- **Handler**: `handlers.AddTest` (`tests_handler.go`)
- **Description**: Creates a new test record. Body: JSON `Test` object.
- **Query params**: none

### `PUT /tests/:id`
- **Handler**: `handlers.UpdateTest` (`tests_handler.go`)
- **Description**: Updates the `name` field of an existing test record.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:id` | string | Test record ID |

### `DELETE /tests/:id`
- **Handler**: `handlers.RemoveTest` (`tests_handler.go`)
- **Description**: Deletes a test record by ID.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:id` | string | Test record ID |

---

## 4. MetaRegistry-driven Entity Endpoints (flat)

Dynamically generated for **every type in the MetaRegistry** that has a `DBFactory`, a `Padnaam`, and is **not** a `referentielijst` subtype.

> Registered in `routes/addroutes_helper.go` → `addMetaRegistryRoutes()`.

For each type with padnaam `{pad}`:

### `GET /{pad}`
- **Handler**: `handlers.MakeGetEntitiesByMetaHandler(meta)` (`core_handlers.go`)
- **Description**: Returns a paginated list of entities of this type.
- **Query params**:
  | Param | Type | Default | Description |
  |-------|------|---------|-------------|
  | `page` | int | `1` | Page number (1-based, must be > 0) |
  | `size` | int | `20` | Page size (max 100) |
- **Response**: `{ "{pad}": [...], "page": N, "size": N, "has_more": bool }`

### `GET /{pad}/:id`
- **Handler**: `handlers.MakeGetEntityByMetaHandler(meta)` (`core_handlers.go`)
- **Description**: Returns a single entity by its `IDKolom`.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:id` | string/int | Entity primary key |
- **Query params**: none

### `POST /{pad}`
- **Handler**: `handlers.MakeAddEntityByMetaHandler(meta)` (`core_handlers.go`)
- **Description**: Inserts a new entity. Body: JSON matching the type's struct fields.
- **Query params**: none

---

## 5. MetaRegistry-driven Full Entity Endpoints (nested)

Dynamically generated for **every entiteit-type** in the MetaRegistry (metatype = `entiteit`, has `Factory`, `SliceFactory`, `Padnaam`, not a `referentielijst`).

> Registered in `routes/addroutes_helper.go` → `addMetaRegistryFullRoutes()`.

For each entiteit with padnaam `{pad}`:

### `GET /full/{pad}`
- **Handler**: `handlers.MakeGetFullEntitiesByMetaHandler(meta)` (`full_handlers.go`)
- **Description**: Returns a paginated list of full (nested) entities, including all onderliggende GE's/relaties via Bun relations. Supports **formeel tijdreizen** (peiltijdstip). Zonder peiltijdstip worden alle records geretourneerd (inclusief afgevoerde), zie [Gedrag zonder peiltijdstip](#gedrag-zonder-peiltijdstip).
- **Query params**:
  | Param | Type | Default | Description |
  |-------|------|---------|-------------|
  | `page` | int | `1` | Page number (1-based) |
  | `size` | int | `20` | Page size (max 100) |
  | `peiltijdstip` | string (RFC3339Nano) | — | Formeel peiltijdstip; filters on formele tijd |
  | `t` | int | — | Shorthand: generates peiltijdstip as `2026-01-01T00:00:00Z + t hours + t µs`. Ignored if `peiltijdstip` is set |
  | `geldigOp` | datum (JJJJ-MM-DD) of tijdstip (RFC 3339) | — | Materieel peilmoment: alleen de voorkomens die dan gelden; entiteiten die dan niet bestaan vallen uit de pagina (`total_count` telt vóór het snoeien). Zie [Materieel tijdreizen](#materieel-tijdreizen-geldigop-en-opvolging-sinds-27-10-2026) |
  | `toonafvoer` | `"1"` | — | Alleen relevant bij peiltijdstip. Standaard worden `afvoer`-keys gestript bij peiltijdstip. Met `toonafvoer=1` blijven ze zichtbaar. Zonder peiltijdstip worden `afvoer`-keys altijd meegestuurd. |

### `GET /full/{pad}/:id`
- **Handler**: `handlers.MakeGetFullEntityByMetaHandler(meta)` (`full_handlers.go`)
- **Description**: Returns a single full (nested) entity by ID, with all children loaded. Supports formeel tijdreizen. Zonder peiltijdstip worden alle records geretourneerd (inclusief afgevoerde), zie [Gedrag zonder peiltijdstip](#gedrag-zonder-peiltijdstip).
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:id` | string/int | Entity primary key |
- **Query params**:
  | Param | Type | Default | Description |
  |-------|------|---------|-------------|
  | `peiltijdstip` | string (RFC3339Nano) | — | Formeel peiltijdstip |
  | `t` | int | — | Shorthand peiltijdstip |
  | `geldigOp` | datum of tijdstip | — | Materieel peilmoment; 404 als de entiteit zelf dan niet bestaat |
  | `toonafvoer` | `"1"` | — | Houd `afvoer`-keys in response bij peiltijdstip |

### `POST /full/{pad}`
- **Handler**: `handlers.MakeAddFullEntityByMetaHandler(meta)` (`full_handlers.go`)
- **Description**: Inserts a full entity with child relations in one request. Sets FK values on children automatically via bun relation tags.
- **Query params**: none

### Subtypen (`erft`) in JSON (sinds 27-10-2026)
Een subtype deelt het id van zijn ouder en toont dat in JSON als `id`, net als elke entiteit (de
databasekolom is `<ouder>_id`). `GET /full/<subtype>/:id` geeft de eigen GE's en onder
`parent_<ouder>` de volledige ouder; `GET /full/<ouder>/:id` toont alleen de ouder. Registreren met
`{"opvoer": {"<subtype>": {"id": 100}}}`; de ouder-hub mag in dezelfde registratie staan of wordt
kaal aangemaakt. Plaatshouders (`$nieuw.x`) werken op ouder én subtype samen.

### Materieel tijdreizen (`geldigOp`) en opvolging (sinds 27-10-2026)

Twee tijdlijnen, twee parameters (besluit Mark 27-10-2026, termen van de werkgroep Historie):

| As | Parameter | Waarde | Einde |
|---|---|---|---|
| formeel (registratietijd) | `peiltijdstip` (`t` als testafkorting) | RFC 3339 | exclusief (`afvoer`) |
| materieel (geldigheid, bestaan) | `geldigOp` | datum `JJJJ-MM-DD` óf tijdstip RFC 3339 | datum: inclusief ("tot en met"); tijdstip: exclusief |

`geldigOp` snoeit het antwoord van `GET /full/{pad}` en `GET /full/{pad}/:id` (en de GraphQL-queries
`full_<pad>` en `full_<pad>_list`) tot wat op dat moment materieel geldt: per materiële hub (GE of
relatie) alleen de voorkomens waarvan de formeel actieve `aanvang` op of vóór en het `einde` op of
na het moment ligt; een entiteit met eigen aanvang/einde die dan niet bestaat geeft 404 (of valt uit
de lijst). Formeel actief wordt beoordeeld op `peiltijdstip` als dat meegaat, anders nu; afgevoerde
of ongedaan gemaakte voorkomens tellen dus niet mee. Beide parameters combineren mag: "wat gold op
1-1-2012 volgens wat we op registratie 1 wisten".

**Tijdprecisie per representatie** (V3 `tijdprecisie` op een materiële entiteit, GE of relatie;
besluit Mark 27-10-2026): `"datum"` (default) — aanvang/einde zijn datums (`JJJJ-MM-DD`), het einde
is inclusief, het automatische einde bij een opvolger is aanvang − 1 dag; `"tijdstip"` — aanvang/einde
zijn RFC 3339-tijdstippen, het einde is exclusief, het automatische einde is gelijk aan de aanvang
van de opvolger, en twee voorkomens op één dag zijn gewoon twee voorkomens. De JSON-sleutel blijft in
beide gevallen `datum` (ook de shorthand `"aanvang": "2026-10-27T10:00:00Z"`); de kolom is `date` of
`timestamptz`, en een bestaande `date`-kolom wordt bij het opstarten verbreed als het model naar
tijdstip gaat. De schema-API toont `tijdprecisie` per type. MeldingStatus en MeldingBehandelaar
hebben tijdstipprecisie (statuswisselingen binnen één dag); zie scenario 25.

**Opvolging van een materieel én enkelvoudig element** (GE of relatie; bv. Burgerschap, Woonlocatie,
MeldingStatus): enkelvoudig betekent "één geldig voorkomen op elk materieel moment", niet "één
formeel actieve hub". Registreer een nieuw voorkomen gewoon als opvoer zonder `rel_id`, mét `aanvang`:

```json
{"registratie": {"registratietype": "registratie"}, "wijzigingen": [
  {"opvoer": {"burgerschap": {"natuurlijkpersoon_id": 9102, "landcode": "DE", "nationaliteit": "Duitse", "aanvang": "2010-05-01"}}}
]}
```

- De voorganger blijft formeel actief en krijgt automatisch `einde` = aanvang − 1 dag (datums) of
  = aanvang (tijdstippen), als eigen `_Einde`-record met eigen wijziging in dezelfde registratie.
  Een ongedaanmaking van de registratie verwijdert het nieuwe voorkomen én dat einde.
- Een expliciet einde op de voorganger in dezelfde registratie mag en wint van het automatische.
- **422** `opvolging_terugwerkend` (problem+json, `invalidParams[0].name` = `wijzigingen[i].<veld>.aanvang`):
  de aanvang ligt op of vóór de aanvang van een bestaand voorkomen; gebruik een correctie of
  ongedaanmaking. **422** `opvolging_invoegen`: de aanvang valt binnen de periode van een al
  afgesloten voorkomen; een nieuw voorkomen komt alleen achteraan (invoegen volgt als het nodig blijkt).
- **Zonder `aanvang`** terwijl er al een voorkomen is: **422** `opvolging_zonder_aanvang` (besluit
  Mark 27-10-2026: de aanvang is verplicht bij een opvolging, want zonder aanvang is het einde van de
  voorganger niet te bepalen). Een eerste voorkomen mag zonder aanvang. Clients die statussen
  zonder aanvang registreerden (Studio-meldingen, UitrolVerloop op Fundament) geven voortaan een
  aanvang mee; wijzigen van het bestaande voorkomen gaat via een correctie met `rel_id`.
- Niet-materiële enkelvoudige elementen (bv. gemeentegegevens) houden het oude gedrag: de
  voorganger wordt formeel afgevoerd. Correcties (zelfde `rel_id`) raken de opvolging niet.
- De database-constraint `ux_<tabel>_enkelvoudig_actief` vervalt voor materieel enkelvoudige hubs
  (bij het opstarten verwijderd); de kindtabellen houden "één actieve versie per voorkomen". De
  OpenAPI toont zo'n rol als array zonder `maxItems`.
- GraphQL geeft een enkelvoudig element als één object: met `geldigOp` het voorkomen dat dan geldt,
  zonder `geldigOp` het voorkomen dat nu geldt (anders het laatst aangevangen).

Zie `handlers/registration_opvolging.go`, `model/materieel_tijd.go`, scenario 23 en het plan
`docs/plans/2026-10-25 Materieel enkelvoudig — historie van voorkomens.md`.

### `GET /api/volgorde/{pad}` (sinds 23-10-2026)
- **Handler**: `handlers.MaakVolgordeHandler()` (`volgorde_handler.go`)
- **Doel**: entiteiten in afhankelijkheidsvolgorde, de vereiste eerst. Generiek (MetaRegistry-gedreven); gemaakt voor de uitrol van e-diensten op Fundament: "alle artefacten van e-dienstversie X, in de volgorde waarin ze uitgerold moeten worden".
- **Voorbeeld**: `GET /api/volgorde/artefacten?via=artefactedienstversie&doel=12&na=artefactafhankelijkheid`
- **Query params**:
  | Param | Description |
  |-------|-------------|
  | `via` + `doel` | Alleen de entiteiten die via relatie `via` naar entiteit `doel` (id) wijzen. Samen of geen van beide; zonder: alle entiteiten van het type |
  | `na` | Een zelf-relatie (A → A, expliciet doeltype) die "A hangt af van B" uitdrukt: B komt vóór A. Zonder `na`: volgorde op id |
  | `peiltijdstip` / `t` | Formeel peilmoment voor selectie, afhankelijkheden en inhoud; standaard nu |

  Relaties noem je met rolnaam, JSON-rolnaam of klassenaam.
- **Antwoord 200**: `{ "volgorde": [ids], "<meervoud>": [entiteiten in /full-vorm, in die volgorde], "externeAfhankelijkheden": [{ "id", "afhankelijkVan" }], "peiltijdstip" }`. Een afhankelijkheid naar een entiteit buiten de selectie telt niet mee voor de volgorde maar staat in `externeAfhankelijkheden`. Bij gelijke stand komt het laagste id eerst (deterministisch).
- **Fouten** (`application/problem+json`, `type` = `urn:omnium:volgorde:*`): 404 onbekende entiteit; 400 onbekende relatie, `na` geen zelf-relatie, `via` zonder `doel`; **409 `cyclus`** met de betrokken `ids`.

---

## 6. Referentielijst Endpoints

> Registered in `routes/addroutes_helper.go` → `addReferentielijstRoutes()`.

### `GET /referentielijsten`
- **Handler**: `handlers.MakeGetEntitiesHandler[model.Referentielijst]("Referentielijsten")` (`core_handlers.go`)
- **Description**: Returns all referentielijst system records (overview of registered reference lists).
- **Query params**:
  | Param | Type | Default | Description |
  |-------|------|---------|-------------|
  | `page` | int | `1` | Page number |
  | `size` | int | `20` | Page size (max 100) |

For each referentielijst-entiteit with padnaam `{pad}`:

### `GET /referentielijsten/{pad}`
- **Handler**: `handlers.MakeGetEntitiesByMetaHandler(meta)` (`core_handlers.go`)
- **Description**: Paginated list of items in this referentielijst.
- **Query params**: `page`, `size` (same as §4)

### `GET /referentielijsten/{pad}/:id`
- **Handler**: `handlers.MakeGetEntityByMetaHandler(meta)` (`core_handlers.go`)
- **URL params**: `:id`

### `POST /referentielijsten/{pad}`
- **Handler**: `handlers.MakeAddEntityByMetaHandler(meta)` (`core_handlers.go`)

### `GET /full/referentielijsten/{pad}`
- **Handler**: `handlers.MakeGetFullEntitiesByMetaHandler(meta)` (`full_handlers.go`)
- **Description**: Full nested referentielijst entity listing.
- **Query params**: `page`, `size`, `peiltijdstip`, `t`, `toonafvoer` (same as §5)

### `GET /full/referentielijsten/{pad}/:id`
- **Handler**: `handlers.MakeGetFullEntityByMetaHandler(meta)` (`full_handlers.go`)
- **URL params**: `:id`
- **Query params**: `peiltijdstip`, `t`, `toonafvoer`

### `POST /full/referentielijsten/{pad}`
- **Handler**: `handlers.MakeAddFullEntityByMetaHandler(meta)` (`full_handlers.go`)

---

## 7. Registratie & Wijziging Endpoints

### `GET /registraties`
- **Handler**: `handlers.MakeGetEntitiesHandler[model.Registratie]("Registraties")` (`core_handlers.go`)
- **Description**: Paginated list of registratie records (flat, without wijzigingen).
- **Query params**: `page`, `size`

### `GET /registraties/:id`
- **Handler**: `handlers.MakeGetEntityHandler[model.Registratie]("Registratie")` (`core_handlers.go`)
- **URL params**: `:id` (registratie ID, int)

### `POST /registraties`
- **Handler**: `handlers.MakeAddEntityHandler[model.Registratie]("Registratie")` (`core_handlers.go`)
- **Description**: Inserts a flat registratie record (low-level; prefer `/registratie/` for proper bitemporal registration).

### `PATCH /registraties/:id`
- **Handler**: `handlers.PatchRegistratie()` (`registration_patch_handler.go`)
- **Description**: Updates mutable metadata fields on an existing registratie. Currently only `opmerking` is supported.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:id` | string (int) | Registratie ID |
- **Body**: `{ "opmerking": "string or null" }`
- **Query params**: none

### `GET /wijzigingen`
- **Handler**: `handlers.MakeGetEntitiesHandler[model.Wijziging]("Wijzigingen")` (`core_handlers.go`)
- **Description**: Paginated list of wijziging records (flat).
- **Query params**: `page`, `size`

### `GET /wijzigingen/:id`
- **Handler**: `handlers.MakeGetEntityHandler[model.Wijziging]("Wijziging")` (`core_handlers.go`)
- **URL params**: `:id`

### `POST /wijzigingen`
- **Handler**: `handlers.MakeAddEntityHandler[model.Wijziging]("Wijziging")` (`core_handlers.go`)

### `GET /full/registraties`
- **Handler**: `handlers.MakeGetRegistratiesMetWijzigingenHandler()` (`full_handlers.go`)
- **Description**: Paginated list of registraties with nested wijzigingen. Supports formeel tijdreizen and registratie-type filtering. Response includes `full_entiteit_links` with hrefs to the affected full entities.
- **Query params**:
  | Param | Type | Default | Description |
  |-------|------|---------|-------------|
  | `page` | int | `1` | Page number |
  | `size` | int | `20` | Page size (max 100) |
  | `peiltijdstip` | string (RFC3339Nano) | — | Formeel peiltijdstip; filters registraties and wijzigingen with `tijdstip <=` |
  | `t` | int | — | Shorthand peiltijdstip (same formula) |
  | `ta` | int | — | Interval start (inclusive). Converted via `tijdstipUitT(ta)`. Filters `tijdstip >= ta` |
  | `tb` | int | — | Interval end (inclusive). Converted via `tijdstipUitT(tb)`. Filters `tijdstip <= tb` |
  | `type` | string (multi/CSV) | — | Filter on registratietype. Values: `registratie`, `correctie`, `ongedaanmaking`. Supports `c.QueryArray("type")` and comma-separated within one value. Multiple values allowed. |

### `GET /full/registraties/:id`
- **Handler**: `handlers.MakeGetRegistratieMetWijzigingenByIDHandler()` (`full_handlers.go`)
- **Description**: Returns a single registratie with nested wijzigingen by ID. Includes `full_entiteit_links`.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:id` | string (int) | Registratie ID |
- **Query params**: none

---

## 8. Bitemporele Registratie Endpoint

### `POST /registratie/`
- **Handler**: `handlers.RegistreerMetNieuweAanpak()` (`registration_handlers.go`)
- **Description**: **Main bitemporal registration endpoint**. Processes opvoer (create), afvoer (retire), correctie (correction), and ongedaanmaking (undo) of representaties within a single transactional registratie. Handles automatic relative autoincrement IDs, wijziging records, and audit trail. The registratie tijdstip is currently auto-derived from the registratie ID.
- **Query params**: none
- **URL params**: none
- **Body**: `RegistreerRequest` JSON containing:
  - `registratie`: Registratie metadata (registratietype, opmerking, corrigeertRegistratieID, maaktOngedaanRegistratieID)
  - `wijzigingen[]`: Array of wijziging objects, each with `opvoer` and/or `afvoer` maps keyed by veldnaam (JSON-sleutel zoals gedefinieerd in de MetaRegistry)
- **Success response** (HTTP 201): `{ "message": "...", "registratie_id": N, "tijdstip": "...", "wijzigingen": [...] }`
- **Foutresponse**: `{ "error": "<beschrijving>" }`. Bij fouten in een wijziging bevat de melding het 0-gebaseerde index van de wijziging, de `representatienaam` en de `veldnaam`. Voorbeeld: `"wijziging[3]: opvoer van ApiStandaard_Naam (veldnaam=naam) mislukt: ..."`

#### Plaatshouder-id's (`"$nieuw.<naam>"`)

Een opvoer van een **entiteit** mag als id een plaatshouder gebruiken; de server kent binnen de
transactie het volgende id toe (max+1 per tabel, onder `pg_advisory_xact_lock`) en vult de
plaatshouder overal in vóór het decoderen naar de getypte representaties
(`handlers/registration_plaatshouders.go`). Zo maakt één registratie meerdere nieuwe, naar elkaar
verwijzende entiteiten aan zonder `max-id`-roundtrips:

```json
{ "wijzigingen": [
  { "opvoer": { "initiatief":            { "id": "$nieuw.init" } } },
  { "opvoer": { "organisatie":           { "id": "$nieuw.org" } } },
  { "opvoer": { "organisatienaam":       { "organisatie_id": "$nieuw.org", "naam": "Nieuwe BV" } } },
  { "opvoer": { "initiatieforganisatie": { "initiatief_id": "$nieuw.init", "organisatie_id": "$nieuw.org", "rol": "Contactorganisatie" } } }
] }
```

- Vorm: `$nieuw.` + letters/cijfers/`_`/`-`. Alleen een string die daar precies aan voldoet is een
  plaatshouder; gewone tekst blijft tekst.
- Een plaatshouder wordt **gedefinieerd** door de entiteit-opvoer waarvan de id-kolom hem draagt;
  gebruik zonder definitie → HTTP 400 (`plaatshouders: … zonder entiteit-opvoer …`).
- De response krijgt `"toegekendeIds": { "$nieuw.init": 145, "$nieuw.org": 133 }`. De audittrail
  (`registratie.request_body`) bewaart de oorspronkelijke body mét plaatshouders.
- Gebruikt door de FormulierDefinitie in nieuw-modus (`web/vite/src/components/editor/NieuwFormulierPagina.jsx`)
  en `veld.nieuwFormulier` (nieuwe doel-ENT vanuit een relatieveld).

**Onleesbare waarden → 422 (sinds 25-10-2026).** Een tijdstip, datum of type dat al bij het
decoderen strandt, geeft dezelfde `application/problem+json` als een validatiefout, met het veldpad:

```json
{ "status": 422, "code": "validation_error",
  "invalidParams": [{ "name": "wijzigingen[1].aanvraagindiening.ingediendOp", "code": "format",
                      "reason": "geen geldig tijdstip (verwacht RFC 3339, bv. 2026-10-25T10:00:00Z)",
                      "value": "gisteren" }] }
```

Codes: `format` (tijdstip, datum `JJJJ-MM-DD`), `type` (bv. tekst waar een getal hoort). Voorheen
een kale 400 met de Go-fout. Ongeldige JSON blijft 400 (`handlers/registration_decodefout.go`).

### `POST /api/valideer` en `GET /api/valideer/functies`
- **Handler**: `handlers.MaakValideerHandler()` / `MaakValideerFunctiesHandler()` (`validatie_api_handler.go`)
- **Description**: normaliseert en controleert een waarde volgens een V3Datatype, met dezelfde code
  als een registratie (`model.NormaliseerWaarde`, `model.ValideerWaarde`). Er wordt niets
  geregistreerd; anoniem toegankelijk.
- **Body**: `{ "datatype": "BSN", "waarde": "123456789" }`, of `{ "items": [ { "datatype", "waarde", "veld" }, … ] }` (maximaal 200)
- **Response**: `{ datatype, bekend, geldig, genormaliseerd, fouten: [ { code, bericht, … } ] }`; bij
  `items`: `{ geldig, items: [ … ] }`. Een onbekend datatype geeft `bekend: false` en is geldig.
- **`/functies`**: de benoemde validatiefuncties, de normalisaties en de regeltypen die deze
  server kent.

### `POST /aanmelding/:formulierId`
- **Handler**: `handlers.MaakAanmeldingHandler()` (`aanmelding_handler.go`)
- **Description**: **Openbare indiening** van een FormulierDefinitie in nieuw-modus (aanmeldformulier,
  plan 2026-09-22 §4 B6). `:formulierId` is het id óf de `code` van de FD
  (`FORMULIERDEFINITIES.md` §1.1). Anoniem, maar alleen voor de FD's waarvan het id of de code in
  `OPENBARE_FORMULIEREN` staat (komma-gescheiden; een formulier openbaar maken is een autorisatiebesluit van de instantie, geen
  FD-veld). De server dwingt af: alleen `opvoer`; alleen representaties van het doeltype van het
  formulier en van de doeltypen van ingebedde subformulieren (`veld.nieuwFormulier`, één niveau);
  entiteit-id's en entiteit-verwijzingen zijn plaatshouders (nooit schrijven op bestaande records;
  secundaire id's van relaties mogen wel naar bestaande records wijzen); de `vasteWaarde`s uit de
  layout worden gezet/overschreven (bv. `aanmeldstatus.status = nieuwe_aanmelding`); registratie
  krijgt `bron = "aanmeldformulier"`, `bron_kenmerk = "formulierdefinitie:<id>"`. Bodylimiet 256 KB,
  rate-limit 10 per 10 minuten per IP (429).
- **Body**: `{ "wijzigingen": [ { "opvoer": { … } }, … ] }` (zoals `/registratie/`, zonder `registratie`)
- **Success response** (HTTP 201): `{ "registratieId": N, "toegekendeIds": { "$nieuw.initiatief": 146, … }, "id": 146 }`
- **Fouten**: 400 (ongeldige inzending, met reden), 403 (formulier niet opengesteld), 404 (formulier bestaat niet of niet actief), 429.
- **Frontend**: `web/vite/aanmelden.html?formulier=<id>` — standalone pagina zonder navigatie/login, embed-stijl in een iframe (`?embed=1` of automatisch).

#### Veldnaam-disambiguatie bij wijzigingen

Elke opvoer/afvoer in `wijzigingen[]` wordt geparseerd via `RepresentatiePlusNaam.UnmarshalJSON()` (`model/REST request models.go`). De JSON-sleutel (bijv. `"naam"`) wordt opgezocht in de MetaRegistry via `GetByVeldnaamMetPayload()`. Wanneer meerdere types dezelfde `Veldnaam` delen (bijv. `ApiStandaard_Naam` en `NatuurlijkPersoon_Naam` → beide `"naam"`), disambigueert de parser op basis van de inner payload-sleutels: het `EntiteitIDKolom` van het juiste type (bijv. `apistandaard_id`) moet als sleutel voorkomen in de payload. Ontbreekt een onderscheidende sleutel, dan wordt de eerste kandidaat als fallback gebruikt en wordt een waarschuwing naar stderr geschreven.

---

## 8a. Notificaties (gebeurtenissen, NORA/FDS)

Ontwerp: `docs/plans/2026-09-25 Notificeren en dashboards — NORA FDS verwerkt (ontwerp).md`;
code: `notificaties/`. Na elke geslaagde `POST /registratie/` (ook `/aanmelding/:id`) leidt de
backend per geraakte entiteit een gebeurtenis af en bezorgt die aan de abonnees van de actieve
`NotificatieDefinitie`s (configuratiedomein: naam, gebeurtenis (doeltype × registratietype, bron,
filter in de GraphQL-filtertaal), abonnees (e-mail/webhook), inhoud, status). Bericht: NL GOV
profile for CloudEvents, informatiearm (`dataref` naar `/full/...`, geen veldwaarden). Webhook:
`POST` met `Content-Type: application/cloudevents+json`, `Idempotency-Key: <id>`,
`X-Omnium-Signature: sha256=<HMAC>` (bij een geheim); at-least-once, 5 pogingen met backoff
(1 m, 5 m, 30 m, 2 u, 12 u; herpogingen leven in het proces — na een herstart niet hervat, fase 2).
E-mail via SMTP (`SMTP_*`). Configuratie: `NOTIFICATIE_SOURCE`, `NOTIFICATIE_TYPE_PREFIX`,
`NOTIFICATIE_BASIS_URL`, `NOTIFICATIE_POGINGEN` (zie `.env.example`).

### `GET /notificaties/gebeurtenistypes`
- **Description**: catalogus van gebeurtenistypes, afgeleid uit de MetaRegistry: per entiteit `<prefix>.<entiteit>.geregistreerd|gecorrigeerd|ongedaangemaakt`. Openbaar.

### `GET /notificaties/schema/gebeurtenis-v1.json`
- **Description**: JSON-schema van het `data`-deel van het bericht (de `dataschema`). Openbaar.

### `GET /notificaties/definities` (admin)
- **Description**: de NotificatieDefinities zoals ze nu gelden (per GE het materieel geldige record).

### `POST /notificaties/testmail` (admin)
- **Body**: `{"aan": "<e-mailadres>"}` — stuurt één testbericht met de huidige `SMTP_*`-instellingen. 200 `{verstuurd: true}`, 502 met de SMTP-fout.

### `GET /notificaties/bezorgingen?limit=100&status=` (admin)
- **Description**: bezorglog (`notificatie_bezorging`): per gebeurtenis × abonnee × poging status `bezorgd` / `mislukt` / `opgegeven`, HTTP-status, fout en het bericht.

---

## 9. Schema Model Endpoints

### `GET /api/schema/model`
- **Handler**: `handlers.MaakGetSchemaModelHandler()` (`schema_model_handler.go`)
- **Description**: Returns the active register model in v3 format. If an active version exists in `schema_versies` DB table, that's returned. Otherwise falls back to on-the-fly export from MetaRegistry code.
- **Query params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `domein` | string | Optional. Filters the fallback code-export by model domain (e.g. `"np-loc"`). Only used when no active DB version exists. |
  | `strict` | bool | Optional. Only relevant together with `domein` and only in fallback mode. If true, excludes register base entiteiten from the fallback export. |

### `GET /api/schema/model/code`
- **Handler**: `handlers.MaakGetSchemaModelCodeHandler()` (`schema_model_handler.go`)
- **Description**: Always returns the current code-state of the model (from MetaRegistry), regardless of any database versions.
- **Query params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `domein` | string | Optional. Filter export by domain. Filtering is recursive from root entiteiten (`Domein == <waarde>` plus `register`) and includes all reachable onderliggende types, even when those child types have no explicit `Domein` value. |
  | `strict` | bool | Optional. Only relevant together with `domein`. If true, uses strict domain filtering: no register-root entiteiten in `model.entiteiten` and no register-root types in `types`. |

### `GET /api/schema/model/:id`
- **Handler**: `handlers.MaakGetSchemaModelVersieHandler()` (`schema_model_handler.go`)
- **Description**: Returns a specific schema version by database ID. No fallback.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:id` | string (int) | Schema version ID |
- **Query params**: none

### `POST /api/schema/model`
- **Handler**: `handlers.MaakPostSchemaModelHandler()` (`schema_model_handler.go`)
- **Description**: Submits a new v3 model as a `proposed` schema version. Accepts either a bare `V3Model` or a `{ "bron": "...", "indiener": "...", "model": {...} }` wrapper.
- **Query params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `build_versie` | string | Optional build version tag |
  | `go_module` | string | Optional Go module path |
  | `opmerking` | string | Optional remark |
- **Body**: V3Model JSON (see model definition)

### `PUT /api/schema/model/:id/activeer`
- **Handler**: `handlers.MaakActiveerSchemaVersieHandler()` (`schema_model_handler.go`)
- **Description**: Activates a `proposed` schema version. Archives the current active version and transitions the specified version to `active`.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:id` | string (int) | Schema version ID (must have status `proposed`) |
- **Query params**: none

### `GET /api/schema/versies`
- **Handler**: `handlers.MaakLijstSchemaVersiesHandler()` (`schema_model_handler.go`)
- **Description**: Returns all schema versions (metadata only, no full model JSON).
- **Query params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `model_naam` | string | Optional. Case-insensitive ILIKE filter on `model_naam` |
  | `sort` | string | Sort order. Values: `id_desc` (default), `id_asc`, `model_naam_asc`, `model_naam_desc` |

---

## 10. Viz / Frontend API Endpoints

### `GET /api/viz/schema`
- **Handler**: `handlers.MaakVizSchemaHandler()` (`viz_schema_handler.go`)
- **Description**: Returns the full type registry for the frontend: all MetaRegistry types with their fields, children, metatype, kleur, tabelnaam, etc. Domain-agnostic (returns all types).
- **Query params**: none
- **Response**: `{ "versie": "v1", "types": [...] }`

### `GET /api/viz/entiteit/:typenaam/max-id`
- **Handler**: `handlers.MaakVizEntiteitMaxIDHandler()` (`viz_entiteit_max_id_handler.go`)
- **Description**: Returns the current maximum ID and suggested next ID for an entity type. Used by the frontend to pre-fill new entity IDs.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:typenaam` | string | MetaRegistry type name (must be metatype `entiteit`) |
- **Query params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `atLeast` | int | Optional. If provided and greater than the natural `nextID`, uses this value as `nextID` |
- **Response**: `{ "typenaam": "...", "idKolom": "...", "maxId": N, "nextId": N }`

### `GET /api/viz/relatie/:typenaam/secondaire-ids`
- **Handler**: `handlers.MaakVizRelatieSecondaireIDsHandler()` (`viz_relatie_secondaire_ids_handler.go`)
- **Description**: Returns a list of available (non-retired) secondary entity IDs for a relation type. Used by the frontend to populate dropdown options.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:typenaam` | string | MetaRegistry type name (must be metatype `relatie`) |
- **Query params**:
  | Param | Type | Default | Description |
  |-------|------|---------|-------------|
  | `limit` | int | `200` | Max number of IDs to return (max 2000) |
- **Response**: `{ "typenaam": "...", "secondaireEntiteitType": "...", "secondaireEntiteitIDKolom": "...", "ids": [...] }`

---

## 11. GraphQL Endpoints

### `GET /graphql/playground`
- **Handler**: `dynql.PlaygroundHandler()` (`dynql/handler.go`)
- **Description**: Serves the GraphQL Playground UI (interactive query explorer).
- **Query params**: none

### `POST /graphql/query`
- **Handler**: `dynql.GraphQLHandler()` (`dynql/handler.go`)
- **Description**: GraphQL query execution endpoint (POST). Body: standard GraphQL JSON (`query`, `variables`, `operationName`).
- **Query params**: none
- **Autorisatie**: queries openbaar; een document met een `mutation` vereist rol `editor` (anders 401/403). Zie `AUTH_DEVELOPER_GUIDE.md` §3.6.
- **Enum-velden**: in responses de echte waarde als String (`"Maakt gebruik van"`), gelijk aan REST; in mutatie-invoer een GraphQL-enum (`Maakt_gebruik_van`). Sinds 22-09-2026; zie `graphql-enum-handling.md`.

### `GET /graphql/query`
- **Handler**: `dynql.GraphQLHandler()` (`dynql/handler.go`)
- **Description**: GraphQL query execution endpoint (GET). Supports query via URL parameters (standard GraphQL-over-GET).
- **Query params**: standard GraphQL GET params
- **Autorisatie**: als bij POST.

---

## 12. Admin Endpoints

### `DELETE /admin/db/droptables/:password`
- **Handler**: `handlers.DropTables` (`admin_handler.go`)
- **Description**: Drops all database tables. Requires `ALLOW_DROP_TABLES=true` environment variable and correct password.
- **URL params**:
  | Param | Type | Description |
  |-------|------|-------------|
  | `:password` | string | Admin password. Defaults to `"1234"`, overridden by env `ADMIN_DROP_PASSWORD` |
- **Query params**: none
- **Security**: Guarded by env `ALLOW_DROP_TABLES` and password check.

### `POST /admin/db/createtables`
- **Handler**: `handlers.CreateTables` (`admin_handler.go`)
- **Description**: Creates database tables (idempotent — skips existing tables).
- **Query params**: none
- **URL params**: none

---

## 13. Version Endpoint

### `GET /version`
- **Handler**: inline lambda in `main.go`
- **Description**: Returns build metadata.
- **Query params**: none
- **Response**: `{ "commit": "...", "build_time": "..." }`

---

## 14. Query Parameter Reference

Consolidated lookup of all query parameters used across the API.

| Parameter | Type | Used In | Description |
|-----------|------|---------|-------------|
| `page` | int (≥1) | `GET /{pad}`, `GET /full/{pad}`, `GET /registraties`, `GET /full/registraties`, `GET /referentielijsten/*` | Page number for pagination (default: 1) |
| `size` | int (1–100) | Same as `page` | Page size (default: 20, max: 100) |
| `peiltijdstip` | string (RFC3339Nano) | `GET /full/{pad}`, `GET /full/{pad}/:id`, `GET /full/registraties` | Formeel peiltijdstip for time-travel queries. Filters to state at this moment. |
| `t` | int | Same as `peiltijdstip` | Shorthand: `2026-01-01T00:00:00Z + t*hour + t*µs`. Ignored when `peiltijdstip` is set. |
| `geldigOp` | datum (JJJJ-MM-DD) of tijdstip (RFC 3339) | `GET /full/{pad}`, `GET /full/{pad}/:id` | Materieel peilmoment (geldigheid/bestaan); combineerbaar met `peiltijdstip`. Zie [Materieel tijdreizen](#materieel-tijdreizen-geldigop-en-opvolging-sinds-27-10-2026). |
| `ta` | int | `GET /full/registraties` | Registratie interval start (inclusive). Same time formula as `t`. |
| `tb` | int | `GET /full/registraties` | Registratie interval end (inclusive). Must be ≥ `ta`. |
| `type` | string (multi) | `GET /full/registraties` | Filter registratietype: `registratie`, `correctie`, `ongedaanmaking`. Supports `QueryArray` and comma-separated. |
| `toonafvoer` | `"1"` | `GET /full/{pad}`, `GET /full/{pad}/:id` | When `"1"` **and** peiltijdstip is set, keeps `afvoer` keys in response. Zonder peiltijdstip worden `afvoer`-keys altijd meegestuurd. Zie [Gedrag zonder peiltijdstip](#gedrag-zonder-peiltijdstip). |
| `domein` | string | `GET /api/schema/model`, `GET /api/schema/model/code` | Filter schema export by model domain (e.g. `"np-loc"`). |
| `model_naam` | string | `GET /api/schema/versies` | Case-insensitive ILIKE filter on schema version model name. |
| `sort` | string | `GET /api/schema/versies` | Sort order: `id_desc` (default), `id_asc`, `model_naam_asc`, `model_naam_desc`. |
| `build_versie` | string | `POST /api/schema/model` | Optional build version metadata for submitted schema. |
| `go_module` | string | `POST /api/schema/model` | Optional Go module path metadata. |
| `opmerking` | string | `POST /api/schema/model` | Optional remark for submitted schema version. |
| `atLeast` | int | `GET /api/viz/entiteit/:typenaam/max-id` | Minimum `nextId` value; if natural next is lower, uses this. |
| `limit` | int (1–2000) | `GET /api/viz/relatie/:typenaam/secondaire-ids` | Max IDs to return (default: 200). |

### URL Parameters Reference

| Parameter | Type | Used In | Description |
|-----------|------|---------|-------------|
| `:id` | string/int | Most `GET /:id`, `PATCH`, `DELETE` routes | Primary key of the resource |
| `:typenaam` | string | `/api/viz/entiteit/:typenaam/*`, `/api/viz/relatie/:typenaam/*` | MetaRegistry type name |
| `:password` | string | `DELETE /admin/db/droptables/:password` | Admin password for destructive operation |
| `*filepath` | string | `GET /docs/*filepath` | Relative path to markdown file |

---

## 15. Studio-projecten

Parkeerplaats voor een Omnium Studio-project op de server (plan
`docs/plans/2026-10-07 Projectsync — eenmalig naar de server, daarna operaties als events (plan).md`,
stap 1). Eén JSONB-blob per project in `studio_projecten`: het project-werkbestand
(formaat `studio-project` v2) gaat als geheel heen en terug. Geen bitemporele
entiteit — tussenstap tot het modelregister. Handlers: `handlers/studio_project_handler.go`.

Lezen vereist een ingelogde gebruiker (`RequireAuth`), schrijven de rol `editor`;
beide zijn no-ops bij `AUTH_ENABLED=false`. Iedereen die is ingelogd ziet alle projecten.

### `GET /api/studio/projecten`
Lijst zonder inhoud, nieuwste bovenaan:
`[{id, naam, eigenaar, versie, aangemaakt, bijgewerkt, bijgewerkt_door, grootte}]` (`grootte` = bytes JSON).

### `GET /api/studio/projecten/:id`
Volledig record inclusief `inhoud` (het werkbestand). 404 als onbekend.

### `POST /api/studio/projecten`
Body `{id?, naam, inhoud}`. `id` is optioneel (8–64 tekens `[A-Za-z0-9_-]`, de Studio stuurt
zijn eigen UUID); `inhoud` moet een object zijn met `formaat: "studio-project"` (max 20 MB).
→ `201` met de meta (versie 1). `409` als het id al bestaat.

### `PUT /api/studio/projecten/:id`
Body `{naam?, inhoud, versie}`. Optimistische vergrendeling: `versie` moet gelijk zijn aan de
versie op de server; dan wordt de inhoud vervangen, `versie` opgehoogd en `bijgewerkt_door`
gezet. → `200` met de nieuwe meta. `409 {error, server: {…meta}}` als de server verder is
(de Studio vraagt dan "overschrijven?" en herhaalt met `server.versie`). `404` als het project
niet (meer) bestaat.
**Stempels (12-12-2026):** de server controleert elke stempel (`aangemaakt`/`gewijzigd` met
`{door, namens?, via?, tijdstip}`) in de nieuwe inhoud. Een stempel blijft alleen staan als dezelfde
(door, namens, tijdstip) al in de vorige stand stond of de kop is van een operatie die nog in het
log staat; andere stempels worden weggelaten en het antwoord meldt `stempelsWeggelaten: n`
(`handlers/studio_stempel.go`). `POST` (nieuw project, import) laat de stempels staan.

### `DELETE /api/studio/projecten/:id`
Alleen de eigenaar of een `admin` (zonder auth: iedereen). → `204`. Verwijdert ook het operatielog.

### Operatielog (stap 2, onderdeel 3)

Elke modelwijziging in de Studio is een operatie `{store, op, args}` (zie
`web/vite/src/studio/sync/operaties.js`). De server is een logboek: hij kent per project een
oplopend `volgnummer` toe en kijkt niet in de operatie. Handlers:
`handlers/studio_project_ops_handler.go`. De meta van een project bevat `tot_volgnummer` (de
snapshot-blob geldt tot en met dit nummer; te zetten via `PUT … {tot_volgnummer}`) en
`laatste_volgnummer` (hoogste nummer in het log). Ophalen = blob laden, dan `GET …/ops?vanaf=<tot_volgnummer>`.

#### `POST /api/studio/projecten/:id/ops`
Rol `editor`. Body `{clientId, ops: [{lokaalNr?, store, op, args: [...]}]}`, max 500 operaties en
8 MB per batch; `args` moet een JSON-array zijn. In één transactie (projectrij `FOR UPDATE`) krijgen
de operaties opeenvolgende volgnummers. → `201 {van, tot, laatsteLokaalNr}`. `404` als het project
niet bestaat.
Optioneel `verwachtLaatsteVolgnummer`: de batch gaat alleen door als het laatste volgnummer van
het project nog precies dat is, anders `409 {reden: "volgnummer_verschoven", verwacht,
laatsteVolgnummer}` en wordt er niets opgeslagen. Bedoeld voor een merge van een afgeleid project
naar zijn ouder en als revisiecheck per op.
Optioneel `namens` (gebruikersnaam of e-mailadres, max 128): de eindgebruiker voor wie een
serviceaccount schrijft (Imprint-werkplaats via `omnium-schrijver`). Alleen geaccepteerd van
accounts in env `OMNIUM_NAMENS_ACCOUNTS` (komma-gescheiden); anders `403 {reden:
"namens_niet_toegestaan"}`. `actor` blijft het serviceaccount; `namens` staat ernaast in
`GET …/ops` en SSE. Zonder `AUTH_ENABLED` mag iedereen (`handlers/studio_namens.go`).
Optioneel `via` (max 80 tekens, geen stuurtekens): het werktuig, bv. `"Claude Code (MCP)"`, voor
`Stempel.via`; de server bewaart het in elke op en controleert het niet. De `201` geeft ook de kop
van de batch: `{tijd, actor, namens, via}`. `tijd` is servertijd in UTC op milliseconden, gelijk in
de 201, `GET …/ops` en SSE: de Studio leidt de stempel daaruit af (zie *Stempels* in `docs/STUDIO.md`).

#### `GET /api/studio/projecten/:id/events`
Ingelogd. **SSE-kanaal** (`text/event-stream`): elke bevestigde operatie als event `op`
(`id` = volgnummer, `data` = dezelfde vorm als in de ops-lijst). Bij verbinden speelt de server
eerst na vanaf `Last-Event-ID` (zet de browser zelf bij een herverbinding) of `?vanaf=N`, en
stuurt dan `event: stand` met `{laatste}`. Keepalive-commentaar elke 15 s;
`X-Accel-Buffering: no` tegen bufferen door nginx. **Presence:** `?client=<clientId>` meldt de
browsertab aan; bij elke aan- of afmelding krijgt iedereen `event: presence` met
`{aanwezig: [{clientId, actor}]}` (actor = gebruikersnaam, leeg zonder auth). Eén in-memory hub per proces
(`handlers/studio_project_sse.go`); de Studio gebruikt `EventSource` met `withCredentials` en
valt terug op de poll zolang het kanaal verbroken is.

#### `GET` / `PUT /api/studio/projecten/:id/werkruimte`
Ingelogd. De werkruimte van de ingelogde gebruiker in dit project (tabs, actieve tab, open/dicht
mappen; `handlers/studio_werkruimte_handler.go`, tabel `studio_werkruimtes` met sleutel
project + gebruiker). `GET` → `{inhoud, bijgewerkt}` of `404` (nog geen). `PUT {inhoud, bijgewerkt?}`
→ upsert, laatste schrijver wint op `bijgewerkt` (een oudere wordt genegeerd); antwoord
`{bijgewerkt, overgenomen}`. Zonder auth is de gebruiker leeg (één werkruimte per project).

#### `GET /api/studio/instellingen`
Open. Instellingen van de instantie voor de Studio: `{poll_ms}` — het poll-interval van de
projectsync (env `STUDIO_SYNC_POLL_MS`, standaard 5000, begrensd 500–120000). Een lokale
override voor ontwikkeling: `localStorage["studio-sync-poll-ms"]`.

#### `GET /api/studio/projecten/:id/ops?vanaf=N&limiet=M`
Ingelogd. Operaties met `volgnummer > N` (standaard 0), oudste eerst, max `M` (standaard 1000,
maximaal 5000). → `{ops: [{volgnummer, clientId, actor, namens?, via?, lokaalNr, tijd, store, op, args}], laatste, meer}`;
`meer` = er zijn nog operaties na `laatste`. Ligt `N` vóór `tot_volgnummer` van het project
(compactie heeft die operaties opgeruimd), dan komt `{ops: [], snapshotNodig: true, totVolgnummer}`:
de client laadt de snapshot opnieuw en gaat verder vanaf die grens. Het SSE-kanaal stuurt in dat
geval één `event: snapshot` met `{totVolgnummer}` en sluit.

### Afgeleide projecten ("branches", werkplaats-plan §4B, stap 1)

Een branch is een eigen project dat van een ouder is afgesplitst (`handlers/studio_project_afsplitsen.go`).
Operatielog, SSE, compactie, toegang, export/v3 en render werken er ongewijzigd op. De server kent
geen mappen: de branch bevat het hele project, `mapId` is alleen herkomst (de Studio beperkt er
weergave en merge mee). Vergelijken (`/vergelijk`) en samenvoegen (`/samenvoegen`, stap 1 van het
plan "Branch terugmergen": alles mee, daarna bijwerken) staan hieronder.

De meta (lijst en `GET /:id`) heeft bij een branch `herkomst: {ouderProject, basisVolgnummer, mapId?,
afgesplitstOp, afgesplitstDoor, gearchiveerd}` (afwezig in de lijst, `null` bij `GET` voor een gewoon
project). `afgesplitstOp`/`afgesplitstDoor` zijn het aanmaakmoment en de eigenaar van de branch;
`gearchiveerd` zet de merge van stap 3 (nu altijd `false`).

#### `POST /api/studio/projecten/:id/afsplitsen`
Rol `modelleur` en lezen op de ouder. Body `{naam, mapId?, id?}`. In één transactie met `FOR UPDATE`
op de ouder (hetzelfde slot als `POST /ops` en `PUT`): nieuw project met de blob en `tot_volgnummer`
van de ouder, de staart-operaties (na `tot_volgnummer`) gekopieerd met **dezelfde volgnummers**
(actor, client en tijd blijven die van het origineel), herkomst met `basisVolgnummer` = laatste
volgnummer van de ouder, en de basis rauw in `studio_project_basis`. Toegang: de rijen van de ouder,
plus `schrijven` voor de eigenaar van de ouder; wie afsplitst wordt eigenaar. → `201` meta van de
branch (met `herkomst`, `laatste_volgnummer` = `basisVolgnummer`, `recht: "beheren"`). `400` bij
ongeldige invoer, `404` onbekende ouder, `409` als het gekozen id al bestaat. Met een `mapId`
is er per ouder en map hooguit één niet-gearchiveerde branch: een tweede poging geeft `409
{reden: "branch_bestaat", projectId}` met de bestaande (de Studio en de werkplaats openen die dan). Nieuwe ops op de branch
tellen door vanaf `basisVolgnummer + 1`. De gekopieerde ops tellen niet mee voor `project_in_gebruik`.

#### `GET /api/studio/projecten/:id/basis`
Lezen op de branch. → `{projectId, ouderProject, basisVolgnummer, totVolgnummer, profiel, ops,
aangemaakt, aangemaaktDoor}`: de blob van de ouder (`profiel`, geldig t/m `totVolgnummer`) en de
operaties daarna t/m `basisVolgnummer`, in de vorm van `GET …/ops`. Onveranderlijk, ook na compactie
van ouder of branch: dit is de basis voor een 3-weg-merge (basis, branch, ouder). De server speelt
geen ops af; de Studio of de render-sidecar materialiseert. `404` voor een project dat geen branch is.

#### `GET /api/studio/projecten/:id/vergelijk`
Lezen op de branch én de ouder (`403` zonder leesrecht op de ouder). De server stelt drie kanten
samen, elk `{profiel, ops}`: `basis` (uit `studio_project_basis`), `tak` (blob van de branch + ops
na zijn `tot_volgnummer`) en `main` (idem voor de ouder), en POST die met `mapId` uit de herkomst
naar de render-sidecar (`POST /vergelijk`). Het antwoord van de sidecar (`{verschillen, telling,
scope, meldingen, renderVersie}`) gaat door, aangevuld met `main: {projectId, laatsteVolgnummer}`
en `tak: {projectId, laatsteVolgnummer}`. `404` met `reden: "geen_branch"` of `"ouder_weg"`, `413`
boven 32 MB, `422` van de sidecar ongewijzigd, `502` met `reden: "sidecar"` als de sidecar
onbereikbaar is of `/vergelijk` niet kent (`handlers/studio_project_vergelijk.go`).

#### `POST /api/studio/projecten/:id/samenvoegen`
Rol `modelleur`, schrijven op de branch én de ouder (`403` zonder schrijfrecht op de ouder). Body
`{ookBuitenMap?: bool, keuze?: {<sleutel>: true|false|"terug"}}` (mag leeg; een andere waarde → `400`). Zonder `keuze` gaat alles mee en
blokkeert een conflict (stap 1). Met `keuze` (stap 2, sleutel `<soort>:<profielId>:<id>` zoals
`verschillen[].sleutel` van `/vergelijk`) gaat alleen het gekozene mee; bij een conflict wint de
branch als hij gekozen is, anders MAIN; wat niet gekozen is blijft in de branch. Per veld van een
element: sleutel `<sleutel>#<veld>` (bv. `element:diagram05:C#data.kleur`, `…#naam`, `…#map`), gaat voor
de keuze op het element; een element wordt per veld samengevoegd, dus verschillende velden aan beide
kanten zijn geen conflict (`conflicten[].velden` noemt de conflicterende velden). `"terug"` zet de
eenheid in de branch terug naar de versie van MAIN (MAIN verandert niet). Een sleutel die
ontbreekt: mee, behalve bij een conflict. Dezelfde drie kanten als `/vergelijk` gaan naar de sidecar
(`POST /samenvoegen`), die alles uit de branch met MAIN samenvoegt en twee lijsten operaties
teruggeeft: `opsMain` (MAIN → samengevoegd) en `opsTak` (branch → samengevoegd, "bijwerken"), plus de
samengevoegde stand. In één transactie: ouder en branch `FOR UPDATE`, controle dat hun laatste
volgnummer nog dat van de berekening is, `opsMain` achter het log van de ouder en `opsTak` achter
dat van de branch (`clientId: "samenvoegen"`, actor = wie samenvoegt), en de basis van de branch
vervangen door de samengevoegde stand op het nieuwe laatste volgnummer van de ouder
(`basisVolgnummer` in de herkomst idem). Na de commit gaan de ops via SSE uit. → `200 {main:
{projectId, ops: {aantal, van?, tot?, laatsteVolgnummer}}, tak: {…}, basisVolgnummer, telling,
opgelost}` (`opgelost` = aantal met de keuze beslist conflicten). `409` met `reden`: `"conflicten"`
(+ `conflicten`, alleen zonder keuze), `"samenhang"` (+ `samenhang: [{kant, fout}]`: de keuze laat een
verwijzing naar iets wat er niet is achter), `"buiten_map"` (+ `buitenMap`, alleen gekozen
wijzigingen; opnieuw met `ookBuitenMap: true`) of `"volgnummer_verschoven"` (opnieuw vergelijken). `404`, `413`, `422` en `502`
als bij `/vergelijk` (`handlers/studio_project_samenvoegen.go`).

#### `GET /api/studio/projecten/:id/model/:profiel`
Lezen op het project (ook een branch). De actuele stand van één profiel zonder dat de afnemer de
Studio-stores hoeft na te bouwen (werkplaats van Imprint). In één transactie (REPEATABLE READ):
het profiel uit de blob (`inhoud.profielen[profiel]`), de ops op store `model:<profiel>` na
`tot_volgnummer` en het laatste volgnummer van het project. De render-sidecar speelt na
(`POST /materialiseer`, vanaf render 0.4.2); ops op `structuur` en `kruis` raken het profiel niet.
→ de velden van het nagespeelde profiel (`elements`, `diagrams`, …) plus `{projectId, profielId,
totVolgnummer, laatsteVolgnummer, nagespeeld, meldingen, renderVersie}`. Schrijf daarna met
`verwachtLaatsteVolgnummer` = `laatsteVolgnummer`. `404` (project, of `reden: "geen_profiel"`),
`413` boven 32 MB, `422` van de sidecar ongewijzigd, `502` met `reden: "sidecar"`
(`handlers/studio_project_model.go`).

### EA-import via de server (sidecar uit git)

De Studio bedient de node-sidecar (`web/vite/scripts/importeer-qea.mjs`) die een Sparx EA-bestand
(`.qea`/`.qeax`) uit een git-checkout leest en het verschil als operaties in het log van een project
zet (`handlers/studio_ea_import_handler.go`; ontwerp: `docs/plans/2026-10-07 Sparx EA-sync …` §7.6–7.8).
In de Studio kies je repo → bestand → pakket; de server zoekt repo's en bestanden, de UI kan alleen
daaruit kiezen (geen eigen paden). Gelezen wordt wat er in de checkout staat, dus de uitgecheckte
branch inclusief lokale wijzigingen.

Env: `STUDIO_EA_IMPORT_MAPPEN` (`D:/Git;E:/Modellen` — een map die zelf een git-checkout is telt als
één repo, anders tellen de checkouts direct eronder; leeg = functie uit), `STUDIO_EA_IMPORT_DIR`
(de `web/vite`-map met de sidecar, standaard `<APP_DIR>/web/vite`; node en de npm-afhankelijkheden
moeten er staan), `STUDIO_EA_IMPORT_NODE` (standaard `node`), `STUDIO_EA_IMPORT_API` (basis-URL
waarop de sidecar deze api bereikt, standaard `http://localhost:<PORT>`), `STUDIO_EA_IMPORT_PULL=true`
(het vinkje "eerst git pull" staat dan standaard aan; standaard uit, want een werkbranch met lokale
wijzigingen laat je liever met rust). De sidecar logt in als de gebruiker die de taak start (de api
maakt een JWT met dezelfde claims), dus de operaties dragen diens naam.

#### `GET /api/studio/ea-import/repos`
Ingelogd. → `{repos: [{naam, branch, commit, wijzigingen}], pull, ingericht}`. `naam` is de mapnaam
(bij dubbele namen met `-2`, `-3`); het pad blijft binnen. `wijzigingen` = regels in `git status --porcelain`.

#### `GET /api/studio/ea-import/repos/:repo/bestanden`
Ingelogd. → `[{pad, grootte, gewijzigd}]`: de `.qea`/`.qeax` in de repo (niet in `.git`/`node_modules`,
tot 8 mappen diep, max 500), nieuwste eerst; `pad` relatief met `/`.

#### `GET /api/studio/ea-import/repos/:repo/pakketten?bestand=<pad>`
Ingelogd. → `[{id, pad}]`: de pakketten in dat bestand (sidecar `--lijst-pakketten --json`; gecachet op
mtime/grootte). `404` als de repo onbekend is of het bestand niet in de zoekresultaten staat.

#### `POST /api/studio/projecten/:id/ea-import`
Rol `editor`. Body `{repo, bestand, pakket, map?, pull?, verdwenenVerwijderen?, droog?}` — `pakket`
is een Package_ID of (het einde van) een pad `"Model / Zandbak MW"`, `map` een mappad in het project
(`"Import / GGM"`, ontbrekende schakels worden gemaakt), `pull` overschrijft de serverstandaard.
Start een taak (eventueel `git pull --ff-only`, dan de sidecar) → `202 {taak, status}`. `400` bij een
onbekende repo of een bestand dat niet in de repo staat, `404` als het project niet op de server
staat, `409` als er al een taak loopt voor dit project, `501` als de functie niet is ingericht.

#### `GET /api/studio/projecten/:id/ea-import[/:taak]`
Ingelogd. Zonder taak-id de laatste taak van dit project. → `{id, projectId, status: bezig|klaar|fout,
repo, bestand, pakket, map, pull, droog, actor, gestart, klaar?, branch?, commit?, verslag?, fout?, log?}`;
`verslag` is het JSON-verslag van de sidecar (per profiel nieuw/bijgewerkt/verwijderd/ongewijzigd,
operaties, batches). Taken leven in het geheugen van het api-proces.

**Compactie:** een `PUT` met `tot_volgnummer` verwijdert de operaties t/m die grens (de grens gaat
nooit terug en nooit voorbij het log). De Studio zet zelf een snapshot zodra het log 200 operaties
voorbij de grens staat en de client bij is; bij gelijktijdige pogingen wint de eerste (409 voor de
rest). Volgnummers tellen na compactie door vanaf de grens.

---

## 16. Simulaties: bestanden en opruimen (13-12-2026)

Plan *Simulaties bewaren in het register* §3 en §6. Code: `handlers/simulatie_bestanden.go`, `handlers/simulatie_opruimen.go`.

### `POST /api/simulatie/bestanden`
Minimaal de rol modelleur, en schrijfrecht op minstens één project (beheerder: altijd).
`multipart/form-data` met `bestand` en eventueel `naam`, max `SIMULATIE_BESTAND_MAX_MB`.
- **Opslag:** tabel `simulatie_bestand`; tot 1 MB inline, groter in MinIO-bucket `SIMULATIE_BUCKET`
  onder `sha256/<hash>`.
- **Antwoord:** `201 {id, hash, grootte, naam, mediatype, bestond: false}`. Bestaat dezelfde inhoud
  al (sha256), dan `200` met het bestaande id en `bestond: true`.
- **Gebruik:** een veld met het gegevenstype Bestand (bv. `SimulatieRunBestand.inhoud`,
  `SimulatieModeldeelStand.inhoud`) bevat dat id.

### `GET /api/simulatie/bestanden/:id`
- **Wie mag:** de uploader, een beheerder, en wie een actieve run of modeldeel mag bekijken
  waarvan een Bestand-veld naar dit id wijst (het ingebouwde beleid "Simulatie volgt het project").
- **Anders:** `404`, zodat het bestaan niet blijkt.
- **Caching:** `ETag` = hash, `immutable`.

### `GET /api/simulatie/modeldelen/hash/:hash`
Minimaal modelleur, en schrijfrecht op minstens één project. → `200 {id}` van het actieve
modeldeel met deze hash, of `404`. Werkt ook als je het modeldeel nog niet mag zien, zodat een
nieuwe run het kan hergebruiken (`simulatierundraaideop.simulatiemodeldeel_id` = dat id).
Wie de hash kent, heeft de inhoud al.

### Een run bewaren (voorbeeld)
Eén `POST /registratie/` met plaatshouders (`$nieuw.<naam>`). De server kent de id's toe en geeft
ze terug in `toegekendeIds`.
- **Platte vorm:** de sleutel is de veldnaam van het type (`simulatierun`, `simulatierun_aanvang`,
  `simulatierunkenmerk`, `simulatierunverloop`, `simulatierunvastgezet`, `simulatieruninvoer`,
  `simulatierunbestand`, `simulatierunuitgevoerddoor`, `simulatierundraaideop`,
  `simulatiemodeldeel`, `simulatiemodeldeelstand`). De velden van het gegevenselement staan plat
  naast `simulatierun_id`.
- **`rel_id`:** weglaten; de server nummert de voorkomens.
- **Bestanden:** het veld heet `inhoud` en bevat het id uit `POST /api/simulatie/bestanden`.
- **Let op:** een onbekend veld wordt zonder melding genegeerd.
- **`simulatierunuitgevoerddoor`:** `gebruiker_id` uit `/api/auth/me` (veld `gebruiker_id`) en
  `gebruikersnaam`.
- **Lezen per project en scenario:** GraphQL `full_simulatie_runs_list(filter: {
  simulatie_run_kenmerken: { project: { eq: "…" }, scenario: { eq: "…" } } })`. Filteren op een
  veld mag als het onder dezelfde voorwaarde zichtbaar is als de hele run.

### `POST /api/simulatie/opruimen[?droog=true]`
Beheerder. Eén ronde van de opruimtaak; draait ook elke `SIMULATIE_OPRUIMEN`.
- **Runs:** het bewaarbeleid van het scenario (`data.bewaarbeleid`/`data.bewaarAantal`), anders
  dat van het project (`project.simulatie`), anders `alles`. Vastgezette runs blijven staan.
  `bewaarAantal` mag een getal of tekst zijn (`5` of `"5"`). Ontbreekt het, is het onleesbaar of
  kleiner dan 1, of is de soort onbekend, dan geldt `alles`: bij twijfel blijft alles staan.
  Runs worden afgevoerd als systeemregistratie; deelruns gaan mee.
- **Bestanden:** bestanden die geen actief record meer noemt en ouder zijn dan
  `SIMULATIE_OPRUIM_WACHT_UUR`, gaan definitief weg.
- **Antwoord:** `{droog, moment, runsAfgevoerd, bestandenVerwijderd, fouten?}`; `409` als er al
  een ronde loopt.
- **Droog:** voorspelt niet welke bestanden pas wees worden door het afvoeren in dezelfde ronde.

## Middleware

Registered in `routes/addroutes.go` → `SetupMiddleware()`:

1. **CORS middleware** — Allows origins: `localhost:5173/5174/5175`, `127.0.0.1:5173/5174/5175`, `test1.pleio.local:8000`. Handles preflight `OPTIONS` requests with 204.
2. **Request body logger** — Logs POST/PUT/PATCH bodies when `APP_DEBUG_LOGS=1`.
3. **Preflight handler** — `OPTIONS /*path` catch-all to let CORS middleware handle all routes.

## Environment Variables (affecting handlers)

| Variable | Default | Used By |
|----------|---------|---------|
| `ALLOW_DROP_TABLES` | `"false"` | `DropTables` handler |
| `ADMIN_DROP_PASSWORD` | `"1234"` | `DropTables` handler |
| `APP_DEBUG_LOGS` | `""` | Request body logger, debug prints |
| `SCHEMA_CODE_MODEL_NAAM` | `""` | Schema code export metadata |
| `SCHEMA_CODE_MODEL_BESCHRIJVING` | `""` | Schema code export metadata |
| `SCHEMA_CODE_MODEL_VERSIE` | `""` | Schema code export metadata |
| `SCHEMA_CODE_BUILD_VERSIE` | `""` | Schema code export metadata |
| `SCHEMA_CODE_GO_MODULE` | `""` | Schema code export metadata |
| `SCHEMA_CODE_INDIENER` | `""` | Schema code export metadata |
| `SCHEMA_CODE_OPMERKING` | `""` | Schema code export metadata |
| `SIMULATIE_BUCKET` | `"simulatie"` | MinIO-bucket voor simulatiebestanden |
| `SIMULATIE_BESTAND_MAX_MB` | `100` | Grootste upload van een simulatiebestand |
| `SIMULATIE_OPRUIMEN` | `6h` | Interval van de opruimtaak voor simulaties (`uit` = niet automatisch) |
| `SIMULATIE_OPRUIM_WACHT_UUR` | `24` | Hoe oud een niet-genoemd simulatiebestand moet zijn voor het weg mag |

---

## Gedrag zonder peiltijdstip

De full-entity endpoints (`GET /full/{pad}`, `GET /full/{pad}/:id`) werken verschillend afhankelijk van of er een peiltijdstip meegegeven wordt:

### Met `peiltijdstip` (of `t`)

1. **Formeel tijdfilter** wordt toegepast op de entiteit én alle onderliggende GE's/relaties: alleen records waarvan de laatste niet-ongedaan-gemaakte wijziging op dat peilmoment een opvoer is, worden opgenomen.
2. **Afgeleide formele tijd** (`opvoer`/`afvoer`) wordt berekend per representatie.
3. **`afvoer`-keys** worden standaard gestript uit de JSON-response (tenzij `toonafvoer=1`).

### Zonder peiltijdstip (default)

1. **Geen formeel tijdfilter**: alle records komen terug, inclusief afgevoerde representaties.
2. **Geen afgeleide formele tijd**: `opvoer` en `afvoer` bevatten hun database-waarden (de afgeleide actuele waarden).
3. **`afvoer`-keys** blijven in de response (worden niet gestript).

> **Let op**: de huidige default toont dus ook afgevoerde records, met de actuele afgeleide `opvoer`/`afvoer`-waarden. Er is nog geen "actueel"-filter dat standaard alleen niet-afgevoerde representaties toont zonder expliciet peiltijdstip.

### Weergavenaam van een relatiedoel

Een relatie-item naar een entiteit met een weergaveveld krijgt `weergavenaam`: de naam van het
doel. Sinds api 0.32.2 (25-11-2026) wordt het doel gelezen op het formele
peilmoment van de vraag (`peiltijdstip`/`t`), en **zonder peiltijdstip op nu**, ook al toont de
rest van het antwoord dan de hele geschiedenis. Een doel dat op dat moment is afgevoerd, levert
geen `weergavenaam`: het relatie-item heeft dan alleen het doel-id. Dat is het teken van een
hangende verwijzing (de relatie zelf is niet mee afgevoerd). Bij een gewijzigde naam komt de naam
die op dat moment gold. Daarvoor werd het doel zonder tijdfilter gelezen: een afgevoerd doel
behield zijn naam, soms zelfs een oude. GraphQL las het doel al op nu.

### Peilmoment-formule (`t`)

De `t`-parameter wordt omgezet naar een tijdstip via:

```
peiltijdstip = 2026-01-01T00:00:00Z + (t × uur) + (t × microseconde)
```

Dit maakt het mogelijk om met de synthetische replay-data een deterministische formele tijdas te gebruiken, waarbij `t=1` het eerste uur vertegenwoordigt, `t=2` het tweede, etc.

### Interval-filter (`ta`/`tb`)

Alleen beschikbaar op `GET /full/registraties`. Filtert registraties en wijzigingen op:
- `tijdstip >= tijdstipUitT(ta)` (indien `ta` gezet)
- `tijdstip <= tijdstipUitT(tb)` (indien `tb` gezet)

Beide moeten integers zijn. `ta` moet ≤ `tb` zijn als beide gezet zijn.
