# Notificeren en dashboards — NORA "Architectuur Notificeren in het Federatief Datastelsel" verwerkt

*Ontwerp, 25-09-2026 (Claude-sessie met Mark). Vervolg op het aanmeldformulier-plan
(`2026-09-22 Aanmeldformulier CG PF als formulierdefinitie (analyse).md` §11) — het modereren:
een moderator wil weten dát er een aanmelding is (notificatie) en wil de openstaande aanmeldingen
zien (dashboard). Bron: <https://www.noraonline.nl/wiki/Architectuur_Notificeren_in_het_Federatief_Datastelsel>
(FDS, beheerfase, laatst gewijzigd 30-07-2026) en de onderliggende pagina's.*

## 1. Wat NORA/FDS zegt — het relevante deel

**Begrippen.** *Notificeren* = "het door een aanbieder aan afnemers verstrekken van informatie over
binnen zijn domein plaatsgevonden gebeurtenissen". *Gebeurtenis* (event) = iets dat plaatsvindt op
een moment; *notificatie* = de bekendmaking ervan. Gebeurtenissen zijn levens-, business- of
**systeemgebeurtenissen** (in registratiesystemen). Rollen naar CloudEvents: *producer*,
*consumer*, *intermediary*; organisatorisch aanbieder, afnemer, intermediair. Notificaties zijn
**informatiearm** (afnemer haalt de details bij de bron) of informatierijk; verzendmodel push of pull.

**Negen functies** (met eisen): gebeurtenistypes definiëren en publiceren (catalogus, versies);
aanbieders publiceren; abonneren (geautomatiseerd, filtercriteria, wijzigen/opzeggen, endpoint);
versturen (sync/async, dosering, garanties voor ontvangst en volgorde); **raadplegen van gegevens
zoals zij bestonden bij de gebeurtenis**; authenticeren/autoriseren van abonnees (granulair per
gebeurtenistype); maskeren/versleutelen; foutsituaties (inzicht, heruitzending, herstel vanaf een
moment); traceerbaarheid (auditlog, trace-id's, bewijs van ontvangst).

**Drie basispatronen.** (1) consumer vraagt (pull/polling); (2) **producer notificeert** (push,
eigen mechanisme; incidentele gebeurtenissen, vertrouwde partners); (3) tussenliggend component
(broker; veel partijen, centrale governance). Uitwisseltechnieken: API-calls/webhooks (aanbevolen
over organisatiegrenzen), queueing, streaming. Abonneerstandaarden: webhooks (informeel), WebSub
(W3C, volwassen, alleen op topic, geen inhoudsfilter), CloudEvents Subscription API (te pril);
advies: een eigen profiel op bestaande open standaarden. Protocol: Digikoppeling REST API's.

**Zestien aanbevelingen**, de voor ons bepalende: asynchroon; publish-subscribe; tempo-aanpassing
(backpressure); wijzigingsmanagement/versies; privacy vroeg (grondslag, doelbinding,
dataminimalisatie); **geen persoonsgegevens in notificaties → informatiearm**; **filtering door
consumers**; versleutel payload waar nodig; **NL GOV profile for CloudEvents**; gestructureerde
(zelfbeschrijvende) notificaties; gebeurtenistypes in een catalogus; **geen afhankelijkheid van
volgorde**; **minimaal eenmalige aflevering + idempotente verwerking**; contract-first; de producer
definieert de gebeurtenissen.

**Afleverbetrouwbaarheid.** At-least-once met idempotentie: `Idempotency-Key` per notificatie;
beperkt aantal herpogingen (hoog niveau: exponential backoff, afgesproken frequentie/duur);
`sequence`-eigenschap als volgorde ertoe doet; consumer bevestigt met HTTP 200 pas als verdere
verwerking gegarandeerd is; **consumer haalt gemiste gebeurtenissen zelf op — producer biedt een
API om gebeurtenissen vanaf een moment op te halen**; schemaversie in de notificatie (semver);
429 + `Retry-After` bij overbelasting, producer buffert; out-of-band contact (e-mail) als bezorging
of schema blijvend faalt; JAdES-handtekening bij onweerlegbaarheid.

**CloudEvents (NL GOV-profiel).** Verplicht `id`, `source`, `specversion`, `type`; optioneel
`datacontenttype`, `dataschema`, `subject`, `time`, `data`; extensies mogelijk; FDS kiest
informatiearm.

## 2. Wat dat betekent voor dit register

De kernobservatie: **het register is al een gebeurtenislog**. Elke `POST /registratie/` levert na
commit precies de gebeurtenis die NORA bedoelt — een *systeemgebeurtenis* met registratietype
(registratie/correctie/ongedaanmaking), tijdstip, bron en de geraakte entiteiten per wijziging.
Er hoeft geen tweede waarheid te komen: een **event is een afgeleide van de registratie**. Drie
FDS-functies krijgen we daardoor gratis:

| FDS-functie | in het register |
|---|---|
| raadplegen zoals gegevens bestonden bij de gebeurtenis (functie 5) | `peiltijdstip`/`t` op elke leesroute en in GraphQL: het bitemporele model *is* deze functie |
| herstel vanaf een moment / gemiste gebeurtenissen ophalen (functie 8, richtlijn) | `registratie` + `wijziging` zijn het log; een pull-endpoint "gebeurtenissen vanaf registratie N / tijdstip T" is een projectie daarvan |
| volgorde (`sequence`) | het registratie-id is monotoon |

Het patroon is (2) **producer notificeert**: één instantie, incidentele gebeurtenissen, bekende
afnemers (moderatoren, straks commonground.nl). Geen broker. Uitwisseltechniek: API-calls
(webhook) en e-mail als kanaal voor mensen.

### 2.1 Gebeurtenistypes — uit het model, gepubliceerd als catalogus

`type` = `nl.omnium.<domein>.<entiteit>.<gebeurtenis>` met gebeurtenis ∈ `geregistreerd`,
`gecorrigeerd`, `ongedaangemaakt` (het registratietype) — bv. `nl.omnium.cg.initiatief.geregistreerd`.
De catalogus (functie 1, aanbeveling 12) wordt **gegenereerd uit de MetaRegistry** en gepubliceerd op
`GET /notificaties/gebeurtenistypes` (en in de OpenAPI). Versie: het model heeft al een versie
(schema-versies); die gaat mee als `dataschema`.

### 2.2 Het bericht — NL GOV profile for CloudEvents (Logius, draft mei 2026), informatiearm

De Logius-specificatie (<https://logius-standaarden.github.io/NL-GOV-profile-for-CloudEvents/>)
scherpt de CloudEvents-attributen aan. Toegepast op het register:

| attribuut | NL GOV-regel | invulling hier |
|---|---|---|
| `specversion` | verplicht `1.0` | `1.0` |
| `id` | verplicht; `source`+`id` uniek; **persistent id boven random UUID**; beperkingen documenteren in het dataschema | `reg-<registratieId>-w<wijzigingIdx>` — afgeleid van het log, dus reproduceerbaar en idempotent |
| `source` | verplicht; URN met namespace `nld`: organisatie-id (OIN / KvK / eIDAS) + bronsysteem; **niet** voor de datalocatie; duurzaam abstractieniveau | `urn:nld:oin:<OIN>:systeem:<instantie>` of `urn:nld:kvknr:<KvK>:<instantie>`, per instantie geconfigureerd (`NOTIFICATIE_SOURCE`); pf: KvK van de beherende organisatie + `omnium-pf` |
| `type` | verplicht; reverse-DNS; hiërarchie *databron > domein > wet*; **geen organisatienamen**; versie alleen als `v<n>`-suffix, en bij niet-compatibele wijziging oud én nieuw type produceren | `nl.<databron>.<entiteit>.<gebeurtenis>` met databron uit de instantie/het domein (pf: `nl.commonground-portfolio.initiatief.geregistreerd`); `gebeurtenis` ∈ `geregistreerd` / `gecorrigeerd` / `ongedaangemaakt`; geen productnaam in het type |
| `time` | optioneel; RFC 3339; **het moment van vastleggen**, niet het moment in de werkelijkheid; betekenis documenteren | het **registratietijdstip** (formele tijd) — precies de NLgov-keuze; de materiële tijd zit in de gegevens zelf |
| `subject` | optioneel; onderwerp in de context van de producer (NLgov: besluit uitgesteld) | `<entiteit>/<id>` (bv. `initiatief/146`); geen BSN-achtige sleutels in onze domeinen |
| `dataref` | optioneel; verwijzing naar de payload elders; **het mechanisme voor informatiearm notificeren**; lang genoeg beschikbaar | de REST-URL van de entiteit (`https://…/full/initiatieven/146`); door de bitemporaliteit blijft die ook na correcties opvraagbaar (met `t=`) |
| `data` | optioneel | minimaal: `registratieId`, `registratietype`, `bron`, `entiteit`, `id`, `wijzigingstypen`, en de GraphQL-verwijzing (`documentId` + variabelen) — geen veldwaarden |
| `datacontenttype` | JSON aanbevolen | `application/json` |
| `dataschema` | URI van het schema van `data`; voorkom meerdere schema's voor dezelfde data | `https://<instantie>/notificaties/schema/gebeurtenis-v1.json` (gepubliceerd door de API) |
| `sequence` | extensie; lexicografisch ordenbaar; monotoon en aaneengesloten aanbevolen; bij `sequencetype: Integer` **moet** hij bij 1 beginnen en met 1 stijgen | het registratie-id, **nul-opgevuld tot 12 cijfers** en zónder `sequencetype`: het id is monotoon maar door teruggedraaide transacties niet gegarandeerd aaneengesloten |
| grootte | intermediairs ≥ 64 KB doorgeven; consumers ≥ 64 KB accepteren | informatiearm blijft ver daaronder |
| beveiliging | geen gevoelige data in contextattributen; protocolbeveiliging | geen persoonsgegevens in het bericht; TLS; HMAC-handtekening op de body |

Voorbeeld voor pf:

```json
{
  "specversion": "1.0",
  "id": "reg-864-w0",
  "source": "urn:nld:kvknr:<KvK>:omnium-pf",
  "type": "nl.commonground-portfolio.initiatief.geregistreerd",
  "subject": "initiatief/146",
  "time": "2026-09-25T00:12:03Z",
  "sequence": "000000000864",
  "datacontenttype": "application/json",
  "dataschema": "https://pf.common-ground-lab.nl/notificaties/schema/gebeurtenis-v1.json",
  "dataref": "https://pf.common-ground-lab.nl/full/initiatieven/146",
  "data": {
    "registratieId": 864, "registratietype": "registratie", "bron": "aanmeldformulier",
    "entiteit": "Initiatief", "id": 146, "wijzigingstypen": ["opvoer"],
    "graphql": { "documentId": "publiek-initiatief-detail", "variables": { "id": 146 } }
  }
}
```

Informatiearm (NORA-aanbeveling 7, NLgov `dataref`): id's en verwijzingen, **geen veldwaarden en
geen persoonsgegevens**. De afnemer haalt de inhoud bij de bron onder zijn eigen autorisatie (de
leespoort, publieke of interne QueryDefinities) — dataminimalisatie en autorisatie vallen daarmee
samen met wat er al is. Gestructureerde vorm (`application/cloudevents+json`, JSON event format),
HTTP-binding en webhook volgens de CloudEvents-specificaties waarnaar het profiel verwijst.

Eén correctie bij een eerdere gedachte: het `type` bevat **geen** productnaam (`nl.omnium…`) — het
profiel wil databron/domein, geen organisatie- of productnaam; de instantie zit in `source`.

### 2.3 Abonnement = NotificatieDefinitie (EYODF, configuratiedomein)

Zelfde werkwijze als QueryDefinitie (V3 + codegen, gereserveerd woord, losse GE's, materieel):

| GE | inhoud |
|---|---|
| `NotificatiedefinitieNaam` | naam, beschrijving |
| `NotificatiedefinitieGebeurtenis` | gebeurtenistype (uit de catalogus: registratietype × doeltype, of `*`), optioneel `bron` (bv. `aanmeldformulier`), optioneel **filter in de GraphQL-filtertaal** van §7.6 (`aanmeldstatussen: { status: { eq: "nieuwe_aanmelding" } }`) — geen nieuwe predicaattaal |
| `NotificatiedefinitieAbonnee` (meervoudig) | kanaal `webhook` / `email`, adres (URL of e-mailadres), geheim (HMAC-sleutel voor webhooks), betrouwbaarheidsniveau `standaard` / `hoog` |
| `NotificatiedefinitieInhoud` | voor e-mail: onderwerp + tekst met `{{type}}`, `{{subject}}`, `{{id}}`, `{{registratieId}}`, `{{link}}`, óf een QueryDefinitie-naam waarvan het resultaat (informatiearm gehouden: id + weergavenaam) in de mail komt |
| `NotificatiedefinitieStatus` | actief / inactief + reden, materieel |

Over "filtering door consumers" (aanbeveling 8): het filter in de definitie is een *producer-zijdige*
keuze van de beheerder van deze instantie (de definitie is van de aanbieder, niet van een externe
afnemer) — dat is toegestaan: "de producer bepaalt welke gebeurtenissen ingewonnen kunnen worden"
(aanbeveling 16). Voor externe afnemers geldt straks: abonneren op gebeurtenistype, zelf filteren.

### 2.4 Bezorging en betrouwbaarheid (richtlijnen FDS)

- **Asynchroon** na de commit; een mislukte bezorging raakt de registratie nooit.
- **At-least-once**: `Idempotency-Key: <event id>` (= `id`); een consumer moet dubbele bezorging kunnen negeren.
- **Herpogingen**: standaard 5 pogingen met exponential backoff (1 m, 5 m, 30 m, 2 u, 12 u); `429` + `Retry-After` gerespecteerd; 2xx = bevestiging.
- **Bezorglog** (functie 9): `notificatie_bezorging` — event id, definitie, abonnee, poging, tijdstip, HTTP-status/fout, bevestigd op. Zichtbaar in de Studio; **heruitzending** vanuit het log (functie 8).
- **Pull/herstel**: `GET /notificaties/gebeurtenissen?vanaf=<registratieId|tijdstip>&type=…` als projectie van `registratie`/`wijziging` (CloudEvents-batch). Dat dekt het pull-patroon én "gemiste gebeurtenissen zelf ophalen".
- **Beveiliging**: webhook-handtekening `X-Omnium-Signature: sha256=<HMAC(geheim, body)>`; e-mail alleen naar adressen uit de definitie (beheerders); geen persoonsgegevens in het bericht.
- **Out-of-band**: blijft een abonnee falen (na alle pogingen), dan een e-mail naar het beheeradres van de instantie (richtlijn "alternatieve communicatie").
- **Versie**: `dataschema` verwijst naar het gepubliceerde schema van `data`; het `type` krijgt pas een `v<n>`-suffix bij een niet-compatibele wijziging, en dan worden oud én nieuw type een tijd naast elkaar geproduceerd (NLgov).

### 2.5 Waar we van NORA afwijken, bewust

- Abonnementen zijn in fase 1 **definities van de beheerder**, geen self-service voor afnemers
  (geen abonnements-API). Reden: één instantie, bekende afnemers; een Subscriptions-profiel
  (WebSub-achtig of CloudEvents Subscription API) kan later bovenop dezelfde definities.
- Geen intermediair/broker (patroon 3): de bezorger zit in de API (patroon 2).
- E-mail is een kanaal voor *mensen*, niet voor systemen; het bericht blijft informatiearm.

## 3. DashboardDefinitie (kort)

"Beperkte view op een of meer entiteiten" is in MVC-termen (aanmeldformulier-plan §5.5): de
**selectie** is een QueryDefinitie, de **view** een WeergaveDefinitie; een dashboard is de
**compositie**. `DashboardDefinitie` (configuratiedomein): naam, beschrijving, status, en een
meervoudig GE `DashboarddefinitieTegel` (titel, QueryDefinitie-naam, weergave `aantal` / `tabel` /
`lijst`, optioneel WeergaveDefinitie, volgorde). Een pagina `dashboard.html?dashboard=<naam>` (en
Studio-activiteit) rendert de tegels; toegang volgt de toegankelijkheid van de QD's (intern →
login). De modereeractie is de bestaande bewerking van `aanmeldstatus` op het initiatief.

**Eerste stap is gezet (25-09):** QueryDefinitie 3 `nieuwe-aanmeldingen` (intern; status
`nieuwe_aanmelding` of `in_behandeling`), replay 21. Dat is de tegel van straks én de inhoud van
de moderator-mail.

## 4. Fasering

| Fase | Wat | Omvang |
|---|---|---|
| 1 | event-afleiding na commit; catalogus `/notificaties/gebeurtenistypes`; `NotificatieDefinitie` (V3 + codegen); bezorger webhook (CloudEvents NL GOV, HMAC, Idempotency-Key, retry/backoff) en e-mail (SMTP uit `.env`); bezorglog | M |
| 2 | pull-endpoint `gebeurtenissen?vanaf`; heruitzending vanuit de Studio; 429/Retry-After en buffering; out-of-band melding | S–M |
| 3 | `DashboardDefinitie` + dashboardpagina; self-service abonnements-API als profiel op WebSub/CloudEvents Subscriptions | M |

Eerste concrete definitie: *"`nl.omnium.cg.initiatief.geregistreerd` met bron `aanmeldformulier` →
e-mail aan de moderatoren met onderwerp, id en link naar de Studio"*. Vereist: een SMTP-relay dat de
VPS mag gebruiken (`SMTP_HOST/PORT/USER/PASS/FROM`).


## 5. Fase 1 gebouwd (25-09-2026)

| Onderdeel | Waar |
|---|---|
| `NotificatieDefinitie` in het configuratiedomein (V3 + codegen, delta-methode CODEGEN §7.5.9): GE's `NotificatiedefinitieNaam`, `…Gebeurtenis` (doeltype, registratietype, bron, filter; materieel), `…Abonnee` (meervoudig, materieel: kanaal, adres, geheim), `…Inhoud` (onderwerp, tekst, querydefinitie), `…Status` (materieel) | `docs/Model files (V3)/configuratie 2026-09-25 NotificatieDefinitie — v3-model.json`, `model/configuratie_*.go` |
| Gebeurtenis-afleiding na commit (hook `handlers.NaRegistratie`), CloudEvents NL GOV-bericht, catalogus, filter via het GraphQL-filter (`dynql.EntiteitVoldoetAanFilter`), definities lezen zoals opgeslagen documenten (`dynql/configuratie_lezen.go`) | `notificaties/`, `handlers/registration_handlers.go`, `main.go` |
| Bezorging: webhook (structured CloudEvents, `Idempotency-Key`, HMAC `X-Omnium-Signature`, 2xx = bevestigd), e-mail (SMTP STARTTLS/TLS), 5 pogingen met backoff, bezorglog `notificatie_bezorging` | `notificaties/bezorg.go`, `service.go`, `model/notificatie_bezorging.go` |
| Endpoints `/notificaties/gebeurtenistypes`, `/notificaties/schema/gebeurtenis-v1.json`, `/notificaties/definities` (admin), `/notificaties/bezorgingen` (admin) | `notificaties/routes.go`, `API_REFERENCE.md` §8a |
| Eerste definitie: `nieuwe-aanmelding-melden` (e-mail moderatoren bij bron `aanmeldformulier`) | replay 22 |

Getest: unittests (CloudEvent/NLgov-regels, matching, sjabloon, HMAC, webhook met herpoging en
filter via httptest, e-mail zonder SMTP → opgegeven, catalogus), en e2e lokaal: definitie via
`$nieuw`-plaatshouder geregistreerd, openbare aanmelding → CloudEvent bij een testwebhook (200,
handtekening klopt), filter `nieuwe_aanmelding` geëvalueerd, e-mail als *mislukt* in het log.

Nog niet (fase 2): herpogingen overleven een herstart niet (in-memory); pull-endpoint
`gebeurtenissen?vanaf`; heruitzending vanuit de Studio; 429/Retry-After; out-of-band melding.


## 6. DashboardDefinitie gebouwd (25-09-2026)

| Onderdeel | Waar |
|---|---|
| `DashboardDefinitie` in het configuratiedomein (V3 + codegen, delta-methode): `DashboarddefinitieNaam` (naam = sleutel in de URL, beschrijving), `DashboarddefinitieTegel` (meervoudig, materieel: titel, querydefinitie, weergave `aantal`/`tabel`/`lijst`, kolommen, variabelen (JSON), volgorde), `DashboarddefinitieStatus` (materieel) | `docs/Model files (V3)/configuratie 2026-09-25 DashboardDefinitie — v3-model.json`, `model/configuratie_*.go` |
| Pagina `dashboard.html?dashboard=<naam>`: leest `/full/dashboard_definities`, voert per tegel het opgeslagen document uit (`documentId` + variabelen), toont aantal / tabel (kolommen = veldpaden via `resolveVeldpad`, eerste kolom linkt naar de Studio) / lijst; ververst elke 60 s; achter login (viewer) via `AuthBeschermd`; embed-stijl in een iframe | `web/vite/dashboard.html`, `src/dashboard/main.jsx` |
| Eerste dashboard `moderatie`: tellers *Openstaande aanmeldingen* en *Publiek in het portfolio*, tabel *Te beoordelen* (id, weergavenaam, status, producttype, fase, organisaties) | replay 23 |

De modereeractie zelf blijft de bewerking van `aanmeldstatus` op het initiatief (link in de eerste
kolom). Nog niet: een Studio-activiteit voor dashboards (ze zijn nu via de inhoud-editor te
bewerken als gewone configuratie-entiteit), en `weergave: grafiek` (die laatste is er sinds
03-12, zie §7).


## 7. Grafiektegel gebouwd (03-12-2026)

Aanleiding: de vraag naar "Power BI-functionaliteit", die een tabel met doorklikken en een
spider-diagram bleek te zijn (verkenning: `2026-12-03 BI-weergaven — componenten en transformatie
naar een BI-component (verkenning).md`, spoor A). De tabel met doorklikken was er al; de grafiek
niet.

| Onderdeel | Waar |
|---|---|
| `DashboardWeergave` krijgt de waarde `grafiek`; `DashboarddefinitieTegel` krijgt vijf optionele velden: `grafieksoort` (enum `DashboardGrafieksoort`: `staaf`, `lijn`, `taart`, `radar`), `categorie`, `meetwaarde`, `aggregatie` (enum `DashboardAggregatie`: `som`, `gemiddelde`, `minimum`, `maximum`) en `reeks` | `docs/Model files (V3)/configuratie 2026-12-03 Dashboardgrafiek — v3-model.json`, `model/configuratie_*.go` (delta-methode, CODEGEN §7.5 punt 11) |
| Groeperen en optellen, en de ECharts-optie per grafieksoort; zuivere functies met tests | `web/vite/src/dashboard/grafiek.js`, `grafiek.test.js` |
| Het component: tekent met Apache ECharts (Apache 2.0), met dezelfde inhoud als uitklapbare tabel eronder | `web/vite/src/dashboard/Grafiek.jsx` |
| De tegel `grafiek` in de dashboardpagina; het component wordt pas geladen als een tegel erom vraagt | `web/vite/src/dashboard/main.jsx` |

**De velden van een grafiektegel**

| Veld | Betekenis | Leeg |
|---|---|---|
| `grafieksoort` | `staaf`, `lijn`, `taart` of `radar` | de tegel meldt dat hij ontbreekt |
| `categorie` | veldpad waarop gegroepeerd wordt: de as, de taartpunten, de spaken | de tegel meldt dat hij ontbreekt |
| `meetwaarde` | veldpad met een getal dat per categorie wordt samengenomen | het aantal rijen |
| `aggregatie` | hoe de meetwaarde wordt samengenomen | `som` |
| `reeks` | veldpad voor meerdere reeksen: staven naast elkaar, meerdere lijnen, één veelhoek per waarde | één reeks |

Veldpaden zijn dezelfde als in `kolommen` (`resolveVeldpad`). De tegel zegt **wat** er getoond
wordt; de pagina bepaalt **hoe**. De definitie noemt de bibliotheek niet, zodat dezelfde tegel
later ook een grafiek in een los BI-component kan worden (verkenning §7.2).

**Voorbeeld: een spider-diagram**, met een QueryDefinitie die per rij een organisatie, een as en
een score geeft:

```json
{ "titel": "Volwassenheid per as", "querydefinitie": "volwassenheid-scores", "weergave": "grafiek",
  "grafieksoort": "radar", "categorie": "as", "meetwaarde": "score", "aggregatie": "gemiddelde",
  "reeks": "organisatie" }
```

**Keuzes**

- De categorieën staan in de volgorde waarin ze in de rijen voorkomen: de sortering van de query
  bepaalt de volgorde van de grafiek. Een taart sorteert wel zelf, grootste eerst.
- Een lege categorie heet `(leeg)`. Een rij waarvan de meetwaarde geen getal is wordt
  overgeslagen; de tegel zegt hoeveel.
- De assen beginnen bij nul, en een radar heeft één schaal voor alle spaken. Anders zijn staven
  en spaken onderling niet te vergelijken.
- Acht vaste reekskleuren in een vaste volgorde, getoetst op onderscheid bij kleurenblindheid.
  Meer reeksen gaan samen in `Overig` (bij optellen) of vervallen (bij gemiddelde, minimum,
  maximum); de tegel meldt het. Een taart toont hooguit zes punten; de rest wordt `Overig`.
- Een taart met meer dan één reeks en een radar met minder dan drie categorieën geven een
  melding in plaats van een grafiek.
- Vier van de acht kleuren halen op wit geen contrast van 3:1. Daarom staat onder elke grafiek
  *Toon als tabel*: kleur is nooit de enige drager van de betekenis.

**Grenzen**

- **Optellen gebeurt in de browser**, over de rijen die het document teruggeeft. Een
  GraphQL-lijst geeft hooguit 100 rijen per aanroep, en de tegel pagineert niet. Een grafiek
  telt dus hooguit 100 rijen; hetzelfde geldt al voor de tegel `aantal`. Meer vraagt aggregatie
  op de server (verkenning §5 en §6).
- Een veldpad naar een **meervoudig** gegevenselement geeft de waarden met komma's aaneen
  (`"Zorg, Wonen"`). Als categorie is dat één staaf "Zorg, Wonen", niet een tel bij Zorg en een
  bij Wonen. Splitsen op de komma is bewust niet gedaan: namen bevatten zelf komma's.
- Alleen het lichte thema. De dashboardpagina heeft geen donker thema.
- Er is geen aparte toets bij het registreren dat een tegel met `weergave: grafiek` ook een
  grafieksoort en een categorie heeft; de pagina meldt het bij het tonen.

**Getest:** elf unittests op `grafiek.js`; `go build`, `go test ./...` en `vite build`; en een
proef van begin tot eind op een lokale database (03-12, backend uit de worktree, zonder login):

- Bij de opstart voegde de backend de vijf kolommen zelf toe aan de bestaande tabel
  (`[dbsetup] kolom … toegevoegd`).
- Een tegel met `grafieksoort: "spinnenweb"` en een met `weergave: "plaatje"` gaven 422 met de
  toegestane waarden; er bleef geen registratie van achter.
- Het dashboard `bi-proef` (201) op de QueryDefinitie `publieke-mijlpalen`: een teller, staaf,
  taart en radar op `mijlpaalmomenten.status`, een lijn met meetwaarde
  (`mijlpaalplaatsen.volgorde`, maximum) en reeks, een grafiek zonder categorie (de melding
  verschijnt) en de tabel met doorklikken naar INHOUD. De pagina toonde alles zonder fouten in
  de console; de aantallen in de grafiek klopten met de database (5, 2, 2).

**Niet getest:** met login aan (de proef draaide met `AUTH_ENABLED=false`), en het bewerken van
een grafiektegel in de inhoud-editor.

**Nog te verbeteren:** een grafiektegel is nu zo breed als de pagina. Met drie staven staat dat
leeg; twee grafieken naast elkaar zou beter zijn, maar vraagt een raster dat op een smal scherm
terugvalt op één kolom.

**Databasegevolg:** vijf nieuwe, optionele kolommen op `dashboarddefinitie_dashboarddefinitietegel_data`.
De backend voegt ze bij de opstart zelf toe (`ensureNieuweKolommen`). Geen rebuild, geen script.


## 8. Kengetal met verschil, gestapeld en kruistabel gebouwd (04-12-2026)

Vervolg op §7: de drie weergaven die samen met tabel en grafiek het meeste dekken van wat mensen
"Power BI" noemen.

| Onderdeel | Waar |
|---|---|
| `DashboardWeergave` krijgt de waarde `kruistabel`; `DashboarddefinitieTegel` krijgt twee optionele velden: `gestapeld` (boolean) en `vergelijk_met` (enum `DashboardVergelijking`: `dag`, `week`, `maand`, `kwartaal`, `jaar`) | `docs/Model files (V3)/configuratie 2026-12-04 Dashboard kengetal en kruistabel — v3-model.json`, `model/configuratie_*.go` (delta-methode, CODEGEN §7.5 punt 12) |
| Het kengetal, het peilmoment van de vergelijking en het verschil; zuivere functies met tests | `web/vite/src/dashboard/kengetal.js`, `kengetal.test.js` |
| Stapelen, en de totalen en kleurschaal van de kruistabel | `web/vite/src/dashboard/grafiek.js`, `grafiek.test.js` |
| De kruistabel zelf (gewone HTML-tabel, geen ECharts) | `web/vite/src/dashboard/Kruistabel.jsx` |
| De tegels `aantal` (met `Vergelijking`) en `kruistabel` | `web/vite/src/dashboard/main.jsx` |

### 8.1 Kengetal met verschil (weergave `aantal`)

De tegel `aantal` toonde het aantal rijen. Nu ook:

- met `meetwaarde` (en `aggregatie`) één getal over alle rijen: de som, het gemiddelde, het
  minimum of het maximum;
- met `vergelijk_met` het verschil met een eerder moment: `▲ +3 (+12%) t.o.v. een maand geleden`.

**Het verschil komt uit het register zelf.** De tegel voert dezelfde QueryDefinitie een tweede
keer uit, met de variabele `peiltijdstip` op het formele peilmoment van een dag, week, maand,
kwartaal of jaar geleden. Er is geen historietabel en geen nachtelijke momentopname nodig: wat
het register toen wist, is wat de tegel vergelijkt. Een correctie achteraf verandert het getal
van toen dus niet; dat is formele tijd.

Het document moet de variabele aannemen en doorgeven:

```graphql
query Zaken($peiltijdstip: DateTime, $limit: Int = 100) {
  full_zaken_list(peiltijdstip: $peiltijdstip, limit: $limit) { id }
}
```

GraphQL negeert een variabele die het document niet kent. De tegel zou dan stil "gelijk" tonen.
Daarom leest de pagina het document van de QueryDefinitie en meldt *Geen vergelijking: het
document neemt $peiltijdstip niet aan* als de variabele ontbreekt.

Keuzes:

- Een maand terug houdt de dag van de maand vast en kapt af op de laatste dag (31 maart min een
  maand is 28 of 29 februari). Gerekend in UTC.
- Het percentage vervalt als het getal van toen nul was.
- **Geen groen of rood.** Of meer beter is, weet de tegel niet (meer zaken, meer klachten). Het
  verschil staat in gewone inkt met een pijl.
- De muisaanwijzer op het verschil toont het peilmoment en het getal van toen.

### 8.2 Gestapeld (weergave `grafiek`)

`gestapeld: true` zet de reeksen van een staaf- of lijndiagram op elkaar; een gestapelde lijn
wordt een vlakdiagram. De aanwijzer toont per categorie ook het totaal.

- Stapelen kan alleen bij optellen (aantal of som). Een gestapeld gemiddelde, minimum of maximum
  geeft een melding in plaats van een grafiek.
- Zonder `reeks` valt er niets te stapelen; het veld doet dan niets. Taart en radar negeren het.

### 8.3 Kruistabel (weergave `kruistabel`)

Twee dimensies tegen elkaar, met dezelfde velden als de grafiek: `categorie` levert de rijen,
`reeks` de kolommen, en elke cel is het aantal rijen of de aggregatie van `meetwaarde`.

```json
{ "titel": "Zaken per afdeling en status", "querydefinitie": "zaken", "weergave": "kruistabel",
  "categorie": "afdeling", "reeks": "status" }
```

- De cellen zijn gekleurd op waarde: één tint blauw in zes stappen, vanaf nul. Een lege cel
  (`–`) en nul krijgen geen kleur. Het getal staat altijd in de cel, in donkere inkt (contrast
  ten minste 6:1 op de donkerste stap); onder de tabel staat de schaal.
- Rij- en kolomtotalen staan er alleen bij optellen. Een totaal van gemiddelden is geen eerlijk
  getal en blijft weg.
- Hooguit twintig kolommen; meer gaan samen in `Overig` (bij optellen) of vervallen. De tegel
  meldt het.

### 8.4 Grenzen

- De grens van 100 rijen per aanroep (§7) geldt ook hier. Een kengetal over meer dan 100 rijen
  is te laag, zonder dat de tegel het zegt. Dit is de belangrijkste reden voor aggregatie op
  de server (verkenning §6).
- De vergelijking rekent met de klok van de browser. Op een register met een kunstmatige
  registratietijd (lokaal, `REGISTRATIE_TIJD` niet op `klok`) zeggen "week" en "maand" weinig.
- De controle op `$peiltijdstip` leest `/full/query_definities`. Wie de QueryDefinities niet mag
  lezen, krijgt de vergelijking zonder controle.
- De kleurschaal van de kruistabel loopt over de hele tabel, niet per rij of kolom.

### 8.5 Getest

Twintig unittests (`grafiek.test.js`, `kengetal.test.js`); `go build`, `go test ./model` en
`vite build`; en een proef op de lokale database (04-12, backend uit de worktree op een eigen
poort, zonder login):

- Bij de opstart voegde de backend de twee kolommen zelf toe.
- `vergelijk_met: "eeuw"` gaf 422 met de toegestane waarden.
- QueryDefinitie `bi-proef-mijlpalen` (registratie 1038) met `$peiltijdstip`: 9 rijen nu, 0 op
  een peilmoment vóór de eerste registratie.
- Dashboard `bi-proef-2` (registratie 1039), tien tegels, zonder fouten in de console: kengetal
  9 met `▲ +9 t.o.v. een jaar geleden` en `= gelijk t.o.v. een maand geleden`; kengetal met
  maximum (90); de melding bij een document zonder `$peiltijdstip`; een gestapelde staaf (5 + 2
  + 2); een stapel met negen reeksen (twee samengevoegd in `Overig`); de melding bij een
  gestapeld gemiddelde; drie kruistabellen, waarvan één met gemiddelde en dus zonder totalen.

**Niet getest:** met login aan, het bewerken van deze tegels in de inhoud-editor, een verschil
omlaag met echte gegevens (alleen in de unittest), en `go test ./...` (alleen `./model`).

**Databasegevolg:** twee nieuwe, optionele kolommen op
`dashboarddefinitie_dashboarddefinitietegel_data` (`gestapeld`, `vergelijk_met`). De backend
voegt ze bij de opstart zelf toe. Geen rebuild, geen script.


## 9. Alle rijen, en een voorbeeld op echte gegevens (04-12-2026)

De grens van 100 rijen uit §7 en §8.4 is voor de tegels weg: een tegel bladert door alle
pagina's van zijn QueryDefinitie (`web/vite/src/dashboard/rijen.js`), tot 2000 rijen. Het
document moet `$limit` en `$offset` aannemen; doet het dat niet, dan blijft het bij de eerste
pagina. Optellen gebeurt nog steeds in de browser.

Het voorbeeld waarmee dit beproefd is: het domein `rijksict`, 517 grote ICT-activiteiten van
het Rijk uit de open data van het Rijks ICT-dashboard, met een dashboard van twaalf tegels.
Beschrijving, laadscript en resultaten: `docs/demo-rijksict/README.md`.
