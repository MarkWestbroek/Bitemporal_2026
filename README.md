<p align="center">
  <img src="bitemp_register_v06/web/omnium-studio/assets/og-image.png" alt="Omnium Studio — wat je modelleert, werkt" width="720">
</p>

# Omnium Studio

> **In English.** *What you model, runs.* Omnium Studio is an open-source, model-driven workbench
> where what you model also runs. Your information model becomes a running **bitemporal
> register**, with REST, GraphQL and OpenAPI. Your process and decision models (BPMN, DMN) become
> the processes, decision tables and forms you deploy to your case and process platform. You
> model data, processes, rules, APIs and access policy in one place, in the languages you already
> use (UML, MIM, ArchiMate, BPMN, DMN, OpenAPI and more), and take your models with you in the
> exchange format of each standard. Aimed at Dutch government (Common Ground); a research and
> development environment, not yet a production platform. The documentation is in Dutch.

**Wat je modelleert, werkt.** Register en API's uit je informatiemodel. Processen, regels en
formulieren uit BPMN en DMN.

Omnium Studio is een open-source, modelgedreven werkbank waarin wat je modelleert ook werkt. Uit
je informatiemodel volgt een draaiend **bitemporeel register**, met REST, GraphQL en OpenAPI. Uit
je proces- en beslismodellen (BPMN, DMN) volgen de processen, beslistabellen en formulieren die je
uitrolt naar je zaak- en procesplatform. Je modelleert gegevens, processen, regels, API's en
toegangsbeleid op één plek en in samenhang, in de talen die je al gebruikt (UML, MIM, ArchiMate,
BPMN, DMN, OpenAPI en meer), zodat ze niet uit elkaar lopen. Je modellen blijven van jou: ze gaan
in het uitwisselformaat van hun eigen standaard naar binnen en naar buiten.

- **Website:** [omnium-ide.nl](https://omnium-ide.nl/)
- **De werkbank zelf:** [app.omnium-ide.nl](https://app.omnium-ide.nl/) (toegang op uitnodiging)
- **Eerste kennismaking:** de [walkthrough](bitemp_register_v06/docs/OMNIUM_WALKTHROUGH.md)

> **Status:** Omnium is een onderzoeks- en ontwikkelomgeving en nog geen productieplatform.
> Het register, de API's uit het model en de werkbank werken; een deel van de modeltalen en
> koppelingen is nog in opbouw. De code valt onder de EUPL-1.2 en draait met Docker Compose op je
> eigen server. De
> [integrale review van 30 september 2026](bitemp_register_v06/docs/reviews/2026-09-30-omnium-integrale-review.md)
> beschrijft de beperkingen van dat moment.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="bitemp_register_v06/web/omnium-studio/assets/shots/studio-overzicht.png">
  <img src="bitemp_register_v06/web/omnium-studio/assets/shots/studio-overzicht-licht.png" alt="Omnium Studio: het gegevensmodel van een demo-gemeente in de werkbank, met projectboom, diagram en eigenschappen">
</picture>

## Wat kun je ermee

| Gebied | Wat het doet |
|---|---|
| **Bitemporeel register** | Registreren, corrigeren en ongedaan maken met volledige audit trail. Twee tijdassen: wanneer iets is vastgelegd (formele tijd) en wanneer het in de werkelijkheid geldt (materiële tijd). Tijdreizen naar elk formeel peilmoment. |
| **API's uit het model** | REST, GraphQL en OpenAPI 3.1 worden uit het gegevensmodel afgeleid; er is geen handgeschreven code per entiteit. |
| **Modelleren** | Een projectboom met diagrammen in de talen die je al gebruikt: het canonieke gegevensmodel, UML, MIM, ERD, ArchiMate, SysML, BPMN, DMN, CMMN, OpenAPI, GraphQL, XSD/WSDL, SHACL en gedragsdiagrammen. Eigen talen maak je met de profiel-ontwerper. |
| **Processen en regels** | BPMN-processen en DMN-beslissingen, gekoppeld aan velden en berichten uit het gegevensmodel. |
| **Formulieren en weergaven** | Formulieren, lijsten en publicatiepagina's zijn zelf gegevens in het register, met een bibliotheek van invoer- en weergavevormen. |
| **Toegang** | Toegangsregels in gecontroleerd Nederlands (Toegangsspraak), gecontroleerd tegen het model, uit te wisselen als ODRL, en afdwingbaar op het leespad van de API. |
| **Transformaties** | Afbeeldingen tussen modeltalen, bijvoorbeeld OpenAPI naar het canonieke model, of het canonieke model naar GraphQL. De verbanden tussen de modellen blijven zichtbaar. |
| **Open standaarden in en uit** | Import en export in het uitwisselformaat van de standaard zelf: ArchiMate Model Exchange, BPMN 2.0 XML, DMN XML, OpenAPI, GraphQL SDL, SHACL (Turtle) en ODRL (JSON-LD). De terugreis via pakketten als Archi is nog niet in die pakketten zelf beproefd. |
| **Koppelingen** | Een render-API die diagrammen als SVG levert, en een MCP-server waarmee een AI-assistent modellen kan lezen en bewerken. |

## Hoe het werkt

### Het algemene mechanisme: talen, modellen en afbeeldingen

Het plaatje hieronder is een kruis. **Van boven naar beneden** lopen de vier niveaus waarop
Omnium werkt: het metametamodel legt vast hoe je een modeltaal beschrijft, een modeltaal (UML,
BPMN, ArchiMate, …) is zo'n beschrijving, een model is wat jij in die taal maakt, en de gegevens
in een register dat een model uitvoert zijn het laagste niveau. Omdat elke taal op dezelfde
manier beschreven is, tekent één diagrammotor ze allemaal.

**Van links naar rechts**, op het niveau van de modellen, loopt wat er met een model gebeurt:
het komt binnen, wordt omgezet en gaat naar buiten. Dat zijn drie keer hetzelfde soort stap: een
afbeelding tussen twee talen.

```mermaid
flowchart TB
    subgraph M3["M3 · metametamodel"]
        MMM["Hoe je een modeltaal beschrijft"]
    end
    subgraph M2["M2 · modeltalen"]
        Talen["UML · MIM · ArchiMate · BPMN · DMN · OpenAPI · meer"]
    end
    subgraph M1["M1 · modellen"]
        direction LR
        Bron["Extern formaat<br/>ArchiMate Exchange · BPMN XML<br/>DMN XML · OpenAPI · Turtle"]
        A["Model<br/>in taal A"]
        B["Model<br/>in taal B"]
        Doel["Extern formaat<br/>of andere uitvoer<br/>XML · JSON · Turtle · code"]
        Bron -->|import| A
        A -->|transformatie| B
        B -->|export| Doel
    end
    subgraph M0["M0 · gegevens"]
        Data["Wat er in een register staat dat een model uitvoert"]
    end
    M3 -->|beschrijft| M2
    M2 -->|taal van| M1
    M1 -->|uitgevoerd als| M0
```

- **Import** leest een extern formaat in als model, in de taal die bij dat formaat hoort.
- **Transformatie** maakt van een model in de ene taal een model in een andere, bijvoorbeeld van
  OpenAPI naar het canonieke gegevensmodel of van het canonieke model naar SHACL. De verbanden
  tussen bron en doel blijven bewaard, zodat je kunt nagaan wat waaruit is voortgekomen.
- **Export** schrijft een model weg, in het uitwisselformaat van de standaard of als iets anders
  dat uit het model volgt.

Een nieuwe taal of een nieuw formaat toevoegen is daardoor een beschrijving plus een afbeelding,
geen aanpassing van de motor. Zie [transformaties](bitemp_register_v06/docs/TRANSFORMATIES.md).

### Een bijzonder geval: van canoniek model naar draaiend register

Het **canonieke model** is de taal voor gegevens: entiteiten, gegevenselementen, relaties,
referentielijsten en de twee tijdassen. De keten van dat model naar een draaiend register is een
toepassing van hetzelfde mechanisme, met als uitvoer geen bestand maar een werkende dienst.

```mermaid
flowchart LR
    Canoniek["Canoniek model"] -->|"publiceren en genereren"| Registry["MetaRegistry en V3 JSON"]
    Registry --> Opslag[("Bitemporeel register")]
    Registry --> REST["REST + OpenAPI 3.1"]
    Registry --> GraphQL["GraphQL"]
    Registry --> Forms["Formulieren"]
    Registry --> DMN["Invoer en uitvoer van DMN-beslissingen"]
    Registry --> BPMN["Gegevens in BPMN-berichten"]
    Registry --> Viz["Diagrammen en visualisaties"]
```

V3 JSON is het uitwisselformaat van het canonieke model. In de draaiende applicatie is de
**MetaRegistry** de bron voor typen en hun gedrag: routes, GraphQL, OpenAPI, codegeneratie en de
frontend lezen uit dezelfde metadata.

Proces- en beslismodellen volgen dezelfde weg met een ander eindpunt: BPMN-processen,
DMN-beslistabellen en formulieren worden geëxporteerd en uitgerold naar een zaak- en
procesplatform, waar ze draaien.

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
| het register en de twee tijdassen begrijpen | [registratiepatronen](bitemp_register_v06/docs/registratie-patronen.md) en het [Hub + `_Data`-patroon](bitemp_register_v06/docs/ONTWERP_DATA_PATTERN.md) |
| de API gebruiken | [API-referentie](bitemp_register_v06/docs/API_REFERENCE.md), [GraphQL](bitemp_register_v06/docs/GRAPHQL.md), [OpenAPI](bitemp_register_v06/docs/OPENAPI.md) |
| van model naar draaiend register | [codegeneratie](bitemp_register_v06/docs/CODEGEN.md) en de [devloop](bitemp_register_v06/docs/DEVLOOP.md) |
| toegangsbeleid schrijven | [Toegangsspraak](bitemp_register_v06/docs/TOEGANGSSPRAAK.md) |
| modellen omzetten tussen talen | [transformaties](bitemp_register_v06/docs/TRANSFORMATIES.md) |
| de architectuur en de besluiten zien | [architectuur](bitemp_register_v06/docs/architectuur/README.md) en de [ADR's](bitemp_register_v06/docs/architectuur/adr/) |
| het zelf hosten | [Docker](bitemp_register_v06/docs/docker.md) en [VPS-uitrol](bitemp_register_v06/docs/VPS_DEPLOYMENT.md) |
| alle documentatie op een rij | [wegwijzer](bitemp_register_v06/docs/README.md) |
| weten wat er nog open staat | [backlog](bitemp_register_v06/docs/BACKLOG.md) |
| weten hoe het zo gegroeid is | [historie](historie/README.md) |

De map `docs/ai-chats/` bevat het werkjournaal: transcripten en samenvattingen van de
AI-sessies waarin veel ontwerpkeuzes zijn gemaakt. Dat is achtergrond, geen handleiding.

## Licentie

[EUPL-1.2](LICENSE). Onderdelen van derden houden hun eigen licentie.
