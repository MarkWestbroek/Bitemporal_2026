# Architectuur van Omnium — als Omnium-project

Datum: 2026-10-18 · Gemaakt door Claude (sessie PROJECT) op verzoek van Mark: "de architectuur
in onze eigen tool, zodat we via het model communiceren".

Het project **Omnium architectuur** beschrijft Omnium in Omnium, op drie niveaus, uitgaande van
de documentatie (`.github/copilot-instructions.md`, `docs/OMNIUM_WALKTHROUGH.md`, `docs/STUDIO.md`,
`docs/TRANSFORMATIES.md`, `docs/API_REFERENCE.md`, de plannen onder `docs/plans/` en
`docs/diagrammen/architectuur-overzicht.md`):

| Map | Taal | Inhoud |
|---|---|---|
| **1 Capabilities** | ArchiMate | *Capabilities van Omnium*: veertien capabilities rond de waardestroom "van model naar werkend register"; *Capabilities gerealiseerd door componenten*: de realisatierelaties naar de applicatiecomponenten |
| **2 Componenten** | ArchiMate | *Applicatiecomponenten en interfaces*: Studio (met motor, profielen, transformaties, EA-lezer, sync-client, assistent, Toegangsspraak), Go-API (MetaRegistry, engine, validatie, dynql, projecten/SSE, auth, PEP, PDP, notificaties, AI-proxy, meldingen), render-svc, MCP-server, de interfaces (REST, GraphQL, SSE, OpenAPI, render, MCP, webhook), services, data-objecten en de externe systemen; *Technologie en uitrol (VPS)*: Caddy, Docker, de drie images, Postgres, MinIO, OpenFTV, pf-instantie, Docker Hub, GitHub, NAS |
| **3 Use cases** | Use case | vier diagrammen: modelleren/transformeren/importeren, registreren/lezen/genereren, samenwerken/AI-hulp, toegang/notificeren/renderen/beheer — met de actoren modelleur, ontwerper, bouwer, registrator, lezer, collega, beheerder, AI-assistent, Imprint, Sparx EA, webhook-afnemer, melder |
| **Uitwerkingen** (onder de use cases) | Activity, Sequence | twintig use case-realisaties, elk als diagram onder zijn use case: registreren (activity + sequence), lezen op t, codegen/rebuild, projectsync (operatie A→B, snapshot/compactie, herverbinden, sturen/ophalen, werkruimte), transformatie (sequence + roundtrip), EA-import, render-API, inloggen/PEP→PDP, toegangsbeleid, notificatie, AI via MCP, release en uitrol; **07-11:** drie sequence-scenario's onder *Bevraag het register via GraphQL* voor de toegangsbeslissing op de verzoekzijde — alles definitief (herschrijven vóór de query), voorwaardelijk pad (vangnet per record, later residu naar SQL) en geweigerd vóór de query (403); plan `16-uitwerking-toegang-verzoekzijde.json` (punten gezet 08-11 door ARCHITECTUUR). De oudere *Lezen op formeel tijdstip t (met PEP en PDP)* toont nog de volgorde van fase 1b (eerst lezen, dan snoeien) |

## Bestanden

- `adr/` — de architectuurbeslissingen (ADR's), één per bestand; eerst als document, later
  mogelijk als model in een ADR-profiel (BACKLOG ADR-1). Eerste reeks: de centrale projecten (21–23-11).

- **Op app.omnium-ide.nl** staat het project (eigenaar `claude`, id `a2e7a101-…`; Mark heeft
  schrijfrecht). Dáár wordt het bijgehouden: Studio → *Project → Van server ophalen…*.
- `omnium-architectuur.studio-project.json` — export van de stand op app (werkbestand
  `studio-project` v3), als back-up en voor een andere instantie: *Project → Importeer project…*.
- `plannen/` — de plannen waarmee het model is gemaakt (`model_wijzigen`-JSON, plus
  `04-realisatie-ops.mjs` voor de view over twee mappen) en `plannen/layout/` met de
  opstellingsplannen van de tweede ronde; het model zelf is de bron. Wijzigingen gaan via de Studio of via de MCP-tool
  `model_wijzigen` (eerst voorstel, dan toepassen).

## Hoe het gemaakt is

Met `tools/omnium-mcp/arch-driver.mjs`: dezelfde `model_wijzigen`-weg als de MCP-server
(plan → controle tegen de modeltalen → operaties → `POST …/ops`), maar met een cookie-login of
een API-token, op een lokale API met een eigen database. Daardoor is het model opgebouwd uit
operaties; op app is het met het token van gebruiker `claude` gezet (variabele
`OMNIUM_TOKEN_CLAUDE`, alleen op Marks pc).

```
node tools/omnium-mcp/arch-driver.mjs <basis> <gebruiker> <wachtwoord-env|token-env> maak "Naam"
node tools/omnium-mcp/arch-driver.mjs <basis> <gebruiker> <env> plan "Naam" "<map>" plan.json toepassen
node tools/omnium-mcp/arch-driver.mjs <basis> <gebruiker> <env> bekijk|boom|export …
```

## Opstelling (leesbaarheid)

Na de eerste bouw (18-10) stonden de diagrammen te breed of te hoog. Tweede ronde, met de
auto-layout op de M3-LayoutStijl en de `posities` van `model_wijzigen` (`plannen/layout/`):

- **Activity**: layout `leesvolgorde-tb` van het profiel (verticaal, zoals de standaard voor AD's):
  360–560 breed, 1200–1900 hoog.
- **Sequence**: het profiel heeft geen layoutstijl; de levenslijnen staan via `posities` op één rij
  (260 px uit elkaar). **Let op (08-11):** de hoogte van een bericht komt uit zijn zend- en
  ontvangpunt (`punt`-elementen met `data.randVan = <levenslijn>`, kind-nodes van de levenslijn
  met een relatieve y; de activaties worden daaruit afgeleid). Sinds 06-11 (2c0b2393,
  `sequence/plaatsUitPlan.js` via de profiel-nazorg in `studio/assistent/wijziging.js`) zet
  `model_wijzigen` die punten zelf, in planvolgorde; een MCP-proces dat oudere code draait doet dat
  niet, en dan hangen alle berichten bovenaan zonder activaties (de drie GraphQL-diagrammen van
  GQL-ODRL-EXEC, 07-11): MCP herstarten vanaf een checkout met die commit. Los daarvan laat
  `controleerPlan` (assistentKern.js, stap 3) een tweede connector van hetzelfde type tussen
  hetzelfde paar vallen, ook een zelf-bericht (BACKLOG AI-3). Herstel achteraf als rechtstreekse
  ops: per bericht i in de bedoelde volgorde `<bericht>_zend`/`_ontvang` als punt, bericht
  source/target naar die punten, diagram-nodes `{x: 1, y: 84 + 50·i}` (`patchElementen` +
  `patchDiagrammen`); zo staan ook de diagrammen van 18-10 op app.
- **ArchiMate**: de profiel-layout `lagen-tb` zette op 18-10 alles wat applicatielaag is op één
  rij (8360 breed); de twee totaalkaarten staan daarom in een raster per categorie via `posities`
  (`raster_*.json`): 1160–1910 breed, 460–720 hoog. Sinds de lagen-layout afhankelijkheden binnen
  een laag volgt, rijen afbreekt op zes en een grouping om zijn leden legt (OMNIUM-UI, main
  ec5ab7e0 en fd6f6db8), staan **acht van de negen views in "2 Componenten"** met `lagen-tb`
  (23-10, plan `layout/lagen_acht_views.json`, akkoord Mark): kruisingen Hoofdcomponenten 13 → 1,
  Functioneel toegang 15 → 2, registreren 6 → 1, samenwerken 4 → 2, Uitrol app 4 → 1, Uitrol pf en
  VPS 1 → 0, Gebruik (runtime) 1 → 0; maten 360–1258 breed, 350–1030 hoog. *Functioneel:
  modelleren* is bewust niet opnieuw opgesteld (0 → 1 kruising). Open bij OMNIUM-UI: lange lijnen
  over meer lagen lopen soms door een element.
- **Use case**: de automatische opstelling van de bouw was al goed (600–900 × 600–770).

Maten zijn de omhullende van de nodes; lijnen en berichten komen daar nog bij. Verder fijnslijpen
kan in de Studio, of met `posities` (`naast`/`kant`) via MCP.

## Deelbeelden en doorklikken (20-10)

Mark: te veel elementen op één plaat, en diagrammen horen niet onder elementen (in EA en Archi
is dat de uitzondering voor gedrag: use case-realisatie, subproces; statische views staan los).
Daarom views in "2 Componenten", met dezelfde elementen op meer views, naast de twee totaalkaarten:

- **Technologie naar doel** (plan `13-technologie-doel.json`): *Gebruik (runtime) van een instantie*
  (gebruiker → browser → internet → HTTPS/Caddy → instantie, met groupings Frontend en Backend),
  *Uitrol app.omnium-ide.nl (images van Docker Hub)* en *Uitrol pf.common-ground-lab.nl (bouwt uit
  bron)* (beheerder/ontwikkelaar, GitHub, Docker Hub, update.sh/pf.sh, NAS), *Instanties op de VPS*.
  Uitrollen en gebruiken zijn verschillende actoren, dus verschillende views.
- **Applicatielaag in lagen van grofheid** (plan `14-applicatie-grofheid.json`):
  *Hoofdcomponenten en interfaces* (Studio, Go-API, render-svc, MCP-server met hun interfaces,
  services en de externe systemen; geen compositie) en vier functionele views langs de
  use case-gebieden (modelleren/transformeren/importeren, registreren/lezen/genereren,
  samenwerken/AI-hulp, toegang/notificeren/renderen/meldingen) met daarin de compositie.
- Niets wordt verborgen (Mark: alleen als het heel duidelijk is). Een *grouping* is een
  ArchiMate-element dat andere elementen samenneemt (hier FE en BE), via aggregatie.
- Navigatie via **verwijst naar** op het element (EA-composite, OMNIUM-UI 20-10, main 328e44be):
  Studio en Go-API → *Hoofdcomponenten en interfaces*, elke capability → *Capabilities
  gerealiseerd door componenten* (plannen 12 en 15). De view-reference op het canvas (Archi-stijl)
  volgt via M3-MOF.

## Aanvullen per onderwerp

Het model is een startpunt uit de documentatie; de sessies die een onderwerp het best kennen
kunnen het aanvullen via MCP (`project_bekijken`, `model_wijzigen`):

| Onderwerp | Waar in het model | Wie |
|---|---|---|
| Transformaties (lezers, regelsets, schrijvers per notatie) | 2 Componenten; uitwerking *Importeer een model* | TRANSFORMATIES |
| M3 / metametamodel, profielen, EA-metametamodel | 2 Componenten (motor, profielen); eventueel een eigen map *M3* | M3-MOF |
| Canvas, projectboom, dialogen | 2 Componenten (Studio); use cases *Modelleren* | OMNIUM-UI |
| Registratie-engine, hub + _Data, tijdreizen, afgeleide relaties | uitwerkingen *Voer een registratie op* en *Lees een entiteit op t* | BACKEND-GEN |
| Toegang (PAP, PDP, PEP, beleidsregister) | 2 Componenten; uitwerkingen *Log in* en *Stel toegangsbeleid op* | Toegang-sessie |
| Projectsync, SSE, compactie, werkruimte | uitwerkingen onder *Werk live samen* | PROJECT (deze sessie) |
| AI-hulp, MCP, meldingen | 2 Componenten; uitwerking *Wijzig een model van buiten via MCP* | AI-hulp-sessie |
| EA-import | uitwerking *Importeer een Sparx EA-pakket* | EA-sessie |

Conventies: use cases als werkwoordzin vanuit de actor; een use case-realisatie hangt als
diagram **onder** de use case (uitwerking); levenslijnen heten naar het component; ArchiMate-
elementen één keer in het model, op meerdere views.
