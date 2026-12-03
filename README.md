<p align="center">
  <img src="bitemp_register_v06/web/omnium-studio/assets/og-image.png" alt="Omnium Studio — één rondom blik op je hele informatievoorziening" width="720">
</p>

# Omnium Studio

> **In English.** Omnium Studio is a model-driven workbench: you model data, processes, rules,
> APIs and access policy in one place, in some thirty modelling languages (UML, MIM, ArchiMate,
> BPMN, DMN, OpenAPI and more), and generate a running **bitemporal register** from the data
> model, with REST, GraphQL and OpenAPI included. It is a broad proof of concept, not a
> production platform. The documentation is in Dutch.

**Omnium Studio is een modelgedreven werkbank.** Je modelleert gegevens, processen, regels,
API's en toegangsbeleid op één plek en in samenhang, en laat uit het gegevensmodel een draaiend
**bitemporeel register** genereren, inclusief REST, GraphQL en OpenAPI. Eén model stuurt de
opslag, de API's, de formulieren en de diagrammen aan, zodat ze niet uit elkaar lopen.

- **Website:** [omnium-ide.nl](https://omnium-ide.nl/)
- **De werkbank zelf:** [app.omnium-ide.nl](https://app.omnium-ide.nl/) (toegang op uitnodiging)
- **Eerste kennismaking:** de [walkthrough](bitemp_register_v06/docs/OMNIUM_WALKTHROUGH.md)

> **Status:** een breed proof of concept en een onderzoeksomgeving, geen productieplatform.
> Het register, de modelgedreven API's en de werkbank werken; een deel van de modeltalen en
> koppelingen is nog in opbouw. De
> [integrale review van 30 september 2026](bitemp_register_v06/docs/reviews/2026-09-30-omnium-integrale-review.md)
> beschrijft de beperkingen van dat moment.

![Omnium Studio: een gegevensmodel in de werkbank](bitemp_register_v06/web/omnium-studio/assets/shots/uml-overzicht.png)

## Wat kun je ermee

| Gebied | Wat het doet |
|---|---|
| **Modelleren** | Een projectboom met diagrammen in zo'n dertig modeltalen: het canonieke gegevensmodel, UML, MIM, ERD, ArchiMate, SysML, BPMN, DMN, CMMN, OpenAPI, GraphQL, XSD/WSDL, SHACL en gedragsdiagrammen. Eigen talen maak je met de profiel-ontwerper. |
| **Bitemporeel register** | Registreren, corrigeren en ongedaan maken met volledige audit trail. Twee tijdassen: wanneer iets is vastgelegd (formele tijd) en wanneer het in de werkelijkheid geldt (materiële tijd). Tijdreizen naar elk formeel peilmoment. |
| **API's uit het model** | REST, GraphQL en OpenAPI 3.1 worden uit het gegevensmodel afgeleid; er is geen handgeschreven code per entiteit. |
| **Processen en regels** | BPMN-processen en DMN-beslissingen, gekoppeld aan velden en berichten uit het gegevensmodel. |
| **Formulieren en weergaven** | Formulieren, lijsten en publicatiepagina's zijn zelf gegevens in het register, met een bibliotheek van invoer- en weergavevormen. |
| **Toegang** | Toegangsregels in gecontroleerd Nederlands (Toegangsspraak), gecontroleerd tegen het model, uit te wisselen als ODRL, en afdwingbaar op het leespad van de API. |
| **Transformaties** | Afbeeldingen tussen modeltalen (bijvoorbeeld OpenAPI naar het canonieke model, of het canonieke model naar GraphQL), met import en export naar onder meer ArchiMate Exchange, BPMN XML en DMN XML. |
| **Koppelingen** | Een render-API die diagrammen als SVG levert, en een MCP-server waarmee een AI-assistent modellen kan lezen en bewerken. |

## Eén model als verbindende laag

Omnium werkt op vier niveaus. De **modeltalen** (zoals UML of BPMN) zijn zelf beschreven in een
metametamodel, zodat één diagrammotor ze allemaal tekent. Een **model** in de canonieke taal is de
bron voor het register; de **gegevens** in dat register zijn het laagste niveau.

```mermaid
flowchart LR
	MMM[Metametamodel] --> Profielen[Modeltalen]
	Profielen --> Canoniek[Canoniek model]
	Profielen --> Overige[UML · ArchiMate · BPMN · DMN · meer]

	Canoniek --> Registry[MetaRegistry en V3 JSON]
	Registry --> Opslag[(Bitemporeel register)]
	Registry --> REST[REST + OpenAPI 3.1]
	Registry --> GraphQL[GraphQL]
	Registry --> DMN[DMN input/output]
	Registry --> BPMN[BPMN-berichten]
	Registry --> Forms[Formulieren]
	Registry --> Viz[Diagrammen en visualisaties]
```

V3 JSON is het uitwisselformaat van het canonieke model. In de draaiende applicatie is de
**MetaRegistry** de bron voor typen en hun gedrag: routes, GraphQL, OpenAPI, codegeneratie en de
frontend lezen uit dezelfde metadata.

## Zelf draaien

Met Docker (API, database en bestandsopslag in één keer):

```sh
cd bitemp_register_v06
docker compose -f docker-compose.devloop.yml up --build
```

De API luistert dan op `http://localhost:8182`; de werkbank staat op
`http://localhost:8182/viz/react/studio.html`.

Zonder Docker heb je Go, Node.js en PostgreSQL nodig. Gebruik een eigen, lege
ontwikkeldatabase: de API maakt bij het starten tabellen aan.

```sh
# API, op http://localhost:8082
cd bitemp_register_v06
cp .env.example .env      # vul de database-instellingen in
go run .

# frontend, in een tweede terminal
cd bitemp_register_v06/web/vite
npm ci
npm run dev
```

Open daarna `http://localhost:5174/viz/react/studio.html`. De stappen staan uitgebreider in de
[walkthrough](bitemp_register_v06/docs/OMNIUM_WALKTHROUGH.md) en de
[README van de codebase](bitemp_register_v06/README.md).

## Waar staat wat

| Map | Inhoud |
|---|---|
| [`bitemp_register_v06/`](bitemp_register_v06/) | de codebase: het register en de API (Go), de werkbank (`web/vite`), de render-dienst, de MCP-server en alle documentatie (`docs/`) |
| [`historie/`](historie/README.md) | het begin van het project: het bitemporele patroon in SQL, en de verwijzing naar het archief met de versies v01–v05 |
| [`bronmateriaal/`](bronmateriaal/) | bronmateriaal en referentiedocumenten (BRP) |

De mapnaam `bitemp_register_v06` is historisch: het is de zesde versie van wat begon als een
bitemporeel register en uitgroeide tot de werkbank.

## Verder lezen

| Je wilt | Lees |
|---|---|
| begrijpen wat je voor je hebt | [walkthrough](bitemp_register_v06/docs/OMNIUM_WALKTHROUGH.md) |
| de werkbank leren kennen | [Studio](bitemp_register_v06/docs/STUDIO.md) |
| het register en de twee tijdassen begrijpen | [registratiepatronen](bitemp_register_v06/docs/registratie-patronen.md) en het [Hub + `_Data`-patroon](bitemp_register_v06/ONTWERP_DATA_PATTERN.md) |
| de API gebruiken | [API-referentie](bitemp_register_v06/docs/API_REFERENCE.md), [GraphQL](bitemp_register_v06/GRAPHQL.md), [OpenAPI](bitemp_register_v06/docs/OPENAPI.md) |
| van model naar draaiend register | [codegeneratie](bitemp_register_v06/docs/CODEGEN.md) en de [devloop](bitemp_register_v06/docs/DEVLOOP.md) |
| toegangsbeleid schrijven | [Toegangsspraak](bitemp_register_v06/docs/TOEGANGSSPRAAK.md) |
| modellen omzetten tussen talen | [transformaties](bitemp_register_v06/docs/TRANSFORMATIES.md) |
| de architectuur en de besluiten zien | [architectuur](bitemp_register_v06/docs/architectuur/README.md) en de [ADR's](bitemp_register_v06/docs/architectuur/adr/) |
| het zelf hosten | [Docker](bitemp_register_v06/docker.md) en [VPS-uitrol](bitemp_register_v06/docs/VPS_DEPLOYMENT.md) |
| weten wat er nog open staat | [backlog](bitemp_register_v06/docs/BACKLOG.md) |
| weten hoe het zo gegroeid is | [historie](historie/README.md) |

De map `docs/ai-chats/` bevat het werkjournaal: transcripten en samenvattingen van de
AI-sessies waarin veel ontwerpkeuzes zijn gemaakt. Dat is achtergrond, geen handleiding.

## Licentie

[EUPL-1.2](LICENSE). Onderdelen van derden houden hun eigen licentie.
