# Omnium Studio en het bitemporele register — de codebase

Deze map bevat alles wat draait: het register en de API (Go), de werkbank Omnium Studio
(React + Vite), de render-dienst, de MCP-server en de documentatie. Wat het product is en voor
wie, staat in het [productoverzicht](../README.md); een eerste rondgang in de
[walkthrough](docs/OMNIUM_WALKTHROUGH.md).

Dit is een proof of concept, geen productieplatform.

## Wat zit waar

| Map | Inhoud |
|---|---|
| `main.go`, `routes/`, `handlers/`, `middleware/` | de API: generieke REST-routes, registreren, corrigeren, tijdreizen |
| `model/` | de MetaRegistry en de gegenereerde typen per domein |
| `cmd/` | hulpprogramma's: `codegen`, `openapi-export`, `export_v3`, `schemadiff`, `facade` |
| `dynql/` | de dynamische GraphQL-laag |
| `dbsetup/` | tabellen, views en migraties bij het starten |
| `authz/`, `gebruikers/`, `toegang/`, `pep/` | inloggen, gebruikers en rollen, en toegang op beleid (PDP en PEP) |
| `afleiding/`, `celexpr/` | afgeleide velden en CEL-expressies |
| `regressie/`, `regressie_*_test.go`, `invarianten/` | de regressiesuite van de backend en de bitemporele invarianten |
| `web/vite/` | de werkbank: diagrammotor (`src/diagramcore`), modeltalen (`src/diagramprofielen`), Studio (`src/studio`) |
| `web/omnium-studio/` | merk-assets en de landing page |
| `render-svc/` | Node-dienst die diagrammen als SVG tekent |
| `tools/omnium-mcp/` | MCP-server voor AI-assistenten |
| `deploy/`, `Dockerfile*`, `docker-compose*.yml` | images en uitrol |
| `docs/` | alle documentatie; begin bij de [wegwijzer](docs/README.md) |

De Go-bestanden in de root (`main.go`, `db_*.go`, de `regressie_*_test.go`) vormen samen
`package main`; Go eist dat de bestanden en tests van één pakket in dezelfde map staan.

## Vereisten

- Go volgens [go.mod](go.mod) (nu 1.25).
- PostgreSQL voor het register.
- Node.js 22.12 of hoger voor de frontend (Vite 8).
- Of alleen Docker.

## Starten

### Met Docker

```sh
docker compose -f docker-compose.devloop.yml up --build
```

Dit start PostgreSQL, de bestandsopslag (MinIO) en de API met de meegebouwde werkbank. De API
luistert op `http://localhost:8182`. De andere compose-bestanden (alles-in-één, gesplitst,
per dienst) staan beschreven in [docker.md](docs/docker.md).

### Lokaal

Gebruik een eigen, lege ontwikkeldatabase: de API maakt bij het starten tabellen aan en voert
migraties uit. Neem [.env.example](.env.example) als basis; wachtwoorden horen niet in git.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
$env:PORT = '8082'
go run .
```

Gebruik `go run .` en niet `go run main.go`: het pakket bestaat uit meerdere bestanden.

De frontend, in een tweede terminal:

```powershell
Set-Location web/vite
npm ci
npm run dev
```

Vite meldt de poort, standaard 5174. Maak de Vite-devserver niet publiek bereikbaar: de
ontwikkel-endpoints van de Studio kunnen profiel-, vorm- en icoonbestanden schrijven.

De render-API heeft een tweede proces nodig: `node render-svc/server.mjs` (luistert op
`127.0.0.1:8095`). Zonder die dienst geven de render-routes een 502. Zie
[RENDER_API](docs/RENDER_API.md).

In VS Code staan de startconfiguraties in `.vscode/launch.json` (API debuggen, render-dienst,
codegen, Vite).

### Waar je dan heen kunt

| Functie | Pad |
|---|---|
| Omnium Studio | `/viz/react/studio.html` |
| Registerinhoud bekijken en bewerken | `/viz/react/` |
| Tijdlijn van een entiteit | `/viz/react/tijdlijn.html` |
| GraphiQL | `/graphql` |
| Swagger UI en ReDoc | `/swagger`, `/redoc` |
| OpenAPI-document | `/openapi.json`, `/openapi.yaml` |

## Testen

```sh
go test ./...                     # unittests van de backend
cd web/vite && npm test           # unittests van de frontend
cd web/vite && npm run test:e2e   # Playwright-tests van de Studio
```

De regressiesuite van de backend draait de echte API tegen een eigen PostgreSQL-database, die
ze **wist en opnieuw opbouwt**. Gebruik daarvoor alleen een aparte testdatabase:

```sh
REGRESSIE_DATABASE_URL="postgres://…/bitemp_regressie_np_loc?sslmode=disable" \
  go test -tags integration -run TestRegressieNpLoc -v -count=1 .
```

Uitleg, scenario's en loadtests: [REGRESSIETEST](docs/REGRESSIETEST.md).

## Van model naar draaiend register

Een model wordt in de Studio gepubliceerd als schemaversie; de codegenerator maakt er Go-typen
en MetaRegistry-metadata van, en na een rebuild serveert de API het nieuwe model. In de
devloop-container gaat dat vanuit de werkbank; los kan het ook:

```sh
go run ./cmd/codegen --from-url http://localhost:8082/api/schema/model/code --output model
```

Zie [CODEGEN](docs/CODEGEN.md) voor de generator en de domeinen, en [DEVLOOP](docs/DEVLOOP.md)
voor publiceren, rebuilden en de terugvalpaden.

## Beheer en veiligheid

- Het endpoint dat tabellen verwijdert (`DELETE /admin/db/droptables/…`) werkt alleen met
  `ALLOW_DROP_TABLES=true` en een eigen `ADMIN_DROP_PASSWORD`. Zet in een gedeelde of publieke
  omgeving `APP_ENV=production`, `GIN_MODE=release` en `ALLOW_DROP_TABLES=false`.
  Details: [API-referentie](docs/API_REFERENCE.md).
- Inloggen, rollen en tokens: [AUTH_DEVELOPER_GUIDE](docs/AUTH_DEVELOPER_GUIDE.md).
- Zelf installeren: [INSTALLATIE](docs/INSTALLATIE.md).
- Uitrol: [docker.md](docs/docker.md), [VPS_DEPLOYMENT](docs/VPS_DEPLOYMENT.md) en
  [RELEASE.md](RELEASE.md) voor het uitbrengen van een versie.

## Documentatie

| Onderwerp | Document |
|---|---|
| De werkbank | [STUDIO](docs/STUDIO.md) |
| Het opslagpatroon (Hub + `_Data`) | [ONTWERP_DATA_PATTERN](docs/ONTWERP_DATA_PATTERN.md) |
| Registreren, corrigeren, ongedaan maken | [registratie-patronen](docs/registratie-patronen.md) |
| REST | [API_REFERENCE](docs/API_REFERENCE.md), [REST_CRUD](docs/REST_CRUD.md) |
| GraphQL | [GRAPHQL](docs/GRAPHQL.md) |
| OpenAPI 3.1 | [OPENAPI](docs/OPENAPI.md) |
| Referentielijsten | [Referentielijsten](docs/Referentielijsten.md) |
| Afgeleide velden | [afgeleide-velden](docs/afgeleide-velden.md) |
| Formulieren en weergaven | [FORMULIERDEFINITIES](docs/FORMULIERDEFINITIES.md), [PUBLICATIE_TEMPLATES](docs/PUBLICATIE_TEMPLATES.md) |
| Toegang | [TOEGANGSSPRAAK](docs/TOEGANGSSPRAAK.md) |
| Transformaties tussen modeltalen | [TRANSFORMATIES](docs/TRANSFORMATIES.md) |
| Indexen | [INDEXEN](docs/INDEXEN.md) |
| AI-hulp en de MCP-server | [AI_ASSISTENT](docs/AI_ASSISTENT.md), [omnium-mcp](tools/omnium-mcp/README.md) |
| Architectuur en besluiten | [architectuur](docs/architectuur/README.md), [ADR's](docs/architectuur/adr/) |
| Plannen en ontwerpen | [docs/plans/](docs/plans/) |
| Wat er open staat | [BACKLOG](docs/BACKLOG.md) |

De README die hier tot december 2026 stond, met de oudere en uitgebreidere hoofdstukken, is
bewaard als [docs/archief/README-v06-tot-2026-12.md](docs/archief/README-v06-tot-2026-12.md).

## Licentie

[EUPL-1.2](../LICENSE). Onderdelen van derden houden hun eigen licentie, bijvoorbeeld
`web/vite/public/method-draw/LICENSE`.
