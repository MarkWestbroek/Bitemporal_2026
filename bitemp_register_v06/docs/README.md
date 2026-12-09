# Documentatie — wegwijzer

Alle documentatie van Omnium Studio en het bitemporele register staat in deze map. Deze pagina
groepeert de documenten naar wat je wilt doen. Nieuw hier? Begin met de
[walkthrough](OMNIUM_WALKTHROUGH.md).

Niet elk document is even actueel. De documenten onder *Beginnen*, *De werkbank*, *Het register*,
*API's* en *Bouwen en testen* worden bijgehouden; verkenningen en vergelijkingen beschrijven de
stand van het moment waarop ze geschreven zijn.

## Beginnen

| Document | Waarover |
|---|---|
| [OMNIUM_WALKTHROUGH](OMNIUM_WALKTHROUGH.md) | eerste kennismaking: begrippen, leesvolgorde, lokaal starten, twee oefeningen |
| [architectuur/](architectuur/README.md) | de architectuur als model, met de [ADR's](architectuur/adr/) (besluiten) |
| [diagrammen/architectuur-overzicht](diagrammen/architectuur-overzicht.md) | architectuurdiagrammen in Mermaid, PlantUML en ArchiMate Exchange |
| [reviews/](reviews/), [bevindingen/](bevindingen/) | de integrale review van 30 september 2026 en losse testbevindingen |
| [BACKLOG](BACKLOG.md) | wat er open staat |

## De werkbank (Omnium Studio)

| Document | Waarover |
|---|---|
| [STUDIO](STUDIO.md) | de werkbank: activiteiten, projectboom, diagrammotor |
| [EDITOR_BEWERKINGEN](EDITOR_BEWERKINGEN.md), [DIAGRAM_DROP_PASTE_LOGIC](DIAGRAM_DROP_PASTE_LOGIC.md) | bewerkingen op het canvas |
| [IDE](IDE.md), [IDE_IMPORT_EXPORT](IDE_IMPORT_EXPORT.md), [ide-diagram-positie-sync](ide-diagram-positie-sync.md) | modelbestanden, import en export |
| [TRANSFORMATIES](TRANSFORMATIES.md) | afbeeldingen tussen modeltalen |
| [PROFIELEN-EA-AANVULLING](PROFIELEN-EA-AANVULLING.md), [PROFIELEDITOR-GAP](PROFIELEDITOR-GAP.md) | modeltalen en de profiel-editor |
| [BIZZDESIGN](BIZZDESIGN.md) | import uit (en later export naar) Bizzdesign Enterprise Studio: het `.xma`-formaat, wat overkomt, het vervolg |
| [STUDIO-05-diagramcore-plan](STUDIO-05-diagramcore-plan.md), [STUDIO-05-gedragsdiagrammen](STUDIO-05-gedragsdiagrammen.md), [STUDIO-05-mim-verkenning](STUDIO-05-mim-verkenning.md), [STUDIO-05-verslag](STUDIO-05-verslag.md), [STUDIO-05-vormgeving-handover](STUDIO-05-vormgeving-handover.md), [STUDIO-05-iconen-ronde2-antwoord](STUDIO-05-iconen-ronde2-antwoord.md) | de opbouw van de diagrammotor (reeks STUDIO-05) |
| [FORMULIERDEFINITIES](FORMULIERDEFINITIES.md), [PUBLICATIE_TEMPLATES](PUBLICATIE_TEMPLATES.md) | formulieren, lijsten en weergaven |
| [inhoud-editor-handleiding](inhoud-editor-handleiding.md), [inhoud-editor-technisch](inhoud-editor-technisch.md) | registerinhoud bewerken |
| [AI_ASSISTENT](AI_ASSISTENT.md), [AI_PROXY_MODEL](AI_PROXY_MODEL.md) | AI-hulp in de werkbank |
| [DOCUMENTEN](DOCUMENTEN.md), [bestandenbeheer](bestandenbeheer.md) | documenten en bestanden |
| [RENDER_API](RENDER_API.md) | diagrammen als SVG voor andere toepassingen |

## Het register

| Document | Waarover |
|---|---|
| [ONTWERP_DATA_PATTERN](ONTWERP_DATA_PATTERN.md) | het opslagpatroon: hub + `_Data` |
| [registratie-patronen](registratie-patronen.md) | registreren, corrigeren, ongedaan maken |
| [materiele_tijd](materiele_tijd.md) | de materiële tijdas |
| [Referentielijsten](Referentielijsten.md) | referentielijsten en hun items |
| [afgeleide-velden](afgeleide-velden.md), [CEL-evaluatie-js](CEL-evaluatie-js.md) | afgeleide velden en CEL-expressies |
| [validatie](validatie.md), [KOLOMTYPEN](KOLOMTYPEN.md), [INDEXEN](INDEXEN.md) | validatie, kolomtypen en indexen |
| [versiebeheer](versiebeheer.md), [v3_1_runtime](v3_1_runtime.md) | versies van het model en het V3-formaat |
| [ontwerp-annotatie-betwijfeling](ontwerp-annotatie-betwijfeling.md) | ontwerp voor annotaties en betwijfeling |
| [overerving-analyse](overerving-analyse.md), [vergelijking_plat_vs_gescheiden_patroon](vergelijking_plat_vs_gescheiden_patroon.md) | analyses bij het gegevensmodel |

## API's

| Document | Waarover |
|---|---|
| [API_REFERENCE](API_REFERENCE.md) | alle endpoints en parameters |
| [REST_CRUD](REST_CRUD.md) | de REST-bewerkingen |
| [GRAPHQL](GRAPHQL.md), [dynamische-graphql-laag](dynamische-graphql-laag.md), [graphql-enum-handling](graphql-enum-handling.md), [trusted-documents](trusted-documents.md) | GraphQL |
| [OPENAPI](OPENAPI.md), [API-standaarden-analyse](API-standaarden-analyse.md) | OpenAPI 3.1 en de API-standaarden |

## Toegang

| Document | Waarover |
|---|---|
| [TOEGANGSSPRAAK](TOEGANGSSPRAAK.md), [toegangsspraak-teaser](toegangsspraak-teaser.md) | toegangsregels in gecontroleerd Nederlands |
| [autoriseren](autoriseren.md), [AUTH_DEVELOPER_GUIDE](AUTH_DEVELOPER_GUIDE.md) | inloggen, rollen en tokens |
| [autorisatie-ODRL/](autorisatie-ODRL/) | achtergrond bij ODRL |

## Bouwen en testen

| Document | Waarover |
|---|---|
| [CODEGEN](CODEGEN.md), [codegen_analyse_roundtrip](codegen_analyse_roundtrip.md), [roundtrip-engineering](roundtrip-engineering.md) | van model naar Go-code en terug |
| [DEVLOOP](DEVLOOP.md) | publiceren, rebuilden en herstellen |
| [schemadiff](schemadiff.md) | verschillen tussen schemaversies |
| [REGRESSIETEST](REGRESSIETEST.md), [TESTSUITE_VERKENNING](TESTSUITE_VERKENNING.md) | de regressiesuite van de backend |
| [UML_EDITOR_INTEGRATIE](UML_EDITOR_INTEGRATIE.md), [REACT_XFLOW_CONCURRENCY](REACT_XFLOW_CONCURRENCY.md), [frontend-viz-design](frontend-viz-design.md) | opbouw van de frontend |
| [STUDIO-code-review-2026-06-30](STUDIO-code-review-2026-06-30.md) | code review van de Studio |

## Uitrollen en beheren

| Document | Waarover |
|---|---|
| [docker](docker.md), [DOCKER_RELEASE](DOCKER_RELEASE.md) | images en compose-bestanden |
| [INSTALLATIE](INSTALLATIE.md) | zelf installeren op een eigen server: de korte handleiding voor een beheerder |
| [VPS_DEPLOYMENT](VPS_DEPLOYMENT.md), [HTTPS_SETUP](HTTPS_SETUP.md), [TRUENAS_DEPLOYMENT](TRUENAS_DEPLOYMENT.md) | uitrol op een server |
| [`../RELEASE.md`](../RELEASE.md) | een versie uitbrengen, met de release-notities |

## Plannen, ontwerpen en verkenningen

| Map of document | Waarover |
|---|---|
| [plans/](plans/) | plannen en ontwerpen per onderwerp, op datum |
| [ontwerpgedachten/](ontwerpgedachten/) | beschouwingen, waaronder de ontwerpdocumenten van de procesmotor |
| [MIM_VERGELIJKING](MIM_VERGELIJKING.md), [MOF_VERGELIJKING](MOF_VERGELIJKING.md), [RAWUML](RAWUML.md), [ASOC](ASOC.md), [ASOC-edge-labels](ASOC-edge-labels.md), [CMMN-in-het-kort](CMMN-in-het-kort.md) | modeltalen vergeleken en toegelicht |
| [bitemporele-registers-vergelijking-v0.1](bitemporele-registers-vergelijking-v0.1.md), [common-ground-analyse-meertaligheid-tijdreizen](common-ground-analyse-meertaligheid-tijdreizen.md) | vergelijkingen met andere registers en Common Ground |
| [BRP-informatiemodel-UML](BRP-informatiemodel-UML.md), [demo-model-np-loc-org-geo](demo-model-np-loc-org-geo.md), [imprint-contentmodel-v3](imprint-contentmodel-v3.md) | voorbeeldmodellen |
| [3D_UNIVERSUM](3D_UNIVERSUM.md), [mermaid-smoke-test](mermaid-smoke-test.md), [STUDIO ideas](STUDIO%20ideas.md), [BACKLOG_UITVOERING_INCREMENTEN](BACKLOG_UITVOERING_INCREMENTEN.md) | losse verkenningen en ideeën |

## Voorbeelden en materiaal

| Map | Inhoud |
|---|---|
| [demo-project/](demo-project/) | het demo-project (gemeente Waterstede) |
| [demo-rijksict/](demo-rijksict/) | voorbeelddomein voor dashboards: grote ICT-activiteiten van het Rijk (open data), met laadscript |
| [open-gegevenslaag/](open-gegevenslaag/) | het informatiemodel van de Open Gegevenslaag (Maykin) als UML-klassediagram (puur UML), gebouwd uit hun draw.io |
| [../tools/repo-modeller/](../tools/repo-modeller/README.md) | de repo modeller: leidt uit een repo een Omnium-project af (API, structuur, uitrol), met bron per element. Plan: `plans/2026-12-06 Repo modeller …` |
| [voorbeelden/](voorbeelden/) (met `demos/` en `modellen/`), [Model files (V3)/](Model%20files%20(V3)/), [exports/](exports/), [uml/](uml/), [metamodel/](metamodel/), [OAS/](OAS/) | voorbeeldmodellen en uitvoer |
| [transformaties-records/](transformaties-records/) | vastgelegde transformaties |
| [CG PF/](CG%20PF/) | materiaal voor het Common Ground-portfolio |
| [presentaties/](presentaties/) | presentaties |
| [extern/](extern/) | documenten van derden |
| [img/](img/), [html/](html/) | afbeeldingen en losse pagina's bij de documentatie |

## Werkjournaal en archief

| Map | Inhoud |
|---|---|
| [ai-chats/](ai-chats/README.md) | transcripten en samenvattingen van AI-sessies waarin ontwerpkeuzes zijn gemaakt; zie ook [copilot-chat-sync](copilot-chat-sync.md) |
| [archief/](archief/) | afgesloten documenten, waaronder de README van vóór december 2026 |
| [backups/](backups/), [migraties/](migraties/) | reservekopieën en migratienotities |
