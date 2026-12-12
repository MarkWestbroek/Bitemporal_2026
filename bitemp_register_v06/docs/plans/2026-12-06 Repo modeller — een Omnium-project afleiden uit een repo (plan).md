# Repo modeller — een Omnium-project afleiden uit een repo (plan)

**Datum:** 06-12-2026 · **Sessie:** CG-DV (Claude) · **Vraag Mark (06-12):** een module die een repo
uitleest, er structuur en architectuur uit afleidt en die in Omnium uittekent. Deels deterministisch,
deels met AI. Proefobject: [maykinmedia/open-organisatie](https://github.com/maykinmedia/open-organisatie).

**Besluiten Mark (06-12):** naam *repo modeller*; ERD uitbreiden; uitvoeren van de image mag later,
in een afgesloten netwerk; resultaat op app, door Mark te bewerken; DeepSeek-sleutel uit de `.env`
op de VPS.

**Status (06-12, avond):** fase 0, 1 en het grootste deel van fase 2 gebouwd (branch
`feat/repo-modeller`, `tools/repo-modeller/`, nog niet gecommit). Het project *open-organisatie (uit de
repo)* staat op app (`9805e920-…-e2ae1fe06399`, eigenaar `claude`, Mark schrijft): API, overzicht,
externe pakketten, apps, mechanismen en logisch gegevensmodel. Open: realisaties als sequence (map 5),
database uit de migraties met de ERD-uitbreiding (fase 3), de AI-stappen (fase 4) en de vergelijking
(fase 5). Vervolg op [`docs/open-gegevenslaag/`](../open-gegevenslaag/README.md),
waar één draw.io-plaat met de hand naar UML is omgezet.

## 1. Aanleiding

Veel open source componenten in het Common Ground-landschap hebben weinig documentatie. Wat er
meestal wel is: een `openapi.yaml`, een korte beschrijving, een Docker-image, soms een Helm-chart.
En de code. Uit de code is de structuur af te leiden, alleen doet niemand dat.

De repo modeller maakt van een repo een **Omnium-project** met een vaste indeling: API, interne
structuur, use cases, een paar uitgewerkte realisaties, de mechanismen die overal doorheen lopen,
de database en een logisch gegevensmodel. Elk element zegt waar het vandaan komt.

## 2. Uitgangspunten

1. **Feiten eerst, AI erna.** Alles wat uit bestanden te lezen is, leest een programma. De AI krijgt
   die feiten als invoer en mag alleen doen waar een programma niet bij kan: tekst lezen, groeperen,
   namen geven, samenvatten.
2. **De AI verzint geen elementen.** Een AI-stap levert JSON die naar feiten verwijst (met hun id).
   Verwijst hij naar iets wat niet bestaat, dan valt die uitspraak af en staat dat in het rapport.
   Zo is een goedkoop model bruikbaar: het hoeft de code niet te kennen, alleen de feiten te ordenen.
3. **Herkomst op elk element.** Bestand en regel, en of het *vast* (uitgelezen) of *afgeleid* (AI) is.
   Een lezer moet kunnen zien wat hij kan vertrouwen.
4. **De code van de repo wordt niet uitgevoerd.** Alleen gelezen. Geen `pip install`, geen
   `manage.py`. Een repo van een ander is onvertrouwde invoer, ook de documentatie (zie §8).
5. **Opnieuw draaien geeft een delta.** Vaste id's per feit, zodat een tweede run op een nieuwere
   commit een voorstel met verschillen geeft en handwerk in het project blijft staan.
6. **Geen motorwerk.** De repo modeller bouwt met bestaande profielen (M2) en zet plannen door dezelfde
   toets als `model_wijzigen`. Waar een taal tekortschiet, is dat een M2-wijziging (§6).

## 3. Vorm: een pijplijn in vier lagen

```
repo (git, op een commit)
  │  1. LEZERS            deterministisch, per soort bestand en per framework
  ▼
feiten.json               knopen en verbanden, elk met bron (bestand:regel)
  │  2. AI-STAPPEN        begrensd: vaste invoer, JSON-uitvoer, getoetst tegen de feiten
  ▼
bevindingen.json          use cases, groepering, omschrijvingen, elk met verwijzingen
  │  3. BOUWERS           feiten + bevindingen → plannen per profiel (zoals bouw.mjs)
  ▼
<naam>.studio-project.json  +  rapport.md
  │  4. PLAATSEN          naar een server (naar-server.mjs), of als voorstel bij een bestaand project
```

**Waar het leeft.** De kern is een hulpprogramma in Node: `tools/repo-modeller/`, naast
`tools/omnium-mcp/`, waarvan het `model.mjs` hergebruikt (plan → toets → operaties), net als
`docs/open-gegevenslaag/bouw.mjs`.

**Is het een activiteit?** Deels. Het uitlezen heeft een bestandssysteem, git en een parser nodig;
dat kan de browser niet. Dus: de kern is het hulpprogramma, en de Studio-activiteit komt daarna als
**bediening** ervan (repo kiezen, run starten, bevindingen beoordelen, overnemen). De activiteit
praat dan met een dienst op de server die de kern draait. Eerst de kern werkend krijgen op de
commandoregel; de activiteit is fase 7.

In termen van [TRANSFORMATIES](../TRANSFORMATIES.md): de lezers zijn *lezers* die een brongraaf
leveren, de bouwers zijn *toepassers*. Waar een afbeelding eenvoudig is (feit → element), kan ze
later een regelset in het profiel Transformatie worden. Dat is geen doel van de eerste versie.

### 3.1 Het feitenmodel

Eén graaf, onafhankelijk van programmeertaal:

| Knoop | Voorbeeld (open-organisatie) |
|---|---|
| `pakket` (eigen module) | `openorganisatie.organisatie`, `…organisatie.api.viewsets` |
| `afhankelijkheid` (extern) | `django ~= 5.2`, `open-api-framework[celery,…]`, `django-reversion` |
| `dienst` (runtime) | `web`, `celery`, `db` (postgres), `redis` uit `docker-compose.yml` |
| `api` + `operatie` + `schema` | `organisatie-openapi.yaml`, `GET /medewerkers`, `Medewerker` |
| `route` | URL-patroon → handler |
| `handler` | `MedewerkerViewSet` met zijn basisklassen en instellingen |
| `gegevensklasse` | ORM-model `Medewerker` met velden en relaties |
| `tabel`, `kolom`, `index`, `constraint` | uit de migraties |
| `mechanisme` | "audit via django-reversion op `MedewerkerViewSet`" |
| `document` | `docs/manual/scim.rst`, met koppen en tekst |

Verbanden: `importeert`, `gebruikt`, `erftVan`, `bedient` (route → handler), `leest/schrijft`
(handler → gegevensklasse), `opgeslagenIn` (gegevensklasse → tabel), `serialiseert` (serializer →
gegevensklasse en → schema). Elke knoop en elk verband draagt `bron: {bestand, regel}`.

### 3.2 De lezers

Twee soorten. **Algemene lezers** werken op elke repo. **Herkenners** kennen één framework.

| Lezer | Leest | Levert |
|---|---|---|
| inventaris | bestandsboom, talen, omvang, licentie, commit | de kop van het rapport |
| OAS | `*openapi*.yaml/json` | `api`, `operatie`, `schema` (via de bestaande `oas31`-adapter) |
| afhankelijkheden | `requirements/*.in`/`.txt`, `pyproject.toml`, `package.json`, `go.mod`, `pom.xml` | `afhankelijkheid`, direct of transitief |
| uitrol | `Dockerfile`, `docker-compose.yml`, Helm-chart, `.github/workflows` | `dienst`, poorten, omgevingsvariabelen, images |
| documentatie | `README*`, `docs/**` (`.md`, `.rst`) | `document` met koppen; geen uitleg, alleen structuur |
| importgraaf | de broncode, per taal | `pakket` en `importeert` |
| **herkenner Django/DRF** | settings, `urls.py`, viewsets, serializers, modellen, migraties | `route`, `handler`, `gegevensklasse`, `tabel`, `index`, ketens |
| herkenner mechanismen | een catalogus van kenmerken (§5) | `mechanisme` met de plekken waar het werkt |

**Parser.** Voorstel: **tree-sitter** (WASM) in Node. Eén looptijd voor alle talen, geen Python
nodig, en de volgende herkenner (Spring/Kotlin voor GZAC, Go) gebruikt dezelfde basis. Het
alternatief is de `ast`-module van Python voor Python-repo's: eenvoudiger en preciezer voor Django,
maar een tweede looptijd en geen hulp bij andere talen. Te beslissen in fase 2, met een korte proef.

**De grens van statisch lezen.** Veel gedrag in deze repo's komt uit bibliotheken:
`open-api-framework`, `vng_api_common`, `notifications_api_common`. `MedewerkerViewSet` erft van
`RevisionMixin` en `NotificationViewSetMixin`; wat die doen staat niet in de repo. Twee maatregelen:

- De bron van de directe afhankelijkheden **ophalen en uitpakken zonder te installeren** (sdist of
  wheel van PyPI, alleen lezen). Dan is de erfketen te volgen tot in de bibliotheek.
- Een **catalogus** van bekende bouwstenen (§5): "`RevisionMixin` = audit". Wat de catalogus niet
  kent, komt als *onbekende basisklasse* in het rapport en gaat als vraag naar de AI.

**Uitvoeren als optie, later.** De gepubliceerde image starten met een lege Postgres in een
afgesloten netwerk en het schema uitlezen (`pg_dump --schema-only`) geeft de database exact,
inclusief indexen. Dat is de betrouwbaarste bron, maar het voert code van een ander uit en vraagt
Docker. Daarom een aparte, uitdrukkelijke stand en niet de standaard. De statische weg (migraties
lezen) blijft de basis.

## 4. Wat het project bevat

| Map | Inhoud | Profiel | Hoe |
|---|---|---|---|
| 1 Overzicht | de component in zijn omgeving: API's, diensten, externe systemen | ArchiMate | vast; omschrijving door AI |
| 2 API | per OAS-document de paden, operaties en schema's | OAS 3.1 (`oas31`) | **vast** (bestaande adapter) |
| 3 Structuur | applicatiecomponenten (apps, modules), hun afhankelijkheden, externe pakketten; technologielaag (web, worker, database, cache) | ArchiMate | vast: importgraaf, manifests, compose. AI: lagen benoemen, modules tot functies groeperen |
| 4 Use cases | actoren en use cases, met doel en hoofdscenario | Use case | **AI**, op documentatie + operaties + testnamen; elke use case verwijst naar zijn operaties |
| 5 Realisaties | drie tot vijf ketens uitgetekend: aanroep → middleware → handler → serializer/validatie → dienstlaag → ORM → database, met neveneffecten | Sequence | keten **vast**; keuze en naam door AI |
| 6 Mechanismen | validatie, autorisatie, caching, audit, notificaties, logging, … en waar ze aangrijpen | ArchiMate (+ tabel in het rapport) | vast via de catalogus; AI voor wat onbekend is |
| 7 Database | tabellen, kolommen, sleutels, indexen, constraints | ERD (uitgebreid, §6) | **vast** uit de migraties |
| 8 Logisch gegevensmodel | klassen, attributen, relaties, zonder techniek | Puur UML | vast: ORM-model + OAS-schema samengevoegd. AI: definities, technische velden eruit |
| Kruisverbanden | operatie ↔ use case, schema ↔ klasse ↔ tabel, handler ↔ component | koppelingen-matrix | vast |

De **kruisverbanden** zijn wat dit meer maakt dan acht losse plaatjes: van een use case naar de
operaties, de handler, de klasse en de tabel. De schakel serializer → model (`Meta.model`) en
serializer → schema is in de code te lezen, dus die verbanden zijn vast.

**Realisaties kiezen.** Een programma rangschikt de operaties op hoeveel eigen code ze raken buiten
het standaardpad. In open-organisatie komt `Functie` dan bovenaan (`api/service.py`: geldigheid met
`DateRange`, overlap-controle). De AI kiest uit de bovenste tien een leesactie, een schrijfactie en
de afwijkendste, en geeft ze een naam. De pijlen in het diagram komen uit de feiten.

**Het logisch gegevensmodel is puur UML**, geen canoniek model: het beschrijft wat er is, Omnium
genereert er niets uit. Een canonieke variant (om het register na te bouwen) is een latere,
aparte afbeelding.

## 5. Catalogus van mechanismen

Een lijst regels: *kenmerk in de code → mechanisme*. Begin met wat in open-organisatie zit:

| Kenmerk | Mechanisme |
|---|---|
| `authentication_classes`, `permission_classes` op een viewset; middleware `SCIMTokenAuthMiddleware` | authenticatie, autorisatie |
| `validators.py`, `serializers.ValidationError`, `validate_*` | validatie |
| `filterset_class` (django-filter) | filteren |
| `DEFAULT_PAGINATION_CLASS` | pagineren |
| `RevisionMixin` (django-reversion) | audit / versiehistorie |
| `NotificationViewSetMixin` + `kanalen.py` | notificaties (Open Notificaties) |
| `transaction.atomic` | transactiegrens |
| `CACHES`, `django-redis`, `cache_page` | caching |
| `celery.py`, `@shared_task` | asynchrone taken |
| `structlog`, OpenTelemetry-tellers (`metrics.py`), `sentry-sdk`, `elastic-apm` | logging, metrieken, foutbewaking |
| `django-axes`, `maykin-2fa`, `mozilla-django-oidc-db` | aanmeldbeveiliging, 2FA, OIDC |
| `ProblemJSONRenderer` | foutformaat (problem+json) |

De catalogus is een gegevensbestand (`catalogus/django.json`), geen code. Elke nieuwe repo vult hem
aan; de Maykin-componenten delen bijna alles. De AI mag een **voorstel** doen voor een nieuwe regel
bij een onbekende basisklasse of decorator; een mens neemt hem op.

## 6. Wat in de talen ontbreekt (M2)

- **ERD kent geen index en geen constraint.** Het profiel `erd` heeft entiteit, kolom, sleutel,
  relatie, subtype en domein. Voorstel: `erd` uitbreiden met een compartiment *indexen* (naam,
  kolommen, uniek, soort) en *constraints* (check, uniek over meer kolommen), en `domein` ook als
  schema laten gelden. Dat is kleiner dan een nieuw profiel "fysiek datamodel", en bestaande
  ERD-modellen blijven geldig.
- **Een DDL-lezer** (PostgreSQL-DDL → `erd`) ernaast. Die is ook los bruikbaar: elk schema-dump
  wordt dan een diagram. De repo modeller maakt van de migraties dezelfde tussenvorm.
- **Herkomst en zekerheid.** In de eerste versie in de beschrijving van het element (`bron:` en
  `afleiding: vast|AI`). Nagaan of het plan *Marks — markeringen op het model* (18-11) hiervoor
  past; dan kan de Studio AI-afleidingen zichtbaar maken en filteren.
- **Kleur en maat in een plan.** `model_wijzigen` neemt die niet mee; bij de Open Gegevenslaag is
  dat met een nawerk-stap opgelost. Voor de repo modeller dezelfde weg; in het plan opnemen is netter
  maar hoort bij de assistent, niet bij dit werk.

## 7. De AI-stappen

Eerst **begrensde stappen**, geen vrij rondlopende agent. Elke stap: een vaste opdracht, invoer die
het programma samenstelt (feiten en tekstfragmenten), een JSON-schema voor het antwoord, en een
toets erna.

| Stap | Invoer | Uitvoer | Toets |
|---|---|---|---|
| A. Wat is dit? | README, documentatiekoppen, inventaris | omschrijving, doelgroep, omgeving (externe systemen) | elk extern systeem moet in een feit of een tekstfragment voorkomen |
| B. Use cases | documentatie, operaties (samenvatting uit OAS), testnamen | actoren, use cases, hoofdscenario, operaties per use case | genoemde operaties bestaan; elke operatie is ergens ondergebracht of staat als "niet toegewezen" |
| C. Structuur abstraheren | pakketten met omvang en importgraaf | groepering in lagen en applicatiefuncties | elk pakket precies één keer ingedeeld |
| D. Realisaties kiezen | de tien hoogst gerangschikte ketens | keuze met naam en reden | keuze komt uit de aangeboden lijst |
| E. Logisch model | samengevoegde klassen met velden | definitie per klasse, technische velden gemarkeerd | geen nieuwe klassen of velden |
| F. Onbekende bouwstenen | basisklasse of decorator met broncode uit de uitgepakte bibliotheek | voorstel voor een catalogusregel | wordt nooit vanzelf overgenomen |

Wat de toets afkeurt gaat één keer terug met de fout erbij; daarna komt het als open punt in het
rapport.

**Daarna, als het nodig blijkt: een agent met leesgereedschap** (`zoek`, `lees_bestand`,
`feiten_opvragen`), voor vragen die een begrensde stap niet kan beantwoorden, zoals "wat gebeurt er
precies bij het beëindigen van een functie?". Alleen lezen; schrijven naar het model gaat altijd via
een plan door de toets.

**Diensten.** Eén dunne aanroeplaag met drie vormen: DeepSeek en elke andere OpenAI-compatibele
dienst (`chat/completions`, zoals `vraagAi.js` en de proxy al doen), en Claude via de eigen Messages
API (voor gestructureerde uitvoer). Een Nederlands of Europees model (Vlam.ai, als de sleutel
verlengd kan worden) past in de eerste vorm als het dat formaat spreekt; dat is na te gaan zodra er
toegang is. Sleutels uit de omgeving, nooit in het project of het rapport.

**Kosten beperken** zit in het ontwerp: de AI krijgt feiten en uitgekozen fragmenten, niet de repo.
Voor open-organisatie (386 bestanden) gaat het per stap om enkele duizenden tot tienduizenden
tokens.

## 8. Veiligheid

- **Tekst uit de repo is invoer, geen opdracht.** Een README kan zinnen bevatten die een model
  proberen te sturen. De AI-stappen hebben geen gereedschap dat iets wijzigt, en hun uitvoer komt
  alleen via schema en feitentoets in het model. Een agent (later) krijgt alleen leesgereedschap
  binnen de map van de repo.
- **Niets uitvoeren** uit de repo of uit uitgepakte afhankelijkheden, behalve in de uitdrukkelijke
  stand van §3.2, en dan in een afgesloten netwerk.
- **Openbare repo's** mogen naar een externe AI-dienst. Bij een besloten repo eerst vragen: dan gaat
  code van een ander naar DeepSeek of een andere dienst.

## 9. Proef: open-organisatie

Stand 25-11-2026 (`5d9ec86`): 386 bestanden, Django 5.2 met DRF via `open-api-framework`. Twee
API's (`identiteit-openapi.yaml`, 360 regels; `organisatie-openapi.yaml`, 2818 regels). Eigen apps:
`accounts`, `utils`, `organisatie`, `identiteit`. Zeven migraties. Diensten in de compose: `web`,
`web-init`, `celery`, `db` (Postgres), `redis`. Documentatie in Sphinx (`docs/`), met een handleiding
(`manual/`: SCIM, API-autorisaties, mapping) en een plaat van het informatiemodel. Een Helm-chart
staat niet in de repo zelf.

Klein in gegevens, maar bijna alle mechanismen uit §5 komen voor. Daarmee is het een goede eerste
toets.

**Geslaagd als:**

1. het project opent in de Studio en alle acht mappen gevuld zijn;
2. de database-map gelijk is aan het schema dat de migraties opleveren (te controleren tegen een
   echte dump, eenmalig met de hand);
3. het logisch gegevensmodel de plaat in hun documentatie dekt (klassen en relaties);
4. elke operatie uit de OAS in een use case zit of als niet-toegewezen in het rapport staat;
5. het rapport per map zegt hoeveel vast is en hoeveel afgeleid.

**Tweede proef** daarna op een verwante repo (open-klant of objects-api): dezelfde herkenner en
catalogus, dus die moet met weinig aanvulling werken. Pas dan een andere stapel (GZAC:
Kotlin/Spring), wat een nieuwe herkenner vraagt en laat zien of het feitenmodel taalonafhankelijk is.

## 10. Modellen vergelijken

Zelfde feiten, zelfde opdrachten, zelfde toets; alleen het model wisselt. Per stap (A–F) meten:

| Maat | Hoe |
|---|---|
| geldig | antwoord voldoet aan het schema, in één keer of na de herkansing |
| verzonnen verwijzingen | aantal uitspraken dat de feitentoets afkeurt |
| dekking | bv. aandeel operaties dat in een use case is ondergebracht |
| kwaliteit | Mark beoordeelt de use cases en de groepering blind (zonder te weten welk model) |
| kosten en tijd | tokens in en uit, prijs, doorlooptijd |

Kandidaten: DeepSeek (`deepseek-chat`), Claude (`claude-sonnet-5-5` en, als bovengrens,
`claude-fable-5-2`), en Vlam.ai als er toegang is. De deterministische lagen maken de vergelijking
eerlijk: de modellen krijgen exact hetzelfde te zien. Verwachting, te toetsen: stappen B en C zijn
het moeilijkst; A, D en E kan een goedkoop model aan.

## 11. Fasen

| Fase | Wat | Uitkomst |
|---|---|---|
| 0 | Skelet: commandoregel, feitenmodel, inventaris, rapport | `feiten.json` en `rapport.md` voor elke repo |
| 1 | Algemene lezers: OAS, afhankelijkheden, uitrol, documentatie; bouwers voor map 1–3 (zonder AI) | project met API en technologielaag |
| 2 | Herkenner Django/DRF + catalogus; bouwers voor 5, 6 en 8 (kaal). Proef tree-sitter tegen `ast` | ketens, mechanismen, klassen |
| 3 | M2: `erd` met indexen en constraints, DDL-lezer; bouwer voor map 7 | database-map |
| 4 | AI-stappen A–F met aanroeplaag en toets; bouwer voor map 4; omschrijvingen overal | volledig project open-organisatie, op app |
| 5 | Vergelijking van modellen (§10) | tabel in dit plan, keuze van het standaardmodel |
| 6 | Tweede repo; opnieuw draaien als delta | bewijs van hergebruik |
| 7 | Studio-activiteit en dienst op de server; agent met leesgereedschap | bediening in Omnium |

Fase 0–3 hebben geen AI-sleutel nodig en leveren al een bruikbaar project. Dat is ook de volgorde
van zekerheid: eerst alles wat vast is.

## 12. Besloten (Mark, 06-12)

1. **Naam:** repo modeller.
2. **ERD uitbreiden** met indexen en constraints; geen nieuw profiel.
3. **Uitvoeren mag**, als uitdrukkelijke optie, na fase 3 en in een afgesloten netwerk.
4. **Resultaat op app**, eigenaar `claude`, iedereen leest, Mark schrijft.
5. **DeepSeek-sleutel** uit de `.env` op de VPS (`AI_UPSTREAM_KEY` van pf); pas nodig in fase 4.

## 13. Wat fase 0 en 1 lieten zien

- De OAS-adapter van het profiel draait ongewijzigd in Node. Twee dingen moest de bouwer opvangen:
  id's zijn per document (twee documenten botsen) en relaties krijgen een volgnummer uit een
  doorlopende teller (een tweede run gaf andere id's). Beide opgelost in `bouwers/api.mjs`.
- Een compose-bestand zegt meer dan verwacht: uit de omgevingsvariabelen volgt welke dienst welke
  gebruikt, en waarvoor (`DB_HOST` → database, `CELERY_BROKER_URL` → broker).
- De standaardopstelling van een plan zet een container met twintig leden in één kolom. De bouwers
  zetten daarom zelf posities en maten (raster, rijen).
- Een Windows-checkout geeft CRLF; de lezers krijgen altijd LF.
- open-organisatie: 2 API's (40 operaties, 31 schema's), 13 diensten in drie compose-bestanden,
  24 directe runtime-pakketten en 190 die meekomen, 43 documenten. Geen Helm-chart in de repo.

## 14. Wat fase 2 liet zien

- **Parser: de `ast`-module van Python, niet tree-sitter.** Een hulpscript (`syntax/python_syntax.py`,
  alleen de standaardbibliotheek, `python -I`) geeft per bestand een samenvatting: klassen,
  basisklassen, attributen, methoden met aanroepen, imports, toekenningen. De herkenners werken op
  die samenvatting. Voor een andere taal levert een andere lezer (tree-sitter kan dan wel) dezelfde
  vorm. 180 bestanden van open-organisatie ontleden zonder fout.
- **De keten is deterministisch te volgen.** Operatie → route → handler → serializer → gegevensklasse:
  40 van 40 operaties bij open-organisatie, 22 van 22 bij objects-api (met geneste routes en eigen
  acties als `history` en `search`).
- **De tweede repo was nodig.** objects-api schrijft dezelfde dingen anders: `X = X + [...]` in
  plaats van `+=`, `include([...])` met een lijst, geneste routers, apps die niet in de eerste lijst
  staan. Na vier verruimingen van de herkenner werkte het; de catalogus hoefde niet te veranderen.
- **De catalogus levert echte bevindingen.** Bij open-organisatie: alleen `MedewerkerViewSet`
  publiceert notificaties en telt metrieken; `FunctieType` en `Vestiging` hebben geen filter;
  `rest_framework` wordt door 23 modules gebruikt maar niet zelf gevraagd (komt mee met
  `open-api-framework`).
- **De plantoets is strenger dan de taal.** Een component als container (ArchiMate) en een
  associatie van een klasse naar zichzelf (UML) neemt `model_wijzigen` niet aan. De apps zijn daarom
  een grouping, en zelfverwijzingen gaan er als operatie achteraan. Beide zijn kandidaten om in de
  assistent te verruimen.
- **Kruisverbanden** tussen talen lukken alleen binnen één map via een plan; de bouwer zet ze nu
  zelf (`patchLinks`): 15 keer *OAS-schema komt voort uit klasse* bij open-organisatie.

**Volgende stappen, in volgorde:** (1) map 5: voor drie ketens een sequence-diagram, gekozen op
eigen code buiten het standaardpad; (2) migraties lezen → tabellen, kolommen, indexen, met de
uitbreiding van `erd`; (3) de bron van de directe pakketten uitpakken om bibliotheekklassen te
volgen; (4) de AI-stappen met DeepSeek en de vergelijking met Claude.

## 15. Opstelling en betekenis (Mark, 06-12, na het bekijken van de platen)

Mark liep de platen van open-organisatie na. Zijn opmerkingen vallen in drie soorten uiteen, en elke
soort heeft een eigen plek in de pijplijn.

**a. Vormregels: vast, per taal.** Wat uit de structuur volgt en niet uit de betekenis, doet de
opstelling zelf. Gebouwd op 06-12:

| Plaat | Regel | Waar |
|---|---|---|
| OAS, per resource | het CRUD-recept: operaties op een rij in de volgorde create, retrieve, list, update, partial update, destroy, met de onderkanten op één lijn; `XXX` eronder, `PatchedXXX` onder de PATCH, wat ze delen ertussen; de gepagineerde lijst tussen de lijst-operatie en `XXX`. Maten geschat uit de inhoud, zodat blokken niet over elkaar liggen | `oasRijenPosities` in het OAS-profiel (M2); dezelfde functie als de knop *Auto-layout* in de Studio |
| OAS, alles | blijft bestaan als "compleet (ter referentie)": per resource een blok onder elkaar. Lees de diagrammen per resource | `bouwers/api.mjs` |
| apps (ArchiMate) | lagen op de richting van de imports: wat niets van de anderen gebruikt onderaan. Apps die onderling niet verbonden zijn krijgen een eigen plaat. Lagen verspringen, zodat een lijn die een laag overslaat er niet doorheen loopt | `lagenVan`, `samenhangendeGroepen` in `bouwers/code.mjs` |
| gegevensmodel (UML) | compositie waar de levensloop het zegt: `on_delete=CASCADE`, de enige zulke verwijzing van de klasse, geen typering (naam eindigt niet op type/soort/…), niet naar zichzelf. Elke relatie noemt in haar beschrijving het veld, wat er bij verwijderen gebeurt en de bron | `isDeelVan`, `relatieTekst` in `bouwers/code.mjs` |

Aggregatie is uit de code niet af te leiden en blijft een associatie. De compositie is een aanname
over de bedoeling; de beschrijving zegt dat erbij. Bij open-organisatie levert de regel één
compositie op: Medewerker ◆— Functie.

**b. Opstelling op betekenis: AI-stap G.** Marks versleepte gegevensmodel volgt betekenis: wat de
hoofdzaken zijn (Medewerker, OrganisatorischeEenheid, Vestiging, Team), wat boven wat hoort, wie
eigenaar is van een koppeling. Dat weet de code niet. De AI geeft daarom geen coördinaten maar
**aanwijzingen**, en de opstelling rekent ermee:

| Aanwijzing | Vorm | Toets |
|---|---|---|
| rang | "A hoort boven B", met de reden | A en B bestaan op het diagram; geen kring |
| nadruk | "dit zijn de hoofdzaken" | de elementen bestaan; hooguit een derde van het diagram |
| eigenaar | "deze koppeling hoort primair bij X" en compositie, aggregatie of losse verwijzing | de relatie bestaat; de reden verwijst naar een feit (veld, `on_delete`, genest schrijven in de OAS) of een tekstfragment |

De opdracht bij deze stap bevat **tips per taal**: welke patronen in een diagram van die taal te
verwachten zijn (OAS: CRUD per resource, schema's voor lezen en schrijven; UML uit een ORM:
koppelklassen met een periode, typeringen, een boom via een verwijzing naar zichzelf; ArchiMate:
lagen, bediening omhoog). De tips horen bij de modeltaal (M2), naast `descriptor.assistent`, zodat
ook de assistent in de Studio ze kan gebruiken. Nadruk tonen (dikkere rand, groter lettertype) vraagt
mogelijk een uitbreiding van het profiel Puur UML; dat is nog na te gaan.

**c. Kritiek op het model: AI-stap H, bevindingen.** Vragen als "is Functie een plek of een
plaatsing?", "waarom hangt Team nergens onder?" of "wie is eigenaar van FunctieTeam?" zijn geen
opstelling maar een oordeel over de repo. De repo modeller tekent wat de code zegt; twijfels komen
als **bevindingen** naast het model (een eigen map of het rapport), elk met de feiten waarop ze
steunt. Hier is het risico van verzinnen het grootst: een bevinding zonder feit wordt afgekeurd, en
een bevinding verandert het model nooit.

Voor open-organisatie staan de antwoorden op Marks vragen in de code: de zelfrelatie van Functie is
`vervanger` (wie vervangt bij afwezigheid); FunctieTeam en OrganisatorischeEenheidFunctie zijn
koppelklassen met een geldigheidsperiode, geschreven via de Functie; Vestiging is een veel-op-veel
gekoppelde locatie en niet de top; Team en OrganisatorischeEenheid hebben geen relatie.

**Nog niet gebouwd:** stap G en H; de tips per taal; nadruk in het profiel; in het OAS-recept een
overzichtsdiagram met één blok per resource dat naar het resource-diagram doorklikt.

### 15.1 Vervolg na Marks reactie (06-12, later)

- **Te veel om te lezen is een trigger.** Een diagram met meer dan `MAX_LEESBAAR` (30) blokken is voor
  een mens niet te lezen en moet iets anders worden: opsplitsen met een vaste regel, of op de lijst
  voor revisie door de AI (stap G). Het OAS-diagram met alles vervalt daarom als er diagrammen per
  resource naast staan; elk ander te groot diagram staat als melding "opstelling" in het rapport.
- **Compositie via de koppelklasse.** Een koppelklasse hoort bij de klasse die haar als `through` van
  een veel-op-veel-veld noemt: daar wordt de koppeling geschreven. Bij open-organisatie:
  Functie ◆— FunctieTeam en Functie ◆— OrganisatorischeEenheidFunctie; de andere kant blijft een
  associatie.
- **Namen van relaties.** De rolnamen komen vast uit de code: de veldnaam aan de doelkant
  (`vervanger`), `related_name` aan de bronkant (`vervangen_functies`). Een associatienaam als
  werkwoord ("vervangt") staat niet in de code; dat is werk voor de AI, net als de keuze tussen
  compositie, aggregatie en associatie waar de vaste regels niets zeggen (stap G, aanwijzing *eigenaar*).
- **Splitsing in de startvolgorde.** Diensten die op hetzelfde wachten staan onder elkaar, niet achter
  elkaar (celery → celery-beat en celery-flower).
- **Bijwerken met behoud van handwerk.** `naar-server.mjs --bijwerken --behoud <deel van de naam>`
  zet een nieuwe run over het project en laat van de genoemde diagrammen de opstelling van de server
  staan. `--bewaar` schrijft die opstelling naar een bestand; `--proef` schrijft niets naar de server.
  Marks opstelling van het gegevensmodel staat zo in
  `tools/repo-modeller/voorbeelden/open-organisatie-gegevensmodel-opstelling-mark.json`, als
  voorbeeld bij stap G van een opstelling op betekenis.
- **Tips per taal: waar ze horen.** In de descriptor van de taal (M2), naast `descriptor.assistent`.
  De MCP-tool `modeltalen` geeft de beschrijving van een taal al door; de tips gaan daarin mee, dus
  een eigen operatie is niet nodig. De assistent in de Studio en stap G lezen dezelfde tekst.
- **Trucs uit Marks handwerk**, op te nemen in de tips en in de opstelling:
  - rek een blok uit als er veel tussen A en B staat, zodat de lijnen ruimte krijgen;
  - een lus naar zichzelf (het "oortje") mag geen andere lijnen kruisen: kies de hoek waar niets
    aankomt. Waar de lus getekend wordt bepaalt nu het canvas, niet het model; dat is een punt voor
    de Studio.

### 15.2 AI-stap G gebouwd voor het gegevensmodel (07-12)

Stap G staat er voor het logisch gegevensmodel (`ai/opstelling.mjs`, `ai/aanroep.mjs`, `bouwers/code.mjs`):

- **Opdracht.** `opdrachtOpstelling` geeft de AI de klassen en relaties (met `bijVerwijderen`, de
  koppelklasse en de tekst uit de code) en de tips voor een UML-diagram uit een ORM. Elke run schrijft
  haar naar `opstelling.opdracht.json`, zodat je haar aan elk model kunt geven.
- **Antwoord.** Drie soorten aanwijzingen: `rang` (A boven B), `nadruk` (hoofdzaken) en `relaties`
  (een naam in twee leesrichtingen, en aggregatie of compositie met het geheel erbij).
- **Toets** (`toetsAanwijzingen`): klassen en velden moeten bestaan; geen kring in de rang; nadruk op
  hooguit een derde; aggregatie of compositie alleen als de reden `bijVerwijderen` of de koppelklasse
  noemt, of met een citaat dat letterlijk in de feiten staat. Waar de vaste regel compositie zegt, wint
  de regel. Wat is afgekeurd staat als melding in het rapport en in `opstelling.aanwijzingen.json`.
- **Opstelling.** Rijen op rang (niveau 0 bovenaan), hoofdzaken zonder rang bovenaan, wie nergens in
  voorkomt een rij onder wat hij gebruikt, keuzelijsten onderaan. Elk blok staat onder het midden van
  zijn buren in de rijen erboven; de bovenste rij is geordend naar haar buren eronder. Met namen op de
  lijnen is de ruimte tussen de kolommen verdubbeld.
- **Herkomst.** Een overgenomen aanwijzing staat in de beschrijving van de relatie of klasse als
  "Afgeleid (AI, <bron>)", met de reden.
- **Aanroep.** `--ai <naam-omgevingsvariabele>` vraagt de aanwijzingen aan een OpenAI-compatibele
  dienst; standaard de AI-proxy van app.omnium-ide.nl, waarvoor een toegangscode volstaat (de
  DeepSeek-sleutel zelf is niet nodig). `--aanwijzingen <bestand>` leest ze uit een bestand.

**Proef op open-organisatie** met aanwijzingen van Claude, in de sessie geschreven en niet via de
aanroeplaag (`voorbeelden/open-organisatie-opstelling-aanwijzingen-claude.json`): 6 keer rang, 4
hoofdzaken en 10 relaties overgenomen, niets afgekeurd. De plaat volgt de lijn van Marks handwerk:
de hoofdzaken bovenaan, de koppelklassen eronder, Functie in het midden recht onder Medewerker,
FunctieType eronder, de technische klassen onderaan.

**Nog open:** de vergelijking met DeepSeek (wacht op een toegangscode); de labels op de lijnen tussen
de hoofdzaken in de bovenste rij liggen nog over elkaar; nadruk is alleen tekst (dikkere rand of
groter lettertype vraagt een uitbreiding van het profiel); de tips staan nog in de repo modeller en
niet in de descriptor (M2); stap G voor de andere diagrammen; stap H.

### 15.3 Eerste vergelijking: DeepSeek naast Claude (07-12)

Dezelfde opdracht, open-organisatie, één run per model. DeepSeek via de AI-proxy van app
(`deepseek-flash`, 5066 tokens); Claude in de sessie geschreven. Beide antwoorden staan in
`tools/repo-modeller/voorbeelden/`.

| | Claude | DeepSeek |
|---|---|---|
| rang overgenomen / afgekeurd | 6 / 0 | 6 / 1 |
| hoofdzaken | Medewerker, OrganisatorischeEenheid, Team, Vestiging | Medewerker, Functie, OrganisatorischeEenheid, Team (Vestiging als vijfde: te veel) |
| relaties overgenomen / afgekeurd | 10 / 0 | 14 / 3 |
| koppelklassen | tussen het team of de eenheid en de functie | onder de functie |

Wat DeepSeek gaf en de toets tegenhield:

- **Een verzonnen verband:** "OrganisatorischeEenheid boven Team, de eenheid is het overkoepelende
  geheel". De code kent geen relatie tussen die twee. De toets eist daarom nu dat twee klassen in een
  rang-aanwijzing in de feiten een relatie met elkaar hebben.
- **Een tweede geheel:** FunctieTeam als compositie van Team, terwijl de vaste regel haar al deel van
  Functie maakt (en hetzelfde voor OrganisatorischeEenheidFunctie). De reden noemde `CASCADE`, dus de
  oude toets liet het door. Nu geldt: een deel heeft één geheel.

Wat de toets niet kan zien: DeepSeek noemde `Functie.vervanger` "vervangt", terwijl de tekst bij het
veld zegt dat de vervanger de functie is die déze functie vervangt (dus "wordt vervangen door"). Een
naam in de verkeerde leesrichting is alleen door lezen te vinden.

De opstelling uit de aanwijzingen van DeepSeek is minder rustig: de koppelklassen staan onder Functie
en naast elkaar aan de rechterkant, en hun lijnen lopen door Vestiging. Eén run per model is te weinig
voor een oordeel; de aangescherpte toets is de winst van deze ronde.

### 15.4 De modelleerstijl (Mark, 07-12, na het zien van beide platen)

Mark vond beide platen van §15.3 nog niet goed: veel lijnen door klassen, en de kennis over boven en
onder zat er niet in. Wat een AI-stap moet toevoegen is een **modelleerstijl**: een inhoudelijk
oordeel dat een vaste regel niet heeft. Zijn regels, in volgorde van gewicht:

1. **Boven en onder dragen betekenis.** Boven: groot, bovenliggend, bevattend, groeperend
   (organisatie, team). Onder: klein, individueel (medewerker, functie). Dit gaat voor alles.
2. **Oorzaak en gevolg van links naar rechts**, waar dat speelt (niet in een gegevensmodel).
3. **Zo min mogelijk kruisende lijnen**, en geen lijnen door klassen. Kruist er iets, schuif dan wat
   doorkruist wordt opzij; blijf bij de ordening van punt 1.
4. **Een spil is groter.** Veel relaties: belangrijk, dus een groter blok, met meer ruimte om de
   klasse en haar lijnen.
5. **Tussenklassen ertussen:** OrganisatorischeEenheidFunctie tussen de eenheid en de functie.
6. **Veel relaties tussen twee klassen:** dicht bij elkaar, of ruimte ertussen maken en de directe
   relaties erboven of eronder leggen.
7. **Ruimte tussen de lijnen**, zodat het geen printplaat wordt.
8. **Een lus naar zichzelf kruist geen andere lijn** en mag klein zijn: van een kwart van de ene
   zijde naar een kwart van de andere, niet van midden tot midden (punt voor de Studio).

**Gebouwd** (`bouwers/opstelling.mjs`, `ai/opstelling.mjs`):

- De AI geeft per klasse een **plek**: boven, midden, onder of terzijde (technisch), met de reden. De
  rang (A boven B) blijft voor wat de plek niet zegt, zoals een type onder wat het typeert. De tips
  in de opdracht beginnen met de modelleerstijl, en zeggen erbij dat veel verwijzingen een klasse niet
  "boven" maken.
- Een **tussenklasse** krijgt geen plek van de AI: de opstelling zet haar halverwege haar twee kanten.
- **Opschudden** (`schudOp`): binnen de vaste rijen krijgt elk blok een vak; per rij wordt elke
  verdeling geprobeerd en de beste gehouden. De straf telt een lijn door een blok (100), een blok in
  de rechthoek tussen twee schuin verbonden blokken (40, omdat de Studio haakse lijnen tekent), een
  kruising van twee lijnen (30) en de lengte. Een relatie naar een ander package trekt het blok naar
  die kant.
- **Een spil als hoge kolom** (Marks uitrekken): blijft er straf over, dan mag een klasse met drie of
  meer relaties als kolom aan de zijkant staan, van de bovenste tot de onderste rij waar ze een buur
  heeft; hooguit één links en één rechts, en alleen als het kruisingen scheelt.
- **Grootte:** boven de drie relaties groeit een blok per relatie (30 breed, 40 hoog, met een grens).

**Proef op open-organisatie** (aanwijzingen van Claude, tweede versie): Team, Vestiging en
OrganisatorischeEenheid boven, met Vestiging ertussen; OrganisatorischeEenheid als hoge kolom rechts;
de twee koppelklassen in het midden; Medewerker en Functie onder, naast elkaar; FunctieType onder
Functie; de technische klasse en de keuzelijsten onderaan. In het package identiteit staat Group
boven User, en User staat aan de kant van Medewerker. Dat is in grote lijnen Marks eigen opstelling.
Wat overblijft: de lijn van OrganisatorischeEenheid naar haar contactpersoon (Medewerker) loopt nog
door Functie.

**Nog open:** de proef opnieuw met DeepSeek (de opdracht is veranderd); de lus kleiner en vrij van
andere lijnen (Studio); punt 6; nadruk zichtbaar maken; de stijl voor de andere talen.

### 15.5 Routes om klassen heen, kleine lus, en DeepSeek opnieuw (07-12)

Mark bij de plaat van §15.4: de lus moet kleiner, en een lijn door een klasse is erger dan een lijn
door een lijn; als Medewerker en OrganisatorischeEenheid naar beneden doorlopen, past de rest ertussen.

- **Routes** (`routesOmBlokken`): een lijn die door een klasse zou lopen krijgt knikpunten door een
  gang tussen de rijen. Een blok dat niet tot de gang reikt wordt naar beneden verlengd als daar
  ruimte is; anders vertrekt de lijn met een recht stuk uit de onder- of bovenkant. De knikpunten
  staan in `diagram.lijnen` (hetzelfde als *vaste uiteinden* en knikken in de Studio); een punt op
  de rand van een blok is het aanhechtpunt.
- **Lus** (`lusKnikken`): om een hoek van het blok, van een vijfde van de ene zijde naar een vijfde
  van de andere, bij voorkeur rechtsboven (de conventie, Mark 07-12), en een andere hoek alleen als daar een buur schuin ligt. Dit
  geldt voor wat de repo modeller maakt; de standaardlus in de Studio is een punt voor het canvas.

Op open-organisatie loopt de lijn van OrganisatorischeEenheid naar haar contactpersoon nu onder
Functie door, met Medewerker verlengd; ze kruist alleen de lijn naar FunctieType.

**DeepSeek met de nieuwe opdracht** (`deepseek-flash`, één run; 10 plek, 1 rang, 3 hoofdzaken en 11
relaties overgenomen, 4 afgekeurd). Wat opvalt naast Claude:

- Team en Functie kregen de plek *midden*, niet boven en onder; de accounts *terzijde*.
- De rang zegt "FunctieType boven Functie", terwijl de reden bij de plek zegt dat het type onder
  staat wat het typeert. De toets ziet die tegenspraak niet.
- `naamTerug` is steeds de `related_name` uit de code (`functies`, `user_set`), geen werkwoord.
- Twee namen in de verkeerde leesrichting: "vervangt" (zie §15.3) en "is contactpersoon van" bij
  `Team.contactpersoon`.

De opstelling zelf heeft ook bij DeepSeek geen lijn door een klasse: dat regelt de code. Het verschil
zit in boven en onder, dus in het oordeel. De toets is daarop aangescherpt (08-12): een `naam` of `naamTerug` die gelijk is aan
een rolnaam uit de code (de veldnaam, de naam van de terugverwijzing, of iets met een onderstreping) vervalt,
de rest van de aanwijzing blijft; een rang die de plek tegenspreekt wordt afgekeurd; en een rang die een type
(naam eindigt op Type of Soort) boven wat het typeert zet ook. Bij de DeepSeek-aanwijzingen uit `voorbeelden/`
geeft dat 14 afkeuringen (11 rolnamen, de rang FunctieType boven Functie), bij die van Claude geen. De opstelling
vangt een blad boven zijn eigenaar nog steeds zelf op, maar het staat nu ook in het rapport.

**Met Claude via de AI-proxy (09-12).** Sinds api 0.42.0 biedt de proxy meer modellen aan; `REPO_MODELLER_AI_MODEL=claude-sonnet-5-5`
(of `claude-opus-5-5`) met `--ai OMNIUM_AI_CODE` werkt. Claude kent `response_format: json_object` niet: de aanroep laat een
geweigerde parameter weg en vraagt nog eens. Op open-organisatie geven beide modellen in beide richtingen een werkwoord als
relatienaam, en Sonnet zes keer een rang (DeepSeek één). De antwoorden staan als voorbeeld in `tools/repo-modeller/voorbeelden/`.
Ze brachten drie gebreken in de opstelling aan het licht, die zijn hersteld:

- **Een package zonder bruikbare aanwijzing** (alles "terzijde", of niet genoemd) kreeg geen plek in het tweede diagram; het
  hield die van het raster en het volgende package kwam eroverheen. Nu staan zijn klassen op één rij.
- **Een relatie tussen twee packages** had geen route; het canvas tekende haar dwars door blokken. `routeTussenPackages` geeft
  een rechte lijn als de twee blokken een vrije hoogte delen, anders de kortste haakse weg om alle blokken heen.
- **Labels over elkaar** op korte liggende lijnen: de ruimte tussen kolommen (`TXruim`), tussen een blad en zijn eigenaar en
  tussen twee packages volgt nu de geschatte breedte van de labels (rolnamen, kardinaliteit, naam), tot een grens van 340.
  Gezocht wordt met de oude afstand, zodat de gekozen opstelling niet afhangt van hoe lang de labels zijn.

Nog open: de drie labels bij een relatie naar zichzelf staan over elkaar (de lus is klein; de plaats van labels is aan het canvas).

**Omhoog schuiven** (`schuifOmhoog`, Mark 07-12: "er is toch genoeg ruimte?"). Na het opschudden stond
elk niveau op een eigen volle rij. Nu schuift elk blok omhoog tot het net onder zijn buren staat: lager
dan de rij erboven, een stuk onder de bovenkant van elke buur uit een hogere rij, en onder wat in
dezelfde kolom boven hem staat. FunctieTeam staat zo naast Team, en de plaat van open-organisatie is
ruim een kwart minder hoog. Een blok verandert daarbij niet van kolom (FunctieType naast Functie in
plaats van eronder doet de code dus niet).

**Verder opschudden** (Mark 07-12, bij de plaat van DeepSeek: "er kruist wel iets"). De zoekstap wisselt
nu ook twee hele kolommen (een kruising die alleen verdwijnt als blokken in meer rijen tegelijk
verhuizen), en de lijn tussen een zuil en een blok kiest een vrije hoogte binnen dat blok (midden,
bovenin of onderin). Bij de aanwijzingen van Claude wordt Medewerker daardoor de hoge kolom links,
zoals in Marks eigen opstelling, en loopt de lijn naar de contactpersoon door de ruimte onder de
bovenste rij. Bij de niveaus van DeepSeek blijft één kruising van twee lijnen over (Team naar
Medewerker door de lijn van OrganisatorischeEenheid naar haar koppelklasse): elke andere verdeling
die de zoekstap kent, kost een lijn door een klasse of een even zware kruising elders. Nog niet
gebouwd: een blok in een eigen tussenkolom zetten om zo'n laatste kruising weg te halen.

**Twee zuilen** (07-12, later). De laatste kruising verdween niet door kolommen te verschuiven, maar door
de zoekstap twee dingen te leren: een lijn tussen twee zuilen loopt onder alles door wat lijnen heeft
(beide zuilen lopen tot daar door), en een klasse die al bovenaan stond kost als zuil weinig (15 in
plaats van 60), omdat ze boven blijft beginnen. Met de niveaus van DeepSeek én met die van Claude
staat nu Medewerker links en OrganisatorischeEenheid rechts als hoge kolom, met de rest ertussen en
de lijn naar de contactpersoon onderlangs: de opzet van Marks eigen plaat. Op beide platen is geen
kruising meer te zien. Het opschudden is werk van de code, niet van de AI: de AI levert alleen boven
en onder.

**Keten, blad en losse blokken** (Mark 07-12, bij beide platen). Drie regels erbij in de modelleerstijl:

**Ruimte maken: tussenklasse direct, blad in wat over is** (Mark 07-12, schets bij de plaat). De regel in
één zin: *geef elk element zijn ruimte, zet een tussenklasse zo direct mogelijk tussen haar twee kanten, en
laat de bladeren de ruimte nemen die dan nog over is.* Het zijn hulpmiddelen bij het opschudden, in deze
volgorde (`bouwers/code.mjs`): rijen (`schudOp`) → omhoog (`schuifOmhoog`) → tussenklassen
(`zetTussenklassen`) → bladeren (`zetBladeren`) → routes (`routesOmBlokken`, `rechteLijnen`) → losse blokken.

- **Tussenklasse direct.** Staat een van haar kanten als zuil opzij, dan komt de tussenklasse naast de andere
  kant, tussen die kant en de zuil: twee rechte, horizontale lijnen in plaats van een geknikte. Het blok
  ernaast en de zuil worden zo nodig verlengd.
- **De lus neemt haar ruimte.** Heeft een klasse een lus (rechtsboven), dan blijft die hoek vrij: wat rechts
  aansluit, begint eronder. Het package krijgt bovenaan ruimte voor een lus die boven haar blok uitsteekt.
- **Een blad neemt wat over is.** Een blad is een klasse met één relatie die niet uitdrukkelijk "boven" hoort
  (een rang die een blad boven zijn eigenaar wil, vervalt). Het wordt als laatste gezet: rechtsonder naast
  zijn eigenaar, en is die plek bezet, dan zakt het tot er ruimte is en verlengt de eigenaar mee, zodat de lijn
  recht blijft.
- **Recht waar het kan.** Blokken die naast elkaar staan maar niet even hoog zijn, krijgen twee punten op de
  rand op de hoogte van het kleinste blok; zonder die punten tekent het canvas een knik.
- **Tweede diagram.** Met aanwijzingen maakt de bouwer twee diagrammen met dezelfde elementen: `(uit de code)`
  houdt het raster (of, op de server, de opstelling met de hand via `--behoud`) en `(opstelling AI-stap G)` krijgt
  de opstelling op betekenis. Het tweede is een kopie van het eerste (`project.kopieerDiagram`): een plan kan geen
  bestaande elementen op een nieuw diagram zetten.
- **Na studio 0.58.0 (07-12).** Twee aanpassingen aan de Studio werken door in de bouwer. (1) Geheel en deel
  zoals EA (puur-uml 2.0.0): een aggregatie of compositie gaat van deel (bron) naar geheel (doel); de bouwer
  draait ze om vlak voor het plan, met de gegevens per uiteinde, en de naam leest van deel naar geheel. (2)
  Orthogonal Square: een knik op de rand van een element vervalt, het uiteinde volgt uit de eerste knik
  ernaast. Het eerste en laatste punt van een route schuiven daarom 20 px van de rand af. De eigen lus-route
  blijft: het canvas kiest voor het oortje de rustigste hoek, de opstelling houdt rechtsboven vrij.
- **Recht naar het package ernaast.** Een zuil met een relatie naar een ander package begint bovenaan haar
  package: het package ernaast begint daar ook, dus die lijn kan recht (`schuifOmhoog`).
- **Een verzameling staat boven haar leden** (tip voor de AI-stap): een groep boven het account, een team boven
  de functie. DeepSeek gaf Group en User eerst allebei "terzijde" (technisch) en zette ze naast elkaar; met de
  tip geeft het Group boven en User onder (derde run, `voorbeelden/…-deepseek.json`).

9. **Een keten staat op één lijn.** Team, FunctieTeam en Functie vormen een eenheid: een klasse, haar
   tussenklasse en de andere kant staan recht onder elkaar. In de straf: 50 per schakel die scheef
   staat; licht (5) als een van de kanten als zuil opzij staat, want dan kan de keten niet recht zijn.
10. **Een blad gaat naar de kant.** Een klasse met één relatie, naar een klasse die hoger staat
    (FunctieType bij Functie), doet niet mee in de rijen en komt rechtsonder naast haar eigenaar
    (`zetBladeren`); is daar geen plek, dan linksonder, dan eronder.
11. **De lus staat rechtsboven**, altijd; een tweede lus van dezelfde klasse rechtsonder.

Daarnaast: wat geen relaties heeft (technische klasse, keuzelijsten) doet niet meer mee met opschudden
en staat op een rij onderaan (`zetLosse`), zodat het een blad of een lijn niet in de weg staat. En een
blok telt alleen als "tussen twee schuin verbonden blokken" als zijn midden daar echt tussen ligt.

Op open-organisatie staan nu bij beide sets aanwijzingen Team, FunctieTeam en Functie recht onder
elkaar, FunctieType rechts naast Functie, Medewerker links en OrganisatorischeEenheid rechts als hoge
kolom, en de losse blokken onderaan; geen kruising. Wat schuurt: de lus rechtsboven op Functie ligt
waar ook de lijn van OrganisatorischeEenheidFunctie aankomt.

### 15.6 Klassendiagram van code (Mark, 12-12)

Uit Marks eigen uitlijning van de handproef mb::runtime (plan *C++ als UML*, §5; project MusicBrain). Een
codebasis is vooral een overervingsboom met hulpklassen eromheen; daarvoor vier regels erbij in de
modelleerstijl. Ze worden in de loop van de tijd aangescherpt.

14. **De overervingsboom van boven naar onder.** De abstracte basis (Module) staat boven in het
    midden, de abstracte tussenlagen (CvModule, CvBreakout, Envelope) eronder, de concrete klassen
    onderaan. Elke deelboom staat in een eigen kolom recht onder zijn ouder; de lijnen vormen een boom
    met één gedeelde stam. Dit is regel 1 toegepast op overerving.
15. **Wat bij de basis hoort, staat ernaast op dezelfde hoogte.** De maker of fabriek (Registry, met
    Registry::Factory eronder) links, met een rechte «use»-lijn naar de basis; de datatypes en
    opsommingen die de basis gebruikt (ControlValue, PortKind) rechts.
16. **Typen bij hun eigenaar.** Geneste typen (Ahdsr::Phase, Ahdsr::Curve) staan direct onder hun
    eigenaar; een interface staat pal naast de klasse die hem gebruikt (BreakoutSink naast CvBreakout).
    Vergelijk regel 10: daar gaat een blad naast zijn eigenaar, hier eronder.
17. **Een klasse zonder relaties gaat naar een hoek** (CvBus rechtsboven), weg van de boom.

**Nog open:** de regels zitten nog niet in `bouwers/opstelling.mjs`. Regel 17 wijkt af van wat de bouwer nu
doet met losse blokken (een rij onderaan, `zetLosse`): kiezen of dat per diagramsoort verschilt. En in
de plaat zelf: de lijn van Seq16 naar CvModule loopt nog door MidiInModule (regel 3).
